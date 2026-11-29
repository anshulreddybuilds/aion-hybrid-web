/* AION Ghost-Math - bugs found on a real PC on 29 Nov 2026, each reproduced here. Apache-2.0.
 * Created by Anshul Reddy (idea and project owner) for #BuildHybridAI 2026.
 *
 * Run: node tests/ghost_nov29.test.mjs   (no browser, no network)
 * The bug cases fail on the code before the fix (combined-gjbp6j, 8583e37); the
 * others guard that what already worked still works.
 */
import * as G from "../src/ghostMath.js";

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed += 1; console.log("PASS " + name); }
  else { failed += 1; console.log("FAIL " + name + (detail === undefined ? "" : " :: " + JSON.stringify(detail).slice(0, 400))); }
}
const one = (t) => G.parseInput(t).entries[0] || null;
const sent = (t) => G.splitWithheld(G.parseInput(t).entries).sent.length;
const why = (t) => (G.parseInput(t).ignored[0] || {}).reason || null;

/* Bug 1: "FLIPKART INTERNET" (the shop's legal name) landed in Bills and Fixed-price. */
{
  const e = one("Spent Rs 14,999 on your HDFC Credit Card ending 1234 at FLIPKART INTERNET on 10/11/26. Avl Lmt Rs 50,000");
  ok("bug 1: FLIPKART INTERNET is shopping, not a bill", e && e.category === "shopping", e);
  ok("bug 1: and it is not kept as a fixed-price item", e && !G.isKnownPrice(e));
  ok("bug 1: an electricity bill paid through Amazon Pay is still a bill", one("Rs 1,180 paid for electricity bill using Amazon Pay from A/c XX1234").category === "bills");
  ok("bug 1: a real internet bill (JioFiber broadband) is a bill and stays on the device",
    one("Rs 999 debited from A/c XX1234 for JioFiber broadband. Ref 112233445566").category === "bills" && sent("Rs 999 debited from A/c XX1234 for JioFiber broadband. Ref 112233445566") === 0);
  ok("bug 1: Croma and Myntra are shopping", one("Spent Rs 25,000 on card ending 1234 at CROMA").category === "shopping" && one("Spent Rs 2,000 on card ending 1234 at MYNTRA").category === "shopping");
}

/* Bug 2: "KOTAK MAHINDRA PRIME CAR LOAN EMI" was EMI in step 02 but Fixed-price in step 03 (bare "prime"). */
{
  const lines = ["Rs.8,250.75 debited from A/c XX1234 on 05-11-26. Info: KOTAK MAHINDRA PRIME CAR LOAN EMI",
    "Your A/c XX1234 debited INR 8,250.75 on 05-11-26 towards KOTAK MAHINDRA PRIME CAR LOAN EMI. Avl Bal INR 20,000"];
  lines.forEach((t, i) => { const e = one(t); ok("bug 2 (" + (i + 1) + "): a car loan EMI stays EMI and is sent as part of the EMI total", e.category === "emi" && !G.isKnownPrice(e) && sent(t) === 1, e); });
  ok("bug 2: rent, EMI, groceries and shopping are never fixed-price, whatever words they share with a plan",
    ["emi", "rent", "groceries", "shopping"].every((c) => !G.isKnownPrice({ direction: "debit", category: c, party: "Jio Prime Phone Internet" })));
  ok("bug 2: Amazon Prime and Prime Video are still subscriptions kept on the device",
    ["Spent Rs 2,999 at AMAZON PRIME VIDEO on card 1234", "Rs 1,499 debited from A/c XX1234 for Prime membership. Ref 123456789",
      "Rs 1,499 debited from A/c XX1234 to VPA amazonprime@apl. Ref 123456789"].every((t) => one(t).category === "subscriptions" && sent(t) === 0));
  ok("bug 2: PhonePe is a payment app, not a phone plan", !G.isKnownPrice(one("Spent Rs 999 on card ending 1234 at PHONEPE MERCHANT")));
  ok("bug 2: a phone plan typed as a budget line is still kept on the device", sent("Phone bill: 449") === 0 && sent("Mobile plan: 399") === 0);
}

/* Bug 3: "OPENAI CHATGPT" showed as "To people". */
{
  const cases = ["Spent Rs 1,680 on your ICICI Credit Card ending 9999 at OPENAI CHATGPT on 12/11/26.",
    "Rs.1,680.00 debited from A/c XX1234 to OPENAI CHATGPT on 12-11-26",
    "Spent INR 1,680.50 (USD 20.00) on card XX1234 at ANTHROPIC CLAUDE.AI",
    "Rs 130 debited from A/c XX1234 for Google One"];
  cases.forEach((t, i) => { const e = one(t); ok("bug 3 (" + (i + 1) + "): an AI app is a subscription, not a person, and stays on the device",
    e.category === "subscriptions" && e.partyKind === "merchant" && sent(t) === 0, e); });
  ok("bug 3: a card spend at a two-word shop is not a person", one("Spent Rs 900 on card ending 1234 at RAJU TAILORS").partyKind === "merchant");
  ok("bug 3: a UPI transfer to a person is still a person", one("INR 5,000 debited from a/c XX1234 to VPA mom@okicici").category === "transfers");
}

