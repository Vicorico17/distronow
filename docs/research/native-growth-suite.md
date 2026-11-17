# Native Growth Suite

DistroNow implements its own workflows, not embedded Okara or Explee products. No Okara or Explee account is required by this suite. OpenAI powers generation and web research; the HTML checks execute locally on the server.

## Implemented in source

Project workspace → Growth Suite (`/projects/{id}/growth`). Also listed at `/modules/growth-suite`.

24 workflows cover strategy, competitors, customer segments, company and decision-maker research, local businesses, market exploration, outreach drafts, reply assistance, community research, X, LinkedIn, articles, launches, email, UGC briefs, creator discovery/campaign briefs, SEO research, HTML checks, AI visibility planning, ads planning, localization, and supplied-metric analysis.

Each run is persisted before execution. Completed outputs require review and carry source links when web research was used. Reviewers can edit, approve, archive, and export Markdown. Edits invalidate approval and preserve previous content in bounded history. Version checks reject stale writes. Request IDs prevent replay of the same submission. Approved strategy informs subsequent runs. API access checks project ownership and requires sign-in for writes; generation is limited to ten starts per user per hour per server process.

## Setup and current limitations

### Start testing without the database

Run `npm run build` and `npm run start -- --hostname 127.0.0.1 --port 3104`, then visit `http://127.0.0.1:3104/testing`.

The testing home links the Growth Suite browser-only session, acquisition demo, complete module directory, and image utility. Growth test records are isolated in local storage. HTML auditing runs real deterministic checks; other workflows create explicitly labeled sample review templates. Test exports retain a test-session marker. This does not bypass project authentication or call production APIs.

Validation on November 17, 2026: production build and targeted lint passed; 27 unit tests passed; all 11 browser scenarios passed in the final clean run. Two live OpenAI smoke tests passed for strategy generation and cited company research. Authenticated persistence and the new database migration remain unverified because the configured database hostname does not resolve.

To repeat the two billable provider smoke tests explicitly: `node --env-file=.env.local --experimental-strip-types scripts/test-growth-provider.mjs --live`. Results are written to ignored `test-results/live-growth-*.json` files and do not create project records. Browser test runs clear their artifact directory, so preserve any outputs needed before rerunning Playwright.

### Live project setup

Apply `supabase/migrations/20261117120000_create_growth_jobs.sql` to the DistroNow database. This creates a dedicated service-only table with RLS and revoked browser grants. The connected Supabase account does not list the configured DistroNow project, so the migration has not been applied by this change. Live persistence must be verified after access is restored.

Direct connectivity checking also returned `ENOTFOUND` for the configured project hostname on November 17, 2026. Restore the project or supply its current URL before applying the migration.

Set `OPENAI_API_KEY`; optionally set `GROWTH_MODEL` (defaults to `gpt-4.1`, must support Responses API web search). Existing Supabase URL and service role configuration are required. No migration means the UI reports storage failure rather than pretending a run was saved.

Execution currently runs within an HTTP request, with a 120-second provider timeout and a 180-second route duration. Process interruption can leave a running record; there is no durable worker or automatic retry yet. The hourly rate limiter is in-memory, not a cross-instance billing quota. Outputs are drafts/research, not independently verified professional data. HTML checks inspect supplied markup, not a live crawl or rendered page.

## Entire-suite parity still outstanding

| Area | Delivered here | Remaining |
| --- | --- | --- |
| Marketing agent | Context-aware runs, saved review queue | Durable schedules, autonomous multi-step execution, notifications |
| Social/community | Research and platform drafts | OAuth, publishing, replies, social analytics, moderation/limits |
| Search/AI visibility | Cited research, supplied HTML checks, prompt plan | Crawling, GSC/GA ingestion, backlinks, multi-model visibility measurements |
| CMS | Article and metadata generation | WordPress/Webflow/Framer/GitHub publishing connectors |
| Prospecting | Public web company/person/local-business research | Maintained company/contact database, structured enrichment, email verification, imports/deduplication handoff |
| Sales execution | Outreach/reply drafts; existing acquisition module remains separate | Native discovery handoff, inbox synchronization, domains, durable sequences, calendar synchronization |
| Creators | Discovery, briefs; existing LORO workspace | Agreements, licensing, payouts, production and fulfillment |
| Advertising | Google/Meta campaign planning | Ad-account OAuth, submission, budget controls, spend reporting |
| Analytics | Analysis of supplied metrics | Live ingestion, normalized attribution, dashboards |
| Workspace | Existing project ownership and native output history | Shared seats, granular roles, connector scopes, billing/usage ledger |

## Comparator references

- [Okara documentation index](https://okara.ai/docs/llms.txt)
- [Okara ads agent](https://okara.ai/agent/ads)
- [Explee API documentation](https://api.explee.com/public/api/docs)

These are capability references, not runtime dependencies. Full product parity is not claimed.
