r"""
HETMAN — Otwarte źródła makro, surowców, frachtu, UE (Eurostat/EBC) i geopolityki (GPR).
Uruchom bezpośrednio: .\.venv\Scripts\python.exe modules\macro_open_sources.py
Albo podepnij w swoim głównym eksporterze:
    from modules.macro_open_sources import enrich_macro_bundle
    bundle = enrich_macro_bundle(bundle)
"""

from __future__ import annotations

import io
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import requests
from modules.env_config import get_dbnomics_headers

try:
    import yfinance as yf
except ImportError:
    yf = None

ROOT = Path(__file__).resolve().parents[1]
BUNDLE_PATH = ROOT / "web" / "data" / "macro_lab_bundle.json"
CACHE_PATH = ROOT / "data" / "macro_open_cache.json"

HEADERS = {
    "User-Agent": "HetmanResearchTerminal/1.0 (educational quantitative research)",
    "Accept": "application/json, text/csv, */*",
}
TIMEOUT = 25


def _clean_points(pairs: list[tuple[str, float]]) -> list[dict[str, Any]]:
    by_date: dict[str, float] = {}
    for d, v in pairs:
        if not d:
            continue
        try:
            fv = float(v)
        except (TypeError, ValueError):
            continue
        if math.isfinite(fv):
            by_date[str(d)[:10]] = round(fv, 6)
    return [{"date": k, "value": by_date[k]} for k in sorted(by_date)]


def _make_series(
    series_id: str,
    name: str,
    category: str,
    frequency: str,
    source: str,
    values: list[dict[str, Any]],
    is_rate: bool = False,
) -> dict[str, Any] | None:
    if len(values) < 5:
        return None
    return {
        "id": series_id,
        "name": name,
        "category": category,
        "frequency": frequency,
        "is_rate": is_rate,
        "source": source,
        "last_date": values[-1]["date"],
        "values": values,
    }


# ---------------------------------------------------------------------------
# 1. YFINANCE: Surowce, Metale, Energia, Rolnictwo, Logistyka/Fracht + Syntetyki PLN
# ---------------------------------------------------------------------------
YF_SPEC = [
    # (id, ticker, nazwa, kategoria, is_rate)
    ("COMM_COPPER", "HG=F", "Miedź (COMEX HG=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_SILVER", "SI=F", "Srebro (COMEX SI=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_GOLD", "GC=F", "Złoto (COMEX GC=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_PLATINUM", "PL=F", "Platyna (NYMEX PL=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_BRENT", "BZ=F", "Ropa Brent (ICE BZ=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_WTI", "CL=F", "Ropa WTI (NYMEX CL=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_NATGAS_US", "NG=F", "Gaz ziemny US Henry Hub (NG=F · USD)", "Surowce i Metale (dzienne)", False),
    ("COMM_WHEAT", "ZW=F", "Pszenica (CBOT ZW=F · USD)", "Surowce Rolne (dzienne)", False),
    ("COMM_CORN", "ZC=F", "Kukurydza (CBOT ZC=F · USD)", "Surowce Rolne (dzienne)", False),
    ("COMM_SOYBEAN", "ZS=F", "Soja (CBOT ZS=F · USD)", "Surowce Rolne (dzienne)", False),
    ("ETF_COPX", "COPX", "Global X Copper Miners ETF (COPX)", "Surowce i Metale (dzienne)", False),
    ("ETF_URA", "URA", "Global X Uranium ETF (URA)", "Surowce i Metale (dzienne)", False),
    ("ETF_LIT", "LIT", "Global X Lithium & Battery ETF (LIT)", "Surowce i Metale (dzienne)", False),
    ("LOG_BDRY", "BDRY", "Fracht masowy Dry Bulk ETF (BDRY · proxy BDI)", "Logistyka i Fracht", False),
    ("LOG_IYT", "IYT", "US Transportation Index ETF (IYT)", "Logistyka i Fracht", False),
    ("LOG_ZIM", "ZIM", "ZIM Integrated Shipping (kontenery)", "Logistyka i Fracht", False),
    ("LOG_MAERSK", "MAERSK-B.CO", "A.P. Moller-Maersk B (fracht kontenerowy)", "Logistyka i Fracht", False),
    ("FX_DXY", "DX-Y.NYB", "Indeks Dolara USA (DXY)", "Waluty i Ryzyko Globalne", False),
    ("VOL_VIX_YF", "^VIX", "Indeks zmienności VIX (CBOE)", "Waluty i Ryzyko Globalne", True),
    ("FX_USDPLN_YF", "PLN=X", "USD/PLN (rynek międzybankowy)", "Waluty i Ryzyko Globalne", False),
]


