# Sukrify digit model training

Small seven-segment digit classifier trained from scratch (no pretrained weights)
for glucose-meter screens. Everything here is Apache 2.0 compatible and local;
photos never leave this machine.

The task definition lives in `OCR-MODEL-SPEC.md`.

## What is here

| File | Purpose |
| --- | --- |
| `label_photos.py` | Reads each photo with the OpenCode Go model `glm-5.3-flash`, renames it to `value_MM-DD_hh-mmAM.ext`, writes `rename-map.json`, resumable progress and the contact sheet. Asks the model how many meters are visible; multi-meter photos are cropped per meter (one image per meter, named by its own reading) and the original is kept unchanged and excluded from training. |
| `undo_rename.py` | Restores all original photo names from `rename-map.json` (safe to run twice); deletes generated per-meter crops. |
| `synthetic.py` | Seeded, deterministic seven-segment cell generator (filled + hollow, wide style and degradation range). |
| `extract_real.py` | Parses renamed photos, drops near-duplicates, extracts labelled cells (template-guided, works for hollow digits), saves the fixed group split, and reports per-folder photo/cell counts. Tries all four rotations per photo, keeps value cells even when date/time cells are missing, and accepts a 0.45-0.5 template score only when the cell count matches, the cells are geometrically plausible and the active model agrees with most label digits. Writes `training-data/meter/extraction-review.html` with the used batch-2 cell crops. |
| `model.py` | Tiny CNN (about 60k parameters, well under 1 MB). |
| `train.py` | Trains one run on CPU (synthetic only, or synthetic + oversampled real), early stopping, 25-minute cap, exports ONNX. |
| `evaluate.py` | Scores both models on the held-out real split, writes metrics and failure galleries. |
| `compare_versions.py` | Head-to-head of two published models on the same current held-out test set: per digit, full value, confidently-wrong values, per photo folder, filled vs hollow fonts, model size and inference time. |
| `publish_saved.py` | Re-runs the activation gate for an already-trained ONNX model (no retraining) on the current held-out test set and publishes it to `public/models/` + `models.json` when it passes. |
| `common.py` | Class order, input size and normalization shared by all scripts. |
| `import_collected.py` | Imports the app's admin "Export training zip" into `training-data/meter/collected/` and rebuilds collected value cells for training (same group split rules). |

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

### Collected samples from the app

Admins can export anonymized saved crops from the Sukrify admin dashboard
("Export training zip"). Import and train with them like this:

```bash
# unzip + stage images, then extract labelled value cells into
# training-data/meter/dataset/collected_images.npy + collected_meta.jsonl
python scripts/ocr-train/import_collected.py --zip path/to/ocr-samples.zip

# rebuild the collected cells only (after more samples were added)
python scripts/ocr-train/import_collected.py --rebuild-only

# train.py picks up the collected cells automatically and keeps the same
# deterministic 70/30 group split (new groups never move existing ones)
python scripts/ocr-train/train.py --mode synth+real
```

Collected entries carry the saved value, date, time, AM/PM, which reader
suggested them (rule / classifier / server / AI) and whether the user corrected
them. Only value cells are extracted from collected crops for now; samples
without a value or where the labelled value cannot be found are listed in
`training-data/meter/collected/skipped-extraction.json`.

### Multi-meter photos

