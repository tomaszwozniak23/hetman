"""Testy jednostkowe weryfikujace dokladnosc wzorow obligacyjnych HETMAN."""

from __future__ import annotations

from pathlib import Path
import pytest

from modules.bonds.catalog import BANK_DEBT_HIERARCHY, BOND_TYPES_CATALOG
from modules.bonds.exporter import export_comparison_csv, export_comparison_excel
from modules.bonds.math_engine import (
    BELKA_TAX_RATE,
    RetailBondSpec,
    analyze_cat_bond,
    analyze_convertible_bond,
    calculate_accrued_interest,
    calculate_after_tax_return,
    calculate_duration_convexity,
    calculate_real_return,
    calculate_ytc_or_ytp,
    calculate_ytm,
    simulate_retail_bond,
)


def test_fisher_real_return_exact() -> None:
    assert calculate_real_return(0.05, 0.05) == pytest.approx(0.0, abs=1e-12)
    assert calculate_real_return(0.06, 0.03) == pytest.approx((1.06 / 1.03) - 1.0, abs=1e-12)


def test_after_tax_no_tax_on_loss() -> None:
    assert calculate_after_tax_return(0.10, BELKA_TAX_RATE) == pytest.approx(0.081, abs=1e-12)
    assert calculate_after_tax_return(-0.05, BELKA_TAX_RATE) == pytest.approx(-0.05, abs=1e-12)


def test_retail_tos_annual_capitalization_belka_vs_ike() -> None:
    tos = RetailBondSpec(
        code="TOS",
        name="3-letnie staloprocentowe",
        maturity_years=3.0,
        rate_type="fixed",
        first_period_rate=0.06,
        payout_mode="annual_cap",
        early_redemption_fee_per_bond=1.0,
    )
    res_belka = simulate_retail_bond(tos, quantity=10, expected_cpi=0.03, tax_rate=0.19)
    res_ike = simulate_retail_bond(tos, quantity=10, expected_cpi=0.03, tax_rate=0.0)

    expected_gross = 1000.0 * (1.06 ** 3 - 1.0)  # 191.016
    assert res_belka.total_gross_interest == pytest.approx(expected_gross, abs=1e-6)
    assert res_belka.total_tax == pytest.approx(expected_gross * 0.19, abs=1e-6)
    assert res_belka.final_value == pytest.approx(1000.0 + expected_gross * 0.81, abs=1e-6)
    assert res_ike.final_value == pytest.approx(1000.0 + expected_gross, abs=1e-6)


def test_retail_coi_deflation_floor_and_annual_tax() -> None:
    coi = RetailBondSpec(
        code="COI",
        name="4-letnie indeksowane inflacja",
        maturity_years=4.0,
        rate_type="cpi",
        first_period_rate=0.06,
        margin=0.015,
        payout_mode="annual_payout",
        early_redemption_fee_per_bond=2.0,
    )
    # Rok 2 ma deflacje -2%, wiec do wzoru wchodzi 0% + 1.5% marzy
    res = simulate_retail_bond(coi, quantity=10, expected_cpi=[-0.02, 0.03, 0.04], tax_rate=0.19)
    assert res.total_gross_interest == pytest.approx(175.0, abs=1e-6)
    assert res.total_tax == pytest.approx(33.25, abs=1e-6)
    assert res.final_value == pytest.approx(1141.75, abs=1e-6)


def test_retail_edo_early_redemption_protects_principal() -> None:
    edo = RetailBondSpec(
        code="EDO",
        name="10-letnie emerytalne",
        maturity_years=10.0,
        rate_type="cpi",
        first_period_rate=0.06,
        margin=0.02,
        payout_mode="annual_cap",
        early_redemption_fee_per_bond=3.0,
    )
    # Po 3 miesiacach naroslo 15 zl odsetek, a oplata to 30 zl -> nie moze naruszyc 1000 zl kapitalu
    res = simulate_retail_bond(edo, quantity=10, holding_years=0.25, tax_rate=0.19)
    assert res.is_early_redemption is True
    assert res.early_redemption_fee_applied == pytest.approx(15.0, abs=1e-6)
    assert res.total_tax == pytest.approx(0.0, abs=1e-6)
    assert res.final_value == pytest.approx(1000.0, abs=1e-6)


