"""Pobiera publiczne rekomendacje polskich biur maklerskich (Bankier / BiznesRadar) i wpina w karty spolek GPW."""
from __future__ import annotations

import json
import re
import time
import unicodedata
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
STOCKS_BUNDLE = ROOT / "web" / "data" / "stocks_bundle.json"
STOCKS_DIR = ROOT / "web" / "data" / "stocks"
ETF_BUNDLE = ROOT / "web" / "data" / "etf_bundle.json"
CACHE_PATH = ROOT / "data" / "broker_recs_cache.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
}

ALIASES = {
    "orlen": "PKN", "pkn orlen": "PKN", "pko bp": "PKO", "pko bank polski": "PKO",
    "pekao": "PEO", "bank pekao": "PEO", "cd projekt": "CDR", "dino": "DNP",
    "dino polska": "DNP", "allegro": "ALE", "kghm": "KGH", "orange": "OPL",
    "orange polska": "OPL", "pepco": "PCO", "alior": "ALR", "alior bank": "ALR",
    "budimex": "BDX", "grupa kety": "KTY", "kety": "KTY", "kruk": "KRU",
    "mbank": "MBK", "santander": "SPL", "santander bank polska": "SPL",
    "modivo": "CCC", "ccc": "CCC", "zabka": "ZAB", "zabka group": "ZAB",
    "cyfrowy polsat": "CPS", "asbis": "ASB", "asseco poland": "ACP",
    "asseco": "ACP", "inter cars": "CAR", "tauron": "TPE", "enea": "ENA",
    "millennium": "MIL", "bank millennium": "MIL", "ing": "ING",
    "ing bank slaski": "ING", "handlowy": "BHW", "bank handlowy": "BHW",
    "benefit": "BFT", "benefit systems": "BFT", "dom development": "DOM",
    "develia": "DVL", "text": "TXT", "livechat": "TXT", "synektik": "SNT",
    "wirtualna polska": "WPL", "rainbow": "RBW", "rainbow tours": "RBW",
    "playway": "PLW", "11 bit": "11B", "11 bit studios": "11B",
    "auto partner": "APR", "neuca": "NEU", "diagnostyka": "DIA",
    "cyber_folks": "CBF", "cyberfolks": "CBF", "vercom": "VRC",
    "mirbud": "MIR", "unimot": "UNT", "torpol": "TOR", "vigo": "VGO",
    "voxel": "VOX", "selena": "SEL", "ryvu": "RVU", "shoper": "SHP",
    "murapol": "MUR", "atal": "1AT", "amrest": "EAT", "eurocash": "EUR",
    "grupa azoty": "ATT", "azoty": "ATT", "bogdanka": "LWB", "jsw": "JSW",
    "pge": "PGE", "gpw": "GPW", "xtb": "XTB", "huuuge": "HUG",
    "ten square": "TEN", "ten square games": "TEN", "celon": "CLN",
    "mabion": "MAB", "captor": "CTX", "cognor": "COG", "dadelo": "DAD",
    "oponeo": "OPN", "kogeneracja": "KGN", "polimex": "PXM",
    "stalexport": "STX", "stalprodukt": "STP", "toya": "TOA", "wasko": "WAS",
    "wielton": "WLT", "wawel": "WWL", "ferro": "FRO", "forte": "FTE",
    "erbud": "ERB", "enter air": "ENT", "echo": "ECH", "echo investment": "ECH",
    "gtc": "GTC", "mci": "MCI", "lubawa": "LBW", "lentex": "LTX",
    "bioton": "BIO", "boryszew": "BRS", "bos": "BOS", "ci games": "CIG",
    "comp": "CMP", "agora": "AGO", "ambra": "AMB", "amica": "AMC",
    "apator": "APT", "arctic": "ATC", "arctic paper": "ATC", "astarta": "AST",
    "action": "ACT", "ab": "ABE", "asseco bs": "ABS", "asseco see": "ASE",
    "bnp paribas": "BNP", "grupa pracuj": "GPP", "pracuj": "GPP",
    "grenevia": "GRX", "polenergia": "PEP", "selvita": "SLV", "lpp": "LPP",
    "pzu": "PZU", "vrg": "VRG", "vindexus": "VIN", "votum": "VOT",
    "onde": "OND", "ml system": "MLS", "mercator": "MRC", "mobruk": "MBR",
    "medicalgorithmics": "MDG", "mangata": "MGT", "newag": "NWG",
    "pkp cargo": "PKP", "quercus": "QRS", "relpol": "RLP", "sfd": "SFD",
    "sygnity": "SGN", "sniezka": "SKA", "sanok": "SNK", "trakcja": "TRK",
    "unibep": "UNI", "creotech": "CRI", "datawalk": "DAT", "decore": "DCR",
    "digital network": "DIG", "pcc rokita": "PCR", "police": "PCE",
    "phn": "PHN", "imc": "IMC", "kredyt inkaso": "KRI", "kruszwica": "KSW",
    "cloud": "CLD", "cloud technologies": "CLD", "boombit": "BBT",
    "biomed": "BML", "synthaverse": "SVE", "all in": "ALG", "answear": "ANR",
    "archicom": "ARH", "atende": "ATD", "atm grupa": "ATG", "bumech": "BMC",
}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode("ascii")
    s = s.lower()
    s = re.sub(r"\b(s\.?a\.?|spolka akcyjna|grupa kapitalowa|holding|se|nv|plc)\b", " ", s)
    s = re.sub(r"[^a-z0-9_]+", " ", s).strip()
    return s


