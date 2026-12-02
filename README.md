# Sokra

Sokra is a mobile-first blood glucose tracker for people with diabetes and the people who care for them. It supports completely local use (no account), or an account-backed mode with multi-device sync, public doctor-facing profiles, realtime updates, QR sharing, and Arabic/English PDF reports.

The interface is Arabic-first with full RTL support, and ships in English as well. It is a tracking and information-sharing tool — **not medical advice**.

## Highlights

- **Two modes**
  - Local: all data stays in this browser's `localStorage`; every feature except public profiles and realtime.
  - Account: SQLite-backed data, available from any device, with migration from local data.
- **Multiple patient profiles** per account, each with its own display name, diabetes type, preferred unit, timezone, insulin types, and privacy setting.
- **Patient-timezone aware**: day grouping, ranges, charts, reading forms, OCR dates, and PDFs use the patient's IANA timezone (default `Africa/Cairo`), including Egypt DST transitions.
- **Insulin management**: insulin types can be edited or archived. Archiving hides a type from new readings but preserves its name and doses on existing readings, public profiles, and reports.
- **Reading entry**
  - Fast manual form with context chips, insulin doses, and notes.
  - Camera capture with automatic LCD detection, perspective correction, live reading, and auto-capture voting.
  - Manual four-corner override, camera switching, torch, zoom, continuous focus, and high-resolution capture.
  - Multi-image upload with automatic screen detection and an adjustable quad crop.
- **On Call Plus OCR**
  - A custom seven-segment decoder runs in a Web Worker as the primary reader, fully on-device.
  - Integral-image adaptive thresholding, denoising, line/digit-box projection, skew-aware segment sampling, and per-digit confidence.
  - HI/LO, date/time/AM-PM checks, and strict value validation; Tesseract is used only as a fallback.
  - OpenCV.js runs lazily in a separate worker for LCD contour detection, optical-flow tracking, and perspective warping.
  - Hidden debug view (tap the confidence badge 5×) shows the processed mask, digit boxes, and lit segments.
  - Pluggable `ReadingExtractor` interface for a future vision model.
- **Batch entry**
  - Camera stays open for "capture next", multiple uploads, or multiple manual rows.
  - Background OCR queue per draft row.
  - Exact and ±5-minute possible duplicate detection across storage and the current batch.
  - Per-row save/skip decisions, "skip all exact duplicates", and a saved/skipped summary.
  - Nothing is saved until “Save all”.
- **Patient profile**
  - One URL for both owner and visitor: `/profile/[id]`.
  - Private by default; friendly private page for visitors.
  - Owner preview at `/profile/[id]?view=shared`.
  - Latest reading, grouped reading list, context/date filters, ADA/consensus range references, TIR, GMI, line chart, and averages by time/context.
  - 7/14/30/90-day presets and custom date ranges; all stats/charts follow the range.
- **Sharing**
  - No generated tokens: the share dialog copies the profile URL and renders a downloadable QR code.
  - Private profiles must be made public first.
  - Public responses never expose the owner's email or full name.
- **Realtime**
  - Socket.io rooms scoped to patient IDs, authorized server-side.
  - Live add/edit/delete propagation to owner devices and public viewers.
  - Toast + unread new-reading badge.
  - Optional browser notification for public viewers (network) while their profile tab is open.
  - Turning a profile private emits an event and disconnects non-owner sockets.
  - Reconnects refresh data and re-authorize with a fresh socket token.
- **Installable PWA**
  - Manifest, maskable icons, apple-touch icon, and a generated service worker.
  - Install button and dismissible dashboard banner, with the iOS Safari Share → Add to Home Screen sheet as fallback.
  - Offline public pages and OCR assets: OpenCV.js, both OCR workers, and the Tesseract fallback assets are precached, while profile, batch, and other user-data pages are deliberately never cached.
  - “New version available” toast when an updated service worker is waiting.
- **SEO and public content**
  - Per-page canonical URLs, Arabic/English hreflang, Open Graph/Twitter images generated with `next/og`, JSON-LD, sitemap, and robots rules.
  - Arabic and English About, Terms of Use, and Privacy Policy pages.
  - Patient profiles are always `noindex, nofollow` and excluded from the sitemap, even when public.
- **Account data rights**
  - Full JSON or CSV export and permanent account deletion from account settings, with password confirmation.
- **First-party visitor analytics**
  - Anonymous, server-side page counts with UTM attribution, salted IP hashes, offline GeoIP country lookup, and an admin-only dashboard protected by `ADMIN_EMAILS`.
  - No third-party analytics scripts, advertising trackers, or raw IP storage.
