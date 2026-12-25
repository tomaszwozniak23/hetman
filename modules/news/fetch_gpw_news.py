"""Fetch public Google News RSS items and local ESPI headlines for GPW companies."""

from __future__ import annotations

import argparse
import email.utils
import html
import ipaddress
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_STOCKS_BUNDLE = PROJECT_ROOT / "web" / "data" / "stocks_bundle.json"
DEFAULT_OUTPUT = PROJECT_ROOT / "web" / "data" / "news_bundle.json"
try:
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
except ModuleNotFoundError:
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
DEFAULT_ESPI = get_espi_feed_path()
REQUEST_DELAY_SECONDS = 3.0
REQUEST_TIMEOUT_SECONDS = 15
USER_AGENT = "HETMAN public GPW news reader/1.0"

COMPANY_ALIASES = {
    "ORLEN": "PKN",
    "PKO BP": "PKO",
    "CD Projekt": "CDR",
    "Allegro": "ALE",
    "Pekao": "PEO",
    "Dino": "DNP",
    "KGHM": "KGH",
    "Santander": "SPL",
    "mBank": "MBK",
    "Żabka": "ZAB",
    "Pepco": "PCO",
    "Budimex": "BDX",
    "Synektik": "SNT",
    "Alior": "ALR",
}

COMPANY_FEED_QUERIES = (
    '"ORLEN" GPW',
    '"PKO BP" GPW',
    '"CD Projekt" GPW',
    '"Allegro" GPW',
    '"Dino Polska" GPW',
    '"KGHM" GPW',
    '"Bank Pekao" GPW',
    '"PZU" GPW',
    '"LPP" GPW',
    '"XTB" GPW',
    '"Kruk" GPW',
)

FEEDS = (
    (
        "news",
        "GPW OR WIG20 OR giełda warszawska",
    ),
    (
        "fundamental",
        '("analiza spółki" OR "rekomendacja" OR "cena docelowa") GPW',
    ),
    ("technical", '"analiza techniczna" GPW OR WIG20'),
    *(("news", f"site:{domain} (GPW OR giełda OR akcje)") for domain in (
        "parkiet.com", "xtb.com", "biznesradar.pl", "strefainwestorow.pl",
        "businessinsider.com.pl", "onet.pl", "bankier.pl", "pap.pl", "stockwatch.pl",
    )),
    *(( "news", query) for query in COMPANY_FEED_QUERIES),
)

INDEX_TAGS = ("WIG20", "mWIG40", "sWIG80", "WIG")
CATEGORY_PRIORITY = {"news": 1, "analysis": 2, "fundamental": 2, "technical": 2, "espi": 3}


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style"}:
            self.skip_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style"} and self.skip_depth:
            self.skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self.skip_depth:
            self.parts.append(data)


def clean_html(value: str | None) -> str | None:
    if not value:
        return None
    parser = _TextExtractor()
    parser.feed(html.unescape(value))
    text = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
    text = re.sub(r"\s+([,.;:!?])", r"\1", text)
    return text or None