def parse_price(s: str) -> float | None:
    if not s:
        return None
    m = re.search(r"(\d[\d\s]*[.,]\d+|\d[\d\s]*)", s.replace("\xa0", " "))
    if not m:
        return None
    raw = m.group(1).replace(" ", "").replace(",", ".")
    try:
        v = float(raw)
        return round(v, 2) if v > 0 else None
    except ValueError:
        return None


def parse_date(s: str) -> str | None:
    s = str(s or "").strip()
    m1 = re.search(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m1:
        return m1.group(0)
    m2 = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", s)
    if m2:
        return f"{m2.group(3)}-{m2.group(2)}-{m2.group(1)}"
    return None


class TableExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tables: list[list[list[str]]] = []
        self._in_table = 0
        self._cur_table: list[list[str]] = []
        self._cur_row: list[str] | None = None
        self._cur_cell: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "table":
            self._in_table += 1
            if self._in_table == 1:
                self._cur_table = []
        elif self._in_table == 1 and t == "tr":
            self._cur_row = []
        elif self._in_table == 1 and t in ("td", "th") and self._cur_row is not None:
            self._cur_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("td", "th") and self._cur_cell is not None and self._cur_row is not None:
            txt = " ".join("".join(self._cur_cell).split())
            self._cur_row.append(txt)
            self._cur_cell = None
        elif t == "tr" and self._cur_row is not None:
            if any(c for c in self._cur_row):
                self._cur_table.append(self._cur_row)
            self._cur_row = None
        elif t == "table" and self._in_table > 0:
            if self._in_table == 1 and self._cur_table:
                self.tables.append(self._cur_table)
            self._in_table -= 1

    def handle_data(self, data: str) -> None:
        if self._cur_cell is not None:
            self._cur_cell.append(data)


def fetch_html(url: str) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=15) as resp:
        raw = resp.read()
        charset = resp.headers.get_content_charset() or "utf-8"
        return raw.decode(charset, errors="replace")


