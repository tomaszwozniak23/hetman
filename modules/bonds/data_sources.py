"""Oficjalne zrodla danych (NBP, ECB, US Treasury, FRED PL, WGB PL, MF) bez blokad JS."""

from __future__ import annotations

import csv
import io
import json
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests
from bs4 import BeautifulSoup

DEFAULT_TIMEOUT = 15
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "pl-PL,pl;q=0.9,en-US;q=0.8",
}

NBP_RATES_XML_URL = "https://static.nbp.pl/dane/stopy/stopy_procentowe.xml"
NBP_RATES_ARCHIVE_XML_URL = "https://static.nbp.pl/dane/stopy/stopy_procentowe_archiwum.xml"
NBP_FX_TABLE_A_URL = "https://api.nbp.pl/api/exchangerates/tables/A/?format=json"
ECB_EUR_CURVE_URL = (
    "https://data-api.ecb.europa.eu/service/data/YC/"
    "B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M+SR_6M+SR_1Y+SR_2Y+SR_3Y+SR_5Y+SR_10Y"
    "?lastNObservations=120&format=csvdata"
)
ECB_PL_10Y_URL = (
    "https://data-api.ecb.europa.eu/service/data/IRS/"
    "M.PL.L.L40.CI.0000.PLN.N.Z?lastNObservations=36&format=csvdata"
)
FRED_PL_3M_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=IR3TIB01PLM156N"
WGB_POLAND_URL = "https://www.worldgovernmentbonds.com/country/poland/"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _to_float_pl(raw: str | None) -> float | None:
    if raw is None:
        return None
    cleaned = raw.strip().replace("\xa0", "").replace(" ", "").replace("%", "").replace(",", ".")
    if not cleaned or cleaned.upper() in {"N/A", "NA", "NULL", "-", "."}:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _decode_xml_payload(payload: str | bytes) -> str:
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
    cleaned_xml = _decode_xml_payload(xml_payload)
    root = ET.fromstring(cleaned_xml)

    containers = [
        el for el in root.iter()
        if el.tag in {"pozycje", "tabela"} and el.attrib.get("obowiazuje_od")
    ]

    history_ref: list[dict[str, Any]] = []
    if containers:
        sorted_c = sorted(containers, key=lambda el: el.attrib.get("obowiazuje_od", ""))
        for el in sorted_c:
            dt = el.attrib.get("obowiazuje_od")
            for pos in el.findall("pozycja"):
                if pos.attrib.get("id", "").strip().lower() == "ref":
                    v = _to_float_pl(pos.attrib.get("oprocentowanie"))
                    if dt and v is not None:
                        history_ref.append({"date": dt, "val": round(v, 4)})
        latest_container = sorted_c[-1]
        effective_date = latest_container.attrib.get("obowiazuje_od")
        positions = latest_container.findall("pozycja")
    else:
        effective_date = root.attrib.get("obowiazuje_od")
        positions = root.findall(".//pozycja")

    rates: dict[str, float] = {}
    position_dates: dict[str, str] = {}
    for pos in positions:
        rate_id = pos.attrib.get("id", "").strip().lower()
        val = _to_float_pl(pos.attrib.get("oprocentowanie"))
        pos_date = (pos.attrib.get("obowiazuje_od") or "").strip()
        if rate_id and val is not None:
            rates[rate_id] = val
        if rate_id and pos_date:
            position_dates[rate_id] = pos_date

    if not effective_date:
        if "ref" in position_dates:
            effective_date = position_dates["ref"]
        elif position_dates:
            effective_date = max(position_dates.values())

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
        "history_ref": history_ref[-36:],
    }


