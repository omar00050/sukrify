# Sukrify Roadmap · خريطة الطريق

Sukrify is a privacy-first, Arabic-first blood glucose tracker. This roadmap reflects what is actually in the repository (verified against the code on 2026-12-04), not just intentions; items marked "partial" exist in the code but miss part of the described scope.

**Status legend:** ✅ Done (منجز) · 🚧 In progress / partial (قيد التنفيذ) · 📋 Planned (مخطط) · ⏸️ On hold (مؤجل)

## 1. Done · منجز

- ✅ **Core tracking** — Manual entry (value or HI/LO, date/time, context, insulin doses, notes), multiple patients per account, local mode without an account and account mode with sync plus a local-to-account migration path, duplicate detection (exact in the same minute and possible within ±5 minutes), and insulin types with archiving that keeps historical doses. Notes: local mode never sends readings anywhere.

- ✅ **Meter reading** — Live camera reading plus photo/gallery uploads and batch entry; an explicit Auto-detect On/Off toggle (persisted); on-device seven-segment decoding; server decoder fallback (`/api/ocr/decode`); and the AI fallback chain OpenRouter → Gemini → OpenCode Go `glm-5.3-flash` with 3.5s hedged requests, per-user/per-image limits, and an admin-only trace. Notes: only downscaled LCD crops are sent to providers, and images are never stored.

- ✅ **Own digit model v1.0.0** — Trained from scratch (ONNX, 48×32 grayscale, ~243 KB), running in the browser and on the server, and used only as an extra voter: a value is accepted at ≥0.97 digit agreement and the rule decoder is never overridden. Versioned in `public/models/models.json`; the training gate in `scripts/ocr-train/train.py` activates a version only when it adds no confidently-wrong agreements (`--force-activate` overrides). Notes: date, time, and AM/PM are not classified.

- ✅ **Opt-in training samples** — On-save LCD crops are stored only when enabled (admins automatically; everyone else opts in), in a separate SQLite file through the good.db driver (`OCR_SAMPLES_DB_PATH`; never `sokra.db`), with rate limits, a 5000-sample cap, and admin counts/export/delete. Notes: no user IDs, patient IDs, IPs, or full photos; back this file up separately from `sokra.db`.

- ✅ **Sharing and care teams** — Public doctor-facing `/profile/[id]` with realtime updates, QR share links, Arabic/English PDF export, contributor codes at `/contribute/<code>` with owner approval, and an activity log. Notes: profiles are private by default.

- ✅ **Charts, PWA, and push** — Charts with ADA/consensus ranges and time in range; installable PWA with an offline shell and an update prompt; Web Push notifications. Notes: iOS push needs the installed PWA (16.4+).

- ✅ **Analytics and admin tools** — First-party visitor analytics with UTM parameters (salted IP hash, no cookies, no third-party scripts); admin analytics with an AI health check (now including an SMTP connection check); admin-only OCR diagnostics; and a counts-only admin management page (`/admin/management`) with account totals, anonymous local-profile statistics, searchable/sortable accounts, per-profile counts, suspend/unsuspend with a required reason, manual verification, resend verification, password reset links, account deletion confirmed by the target email plus a code sent to the acting admin, and an audit log.

- ✅ **Emails, verification, and account safeguards** — Server-only SMTP EmailService with AR/EN table-based templates (plain-text alternative, dark-mode friendly) for verification codes, welcome, password reset/changed, email change, deletion codes, suspension notices, and tests. Six-digit email verification (hashed, 10-minute expiry, 5 attempts, 60-second resend), a visible unverified banner, password reset links (single use, 1 hour, always the same response for unknown emails), change email with code to the new address and a notice to the old one, data download (JSON + BOM CSV), and deletion by emailed code (or current password when SMTP is off). Session revocation by a `sessionVersion` check plus a per-device session registry covers resets, suspension, Google takeover, change email, and "sign out of all devices". Every email feature stays hidden when SMTP is not configured.

- ✅ **Google sign-in and Turnstile (prepared, env-gated)** — Google appears only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set: standard redirect flow, return to the starting page, in-app-browser detection with an "open in browser" prompt, link/unlink in settings, and ownership rules (verified → link, unverified → takeover with password invalidation and session revocation, none → new verified account). Cloudflare Turnstile covers sign-up, sign-in after repeated failures, forgot password, resend code, and change email, and disappears completely without both keys.

