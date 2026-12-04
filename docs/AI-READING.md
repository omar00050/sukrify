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
- Image: only the LCD crop (with an 8% margin) is sent, downscaled client-side to at most 800px JPEG at quality 0.82. The original frame is used only when cropping was not possible. Full-resolution photos never leave the device.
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
- Live camera voting uses the same rule: an agreeing frame gets a 1.5x vote weight, a disagreeing frame 0.75x; the voted digits still come from the rule decoder.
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

- Per-model timeout: **15 seconds** for free models; **8 seconds** for the paid OpenCode Go vision models (primary starts immediately, backup hedged after 3.5s).
- Gemini supports up to three keys: `GEMINI_API_KEY`, `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`. Keys are tried in order for each model. A rate-limited key is cooled down and the next key is used immediately; an invalid key is skipped for the rest of the process lifetime.
- OpenRouter can be blocked account-wide for privacy/data-policy reasons or a reached free daily limit; the UI/admin notice explains the cause and the provider is skipped until reset.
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
- Responses are parsed with Zod (`validate.ts`). Invalid JSON, out-of-range values, and impossible times are rejected and treated as failures for that model.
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

Last recorded run on the real fixture set (10 photos, 15s per free model):

- Free chain final: value **10/10**, date **7/7**, time **6/7**, full reading **9/10**.
- Per model: Nemotron **9/10**, Gemini Flash Lite **8/10**, Nemotron Nano **8/10**, OpenRouter router **4/10**; Gemma models were rate-limited during the sweep.
- The on-device decoder alone reached 5/5 synthetic fixtures and 10/10 values on the real set during development; the AI step exists for the harder glare/angle photos.
