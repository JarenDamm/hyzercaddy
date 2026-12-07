# Supabase Backend Setup for HyzerCaddy

This directory holds the Supabase CLI configuration (`config.toml`) and SQL migrations for shared courses, official course layouts, live multi-card league sync, director controls, and personal cloud backup.

## Migrations

1. [`migrations/202612020001_shared_courses.sql`](migrations/202612020001_shared_courses.sql) — Shared courses, revisions, atomic publishing, and correction reports.
2. [`migrations/202612030001_hole_ob_and_procedure.sql`](migrations/202612030001_hole_ob_and_procedure.sql) — Hole OB rules, mandatories, and drop-zone procedure notes.
3. [`migrations/202612070001_live_league_sync.sql`](migrations/202612070001_live_league_sync.sql) — Live multi-card league rooms, card join codes, and standings sync.
4. [`migrations/202612070002_personal_cloud_sync.sql`](migrations/202612070002_personal_cloud_sync.sql) — Personal data cloud backup & cross-device sync snapshots.
5. [`migrations/202612070003_live_league_director_controls.sql`](migrations/202612070003_live_league_director_controls.sql) — Director finalize lock, card code reissuing, and score overrides.
6. [`migrations/202612070004_shared_course_layouts.sql`](migrations/202612070004_shared_course_layouts.sql) — Cloud-shared official predefined course layouts.

## 1. Automated Deployment via GitHub Actions (Recommended)

The workflow [`.github/workflows/supabase-migrations.yml`](../.github/workflows/supabase-migrations.yml) automatically pushes new migrations in `supabase/migrations/**` to Supabase whenever they are merged into `main`.

### One-Time GitHub Repository Secrets

In GitHub → **Settings → Secrets and variables → Actions → New repository secret**, add:

| Secret | Value |
| --- | --- |
| `SUPABASE_PROJECT_REF` | Your project ref (`byeiowzimnghawzsnrdq`) |
| `SUPABASE_ACCESS_TOKEN` | A Supabase Personal Access Token (**Supabase Dashboard → Account → Access Tokens**) |
| `SUPABASE_DB_PASSWORD` | Your Postgres database password (**Supabase Dashboard → Project Settings → Database**) |

Never commit any of these values to the repository or `.env`.

### One-Time Baseline for Already-Applied Migrations

If migrations `202612020001` through `202612070004` were already run manually in the Supabase SQL Editor before enabling GitHub Actions:

1. Open GitHub → **Actions → Deploy Supabase migrations → Run workflow**.
2. Check **`baseline_existing`** (`true`) and leave **`dry_run`** unchecked (`false`), then click **Run workflow**.
3. The workflow runs `supabase migration repair --status applied` for the 6 initial migrations, verifies no pending migrations remain, and prints `supabase migration list`.

After that one-time run, every new `.sql` file added to `supabase/migrations/` (matching the existing numeric prefix ordering, e.g. `202612070005_feature_name.sql` or `YYYYMMDDHHMMSS_feature_name.sql` on future dates) will deploy automatically when merged to `main`. You can also trigger **Run workflow** with **`dry_run`** checked to preview pending migrations without modifying the database.

### Manual Fallback (SQL Editor)

If you ever need to apply a migration manually:

1. Open your Supabase project (`byeiowzimnghawzsnrdq`) in the Supabase Dashboard (unpause it if the Free tier paused after 7 days of inactivity).
2. Open **SQL Editor → New query**.
3. Paste and run the migration SQL file from `supabase/migrations/`.

## 2. Configure Email OTP Authentication

1. In Supabase Dashboard → **Authentication → Providers → Email**, ensure **Email** and **Email OTP** are enabled.
2. For development tests to project-team emails only, Supabase's built-in sender allows limited testing (2 emails/hour).
3. For public users, configure **Authentication → SMTP Settings** with Resend and a verified sender domain (or enable an OAuth provider).

## 3. Configure App Environment

Copy `.env.example` to `.env` (never commit `.env`) and fill in:
- `EXPO_PUBLIC_SUPABASE_URL` — your Supabase project URL (`https://byeiowzimnghawzsnrdq.supabase.co`).
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` — your project's **publishable / anon** key only.

Never put a `service_role` key, SMTP password, or database password in `.env` or the mobile app.

## 4. RLS Verification Checklist (Before Public Release)

Verify in SQL Editor (or integration tests) with Guest (anon), Creator A, and User B JWTs:
- **Guest** can `SELECT` published courses and call `search_courses` / `get_course_revision`.
- **Guest** is denied `INSERT` / `UPDATE` / `DELETE` on `courses`, child tables, and `course_reports`.
- **Creator A** can call `publish_course` to create and update their own course (incrementing `revision`).
- **User B** is denied editing Creator A's course, child rows, or transferring `creator_id`.
- **User B** can `INSERT` an open report into `course_reports` and `SELECT` their own report, but cannot read reports submitted by other users or resolve reports.
- **Creator A** can read and mark `status = 'resolved'` on reports for Creator A's courses, and cannot tamper with `note` or `reporter_id`.
