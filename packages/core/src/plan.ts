// The month's economics: what ₹X of spend has to produce to return ₹Y, and how far along we are.
// The dashboard's "target vs actual" and the weekly report both read this; nothing else re-derives it.

import { payoutFor, type RuleSet } from "./rules";
import type { Metrics } from "./scoreboard";

export interface PlanInput { budget: number; revenueTarget: number; avgTicket: number; cpc: number; days: number }

export const DEFAULT_PLAN: PlanInput = { budget: 50000, revenueTarget: 150000, avgTicket: 100000, cpc: 9, days: 30 };

export interface Plan extends PlanInput {
  payoutPerDisbursal: number;
  disbursalsNeeded: number;
  clicksBought: number;
  disbursalRateNeeded: number; // disbursals per click the plan needs
  maxCostPerDisbursal: number; // what a disbursal may cost and still hit the target ROAS
  targetRoas: number;
  dailyBudget: number;
}

export function plan(p: PlanInput, r: RuleSet): Plan {
  const payoutPerDisbursal = payoutFor(p.avgTicket, r);
  const disbursalsNeeded = Math.ceil(p.revenueTarget / payoutPerDisbursal);
  const clicksBought = Math.floor(p.budget / p.cpc);
  return {
    ...p, payoutPerDisbursal, disbursalsNeeded, clicksBought,
    disbursalRateNeeded: clicksBought ? disbursalsNeeded / clicksBought : 0,
    maxCostPerDisbursal: p.budget / disbursalsNeeded,
    targetRoas: p.revenueTarget / p.budget,
    dailyBudget: Math.round(p.budget / p.days),
  };
}

export interface Pace { spend: number; revenue: number; disbursals: number; roas: number; spendShare: number; revenueShare: number; projectedRevenue: number; onTrack: boolean }

/** Where the month stands against the plan, from the scoreboard totals. */
export function pace(t: Metrics, pl: Plan): Pace {
  const spendShare = pl.budget ? t.spend / pl.budget : 0;
  const revenueShare = pl.revenueTarget ? t.revenue / pl.revenueTarget : 0;
  const projectedRevenue = t.spend > 0 ? (t.revenue / t.spend) * pl.budget : 0;
  return { spend: t.spend, revenue: t.revenue, disbursals: t.disbursals, roas: t.roas, spendShare, revenueShare, projectedRevenue, onTrack: projectedRevenue >= pl.revenueTarget };
}
