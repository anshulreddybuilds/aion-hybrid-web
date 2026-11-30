/* AION Ghost-Math V2 — vault-fx.js
   Two jobs, both visual. It never sends, never fetches, never changes a number.

   1. Glow. Only the panel that is actually running lights up: it blinks lime,
      cyan and violet while work is happening, settles lime on success, turns
      crimson on a stop and stays calmly violet while it waits for your
      approval. Reduced motion gets the colour without the blink (CSS handles
      both, this file only sets data-run).

   2. The inline report card at the bottom of index.html and quote.html. After
      a run it shows the totals, the category bars, and the proof of what stayed
      on this device and what was sent to Gemini. Everything is read back out
      of the page that already computed it.
*/
(function () {
  "use strict";

  var reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var closed = Object.create(null);   /* the reader dismissed a card this run */

  function $(id) { return document.getElementById(id); }
  function txt(el) { return el && el.textContent ? el.textContent.replace(/\s+/g, " ").trim() : ""; }
  function num(str) {
    var n = parseFloat(String(str || "").replace(/[^\d.]/g, ""));
    return isNaN(n) ? 0 : n;
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------------------------------------------------------------- glow -- */

  var LIVE = {
    sending: "run", thinking: "run",
    local: "ok", crossed: "ok",
    blocked: "err", refused: "err",
    ready: "wait", waiting: "wait",
    idle: ""
  };

  function setRun(target, state) {
    if (!target) return;
    if (state) target.setAttribute("data-run", state);
    else target.removeAttribute("data-run");
  }

  function quotePhase() {
    var live = document.body.getAttribute("data-live") || "idle";
    setRun($("instrument"), LIVE[live] || "");
  }

  function ghostPhase() {
    var host = $("gBars") ? $("gBars").closest(".gstep") : null;
    if (!host) return;
    var state = "";
    var send = $("ghostSendBtn");
    var bad = host.querySelector(".msg.bad:not([hidden]), .msg.err:not([hidden])");
    var local = $("gLocal");
    var bars = $("gBars");
    if (bad && bad.offsetParent !== null) state = "err";
    else if (send && send.disabled) state = "run";
    else if (local && !local.hidden && bars && bars.children.length) state = "ok";
    setRun(host, state);
  }

  /* ---------------------------------------------------------- report card -- */

  function stat(label, value) {
    var wrap = el("div", "irc-stat");
    wrap.appendChild(el("p", "irc-stat-l", label));
    wrap.appendChild(el("p", "irc-stat-v", value || "—"));
    return wrap;
  }

  function bar(label, value, pct) {
    var wrap = el("div", "irc-bar");
    wrap.appendChild(el("span", "irc-bar-l", label));
    wrap.appendChild(el("span", "irc-bar-v", value));
    var rail = el("span", "irc-rail");
    var fill = el("span", "irc-fill");
    fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    rail.appendChild(fill);
    wrap.appendChild(rail);
    return wrap;
  }

  function chip(cls, text) { return el("span", "irc-chip " + cls, text); }

  function open(card) {
    if (!card) return;
    var key = card.id;
    if (closed[key]) return;
    card.hidden = false;
  }
  function close(card) {
    if (!card) return;
    closed[card.id] = true;
    card.hidden = true;
  }

  function fillGhost() {
    var card = $("gReport");
    if (!card) return;
    var bars = [];
    var rows = document.querySelectorAll("#gBars .bar");
    var amounts = [];
    var total = 0;
    for (var i = 0; i < rows.length; i++) {
      var amtEl = rows[i].querySelector(".amt");
      var a = num(txt(amtEl));
      amounts.push(a);
      total += a;
    }
    for (var j = 0; j < rows.length; j++) {
      var row = rows[j];
      var labelEl = row.firstElementChild;
      var amt = amounts[j];
      bars.push({
        label: txt(labelEl) || "Category " + (j + 1),
        value: txt(row.querySelector(".amt")) || "-",
        pct: total > 0 ? (amt / total) * 100 : 0
      });
    }
    if (!bars.length) return;

    var big = txt($("kSpend"));
    if (!big || big === "—") return;

    $("gReportBig").textContent = big;
    $("gReportBigLabel").textContent = txt($("kSpendL")) || "net spending";

    var stats = $("gReportStats");
    stats.textContent = "";
    stats.appendChild(stat("Savings", txt($("kSave")) + (txt($("kSaveS")) ? " · " + txt($("kSaveS")) : "")));
    stats.appendChild(stat("Rent / EMI", txt($("kRent")) + (txt($("kRentS")) ? " · " + txt($("kRentS")) : "")));

    var barBox = $("gReportBars");
    barBox.textContent = "";
    bars.slice(0, 4).forEach(function (b) { barBox.appendChild(bar(b.label, b.value, b.pct)); });

    /* The proof: what the page kept, against what it actually sent. */
    var readMsg = txt($("gReadMsg"));
    var readCount = /(\d+)\s+transactions?/i.exec(readMsg);
    var kept = readCount ? parseInt(readCount[1], 10) : bars.length;
    /* Only a request this page really made counts as sent: the captured-request
       box appears after a send. Before that, the prepared text is only ready. */
    var bodyBox = $("gBodyBox");
    var wasSent = !!(bodyBox && !bodyBox.hidden);
    var sent = 0;
    var m = /\(([\d,]+)\s*characters/i.exec(txt($(wasSent ? "gBodySum" : "gOutSummary")));
    if (m) sent = parseInt(m[1].replace(/,/g, ""), 10) || 0;

    var proof = $("gReportProof");
    proof.textContent = "";
    proof.appendChild(chip("stayed", "Stayed on device · " + kept + (kept === 1 ? " transaction" : " transactions")));
    if (wasSent && sent > 0) proof.appendChild(chip("sent", "Sent to Gemini · " + sent.toLocaleString("en-IN") + " chars, numbers only"));
    else if (sent > 0) proof.appendChild(chip("stayed", "Nothing sent yet · " + sent.toLocaleString("en-IN") + " chars ready, after you approve"));
    else proof.appendChild(chip("stayed", "Nothing sent · cloud untouched"));

    $("gReportNote").textContent = "Totals and counts only. No sentence from your document is in this card.";
    open(card);
  }

  function fillQuote() {
    var card = $("qReport");
    if (!card) return;
    var verdict = txt($("finalV"));
    if (!verdict || /^[-–—]+$/.test(verdict)) { card.hidden = true; return; }

    $("qReportBig").textContent = verdict;
    $("qReportBigLabel").textContent = txt($("finalSub")) || "verdict";

    var stats = $("qReportStats");
    stats.textContent = "";
    stats.appendChild(stat("Route", txt($("stRouteV"))));
    stats.appendChild(stat("Cloud", txt($("stCloudV"))));
    stats.appendChild(stat("On device", txt($("stNanoV"))));

    var counts = { held: 0, queued: 0, crossed: 0, reply: 0 };
    var slips = document.querySelectorAll(".slip[data-pos]");
    for (var i = 0; i < slips.length; i++) {
      var pos = slips[i].getAttribute("data-pos");
      if (counts[pos] != null) counts[pos]++;
    }
    var total = counts.held + counts.queued + counts.crossed + counts.reply;

    var barBox = $("qReportBars");
    barBox.textContent = "";
    if (total > 0) {
      var pct = function (n) { return Math.round((n / total) * 100); };
      barBox.appendChild(bar("Held on device", counts.held + " of " + total, pct(counts.held)));
      barBox.appendChild(bar("Crossed to Gemini", counts.crossed + " of " + total, pct(counts.crossed)));
      barBox.appendChild(bar("Ticked, not sent", counts.queued + " of " + total, pct(counts.queued)));
    }

    var proof = $("qReportProof");
    proof.textContent = "";
    proof.appendChild(chip("stayed", "Stayed on device · " + counts.held));
    if (counts.crossed + counts.reply > 0) proof.appendChild(chip("sent", "Sent to Gemini · " + (counts.crossed + counts.reply)));
    else proof.appendChild(chip("stayed", "Nothing crossed · cloud untouched"));

    $("qReportNote").textContent = "Sizes and counts only. Your quote text is not in this card.";
    open(card);
  }

  /* --------------------------------------------------------------- share -- */

  function share(card) {
    var note = card.querySelector(".irc-note");
    var lines = ["AION — " + txt(card.querySelector(".irc-title"))];
    lines.push(txt(card.querySelector(".irc-big")) + " " + txt(card.querySelector(".irc-unit")));
    Array.prototype.forEach.call(card.querySelectorAll(".irc-stat"), function (s) {
      lines.push(txt(s.querySelector(".irc-stat-l")) + ": " + txt(s.querySelector(".irc-stat-v")));
    });
    Array.prototype.forEach.call(card.querySelectorAll(".irc-bar"), function (b) {
      lines.push(txt(b.querySelector(".irc-bar-l")) + ": " + txt(b.querySelector(".irc-bar-v")));
    });
    Array.prototype.forEach.call(card.querySelectorAll(".irc-chip"), function (c) { lines.push("· " + txt(c)); });
    lines.push("Numbers and counts only. Built by Anshul Reddy for #BuildHybridAI.");
    var text = lines.join("\n");

    function done(ok) {
      if (note) note.textContent = ok ? "Redacted card copied. Numbers only." : "Copy blocked by the browser. Select the text above instead.";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { done(document.execCommand("copy")); } catch (e) { done(false); }
      document.body.removeChild(ta);
    }
  }

  /* ---------------------------------------------------------------- wire -- */

  function boot() {
    ["gReport", "qReport"].forEach(function (id) {
      var card = $(id);
      if (!card) return;
      var closeBtn = card.querySelector(".irc-close");
      var shareBtn = card.querySelector(".irc-share");
      if (closeBtn) closeBtn.addEventListener("click", function () { close(card); });
      if (shareBtn) shareBtn.addEventListener("click", function () { share(card); });
    });

    var isGhost = !!$("gBars");
    var isQuote = !!$("instrument");

    var sync = function () {
      if (isQuote) { quotePhase(); fillQuote(); }
      if (isGhost) { ghostPhase(); fillGhost(); }
    };

    sync();

    var obs = new MutationObserver(function () {
      if (reduce && reduce.matches) { /* still sync, the CSS keeps it calm */ }
      sync();
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ["data-live", "data-step", "data-phase"] });

    ["gBars", "gLocal", "gAnswer", "finalCard", "finalV"].forEach(function (id) {
      var n = $(id);
      if (n) obs.observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "style", "data-pos"] });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* 30 Nov owner pass: bars and lens rows flow to their place when they scroll
   into view, and again each time a new result redraws them. Only adds or
   removes two classes; the numbers and widths stay exactly as rendered. */
(function () {
  "use strict";
  function boot() {
    var ids = ["gBars", "gReportBars", "qReportBars", "gLens"];
    var seen = typeof IntersectionObserver === "function";
    ids.forEach(function (id) {
      var box = document.getElementById(id);
      if (!box) return;
      box.classList.add("flow");
      var visible = !seen;
      var play = function () {
        box.classList.remove("is-in");
        void box.offsetWidth;
        if (!visible) return;
        requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add("is-in"); }); });
      };
      if (seen) {
        new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            var was = visible; visible = e.isIntersecting;
            if (visible && !was) play();
          });
        }, { threshold: 0.2 }).observe(box);
      } else { box.classList.add("is-in"); }
      /* Replay only when the bars really changed: a page script may redraw the
         same bars many times a second, and that must not restart the flow. */
      var sig = function () {
        var w = Array.prototype.map.call(box.querySelectorAll(".fill, .irc-fill"), function (f) { return f.style.width; });
        return box.textContent + "|" + w.join(",");
      };
      var last = sig();
      new MutationObserver(function () {
        var now = sig();
        if (now === last) return;
        last = now; play();
      }).observe(box, { childList: true });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* 30 Nov owner pass: the glass sheen follows the mouse. It writes two CSS
   variables (--mx, --my: the pointer inside the hovered card) on the card, or,
   when the card sits inside a node another script watches, on the nearest
   ancestor outside that node, so no watched node ever changes. */
(function () {
  "use strict";
  var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)");
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!fine || !fine.matches || (calm && calm.matches)) return;
  var WATCHED = ["gBars", "gLocal", "gAnswer", "finalCard", "finalV"];
  function watched(el) {
    for (var i = 0; i < WATCHED.length; i++) {
      var w = document.getElementById(WATCHED[i]);
      if (w && w.contains(el)) return true;
    }
    return false;
  }
  var card = null, host = null, x = 0, y = 0, queued = false;
  function paint() {
    queued = false;
    if (!card || !host) return;
    var r = card.getBoundingClientRect();
    host.style.setProperty("--mx", (x - r.left) + "px");
    host.style.setProperty("--my", (y - r.top) + "px");
  }
  document.addEventListener("pointermove", function (e) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    var t = e.target && e.target.closest ? e.target.closest(".gstep, .panel, .inline-report-card") : null;
    if (!t) return;
    if (t !== card) {
      card = t; host = t;
      while (host && watched(host)) host = host.parentElement;
    }
    x = e.clientX; y = e.clientY;
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }, { passive: true });
})();

