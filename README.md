# AION · Ghost-Math: a private money lens

**AI gets what it needs. Not your secrets.**

Built by **Anshul Reddy** for #BuildHybridAI 2026 · Live: **https://aion-hybrid-ai.web.app**

**Try it in three steps**
1. Open https://aion-hybrid-ai.web.app and tap **Sample SMS**, then **Read it on this device**.
2. See your month by category, worked out on the device, and the disguised totals Gemini would get.
3. Approve the send, or tap **Play the demo** for the whole flow. **Quote check** is the second tab.

**The honest limit:** names and real rupees stay on the device. Gemini gets scaled category totals, so the rough shape of your spending can still be seen.

---

**Gemini advises on your month without seeing your names or your real rupees.**

Paste a month of Indian bank or UPI SMS alerts, or a simple budget. Plain code on your device works out where the money went: spending by category, your rent + EMI share, your savings rate. Before any AI model sees anything, the same code **adds your spending up into one total per category**, **multiplies each total by a secret number**, and **keeps your income, savings, unrecognised lines and fixed-price items (Netflix, Spotify, phone recharges …) on the device entirely**. Gemini (on-device Gemini Nano first, or cloud Gemini through Firebase AI Logic) gives advice on those scaled totals and returns its figures as JSON. The page divides them by the secret number, on your device.

**What that protects, honestly:** Ghost-Math removes names and real rupee amounts from what the cloud sees, while keeping the rough shape of your spending. Spending categories and their proportions are sent (scaled), because that's what the advice needs: rent + EMI is 79% of spending on your numbers and about 79% on Gemini's. Your income, savings, savings rate and rent-to-income share stay on the device.

