/* AION Ghost-Math - scale / stand-in / restore tests. Apache-2.0.
 * Created by Anshul Reddy (idea and project owner) for #BuildHybridAI 2026.
 *
 * Run: node tests/ghost.test.mjs
 * No browser, no network. src/ghostMath.js, contracts.js and egress.js run for
 * real; the "cloud" here is plain code that does honest (or hostile) maths on
 * exactly the lines a real send would carry.
 */
import * as G from "../src/ghostMath.js";
import { SAMPLE_SMS, SAMPLE_BUDGET } from "../src/ghostSamples.js";
import { validatePayload, RECEIPT_ROUTES } from "../src/contracts.js";

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed += 1; console.log("PASS " + name); }
  else { failed += 1; console.log("FAIL " + name + (detail === undefined ? "" : " :: " + JSON.stringify(detail).slice(0, 400))); }
}
globalThis.window = { fetch: async () => ({ ok: true }) };
const E = await import("../src/egress.js");

/* A seeded random source so failures can be replayed. */
function seeded(seed) { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

/* One outgoing line: "debit | food | 708" (spending only: no count, no income). */
const LINE_RE = /^debit \| ([a-z]+) \| (\d+)$/;
const parseLine = (l) => { const m = LINE_RE.exec(l); return m ? { dir: "debit", cat: m[1], amt: +m[2] } : null; };

/* An honest cloud: reads only the sent category totals and does the maths on them.
 * Its advice names categories, as a model working on totals would. */
function honestCloud(lines) {
  let income = 0, spend = 0, refund = 0, housing = 0; const by = {};
  lines.map(parseLine).forEach((x) => {
    if (x.dir === "credit") { if (x.cat === "refund") refund += x.amt; else income += x.amt; }
    else if (x.cat !== "savings") { spend += x.amt; by[x.cat] = (by[x.cat] || 0) + x.amt; if (x.cat === "rent" || x.cat === "emi") housing += x.amt; }
  });
  spend = Math.max(0, spend - refund);
  return { income, spend, breakdown: Object.keys(by).map((c) => ({ category: c, amount: by[c] })),
    rent_emi_share: spend ? housing / spend : 0, savings_rate: 0,
    tips: [{ text: "Renegotiate rent: it is {amount} a month, the biggest line.", amount: by.rent || 0 },
           { text: "Cut food delivery, which costs ₹" + Math.round(by.food || 0) + " a month, by a third.", amount: (by.food || 0) / 3 }] };
}

/* ------------------------------ parsing ------------------------------ */
{
  const { entries, skipped } = G.parseInput(SAMPLE_SMS);
  ok("sms: 12 alerts read, none skipped", entries.length === 12 && skipped.length === 0, { n: entries.length, skipped });
  ok("sms: salary is a credit of 85,000, not the balance", entries[0].direction === "credit" && entries[0].amount === 85000 && entries[0].category === "income");
  ok("sms: card spend takes the spend, not the available limit", entries[4].amount === 649 && entries[4].category === "subscriptions");
  ok("sms: '; HDFC LTD credited' is still a debit (EMI)", entries[2].direction === "debit" && entries[2].category === "emi" && entries[2].amount === 12450);
  ok("sms: UPI rent to a person is rent, payee is a person", entries[1].category === "rent" && entries[1].partyKind === "person" && entries[1].party === "rameshkumar");
  ok("sms: P2P transfer to a named person", entries[6].party === "Priya Sharma" && entries[6].partyKind === "person" && entries[6].category === "transfers");
  ok("sms: VPA merchants get their category", entries[3].category === "food" && entries[5].category === "groceries" && entries[10].category === "transport");
  ok("sms: Info: field read as the payee (SIP is savings)", entries[11].category === "savings" && /groww/i.test(entries[11].party));
  ok("amounts: lakh and k units", G.toNumber("2.4", "lakh") === 240000 && G.toNumber("6", "k") === 6000 && G.toNumber("1,02,345.67") === 102345.67);
  ok("amounts: a line that is only a balance has no amount", G.findAmount("Avl Bal Rs 51,200.00") === null);
}
{
  const { entries } = G.parseInput(SAMPLE_BUDGET);
  ok("budget: 9 lines read", entries.length === 9);
  ok("budget: salary is income, rent and EMI found", entries[0].direction === "credit" && entries[1].category === "rent" && entries[2].category === "emi");
  ok("budget: labels are stand-in items", entries.slice(1).every((e) => e.partyKind === "item"));
  const junk = G.parseInput("hello there\nRent: 10000\nrandom words 12 abc");
  ok("budget: unreadable lines are counted as skipped, not guessed", junk.entries.length === 1 && junk.skipped.length === 2, junk);
}

/* ------------------------------ rule engine ------------------------------ */
{
  const s = G.summarize(G.parseInput(SAMPLE_SMS).entries);
  ok("rules: income, spend (SIP excluded) and invested", s.income === 85000 && s.spend === 46777 && s.invested === 5000, s);
  ok("rules: rent+EMI share of income", Math.abs(s.rentEmiShare - 36450 / 85000) < 1e-9 && s.rentEmiBase === "income");
  ok("rules: savings rate", Math.abs(s.savingsRate - (85000 - 46777) / 85000) < 1e-9);
  ok("rules: breakdown sorted, rent first", s.breakdown[0].category === "rent" && s.breakdown[0].amount === 24000);
  const tips = G.localTips(s);
  ok("rules: 1 to 3 local tips with real-rupee amounts", tips.length >= 1 && tips.length <= 3 && tips.every((t) => t.amount >= 0 && t.text.includes("{amount}")));
  const noIncome = G.summarize(G.parseInput("Rent: 10000\nFood: 5000").entries);
  ok("rules: with no income, the share is of spending and the savings rate is unknown", noIncome.rentEmiBase === "spending" && noIncome.savingsRate === null);
  ok("rupees: Indian grouping", G.rupees(102345.67) === "₹1,02,346" && G.rupees(999) === "₹999" && G.rupees(1200) === "₹1,200");
}

/* ------------------------------ k ------------------------------ */
{
  ok("k: random 0 gives a quarter, random ~1 stays below four", G.pickK(() => 0) === 0.25 && G.pickK(() => 0.999999) < 4 && G.K_MIN === 0.25 && G.K_MAX === 4);
  ok("k: spread on a log scale (random 0.5 gives 1, so ×½ and ×2 are equally likely)", Math.abs(G.pickK(() => 0.5) - 1) < 1e-12);
  let inRange = true, low = 0, high = 0; const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const s = G.createSession(); const k = 1 / s.unscale(1);
    if (!(k >= G.K_MIN && k < G.K_MAX)) inRange = false; seen.add(k.toFixed(6));
    if (k < 0.5) low++; if (k > 2) high++;
  }
  ok("k: 300 real sessions (crypto random) all in [0.25, 4)", inRange);
  ok("k: the range is really used (some below ½, some above 2)", low > 30 && high > 30, { low, high });
  ok("k: sessions pick different k", seen.size > 290, seen.size);
  const s = G.createSession({ k: 0.7 });
  const exposed = Object.keys(s).concat(Object.getOwnPropertyNames(s));
  ok("k: the session object has no k field and serializes to no number", !exposed.includes("k") && !/\d/.test(JSON.stringify(s)));
  let threw = false; try { G.createSession({ k: 4.5 }); } catch (e) { threw = true; }
  let threw2 = false; try { G.createSession({ k: 0.2 }); } catch (e) { threw2 = true; }
  ok("k: a k outside the range is refused", threw && threw2);
}

