// Typed D1 access: every SQL statement the Worker runs, and the mapping between rows and core types.
// Values are always bound, never interpolated. Bulk reads and writes bind one JSON array and expand it with
// json_each, because D1 caps bound parameters per statement and counts every statement towards the
// per-invocation query limit.

import {
  DEFAULT_RULES, UTM_KEYS,
  type Answers, type Arm, type Click, type OurEvent, type Outcome, type PlanInput, type RefitResult, type RuleSet, type Spend,
  type Stage, type Tier, type Utm,
} from "@pc/core";

const BULK = 500;

export const chunk = <T>(xs: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

const ids = (xs: string[]) => JSON.stringify(xs);
const IN_IDS = "(SELECT j.value FROM json_each(?1) AS j)";

// ---------------------------------------------------------------- rules

export async function activeRules(db: D1Database): Promise<RuleSet> {
  const body = await db.prepare("SELECT body FROM rules WHERE active = 1").first<string>("body");
  return body ? (JSON.parse(body) as RuleSet) : DEFAULT_RULES;
}

export interface RulesEntry { version: string; createdAt: string; active: boolean; note: string | null }

export async function rulesHistory(db: D1Database): Promise<RulesEntry[]> {
  const { results } = await db
    .prepare("SELECT version, created_at, active, note FROM rules ORDER BY created_at DESC, version DESC")
    .all<{ version: string; created_at: number; active: number; note: string | null }>();
  return results.map((r) => ({ version: r.version, createdAt: new Date(r.created_at).toISOString(), active: r.active === 1, note: r.note }));
}

// The built-in defaults become a stored version as soon as any version is stored, so rolling back to them works.
const seedDefaults = (db: D1Database, now: number) =>
  db.prepare("INSERT OR IGNORE INTO rules (version, body, created_at, active, note) VALUES (?1, ?2, ?3, 0, 'built-in defaults')")
    .bind(DEFAULT_RULES.version, JSON.stringify(DEFAULT_RULES), now).run();

const activation = (db: D1Database, version: string) => [
  db.prepare("UPDATE rules SET active = 0 WHERE active = 1 AND version <> ?1").bind(version),
  db.prepare("UPDATE rules SET active = 1 WHERE version = ?1").bind(version),
];

/** Stores and activates a rule set. False when its version is already stored with a different body. */
export async function storeRules(db: D1Database, rules: RuleSet, note: string | null, now: number): Promise<boolean> {
  await seedDefaults(db, now);
  const body = JSON.stringify(rules);
  const stored = await db.prepare("SELECT body FROM rules WHERE version = ?1").bind(rules.version).first<string>("body");
  if (stored !== null && stored !== body) return false; // a version names one rule set, forever
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO rules (version, body, created_at, active, note) VALUES (?1, ?2, ?3, 0, ?4)").bind(rules.version, body, now, note),
    ...activation(db, rules.version),
  ]);
  return true;
}

/** Activates a stored version (a roll-back). False when there is no such version. */
export async function activateRules(db: D1Database, version: string, now: number): Promise<boolean> {
  await seedDefaults(db, now);
  if (!(await db.prepare("SELECT 1 AS hit FROM rules WHERE version = ?1").bind(version).first("hit"))) return false;
  await db.batch(activation(db, version));
  return true;
}

// ---------------------------------------------------------------- clicks and events

export interface NewClick { subId: string; ts: number; arm: Arm; utm: Utm; fbc: string | null; fbp: string | null; ip: string | null; ua: string | null }
export interface PageEvent { eventId: string; subId: string; name: Exclude<OurEvent, "Disbursed">; ts: number; url: string | null }
export interface ResultUpdate { answers: Answers; tier: Tier; points: number; qualified: boolean; rulesVersion: string }

// A new click records the rules active as it is written (no row: the defaults), read in the same statement so
// the page's routes need no separate rules query.
const ACTIVE_VERSION = "COALESCE((SELECT version FROM rules WHERE active = 1), ?13)";

// What happens when the click already exists: nothing (/go makes a fresh id), fill missing match keys
// (/api/event), or mark the hand-off (/go/out, which also inserts unknown clicks as handed off).
const ON_CONFLICT = {
  none: "",
  keys: " ON CONFLICT (sub_id) DO UPDATE SET fbc = COALESCE(clicks.fbc, excluded.fbc), fbp = COALESCE(clicks.fbp, excluded.fbp)",
  handoff: " ON CONFLICT (sub_id) DO UPDATE SET handed_off = 1",
} as const;