`label_photos.py` asks the model for the meter count and one reading per meter
with an approximate position and bounding box. Photos with two or more meters
are split into one cropped image per readable meter (saved next to the
original, in the same subfolder, named with that meter's reading); the original
stays on disk unchanged and is not a training sample. Photos whose meters
cannot be separated cleanly (model reports overlap, partial visibility or
unclear per-meter readings, or the boxes overlap) are excluded and listed under
`multiMeters` in `rename-map.json`. `extract_real.py` copies that list into the
dataset summary (`multi_meter`) and reports per-folder photo and cell counts
(`folders`).

### Manual label overrides

Fix wrong labels without renaming by hand: put the current photo file name in
`training-data/meter/label-overrides.json` with the corrected fields, then run
`label_photos.py`. Both `label_photos.py` (rename map) and `extract_real.py`
(extraction labels) always apply it. Keys may be a relative path or a bare
file name; a value, date and time pair, or ampm may be set, and fields you
leave out keep their current label:

```json
{
  "batch-2/142_x_x.jpg": {"value": "468", "date": null, "time": null, "ampm": null}
}
```

The next rename phase moves the file to the corrected name (old and new names
are matched through the previous rename map), and extraction uses the new
value. Files that were already renamed can be corrected the same way.

### Rotated photos

EXIF orientation is applied first. `label_photos.py --relabel-file list.json`
re-probes only the listed photos at 90/180/270 (use it for `UNREAD_` photos and
photos whose value was not found); a recovered value is written to the
progress records with the chosen rotation and gets a proper name. Photos that
already had a label are only verified against their label and never relabeled.
Extraction tries all four rotations per photo and keeps the rotation where the
value template is found with the best score and the cell count matches the
label; the chosen rotation is stored in `photo-status.json` and the summary
(`rotations_used`).

## Data and checkpoints

- Photos: `training-data/meter/photos/` (never committed).
- Label map: `training-data/meter/rename-map.json`.
- Contact sheet for eyeballing 50 random labels: `training-data/meter/contact-sheet.html`.
- Real cells and split: `training-data/meter/dataset/`.
- Synthetic cells: `training-data/meter/generated/` (regenerable, not committed).
- Model: `scripts/ocr-train/output/digits.onnx` plus `labels.json`
  (class order, input size, normalization). Per-run checkpoints are under
  `scripts/ocr-train/output/synth-only/` and `output/synth-plus-real/`.

## Model versions

`train.py --mode synth+real` trains two variants by default and keeps the
better one on the current held-out test set: (a) from scratch, (b) fine-tuned
from the active model's published ONNX weights with a lower learning rate
(`--variant scratch|finetune` limits it to one, `--init-from PATH` picks
explicit weights). The published files are only written after the activation
gate passes.

**Activation gate:** the new model only becomes active when it is at least as
good as the current active model on the **same current held-out test set**
(both models are re-evaluated because the test set grows with new photos). The
gate requires full-value accuracy not lower than the active model **and no more
confidently wrong full values** than the active model (a confidently wrong
value is one where every value digit is at or above the app's agreement
threshold, 0.97, yet the reading is wrong). A model that fails the gate stays in
`scripts/ocr-train/output/rejected-v<version>/` (model, labels, metrics,
comparison) and is **not** added to `public/models/` or `models.json`; the
script prints both scores. Use `--force-activate` to activate anyway.

`public/models/` keeps at most two versions: the active one and the previous
active one for rollback (older versions are pruned automatically, files and
manifest entries). Rolling back is just editing `"active"` in `models.json`.
Each manifest entry stores the training data counts, the held-out accuracy and
the head-to-head numbers (new vs previous) with the test-set size.

```bash
python scripts/ocr-train/train.py --mode synth+real                 # bumps patch of active
python scripts/ocr-train/train.py --mode synth+real --version 1.1.0 # explicit version
python scripts/ocr-train/train.py --mode synth+real --variant finetune
python scripts/ocr-train/train.py --mode synth+real --force-activate
```

Existing versions are never overwritten; the script refuses and exits.
Versions follow semver: major = contract change (classes/input/normalization),
minor = same-contract method/architecture improvement, patch = retraining with
more data.

## Ranking and evaluation rules

- Validation cells come only from held-out groups of the training split; the
  test split (about 30% of groups, grouped by reading/session) is never used for
  training, tuning or generator choices.
- Real cells are oversampled in the `synth+real` run and receive the same
  augmentations as synthetic cells.
