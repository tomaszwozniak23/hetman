from __future__ import annotations

import json
import math
import sqlite3
import sys
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest

from modules.stocks.export_stocks_bundle import (
    build_stocks_bundle,
    parse_knf_short_interest,
    sanitize_json,
)
from modules.stocks.export_stocks_bundle import _technical_analysis
from modules.stocks.export_stocks_bundle import _peer_and_correlations
import modules.stocks.export_stocks_bundle as stocks_exporter
import modules.stocks.company_profiles as company_profiles
from modules.stocks.company_profiles import load_company_profiles


def test_parse_knf_short_interest_skips_sep_and_parses_polish_decimal(tmp_path: Path) -> None:
    source = tmp_path / "shorts.csv"
    source.write_text(
        "sep=;\n\nposiadacz;emitent;isin;pozycja_procent;data_obliczenia;data_aktualizacji;kraj_posiadacza\n"
        "Fundusz;Spółka;PL0000000001;2,35;2026-12-01;2026-12-02;PL\n\n",
        encoding="utf-8",
    )

    assert parse_knf_short_interest(source) == [
        {
            "holder": "Fundusz",
            "issuer": "Spółka",
            "isin": "PL0000000001",
            "position_pct": 2.35,
            "calculation_date": "2026-12-01",
            "updated_date": "2026-12-02",
            "holder_country": "PL",
        }
    ]


def test_sanitize_json_replaces_non_finite_numbers() -> None:
    cleaned = sanitize_json({"values": [math.nan, math.inf, -math.inf, 1.5]})
    assert cleaned == {"values": [None, None, None, 1.5]}
    assert json.dumps(cleaned, allow_nan=False)


def test_technical_analysis_produces_indicators_and_consistent_trade_setup() -> None:
    history = [
        {
            "trade_date": f"2025-01-{index + 1:02d}",
            "open": 100 + index,
            "high": 102 + index,
            "low": 99 + index,
            "close": 101 + index,
        }
        for index in range(260)
    ]

    technical = _technical_analysis(history, fv_pro_12m=400)

    assert len(technical["series"]) == len(history)
    assert technical["series"][-1]["ema_200"] is not None
    assert technical["series"][-1]["sma_200"] is not None
    assert technical["series"][-1]["rsi_14"] == 100
    assert set(technical["setup"]["fib_levels"]) == {"0.236", "0.382", "0.500", "0.618", "0.786"}
    assert technical["setup"]["stop_loss"] < history[-1]["close"]
    assert technical["setup"]["take_profit"] >= 400
    assert technical["setup"]["risk_reward"] > 0
    assert technical["setup"]["entry_verdict"]["label"] in {
        "ATRAKCYJNE WEJŚCIE",
        "CZEKAJ NA KOREKTĘ",
        "SŁABY UKŁAD",
    }


def test_technical_analysis_projects_downtrend_extensions_below_swing_low() -> None:
    history = [
        {
            "trade_date": f"2025-01-{index + 1:02d}",
            "open": 300 - index,
            "high": 302 - index,
            "low": 299 - index,
            "close": 301 - index,
        }
        for index in range(150)
    ]

    setup = _technical_analysis(history)["setup"]

    assert setup["swing_low"] < setup["swing_high"]
    assert setup["fib_extensions"]["1.272"] < setup["swing_low"]
    assert setup["fib_extensions"]["1.618"] < setup["fib_extensions"]["1.272"]


def test_load_company_profiles_leaves_missing_data_unverified(tmp_path: Path) -> None:
    ticker_dir = tmp_path / "AAA"
    ticker_dir.mkdir()
    (ticker_dir / "events_brokers.json").write_text(
        '{"waluta":"PLN","stan_na":"2026-01-01","rekomendacje":['
        '{"data_wydania":"2025-12-01","instytucja":"DM","rekomendacja":"Kupuj",'
        '"cena_docelowa":12}]}',
        encoding="utf-8",
    )

    profiles = load_company_profiles(
        tickers=["AAA", "BBB"],
        data_dir=tmp_path,
        overrides={"companies": {"AAA": {"management": [{"name": "CEO", "title": "Prezes"}]}}},
    )

    assert profiles["AAA"]["recommendations"][0]["target_price"] == 12
    assert profiles["AAA"]["management"][0]["appointed_at"] is None
    assert profiles["AAA"]["management"][0]["tenure"] is None
    assert profiles["AAA"]["description"] is None
    assert profiles["BBB"]["recommendations"] is None
    assert profiles["BBB"]["consensus"] is None


