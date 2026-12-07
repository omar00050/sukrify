"""Detailed head-to-head of two published digit models on the same current held-out test set.

Usage:
  python compare_versions.py --baseline public/models/digits-v1.0.0.onnx \
                             --candidate public/models/digits-v1.0.1.onnx

Reports per digit, full value, confidently-wrong values (every value digit at or
above the app's agreement threshold), per photo folder (old photos vs each new
batch) and filled vs hollow fonts, plus model size and inference time.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path, PurePosixPath

import numpy as np

from evaluate import (
    OUTPUT_DIR,
    expected_strings,
    field_strings,
    load_test,
    make_session,
    photo_frames,
    predict,
    timed_inference,
)

AGREEMENT_THRESHOLD = 0.97
FIELDS = ("value", "date", "time", "ampm")


def folder_of(photo: str) -> str:
    parent = PurePosixPath(photo).parent.as_posix()
    return parent if parent not in ("", ".") else "photos-root"


def ratio(flags: list) -> float | None:
    flags = [f for f in flags if f is not None]
    return round(sum(1 for f in flags if f) / len(flags), 4) if flags else None


def evaluate_model(path: Path, images: np.ndarray, meta: list[dict]) -> dict:
    session = make_session(path)
    test_images = images[[row["index"] for row in meta]]
    top, conf, _probs = predict(session, test_images)
    predictions = {row["index"]: int(top[i]) for i, row in enumerate(meta)}
    confidences = {row["index"]: float(conf[i]) for i, row in enumerate(meta)}

    per_digit_value = defaultdict(lambda: [0, 0])
    per_digit_all = defaultdict(lambda: [0, 0])
    for i, row in enumerate(meta):
        ok = int(top[i]) == row["label"]
        per_digit_all[row["char"]][0] += ok
        per_digit_all[row["char"]][1] += 1
        if row["field"] == "value":
            per_digit_value[row["char"]][0] += ok
            per_digit_value[row["char"]][1] += 1

    frames = photo_frames(meta)
    photo_rows = []
    for photo, rows in frames.items():
        expected = expected_strings(rows)
        predicted = field_strings(rows, predictions)
        value_rows = [row for row in rows if row["field"] == "value"]
        fields_ok = {f: (expected[f] == predicted[f]) if expected[f] else None for f in FIELDS}
        full = all(v for v in fields_ok.values() if v is not None)
        min_conf = min((confidences[row["index"]] for row in value_rows), default=1.0)
        photo_rows.append(
            {
                "photo": photo,
                "folder": folder_of(photo),
                "style": rows[0]["font_style"],
                "expected": expected,
                "predicted": predicted,
                "full": full,
                "value_ok": (expected["value"] == predicted["value"]) if expected["value"] else None,
                "min_value_conf": min_conf,
            }
        )

    value_photos = [p for p in photo_rows if p["value_ok"] is not None]
    wrong_confident = [
        p for p in value_photos
        if not p["value_ok"] and p["min_value_conf"] >= AGREEMENT_THRESHOLD
    ]

    folders = {}
    for folder in sorted({p["folder"] for p in photo_rows}):
        rows = [p for p in photo_rows if p["folder"] == folder]
        vrows = [p for p in rows if p["value_ok"] is not None]
        folders[folder] = {
            "photos": len(rows),
            "value_photos": len(vrows),
            "value_accuracy": ratio([r["value_ok"] for r in vrows]),
            "full_accuracy": ratio([r["full"] for r in rows]),
            "confidently_wrong_values": sum(
                1 for r in vrows if not r["value_ok"] and r["min_value_conf"] >= AGREEMENT_THRESHOLD
            ),
        }

    styles = {}
    for style in sorted({p["style"] for p in photo_rows}):
        rows = [p for p in photo_rows if p["style"] == style]
        vrows = [p for p in rows if p["value_ok"] is not None]
        styles[style] = {
            "photos": len(rows),
            "value_photos": len(vrows),
            "value_accuracy": ratio([r["value_ok"] for r in vrows]),
            "full_accuracy": ratio([r["full"] for r in rows]),
        }

    single_ms, photo_ms = timed_inference(session, test_images, meta)
    correct = sum(1 for i, row in enumerate(meta) if int(top[i]) == row["label"])
    return {
        "model": str(path),
        "size_bytes": path.stat().st_size,
        "test_cells": len(meta),
        "test_photos": len(frames),
        "cell_accuracy": round(correct / max(1, len(meta)), 4),
        "value_cell_accuracy": ratio(
            [int(top[i]) == row["label"] for i, row in enumerate(meta) if row["field"] == "value"]
        ),
        "per_digit_value_cells": {
            digit: round(v[0] / v[1], 4) for digit, v in sorted(per_digit_value.items()) if v[1]
        },
        "per_digit_all_cells": {
            digit: round(v[0] / v[1], 4) for digit, v in sorted(per_digit_all.items()) if v[1]
        },
        "per_digit_value_counts": {digit: v[1] for digit, v in sorted(per_digit_value.items()) if v[1]},
        "full_value_accuracy": ratio([p["value_ok"] for p in value_photos]),
        "full_reading_accuracy": ratio([p["full"] for p in photo_rows]),
        "confidently_wrong_values": [
            {
                "photo": p["photo"],
                "expected": p["expected"]["value"],
                "predicted": p["predicted"]["value"],
                "min_digit_confidence": round(p["min_value_conf"], 4),
            }
            for p in wrong_confident
        ],
        "by_folder": folders,
        "by_style": styles,
        "median_ms_per_cell": round(single_ms, 3),
        "median_ms_per_photo": round(photo_ms, 3),
    }


def print_table(name: str, report: dict) -> None:
    print(f"\n== {name}: {report['model']} ({report['size_bytes']} bytes) ==")
    print(f"cells {report['test_cells']} / photos {report['test_photos']} | "
          f"cell acc {report['cell_accuracy']} | value-cell acc {report['value_cell_accuracy']} | "
          f"full value {report['full_value_accuracy']} | full reading {report['full_reading_accuracy']}")
    print("per digit (value cells): " + ", ".join(
        f"{d} {acc:.3f} (n={report['per_digit_value_counts'][d]})"
        for d, acc in report["per_digit_value_cells"].items()
    ))
    print("per digit (all cells):   " + ", ".join(
        f"{d} {acc:.3f}" for d, acc in report["per_digit_all_cells"].items()
    ))
    print("by folder:")
    for folder, stats in report["by_folder"].items():
        print(f"  {folder}: photos {stats['photos']} (value {stats['value_photos']}), "
              f"value {stats['value_accuracy']}, full {stats['full_accuracy']}, "
              f"confidently-wrong {stats['confidently_wrong_values']}")
    print("by font:")
    for style, stats in report["by_style"].items():
        print(f"  {style}: photos {stats['photos']} (value {stats['value_photos']}), "
              f"value {stats['value_accuracy']}, full {stats['full_accuracy']}")
    wrong = report["confidently_wrong_values"]
    if wrong:
        print("confidently-wrong values:")
        for item in wrong:
            print(f"  {item['photo']}: expected {item['expected']} predicted {item['predicted']} "
                  f"(min digit conf {item['min_digit_confidence']})")
    else:
        print("confidently-wrong values: none")
    print(f"median inference: {report['median_ms_per_cell']} ms/cell, {report['median_ms_per_photo']} ms/photo")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=OUTPUT_DIR / "compare-versions.json")
    args = parser.parse_args()

    images, meta = load_test()
    folders = sorted({folder_of(photo) for photo in photo_frames(meta)})
    print(f"held-out test set: {len(meta)} cells, {len(photo_frames(meta))} photos, folders {folders}")
    report = {
        "agreementThreshold": AGREEMENT_THRESHOLD,
        "testCells": len(meta),
        "testPhotos": len(photo_frames(meta)),
        "folders": folders,
        "baseline": evaluate_model(args.baseline, images, meta),
        "candidate": evaluate_model(args.candidate, images, meta),
    }
    print_table("baseline", report["baseline"])
    print_table("candidate", report["candidate"])
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nwritten: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
