"""Eksportuje dane GPW z lokalnego HetmanLite do lekkiego pakietu webowego."""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import sqlite3
import sys
import time
from contextlib import contextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from modules.stocks.company_profiles import load_company_profiles


VALUATION_FIELDS = (
    "as_of_date",
    "price",
    "fv_std_12m",
    "fv_std_tr_12m",
    "upside_std_pct",
    "fv_pro_12m",
    "fv_pro_tr_12m",
    "upside_pro_pct",
    "rev_dcf_implied_g_pct",
    "rev_dcf_pro_g_pct",
    "rev_dcf_spread_pp",
    "fv_3y_bear",
    "fv_3y_base",
    "fv_3y_bull",
    "fv_3y_weighted",
    "div_3y_cum",
    "cagr_3y_pct",
    "rr_3y",
    "mos_low",
    "mos_high",
    "tech_gate_status",
    "rating",
    "payload_json",
)

FUNDAMENTAL_FIELDS = (
    "ticker",
    "period_type",
    "period_label",
    "filing_date",
    "revenue",
    "ebit",
    "ebitda",
    "net_income",
    "cfo",
    "capex",
    "fcf",
    "equity",
    "total_debt",
    "cash",
    "eps",
    "bvps",
    "dps",
    "roe_pct",
    "nim_pct",
    "cor_pct",
    "npl_pct",
    "shares_mln",
)

EOD_FIELDS = (
    "trade_date",
    "open",
    "high",
    "low",
    "close",
    "volume",
    "turnover_pln",
)

TICKER_ALIAS_GROUPS = {
    "CCC": ("MDV",),
    "MDV": ("CCC",),
    "SPL": ("EBP",),
    "EBP": ("SPL",),
    "ELB": ("ELT",),
    "ELT": ("ELB",),
}
CURRENT_TICKERS = {
    "CCC": "MDV",
    "MDV": "MDV",
    "SPL": "EBP",
    "EBP": "EBP",
    "ELB": "ELT",
    "ELT": "ELT",
}
CURRENT_COMPANY_NAMES = {
    "CCC": "Modivo S.A.",
    "MDV": "Modivo S.A.",
    "SPL": "Erste Bank Polska S.A.",
    "EBP": "Erste Bank Polska S.A.",
    "ELB": "Elektrotim S.A.",
    "ELT": "Elektrotim S.A.",
}
TICKER_CHANGE_DATES = {"CCC": "2026-02-19", "MDV": "2026-02-19", "SPL": "2026-10-28", "EBP": "2026-10-28"}
DELISTED_LISTINGS = {
    "SHP": {
        "listing_status": "delisted_2026_09_15",
        "listing_status_label": "Wycofana z GPW · fuzja z CBF",
        "listing_status_source": "user_supplied",
    },
}