function clickStatement(db: D1Database, c: NewClick, mode: keyof typeof ON_CONFLICT): D1PreparedStatement {
  const u = c.utm;
  return db.prepare(
    "INSERT INTO clicks (sub_id, ts, arm, utm_source, utm_medium, utm_campaign, utm_term, utm_content, fbc, fbp, ip, ua, rules_version, handed_off) " +
    `VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ${ACTIVE_VERSION}, ?14)` + ON_CONFLICT[mode],
  ).bind(
    c.subId, c.ts, c.arm, u.utm_source ?? null, u.utm_medium ?? null, u.utm_campaign ?? null, u.utm_term ?? null, u.utm_content ?? null,
    c.fbc, c.fbp, c.ip, c.ua, DEFAULT_RULES.version, mode === "handoff" ? 1 : 0,
  );
}

const eventStatement = (db: D1Database, e: PageEvent) =>
  db.prepare("INSERT OR IGNORE INTO events (event_id, sub_id, name, ts, url) VALUES (?1, ?2, ?3, ?4, ?5)").bind(e.eventId, e.subId, e.name, e.ts, e.url);

export const insertClick = (db: D1Database, c: NewClick) => clickStatement(db, c, "none").run();

/** One round trip: the click (created when unknown), the result, the event. True when the event is new. */
export async function saveEvent(db: D1Database, click: NewClick, event: PageEvent | null, result?: ResultUpdate): Promise<boolean> {
  const statements = [clickStatement(db, click, "keys")];
  if (result) {
    statements.push(db.prepare("UPDATE clicks SET answers = ?2, tier = ?3, points = ?4, completed = 1, qualified = ?5, rules_version = ?6 WHERE sub_id = ?1")
      .bind(click.subId, JSON.stringify(result.answers), result.tier, result.points, result.qualified ? 1 : 0, result.rulesVersion));
  }
  if (event) statements.push(eventStatement(db, event));
  const out = await db.batch(statements);
  return !!event && out[out.length - 1].meta.changes === 1;
}

type UtmRow = Record<(typeof UTM_KEYS)[number], string | null>;

const utmOf = (row: Partial<UtmRow>): Utm => {
  const utm: Utm = {};
  for (const k of UTM_KEYS) if (row[k]) utm[k] = row[k]!;
  return utm;
};

/** One round trip: marks the hand-off and stores its event. Returns the click's UTM fields and whether the event is new. */
export async function saveHandoff(db: D1Database, click: NewClick, event: PageEvent): Promise<{ utm: Utm; isNew: boolean }> {
  const [, inserted, selected] = await db.batch<UtmRow>([
    clickStatement(db, click, "handoff"),
    eventStatement(db, event),
    db.prepare("SELECT utm_source, utm_medium, utm_campaign, utm_term, utm_content FROM clicks WHERE sub_id = ?1").bind(click.subId),
  ]);
  return { utm: utmOf(selected.results[0] ?? {}), isNew: inserted.meta.changes === 1 };
}

/** Clears the CAPI match keys of clicks older than the cut-off; returns how many clicks were cleared. */
export async function purgeMatchKeys(db: D1Database, before: number): Promise<number> {
  const r = await db.prepare(
    "UPDATE clicks SET ip = NULL, ua = NULL, fbc = NULL, fbp = NULL WHERE ts < ?1 AND (ip IS NOT NULL OR ua IS NOT NULL OR fbc IS NOT NULL OR fbp IS NOT NULL)",
  ).bind(before).run();
  return r.meta.changes;
}

// ---------------------------------------------------------------- everything, as core types

interface ClickRow {
  sub_id: string; ts: number; arm: Arm; utm_campaign: string | null; utm_term: string | null; utm_content: string | null;
  answers: string | null; tier: Tier | null; completed: number; qualified: number; handed_off: number;
}
interface OutcomeRow { sub_id: string; stage: Stage; amount: number; payout: number; date: string | null }
interface SpendRow { ad: string; ad_name: string | null; adset: string | null; campaign: string | null; spend: number; impressions: number; clicks: number; date: string | null }

// utm_campaign, utm_term and utm_content carry Meta's campaign, ad set and ad ids (core META_URL_PARAMS).
function toClick(r: ClickRow): Click {
  const c: Click = { subId: r.sub_id, ts: r.ts, arm: r.arm, completed: r.completed === 1, qualified: r.qualified === 1, handedOff: r.handed_off === 1 };
  if (r.utm_campaign !== null) c.campaign = r.utm_campaign;
  if (r.utm_term !== null) c.adset = r.utm_term;
  if (r.utm_content !== null) c.ad = r.utm_content;
  if (r.answers !== null) c.answers = JSON.parse(r.answers) as Answers;
  if (r.tier !== null) c.tier = r.tier;
  return c;
}

const toOutcome = (r: OutcomeRow): Outcome => {
  const o: Outcome = { subId: r.sub_id, stage: r.stage, amount: r.amount, payout: r.payout };
  if (r.date !== null) o.date = r.date;
  return o;
};

