"""Label and rename glucose-meter photos with the OpenCode Go vision model.

Model: glm-5.3-flash via the same Go chat-completions endpoint/headers the app uses.
Renames each photo to  value_MM-DD_hh-mmAM.ext  (unreadable fields become x,
unreadable values get an UNREAD_ prefix). Saves a rename map, is resumable,
and can generate the contact sheet.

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
from pathlib import Path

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

ENDPOINT = "https://opencode.ai/inference/go/openai/v1/chat/completions"
MODEL = "glm-5.3-flash"
USER_AGENT = "sukrify-ocr/1.0"
SESSION = "sukrify-ocr-train"
MAX_SIDE = 1280
JPEG_QUALITY = 85

PROMPT = (
    "You read seven-segment glucose meter LCD displays from photos. "
    "The display usually shows the date at the top-left, the time at the top-right "
    "(12-hour with AM/PM), and a large glucose value in the center. HI or LO may replace the value. "
    "Read only what is clearly visible. Never guess or infer digits. "
    'Return JSON only, no prose, no markdown, exactly in this shape: '
    '{"value": number | "HI" | "LO" | null, "date": "MM-DD" | null, '
    '"time": "hh:mm" | null, "ampm": "AM" | "PM" | null, '
    '"value_readable": true | false, "date_readable": true | false, '
    '"time_readable": true | false, "ampm_readable": true | false}'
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


def encode_image(path: Path) -> str:
    with Image.open(path) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        width, height = image.size
        scale = max(width, height) / MAX_SIDE
        if scale > 1:
            image = image.resize((max(1, round(width / scale)), max(1, round(height / scale))), Image.LANCZOS)
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=JPEG_QUALITY)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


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


def request_answer(key: str, data_url: str, timeout: tuple[float, float]) -> tuple[int, str]:
    body = {
        "model": MODEL,
        "temperature": 0,
        "max_tokens": 400,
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


def label_one(relative: str, pool: KeyPool) -> dict:
    path = PHOTOS_DIR / relative
    started = time.time()
    try:
        data_url = encode_image(path)
    except Exception as error:  # noqa: BLE001 - record and continue
        return {"original": relative, "answer": None, "error": f"image_error: {error}", "seconds": 0.0}
    last_error = "unknown"
    parse_failures = 0
    transient = 0
    while True:
        entry = pool.acquire()
        if entry is None:
            return {"original": relative, "answer": None, "error": "all_keys_dead", "seconds": time.time() - started}
        label, key = entry
        try:
            status, text = request_answer(key, data_url, (15, 120))
        except requests.RequestException as error:
            pool.mark(label, "errors")
            last_error = f"network: {error.__class__.__name__}"
            transient += 1
            if transient > 2:
                return {"original": relative, "answer": None, "error": last_error, "seconds": time.time() - started}
            time.sleep(1.5 * transient)
            continue
        if status == 200:
            payload = json.loads(text)
            answer = parse_answer(extract_content(payload))
            if answer is not None:
                pool.mark(label, "ok")
                return {
                    "original": relative,
                    "answer": answer,
                    "tokens": build_tokens(answer),
                    "key": label,
                    "seconds": round(time.time() - started, 2),
                    "model": MODEL,
                    "at": datetime.now(timezone.utc).isoformat(),
                }
            pool.mark(label, "errors")
            last_error = "unparseable_answer"
            parse_failures += 1
            if parse_failures > 2:
                return {"original": relative, "answer": None, "error": last_error, "seconds": time.time() - started}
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
            return {"original": relative, "answer": None, "error": last_error, "seconds": time.time() - started}
        time.sleep(2.0 * transient)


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
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png") and p.name not in already_renamed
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
    if value == "UNREAD":
        stem = f"UNREAD_{Path(original).stem}"
    else:
        stem = f"{value}_{date}_{time_field}"
    candidate = f"{stem}{extension}"
    if candidate.lower() in {name.lower() for name in taken}:
        counter = 2
        while f"{stem}-{counter}{extension}".lower() in {name.lower() for name in taken}:
            counter += 1
        candidate = f"{stem}-{counter}{extension}"
    return candidate


def build_rename_map(progress: dict[str, dict]) -> dict:
    entries = []
    taken: set[str] = set()
    for original in sorted(progress):
        record = progress[original]
        if record.get("answer") is None:
            continue
        new_name = desired_filename(record, original, taken)
        taken.add(new_name)
        entries.append(
            {
                "original": original,
                "new": new_name,
                "answer": record.get("answer"),
                "tokens": record.get("tokens"),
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
    }


def apply_renames(rename_map: dict) -> tuple[int, int]:
    renamed = 0
    missing = 0
    for entry in rename_map["entries"]:
        original = PHOTOS_DIR / entry["original"]
        new = PHOTOS_DIR / entry["new"]
        if original.exists() and not new.exists():
            original.rename(new)
            renamed += 1
        elif new.exists():
            renamed += 1
        else:
            missing += 1
            print(f"  ! cannot rename {entry['original']} -> {entry['new']} (original missing)")
    return renamed, missing


def generate_contact_sheet(rename_map: dict, count: int = 50) -> None:
    entries = [e for e in rename_map["entries"] if e.get("tokens", {}).get("value")]
    sample = random.Random(42).sample(entries, min(count, len(entries)))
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
<title>Sukrify label check: 50 random renamed photos</title>
<style>
body {{ font-family: system-ui, sans-serif; background: #111; color: #eee; margin: 24px; }}
h1 {{ font-size: 18px; font-weight: 600; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }}
figure {{ margin: 0; background: #1c1c1c; border-radius: 10px; overflow: hidden; }}
img {{ width: 100%; height: 150px; object-fit: contain; background: #000; display: block; }}
figcaption {{ font-size: 11px; padding: 6px 8px; word-break: break-all; color: #9ee7a8; }}
</style></head><body>
<h1>Sukrify label check: 50 random renamed photos ({len(sample)})</h1>
<p>Filenames encode value_MM-DD_hh-mmAM. x = unreadable field.</p>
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
    args = parser.parse_args()

    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)

    if args.sheet_only:
        rename_map = json.loads(RENAME_MAP_PATH.read_text(encoding="utf-8"))
        generate_contact_sheet(rename_map)
        print(f"contact sheet written: {CONTACT_SHEET_PATH}")
        return 0

    if args.rename_only:
        rename_map = json.loads(RENAME_MAP_PATH.read_text(encoding="utf-8"))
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
                        print(
                            f"[{done_count}/{len(pending)}] {record['original']} -> "
                            f"{value}_{tokens.get('date') or 'x'}_{(tokens.get('time') or 'x')}"
                            f"{tokens.get('ampm') or 'x'} ({record.get('seconds')}s, {record.get('key')})"
                        )
                    if done_count % 20 == 0:
                        save_json_atomic(USAGE_PATH, pool.snapshot())
        except KeyboardInterrupt:
            print("interrupted; progress saved")
        finally:
            save_json_atomic(USAGE_PATH, pool.snapshot())
        elapsed = time.time() - started
        print(f"labeled {done_count - failed}/{done_count} in {elapsed:.0f}s; failures: {failed}")

        progress = load_progress()
        rename_map = build_rename_map(progress)
        save_json_atomic(RENAME_MAP_PATH, rename_map)
        print(f"rename map written: {RENAME_MAP_PATH} ({len(rename_map['entries'])} entries)")

    if not args.no_rename:
        rename_map = json.loads(RENAME_MAP_PATH.read_text(encoding="utf-8"))
        renamed, missing = apply_renames(rename_map)
        print(f"renamed/verified: {renamed}, missing: {missing}")

    if not args.no_sheet:
        generate_contact_sheet(rename_map)
        print(f"contact sheet written: {CONTACT_SHEET_PATH}")

    unread = sum(1 for e in rename_map["entries"] if str(e["new"]).startswith("UNREAD_"))
    print(f"entries: {len(rename_map['entries'])}, UNREAD: {unread}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
