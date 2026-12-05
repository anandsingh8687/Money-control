# Compliance notes

Not legal advice: a checklist of what the build already does and what a lawyer should confirm before
launch. Where the build enforces a rule, the file that does it is named.

## What we are

A marketing partner that refers visitors to a partner platform where RBI-regulated lenders offer loans. We do
not lend, decide, price, collect or service loans, and we never take money from visitors. Every page says so
(`packages/core/src/copy.ts` → `disclosure`, rendered by `apps/web/src/footer.ts`; the browser walk fails if a
page lacks it).

## Claims

* No promise of approval, speed, rate, lender count or credit-score effect. The banned list is
  `BANNED` in `packages/core/src/copy.ts`; the unit tests apply it to every page string, the lint to page
  HTML and every ad's copy, the browser walk to the rendered pages.
* Every amount is an estimate (*andaaza*), computed conservatively: rounded down to ₹5,000, displayed
  truncated (₹3,45,000 shows as ₹3.4 lakh), from a share of income at an assumed 24% a year.
* The ads say what the page does: "know your right amount and EMI before you apply."

## Personal data (Digital Personal Data Protection Act, 2023)

* We collect no name, phone, email, PAN or Aadhaar. Answers are bands, not figures.
* We do collect IP address, user agent and Meta's cookie ids for ad measurement. These are personal data:
  they are deleted after 90 days by the weekly cron, never exported (`exportClicksCsv` leaves them out),
  and used only for Conversions API matching.
* Meta never receives answers, income, credit track or tier (`packages/core/src/capi.ts`; tests assert
  it). The pixel's automatic configuration is off (`apps/web/src/pixel.ts`).
* The privacy page (`apps/web/privacy.html`) states what, why, with whom, how long, and the grievance
  contact.

**For the lawyer:**

1. Is the notice in the footer and the privacy page enough as notice and consent for IP and cookie
   processing under the DPDP Act and Rules, or do we need an explicit consent banner before the pixel
   loads? If a banner is needed, it gates `pixelInit()` in `apps/web/src/check.ts`.
2. Grievance officer: a named person and email on the privacy page (`GRIEVANCE_NAME`,
   `GRIEVANCE_EMAIL`).
3. Company name and address on the privacy and terms pages (`COMPANY_NAME`, `COMPANY_ADDRESS`).
4. Our status under RBI's digital lending rules: we believe a referral partner that does not interact with
   the borrower after hand-off is not a lending service provider, but the partner's agreement should say
   who is.

## Meta advertising policies

Financial products: the special ad category and any advertiser verification Meta asks for (see
`docs/META_SETUP.md`). No sensitive personal attributes in the copy ("Are you in debt?"); our angles describe
situations, not the viewer's finances.

## Before launch

- [ ] Lawyer has reviewed `privacy.html`, `terms.html` and the disclosure text.
- [ ] Company and grievance details are set (the legal pages show a draft ribbon until they are).
- [ ] The partner has confirmed in writing which claims, if any, we may make.
- [ ] Meta special ad category / verification done, if asked.
- [ ] `META_TEST_EVENT_CODE` removed after testing.
