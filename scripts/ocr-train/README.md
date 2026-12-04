# Sukrify digit model training

Small seven-segment digit classifier trained from scratch (no pretrained weights)
for glucose-meter screens. Everything here is Apache 2.0 compatible and local;
photos never leave this machine.

The task definition lives in `OCR-MODEL-SPEC.md`.

## What is here

| File | Purpose |
| --- | --- |
| `label_photos.py` | Reads each photo with the OpenCode Go model `glm-5.3-flash`, renames it to `value_MM-DD_hh-mmAM.ext`, writes `rename-map.json`, resumable progress and the contact sheet. |
| `undo_rename.py` | Restores all original photo names from `rename-map.json` (safe to run twice). |
| `synthetic.py` | Seeded, deterministic seven-segment cell generator (filled + hollow, wide style and degradation range). |
| `extract_real.py` | Parses renamed photos, drops near-duplicates, extracts labelled cells (template-guided, works for hollow digits), saves the fixed group split. |
| `model.py` | Tiny CNN (about 60k parameters, well under 1 MB). |
| `train.py` | Trains one run on CPU (synthetic only, or synthetic + oversampled real), early stopping, 25-minute cap, exports ONNX. |
| `evaluate.py` | Scores both models on the held-out real split, writes metrics and failure galleries. |
| `common.py` | Class order, input size and normalization shared by all scripts. |

All outputs go to `scripts/ocr-train/output/` (git-ignored); generated data and
the `training-data/` tree are git-ignored entirely.

## Setup (Windows, PowerShell or Git Bash)

Requires Python 3.14+.

```bash
python -m venv scripts/ocr-train/.venv
scripts/ocr-train/.venv/Scripts/python.exe -m pip install -r scripts/ocr-train/requirements.txt
```

The labeler reads `OPENCODE_GO_API_KEY` (and optional `OPENCODE_GO_API_KEY_1`,
`_2`, ... fallbacks) from the repository `.env`.

## Usage

```bash
# 1. Label + rename photos (resumes automatically; --limit for a trial run)
python scripts/ocr-train/label_photos.py

# restore original names if needed
python scripts/ocr-train/undo_rename.py

# 2. Generate 60k synthetic cells (deterministic, seed 2026)
python scripts/ocr-train/synthetic.py --count 60000 --seed 2026

# 3. Extract real cells + fixed 70/30 group split
python scripts/ocr-train/extract_real.py

# 4. Train the two comparison runs (each capped at 25 minutes of CPU time)
python scripts/ocr-train/train.py --mode synth
python scripts/ocr-train/train.py --mode synth+real

# 5. Evaluate on the held-out real photos
python scripts/ocr-train/evaluate.py
```

## Data and checkpoints

- Photos: `training-data/meter/photos/` (never committed).
- Label map: `training-data/meter/rename-map.json`.
- Contact sheet for eyeballing 50 random labels: `training-data/meter/contact-sheet.html`.
- Real cells and split: `training-data/meter/dataset/`.
- Synthetic cells: `training-data/meter/generated/` (regenerable, not committed).
- Model: `scripts/ocr-train/output/digits.onnx` plus `labels.json`
  (class order, input size, normalization). Per-run checkpoints are under
  `scripts/ocr-train/output/synth-only/` and `output/synth-plus-real/`.

## Ranking and evaluation rules

- Validation cells come only from held-out groups of the training split; the
  test split (about 30% of groups, grouped by reading/session) is never used for
  training, tuning or generator choices.
- Real cells are oversampled in the `synth+real` run and receive the same
  augmentations as synthetic cells.
