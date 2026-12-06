# Sukrify architecture

This document describes how Sukrify is put together: runtime topology, folder map, data model, storage abstraction, realtime, contributors, PWA and push, analytics, i18n, PDF, and the build/deploy pipeline. For the reading pipeline see [AI-READING.md](./AI-READING.md); for hosting see [DEPLOYMENT.md](./DEPLOYMENT.md).

## Runtime topology

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js App Router UI]
    SW[Generated service worker]
    Workers[OCR web workers<br/>OpenCV + seven-segment]
  end
  subgraph VPS
    Server[Custom Node server<br/>server.ts]
    Next[Next.js handler]
    IO[Socket.io]
    Prisma[Prisma Client]
    DB[(SQLite<br/>sokra.db)]
  end
  Providers[AI providers<br/>OpenRouter · Gemini · OpenCode]
  Push[Web Push services]

  UI -->|HTTP + SSE-free fetch| Server
  UI <-->|WebSocket rooms| IO
  SW -.->|cache-first shell| Browser
  Workers -.-> UI
  Server --> Next
  Server --> IO
  Next --> Prisma --> DB
  Next -->|low-confidence only| Providers
  Next --> Push
```

- `server.ts` wraps the Next.js handler with an HTTP server and attaches Socket.io on the same port.
- The browser talks to the app over normal HTTP; realtime uses a single WebSocket namespace with per-patient rooms.
- The live camera keeps detection in the OpenCV worker and decoding in the seven-segment worker. It gates frames on sharpness, motion, and glare, fuses the sharpest aligned warps, votes per digit, locks the value, then reads the top row for date/time.
- SQLite is a single file (`prisma/sokra.db` in development, `/var/lib/sokra/sokra.db` in the example deployment). The database file name intentionally stays `sokra.db`; only product-facing names were rebranded.
- Provider state (cooldowns, limits) lives in the same database, so limits survive restarts without storing any key material.

## Folder map

```text
src/
├── app/                  # App Router pages and route handlers
│   ├── [locale]/         # localized pages served at /ar/... and /en/...
│   ├── api/              # auth, readings, patients, push, analytics, OCR
│   ├── admin/analytics/  # admin-only first-party analytics + AI usage
│   ├── dashboard/        # profile list and local/account mode entry
│   ├── profile/[id]/     # patient profile, viewer view, batch entry
│   ├── guide/            # public user guide (12 sections + FAQ)
│   ├── sitemap/          # HTML site map
│   ├── og/               # dynamic Open Graph renderer (next/og)
│   └── ...               # about, terms, privacy, login, signup, settings
│   ├── components/
│   ├── brand/            # Optimized logo lockups and mark (source in newLogo/)
│   ├── layout/           # header, footer, language and theme switches
│   ├── auth/             # sign-in/up form, Google button, Turnstile, verify banner
│   ├── account/          # account settings, security, OCR sharing
│   ├── admin/            # analytics, AI health, account management
│   └── ...
├── config/
│   └── site.ts           # support/contact emails, Facebook link (not env-driven)
├── content/              # typed Arabic/English copy (pages, legal, guide, SEO)
├── lib/
│   ├── data/             # DataRepository + local/remote implementations
│   ├── email/            # SMTP EmailService + table-based AR/EN templates
│   ├── security/         # OTPs, reset tokens, session registry, Google linking
│   ├── ocr/              # tracker, decoder, hybrid extractor, AI chain
│   ├── pdf/              # RTL report document
│   ├── auth.ts           # Auth.js configuration (credentials + optional Google)
│   ├── env.ts            # Zod environment validation
│   ├── seo.ts            # metadata, JSON-LD, OG URLs, breadcrumbs
│   └── ...
├── workers/              # web worker sources compiled by esbuild
└── i18n/                 # ar/en messages and request config
```

## Data model

```mermaid
erDiagram
  User ||--o{ Patient : owns
  User ||--o{ PatientContributor : joins
  User ||--o{ Reading : adds
  User ||--o{ PushSubscription : registers
  User ||--o{ AiUsage : consumes
  Patient ||--o{ InsulinType : defines
  Patient ||--o{ Reading : records
  Patient ||--o{ PatientContributor : invites
  Patient ||--o{ ActivityLog : logs
  Reading ||--o{ InsulinDose : includes
  InsulinType ||--o{ InsulinDose : used_in
  ProviderKeyState }o--|| AiUsage : informs
```

Key points:

- `Reading.value` is always stored as mg/dL; `Patient.preferredUnit` controls display and input conversion.
- `Reading.measuredAt` is stored in UTC and interpreted through `Patient.timezone` for grouping, charts, PDFs, and OCR date completion.
- `Reading.externalStatus` is `pending`, `approved`, or `rejected` for contributor readings; `addedById` links back to the contributor.
- `InsulinType.archived` hides a type from new entries while keeping historical doses (`InsulinDose` uses `onDelete: Restrict`).
- `ProviderKeyState` stores only provider/model/key index, timestamps, counts, and a reason. Key values are never persisted.
- `Visit` stores first-party analytics with a salted IP hash and no raw address.

Account, email, and security tables:

- `User` adds `emailVerified`, `hasPassword` (false for Google-only accounts), `googleId`, `image`, `suspendedAt`/`suspensionReason`, `sessionVersion`, and `lastSignInAt`. Existing accounts are marked verified by the migration; new password sign-ups start unverified.
- `UserSession` is a per-device registry. The JWT stores its random `sid`; "revoke other sessions" (email change) revokes every other row while the current session stays valid.
- `EmailOtp` stores HMAC-SHA256 hashes of 6-digit codes (10-minute expiry, 5 attempts, 60-second resend cooldown) for email verification, email change, self deletion, and admin deletion. The code itself is never stored.
- `PasswordResetToken` stores only a hash of the random link token (1-hour expiry, single use). A successful reset bumps `sessionVersion`, so all existing JWTs are rejected on their next request.
- `AdminAuditLog` snapshots admin/target emails so the log survives account deletion; `AnonymousProfileEvent` stores one random device-generated id plus the creation time for local-mode profile counts, and nothing else.

## Accounts, email, and security

- Auth.js uses JWT sessions. Every session refresh checks `User.suspendedAt`, `User.sessionVersion`, and the `UserSession` row, so suspension, password reset, Google takeover, and "sign out of all devices" revoke access immediately (the jwt callback returns `null`, which clears the cookie).
- Password reset, suspension, takeover, and sign-out-all bump `sessionVersion`; changing the email revokes only the other `UserSession` rows.
- Email flows (verification, resend, forgot/reset password, change email, deletion code, notices, admin actions) run through the server-only `EmailService` (nodemailer). Templates are table-based with inline styles, AR/EN copy, a plain-text alternative, and a dark-mode style block. When `SMTP_HOST`/`MAIL_FROM` are empty the service is disabled and every email-dependent UI element is hidden.
- Google is registered only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set. Linking rules live in `lib/security/google-linking.ts`: verified match → link; unverified match → takeover (new unusable password hash, verified email, revoked sessions, notice email); no match → new verified account. In-app browsers are detected client-side and shown an "open in browser" prompt.
- Cloudflare Turnstile is verified server-side only when both keys are configured; otherwise no widget renders and no check runs.
- `/admin/management` is restricted to `ADMIN_EMAILS` (everyone else gets 404). It shows counts only, supports search/sort/pagination, expandable per-profile counts, suspend/unsuspend with a required reason, manual verification, resend verification, reset links, deletion that requires the target email plus a code sent to the acting admin, and an audit log. The admin AI health check also verifies the SMTP connection.
- Local-mode profile creation sends one anonymous event (random device id + creation time) to `/api/anonymous-profile`; no IP, user agent, name, or reading is stored with it.

## Local vs account storage

Components never talk to Prisma directly. They use the `DataRepository` interface:

```mermaid
flowchart LR
  UI[React components] --> Repo{DataRepository}
  Repo -->|no session| Local[Local repository<br/>localStorage]
  Repo -->|session| Remote[Remote repository<br/>fetch /api/*]
  Remote --> API[Authorized route handlers]
  API --> DB[(SQLite via Prisma)]
```

- Local mode keeps patients, readings, insulin types, and settings in `localStorage` under `sukrify.*` keys. Core tracking works fully offline.
- Account mode uses the same UI against authenticated API routes. A migration card in the dashboard copies local data into the account.
- The repository split is what allows the app to start with no account and convert later without changing pages.

## Realtime and contributors

- Socket.io joins clients to rooms named after patient IDs. The server validates the session (owner, contributor, or public patient) before joining.
- Owner mutations emit `reading:created`, `reading:updated`, `reading:deleted`, `patient:updated`, or `contributors:changed`; clients update badges and toasts without polling.
- Public viewers get read-only events for public profiles; making a profile private disconnects non-owner sockets.
- Contributors are account users linked through `PatientContributor`. Their readings are external and pending until the owner approves them; approvals and rejections are logged in `ActivityLog` and can notify the contributor with Web Push.

## PWA, service worker, and push

- `scripts/sw-template.js` and `scripts/build-sw.mjs` generate `public/sw.js` at build time with hashed cache names (`sukrify-static-*`, `sukrify-pages-*`, `sukrify-ocr-*`). On activation the worker deletes stale `sukrify-*` caches **and any legacy `sokra-*` cache left by the previous brand**.
- The shell and offline page are cached; navigations fall back to `offline.html`; API requests are never cached.
- Install prompts use `beforeinstallprompt` where available and instructions for iOS.
- Push uses VAPID keys (`web-push`), one `PushSubscription` per device, and per-user notification switches. Viewers can opt into browser notifications while a public profile tab is open.

## First-party analytics

- `/api/track` records page views with a salted IP hash, session ID, referrer, UTM fields, country (offline `geoip-lite`), device/browser/OS, and locale.
- There are no cookies for analytics and no third-party scripts.
- `/admin/analytics` is restricted by `ADMIN_EMAILS` and shows traffic, signups by campaign, and AI usage (on-device vs providers), including per-key request stats and current provider key state. All analytics can be disabled by leaving `ADMIN_EMAILS` empty.
- `/admin/management` shows account totals, anonymous local-profile counts with a 30-day chart, a counts-only accounts table (search/sort/pagination with expandable per-profile counts), audited admin actions, and an SMTP test email button. Reading values, notes, and health data are never rendered there.

## i18n, RTL, and theming

- Every page lives under `src/app/[locale]` and is served at `/ar/...` or `/en/...` (next-intl routing with `localePrefix: "always"`). `src/proxy.ts` redirects `/` with a 307 to the saved `NEXT_LOCALE` cookie (then `Accept-Language`, else `/ar`), and keeps legacy unprefixed paths and `?lang=` URLs working with permanent 301s that preserve the path and query. Arabic is the default; Googlebot without cookies always gets `/ar`.
- Messages live in `src/i18n/messages/{ar,en}.json`. Layout copy that is long-form (guide, legal, SEO) lives in typed `src/content` modules instead.
- `<html lang dir>` is set per request; Tailwind logical properties (`ms-*`, `me-*`, `start/end`) keep layouts RTL-safe.
- Theme is handled by `next-themes` (`class` strategy); brand tokens exist for light and dark in `globals.css` and `tailwind.config.ts`. Status colors are semantic and unchanged between locales.

## PDF reports

- `@react-pdf/renderer` builds the report on the client from the current profile range.
- Fonts are registered from `public/fonts` (IBM Plex Sans Arabic / Inter / Poppins for the footer wordmark), and the PDF header uses the light logo from `public/brand/logo-en-light@2x.png`.
- Reports include the summary, range distribution, readings, doses, and a medical disclaimer; Arabic reports render RTL.

## Build and deploy pipeline

```mermaid
flowchart LR
  A[npm run build] --> B[prisma generate]
  B --> C[copy OpenCV + build OCR workers]
  C --> D[next build]
  D --> E[build:server → dist-server/server.cjs]
  E --> F[build:pwa → public/sw.js]
  F --> G[security.txt + start with PM2]
```

- The build is reproducible from a clean checkout; generated artifacts (`dist-server`, `public/sw.js`, `public/opencv`, `public/ocr`) are gitignored.
- PM2 runs `dist-server/server.cjs` in fork mode (one process) because SQLite is a single writer. Nginx terminates TLS, serves as a reverse proxy, and upgrades WebSocket connections.
- Environment variables are validated by Zod in `src/lib/env.ts` both at build time (`next.config.ts`) and at server start, so a bad configuration fails fast. SMTP, Google, and Turnstile pairs must be set together or not at all; missing pairs leave their features fully hidden.
- The old host `sokra.farghaly.dev` is redirected with a 301 to the configured `NEXT_PUBLIC_APP_URL` in `server.ts`, preserving path and query.

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the full Ubuntu/Nginx/PM2/backup runbook.
