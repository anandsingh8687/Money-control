// The Worker against SQLite: every route and the cron, called through the default export as Cloudflare would.
// All data is synthetic (sub_ids, IPs from the documentation range 203.0.113.0/24, example.* hosts). Meta is a
// stub: nothing here reaches the network.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assess, buildDashboard, CLICK_COLUMNS, DEFAULT_PLAN, DEFAULT_RULES, exportClicksCsv, plan, refit, synthetic,
  type Answers, type Click, type Outcome, type PlanInput, type RuleSet, type Spend,
  disbursedEventId,
} from "@pc/core";
import worker from "../src/index";
import type { Env } from "../src/env";
import { D1Shim } from "./d1-shim";

const ORIGIN = "https://paisa.example";
const BROWSER = "Mozilla/5.0 (Linux; Android 14) SyntheticBrowser/1.0";
const IP = "203.0.113.7";
const PARTNER = "https://partner.example/stpl?utm_source=aff";
const TOKEN = "synthetic-admin-token";
const META = { META_PIXEL_ID: "1234", META_CAPI_TOKEN: "synthetic-capi-token" };
const DAY = 86400e3;
const AD = "120200000000000";
const LANDING = `utm_source=meta&utm_medium=paid_social&utm_campaign=c1&utm_term=s1&utm_content=${AD}`;

type Ctx = Parameters<typeof worker.fetch>[2];
type Row = Record<string, unknown>;

function harness(vars: Partial<Env> = {}) {
  const db = new D1Shim();
  const env = { DB: db as unknown as Env["DB"], ASSETS: { fetch: async () => new Response("asset") } as unknown as Env["ASSETS"], ...vars } as Env;
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p), passThroughOnException() {}, props: {} } as unknown as Ctx;
  const call = (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!headers.has("User-Agent")) headers.set("User-Agent", BROWSER);
    if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", IP);
    return worker.fetch(new Request(ORIGIN + path, { ...init, headers }), env, ctx);
  };
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    call(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const admin = (path: string, init: RequestInit = {}) => call(path, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, ...(init.headers as Record<string, string>) } });
  const adminPost = (path: string, body: unknown, type = "application/json") =>
    admin(path, { method: "POST", headers: { "Content-Type": type }, body: typeof body === "string" ? body : JSON.stringify(body) });
  /** Awaits everything handed to ctx.waitUntil, including work queued while waiting. */
  const settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
  const rows = (sql: string, ...args: (string | number | null)[]) => db.sqlite.prepare(sql).all(...args).map((r) => ({ ...(r as Row) }));
  const one = (sql: string, ...args: (string | number | null)[]) => rows(sql, ...args)[0];
  const count = (table: string) => Number(one(`SELECT count(*) AS n FROM ${table}`).n);
  const cron = (now: number) => worker.scheduled({ scheduledTime: now, cron: "30 0 * * 1", noRetry() {} } as never, env);
  return { env, db, waits, call, post, admin, adminPost, settle, rows, one, count, cron };
}
type H = ReturnType<typeof harness>;

/** Follows /go until the split lands in the wanted arm (the split is random per sub_id). */
async function goUntil(h: H, arm: "page" | "direct", query = LANDING) {
  for (let i = 0; i < 200; i++) {
    const res = await h.call(`/go?${query}`);
    const location = res.headers.get("Location")!;
    if (location.startsWith("/?") === (arm === "page")) {
      const q = new URL(location, ORIGIN).searchParams;
      return { res, location, sid: (q.get("sid") ?? q.get("sub_id"))! };
    }
  }
  throw new Error(`no ${arm} arm in 200 tries`);
}

const activateRules = (h: H, rules: RuleSet) =>
  h.db.sqlite.prepare("INSERT INTO rules (version, body, created_at, active) VALUES (?, ?, 0, 1)").run(rules.version, JSON.stringify(rules));

/** Writes synthetic clicks, outcomes and spend straight into the tables, in one batch. */
async function seed(h: H, d: { clicks: Click[]; outcomes?: Outcome[]; spend?: Spend[] }) {
  const { db } = h;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO uploads (id, kind, ts) VALUES ('seed-partner', 'partner', 0), ('seed-spend', 'spend', 0)"),
    ...d.clicks.map((c) => db.prepare(
      "INSERT INTO clicks (sub_id, ts, arm, utm_source, utm_campaign, utm_term, utm_content, ip, ua, answers, tier, completed, qualified, handed_off, rules_version) " +
      "VALUES (?1, ?2, ?3, 'meta', ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
    ).bind(c.subId, c.ts, c.arm, c.campaign, c.adset, c.ad, IP, BROWSER, c.answers ? JSON.stringify(c.answers) : null, c.tier, c.completed, c.qualified, c.handedOff, DEFAULT_RULES.version)),
    ...(d.outcomes ?? []).map((o) => db.prepare("INSERT INTO outcomes (sub_id, stage, amount, payout, date, imported_at, upload_id) VALUES (?1, ?2, ?3, ?4, ?5, 0, 'seed-partner')")
      .bind(o.subId, o.stage, o.amount, o.payout, o.date)),
    ...(d.spend ?? []).map((s) => db.prepare("INSERT INTO spend (ad, ad_name, adset, campaign, date, spend, impressions, clicks, upload_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'seed-spend')")
      .bind(s.ad, s.adName, s.adset, s.campaign, s.date, s.spend, s.impressions, s.clicks)),
  ]);
}