def fetch_yfinance_pack(period: str = "10y") -> tuple[list[dict[str, Any]], dict[str, str]]:
    out: list[dict[str, Any]] = []
    status: dict[str, str] = {}
    if yf is None:
        return out, {"yfinance_open": "missing_package"}

    tickers = [row[1] for row in YF_SPEC]
    try:
        df = yf.download(
            tickers=tickers,
            period=period,
            interval="1d",
            auto_adjust=True,
            progress=False,
            group_by="ticker",
            threads=True,
        )
    except Exception as exc:
        return out, {"yfinance_open": f"error:{exc}"}

    by_id: dict[str, list[dict[str, Any]]] = {}
    for sid, ticker, name, cat, is_rate in YF_SPEC:
        try:
            sub = df[ticker] if isinstance(df.columns, pd.MultiIndex) and ticker in df.columns.get_level_values(0) else df
            close = sub["Close"].dropna() if "Close" in sub else pd.Series(dtype=float)
            pts = _clean_points([(idx.strftime("%Y-%m-%d"), val) for idx, val in close.items()])
            item = _make_series(sid, name, cat, "daily", f"yfinance ({ticker})", pts, is_rate=is_rate)
            if item:
                out.append(item)
                by_id[sid] = pts
                status[sid] = "online"
            else:
                status[sid] = "empty"
        except Exception as exc:
            status[sid] = f"error:{exc}"

    # Syntetyczne surowce przeliczone na PLN (złoto pod KGHM i Orlen!)
    usd_map = {p["date"]: p["value"] for p in by_id.get("FX_USDPLN_YF", [])}
    synth_defs = [
        ("COMM_COPPER_PLN", "COMM_COPPER", "Miedź w PLN (HG=F × USD/PLN · kluczowe dla KGHM)", "Surowce i Metale (dzienne)"),
        ("COMM_SILVER_PLN", "COMM_SILVER", "Srebro w PLN (SI=F × USD/PLN)", "Surowce i Metale (dzienne)"),
        ("COMM_BRENT_PLN", "COMM_BRENT", "Ropa Brent w PLN (BZ=F × USD/PLN · kluczowe dla Orlen)", "Surowce i Metale (dzienne)"),
    ]
    for new_id, base_id, label, cat in synth_defs:
        base_pts = by_id.get(base_id, [])
        merged = [(p["date"], p["value"] * usd_map[p["date"]]) for p in base_pts if p["date"] in usd_map]
        item = _make_series(new_id, label, cat, "daily", "Syntetyk HETMAN (yfinance × USD/PLN)", _clean_points(merged))
        if item:
            out.append(item)
            status[new_id] = "online"

    return out, status


# ---------------------------------------------------------------------------
# 2. DBNOMICS · IMF PCPS (Surowce globalne, Gaz TTF, Węgiel, Nawozy dla Azotów)
# ---------------------------------------------------------------------------
IMF_PCPS_SPEC = [
    ("IMF_PCOPP", "PCOPP", "USD", "Miedź LME (IMF PCPS · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PNGASEU", "PNGASEU", "USD", "Gaz ziemny Europa TTF (IMF · USD/MMBtu)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PCOALAU", "PCOALAU", "USD", "Węgiel energetyczny (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PIORECR", "PIORECR", "USD", "Ruda żelaza (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PALUM", "PALUM", "USD", "Aluminium LME (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PNICK", "PNICK", "USD", "Nikiel LME (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PZINC", "PZINC", "USD", "Cynk LME (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PDAP", "PDAP", "USD", "Nawozy fosforowe DAP (IMF · USD/t · Azoty)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PUREA", "PUREA", "USD", "Mocznik / Nawozy azotowe Urea (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PPOTASH", "PPOTASH", "USD", "Potas / Chlorek potasu (IMF · USD/t)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PNRG", "PNRG", "IX", "Indeks cen energii świata (IMF PCPS · 2016=100)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PMETA", "PMETA", "IX", "Indeks metali przemysłowych świata (IMF · 2016=100)", "Surowce i Nawozy (IMF · miesięczne)"),
    ("IMF_PFOOD", "PFOOD", "IX", "Indeks światowych cen żywności (IMF · 2016=100)", "Surowce i Nawozy (IMF · miesięczne)"),
]


