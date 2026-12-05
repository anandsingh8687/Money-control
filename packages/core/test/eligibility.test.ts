import { describe, expect, it } from "vitest";
import { assess, bucketsOf, DEFAULT_RULES as R, emi, floorTo, inr, lakh, parseAnswers, pvFactor, validateRules, payoutFor, type Answers } from "@pc/core";

const base: Answers = { amount: 100000, work: "sal", incomeBand: 2, track: "on", emiBand: 0 };

describe("money", () => {
  it("pv factor and EMI are inverses", () => {
    const f = pvFactor(0.02, 24);
    expect(f).toBeCloseTo(18.9139, 3);
    expect(emi(100000, 0.02, 24)).toBeCloseTo(100000 / f, 6);
    expect(pvFactor(0, 12)).toBe(12);
    expect(pvFactor(0.02, 0)).toBe(0);
  });
  it("rounds estimates down, never up", () => {
    expect(floorTo(54999)).toBe(50000);
    expect(floorTo(-10)).toBe(0);
  });
  it("formats rupees in the Indian grouping", () => {
    expect(inr(123456)).toBe("₹1,23,456");
    expect(inr(1234567)).toBe("₹12,34,567");
    expect(inr(999)).toBe("₹999");
    expect(lakh(150000)).toBe("₹1.5 lakh");
    expect(lakh(100000)).toBe("₹1 lakh");
    expect(lakh(50000)).toBe("₹50,000");
    expect(lakh(345000)).toBe("₹3.4 lakh"); // never rounds up into a promise
    expect(lakh(199999)).toBe("₹1.9 lakh");
  });
});

describe("affordability", () => {
  it("salaried ₹37k, no EMI: 50% FOIR, 24 months at 24%", () => {
    const s = assess(base);
    expect(s.monthlyIncome).toBe(37000);
    expect(s.foir).toBe(0.5);
    expect(s.tenureMonths).toBe(24);
    expect(s.emiRoom).toBe(18500);
    // 18,500 × 18.9139 = 3,49,907 → 3,45,000
    expect(s.affordable).toBe(345000);
    expect(s.rangeLow).toBe(205000); // 60% of 3,45,000 = 2,07,000 → 2,05,000
    expect(s.fits).toBe(true);
    expect(s.suggestion).toBeNull();
  });
  it("low income uses 40% and 12 months", () => {
    const s = assess({ ...base, incomeBand: 1 });
    expect(s.foir).toBe(0.4);
    expect(s.tenureMonths).toBe(12);
    // 8,000 × 10.5753 = 84,602 → 80,000
    expect(s.affordable).toBe(80000);
  });
  it("business income is a quarter of bank credits", () => {
    const s = assess({ ...base, work: "bizF", incomeBand: 2 }); // ₹1 lakh credits
    expect(s.monthlyIncome).toBe(25000);
    expect(s.foir).toBe(0.5);
  });
  it("existing EMIs come off the room", () => {
    expect(assess({ ...base, emiBand: 2 }).emiRoom).toBe(8500);
    expect(assess({ ...base, incomeBand: 0, emiBand: 3 }).emiRoom).toBe(0);
  });
  it("an ask that does not fit gets a smaller starting amount", () => {
    const s = assess({ ...base, amount: 800000 });
    expect(s.fits).toBe(false);
    expect(s.suggestion).toBe(345000);
  });
  it("no suggestion below the smallest loan", () => {
    const s = assess({ ...base, incomeBand: 0, emiBand: 2, amount: 50000 });
    expect(s.affordable).toBeLessThan(R.minLoan);
    expect(s.suggestion).toBeNull();
  });
});

describe("scoring and tiers", () => {
  it("a clean salaried profile is tier A", () => {
    const s = assess(base); // track 3 + work 2 + income 2 + no EMI 1 + fits 1 = 9
    expect(s.points).toBe(9);
    expect(s.tier).toBe("A");
    expect(s.qualified).toBe(true);
  });
  it("exits: not working, lowest income, 3+ late", () => {
    expect(assess({ ...base, work: "none" }).tier).toBe("X");
    expect(assess({ ...base, incomeBand: 0 }).tier).toBe("X");
    const s = assess({ ...base, track: "late3" });
    expect(s.tier).toBe("X");
    expect(s.exitReasons).toEqual(["late 3 or more times in 12 months"]);
    expect(s.qualified).toBe(false);
  });
  it("B and C sit between", () => {
    // bizI 0 + late1 −1 + income 2 + EMI −1 + fits → B or C depending on fit
    const c = assess({ amount: 800000, work: "bizI", incomeBand: 1, track: "late1", emiBand: 2 });
    expect(c.tier).toBe("C");
    const b = assess({ amount: 50000, work: "bizF", incomeBand: 3, track: "ntc", emiBand: 2 });
    expect(b.points).toBeGreaterThanOrEqual(R.tiers.B);
    expect(b.points).toBeLessThan(R.tiers.A);
    expect(b.tier).toBe("B");
  });
  it("expected value is the tier prior times the payout on the realistic ticket", () => {
    const s = assess(base);
    expect(s.expectedValue).toBeCloseTo(R.priorDisbursalRate.A * payoutFor(100000, R), 6);
  });
  it("buckets name every answer", () => {
    expect(bucketsOf(base)).toEqual(["track:on", "work:sal", "income:2", "emi:0", "fits:1"]);
  });
});

describe("input validation", () => {
  it("accepts the page's own options only", () => {
    expect(parseAnswers({ amount: "100000", work: "sal", incomeBand: "2", track: "on", emiBand: 0 })).toEqual(base);
    expect(parseAnswers({ ...base, amount: 123 })).toBeNull();
    expect(parseAnswers({ ...base, work: "hacker" })).toBeNull();
    expect(parseAnswers({ ...base, incomeBand: 9 })).toBeNull();
    expect(parseAnswers({ ...base, emiBand: 1.5 })).toBeNull();
    expect(parseAnswers(null)).toBeNull();
  });
});

describe("rules", () => {
  it("the defaults are valid", () => expect(validateRules(R)).toEqual([]));
  it("catches a broken rule set", () => {
    const bad = structuredClone(R);
    bad.foirHigh = 0.9; bad.tiers = { A: 2, B: 3 }; bad.points.emiBand = [1];
    const errs = validateRules(bad);
    expect(errs.join(" ")).toMatch(/FOIR/);
    expect(errs.join(" ")).toMatch(/tier A/);
    expect(errs.join(" ")).toMatch(/emiBands/);
  });
  it("payout modes", () => {
    expect(payoutFor(100000, R)).toBe(2000);
    expect(payoutFor(100000, { ...R, payout: { mode: "flat", percent: 0, flat: 1500 } })).toBe(1500);
  });
});