/* ------------------------------ mask: category totals ------------------------------ */
const entries = G.parseInput(SAMPLE_SMS).entries;
const sentEntries = G.splitWithheld(entries).sent;
const sentSummary = G.summarize(sentEntries);
{
  const s = G.createSession({ random: seeded(7) });
  const m = s.mask(entries);
  const text = m.lines.join("\n");
  ok("mask: one line per category, 'direction | category | total | n payments'", m.lines.every((l) => LINE_RE.test(l)) && m.lines.length === m.rows.filter((r) => !r.withheld).length, m.lines);
  ok("mask: categories, not payments (12 alerts -> fewer lines)", m.lines.length < entries.length && m.lines.length === 8, m.lines.length);
  ok("mask: no name and no stand-in in the sent lines", G.leakCheck(text, entries).nameHits.length === 0 && !/Person_|Merchant_|Payer_|Item_/.test(text));
  ok("mask: no account numbers, UPI refs, dates or SMS words", !/XX4821|4321|3312|UPI|Ref|\d{2}[-\/]\d{2}|Avl|debited from/i.test(text), text);
  ok("mask: no real total sent as it is", m.rows.filter((r) => !r.withheld).every((r) => r.sent !== Math.round(r.real)));
  ok("mask: sent totals are whole numbers", m.rows.filter((r) => !r.withheld).every((r) => Number.isInteger(r.sent)));
  ok("mask: the same month gives the same lines in one session", s.mask(entries).lines.join() === m.lines.join());
  const food = m.rows.find((r) => r.category === "food");
  ok("mask: two food payments (swiggy, zomato) become ONE food total of ₹839", food && food.count === 2 && food.real === 839 && m.lines.filter((l) => /^debit \| food \| \d+$/.test(l)).length === 1, food);
  ok("mask: no payment counts leave (a count of 1 would say a total IS one payment)", !/payment/.test(text));
  ok("mask: no income line leaves: salary stays on the device", !/income|credit|refund/.test(text) && m.rows.some((r) => r.key === "incoming" && r.withheld && r.real === 85000), m.lines);
  ok("mask: savings stay on the device (a lone SIP amount is often public)", !/savings/.test(text) && m.rows.some((r) => r.key === "saved" && r.withheld && r.sent === null && r.real === 5000), m.lines);
  ok("mask: the lines come out in a fixed category order, not the SMS order", m.lines.join() === m.lines.slice().sort((a, b) => (a.split(" | ")[0] === b.split(" | ")[0] ? (a.split(" | ")[1] < b.split(" | ")[1] ? -1 : 1) : a.startsWith("credit") ? -1 : 1)).join());
  ok("mask: realNames skips category words like 'Groceries'", !G.createSession({ k: 0.6 }).realNames().length &&
    (() => { const b = G.createSession({ k: 0.6 }); b.mask(G.parseInput(SAMPLE_BUDGET).entries); return !b.realNames().includes("Groceries") && b.realNames().includes("Rent to Mr Sharma"); })());
}

