// The check page's judgement: what this person can comfortably borrow, and how likely a lender is to say yes.
// The same function runs in the browser (to show the result) and in the API (which never trusts the browser).

import { emi, floorTo, pvFactor } from "./money";
import { DEFAULT_RULES, payoutFor, type RuleSet } from "./rules";
import type { Answers, Assessment, Tier } from "./types";

export const isBusiness = (w: Answers["work"]) => w === "bizF" || w === "bizI";

export function bandsFor(work: Answers["work"], r: RuleSet = DEFAULT_RULES) {
  return isBusiness(work) ? r.creditBands : r.incomeBands;
}

export function assess(a: Answers, r: RuleSet = DEFAULT_RULES): Assessment {
  const bands = bandsFor(a.work, r);
  const band = bands[Math.max(0, Math.min(bands.length - 1, a.incomeBand))];
  const emiNow = r.emiBands[Math.max(0, Math.min(r.emiBands.length - 1, a.emiBand))].value;
  const monthlyIncome = a.work === "none" ? 0 : isBusiness(a.work) ? band.value * r.businessIncomeShare : band.value;
  const low = monthlyIncome < r.lowIncome;
  const foir = low ? r.foirLow : r.foirHigh;
  const tenureMonths = low ? r.tenureLow : r.tenureHigh;
  const monthlyRate = r.annualRate / 12;
  const emiRoom = Math.max(0, foir * monthlyIncome - emiNow);
  const affordable = floorTo(emiRoom * pvFactor(monthlyRate, tenureMonths));
  const rangeHigh = affordable;
  const rangeLow = floorTo(affordable * r.rangeLowShare);
  const emiForAsk = emi(a.amount, monthlyRate, tenureMonths);
  const fits = a.amount <= affordable;
  const suggestion = !fits && affordable >= r.minLoan ? affordable : null;

  const exitReasons: string[] = [];
  let points = 0;
  const add = (p: number | "exit", why: string) => { if (p === "exit") exitReasons.push(why); else points += p; };
  add(r.points.track[a.track], "late 3 or more times in 12 months");
  add(r.points.work[a.work], "not working");
  add(r.points.incomeBand[Math.max(0, Math.min(r.points.incomeBand.length - 1, a.incomeBand))], "income below the lenders' floor");
  points += r.points.emiBand[Math.max(0, Math.min(r.points.emiBand.length - 1, a.emiBand))];
  if (fits) points += r.points.fits;

  const tier: Tier = exitReasons.length ? "X" : points >= r.tiers.A ? "A" : points >= r.tiers.B ? "B" : "C";
  const qualified = tier === "A" || tier === "B";
  const ticket = Math.max(Math.min(a.amount, Math.max(affordable, r.minLoan)), 0);
  const expectedValue = r.priorDisbursalRate[tier] * payoutFor(ticket, r);
  return { monthlyIncome, foir, tenureMonths, emiRoom, affordable, rangeLow, rangeHigh, emiForAsk, fits, suggestion, points, tier, exitReasons, qualified, expectedValue };
}

/** Answers arrive from the browser; this rejects anything that is not one of the page's own options. */
export function parseAnswers(x: unknown, r: RuleSet = DEFAULT_RULES): Answers | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const work = o.work, track = o.track;
  const amount = Number(o.amount), incomeBand = Number(o.incomeBand), emiBand = Number(o.emiBand);
  if (!["sal", "bizF", "bizI", "pro", "none"].includes(String(work))) return null;
  if (!["on", "late1", "late3", "ntc"].includes(String(track))) return null;
  if (!r.amounts.some((m) => m.value === amount)) return null;
  if (!Number.isInteger(incomeBand) || incomeBand < 0 || incomeBand >= r.incomeBands.length) return null;
  if (!Number.isInteger(emiBand) || emiBand < 0 || emiBand >= r.emiBands.length) return null;
  return { amount, work: work as Answers["work"], incomeBand, track: track as Answers["track"], emiBand };
}

/** The answer buckets the re-fit learns weights for (one key per answer value, plus "fits"). */
export function bucketsOf(a: Answers, r: RuleSet = DEFAULT_RULES): string[] {
  const s = assess(a, r);
  return [`track:${a.track}`, `work:${a.work}`, `income:${a.incomeBand}`, `emi:${a.emiBand}`, `fits:${s.fits ? 1 : 0}`];
}
