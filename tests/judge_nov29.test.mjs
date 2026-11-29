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

console.log(`JUDGE TESTS: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
