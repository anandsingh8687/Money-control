// The two weekly files: the partner's outcome report and the Meta ads export, normalised into Outcome and Spend.
// Whatever the partner calls its columns, the mapping finds them; anything it cannot read is reported, not guessed.

import { findColumn, num, records } from "./csv";
import { DEFAULT_RULES, payoutFor, type RuleSet } from "./rules";
import { isSubId } from "./ids";
import type { Outcome, Spend, Stage } from "./types";

export interface ImportResult<T> { rows: T[]; skipped: { line: number; reason: string }[]; columns: Record<string, string | undefined> }

const STAGE_ORDER: Stage[] = ["unknown", "started", "rejected", "offer", "disbursed"];

/** Status words → a stage. Disbursal wins over everything; an offer over a start. */
export function stageOf(status: string): Stage {
  const s = status.toLowerCase();
  if (/disburs|funded|paid out|loan booked/.test(s)) return "disbursed";
  if (/reject|declin|not eligible|ineligible|fail/.test(s)) return "rejected";
  if (/offer|approv|sanction|eligible|accept/.test(s)) return "offer";
  if (/start|lead|applied|application|initiat|progress|pending|kyc|submitted|registered/.test(s)) return "started";
  return "unknown";
}

export function importPartner(text: string, r: RuleSet = DEFAULT_RULES): ImportResult<Outcome> {
  const recs = records(text);
  const headers = recs.length ? Object.keys(recs[0]) : [];
  const col = {
    subId: findColumn(headers, ["sub_id", "subid", "sub id", "aff_sub", "click id", "clickid", "transaction id", "utm_id", "ref id"]),
    status: findColumn(headers, ["status", "lead status", "stage", "application status", "loan status"]),
    amount: findColumn(headers, ["disbursed amount", "disbursal amount", "loan amount", "sanctioned amount", "amount"]),
    payout: findColumn(headers, ["payout", "commission", "revenue", "earning", "affiliate payout"]),
    date: findColumn(headers, ["disbursal date", "disbursed date", "date", "created at", "updated at"]),
  };
  const skipped: ImportResult<Outcome>["skipped"] = [];
  const best = new Map<string, Outcome>();
  if (!col.subId) return { rows: [], skipped: [{ line: 1, reason: "no sub_id column found" }], columns: col };
  recs.forEach((rec, i) => {
    const subId = (rec[col.subId!] ?? "").trim();
    if (!isSubId(subId)) { skipped.push({ line: i + 2, reason: subId ? `not one of our sub_ids: ${subId.slice(0, 24)}` : "blank sub_id" }); return; }
    const stage = col.status ? stageOf(rec[col.status] ?? "") : "unknown";
    const amount = col.amount ? num(rec[col.amount]) : 0;
    let payout = col.payout ? num(rec[col.payout]) : 0;
    if (stage === "disbursed" && !payout && amount) payout = payoutFor(amount, r);
    if (stage !== "disbursed") payout = 0;
    const o: Outcome = { subId, stage, amount, payout, date: col.date ? rec[col.date] : undefined };
    const prev = best.get(subId);
    // a sub_id can appear on several rows (one per stage); keep the furthest stage
    if (!prev || STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf(prev.stage)) best.set(subId, o);
  });
  return { rows: [...best.values()], skipped, columns: col };
}

export function importSpend(text: string): ImportResult<Spend> {
  const recs = records(text);
  const headers = recs.length ? Object.keys(recs[0]) : [];
  const col = {
    ad: findColumn(headers, ["ad id", "ad_id"]),
    adName: findColumn(headers, ["ad name", "ad_name"]),
    adset: findColumn(headers, ["ad set id", "adset id", "ad set name", "adset name"]),
    campaign: findColumn(headers, ["campaign id", "campaign name"]),
    spend: findColumn(headers, ["amount spent inr", "amount spent", "spend", "cost"]),
    impressions: findColumn(headers, ["impressions"]),
    clicks: findColumn(headers, ["link clicks", "clicks all", "clicks"]),
    date: findColumn(headers, ["day", "reporting starts", "date"]),
  };
  const skipped: ImportResult<Spend>["skipped"] = [];
  const rows: Spend[] = [];
  if (!col.ad && !col.adName) return { rows, skipped: [{ line: 1, reason: "no ad id or ad name column found" }], columns: col };
  if (!col.spend) return { rows, skipped: [{ line: 1, reason: "no spend column found" }], columns: col };
  recs.forEach((rec, i) => {
    const ad = (col.ad ? rec[col.ad] : "") || (col.adName ? rec[col.adName] : "");
    if (!ad) { skipped.push({ line: i + 2, reason: "blank ad" }); return; }
    rows.push({
      ad, adName: col.adName ? rec[col.adName] : undefined, adset: col.adset ? rec[col.adset] : undefined,
      campaign: col.campaign ? rec[col.campaign] : undefined, spend: num(rec[col.spend!]),
      impressions: col.impressions ? num(rec[col.impressions]) : 0, clicks: col.clicks ? num(rec[col.clicks]) : 0,
      date: col.date ? rec[col.date] : undefined,
    });
  });
  return { rows, skipped, columns: col };
}
