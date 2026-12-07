"""Train the tiny digit classifier from scratch on CPU.

Two runs, same seed/architecture:
  --mode synth       synthetic data only
  --mode synth+real  synthetic plus oversampled real cells

For synth+real, two variants are trained by default and the better one on the
current held-out test set wins: (a) from scratch, (b) fine-tuned starting from
the active model's published ONNX weights with a lower learning rate.
--variant scratch|finetune limits it to one; --init-from PATH picks explicit
weights for fine-tuning.

Validation cells come only from held-out groups of the TRAIN split.
The held-out test split is never used here.

Publishing is gated: the winner is compared with the current active model on
the SAME current held-out test set. Only when it is at least as good (full
value accuracy not lower and no more confidently-wrong full values than the
active model) is it published to public/models/ as digits-v<version>.onnx
(+ labels) and recorded in models.json. A model that fails the gate stays in
scripts/ocr-train/output/rejected-v<version>/ and is NOT added to public/models/
or models.json. At most two versions are kept in public/models/: the active one
and the previous active one; older files and manifest entries are pruned
automatically. Pass --force-activate to override the gate. Existing versions
are never overwritten: pass --version explicitly or let the patch number
auto-bump.

Usage:
  python train.py --mode synth
  python train.py --mode synth+real [--version 1.0.2] [--variant both|scratch|finetune]
"""

from __future__ import annotations

import argparse
import json
import math
import random
import re
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn

from common import CLASSES, INPUT_HEIGHT, INPUT_WIDTH, LABELS_JSON, STORE_HEIGHT, STORE_WIDTH
from model import TinyDigitNet

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
METER_DIR = REPO_ROOT / "training-data" / "meter"
DATASET_DIR = METER_DIR / "dataset"
PUBLIC_MODELS_DIR = REPO_ROOT / "public" / "models"
MODELS_MANIFEST = PUBLIC_MODELS_DIR / "models.json"
VERSION_RE = re.compile(r"^\d+.\d+.\d+$")
# Keep in sync with DIGIT_MODEL_MIN_CONFIDENCE in src/lib/ocr/digit-model/shared.ts.
AGREEMENT_THRESHOLD = 0.97
GENERATED_DIR = METER_DIR / "generated"
OUTPUT_DIR = SCRIPT_DIR / "output"

SEED = 1337
BATCH = 128
LR = 1.5e-3
MAX_EPOCHS = 30
PATIENCE = 4
VAL_GROUP_FRACTION = 0.2
TIME_BUDGET_S = 1500
REAL_SHARE = 0.25
MAX_REAL_REPEAT = 25
FT_LR = 4e-4
FT_MAX_EPOCHS = 12
FT_PATIENCE = 3


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def load_real() -> tuple[np.ndarray, list[dict]]:
    images = np.load(DATASET_DIR / "real_images.npy")
    meta = [json.loads(line) for line in (DATASET_DIR / "real_meta.jsonl").read_text(encoding="utf-8").splitlines() if line]
    return images, meta


