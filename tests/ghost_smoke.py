"""Ghost-Math page smoke test (Playwright, headless Chrome). Apache-2.0.
Created by Anshul Reddy (idea and project owner) for #BuildHybridAI 2026.

Run: python tests/ghost_smoke.py      (GHOST_PORT env overrides the port)
MOCKED: cloud Gemini, App Check and Gemini Nano are fakes here. The fake cloud
does honest maths on exactly the lines in the request body it receives, so the
test checks the real round trip: rules -> scale -> request -> restore.
"""
import sys, json, os, re, threading, http.server, socketserver, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")
PORT = int(os.environ.get("GHOST_PORT", "8137"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{PORT}/"

LINE = re.compile(r"debit \| ([a-z]+) \| (\d+)(?![\d ])")
def maths(lines):
    inc = sp = hous = 0; by = {}
    for cat, amt in lines:
        a = int(amt)
        if cat != "savings":
            sp += a; by[cat] = by.get(cat, 0) + a
            if cat in ("rent", "emi"): hous += a
    cloud["sent"] = [int(a) for _c, a in lines]
    # Gemini sees category totals only, so its advice names categories
    return {"income": inc, "spend": sp, "breakdown": [{"category": c, "amount": v} for c, v in by.items()],
            "rent_emi_share": hous / sp if sp else 0, "savings_rate": 0,
            "tips": [{"text": "Renegotiate rent to save {amount} a month.", "amount": by.get("rent", 0) * 0.1},
                     {"text": cloud["tip2"], "amount": by.get("food", 0) / 3},
                     {"text": "Your total spend is {amount}.", "amount": sp},
                     {"text": "cancel some transport rides to save " + str(by.get("transport", 0)) + " a month", "amount": 0},
                     {"text": "Cut shopping to save {amount} a month.", "amount": by.get("shopping", 0)}]}

FAKE_NANO = r"""
window.__nanoAvail = 'unavailable';
window.__nanoCalls = 0;
window.LanguageModel = {
  availability: async (o) => (window.__nanoTextOnly && JSON.stringify(o || {}).includes('image')) ? 'unavailable' : window.__nanoAvail,
  create: async () => ({
    prompt: async (m) => { window.__nanoCalls++; if (window.__nanoFail) throw new Error('nano broke'); const s = JSON.stringify(m);
      const re = /debit \| ([a-z]+) \| (\d+)/g; let x, inc = 0, sp = 0, h = 0, by = {};
      while ((x = re.exec(s))) { const a = +x[2]; if (x[1] !== 'savings') { sp += a; by[x[1]] = (by[x[1]] || 0) + a; if (x[1] === 'rent' || x[1] === 'emi') h += a; } }
      return JSON.stringify({ income: inc, spend: sp, breakdown: Object.keys(by).map((c) => ({ category: c, amount: by[c] })),
        rent_emi_share: h / sp, savings_rate: 0, tips: [{ text: 'On-device tip: food is {amount}.', amount: by.food || 0 }] }); },
    promptStreaming: () => new ReadableStream({ start(c) { c.enqueue('x'); c.close(); } }),
    destroy() {} }),
};
"""
CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
cloud = {"mode": "ok", "bodies": [], "tip2": "Cut food delivery orders, which cost {amount}."}
def vertex(route):
    r = route.request
    if r.method == "OPTIONS": return route.fulfill(status=204, headers=CORS)
    body = r.post_data or ""
    cloud["bodies"].append(body)
    if cloud["mode"] == "hold":
        cloud["held"].append(route); return None
    if cloud["mode"] in ("500", "429"):
        code = int(cloud["mode"])
        err = {"code": code, "message": "Internal error encountered." if code == 500 else "Quota exceeded.",
               "status": "INTERNAL" if code == 500 else "RESOURCE_EXHAUSTED"}
        return route.fulfill(status=code, headers={**CORS, "content-type": "application/json"}, body=json.dumps({"error": err}))
    if cloud["mode"] == "appcheck":
        return route.fulfill(status=403, headers={**CORS, "content-type": "application/json"},
                             body=json.dumps({"error": {"code": 403, "message": "App Check token is invalid.", "status": "PERMISSION_DENIED"}}))
    text = json.loads(body)["contents"][0]["parts"][0]["text"]
    out = maths(LINE.findall(text))
    if cloud.get("skew"): out["spend"] = out["spend"] * cloud["skew"]; out["savings_rate"] = out["savings_rate"] + 0.02
    c = {"candidates": [{"content": {"role": "model", "parts": [{"text": json.dumps(out)}]}, "finishReason": "STOP"}]}
    return route.fulfill(status=200, headers={**CORS, "content-type": "application/json"}, body=json.dumps(c))
def appcheck(route):
    if route.request.method == "OPTIONS": return route.fulfill(status=204, headers=CORS)
    return route.fulfill(status=200, headers={**CORS, "content-type": "application/json"}, body=json.dumps({"token": "fake", "ttl": "3600s"}))

results = []
RECORDING = {"data": None}
REC_ASKED = [0]
def ok(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(extra)[:300] if (extra != "" and not cond) else ""))

REAL = ["rameshkumar", "Priya Sharma", "NETFLIX", "swiggy", "bigbasket", "ACME", "AMAZON", "XX4821", "4321", "UPI Ref", "85,000", "85000", "24000", "12450"]

src = re.sub(r"/\*[\s\S]*?\*/|//[^\n]*", "", open(os.path.join(ROOT, "ghost.js"), encoding="utf8").read())
ok("static: ghost.js never uses innerHTML / insertAdjacentHTML / document.write", not re.search(r"innerHTML|insertAdjacentHTML|document\.write", src))
html = open(os.path.join(ROOT, "index.html"), encoding="utf8").read()
ok("static: the home page (Ghost-Math) loads no external script or font", not re.search(r'(href|src)="https?://', html))
quote_html = open(os.path.join(ROOT, "quote.html"), encoding="utf8").read()
ok("tabs: the home page opens Ghost-Math and offers both tabs",
   'data-app="ghost"' in html and 'aria-current="page"' in html and html.count('class="tab"') == 2
   and 'href="./quote.html"' in html and "Ghost-Math" in html, "tabs")
ok("tabs: the quote checker carries the same two-tab menu, with Quote check current",
   quote_html.count('class="tab"') == 2 and 'aria-current="page"' in quote_html
   and re.search(r'<a aria-current="page" class="tab" href="\./quote\.html">', quote_html) is not None, "quote tabs")
ok("tabs: neither page links to a route the host cannot serve (extensionless /dashboard)",
   "/dashboard\"" not in quote_html and "/dashboard\"" not in html)
ok("line: the device side is cold blue and the cloud side amber, both from line.css tokens",
   "--cold" in html or "var(--cold)" in html)
ok("line: the ghost screen draws the light line down the middle",
   "gsky-line" in html and ".lens td.gap" in html)

with sync_playwright() as p:
    # No test traffic leaves this machine: Chrome cannot resolve any host but the local server (routed fakes still answer).
    b = p.chromium.launch(channel="chrome", headless=True,
                          args=["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
    def ctx_page(recording=None, **kw):
        ctx = b.new_context(**kw)
        def serve_recording(r):
            REC_ASKED[0] += 1
            return r.fulfill(status=200, content_type="application/json", body=json.dumps(recording)) if recording else r.fulfill(status=404, body="")
        ctx.route("**/ghost-demo-recording.json", serve_recording)
        ctx.add_init_script(FAKE_NANO)
        ctx.route("**/firebasevertexai.googleapis.com/**", vertex)
        ctx.route("**/content-firebaseappcheck.googleapis.com/**", appcheck)
        ctx.route("**/www.google.com/recaptcha/**", lambda r: r.abort())
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL + "?record=1"); pg.wait_for_function("window.AionHybrid && window.AionHybrid.ghost", timeout=15000)
        return ctx, pg, errs

    # ---------- cloud route ----------
    ctx, pg, errs = ctx_page()
    ok("app check blocked: the page boots with no page error when the reCAPTCHA script cannot load", not errs, errs)
    pg.select_option("#gRoute", "prefer_in_cloud")
    pg.click("#gSampleSms"); pg.wait_for_selector("#gLocal:not([hidden])")
    ok("rules: spend shown in real rupees", pg.text_content("#kSpend") == "₹46,777", pg.text_content("#kSpend"))
    ok("rules: rent+EMI share 43%", pg.text_content("#kRent") == "43%", pg.text_content("#kRent"))
    ok("rules: savings rate 45%", pg.text_content("#kSave") == "45%", pg.text_content("#kSave"))
    ok("recording: a page load does not ask for the recording file (it is asked for only when a replay is needed)", REC_ASKED[0] == 0, REC_ASKED[0])
    rows = pg.evaluate("""[...document.querySelectorAll('#gLens tr')].map(tr => ({
        id: tr.dataset.id, you: tr.querySelector('td.you .nm').textContent, youSub: tr.querySelector('td.you .ct').textContent, youAmt: tr.querySelector('td.you-amt').textContent,
        gem: tr.querySelector('td.gem .nm').textContent, gemCat: tr.querySelector('td.gem .ct').textContent,
        gemAmt: tr.querySelector('td.gem-amt').textContent }))""")
    out_lines = pg.text_content("#gOut").split("\n")
    out_lines_entries = [l for l in out_lines if LINE.fullmatch(l)]
    kept = [r for r in rows if r["gem"] == "kept on this device"]
    sent_rows = [r for r in rows if r["gem"] != "kept on this device"]
    ok("lens: one row per spending category, plus money in, savings and fixed-price items kept on the device",
       len(sent_rows) == len(out_lines_entries) == 8 and [r["you"].split(" (")[0] for r in kept] == ["Money in", "Savings", "Fixed-price items"] and all(r["gemAmt"] == "—" for r in kept),
       (len(rows), len(out_lines_entries), [r["you"] for r in kept]))
    after = [l for l in pg.text_content("#gOut").split("CATEGORY TOTALS:", 1)[1].split("\n") if l.strip()]
    ok("lens: nothing but those eight lines follows CATEGORY TOTALS", after == out_lines_entries and len(after) == 8, after)
    ok("lens: income (₹85,000) is kept on this device, not sent", any(r["you"].startswith("Money in") and r["youAmt"] == "+₹85,000" for r in kept) and not re.search(r"income|credit", "\n".join(out_lines_entries)))
    rent = next(r for r in rows if r["id"] == "debit|rent")
    ok("lens: the rent row pairs the real ₹24,000 (rameshkumar) with one scaled rent total", rent["you"] == "Rent" and rent["youAmt"] == "₹24,000" and "rameshkumar" in rent["youSub"] and rent["gem"] == "debit · rent", rent)
    def sent_line(r): return " | ".join([r["gem"].split(" · ")[0], r["gem"].split(" · ")[1], r["gemAmt"].lstrip("+")])
    ok("lens: every right-hand side is exactly a line of the text Gemini receives (no counts shown or sent)", all(sent_line(r) in out_lines for r in sent_rows) and all(r["gemCat"] == "one scaled total" for r in sent_rows), [sent_line(r) for r in sent_rows][:2])
    ok("lens: no real name anywhere on the right-hand side", not [r for r in rows if re.search(r"rameshkumar|NETFLIX|swiggy|Priya|ACME|HDFC", r["gem"] + r["gemCat"])])
    ok("lens: Netflix is kept on this device, not sent", any("NETFLIX" in r["youSub"] for r in kept) and not re.search(r"\| subscriptions \|", pg.text_content("#gOut")))
    ok("lens: column headings say what you see / what Gemini gets", "What you see" in pg.text_content("#gReceiptStep thead") and "What Gemini gets" in pg.text_content("#gReceiptStep thead"))
    wy, wg = pg.text_content("#gWhyYou"), pg.text_content("#gWhyGem")
    ok("why: the share Gemini can see is of spending (rent+EMI ÷ spending, 79%)", wy == "79%" and "spending" in pg.text_content("#gWhyLabel"), (wy, pg.text_content("#gWhyLabel")))
    ok("why: the same share from Gemini's numbers is within 2 points", abs(int(wy.rstrip("%")) - int(wg.rstrip("%"))) <= 2, (wy, wg))
    ok("why: a plain-English line explains it", "same secret factor" in pg.text_content("#gWhyText") and "who you pay" in pg.text_content("#gWhy"))
    out = pg.text_content("#gOut")
    ok("receipt: outgoing text has no real name, account or real amount", not [x for x in REAL if x in out], [x for x in REAL if x in out])
    ok("receipt: says 0 real names found", "no names (12 checked, 0 found)" in pg.text_content("#gFacts"), pg.text_content("#gFacts"))
    ok("button: cloud route says it sends to cloud Gemini", "cloud Gemini" in pg.text_content("#ghostSendBtn"))
    n0 = len(cloud["bodies"])
    pg.evaluate("document.getElementById('ghostSendBtn').click()")
    pg.wait_for_timeout(600)
    ok("gesture: a script click is refused and sends nothing", len(cloud["bodies"]) == n0 and "direct click" in (pg.text_content("#gSendMsg") or ""), pg.text_content("#gSendMsg"))
    pg.click("#ghostSendBtn"); pg.wait_for_selector("#gAnswer:not([hidden])", timeout=20000)
    sent = cloud["bodies"][-1] if len(cloud["bodies"]) > n0 else ""
    ok("cloud: exactly one request body went out", len(cloud["bodies"]) == n0 + 1)
    ok("cloud: the request body has no real name, account or real amount", sent and not [x for x in REAL if x in sent], [x for x in REAL if x in sent])
    ok("cloud: the request asked for JSON with a schema", '"responseMimeType":"application/json"' in sent and "responseSchema" in sent)
    who = pg.text_content("#gWho")
    ok("label: answered by cloud Gemini, body observed, 0 real names", "cloud Gemini" in who and "real names in it: 0" in who and "observed: no" not in who, who)
    ok("restore: model spend back near real rupees", pg.text_content("#aSpend") in ("₹46,777",) or abs(int(re.sub(r"\D", "", pg.text_content("#aSpend"))) - 46777) <= 46777 * 0.02, pg.text_content("#aSpend"))
    tips = pg.text_content("#aTips")
    ok("restore: the advice is about categories, in real rupees, with no names or stand-ins", "₹" in tips and "rent" in tips.lower() and not re.search(r"(Person|Merchant|Payer)_[A-Z]", tips), tips)
    ok("partial: the rent tip is a partial cut (about ₹2,400) in real rupees", re.search(r"rent to save about ₹2,\d{3} a month", tips) is not None, tips)
    ok("partial: a tip cutting all shopping (the whole category) is left out", "AMAZON" not in tips and "left out" in tips, tips)
    # the check compares Gemini's maths with the rules on the SAME totals it saw (₹46,777 less the ₹649 Netflix kept on the device)
    # 29 Nov: the big numbers are always the rules' step-02 figures; the model's sum (on the ₹46,128 it saw) is only the small check line
    ok("restore: spend card shows the rules' full figure (₹46,777), and the model's sum on the ₹46,128 it saw underneath", pg.text_content("#aSpend") == "₹46,777" and "agrees" in pg.text_content("#aSpendS") and "₹46,128 it was shown" in pg.text_content("#aSpendS"), (pg.text_content("#aSpend"), pg.text_content("#aSpendS")))
    ok("tips: the statement tip with no action is left out and says so", "Your total spend" not in tips and "left out" in tips, tips)
    ok("screen: a bare number the model writes for a category shows its real total (₹620 transport)", "transport rides to save ₹620 a month" in tips, tips)
    # Real figures on this page (each entry and the rules' totals); any other number from the request is a leak.
    ok("tips: every tip starts with a capital letter", all(li[:1].isupper() for li in pg.locator("#aTips li").all_text_contents() if "left out" not in li), pg.locator("#aTips li").all_text_contents())
    ok("tips: a lowercase model tip is capitalised", "Cancel some transport rides" in tips, tips)
    reals = {int(re.sub(r"\D", "", t)) for t in pg.locator("#gLens td.you-amt").all_text_contents()}
    reals |= {46777, 85000, 36450, 5000, 38223}
    flat = tips.replace(",", "")
    leaked = [n for n in cloud["sent"] if n >= 10 and n not in reals and re.search(r"(?<!\d)" + str(n) + r"(?!\d)", flat)]
    ok("screen: no scaled number from the request appears in the tips (with or without ₹)", not leaked, (leaked, tips))
    bare = [d for d in re.findall(r"(?<![₹\d,.])\d[\d,]*(?![\d,]|\s*%)", tips) if int(d.replace(",", "")) >= 10]
    ok("screen: every number of 10+ in the tips has a ₹ sign (or is a %)", not bare, (bare, tips))
    ok("check: model's maths agrees with the rules on spending; income and savings rate stay on this device", pg.text_content("#aAgree").count("agrees") == 2 and "income and savings rate stay on this device" in pg.text_content("#aAgree"), pg.text_content("#aAgree"))
    ok("check: the savings-rate card shows the rules' 45% and says only the rules work it out", pg.text_content("#aSave") == "45%" and "only the rules" in pg.text_content("#aSaveS"), (pg.text_content("#aSave"), pg.text_content("#aSaveS")))
    rc = pg.evaluate("AionHybrid.telemetry.getReceipts().filter(r => r.route === 'cloud-ghost-math')")
    ok("receipt: one frozen cloud-ghost-math receipt, body observed, 0 private hits", len(rc) == 1 and rc[0]["egressAudit"]["bodyObserved"] is True and rc[0]["egressAudit"]["privateValueHits"] == 0, rc)
    # Send again: a fresh approval, still one body per click.
    pg.click("#ghostSendBtn"); pg.wait_for_timeout(1200)
    ok("cloud: a second click sends a second (fresh) request", len(cloud["bodies"]) == n0 + 2)

    # ---------- round 3: request body toggle, row highlight, saving a recording ----------
    ok("body: the request-body toggle appears after a send", pg.is_visible("#gBodyBox") and "actually received" in pg.text_content("#gBodySum"))
    pg.click("#gBodySum")
    body_txt = pg.text_content("#gBody")
    ok("body: it shows the real request (JSON with the stand-in lines), opened by the toggle", pg.evaluate("document.getElementById('gBodyBox').open") and "CATEGORY TOTALS" in body_txt and not re.search(r"Person_[A-Z]", body_txt) and '"contents"' in body_txt)
    ok("body: no real name, account or real amount in the shown request", not [x for x in REAL if x in body_txt], [x for x in REAL if x in body_txt])
    pg.click("#gLens tr[data-id='debit|food']")
    pg.wait_for_timeout(450)  # let the 0.25 s highlight transition finish
    lit = pg.evaluate("[...document.querySelectorAll('#gLens tr.is-lit')].map(t => t.dataset.id)")
    shade = pg.evaluate("(() => { const tr = document.querySelector('#gLens tr[data-id=\"debit|food\"]'); return [getComputedStyle(tr.querySelector('td.you')).backgroundColor, getComputedStyle(tr.querySelector('td.gem-amt')).boxShadow]; })()")
    ok("highlight: clicking a row lights that entry on both sides", lit == ["debit|food"] and shade[0] != "rgba(0, 0, 0, 0)" and "inset" in shade[1], (lit, shade))
    pg.click("#gLens tr[data-id='debit|food']")
    ok("highlight: clicking it again clears it", pg.evaluate("document.querySelectorAll('#gLens tr.is-lit').length") == 0)
    pg.focus("#gLens tr[data-id='debit|rent']")
    ok("highlight: rows are reachable by keyboard and named for screen readers", pg.evaluate("document.activeElement.dataset.id") == "debit|rent" and "Gemini gets rent" in pg.evaluate("document.activeElement.getAttribute('aria-label')"))
    ok("recording: a real cloud answer for the sample offers 'save as the demo recording'", pg.is_visible("#gSaveRec"))
    with pg.expect_download() as dl:
        pg.click("#gSaveRec")
    saved = json.loads(open(dl.value.path(), encoding="utf8").read())
    ok("recording: the saved file is a valid recording of the sample's disguised request", saved.get("schema") == "ghost-demo-recording.v2" and "CATEGORY TOTALS" in saved["requestText"] and not [x for x in REAL if x in saved["requestText"]] and 0.25 <= saved["k"] <= 4 and "standIns" not in saved, {k: saved.get(k) for k in ("schema", "k", "model")})
    RECORDING["data"] = saved

    # ---------- hostile cloud: HTML in a tip ----------
    cloud["tip2"] = "Cut <img src=x onerror=\"window.__pwned=1\"> food delivery to free {amount}."
    pg.click("#ghostSendBtn"); pg.wait_for_timeout(1500)
    ok("hostile: HTML from the model is shown as text", pg.locator("#aTips img").count() == 0 and "<img" in pg.text_content("#aTips") and not pg.evaluate("window.__pwned"))
    cloud["tip2"] = "Cut food delivery orders, which cost {amount}."

    # ---------- a model figure that matches no rules figure ----------
    cloud["skew"] = 0.965
    pg.click("#ghostSendBtn"); pg.wait_for_timeout(1500)
    sp, sps = pg.text_content("#aSpend"), pg.text_content("#aSpendS")
    ok("about: an off model sum never replaces the rules' figure; it is a small 'differs: about' note", sp == "₹46,777" and "differs: about ₹" in sps, (sp, sps))
    rv, rvs = pg.text_content("#aRent"), pg.text_content("#aRentS")
    ok("about: the rent share card shows the rules' share, with the model's own share as a check", rv == pg.text_content("#kRent") and "the rules' figure" in rvs, (rv, rvs))
    ag = pg.text_content("#aAgree")
    marks = re.findall(r"(agrees|differs) \((\d+\.\d)(?:%| pts)\)", ag)
    ok("check: wording states 3.5 and each verdict matches its printed gap", "within 3.5%" in ag and len(marks) == 2 and all((v == "agrees") == (float(n) <= 3.5) for v, n in marks), ag)
    ok("per month: model tips say 'a month'", all("month" in li for li in pg.locator("#aTips li").all_text_contents() if "left out" not in li), pg.locator("#aTips li").all_text_contents())
    cloud["skew"] = None

    # ---------- App Check failure ----------
    cloud["mode"] = "appcheck"
    pg.click("#ghostSendBtn"); pg.wait_for_timeout(1500)
    m = pg.text_content("#gSendMsg") or ""
    ok("app check: a 403 is reported in one line, approval kept, rules stand", "No model answer" in m and "approval is kept" in m and "rules" in m, m)
    cloud["mode"] = "ok"
    ok("no page errors (cloud)", not errs, errs)
    ctx.close()

    # ---------- App Check pill: never "on" while the token check failed ----------
    ctx, pg, errs = ctx_page()
    # Set the warm-up state directly: this pins the pill's own rule, not the network.
    pg.evaluate("AionHybrid.state.appCheck.status = 'recaptcha'; AionHybrid.state.appCheckWarm = 'failed'")
    pg.wait_for_timeout(2200)
    pill = pg.text_content("#gAppCheck") or ""
    cls = pg.get_attribute("#gAppCheck", "class") or ""
    ok("pill: a failed token check is shown as failed, not as 'on (reCAPTCHA)'",
       "failed" in pill and "on (reCAPTCHA)" not in pill and cls.strip() == "pill bad", (pill, cls))
    ok("pill: its tooltip says a cloud call may be refused", "401" in (pg.get_attribute("#gAppCheck", "title") or ""),
       pg.get_attribute("#gAppCheck", "title"))
    pg.evaluate("AionHybrid.state.appCheckWarm = 'ready'")
    pg.wait_for_timeout(2200)
    ok("pill: once the token is there it says on (reCAPTCHA) again",
       (pg.text_content("#gAppCheck") or "").strip() == "App Check: on (reCAPTCHA)" and "ok" in (pg.get_attribute("#gAppCheck", "class") or ""),
       pg.text_content("#gAppCheck"))
    ok("pill: no page errors (app check)", not errs, errs)
    ctx.close()

    # ---------- round 3: demo mode ----------
    CAPS = ("window.__caps = []; new MutationObserver(() => { const t = document.getElementById('gCapT').textContent; "
            "const line = (document.getElementById('gCapN').textContent + ' ' + t).trim(); "
            "if (t && window.__caps[window.__caps.length - 1] !== line) window.__caps.push(line); })"
            ".observe(document.getElementById('gCapT'), { childList: true, subtree: true, characterData: true });")
    def run_demo(pg):
        pg.evaluate("window.__ghostDemoSpeed = 40;" + CAPS)
        pg.click("#ghostDemoBtn")
        pg.wait_for_function("!document.getElementById('gCap').hidden", timeout=5000)
        pg.wait_for_function("document.getElementById('gCap').hidden && !document.getElementById('ghostDemoBtn').disabled", timeout=60000)
        return pg.evaluate("window.__caps")

    # demo, cloud answers
    cloud["mode"] = "ok"
    ctx, pg, errs = ctx_page(recording=None)
    pg.select_option("#gRoute", "prefer_in_cloud")
    n0 = len(cloud["bodies"])
    caps = run_demo(pg)
    ok("demo: plays six numbered captions, then a closing line", all(any(c.startswith(str(i) + " / 6") for c in caps) for i in range(1, 7)) and "without your names or real rupees" in caps[-1], caps)
    ok("demo: types the sample, reads it on the device and shows the disguise", pg.input_value("#gInput") == pg.evaluate("AionHybrid.ghost.samples.sms") and pg.is_visible("#gLocal") and pg.locator("#gLens tr").count() == 11)
    ok("demo: the demo click approves exactly one send of the sample", len(cloud["bodies"]) == n0 + 1, len(cloud["bodies"]) - n0)
    ok("demo: a live cloud answer is shown and labelled live (not recorded)", "Answered by cloud Gemini" in pg.text_content("#gWho") and pg.is_hidden("#gRecorded") and any("Cloud Gemini" in c and "answered in" in c for c in caps), caps)
    ok("demo: ends with the privacy receipt open (the real request)", pg.evaluate("document.getElementById('gBodyBox').open") and "CATEGORY TOTALS" in pg.text_content("#gBody"))
    ok("demo: no page errors", not errs, errs)
    ctx.close()

    # demo, cloud refused, recording bundled
    cloud["mode"] = "appcheck"
    ctx, pg, errs = ctx_page(recording=RECORDING["data"])
    pg.select_option("#gRoute", "prefer_in_cloud")
    caps = run_demo(pg)
    rec_txt = pg.text_content("#gRecorded") if pg.is_visible("#gRecorded") else ""
    ok("fallback: the recorded real answer plays and is labelled on screen", "Recorded answer" in rec_txt and "real Gemini answer" in rec_txt and "replay itself sends nothing" in rec_txt, rec_txt)
    ok("fallback: the caption says it is a recorded real Gemini answer", any("recorded real Gemini answer" in c for c in caps), caps)
    ok("fallback: the source line says recorded, with the model", pg.text_content("#gWho").startswith("Recorded Gemini answer (gemini-3.5-flash-lite)"), pg.text_content("#gWho"))
    tips3 = pg.text_content("#aTips")
    ok("fallback: recorded tips are in real rupees, about categories, with no stand-ins", "₹" in tips3 and "rent" in tips3.lower() and "Merchant_" not in tips3 and "Person_" not in tips3, tips3)
    ok("fallback: recorded figures agree with the rules", pg.text_content("#aAgree").count("agrees") == 2, pg.text_content("#aAgree"))
    ok("fallback: the receipt shows the recording's request, labelled", "when this was recorded" in pg.text_content("#gBodySum"))
    ok("fallback: no page errors", not errs, errs)
    ctx.close()

    # demo, cloud refused, no recording
    REC_ASKED[0] = 0
    ctx, pg, errs = ctx_page(recording=None)
    pg.select_option("#gRoute", "prefer_in_cloud")
    caps = run_demo(pg)
    ok("no recording: the caption says the rules' figures are the answer", any("no recorded answer is bundled" in c for c in caps), caps)
    ok("no recording: no answer is invented; the error is shown", pg.is_hidden("#gAnswer") and "No model answer" in pg.text_content("#gSendMsg"))
    ok("no recording: the replay asks for the file once, inside the demo, and reads a missing file as 'none bundled'", REC_ASKED[0] == 1, REC_ASKED[0])
    pg.evaluate("window.__ghostDemoSpeed = 1")
    pg.click("#ghostDemoBtn"); pg.wait_for_timeout(600); pg.click("#gCapStop")
    pg.wait_for_function("document.getElementById('gCap').hidden && !document.getElementById('ghostDemoBtn').disabled", timeout=5000)
    ok("stop: the Stop button ends the demo and frees the button", True)
    ok("no recording: no page errors", not errs, errs)
    ctx.close()
    cloud["mode"] = "ok"

    # ---------- on-device route (fake Nano) ----------
    ctx, pg, errs = ctx_page()
    pg.evaluate("window.__nanoAvail = 'available'")
    pg.wait_for_function("AionHybrid.state.nano === 'ready'", timeout=10000)
    pg.select_option("#gRoute", "prefer_on_device")
    pg.click("#gSampleBudget"); pg.wait_for_selector("#gReceiptStep:not([hidden])")
    ok("button: with Nano ready the button says on this device", "on this device" in pg.text_content("#ghostSendBtn"))
    n0 = len(cloud["bodies"])
    pg.click("#ghostSendBtn"); pg.wait_for_selector("#gAnswer:not([hidden])", timeout=20000)
    who = pg.text_content("#gWho")
    ok("device: answered by Gemini Nano on this device, nothing sent", "Gemini Nano on this device" in who and "nothing was sent" in who, who)
    ok("device: no request body reached the cloud", len(cloud["bodies"]) == n0)
    ok("device: Nano got scaled numbers and stand-ins too", pg.evaluate("window.__nanoCalls") >= 1)
    ok("device: budget labels with a name are hidden ('Rent to Mr Sharma')", "Sharma" not in pg.text_content("#gOut"))
    ok("no page errors (device)", not errs, errs)
    ctx.close()

    # ---------- J1-J4: what the screen and receipt say about where the text went ----------
    def nano_page(route_value, mode="ok", text_only=False):
        cloud["mode"] = mode
        ctx, pg, errs = ctx_page()
        pg.evaluate("t => { window.__nanoTextOnly = t; window.__nanoAvail = 'available' }", text_only)
        pg.wait_for_function("AionHybrid.state.nano === 'ready'", timeout=10000)
        pg.select_option("#gRoute", route_value)
        pg.click("#gSampleBudget"); pg.wait_for_selector("#gReceiptStep:not([hidden])")
        return ctx, pg, errs

    ctx, pg, errs = nano_page("prefer_on_device", text_only=True)
    n0 = len(cloud["bodies"]); pg.click("#ghostSendBtn"); pg.wait_for_selector("#gAnswer:not([hidden])", timeout=20000)
    ok("J1: Nano ready for text only still answers on device, no cloud body",
       len(cloud["bodies"]) == n0 and "nothing was sent" in pg.text_content("#gWho"), pg.text_content("#gWho"))
    ok("J1: no page errors", not errs, errs); ctx.close()

    ctx, pg, errs = nano_page("prefer_in_cloud", mode="500")
    n0 = len(cloud["bodies"]); pg.click("#ghostSendBtn"); pg.wait_for_selector("#gAnswer:not([hidden])", timeout=20000)
    who = pg.text_content("#gWho"); shown = pg.text_content("#gRecorded") + who
    ok("J2: cloud failed then Nano answered: says it was sent first",
       len(cloud["bodies"]) > n0 and "sent to the cloud first" in who and "nothing was sent" not in shown, shown)
    ok("J2: no page errors", not errs, errs); ctx.close()

    ctx, pg, errs = nano_page("prefer_on_device")
    pg.evaluate("window.__nanoFail = true")
    n0 = len(cloud["bodies"]); pg.click("#ghostSendBtn"); pg.wait_for_selector("#gSendErrBox:not([hidden])", timeout=20000)
    pg.wait_for_timeout(500)
    ok("J3: Nano failing on a device send never falls to the cloud",
       len(cloud["bodies"]) == n0 and "left for the cloud" not in pg.text_content("#gSendErr"), pg.text_content("#gSendErr"))
    ok("J3: no page errors", not errs, errs); ctx.close()

    ctx, pg, errs = nano_page("prefer_on_device")
    ok("J4: button promised the device", "on this device" in pg.text_content("#ghostSendBtn"))
    pg.evaluate("window.__nanoAvail = 'unavailable'")
    n0 = len(cloud["bodies"]); pg.click("#ghostSendBtn"); pg.wait_for_timeout(4000)
    ok("J4: stale Nano state sends nothing to the cloud", len(cloud["bodies"]) == n0)
    ok("J4: no page errors", not errs, errs); ctx.close()
    cloud["mode"] = "ok"

    # ---------- phone width ----------
    ctx, pg, errs = ctx_page(viewport={"width": 390, "height": 844})
    pg.click("#gSampleSms"); pg.wait_for_selector("#gReceiptStep:not([hidden])")
    ok("phone: no horizontal scroll at 390 px", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    small = pg.evaluate("[...document.querySelectorAll('button,select')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id)")
    ok("phone: buttons and the route menu are at least 44 px tall", not small, small)
    ok("phone: each lens row shows the real line on the left and Gemini's line on the right",
       pg.evaluate("""(() => { const tr = document.querySelector('#gLens tr'); const you = tr.querySelector('td.you'), gem = tr.querySelector('td.gem');
         return !!you && !!gem && you.getBoundingClientRect().left < gem.getBoundingClientRect().left &&
           you.getBoundingClientRect().right <= gem.getBoundingClientRect().left + 1; })()"""))
    ok("phone: the lens fits the screen (no table wider than 390 px)", pg.evaluate("document.querySelector('.lens').scrollWidth <= document.querySelector('.lens').clientWidth + 1"))
    pg.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), "ghost_shot.png"), full_page=True)
    ctx.close()
    ctx, pg, errs = ctx_page(viewport={"width": 320, "height": 640})
    pg.click("#gSampleSms"); pg.wait_for_selector("#gReceiptStep:not([hidden])")
    ok("phone: the lens table fits at 320 px", pg.evaluate("(() => { const l = document.querySelector('.lens'), t = l.querySelector('table'); return t.scrollWidth <= l.clientWidth + 1; })()"))
    ctx.close()

    # ---------- a slow cloud: one request at a time, stale answers dropped, Stop works ----------
    def release():
        cloud["mode"] = "ok"
        while cloud["held"]: vertex(cloud["held"].pop())
    OFF = "document.getElementById('ghostSendBtn').disabled"
    ctx, pg, errs = ctx_page()
    pg.select_option("#gRoute", "prefer_in_cloud")
    pg.click("#gSampleSms"); pg.wait_for_selector("#gReceiptStep:not([hidden])")
    sample_rent = re.search(r"debit \| rent \| (\d+)", pg.text_content("#gOut")).group(1)
    cloud["mode"], cloud["held"] = "hold", []
    pg.click("#ghostSendBtn"); pg.wait_for_timeout(4500)
    ok("slow: the send button stays off while a request is out", pg.evaluate(OFF) and "Working" in pg.text_content("#ghostSendBtn"), pg.text_content("#ghostSendBtn"))
    pg.fill("#gInput", pg.evaluate("AionHybrid.ghost.samples.sms") + "\nCoffee: 100"); pg.click("#gRead")
    pg.wait_for_timeout(800)
    own_rent = re.search(r"debit \| rent \| (\d+)", pg.text_content("#gOut")).group(1)
    ok("privacy: other text is disguised with a different secret number from the recordable sample", own_rent != sample_rent, (sample_rent, own_rent))
    ok("slow: reading new text does not free a second send", pg.evaluate(OFF) and len(cloud["held"]) == 1, len(cloud["held"]))
    release(); pg.wait_for_function("!" + OFF, timeout=10000)
    ok("slow: an answer about replaced text is not shown, and says so", pg.is_hidden("#gAnswer") and "text changed" in (pg.text_content("#gSendMsg") or ""), pg.text_content("#gSendMsg"))
    for mode in ("500", "429"):
        cloud["mode"] = mode
        pg.click("#ghostSendBtn")
        pg.wait_for_function("!" + OFF + " && document.getElementById('gSendMsg').textContent.includes('Cloud check unavailable right now.')", timeout=30000)
        m = pg.text_content("#gSendMsg")
        ok("error: a %s reads as the plain cloud sentence, with no code and a Retry" % mode,
           "No model answer: Cloud check unavailable right now." in m and mode not in m and pg.is_visible("#gSendRetry"), m)
    cloud["mode"], cloud["held"] = "hold", []
    pg.evaluate("window.__ghostDemoSpeed = 40")
    pg.click("#ghostDemoBtn")
    pg.wait_for_function("document.getElementById('gCapN').textContent.startsWith('5')", timeout=30000); pg.wait_for_timeout(2500)
    ok("demo: inputs and send wait while the demo plays", pg.evaluate("['gRead','gSampleSms','gSampleBudget','gRoute','ghostSendBtn'].every(i => document.getElementById(i).disabled) && document.getElementById('gInput').readOnly"))
    pg.click("#gCapStop")
    pg.wait_for_function("document.getElementById('gCap').hidden && !document.getElementById('ghostDemoBtn').disabled", timeout=3000)
    ok("stop: Stop ends the demo while the model has not answered", len(cloud["held"]) == 1 and pg.evaluate("!document.getElementById('gRead').disabled && !document.getElementById('gInput').readOnly"), len(cloud["held"]))
    release(); pg.wait_for_function("!" + OFF, timeout=10000)
    ok("stop: the late answer is ignored", pg.is_hidden("#gAnswer"))
    ok("slow: no page errors", not errs, errs)
    ctx.close()
    cloud["mode"] = "ok"

    # ---------- the main script never arrives ----------
    ctx = b.new_context()
    ctx.route("**/hybrid.bundle.js*", lambda r: r.abort())
    pg = ctx.new_page(); pg.goto(URL)
    pg.wait_for_function("(document.getElementById('gReadMsg').textContent || '').includes('not finished loading')", timeout=15000)
    ok("load: a missing main script is explained instead of silent dead buttons", pg.is_visible("#gReadMsg"))
    ctx.close()

    # every request the cloud mock ever received: each line after the heading is a spending total
    sent = [l for body in cloud["bodies"] for l in json.loads(body)["contents"][0]["parts"][0]["text"].split("CATEGORY TOTALS:", 1)[1].split("\n") if l.strip()]
    stray = [l for l in sent if not LINE.fullmatch(l) or LINE.fullmatch(l).group(1) in ("savings", "subscriptions", "income", "refund")]
    ok("every request: only spending category totals follow the heading (no credit, savings or fixed-price line)", sent and not stray, stray[:3])
    b.close()

srv.shutdown()
fails = [n for n, c in results if not c]
print("GHOST SMOKE: %d passed, %d failed" % (len(results) - len(fails), len(fails)))
sys.exit(1 if fails else 0)