const click = (subId: string, ts: number, o: Partial<Click> = {}): Click => ({ subId, ts, arm: "page", ad: AD, completed: false, qualified: false, handedOff: true, ...o });

// answers chosen through core, so the test does not depend on today's weights
const STRONG: Answers = { amount: DEFAULT_RULES.amounts[1].value, work: "sal", incomeBand: 3, track: "on", emiBand: 0 };
const EXIT: Answers = { ...STRONG, work: "none" };

let metaFetch: ReturnType<typeof vi.fn>;
let metaReply: () => Response;

beforeEach(() => {
  metaReply = () => Response.json({ events_received: 1, fbtrace_id: "synthetic" });
  metaFetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith("https://graph.facebook.com/")) throw new Error(`unexpected network call: ${url}`);
    return metaReply();
  });
  vi.stubGlobal("fetch", metaFetch);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  for (const [input] of metaFetch.mock.calls) expect(String(input)).toMatch(/^https:\/\/graph\.facebook\.com\//);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const metaBodies = () => metaFetch.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { data: Row[]; test_event_code?: string });

describe("GET /go", () => {
  it("sends the page arm to the check page with its UTM fields, a sub_id cookie and a logged click", async () => {
    const h = harness({ PARTNER_URL: PARTNER });
    const { res, location, sid } = await goUntil(h, "page", `${LANDING}&fbclid=AbC_123`);
    expect(res.status).toBe(302);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const q = new URL(location, ORIGIN).searchParams;
    expect(sid).toMatch(/^pc_[0-9a-z]{10}$/);
    expect(Object.fromEntries(q)).toMatchObject({ utm_source: "meta", utm_medium: "paid_social", utm_campaign: "c1", utm_term: "s1", utm_content: AD });
    expect(res.headers.get("Set-Cookie")).toBe(`pc_sid=${sid}; Path=/; Max-Age=86400; SameSite=Lax; Secure; HttpOnly`);
    const row = h.one("SELECT * FROM clicks WHERE sub_id = ?", sid);
    expect(row).toMatchObject({ arm: "page", utm_content: AD, utm_campaign: "c1", ip: IP, ua: BROWSER, rules_version: DEFAULT_RULES.version, completed: 0, handed_off: 0 });
    expect(row.fbc).toMatch(/^fb\.1\.\d{13}\.AbC_123$/);
  });

  it("reads fbp from the _fbp cookie", async () => {
    const h = harness();
    const { sid } = await goUntil(h, "page", LANDING);
    expect(h.one("SELECT fbp FROM clicks WHERE sub_id = ?", sid).fbp).toBeNull();
    const res = await h.call(`/go?${LANDING}`, { headers: { Cookie: "a=b; _fbp=fb.1.1764900000000.987654321" } });
    const id = new URL(res.headers.get("Location")!, ORIGIN).searchParams;
    const fresh = id.get("sid") ?? id.get("sub_id");
    expect(h.one("SELECT fbp FROM clicks WHERE sub_id = ?", fresh!).fbp).toBe("fb.1.1764900000000.987654321");
  });

  it("sends the direct arm straight to the partner with sub_id, under the active rules", async () => {
    const h = harness({ PARTNER_URL: PARTNER });
    activateRules(h, { ...DEFAULT_RULES, version: "test.direct", directShare: 0.5 });
    const { res, location, sid } = await goUntil(h, "direct");
    expect(res.headers.get("Set-Cookie")).toBeNull();
    const u = new URL(location);
    expect(u.origin + u.pathname).toBe("https://partner.example/stpl");
    expect(u.searchParams.get("sub_id")).toBe(sid);
    expect(u.searchParams.get("utm_source")).toBe("aff"); // the partner's own field is kept
    expect(u.searchParams.get("utm_content")).toBe(AD);
    expect(h.one("SELECT arm, rules_version FROM clicks WHERE sub_id = ?", sid)).toEqual({ arm: "direct", rules_version: "test.direct" });
  });

  it("sends the direct arm to the demo partner page while PARTNER_URL is unset", async () => {
    const h = harness({ PARTNER_URL: "" });
    activateRules(h, { ...DEFAULT_RULES, version: "test.direct", directShare: 0.5 });
    const { location, sid } = await goUntil(h, "direct");
    expect(location.startsWith(`${ORIGIN}/partner-demo.html?`)).toBe(true);
    expect(new URL(location).searchParams.get("sub_id")).toBe(sid);
  });

  it("redirects crawlers home without logging them", async () => {
    const h = harness();
    for (const ua of ["facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "Facebot", "Twitterbot/1.0", "SomeLinkPreview/2"]) {
      const res = await h.call(`/go?${LANDING}`, { headers: { "User-Agent": ua } });
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/");
    }
    expect(h.count("clicks")).toBe(0);
  });
});

describe("POST /api/event", () => {
  const sid = "pc_evnt000001";

  it("creates an unknown click from a PageView, with UTM, fbc and fbp from the body", async () => {
    const h = harness();
    const res = await h.post("/api/event", { sid, name: "PageView", eventId: "PageView.e1", url: `${ORIGIN}/?sid=${sid}&utm_content=${AD}`, fbp: "fb.1.1764900000000.42", utm: { utm_source: "meta", utm_content: AD, junk: "x" }, fbclid: "Zz9" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.one("SELECT arm, utm_source, utm_content, fbp, fbc, ip, ua FROM clicks WHERE sub_id = ?", sid)).toMatchObject({ arm: "page", utm_source: "meta", utm_content: AD, fbp: "fb.1.1764900000000.42", ip: IP, ua: BROWSER });
    expect(h.one("SELECT fbc FROM clicks").fbc).toMatch(/^fb\.1\.\d+\.Zz9$/);
    // the stored page URL has no query: no sid or UTM ever goes to Meta in a URL
    expect(h.rows("SELECT event_id, name, url FROM events")).toEqual([{ event_id: "PageView.e1", name: "PageView", url: `${ORIGIN}/` }]);
  });

  it("stores the same eventId once", async () => {
    const h = harness();
    for (let i = 0; i < 2; i++) await h.post("/api/event", { sid, name: "BridgeStart", eventId: "BridgeStart.e2" });
    expect(h.count("events")).toBe(1);
    expect(h.count("clicks")).toBe(1);
  });

  it("scores a Result on the server and ignores the tier the browser sends", async () => {
    const h = harness();
    const expected = assess(EXIT, DEFAULT_RULES);
    expect(expected.tier).toBe("X");
    const res = await h.post("/api/event", { sid, name: "Result", eventId: "Result.e3", answers: EXIT, tier: "A", qualified: true });
    expect(await res.json()).toEqual({ ok: true, tier: "X", qualified: false });
    const row = h.one("SELECT answers, tier, points, completed, qualified FROM clicks WHERE sub_id = ?", sid);
    expect(row).toMatchObject({ tier: "X", points: expected.points, completed: 1, qualified: 0 });
    expect(JSON.parse(String(row.answers))).toEqual(EXIT);
    expect(h.count("events")).toBe(0); // Qualified is stored only when qualified
  });

  it("stores one Qualified event for a qualified Result, however often it is sent", async () => {
    const h = harness();
    const expected = assess(STRONG, DEFAULT_RULES);
    expect(expected.qualified).toBe(true);
    for (let i = 0; i < 2; i++) {
      const res = await h.post("/api/event", { sid, name: "Result", eventId: "Result.e4", answers: STRONG });
      expect(await res.json()).toEqual({ ok: true, tier: expected.tier, qualified: true });
    }
    expect(h.rows("SELECT event_id, name FROM events")).toEqual([{ event_id: "Result.e4", name: "Qualified" }]);
    expect(h.one("SELECT tier, qualified FROM clicks")).toEqual({ tier: expected.tier, qualified: 1 });
  });

  it("rejects malformed answers, bodies and sids with 400 and writes nothing", async () => {
    const h = harness();
    const bad = [
      { sid, name: "Result", eventId: "r.1", answers: { ...STRONG, amount: 12345 } },
      { sid, name: "Result", eventId: "r.2", answers: { ...STRONG, work: "astronaut" } },
      { sid, name: "Result", eventId: "r.3" },
      { sid: "pc_SHOUTING01", name: "PageView", eventId: "p.1" },
      { sid, name: "Purchase", eventId: "p.2" },
      { sid, name: "PageView", eventId: "has spaces" },
      { sid, name: "PageView", eventId: "p.3", utm: "not-an-object" },
    ];
    for (const body of bad) {
      const res = await h.post("/api/event", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(await res.json()).toHaveProperty("error");
    }
    expect((await h.post("/api/event", "{not json")).status).toBe(400);
    expect(h.count("clicks") + h.count("events")).toBe(0);
  });

  it("rejects a body over 4 KB", async () => {
    const h = harness();
    const body = JSON.stringify({ sid, name: "PageView", eventId: "p.big", url: `${ORIGIN}/${"x".repeat(4100)}` });
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(4096);
    expect((await h.post("/api/event", body)).status).toBe(400);
    expect(h.count("clicks")).toBe(0);
  });
});

describe("GET /go/out", () => {
  it("marks the hand-off, stores OutboundClick with the page's eid and redirects with sub_id", async () => {
    const h = harness({ PARTNER_URL: PARTNER });
    const { sid } = await goUntil(h, "page");
    const res = await h.call(`/go/out?sid=${sid}&eid=OutboundClick.${sid}.abc123`, { headers: { Referer: `${ORIGIN}/?sid=${sid}&${LANDING}` } });
    expect(res.status).toBe(302);
    const u = new URL(res.headers.get("Location")!);
    expect(u.origin + u.pathname).toBe("https://partner.example/stpl");
    expect(u.searchParams.get("sub_id")).toBe(sid);
    expect(u.searchParams.get("utm_content")).toBe(AD); // UTM fields come from the click
    expect(h.one("SELECT handed_off FROM clicks WHERE sub_id = ?", sid).handed_off).toBe(1);
    expect(h.rows("SELECT event_id, sub_id, name, url FROM events")).toEqual([{ event_id: `OutboundClick.${sid}.abc123`, sub_id: sid, name: "OutboundClick", url: `${ORIGIN}/` }]);
  });

  it("creates a page-arm click for an unknown well-formed sid, and falls back to the pc_sid cookie", async () => {
    const h = harness({ PARTNER_URL: PARTNER });
    expect((await h.call("/go/out?sid=pc_unknown001")).status).toBe(302);
    expect(h.one("SELECT arm, handed_off FROM clicks WHERE sub_id = 'pc_unknown001'")).toEqual({ arm: "page", handed_off: 1 });
    const res = await h.call("/go/out", { headers: { Cookie: "pc_sid=pc_cookie0001" } });
    expect(new URL(res.headers.get("Location")!).searchParams.get("sub_id")).toBe("pc_cookie0001");
    expect(h.count("events")).toBe(2); // a missing eid gets a fresh one
  });

  it("sends a malformed sid home", async () => {
    const h = harness({ PARTNER_URL: PARTNER });
    for (const q of ["?sid=nope", "?sid=pc_short", "?sid=pc_ABCDEFGHIJ", ""]) {
      const res = await h.call(`/go/out${q}`);
      expect(res.headers.get("Location")).toBe("/");
    }
    expect(h.count("clicks")).toBe(0);
  });
});

describe("GET /api/config and assets", () => {
  it("serves the brand, pixel and active rules", async () => {
    const h = harness({ META_PIXEL_ID: "1234", BRAND: "" });
    expect(await (await h.call("/api/config")).json()).toEqual({ brand: "Paisa Check", pixelId: "1234", demo: false, rulesVersion: DEFAULT_RULES.version, rules: DEFAULT_RULES });
  });

  it("passes every other path to the static assets, and answers 404 without them", async () => {
    const h = harness();
    for (const path of ["/", "/admin.html", "/api/nothing", "/go/elsewhere"]) expect(await (await h.call(path)).text()).toBe("asset");
    expect(await (await h.call("/api/event")).text()).toBe("asset"); // GET is not a contract route
    h.env.ASSETS = undefined;
    expect((await h.call("/")).status).toBe(404);
  });
});

describe("Conversions API", () => {
  it("sends page events to Meta with match keys only, never answers, income, tier or track", async () => {
    const h = harness({ ...META, META_TEST_EVENT_CODE: "TEST123", PARTNER_URL: PARTNER });
    const sid = "pc_capi000001";
    await h.post("/api/event", { sid, name: "PageView", eventId: "PageView.c1", url: `${ORIGIN}/?sid=${sid}`, fbp: "fb.1.1764900000000.42", fbclid: "Zz9" });
    await h.post("/api/event", { sid, name: "Result", eventId: "Result.c2", url: `${ORIGIN}/`, answers: STRONG });
    await h.call(`/go/out?sid=${sid}&eid=OutboundClick.c3`);
    await h.settle();

    expect(metaFetch).toHaveBeenCalledTimes(3);
    for (const [url, init] of metaFetch.mock.calls) {
      expect(String(url)).toBe("https://graph.facebook.com/v21.0/1234/events?access_token=synthetic-capi-token");
      expect((init as RequestInit).method).toBe("POST");
    }
    const bodies = metaBodies();
    // the sends run in the background in parallel, so they may reach Meta in any order
    expect(Object.fromEntries(bodies.map((b) => [b.data[0].event_id, b.data[0].event_name])))
      .toEqual({ "PageView.c1": "PageView", "Result.c2": "Lead", "OutboundClick.c3": "PartnerHandoff" });
    expect(bodies.every((b) => b.test_event_code === "TEST123")).toBe(true);
    for (const b of bodies) {
      const text = JSON.stringify(b);
      expect(text).not.toMatch(/answers|income|tier|track|"work"|amount|emi/i);
      const e = b.data[0] as { user_data: Row; event_source_url: string; custom_data?: unknown };
      expect(Object.keys(e.user_data).sort()).toEqual(["client_ip_address", "client_user_agent", "external_id", "fbc", "fbp"]);
      expect(e.user_data.external_id).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
      expect(e.event_source_url).toBe(`${ORIGIN}/`);
      expect(e.custom_data).toBeUndefined();
    }
    expect(h.rows("SELECT status, attempts FROM capi_queue")).toEqual(Array(3).fill({ status: "sent", attempts: 1 }));
  });

  it("does not call Meta, or queue page events, without the pixel id and token", async () => {
    for (const vars of [{}, { META_PIXEL_ID: "1234" }, { META_CAPI_TOKEN: "synthetic-capi-token" }]) {
      const h = harness({ ...vars, PARTNER_URL: PARTNER });
      await h.post("/api/event", { sid: "pc_capi000002", name: "PageView", eventId: "PageView.n1" });
      await h.post("/api/event", { sid: "pc_capi000002", name: "Result", eventId: "Result.n2", answers: STRONG });
      await h.call("/go/out?sid=pc_capi000002&eid=OutboundClick.n3");
      await h.settle();
      expect(h.count("events")).toBe(3); // events are still stored
      expect(h.count("capi_queue")).toBe(0);
    }
    expect(metaFetch).not.toHaveBeenCalled();
  });

  it("leaves a page event pending when Meta refuses it, for the next push", async () => {
    const h = harness(META);
    metaReply = () => Response.json({ error: { message: "Invalid parameter" } }, { status: 400 });
    await h.post("/api/event", { sid: "pc_capi000003", name: "PageView", eventId: "PageView.f1" });
    await h.settle();
    expect(h.one("SELECT status, attempts, last_error FROM capi_queue")).toEqual({ status: "pending", attempts: 1, last_error: "HTTP 400: Invalid parameter" });
  });
});

describe("admin API", () => {
  it("answers 503 while ADMIN_TOKEN is unset and 401 for a missing or wrong token", async () => {
    const off = harness({ ADMIN_TOKEN: "" });
    const r503 = await off.admin("/api/admin/dashboard");
    expect(r503.status).toBe(503);
    expect(await r503.json()).toHaveProperty("error");

    const h = harness({ ADMIN_TOKEN: TOKEN });
    for (const auth of [undefined, "Bearer wrong-token", `Bearer ${TOKEN}x`, `Basic ${TOKEN}`, TOKEN]) {
      const res = await h.call("/api/admin/rules", auth ? { headers: { Authorization: auth } } : {});
      expect(res.status, auth).toBe(401);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    const ok = await h.admin("/api/admin/rules");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
    expect((await h.admin("/api/admin/nothing")).status).toBe(404);
  });

  describe("partner upload", () => {
    const now = Date.now();
    const csvOf = (lines: string[]) => ["Sub ID,Lead Status,Loan Amount,Disbursal Date,Payout (INR)", ...lines].join("\n") + "\n";
    const yesterday = new Date(now - DAY).toISOString().slice(0, 10);
    const first = csvOf([
      `pc_partner001,Disbursed,"1,00,000",${yesterday},2000`,
      "pc_partner002,Application Started,,,",
      "pc_partner003,Offer Generated,50000,,",
      "pc_nomatch001,Disbursed,50000,,1000",
      "someone_else,Disbursed,1,,1",
    ]);

    async function setup() {
      const h = harness({ ADMIN_TOKEN: TOKEN });
      await seed(h, { clicks: ["pc_partner001", "pc_partner002", "pc_partner003"].map((s) => click(s, now - 3 * DAY)) });
      return h;
    }

    it("upserts outcomes and queues one Disbursed per newly disbursed, matched sub_id", async () => {
      const h = await setup();
      const res = await h.adminPost("/api/admin/upload/partner", first, "text/csv");
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ rows: 4, matched: 3, unmatched: 1, queued: 1 });
      expect(body.skipped).toHaveLength(1);
      expect(body.columns.subId).toBe("sub id");
      expect(h.rows("SELECT sub_id, stage, amount, payout FROM outcomes ORDER BY sub_id")).toEqual([
        { sub_id: "pc_nomatch001", stage: "disbursed", amount: 50000, payout: 1000 },
        { sub_id: "pc_partner001", stage: "disbursed", amount: 100000, payout: 2000 },
        { sub_id: "pc_partner002", stage: "started", amount: 0, payout: 0 },
        { sub_id: "pc_partner003", stage: "offer", amount: 50000, payout: 0 },
      ]);
      // the disbursal date is the event time; an unmatched sub_id has no click to match, so it is not queued
      expect(h.rows("SELECT event_id, sub_id, name, ts, value, status FROM capi_queue")).toEqual([
        { event_id: await disbursedEventId("pc_partner001"), sub_id: "pc_partner001", name: "Disbursed", ts: Date.parse(yesterday), value: 2000, status: "pending" },
      ]);
      expect(h.one("SELECT kind, rows, skipped FROM uploads WHERE kind = 'partner' AND id <> 'seed-partner'")).toEqual({ kind: "partner", rows: 4, skipped: 1 });
    });

    it("changes nothing when the same file is uploaded again", async () => {
      const h = await setup();
      await h.adminPost("/api/admin/upload/partner", first, "text/csv");
      const before = { outcomes: h.rows("SELECT * FROM outcomes ORDER BY sub_id"), queue: h.rows("SELECT * FROM capi_queue") };
      const again = await (await h.adminPost("/api/admin/upload/partner", first, "text/csv")).json();
      expect(again).toMatchObject({ rows: 4, queued: 0 });
      expect({ outcomes: h.rows("SELECT * FROM outcomes ORDER BY sub_id"), queue: h.rows("SELECT * FROM capi_queue") }).toEqual(before);
    });

    it("keeps the furthest stage and queues a disbursal the first time it appears", async () => {
      const h = await setup();
      await h.adminPost("/api/admin/upload/partner", first, "text/csv");
      const later = csvOf(["pc_partner001,Application Started,,,", "pc_partner002,Disbursed,80000,,1600", "pc_partner003,Rejected,,,"]);
      expect(await (await h.adminPost("/api/admin/upload/partner", later, "text/csv")).json()).toMatchObject({ rows: 3, queued: 1 });
      expect(h.rows("SELECT sub_id, stage FROM outcomes WHERE sub_id LIKE 'pc_partner%' ORDER BY sub_id").map((r) => r.stage)).toEqual(["disbursed", "disbursed", "offer"]);
      expect(h.rows("SELECT sub_id, event_id, value FROM capi_queue ORDER BY sub_id")).toEqual([
        { sub_id: "pc_partner001", event_id: await disbursedEventId("pc_partner001"), value: 2000 },
        { sub_id: "pc_partner002", event_id: await disbursedEventId("pc_partner002"), value: 1600 },
      ]);
    });

    it("refuses a file with no sub_id column and writes nothing", async () => {
      const h = await setup();
      const res = await h.adminPost("/api/admin/upload/partner", "Name,Status\nX,Disbursed\n", "text/csv");
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/sub_id/);
      expect(h.count("outcomes") + h.count("capi_queue")).toBe(0);
    });
  });

  it("replaces the spend table on each spend upload", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    const head = "Ad ID,Ad name,Ad set ID,Campaign ID,Amount spent (INR),Impressions,Link clicks";
    const week1 = `${head}\n111,meta_stpl_sal_a_reel_v1,s1,c1,"1,200.50",10000,120\n222,meta_stpl_biz_b_reel_v1,s2,c1,800,9000,90\n`;
    const r1 = await (await h.adminPost("/api/admin/upload/spend", week1, "text/csv")).json();
    expect(r1).toMatchObject({ rows: 2, skipped: [] });
    expect(h.rows("SELECT ad, ad_name, spend, impressions, clicks FROM spend ORDER BY ad")).toEqual([
      { ad: "111", ad_name: "meta_stpl_sal_a_reel_v1", spend: 1200.5, impressions: 10000, clicks: 120 },
      { ad: "222", ad_name: "meta_stpl_biz_b_reel_v1", spend: 800, impressions: 9000, clicks: 90 },
    ]);
    await h.adminPost("/api/admin/upload/spend", `${head}\n111,meta_stpl_sal_a_reel_v1,s1,c1,2500,20000,240\n`, "text/csv");
    expect(h.rows("SELECT ad, spend FROM spend")).toEqual([{ ad: "111", spend: 2500 }]);
    const wrong = await h.adminPost("/api/admin/upload/spend", "Ad ID,Clicks\n1,2\n", "text/csv");
    expect(wrong.status).toBe(400);
    expect(h.count("spend")).toBe(1); // a wrong file never empties the table
  });

  it("previews an import without writing anything", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    const res = await h.adminPost("/api/admin/preview", { kind: "partner", csv: "Sub ID,Lead Status,Loan Amount\npc_preview001,Disbursed,100000\n" });
    expect(await res.json()).toMatchObject({ rows: [{ subId: "pc_preview001", stage: "disbursed", amount: 100000 }], skipped: [] });
    const spend = await (await h.adminPost("/api/admin/preview", { kind: "spend", csv: "Ad ID,Amount spent (INR)\n111,500\n" })).json();
    expect(spend.rows).toEqual([expect.objectContaining({ ad: "111", spend: 500 })]);
    expect((await h.adminPost("/api/admin/preview", { kind: "other", csv: "" })).status).toBe(400);
    expect(["outcomes", "spend", "uploads", "capi_queue"].map(h.count)).toEqual([0, 0, 0, 0]);
  });

  it("validates, stores and activates rules, and rolls back", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    expect(await (await h.admin("/api/admin/rules")).json()).toEqual({ active: DEFAULT_RULES, history: [], proposal: null });

    const badCut = await h.adminPost("/api/admin/rules", { rules: { ...DEFAULT_RULES, version: "bad.1", tiers: { A: 2, B: 3 } } });
    expect(badCut.status).toBe(400);
    expect((await badCut.json()).errors).toContain("tier A cut must be above tier B cut");
    for (const rules of [{ version: "bad.2" }, { ...DEFAULT_RULES, version: "bad.3", points: { ...DEFAULT_RULES.points, emiBand: ["x", 0, 0, 0] } }, { ...DEFAULT_RULES, version: "has spaces" }, null]) {
      const res = await h.adminPost("/api/admin/rules", { rules });
      expect(res.status, JSON.stringify(rules)?.slice(0, 40)).toBe(400);
      expect((await res.json()).errors.length).toBeGreaterThan(0);
    }
    expect(h.count("rules")).toBe(0);

    const next: RuleSet = { ...DEFAULT_RULES, version: "2026-12-06.test", directShare: 0.2 };
    const stored = await (await h.adminPost("/api/admin/rules", { rules: next, note: "control arm to 20%" })).json();
    expect(stored.active).toEqual(next);
    expect(stored.history.map((x: Row) => [x.version, x.active, x.note])).toEqual(expect.arrayContaining([
      ["2026-12-06.test", true, "control arm to 20%"], [DEFAULT_RULES.version, false, "built-in defaults"],
    ]));
    expect((await (await h.call("/api/config")).json()).rulesVersion).toBe("2026-12-06.test");

    expect((await h.adminPost("/api/admin/rules", { rules: { ...next, directShare: 0.3 } })).status).toBe(409); // a version names one set

    const back = await (await h.adminPost("/api/admin/rules/activate", { version: DEFAULT_RULES.version })).json();
    expect(back.active).toEqual(DEFAULT_RULES);
    expect(Number(h.one("SELECT count(*) AS n FROM rules WHERE active = 1").n)).toBe(1);
    expect((await h.adminPost("/api/admin/rules/activate", { version: "never.stored" })).status).toBe(404);
  });

  it("serves a dashboard that matches core's buildDashboard on the same data", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    const data = synthetic({ seed: 11, clicks: 1500 });
    await seed(h, data);
    const planInput: PlanInput = { ...DEFAULT_PLAN, budget: 40000 };
    const adNames = { [data.ads[0].id]: "renamed in settings" };
    expect((await h.adminPost("/api/admin/settings", { plan: planInput, adNames })).status).toBe(200);
    expect((await h.adminPost("/api/admin/settings", { plan: { ...planInput, cpc: -1 } })).status).toBe(400);

    const now = Date.UTC(2026, 11, 7, 6, 0);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    const served = await (await h.admin("/api/admin/dashboard")).json();
    const sorted = [...data.clicks].sort((a, b) => a.ts - b.ts || a.subId.localeCompare(b.subId));
    const expected = buildDashboard({
      clicks: sorted, outcomes: data.outcomes, spend: data.spend, rules: DEFAULT_RULES, plan: plan(planInput, DEFAULT_RULES),
      adNames: { ...adNames }, capiPending: 0, generatedAt: new Date(now).toISOString(),
      settings: { PARTNER_URL: false, ADMIN_TOKEN: true, META_PIXEL_ID: false, META_CAPI_TOKEN: false },
    });
    expect(served).toEqual(JSON.parse(JSON.stringify(expected)));
    expect(served.totals.clicks).toBe(1500);
    // the dashboard page fetches the inputs and runs core itself: the same numbers, with no arithmetic in the Worker
    const inputs = await (await h.admin("/api/admin/inputs")).json();
    expect(JSON.parse(JSON.stringify(buildDashboard(inputs)))).toEqual(served);
  });

  it("exports clicks with outcomes and without IP, user agent, fbc or fbp", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    const data = synthetic({ seed: 3, clicks: 200 });
    await seed(h, data);
    await h.post("/api/event", { sid: "pc_export0001", name: "PageView", eventId: "PageView.x1", fbp: "fb.1.1764900000000.42", fbclid: "Zz9" });
    const res = await h.admin("/api/admin/export.csv");
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="clicks.csv"');
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const text = await res.text();
    const header = text.split("\n")[0].split(",");
    expect(header).toEqual([...CLICK_COLUMNS]);
    expect(header.filter((c) => /^(ip|ua|fbc|fbp|user_agent)$/.test(c))).toEqual([]);
    expect(text).not.toContain(IP);
    expect(text).not.toContain("SyntheticBrowser");
    expect(text).not.toContain("Zz9");
    expect(text.trim().split("\n")).toHaveLength(1 + 201);
    const sorted = [...data.clicks].sort((a, b) => a.ts - b.ts || a.subId.localeCompare(b.subId));
    expect(text.startsWith(exportClicksCsv(sorted, data.outcomes).trimEnd())).toBe(true);
  });

  it("pushes pending CAPI rows, expires those Meta would refuse, and records failures", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN, ...META });
    const now = Date.now();
    await seed(h, { clicks: [click("pc_pushpush01", now - 2 * DAY), click("pc_pushpush02", now - 9 * DAY)] });
    h.db.sqlite.exec("UPDATE clicks SET fbc = 'fb.1.1764900000000.Zz9'");
    const q = h.db.sqlite.prepare("INSERT INTO capi_queue (event_id, sub_id, name, ts, value) VALUES (?, ?, 'Disbursed', ?, ?)");
    q.run("Disbursed.pc_pushpush01", "pc_pushpush01", now - DAY, 2000);
    q.run("Disbursed.pc_pushpush02", "pc_pushpush02", now - 8 * DAY, 1500);

    expect(await (await h.adminPost("/api/admin/capi/push", {})).json()).toEqual({ sent: 1, failed: 0, pending: 0 });
    expect(h.rows("SELECT event_id, status, attempts FROM capi_queue ORDER BY event_id")).toEqual([
      { event_id: "Disbursed.pc_pushpush01", status: "sent", attempts: 1 },
      { event_id: "Disbursed.pc_pushpush02", status: "expired", attempts: 0 },
    ]);
    expect(h.one("SELECT sent_at FROM capi_queue WHERE status = 'sent'").sent_at).toBeGreaterThanOrEqual(now);
    const [event] = metaBodies()[0].data as { event_name: string; custom_data: Row; user_data: Row }[];
    expect(event.event_name).toBe("Purchase");
    expect(event.custom_data).toEqual({ currency: "INR", value: 2000 });
    expect(event.user_data).toMatchObject({ fbc: "fb.1.1764900000000.Zz9", client_ip_address: IP, client_user_agent: BROWSER });

    q.run("Disbursed.pc_pushpush03", "pc_pushpush01", now - DAY, 1000);
    metaReply = () => new Response("upstream down", { status: 503 });
    expect(await (await h.adminPost("/api/admin/capi/push", {})).json()).toEqual({ sent: 0, failed: 1, pending: 1 });
    metaFetch.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await (await h.adminPost("/api/admin/capi/push", {})).json()).toEqual({ sent: 0, failed: 1, pending: 1 });
    expect(h.one("SELECT status, attempts, last_error FROM capi_queue WHERE event_id = 'Disbursed.pc_pushpush03'")).toEqual({ status: "pending", attempts: 2, last_error: "fetch failed" });
  });

  it("re-fits on demand and stores the proposal for GET /rules", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    const res = await (await h.adminPost("/api/admin/refit", {})).json();
    expect(res).toMatchObject({ enough: false, n: 0 });
    expect((await (await h.admin("/api/admin/rules")).json()).proposal).toEqual(res);
    const report = await (await h.adminPost("/api/admin/report", {})).json();
    expect(report.markdown).toMatch(/^# Weekly report/);
    expect(h.rows("SELECT markdown IS NOT NULL AS md, refit IS NOT NULL AS rf FROM reports ORDER BY id")).toEqual([{ md: 0, rf: 1 }, { md: 1, rf: 0 }]);
  });
});

