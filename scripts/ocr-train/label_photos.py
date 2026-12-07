"""Label and rename glucose-meter photos with the OpenCode Go vision model.

Model: glm-5.3-flash via the same Go chat-completions endpoint/headers the app uses.
Renames each photo to  value_MM-DD_hh-mmAM.ext  (unreadable fields become x,
unreadable values get an UNREAD_ prefix). Saves a rename map, is resumable,
and can generate the contact sheet.

The model is asked how many meters are visible. Photos with more than one
meter are split: each meter region (model-provided bounding box) is cropped
next to the original and named with its own reading; the original stays
unchanged and is never used as a training sample. Photos whose meters cannot
be separated cleanly are excluded and recorded under "multiMeters" in
rename-map.json. Renamed photos keep the subfolder they were found in.

Usage:
  python label_photos.py                 # label pending photos, then rename + contact sheet
  python label_photos.py --limit 5       # trial run on 5 photos
  python label_photos.py --rename-only   # only run the rename phase from saved progress
  python label_photos.py --sheet-only    # only regenerate the contact sheet
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import random
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from html import escape
from pathlib import Path, PurePosixPath

import requests
from PIL import Image, ImageOps

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
METER_DIR = REPO_ROOT / "training-data" / "meter"
PHOTOS_DIR = METER_DIR / "photos"
PROGRESS_PATH = METER_DIR / "labeling-progress.jsonl"
RENAME_MAP_PATH = METER_DIR / "rename-map.json"
USAGE_PATH = METER_DIR / "api-usage.json"
CONTACT_SHEET_PATH = METER_DIR / "contact-sheet.html"
OVERRIDES_PATH = METER_DIR / "label-overrides.json"

ENDPOINT = "https://opencode.ai/inference/go/openai/v1/chat/completions"
MODEL = "glm-5.3-flash"
USER_AGENT = "sukrify-ocr/1.0"
SESSION = "sukrify-ocr-train"
MAX_SIDE = 1280
JPEG_QUALITY = 85

PROMPT = (
    "You read seven-segment glucose meter LCD displays from photos. A photo may contain "
    "one or several glucose meters; count the meters first. Each display usually shows the "
    "date at the top-left, the time at the top-right (12-hour with AM/PM), and a large "
    "glucose value in the center. HI or LO may replace the value. "
    "Read only what is clearly visible. Never guess or infer digits. "
    'Return JSON only, no prose, no markdown, exactly in this shape: '
    '{"meter_count": 1, "separable": true, "assignments_clear": true, '
    '"meters": [{"position": "left" | "right" | "top" | "bottom" | "center" | "top-left" | '
    '"top-right" | "bottom-left" | "bottom-right", '
    '"bbox": [x0, y0, x1, y1], '
    '"value": number | "HI" | "LO" | null, "date": "MM-DD" | null, '
    '"time": "hh:mm" | null, "ampm": "AM" | "PM" | null, '
    '"value_readable": true | false, "date_readable": true | false, '
    '"time_readable": true | false, "ampm_readable": true | false}]}. '
    '"bbox" is four integers 0-1000, fractions of the image width/height, forming a tight '
    'box around that meter body including its screen. Return one element in "meters" per '
    'visible meter, each with that meter\'s own reading. '
    '"separable" is true only when every meter is fully visible and no meter overlaps or '
    'hides another meter\'s display. "assignments_clear" is true only when you are sure '
    'which reading belongs to which meter.'
)

DATE_RE = re.compile(r"^(\d{1,2})\s*[-/. ]\s*(\d{1,2})$")
TIME_RE = re.compile(r"^(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm)?$", re.IGNORECASE)


def load_env_keys() -> list[tuple[str, str]]:
    """Return [(label, key)] with OPENCODE_GO_API_KEY first, then numbered keys."""
    env_path = REPO_ROOT / ".env"
    values: dict[str, str] = {}
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, value = line.split("=", 1)
            name = name.strip()
            value = value.strip().strip('"').strip("'")
            values[name] = value
    keys: list[tuple[str, str]] = []
    base = values.get("OPENCODE_GO_API_KEY", "")
    if base:
        keys.append(("OPENCODE_GO_API_KEY", base))
    numbered: list[tuple[int, str, str]] = []
    for name, value in values.items():
        match = re.fullmatch(r"OPENCODE_GO_API_KEY_(\d+)", name)
        if match and value:
            numbered.append((int(match.group(1)), name, value))
    for _, name, value in sorted(numbered):
        keys.append((name, value))
    return keys


class KeyPool:
    """Hands out API keys in order; parks keys that hit a rate/usage limit."""

    def __init__(self, keys: list[tuple[str, str]], wait_budget_s: float = 1200.0):
        if not keys:
            raise SystemExit("No OPENCODE_GO_API_KEY found in .env")
        self.keys = keys
        self.lock = threading.Lock()
        self.limited_until: dict[str, float] = {}
        self.dead: set[str] = set()
        self.cursor = -1
        self.wait_budget = wait_budget_s
        self.usage = {label: {"requests": 0, "ok": 0, "rate_limited": 0, "errors": 0} for label, _ in keys}

    def merge_usage(self, previous: dict) -> None:
        with self.lock:
            for label in self.usage:
                if label in previous:
                    self.usage[label] = {**self.usage[label], **previous[label]}

    def acquire(self) -> tuple[str, str] | None:
        while True:
            with self.lock:
                now = time.time()
                for _ in range(len(self.keys)):
                    self.cursor = (self.cursor + 1) % len(self.keys)
                    label, key = self.keys[self.cursor]
                    if label in self.dead:
                        continue
                    until = self.limited_until.get(label, 0)
                    if until <= now:
                        self.usage[label]["requests"] += 1
                        return label, key
                alive = [l for l, _ in self.keys if l not in self.dead]
                if not alive:
                    return None
                wait = min(self.limited_until.get(l, 0) for l in alive) - now
                if self.wait_budget <= 0:
                    return None
            sleep_for = max(5.0, min(wait, 60.0))
            if sleep_for > self.wait_budget:
                sleep_for = self.wait_budget
            self.wait_budget -= sleep_for
            if self.wait_budget <= 0:
                return None
            time.sleep(sleep_for)

    def mark(self, label: str, outcome: str) -> None:
        with self.lock:
            if outcome in self.usage[label]:
                self.usage[label][outcome] += 1
            if outcome == "rate_limited":
                current = self.limited_until.get(label, 0) - time.time()
                cooldown = min(900.0, max(120.0, current * 2))
                self.limited_until[label] = time.time() + cooldown

    def mark_dead(self, label: str) -> None:
        with self.lock:
            self.dead.add(label)

    def snapshot(self) -> dict:
        with self.lock:
            return json.loads(json.dumps(self.usage))


def save_json_atomic(path: Path, payload) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def load_progress() -> dict[str, dict]:
    done: dict[str, dict] = {}
    if PROGRESS_PATH.exists():
        for line in PROGRESS_PATH.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue
            original = record.get("original")
            if not original:
                continue
            if record.get("answer") is not None:
                done[original] = record
            elif original not in done:
                done[original] = record  # remember errors, they get retried
    return done


def append_progress(record: dict, lock: threading.Lock) -> None:
    line = json.dumps(record, ensure_ascii=False)
    with lock:
        with PROGRESS_PATH.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")
            handle.flush()
            os.fsync(handle.fileno())


def encode_image_rotated(path: Path, rotation: int = 0) -> tuple[str, int, int]:
    with Image.open(path) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        image = rotate_pil(image, rotation)
        width, height = image.size
        scale = max(width, height) / MAX_SIDE
        if scale > 1:
            image = image.resize((max(1, round(width / scale)), max(1, round(height / scale))), Image.LANCZOS)
        enc_width, enc_height = image.size
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=JPEG_QUALITY)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii"), enc_width, enc_height


def encode_image(path: Path) -> tuple[str, int, int]:
    return encode_image_rotated(path, 0)


def extract_content(body: dict) -> str:
    choices = body.get("choices") or []
    if not choices:
        return ""
    content = (choices[0].get("message") or {}).get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(part.get("text", "") for part in content if isinstance(part, dict))
    return ""


def parse_answer(text: str) -> dict | None:
    trimmed = text.strip()
    trimmed = re.sub(r"^```(?:json)?\s*", "", trimmed, flags=re.IGNORECASE)
    trimmed = re.sub(r"\s*```$", "", trimmed)
    start, end = trimmed.find("{"), trimmed.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        parsed = json.loads(trimmed[start : end + 1])
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


def normalize_value(raw) -> str | None:
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, (int, float)):
        number = float(raw)
    elif isinstance(raw, str):
        text = raw.strip().upper()
        if text in ("HI", "LO"):
            return text
        if re.fullmatch(r"\d{1,3}(\.\d)?", text):
            number = float(text)
        else:
            return None
    else:
        return None
    if not (0 < number < 1000):
        return None
    if abs(number - round(number)) < 1e-9:
        return str(int(round(number)))
    return f"{number:.1f}"


def normalize_date(raw) -> str | None:
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    iso = re.fullmatch(r"\d{4}-(\d{1,2})-(\d{1,2})", text)
    if iso:
        month, day = int(iso.group(1)), int(iso.group(2))
    else:
        match = DATE_RE.match(text)
        if not match:
            return None
        month, day = int(match.group(1)), int(match.group(2))
    if not (1 <= month <= 12 and 1 <= day <= 31):
        return None
    return f"{month:02d}-{day:02d}"


def normalize_time(raw_time, raw_ampm) -> tuple[str | None, str | None]:
    """Return (HH-MM 12h, AM|PM) with None when unreadable."""
    if not isinstance(raw_time, str):
        return None, None
    match = TIME_RE.match(raw_time.strip())
    if not match:
        return None, None
    hour, minute = int(match.group(1)), int(match.group(2))
    inline_ampm = (match.group(3) or "").upper() or None
    ampm = inline_ampm
    if isinstance(raw_ampm, str):
        candidate = raw_ampm.strip().upper()
        if candidate in ("AM", "PM"):
            ampm = candidate
    if minute > 59 or hour > 23:
        return None, None
    if hour > 12:  # 24-hour clock: meridiem is unambiguous
        ampm = "PM" if ampm is None else ampm
        hour -= 12
    elif hour == 0:
        hour = 12
        ampm = "AM" if ampm is None else ampm
    if hour == 12 and ampm is None and match.group(1).isdigit() and int(match.group(1)) == 0:
        ampm = "AM"
    return f"{hour:02d}-{minute:02d}", ampm


def build_tokens(answer: dict) -> dict:
    value = normalize_value(answer.get("value"))
    date = normalize_date(answer.get("date"))
    time_token, ampm = normalize_time(answer.get("time"), answer.get("ampm"))
    return {"value": value, "date": date, "time": time_token, "ampm": ampm}


def load_overrides() -> dict:
    """Manual label corrections: {"<photo file name>": {"value": ..., "date": ...}}."""
    if not OVERRIDES_PATH.exists():
        return {}
    try:
        payload = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        print(f"! {OVERRIDES_PATH} is not valid JSON; ignoring overrides")
        return {}
    return payload if isinstance(payload, dict) else {}


def overrides_lookup(overrides: dict) -> dict:
    return {
        str(key).replace("\\", "/").strip().lower(): value
        for key, value in overrides.items()
        if isinstance(value, dict)
    }


def apply_override(tokens: dict, lookup: dict, keys: list[str]) -> tuple[dict, bool]:
    """Return (tokens, applied). Keys may be a relative path or a bare file name."""
    if not lookup:
        return tokens, False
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


def rotate_pil(image: Image.Image, rotation: int) -> Image.Image:
    if rotation % 360 == 0:
        return image
    return image.rotate(-rotation, expand=True)


def normalize_bbox(raw, enc_width: int, enc_height: int) -> list[float] | None:
    """Return [x0, y0, x1, y1] as fractions 0-1000 of the image, or None."""
    if not isinstance(raw, (list, tuple)) or len(raw) != 4:
        return None
    try:
        values = [float(v) for v in raw]
    except (TypeError, ValueError):
        return None
    if min(values) < 0:
        return None
    if max(values) <= 1.5:
        values = [v * 1000.0 for v in values]
    elif max(values) > 1000.0:
        if enc_width <= 0 or enc_height <= 0:
            return None
        values = [values[0] / enc_width * 1000.0, values[1] / enc_height * 1000.0,
                  values[2] / enc_width * 1000.0, values[3] / enc_height * 1000.0]
    x0, y0, x1, y1 = values
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    x0, y0 = max(0.0, x0), max(0.0, y0)
    x1, y1 = min(1000.0, x1), min(1000.0, y1)
    if x1 - x0 < 20 or y1 - y0 < 20:
        return None
    return [round(v, 1) for v in (x0, y0, x1, y1)]


def bbox_iou(a: list[float], b: list[float]) -> float:
    inter_x0 = max(a[0], b[0])
    inter_y0 = max(a[1], b[1])
    inter_x1 = min(a[2], b[2])
    inter_y1 = min(a[3], b[3])
    inter = max(0.0, inter_x1 - inter_x0) * max(0.0, inter_y1 - inter_y0)
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0 else 1.0


def normalize_meters(answer: dict, enc_width: int, enc_height: int) -> tuple[list[dict], str, str | None]:
    """Return (meters, split_status, exclude_reason).

    split_status: "single" (one meter, normal rename), "split" (several meters,
    crop each), or "excluded" (multi-meter photo that cannot be separated; the
    original is kept unchanged and never used as a training sample).
    """
    raw = answer.get("meters")
    declared = answer.get("meter_count")
    try:
        declared = int(declared) if declared is not None else None
    except (TypeError, ValueError):
        declared = None
    meters: list[dict] = []
    if isinstance(raw, list) and raw:
        for item in raw:
            if not isinstance(item, dict):
                continue
            meters.append({
                "position": item.get("position") if isinstance(item.get("position"), str) else None,
                "bbox": normalize_bbox(item.get("bbox"), enc_width, enc_height),
                "tokens": build_tokens(item),
            })
    if not meters and any(key in answer for key in ("value", "date", "time", "ampm")):
        meters = [{"position": None, "bbox": None, "tokens": build_tokens(answer)}]
    if not meters:
        return [], "single", None
    if len(meters) == 1:
        if declared is not None and declared > 1:
            return meters, "excluded", "inconsistent_meter_count"
        return meters, "single", None
    if answer.get("separable") is False:
        return meters, "excluded", "not_separable"
    if answer.get("assignments_clear") is False:
        return meters, "excluded", "unclear_assignment"
    if any(meter["bbox"] is None for meter in meters):
        return meters, "excluded", "bbox_missing"
    for i in range(len(meters)):
        for j in range(i + 1, len(meters)):
            if bbox_iou(meters[i]["bbox"], meters[j]["bbox"]) > 0.25:
                return meters, "excluded", "bbox_overlap"
    if not any(meter["tokens"].get("value") for meter in meters):
        return meters, "excluded", "no_readable_value"
    return meters, "split", None


def request_answer(key: str, data_url: str, timeout: tuple[float, float]) -> tuple[int, str]:
    body = {
        "model": MODEL,
        "temperature": 0,
        "max_tokens": 800,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            }
        ],
    }
    response = requests.post(
        ENDPOINT,
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
            "x-opencode-session": SESSION,
        },
        json=body,
        timeout=timeout,
    )
    return response.status_code, response.text


LIMIT_HINTS = ("rate limit", "rate-limit", "usage limit", "quota", "too many requests", "limit exceeded")


def is_rate_limited(status: int, text: str) -> bool:
    if status in (429, 402):
        return True
    lowered = text.lower()
    return status >= 400 and any(hint in lowered for hint in LIMIT_HINTS)


def request_parsed(data_url: str, pool: KeyPool) -> tuple[dict | None, str, str | None]:
    """Ask the model once (with key/transient retries); return (answer, key_label, error)."""
    last_error = "unknown"
    parse_failures = 0
    transient = 0
    while True:
        entry = pool.acquire()
        if entry is None:
            return None, "", "all_keys_dead"
        label, key = entry
        try:
            status, text = request_answer(key, data_url, (15, 120))
        except requests.RequestException as error:
            pool.mark(label, "errors")
            last_error = f"network: {error.__class__.__name__}"
            transient += 1
            if transient > 2:
                return None, label, last_error
            time.sleep(1.5 * transient)
            continue
        if status == 200:
            payload = json.loads(text)
            answer = parse_answer(extract_content(payload))
            if answer is not None:
                pool.mark(label, "ok")
                return answer, label, None
            pool.mark(label, "errors")
            last_error = "unparseable_answer"
            parse_failures += 1
            if parse_failures > 2:
                return None, label, last_error
            continue
        if is_rate_limited(status, text):
            pool.mark(label, "rate_limited")
            last_error = f"rate_limited_{status}"
            continue
        if status in (401, 403):
            pool.mark_dead(label)
            pool.mark(label, "errors")
            last_error = f"auth_{status}"
            continue
        pool.mark(label, "errors")
        last_error = f"http_{status}"
        transient += 1
        if transient > 2:
            return None, label, last_error
        time.sleep(2.0 * transient)


def label_one(relative: str, pool: KeyPool) -> dict:
    path = PHOTOS_DIR / relative
    started = time.time()
    try:
        data_url, enc_width, enc_height = encode_image(path)
    except Exception as error:  # noqa: BLE001 - record and continue
        return {"original": relative, "answer": None, "error": f"image_error: {error}", "seconds": 0.0}
    answer, key_label, error = request_parsed(data_url, pool)
    if answer is None:
        return {"original": relative, "answer": None, "error": error, "seconds": time.time() - started}
    meters, split_status, exclude_reason = normalize_meters(answer, enc_width, enc_height)
    primary = next((m for m in meters if m["tokens"].get("value")), meters[0] if meters else {"tokens": {}})
    return {
        "original": relative,
        "answer": answer,
        "tokens": primary["tokens"],
        "meters": meters,
        "meter_count": answer.get("meter_count"),
        "split_status": split_status,
        "exclude_reason": exclude_reason,
        "rotation": 0,
        "key": key_label,
        "seconds": round(time.time() - started, 2),
        "model": MODEL,
        "at": datetime.now(timezone.utc).isoformat(),
    }


ROTATION_CHOICES = (90, 180, 270)


def answer_score(answer: dict) -> int:
    meters = answer.get("meters")
    items = [m for m in meters if isinstance(m, dict)] if isinstance(meters, list) and meters else [answer]
    score = 0
    for item in items:
        if normalize_value(item.get("value")):
            score += 100
        if normalize_date(item.get("date")):
            score += 10
        time_token, ampm = normalize_time(item.get("time"), item.get("ampm"))
        if time_token:
            score += 10
        if ampm:
            score += 5
    return score


def relabel_one(relative: str, existing_value: str | None, pool: KeyPool) -> dict:
    """Probe the non-upright rotations; used to recover UNREAD photos and verify labels.

    A photo that had no readable value is only recovered when at least two of
    the three rotated reads agree on the value; a single rotated read can be a
    rotated-appearance transcription (e.g. 105 read as 501). Photos that
    already had a label are only verified, never relabeled.
    """
    path = PHOTOS_DIR / relative
    started = time.time()
    readings = []
    try:
        for rotation in ROTATION_CHOICES:
            data_url, enc_width, enc_height = encode_image_rotated(path, rotation)
            answer, key_label, error = request_parsed(data_url, pool)
            if answer is None:
                readings.append({"rotation": rotation, "error": error or "no_answer", "value": None, "score": 0})
                continue
            meters, split_status, exclude_reason = normalize_meters(answer, enc_width, enc_height)
            primary = next((m for m in meters if m["tokens"].get("value")), meters[0] if meters else {"tokens": {}})
            readings.append({
                "rotation": rotation,
                "answer": answer,
                "meters": meters,
                "split_status": split_status,
                "exclude_reason": exclude_reason,
                "tokens": primary["tokens"],
                "value": primary["tokens"].get("value"),
                "score": answer_score(answer),
                "key": key_label,
            })
    except Exception as error:  # noqa: BLE001 - record and continue
        return {"original": relative, "answer": None, "error": f"image_error: {error}",
                "seconds": 0.0, "relabel": True, "action": "none"}
    attempts = []
    for reading in readings:
        item = {"rotation": reading["rotation"], "value": reading.get("value"), "score": reading.get("score", 0)}
        if reading.get("error"):
            item["error"] = reading["error"]
        attempts.append(item)
    values = [reading["value"] for reading in readings if reading.get("value")]
    counts: dict[str, int] = {}
    for value in values:
        counts[value] = counts.get(value, 0) + 1
    consensus = max(counts, key=counts.get) if counts else None
    consensus_count = counts.get(consensus, 0) if consensus else 0

    def result(action: str, reason: str | None = None, chosen: dict | None = None) -> dict:
        payload = {
            "original": relative,
            "relabel": True,
            "action": action,
            "attempts": attempts,
            "previous_value": existing_value,
            "seconds": round(time.time() - started, 2),
            "model": MODEL,
            "at": datetime.now(timezone.utc).isoformat(),
        }
        if chosen is not None:
            payload.update({
                "answer": chosen["answer"],
                "tokens": chosen["tokens"],
                "meters": chosen["meters"],
                "split_status": chosen["split_status"],
                "exclude_reason": chosen["exclude_reason"],
                "rotation": chosen["rotation"],
                "key": chosen["key"],
            })
        else:
            payload["answer"] = None
            payload["error"] = reason or "no_value_any_rotation"
            payload["rotation"] = None
        return payload

    if existing_value is None:
        if consensus is not None and consensus_count >= 2:
            chosen = max((r for r in readings if r.get("value") == consensus), key=lambda r: r.get("score", 0))
            return result("recovered", chosen=chosen)
        return result("none", reason="no_consensus" if values else "no_value_any_rotation")
    matching = [r for r in readings if r.get("value") == existing_value]
    if matching:
        return result("value_confirmed", chosen=max(matching, key=lambda r: r.get("score", 0)))
    if values:
        return result("value_mismatch", chosen=max((r for r in readings if r.get("value")),
                                                   key=lambda r: r.get("score", 0)))
    return result("none", reason="no_value_any_rotation")


def list_photos() -> list[str]:
    already_renamed: set[str] = set()
    if RENAME_MAP_PATH.exists():
        try:
            existing_map = json.loads(RENAME_MAP_PATH.read_text(encoding="utf-8"))
            already_renamed = {entry["new"] for entry in existing_map.get("entries", [])}
        except (json.JSONDecodeError, KeyError):
            already_renamed = set()
    return sorted(
        p.relative_to(PHOTOS_DIR).as_posix()
        for p in PHOTOS_DIR.rglob("*")
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png")
        and p.relative_to(PHOTOS_DIR).as_posix() not in already_renamed
    )


def sanitize_value_token(value: str | None) -> str:
    if not value:
        return "UNREAD"
    return value


def desired_filename(record: dict, original: str, taken: set[str]) -> str:
    tokens = record.get("tokens") or {}
    value = sanitize_value_token(tokens.get("value"))
    date = tokens.get("date") or "x"
    time_token = tokens.get("time") or "x"
    ampm = tokens.get("ampm") or "x"
    time_field = time_token if time_token == "x" else f"{time_token}{ampm}"
    extension = Path(original).suffix
    parent = PurePosixPath(original).parent
    prefix = "" if parent.as_posix() in ("", ".") else f"{parent.as_posix()}/"

    def compose(stem: str) -> str:
        return f"{prefix}{stem}{extension}"

    if value == "UNREAD":
        stem = f"UNREAD_{Path(original).stem}"
    else:
        stem = f"{value}_{date}_{time_field}"
    candidate = compose(stem)
    if candidate.lower() in {name.lower() for name in taken}:
        counter = 2
        while compose(f"{stem}-{counter}").lower() in {name.lower() for name in taken}:
            counter += 1
        candidate = compose(f"{stem}-{counter}")
    return candidate


def build_rename_map(progress: dict[str, dict], previous_map: dict | None = None,
                     overrides: dict | None = None) -> dict:
    entries = []
    multi: list[dict] = []
    previous_new = {}
    if previous_map:
        for entry in previous_map.get("entries", []):
            previous_new[entry["original"]] = entry["new"]
    # Reserve every name currently on disk; a recovered photo processed early
    # must not take a name that a later entry still holds.
    taken: set[str] = set(previous_new.values())
    lookup = overrides_lookup(overrides or {})
    for original in sorted(progress):
        record = progress[original]
        if record.get("answer") is None:
            continue
        status = record.get("split_status") or "single"
        meters = record.get("meters") or []
        rotation = int(record.get("rotation") or 0)
        if status == "split":
            crops = []
            for index, meter in enumerate(meters):
                tokens = meter.get("tokens") or {}
                if not tokens.get("value"):
                    continue
                crop_key = f"{original}#meter{index + 1}"
                taken.discard(previous_new.get(crop_key, ""))
                new_name = desired_filename({"tokens": tokens}, original, taken)
                taken.add(new_name)
                entries.append(
                    {
                        "original": crop_key,
                        "new": new_name,
                        "kind": "crop",
                        "source": original,
                        "meter": index + 1,
                        "position": meter.get("position"),
                        "bbox_norm": meter.get("bbox"),
                        "rotation": rotation,
                        "tokens": tokens,
                        "answer": record.get("answer"),
                        "key": record.get("key"),
                        "model": record.get("model"),
                        "at": record.get("at"),
                    }
                )
                crops.append(new_name)
            multi.append(
                {
                    "original": original,
                    "status": "split",
                    "meter_count": record.get("meter_count"),
                    "crops": crops,
                    "meters": meters,
                }
            )
            continue
        if status == "excluded":
            multi.append(
                {
                    "original": original,
                    "status": "excluded",
                    "reason": record.get("exclude_reason"),
                    "meter_count": record.get("meter_count"),
                    "meters": meters,
                }
            )
            continue
        tokens = dict(record.get("tokens") or (meters[0]["tokens"] if meters else {}))
        tokens, overridden = apply_override(
            tokens, lookup, [str(original), previous_new.get(original, "")]
        )
        taken.discard(previous_new.get(original, ""))
        new_name = desired_filename({"tokens": tokens}, original, taken)
        taken.add(new_name)
        entries.append(
            {
                "original": original,
                "new": new_name,
                "kind": "photo",
                "answer": record.get("answer"),
                "tokens": tokens,
                "rotation": rotation,
                "override": overridden or bool(record.get("manual_override")),
                "key": record.get("key"),
                "model": record.get("model"),
                "at": record.get("at"),
            }
        )
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "photos_root": "training-data/meter/photos",
        "model": MODEL,
        "entries": entries,
        "multiMeters": multi,
    }


def materialize_multi_crops(rename_map: dict) -> tuple[int, int]:
    """Write the crop files for split multi-meter photos at their final names."""
    written = 0
    skipped = 0
    for entry in rename_map.get("entries", []):
        if entry.get("kind") != "crop":
            continue
        source = PHOTOS_DIR / str(entry.get("source", ""))
        target = PHOTOS_DIR / entry["new"]
        bbox = entry.get("bbox_norm")
        if not source.is_file() or not bbox:
            skipped += 1
            continue
        with Image.open(source) as image:
            image = ImageOps.exif_transpose(image).convert("RGB")
            image = rotate_pil(image, int(entry.get("rotation") or 0))
            width, height = image.size
            x0 = max(0.0, bbox[0] / 1000.0 * width)
            y0 = max(0.0, bbox[1] / 1000.0 * height)
            x1 = min(float(width), bbox[2] / 1000.0 * width)
            y1 = min(float(height), bbox[3] / 1000.0 * height)
            margin_x, margin_y = (x1 - x0) * 0.05, (y1 - y0) * 0.05
            x0, y0 = int(max(0.0, x0 - margin_x)), int(max(0.0, y0 - margin_y))
            x1, y1 = int(min(float(width), x1 + margin_x)), int(min(float(height), y1 + margin_y))
            if x1 - x0 < 32 or y1 - y0 < 32:
                skipped += 1
                continue
            crop = image.crop((x0, y0, x1, y1))
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(target.name + ".tmp")
        if target.suffix.lower() in (".jpg", ".jpeg"):
            crop.save(tmp, format="JPEG", quality=92)
        else:
            crop.save(tmp, format="PNG")
        os.replace(tmp, target)
        written += 1
    return written, skipped


def apply_renames(rename_map: dict, previous_map: dict | None = None) -> tuple[int, int, int]:
    """Rename originals to their new names; also migrate files renamed in a previous run."""
    previous_new = {}
    if previous_map:
        for entry in previous_map.get("entries", []):
            previous_new[entry["original"]] = entry["new"]
    renamed = 0
    migrated = 0
    missing = 0
    for entry in rename_map["entries"]:
        original = PHOTOS_DIR / entry["original"]
        new = PHOTOS_DIR / entry["new"]
        if entry.get("kind") == "crop":
            if new.is_file():
                renamed += 1
            else:
                missing += 1
                print(f"  ! crop missing: {entry['new']}")
            continue
        if original.exists() and not new.exists():
            original.rename(new)
            renamed += 1
        elif new.exists():
            renamed += 1
        else:
            old_new = previous_new.get(entry["original"])
            if old_new and old_new != entry["new"] and (PHOTOS_DIR / old_new).is_file():
                new.parent.mkdir(parents=True, exist_ok=True)
                os.replace(PHOTOS_DIR / old_new, new)
                migrated += 1
                continue
            missing += 1
            print(f"  ! cannot rename {entry['original']} -> {entry['new']} (original missing)")
    return renamed, migrated, missing


def generate_contact_sheet(rename_map: dict, count: int = 50) -> None:
    entries = [
        e for e in rename_map["entries"]
        if e.get("tokens", {}).get("value") and (PHOTOS_DIR / e["new"]).is_file()
    ]
    new_batch = [e for e in entries if "/" in str(e.get("original", ""))]
    pool = new_batch if new_batch else entries
    sample = random.Random(42).sample(pool, min(count, len(pool)))
    scope = "new batches" if new_batch else "all renamed photos"
    cards = []
    for entry in sample:
        src = "../meter/photos/" + entry["new"]
        caption = escape(entry["new"])
        cards.append(
            f'<figure><img src="{escape(src, quote=True)}" alt="{caption}" loading="lazy">'
            f"<figcaption>{caption}</figcaption></figure>"
        )
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Sukrify label check: 50 random renamed photos ({scope})</title>
<style>
body {{ font-family: system-ui, sans-serif; background: #111; color: #eee; margin: 24px; }}
h1 {{ font-size: 18px; font-weight: 600; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }}
figure {{ margin: 0; background: #1c1c1c; border-radius: 10px; overflow: hidden; }}
img {{ width: 100%; height: 150px; object-fit: contain; background: #000; display: block; }}
figcaption {{ font-size: 11px; padding: 6px 8px; word-break: break-all; color: #9ee7a8; }}
</style></head><body>
<h1>Sukrify label check: 50 random renamed photos ({len(sample)}, {scope})</h1>
<p>Filenames encode value_MM-DD_hh-mmAM. x = unreadable field. Source folder is part of the path.</p>
<div class="grid">
{chr(10).join(cards)}
</div></body></html>
"""
    CONTACT_SHEET_PATH.write_text(html, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0, help="label at most N pending photos")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--wait-budget-min", type=float, default=20.0)
    parser.add_argument("--rename-only", action="store_true")
    parser.add_argument("--no-rename", action="store_true")
    parser.add_argument("--sheet-only", action="store_true")
    parser.add_argument("--no-sheet", action="store_true")
    parser.add_argument("--relabel-file", default=None,
                        help="JSON list of current photo paths to re-probe at 90/180/270 "
                             "(UNREAD photos and photos whose value was not found)")
    args = parser.parse_args()

    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)

    if args.sheet_only:
        rename_map = json.loads(RENAME_MAP_PATH.read_text(encoding="utf-8"))
        generate_contact_sheet(rename_map)
        print(f"contact sheet written: {CONTACT_SHEET_PATH}")
        return 0

    previous_map = None
    if RENAME_MAP_PATH.exists():
        try:
            previous_map = json.loads(RENAME_MAP_PATH.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            previous_map = None
    overrides = load_overrides()

    if args.relabel_file:
        candidates = json.loads(Path(args.relabel_file).read_text(encoding="utf-8"))
        new_to_entry = {e["new"]: e for e in (previous_map or {}).get("entries", [])}
        progress = load_progress()
        tasks = []
        for relative in candidates:
            entry = new_to_entry.get(relative)
            original = entry["original"] if entry else relative
            existing = None
            if entry and entry.get("tokens"):
                existing = entry["tokens"].get("value")
            elif progress.get(original, {}).get("tokens"):
                existing = progress[original]["tokens"].get("value")
            tasks.append((relative, original, existing))
        keys = load_env_keys()
        pool = KeyPool(keys, wait_budget_s=args.wait_budget_min * 60.0)
        if USAGE_PATH.exists():
            pool.merge_usage(json.loads(USAGE_PATH.read_text(encoding="utf-8")))
        progress_lock = threading.Lock()
        counts = {"recovered": 0, "value_confirmed": 0, "value_mismatch": 0, "none": 0, "failed": 0}
        recovered, mismatches, no_consensus = [], [], []
        done_count = 0
        started = time.time()
        try:
            with ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
                futures = {}
                for relative, original, existing in tasks:
                    futures[executor.submit(relabel_one, relative, existing, pool)] = (relative, original, existing)
                for future in as_completed(futures):
                    relative, original, existing = futures[future]
                    record = future.result()
                    record["original"] = original
                    record["photo_file"] = relative
                    action = record.get("action") or ("failed" if record.get("answer") is None else "none")
                    if action == "recovered":
                        append_progress(record, progress_lock)
                        recovered.append({
                            "photo": relative,
                            "new_value": (record.get("tokens") or {}).get("value"),
                            "rotation": record.get("rotation"),
                        })
                    elif action == "value_mismatch":
                        mismatches.append({
                            "photo": relative,
                            "label": existing,
                            "read": (record.get("tokens") or {}).get("value"),
                            "rotation": record.get("rotation"),
                        })
                    elif action == "none" and record.get("error") == "no_consensus":
                        no_consensus.append({
                            "photo": relative,
                            "reads": record.get("attempts"),
                        })
                    counts[action if action in counts else "none"] += 1
                    done_count += 1
                    print(f"[{done_count}/{len(tasks)}] {relative}: {action} "
                          f"(label {existing} -> read {(record.get('tokens') or {}).get('value')}, "
                          f"rotation {record.get('rotation')})")
                    if done_count % 20 == 0:
                        save_json_atomic(USAGE_PATH, pool.snapshot())
        except KeyboardInterrupt:
            print("interrupted; progress saved")
        finally:
            save_json_atomic(USAGE_PATH, pool.snapshot())
        elapsed = time.time() - started
        print(f"relabel probe done in {elapsed:.0f}s: {counts}")
        report = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "candidates": len(tasks),
            "counts": counts,
            "recovered": recovered,
            "mismatches": mismatches,
            "no_consensus": no_consensus,
        }
        save_json_atomic(METER_DIR / "relabel-report.json", report)
        print(f"relabel report: {METER_DIR / 'relabel-report.json'}")
        rename_map = build_rename_map(load_progress(), previous_map, overrides)
    elif args.rename_only:
        rename_map = build_rename_map(load_progress(), previous_map, overrides)
    else:
        progress = load_progress()
        photos = list_photos()
        pending = [p for p in photos if progress.get(p, {}).get("answer") is None]
        print(f"photos: {len(photos)}, labeled: {len(photos) - len(pending)}, pending: {len(pending)}")
        if args.limit:
            pending = pending[: args.limit]
        keys = load_env_keys()
        pool = KeyPool(keys, wait_budget_s=args.wait_budget_min * 60.0)
        if USAGE_PATH.exists():
            pool.merge_usage(json.loads(USAGE_PATH.read_text(encoding="utf-8")))
        progress_lock = threading.Lock()
        done_count = 0
        failed = 0
        started = time.time()
        try:
            with ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
                futures = {executor.submit(label_one, rel, pool): rel for rel in pending}
                for future in as_completed(futures):
                    record = future.result()
                    append_progress(record, progress_lock)
                    done_count += 1
                    if record.get("answer") is None:
                        failed += 1
                        print(f"[{done_count}/{len(pending)}] FAILED {record['original']}: {record.get('error')}")
                    else:
                        tokens = record.get("tokens") or {}
                        value = tokens.get("value") or "UNREAD"
                        status = record.get("split_status") or "single"
                        multi_note = ""
                        if status != "single":
                            multi_note = f" [multi x{len(record.get('meters') or [])}: {status}" + (
                                f"/{record.get('exclude_reason')}" if record.get("exclude_reason") else ""
                            ) + "]"
                        print(
                            f"[{done_count}/{len(pending)}] {record['original']} -> "
                            f"{value}_{tokens.get('date') or 'x'}_{(tokens.get('time') or 'x')}"
                            f"{tokens.get('ampm') or 'x'} ({record.get('seconds')}s, {record.get('key')}){multi_note}"
                        )
                    if done_count % 20 == 0:
                        save_json_atomic(USAGE_PATH, pool.snapshot())
        except KeyboardInterrupt:
            print("interrupted; progress saved")
        finally:
            save_json_atomic(USAGE_PATH, pool.snapshot())
        elapsed = time.time() - started
        print(f"labeled {done_count - failed}/{done_count} in {elapsed:.0f}s; failures: {failed}")

        rename_map = build_rename_map(load_progress(), previous_map, overrides)

    crop_written, crop_skipped = materialize_multi_crops(rename_map)
    if crop_written or crop_skipped:
        print(f"multi-meter crops written: {crop_written}, skipped: {crop_skipped}")
    save_json_atomic(RENAME_MAP_PATH, rename_map)
    multi = rename_map.get("multiMeters", [])
    if multi:
        split_n = sum(1 for m in multi if m.get("status") == "split")
        excluded_n = sum(1 for m in multi if m.get("status") == "excluded")
        print(f"multi-meter photos: {len(multi)} (split {split_n}, excluded {excluded_n})")
    print(f"rename map written: {RENAME_MAP_PATH} ({len(rename_map['entries'])} entries)")

    if not args.no_rename:
        renamed, migrated, missing = apply_renames(rename_map, previous_map)
        print(f"renamed/verified: {renamed}, migrated: {migrated}, missing: {missing}")

    if not args.no_sheet:
        generate_contact_sheet(rename_map)
        print(f"contact sheet written: {CONTACT_SHEET_PATH}")

    unread = sum(1 for e in rename_map["entries"] if str(e["new"]).split("/")[-1].startswith("UNREAD_"))
    print(f"entries: {len(rename_map['entries'])}, UNREAD: {unread}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