- **PDF reports**
  - Arabic RTL and English, embedded IBM Plex Sans Arabic.
  - Logo, display name, selected period, generation date, stats, TIR breakdown, chart image, and complete paginated readings table.
  - Available to the owner and public viewers.
- **Platform**
  - Next.js App Router + custom Node server for Socket.io.
  - Prisma + SQLite, Auth.js credentials with bcrypt.
  - Zod validation, rate limits, ownership checks on every mutation, security headers.
  - Seed script with one demo user, two patients, insulin types, and realistic readings.

## Stack

- Next.js 16.4 (App Router, TypeScript, Turbopack builds)
- React 19
- Custom Node server (`server.ts`) + Socket.io 4
- Prisma ORM 6 + SQLite
- Auth.js 5 beta (Credentials, JWT sessions) + bcryptjs
- Tailwind CSS 3.4 + shadcn/ui-style Radix components
- Framer Motion, Recharts, next-intl, next-themes
- OpenCV.js (`@techstark/opencv-js`) + custom seven-segment decoder; Tesseract.js 7 fallback with self-hosted `ssd` + `eng` models
- `@react-pdf/renderer`, `qrcode`, date-fns + `date-fns-tz`, Zod
- `geoip-lite` for offline country lookup in first-party analytics
- PWA via a generated service worker (no runtime dependency), esbuild for the compiled server

## Project structure

```text
sokra/
├── server.ts                     # Next.js + Socket.io custom server
├── ecosystem.config.cjs          # PM2 configuration
├── LICENSE                       # Apache License 2.0
├── NOTICE                        # Copyright and third-party attributions
├── deploy/
│   ├── nginx.sokra.conf.example
│   └── backup-sokra.sh
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── prisma.config.ts              # schema path, migrations, seed command, env URL
├── public/
│   ├── fonts/                    # IBM Plex Sans Arabic / Inter (OFL)
│   ├── icons/                    # generated PWA/app icons incl. maskable
│   ├── tesseract/                # fallback worker + WASM cores
│   ├── traineddata/              # ssd (integer) + eng models
│   ├── opencv/                   # generated OpenCV.js + license
│   ├── ocr/                      # generated OpenCV + segment workers
│   ├── offline.html              # offline navigation fallback
│   └── sw.js                     # generated by npm run build (not edited by hand)
├── scripts/
│   ├── generate-icons.mjs
│   ├── copy-tesseract.mjs
│   ├── build-server.mjs          # bundles server.ts → dist-server/server.cjs
│   ├── sw-template.js            # service-worker source template
│   ├── sw-policy.mjs             # safe navigation allowlist
│   ├── copy-opencv.mjs           # copies OpenCV.js + license
│   ├── build-ocr-workers.mjs     # bundles both OCR workers
│   ├── generate-meter-fixtures.mjs
│   └── build-sw.mjs              # hashes build assets → public/sw.js
└── src/
    ├── app/                      # pages, sitemap/robots/OG, API route handlers
    ├── components/               # UI, content, admin, profile, OCR, PDF UI
    ├── content/                  # Arabic/English page and legal copy
    ├── hooks/
    ├── i18n/                     # ar/en messages + next-intl request config
    ├── lib/
    │   ├── data/                 # DataRepository + local/remote implementations
    │   ├── ocr/                  # tracker client, seven-segment decoder, fallback, canvas
    │   ├── pdf/                  # RTL report document + chart image generator
    │   ├── analytics*.ts         # first-party tracking, hashing, UA parsing
    │   ├── auth.ts
    │   ├── seo.ts
    │   ├── glucose.ts
    │   └── validation.ts
    ├── proxy.ts                  # ?lang=ar/en locale rendering and cookie
    ├── workers/                  # seven-segment worker source
    └── types/
```

## Local setup

### Requirements

- Node.js 22+ (Next.js 16 requires a modern Node release)
- npm 10+
- A Chromium-based browser for camera OCR during development (`localhost` is treated as a secure origin)

### 1. Install and configure

```bash
cp .env.example .env
# Generate a real secret:
openssl rand -base64 32   # put the output in AUTH_SECRET
npm ci
```

For local development `.env` can be:

```dotenv
DATABASE_URL="file:./sokra.db"
AUTH_SECRET="<openssl-rand-base64-32>"
AUTH_TRUST_HOST="true"
AUTH_URL="http://localhost:3000"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
PORT=3000
HOSTNAME="0.0.0.0"
ANALYTICS_SALT="<openssl rand -hex 32>"
ADMIN_EMAILS="you@example.com"
```

Generate the analytics salt with `openssl rand -hex 32`. Analytics is disabled (with a server warning) if `ANALYTICS_SALT` is missing, so raw IPs are never stored as a fallback.

