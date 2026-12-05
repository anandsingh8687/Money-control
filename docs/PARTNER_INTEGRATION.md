# Partner integration

What we need from the partner platform, and how each piece plugs in. Ask for all of it in one email; the
funnel works on day one with only the first two.

## What to ask for

1. **The STPL link for us**, with our UTM tags, and confirmation that an extra parameter we add, `sub_id`,
   is kept through their journey and returned in reports. If they use another name (`aff_sub`,
   `click_id`, `utm_id`), ask which; we change one setting (see below).
2. **A report**, weekly at least (daily is better), as CSV or Excel, with one row per lead: `sub_id`,
   status (started / offer / rejected / disbursed, in their words), loan amount, disbursal date, and our
   payout if they compute it. Column names do not matter; the importer finds them.
3. **Payout terms**: a percentage of the disbursed amount or a flat fee per disbursal, and any slab by
   ticket size. We start by assuming 2%; the real figure goes into the rules (`payout`) in the dashboard.
4. **What we may say** in ads and on the page: the number of lenders, how quickly an offer appears, whether
   the first step affects the credit score. Only what they confirm in writing; until then we say none of it.
5. **Prefill** (optional): whether their journey accepts the loan amount or employment type as link
   parameters. That would save the visitor re-entering what they told us.
6. **A postback** (optional, later): a server-to-server call to our URL when a lead's status changes, so
   disbursals reach Meta the same day instead of weekly.

## How each answer plugs in

| Answer | Where it goes |
|---|---|
| The link | GitHub secret `PARTNER_URL`, then re-run *Deploy to Cloudflare*. It is never committed. |
| A different name for `sub_id` | `partnerUrl()` in `packages/core/src/utm.ts` (one constant) and the importer's candidate names in `packages/core/src/imports.ts`. |
| The report format | Upload one real report in the dashboard's *Uploads* and read the column check. If a column is not found, add its name to the candidates in `imports.ts`. |
| Payout terms | Dashboard → *Rules* → edit `payout` (mode, percent, flat) → save. |
| Allowed claims | Add them to the check page copy (`packages/core/src/copy.ts`) and remove the matching pattern from `BANNED` only for the page, with the partner's confirmation noted in `docs/CONTEXT.md`. |
| Prefill parameters | `partnerUrl(…, extra)` in the Worker's `/go/out` handler. |
| Postback | A new route `POST /api/postback` that calls the same upsert as the partner upload. Not built yet; listed in `docs/STATUS.md`. |

## What we never send the partner

Answers, income bands, credit track or tier. The partner gets the visitor, the UTM tags and the `sub_id`.