describe("results computed by the dashboard page", () => {
  it("stores a re-fit proposal and a report sent by the page, and refuses malformed ones", async () => {
    const h = harness({ ADMIN_TOKEN: TOKEN });
    const data = synthetic({ seed: 5, clicks: 3000 });
    await seed(h, data);
    const proposal = refit(data.clicks, data.outcomes, DEFAULT_RULES, { minN: 50, minD: 2 });
    expect((await h.adminPost("/api/admin/refit", { proposal })).status).toBe(200);
    expect((await (await h.admin("/api/admin/rules")).json()).proposal).toEqual(JSON.parse(JSON.stringify(proposal)));
    expect((await h.adminPost("/api/admin/refit", { proposal: { enough: "yes" } })).status).toBe(400);
    if (proposal.enough) {
      const broken = { ...proposal, proposed: { ...proposal.proposed, amounts: [] } };
      expect((await h.adminPost("/api/admin/refit", { proposal: broken })).status).toBe(400);
    }
    expect(await (await h.adminPost("/api/admin/report", { markdown: "# Weekly report\n\nfrom the page\n" })).json()).toEqual({ markdown: "# Weekly report\n\nfrom the page\n" });
    expect((await h.adminPost("/api/admin/report", { markdown: 42 })).status).toBe(400);
    expect(h.rows("SELECT markdown IS NOT NULL AS md, refit IS NOT NULL AS rf FROM reports ORDER BY id")).toEqual([{ md: 0, rf: 1 }, { md: 1, rf: 0 }]);
  });
});

