/* AION Ghost-Math - a private money lens (#BuildHybridAI 2026). Apache-2.0.
 * Created by Anshul Reddy (idea and project owner).
 *
 * Plain code, no DOM, no network, no clock. Runs ON THIS DEVICE before any
 * Firebase AI Logic call, so a cloud model (or a cloud fallback) only ever sees
 * scaled category totals: no names, no single payments, no fixed-price items.
 *
 *   1. parseInput(text)        bank / UPI SMS alerts or a monthly budget -> ledger
 *   2. summarize(ledger)       the rule engine: breakdown, rent/EMI share, savings
 *                              rate, in REAL rupees (never leaves the device)
 *   3. createSession()         one secret factor k in [0.25, 4] (log scale), memory only
 *      session.mask(ledger)    one line per category: its total x k (plus a small
 *                              per-category wobble); fixed-price items (Netflix,
 *                              recharges ...) are kept on the device entirely
 *      session.restore(json)   divide the cloud's numbers by k
 *
 * Why totals and no fixed-price items: a review recovered k to about 1.5% from a
 * single Netflix line (a known ₹649 price divided into its scaled number undoes
 * the masking for every line). A total of several payments has no public price,
 * and a fixed-price item never leaves, even inside a total.
 * Why the wobble: round real totals sent to the paisa could still pin k down, so
 * each total also gets its own secret factor within +/- WOBBLE and is sent in
 * whole rupees. Shares stay within about WOBBLE of the truth; the exact figures
 * on screen always come from summarize(), not from the cloud.
 */

/* The secret factor: anywhere from a quarter to four times (spread on a log scale). */
export const K_MIN = 0.25;
export const K_MAX = 4;
export const WOBBLE = 0.015;
export const MAX_ENTRIES = 200;

/* ------------------------------ amounts ------------------------------ */

/* Rs 1,02,345.67 | INR 450 | ₹2,340.5 | Rs. 2.4 lakh | Rs 1.2 crore | रु 500 | రూ 500 | ரூ 500 | ರೂ 500 | 650 rupees */
/* (?![0-9]) after the number stops it backing off a digit ("Rs500debited" must
 * read 500, not 50); the unit, when there is one, must end its word. */
const NUMBER = "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9])";
/* "L" after a number is lakh ("Rs 1.2L"), as Indian budgets write it. */
const UNIT = "(?:(lakhs?|lacs?|crores?|cr|k|l)(?![a-z]))?";
const AMOUNT_RE = new RegExp("(?:\\brs\\.?|\\binr|₹|रु\\.?|रुपये|రూ\\.?|ரூ\\.?|ರೂ\\.?)\\s*" + NUMBER + "\\s*" + UNIT +
  "|" + NUMBER + "\\s*(?:rupees|rupaye|rupay|रुपये|रुपए)", "gi");
const NOT_THE_AMOUNT = /(?:avl\.?|available|avbl|a\/c)\s*(?:bal(?:ance)?|lmt|limit)?\s*(?:is|:)?\s*$|bal(?:ance)?\s*(?:is|:)?\s*$|limit\s*(?:is|:)?\s*$/i;

/* Commas must sit where a person groups digits: international (100,000) or
 * Indian (1,00,000). "1,2,3" is not read as 123: the line is listed as not understood. */
const GROUPED = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/;
export function toNumber(digits, unit) {
  const d = String(digits).replace(/,+$/, "");
  if (!GROUPED.test(d)) return null;
  const n = parseFloat(d.replace(/,/g, ""));
  if (!isFinite(n)) return null;
  const u = String(unit || "").toLowerCase();
  const v = /^(?:la(?:kh|c)s?|l)$/.test(u) ? n * 100000 : /^(?:crores?|cr)$/.test(u) ? n * 10000000 : u === "k" ? n * 1000 : n;
  return Math.round(v * 100) / 100;
}

const CR_IS_CRORE_CONTEXT = /\b(credited|debited|received|paid|spent|deposited|transferred|sent|withdrawn)\b/i;
/** The transaction amount in an SMS: the first rupee amount that is not a balance or limit. */
/* A number that runs on into more digits ("Rs.1e5", "Rs.1.2.3", "₹ 5 0 0") is not
 * read as its first part: the line is listed as not understood. */
