"""Restore original photo names using training-data/meter/rename-map.json.

Safe to run more than once: entries already restored are skipped.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
METERS = REPO_ROOT / "training-data" / "meter"
MAP_PATH = METERS / "rename-map.json"


def main() -> int:
    if not MAP_PATH.exists():
        print(f"rename map not found: {MAP_PATH}")
        return 1
    rename_map = json.loads(MAP_PATH.read_text(encoding="utf-8"))
    restored = 0
    skipped = 0
    conflicts = 0
    removed_crops = 0
    for entry in rename_map["entries"]:
        if entry.get("kind") == "crop":
            crop = METERS / "photos" / entry["new"]
            if crop.exists():
                crop.unlink()
                removed_crops += 1
            continue
        original = METERS / "photos" / entry["original"]
        renamed = METERS / "photos" / entry["new"]
        if original.exists() and not renamed.exists():
            skipped += 1
            continue
        if original.exists() and renamed.exists():
            print(f"  ! both exist, leaving untouched: {entry['original']} / {entry['new']}")
            conflicts += 1
            continue
        if renamed.exists():
            renamed.rename(original)
            restored += 1
        else:
            print(f"  ! missing file: {entry['new']}")
            conflicts += 1
    print(f"restored: {restored}, already restored: {skipped}, conflicts/missing: {conflicts}, removed crops: {removed_crops}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
