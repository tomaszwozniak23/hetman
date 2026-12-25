"""Build ETF market-data bundles from the local read-only GPW database."""

from __future__ import annotations

import argparse
from contextlib import closing
import json
import math
import os
import sqlite3
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from modules.stocks.export_stocks_bundle import _readonly_uri


PROJECT_ROOT = Path(__file__).resolve().parents[2]
try:
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
except ModuleNotFoundError:
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
DEFAULT_SOURCE = get_hetman_lite_dir()
EOD_FIELDS = ("trade_date", "open", "high", "low", "close", "volume", "turnover_pln")
METADATA_FIELDS = (
    "issuer",
    "market_venue",
    "exposure_region",
    "asset_class",
    "currency",
    "pln_hedged",
    "distribution",
    "replication",
    "tracked_index",
    "ter_pct",
    "ter_source_url",
    "mgmt_fee_pct",
    "metadata_as_of",
    "ike_ikze_eligible",
    "short_description",
    "factsheet_url",
)


def sanitize_json(value: Any) -> Any:
    if isinstance(value, (float, np.floating)):
        return float(value) if math.isfinite(float(value)) else None
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, dict):
        return {str(key): sanitize_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitize_json(item) for item in value]
    return value


def _read_json(path: Path) -> Any:
    if not path.is_file():
        return None
    with path.open(encoding="utf-8") as source:
        return json.load(source)


def _write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = sanitize_json(value)
    with path.open("w", encoding="utf-8", newline="\n") as destination:
        json.dump(clean, destination, ensure_ascii=False, indent=2, allow_nan=False)
        destination.write("\n")


def _source_connection(path: Path) -> sqlite3.Connection:
    if not path.is_file():
        raise FileNotFoundError(f"Nie znaleziono źródłowej bazy HetmanLite: {path}")
    connection = sqlite3.connect(_readonly_uri(path), uri=True)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only = ON")
    return connection


def _table_columns(connection: sqlite3.Connection, table: str) -> set[str]:
    try:
        return {str(row["name"]) for row in connection.execute(f'PRAGMA table_info("{table}")')}
    except sqlite3.Error:
        return set()


def _metadata_records(path: Path) -> dict[str, dict[str, Any]]:
    raw = _read_json(path)
    if raw is None:
        return {}
    if isinstance(raw, dict):
        records = raw.get("etfs", raw)
        if isinstance(records, dict):
            return {
                str(ticker).upper(): {"ticker": str(ticker).upper(), **value}
                for ticker, value in records.items()
                if isinstance(value, dict)
            }
    if isinstance(raw, list):
        return {
            str(item["ticker"]).upper(): item
            for item in raw
            if isinstance(item, dict) and item.get("ticker")
        }
    raise ValueError(f"Nieprawidłowy format metadanych ETF: {path}")


def _aliases(value: Any) -> list[str]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError:
            value = []
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(str(item).strip().upper() for item in value if str(item).strip()))