def test_company_profiles_cache_keeps_reported_yfinance_major_holders(tmp_path: Path, monkeypatch) -> None:
    import pandas as pd

    class FakeTicker:
        info = {
            "longBusinessSummary": "Opis z publicznego źródła.",
            "sector": "Technology",
            "industry": "Technology",
            "country": "Poland",
            "website": "https://example.test",
            "fullTimeEmployees": 123,
            "companyOfficers": [{"name": "CEO", "title": "Chief Executive Officer", "age": 52}],
        }
        major_holders = pd.DataFrame(
            {"Value": ["1.25%", "61.5%"]},
            index=["Insiders Percent Held", "Institutions Percent Held"],
        )
        institutional_holders = pd.DataFrame([{
            "Holder": "Fundusz", "Shares": 1000, "% Out": 0.125,
            "Date Reported": pd.Timestamp("2026-09-30"),
        }])

    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=lambda _symbol: FakeTicker()))
    monkeypatch.setitem(sys.modules, "yfinance.exceptions", SimpleNamespace(
        YFException=type("YFException", (Exception,), {}),
        YFRateLimitError=type("YFRateLimitError", (Exception,), {}),
    ))
    monkeypatch.setattr(company_profiles.time, "sleep", lambda _seconds: None)
    bundle = tmp_path / "stocks_bundle.json"
    cache = tmp_path / "company_profiles.json"
    bundle.write_text(json.dumps({"companies": [{"ticker": "CCC", "current_ticker": "MDV", "yf_ticker": "CCC.WA"}]}), encoding="utf-8")

    assert company_profiles.cache_yfinance_profiles(bundle_path=bundle, output_path=cache) == 1
    result = json.loads(cache.read_text(encoding="utf-8"))["companies"]["CCC"]
    assert result["description"] == "Opis z publicznego źródła."
    assert result["industry"] == "Technology"
    assert result["sector"] == "Technology"
    assert result["full_time_employees"] == 123
    assert result["management"][0]["age"] == 52
    assert result["major_holders"][0] == {"label": "Insiders Percent Held", "value": "1.25%"}
    assert result["major_holders_source"] == "Yahoo Finance (MDV.WA)"
    assert result["institutional_holders"][0] == {
        "name": "Fundusz", "shares": 1000, "ownership_fraction": 0.125, "as_of_date": "2026-09-30",
    }


def test_company_profile_batches_keep_progress_and_resume(tmp_path: Path, monkeypatch) -> None:
    class FakeYFError(Exception):
        pass

    class FakeRateLimit(FakeYFError):
        pass

    calls = []
    failing = {"BBB.WA"}

    class FakeTicker:
        def __init__(self, symbol):
            self.symbol = symbol

        @property
        def info(self):
            calls.append(self.symbol)
            if self.symbol in failing:
                raise FakeYFError("tymczasowy błąd")
            return {"longBusinessSummary": f"Profil {self.symbol}"}

        major_holders = None
        institutional_holders = None

    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=FakeTicker))
    monkeypatch.setitem(sys.modules, "yfinance.exceptions", SimpleNamespace(
        YFException=FakeYFError, YFRateLimitError=FakeRateLimit,
    ))
    bundle = tmp_path / "stocks_bundle.json"
    cache = tmp_path / "company_profiles.json"
    bundle.write_text(json.dumps({"companies": [
        {"ticker": "AAA", "yf_ticker": "AAA.WA"},
        {"ticker": "BBB", "yf_ticker": "BBB.WA"},
        {"ticker": "OLD", "yf_ticker": "OLD.WA", "active_listing": False},
    ]}), encoding="utf-8")

    with pytest.raises(RuntimeError, match="BBB"):
        company_profiles.cache_yfinance_profiles(
            bundle_path=bundle, output_path=cache, limit=2, delay_seconds=0, retries=1,
        )
    assert calls == ["AAA.WA", "BBB.WA", "BBB.WA"]
    assert set(json.loads(cache.read_text(encoding="utf-8"))["companies"]) == {"AAA"}

    failing.clear()
    calls.clear()
    assert company_profiles.cache_yfinance_profiles(bundle_path=bundle, output_path=cache, limit=2) == 1
    assert calls == ["BBB.WA"]
    assert set(json.loads(cache.read_text(encoding="utf-8"))["companies"]) == {"AAA", "BBB"}
    with pytest.raises(ValueError, match="OLD"):
        company_profiles.cache_yfinance_profiles(bundle_path=bundle, output_path=cache, tickers=["OLD"])


