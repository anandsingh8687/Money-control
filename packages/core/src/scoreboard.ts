// The join and the scoreboard: clicks (ours) + outcomes (partner) + spend (Meta), grouped by any key.
// Every derived figure is computed here once; the dashboard, the CLI and the weekly report only display it.

import type { Click, Outcome, Spend } from "./types";

export interface Row {
  key: string;
  clicks: number; // all clicks we logged (page and direct arms)
  direct: number; // of which sent straight to the partner
  completed: number; // reached the result screen (page arm)
  qualified: number;
  handedOff: number; // reached the partner from the page, plus every direct click
  started: number; // appear in the partner's report at all
  offers: number; // offer or disbursed
  disbursals: number;
  rejected: number;
  disbursedAmount: number;
  revenue: number;
  spend: number;
  impressions: number;
  metaClicks: number;
}

export interface Metrics extends Row {
  completionRate: number; // completed / page-arm clicks
  qualifiedRate: number; // qualified / completed
  offerRate: number; // offers / handed off
  disbursalRate: number; // disbursals / clicks
  revenuePerClick: number;
  roas: number; // revenue / spend (0 when no spend)
  costPerDisbursal: number; // spend / disbursals (Infinity when none)
  cpc: number; // spend / our clicks
}

const empty = (key: string): Row => ({ key, clicks: 0, direct: 0, completed: 0, qualified: 0, handedOff: 0, started: 0, offers: 0, disbursals: 0, rejected: 0, disbursedAmount: 0, revenue: 0, spend: 0, impressions: 0, metaClicks: 0 });

export function withMetrics(r: Row): Metrics {
  const page = r.clicks - r.direct;
  const d = (a: number, b: number) => (b > 0 ? a / b : 0);
  return {
    ...r,
    completionRate: d(r.completed, page), qualifiedRate: d(r.qualified, r.completed), offerRate: d(r.offers, r.handedOff),
    disbursalRate: d(r.disbursals, r.clicks), revenuePerClick: d(r.revenue, r.clicks), roas: d(r.revenue, r.spend),
    costPerDisbursal: r.disbursals > 0 ? r.spend / r.disbursals : Infinity, cpc: d(r.spend, r.clicks),
  };
}

export interface Joined { click: Click; outcome?: Outcome }

export function join(clicks: Click[], outcomes: Outcome[]): { joined: Joined[]; unmatched: Outcome[] } {
  const bySub = new Map(outcomes.map((o) => [o.subId, o]));
  const seen = new Set<string>();
  const joined = clicks.map((c) => { const o = bySub.get(c.subId); if (o) seen.add(c.subId); return { click: c, outcome: o }; });
  return { joined, unmatched: outcomes.filter((o) => !seen.has(o.subId)) };
}

export function scoreboard(
  clicks: Click[], outcomes: Outcome[], spend: Spend[],
  keyOf: (c: Click) => string, spendKeyOf?: (s: Spend) => string,
): Metrics[] {
  const rows = new Map<string, Row>();
  const get = (k: string) => { let r = rows.get(k); if (!r) { r = empty(k); rows.set(k, r); } return r; };
  for (const { click: c, outcome: o } of join(clicks, outcomes).joined) {
    const r = get(keyOf(c));
    r.clicks++;
    if (c.arm === "direct") { r.direct++; r.handedOff++; }
    else { if (c.completed) r.completed++; if (c.qualified) r.qualified++; if (c.handedOff) r.handedOff++; }
    if (o) {
      r.started++;
      if (o.stage === "offer" || o.stage === "disbursed") r.offers++;
      if (o.stage === "rejected") r.rejected++;
      if (o.stage === "disbursed") { r.disbursals++; r.disbursedAmount += o.amount; r.revenue += o.payout; }
    }
  }
  if (spendKeyOf) for (const s of spend) { const r = get(spendKeyOf(s)); r.spend += s.spend; r.impressions += s.impressions; r.metaClicks += s.clicks; }
  return [...rows.values()].map(withMetrics).sort((a, b) => b.revenue - a.revenue || b.clicks - a.clicks);
}

export function totals(rows: Metrics[], key = "total"): Metrics {
  const t = empty(key);
  for (const r of rows) for (const k of Object.keys(t) as (keyof Row)[]) if (k !== "key") (t[k] as number) += r[k] as number;
  return withMetrics(t);
}

export const byAd = (c: Click) => c.ad || "(no ad)";
export const byAdSpend = (s: Spend) => s.ad;
export const byTier = (c: Click) => (c.arm === "direct" ? "direct" : c.tier ?? "(no answers)");
export const byArm = (c: Click) => c.arm;
export const byDay = (c: Click) => new Date(c.ts + 5.5 * 3600e3).toISOString().slice(0, 10); // IST date