def extract_recs_from_html(html: str, source_name: str) -> list[dict[str, Any]]:
    parser = TableExtractor()
    parser.feed(html)
    out: list[dict[str, Any]] = []
    for tbl in parser.tables:
        if len(tbl) < 3:
            continue
        header = [norm(h) for h in tbl[0]]
        joined = " ".join(header)
        if not any(k in joined for k in ("rekomendacj", "cena docelowa", "instytucj", "biuro", "podmiot")):
            continue

        def col_idx(keywords: tuple[str, ...]) -> int | None:
            for idx, h in enumerate(header):
                if any(k in h for k in keywords):
                    return idx
            return None

        c_comp = col_idx(("spolka", "walor", "emitent", "nazwa"))
        c_rec = col_idx(("rekomendacj", "zalecenie", "ocena"))
        c_tp = col_idx(("docelowa", "target", "wycena"))
        c_inst = col_idx(("instytucj", "biuro", "podmiot", "wydajac", "dom maklerski", "analityk", "zrodlo"))
        c_date = col_idx(("data", "dzien"))
        if c_comp is None or c_rec is None:
            continue

        for row in tbl[1:]:
            if len(row) <= max(x for x in (c_comp, c_rec, c_tp or 0, c_inst or 0, c_date or 0)):
                continue
            comp_raw = row[c_comp].strip()
            rec_raw = row[c_rec].strip()
            inst_raw = row[c_inst].strip() if c_inst is not None else ""
            tp_val = parse_price(row[c_tp]) if c_tp is not None else None
            dt_val = parse_date(row[c_date]) if c_date is not None else None
            if not comp_raw or not rec_raw:
                continue
            out.append({
                "company_raw": comp_raw,
                "date": dt_val or "",
                "institution": inst_raw or "Dom maklerski",
                "rating": rec_raw,
                "target_price": tp_val,
                "source": source_name,
            })
    return out


def build_ticker_lookup(companies: list[dict[str, Any]]) -> dict[str, str]:
    lut: dict[str, str] = {}
    valid = {c["ticker"] for c in companies}
    for alias, tk in ALIASES.items():
        if tk in valid:
            lut[norm(alias)] = tk
    for c in companies:
        tk = c["ticker"]
        lut[tk.lower()] = tk
        for fld in ("name", "current_name"):
            v = c.get(fld)
            if v:
                n = norm(v)
                if n:
                    lut[n] = tk
                    first_tok = n.split()[0]
                    if len(first_tok) >= 4 and first_tok not in lut:
                        lut[first_tok] = tk
    return lut


def match_ticker(comp_raw: str, lut: dict[str, str], valid_tickers: set[str]) -> str | None:
    m_par = re.search(r"\(([A-Z0-9]{2,6})\)", comp_raw.upper())
    if m_par and m_par.group(1) in valid_tickers:
        return m_par.group(1)
    up = comp_raw.strip().upper()
    if up in valid_tickers:
        return up
    n = norm(comp_raw)
    if n in lut:
        return lut[n]
    for k, tk in lut.items():
        if len(k) >= 4 and (n.startswith(k + " ") or k.startswith(n + " ")):
            return tk
    return None


def cleanup_delisted_etfs() -> None:
    if not ETF_BUNDLE.exists():
        return
    eb = json.loads(ETF_BUNDLE.read_text(encoding="utf-8"))
    active, archived = [], list(eb.get("archived_etfs") or [])
    archived_tickers = {x.get("ticker") for x in archived}
    removed = []
    for e in eb.get("etfs") or []:
        tk = e.get("ticker")
        if tk in ("ETFBWIGTECH", "ETFW20L") or e.get("price") is None:
            if tk not in archived_tickers:
                e["active_listing"] = False
                archived.append(e)
            removed.append(tk)
        else:
            e["active_listing"] = True
            active.append(e)
    eb["etfs"] = active
    eb["archived_etfs"] = archived
    ETF_BUNDLE.write_text(json.dumps(eb, ensure_ascii=False), encoding="utf-8")
    print(f"[OK] etf_bundle.json: aktywnych ETF-ow = {len(active)}, zarchiwizowano bez kursu: {removed}")


