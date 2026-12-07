"""Extract labelled digit cells from the renamed real photos.

Pipeline:
  1. Parse labels from file names, skip UNREAD_ photos.
  2. Exclude near-duplicates (pHash + same label); only excluded, never deleted.
  3. Locate the value row (and date/time/ampm when readable) with label-conditioned
     seven-segment template matching; split cells at template positions.
  4. Skip photos whose extracted cell count does not match the label; list them.
  5. Group photos (same reading/session), save a fixed 70/30 train/test split.

Outputs under training-data/meter/dataset/: real_images.npy, real_labels.npy,
real_meta.jsonl, split.json, excluded JSONs, and a summary JSON.
"""

from __future__ import annotations

import argparse
import base64
import html
import json
import math
import random
import re
import time
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

from common import CLASS_TO_INDEX, CLASSES, INPUT_HEIGHT, INPUT_WIDTH, STORE_HEIGHT, STORE_WIDTH

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
METER_DIR = REPO_ROOT / "training-data" / "meter"
PHOTOS_DIR = METER_DIR / "photos"
RENAME_MAP = METER_DIR / "rename-map.json"
OVERRIDES_PATH = METER_DIR / "label-overrides.json"
MODELS_MANIFEST = REPO_ROOT / "public" / "models" / "models.json"
DATASET_DIR = METER_DIR / "dataset"
OUTPUT_DIR = SCRIPT_DIR / "output"

MAX_SIDE = 900
COARSE_SIDE = 340
SCORE_MIN = 0.5
VALUE_LOW_SCORE_MIN = 0.45
SMALL_SCORE_MIN = 0.45
PHASH_MAX_DISTANCE = 8
ROTATIONS = (0, 90, 180, 270)

SEGMENTS = {
    "0": set("abcdef"), "1": set("bc"), "2": set("abged"), "3": set("abgcd"),
    "4": set("fgbc"), "5": set("afgcd"), "6": set("afgedc"), "7": set("abc"),
    "8": set("abcdefg"), "9": set("abcdfg"), "-": set("g"), "H": set("bcefg"),
    "I": set("bc"), "L": set("def"), "O": set("abcdef"),
}

ASPECTS = [(0.26, 0.42), (0.32, 0.48), (0.40, 0.54), (0.46, 0.60), (0.54, 0.68), (0.60, 0.78)]
STYLES = [
    dict(thickness=0.09, hollow=False),
    dict(thickness=0.12, hollow=False),
    dict(thickness=0.15, hollow=False),
    dict(thickness=0.10, hollow=True, outline=0.025),
    dict(thickness=0.11, hollow=True, outline=0.04, double=True),
    dict(thickness=0.10, hollow=False, invert=True),
    dict(thickness=0.14, hollow=False, invert=True),
]


def hp(xl, xr, cy, t):
    b = t / 2
    return [(xl, cy), (xl + b, cy - b), (xr - b, cy - b), (xr, cy), (xr - b, cy + b), (xl + b, cy + b)]


def vp(cx, yt, yb, t):
    b = t / 2
    return [(cx, yt), (cx + b, yt + b), (cx + b, yb - b), (cx, yb), (cx - b, yb - b), (cx - b, yt + b)]


def cell_polys(x0, y0, x1, y1, t, gap):
    b = t / 2
    ym = (y0 + y1) / 2
    left, right = x0 + b, x1 - b
    top, bot = y0 + b, y1 - b
    sl, sr = x0 + t + gap, x1 - t - gap
    return {
        "a": hp(sl, sr, top, t), "g": hp(sl, sr, ym, t), "d": hp(sl, sr, bot, t),
        "f": vp(left, y0 + t + gap, ym - b - gap, t), "b": vp(right, y0 + t + gap, ym - b - gap, t),
        "e": vp(left, ym + b + gap, y1 - t - gap, t), "c": vp(right, ym + b + gap, y1 - t - gap, t),
    }