/* Bug 6: a loan promo said "no amount we could read". */
{
  ok("bug 6: a pre-approved loan promo is skipped as a promo", why("Pre-approved personal loan of Rs.5,00,000 is waiting for you! Apply now at bit.ly/xyz") === "promo / offer skipped");
  ok("bug 6: 'Get up to Rs 2 lakh credited' spam is a promo, not income", why("Get up to Rs 2 lakh credited to your account in 10 minutes! Apply now") === "promo / offer skipped");
  ok("bug 6: a real alert with a link at the end still counts",
    one("Rs.24,000.00 debited from A/c XX4821 to VPA rameshkumar@okaxis (UPI Ref 331245678901). Rent Nov. Not you? Click http://bank.in/report").amount === 24000);
  const p = G.parseInput("Your EMI amount Rs 8,250 for loan XX55 noted");
  ok("bug 6: an amount with no paid/received word is counted as such", p.entries.length === 0 && p.unclearDirection === 1, p);
}

/* New, found by the stress set */
{
  ok("new: bank 'Cr' is credit, not crore", one("A/c XX1234 INR 500.00 Cr on 05-11. Ref 123456789").amount === 500 && one("Rs 2,000 Cr to A/c XX12 by NEFT").amount === 2000);
  ok("new: 'Rs 1.2 cr credited' is still 1.2 crore", one("Rs 1.2 cr credited to your A/c XX1 by NEFT from ACME").amount === 12000000);
  const dr = one("Dr. Mehta credited Rs 2,000 to your A/c XX1234");
  ok("new: 'Dr. Mehta credited' is money in, not a debit", dr && dr.direction === "credit", dr);
  ok("new: an EMI that WILL be debited is a reminder, not a payment",
    why("Rs.8,250.75 will be debited from your A/c XX1234 on 05-12-26 towards EMI. Ensure sufficient balance") === "reminder, not a payment yet");
  ok("new: a card statement's 'total due' is a reminder", why("Your credit card statement: Total due Rs 23,450, Min due Rs 1,200, due on 18-12-26") === "reminder, not a payment yet");
  ok("new: the loan account's EMI receipt is not income", /loan repayment receipt/.test(why("Your loan A/c XX5555 has been credited with Rs 8,250.75 towards EMI. Thank you") || ""));
  ok("new: a loan disbursal is borrowed money, not income", /borrowed/.test(why("Your personal loan of Rs 2,00,000 has been disbursed to your A/c XX1234. Ref 998877665544") || ""));
  ok("new: the sample's EMI alert ('...; HDFC LTD credited. Home loan EMI') still counts as EMI",
    one("ICICI Bank Acct XX4821 debited for Rs 12,450.00 on 05-Nov-26; HDFC LTD credited. Home loan EMI. UPI:331298765432").category === "emi");
  ok("new: 'sent to Ravi via PhonePe' is a transfer to a person", one("Rs 650 sent to Ravi via PhonePe from A/c XX1234").category === "transfers");
}

/* Bug 5: a model tip may not promise more than it was shown, or name a category it never saw. */
{
  const s = G.summarize(G.parseInput("Rent: 20000\nGroceries: 5000\nSwiggy: 3000").entries);
  const tips = [
    { text: "Cut groceries by a quarter to save ₹1,250 a month.", amount: 1250, exact: false },
    { text: "Cut food delivery to save ₹9,000 a month.", amount: 9000, exact: false },
    { text: "Cancel transfer subscription to save ₹500 a month.", amount: 500, exact: false },
    { text: "Reduce spending to save ₹40,000 a month.", amount: 40000, exact: false },
  ];
  const r = G.chooseTips(tips, [{ text: "Rules tip.", amount: 1 }], [], s);
  ok("bug 5: only the believable tip survives (more than a category's total, an unseen category, more than all spending are dropped)",
    r.tips[0].text.startsWith("Cut groceries") && r.dropped === 3 && !r.tips.some((t) => /9,000|transfer|40,000/.test(t.text)), r);
}

ok("new: a model tip with a link or phone number is dropped",
  G.chooseTips([{ text: "Cut food by a third, see bit.ly/save to save ₹100 a month.", amount: 100 }, { text: "Cut food, call 9876543210 to save ₹100 a month.", amount: 100 }],
    [{ text: "Rules tip.", amount: 1 }], [], G.summarize(G.parseInput("Swiggy: 3000").entries)).dropped === 2);

/* Privacy did not get weaker: every fixed-price plan in the old suite is still kept. */
{
  const plans = ["Rs.299.00 debited from A/c XX1 to VPA jio@ybl. Jio recharge", "Spent Rs 119 on your card at SPOTIFY",
    "Rs.1,499.00 debited from A/c XX1 to VPA primevideo@apl. Amazon Prime", "Rs.349.00 paid to Airtel prepaid recharge from A/c XX1",
    "Spent Rs 649 on your SBI Credit Card ending 4321 at NETFLIX on 07/11/26.", "Rs.399.00 debited from A/c XX1234 to VPA mobileplan@ybl. UPI Ref 123456789012."];
  ok("privacy: fixed-price plans still never leave", plans.every((t) => sent(t) === 0), plans.filter((t) => sent(t) !== 0));
}

console.log("GHOST NOV29 TESTS: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
