// The weekly cron (docs/API.md, "Weekly cron"): forget old match keys, send what Meta is owed, re-fit,
// report. Monday 00:30 UTC, 06:00 IST.

import { validateRules } from "@pc/core";
import { push } from "./capi";
import * as db from "./db";
import { setting, type Env } from "./env";
import { dashboardData, proposeRefit } from "./loop";

// SPEC §5: IP, user agent and Meta's cookie ids are kept for CAPI matching only, and for 90 days.
const MATCH_KEY_RETENTION_MS = 90 * 24 * 3600e3;

export async function weekly(env: Env, now: number): Promise<void> {
  const purged = await db.purgeMatchKeys(env.DB, now - MATCH_KEY_RETENTION_MS);
  const capi = await push(env, now);
  const data = await db.loadAll(env.DB);
  const proposal = await proposeRefit(env, now, data);
  // a proposal is applied only when the owner allows it, the data was enough, and the result is a valid rule set
  const applied = setting(env.AUTO_APPLY_WEIGHTS) === "true" && proposal.enough && validateRules(proposal.proposed).length === 0
    && (await db.storeRules(env.DB, proposal.proposed, "weekly re-fit, applied automatically (AUTO_APPLY_WEIGHTS)", now));
  const { report } = await dashboardData(env, now, { data, refit: proposal });
  await db.storeReport(env.DB, now, report, proposal);
  console.log(JSON.stringify({ cron: "weekly", purged, capi, refit: { enough: proposal.enough, n: proposal.n, d: proposal.d }, applied }));
}
