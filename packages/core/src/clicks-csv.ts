// The click export: what the Worker's /api/admin/export.csv writes and what the CLI loop reads back.
// Deliberately without IP, user agent or Meta cookie ids: the export leaves the database.

import { parseAnswers } from "./eligibility";
import { records, toCsv } from "./csv";
import { DEFAULT_RULES, type RuleSet } from "./rules";
import type { Arm, Click, Outcome, Tier } from "./types";

export const CLICK_COLUMNS = [
  "sub_id", "ts", "arm", "utm_campaign", "utm_term", "utm_content", "amount", "work", "income_band", "track", "emi_band",
  "tier", "completed", "qualified", "handed_off", "stage", "disbursed_amount", "payout",
] as const;

export function exportClicksCsv(clicks: Click[], outcomes: Outcome[] = []): string {
  const by = new Map(outcomes.map((o) => [o.subId, o]));
  return toCsv([
    [...CLICK_COLUMNS],
    ...clicks.map((c) => {
      const o = by.get(c.subId), a = c.answers;
      return [c.subId, new Date(c.ts).toISOString(), c.arm, c.campaign, c.adset, c.ad, a?.amount, a?.work, a?.incomeBand, a?.track, a?.emiBand,
        c.tier, c.completed ? 1 : 0, c.qualified ? 1 : 0, c.handedOff ? 1 : 0, o?.stage, o?.stage === "disbursed" ? o.amount : "", o?.payout || ""];
    }),
  ]);
}

export function importClicksCsv(text: string, r: RuleSet = DEFAULT_RULES): Click[] {
  return records(text).filter((x) => x["sub id"]).map((x) => {
    const answers = x["work"] ? parseAnswers({ amount: x["amount"], work: x["work"], incomeBand: x["income band"], track: x["track"], emiBand: x["emi band"] }, r) ?? undefined : undefined;
    return {
      subId: x["sub id"], ts: Date.parse(x["ts"]) || 0, arm: (x["arm"] === "direct" ? "direct" : "page") as Arm,
      campaign: x["utm campaign"] || undefined, adset: x["utm term"] || undefined, ad: x["utm content"] || undefined,
      answers, tier: (x["tier"] || undefined) as Tier | undefined,
      completed: x["completed"] === "1", qualified: x["qualified"] === "1", handedOff: x["handed off"] === "1",
    };
  });
}
