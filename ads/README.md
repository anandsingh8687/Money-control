# The ten STPL ads

Ten 15–20 second Reels (9:16), one need each. They all make the same promise: **know your right amount and EMI before you apply.**
The words, the Meta copy and the casting are in [`ads.json`](ads.json). Everything else here turns that file into video.

| # | Name | Segment | Need | Voice | Bed |
|---|---|---|---|---|---|
| a01 | `meta_stpl_sal_month_end_reel_v1` | Salaried | Month-end gap | Fenrir | light |
| a02 | `meta_stpl_sal_card_due_reel_v1` | Salaried | Card minimum-due loop | Erinome | light |
| a03 | `meta_stpl_sal_school_fees_reel_v1` | Salaried family | School fees | Sadaltager | calm |
| a04 | `meta_stpl_sal_wedding_reel_v1` | Salaried | Wedding share | Aoede | festive |
| a05 | `meta_stpl_sal_hospital_reel_v1` | Salaried family | Hospital deposit | Gacrux | calm |
| a06 | `meta_stpl_biz_season_stock_reel_v1` | Shop owner | Season stock | Algieba | festive |
| a07 | `meta_stpl_all_emi_calc_reel_v1` | All | "₹1 lakh = ?" (worked example) | Charon | curious |
| a08 | `meta_stpl_biz_bank_no_reel_v1` | Shop owner | Turned down before | Zubenelgenubi | calm |
| a09 | `meta_stpl_biz_agent_fee_reel_v1` | Shop owner | Middleman | Algenib | curious |
| a10 | `meta_stpl_all_ask_vs_get_reel_v1` | All | Asked ₹5 lakh, offered ₹50,000 | Puck | light |

The narrator is Kore in every ad, saying the same line: *"Apply karne se pehle, apna sahi amount jaaniye."*

## Rules the ads keep

These are enforced, not just written down. `npm run lint` scans every string a viewer reads or hears.
`tools/test/ads.test.ts` checks the names, the EMI figures and the claims.

- **First person, never "you".** Each line is a character talking about their own situation, or the brand narrator.
  No line tells the viewer what their finances are (Meta's personal-attributes policy, and the fair thing to do).
- **No banned claims**, in Roman or Devanagari: no speed, no "guaranteed", no "pre-approved", no lender or bank
  counts, no paperless, no "no CIBIL impact". The list is `BANNED` in `packages/core/src/copy.ts`.
- **The partner is never named.** The end card says what we are: a marketing partner, not a lender.
- **Every figure is labelled.** Amounts are tagged *udaharan* (example). The EMI figures in a07 are computed with
  the page's own formula at the page's own rate; the test fails if they drift.
- **The phone shows the real page.** It is not a mock-up: `tools/shots.ts` walks the built check page through each
  ad's answers and captures it. If the page changes, re-run it and the ads show the new page.
- **The brand name is never spoken.** Renaming the brand means changing `endCard.brand` and re-running `shots.ts`;
  no new voice is needed.

## How a video is made

```bash
npm run build -w apps/web && node --import tsx ads/tools/shots.ts         # the real page, six flows
OPENROUTER_API_KEY=proxy-injected python3 ads/tools/voice.py              # one take per line + narrator
OPENROUTER_API_KEY=proxy-injected python3 ads/tools/music.py              # four mood beds
node ads/tools/render.mjs                                                 # 540x960 previews
node ads/tools/render.mjs --size 1080                                     # 1080x1920 for upload
node ads/tools/render.mjs a03 --at keys                                   # four stills, for a quick look
```

`OPENROUTER_API_KEY` can be a placeholder in a cloud session, where the network proxy adds the real key. Anywhere
else, export a real key. It is never written to disk. Spend is logged to `ads/out/cost-log.md`. The whole set cost
about US$0.11: voice $0.02, the four music beds about $0.09.

Everything generated goes to `ads/out/`, which is git-ignored: voices, beds, screens and videos. To review an ad,
render it; the repository holds the recipe, not the output.

- **`scene/`** — one page draws any ad at any time *t* (`scene/index.html?ad=a01&t=4.2`). A frame depends on *t*
  alone, so two renders are identical. Each ad has a story module for its lines before the phone (calendar, card
  statement, notice, wedding list, reception desk, godown, calculator, doorway, agent chat, shrinking ask), then the
  phone, then the end card.
- **Timing comes from the voice.** Each line is recorded separately, so its length is known exactly. Captions,
  taps and cuts are placed on those lengths, with no splitting on silences and no guessed word timings.
- **The mix** places each line, ducks the mood bed under the voice, adds a soft tap on each tap, and normalises
  to -14 LUFS (Reels).
- **Safe zones.** Text stays between 14% from the top and 35% from the bottom, and 90 px in from the sides. Reels
  covers the rest with its own caption, buttons and profile. The empty lower third is deliberate.

## Before these run on Meta (the owner)

1. **Watch all ten with sound**, on a phone. The voices are synthetic, so approve the casting or re-cast: change
   `voice` in `ads.json`, delete `ads/out/vo/<id>/`, re-run `voice.py`. To re-record one line, delete that line's file.
2. **Check the music licence.** The beds are generated (Lyria, through OpenRouter). Confirm that the terms on your
   account allow commercial use in paid ads, or replace the beds with licensed tracks in `ads/out/music/<bed>.wav`.
3. **Set the brand.** "Paisa Check" is a placeholder. Change it in `endCard.brand`, rebuild the page with
   `VITE_BRAND`, re-run `shots.ts`, then re-render at `--size 1080`.
4. **Upload.** For each ad:
   - Use the `name` as the ad name, and paste in `primaryText`, `headline` and `description`.
   - Set the CTA to *Learn more*.
   - Set the website URL to `https://<your-site>/go`, and the URL parameters as in `docs/META_SETUP.md`.
   - The ads run under the special ad category for credit (Financial products and services). Its targeting limits
     apply.
5. **Turn off Meta's automatic creative "enhancements"** (music swaps, text variations, generated backgrounds). They
   can introduce claims these files were written to avoid.

`ads.json → when` says when each ad earns its spend; `guardrail` says what it must never be edited into.
