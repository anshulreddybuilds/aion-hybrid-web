// Checks for the 29 Nov judge-style review: plain wording a judge sees,
// no private notes on main, Nano missing is not "critical".
import { readFileSync, existsSync } from "node:fs";

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

const app = read("public/app.js");
const dash = read("public/dashboard.html");
const stage = read("public/stage.js");
const cas = read("public/case.js");
const readme = read("README.md");
const claude = read("CLAUDE.md");

// 1. No Gemini Nano is not critical.
ok(/const anyCritical =\s*\n\s*architecture\.some\(\(e\) => !isNano\(e\) && e\.status !== "online"\)/.test(app), "Nano left out of the critical check");
ok(app.includes("cloud route active (no Gemini Nano on this computer)"), "calm line when Nano is missing");
// Same logic, run on sample data.
const isNano = (e) => /on-device model|nano/i.test(String(e.name || "") + " " + String(e.module || ""));
const arch = [
  { name: "Hybrid AI Router", module: "firebase/ai", status: "online" },
  { name: "On-device model", module: "Chrome Prompt API (Gemini Nano)", status: "unavailable" },
  { name: "Memory Engine", module: "IndexedDB", status: "online" },
];
ok(!arch.some((e) => !isNano(e) && e.status !== "online"), "sample: no Nano is not critical");
ok(arch.some((e) => isNano(e) && e.status !== "online"), "sample: no Nano is noticed");
ok([{ name: "App Check", module: "firebase/app-check", status: "unavailable" }].some((e) => !isNano(e) && e.status !== "online"), "sample: App Check down is still critical");

const sa = read("public/standalone.js");
ok(sa.includes('severity: H.nano === "ready" || navigator.onLine ? "OK" : "WARN"') && sa.includes("Not on this computer, so questions use the cloud route."), "Guardian: no Nano is OK while online");

// 2. Header link says where it goes.
ok(!dash.includes("BORDER INSTRUMENT"), "old Border Instrument link name gone");
ok(dash.includes(">OPEN GHOST-MATH</a>"), "link says Open Ghost-Math");

