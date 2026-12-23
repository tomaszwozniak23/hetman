"""Pobiera oficjalne dane (NBP, ECB, UST, Bankier PL 3M-10Y, GPW Catalyst + BiznesRadar) i zapisuje snapshot."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .catalyst_fetcher import derive_pl_curve_from_treasuries, fetch_all_catalyst_bonds
from .data_sources import (
    fetch_ecb_eur_curve,
    fetch_ecb_pl_10y,
    fetch_nbp_fx,
    fetch_nbp_rates,
    fetch_us_treasury_curve,
    load_mf_retail_offer,
)
from .pl_market_live import (
    fetch_bankier_pl_curve,
    fetch_biznesradar_bonds,
    merge_catalyst_with_biznesradar,
)
from .validator import validate_snapshot


def _safe_fetch(name: str, fn: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    try:
        data = fn()
        tag = "LIVE" if data.get("status") in {"live", "partial", "LIVE_CATALYST"} else "INFO"
        extra = f" | serii: {data.get('total_count')}" if "total_count" in data else f" | data: {data.get('as_of_date')}"
        print(f"  [{tag}] {name:28s}{extra}")
        return data
    except Exception as exc:
        print(f"  [FAIL] {name:28s} | powod: {exc}")
        return {"status": "error", "error": str(exc), "as_of_date": None}


def build_snapshot(output_path: str | Path = "data/bonds_snapshot.json") -> dict[str, Any]:
    out = Path(output_path)
    prev_snapshot: dict[str, Any] = {}
    if out.exists():
        try:
            prev_snapshot = json.loads(out.read_text(encoding="utf-8"))
        except Exception:
            prev_snapshot = {}

    print("\n=== HETMAN: Pobieranie pelnych danych rynkowych PL i swiata ===")
    nbp_rates = _safe_fetch("NBP Stopy + Archiwum", fetch_nbp_rates)
    nbp_fx = _safe_fetch("NBP Kursy Walut (A)", fetch_nbp_fx)
    bankier_pl = _safe_fetch("Bankier PL (WIBOR + 2Y-10Y)", fetch_bankier_pl_curve)
    ecb_pl_10y = _safe_fetch("ECB PL 10Y (36m historia)", fetch_ecb_pl_10y)
    ecb_eur_curve = _safe_fetch("ECB EUR AAA (3M-10Y)", fetch_ecb_eur_curve)
    us_curve = _safe_fetch("US Treasury (3M-10Y)", fetch_us_treasury_curve)

    nbp_ref = (nbp_rates.get("rates_pct") or {}).get("reference")
    wibor_6m = (bankier_pl.get("yields_pct") or {}).get("6M") or (float(nbp_ref) + 0.25 if nbp_ref is not None else 4.0)

    catalyst_raw = _safe_fetch("GPW Catalyst (5 segmentow)", lambda: fetch_all_catalyst_bonds(wibor_ref_pct=float(wibor_6m)))
    if (catalyst_raw.get("total_count") or 0) < 10 and (prev_snapshot.get("catalyst_live", {}).get("total_count") or 0) >= 10:
        catalyst_raw = prev_snapshot["catalyst_live"]

    br_data = _safe_fetch("BiznesRadar (kupony/wykupy)", lambda: fetch_biznesradar_bonds(wibor_ref_pct=float(wibor_6m)))
    if br_data.get("headers"):
        print(f"         Kolumny BiznesRadar : {br_data['headers'][:10]}")

    merged_bonds = merge_catalyst_with_biznesradar(
        catalyst_raw.get("bonds") or [],
        br_data.get("bonds") or [],
    )
    known_cpns = sum(1 for b in merged_bonds if b.get("coupon_known"))
    print(f"  [LIVE] Polaczone obligacje PL       | razem: {len(merged_bonds)} | ze znanym kuponem: {known_cpns}")

    catalyst_live = {
        "status": "LIVE_CATALYST" if len(merged_bonds) >= 10 else "FALLBACK_DEMO",
        "fetched_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_name": "GPW Catalyst + BiznesRadar",
        "source_url": "https://gpwcatalyst.pl/notowania-obligacji",
        "total_count": len(merged_bonds),
        "known_coupons_count": known_cpns,
        "bonds": merged_bonds,
    }

    ecb_10y = ecb_pl_10y.get("yield_10y_pct")
    pl_curve = derive_pl_curve_from_treasuries(
        merged_bonds,
        nbp_ref_pct=nbp_ref,
        ecb_pl_10y_pct=ecb_10y,
        stooq_pl_yields=bankier_pl.get("yields_pct"),
    )
    print(f"  [LIVE] Polska Krzywa (komplet)      | {pl_curve['yields_pct']}")
    print(f"  [LIVE] Bankier historia tenorow     | { {k: len(v) for k, v in (bankier_pl.get('history') or {}).items()} }")

    snapshot: dict[str, Any] = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "nbp_rates": nbp_rates,
        "nbp_fx": nbp_fx,
        "stooq_pl_curve": bankier_pl,
        "pl_yield_curve": pl_curve,
        "ecb_pl_10y": ecb_pl_10y,
        "ecb_eur_curve": ecb_eur_curve,
        "us_treasury_curve": us_curve,
        "mf_retail_offer": load_mf_retail_offer(),
        "catalyst_live": catalyst_live,
    }

    report = validate_snapshot(snapshot)
    spreads = dict(report.derived_spreads_bps)
    pl_10y_best = (pl_curve.get("yields_pct") or {}).get("10Y") or ecb_10y
    eur_10y = (ecb_eur_curve.get("yields_pct") or {}).get("10Y")
    us_10y = (us_curve.get("yields_pct") or {}).get("10Y")
    if pl_10y_best is not None and eur_10y is not None:
        spreads["pl_10y_minus_eur_10y_bps"] = round((pl_10y_best - eur_10y) * 100.0, 1)
    if pl_10y_best is not None and us_10y is not None:
        spreads["pl_10y_minus_us_10y_bps"] = round((pl_10y_best - us_10y) * 100.0, 1)

    snapshot["quality_gate"] = {
        "passed": report.passed,
        "errors": list(report.errors),
        "warnings": list(report.warnings),
        "derived_spreads_bps": spreads,
    }

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n  [OK] Zapisano snapshot: {out}\n")
    return snapshot


if __name__ == "__main__":
    build_snapshot()