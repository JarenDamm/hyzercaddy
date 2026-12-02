# Supabase Backend Setup for HyzerCaddy

This directory holds the SQL migrations for shared courses, creator-only editing, atomic publishing, consistent course downloads, and private correction reports.

## 1. Apply the Migration

1. Open your Supabase project (`byeiowzimnghawzsnrdq`) in the Supabase Dashboard (unpause it if the Free tier paused after 7 days of inactivity).
2. Open **SQL Editor → New query**.
3. Paste and run [`migrations/202612020001_shared_courses.sql`](migrations/202612020001_shared_courses.sql).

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
