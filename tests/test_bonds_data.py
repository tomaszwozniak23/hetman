"""Testy offline dla parserow NBP/ECB/US Treasury oraz straznika jakosci."""

from __future__ import annotations

import pytest

from modules.bonds.data_sources import (
    parse_ecb_eur_curve_csv,
    parse_ecb_pl_10y_csv,
    parse_nbp_fx_json,
    parse_nbp_rates_xml,
    parse_us_treasury_csv,
)
from modules.bonds.validator import validate_snapshot


def test_parse_nbp_rates_xml() -> None:
    xml_sample = """<?xml version="1.0" encoding="utf-8"?>
    <stopy_procentowe>
      <tabela id="stopy_procentowe" obowiazuje_od="2026-11-05">
        <pozycja id="ref" nazwa="Stopa referencyjna" oprocentowanie="5,25"/>
        <pozycja id="lom" nazwa="Stopa lombardowa" oprocentowanie="5,75"/>
        <pozycja id="dep" nazwa="Stopa depozytowa" oprocentowanie="4,75"/>
      </tabela>
    </stopy_procentowe>
    """
    res = parse_nbp_rates_xml(xml_sample)
    assert res["status"] == "live"
    assert res["as_of_date"] == "2026-11-05"
    assert res["rates_pct"]["reference"] == pytest.approx(5.25)
    assert res["rates_pct"]["deposit"] == pytest.approx(4.75)


def test_parse_nbp_rates_xml_with_utf8_bom_and_pozycje_tag() -> None:
    raw_bytes = (
        b"\xef\xbb\xbf<?xml version=\"1.0\" encoding=\"utf-8\"?>"
        b"<stopy_procentowe>"
        b"<pozycje id=\"stopy_procentowe\" obowiazuje_od=\"2026-09-01\">"
        b"<pozycja id=\"ref\" oprocentowanie=\"5,50\"/>"
        b"</pozycje>"
        b"<pozycje id=\"stopy_procentowe\" obowiazuje_od=\"2026-11-05\">"
        b"<pozycja id=\"ref\" oprocentowanie=\"5,00\"/>"
        b"<pozycja id=\"dep\" oprocentowanie=\"4,50\"/>"
        b"</pozycje>"
        b"</stopy_procentowe>"
    )
    res = parse_nbp_rates_xml(raw_bytes)
    assert res["status"] == "live"
    assert res["as_of_date"] == "2026-11-05"
    assert res["rates_pct"]["reference"] == pytest.approx(5.00)
    assert res["rates_pct"]["deposit"] == pytest.approx(4.50)


def test_parse_nbp_fx_json() -> None:
    payload = [
        {
            "table": "A",
            "effectiveDate": "2026-12-18",
            "rates": [
                {"code": "EUR", "mid": 4.2850},
                {"code": "USD", "mid": 3.9910},
                {"code": "JPY", "mid": 0.0265},
            ],
        }
    ]
    res = parse_nbp_fx_json(payload)
    assert res["as_of_date"] == "2026-12-18"
    assert res["fx_pln"]["EUR"] == pytest.approx(4.2850)
    assert "JPY" not in res["fx_pln"]


def test_parse_ecb_curves_and_pl_10y() -> None:
    eur_csv = (
        "DATA_TYPE_FM,TIME_PERIOD,OBS_VALUE\n"
        "SR_3M,2026-12-18,2.40\n"
        "SR_6M,2026-12-18,2.35\n"
        "SR_1Y,2026-12-18,2.30\n"
        "SR_3Y,2026-12-18,2.25\n"
        "SR_5Y,2026-12-18,2.35\n"
        "SR_10Y,2026-12-18,2.55\n"
        "SR_30Y,2026-12-18,2.80\n"
    )
    eur = parse_ecb_eur_curve_csv(eur_csv)
    assert eur["status"] == "live"
    assert eur["yields_pct"]["10Y"] == pytest.approx(2.55)
    assert eur["yields_pct"]["3M"] == pytest.approx(2.40)

    pl_csv = (
        "TIME_PERIOD,OBS_VALUE\n"
        "2026-10,5.55\n"
        "2026-11,5.62\n"
    )
    pl = parse_ecb_pl_10y_csv(pl_csv)
    assert pl["as_of_date"] == "2026-11"
    assert pl["yield_10y_pct"] == pytest.approx(5.62)


def test_parse_us_treasury_csv() -> None:
    us_csv = (
        "Date,1 Mo,3 Mo,6 Mo,1 Yr,3 Yr,5 Yr,10 Yr,30 Yr\n"
        "12/17/2026,4.10,4.15,4.12,4.05,4.00,4.08,4.25,4.50\n"
        "12/18/2026,4.12,4.18,4.14,4.07,4.02,4.10,4.30,4.55\n"
    )
    us = parse_us_treasury_csv(us_csv)
    assert us["as_of_date"] == "2026-12-18"
    assert us["yields_pct"]["3M"] == pytest.approx(4.18)
    assert us["yields_pct"]["10Y"] == pytest.approx(4.30)


def test_quality_gate_computes_spreads_and_flags_bad_values() -> None:
    good_snapshot = {
        "nbp_rates": {"rates_pct": {"reference": 5.25}},
        "nbp_fx": {"fx_pln": {"EUR": 4.28, "USD": 4.01}},
        "ecb_pl_10y": {"yield_10y_pct": 5.60},
        "ecb_eur_curve": {"yields_pct": {"3M": 2.40, "10Y": 2.60}},
        "us_treasury_curve": {"yields_pct": {"3M": 4.10, "10Y": 4.30}},
        "mf_retail_offer": {
            "status": "VERIFIED",
            "effective_month": "2026-12",
            "bonds": [{"code": "TOS", "first_period_rate_pct": 5.95}],
        },
    }
    ok = validate_snapshot(good_snapshot, current_month="2026-12")
    assert ok.passed is True
    assert ok.warnings == ()
    assert ok.derived_spreads_bps["pl_10y_minus_eur_10y_bps"] == pytest.approx(300.0)
    assert ok.derived_spreads_bps["pl_10y_minus_us_10y_bps"] == pytest.approx(130.0)

    bad_snapshot = {**good_snapshot, "nbp_rates": {"rates_pct": {"reference": 99.0}}}
    bad = validate_snapshot(bad_snapshot, current_month="2026-12")
    assert bad.passed is False
    assert len(bad.errors) == 1