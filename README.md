# Sukrify

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/brand/logo-en-dark@1x.png">
    <img src="./public/brand/logo-en-dark@3x.png" alt="Sukrify" width="340">
  </picture>
</p>

<p align="center"><strong>Calm tracking. Privacy first.</strong></p>

<p align="center">
  <a href="https://sukrify.com">Website</a> ·
  <a href="https://sukrify.com/guide">User guide</a> ·
  <a href="./docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="./docs/AI-READING.md">AI reading</a> ·
  <a href="./docs/DEPLOYMENT.md">Deployment</a>
</p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Prisma" src="https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-local-003B57?logo=sqlite&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-00A3B5">
  <img alt="License" src="https://img.shields.io/badge/License-Apache--2.0-00246C">
</p>

Sukrify (**سُكريفاي**) is a mobile-first blood glucose tracker for people with diabetes and the people who care for them. It runs fully locally without an account, or with an account for multi-device sync, doctor-facing profiles, QR sharing, contributors, and Arabic/English PDF reports.

Arabic-first with complete RTL support and a full English interface. It is a tracking and information-sharing tool — **not medical advice**.

<div dir="rtl">

**سُكريفاي** تطبيق عربي أولاً لتتبّع قراءات السكر، صُمم للاستخدام اليومي الهادئ وللخصوصية أولاً.

- يعمل محلياً دون حساب، أو بحساب للمزامنة بين الأجهزة.
- قراءة جهاز القياس بالكاميرا تتم على جهازك، مع مساعدة ذكاء اصطناعي اختيارية عند عدم اليقين.
- ملفات متعددة، ومناطق زمنية، وأنواع إنسولين، ومخططات زمنية، ومشاركة عبر رابط أو رمز QR.
- تقارير PDF عربية وإنجليزية، وتثبيت كتطبيق ويب تقدمي مع إشعارات.
- الواجهة كاملة بالعربية والإنجليزية مع دعم RTL.

