"""
HETMAN — Ekstraktor wskaznikow bankowych GPW (v2: fix polskiego 'ł', Q vs Y, SPL -> EBP)
Pobiera rachunek zyskow i strat + bilans bankow z BiznesRadar i liczy TTM (4 kwartaly lub 1 rok).
Zapisuje web/data/bank_metrics_bundle.json i uzupelnia web/data/stocks/{TK}.json.
"""
from __future__ import annotations

import json
import re
import time
import unicodedata
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None  # type: ignore

ROOT = Path(__file__).resolve().parents[2]
WEB_DATA = ROOT / "web" / "data"
STOCKS_DIR = WEB_DATA / "stocks"
BUNDLE_PATH = WEB_DATA / "stocks_bundle.json"
OUT_PATH = WEB_DATA / "bank_metrics_bundle.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
}

# Aktualne tickery na BiznesRadar (SPL zmienil nazwe na Erste Bank Polska = EBP)
BR_BANK_SLUG = {
    "PKO": "PKO",
    "PEO": "PEO",
    "SPL": "EBP",
    "EBP": "EBP",
    "ING": "ING",
    "MBK": "MBK",
    "ALR": "ALR",
    "MIL": "MIL",
    "BHW": "BHW",
    "BNP": "BNP",
    "BOS": "BOS",
}


def _norm(s: str) -> str:
    s = str(s or "").replace("ł", "l").replace("Ł", "L").lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", s).strip()


def _fetch_html(url: str, timeout: int = 14) -> str | None:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", errors="replace")
    except Exception:
        return None


