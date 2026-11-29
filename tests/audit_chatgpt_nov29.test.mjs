/* AION Ghost-Math - points from an independent source audit (ChatGPT, 29 Nov 2026). Apache-2.0.
 * Created by Anshul Reddy (idea and project owner) for #BuildHybridAI 2026.
 *
 * Run: node tests/audit_chatgpt_nov29.test.mjs   (no browser, no network)
 */
import * as G from "../src/ghostMath.js";
import { readFileSync } from "node:fs";

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed += 1; console.log("PASS " + name); }
  else { failed += 1; console.log("FAIL " + name + (detail === undefined ? "" : " :: " + JSON.stringify(detail).slice(0, 400))); }
}
const one = (t) => G.parseInput(t).entries[0] || null;
const amt = (t) => (one(t) || {}).amount;

/* 1. "1.2L" is 1.2 lakh, as Indian budgets write it. */
ok("lakh: 'Monthly Salary: 1.2L' is 1,20,000 income", amt("Monthly Salary: 1.2L") === 120000 && one("Monthly Salary: 1.2L").direction === "credit");
ok("lakh: '1.5 L' with a space is 1,50,000", amt("Salary: 1.5 L") === 150000);
ok("lakh: small 'l' ('Rent: 2l') is 2,00,000", amt("Rent: 2l") === 200000);
ok("lakh: '15k' is still 15,000", amt("Groceries: 15k") === 15000);
ok("lakh: '4.5k' is still 4,500", amt("Food: 4.5k") === 4500);
ok("lakh: 'Rs 1.2L credited' in a bank SMS is 1,20,000", amt("Rs 1.2L credited to your A/c XX4821 by NEFT from ACME PVT LTD") === 120000);
ok("lakh: 'Milk 2L' is litres, not 2 lakh (left out, not guessed)", one("Milk 2L") === null);
ok("lakh: 'Petrol: 5 l' is litres, not 5 lakh", one("Petrol: 5 l") === null);
ok("lakh: a word after the number is not lakh ('Rent: 500 Lajpat Nagar')", amt("Rent: 500 Lajpat Nagar") !== 50000000);
{
  const t = "Monthly Salary: 1.2L\nRent: 25k\nEMI: 15k\nGroceries: 8k\nFood: 4.5k\nTransport: 3.5k\nShopping: 12k\nElectricity:";
  const p = G.parseInput(t), s = G.summarize(p.entries);
  ok("lakh: the messy budget adds up (income 1,20,000, spending 68,000, 43% saved)", s.income === 120000 && s.spend === 68000 && Math.abs(s.savingsRate - 52000 / 120000) < 1e-9, s);
  ok("lakh: the blank electricity line is left out, not invented", p.skipped.some((l) => /Electricity/.test(l)), p.skipped);
}

/* 2. The same payment as a bank SMS and as a typed budget line counts once. */
{
  const t = "Rs.20,000 debited from A/c XX9637 to landlord@upi. Rent.\nRent: 20,000\nSalary: 60,000";
  const p = G.parseInput(t), s = G.summarize(p.entries);
  ok("duplicate: SMS rent and typed rent count once (20,000, not 40,000)", s.spend === 20000 && p.entries.length === 2, { spend: s.spend, n: p.entries.length });
  ok("duplicate: the page is told one typed line matched an SMS", p.crossDuplicates.length === 1 && p.crossDuplicates[0].category === "rent", p.crossDuplicates);
  ok("duplicate: ids stay in order after the typed line is dropped", p.entries.map((e) => e.id).join() === "T1,T2", p.entries.map((e) => e.id));
}
{
  const p = G.parseInput("Rs.20,000 debited from A/c XX9637 to landlord@upi. Rent.\nRent: 18,000");
  ok("duplicate: a different amount is not treated as the same payment", p.entries.length === 2 && p.crossDuplicates.length === 0);
  const q = G.parseInput("Rs.500.00 debited from A/c XX1 to VPA swiggy@icici\nRent: 500");
  ok("duplicate: the same amount in another category is not treated as the same payment", q.entries.length === 2 && q.crossDuplicates.length === 0);
  const r = G.parseInput("Rent: 20,000\nRent: 20,000 ");
  ok("duplicate: two typed lines are not matched across formats", r.crossDuplicates.length === 0);
}

/* 3. A refund lowers spending only when its payment is in the paste. */
{
  const matched = G.summarize(G.parseInput("Salary: 50000\nRs.3,000.00 debited from A/c XX1 to VPA amazon@apl\nRefund of Rs 1,000.00 from AMAZON has been credited to your A/c XX1").entries);
  ok("refund: a refund from the same shop lowers spending", matched.spend === 2000 && matched.refunds === 1000 && matched.refundsUnmatched === 0, matched);
  const sameAmt = G.summarize(G.parseInput("Rs.1,200.00 debited from A/c XX1 to VPA zomato@paytm\nRs 1,200 reversed to your A/c XX1 for failed UPI txn").entries);
  ok("refund: a reversal of the same amount lowers spending", sameAmt.spend === 0 && sameAmt.refunds === 1200, sameAmt);
  const lone = G.summarize(G.parseInput("Salary: 50000\nRs.3,000.00 debited from A/c XX1 to VPA swiggy@icici\nRefund of Rs 999.00 from MYNTRA has been credited to your A/c XX1").entries);
  ok("refund: a refund for a payment not in the paste does not lower spending", lone.spend === 3000 && lone.refunds === 0 && lone.refundsUnmatched === 999, lone);
  ok("refund: an unmatched refund is still not income", lone.income === 50000, lone);
}

/* 4. The receipt says exactly what the outbound check watches. */
{
  const gj = readFileSync(new URL("../public/ghost.js", import.meta.url), "utf8");
  ok("wording: the request note says it watches the Firebase AI call only", /fetch\(\) call to the Firebase AI endpoint/.test(gj) && /not other browser traffic/.test(gj));
  ok("wording: no 'seen leaving' claim about all traffic", !/disguised text seen leaving/.test(gj));
  ok("wording: the page shows the possible-duplicate note and the unmatched-refund note", /possible duplicate, counted once from the SMS/.test(gj) && /refund for a payment not in this paste/.test(gj));
  /* 5. With no recording bundled, the demo says the rules' figures are the answer. */
  ok("demo: with no recording, the caption says the rules' figures are the answer", /no recorded answer is bundled, so the <b>rules' figures<\/b> above are the answer/.test(gj));
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
