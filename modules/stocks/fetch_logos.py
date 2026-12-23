"""Pobiera logotypy spółek z domen zapisanych w lokalnym cache."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


USER_AGENT = "Hetman GPW screener/1.0"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
REQUEST_DELAY_SECONDS = 0.8


def _read_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as source:
        value = json.load(source)
    if not isinstance(value, dict):
        raise ValueError(f"Nieprawidłowy plik JSON: {path}")
    return value


def _logo_path(ticker: str, output_dir: Path) -> Path | None:
    return next(
        (
            candidate
            for extension in ("svg", "png")
            if (candidate := output_dir / f"{ticker}.{extension}").is_file()
        ),
        None,
    )


def _download(url: str) -> bytes | None:
    request = Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urlopen(request, timeout=12) as response:
            content = response.read()
    except HTTPError as error:
        if error.code == 429:
            raise
        return None
    except (URLError, TimeoutError):
        return None
    return content if content.startswith(PNG_SIGNATURE) else None


def _download_domain_logo(domain: str) -> bytes | None:
    favicon_url = "https://www.google.com/s2/favicons?" + urlencode({"domain": domain, "sz": 128})
    time.sleep(REQUEST_DELAY_SECONDS)
    image = _download(favicon_url)
    if image:
        return image
    time.sleep(REQUEST_DELAY_SECONDS)
    return _download(f"https://logoapi.sh/{quote(domain, safe='')}.png")


def _write_bundle_logo_urls(bundle_path: Path, logo_dir: Path) -> int:
    bundle = _read_json(bundle_path)
    linked = 0
    for company in bundle.get("companies", []):
        ticker = str(company.get("ticker") or "")
        logo = _logo_path(ticker, logo_dir)
        if logo:
            company["logo_url"] = f"assets/logos/{logo.name}"
            linked += 1
        else:
            company.pop("logo_url", None)
    with bundle_path.open("w", encoding="utf-8", newline="\n") as destination:
        json.dump(bundle, destination, ensure_ascii=False, indent=2, allow_nan=False)
        destination.write("\n")
    return linked


def fetch_logos(
    *,
    bundle_path: str | Path | None = None,
    output_dir: str | Path | None = None,
    domains_path: str | Path | None = None,
) -> dict[str, int | bool]:
    project_dir = Path(__file__).resolve().parents[2]
    bundle = Path(bundle_path) if bundle_path else project_dir / "web" / "data" / "stocks_bundle.json"
    logos = Path(output_dir) if output_dir else project_dir / "web" / "assets" / "logos"
    domains_file = Path(domains_path) if domains_path else project_dir / "data" / "company_domains.json"
    if not bundle.is_file():
        raise FileNotFoundError(f"Brak pakietu danych spółek: {bundle}")
    if not domains_file.is_file():
        raise FileNotFoundError(f"Brak cache domen spółek: {domains_file}")

    companies = _read_json(bundle).get("companies", [])
    domains = _read_json(domains_file)
    logos.mkdir(parents=True, exist_ok=True)
    fetched = 0
    failed = 0
    rate_limited = False
    for company in companies:
        ticker = str(company.get("ticker") or "")
        if not ticker or _logo_path(ticker, logos):
            continue
        domain = domains.get(ticker)
        if not isinstance(domain, str) or not domain.strip():
            continue
        try:
            image = _download_domain_logo(domain.strip())
        except HTTPError as error:
            if error.code == 429:
                rate_limited = True
                print("[STOP] Źródło zgłosiło HTTP 429; wstrzymuję dalsze pobieranie.", file=sys.stderr)
                break
            failed += 1
            print(f"[BŁĄD] {ticker} ({domain}): HTTP {error.code}.", file=sys.stderr)
            continue
        if image is None:
            failed += 1
            print(f"[BRAK] {ticker}: brak poprawnego PNG dla domeny {domain}.", file=sys.stderr)
            continue
        (logos / f"{ticker}.png").write_bytes(image)
        fetched += 1
        print(f"[OK] {ticker}: pobrano favicon/logo domeny {domain}.")

    linked = _write_bundle_logo_urls(bundle, logos)
    return {"downloaded": fetched, "failed": failed, "linked": linked, "rate_limited": rate_limited}


if __name__ == "__main__":
    result = fetch_logos()
    print(
        f"[DONE] pobrano: {result['downloaded']}, błędy: {result['failed']}, "
        f"w pakiecie: {result['linked']}"
    )
    if result["rate_limited"]:
        raise SystemExit(1)