def _normalize_period(p: str) -> str | None:
    s = str(p).strip()
    if len(s) == 7 and s[4] == "-":
        return f"{s}-01"
    if len(s) == 10 and s[4] == "-":
        return s
    if "-S1" in s:
        return f"{s[:4]}-01-01"
    if "-S2" in s:
        return f"{s[:4]}-07-01"
    if "-Q1" in s:
        return f"{s[:4]}-03-01"
    if "-Q2" in s:
        return f"{s[:4]}-06-01"
    if "-Q3" in s:
        return f"{s[:4]}-09-01"
    if "-Q4" in s:
        return f"{s[:4]}-12-01"
    return None


def fetch_dbnomics_imf() -> tuple[list[dict[str, Any]], dict[str, str]]:
    out: list[dict[str, Any]] = []
    status: dict[str, str] = {}
    session = requests.Session()
    session.headers.update(HEADERS)

    for sid, code, unit, name, cat in IMF_PCPS_SPEC:
        loaded = False
        last_err = "not_found"
        for try_unit in [unit, "IX" if unit == "USD" else "USD"]:
            url = f"https://api.db.nomics.world/v22/series/IMF/PCPS/M.W00.{code}.{try_unit}?observations=1"
            try:
                resp = session.get(url, timeout=TIMEOUT)
                if resp.status_code != 200:
                    last_err = f"http_{resp.status_code}"
                    continue
                docs = resp.json().get("series", {}).get("docs", [])
                if not docs:
                    continue
                doc = docs[0]
                periods = doc.get("period", [])
                vals = doc.get("value", [])
                pairs = []
                for p, v in zip(periods, vals):
                    dt = _normalize_period(p)
                    if dt and dt >= "2010-01-01" and v not in (None, "NA"):
                        pairs.append((dt, v))
                item = _make_series(sid, name, cat, "monthly", f"DBnomics · IMF/PCPS ({code})", _clean_points(pairs))
                if item:
                    out.append(item)
                    status[sid] = "online"
                    loaded = True
                    break
            except Exception as exc:
                last_err = f"error:{exc}"
        if not loaded:
            status[sid] = last_err

    return out, status


# ---------------------------------------------------------------------------
# 3. EUROSTAT API (Polska, Niemcy, UE-27 — bez klucza API)
# ---------------------------------------------------------------------------
EUROSTAT_SPEC = [
    # (prefix, dataset, params, opis_bazowy, frequency, is_rate)
    ("EU_HICP", "prc_hicp_manr", "coicop=CP00&unit=RCH_A", "Inflacja HICP r/r (%)", "monthly", True),
    ("EU_UNEMP", "une_rt_m", "s_adj=SA&age=TOTAL&unit=PC_ACT&sex=T", "Stopa bezrobocia SA (%)", "monthly", True),
    ("EU_INDPROD", "sts_inpr_m", "nace_r2=B-D&s_adj=SCA&unit=I21", "Produkcja przemysłowa (2021=100)", "monthly", False),
    ("EU_RETAIL", "sts_trtu_m", "nace_r2=G47&s_adj=SCA&unit=I21", "Sprzedaż detaliczna wolumen (2021=100)", "monthly", False),
    ("EU_ELEC_IND", "nrg_pc_205", "product=6000&nrg_cons=MWH500-1999&unit=KWH&tax=X_TAX&currency=EUR", "Cena prądu dla przemysłu (EUR/kWh)", "monthly", False),
    ("EU_GAS_IND", "nrg_pc_203", "product=4100&nrg_cons=GJ10000-99999&unit=KWH&tax=X_TAX&currency=EUR", "Cena gazu dla przemysłu (EUR/kWh)", "monthly", False),
]
EUROSTAT_GEOS = [("PL", "Polska"), ("DE", "Niemcy"), ("EU27_2020", "UE-27")]


