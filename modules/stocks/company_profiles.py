"""Load verified company profile data and optionally cache public yfinance metadata."""

from __future__ import annotations

import argparse
import json
import math
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def _read_json(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    with path.open(encoding="utf-8-sig") as source:
        value = json.load(source)
    if not isinstance(value, dict):
        raise ValueError(f"Plik profilu musi zawierać obiekt JSON: {path}")
    return value


def _profile_from_local_data(directory: Path, ticker: str) -> dict[str, Any]:
    profile: dict[str, Any] = {
        "description": None,
        "description_source": None,
        "sector": None,
        "industry": None,
        "country": None,
        "website": None,
        "full_time_employees": None,
        "major_holders": None,
        "major_holders_source": None,
        "major_holders_as_of": None,
        "institutional_holders": None,
        "management": None,
        "management_as_of": None,
        "consensus": None,
        "recommendations": None,
        "profile_as_of": None,
    }

    facts = _read_json(directory / ticker / "facts.json")
    description = facts.get("longBusinessSummary") or facts.get("description") or facts.get("company_description")
    for field in ("sector", "industry", "country", "website", "full_time_employees", "major_holders", "major_holders_source", "major_holders_as_of", "institutional_holders"):
        if facts.get(field) is not None:
            profile[field] = facts[field]
    if isinstance(description, str) and description.strip():
        profile["description"] = description.strip()
        profile["description_source"] = facts.get("description_source") or "facts.json"
    management = facts.get("management") or facts.get("companyOfficers")
    if isinstance(management, list):
        profile["management"] = management
    elif isinstance(management, dict):
        profile["management"] = management.get("officers") or management.get("members")
        profile["management_as_of"] = management.get("as_of_date") or management.get("stan_na")

    consensus = _read_json(directory / ticker / "consensus.json")
    events = _read_json(directory / ticker / "events_brokers.json")
    recommendations = events.get("rekomendacje")
    if isinstance(recommendations, list) and recommendations:
        profile["recommendations"] = [
            {
                "date": item.get("data_wydania"),
                "institution": item.get("instytucja"),
                "rating": item.get("rekomendacja"),
                "target_price": item.get("cena_docelowa"),
                "currency": events.get("waluta"),
            }
            for item in recommendations
            if isinstance(item, dict)
        ] or None
        profile["profile_as_of"] = events.get("stan_na")
    metrics = consensus.get("metrics")
    if isinstance(metrics, list) and metrics:
        profile["consensus"] = {
            "metrics": metrics,
            "source": consensus.get("source"),
            "as_of_date": consensus.get("as_of_date"),
        }
    return profile


def _normalize_management(value: Any) -> list[dict[str, Any]] | None:
    if not isinstance(value, list):
        return None
    result = []
    for member in value:
        if not isinstance(member, dict):
            continue
        result.append(
            {
                **member,
                "appointed_at": member.get("appointed_at") or member.get("appointment_date"),
                "tenure": member.get("tenure"),
            }
        )
    return result or None


def load_company_profiles(
    *,
    tickers: list[str],
    overrides: dict[str, Any] | None = None,
    data_dir: Path | None = None,
) -> dict[str, dict[str, Any]]:
    source = (overrides or {}).get("companies", overrides or {})
    if not isinstance(source, dict):
        raise ValueError("Pole companies w company_profiles.json musi być obiektem.")
    profiles: dict[str, dict[str, Any]] = {}
    for ticker in tickers:
        profile = _profile_from_local_data(data_dir, ticker) if data_dir else {}
        override = source.get(ticker, {})
        if not isinstance(override, dict):
            raise ValueError(f"Profil {ticker} musi być obiektem JSON.")
        profile.update(override)
        for field in (
            "description",
            "description_source",
            "sector",
            "industry",
            "country",
            "website",
            "full_time_employees",
            "major_holders",
            "major_holders_source",
            "major_holders_as_of",
            "institutional_holders",
            "management",
            "management_as_of",
            "consensus",
            "recommendations",
            "profile_as_of",
        ):
            profile.setdefault(field, None)
        profile["management"] = _normalize_management(profile["management"])
        profiles[ticker] = profile
    return profiles


def _write_profile_cache(path: Path, profiles: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=path.parent,
            prefix=f".{path.name}.", suffix=".tmp", delete=False,
        ) as destination:
            temporary = Path(destination.name)
            json.dump(profiles, destination, ensure_ascii=False, indent=2, allow_nan=False)
            destination.write("\n")
        temporary.replace(path)
    finally:
        if temporary is not None and temporary.exists():
            temporary.unlink()


def _json_scalar(value: Any) -> Any:
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if hasattr(value, "isoformat"):
        result = value.isoformat()
        return None if result == "NaT" else result[:10]
    return None


def cache_yfinance_profiles(
    *,
    bundle_path: str | Path,
    output_path: str | Path,
    limit: int | None = None,
    tickers: list[str] | None = None,
    refresh: bool = False,
    delay_seconds: float = 1.0,
    retries: int = 1,
) -> int:
    try:
        import yfinance
        from yfinance.exceptions import YFException, YFRateLimitError
    except ImportError as error:
        raise RuntimeError(
            "Cache yfinance wymaga opcjonalnego pakietu yfinance; zainstaluj go świadomie."
        ) from error

    if (limit is not None and limit < 1) or delay_seconds < 0 or retries < 0:
        raise ValueError("Limit musi być dodatni, a opóźnienie i liczba prób nieujemne.")
    with Path(bundle_path).open(encoding="utf-8") as source:
        bundle = json.load(source)
    output = Path(output_path)
    profiles = _read_json(output)
    companies = profiles.setdefault("companies", {})
    if not isinstance(companies, dict):
        raise ValueError("Pole companies w company_profiles.json musi być obiektem.")
    requested = {ticker.upper() for ticker in tickers or []}
    known_tickers: set[str] = set()
    candidates = []
    for company in bundle.get("companies", []):
        ticker = str(company.get("ticker") or "").upper()
        display_ticker = str(company.get("current_ticker") or ticker).upper()
        yf_ticker = str(company.get("yf_ticker") or "").upper()
        if display_ticker != ticker:
            yf_ticker = f"{display_ticker}.WA"
        if company.get("active_listing") is False or not ticker or not yf_ticker.endswith(".WA"):
            continue
        known_tickers.update((ticker, display_ticker))
        if requested and ticker not in requested and display_ticker not in requested:
            continue
        cached = companies.get(ticker)
        if not refresh and isinstance(cached, dict) and cached.get("profile_cache_complete"):
            continue
        candidates.append((company, ticker, yf_ticker))
    unknown = requested - known_tickers
    if unknown:
        raise ValueError(f"Nie znaleziono aktywnych tickerów GPW: {', '.join(sorted(unknown))}.")
    if limit is not None:
        candidates = candidates[:limit]

    updated = 0
    failures: list[str] = []
    errors = (YFException, OSError, ValueError, TypeError, KeyError, AttributeError)
    for index, (company, ticker, yf_ticker) in enumerate(candidates):
        aliases = company.get("ticker_aliases") or []
        try:
            instrument = yfinance.Ticker(yf_ticker)
            for attempt in range(retries + 1):
                try:
                    info = instrument.info
                    if not isinstance(info, dict) or not any(info.get(field) for field in (
                        "longBusinessSummary", "sector", "industry", "country", "website", "companyOfficers",
                    )):
                        raise ValueError(f"{yf_ticker}: Yahoo Finance nie zwrócił danych profilu.")
                    break
                except errors:
                    if attempt == retries:
                        raise
                    time.sleep(delay_seconds * (attempt + 1))
            existing = companies.get(ticker, {})
            if not isinstance(existing, dict):
                raise ValueError(f"Profil {ticker} musi być obiektem JSON.")
            profile = dict(existing)
            for field in ("sector", "industry", "country", "website"):
                if info.get(field) is not None:
                    profile[field] = info[field]
            if info.get("fullTimeEmployees") is not None:
                profile["full_time_employees"] = _json_scalar(info["fullTimeEmployees"])
            description = info.get("longBusinessSummary")
            if description:
                profile["description"] = description
                profile["description_source"] = f"Yahoo Finance ({yf_ticker})"
            officers = info.get("companyOfficers") or []
            if officers:
                profile["management"] = [
                    {
                        "name": _json_scalar(officer.get("name")),
                        "title": _json_scalar(officer.get("title")),
                        "age": _json_scalar(officer.get("age")),
                        "birth_year": _json_scalar(officer.get("yearBorn")),
                    }
                    for officer in officers if isinstance(officer, dict)
                ] or profile.get("management")
                profile["management_as_of"] = datetime.now(timezone.utc).date().isoformat()
            profile["profile_source"] = f"Yahoo Finance ({yf_ticker})"
            profile["profile_as_of"] = datetime.now(timezone.utc).date().isoformat()
            profile["profile_cache_complete"] = False
            if aliases:
                profile["ticker_aliases"] = aliases
            companies[ticker] = profile
            _write_profile_cache(output, profiles)
            holders_complete = True
            try:
                holders = instrument.major_holders
                if hasattr(holders, "iterrows"):
                    holder_rows = []
                    for label, row in holders.iterrows():
                        values = row.to_dict() if hasattr(row, "to_dict") else {}
                        value = values.get("Value")
                        if value is None and values:
                            value = next(iter(values.values()))
                        value = _json_scalar(value)
                        if value is not None:
                            holder_rows.append({"label": str(label), "value": value})
                    if holder_rows:
                        profile["major_holders"] = holder_rows
                        profile["major_holders_source"] = f"Yahoo Finance ({yf_ticker})"
                        profile["major_holders_as_of"] = datetime.now(timezone.utc).date().isoformat()
                        _write_profile_cache(output, profiles)
            except errors as error:
                holders_complete = False
                print(f"[UWAGA] {ticker}: nie udało się odczytać major_holders: {error}", file=sys.stderr)
            try:
                holders = instrument.institutional_holders
                if hasattr(holders, "iterrows"):
                    institutional = []
                    for _, row in holders.iterrows():
                        values = row.to_dict()
                        name = _json_scalar(values.get("Holder"))
                        if name:
                            institutional.append({
                                "name": name,
                                "shares": _json_scalar(values.get("Shares")),
                                "ownership_fraction": _json_scalar(values.get("% Out")),
                                "as_of_date": _json_scalar(values.get("Date Reported")),
                            })
                    if institutional:
                        profile["institutional_holders"] = institutional
                        profile["institutional_holders_source"] = f"Yahoo Finance ({yf_ticker})"
            except errors as error:
                holders_complete = False
                print(f"[UWAGA] {ticker}: nie udało się odczytać institutional_holders: {error}", file=sys.stderr)
            profile["profile_cache_complete"] = holders_complete
            _write_profile_cache(output, profiles)
            updated += 1
        except errors as error:
            failures.append(ticker)
            print(f"[UWAGA] {ticker} ({yf_ticker}): {type(error).__name__}: {error}", file=sys.stderr)
            if isinstance(error, YFRateLimitError):
                break
        if index + 1 < len(candidates):
            time.sleep(delay_seconds)
    if failures:
        raise RuntimeError(f"Nie pobrano profili: {', '.join(failures)}. Zapisane wyniki częściowe zachowano.")
    return updated


def main() -> None:
    parser = argparse.ArgumentParser(description="Opcjonalny cache profili spółek Yahoo Finance.")
    parser.add_argument("--cache-yfinance", action="store_true", help="Pobierz opis i skład zarządu.")
    parser.add_argument("--bundle", type=Path, default=Path("web/data/stocks_bundle.json"))
    parser.add_argument("--output", type=Path, default=Path("data/company_profiles.json"))
    parser.add_argument("--limit", type=int, default=3, help="Maksymalna liczba spółek w paczce (domyślnie 3).")
    parser.add_argument("--ticker", action="append", default=[], help="Ogranicz do wskazanego tickera; można powtórzyć.")
    parser.add_argument("--refresh", action="store_true", help="Odśwież również wcześniej pobrane profile.")
    args = parser.parse_args()
    if args.cache_yfinance:
        count = cache_yfinance_profiles(
            bundle_path=args.bundle, output_path=args.output, limit=args.limit,
            tickers=args.ticker, refresh=args.refresh,
        )
        if count:
            print(f"Zapisano profile Yahoo Finance dla {count} spółek: {args.output}")
        else:
            print("Brak nowych profili do pobrania; ukończone wpisy można odświeżyć przez --refresh.")
    else:
        parser.error("Podaj --cache-yfinance, aby wykonać opcjonalne pobranie danych.")


if __name__ == "__main__":
    main()
