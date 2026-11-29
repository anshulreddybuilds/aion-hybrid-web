/* AION Hybrid Web - fixes from a first-time-user walk-through (29 Nov 2026). Apache-2.0.
 * Created by Anshul Reddy (idea and project owner) for #BuildHybridAI 2026.
 *
 * Run: node tests/firstuser_nov29.test.mjs
 * No browser, no network, no dependencies. Exit code 1 on any failure.
 * Each quote check runs through BOTH copies of the rules (src/caseRules.js and
 * public/case.js), and the two must agree exactly.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import * as rules from "../src/caseRules.js";
import * as G from "../src/ghostMath.js";

const here = dirname(fileURLToPath(import.meta.url));
let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed += 1; console.log("PASS " + name); }
  else { failed += 1; console.log("FAIL " + name + (detail === undefined ? "" : " :: " + JSON.stringify(detail).slice(0, 400))); }
}
function loadCaseJs() {
  const src = readFileSync(join(here, "..", "public", "case.js"), "utf8");
  const win = {};
  const doc = { readyState: "complete", getElementById: () => null, addEventListener: () => {} };
  const ctx = vm.createContext({ window: win, document: doc, navigator: {}, setTimeout, clearTimeout, console, Date, Math, JSON, Promise });
  vm.runInContext(src, ctx, { filename: "case.js" });
  return win.AionCase;
}
const AC = loadCaseJs();

function check(text, pc) {
  const q = rules.quoteFromText(text);
  const c = { id: "fu", kind: "case", inputRevision: 1,
    paragraphs: q.paragraphs.map((p, i) => ({ id: "P" + (i + 1), heading: p.heading, text: p.text, shared: true })),
    privateConstraints: pc };
  const r = rules.reconcile(c);
  ok("both copies agree: " + text.split("\n")[1].slice(0, 40), JSON.stringify(AC.reconcile(c)) === JSON.stringify(r));
  return Object.fromEntries(r.checks.map((k) => [k.id, k]));
}
const PC = { maxBudget: "Rs 5,00,000 including GST", readyBy: "2026-12-15 09:00", installationRequired: true };

/* 1. A short quote typed the way people write it. */
const short = check("Acme Screens\nPrice Rs 3,50,000 incl GST. Delivery 12 Dec. Install included. Warranty 1 year. No cancellation after order.", PC);
ok("\"Install included\" counts as installation included", short.install && short.install.status === "pass", short.install);
ok("a delivery date with no year is named as such, not \"no date\"", short.deadline && short.deadline.status === "unknown" && /has no year/.test(short.deadline.detail) && /12 Dec/.test(short.deadline.detail), short.deadline);
ok("a date with no year is never given a year by guessing", !short.deadline.deliveryRead, short.deadline);

/* 2. Other everyday ways of saying the same thing. */
ok("\"includes install\" counts as included", (check("Acme\nPrice Rs 3,00,000 incl GST. Delivery 10 December 2026. Price includes install and cabling.", PC).install || {}).status === "pass");
ok("\"Installation included\" still counts as included", (check("Acme\nPrice Rs 3,00,000 incl GST. Delivery 10 December 2026. Installation included.", PC).install || {}).status === "pass");
ok("\"Install not included\" is still excluded", (check("Acme\nPrice Rs 3,00,000 incl GST. Delivery 10 December 2026. Install not included.", PC).install || {}).status === "fail");
const full = check("Acme\nPrice Rs 3,00,000 incl GST. Delivery 10 December 2026. Installation included.", PC);
ok("a full date still passes the deadline", full.deadline && full.deadline.status === "pass", full.deadline);
const sep = check("Acme\nPrice Rs 3,00,000 incl GST. Delivery Dec 20. Installation included.", PC);
ok("\"Dec 20\" (month first, no year) is also named as having no year", sep.deadline && /has no year/.test(sep.deadline.detail), sep.deadline);
const lead = check("Acme\nPrice Rs 3,00,000 incl GST. Delivery may take 10 working days. Installation included.", PC);
ok("\"may take 10 working days\" is still a lead time, not a date", lead.deadline && /lead time/.test(lead.deadline.detail), lead.deadline);
const readyNoYear = check("Acme\nPrice Rs 3,00,000 incl GST. Delivery 10 December 2026. Installation included.", Object.assign({}, PC, { readyBy: "15 Dec" }));
ok("a ready-by date with no year asks for the year", readyNoYear.deadline && /has no year/.test(readyNoYear.deadline.detail) && /Private requirements/.test(readyNoYear.deadline.detail), readyNoYear.deadline);
ok("readDate: both copies agree on \"Delivery 12 Dec.\"", JSON.stringify(AC.readDate("Delivery 12 Dec.")) === JSON.stringify(rules.readDate("Delivery 12 Dec.")));

/* 3. Ghost-Math advice uses the same words as the screen. */
const toPeople = G.summarize(G.parseInput("Rs.5,000.00 debited from A/c XX1 to VPA bob@ybl\nRs.300.00 debited from A/c XX1 to VPA ravi@okaxis").entries);
const tips = G.localTips(toPeople).map((t) => t.text).join(" | ");
ok("the biggest-spend tip says \"money sent to people\", not \"transfers\"", /money sent to people/.test(tips) && !/\btransfers\b/.test(tips), tips);
ok("an empty month gives no \"biggest spend is none\" tip", G.localTips(G.summarize([])).every((t) => !/\bnone\b/.test(t.text)));

/* 4. Screen wording in ghost.js and the dashboard. */
const ghostSrc = readFileSync(join(here, "..", "public", "ghost.js"), "utf8");
ok("ghost.js says \"1 entry\", not \"1 entries\"", /p\.count === 1 \? " entry" : " entries"/.test(ghostSrc));
ok("ghost.js shows a plain message if the figures cannot be drawn", /could not show the figures/.test(ghostSrc));
ok("ghost.js clears the old read message when the demo starts", /caption\(1,[^\n]*\n\s*msg\("gReadMsg", ""\);/.test(ghostSrc));
const appSrc = readFileSync(join(here, "..", "public", "app.js"), "utf8");
ok("dashboard never prints \"priority undefined\"", !/- priority \$\{m\.priority\}/.test(appSrc));
const dash = readFileSync(join(here, "..", "public", "dashboard.html"), "utf8");
ok("dashboard greeting is not fixed to \"Good morning\"", !/>Good morning,</.test(dash) && /id="homeGreeting"/.test(dash));
const index = readFileSync(join(here, "..", "public", "index.html"), "utf8");
ok("no page-wide backdrop line crosses the text (the device/cloud line stays in its box)", !/gsky-line/.test(index));
ok("the first figure is always labelled Net spending", /id="kSpendL">Net spending</.test(index));

/* 5. An old cached page with this newer script reloads once instead of breaking. */
ok("ghost.js reloads once when the page HTML is older than the script", /function freshPage\(\)/.test(ghostSrc) && /"kRentL"/.test(ghostSrc) && /location\.reload\(\)/.test(ghostSrc));
const fb = JSON.parse(readFileSync(join(here, "..", "firebase.json"), "utf8"));
ok("every page is served no-cache, so a deploy reaches phones at once", fb.hosting.headers.some((h) => h.source === "**" && h.headers.some((x) => x.key === "Cache-Control" && x.value === "no-cache")));

console.log("FIRST-USER TESTS: " + passed + " passed, " + failed + " failed");
if (failed) process.exitCode = 1;
