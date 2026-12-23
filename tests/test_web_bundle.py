"""Test weryfikujacy poprawnosc eksportu pakietu danych dla przegladarki."""

from __future__ import annotations

import json
from pathlib import Path

from modules.bonds.export_web_bundle import export_web_bundle


def test_export_web_bundle_builds_valid_json(tmp_path: Path) -> None:
    fake_snap = tmp_path / "snap.json"
    fake_snap.write_text(
        json.dumps(
            {
                "generated_at_utc": "2026-12-19T20:00:00Z",
                "nbp_rates": {"rates_pct": {"reference": 3.75}, "as_of_date": "2026-11-06", "status": "live"},
                "nbp_fx": {"fx_pln": {"EUR": 4.25, "USD": 4.00}, "as_of_date": "2026-12-18", "status": "live"},
                "ecb_pl_10y": {"yield_10y_pct": 6.18, "as_of_date": "2026-11", "status": "live"},
                "ecb_eur_curve": {"yields_pct": {"3M": 2.1, "10Y": 3.21}, "as_of_date": "2026-12-17", "status": "live"},
                "us_treasury_curve": {"yields_pct": {"3M": 4.2, "10Y": 4.98}, "as_of_date": "2026-12-18", "status": "live"},
                "quality_gate": {"passed": True, "errors": [], "warnings": [], "derived_spreads_bps": {}},
            }
        ),
        encoding="utf-8",
    )

    out_bundle = tmp_path / "bonds_bundle.json"
    export_web_bundle(snapshot_path=fake_snap, output_path=out_bundle, refresh_live=False)

    data = json.loads(out_bundle.read_text(encoding="utf-8"))
    assert len(data["catalog"]) == 9
    assert len(data["bank_hierarchy"]) == 5
    assert len(data["mf_retail_offer"]["bonds"]) == 8
    assert len(data["catalyst"]["bonds"]) >= 5
    assert data["catalyst"]["known_coupons_count"] == sum(
        1 for bond in data["catalyst"]["bonds"] if bond.get("coupon_known")
    )