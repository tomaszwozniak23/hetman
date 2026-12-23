"""
HETMAN — centralny, bezpieczny loader zmiennych z .env (bez zewnętrznych zależności).
Użycie w dowolnym module:
    from modules.env_config import get_gus_headers, get_dbnomics_headers, get_massive_key, get_gmd_dir
"""

from __future__ import annotations

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"
_LOADED = False


def load_env(force: bool = False) -> None:
    global _LOADED
    if _LOADED and not force:
        return
    if ENV_PATH.exists():
        for raw_line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and val:
                os.environ.setdefault(key, val)
    _LOADED = True


def get_env(name: str, default: str = "") -> str:
    load_env()
    return os.environ.get(name, default).strip()


_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


def get_gus_headers() -> dict[str, str]:
    """Nagłówki pod GUS BDL API — X-ClientId wysyłany wyłącznie dla poprawnego klucza UUID."""
    headers = {
        "User-Agent": "HetmanResearchTerminal/1.0",
        "Accept": "application/json",
    }
    key = get_env("GUS_BDL_API_KEY")
    if key and _UUID_RE.match(key):
        headers["X-ClientId"] = key
    return headers


def get_gus_dbw_headers() -> dict[str, str]:
    """Nagłówki pod GUS DBW API (Dziedzinowe Bazy Wiedzy — klucz Base64 z .env)."""
    headers = {
        "User-Agent": "HetmanResearchTerminal/1.0",
        "Accept": "application/json",
    }
    key = get_env("GUS_DBW_API_KEY") or get_env("GUS_BDL_API_KEY")
    if key:
        headers["X-ClientId"] = key
    return headers


def get_dbnomics_headers() -> dict[str, str]:
    headers = {
        "User-Agent": "HetmanResearchTerminal/1.0",
        "Accept": "application/json",
    }
    key = get_env("DBNOMICS_API_KEY")
    if key:
        headers["X-API-Key"] = key
    return headers


def get_massive_key() -> str:
    return get_env("MASSIVE_API_KEY")


def get_massive_access_key_id() -> str:
    return get_env("MASSIVE_ACCESS_KEY_ID")


def get_gmd_dir() -> Path:
    raw = get_env("GMD_DATA_DIR", "GMD_2026_09_csv_w_raw")
    p = Path(raw)
    return p if p.is_absolute() else (ROOT / p)


def _status_line(name: str) -> str:
    val = get_env(name)
    if not val:
        return f"  {name:<24} BRAK"
    return f"  {name:<24} OK ({len(val)} znaków, ukryty)"


if __name__ == "__main__":
    load_env(force=True)
    print("HETMAN .env audyt (wartości zamaskowane):")
    for var in ("GUS_BDL_API_KEY", "DBNOMICS_API_KEY", "MASSIVE_API_KEY", "MASSIVE_ACCESS_KEY_ID"):
        print(_status_line(var))
    gmd = get_gmd_dir()
    csv_count = len(list(gmd.glob("*.csv"))) if gmd.exists() else 0
    print(f"  {'GMD_DATA_DIR':<24} {'OK' if gmd.exists() else 'BRAK'} ({csv_count} plików CSV w {gmd.name})")