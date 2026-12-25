"""Centralized path configuration for Hetman data pipelines.

Reads HETMAN_LITE_DIR from environment variables (or local .env if present) and
falls back to the bundled reproducible sample dataset under data/sample_hetman_lite.
"""

from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SAMPLE_LITE_DIR = REPO_ROOT / "data" / "sample_hetman_lite"


def _read_dotenv_var(key: str) -> str | None:
    env_path = REPO_ROOT / ".env"
    if not env_path.is_file():
        return None
    for raw_line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() == key:
            return v.strip().strip('"').strip("'")
    return None


def get_hetman_lite_dir(override: str | Path | None = None) -> Path:
    """Resolve HetmanLite data directory from override -> env -> .env -> sample fixture."""
    if override is not None and str(override).strip():
        return Path(override)
    env_val = os.environ.get("HETMAN_LITE_DIR", "").strip()
    if env_val:
        return Path(env_val)
    dotenv_val = _read_dotenv_var("HETMAN_LITE_DIR")
    if dotenv_val:
        return Path(dotenv_val)
    return SAMPLE_LITE_DIR


def get_espi_feed_path(override: str | Path | None = None) -> Path:
    """Resolve ESPI JSON feed path inside the configured HetmanLite directory."""
    if override is not None and str(override).strip():
        return Path(override)
    env_val = os.environ.get("HETMAN_ESPI_PATH", "").strip()
    if env_val:
        return Path(env_val)
    return get_hetman_lite_dir() / "data_cache" / "espi_feed_ALL.json"
