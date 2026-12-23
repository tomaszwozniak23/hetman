r"""
HETMAN — Konektor Massive API (dawniej Polygon.io) dla czystych danych EOD (USA, ETF, FX).
Schemat: Massive REST v2 -> lokalny cache (data/macro_massive_cache.json) -> macro_lab_bundle.json.

Uruchomienie:
    .\.venv\Scripts\python.exe -m modules.macro_massive
"""

from __future__ import annotations

import json
import math
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

from modules.env_config import get_massive_key

ROOT = Path(__file__).resolve().parents[1]
BUNDLE_PATH = ROOT / "web" / "data" / "macro_lab_bundle.json"
CACHE_PATH = ROOT / "data" / "macro_massive_cache.json"
BASE_URL = "https://api.massive.com"

# (id_w_hetmanie, ticker_massive, nazwa_PL, kategoria)
MASSIVE_SPECS = [
    ("MASSIVE_EPOL", "EPOL", "MSCI Poland ETF (EPOL · USD · kapitał zagr. GPW)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_SPY", "SPY", "S&P 500 ETF (SPY · USA)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_QQQ", "QQQ", "Nasdaq 100 ETF (QQQ · USA Tech)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_EEM", "EEM", "MSCI Emerging Markets ETF (EEM)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_EWG", "EWG", "MSCI Germany ETF (EWG · Niemcy)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_TLT", "TLT", "US 20Y+ Treasury Bond ETF (TLT · długi koniec USA)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_HYG", "HYG", "US High Yield Credit ETF (HYG · stres kredytowy)", "Globalne ETF i Ryzyko (Massive)"),
    ("MASSIVE_CPER", "CPER", "US Copper Index ETF (CPER · miedź bez rolowania)", "Surowce i Metale (dzienne)"),
    ("MASSIVE_USDPLN", "C:USDPLN", "USD/PLN (Massive FX · EOD)", "Waluty FX (Massive)"),
    ("MASSIVE_EURPLN", "C:EURPLN", "EUR/PLN (Massive FX · EOD)", "Waluty FX (Massive)"),
    ("MASSIVE_EURUSD", "C:EURUSD", "EUR/USD (Massive FX · EOD)", "Waluty FX (Massive)"),
    ("MASSIVE_USDCNH", "C:USDCNH", "USD/CNH (Juan chiński · barometr miedzi i Chin)", "Waluty FX (Massive)"),
]


