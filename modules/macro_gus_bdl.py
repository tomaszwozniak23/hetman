r"""
HETMAN — Konektor GUS Bank Danych Lokalnych (BDL API v1) z kluczem z .env (X-ClientId).
Schemat: GUS API -> lokalny cache (data/macro_gus_cache.json) -> macro_lab_bundle.json.

Uruchomienie (pobranie i dopięcie do Hetmana):
    .\.venv\Scripts\python.exe -m modules.macro_gus_bdl

Wyszukanie dowolnej zmiennej w GUS:
    .\.venv\Scripts\python.exe -m modules.macro_gus_bdl --search "wynagrodzenia brutto"
"""

from __future__ import annotations

import argparse
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from modules.env_config import get_gus_headers

ROOT = Path(__file__).resolve().parents[1]
BUNDLE_PATH = ROOT / "web" / "data" / "macro_lab_bundle.json"
CACHE_PATH = ROOT / "data" / "macro_gus_cache.json"
BASE_URL = "https://bdl.stat.gov.pl/api/v1"
POLAND_UNIT_ID = "000000000000"

# (id_w_hetmanie, fraza_szukana_w_BDL, wymagane_slowa_w_nazwie, nazwa_w_UI, is_rate)
GUS_DISCOVERY_SPECS = [
    ("GUS_WAGES_PLN", "przeciętne miesięczne wynagrodzenia brutto", ["wynagrodzenia", "brutto"], "Polska · Przeciętne wynagrodzenie brutto (PLN · GUS BDL)", False),
    ("GUS_UNEMP_REG", "stopa bezrobocia rejestrowanego", ["stopa", "bezrobocia"], "Polska · Stopa bezrobocia rejestrowanego (% · GUS BDL)", True),
    ("GUS_HOUSING_DONE", "mieszkania oddane do użytkowania ogółem", ["mieszkania", "użytkowania"], "Polska · Mieszkania oddane do użytkowania (GUS BDL)", False),
    ("GUS_FLAT_PRICE_M2", "mediana cen za 1 m2 lokali mieszkalnych", ["mediana", "m2"], "Polska · Mediana ceny 1 m² mieszkania (PLN · GUS BDL)", False),
    ("GUS_POPULATION", "ludność faktycznie zamieszkała ogółem", ["ludność", "ogółem"], "Polska · Ludność ogółem (GUS BDL)", False),
    ("GUS_IND_SOLD", "produkcja sprzedana przemysłu ogółem", ["produkcja", "przemysłu"], "Polska · Produkcja sprzedana przemysłu (GUS BDL)", False),
]


def _request_json(session: requests.Session, path: str, params: dict[str, Any]) -> dict[str, Any]:
    url = f"{BASE_URL}{path}"
    for attempt in range(3):
        resp = session.get(url, params=params, timeout=25)
        if resp.status_code == 429:
            wait = 2.0 * (attempt + 1)
            print(f"  [429] Limit zapytań GUS — czekam {wait:.0f}s…", flush=True)
            time.sleep(wait)
            continue
        resp.raise_for_status()
        time.sleep(0.22)  # bezpiecznie poniżej limitu 10 req/s z kluczem
        return resp.json()
    raise RuntimeError(f"GUS API nie odpowiedział poprawnie dla {path}")


def search_variables(session: requests.Session, query: str, limit: int = 25) -> list[dict[str, Any]]:
    data = _request_json(
        session,
        "/variables/search",
        {"name": query, "lang": "pl", "format": "json", "page-size": limit},
    )
    return data.get("results", [])


def fetch_poland_series(session: requests.Session, var_id: int) -> list[dict[str, Any]]:
    data = _request_json(
        session,
        f"/data/by-unit/{POLAND_UNIT_ID}",
        {"var-id": var_id, "lang": "pl", "format": "json", "page-size": 100},
    )
    results = data.get("results", [])
    if not results:
        return []
    raw_vals = results[0].get("values", [])
    by_year: dict[int, float] = {}
    for row in raw_vals:
        try:
            yr = int(row["year"])
            val = float(row["val"])
        except (KeyError, TypeError, ValueError):
            continue
        if math.isfinite(val):
            by_year[yr] = round(val, 4)
    return [{"date": f"{yr}-12-31", "value": by_year[yr]} for yr in sorted(by_year)]


