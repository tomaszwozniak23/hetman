"""
HETMAN — Fetcher danych korporacyjnych GPW:
1) Feed Insider Trading (Art. 19 MAR) — BiznesRadar + PAP Biznes ESPI + news_bundle.json
2) Komunikaty ESPI / EBI — PAP Biznes + news_bundle.json
3) Akcjonariat (BiznesRadar) + Zarzad i Rada Nadzorcza (oficjalne Otwarte API KRS MS)
Zapisuje: web/data/corporate_bundle.json (inkrementalnie, nie kasuje juz pobranych spolek).

Uzycie:
  python -m modules.stocks.fetch_corporate_espi --quick      # feedy globalne + TOP 25 GPW (~35s)
  python -m modules.stocks.fetch_corporate_espi --all        # wszystkie 140 spolek (~3 min)
  python -m modules.stocks.fetch_corporate_espi --tickers PKN,PKO,XTB,KGH,ALR
"""
from __future__ import annotations

import argparse
import json
import re
import time
import unicodedata
import urllib.error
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
NEWS_PATH = WEB_DATA / "news_bundle.json"
OUT_PATH = WEB_DATA / "corporate_bundle.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _fetch_text(url: str, timeout: int = 16, accept: str = "text/html,application/xhtml+xml,*/*") -> str | None:
    req = urllib.request.Request(url, headers={**HEADERS, "Accept": accept})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            return raw.decode("utf-8", errors="replace")
    except Exception:
        return None


def _fetch_json(url: str, timeout: int = 16) -> dict[str, Any] | None:
    txt = _fetch_text(url, timeout=timeout, accept="application/json")
    if not txt:
        return None
    try:
        data = json.loads(txt)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _parse_pl_num(txt: str) -> float | None:
    s = re.sub(r"[^\d,.\-]", "", str(txt or "").replace("\xa0", "").replace(" ", ""))
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def build_ticker_matcher(companies: list[dict[str, Any]]) -> tuple[dict[str, dict[str, Any]], list[tuple[str, str]]]:
    by_tk: dict[str, dict[str, Any]] = {}
    name_pairs: list[tuple[str, str]] = []
    for c in companies:
        tk = str(c.get("ticker") or "").upper()
        if not tk:
            continue
        by_tk[tk] = c
        nm = str(c.get("name") or "")
        clean = re.sub(r"\b(s\.?\s*a\.?|spolka\s+akcyjna|grupa|holding|polska)\b", "", _norm(nm)).strip()
        if len(clean) >= 4:
            name_pairs.append((clean, tk))
        full = _norm(nm)
        if len(full) >= 4 and full != clean:
            name_pairs.append((full, tk))
        for al in c.get("ticker_aliases") or []:
            aln = _norm(str(al))
            if len(aln) >= 4:
                name_pairs.append((aln, tk))
    name_pairs.sort(key=lambda x: -len(x[0]))
    return by_tk, name_pairs


def match_ticker(text: str, by_tk: dict[str, dict[str, Any]], name_pairs: list[tuple[str, str]]) -> str:
    # 1. Explicit (TICKER) in brackets
    for m in re.finditer(r"\(([A-Z0-9]{2,5})\)", str(text or "")):
        if m.group(1) in by_tk:
            return m.group(1)
    # 2. Company name prefix/substring
    low = _norm(text)
    for nm, tk in name_pairs:
        if nm in low:
            return tk
    # 3. Exact uppercase ticker token
    for tok in re.findall(r"\b[A-Z0-9]{3}\b", str(text or "")):
        if tok in by_tk:
            return tok
    return ""


# ---------------- 1. INSIDER TRADING (BiznesRadar) ----------------
def fetch_biznesradar_insiders(by_tk: dict[str, Any], name_pairs: list[tuple[str, str]], pages: int = 3) -> list[dict[str, Any]]:
    if BeautifulSoup is None:
        return []
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for pg in range(1, pages + 1):
        url = "https://www.biznesradar.pl/transakcje-insiderow/" if pg == 1 else f"https://www.biznesradar.pl/transakcje-insiderow/,{pg}"
        html = _fetch_text(url)
        if not html:
            break
        soup = BeautifulSoup(html, "html.parser")
        table = soup.find("table", class_=re.compile(r"qTableFull|table"))
        if not table:
            continue
        for tr in table.find_all("tr"):
            tds = tr.find_all("td")
            if len(tds) < 5:
                continue
            texts = [td.get_text(" ", strip=True) for td in tds]
            row_txt = " | ".join(texts)
            link_a = tr.find("a", href=True)
            href = link_a["href"] if link_a else ""
            full_url = f"https://www.biznesradar.pl{href}" if href.startswith("/") else href

            # Extract date YYYY-MM-DD or DD.MM.YYYY
            dt_m = re.search(r"(\d{4}-\d{2}-\d{2})", row_txt)
            dt = dt_m.group(1) if dt_m else ""
            if not dt:
                dt2 = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", row_txt)
                if dt2:
                    dt = f"{dt2.group(3)}-{dt2.group(2)}-{dt2.group(1)}"

            # Detect company / ticker from first two cells or link
            tk = match_ticker(texts[0] + " " + (texts[1] if len(texts) > 1 else ""), by_tk, name_pairs)
            comp_label = texts[0]
            if re.match(r"^\d{4}-\d{2}-\d{2}", comp_label) and len(texts) > 1:
                comp_label = texts[1]

            side = "BUY" if re.search(r"\bkupn|\bnabyc|\bzakup", row_txt, re.I) else ("SELL" if re.search(r"\bsprzed|\bzbyc", row_txt, re.I) else "OTHER")
            # Numeric values heuristic (volume, price, value)
            nums = []
            for t in texts[2:]:
                if re.search(r"\d{4}-\d{2}-\d{2}", t):
                    continue
                n = _parse_pl_num(t)
                if n is not None and n > 0:
                    nums.append(n)
            vol = nums[0] if len(nums) >= 1 else None
            px = nums[1] if len(nums) >= 2 else None
            val = nums[2] if len(nums) >= 3 else (vol * px if vol and px else None)

            # Person / role heuristic: longest non-numeric text cell besides company
            person_candidates = [t for t in texts[1:] if len(t) > 4 and not re.match(r"^[\d\s,.\-%złPLN]+$", t) and not re.match(r"^\d{4}-\d{2}-\d{2}", t) and not re.match(r"^(Kupno|Sprzedaż|Nabycie|Zbycie)$", t, re.I)]
            person = person_candidates[0] if person_candidates else "Osoba pełniąca obowiązki zarządcze (MAR)"

            dedup_key = f"{dt}|{tk or comp_label}|{side}|{vol}|{val}"
            if dedup_key in seen:
                continue
            seen.add(dedup_key)
            out.append({
                "date": dt,
                "ticker": tk,
                "company": comp_label[:60],
                "person": person[:90],
                "side": side,
                "volume": int(vol) if vol is not None else None,
                "price": round(px, 2) if px is not None else None,
                "value_pln": round(val, 2) if val is not None else None,
                "source": "BiznesRadar / MAR art. 19",
                "url": full_url or "https://www.biznesradar.pl/transakcje-insiderow/",
            })
        time.sleep(0.45)
    return out


# ---------------- 2. KOMUNIKATY ESPI / EBI (PAP Biznes + local news_bundle) ----------------
def fetch_pap_espi_ebi(by_tk: dict[str, Any], name_pairs: list[tuple[str, str]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    reports: list[dict[str, Any]] = []
    mar_insiders: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    endpoints = [
        ("ESPI", "https://biznes.pap.pl/espi/current?page={p}", 3),
        ("EBI", "https://biznes.pap.pl/espi/ebi?page={p}", 2),
    ]

    if BeautifulSoup is not None:
        for system_tag, tpl, max_p in endpoints:
            for pg in range(1, max_p + 1):
                html = _fetch_text(tpl.format(p=pg))
                if not html:
                    break
                soup = BeautifulSoup(html, "html.parser")
                links = soup.find_all("a", href=re.compile(r"/wiadomosci/|/espi/pl/reports/view/|/pl/news/listings/info/"))
                for a in links:
                    title = a.get_text(" ", strip=True)
                    if len(title) < 12:
                        continue
                    href = a.get("href", "")
                    full_url = f"https://biznes.pap.pl{href}" if href.startswith("/") else href
                    if full_url in seen_urls:
                        continue
                    seen_urls.add(full_url)

                    parent_txt = a.parent.parent.get_text(" ", strip=True) if a.parent and a.parent.parent else title
                    dt_m = re.search(r"(\d{4}-\d{2}-\d{2})", parent_txt)
                    dt = dt_m.group(1) if dt_m else datetime.now(timezone.utc).strftime("%Y-%m-%d")
                    tk = match_ticker(title, by_tk, name_pairs)
                    is_mar = bool(re.search(r"art\.?\s*19|transakcj.*os[oó]b|powiadomienie.*mar|nabyci[ae]\s+akcji\s+w[lł]asnych", title, re.I))
                    is_periodic = bool(re.search(r"raport\s+okresowy|kwartaln|p[oó][lł]roczn|roczn|qsr|psr|rs", title, re.I))
                    cat = "MAR / Insider" if is_mar else ("Raport okresowy" if is_periodic else system_tag)

                    item = {
                        "date": dt,
                        "ticker": tk,
                        "system": system_tag,
                        "category": cat,
                        "title": title[:220],
                        "source": "PAP Biznes",
                        "url": full_url,
                    }
                    reports.append(item)
                    if is_mar:
                        side = "BUY" if re.search(r"nabyc|kupn|skup", title, re.I) else ("SELL" if re.search(r"zbyc|sprzed", title, re.I) else "OTHER")
                        mar_insiders.append({
                            "date": dt,
                            "ticker": tk,
                            "company": by_tk[tk]["name"] if tk in by_tk else title.split(" ", 2)[0],
                            "person": title[:110],
                            "side": side,
                            "volume": None,
                            "price": None,
                            "value_pln": None,
                            "source": f"PAP {system_tag} (MAR art. 19)",
                            "url": full_url,
                        })
                time.sleep(0.35)

    # Scal lokalny news_bundle.json (gwarantuje komunikaty nawet przy ograniczeniach sieci)
    if NEWS_PATH.exists():
        try:
            nb = json.loads(NEWS_PATH.read_text(encoding="utf-8", errors="replace"))
            raw_items = nb.get("items") or nb.get("news") or nb.get("articles") or (nb if isinstance(nb, list) else [])
            for it in raw_items:
                if not isinstance(it, dict):
                    continue
                title = str(it.get("title") or it.get("headline") or "").strip()
                url = str(it.get("url") or it.get("link") or "").strip()
                src = str(it.get("source") or "ESPI/EBI").strip()
                if not title or url in seen_urls:
                    continue
                is_espi = bool(re.search(r"espi|ebi|raport\s+bie[zż]|raport\s+okres|art\.?\s*19|mar\b|\(\d+/\d{4}\)", f"{src} {title}", re.I))
                if not is_espi:
                    continue
                seen_urls.add(url or title)
                tk = str(it.get("ticker") or "").upper()
                if tk not in by_tk:
                    tk = match_ticker(title, by_tk, name_pairs)
                dt = str(it.get("published_at") or it.get("date") or it.get("pub_date") or "")[:10]
                is_mar = bool(re.search(r"art\.?\s*19|transakcj.*os[oó]b|powiadomienie.*mar", title, re.I))
                sys_tag = "EBI" if "ebi" in f"{src} {title}".lower() and "espi" not in f"{src} {title}".lower() else "ESPI"
                reports.append({
                    "date": dt,
                    "ticker": tk,
                    "system": sys_tag,
                    "category": "MAR / Insider" if is_mar else ("Raport okresowy" if re.search(r"okresow|kwartal|roczn|qsr", title, re.I) else sys_tag),
                    "title": title[:220],
                    "source": src[:40],
                    "url": url,
                })
                if is_mar:
                    side = "BUY" if re.search(r"nabyc|kupn|skup", title, re.I) else ("SELL" if re.search(r"zbyc|sprzed", title, re.I) else "OTHER")
                    mar_insiders.append({
                        "date": dt,
                        "ticker": tk,
                        "company": by_tk[tk]["name"] if tk in by_tk else tk,
                        "person": title[:110],
                        "side": side,
                        "volume": None,
                        "price": None,
                        "value_pln": None,
                        "source": f"{src} (MAR)",
                        "url": url,
                    })
        except Exception:
            pass

    reports.sort(key=lambda x: x.get("date") or "", reverse=True)
    return reports[:400], mar_insiders


# ---------------- 3. AKCJONARIAT (BiznesRadar) + ZARZAD / RADA (KRS Open API) ----------------
def _parse_krs_person(entry: dict[str, Any]) -> dict[str, str] | None:
    if not isinstance(entry, dict):
        return None
    nazw = entry.get("nazwisko")
    if isinstance(nazw, dict):
        last = " ".join(str(v) for v in nazw.values() if v).strip()
    else:
        last = str(nazw or "").strip()
    im = entry.get("imiona")
    if isinstance(im, dict):
        first = " ".join(str(v) for v in im.values() if v).strip()
    else:
        first = str(im or "").strip()
    role = str(entry.get("funkcjaWOrganie") or entry.get("funkcja") or "Członek organu").strip()
    full_name = f"{first} {last}".strip()
    if not full_name:
        return None
    return {"name": full_name, "role": role.title() if role.isupper() else role}


def fetch_krs_governance(krs_num: str) -> dict[str, Any]:
    krs = re.sub(r"\D", "", str(krs_num or "")).zfill(10)
    if len(krs) != 10 or krs == "0000000000":
        return {}
    url = f"https://api-krs.ms.gov.pl/api/krs/OdpisAktualny/{krs}?rejestr=P&format=json"
    data = _fetch_json(url, timeout=14)
    if not data:
        return {}
    odpis = data.get("odpis") or {}
    nag = odpis.get("naglowekA") or {}
    dane = odpis.get("dane") or {}
    dz2 = dane.get("dzial2") or {}

    rep = dz2.get("reprezentacja") or {}
    if isinstance(rep, list):
        rep = rep[0] if rep else {}
    zarzad = []
    for p in rep.get("sklad") or []:
        parsed = _parse_krs_person(p)
        if parsed:
            zarzad.append(parsed)

    nadzor_raw = dz2.get("organNadzoru") or []
    if isinstance(nadzor_raw, dict):
        nadzor_raw = [nadzor_raw]
    rada = []
    for org in nadzor_raw:
        if not isinstance(org, dict):
            continue
        for p in org.get("sklad") or []:
            parsed = _parse_krs_person(p)
            if parsed:
                rada.append(parsed)

    return {
        "krs": krs,
        "krs_as_of": str(nag.get("stanZDnia") or "")[:10],
        "representation_rules": str(rep.get("sposobReprezentacji") or "")[:260],
        "management_board": zarzad,
        "supervisory_board": rada,
        "source": "Otwarte API KRS (MS)",
    }


def fetch_company_corporate(ticker: str, company_meta: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "ticker": ticker,
        "name": company_meta.get("name", ""),
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "krs": "",
        "nip": "",
        "ceo": "",
        "website": "",
        "address": "",
        "shareholders": [],
        "management_board": [],
        "supervisory_board": [],
        "representation_rules": "",
        "krs_as_of": "",
    }
    if BeautifulSoup is None:
        return out

    html = _fetch_text(f"https://www.biznesradar.pl/akcjonariat/{ticker}")
    if not html:
        return out
    soup = BeautifulSoup(html, "html.parser")

    # 1. Tabela akcjonariuszy
    for tbl in soup.find_all("table"):
        headers = [th.get_text(" ", strip=True).lower() for th in tbl.find_all("th")]
        if not any("akcjonariusz" in h or "udzia" in h or "głos" in h or "akcj" in h for h in headers):
            continue
        for tr in tbl.find_all("tr"):
            tds = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
            if len(tds) < 2:
                continue
            holder = tds[0]
            if not holder or re.match(r"^(razem|suma|pozostali)", holder, re.I):
                continue
            pct = None
            shares = None
            dt = ""
            for cell in tds[1:]:
                if "%" in cell and pct is None:
                    pct = _parse_pl_num(cell)
                elif re.search(r"\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2}", cell) and not dt:
                    dt = cell
                else:
                    n = _parse_pl_num(cell)
                    if n is not None and n >= 100 and shares is None:
                        shares = int(n)
            if pct is not None or shares is not None:
                out["shareholders"].append({
                    "name": holder[:95],
                    "pct": round(pct, 2) if pct is not None else None,
                    "shares": shares,
                    "date": dt[:16],
                })
        if out["shareholders"]:
            break

    # 2. Metadane z boxa profilu (CEO, KRS, NIP, WWW, Adres)
    page_text = soup.get_text("\n", strip=True)
    m_krs = re.search(r"\bKRS[:\s]+(\d{6,10})\b", page_text)
    if m_krs:
        out["krs"] = m_krs.group(1).zfill(10)
    m_nip = re.search(r"\bNIP[:\s]+([0-9\-]{10,13})\b", page_text)
    if m_nip:
        out["nip"] = m_nip.group(1)
    m_ceo = re.search(r"\bCEO[:\s]+([^\n]{3,65})", page_text)
    if m_ceo:
        out["ceo"] = m_ceo.group(1).strip()
    m_www = re.search(r"\bWWW[:\s]+(https?://[^\s\n]+)", page_text, re.I)
    if m_www:
        out["website"] = m_www.group(1).strip()
    m_adr = re.search(r"\bAdres[:\s]+([^\n]{5,90})", page_text)
    if m_adr:
        out["address"] = m_adr.group(1).strip()

    # 3. Zarzad i Rada Nadzorcza z oficjalnego Otwartego API KRS
    if out["krs"]:
        time.sleep(0.25)
        gov = fetch_krs_governance(out["krs"])
        if gov:
            out["management_board"] = gov.get("management_board") or []
            out["supervisory_board"] = gov.get("supervisory_board") or []
            out["representation_rules"] = gov.get("representation_rules") or ""
            out["krs_as_of"] = gov.get("krs_as_of") or ""

    # Jesli KRS zwrocil zanonimizowanego prezesa, doklej pelne nazwisko CEO z BiznesRadaru
    if out["ceo"]:
        if not out["management_board"]:
            out["management_board"].append({"name": out["ceo"], "role": "Prezes Zarządu (CEO)"})
        else:
            for member in out["management_board"]:
                if "prezes" in member["role"].lower() and "wice" not in member["role"].lower():
                    if "*" in member["name"]:
                        member["name"] = out["ceo"]
                    break

    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Hetman Corporate Governance, Insider Trading & ESPI/EBI fetcher")
    parser.add_argument("--quick", action="store_true", help="Feedy globalne + TOP 25 spolek wg MCap")
    parser.add_argument("--all", action="store_true", help="Wszystkie 140 spolek GPW")
    parser.add_argument("--tickers", type=str, default="", help="Lista tickerow po przecinku, np. PKN,PKO,XTB")
    parser.add_argument("--feeds-only", action="store_true", help="Tylko feed Insider Trading i ESPI/EBI")
    args = parser.parse_args()

    if not BUNDLE_PATH.exists():
        raise SystemExit(f"Brak pliku {BUNDLE_PATH}")

    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    companies = bundle.get("companies") or []
    by_tk, name_pairs = build_ticker_matcher(companies)

    # Zaladuj poprzedni bundle, zeby nie tracic juz pobranych profili
    existing_corp: dict[str, Any] = {}
    if OUT_PATH.exists():
        try:
            old = json.loads(OUT_PATH.read_text(encoding="utf-8"))
            existing_corp = old.get("companies") or {}
        except Exception:
            existing_corp = {}

    print("[1/3] Pobieranie feedu Insider Trading (BiznesRadar MAR art. 19)...")
    br_insiders = fetch_biznesradar_insiders(by_tk, name_pairs, pages=3)

    print("[2/3] Pobieranie komunikatow ESPI / EBI (PAP Biznes + news_bundle)...")
    espi_feed, pap_mar = fetch_pap_espi_ebi(by_tk, name_pairs)

    # Scal insiderow (BiznesRadar + PAP MAR)
    insiders_merged = br_insiders + pap_mar
    insiders_merged.sort(key=lambda x: x.get("date") or "", reverse=True)
    insiders_merged = insiders_merged[:200]

    # Dobor spolek do pobrania akcjonariatu i wladz
    targets: list[dict[str, Any]] = []
    if not args.feeds_only:
        if args.tickers:
            req = [t.strip().upper() for t in args.tickers.split(",") if t.strip()]
            targets = [by_tk[t] for t in req if t in by_tk]
        elif args.all:
            targets = sorted(companies, key=lambda c: float(c.get("mcap_mln") or 0), reverse=True)
        else:
            targets = sorted(companies, key=lambda c: float(c.get("mcap_mln") or 0), reverse=True)[:25]

    print(f"[3/3] Pobieranie Akcjonariatu + Zarzadu/Rady (KRS) dla {len(targets)} spolek...")
    ok_sh, ok_gov = 0, 0
    for idx, comp in enumerate(targets, 1):
        tk = str(comp.get("ticker") or "").upper()
        try:
            info = fetch_company_corporate(tk, comp)
            if info["shareholders"] or info["management_board"] or info["supervisory_board"] or info["krs"]:
                existing_corp[tk] = info
                if info["shareholders"]:
                    ok_sh += 1
                if info["management_board"] or info["supervisory_board"]:
                    ok_gov += 1
        except Exception:
            pass
        if idx % 10 == 0 or idx == len(targets):
            print(f"   postep: {idx}/{len(targets)} (akcjonariat: {ok_sh}, wladze KRS: {ok_gov})")
        time.sleep(0.5)

    # Indeksy per ticker dla ESPI i Insiderow
    espi_by_ticker: dict[str, list[dict[str, Any]]] = {}
    for rep in espi_feed:
        tk = rep.get("ticker") or ""
        if tk:
            espi_by_ticker.setdefault(tk, []).append(rep)
    for tk in espi_by_ticker:
        espi_by_ticker[tk] = espi_by_ticker[tk][:15]

    insiders_by_ticker: dict[str, list[dict[str, Any]]] = {}
    for ins in insiders_merged:
        tk = ins.get("ticker") or ""
        if tk:
            insiders_by_ticker.setdefault(tk, []).append(ins)

    out_payload = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "summary": {
            "insiders_count": len(insiders_merged),
            "espi_count": len(espi_feed),
            "companies_with_governance": len(existing_corp),
        },
        "insiders_feed": insiders_merged,
        "espi_feed": espi_feed,
        "espi_by_ticker": espi_by_ticker,
        "insiders_by_ticker": insiders_by_ticker,
        "companies": existing_corp,
    }
    OUT_PATH.write_text(json.dumps(out_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] corporate_bundle.json: {len(insiders_merged)} insiderow, {len(espi_feed)} komunikatow ESPI/EBI, {len(existing_corp)} profili korporacyjnych.")


if __name__ == "__main__":
    main()
