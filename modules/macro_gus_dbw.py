r"""
HETMAN — Konektor GUS DBW (Dziedzinowe Bazy Wiedzy API v1.1.0) z kluczem z .env.
Pobiera miesięczne wskaźniki makro dla Polski z pełnym audytem wymiarów i miar,
zapisuje przyrostowy cache (data/macro_gus_dbw_cache.json) i dopina do macro_lab_bundle.json.

Uruchomienie:
    .\.venv\Scripts\python.exe -m modules.macro_gus_dbw
"""

from __future__ import annotations

import json
import math
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from modules.env_config import get_gus_dbw_headers

ROOT = Path(__file__).resolve().parents[1]
BUNDLE_PATH = ROOT / "web" / "data" / "macro_lab_bundle.json"
CACHE_PATH = ROOT / "data" / "macro_gus_dbw_cache.json"
BASE_URL = "https://api-dbw.stat.gov.pl/api/1.1.0"

START_YEAR = 2020
END_YEAR = datetime.now(timezone.utc).year

# Specyfikacja 10 kluczowych miesięcznych serii Polski z GUS DBW:
# preferred_way: frazy (w kolejności priorytetu) szukane w nazwie sposobu prezentacji
# subtract_100: jeśli API zwraca indeks np. 104.7 (rok poprz.=100), przeliczamy na +4.7%
# pos_hints: opcjonalne frazy preferowane dla wymiarów poza Polska
DBW_SPECS: list[dict[str, Any]] = [
    {
        "id": "GUS_DBW_BWUK",
        "var_id": 469,
        "sec_id": 16,
        "name": "Polska · Bieżący wskaźnik ufności konsumenckiej (BWUK · GUS)",
        "is_rate": True,
        "preferred_way": ["wskaźnik", "saldo", "pkt", "wartość"],
        "subtract_100": False,
    },
    {
        "id": "GUS_DBW_WWUK",
        "var_id": 475,
        "sec_id": 16,
        "name": "Polska · Wyprzedzający wskaźnik ufności konsumenckiej (WWUK · GUS)",
        "is_rate": True,
        "preferred_way": ["wskaźnik", "saldo", "pkt", "wartość"],
        "subtract_100": False,
    },
    {
        "id": "GUS_DBW_WAGES_PLN",
        "var_id": 376,
        "sec_id": 16,
        "name": "Polska · Przeciętne wynagrodzenie w przedsiębiorstwach (PLN · GUS)",
        "is_rate": False,
        "preferred_way": ["zł", "pln"],
        "subtract_100": False,
    },
    {
        "id": "GUS_DBW_PPI_YOY",
        "var_id": 314,
        "sec_id": 16,
        "name": "Polska · Inflacja producencka PPI r/r (% · GUS)",
        "is_rate": True,
        "preferred_way": ["analogiczny miesiąc roku poprzedniego", "analogiczny okres roku poprzedniego"],
        "subtract_100": True,
    },
    {
        "id": "GUS_DBW_CPI_IDX",
        "var_id": 305,
        "sec_id": 16,
        "name": "Polska · Indeks cen konsumpcyjnych CPI (XII 2018=100 · GUS)",
        "is_rate": False,
        "preferred_way": ["xii 2018", "2018=100", "wskaźnik", "indeks"],
        "subtract_100": False,
        "compute_yoy_id": "GUS_DBW_CPI_YOY",
        "compute_yoy_name": "Polska · Inflacja konsumencka CPI r/r (% · wyliczona z GUS DBW)",
    },
    {
        "id": "GUS_DBW_SI",
        "var_id": 157,
        "sec_id": 936,
        "name": "Polska · Syntetyczny wskaźnik koniunktury gospodarczej (SI · GUS)",
        "is_rate": True,
        "preferred_way": ["wskaźnik", "wartość", "pkt"],
        "pos_hints": ["ogółem", "si", "syntetyczny", "wskaźnik"],
        "subtract_100": False,
    },
    {
        "id": "GUS_DBW_INDPROD_YOY",
        "var_id": 814,
        "sec_id": 1223,
        "name": "Polska · Przetwórstwo przemysłowe (sekcja C) r/r (% · GUS)",
        "is_rate": True,
        "preferred_way": ["analogiczny miesiąc roku poprzedniego", "analogiczny okres roku poprzedniego"],
        "pos_hints": ["ogółem", "przemysł"],
        "subtract_100": True,
    },
    {
        "id": "GUS_DBW_ORDERS_YOY",
        "var_id": 815,
        "sec_id": 828,
        "name": "Polska · Nowe zamówienia w przemyśle r/r (% · GUS)",
        "is_rate": True,
        "preferred_way": ["analogiczny miesiąc roku poprzedniego", "analogiczny okres roku poprzedniego"],
        "pos_hints": ["ogółem", "razem"],
        "subtract_100": True,
    },
    {
        "id": "GUS_DBW_RETAIL_YOY",
        "var_id": 109,
        "sec_id": 849,
        "name": "Polska · Sprzedaż detaliczna towarów r/r (% · GUS)",
        "is_rate": True,
        "preferred_way": ["analogiczny miesiąc roku poprzedniego", "analogiczny okres roku poprzedniego"],
        "pos_hints": ["ogółem"],
        "subtract_100": True,
    },
    {
        "id": "GUS_DBW_UNEMP_M",
        "var_id": 875,
        "sec_id": 143,
        "name": "Polska · Stopa bezrobocia rejestrowanego miesięczna (% · GUS)",
        "is_rate": True,
        "preferred_way": ["%", "procent", "stopa"],
        "pos_hints": ["polska"],
        "subtract_100": False,
    },
]


