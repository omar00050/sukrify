# AI-assisted reading

Sukrify reads glucose meters on the device first. AI is a fallback for uncertain photos only: the free step runs automatically when the user is online, and the paid step runs only after the user explicitly taps "Try AI". No image is stored, and every AI value is validated before it reaches the form.

## End-to-end flow

```mermaid
sequenceDiagram
  participant U as User
  participant C as Batch UI
  participant W as On-device OCR
  participant A as /api/ocr (free)
  participant OR as OpenRouter
  participant G as Gemini
  participant P as Paid step

  U->>C: Capture or choose a photo
  C->>W: Detect, warp, decode
  alt Confident value
    W-->>C: Value, date, time
  else Uncertain and online
    C->>A: 800px JPEG + device hint
    A->>OR: Free vision models (15s each)
    A->>G: Free Gemini keys (15s each, failover)
    A-->>C: First valid reading + provider trace
  end
  C-->>U: Draft row, "AI assisted" / "Check value" / "Check date"
  U->>P: Tap "Try AI" after the retake hint
  P-->>C: Paid decision-model reading (8s, limited)
```

## On-device pipeline

1. The camera or upload flow locates the LCD with OpenCV.js in a worker (contours, perspective warp), and tracks it between frames with optical flow.
2. The seven-segment decoder runs in a second worker: integral-image thresholding, denoising, digit box projection, skew-aware segment sampling, and per-digit confidence.
3. A hybrid extractor adds Tesseract (`ssd` + `eng` only) as a fallback and reconciles both results. HI/LO, date/time/AM-PM, and value sanity checks apply before a reading is accepted.
4. Results below the confidence threshold, missing values, dates, or times trigger the AI fallback (when online). The live reader also applies frame-quality gating, multi-frame fusion, and per-digit voting before anything is saved.

## Free AI step

- Endpoint: `POST /api/ocr` with `mode: "free"`, authenticated, per-user and per-IP rate limited.
- Image: only the LCD crop (with an 8% margin) is sent, downscaled client-side to at most 800px JPEG at quality 0.82. The original frame is used only when cropping was not possible. Full-resolution photos never leave the device. Camera crops are always warped from the same video frame the quad was detected on; the still photo (`takePhoto`) is used only for the full-frame server fallback because its field of view can differ from the preview on Android and would produce a crop of the wrong area.
- The server logs one line per request with the image shape (MIME, bytes, JPEG dimensions) and the request field names, and logs the full provider error body (4xx) or the raw answer (truncated) when parsing fails. Image bytes and API keys are never logged.
- Chain order: `src/lib/ocr/ai/model-ranking.json` defines the preferred provider order. OpenRouter free vision models and Gemini are grouped by provider.
- **Hedging:** the first available provider starts immediately. If no valid reading arrives within **3.5s**, the next provider starts in parallel. The first validated answer wins and the other request is cancelled. The total budget is **15s**.
- When OpenRouter is skipped (no key, blocked policy, daily limit, cooldown), Gemini starts immediately with no OpenRouter request at all. A detected daily limit is persisted in `ProviderKeyState` until the reset time from `X-RateLimit-Reset` (next UTC midnight), so the skip survives restarts and is re-checked in the admin health page. Gemini tries `GEMINI_API_KEY`, `_1`, and `_2` in order.
- User-facing provider notices were removed: limits and outages appear only in the admin trace and the admin health check.
- **Admin trace:** the OCR response includes a per-attempt trace (provider, model, key index, attempted/skipped/cancelled, HTTP status, reason, latency) only for admins. Regular users see only generic messages and never provider/model names.

### Live confidence

The live loop processes frames on a 40 ms tick (tracking every frame) and decodes as fast as the device allows, from up to ~10 decodes/s down to 1/s. The decode interval adapts to the measured decode latency (`nextDecodeInterval`, floor 96 ms, ceiling 1.2 s) and the camera drops 4K→1080p→720p when decode stays slow. Top-row date/time decodes are throttled to at most one per 300 ms. The server decoder assist sends at most 3 frames/s, cancels the previous request, and stops as soon as the value locks.

The live camera now votes per digit, weighted by frame sharpness and decoder confidence, after skipping blurry/moving/glare frames. The main value is locked first; date and time are then read from an upscaled top-row crop. Each field keeps its own confidence and is left empty until it is stable. The hedged AI step returns the first validated reading, and the date sanity check below still applies.