`DATABASE_URL` is relative to the Prisma schema in development, so `file:./sokra.db` creates `prisma/sokra.db`. Prisma is configured through `prisma.config.ts`, which loads `.env`, sets the schema/migrations paths, reads `DATABASE_URL`, and runs `tsx prisma/seed.ts` for `prisma db seed`.

### 2. Create the database and seed

```bash
npx prisma migrate dev
npm run db:seed
```

The seed is idempotent for the demo account and creates:

- Demo login: `demo@sokra.app` / `SokraDemo!2026`
- Layla Ahmed (`Layla A.`) — public, mg/dL, 151 readings
- Youssef Omar (`Y. Omar`) — private, mmol/L, 148 readings
- Per-patient insulin types and realistic context/timing patterns

**Do not run the demo seed on a public production database without changing or removing the demo credentials.**

### 3. Run

```bash
npm run dev
```

Open `http://localhost:3000`.

Other useful scripts:

```bash
npm run typecheck        # strict TypeScript check
npm test                 # Vitest unit tests (stats, timezone/DST, thresholds, parser, duplicates, PWA rules)
npm run build            # prisma generate + Next build + compiled server + service worker
npm run build:server     # only bundle server.ts → dist-server/server.cjs
npm run build:pwa        # only regenerate public/sw.js from the current .next build
npm run build:ocr        # bundle OpenCV tracking + seven-segment workers
npm run assets:opencv    # copy @techstark/opencv-js into public/opencv
npm start                # compiled production server (expects a build)
npm run db:migrate       # prisma migrate dev
npm run db:deploy        # prisma migrate deploy
npm run db:studio        # Prisma Studio
npm run icons            # regenerate app icons from public/logo-mark.svg
npm run assets:tesseract # copy worker/core and gzip models if raw models exist
```

`npm run build` copies OpenCV and builds the OCR workers before Next.js, then bundles `dist-server/server.cjs` and `public/sw.js`. It needs devDependencies (`esbuild` for the server/workers and `tsx` if you run the seed). Do not install with `--omit=dev` or `NODE_ENV=production npm ci` on a build machine; install normally, then run the production start command.

## Data model

See [`prisma/schema.prisma`](prisma/schema.prisma). Patient IDs are UUID v4 values generated by Prisma (`@default(uuid())`), so they are cryptographically random, non-sequential, and not guessable. The UUID migration rewrites existing patient primary keys and their reading/insulin relations, so any previously shared profile URLs need to be regenerated after upgrading. Readings store glucose internally as integer **mg/dL**; display converts to mmol/L (`mg/dL / 18`). HI/LO use the sentinel bounds 600/20 mg/dL plus a `special` field so the UI and report never present them as ordinary numeric values.

Key relations:

- `User 1:n Patient`
- `Patient 1:n Reading`
- `Patient 1:n InsulinType`
- `Reading 1:n InsulinDose`
- `InsulinType 1:n InsulinDose`

`User` also stores optional first-touch signup attribution (`signupUtm*`) captured from the campaign cookie. `Visit` holds private first-party analytics records; it is not linked to patient readings.

## Timezones

Every patient has an IANA timezone (default `Africa/Cairo`), editable in patient details/settings. Day grouping, 7/14/30/90-day presets, custom range boundaries, time-of-day averages, reading forms, OCR date/time interpretation, PDF dates, and chart axes all use that patient zone—not the server or viewer timezone. Existing patients migrate to `Africa/Cairo`. Use `date-fns-tz`/`Intl` for conversions; the OCR missing-year correction also evaluates “future” in the patient zone.

## Insulin archiving

“Delete” for an insulin type archives it (`archived: true`) instead of removing the row. Archived types disappear from the insulin picker for new readings and from the active settings list, but remain available on existing readings and in PDFs/public data, and can be restored from the archived section. The database relation is `onDelete: Restrict`, so a type with doses cannot be hard-deleted accidentally.

## Browser notifications (viewers)

A public-profile viewer can enable “Notify me of new readings”. The preference is stored locally per patient and asks for Notification permission only on user action. Notifications appear while the profile tab is open (Socket.io-connected), using the service worker when available and falling back to `new Notification`. The existing in-app toast and unread badge remain. This requires HTTPS (or `localhost`).

## PWA, offline, and install

