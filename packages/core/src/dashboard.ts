// Everything the admin dashboard shows, computed in one call. The Worker serves it from the database; the
// demo dashboard computes it in the browser from synthetic data. Same function, same numbers.

import { bucketsOf } from "./eligibility";
import { pace, type Pace, type Plan } from "./plan";
import { recommend, DEFAULT_ADVICE, type Advice } from "./recommend";
import type { RefitResult } from "./refit";
import { weeklyReport } from "./report";
import type { RuleSet } from "./rules";
import { byAd, byAdSpend, byArm, byDay, byTier, join, scoreboard, totals, withMetrics, type Metrics, type Row } from "./scoreboard";
import type { Click, Outcome, Spend } from "./types";

export interface DashboardInput {
  clicks: Click[]; outcomes: Outcome[]; spend: Spend[]; rules: RuleSet; plan: Plan;
  adNames?: Record<string, string>; refit?: RefitResult; capiPending?: number; generatedAt?: string;
  settings?: Record<string, boolean>; rulesHistory?: { version: string; createdAt: string; active: boolean }[];
}

export interface DashboardData {
  generatedAt: string;
  plan: Plan;
  pace: Pace;
  totals: Metrics;
  days: Metrics[];
  arms: Metrics[];
  ads: (Metrics & { name: string; advice: Advice })[];
  tiers: Metrics[];
  buckets: Metrics[];
  unmatched: number;
  report: string;
  rules: RuleSet;
  rulesHistory: { version: string; createdAt: string; active: boolean }[];
  refit?: RefitResult;
  settings: Record<string, boolean>;
  capiPending: number;
}

/** A scoreboard where one click can count towards several keys (answer buckets). */
export function multiScoreboard(clicks: Click[], outcomes: Outcome[], keysOf: (c: Click) => string[]): Metrics[] {
  const rows = new Map<string, Click[]>();
  for (const c of clicks) for (const k of keysOf(c)) { const l = rows.get(k) ?? []; l.push(c); rows.set(k, l); }
  return [...rows.entries()].map(([k, cs]) => ({ ...scoreboard(cs, outcomes, [], () => k)[0], key: k })).sort((a, b) => a.key.localeCompare(b.key));
}

export function buildDashboard(x: DashboardInput): DashboardData {
  const generatedAt = x.generatedAt ?? new Date().toISOString();
  const ads = scoreboard(x.clicks, x.outcomes, x.spend, byAd, byAdSpend);
  const t = totals(ads);
  const advice = new Map(recommend(ads, { ...DEFAULT_ADVICE, targetRoas: x.plan.targetRoas }).map((a) => [a.key, a]));
  const names = x.adNames ?? {};
  for (const s of x.spend) if (s.adName && !names[s.ad]) names[s.ad] = s.adName;
  const days = scoreboard(x.clicks, x.outcomes, [], byDay).sort((a, b) => a.key.localeCompare(b.key));
  return {
    generatedAt,
    plan: x.plan,
    pace: pace(t, x.plan),
    totals: t,
    days,
    arms: scoreboard(x.clicks, x.outcomes, [], byArm),
    ads: ads.map((r) => ({ ...r, name: names[r.key] ?? r.key, advice: advice.get(r.key)! })),
    tiers: scoreboard(x.clicks, x.outcomes, [], byTier).sort((a, b) => a.key.localeCompare(b.key)),
    buckets: multiScoreboard(x.clicks.filter((c) => c.answers), x.outcomes, (c) => bucketsOf(c.answers!, x.rules)),
    unmatched: join(x.clicks, x.outcomes).unmatched.length,
    report: weeklyReport({ clicks: x.clicks, outcomes: x.outcomes, spend: x.spend, plan: x.plan, refit: x.refit, adNames: names, capiPending: x.capiPending, generatedAt: generatedAt.slice(0, 16).replace("T", " ") }),
    rules: x.rules,
    rulesHistory: x.rulesHistory ?? [{ version: x.rules.version, createdAt: generatedAt, active: true }],
    refit: x.refit,
    settings: x.settings ?? {},
    capiPending: x.capiPending ?? 0,
  };
}

export { withMetrics, type Row };