def _create_test_database(path: Path) -> None:
    with sqlite3.connect(path) as connection:
        connection.executescript(
            """
            CREATE TABLE universe_140 (
                ticker TEXT, yf_ticker TEXT, yf_aliases TEXT, name TEXT, index_group TEXT,
                bucket_4 TEXT, sector_16 TEXT, currency TEXT, active INTEGER
            );
            CREATE TABLE valuation_snapshots (
                id INTEGER, ticker TEXT, as_of_date TEXT, price REAL,
                fv_std_12m REAL, fv_std_tr_12m REAL, upside_std_pct REAL,
                fv_pro_12m REAL, fv_pro_tr_12m REAL, upside_pro_pct REAL,
                rev_dcf_implied_g_pct REAL, rev_dcf_pro_g_pct REAL,
                rev_dcf_spread_pp REAL, fv_3y_bear REAL, fv_3y_base REAL,
                fv_3y_bull REAL, fv_3y_weighted REAL, div_3y_cum REAL,
                cagr_3y_pct REAL, rr_3y REAL, mos_low REAL, mos_high REAL,
                tech_gate_status TEXT, rating TEXT, payload_json TEXT
            );
            CREATE TABLE eod_prices (
                ticker TEXT, trade_date TEXT, open REAL, high REAL, low REAL,
                close REAL, volume REAL, turnover_pln REAL
            );
            CREATE TABLE fundamentals_pit (
                ticker TEXT, period_type TEXT, period_label TEXT, filing_date TEXT,
                revenue REAL, ebit REAL, ebitda REAL, net_income REAL, cfo REAL,
                capex REAL, fcf REAL, equity REAL, total_debt REAL, cash REAL,
                eps REAL, bvps REAL, dps REAL, roe_pct REAL, nim_pct REAL,
                cor_pct REAL, npl_pct REAL, shares_mln REAL
            );
            CREATE TABLE correlation_cache (
                ticker TEXT, metric_name TEXT, macro_series_id TEXT, n_obs INTEGER,
                pearson_r REAL, pearson_p REAL, spearman_rho REAL, spearman_p REAL,
                reliability TEXT, as_of_date TEXT
            );
            INSERT INTO universe_140 VALUES
                ('AAA', 'AAA.WA', '[\"AAA.WA\"]', 'Testowa spółka', 'WIG20', 'Growth', 'Tech', 'PLN', 1),
                ('ETF1', 'ETF1.WA', '[\"ETF1.WA\"]', 'ETF', 'ETF', 'Index', 'ETF', 'PLN', 1),
                ('OFF', 'OFF.WA', '[\"OFF.WA\"]', 'Nieaktywna', 'sWIG80', 'Value', 'Tech', 'PLN', 0);
            INSERT INTO valuation_snapshots VALUES (
                1, 'AAA', '2026-12-15', 10, 11, 12, 10, 13, 14, 30,
                8, 9, 1, 7, 12, 17, 13, 1, 8, 2, 9, 11, 'PASS', 'A',
                '{"tech_gates":{"overall_status":"PASS"},"monte_carlo":{"p50_today":12}}'
            );
            INSERT INTO eod_prices VALUES
                ('AAA.WA', '2026-12-15', NULL, NULL, NULL, 8, NULL, NULL),
                ('AAA', '2026-12-16', 9, 10, 9, 9, 100, 1000),
                ('AAA', '2026-12-17', 10, 11, 10, 10, 120, 1200);
            INSERT INTO fundamentals_pit VALUES
                ('AAA', 'FY', '2025', '2026-03-01', 100, 10, 12, 8, 9, 2, 7, 50, 5, 3, 1, 5, 0.2, 12, NULL, NULL, NULL, 10);
            INSERT INTO correlation_cache VALUES
                ('AAA', 'PX_YOY', 'GDP_YOY', 12, 0.5, 0.1, 0.4, 0.2, 'OK', '2026-12-01');
            """
        )


