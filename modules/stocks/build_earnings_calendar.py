"""
HETMAN — Kalendarz i rejestr sprawozdan finansowych GPW ("Kiedy sprawozdania?")
1) Ostatnie 30 opublikowanych sprawozdan okresowych z lokalnych danych PIT (web/data/stocks/*.json)
   + dopasowane komunikaty ESPI o raportach okresowych.
2) Nadchodzace terminy publikacji raportow okresowych GPW (BiznesRadar / kalendarium).
Zapisuje: web/data/earnings_calendar.json
"""
from __future__ import annotations

import json
import re
import unicodedata
import urllib.request
from datetime import date, datetime, timezone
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
CORP_PATH = WEB_DATA / "corporate_bundle.json"
OUT_PATH = WEB_DATA / "earnings_calendar.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _fetch_html(url: str, timeout: int = 14) -> str | None:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", errors="replace")
    except Exception:
        return None


def _build_matcher(companies: list[dict[str, Any]]):
    by_tk: dict[str, dict[str, Any]] = {}
    pairs: list[tuple[str, str]] = []
    for c in companies:
        tk = str(c.get("ticker") or "").upper()
        if not tk:
            continue
        by_tk[tk] = c
        nm = str(c.get("name") or "")
        clean = re.sub(r"\b(s\.?\s*a\.?|spolka\s+akcyjna|grupa|holding|polska)\b", "", _norm(nm)).strip()
        if len(clean) >= 4:
            pairs.append((clean, tk))
        full = _norm(nm)
        if len(full) >= 4 and full != clean:
            pairs.append((full, tk))
    pairs.sort(key=lambda x: -len(x[0]))
    return by_tk, pairs


def _match_tk(text: str, by_tk: dict[str, Any], pairs: list[tuple[str, str]]) -> str:
    for m in re.finditer(r"\(([A-Z0-9]{2,5})\)", str(text or "")):
        if m.group(1) in by_tk:
            return m.group(1)
    low = _norm(text)
    for nm, tk in pairs:
        if nm in low:
            return tk
    for tok in re.findall(r"\b[A-Z0-9]{3}\b", str(text or "")):
        if tok in by_tk:
            return tok
    return ""


def fetch_upcoming_reports(by_tk: dict[str, Any], pairs: list[tuple[str, str]]) -> list[dict[str, Any]]:
    if BeautifulSoup is None:
        return []
    today_iso = date.today().isoformat()
    upcoming: list[dict[str, Any]] = []
    seen: set[str] = set()

    for url in (
        "https://www.biznesradar.pl/kalendarium-raportow/",
        "https://www.biznesradar.pl/kalendarium/",
    ):
        html = _fetch_html(url)
        if not html:
            continue
        soup = BeautifulSoup(html, "html.parser")
        for tr in soup.find_all("tr"):
            tds = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
            if len(tds) < 2:
                continue
            row_txt = " | ".join(tds)
            if url.endswith("/kalendarium/") and not re.search(r"raport|wynik|kwartal|roczn|p[oó][lł]rocz|q[1-4]|sr|ps", row_txt, re.I):
                continue
            dt_m = re.search(r"(\d{4}-\d{2}-\d{2})", row_txt)
            dt = dt_m.group(1) if dt_m else ""
            if not dt:
                dt2 = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", row_txt)
                if dt2:
                    dt = f"{dt2.group(3)}-{dt2.group(2)}-{dt2.group(1)}"
            if not dt or dt < today_iso:
                continue
            tk = _match_tk(row_txt, by_tk, pairs)
            if not tk:
                continue
            a = tr.find("a", href=True)
            href = a["href"] if a else ""
            full_url = f"https://www.biznesradar.pl{href}" if href.startswith("/") else (href or url)
            desc_parts = [t for t in tds if t and not re.match(r"^\d{4}-\d{2}-\d{2}$|^\d{2}\.\d{2}\.\d{4}$", t)]
            desc = " — ".join(desc_parts[1:]) if len(desc_parts) > 1 else "Publikacja raportu okresowego"
            key = f"{dt}|{tk}|{desc[:40]}"
            if key in seen:
                continue
            seen.add(key)
            days_left = (date.fromisoformat(dt) - date.today()).days
            upcoming.append({
                "date": dt,
                "days_left": days_left,
                "ticker": tk,
                "name": by_tk[tk].get("name", tk),
                "sector": by_tk[tk].get("sector_16") or "GPW",
                "report_type": desc[:120],
                "source": "BiznesRadar Kalendarium",
                "url": full_url,
            })
        if len(upcoming) >= 15:
            break

    upcoming.sort(key=lambda x: (x["date"], x["ticker"]))
    return upcoming[:40]