def sanitize_json(value: Any) -> Any:
    """Zamienia niepoprawne liczby zmiennoprzecinkowe na JSON-owe null."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {key: sanitize_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitize_json(item) for item in value]
    return value


def _read_json(path: Path) -> Any:
    if not path.is_file():
        return None
    with path.open(encoding="utf-8") as source:
        return json.load(source)


def _read_fallback_cache(path: Path) -> dict[str, dict[str, Any]]:
    cache = _read_json(path)
    if cache is None:
        return {}
    if not isinstance(cache, dict):
        raise ValueError(f"Nieprawidłowy format cache cen: {path}")
    return cache


def _company_symbols(company: dict[str, Any]) -> list[str]:
    symbols = [str(company.get("ticker") or ""), str(company.get("yf_ticker") or "")]
    aliases = company.get("yf_aliases")
    if isinstance(aliases, str):
        try:
            aliases = json.loads(aliases)
        except json.JSONDecodeError:
            aliases = []
    if isinstance(aliases, list):
        symbols.extend(str(alias) for alias in aliases if alias)
    for symbol in tuple(symbols):
        base = symbol.upper().removesuffix(".WA")
        aliases_for_ticker = TICKER_ALIAS_GROUPS.get(base, ())
        symbols.extend(aliases_for_ticker)
        symbols.extend(f"{alias}.WA" for alias in aliases_for_ticker)
    return list(dict.fromkeys(symbol for symbol in symbols if symbol))


def _company_yfinance_symbols(company: dict[str, Any]) -> list[str]:
    ticker = str(company.get("ticker") or "").upper()
    preferred = CURRENT_TICKERS.get(ticker)
    symbols = [f"{preferred}.WA"] if preferred else []
    symbols.extend(symbol for symbol in _company_symbols(company) if symbol.upper().endswith(".WA"))
    return list(dict.fromkeys(symbols))


def _listing_metadata(ticker: str) -> dict[str, Any]:
    status = DELISTED_LISTINGS.get(ticker)
    aliases = TICKER_ALIAS_GROUPS.get(ticker, ())
    return {
        "active_listing": status is None,
        "listing_status": status["listing_status"] if status else "listed",
        "listing_status_label": status["listing_status_label"] if status else None,
        "listing_status_source": status["listing_status_source"] if status else None,
        "current_ticker": CURRENT_TICKERS.get(ticker, ticker),
        "current_name": CURRENT_COMPANY_NAMES.get(ticker),
        "current_name_source": "user_supplied" if ticker in CURRENT_COMPANY_NAMES else None,
        "ticker_aliases": list(aliases),
        "ticker_change_date": TICKER_CHANGE_DATES.get(ticker),
        "ticker_change_source": "user_supplied" if ticker in TICKER_CHANGE_DATES else None,
    }


def _merge_histories(*histories: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_date: dict[str, dict[str, Any]] = {}
    for history in histories:
        for row in history:
            trade_date = row.get("trade_date")
            if trade_date:
                by_date[str(trade_date)] = row
    return [by_date[trade_date] for trade_date in sorted(by_date)]


def _cache_history(record: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not isinstance(record, dict) or not isinstance(record.get("history"), list):
        return []
    return [
        {field: item.get(field) for field in EOD_FIELDS}
        for item in record["history"]
        if isinstance(item, dict) and item.get("trade_date")
    ]


def _parse_pl_number(value: str | None) -> float | None:
    if value is None:
        return None
    normalized = value.strip().replace("\u00a0", "").replace(" ", "")
    if not normalized:
        return None
    if "," in normalized:
        normalized = normalized.replace(".", "").replace(",", ".")
    try:
        number = float(normalized)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def parse_knf_short_interest(path: str | Path) -> list[dict[str, Any]]:
    """Czyta rejestr KNF, pomijając dyrektywę separatora i puste wiersze."""
    csv_path = Path(path)
    if not csv_path.is_file():
        return []

    with csv_path.open(encoding="utf-8-sig", newline="") as source:
        lines = [
            line
            for line in source
            if line.strip() and not line.lstrip("\ufeff").strip().lower().startswith("sep=")
        ]

    if not lines:
        return []

    records: list[dict[str, Any]] = []
    for row in csv.DictReader(lines, delimiter=";"):
        records.append(
            {
                "holder": (row.get("posiadacz") or "").strip(),
                "issuer": (row.get("emitent") or "").strip(),
                "isin": (row.get("isin") or "").strip(),
                "position_pct": _parse_pl_number(row.get("pozycja_procent")),
                "calculation_date": (row.get("data_obliczenia") or "").strip(),
                "updated_date": (row.get("data_aktualizacji") or "").strip(),
                "holder_country": (row.get("kraj_posiadacza") or "").strip(),
            }
        )
    return records


def _row_dict(row: sqlite3.Row, fields: tuple[str, ...]) -> dict[str, Any]:
    return {field: row[field] for field in fields}


def _read_valuations(connection: sqlite3.Connection) -> dict[str, dict[str, Any]]:
    fields = ", ".join(VALUATION_FIELDS)
    rows = connection.execute(
        f"SELECT ticker, {fields}, id FROM valuation_snapshots "
        "ORDER BY as_of_date DESC, id DESC"
    )
    valuations: dict[str, dict[str, Any]] = {}
    for row in rows:
        ticker = str(row["ticker"])
        if ticker in valuations:
            continue
        valuation = _row_dict(row, VALUATION_FIELDS)
        raw_payload = valuation.pop("payload_json")
        valuation["payload_json"] = json.loads(raw_payload) if raw_payload else {}
        valuations[ticker] = valuation
    return valuations


def _history_start(latest_date: str) -> str:
    latest = date.fromisoformat(latest_date)
    try:
        cutoff = latest.replace(year=latest.year - 3)
    except ValueError:
        cutoff = latest.replace(year=latest.year - 3, day=28)
    return cutoff.isoformat()


def _quote_summary(history: list[dict[str, Any]]) -> dict[str, Any]:
    if not history:
        return {
            "last_date": None,
            "last_price": None,
            "change_1d_pct": None,
            "change_1m_pct": None,
            "change_1y_pct": None,
            "avg_turnover_20d": None,
            "perf_1d_pct": None,
            "perf_1m_pct": None,
            "perf_3m_pct": None,
            "perf_6m_pct": None,
            "perf_1y_pct": None,
            "avg_vol_30d": None,
            "rsi_14": None,
            "dist_ema200_pct": None,
            "atr_pct": None,
        }

    last_price = history[-1]["close"]

    def change_at(offset: int) -> float | None:
        if len(history) <= offset:
            return None
        previous = history[-1 - offset]["close"]
        if previous in (None, 0) or last_price is None:
            return None
        return (last_price / previous - 1) * 100

    returns = {
        "perf_1d_pct": change_at(1),
        "perf_1m_pct": change_at(21),
        "perf_3m_pct": change_at(63),
        "perf_6m_pct": change_at(126),
        "perf_1y_pct": change_at(252),
    }
    turnover = [row["turnover_pln"] for row in history[-20:] if row["turnover_pln"] is not None]
    volumes = [row["volume"] for row in history[-30:] if row["volume"] is not None]
    closes = [row["close"] for row in history if row["close"] is not None]

    rsi_14: float | None = None
    if len(closes) >= 15:
        changes = [closes[index] - closes[index - 1] for index in range(len(closes) - 14, len(closes))]
        gains = [max(change, 0.0) for change in changes]
        losses = [max(-change, 0.0) for change in changes]
        average_gain = sum(gains) / 14
        average_loss = sum(losses) / 14
        if average_loss == 0:
            rsi_14 = 50.0 if average_gain == 0 else 100.0
        else:
            rsi_14 = 100 - 100 / (1 + average_gain / average_loss)

    dist_ema200_pct: float | None = None
    if len(closes) >= 200:
        ema = sum(closes[:200]) / 200
        multiplier = 2 / 201
        for close in closes[200:]:
            ema = (close - ema) * multiplier + ema
        if ema != 0:
            dist_ema200_pct = (closes[-1] / ema - 1) * 100

    atr_pct: float | None = None
    if len(history) >= 15 and last_price not in (None, 0):
        true_ranges: list[float] = []
        for index in range(len(history) - 14, len(history)):
            row = history[index]
            previous_close = history[index - 1]["close"]
            if row["high"] is None or row["low"] is None or previous_close is None:
                true_ranges = []
                break
            true_ranges.append(
                max(
                    row["high"] - row["low"],
                    abs(row["high"] - previous_close),
                    abs(row["low"] - previous_close),
                )
            )
        if len(true_ranges) == 14:
            atr_pct = sum(true_ranges) / 14 / last_price * 100

    return {
        "last_date": history[-1]["trade_date"],
        "last_price": last_price,
        "change_1d_pct": change_at(1),
        "change_1m_pct": change_at(21),
        "change_1y_pct": change_at(252),
        "avg_turnover_20d": sum(turnover) / len(turnover) if turnover else None,
        **returns,
        "avg_vol_30d": sum(volumes) / len(volumes) if volumes else None,
        "rsi_14": rsi_14,
        "dist_ema200_pct": dist_ema200_pct,
        "atr_pct": atr_pct,
    }


def _read_prices(connection: sqlite3.Connection) -> dict[str, list[dict[str, Any]]]:
    latest = connection.execute("SELECT MAX(trade_date) FROM eod_prices").fetchone()[0]
    if not latest:
        return {}
    start_date = _history_start(latest)
    fields = ", ".join(EOD_FIELDS)
    rows = connection.execute(
        f"SELECT ticker, {fields} FROM eod_prices "
        "WHERE trade_date >= ? ORDER BY ticker, trade_date",
        (start_date,),
    )
    histories: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        histories.setdefault(str(row["ticker"]), []).append(_row_dict(row, EOD_FIELDS))
    return histories


def _sync_yfinance_fallback(
    database_path: Path,
    cache_path: Path,
    companies: list[dict[str, Any]],
) -> None:
    try:
        import yfinance as yf
    except ImportError as error:
        raise RuntimeError(
            "Synchronizacja cen wymaga opcjonalnego pakietu yfinance."
        ) from error

    cache = _read_fallback_cache(cache_path)
    with sqlite3.connect(f"{database_path.resolve().as_uri()}?mode=ro", uri=True) as connection:
        known_symbols = {
            str(row[0])
            for row in connection.execute("SELECT DISTINCT ticker FROM eod_prices")
        }

    for company in companies:
        ticker = str(company.get("ticker") or "")
        symbols = _company_symbols(company)
        if ticker in DELISTED_LISTINGS:
            print(f"[POMINIĘTO] {ticker}: {DELISTED_LISTINGS[ticker]['listing_status_label']}.")
            continue
        cached_record = next(
            (cache[symbol] for symbol in symbols if isinstance(cache.get(symbol), dict) and cache[symbol].get("history")),
            None,
        )
        if cached_record or any(symbol in known_symbols for symbol in symbols):
            continue
        history = []
        instrument = None
        yf_symbol = None
        for candidate in _company_yfinance_symbols(company) or [str(company.get("yf_ticker") or ticker)]:
            try:
                candidate_instrument = yf.Ticker(candidate)
                frame = candidate_instrument.history(period="3y", auto_adjust=False)
            except Exception as error:
                print(f"[UWAGA] {ticker} ({candidate}): {type(error).__name__}: {error}", file=sys.stderr)
                continue
            if frame.empty:
                print(f"[BRAK] {ticker}: yfinance nie zwrócił historii ({candidate}).", file=sys.stderr)
                continue
            instrument = candidate_instrument
            yf_symbol = candidate
            history = []
            for timestamp, row in frame.iterrows():
                close = float(row["Close"]) if pd.notna(row.get("Close")) else None
                volume = float(row["Volume"]) if pd.notna(row.get("Volume")) else None
                history.append({
                    "trade_date": timestamp.date().isoformat(),
                    "open": float(row["Open"]) if pd.notna(row.get("Open")) else None,
                    "high": float(row["High"]) if pd.notna(row.get("High")) else None,
                    "low": float(row["Low"]) if pd.notna(row.get("Low")) else None,
                    "close": close,
                    "volume": volume,
                    "turnover_pln": close * volume if close is not None and volume is not None else None,
                })
            break
        if not history or instrument is None or yf_symbol is None:
            continue
        try:
            info = instrument.info
        except Exception as error:
            info = {}
            print(f"[UWAGA] {ticker}: nie udało się odczytać sharesOutstanding: {error}", file=sys.stderr)
        outstanding = info.get("sharesOutstanding") if isinstance(info, dict) else None
        shares = float(outstanding) / 1_000_000 if _is_number(outstanding) and outstanding > 0 else None
        cache[ticker] = {
            "yf_ticker": yf_symbol,
            "source": "yfinance",
            "shares_mln": shares,
            "history": history,
        }
        _write_json(cache_path, cache)
        print(f"[OK] {ticker} ({yf_symbol}): {len(history)} sesji z yfinance; akcje mln: {shares}.")
        time.sleep(1.0)


def _technical_analysis(
    history: list[dict[str, Any]], fv_pro_12m: float | None = None
) -> dict[str, Any]:
    if not history:
        return {"series": [], "setup": None}

    frame = pd.DataFrame(history)
    for field in ("open", "high", "low", "close"):
        frame[field] = pd.to_numeric(frame[field], errors="coerce")
    close = frame["close"]
    indicators = pd.DataFrame(index=frame.index)
    for period in (20, 50, 200):
        indicators[f"ema_{period}"] = close.ewm(span=period, adjust=False, min_periods=period).mean()
    for period in (50, 200):
        indicators[f"sma_{period}"] = close.rolling(period, min_periods=period).mean()

    changes = close.diff()
    average_gain = changes.clip(lower=0).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    average_loss = (-changes.clip(upper=0)).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    relative_strength = average_gain / average_loss.replace(0, np.nan)
    indicators["rsi_14"] = 100 - 100 / (1 + relative_strength)
    indicators.loc[(average_loss == 0) & (average_gain > 0), "rsi_14"] = 100.0
    indicators.loc[(average_loss == 0) & (average_gain == 0), "rsi_14"] = 50.0

    previous_close = close.shift(1)
    true_range = pd.concat(
        [
            frame["high"] - frame["low"],
            (frame["high"] - previous_close).abs(),
            (frame["low"] - previous_close).abs(),
        ],
        axis=1,
    ).max(axis=1, skipna=False)
    indicators["atr_14"] = true_range.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    macd = close.ewm(span=12, adjust=False, min_periods=12).mean() - close.ewm(
        span=26, adjust=False, min_periods=26
    ).mean()
    indicators["macd"] = macd
    indicators["macd_signal"] = macd.ewm(span=9, adjust=False, min_periods=9).mean()
    indicators["macd_hist"] = indicators["macd"] - indicators["macd_signal"]

    output_series: list[dict[str, Any]] = []
    for index, row in frame.iterrows():
        point: dict[str, Any] = {"trade_date": row["trade_date"]}
        point.update(
            {
                key: (float(value) if pd.notna(value) and np.isfinite(value) else None)
                for key, value in indicators.loc[index].items()
            }
        )
        output_series.append(point)

    if len(frame) < 120:
        return {"series": output_series, "setup": None}
    window = frame.tail(min(250, len(frame)))
    valid_highs = window["high"].dropna()
    valid_lows = window["low"].dropna()
    if valid_highs.empty or valid_lows.empty or pd.isna(close.iloc[-1]):
        return {"series": output_series, "setup": None}
    high_index = valid_highs.idxmax()
    low_index = valid_lows.idxmin()
    swing_high = float(frame.loc[high_index, "high"])
    swing_low = float(frame.loc[low_index, "low"])
    last_close = float(close.iloc[-1]) if pd.notna(close.iloc[-1]) else None
    last = indicators.iloc[-1]
    atr = float(last["atr_14"]) if pd.notna(last["atr_14"]) else None
    swing_range = swing_high - swing_low
    rising_swing = low_index < high_index
    fib_ratios = (0.236, 0.382, 0.5, 0.618, 0.786)
    fib_levels = {
        f"{ratio:.3f}": (
            swing_high - swing_range * ratio if rising_swing else swing_low + swing_range * ratio
        )
        for ratio in fib_ratios
    }

    supports = [value for value in fib_levels.values() if last_close is not None and value < last_close]
    resistances = [value for value in fib_levels.values() if last_close is not None and value > last_close]
    extensions = (
        [swing_low + swing_range * ratio for ratio in (1.272, 1.618)]
        if rising_swing
        else [swing_low - swing_range * (ratio - 1) for ratio in (1.272, 1.618)]
    )
    if last_close is not None:
        resistances.extend(level for level in extensions if level > last_close)
    nearest_support = max(supports) if supports else None
    nearest_resistance = min(resistances) if resistances else None
    stop_loss = None
    if last_close is not None and atr is not None:
        atr_stop = last_close - 1.5 * atr
        stop_loss = min(atr_stop, nearest_support - 0.1 * atr) if nearest_support is not None else atr_stop
    take_profit = nearest_resistance
    if fv_pro_12m is not None and last_close is not None and fv_pro_12m > last_close:
        take_profit = max(take_profit or last_close, fv_pro_12m)
    risk_reward = (
        (take_profit - last_close) / (last_close - stop_loss)
        if take_profit is not None and stop_loss is not None and last_close is not None
        and last_close > stop_loss
        else None
    )

    ema_200 = float(last["ema_200"]) if pd.notna(last["ema_200"]) else None
    rsi = float(last["rsi_14"]) if pd.notna(last["rsi_14"]) else None
    macd_value = float(last["macd"]) if pd.notna(last["macd"]) else None
    signal_value = float(last["macd_signal"]) if pd.notna(last["macd_signal"]) else None
    above_trend = last_close is not None and ema_200 is not None and last_close > ema_200
    macd_bullish = macd_value is not None and signal_value is not None and macd_value > signal_value
    if above_trend and macd_bullish and rsi is not None and 45 <= rsi <= 70 and risk_reward is not None and risk_reward >= 1.5:
        verdict = "ATRAKCYJNE WEJŚCIE"
    elif above_trend and (rsi is not None and rsi > 70 or nearest_support is not None):
        verdict = "CZEKAJ NA KOREKTĘ"
    else:
        verdict = "SŁABY UKŁAD"

    trend_text = "powyżej" if above_trend else "poniżej" if ema_200 is not None else "bez wyznaczonej relacji do"
    rsi_text = f"RSI wynosi {rsi:.1f}" if rsi is not None else "RSI nie ma pełnej serii"
    macd_text = "MACD potwierdza przewagę kupujących" if macd_bullish else "MACD nie potwierdza przewagi kupujących"
    rr_text = f"R/R wynosi {risk_reward:.2f}" if risk_reward is not None else "R/R nie można wiarygodnie wyznaczyć"
    description = (
        f"Kurs jest {trend_text} EMA200; {rsi_text}, a {macd_text}. "
        f"Poziomy Fibonacciego wyznaczono z ostatniego zakresu swing {swing_low:.2f}–{swing_high:.2f}; {rr_text}. "
        "To układ techniczny, nie rekomendacja inwestycyjna."
    )
    return {
        "series": output_series,
        "setup": {
            "swing_low": swing_low,
            "swing_high": swing_high,
            "swing_start": frame.loc[low_index if rising_swing else high_index, "trade_date"],
            "swing_end": frame.loc[high_index if rising_swing else low_index, "trade_date"],
            "fib_levels": fib_levels,
            "fib_extensions": {f"{ratio:.3f}": level for ratio, level in zip((1.272, 1.618), extensions)},
            "nearest_support": nearest_support,
            "nearest_resistance": nearest_resistance,
            "stop_loss": stop_loss,
            "take_profit": take_profit,
            "risk_reward": risk_reward,
            "entry_verdict": {"label": verdict, "summary": description},
        },
    }


def _read_fundamentals(
    connection: sqlite3.Connection, tickers: list[str]
) -> dict[str, dict[str, list[dict[str, Any]]]]:
    if not tickers:
        return {}
    placeholders = ", ".join("?" for _ in tickers)
    fields = ", ".join(FUNDAMENTAL_FIELDS)
    rows = connection.execute(
        f"SELECT {fields} FROM fundamentals_pit "
        f"WHERE ticker IN ({placeholders}) AND period_type IN ('FY', 'Q', 'LTM') "
        "ORDER BY ticker, period_type, filing_date DESC, period_label DESC",
        tickers,
    )
    result: dict[str, dict[str, list[dict[str, Any]]]] = {}
    counts: dict[str, dict[str, int]] = {}
    for row in rows:
        ticker = str(row["ticker"])
        period_type = str(row["period_type"])
        if period_type == "FY":
            category, limit = "fy", 5
        elif period_type == "LTM":
            category, limit = "ttm", 1
        else:
            category, limit = "quarters", 8
        ticker_rows = result.setdefault(ticker, {"fy": [], "quarters": [], "ttm": []})
        ticker_counts = counts.setdefault(ticker, {"fy": 0, "quarters": 0, "ttm": 0})
        if ticker_counts[category] >= limit:
            continue
        ticker_rows[category].append(_row_dict(row, FUNDAMENTAL_FIELDS))
        ticker_counts[category] += 1
    for periods in result.values():
        periods["fy"].reverse()
        periods["quarters"].reverse()
    return result


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _latest_value(records: list[dict[str, Any]], field: str) -> float | None:
    for row in reversed(sorted(records, key=lambda item: item.get("filing_date") or "")):
        value = row.get(field)
        if _is_number(value):
            return float(value)
    return None


def _flow_value(
    field: str,
    ttm: list[dict[str, Any]],
    quarters: list[dict[str, Any]],
    fy: list[dict[str, Any]],
) -> float | None:
    if ttm and _is_number(ttm[-1].get(field)):
        return float(ttm[-1][field])
    latest_quarters = quarters[-4:]
    if len(latest_quarters) == 4 and all(_is_number(row.get(field)) for row in latest_quarters):
        return sum(float(row[field]) for row in latest_quarters)
    return _latest_value(fy, field)


def _growth_yoy(
    field: str, quarters: list[dict[str, Any]], fy: list[dict[str, Any]]
) -> float | None:
    if len(quarters) >= 5:
        latest, prior = quarters[-1], quarters[-5]
        latest_period = str(latest.get("period_label") or "").rsplit("/", 1)[-1]
        prior_period = str(prior.get("period_label") or "").rsplit("/", 1)[-1]
        if latest_period == prior_period and _is_number(latest.get(field)) and _is_number(prior.get(field)):
            if prior[field] != 0:
                return (float(latest[field]) / float(prior[field]) - 1) * 100
    if len(fy) >= 2:
        latest, prior = fy[-1], fy[-2]
        if _is_number(latest.get(field)) and _is_number(prior.get(field)) and prior[field] != 0:
            return (float(latest[field]) / float(prior[field]) - 1) * 100
    return None


def _ratio(numerator: float | None, denominator: float | None) -> float | None:
    if numerator is None or denominator in (None, 0):
        return None
    return numerator / denominator


def _valuation_metrics(
    price: float | None,
    periods: dict[str, list[dict[str, Any]]],
    shares_override: float | None = None,
) -> dict[str, float | None]:
    fy = periods.get("fy", [])
    quarters = periods.get("quarters", [])
    ttm = periods.get("ttm", [])
    records = fy + quarters + ttm

    shares_mln = _latest_value(records, "shares_mln") or shares_override
    market_cap = price * shares_mln if price is not None and shares_mln is not None else None
    revenue = _flow_value("revenue", ttm, quarters, fy)
    ebit = _flow_value("ebit", ttm, quarters, fy)
    ebitda = _flow_value("ebitda", ttm, quarters, fy)
    free_cash_flow = _flow_value("fcf", ttm, quarters, fy)
    eps = _flow_value("eps", ttm, quarters, fy)
    debt = _latest_value(records, "total_debt")
    cash = _latest_value(records, "cash")
    net_debt = debt - cash if debt is not None and cash is not None else None
    equity = _latest_value(records, "equity")
    bvps = _latest_value(records, "bvps")
    dps = _latest_value([row for row in records if row.get("period_type") in {"FY", "LTM"}], "dps")
    roe = _latest_value(records, "roe_pct")
    dividend_yield = _ratio(dps, price)
    pe = _ratio(price, eps)
    pb = _ratio(price, bvps)
    ev_ebitda = _ratio(market_cap + net_debt, ebitda) if market_cap is not None and net_debt is not None else None
    net_debt_ebitda = _ratio(net_debt, ebitda)
    debt_equity = _ratio(debt, equity)
    payout = _ratio(dps, eps)
    payout_fcf = _ratio(dps * shares_mln, free_cash_flow) if dps is not None and shares_mln is not None else None
    return {
        "mcap_mln": market_cap,
        "pe": pe,
        "pb": pb,
        "ev_ebitda": ev_ebitda,
        "div_yield_pct": dividend_yield * 100 if dividend_yield is not None else None,
        "roe_pct": roe,
        "ebit_margin_pct": _ratio(ebit, revenue) * 100 if _ratio(ebit, revenue) is not None else None,
        "fcf_margin_pct": _ratio(free_cash_flow, revenue) * 100 if _ratio(free_cash_flow, revenue) is not None else None,
        "fcf_ttm_mln": free_cash_flow,
        "net_debt_ebitda": net_debt_ebitda,
        "debt_equity": debt_equity,
        "rev_growth_yoy_pct": _growth_yoy("revenue", quarters, fy),
        "net_income_growth_yoy_pct": _growth_yoy("net_income", quarters, fy),
        "dps": dps,
        "payout_pct": payout * 100 if payout is not None else None,
        "payout_fcf_pct": payout_fcf * 100 if payout_fcf is not None else None,
        "shares_mln": shares_mln,
    }


def _read_correlations(connection: sqlite3.Connection, tickers: list[str]) -> dict[str, list[dict[str, Any]]]:
    if not tickers:
        return {}
    placeholders = ", ".join("?" for _ in tickers)
    rows = connection.execute(
        "SELECT ticker, metric_name, macro_series_id, n_obs, pearson_r, pearson_p, "
        "spearman_rho, spearman_p, reliability, as_of_date "
        "FROM correlation_cache "
        f"WHERE ticker IN ({placeholders}) ORDER BY ticker, macro_series_id, metric_name",
        tickers,
    )
    result: dict[str, list[dict[str, Any]]] = {}
    fields = (
        "metric_name",
        "macro_series_id",
        "n_obs",
        "pearson_r",
        "pearson_p",
        "spearman_rho",
        "spearman_p",
        "reliability",
        "as_of_date",
    )
    for row in rows:
        result.setdefault(str(row["ticker"]), []).append(_row_dict(row, fields))
    return result


def _readonly_uri(database: Path) -> str:
    wal = Path(f"{database}-wal")
    if wal.exists() and wal.stat().st_size:
        raise RuntimeError(f"Baza ma niepusty WAL; bezpieczny odczyt immutable jest niemożliwy: {wal}")
    return f"{database.resolve().as_uri()}?mode=ro&immutable=1"


class _ReadOnlyScannerStore:
    def __init__(self, database: Path):
        self.database = database

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(_readonly_uri(self.database), uri=True)
        connection.row_factory = sqlite3.Row
        try:
            yield connection
        finally:
            connection.close()


def _load_local_engine(source_root: Path):
    if not (source_root / "core" / "fair_value_pro.py").is_file():
        raise FileNotFoundError(f"Brak lokalnego silnika FV Pro w {source_root}")
    previous_bytecode = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(source_root))
    try:
        from core import fair_value_pro, gpw_scanner
        if Path(fair_value_pro.__file__).resolve().parent != (source_root / "core").resolve():
            raise RuntimeError("Załadowano silnik FV Pro z innego katalogu niż źródło bazy.")
        return fair_value_pro, gpw_scanner
    finally:
        sys.path.pop(0)
        sys.dont_write_bytecode = previous_bytecode


def _enforce_3y_order(horizon: dict[str, Any]) -> dict[str, Any]:
    out = dict(horizon)
    b0, b1, b2 = out.get("fv_3y_bear"), out.get("fv_3y_base"), out.get("fv_3y_bull")
    if b0 is not None and b1 is not None and b2 is not None:
        vals = (float(b0), float(b1), float(b2))
        if max(vals) <= 0.05:
            out["fv_3y_bear"] = out["fv_3y_base"] = out["fv_3y_bull"] = out["fv_3y_weighted"] = 0.0
        elif not (vals[0] <= vals[1] <= vals[2]):
            lo, mid, hi = sorted(max(0.0, v) for v in vals)
            out["fv_3y_bear"] = round(lo, 2)
            out["fv_3y_base"] = round(mid, 2)
            out["fv_3y_bull"] = round(hi, 2)
            out["fv_3y_weighted"] = round(0.25 * lo + 0.50 * mid + 0.25 * hi, 2)
    return out


def _model_macro(connection: sqlite3.Connection) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key in ("GDP_YOY", "NBP_RATE", "UNEMP_RATE", "HAMILTON_Z", "HAMILTON_MOM3M"):
        row = connection.execute(
            "SELECT obs_date, value, yoy_pct, source FROM macro_series "
            "WHERE series_id=? ORDER BY obs_date DESC LIMIT 1", (key,)
        ).fetchone()
        if row is None or not _is_number(row["value"]):
            raise ValueError(f"Brak danych makro wymaganych przez FV Pro: {key}")
        result[key] = {"date": row["obs_date"], "value": row["value"], "yoy_pct": row["yoy_pct"], "source": row["source"]}
    z, momentum = result["HAMILTON_Z"]["value"], result["HAMILTON_MOM3M"]["value"]
    result["CYCLE_PHASE"] = "EKSPANSJA" if z >= 0 and momentum >= 0 else (
        "SPOWOLNIENIE" if z >= 0 else "RECESJA" if momentum < 0 else "ODBICIE"
    )
    return result


def _model_valuation(payload: dict[str, Any]) -> dict[str, Any]:
    std, pro, horizon, gates = (payload[key] for key in ("fv_standard", "fv_pro", "horizon_3y", "tech_gates"))
    return {
        "as_of_date": payload["as_of_date"], "price": payload["price"],
        "fv_std_12m": std["fv_12m_ex_div"], "fv_std_tr_12m": std["fv_12m_tr"],
        "upside_std_pct": std["upside_ex_div_pct"],
        "fv_pro_12m": pro["fv_pro_12m_ex_div"], "fv_pro_tr_12m": pro["fv_pro_12m_tr"],
        "upside_pro_pct": pro["upside_pro_ex_div_pct"],
        "rev_dcf_implied_g_pct": pro["reverse_dcf_implied_g_pct"],
        "rev_dcf_pro_g_pct": pro["reverse_dcf_pro_g_pct"],
        "rev_dcf_spread_pp": pro["reverse_dcf_spread_pp"],
        **{key: _enforce_3y_order(horizon)[key] for key in ("fv_3y_bear", "fv_3y_base", "fv_3y_bull", "fv_3y_weighted", "div_3y_cum", "cagr_3y_pct", "rr_3y")},
        "mos_low": horizon["mos_entry_low"], "mos_high": horizon["mos_entry_high"],
        "tech_gate_status": gates["overall_status"], "rating": payload["rating"],
        "payload_json": payload,
    }


def _returns(history: list[dict[str, Any]], calendar: list[str]) -> pd.Series:
    prices = pd.Series(
        {str(row["trade_date"]): float(row["close"]) for row in history
         if row.get("trade_date") and _is_number(row.get("close")) and row["close"] > 0},
        dtype=float,
    ).sort_index()
    return prices.reindex(calendar).pct_change(fill_method=None).tail(252).dropna()


def _peer_and_correlations(
    companies: list[dict[str, Any]],
    histories: dict[str, list[dict[str, Any]]],
    benchmark: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    calendar = sorted({
        str(row["trade_date"])
        for history in [*histories.values(), benchmark]
        for row in history if row.get("trade_date")
    })
    returns = {ticker: _returns(history, calendar) for ticker, history in histories.items()}
    index_returns = _returns(benchmark, calendar)
    result = {}

    def correlate(left: pd.Series, right: pd.Series) -> dict[str, Any] | None:
        joined = pd.concat([left.rename("a"), right.rename("b")], axis=1, join="inner").dropna().tail(252)
        if len(joined) < 30:
            return None
        coefficient = joined["a"].corr(joined["b"])
        if not math.isfinite(coefficient):
            return None
        return {"pearson_r": float(coefficient), "n_obs": len(joined), "as_of_date": str(joined.index[-1])}

    for company in companies:
        ticker = company["ticker"]
        sector = company.get("sector_16")
        bucket = company.get("bucket_4")
        candidates = [
            item for item in companies if item.get("active_listing", True) and item["ticker"] != ticker and (
                (sector and item.get("sector_16") == sector) or (bucket and item.get("bucket_4") == bucket)
            )
        ]
        candidates.sort(key=lambda item: (
            0 if sector and item.get("sector_16") == sector else 1,
            -(item.get("mcap_mln") if _is_number(item.get("mcap_mln")) else -1),
            item["ticker"],
        ))
        peers = [{
            key: item.get(key) for key in ("ticker", "price", "pe", "roe_pct", "upside_pro_pct", "mcap_mln")
        } | {"name": item.get("current_name") or item.get("name")} for item in candidates[:5]]
        ranked = []
        for other in companies:
            if other["ticker"] == ticker or not other.get("active_listing", True):
                continue
            correlation = correlate(returns[ticker], returns[other["ticker"]])
            if correlation:
                ranked.append({"ticker": other["ticker"], "name": other.get("current_name") or other.get("name"), **correlation})
        ranked.sort(key=lambda item: item["pearson_r"], reverse=True)
        result[ticker] = {
            "peers": peers,
            "top_correlations": {
                "positive": [item for item in ranked if item["pearson_r"] > 0][:5],
                "negative": [item for item in reversed(ranked) if item["pearson_r"] < 0][:5],
                "wig20": correlate(returns[ticker], index_returns),
                "source": "eod_prices", "benchmark_source": "data_cache/ohlcv_WIG20_10y.csv" if benchmark else None,
                "window_sessions": 252, "minimum_observations": 30,
            },
        }
    return result


def _write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = sanitize_json(value)
    with path.open("w", encoding="utf-8", newline="\n") as destination:
        json.dump(clean, destination, ensure_ascii=False, indent=2, allow_nan=False)
        destination.write("\n")


def build_stocks_bundle(
    *,
    database_path: str | Path,
    macro_path: str | Path | None = None,
    backtest_path: str | Path | None = None,
    shorts_path: str | Path | None = None,
    output_path: str | Path,
    details_dir: str | Path,
    logo_dir: str | Path | None = None,
    profiles_path: str | Path | None = None,
    profile_data_dir: str | Path | None = None,
    fallback_cache_path: str | Path | None = None,
    macro_input_path: str | Path | None = None,
) -> Path:
    """Buduje pakiet i szczegóły spółek z przekazanej bazy tylko do odczytu."""
    database = Path(database_path).resolve()
    if not database.is_file():
        raise FileNotFoundError(f"Nie znaleziono bazy HetmanLite: {database}")

    connection_uri = _readonly_uri(database)
    with sqlite3.connect(connection_uri, uri=True) as connection:
        connection.row_factory = sqlite3.Row
        companies = [
            dict(row)
            for row in connection.execute(
                "SELECT ticker, yf_ticker, yf_aliases, name, index_group, bucket_4, sector_16, currency, active "
                "FROM universe_140 WHERE active = 1 AND index_group != 'ETF' "
                "ORDER BY index_group, ticker"
            )
        ]
        tickers = [str(company["ticker"]) for company in companies]
        valuations = _read_valuations(connection)
        histories = _read_prices(connection)
        symbols = list(dict.fromkeys(symbol for company in companies for symbol in _company_symbols(company)))
        fundamentals = _read_fundamentals(connection, symbols)
        correlations = _read_correlations(connection, tickers)

    main_companies: list[dict[str, Any]] = []
    details: dict[str, dict[str, Any]] = {}
    database_histories: dict[str, list[dict[str, Any]]] = {}
    source_root = database.parent.parent
    scanner_store = _ReadOnlyScannerStore(database)
    engine = None
    detail_root = Path(details_dir)
    logo_root = Path(logo_dir) if logo_dir is not None else Path(output_path).parent.parent / "assets" / "logos"
    fallback_cache = _read_fallback_cache(Path(fallback_cache_path)) if fallback_cache_path else {}
    profile_overrides = _read_json(Path(profiles_path)) if profiles_path is not None else None
    if profile_overrides is None:
        default_profiles = Path(__file__).resolve().parents[2] / "data" / "company_profiles.json"
        profile_overrides = _read_json(default_profiles)
    profiles = load_company_profiles(
        tickers=tickers,
        overrides=profile_overrides,
        data_dir=Path(profile_data_dir) if profile_data_dir is not None else None,
    )
    for company in companies:
        ticker = str(company["ticker"])
        if not re.fullmatch(r"[A-Za-z0-9._-]+", ticker):
            raise ValueError(f"Nieprawidłowy ticker użyty jako nazwa pliku: {ticker!r}")

        company_symbols = _company_symbols(company)
        cached_record = next(
            (fallback_cache[symbol] for symbol in company_symbols if symbol in fallback_cache),
            None,
        )
        database_history = _merge_histories(
            *(histories.get(symbol, []) for symbol in company_symbols if symbol != ticker),
            histories.get(ticker, []),
        )
        database_histories[ticker] = database_history
        history = _merge_histories(_cache_history(cached_record), database_history)
        quote = _quote_summary(history)
        valuation = next((valuations[symbol] for symbol in company_symbols if symbol in valuations), {})
        periods = next(
            (
                fundamentals[symbol]
                for symbol in company_symbols
                if symbol in fundamentals and any(fundamentals[symbol].values())
            ),
            {"fy": [], "quarters": [], "ttm": []},
        )
        # HETMAN_SKIP_LEGACY_SNAPSHOTS_V87
        legacy_valuation = {}
        if valuation:
            _snap_model = str(((valuation.get("payload_json") or {}).get("fv_pro") or {}).get("model") or "")
            if str((valuation.get("payload_json") or {}).get("model_version") or "") != "Hetman Quant v9.0.1":
                legacy_valuation = valuation
                valuation = {}
        valuation_source = "snapshot" if valuation else None
        valuation_error = None
        if not valuation and history and any(periods.values()):
            try:
                if engine is None:
                    fair_value, scanner = _load_local_engine(source_root)
                    with scanner_store.connect() as model_connection:
                        model_macro = _model_macro(model_connection)
                    market_weekly = scanner._build_market_benchmark_weekly(scanner_store)
                    engine = (fair_value, scanner, model_macro, market_weekly)
                fair_value, scanner, model_macro, market_weekly = engine
                fundamental_symbol = next(symbol for symbol in company_symbols if symbol in fundamentals and any(fundamentals[symbol].values()))
                model_fundamentals = scanner.extract_fundamentals_for_ticker(scanner_store, fundamental_symbol)
                model_price = history[-1].get("close")
                if not _is_number(model_price) or model_price <= 0:
                    raise ValueError("Brak dodatniego kursu w eod_prices")
                if not any(_is_number(model_fundamentals.get(key)) and model_fundamentals[key] != 0
                           for key in ("eps_ltm", "bvps", "fcf_mln", "net_income_mln", "revenue_mln")):
                    raise ValueError("Brak danych fundamentalnych wymaganych przez skaner")
                shares = model_fundamentals.get("shares_mln")
                if not _is_number(shares) or shares <= 0:
                    raise ValueError("Brak potwierdzonej liczby akcji; modelowa wartość zastępcza jest niedozwolona")
                frame = pd.DataFrame(history)
                tech = scanner.compute_weekly_tech(frame, market_weekly, float(model_macro["NBP_RATE"]["value"]) / 100)
                payload = fair_value.evaluate_company_v82(
                    ticker=ticker, bucket_4=company["bucket_4"], price=float(model_price),
                    fundamentals=model_fundamentals, macro=model_macro, tech=tech,
                    as_of_date=history[-1]["trade_date"], sector_16=company["sector_16"],
                    index_group=company["index_group"],
                )
                missing = [key for key in ("eps_ltm", "net_income_mln", "revenue_mln", "ebit_mln",
                                           "total_debt_mln", "cash_mln", "bvps", "dps_est")
                           if model_fundamentals.get(key) is None]
                if missing:
                    payload.setdefault("audit_flags", []).append(
                        "Brak danych wejściowych: " + ", ".join(missing)
                        + ". Silnik stosuje własne założenia lub wartości zastępcze; nie są to obserwacje."
                    )
                payload["input_macro"] = model_macro
                valuation = _model_valuation(payload)
                valuation_source = "computed_local"
            except Exception as error:
                valuation_error = f"{type(error).__name__}: {error}"
                if legacy_valuation:
                    valuation = legacy_valuation
                    valuation_source = "snapshot_legacy_fallback"
                print(f"[FV PRO] {ticker}: {valuation_error}", file=sys.stderr)
        price = quote["last_price"] if quote["last_price"] is not None else valuation.get("price")
        eod_source_symbol = next(
            (
                symbol for symbol in company_symbols
                if quote["last_date"] and any(row["trade_date"] == quote["last_date"] for row in histories.get(symbol, []))
            ),
            None,
        )
        price_source = (
            "eod_prices" if eod_source_symbol
            else "yfinance_cache" if quote["last_price"] is not None and isinstance(cached_record, dict)
            else "valuation_snapshot" if price is not None
            else None
        )
        price_source_symbol = (
            eod_source_symbol
            if eod_source_symbol
            else cached_record.get("yf_ticker") if price_source == "yfinance_cache" and isinstance(cached_record, dict)
            else ticker if price_source == "valuation_snapshot"
            else None
        )
        fallback_shares = cached_record.get("shares_mln") if isinstance(cached_record, dict) else None
        metrics = _valuation_metrics(price, periods, fallback_shares)
        technical = _technical_analysis(history, valuation.get("fv_pro_12m"))
        detail = {
            "ticker": ticker,
            **_listing_metadata(ticker),
            "price_source": price_source,
            "price_source_symbol": price_source_symbol,
            "valuation_source": valuation_source,
            "valuation_error": valuation_error,
            "history": history,
            "technical": technical,
            "fundamentals_pit": periods,
            "payload": valuation.get("payload_json") or {},
            "correlations": correlations.get(ticker, []),
            "company_profile": profiles.get(ticker),
        }
        details[ticker] = detail
        logo_path = next(
            (logo_root / f"{ticker}.{extension}" for extension in ("svg", "png") if (logo_root / f"{ticker}.{extension}").is_file()),
            None,
        )
        logo_url = f"assets/logos/{logo_path.name}" if logo_path else None
        valuation_date = valuation.get("as_of_date")
        observed_dates = [value for value in (valuation_date, quote["last_date"]) if value]
        data_as_of_date = max(observed_dates) if observed_dates else None
        main_companies.append(
            {
                **company,
                **_listing_metadata(ticker),
                **{key: value for key, value in valuation.items() if key != "payload_json"},
                **quote,
                **metrics,
                "valuation_source": valuation_source,
                "valuation_error": valuation_error,
                "valuation_as_of_date": valuation_date,
                "as_of_date": data_as_of_date,
                "price": price,
                "price_source": price_source,
                "price_source_symbol": price_source_symbol,
                "detail_file": f"stocks/{ticker}.json",
                **({"logo_url": logo_url} if logo_url else {}),
            }
        )

    benchmark: list[dict[str, Any]] = []
    benchmark_path = source_root / "data_cache" / "ohlcv_WIG20_10y.csv"
    if benchmark_path.is_file():
        with benchmark_path.open(encoding="utf-8-sig", newline="") as source:
            for row in csv.DictReader(source):
                close = _parse_pl_number(row.get("close"))
                if row.get("date") and close is not None and close > 0:
                    benchmark.append({"trade_date": row["date"], "close": close})
    comparisons = _peer_and_correlations(main_companies, database_histories, benchmark)
    for ticker, detail in details.items():
        detail.update(comparisons[ticker])
        _write_json(detail_root / f"{ticker}.json", detail)

    macro = _read_json(Path(macro_path)) if macro_path is not None else _read_json(
        source_root / "output" / "macro_cycle_latest.json"
    )
    macro_csv = Path(macro_input_path) if macro_input_path is not None else source_root / "output" / "macro_cycle_input.csv"
    if macro is not None and macro_csv.is_file():
        with macro_csv.open(encoding="utf-8-sig", newline="") as source:
            indicator_history = [
                {
                    "date": row.get("date"),
                    "ind_prod": _parse_pl_number(row.get("ind_prod")),
                    "retail_sales": _parse_pl_number(row.get("retail_sales")),
                    "construction": _parse_pl_number(row.get("construction")),
                    "sentiment": _parse_pl_number(row.get("sentiment")),
                    "composite_raw": _parse_pl_number(row.get("composite_raw")),
                }
                for row in csv.DictReader(source)
            ]
        macro["indicator_history"] = indicator_history[-12:]
        macro["current_indicators"] = indicator_history[-1] if indicator_history else None
    backtest = _read_json(Path(backtest_path)) if backtest_path is not None else _read_json(
        source_root / "output" / "backtest_pit_v87_summary.json"
    )
    shorts = parse_knf_short_interest(
        shorts_path if shorts_path is not None else source_root / "data_cache" / "knf_short_interest.csv"
    )

    bundle = {
        "bundle_generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "companies": main_companies,
        "macro_cycle": macro,
        "knf_shorts": shorts,
        "backtest_pit": backtest,
    }
    output = Path(output_path)
    _write_json(output, bundle)
    return output


def export_stocks_bundle(
    *,
    hetman_lite_dir: str | Path | None = None,
    project_dir: str | Path | None = None,
    sync_yfinance: bool = False,
    sync_tickers: list[str] | None = None,
) -> Path:
    from modules.config import get_hetman_lite_dir
    lite_root = get_hetman_lite_dir(hetman_lite_dir)
    repo_root = Path(project_dir) if project_dir is not None else Path(__file__).resolve().parents[2]
    fallback_cache_path = repo_root / "data" / "eod_fallback_cache.json"
    if sync_yfinance or sync_tickers:
        database_path = lite_root / "data" / "hetman_gpw.db"
        with sqlite3.connect(f"{database_path.resolve().as_uri()}?mode=ro", uri=True) as connection:
            connection.row_factory = sqlite3.Row
            missing = [
                dict(row)
                for row in connection.execute(
                    "SELECT ticker, yf_ticker, yf_aliases FROM universe_140 "
                    "WHERE active = 1 AND index_group != 'ETF' ORDER BY ticker"
                )
            ]
        if sync_tickers:
            requested = {ticker.strip().upper() for ticker in sync_tickers if ticker.strip()}
            matches = [
                company for company in missing
                if requested.intersection(symbol.upper().removesuffix(".WA") for symbol in _company_symbols(company))
                or str(company.get("ticker") or "").upper() in requested
            ]
            unresolved = requested - {
                symbol.upper().removesuffix(".WA")
                for company in matches for symbol in _company_symbols(company)
            }
            if unresolved:
                raise ValueError(f"Nie znaleziono tickerów do synchronizacji: {', '.join(sorted(unresolved))}")
            missing = matches
        _sync_yfinance_fallback(database_path, fallback_cache_path, missing)
    return build_stocks_bundle(
        database_path=lite_root / "data" / "hetman_gpw.db",
        output_path=repo_root / "web" / "data" / "stocks_bundle.json",
        details_dir=repo_root / "web" / "data" / "stocks",
        logo_dir=repo_root / "web" / "assets" / "logos",
        profile_data_dir=lite_root / "data_in",
        fallback_cache_path=fallback_cache_path,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Eksportuje dane GPW do pakietu webowego.")
    parser.add_argument(
        "--sync-yfinance",
        action="store_true",
        help="Pobierz brakujące serie i liczbę akcji do lokalnego cache przez yfinance.",
    )
    parser.add_argument(
        "--sync-ticker",
        action="append",
        default=[],
        metavar="TICKER",
        help="Pobierz tylko ten ticker/alias do lokalnego cache; można powtórzyć.",
    )
    args = parser.parse_args()
    destination = export_stocks_bundle(sync_yfinance=args.sync_yfinance, sync_tickers=args.sync_ticker)
    print(f"[OK] Wygenerowano pakiet akcji GPW: {destination}")
