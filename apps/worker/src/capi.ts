// Sending to Meta's Conversions API. Every send goes through capi_queue, so a failed send is retried by the
// next push (admin or cron) until Meta's 7-day window closes. Payloads are core's capiEvent: event names,
// match keys and a payout value, nothing else.

import { CAPI_MAX_AGE_MS, capiEvent, capiRequest } from "@pc/core";
import * as db from "./db";
import { setting, type Call, type Env } from "./env";

const BATCH = 500;

interface Meta { pixelId: string; token: string; version?: string; testEventCode?: string }

function metaConfig(env: Env): Meta | undefined {
  const pixelId = setting(env.META_PIXEL_ID), token = setting(env.META_CAPI_TOKEN);
  if (!pixelId || !token) return undefined;
  return { pixelId, token, version: setting(env.META_API_VERSION), testEventCode: setting(env.META_TEST_EVENT_CODE) };
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One call to Meta for up to BATCH events. Returns null when Meta accepted them, else why not. */
async function send(meta: Meta, rows: db.Pending[]): Promise<string | null> {
  try {
    const events = await Promise.all(rows.map((r) => capiEvent(r.name, {
      subId: r.subId, tsMs: r.ts, eventId: r.eventId, url: r.url ?? undefined, value: r.value ?? undefined,
      fbc: r.fbc ?? undefined, fbp: r.fbp ?? undefined, ip: r.ip ?? undefined, ua: r.ua ?? undefined,
    })));
    const { url, body } = capiRequest(meta.pixelId, meta.token, events, { version: meta.version, testEventCode: meta.testEventCode });
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const detail = await res.json().then((j) => (j as { error?: { message?: string } }).error?.message ?? "", () => "");
    return `HTTP ${res.status}${detail ? `: ${detail}` : ""}`.slice(0, 300);
  } catch (e) {
    return errorText(e).split(meta.token).join("[token]").slice(0, 300); // the token rides in the URL
  }
}

async function deliver(env: Env, meta: Meta, rows: db.Pending[], now: number): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0;
  for (const batch of db.chunk(rows, BATCH)) {
    const ids = batch.map((r) => r.eventId);
    const error = await send(meta, batch);
    if (error) { failed += batch.length; await db.markFailed(env.DB, ids, error); }
    else { sent += batch.length; await db.markSent(env.DB, ids, now); }
  }
  return { sent, failed };
}

export interface PushResult { sent: number; failed: number; pending: number }

/** Expires what Meta would reject, then sends every pending row. Without Meta settings nothing is sent. */
export async function push(env: Env, now: number): Promise<PushResult> {
  await db.expireQueue(env.DB, now - CAPI_MAX_AGE_MS);
  const meta = metaConfig(env);
  const done = meta ? await deliver(env, meta, await db.pendingQueue(env.DB, null), now) : { sent: 0, failed: 0 };
  return { ...done, pending: await db.pendingCount(env.DB) };
}

/** Queues page events and sends them after the response, so CAPI never delays a visitor. Without Meta
 * settings there is no one to send them to, so nothing is queued. */
export function track({ env, ctx, now }: Call, rows: db.QueueRow[]): void {
  const meta = metaConfig(env);
  if (!meta) return;
  ctx.waitUntil((async () => {
    await env.DB.batch(db.queueStatements(env.DB, rows));
    await deliver(env, meta, await db.pendingQueue(env.DB, rows.map((r) => r.eventId)), now);
  })().catch((e) => console.error("capi: could not queue or send", errorText(e))));
}
