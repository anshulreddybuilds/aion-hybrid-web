# Ghost-Math: Devpost write-up (#BuildHybridAI 2026)

> Copy each section into the matching Devpost field. The app link points at the preview that is up now; the video link stays **TODO** until the YouTube upload.

**Project name:** Ghost-Math

**Tagline (up to 200 characters):** Gemini advises on your month without seeing your names or real rupees: your device sends only spending totals per category, scaled by a secret number.

**Links**
- Live app (preview, up now): https://aion-hybrid-ai--combined-ae2g581a.web.app/ — after the final deploy this becomes https://aion-hybrid-ai.web.app/ghost
- Video: **TODO** YouTube link (before the deadline)
- Code: https://github.com/anshulreddybuilds/aion-hybrid-web/tree/combined

## Inspiration

In India most of our money arrives as SMS: "Rs.450.00 debited from A/c XX4821 to VPA swiggy@icici". A month of those alerts is the most honest budget most people have, and the most private thing on their phone: names, amounts, landlords, salaries.

Cloud AI is good at turning that into advice, but sending it means sending your whole financial life. The privacy tools we looked at blank the amounts out first, and then the model can't do the one thing you wanted, which is the maths. We wanted the cloud's advice without the cloud seeing names or real amounts.

## What it does

Ghost-Math is a private money lens that runs in the browser.

1. You paste a month of bank or UPI SMS alerts (Hindi and Hinglish too) or a simple budget.
2. **Plain code on your device** reads them and works out spending by category, the rent + EMI share of income, the savings rate and a few tips, in real rupees. One-time passwords, failed payments, payment requests and card-bill confirmations are left out, and it tells you why.
3. Before any model sees anything, the same code **adds spending up into one total per category**, **multiplies each total by a secret number k** (picked per tab, anywhere from a quarter to four times, kept only in memory) and **keeps income, savings, unrecognised lines and fixed-price items like Netflix or a phone recharge on the device entirely**. Only lines like `debit | rent | 20413` can leave: no names, no payment counts, no income, no savings.
4. Gemini gives advice on those scaled totals. **Gemini Nano** in Chrome answers on the device when it's available; otherwise **cloud Gemini through Firebase AI Logic** does.
5. Back on the device, Ghost-Math divides Gemini's figures by k and checks its maths against its own rules on the same totals. The savings rate and rent-to-income share are worked out only on the device.

**What that protects, honestly:** Ghost-Math removes names and real rupee amounts from what the cloud sees, while keeping the rough shape of your spending. It works because **proportions survive scaling**: rent + EMI is 79% of your spending on your numbers, and about 79% on Gemini's.

The screen is built to be verifiable. A side-by-side view shows every spending category as you see it next to exactly what Gemini gets, with income, savings, unrecognised lines and fixed-price items marked as kept on the device. After a send, you can open the actual request body captured from the page's own network call. The answer is labelled honestly: "Answered by Gemini Nano on this device · nothing was sent", or "Answered by cloud Gemini · real names in it: 0 of 12".

A captioned **demo mode** plays the whole flow in about a minute.

## How we built it

- **Firebase AI Logic hybrid inference.** One `getGenerativeModel` call with `InferenceMode` (prefer on-device, prefer cloud, on-device only). The cloud gets a JSON `responseSchema`; Gemini Nano gets the same shape as a `responseConstraint`. Both receive the identical scaled totals, so a cloud fallback can never see more than Nano does. The answer label comes from the SDK's `inferenceSource`.
- **Firebase App Check** with reCAPTCHA Enterprise, **enforced**, so only this app can call the model. The debug provider can never switch on for production hosts.
- **A rules engine** (`src/ghostMath.js`, plain JavaScript with no network, DOM, clock or `Math.random`). It covers the SMS and budget parser (English, Hindi, Hinglish, lakh/crore), the rules, the disguise (category totals, k from ¼ to 4 on a log scale, a ±1.5% secret wobble per total, income, savings, unrecognised lines and fixed-price items kept on the device), the restore and the checks.
- **A disclosure boundary** reused from our earlier AION work: per-purpose field allowlists, one approval per send by a real click, a real-name scanner as the last line of defence, and an outbound monitor that records the exact request bodies for the on-screen proof.
- **No framework:** plain HTML, CSS and JS, bundled with esbuild, hosted on Firebase Hosting.

## Challenges we ran into

- **Making k hard to recover.** Multiplying by a single k sounds safe. A hackathon review showed it wasn't: our first version sent one line per payment, and dividing the scaled Netflix line by its public ₹649 price recovered k to about 1.5%, which undoes every line. Codex then found that a known salary does the same. Now only spending totals per category leave, with no payment counts; fixed-price items (subscriptions, recharges), income, refunds, savings and unrecognised lines never leave; k ranges from a quarter to four times; and each total gets a secret ±1.5% wobble. Tests reproduce both attacks on the old format (each works in 200 of 200 sessions) and show they fail on the new one.
- **The model doesn't always follow the format.** In a real run Gemini wrote "save 551 a month" straight into a tip instead of using the placeholder, so a scaled number reached the screen. Now every figure the model writes is treated as scaled until divided back, and a test checks that no scaled number ever reaches the screen.
- **Restoring without lying.** Scaling noise turned ₹24,000 rent into "₹24,306". So a figure that matches one the rules already know is shown exactly, anything else is marked *about*, and the check against the rules prints its own gap.
- **Real SMS are messy.** OTP messages, failed payments, card-bill confirmations and refunds all mention money. Our first parser counted a card-bill confirmation as income. We built an edge-case suite and a fuzz test of 400 random months to find these.

## Accomplishments that we're proud of

- The cloud gives real advice on your month and **we can show it never saw a name, your income or a real amount**. The page shows the exact request, and a fuzz test checks the boundary on 400 random months.
- Every claim on screen is measured by code: request characters observed, names checked, the gap to the rules.
- It works with no model at all (the rules), with Nano on the device, or with cloud Gemini, and it says which.
- Real cloud runs through App Check answered in about 3 seconds.

## What we learned

- Privacy and usefulness aren't a trade-off if you choose what to hide: hide names and magnitudes, keep the rough shape. And a single known price can undo a disguise, so test your privacy claims the way an attacker would.
- Hybrid AI is most useful when the device and the cloud get exactly the same disguised input, so the choice between them is about speed and availability, never about privacy.
- Treat model output as untrusted input, even from your own prompt: real runs broke three of our format assumptions.

## What's next for Ghost-Math

- A Chrome extension or Android share target, so alerts don't have to be copied by hand.
- More bank formats and Indian languages, and multi-month trends.
- Nano-only mode as the default once Gemini Nano is on more devices.

## Built with

Firebase AI Logic · Gemini (gemini-3.5-flash-lite) · Gemini Nano (Chrome Prompt API) · Firebase App Check · reCAPTCHA Enterprise · Firebase Hosting · JavaScript · esbuild · Playwright (tests)

---

**Honesty notes for the form** (keep them true):
- Gemini Nano answering on this page has been tested only with a mocked Nano so far; a real test on another PC is planned before submission (`FRIEND_PC_TEST.md`). Update this note after that test.
- The dashboard front end in the repo predates the hackathon (copied from the author's private AION project); Ghost-Math and the hybrid layer were built for #BuildHybridAI. See `README.md`.
- Created by Anshul Reddy.
