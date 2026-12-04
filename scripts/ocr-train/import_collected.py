"""Import an exported training zip and rebuild the collected cell dataset.

Usage (after activating scripts/ocr-train/.venv):
    python scripts/ocr-train/import_collected.py --zip path/to/ocr-samples.zip
    python scripts/ocr-train/import_collected.py --rebuild-only

The zip is produced by the admin dashboard ("Export training zip") and contains
images/<id>.jpg plus labels.json. Only the cropped meter screen is expected; no
user or patient data is present. Imported crops are staged under
training-data/meter/collected/ and converted into labelled value cells that
train.py adds to the real dataset using the same group split rules as
extract_real.py (groups never move once assigned).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from common import CLASS_TO_INDEX, STORE_HEIGHT, STORE_WIDTH
from extract_real import (
    DATASET_DIR,
    METER_DIR,
    SCORE_MIN,
    cell_boxes,
    coarse_search,
    crop_cell,
    group_key,
    load_gray,
    load_or_create_split,
    refine,
    value_text,
)

COLLECTED_DIR = METER_DIR / "collected"
IMAGES_DIR = COLLECTED_DIR / "images"
MANIFEST = COLLECTED_DIR / "labels.json"


def import_zip(zip_path: Path) -> int:
    COLLECTED_DIR.mkdir(parents=True, exist_ok=True)
    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    imported = 0
    with zipfile.ZipFile(zip_path) as archive:
        names = set(archive.namelist())
        if "labels.json" not in names:
            raise SystemExit("labels.json missing from the zip")
        payload = json.loads(archive.read("labels.json").decode("utf-8"))
        samples = payload.get("samples", [])
        known_hashes = set()
        if MANIFEST.exists():
            for entry in json.loads(MANIFEST.read_text(encoding="utf-8")).get("samples", []):
                known_hashes.add(entry.get("sha256", ""))
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {"version": 1, "samples": []}
        for sample in samples:
            member = sample.get("file")
            if not member or member not in names:
                continue
            data = archive.read(member)
            digest = hashlib.sha256(data).hexdigest()
            if digest in known_hashes:
                continue
            target = IMAGES_DIR / f"{digest[:16]}.jpg"
            target.write_bytes(data)
            manifest["samples"].append({
                "file": target.name,
                "value": sample.get("value"),
                "date": sample.get("date"),
                "time": sample.get("time"),
                "ampm": sample.get("ampm"),
                "source": sample.get("source"),
                "corrected": bool(sample.get("corrected")),
                "createdAt": sample.get("createdAt"),
                "sha256": digest,
            })
            known_hashes.add(digest)
            imported += 1
    MANIFEST.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"imported {imported} new samples ({len(manifest['samples'])} total) from {zip_path}")
    return imported


def build_dataset() -> None:
    if not MANIFEST.exists():
        print("no collected labels.json; nothing to build")
        return
    samples = json.loads(MANIFEST.read_text(encoding="utf-8")).get("samples", [])
    images: list[np.ndarray] = []
    meta: list[dict] = []
    skipped: list[dict] = []
    for sample in samples:
        value_token = sample.get("value")
        if not value_token:
            skipped.append({"file": sample.get("file"), "reason": "no_value"})
            continue
        path = IMAGES_DIR / sample["file"]
        if not path.exists():
            skipped.append({"file": sample.get("file"), "reason": "missing_image"})
            continue
        gray = load_gray(path)
        height = gray.shape[0]
        tokens = {
            "value": value_token,
            "date": sample.get("date"),
            "time": sample.get("time"),
            "ampm": sample.get("ampm"),
        }
        text_value = value_text(tokens["value"])
        found = coarse_search(gray, text_value, 0.05 * height, 0.7 * height)
        box = refine(gray, found, text=text_value) if found else None
        if not box or box["score"] < SCORE_MIN:
            skipped.append({"file": sample.get("file"), "reason": "value_not_found", "score": round(box["score"], 3) if box else None})
            continue
        expected = len([c for c in text_value if c.isdigit() or c in "HILO"])
        cells = cell_boxes(box)
        if len(cells) != expected:
            skipped.append({"file": sample.get("file"), "reason": "value_count", "expected": expected, "found": len(cells)})
            continue
        group = group_key(tokens)
        for char, bbox in cells:
            if char not in CLASS_TO_INDEX:
                continue
            images.append(crop_cell(gray, bbox))
            meta.append({
                "photo": f"collected/{sample['file']}",
                "field": "value",
                "char": char,
                "label": int(CLASS_TO_INDEX[char]),
                "font_style": "collected",
                "group": group,
                "source": sample.get("source"),
                "corrected": bool(sample.get("corrected")),
            })

    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    images_arr = np.stack(images) if images else np.zeros((0, STORE_HEIGHT, STORE_WIDTH), np.uint8)
    np.save(DATASET_DIR / "collected_images.npy", images_arr)
    with (DATASET_DIR / "collected_meta.jsonl").open("w", encoding="utf-8") as handle:
        for row in meta:
            handle.write(json.dumps(row) + "\n")
    (COLLECTED_DIR / "skipped-extraction.json").write_text(json.dumps(skipped, indent=2), encoding="utf-8")
    split = load_or_create_split([row["group"] for row in meta])
    (COLLECTED_DIR / "summary.json").write_text(
        json.dumps(
            {
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "samples": len(samples),
                "cells": len(meta),
                "skipped": len(skipped),
                "groups": len({row["group"] for row in meta}),
                "split_entries": len(split.get("groups", {})),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"collected dataset: {len(meta)} value cells from {len(samples)} samples, skipped {len(skipped)}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--zip", type=Path, default=None)
    parser.add_argument("--rebuild-only", action="store_true")
    args = parser.parse_args()
    if args.zip is not None:
        import_zip(args.zip)
    if not args.rebuild_only and args.zip is None:
        parser.error("pass --zip or --rebuild-only")
    build_dataset()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