/* ------------------------------ refunds, income-like lines and savings (Codex review) ------------------------------ */
{
  const cats = (t) => G.createSession({ random: seeded(5) }).mask(G.parseInput(t).entries).lines.map((l) => (parseLine(l) || { cat: "BAD " + l }).cat);
  const stays = (label, lines) => {
    const bad = lines.map((t) => ({ t, n: G.parseInput(t + "\nGroceries: 3000").entries.length, sent: cats(t + "\nGroceries: 3000") }))
      .filter((x) => x.n !== 2 || x.sent.join() !== "groceries");
    ok(label, bad.length === 0, bad);
  };
  stays("leak: a typed refund, cashback or reversal never leaves", ["Refund: 500", "Cashback: 120", "Refund from Amazon: 500", "Reversal: 300",
    "Salary refund: 100", "Cashback received: 200", "Money back: 70", "Reimbursement: 4000"]);
  stays("leak: an income-like typed line never leaves, in English or Hindi spellings", ["Interest: 400", "Dividend: 900", "Gift from dad: 5000", "Pension: 20000",
    "Rent received: 15000", "Rental income: 9000", "Wages: 20000", "Tankhwah: 30000", "Salery: 30000", "Commission: 7000", "Allowance: 5000", "Incentive: 8000", "वेतन: 50000"]);
  stays("leak: typed savings never leave", ["SIP: 10000", "Savings: 5000"]);
  const paidIn = ["Salary of Rs 50,000 has been paid to your a/c XX12", "Refund of Rs 500 paid to your a/c XX12"];
  ok("leak: a salary or refund alert worded as 'paid to your a/c' sends nothing", paidIn.every((t) => G.parseInput(t).entries.length === 1 && cats(t).length === 0), paidIn.map(cats));
  ok("leak guard is not too wide: a bill paid from a 'Salary Account' and loan interest still count",
    cats("Rs 900 debited from your Salary Account XX1 to BESCOM via UPI").join() === "bills" && cats("Loan interest: 4000").join() === "emi",
    [cats("Rs 900 debited from your Salary Account XX1 to BESCOM via UPI"), cats("Loan interest: 4000")]);
}