def test_build_stocks_bundle_writes_light_and_lazy_company_files(tmp_path: Path) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_test_database(database)
    with sqlite3.connect(database) as connection:
        connection.execute("INSERT INTO universe_140 VALUES ('SHP','SHP.WA','[\"SHP.WA\"]','Shoper','sWIG80','Technology','software','PLN',1)")
    macro = tmp_path / "macro.json"
    macro_input = tmp_path / "macro_input.csv"
    backtest = tmp_path / "backtest.json"
    shorts = tmp_path / "shorts.csv"
    macro.write_text('{"phase":"recovery"}', encoding="utf-8")
    macro_input.write_text(
        "date,ind_prod,retail_sales,construction,sentiment,composite_raw\n"
        "2026-11-01,116.5,114.7,96.2,98.3,0.73\n",
        encoding="utf-8",
    )
    backtest.write_text('{"gated_ok":{"n_obs":10}}', encoding="utf-8")
    shorts.write_text(
        "sep=;\nposiadacz;emitent;isin;pozycja_procent;data_obliczenia;data_aktualizacji;kraj_posiadacza\n"
        "Fundusz;Spółka;PL0000000001;2,35;2026-12-01;2026-12-02;PL\n",
        encoding="utf-8",
    )
    output = tmp_path / "web" / "data" / "stocks_bundle.json"
    details = tmp_path / "web" / "data" / "stocks"
    logos = tmp_path / "web" / "assets" / "logos"
    logos.mkdir(parents=True)
    (logos / "AAA.png").write_bytes(b"\x89PNG\r\n\x1a\n")

    build_stocks_bundle(
        database_path=database,
        macro_path=macro,
        macro_input_path=macro_input,
        backtest_path=backtest,
        shorts_path=shorts,
        output_path=output,
        details_dir=details,
        logo_dir=logos,
    )

    bundle = json.loads(output.read_text(encoding="utf-8"))
    detail = json.loads((details / "AAA.json").read_text(encoding="utf-8"))
    company = bundle["companies"][0]
    companies = {item["ticker"]: item for item in bundle["companies"]}
    assert set(companies) == {"AAA", "SHP"}
    assert companies["SHP"]["listing_status"] == "delisted_2026_09_15"
    assert companies["SHP"]["listing_status_label"] == "Wycofana z GPW · fuzja z CBF"
    assert companies["SHP"]["active_listing"] is False
    expected_screening_fields = {
        "perf_1d_pct",
        "perf_1m_pct",
        "perf_3m_pct",
        "perf_6m_pct",
        "perf_1y_pct",
        "mcap_mln",
        "avg_vol_30d",
        "avg_turnover_20d",
        "pe",
        "pb",
        "ev_ebitda",
        "div_yield_pct",
        "roe_pct",
        "ebit_margin_pct",
        "fcf_margin_pct",
        "net_debt_ebitda",
        "debt_equity",
        "rev_growth_yoy_pct",
        "net_income_growth_yoy_pct",
        "rsi_14",
        "dist_ema200_pct",
        "atr_pct",
    }
    assert expected_screening_fields <= company.keys()
    assert company["price"] == 10
    assert company["price_source"] == "eod_prices"
    assert company["as_of_date"] == "2026-12-17"
    assert company["valuation_as_of_date"] == "2026-12-15"
    assert company["valuation_source"] == "snapshot"
    assert company["avg_turnover_20d"] == 1100
    assert bundle["macro_cycle"]["phase"] == "recovery"
    assert bundle["macro_cycle"]["current_indicators"]["ind_prod"] == 116.5
    assert bundle["macro_cycle"]["current_indicators"]["sentiment"] == 98.3
    assert len(bundle["macro_cycle"]["indicator_history"]) == 1
    assert bundle["knf_shorts"][0]["position_pct"] == 2.35
    assert company["logo_url"] == "assets/logos/AAA.png"
    assert company["perf_1d_pct"] == pytest.approx(100 / 9)
    assert company["perf_1m_pct"] is None
    assert company["avg_vol_30d"] == 110
    assert company["mcap_mln"] == 100
    assert company["pe"] == 10
    assert company["pb"] == 2
    assert company["ev_ebitda"] == pytest.approx(8.5)
    assert company["div_yield_pct"] == 2
    assert company["roe_pct"] == 12
    assert company["ebit_margin_pct"] == 10
    assert company["fcf_margin_pct"] == pytest.approx(7)
    assert company["fcf_ttm_mln"] == 7
    assert company["net_debt_ebitda"] == pytest.approx(1 / 6)
    assert company["debt_equity"] == 0.1
    assert company["rev_growth_yoy_pct"] is None
    assert company["net_income_growth_yoy_pct"] is None
    assert company["dps"] == 0.2
    assert company["payout_pct"] == 20
    assert company["payout_fcf_pct"] == pytest.approx(200 / 7)
    assert company["rsi_14"] is None
    assert company["dist_ema200_pct"] is None
    assert company["atr_pct"] is None
    assert detail["history"][-1]["close"] == 10
    assert detail["history"][0]["close"] == 8
    assert detail["fundamentals_pit"]["fy"][0]["revenue"] == 100
    assert detail["payload"]["monte_carlo"]["p50_today"] == 12
    json.dumps(bundle, allow_nan=False)