class MassiveClient:
    def __init__(self, api_key: str) -> None:
        self.api_key = api_key
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": "HetmanResearchTerminal/1.0", "Accept": "application/json"})
        self.min_delay = 0.35
        self._last_ts = 0.0

    def _pace(self) -> None:
        elapsed = time.monotonic() - self._last_ts
        if elapsed < self.min_delay:
            time.sleep(self.min_delay - elapsed)

    def fetch_daily_bars(self, ticker: str, days_back: int = 1825) -> list[dict[str, Any]]:
        today = datetime.now(timezone.utc).date()
        # Jeśli darmowy plan blokuje >2 lata, automatycznie schodzimy na 720 dni
        for span_days in (days_back, 720):
            start = (today - timedelta(days=span_days)).isoformat()
            end = today.isoformat()
            url = f"{BASE_URL}/v2/aggs/ticker/{ticker}/range/1/day/{start}/{end}"
            params = {"adjusted": "true", "sort": "asc", "limit": 50000, "apiKey": self.api_key}

            for attempt in range(4):
                self._pace()
                resp = self.session.get(url, params=params, timeout=25)
                self._last_ts = time.monotonic()

                if resp.status_code == 429:
                    # Darmowy tier Massive ma limit 5 req/min -> przełączamy na bezpieczne tempo
                    self.min_delay = 12.8
                    wait = 13.5
                    print(f"  [429] Limit tempa Massive (5 req/min) dla {ticker} — czekam {wait:.0f}s…", flush=True)
                    time.sleep(wait)
                    continue

                if resp.status_code == 403 and span_days > 720:
                    break  # spróbuj krótsze okno 2-letnie

                if resp.status_code != 200:
                    raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:140]}")

                payload = resp.json()
                rows = payload.get("results") or []
                by_date: dict[str, float] = {}
                for bar in rows:
                    ts = bar.get("t")
                    close = bar.get("c")
                    if ts is None or close is None:
                        continue
                    try:
                        fv = float(close)
                    except (TypeError, ValueError):
                        continue
                    if math.isfinite(fv) and fv > 0:
                        dt = datetime.fromtimestamp(ts / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d")
                        by_date[dt] = round(fv, 6)
                return [{"date": d, "value": by_date[d]} for d in sorted(by_date)]

        return []


def _load_cache() -> dict[str, dict[str, Any]]:
    if not CACHE_PATH.exists():
        return {}
    try:
        raw = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        return {s["id"]: s for s in raw.get("series", []) if isinstance(s, dict) and s.get("id")}
    except Exception:
        return {}


def _save_cache(series_map: dict[str, dict[str, Any]]) -> None:
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(
        json.dumps(
            {"updated_at_utc": datetime.now(timezone.utc).isoformat(), "series": list(series_map.values())},
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def main() -> None:
    api_key = get_massive_key()
    if not api_key:
        raise RuntimeError("Brak MASSIVE_API_KEY w pliku .env.")
    if not BUNDLE_PATH.exists():
        raise FileNotFoundError(f"Brak pliku {BUNDLE_PATH}.")

    client = MassiveClient(api_key)
    cache = _load_cache()
    status: dict[str, str] = {}
    fetched = 0

    print(f"Massive API · pobieram {len(MASSIVE_SPECS)} serii EOD…", flush=True)
    for sid, ticker, name, category in MASSIVE_SPECS:
        try:
            pts = client.fetch_daily_bars(ticker)
            if len(pts) >= 10:
                cache[sid] = {
                    "id": sid,
                    "name": name,
                    "category": category,
                    "frequency": "daily",
                    "is_rate": False,
                    "source": f"Massive API ({ticker})",
                    "last_date": pts[-1]["date"],
                    "values": pts,
                }
                status[sid] = "online"
                fetched += 1
                print(f"  [OK] {sid:<16} ({ticker:<9}) obs={len(pts):<4} {pts[0]['date']} – {pts[-1]['date']}", flush=True)
            else:
                status[sid] = "empty"
                print(f"  [--] {sid:<16} ({ticker:<9}) brak notowań", flush=True)
        except Exception as exc:
            status[sid] = f"error:{exc}"
            print(f"  [ERR] {sid:<16} ({ticker:<9}) {exc}", flush=True)

    # Syntetyk: CPER w PLN (Miedź ETF bez przeskoków rolowania × USD/PLN)
    cper = cache.get("MASSIVE_CPER", {}).get("values", [])
    usdpln = {p["date"]: p["value"] for p in cache.get("MASSIVE_USDPLN", {}).get("values", [])}
    cper_pln = [
        {"date": p["date"], "value": round(p["value"] * usdpln[p["date"]], 6)}
        for p in cper
        if p["date"] in usdpln
    ]
    if len(cper_pln) >= 10:
        cache["MASSIVE_CPER_PLN"] = {
            "id": "MASSIVE_CPER_PLN",
            "name": "Miedź ETF w PLN (CPER × USD/PLN · bez przeskoków rolowania)",
            "category": "Surowce i Metale (dzienne)",
            "frequency": "daily",
            "is_rate": False,
            "source": "Syntetyk HETMAN (Massive CPER × C:USDPLN)",
            "last_date": cper_pln[-1]["date"],
            "values": cper_pln,
        }
        status["MASSIVE_CPER_PLN"] = "online"
        print(f"  [OK] {'MASSIVE_CPER_PLN':<16} syntetyk  obs={len(cper_pln):<4} {cper_pln[0]['date']} – {cper_pln[-1]['date']}", flush=True)

    _save_cache(cache)

    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    before = len(bundle.get("series", []))
    by_id = {s["id"]: s for s in bundle.get("series", []) if isinstance(s, dict) and s.get("id")}
    for sid, item in cache.items():
        by_id[sid] = item
        status.setdefault(sid, "cache")

    bundle["series"] = list(by_id.values())
    bundle.setdefault("source_status", {}).update(status)
    bundle["generated_at_utc"] = datetime.now(timezone.utc).isoformat()
    BUNDLE_PATH.write_text(json.dumps(bundle, ensure_ascii=False), encoding="utf-8")

    after = len(bundle["series"])
    print(f"\n[OK] Massive API zapisane: pobrano {fetched} serii | Pakiet: {before} -> {after}")


if __name__ == "__main__":
    main()