/* ------------------------------ the Netflix leak (hackathon review) ------------------------------ */
/* Popular Indian plan prices an attacker might know (streaming, music, recharges). */
const KNOWN_PRICES = [649, 499, 199, 149, 299, 119, 179, 1499, 239, 349, 719, 999, 129, 59, 89, 399, 449, 666, 155, 209];
{
  /* 1. The review's attack works on the OLD per-payment format: one known price pins k. */
  let oldHits = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const R = seeded(seed); const k = G.pickK(R); const w = 1 + G.WOBBLE * (2 * R() - 1);
    const sentNetflix = Math.max(1, Math.round(649 * k * w));            // the old line "T5 | debit | Merchant_C | subscriptions | <this>"
    if (Math.abs(sentNetflix / 649 - k) / k <= 0.016) oldHits++;
  }
  ok("leak (old format): dividing the Netflix line by ₹649 recovers k to ~1.5% in every session (the review's attack)", oldHits === 200, oldHits);

  /* 2. The new payload never carries a fixed-price item, alone or inside a total. */
  const budget = G.parseInput(SAMPLE_BUDGET).entries;
  const extra = G.parseInput([
    "Rs.299.00 debited from A/c XX1 to VPA jio@ybl. Jio recharge", "Spent Rs 119 on your card at SPOTIFY", "Rs.1,499.00 debited from A/c XX1 to VPA primevideo@apl. Amazon Prime",
    "Rs.349.00 paid to Airtel prepaid recharge from A/c XX1", "Rs.2,000.00 debited from A/c XX1 to VPA swiggy@icici",
  ].join("\n")).entries;
  let carried = [];
  [entries, budget, extra, entries.concat(extra)].forEach((month, i) => {
    const m = G.createSession({ random: seeded(40 + i) }).mask(month);
    m.lines.forEach((l) => { if (/subscriptions/.test(l)) carried.push({ month: i, l }); });
    const kept = G.splitWithheld(month).withheld;
    kept.forEach((e) => { if (!G.isKnownPrice(e)) carried.push({ month: i, notKnown: e.party }); });
    month.filter((e) => /netflix|spotify|prime|jio|airtel|recharge/i.test(e.party + " " + e.category) && e.direction === "debit").forEach((e) => {
      if (!kept.includes(e)) carried.push({ month: i, leaked: e.party, cat: e.category });
    });
  });
  ok("leak: Netflix, Spotify, Prime and Jio/Airtel recharges never leave the device, not even inside a total", carried.length === 0, carried.slice(0, 3));
  /* Codex re-check: a UPI handle runs the name together ("mobileplan@ybl"); still kept. */
{
  const sms = G.parseInput(["Rs.399.00 debited from A/c XX1234 on 12-Nov-25 to VPA mobileplan@ybl. UPI Ref 123456789012.",
    "Rs.649.00 debited from A/c XX1234 on 12-Nov-25 to VPA netflixupi@icici. UPI Ref 323456789012.",
    "Rs.2,400.00 debited from A/c XX1234 on 13-Nov-25 to VPA bigbasket@hdfc. UPI Ref 223456789012."].join("\n")).entries;
  const kept = G.splitWithheld(sms).withheld.map((e) => e.party).join();
  const sent = G.splitWithheld(sms).sent.map((e) => e.party).join();
  ok("leak: run-together UPI handles (mobileplan@ybl, netflixupi@icici) are kept on the device",
    /mobileplan/.test(kept) && /netflix/.test(kept) && sent === "bigbasket", { kept, sent });
}
/* Codex review: a lone phone or internet plan in "bills" pinned k the same way. */
  {
    const plans = G.parseInput(["Mobile plan: 399", "Broadband: 999", "Wifi bill: 589", "Phone bill: 449", "Groceries: 3000"].join("\n")).entries;
    const kept = G.splitWithheld(plans).withheld.map((e) => e.party).join();
    const lines = G.createSession({ random: seeded(77) }).mask(plans).lines;
    ok("leak: a mobile, phone, broadband or wifi plan is kept on the device; only groceries leave",
      /Mobile/.test(kept) && /Broadband/.test(kept) && /Wifi/.test(kept) && /Phone/.test(kept) && lines.length === 1 && !/bills/.test(lines.join()), { kept, lines });
  }
  ok("leak: the subscription budget line ('Netflix + Spotify: 768') is kept on the device", G.splitWithheld(budget).withheld.some((e) => /netflix/i.test(e.party)));
  ok("leak: a fixed-price item is shown as kept on the device, with its real total", (() => { const m = G.createSession({ k: 1 }).mask(entries); const w = m.rows.find((r) => r.key === "withheld"); return w && w.real === 649 && w.sent === null && /NETFLIX/.test(w.parties.join()); })());

  /* 3. On the NEW payload, the attack does no better than guessing. For each session,
   * divide every sent number by every known price; count how often some estimate lands
   * within 1.5% of the true k, and how often it lands within 1.5% of a random decoy k
   * (a wrong answer). If the payload leaked k, the true k would be hit far more often. */
  /* 4. Codex review: a single SALARY leaks k the same way (the payload used to carry
   * "credit | income | <scaled> | 1 payment"). Income never leaves now, and no
   * income-based share does either (it would let the scaled income be rebuilt). */
  let salaryOld = 0, salaryNew = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const R = seeded(seed + 500); const k = G.pickK(R); const w = 1 + G.WOBBLE * (2 * R() - 1);
    if (Math.abs(Math.round(85000 * k * w) / 85000 - k) / k <= 0.016) salaryOld++;
    const s = G.createSession({ random: seeded(seed + 900) }); const kk = 1 / s.unscale(1);
    s.mask(entries).lines.map(parseLine).forEach((x) => { if (Math.abs(x.amt / 85000 - kk) / kk <= 0.015) salaryNew++; });
  }
  ok("leak (salary): a known ₹85,000 salary recovered k in every session on the old payload (" + salaryOld + "/200), and never on the new one (" + salaryNew + "/200)", salaryOld === 200 && salaryNew === 0, { salaryOld, salaryNew });
  let hitTrue = 0, hitDecoy = 0, N = 300;
  for (let seed = 1; seed <= N; seed++) {
    const R = seeded(seed * 31 + 7);
    const s = G.createSession({ random: R });
    const k = 1 / s.unscale(1), decoy = G.pickK(R);
    const nums = s.mask(entries.concat(extra)).lines.map((l) => parseLine(l).amt);
    const ests = []; nums.forEach((n) => KNOWN_PRICES.forEach((p) => ests.push(n / p)));
    if (ests.some((e) => Math.abs(e - k) / k <= 0.015)) hitTrue++;
    if (ests.some((e) => Math.abs(e - decoy) / decoy <= 0.015)) hitDecoy++;
  }
  ok("leak (new format): known prices hit the true k no more often than a random wrong k, so k can't be recovered (" + hitTrue + " vs " + hitDecoy + " of " + N + ")",
    hitTrue <= hitDecoy + 0.08 * N, { hitTrue, hitDecoy });
}