def test_changed_ticker_symbols_and_yfinance_fallback_use_current_alias(tmp_path: Path, monkeypatch) -> None:
    import pandas as pd

    assert set(stocks_exporter._company_symbols({
        "ticker": "CCC", "yf_ticker": "CCC.WA", "yf_aliases": '["CCC.WA"]',
    })) == {"CCC", "CCC.WA", "MDV", "MDV.WA"}
    assert stocks_exporter._listing_metadata("CCC")["current_name"] == "Modivo S.A."
    assert stocks_exporter._listing_metadata("SPL")["ticker_change_date"] == "2026-10-28"
    assert stocks_exporter._listing_metadata("SHP")["active_listing"] is False
    database = tmp_path / "hetman_gpw.db"
    with sqlite3.connect(database) as connection:
        connection.execute("CREATE TABLE eod_prices (ticker TEXT)")
    calls = []

    class FakeTicker:
        def __init__(self, symbol):
            self.symbol = symbol

        def history(self, **_kwargs):
            calls.append(self.symbol)
            index = pd.to_datetime(["2026-12-17", "2026-12-18"])
            return pd.DataFrame(
                {"Open": [10, 11], "High": [11, 12], "Low": [9, 10], "Close": [10, 12], "Volume": [100, 200]},
                index=index,
            )

        @property
        def info(self):
            return {"sharesOutstanding": 1_000_000}

    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=FakeTicker))
    monkeypatch.setattr(stocks_exporter.time, "sleep", lambda _seconds: None)
    cache = tmp_path / "eod_fallback_cache.json"
    stocks_exporter._sync_yfinance_fallback(database, cache, [{"ticker": "CCC", "yf_ticker": "CCC.WA"}])
    record = json.loads(cache.read_text(encoding="utf-8"))["CCC"]
    assert calls == ["MDV.WA"]
    assert record["yf_ticker"] == "MDV.WA"
    assert [row["close"] for row in record["history"]] == [10, 12]


def test_local_valuation_keeps_snapshots_and_does_not_modify_source(tmp_path: Path, monkeypatch) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_test_database(database)
    with sqlite3.connect(database) as connection:
        connection.execute("INSERT INTO universe_140 VALUES ('BBB','BBB.WA','[]','Beta','WIG20','Growth','Tech','PLN',1)")
        connection.execute("INSERT INTO eod_prices VALUES ('BBB','2026-12-17',10,11,9,10,100,1000)")
        connection.execute(
            "INSERT INTO fundamentals_pit SELECT 'BBB', period_type, period_label, filing_date, revenue, ebit, ebitda, "
            "net_income, cfo, capex, fcf, equity, total_debt, cash, eps, bvps, dps, roe_pct, nim_pct, cor_pct, npl_pct, shares_mln "
            "FROM fundamentals_pit WHERE ticker='AAA'"
        )
    before = database.read_bytes()
    scanner = SimpleNamespace(
        _build_market_benchmark_weekly=lambda _store: None,
        extract_fundamentals_for_ticker=lambda _store, _ticker: {"shares_mln": 10, "eps_ltm": 1},
        compute_weekly_tech=lambda *_args: {},
    )
    fair = SimpleNamespace(evaluate_company_v82=lambda **_kwargs: {"audit_flags": []})
    monkeypatch.setattr(stocks_exporter, "_load_local_engine", lambda _root: (fair, scanner))
    monkeypatch.setattr(stocks_exporter, "_model_macro", lambda _conn: {"NBP_RATE": {"value": 4}})
    monkeypatch.setattr(stocks_exporter, "_model_valuation", lambda payload: {
        "as_of_date": "2026-12-17", "fv_pro_12m": 14, "payload_json": payload,
    })
    output = tmp_path / "out" / "stocks_bundle.json"
    details = tmp_path / "out" / "stocks"
    build_stocks_bundle(database_path=database, output_path=output, details_dir=details)
    companies = {item["ticker"]: item for item in json.loads(output.read_text(encoding="utf-8"))["companies"]}
    assert companies["AAA"]["valuation_source"] == "snapshot"
    assert companies["AAA"]["fv_pro_12m"] == 13
    assert companies["BBB"]["valuation_source"] == "computed_local"
    assert companies["BBB"]["fv_pro_12m"] == 14
    assert "Brak danych wejściowych" in json.loads((details / "BBB.json").read_text(encoding="utf-8"))["payload"]["audit_flags"][0]
    assert database.read_bytes() == before
    scanner.extract_fundamentals_for_ticker = lambda _store, _ticker: {"shares_mln": None, "eps_ltm": 1}
    build_stocks_bundle(database_path=database, output_path=output, details_dir=details)
    companies = {item["ticker"]: item for item in json.loads(output.read_text(encoding="utf-8"))["companies"]}
    assert companies["BBB"]["valuation_source"] is None
    assert "Brak potwierdzonej liczby akcji" in companies["BBB"]["valuation_error"]
    assert database.read_bytes() == before