def _normalized(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    plain = "".join(char for char in decomposed if not unicodedata.combining(char))
    plain = re.sub(r"[^\w]+", " ", plain, flags=re.UNICODE)
    return re.sub(r"\s+", " ", plain).casefold().strip()


def _contains_phrase(text: str, phrase: str) -> bool:
    normalized_text = _normalized(text)
    normalized_phrase = _normalized(phrase)
    return bool(
        normalized_phrase
        and re.search(
            rf"(?<![\w]){re.escape(normalized_phrase)}(?![\w])",
            normalized_text,
            flags=re.UNICODE,
        )
    )


def _company_index(companies: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {
        str(company.get("ticker") or "").upper(): company
        for company in companies
        if company.get("ticker")
    }


def tag_article(
    title: str,
    summary: str | None,
    companies: list[dict[str, Any]],
    explicit_ticker: str | None = None,
) -> tuple[list[str], list[str]]:
    text = f"{title} {summary or ''}"
    by_ticker = _company_index(companies)
    tickers: set[str] = set()

    if explicit_ticker:
        ticker = explicit_ticker.strip().upper()
        if ticker in by_ticker:
            tickers.add(ticker)

    aliases: dict[str, str] = {}
    for company in companies:
        ticker = str(company.get("ticker") or "").upper()
        if not ticker:
            continue
        name = str(company.get("name") or "").strip()
        if name:
            aliases[name] = ticker
        symbol = str(company.get("ticker") or "").strip()
        if symbol:
            aliases[symbol] = ticker

    for alias, ticker in COMPANY_ALIASES.items():
        if ticker in by_ticker:
            aliases[alias] = ticker

    for alias, ticker in aliases.items():
        if alias.upper() == ticker and len(ticker) <= 3:
            if re.search(rf"(?<![\w]){re.escape(ticker)}(?![\w])", text):
                tickers.add(ticker)
        elif _contains_phrase(text, alias):
            tickers.add(ticker)

    index_tags: set[str] = set()
    for ticker in tickers:
        index_group = str(by_ticker[ticker].get("index_group") or "")
        if index_group in INDEX_TAGS:
            index_tags.add(index_group)

    for index_tag in INDEX_TAGS:
        if _contains_phrase(text, index_tag):
            index_tags.add(index_tag)

    return sorted(tickers), [tag for tag in INDEX_TAGS if tag in index_tags]


def _published_iso(value: str | None) -> str | None:
    if not value:
        return None
    try:
        parsed = email.utils.parsedate_to_datetime(value.strip())
    except (TypeError, ValueError, OverflowError):
        return None
    if parsed is None:
        return None
    return parsed.isoformat(timespec="seconds")


def _is_web_url(value: str) -> bool:
    try:
        parsed = urllib.parse.urlsplit(value.strip())
    except ValueError:
        return False
    return parsed.scheme.lower() in {"http", "https"} and bool(parsed.netloc)


def _image_url(value: str | None) -> str | None:
    if not value:
        return None
    try:
        parsed = urllib.parse.urlsplit(value.strip())
        host = (parsed.hostname or "").lower().rstrip(".")
        if parsed.scheme.lower() not in {"http", "https"} or not host or parsed.username or parsed.password:
            return None
        if host == "localhost" or host.endswith((".localhost", ".local")) or "." not in host:
            return None
        try:
            if not ipaddress.ip_address(host).is_global:
                return None
        except ValueError:
            pass
        return value.strip()
    except ValueError:
        return None


class _ImageExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.url: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "img" and not self.url:
            self.url = _image_url(dict(attrs).get("src"))


def _rss_image(item: ET.Element) -> str | None:
    media = "{http://search.yahoo.com/mrss/}"
    for element in item.iter():
        if element.tag in {media + "thumbnail", media + "content"}:
            if element.tag.endswith("content") and element.get("medium") not in (None, "image"):
                continue
            if element.tag.endswith("content") and element.get("type") and not element.get("type", "").lower().startswith("image/"):
                continue
            image = _image_url(element.get("url"))
            if image:
                return image
        if element.tag == "enclosure" and (element.get("type") or "").lower().startswith("image/"):
            image = _image_url(element.get("url"))
            if image:
                return image
    parser = _ImageExtractor()
    parser.feed(html.unescape(item.findtext("description") or ""))
    return parser.url


def parse_rss(
    xml_content: bytes | str,
    *,
    category: str,
    companies: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    root = ET.fromstring(xml_content)
    records: list[dict[str, Any]] = []
    for item in root.findall(".//item"):
        title = clean_html(item.findtext("title"))
        url = (item.findtext("link") or "").strip()
        if not title or not _is_web_url(url):
            continue
        summary = clean_html(item.findtext("description"))
        source_element = item.find("source")
        source = clean_html(source_element.text if source_element is not None else None)
        if not source:
            source = urllib.parse.urlsplit(url).hostname or "Google News"
        tickers, index_tags = tag_article(title, summary, companies)
        records.append({
            "tickers": tickers,
            "index_tags": index_tags,
            "category": category,
            "title": title,
            "summary": summary,
            "source": source,
            "image_url": _rss_image(item),
            "published_at": _published_iso(item.findtext("pubDate")),
            "url": url,
        })
    return records


def _canonical_url(value: str) -> str:
    parsed = urllib.parse.urlsplit(value.strip())
    query = [
        (key, val)
        for key, val in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
        if not key.lower().startswith("utm_")
    ]
    return urllib.parse.urlunsplit((
        parsed.scheme.lower(),
        parsed.netloc.lower(),
        parsed.path.rstrip("/"),
        urllib.parse.urlencode(query),
        "",
    ))


def deduplicate_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    result: list[dict[str, Any] | None] = []
    key_to_index: dict[str, int] = {}

    def preferred(
        left: dict[str, Any] | None,
        right: dict[str, Any] | None,
    ) -> dict[str, Any] | None:
        if left is None:
            return right
        if right is None:
            return left
        left_priority = CATEGORY_PRIORITY.get(left.get("category"), 0)
        right_priority = CATEGORY_PRIORITY.get(right.get("category"), 0)
        if right_priority != left_priority:
            return right if right_priority > left_priority else left
        return right if str(right.get("published_at") or "") > str(left.get("published_at") or "") else left

    for item in items:
        title_key = "title:" + _normalized(str(item.get("title") or ""))
        url = str(item.get("url") or "")
        url_key = "url:" + _canonical_url(url) if url else ""
        existing_indices = {
            key_to_index[key]
            for key in (title_key, url_key)
            if key and key in key_to_index
        }
        if not existing_indices:
            index = len(result)
            result.append(item)
        else:
            index = min(existing_indices)
            existing = result[index]
            result[index] = preferred(existing, item)
            if result[index] is not None and not result[index].get("image_url"):
                image = (existing or {}).get("image_url") or item.get("image_url")
                if image:
                    result[index] = {**result[index], "image_url": image}
            for duplicate_index in existing_indices:
                if duplicate_index == index:
                    continue
                result[index] = preferred(result[index], result[duplicate_index])
                result[duplicate_index] = None
                for existing_key, mapped_index in list(key_to_index.items()):
                    if mapped_index == duplicate_index:
                        key_to_index[existing_key] = index
        for key in (title_key, url_key):
            if key:
                key_to_index[key] = index

    return sorted(
        (item for item in result if item is not None),
        key=lambda item: (item.get("published_at") or "", item.get("title") or ""),
        reverse=True,
    )


def _fetch_url(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
        return response.read()


def _google_news_url(query: str) -> str:
    params = urllib.parse.urlencode({
        "q": query,
        "hl": "pl",
        "gl": "PL",
        "ceid": "PL:pl",
    })
    return f"https://news.google.com/rss/search?{params}"


def load_espi_items(path: Path, companies: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], str | None]:
    if not path.is_file():
        return [], None
    try:
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as error:
        return [], f"Nie można odczytać lokalnego ESPI: {error}"
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        return [], "Nieprawidłowy format lokalnego ESPI: oczekiwano obiektu z listą items."

    records: list[dict[str, Any]] = []
    for item in raw["items"]:
        if not isinstance(item, dict):
            continue
        title = clean_html(item.get("title"))
        url = str(item.get("link") or item.get("url") or "").strip()
        if not title or not _is_web_url(url):
            continue
        summary = clean_html(item.get("summary") or item.get("description"))
        tickers, index_tags = tag_article(
            title,
            summary,
            companies,
            explicit_ticker=str(item.get("ticker") or ""),
        )
        records.append({
            "tickers": tickers,
            "index_tags": index_tags,
            "category": "espi",
            "title": title,
            "summary": summary,
            "source": clean_html(item.get("source")) or "ESPI",
            "published_at": _published_iso(str(item.get("published") or "")),
            "url": url,
        })
    return records, None


def build_news_bundle(
    *,
    stocks_bundle_path: Path = DEFAULT_STOCKS_BUNDLE,
    output_path: Path = DEFAULT_OUTPUT,
    espi_path: Path = DEFAULT_ESPI,
    fetcher: Any = _fetch_url,
    delay_seconds: float = REQUEST_DELAY_SECONDS,
) -> dict[str, Any]:
    companies: list[dict[str, Any]] = []
    if stocks_bundle_path.is_file():
        stocks_data = json.loads(stocks_bundle_path.read_text(encoding="utf-8"))
        if isinstance(stocks_data, dict) and isinstance(stocks_data.get("companies"), list):
            companies = stocks_data["companies"]
    else:
        raise FileNotFoundError(f"Brak pakietu spółek GPW: {stocks_bundle_path}")

    collected: list[dict[str, Any]] = []
    feed_log: list[dict[str, Any]] = []
    for index, (category, query) in enumerate(FEEDS):
        if index and delay_seconds > 0:
            time.sleep(delay_seconds)
        url = _google_news_url(query)
        try:
            records = parse_rss(fetcher(url), category=category, companies=companies)
            collected.extend(records)
            feed_log.append({
                "source": "Google News RSS",
                "category": category,
                "query": query,
                "status": "ok",
                "items_count": len(records),
                "error": None,
            })
        except (urllib.error.URLError, TimeoutError, OSError, ET.ParseError, ValueError) as error:
            feed_log.append({
                "source": "Google News RSS",
                "category": category,
                "query": query,
                "status": "error",
                "items_count": 0,
                "error": str(error),
            })

    espi_items, espi_error = load_espi_items(espi_path, companies)
    collected.extend(espi_items)
    feed_log.append({
        "source": "HetmanLite ESPI cache",
        "category": "espi",
        "status": "error" if espi_error else ("ok" if espi_path.is_file() else "unavailable"),
        "items_count": len(espi_items),
        "error": espi_error,
    })

    items = deduplicate_items(collected)
    bundle = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "sources": feed_log,
        "companies": [
            {
                "ticker": str(company.get("ticker") or ""),
                "name": company.get("name"),
                "index_group": company.get("index_group"),
                "sector_16": company.get("sector_16"),
                "logo_url": company.get("logo_url"),
            }
            for company in companies
            if company.get("ticker")
        ],
        "items": items,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(bundle, ensure_ascii=False, allow_nan=False, indent=2) + "\n",
        encoding="utf-8",
    )
    failed_feeds = sum(1 for entry in feed_log if entry["status"] == "error")
    print(f"[OK] Zapisano {len(items)} unikalnych wpisów do {output_path}; błędy źródeł: {failed_feeds}.")
    for entry in feed_log:
        if entry["status"] != "ok":
            print(f"[UWAGA] {entry['source']} ({entry.get('category')}): {entry['error'] or 'źródło niedostępne'}")
    return bundle


def main() -> None:
    parser = argparse.ArgumentParser(description="Pobiera publiczne wiadomości GPW z RSS i lokalnego cache ESPI.")
    parser.add_argument("--stocks-bundle", type=Path, default=DEFAULT_STOCKS_BUNDLE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--espi", type=Path, default=DEFAULT_ESPI)
    parser.add_argument("--delay", type=float, default=REQUEST_DELAY_SECONDS)
    args = parser.parse_args()
    build_news_bundle(
        stocks_bundle_path=args.stocks_bundle,
        output_path=args.output,
        espi_path=args.espi,
        delay_seconds=max(0.0, args.delay),
    )


if __name__ == "__main__":
    main()