/* ------------------------------ round trips ------------------------------ */
for (const k of [0.25, 0.7, 1, 2.5, 4]) {
  const s = G.createSession({ k, wobble: 0 });
  const m = s.mask(entries);
  const worst = Math.max(...m.rows.filter((r) => !r.withheld).map((r) => Math.abs(s.unscale(r.sent) - r.real)));
  ok("round trip (k=" + k + ", no wobble): every total back within 0.5/k rupee", worst <= 0.5 / k + 1e-9, worst);
}
{
  let bad = [];
  for (let seed = 1; seed <= 40; seed++) {
    const s = G.createSession({ random: seeded(seed) });
    const back = s.restore(honestCloud(s.mask(entries).lines));
    const a = G.agreement(sentSummary, back, G.WOBBLE + 0.005);
    if (!(a.spend && a.income && a.rentEmiShare && a.savingsRate)) bad.push({ seed, gaps: a.gaps });
  }
  ok("round trip: 40 random sessions (k from ¼ to 4): Gemini's maths on the totals, restored, agrees with the rules", bad.length === 0, bad.slice(0, 2));
}
{
  const s = G.createSession({ k: 0.8, wobble: 0 });
  const m = s.mask(entries);
  const back = s.restore(honestCloud(m.lines));
  ok("restore: {amount} filled with the real rupee figure", back.tips[0].text.includes(G.rupees(24000)), back.tips[0].text);
  ok("restore: a ₹ figure written in the text is unscaled too", back.tips[1].text.includes(G.rupees(839)), back.tips[1].text);
  ok("restore: breakdown back in real rupees", Math.abs(back.breakdown.find((b) => b.category === "rent").amount - 24000) <= 1);
  ok("restore: shares come back unchanged (k cancels): rent+EMI is 79% of spending", Math.abs(back.rentEmiShare - 36450 / sentSummary.spend) < 0.001, back.rentEmiShare);
  ok("restoreText: the word 'yours 5' is not read as rupees", s.restoreText("yours 5 times") === "yours 5 times");
  ok("restore: no names are needed or invented (the advice talks about categories)", !/Person_|Merchant_/.test(back.tips.map((t) => t.text).join()));
}

/* ------------------------------ hostile cloud ------------------------------ */
{
  const s = G.createSession({ k: 0.6, wobble: 0 });
  s.mask(entries);
  const bad = s.restore({ income: "lots", spend: NaN, breakdown: [{ category: "<img src=x onerror=alert(1)>", amount: 60 }, { category: "food", amount: "9" }],
    rent_emi_share: 43, savings_rate: null, tips: Array.from({ length: 9 }, (_, i) => ({ text: "tip " + i + " {amount}", amount: -5 })) });
  ok("hostile: non-numbers become null, never NaN", bad.income === null && bad.spend === null && bad.savingsRate === null);
  ok("hostile: unknown category becomes 'other'; a string amount is dropped", bad.breakdown.length === 1 && bad.breakdown[0].category === "other" && bad.breakdown[0].amount === 100);
  ok("hostile: a percent like 43 is read as 0.43", Math.abs(bad.rentEmiShare - 0.43) < 1e-9);
  ok("hostile: negative tip amounts clamped to 0", bad.tips.every((t) => t.amount === 0));
  ok("hostile: chooseTips shows at most 3 and drops tips with no figure", G.chooseTips(bad.tips, []).tips.length === 0);
  ok("hostile: null / empty reply restores to empty", s.restore(null).breakdown.length === 0 && s.restore(null).tips.length === 0);
  const lying = honestCloud(s.mask(entries).lines); lying.spend *= 2;
  ok("hostile: a cloud that doubles spend is caught by the rules check", G.agreement(sentSummary, s.restore(lying)).spend === false);
}

/* ------------------------------ exact figures and actionable tips ------------------------------ */
{
  const local = sentSummary;
  const exact = G.exactFigures(entries, local);
  let allExact = true, bad = [];
  for (let seed = 1; seed <= 30; seed++) {
    const s = G.createSession({ random: seeded(seed) });
    const m = s.mask(entries);
    const back = s.restore(honestCloud(m.lines), exact);
    const rent = back.breakdown.find((b) => b.category === "rent").amount;
    if (rent !== 24000 || back.spend !== local.spend || back.income !== local.income || !back.tips[0].text.includes("₹24,000") || back.tips[0].text.includes("about")) { allExact = false; bad.push({ seed, rent, spend: back.spend, tip: back.tips[0].text }); }
  }
  ok("snap: across 30 random sessions rent reads exactly ₹24,000, spend and income exact", allExact, bad.slice(0, 2));
  const s = G.createSession({ k: 0.7, wobble: 0 });
  s.mask(entries);
  const back = s.restore({ spend: local.spend * 0.7, tips: [{ text: "Cut delivery orders by half to free {amount}.", amount: 293.65 }] }, exact);
  ok("snap: a figure the rules do not know is marked 'about'", /about ₹420/.test(back.tips[0].text) && back.tips[0].exact === false, back.tips[0]);
  ok("snap: raw numbers are kept for the maths check", Math.abs(back.raw.spend - local.spend) < 1e-6);
  ok("snap: a doubled spend is not snapped and still fails the check", (() => { const b = s.restore({ spend: 2 * local.spend * 0.7 }, exact); return b.spend > 90000 && G.agreement(local, b.raw).spend === false; })());
  ok("snap: nothing to snap to leaves the value alone", G.snap(123.4, []).value === 123.4 && G.snap(null, exact).value === null);
  const rulesTips = G.localTips(local).map((t) => ({ text: G.fillAmount(t.text, t.amount), amount: t.amount }));
  const statement = [{ text: "Your savings amount this month is ₹4,989.", amount: 4989 }, { text: "Your total spend on rent is ₹24,306.", amount: 24306 }];
  const picked = G.chooseTips(statement, rulesTips);
  ok("tips: statements with no action are dropped and the rules' tips fill in", picked.dropped === 2 && picked.tips.length === 2 && picked.tips.every((t) => t.from === "rules"), picked);
  const good = [{ text: "Cancel Merchant_C to free ₹649 a month.", amount: 649 }, { text: "Cut food delivery by a third to free about ₹280.", amount: 280 }, { text: "Prepay the car loan.", amount: 2000 }, { text: "Set a cap", amount: 10 }];
  const p2 = G.chooseTips(good, rulesTips);
  ok("tips: actionable model tips are kept, at most 3, all from the model", p2.tips.length === 3 && p2.tips.every((t) => t.from === "model") && p2.dropped === 0, p2);
  ok("tips: one good model tip gets one rules tip to make two", (() => { const r = G.chooseTips(good.slice(0, 1).concat(statement), rulesTips); return r.tips.length === 2 && r.tips[0].from === "model" && r.tips[1].from === "rules"; })());
  ok("instructions: ask for one concrete action per tip", /concrete action/.test(G.INSTRUCTIONS) && /do not just restate a total/.test(G.INSTRUCTIONS));
}