- ✅ **Contact and social identity** — Support (`support@sukrify.com`) and general contact (`contact@sukrify.com`) addresses are centralized in `src/config/site.ts`, used in the footer, About page, legal pages, suspended-account messaging, and email footers, and the Facebook page is linked in the footer, email templates, and the Organization JSON-LD `sameAs`.

- ✅ **Bilingual UI, theme, brand, and docs** — Complete Arabic/English interface with RTL, dark mode, the Sukrify rebrand, a user guide, an HTML sitemap, Code of Conduct, SECURITY.md, and Apache 2.0.

- ✅ **Mobile fixes** — Android multi-photo uploads, service-worker navigation handling (RSC payloads are never cached; offline fallback), and versioned worker assets behind the service-worker update handshake. Notes: the service worker carries a per-build version and prompts on update (`SKIP_WAITING`); OCR worker files are pinned by the versioned service-worker caches.

## 2. In progress · قيد التنفيذ

- ✅ **SEO: locale-prefixed URLs, hreflang, canonical, sitemap alternates** — Shipped. Pages are served at `/ar/...` and `/en/...` (next-intl `localePrefix: "always"`), legacy paths and `?lang=` URLs 301 to the prefixed URL while preserving the path and query, `/` 307s from the saved `NEXT_LOCALE` cookie/Accept-Language (default Arabic), canonical and hreflang tags point at the localized URLs, and `sitemap.xml` lists both languages with alternates. Notes: keep redirects, the locale cookie, and existing links working.

- ✅ **Estimated HbA1c (GMI) safety rules** — GMI is shown as “Estimated HbA1c (GMI)” / “تقدير السكر التراكمي (GMI)” with a visible note that it is a meter-reading estimate, not a lab result, diagnosis, or a replacement for an HbA1c lab test. It appears only with at least 14 non-HI/LO readings covering at least 14 days (otherwise “Not enough readings to estimate”), HI/LO readings are excluded from the estimate and counted in the note, and the profile stats card and PDF export share the same calculation, minimum rule, and disclaimer (the PDF shows it next to the value, not only in the footer). Notes: when a lab HbA1c feature lands it must be stored and displayed separately from this estimate.
- ✅ **Account-mode offline outbox** — Signed-in changes (readings, doses, insulin types) are written to an IndexedDB outbox with client-generated ids, badged as waiting to upload, and synced in order when the connection returns (app start, `online`, focus, periodic backoff, Background Sync, one tab at a time). Creates are idempotent server-side and duplicate detection runs on the server too, so retries and chunk resubmits never duplicate. Last-loaded patient data stays readable offline with an "offline · last updated" note, batch drafts survive reloads, and sign-out warns about pending uploads. Notes: cached private data is never sent to other visitors; offline documents still follow the existing service-worker page policy.
- ✅ **Phone Back closes dialogs first; inputs stay above the keyboard** — Done. Dialogs, selects, and menus register a history entry and close on Back (LIFO, with dirty-state guards that re-arm), and VisualViewport CSS variables plus focus scrolling keep inputs visible. Notes: wired globally through the overlay-history module and `ViewportSync`, with unit tests.

- ✅ **Faster capture after auto-detection (burst + sharpest frame)** — Done. Auto-capture uses one shared rule set (plausible stable quad, sharp/glare-free frame, two agreeing valid live decodes, duplicate protection, 1.5 s cooldown) and the burst sends the first good crop immediately, replacing it once only when a clearly sharper frame arrives. Camera crops are warped from the same video frame the quad was detected on (photo FOV differs on Android), burst sharpness is measured inside the OpenCV worker, and closing the camera terminates its workers. Numbers on 4× CPU mobile emulation are recorded in `docs/AI-READING.md`.

- ✅ **AI chain audit (2026-12)** — Done. Tolerant answer parsing (units, comma decimals, `HIGH`/`LOW`, nested wrappers), 400 responses no longer cool keys/models down (and 400-driven cooldowns are cleared), invalid OpenRouter keys are marked as *Invalid key* in the admin health check and skipped, Gemini region rejections are surfaced as “unavailable from this server's network (region/IPv6)”, per-source free timeouts leave room for the next model, and server logs now show image shape, request fields, raw answers on parse failures and full 4xx bodies. Regression tests cover the request shape and cooldown rules.

