"""Uruchamia przykladowa analize porownawcza (MF + Catalyst) i generuje CSV oraz Excel."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from .catalyst import load_catalyst_json
from .comparator import ComparisonScenario, export_report_bundle, run_side_by_side_comparison
from .data_sources import load_mf_retail_offer


def main() -> None:
    mf_offer = load_mf_retail_offer("data/mf_retail_offer.json")
    catalyst_bonds = load_catalyst_json("data/catalyst_sample.json")

    # Jesli istnieje swiezy snapshot z NBP/ECB, uzywamy prawdziwej stopy NBP i PL 10Y
    nbp_ref = 3.75
    pl_10y = 6.18
    snap_path = Path("data/bonds_snapshot.json")
    if snap_path.exists():
        snap = json.loads(snap_path.read_text(encoding="utf-8"))
        ref_val = (snap.get("nbp_rates", {}).get("rates_pct") or {}).get("reference")
        pl_val = snap.get("ecb_pl_10y", {}).get("yield_10y_pct")
        if ref_val is not None:
            nbp_ref = float(ref_val)
        if pl_val is not None:
            pl_10y = float(pl_val)

    scenario = ComparisonScenario(
        investment_pln=10_000.0,
        holding_years=3.0,
        expected_cpi_pct=3.50,
        expected_nbp_rate_pct=nbp_ref,
        wibor_6m_pct=round(nbp_ref + 0.25, 2),
        account_type="Zwykly (Belka 19%)",
        benchmark_10y_pct=pl_10y,
    )

    report = run_side_by_side_comparison(
        scenario,
        mf_offer=mf_offer,
        retail_codes=["TOS", "COI", "EDO", "ROR"],
        catalyst_bonds=catalyst_bonds,
        reference_date=date(2026, 12, 19),
    )

    print("\n=== HETMAN: ANALIZA POROWNAWCZA OBLIGACJI (Horyzont: 3 lata, 10 000 PLN, Belka 19%) ===")
    header = f"{'Instrument':44s} | {'Netto/r':>7s} | {'Real/r':>7s} | {'ModDur':>6s} | {'Plynnosc':18s}"
    print(header)
    print("-" * len(header))
    for row in report.summary_rows:
        name = str(row["Instrument"])[:44]
        print(
            f"{name:44s} | "
            f"{row['Stopa_Roczna_Netto_Pct']:6.2f}% | "
            f"{row['Stopa_Realna_Roczna_Pct']:6.2f}% | "
            f"{row['Duration_Stopy_Lat']:6.2f} | "
            f"{str(row['Plynnosc']):18s}"
        )

    csv_path, xlsx_path = export_report_bundle(report)
    print(f"\n[OK] Zapisano eksport CSV   : {csv_path}")
    print(f"[OK] Zapisano eksport Excel : {xlsx_path}\n")


if __name__ == "__main__":
    main()