def render_segments(text: str, height: int, wr: float, pr: float, thickness: float,
                    hollow=False, outline=0.02, double=False, invert=False):
    pitch = height * pr
    dw = height * wr
    margin = pitch * 0.06
    width = int(margin + pitch * (len(text) - 1) + dw + margin)
    img = Image.new("L", (width, height), 255)
    draw = ImageDraw.Draw(img)
    t = height * thickness
    gap = max(1.0, t * 0.08)
    positions = []
    x = margin
    for ch in text:
        if ch == ".":
            r = t * 0.6
            draw.ellipse([x + dw * 0.55, height * 0.90 - r, x + dw * 0.55 + 2 * r, height * 0.90 + r], fill=0)
            positions.append((ch, x, dw))
            x += pitch
            continue
        if ch == ":":
            r = t * 0.55
            for fy in (0.36, 0.60):
                draw.ellipse([x + dw * 0.45, height * fy - r, x + dw * 0.45 + 2 * r, height * fy + r], fill=0)
            positions.append((ch, x, dw))
            x += pitch
            continue
        if ch == " ":
            positions.append((ch, x, dw))
            x += pitch
            continue
        segs = SEGMENTS.get(ch)
        if segs is not None:
            x0, y0, x1, y1 = x, height * 0.03, x + dw, height * 0.97
            polys = cell_polys(x0, y0, x1, y1, t, gap)
            for name in "abcdefg":
                if name not in segs:
                    continue
                if hollow:
                    w = max(1, int(round(height * outline)))
                    draw.polygon(polys[name], fill=255, outline=0, width=w)
                    if double:
                        cx = sum(p[0] for p in polys[name]) / 6
                        cy = sum(p[1] for p in polys[name]) / 6
                        inner = [(cx + (px - cx) * 0.55, cy + (py - cy) * 0.55) for px, py in polys[name]]
                        draw.polygon(inner, fill=255, outline=0, width=max(1, w * 3 // 5))
                else:
                    draw.polygon(polys[name], fill=0)
        positions.append((ch, x, dw))
        x += pitch
    arr = np.asarray(img, np.float32)
    if invert:
        arr = 255.0 - arr
    strokes = (255.0 - arr if invert else arr) < 128
    mask = strokes.astype(np.float32) * 255.0
    return mask, positions


def render_text(text: str, height: int):
    font_paths = ["C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/segoeuib.ttf"]
    font = None
    for path in font_paths:
        if Path(path).exists():
            font = ImageFont.truetype(path, height)
            break
    if font is None:
        font = ImageFont.load_default(size=height)
    bbox = font.getbbox(text)
    width = max(1, bbox[2] - bbox[0] + 8)
    img = Image.new("L", (width, height + 6), 255)
    ImageDraw.Draw(img).text((4 - bbox[0], 3 - bbox[1]), text, font=font, fill=0)
    mask = (np.asarray(img, np.float32) < 128).astype(np.float32) * 255.0
    return mask


def load_gray(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("L")
        w, h = im.size
        factor = min(6.0, max(1.0, MAX_SIDE / max(w, h)))
        if factor > 1:
            im = im.resize((round(w * factor), round(h * factor)), Image.LANCZOS)
        return np.array(im)


def ink_of(gray: np.ndarray, scale: float = 1.0):
    k1 = max(9, int(round(41 * scale)) | 1)
    k2 = max(5, int(round(25 * scale)) | 1)
    e1 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k1, k1))
    e2 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k2, k2))
    dark = np.maximum(cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, e1), cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, e2))
    bright = np.maximum(cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, e1), cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, e2))
    return dark.astype(np.float32), bright.astype(np.float32)


def search(gray, ink_dark, ink_bright, masks, heights, threshold):
    """Multi-template search. masks: list of (mask, positions, style, height, wr, pr)."""
    best = (-1.0, None)
    H, W = gray.shape
    for (mask, positions, style, height, wr, pr, text) in masks:
        if mask.shape[0] >= H or mask.shape[1] >= W:
            continue
        use = ink_bright if style.get("invert") else ink_dark
        res = cv2.matchTemplate(use, mask, cv2.TM_CCOEFF_NORMED)
        _, mx, _, loc = cv2.minMaxLoc(res)
        if mx > best[0]:
            best = (
                float(mx),
                {"loc": loc, "shape": mask.shape, "style": style, "height": height,
                 "wr": wr, "pr": pr, "positions": positions, "text": text},
            )
    if best[1] is None or best[0] < threshold:
        return None
    return best


def build_masks(text, heights, aspects, styles):
    masks = []
    for height in heights:
        height = int(round(height))
        if height < 10:
            continue
        for wr, pr in aspects:
            for style in styles:
                mask, positions = render_segments(
                    text, height, wr, pr, style["thickness"],
                    hollow=style.get("hollow", False), outline=style.get("outline", 0.02),
                    double=style.get("double", False), invert=style.get("invert", False),
                )
                masks.append((mask, [(c, x, w) for c, x, w in positions], style, height, wr, pr, text))
    return masks


def coarse_search(gray, text, min_h, max_h, threshold=0.0, aspects=ASPECTS, styles=STYLES, steps=8):
    H, W = gray.shape
    scale = min(1.0, COARSE_SIDE / max(H, W))
    small = cv2.resize(gray, (max(1, round(W * scale)), max(1, round(H * scale))), interpolation=cv2.INTER_AREA)
    dark, bright = ink_of(small, scale)
    heights = np.geomspace(max(10, min_h * scale), max(12, max_h * scale), steps)
    masks = build_masks(text, heights, aspects, styles)
    found = search(small, dark, bright, masks, heights, threshold)
    if found is None:
        return None
    score, info = found
    result = dict(info)
    result["score"] = score
    result["scale"] = 1.0 / scale
    result["loc"] = (info["loc"][0] / scale, info["loc"][1] / scale)
    result["shape"] = (info["shape"][0] / scale, info["shape"][1] / scale)
    result["height"] = info["height"] / scale
    return result


def refine(gray, candidate, aspects=ASPECTS, styles=STYLES, text=None, threshold=0.0):
    H, W = gray.shape
    tw, th = candidate["shape"][1], candidate["shape"][0]
    pad = 0.18
    rx0 = max(0, int(candidate["loc"][0] - pad * tw))
    ry0 = max(0, int(candidate["loc"][1] - pad * th))
    rx1 = min(W, int(candidate["loc"][0] + tw * (1 + pad)))
    ry1 = min(H, int(candidate["loc"][1] + th * (1 + pad)))
    roi = gray[ry0:ry1, rx0:rx1]
    if roi.size == 0:
        return candidate
    dark, bright = ink_of(roi)
    base_h = candidate["height"]
    heights = [base_h * f for f in (0.88, 0.94, 1.0, 1.06, 1.14)]
    masks = build_masks(candidate["text"], heights, aspects, styles)
    found = search(roi, dark, bright, masks, heights, threshold)
    if found is None:
        return candidate
    score, info = found
    out = dict(info)
    out["score"] = score
    out["loc"] = (info["loc"][0] + rx0, info["loc"][1] + ry0)
    out["shape"] = info["shape"]
    out["height"] = info["height"]
    return out


