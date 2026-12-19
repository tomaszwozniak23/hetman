"""Punkt startowy: pobiera oficjalne dane, uruchamia Quality Gate i zapisuje snapshot."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .data_sources import (
    fetch_ecb_eur_curve,
    fetch_ecb_pl_10y,
    fetch_nbp_fx,
    fetch_nbp_rates,
    fetch_us_treasury_curve,
    load_mf_retail_offer,
)
from .validator import validate_snapshot


def _safe_fetch(name: str, fn: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    try:
        data = fn()
        print(f"  [LIVE] {name:24s} | data: {data.get('as_of_date')}")
        return data
    except Exception as exc:
        print(f"  [FAIL] {name:24s} | powod: {exc}")
        return {"status": "error", "error": str(exc), "as_of_date": None}


def build_snapshot(output_path: str | Path = "data/bonds_snapshot.json") -> dict[str, Any]:
    print("\n=== HETMAN: Pobieranie oficjalnych danych rynkowych ===")
    snapshot: dict[str, Any] = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "nbp_rates": _safe_fetch("NBP Stopy Procentowe", fetch_nbp_rates),
        "nbp_fx": _safe_fetch("NBP Kursy Walut (A)", fetch_nbp_fx),
        "ecb_pl_10y": _safe_fetch("ECB PL 10Y Benchmark", fetch_ecb_pl_10y),
        "ecb_eur_curve": _safe_fetch("ECB EUR AAA (3M-30Y)", fetch_ecb_eur_curve),
        "us_treasury_curve": _safe_fetch("US Treasury (3M-30Y)", fetch_us_treasury_curve),
        "mf_retail_offer": load_mf_retail_offer(),
    }

    report = validate_snapshot(snapshot)
    snapshot["quality_gate"] = {
        "passed": report.passed,
        "errors": list(report.errors),
        "warnings": list(report.warnings),
        "derived_spreads_bps": report.derived_spreads_bps,
    }

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== RAPORT JAKOSCI (QUALITY GATE) ===")
    print(f"  Status ogolny : {'PASS' if report.passed else 'FAIL'}")
    print(f"  Stopa ref NBP : {(snapshot['nbp_rates'].get('rates_pct') or {}).get('reference')}%")
    print(f"  PL 10Y (ECB)  : {snapshot['ecb_pl_10y'].get('yield_10y_pct')}%")
    print(f"  EUR 10Y (AAA) : {(snapshot['ecb_eur_curve'].get('yields_pct') or {}).get('10Y')}%")
    print(f"  US 10Y (UST)  : {(snapshot['us_treasury_curve'].get('yields_pct') or {}).get('10Y')}%")
    print(f"  Spread PL-EUR : {report.derived_spreads_bps['pl_10y_minus_eur_10y_bps']} bps")
    print(f"  Spread PL-US  : {report.derived_spreads_bps['pl_10y_minus_us_10y_bps']} bps")

    if report.errors:
        print("\n  BLEDY KRYTYCZNE:")
        for err in report.errors:
            print(f"   - {err}")
    if report.warnings:
        print("\n  OSTRZEZENIA:")
        for warn in report.warnings:
            print(f"   - {warn}")

    print(f"\n  Zapisano snapshot: {out}\n")
    return snapshot


if __name__ == "__main__":
    build_snapshot()