## 3. Planned · مخطط

In this order:

1. 📋 **HbA1c (cumulative sugar)** — Manual entry (%, auto-converted to mmol/mol, date, lab) with a history chart. Optional lab-report upload (image or PDF): text PDFs are read without AI, AI runs only for images/scans, the file must be recognized as a real HbA1c report, and its value/date are checked against the manual entry with a "verified" badge. Notes: store separately (not in `sokra.db`, no public URL, EXIF stripped, deleted with the reading/account); visible to the owner and approved contributors, and on the public profile only if the owner opts in (off by default). Update the privacy policy and terms.

2. 📋 **Family alert on dangerous readings** — Notify approved contributors when a reading is below 70 or above 300 mg/dL, with configurable thresholds. Notes: opt-in; wording must make clear this is an alert, not medical monitoring.

3. 📋 **Elderly mode** — Very large text and buttons, plus one simple "add reading" screen. Notes: RTL first; verify contrast and touch targets.

4. 📋 **Measurement reminders** — Off by default; the user picks times and must enable notifications; reminders are sent from the server in the patient's timezone. Notes: explain that iPhone needs the installed PWA; depends on the existing Web Push setup.

5. 📋 **Emergency card** — Diabetes info, treatment/insulin, and an emergency contact; printable and saveable as a lock-screen image. Notes: local by default, shared only by choice; medical wording should be reviewed.

6. 📋 **Voice input for readings** — Web Speech API (free, ar-EG), shown only when supported (Chrome Android/desktop, Samsung Internet; partial on Safari; not Firefox/Edge), using on-device recognition when available. Never saves automatically — always asks "I heard 126, correct?". Egyptian number-word parser (e.g. "مية ستة وعشرين" = 126) with a test table reviewed with the maintainer. Notes: the privacy policy must say Chrome may process audio on Google servers; add an FAQ entry.

7. 📋 **CSV export/import** — Our own documented format (date, time, value, unit, meal context, insulin, note), Excel-friendly UTF-8 with BOM; import with column mapping for files from other apps, preview, duplicate detection, mg/dL and mmol/L; downloadable empty template for old paper notebooks. Notes: export/import stays on the device.

8. ✅ **Time in range** — Already shipped. Percentage of readings between 70 and 180 mg/dL per period, already shown in stats and charts with the ADA/consensus ranges. Notes: kept at this position to preserve the agreed order; nothing left to build.

9. 📋 **Share weekly summary button** — Opens WhatsApp or the share sheet with a ready message (`wa.me` / Web Share API). Notes: the site never sends messages itself and uses no paid API; the user reviews the message before sending.

10. 📋 **Low blood sugar guidance card** — Shown for readings below 70, based on official sources (CDC "Treatment of Low Blood Sugar", ADA). Notes: medical review required — the Arabic wording must be approved by a doctor before release; it must include "if unconscious, do not give food or drink by mouth, call an ambulance (123)" and "children may need less, ask your doctor"; always end with "follow your doctor's instructions".

11. 🚧 **Estimated HbA1c from meter readings** — Partial. A GMI estimate already exists (3.31 + 0.02392 × mean glucose) with a rough-data warning below 14 readings. Remaining: require enough data (e.g. ≥14 days and a minimum number of readings) before showing it, display it next to the lab value, and add a strict, clearly visible note that it is an estimate, not a diagnosis, and not a substitute for a lab test or the treating doctor. Notes: depends on the HbA1c entry (item 1).

## 4. On hold / later · مؤجل

- ⏸️ **Multiple meters per patient** — Wait until collected images are enough to show real differences between meters.
- ⏸️ **Automatic model retraining** — Only after several successful manual export → train → activate cycles.
- ⏸️ **Custom OpenCV.js build (SIMD, only needed modules)** — Only if real phones are still slow or the first camera load is too slow.
- ⏸️ **Local OCR model on the server (Ollama, LightOnOCR)** — Idea only, as an extra fallback.
- ⏸️ **SQLite → PostgreSQL** — When the data outgrows a single-writer SQLite file.

## 5. Principles · المبادئ

- Free, no ads, open source, Arabic first.
- Health data: privacy first; opt-in for anything shared or collected; nothing is sold.
- Medical features are information, not diagnosis; always "consult your doctor"; medical content is reviewed against official sources.
