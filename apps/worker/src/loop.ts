// The weekly loop's computations over everything in D1, shared by the admin API and the cron: the dashboard
// (whose report is the weekly report, so both read the same numbers) and the re-fit proposal.

//
// CPU: buildDashboard and refit run over every row. On Cloudflare's free plan (10 ms of CPU per request) that
// stops fitting at a few thousand clicks, so the dashboard page fetches dashboardInputs (reads only) and runs
// the same core functions in the browser, then posts the report and the proposal back to be stored.

import { buildDashboard, DEFAULT_PLAN, plan, refit, type DashboardData, type DashboardInput, type RefitResult } from "@pc/core";
import * as db from "./db";
import { configured, type Env } from "./env";

/** Everything buildDashboard needs, read from D1 and computed on nothing. */
export async function dashboardInputs(env: Env, now: number, given: { data?: db.AllData; refit?: RefitResult } = {}): Promise<DashboardInput> {
  const [data, rules, settings, history, proposal, capiPending] = await Promise.all([
    given.data ?? db.loadAll(env.DB), db.activeRules(env.DB), db.loadSettings(env.DB), db.rulesHistory(env.DB),
    given.refit ?? db.latestRefit(env.DB), db.pendingCount(env.DB, "Disbursed"),
  ]);
  return {
    ...data, rules, plan: plan(settings.plan ?? DEFAULT_PLAN, rules), adNames: settings.adNames, refit: proposal, capiPending,
    generatedAt: new Date(now).toISOString(), settings: configured(env),
    // nothing stored yet: core shows the built-in rules as the only version
    rulesHistory: history.length ? history.map(({ version, createdAt, active }) => ({ version, createdAt, active })) : undefined,
  };
}

export async function dashboardData(env: Env, now: number, given: { data?: db.AllData; refit?: RefitResult } = {}): Promise<DashboardData> {
  return buildDashboard(await dashboardInputs(env, now, given));
}

export async function proposeRefit(env: Env, now: number, data?: db.AllData): Promise<RefitResult> {
  const [d, rules] = await Promise.all([data ?? db.loadAll(env.DB), db.activeRules(env.DB)]);
  return refit(d.clicks, d.outcomes, rules, { today: new Date(now).toISOString().slice(0, 10) });
}
