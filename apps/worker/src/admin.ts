// The owner's API (docs/API.md, "Admin routes"): bearer ADMIN_TOKEN, compared in constant time. Every
// response is no-store (http.ts). All arithmetic is core's; this file moves data between D1 and core.

import { disbursedEventId, exportClicksCsv, importPartner, importSpend, type ImportResult, type Outcome, type RefitResult, type RuleSet, type Stage } from "@pc/core";
import { push } from "./capi";
import * as db from "./db";
import { setting, type Call } from "./env";
import { csv, fail, isObject, json, readJson } from "./http";
import { dashboardData, dashboardInputs, proposeRefit } from "./loop";
import { adNames, planInput, ruleProblems } from "./validate";

export async function admin(call: Call): Promise<Response> {
  const token = setting(call.env.ADMIN_TOKEN);
  if (!token) return fail(503, "the admin API is not configured: set ADMIN_TOKEN");
  const given = /^Bearer\s+(\S+)$/i.exec(call.request.headers.get("Authorization") ?? "")?.[1] ?? "";
  if (!(await sameSecret(given, token))) return fail(401, "unauthorised");
  const handler = ROUTES[`${call.request.method} ${new URL(call.request.url).pathname}`];
  return handler ? handler(call) : fail(404, "no such admin route");
}

/** Compares SHA-256 digests in full, without stopping at the first difference: timing says nothing about the token. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// ---------------------------------------------------------------- uploads

// The order core's importPartner uses to keep a sub_id's furthest stage within one file (core keeps it
// private); the same order decides between an upload and what is already stored.
const STAGE_ORDER: Stage[] = ["unknown", "started", "rejected", "offer", "disbursed"];

/** True when an uploaded row should replace the stored one: a further stage, or the same stage with new figures. */
function moves(o: Outcome, stored: Outcome | undefined): boolean {
  if (!stored) return true;
  const ahead = STAGE_ORDER.indexOf(o.stage) - STAGE_ORDER.indexOf(stored.stage);
  return ahead > 0 || (ahead === 0 && (o.amount !== stored.amount || o.payout !== stored.payout || (o.date ?? null) !== (stored.date ?? null)));
}

/** Meta wants the time of the purchase: the partner's ISO date when it gives one, else the upload time;
 * never before the click and never in the future. */
function disbursedAt(o: Outcome, clickTs: number, now: number): number {
  const t = o.date && /^\d{4}-\d{2}-\d{2}/.test(o.date) ? Date.parse(o.date.slice(0, 10)) : NaN;
  return Math.min(now, Math.max(clickTs, Number.isFinite(t) ? t : now));
}

const upload = (kind: db.Upload["kind"], now: number, r: ImportResult<unknown>): db.Upload =>
  ({ id: crypto.randomUUID(), kind, ts: now, rows: r.rows.length, skipped: r.skipped.length, columns: r.columns });

// A file with nothing importable is refused whole: replacing the spend table with nothing, say, would only hide a wrong file.
const nothingImported = (r: ImportResult<unknown>) =>
  json({ error: r.skipped[0]?.reason ?? "the file has no rows", skipped: r.skipped, columns: r.columns }, 400);

async function uploadPartner({ request, env, now }: Call): Promise<Response> {
  const result = importPartner(await request.text(), await db.activeRules(env.DB));
  if (!result.rows.length) return nothingImported(result);
  const subIds = result.rows.map((o) => o.subId);
  const [stored, clicks] = await Promise.all([db.outcomesFor(env.DB, subIds), db.clickTimes(env.DB, subIds)]);
  const changed = result.rows.filter((o) => moves(o, stored.get(o.subId)));
  // Meta hears of a disbursal once, and only for a click we logged: without one there is nothing to match it to
  const queue: db.QueueRow[] = await Promise.all(changed
    .filter((o) => o.stage === "disbursed" && stored.get(o.subId)?.stage !== "disbursed" && clicks.has(o.subId))
    .map(async (o) => ({ eventId: await disbursedEventId(o.subId), subId: o.subId, name: "Disbursed", ts: disbursedAt(o, clicks.get(o.subId)!, now), value: o.payout })));
  const queued = await db.savePartnerUpload(env.DB, upload("partner", now, result), changed, queue);
  return json({ rows: result.rows.length, skipped: result.skipped, columns: result.columns, matched: clicks.size, unmatched: result.rows.length - clicks.size, queued });
}

async function uploadSpend({ request, env, now }: Call): Promise<Response> {
  const result = importSpend(await request.text());
  if (!result.rows.length) return nothingImported(result);
  await db.saveSpendUpload(env.DB, upload("spend", now, result), result.rows);
  return json({ rows: result.rows.length, skipped: result.skipped, columns: result.columns });
}