def _decode_jsonstat(payload: dict[str, Any]) -> dict[str, list[tuple[str, float]]]:
    dims = payload.get("id", [])
    sizes = payload.get("size", [])
    dim_meta = payload.get("dimension", {})
    values = payload.get("value", {})
    if "geo" not in dims or "time" not in dims:
        return {}

    strides: list[int] = [1] * len(sizes)
    for i in range(len(sizes) - 2, -1, -1):
        strides[i] = strides[i + 1] * sizes[i + 1]

    def _index_map(dim_name: str) -> dict[str, int]:
        idx = dim_meta[dim_name]["category"]["index"]
        if isinstance(idx, list):
            return {code: pos for pos, code in enumerate(idx)}
        return {code: int(pos) for code, pos in idx.items()}

    geo_pos = dims.index("geo")
    time_pos = dims.index("time")
    geo_map = _index_map("geo")
    time_map = _index_map("time")

    base_offset = 0
    for i, d in enumerate(dims):
        if d in ("geo", "time"):
            continue
        # Bierz pierwszy element z pozostałych jednowymiarowych osi
        base_offset += 0 * strides[i]

    result: dict[str, list[tuple[str, float]]] = {}
    for g_code, g_i in geo_map.items():
        pts: list[tuple[str, float]] = []
        for t_code, t_i in time_map.items():
            flat = base_offset + g_i * strides[geo_pos] + t_i * strides[time_pos]
            raw = values.get(str(flat)) if isinstance(values, dict) else (values[flat] if flat < len(values) else None)
            dt = _normalize_period(t_code)
            if raw is not None and dt:
                pts.append((dt, raw))
        result[g_code] = pts
    return result


def fetch_eurostat_pack() -> tuple[list[dict[str, Any]], dict[str, str]]:
    out: list[dict[str, Any]] = []
    status: dict[str, str] = {}
    session = requests.Session()
    session.headers.update(HEADERS)
    geo_query = "&".join(f"geo={g}" for g, _ in EUROSTAT_GEOS)

    for prefix, dataset, params, label, freq, is_rate in EUROSTAT_SPEC:
        url = (
            f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
            f"{dataset}?format=JSON&{params}&{geo_query}&sinceTimePeriod=2015-01"
        )
        try:
            resp = session.get(url, timeout=TIMEOUT)
            if resp.status_code != 200:
                status[prefix] = f"http_{resp.status_code}"
                continue
            decoded = _decode_jsonstat(resp.json())
            for g_code, g_label in EUROSTAT_GEOS:
                short_geo = "EU27" if g_code.startswith("EU27") else g_code
                sid = f"{prefix}_{short_geo}"
                pts = _clean_points(decoded.get(g_code, []))
                item = _make_series(
                    sid,
                    f"{g_label} · {label}",
                    "Unia Europejska i Polska (Eurostat)",
                    freq,
                    f"Eurostat ({dataset})",
                    pts,
                    is_rate=is_rate,
                )
                if item:
                    out.append(item)
                    status[sid] = "online"
                else:
                    status[sid] = "empty"
        except Exception as exc:
            status[prefix] = f"error:{exc}"

    return out, status


# ---------------------------------------------------------------------------
# 4. ECB DATA PORTAL (Europejskie stopy procentowe i podaż pieniądza M3)
# ---------------------------------------------------------------------------
ECB_SPEC = [
    ("ECB_DFR", "FM/B.U2.EUR.4F.KR.DFR.LEV", "Stopa depozytowa EBC (DFR · %)", "daily", True),
    ("ECB_MRO", "FM/B.U2.EUR.4F.KR.MRR_FR.LEV", "Główna stopa refinansowa EBC (MRO · %)", "daily", True),
    ("ECB_EURIBOR_3M", "FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA", "EURIBOR 3M (miesięczny · %)", "monthly", True),
    ("ECB_M3_YOY", "BSI/M.U2.Y.V.M30.X.I.U2.2300.Z01.A", "Podaż pieniądza M3 strefy Euro (r/r %)", "monthly", True),
]


def fetch_ecb_pack() -> tuple[list[dict[str, Any]], dict[str, str]]:
    out: list[dict[str, Any]] = []
    status: dict[str, str] = {}
    session = requests.Session()
    session.headers.update(HEADERS)

    for sid, path, name, freq, is_rate in ECB_SPEC:
        url = f"https://data-api.ecb.europa.eu/service/data/{path}?startPeriod=2015-01-01&format=csvdata"
        try:
            resp = session.get(url, timeout=TIMEOUT)
            if resp.status_code != 200:
                status[sid] = f"http_{resp.status_code}"
                continue
            df = pd.read_csv(io.StringIO(resp.text))
            if "TIME_PERIOD" not in df.columns or "OBS_VALUE" not in df.columns:
                status[sid] = "parse_error"
                continue
            pairs = []
            for t, v in zip(df["TIME_PERIOD"], df["OBS_VALUE"]):
                dt = _normalize_period(str(t))
                if dt:
                    pairs.append((dt, v))
            item = _make_series(sid, name, "Europejskie Stopy Procentowe (EBC)", freq, f"ECB Data Portal ({path.split('/')[0]})", _clean_points(pairs), is_rate=is_rate)
            if item:
                out.append(item)
                status[sid] = "online"
            else:
                status[sid] = "empty"
        except Exception as exc:
            status[sid] = f"error:{exc}"

    return out, status