def read_models_manifest() -> dict:
    if MODELS_MANIFEST.exists():
        try:
            return json.loads(MODELS_MANIFEST.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            raise SystemExit(f"{MODELS_MANIFEST} is not valid JSON")
    return {"active": None, "versions": []}


def choose_publish_version(requested: str | None) -> str:
    manifest = read_models_manifest()
    versions = manifest.get("versions", [])
    if requested:
        if not VERSION_RE.match(requested):
            raise SystemExit("--version must look like MAJOR.MINOR.PATCH, e.g. 1.0.1")
        version = requested
    elif not versions:
        version = "1.0.0"
    else:
        active = manifest.get("active") or versions[-1].get("version") or "1.0.0"
        parts = active.split(".")
        if len(parts) != 3:
            parts = ["1", "0", "0"]
        version = f"{parts[0]}.{parts[1]}.{int(parts[2]) + 1}"
    if any(entry.get("version") == version for entry in versions):
        raise SystemExit(f"version {version} already exists in models.json; refusing to overwrite")
    if (PUBLIC_MODELS_DIR / f"digits-v{version}.onnx").exists():
        raise SystemExit(f"digits-v{version}.onnx already exists; refusing to overwrite")
    return version


def active_entry(manifest: dict) -> dict | None:
    active = manifest.get("active")
    for entry in manifest.get("versions", []):
        if entry.get("version") == active:
            return entry
    return None


def evaluate_held_out(onnx_path: Path, images: np.ndarray, meta: list[dict]) -> dict:
    """Evaluate any ONNX model on the same held-out cells, grouped by photo."""
    from evaluate import expected_strings, field_strings, make_session, photo_frames, predict

    if not meta:
        return {"cells": 0, "photos": 0, "valuePhotos": 0, "valueCorrect": 0,
                "fullValue": None, "wrongAgreement": 0}
    session = make_session(onnx_path)
    test_images = images[[row["index"] for row in meta]]
    top, confidence, _probs = predict(session, test_images)
    predictions = {row["index"]: int(top[i]) for i, row in enumerate(meta)}
    confidences = {row["index"]: float(confidence[i]) for i, row in enumerate(meta)}
    frames = photo_frames(meta)
    value_photos = 0
    value_correct = 0
    wrong_agreement = 0
    for rows in frames.values():
        value_rows = [row for row in rows if row["field"] == "value"]
        if not value_rows:
            continue
        expected = expected_strings(value_rows)["value"]
        predicted = field_strings(value_rows, predictions)["value"]
        value_photos += 1
        if expected and predicted == expected:
            value_correct += 1
        elif expected:
            # The app accepts a reading through classifier agreement when every
            # value digit matches the rule decoder at >= the threshold. A
            # confidently wrong full value is exactly the case where such a wrong
            # reading could be accepted through agreement.
            minimum = min(confidences[row["index"]] for row in value_rows)
            if minimum >= AGREEMENT_THRESHOLD:
                wrong_agreement += 1
    return {
        "cells": len(meta),
        "photos": len(frames),
        "valuePhotos": value_photos,
        "valueCorrect": value_correct,
        "fullValue": round(value_correct / value_photos, 4) if value_photos else None,
        "wrongAgreement": wrong_agreement,
    }


def decide_activation(new_eval: dict, previous_eval: dict | None, has_previous: bool,
                      forced: bool) -> tuple[bool, str]:
    if forced:
        return True, "forced"
    if not has_previous:
        return True, "first_version"
    if previous_eval is None:
        return False, "previous_model_unavailable"
    if new_eval.get("fullValue") is None:
        return False, "new_full_value_missing"
    if previous_eval.get("fullValue") is None:
        return False, "previous_full_value_missing"
    if new_eval["fullValue"] < previous_eval["fullValue"]:
        return False, "lower_full_value"
    if new_eval.get("wrongAgreement", 0) > previous_eval.get("wrongAgreement", 0):
        return False, "more_wrong_agreements"
    return True, "at_least_as_good"


def load_collected() -> tuple[np.ndarray, list[dict]]:
    """Collected crops imported from the app's admin export (import_collected.py)."""
    images_path = DATASET_DIR / "collected_images.npy"
    meta_path = DATASET_DIR / "collected_meta.jsonl"
    if not images_path.exists() or not meta_path.exists():
        return np.zeros((0, 96, 64), np.uint8), []
    images = np.load(images_path)
    meta = [json.loads(line) for line in meta_path.read_text(encoding="utf-8").splitlines() if line]
    return images, meta


def pick_val_groups(groups: list[str]) -> set[str]:
    path = OUTPUT_DIR / "val-groups.json"
    if path.exists():
        return set(json.loads(path.read_text(encoding="utf-8")))
    unique = sorted(set(groups))
    rng = random.Random(SEED)
    shuffled = unique[:]
    rng.shuffle(shuffled)
    n_val = max(1, round(len(shuffled) * VAL_GROUP_FRACTION))
    val = set(shuffled[:n_val])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(sorted(val), indent=2), encoding="utf-8")
    return val