const toSpend = (r: SpendRow): Spend => {
  const s: Spend = { ad: r.ad, spend: r.spend, impressions: r.impressions, clicks: r.clicks };
  if (r.ad_name !== null) s.adName = r.ad_name;
  if (r.adset !== null) s.adset = r.adset;
  if (r.campaign !== null) s.campaign = r.campaign;
  if (r.date !== null) s.date = r.date;
  return s;
};

export interface AllData { clicks: Click[]; outcomes: Outcome[]; spend: Spend[] }

/** Every click, outcome and spend row, in a stable order so the scoreboards break ties the same way each time. */
export async function loadAll(db: D1Database): Promise<AllData> {
  const [clicks, outcomes, spend] = await db.batch([
    db.prepare("SELECT sub_id, ts, arm, utm_campaign, utm_term, utm_content, answers, tier, completed, qualified, handed_off FROM clicks ORDER BY ts, sub_id"),
    db.prepare("SELECT sub_id, stage, amount, payout, date FROM outcomes ORDER BY sub_id"),
    db.prepare("SELECT ad, ad_name, adset, campaign, spend, impressions, clicks, date FROM spend ORDER BY id"),
  ]);
  return {
    clicks: (clicks.results as ClickRow[]).map(toClick),
    outcomes: (outcomes.results as OutcomeRow[]).map(toOutcome),
    spend: (spend.results as SpendRow[]).map(toSpend),
  };
}

// ---------------------------------------------------------------- uploads

export interface Upload { id: string; kind: "partner" | "spend"; ts: number; rows: number; skipped: number; columns: Record<string, string | undefined> }

const uploadStatement = (db: D1Database, u: Upload) =>
  db.prepare("INSERT INTO uploads (id, kind, ts, rows, skipped, columns) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
    .bind(u.id, u.kind, u.ts, u.rows, u.skipped, JSON.stringify(u.columns));

async function bulkRead<T>(db: D1Database, sql: string, keys: string[]): Promise<T[]> {
  const parts = await Promise.all(chunk(keys, BULK).map((c) => db.prepare(sql).bind(ids(c)).all<T>()));
  return parts.flatMap((p) => p.results);
}

export async function outcomesFor(db: D1Database, subIds: string[]): Promise<Map<string, Outcome>> {
  const rows = await bulkRead<OutcomeRow>(db, `SELECT sub_id, stage, amount, payout, date FROM outcomes WHERE sub_id IN ${IN_IDS}`, subIds);
  return new Map(rows.map((r) => [r.sub_id, toOutcome(r)]));
}

/** The click time of each sub_id that has a click. */
export async function clickTimes(db: D1Database, subIds: string[]): Promise<Map<string, number>> {
  const rows = await bulkRead<{ sub_id: string; ts: number }>(db, `SELECT sub_id, ts FROM clicks WHERE sub_id IN ${IN_IDS}`, subIds);
  return new Map(rows.map((r) => [r.sub_id, r.ts]));
}

/** In one transaction: the upload, the changed outcomes, the CAPI rows. Returns how many CAPI rows are new. */
export async function savePartnerUpload(db: D1Database, upload: Upload, changed: Outcome[], queue: QueueRow[]): Promise<number> {
  const upserts = chunk(changed, BULK).map((c) => db.prepare(
    "INSERT INTO outcomes (sub_id, stage, amount, payout, date, imported_at, upload_id) " +
    "SELECT json_extract(j.value, '$.subId'), json_extract(j.value, '$.stage'), json_extract(j.value, '$.amount'), " +
    "json_extract(j.value, '$.payout'), json_extract(j.value, '$.date'), ?2, ?3 FROM json_each(?1) AS j WHERE true " +
    "ON CONFLICT (sub_id) DO UPDATE SET stage = excluded.stage, amount = excluded.amount, payout = excluded.payout, " +
    "date = excluded.date, imported_at = excluded.imported_at, upload_id = excluded.upload_id",
  ).bind(JSON.stringify(c), upload.ts, upload.id));
  const inserts = queueStatements(db, queue);
  const out = await db.batch([uploadStatement(db, upload), ...upserts, ...inserts]);
  return out.slice(out.length - inserts.length).reduce((n, r) => n + r.meta.changes, 0);
}

/** In one transaction: the upload, and the spend table replaced by its rows. */
export async function saveSpendUpload(db: D1Database, upload: Upload, rows: Spend[]): Promise<void> {
  const inserts = chunk(rows, BULK).map((c) => db.prepare(
    "INSERT INTO spend (ad, ad_name, adset, campaign, date, spend, impressions, clicks, upload_id) " +
    "SELECT json_extract(j.value, '$.ad'), json_extract(j.value, '$.adName'), json_extract(j.value, '$.adset'), json_extract(j.value, '$.campaign'), " +
    "json_extract(j.value, '$.date'), json_extract(j.value, '$.spend'), json_extract(j.value, '$.impressions'), json_extract(j.value, '$.clicks'), ?2 " +
    "FROM json_each(?1) AS j",
  ).bind(JSON.stringify(c), upload.id));
  await db.batch([uploadStatement(db, upload), db.prepare("DELETE FROM spend"), ...inserts]);
}

// ---------------------------------------------------------------- settings and reports

export interface Settings { plan?: PlanInput; adNames?: Record<string, string> }

export async function loadSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: keyof Settings; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, JSON.parse(r.value)])) as Settings;
}