def fetch_nbp_rates(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    live_data: dict[str, Any] | None = None
    archive_history: list[dict[str, Any]] = []

    try:
        resp_arch = requests.get(NBP_RATES_ARCHIVE_XML_URL, headers=HEADERS, timeout=timeout)
        if resp_arch.status_code == 200:
            parsed_arch = parse_nbp_rates_xml(resp_arch.content, source_url=NBP_RATES_ARCHIVE_XML_URL)
            archive_history = parsed_arch.get("history_ref") or []
            if parsed_arch["status"] == "live":
                live_data = parsed_arch
    except Exception:
        pass

    try:
        resp = requests.get(NBP_RATES_XML_URL, headers=HEADERS, timeout=timeout)
        resp.raise_for_status()
        parsed_now = parse_nbp_rates_xml(resp.content, source_url=NBP_RATES_XML_URL)
        if parsed_now["status"] == "live":
            if archive_history:
                parsed_now["history_ref"] = archive_history
            return parsed_now
    except Exception:
        pass

    if live_data is not None:
        return live_data
    raise RuntimeError("Nie udalo sie pobrac stop NBP.")


def parse_nbp_fx_json(payload: list[dict[str, Any]]) -> dict[str, Any]:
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
    tenor_map = {
        "SR_3M": "3M", "SR_6M": "6M", "SR_1Y": "1Y", "SR_2Y": "2Y",
        "SR_3Y": "3Y", "SR_5Y": "5Y", "SR_10Y": "10Y", "SR_30Y": "30Y",
    }
    history: dict[str, list[dict[str, Any]]] = {t: [] for t in tenor_map.values()}
    latest_date_per_tenor: dict[str, str] = {}
    curve: dict[str, float | None] = {t: None for t in tenor_map.values()}
    as_of_date: str | None = None

    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        code = (row.get("DATA_TYPE_FM") or "").strip()
        if code in tenor_map:
            tenor = tenor_map[code]
            val = _to_float_pl(row.get("OBS_VALUE"))
            period = (row.get("TIME_PERIOD") or "").strip()
            if val is not None and period:
                rounded = round(val, 4)
                history[tenor].append({"date": period, "val": rounded})
                if tenor not in latest_date_per_tenor or period >= latest_date_per_tenor[tenor]:
                    latest_date_per_tenor[tenor] = period
                    curve[tenor] = rounded
                if as_of_date is None or period > as_of_date:
                    as_of_date = period

    for tenor in history:
        history[tenor].sort(key=lambda x: x["date"])

    populated = sum(1 for v in curve.values() if v is not None)
    return {
        "source_name": "European Central Bank (Euro Area AAA Spot Curve)",
        "source_url": ECB_EUR_CURVE_URL,
        "as_of_date": as_of_date,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if populated >= 5 else "partial",
        "yields_pct": curve,
        "history": {k: v for k, v in history.items() if v},
    }


def fetch_ecb_eur_curve(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    resp = requests.get(ECB_EUR_CURVE_URL, headers=HEADERS, timeout=timeout)
    resp.raise_for_status()
    return parse_ecb_eur_curve_csv(resp.text)


def parse_ecb_pl_10y_csv(csv_text: str) -> dict[str, Any]:
    reader = csv.DictReader(io.StringIO(csv_text))
    history: list[dict[str, Any]] = []
    latest_period: str | None = None
    latest_val: float | None = None

    for row in reader:
        period = (row.get("TIME_PERIOD") or "").strip()
        val = _to_float_pl(row.get("OBS_VALUE"))
        if period and val is not None:
            rounded = round(val, 4)
            history.append({"date": period, "val": rounded})
            if latest_period is None or period > latest_period:
                latest_period = period
                latest_val = rounded

    history.sort(key=lambda x: x["date"])
    return {
        "source_name": "European Central Bank (Poland 10Y Long-Term Yield, monthly)",
        "source_url": ECB_PL_10Y_URL,
        "as_of_date": latest_period,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if latest_val is not None else "error",
        "yield_10y_pct": latest_val,
        "history": history,
    }


def fetch_ecb_pl_10y(timeout: int = DEFAULT_TIMEOUT) -> dict[str, Any]:
    resp = requests.get(ECB_PL_10Y_URL, headers=HEADERS, timeout=timeout)
    resp.raise_for_status()
    return parse_ecb_pl_10y_csv(resp.text)


def parse_us_treasury_csv(csv_text: str, source_url: str = "") -> dict[str, Any]:
    col_map = {
        "3 Mo": "3M", "6 Mo": "6M", "1 Yr": "1Y", "2 Yr": "2Y",
        "3 Yr": "3Y", "5 Yr": "5Y", "10 Yr": "10Y", "30 Yr": "30Y",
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
            "history": {},
        }

    def _parse_us_date(row: dict[str, str]) -> datetime:
        return datetime.strptime(row["Date"].strip(), "%m/%d/%Y")

    sorted_rows = sorted(rows, key=_parse_us_date)
    latest = sorted_rows[-1]
    iso_date = _parse_us_date(latest).strftime("%Y-%m-%d")
    curve = {tenor: _to_float_pl(latest.get(col_name)) for col_name, tenor in col_map.items()}

    history: dict[str, list[dict[str, Any]]] = {t: [] for t in col_map.values()}
    for r in sorted_rows[-130:]:
        dt_str = _parse_us_date(r).strftime("%Y-%m-%d")
        for col_name, tenor in col_map.items():
            v = _to_float_pl(r.get(col_name))
            if v is not None:
                history[tenor].append({"date": dt_str, "val": round(v, 4)})

    populated = sum(1 for v in curve.values() if v is not None)
    return {
        "source_name": "U.S. Department of the Treasury (Daily Par Yield Curve)",
        "source_url": source_url,
        "as_of_date": iso_date,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if populated >= 5 else "partial",
        "yields_pct": curve,
        "history": {k: v for k, v in history.items() if v},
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
    raise RuntimeError("Nie udalo sie pobrac krzywej US Treasury.")


def parse_stooq_history_csv(csv_text: str) -> list[dict[str, Any]]:
    """Zachowane dla kompatybilnosci testow (gdy uzytkownik wgra wlasny CSV ze Stooq)."""
    lines = [ln.strip() for ln in csv_text.splitlines() if ln.strip()]
    if len(lines) < 2:
        return []
    hdr = lines[0].lower()
    if not (hdr.startswith("date,") or hdr.startswith("data,")):
        return []
    out: list[dict[str, Any]] = []
    for row in csv.DictReader(io.StringIO("\n".join(lines))):
        dt = (row.get("Date") or row.get("Data") or "").strip()
        val = _to_float_pl(row.get("Close") or row.get("Zamkniecie"))
        if dt and val is not None and (-1.0 <= val <= 20.0):
            out.append({"date": dt, "val": round(val, 4)})
    out.sort(key=lambda x: x["date"])
    return out[-130:]


def parse_wgb_poland_html(html_text: str) -> dict[str, float | None]:
    """Parsuje tabele polskiej krzywej rentownosci z worldgovernmentbonds.com (3M-10Y)."""
    soup = BeautifulSoup(html_text, "html.parser")
    wanted = {
        "3 months": "3M", "3m": "3M",
        "6 months": "6M", "6m": "6M",
        "1 year": "1Y", "1y": "1Y",
        "2 years": "2Y", "2y": "2Y",
        "3 years": "3Y", "3y": "3Y",
        "5 years": "5Y", "5y": "5Y",
        "10 years": "10Y", "10y": "10Y",
    }
    out: dict[str, float | None] = {t: None for t in ("3M", "6M", "1Y", "2Y", "3Y", "5Y", "10Y")}

    for tr in soup.find_all("tr"):
        cells = [re.sub(r"\s+", " ", td.get_text(" ", strip=True)) for td in tr.find_all(["th", "td"])]
        if len(cells) < 2:
            continue
        tenor_hit: str | None = None
        for c in cells[:2]:
            cl = c.lower().strip()
            if cl in wanted:
                tenor_hit = wanted[cl]
                break
        if tenor_hit and out[tenor_hit] is None:
            for c in cells[1:4]:
                if "%" in c or re.match(r"^\d+[.,]\d{2,4}$", c):
                    val = _to_float_pl(c)
                    if val is not None and (0.5 <= val <= 18.0):
                        out[tenor_hit] = round(val, 4)
                        break
    return out


def fetch_pl_market_curve_open(timeout: int = 15) -> dict[str, Any]:
    """Pobiera polska krzywa 3M-10Y (WorldGovernmentBonds) + historie 3M interbank z FRED (bez JS)."""
    yields: dict[str, float | None] = {t: None for t in ("3M", "6M", "1Y", "2Y", "3Y", "5Y", "10Y")}
    history: dict[str, list[dict[str, Any]]] = {}
    as_of_date: str | None = None

    # 1. WorldGovernmentBonds (pelna dzienna krzywa Polski 1Y, 2Y, 3Y, 5Y, 10Y)
    try:
        r = requests.get(WGB_POLAND_URL, headers=HEADERS, timeout=timeout)
        if r.status_code == 200 and len(r.text) > 5000:
            parsed = parse_wgb_poland_html(r.text)
            for k, v in parsed.items():
                if v is not None:
                    yields[k] = v
            if any(v is not None for v in yields.values()):
                as_of_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    except Exception:
        pass

    # 2. FRED CSV (Polska 3M interbank/WIBOR - 36 miesiecy historii, bez klucza i bez JS)
    try:
        rf = requests.get(FRED_PL_3M_URL, headers=HEADERS, timeout=timeout)
        if rf.status_code == 200 and "IR3TIB01PLM156N" in rf.text[:100]:
            pts = []
            for row in csv.DictReader(io.StringIO(rf.text)):
                dt = (row.get("observation_date") or row.get("DATE") or "").strip()
                v = _to_float_pl(row.get("IR3TIB01PLM156N"))
                if dt and v is not None:
                    pts.append({"date": dt, "val": round(v, 4)})
            if pts:
                history["3M"] = pts[-36:]
                if yields["3M"] is None:
                    yields["3M"] = pts[-1]["val"]
                if as_of_date is None:
                    as_of_date = pts[-1]["date"]
    except Exception:
        pass

    populated = sum(1 for v in yields.values() if v is not None)
    return {
        "source_name": "Polska Krzywa Rynkowa (WorldGovernmentBonds + FRED 3M)",
        "source_url": WGB_POLAND_URL,
        "as_of_date": as_of_date,
        "fetched_at_utc": _utc_now_iso(),
        "status": "live" if populated >= 4 else ("partial" if populated >= 1 else "unavailable"),
        "yields_pct": yields,
        "history": history,
    }


def load_mf_retail_offer(filepath: str | Path = "data/mf_retail_offer.json") -> dict[str, Any]:
    path = Path(filepath)
    if not path.exists():
        raise FileNotFoundError(f"Brak pliku oferty MF: {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)