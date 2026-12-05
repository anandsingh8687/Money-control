import { describe, expect, it } from "vitest";
import {
  assess, byAd, byAdSpend, byArm, byTier, DEFAULT_PLAN, DEFAULT_RULES as R, importPartner, importSpend, join, pace, plan,
  recommend, refit, scoreboard, stageOf, synthetic, syntheticPartnerCsv, syntheticSpendCsv, totals, weeklyReport,
  type Click, type Outcome,
} from "@pc/core";

const click = (subId: string, o: Partial<Click> = {}): Click => ({ subId, ts: Date.UTC(2026, 11, 1), arm: "page", ad: "A1", completed: true, qualified: true, handedOff: true, ...o });

describe("partner import", () => {
  it("maps status words to stages", () => {
    expect(stageOf("Loan Disbursed")).toBe("disbursed");
    expect(stageOf("Offer generated")).toBe("offer");
    expect(stageOf("Sanctioned")).toBe("offer");
    expect(stageOf("Rejected by lender")).toBe("rejected");
    expect(stageOf("Not Eligible")).toBe("rejected");
    expect(stageOf("KYC pending")).toBe("started");
    expect(stageOf("???")).toBe("unknown");
  });
  it("finds columns by name, keeps the furthest stage, computes missing payouts", () => {
    const csv = [
      "Sub ID,Lead Status,Loan Amount,Payout,Date",
      "pc_aaaaaaaaaa,Application started,,,2026-12-01",
      "pc_aaaaaaaaaa,Disbursed,\"1,20,000\",,2026-12-03",
      "pc_bbbbbbbbbb,Rejected,,,2026-12-02",
      "someone_else,Disbursed,50000,1000,2026-12-02",
      ",Disbursed,50000,1000,2026-12-02",
      "pc_cccccccccc,Disbursed,₹2 lakh,3500,2026-12-04",
    ].join("\n");
    const r = importPartner(csv, R);
    expect(r.columns.subId).toBe("sub id");
    const by = Object.fromEntries(r.rows.map((o) => [o.subId, o]));
    expect(by.pc_aaaaaaaaaa).toMatchObject({ stage: "disbursed", amount: 120000, payout: 2400 });
    expect(by.pc_bbbbbbbbbb.stage).toBe("rejected");
    expect(by.pc_cccccccccc).toMatchObject({ amount: 200000, payout: 3500 }); // the partner's payout wins
    expect(r.skipped.map((s) => s.line)).toEqual([5, 6]);
  });
  it("reports a file with no sub_id column instead of guessing", () => {
    const r = importPartner("Name,Status\nX,Disbursed\n");
    expect(r.rows).toEqual([]);
    expect(r.skipped[0].reason).toMatch(/no sub_id/);
  });
});

describe("spend import", () => {
  it("reads the Ads Manager export", () => {
    const r = importSpend("Ad ID,Ad name,Amount spent (INR),Impressions,Link clicks\n111,meta_stpl_sal_x_reel_v1,\"1,234.50\",10000,120\n");
    expect(r.rows[0]).toMatchObject({ ad: "111", adName: "meta_stpl_sal_x_reel_v1", spend: 1234.5, impressions: 10000, clicks: 120 });
  });
  it("needs a spend column", () => expect(importSpend("Ad ID,Clicks\n1,2\n").skipped[0].reason).toMatch(/spend/));
});

