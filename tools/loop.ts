// The weekly loop on files, for when the Worker is not deployed yet or to double-check it:
//   npm run loop -- --clicks data/clicks.csv --partner data/partner.csv --spend data/spend.csv [--rules data/rules.json]
//                   [--budget 50000 --target 150000 --ticket 100000 --cpc 9] [--out reports]
// clicks.csv is the dashboard's "Export clicks CSV". Writes reports/<date>-report.md and, when the re-fit has
// enough data, reports/<date>-rules-proposed.json. Keep real files in data/ (git-ignored), never in the repo.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_PLAN, DEFAULT_RULES, importClicksCsv, importPartner, importSpend, plan, refit, validateRules, weeklyReport, type RuleSet } from "../packages/core/src/index.ts";

const { values: a } = parseArgs({
  options: {
    clicks: { type: "string" }, partner: { type: "string" }, spend: { type: "string" }, rules: { type: "string" }, out: { type: "string", default: "reports" },
    budget: { type: "string" }, target: { type: "string" }, ticket: { type: "string" }, cpc: { type: "string" }, today: { type: "string" },
  },
});
if (!a.clicks) { console.error("usage: npm run loop -- --clicks <export.csv> [--partner <report.csv>] [--spend <meta.csv>] [--rules <rules.json>]"); process.exit(2); }

const rules: RuleSet = a.rules ? JSON.parse(readFileSync(a.rules, "utf8")) : DEFAULT_RULES;
const errs = validateRules(rules);
if (errs.length) { console.error(`rules invalid: ${errs.join("; ")}`); process.exit(1); }

const clicks = importClicksCsv(readFileSync(a.clicks, "utf8"), rules);
const partner = a.partner ? importPartner(readFileSync(a.partner, "utf8"), rules) : { rows: [], skipped: [], columns: {} };
const spend = a.spend ? importSpend(readFileSync(a.spend, "utf8")) : { rows: [], skipped: [], columns: {} };
const pl = plan({
  ...DEFAULT_PLAN,
  ...(a.budget ? { budget: Number(a.budget) } : {}), ...(a.target ? { revenueTarget: Number(a.target) } : {}),
  ...(a.ticket ? { avgTicket: Number(a.ticket) } : {}), ...(a.cpc ? { cpc: Number(a.cpc) } : {}),
}, rules);
const today = a.today ?? new Date().toISOString().slice(0, 10);
const fit = refit(clicks, partner.rows, rules, { today });
const md = weeklyReport({ clicks, outcomes: partner.rows, spend: spend.rows, plan: pl, refit: fit, adNames: Object.fromEntries(spend.rows.filter((s) => s.adName).map((s) => [s.ad, s.adName!])) });

mkdirSync(a.out!, { recursive: true });
const reportPath = join(a.out!, `${today}-report.md`);
writeFileSync(reportPath, md);
console.log(`clicks ${clicks.length} · partner rows ${partner.rows.length} (skipped ${partner.skipped.length}) · spend rows ${spend.rows.length} (skipped ${spend.skipped.length})`);
if (a.partner) console.log(`partner columns: ${JSON.stringify(partner.columns)}`);
for (const s of partner.skipped.slice(0, 5)) console.log(`  partner line ${s.line}: ${s.reason}`);
console.log(`report → ${reportPath}`);
if (fit.enough) {
  const p = join(a.out!, `${today}-rules-proposed.json`);
  writeFileSync(p, JSON.stringify(fit.proposed, null, 2) + "\n");
  console.log(`re-fit proposal → ${p} (review, then upload it in the dashboard's Rules tab)`);
} else console.log(fit.notes.join("\n"));
