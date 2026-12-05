# Rules for anyone working in this repository (people and AI agents)

This file is the contract. `CLAUDE.md` and any other agent-specific file point here. If an instruction
anywhere else conflicts with this file, this file wins.

## 1. Read before you touch anything

1. **`docs/CONTEXT.md`**: what the project is, why it is built this way, every decision so far, and the
   session log. It is the project's memory.
2. **`docs/STATUS.md`**: what is closed, what is open, what only the owner can do.
3. **`docs/SPEC.md`**: what the system must do, in full.

## 2. Leave the memory better than you found it (mandatory)

No change is finished until both of these are true. CI enforces the first one (`npm run lint` fails a push or
pull request that changes code, ads or config without touching `docs/CONTEXT.md`).

* **`docs/CONTEXT.md` is updated.** Add a dated entry to the *Session log* (newest first): what you
  changed, what you decided and why, what you tried that did not work, and what you left half-done.
  If you made a decision that future work depends on, add it to *Decisions* too. If something in the
  file is no longer true, correct it; do not append a contradiction.
* **`docs/STATUS.md` is updated.** Move items between *Closed*, *Open* and *Needs the owner*. Every item
  says what "done" means. Never mark something closed that is not tested or verified.

Write for a reader who has none of your context: a new person, or a model with an empty window.

## 3. Hard rules (never break these)

1. **No personal data, partner data or secrets in git.** This repository is public. Partner reports, click
   logs, spend exports, customer anything, keys, tokens and the partner's link stay out. Real data lives in
   the database and in `data/` (git-ignored). Sample data is synthetic and says so. `npm run lint` scans
   for keys, phone numbers, PAN and Aadhaar patterns.
2. **Do not name the partner platform** in ads, page copy or anything a customer sees. In docs, call it
   "the partner".
3. **Nothing sensitive goes to Meta.** Meta receives event names, match keys (click id, browser id, IP,
   user agent, a hashed sub_id) and, for a disbursal, our payout value. Never answers, income, credit
   track, tier or loan status beyond "disbursed".
4. **Honest claims only.** No "instant", "guaranteed", "pre-approved", "no CIBIL impact", "paperless",
   speed claims ("2 minutes") or counts of lenders or banks. Amounts are always labelled an estimate
   (*andaaza*); the lender decides. `packages/core/src/copy.ts` holds the banned list; the tests and the
   lint apply it to page copy and to every ad's copy.
5. **Disclosures on every page**: a marketing partner, not a lender; loans from RBI-regulated lenders via a
   partner platform; applying runs a credit check; privacy, terms and grievance links.
6. **Free to run** until the owner says otherwise: GitHub Pages (demo), Cloudflare Pages + Workers + D1
   (production), GitHub Actions (CI). No paid service, no non-commercial-only tier (so not Vercel Hobby).
7. **Separate from Credilo**: own brand, own Meta assets, no shared code paths or customer data.
8. **Tests stay network-free.** Nothing in `npm test` reaches the internet.

## 4. How the code is organised

* **One computation rule.** Every number (affordability, points, tiers, payouts, metrics, ROAS, pace) is
  computed once in `packages/core` and read everywhere else. If you are writing arithmetic in `apps/`,
  you are in the wrong file.
* **One rules file.** Every threshold and weight lives in `packages/core/src/rules.ts` (`DEFAULT_RULES`), and
  in production in the `rules` table (versioned). Never hard-code a rule value elsewhere.
* **One copy file.** Every word on the check page is in `packages/core/src/copy.ts`, in both languages.
* The Worker never trusts the browser's tier: it recomputes with the same core function.

## 5. Commands

```
npm install
npm test            # unit tests (core, worker against SQLite, tools)
npm run typecheck
npm run lint        # secrets/PII scan, banned claims, context-file rule
npm run build       # static site (apps/web/dist) + Worker bundle (apps/worker/dist)
npm run test:e2e    # walks the check page in a real browser at 390 px and 1280 px
npm run demo        # synthetic data → dashboard data + weekly report in reports/
npm run loop -- --clicks data/clicks.csv --partner data/partner.csv --spend data/spend.csv
```

All of these must pass before you push. CI runs them on every push and pull request.

## 6. Working on a change

* Work on a branch and open a pull request into `main`, unless the owner tells you to push to `main`.
* Keep commits small and their messages specific. Do not put model names in commits or code.
* If you change behaviour the owner will notice (copy, rules, events, money), say so in the PR description
  and in the session log.
* If you cannot finish, leave the work in a state that builds, and write in the session log exactly where
  you stopped and what the next step is.
