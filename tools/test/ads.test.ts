// The ads say things the check page computes; this keeps them saying the same thing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bannedIn, DEFAULT_RULES, emi, inr } from "@pc/core";

const spec = JSON.parse(readFileSync(new URL("../../ads/ads.json", import.meta.url), "utf8"));
const ads = spec.ads as { id: string; name: string; lines: { say: string; show: string }[]; visual: Record<string, unknown>; primaryText: string; headline: string; bed: string; voice: string }[];

describe("ads", () => {
  it("are ten, named by the convention, each with a known music bed and a voice", () => {
    expect(ads).toHaveLength(10);
    for (const a of ads) {
      expect(a.name).toMatch(/^meta_stpl_(sal|biz|all)_[a-z_]+_reel_v\d+$/);
      expect(Object.keys(spec.beds)).toContain(a.bed);
      expect(a.voice).toMatch(/^[A-Z][a-z]+$/);
      expect(a.lines.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("show EMI figures equal to the page's own formula", () => {
    const calc = ads.find((a) => a.visual.module === "calculator")!;
    const v = calc.visual as { principal: number; rate: number; rows: [number, number][] };
    expect(v.rate).toBe(DEFAULT_RULES.annualRate);
    for (const [months, shown] of v.rows) {
      const exact = emi(v.principal, v.rate / 12, months);
      expect(shown).toBe(Math.round(exact));
      expect(calc.lines.map((l) => l.show).join(" ") + calc.primaryText).toContain(inr(Math.round(exact)));
    }
  });

  it("only use amounts the page offers", () => {
    const offered = DEFAULT_RULES.amounts.map((a) => a.value);
    for (const a of ads) for (const k of ["ask", "principal"]) if (k in a.visual) expect(offered).toContain(a.visual[k]);
  });

  it("make no banned claim in anything a viewer reads or hears", () => {
    const words = [spec.narrator.say, spec.narrator.show, ...Object.values(spec.endCard as Record<string, string>),
      ...ads.flatMap((a) => [a.primaryText, a.headline, ...a.lines.flatMap((l) => [l.say, l.show])])];
    for (const w of words) expect(bannedIn(w), w).toEqual([]);
  });
});