async function preview({ request, env }: Call): Promise<Response> {
  const body = await readJson(request);
  if (!isObject(body) || typeof body.csv !== "string") return fail(400, "expected { kind, csv }");
  if (body.kind === "partner") return json(importPartner(body.csv, await db.activeRules(env.DB)));
  if (body.kind === "spend") return json(importSpend(body.csv));
  return fail(400, 'kind must be "partner" or "spend"');
}

// ---------------------------------------------------------------- rules

async function getRules({ env }: Call): Promise<Response> {
  const [active, history, proposal] = await Promise.all([db.activeRules(env.DB), db.rulesHistory(env.DB), db.latestRefit(env.DB)]);
  return json({ active, history, proposal: proposal ?? null });
}

async function postRules(call: Call): Promise<Response> {
  const { request, env, now } = call;
  const body = await readJson(request);
  if (!isObject(body)) return fail(400, "expected { rules, note? }");
  const errors = ruleProblems(body.rules);
  if (errors.length) return json({ error: "the rule set is not valid", errors }, 400);
  const rules = body.rules as RuleSet;
  const note = typeof body.note === "string" ? body.note.slice(0, 500) : null;
  if (!(await db.storeRules(env.DB, rules, note, now))) return fail(409, `version ${rules.version} is already stored with different rules: give this set a new version`);
  return getRules(call);
}

async function activate(call: Call): Promise<Response> {
  const body = await readJson(call.request);
  if (!isObject(body) || typeof body.version !== "string") return fail(400, "expected { version }");
  if (!(await db.activateRules(call.env.DB, body.version, call.now))) return fail(404, "no stored rules with that version");
  return getRules(call);
}

// ---------------------------------------------------------------- the loop

// Both take the result from the dashboard page when it sends one (it runs core in the browser, which keeps the
// Worker inside the free plan's CPU limit), and compute it here when the body is empty.

async function runRefit({ request, env, now }: Call): Promise<Response> {
  const body = await readJson(request, 1_000_000); // an empty body reads as undefined
  let proposal: RefitResult;
  if (isObject(body) && body.proposal !== undefined) {
    const p = body.proposal;
    if (!isObject(p) || typeof p.enough !== "boolean" || !Array.isArray(p.notes) || !Array.isArray(p.buckets)) return fail(400, "expected { proposal } as core's refit() returns it");
    if (p.enough && ruleProblems(p.proposed).length) return json({ error: "the proposed rule set is not valid", errors: ruleProblems(p.proposed) }, 400);
    proposal = p as unknown as RefitResult;
  } else proposal = await proposeRefit(env, now);
  await db.storeReport(env.DB, now, null, proposal);
  return json(proposal);
}

async function report({ request, env, now }: Call): Promise<Response> {
  const body = await readJson(request, 1_000_000); // an empty body reads as undefined
  let markdown: string;
  if (isObject(body) && body.markdown !== undefined) {
    if (typeof body.markdown !== "string" || body.markdown.length > 200_000) return fail(400, "expected { markdown } as a string");
    markdown = body.markdown;
  } else markdown = (await dashboardData(env, now)).report;
  await db.storeReport(env.DB, now, markdown, null);
  return json({ markdown });
}

async function postSettings({ request, env }: Call): Promise<Response> {
  const body = await readJson(request);
  if (!isObject(body)) return fail(400, "expected { plan?, adNames? }");
  const settings: db.Settings = {};
  if (body.plan !== undefined) {
    const p = planInput(body.plan);
    if (!p) return fail(400, "plan needs positive numbers for budget, revenueTarget, avgTicket, cpc and days");
    settings.plan = p;
  }
  if (body.adNames !== undefined) {
    const names = adNames(body.adNames);
    if (!names) return fail(400, "adNames must map ad ids to names");
    settings.adNames = names;
  }
  await db.saveSettings(env.DB, settings);
  return json(await db.loadSettings(env.DB));
}

async function exportCsv({ env }: Call): Promise<Response> {
  const { clicks, outcomes } = await db.loadAll(env.DB);
  return csv(exportClicksCsv(clicks, outcomes), "clicks.csv"); // core's export has no IP, user agent or Meta ids
}

const ROUTES: Record<string, (call: Call) => Promise<Response>> = {
  "GET /api/admin/dashboard": async ({ env, now }) => json(await dashboardData(env, now)),
  "GET /api/admin/inputs": async ({ env, now }) => json(await dashboardInputs(env, now)),
  "POST /api/admin/upload/partner": uploadPartner,
  "POST /api/admin/upload/spend": uploadSpend,
  "POST /api/admin/preview": preview,
  "GET /api/admin/rules": getRules,
  "POST /api/admin/rules": postRules,
  "POST /api/admin/rules/activate": activate,
  "POST /api/admin/refit": runRefit,
  "POST /api/admin/capi/push": async ({ env, now }) => json(await push(env, now)),
  "POST /api/admin/settings": postSettings,
  "POST /api/admin/report": report,
  "GET /api/admin/export.csv": exportCsv,
};
