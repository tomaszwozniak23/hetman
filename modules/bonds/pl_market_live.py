"""Pobieranie realnych kuponow Catalyst z BiznesRadar.pl oraz polskiej krzywej 3M-10Y z Bankier.pl."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Any

import requests
from bs4 import BeautifulSoup

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "pl-PL,pl;q=0.9,en-US;q=0.8",
}

BIZNESRADAR_URLS = (
    ("corporate", "https://www.biznesradar.pl/gielda/obligacje"),
    ("treasury_wholesale", "https://www.biznesradar.pl/gielda/obligacje-skarbowe"),
)

BANKIER_WIBOR_URL = "https://www.bankier.pl/mieszkaniowe/stopy-procentowe/wibor"
BANKIER_TENOR_URLS: dict[str, str] = {
    "2Y": "https://www.bankier.pl/gospodarka/wskazniki-makroekonomiczne/rentownosc-obligacji-2-letnich-pol",
    "5Y": "https://www.bankier.pl/gospodarka/wskazniki-makroekonomiczne/rentownosc-obligacji-5-letnich-pol",
    "10Y": "https://www.bankier.pl/gospodarka/wskazniki-makroekonomiczne/rentownosc-obligacji-10-letnich-pol",
}

BANK_KEYWORDS = (
    "BANK", "PKO", "PEKAO", "MBANK", "ING", "MILLENNIUM", "ALIOR",
    "SANTANDER", "BNPP", "BOŚ", "BOS", "BGK", "HIPOTECZ", "EBI", "EUROPEJSKI BANK",
)
MUNI_KEYWORDS = ("MIASTO", "GMINA", "POWIAT", "WOJEW", "WARSZAWA", "KRAKÓW", "POZNAŃ", "WROCŁAW", "GDAŃSK", "ŁÓDŹ")


def _clean(raw: str) -> str:
    return re.sub(r"\s+", " ", raw or "").strip()


def _parse_float(raw: str | None) -> float | None:
    txt = _clean(raw or "").replace("\xa0", "").replace(" ", "").replace("%", "").replace(",", ".")
    if not txt or txt in {"-", "--", "b/d", "brak", "N/A"}:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", txt)
    return float(m.group(0)) if m else None


def _parse_date(raw: str | None) -> str | None:
    txt = _clean(raw or "")
    m_iso = re.search(r"(\d{4})-(\d{2})-(\d{2})", txt)
    if m_iso:
        return m_iso.group(0)
    m_pl = re.search(r"(\d{2})[.\-/](\d{2})[.\-/](\d{4})", txt)
    if m_pl:
        return f"{m_pl.group(3)}-{m_pl.group(2)}-{m_pl.group(1)}"
    return None


def _infer_maturity_from_ticker(ticker: str, ref: date) -> date | None:
    m = re.search(r"(\d{2})(\d{2})$", ticker.upper())
    if not m:
        return None
    month = int(m.group(1))
    year = 2000 + int(m.group(2))
    if 1 <= month <= 12 and ref.year <= year <= ref.year + 35:
        return date(year, month, 25)
    return None


def _classify_br_bond(default_seg: str, ticker: str, issuer: str) -> tuple[str, str]:
    t_up = ticker.upper()
    up = f"{t_up} {issuer}".upper()
    if default_seg == "treasury_wholesale" or re.match(r"^(DS|PS|OK|WZ|WS|IZ|FPC|PF|BGK)\d{4}$", t_up):
        return "treasury_wholesale", "N/A"
    if "HIPOTECZ" in up or t_up.startswith(("PKOBH", "MBH", "PEKBH", "INGBH")):
        return "covered_bond", "Covered"
    if any(k in up for k in BANK_KEYWORDS):
        if "AT1" in up or "COCO" in up:
            return "bank", "AT1"
        if "SNP" in up or "MREL" in up or "NON-PREFERRED" in up:
            return "bank", "SNP"
        if "TIER" in up or "PODPORZ" in up or "SUB" in up:
            return "bank", "Tier 2"
        return "bank", "SP"
    if any(k in up for k in MUNI_KEYWORDS):
        return "municipal", "N/A"
    return "corporate", "N/A"


def parse_biznesradar_bonds_html(
    html_text: str,
    default_segment: str = "corporate",
    *,
    wibor_ref_pct: float = 4.0,
    reference_date: date | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Parsuje tabele obligacji z BiznesRadar.pl (automatyczne mapowanie naglowkow)."""
    ref = reference_date or date.today()
    soup = BeautifulSoup(html_text, "html.parser")
    best_table = None
    best_rows = 0

    for tbl in soup.find_all("table"):
        n_rows = len(tbl.find_all("tr"))
        if n_rows > best_rows:
            best_rows = n_rows
            best_table = tbl

    if best_table is None or best_rows < 2:
        return [], []

    all_trs = best_table.find_all("tr")
    hdr_cells = [_clean(c.get_text(" ", strip=True)).lower() for c in all_trs[0].find_all(["th", "td"])]

    def _find(*kws: str) -> int | None:
        for i, h in enumerate(hdr_cells):
            if any(k in h for k in kws):
                return i
        return None

    col_profile = _find("profil", "nazwa", "obligac", "seria", "instrument")
    if col_profile is None:
        col_profile = 0
    col_issuer = _find("emitent")
    col_price = _find("kurs", "ostatni", "cena")
    col_coupon = _find("oprocent", "kupon", "odsetk")
    col_ytm = _find("rentown", "ytm")
    col_maturity = _find("wykup", "zapadaln", "termin")
    col_turnover = _find("obrót", "obrot", "wartość")
    col_date = _find("czas", "data ost", "data")
    if col_date == col_maturity:
        col_date = None

    results: list[dict[str, Any]] = []
    for tr in all_trs[1:]:
        tds = tr.find_all("td")
        if len(tds) < 3 or col_profile >= len(tds):
            continue

        prof_td = tds[col_profile]
        link = prof_td.find("a", href=True)
        raw_prof = _clean(prof_td.get_text(" ", strip=True))
        if not raw_prof:
            continue

        ticker = ""
        issuer = ""
        href = "https://www.biznesradar.pl/gielda/obligacje"
        if link:
            ltxt = _clean(link.get_text(" ", strip=True))
            href = link["href"] if link["href"].startswith("http") else f"https://www.biznesradar.pl{link['href']}"
            m_t = re.match(r"^([A-Z0-9]{3,12})\b", ltxt.upper())
            ticker = m_t.group(1) if m_t else ltxt.split(" ")[0].upper()
            title_attr = _clean(link.get("title", ""))
            rest = _clean(raw_prof.replace(ltxt, "", 1)).strip(" ()-:")
            issuer = rest or title_attr or ticker
        else:
            m_t = re.match(r"^([A-Z0-9]{3,12})\b", raw_prof.upper())
            if not m_t:
                continue
            ticker = m_t.group(1)
            issuer = _clean(raw_prof[len(ticker):]).strip(" ()-:") or ticker

        if col_issuer is not None and col_issuer < len(tds):
            iss_txt = _clean(tds[col_issuer].get_text(" ", strip=True))
            if iss_txt:
                issuer = iss_txt

        if not ticker or len(ticker) < 3 or ticker.isdigit():
            continue

        price_pct = _parse_float(tds[col_price].get_text(" ", strip=True)) if (col_price is not None and col_price < len(tds)) else None
        if price_pct is None or not (10.0 <= price_pct <= 200.0):
            price_pct = 100.0

        coupon_pct = _parse_float(tds[col_coupon].get_text(" ", strip=True)) if (col_coupon is not None and col_coupon < len(tds)) else None
        if coupon_pct is not None and not (0.0 <= coupon_pct <= 35.0):
            coupon_pct = None

        ytm_rep = _parse_float(tds[col_ytm].get_text(" ", strip=True)) if (col_ytm is not None and col_ytm < len(tds)) else None
        mat_str = _parse_date(tds[col_maturity].get_text(" ", strip=True)) if (col_maturity is not None and col_maturity < len(tds)) else None
        turnover = _parse_float(tds[col_turnover].get_text(" ", strip=True)) if (col_turnover is not None and col_turnover < len(tds)) else 0.0
        trade_dt = _parse_date(tds[col_date].get_text(" ", strip=True)) if (col_date is not None and col_date < len(tds)) else None

        mat_date = date.fromisoformat(mat_str) if mat_str else _infer_maturity_from_ticker(ticker, ref)
        years_left = max(0.25, (mat_date - ref).days / 365.25) if mat_date else 3.0

        segment, bank_tier = _classify_br_bond(default_segment, ticker, issuer)
        t_up = ticker.upper()
        if segment == "treasury_wholesale":
            if t_up.startswith("OK"):
                coupon_type, freq, coupon_pct = "fixed", 1, 0.0
            elif t_up.startswith(("DS", "PS", "WS", "FPC", "PF")):
                coupon_type, freq = "fixed", 1
            else:
                coupon_type, freq = "floating", 2
        else:
            coupon_type, freq = "floating", 2

        periods_remaining = max(1, int(round(years_left * freq)))
        coupon_known = coupon_pct is not None

        # Jesli nie ma kolumny kuponu, ale jest realna rentownosc YTM z BiznesRadar -> przyblizamy kupon z (YTM, cena, okres)
        if not coupon_known and ytm_rep is not None and (-2.0 <= ytm_rep <= 45.0):
            est_cpn = ytm_rep + (price_pct - 100.0) / max(0.5, years_left)
            if 0.0 <= est_cpn <= 30.0:
                coupon_pct = round(est_cpn, 2)
                coupon_known = True

        results.append(
            {
                "ticker": ticker,
                "issuer": issuer,
                "segment": segment,
                "coupon_type": coupon_type,
                "coupon_known": coupon_known,
                "price_known": True,
                "nominal": 1000.0,
                "clean_price_pct": round(price_pct, 2),
                "periods_remaining": periods_remaining,
                "years_to_maturity": round(years_left, 2),
                "maturity_date": mat_date.isoformat() if mat_date else None,
                "freq": freq,
                "days_accrued": 0,
                "days_in_period": 365 if freq == 1 else 182,
                "fixed_rate_pct": round(coupon_pct, 3) if (coupon_type == "fixed" and coupon_known) else None,
                "base_rate_name": "WIBOR 6M" if coupon_type == "floating" else "",
                "base_rate_pct": wibor_ref_pct if (coupon_type == "floating" and coupon_known) else None,
                "margin_pct": round(max(0.0, coupon_pct - wibor_ref_pct), 3) if (coupon_type == "floating" and coupon_known) else None,
                "reported_ytm_pct": round(ytm_rep, 3) if ytm_rep is not None else None,
                "bank_tier": bank_tier,
                "collateral": "Gwarancja Skarbu Państwa" if segment == "treasury_wholesale" else "GPW Catalyst / BiznesRadar",
                "last_trade_date": trade_dt or (ref.isoformat() if (turnover or 0.0) > 0 else None),
                "turnover_30d_pln": float(turnover or 0.0),
                "source_name": "BiznesRadar / Catalyst",
                "source_url": href,
                "data_status": "LIVE_CATALYST",
            }
        )

    return results, hdr_cells