def main() -> None:
    cleanup_delisted_etfs()

    sb = json.loads(STOCKS_BUNDLE.read_text(encoding="utf-8"))
    companies = sb.get("companies") or []
    valid_tickers = {c["ticker"] for c in companies}
    lut = build_ticker_lookup(companies)

    all_raw: list[dict[str, Any]] = []
    sources_spec = [
        ("Bankier.pl", [f"https://www.bankier.pl/gielda/rekomendacje?page={p}" for p in range(1, 9)]),
        ("BiznesRadar.pl", ["https://www.biznesradar.pl/rekomendacje/"] + [f"https://www.biznesradar.pl/rekomendacje/,{p}" for p in range(2, 8)]),
    ]
    for src_name, urls in sources_spec:
        src_count = 0
        for url in urls:
            try:
                html = fetch_html(url)
                rows = extract_recs_from_html(html, src_name)
                if not rows:
                    break
                all_raw.extend(rows)
                src_count += len(rows)
                time.sleep(0.25)
            except Exception as exc:
                print(f"  [warn] {src_name} ({url}): {exc}")
                break
        print(f"[INFO] {src_name}: pobrano {src_count} wpisow rekomendacji")

    by_ticker: dict[str, list[dict[str, Any]]] = {}
    for item in all_raw:
        tk = match_ticker(item["company_raw"], lut, valid_tickers)
        if not tk:
            continue
        rec = {
            "date": item["date"],
            "institution": item["institution"],
            "rating": item["rating"],
            "target_price": item["target_price"],
            "source": item["source"],
        }
        by_ticker.setdefault(tk, []).append(rec)

    # Deduplikacja i sortowanie od najnowszych
    for tk, lst in list(by_ticker.items()):
        seen = set()
        uniq = []
        for r in sorted(lst, key=lambda x: x.get("date") or "", reverse=True):
            key = (r.get("date"), norm(r.get("institution", "")), r.get("target_price"), norm(r.get("rating", "")))
            if key not in seen:
                seen.add(key)
                uniq.append(r)
        by_ticker[tk] = uniq[:15]

    if by_ticker:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps({
            "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "by_ticker": by_ticker,
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    updated = 0
    for c in companies:
        tk = c["ticker"]
        recs = by_ticker.get(tk) or []
        if not recs:
            continue
        det_path = STOCKS_DIR / f"{tk}.json"
        if det_path.exists():
            det = json.loads(det_path.read_text(encoding="utf-8"))
            prof = det.setdefault("company_profile", {})
            prof["recommendations"] = recs
            prof["profile_as_of"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            # Jezeli Yahoo nie dalo target_price, policz srednia z ostatnich max 5 rekomendacji BM
            tps = [r["target_price"] for r in recs[:5] if r.get("target_price")]
            if tps and c.get("target_price") is None:
                avg_tp = round(sum(tps) / len(tps), 2)
                c["target_price"] = avg_tp
                if c.get("price"):
                    c["target_upside_pct"] = round(((avg_tp / float(c["price"])) - 1.0) * 100.0, 2)
                ext = prof.setdefault("broker_consensus_ext", {})
                ext.setdefault("target_mean", avg_tp)
                ext.setdefault("target_low", min(tps))
                ext.setdefault("target_high", max(tps))
                ext.setdefault("analyst_count", len(tps))
                ext.setdefault("analyst_rating", recs[0]["rating"])
                ext["as_of"] = recs[0]["date"] or datetime.now(timezone.utc).strftime("%Y-%m-%d")
            if not c.get("analyst_rating") and recs[0].get("rating"):
                c["analyst_rating"] = recs[0]["rating"]
            c["broker_recs_count"] = len(recs)
            det_path.write_text(json.dumps(det, ensure_ascii=False), encoding="utf-8")
            updated += 1

    STOCKS_BUNDLE.write_text(json.dumps(sb, ensure_ascii=False), encoding="utf-8")
    print(f"[OK] Dopisano liste imiennych rekomendacji BM dla {updated} spolek GPW.")


if __name__ == "__main__":
    main()