def cell_boxes(box) -> list[tuple[str, tuple[int, int, int, int]]]:
    """Map template character positions to image boxes (x0,y0,x1,y1)."""
    x, y = box["loc"]
    th, tw = box["shape"]
    template_height = box["height"]
    ratio = th / template_height
    cells = []
    for ch, px, pw in box["positions"]:
        if ch in ("-", ":", ".", " "):
            continue
        scale = ratio
        cx0 = x + px * scale
        cx1 = x + (px + pw) * scale
        cells.append((ch, (int(round(cx0)), int(round(y)), int(round(cx1)), int(round(y + th)))))
    return cells


def crop_cell(gray, bbox, pad_frac=0.14) -> np.ndarray:
    H, W = gray.shape
    x0, y0, x1, y1 = bbox
    w, h = x1 - x0, y1 - y0
    if w <= 1 or h <= 1:
        return np.zeros((STORE_HEIGHT, STORE_WIDTH), np.uint8)
    px, py = int(round(w * pad_frac)), int(round(h * pad_frac))
    x0 = max(0, x0 - px); x1 = min(W, x1 + px)
    y0 = max(0, y0 - py); y1 = min(H, y1 + py)
    crop = gray[y0:y1, x0:x1]
    ch, cw = crop.shape
    scale = min(STORE_WIDTH / cw, STORE_HEIGHT / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    canvas = np.zeros((STORE_HEIGHT, STORE_WIDTH), np.uint8)
    ox, oy = (STORE_WIDTH - nw) // 2, (STORE_HEIGHT - nh) // 2
    canvas[oy:oy + nh, ox:ox + nw] = resized
    return canvas


def font_style_metric(gray, value_box):
    """Hole count and stroke density on the value cells; hollow outlines have many holes."""
    holes_per_cell = []
    density = []
    for ch, bbox in cell_boxes(value_box):
        x0, y0, x1, y1 = bbox
        x0 = max(0, x0); y0 = max(0, y0); x1 = min(gray.shape[1], x1); y1 = min(gray.shape[0], y1)
        crop = gray[y0:y1, x0:x1]
        if crop.size < 50:
            continue
        clahe = cv2.createCLAHE(2.0, (8, 8)).apply(crop)
        otsu, _ = cv2.threshold(clahe, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        mask = ((clahe < otsu) * 255).astype(np.uint8)
        contours, hierarchy = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
        holes = 0 if hierarchy is None else sum(1 for h in hierarchy[0] if h[3] != -1)
        holes_per_cell.append(holes)
        density.append(float((mask > 0).mean()))
    if not holes_per_cell:
        return "filled", 0.0, 0.0
    median_holes = float(np.median(holes_per_cell))
    median_density = float(np.median(density))
    style = "hollow" if median_holes >= 4 else "filled"
    return style, median_holes, median_density


def parse_name(name: str):
    stem = Path(name).stem
    if stem.startswith("UNREAD_"):
        return None
    parts = stem.rsplit("_", 2)
    if len(parts) != 3:
        return None
    value, date, timefield = parts
    value = re.sub(r"-\d+$", "", value) if value not in ("x",) else value
    timefield = re.sub(r"-\d+$", "", timefield)
    value = value.strip()
    if not value or value == "x":
        return None
    date_token = date if re.fullmatch(r"\d{2}-\d{2}", date) else None
    match = re.fullmatch(r"(\d{2})-(\d{2})(AM|PM)?", timefield)
    if match:
        time_token = f"{match.group(1)}-{match.group(2)}"
        ampm = match.group(3)
    else:
        time_token, ampm = None, None
    if not re.fullmatch(r"\d{1,3}(\.\d)?|HI|LO", value):
        return None
    return {"value": value, "date": date_token, "time": time_token, "ampm": ampm}


def value_text(value: str) -> str:
    return value


def label_key(tokens) -> tuple:
    return (tokens["value"], tokens["date"], tokens["time"], tokens["ampm"])


def phash(gray) -> int:
    small = cv2.resize(gray, (32, 32), interpolation=cv2.INTER_AREA).astype(np.float32)
    n = 32
    k = np.arange(n)
    dct_m = np.cos(np.pi * (2 * k[None, :] + 1) * k[:, None] / (2 * n)) * np.sqrt(2.0 / n)
    dct_m[0, :] = np.sqrt(1.0 / n)
    coeffs = dct_m @ small @ dct_m.T
    block = coeffs[:8, :8].flatten()
    med = np.median(block[1:])
    bits = block > med
    out = 0
    for bit in bits:
        out = (out << 1) | int(bit)
    return out


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def find_duplicates(entries, hashes):
    kept = []
    excluded = []
    for entry in sorted(entries, key=lambda e: e["new"]):
        label = label_key(entry["tokens"])
        dup_of = None
        for other in kept:
            if label_key(other["tokens"]) != label:
                continue
            if hamming(hashes[entry["new"]], hashes[other["new"]]) <= PHASH_MAX_DISTANCE:
                dup_of = other["new"]
                break
        if dup_of:
            excluded.append({"photo": entry["new"], "duplicate_of": dup_of, "label": label[0]})
        else:
            kept.append(entry)
    return kept, excluded


def folder_of(name: str) -> str:
    parent = PurePosixPath(name).parent.as_posix()
    return parent if parent not in ("", ".") else "photos-root"


def load_overrides() -> dict:
    if not OVERRIDES_PATH.exists():
        return {}
    try:
        payload = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        print(f"! {OVERRIDES_PATH} is not valid JSON; ignoring overrides")
        return {}
    return payload if isinstance(payload, dict) else {}


def apply_overrides(tokens: dict, overrides: dict, keys: list[str]) -> tuple[dict, bool]:
    if not overrides or tokens is None:
        return tokens, False
    lookup = {
        str(key).replace("\\", "/").strip().lower(): value
        for key, value in overrides.items()
        if isinstance(value, dict)
    }
    found = None
    for key in keys:
        if not key:
            continue
        normalized = str(key).replace("\\", "/").strip().lower()
        for candidate in (normalized, PurePosixPath(normalized).name):
            if candidate in lookup:
                found = lookup[candidate]
                break
        if found is not None:
            break
    if found is None:
        return tokens, False
    from label_photos import normalize_date, normalize_time, normalize_value

    updated = dict(tokens)
    if "value" in found:
        updated["value"] = normalize_value(found.get("value"))
    if "date" in found:
        updated["date"] = normalize_date(found.get("date"))
    if "time" in found or "ampm" in found:
        time_token, ampm = normalize_time(found.get("time"), found.get("ampm"))
        if "time" in found:
            updated["time"] = time_token
        if "ampm" in found:
            updated["ampm"] = ampm
    return updated, True


def rotate_gray(gray, rotation: int):
    if rotation == 0:
        return gray
    if rotation == 90:
        return cv2.rotate(gray, cv2.ROTATE_90_CLOCKWISE)
    if rotation == 180:
        return cv2.rotate(gray, cv2.ROTATE_180)
    return cv2.rotate(gray, cv2.ROTATE_90_COUNTERCLOCKWISE)


def active_model_path() -> Path | None:
    try:
        manifest = json.loads(MODELS_MANIFEST.read_text(encoding="utf-8"))
        active = manifest.get("active")
        for entry in manifest.get("versions", []):
            if entry.get("version") == active:
                path = MODELS_MANIFEST.parent / str(entry.get("model", ""))
                return path if path.is_file() else None
    except (OSError, json.JSONDecodeError):
        pass
    return None


def make_model_session(path: Path):
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def model_input(batch) -> np.ndarray:
    resized = np.empty((len(batch), INPUT_HEIGHT, INPUT_WIDTH), np.float32)
    for i, image in enumerate(batch):
        resized[i] = cv2.resize(image, (INPUT_WIDTH, INPUT_HEIGHT), interpolation=cv2.INTER_AREA)
    resized /= 255.0
    resized = (resized - 0.5) / 0.5
    return resized[:, None, :, :]


def model_agreement(session, gray, cells: list[tuple[str, tuple]]) -> tuple[int, int]:
    batch, targets = [], []
    for char, bbox in cells:
        if char not in CLASS_TO_INDEX:
            return 0, 0
        batch.append(crop_cell(gray, bbox))
        targets.append(int(CLASS_TO_INDEX[char]))
    if not batch:
        return 0, 0
    logits = session.run(None, {"input": model_input(np.stack(batch))})[0]
    top = logits.argmax(1)
    agree = sum(1 for t, target in zip(top, targets) if int(t) == target)
    return agree, len(batch)


def cells_plausible(gray, boxes: list[tuple[str, tuple]]) -> bool:
    h_img, w_img = gray.shape
    if not boxes:
        return False
    widths, heights, centers = [], [], []
    for _char, (x0, y0, x1, y1) in boxes:
        w, h = x1 - x0, y1 - y0
        if w < 8 or h < 16:
            return False
        if x0 < 0 or y0 < 0 or x1 > w_img or y1 > h_img:
            return False
        if w > 0.8 * w_img or h > 0.85 * h_img:
            return False
        widths.append(w)
        heights.append(h)
        centers.append((y0 + y1) / 2)
    median_w = float(np.median(widths))
    median_h = float(np.median(heights))
    if any(w < 0.4 * median_w or w > 2.5 * median_w for w in widths):
        return False
    if any(h < 0.6 * median_h or h > 1.6 * median_h for h in heights):
        return False
    median_cy = float(np.median(centers))
    if any(abs(c - median_cy) > 0.5 * median_h for c in centers):
        return False
    ordered = sorted(boxes, key=lambda item: item[1][0])
    for left, right in zip(ordered, ordered[1:]):
        gap = right[1][0] - left[1][2]
        if gap < -0.2 * median_w or gap > 3.0 * median_w:
            return False
    return True


def find_value_cells(gray, value: str, n_value: int, hint_rotation: int = 0):
    """Try the 4 rotations; rank by (cell count matches, template score)."""
    order = [hint_rotation] + [r for r in ROTATIONS if r != hint_rotation]
    best = None
    for rotation in order:
        rotated = rotate_gray(gray, rotation)
        height = rotated.shape[0]
        found = coarse_search(rotated, value, 0.06 * height, 0.62 * height)
        box = refine(rotated, found, text=value) if found else None
        if not box:
            continue
        cells = cell_boxes(box)
        score = float(box["score"])
        rank = (1 if len(cells) == n_value else 0, score)
        if best is None or rank > best["rank"]:
            best = {
                "rank": rank,
                "rotation": rotation,
                "box": box,
                "cells": cells,
                "score": score,
                "count_ok": len(cells) == n_value,
            }
    return best


def group_key(tokens) -> str:
    if tokens["date"]:
        return f"d{tokens['date']}"
    if tokens["time"]:
        return f"t{tokens['time']}{tokens['ampm'] or ''}"
    return f"v{tokens['value']}"


def load_or_create_split(groups: list[str]) -> dict:
    path = DATASET_DIR / "split.json"
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
    else:
        data = {"seed": 42, "test_fraction": 0.3, "groups": {}}
    rng = random.Random(42)
    group_list = sorted(set(groups))
    missing = [g for g in group_list if g not in data["groups"]]
    if missing and not data["groups"]:
        shuffled = group_list[:]
        rng.shuffle(shuffled)
        n_test = max(1, round(len(shuffled) * data["test_fraction"]))
        for i, g in enumerate(shuffled):
            data["groups"][g] = "test" if i < n_test else "train"
    else:
        for g in missing:
            data["groups"][g] = "test" if random.Random(f"42:{g}").random() < data["test_fraction"] else "train"
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


def score_buckets(scores: list[float]) -> dict:
    buckets = {"<0.30": 0, "0.30-0.40": 0, "0.40-0.45": 0, "0.45-0.50": 0, "0.50-0.60": 0, ">=0.60": 0}
    for score in scores:
        if score < 0.30:
            buckets["<0.30"] += 1
        elif score < 0.40:
            buckets["0.30-0.40"] += 1
        elif score < 0.45:
            buckets["0.40-0.45"] += 1
        elif score < 0.50:
            buckets["0.45-0.50"] += 1
        elif score < 0.60:
            buckets["0.50-0.60"] += 1
        else:
            buckets[">=0.60"] += 1
    return buckets


def crop_data_uri(image) -> str:
    resized = cv2.resize(image, (96, 144), interpolation=cv2.INTER_NEAREST)
    ok, encoded = cv2.imencode(".png", resized)
    return "data:image/png;base64," + base64.b64encode(encoded.tobytes()).decode("ascii") if ok else ""


def write_review_page(images, meta, photo_status, skipped_extract, recovered: set[str],
                      session, out_path: Path) -> None:
    frames: dict[str, list[tuple[int, dict]]] = {}
    for i, row in enumerate(meta):
        frames.setdefault(row["photo"], []).append((i, row))
    status_by_photo = {row["photo"]: row for row in photo_status}
    skipped_by_photo = {item["photo"]: item for item in skipped_extract}
    batch = [photo for photo in sorted(frames) if photo.startswith("batch-2/")]
    predictions: dict[int, tuple[int, float]] = {}
    if session is not None and batch:
        indices = [i for photo in batch for i, _ in frames[photo]]
        batch_images = np.stack([images[i] for i in indices])
        logits = session.run(None, {"input": model_input(batch_images)})[0]
        exp = np.exp(logits - logits.max(1, keepdims=True))
        probs = exp / exp.sum(1, keepdims=True)
        for pos, idx in enumerate(indices):
            predictions[idx] = (int(probs[pos].argmax()), float(probs[pos].max()))
    sections = []
    recovered_count = 0
    for photo in batch:
        status = status_by_photo[photo]
        is_recovered = photo in recovered
        recovered_count += int(is_recovered)
        badges = []
        if is_recovered:
            badges.append('<span class="rec">recovered</span>')
        if status.get("low_score_accepted"):
            badges.append('<span class="low">low-score accepted</span>')
        if status.get("rotation"):
            badges.append(f'<span class="rot">rotation {status["rotation"]}</span>')
        skip = skipped_by_photo.get(photo)
        if skip:
            badges.append(f'<span class="low">previously {html.escape(str(skip.get("reason")))}</span>')
        cells_html = []
        for idx, row in frames[photo]:
            pred, conf = predictions.get(idx, (None, 0.0))
            pred_char = CLASSES[pred] if pred is not None else "?"
            ok = pred is not None and CLASSES[pred] == row["char"]
            cells_html.append(
                f'<figure class="{"bad" if not ok else ""}">'
                f'<img src="{crop_data_uri(images[idx])}">'
                f'<figcaption>label <b>{html.escape(row["char"])}</b><br>'
                f'v1.0.0 <b>{html.escape(pred_char)}</b> ({conf:.2f})</figcaption></figure>'
            )
        sections.append(
            f'<section><h2>{html.escape(photo)} {" ".join(badges)}</h2>'
            f'<p>score {status.get("value_score")} | font {status.get("font_style")} | '
            f'date cells {status.get("date_cells")} | time cells {status.get("time_cells")} | '
            f'ampm cells {status.get("ampm_cells")}</p>'
            f'<div class="grid">{"".join(cells_html)}</div></section>'
        )
    page = f"""<!doctype html><html><head><meta charset="utf-8">
<title>Sukrify extraction review: batch-2 (v1.0.2 data)</title>
<style>
body {{ font-family: system-ui, sans-serif; background:#111; color:#eee; margin:24px; }}
h1 {{ font-size:20px; }} h2 {{ font-size:13px; color:#9ee7a8; margin:16px 0 6px; }}
section {{ border-top:1px solid #333; padding-top:8px; }}
p {{ margin:4px 0; font-size:12px; color:#bbb; }}
.grid {{ display:flex; flex-wrap:wrap; gap:8px; }}
figure {{ margin:0; width:96px; font-size:10px; }}
img {{ width:96px; height:144px; object-fit:contain; background:#000; }}
figcaption {{ padding:3px 0; color:#bbb; }} .bad figcaption {{ color:#ff8a8a; }}
.rec {{ background:#1e4620; color:#9ee7a8; padding:1px 6px; border-radius:8px; }}
.low {{ background:#4a3a10; color:#ffd479; padding:1px 6px; border-radius:8px; }}
.rot {{ background:#1c2f4a; color:#9cc7ff; padding:1px 6px; border-radius:8px; }}
b {{ color:#fff; }}
</style></head><body>
<h1>Extraction review: batch-2 photos used for v1.0.2 ({len(batch)} photos, {recovered_count} recovered)</h1>
<p>One card per extracted cell: label character vs the active v1.0.0 model prediction and confidence.</p>
{"".join(sections) if sections else "<p>No batch-2 cells extracted.</p>"}
</body></html>"""
    out_path.write_text(page, encoding="utf-8")
    print(f"review page: {out_path} ({len(batch)} batch-2 photos, {recovered_count} recovered)")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--save-debug", action="store_true")
    args = parser.parse_args()

    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    rename_map = json.loads(RENAME_MAP.read_text(encoding="utf-8"))
    overrides = load_overrides()
    entries = []
    skipped_unread = []
    for entry in rename_map["entries"]:
        name = entry["new"]
        if not (PHOTOS_DIR / name).exists():
            continue
        tokens = parse_name(name)
        if tokens is None:
            skipped_unread.append(name)
            continue
        tokens, _overridden = apply_overrides(tokens, overrides, [name, str(entry.get("original", ""))])
        entries.append({"new": name, "tokens": tokens, "original": entry["original"],
                        "rotation": int(entry.get("rotation") or 0)})

    previous_used: set[str] = set()
    previous_cell_count = 0
    previous_skipped: dict[str, dict] = {}
    try:
        previous_used = {
            row["photo"]
            for row in json.loads((DATASET_DIR / "photo-status.json").read_text(encoding="utf-8"))
        }
        previous_cell_count = sum(
            1 for line in (DATASET_DIR / "real_meta.jsonl").read_text(encoding="utf-8").splitlines() if line
        )
        previous_skipped = {
            item["photo"]: item
            for item in json.loads((DATASET_DIR / "skipped-extraction.json").read_text(encoding="utf-8"))
        }
    except (OSError, json.JSONDecodeError, KeyError):
        pass

    session = None
    model_path = active_model_path()
    if model_path is not None:
        try:
            session = make_model_session(model_path)
        except Exception as error:  # noqa: BLE001 - low-score checks are skipped without a model
            print(f"! active model unavailable for low-score checks: {error}")

    print(f"photos in map: {len(rename_map['entries'])}, labeled readable: {len(entries)}, unread/unparsable: {len(skipped_unread)}")

    print("computing perceptual hashes...")
    hashes = {}
    for entry in entries:
        gray = load_gray(PHOTOS_DIR / entry["new"])
        hashes[entry["new"]] = phash(gray)
        entry["_gray_shape"] = gray.shape
    kept, duplicates = find_duplicates(entries, hashes)
    print(f"near-duplicates excluded: {len(duplicates)}; remaining: {len(kept)}")

    images = []
    meta = []
    skipped_extract = []
    photo_status = []
    if args.limit:
        kept = kept[: args.limit]
    started = time.time()
    for index, entry in enumerate(kept):
        name = entry["new"]
        tokens = entry["tokens"]
        gray = load_gray(PHOTOS_DIR / name)
        value = value_text(tokens["value"])
        n_value = len([c for c in value if c.isdigit() or c in "HILO"])
        result = {"photo": name, "tokens": tokens, "value_cells": 0, "date_cells": 0, "time_cells": 0, "ampm_cells": 0}
        found = find_value_cells(gray, value, n_value, entry.get("rotation") or 0)
        if found is None:
            skipped_extract.append({"photo": name, "reason": "value_not_found", "score": None, "rotation": None})
            continue
        if not found["count_ok"]:
            skipped_extract.append({"photo": name, "reason": "value_count", "expected": n_value,
                                    "found": len(found["cells"]), "score": round(found["score"], 3),
                                    "rotation": found["rotation"]})
            continue
        rotated = rotate_gray(gray, found["rotation"])
        box = found["box"]
        low_score = False
        if found["score"] < SCORE_MIN:
            accepted = False
            if found["score"] >= VALUE_LOW_SCORE_MIN and cells_plausible(rotated, found["cells"]) and session is not None:
                agree, total = model_agreement(session, rotated, found["cells"])
                accepted = total > 0 and agree * 2 > total
            if not accepted:
                skipped_extract.append({"photo": name, "reason": "value_not_found",
                                        "score": round(found["score"], 3), "rotation": found["rotation"],
                                        "low_score_rejected": found["score"] >= VALUE_LOW_SCORE_MIN})
                continue
            low_score = True
        style, holes, density = font_style_metric(rotated, box)
        result.update({"value_box": [round(v, 1) for v in (box["loc"][0], box["loc"][1], box["shape"][1], box["shape"][0])],
                       "value_score": round(found["score"], 3), "rotation": found["rotation"],
                       "low_score_accepted": low_score, "font_style": style,
                       "holes": holes, "stroke_density": round(density, 3)})
        cells = [(ch, bbox, "value") for ch, bbox in found["cells"]]

        if tokens["date"]:
            month, day = tokens["date"].split("-")
            variants = [f"{month}-{day}"]
            if month.startswith("0") or day.startswith("0"):
                variants.append(f"{int(month)}-{int(day)}")
                variants.append(f"{int(month)}-{day}")
                variants.append(f"{month}-{int(day)}")
            best_date = None
            for text in variants:
                found_date = coarse_search(rotated, text, 0.16 * box["height"], 0.7 * box["height"])
                cand = refine(rotated, found_date, text=text) if found_date else None
                if cand and (best_date is None or cand["score"] > best_date[1]["score"]):
                    best_date = (text, cand)
            if best_date and best_date[1]["score"] >= SMALL_SCORE_MIN:
                date_cells = cell_boxes(best_date[1])
                if len(date_cells) == 4:
                    cells.extend((ch, bbox, "date") for ch, bbox in date_cells)
                    result["date_cells"] = 4
                    result["date_score"] = round(best_date[1]["score"], 3)
                else:
                    result["date_reason"] = "count"
            else:
                result["date_reason"] = "not_found"

        if tokens["time"]:
            hour, minute = tokens["time"].split("-")
            variants = [f"{hour}:{minute}"]
            if hour.startswith("0"):
                variants.append(f"{int(hour)}:{minute}")
            best_time = None
            for text in variants:
                found_time = coarse_search(rotated, text, 0.16 * box["height"], 0.7 * box["height"])
                cand = refine(rotated, found_time, text=text) if found_time else None
                if cand and (best_time is None or cand["score"] > best_time[1]["score"]):
                    best_time = (text, cand)
            if best_time and best_time[1]["score"] >= SMALL_SCORE_MIN:
                time_cells = cell_boxes(best_time[1])
                if len(time_cells) in (3, 4):
                    cells.extend((ch, bbox, "time") for ch, bbox in time_cells)
                    result["time_cells"] = len(time_cells)
                    result["time_score"] = round(best_time[1]["score"], 3)
                else:
                    result["time_reason"] = "count"
            else:
                result["time_reason"] = "not_found"

        if tokens["ampm"]:
            ampm_text = tokens["ampm"]
            heights = [0.10 * box["height"] * f for f in (1.0, 1.4, 1.9, 2.6, 3.4)]
            masks = [(render_text(ampm_text, max(8, int(round(h)))), [], {}, max(8, int(round(h))), 0.5, 0.6, ampm_text) for h in heights]
            dark, bright = ink_of(rotated)
            found_ampm = search(rotated, dark, bright, masks, heights, 0.0)
            if found_ampm and found_ampm[0] >= SMALL_SCORE_MIN:
                score, info = found_ampm
                x, y = info["loc"]
                ah, aw = info["shape"]
                cells.append((ampm_text, (x, y, x + aw, y + ah), "ampm"))
                result["ampm_cells"] = 1
                result["ampm_score"] = round(score, 3)
            else:
                result["ampm_reason"] = "not_found"

        for ch, bbox, field in cells:
            if ch in CLASS_TO_INDEX:
                images.append(crop_cell(rotated, bbox))
                meta.append({
                    "photo": name,
                    "field": field,
                    "char": ch,
                    "label": int(CLASS_TO_INDEX[ch]),
                    "font_style": style,
                    "group": group_key(tokens),
                })
        photo_status.append(result)
        if args.save_debug:
            vis = cv2.cvtColor(rotated, cv2.COLOR_GRAY2BGR)
            x, y = box["loc"]
            th, tw = box["shape"]
            cv2.rectangle(vis, (int(x), int(y)), (int(x + tw), int(y + th)), (0, 255, 0), 2)
            for ch, bbox, field in cells:
                cv2.rectangle(vis, (bbox[0], bbox[1]), (bbox[2], bbox[3]), (0, 255, 255), 1)
            cv2.imwrite(str(OUTPUT_DIR / f"extract-{Path(name).stem}.png"), vis)
        if (index + 1) % 25 == 0:
            print(f"processed {index + 1}/{len(kept)} ({(time.time() - started):.0f}s), cells={len(images)}, skipped={len(skipped_extract)}", flush=True)

    print(f"done: {len(kept)} photos, {len(images)} cells, skipped extraction: {len(skipped_extract)}")
    used_now = {row["photo"] for row in photo_status}
    recovered_photos = sorted(used_now - previous_used)
    rotations_used = {row["photo"]: row["rotation"] for row in photo_status if row.get("rotation")}
    low_score_photos = sorted(row["photo"] for row in photo_status if row.get("low_score_accepted"))
    score_lists: dict[str, list[float]] = {}
    for row in photo_status:
        score_lists.setdefault(folder_of(row["photo"]), []).append(float(row["value_score"]))
    for item in skipped_extract:
        if item.get("score") is not None:
            score_lists.setdefault(folder_of(item["photo"]), []).append(float(item["score"]))
    print(f"recovered photos vs previous run: {len(recovered_photos)}; cells added: {len(images) - previous_cell_count}; "
          f"rotated used photos: {len(rotations_used)}; low-score accepted: {len(low_score_photos)}")
    images_arr = np.stack(images) if images else np.zeros((0, STORE_HEIGHT, STORE_WIDTH), np.uint8)
    np.save(DATASET_DIR / "real_images.npy", images_arr)
    write_review_page(images, meta, photo_status, list(previous_skipped.values()), set(recovered_photos), session,
                      METER_DIR / "extraction-review.html")
    with (DATASET_DIR / "real_meta.jsonl").open("w", encoding="utf-8") as handle:
        for row in meta:
            handle.write(json.dumps(row) + "\n")
    (DATASET_DIR / "excluded-duplicates.json").write_text(json.dumps(duplicates, indent=2), encoding="utf-8")
    (DATASET_DIR / "skipped-extraction.json").write_text(json.dumps(skipped_extract, indent=2), encoding="utf-8")
    (DATASET_DIR / "skipped-unread.json").write_text(json.dumps(skipped_unread, indent=2), encoding="utf-8")
    (DATASET_DIR / "photo-status.json").write_text(json.dumps(photo_status, indent=2), encoding="utf-8")
    split = load_or_create_split([row["group"] for row in meta])

    folders: dict[str, dict] = {}

    def folder_stats(name: str) -> dict:
        folder = folder_of(name)
        stats = folders.get(folder)
        if stats is None:
            stats = {
                "map_entries": 0,
                "unread_or_unparsable": 0,
                "near_duplicates": 0,
                "extraction_skipped": {},
                "photos_used": 0,
                "cells": 0,
                "value_cells": 0,
                "font_styles": {"filled": 0, "hollow": 0},
            }
            folders[folder] = stats
        return stats

    for entry in rename_map["entries"]:
        folder_stats(entry["new"])["map_entries"] += 1
    for name in skipped_unread:
        folder_stats(name)["unread_or_unparsable"] += 1
    for item in duplicates:
        folder_stats(item["photo"])["near_duplicates"] += 1
    for item in skipped_extract:
        stats = folder_stats(item["photo"])
        reason = item.get("reason", "unknown")
        stats["extraction_skipped"][reason] = stats["extraction_skipped"].get(reason, 0) + 1
    for result in photo_status:
        stats = folder_stats(result["photo"])
        stats["photos_used"] += 1
        style = result.get("font_style")
        if style in stats["font_styles"]:
            stats["font_styles"][style] += 1
    for row in meta:
        stats = folder_stats(row["photo"])
        stats["cells"] += 1
        if row["field"] == "value":
            stats["value_cells"] += 1

    multi = rename_map.get("multiMeters", [])
    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "photos_total": len(rename_map["entries"]),
        "unread_or_unparsable": len(skipped_unread),
        "near_duplicates_excluded": len(duplicates),
        "extractable_photos": len(kept),
        "extraction_skipped": len(skipped_extract),
        "photos_used": len(photo_status),
        "cells": len(images),
        "value_cells": sum(1 for m in meta if m["field"] == "value"),
        "date_cells": sum(1 for m in meta if m["field"] == "date"),
        "time_cells": sum(1 for m in meta if m["field"] == "time"),
        "ampm_cells": sum(1 for m in meta if m["field"] == "ampm"),
        "font_styles": {s: sum(1 for st in photo_status if st.get("font_style") == s) for s in ("filled", "hollow")},
        "folders": folders,
        "recovery": {
            "previous_used_photos": len(previous_used),
            "previous_cells": previous_cell_count,
            "used_photos_now": len(used_now),
            "cells_now": len(images),
            "cells_added": len(images) - previous_cell_count,
            "recovered_photos": len(recovered_photos),
            "recovered_list": recovered_photos,
        },
        "rotations_used": {
            "count": len(rotations_used),
            "photos": rotations_used,
        },
        "low_score_accepted": {
            "count": len(low_score_photos),
            "photos": low_score_photos,
        },
        "value_score_distribution": {
            folder: {"buckets": score_buckets(scores), "sample_count": len(scores)}
            for folder, scores in sorted(score_lists.items())
        },
        "multi_meter": {
            "detected": len(multi),
            "split": sum(1 for m in multi if m.get("status") == "split"),
            "excluded": sum(1 for m in multi if m.get("status") == "excluded"),
            "photos": [
                {
                    "original": m.get("original"),
                    "status": m.get("status"),
                    "reason": m.get("reason"),
                    "crops": m.get("crops", []),
                }
                for m in multi
            ],
        },
    }
    (DATASET_DIR / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    for folder, stats in sorted(folders.items()):
        print(
            f"folder {folder}: entries {stats['map_entries']}, unread {stats['unread_or_unparsable']}, "
            f"near-duplicates {stats['near_duplicates']}, extraction-skipped {sum(stats['extraction_skipped'].values())} "
            f"{stats['extraction_skipped']}, used {stats['photos_used']}, cells {stats['cells']}, "
            f"value cells {stats['value_cells']}, fonts {stats['font_styles']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
