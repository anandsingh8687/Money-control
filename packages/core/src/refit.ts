// The weekly re-fit: which answers actually led to disbursals, turned back into points and tier cuts.
// It proposes a new RuleSet; the owner (or AUTO_APPLY_WEIGHTS) applies it. Exits are policy and are never
// re-fitted away.

import { assess, bucketsOf } from "./eligibility";
import type { RuleSet } from "./rules";
import type { Click, Outcome, Track, Work } from "./types";

export interface BucketFit { bucket: string; n: number; d: number; rate: number; smoothed: number; lift: number; points: number }
export interface RefitResult { enough: boolean; base: number; n: number; d: number; buckets: BucketFit[]; proposed: RuleSet; notes: string[] }

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function refit(clicks: Click[], outcomes: Outcome[], rules: RuleSet, opts: { k?: number; minN?: number; minD?: number; today?: string } = {}): RefitResult {
  const k = opts.k ?? 50, minN = opts.minN ?? 200, minD = opts.minD ?? 10;
  const disbursed = new Set(outcomes.filter((o) => o.stage === "disbursed").map((o) => o.subId));
  const pool = clicks.filter((c) => c.arm === "page" && c.handedOff && c.answers);
  const n = pool.length, d = pool.filter((c) => disbursed.has(c.subId)).length;
  const base = n ? d / n : 0;
  const notes: string[] = [];
  const proposed: RuleSet = structuredClone(rules);
  if (n < minN || d < minD) {
    notes.push(`Not enough outcomes to re-fit yet: ${n} hand-offs with answers and ${d} disbursals (need ${minN} and ${minD}). Rules unchanged.`);
    return { enough: false, base, n, d, buckets: [], proposed, notes };
  }
  const counts = new Map<string, { n: number; d: number }>();
  for (const c of pool) {
    const hit = disbursed.has(c.subId);
    for (const b of bucketsOf(c.answers!, rules)) {
      const x = counts.get(b) ?? { n: 0, d: 0 };
      x.n++; if (hit) x.d++;
      counts.set(b, x);
    }
  }
  const buckets: BucketFit[] = [...counts.entries()].map(([bucket, x]) => {
    const smoothed = (x.d + k * base) / (x.n + k);
    const lift = smoothed / base;
    return { bucket, n: x.n, d: x.d, rate: x.d / x.n, smoothed, lift, points: clamp(Math.round(1.5 * Math.log2(lift)), -3, 4) };
  }).sort((a, b) => a.bucket.localeCompare(b.bucket));
  const pts = (b: string) => buckets.find((x) => x.bucket === b)?.points;
  for (const t of ["on", "ntc", "late1"] as Track[]) { const p = pts(`track:${t}`); if (p !== undefined) proposed.points.track[t] = p; }
  for (const w of ["sal", "pro", "bizF", "bizI"] as Work[]) { const p = pts(`work:${w}`); if (p !== undefined) proposed.points.work[w] = p; }
  proposed.points.incomeBand = proposed.points.incomeBand.map((v, i) => (v === "exit" ? v : pts(`income:${i}`) ?? v));
  proposed.points.emiBand = proposed.points.emiBand.map((v, i) => pts(`emi:${i}`) ?? v);
  const f1 = pts("fits:1"), f0 = pts("fits:0");
  if (f1 !== undefined && f0 !== undefined) proposed.points.fits = clamp(f1 - f0, 0, 3);

  // tier cuts: A is the top 30% of the qualified traffic under the new points, B the next 45%
  const scores = pool.map((c) => assess(c.answers!, proposed)).filter((s) => s.tier !== "X").map((s) => s.points).sort((a, b) => a - b);
  if (scores.length >= 50) {
    const q = (p: number) => scores[Math.min(scores.length - 1, Math.floor(p * scores.length))];
    let A = q(0.7), B = q(0.25);
    if (A <= B) A = B + 1;
    proposed.tiers = { A, B };
  }
  // tier priors from what each tier actually did
  for (const t of ["A", "B", "C"] as const) {
    const inT = pool.filter((c) => assess(c.answers!, proposed).tier === t);
    const dt = inT.filter((c) => disbursed.has(c.subId)).length;
    proposed.priorDisbursalRate[t] = (dt + k * base) / (inT.length + k);
  }
  proposed.version = `${opts.today ?? new Date().toISOString().slice(0, 10)}.refit`;
  notes.push(`Re-fitted on ${n} hand-offs and ${d} disbursals (base rate ${(base * 100).toFixed(2)}%). Tier cuts A ≥ ${proposed.tiers.A}, B ≥ ${proposed.tiers.B}.`);
  return { enough: true, base, n, d, buckets, proposed, notes };
}
