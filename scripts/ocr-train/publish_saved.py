"""Gate and publish an already-trained model without retraining.

Usage:
  python publish_saved.py --version 1.0.2 \
      --model scripts/ocr-train/output/rejected-v1.0.2/digits-v1.0.2.onnx \
      --training-metrics scripts/ocr-train/output/synth-plus-real/metrics.json

Evaluates the candidate and the current active model on the SAME current
held-out test set, applies the activation gate (train.decide_activation: full
value not lower AND no more confidently-wrong values than the active model)
and, when it passes, copies the model/labels to public/models/, records the
manifest entry and prunes older versions. When it fails, the comparison is
written next to the candidate and nothing is published.
"""

from __future__ import annotations

import argparse
import json
import time
from collections import defaultdict
from pathlib import Path

from common import CLASSES, INPUT_HEIGHT, INPUT_WIDTH
from evaluate import expected_strings, field_strings, load_test, make_session, photo_frames, predict
from train import (
    AGREEMENT_THRESHOLD,
    MODELS_MANIFEST,
    PUBLIC_MODELS_DIR,
    active_entry,
    decide_activation,
    evaluate_held_out,
    prune_versions,
    read_models_manifest,
)

FIELDS = ("value", "date", "time", "ampm")


def manifest_held_out(candidate: Path, images, meta) -> dict:
    session = make_session(candidate)
    test_images = images[[row["index"] for row in meta]]
    top, _conf, _probs = predict(session, test_images)
    predictions = {row["index"]: int(top[i]) for i, row in enumerate(meta)}
    per_digit = defaultdict(lambda: [0, 0])
    for i, row in enumerate(meta):
        ok = int(top[i]) == row["label"]
        if row["field"] == "value":
            per_digit[row["char"]][0] += ok
            per_digit[row["char"]][1] += 1
    frames = photo_frames(meta)
    value_ok = 0
    value_total = 0
    full_ok = 0
    for _photo, rows in frames.items():
        expected = expected_strings(rows)
        predicted = field_strings(rows, predictions)
        fields_ok = {field: (expected[field] == predicted[field]) if expected[field] else None for field in FIELDS}
        if any(value is not None for value in fields_ok.values()):
            full_ok += int(all(value for value in fields_ok.values() if value is not None))
        if expected["value"]:
            value_total += 1
            value_ok += int(expected["value"] == predicted["value"])
    return {
        "cells": len(meta),
        "photos": len(frames),
        "perDigit": {digit: round(v[0] / v[1], 4) for digit, v in sorted(per_digit.items()) if v[1] and digit.isdigit()},
        "fullValue": round(value_ok / value_total, 4) if value_total else None,
        "fullReading": round(full_ok / len(frames), 4) if frames else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--labels", type=Path, default=None)
    parser.add_argument("--training-metrics", type=Path, default=None,
                        help="metrics.json of the run that produced the model (training counts)")
    args = parser.parse_args()

    if not args.model.is_file():
        raise SystemExit(f"model not found: {args.model}")
    labels_path = args.labels or args.model.with_name(args.model.name.replace(".onnx", ".labels.json"))
    if not labels_path.is_file():
        raise SystemExit(f"labels not found: {labels_path}")

    manifest = read_models_manifest()
    if any(entry.get("version") == args.version for entry in manifest.get("versions", [])):
        raise SystemExit(f"version {args.version} already in models.json; refusing to overwrite")
    model_name = f"digits-v{args.version}.onnx"
    labels_name = f"digits-v{args.version}.labels.json"
    if (PUBLIC_MODELS_DIR / model_name).exists():
        raise SystemExit(f"{model_name} already exists; refusing to overwrite")

    images, meta = load_test()
    print(f"held-out test set: {len(meta)} cells, {len(photo_frames(meta))} photos")
    new_eval = evaluate_held_out(args.model, images, meta)
    previous_entry = active_entry(manifest)
    previous_eval = None
    if previous_entry is not None:
        previous_path = PUBLIC_MODELS_DIR / str(previous_entry.get("model", ""))
        if previous_path.is_file():
            previous_eval = evaluate_held_out(previous_path, images, meta)
    activate, reason = decide_activation(new_eval, previous_eval, previous_entry is not None, False)
    previous_desc = (
        f"v{previous_entry.get('version')} full-value {previous_eval['fullValue']} "
        f"(confidently-wrong {previous_eval['wrongAgreement']})"
        if previous_entry is not None and previous_eval is not None else "unavailable"
    )
    print(
        f"candidate v{args.version}: full-value {new_eval['fullValue']} "
        f"(confidently-wrong {new_eval['wrongAgreement']}) vs {previous_desc}; decision: {reason}"
    )

    comparison = {
        "testCells": new_eval["cells"],
        "testPhotos": new_eval["photos"],
        "agreementThreshold": AGREEMENT_THRESHOLD,
        "new": {"version": args.version, "fullValue": new_eval["fullValue"],
                "wrongAgreement": new_eval["wrongAgreement"]},
        "previous": None if previous_entry is None or previous_eval is None else {
            "version": previous_entry.get("version"),
            "fullValue": previous_eval["fullValue"],
            "wrongAgreement": previous_eval["wrongAgreement"],
        },
        "activated": activate,
        "forced": False,
        "decision": reason,
        "reevaluated": True,
    }
    comparison_path = args.model.parent / "comparison.json"

    if not activate:
        comparison_path.write_text(json.dumps(comparison, indent=2), encoding="utf-8")
        print(f"gate failed ({reason}); nothing published. Comparison: {comparison_path}")
        return 0

    labels_payload = json.loads(labels_path.read_text(encoding="utf-8"))
    model_block = labels_payload.get("model") or {}
    variant = model_block.get("variant") or ("finetune" if "ft" in args.model.stem else "scratch")
    training_metrics: dict = {}
    if args.training_metrics and args.training_metrics.is_file():
        training_metrics = json.loads(args.training_metrics.read_text(encoding="utf-8"))
    held = manifest_held_out(args.model, images, meta)
    entry = {
        "version": args.version,
        "date": time.strftime("%Y-%m-%d", time.gmtime()),
        "model": model_name,
        "labels": labels_name,
        "contract": {
            "classes": len(CLASSES),
            "inputHeight": INPUT_HEIGHT,
            "inputWidth": INPUT_WIDTH,
            "channels": 1,
            "normalization": "pixel/255 -> (x - 0.5) / 0.5",
        },
        "training": {
            "synthetic": int(training_metrics.get("synth_cells", 0)),
            "real": int(training_metrics.get("real_cells_train", 0)) + int(training_metrics.get("real_cells_val", 0)),
            "collected": 0,
            "variant": variant,
            "initFrom": model_block.get("initFrom"),
        },
        "heldOut": held,
        "comparison": comparison,
    }
    PUBLIC_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    (PUBLIC_MODELS_DIR / model_name).write_bytes(args.model.read_bytes())
    (PUBLIC_MODELS_DIR / labels_name).write_bytes(labels_path.read_bytes())
    manifest.setdefault("versions", []).append(entry)
    manifest["active"] = args.version
    removed = prune_versions(manifest)
    MODELS_MANIFEST.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    comparison_path.write_text(json.dumps(comparison, indent=2), encoding="utf-8")
    print(f"published {model_name} and activated v{args.version} ({reason})")
    if removed:
        print(f"pruned old versions: {', '.join(removed)}")
    print("public/models:", sorted(path.name for path in PUBLIC_MODELS_DIR.iterdir()))
    print("active:", json.loads(MODELS_MANIFEST.read_text(encoding="utf-8"))["active"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