// 3. No leftover private-project text in what the dashboard shows.
for (const s of ["T-178 Phase", "T-212 Phase", "aion/graph/engine.py", "ADR 0002", "read ALERT until 8 Sep 2026", "v0.4 gate walk"]) ok(!dash.includes(s), "dashboard text gone: " + s);
ok(/function renderGateChips\(container, gates\) \{\s*\n\s*if \(!container\) return;/.test(app), "gate chips skip a missing box");

// 4. Third sample is "Scam call", not "Scam call call".
ok(stage.includes('scam: "Scam"') && stage.includes('p.kind === "scam" ? "call" : "quote"'), "scam tab reads Scam call once");

// 5. The case box fits a scam case.
ok(cas.includes('c.caseKind === "scam" ? "Add what the caller said" : "Add a supplier quote"'), "scam case box title");
ok(cas.includes('"Paste what the caller said here"'), "scam case placeholder");

// 6. README up to date.
ok(readme.includes("| 71/71 |") && readme.includes("89, 277, 101, 23") && readme.includes("33/33, 29/29"), "README test counts");
ok(readme.includes("Gemini Nano answered on this page on a friend's desktop PC") && !readme.includes("a test on another PC is planned"), "README Nano line");

// 7. Internal notes off main, no personal path.
ok(!existsSync(new URL("../HANDOFF.md", import.meta.url)), "HANDOFF.md moved off main");
ok(!/sneha/i.test(claude) && claude.includes("`notes` branch"), "CLAUDE.md has no personal path and points to the notes branch");

// ---- Audit of the phone test (29 Nov) ----
const g = await import("../src/ghostMath.js");
const month = [
  "Rs.2,100.00 debited from A/c XX4821 on 10-11-26 to VPA foodcorner@ybl (UPI Ref 331200000777). Dinner",
  "Sent Rs.1,200.00 From HDFC Bank A/C *4821 To Kavita Shah On 09/11/26 Ref 331200000333",
  "Rs.5,000.00 withdrawn at ATM HDFC0001234 from A/c XX4821 on 15-11-26. Avl Bal Rs 40,000",
  "Rs.24,000.00 debited from A/c XX4821 on 02-11-26 to VPA rameshkumar@okaxis (UPI Ref 331245678901). Rent Nov.",
  "ICICI Bank Acct XX4821 debited for Rs 12,450.00 on 05-Nov-26; HDFC LTD credited. Home loan EMI. UPI:331298765432",
  "Your A/c XX4821 is credited with Rs 85,000.00 on 01-11-26 by NEFT from ACME TECHNOLOGIES PVT LTD.",
].join("\n");
const parsed = g.parseInput(month);
const cat = (amt) => (parsed.entries.find((e) => e.amount === amt) || {}).category;
ok(cat(2100) === "food", "foodcorner dinner goes to food, not to people");
ok(cat(1200) === "transfers", "Kavita Shah stays under To people");
ok(cat(5000) === "cash", "ATM withdrawal is Cash withdrawn, not Other");
ok(g.categorize("to VPA rameshkumar@okaxis", "debit", "person") === "transfers", "a person's handle is still To people");
const tips = g.localTips(g.summarize(parsed.entries));
ok(tips.some((x) => /What-if/.test(x.text) && /only changes through your lender/.test(x.text)), "EMI tip is a what-if, through the lender");
ok(!tips.some((x) => /would free/.test(x.text)), "no tip promises money freed");
ok(/An EMI cannot simply be cut/.test(g.INSTRUCTIONS), "Gemini told an EMI cannot simply be cut");
const gjs = read("public/ghost.js");
ok(gjs.includes('cash: "Cash withdrawn"'), "Cash withdrawn label on screen");
ok(gjs.includes("Spending here means all money going out except savings."), "says what spending includes");
ok(gjs.includes("Each saving is a what-if worked out from your numbers, not a promise."), "what-if note under tips");
ok(gjs.includes("Your verified spending here is ") && gjs.includes("stayed on this device"), "two spending totals and the gap explained");
ok(gjs.includes('" points. Spend Gemini was shown ("'), "the % check says what it compared");
ok(gjs.includes("What the cloud can still work out:") && gjs.includes("What it never gets:"), "privacy line: what is inferable and what is hidden");

// The body that really leaves holds exactly the shown text, and no real name, amount, account or factor.
globalThis.window = globalThis.window || {};
const seen = [];
window.fetch = async (url, init) => { seen.push(String(init && init.body || "")); return { ok: true }; };
const E = await import("../src/egress.js");
E.installOutboundMonitor();
const session = g.createSession();
const masked = session.mask(parsed.entries);
const d = await E.createDisclosure({ purpose: "ghost_math", payload: g.buildPayload(masked.lines) });
await E.approve(d, "test");
const shown = E.serialize(d);
E.markSent(d, { route: "prefer_in_cloud", bytes: shown.length });
await window.fetch("https://firebasevertexai.googleapis.com/v1beta/x:generateContent", { method: "POST", body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: shown }] }] }) });
const obs = E.observation(d.requestId, { withBodies: true });
ok(obs.bodyObserved && obs.observedChars === shown.length, "the real request body holds exactly the shown text");
const body = (obs.texts || []).join("\n");
const leak = g.leakCheck(body, parsed.entries);
ok(leak.nameHits.length === 0 && leak.namesChecked > 0, "no real name in the real body");
for (const s of ["24000", "24,000", "12450", "85000", "2100", "XX4821", "331245678901", "Kavita", "foodcorner", "rameshkumar", "ACME"]) ok(!body.includes(s), "not in the real body: " + s);
const k = 1 / session.unscale(1);
ok(!body.includes(String(k)) && !body.includes(k.toFixed(4)), "the secret factor is not in the body");

console.log(`JUDGE TESTS: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