def test_par_bond_ytm_duration_and_convexity() -> None:
    metrics = calculate_duration_convexity(
        clean_price=1000.0,
        nominal=1000.0,
        annual_coupon_rate=0.06,
        periods_remaining=3,
        freq=1,
        days_accrued=0,
        days_in_period=365,
    )
    assert metrics.ytm == pytest.approx(0.06, abs=1e-8)
    assert metrics.macaulay_duration == pytest.approx(2.83339267, abs=1e-6)
    assert metrics.modified_duration == pytest.approx(2.67301195, abs=1e-6)
    assert metrics.convexity == pytest.approx(9.891032, abs=1e-5)


def test_zero_coupon_bond_and_accrued_interest() -> None:
    ytm_zero = calculate_ytm(dirty_price=900.0, nominal=1000.0, annual_coupon_rate=0.0, periods_remaining=2, freq=1)
    assert ytm_zero == pytest.approx((1000.0 / 900.0) ** 0.5 - 1.0, abs=1e-8)

    ai = calculate_accrued_interest(nominal=1000.0, annual_coupon_rate=0.08, days_accrued=91, days_in_period=182, freq=2)
    assert ai == pytest.approx(20.0, abs=1e-8)


def test_yield_to_call_vs_ytm() -> None:
    # Obligacja notowana powyzej nominalu z opcja call za 2 lata po 1010 -> YTC nizsze niz YTM przy wyzszym kuponie
    ytc = calculate_ytc_or_ytp(
        dirty_price=1040.0,
        nominal=1000.0,
        annual_coupon_rate=0.08,
        periods_to_option=2,
        option_price=1010.0,
        freq=1,
    )
    assert 0.05 < ytc < 0.07


def test_convertible_and_cat_bond_formulas() -> None:
    conv = analyze_convertible_bond(
        nominal=1000.0,
        conversion_ratio=20.0,
        stock_price=45.0,
        bond_market_price=1050.0,
        straight_bond_floor=920.0,
    )
    assert conv.conversion_price == pytest.approx(50.0, abs=1e-8)
    assert conv.conversion_value == pytest.approx(900.0, abs=1e-8)
    assert conv.conversion_premium_pct == pytest.approx(150.0 / 900.0, abs=1e-8)
    assert conv.investment_premium_pct == pytest.approx(130.0 / 920.0, abs=1e-8)

    cat = analyze_cat_bond(
        nominal=1000.0,
        risk_free_rate=0.05,
        risk_spread=0.08,
        trigger_probability=0.03,
        loss_severity=1.0,
    )
    assert cat.total_coupon_rate == pytest.approx(0.13, abs=1e-8)
    assert cat.expected_loss_rate == pytest.approx(0.03, abs=1e-8)
    assert cat.expected_annual_return == pytest.approx(0.0961, abs=1e-8)
    assert cat.no_trigger_payoff == pytest.approx(1130.0, abs=1e-8)
    assert cat.trigger_payoff == pytest.approx(0.0, abs=1e-8)


def test_catalog_completeness_and_exports(tmp_path: Path) -> None:
    assert len(BOND_TYPES_CATALOG) == 9
    assert len(BANK_DEBT_HIERARCHY) == 5

    sample_summary = [
        {"Kod": "TOS", "Kapital_PLN": 1000.0, "Zysk_Netto_PLN": 154.72, "Realna_Stopa_Roczna": 0.0185}
    ]
    sample_schedule = [{"Okres": "Rok 1", "Oprocentowanie": 0.06, "Odsetki_Brutto": 60.0}]
    sample_assumptions = {"Inflacja_CPI": "3,5%", "Podatek": "Belka 19%"}

    csv_path = export_comparison_csv(sample_summary, tmp_path / "porownanie.csv")
    xlsx_path = export_comparison_excel(sample_summary, sample_schedule, sample_assumptions, tmp_path / "porownanie.xlsx")

    assert csv_path.exists()
    assert ";" in csv_path.read_text(encoding="utf-8-sig")
    assert xlsx_path.exists()