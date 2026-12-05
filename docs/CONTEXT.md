# Project context: the memory of this repository

> **Rule:** every session that changes anything adds an entry to the *Session log* at the bottom
> (newest first) and corrects anything above that is no longer true. See `AGENTS.md` §2. CI checks it.

Last reviewed: 2026-12-06.

---

## 1. The business in one paragraph

The owner has a referral tie-up with a large Indian consumer-finance platform ("the partner") for its
**small-ticket personal loan (STPL)** journey: loans under ₹10 lakh for salaried people and small-business
owners, given by RBI-regulated lenders on the partner's platform. We are paid a **payout per disbursed loan**
(assumed 2% of the amount until the partner confirms; configurable). We buy traffic on **Meta (Facebook and
Instagram)** and send it, through a short check page of our own, to the partner's journey with a tracking id
(`sub_id`). The month's goal: **spend ₹50,000, earn at least ₹1,50,000** (ROAS 3×), and build the loop that
makes every following month better than the last.

## 2. Why it is built this way (decisions)

| # | Decision | Why |
|---|---|---|
| D1 | **A check page between the ad and the partner**, not a direct link and not a WhatsApp flow | The page filters out profiles lenders refuse (saving the partner's credit checks and our reputation), steers people to an amount their income carries, gives Meta a *Qualified* signal to optimise on, and records answers so we learn which profiles disburse. WhatsApp adds a step and an opt-in for no gain at this ticket size. |
| D2 | **15% of visitors go straight to the partner** (control arm) | Without it we cannot prove the page earns more per click than the plain link. Configurable (`directShare`). |
| D3 | **Four taps, no typing, no name/number/PAN** | Meta's in-app browser drops people at every field. Asking for nothing personal also keeps us out of storing personal data. |
| D4 | **Affordability rules**: FOIR 40% under ₹25k income else 50%; tenure 12 or 24 months; 24% a year assumed; business income = 25% of monthly bank credits; range shown = 60–100% of the affordable amount, rounded down to ₹5,000 | Conservative, explainable, close to how small-ticket lenders underwrite. All in `packages/core/src/rules.ts`. |
| D5 | **Points and tiers**: credit track, work type, income band, existing EMIs, whether the ask fits. Tiers A ≥ 6, B 3–5, C < 3, X = exit (not working, lowest income band, late 3+ times) | Starting weights came from an internal analysis of past loan files (which signals separate approvals from rejections). The figures from that analysis are **deliberately not in this public repo**; only the resulting weights are. The weekly re-fit replaces them with what the partner's outcomes show. |
| D6 | **Weekly loop**: partner report + Meta spend export → join on `sub_id` → scoreboard → re-fit (smoothed `(d + k·p0)/(n + k)`, k = 50; re-fit only with ≥ 200 hand-offs and ≥ 10 disbursals) → recommendations → disbursals sent to Meta | The partner shares disbursal data; turning it into Meta's optimisation signal (value = our payout) is what makes the ad spend learn. |
| D7 | **Events**: `PageView`, `BridgeStart` (first tap), `Qualified` (→ Meta *Lead*), `OutboundClick` (→ *PartnerHandoff*), `Disbursed` (→ *Purchase* with value). Pixel and server send the same `event_id` | Standard names let Meta optimise directly; shared ids de-duplicate browser and server copies. |
| D8 | **Only events and a payout value reach Meta** | Financial status is sensitive; Meta's policies and Indian data law both point the same way. |
| D9 | **Honest-claims list** (`copy.ts` `BANNED`): no instant, guaranteed, pre-approved, no-CIBIL-impact, paperless, minutes, lender or bank counts, cheapest | The partner checks credit and uses many lenders, but we cannot promise outcomes or speed; and Meta rejects such claims in financial ads. |
| D10 | **The partner is never named** in ads or on the page | The owner's instruction; the partner runs its own brand campaigns. |
| D11 | **Free stack**: GitHub Pages (demo), Cloudflare Pages + Worker + D1 (production), GitHub Actions | Cloudflare's free plan allows commercial use; Vercel Hobby does not. No server to look after. |
| D12 | **Brand is a placeholder: "Paisa Check"** | Owner to choose the final name and domain; it is one constant (`VITE_BRAND`). |
| D13 | **Ten ads, one angle each**, Hindi-first, 9:16, CTA *Learn more*, naming `meta_stpl_{segment}_{angle}_{format}_v{n}` | Each angle is a real moment of need; the promise is the same everywhere: "know your right amount and EMI before you apply". |
| D14 | **Recommendations**: pause at ₹1,500 spend with no offer; never judge under 300 clicks; scale +20% when ROAS ≥ 1.3× target; pause when ROAS < 0.5× target after 600 clicks | Written rules so the weekly decision is the same whoever makes it. `packages/core/src/recommend.ts`. |
| D15 | **Ads are first person**: a character talks about their own moment, then the brand narrator says the one promise. The brand name is never spoken | Meta rejects ads that assert the viewer's personal finances ("you are in debt"); a character's own story does not. An unspoken brand means renaming it needs no new voice. |
| D16 | **The ads' phone shows the real page**, captured by `ads/tools/shots.ts`, and every figure in an ad is computed or tested against `packages/core` | A mock-up drifts from the product and becomes a claim the page does not make. |
| D17 | **Event ids never carry the sub_id**: random for page events, a hash of the sub_id for disbursals | Meta needs a de-duplication key, not our click id. |
| D18 | **Loan amounts are single values** (₹30,000, ₹50,000, ₹1, 2, 5, 8 lakh), and `lakh()` rounds **down** | A range like "₹3–5 lakh" makes the EMI ambiguous; rounding up would overstate what the income carries. |
| D19 | **The dashboard's arithmetic runs in the browser**: the Worker serves raw inputs and stores what the page computes; the cron does retention and Meta sends first | Cloudflare's free plan gives a request 10 ms of CPU; core over 5,000 clicks takes about 0.3 s. The demo already ran core in the browser, so live mode now does the same. |

## 3. How it works

```
Meta ad (utm_* = campaign, ad set, ad ids; fbclid)
   │
   ▼
/go  (Worker)  ── new sub_id ── 15% ──► partner link ?utm_*&sub_id     (arm = direct)
   │ 85%
   ▼
Check page (apps/web)  4 taps → result (range, EMI, what to keep ready) → "Continue" → /go/out → partner link
   │ events: PageView, BridgeStart, Qualified, OutboundClick (pixel + server, shared event_id)
   ▼
D1 (clicks, events, outcomes, spend, rules, reports, capi_queue)
   ▲
   │ weekly: partner CSV + Meta spend CSV uploaded in the dashboard (or by the CLI)
   │ cron Monday 06:00 IST: report, re-fit proposal, Disbursed → Meta CAPI
```

* **`packages/core`**: all logic, no I/O. Eligibility, rules, CSV import, join, scoreboard, re-fit,
  recommendations, CAPI payloads, plan and pace, weekly report, synthetic data, page copy.
* **`apps/web`**: the check page (`index.html`), `privacy.html`, `terms.html`, and the admin dashboard
  (`admin.html`). Plain TypeScript and CSS, built by Vite. Runs in demo mode when no API is configured.
* **`apps/worker`**: Cloudflare Worker + D1: `/go`, `/api/event`, admin API, CAPI sender, weekly cron.
* **`tools`**: CLI for the weekly loop on CSV files, the demo, synthetic data, the lint.
* **`ads`**: the ten ads. `ads.json` holds the words, the copy and the casting. `tools/` records the voices and music,
  captures the page and renders; `scene/` draws a frame at any time *t*. Generated files go to `ads/out/` (git-ignored).

## 4. Glossary

* **STPL**: small-ticket personal loan (here, under ₹10 lakh).
* **FOIR**: fixed obligations to income ratio; the share of monthly income all EMIs may take.
* **sub_id**: our click id, `pc_` + 10 characters; travels to the partner and comes back in its report.
* **Hand-off**: a visitor reaching the partner's journey from us.
* **Disbursal**: the loan paid out; the only event we are paid for.
* **CAPI**: Meta's Conversions API, server-to-server events.
* **ROAS**: revenue (our payouts) ÷ ad spend.
* **Tier**: A, B, C or X (exit), from the points.

## 5. Where things stand

See `docs/STATUS.md` for the item-by-item list. In one line: code, tests, docs and ads are built by the
agent; everything that needs an account, a signature or a decision is listed there under *Needs the owner*.

---

## Session log (newest first)

### 2026-12-06: first build (agent, overnight)

* Built the monorepo from the spec:
  * core logic with tests;
  * the check page and the dashboard;
  * the Worker with D1, CAPI and the cron (built by a sub-agent against `docs/API.md`, then reviewed);
  * CLI tools;
  * CI, the GitHub Pages demo and the Cloudflare deploy workflows;
  * the ten ads.
* Changes made while building, each recorded as a decision above:
  * loan amounts became single values (D18);
  * event ids stopped carrying the sub_id after the Worker review flagged it (D17);
  * the ads became first-person stories (D15) with the real page on the phone (D16).
* The claims lint now reads only what a customer sees: the page, its scripts and the ads' words. It skips
  stylesheets ("100%" is a width there), the token-gated dashboard, and the guardrail notes in `ads.json`, which
  name banned words on purpose. Devanagari forms of the banned claims were added, because the voice scripts are in
  Devanagari.
* Ads: 29 voice lines and four music beds through OpenRouter cost about US$0.11. Rendered at 540×960 (previews)
  and 1080×1920 (upload), and handed to the owner outside git. Re-render with `ads/tools/render.mjs`.
* Renamed the earlier build brief to `docs/SPEC.md`, because the owner asked for the work, not a prompt.
* Added this file and the rule that every session updates it, enforced by `npm run lint` in CI.
* Pushed straight to `main`, because the repository was empty. Later work goes through pull requests.
* GitHub Pages could not be switched on from the session (repository settings are out of its reach). The Pages
  workflow now checks first and stops with a notice, instead of failing, until the owner turns it on.
* The live dashboard now computes in the browser (D19). The Worker's own estimate was that core over all rows would
  far exceed the free plan's CPU limit at launch volume.
* A Worker test was intermittent, because parallel background sends to Meta arrive in any order. It now compares
  the sends by event id; it passed 25 runs in a row.
* What is done and what is open: `docs/STATUS.md`.
