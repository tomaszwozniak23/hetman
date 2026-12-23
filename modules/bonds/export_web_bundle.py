"""Eksportuje kompletny pakiet danych obligacyjnych (z czysta krzywa PL 3M-10Y) do web/data/bonds_bundle.json."""

from __future__ import annotations

import json
from dataclasses import asdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from .catalog import BANK_DEBT_HIERARCHY, BOND_TYPES_CATALOG
from .catalyst_fetcher import derive_pl_curve_from_treasuries
from .data_sources import load_mf_retail_offer
from .run_snapshot import build_snapshot


def _apply_known_treasury_coupons(
    bonds: list[dict[str, Any]],
    *,
    wibor_6m: float = 4.0,
    ref_path: str | Path = "data/pl_treasury_coupons.json",
) -> int:
    path = Path(ref_path)
    if not path.exists():
        return 0
    ref_map = json.loads(path.read_text(encoding="utf-8")).get("series") or {}
    today = date.today()
    updated = 0
    for b in bonds:
        t = str(b.get("ticker", "")).upper()
        if t in ref_map:
            meta = ref_map[t]
            b["segment"] = "treasury_wholesale"
            b["coupon_type"] = meta["coupon_type"]
            b["coupon_known"] = True
            b["freq"] = int(meta.get("freq", 1))
            b["days_in_period"] = 365 if b["freq"] == 1 else 182
            if meta["coupon_type"] == "fixed":
                b["fixed_rate_pct"] = float(meta["fixed_rate_pct"])
            else:
                b["base_rate_name"] = "WIBOR 6M"
                b["base_rate_pct"] = wibor_6m
                b["margin_pct"] = float(meta.get("margin_pct", 0.0))
            if meta.get("maturity_date"):
                b["maturity_date"] = meta["maturity_date"]
                try:
                    md = date.fromisoformat(meta["maturity_date"])
                    yrs = max(0.25, (md - today).days / 365.25)
                    b["years_to_maturity"] = round(yrs, 2)
                    b["periods_remaining"] = max(1, int(round(yrs * b["freq"])))
                except Exception:
                    pass
            updated += 1
    return updated


def _sanitize_and_fill_pl_curve(raw_curve: dict[str, float | None]) -> tuple[dict[str, float | None], list[str]]:
    """Usuwa pojedyncze anomalie z nieplynnych serii i doszacowuje brakujace wezly 2Y/3Y/5Y."""
    order = [("3M", 0.25), ("6M", 0.5), ("1Y", 1.0), ("2Y", 2.0), ("3Y", 3.0), ("5Y", 5.0), ("10Y", 10.0)]
    cleaned = dict(raw_curve)

    y_short = cleaned.get("1Y") or cleaned.get("6M") or cleaned.get("3M")
    y_10y = cleaned.get("10Y")
    if y_short is not None and y_10y is not None:
        hi = max(y_short, y_10y) + 0.35
        lo = min(y_short, y_10y) - 0.50
        for mid_k in ("2Y", "3Y", "5Y"):
            v = cleaned.get(mid_k)
            if v is not None and (v > hi or v < lo):
                cleaned[mid_k] = None

    known_pts = [(yr, cleaned[k]) for k, yr in order if cleaned.get(k) is not None]
    estimated_keys: list[str] = []

    if len(known_pts) >= 2:
        for k, yr in order:
            if cleaned.get(k) is None:
                left = [p for p in known_pts if p[0] < yr]
                right = [p for p in known_pts if p[0] > yr]
                if left and right:
                    x0, y0 = left[-1]
                    x1, y1 = right[0]
                    val = y0 + (y1 - y0) * ((yr - x0) / (x1 - x0))
                    cleaned[k] = round(val, 2)
                    estimated_keys.append(k)

    return cleaned, estimated_keys


