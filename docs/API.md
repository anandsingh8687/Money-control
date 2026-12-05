# API and data contract

The check page (`apps/web`) and the Worker (`apps/worker`) meet here. Change this file in the same commit as
any change to either side of it.

One Cloudflare Worker serves **both** the static site (Workers static assets, built from `apps/web/dist`) and
the API, on one origin, so there is no CORS and the ad link, the page and the hand-off share cookies.
`wrangler.toml` sets `run_worker_first = true`; the Worker handles the routes below and passes everything
else to `env.ASSETS.fetch(request)`.

## Configuration

| Name | Kind | Meaning |
|---|---|---|
| `PARTNER_URL` | secret | The partner's STPL link (with its own UTM fields). Never in git. Unset → hand-offs go to `/partner-demo.html`. |
| `ADMIN_TOKEN` | secret | Bearer token for `/api/admin/*`. Unset → admin API answers 503. |
| `META_PIXEL_ID` | var | Pixel (dataset) id. Unset → no pixel, no CAPI. |
| `META_CAPI_TOKEN` | secret | Conversions API access token. Unset → no CAPI (events still stored). |
| `META_TEST_EVENT_CODE` | var | Optional; sent with every CAPI call while testing in Events Manager. |
| `META_API_VERSION` | var | Graph API version, default `v21.0`. |
| `AUTO_APPLY_WEIGHTS` | var | `"true"` lets the weekly re-fit activate its proposal; default `"false"` (proposal only). |
| `BRAND` | var | Brand name served by `/api/config`; default `Paisa Check`. |

## Public routes

### `GET /go?utm_source&utm_medium&utm_campaign&utm_term&utm_content&fbclid`

The link every ad points at.

1. Known crawlers (`facebookexternalhit`, `Facebot`, `bot`, `crawler`, `spider`, `preview` in the user agent)
   are redirected to `/` and **not** logged.
2. Otherwise a new `sub_id` (`newSubId()`) is created; `arm = unitHash(subId) < rules.directShare ? "direct" : "page"`.
3. A `clicks` row is inserted with the UTM fields, `fbc = fbcFrom(fbclid, now)`, `fbp` from the `_fbp` cookie,
   IP (`CF-Connecting-IP`), user agent, the active rules version.
4. `direct` → `302` to `partnerUrl(PARTNER_URL, utm, subId)`. `page` → `302` to `/?sid=<subId>&<utm…>` with
   `Set-Cookie: pc_sid=<subId>; Path=/; Max-Age=86400; SameSite=Lax; Secure; HttpOnly`.

### `GET /go/out?sid=<subId>&eid=<eventId>`

The page's "Continue" button. Marks the click `handed_off = 1`, stores an `OutboundClick` event (id `eid`, so
the browser pixel's copy de-duplicates), sends it to CAPI as `PartnerHandoff`, and `302`s to
`partnerUrl(PARTNER_URL, utm from the click, sid)`. An unknown but well-formed `sid` gets a click row
(`arm = page`) first. A malformed `sid` → `302 /`.

### `GET /api/config`

`{ "brand": string, "pixelId": string | null, "demo": false, "rulesVersion": string, "rules": RuleSet }` —
the page uses the served rules so the browser and the server compute the same result. If this request fails
(GitHub Pages), the page runs in demo mode with `DEFAULT_RULES`.

### `POST /api/event`

Body (JSON, under 4 KB):

```json
{ "sid": "pc_…", "name": "PageView" | "BridgeStart" | "Result", "eventId": "…", "url": "…",
  "fbp": "fb.1…", "utm": { "utm_source": "…" }, "fbclid": "…", "answers": { …Answers } }
```

* Unknown well-formed `sid` → a `clicks` row is created (`arm = page`, UTM and `fbclid` from the body).
* `PageView`, `BridgeStart` → stored in `events` (id = `eventId`, `INSERT OR IGNORE`), sent to CAPI.
* `Result` → `parseAnswers` (reject → 400), `assess` with the **active** rules (the browser's view is never
  trusted), update the click (`answers`, `tier`, `points`, `completed = 1`, `qualified`). If qualified, store
  a `Qualified` event with the body's `eventId` and send it to CAPI as `Lead`.
* Response: `{ "ok": true, "tier": "A" | "B" | "C" | "X", "qualified": boolean }`.
* Malformed body or `sid` → 400. CAPI calls run in `ctx.waitUntil` and never delay the response.

## Admin routes (`Authorization: Bearer <ADMIN_TOKEN>`)

