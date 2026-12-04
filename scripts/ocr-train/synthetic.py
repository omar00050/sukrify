"""Seeded, deterministic synthetic seven-segment digit-cell generator.

Renders both filled and hollow-outline segments with wide style variation and
photometric/geometric degradation, mirroring real glucose-meter LCD photos.

Usage:
  python synthetic.py --count 60000 --seed 2026
Writes training-data/meter/generated/synthetic_images.npy (uint8 N,96,64),
synthetic_labels.npy (int16) and meta.json.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from common import CLASSES, SEGMENTS, STORE_HEIGHT, STORE_WIDTH

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
GENERATED_DIR = REPO_ROOT / "training-data" / "meter" / "generated"
OUTPUT_DIR = SCRIPT_DIR / "output"

CW, CH = STORE_WIDTH, STORE_HEIGHT  # design cell size
SS = 3  # supersampling
CELL_W, CELL_H = CW * SS, CH * SS
STRIP_CELLS = 5

DIGITS = [str(d) for d in range(10)]
CLASS_WEIGHTS = {**{d: 1.0 for d in DIGITS}, "-": 0.18, "blank": 0.22, "H": 0.10, "I": 0.10, "L": 0.10, "O": 0.10, "AM": 0.08, "PM": 0.08}
WEIGHT_SUM = sum(CLASS_WEIGHTS.values())
CUM_WEIGHTS = np.cumsum([CLASS_WEIGHTS[name] for name in CLASSES]) / WEIGHT_SUM

BG_PALETTES = [
    (176, 190, 166), (160, 176, 160), (190, 198, 184), (150, 168, 160),
    (200, 204, 190), (168, 180, 150), (182, 186, 200), (176, 166, 148),
    (150, 162, 176), (204, 196, 170),
]
LIT_REFLECTIVE = [(30, 42, 34), (42, 46, 40), (24, 32, 28), (50, 50, 44), (36, 40, 48)]
BG_BACKLIT = [(28, 36, 32), (22, 28, 40), (38, 34, 26), (30, 30, 30)]
LIT_BACKLIT = [(150, 220, 160), (170, 230, 190), (230, 210, 140), (140, 200, 230), (235, 235, 220)]

FONT_CANDIDATES = [
    "C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf",
    "C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/segoeui.ttf",
]


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def horizontal_poly(xl: float, xr: float, cy: float, t: float) -> list[tuple[float, float]]:
    b = t / 2.0
    return [(xl, cy), (xl + b, cy - b), (xr - b, cy - b), (xr, cy), (xr - b, cy + b), (xl + b, cy + b)]


def vertical_poly(cx: float, yt: float, yb: float, t: float) -> list[tuple[float, float]]:
    b = t / 2.0
    return [(cx, yt), (cx + b, yt + b), (cx + b, yb - b), (cx, yb), (cx - b, yb - b), (cx - b, yt + b)]


def segment_polygons(x0, y0, x1, y1, t, gap) -> dict[str, list[tuple[float, float]]]:
    b = t / 2.0
    xm = (x0 + x1) / 2.0
    ym = (y0 + y1) / 2.0
    left, right = x0 + b, x1 - b
    top, bot = y0 + b, y1 - b
    span_l, span_r = x0 + t + gap, x1 - t - gap
    return {
        "a": horizontal_poly(span_l, span_r, top, t),
        "g": horizontal_poly(span_l, span_r, ym, t),
        "d": horizontal_poly(span_l, span_r, bot, t),
        "f": vertical_poly(left, y0 + t + gap, ym - b - gap, t),
        "b": vertical_poly(right, y0 + t + gap, ym - b - gap, t),
        "e": vertical_poly(left, ym + b + gap, y1 - t - gap, t),
        "c": vertical_poly(right, ym + b + gap, y1 - t - gap, t),
    }


def shrink_polygon(points, factor: float):
    cx = sum(p[0] for p in points) / len(points)
    cy = sum(p[1] for p in points) / len(points)
    return [(cx + (x - cx) * factor, cy + (y - cy) * factor) for x, y in points]


def draw_segments(draw: ImageDraw.ImageDraw, segs, polys, lit, bg, ghost, filled: bool, outline_w: float, double: bool):
    for name in "abcdefg":
        if name in segs:
            continue
        if ghost is not None:
            draw.polygon(polys[name], fill=ghost)
    for name in "abcdefg":
        if name not in segs:
            continue
        poly = polys[name]
        if filled:
            draw.polygon(poly, fill=lit)
        else:
            width = max(1, int(round(outline_w)))
            draw.polygon(poly, fill=bg, outline=lit, width=width)
            if double:
                inner = shrink_polygon(poly, 0.68)
                draw.polygon(inner, fill=bg, outline=lit, width=max(1, width - 1))


def render_text_indicator(draw: ImageDraw.ImageDraw, box, text: str, lit, bg, hollow: bool, rng):
    x0, y0, x1, y1 = box
    size = int((y1 - y0) * rng.uniform(0.55, 0.8))
    font = load_font(max(8, size))
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (x0 + x1 - tw) / 2 - bbox[0]
    ty = (y0 + y1 - th) / 2 - bbox[1]
    if hollow:
        draw.text((tx, ty), text, font=font, fill=bg, stroke_width=max(1, size // 16), stroke_fill=lit)
    else:
        draw.text((tx, ty), text, font=font, fill=lit)


def render_strip(target: str, rng: np.random.Generator) -> tuple[Image.Image, dict]:
    backlit = rng.random() < 0.35
    if backlit:
        bg = BG_BACKLIT[rng.integers(len(BG_BACKLIT))]
        lit = LIT_BACKLIT[rng.integers(len(LIT_BACKLIT))]
    else:
        bg = BG_PALETTES[rng.integers(len(BG_PALETTES))]
        lit = LIT_REFLECTIVE[rng.integers(len(LIT_REFLECTIVE))]
    filled = rng.random() < 0.55
    small = rng.random() < 0.45
    t_frac = rng.uniform(0.10, 0.16) if small else rng.uniform(0.075, 0.13)
    t = CW * t_frac
    gap = t * rng.uniform(0.03, 0.10)
    shear = rng.uniform(-0.07, 0.07)
    outline_w = t * SS * rng.uniform(0.20, 0.32)
    double = (not filled) and (rng.random() < 0.2)
    ghost_alpha = rng.uniform(0.03, 0.10) if rng.random() < 0.7 else 0.0
    ghost = tuple(int(bg[c] + (lit[c] - bg[c]) * ghost_alpha) for c in range(3))
    ghost = ghost if ghost_alpha > 0 else None

    width = CELL_W * STRIP_CELLS
    image = Image.new("RGB", (width, CELL_H), bg)
    draw = ImageDraw.Draw(image)
    if not backlit and rng.random() < 0.5:
        draw.rectangle([0, 0, width, CELL_H], fill=tuple(int(v * rng.uniform(0.97, 1.03)) for v in bg))

    neighbours = list(CLASSES)
    for cell in range(STRIP_CELLS):
        name = target if cell == STRIP_CELLS // 2 else neighbours[int(rng.integers(len(neighbours)))]
        if name in ("AM", "PM"):
            if rng.random() < 0.6 and cell != STRIP_CELLS // 2:
                name = "blank"
            else:
                box = (cell * CELL_W + CELL_W * 0.12, CELL_H * 0.30, (cell + 1) * CELL_W - CELL_W * 0.12, CELL_H * 0.70)
                render_text_indicator(draw, box, name, lit, bg, not filled, rng)
                continue
        mx = CW * rng.uniform(0.05, 0.10)
        my = CH * rng.uniform(0.02, 0.05)
        x0 = cell * CELL_W + mx * SS
        x1 = (cell + 1) * CELL_W - mx * SS
        y0 = my * SS
        y1 = CELL_H - my * SS
        polys = segment_polygons(x0, y0, x1, y1, t * SS, gap * SS)
        segs = SEGMENTS[name]
        if shear:
            ym = (y0 + y1) / 2
            shifted = {}
            for key, poly in polys.items():
                shifted[key] = [(x + shear * (y - ym), y) for x, y in poly]
            polys = shifted
        draw_segments(draw, segs, polys, lit, bg, ghost, filled, outline_w, double)
    style = {"filled": filled, "small": small, "t_frac": round(float(t_frac), 4), "backlit": backlit}
    return image, style


def crop_cell(image: Image.Image, rng: np.random.Generator) -> np.ndarray:
    left = 2 * CELL_W + int(rng.uniform(-0.07, 0.12) * CELL_W)
    right = 3 * CELL_W + int(rng.uniform(-0.07, 0.12) * CELL_W)
    top = int(rng.uniform(-0.05, 0.10) * CELL_H)
    bottom = CELL_H + int(rng.uniform(-0.05, 0.10) * CELL_H)
    crop = image.crop((left, top, right, bottom))
    rgb = np.asarray(crop, dtype=np.uint8)
    h, w = rgb.shape[:2]
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    angle = math.radians(rng.uniform(-3.0, 3.0))
    scale = rng.uniform(0.97, 1.03)
    cx, cy = w / 2, h / 2
    rotate = np.float32([[math.cos(angle), -math.sin(angle)], [math.sin(angle), math.cos(angle)]]) * scale
    dst = np.float32([(rotate @ (p - (cx, cy)) + (cx, cy)) for p in src])
    dst += rng.uniform(-0.025, 0.025, size=(4, 2)).astype(np.float32) * np.float32([w, h])
    matrix = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(rgb, matrix, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    return cv2.resize(warped, (CW, CH), interpolation=cv2.INTER_AREA)


def photometric(cell: np.ndarray, small: bool, rng: np.random.Generator) -> np.ndarray:
    img = cell.astype(np.float32)
    h, w = img.shape[:2]
    low = rng.uniform(0.84, 1.16, size=(6, 8, 1)).astype(np.float32)
    field = cv2.resize(low, (w, h), interpolation=cv2.INTER_CUBIC)
    if field.ndim == 2:
        field = field[..., None]
    img *= field
    theta = rng.uniform(0, 2 * math.pi)
    ramp = (np.cos(theta) * np.linspace(0, 1, w)[None, :, None] + np.sin(theta) * np.linspace(0, 1, h)[:, None, None] - 0.5)
    img += ramp * rng.uniform(8, 30)
    gains = rng.uniform(0.95, 1.05, size=3).astype(np.float32)
    img *= gains[None, None, :]
    gray = img @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    if rng.random() < 0.16:  # meter case / bezel strip at a random edge
        side = int(rng.integers(4))
        frac = rng.uniform(0.08, 0.18)
        shade = rng.uniform(0.35, 0.7)
        if side == 0:
            gray[: int(h * frac)] *= shade
        elif side == 1:
            gray[-int(h * frac):] *= shade
        elif side == 2:
            gray[:, : int(w * frac)] *= shade
        else:
            gray[:, -int(w * frac):] *= shade
    if rng.random() < 0.28:  # glare / reflection hotspot
        mask = np.zeros((h, w), np.float32)
        center = (int(rng.uniform(0, w)), int(rng.uniform(0, h)))
        axes = (int(rng.uniform(w * 0.15, w * 0.5)), int(rng.uniform(h * 0.1, h * 0.4)))
        cv2.ellipse(mask, center, axes, float(rng.uniform(0, 180)), 0, 360, 1.0, -1)
        mask = cv2.GaussianBlur(mask, (0, 0), sigmaX=w * 0.12)
        gray += mask * rng.uniform(20, 80)
    if rng.random() < 0.16:  # soft linear reflection streak
        streak = np.zeros((h, w), np.float32)
        x = int(rng.uniform(0, w))
        cv2.line(streak, (x, 0), (x + int(rng.uniform(-w * 0.2, w * 0.2)), h), 1.0, int(rng.uniform(2, 7)))
        streak = cv2.GaussianBlur(streak, (0, 0), sigmaX=w * 0.08)
        gray += streak * rng.uniform(10, 45)
    gray *= rng.uniform(0.82, 1.18)
    gray += rng.uniform(-12, 12)
    gamma = rng.uniform(0.82, 1.22)
    gray = np.clip(gray, 0, 255) / 255.0
    gray = (np.power(gray, gamma) * 255.0).astype(np.float32)
    contrast = rng.uniform(0.85, 1.15)
    gray = (gray - 128.0) * contrast + 128.0
    if rng.random() < 0.5:
        sigma = rng.uniform(0.3, 1.0) + (0.2 if small else 0.0)
        gray = cv2.GaussianBlur(gray, (0, 0), sigmaX=sigma)
    if rng.random() < 0.18:
        length = int(rng.uniform(2, 6))
        angle = rng.uniform(0, 180)
        kernel = np.zeros((length, length), np.float32)
        cx, cy = length // 2, length // 2
        dx, dy = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        cv2.line(kernel, (int(cx - dx * length / 2), int(cy - dy * length / 2)),
                 (int(cx + dx * length / 2), int(cy + dy * length / 2)), 1.0, 1)
        kernel /= max(1e-6, kernel.sum())
        gray = cv2.filter2D(gray, -1, kernel)
    noise_sigma = rng.uniform(0.4, 4.0) + (rng.uniform(0.4, 2.0) if small else 0)
    gray += rng.normal(0, noise_sigma, size=(h, w)).astype(np.float32)
    out = np.clip(gray, 0, 255).astype(np.uint8)
    if rng.random() < 0.35:
        quality = int(rng.uniform(45, 88))
        ok, encoded = cv2.imencode(".jpg", out, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        if ok:
            out = cv2.imdecode(encoded, cv2.IMREAD_GRAYSCALE)
    return out


def generate_one(index: int, seed: int) -> tuple[np.ndarray, int]:
    rng = np.random.default_rng([seed, index])
    class_index = int(np.searchsorted(CUM_WEIGHTS, rng.random(), side="right"))
    class_index = min(class_index, len(CLASSES) - 1)
    target = CLASSES[class_index]
    strip, style = render_strip(target, rng)
    cell = crop_cell(strip, rng)
    gray = photometric(cell, style["small"], rng)
    return gray, class_index


def generate_chunk(args: tuple[int, int, int]) -> tuple[int, np.ndarray, np.ndarray]:
    start, stop, seed = args
    images = np.empty((stop - start, STORE_HEIGHT, STORE_WIDTH), dtype=np.uint8)
    labels = np.empty((stop - start,), dtype=np.int16)
    for offset, index in enumerate(range(start, stop)):
        image, label = generate_one(index, seed)
        images[offset] = image
        labels[offset] = label
    return start, images, labels


def sample_sheet(images: np.ndarray, labels: np.ndarray, path: Path, rows: int = 6, cols: int = 10) -> None:
    tiles = []
    for i in range(min(rows * cols, len(images))):
        tile = cv2.cvtColor(images[i], cv2.COLOR_GRAY2BGR)
        tile = cv2.copyMakeBorder(tile, 18, 4, 4, 4, cv2.BORDER_CONSTANT, value=(24, 24, 24))
        cv2.putText(tile, CLASSES[int(labels[i])], (5, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (120, 230, 120), 1, cv2.LINE_AA)
        tiles.append(tile)
    grid = []
    for r in range(rows):
        row = tiles[r * cols : (r + 1) * cols]
        grid.append(np.hstack(row))
    sheet = np.vstack(grid)
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), sheet)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=60000)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--workers", type=int, default=0)
    args = parser.parse_args()

    GENERATED_DIR.mkdir(parents=True, exist_ok=True)
    workers = args.workers or min(8, os.cpu_count() or 1)
    chunk = 1000
    ranges = [(start, min(start + chunk, args.count), args.seed) for start in range(0, args.count, chunk)]
    images = np.empty((args.count, STORE_HEIGHT, STORE_WIDTH), dtype=np.uint8)
    labels = np.empty((args.count,), dtype=np.int16)
    started = time.time()
    done = 0
    if workers > 1:
        with ProcessPoolExecutor(max_workers=workers) as executor:
            for start, chunk_images, chunk_labels in executor.map(generate_chunk, ranges):
                images[start : start + len(chunk_labels)] = chunk_images
                labels[start : start + len(chunk_labels)] = chunk_labels
                done += len(chunk_labels)
                print(f"generated {done}/{args.count} ({time.time() - started:.0f}s)", flush=True)
    else:
        for span in ranges:
            start, chunk_images, chunk_labels = generate_chunk(span)
            images[start : start + len(chunk_labels)] = chunk_images
            labels[start : start + len(chunk_labels)] = chunk_labels
            done += len(chunk_labels)
            print(f"generated {done}/{args.count} ({time.time() - started:.0f}s)", flush=True)

    np.save(GENERATED_DIR / "synthetic_images.npy", images)
    np.save(GENERATED_DIR / "synthetic_labels.npy", labels)
    counts = {CLASSES[i]: int((labels == i).sum()) for i in range(len(CLASSES))}
    meta = {
        "seed": args.seed,
        "count": args.count,
        "classes": CLASSES,
        "class_counts": counts,
        "store_height": STORE_HEIGHT,
        "store_width": STORE_WIDTH,
        "generator": "synthetic.py",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }
    (GENERATED_DIR / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    sample_sheet(images, labels, OUTPUT_DIR / "synthetic-samples.png")
    print(f"saved {args.count} cells to {GENERATED_DIR}")
    print(f"class counts: {counts}")


if __name__ == "__main__":
    main()