الموقع: [sukrify.com](https://sukrify.com)

</div>

---

## Table of contents

- [Why Sukrify](#why-sukrify)
- [Screenshots](#screenshots)
- [Features by area](#features-by-area)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)
- [Credits](#credits)
- [Medical disclaimer](#medical-disclaimer)

## Why Sukrify

- **Privacy by default.** Local mode never sends readings anywhere. AI reading runs on-device first and only falls back to downscaled images when the user is online and the read is uncertain. No analytics cookies, no third-party trackers.
- **Built for real meters.** A custom seven-segment decoder handles seven-segment LCDs in bright and dim light, with OpenCV.js detection, perspective correction, and a voting auto-capture flow. Tesseract is only a fallback.
- **Arabic-first, not translated last.** RTL layouts, Arabic typography (IBM Plex Sans Arabic), Arabic PDFs, and Arabic-first copy across every screen.
- **Caregiver-ready.** Multiple profiles, per-patient timezones, contributor codes with owner approvals, activity logs, and push notifications.
- **One codebase, two modes.** The same UI works with `localStorage` or an authenticated SQLite-backed account, with a migration path from local to account.
- **Installable.** Works offline after install as a PWA on Android, iOS, and desktop.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="./docs/images/dashboard-ar-light.webp" width="240" alt="Dashboard in Arabic"><br><sub>Dashboard · العربية</sub></td>
    <td align="center"><img src="./docs/images/profile-en-light.webp" width="240" alt="Trends and ranges in English"><br><sub>Trends · English</sub></td>
    <td align="center"><img src="./docs/images/camera-ar-light.webp" width="240" alt="Camera meter reading in Arabic"><br><sub>Camera reading · العربية</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="./docs/images/reading-ar-dark.webp" width="240" alt="Add reading form in dark mode"><br><sub>Manual reading · dark</sub></td>
    <td align="center"><img src="./docs/images/share-en-light.webp" width="240" alt="Share dialog with QR code"><br><sub>Sharing · QR</sub></td>
    <td align="center"><img src="./docs/images/batch-ar-dark.webp" width="240" alt="Batch entry workspace in dark mode"><br><sub>Batch entry · dark</sub></td>
  </tr>
</table>

More in the [user guide](https://sukrify.com/guide).

## Features by area

**Reading**

- Manual entry with value, HI/LO, date/time, context, insulin doses, and notes.
- Camera reading with LCD detection, perspective warp, live tracking, auto-capture voting, torch, zoom, and camera switching.
- On-device seven-segment decoder plus Tesseract fallback; confidence-aware.
- Batch mode for multiple photos or manual rows, with background OCR and exact/±5-minute duplicate detection.
- Optional AI assist: free providers run automatically on uncertainty; a paid last step runs only after an explicit tap. Agreement and date sanity checks are applied before values reach the form.

**Tracking and insight**

- Multiple patient profiles with their own unit, diabetes type, timezone, and date format.
- Patient-timezone aware grouping, charts, OCR dates, and PDFs.
- Latest reading, range distribution, TIR, GMI, averages, 7/14/30/90-day windows, and custom ranges.
- Insulin types with archiving that preserves historical doses.

**Sharing and care teams**

- Public doctor-facing profiles and QR share links; private by default.
- Contributor codes (`/contribute/<code>`) with owner approvals, rejections, and per-patient activity logs.
- Realtime updates over Socket.io for owners and public viewers.
- Arabic/English PDF reports with the brand logo and a medical disclaimer.

**Privacy, sync, and reliability**

- Local mode with no account, or account mode with SQLite sync and local-to-account migration.
- Optional email verification (6-digit codes), password reset links, email change, and account deletion by emailed code. All email features disappear entirely when SMTP is not configured.
- Session revocation on password reset, suspension, takeover, and "sign out of all devices"; optional Google sign-in and Cloudflare Turnstile, both enabled only when their keys are set.
- Admin account management (`/admin/management`): totals, searchable accounts, suspend/unsuspend with a required reason, manual verification, password reset links, audited actions, and emailed test checks — counts only, never health data.
- Web Push notifications for contributor activity and approvals (Android and installed iOS 16.4+ PWAs).
- Installable PWA with offline shell and safe cache migration across app versions.
- First-party analytics with a salted IP hash, no cookies, and no third-party scripts.
- Zod-validated environment at build and startup; persistent provider limits without storing keys.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS · custom Node server with Socket.io · Prisma 6 + SQLite · Auth.js (Credentials) · next-intl · next-themes · Recharts · Framer Motion · OpenCV.js + Web Workers · Tesseract.js fallback · `@react-pdf/renderer` · qrcode · web-push · Zod · Playwright (benchmarks and guide screenshots) · Vitest.

## Quick start

Requirements: Node.js 22+, npm 10+, and a Chromium-based browser for camera OCR during development (`localhost` is a secure origin).

```bash
git clone <repository-url> sukrify
cd sukrify
cp .env.example .env
# Set AUTH_SECRET (openssl rand -base64 32) and ANALYTICS_SALT (openssl rand -hex 32).
# Set AUTH_URL and NEXT_PUBLIC_APP_URL to your origin.
npm ci
npx prisma migrate deploy
npm run dev
```

Open `http://localhost:3000`. Camera OCR needs `localhost` or HTTPS. AI keys are optional; without them the app still reads meters entirely on-device.

Optional demo data for a private development database:

```bash
npm run db:seed
# demo@sukrify.com / SukrifyDemo!2026
```

Production uses PM2 and Nginx:

```bash
npm run build
npm run db:deploy
pm2 start ecosystem.config.cjs
```

Full runbook, backups, HTTPS, and updates: [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Prisma connection. Defaults to `file:./sokra.db` (the SQLite file name intentionally stays `sokra.db`). |
| `AUTH_SECRET` | Yes | Auth.js secret, at least 32 characters. |
| `AUTH_URL` | Yes | Public origin used by Auth.js, for example `https://sukrify.com`. |
| `NEXT_PUBLIC_APP_URL` | Yes | Public origin for canonical URLs, OG images, and legacy-host redirects. Inlined at build time. |
| `ANALYTICS_SALT` | Yes | Salt for hashing visitor IPs (16+ characters). |
| `ADMIN_EMAILS` | No | Comma-separated emails allowed to open `/admin/analytics` and `/admin/management`. Empty disables both dashboards. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | No | SMTP for all transactional email. Leave empty to disable every email feature (verification banner and email actions stay hidden). |
| `MAIL_FROM` | No | Sender for all email, e.g. `Sukrify <noreply@sukrify.com>`. Required when SMTP is configured. |
| `MAIL_REPLY_TO` | No | Support/Reply-To address. Defaults to `support@sukrify.com`. |
| `MAIL_BRAND_NAME` | No | Brand name used in email subjects and templates. Defaults to `Sukrify`. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | Google sign-in. Both empty hides every Google option. Redirect URI: `{AUTH_URL}/api/auth/callback/google`. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | No | Cloudflare Turnstile captcha on sign-up, repeated sign-in failures, forgot password, resend code, and change email. Both empty disables the widget and the check. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | No | Web Push. Set all three or none. |
| `GOOGLE_SITE_VERIFICATION` | No | Search Console verification content value. |
| `OPENROUTER_API_KEY` | No | Free OpenRouter vision models. |
| `OPENROUTER_BENCHMARK_API_KEY` | No | Separate key used only by the local benchmark. |
| `GEMINI_API_KEY` / `_1` / `_2` | No | Gemini free-tier keys with automatic failover. |
| `OPENCODE_GO_API_KEY` | No | Paid Go vision step (proof-verified models), only after a user tap. |
| `OCR_OPENCODE_DAILY_LIMIT` / `OCR_OPENCODE_PER_IMAGE_LIMIT` | No | Paid-step limits (default 20/day, 3/image). |
| `OCR_SAMPLES_DB_PATH` | No | Optional training-sample SQLite file (default `prisma/ocr-samples.db`). Persist and back it up separately from `sokra.db`. |
| `PORT` | No | Server port, default 3000. |

Invalid configuration fails fast with a message naming the variable. See [AI-READING.md](./docs/AI-READING.md) for provider details.

## Documentation

- [Architecture](./docs/ARCHITECTURE.md) — runtime topology, folder map, data model, storage, realtime, PWA, analytics, i18n, PDF.
- [AI-assisted reading](./docs/AI-READING.md) — on-device pipeline, free/paid AI chain, hedged providers, devices, dates, limits, multi-key failover, privacy, live shake benchmark.
- [Deployment](./docs/DEPLOYMENT.md) — Ubuntu, PM2, Nginx, HTTPS, backups, updates.
- [User guide](https://sukrify.com/guide) — 12 sections with screenshots in Arabic and English.
- [Site map](https://sukrify.com/sitemap) — HTML index of public pages.
- [Roadmap](./ROADMAP.md) — what is shipped, what is in progress, and what is planned next.

## Contributing

Issues and pull requests are welcome. Keep changes focused, run `npm run typecheck && npm test && npm run build` before opening a PR, and follow the [Code of Conduct](./CODE_OF_CONDUCT.md). Do not include real health data, provider keys, or personal information in issues or test fixtures.

## Security

Please report vulnerabilities privately. See [SECURITY.md](./SECURITY.md) for scope, timelines, and researcher rules. The hosted service also publishes [security.txt](https://sukrify.com/.well-known/security.txt). Enable GitHub private vulnerability reporting for the repository so reports can be filed privately.

## License

Licensed under the [Apache License 2.0](./LICENSE). Third-party attributions are listed in [NOTICE](./NOTICE). "Sukrify", "سُكريفاي", and the Sukrify logo are product names of DevXor Team.

## Credits

Built by [Omar Farghaly](https://farghaly.dev) and the [DevXor Team](https://www.devxor.team).

Fonts: IBM Plex Sans Arabic, Inter, and Poppins (SIL OFL). OCR: OpenCV.js and Tesseract.js (Apache 2.0). Country lookup: GeoLite2 via geoip-lite. Full list in [NOTICE](./NOTICE).

## Medical disclaimer

Sukrify is a tracking tool and is not a medical device, diagnosis, or a substitute for professional medical advice. Always use an approved glucose meter and follow your care team's plan. In an emergency, contact local emergency services.
