"""Testy dla modulu Catalyst, filtra plynnosci, poprawki daty NBP oraz porownywarki."""

from __future__ import annotations

from datetime import date
from pathlib import Path
import pytest

from modules.bonds.catalyst import (
    CatalystBondRecord,
    analyze_catalyst_bond,
    evaluate_liquidity,
    filter_catalyst_analyses,
    load_catalyst_csv,
    load_catalyst_json,
)
from modules.bonds.comparator import (
    ComparisonScenario,
    export_report_bundle,
    run_side_by_side_comparison,
)
from modules.bonds.data_sources import load_mf_retail_offer, parse_nbp_rates_xml


def test_nbp_xml_extracts_date_from_position_attribute() -> None:
    xml_bytes = (
        b"\xef\xbb\xbf<?xml version=\"1.0\" encoding=\"utf-8\"?>"
        b"<stopy_procentowe>"
        b"<pozycja id=\"ref\" nazwa=\"Stopa referencyjna\" oprocentowanie=\"3,75\" obowiazuje_od=\"2026-11-06\"/>"
        b"<pozycja id=\"dep\" nazwa=\"Stopa depozytowa\" oprocentowanie=\"3,25\" obowiazuje_od=\"2026-11-06\"/>"
        b"</stopy_procentowe>"
    )
    parsed = parse_nbp_rates_xml(xml_bytes)
    assert parsed["status"] == "live"
    assert parsed["as_of_date"] == "2026-11-06"
    assert parsed["rates_pct"]["reference"] == pytest.approx(3.75)


def test_catalyst_frn_vs_fixed_duration_distinction() -> None:
    fixed = CatalystBondRecord(
        ticker="FIX5Y",
        issuer="Skarb Panstwa",
        segment="treasury_wholesale",
        coupon_type="fixed",
        nominal=1000.0,
        clean_price_pct=100.0,
        periods_remaining=5,
        freq=1,
        days_accrued=0,
        days_in_period=365,
        fixed_rate_pct=6.0,
        last_trade_date="2026-12-18",
        turnover_30d_pln=1_000_000.0,
    )
    frn = CatalystBondRecord(
        ticker="FRN5Y",
        issuer="Bank Hipoteczny",
        segment="covered_bond",
        coupon_type="floating",
        nominal=1000.0,
        clean_price_pct=100.0,
        periods_remaining=10,
        freq=2,
        days_accrued=91,
        days_in_period=182,
        base_rate_name="WIBOR 6M",
        base_rate_pct=4.0,
        margin_pct=2.0,
        bank_tier="Covered",
        last_trade_date="2026-12-18",
        turnover_30d_pln=800_000.0,
    )

    a_fix = analyze_catalyst_bond(fixed, reference_date=date(2026, 12, 19))
    a_frn = analyze_catalyst_bond(frn, reference_date=date(2026, 12, 19))

    # Obligacja stala 5Y ma ModDur powyzej 4 lat; zmiennokuponowa ok. 0.24 roku (do resetu za 91 dni)
    assert a_fix.interest_rate_mod_duration > 4.0
    assert 0.20 < a_frn.interest_rate_mod_duration < 0.30
    assert a_frn.credit_spread_duration > 3.5
    assert a_frn.bank_tier_level == 1


def test_catalyst_liquidity_flags_and_call_ytw() -> None:
    stale = evaluate_liquidity("2026-10-01", 15_000.0, reference_date=date(2026, 12, 19))
    assert stale.grade == "NISKA"
    assert stale.is_stale_price is True

    dead = evaluate_liquidity(None, 0.0, reference_date=date(2026, 12, 19))
    assert dead.grade == "BRAK_TRANSAKCJI"
    assert dead.is_stale_price is True

    bonds = load_catalyst_json("data/catalyst_sample.json")
    analyses = [analyze_catalyst_bond(b, reference_date=date(2026, 12, 19)) for b in bonds]

    # Filtracja martwych/przestarzalych kursow powinna wyrzucic malo plynna komunalna z pazdziernika
    liquid_only = filter_catalyst_analyses(analyses, exclude_stale_prices=True)
    tickers = {a.ticker for a in liquid_only}
    assert "JST_MUNI_DEMO" not in tickers
    assert "PKOBH_DEMO" in tickers

    # Dla obligacji korporacyjnej notowanej powyzej 101% z opcja call po 101% YTC < YTM -> YTW == YTC
    corp = next(a for a in analyses if a.ticker == "CORP_CALL_DEMO")
    assert corp.ytc_pct is not None
    assert corp.yield_to_worst_pct <= corp.ytm_pct


def test_catalyst_csv_loader_handles_polish_semicolon(tmp_path: Path) -> None:
    csv_file = tmp_path / "moje_catalyst.csv"
    csv_file.write_text(
        "ticker;issuer;segment;coupon_type;nominal;clean_price_pct;periods_remaining;freq;days_accrued;days_in_period;fixed_rate_pct;base_rate_name;base_rate_pct;margin_pct;bank_tier;collateral;last_trade_date;turnover_30d_pln\n"
        "TST01;Test Spolka SA;corporate;floating;1000;99,50;6;2;45;182;;WIBOR 6M;4,00;3,50;N/A;Zastaw;2026-12-18;600000\n",
        encoding="utf-8-sig",
    )
    loaded = load_catalyst_csv(csv_file)
    assert len(loaded) == 1
    assert loaded[0].clean_price_pct == pytest.approx(99.50)
    assert loaded[0].data_status == "IMPORT_UZYTKOWNIKA_CSV"


def test_side_by_side_comparison_and_export(tmp_path: Path) -> None:
    mf_offer = load_mf_retail_offer("data/mf_retail_offer.json")
    catalyst_bonds = load_catalyst_json("data/catalyst_sample.json")

    scenario_belka = ComparisonScenario(
        investment_pln=10_000.0,
        holding_years=3.0,
        expected_cpi_pct=3.5,
        expected_nbp_rate_pct=3.75,
        wibor_6m_pct=4.0,
        account_type="Zwykly (Belka 19%)",
    )
    scenario_ike = ComparisonScenario(
        investment_pln=10_000.0,
        holding_years=3.0,
        expected_cpi_pct=3.5,
        expected_nbp_rate_pct=3.75,
        wibor_6m_pct=4.0,
        account_type="IKE / IKZE (0%)",
    )

    rep_belka = run_side_by_side_comparison(
        scenario_belka,
        mf_offer=mf_offer,
        retail_codes=["TOS", "EDO"],
        catalyst_bonds=catalyst_bonds[:2],
        reference_date=date(2026, 12, 19),
    )
    rep_ike = run_side_by_side_comparison(
        scenario_ike,
        mf_offer=mf_offer,
        retail_codes=["TOS"],
        reference_date=date(2026, 12, 19),
    )

    assert len(rep_belka.summary_rows) == 4
    tos_belka = next(r for r in rep_belka.summary_rows if r["Instrument"].startswith("TOS"))
    tos_ike = rep_ike.summary_rows[0]
    assert tos_ike["Zysk_Netto_PLN"] > tos_belka["Zysk_Netto_PLN"]

    csv_path, xlsx_path = export_report_bundle(rep_belka, output_dir=tmp_path, base_name="test_raport")
    assert csv_path.exists()
    assert xlsx_path.exists()