def export_web_bundle(
    *,
    snapshot_path: str | Path = "data/bonds_snapshot.json",
    mf_offer_path: str | Path = "data/mf_retail_offer.json",
    catalyst_path: str | Path = "data/catalyst_sample.json",
    output_path: str | Path = "web/data/bonds_bundle.json",
    refresh_live: bool = False,
) -> Path:
    snap_file = Path(snapshot_path)
    if refresh_live or not snap_file.exists():
        snapshot = build_snapshot(snap_file)
    else:
        snapshot = json.loads(snap_file.read_text(encoding="utf-8"))

    mf_offer = load_mf_retail_offer(mf_offer_path)
    sample_catalyst = json.loads(Path(catalyst_path).read_text(encoding="utf-8"))

    live_cat = snapshot.get("catalyst_live") or {}
    if live_cat.get("status") == "LIVE_CATALYST" and len(live_cat.get("bonds") or []) > 0:
        catalyst_payload = live_cat
    else:
        catalyst_payload = sample_catalyst

    nbp_ref = (snapshot.get("nbp_rates", {}).get("rates_pct") or {}).get("reference")
    ecb_10y = (snapshot.get("ecb_pl_10y") or {}).get("yield_10y_pct")
    pl_ext = snapshot.get("stooq_pl_curve") or {}
    wibor_6m = (pl_ext.get("yields_pct") or {}).get("6M") or (float(nbp_ref) + 0.2 if nbp_ref is not None else 4.0)

    catalyst_bonds = catalyst_payload.get("bonds") or []
    treas_enriched = _apply_known_treasury_coupons(catalyst_bonds, wibor_6m=float(wibor_6m))
    catalyst_payload["total_count"] = len(catalyst_bonds)
    catalyst_payload["known_coupons_count"] = sum(1 for bond in catalyst_bonds if bond.get("coupon_known"))

    pl_curve = derive_pl_curve_from_treasuries(
        catalyst_payload.get("bonds") or [],
        nbp_ref_pct=nbp_ref,
        ecb_pl_10y_pct=ecb_10y,
        stooq_pl_yields=pl_ext.get("yields_pct"),
    )
    sanitized_yields, est_keys = _sanitize_and_fill_pl_curve(pl_curve["yields_pct"])
    pl_curve["yields_pct"] = sanitized_yields
    pl_curve["estimated_tenors"] = est_keys

    clean_snapshot = {k: v for k, v in snapshot.items() if k != "catalyst_live"}
    clean_snapshot["pl_yield_curve"] = pl_curve

    pl_hist: dict[str, list[dict[str, Any]]] = dict(pl_ext.get("history") or {})
    if "3M" not in pl_hist and (snapshot.get("nbp_rates") or {}).get("history_ref"):
        pl_hist["3M"] = snapshot["nbp_rates"]["history_ref"]
    if "10Y" not in pl_hist and (snapshot.get("ecb_pl_10y") or {}).get("history"):
        pl_hist["10Y"] = snapshot["ecb_pl_10y"]["history"]

    history_bundle: dict[str, Any] = {
        "pl": pl_hist,
        "pl_3m": (snapshot.get("nbp_rates") or {}).get("history_ref") or [],
        "pl_10y": (snapshot.get("ecb_pl_10y") or {}).get("history") or [],
        "us": (snapshot.get("us_treasury_curve") or {}).get("history") or {},
        "eur": (snapshot.get("ecb_eur_curve") or {}).get("history") or {},
    }

    bundle: dict[str, Any] = {
        "bundle_generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "snapshot": clean_snapshot,
        "history": history_bundle,
        "mf_retail_offer": mf_offer,
        "catalyst": catalyst_payload,
        "catalog": [asdict(entry) for entry in BOND_TYPES_CATALOG],
        "bank_hierarchy": [asdict(tier) for tier in BANK_DEBT_HIERARCHY],
    }

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(bundle, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[OK] Wygenerowano {out} | Krzywa PL: {sanitized_yields} (szac: {est_keys}) | Wzbogacone SP: {treas_enriched}")
    return out


if __name__ == "__main__":
    export_web_bundle(refresh_live=False)