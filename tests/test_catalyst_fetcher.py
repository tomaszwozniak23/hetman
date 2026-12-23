"""Testy offline parsera tabel GPW Catalyst i wyznaczania polskiej krzywej rentownosci."""

from __future__ import annotations

from datetime import date
import pytest

from modules.bonds.catalyst_fetcher import derive_pl_curve_from_treasuries, parse_catalyst_html


def test_parse_catalyst_html_and_build_pl_curve() -> None:
    sample_html = """
    <html><body>
      <table>
        <thead>
          <tr>
            <th>Nazwa</th><th>Emitent</th><th>Kurs odniesienia</th>
            <th>Oprocentowanie</th><th>Data wykupu</th><th>Obrót</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><a href="/o-instrumentach-instrument?nazwa=PS0729">PS0729</a></td>
            <td>Skarb Państwa</td><td>98,50</td><td>5,00%</td><td>2029-07-25</td><td>1 250 000</td>
          </tr>
          <tr>
            <td><a href="/o-instrumentach-instrument?nazwa=DS1036">DS1036</a></td>
            <td>Skarb Państwa</td><td>97,20</td><td>5,75%</td><td>2036-10-25</td><td>3 400 000</td>
          </tr>
        </tbody>
      </table>
    </body></html>
    """
    rows = parse_catalyst_html(
        sample_html,
        default_segment="treasury_wholesale",
        source_url="https://gpwcatalyst.pl/notowania-obligacji-obligacje-skarbowe",
        reference_date=date(2026, 12, 19),
    )
    assert len(rows) == 2
    assert rows[0]["ticker"] == "PS0729"
    assert rows[0]["source_url"].endswith("nazwa=PS0729")
    assert rows[0]["clean_price_pct"] == pytest.approx(98.50)

    curve = derive_pl_curve_from_treasuries(rows, nbp_ref_pct=3.75, ecb_pl_10y_pct=6.18)
    assert curve["yields_pct"]["3M"] == pytest.approx(3.75)
    assert curve["yields_pct"]["3Y"] is not None
    assert curve["yields_pct"]["10Y"] is not None
    assert curve["yields_pct"]["30Y"] is None