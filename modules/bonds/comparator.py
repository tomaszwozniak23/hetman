"""Silnik analizy porownawczej obligacji (bok w bok) â€” HETMAN Terminal."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Sequence

from .catalyst import CatalystBondRecord, analyze_catalyst_bond
from .exporter import export_comparison_csv, export_comparison_excel
from .math_engine import (
    BELKA_TAX_RATE,
    RetailBondSpec,
    calculate_after_tax_return,
    calculate_real_return,
    simulate_retail_bond,
)


@dataclass(frozen=True)
class ComparisonScenario:
    investment_pln: float = 10_000.0
    holding_years: float = 3.0
    expected_cpi_pct: float = 3.50
    expected_nbp_rate_pct: float = 3.75
    wibor_6m_pct: float = 4.00
    account_type: str = "Zwykly (Belka 19%)"  # lub "IKE / IKZE (0%)"
    benchmark_10y_pct: float | None = 6.18

    @property
    def tax_rate(self) -> float:
        return 0.0 if "IKE" in self.account_type.upper() else BELKA_TAX_RATE


@dataclass(frozen=True)
class ComparisonReport:
    summary_rows: list[dict[str, Any]]
    schedule_rows: list[dict[str, Any]]
    assumptions: dict[str, Any]


def build_retail_specs_from_offer(mf_offer: dict[str, Any]) -> list[RetailBondSpec]:
    specs: list[RetailBondSpec] = []
    for item in mf_offer.get("bonds", []):
        specs.append(
            RetailBondSpec(
                code=item["code"],
                name=item["name"],
                maturity_years=float(item["maturity_years"]),
                rate_type=item["rate_type"],
                first_period_rate=float(item["first_period_rate_pct"]) / 100.0,
                margin=float(item.get("margin_pct", 0.0)) / 100.0,
                payout_mode=item["payout_mode"],
                early_redemption_fee_per_bond=float(item.get("early_redemption_fee_pln", 0.0)),
                nominal_per_bond=100.0,
            )
        )
    return specs


def run_side_by_side_comparison(
    scenario: ComparisonScenario,
    *,
    mf_offer: dict[str, Any] | None = None,
    retail_codes: Sequence[str] | None = None,
    catalyst_bonds: Sequence[CatalystBondRecord] = (),
    reference_date: date | None = None,
) -> ComparisonReport:
    """Porownuje wybrane obligacje detaliczne MF oraz rynkowe Catalyst przy wspolnych zalozeniach."""
    if scenario.investment_pln < 100.0:
        raise ValueError("Minimalna kwota porownania to 100 PLN.")

    summary_rows: list[dict[str, Any]] = []
    schedule_rows: list[dict[str, Any]] = []
    cpi_dec = scenario.expected_cpi_pct / 100.0
    nbp_dec = scenario.expected_nbp_rate_pct / 100.0
    tax = scenario.tax_rate

    # 1. Obligacje skarbowe detaliczne (MF)
    if mf_offer is not None:
        mf_status = mf_offer.get("status", "UNKNOWN")
        specs = build_retail_specs_from_offer(mf_offer)
        wanted = {c.upper() for c in retail_codes} if retail_codes else None
        qty = int(scenario.investment_pln // 100.0)

        for spec in specs:
            if wanted is not None and spec.code.upper() not in wanted:
                continue
            res = simulate_retail_bond(
                spec,
                quantity=qty,
                expected_cpi=cpi_dec,
                expected_nbp_rate=nbp_dec,
                holding_years=scenario.holding_years,
                tax_rate=tax,
            )
            uwaga = "Wczesniejszy wykup (z oplata)" if res.is_early_redemption else "Trzymane do wykupu"
            if mf_status != "VERIFIED":
                uwaga = f"{uwaga} | MF: {mf_status}"

            summary_rows.append(
                {
                    "Instrument": f"{spec.code} ({spec.name})",
                    "Segment": "Skarbowa detaliczna (MF)",
                    "Klasa_Bankowa": "N/A",
                    "Oprocentowanie_Biezace_Pct": round(spec.first_period_rate * 100.0, 2),
                    "Stopa_Roczna_Netto_Pct": round(res.nominal_annualized_return * 100.0, 2),
                    "Stopa_Realna_Roczna_Pct": round(res.real_annualized_return * 100.0, 2),
                    "Zysk_Netto_PLN": round(res.total_net_interest, 2),
                    "Wartosc_Koncowa_PLN": round(res.final_value, 2),
                    "Duration_Stopy_Lat": 0.0,
                    "Plynnosc": "Wykup MF (5 dni rob.)",
                    "Uwagi_Jakosciowe": uwaga,
                }
            )
            for row in res.schedule:
                schedule_rows.append(
                    {
                        "Instrument": spec.code,
                        "Okres": row.period_label,
                        "Oprocentowanie_Pct": round(row.annual_rate * 100.0, 2),
                        "Odsetki_Brutto_PLN": round(row.gross_interest, 2),
                        "Podatek_PLN": round(row.tax, 2),
                        "Odsetki_Netto_PLN": round(row.net_interest, 2),
                        "Kapital_Po_Okresie_PLN": round(row.ending_capital, 2),
                    }
                )

    # 2. Obligacje rynkowe (Catalyst: hurtowe, bankowe, listy zastawne, korporacyjne, komunalne)
    for bond in catalyst_bonds:
        analysis = analyze_catalyst_bond(
            bond,
            override_base_rate_pct=scenario.wibor_6m_pct if bond.coupon_type == "floating" else None,
            benchmark_yield_pct=scenario.benchmark_10y_pct,
            reference_date=reference_date,
        )
        # Uproszczony ekwiwalent rocznej stopy netto po podatku z YTW (Yield to Worst)
        ytw_dec = analysis.yield_to_worst_pct / 100.0
        net_annual_dec = calculate_after_tax_return(ytw_dec, tax)
        real_annual_dec = calculate_real_return(net_annual_dec, cpi_dec)

        # Liczba pelnych sztuk mozliwych do kupna po cenie brudnej
        units = int(scenario.investment_pln // analysis.dirty_price_pln)
        invested_pln = units * analysis.dirty_price_pln
        est_final_pln = invested_pln * ((1.0 + net_annual_dec) ** scenario.holding_years)
        est_net_profit_pln = est_final_pln - invested_pln

        notes_parts = [f"YTM: {analysis.ytm_pct:.2f}%"]
        if analysis.ytc_pct is not None:
            notes_parts.append(f"YTC: {analysis.ytc_pct:.2f}%")
        if analysis.liquidity.warning:
            notes_parts.append(analysis.liquidity.warning)
        if analysis.data_status != "LIVE":
            notes_parts.append(f"Status: {analysis.data_status}")

        summary_rows.append(
            {
                "Instrument": f"{analysis.ticker} â€” {analysis.issuer}",
                "Segment": analysis.segment,
                "Klasa_Bankowa": analysis.bank_tier,
                "Oprocentowanie_Biezace_Pct": round(analysis.current_coupon_pct, 2),
                "Stopa_Roczna_Netto_Pct": round(net_annual_dec * 100.0, 2),
                "Stopa_Realna_Roczna_Pct": round(real_annual_dec * 100.0, 2),
                "Zysk_Netto_PLN": round(est_net_profit_pln, 2),
                "Wartosc_Koncowa_PLN": round(est_final_pln, 2),
                "Duration_Stopy_Lat": round(analysis.interest_rate_mod_duration, 2),
                "Plynnosc": analysis.liquidity.grade,
                "Uwagi_Jakosciowe": " | ".join(notes_parts),
            }
        )

    summary_rows.sort(key=lambda r: r["Stopa_Realna_Roczna_Pct"], reverse=True)

    assumptions = {
        "Kwota_Inwestycji_PLN": scenario.investment_pln,
        "Horyzont_Lat": scenario.holding_years,
        "Oczekiwana_Inflacja_CPI_Pct": scenario.expected_cpi_pct,
        "Stopa_Referencyjna_NBP_Pct": scenario.expected_nbp_rate_pct,
        "Stawka_WIBOR_6M_Pct": scenario.wibor_6m_pct,
        "Typ_Rachunku": scenario.account_type,
        "Stawka_Podatku_Belki": f"{int(tax * 100)}%",
        "Wzor_Realny": "Wzor Fishera: (1 + r_netto) / (1 + CPI) - 1",
        "Wzor_Duration_FRN": "Zmiennokuponowe: czas do resetu kuponu; staly kupon: pelny Modified Duration",
    }

    return ComparisonReport(
        summary_rows=summary_rows,
        schedule_rows=schedule_rows,
        assumptions=assumptions,
    )


def export_report_bundle(
    report: ComparisonReport,
    output_dir: str | Path = "exports",
    base_name: str = "hetman_porownanie_obligacji",
) -> tuple[Path, Path]:
    """Zapisuje jednoczesnie polski plik CSV (UTF-8 BOM, ';') oraz 3-zakladkowy Excel (.xlsx)."""
    out = Path(output_dir)
    csv_path = export_comparison_csv(report.summary_rows, out / f"{base_name}.csv")
    xlsx_path = export_comparison_excel(
        report.summary_rows,
        report.schedule_rows,
        report.assumptions,
        out / f"{base_name}.xlsx",
    )
    return csv_path, xlsx_path