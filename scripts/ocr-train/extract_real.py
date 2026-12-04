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
import json
import math
import random
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

from common import CLASS_TO_INDEX, STORE_HEIGHT, STORE_WIDTH

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
METER_DIR = REPO_ROOT / "training-data" / "meter"
PHOTOS_DIR = METER_DIR / "photos"
RENAME_MAP = METER_DIR / "rename-map.json"
DATASET_DIR = METER_DIR / "dataset"
OUTPUT_DIR = SCRIPT_DIR / "output"

MAX_SIDE = 900
COARSE_SIDE = 340
SCORE_MIN = 0.5
SMALL_SCORE_MIN = 0.45
PHASH_MAX_DISTANCE = 8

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


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--save-debug", action="store_true")
    args = parser.parse_args()

    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    rename_map = json.loads(RENAME_MAP.read_text(encoding="utf-8"))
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
        entries.append({"new": name, "tokens": tokens, "original": entry["original"]})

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
        H, W = gray.shape
        value = value_text(tokens["value"])
        n_value = len([c for c in value if c.isdigit() or c in "HILO"])
        result = {"photo": name, "tokens": tokens, "value_cells": 0, "date_cells": 0, "time_cells": 0, "ampm_cells": 0}
        found = coarse_search(gray, value, 0.06 * H, 0.62 * H)
        box = refine(gray, found, text=value) if found else None
        if not box or box["score"] < SCORE_MIN:
            skipped_extract.append({"photo": name, "reason": "value_not_found", "score": round(box["score"], 3) if box else None})
            continue
        value_cells = cell_boxes(box)
        if len(value_cells) != n_value:
            skipped_extract.append({"photo": name, "reason": "value_count", "expected": n_value, "found": len(value_cells)})
            continue
        style, holes, density = font_style_metric(gray, box)
        result.update({"value_box": [round(v, 1) for v in (box["loc"][0], box["loc"][1], box["shape"][1], box["shape"][0])],
                       "value_score": round(box["score"], 3), "font_style": style,
                       "holes": holes, "stroke_density": round(density, 3)})
        cells = [(ch, bbox, "value") for ch, bbox in value_cells]
        ok = True

        if tokens["date"] and box is not None:
            month, day = tokens["date"].split("-")
            variants = [f"{month}-{day}"]
            if month.startswith("0") or day.startswith("0"):
                variants.append(f"{int(month)}-{int(day)}")
                variants.append(f"{int(month)}-{day}")
                variants.append(f"{month}-{int(day)}")
            best = None
            for text in variants:
                found_date = coarse_search(gray, text, 0.16 * box["height"], 0.7 * box["height"])
                cand = refine(gray, found_date, text=text) if found_date else None
                if cand and (best is None or cand["score"] > best[1]["score"]):
                    best = (text, cand)
            if best and best[1]["score"] >= SMALL_SCORE_MIN:
                date_cells = cell_boxes(best[1])
                if len(date_cells) == 4:
                    cells.extend((ch, bbox, "date") for ch, bbox in date_cells)
                    result["date_cells"] = 4
                    result["date_score"] = round(best[1]["score"], 3)
                else:
                    ok = False
                    result["date_reason"] = "count"
            else:
                ok = False
                result["date_reason"] = "not_found"

        if tokens["time"] and box is not None:
            hour, minute = tokens["time"].split("-")
            variants = [f"{hour}:{minute}"]
            if hour.startswith("0"):
                variants.append(f"{int(hour)}:{minute}")
            best = None
            for text in variants:
                found_time = coarse_search(gray, text, 0.16 * box["height"], 0.7 * box["height"])
                cand = refine(gray, found_time, text=text) if found_time else None
                if cand and (best is None or cand["score"] > best[1]["score"]):
                    best = (text, cand)
            if best and best[1]["score"] >= SMALL_SCORE_MIN:
                time_cells = cell_boxes(best[1])
                if len(time_cells) in (3, 4):
                    cells.extend((ch, bbox, "time") for ch, bbox in time_cells)
                    result["time_cells"] = len(time_cells)
                    result["time_score"] = round(best[1]["score"], 3)
                else:
                    ok = False
                    result["time_reason"] = "count"
            else:
                ok = False
                result["time_reason"] = "not_found"

        if tokens["ampm"] and box is not None:
            best = None
            search_h = None
            if result.get("time_cells"):
                time_box = cells[-result["time_cells"]][1] if result["time_cells"] else None
            ampm_text = tokens["ampm"]
            base = result.get("date_score", 0.5)
            heights = [0.10 * box["height"] * f for f in (1.0, 1.4, 1.9, 2.6, 3.4)]
            masks = [(render_text(ampm_text, max(8, int(round(h)))), [], {}, max(8, int(round(h))), 0.5, 0.6, ampm_text) for h in heights]
            dark, bright = ink_of(gray)
            found_ampm = search(gray, dark, bright, masks, heights, 0.0)
            if found_ampm and found_ampm[0] >= SMALL_SCORE_MIN:
                score, info = found_ampm
                x, y = info["loc"]
                ah, aw = info["shape"]
                cells.append((ampm_text, (x, y, x + aw, y + ah), "ampm"))
                result["ampm_cells"] = 1
                result["ampm_score"] = round(score, 3)
            else:
                ok = False
                result["ampm_reason"] = "not_found"

        expected_total = n_value + result["date_cells"] + result["time_cells"] + result["ampm_cells"]
        if not ok:
            skipped_extract.append({"photo": name, "reason": "field_not_found",
                                    "date": result.get("date_reason"), "time": result.get("time_reason"),
                                    "ampm": result.get("ampm_reason")})
            continue
        if len(cells) != expected_total:
            skipped_extract.append({"photo": name, "reason": "total_count", "expected": expected_total, "found": len(cells)})
            continue

        for ch, bbox, field in cells:
            if ch in CLASS_TO_INDEX:
                images.append(crop_cell(gray, bbox))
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
            vis = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
            x, y = box["loc"]
            th, tw = box["shape"]
            cv2.rectangle(vis, (int(x), int(y)), (int(x + tw), int(y + th)), (0, 255, 0), 2)
            for ch, bbox, field in cells:
                cv2.rectangle(vis, (bbox[0], bbox[1]), (bbox[2], bbox[3]), (0, 255, 255), 1)
            cv2.imwrite(str(OUTPUT_DIR / f"extract-{Path(name).stem}.png"), vis)
        if (index + 1) % 25 == 0:
            print(f"processed {index + 1}/{len(kept)} ({(time.time() - started):.0f}s), cells={len(images)}, skipped={len(skipped_extract)}", flush=True)

    print(f"done: {len(kept)} photos, {len(images)} cells, skipped extraction: {len(skipped_extract)}")
    images_arr = np.stack(images) if images else np.zeros((0, STORE_HEIGHT, STORE_WIDTH), np.uint8)
    np.save(DATASET_DIR / "real_images.npy", images_arr)
    with (DATASET_DIR / "real_meta.jsonl").open("w", encoding="utf-8") as handle:
        for row in meta:
            handle.write(json.dumps(row) + "\n")
    (DATASET_DIR / "excluded-duplicates.json").write_text(json.dumps(duplicates, indent=2), encoding="utf-8")
    (DATASET_DIR / "skipped-extraction.json").write_text(json.dumps(skipped_extract, indent=2), encoding="utf-8")
    (DATASET_DIR / "skipped-unread.json").write_text(json.dumps(skipped_unread, indent=2), encoding="utf-8")
    (DATASET_DIR / "photo-status.json").write_text(json.dumps(photo_status, indent=2), encoding="utf-8")
    split = load_or_create_split([row["group"] for row in meta])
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
    }
    (DATASET_DIR / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
