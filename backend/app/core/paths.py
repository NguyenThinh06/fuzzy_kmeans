from __future__ import annotations

import sys
from pathlib import Path


def get_bundle_root() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)  # type: ignore[attr-defined]
    return Path(__file__).resolve().parents[3]


def get_datasets_dir() -> Path:
    root = get_bundle_root()
    for candidate in (root / "datasets", root / "backend" / "datasets"):
        if candidate.is_dir():
            return candidate
    return root / "backend" / "datasets"


def get_frontend_dist_dir() -> Path:
    root = get_bundle_root()
    for candidate in (root / "frontend_dist", root / "frontend" / "dist"):
        if (candidate / "index.html").is_file():
            return candidate
    return root / "frontend" / "dist"