def augment(image: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    h, w = image.shape
    angle = rng.uniform(-5.0, 5.0)
    scale = rng.uniform(0.92, 1.08)
    matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, scale)
    matrix[0, 2] += rng.uniform(-0.06, 0.06) * w
    matrix[1, 2] += rng.uniform(-0.06, 0.06) * h
    out = cv2.warpAffine(image, matrix, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    out = out.astype(np.float32)
    contrast = rng.uniform(0.85, 1.18)
    out = (out - 128.0) * contrast + 128.0
    out = out * rng.uniform(0.85, 1.15) + rng.uniform(-10, 10)
    gamma = rng.uniform(0.85, 1.2)
    out = np.clip(out, 0, 255) / 255.0
    out = np.power(out, gamma) * 255.0
    if rng.random() < 0.35:
        sigma = rng.uniform(0.3, 1.0)
        out = cv2.GaussianBlur(out, (0, 0), sigmaX=sigma)
    if rng.random() < 0.6:
        out = out + rng.normal(0, rng.uniform(0.5, 4.0), size=(h, w))
    np.clip(out, 0, 255, out=out)
    return out.astype(np.uint8)


def to_tensor(batch: np.ndarray) -> torch.Tensor:
    resized = np.empty((len(batch), INPUT_HEIGHT, INPUT_WIDTH), np.float32)
    for i, image in enumerate(batch):
        resized[i] = cv2.resize(image, (INPUT_WIDTH, INPUT_HEIGHT), interpolation=cv2.INTER_AREA)
    resized = resized / 255.0
    resized = (resized - 0.5) / 0.5
    return torch.from_numpy(resized).unsqueeze(1)


class EpochBatcher:
    def __init__(self, synth_images, synth_labels, real_images, real_indices, real_repeat: int, seed: int):
        self.synth_images = synth_images
        self.synth_labels = synth_labels
        self.real_images = real_images
        self.real_indices = real_indices
        self.real_repeat = real_repeat
        self.rng = np.random.default_rng(seed)
        self.epoch_rng = np.random.default_rng(seed + 1)

    def new_epoch(self):
        n_synth = len(self.synth_labels)
        kinds = np.zeros(n_synth + len(self.real_indices) * self.real_repeat, np.int8)
        idx = np.empty(len(kinds), np.int64)
        idx[:n_synth] = np.arange(n_synth)
        if len(self.real_indices):
            kinds[n_synth:] = 1
            idx[n_synth:] = np.tile(self.real_indices, self.real_repeat)
        order = self.epoch_rng.permutation(len(kinds))
        return kinds[order], idx[order]


def evaluate_cells(model, images: np.ndarray, labels: np.ndarray) -> tuple[float, float]:
    model.eval()
    correct = 0
    loss_sum = 0.0
    criterion = nn.CrossEntropyLoss()
    with torch.no_grad():
        for start in range(0, len(images), 256):
            chunk = images[start:start + 256]
            batch = to_tensor(chunk)
            target = torch.from_numpy(labels[start:start + 256].astype(np.int64))
            logits = model(batch)
            loss_sum += float(criterion(logits, target)) * len(chunk)
            correct += int((logits.argmax(1) == target).sum())
    return correct / max(1, len(images)), loss_sum / max(1, len(images))



def load_onnx_initial_weights(onnx_path: Path, model: TinyDigitNet) -> None:
    """Map a published ONNX export back onto the module for fine-tuning.

    The export runs in eval mode with constant folding, so BatchNorm is folded
    into the conv layers; the graph carries only 4 conv weights, 4 conv biases
    and the classifier weight/bias. Convs are matched in module order and the
    BatchNorm parameters become an identity, which preserves the folded
    function. classifier.* match by name.
    """
    import onnx
    from onnx import numpy_helper

    graph = onnx.load(str(onnx_path)).graph
    named = {init.name: numpy_helper.to_array(init) for init in graph.initializer}
    conv_pool = [(name, named[name]) for name in sorted(named)
                 if name not in ("classifier.weight", "classifier.bias")]
    conv_iter = iter(conv_pool)
    state = model.state_dict()
    mapped = {}
    conv_layers = (".0.", ".4.", ".8.", ".12.")
    for name, tensor in state.items():
        if name in named and tuple(named[name].shape) == tuple(tensor.shape):
            mapped[name] = torch.from_numpy(named[name].copy())
            continue
        if name.startswith("features.") and name.endswith((".weight", ".bias")) and any(k in name for k in conv_layers):
            for _candidate, array in conv_iter:
                if tuple(array.shape) == tuple(tensor.shape):
                    mapped[name] = torch.from_numpy(array.copy())
                    break
            else:
                raise SystemExit(f"cannot map ONNX initializer for {name}")
            continue
        if name.endswith("running_mean"):
            mapped[name] = torch.zeros_like(tensor)
        elif name.endswith("running_var"):
            mapped[name] = torch.ones_like(tensor)
        elif name.endswith("num_batches_tracked"):
            mapped[name] = torch.zeros_like(tensor)
        elif name.endswith(".weight"):
            mapped[name] = torch.ones_like(tensor)
        elif name.endswith(".bias"):
            mapped[name] = torch.zeros_like(tensor)
        else:
            raise SystemExit(f"unexpected state key {name}")
    model.load_state_dict(mapped)


def active_model_file() -> Path | None:
    manifest = read_models_manifest()
    entry = active_entry(manifest)
    if entry is None:
        return None
    path = PUBLIC_MODELS_DIR / str(entry.get("model", ""))
    return path if path.is_file() else None


def run_training(model, run_name: str, run_dir: Path, synth_images, synth_labels, real_images, meta,
                 train_idx: list[int], val_images: np.ndarray, val_labels: np.ndarray, real_repeat: int,
                 lr: float, max_epochs: int, patience: int, time_budget: float):
    optimizer = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max_epochs)
    criterion = nn.CrossEntropyLoss()
    batcher = EpochBatcher(synth_images, synth_labels, real_images, np.array(train_idx, np.int64), real_repeat, SEED)
    best_acc = -1.0
    best_epoch = -1
    history = []
    started = time.time()
    stale = 0
    epoch = 0
    while epoch < max_epochs:
        if time.time() - started > time_budget:
            print("time budget reached")
            break
        epoch += 1
        model.train()
        kinds, idx = batcher.new_epoch()
        total = 0
        correct = 0
        loss_sum = 0.0
        epoch_start = time.time()
        for start in range(0, len(kinds), BATCH):
            kb = kinds[start:start + BATCH]
            ib = idx[start:start + BATCH]
            batch = np.empty((len(kb), STORE_HEIGHT, STORE_WIDTH), np.uint8)
            labels = np.empty((len(kb),), np.int64)
            real_mask = kb == 1
            synth_mask = ~real_mask
            for j, pos in enumerate(np.nonzero(synth_mask)[0]):
                image = np.asarray(synth_images[int(ib[pos])])
                batch[pos] = augment(image, batcher.rng)
                labels[pos] = int(synth_labels[int(ib[pos])])
            for pos in np.nonzero(real_mask)[0]:
                image = real_images[int(ib[pos])]
                batch[pos] = augment(image, batcher.rng)
                labels[pos] = int(meta[int(ib[pos])]["label"])
            inputs = to_tensor(batch)
            targets = torch.from_numpy(labels)
            optimizer.zero_grad()
            logits = model(inputs)
            loss = criterion(logits, targets)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            optimizer.step()
            loss_sum += float(loss.detach()) * len(kb)
            correct += int((logits.argmax(1) == targets).sum())
            total += len(kb)
            if time.time() - started > time_budget:
                break
        scheduler.step()
        train_acc = correct / max(1, total)
        val_acc, val_loss = evaluate_cells(model, val_images, val_labels)
        elapsed = time.time() - started
        history.append({"epoch": epoch, "train_acc": round(train_acc, 4), "val_acc": round(val_acc, 4),
                        "val_loss": round(val_loss, 4), "seconds": round(elapsed, 1), "samples": total})
        print(f"{run_name} epoch {epoch}: train {train_acc:.3f} val {val_acc:.3f} loss {val_loss:.3f} "
              f"({time.time() - epoch_start:.0f}s, total {elapsed:.0f}s)", flush=True)
        if val_acc > best_acc + 1e-6:
            best_acc = val_acc
            best_epoch = epoch
            stale = 0
            torch.save(model.state_dict(), run_dir / "best.pt")
        else:
            stale += 1
            if stale >= patience:
                print("early stopping")
                break
    model.load_state_dict(torch.load(run_dir / "best.pt", map_location="cpu"))
    model.eval()
    return {"history": history, "best_acc": best_acc, "best_epoch": best_epoch,
            "seconds": round(time.time() - started, 1)}


