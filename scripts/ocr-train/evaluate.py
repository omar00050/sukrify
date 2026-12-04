"""Evaluate trained digit models on the held-out real test split (never trained on).

Usage:
  python evaluate.py

Writes per-run metrics JSON, failure galleries (HTML), and a comparison table
under scripts/ocr-train/output/.
"""

from __future__ import annotations

import base64
import html
import json
import time
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from common import CLASSES, INPUT_HEIGHT, INPUT_WIDTH

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
METER_DIR = REPO_ROOT / "training-data" / "meter"
DATASET_DIR = METER_DIR / "dataset"
OUTPUT_DIR = SCRIPT_DIR / "output"

RUNS = {"synth-only": OUTPUT_DIR / "synth-only", "synth-plus-real": OUTPUT_DIR / "synth-plus-real"}
FIELDS = ("value", "date", "time", "ampm")


def load_test() -> tuple[np.ndarray, list[dict]]:
    images = np.load(DATASET_DIR / "real_images.npy")
    meta = [json.loads(line) for line in (DATASET_DIR / "real_meta.jsonl").read_text(encoding="utf-8").splitlines() if line]
    split = json.loads((DATASET_DIR / "split.json").read_text(encoding="utf-8"))["groups"]
    indices = [i for i, row in enumerate(meta) if split.get(row["group"]) == "test"]
    subset = [{**meta[i], "index": i} for i in indices]
    return images, subset


def make_session(path: Path) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def to_input(batch: np.ndarray) -> np.ndarray:
    resized = np.empty((len(batch), INPUT_HEIGHT, INPUT_WIDTH), np.float32)
    for i, image in enumerate(batch):
        resized[i] = cv2.resize(image, (INPUT_WIDTH, INPUT_HEIGHT), interpolation=cv2.INTER_AREA)
    resized /= 255.0
    resized = (resized - 0.5) / 0.5
    return resized[:, None, :, :]


