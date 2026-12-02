# oops

A retention-first educational video Progressive Web App built with Next.js App Router, TypeScript, Tailwind CSS, and Supabase.

## Features

- Vertical educational video feed (`For You`, `Review`, `New`) with scroll snapping, aspect-ratio preservation, seekable timeline, playback speeds (`0.75x`–`2x`), captions, fullscreen, and watch-position resumption.
- FSRS-6 spaced repetition scheduling (`ts-fsrs`) with atomic, idempotent server-side review commits and pre-video active recall gating.
- Direct-to-storage resumable TUS video uploads (`tus-js-client`) for single and bulk educational videos, with frame-capture thumbnails, optional `.vtt`/`.srt` captions, and multiple timestamped recall questions.
- Explore discovery by subject, topic, semester, tags, title, and uploader.
- Personal Library (saved videos, continue watching, upcoming reviews, watched history, review history, and personal upload management).
- Profile analytics, Light/Dark/System theme persistence without flash, optional Web Push reminders, and admin subject/moderation tools.
- Installable PWA with standalone display mode, typographic icons, app-shell caching, and offline fallback.

## Local Development

1. Install dependencies:

```bash
npm install
```

2. Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

```bash
cp .env.example .env.local
```

3. Start the development server:

```bash
npm run dev
```

## Supabase Setup (Account Required)

Run the SQL migrations in order in your Supabase project's **SQL Editor** (or via Supabase CLI):

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_storage_and_rpc.sql`

### Cloudflare R2 Private Media Storage

All videos, thumbnails, and captions are stored in a private **Cloudflare R2** bucket and served via short-lived presigned URLs (with `Range` support for seeking and zero egress fees).

1. Create a private R2 bucket in **Cloudflare Dashboard -> R2 Object Storage** (do not enable public access).
2. Create an R2 API Token with **Object Read & Write** permissions for that bucket and note:
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME`
3. In the R2 bucket's **Settings -> CORS Policy**, add:

```json
[
  {
    "AllowedOrigins": [
      "https://oops-sepia.vercel.app",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### Authentication & Google OAuth

1. In **Supabase Dashboard -> Authentication -> URL Configuration**:
   - Set **Site URL** to your local or production URL (e.g., `https://your-app.vercel.app`).
   - Add Redirect URLs:
     - `http://localhost:3000/auth/callback`
     - `https://your-app.vercel.app/auth/callback`
2. Enable **Email** provider (with email confirmation enabled for production).
3. To enable **Google Sign-In**:
   - Create OAuth 2.0 Web Client credentials in Google Cloud Console with authorized redirect URI `https://<your-project-ref>.supabase.co/auth/v1/callback`.
   - Enable Google under **Supabase Dashboard -> Authentication -> Providers -> Google** and paste your Client ID and Client Secret.

### Promoting the First Administrator

By default, every registered user receives the `student` role, and a database trigger prevents self-escalation. To designate yourself as an administrator so you can create subjects and moderate reports:

1. Register your account normally in the app.
2. Run in **Supabase SQL Editor**:

```sql
update public.profiles
set role = 'admin'
where id = '<your-user-uuid>';
```

## Optional Web Push Reminders

To enable scheduled review reminder push notifications:

1. Generate VAPID keys:

```bash
npx web-push generate-vapid-keys
```

2. Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `CRON_SECRET` in `.env.local` and your Vercel project environment variables.
3. `vercel.json` configures an hourly cron trigger to `/api/notifications/dispatch`.

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Vercel Deployment (Account Required)

1. Push the repository to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Configure environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL`
   - `NEXT_PUBLIC_MAX_VIDEO_SIZE_MB`
   - Optional push variables (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`)
3. Deploy and update your Supabase Authentication **Site URL** and **Redirect URLs** to the production Vercel domain.

## Android App (Capacitor)

The `android/` project wraps the live production web app (`https://oops-sepia.vercel.app`) using Capacitor so the web app and Android app share the exact same Supabase and Cloudflare R2 backend.

- **Build APK via GitHub Actions (no local Android Studio required)**:
  1. Push to `https://github.com/chiragjha1/oops.git`.
  2. Open **GitHub -> Actions -> Build Android APK** and download the `oops-android-apk` artifact (`app-debug.apk`).
- **Build locally with Android Studio**:
  1. Run `npm run cap:sync`
  2. Run `npm run cap:open` and use **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.

