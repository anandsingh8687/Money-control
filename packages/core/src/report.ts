// The weekly report, as markdown. The cron stores it, the dashboard shows it, the CLI prints it: one writer.

import { inr, lakh } from "./money";
import { pace, type Plan } from "./plan";
import { recommend, type AdviceOptions, DEFAULT_ADVICE } from "./recommend";
import type { RefitResult } from "./refit";
import { byAd, byAdSpend, byTier, join, scoreboard, totals, type Metrics } from "./scoreboard";
import type { Click, Outcome, Spend } from "./types";

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const money = (x: number) => (Number.isFinite(x) ? inr(x) : "—");

export interface ReportInput {
  title?: string; clicks: Click[]; outcomes: Outcome[]; spend: Spend[]; plan: Plan; refit?: RefitResult;
  adNames?: Record<string, string>; advice?: AdviceOptions; capiPending?: number; generatedAt?: string;
}

export function weeklyReport(x: ReportInput): string {
  const ads = scoreboard(x.clicks, x.outcomes, x.spend, byAd, byAdSpend);
  const t = totals(ads);
  const p = pace(t, x.plan);
  const tiers = scoreboard(x.clicks, x.outcomes, [], byTier);
  const advice = new Map(recommend(ads, x.advice ?? { ...DEFAULT_ADVICE, targetRoas: x.plan.targetRoas }).map((a) => [a.key, a]));
  const { unmatched } = join(x.clicks, x.outcomes);
  const name = (k: string) => x.adNames?.[k] ?? k;
  const L: string[] = [];
  L.push(`# ${x.title ?? "Weekly report"}`, "", `_Generated ${x.generatedAt ?? new Date().toISOString().slice(0, 16).replace("T", " ")} UTC._`, "");
  L.push("## Where the month stands", "");
  L.push(`| | Plan | Actual |`, `|---|---:|---:|`);
  L.push(`| Spend | ${money(x.plan.budget)} | ${money(p.spend)} (${pct(p.spendShare, 0)}) |`);
  L.push(`| Revenue | ${money(x.plan.revenueTarget)} | ${money(p.revenue)} (${pct(p.revenueShare, 0)}) |`);
  L.push(`| Disbursals | ${x.plan.disbursalsNeeded} | ${p.disbursals} |`);
  L.push(`| ROAS | ${x.plan.targetRoas.toFixed(1)}× | ${p.roas.toFixed(2)}× |`);
  L.push(`| Cost per disbursal | ≤ ${money(x.plan.maxCostPerDisbursal)} | ${money(t.costPerDisbursal)} |`, "");
  L.push(p.spend > 0
    ? `At this rate the full budget returns **${lakh(Math.round(p.projectedRevenue))}**, ${p.onTrack ? "on track for" : "short of"} the ${lakh(x.plan.revenueTarget)} target.`
    : "No spend matched yet: upload the Meta export to see pace.", "");
  L.push("## Funnel", "");
  L.push(`${t.clicks} clicks (${t.direct} direct-link control) → ${t.completed} finished the check → ${t.qualified} qualified → ${t.handedOff} reached the partner → ${t.started} started → ${t.offers} offers → **${t.disbursals} disbursals** (${money(t.disbursedAmount)} disbursed, ${money(t.revenue)} earned).`, "");
  L.push("## Ads", "", "| Ad | Clicks | Spend | Disb. | Revenue | ROAS | Rev/click | Action |", "|---|---:|---:|---:|---:|---:|---:|---|");
  for (const r of ads) {
    const a = advice.get(r.key);
    L.push(`| ${name(r.key)} | ${r.clicks} | ${money(r.spend)} | ${r.disbursals} | ${money(r.revenue)} | ${r.spend ? r.roas.toFixed(2) + "×" : "—"} | ${money(r.revenuePerClick)} | **${a?.action}** — ${a?.why} |`);
  }
  L.push("", "## Profiles (tiers)", "", "| Tier | Clicks | Reached partner | Offers | Disb. | Disb./hand-off |", "|---|---:|---:|---:|---:|---:|");
  for (const r of [...tiers].sort((a, b) => a.key.localeCompare(b.key))) L.push(`| ${r.key} | ${r.clicks} | ${r.handedOff} | ${r.offers} | ${r.disbursals} | ${pct(r.handedOff ? r.disbursals / r.handedOff : 0, 2)} |`);
  L.push("", "## Page versus direct link", "");
  const arms = scoreboard(x.clicks, x.outcomes, [], (c) => c.arm);
  const pg = arms.find((a) => a.key === "page"), dr = arms.find((a) => a.key === "direct");
  if (pg && dr && dr.clicks) {
    const lift = dr.revenuePerClick > 0 ? pg.revenuePerClick / dr.revenuePerClick : Infinity;
    L.push(`Revenue per click: check page ${money(pg.revenuePerClick)}, direct link ${money(dr.revenuePerClick)}${Number.isFinite(lift) ? ` (${lift.toFixed(2)}×)` : ""}. ${dr.clicks < 300 ? "The direct arm has under 300 clicks; read this as early." : ""}`);
  } else L.push("No direct-link clicks yet.");
  L.push("", "## Re-fit", "");
  if (x.refit) { for (const n of x.refit.notes) L.push(`- ${n}`); if (x.refit.enough) {
    L.push("", "| Answer | Hand-offs | Disb. | Smoothed rate | Lift | Points |", "|---|---:|---:|---:|---:|---:|");
    for (const b of x.refit.buckets) L.push(`| ${b.bucket} | ${b.n} | ${b.d} | ${pct(b.smoothed, 2)} | ${b.lift.toFixed(2)} | ${b.points} |`);
  } } else L.push("- Not run.");
  L.push("", "## Housekeeping", "");
  L.push(`- Partner rows with no matching click: ${unmatched.length}${unmatched.length ? " (check that the partner passes sub_id through)" : ""}.`);
  if (x.capiPending !== undefined) L.push(`- Disbursals waiting to be sent to Meta: ${x.capiPending}.`);
  return L.join("\n") + "\n";
}

export type { Metrics };
