# Runbook

How to run, deploy and operate the funnel. Everything here is on free plans.

## 1. On your laptop

```
npm install
npm run dev        # http://localhost:5173 is the check page; /admin.html is the dashboard (demo data)
npm run demo       # writes a synthetic month to data/demo/ and its weekly report to reports/demo/
```

The page runs in **demo mode** whenever there is no API behind it: a yellow ribbon says so, and the
"Events" button shows what would have been sent.

## 2. The demo on GitHub Pages (already set up)

Every push to `main` rebuilds the demo (`.github/workflows/pages.yml`).

* Check page: `https://anandsingh8687.github.io/Money-control/`
* Dashboard with synthetic data: `https://anandsingh8687.github.io/Money-control/admin.html`

Use it to walk the check page on your phone and to try the dashboard, including uploading the sample
partner and Meta files it offers under *Uploads*.

## 3. Production on Cloudflare (about 15 minutes, once)

1. **Create a free Cloudflare account** at dash.cloudflare.com.
2. **Find your account id**: *Workers & Pages* → the right-hand panel shows *Account ID*.
3. **Create an API token**: *My Profile* → *API Tokens* → *Create Token* → template *Edit Cloudflare
   Workers* → add the permission *Account · D1 · Edit* → create, and copy the token.
4. **Add them to GitHub**: repository → *Settings* → *Secrets and variables* → *Actions*.
   * Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ADMIN_TOKEN` (any long random string; run
     `openssl rand -hex 24`, keep it in your password manager), `PARTNER_URL` (the partner's STPL link).
   * Later, for Meta: secret `META_CAPI_TOKEN`; variables `META_PIXEL_ID` and, while testing,
     `META_TEST_EVENT_CODE` (see `docs/META_SETUP.md`).
   * For the legal pages: variables `BRAND`, `COMPANY_NAME`, `COMPANY_ADDRESS`, `GRIEVANCE_NAME`,
     `GRIEVANCE_EMAIL`.
5. **Deploy**: *Actions* → *Deploy to Cloudflare* → *Run workflow*. It creates the D1 database on the first
   run, applies the migrations, deploys the Worker with the site, and pushes the secrets you set. After that
   every push to `main` redeploys.
6. **Check it**: the workflow log prints the URL, `https://paisa-check.<your-subdomain>.workers.dev`.
   * Open `/go?utm_source=meta&utm_content=test` on your phone: it should land on the check page.
   * Walk the check; "Continue" should open the partner's journey with `sub_id=pc_…` in the address.
   * Open `/admin.html`, paste `ADMIN_TOKEN`: your click is on the Overview.

**Your own domain** (optional, the only paid item, about ₹800 a year for a `.in`): buy it, add it to
Cloudflare, then *Workers & Pages* → `paisa-check` → *Settings* → *Domains & Routes* → *Add custom domain*.
Meta's domain verification needs a domain you own; `workers.dev` cannot be verified.

## 4. Every Monday (15 minutes)

The cron has already, at 06:00 IST: sent pending disbursals to Meta, run the re-fit (as a proposal), and
stored the weekly report.

1. **Partner report**: download it (month to date). Dashboard → *Uploads* → *Partner report* → choose the
   file → check the columns it found → *Import*. Re-importing the same rows is safe.
2. **Meta spend**: Ads Manager → *Reports* → ad level, month to date, columns *Ad ID, Ad name, Amount spent
   (INR), Impressions, Link clicks* → export CSV → *Uploads* → *Meta spend* → *Import*.
3. **Overview**: are you on pace for the month? Cost per disbursal against the ceiling?
4. **Ads**: do what the *Action* column says in Ads Manager (pause, scale +20%, keep, wait).
5. **Profiles**: tiers should rank A > B > C in disbursals per hand-off. If not, look at *Rules*.
6. **Rules**: read the re-fit proposal; apply it if the tiers it proposes make sense. Every version is kept
   and can be re-activated.
7. **Settings**: if disbursals are waiting for Meta, *Send now*.

The same loop runs on files without the Worker: export clicks from the dashboard and run
`npm run loop -- --clicks data/clicks.csv --partner data/partner.csv --spend data/spend.csv`.

## 5. When something looks wrong

| Symptom | Likely cause and fix |
|---|---|
| Partner rows "not one of our sub_ids" | The partner is not passing `sub_id` through, or renames it. See `docs/PARTNER_INTEGRATION.md`. |
| Clicks in Meta but none in the dashboard | The ad's website URL is not `/go?…`. Copy it from *Settings* → *The ad link*. |
| No events in Meta Events Manager | `META_PIXEL_ID` / `META_CAPI_TOKEN` not set, or set after the last deploy (re-run the deploy). Use `META_TEST_EVENT_CODE` and Events Manager → *Test events*. |
| Dashboard says 503 | `ADMIN_TOKEN` is not set on the Worker. Add the secret and re-run the deploy. |
| "Continue" opens the stand-in page | `PARTNER_URL` is not set on the Worker. |

## 6. Free-plan limits (and how far we are from them)

Workers free: 100,000 requests a day. D1 free: 5 million rows read and 100,000 written a day, 5 GB stored.
A ₹50,000 month is about 6,000 clicks, a few hundred a day: well inside every limit.