# ---------------------------------------------------------------------------
# 5. NY FED GSCPI (Global Supply Chain Pressure Index — Baltic Dry + Harpex + Air)
# ---------------------------------------------------------------------------
def fetch_nyfed_gscpi() -> tuple[list[dict[str, Any]], dict[str, str]]:
    url = "https://www.newyorkfed.org/medialibrary/research/interactives/gscpi/downloads/gscpi_data.xlsx"
    try:
        resp = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
        if resp.status_code != 200:
            return [], {"NYFED_GSCPI": f"http_{resp.status_code}"}
        df = pd.read_excel(io.BytesIO(resp.content), sheet_name="GSCPI Monthly Data")
        date_col = df.columns[0]
        val_col = df.columns[1]
        pairs = []
        for raw_d, raw_v in zip(df[date_col], df[val_col]):
            ts = pd.to_datetime(raw_d, errors="coerce")
            if pd.isna(ts):
                continue
            pairs.append((ts.strftime("%Y-%m-01"), raw_v))
        item = _make_series(
            "NYFED_GSCPI",
            "Global Supply Chain Pressure Index (NY Fed GSCPI · SD)",
            "Logistyka i Fracht",
            "monthly",
            "Federal Reserve Bank of New York (GSCPI)",
            _clean_points(pairs),
            is_rate=True,
        )
        return ([item] if item else []), {"NYFED_GSCPI": "online" if item else "empty"}
    except Exception as exc:
        return [], {"NYFED_GSCPI": f"error:{exc}"}


# ---------------------------------------------------------------------------
# 6. GEOPOLITYKA I WOJNA W UKRAINIE (Caldara-Iacoviello GPR Index)
# ---------------------------------------------------------------------------
def fetch_gpr_geopolitics() -> tuple[list[dict[str, Any]], dict[str, str]]:
    out: list[dict[str, Any]] = []
    status: dict[str, str] = {}

    # A) Miesięczny GPR z indeksami krajowymi (Ukraina, Polska, Rosja, Niemcy, USA)
    url_m = "https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls"
    try:
        resp = requests.get(url_m, headers=HEADERS, timeout=TIMEOUT)
        if resp.status_code == 200:
            df = pd.read_excel(io.BytesIO(resp.content))
            date_col = next((c for c in df.columns if str(c).lower() in ("month", "date")), df.columns[0])
            dates = pd.to_datetime(df[date_col], errors="coerce")
            col_specs = [
                ("GPR_GLOBAL_M", "GPR", "Globalny Indeks Ryzyka Geopolitycznego (GPR · mies.)"),
                ("GPR_THREATS_M", "GPRT", "Geopolityka: Groźby wojenne (GPR Threats · mies.)"),
                ("GPR_ACTS_M", "GPRA", "Geopolityka: Akty wojenne (GPR Acts · mies.)"),
                ("GPR_UKRAINE", "GPRC_UKR", "Ryzyko Geopolityczne — UKRAINA (GPRC_UKR)"),
                ("GPR_POLAND", "GPRC_POL", "Ryzyko Geopolityczne — POLSKA (GPRC_POL)"),
                ("GPR_RUSSIA", "GPRC_RUS", "Ryzyko Geopolityczne — ROSJA (GPRC_RUS)"),
                ("GPR_GERMANY", "GPRC_DEU", "Ryzyko Geopolityczne — NIEMCY (GPRC_DEU)"),
                ("GPR_USA", "GPRC_USA", "Ryzyko Geopolityczne — USA (GPRC_USA)"),
            ]
            for sid, col, name in col_specs:
                if col not in df.columns:
                    continue
                pairs = [
                    (dt.strftime("%Y-%m-01"), v)
                    for dt, v in zip(dates, df[col])
                    if not pd.isna(dt) and dt.year >= 2010
                ]
                item = _make_series(sid, name, "Geopolityka i Wojna (GPR Index)", "monthly", "Caldara & Iacoviello (AER · GPR)", _clean_points(pairs), is_rate=True)
                if item:
                    out.append(item)
                    status[sid] = "online"
        else:
            status["GPR_MONTHLY"] = f"http_{resp.status_code}"
    except Exception as exc:
        status["GPR_MONTHLY"] = f"error:{exc}"

    # B) Dzienny GPR (bezpośrednie korelacje z dziennymi stopami zwrotu GPW)
    url_d = "https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.xls"
    try:
        resp = requests.get(url_d, headers=HEADERS, timeout=TIMEOUT)
        if resp.status_code == 200:
            df = pd.read_excel(io.BytesIO(resp.content))
            date_col = next((c for c in df.columns if str(c).lower() in ("date", "day")), df.columns[0])
            dates = pd.to_datetime(df[date_col], errors="coerce")
            for sid, col, name in [
                ("GPR_DAILY", "GPRD", "Dzienny Indeks Ryzyka Geopolitycznego (GPR Daily)"),
                ("GPR_DAILY_ACT", "GPRD_ACT", "Dzienny Indeks Aktów Wojennych (GPRD Acts)"),
                ("GPR_DAILY_THREAT", "GPRD_THREAT", "Dzienny Indeks Gróźb Geopolitycznych (GPRD Threats)"),
            ]:
                if col not in df.columns:
                    continue
                pairs = [
                    (dt.strftime("%Y-%m-%d"), v)
                    for dt, v in zip(dates, df[col])
                    if not pd.isna(dt) and dt.year >= 2018
                ]
                item = _make_series(sid, name, "Geopolityka i Wojna (GPR Index)", "daily", "Caldara & Iacoviello (GPR Daily)", _clean_points(pairs), is_rate=True)
                if item:
                    out.append(item)
                    status[sid] = "online"
        else:
            status["GPR_DAILY"] = f"http_{resp.status_code}"
    except Exception as exc:
        status["GPR_DAILY"] = f"error:{exc}"

    return out, status


