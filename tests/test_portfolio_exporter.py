from __future__ import annotations

import json
import math
import sqlite3
from pathlib import Path

import modules.portfolio.export_portfolio_bundle as portfolio_exporter
from modules.portfolio.export_portfolio_bundle import build_portfolio_bundle, sanitize_json


def _create_database(path: Path) -> None:
    with sqlite3.connect(path) as connection:
        connection.executescript(
            """
            CREATE TABLE universe_140 (
                ticker TEXT PRIMARY KEY, yf_ticker TEXT, name TEXT, index_group TEXT,
                bucket_4 TEXT, sector_16 TEXT, active INTEGER
            );
            CREATE TABLE eod_prices (
                ticker TEXT, trade_date TEXT, open REAL, high REAL, low REAL,
                close REAL, volume REAL, turnover_pln REAL
            );
            CREATE TABLE portfolios (
                id INTEGER PRIMARY KEY, name TEXT, initial_capital REAL,
                fee_commission_pct REAL, fee_ter_annual_pct REAL, tax_belka INTEGER,
                short_borrow_annual_pct REAL, rebalance_freq TEXT, benchmark_main TEXT
            );
            CREATE TABLE portfolio_positions (
                portfolio_id INTEGER, ticker TEXT, weight_pct REAL, side TEXT
            );
            CREATE TABLE favorite_tickers (
                ticker TEXT, side TEXT, note TEXT, created_at TEXT
            );
            INSERT INTO universe_140 VALUES
                ('AAA', 'AAA.WA', 'Alpha', 'WIG20', 'Large', 'Tech', 1),
                ('BBB', 'BBB.WA', 'Beta', 'WIG20', 'Large', 'Finance', 1),
                ('CCC', 'CCC.WA', 'Gamma', 'mWIG40', 'Mid', 'Industry', 1),
                ('DDD', 'DDD.WA', 'Delta', 'sWIG80', 'Small', 'Retail', 1),
                ('ETF1', 'ETF1.WA', 'ETF testowy', 'ETF', 'ETF_INDEKS', 'etf', 1);
            INSERT INTO portfolios VALUES (7, 'Portfel testowy', 5000, 0.2, 0.1, 1, 1.5, 'Q', 'WIG20');
            INSERT INTO portfolio_positions VALUES (7, 'AAA', 60, 'LONG');
            INSERT INTO portfolio_positions VALUES (7, 'ETF1', 40, 'LONG');
            INSERT INTO favorite_tickers VALUES ('AAA', 'SHORT', 'obserwacja', '2026-01-01');
            """
        )
        for ticker, close in (("AAA", 10.0), ("BBB", 20.0), ("CCC", 30.0), ("DDD", 40.0), ("ETF1", 50.0)):
            for day, factor in (("2026-01-01", 1.0), ("2026-01-02", 1.1), ("2026-01-03", 1.2)):
                value = close * factor
                connection.execute(
                    "INSERT INTO eod_prices VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (ticker, day, value, value, value, value, 100, value * 100),
                )
        connection.execute(
            "INSERT INTO eod_prices VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ("ETF1", "2026-01-04", 60, 60, 60, 60, float("nan"), float("nan")),
        )


def test_exporter_writes_etf_history_and_returns(tmp_path: Path, monkeypatch) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_database(database)
    monkeypatch.setattr(portfolio_exporter, "build_etf_bundle", lambda **_kwargs: {"etfs": [{"ticker": "ETF1", "name": "Nazwa emitenta"}]})

    bundle = build_portfolio_bundle(
        database_path=database,
        output_dir=tmp_path / "web" / "data",
        source_root=tmp_path,
        rf_annual_pct=3.25,
    )

    assert len(bundle["etfs"]) == 1
    etf = bundle["etfs"][0]
    assert etf["ticker"] == "ETF1"
    assert etf["name"] == "Nazwa emitenta"
    assert etf["price"] == 60
    assert etf["perf_1d_pct"] == 0
    assert etf["history_file"] == "etfs/ETF1.json"
    history = json.loads((tmp_path / "web" / "data" / "etfs" / "ETF1.json").read_text(encoding="utf-8"))
    assert history["history"][-1]["volume"] is None
    assert history["history"][-1]["turnover_pln"] is None
    assert bundle["rf_annual_pct"] == 3.25


def test_exporter_builds_missing_indices_and_exports_portfolio_seeds(tmp_path: Path, monkeypatch) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_database(database)
    monkeypatch.setattr(portfolio_exporter, "build_etf_bundle", lambda **_kwargs: {"etfs": [{"ticker": "ETF1"}]})

    bundle = build_portfolio_bundle(
        database_path=database,
        output_dir=tmp_path / "web" / "data",
        source_root=tmp_path,
        rf_annual_pct=3.0,
    )

    assert set(bundle["benchmarks"]) == {"WIG20", "mWIG40", "sWIG80", "WIG"}
    assert bundle["benchmarks"]["WIG20"]["source"] == "equal_weighted_constituents"
    assert bundle["benchmarks"]["WIG"]["source"] == "equal_weighted_constituents"
    assert bundle["seed_portfolios"][0]["positions"][1]["asset_type"] == "etf"
    assert bundle["seed_portfolios"][0]["tax_belka"] is True
    assert bundle["seed_favorites"] == [{
        "ticker": "AAA",
        "asset_type": "stock",
        "side": "SHORT",
        "note": "obserwacja",
        "created_at": "2026-01-01",
    }]
    serialized = (tmp_path / "web" / "data" / "portfolio_bundle.json").read_text(encoding="utf-8")
    assert "Infinity" not in serialized
    assert "NaN" not in serialized


def test_portfolio_includes_external_etfs_only_when_history_exists(tmp_path: Path, monkeypatch) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_database(database)

    def fake_etf_bundle(**_kwargs):
        return {
            "etfs": [
                {
                    "ticker": "EXTETF",
                    "name": "External ETF",
                    "history_count": 12,
                    "price": 25.0,
                    "as_of_date": "2026-01-03",
                    "perf_1d_pct": 1.0,
                    "perf_1m_pct": 2.0,
                    "perf_3m_pct": 3.0,
                    "perf_1y_pct": 4.0,
                    "avg_turnover_20d": 1000.0,
                    "avg_vol_30d": 40.0,
                    "history_file": "etfs/EXTETF.json",
                },
                {"ticker": "NOHIST", "history_count": 0},
            ]
        }

    monkeypatch.setattr(portfolio_exporter, "build_etf_bundle", fake_etf_bundle)
    bundle = portfolio_exporter.build_portfolio_bundle(
        database_path=database,
        output_dir=tmp_path / "web" / "data",
        source_root=tmp_path,
    )

    external = next(item for item in bundle["etfs"] if item["ticker"] == "EXTETF")
    assert external["history_file"] == "etfs/EXTETF.json"
    assert external["avg_volume_30d"] == 40
    assert all(item["ticker"] != "NOHIST" for item in bundle["etfs"])
    assert all(item["ticker"] != "ETF1" for item in bundle["etfs"])


def test_sanitize_json_replaces_non_finite_numbers() -> None:
    assert sanitize_json({"values": [math.nan, math.inf, -math.inf, 2.5]}) == {
        "values": [None, None, None, 2.5]
    }
