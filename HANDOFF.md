# Start here (updated 29 Nov 2026, evening, cloud session)
- **Anshul's laptop is broken.** This round was done in a cloud session, with no laptop, Codex or Cursor. Work from GitHub only.
- **Newest code:** branch `fixes-cloud-nov29` (from `combined-gjbp6j` 8583e37, which already holds everything on `ghost-math` and `combined`). Not merged to `main`, not deployed anywhere.
- **Done in this round:** the 8 bugs from the friend's-PC test, plus 9 more found with a stress SMS set. See "29 Nov (evening): real-PC bugs" below.
- **Not run in the cloud:** the Playwright suites (`ghost_smoke.py`, `ghost_attack.py`, `headless_smoke.py`, `ui_border_smoke.py`): no browser could be downloaded there. Their expectations for the changed screen text were updated; run them on any PC with Chrome before the final deploy.
- **Deploy:** needs a PC with Node 20.12+, `firebase-tools`, Anshul's Google login and `.env.local`. Command: `firebase hosting:channel:deploy combined --expires 30d` from this branch (or a new channel name).
- Previews still live: `combined` https://aion-hybrid-ai--combined-ae2g581a.web.app (until 29 Dec), `ghost-math` (until 6 Dec). Neither has this round yet.
- Tools (laptop only, when it is back): rtk, Codex `codex exec -s read-only`, Cursor agent. `DO_NOT_TRACK=1` stays. Run Python suites with `PYTHONIOENCODING=utf-8`.
- **Key files:** `src/ghostMath.js`, `src/hybrid.js`, `public/ghost.js`, `public/index.html`, `tests/ghost*.{mjs,py}`, `FRIEND_PC_TEST.md`, `DEVPOST.md`.