def _pick_best_candidate(session: requests.Session, query: str, must_words: list[str]) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    candidates = search_variables(session, query, limit=30)
    scored: list[tuple[int, dict[str, Any]]] = []
    for c in candidates:
        full_name = " ".join(
            str(c.get(k, "") or "") for k in ("n1", "n2", "n3", "n4", "n5")
        ).lower()
        if must_words and not all(w.lower() in full_name for w in must_words):
            continue
        # Preferuj poziom ogólnopolski (level <= 2) i prostsze zmienne ("ogółem")
        level = int(c.get("level") or 6)
        score = (10 if "ogółem" in full_name else 0) - level * 2
        scored.append((score, c))

    scored.sort(key=lambda x: x[0], reverse=True)
    best_meta = None
    best_pts: list[dict[str, Any]] = []
    for _, meta in scored[:5]:
        vid = int(meta["id"])
        try:
            pts = fetch_poland_series(session, vid)
        except Exception:
            continue
        if len(pts) > len(best_pts):
            best_meta = meta
            best_pts = pts
        if len(best_pts) >= 15:
            break
    return best_meta, best_pts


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
    parser = argparse.ArgumentParser(description="HETMAN GUS BDL API konektor")
    parser.add_argument("--search", type=str, default="", help="Wyszukaj zmienne w GUS BDL po frazie")
    args = parser.parse_args()

    headers = get_gus_headers()
    has_key = "X-ClientId" in headers
    print(f"GUS BDL API · tryb: {'z kluczem X-ClientId (.env)' if has_key else 'anonimowy'}")

    session = requests.Session()
    session.headers.update(headers)

    if args.search:
        hits = search_variables(session, args.search, limit=20)
        print(f"Znaleziono {len(hits)} zmiennych dla „{args.search}”:\n")
        for h in hits:
            desc = " | ".join(str(h.get(k)) for k in ("n1", "n2", "n3") if h.get(k))
            print(f"  var_id={h.get('id')}  (poziom={h.get('level')}, jednostka={h.get('measureUnitName')})  {desc}")
        return

    cache = _load_cache()
    status: dict[str, str] = {}
    fetched = 0

    for sid, query, must_words, label, is_rate in GUS_DISCOVERY_SPECS:
        try:
            meta, pts = _pick_best_candidate(session, query, must_words)
            if meta and len(pts) >= 5:
                vid = meta["id"]
                unit = meta.get("measureUnitName") or ""
                item = {
                    "id": sid,
                    "name": label,
                    "category": "Polska · GUS Bank Danych Lokalnych",
                    "frequency": "annual",
                    "is_rate": is_rate,
                    "source": f"GUS BDL API (var_id={vid}, {unit})",
                    "last_date": pts[-1]["date"],
                    "values": pts,
                }
                cache[sid] = item
                status[sid] = "online"
                fetched += 1
                print(f"  [OK] {sid:<18} var_id={vid:<7} lat={len(pts):<3} zakres={pts[0]['date'][:4]}–{pts[-1]['date'][:4]} ({unit})")
            else:
                status[sid] = "not_found"
                print(f"  [--] {sid:<18} brak dopasowania dla frazy: {query}")
        except Exception as exc:
            status[sid] = f"error:{exc}"
            print(f"  [ERR] {sid:<18} {exc}")

    _save_cache(cache)

    if not BUNDLE_PATH.exists():
        raise FileNotFoundError(f"Brak pliku {BUNDLE_PATH}.")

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
    print(f"\n[OK] GUS BDL zapisany: pobrano {fetched} nowych serii | Pakiet: {before} -> {after}")


if __name__ == "__main__":
    main()