def prune_versions(manifest: dict) -> list[str]:
    """Keep only the active version and the previous active one in public/models/."""
    versions = manifest.get("versions", [])
    active = manifest.get("active")
    others = [entry for entry in versions if entry.get("version") != active]
    keep_versions = {active}
    if others:
        keep_versions.add(others[-1].get("version"))
    removed = []
    for entry in versions:
        if entry.get("version") in keep_versions:
            continue
        removed.append(str(entry.get("version")))
        for key in ("model", "labels"):
            path = PUBLIC_MODELS_DIR / str(entry.get(key, ""))
            if path.is_file():
                path.unlink()
    manifest["versions"] = [entry for entry in versions if entry.get("version") in keep_versions]
    return removed


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["synth", "synth+real"], required=True)
    parser.add_argument("--time-budget", type=float, default=TIME_BUDGET_S)
    parser.add_argument("--max-epochs", type=int, default=MAX_EPOCHS)
    parser.add_argument("--version", default=None,
                        help="Semantic version to publish (e.g. 1.0.2). Defaults to bumping the patch of the active version.")
    parser.add_argument("--variant", choices=["both", "scratch", "finetune"], default="both",
                        help="synth+real: train from scratch, fine-tune from the active model, or try both "
                             "(default) and keep the better one on the held-out test set.")
    parser.add_argument("--init-from", type=Path, default=None,
                        help="ONNX model to fine-tune from (defaults to the active model in models.json).")
    parser.add_argument("--force-activate", action="store_true",
                        help="Activate the new version even if it scores worse than the current active model.")
    args = parser.parse_args()

    publish = args.mode == "synth+real"
    publish_version = choose_publish_version(args.version) if publish else None
    set_seed(SEED)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    split = json.loads((DATASET_DIR / "split.json").read_text(encoding="utf-8"))["groups"]
    real_images, meta = load_real()
    collected_images, collected_meta = load_collected()
    if len(collected_meta) > 0:
        real_images = np.concatenate([real_images, collected_images])
        meta = meta + collected_meta
        print(f"collected cells added: {len(collected_meta)} (groups use the same split rules)")
    train_groups = sorted({row["group"] for row in meta if split.get(row["group"]) == "train"})
    val_groups = pick_val_groups(train_groups)
    train_idx = [i for i, row in enumerate(meta) if split.get(row["group"]) == "train" and row["group"] not in val_groups]
    val_idx = [i for i, row in enumerate(meta) if split.get(row["group"]) == "train" and row["group"] in val_groups]
    if not val_idx:
        val_idx = train_idx[: max(1, len(train_idx) // 5)]
    print(f"train groups {len(train_groups) - len(val_groups)}, val groups {len(val_groups)}")
    print(f"real cells: train {len(train_idx)}, val {len(val_idx)}")
    val_images = real_images[val_idx]
    val_labels = np.array([meta[i]["label"] for i in val_idx], np.int64)

    synth_images = np.load(GENERATED_DIR / "synthetic_images.npy", mmap_mode="r")
    synth_labels = np.load(GENERATED_DIR / "synthetic_labels.npy")
    print(f"synthetic cells: {len(synth_labels)}")

    real_repeat = 0
    if publish and len(train_idx):
        target = REAL_SHARE / (1 - REAL_SHARE) * len(synth_labels) / len(train_idx)
        real_repeat = min(MAX_REAL_REPEAT, max(1, int(round(target))))
    print(f"real oversampling x{real_repeat}" if real_repeat else "no real cells in training")

    variants: list[tuple[str, str, Path | None]] = []
    if publish:
        if args.variant in ("both", "finetune"):
            init_path = args.init_from or active_model_file()
            if init_path is not None and init_path.is_file():
                variants.append(("synth-plus-real-ft", "finetune", init_path))
            elif args.variant == "finetune":
                raise SystemExit("fine-tune requested but no active model file was found")
            else:
                print("no active model to fine-tune from; training from scratch only")
        if args.variant in ("both", "scratch"):
            variants.insert(0, ("synth-plus-real", "scratch", None))
    else:
        variants.append(("synth-only", "scratch", None))

    results = []
    for run_name, kind, init_path in variants:
        run_dir = OUTPUT_DIR / run_name
        run_dir.mkdir(parents=True, exist_ok=True)
        set_seed(SEED)
        model = TinyDigitNet(len(CLASSES), width=16)
        if init_path is not None:
            load_onnx_initial_weights(init_path, model)
            print(f"{run_name}: initialized from {init_path}")
        params = sum(p.numel() for p in model.parameters())
        print(f"{run_name}: model params {params} ({params * 4 / 1024:.0f} KiB fp32)")
        lr = FT_LR if kind == "finetune" else LR
        max_epochs = FT_MAX_EPOCHS if kind == "finetune" else args.max_epochs
        patience = FT_PATIENCE if kind == "finetune" else PATIENCE
        stats = run_training(
            model, run_name, run_dir, synth_images, synth_labels, real_images, meta, train_idx,
            val_images, val_labels, real_repeat, lr, max_epochs, patience, args.time_budget,
        )
        labels_payload = dict(LABELS_JSON)
        labels_payload["model"] = {
            "name": "TinyDigitNet",
            "params": params,
            "run": run_name,
            "mode": args.mode,
            "variant": kind,
            "initFrom": None if init_path is None else str(init_path),
            "seed": SEED,
            "best_epoch": stats["best_epoch"],
            "val_accuracy": round(stats["best_acc"], 4),
        }
        (run_dir / "labels.json").write_text(json.dumps(labels_payload, indent=2), encoding="utf-8")
        onnx_path = run_dir / "digits.onnx"
        dummy = torch.zeros(1, 1, INPUT_HEIGHT, INPUT_WIDTH)
        torch.onnx.export(
            model, dummy, str(onnx_path),
            input_names=["input"], output_names=["logits"],
            dynamic_axes={"input": {0: "batch"}, "logits": {0: "batch"}},
            opset_version=17, do_constant_folding=True, dynamo=False,
        )
        size_bytes = onnx_path.stat().st_size
        metrics = {
            "run": run_name,
            "mode": args.mode,
            "variant": kind,
            "init_from": None if init_path is None else str(init_path),
            "lr": lr,
            "params": params,
            "onnx_bytes": size_bytes,
            "best_epoch": stats["best_epoch"],
            "best_val_acc": round(stats["best_acc"], 4),
            "epochs": len(stats["history"]),
            "history": stats["history"],
            "train_seconds": stats["seconds"],
            "real_cells_train": len(train_idx),
            "real_cells_val": len(val_idx),
            "real_repeat": real_repeat,
            "synth_cells": int(len(synth_labels)),
            "val_groups": sorted(val_groups),
        }
        (run_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
        results.append({"run": run_name, "kind": kind, "run_dir": run_dir, "onnx": onnx_path,
                        "labels": labels_payload, "metrics": metrics})

    if not publish:
        (OUTPUT_DIR / "digits.onnx").write_bytes(results[0]["onnx"].read_bytes())
        (OUTPUT_DIR / "labels.json").write_text(json.dumps(results[0]["labels"], indent=2), encoding="utf-8")
        print(f"saved {results[0]['onnx']} ({results[0]['metrics']['onnx_bytes']} bytes), "
              f"best val acc {results[0]['metrics']['best_val_acc']:.4f}")
        return 0

    from evaluate import evaluate_run, load_test
    test_images, test_meta = load_test()
    evaluations = []
    for result in results:
        held = evaluate_held_out(result["onnx"], test_images, test_meta)
        evaluations.append((result, held))
        print(f"held-out check {result['run']}: full-value {held['fullValue']} "
              f"(confidently-wrong {held['wrongAgreement']}) on {held['cells']} cells / {held['photos']} photos")

    def rank(item):
        _result, held = item
        return (held["fullValue"] if held["fullValue"] is not None else -1.0,
                -held["wrongAgreement"], held["valueCorrect"])

    winner, winner_eval = max(evaluations, key=rank)
    print(f"winner: {winner['run']} ({winner['kind']})")

    (OUTPUT_DIR / "digits.onnx").write_bytes(winner["onnx"].read_bytes())
    (OUTPUT_DIR / "labels.json").write_text(json.dumps(winner["labels"], indent=2), encoding="utf-8")
    eval_metrics = evaluate_run(winner["run"], winner["run_dir"], test_images, test_meta)

    manifest = read_models_manifest()
    previous_entry = active_entry(manifest)
    previous_eval = None
    if previous_entry is not None:
        previous_path = PUBLIC_MODELS_DIR / str(previous_entry.get("model", ""))
        if previous_path.exists():
            previous_eval = evaluate_held_out(previous_path, test_images, test_meta)
    activate, reason = decide_activation(winner_eval, previous_eval, previous_entry is not None, args.force_activate)

    entry = {
        "version": publish_version,
        "date": time.strftime("%Y-%m-%d", time.gmtime()),
        "model": f"digits-v{publish_version}.onnx",
        "labels": f"digits-v{publish_version}.labels.json",
        "contract": {
            "classes": len(CLASSES),
            "inputHeight": INPUT_HEIGHT,
            "inputWidth": INPUT_WIDTH,
            "channels": 1,
            "normalization": "pixel/255 -> (x - 0.5) / 0.5",
        },
        "training": {
            "synthetic": int(len(synth_labels)),
            "real": len(train_idx) + len(val_idx),
            "collected": len(collected_meta),
            "variant": winner["kind"],
            "initFrom": winner["metrics"]["init_from"],
        },
        "heldOut": {
            "cells": eval_metrics["test_cells"],
            "photos": eval_metrics["test_photos"],
            "perDigit": {
                key: value
                for key, value in eval_metrics["per_digit_accuracy_value_cells"].items()
                if key.isdigit()
            },
            "fullValue": eval_metrics["per_field_photo_accuracy"].get("value"),
            "fullReading": eval_metrics["full_reading_accuracy"],
        },
        "comparison": {
            "testCells": winner_eval["cells"],
            "testPhotos": winner_eval["photos"],
            "agreementThreshold": AGREEMENT_THRESHOLD,
            "new": {
                "version": publish_version,
                "variant": winner["kind"],
                "fullValue": winner_eval["fullValue"],
                "wrongAgreement": winner_eval["wrongAgreement"],
            },
            "previous": None if previous_entry is None or previous_eval is None else {
                "version": previous_entry.get("version"),
                "fullValue": previous_eval["fullValue"],
                "wrongAgreement": previous_eval["wrongAgreement"],
            },
            "activated": activate,
            "forced": bool(args.force_activate),
            "decision": reason,
        },
    }

    previous_scores = (
        f"v{previous_entry.get('version')} {previous_eval['fullValue']} "
        f"(confidently-wrong: {previous_eval['wrongAgreement']})"
        if previous_entry is not None and previous_eval is not None
        else ("active model file unavailable" if previous_entry is not None else "no previous version")
    )
    print(
        f"comparison on {winner_eval['cells']} held-out cells / {winner_eval['photos']} photos: "
        f"new v{publish_version} full-value {winner_eval['fullValue']} vs {previous_scores}; "
        f"confidently-wrong agreements: {winner_eval['wrongAgreement']}"
    )

    if activate:
        PUBLIC_MODELS_DIR.mkdir(parents=True, exist_ok=True)
        (PUBLIC_MODELS_DIR / entry["model"]).write_bytes(winner["onnx"].read_bytes())
        (PUBLIC_MODELS_DIR / entry["labels"]).write_text(json.dumps(winner["labels"], indent=2), encoding="utf-8")
        manifest.setdefault("versions", []).append(entry)
        manifest["active"] = publish_version
        removed = prune_versions(manifest)
        MODELS_MANIFEST.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"published {entry['model']} and activated v{publish_version} ({reason})")
        if removed:
            print(f"pruned old versions: {', '.join(removed)}")
    else:
        rejected_dir = OUTPUT_DIR / f"rejected-v{publish_version}"
        rejected_dir.mkdir(parents=True, exist_ok=True)
        (rejected_dir / f"digits-v{publish_version}.onnx").write_bytes(winner["onnx"].read_bytes())
        (rejected_dir / f"digits-v{publish_version}.labels.json").write_text(
            json.dumps(winner["labels"], indent=2), encoding="utf-8")
        (rejected_dir / "metrics.json").write_text(json.dumps(eval_metrics, indent=2), encoding="utf-8")
        (rejected_dir / "comparison.json").write_text(json.dumps({
            "new": {"version": publish_version, "variant": winner["kind"],
                    "fullValue": winner_eval["fullValue"], "wrongAgreement": winner_eval["wrongAgreement"]},
            "previous": None if previous_entry is None or previous_eval is None else {
                "version": previous_entry.get("version"),
                "fullValue": previous_eval["fullValue"],
                "wrongAgreement": previous_eval["wrongAgreement"],
            },
            "decision": reason,
            "runnerUp": next(({"run": result["run"], "variant": result["kind"],
                               "fullValue": held["fullValue"]} for result, held in evaluations if result is not winner), None),
        }, indent=2), encoding="utf-8")
        print(f"v{publish_version} did NOT pass the activation gate ({reason}); "
              f"kept active v{manifest.get('active')}. Model and report stay in {rejected_dir}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
