// What to do with each ad this week. Plain rules, written down, so the weekly decision is the same whoever runs it.

import type { Metrics } from "./scoreboard";

export type Action = "learning" | "pause" | "scale" | "keep";
export interface Advice { key: string; action: Action; why: string }
export interface AdviceOptions { targetRoas: number; minClicks: number; pauseSpend: number; scaleAt: number; failAt: number }

export const DEFAULT_ADVICE: AdviceOptions = { targetRoas: 3, minClicks: 300, pauseSpend: 1500, scaleAt: 1.3, failAt: 0.5 };

export function recommend(rows: Metrics[], o: AdviceOptions = DEFAULT_ADVICE): Advice[] {
  return rows.map((r) => {
    if (r.spend >= o.pauseSpend && r.offers === 0) return { key: r.key, action: "pause", why: `₹${Math.round(r.spend)} spent and no offer yet` };
    if (r.clicks < o.minClicks) return { key: r.key, action: "learning", why: `${r.clicks} clicks; judge after ${o.minClicks}` };
    if (r.spend > 0 && r.roas >= o.targetRoas * o.scaleAt) return { key: r.key, action: "scale", why: `ROAS ${r.roas.toFixed(1)}× against a ${o.targetRoas}× target: raise the budget 20% every two days` };
    if (r.spend > 0 && r.roas < o.targetRoas * o.failAt && r.clicks >= 2 * o.minClicks) return { key: r.key, action: "pause", why: `ROAS ${r.roas.toFixed(1)}× after ${r.clicks} clicks, under half the target` };
    return { key: r.key, action: "keep", why: r.spend > 0 ? `ROAS ${r.roas.toFixed(1)}×` : "no spend matched yet" };
  });
}