export async function saveSettings(db: D1Database, s: Settings): Promise<void> {
  const statements = Object.entries(s).filter(([, v]) => v !== undefined).map(([k, v]) =>
    db.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(k, JSON.stringify(v)));
  if (statements.length) await db.batch(statements);
}

export async function latestRefit(db: D1Database): Promise<RefitResult | undefined> {
  const refit = await db.prepare("SELECT refit FROM reports WHERE refit IS NOT NULL ORDER BY ts DESC, id DESC LIMIT 1").first<string>("refit");
  return refit ? (JSON.parse(refit) as RefitResult) : undefined;
}

export const storeReport = (db: D1Database, ts: number, markdown: string | null, refit: RefitResult | null) =>
  db.prepare("INSERT INTO reports (ts, markdown, refit) VALUES (?1, ?2, ?3)").bind(ts, markdown, refit ? JSON.stringify(refit) : null).run();

// ---------------------------------------------------------------- the CAPI queue

export interface QueueRow { eventId: string; subId: string; name: OurEvent; ts: number; value: number | null }
/** A queued event with the click's match keys and the page it happened on. */
export interface Pending extends QueueRow { url: string | null; fbc: string | null; fbp: string | null; ip: string | null; ua: string | null }

export const queueStatements = (db: D1Database, rows: QueueRow[]) => chunk(rows, BULK).map((c) => db.prepare(
  "INSERT OR IGNORE INTO capi_queue (event_id, sub_id, name, ts, value) " +
  "SELECT json_extract(j.value, '$.eventId'), json_extract(j.value, '$.subId'), json_extract(j.value, '$.name'), " +
  "json_extract(j.value, '$.ts'), json_extract(j.value, '$.value') FROM json_each(?1) AS j",
).bind(JSON.stringify(c)));

/** Pending rows, all of them or only the given ids. A Disbursed row borrows the page URL of the click's first event. */
export async function pendingQueue(db: D1Database, only: string[] | null): Promise<Pending[]> {
  const { results } = await db.prepare(
    "SELECT q.event_id, q.sub_id, q.name, q.ts, q.value, c.fbc, c.fbp, c.ip, c.ua, " +
    "COALESCE(e.url, (SELECT f.url FROM events AS f WHERE f.sub_id = q.sub_id AND f.url IS NOT NULL ORDER BY f.ts LIMIT 1)) AS url " +
    "FROM capi_queue AS q LEFT JOIN clicks AS c ON c.sub_id = q.sub_id LEFT JOIN events AS e ON e.event_id = q.event_id " +
    `WHERE q.status = 'pending' AND (?1 IS NULL OR q.event_id IN ${IN_IDS}) ORDER BY q.ts, q.event_id`,
  ).bind(only ? ids(only) : null).all<{
    event_id: string; sub_id: string; name: OurEvent; ts: number; value: number | null;
    url: string | null; fbc: string | null; fbp: string | null; ip: string | null; ua: string | null;
  }>();
  return results.map((r) => ({ eventId: r.event_id, subId: r.sub_id, name: r.name, ts: r.ts, value: r.value, url: r.url, fbc: r.fbc, fbp: r.fbp, ip: r.ip, ua: r.ua }));
}

export const markSent = (db: D1Database, eventIds: string[], now: number) =>
  db.prepare(`UPDATE capi_queue SET status = 'sent', sent_at = ?2, attempts = attempts + 1, last_error = NULL WHERE event_id IN ${IN_IDS}`)
    .bind(ids(eventIds), now).run();

export const markFailed = (db: D1Database, eventIds: string[], error: string) =>
  db.prepare(`UPDATE capi_queue SET attempts = attempts + 1, last_error = ?2 WHERE event_id IN ${IN_IDS}`).bind(ids(eventIds), error).run();

export const expireQueue = (db: D1Database, before: number) =>
  db.prepare("UPDATE capi_queue SET status = 'expired' WHERE status = 'pending' AND ts < ?1").bind(before).run();

export async function pendingCount(db: D1Database, name?: OurEvent): Promise<number> {
  const n = await db.prepare("SELECT count(*) AS n FROM capi_queue WHERE status = 'pending' AND (?1 IS NULL OR name = ?1)").bind(name ?? null).first<number>("n");
  return n ?? 0;
}