def _normalise_history(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_date: dict[str, dict[str, Any]] = {}
    for raw in rows:
        trade_date = str(raw.get("trade_date") or "")[:10]
        if not trade_date:
            continue
        record: dict[str, Any] = {"trade_date": trade_date}
        for field in EOD_FIELDS[1:]:
            value = raw.get(field)
            try:
                number = float(value) if value is not None else None
            except (TypeError, ValueError):
                number = None
            record[field] = number if number is not None and math.isfinite(number) else None
        if record["close"] is not None and record["close"] > 0:
            by_date[trade_date] = record
    return [by_date[key] for key in sorted(by_date)]


def _read_histories(connection: sqlite3.Connection, symbols: list[str]) -> dict[str, list[dict[str, Any]]]:
    columns = _table_columns(connection, "eod_prices")
    if not {"ticker", "trade_date", "close"}.issubset(columns) or not symbols:
        return {}
    fields = [field for field in EOD_FIELDS if field in columns]
    placeholders = ", ".join("?" for _ in symbols)
    rows = connection.execute(
        f"SELECT ticker, {', '.join(fields)} FROM eod_prices "
        f"WHERE UPPER(ticker) IN ({placeholders}) ORDER BY trade_date",
        [symbol.upper() for symbol in symbols],
    )
    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        record = dict(row)
        ticker = str(record.pop("ticker")).upper()
        grouped.setdefault(ticker, []).append(record)
    return {ticker: _normalise_history(history) for ticker, history in grouped.items()}


def _cache_histories(path: Path) -> dict[str, dict[str, Any]]:
    raw = _read_json(path)
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError(f"Nieprawidłowy format cache cen ETF: {path}")
    return raw


def _sync_yfinance_cache(
    instruments: list[dict[str, Any]],
    histories: dict[str, list[dict[str, Any]]],
    cache: dict[str, dict[str, Any]],
    cache_path: Path,
) -> None:
    missing = [
        item for item in instruments
        if not histories.get(item["ticker"])
        and not any(
            isinstance(cache.get(symbol), dict) and cache[symbol].get("history")
            for symbol in item["_symbols"]
        )
    ]
    if not missing:
        return
    try:
        import yfinance as yf
    except ImportError:
        print("[UWAGA] Brak yfinance; pomijam opcjonalną synchronizację serii ETF.", file=sys.stderr)
        return

    changed = False
    for item in missing:
        symbol = item.get("yf_ticker") or next(
            (alias for alias in item["_symbols"] if "." in alias), None
        )
        if not symbol:
            continue
        try:
            frame = yf.Ticker(symbol).history(period="max", auto_adjust=False)
            if frame.empty or "Close" not in frame.columns:
                print(f"[UWAGA] yfinance nie zwrócił historii {symbol}.", file=sys.stderr)
                continue
            history = []
            for stamp, row in frame.iterrows():
                history.append({
                    "trade_date": pd.Timestamp(stamp).strftime("%Y-%m-%d"),
                    "open": row.get("Open"),
                    "high": row.get("High"),
                    "low": row.get("Low"),
                    "close": row.get("Close"),
                    "volume": row.get("Volume"),
                    "turnover_pln": None,
                })
            normalized = _normalise_history(history)
            if not normalized:
                print(f"[UWAGA] yfinance zwrócił pustą serię {symbol}.", file=sys.stderr)
                continue
            cache[item["ticker"]] = {
                "yf_ticker": symbol,
                "source": "yfinance",
                "history": normalized,
            }
            changed = True
            print(f"[OK] {item['ticker']}: {len(normalized)} sesji z yfinance.")
        except Exception as error:  # Network/provider errors must not block local exports.
            print(f"[UWAGA] Nie udało się pobrać {symbol}: {error}", file=sys.stderr)
    if changed:
        _write_json(cache_path, cache)


def _row_returns(closes: pd.Series, observations: int) -> float | None:
    if len(closes) <= observations:
        return None
    base = closes.iloc[-1 - observations]
    end = closes.iloc[-1]
    if not np.isfinite(base) or base <= 0 or not np.isfinite(end):
        return None
    return float((end / base - 1) * 100)


def _calendar_returns(frame: pd.DataFrame) -> list[dict[str, Any]]:
    if frame.empty:
        return []
    result: list[dict[str, Any]] = []
    dates = frame["date"]
    for year in sorted(dates.dt.year.unique()):
        subset = frame.loc[dates.dt.year == year]
        if subset.empty:
            continue
        prior = frame.loc[dates < pd.Timestamp(year=int(year), month=1, day=1)]
        partial = prior.empty
        base = float(prior.iloc[-1]["close"]) if not partial else float(subset.iloc[0]["close"])
        end = float(subset.iloc[-1]["close"])
        result.append({
            "year": int(year),
            "return_pct": (end / base - 1) * 100 if base > 0 else None,
            "partial": partial,
        })
    return result


def _technical_analysis(history: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if not history:
        return [], {}
    frame = pd.DataFrame(history)
    frame["date"] = pd.to_datetime(frame["trade_date"], errors="coerce")
    for field in ("open", "high", "low", "close"):
        frame[field] = pd.to_numeric(frame[field], errors="coerce")
    close = frame["close"]
    values = pd.DataFrame(index=frame.index)
    for period in (20, 50, 200):
        values[f"ema_{period}"] = close.ewm(span=period, adjust=False, min_periods=period).mean()
    for period in (50, 200):
        values[f"sma_{period}"] = close.rolling(period, min_periods=period).mean()
    bb_mid = close.rolling(20, min_periods=20).mean()
    bb_std = close.rolling(20, min_periods=20).std(ddof=0)
    values["bb_mid"] = bb_mid
    values["bb_upper"] = bb_mid + 2 * bb_std
    values["bb_lower"] = bb_mid - 2 * bb_std

    changes = close.diff()
    gains = changes.clip(lower=0).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    losses = (-changes.clip(upper=0)).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    relative_strength = gains / losses.replace(0, np.nan)
    values["rsi_14"] = 100 - 100 / (1 + relative_strength)
    values.loc[(losses == 0) & (gains > 0), "rsi_14"] = 100.0
    values.loc[(losses == 0) & (gains == 0), "rsi_14"] = 50.0

    previous_close = close.shift(1)
    true_range = pd.concat([
        frame["high"] - frame["low"],
        (frame["high"] - previous_close).abs(),
        (frame["low"] - previous_close).abs(),
    ], axis=1).max(axis=1, skipna=False)
    values["atr_14"] = true_range.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    macd = close.ewm(span=12, adjust=False, min_periods=12).mean() - close.ewm(
        span=26, adjust=False, min_periods=26
    ).mean()
    values["macd"] = macd
    values["macd_signal"] = macd.ewm(span=9, adjust=False, min_periods=9).mean()
    values["macd_hist"] = values["macd"] - values["macd_signal"]

    drawdown = close / close.cummax() - 1
    series: list[dict[str, Any]] = []
    for index, row in frame.iterrows():
        item = {
            "trade_date": row["trade_date"],
            "drawdown_pct": float(drawdown.loc[index] * 100) if pd.notna(drawdown.loc[index]) else None,
        }
        for field in values.columns:
            number = values.loc[index, field]
            item[field] = float(number) if pd.notna(number) and np.isfinite(number) else None
        series.append(item)

    setup: dict[str, Any] = {}
    window = frame.tail(min(250, len(frame)))
    if len(window) >= 120 and window["high"].notna().any() and window["low"].notna().any():
        high_idx = window["high"].idxmax()
        low_idx = window["low"].idxmin()
        swing_high = float(frame.loc[high_idx, "high"])
        swing_low = float(frame.loc[low_idx, "low"])
        last_close = float(close.iloc[-1]) if pd.notna(close.iloc[-1]) else None
        rising = low_idx < high_idx
        swing_range = swing_high - swing_low
        fib = {
            f"{ratio:.3f}": (
                swing_high - swing_range * ratio if rising else swing_low + swing_range * ratio
            )
            for ratio in (0.236, 0.382, 0.5, 0.618, 0.786)
        }
        last_atr = values["atr_14"].iloc[-1]
        supports = [value for value in fib.values() if last_close is not None and value < last_close]
        resistances = [value for value in fib.values() if last_close is not None and value > last_close]
        extensions = (
            [swing_low + swing_range * ratio for ratio in (1.272, 1.618)]
            if rising else [swing_low - swing_range * (ratio - 1) for ratio in (1.272, 1.618)]
        )
        if last_close is not None:
            resistances.extend(level for level in extensions if level > last_close)
        support = max(supports) if supports else None
        resistance = min(resistances) if resistances else None
        stop = None
        if last_close is not None and pd.notna(last_atr):
            atr_stop = last_close - 1.5 * float(last_atr)
            stop = min(atr_stop, support - 0.1 * float(last_atr)) if support is not None else atr_stop
        reward = (
            (resistance - last_close) / (last_close - stop)
            if resistance is not None and stop is not None and last_close is not None and last_close > stop
            else None
        )
        setup = {
            "swing_low": swing_low,
            "swing_high": swing_high,
            "swing_start": str(frame.loc[low_idx if rising else high_idx, "trade_date"]),
            "swing_end": str(frame.loc[high_idx if rising else low_idx, "trade_date"]),
            "fib_levels": fib,
            "fib_extensions": {f"{ratio:.3f}": level for ratio, level in zip((1.272, 1.618), extensions)},
            "nearest_support": support,
            "nearest_resistance": resistance,
            "stop_loss": stop,
            "take_profit": resistance,
            "risk_reward": reward,
        }
    return series, setup


def _benchmark_returns(path: Path | None) -> tuple[dict[str, float], float | None]:
    bundle = _read_json(path) if path is not None else None
    if not isinstance(bundle, dict):
        return {}, None
    rf = bundle.get("rf_annual_pct")
    rf_value = float(rf) if isinstance(rf, (int, float)) and math.isfinite(rf) else None
    benchmark = (bundle.get("benchmarks") or {}).get("WIG20") or {}
    dates = benchmark.get("dates") or []
    closes = benchmark.get("closes") or []
    if dates and len(dates) == len(closes):
        series = pd.Series(pd.to_numeric(closes, errors="coerce"), index=pd.to_datetime(dates, errors="coerce"))
        returns = series.pct_change().replace([np.inf, -np.inf], np.nan).dropna()
        return {stamp.strftime("%Y-%m-%d"): float(value) for stamp, value in returns.items()}, rf_value
    raw_returns = benchmark.get("returns") or []
    if dates and len(dates) == len(raw_returns):
        return {
            str(stamp)[:10]: float(value)
            for stamp, value in zip(dates, raw_returns)
            if isinstance(value, (int, float)) and math.isfinite(value)
        }, rf_value
    return {}, rf_value


def _risk_metrics(
    history: list[dict[str, Any]],
    technical_series: list[dict[str, Any]],
    benchmark_by_date: dict[str, float],
    rf_annual_pct: float | None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if not history:
        names = (
            "perf_1d_pct", "perf_1m_pct", "perf_3m_pct", "perf_6m_pct", "perf_1y_pct",
            "perf_ytd_pct", "cagr_3y_pct", "avg_turnover_20d", "avg_vol_30d",
            "vol_annual_pct", "max_drawdown_pct", "sharpe_ratio", "sortino_ratio",
            "calmar_ratio", "var_95_daily_pct", "best_month_pct", "worst_month_pct",
            "correlation_wig20", "beta_wig20", "rsi_14", "atr_14", "atr_pct",
            "dist_ema200_pct", "ema_20", "ema_50", "ema_200", "sma_50", "sma_200",
            "bb_upper", "bb_mid", "bb_lower", "macd", "macd_signal", "macd_hist",
        )
        return {name: None for name in names}, []

    frame = pd.DataFrame(history)
    frame["date"] = pd.to_datetime(frame["trade_date"], errors="coerce")
    frame["close"] = pd.to_numeric(frame["close"], errors="coerce")
    frame = frame.dropna(subset=["date", "close"]).sort_values("date").reset_index(drop=True)
    closes = frame["close"]
    last_price = float(closes.iloc[-1])
    returns = closes.pct_change().replace([np.inf, -np.inf], np.nan).dropna()
    latest = technical_series[-1] if technical_series else {}
    start_3y = frame.loc[frame["date"] >= frame["date"].iloc[-1] - pd.DateOffset(years=3)]
    cagr = None
    if len(start_3y) >= 2:
        start = start_3y.iloc[0]
        days = (frame["date"].iloc[-1] - start["date"]).days
        if days >= 365 and start["close"] > 0:
            cagr = (last_price / float(start["close"])) ** (365.25 / days) - 1

    first_of_year = pd.Timestamp(year=int(frame["date"].iloc[-1].year), month=1, day=1)
    ytd_base = frame.loc[frame["date"] < first_of_year]
    if ytd_base.empty:
        ytd_base = frame.loc[frame["date"] >= first_of_year]
        ytd_return = (last_price / float(ytd_base.iloc[0]["close"]) - 1) * 100 if not ytd_base.empty else None
    else:
        ytd_return = (last_price / float(ytd_base.iloc[-1]["close"]) - 1) * 100

    daily_vol = float(returns.std(ddof=1)) if len(returns) > 1 else None
    vol_annual = daily_vol * math.sqrt(252) * 100 if daily_vol is not None and math.isfinite(daily_vol) else None
    drawdowns = closes / closes.cummax() - 1
    max_drawdown = float(drawdowns.min() * 100) if not drawdowns.empty else None
    rf_daily = rf_annual_pct / 100 / 252 if rf_annual_pct is not None else None
    sharpe = sortino = None
    if rf_daily is not None and len(returns) > 1:
        excess = returns - rf_daily
        std = float(returns.std(ddof=1))
        downside = float(np.sqrt(np.mean(np.minimum(excess.to_numpy(), 0) ** 2)))
        sharpe = float(excess.mean() / std * math.sqrt(252)) if std > 0 else None
        sortino = float(excess.mean() / downside * math.sqrt(252)) if downside > 0 else None
    calmar = (
        float(cagr / abs(max_drawdown / 100))
        if cagr is not None and max_drawdown is not None and max_drawdown < 0
        else None
    )
    monthly_last = frame.assign(month=frame["date"].dt.to_period("M")).groupby("month")["close"].last()
    monthly_returns = monthly_last.pct_change().dropna()
    best_month = float(monthly_returns.max() * 100) if not monthly_returns.empty else None
    worst_month = float(monthly_returns.min() * 100) if not monthly_returns.empty else None
    aligned_benchmark = pd.Series(
        [benchmark_by_date.get(date_value) for date_value in frame["date"].dt.strftime("%Y-%m-%d")],
        index=frame["date"],
        dtype="float64",
    )
    asset_returns = pd.Series(closes.to_numpy(), index=frame["date"]).pct_change()
    paired = pd.concat([asset_returns, aligned_benchmark], axis=1).dropna()
    corr = beta = None
    if len(paired) > 1:
        asset_series = paired.iloc[:, 0]
        market_series = paired.iloc[:, 1]
        market_variance = float(market_series.var(ddof=1))
        if market_variance > 0:
            beta = float(asset_series.cov(market_series) / market_variance)
            corr = float(asset_series.corr(market_series))

    last_date = frame["date"].iloc[-1]
    vol_30 = [
        float(value) for value in frame.tail(30)["volume"]
        if pd.notna(value) and np.isfinite(value)
    ] if "volume" in frame.columns else []
    turnover_20 = [
        float(value) for value in frame.tail(20)["turnover_pln"]
        if pd.notna(value) and np.isfinite(value)
    ] if "turnover_pln" in frame.columns else []
    latest_values = {
        key: latest.get(key) for key in (
            "rsi_14", "atr_14", "ema_20", "ema_50", "ema_200", "sma_50", "sma_200",
            "bb_upper", "bb_mid", "bb_lower", "macd", "macd_signal", "macd_hist",
        )
    }
    latest_values["atr_pct"] = (
        latest.get("atr_14") / last_price * 100
        if latest.get("atr_14") is not None and last_price > 0 else None
    )
    latest_values["dist_ema200_pct"] = (
        (last_price / latest["ema_200"] - 1) * 100
        if latest.get("ema_200") is not None and latest["ema_200"] > 0 else None
    )
    metrics = {
        **latest_values,
        "perf_1d_pct": _row_returns(closes, 1),
        "perf_1m_pct": _row_returns(closes, 21),
        "perf_3m_pct": _row_returns(closes, 63),
        "perf_6m_pct": _row_returns(closes, 126),
        "perf_1y_pct": _row_returns(closes, 252),
        "perf_ytd_pct": ytd_return,
        "cagr_3y_pct": cagr * 100 if cagr is not None else None,
        "avg_turnover_20d": float(np.mean(turnover_20)) if turnover_20 else None,
        "avg_vol_30d": float(np.mean(vol_30)) if vol_30 else None,
        "vol_annual_pct": vol_annual,
        "max_drawdown_pct": max_drawdown,
        "sharpe_ratio": sharpe,
        "sortino_ratio": sortino,
        "calmar_ratio": calmar,
        "var_95_daily_pct": max(0.0, -float(returns.quantile(0.05)) * 100) if len(returns) else None,
        "best_month_pct": best_month,
        "worst_month_pct": worst_month,
        "correlation_wig20": corr,
        "beta_wig20": beta,
    }
    drawdown_series = [
        {"trade_date": str(row["trade_date"]), "drawdown_pct": float(dd * 100)}
        for row, dd in zip(history, drawdowns.tolist())
    ]
    return metrics, drawdown_series


def build_etf_bundle(
    *,
    database_path: str | Path,
    output_path: str | Path,
    details_dir: str | Path,
    metadata_path: str | Path | None = None,
    cache_path: str | Path | None = None,
    portfolio_bundle_path: str | Path | None = None,
    rf_annual_pct: float | None = None,
    sync_yfinance: bool = False,
) -> dict[str, Any]:
    """Export ETFs explicitly identified as GPW listings without changing the source database."""
    database = Path(database_path).resolve()
    metadata_file = Path(metadata_path) if metadata_path is not None else PROJECT_ROOT / "data" / "etf_metadata.json"
    fallback_path = Path(cache_path) if cache_path is not None else PROJECT_ROOT / "data" / "etf_yfinance_cache.json"
    portfolio_file = (
        Path(portfolio_bundle_path) if portfolio_bundle_path is not None
        else PROJECT_ROOT / "web" / "data" / "portfolio_bundle.json"
    )
    metadata = _metadata_records(metadata_file)
    if not metadata:
        raise ValueError(f"Brak metadanych potwierdzających rynek notowania ETF: {metadata_file}")
    with closing(_source_connection(database)) as connection:
        universe_columns = _table_columns(connection, "universe_140")
        if not {"ticker", "index_group"}.issubset(universe_columns):
            raise sqlite3.OperationalError("Tabela universe_140 nie zawiera ticker/index_group.")
        fields = [
            field for field in (
                "ticker", "yf_ticker", "yf_aliases", "name", "index_group", "bucket_4",
                "sector_16", "currency", "active",
            )
            if field in universe_columns
        ]
        where = "index_group='ETF'"
        if "active" in universe_columns:
            where += " AND active=1"
        database_records = [
            dict(row) for row in connection.execute(
                f"SELECT {', '.join(fields)} FROM universe_140 WHERE {where} ORDER BY ticker"
            )
        ]
        by_ticker = {str(item["ticker"]).upper(): item for item in database_records}
        instruments: list[dict[str, Any]] = []
        seen: set[str] = set()
        for ticker, record in by_ticker.items():
            if metadata.get(ticker, {}).get("market_venue") != "GPW":
                continue
            item = {**record, **metadata.get(ticker, {}), "ticker": ticker}
            item["name"] = metadata[ticker].get("name") or record.get("name") or ticker
            item["_symbols"] = list(dict.fromkeys(
                [ticker, *([str(record.get("yf_ticker")).upper()] if record.get("yf_ticker") else []),
                 *_aliases(record.get("yf_aliases"))]
            ))
            instruments.append(item)
            seen.add(ticker)
        for ticker, record in metadata.items():
            if ticker in seen or record.get("market_venue") != "GPW":
                continue
            item = {**record, "ticker": ticker, "name": record.get("name") or ticker}
            symbols = record.get("yf_aliases") or []
            if isinstance(symbols, str):
                symbols = _aliases(symbols)
            item["_symbols"] = list(dict.fromkeys(
                [ticker, *([str(record.get("yf_ticker")).upper()] if record.get("yf_ticker") else []),
                 *[str(symbol).upper() for symbol in symbols]]
            ))
            instruments.append(item)

        all_symbols = list(dict.fromkeys(symbol for item in instruments for symbol in item["_symbols"]))
        database_histories = _read_histories(connection, all_symbols)

    cache = _cache_histories(fallback_path)
    if not isinstance(cache, dict):
        cache = {}
    if database_histories is None:
        database_histories = {}

    benchmark_returns, bundle_rf = _benchmark_returns(portfolio_file)
    if rf_annual_pct is not None:
        risk_free = float(rf_annual_pct)
    elif bundle_rf is not None:
        risk_free = bundle_rf
    else:
        bonds = _read_json(PROJECT_ROOT / "web" / "data" / "bonds_bundle.json")
        reference = (((bonds or {}).get("snapshot") or {}).get("nbp_rates") or {}).get("rates_pct", {}).get("reference")
        risk_free = float(reference) if isinstance(reference, (int, float)) and math.isfinite(reference) else None

    histories_by_ticker: dict[str, list[dict[str, Any]]] = {}
    for item in instruments:
        db_history = next(
            (database_histories[symbol] for symbol in item["_symbols"] if database_histories.get(symbol)),
            [],
        )
        cache_record = next(
            (cache.get(symbol) for symbol in item["_symbols"] if isinstance(cache.get(symbol), dict)),
            None,
        )
        cached_history = _normalise_history(cache_record.get("history", [])) if cache_record else []
        histories_by_ticker[item["ticker"]] = db_history or cached_history

    output = Path(output_path)
    detail_root = Path(details_dir)
    cache_file = fallback_path
    if sync_yfinance and any(not histories_by_ticker.get(item["ticker"]) for item in instruments):
        _sync_yfinance_cache(instruments, histories_by_ticker, cache, cache_file)
        for item in instruments:
            if histories_by_ticker.get(item["ticker"]):
                continue
            cached = cache.get(item["ticker"])
            if isinstance(cached, dict):
                histories_by_ticker[item["ticker"]] = _normalise_history(cached.get("history", []))

    exported: list[dict[str, Any]] = []
    for item in instruments:
        ticker = item["ticker"]
        history = histories_by_ticker.get(ticker, [])
        technical_series, setup = _technical_analysis(history)
        risk, drawdown = _risk_metrics(history, technical_series, benchmark_returns, risk_free)
        dates = pd.to_datetime([row["trade_date"] for row in history], errors="coerce")
        annual_returns = _calendar_returns(
            pd.DataFrame({"date": dates, "close": [row["close"] for row in history]})
        ) if history else []
        details = {
            "ticker": ticker,
            "name": item.get("name"),
            "metadata": {field: item.get(field) for field in METADATA_FIELDS},
            "history": history,
            "technical": {"series": technical_series, "setup": setup},
            "drawdown": drawdown,
            "annual_returns": annual_returns,
            "history_source": (
                "eod_prices"
                if any(symbol in database_histories and database_histories[symbol] is history for symbol in item["_symbols"])
                else "yfinance_cache" if history else None
            ),
        }
        detail_file = f"etfs/{ticker}.json"
        _write_json(detail_root / f"{ticker}.json", details)
        record = {
            "ticker": ticker,
            "name": item.get("name"),
            **{field: item.get(field) for field in METADATA_FIELDS},
            "index_group": item.get("index_group", "ETF"),
            "bucket_4": item.get("bucket_4"),
            "yf_ticker": item.get("yf_ticker"),
            "price": history[-1].get("close") if history else None,
            "as_of_date": history[-1].get("trade_date") if history else None,
            "history_count": len(history),
            "history_file": detail_file,
            **risk,
            "max_drawdown_pct": risk["max_drawdown_pct"],
            "annual_returns": annual_returns,
            "history_source": details["history_source"],
            "technical_setup": setup,
        }
        exported.append(record)

    bundle = {
        "bundle_generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": "HetmanLite SQLite eod_prices (read-only), with optional local yfinance cache",
        "rf_annual_pct": risk_free,
        "etfs": exported,
    }
    _write_json(output, bundle)
    return bundle


def export_etf_bundle(
    *,
    hetman_lite_dir: str | Path | None = None,
    project_dir: str | Path | None = None,
    sync_yfinance: bool = False,
) -> Path:
    source_root = Path(hetman_lite_dir or os.environ.get("HETMAN_LITE_DIR") or DEFAULT_SOURCE)
    project_root = Path(project_dir) if project_dir is not None else PROJECT_ROOT
    destination = project_root / "web" / "data" / "etf_bundle.json"
    build_etf_bundle(
        database_path=source_root / "data" / "hetman_gpw.db",
        output_path=destination,
        details_dir=project_root / "web" / "data" / "etfs",
        metadata_path=project_root / "data" / "etf_metadata.json",
        cache_path=project_root / "data" / "etf_yfinance_cache.json",
        portfolio_bundle_path=project_root / "web" / "data" / "portfolio_bundle.json",
        sync_yfinance=sync_yfinance,
    )
    return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="Eksportuje ETF-y z lokalnej bazy do pakietu webowego.")
    parser.add_argument("--sync-yfinance", action="store_true", help="Pobierz brakujące serie do lokalnego cache.")
    args = parser.parse_args()
    source_root = Path(os.environ.get("HETMAN_LITE_DIR") or DEFAULT_SOURCE)
    project_root = PROJECT_ROOT
    bundle = build_etf_bundle(
        database_path=source_root / "data" / "hetman_gpw.db",
        output_path=project_root / "web" / "data" / "etf_bundle.json",
        details_dir=project_root / "web" / "data" / "etfs",
        metadata_path=project_root / "data" / "etf_metadata.json",
        cache_path=project_root / "data" / "etf_yfinance_cache.json",
        portfolio_bundle_path=project_root / "web" / "data" / "portfolio_bundle.json",
        sync_yfinance=args.sync_yfinance,
    )
    with_history = sum(1 for item in bundle["etfs"] if item.get("history_count"))
    print(f"[OK] Wyeksportowano {len(bundle['etfs'])} ETF-ów; historia: {with_history}.")


if __name__ == "__main__":
    main()