Built by **Anshul Reddy** ([@anshulreddybuilds](https://github.com/anshulreddybuilds)) for **#BuildHybridAI 2026**. It runs entirely in the browser: no server or database of its own and no sign-in, so the pasted SMS is not stored by this app. Approved, scaled category totals are processed by Google's Gemini service under Google's terms: on the free tier Google may use them to improve its products and people at Google may read them. It reads the text you paste and does not verify that a message came from your bank.

- **Try it:** https://aion-hybrid-ai.web.app (Ghost-Math is the home page; Quote check is the second tab).
- **Fastest look:** click **Play the demo**. It runs the whole flow on an invented sample with captions, in about a minute.
- **What has and hasn't been tested:** see [Verification](#verification).

## What you see

1. **Paste your month.** SMS alerts (one per line) or budget lines like `Rent: 22,000`. Hindi and Hinglish alerts are read too. Telugu, Tamil and Kannada support is basic: only the common debit and credit words are recognised. One-time passwords, failed or declined payments, payment requests and card-bill confirmations are **left out, and the page says why**.
2. **Your month, by the rules.** Plain code, no AI: spent, rent + EMI share, savings rate, a bar per category, and 1–3 tips, all in real rupees.
3. **What you see, what Gemini gets.** One row per spending category: your payees and real total on the left; across a dividing line, the one scaled total Gemini receives for it on the right. Money coming in, savings, unrecognised lines and fixed-price items show as *kept on this device*. A short "why the maths still works" panel shows the same share worked out on both sides.
4. **Gemini's advice, in real rupees.** Gemini's tips, divided back into real rupees, then a small check of its maths against the rules on the same spending totals ("agrees (0.6%)"). A figure the rules know is shown exactly; any other is marked *about*. You can open **the request Gemini actually received**, captured from the page's own network call.

## How the hybrid works

```
 your SMS / budget                    THIS DEVICE                                  |   CLOUD
 ───────────────►  parse + rules (src/ghostMath.js) ─ real ₹ figures, tips         |
                   │                                                               |
                   ▼  disguise: one total per SPENDING category × k (secret, ¼–4   |
                      on a log scale, per tab, memory only) × a small wobble;       |
                      no names, no counts; income, savings, unrecognised lines    |
                      and fixed-price items stay here                               |
                   │                                                               |
                   ▼  disclosure boundary (src/egress.js, src/contracts.js):        |
                      allowlisted fields only · a real click approves · real-name   |
                      scanner · the outbound monitor records the request body       |
                   │                                                               |
                   ▼  Firebase AI Logic, InferenceMode chosen by the user           |
        ┌──────────┴───────────┐                                                   |
        │ PREFER / ONLY ON     │ Gemini Nano (Chrome built-in, Prompt API)          |
        │ DEVICE               │ answers here; nothing leaves                       |
        └──────────┬───────────┘                                                   |
                   │ PREFER CLOUD (or no Nano) ──── App Check (reCAPTCHA Enterprise) ──► Gemini (gemini-3.5-flash-lite)
                   ▼                                                               |    advice + JSON figures (response schema)
   restore: ÷ k, snap to exact rules figures, check against the rules  ◄─────────────┘
```

- **One code path, two models.** `src/hybrid.js` builds a Firebase AI Logic model with `InferenceMode` (Prefer this device / Prefer cloud / This device only), a JSON `responseSchema` for the cloud and a `responseConstraint` for Nano. Either way the model receives the **same scaled spending totals**, so a cloud fallback never gets names, payment-by-payment lines, income, savings or real rupee amounts. This is data minimisation, not anonymity: someone who already knows one real category total (for example their exact rent, when it is the only rent payment) can estimate the secret factor to within the per-category noise. The answer is labelled from the SDK's `inferenceSource`: *Answered by Gemini Nano on this device · nothing was sent*, or *Answered by cloud Gemini (model) · disguised text seen leaving: N characters · real names in it: 0 of 12*.
- **Why totals, and why income, savings and fixed-price items stay here.** A hackathon review showed that with one line per payment, a single well-known price (a ₹649 Netflix plan) divided into its scaled number recovers the secret factor to about 1.5%, and that undoes every line. A known salary does the same, and so would an income-based share sent next to scaled totals. So only spending totals leave, with no payment counts; items with public plan prices never leave, even inside a total; income and refunds never leave; savings (SIP and deposit amounts are often round numbers) stay here; and a line the rules cannot tell apart from money coming in is held back too. Tests reproduce both attacks on the old format (each works in 200 of 200 sessions) and show they fail on the new one: across 300 sessions, popular plan prices land on the true factor no more often than on a random wrong one, and a known salary never does.
- **Why a wobble as well as k:** round real totals sent to the paisa could still help pin k down. Each total also gets its own secret factor within ±1.5% and is sent in whole rupees. Shares survive to within that noise, and exact figures on screen always come from the rules, never from the model.
- **Never trusted:** the model's JSON is parsed defensively (non-numbers dropped, at most 3 tips, text shown with `textContent`). Bare or ₹-prefixed numbers it writes into a tip are divided back too. A figure snaps to a rules figure only when exactly one fits, and only to the total of the category the tip names. Tips must name an action and suggest a believable partial cut.
- **Demo mode** sends only the invented sample's scaled totals (the click on *Play the demo* approves that one send). If no model can be reached, it replays a **recorded real Gemini answer** and labels it as recorded, on screen and in the caption; with no recording, the rules' figures are the answer.

**What is sent, exactly** (one line per spending category, nothing else apart from fixed instructions):

```
debit | food | 703
debit | rent | 20413
```

Never sent: names, payment-by-payment lines, payment counts, income or refunds, savings, unrecognised lines, SMS wording, account or card numbers, UPI references, dates, balances, fixed-price items (subscriptions, recharges), or real amounts.

## Set up and run

```bash
npm install
npm run build       # bundles src/hybrid.js -> public/hybrid.bundle.js
npm run serve       # http://localhost:8080/
```

Firebase (project `aion-hybrid-ai`; use your own project for a fork):

1. **AI Logic** → Get started → *Gemini Developer API* provider. Cloud models are in `CLOUD_MODELS` in `src/hybrid.js` (`gemini-3.5-flash-lite` first).
2. **App Check** → web app with **reCAPTCHA Enterprise**. Allowed domains must include every host the page is served from (including preview channels). Put the public site key in `RECAPTCHA_SITE_KEY`, rebuild, and **enforce** App Check for Firebase AI Logic. On `localhost` the debug provider is used (register the token printed in the console). The debug provider can never run on the production hosts.
3. Restrict the web API key to your hosting domains (Google Cloud console → Credentials → Website restrictions), including preview channels.
4. Deploy: `npm run deploy`, or a preview with `firebase hosting:channel:deploy <name>`.

**Gemini Nano** needs desktop Chrome 139+ on a supported computer (Chrome checks storage, memory and GPU itself; see `chrome://on-device-internals`). If Chrome can download it, the page shows **Get Gemini Nano**.

## Tests

| Command | What it covers | Result |
|---|---|---|
| `node tests/ghost.test.mjs` | parser, rules, k range (¼–4, 300 real sessions), the Netflix-price and known-salary attacks (both work on the old per-payment format, both fail on spending totals), scale/restore round trips (k = ¼…4 and 40 random sessions), hostile replies, snapping, partial-cut tips, no scaled amount on screen (30 sessions × 5 writing styles), the allowlist and serializer | 122/122 |
| `node tests/ghost_edge.test.mjs` | 42 real-world edge cases (money sent to the reader, plans named only in the alert, OTP, failed, refunds, crore, Hindi, Hinglish, duplicates, 200+ messages, empty input) and a **fuzz test of 400 random months**: every outgoing line is exactly `debit \| category \| total` (spending only: no names, no counts, no income, no savings), no fixed-price item leaves even inside a total, and no real amount, account, reference, date or Hindi text appears | 71/71 |
| `python tests/ghost_smoke.py` | the page in headless Chrome: rules, the side-by-side view, sending, restoring, the check, the request body, the demo (live, recorded fallback, no recording), saving a recording, a slow or failing cloud, 320 px, a missing main script | 94/94 |
| `python tests/ghost_attack.py` | a hostile month (HTML, emoji, Hindi in names); **every request the page makes** searched for real names and amounts; nothing in browser storage or the console; cloud down / hanging / prose; Nano download and answers; keyboard + reduced motion; 320 px to tablet sizes | 49/49 |
| `node tests/engine.test.mjs`, `live_engine.test.mjs`, `quotes.test.mjs`, `send.test.mjs` | the shared engine and the earlier quote checker | 89, 277, 101, 23 |
| `node tests/ghost_nov29.test.mjs`, `firstuser_nov29.test.mjs` | fixes from the 29 Nov real-PC and first-time-user tests (bank "Cr" not read as crore, loan spam not counted as income, dates without a year, fresh pages after an update) | 33/33, 29/29 |
| `node tests/independent_audit_nov29.test.mjs` | independent code-audit tests: bad comma grouping rejected, huge pastes cut before reading, a fresh secret factor per paste, categories under ₹1 kept back, రూ/ரூ/ರೂ read as rupees, partial refunds taken off, one long pasted line split into alerts, "1.2L" read as 1.2 lakh (not litres), the same payment as an SMS and a typed line counted once with a note, a refund only lowers spending when its payment is in the paste | 78/78 |

In the browser tests, cloud Gemini, App Check and Gemini Nano are **mocked**. The mock cloud does honest maths on exactly the lines in the request body it receives.

## Verification

**Done for real (author's Chrome, preview channel, Nov 2026):** cloud Gemini answered through App Check (gemini-3.5-flash-lite, 2.7–4.0 s, 0 of 12 real names in the request; restored figures agree with the rules; tips in real rupees). Several real checks found bugs that were then fixed (tips shown in scaled numbers; a 3.5% gap reported as "differs").

**Also done for real (29 Nov 2026):** Gemini Nano answered on this page on a real Windows desktop PC in Chrome (a friend's; the author's 8 GB laptop can't run it). The browser tests above use mocks.

**Not yet done for real:** the demo's recorded-answer fallback with a bundled recording.

## Honest limits

- Ghost-Math removes names and real rupee amounts from what the cloud sees, while keeping the rough shape of your spending: spending totals per category (scaled) and their proportions are sent, because that's what the advice needs.
- A category total that happens to equal a public price could in principle be matched, but it can't be told apart from many other candidate matches (see the test above), and items recognised as fixed-price plans (see below) are never sent.
- Someone who already knows the exact real total of a category that is sent (say your rent, if it is the only rent payment) could estimate k to within the ±1.5% wobble, and with it roughly the other totals. They still learn no names.
- Fixed-price items are recognised by a list of known names and the subscriptions category. A public price the list doesn't recognise can still be part of a total, and if it is the whole total it gives k away the same way.
- Model figures that aren't one of the rules' figures are approximate (*about*); the exact numbers always come from the rules.
- The check against the rules uses a fixed margin (3.5% / 3.5 points), tuned for ordinary months. In unusual months (rent many times income) it can say "differs" on a correct answer.
- Parsing is rule-based. Unknown SMS formats are left out and reported, never guessed.
- Not financial advice.

## Project layout

| Path | What it is |
|---|---|
| `public/index.html`, `public/ghost.js` | the Ghost-Math page, now the home page (the earlier quote checker moved to `public/quote.html`, linked from the top tabs; `/ghost`, `/mobile` and `/approve` redirect to `/`) (UI only; every value from input or a model is shown with `textContent`) |
| `src/ghostMath.js` | parser, rules, disguise (category totals, k, wobble, fixed-price items kept on the device), restore, checks; no network, DOM, clock or `Math.random` |
| `src/ghostSamples.js` | the invented sample SMS and budget |
| `src/hybrid.js` → `public/hybrid.bundle.js` | Firebase, App Check, Firebase AI Logic routing, the Ghost-Math send and replay |
| `src/egress.js`, `src/contracts.js`, `src/telemetry.js` | the disclosure boundary, allowlists and receipts shared with the earlier AION quote checker |
| `tests/` | the suites above |
| `docs/AION_QUOTE_CHECKER.md` | the earlier AION quote checker built in this repo, including what existed before 11 Nov 2026 |

**Before the hackathon:** the dashboard front end in `public/` (`dashboard.html`, `app.js`, `style.css`) was copied from the author's private AION project (last changed Oct 2026). Ghost-Math, the hybrid layer and the disclosure engine were written for #BuildHybridAI 2026. Details are in `docs/AION_QUOTE_CHECKER.md`.

## License

Apache License 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party notices are in [THIRD_PARTY.md](THIRD_PARTY.md). Created by Anshul Reddy.
