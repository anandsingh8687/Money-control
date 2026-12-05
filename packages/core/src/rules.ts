// Every rule value in one place. The page, the API, the reports and the re-fit read from here; a change is a
// new RuleSet version (stored in the database by the admin API), never an edit scattered through the code.
//
// Starting weights come from an internal analysis of past loan files (which signals separate an approval from
// a rejection, by how much). They are re-fitted weekly against the partner's real outcomes; see refit.ts.

import type { Track, Work } from "./types";

export interface Band {
  label: string; // shown on the page (Hinglish)
  labelEn: string;
  value: number; // representative monthly rupees used in the arithmetic
}

export interface RuleSet {
  version: string;
  amounts: { value: number; label: string; labelEn: string }[];
  incomeBands: Band[]; // salaried and professional: monthly in-hand income
  creditBands: Band[]; // business: monthly credits into the bank account
  emiBands: Band[]; // existing EMIs paid each month
  businessIncomeShare: number; // monthly income taken as this share of bank credits
  foirLow: number; // share of income an EMI may take below lowIncome
  foirHigh: number;
  lowIncome: number;
  tenureLow: number; // months, below lowIncome
  tenureHigh: number;
  annualRate: number; // assumed, for the estimate only
  rangeLowShare: number; // the range shown runs from this share of the affordable amount to all of it
  minLoan: number; // below this the page suggests no amount
  points: {
    track: Record<Track, number | "exit">;
    work: Record<Work, number | "exit">;
    incomeBand: (number | "exit")[]; // by band index, same for both band lists
    emiBand: number[];
    fits: number;
  };
  tiers: { A: number; B: number }; // points at or above
  priorDisbursalRate: { A: number; B: number; C: number; X: number }; // per hand-off, before any outcomes
  payout: { mode: "percent" | "flat"; percent: number; flat: number };
  directShare: number; // share of new visitors sent straight to the partner (the control arm)
}

export const DEFAULT_RULES: RuleSet = {
  version: "2026-12-05.1",
  amounts: [
    { value: 30000, label: "₹30,000", labelEn: "₹30,000" },
    { value: 50000, label: "₹50,000", labelEn: "₹50,000" },
    { value: 100000, label: "₹1 lakh", labelEn: "₹1 lakh" },
    { value: 200000, label: "₹2 lakh", labelEn: "₹2 lakh" },
    { value: 400000, label: "₹3–5 lakh", labelEn: "₹3–5 lakh" },
    { value: 750000, label: "₹5–10 lakh", labelEn: "₹5–10 lakh" },
  ],
  incomeBands: [
    { label: "₹15,000 se kam", labelEn: "Under ₹15,000", value: 12000 },
    { label: "₹15–25 hazaar", labelEn: "₹15,000–25,000", value: 20000 },
    { label: "₹25–50 hazaar", labelEn: "₹25,000–50,000", value: 37000 },
    { label: "₹50 hazaar–1 lakh", labelEn: "₹50,000–1 lakh", value: 70000 },
    { label: "₹1 lakh se zyada", labelEn: "Over ₹1 lakh", value: 120000 },
  ],
  creditBands: [
    { label: "₹25,000 se kam", labelEn: "Under ₹25,000", value: 20000 },
    { label: "₹25–50 hazaar", labelEn: "₹25,000–50,000", value: 37000 },
    { label: "₹50 hazaar–1.5 lakh", labelEn: "₹50,000–1.5 lakh", value: 100000 },
    { label: "₹1.5–5 lakh", labelEn: "₹1.5–5 lakh", value: 300000 },
    { label: "₹5 lakh se zyada", labelEn: "Over ₹5 lakh", value: 600000 },
  ],
  emiBands: [
    { label: "Koi nahi", labelEn: "None", value: 0 },
    { label: "₹5,000 se kam", labelEn: "Under ₹5,000", value: 3000 },
    { label: "₹5–15 hazaar", labelEn: "₹5,000–15,000", value: 10000 },
    { label: "₹15,000 se zyada", labelEn: "Over ₹15,000", value: 20000 },
  ],
  businessIncomeShare: 0.25,
  foirLow: 0.4,
  foirHigh: 0.5,
  lowIncome: 25000,
  tenureLow: 12,
  tenureHigh: 24,
  annualRate: 0.24,
  rangeLowShare: 0.6,
  minLoan: 25000,
  points: {
    track: { on: 3, ntc: 1, late1: -1, late3: "exit" },
    work: { sal: 2, pro: 2, bizF: 1, bizI: 0, none: "exit" },
    incomeBand: ["exit", 0, 2, 3, 3],
    emiBand: [1, 0, -1, -1],
    fits: 1,
  },
  tiers: { A: 6, B: 3 },
  priorDisbursalRate: { A: 0.022, B: 0.01, C: 0.002, X: 0.0005 },
  payout: { mode: "percent", percent: 0.02, flat: 1500 },
  directShare: 0.15,
};

/** Checks a rule set before it is used or stored; returns the problems found (empty when valid). */
export function validateRules(r: RuleSet): string[] {
  const out: string[] = [];
  const pos = (n: number, name: string) => { if (!(Number.isFinite(n) && n > 0)) out.push(`${name} must be a positive number`); };
  pos(r.foirLow, "foirLow"); pos(r.foirHigh, "foirHigh"); pos(r.tenureLow, "tenureLow"); pos(r.tenureHigh, "tenureHigh");
  pos(r.annualRate, "annualRate"); pos(r.businessIncomeShare, "businessIncomeShare");
  if (r.foirLow > 0.7 || r.foirHigh > 0.7) out.push("FOIR above 70% is not a lending norm");
  if (r.incomeBands.length !== r.points.incomeBand.length) out.push("incomeBands and points.incomeBand differ in length");
  if (r.creditBands.length !== r.points.incomeBand.length) out.push("creditBands and points.incomeBand differ in length");
  if (r.emiBands.length !== r.points.emiBand.length) out.push("emiBands and points.emiBand differ in length");
  if (!(r.tiers.A > r.tiers.B)) out.push("tier A cut must be above tier B cut");
  if (r.directShare < 0 || r.directShare > 0.5) out.push("directShare must be between 0 and 0.5");
  if (r.payout.mode === "percent" && !(r.payout.percent > 0 && r.payout.percent < 0.2)) out.push("payout percent must be between 0 and 20%");
  if (r.payout.mode === "flat" && !(r.payout.flat > 0)) out.push("flat payout must be positive");
  return out;
}

/** Our payout for a disbursed amount under these rules (the partner's own payout column wins when present). */
export function payoutFor(amount: number, r: RuleSet): number {
  return r.payout.mode === "percent" ? Math.round(amount * r.payout.percent) : r.payout.flat;
}