def fetch_biznesradar_bonds(wibor_ref_pct: float = 4.0, timeout: int = 15) -> dict[str, Any]:
    session = requests.Session()
    session.headers.update(HEADERS)
    all_bonds: list[dict[str, Any]] = []
    seen: set[str] = set()
    headers_seen: list[str] = []

    for seg, url in BIZNESRADAR_URLS:
        try:
            r = session.get(url, timeout=timeout)
            if r.status_code != 200 or len(r.text) < 2000:
                continue
            rows, hdrs = parse_biznesradar_bonds_html(r.text, default_segment=seg, wibor_ref_pct=wibor_ref_pct)
            if hdrs and not headers_seen:
                headers_seen = hdrs
            for item in rows:
                t = item["ticker"].upper()
                if t not in seen:
                    seen.add(t)
                    all_bonds.append(item)
        except Exception:
            continue

    known = sum(1 for b in all_bonds if b.get("coupon_known"))
    return {
        "status": "live" if len(all_bonds) >= 10 else "unavailable",
        "total_count": len(all_bonds),
        "known_coupons_count": known,
        "headers": headers_seen,
        "bonds": all_bonds,
    }


def merge_catalyst_with_biznesradar(
    catalyst_bonds: list[dict[str, Any]],
    br_bonds: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Laczy oficjalna liste GPW Catalyst z realnymi kuponami/wykupami/skarbowymi z BiznesRadar."""
    br_map = {b["ticker"].upper(): b for b in br_bonds}
    merged: list[dict[str, Any]] = []
    seen: set[str] = set()

    for cb in catalyst_bonds:
        t = cb["ticker"].upper()
        seen.add(t)
        item = dict(cb)
        br = br_map.get(t)
        if br:
            if not item.get("coupon_known") and br.get("coupon_known"):
                item["coupon_known"] = True
                item["coupon_type"] = br["coupon_type"]
                item["fixed_rate_pct"] = br["fixed_rate_pct"]
                item["base_rate_pct"] = br["base_rate_pct"]
                item["margin_pct"] = br["margin_pct"]
                item["base_rate_name"] = br.get("base_rate_name", item.get("base_rate_name", ""))
            if br.get("maturity_date") and not item.get("maturity_date"):
                item["maturity_date"] = br["maturity_date"]
                item["years_to_maturity"] = br["years_to_maturity"]
                item["periods_remaining"] = br["periods_remaining"]
            if (item.get("turnover_30d_pln") or 0) <= 0 and (br.get("turnover_30d_pln") or 0) > 0:
                item["turnover_30d_pln"] = br["turnover_30d_pln"]
                item["last_trade_date"] = br.get("last_trade_date") or item.get("last_trade_date")
            if br.get("clean_price_pct") and item.get("clean_price_pct") == 100.0 and br["clean_price_pct"] != 100.0:
                item["clean_price_pct"] = br["clean_price_pct"]
            if br.get("source_url"):
                item["source_url"] = br["source_url"]
        merged.append(item)

    # Dodaj brakujace obligacje z BiznesRadar (szczegolnie hurtowe skarbowe PL do krzywej!)
    for br in br_bonds:
        t = br["ticker"].upper()
        if t not in seen:
            seen.add(t)
            merged.append(br)

    return merged


def parse_bankier_wibor_html(html_text: str) -> dict[str, float]:
    """Wyciaga aktualny WIBOR 3M, 6M i 1Y ze strony Bankier.pl."""
    soup = BeautifulSoup(html_text, "html.parser")
    out: dict[str, float] = {}
    targets = (("WIBOR 3M", "3M"), ("WIBOR 6M", "6M"), ("WIBOR 1R", "1Y"), ("WIBOR 1Y", "1Y"))

    for tr in soup.find_all("tr"):
        cells = [_clean(c.get_text(" ", strip=True)) for c in tr.find_all(["th", "td"])]
        if len(cells) < 2:
            continue
        row_label = cells[0].upper()
        for needle, key in targets:
            if needle in row_label and key not in out:
                for c in cells[1:4]:
                    v = _parse_float(c)
                    if v is not None and (0.5 <= v <= 18.0):
                        out[key] = round(v, 4)
                        break
    return out


def parse_bankier_yield_page(html_text: str) -> tuple[float | None, list[dict[str, Any]]]:
    """Wyciaga aktualna rentownosc oraz serie historyczna ze strony wskaznika makro Bankier.pl."""
    history: list[dict[str, Any]] = []

    # 1. Szukamy serii czasowej w tablicy Highcharts: [1734566400000, 5.82]
    ts_matches = re.findall(r"\[\s*(1[4-9]\d{11})\s*,\s*(\d{1,2}(?:\.\d{1,4})?)\s*\]", html_text)
    if len(ts_matches) >= 5:
        seen_dt: dict[str, float] = {}
        for ts_ms, val_s in ts_matches:
            val = float(val_s)
            if 0.3 <= val <= 18.0:
                dt = datetime.fromtimestamp(int(ts_ms) / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d")
                seen_dt[dt] = round(val, 4)
        history = [{"date": d, "val": seen_dt[d]} for d in sorted(seen_dt.keys())][-130:]

    # 2. Szukamy tabeli historycznej HTML (data + wartosc %)
    soup = BeautifulSoup(html_text, "html.parser")
    if not history:
        for tr in soup.find_all("tr"):
            cells = [_clean(c.get_text(" ", strip=True)) for c in tr.find_all("td")]
            if len(cells) >= 2:
                dt = _parse_date(cells[0])
                v = _parse_float(cells[1])
                if dt and v is not None and (0.3 <= v <= 18.0):
                    history.append({"date": dt, "val": round(v, 4)})
        history.sort(key=lambda x: x["date"])
        history = history[-130:]

    latest_val: float | None = history[-1]["val"] if history else None

    # 3. Fallback: biezacy boks wartosci na stronie
    if latest_val is None:
        for cls in ("profilLast", "a-box-value", "m-value", "value"):
            el = soup.find(class_=re.compile(cls, re.IGNORECASE))
            if el:
                v = _parse_float(el.get_text(" ", strip=True))
                if v is not None and (0.3 <= v <= 18.0):
                    latest_val = round(v, 4)
                    break

    return latest_val, history


def fetch_bankier_pl_curve(timeout: int = 12) -> dict[str, Any]:
    """Pobiera polskie stopy rynkowe WIBOR (3M, 6M, 1Y) i rentownosci skarbowe PL (2Y, 5Y, 10Y) z historia."""
    session = requests.Session()
    session.headers.update(HEADERS)

    yields: dict[str, float | None] = {t: None for t in ("3M", "6M", "1Y", "2Y", "3Y", "5Y", "10Y")}
    history: dict[str, list[dict[str, Any]]] = {}

    try:
        rw = session.get(BANKIER_WIBOR_URL, timeout=timeout)
        if rw.status_code == 200:
            wibor = parse_bankier_wibor_html(rw.text)
            for k, v in wibor.items():
                yields[k] = v
    except Exception:
        pass

    for tenor, url in BANKIER_TENOR_URLS.items():
        try:
            r = session.get(url, timeout=timeout)
            if r.status_code == 200:
                val, hist = parse_bankier_yield_page(r.text)
                if val is not None:
                    yields[tenor] = val
                if hist:
                    history[tenor] = hist
        except Exception:
            continue

    populated = sum(1 for v in yields.values() if v is not None)
    return {
        "source_name": "Bankier.pl (WIBOR 3M/6M/1Y + Rentownosci Obligacji PL 2Y/5Y/10Y)",
        "source_url": BANKIER_WIBOR_URL,
        "as_of_date": date.today().isoformat(),
        "fetched_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "status": "live" if populated >= 4 else ("partial" if populated >= 1 else "unavailable"),
        "yields_pct": yields,
        "history": history,
    }