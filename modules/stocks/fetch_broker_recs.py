"""
HETMAN — Fetcher rekomendacji biur maklerskich GPW (z nazwa biura i analityka)
Pobiera ostatnie kilkanascie stron tabeli rekomendacji z biznesradar.pl/rekomendacje/
i zapisuje web/data/broker_recs_bundle.json.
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
BUNDLE_PATH = WEB_DATA / "stocks_bundle.json"
OUT_PATH = WEB_DATA / "broker_recs_bundle.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _fetch_html(url: str, timeout: int = 16) -> str | None:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", errors="replace")
    except Exception:
        return None


def _parse_num(s: str) -> float | None:
    clean = re.sub(r"[^\d,.\-]", "", str(s or "").replace("\xa0", "").replace(" ", ""))
    if not clean or clean in ("-", ".", ","):
        return None
    if "," in clean and "." in clean:
        clean = clean.replace(".", "").replace(",", ".")
    elif "," in clean:
        clean = clean.replace(",", ".")
    try:
        return float(clean)
    except ValueError:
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
        for al in c.get("ticker_aliases") or []:
            a = str(al).upper().removesuffix(".WA")
            if a and a not in by_tk:
                by_tk[a] = c
    pairs.sort(key=lambda x: -len(x[0]))
    return by_tk, pairs


def _match_ticker(profile_cell: str, by_tk: dict[str, Any], pairs: list[tuple[str, str]]) -> str:
    # Pierwszy token w BiznesRadarze to zazwyczaj 3-znakowy ticker GPW, np. "CDR (CDPROJEKT)"
    m = re.match(r"^\s*([A-Z0-9]{2,5})\b", str(profile_cell or "").upper())
    if m and m.group(1) in by_tk:
        return str(by_tk[m.group(1)].get("ticker") or m.group(1)).upper()
    low = _norm(profile_cell)
    for nm, tk in pairs:
        if nm in low:
            return tk
    return ""


def _split_author_broker(raw: str) -> tuple[str, str]:
    txt = str(raw or "").strip()
    m = re.search(r"\(([^()]+)\)\s*$", txt)
    if m:
        broker = m.group(1).strip()
        analyst = txt[:m.start()].strip().rstrip(",")
        return broker, analyst
    return txt, ""


def fetch_recommendations(by_tk: dict[str, Any], pairs: list[tuple[str, str]], pages: int = 12) -> list[dict[str, Any]]:
    if BeautifulSoup is None:
        return []
    recs: list[dict[str, Any]] = []
    seen: set[str] = set()

    for pg in range(1, pages + 1):
        url = "https://www.biznesradar.pl/rekomendacje/" if pg == 1 else f"https://www.biznesradar.pl/rekomendacje/,{pg}"
        html = _fetch_html(url)
        if not html:
            break
        soup = BeautifulSoup(html, "html.parser")
        table = soup.find("table", class_=re.compile(r"qTableFull|table"))
        if not table:
            continue
        rows_found = 0
        for tr in table.find_all("tr"):
            tds = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
            if len(tds) < 7:
                continue
            rows_found += 1
            prof, action, target_s, cur_s, upside_s, issue_px_s, dt_s = tds[:7]
            author_s = tds[7] if len(tds) > 7 else ""

            tk = _match_ticker(prof, by_tk, pairs)
            if not tk:
                continue

            dt_m = re.search(r"(\d{4}-\d{2}-\d{2})", dt_s)
            dt = dt_m.group(1) if dt_m else dt_s[:10]
            broker, analyst = _split_author_broker(author_s)
            target_px = _parse_num(target_s)
            issue_px = _parse_num(issue_px_s)
            link_a = tr.find("a", href=True)
            href = link_a["href"] if link_a else ""
            full_url = f"https://www.biznesradar.pl{href}" if href.startswith("/") else "https://www.biznesradar.pl/rekomendacje/"

            key = f"{tk}|{dt}|{broker}|{action}|{target_px}"
            if key in seen:
                continue
            seen.add(key)

            recs.append({
                "ticker": tk,
                "date": dt,
                "action": action.strip().capitalize(),
                "target_price": round(target_px, 2) if target_px is not None else None,
                "price_at_issue": round(issue_px, 2) if issue_px is not None else None,
                "broker": broker or "Dom Maklerski",
                "analyst": analyst,
                "source": "BiznesRadar / Rekomendacje BM",
                "url": full_url,
            })
        if rows_found == 0:
            break
        time.sleep(0.35)

    recs.sort(key=lambda x: (x.get("date") or "", x.get("ticker") or ""), reverse=True)
    return recs


def main() -> None:
    if not BUNDLE_PATH.is_file():
        raise SystemExit(f"Brak {BUNDLE_PATH}")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    companies = bundle.get("companies") or []
    by_tk, pairs = _build_matcher(companies)

    print("[1/1] Pobieranie rekomendacji biur maklerskich GPW (12 stron BiznesRadar)...")
    recs = fetch_recommendations(by_tk, pairs, pages=12)

    by_ticker: dict[str, list[dict[str, Any]]] = {}
    brokers_set: set[str] = set()
    for r in recs:
        by_ticker.setdefault(r["ticker"], []).append(r)
        if r.get("broker"):
            brokers_set.add(r["broker"])

    for tk in by_ticker:
        by_ticker[tk] = by_ticker[tk][:10]

    payload = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "summary": {
            "total_recommendations": len(recs),
            "companies_covered": len(by_ticker),
            "unique_brokers": len(brokers_set),
        },
        "latest_feed": recs[:60],
        "by_ticker": by_ticker,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] broker_recs_bundle.json: {len(recs)} rekomendacji dla {len(by_ticker)} spolek z {len(brokers_set)} biur maklerskich.")


if __name__ == "__main__":
    main()
