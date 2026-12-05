# Paisa Check: an STPL ad funnel

Meta ads → a four-tap check page of our own → the partner's small-ticket personal loan journey, with a
weekly loop that learns from the partner's disbursal report which ads and which profiles make money.

```
Meta ad ──► /go (split, sub_id) ──► check page: 4 taps → right amount + EMI ──► partner journey (sub_id)
                    │ 15% straight to partner (control)                                   │
                    ▼                                                                    ▼
              database: clicks, answers, events                       partner report: sub_id, status, amount
                    └───────── weekly: join · scoreboard · re-fit · Meta conversions · ad advice ─────────┘
```

* **Try it now** (no account needed): the demo on GitHub Pages,
  https://anandsingh8687.github.io/Money-control/. Pages must be switched on once first: Settings → Pages →
  Source: *GitHub Actions*. The check page is at the site root, and the dashboard with synthetic data at
  `admin.html`. Nothing is sent anywhere in the demo. Or run `npm run dev` locally.
* **Run it for real** (free): one Cloudflare Worker serves the page, the API and a D1 database. See
  [docs/RUNBOOK.md](docs/RUNBOOK.md).

## For anyone working on this repository

Read [AGENTS.md](AGENTS.md) first. Then [docs/CONTEXT.md](docs/CONTEXT.md) (why things are the way they are,
and the session log), [docs/STATUS.md](docs/STATUS.md) (what is done, what is open, what needs the owner) and
[docs/SPEC.md](docs/SPEC.md) (what it must do).

```
npm install
npm test             # unit tests: core, Worker against SQLite
npm run typecheck
npm run lint         # secrets/PII scan, banned claims, CONTEXT.md rule
npm run build        # site → apps/web/dist, Worker bundle → apps/worker/dist
npm run test:e2e     # real browser walk at 320, 390 and 1280 px
npm run dev          # check page at http://localhost:5173, dashboard at /admin.html (demo mode)
npm run demo         # a synthetic month through the weekly loop → reports/demo/
```

## Layout

| Path | What |
|---|---|
| `packages/core` | All logic, no I/O: eligibility, rules, imports, join, scoreboard, re-fit, advice, CAPI payloads, plan, report, copy |
| `apps/web` | Check page, privacy, terms, partner stand-in, admin dashboard (Vite, plain TypeScript) |
| `apps/worker` | Cloudflare Worker + D1: `/go`, `/api/event`, admin API, Meta Conversions API, weekly cron |
| `tools` | CLI weekly loop on CSV files, demo, lint |
| `ads` | The ten ads: words, copy and casting in `ads.json`; voice, music, page-capture and render tools; see `ads/README.md` |
| `docs` | Context, status, spec, API contract, runbook, Meta setup, partner integration, compliance |

The repository is public: no customer data, partner data, partner link or key ever goes in it.