### Date sanity check

AI readings are also checked against the batch context (`src/lib/ocr/ai-date-check.ts`):

- A date in the future is flagged.
- A date more than 90 days older than the newest other date in the batch is flagged.
- The original value is kept and shown, but the row is marked **Check date** so the user reviews it.

Date-only AI answers are applied with the row's time when a time is available.

## Auto-capture decision (shared thresholds)

`src/lib/ocr/live/auto-capture.ts` is the single source of truth for when the camera shoots. All of the following must hold:

- **Plausible LCD quad:** normalized area ≥ 2 %, width ≥ 15 % of the frame, width/height aspect between 0.5 and 3.5.
- **Stable position:** every corner stayed within 0.015 (normalized) for at least **300 ms**.
- **Frame quality:** glare ≤ 0.10, coverage ≥ 0.05, sharpness ≥ max(12, 0.8 × the adaptive gate threshold).
- **Agreement:** at least **2 live decodes within the last 2 s** that agree on a **valid value** (20–600 mg/dL or HI/LO) with per-decode confidence ≥ 45. Raw digit boxes never count.
- **No duplicate:** the previous capture's value must be different, or the meter must leave the frame for ≥ 500 ms before it can shoot the same value again.
- **Cooldown:** at least 1.5 s between captures.

If stricter rules cost latency, the trade-off is reported here: in headless Chromium with mobile emulation and the synthetic meter feed (640×480 at 10 fps), detection → captured image is ≈4.6 s at 4× CPU throttling and ≈2.2–3.5 s unthrottled, with the live decode cadence at 0.77–1.2 decodes/s being the limiter (two agreeing decodes are required). A real phone runs the loop at camera frame rate with the same 96 ms decode floor, so capture lands closer to the 0.5–0.8 s target; that device number still needs measuring on hardware. The safety rules never missed the synthetic meter feed and never fired on the non-meter feed in the e2e suite.

The burst keeps sampling up to 5 frames inside 400 ms and may replace the first crop once with a clearly sharper frame (≥ 1.15× sharpness). Replacements are versioned per row so a stale crop can never overwrite a newer one.

## Auto-detect and the live loop

- The live camera and the photo crop dialog share an explicit **Auto-detect: On/Off** toggle (persisted in localStorage). Off means no detection work at all and the last frame stays put. Dragging a handle while On pauses detection temporarily ("Paused (manual adjust)") with a Resume action; it never silently switches off.
- Frames are sent to the OpenCV worker as transferred ImageBitmaps created from the video element (no main-thread getImageData), one frame in flight at a time with dropped frames instead of queues. The loop uses requestVideoFrameCallback when available and falls back to a timer.
- Detection runs on a 480 px-wide copy; optical-flow corner tracking runs between frames, ROI-restricted re-detection when tracking is lost, and a full detection every 8th frame to correct drift. The warp sent to the decoder uses a 720 px copy.
- The overlay interpolates corners at display refresh rate, so the frame looks smooth even though detection and tracking run slower.
- Measured on Chromium (desktop and 4x CPU-throttled mobile emulation, synthetic camera frames): live throughput went from ~20-24 updates/s to ~50-56 updates/s, with the same corner accuracy (mean error ~23-24 px on a 1280 px frame). The bundled OpenCV.js build is SINGLE_FILE with PTHREADS disabled and no SIMD flags; no faster compatible prebuilt build is available offline, so the binary was not switched.

## Digit classifier (extra voter)

A tiny seven-segment classifier (`public/models/digits-v1.0.0.onnx`, 243 KB, 48x32 grayscale) runs as an extra voter next to the rule decoder. It never reads alone:
- Versions are semantic and listed in `public/models/models.json` (`active` plus per-version date, training counts, held-out accuracy and file names). The app loads the active version; rolling back is a one-line change to `active`, with the old model file kept.
- The service worker caches model files under a `sukrify-model-<version>` cache and drops caches for other versions on activate, so switching versions never serves stale weights.