# ---------------------------------------------------------------------------
# Cache + bezpieczne łączenie z istniejącym macro_lab_bundle.json
# ---------------------------------------------------------------------------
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


def enrich_macro_bundle(bundle: dict[str, Any]) -> dict[str, Any]:
    cache = _load_cache()
    fetched: list[dict[str, Any]] = []
    all_status: dict[str, str] = {}

    for label, fn in [
        ("yfinance surowce/fracht", fetch_yfinance_pack),
        ("DBnomics IMF surowce/nawozy", fetch_dbnomics_imf),
        ("Eurostat PL/DE/UE", fetch_eurostat_pack),
        ("ECB stopy/M3", fetch_ecb_pack),
        ("NY Fed GSCPI", fetch_nyfed_gscpi),
        ("Caldara-Iacoviello GPR (Ukraina/PL/Świat)", fetch_gpr_geopolitics),
    ]:
        print(f"Pobieram: {label}…", flush=True)
        items, st = fn()
        fetched.extend(items)
        all_status.update(st)
        print(f"  -> pobrano {len(items)} serii", flush=True)

    # Aktualizacja cache'a (stare serie przeżywają chwilowy błąd sieci)
    for item in fetched:
        cache[item["id"]] = item
    _save_cache(cache)

    existing_by_id = {s["id"]: s for s in bundle.get("series", []) if isinstance(s, dict) and s.get("id")}
    for sid, item in cache.items():
        existing_by_id[sid] = item
        if sid not in all_status:
            all_status[sid] = "cache"

    bundle["series"] = list(existing_by_id.values())
    bundle.setdefault("source_status", {}).update(all_status)
    bundle["generated_at_utc"] = datetime.now(timezone.utc).isoformat()
    return bundle


def main() -> None:
    if not BUNDLE_PATH.exists():
        raise FileNotFoundError(f"Brak pliku {BUNDLE_PATH}. Uruchom najpierw główny eksporter makro.")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    before = len(bundle.get("series", []))
    enriched = enrich_macro_bundle(bundle)
    BUNDLE_PATH.write_text(json.dumps(enriched, ensure_ascii=False), encoding="utf-8")
    after = len(enriched.get("series", []))
    print(f"\n[OK] Zapisano {BUNDLE_PATH}")
    print(f"     Serii przed: {before} -> po wzbogaceniu: {after} (+{after - before} nowych)")


if __name__ == "__main__":
    main()