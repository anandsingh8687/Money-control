// Synthetic data: clicks, partner outcomes and Meta spend that behave like the real thing, from a seed.
// Used by the demo, the dashboard before launch and the tests. Every row it makes is fake and its sub_ids are
// marked by the seed; none of it is derived from any real person.

import { assess } from "./eligibility";
import { payoutFor, DEFAULT_RULES, type RuleSet } from "./rules";
import type { Answers, Click, Outcome, Spend, Track, Work } from "./types";

/** mulberry32: small, fast, good enough for fake data. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of items) { x -= w; if (x <= 0) return v; }
  return items[items.length - 1][0];
}

const ALPHA = "0123456789abcdefghijkmnpqrstuvwxyz";
function subIdFrom(r: () => number) { let s = "pc_"; for (let i = 0; i < 10; i++) s += ALPHA[Math.floor(r() * ALPHA.length)]; return s; }

export interface SyntheticAd { id: string; name: string; adset: string; campaign: string; quality: number; cpc: number; segment: "sal" | "biz" }

/** Ten ads named as the real ones will be, each with a hidden quality the loop should discover. */
export const SYNTHETIC_ADS: SyntheticAd[] = [
  ["month_end", 1.3, 9, "sal"], ["card_due", 1.1, 10, "sal"], ["school_fees", 1.0, 8, "sal"], ["wedding", 0.8, 7, "sal"],
  ["hospital", 1.2, 11, "sal"], ["season_stock", 1.0, 8, "biz"], ["emi_calc", 1.4, 9, "sal"], ["bank_no", 0.6, 7, "biz"],
  ["agent_fee", 0.9, 8, "biz"], ["ask_vs_get", 1.2, 10, "biz"],
].map(([angle, quality, cpc, segment], i) => ({
  id: String(120200000000000 + i * 1111),
  name: `meta_stpl_${segment}_${angle}_reel_v1`,
  adset: segment === "sal" ? "120210000000001" : "120210000000002",
  campaign: "120220000000001",
  quality: quality as number, cpc: cpc as number, segment: segment as "sal" | "biz",
}));

export interface SyntheticData { clicks: Click[]; outcomes: Outcome[]; spend: Spend[]; ads: SyntheticAd[] }