- It receives exactly the digit cells the rule decoder extracted for the value field (no labels are used to find cells).
- If the rule decoder and the classifier agree on every digit with at least **0.97** softmax confidence each, the value is accepted with high confidence and the AI value fallback is skipped (date/time still drive the AI decision).
- Any disagreement, or a classifier confidence below the threshold, leaves today's behavior unchanged; the rule decoder's characters are never overridden.
- Live camera voting uses the same rule: an agreeing frame gets a 1.5x vote weight, a disagreeing frame 0.75x; the voted digits still come from the rule decoder. The classifier runs only on fused frames so ONNX inference stays off the per-frame path.
- Date, time, and AM/PM are not classified. The model is only used for the value.
- Browser: onnxruntime-web (wasm) is loaded lazily when the camera/upload screen opens; the runtime and model are cached by the service worker. Server: onnxruntime-node inside `/api/ocr/decode`. If either runtime fails to load, everything works exactly as before.
- Admin trace: an AI read starts with a `digit-model` entry (agree = succeeded, disagree = failed, skipped) and the draft row shows a `dm:` badge for admins.

Measured acceptance: raising the threshold to 0.97 removed the one wrong agreement found at 0.96 (newPH 78 vs 87); at 0.97 no wrong reading was accepted on `tests/fixtures/meter/real`, `newPH`, or the named fixtures.

## Training samples (opt-in)

- On save, the cropped, 8%-margin LCD image (JPEG, around 30-50 KB, never the full photo) can be stored together with the saved value/date/time/AM-PM, the reader that suggested it (rule, classifier, server, AI), and whether the user corrected it.
- Samples live in their **own SQLite file**, not in `sokra.db`: `prisma/ocr-samples.db` by default, or `OCR_SAMPLES_DB_PATH`. It uses good.db's `SQLiteDriver` with a dedicated `ocr_samples` table (flat keys, one row per sample, images as base64 strings) plus a small `index` row so counting, caps, and deletions never read images. **Persist this file across deploys and back it up separately from `sokra.db`.** If the file is missing or unreadable, only sample saving is skipped (a warning is logged); readings are never blocked.
- Per-user daily drops are rate limited; the total is capped at 5000 and the oldest uncorrected samples are removed first.
- Admins (ADMIN_EMAILS) store samples automatically; everyone else must enable "Help improve meter reading" in Account settings (off by default, AR/EN).
- No user id, patient id, IP, or other personal data is stored with a sample. Per-user daily drops are rate limited; the total is capped at 5000 and the oldest uncorrected samples are removed first.
- Admins can see counts, delete everything, and export a zip (images plus labels.json) from the analytics page. `scripts/ocr-train/import_collected.py` imports that zip into `training-data/meter/collected/` and adds the cells to training with the same group split rules.

## Provider ordering, timeouts, and cooldowns

- Per-model timeout: **15 seconds** for the paid path and **10 seconds per free source** (inside a 15 s total chain budget) so one congested free model cannot consume the whole chain; the hedged Gemini start at 3.5 s is unchanged.
- Gemini supports up to three keys: `GEMINI_API_KEY`, `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`. Keys are tried in order for each model. A rate-limited key is cooled down and the next key is used immediately; an invalid key is skipped for the rest of the process lifetime.
- OpenRouter can be blocked account-wide for privacy/data-policy reasons or a reached free daily limit; the provider is skipped until reset.
- **Only rate limits (429/quota), auth failures (401/403 or an invalid-API-key message) may put a key or model into cooldown.** A 400 caused by our own request never cools anything down (and clears previously recorded 400-driven `http_error` cooldowns). Parse failures (`no_value`, `invalid_answer`) only skip that model for the current run.
- An invalid OpenRouter key is recorded as `auth` in `ProviderKeyState`, OpenRouter requests are skipped immediately (other keys/providers unaffected), and the admin health check labels it **Invalid key** with the provider's message.
- Gemini region rejections (HTTP 400 “User location is not supported”) are detected separately: Gemini is skipped for an hour with the message “unavailable from this server's network (region/IPv6)”, no key cooldown is applied, and 400-driven cooldowns are cleared. Gemini requests use a dedicated IPv4-only undici agent.
- Cooldowns and limits are persisted in `ProviderKeyState` (provider, model, key index, limitedAt, resetAt, reason, lastUsedAt, successCount, failureCount). **The key value itself is never stored.**
- Reset time comes from `X-RateLimit-Reset`/`Retry-After` when present, then Gemini's `retryDelay` in the error body, then provider conventions: Gemini daily limits reset at Pacific midnight, OpenRouter daily limits at 00:00 UTC, and plain rate limits default to 60 seconds. Other failures use a 10-minute cooldown.
- Auth failures are recorded against the key index for admin analytics and skipped in memory until the process restarts with a different key value.

