"""Export portfolio inputs from the local HetmanLite database for the web UI."""

from __future__ import annotations

import json
import math
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from modules.etfs.export_etf_bundle import build_etf_bundle, _source_connection


PROJECT_ROOT = Path(__file__).resolve().parents[2]
try:
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
except ModuleNotFoundError:
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from modules.config import get_espi_feed_path, get_hetman_lite_dir
DEFAULT_SOURCE = get_hetman_lite_dir()
BENCHMARKS = ("WIG20", "mWIG40", "sWIG80", "WIG")
ETF_HISTORY_YEARS = 10


def sanitize_json(value: Any) -> Any:
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {str(key): sanitize_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitize_json(item) for item in value]
    return value


def _read_json(path: Path) -> Any:
    if not path.is_file():
        return None
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def _table_columns(connection: sqlite3.Connection, table: str) -> set[str]:
    try:
        return {str(row["name"]) for row in connection.execute(f'PRAGMA table_info("{table}")')}
    except sqlite3.Error:
        return set()


def _read_rows(connection: sqlite3.Connection, query: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
    try:
        return [dict(row) for row in connection.execute(query, params).fetchall()]
    except sqlite3.OperationalError:
        return []


def _history_for_ticker(connection: sqlite3.Connection, ticker: str) -> list[dict[str, Any]]:
    rows = _read_rows(
        connection,
        "SELECT trade_date, open, high, low, close, volume, turnover_pln "
        "FROM eod_prices WHERE ticker=? ORDER BY trade_date",
        (ticker,),
    )
    cutoff = (pd.Timestamp.now("UTC").tz_localize(None) - pd.DateOffset(years=ETF_HISTORY_YEARS)).strftime("%Y-%m-%d")
    rows = [row for row in rows if str(row.get("trade_date") or "") >= cutoff]
    for row in rows:
        if row.get("turnover_pln") is None and row.get("volume") is not None and row.get("close") is not None:
            row["turnover_pln"] = float(row["volume"]) * float(row["close"])
    return rows


def _period_return(closes: list[float], observations: int) -> float | None:
    if len(closes) <= observations or not closes[-1] or not closes[-1 - observations]:
        return None
    return (closes[-1] / closes[-1 - observations] - 1.0) * 100.0


def _export_etfs(connection: sqlite3.Connection, output_dir: Path, allowed: set[str]) -> list[dict[str, Any]]:
    columns = _table_columns(connection, "universe_140")
    if not columns:
        return []
    selected = ["ticker", "name", "index_group", "bucket_4", "sector_16", "active"]
    selected = [column for column in selected if column in columns]
    if not {"ticker", "index_group"}.issubset(columns):
        return []
    where = "index_group='ETF'"
    if "active" in columns:
        where += " AND active=1"
    records = _read_rows(
        connection,
        f"SELECT {', '.join(selected)} FROM universe_140 WHERE {where} ORDER BY ticker",
    )
    etf_dir = output_dir / "etfs"
    etf_dir.mkdir(parents=True, exist_ok=True)
    exported: list[dict[str, Any]] = []
    for record in records:
        ticker = str(record["ticker"]).upper()
        if ticker not in allowed:
            continue
        history = _history_for_ticker(connection, ticker)
        closes = [float(item["close"]) for item in history if item.get("close") is not None and math.isfinite(float(item["close"]))]
        volumes = [float(item["volume"]) for item in history[-30:] if item.get("volume") is not None and math.isfinite(float(item["volume"]))]
        turnovers = [float(item["turnover_pln"]) for item in history[-20:] if item.get("turnover_pln") is not None and math.isfinite(float(item["turnover_pln"]))]
        file_name = f"{ticker}.json"
        detail_path = etf_dir / file_name
        if not detail_path.is_file():
            detail = {"ticker": ticker, "history": history, "history_source": "eod_prices"}
            detail_path.write_text(
                json.dumps(sanitize_json(detail), ensure_ascii=False, allow_nan=False, separators=(",", ":")),
                encoding="utf-8",
            )
        exported.append({
            **record,
            "ticker": ticker,
            "price": closes[-1] if closes else None,
            "as_of_date": history[-1].get("trade_date") if history else None,
            "perf_1d_pct": _period_return(closes, 1),
            "perf_1m_pct": _period_return(closes, 21),
            "perf_3m_pct": _period_return(closes, 63),
            "perf_1y_pct": _period_return(closes, 252),
            "avg_turnover_20d": sum(turnovers) / len(turnovers) if turnovers else None,
            "avg_volume_30d": sum(volumes) / len(volumes) if volumes else None,
            "history_file": f"etfs/{file_name}",
        })
    return exported


def _benchmark_from_csv(path: Path, label: str) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    frame = pd.read_csv(path)
    if not {"date", "close"}.issubset(frame.columns):
        return None
    frame["date"] = pd.to_datetime(frame["date"], errors="coerce")
    frame["close"] = pd.to_numeric(frame["close"], errors="coerce")
    frame = frame.dropna(subset=["date", "close"]).drop_duplicates("date", keep="last").sort_values("date")
    if frame.empty:
        return None
    cutoff = pd.Timestamp.now("UTC").tz_localize(None) - pd.DateOffset(years=10)
    frame = frame[frame["date"] >= cutoff]
    closes = frame["close"].astype(float)
    returns = closes.pct_change().replace([np.inf, -np.inf], np.nan).fillna(0.0)
    return {
        "dates": frame["date"].dt.strftime("%Y-%m-%d").tolist(),
        "returns": returns.astype(float).tolist(),
        "closes": closes.astype(float).tolist(),
        "source": "data_cache",
        "source_detail": path.name,
    }


def _benchmark_from_constituents(
    connection: sqlite3.Connection,
    label: str,
    start_date: str,
) -> dict[str, Any] | None:
    universe_columns = _table_columns(connection, "universe_140")
    if not {"ticker", "index_group"}.issubset(universe_columns):
        return None
    if label == "WIG":
        where = "u.active=1 AND u.index_group <> 'ETF'"
    else:
        where = "u.active=1 AND u.index_group=?"
    params: tuple[Any, ...] = (start_date,) if label == "WIG" else (label, start_date)
    query = (
        "SELECT e.ticker, e.trade_date, e.close FROM eod_prices e "
        "JOIN universe_140 u ON u.ticker=e.ticker WHERE "
        + where
        + " AND e.trade_date >= ? ORDER BY e.trade_date"
    )
    rows = _read_rows(connection, query, params)
    if not rows:
        return None
    frame = pd.DataFrame(rows)
    frame["trade_date"] = pd.to_datetime(frame["trade_date"], errors="coerce")
    frame["close"] = pd.to_numeric(frame["close"], errors="coerce")
    prices = frame.pivot_table(index="trade_date", columns="ticker", values="close", aggfunc="last").sort_index().ffill()
    daily_returns = prices.pct_change().replace([np.inf, -np.inf], np.nan).clip(lower=-0.50, upper=0.80).mean(axis=1).fillna(0.0)
    closes = (1.0 + daily_returns).cumprod() * 100.0
    return {
        "dates": daily_returns.index.strftime("%Y-%m-%d").tolist(),
        "returns": daily_returns.astype(float).tolist(),
        "closes": closes.astype(float).tolist(),
        "source": "equal_weighted_constituents",
        "source_detail": "_build_gpw_index_benchmarks: daily equal-weighted returns, clipped [-50%, +80%]",
    }


def _export_benchmarks(source_root: Path, connection: sqlite3.Connection) -> dict[str, Any]:
    cache_dir = source_root / "data_cache"
    start = (pd.Timestamp.now("UTC").tz_localize(None) - pd.DateOffset(years=10)).strftime("%Y-%m-%d")
    benchmarks: dict[str, Any] = {}
    csv_names = {"WIG20": "ohlcv_WIG20_10y.csv", "mWIG40": "ohlcv_MWIG40_10y.csv"}
    for label in BENCHMARKS:
        benchmark = None
        csv_name = csv_names.get(label)
        if csv_name:
            benchmark = _benchmark_from_csv(cache_dir / csv_name, label)
        if benchmark is None:
            benchmark = _benchmark_from_constituents(connection, label, start)
        if benchmark is not None:
            benchmarks[label] = benchmark
    return benchmarks


def _export_seeds(connection: sqlite3.Connection) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    portfolio_columns = _table_columns(connection, "portfolios")
    position_columns = _table_columns(connection, "portfolio_positions")
    favorite_columns = _table_columns(connection, "favorite_tickers")
    portfolios = _read_rows(connection, "SELECT * FROM portfolios ORDER BY id") if portfolio_columns else []
    positions = _read_rows(connection, "SELECT * FROM portfolio_positions ORDER BY portfolio_id, ticker") if position_columns else []
    positions_by_id: dict[int, list[dict[str, Any]]] = {}
    for row in positions:
        portfolio_id = int(row.get("portfolio_id") or 0)
        ticker = str(row.get("ticker") or "").upper()
        positions_by_id.setdefault(portfolio_id, []).append({
            "ticker": ticker,
            "asset_type": "etf" if ticker.startswith("ETF") or ticker in {"EUNL", "VWCE", "ETFW20L"} else "stock",
            "weight_pct": row.get("weight_pct", 0.0),
            "side": str(row.get("side") or "LONG").upper(),
        })
    seed_portfolios = []
    for row in portfolios:
        portfolio_id = int(row.get("id") or 0)
        seed_portfolios.append({
            "id": portfolio_id,
            "name": row.get("name") or f"Portfel {portfolio_id}",
            "description": row.get("description") or "",
            "initial_capital": row.get("initial_capital", 10000.0),
            "fee_commission_pct": row.get("fee_commission_pct", 0.39),
            "fee_ter_annual_pct": row.get("fee_ter_annual_pct", 0.0),
            "tax_belka": bool(row.get("tax_belka", False)),
            "short_borrow_annual_pct": row.get("short_borrow_annual_pct", 1.5),
            "rebalance_freq": row.get("rebalance_freq", "Q"),
            "benchmark_main": row.get("benchmark_main", "WIG20"),
            "max_weight_pct": row.get("max_weight_pct", 35.0),
            "alloc_mode": row.get("alloc_mode", "MANUAL"),
            "positions": positions_by_id.get(portfolio_id, []),
        })
    favorites = _read_rows(connection, "SELECT * FROM favorite_tickers ORDER BY created_at, ticker") if favorite_columns else []
    seed_favorites = [{
        "ticker": str(row.get("ticker") or "").upper(),
        "asset_type": "etf" if str(row.get("ticker") or "").upper().startswith("ETF") or str(row.get("ticker") or "").upper() in {"EUNL", "VWCE", "ETFW20L"} else "stock",
        "side": str(row.get("side") or "LONG").upper(),
        "note": row.get("note") or "",
        "created_at": row.get("created_at"),
    } for row in favorites if row.get("ticker")]
    return seed_portfolios, seed_favorites


def _risk_free_rate(project_root: Path, override: float | None = None) -> float | None:
    if override is not None and math.isfinite(float(override)):
        return float(override)
    bundle = _read_json(project_root / "web" / "data" / "bonds_bundle.json")
    rates = (((bundle or {}).get("snapshot") or {}).get("nbp_rates") or {}).get("rates_pct") or {}
    value = rates.get("reference")
    return float(value) if isinstance(value, (int, float)) and math.isfinite(value) else None


def build_portfolio_bundle(
    database_path: Path | None = None,
    output_dir: Path | None = None,
    source_root: Path | None = None,
    rf_annual_pct: float | None = None,
) -> dict[str, Any]:
    project_root = PROJECT_ROOT
    source_root = source_root or Path(os.environ.get("HETMAN_LITE_DIR") or DEFAULT_SOURCE)
    database_path = database_path or source_root / "data" / "hetman_gpw.db"
    output_dir = output_dir or project_root / "web" / "data"
    output_dir.mkdir(parents=True, exist_ok=True)

    etf_market_bundle = build_etf_bundle(
        database_path=database_path,
        output_path=output_dir / "etf_bundle.json",
        details_dir=output_dir / "etfs",
        metadata_path=project_root / "data" / "etf_metadata.json",
        portfolio_bundle_path=project_root / "web" / "data" / "portfolio_bundle.json",
        rf_annual_pct=_risk_free_rate(project_root, rf_annual_pct),
    )

    connection = _source_connection(Path(database_path))
    try:
        allowed_etfs = {str(item["ticker"]).upper() for item in etf_market_bundle["etfs"]}
        etfs = _export_etfs(connection, output_dir, allowed_etfs)
        market_names = {
            str(item["ticker"]).upper(): item["name"]
            for item in etf_market_bundle["etfs"] if item.get("name")
        }
        for etf in etfs:
            etf["name"] = market_names.get(etf["ticker"], etf.get("name"))
        benchmarks = _export_benchmarks(source_root, connection)
        seed_portfolios, seed_favorites = _export_seeds(connection)
    finally:
        connection.close()
    existing_etfs = {str(item["ticker"]).upper() for item in etfs}
    for item in etf_market_bundle["etfs"]:
        ticker = str(item.get("ticker") or "").upper()
        if ticker in existing_etfs or not item.get("history_count"):
            continue
        etfs.append({
            "ticker": ticker,
            "name": item.get("name"),
            "index_group": "ETF",
            "bucket_4": "ETF_INDEKS",
            "sector_16": "etf",
            "active": 1,
            "price": item.get("price"),
            "as_of_date": item.get("as_of_date"),
            "perf_1d_pct": item.get("perf_1d_pct"),
            "perf_1m_pct": item.get("perf_1m_pct"),
            "perf_3m_pct": item.get("perf_3m_pct"),
            "perf_1y_pct": item.get("perf_1y_pct"),
            "avg_turnover_20d": item.get("avg_turnover_20d"),
            "avg_volume_30d": item.get("avg_vol_30d"),
            "history_file": item.get("history_file"),
        })
        existing_etfs.add(ticker)

    bundle = sanitize_json({
        "bundle_generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": "HetmanLite SQLite (read-only)",
        "etfs": etfs,
        "benchmarks": benchmarks,
        "seed_portfolios": seed_portfolios,
        "seed_favorites": seed_favorites,
        "rf_annual_pct": _risk_free_rate(project_root, rf_annual_pct),
    })
    target = output_dir / "portfolio_bundle.json"
    target.write_text(json.dumps(bundle, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")
    return bundle


def main() -> None:
    bundle = build_portfolio_bundle()
    coverage = {name: len(item.get("dates", [])) for name, item in bundle["benchmarks"].items()}
    print(
        f"Wyeksportowano {len(bundle['etfs'])} ETF-ów, {len(bundle['seed_portfolios'])} portfeli, "
        f"{len(bundle['seed_favorites'])} ulubionych; benchmarki: {coverage}."
    )


if __name__ == "__main__":
    main()
