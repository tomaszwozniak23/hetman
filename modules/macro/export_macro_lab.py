"""Export an offline-capable, provenance-labelled macro research dataset."""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import json
import math
import socket
import sqlite3
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
try:
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
except ModuleNotFoundError:
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
LITE = get_hetman_lite_dir()
FRED = {
    "DFF": ("Fed Funds", True), "DGS2": ("USA 2Y", True),
    "DGS5": ("USA 5Y", True), "DGS10": ("USA 10Y", True),
    "DGS30": ("USA 30Y", True), "T10Y2Y": ("USA 10Y − 2Y", True),
    "T10YIE": ("USA 10Y breakeven", True), "DFII10": ("USA 10Y real yield", True),
    "BAMLH0A0HYM2": ("USA High Yield OAS", True), "VIXCLS": ("VIX", False),
    "DTWEXBGS": ("Broad USD Index", False), "DCOILBRENTEU": ("Brent", False),
    "PCOPPUSDM": ("Miedź", False), "NFCI": ("NFCI", False),
    "CPIAUCSL": ("CPI USA", False), "CPILFESL": ("Core CPI USA", False),
    "PPIACO": ("PPI USA", False), "PPIFIS": ("PPI final demand USA", False),
    "RSAFS": ("Sprzedaż detaliczna USA", False), "UNRATE": ("Bezrobocie USA", True),
}
MONTHLY = {"PCOPPUSDM", "CPIAUCSL", "CPILFESL", "PPIACO", "PPIFIS", "RSAFS", "UNRATE"}
NBP = {"NBP_USD_PLN": ("USD/PLN", "usd"), "NBP_EUR_PLN": ("EUR/PLN", "eur"),
       "NBP_CHF_PLN": ("CHF/PLN", "chf"), "NBP_GOLD_PLN": ("Złoto PLN/g", "gold")}


def read_json(path: Path, default):
    if not path.exists():
        return default
    with path.open(encoding="utf-8") as file:
        return json.load(file)


def observation(date, value):
    try:
        value = float(value)
        if not math.isfinite(value):
            return None
        dt.date.fromisoformat(date + "-01" if len(date) == 7 else date)
        return {"date": date, "value": value}
    except (ValueError, TypeError):
        return None


def make_series(identifier, name, category, frequency, unit, source, is_rate, rows):
    points = {}
    for date, value in rows:
        item = observation(date, value)
        if item:
            points[item["date"]] = item["value"]
    values = [{"date": date, "value": value} for date, value in sorted(points.items())]
    return {"id": identifier, "name": name, "category": category, "frequency": frequency,
            "unit": unit, "source": source, "last_date": values[-1]["date"] if values else None,
            "is_rate": is_rate, "values": values}


def timed_out(exc):
    return isinstance(exc, (TimeoutError, socket.timeout)) or (
        isinstance(exc, urllib.error.URLError) and isinstance(exc.reason, (TimeoutError, socket.timeout)))


def fetch_fred(identifier):
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={identifier}&cosd=2020-01-01"
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
        "Accept": "text/csv,*/*",
    })
    for attempt in range(2):
        try:
            with urllib.request.urlopen(request, timeout=12) as response:
                text = response.read(8_000_000).decode("utf-8-sig")
            break
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            if attempt or not timed_out(exc):
                raise
    reader = csv.DictReader(io.StringIO(text))
    return [(row.get("observation_date", row.get("DATE")), row.get(identifier)) for row in reader]


def fetch_nbp(code, start, end):
    path = "cenyzlota" if code == "gold" else f"exchangerates/rates/a/{code}"
    url = f"https://api.nbp.pl/api/{path}/{start}/{end}/?format=json"
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 HetmanMacroLab/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=12) as response:
        payload = json.load(response)
    if code == "gold":
        return [(row["data"], row["cena"]) for row in payload]
    return [(row["effectiveDate"], row["mid"]) for row in payload["rates"]]


def error_description(exc):
    if isinstance(exc, urllib.error.HTTPError):
        return f"HTTP {exc.code}: {exc.reason}"
    if timed_out(exc):
        return f"timeout: {exc}"
    return f"{type(exc).__name__}: {exc}"


