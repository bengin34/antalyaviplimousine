# SEO health log

## 2026-11-25
Crawl: 1214 URLs, first logged run (no baseline).

| Tier | Finding | Count |
|---|---|---|
| FATAL | hreflang not reciprocal (uk/ur legal) | 24 |
| FATAL | STATUS 0 timeout (crawler noise: 24/24 returned 200 on curl recheck) | 24 |
| REVENUE | duplicate title/description | 6 |
| REVENUE | orphan (`/health/`, 23 languages) | 23 |
| REVENUE | thin server HTML (impressum pages) | 7 |
| FLUFF | title length | 206 |
| FLUFF | description length | 132 |

Search Console: skipped, service account sees no properties. Crawl-only run.

Fixed in this PR:
- uk/ur privacy + impressum (untranslated English) no longer publish one-way hreflang.
- cs impressum title no longer duplicates de.
- cs Land of Legends title no longer duplicates pl.

Left (top 5):
1. uk/ur legal pages still English: 4 duplicate title/description findings. Needs translation.
2. `/health/` orphans: demo page in sitemap; link vs. drop is an owner decision.
3. Search Console access for `agent-ops-ga@qrodesk.iam.gserviceaccount.com`.
4. Title/description length (FLUFF).
5. Impressum thin HTML: legal pages, no padding planned.

## 2026-12-02
Crawl: 1191 URLs (last run 1214; no regression).

| Tier | Finding | Count |
|---|---|---|
| FATAL | none (hreflang + timeout findings from 2026-11-25 gone) | 0 |
| REVENUE | thin server HTML (impressum pages) | 7 |
| REVENUE | duplicate title/description | 0 (was 6) |
| REVENUE | orphan | 0 (was 23; `/health/` noindexed + out of sitemap, MEN-1150) |
| FLUFF | title length | 217 |
| FLUFF | description length | 125 |

Search Console: skipped, service account still sees no properties. Crawl-only run.

Fixed in this PR: nothing to fix; FATAL/REVENUE clean except legal pages. Log entry only.

Left (top 5):
1. Search Console access for `agent-ops-ga@qrodesk.iam.gserviceaccount.com` (needed for page-2 / CTR work).
2. Title length (217, up to 80 chars): per-locale rewrites, no template fixes many at once.
3. Description length (125).
4. Impressum thin HTML: legal pages, no padding planned.

## 2026-12-16
Crawl: 1191 URLs (last run 1191; no regression).

| Tier | Finding | Count |
|---|---|---|
| FATAL | none | 0 |
| REVENUE | thin server HTML (impressum pages) | 7 |
| FLUFF | title length | 217 |
| FLUFF | description length | 125 |

Search Console: not queried (service account saw no properties on 2026-12-02; no change known). Crawl-only run.

Fixed in this PR: nothing; FATAL/REVENUE clean except legal pages. Log entry only.

Left (top 5):
1. Search Console access for `agent-ops-ga@qrodesk.iam.gserviceaccount.com`.
2. Title length (217): per-locale rewrites, no template fix.
3. Description length (125).
4. Impressum thin HTML: legal pages, no padding planned.

## 2026-12-19
Crawl: 1191 URLs (last run 1191; no regression).

| Tier | Finding | Count |
|---|---|---|
| FATAL | none | 0 |
| REVENUE | thin server HTML (impressum pages) | 7 |
| FLUFF | title length | 217 |
| FLUFF | description length | 125 |

Search Console: not queried (no access granted; unchanged). Crawl-only run.

Fixed in this PR: nothing; FATAL/REVENUE clean except legal pages. Log entry only.

Left (top 5):
1. Search Console access for `agent-ops-ga@qrodesk.iam.gserviceaccount.com`.
2. Title length (217): per-locale rewrites, no template fix.
3. Description length (125).
4. Impressum thin HTML: legal pages, no padding planned.

## 2026-12-26
Search Console (web, last 3 months vs previous, read via browser):
- clicks 1270 / 89, impressions 60.3k / 7.26k, CTR 2.1% / 1.2%, position 10.3 / 26.6
- `/blog/` = 1190 of 1273 page clicks
- top pages: de christmas 100 clicks / 3550 impr / pos 7.3; en christmas 64 / 2182 / 6.0; ru christmas 50 / 854 / 6.1
- queries containing 2026/2027: 3 (10 impr) → no new year-titled article
- index: 1.17k indexed, 135 not (404 55, 5xx 14, crawled 31, discovered 29). Sampled 404/5xx = old `/cop31/` and unlisted-route transfer URLs, all 404 live, none in sitemap

Fixed in this PR: `ramadan-bayram-antalya` × 23 → 2027 dates (Diyanet), title/H1/description/intro/FAQ.

Left:
1. Sept 2027: christmas-and-new-year × 23 → 2027 wording (not now: ranking during peak week).
2. After 2027-05-19: ramadan article → next year.
3. Low CTR, high impressions: ru/pl Alanya distance (1408 / 491 impr), de arrival guide (1602), en Kaleiçi (977). Recheck 2027-02.
4. Both COP31 guides still live (tr transport: 26 clicks / 888 impr); event over → decide refresh or 301.

## 2026-12-29 (MEN-4560)
- Crawl: 1191 URLs. FATAL 0 · REVENUE 7 · FLUFF 335 (215 title, 120 description)
- GSC: no data | skipped: no cache; service account lacks property
- Fixed: nothing
- Left: 1) GSC access 2) 7 thin impressum/kunye legal pages 3) 335 title/description length notices

## 2027-01-02 (MEN-4733)
- Crawl: 1192 URLs. FATAL 0 · REVENUE 7 · FLUFF 335 (215 title, 120 description)
- GSC: no data | skipped: no cache; service account has no antalyaviptourism.com property
- Fixed: nothing
- Left: 1) GSC access 2) 7 thin impressum/kunye legal pages 3) 335 title/description length notices