- `src/app/manifest.ts` declares the app name **Sokra**, `start_url: "/dashboard"`, standalone display, Arabic-first metadata, 192/512 icons plus maskable 192/512 icons.
- `scripts/build-sw.mjs` runs after `next build`, walks the hashed `.next/static` output, and writes `public/sw.js`. It precaches `/_next/static`, fonts, icons, offline fallback, OpenCV.js, both OCR workers, and the fallback Tesseract worker/WASM/`ssd`/`eng` assets. Do not hand-edit `public/sw.js`.
- Navigation responses are network-first and cached only for the explicit allowlist `/`, `/about`, `/terms`, `/privacy`, and an empty `/dashboard` shell (with at most a `lang` query). `/profile/*`, `/admin/*`, `/settings`, `/contribute/*`, `/login`, `/signup`, any other query-bearing dashboard page, and RSC payloads are never cached. `/api`, `/socket.io`, `/__internal`, and the manifest are excluded.
- The `/dashboard` install shell is fetched with `credentials: "omit"`, so the cached shell never contains a signed-in user's data.
- On logout and account deletion, the client posts `CLEAR_PAGE_CACHES` to the worker and also deletes every `sokra-pages-*` cache directly. The worker version includes the build ID and timestamp, so each build replaces old page caches.
- Static assets, fonts, icons, OpenCV.js, both OCR workers, and the Tesseract fallback models are precached, so OCR continues to work offline in a camera/upload tab that is already open. The profile and batch HTML itself is never stored, so those pages cannot be reopened from the cache while offline.
- The header install button and dashboard banner use `beforeinstallprompt` on Chromium; iOS Safari gets a Share → Add to Home Screen sheet. Both hide in standalone mode or after the banner is dismissed (`localStorage`). A waiting service worker triggers a “new version available” toast with a refresh action.
- `/sw.js` and `/manifest.webmanifest` are served with `Cache-Control: no-cache, no-store, must-revalidate` from `next.config.ts`; `/sw.js` also allows scope `/`.
- **HTTPS is required** for service-worker registration, installability, camera, and notifications on a VPS (Nginx + Certbot below). `localhost` is the development exception.
- Lighthouse 11.7.1 (`npx lighthouse@11.7.1 <url> --only-categories=pwa`) reports **PWA 1.0**, including installable manifest, maskable icon, viewport, and content-width checks.

## SEO, locale URLs, and public content

- All canonical, Open Graph, sitemap, robots, and JSON-LD URLs derive from `NEXT_PUBLIC_APP_URL`; there is no production domain in the source.
- Arabic is the default at clean URLs. `?lang=en` (or `?lang=ar`) is honored by `src/proxy.ts` and produces a server-rendered English document with `lang="en" dir="ltr"`; it also persists the language cookie.
- Each public page has a unique title (rendered as `%s | Sokra`), description, keywords, self-canonical, and Arabic/English/`x-default` hreflang alternates. Login and signup are included because they are public; dashboard, profiles, admin, and settings are excluded.
- `src/app/og/route.tsx` generates a 1200×630 Open Graph image for every public page and language with `next/og`, the Sokra mark, and brand colors. Metadata points social cards at the correct localized image.
- Root layout outputs JSON-LD for the DevXor Team Organization, the Sokra WebSite, and a free `HealthApplication` WebApplication (`price: 0`, `isAccessibleForFree: true`).
- `/sitemap.xml` includes landing, about, terms, privacy, login, and signup in both languages with `lastModified` and hreflang alternates. `/robots.txt` points to it and disallows `/api/`, `/dashboard`, `/profile/`, `/admin/`, `/settings`, `/contribute/`, and `/__internal/`.
- `/profile/[id]` always emits `noindex, nofollow, noarchive` metadata and an `X-Robots-Tag` header, even for public profiles. It is never added to the sitemap.
- About, Terms, and Privacy are linked in the footer and on the landing page. Terms and Privacy include an in-page table of contents; each page has a single `h1` and semantic section headings.
- Verified on the production build with Lighthouse 11.7.1: **SEO 1.0** for the English About page and **PWA 1.0** for the dashboard.

## Account settings and data rights

`/settings` is available from the account menu. It offers:

- **Export JSON** — account details plus all patients, insulin types, readings, and doses (password hash excluded).
- **Export CSV** — a spreadsheet-friendly reading export (UTF-8 BOM, formula-injection protection) including patient metadata, insulin types, notes, and doses.
- **Delete account** — requires the account email and password, then permanently deletes the user and cascaded patient/reading/insulin data. Browser page caches are cleared before sign-out.

The Privacy Policy links to this page and describes the exact three purposes of account data.

## First-party visitor analytics

This feature is intentionally self-contained and does not load any third-party script.

