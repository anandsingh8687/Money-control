# Meta setup

Owner's checklist for the Meta side, in order. Anything Meta changes in its interface after December 2026
may move a button; the steps stay the same.

## 1. Accounts (once)

1. **Business portfolio** (business.facebook.com) under the new brand, separate from Credilo. Complete
   business verification with the company's documents.
2. **Facebook Page and Instagram account** for the brand: name, logo, a short "About" that says you are a
   marketing partner, not a lender, and a contact email.
3. **Ad account** in INR, Asia/Kolkata time zone, with a payment method.
4. **Financial services**: when you create a campaign, Ads Manager may require the *Financial products and
   services* special ad category, and may ask for financial-services advertiser verification for India.
   Complete both if asked. The category fixes age to 18–65+ and removes gender and detailed targeting; this
   plan uses broad targeting, so nothing is lost.

## 2. Pixel and Conversions API

1. *Events Manager* → *Connect data* → *Web* → create a dataset (pixel) named after the brand. Copy its id
   into the GitHub variable `META_PIXEL_ID`.
2. In the dataset: *Settings* → *Conversions API* → *Generate access token*. Put it in the GitHub secret
   `META_CAPI_TOKEN`. Never paste it anywhere else.
3. While testing, *Test events* gives a code like `TEST12345`: put it in the variable
   `META_TEST_EVENT_CODE`, deploy, walk the check page, and watch the events arrive. Remove the variable and
   redeploy before launch.
4. Automatic event setup is switched off in our code (it would read button labels, which are income bands).
   Leave *Automatic advanced matching* off in the dataset settings too.
5. **Domain**: once the site is on your own domain, verify it under *Brand safety* → *Domains*.

What Meta receives, and nothing else: `PageView`, `BridgeStart` (custom), `Lead` (a qualified check),
`PartnerHandoff` (custom), and `Purchase` (a disbursal, with our payout as its value, in INR), each with the
click id cookie, browser id, IP address, user agent and a hashed sub_id.

## 3. The campaign

| Setting | Value | Why |
|---|---|---|
| Objective | Leads (or Sales), website conversion location | Optimises to an event on our site |
| Performance goal | Maximise conversions of **Lead** | The qualified check is frequent enough to learn from; disbursals are too few per week (Meta needs about 50 a week) |
| Budget | Campaign budget ₹1,600 a day (₹50,000 a month) | |
| Ad sets | Two: *Salaried* (ads 1–5, 7) and *Business* (ads 6, 8–10) | Lets the weekly loop compare the segments |
| Audience | India, broad, Advantage+ audience on | The check page does the filtering, not targeting |
| Placements | Advantage+ placements | Reels and Stories carry the 9:16 videos |
| Website URL | `https://<your-site>/go` | Every click goes through the split and gets a sub_id |
| URL parameters | `utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}` | Joins every click to its ad. The dashboard's *Settings* tab has the full link to copy |
| Call to action | *Learn more* | Honest: the next step is a check, not an application |
| Ad names | `meta_stpl_{segment}_{angle}_{format}_v{n}`, e.g. `meta_stpl_sal_month_end_reel_v1` | The dashboard shows these names |

Once disbursals reach about 50 a week, add a second campaign optimising for **Purchase** with value
optimisation, and let the weekly loop compare the two.

## 4. Ad review

Each ad's copy is in `ads/ads.json`. The lint rejects banned claims (instant, guaranteed, pre-approved,
no-CIBIL-impact, paperless, minutes, lender or bank counts, cheapest) and the partner's name. If Meta still
rejects an ad, the reason is usually in *Account quality*; fix the copy in `ads/ads.json`, not only in Ads
Manager, so the record stays true.
