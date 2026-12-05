// The public routes (docs/API.md, "Public routes"): the ad link, the hand-off, the page's config and its
// events. Anything that is scored is scored here with the active rules; the browser's view is never read.

import { assess, fbcFrom, isSubId, newEventId, newSubId, parseAnswers, partnerUrl, readLanding, unitHash, UTM_KEYS, type Utm } from "@pc/core";
import { track } from "./capi";
import * as db from "./db";
import { setting, type Call, type Env } from "./env";
import { clientIp, cookie, fail, isObject, json, pageUrl, readJson, redirect, userAgent } from "./http";

const DEFAULT_BRAND = "Paisa Check";
const CRAWLER = /facebookexternalhit|facebot|bot|crawler|spider|preview/i;
const FBP = /^fb\.\d\.\d{1,16}\.\d{1,24}$/;
const EVENT_ID = /^[\w.:-]{1,100}$/;
const MAX_EVENT_BYTES = 4096;
const SID_COOKIE = "pc_sid";

const fbpOf = (v: unknown) => (typeof v === "string" && FBP.test(v) ? v : null);

/** Hand-offs go to the partner's link, or to the demo page while PARTNER_URL is unset. */
const partnerBase = (env: Env, request: Request) => setting(env.PARTNER_URL) ?? new URL("/partner-demo.html", request.url).href;

/** A page-arm click, as written when a sub_id first reaches us from the page rather than from /go. */
function pageClick(request: Request, subId: string, now: number, landing: { utm: Utm; fbclid?: string; fbp?: string | null } = { utm: {} }): db.NewClick {
  return {
    subId, ts: now, arm: "page", utm: landing.utm, fbc: fbcFrom(landing.fbclid, now) ?? null, fbp: landing.fbp ?? null,
    ip: clientIp(request), ua: userAgent(request),
  };
}

const queued = (e: db.PageEvent): db.QueueRow => ({ eventId: e.eventId, subId: e.subId, name: e.name, ts: e.ts, value: null });

export async function go({ request, env, now }: Call): Promise<Response> {
  const ua = userAgent(request);
  if (ua && CRAWLER.test(ua)) return redirect("/"); // a link preview is not a click
  const { utm, fbclid } = readLanding(new URL(request.url).search);
  const { directShare } = await db.activeRules(env.DB);
  const subId = newSubId();
  const arm = unitHash(subId) < directShare ? "direct" : "page";
  await db.insertClick(env.DB, { subId, ts: now, arm, utm, fbc: fbcFrom(fbclid, now) ?? null, fbp: fbpOf(cookie(request, "_fbp")), ip: clientIp(request), ua });
  if (arm === "direct") return redirect(partnerUrl(partnerBase(env, request), utm, subId));
  const q = new URLSearchParams({ sid: subId });
  for (const k of UTM_KEYS) if (utm[k]) q.set(k, utm[k]!);
  if (fbclid) q.set("fbclid", fbclid); // the browser pixel reads it to set its own click cookie
  return redirect(`/?${q}`, { "Set-Cookie": `${SID_COOKIE}=${subId}; Path=/; Max-Age=86400; SameSite=Lax; Secure; HttpOnly` });
}

export async function goOut(call: Call): Promise<Response> {
  const { request, env, now } = call;
  const q = new URL(request.url).searchParams;
  const sid = q.get("sid") ?? cookie(request, SID_COOKIE); // the cookie covers a page that lost its query string
  if (!sid || !isSubId(sid)) return redirect("/");
  const eid = q.get("eid");
  const event: db.PageEvent = { eventId: eid && EVENT_ID.test(eid) ? eid : newEventId("OutboundClick"), subId: sid, name: "OutboundClick", ts: now, url: referringPage(request) };
  const { utm, isNew } = await db.saveHandoff(env.DB, pageClick(request, sid, now), event);
  if (isNew) track(call, [queued(event)]);
  return redirect(partnerUrl(partnerBase(env, request), utm, sid));
}

/** The page the visitor left from, when it is ours; else our home page. */
function referringPage(request: Request): string {
  const origin = new URL(request.url).origin;
  const ref = pageUrl(request.headers.get("Referer"));
  return ref?.startsWith(`${origin}/`) ? ref : `${origin}/`;
}

export async function config({ env }: Call): Promise<Response> {
  const rules = await db.activeRules(env.DB);
  return json({ brand: setting(env.BRAND) ?? DEFAULT_BRAND, pixelId: setting(env.META_PIXEL_ID) ?? null, demo: false, rulesVersion: rules.version, rules });
}

const BODY_EVENTS = ["PageView", "BridgeStart", "Result"] as const;

interface EventBody { sid: string; name: (typeof BODY_EVENTS)[number]; eventId: string; url: string | null; fbp: string | null; utm: Utm; fbclid?: string; answers: unknown }

function eventBody(x: unknown): EventBody | null {
  if (!isObject(x) || typeof x.sid !== "string" || !isSubId(x.sid)) return null;
  const name = BODY_EVENTS.find((n) => n === x.name);
  if (!name || typeof x.eventId !== "string" || !EVENT_ID.test(x.eventId)) return null;
  if (x.utm !== undefined && !isObject(x.utm)) return null;
  // the landing fields get the same cleaning as /go's query string
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(x.utm ?? {})) if (typeof v === "string") q.set(k, v);
  if (typeof x.fbclid === "string") q.set("fbclid", x.fbclid);
  const { utm, fbclid } = readLanding(q.toString());
  return { sid: x.sid, name, eventId: x.eventId, url: pageUrl(x.url), fbp: fbpOf(x.fbp), utm, fbclid, answers: x.answers };
}

export async function event(call: Call): Promise<Response> {
  const { request, env, now } = call;
  const body = eventBody(await readJson(request, MAX_EVENT_BYTES));
  if (!body) return fail(400, "malformed event");
  const click = pageClick(request, body.sid, now, body);
  const pageEvent = (name: db.PageEvent["name"]): db.PageEvent => ({ eventId: body.eventId, subId: body.sid, name, ts: now, url: body.url });

  if (body.name !== "Result") {
    const e = pageEvent(body.name);
    if (await db.saveEvent(env.DB, click, e)) track(call, [queued(e)]);
    return json({ ok: true });
  }

  const rules = await db.activeRules(env.DB);
  const answers = parseAnswers(body.answers, rules);
  if (!answers) return fail(400, "malformed answers");
  const a = assess(answers, rules);
  const qualified = a.qualified ? pageEvent("Qualified") : null;
  const isNew = await db.saveEvent(env.DB, click, qualified, { answers, tier: a.tier, points: a.points, qualified: a.qualified, rulesVersion: rules.version });
  if (qualified && isNew) track(call, [queued(qualified)]);
  return json({ ok: true, tier: a.tier, qualified: a.qualified });
}