def collect_recent_pit_reports(companies: list[dict[str, Any]]) -> list[dict[str, Any]]:
    recent: list[dict[str, Any]] = []
    for comp in companies:
        tk = str(comp.get("ticker") or "").upper()
        p = STOCKS_DIR / f"{tk}.json"
        if not p.is_file():
            continue
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        fp = d.get("fundamentals_pit") or {}
        is_fin = bool((d.get("payload") or {}).get("is_financial"))
        candidates = (fp.get("quarters") or [])[-2:] + (fp.get("fy") or [])[-1:]
        best = None
        for r in candidates:
            if not isinstance(r, dict):
                continue
            fdt = str(r.get("filing_date") or "")[:10]
            if not re.match(r"^\d{4}-\d{2}-\d{2}$", fdt):
                continue
            if best is None or fdt > str(best.get("filing_date") or "")[:10]:
                best = r
        if not best:
            continue
        rev = best.get("revenue")
        net = best.get("net_income")
        ebitda = best.get("ebitda")
        margin = round((float(net) / float(rev)) * 100.0, 1) if (rev and float(rev) > 1 and net is not None) else None
        recent.append({
            "date": str(best.get("filing_date"))[:10],
            "ticker": tk,
            "name": comp.get("name", tk),
            "sector": comp.get("sector_16") or "GPW",
            "is_financial": is_fin,
            "period_label": str(best.get("period_label") or best.get("period_type") or "Okresowy"),
            "revenue": round(float(rev), 1) if rev is not None else None,
            "ebitda": round(float(ebitda), 1) if (ebitda is not None and not is_fin) else None,
            "net_income": round(float(net), 1) if net is not None else None,
            "net_margin_pct": margin,
            "price": comp.get("price"),
            "rating": comp.get("rating") or "—",
        })

    # Doloz ostatnie raporty okresowe z ESPI (jesli sa swiezsze)
    if CORP_PATH.is_file():
        try:
            corp = json.loads(CORP_PATH.read_text(encoding="utf-8"))
            espi_periodic = [r for r in (corp.get("espi_feed") or []) if r.get("category") == "Raport okresowy" and r.get("ticker")]
        except Exception:
            espi_periodic = []
    else:
        espi_periodic = []

    recent.sort(key=lambda x: (x["date"], x["ticker"]), reverse=True)
    return recent[:35], espi_periodic[:25]


def main() -> None:
    if not BUNDLE_PATH.is_file():
        raise SystemExit(f"Brak {BUNDLE_PATH}")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    companies = bundle.get("companies") or []
    by_tk, pairs = _build_matcher(companies)

    upcoming = fetch_upcoming_reports(by_tk, pairs)
    recent_pit, recent_espi = collect_recent_pit_reports(companies)

    payload = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "as_of_date": date.today().isoformat(),
        "summary": {
            "upcoming_count": len(upcoming),
            "recent_count": len(recent_pit),
            "espi_periodic_count": len(recent_espi),
        },
        "upcoming": upcoming,
        "recent": recent_pit,
        "recent_espi": recent_espi,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] earnings_calendar.json: nadchodzace={len(upcoming)}, ostatnie PIT={len(recent_pit)}, ESPI okresowe={len(recent_espi)}")


if __name__ == "__main__":
    main()