/* ------------------------------ per month, "about", one tolerance ------------------------------ */
{
  ok("per month: a bare saving gets 'a month'", G.fillTip("Cancel Merchant_C to save {amount}.", "₹649") === "Cancel Merchant_C to save ₹649 a month.");
  ok("per month: no second 'month' when the sentence already says it",
    G.fillTip("free up {amount} each month", "₹9") === "free up ₹9 each month" && G.fillTip("a monthly saving of {amount}", "₹9") === "a monthly saving of ₹9");
  ok("per month: a month word in the NEXT sentence does not count", G.fillTip("Save {amount}. Plan meals each month.", "₹9") === "Save ₹9 a month. Plan meals each month.");
  const local = G.summarize(entries);
  const rulesTips = G.localTips(local).map((t) => G.fillTip(t.text, G.rupees(t.amount)));
  ok("per month: every rules tip states its figure per month", rulesTips.every((t) => /month/i.test(t)), rulesTips);
  const s = G.createSession({ k: 0.7, wobble: 0 });
  s.mask(entries);
  const back = s.restore({ spend: 45130 * 0.7, income: 85000 * 0.7, rent_emi_share: 0.43, savings_rate: 0.47,
    tips: [{ text: "Cut transport to save {amount}.", amount: 620 * 0.7 }] }, G.exactFigures(entries, local));
  ok("about: spend ₹45,130 matches no rules figure, so it is not marked exact", back.spend === 45130 && back.spendExact === false);
  ok("about: income that matches the rules is exact", back.income === 85000 && back.incomeExact === true);
  ok("per month: a model tip reads 'save ₹620 a month'", back.tips[0].text === "Cut transport to save ₹620 a month.", back.tips[0].text);
  const a = G.agreement(local, back.raw);
  ok("check: one tolerance, 3.5", G.CHECK_TOLERANCE === G.WOBBLE + 0.02 && a.tolerancePct === 3.5);
  ok("check: the reported case (₹45,130 vs ₹46,777 = 3.5%) agrees, as its wording says", a.gaps.spend === 3.5 && a.spend === true, a);
  ok("check: savings rate 47% vs 45% is a 2-point gap and agrees", a.gaps.savingsRate === 2 && a.savingsRate === true, a);
  ok("check: 3.6% is printed as 3.6 and differs", (() => { const b = G.agreement(local, { spend: 46777 * 0.964, income: 85000, rentEmiShare: local.rentEmiShare, savingsRate: local.savingsRate }); return b.gaps.spend === 3.6 && b.spend === false; })());
  let consistent = true;
  for (let i = 0; i <= 80; i++) {
    const r = G.agreement(local, { spend: 46777 * (1 - i / 1000), income: 85000, rentEmiShare: local.rentEmiShare, savingsRate: local.savingsRate });
    if (r.spend !== (r.gaps.spend <= r.tolerancePct)) consistent = false;
  }
  ok("check: for 81 gaps from 0% to 8%, 'agrees' is exactly 'printed gap <= printed limit'", consistent);
}