export function synthetic(o: { seed?: number; clicks?: number; days?: number; startMs?: number; rules?: RuleSet } = {}): SyntheticData {
  const r = rng(o.seed ?? 42);
  const rules = o.rules ?? DEFAULT_RULES;
  const total = o.clicks ?? 6000, days = o.days ?? 28;
  const start = o.startMs ?? Date.UTC(2026, 10, 1);
  const clicks: Click[] = [], outcomes: Outcome[] = [];
  const adClicks = new Map<string, number>();
  for (let i = 0; i < total; i++) {
    const ad = pick(r, SYNTHETIC_ADS.map((a) => [a, 1] as [SyntheticAd, number]));
    adClicks.set(ad.id, (adClicks.get(ad.id) ?? 0) + 1);
    const ts = start + Math.floor(r() * days * 86400e3);
    const subId = subIdFrom(r);
    const arm = r() < rules.directShare ? "direct" : "page";
    const work: Work = ad.segment === "sal"
      ? pick(r, [["sal", 70], ["pro", 6], ["bizF", 8], ["bizI", 8], ["none", 8]])
      : pick(r, [["bizF", 40], ["bizI", 35], ["sal", 15], ["pro", 4], ["none", 6]]);
    const track: Track = pick(r, [["on", 46], ["ntc", 22], ["late1", 22], ["late3", 10]]);
    const answers: Answers = {
      amount: pick(r, rules.amounts.map((m, k) => [m.value, [14, 18, 24, 18, 14, 12][k] ?? 10] as [number, number])),
      work, track,
      incomeBand: pick(r, [[0, 14], [1, 30], [2, 32], [3, 16], [4, 8]]),
      emiBand: pick(r, [[0, 45], [1, 25], [2, 20], [3, 10]]),
    };
    const base: Click = { subId, ts, arm, campaign: ad.campaign, adset: ad.adset, ad: ad.id, completed: false, qualified: false, handedOff: false };
    let pDisb: number;
    if (arm === "direct") {
      base.handedOff = true;
      pDisb = 0.006 * ad.quality;
    } else {
      base.completed = r() < 0.62;
      if (!base.completed) { clicks.push(base); continue; }
      const s = assess(answers, rules);
      base.answers = answers; base.tier = s.tier; base.qualified = s.qualified;
      base.handedOff = r() < (s.tier === "X" ? 0.25 : s.tier === "C" ? 0.55 : 0.72);
      // the truth the re-fit should find: credit track and income matter most, then work, then the ask fitting
      const trackF = { on: 2.2, ntc: 1.0, late1: 0.45, late3: 0.08 }[track];
      const workF = { sal: 1.6, pro: 1.6, bizF: 1.1, bizI: 0.5, none: 0.05 }[work];
      const incF = [0.1, 0.7, 1.3, 1.7, 1.8][answers.incomeBand];
      const emiF = [1.2, 1.0, 0.8, 0.6][answers.emiBand];
      pDisb = 0.0075 * trackF * workF * incF * emiF * (s.fits ? 1.3 : 0.8) * ad.quality;
    }
    clicks.push(base);
    if (!base.handedOff) continue;
    const started = r() < 0.55;
    if (!started) continue;
    const pStart = Math.min(0.95, pDisb / 0.55);
    const x = r();
    const ask = base.answers ? Math.min(base.answers.amount, Math.max(assess(base.answers, rules).affordable, 30000)) : 75000;
    const amount = Math.max(25000, Math.round((ask * (0.5 + r() * 0.6)) / 1000) * 1000);
    if (x < pStart) outcomes.push({ subId, stage: "disbursed", amount, payout: payoutFor(amount, rules), date: new Date(ts + (2 + r() * 9) * 86400e3).toISOString().slice(0, 10) });
    else if (x < pStart * 2.2) outcomes.push({ subId, stage: "offer", amount, payout: 0 });
    else if (x < 0.7) outcomes.push({ subId, stage: "rejected", amount: 0, payout: 0 });
    else outcomes.push({ subId, stage: "started", amount: 0, payout: 0 });
  }
  const spend: Spend[] = SYNTHETIC_ADS.map((ad) => {
    const c = adClicks.get(ad.id) ?? 0;
    const metaClicks = Math.round(c * 1.18); // Meta counts more link clicks than land
    return { ad: ad.id, adName: ad.name, adset: ad.adset, campaign: ad.campaign, spend: Math.round(metaClicks * ad.cpc), impressions: Math.round(metaClicks / 0.011), clicks: metaClicks };
  });
  return { clicks, outcomes, spend, ads: SYNTHETIC_ADS };
}

/** The partner report the synthetic outcomes would arrive as, with the partner's own column names. */
export function syntheticPartnerCsv(outcomes: Outcome[]): string {
  const status = { started: "Application Started", offer: "Offer Generated", disbursed: "Disbursed", rejected: "Rejected", unknown: "Unknown" };
  const lines = ["Sub ID,Lead Status,Loan Amount,Disbursal Date,Payout (INR)"];
  for (const o of outcomes) lines.push([o.subId, status[o.stage], o.amount || "", o.date ?? "", o.stage === "disbursed" ? o.payout : ""].join(","));
  return lines.join("\n") + "\n";
}

/** The Meta Ads Manager export the synthetic spend would arrive as. */
export function syntheticSpendCsv(spend: Spend[]): string {
  const lines = ["Ad ID,Ad name,Ad set ID,Campaign ID,Amount spent (INR),Impressions,Link clicks"];
  for (const s of spend) lines.push([s.ad, s.adName ?? "", s.adset ?? "", s.campaign ?? "", s.spend, s.impressions, s.clicks].join(","));
  return lines.join("\n") + "\n";
}
