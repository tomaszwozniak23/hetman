"""Testy offline dla naprawy rowspan GPW oraz parserow BiznesRadar i Bankier."""

from __future__ import annotations

from datetime import date
import pytest

from modules.bonds.catalyst_fetcher import parse_catalyst_html
from modules.bonds.pl_market_live import (
    merge_catalyst_with_biznesradar,
    parse_bankier_wibor_html,
    parse_bankier_yield_page,
    parse_biznesradar_bonds_html,
)


def test_gpw_catalyst_rowspan_keeps_issuer_and_ticker_aligned() -> None:
    html = """
    <table>
      <tr><th>emitent</th><th>nazwa</th><th>segment</th><th>jednostka</th><th>kurs odniesienia**</th></tr>
      <tr><td rowspan="2">BGK</td><td>BGK1127</td><td>GPW ASO</td><td>1</td><td>100,00</td></tr>
      <tr><td>FPC0229</td><td>GPW RR</td><td>1</td><td>102,44</td></tr>
    </table>
    """
    rows = parse_catalyst_html(html, "treasury_wholesale", "https://gpwcatalyst.pl/", reference_date=date(2026, 12, 20))
    assert len(rows) == 2
    assert rows[1]["ticker"] == "FPC0229"
    assert rows[1]["issuer"] == "BGK"
    assert rows[1]["clean_price_pct"] == pytest.approx(102.44)


def test_biznesradar_parser_and_merge() -> None:
    br_html = """
    <table class="qTableFull">
      <tr><th>Profil</th><th>Kurs</th><th>Oprocentowanie</th><th>Data wykupu</th><th>Obrót</th></tr>
      <tr><td><a href="/notowania/ORL0730">ORL0730</a> (ORLEN)</td><td>100,50</td><td>6,45%</td><td>2030-07-25</td><td>450 000</td></tr>
      <tr><td><a href="/notowania/DS1034">DS1034</a> (SP)</td><td>97,60</td><td>5,75%</td><td>2034-10-25</td><td>2 100 000</td></tr>
    </table>
    """
    br_rows, hdrs = parse_biznesradar_bonds_html(br_html, wibor_ref_pct=4.0, reference_date=date(2026, 12, 20))
    assert len(br_rows) == 2
    assert br_rows[0]["coupon_known"] is True
    assert br_rows[0]["margin_pct"] == pytest.approx(2.45)

    cat_missing = [{"ticker": "ORL0730", "issuer": "ORLEN", "segment": "corporate", "coupon_known": False, "clean_price_pct": 100.0, "turnover_30d_pln": 0.0}]
    merged = merge_catalyst_with_biznesradar(cat_missing, br_rows)
    orl = next(x for x in merged if x["ticker"] == "ORL0730")
    assert orl["coupon_known"] is True
    assert orl["clean_price_pct"] == pytest.approx(100.50)
    assert any(x["ticker"] == "DS1034" for x in merged)


def test_bankier_wibor_and_yield_parsers() -> None:
    wibor_html = "<table><tr><td>WIBOR 3M</td><td>4,02%</td></tr><tr><td>WIBOR 6M</td><td>4,08%</td></tr></table>"
    w = parse_bankier_wibor_html(wibor_html)
    assert w["3M"] == pytest.approx(4.02)
    assert w["6M"] == pytest.approx(4.08)

    y_html = "<script>var data = [[1765756800000, 5.12], [1765843200000, 5.18], [1765929600000, 5.21], [1766016000000, 5.24], [1766102400000, 5.29]];</script>"
    val, hist = parse_bankier_yield_page(y_html)
    assert val == pytest.approx(5.29)
    assert len(hist) == 5