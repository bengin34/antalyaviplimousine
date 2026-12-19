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