## Paid AI step

- Only runs after the user taps **Try AI**, following a one-time gentle "retake the photo" suggestion.
- The Go step tries the best model that passed the strict OpenCode Go vision proof first (`glm-5.3-flash`), with `gemini-4-argon` hedged as the backup. Both receive the same JSON prompt as the free models and an **8s** timeout; the first valid answer wins and the other request is aborted.
- The strict proof generated three fresh random synthetic seven-segment displays per Go model and kept a model only when all three images matched every field. Models that failed the proof are never wired.
- Limits are enforced per user and per image from `AiUsage`: `OCR_OPENCODE_PER_IMAGE_LIMIT` (default 3) and `OCR_OPENCODE_DAILY_LIMIT` (default 20), where "day" is the patient's timezone date. Reservations are transactional and counted even when the model fails to answer.
- `AiUsage` also records free-model attempts, on-device outcomes, latency, success, provider, model, key index, and failure reason. It never stores image content; only a hash is kept to enforce per-image limits.

## Prompt and validation

- The prompt asks for strict JSON: `value` (or `HI`/`LO`), optional `date` and `time`, optional `unit`, and a confidence from 0 to 1.
- Responses are parsed with Zod (`validate.ts`). Parsing tolerates real model output: values with units (`"174 mg/dL"`, `"9.6 mmol/L"`), comma decimals (`"9,6"`), spaced digits (`"1 7 4"`), `HIGH`/`LOW`, and answers nested under `reading`/`result`/`answer`/`data`. Out-of-range values, impossible dates/times, and free prose are still rejected. The server logs the raw answer when parsing fails so model quirks are visible.
- The server serializes the accepted reading for the client, which re-applies the date/time interpretation and the date sanity check against the local batch.

## Privacy

- On-device reading is always first and works offline.
- Free AI runs automatically only when the on-device read is uncertain and the user is online.
- Paid AI requires an explicit tap.
- Only downscaled images are sent, only to configured providers, and only for the duration of the request. Images are not written to disk or the database.
- Usage metadata is retained for limits and admin analytics; it contains no image and no key material.
- Provider keys live only in environment variables on the server.

## Environment

```dotenv
# Optional, independent. Empty keys skip that provider.
OPENROUTER_API_KEY=""
OPENROUTER_BENCHMARK_API_KEY=""   # used only by the local benchmark
GEMINI_API_KEY=""
GEMINI_API_KEY_1=""
GEMINI_API_KEY_2=""
OPENCODE_GO_API_KEY=""
OCR_OPENCODE_DAILY_LIMIT=20
OCR_OPENCODE_PER_IMAGE_LIMIT=3
```

`src/lib/env.ts` validates these at startup and at build. The app runs with no AI keys at all.

## Benchmarks

```bash
npm run ocr:accuracy          # deterministic seven-segment fixtures
npm run ocr:ai-benchmark      # real photos through the provider chain
npm run ocr:ai-benchmark -- --models-only
npm run ocr:ai-benchmark -- --chain-only
npm run ocr:ai-benchmark -- --write-ranking
npm run ocr:live-shake        # offline shake/blur/glare regression with before/after metrics
```

The benchmark runs the same provider modules as the app in a Node bundle, uses `OPENROUTER_BENCHMARK_API_KEY` when set, tries all configured Gemini keys, and can write a new model ranking.

Last recorded runs on 2026-12-04 (chain through the same crop + 800 px JPEG path as the app; OpenRouter free tier was at its 50 requests/day cap by then, so Gemini carried these runs):

- `tests/fixtures/meter/real` (10 photos): free chain value **10/10**, date 7/7, time 7/7, AM/PM 7/7, full reading **10/10**. Gemini: 10/11 calls, average 2.5 s; OpenRouter: 1 call rejected by the daily cap (332 ms).
- `newPH` (6 photos): value **6/6**, date/time 6/6, full **6/6**. Gemini: 6/6 calls, average 1.3 s; OpenRouter: daily cap again.
- Earlier the same day, per-model OpenRouter probes (before the daily cap) showed plain timeouts — 15 s free-queue congestion — and no parse failures; the tolerant parser and cooldown fixes are covered by unit tests.
- The on-device decoder alone reached 5/5 synthetic fixtures and 10/10 values on the real set during development; the AI step exists for the harder glare/angle photos.