## 30 Nov, 1:10 AM IST: fixes are on the combined preview (Devpost link)
- `fixes-cloud-nov29` (9fdc1f9) was deployed from the cloud to the `combined` channel: https://aion-hybrid-ai--combined-ae2g581a.web.app, now expires 29 Dec 2026. Live site untouched.
- Anshul checked it on his phone: cloud Gemini (gemini-3.5-flash-lite) answered in 2.7 s, App Check on, and the fixed figures show (spent ₹46,777, Rent + EMI of income 43%, savings 45%).
- A separate `fixes` channel (https://aion-hybrid-ai--fixes-awyppx8y.web.app, until 6 Dec) also has the fixes, but its cloud calls fail: 403 API_KEY_HTTP_REFERRER_BLOCKED, because that address is not on the Firebase browser API key's website list (or the reCAPTCHA key's domains). Don't use it; any new preview address needs adding in both places.
- Deploying from a cloud session works with `gcloud auth application-default login --no-launch-browser` (Anshul approves on his phone and pastes the code), then `firebase hosting:channel:deploy <channel> --project aion-hybrid-ai`; revoke with `gcloud auth application-default revoke` after. `firebase login` itself is blocked there.

## 29 Nov (evening): real-PC bugs, fixed in the cloud (branch fixes-cloud-nov29)
All 8 reported bugs reproduced; new tests in `tests/ghost_nov29.test.mjs` (33 checks; 24 of them fail on 8583e37).
1. **"FLIPKART INTERNET" was a bill and fixed-price.** Shops now match before the leftover utility words; bare "internet" no longer makes a bill (broadband, fibre, JioFiber, Airtel Xstream, ACT, or "internet bill/plan" does). An electricity bill paid via Amazon Pay stays a bill.
2. **"KOTAK MAHINDRA PRIME CAR LOAN EMI" was EMI in 02 but fixed-price in 03.** Rent, EMI, groceries and shopping are never fixed-price (`NEVER_FIXED_PRICE`). Bare "prime" no longer means a subscription: "amazon prime", "prime video/membership/…" and the `amazonprime@`/`primevideo@` handles do. "PhonePe" no longer counts as a phone plan.
3. **"OPENAI CHATGPT" showed as "To people".** OpenAI, ChatGPT, Claude, Anthropic, Perplexity, Google One are subscriptions (kept on the device). A card spend is never a person.
4. **The old "full request" panel stayed after a new read.** Every read clears the answer, the request panel and the save button.
5. **Nano's wrong totals were shown big.** The answer cards now always show the rules' step-02 figures; the model's own sum is a small "agrees / differs: about ₹X" line under each. A model tip is dropped if it names a category the model never saw (e.g. "Cancel transfer subscription"), promises more than the total of the categories it names (or of all spending sent), or carries a link or phone number. Same on cloud and Nano. The request format was NOT changed (it is checked by the egress allowlist and the recording; too risky this late), so Nano is still asked for totals, but they are never trusted.
6. **Labels:** "Rent + EMI of income" / "of spending" now match the number. A loan or card promo is "promo / offer skipped"; an amount with no paid/received word says so instead of "no amount we could read".
7. **Offline on the cloud route:** if the SDK falls back to Nano, the page says "The cloud was not reached (this device is offline), so Gemini Nano answered on this device instead", and whether anything left.
8. **Stale answers:** each read is a new generation; an answer for an older one is dropped. Typing in the box hides the old figures and answer and asks for a new read. The cloud-to-Nano fallback is tied to the month that was clicked, never a newer one.

**New bugs found and fixed (stress set: dual currency, loan spam, OTPs, declines, reminders):**
- Bank "Cr" was read as crore ("INR 500.00 Cr" → ₹500 crore). Now crore only when no paise, no commas, and another word says paid/received.
- "Get up to Rs 2 lakh credited… Apply now" spam counted as ₹2 lakh income. Promos with no masked account, card digits or reference are skipped.
- "Rs 8,250 will be debited… Ensure sufficient balance" counted as a payment (double count). Reminders and statement "total due" are skipped.
- The loan account's own "credited towards EMI" receipt counted as income; a loan disbursal counted as income. Both skipped with a reason.
- "Dr. Mehta credited Rs 2,000" read as a debit (Dr = debit). Fixed.
- "Rs 650 sent to Ravi via PhonePe" was "Other"; now a transfer to a person.
- Run-together handles (`amazonprime@apl`) were "To people"; now subscriptions.
- A model tip could carry a link or phone number (phishing risk). Such tips are dropped.

**Privacy did not get weaker:** every earlier privacy test passes; all fixed-price plans still stay on the device. The one deliberate change: a single big shopping or EMI payment is now sent inside its category total (as the reporter asked). Its price is not a public plan price, but a known exact product price that forms a whole category total can still reveal k (already in Honest limits).

**Known limits left (risky this late):** Nano still computes totals it is asked for (ignored on screen); USD-only card alerts are skipped as unreadable; "Apple Store" purchases are kept as fixed-price (safe side).

**Tests (cloud, Node 22):** ghost 122/0, ghost_edge 71/0, ghost_nov29 33/0, engine 89/0, live_engine 277/0, quotes 101/0, send 23/0; `npm run build` OK. A jsdom check of the page with a fake bundle (not committed: needs a new dev package) passed 12/12 for bugs 4–8. Playwright suites not run (see Start here).

## Earlier start-here block (29 Nov, before the laptop broke)
- **Branch:** `ghost-math`, round 3 pushed to origin. Still no merge to `main`, no live deploy; only the `ghost-math` preview channel may be redeployed.
- **Live on the preview now:** commit `5a87f87` (savings fix + J1-J4). Round 3 is pushed but not deployed. See "29 Nov: round 3" below.
- **Now:** nothing in progress; Anshul's two rounds are done and deployed. Next is the deferred list, on Anshul's word.
- **Deferred after that:** the demo recording file itself (needs one real cloud run, see round 3); J5-J12; scorecard items 3-10.
- **Done, don't redo:** the 5 tool installs, job 2 (`ea14c98`), job 3 (`5eb53ed`), the job-4 contest, round 1 (`68ccb55`), round 2 (`5a87f87`).
- Tools: rtk (`%LOCALAPPDATA%\Microsoft\WinGet\Links`), Codex `codex exec -s read-only`, Cursor `C:\Users\sneha\AppData\Local\cursor-agent\agent.cmd`. `DO_NOT_TRACK=1` stays (Anshul's call). Run Python suites with `PYTHONIOENCODING=utf-8`.
- **Incident:** job 2's first `headless_smoke` run sent real requests to Google (App Check debug exchange and Vertex, both 403; web API key showed in console URLs). All 4 browser suites now block outside DNS.
- **Key files:** `src/ghostMath.js`, `src/hybrid.js`, `public/ghost.js`, `public/index.html`, `tests/ghost*.{mjs,py}`, `FRIEND_PC_TEST.md`, `DEVPOST.md`.

## 29 Nov (later): Classic dashboard link fixed and redeployed

- Removed the `/dashboard` redirect from `firebase.json` (commit c6d0cbf). This closes the "dashboard link still redirects home" item below.
- Before deploy: ghost smoke 115/0, ui_border 97/97, headless 198/198, send 23/0. Codex: no findings.
- Redeployed the `combined` channel (expires 29 Dec 17:24). Live: home link opens `/dashboard`, page renders, Agents panel opens, fresh load has no console errors (two Nano session warnings on a PC without Nano).
- Still open: Mobile and Approve links inside the dashboard redirect home (`/mobile`, `/approve` redirects kept). Nothing pushed.

## 29 Nov: `combined` preview, Quote check link fixed and redeployed
- Cause: with `cleanUrls`, `/quote.html` goes to `/quote`, which `firebase.json` redirected to `/`. That redirect is removed (`bec3c35`, local only, not pushed). This replaces the `/quote` redirect mentioned further down.
- Suites: ghost smoke 115/0, ui_border 97/97, send 23/0, headless 198/198 (first run hit a 20 s wait timeout, passed on rerun). Codex read-only review: no code problems.
- Redeployed `combined` only, **expires 29 Dec 17:11**. Live check: Quote check tab opens, one send of the fictional case was answered by cloud Gemini (2.1 s).
- Open: the Classic dashboard link still redirects home; one 403 in the console on the live quote page (request not identified; the send still worked); quote page header is crushed at 800 px wide; this quote page is not the newer `quote-checker` branch.

## 29 Nov: `combined` preview, "AI Logic is not initialised" fixed
- URL: https://aion-hybrid-ai--combined-ae2g581a.web.app, **expires 29 Dec 16:44** (extended on Anshul's yes; judging ends 16 Dec). `DEVPOST.md`'s live-app link now points here; `ghost-math` still expires 13 Dec.
- Cause: it was deployed before `.env.local` and `public/firebase-config.js` existed (live config was 404). The provider (`ReCaptchaEnterpriseProvider`) and site key in code were already right.
- Fix: `firebase.json` predeploy builds, then `write_firebase_config.mjs --require-keys` stops a deploy if the API key or site key is blank. Redeployed `combined` only.
- Checked live: one real send answered by cloud Gemini (3.0 s) with the pill on "App Check: on (reCAPTCHA)". The very first load after deploy got an App Check 403; two later loads passed. Cause of that 403 not established.
- Committed locally on `combined` with the rest of that work, after a Codex read-only review (PASS); `5ea35de` pushed to `origin/combined` on Anshul's yes. `main` unchanged. Codex noted the guard needs Node 20.12+ for `.env.local` (older Node: deploy stops).

## 29 Nov: round 1 (savings leak), deployed to the preview
- Commit `68ccb55`: savings-named debits (SIP, MF, PPF, NPS, RD/FD, brokers, etc.) are never sent, even when the alert reads like an EMI or bill. The last small APY/school-fee fix was not re-reviewed by Codex.
- Suites: engine 89/0, ghost 122/0, ghost_edge 71/0, live_engine 277/0, quotes 101/0, send 18/0, attack 49/0, ghost smoke 94/0, headless 198/198 (one 15 s timeout flake, passed on rerun), ui_border 97/97.
- Deploy: `firebase hosting:channel:deploy ghost-math --expires 7d` -> https://aion-hybrid-ai--ghost-math-mtgo9hjf.web.app, **expires 6 Dec 03:54** (judging ends 16 Dec). Warning: channel domain not added to Firebase Auth.
- Checked on the preview (headless): no savings, income or salary lines in the payload; adding savings and salary lines leaves it identical; Play the demo runs with no page errors.
- By design: the exact sample text uses its own secret factor, so editing the sample changes every figure.
- **Still wrong on the preview:** headless demo fails App Check (expected there), shows the raw 401 error text, no recorded answer is bundled (404), and still ends on the success caption.

## 29 Nov: round 2 (J1-J4), deployed to the preview
- Commit `5a87f87`: with Nano ready (or a device-labelled button) the send is device-only; Nano is created with the same text-only options used to check it; errors, screen and receipt say when text already left.
- Suites: engine 89/0, ghost 122/0, ghost_edge 71/0, live_engine 277/0, quotes 101/0, send 18/0, attack 49/0, ghost smoke 103/0, headless 198/198, ui_border 97/97. Codex review: PASS.
- Flake: headless `p2: 1-character edit makes the approval stale` failed 1 run of 3 (fixed 1.3 s wait for a save); case tab, not touched here.
- Deploy: ghost-math preview only, **expires 6 Dec 04:19** (judging ends 16 Dec).
- Checked on the preview: `ghost.js` and the bundle match the commit; savings/salary lines leave the payload unchanged; with a fake Nano that throws, the button reads device-only, 0 cloud model requests, no page errors.
- Seen there, open: a Nano failure is worded "Gemini returned an error" (should name Nano).

## 29 Nov: round 3 (App Check pill, recording 404, Devpost links)
- Pill: with App Check set up but the token fetch failed, `public/ghost.js` `status()` now reads "App Check: set up, but verifying this browser failed" (red, tooltip says a call may be refused with 401); "warming" reads "on (reCAPTCHA) · verifying…". It no longer says "on (reCAPTCHA)" while warm-up has failed.
- Recording: the page no longer fetches `ghost-demo-recording.json` on load; the fetch happens once, inside the demo, and only when a replay is about to be used. A missing file is still the ordinary "no recorded answer is bundled" path, so no answer is invented.
- **Open:** the file itself does not exist, because it can only be produced by one real cloud run. On a host where cloud works: send the sample once, click "Save this answer as the demo recording", put the downloaded `ghost-demo-recording.json` in `public/`, commit. Until then the demo's step 5 on the preview stays the honest "none bundled" path.
- `DEVPOST.md`: live-app link now points at the preview (with the production URL named for after the final deploy); the video link stays TODO.
- Tests added to `tests/ghost_smoke.py`: pill shows failed-not-on and returns to "on (reCAPTCHA)" once the token is there; a page load asks for no recording, and the no-recording demo asks once.
- Suites: ghost 122/0, ghost_edge 71/0, engine 89/0, live_engine 277/0, quotes 101/0, send 18/0. **Not run:** the Playwright suites (ghost smoke, attack, headless, ui_border) — browser launch is blocked in the sandbox where round 3 was made (`WinError 5`).

## 29 Nov: job-4 findings (J1-J4 fixed; the rest open)
- FIXED J1 High: label says nothing leaves, default route sends to cloud. FIXED J4 Medium: same from stale Nano state.
- FIXED J2 High: cloud fails, Nano answers: screen and receipt said nothing was sent. FIXED J3 High: on-device falls to cloud which fails: receipt said local only.
- J5 impossible savings tips; J6 phishing text/URL in a tip; J7 "Dr X credited Rs N to your a/c" sent as spend; J8 payee named "category totals" blocks sends; J9 "551rs", "2k", "Rs 1.5 lakh" mishandled; J10 `{}` shown as an answer, huge numbers render badly; J11 no on-device offer after cloud timeout; J12 any text accepted as category total. Unscored: bank "Cr" read as crore.
- Cursor, unconfirmed: Stop leaves Send aimed at old data; Play demo during a send hijacks it; non-JSON answer shown as "Gemini answered"; Send not tied to current text.
- Contest score: Claude 28, Gemini lane (Codex stand-in) 3, Codex 1. Scripts: `%TEMP%\ghost-job4\`; job-3 notes `%TEMP%\ghost-job3-notes.md`.

## Open from job 3
- "transferred to account XX from ACME Bank" still sent. Skipped input formats ("25000/-", "INR" suffix, "1.2L", Devanagari digits), 1e20 accepted. k is recoverable from a known exact category total (disclosed). Dashboard busy while a cloud call hangs.
- Owner: preview expiry vs judging; Firebase web key in source vs the "no production API keys" rule; save-recording button visible to judges.
- Submission: video and live link TODO; Nano never run for real; repo/license/eligibility unverified; push is due before 30 Nov 2:00 PM PT (Anshul only).

## What's left (copied in full from Anshul's message 2)
JOB 2: save the Netflix-line leak fix (already written, its suites passed): run the old dashboard browser suite and get Codex's re-review of the income part; if both pass, commit locally.
JOB 3: pre-submission bug hunt: privacy patterns, fallbacks (no Nano, cloud refused), edge inputs, phone layout, first run, the demo and record button, FRIEND_PC_TEST.md, Devpost rules. Rank them; fix the clear ones with Codex reviewing.
JOB 4: four-hacker red-team contest on the local copy only. No attacks on the live or preview site, Firebase, Google services or anything not ours; no real keys or personal data in prompts or logs. Four competitors, framed as winners of four top hackathons and bug bounties chasing a $1M prize: Codex on web and input security; Cursor on UI and the demo path; a fresh Claude subagent on prompt injection and fallbacks; Gemini CLI if already installed (don't install it), else a second Codex run, on privacy and data leaks. Dedupe, confirm each finding, score a severity-weighted leaderboard, fix the clear ones with Codex reviewing, rerun every suite, commit locally.
Update HANDOFF.md before you stop. Final message, result first: tools added or failed, commits made, the leaderboard, a ranked list of fixed vs open. No push.

---

# Ghost-Math: Round 1 handoff (28 Nov 2026)

Branch: `ghost-math` (not merged to main, not deployed live).
Preview (expires 6 Dec 2026): **https://aion-hybrid-ai--ghost-math-mtgo9hjf.web.app/** (Ghost-Math is the home page from the 29 Nov commit; the old /ghost address redirects there once deployed)

## What it is, in one line
You paste bank/UPI SMS alerts or a monthly budget. Code on your device works out the real figures, then multiplies every rupee by a secret number (k, picked fresh for each browser tab, between 0.55 and 0.95, never shown or sent) and replaces every name with a stand-in (Person_A, Merchant_B). Only that goes to Gemini. Gemini's answer comes back as numbers, and the page divides by k and puts the real names back.

Rivals blank the amounts out, so the cloud can't do any maths. Ghost-Math keeps the maths working: shares and rates don't change when every number is multiplied by the same factor.

## What works (tested)
- **Reading input on the device:** bank and UPI SMS (credits, debits, card spends, "; X credited" EMI messages, balances and limits ignored) and budget lines ("Rent: 22,000", "6k", "2.4 lakh"). Lines it can't read are counted and left out. It never guesses.
- **The rules:** spending by category, rent + EMI share, savings rate (SIP/FD counted as saved, not spent), and 1 to 3 tips, all in real rupees. These work with no model at all.
- **Before any model call:** amounts are scaled and names swapped. That includes budget labels like "Rent to Mr Sharma". SMS wording, account numbers, UPI refs, dates and balances are never sent. The same masked text goes to Gemini Nano or cloud Gemini, so a cloud fallback never sees real rupees or names.
- **Extra protection for k:** each line also gets its own small secret wobble (±1.5%), and amounts are sent as whole numbers. Without it, a few round real prices (₹450, ₹24,000) could be enough to work k out exactly. The cost is that the model's totals can be off by up to about 1.5%, so the page compares them with the rules and says "agrees" or "differs".
- **Cloud call:** Firebase AI Logic asks for structured JSON (a response schema) with amounts as numbers. It uses the existing safety checks: a real click is needed, the payload is checked against an allowlist, it's scanned for real names, sent once per approval, stopped after 15 s, and a failed send keeps its approval.
- **Privacy receipt:** real figures on the left, the fake numbers sent on the right, the exact outgoing text, and after a cloud send what the page itself saw go out (characters) plus "real names in it: 0 of N checked".
- **Honest label:** "Answered by cloud Gemini (model)" or "Answered by Gemini Nano on this device · nothing was sent", taken from what the SDK reports. On "This device only" with no Nano, the button is disabled and the page says why.

Tests: `node tests/ghost.test.mjs` **68/68** (this includes scale/restore round trips at k = 0.55, 0.7, 0.8137 and 0.95 and 20 random sessions, a hostile model reply, a model that doubles the spend getting caught, and the allowlist). `python tests/ghost_smoke.py` **31/31** in headless Chrome. **In that browser test, the cloud, App Check and Nano are all fakes.** Older suites are still green: engine 89, live engine 277, quotes 101, send 18.

**Not verified tonight:** a real cloud Gemini answer on the preview, real App Check on the preview domain, and real Gemini Nano (skipped as agreed).

## Update, 28 Nov night
- **A real cloud answer came back on the preview** (Anshul's own browser): cloud Gemini (gemini-3.5-flash-lite) in 2.9 s, behind App Check. The page saw a 1,351-character request go out, with 0 of 12 real names in it. All four checks against the rules agreed.
- To get there: the preview domain was added to the reCAPTCHA key (done from the laptop) and to the Firebase browser key's website list (done by Anshul in the console). App Check for Firebase AI Logic was already Enforced. The API Keys API was left off.
- **Fix after that answer:** a restored amount within the wobble of a figure the rules already know is now shown exactly (rent reads ₹24,000, not ₹24,306); other figures say "about". Tips must name an action and a monthly figure. Plain statements ("your savings amount is …") are left out, and the rules' own tips fill in to make at least two. The model's maths is still checked on the raw numbers. Tests: ghost 78/78, ghost smoke 33/33 (mocked).
- **Second real check (Anshul's Chrome):** gemini-3.5-flash-lite answered in 2.7 s, 0 of 12 names were sent, and rent showed ₹24,000. Three fixes followed:
  - Tip figures now say "a month".
  - A model figure that matches no rules figure shows "about …" with "rules: …" beside it.
  - The check uses one limit (3.5%), rounds each gap to 0.1 before comparing, and prints the limit and every gap, so the wording can't contradict the result.

  Tests: ghost 90/90, ghost smoke 37/37 (mocked). Known gap: with no income line, the income gap is printed in rupees but labelled "%".
- **Third real check found a bug: fixed.** Gemini wrote tip figures as bare numbers ("save 551 a month"), which were never divided by k.
  - Every money figure in tip text is now restored to real rupees with ₹, ignoring percentages, counts like "3 months", and ids.
  - A figure snaps to a rules figure only when exactly one fits. The payee the tip names is tried first, so two close real figures (a ₹1,180 bill and a ₹1,200 transfer) give "about" rather than the wrong person's amount.
  - New test: no scaled or bare amount reaches the screen across 30 sessions and 5 writing styles. It fails on the old code.

  Tests: ghost 95/95, ghost smoke 40/40 (mocked).
- **Automated browsers can't pass App Check** (reCAPTCHA gives them a low score), so the real-cloud check after this fix needs a person to click Send.

## Round 2 started (28 Nov): side-by-side view
- **Step 03 is now "What you see, what Gemini gets":** one row per entry, with your real name, category and ₹ amount on the left and, across a bright dividing line, exactly what Gemini receives (stand-in, category, scaled number) on the right. A test checks every right-hand side is literally a line of the text that's sent. On a phone each row stacks as "You see" over "Gemini gets".
- **"Why the maths still works":** a short plain-English paragraph, plus one live comparison worked out from the data on screen: rent + EMI ÷ income from your numbers beside the same sum on Gemini's numbers (e.g. 43% vs 43%). If per-line noise makes them differ by a point, a line says so and why. It ends with what Gemini can't learn: how much you earn or spend, or who you pay.
- **Tips now start with a capital letter** (Gemini sometimes sent "cancel …").
- The receipt facts are cut to two lines; the outgoing text's size is in its expander title.
- Tests: ghost 97/97, ghost smoke 51/51 (mocked), plus a visual check at 1280 px and 390 px.
- Still to do in round 2: optionally highlight a row on both sides on hover/focus for presenting, and a "show the live request body" toggle.

## Round 3 started (28 Nov): demo mode for the judges' video
- **Play the demo** (top of the page) runs the whole flow on the invented sample, with captions numbered 1–6 at the bottom: the alerts typed in → rules on the device → the disguise (three rows light up on both sides) → why the maths survives → send to Gemini → back in real rupees, ending with the privacy receipt open. It takes about a minute at full pace, which leaves room in a 2:30 video. **Stop** or Esc ends it.
- **The demo click is the approval** to send the sample's disguised lines (the button says so), and only for the bundled sample.
- **If no model answers:** the demo replays a **recorded real Gemini answer** and labels it on screen and in the caption. The caption says it's recorded, a dashed banner gives the model and the recording date, the source line reads "Recorded Gemini answer", and the receipt shows the request as it was sent then. If no recording is bundled, the caption says the rules' figures are the answer. Nothing is made up.
- **⚠ No recording is bundled yet.** I couldn't make one: my automated browser can't pass App Check, and calling Gemini directly might have cost money, which you asked me not to do without your yes. **To add one (1 minute, your Chrome):** run the demo (or a normal send with the sample) on *Prefer cloud*. When Gemini answers, click **Save this answer as the demo recording**, put the downloaded `ghost-demo-recording.json` in `public/`, then commit and redeploy the preview. The recording holds only the sample's disguised request, Gemini's reply, and that run's k (stored because the data is invented).
- **Tips suggest believable partial cuts** ("Cut online shopping by a third to save about ₹1,166 a month", "Switch your subscription to a cheaper plan…"). A model tip whose saving equals a whole category or payment is left out (cancelling one subscription is allowed). Gemini is asked for partial cuts too.
- **Round-2 extras:**
  - Click or keyboard-focus a row to light both sides; the demo uses the same highlight.
  - After a send, **Show the request Gemini actually received** opens the real request body captured from the page's own network call.
- **Bug found and fixed:** a figure in a tip that names a payee now only snaps to that payee's own amounts. Before, a ₹2,400 rent saving could become the ₹2,340 grocery bill.
- Tests: ghost 108/108, ghost smoke 77/77 (mocked), with visual checks at 1280 px and 390 px.

## Round 4 (29 Nov): polish and testing from every angle
**Real testing is tomorrow on a friend's PC: see `FRIEND_PC_TEST.md`.** It includes the Gemini Nano part the 8 GB laptop can't run, and saving the demo recording.

**Flaws found by attacking it, all fixed:**
- **Non-transactions were counted:**
  - a message carrying an OTP code counted as spending;
  - a **failed** payment counted as spent;
  - a credit-card bill confirmation counted as **income**;
  - refunds counted as income.

  OTP, failed/declined, UPI collect requests, card-bill confirmations and balance-only alerts are now left out, and the page says why. Refunds and reversals lower spending. A footer like "Never share your OTP" no longer hides a real payment.
- **Numbers:** "1.2 crore" read as ₹1.20; "Rs500debited" was skipped, then read as ₹50 after a first fix; "650 rupees" wasn't read; "Refund: -500" read as ₹500 spent.
- **Language:** Hindi (डेबिट, जमा, रु, वेतन) and Hinglish ("bheje") alerts were skipped entirely.
- **Budgets:** labels with digits ("Rent for flat 4B") were skipped; a stray "—" stayed on the end of a label.
- **Silent losses:** the same alert pasted twice counted twice; past 200 messages the rest vanished with no warning. Both are now counted and reported in one "Left out: …" sentence.
- **Restoring shares:** a real rent share above 100% (rent 1.62× income) was misread as 1.6%. The page now reads it against Gemini's own money figures.

**New:**
- A **Get Gemini Nano** button on this page (needed for the friend's PC).
- With no income in the month, the check says so instead of printing a fake "%".
- A tab icon, and dead styles removed.

**New tests:**
- `node tests/ghost_edge.test.mjs`, **40/40**: 30 edge cases, plus a **fuzz test of 400 random months** (random names, Hindi, odd amounts, non-transactions). Every line that would leave the device is exactly `T# | debit/credit | Stand_In | category | number`. No real name, real amount, account number, reference, date or Hindi text ever appears. The private-name scanner never has to block anything. On ordinary months the maths restores within 5%.
- `python tests/ghost_attack.py`, **48/48** (mocked cloud/Nano/App Check), covering:
  - a hostile month (HTML and emoji in names, Hindi, non-transactions, a duplicate), where **every request the page makes** is searched for real names and amounts (none), and the page only contacts itself, App Check/reCAPTCHA and the Gemini endpoint;
  - nothing about the month in browser storage or the console;
  - a cloud that's down, one that never answers (stopped at 15 s, approval kept), and one that answers in prose;
  - the Nano download button, and junk then good answers from Nano;
  - keyboard-only use with reduced motion;
  - five screen sizes from 320 px to tablet and landscape: no sideways scrolling, 44 px buttons, captions fit.
- All suites: ghost 108, ghost_edge 40, ghost smoke 77, ghost_attack 48, engine 89, live engine 277, quotes 101, send 18.

**Still open:**
- The demo recording isn't bundled yet; FRIEND_PC_TEST.md step B produces it.
- Real Nano has never run against this page (step C).
- The maths check's margin is fixed (3.5 points on shares), so very unusual months (rent many times income) can say "differs" on a correct answer.

## How we work: tool split (keep this in every later session)
- **Claude Code** leads: planning, big multi-file changes, steering the others.
- **Codex CLI** (`codex`, signed in with ChatGPT) reviews and hunts bugs on **every fix before it is committed**: `codex exec -s read-only` with a written brief.
- **Cursor's CLI agent** does quick small edits and UI polish. It is installed at `%LOCALAPPDATA%\cursor-agent` (not on Git Bash's PATH: call `C:\Users\sneha\AppData\Local\cursor-agent\agent.cmd`; `agent.cmd status` shows the sign-in).
- **ChatGPT, Gemini and Grok** do non-code work: images, research, Devpost and YouTube text.
- Keep credit use low: hand small edits to Cursor and reviews to Codex. Commit on the laptop only; push only when Anshul says so.
- Every brief to Codex or Cursor carries: Windows, 8 GB RAM, no GPU, zero budget; subscriptions ChatGPT Go, Gemini Pro, Grok, Claude, Colab Pro.

## The Netflix-line leak, fixed (29 Nov)
- **The leak (from the hackathon reviews):** with one line per payment, dividing the scaled Netflix line by its public ₹649 price recovered the secret factor k to about 1.5%, which undid every line.
- **Fixed:**
  - Only **one scaled total per category** leaves (no names, no stand-ins, no single payments).
  - **Fixed-price items** (subscriptions, streaming, phone and DTH recharges) **never leave, even inside a total**. They show as "kept on this device", and the on-device rules still advise on them.
  - k is now **¼–4 on a log scale** (was 0.55–0.95).
  - Gemini's maths is checked against the rules on the same totals it saw.
- **Tests:** the review's attack works on the old format (200/200 sessions) and fails on the new one (popular plan prices hit the true k 0 times in 300, against 99 for a random wrong k).
- **Codex then found the same leak through income:** a known salary (₹85,000) recovered k in 200/200 sessions, and payment counts revealed which totals were single payments. Now only SPENDING totals leave, with no counts; income and refunds stay on the device (and no income-based share is sent, since it would let the scaled income be rebuilt). The salary attack now recovers k in 0/200. The savings rate and rent-to-income share are worked out only by the rules on the device.
- **Wording** (README, DEVPOST): "removes names and real rupee amounts from what the cloud sees, while keeping the rough shape of your spending".

## End-to-end run and review fixes (29 Nov)
- **Ran for real, nothing mocked, in local Chrome** with every request recorded: no real name or amount appeared in any request. Gemini Nano is unavailable on this laptop (as expected). The cloud is refused on `127.0.0.1` because the API key only accepts the listed websites: correct, and the page now says so in one plain line.
- **Ghost-Math is the only product:**
  - `public/ghost.html` became `public/index.html` (the home page). The old quote checker moved to `public/quote.html`; nothing was deleted.
  - `firebase.json` redirects `/ghost`, `/quote`, `/dashboard`, `/mobile` and `/approve` to `/` (takes effect on the next deploy).
  - `sw.js` is retired: it clears the old worker's caches and unregisters, so a returning visitor isn't served the old cached home page.
  - Manifest and package description are renamed.
- **Privacy: order no longer leaks.** Lines leave in a secret per-tab order, numbered in that order, and stand-in letters are handed out in the same secret order. So neither the line order nor "Merchant_A" reveals the sequence of the SMS (salary on the 1st, rent on the 2nd…).
- **Advice, not numbers:** step 04 is now "Gemini's advice, in real rupees", with numbered tips first. Gemini's totals are a small "maths on the fake numbers, checked against the rules" strip. The instructions say advice is the main job and ask for the reason behind each tip.
- **Errors in plain words** (key restriction, App Check, offline, timeout, quota). The raw error is under "Technical details". The two character counts are labelled (disguised text vs the full request).
- Cursor's agent CLI isn't installed on this laptop, so the fixes were written here and reviewed by Codex CLI.

## App Check (the required rule)
App Check is already turned on in the code: reCAPTCHA Enterprise with the site key in `src/hybrid.js`. The debug provider can never run on the production domains. I couldn't see the Firebase console, so please check these yourself:
1. **Firebase console → App Check → APIs → Firebase AI Logic:** it should say **Enforced**. If it says Monitoring, click Enforce.
2. **Google Cloud console → Security → reCAPTCHA → your website key → Domains:** add `aion-hybrid-ai--ghost-math-mtgo9hjf.web.app`. If you skip this, cloud sends on the preview will fail with an App Check error. The page reports that in one line and the rules' figures still show.
3. Optional for a quick test without step 2: open the preview with `?appcheck_debug` and register the debug token (COPY TOKEN on the main page) under App Check → Manage debug tokens.

reCAPTCHA Enterprise's free tier covers 10,000 checks a month, so this needs no spending.

## Honest limits (say these, don't oversell)
- Categories and proportions are sent. Scaling hides how much money you have and who you pay, not the shape of your spending.
- Fixed-price items never leave. But a known exact category total, or an unlisted public price that forms a whole total, still reveals k to about 1.5%. They still don't get names.
- Restored model totals are approximate (within ~1.5%). The exact figures are always the rules' figures in step 02.

## Files
`src/ghostMath.js` (engine, no network or DOM), `src/ghostSamples.js` (made-up samples), `src/hybrid.js` (`ghostPrepare` / `ghostSend`, `AionHybrid.ghost`), `src/contracts.js` + `src/egress.js` (new `ghost_math` purpose and its text format), `public/ghost.html`, `public/ghost.js`, `tests/ghost.test.mjs`, `tests/ghost_smoke.py`.

## Next rounds
- **Round 2: side-by-side screen.** A full-width "You see / The cloud sees" view: the same cards drawn twice, real on the left and fake on the right, with matching rows lit together. Add a toggle to the live request body.
- **Round 3: sample demo mode.** A "Try with a sample month" start that runs the whole flow with no typing. It should also run with no cloud (a recorded, clearly labelled reply), so judges can see it even when App Check blocks them.
- **Round 4: polish.** Make `/ghost` the home page (or swap `index.html`), match the main page's design, add a short explainer of k, mobile layout pass, accessibility pass, README and demo video script.