describe("join and scoreboard", () => {
  const clicks = [click("pc_1111111111"), click("pc_2222222222", { arm: "direct", completed: false, qualified: false }), click("pc_3333333333", { handedOff: false }), click("pc_4444444444", { ad: "A2" })];
  const outcomes: Outcome[] = [
    { subId: "pc_1111111111", stage: "disbursed", amount: 100000, payout: 2000 },
    { subId: "pc_2222222222", stage: "offer", amount: 50000, payout: 0 },
    { subId: "pc_9999999999", stage: "disbursed", amount: 50000, payout: 1000 },
  ];
  it("reports unmatched partner rows", () => {
    expect(join(clicks, outcomes).unmatched.map((o) => o.subId)).toEqual(["pc_9999999999"]);
  });
  it("counts the funnel per ad and joins spend", () => {
    const rows = scoreboard(clicks, outcomes, [{ ad: "A1", spend: 1000, impressions: 5000, clicks: 40 }], byAd, byAdSpend);
    const a1 = rows.find((r) => r.key === "A1")!;
    expect(a1).toMatchObject({ clicks: 3, direct: 1, completed: 2, handedOff: 2, started: 2, offers: 2, disbursals: 1, revenue: 2000, spend: 1000 });
    expect(a1.roas).toBe(2);
    expect(a1.completionRate).toBe(1);
    expect(a1.costPerDisbursal).toBe(1000);
    const t = totals(rows);
    expect(t.clicks).toBe(4);
    expect(t.revenue).toBe(2000);
    expect(rows.find((r) => r.key === "A2")!.costPerDisbursal).toBe(Infinity);
  });
  it("groups by arm and tier", () => {
    expect(scoreboard(clicks, outcomes, [], byArm).map((r) => r.key).sort()).toEqual(["direct", "page"]);
    expect(scoreboard(clicks, outcomes, [], byTier).map((r) => r.key)).toContain("direct");
  });
});

describe("recommendations", () => {
  const row = (o: Partial<ReturnType<typeof totals>>) => ({ ...totals([]), ...o });
  it("pauses spend with no offer, waits for 300 clicks, scales winners, pauses losers", () => {
    const [a, b, c, d, e] = recommend([
      row({ key: "a", spend: 1600, offers: 0, clicks: 100 }),
      row({ key: "b", spend: 500, offers: 1, clicks: 120, revenue: 0 }),
      row({ key: "c", spend: 3000, offers: 5, clicks: 400, revenue: 12000, roas: 4 }),
      row({ key: "d", spend: 6000, offers: 2, clicks: 700, revenue: 3000, roas: 0.5 }),
      row({ key: "e", spend: 3000, offers: 3, clicks: 400, revenue: 7500, roas: 2.5 }),
    ]);
    expect(a.action).toBe("pause");
    expect(b.action).toBe("learning");
    expect(c.action).toBe("scale");
    expect(d.action).toBe("pause");
    expect(e.action).toBe("keep");
  });
});

describe("re-fit", () => {
  it("refuses to move weights on too little data", () => {
    const r = refit([click("pc_1111111111", { answers: { amount: 50000, work: "sal", incomeBand: 2, track: "on", emiBand: 0 } })], [], R);
    expect(r.enough).toBe(false);
    expect(r.proposed).toEqual(R);
  });
  it("finds the signal hidden in the synthetic data", () => {
    const d = synthetic({ seed: 7, clicks: 40000 });
    const r = refit(d.clicks, d.outcomes, R, { today: "2026-12-07" });
    expect(r.enough).toBe(true);
    const lift = (b: string) => r.buckets.find((x) => x.bucket === b)!.lift;
    expect(lift("track:on")).toBeGreaterThan(lift("track:late1"));
    expect(lift("work:sal")).toBeGreaterThan(lift("work:bizI"));
    expect(lift("income:3")).toBeGreaterThan(lift("income:1"));
    expect(r.proposed.points.track.late3).toBe("exit"); // policy exits survive any re-fit
    expect(r.proposed.points.work.none).toBe("exit");
    expect(r.proposed.points.incomeBand[0]).toBe("exit");
    expect(r.proposed.tiers.A).toBeGreaterThan(r.proposed.tiers.B);
    expect(r.proposed.version).toBe("2026-12-07.refit");
    // the proposed priors rank the tiers in the right order
    expect(r.proposed.priorDisbursalRate.A).toBeGreaterThan(r.proposed.priorDisbursalRate.C);
  });
});

