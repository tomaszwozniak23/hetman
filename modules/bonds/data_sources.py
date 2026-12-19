"""Pobieranie i parsowanie oficjalnych, otwartych zrodel danych (NBP, ECB, US Treasury, MF).

Wszystkie wartosci stop procentowych i rentownosci sa jawnie oznaczane sufiksem `_pct`
(np. 5.75 oznacza 5,75%), zeby wyeliminowac ryzyko pomylki miedzy procentami a ulamkami.
"""

from __future__ import annotations

import csv
import io
import json
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

DEFAULT_TIMEOUT = 15
HEADERS = {
    "User-Agent": "HetmanTerminal/0.1 (+https://github.com/tomaszwozniak23/hetman)",
    "Accept": "*/*",
}

NBP_RATES_XML_URL = "https://static.nbp.pl/dane/stopy/stopy_procentowe.xml"
NBP_RATES_ARCHIVE_XML_URL = "https://static.nbp.pl/dane/stopy/stopy_procentowe_archiwum.xml"
NBP_FX_TABLE_A_URL = "https://api.nbp.pl/api/exchangerates/tables/A/?format=json"
ECB_EUR_CURVE_URL = (
    "https://data-api.ecb.europa.eu/service/data/YC/"
    "B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M+SR_6M+SR_1Y+SR_3Y+SR_5Y+SR_10Y+SR_30Y"
    "?lastNObservations=1&format=csvdata"
)
ECB_PL_10Y_URL = (
    "https://data-api.ecb.europa.eu/service/data/IRS/"
    "M.PL.L.L40.CI.0000.PLN.N.Z?lastNObservations=1&format=csvdata"
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _to_float_pl(raw: str | None) -> float | None:
    if raw is None:
        return None
    cleaned = raw.strip().replace(",", ".")
    if not cleaned or cleaned.upper() in {"N/A", "NA", "NULL", "-"}:
        return None
    return float(cleaned)


def _decode_xml_payload(payload: str | bytes) -> str:
    """Bezpiecznie dekoduje XML (usuwa UTF-8 BOM i bledny Latin-1 BOM)."""
    if isinstance(payload, bytes):
        for enc in ("utf-8-sig", "utf-8", "iso-8859-2", "cp1250"):
            try:
                text = payload.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        else:
            text = payload.decode("utf-8", errors="replace")
    else:
        text = payload

    cleaned = text.lstrip("\ufeff\xef\xbb\xbf \t\r\n")
    if not cleaned.startswith("<"):
        preview = cleaned[:100].replace("\n", " ")
        raise ValueError(f"Odpowiedz NBP nie jest poprawnym XML (poczatek: {preview!r})")
    return cleaned


def parse_nbp_rates_xml(xml_payload: str | bytes, source_url: str = NBP_RATES_XML_URL) -> dict[str, Any]:
    """Parsuje oficjalny plik XML ze stopami procentowymi NBP (<pozycje> lub <tabela>)."""
    cleaned_xml = _decode_xml_payload(xml_payload)
    root = ET.fromstring(cleaned_xml)

    # NBP stosuje <pozycje obowiazuje_od="..."> (w starszych/testowych plikach bywa <tabela>)
    containers = [
        el for el in root.iter()
        if el.tag in {"pozycje", "tabela"} and el.attrib.get("obowiazuje_od")
    ]
    if containers:
        latest_container = max(containers, key=lambda el: el.attrib.get("obowiazuje_od", ""))
        effective_date = latest_container.attrib.get("obowiazuje_od")
        positions = latest_container.findall("pozycja")
    else:
        effective_date = None
        positions = root.findall(".//pozycja")

    rates: dict[str, float] = {}
    for pos in positions:
        rate_id = pos.attrib.get("id", "").strip().lower()
        val = _to_float_pl(pos.attrib.get("oprocentowanie"))
        if rate_id and val is not None:
            rates[rate_id] = val

    return {
        "source_name": "Narodowy Bank Polski (stopy procentowe)",
        "source_url": source_url,
        "as_of_date": effective_date,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if "ref" in rates else "error",
        "rates_pct": {
            "reference": rates.get("ref"),
            "lombard": rates.get("lom"),
            "deposit": rates.get("dep"),
            "rediscount": rates.get("red"),
        },
    }


def fetch_nbp_rates(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    last_error: Exception | None = None
    for url in (NBP_RATES_XML_URL, NBP_RATES_ARCHIVE_XML_URL):
        try:
            resp = requests.get(url, headers=HEADERS, timeout=timeout)
            resp.raise_for_status()
            parsed = parse_nbp_rates_xml(resp.content, source_url=url)
            if parsed["status"] == "live":
                return parsed
            last_error = ValueError(f"Brak stopy 'ref' w XML z {url}")
        except Exception as exc:
            last_error = exc
    raise RuntimeError(f"Nie udalo sie pobrac stop NBP: {last_error}")


def parse_nbp_fx_json(payload: list[dict[str, Any]]) -> dict[str, Any]:
    """Parsuje tabele A srednich kursow walut NBP."""
    if not payload:
        raise ValueError("Pusta odpowiedz z API kursow NBP.")
    table = payload[0]
    wanted = {"EUR", "USD", "CHF", "GBP"}
    fx = {
        item["code"]: float(item["mid"])
        for item in table.get("rates", [])
        if item.get("code") in wanted and item.get("mid") is not None
    }
    return {
        "source_name": "Narodowy Bank Polski (Tabela A)",
        "source_url": NBP_FX_TABLE_A_URL,
        "as_of_date": table.get("effectiveDate"),
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if fx else "error",
        "fx_pln": fx,
    }


def fetch_nbp_fx(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    resp = requests.get(NBP_FX_TABLE_A_URL, headers=HEADERS, timeout=timeout)
    resp.raise_for_status()
    return parse_nbp_fx_json(resp.json())


def parse_ecb_eur_curve_csv(csv_text: str) -> dict[str, Any]:
    """Parsuje krzywa rentownosci obligacji skarbowych AAA strefy euro (ECB)."""
    tenor_map = {
        "SR_3M": "3M",
        "SR_6M": "6M",
        "SR_1Y": "1Y",
        "SR_3Y": "3Y",
        "SR_5Y": "5Y",
        "SR_10Y": "10Y",
        "SR_30Y": "30Y",
    }
    curve: dict[str, float | None] = {t: None for t in tenor_map.values()}
    as_of_date: str | None = None

    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        code = (row.get("DATA_TYPE_FM") or "").strip()
        if code in tenor_map:
            val = _to_float_pl(row.get("OBS_VALUE"))
            if val is not None:
                curve[tenor_map[code]] = round(val, 4)
            period = (row.get("TIME_PERIOD") or "").strip()
            if period and (as_of_date is None or period > as_of_date):
                as_of_date = period

    populated = sum(1 for v in curve.values() if v is not None)
    return {
        "source_name": "European Central Bank (Euro Area AAA Spot Curve)",
        "source_url": ECB_EUR_CURVE_URL,
        "as_of_date": as_of_date,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if populated >= 5 else "partial",
        "yields_pct": curve,
    }


def fetch_ecb_eur_curve(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    resp = requests.get(ECB_EUR_CURVE_URL, headers=HEADERS, timeout=timeout)
    resp.raise_for_status()
    return parse_ecb_eur_curve_csv(resp.text)


def parse_ecb_pl_10y_csv(csv_text: str) -> dict[str, Any]:
    """Parsuje miesieczna referencyjna rentownosc polskich obligacji 10Y (ECB/Maastricht)."""
    reader = csv.DictReader(io.StringIO(csv_text))
    latest_period: str | None = None
    latest_val: float | None = None

    for row in reader:
        period = (row.get("TIME_PERIOD") or "").strip()
        val = _to_float_pl(row.get("OBS_VALUE"))
        if period and val is not None:
            if latest_period is None or period > latest_period:
                latest_period = period
                latest_val = round(val, 4)

    return {
        "source_name": "European Central Bank (Poland 10Y Long-Term Yield, monthly)",
        "source_url": ECB_PL_10Y_URL,
        "as_of_date": latest_period,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if latest_val is not None else "error",
        "yield_10y_pct": latest_val,
    }


def fetch_ecb_pl_10y(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    resp = requests.get(ECB_PL_10Y_URL, headers=HEADERS, timeout=timeout)
    resp.raise_for_status()
    return parse_ecb_pl_10y_csv(resp.text)


def parse_us_treasury_csv(csv_text: str, source_url: str = "") -> dict[str, Any]:
    """Parsuje oficjalny dzienny plik CSV krzywej dochodowosci US Treasury."""
    col_map = {
        "3 Mo": "3M",
        "6 Mo": "6M",
        "1 Yr": "1Y",
        "3 Yr": "3Y",
        "5 Yr": "5Y",
        "10 Yr": "10Y",
        "30 Yr": "30Y",
    }
    reader = csv.DictReader(io.StringIO(csv_text))
    rows = [r for r in reader if (r.get("Date") or "").strip()]
    if not rows:
        return {
            "source_name": "U.S. Department of the Treasury (Daily Par Yield Curve)",
            "source_url": source_url,
            "as_of_date": None,
            "fetched_at_utc": _utc_now_iso(),
            "status": "error",
            "yields_pct": {t: None for t in col_map.values()},
        }

    def _parse_us_date(row: dict[str, str]) -> datetime:
        return datetime.strptime(row["Date"].strip(), "%m/%d/%Y")

    latest = max(rows, key=_parse_us_date)
    iso_date = _parse_us_date(latest).strftime("%Y-%m-%d")
    curve = {
        tenor: _to_float_pl(latest.get(col_name))
        for col_name, tenor in col_map.items()
    }
    populated = sum(1 for v in curve.values() if v is not None)
    return {
        "source_name": "U.S. Department of the Treasury (Daily Par Yield Curve)",
        "source_url": source_url,
        "as_of_date": iso_date,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if populated >= 5 else "partial",
        "yields_pct": curve,
    }


def fetch_us_treasury_curve(year: int | None = None, timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    target_year = year or datetime.now(timezone.utc).year
    for yr in (target_year, target_year - 1):
        url = (
            f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
            f"daily-treasury-rates.csv/{yr}/all?type=daily_treasury_yield_curve"
            f"&field_tdr_date_value={yr}&page&_format=csv"
        )
        resp = requests.get(url, headers=HEADERS, timeout=timeout)
        if resp.status_code == 200 and "Date" in resp.text[:120]:
            parsed = parse_us_treasury_csv(resp.text, source_url=url)
            if parsed["as_of_date"] is not None:
                return parsed
    raise RuntimeError("Nie udalo sie pobrac krzywej US Treasury dla biezacego ani poprzedniego roku.")


def load_mf_retail_offer(filepath: str | Path = "data/mf_retail_offer.json") -> dict[str, Any]:
    path = Path(filepath)
    if not path.exists():
        raise FileNotFoundError(f"Brak pliku oferty MF: {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)