| Route | Does |
|---|---|
| `GET /api/admin/dashboard` | `buildDashboard(...)` over everything in D1 (core `DashboardData`), plus `settings` = which of `PARTNER_URL`, `ADMIN_TOKEN`, `META_PIXEL_ID`, `META_CAPI_TOKEN` are configured. |
| `GET /api/admin/inputs` | Everything `buildDashboard` needs (clicks, outcomes, spend, rules, plan, ad names, latest proposal, pending CAPI count, settings, rules history), read from D1 with no arithmetic. The dashboard page runs core on it in the browser, which keeps the Worker inside the free plan's 10 ms CPU limit at any volume. `GET /api/admin/dashboard` still returns the computed result, for scripts. |
| `POST /api/admin/upload/partner` | Body: the partner's CSV (`text/csv`). `importPartner` → upsert `outcomes`, keeping the furthest stage per `sub_id`. A `sub_id` reaching `disbursed` for the first time enqueues a CAPI `Disbursed` (`event_id = disbursedEventId(sub_id)`: `Disbursed.` + 24 hex of a SHA-256 of the sub_id, stable across re-uploads and never the sub_id itself; value = payout). Returns `{ rows, skipped, columns, matched, unmatched, queued }`. Re-uploading the same file changes nothing. |
| `POST /api/admin/upload/spend` | Body: the Meta Ads Manager CSV. `importSpend` → **replaces** the `spend` table (the owner uploads month-to-date each week). Returns `{ rows, skipped, columns }`. |
| `POST /api/admin/preview` | Body `{ kind: "partner" | "spend", csv }` → the import result without writing anything. |
| `GET /api/admin/rules` | `{ active: RuleSet, history: [{ version, createdAt, active, note }], proposal: RefitResult | null }` |
| `POST /api/admin/rules` | Body `{ rules: RuleSet, note? }` → `validateRules` (errors → 400 with the list), store, activate. |
| `POST /api/admin/rules/activate` | Body `{ version }` → activate a stored version (roll back). |
| `POST /api/admin/refit` | Body `{ proposal }`: stores a proposal the dashboard computed with core's `refit` (its rule set must validate). An empty body: runs `refit` on all data here. Either way it returns the stored proposal. |
| `POST /api/admin/capi/push` | Sends pending `capi_queue` rows (batches of 500); returns `{ sent, failed, pending }`. |
| `POST /api/admin/settings` | Body `{ plan?: PlanInput, adNames?: Record<string,string> }` → stored in `settings`. |
| `POST /api/admin/report` | Body `{ markdown }`: stores the report the dashboard built. An empty body: builds it here. Returns `{ markdown }`. |
| `GET /api/admin/export.csv` | Clicks joined to outcomes: sub_id, date, arm, utm fields, answers, tier, flags, stage, amount, payout. **No IP, user agent, fbc or fbp.** |

Admin responses carry `Cache-Control: no-store`. A wrong or missing token → 401 after a constant-time compare.

## Weekly cron (`30 0 * * 1`, Monday 06:00 IST)

1. Clear `ip`, `ua`, `fbc`, `fbp` on clicks older than 90 days.
2. Send pending CAPI rows (events older than 7 days are marked `expired`: Meta rejects them).
3. Re-fit; store the proposal in `reports.refit`; if `AUTO_APPLY_WEIGHTS = "true"` and the re-fit had enough
   data, store and activate the proposed rules.
4. Build and store the weekly report.

## D1 schema

Source of truth: `apps/worker/migrations/0001_init.sql`.

* `clicks(sub_id PK, ts, arm, utm_source, utm_medium, utm_campaign, utm_term, utm_content, fbc, fbp, ip, ua,
  answers JSON, tier, points, completed, qualified, handed_off, rules_version)`
* `events(event_id PK, sub_id, name, ts, url)`
* `outcomes(sub_id PK, stage, amount, payout, date, imported_at, upload_id)`
* `spend(id PK, ad, ad_name, adset, campaign, date, spend, impressions, clicks, upload_id)`
* `uploads(id PK, kind, ts, rows, skipped, columns JSON)`
* `rules(version PK, body JSON, created_at, active, note)`: no row → `DEFAULT_RULES`.
* `capi_queue(event_id PK, sub_id, name, ts, value, status, attempts, last_error, sent_at)`
* `reports(id PK, ts, markdown, refit JSON)`
* `settings(key PK, value JSON)`: `plan`, `adNames`.