- A small `PageViewTracker` calls `POST /api/track` once per client page view. The API skips bots, prefetch/prerender requests, APIs, static assets, and admin pages. Profile routes are reduced to `/profile`; the patient ID never reaches the database or the admin UI.
- Each visit stores path, locale, external referrer (host + path), UTM fields, a salted SHA-256 IP hash, country from offline `geoip-lite`, device/browser/OS, a first-party visit-session ID, and signed-in status. Raw IPs and user agents are not stored.
- UTM values are captured into a first-party, `HttpOnly` campaign cookie and attached to later visits in that attribution session and to new accounts (`User.signupUtm*`).
- `/admin/analytics` is accessible only to emails in `ADMIN_EMAILS`; all other users receive a 404. It shows visits, unique visitors, sessions, signups, a daily trend chart, top sources/campaigns/referrers/pages/countries/devices, and signups by campaign with date filters.
- `server.ts` deletes visit rows older than 12 months once at startup and then every 24 hours.
- Set `ANALYTICS_SALT` (secret) and `ADMIN_EMAILS` (comma-separated); if the salt is missing, tracking is skipped rather than storing unsalted hashes.

## Attribution footer

Every page footer, and every generated PDF page, shows the current year and “All rights reserved to DevXor Team” linking to <https://www.devxor.team>, followed by “Made with ♥ Omar Farghaly” linking to <https://farghaly.dev>. Links open in a new tab. Labels are translated in Arabic and English; the heart is small and red.

## Range references

The app uses the following categories, referenced in the UI and PDF:

- Level 2 hypoglycemia: `< 54 mg/dL`
- Level 1 hypoglycemia: `54–69 mg/dL`
- Target range: `70–180 mg/dL`
- High: `181–250 mg/dL`
- Very high: `> 250 mg/dL`
- Fasting / before meal target: `80–130 mg/dL`
- After meal target: `< 180 mg/dL`

Sources are named in the in-app range tooltip, stats section, and PDF: **ADA Standards of Care** and the **International Consensus on Time in Range**.

GMI uses `3.31 + 0.02392 × mean glucose (mg/dL)` and notes that enough readings are required to be meaningful. The app also shows a visible non-medical-advice disclaimer.

## OCR and camera notes

- **Primary nine/seven-segment decoder:** a deterministic Web Worker performs grayscale normalization, Bradley-style integral adaptive thresholding, small-blob removal, row/column projection, digit-box extraction, skew-aware sampling of the seven zones, lookup decoding, HI/LO handling, date/time validation, and per-digit confidence. The overall field confidence is the lowest digit confidence.
- **OpenCV.js tracker:** `@techstark/opencv-js` is loaded lazily in its own Web Worker on camera/upload screens. It uses grayscale/Canny/adaptive thresholding, `findContours`, `approxPolyDP`, LCD-specific scoring (bright interior, darker surround, aspect, digit blobs), `calcOpticalFlowPyrLK` tracking with EMA smoothing, and `getPerspectiveTransform`/`warpPerspective`. Detection is capped near 12 FPS and the segment decoder runs at ~5 FPS with frame skipping and 3-of-5 voting. In the production fake-camera test on desktop Chrome, the live pipeline sustained ~11 FPS; a segment decode took about 25 ms. The UI displays the live worker FPS, and slow devices skip frames rather than blocking preview.
- **Manual override:** all four detected corners remain draggable. Adjusting a corner pauses auto-tracking/capture; “Auto detect” resumes it. With no detection, the saved manual rectangle is used.
- **Camera controls:** cycles all `videoinput` devices with exact `deviceId`, remembers the last camera, mirrors only front-camera previews, requests 1920×1080 with continuous focus, captures with `ImageCapture.grabFrame` where available, and exposes torch/zoom when supported.
- **Crop geometry:** physical LTR left/top/width/height math, pointer capture, object-fit mapping, mirror conversion, and per-camera persistence. Unit tests cover RTL-independent pointer math, mirroring, cover/contain offsets, and native-pixel mapping.
- **Debug:** tap the confidence badge five times to view the processed mask, detected boxes, and lit a–g segments.
- **Fixtures:** `tests/fixtures/meter/` accepts real photos named like `136_12-02_12-29PM.jpg`; `npm test` reports value/date/time accuracy. The five committed fixtures are synthetic (straight, glare/rotation, HI, LO) because no real meter photos were present in the repository; all five currently decode correctly.
- **Fallback:** Tesseract remains available only when the primary decoder cannot produce a validated result. Its `eng`/`ssd` assets stay self-hosted.
- To swap in a future extractor, implement `ReadingExtractor` in `src/lib/ocr/types.ts`; UI code only depends on that contract.
- Camera and OCR require HTTPS in production (or `localhost` in development). OpenCV.js and both OCR workers are precached by the service worker for offline use.

## PDF notes

