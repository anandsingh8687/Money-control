# Status

> Update this file in the same change as the work (AGENTS.md §2). Each item says what "done" means.

Last updated: 2026-12-06 (first build, finished).

## Closed

Each item was built and then checked with the commands in AGENTS.md §5. All of them pass: 93 unit and integration
tests, three typechecks, the lint, and the browser walk-through.

* **Core logic** (`packages/core`):
  * eligibility, rules, CSV imports, the join on `sub_id`, scoreboard, re-fit and recommendations;
  * CAPI payloads, plan and pace, the weekly report, synthetic data, and the page's copy with its banned-claims list.
* **Check page** (`apps/web`):
  * four taps to a range and an EMI, with an exit screen for profiles lenders refuse;
  * Hinglish and English;
  * privacy and terms pages with draft placeholders, and a partner stand-in for testing;
  * demo mode whenever no API answers.
* **Dashboard** (`apps/web/admin.html`):
  * plan versus actual, ads, profiles, uploads (partner CSV and Meta spend CSV), the weekly report, rules (propose,
    activate, roll back) and settings;
  * runs on synthetic data in demo mode.
* **Worker** (`apps/worker`): one Cloudflare Worker serves the page and the API, with D1 storage.
  * Routes: `/go` (split and sub_id), `/go/out`, `/api/config`, `/api/event`, and twelve admin routes.
  * Meta CAPI: a queue with retries and a 7-day expiry.
  * The Monday cron: report, re-fit, Disbursed events to Meta, and 90-day retention of IPs and user agents.
  * 34 tests against a SQLite stand-in for D1.
* **The dashboard computes in the browser.** The Worker serves the raw inputs (`/api/admin/inputs`) and stores the
  report and re-fit the page computes, so the free plan's 10 ms CPU limit holds at real volume.
  * The weekly cron does the must-happen work first: retention and Meta's disbursals. Its report and re-fit may be
    cut off on the free plan at volume. Nothing is lost, because the dashboard recomputes them, but
    `AUTO_APPLY_WEIGHTS` then needs Workers Paid.
* **Event ids carry no sub_id.** Page events use a random id. A disbursal's id is a hash of the sub_id, the same on
  every upload.
* **CLI loop** (`npm run loop`, `npm run demo`): the weekly loop on CSV files, and a month of synthetic data run
  through it.
* **CI** (`.github/workflows/ci.yml`): typecheck, lint, tests, build and the browser walk-through.
  * The walk-through covers every branch at 320, 390 and 1280 px.
  * It fails on layout, tap-target, disclosure or claim problems.
* **GitHub Pages demo** (`pages.yml`): the page and the dashboard in demo mode, deployed on every push to `main`.
* **Cloudflare deploy** (`deploy-cloudflare.yml`):
  * creates D1, applies migrations, deploys, and pushes the secrets;
  * does nothing until the Cloudflare secrets exist.
* **The ten ads** (`ads/`):
  * scripts and Meta copy (primary text, headline, description, ad names);
  * casting, voices, four music beds, and the real page captured for the phone beat;
  * a renderer, 540×960 previews and 1080×1920 upload versions of all ten.
  * The lint and a test check every word and figure against the rules. See `ads/README.md`.
* **Project memory:** `AGENTS.md`, `CLAUDE.md` and `docs/CONTEXT.md`, plus the lint rule that a code change updates
  CONTEXT.md.

## Open (an agent can do these)

* **Re-render the ad finals after any change** (`node ads/tools/render.mjs --size 1080`). Tonight's 1080×1920
  versions carry the placeholder brand and the synthetic voices. If the owner changes either, re-render; it takes
  about four minutes and costs nothing.
* **A 4:5 cut of each ad for Feed**, if the owner wants Feed placements as well as Reels and Stories.
* **A consent banner for the pixel**, once the owner decides (see below). The pixel loads in one place,
  `pixelInit` in `apps/web/src/pixel.ts`, so a banner only has to gate that call.
* **Paging for `/api/admin/inputs`**, if the dashboard starts failing to load once clicks run into the tens of
  thousands. The Worker still reads and serialises every row: cheap, but not free. It has not been measured on
  Cloudflare yet. The ₹50,000 budget is about 5,500 clicks a month.

## Needs the owner

In the order they unblock things.

0. **Turn on the demo site (one click):** Settings → Pages → Source: *GitHub Actions*, then Actions → *Demo site
   (GitHub Pages)* → *Run workflow*. Until then the workflow stops with a notice. This session's GitHub access
   cannot change repository settings. The demo is then at https://anandsingh8687.github.io/Money-control/, and the
   dashboard on synthetic data at `…/admin.html`.
1. **The partner:**
   * the link that carries a `sub_id` through to their report (confirm the parameter name);
   * the report's format, as a sample CSV with the column names;
   * the payout terms (2% of the amount is assumed);
   * the claims they allow, in writing (for example, any lender count).
   * See `docs/PARTNER_INTEGRATION.md`.
2. **Brand and domain:**
   * "Paisa Check" is a placeholder. Set the GitHub variable `BRAND` and `endCard.brand` in `ads/ads.json`.
   * Buy the domain and point it at the Worker (Cloudflare → Workers → Custom domains).
3. **Cloudflare** (free plan):
   * create an account and an API token with *Workers*, *D1* and *Account settings: read*;
   * add the GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`;
   * then add `ADMIN_TOKEN` (any long random string) and `PARTNER_URL`.
   * The deploy workflow does the rest. See `docs/RUNBOOK.md`.
4. **Meta** (see `docs/META_SETUP.md`):
   * Business Manager, a Facebook Page and an ad account;
   * business verification and domain verification;
   * a dataset (pixel), with its id in the GitHub variable `META_PIXEL_ID` and a CAPI token in the secret
     `META_CAPI_TOKEN`;
   * every ad set in the special ad category for credit.
5. **Legal:**
   * the company's name and address, and a grievance officer with an email, as the GitHub variables `COMPANY_NAME`,
     `COMPANY_ADDRESS`, `GRIEVANCE_NAME` and `GRIEVANCE_EMAIL`;
   * the pages show a "draft" ribbon until these are set;
   * a lawyer's read of `privacy.html`, `terms.html` and the disclosures (`docs/COMPLIANCE.md` lists the open
     questions).
6. **Consent for the pixel:** decide whether the pixel waits for a yes (stricter under the DPDP Act, but it loses
   signal) or loads with notice.
   * Today it loads whenever `META_PIXEL_ID` is set, and the privacy page describes it. There is no banner.
7. **The ads:**
   * watch all ten with sound, and approve or re-cast the synthetic voices;
   * confirm that your terms allow commercial use of the generated music, or swap in licensed beds;
   * then ask for the 1080 finals and upload them as `ads/README.md` describes.
   * Turn off Meta's automatic creative enhancements.
8. **Repository visibility:** the repository is public, which GitHub Pages needs on the free plan.
   * It holds no secret, no partner data and no personal data, and the lint checks that on every push.
   * Making it private needs a paid GitHub plan for Pages, or rely on the Cloudflare deploy alone.
