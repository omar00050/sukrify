# Sukrify Digit Model: Training Spec

This file is the task for the training session. Read all of it before starting.

## Goal

Build our own small model that reads seven-segment digits from glucose meter screens.
The model is trained **from scratch** (no pretrained weights, no third-party models),
so it is fully ours under Apache 2.0.

At the end, the only thing to deliver is a report. Do not integrate the model into the app.

## Rules

- Another session is editing the app at the same time. **Do not modify any existing file in the repo**
  (no package.json, no .gitignore, no app code). Only create new files inside `scripts/ocr-train/`
  and `training-data/`.
- **Do not run any git command that changes state** (no add, commit, stash, checkout, reset).
- Put a `.gitignore` inside `scripts/ocr-train/` (for `.venv`, generated data, outputs) and one inside
  `training-data/` that ignores everything.
- Never upload or commit the photos. They are friends' health readings and stay on this machine only.
- Windows: files use CRLF line endings; verify every edit actually applied.

## Setup

- Only Python is installed. Create a venv at `scripts/ocr-train/.venv` and install what is needed
  from a pinned `scripts/ocr-train/requirements.txt`.
- Document setup and usage in `scripts/ocr-train/README.md` (Windows-friendly).
- The rerun command is a Python script (e.g. `python scripts/ocr-train/train.py`), not an npm script.

## Step 1: Label and rename the photos

- Photos: `training-data/meter/photos/` (about 668 photos, any subfolders, many different meters
  and screen styles, filled and hollow-outline digits).
- Read each photo with OpenCode Go model **glm-5.3-flash only**.
  - Use the Go API keys from `.env` in order: `OPENCODE_GO_API_KEY` first, then numbered keys
    (`OPENCODE_GO_API_KEY_1`, `_2`, ...) only when the current key returns a rate/usage limit.
  - Use the same endpoint, request format and headers as the app's Go client
    (`src/lib/ocr/ai/opencode.ts`): our own user agent and a stable `x-opencode-session` header.
  - Send the image downscaled (max around 1280px, JPEG) to keep requests small.
- Ask for JSON: value (number, or HI/LO), date (MM-DD), time (hh:mm), AM/PM, and whether each field
  is readable.
- Rename each photo to its reading: `value_MM-DD_hh-mmAM.ext`
  - examples: `295_11-30_09-57PM.jpg`, `HI_11-30_09-57PM.jpg`
  - unreadable fields become `x`: `120_x_x.jpg`
  - duplicates get `-2`, `-3`; keep the original extension.
- If the value cannot be read at all, prefix the file with `UNREAD_` and keep the original name.
- Before renaming, save `training-data/meter/rename-map.json`
  (original name -> new name + full model answer). Provide an undo script that restores all names.
- Save progress after each photo, so it resumes where it stopped if all keys hit their limit.
- Create `training-data/meter/contact-sheet.html`: 50 random renamed photos, each with its new name,
  so I can check the labels by eye.

## Step 2: Synthetic data

- Generator in `scripts/ocr-train/`, seeded and deterministic.
- Classes: digits 0-9, `-`, blank, H, I, L, O, and AM/PM indicators.
- Render both **filled** and **hollow-outline** segments (different outline thicknesses).
- Many styles: thin/thick, slanted/upright, narrow/wide, different gaps; large value digits and small
  date/time digits.
- Variations: LCD background tint and gradient, faint "ghost" unlit segments, scale, small rotation and
  perspective, crop offset and padding (including neighbor digit edges), motion and defocus blur,
  Gaussian and JPEG noise, exposure, glare and reflections, uneven lighting, slight color shifts.
- Around 50k-100k digit cells. Generated data is not committed.

## Step 3: Real data

- Exclude near-duplicates (perceptual hash + same label). Do not delete files; just exclude them and
  list them.
- Extract digit cells from the renamed photos using their labels. Cell extraction must work on
  hollow-outline fonts too (e.g. morphological closing / hole filling before finding cells).
- Skip photos where the number of extracted cells does not match the label, and list them.
- Skip `UNREAD_` photos and fields marked `x`.
- Split by group (same reading or same session together): about **70% train, 30% held-out test**.
  Save the split so it stays fixed; new photos are added to groups without moving old ones.
- The held-out test set is **never** used for training, tuning, or choosing generator settings.
- Oversample real cells so they are not drowned by synthetic data; apply the same augmentations.

## Step 4: Model

- Tiny CNN classifier, trained from scratch, target **under 1MB**.
- Input: one digit cell, e.g. 32x48 grayscale. Output: class + confidence.
- PyTorch on CPU. Early stopping, maximum 30 minutes.
- Choose the best checkpoint with a validation split taken from the **training groups only**.
- Export to ONNX: `scripts/ocr-train/output/digits.onnx`, plus a small `labels.json` with the class order
  and the input size/normalization.
- Compare: synthetic only vs synthetic + real.

## Report (the only deliverable)

- Photos: total, renamed, UNREAD, duplicates excluded, skipped in cell extraction.
- Go requests used, total and per key.
- Accuracy on the held-out real photos:
  - per digit
  - full value, date, time, AM/PM
  - filled vs hollow-outline fonts
  - synthetic only vs synthetic + real
- Model size and inference time per digit and per image (CPU).
- A few failure examples (crop + predicted vs expected).
- Paths to: rename-map.json, the undo script, the contact sheet, the ONNX model, the rerun command.