describe("weekly cron", () => {
  const now = Date.UTC(2026, 11, 7, 0, 30);

  it("clears match keys after 90 days, pushes the queue, stores a report and a proposal it does not apply on thin data", async () => {
    const h = harness({ ...META, AUTO_APPLY_WEIGHTS: "true" });
    await seed(h, { clicks: [click("pc_cronold001", now - 91 * DAY), click("pc_cronnew001", now - 2 * DAY)] });
    h.db.sqlite.exec("UPDATE clicks SET fbc = 'fb.1.1764900000000.Zz9', fbp = 'fb.1.1764900000000.42'");
    h.db.sqlite.prepare("INSERT INTO capi_queue (event_id, sub_id, name, ts, value) VALUES ('Disbursed.pc_cronnew001', 'pc_cronnew001', 'Disbursed', ?, 2000)").run(now - DAY);

    await h.cron(now);

    expect(h.rows("SELECT sub_id, ip, ua, fbc, fbp FROM clicks ORDER BY sub_id")).toEqual([
      { sub_id: "pc_cronnew001", ip: IP, ua: BROWSER, fbc: "fb.1.1764900000000.Zz9", fbp: "fb.1.1764900000000.42" },
      { sub_id: "pc_cronold001", ip: null, ua: null, fbc: null, fbp: null },
    ]);
    expect(h.one("SELECT status FROM capi_queue").status).toBe("sent");
    expect(metaFetch).toHaveBeenCalledTimes(1);
    const report = h.one("SELECT markdown, refit FROM reports");
    expect(String(report.markdown)).toMatch(/^# Weekly report/);
    expect(JSON.parse(String(report.refit))).toMatchObject({ enough: false });
    expect(h.count("rules")).toBe(0); // not enough data: nothing applied even with AUTO_APPLY_WEIGHTS
  });

  it("activates the re-fit only when AUTO_APPLY_WEIGHTS is \"true\" and the data was enough", { timeout: 60_000 }, async () => {
    const h = harness({ AUTO_APPLY_WEIGHTS: "false" });
    await seed(h, synthetic({ seed: 5, clicks: 40000, startMs: now - 30 * DAY }));

    await h.cron(now);
    const proposal = JSON.parse(String(h.one("SELECT refit FROM reports").refit));
    expect(proposal).toMatchObject({ enough: true, proposed: { version: "2026-12-07.refit" } });
    expect(h.count("rules")).toBe(0);

    h.env.AUTO_APPLY_WEIGHTS = "true";
    await h.cron(now);
    const active = h.one("SELECT version, body, note FROM rules WHERE active = 1");
    expect(active.version).toBe("2026-12-07.refit");
    expect(JSON.parse(String(active.body))).toEqual(proposal.proposed);
    expect(h.count("reports")).toBe(2);
    expect((await (await h.call("/api/config")).json()).rulesVersion).toBe("2026-12-07.refit");
  });
});