def test_readonly_connection_rejects_nonempty_wal(tmp_path: Path) -> None:
    database = tmp_path / "source.db"
    database.touch()
    Path(f"{database}-wal").write_bytes(b"pending transactions")
    with pytest.raises(RuntimeError, match="niepusty WAL"):
        stocks_exporter._readonly_uri(database)


def test_peers_and_daily_return_correlations_require_aligned_history() -> None:
    companies = [
        {"ticker": ticker, "name": ticker, "sector_16": sector, "bucket_4": "B", "mcap_mln": cap}
        for ticker, sector, cap in (("A", "S", 10), ("B", "S", 20), ("C", "T", 100), ("D", "S", 1))
    ]
    histories = {}
    for ticker, sign, length in (("A", 1, 45), ("B", 1, 45), ("C", -1, 45), ("D", 1, 10)):
        price = 100.0
        rows = []
        for index in range(length):
            price *= 1 + sign * (0.01 if index % 2 else -0.01)
            rows.append({"trade_date": (date(2026, 1, 1) + timedelta(days=index)).isoformat(), "close": price})
        histories[ticker] = rows
    histories["B"].pop(20)
    result = _peer_and_correlations(companies, histories, histories["B"])["A"]
    assert [peer["ticker"] for peer in result["peers"]] == ["B", "D", "C"]
    assert result["top_correlations"]["positive"][0]["ticker"] == "B"
    assert result["top_correlations"]["negative"][0]["ticker"] == "C"
    assert result["top_correlations"]["wig20"]["pearson_r"] == pytest.approx(1)
    assert result["top_correlations"]["wig20"]["n_obs"] == 42
    assert all(row["ticker"] != "D" for row in result["top_correlations"]["positive"])


def test_build_stocks_bundle_uses_local_yfinance_cache_for_missing_quotes(tmp_path: Path) -> None:
    database = tmp_path / "hetman_gpw.db"
    _create_test_database(database)
    with sqlite3.connect(database) as connection:
        connection.execute("DELETE FROM eod_prices")
        connection.execute("DELETE FROM fundamentals_pit")
    cache = tmp_path / "eod_fallback_cache.json"
    cache.write_text(
        json.dumps({
            "AAA": {
                "yf_ticker": "AAA.WA",
                "source": "yfinance",
                "shares_mln": 20,
                "history": [
                    {"trade_date": "2026-12-15", "open": 9, "high": 10, "low": 9, "close": 9, "volume": 100, "turnover_pln": 900},
                    {"trade_date": "2026-12-16", "open": 10, "high": 11, "low": 10, "close": 10, "volume": 100, "turnover_pln": 1000},
                    {"trade_date": "2026-12-17", "open": 11, "high": 12, "low": 11, "close": 12, "volume": 100, "turnover_pln": 1200},
                ],
            },
        }),
        encoding="utf-8",
    )
    output = tmp_path / "web" / "data" / "stocks_bundle.json"
    details = tmp_path / "web" / "data" / "stocks"

    build_stocks_bundle(
        database_path=database,
        output_path=output,
        details_dir=details,
        fallback_cache_path=cache,
    )

    company = json.loads(output.read_text(encoding="utf-8"))["companies"][0]
    assert company["price"] == 12
    assert company["price_source"] == "yfinance_cache"
    assert company["price_source_symbol"] == "AAA.WA"
    assert company["shares_mln"] == 20
    assert company["mcap_mln"] == 240
    assert company["perf_1d_pct"] == pytest.approx(20)
    detail = json.loads((details / "AAA.json").read_text(encoding="utf-8"))
    assert detail["history"][-1]["close"] == 12
    json.dumps(detail, allow_nan=False)
