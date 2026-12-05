# Spec: STPL ad funnel ("Paisa Check")

What this repository is meant to do, in full. `docs/CONTEXT.md` explains why it is built this way and what
has happened so far; `docs/STATUS.md` says what is closed and what is still open. When the spec and the
code disagree, fix one of them in the same change and say which in `docs/CONTEXT.md`.

---

## 1. What we are building

A performance-marketing funnel that sends Meta ad traffic to a partner's small-ticket personal loan
(STPL, under ₹10 lakh) journey through a short check page of our own.

```
Meta ad ──► Check page (ours, 4 taps, ~20 s) ──► Partner STPL journey (UTM link + sub_id)
              │  logs answers, fires events           │
              ▼                                       ▼
        Our database (clicks, answers)          Partner's weekly report (sub_id, status, amount)
              └──────────── weekly loop: join, score, re-fit, teach Meta, act ────────────┘
```

* **The check page** asks four things in taps (amount, how they earn, monthly income, credit track +
  existing EMIs), shows a realistic loan range and EMI, and hands off to the partner link with a `sub_id`.
  It filters out profiles lenders turn away, steers people to an amount their income can carry, and gives
  Meta a "Qualified" event to optimise towards.
* **The weekly loop** joins the partner's report to our click log by `sub_id`, scores revenue per click by
  ad and by profile, re-fits the eligibility weights, sends disbursals back to Meta as offline conversions
  with their payout value, and recommends which ads to pause, scale or remake.
* **The admin dashboard** shows the funnel, per-ad economics, profiles, uploads, the weekly report and the
  rules in force.
* **The ads**: ten 9:16 video ads with copy, each built around one real need and one honest promise
  ("know your right amount and EMI before you apply").

## 2. Hard rules (never break these)

1. **No personal data in this repository.** The repo is public. No partner reports, no click logs, no
   customer data, no keys, no partner URLs with credentials. Real data lives only in the database and in
   `data/` (git-ignored). Sample data is synthetic and says so.
2. **Nothing sensitive goes to Meta.** Meta receives events (`PageView`, `BridgeStart`, `Qualified`,
   `OutboundClick`, `Disbursed`) and, for disbursals, a payout value. Never the answers, income, credit
   track, tier or any financial status.
3. **Honest claims only.** No "instant", "guaranteed", "pre-approved", "no CIBIL impact" (applying runs a
   credit check), no speed or lender-count claim unless the partner confirms it in writing (then only on the
   check page). Every amount on the page is labelled an estimate ("andaaza"); the lender decides.
4. **Disclosures on every page:** we are a marketing partner, not a lender; loans are from RBI-regulated
   lenders via a partner platform; applying runs a credit check; link to privacy policy and grievance
   contact.
5. **Free to run.** Everything deploys on free tiers: the check page on GitHub Pages (demo) or Cloudflare
   Pages; the API on a Cloudflare Worker with D1 (SQLite); CI on GitHub Actions. Cloudflare's free plan
   allows commercial use; Vercel's Hobby plan does not, so it is not used.
6. **Separate from Credilo.** Own brand, own Meta Business Manager and ad account, no Credilo assets.

## 3. Repository layout

```
packages/core      pure TypeScript logic, no I/O; the single place every rule and number lives
apps/web           Vite multi-page site: check page (index), privacy, terms, admin dashboard
apps/worker        Cloudflare Worker: /go redirect + split, /api/event, admin API, CAPI, weekly cron; D1
tools              CLI: weekly loop on CSV files, synthetic data generator
ads                the ten ads: briefs, scripts, copy, scene sources, render notes
docs               this brief, status, runbook, Meta setup, partner integration, compliance
```

## 4. The check page

Mobile-first, loads in under a second inside Meta's in-app browser (no framework, under 30 KB of JS),
Hinglish copy (Roman script) with an English toggle. No typing anywhere.

| Step | Question | Options |
|---|---|---|
| 1 | Kitna loan chahiye? | ₹30,000 · ₹50,000 · ₹1 lakh · ₹2 lakh · ₹5 lakh · ₹8 lakh (single amounts, so the EMI shown is for exactly what was tapped) |
| 2 | Aap kya karte hain? | Salaried (salary into bank) · Business with GST/ITR · Business without GST/ITR · Doctor/CA/professional · Not working |
| 3 | Monthly income | Salaried/professional: in-hand bands. Business: monthly bank credits bands |
| 4 | Late on any EMI/card in 12 months? + EMIs paid now | Never · 1–2 times · 3+ times · Never borrowed; EMI bands |
| 5 | Result | Affordable range + EMI for the asked amount, "start with ₹X" suggestion if it doesn't fit, what to keep ready, CTA to partner |

* **Affordability** (all in `packages/core/src/rules.ts`, configurable): FOIR 40% below ₹25,000 income,
  else 50%; minus existing EMIs; tenure 12 months below ₹25,000, else 24; assumed rate 24% a year; business
  income taken as 25% of monthly bank credits. Range shown = 60%–100% of the affordable amount, rounded.
* **Scoring** (configurable weights): credit track (never late +3, never borrowed +1, 1–2 late −1, 3+
  late exits), work type (salaried/professional +2, business with papers +1), income band (top two +3,
  middle +2), EMIs (none +1, ₹10k+ −1), asked amount fits +1. Tiers: A ≥ 6, B 3–5, C < 3. Exits: not
  working, lowest income band, 3+ late. A and B fire `Qualified`; C and exits do not. Exits see a kind
  screen with three practical steps and may still continue ("Fir bhi offers dekhein").