PDF generation is client-side. Arabic uses embedded IBM Plex Sans Arabic TTFs and explicit RTL text direction plus mirrored flex layouts. The line chart is rendered to a PNG off the selected reading set and embedded in the report. Reports contain no owner email and are available from both owner and viewer modes.

## Realtime notes

- Socket.io shares the same HTTP server on `/socket.io`.
- A short-lived signed socket token is obtained from `/api/socket-token` for authenticated users. Anonymous viewers may join only public profiles.
- Rooms are `patient:<id>`. Join authorization checks the profile's public flag or the owner session server-side.
- Route handlers emit through an in-process emitter, with a loopback-only secret-protected fallback endpoint (`/__internal/broadcast`) so realtime works reliably with the custom Next server. Nginx should block that endpoint (the sample does).
- PM2 must run **one instance in fork mode** because SQLite and the in-memory rate limiter are single-instance. Horizontal scaling would require Redis for Socket.io and a shared rate-limit store.

## Security

- Access control is enforced server-side for every patient/reading/insulin API route and socket join/event.
- Public profile API selects and returns only safe fields; tests verify that owner email/full name/ownerId are absent.
- Login and signup are rate-limited; public profile reads are limited to 60/minute per IP. If behind Nginx, ensure `X-Forwarded-For` is set (the sample config does).
- All API input is validated with Zod. Passwords use bcrypt cost 12 and a generic failure response.
- JSON bodies are size-limited. Uploaded images never reach the server.
- Security headers are set in `next.config.ts`; Nginx adds HSTS after TLS is confirmed (optional line in the sample).
- The app is designed for a single VPS. Keep SQLite and the app outside public web roots.

## Production deployment on Ubuntu

The example assumes:

- Domain: `sokra.example.com`
- App directory: `/var/www/sokra`
- Database: `/var/lib/sokra/sokra.db`
- Node process: `127.0.0.1:3000` behind Nginx

### 1. Base packages

```bash
sudo apt update
sudo apt install -y curl git nginx sqlite3 ufw
# Install Node.js 22 LTS from NodeSource (or use nvm)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

### 2. Create the app user and data directories

```bash
sudo adduser --disabled-password --gecos "" sokra
sudo mkdir -p /var/www/sokra /var/lib/sokra /var/backups/sokra
sudo chown -R sokra:sokra /var/www/sokra /var/lib/sokra /var/backups/sokra
sudo chmod 750 /var/lib/sokra /var/backups/sokra
```

Copy/clone the repository into `/var/www/sokra` and make the app user the owner.

Run the remaining application and PM2 commands as the `sokra` user (for example: `sudo -u sokra -H bash`) unless a command is explicitly marked as root/system-level.

### 3. Production environment

Create `/var/www/sokra/.env` (owned by `sokra`, mode `600`):

```dotenv
DATABASE_URL="file:/var/lib/sokra/sokra.db"
AUTH_SECRET="<openssl rand -base64 32>"
AUTH_TRUST_HOST="true"
AUTH_URL="https://sokra.example.com"
NEXT_PUBLIC_APP_URL="https://sokra.example.com"
PORT=3000
HOSTNAME="127.0.0.1"
ANALYTICS_SALT="<a different openssl rand -hex 32 secret>"
ADMIN_EMAILS="owner@example.com"
```

- `DATABASE_URL` is absolute and outside the build directory.
- `NEXT_PUBLIC_APP_URL` is used at build time for metadata; set it before `npm run build`.
- `ANALYTICS_SALT` must be a new secret; changing it resets the ability to correlate hashed visitors across the change.
- `ADMIN_EMAILS` is a comma-separated allowlist for `/admin/analytics`. Leave it empty to disable admin analytics access entirely.
- Binding to `127.0.0.1` keeps Node behind Nginx. Do not expose port 3000.
- Change the demo password or skip seeding in production.

### 4. Install, migrate, build

Run as the `sokra` user:

```bash
cd /var/www/sokra
npm ci                 # includes devDependencies; the build uses esbuild/tsx
npx prisma migrate deploy
# Optional demo data for a private staging instance only:
# npm run db:seed
npm run build          # Next.js + dist-server/server.cjs + public/sw.js
```

### 5. Start with PM2

The build also compiles the custom server to `dist-server/server.cjs` with esbuild. The included [`ecosystem.config.cjs`](ecosystem.config.cjs) runs that compiled JavaScript file with plain Node, one fork instance. Production does not use `tsx`.

```bash
pm2 start ecosystem.config.cjs --update-env
pm2 save
pm2 startup systemd
# Run the sudo command PM2 prints, then:
sudo systemctl enable pm2-sokra
```

`pm2 status` should show `dist-server/server.cjs` running under Node. If `dist-server/server.cjs` is missing, run `npm run build` before starting.

Check:

```bash
pm2 status
pm2 logs sokra
curl http://127.0.0.1:3000/api/health
```

### 6. Nginx reverse proxy with WebSocket upgrade

Copy [`deploy/nginx.sokra.conf.example`](deploy/nginx.sokra.conf.example):

```bash
sudo cp deploy/nginx.sokra.conf.example /etc/nginx/sites-available/sokra
sudo sed -i 's/sokra.example.com/your-real-domain.tld/g' /etc/nginx/sites-available/sokra
sudo ln -s /etc/nginx/sites-available/sokra /etc/nginx/sites-enabled/sokra
sudo nginx -t
sudo systemctl reload nginx
```

The critical Socket.io settings are:

```nginx
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection $connection_upgrade;
proxy_read_timeout 3600s;
proxy_send_timeout 3600s;
```

The `map $http_upgrade $connection_upgrade` block must be present in the `http` context. The example includes it at the top of the site file. Keep the `/__internal/broadcast` deny rule.

### 7. HTTPS with Certbot

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-real-domain.tld
sudo certbot renew --dry-run
```

