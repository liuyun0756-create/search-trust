# Client presentation v2 · rollout (not enabled by this PR)

This is a delivery format, not a report rule. No provider requests, acquisition, debit, report rewrite or digest backfill. The advisor supplies optional contact channels. The redrawn Maps list comes from a saved, owner-authorized snapshot, never a live lookup. Only a new delivery without a revision on a 2.2.20 report opts in. An existing v1 revision stays on v1. Once approved, share resolution and both PDF routes use the pinned document and verify its digest, irrespective of the flag.

## Format
The existing edit protocol is ordered and uses string arrays. The server re-derives the source list and validates locked rows, ordering, and lengths before creating the canonical snapshot. The database checks all edits (including hidden rows) and requires their visible projection to match the public blocks exactly.

- masthead: customer, market, UTC sample date. title and lead: one line of copy each.
- maps: query, sample date, then groups of five (row/you/gap/absent, position or count, name, rating, reviews). The CID is used only on the server. Do not fill missing fields from another query.
- contact: invitation title and body. No channel means no public contact block. The legacy contact field remains separate.
- issue: work, evidence, deliverable, optional time and price. Up to three existing recommendations.
- ranks: groups of seven (trade, query, Local, Maps, Website, earlier matched business, position).
- reviews: total-count sentence then triples (name, 90-day count, exact/at least). No sample means no chart.

## Release after approval
1. Leave CLIENT_PRESENTATION_V2_ENABLED unset (default off). Back up the DB. Check the existing save RPC against the two hashes and exact ACL in 20261222110000_client_presentation_v2.sql. Apply this migration once in a transaction, verify target hashes, ACL and migration ledger; the private validator has no API grants.
2. Deploy the frontend with the flag off. Verify a v1 approval and pinned link. No RD, Worker, report schema or ruleset changes.
3. Enable CLIENT_PRESENTATION_V2_ENABLED=true in the frontend server environment and redeploy. Check a fresh draft, an approved share and Letter export before broader use.
4. To stop new v2 drafts, remove the variable or set false and redeploy. Retain both readers and the additive migration for existing v2 drafts/links. Only if no v2 documents or extended defaults exist, roll back the app then apply the matching SQL in supabase/rollbacks in reverse migration order. Never rewrite or delete existing documents, links or digests.

## Draft source rules
- Read the report-bound site snapshot for the owner only. Project checked page metadata and the URL/text of selected pages in batches of 25, never HTML. An explicit primary service or matching checked service page can support an offer. A category, an untyped navigation link or a page tagged only as a blog post cannot establish another trade. Keep unverified coverage in Evidence, not in the proposal.
- Prefer confirmed service jobs, then trade + city jobs, then the largest supported Maps gap. Exclude near-me headlines, position the matching job first, and use this term for single-query comparisons. Use complete shorter statements rather than clipping names, amounts, or URLs.
- Compare exact customer counts with exact or minimum peer counts sampled within 24 hours. Prefer 90 days, then lifetime. A customer lower bound does not prove a deficit. Matched peers take precedence on the chart; an unambiguous same-query Maps #1 with a different CID is a display fallback only.
- v2 uses the embedded Lato Latin fonts with ReportSans fallback. Hyphenation is disabled on v2 text nodes, not globally. v1 keeps its own fonts and layout.
