"""Pobieranie tabeli GPW Catalyst (z poprawna obsluga rowspan) + skladanie krzywej PL 3M-10Y."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Any

import requests
from bs4 import BeautifulSoup

from .math_engine import calculate_ytm

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "pl-PL,pl;q=0.9,en-US;q=0.8",
}

CATALYST_ENDPOINTS: tuple[tuple[str, str], ...] = (
    ("treasury_wholesale", "https://gpwcatalyst.pl/notowania-obligacji-obligacje-skarbowe"),
    ("corporate", "https://gpwcatalyst.pl/notowania-obligacji-obligacje-korporacyjne"),
    ("municipal", "https://gpwcatalyst.pl/notowania-obligacji-obligacje-komunalne"),
    ("covered_bond", "https://gpwcatalyst.pl/notowania-obligacji-listy-zastawne"),
    ("bank", "https://gpwcatalyst.pl/notowania-obligacji-obligacje-spoldzielcze"),
)

BANK_KEYWORDS = (
    "BANK", "PKO", "PEKAO", "MBANK", "ING", "MILLENNIUM", "ALIOR",
    "SANTANDER", "BNPP", "BOŚ", "BOS", "BGK", "HIPOTECZ", "EBI", "EUROPEJSKI BANK",
)
SEGMENT_MARKERS = {"gpw rr", "gpw aso", "bs rr", "bs aso"}


def _clean_text(raw: str) -> str:
    return re.sub(r"\s+", " ", raw or "").strip()


def _parse_pl_float(raw: str) -> float | None:
    txt = _clean_text(raw).replace("\xa0", "").replace(" ", "").replace("%", "").replace(",", ".")
    if not txt or txt in {"-", "--", "b/d", "brak", "N/A"}:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", txt)
    return float(m.group(0)) if m else None


def _parse_iso_date(raw: str) -> str | None:
    txt = _clean_text(raw)
    m_iso = re.search(r"(\d{4})-(\d{2})-(\d{2})", txt)
    if m_iso:
        return m_iso.group(0)
    m_pl = re.search(r"(\d{2})[.\-/](\d{2})[.\-/](\d{4})", txt)
    if m_pl:
        return f"{m_pl.group(3)}-{m_pl.group(2)}-{m_pl.group(1)}"
    return None


def _infer_maturity_from_ticker(ticker: str, ref_date: date) -> date | None:
    m = re.search(r"(\d{2})(\d{2})$", ticker.upper())
    if not m:
        return None
    month = int(m.group(1))
    year = 2000 + int(m.group(2))
    if 1 <= month <= 12 and ref_date.year <= year <= ref_date.year + 35:
        return date(year, month, 25)
    return None


def _classify_segment_and_bank_tier(default_seg: str, ticker: str, issuer: str) -> tuple[str, str]:
    up = f"{ticker} {issuer}".upper()
    if default_seg == "covered_bond" or "HIPOTECZ" in up or ticker.upper().startswith(("PKOBH", "MBH", "PEKBH", "INGBH")):
        return "covered_bond", "Covered"
    if default_seg == "treasury_wholesale":
        return "treasury_wholesale", "N/A"
    if any(k in up for k in BANK_KEYWORDS):
        if "AT1" in up or "COCO" in up:
            return "bank", "AT1"
        if "SNP" in up or "NON-PREFERRED" in up or "MREL" in up:
            return "bank", "SNP"
        if "TIER" in up or "PODPORZ" in up or "SUB" in up:
            return "bank", "Tier 2"
        return "bank", "SP"
    if default_seg == "municipal":
        return "municipal", "N/A"
    return "corporate", "N/A"


def parse_catalyst_html(
    html_text: str,
    default_segment: str,
    source_url: str,
    *,
    reference_date: date | None = None,
) -> list[dict[str, Any]]:
    """Parsuje tabele GPW Catalyst z poprawna obsluga rowspan na kolumnie emitenta."""
    ref = reference_date or date.today()
    soup = BeautifulSoup(html_text, "html.parser")
    tables = soup.find_all("table")
    parsed: list[dict[str, Any]] = []

    for table in tables:
        header_cells = [_clean_text(th.get_text(" ", strip=True)).lower() for th in table.find_all("th")]
        if not header_cells:
            first_tr = table.find("tr")
            if first_tr:
                header_cells = [_clean_text(td.get_text(" ", strip=True)).lower() for td in first_tr.find_all(["th", "td"])]

        joined_hdr = " | ".join(header_cells)
        if not any(k in joined_hdr for k in ("nazwa", "seria", "kod", "instrument", "kurs", "odniesienia")):
            continue

        def _find_col(*keywords: str) -> int | None:
            for idx, h in enumerate(header_cells):
                if any(kw in h for kw in keywords):
                    return idx
            return None

        col_ticker = _find_col("nazwa", "seria", "kod", "instrument")
        col_issuer = _find_col("emitent")
        col_price = _find_col("kurs ostatni", "kurs zamk", "kurs otw", "kurs odniesienia", "kurs")
        col_ref_price = _find_col("odniesienia")
        col_coupon = _find_col("oprocent", "kupon", "stawka", "odsetk")
        col_maturity = _find_col("wykup", "zapadaln")
        col_turnover = _find_col("obrót", "obrot", "wolumen ost", "wartość")
        col_nominal = _find_col("nominał", "nominal", "wartość nom")

        if col_ticker is None:
            continue

        # Obsluga rowspan emitenta w kolumnie 0 na gpwcatalyst.pl (zapobiega przesunieciu GPW / FPC0229)
        issuer_first_layout = (col_issuer == 0 and col_ticker == 1)
        last_issuer = ""

        for tr in table.find_all("tr")[1:]:
            tds = tr.find_all("td")
            if len(tds) < 3:
                continue

            texts = [_clean_text(td.get_text(" ", strip=True)) for td in tds]
            cells = list(tds)

            if issuer_first_layout:
                second_low = texts[1].lower() if len(texts) > 1 else ""
                if second_low in SEGMENT_MARKERS:
                    # Brak komorki emitenta z powodu rowspan -> wstawiamy zapamietanego emitenta
                    texts.insert(0, last_issuer)
                    cells.insert(0, None)
                else:
                    last_issuer = texts[0]

            if col_ticker >= len(texts):
                continue

            ticker = texts[col_ticker].split(" ")[0].strip()
            if not ticker or len(ticker) < 3 or ticker.lower() in {"nazwa", "kod", "seria", "gpw", "bs"}:
                continue

            ticker_cell = cells[col_ticker]
            link_tag = ticker_cell.find("a", href=True) if ticker_cell is not None else None
            if link_tag:
                href = link_tag["href"]
                item_url = href if href.startswith("http") else f"https://gpwcatalyst.pl/{href.lstrip('/')}"
            else:
                item_url = f"https://gpwcatalyst.pl/o-instrumentach-instrument?nazwa={ticker}"

            issuer = texts[col_issuer] if (col_issuer is not None and col_issuer < len(texts) and texts[col_issuer]) else ticker
            price_pct = _parse_pl_float(texts[col_price]) if (col_price is not None and col_price < len(texts)) else None
            if (price_pct is None or not (10.0 <= price_pct <= 200.0)) and col_ref_price is not None and col_ref_price < len(texts):
                price_pct = _parse_pl_float(texts[col_ref_price])
            price_known = price_pct is not None and (10.0 <= price_pct <= 200.0)
            if not price_known:
                price_pct = 100.0

            coupon_pct = _parse_pl_float(texts[col_coupon]) if (col_coupon is not None and col_coupon < len(texts)) else None
            maturity_str = _parse_iso_date(texts[col_maturity]) if (col_maturity is not None and col_maturity < len(texts)) else None
            turnover = _parse_pl_float(texts[col_turnover]) if (col_turnover is not None and col_turnover < len(texts)) else 0.0
            nominal = _parse_pl_float(texts[col_nominal]) if (col_nominal is not None and col_nominal < len(texts)) else 1000.0
            if nominal is None or nominal < 10.0:
                nominal = 1000.0

            mat_date = date.fromisoformat(maturity_str) if maturity_str else _infer_maturity_from_ticker(ticker, ref)
            years_left = max(0.25, (mat_date - ref).days / 365.25) if mat_date else 3.0

            t_up = ticker.upper()
            if default_segment == "treasury_wholesale":
                if t_up.startswith("OK"):
                    coupon_type, coupon_pct, freq = "fixed", 0.0, 1
                elif t_up.startswith(("DS", "PS", "WS", "FPC", "PF")):
                    coupon_type, freq = "fixed", 1
                else:
                    coupon_type, freq = "floating", 2
            else:
                coupon_type, freq = "floating", 2

            periods_remaining = max(1, int(round(years_left * freq)))
            segment, bank_tier = _classify_segment_and_bank_tier(default_segment, ticker, issuer)
            coupon_known = coupon_pct is not None

            parsed.append(
                {
                    "ticker": ticker,
                    "issuer": issuer,
                    "segment": segment,
                    "coupon_type": coupon_type,
                    "coupon_known": coupon_known,
                    "price_known": price_known,
                    "nominal": nominal,
                    "clean_price_pct": round(price_pct, 2),
                    "periods_remaining": periods_remaining,
                    "years_to_maturity": round(years_left, 2),
                    "maturity_date": mat_date.isoformat() if mat_date else None,
                    "freq": freq,
                    "days_accrued": 0,
                    "days_in_period": 365 if freq == 1 else 182,
                    "fixed_rate_pct": round(coupon_pct, 3) if (coupon_type == "fixed" and coupon_known) else None,
                    "base_rate_name": "WIBOR 6M" if coupon_type == "floating" else "",
                    "base_rate_pct": 4.0 if (coupon_type == "floating" and coupon_known) else None,
                    "margin_pct": round(max(0.0, coupon_pct - 4.0), 2) if (coupon_type == "floating" and coupon_known) else None,
                    "bank_tier": bank_tier,
                    "collateral": "Gwarancja Skarbu Państwa" if segment == "treasury_wholesale" else "Warunki emisji GPW Catalyst",
                    "last_trade_date": ref.isoformat() if float(turnover or 0.0) > 0 else None,
                    "turnover_30d_pln": float(turnover or 0.0),
                    "source_name": "GPW Catalyst",
                    "source_url": item_url,
                    "data_status": "LIVE_CATALYST",
                }
            )

    return parsed


def derive_pl_curve_from_treasuries(
    catalyst_bonds: list[dict[str, Any]],
    nbp_ref_pct: float | None = None,
    ecb_pl_10y_pct: float | None = None,
    stooq_pl_yields: dict[str, float | None] | None = None,
) -> dict[str, Any]:
    """Laczy realne punkty polskiej krzywej (3M-10Y): Bankier PL + YTM skarbowych + NBP/ECB."""
    points: list[tuple[float, float]] = []
    for b in catalyst_bonds:
        if b.get("segment") != "treasury_wholesale":
            continue
        ytm_years = b.get("years_to_maturity")
        if ytm_years is None or not (0.2 <= ytm_years <= 15.0):
            continue

        rep_ytm = b.get("reported_ytm_pct")
        if rep_ytm is not None and (1.0 <= rep_ytm <= 15.0):
            points.append((float(ytm_years), round(float(rep_ytm), 3)))
            continue

        cpn = b.get("fixed_rate_pct")
        price_pct = b.get("clean_price_pct")
        if b.get("coupon_type") == "fixed" and cpn is not None and price_pct is not None:
            if price_pct == 100.0 and cpn == 0.0:
                continue
            try:
                if cpn == 0.0:
                    ytm = ((100.0 / price_pct) ** (1.0 / float(ytm_years)) - 1.0) * 100.0
                else:
                    ytm = calculate_ytm(
                        dirty_price=1000.0 * (price_pct / 100.0),
                        nominal=1000.0,
                        annual_coupon_rate=cpn / 100.0,
                        periods_remaining=max(1, int(b["periods_remaining"])),
                        freq=int(b.get("freq", 1)),
                    ) * 100.0
                if 1.0 <= ytm <= 15.0:
                    points.append((float(ytm_years), round(ytm, 3)))
            except Exception:
                continue

    ext = stooq_pl_yields or {}
    curve: dict[str, float | None] = {
        "3M": ext.get("3M") if ext.get("3M") is not None else (round(nbp_ref_pct, 4) if nbp_ref_pct is not None else None),
        "6M": ext.get("6M"),
        "1Y": ext.get("1Y"),
        "2Y": ext.get("2Y"),
        "3Y": ext.get("3Y"),
        "5Y": ext.get("5Y"),
        "10Y": ext.get("10Y"),
        "30Y": None,
    }

    target_tenors: list[tuple[str, float, float]] = [
        ("6M", 0.5, 0.35),
        ("1Y", 1.0, 0.50),
        ("2Y", 2.0, 0.65),
        ("3Y", 3.0, 0.85),
        ("5Y", 5.0, 1.35),
        ("10Y", 10.0, 2.50),
    ]
    for label, target_yr, max_dist in target_tenors:
        if curve[label] is None:
            candidates = [p for p in points if abs(p[0] - target_yr) <= max_dist]
            if candidates:
                curve[label] = min(candidates, key=lambda p: abs(p[0] - target_yr))[1]

    if curve["10Y"] is None and ecb_pl_10y_pct is not None:
        curve["10Y"] = round(ecb_pl_10y_pct, 4)

    populated = sum(1 for k, v in curve.items() if k != "30Y" and v is not None)
    return {
        "source_name": "Krzywa PL (Bankier WIBOR/Skarbowe + BiznesRadar/Catalyst + NBP/ECB)",
        "source_url": "https://www.bankier.pl/gospodarka/wskazniki-makroekonomiczne/rentownosc-obligacji-10-letnich-pol",
        "as_of_date": date.today().isoformat(),
        "fetched_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "status": "live" if populated >= 4 else "partial",
        "points_used": len(points),
        "yields_pct": curve,
    }


def fetch_all_catalyst_bonds(timeout: int = 18, wibor_ref_pct: float = 4.0) -> dict[str, Any]:
    all_bonds: list[dict[str, Any]] = []
    seen_tickers: set[str] = set()
    segment_counts: dict[str, int] = {}
    errors: list[str] = []

    session = requests.Session()
    session.headers.update(BROWSER_HEADERS)

    for seg, url in CATALYST_ENDPOINTS:
        try:
            resp = session.get(url, timeout=timeout)
            if resp.status_code != 200:
                errors.append(f"{seg}: HTTP {resp.status_code}")
                segment_counts[seg] = 0
                continue
            rows = parse_catalyst_html(resp.text, default_segment=seg, source_url=url)
            added = 0
            for item in rows:
                t = item["ticker"]
                if t not in seen_tickers:
                    seen_tickers.add(t)
                    all_bonds.append(item)
                    added += 1
            segment_counts[seg] = added
        except Exception as exc:
            errors.append(f"{seg}: {exc}")
            segment_counts[seg] = 0

    return {
        "status": "LIVE_CATALYST" if len(all_bonds) >= 10 else "FALLBACK_DEMO",
        "fetched_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_name": "GPW Catalyst",
        "source_url": "https://gpwcatalyst.pl/notowania-obligacji",
        "total_count": len(all_bonds),
        "segment_counts": segment_counts,
        "errors": errors,
        "bonds": all_bonds,
    }