Certbot updates the Nginx server block for TLS and HTTP→HTTPS redirect. After confirming HTTPS, consider adding the HSTS line included as a comment in the sample.

### 8. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Do not open port 3000.

### 9. Daily SQLite backup

Install the backup script and schedule it:

```bash
sudo cp deploy/backup-sokra.sh /usr/local/bin/sokra-backup
sudo chmod 700 /usr/local/bin/sokra-backup
sudo /usr/local/bin/sokra-backup
```

Add to root's crontab (`sudo crontab -e`):

```cron
15 3 * * * SOKRA_DB_PATH=/var/lib/sokra/sokra.db SOKRA_BACKUP_DIR=/var/backups/sokra /usr/local/bin/sokra-backup >> /var/log/sokra-backup.log 2>&1
```

The script uses SQLite’s `.backup` command (safe while the app is running), gzips backups, and removes files older than 14 days. Confirm by listing `/var/backups/sokra`.

Restore procedure (stop the app first):

```bash
pm2 stop sokra
gunzip -c /var/backups/sokra/sokra-YYYY-MM-DD_HH-MM-SS.db.gz > /var/lib/sokra/sokra.db
sudo chown sokra:sokra /var/lib/sokra/sokra.db
pm2 start sokra
```

### 10. Updating the app

```bash
cd /var/www/sokra
sudo -u sokra git pull        # or rsync the release
sudo -u sokra npm ci
sudo -u sokra npx prisma migrate deploy
sudo -u sokra npm run build
pm2 restart sokra --update-env
```

Each build regenerates `dist-server/server.cjs` and `public/sw.js`; PM2 restarts the compiled artifact, not TypeScript. Existing installed clients receive the new service worker and show the “new version available” toast. Do not delete `public/sw.js` without rerunning the build.

`pm2 reload` is not used because this app intentionally runs a single fork instance.

#### Upgrading from an earlier Sokra release

This release adds four migrations:

- `20261202145725_insulin_type_archive` — adds `InsulinType.archived` and changes `InsulinDose` to `onDelete: Restrict`.
- `20261202152929_patient_uuid_ids` — rewrites existing patient IDs to UUID v4 and updates readings/insulin types. **Previously shared `/profile/<id>` URLs will stop working**; open each profile and regenerate its share link/QR after upgrading.
- `20261202153710_patient_timezone` — adds `Patient.timezone` with default `Africa/Cairo`.
- `20261202165543_analytics_and_signup_attribution` — adds the `Visit` analytics table and `User.signupUtm*` attribution columns.

Apply them with `npx prisma migrate deploy` (ideally after a backup), then `npm ci`, `npm run build`, and `pm2 restart sokra --update-env`. No manual SQL is needed. Existing users have no signup attribution; local browser data is migrated on read (missing timezone defaults to `Africa/Cairo`, missing archive flag to `false`).

Add `ANALYTICS_SALT` and `ADMIN_EMAILS` to the production `.env` before restarting. `NEXT_PUBLIC_APP_URL` must be the real HTTPS origin before the build so canonical URLs, sitemap entries, and Open Graph images are correct.

### Production checklist