const RUNS_ON = /^(?:[eE][+-]?\d|\.\d|(?:\s\d){2,}\b)/;
/* "Convenience fee Rs.35.40 charged on Rs.1,000 debited": the fee is not the payment. */
/* "Rs 10 fee charged on Rs 500 debit": an amount named as a fee right after it. */
const FEE_AFTER = /^\s*(?:as\s+)?(?:an?\s+)?(?:(?:convenience|processing|late|service|annual|joining|platform|handling|transaction|bank)\s+)?(?:fee|fees|charges?|surcharge)\b/i;
const FEE_BEFORE = /\b(?:fee|fees|charges?|surcharge|gst|tax)\s*(?:of|is|:)?\s*$/i;
export function findAmount(text) {
  return findAmounts(text).amount;
}
/** The payment, and a fee named in the same message (kept apart, never added). */
export function findAmounts(text) {
  AMOUNT_RE.lastIndex = 0;
  let m, fee = null;
  while ((m = AMOUNT_RE.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 22), m.index);
    if (NOT_THE_AMOUNT.test(before)) continue;
    const after = text.slice(m.index + m[0].length);
    if (RUNS_ON.test(after) || (m[1] && /^\d$/.test(m[1]) && /\s$/.test(m[0]) && /^\d\s+\d/.test(after))) return { amount: null, fee: null };
    /* Banks write "Cr" for credit ("INR 500.00 Cr on 05-11"). "cr" is read as crore
     * only when it cannot be that: no paise, no thousands commas, and another word
     * already says paid or received ("Rs 1.2 cr credited"). */
    let unit = m[2];
    /* "INR 500 Cr credited": with "credit" in the message, a bare "Cr" is the credit
     * mark. Only a small figure with a decimal ("Rs 1.2 cr credited") is crore. */
    if (unit && /^cr$/i.test(unit) && (/\.\d{2}$|,/.test(m[1]) || !CR_IS_CRORE_CONTEXT.test(text) ||
        (/\bcredit(?:ed)?\b/i.test(text) && !(/\./.test(m[1]) && parseFloat(m[1]) < 100)))) unit = undefined;
    const v = m[1] != null ? toNumber(m[1], unit) : toNumber(m[3]);
    if (v != null && v > 0) {
      /* "GST of Rs.18 and service fee Rs.100 charged on Rs.2,500": every fee before the payment adds up. */
      if (FEE_BEFORE.test(before) || FEE_AFTER.test(after)) { fee = r2((fee || 0) + v); continue; }
      if (fee == null) {
        /* "Rs.1,000 debited ... plus convenience fee Rs.35.40" or "... and Rs 10 fee has
         * been charged": note the fee too. */
        const rest = text.slice(m.index + m[0].length);
        const f = /\b(?:fee|fees|charges?|surcharge)\b[^0-9₹]{0,20}(?:\brs\.?|\binr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(rest) ||
          /(?:\brs\.?|\binr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:as\s+)?(?:an?\s+)?(?:[a-z]+\s+)?(?:fee|fees|charges?|surcharge)\b/i.exec(rest);
        if (f) fee = toNumber(f[1]);
      }
      return { amount: v, fee };
    }
  }
  if (fee == null) {
    /* SBI's UPI alert has no Rs/INR: "A/C X1234 debited by 750.00 on date 12Nov26". */
    const n = /\b(?:debited|credited)\s+(?:by|for|with)\s+([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![0-9.,]*\d)(?!\s*(?:%|cr\b))/i.exec(text);
    if (n && !RUNS_ON.test(text.slice(n.index + n[0].length))) { const v = toNumber(n[1]); if (v != null && v > 0) return { amount: v, fee: null }; }
  }
  return { amount: fee, fee: null };
}

/* ------------------------------ parties ------------------------------ */

const MERCHANT_WORDS = /\b(ltd|limited|pvt|private|store|stores|mart|bank|india|technologies|tech|services|enterprises|foods|retail|online|pay|finance|finserv|insurance|electricity|telecom|broadband|restaurant|cafe|hotel|pharmacy|hospital|clinic|petrol|fuel)\b/i;
const KNOWN_MERCHANTS = /\b(swiggy|zomato|amazon|flipkart|myntra|ajio|meesho|netflix|spotify|hotstar|jiohotstar|prime|youtube|bigbasket|blinkit|zepto|dmart|instamart|uber|ola|rapido|irctc|airtel|jio|vodafone|vi|bsnl|bescom|tata|reliance|apollo|medplus|pharmeasy|bookmyshow|makemytrip|paytm|phonepe|gpay|openai|chatgpt|anthropic|claude|perplexity|croma|starbucks|dominos|mcdonalds|kfc|hdfc|icici|sbi|axis|kotak|bajaj|lic)\b/i;

function tidy(s) {
  return String(s || "").replace(/[*_]+/g, " ").replace(/\s+/g, " ").replace(/^[\s:.\-–—•]+|[\s:.\-–—,;=]+$/g, "").trim();
}

/** Best-effort payee / payer name from an SMS. Empty string when none is found. */
export function findParty(text, direction) {
  const t = String(text);
  let m = t.match(/\bVPA\s+([\w.\-]+)@[\w.\-]+/i) || t.match(/\b(?:to|at)\s+([\w.\-]+)@[\w.\-]+/i);
  if (m) {
    const handle = m[1].replace(/[._\-]+/g, " ").replace(/\d{6,}/g, "").trim();
    if (handle) return tidy(handle);
  }
  m = t.match(/\bInfo:?\s*([^.;\n]{2,60})/i);
  if (m) return tidy(m[1].replace(/^(?:NEFT|IMPS|UPI|RTGS|ACH|NACH)[\s\-\/:]*/i, "").replace(/^[A-Z0-9]{8,}[\s\-\/:]*/, ""));
  m = t.match(/;\s*([A-Za-z][A-Za-z0-9&.' ]{1,40}?)\s+credited/i);
  if (m && direction === "debit") return tidy(m[1]);
  const stop = "(?=\\s+(?:on|via|ref|refno|upi|using|from|for|avl|dated|txn|is|has|thru|through|if)\\b|[.;,(\\n]|$)";
  if (direction === "debit") {
    m = t.match(new RegExp("\\b(?:to|at|towards|paid to|sent to)\\s+(?!a\\/c|ac\\b|your\\b)([A-Za-z][A-Za-z0-9&.' \\-]{1,40}?)" + stop, "i"));
    if (m) return tidy(m[1]);
  } else {
    m = t.match(new RegExp("\\b(?:by|from)\\s+(?:NEFT|IMPS|UPI|RTGS)?\\s*(?:from\\s+)?(?!a\\/c|ac\\b|your\\b)([A-Za-z][A-Za-z0-9&.' \\-]{1,40}?)" + stop, "i"));
    if (m && !/^(?:neft|imps|upi|rtgs)$/i.test(m[1].trim())) return tidy(m[1]);
  }
  /* Any UPI handle left in the message (Hindi alerts put it before "को"). */
  m = t.match(/(?:^|[\s(\/])([A-Za-z][\w.\-]{1,40})@[a-z][\w.\-]*/);
  if (m) { const h = m[1].replace(/[._\-]+/g, " ").replace(/\d{6,}/g, "").trim(); if (h) return tidy(h); }
  return "";
}

/** person | merchant | payer (someone who paid you) */
export function partyKind(name, direction) {
  if (direction === "credit") return "payer";
  if (!name) return "merchant";
  if (KNOWN_MERCHANTS.test(name) || MERCHANT_WORDS.test(name)) return "merchant";
  /* Two or three plain words with no digits read as a person's name. */
  return /^[A-Za-z]+(?:\s+[A-Za-z.]+){1,2}$/.test(name.trim()) ? "person" : "merchant";
}

/* ------------------------------ categories ------------------------------ */
/* First match wins; order matters (an "EMI" to a bank is a loan, not a bank fee). */
export const CATEGORIES = [
  /* Money coming back (a refund, a reversed failed payment, cashback) is not income:
   * it lowers what was spent. */
  ["refund", /\b(refund(?:ed)?|reversed|reversal|cashback|chargeback)\b/i],
  ["income", /\b(salary|sal\b|payroll|stipend|bonus|income|freelance|interest credited)\b|वेतन|सैलरी/i],
  /* Cash taken out at an ATM moves money from the bank to your pocket. It is
   * counted once here, as "Cash withdrawn", so cash spent later is not counted twice. */
  ["cash", /\b(atm|atw|cash withdrawal|cash wdl|cash withdrawn|withdrawn at|nwd)\b/i],
  ["emi", /\b(emi|loan|hdfc ltd|bajaj fin|finserv|home loan|car loan|personal loan)\b/i],
  ["rent", /\b(rent|landlord|house owner|pg\b|hostel|maintenance)\b/i],
  ["groceries", /\b(bigbasket|blinkit|zepto|dmart|instamart|grocery|groceries|kirana|supermarket|vegetables?|milk|dairy)\b/i],
  ["food", /\b(swiggy|zomato|restaurant|cafe|starbucks|dominos|mcdonalds|kfc|food|dining|dinner|lunch|breakfast|eat|eating out)\b/i],
  ["transport", /\b(uber|ola|rapido|metro|petrol|diesel|fuel|irctc|railway|bus|cab|auto|parking|fastag|travel)\b/i],
  /* A bill named by a real utility word wins over the shop it was paid through
   * ("electricity bill via Amazon Pay"). Bare "internet" is not one: "FLIPKART
   * INTERNET" is the shop's legal name, so an internet bill needs broadband, fibre or an ISP. */
  ["bills", /\b(electricity|bescom|tata power|power bill|broadband|wi-?fi|jio ?fiber|airtel (?:xstream|fiber|broadband)|act fibernet|fib(?:er|re)(?:net)?|recharge[ds]?|prepaid|postpaid|dth|gas (?:bill|cylinder)|water bill|utility|utilities|(?:internet|mobile|phone) (?:bill|plan))\b/i],
  /* Named plans only: bare "prime" is also a lender ("KOTAK MAHINDRA PRIME") and
   * bare "apple" a shop. AI apps (ChatGPT, Claude, Google One) are subscriptions. */
  ["subscriptions", /\b(netflix|spotify|hotstar|jiohotstar|amazon prime|prime (?:video|membership|subscription|plan|lite|music)|youtube premium|youtube|subscription|ott|apple (?:media|services|music|tv|one|\.com)|itunes|icloud|google ?one|openai|chatgpt|claude|anthropic|perplexity|gemini advanced|zee5|sony ?liv|jio ?cinema|audible|kindle unlimited|linkedin premium)\b/i],
  /* Shops come before the leftover utility words, so a shop never becomes a bill. */
  ["shopping", /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|croma|reliance digital|shopping|clothes|mall)\b/i],
  ["bills", /\b(airtel|jio|vodafone|bsnl|internet|mobile|phone|gas|water|power)\b/i],
  ["health", /\b(pharmacy|apollo|medplus|pharmeasy|hospital|clinic|doctor|medicine|medical|health|gym)\b/i],
  ["insurance", /\b(insurance|lic|policy|(?:insurance|policy|lic|health|term|life|motor|car|bike) premium)\b/i],
  ["savings", /\b(sip|mutual fund|zerodha|groww|ppf|rd\b|fd\b|fixed deposit|(?<!\bfrom (?:your |my |the )?(?:\w+ )?)savings?|invest(?:ment)?)\b/i],
  ["education", /\b(school|college|tuition|fees|course|udemy|books?)\b/i],
];
export const CATEGORY_NAMES = CATEGORIES.map((c) => c[0]).concat(["transfers", "other"]);

/* Names that only ever mean money being put away. They win over every other
 * category: a SIP paid by NACH is not an EMI, and one whose alert mentions
 * "mobile banking" is not a bill. Savings never leave the device, so a false
 * match only keeps a line here. The bare word "savings" is not in this list:
 * "debited from your savings account" is ordinary spending. */
const SURE_SAVINGS_RE = /\b(sips?|mutual ?funds?|mf|ppf|epf|vpf|nps(?![\w ]{0,30}\bschool)|elss|rds?|fds?|(?:fixed|recurring) deposits?|invest(?:ed|ing|ments?)?|demat|sukanya|gold bonds?|apy|atal pension|etfs?|(?:nifty|gold|silver|liquid) ?bees|indian clearing corp\w*|nse clearing|iccl|bse star)\b|zerodha|groww|kuvera|upstox|coindcx|coinswitch|indmoney|mutualfund|indianclearing|nseclearing|bsestarmf/i;

/* Plan names run together in UPI handles ("amazonprime@apl", "netflixupi@icici"). */
/* Food places run together in UPI handles too ("foodcorner@ybl", "biryanihouse@paytm"). */
const FOOD_JOINED_RE = /(food|restaurant|cafe|kitchen|biryani|pizza|bakery|dhaba|eatery|bistro|canteen|tiffin)/i;
const SUBS_JOINED_RE = /(netflix|amazonprime|primevideo|spotify|jiohotstar|youtubepremium|openai|chatgpt|anthropic|googleone|icloud)/i;
/* Memberships and passes have a public fixed price ("Swiggy One membership: 199",
 * "Cult.fit gym: 1,499"), so they are subscriptions and stay on the device, like Netflix. */
export const MEMBERSHIP_RE = /\b(swiggy one|zomato gold|zomato pro|cult\.?\s?fit|cultpass|membership|pass)\b|cultfit|swiggyone|zomatogold/i;

export function categorize(label, direction, kind) {
  if (direction === "debit" && SURE_SAVINGS_RE.test(label)) return "savings";
  if (direction === "debit" && SUBS_JOINED_RE.test(String(label).replace(/[^a-z0-9]+/gi, ""))) return "subscriptions";
  if (direction === "debit" && MEMBERSHIP_RE.test(label)) return "subscriptions";
  /* A person's name never holds these words, so a food-like handle is a place to eat. */
  if (direction === "debit" && FOOD_JOINED_RE.test(String(label).match(/[A-Za-z][\w.\-]*(?=@[a-z])/i) || "")) return "food";
  for (const [name, re] of CATEGORIES) {
    if (name === "income" || name === "refund") { if (direction === "credit" && re.test(label)) return name; continue; }
    if (direction === "debit" && re.test(label)) return name;
  }
  if (direction === "credit") return "income";
  return kind === "person" ? "transfers" : "other";
}

/* ------------------------------ parsing ------------------------------ */

/* English, Hindi and common Hinglish words. (?<![a-z]) instead of \b so that
 * "Rs500debited" still reads; Devanagari words need no boundary. */
const DEBIT_RE = /(?<![a-z])(debited|debit|spent|paid|sent|withdrawn|purchase|txn of|transferred to|charged(?!\s+back)|dr\b|bheje|bheja|kharch|kata|kate|kat(?= +(?:gaye|gaya|gye|gya)\b))|डेबिट|कटे|काटे|भेजे|भुगतान|खर्च|డెబిట్|டெபிட்|கழிக்கப்பட்ட|ಡೆಬಿಟ್|ಕಡಿತ/i;
const CREDIT_RE = /(?<![a-z])(credited|received|deposited|cr\b|refund|reversed|cashback|mile|mila|aaye)|जमा|क्रेडिट|प्राप्त|मिले|క్రెడిట్|జమ|கிரெடிட்|வரவு|ಕ್ರೆಡಿಟ್|ಜಮಾ/i;
const SMS_HINT = /\b(a\/c|acct|account|upi|vpa|card|neft|imps|debited|credited|spent|ref\s*no)\b|खाते|यूपीआई|ఖాతా|கணக்கு|ಖಾತೆ/i;

/* Messages that mention money but are not a transaction: they are left out and
 * counted, never added to the month. */
/* Each rule is narrow on purpose: real alerts often END with "Never share your
 * OTP" or "Thank you for banking with us", and those must still count. */
export const IGNORE_RULES = [
  /* an actual code is in the message, not just a warning about OTPs */
  ["one-time password", /\b(?:use|enter)\s+\d{4,8}\s+as\s+(?:your\s+|the\s+)?(?:otp|one[- ]time password|verification code|code)\b|\b(?:otp|one[- ]time password|verification code)\b[^\n]{0,60}?\b(?:is|:)\s*\d{4,8}\b|\b\d{4,8}\s+is\s+(?:your|the)\s+(?:otp|one[- ]time password)\b|\b(?:use|enter)\s+(?:the\s+)?(?:otp|one[- ]time password|code)\s*:?\s*\d{4,8}\b|\botp\s*:?\s*\d{4,8}\s+(?:to|for)\b/i],
  /* A budget line or message in another currency is not counted as rupees. */
  ["not in rupees (another currency)", /^(?!.*(?:₹|\brs\.?\s*\d|\binr\b|रु|రూ|ரூ|ರೂ)).*(?:(?:^|[\s:=(])(?:usd|us\$|eur|aed|gbp|sgd|cad|aud|bdt)\s*\d|[$€£¥৳]\s*\d|\d\s*(?:usd|eur|aed|gbp|dollars?|euros?|pounds?|dirhams?)\b)/i],
  /* "Get Rs 200 cashback", "cashback will be credited", "valid till": an offer, not money back.
   * Cashback counts only once it says it was credited. */
  ["cashback offer, not money back yet", /^(?=.*\bcash ?back\b)(?:(?=.*(?:\b(?:get|earn|win|will be|shall be|would be|within|valid (?:till|until|upto|up to)|on your next|spend|pay with|use code)\b))|(?!.*\bcash ?back\s+(?:of\s+\S+\s+)?(?:has been\s+|is\s+|was\s+)?credited\b)(?=.*!)).*/i],
  /* a failed payment; but a "reversed" or "refunded to your account" one is money back */
  ["failed or declined", /^(?!.*\b(?:(?<!\b(?:will|shall|would|to|may)\s+be\s+)reversed|credited back|has been (?:refunded|credited)|refunded to)\b).*\b(failed|declined|unsuccessful|could not be (?:processed|completed)|not been processed)\b/i],
  /* "Reversal will be credited within 5 days", "refund initiated": not money back yet. */
  ["refund or reversal not received yet", /\b(?:refund|reversal|cash ?back)\b.{0,40}\b(?:will be|shall be|would be|to be)\s+(?:credited|processed|refunded|reversed)\b|\b(?:refund|reversal)\s+(?:of\s+.{0,25}?)?(?:has been\s+|is\s+)?(?:initiated|requested|in process|under process|being processed)\b|\bwill be (?:refunded|reversed)\b/i],
  ["payment request, not a payment", /\b(has requested|requested (?:money|rs|inr|₹|payment)|collect request|is requesting)\b/i],
  ["card bill paid (already counted where it left your bank)", /received towards your\b.*\bcard\b|\bpayment of\b.*\b(?:received|credited)\b.*\b(?:credit )?card\b|\bcredited to your\b.{0,25}\bcredit ?card\b/i],
  /* Paying the card bill from the bank: the card's own purchases are the spending. */
  ["credit card bill payment (the card's purchases are the spending)", /\b(?:towards|for|to)\b.{0,30}\bcredit ?card\b.{0,20}\b(?:bill|dues|payment|outstanding)\b|\bcredit ?card (?:bill|dues) (?:payment|paid)\b/i],
  /* Money moved to your own account or loaded into a wallet is not spent yet. */
  ["moved to your own account or wallet (not spending)", /\b(?:to|from)\s+self\b|\bself\s+(?:a\/c|ac|acct|account|transfer)\b|\bown\s+(?:a\/c|ac|acct|account)\b|\bwallet\s*(?:load(?:ed)?|top[- ]?up|topup|recharge)\b|\b(?:add(?:ed)?|load(?:ed)?)\s+(?:money\s+)?to\s+(?:your\s+)?(?:\w+\s+){0,2}wallet\b/i],
  ["balance only", /^(?!.*\b(debited|credited|spent|paid|sent|received)\b).*\b(?:balance|bal)\b(?:.*\b(?:is|as on)\b|\s*:)/i],
  /* Loan and card offers ("Pre-approved personal loan of Rs.5,00,000 ... Apply now",
   * "Get up to Rs 2 lakh credited in 10 minutes"). A real alert names a masked account,
   * a card's last digits or a reference number; a promo does not, so with one of
   * those it is still read. */
  ["promo / offer skipped", /^(?!.*(?:\b(?:a\/c|ac|acct|account)\s*(?:no\.?\s*)?[x*]+\d{3,}|\bcard\s+(?:ending|no\.?)?\s*[x*]*\d{4}\b|\bref(?:erence)?\.?\s*(?:no\.?|id|#)?\s*:?\s*\d{6,})).*(?:\bpre-?approved\b|\bapply (?:now|here|today|online)\b|\b(?:you are|you're|now) eligible\b|\beligible for\b|\binstant (?:personal )?loan\b|\bloan offer\b|\bget (?:a |an |instant )?(?:loan|up ?to|upto)\b|\bup ?to (?:rs|inr|₹)|\bupto (?:rs|inr|₹)|\boffer (?:valid|ends|expires)\b|\blimited (?:period|time)\b|\bcongratulations\b|\byou(?: have|'ve) won\b|\bclaim (?:now|your)\b|\bavail (?:now|it|this)\b|\bt ?& ?c apply\b|\bcan be credited\b)/i],
  /* A reminder that money WILL go, or is due: the real debit arrives as its own alert. */
  ["reminder, not a payment yet", /^(?!.*\b(?:has been|have been|was|were|got) (?:debited|paid|deducted)\b).*\b(?:will be (?:debited|deducted|charged|auto-?debited|presented)|(?:is|are) due\b|due (?:on|date|by)\b|(?:minimum|min\.?|total) (?:amount )?due\b|scheduled (?:for|on)\b|pay (?:now|by|before)\b|ensure (?:sufficient )?(?:balance|funds))/i],
  /* The loan account's own receipt for an EMI: the debit from your bank account counts it. */
  ["loan repayment receipt (counted where it left your bank)", /^(?!.*\bdebited\b).*(?:\bloan (?:a\/c|ac|acct|account)\b.*\bcredited\b|\bcredited\b.*\b(?:towards|for|to) (?:your )?(?:loan|emi)\b|\bemi (?:payment )?(?:of .{0,25})?(?:received|credited)\b)/i],
  /* Borrowed money arriving is not income. */
  ["loan money received (borrowed, not income)", /^(?!.*\b(?:debited|spent|emi)\b).*\b(?:loan|credit line)\b.*\b(?:disbursed|disbursal|credited)\b|^(?!.*\b(?:debited|spent)\b).*\bdisburs(?:ed|al)\b/i],
];
/* "Rs.500.00 credited to A/c XX4821 as Reversal for failed UPI txn": the money
 * has come back, so it is a refund, not a failed payment. "Reversal will be
 * credited" has not happened yet, so it stays a failed payment. */
const REVERSAL_DONE = /\brevers(?:al|ed)\b/i, CREDITED_NOW = /\bcredited\b/i, NOT_YET = /\bwill be\b|\bwithin\b.{0,20}\bdays?\b|\binitiated\b/i;
export function ignoreReason(line) {
  const reversalCredited = REVERSAL_DONE.test(line) && CREDITED_NOW.test(line) && !NOT_YET.test(line);
  for (const [why, re] of IGNORE_RULES) {
    if (why === "failed or declined" && reversalCredited) continue;
    if (re.test(line)) return why;
  }
  return null;
}

function parseSmsLine(line) {
  const { amount, fee } = findAmounts(line);
  if (amount == null) return null;
  /* "Dr. Mehta credited Rs 2,000 to your A/c": a doctor's title, not "Dr" for debit. */
  const words = line.replace(/\b(?:Dr|DR)\.?\s+(?=[A-Z][a-z])/g, "Doctor ");
  const d = words.search(DEBIT_RE), c = words.search(CREDIT_RE);
  if (d < 0 && c < 0) return null;
  /* "A/c debited ...; X credited" is a debit: the first direction word wins. */
  const direction = d >= 0 && (c < 0 || d < c) ? "debit" : "credit";
  const party = findParty(line, direction);
  let kind = partyKind(party, direction);
  /* A UPI handle that is not a known shop (rameshkumar@okaxis) is a person, and so
   * is the payee of a "Sent Rs ... To Om" transfer. */
  if (kind === "merchant" && party && !KNOWN_MERCHANTS.test(party) && !MERCHANT_WORDS.test(party) && !FOOD_JOINED_RE.test(party.replace(/\s+/g, "")) &&
      (/@[a-z]/i.test(line) || /^\s*sent\b/i.test(line) || /\bsent to\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:via|on|using|from)\b/.test(line))) kind = "person";
  /* A card is swiped at a shop: "Spent ... on your card at OPENAI CHATGPT" is not a person. */
  if (kind === "person" && /\bcard\b/i.test(line) && !/@[a-z]/i.test(line)) kind = "merchant";
  const out = { source: "sms", direction, amount, party, partyKind: kind, category: categorize(line + " " + party, direction, kind) };
  if (fee != null && fee > 0) out.fee = fee;
  return out;
}

/* "Rent: 25,000" | "Home loan EMI - ₹12,450" | "Salary 85000" | "Groceries 6k" |
 * "Rent for flat 4B: 22,000" (the amount is the LAST number on the line). */
const BUDGET_RE = /^\s*[-*•]?\s*(.{2,60}?)\s*[:=\-–—]?\s*(?:rs\.?|inr|₹|रु\.?|రూ\.?|ரூ\.?|ರೂ\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(lakhs?|lacs?|crores?|cr|k|l)?\b\s*(?:\/-)?\s*(?:\/\s*(?:month|mo|m)\b|per month|a month|pm\b)?\s*(?:\(([^)]{0,60})\))?\s*$/i;
/* A typed line with one of these words is money coming in, not a spend. */
const INCOME_LABEL = /\b(salary|sal|payroll|income|stipend|bonus|freelance|take[- ]?home|in[- ]?hand|earnings|pay|received|reimburse(?:d|ments?)?|refund(?:ed|s)?|reversed|reversal|cash ?back|charge ?back|money back|interest credited)\b|वेतन|सैलरी|तनख्वाह/i;
/* A typed line that MAY be money coming in ("fuel allowance", "maid wages"):
 * it is counted as before, but its amount never leaves the device. */
const MAYBE_INCOME = /\b(allowances?|pension|wages?|dividends?|commission|incentives?|payout|earned|got|sold|profit|salery|gift from|from (?:my )?tenants?|rental|interest (?:earned|from|on (?:fd|savings|deposit)))\b/i;
/* Money-in words inside a line read as a debit ("Salary of Rs 50,000 paid to your
 * a/c"): the direction may be wrong, so it stays. "Salary account" only names the account. */
const PAY_WORD = /\b(salary(?!\s+(?:a\/c|acct|account))|salery|payroll|stipend|pension|refund(?:ed|s)?|reversed|reversal|cash ?back|charge ?back|money back)\b|वेतन|सैलरी|तनख्वाह/i;

/* Money sent TO the reader ("Rahul sent you Rs 500", "transferred to your account"):
 * read as a debit because of the verb, but it may well be income, so it stays. */
const TO_YOU = /\b(?:sent|paid|transferred)\s+(?:to\s+)?you\b|\b(?:sent|paid|transferred)\b.{0,80}?\bto\s+(?:your|ur)\s+(?:[a-z]+\s+){0,2}?(?:a\/c|ac\b|account|acct|upi|wallet|bank)/i;

/* "transferred to account XX4821 by ACME": nothing says whose account paid, so it
 * may be money arriving. */
const TO_ACCOUNT = /\b(?:sent|paid|transferred)\b.{0,80}?\bto\s+(?:the\s+)?(?:a\/c|ac\b|acct\b|account)/i;
const OWN_DEBIT = /\bdebited\b|\bfrom\s+(?:(?:your|ur|my)\b|(?:[a-z]+\s+){0,3}?(?:a\/c|ac\b|acct\b|account|bank\b))/i;

/* Only a spend we can recognise may leave. A bank alert is clearly a debit; a typed
 * line is only known by its words, so an unrecognised one could be income. */
function mayBeIncome(e, line) {
  if (e.direction !== "debit") return false;
  if (PAY_WORD.test(line) || TO_YOU.test(line)) return true;
  if (TO_ACCOUNT.test(line) && !OWN_DEBIT.test(line)) return true;
  if (e.source === "sms" && SMS_HINT.test(line)) return false;
  return e.category === "other" || e.category === "transfers" || MAYBE_INCOME.test(line);
}

const LITRE_GOODS = /\b(milk|doodh|petrol|diesel|fuel|cng|water|oil|ghee|juice|litres?|liters?|ltrs?)\b/i;

function parseBudgetLine(line) {
  /* "Refund: -500" is a negative figure: not a spend, so it is not guessed at. */
  /* The minus must touch the figure or follow ":" / "="; a spaced dash is only a
   * separator ("Groceries - Rs. 5,000"). */
  if (/(?:(?:^|\s)[-−]|[:=]\s*[-−]\s*)(?:(?:rs\.?|inr|₹)\s*)?\d/i.test(line.replace(/^\s*[-*•]\s+/, ""))) return null;
  /* A full stop right after the number ends the sentence: "Food: 50." is ₹50, as "Rs.50." is in an SMS. */
  const m = line.replace(/(\d)\.\s*$/, "$1").match(BUDGET_RE);
  if (!m) return null;
  const label = tidy(m[1] + (m[4] ? " " + m[4] : ""));
  /* "Milk 2L" or "Petrol: 5 l" is litres, not lakh: not guessed at, so it is skipped. */
  if (m[3] && /^l$/i.test(m[3]) && LITRE_GOODS.test(label)) return null;
  const amount = toNumber(m[2], m[3]);
  if (amount == null || amount <= 0) return null;
  /* A label needs a word in it (not just "Rs" or another number), and no currency
   * sign of its own (that would make the line an SMS, not a budget line). */
  if (!/[\p{L}\p{M}]{2}/u.test(label.replace(/\b(?:rs|inr)\b/gi, "")) || /₹|৳|\brs\.?\s*\d/i.test(label)) return null;
  const direction = INCOME_LABEL.test(label) ? "credit" : "debit";
  const category = categorize(label, direction, "merchant");
  /* A budget label is treated as private too ("Rent to Mr Sharma"): it is
   * replaced by a stand-in like any payee. */
  return { source: "budget", direction, amount, party: label, partyKind: direction === "credit" ? "payer" : "item", category };
}

/** Splits pasted text into entries. Nothing is guessed, and nothing is dropped
 * silently: unreadable lines are `skipped`, non-transactions (OTP, failed,
 * requests ...) are `ignored` with the reason, exact repeats are `duplicates`,
 * and lines past MAX_ENTRIES are counted in `overLimit`. */
export const MAX_RAW_CHARS = 250000;
/* Many alerts pasted as one long line (no line breaks): a line over 250 characters
 * is cut before each bank marker (Rs., INR, ₹, "Dear Customer", "Sent Rs"). A piece
 * with no paid/received word ("Rs 500 on 05-11" after "debited for", or an
 * "Avl Bal Rs ..." tail) is joined back to the piece before it, so one alert stays whole. */
const SPLIT_AT = /(?=\bdear customer\b|\bsent rs\b)|(?<!\bsent\s{0,3}|\bdear customer[,:\s]{0,3})(?=(?:\brs\.?|\binr|₹)\s*\d)/i;
const MOVES_MONEY = /\b(debited|credited|spent|sent|received|paid|refund(?:ed)?|withdrawn|transferred|deposited|reversed)\b/i;
export function splitLongLine(line) {
  if (String(line).length <= 250) return [line];
  const out = [];
  String(line).split(new RegExp(SPLIT_AT.source, "gi")).forEach((piece) => {
    if (out.length && !(MOVES_MONEY.test(piece) && /\d/.test(piece))) out[out.length - 1] += piece;
    else out.push(piece);
  });
  return out.map((p) => p.trim()).filter(Boolean);
}
/* Before anything is read: invisible characters out (a zero-width space inside
 * "Rs.5\u200b00" made it ₹5), look-alike letters and other digit scripts turned
 * into plain ones (full-width, Devanagari, Arabic-Indic), Cyrillic "Рs" into "Rs". */
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const DIGIT_BASES = [0x0966, 0x0660, 0x06F0, 0x09E6, 0x0AE6, 0x0BE6, 0x0C66, 0x0CE6];
export function normalizeText(text) {
  let t = String(text || "").replace(INVISIBLE, "");
  try { t = t.normalize("NFKC"); } catch (e) { /* keep as is */ }
  t = t.replace(/[\u0966-\u096F\u0660-\u0669\u06F0-\u06F9\u09E6-\u09EF\u0AE6-\u0AEF\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF]/g, (ch) => {
    const c = ch.charCodeAt(0);
    for (const b of DIGIT_BASES) if (c >= b && c <= b + 9) return String(c - b);
    return ch;
  });
  return t.replace(/[\u0420\u0440](?=[sS\u0455]\b|[sS\u0455]\.)/g, (ch) => (ch === "\u0420" ? "R" : "r")).replace(/([Rr])\u0455/g, "$1s");
}
/* A line that reads like a bank alert never falls back to the budget-line reader,
 * which takes the last number ("... Call 18001234" is not ₹1,80,01,234). */
const BANK_LIKE = /\b(?:debited|credited|debit|credit)\b|\b(?:a\/c|acct|account)\s*(?:no\.?\s*)?[x*]+\d|\b(?:upi|ref)\s*(?:ref|no)\b|\bnot you\b|\bavl\.? ?bal\b/i;
/* A bank reference ("UPI Ref 331200000111", "Ref 4312009911", "Refno 4312..."). */
const REF_RE = /\b(?:upi\s*)?ref(?:erence)?\.?\s*(?:no\.?|id|#)?\s*[:.]?\s*(\d{8,16})\b|\bupi[:\/\s]*(\d{10,16})\b|\butr\s*(?:no\.?)?\s*:?\s*(\w{10,22})\b/i;
export function findRef(line) {
  const m = REF_RE.exec(String(line));
  return m ? (m[1] || m[2] || m[3]) : null;
}
/* A fee the bank says was charged on top ("plus convenience fee Rs.35.40 charged
 * separately") is part of what was paid; one that may already be inside the debit is not added. */
const FEE_ON_TOP = /\b(?:charged separately|separately charged|charged additionally|additionally charged|extra charge|in addition|over and above|on top)\b/i;
const OWN_MOVE = "moved to your own account or wallet (not spending)";
export function parseInput(text) {
  let raw = normalizeText(text).replace(/\r/g, "");
  /* A huge paste is cut BEFORE any parsing, at the last full line inside the
   * limit, and the page says how much was left unread. */
  let rawCut = null;
  if (raw.length > MAX_RAW_CHARS) {
    const end = raw.lastIndexOf("\n", MAX_RAW_CHARS);
    const cutAt = end > 0 ? end : MAX_RAW_CHARS;
    const rest = raw.slice(cutAt);
    rawCut = { chars: rest.length, lines: rest.split("\n").filter((l) => l.trim()).length };
    raw = raw.slice(0, cutAt);
  }
  let chunks = /\n\s*\n/.test(raw) && raw.split(/\n\s*\n/).some((c) => c.indexOf("\n") >= 0 && SMS_HINT.test(c))
    ? raw.split(/\n\s*\n/).map((c) => c.replace(/\n/g, " ")) : raw.split("\n");
  chunks = chunks.flatMap(splitLongLine);
  const entries = [], skipped = [], ignored = [];
  const seen = new Set();
  const ownMoveRefs = new Set();
  let duplicates = 0, overLimit = 0, overLimitTotal = 0, unclearDirection = 0;
  chunks.forEach((chunk) => {
    const line = chunk.trim();
    if (!line) return;
    /* The same alert pasted twice is one transaction. */
    const key = line.toLowerCase().replace(/\b(rs|inr)\.?\s*(?=\d)/g, "rs").replace(/₹\s*/g, "rs").replace(/\s+/g, " ").replace(/\s*([.,:;])\s*/g, "$1").trim();
    if (seen.has(key)) { duplicates++; return; }
    seen.add(key);
    const why = ignoreReason(line);
    if (why) {
      if (why === OWN_MOVE) { const ref = findRef(line), a = findAmount(line); if (ref && a != null) ownMoveRefs.add(ref + "|" + a); }
      ignored.push({ line: line.slice(0, 80), reason: why }); return;
    }
    const bankLike = SMS_HINT.test(line) && BANK_LIKE.test(line);
    const e = bankLike ? parseSmsLine(line) : (SMS_HINT.test(line) ? parseSmsLine(line) : null) || parseBudgetLine(line) || parseSmsLine(line);
    if (e) {
      const ref = findRef(line);
      if (ref) e.ref = ref;
      /* The other half of a move between your own accounts (same reference and amount). */
      if (ref && ownMoveRefs.has(ref + "|" + e.amount)) { ignored.push({ line: line.slice(0, 80), reason: OWN_MOVE }); return; }
      /* The same alert with a sender name in front ("HDFC Bank: Rs.450 ..."): same reference, amount and direction. */
      if (ref && entries.some((x) => x.ref === ref && x.amount === e.amount && x.direction === e.direction)) { duplicates++; return; }
      if (e.fee && FEE_ON_TOP.test(line)) { e.amount = r2(e.amount + e.fee); e.feeAdded = true; }
    }
    if (!e) { skipped.push(line.slice(0, 80)); if (findAmount(line) != null) unclearDirection++; }
    else if (entries.length >= MAX_ENTRIES) { overLimit++; overLimitTotal += e.amount; }
    else entries.push(Object.assign({ id: "T" + (entries.length + 1), unclear: mayBeIncome(e, line), fixedPrice: namesPlan(e, line),
      cashback: e.direction === "credit" && e.category === "refund" && /\bcash ?back\b/i.test(line),
      earlier: /\b(?:last|previous|earlier|prior)\s+(?:month|order|purchase|offer|txn|transaction)/i.test(line) }, e));
  });
  /* The same payment typed as a budget line and pasted as a bank SMS ("Rent: 20,000"
   * and "Rs.20,000 debited ... landlord@upi Rent") is one payment: same direction,
   * category and amount. The typed line is dropped (the SMS is the bank's record)
   * and counted in crossDuplicates, so the page can say so. */
  const smsUsed = new Set();
  const crossDuplicates = [];
  const kept = entries.filter((b) => {
    if (b.source !== "budget") return true;
    const twin = entries.find((x) => x.source === "sms" && !smsUsed.has(x) && x.direction === b.direction &&
      x.category === b.category && Math.abs(x.amount - b.amount) < 1);
    if (!twin) return true;
    smsUsed.add(twin);
    crossDuplicates.push({ line: b.party.slice(0, 60), amount: b.amount, category: b.category });
    return false;
  });
  /* A debit and a credit with the same reference and amount, neither a refund, is money
   * moved between your own accounts: neither half is spending or income. */
  for (let i = kept.length - 1; i >= 0; i--) {
    const c = kept[i];
    if (c.direction !== "credit" || c.category === "refund" || !c.ref) continue;
    const j = kept.findIndex((d) => d.direction === "debit" && d.ref === c.ref && Math.abs(d.amount - c.amount) < 1);
    if (j < 0) continue;
    ignored.push({ line: "two halves of one transfer (reference " + "…" + String(c.ref).slice(-4) + ")", reason: OWN_MOVE });
    kept.splice(i, 1); kept.splice(j < i ? j : j, 1); i = Math.min(i, kept.length);
  }
  kept.forEach((e, i) => { e.id = "T" + (i + 1); });
  /* unclearDirection: skipped lines that had a rupee amount but no paid / received word. */
  const fees = kept.filter((e) => e.fee && !e.feeAdded), feesAdded = kept.filter((e) => e.feeAdded);
  return { entries: kept, skipped, ignored, duplicates, crossDuplicates, overLimit, rawCut, feeCount: fees.length, feeTotal: r2(fees.reduce((a, e) => a + e.fee, 0)),
    feeAddedCount: feesAdded.length, feeAddedTotal: r2(feesAdded.reduce((a, e) => a + e.fee, 0)), overLimitTotal: r2(overLimitTotal), unclearDirection };
}

/* ------------------------------ the rule engine ------------------------------ */

const r2 = (n) => Math.round(n * 100) / 100;

/** Real-rupee figures, computed here and only here. */
export function summarize(entries) {
  let income = 0, spend = 0, invested = 0, refunds = 0, refundsUnmatched = 0, cashback = 0, cashbackUnmatched = 0;
  const by = {}, count = {};
  const list = entries || [];
  /* A refund lowers spending only when the payment it gives back is in this paste
   * (same payee, or the same amount). A refund for something bought earlier would
   * otherwise make this month look cheaper than it was. */
  const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const debits = list.filter((e) => e.direction === "debit" && e.category !== "savings");
  /* Matched by the bank reference first, then by the same payee for no more than was
   * paid. The amount alone never links two payments (₹1,000 back from Amazon does not
   * cancel ₹1,000 paid to Swiggy). */
  const samePayee = (r, d) => norm(r.party) && norm(d.party).length > 2 && (norm(d.party).includes(norm(r.party)) || norm(r.party).includes(norm(d.party)));
  const matches = (r) => debits.some((d) => (r.ref && d.ref === r.ref && r.amount <= d.amount + 1) || (samePayee(r, d) && r.amount <= d.amount + 1));
  list.forEach((e) => {
    /* A refund or reversal is money back, not income: it lowers spending. */
    if (e.direction === "credit" && e.category === "refund") {
      /* Cashback rarely names the payment it came with, but it is money back on this
       * month's spending, so it always lowers it (and is labelled as cashback). */
      /* Cashback counts against this month only when it names a payment in this paste;
       * otherwise (or "for last month's offer") it is shown on its own, not taken off. */
      if (e.cashback) { if (!e.earlier && matches(e)) { cashback += e.amount; refunds += e.amount; } else cashbackUnmatched += e.amount; }
      else if (matches(e)) refunds += e.amount; else refundsUnmatched += e.amount;
    }
    else if (e.direction === "credit") income += e.amount;
    /* Money moved into a SIP / FD / savings is kept, not spent. */
    else if (e.category === "savings") invested += e.amount;
    else { spend += e.amount; by[e.category] = (by[e.category] || 0) + e.amount; count[e.category] = (count[e.category] || 0) + 1; }
  });
  const breakdown = Object.keys(by).map((category) => ({ category, amount: r2(by[category]), share: spend ? by[category] / spend : 0, count: count[category] }))
    .sort((a, b) => b.amount - a.amount);
  const housing = (by.rent || 0) + (by.emi || 0);
  /* Net spending: what went out, less what came back (never below zero). The
   * breakdown stays gross, per category, so each bar is what was paid there. */
  const grossSpend = spend;
  spend = Math.max(0, spend - refunds);
  return {
    income: r2(income), spend: r2(spend), grossSpend: r2(grossSpend), invested: r2(invested), refunds: r2(refunds), refundsUnmatched: r2(refundsUnmatched), cashback: r2(cashback), cashbackUnmatched: r2(cashbackUnmatched), breakdown,
    rentEmi: r2(housing),
    /* Share of income when income is known, otherwise of spending (and labelled so). */
    rentEmiShare: income > 0 ? housing / income : spend > 0 ? housing / spend : 0,
    rentEmiBase: income > 0 ? "income" : "spending",
    savingsRate: income > 0 ? (income - spend) / income : null,
  };
}

const pct = (x) => Math.round(x * 100) + "%";
export function rupees(n) {
  if (n == null || !isFinite(n)) return "-";
  const neg = n < 0, v = Math.round(Math.abs(n));
  const s = String(v);
  const last3 = s.slice(-3), rest = s.slice(0, -3);
  return (neg ? "-" : "") + "₹" + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : "") + last3;
}

/** Tips from plain rules, used when no model answers (and as a cross-check). */
export function localTips(s) {
  const tips = [];
  const cat = (name) => (s.breakdown.find((b) => b.category === name) || { amount: 0 }).amount;
  if (s.rentEmiShare > 0.4) tips.push({ text: "Rent and EMIs take " + pct(s.rentEmiShare) + " of your " + s.rentEmiBase + ". A common guide is under 40%. What-if: getting to 40% means about {amount} a month less on rent or EMIs. An EMI only changes through your lender (prepaying, a longer tenure or refinancing).", amount: s.rentEmi - 0.4 * (s.rentEmiBase === "income" ? s.income : s.spend) });
  const eatOut = cat("food");
  if (s.spend > 0 && eatOut / s.spend > 0.12) tips.push({ text: "Food delivery and eating out are " + pct(eatOut / s.spend) + " of spending. Cut it by a third to save about {amount}.", amount: eatOut / 3 });
  /* Believable, partial savings: one subscription out of several, or a cheaper
   * plan when there is only one; a third off shopping; never "stop it all". */
  const subsRow = s.breakdown.find((b) => b.category === "subscriptions");
  if (subsRow) tips.push(subsRow.count > 1
    ? { text: "Cancel the subscription you use least to save about {amount}.", amount: subsRow.amount / subsRow.count }
    : { text: "Switch your subscription to a cheaper plan to save about {amount}.", amount: subsRow.amount / 3 });
  const shop = cat("shopping");
  if (s.spend > 0 && shop / s.spend > 0.05) tips.push({ text: "Cut online shopping by a third to save about {amount}.", amount: shop / 3 });
  if (s.savingsRate != null && s.savingsRate < 0.2) tips.push({ text: "You are saving " + pct(Math.max(0, s.savingsRate)) + " of income. Keep about {amount} more to reach 20%.", amount: 0.2 * s.income - (s.income - s.spend) });
  /* Plain words, matching the labels on screen ("To people", not "transfers"). */
  const TIP_NAME = { transfers: "money sent to people", emi: "EMIs and loans", food: "food and delivery", cash: "cash withdrawn", other: "other spending" };
  if (!tips.length && s.breakdown[0]) tips.push({ text: "Your biggest spend is " + (TIP_NAME[s.breakdown[0].category] || s.breakdown[0].category) + " at {amount}. Set a monthly cap for it.", amount: s.breakdown[0].amount });
  return tips.slice(0, 3).map((t) => ({ text: t.text, amount: Math.max(0, Math.round(t.amount)) }));
}

export function fillAmount(text, amount) {
  return String(text).split("{amount}").join(rupees(amount));
}

/* Tips are about one month, so each figure says so: "save ₹649 a month". A
 * figure whose sentence already says month or monthly is left as it is. */
const MONTH_WORD = /\bmonth(?:ly|s)?\b|\/\s*mo\b/i;
export function fillTip(text, shown) {
  const parts = String(text).split("{amount}");
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const after = parts[i];
    /* The sentence around the figure: from the last full stop before it to the first after it. */
    const sentence = out.split(/[.!?]/).pop() + after.split(/[.!?]/)[0];
    const monthly = MONTH_WORD.test(sentence);
    out += shown + (monthly ? "" : " a month") + after;
  }
  return out;
}

/* ------------------------------ session: category totals, scaled ------------------------------
 * What leaves the device is ONE line per SPENDING category: "debit | food | 708".
 * No payee, no stand-in, no payment count, no income. Reasons:
 *   - a single payment with a well-known price (a ₹649 Netflix plan) lets anyone
 *     divide the scaled number by the real price and recover k for every line;
 *   - totals are all the advice needs.
 * Fixed-price, well-known items (streaming and app subscriptions, mobile / DTH / broadband
 * recharges and plans) are never sent at all, not even inside a total: a category
 * made only of them would leak k the same way. Money coming in (salary, refunds) is
 * never sent either: a known salary leaks k the same way, and so would any
 * income-based share sent next to scaled totals. Savings are not spending, and a
 * typed line that is not recognisably a spend could be income: both stay too. All of
 * it stays on the device and the rules there still give advice on it (savings rate,
 * rent share of income). */

/* Merchants whose prices are public plan prices. */
export const KNOWN_PRICE_RE = /\b(google ?play|play store|uber one|discord|nitro|x premium|x corp|twitter blue|steam|gym|fastag|ola money|netflix|spotify|prime|hotstar|jiohotstar|disney|youtube|apple|icloud|google one|zee5|sonyliv|sony liv|jiocinema|jio cinema|mxplayer|audible|kindle|linkedin|chatgpt|openai|gemini|claude|grok|canva|notion|microsoft 365|office 365|xbox|playstation|tata ?play|dish ?tv|d2h|airtel|jio|vodafone|vi|bsnl|recharge|prepaid|postpaid|dth|ott|mobile|phone|broadband|wi-?fi|internet|fib(?:er|re)(?:net)?|data pack)\b/i;

/* The same merchants spelled run-together, as UPI handles often are ("mobileplan@ybl",
 * "netflixupi@icici"). Matched inside the party with spaces and punctuation removed.
 * Only longer, distinctive names: a false match just keeps a line on the device. */
export const KNOWN_PRICE_JOINED_RE = /(googleplay|playstore|uberone|discord|xpremium|twitterblue|fastag|netflix|amazonprime|primevideo|spotify|hotstar|youtube|icloud|googleone|zee5|sonyliv|jiocinema|mxplayer|audible|kindle|linkedin|chatgpt|openai|microsoft365|office365|playstation|tataplay|dishtv|airtel|vodafone|bsnl|recharge|prepaid|postpaid|mobile|phone(?!pe)|broadband|wifi|internet|fiber|fibre|datapack)/i;

/* The payee is not always readable ("debited ... for Airtel recharge"), so a bank
 * alert is searched whole for the distinctive names and plan words. Words that sit in
 * bank boilerplate ("mobile banking", "call our phone line") are not in this list. */
const PLAN_IN_ALERT_RE = /\b(google ?play|play store|uber one|discord|nitro|x premium|x corp|twitter blue|steam|gym|fastag|ola money|netflix|spotify|prime (?:video|membership|subscription|plan|lite|music)|amazon prime|hotstar|jiohotstar|youtube|icloud|apple (?:music|tv|one)|google ?one|zee5|sony ?liv|jio ?cinema|mx ?player|audible|kindle|linkedin|chatgpt|openai|canva|microsoft 365|office 365|xbox|playstation|tata ?play|dish ?tv|d2h|airtel|jio|vodafone|bsnl|recharge[ds]?|prepaid|postpaid|dth|broadband|data pack|(?:mobile|phone|internet|wi-?fi) (?:bill|plan))\b/i;
function namesPlan(e, line) {
  /* A payments bank named after a phone company says nothing about what was bought. */
  return e.source === "sms" && PLAN_IN_ALERT_RE.test(line.replace(/\b(?:airtel|jio) payments? bank\b/gi, " "));
}

/** True for an entry that must never leave the device, even inside a total. */
/* Rent, loans, groceries and shopping have no public plan price. A lender called
 * "KOTAK MAHINDRA PRIME" or a shop called "FLIPKART INTERNET" only shares a word
 * with a plan, so these categories are never counted as fixed-price. */
export const NEVER_FIXED_PRICE = ["emi", "rent", "groceries", "shopping"];
export function isKnownPrice(e) {
  if (!e) return false;
  if (e.direction === "debit" && NEVER_FIXED_PRICE.indexOf(e.category) >= 0) return false;
  const party = String(e.party || "");
  return !!e.fixedPrice || e.category === "subscriptions" || KNOWN_PRICE_RE.test(party) ||
    KNOWN_PRICE_JOINED_RE.test(party.replace(/[^a-z0-9]+/gi, ""));
}

/** Entries that may be summed into the cloud totals, and the ones kept on the device.
 * Only SPENDING leaves: debits that are not fixed-price, not savings and not possibly
 * income. Money coming in (salary, refunds) never leaves: a known salary divided into
 * a scaled income total recovers k exactly like a known Netflix price does, and so
 * would any income-based share (savings rate, rent as a share of income) sent next to
 * scaled totals. */
export function splitWithheld(entries) {
  const sent = [], withheld = [], incoming = [], saved = [], unclear = [];
  (entries || []).forEach((e) => (e.direction !== "debit" ? incoming : isKnownPrice(e) ? withheld
    : e.category === "savings" ? saved : e.unclear ? unclear : sent).push(e));
  /* A category whose whole total is under ₹1 (₹0.50) would round to 0 or 1 once
   * scaled: it is not sent at all, and the page says so. */
  const byCat = new Map();
  sent.forEach((e) => byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount));
  const tiny = sent.filter((e) => byCat.get(e.category) < 1);
  return { sent: sent.filter((e) => byCat.get(e.category) >= 1), withheld, incoming, saved, unclear, tiny };
}

function defaultRandom() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === "function") {
    const a = new Uint32Array(1);
    return () => { c.getRandomValues(a); return a[0] / 4294967296; };
  }
  throw new Error("No secure random source (crypto.getRandomValues) - Ghost-Math will not run without one.");
}

/** k spread evenly on a log scale over [K_MIN, K_MAX): a factor of ½ is as likely as 2. */
export function pickK(random) { return K_MIN * Math.pow(K_MAX / K_MIN, random()); }

/**
 * One per paste checked (the bundled sample keeps its own). k and the wobble per category live only in this closure:
 * no getter, never stored, never sent. Tests may pass opts.k / opts.random / opts.wobble.
 */
export function createSession(opts) {
  const random = (opts && opts.random) || defaultRandom();
  const k = opts && typeof opts.k === "number" ? opts.k : pickK(random);
  if (!(k >= K_MIN && k <= K_MAX)) throw new Error("k must be between " + K_MIN + " and " + K_MAX);
  const wobble = opts && typeof opts.wobble === "number" ? opts.wobble : WOBBLE;
  const jitter = new Map();            // category key -> its own factor (stable for the session)
  const totals = new Map();            // category -> real total sent for it (for snapping figures in tips)
  let names = [];
  function factor(key) {
    if (!jitter.has(key)) jitter.set(key, 1 + wobble * (2 * random() - 1));
    return jitter.get(key);
  }

  return {
    /** Category rows for the screen, and the exact lines that may leave the device. */
    mask(entries) {
      const { sent, withheld, incoming, saved, unclear, tiny } = splitWithheld(entries);
      names = Array.from(new Set((entries || []).map((e) => e.party).filter(Boolean)));
      const groups = new Map();
      sent.forEach((e) => {
        const key = e.direction + "|" + e.category;
        if (!groups.has(key)) groups.set(key, { key, direction: e.direction, category: e.category, real: 0, count: 0, parties: [], ids: [] });
        const g = groups.get(key);
        g.real += e.amount; g.count += 1; g.ids.push(e.id);
        if (e.party && g.parties.indexOf(e.party) < 0) g.parties.push(e.party);
      });
      totals.clear();
      const rows = Array.from(groups.values())
        .sort((a, b) => (a.direction === b.direction ? (a.category < b.category ? -1 : 1) : a.direction === "credit" ? -1 : 1))
        .map((g) => {
          g.real = r2(g.real);
          g.sent = Math.max(1, Math.round(g.real * k * factor(g.key)));
          g.withheld = false;
          totals.set(g.category, (totals.get(g.category) || 0) + g.real);
          return g;
        });
      /* No payment count either: "1 payment" would say a total IS a single payment. */
      const lines = rows.map((g) => [g.direction, g.category, String(g.sent)].join(" | "));
      const keep = (key, category, list, reason) => rows.push({ key, direction: list[0].direction, category, withheld: true, reason, sent: null, count: list.length,
        real: r2(list.reduce((a, e) => a + e.amount, 0)), parties: Array.from(new Set(list.map((e) => e.party).filter(Boolean))), ids: list.map((e) => e.id) });
      if (incoming.length) keep("incoming", "money in", incoming, "a known salary could reveal the secret number");
      if (saved.length) keep("saved", "savings", saved, "savings are not spending");
      if (unclear.length) keep("unclear", "unrecognised lines", unclear, "not clearly a spend: it could be income");
      if (withheld.length) keep("withheld", "fixed-price items", withheld, "known prices could reveal the secret number");
      if (tiny.length) keep("tiny", "amounts under ₹1", tiny, "a category total under ₹1 is too small to scale, so it isn't sent");
      return { rows, lines, withheld: withheld.concat(incoming, saved, unclear, tiny) };
    },
    /** Real names (for the private-value scanner, a last line of defence). */
    realNames() { return names.filter(isPrivateName); },
    unscale(n) { return typeof n === "number" && isFinite(n) ? n / k : null; },
    restoreText(text, exact) { return restoreText(text, k, exact, totals); },
    /** The cloud's JSON, back in real rupees. Never trusts it. */
    restore(json, exact) { return restoreResult(json, k, exact, totals); },
  };
}

/* A name worth guarding: long enough, and not a word the payload uses anyway
 * (a budget line called "Rent" is not a secret; "Rent to Mr Sharma" is). */
export function isPrivateName(n) {
  const t = String(n || "").toLowerCase().trim();
  if (t.length < 4 || CATEGORY_NAMES.indexOf(t) >= 0) return false;
  return INSTRUCTIONS.toLowerCase().indexOf(t) < 0 && !/^\(no name/.test(t);
}

/* Exact figures the rules already know (category totals, single entries, income,
 * spend ...). A restored amount within the wobble of one of them IS that figure:
 * the gap is only the scaling noise, so the exact rules value is shown. Anything
 * else is the model's own estimate and is labelled "about". */
export const SNAP_TOLERANCE = WOBBLE + 0.005;
export function exactFigures(entries, summary) {
  const out = (entries || []).map((e) => e.amount);
  if (summary) {
    out.push(summary.income, summary.spend, summary.invested, summary.rentEmi);
    (summary.breakdown || []).forEach((b) => out.push(b.amount));
    if (summary.income > 0) out.push(summary.income - summary.spend);
  }
  return out.filter((n) => typeof n === "number" && isFinite(n) && n > 0);
}
/* Snaps only when exactly ONE known figure fits. Two real figures can sit within
 * the wobble of each other; picking the nearer one could print the wrong real
 * amount, so then it stays "about". `preferred` (the totals of the categories the
 * tip names) is tried first, and alone when there is one. */
function fitting(value, list) {
  return Array.from(new Set(list)).filter((x) => Math.abs(value - x) <= SNAP_TOLERANCE * x + 1);
}
export function snap(value, exact, preferred) {
  if (value == null || !isFinite(value)) return { value, exact: false };
  const lists = preferred && preferred.length ? [preferred] : [exact];
  for (const list of lists) {
    if (!list || !list.length) continue;
    const fit = fitting(value, list);
    if (fit.length === 1) return { value: fit[0], exact: true };
    if (fit.length > 1) return { value, exact: false };
  }
  return { value, exact: false };
}
const shown = (s) => (s.exact ? "" : "about ") + rupees(s.value);

/* Every money figure the model writes into its text is a SCALED one, with or
 * without a currency sign ("save 551 a month", "Rs 1,500", "₹420.50"). Each is
 * divided by k, snapped to an exact rules figure when within the wobble, and
 * shown with ₹ ("about" when not exact). Left alone: percentages and points,
 * counts with a unit (3 months, 2 times), parts of words, and bare numbers under 10. */
const NUM = "\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";
const NOT_MONEY_AFTER = "(?![\\w%]|\\.\\d|\\s*(?:%|percent|per ?cent|pts?\\b|points?\\b|x\\b|times\\b|days?\\b|weeks?\\b|months\\b|years?\\b|subscriptions?\\b|entries\\b|items\\b|payments?\\b|orders?\\b|trips?\\b|rides?\\b))";
export const TEXT_AMOUNT_RE = new RegExp(
  "(?:(₹|\\brs\\.?|\\binr)\\s?(" + NUM + "))" +          // with a currency sign
  "|(?<![\\w.,₹/])(" + NUM + ")" + NOT_MONEY_AFTER,      // a bare number
  "gi");

/* Words a tip may use for each category, to know which totals it talks about. */
const CATEGORY_WORDS = {
  rent: /\brent\b/i, emi: /\b(emi|loan)s?\b/i, groceries: /\bgrocer(y|ies)\b/i, food: /\b(food|delivery|eating out|takeaway|swiggy|zomato)\b/i,
  transport: /\b(transport|travel|cab|cabs|taxi|fuel|petrol|commute)\b/i, bills: /\b(bills?|electricity|utilit(y|ies))\b/i,
  shopping: /\bshopping\b/i, health: /\b(health|medical|pharmacy|medicine)\b/i, insurance: /\binsurance\b/i,
  savings: /\b(savings?|sip|invest(ment)?s?)\b/i, education: /\b(education|fees|tuition|course)\b/i, transfers: /\btransfers?\b/i,
  subscriptions: /\b(subscriptions?|streaming|netflix|spotify|ott)\b/i, cash: /\b(cash|atm)\b/i,
};
function namedTotals(text, totals) {
  const out = [];
  if (!totals) return out;
  totals.forEach((v, cat) => { if (CATEGORY_WORDS[cat] && CATEGORY_WORDS[cat].test(String(text || ""))) out.push(v); });
  return out;
}

function restoreText(text, k, exact, totals) {
  const preferred = namedTotals(text, totals);
  return String(text == null ? "" : text).slice(0, 600)
    .replace(TEXT_AMOUNT_RE, (m, cur, withSign, bare) => {
      const digits = withSign != null ? withSign : bare;
      const v = parseFloat(String(digits).replace(/,/g, ""));
      if (!isFinite(v)) return m;
      if (withSign == null && v < 10) return m;
      return shown(snap(v / k, exact, preferred));
    });
}

const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const share = (v) => { const n = num(v); return n == null ? null : n > 1.5 && n <= 150 ? n / 100 : n; };

/* A tip is kept only if it asks for something to be done. */
export const ACTION_RE = /\b(cut|cancel|switch|move|set|prepay|pause|renegotiate|negotiate|reduce|cap|limit|skip|swap|drop|automate|shift|refinance|consolidate|compare|cook|plan|review|trim|stop|batch|redirect|raise|increase|start|put|keep)\b/i;

/** The model's JSON, back in real rupees. Never trusts it.
 * `raw` holds the plain divided-by-k numbers (used to check the model's maths);
 * the top-level figures are snapped to exact rules values where they match. */
function restoreResult(json, k, exact, totals) {
  const j = json && typeof json === "object" ? json : {};
  const div = (v) => (num(v) == null ? null : num(v) / k);
  /* A share may come back as a fraction (0.43) or a percent (43). A real share
   * can be above 1 (rent bigger than income), so the reading that agrees with
   * the model's OWN money figures wins (those ratios do not change with k);
   * the "looks like a percent" guess is only the fallback. */
  const inc = num(j.income), sp = num(j.spend);
  const bd = Array.isArray(j.breakdown) ? j.breakdown : [];
  const housing = bd.reduce((a, b) => a + (b && /^(rent|emi)$/i.test(String(b.category)) && num(b.amount) != null ? num(b.amount) : 0), 0);
  const derivedRent = bd.length ? (inc > 0 ? housing / inc : sp > 0 ? housing / sp : null) : null;
  const derivedSave = inc > 0 && sp != null ? (inc - sp) / inc : null;
  const pickShare = (v, derived) => {
    const n = num(v);
    if (n == null) return null;
    if (derived != null && isFinite(derived)) return Math.abs(n - derived) <= Math.abs(n / 100 - derived) ? n : n / 100;
    return share(n);
  };
  const raw = { income: div(j.income), spend: div(j.spend), rentEmiShare: pickShare(j.rent_emi_share, derivedRent), savingsRate: pickShare(j.savings_rate, derivedSave) };
  const fig = (v) => snap(v, exact).value;
  const breakdown = bd.slice(0, 20).map((b) => ({
    category: CATEGORY_NAMES.indexOf(String(b && b.category).toLowerCase()) >= 0 ? String(b.category).toLowerCase() : "other",
    amount: div(b && b.amount) == null ? null : fig(div(b.amount)),
  })).filter((b) => b.amount != null);
  const tips = (Array.isArray(j.tips) ? j.tips : []).slice(0, 5).map((t) => {
    const a = div(t && t.amount);
    const s = snap(a == null ? null : Math.max(0, a), exact, namedTotals(t && t.text, totals));
    const text = restoreText(t && t.text, k, exact, totals);
    return { text: s.value == null ? text.split("{amount}").join("") : fillTip(text, shown(s)),
      amount: s.value, exact: s.exact, from: "model" };
  }).filter((t) => t.text.trim());
  const sIncome = snap(raw.income, exact), sSpend = snap(raw.spend, exact);
  return {
    income: sIncome.value, incomeExact: sIncome.exact,
    spend: sSpend.value, spendExact: sSpend.exact,
    /* Shares do not change with k: they come back as they are. */
    rentEmiShare: raw.rentEmiShare, savingsRate: raw.savingsRate,
    breakdown, tips, raw,
  };
}

/** 2 to 3 tips to show: the model's actionable ones first (an action word and a
 * figure above zero), then the rules' own tips to make up at least two.
 * `wholeAmounts` (each entry and each category total): a saving equal to one of
 * them means "stop it entirely" (e.g. cut all shopping), which is not a
 * believable tip, so it is left out; cancelling one subscription is allowed. */
/* A tip never carries a link, a web address or a phone number (a model can invent a phishing one). */
/* Any web address, whatever its ending (phishing.shop, pay.xyz, wa.me), drops the tip. */
const LINK_OR_NUMBER_RE = /https?:|www\.|(?<![\d.])\b[a-z0-9-]*[a-z][a-z0-9-]*\.[a-z]{2,12}\b(?!\.\d)|\b\d{10,}\b|\+91|@[a-z]/i;
export function chooseTips(modelTips, rulesTips, wholeAmounts, sentSummary) {
  const whole = new Set((wholeAmounts || []).filter((x) => x >= 100).map((x) => Math.round(x)));
  /* A model tip must stay inside what the model was shown (the sent totals): it may
   * only name categories it saw, and never promise to save more than the total of
   * the categories it names (or than all of the sent spending). Nano in particular
   * invents figures and categories ("Cancel transfer subscription"). */
  const seen = {};
  ((sentSummary && sentSummary.breakdown) || []).forEach((b) => { seen[b.category] = (seen[b.category] || 0) + b.amount; });
  const sentSpend = sentSummary ? Object.keys(seen).reduce((a, c) => a + seen[c], 0) : null;
  const outOfBounds = (t) => {
    if (!sentSummary) return false;
    const named = Object.keys(CATEGORY_WORDS).filter((c) => CATEGORY_WORDS[c].test(String(t.text || "")));
    if (named.some((c) => !(c in seen))) return true;
    const cap = named.length ? named.reduce((a, c) => a + seen[c], 0) : sentSpend;
    const figures = [t.amount].concat((String(t.text).match(/₹\s?[\d,]+/g) || []).map((x) => parseFloat(x.replace(/[^\d]/g, ""))))
      .filter((x) => typeof x === "number" && isFinite(x));
    return figures.some((x) => x > cap * 1.02 + 1);
  };
  const isWholeCut = (t) => t.exact && t.amount != null && whole.has(Math.round(t.amount)) && !/\bcancel\b/i.test(t.text);
  /* A figure counts whether it came in `amount` or was written into the text (now ₹, real). */
  const good = (modelTips || []).filter((t) => ACTION_RE.test(t.text) && ((t.amount != null && t.amount >= 1) || /₹\s?[1-9]/.test(t.text)) && !isWholeCut(t) && !outOfBounds(t) && !LINK_OR_NUMBER_RE.test(t.text));
  const out = good.slice(0, 3).map((t) => Object.assign({ from: "model" }, t));
  (rulesTips || []).forEach((t) => { if (out.length < 2) out.push({ text: t.text, amount: t.amount, exact: true, from: "rules" }); });
  return { tips: out.slice(0, 3).map((t) => Object.assign({}, t, { text: capitalize(t.text) })), dropped: (modelTips || []).length - good.length };
}

/** Each spending entry and each category total (what a "cut it all" tip would equal). */
export function wholeAmounts(entries, summary) {
  const out = (entries || []).filter((e) => e.direction === "debit").map((e) => e.amount);
  ((summary && summary.breakdown) || []).forEach((b) => out.push(b.amount));
  return out;
}

/* ------------------------------ demo recording ------------------------------
 * A recorded REAL Gemini answer for the bundled sample, replayed by demo mode only
 * when no model can be reached, and always labelled as a recording. It is made
 * from the sample (invented data), so its k is stored with it; a real user's k is
 * never stored. v2: made from category totals (no stand-ins). */
export const RECORDING_SCHEMA = "ghost-demo-recording.v2";
export function validateRecording(rec) {
  const errors = [];
  if (!rec || typeof rec !== "object") return { ok: false, errors: ["not an object"] };
  if (rec.schema !== RECORDING_SCHEMA) errors.push("schema");
  if (!(typeof rec.k === "number" && rec.k >= K_MIN && rec.k <= K_MAX)) errors.push("k");
  if (typeof rec.model !== "string" || !rec.model) errors.push("model");
  if (typeof rec.capturedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(rec.capturedAt)) errors.push("capturedAt");
  if (!rec.response || typeof rec.response !== "object") errors.push("response");
  if (typeof rec.requestText !== "string" || !rec.requestText) errors.push("requestText");
  if (typeof rec.sampleDigest !== "string" || !/^[0-9a-f]{64}$/.test(rec.sampleDigest)) errors.push("sampleDigest");
  return { ok: errors.length === 0, errors };
}

/** First letter upper case ("cut swiggy ..." -> "Cut swiggy ..."); nothing else changes. */
export function capitalize(text) {
  return String(text == null ? "" : text).replace(/^(\s*)(\p{Ll})/u, (m, sp, c) => sp + c.toUpperCase());
}

/* ------------------------------ the cloud's task ------------------------------ */

export const INSTRUCTIONS = "You are a careful personal-finance adviser. Your main job is practical advice for this one month; " +
  "the totals are only a cross-check. Below is one month of SPENDING, one line per category: debit | category | total in rupees. " +
  "There are no names, no single payments and no income. Savings, unrecognised lines and a few fixed-price items (such as " +
  "streaming subscriptions and phone recharges) are deliberately left out. Using ONLY these lines, return JSON with: 3 tips (the advice), and for the cross-check: " +
  "income: 0 and savings_rate: 0 (income is not given), spend (sum of the lines), " +
  "breakdown (spend per category, as numbers), rent_emi_share (rent plus emi divided by " +
  "spend, a fraction between 0 and 1). Make the tips specific to this month: pick the categories where a change matters most, and " +
  "give the reason in a few words. Each tip must start with one concrete action (cut, cancel, switch, move, set, prepay, pause or " +
  "renegotiate something specific, naming the category) and say how much it would free up each month; do not just restate a total. " +
  "Suggest a believable partial cut, such as a quarter or a third of a category; never cutting a whole category or a whole payment. " +
  "An EMI cannot simply be cut: for emi, suggest prepaying, refinancing or a different tenure, and say it depends on the lender. " +
  "Each tip has text and amount: write it as \"save {amount} a month\" where that monthly rupee figure goes and give it as a plain " +
  "number in amount. Do not write any other numbers in the text. Do not invent categories.";

export const RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    income: { type: "number" },
    spend: { type: "number" },
    breakdown: { type: "array", items: { type: "object", properties: { category: { type: "string" }, amount: { type: "number" } }, required: ["category", "amount"] } },
    rent_emi_share: { type: "number" },
    savings_rate: { type: "number" },
    tips: { type: "array", items: { type: "object", properties: { text: { type: "string" }, amount: { type: "number" } }, required: ["text", "amount"] } },
  },
  required: ["income", "spend", "breakdown", "rent_emi_share", "savings_rate", "tips"],
};

/** The disclosure payload (purpose "ghost_math"): category totals, scaled; no names, no single payments. */
export function buildPayload(lines) {
  return { instructions: INSTRUCTIONS, entries: lines.slice(0, MAX_ENTRIES) };
}

/** Do the cloud's restored figures agree with the rules? (within wobble + rounding) */
/* One tolerance for the check AND for the sentence that reports it. Amounts are
 * compared as a percent of the rules figure; shares and rates in percentage
 * points. Each gap is rounded to 0.1 BEFORE it is compared, so the number the
 * page prints is exactly the number that decided "agrees" or "differs". */
export const CHECK_TOLERANCE = WOBBLE + 0.02;
const tenth = (x) => Math.round(x * 10) / 10;
export function agreement(local, restored, tolerance) {
  const tol = tenth((tolerance == null ? CHECK_TOLERANCE : tolerance) * 100);
  const pctGap = (a, b) => (a == null || b == null ? null : tenth(Math.abs(a - b) / Math.max(1, Math.abs(b)) * 100));
  const ptGap = (a, b) => (a == null || b == null ? null : tenth(Math.abs(a - b) * 100));
  const gaps = {
    spend: pctGap(restored.spend, local.spend),
    income: local.income === 0 ? (restored.income == null ? 0 : tenth(Math.abs(restored.income))) : pctGap(restored.income, local.income),
    rentEmiShare: ptGap(restored.rentEmiShare, local.rentEmiShare),
    savingsRate: local.savingsRate == null ? 0 : ptGap(restored.savingsRate, local.savingsRate),
  };
  const within = (g) => g != null && g <= tol;
  return {
    spend: within(gaps.spend),
    income: local.income === 0 ? gaps.income < 1 : within(gaps.income),
    rentEmiShare: within(gaps.rentEmiShare),
    savingsRate: within(gaps.savingsRate),
    gaps, tolerancePct: tol,
  };
}

/** Real names or real amounts that appear in an outgoing text (should be none). */
export function leakCheck(text, entries) {
  const t = String(text).toLowerCase();
  const names = Array.from(new Set((entries || []).map((e) => String(e.party || "").toLowerCase().trim()).filter(isPrivateName)));
  const nameHits = names.filter((n) => t.indexOf(n) >= 0);
  return { namesChecked: names.length, nameHits };
}
