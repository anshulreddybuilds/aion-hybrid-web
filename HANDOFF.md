# Start here (updated 28 Nov 2026, end of session 1 of the tools + jobs run)
- **Branch:** `ghost-math`, never pushed. The leak fix and `CLAUDE.md` are committed as `ea14c98` (session 2). Next: job 3, then job 4.
- **Job 1: the 5 tools. All added, none failed:**
  1. `~/.claude/settings.json` env: `CLAUDE_CODE_DISABLE_1M_CONTEXT=1`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=70`, `BASH_MAX_OUTPUT_LENGTH=15000`. Done.
  2. `ccusage@20.1.2` installed globally, telemetry disabled (`~/.config/ccusage/telemetry.json` → enabled:false), statusLine `ccusage statusline` added. Done.
  3. rtk 1.2.1 via winget (full path: `%LOCALAPPDATA%\Microsoft\WindowsApps\winget.exe`; Git Bash has no `winget` on PATH). `rtk init -g --auto-patch` added the Bash PreToolUse hook, `~/.claude/RTK.md` and `@RTK.md` in the global CLAUDE.md. Telemetry disabled. `rtk gain` shows the savings dashboard. Done. rtk lives in `%LOCALAPPDATA%\Microsoft\WinGet\Links`, so a Git Bash shell started before the install needs that folder added to PATH.
  4. Firebase plugin: `firebase@firebase` installed in Claude (user scope) and in Codex (1.2.0). The skills include `firebase-ai-logic-basics`. Done.
  5. `chrome-devtools` MCP (user scope, `npx -y chrome-devtools-mcp@1.14.0 --autoConnect --no-usage-statistics`). `claude mcp list` shows it Connected without `cmd /c`. Chrome remote debugging is still off (Anshul switches it on later). Done.
  - **`DO_NOT_TRACK=1` is already set as a Windows User environment variable.** Leave it as it is (Anshul's call). It is probably why `/remote-control` says it isn't available.
  - `CLAUDE.md` "Session rules" is written (repo root, uncommitted).
  - Tools available: Gemini CLI **is installed** (`/c/Users/sneha/AppData/Roaming/npm/gemini`), so job 4 uses it. Cursor agent: `C:\Users\sneha\AppData\Local\cursor-agent\agent.cmd`. Codex: `codex-cli 0.169.0`.
- **Job 2: done, commit `ea14c98`** (Codex passed on round 4). All suites passed: ghost 122, ghost_edge 43, engine 89, live_engine 277, quotes 101, send 18, ui_border_smoke 97/97, headless_smoke 198/198, GHOST SMOKE 82, GHOST ATTACK 49. Run the Python suites with `PYTHONIOENCODING=utf-8`.
  - The `headless_smoke` timeout was a test fault: an unmocked cloud send. **Its first run sent real requests to Google** (App Check debug-token exchange and Vertex, both 403; the web API key showed in console URLs). All 4 browser suites now block outside DNS.
  - **Open (minor):** the dashboard stays busy while a cloud call hangs. A known exact category total, or an unlisted public price forming a whole total, reveals k to about 1.5% (disclosed limit).
- **Speed rule (Anshul, mid-run):** jobs 3 and 4 work in batches: confirm every finding first, fix all together, run every suite once, one Codex review per batch (a second only for a real bug), commit locally after each batch.
- **Key files:** `src/ghostMath.js`, `src/hybrid.js`, `public/ghost.js`, `public/index.html`, `tests/ghost*.{mjs,py}`, `FRIEND_PC_TEST.md`, `DEVPOST.md`.
- **Don't redo:** the tool installs above; job 2; rounds 1–4 below.

## What's left (copied in full from Anshul's message 2)
JOB 2: save the Netflix-line leak fix (already written, its suites passed): run the old dashboard browser suite and get Codex's re-review of the income part; if both pass, commit locally.
JOB 3: pre-submission bug hunt: privacy patterns, fallbacks (no Nano, cloud refused), edge inputs, phone layout, first run, the demo and record button, FRIEND_PC_TEST.md, Devpost rules. Rank them; fix the clear ones with Codex reviewing.
JOB 4: four-hacker red-team contest on the local copy only. No attacks on the live or preview site, Firebase, Google services or anything not ours; no real keys or personal data in prompts or logs. Four competitors, framed as winners of four top hackathons and bug bounties chasing a $1M prize: Codex on web and input security; Cursor on UI and the demo path; a fresh Claude subagent on prompt injection and fallbacks; Gemini CLI if already installed (don't install it), else a second Codex run, on privacy and data leaks. Dedupe, confirm each finding, score a severity-weighted leaderboard, fix the clear ones with Codex reviewing, rerun every suite, commit locally.
Update HANDOFF.md before you stop. Final message, result first: tools added or failed, commits made, the leaderboard, a ranked list of fixed vs open. No push.

---

# Ghost-Math: Round 1 handoff (28 Nov 2026)

Branch: `ghost-math` (not merged to main, not deployed live).
Preview (expires 5 Dec 2026): **https://aion-hybrid-ai--ghost-math-mtgo9hjf.web.app/** (Ghost-Math is the home page from the 29 Nov commit; the old /ghost address redirects there once deployed)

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