def _get_json(session: requests.Session, path: str, params: dict[str, Any] | None = None, timeout: int = 35) -> Any:
    url = f"{BASE_URL}{path}"
    for attempt in range(4):
        try:
            resp = session.get(url, params=params, timeout=timeout)
            if resp.status_code == 429:
                time.sleep(2.5 * (attempt + 1))
                continue
            if resp.status_code == 404:
                return None
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(1.5 * (attempt + 1))
    return None


def _rows(body: Any) -> list[dict[str, Any]]:
    if isinstance(body, list):
        return body
    if isinstance(body, dict):
        return body.get("data") or []
    return []


def fetch_month_periods(session: requests.Session) -> dict[int, int]:
    """Zwraca mapę numer_miesiaca (1..12) -> id-okres bezpośrednio ze słownika GUS DBW."""
    body = _get_json(session, "/dictionaries/periods-dictionary", {"lang": "pl"})
    mapping: dict[int, int] = {}
    for row in _rows(body):
        sym = str(row.get("symbol", "")).upper()
        typ = str(row.get("nazwa-typ", "")).lower()
        if sym.startswith("M") and len(sym) == 3 and sym[1:].isdigit():
            if row.get("id-typ") == 1 and row.get("id-czestotliwosc") == 3:
                mapping[int(sym[1:])] = int(row["id-okres"])
    return mapping


def fetch_way_dict(session: requests.Session) -> dict[int, str]:
    """Pobiera słownik id-sposob-prezentacji-miara -> opis tekstowy."""
    out: dict[int, str] = {}
    for page in range(10):
        body = _get_json(
            session,
            "/dictionaries/way-of-presentation",
            {"page": page, "page-size": 500, "lang": "pl"},
        )
        items = _rows(body)
        if not items:
            break
        for it in items:
            wid = it.get("id-sposob-prezentacji-miara") or it.get("id")
            if wid is None:
                continue
            parts = [
                str(it.get("nazwa") or ""),
                str(it.get("nazwa-jednostki") or it.get("oznaczenie-jednostki") or ""),
            ]
            out[int(wid)] = " · ".join(p for p in parts if p).strip()
        if len(items) < 500:
            break
    return out


