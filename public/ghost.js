/* Ghost-Math page. Apache-2.0. Created by Anshul Reddy for #BuildHybridAI 2026.
 * UI only: all maths, scaling and sending live in the bundle (src/ghostMath.js,
 * src/hybrid.js). Every value from the input or a model is shown with
 * textContent, never as HTML. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  /* A browser can keep an older copy of this page (HTML) while it loads this
   * newer script. Then some boxes the script fills do not exist, and reading a
   * month fails. If that happens, reload the page once to get the matching HTML. */
  (function freshPage() {
    var need = ["kRentL", "aRentL", "gSendRetry", "gWhyNoise", "gFacts", "gLens"];
    var missing = need.filter(function (id) { return !$(id); });
    var key = "ghost_stale_reload";
    if (!missing.length) { try { sessionStorage.removeItem(key); } catch (e) { /* private mode */ } return; }
    var done = false;
    try { done = sessionStorage.getItem(key) === "1"; sessionStorage.setItem(key, "1"); } catch (e) { done = true; }
    if (!done) location.reload();
  })();
  var H = null;
  var prepared = null;
  var pct = function (x) { return x == null || !isFinite(x) ? "-" : Math.round(x * 100) + "%"; };
  var CAT = { rent: "Rent", emi: "EMI / loans", groceries: "Groceries", food: "Food & delivery", transport: "Transport", bills: "Bills",
    subscriptions: "Subscriptions", shopping: "Shopping", health: "Health", insurance: "Insurance", education: "Education",
    transfers: "To people", cash: "Cash withdrawn", other: "Other", income: "Income", savings: "Saved / invested", refund: "Refund" };

  /* One plain sentence for everything that was not counted, and why. */
  function leftOut(p) {
    var parts = [];
    var why = {};
    (p.ignored || []).forEach(function (r) { why[r] = (why[r] || 0) + 1; });
    Object.keys(why).forEach(function (r) { parts.push(why[r] + " × " + r); });
    if (p.duplicates) parts.push(p.duplicates + " × repeated message (counted once)");
    if (p.crossDuplicates) parts.push(p.crossDuplicates + " × typed line with the same amount and category as a bank SMS (possible duplicate, counted once from the SMS)");
    var noDir = p.unclearDirection || 0;
    if (p.skipped.length - noDir > 0) parts.push((p.skipped.length - noDir) + " × no amount we could read");
    if (noDir) parts.push(noDir + " × an amount, but not clearly paid or received");
    if (p.overLimit) parts.push(p.overLimit + (p.overLimit === 1 ? " line" : " lines") + " past the " + p.maxEntries + "-line limit, not counted (" +
      H.ghost.rupees(p.overLimitTotal || 0) + " in all; paste fewer lines to include them)");
    if (p.feeAddedCount) parts.push(p.feeAddedCount + " × fee the bank says was charged on top (" + H.ghost.rupees(p.feeAddedTotal || 0) + " in all, added to that payment)");
    if (p.feeCount) parts.push(p.feeCount + " × fee named in the same message (" + H.ghost.rupees(p.feeTotal || 0) + " in all, shown here but not added: the bank may have included it)");
    if (p.rawCut) parts.push("the paste was too long, so the last " + p.rawCut.lines + (p.rawCut.lines === 1 ? " line" : " lines") +
      " (" + Math.round(p.rawCut.chars / 1000) + " KB past the " + Math.round((p.maxRawChars || 250000) / 1000) + " KB limit) were not read at all");
    var dupes = (p.duplicates || 0) + (p.crossDuplicates || 0);
    var count = "Read " + p.count + " transaction" + (p.count === 1 ? "" : "s") + ": " + p.count + " recognised · " + (p.ignored || []).length + " ignored · " +
      dupes + (dupes === 1 ? " duplicate" : " duplicates") + (p.crossDuplicates ? " (" + p.crossDuplicates + " possible)" : "") + " · " + p.skipped.length + " unrecognised · " + (p.overLimit || 0) + " over the limit.";
    return parts.length ? count + " Left out: " + parts.join(" · ") + "." : count;
  }

  /* A "-" placeholder that a screen reader reads as words. */
  function notYet(node, words) { clear(node); var d = el("span", "-"); d.setAttribute("aria-hidden", "true"); node.appendChild(d); node.appendChild(el("span", words, "sr")); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function show(id, on) { $(id).hidden = !on; }
  function msg(id, text, bad) { var m = $(id); m.textContent = text || ""; m.hidden = !text; m.className = "msg" + (bad ? " bad" : ""); }

  function status() {
    var s = H.state;
    var ac = $("gAppCheck");
    /* A pill may only claim "on" while nothing has just failed: one refusal is
     * enough to make both pills say what went wrong instead of what is set up. */
    var failText = lastFail ? String(lastFail.code || "") + " " + String(lastFail.message || "") : "";
    var refused = !!lastFail && /app.?check|401|403|permission|unauthenticated/i.test(failText);
    var nanoLost = !!lastFail && /nano/i.test(failText);
    /* "on (reCAPTCHA)" alone would claim the browser is verified even when the
     * background token fetch already failed and a cloud call will be refused. */
    var warm = s.appCheckWarm;
    if (refused) {
      ac.textContent = "App Check: refused a cloud call just now";
      ac.className = "pill bad";
      ac.title = "The last cloud call was refused before Gemini answered. The page shows a plain sentence, never the raw code.";
    } else if (s.appCheck.status === "recaptcha" && warm === "failed") {
      ac.textContent = "App Check: set up, but verifying this browser failed";
      ac.className = "pill bad";
      ac.title = "App Check is configured, but the token request failed, so a cloud call from this page may be refused (401). " + (s.appCheck.detail || "");
    } else if (s.appCheck.status === "recaptcha" && warm === "warming") {
      ac.textContent = "App Check: on (reCAPTCHA) · verifying…";
      ac.className = "pill warn";
      ac.title = s.appCheck.detail || "";
    } else {
      ac.textContent = "App Check: " + (s.appCheck.status === "recaptcha" ? "on (reCAPTCHA)" : s.appCheck.status);
      ac.className = "pill " + (s.appCheck.status === "recaptcha" ? "ok" : s.appCheck.status === "debug" ? "warn" : "bad");
      ac.title = s.appCheck.detail || "";
    }
    var n = $("gNano");
    var label = nanoLost && s.nano === "ready" ? "failed just now" : { ready: "ready", downloadable: "needs download", downloading: "downloading", checking: "checking…", unavailable: "desktop Chrome only · cloud active", unsupported: "desktop Chrome only · cloud active" }[s.nano] || s.nano;
    /* On a phone, Nano can't run: say what this phone does instead. */
    /* Chrome's "Desktop site" mode on a phone sends a desktop user agent, so also
     * trust the browser's own mobile hint and a small touch screen. */
    var phone = (navigator.userAgentData && navigator.userAgentData.mobile) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") ||
      (window.matchMedia && matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600);
    if (phone && s.nano !== "ready") label = "needs desktop Chrome · this phone uses local rules + the disguised cloud";
    n.textContent = "Gemini Nano: " + label;
    n.className = "pill " + (nanoLost ? "bad" : s.nano === "ready" ? "ok" : s.nano === "checking" || s.nano === "downloading" || s.nano === "downloadable" || s.nano === "unavailable" || s.nano === "unsupported" ? "warn" : "bad");
    n.title = s.nanoDetail || "";
    /* Gemini Nano can be downloaded from here (Chrome asks for a click to start it). */
    var nb = $("gNanoBtn");
    nb.hidden = phone || !(s.nano === "downloadable" || s.nano === "downloading");
    nb.disabled = s.nano === "downloading";
    /* Halogen bar: length follows the real download percentage. */
    var pm = s.nano === "downloading" && /^(\d+)%$/.exec(s.nanoDetail || "");
    if (s.nano === "downloading") { nb.setAttribute("data-dl", ""); nb.style.setProperty("--nano-pct", pm ? pm[1] : 0); }
    else { nb.removeAttribute("data-dl"); nb.style.removeProperty("--nano-pct"); }
    nb.textContent = s.nano === "downloading" ? "Downloading Nano " + (s.nanoDetail || "") : "Get Gemini Nano";
    sendLabel();
  }

  /* The button says honestly where the fake numbers will go. */
  function willRunOnDevice() {
    var r = $("gRoute").value;
    return r === "only_on_device" || (r === "prefer_on_device" && H.state.nano === "ready");
  }
  /* Requests not yet answered; the send button waits for all of them. */
  var inFlight = 0;
  /* The last send that failed, if any: the status pills read it so nothing can
   * keep claiming "on" or "ready" after a refusal. Cleared by a good answer. */
  var lastFail = null;
  function sendLabel() {
    var b = $("ghostSendBtn");
    if (!b) return;
    var dev = willRunOnDevice();
    b.textContent = dev ? "Ask Gemini Nano on this device (fake numbers)" : "Send fake numbers to cloud Gemini";
    b.classList.toggle("device", dev);
    var r = $("gRoute").value;
    $("gSendHint").textContent = r === "only_on_device" && H.state.nano !== "ready"
      ? "Gemini Nano is not ready here, so this route cannot answer. The rules above still stand."
      : dev ? "Nothing leaves this device on this route." : "Only the right-hand column goes into the request; App Check checks the request separately.";
    if (!prepared || !prepared.count) $("gSendHint").textContent = "Read a month first.";
    b.disabled = demo.on || inFlight > 0 || !prepared || !prepared.count || (r === "only_on_device" && H.state.nano !== "ready");
    if (inFlight > 0) b.textContent = "Working…";
    $("gSendRetry").disabled = inFlight > 0;
  }

  function renderLocal(p) {
    var s = p.summary;
    $("kSpend").textContent = H.ghost.rupees(s.spend);
    $("kSpendL").textContent = "Net spending";
    $("kSpendS").textContent = (s.income ? "of " + H.ghost.rupees(s.income) + " income" : "no income found") +
      (s.invested ? " · " + H.ghost.rupees(s.invested) + " invested" : "") +
      " · gross spending " + H.ghost.rupees(s.grossSpend) + " minus " + H.ghost.rupees(s.refunds) + " refunds and cashback" +
        (s.cashback ? " (" + H.ghost.rupees(s.cashback) + " cashback)" : "") + ". The bars and the cloud use gross category totals only" +
      (s.refundsUnmatched ? " · " + H.ghost.rupees(s.refundsUnmatched) + " refund for a payment not in this paste, or one it couldn't be matched to by reference or payee (not taken off)" : "") +
      (s.cashbackUnmatched ? " · " + H.ghost.rupees(s.cashbackUnmatched) + " cashback that doesn't say which payment it was for (shown, not taken off)" : "");
    $("kRent").textContent = pct(s.rentEmiShare);
    $("kRentL").textContent = s.rentEmiBase === "income" ? "Rent + EMI of monthly income" : "Rent + EMI of spending (no income found)";
    $("kRentS").textContent = H.ghost.rupees(s.rentEmi) + " of " + s.rentEmiBase;
    if (s.savingsRate == null) notYet($("kSave"), "Not calculated: no income found"); else $("kSave").textContent = pct(s.savingsRate);
    $("kSaveS").textContent = s.savingsRate == null ? "Income not detected, so the savings rate can't be calculated" : "kept " + H.ghost.rupees(s.income - s.spend);
    var bars = $("gBars"); clear(bars);
    var max = s.breakdown.length ? s.breakdown[0].amount : 1;
    s.breakdown.forEach(function (b) {
      var row = el("div", null, "bar");
      row.appendChild(el("span", CAT[b.category] || b.category));
      var tr = el("span", null, "track"); var f = el("span", null, "fill"); f.style.display = "block"; f.style.width = Math.max(2, Math.round(b.amount / max * 100)) + "%";
      tr.appendChild(f); row.appendChild(tr);
      row.appendChild(el("span", H.ghost.rupees(b.amount), "amt"));
      bars.appendChild(row);
    });
    var tips = $("gLocalTips"); clear(tips);
    p.localTips.forEach(function (t) { tips.appendChild(el("li", t.text)); });
    if (!p.localTips.length) tips.appendChild(el("li", "No spending to give advice on: only money in was found."));
    else tips.appendChild(el("li", "Each saving is a what-if worked out from your numbers, not a promise.", "note"));
  }

  function renderReceipt(p) {
    /* One row per category: the real side and exactly what Gemini receives for it. */
    var body = $("gLens"); clear(body);
    var cell = function (cls, name, sub) {
      var td = el("td", null, cls);
      td.appendChild(el("span", name, "nm")); if (sub) td.appendChild(el("span", sub, "ct"));
      return td;
    };
    p.rows.forEach(function (r) {
      var cr = r.direction === "credit";
      var tr = el("tr");
      tr.setAttribute("data-id", r.key);
      tr.setAttribute("data-category", r.category);
      if (r.withheld) tr.className = "withheld";
      tr.tabIndex = 0;
      var who = (r.parties || []).slice(0, 3).join(", ") + ((r.parties || []).length > 3 ? " +" + (r.parties.length - 3) : "");
      var kept = { incoming: "Money in (salary, refunds)", saved: "Savings", unclear: "Unrecognised lines", withheld: "Fixed-price items", tiny: "Amounts under ₹1" };
      var label = r.withheld ? kept[r.key] : (CAT[r.category] || r.category);
      tr.setAttribute("aria-label", label + ", " + H.ghost.rupees(r.real) + ": " + (r.withheld ? "kept on this device" : "Gemini gets " + r.category + " " + r.sent));
      /* "Money in (salary, refunds)" already says "in"; other credit rows get the marker. */
      var count = r.count + (r.count === 1 ? " payment" : " payments");
      tr.appendChild(cell("you", label + (cr && !(r.withheld && r.key === "incoming") ? " · in" : ""), who ? who + " · " + count : count));
      tr.appendChild(el("td", (cr ? "+" : "") + H.ghost.rupees(r.real), "amt you-amt" + (cr ? " cr" : "")));
      var gap = el("td", null, "gap"); gap.setAttribute("aria-hidden", "true"); tr.appendChild(gap);
      if (r.withheld) {
        tr.appendChild(cell("gem", "kept on this device", r.reason || "known prices could reveal the secret number"));
        tr.appendChild(el("td", "—", "amt gem-amt"));
      } else {
        tr.appendChild(cell("gem", r.direction + " · " + r.category, "one scaled total"));
        tr.appendChild(el("td", (cr ? "+" : "") + String(r.sent), "amt gem-amt"));
      }
      body.appendChild(tr);
    });
    renderWhy(p);
    var facts = $("gFacts"); clear(facts);
    var fixed = p.rows.reduce(function (n, r) { return n + (r.key === "withheld" ? r.count : 0); }, 0);
    [
      p.count + (p.count === 1 ? " entry" : " entries") + " read on this device" +
        (p.skipped.length ? "; " + p.skipped.length + (p.skipped.length === 1 ? " line" : " lines") + " not understood and left out" : "") + ". " +
        "Gemini gets one total per category, with no names (a category with only one payment is still one scaled figure)" +
        (p.leak.namesChecked ? " (checked for all " + p.leak.namesChecked + (p.leak.namesChecked === 1 ? " name" : " names") + ": " +
          (p.leak.nameHits.length ? p.leak.nameHits.length + " found" : "none found") + ")" : "") + ".",
      "Money in, savings and unrecognised lines stay on this device. " +
      (fixed ? fixed + " fixed-price item" + (fixed === 1 ? "" : "s") + " (subscriptions, recharges) also kept here: a known price could reveal the secret number. " : "") +
        "Never sent: SMS wording, account and card numbers, UPI references, dates, balances.",
      "Spending here means all money going out except savings. Cash taken out at an ATM is counted once, as Cash withdrawn, so do not add the cash you spend later.",
    ].forEach(function (t) { facts.appendChild(el("li", t)); });
    $("gOutSummary").textContent = "The prepared text for Gemini (" + p.outgoingChars.toLocaleString("en-IN") + " characters)";
    $("gOut").textContent = p.outgoing;
  }

  /* The same proportion worked out twice: from the real amounts and from the
   * scaled ones Gemini gets. They match (to within the per-line noise) because
   * every amount was multiplied by the same secret number. */
  function renderWhy(p) {
    var sum = function (pick, key) { return p.rows.reduce(function (a, r) { return a + (pick(r) ? r[key] : 0); }, 0); };
    var housing = function (r) { return r.direction === "debit" && (r.category === "rent" || r.category === "emi"); };
    /* Gemini only ever gets spending, so the share it can work out is of spending. */
    var spent = function (r) { return r.direction === "debit" && !r.withheld; };
    var you = sum(spent, "real") ? sum(housing, "real") / sum(spent, "real") : null;
    var gem = sum(spent, "sent") ? sum(housing, "sent") / sum(spent, "sent") : null;
    $("gWhyLabel").textContent = "Rent + EMI ÷ spending";
    $("gWhyYou").textContent = pct(you);
    $("gWhyGem").textContent = pct(gem);
    $("gWhyText").textContent = "Every number Gemini gets is your number multiplied by the same secret factor (picked fresh for each paste you check, " +
      "between a quarter and four times, never shown or sent), plus a little noise per category. Multiplying everything by one number keeps every " +
      "proportion, so Gemini can still work out your shares of spending. We divide its answer by the same factor here. " +
      "What the cloud can still work out: each category's share of the spending it is shown (like rent's share). What it never gets: real rupee amounts, names, accounts, dates, income or savings. This cuts what leaves; it is not anonymity: someone who already knows one real total (like your exact rent) could estimate the secret number.";
    var gap = you != null && gem != null ? Math.abs(Math.round(you * 100) - Math.round(gem * 100)) : 0;
    $("gWhyNoise").textContent = gap ? gap + " point" + (gap === 1 ? "" : "s") + " apart: that is the small per-category noise, added so a known price can't reveal the secret factor." : "";
    $("gWhyNoise").hidden = !gap;
    $("gWhy").hidden = you == null;
  }

  /* Each read starts a new generation: anything that answers for an older one is
   * dropped, and nothing from the last answer stays on screen. */
  var gen = 0, readText = null;
  function clearAnswer() {
    show("gAnswer", false);
    $("gBodyBox").hidden = true; $("gBodyBox").open = false; $("gBody").textContent = "";
    $("gSaveRow").hidden = true; $("gRecorded").hidden = true; lastRecordable = false;
  }
  async function read() {
    var mine = ++gen;
    prepared = null; readText = null;
    msg("gReadMsg", "");
    clearSendError();
    clearAnswer();
    sendLabel();
    var text = $("gInput").value;
    if (!text.trim()) { msg("gReadMsg", "Paste some SMS alerts or a budget first, or use a sample."); return; }
    var got;
    try {
      got = await H.ghost.prepare(text);
    } catch (e) { if (mine === gen) { prepared = null; msg("gReadMsg", "Could not read that: " + e.message, true); } return; }
    /* A later read (or a demo) has started since: this one is out of date. */
    if (mine !== gen) return;
    prepared = got; readText = text;
    if (!prepared.count) {
      var why0 = leftOut(prepared);
      msg("gReadMsg", why0 && / Left out: /.test(why0) ? "No transactions to count. Left out: " + why0.split(" Left out: ")[1] :
        "No amounts found. Lines need a rupee amount, e.g. “Rent: 22,000” or a bank SMS.");
      show("gLocal", false); show("gReceiptStep", false); sendLabel(); return;
    }
    var notes = leftOut(prepared);
    if (notes) msg("gReadMsg", notes);
    try {
      renderLocal(prepared); renderReceipt(prepared);
    } catch (e) {
      /* Never leave a "Read N transactions" message over empty sections. */
      if (typeof console !== "undefined") console.error(e);
      prepared = null; readText = null;
      show("gLocal", false); show("gReceiptStep", false);
      msg("gReadMsg", "Read the text, but could not show the figures: " + (e && e.message || e) + ". Press “Read it on this device” again, or reload the page.", true);
      sendLabel(); return;
    }
    show("gLocal", true); show("gReceiptStep", true); msg("gSendMsg", "");
    sendLabel();
  }

  /* One send. Returns {r} with the answer, or {err} - never throws. */
  async function trySend(event) {
    inFlight++;
    try {
      /* If the button said "on this device", that is what the click means, even if Nano's state has changed since. */
      var promised = $("ghostSendBtn").classList.contains("device");
      var asked = H.ghost.sendFromClick(event, promised ? "only_on_device" : $("gRoute").value);
      sendLabel();
      return { r: await asked };
    }
    catch (e) { return { err: e }; }
    finally { inFlight--; sendLabel(); }
  }
  /* One plain reason a person can act on; the raw error goes under "Technical details". */
  function plainReason(e) {
    var s = String((e && e.message) || e || "") + " " + String((e && e.code) || "");
    if (e && e.code === "nano_unavailable") return String(e.message);
    if (/user_gesture_required/.test(s)) return "Sending needs a direct click on the send button.";
    if (/REFERRER_BLOCKED|referer .* (?:are|is) blocked/i.test(s))
      return "This web address isn't on the app's allowed list, so Google refused the request. This happens on test copies and preview links; the main live link is on the list.";
    if (/app.?check/i.test(s)) return "App Check didn't let this browser through, so Gemini refused the request.";
    if (/timeout/i.test(s)) return "Gemini didn't answer in time (timeout).";
    if ((typeof navigator !== "undefined" && navigator.onLine === false) || /failed to fetch|network|internet|offline|ERR_/i.test(s)) return "There's no internet connection right now.";
    if (/quota|429|RESOURCE_EXHAUSTED|\brate\b|rate.?limit/i.test(s)) return "Gemini's free usage limit is reached for now; try again later.";
    if (/refused|blocked|private_value/i.test(s)) return String(e.message).split("\n")[0];
    return "Gemini returned an error.";
  }
  /* A cloud attempt that failed, as opposed to an answer from this device. The
   * page never shows the code behind it: one plain sentence, and a Retry. */
  function cloudDown(e) {
    if (!e || e.code === "nano_unavailable") return false;
    if (e.attemptedRoute === "only_on_device") return false;
    var s = String(e.message || "") + " " + String(e.code || "");
    /* The line is down, not the text: a refusal from App Check or a permission
     * check, a quota, a timeout, no network, or an endpoint error. A model that
     * answered with junk is a different problem and keeps its own sentence. */
    return /app.?check|401|403|permission|unauthenticated|allowed list|quota|429|resource_exhausted|rate.?limit|timeout|timed out|failed to fetch|network|internet|offline|ERR_|unavailable|internal|50[0234]|not initialised|not initialized/i.test(s);
  }
  function sendError(e) {
    if (cloudDown(e)) {
      /* A 401 from App Check, a quota, a timeout or a dead network all read the
       * same way: the line to the cloud is down, the text is not at fault. */
      var stayed = e && e.bodyObserved
        ? " The disguised text had already left for the cloud before it failed."
        : " Your data stayed on this device.";
      var again = e && e.approvalKept ? " Your approval is kept; press Retry." : "";
      /* Then the one plain reason (offline, timeout, App Check, quota), never the raw code. */
      var why = plainReason(e);
      return "No model answer: Cloud check unavailable right now." + (why === "Gemini returned an error." ? "" : " " + why) + stayed + again + " The rules' figures above are complete without it.";
    }
    var kept = e && e.approvalKept ? " Your approval is kept; press the button to try again." : "";
    var reason = plainReason(e);
    /* A network failure means the request was started but may never have left this device. */
    var gone = !(e && e.bodyObserved) ? ""
      : reason === "There's no internet connection right now." ? " The disguised text may have left for the cloud before the connection failed."
      : " The disguised text had already left for the cloud.";
    return "No model answer: " + reason + gone + kept + " The rules' figures above are complete without it.";
  }
  function showSendError(e) {
    lastFail = { code: e && e.code, message: e && e.message };
    msg("gSendMsg", sendError(e), true);
    $("gSendErr").textContent = String((e && e.message) || e || "").slice(0, 4000);
    $("gSendErrBox").hidden = false; $("gSendErrBox").open = false;
    $("gSendRetry").hidden = !cloudDown(e);
    status();
  }
  function clearSendError() { msg("gSendMsg", ""); $("gSendErrBox").hidden = true; $("gSendRetry").hidden = true; }

  async function send(event) {
    /* One request at a time: a double tap on Send or Retry sends nothing extra. */
    if (inFlight > 0) return;
    clearSendError();
    var asked = prepared, askedGen = gen;
    var out = await trySend(event);
    /* An answer (or error) about text that has since been replaced is not shown. */
    if (prepared !== asked || gen !== askedGen || !prepared) {
      if (!demo.on) msg("gSendMsg", "The text changed while Gemini was working, so that result was not shown. Send again for these figures.");
      return;
    }
    if (out.r) renderAnswer(out.r); else showSendError(out.err);
  }

  var reduced = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function scrollTo(node, block) { node.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: block || "start" }); }

  function renderAnswer(r, opts) {
    var who = $("gWho");
    /* A good answer clears whatever the last failure left on the pills. */
    lastFail = null; status();
    var cloud = r.source === "in_cloud";
    var rec = $("gRecorded");
    rec.hidden = !r.recorded;
    if (r.recorded) {
      rec.textContent = "Recorded answer. No model could be reached here just now, so this is a real Gemini answer (" + r.model + ") to the same " +
        "invented sample, recorded on " + new Date(r.capturedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) +
        " and replayed. The replay itself sends nothing.";
      who.className = "answered recorded-src";
      who.textContent = "Recorded Gemini answer (" + r.model + ")" + (r.latencyMs ? " · took " + (r.latencyMs / 1000).toFixed(1) + " s when recorded" : "") +
        " · real names in its request: " + r.evidence.nameHits + " of " + r.evidence.namesChecked + " checked";
    } else {
      who.className = "answered " + (cloud ? "cloud" : "device");
      who.textContent = (cloud ? "Answered by cloud Gemini (" + r.model + ")" : "Answered by Gemini Nano on this device") +
        (r.fallbackFrom === "cloud" ? " · the cloud couldn't answer, so Nano answered here instead" : "") +
        (r.sourceVerified ? "" : " (reported by route, not by the SDK)") + " · " + (r.latencyMs / 1000).toFixed(1) + " s" +
        (cloud ? " · disguised text seen in this page's request to Firebase AI: " + (r.evidence.bodyObserved ? r.evidence.observedChars.toLocaleString("en-IN") + " characters" : "no") +
          " · real names in it: " + r.evidence.nameHits + " of " + r.evidence.namesChecked + " checked"
          : r.evidence.bodyObserved ? " · the disguised text was sent to the cloud first (" + r.evidence.observedChars.toLocaleString("en-IN") +
            " characters), then Nano answered · real names in it: " + r.evidence.nameHits + " of " + r.evidence.namesChecked + " checked"
          : " · no request to Firebase AI");
    }
    renderBody(r);
    lastRecordable = !!r.recordable;
    /* A tool for making the demo recording, shown only with ?record=1. */
    $("gSaveRow").hidden = !(r.recordable && /[?&]record=1\b/.test(location.search));
    $("gSaveRec").textContent = "Save this answer as the demo recording";
    if (!r.ok) { msg("gSendMsg", "The model answered but not in the JSON shape asked for, so nothing was restored. The rules' figures above stand.", true); show("gAnswer", true); return; }
    var x = r.restored;
    /* A model figure that is not one of the rules' exact figures is marked
     * "about" and shown next to the rules figure. */
    /* compared with the rules on the SAME totals Gemini saw (fixed-price items stay on the device) */
    var rules = prepared.sentSummary || prepared.summary;
    /* The big numbers are ALWAYS the rules' exact figures from step 02, on every
     * route: a model (Nano above all) can add up wrong. The model's own sum, on the
     * totals it was shown, is only a small check underneath. */
    var full = prepared.summary;
    var said = function (v, same, fmt) { return v == null ? "the model gave no figure" : (same ? "the model's own sum agrees: " : "the model's own sum differs: about ") + fmt(v); };
    $("aSpend").textContent = H.ghost.rupees(full.spend);
    $("aSpendS").textContent = "the rules' figure · " + said(x.spend, x.spendExact || (r.agreement && r.agreement.spend), H.ghost.rupees) +
      " (checked against the " + H.ghost.rupees(rules.spend) + " of spending Gemini was shown" + (full.grossSpend - rules.spend >= 1 ? ", without the fixed plans kept on this device)" : ")") +
      (full.grossSpend - rules.spend >= 1 ? ". Your gross spending here is " + H.ghost.rupees(full.grossSpend) + "; Gemini was shown " + H.ghost.rupees(rules.spend) +
        ". The other " + H.ghost.rupees(full.grossSpend - rules.spend) + " (fixed-price items and lines the rules could not sort) stayed on this device" : "");
    $("aRentL").textContent = full.rentEmiBase === "income" ? "Rent + EMI of monthly income" : "Rent + EMI of spending (no income found)";
    $("aRent").textContent = pct(full.rentEmiShare);
    $("aRentS").textContent = "the rules' figure · " + said(x.rentEmiShare, r.agreement && r.agreement.rentEmiShare, pct) + " (share of the spending it was shown)";
    if (full.savingsRate == null) notYet($("aSave"), "Not calculated: no income found"); else $("aSave").textContent = pct(full.savingsRate);
    $("aSaveS").textContent = full.savingsRate == null ? "Income not detected, so the savings rate can't be calculated" : "the rules' figure · income never leaves this device, so only the rules work this out";
    var tips = $("aTips"); clear(tips);
    x.tips.forEach(function (t) {
      var li = el("li", t.text);
      if (t.from === "rules") li.appendChild(el("span", "from the rules on this device", "src"));
      tips.appendChild(li);
    });
    if (!x.tips.length) tips.appendChild(el("li", "No advice came back.", "note"));
    else tips.appendChild(el("li", "Each saving is a what-if worked out from your numbers, not a promise. An EMI only changes through your lender (prepaying, a longer tenure or refinancing).", "note"));
    if (x.tipsDropped) tips.appendChild(el("li", x.tipsDropped + " model tip(s) left out: no clear action, or a cut of the whole amount.", "note"));
    /* The same gaps and the same limit that decided each result (rounded to 0.1
     * before comparing), so the sentence can never contradict the check. */
    var a = r.agreement || {}, g = a.gaps || {}, lim = a.tolerancePct;
    var one = function (n) { return n == null ? "?" : (Math.round(n * 10) / 10).toFixed(1); };
    var mark = function (k, unit) { return (a[k] ? "agrees" : "differs") + " (" + one(g[k]) + unit + ")"; };
    /* With no income in the month, there is no percentage to give: say so. */
    var incomeMark = rules.income > 0 ? mark("income", "%") : (a.income ? "agrees (none in the month)" : "differs (the model found income the rules did not)");
    /* Income never leaves (a known salary would reveal the secret number), so the
     * model's maths can only be checked on spending. */
    var incomeKept = !rules.income && prepared.summary.income > 0;
    $("aAgree").textContent = "Checked against the rules: amounts within " + one(lim) + "%, shares within " + one(lim) +
      " points. Spend Gemini was shown (" + H.ghost.rupees(rules.spend) + ") " + mark("spend", "%") + " · rent+EMI share of spending " + mark("rentEmiShare", " pts") +
      (incomeKept ? " · income and savings rate stay on this device" : " · income " + incomeMark + " · savings rate " + mark("savingsRate", " pts")) +
      ". Where they differ, trust step 02.";
    /* A cloud route that ended on this device says so where the eye is. */
    if (r.fallbackFrom === "cloud" && !r.recorded)
      msg("gSendMsg", (typeof navigator !== "undefined" && navigator.onLine === false ? "The cloud was not reached (this device is offline)" : "The cloud couldn't answer") +
        ", so Gemini Nano answered on this device instead." + (r.evidence && r.evidence.bodyObserved ? " The disguised totals may have left before the cloud failed." : " Nothing left this device."));
    show("gAnswer", true);
    if (!(opts && opts.noScroll)) scrollTo($("gAnswer"));
  }

  /* The live request body (what the page's own fetch() sent), pretty-printed.
   * It holds only scaled category totals: no names, no single payments. */
  function renderBody(r) {
    var raw = r.evidence && r.evidence.body;
    var box = $("gBodyBox");
    box.hidden = !raw; box.open = false;
    if (!raw) return;
    var pretty = raw;
    try { pretty = JSON.stringify(JSON.parse(raw), null, 2); } catch (e) { /* plain text (a recording's prompt) */ }
    $("gBody").textContent = pretty;
    $("gBodySum").textContent = (r.recorded ? "Show the request Gemini received when this was recorded" : "Show the full request Gemini actually received") +
      " (" + raw.length.toLocaleString("en-IN") + " characters: the disguised text plus the answer format)";
    $("gBodyNote").textContent = r.recorded ? "From the recording: the disguised sample, as it was sent then."
      : "Captured from this page's own fetch() call to the Firebase AI endpoint, exactly as sent. The check watches that call only, not other browser traffic (fonts, App Check, page files), which carries none of your entries. Look for any real name, account number or real rupee amount: there are none. The totals are scaled by a secret factor between 0.25× and 4×. This shows what this browser sent; it can't prove what Google keeps.";
  }

  /* --------------------------- demo recording --------------------------- */
  var recording = null, recordingAsked = false, lastRecordable = false;
  /* Asked for only when a replay is about to be used, so a normal page load
   * never requests a file that may not be in the build. A missing file is the
   * ordinary "none bundled" state, not an error. */
  function loadRecording() {
    if (recordingAsked) return Promise.resolve(recording);
    recordingAsked = true;
    return fetch("./ghost-demo-recording.json", { cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (j) { recording = j && j.schema ? j : null; })
      .catch(function () { recording = null; })
      .then(function () { return recording; });
  }
  function saveRecording() {
    var rec = H.ghost.lastRecording();
    if (!rec) return;
    var blob = new Blob([JSON.stringify(rec, null, 2) + "\n"], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "ghost-demo-recording.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    $("gSaveRec").textContent = "Saved: ghost-demo-recording.json";
  }

  /* ------------------------------ demo mode ------------------------------
   * One click plays the whole flow on the invented sample with captions. The
   * click on "Play the demo" is the approval to send the sample's disguised
   * lines. If no model answers, a recorded real Gemini answer is replayed and
   * labelled; with no recording, the rules' answer stands and the caption says so. */
  var demo = { on: false, stop: false };
  var STEPS = 6;
  function wait(ms) {
    return new Promise(function (resolve, reject) {
      var t0 = Date.now();
      /* Tests may speed the demo up; a person watching gets the real pacing. */
      var speed = typeof window.__ghostDemoSpeed === "number" && window.__ghostDemoSpeed > 0 ? window.__ghostDemoSpeed : 1;
      (function tick() {
        if (demo.stop) return reject(new Error("stopped"));
        if (Date.now() - t0 >= ms / speed) return resolve();
        setTimeout(tick, 20);
      })();
    });
  }
  /* Captions take plain strings; <b>…</b> (this device) and <em>…</em> (Gemini)
   * are built as elements, never parsed as HTML. */
  function caption(n, text) {
    $("gCapN").textContent = n ? n + " / " + STEPS : "";
    var t = $("gCapT"); clear(t);
    String(text).split(/(<b>.*?<\/b>|<em>.*?<\/em>)/).forEach(function (part) {
      var m = part.match(/^<(b|em)>(.*)<\/\1>$/);
      t.appendChild(m ? el(m[1], m[2]) : document.createTextNode(part));
    });
  }
  function light(id, on) {
    var tr = document.querySelector('#gLens tr[data-id="' + id + '"]');
    if (tr) tr.classList.toggle("is-lit", !!on);
    return tr;
  }

  /* Stop works while a model is still being waited for; the late result is ignored. */
  function unlessStopped(promise) {
    return new Promise(function (resolve, reject) {
      var t = setInterval(function () { if (demo.stop) { clearInterval(t); reject(new Error("stopped")); } }, 50);
      promise.then(function (v) { clearInterval(t); resolve(v); }, function (e) { clearInterval(t); reject(e); });
    });
  }
  /* The demo owns the page while it plays: its inputs wait. */
  function lockInputs(on) {
    ["gRoute", "gSampleSms", "gSampleBudget", "gRead"].forEach(function (id) { $(id).disabled = on; });
    $("gInput").readOnly = on;
    sendLabel();
  }

  async function runDemo(event) {
    if (demo.on) return;
    demo.on = true; demo.stop = false;
    var btn = $("ghostDemoBtn");
    btn.disabled = true;
    lockInputs(true);
    document.body.classList.add("demo-on");
    $("gCap").hidden = false;
    try {
      /* 1. The input */
      caption(1, "Twelve real-looking bank and UPI alerts for one month. They stay <b>in this tab</b>.");
      msg("gReadMsg", "");
      show("gAnswer", false); show("gLocal", false); show("gReceiptStep", false);
      scrollTo($("gInput"), "center");
      var lines = H.ghost.samples.sms.split("\n");
      $("gInput").value = "";
      for (var i = 0; i < lines.length; i++) { $("gInput").value += (i ? "\n" : "") + lines[i]; $("gInput").scrollTop = 1e6; await wait(reduced() ? 40 : 180); }
      await wait(2500);

      /* 2. Rules on the device */
      await read();
      scrollTo($("gLocal"));
      caption(2, "Plain code <b>on this device</b> reads them: what you spent, your rent + EMI share, your savings rate. No AI yet.");
      await wait(6500);

      /* 3. The disguise */
      scrollTo($("gReceiptStep"));
      caption(3, "Before anything leaves, payments become one total per category, each multiplied by a <b>secret number</b>. Money in, savings and fixed-price items like Netflix stay here.");
      await wait(3000);
      var ids = ["debit|rent", "debit|food", "withheld"];
      for (var j = 0; j < ids.length; j++) {
        var tr = light(ids[j], true);
        if (tr) tr.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
        await wait(2200);
        light(ids[j], false);
      }

      /* 4. Why the maths survives */
      scrollTo($("gWhy"), "center");
      caption(4, "Multiplying everything by one number keeps every proportion. Same share on <em>Gemini's numbers</em> as on yours.");
      await wait(6500);

      /* 5. Send, or replay a recording */
      scrollTo($("ghostSendBtn"), "center");
      caption(5, willRunOnDevice() ? "Giving only the disguised lines to <b>Gemini Nano on this device</b>…"
        : "Sending only the disguised lines to <em>Gemini</em>…");
      var out = await unlessStopped(trySend(event));
      if (demo.stop) throw new Error("stopped");
      if (out.r && out.r.ok) {
        renderAnswer(out.r, { noScroll: true });
        caption(5, out.r.source === "in_cloud"
          ? "<em>Cloud Gemini</em> answered in " + (out.r.latencyMs / 1000).toFixed(1) + " s. It saw only category totals in fake numbers: no names."
          : "<b>Gemini Nano on this device</b> answered in " + (out.r.latencyMs / 1000).toFixed(1) + " s." +
            (out.r.fallbackFrom === "cloud" ? " The cloud was not reached." : " Nothing left the device."));
      } else {
        var played = false;
        var rec = recording || (await unlessStopped(loadRecording()));
        if (rec) {
          try { renderAnswer(await H.ghost.replay(rec), { noScroll: true }); played = true; } catch (e) { played = false; }
        }
        if (played) {
          caption(5, "No model could be reached here, so this plays a <em>recorded real Gemini answer</em> to the same sample. It is labelled on screen.");
        } else {
          showSendError(out.err);
          caption(5, "No model could be reached here and no recorded answer is bundled, so the <b>rules' figures</b> above are the answer.");
        }
      }
      await wait(5000);

      /* 6. Back in real rupees + the receipt */
      if (!$("gAnswer").hidden) {
        scrollTo($("gAnswer"));
        caption(6, "Back <b>on this device</b>: divided by the secret number. Tips in real rupees.");
        await wait(6500);
        if (!$("gBodyBox").hidden) {
          $("gBodyBox").open = true;
          scrollTo($("gBodyBox"), "start");
          caption(6, "The privacy receipt: the request <em>Gemini</em> received. Category totals in scaled numbers only, no name or real amount.");
          await wait(7000);
        }
      }
      caption(0, "Ghost-Math: Gemini gives the advice without your names or real rupees.");
      await wait(5000);
    } catch (e) {
      /* stopped, or a step failed: leave the page as it is */
    } finally {
      document.querySelectorAll("#gLens tr.is-lit").forEach(function (t) { t.classList.remove("is-lit"); });
      $("gCap").hidden = true;
      document.body.classList.remove("demo-on");
      btn.disabled = false;
      demo.on = false;
      lockInputs(false);
    }
  }

  function start(api) {
    clearTimeout(bootTimer);
    if (bootWarned) msg("gReadMsg", "");
    H = api;
    var r = H.getMode();
    $("gRoute").value = r === "prefer_in_cloud" || r === "only_on_device" ? r : "prefer_on_device";
    $("gRoute").addEventListener("change", function () { H.setMode($("gRoute").value); sendLabel(); });
    $("gSampleSms").addEventListener("click", function () { $("gInput").value = H.ghost.samples.sms; read(); });
    $("gSampleBudget").addEventListener("click", function () { $("gInput").value = H.ghost.samples.budget; read(); });
    $("gRead").addEventListener("click", read);
    $("gInput").addEventListener("input", function () {
      if (readText == null || $("gInput").value === readText) return;
      /* The figures, the disguise and any answer below were for the old text. */
      gen++; prepared = null; readText = null;
      clearAnswer(); clearSendError();
      show("gLocal", false); show("gReceiptStep", false);
      msg("gReadMsg", "The text changed. Press “Read it on this device” again for new figures.");
      sendLabel();
    });
    $("ghostSendBtn").addEventListener("click", send);
    /* Retry is the same click as send: a fresh user gesture for the model call. */
    $("gSendRetry").addEventListener("click", send);
    $("ghostDemoBtn").addEventListener("click", runDemo);
    $("gCapStop").addEventListener("click", function () { demo.stop = true; });
    $("gSaveRec").addEventListener("click", saveRecording);
    $("gNanoBtn").addEventListener("click", function () { if (H.downloadNano) H.downloadNano(); status(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && demo.on) demo.stop = true; });
    /* Clicking a row (or focusing it) lights both halves of that entry. */
    $("gLens").addEventListener("click", function (e) {
      var tr = e.target.closest && e.target.closest("tr");
      if (!tr || demo.on) return;
      var was = tr.classList.contains("is-lit");
      document.querySelectorAll("#gLens tr.is-lit").forEach(function (t) { t.classList.remove("is-lit"); });
      if (!was) tr.classList.add("is-lit");
    });
    /* The rows can be focused, so Enter and Space light them like a click. */
    $("gLens").addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      var tr = e.target.closest && e.target.closest("tr");
      if (!tr || tr !== e.target) return;
      e.preventDefault();
      tr.click();
    });
    status();
    setInterval(status, 2000);
  }

  /* If the main script never arrives, say so instead of leaving dead buttons.
     The bundle is a module and may still be parsing when this file runs, so
     wait for it rather than assuming it is already there. */
  var bootTimer = 0, bootPoller = 0, booted = false, bootWarned = false;
  function boot(H) {
    if (booted) return;
    booted = true;
    if (bootTimer) { clearTimeout(bootTimer); bootTimer = 0; }
    if (bootPoller) { clearInterval(bootPoller); bootPoller = 0; }
    start(H);
  }
  if (window.AionHybrid) boot(window.AionHybrid);
  else {
    bootTimer = setTimeout(function () {
      bootTimer = 0; bootWarned = true;
      msg("gReadMsg", "The app has not finished loading, so the buttons do not work yet. If this stays, check your connection and reload the page.", true);
    }, 8000);
    if (window.AionHybridReady) window.AionHybridReady.then(boot);
    bootPoller = setInterval(function () {
      if (!window.AionHybrid) return;
      clearInterval(bootPoller);
      boot(window.AionHybrid);
    }, 50);
  }
})();