* **Hand-off**: `PARTNER_URL` plus `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` (ad id),
  `utm_term` (ad set) carried from the ad, and `sub_id` (our click id). Prefill parameters only if the
  partner supports them.
* **Split test**: 15% of new visitors (configurable) are sent straight to the partner link with a
  `sub_id` and `arm=direct`, logged, so the page's lift can be measured.
* **Events**: `PageView` on load, `BridgeStart` on first tap, `Qualified` on a qualified result,
  `OutboundClick` on hand-off. Each has an `event_id` shared by the browser pixel and the server CAPI call
  for de-duplication. With no API configured the page runs in demo mode and keeps events in the console.

## 5. The API (Cloudflare Worker + D1)

* `GET /go?...` — server-side split and redirect; creates a click with `sub_id`, stores UTM fields,
  `fbclid`→`fbc`, `fbp`, user agent and IP (for CAPI matching only; retained 90 days).
* `POST /api/event` — check-page events and answers for a `sub_id`; computes tier server-side with the
  same core code (never trusts the client's tier); fires CAPI for `PageView`, `BridgeStart`, `Qualified`,
  `OutboundClick` when Meta is configured.
* Admin API (bearer `ADMIN_TOKEN`): `GET /api/admin/overview`, `/ads`, `/profiles`, `/report`, `/rules`;
  `POST /api/admin/upload/partner` (partner CSV), `/upload/spend` (Meta export CSV), `/rules` (new
  weights version), `/capi/push` (send pending disbursals); `GET /api/admin/export.csv`.
* Weekly cron (Monday 06:00 IST): build the report, re-fit weights (proposed, not auto-applied unless
  `AUTO_APPLY_WEIGHTS=true`), push pending disbursals to CAPI.
* D1 schema in `apps/worker/migrations`. Tests run the Worker handler against Node's built-in SQLite.

## 6. The weekly loop

1. Import the partner report (columns mapped by name, case-insensitive: sub_id, status, loan/disbursed
   amount, payout, dates) and the Meta spend export (ad id/name, spend, impressions, clicks).
2. Join to clicks by `sub_id`; unmatched rows are reported, never dropped silently.
3. Scoreboard per ad, ad set, tier, answer bucket and day: clicks, completions, qualified, hand-offs,
   journey starts, offers, disbursals, revenue, spend, revenue per click, ROAS, cost per disbursal.
4. Re-fit: per answer bucket, smoothed disbursal rate `(d + k·p0)/(n + k)` (k = 50); new weights =
   log-odds against the base rate, clamped; tiers re-cut to keep A ≈ top 30% of qualified traffic.
5. Recommendations: pause an ad at ₹1,500 spend with no offer; scale +20% when revenue per click ≥ 1.3×
   target for 3 days; never judge under 300 clicks; refresh creatives at frequency > 3.
6. Teach Meta: `Disbursed` offline events (CAPI, `action_source=website`, value = our payout, currency
   INR) for matched clicks with `fbc`/`fbp`/IP/UA, once per `sub_id`.

## 7. Admin dashboard

Overview (funnel by day, target vs actual revenue), Ads (table with every metric above, sortable,
recommendation badges), Profiles (tiers and answer buckets with outcome rates), Uploads (partner and spend
CSVs with a preview and mapping check), Weekly report (the same markdown the cron writes), Rules (current
weights and history), Settings check (which keys are configured). Works with synthetic data before launch.

## 8. Ads

Ten 9:16 videos (15–20 s) plus copy, Hindi-first, call-to-action button "Learn more". Angles: month-end
cash gap, credit-card minimum due, school fees, wedding season, hospital deposit, season stock, ₹1 lakh EMI
calculator, one bank said no, agent's commission, "₹5 lakh maanga, ₹50 hazaar mila". Each one needs a
brief, script, on-screen copy, primary text, headline, description, naming key
(`meta_stpl_{segment}_{angle}_{format}_v{n}`), and a guardrail note. Built on the motion pipeline in
`anandsingh8687/credilo_final` (`marketing/ads`), voiced with Gemini TTS through OpenRouter.

## 9. Quality bar

* `npm test` (vitest) covers every rule in core, the parsers, the join, the re-fit, the
  recommendations and the CAPI payloads; the Worker handler against SQLite; Playwright walks the check page
  through every branch at 390 px and checks disclosures, no horizontal scroll and tap targets ≥ 44 px.
* `npm run build` produces the static site and the Worker bundle; CI runs lint, typecheck, test and build
  on every push.
* No network calls in tests. No secrets in the repo. Every user-facing number is an estimate and says so.

## 10. Deployment

* **Now (demo, no account needed):** GitHub Pages serves the check page in demo mode with a "test
  build" ribbon and `noindex`.
* **Production (free):** Cloudflare Pages for `apps/web`, a Cloudflare Worker + D1 for `apps/worker`,
  deployed by `.github/workflows/deploy-cloudflare.yml` once `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` are set. Secrets: `ADMIN_TOKEN`, `META_PIXEL_ID`, `META_CAPI_TOKEN`,
  `PARTNER_URL`.

## 11. Done means

The owner can open the demo URL on a phone and walk the check page; run `npm run demo` locally to see
the dashboard filled with synthetic data; upload a partner CSV and see the join and the report; and, after
setting the Cloudflare and Meta keys, deploy with one workflow run. Everything still needing the owner is
listed in `docs/STATUS.md` under "Needs you".