def sector_indices(grouped):
    """Chain equally weighted daily constituent returns without filling missing prices."""
    dates = sorted({date for rows in grouped.values() for date, _ in rows})
    sectors = {}
    for (ticker, name, sector), rows in grouped.items():
        if sector:
            sectors.setdefault(sector, []).append(dict(rows))
    result = []
    for sector, members in sectors.items():
        points, value = [], 100.0
        for previous, date in zip(dates, dates[1:]):
            returns = [(prices[date] / prices[previous] - 1) for prices in members
                       if prices.get(previous) and prices.get(date) and prices[previous] > 0 and prices[date] > 0]
            if not returns:
                points, value = [], 100.0
                continue
            if not points:
                points.append((previous, value))
            value *= 1 + sum(returns) / len(returns)
            points.append((date, value))
        if points:
            item = make_series(f"SECTOR_{sector}", f"Sektor {sector} · równoważony",
                "Indeksy i sektory GPW", "daily", "indeks modelowy",
                "eod_prices / bieżący skład universe_140; równe wagi, bez dywidend; survivorship bias",
                False, points)
            item["sector"] = sector
            result.append(item)
    return result


def build_bundle(root=ROOT, lite=LITE, refresh_online=False):
    cache_path = root / "data" / "macro_lab_cache.json"
    cache = read_json(cache_path, {})
    for identifier in (*FRED, *NBP):
        if identifier in cache:
            cache[identifier] = [item for row in cache[identifier]
                                 if (item := observation(row.get("date"), row.get("value"))) is not None]
    statuses, series = {}, []
    fred_offline = None
    for identifier, (name, is_rate) in FRED.items():
        if refresh_online:
            if fred_offline:
                statuses[identifier] = f"pominięto po błędzie połączenia FRED: {fred_offline}"
            else:
                try:
                    rows = fetch_fred(identifier)
                    clean = make_series(identifier, name, "", "daily", "", "", is_rate, rows)["values"]
                    if not clean:
                        raise ValueError("Brak obserwacji w odpowiedzi")
                    cache[identifier] = clean
                    statuses[identifier] = "online"
                except (urllib.error.URLError, TimeoutError, OSError, ValueError, UnicodeError) as exc:
                    statuses[identifier] = f"cache / błąd: {error_description(exc)}"
                    if timed_out(exc):
                        fred_offline = error_description(exc)
                time.sleep(0.15)
        else:
            previous = cache.get("__status__", {}).get(identifier)
            statuses[identifier] = previous or ("cache" if identifier in cache else "brak danych")
        values = cache.get(identifier, [])
        if values:
            series.append(make_series(identifier, name, "Makro USA / Global",
                "monthly" if identifier in MONTHLY else "weekly" if identifier == "NFCI" else "daily",
                "%" if is_rate else "indeks / jednostka źródła",
                f"https://fred.stlouisfed.org/series/{identifier}", is_rate,
                ((r["date"], r["value"]) for r in values)))
    nbp_offline = None
    for identifier, (name, code) in NBP.items():
        if refresh_online:
            if nbp_offline:
                statuses[identifier] = f"pominięto po błędzie połączenia NBP: {nbp_offline}"
            else:
                rows = [(row["date"], row["value"]) for row in cache.get(identifier, [])]
                start = dt.date.today() - dt.timedelta(days=365 * 5)
                end = dt.date.today()
                try:
                    while start <= end:
                        stop = min(start + dt.timedelta(days=364), end)
                        try:
                            rows.extend(fetch_nbp(code, start.isoformat(), stop.isoformat()))
                        except urllib.error.HTTPError as exc:
                            if exc.code != 404:
                                raise
                        start = stop + dt.timedelta(days=1)
                        time.sleep(0.15)
                    statuses[identifier] = "online"
                except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError) as exc:
                    statuses[identifier] = f"częściowy cache / błąd: {error_description(exc)}"
                    if timed_out(exc):
                        nbp_offline = error_description(exc)
                cache[identifier] = make_series(identifier, name, "", "daily", "", "", False, rows)["values"]
        else:
            statuses[identifier] = cache.get("__status__", {}).get(identifier) or ("cache" if identifier in cache else "brak danych")
        if cache.get(identifier):
            series.append(make_series(identifier, name, "Waluty i surowce", "daily",
                "PLN/g" if code == "gold" else "PLN", "https://api.nbp.pl/", False,
                ((row["date"], row["value"]) for row in cache[identifier])))
    if refresh_online:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache["__status__"] = statuses.copy()
        cache_path.write_text(json.dumps(cache, ensure_ascii=False, allow_nan=False), encoding="utf-8")

    portfolio = read_json(root / "web" / "data" / "portfolio_bundle.json", {})
    for identifier, data in portfolio.get("benchmarks", {}).items():
        series.append(make_series(identifier, identifier, "Indeksy i sektory GPW", "daily",
                                  "pkt", "portfolio_bundle.json", False,
                                  zip(data.get("dates", []), data.get("close", data.get("closes", [])))))

    bonds = read_json(root / "web" / "data" / "bonds_bundle.json", {})
    for market in ("us", "eur"):
        for tenor, rows in bonds.get("history", {}).get(market, {}).items():
            series.append(make_series(f"CURVE_{market.upper()}_{tenor}", f"{market.upper()} {tenor}",
                "Stopy i spready", "daily", "%", "bonds_bundle.json", True,
                ((row["date"], row.get("val")) for row in rows)))
    rows = bonds.get("history", {}).get("pl", {}).get("10Y", [])
    series.append(make_series("CURVE_PL_10Y", "Polska 10Y (miesięczna)", "Stopy i spready",
        "monthly", "%", "bonds_bundle.json / PL 10Y; data oznacza miesiąc", True,
        ((row["date"], row.get("val")) for row in rows)))
    rows = bonds.get("snapshot", {}).get("nbp_rates", {}).get("history_ref", [])
    series.append(make_series("NBP_REF", "Stopa referencyjna NBP", "Stopy i spready", "event",
                              "%", "NBP / bonds_bundle.json", True,
                              ((row["date"], row.get("val")) for row in rows)))
    db = lite / "data" / "hetman_gpw.db"
    if db.exists():
        with sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True) as con:
            grouped = {}
            for ticker, name, sector, date, close in con.execute(
                "SELECT u.ticker,u.name,u.sector_16,p.trade_date,p.close FROM eod_prices p "
                "JOIN universe_140 u ON u.ticker=p.ticker WHERE u.index_group != 'ETF' "
                "ORDER BY u.ticker,p.trade_date"
            ):
                grouped.setdefault((ticker, name, sector), []).append((date, close))
            for (ticker, name, sector), rows in grouped.items():
                item = make_series("GPW_" + ticker, f"{ticker} · {name}", "Spółki GPW",
                    "daily", "PLN", "hetman_gpw.db / eod_prices", False, rows)
                item["sector"] = sector
                series.append(item)
            series.extend(sector_indices(grouped))
            macro = {}
            for date, identifier, value, source in con.execute(
                "SELECT obs_date,series_id,value,source FROM macro_series ORDER BY obs_date"
            ):
                macro.setdefault((identifier, source), []).append((date, value))
            for (identifier, source), rows in macro.items():
                is_rate = identifier in {"CPI_YOY", "GDP_YOY", "NBP_RATE", "UNEMP_RATE"}
                frequency = "daily" if source == "api_nbp_pl" else "monthly" if source == "local_macro_csv" else "irregular"
                series.append(make_series(f"LOCAL_{identifier}_{source}", f"{identifier} · {source}", "Makro PL",
                    frequency, "%" if is_rate else "jednostka źródła",
                    f"hetman_gpw.db / {source}", is_rate, rows))
    else:
        statuses["hetman_gpw.db"] = "brak lokalnej bazy"
    return {"generated_at_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "series": [item for item in series if item["values"]], "source_status": statuses}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh-online", action="store_true")
    args = parser.parse_args()
    bundle = build_bundle(refresh_online=args.refresh_online)
    target = ROOT / "web" / "data" / "macro_lab_bundle.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(bundle, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    print(f"{target}: {len(bundle['series'])} serii; statusy źródeł zapisano w pliku.")


if __name__ == "__main__":
    main()