describe("synthetic data round-trips through the importers", () => {
  const d = synthetic({ seed: 1, clicks: 3000 });
  it("is deterministic", () => expect(synthetic({ seed: 1, clicks: 3000 }).outcomes).toEqual(d.outcomes));
  it("partner CSV imports back to the same disbursals", () => {
    const back = importPartner(syntheticPartnerCsv(d.outcomes), R);
    const want = d.outcomes.filter((o) => o.stage === "disbursed").length;
    expect(back.rows.filter((o) => o.stage === "disbursed").length).toBe(want);
    expect(back.skipped).toEqual([]);
  });
  it("spend CSV imports back", () => {
    const back = importSpend(syntheticSpendCsv(d.spend));
    expect(back.rows.reduce((s, x) => s + x.spend, 0)).toBe(d.spend.reduce((s, x) => s + x.spend, 0));
  });
  it("assigns tiers consistent with the core", () => {
    for (const c of d.clicks.slice(0, 200)) if (c.answers) expect(c.tier).toBe(assess(c.answers, R).tier);
  });
});

describe("plan and report", () => {
  it("₹50k to ₹1.5 lakh at a ₹1 lakh ticket and 2% payout needs 75 disbursals", () => {
    const p = plan(DEFAULT_PLAN, R);
    expect(p.payoutPerDisbursal).toBe(2000);
    expect(p.disbursalsNeeded).toBe(75);
    expect(p.targetRoas).toBe(3);
    expect(Math.round(p.maxCostPerDisbursal)).toBe(667);
  });
  it("paces the month", () => {
    const p = plan(DEFAULT_PLAN, R);
    const pc = pace({ ...totals([]), spend: 10000, revenue: 40000, roas: 4 }, p);
    expect(pc.projectedRevenue).toBe(200000);
    expect(pc.onTrack).toBe(true);
  });
  it("writes the weekly report", () => {
    const d = synthetic({ seed: 3, clicks: 8000 });
    const md = weeklyReport({ clicks: d.clicks, outcomes: d.outcomes, spend: d.spend, plan: plan(DEFAULT_PLAN, R), refit: refit(d.clicks, d.outcomes, R), adNames: Object.fromEntries(d.ads.map((a) => [a.id, a.name])), generatedAt: "2026-12-07 00:30", capiPending: 4 });
    expect(md).toContain("# Weekly report");
    expect(md).toContain("meta_stpl_sal_month_end_reel_v1");
    expect(md).toMatch(/\| Disbursals \| 75 \|/);
    expect(md).toContain("waiting to be sent to Meta: 4");
    expect(md).not.toMatch(/NaN|undefined/);
  });
});

describe("dashboard", async () => {
  const { buildDashboard, multiScoreboard } = await import("@pc/core");
  it("builds every panel from one call, with no NaN", () => {
    const d = synthetic({ seed: 5, clicks: 5000 });
    const dash = buildDashboard({ clicks: d.clicks, outcomes: d.outcomes, spend: d.spend, rules: R, plan: plan(DEFAULT_PLAN, R), generatedAt: "2026-12-07T00:30:00Z" });
    expect(dash.ads).toHaveLength(10);
    expect(dash.ads[0].name).toMatch(/^meta_stpl_/);
    expect(dash.totals.clicks).toBe(5000);
    expect(dash.days.length).toBeGreaterThan(20);
    expect(dash.tiers.map((t) => t.key)).toEqual(expect.arrayContaining(["A", "B", "C", "X", "direct"]));
    expect(dash.buckets.find((b) => b.key === "track:on")!.clicks).toBeGreaterThan(0);
    expect(JSON.stringify(dash)).not.toMatch(/NaN/);
  });
  it("a click counts once in each of its buckets", () => {
    const rows = multiScoreboard([click("pc_1111111111"), click("pc_2222222222")], [], (c) => (c.subId.endsWith("1") ? ["x", "y"] : ["x"]));
    expect(rows.map((r) => [r.key, r.clicks])).toEqual([["x", 2], ["y", 1]]);
  });
});

describe("click export", async () => {
  const { exportClicksCsv, importClicksCsv } = await import("@pc/core");
  it("round-trips clicks and leaves out every match key", () => {
    const d = synthetic({ seed: 9, clicks: 500 });
    const csv = exportClicksCsv(d.clicks, d.outcomes);
    const head = csv.split("\n")[0].split(",");
    for (const k of ["ip", "ua", "fbc", "fbp", "user_agent"]) expect(head).not.toContain(k);
    const back = importClicksCsv(csv);
    expect(back).toHaveLength(500);
    expect(back).toEqual(d.clicks);
  });
});