def _fetch_quarterly_html(base_url: str, timeout: int = 14) -> str | None:
    """Najpierw rozwiazuje kanoniczny URL (po 301), a potem dociaga wersje kwartalna ',Q'."""
    req = urllib.request.Request(base_url + ",Q", headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            final_url = r.geturl().rstrip("/")
            html = r.read().decode("utf-8", errors="replace")
            if final_url.endswith(",Q"):
                return html
            # Przekierowanie 301 ucielo ',Q' — pobieramy ponownie z kanonicznego adresu + ',Q'
            q_html = _fetch_html(final_url + ",Q", timeout=timeout)
            return q_html or html
    except Exception:
        return _fetch_html(base_url, timeout=timeout)


def _parse_br_cell(td) -> float | None:
    span = td.find("span", class_="pv")
    raw = span.get_text(" ", strip=True) if span else td.get_text(" ", strip=True)
    m = re.search(r"-?\d[\d\s\xa0]*(?:[.,]\d+)?", raw)
    if not m:
        return None
    s = m.group(0).replace("\xa0", "").replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def _parse_br_table(html: str | None) -> tuple[list[str], dict[str, list[float | None]]]:
    if not html or BeautifulSoup is None:
        return [], {}
    soup = BeautifulSoup(html, "html.parser")
    tbl = soup.find("table", class_="report-table")
    if not tbl:
        return [], {}
    headers = [th.get_text(" ", strip=True) for th in tbl.find_all("th")]
    periods = [h for h in headers[1:] if re.search(r"20\d{2}", h)]
    rows: dict[str, list[float | None]] = {}
    for tr in tbl.find_all("tr"):
        tds = tr.find_all("td")
        if len(tds) < 2:
            continue
        lbl = _norm(tds[0].get_text(" ", strip=True))
        vals = [_parse_br_cell(td) for td in tds[1 : 1 + len(periods)]]
        if lbl and any(v is not None for v in vals):
            rows[lbl] = vals
    return periods, rows


def _pick_row(rows: dict[str, list[float | None]], patterns: list[str]) -> list[float | None] | None:
    for pat in patterns:
        rx = re.compile(pat, re.I)
        for k, vals in rows.items():
            if rx.search(k):
                return vals
    return None


def _ttm_value(periods: list[str], vals: list[float | None] | None) -> float | None:
    """Jesli kolumny sa kwartalne ('/Q'), sumuje ostatnie 4 kwartaly; jesli roczne — bierze ostatni 1 rok!"""
    if not vals or not periods:
        return None
    paired = [(p, v) for p, v in zip(periods, vals) if v is not None]
    if not paired:
        return None
    is_quarterly = any("/Q" in p.upper() for p, _ in paired[-4:])
    if is_quarterly:
        q_only = [v for p, v in paired if "/Q" in p.upper()]
        if len(q_only) >= 4:
            return sum(q_only[-4:])
        return q_only[-1] * 4.0 if q_only else None
    return paired[-1][1]


def _last_val(vals: list[float | None] | None) -> float | None:
    if not vals:
        return None
    for v in reversed(vals):
        if v is not None:
            return v
    return None


def extract_bank_kpis(tk: str, comp: dict[str, Any], detail: dict[str, Any]) -> dict[str, Any]:
    slug = BR_BANK_SLUG.get(tk, tk)
    # Bez ",Q" dla niektorych bankow BR zwraca roczne — najpierw probujemy Q, potem domyslny (roczny)
    is_html = _fetch_quarterly_html(f"https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/{slug}")
    p_is, is_rows = _parse_br_table(is_html)
    time.sleep(0.25)
    bs_html = _fetch_quarterly_html(f"https://www.biznesradar.pl/raporty-finansowe-bilans/{slug}")
    p_bs, bs_rows = _parse_br_table(bs_html)

    nii_k = _ttm_value(p_is, _pick_row(is_rows, [r"^wynik z tytulu odsetek$", r"wynik z tytulu odsetek", r"wynik odsetkowy"]))
    nfci_k = _ttm_value(p_is, _pick_row(is_rows, [r"^wynik z tytulu prowizji$", r"wynik z tytulu oplat i prowizji", r"wynik z tytulu prowizji"]))
    bank_inc_k = _ttm_value(p_is, _pick_row(is_rows, [r"wynik dzialalnosci bankowej", r"wynik na dzialalnosci bankowej", r"wynik z dzialalnosci bankowej"]))
    opex_k = _ttm_value(p_is, _pick_row(is_rows, [r"koszty dzialania banku", r"ogolne koszty administracyjne", r"koszty dzialania", r"koszty administracyjne"]))
    prov_k = _ttm_value(p_is, _pick_row(is_rows, [r"odpisy z tytulu utraty wartosci", r"wynik z tytulu odpisow", r"odpisy aktualizujace", r"utrat.*wartosci.*kredyt", r"odpisy"]))
    ni_k = _ttm_value(p_is, _pick_row(is_rows, [r"zysk netto akcjonariuszy", r"^zysk netto$"]))

    assets_k = _last_val(_pick_row(bs_rows, [r"^aktywa razem$", r"aktywa razem"]))
    equity_k = _last_val(_pick_row(bs_rows, [r"kapital wlasny akcjonariuszy", r"^kapital wlasny$", r"kapitaly razem", r"kapital wlasny"]))
    loans_k = _last_val(_pick_row(bs_rows, [r"naleznosci od klientow", r"kredyty i pozyczki"]))
    deposits_k = _last_val(_pick_row(bs_rows, [r"zobowiazania wobec klientow", r"depozyty"]))

    if bank_inc_k is None and nii_k is not None and nfci_k is not None:
        bank_inc_k = nii_k + nfci_k

    fp = detail.get("fundamentals_pit") or {}
    pit_rec = ((fp.get("ttm") or []) + (fp.get("fy") or []))[-1] if (fp.get("ttm") or fp.get("fy")) else {}

    nii_mln = round(nii_k / 1000.0, 1) if nii_k is not None else None
    nfci_mln = round(nfci_k / 1000.0, 1) if nfci_k is not None else None
    bank_inc_mln = round(bank_inc_k / 1000.0, 1) if bank_inc_k is not None else pit_rec.get("revenue")
    ni_mln = round(ni_k / 1000.0, 1) if ni_k is not None else pit_rec.get("net_income")
    assets_mln = round(assets_k / 1000.0, 1) if assets_k is not None else pit_rec.get("total_assets")
    equity_mln = round(equity_k / 1000.0, 1) if equity_k is not None else pit_rec.get("equity")
    loans_mln = round(loans_k / 1000.0, 1) if loans_k is not None else None
    deposits_mln = round(deposits_k / 1000.0, 1) if deposits_k is not None else None

    nim_pct = round((nii_mln / assets_mln) * 100.0, 2) if (nii_mln is not None and assets_mln and assets_mln > 0) else None
    ci_pct = round((abs(opex_k) / bank_inc_k) * 100.0, 1) if (opex_k is not None and bank_inc_k and bank_inc_k > 0) else None
    if ci_pct is not None and not (12.0 <= ci_pct <= 95.0):
        ci_pct = None
    cor_base = loans_k if (loans_k and loans_k > 0) else assets_k
    cor_pct = round((abs(prov_k) / cor_base) * 100.0, 2) if (prov_k is not None and cor_base and cor_base > 0) else None
    if cor_pct is not None and cor_pct > 5.0:
        cor_pct = None
    ltd_pct = round((loans_mln / deposits_mln) * 100.0, 1) if (loans_mln is not None and deposits_mln and deposits_mln > 0) else None
    roe_pct = round((ni_mln / equity_mln) * 100.0, 1) if (ni_mln is not None and equity_mln and equity_mln > 0) else comp.get("roe_pct")
    roa_pct = round((ni_mln / assets_mln) * 100.0, 2) if (ni_mln is not None and assets_mln and assets_mln > 0) else None
    eq_assets_pct = round((equity_mln / assets_mln) * 100.0, 2) if (equity_mln is not None and assets_mln and assets_mln > 0) else None
    fee_share_pct = round((nfci_mln / bank_inc_mln) * 100.0, 1) if (nfci_mln is not None and bank_inc_mln and bank_inc_mln > 0) else None

    return {
        "ticker": tk,
        "br_symbol": slug,
        "name": comp.get("name", tk),
        "latest_quarter": (p_is[-1] if p_is else (p_bs[-1] if p_bs else "TTM")).split("(")[0].strip(),
        "nii_ttm_mln": nii_mln,
        "nfci_ttm_mln": nfci_mln,
        "banking_income_ttm_mln": bank_inc_mln,
        "net_income_ttm_mln": ni_mln,
        "assets_mln": assets_mln,
        "equity_mln": equity_mln,
        "loans_mln": loans_mln,
        "deposits_mln": deposits_mln,
        "nim_pct": nim_pct,
        "ci_pct": ci_pct,
        "cor_pct": cor_pct,
        "ltd_pct": ltd_pct,
        "roe_pct": roe_pct,
        "roa_pct": roa_pct,
        "equity_to_assets_pct": eq_assets_pct,
        "fee_share_pct": fee_share_pct,
        "source": "BiznesRadar Q-TTM + PIT",
    }


def main() -> None:
    if not BUNDLE_PATH.is_file():
        raise SystemExit(f"Brak {BUNDLE_PATH}")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    banks = [c for c in (bundle.get("companies") or []) if c.get("sector_16") == "banks"]
    print(f"[1/1] Ekstrakcja wskaznikow bankowych v2 dla {len(banks)} bankow GPW...")

    out_banks: dict[str, Any] = {}
    for comp in banks:
        tk = str(comp.get("ticker") or "").upper()
        det_p = STOCKS_DIR / f"{tk}.json"
        if not det_p.is_file():
            continue
        detail = json.loads(det_p.read_text(encoding="utf-8"))
        kpis = extract_bank_kpis(tk, comp, detail)
        out_banks[tk] = kpis

        fp = detail.get("fundamentals_pit") or {}
        for bucket_name in ("ttm", "fy", "quarters"):
            arr = fp.get(bucket_name) or []
            if arr and isinstance(arr[-1], dict):
                if kpis["nim_pct"] is not None:
                    arr[-1]["nim_pct"] = kpis["nim_pct"]
                if kpis["cor_pct"] is not None:
                    arr[-1]["cor_pct"] = kpis["cor_pct"]
        detail["bank_metrics"] = kpis
        det_p.write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        print(
            f"  {tk:<4} ({kpis['latest_quarter']:<7}) | NIM={str(kpis['nim_pct']):>5}% | C/I={str(kpis['ci_pct']):>5}% | "
            f"CoR={str(kpis['cor_pct']):>5}% | L/D={str(kpis['ltd_pct']):>5}% | ROE={str(kpis['roe_pct']):>5}% | ROA={str(kpis['roa_pct']):>4}%"
        )
        time.sleep(0.28)

    payload = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "banks_count": len(out_banks),
        "banks": out_banks,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] Zapisano {OUT_PATH} ({len(out_banks)} bankow)")


if __name__ == "__main__":
    main()