- [ ] `.env` has a new `AUTH_SECRET`, correct `AUTH_URL`, and `NEXT_PUBLIC_APP_URL`
- [ ] `DATABASE_URL` points outside the build directory and the file is writable by `sokra`
- [ ] `ANALYTICS_SALT` is a fresh secret and `ADMIN_EMAILS` contains only intended admins
- [ ] Nginx proxies WebSocket upgrades on `/socket.io/` and blocks `/__internal/broadcast`
- [ ] HTTPS is active and the camera works in a mobile browser
- [ ] App installs over HTTPS; installed mode hides the install button/banner
- [ ] With the network disabled, cached public pages load; OCR still works in an already-open local batch tab
- [ ] Profile and batch pages are absent from the service-worker page cache
- [ ] A public viewer can enable notifications and receives a new-reading notification
- [ ] Footer attribution and PDF footer links are visible in Arabic and English
- [ ] `/sitemap.xml`, `/robots.txt`, `?lang=en`, and an OG image return 200 from the public origin
- [ ] A public profile response contains `X-Robots-Tag: noindex` and is absent from the sitemap
- [ ] Account export JSON/CSV works; a test account can be deleted with its password
- [ ] The admin analytics page loads for `ADMIN_EMAILS` and returns 404 for other accounts
- [ ] Demo seed was skipped, or the demo password was changed
- [ ] Backup cron ran once and a test restore was verified
- [ ] `curl /api/health` returns `{"status":"ok"}`
- [ ] UFW allows only SSH/HTTP/HTTPS

## Verification commands

```bash
npm run typecheck
npm test
npm run build
curl http://127.0.0.1:3000/api/health
curl -s http://127.0.0.1:3000/sitemap.xml
curl -s http://127.0.0.1:3000/robots.txt
curl -s "http://127.0.0.1:3000/about?lang=en" | grep '<html'
npx --yes lighthouse@11.7.1 http://localhost:3000/dashboard --only-categories=pwa
```

Manual smoke test after deployment:

1. Open the landing page in Arabic; switch to English and back, then open `/about?lang=en` directly.
2. Use `/dashboard` without an account to create a local profile and reading.
3. Create an account, migrate the local data, and verify the duplicate/skip summary.
4. Create a reading; open a second browser as a visitor; confirm the live toast/badge.
5. Enable viewer notifications, add a reading, and confirm the browser notification.
6. Open the share dialog, copy the URL, download the QR.
7. Generate both Arabic and English PDFs and confirm the timezone and footer on each page.
8. Upload a meter photo: confirm the green auto-detected quad, adjust a corner, then use the crop and verify the editable OCR row.
9. On a phone, test camera switching, torch, zoom, manual corner override, the “Auto detect” resume button, live reading, and auto-capture feedback.
10. Tap the confidence badge five times and verify the binary mask, digit boxes, and lit segments.
11. Run `npm test` and confirm the fixture accuracy line (the committed synthetic fixtures should report 5/5 value/date/time).
12. Install the app, open a local batch tab, go offline, and confirm OCR still runs in that open tab; then confirm a profile/batch page cannot be reopened from the cache.
13. Toggle the profile private and confirm the viewer is moved to the private page.
14. Visit a UTM link, create a test account, and confirm the campaign appears in `/admin/analytics`.
15. Export the test account to JSON and CSV, then delete it from account settings.
16. Log out and verify `sokra-pages-*` caches are gone; confirm no profile page was cached before logout.

## License

Sokra is licensed under the **Apache License 2.0**. See [`LICENSE`](LICENSE) for the full text and [`NOTICE`](NOTICE) for copyright and third-party attributions.

Copyright 2026 DevXor Team (<https://www.devxor.team>). Developed by Omar Farghaly (<https://farghaly.dev>).

The Apache 2.0 license does not grant rights to the Sokra name or logo; see the Terms of Use.

## Credits and licenses

- Logo and generated icons are original Sokra assets.
- IBM Plex Sans Arabic and Inter fonts are SIL Open Font License 1.1; license files are under `public/fonts/`.
- Tesseract.js and its WASM core are Apache-2.0; licenses are under `public/tesseract/`.
- OpenCV.js and `@techstark/opencv-js` are Apache-2.0; the generated copy/license is under `public/opencv/`.
- The `eng` and seven-segment `ssd` traineddata models are Apache-2.0; see `public/traineddata/` and `public/traineddata/LICENSE-*.txt`.
- The decoder design was informed by ssocr and jiweibo/SSOCR (both GPL-3.0); no GPL source was copied. See `NOTICE`.
- GeoLite2 data is created by MaxMind and licensed CC BY-SA 4.0; it is read offline through the Apache-2.0 `geoip-lite` package.
- Range categories reference the American Diabetes Association Standards of Care and the International Consensus on Time in Range.

## Medical disclaimer

Sokra is a tracking and information-sharing tool. It does not diagnose, treat, or replace medical advice. Always follow the guidance of a qualified clinician, especially for hypoglycemia, hyperglycemia, or insulin dosing.
