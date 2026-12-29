"""
HETMAN — Kalendarz i rejestr sprawozdan finansowych GPW ("Kiedy sprawozdania?")
1) Nadchodzace daty publikacji raportow okresowych (BiznesRadar kalendarium + TOP 30 profili GPW).
2) Ostatnie 35 opublikowanych sprawozdan z lokalnej bazy PIT.
Zapisuje: web/data/earnings_calendar.json
"""
from __future__ import annotations

import json
import re
import time
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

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


def _fetch_html(url: str, timeout: int = 12) -> str | None:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", errors="replace")
    except Exception:
        return None


def fetch_upcoming_from_profiles(companies: list[dict[str, Any]], limit: int = 30) -> list[dict[str, Any]]:
    today = date.today()
    today_iso = today.isoformat()
    ranked = sorted(companies, key=lambda c: float(c.get("mcap_mln") or 0), reverse=True)[:limit]
    upcoming: list[dict[str, Any]] = []
    seen: set[str] = set()

    for idx, comp in enumerate(ranked, 1):
        tk = str(comp.get("ticker") or "").upper()
        if not tk:
            continue
        url = f"https://www.biznesradar.pl/notowania/{tk}"
        html = _fetch_html(url)
        if html:
            # Szukamy wzorca: Najbliższy raport okresowy: raport roczny 2027-02-19
            plain = re.sub(r"<[^>]+>", " ", html)
            plain = re.sub(r"\s+", " ", plain)
            m = re.search(
                r"Najbli(?:ższy|zszy)\s+raport\s+okresowy\s*:\s*([^0-9]{3,55}?)\s*(\d{4}-\d{2}-\d{2})",
                plain,
                re.I,
            )
            if m:
                rep_type = m.group(1).strip(" :-")
                dt_str = m.group(2)
                if dt_str >= today_iso:
                    key = f"{dt_str}|{tk}"
                    if key not in seen:
                        seen.add(key)
                        days_left = (date.fromisoformat(dt_str) - today).days
                        upcoming.append({
                            "date": dt_str,
                            "days_left": days_left,
                            "ticker": tk,
                            "name": comp.get("name", tk),
                            "sector": comp.get("sector_16") or "GPW",
                            "report_type": rep_type.capitalize() if rep_type else "Raport okresowy",
                            "source": "BiznesRadar / Kalendarium GPW",
                            "url": url,
                        })
        if idx % 10 == 0 or idx == len(ranked):
            print(f"   kalendarz wynikow TOP {limit}: {idx}/{len(ranked)} (znaleziono: {len(upcoming)})")
        time.sleep(0.28)

    upcoming.sort(key=lambda x: (x["date"], x["ticker"]))
    return upcoming


def collect_recent_pit_reports(companies: list[dict[str, Any]]):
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
            "rating": comp.get("rating") or "-",
        })

    recent_espi: list[dict[str, Any]] = []
    if CORP_PATH.is_file():
        try:
            corp = json.loads(CORP_PATH.read_text(encoding="utf-8"))
            recent_espi = [r for r in (corp.get("espi_feed") or []) if r.get("category") == "Raport okresowy" and r.get("ticker")]
        except Exception:
            pass

    recent.sort(key=lambda x: (x["date"], x["ticker"]), reverse=True)
    return recent[:35], recent_espi[:25]


def main() -> None:
    if not BUNDLE_PATH.is_file():
        raise SystemExit(f"Brak {BUNDLE_PATH}")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    companies = bundle.get("companies") or []

    upcoming = fetch_upcoming_from_profiles(companies, limit=30)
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
    print(f"[OK] earnings_calendar.json: nadchodzace={len(upcoming)}, ostatnie PIT={len(recent_pit)}, ESPI={len(recent_espi)}")


if __name__ == "__main__":
    main()