def predict(session, images: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    logits = session.run(None, {"input": to_input(images)})[0]
    exp = np.exp(logits - logits.max(1, keepdims=True))
    probs = exp / exp.sum(1, keepdims=True)
    top = probs.argmax(1)
    return top, probs.max(1), probs


def photo_frames(meta: list[dict]) -> dict[str, list[dict]]:
    frames: dict[str, list[dict]] = {}
    for row in meta:
        frames.setdefault(row["photo"], []).append(row)
    return frames


def field_strings(rows: list[dict], predictions: dict[int, int]) -> dict[str, str]:
    out = {field: "" for field in FIELDS}
    for row in rows:
        if row["field"] in out:
            out[row["field"]] += CLASSES[predictions[row["index"]]]
    return out


def expected_strings(rows: list[dict]) -> dict[str, str]:
    out = {field: "" for field in FIELDS}
    for row in rows:
        if row["field"] in out:
            out[row["field"]] += row["char"]
    return out


def timed_inference(session, images: np.ndarray, meta: list[dict]) -> tuple[float, float]:
    single_times = []
    for i in range(min(60, len(images))):
        inp = to_input(images[i:i + 1])
        start = time.perf_counter()
        session.run(None, {"input": inp})
        single_times.append((time.perf_counter() - start) * 1000)
    frames = photo_frames(meta)
    positions = {row["index"]: pos for pos, row in enumerate(meta)}
    photo_times = []
    for photo, rows in list(frames.items())[:40]:
        batch = images[[positions[row["index"]] for row in rows]]
        if len(batch) == 0:
            continue
        inp = to_input(batch)
        start = time.perf_counter()
        session.run(None, {"input": inp})
        photo_times.append((time.perf_counter() - start) * 1000)
    return float(np.median(single_times)), float(np.median(photo_times))


def crop_data_uri(image: np.ndarray) -> str:
    resized = cv2.resize(image, (96, 144), interpolation=cv2.INTER_NEAREST)
    ok, encoded = cv2.imencode(".png", resized)
    return "data:image/png;base64," + base64.b64encode(encoded.tobytes()).decode("ascii") if ok else ""


def write_failures(run_name: str, images: np.ndarray, meta: list[dict], predictions: dict[int, int],
                   confidences: dict[int, float], out_path: Path) -> int:
    frames = photo_frames(meta)
    failures = []
    for photo, rows in frames.items():
        expected = expected_strings(rows)
        predicted = field_strings(rows, predictions)
        bad = [field for field in FIELDS if expected[field] and expected[field] != predicted[field]]
        if bad:
            failures.append((photo, rows, expected, predicted, bad))
    failures.sort(key=lambda f: (-len(f[4]), f[0]))
    items = []
    for photo, rows, expected, predicted, bad in failures[:8]:
        cells_html = []
        for row in rows:
            pred = CLASSES[predictions[row["index"]]]
            conf = confidences[row["index"]]
            ok = pred == row["char"]
            cells_html.append(
                f'<figure class="{"bad" if not ok else ""}"><img src="{crop_data_uri(images[row["index"]])}">'
                f'<figcaption>{html.escape(row["field"])}: pred <b>{html.escape(pred)}</b> ({conf:.2f})<br>exp <b>{html.escape(row["char"])}</b></figcaption></figure>'
            )
        summary = " ".join(
            f'<span class="bad">{html.escape(f)}</span>: expected <b>{html.escape(expected[f])}</b> predicted <b>{html.escape(predicted[f])}</b>'
            for f in bad
        )
        items.append(f'<section><h2>{html.escape(photo)}</h2><p>{summary}</p><div class="grid">{"".join(cells_html)}</div></section>')
    page = f"""<!doctype html><html><head><meta charset="utf-8"><title>Failure examples: {html.escape(run_name)}</title>
<style>
body {{ font-family: system-ui, sans-serif; background:#111; color:#eee; margin:24px; }}
h1 {{ font-size:20px; }} h2 {{ font-size:14px; color:#9ee7a8; margin:18px 0 6px; }}
section {{ border-top:1px solid #333; padding-top:10px; }}
.grid {{ display:flex; flex-wrap:wrap; gap:8px; }}
figure {{ margin:0; width:96px; font-size:10px; }}
.figure img {{ width:96px; height:144px; background:#000; }}
img {{ width:96px; height:144px; object-fit:contain; background:#000; }}
figcaption {{ padding:3px 0; color:#bbb; }} .bad figcaption {{ color:#ff8a8a; }}
.bad {{ color:#ff6b6b; }} b {{ color:#fff; }}
</style></head><body>
<h1>Failure examples: {html.escape(run_name)} ({len(failures)} photos with errors, showing up to 8)</h1>
<p>Each crop is one classified cell. Red frames are wrong predictions.</p>
{"".join(items) if items else "<p>No photo-level failures on the test split.</p>"}
</body></html>"""
    out_path.write_text(page, encoding="utf-8")
    return len(failures)


def evaluate_run(run_name: str, run_dir: Path, images: np.ndarray, meta: list[dict]) -> dict:
    onnx_path = run_dir / "digits.onnx"
    session = make_session(onnx_path)
    test_images = images[[row["index"] for row in meta]]
    top, conf, probs = predict(session, test_images)
    predictions = {row["index"]: int(top[i]) for i, row in enumerate(meta)}
    confidences = {row["index"]: float(conf[i]) for i, row in enumerate(meta)}

    correct = sum(1 for i, row in enumerate(meta) if int(top[i]) == row["label"])
    per_class = defaultdict(lambda: [0, 0])
    per_class_value = defaultdict(lambda: [0, 0])
    per_field = defaultdict(lambda: [0, 0])
    per_style = defaultdict(lambda: [0, 0])
    for i, row in enumerate(meta):
        ok = int(top[i]) == row["label"]
        name = CLASSES[row["label"]]
        per_class[name][0] += ok
        per_class[name][1] += 1
        if row["field"] == "value":
            per_class_value[name][0] += ok
            per_class_value[name][1] += 1
        per_field[row["field"]][0] += ok
        per_field[row["field"]][1] += 1
        per_style[row["font_style"]][0] += ok
        per_style[row["font_style"]][1] += 1

    frames = photo_frames(meta)
    photo_results = []
    for photo, rows in frames.items():
        expected = expected_strings(rows)
        predicted = field_strings(rows, predictions)
        fields_ok = {f: (expected[f] == predicted[f]) if expected[f] else None for f in FIELDS}
        full = all(v for v in fields_ok.values() if v is not None)
        photo_results.append({
            "photo": photo,
            "expected": expected,
            "predicted": predicted,
            "fields": fields_ok,
            "full": full,
            "font_style": rows[0]["font_style"],
        })

    def accuracy(items, predicate):
        vals = [predicate(item) for item in items]
        return round(sum(1 for v in vals if v) / max(1, len(vals)), 4)

    per_digit_accuracy = {name: round(v[0] / v[1], 4) for name, v in sorted(per_class.items()) if v[1]}
    per_digit_accuracy_value = {name: round(v[0] / v[1], 4) for name, v in sorted(per_class_value.items()) if v[1]}
    per_field_photo = {}
    for field in FIELDS:
        vals = [p["fields"][field] for p in photo_results if p["fields"][field] is not None]
        per_field_photo[field] = round(sum(1 for v in vals if v) / len(vals), 4) if vals else None
    style_stats = {}
    for style in ("filled", "hollow"):
        rows = [p for p in photo_results if p["font_style"] == style]
        cell_vals = per_style.get(style, [0, 0])
        style_stats[style] = {
            "photos": len(rows),
            "value_accuracy": accuracy(rows, lambda p: p["fields"]["value"]) if rows else None,
            "full_accuracy": accuracy(rows, lambda p: p["full"]) if rows else None,
            "cell_accuracy": round(cell_vals[0] / cell_vals[1], 4) if cell_vals[1] else None,
        }

    single_ms, photo_ms = timed_inference(session, test_images, meta)
    failure_count = write_failures(run_name, images, meta, predictions, confidences,
                                   OUTPUT_DIR / f"failures-{run_name}.html")
    metrics = {
        "run": run_name,
        "onnx_bytes": onnx_path.stat().st_size,
        "test_cells": len(meta),
        "test_photos": len(frames),
        "cell_accuracy": round(correct / max(1, len(meta)), 4),
        "per_digit_accuracy": per_digit_accuracy,
        "per_digit_accuracy_value_cells": per_digit_accuracy_value,
        "per_field_cell_accuracy": {f: round(v[0] / v[1], 4) for f, v in per_field.items()},
        "per_field_photo_accuracy": per_field_photo,
        "full_reading_accuracy": accuracy(photo_results, lambda p: p["full"]),
        "style": style_stats,
        "median_ms_per_cell": round(single_ms, 3),
        "median_ms_per_photo": round(photo_ms, 3),
        "photos_with_errors": failure_count,
        "failure_gallery": str(OUTPUT_DIR / f"failures-{run_name}.html"),
    }
    (OUTPUT_DIR / f"eval-{run_name}.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


def main() -> int:
    images, meta = load_test()
    print(f"test cells: {len(meta)} from {len(photo_frames(meta))} photos")
    results = {}
    for run_name, run_dir in RUNS.items():
        if not (run_dir / "digits.onnx").exists():
            print(f"skip {run_name}: model missing")
            continue
        results[run_name] = evaluate_run(run_name, run_dir, images, meta)
        print(json.dumps(results[run_name], indent=2))
    if len(results) == 2:
        a, b = results["synth-only"], results["synth-plus-real"]
        comparison = {
            "test_cells": a["test_cells"],
            "test_photos": a["test_photos"],
            "cell_accuracy": {"synth-only": a["cell_accuracy"], "synth-plus-real": b["cell_accuracy"]},
            "full_reading_accuracy": {"synth-only": a["full_reading_accuracy"], "synth-plus-real": b["full_reading_accuracy"]},
            "value_photo_accuracy": {
                "synth-only": a["per_field_photo_accuracy"]["value"],
                "synth-plus-real": b["per_field_photo_accuracy"]["value"],
            },
            "filled_vs_hollow": {
                "synth-only": a["style"],
                "synth-plus-real": b["style"],
            },
            "size_bytes": {"synth-only": a["onnx_bytes"], "synth-plus-real": b["onnx_bytes"]},
            "median_ms_per_cell": {"synth-only": a["median_ms_per_cell"], "synth-plus-real": b["median_ms_per_cell"]},
            "median_ms_per_photo": {"synth-only": a["median_ms_per_photo"], "synth-plus-real": b["median_ms_per_photo"]},
        }
        (OUTPUT_DIR / "comparison.json").write_text(json.dumps(comparison, indent=2), encoding="utf-8")
        print(json.dumps(comparison, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
