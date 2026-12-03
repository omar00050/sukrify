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
    A-->>C: Best reading + agreement
  end
  C-->>U: Draft row, "AI assisted" / "Check value" / "Check date"
  U->>P: Tap "Try AI" after the retake hint
  P-->>C: Paid decision-model reading (8s, limited)
```

## On-device pipeline

1. The camera or upload flow locates the LCD with OpenCV.js in a worker (contours, perspective warp), and tracks it between frames with optical flow.
2. The seven-segment decoder runs in a second worker: integral-image thresholding, denoising, digit box projection, skew-aware segment sampling, and per-digit confidence.
3. A hybrid extractor adds Tesseract (`ssd` + `eng` only) as a fallback and reconciles both results. HI/LO, date/time/AM-PM, and value sanity checks apply before a reading is accepted.
4. Results below the confidence threshold, missing values, or missing times trigger the AI fallback (when online). The on-device value is passed as a `device` hint so the server can evaluate agreement.

## Free AI step

- Endpoint: `POST /api/ocr` with `mode: "free"`, authenticated, per-user and per-IP rate limited.
- Image: downscaled client-side to at most 800px JPEG at quality 0.82. Full-resolution photos never leave the device.
- Chain order: `src/lib/ocr/ai/model-ranking.json` defines `sourceOrder`; live OpenRouter free vision models and the configured Gemini models are appended. Each model gets its own request, with a **15s timeout**.
- Stop conditions: the chain stops early when agreement becomes "high" or three candidates have been collected.

### Agreement and confidence

| Situation | Agreement | UI |
| --- | --- | --- |
| On-device + one AI agree, or two AIs agree | `high` | Value accepted, confidence raised to at least 0.9 |
| At least two readable candidates disagree | `check` | Best value shown, row highlighted, confidence capped at 0.5 |
| Only one readable candidate | `single` | Value shown for review |

If candidates disagree, one more free model is used as a tie-breaker. The winning value is the one with the most supporting votes after completeness ranking.

### Date sanity check

AI readings are also checked against the batch context (`src/lib/ocr/ai-date-check.ts`):

- A date in the future is flagged.
- A date more than 90 days older than the newest other date in the batch is flagged.
- The original value is kept and shown, but the row is marked **Check date** so the user reviews it.

Date-only AI answers are applied with the row's time when a time is available.

## Provider ordering, timeouts, and cooldowns

- Per-model timeout: **15 seconds** for free models; **8 seconds** for the paid OpenCode decision models.
- Gemini supports up to three keys: `GEMINI_API_KEY`, `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`. Keys are tried in order for each model. A rate-limited key is cooled down and the next key is used immediately; an invalid key is skipped for the rest of the process lifetime.
- OpenRouter can be blocked account-wide for privacy/data-policy reasons or a reached free daily limit; the UI/admin notice explains the cause and the provider is skipped until reset.
- Cooldowns and limits are persisted in `ProviderKeyState` (provider, model, key index, limitedAt, resetAt, reason, lastUsedAt, successCount, failureCount). **The key value itself is never stored.**
- Reset time comes from `X-RateLimit-Reset`/`Retry-After` when present, then Gemini's `retryDelay` in the error body, then provider conventions: Gemini daily limits reset at Pacific midnight, OpenRouter daily limits at 00:00 UTC, and plain rate limits default to 60 seconds. Other failures use a 10-minute cooldown.
- Auth failures are recorded against the key index for admin analytics and skipped in memory until the process restarts with a different key value.

## Paid AI step

- Only runs after the user taps **Try AI**, following a one-time gentle "retake the photo" suggestion.
- OpenCode Go decision models ask a per-digit choice question rather than free-form reading, with an **8s** timeout.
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
```

The benchmark runs the same provider modules as the app in a Node bundle, uses `OPENROUTER_BENCHMARK_API_KEY` when set, tries all configured Gemini keys, and can write a new model ranking.

Last recorded run on the real fixture set (10 photos, 15s per free model):

- Free chain final: value **10/10**, date **7/7**, time **6/7**, full reading **9/10**.
- Per model: Nemotron **9/10**, Gemini Flash Lite **8/10**, Nemotron Nano **8/10**, OpenRouter router **4/10**; Gemma models were rate-limited during the sweep.
- The on-device decoder alone reached 5/5 synthetic fixtures and 10/10 values on the real set during development; the AI step exists for the harder glare/angle photos.