def fetch_section_positions(session: requests.Session, sec_id: int) -> dict[int, dict[str, Any]]:
    body = _get_json(session, "/variable/variable-section-position", {"id-przekroj": sec_id, "lang": "pl"})
    pos_map: dict[int, dict[str, Any]] = {}
    for row in _rows(body):
        pid = row.get("id-pozycja")
        if pid is not None:
            pos_map[int(pid)] = {
                "dim_id": row.get("id-wymiar"),
                "dim_name": str(row.get("nazwa-wymiar") or ""),
                "pos_name": str(row.get("nazwa-pozycja") or ""),
            }
    return pos_map


def _row_signature(row: dict[str, Any]) -> tuple[tuple[int, int], ...]:
    pairs: list[tuple[int, int]] = []
    for i in range(1, 6):
        d = row.get(f"id-wymiar-{i}")
        p = row.get(f"id-pozycja-{i}")
        if d is not None and p is not None:
            pairs.append((int(d), int(p)))
    return tuple(sorted(pairs))


def _choose_best_filter(
    sample_rows: list[dict[str, Any]],
    pos_map: dict[int, dict[str, Any]],
    way_dict: dict[int, str],
    spec: dict[str, Any],
) -> tuple[tuple[tuple[int, int], ...], int, str, str] | None:
    """Wybiera dokładnie jedną kombinację (pozycje_wymiarów, id_miary) dla czystego szeregu."""
    candidates: list[tuple[int, tuple[tuple[int, int], ...], int, str, str]] = []
    pref_ways = [w.lower() for w in spec.get("preferred_way", [])]
    pos_hints = [h.lower() for h in spec.get("pos_hints", [])]

    seen: set[tuple[tuple[tuple[int, int], ...], int]] = set()
    for row in sample_rows:
        val = row.get("wartosc")
        if val is None:
            continue
        try:
            if not math.isfinite(float(val)):
                continue
        except (TypeError, ValueError):
            continue

        sig = _row_signature(row)
        way_id = int(row.get("id-sposob-prezentacji-miara") or 0)
        if (sig, way_id) in seen:
            continue
        seen.add((sig, way_id))

        way_label = way_dict.get(way_id, f"miara#{way_id}")
        way_low = way_label.lower()
        pos_names = [pos_map.get(p, {}).get("pos_name", f"poz#{p}") for _, p in sig]
        pos_joined = " | ".join(pos_names)
        pos_low = pos_joined.lower()

        score = 0
        # 1. Dopasowanie sposobu prezentacji (kluczowe, żeby nie mieszać m/m z r/r i zł z %)
        way_matched = False
        for idx, phrase in enumerate(pref_ways):
            if phrase in way_low:
                score += 120 - idx * 20
                way_matched = True
                break
        if not way_matched and pref_ways:
            # Karzemy ewidentnie błędne miary (np. ceny bieżące gdy szukamy r/r albo odwrotnie)
            if "poprzedni miesiąc" in way_low and "analogiczny" in pref_ways[0]:
                score -= 60

        # 2. Preferujemy Polskę ogółem (odrzucamy województwa/powiaty)
        for dim_id, pid in sig:
            info = pos_map.get(pid, {})
            pname = info.get("pos_name", "").lower()
            dname = info.get("dim_name", "").lower()
            if "polska" in pname:
                score += 60
            elif any(x in dname for x in ("wojew", "powiat", "teryt", "polska")) and "polska" not in pname:
                score -= 100
            if "ogółem" in pname or pname in ("razem", "całkowite", "ogólny"):
                score += 45
            if any(bad in pname for bad in ("sezonow", "odsezon", "wyrównan")):
                score -= 10  # lekka preferencja dla surowych, chyba że brak innych

        for h in pos_hints:
            if h in pos_low:
                score += 25

        # Dodatkowy bonus za prostsze/krótsze nazwy agregatów głównych
        score -= min(20, len(pos_joined) // 18)

        candidates.append((score, sig, way_id, pos_joined, way_label))

    if not candidates:
        return None
    candidates.sort(key=lambda x: x[0], reverse=True)
    _, sig, way_id, pos_joined, way_label = candidates[0]
    return sig, way_id, pos_joined, way_label


def _fetch_month_value(
    headers: dict[str, str],
    var_id: int,
    sec_id: int,
    year: int,
    month: int,
    period_id: int,
    target_sig: tuple[tuple[int, int], ...],
    target_way: int,
) -> tuple[str, float | None]:
    sess = requests.Session()
    sess.headers.update(headers)
    date_str = f"{year}-{month:02d}-01"
    for page in range(3):
        body = _get_json(
            sess,
            "/variable/variable-data-section",
            {
                "id-zmienna": var_id,
                "id-przekroj": sec_id,
                "id-rok": year,
                "id-okres": period_id,
                "ile-na-stronie": 500,
                "numer-strony": page,
                "lang": "pl",
            },
        )
        rows = _rows(body)
        if not rows:
            return date_str, None
        for row in rows:
            if int(row.get("id-sposob-prezentacji-miara") or 0) == target_way and _row_signature(row) == target_sig:
                raw = row.get("wartosc")
                if raw is None:
                    return date_str, None
                try:
                    fv = float(raw)
                    return date_str, (fv if math.isfinite(fv) else None)
                except (TypeError, ValueError):
                    return date_str, None
        if len(rows) < 500:
            break
    return date_str, None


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
    headers = get_gus_dbw_headers()
    if "X-ClientId" not in headers:
        raise RuntimeError("Brak klucza GUS DBW w pliku .env.")
    if not BUNDLE_PATH.exists():
        raise FileNotFoundError(f"Brak pliku {BUNDLE_PATH}.")

    session = requests.Session()
    session.headers.update(headers)

    print("GUS DBW · pobieram słowniki okresów i miar…", flush=True)
    month_periods = fetch_month_periods(session)
    way_dict = fetch_way_dict(session)
    if len(month_periods) < 12:
        raise RuntimeError(f"Niepełny słownik miesięcy M01..M12: {month_periods}")
    print(f"  -> okresy M01–M12 gotowe | słownik miar: {len(way_dict)} wpisów", flush=True)

    cache = _load_cache()
    now_ym = (datetime.now(timezone.utc).year, datetime.now(timezone.utc).month)
    status: dict[str, str] = {}
    fetched_count = 0

    for spec in DBW_SPECS:
        sid = spec["id"]
        var_id = spec["var_id"]
        sec_id = spec["sec_id"]

        try:
            pos_map = fetch_section_positions(session, sec_id)
            # Próbka z 2025-01 lub 2024-01 do pewnego rozpoznania wymiaru i miary
            sample_rows: list[dict[str, Any]] = []
            for probe_year in (2025, 2024, 2023):
                body = _get_json(
                    session,
                    "/variable/variable-data-section",
                    {
                        "id-zmienna": var_id,
                        "id-przekroj": sec_id,
                        "id-rok": probe_year,
                        "id-okres": month_periods[1],
                        "ile-na-stronie": 500,
                        "numer-strony": 0,
                        "lang": "pl",
                    },
                )
                sample_rows = _rows(body)
                if sample_rows:
                    break

            chosen = _choose_best_filter(sample_rows, pos_map, way_dict, spec)
            if not chosen:
                print(f"  [--] {sid:<20} brak dopasowania próbki (var={var_id}, sec={sec_id})", flush=True)
                status[sid] = "no_match"
                continue

            target_sig, target_way, pos_label, way_label = chosen

            # Przyrostowo: bierzemy już zapisane daty i dociągamy tylko brakujące lub ostatnie 2 miesiące
            existing_pts = {p["date"]: p["value"] for p in cache.get(sid, {}).get("values", [])}
            tasks: list[tuple[int, int, int]] = []
            for yr in range(START_YEAR, END_YEAR + 1):
                for m in range(1, 13):
                    if (yr, m) > now_ym:
                        continue
                    dt = f"{yr}-{m:02d}-01"
                    is_recent = (yr == now_ym[0] and now_ym[1] - m <= 2) or (yr == now_ym[0] - 1 and now_ym[1] <= 2 and m >= 11)
                    if dt not in existing_pts or is_recent:
                        tasks.append((yr, m, month_periods[m]))

            raw_updates: dict[str, float] = {}
            with ThreadPoolExecutor(max_workers=3) as pool:
                futs = [
                    pool.submit(_fetch_month_value, headers, var_id, sec_id, yr, m, pid, target_sig, target_way)
                    for yr, m, pid in tasks
                ]
                for fut in as_completed(futs):
                    dt, val = fut.result()
                    if val is not None:
                        if spec.get("subtract_100") and val > 50:
                            val = val - 100.0
                        raw_updates[dt] = round(val, 4)

            merged = {**existing_pts, **raw_updates}
            pts = [{"date": d, "value": merged[d]} for d in sorted(merged)]

            if len(pts) < 6:
                print(f"  [--] {sid:<20} za mało punktów ({len(pts)}) | {pos_label} | {way_label}", flush=True)
                status[sid] = "too_short"
                continue

            cache[sid] = {
                "id": sid,
                "name": spec["name"],
                "category": "Polska · GUS DBW (miesięczne)",
                "frequency": "monthly",
                "is_rate": spec["is_rate"],
                "source": f"GUS DBW (var={var_id}, sec={sec_id} · {way_label})",
                "last_date": pts[-1]["date"],
                "values": pts,
            }
            status[sid] = "online"
            fetched_count += 1
            print(
                f"  [OK] {sid:<20} obs={len(pts):<3} {pts[0]['date']}–{pts[-1]['date']} "
                f"ost={pts[-1]['value']:>8} | miara: {way_label[:34]} | poz: {pos_label[:34]}",
                flush=True,
            )

            # Dodatkowa seria CPI r/r (%) z indeksu stałej bazy (odporna na zmianę COICOP)
            if spec.get("compute_yoy_id"):
                val_by_date = {p["date"]: p["value"] for p in pts}
                yoy_pts: list[dict[str, Any]] = []
                for p in pts:
                    yr = int(p["date"][:4])
                    prev_dt = f"{yr - 1}{p['date'][4:]}"
                    prev_v = val_by_date.get(prev_dt)
                    if prev_v and prev_v > 0:
                        yoy_pts.append({"date": p["date"], "value": round(((p["value"] / prev_v) - 1.0) * 100.0, 2)})
                if len(yoy_pts) >= 6:
                    y_id = spec["compute_yoy_id"]
                    cache[y_id] = {
                        "id": y_id,
                        "name": spec["compute_yoy_name"],
                        "category": "Polska · GUS DBW (miesięczne)",
                        "frequency": "monthly",
                        "is_rate": True,
                        "source": f"GUS DBW wyliczone r/r z {sid}",
                        "last_date": yoy_pts[-1]["date"],
                        "values": yoy_pts,
                    }
                    status[y_id] = "online"
                    print(
                        f"  [OK] {y_id:<20} obs={len(yoy_pts):<3} {yoy_pts[0]['date']}–{yoy_pts[-1]['date']} "
                        f"ost={yoy_pts[-1]['value']:>7}% | wyliczone r/r z indeksu",
                        flush=True,
                    )

            _save_cache(cache)

        except Exception as exc:
            status[sid] = f"error:{exc}"
            print(f"  [ERR] {sid:<20} {exc}", flush=True)

    # Dopięcie do macro_lab_bundle.json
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
    print(f"\n[OK] GUS DBW zapisany: zaktualizowano {fetched_count} serii | Pakiet: {before} -> {after}")


if __name__ == "__main__":
    main()