/* ------------------------------ believable partial cuts ------------------------------ */
{
  const local = G.summarize(entries);
  const whole = G.wholeAmounts(entries, local);
  const rt = G.localTips(local);
  const all = rt.map((t) => G.fillTip(t.text, G.rupees(t.amount))).join(" | ");
  ok("partial: no rules tip saves a whole category or a whole payment", rt.every((t) => !whole.some((w) => Math.round(w) === t.amount)), { rt, whole });
  ok("partial: one subscription -> a cheaper plan, about a third (₹216)", /cheaper plan to save about ₹216 a month/.test(all), all);
  ok("partial: shopping is cut by a third (₹1,166), not stopped", /Cut online shopping by a third to save about ₹1,166 a month/.test(all), all);
  const two = G.summarize(G.parseInput("Salary: 50000\nNetflix: 649\nSpotify subscription: 119").entries);
  ok("partial: with two subscriptions, cancel the one used least (the average, ₹384)", G.localTips(two).some((t) => /Cancel the subscription you use least/.test(t.text) && t.amount === 384), G.localTips(two));
  const model = [
    { text: "Cut AMAZON shopping to save ₹3,499 a month.", amount: 3499, exact: true },        // the whole category: dropped
    { text: "Cut AMAZON shopping by a third to save about ₹1,166 a month.", amount: 1166, exact: false },
    { text: "Cancel NETFLIX to save ₹649 a month.", amount: 649, exact: true },               // one subscription: allowed
    { text: "Stop paying rameshkumar to save ₹24,000 a month.", amount: 24000, exact: true },  // whole rent: dropped
  ];
  const picked = G.chooseTips(model, [], whole);
  ok("partial: a model tip cutting a whole category or payment is left out", picked.dropped === 2 && !picked.tips.some((t) => /₹3,499|₹24,000/.test(t.text)), picked);
  ok("partial: a partial cut and one cancelled subscription are kept", picked.tips.length === 2 && /by a third/.test(picked.tips[0].text) && /Cancel NETFLIX/.test(picked.tips[1].text), picked.tips);
  ok("partial: the instructions ask for a believable partial cut", /believable partial cut/.test(G.INSTRUCTIONS) && /never cutting a whole category/.test(G.INSTRUCTIONS));
}

/* ------------------------------ demo recording ------------------------------ */
{
  const good = { schema: G.RECORDING_SCHEMA, k: 0.7, model: "gemini-3.5-flash-lite", capturedAt: "2026-11-28T10:00:00Z",
    response: { income: 1 }, requestText: "x", sampleDigest: "a".repeat(64) };
  ok("recording: a complete v2 recording (category totals, no stand-ins) is valid", G.RECORDING_SCHEMA === "ghost-demo-recording.v2" && G.validateRecording(good).ok, G.validateRecording(good).errors);
  ok("recording: a k outside ¼-4 is refused", !G.validateRecording(Object.assign({}, good, { k: 5 })).ok && !G.validateRecording(Object.assign({}, good, { k: 0.1 })).ok);
  ok("recording: wrong schema (an old v1 recording), no response or a bad digest is refused",
    !G.validateRecording(Object.assign({}, good, { schema: "ghost-demo-recording.v1" })).ok && !G.validateRecording(Object.assign({}, good, { response: null })).ok &&
    !G.validateRecording(Object.assign({}, good, { sampleDigest: "zz" })).ok && !G.validateRecording(null).ok);
  /* A replay with only the recording's k restores the same figures as the live session did. */
  let wrong = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const live = G.createSession({ random: seeded(seed) }); const json = honestCloud(live.mask(entries).lines);
    const replay = G.createSession({ k: 1 / live.unscale(1) }); replay.mask(entries);
    const a = live.restore(json), b = replay.restore(json);
    if (a.tips.map((t) => t.text).join() !== b.tips.map((t) => t.text).join() || Math.abs(a.raw.spend - b.raw.spend) > 1e-6) wrong++;
  }
  ok("recording: replaying with the recording's k gives the same advice and figures as the live run", wrong === 0, wrong);
}

/* ------------------------------ tips start with a capital ------------------------------ */
{
  ok("capital: first letter only", G.capitalize("cut swiggy to save ₹280 a month") === "Cut swiggy to save ₹280 a month" && G.capitalize("Cancel NETFLIX") === "Cancel NETFLIX" && G.capitalize("") === "");
  const picked = G.chooseTips([{ text: "cancel NETFLIX to save ₹649 a month.", amount: 649 }, { text: "pause Uber rides to save ₹200 a month.", amount: 200 }], []);
  ok("capital: every chosen tip starts with a capital letter", picked.tips.length === 2 && picked.tips.every((t) => /^[A-Z]/.test(t.text)), picked.tips);
}

