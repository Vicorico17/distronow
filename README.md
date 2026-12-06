# DistroNow Marketing OS

Try Leads Finder at `/leads-finder` (fictional demo, no external sends), or
open a project's Marketing OS → Leads Finder for persistent campaigns. The
internal agency workspace remains focused on brand, content, and distribution.
See [ACQUISITION_SETUP.md](ACQUISITION_SETUP.md) for the database
migration, Treg discovery, mailbox setup, and the testing walkthrough.

DistroNow is one marketing workspace with two connected parts: Content Studio
for research and creation, and Distribution & Accounts for organizing,
adapting, scheduling, publishing, and measuring approved content. It turns a
website into a reusable brand profile and uses that shared project as the
source of truth for the entire workflow.

See [PRODUCT_ARCHITECTURE.md](PRODUCT_ARCHITECTURE.md) for the consolidation
plan and feature mapping from the former AClienti prototype, accman, ClipRO, AutoArt, Plecat Mood,
and Streamwin.

## Local Setup

On Windows, [run DistroNow with local Supabase and Vico Studio Generation](docs/local-workspace.md) for a local marketing workspace and optional local AI generation.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Required for scraping:

```bash
FIRECRAWL_API_KEY=fc-your-api-key
```

Optional for AI draft generation:

```bash
OPENAI_API_KEY=sk-your-openai-api-key
OPENAI_MODEL=gpt-4.1-mini
OPENAI_IMAGE_MODEL=gpt-image-2
OPENAI_TTS_MODEL=gpt-4o-mini-tts
```

When `OPENAI_API_KEY` is not set, draft generation uses the deterministic template fallback.

Product videos with audio additionally use [HyperFrames](https://hyperframes.video) to render a local MP4. The renderer needs a compatible Chrome/Chromium installation and FFmpeg available on the server that runs Next.js. The app generates voiceover with the same `OPENAI_API_KEY` and stores only the final MP4 in Supabase Storage.

Required for persistence:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://czxrhuuopbcujyeryxml.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

Do not expose `SUPABASE_SERVICE_ROLE_KEY` in client code. It is only used by server routes.

## Database

Run the SQL migrations in `supabase/migrations/` against the Supabase project.

Current tables:

- `projects`: one row per website/domain.
- `brand_extractions`: append-only Firecrawl extraction history for each project.
- `post_drafts`: saved social post ideas generated from a project brand profile.
- `brand_audiences`: recommended and manually edited best-customer personas.
- `marketing_assets`: generated image/content asset records linked to projects and audiences.
- `accman_accounts`: signed-in users' email, Instagram, and TikTok account sets. Email passwords are encrypted before storage.

For the ACCMAN account vault, apply `supabase/migrations/20260928120000_create_accman_accounts.sql`. Email password encryption derives a separate key from the existing server-only `SUPABASE_SERVICE_ROLE_KEY`; keep that value consistent across deployments. Rotating it requires re-encrypting stored passwords first. The account list is available at `/modules/accman` after login, and supports spreadsheet paste in batches of 100 tab-separated rows.

The API route `POST /api/brand/scrape` works without Supabase keys, but it only saves results when the server role key is configured.
