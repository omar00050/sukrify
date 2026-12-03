# Bundled OCR models

- `eng.traineddata.gz` — Tesseract `eng` fast model from
  https://github.com/tesseract-ocr/tessdata_fast (Apache-2.0).
- `ssd.traineddata.gz` — the integer seven-segment-display model from
  https://github.com/Shreeshrii/tessdata_ssd (`ssd_int.traineddata`, Apache-2.0).
  The high-precision float model is not used because Tesseract.js v7's SIMD
  WASM core aborts on float models with a missing `DotProductSSE` symbol.
  The integer model is smaller (1.4 MB), loads reliably on phones, and keeps
  the same seven-segment training.

Sukrify uses `ssd` for the large meter value and clock digits, and `eng` with a
digits-only whitelist as a fallback. All OCR runs in the browser; images are
never uploaded to the server.