/* 30 Nov owner pass: the step rail ends where the footer starts, so the
   footer never covers steps 04 and 05. Desktop only; moves the rail's bottom
   edge, nothing else. */
(function () {
  "use strict";
  function boot() {
    var rail = document.querySelector(".stepper");
    var foot = document.querySelector(".foot");
    if (!rail || !foot) return;
    var wide = window.matchMedia("(min-width: 1024px)");
    var queued = false;
    function fit() {
      queued = false;
      if (!wide.matches) { rail.style.bottom = ""; return; }
      var overlap = window.innerHeight - foot.getBoundingClientRect().top;
      rail.style.bottom = overlap > 0 ? overlap + "px" : "";
    }
    function ask() { if (!queued) { queued = true; requestAnimationFrame(fit); } }
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    fit();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* 30 Nov owner pass: a soft coloured light follows the mouse behind the
   frosted glass, so the cards glow where the pointer is. One extra element,
   inserted right after the page's sky layer; it takes the colour of the card
   under the pointer (Lime, Cyan for cloud, Violet for approval). Mouse only. */
(function () {
  "use strict";
  var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)");
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!fine || !fine.matches || (calm && calm.matches)) return;
  function boot() {
    var glow = document.createElement("div");
    glow.className = "aion-glow";
    glow.setAttribute("aria-hidden", "true");
    var sky = document.querySelector(".sky, .gsky");
    if (sky && sky.parentNode) sky.parentNode.insertBefore(glow, sky.nextSibling);
    else document.body.insertBefore(glow, document.body.firstChild);
    var x = -999, y = -999, tone = "lime", queued = false;
    function paint() {
      queued = false;
      glow.style.transform = "translate3d(" + (x - 260) + "px," + (y - 260) + "px,0)";
      glow.setAttribute("data-tone", tone);
    }
    document.addEventListener("pointermove", function (e) {
      if (e.pointerType && e.pointerType !== "mouse") return;
      x = e.clientX; y = e.clientY;
      var a = e.target && e.target.closest ? e.target.closest("[data-panel-accent]") : null;
      var acc = a ? a.getAttribute("data-panel-accent") : "";
      tone = acc === "cloud" ? "cyan" : acc === "approval" ? "violet" : "lime";
      glow.classList.add("on");
      if (!queued) { queued = true; requestAnimationFrame(paint); }
    }, { passive: true });
    document.addEventListener("pointerleave", function () { glow.classList.remove("on"); });
    document.documentElement.addEventListener("mouseleave", function () { glow.classList.remove("on"); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* 30 Nov owner pass: a status tag cut short shows its full text on hover. */
(function () {
  "use strict";
  function boot() {
    Array.prototype.forEach.call(document.querySelectorAll("header .pill"), function (p) {
      var sync = function () { p.title = (p.textContent || "").trim(); };
      sync();
      new MutationObserver(sync).observe(p, { childList: true, characterData: true, subtree: true });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* 30 Nov owner pass: long paragraphs fold to two lines with a "Details"
   button. The text itself is never changed, so every page script keeps
   writing to the same paragraph; this only adds a class and a button. */
(function () {
  "use strict";
  var LONG = 240;
  var SKIP = ".howto, .why, .next-scope, table, .lens, label, button, .inline-report-card, .slip, .tip, .msg, .foot, header, .stepper, .work";
  var done = typeof WeakSet === "function" ? new WeakSet() : null;
  function scan() {
    var main = document.getElementById("main");
    if (!main || !done) return;
    Array.prototype.forEach.call(main.querySelectorAll("p"), function (p) {
      if (done.has(p)) return;
      if (p.closest(SKIP)) return;
      var t = (p.textContent || "").trim();
      if (t.length < LONG) return;
      if (window.getComputedStyle(p).display !== "block") return;
      done.add(p);
      p.classList.add("fold");
      var b = document.createElement("button");
      b.type = "button"; b.className = "fold-btn";
      b.textContent = "Details";
      b.setAttribute("aria-expanded", "false");
      b.addEventListener("click", function () {
        var open = p.classList.toggle("open");
        b.textContent = open ? "Less" : "Details";
        b.setAttribute("aria-expanded", open ? "true" : "false");
      });
      p.parentNode.insertBefore(b, p.nextSibling);
      var follow = function () { b.hidden = p.hidden || !(p.textContent || "").trim(); };
      follow();
      new MutationObserver(follow).observe(p, { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true, subtree: true });
    });
  }
  var timer = 0;
  function later() { clearTimeout(timer); timer = setTimeout(scan, 250); }
  function boot() {
    scan();
    var main = document.getElementById("main");
    if (main) new MutationObserver(later).observe(main, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* 30 Nov owner pass: Ghost-Math's step numbers count only the steps on
   screen, so they never jump (01, 02, 03 … with no gap while some are hidden). */
(function () {
  "use strict";
  function boot() {
    var steps = document.querySelectorAll("section.gstep");
    if (!steps.length) return;
    function renum() {
      var n = 1;
      Array.prototype.forEach.call(steps, function (s) {
        var g = s.querySelector(".gnum");
        if (!g || s.hidden) return;
        n++;
        var want = (n < 10 ? "0" : "") + n;
        if (g.textContent !== want) g.textContent = want;
      });
    }
    renum();
    var mo = new MutationObserver(renum);
    Array.prototype.forEach.call(steps, function (s) { mo.observe(s, { attributes: true, attributeFilter: ["hidden"] }); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