/* ------------------------------ no scaled amount reaches the screen ------------------------------ */
{
  const exact = G.exactFigures(entries, sentSummary);
  const rulesTips = G.localTips(G.summarize(entries)).map((t) => ({ text: G.fillTip(t.text, G.rupees(t.amount)), amount: t.amount }));
  const WORD = { rent: "rent", emi: "loan EMI", groceries: "groceries", food: "food delivery", transport: "transport", bills: "electricity bills", shopping: "shopping", transfers: "transfers" };
  const styles = [
    (n, w) => "Cut " + w + " to save " + n + " a month.",                    // bare (the real bug)
    (n, w) => "Cut " + w + " to save ₹" + n + " a month.",                  // with ₹
    (n, w) => "Trim " + w + " to save Rs " + n.toLocaleString("en-IN") + ".", // Rs and grouping
    (n, w) => "Switch " + w + ", save INR" + n + ".50 a month.",            // INR and decimals
    (n, w) => "Pause " + w + " to save {amount}.",                           // the token
  ];
  let leaks = [], wrong = [];
  for (let seed = 1; seed <= 30; seed++) {
    const s = G.createSession({ random: seeded(seed) });
    const m = s.mask(entries);
    const rows = m.rows.filter((r) => !r.withheld && r.direction === "debit" && WORD[r.category] && r.sent >= 10);
    const tips = styles.map((f, i) => { const r = rows[(seed + i) % rows.length]; return { text: f(r.sent, WORD[r.category]), amount: r.sent, row: r }; });
    const back = s.restore({ tips }, exact);
    const shown = G.chooseTips(back.tips, rulesTips).tips.map((t) => t.text).join("\n");
    const bare = (shown.replace(/₹[\d,]+(?:\.\d+)?/g, "").match(/\d[\d,]*(?:\.\d+)?(?!\s*(?:%|months|times))/g) || []).filter((d) => parseFloat(d.replace(/,/g, "")) >= 10);
    if (bare.length) leaks.push({ seed, bare, shown });
    const realSet = new Set(exact.map((x) => Math.round(x)));
    m.rows.filter((r) => !r.withheld).forEach((r) => { if (!realSet.has(r.sent) && new RegExp("₹" + G.rupees(r.sent).slice(1).replace(/,/g, ",?") + "(?![\\d,])").test(shown)) leaks.push({ seed, scaledShown: r.sent }); });
    back.tips.slice(0, 3).forEach((t, i) => { const r = tips[i].row; if (!t.text.includes(G.rupees(r.real)) || /about ₹/.test(t.text)) wrong.push({ seed, want: G.rupees(r.real), got: t.text }); });
  }
  ok("screen: across 30 sessions and 5 writing styles, no scaled or bare amount is shown", leaks.length === 0, leaks.slice(0, 2));
  ok("screen: a tip about one category shows its exact real total with ₹ (bare, ₹ and Rs styles)", wrong.length === 0, wrong.slice(0, 3));
  const s = G.createSession({ k: 0.85, wobble: 0 });
  s.mask(entries);
  ok("screen: a bare figure for a named category reads its real total ('save 527 a month' for transport -> ₹620)", s.restoreText("Cut transport to save 527 a month", exact) === "Cut transport to save ₹620 a month", s.restoreText("Cut transport to save 527 a month", exact));
  ok("screen: a bare figure that matches no rules figure is ₹ and 'about'", s.restoreText("save 1500 a month", exact) === "save about ₹1,765 a month");
  {
    const s2 = G.createSession({ k: 0.8, wobble: 0 });
    s2.mask(entries);
    /* a rent saving of about ₹2,360 is near the ₹2,340 groceries total, but the tip is about rent */
    ok("screen: a figure in a tip about one category never becomes another category's total",
      s2.restoreText("Renegotiate rent to save ₹1888 a month", exact) === "Renegotiate rent to save about ₹2,360 a month", s2.restoreText("Renegotiate rent to save ₹1888 a month", exact));
  }
  ok("screen: percentages, counts and small numbers are left alone", s.restoreText("cut 40% of it, 2 times, for 3 months, 4 payments", exact) === "cut 40% of it, 2 times, for 3 months, 4 payments");
}

/* ------------------------------ the disclosure boundary ------------------------------ */
{
  const s = G.createSession({ random: seeded(3) });
  const m = s.mask(entries);
  const payload = G.buildPayload(m.lines);
  ok("contract: ghost_math payload passes the allowlist", validatePayload("ghost_math", payload).ok, validatePayload("ghost_math", payload).errors);
  ok("contract: an extra field (raw SMS) is refused", !validatePayload("ghost_math", Object.assign({ raw: SAMPLE_SMS }, payload)).ok);
  ok("contract: an over-long entry line is refused", !validatePayload("ghost_math", { instructions: "x", entries: ["x".repeat(91)] }).ok);
  ok("contract: cloud-ghost-math is a receipt route", RECEIPT_ROUTES.includes("cloud-ghost-math"));
  const d = await E.createDisclosure({ purpose: "ghost_math", payload });
  const text = E.serialize(d);
  ok("serialize: the outgoing text is the instructions plus the category totals", text.startsWith(G.INSTRUCTIONS) && text.includes("CATEGORY TOTALS:") && m.lines.every((l) => text.includes(l)));
  E.setPrivate("ghost_party", s.realNames());
  ok("scanner: 0 real names in the outgoing text", E.scanPrivate(text).length === 0, E.scanPrivate(text));
  ok("scanner: it would catch a real name that slipped in", E.scanPrivate(text + "\ndebit | Priya Sharma | 5 | 1 payment").length === 1);
  ok("instructions: no real name, no real amount", G.leakCheck(G.INSTRUCTIONS, entries).nameHits.length === 0 && !/\d{3,}/.test(G.INSTRUCTIONS));
  E.clearPrivate("ghost_party");
}

/* ------------------------------ purity ------------------------------ */
{
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/ghostMath.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  ok("ghostMath.js uses no fetch, document, localStorage, Date or Math.random", !/\bfetch\(|document\.|localStorage|Date\.|Math\.random/.test(src));
}

console.log("GHOST TESTS: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
