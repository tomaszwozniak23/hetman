from __future__ import annotations

import json
import math
import sqlite3
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from modules.etfs.export_etf_bundle import build_etf_bundle, sanitize_json


def _create_database(path: Path, observations: int = 320) -> list[str]:
    dates = pd.bdate_range("2024-01-02", periods=observations)
    with sqlite3.connect(path) as connection:
        connection.executescript(
            """
            CREATE TABLE universe_140 (
                ticker TEXT PRIMARY KEY, yf_ticker TEXT, yf_aliases TEXT, name TEXT,
                index_group TEXT, bucket_4 TEXT, sector_16 TEXT, currency TEXT, active INTEGER
            );
            CREATE TABLE eod_prices (
                ticker TEXT, trade_date TEXT, open REAL, high REAL, low REAL,
                close REAL, volume REAL, turnover_pln REAL
            );
            INSERT INTO universe_140 VALUES
                ('TEST', 'TEST.WA', '["TEST.WA"]', 'Fundusz testowy', 'ETF', 'ETF_INDEKS', 'etf', 'PLN', 1),
                ('EMPTY', 'EMPTY.WA', '[]', 'Bez historii', 'ETF', 'ETF_INDEKS', 'etf', 'PLN', 1);
            """
        )
        for index, stamp in enumerate(dates):
            close = 100 * (1.00035 ** index) * (1 + 0.02 * math.sin(index / 5))
            connection.execute(
                "INSERT INTO eod_prices VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    "TEST",
                    stamp.strftime("%Y-%m-%d"),
                    close * 0.998,
                    close * 1.01,
                    close * 0.99,
                    close,
                    1000 + index,
                    close * (1000 + index),
                ),
            )
    return dates.strftime("%Y-%m-%d").tolist()


def test_etf_export_calculates_risk_and_technical_series(tmp_path: Path) -> None:
    database = tmp_path / "hetman_gpw.db"
    dates = _create_database(database)
    metadata = tmp_path / "etf_metadata.json"
    metadata.write_text(json.dumps([{
        "ticker": "TEST",
        "name": "Nazwa potwierdzona przez emitenta",
        "issuer": "Beta ETF",
        "market_venue": "GPW",
        "exposure_region": "Polska GPW",
        "asset_class": "Akcje",
        "currency": "PLN",
        "pln_hedged": False,
        "distribution": "Acc",
        "replication": None,
        "tracked_index": "TEST",
        "ter_pct": None,
        "mgmt_fee_pct": 0.15,
        "ter_source_url": "https://example.test/ter",
        "metadata_as_of": "2026-12-21",
        "ike_ikze_eligible": True,
        "short_description": "Test",
        "factsheet_url": None,
    }, {"ticker": "EMPTY", "market_venue": "GPW"},
       {"ticker": "FOREIGN", "market_venue": "Xetra"}]), encoding="utf-8")
    benchmark = tmp_path / "portfolio_bundle.json"
    benchmark.write_text(json.dumps({
        "rf_annual_pct": 3.25,
        "benchmarks": {
            "WIG20": {
                "dates": dates,
                "closes": [
                    100 * (1.0002 ** index) * (1 + 0.01 * math.sin(index / 8))
                    for index in range(len(dates))
                ],
            }
        },
    }), encoding="utf-8")

    output = tmp_path / "web" / "data" / "etf_bundle.json"
    details_dir = tmp_path / "web" / "data" / "etfs"
    bundle = build_etf_bundle(
        database_path=database,
        output_path=output,
        details_dir=details_dir,
        metadata_path=metadata,
        cache_path=tmp_path / "etf_yfinance_cache.json",
        portfolio_bundle_path=benchmark,
    )

    item = next(record for record in bundle["etfs"] if record["ticker"] == "TEST")
    assert item["name"] == "Nazwa potwierdzona przez emitenta"
    assert item["price"] is not None
    assert item["perf_1d_pct"] is not None
    assert item["vol_annual_pct"] > 0
    assert item["max_drawdown_pct"] <= 0
    assert item["sharpe_ratio"] is not None
    assert item["sortino_ratio"] is not None
    assert item["beta_wig20"] is not None
    assert item["rsi_14"] is not None
    assert item["bb_upper"] > item["bb_mid"] > item["bb_lower"]
    assert item["technical_setup"]["fib_levels"]
    assert item["history_count"] == len(dates)
    assert item["ter_pct"] is None
    assert item["mgmt_fee_pct"] == 0.15
    assert item["ter_source_url"] == "https://example.test/ter"

    detail = json.loads((details_dir / "TEST.json").read_text(encoding="utf-8"))
    assert detail["name"] == "Nazwa potwierdzona przez emitenta"
    assert len(detail["technical"]["series"]) == len(dates)
    assert len(detail["drawdown"]) == len(dates)
    assert detail["annual_returns"]
    assert detail["history"][-1]["close"] == item["price"]
    assert detail["metadata"]["mgmt_fee_pct"] == 0.15
    assert output.is_file()
    empty = next(record for record in bundle["etfs"] if record["ticker"] == "EMPTY")
    assert {record["ticker"] for record in bundle["etfs"]} == {"TEST", "EMPTY"}
    assert empty["price"] is None
    assert empty["ter_pct"] is None
    assert json.loads((details_dir / "EMPTY.json").read_text(encoding="utf-8"))["history"] == []


def test_etf_bundle_sanitizes_non_finite_values(tmp_path: Path) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_database(database, observations=4)
    output = tmp_path / "web" / "data" / "etf_bundle.json"
    metadata = tmp_path / "etf_metadata.json"
    metadata.write_text(json.dumps([{"ticker": "TEST", "market_venue": "GPW"}]), encoding="utf-8")
    bundle = build_etf_bundle(
        database_path=database,
        output_path=output,
        details_dir=tmp_path / "web" / "data" / "etfs",
        metadata_path=metadata,
        portfolio_bundle_path=tmp_path / "missing-portfolio.json",
    )
    serialized = output.read_text(encoding="utf-8")
    assert "NaN" not in serialized
    assert "Infinity" not in serialized
    assert sanitize_json({"x": [np.nan, np.inf, -np.inf]}) == {"x": [None, None, None]}
    item = next(record for record in bundle["etfs"] if record["ticker"] == "TEST")
    assert item["sharpe_ratio"] is not None
    assert item["ter_pct"] is None


def test_missing_market_metadata_fails_explicitly(tmp_path: Path) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_database(database, observations=4)
    with pytest.raises(ValueError, match="Brak metadanych"):
        build_etf_bundle(
            database_path=database,
            output_path=tmp_path / "bundle.json",
            details_dir=tmp_path / "details",
            metadata_path=tmp_path / "missing.json",
        )

