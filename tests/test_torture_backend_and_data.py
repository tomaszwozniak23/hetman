from __future__ import annotations

import ast
import json
import math
import re
import sqlite3
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
WEB_DATA = ROOT / "web" / "data"


def _strict_json_loads(path: Path) -> Any:
    def _reject_constant(val: str) -> Any:
        raise ValueError(f"Illegal non-RFC8259 JSON constant: {val}")

    return json.loads(path.read_text(encoding="utf-8"), parse_constant=_reject_constant)


def _is_fin(val: Any) -> bool:
    if val is None or isinstance(val, bool):
        return False
    try:
        return math.isfinite(float(val))
    except (TypeError, ValueError):
        return False


def _valid_iso_date(val: Any) -> bool:
    if not isinstance(val, str) or len(val) < 10:
        return False
    try:
        date.fromisoformat(val[:10])
        return True
    except ValueError:
        return False


def test_all_python_files_compile_and_no_hardcoded_machine_paths() -> None:
    drive_re = re.compile(r"^[A-Za-z]:[/\\]")
    issues: list[str] = []

    for folder in ("modules", "tests"):
        for pyf in sorted((ROOT / folder).rglob("*.py")):
            src = pyf.read_text(encoding="utf-8")
            try:
                tree = ast.parse(src, filename=str(pyf))
            except SyntaxError as exc:
                issues.append(f"{pyf.relative_to(ROOT)}: SyntaxError {exc}")
                continue

            if folder == "modules":
                for node in ast.walk(tree):
                    if isinstance(node, ast.Constant) and isinstance(node.value, str):
                        if drive_re.match(node.value.strip()):
                            issues.append(
                                f"{pyf.relative_to(ROOT)}:L{node.lineno} hardcoded drive path {node.value!r}"
                            )

    assert not issues, "Python AST / hardcoded path errors:\n" + "\n".join(issues)


def test_all_json_bundles_strict_rfc8259_no_nan_or_infinity() -> None:
    errors: list[str] = []
    json_files = sorted(WEB_DATA.rglob("*.json"))
    assert len(json_files) > 0, "Expected JSON bundles under web/data/"

    for jf in json_files:
        try:
            _strict_json_loads(jf)
        except Exception as exc:
            errors.append(f"{jf.relative_to(ROOT)}: {exc}")

    assert not errors, "Invalid JSON / NaN / Infinity tokens found:\n" + "\n".join(errors[:30])


def test_stocks_bundle_deep_financial_and_referential_invariants() -> None:
    bundle = _strict_json_loads(WEB_DATA / "stocks_bundle.json")
    companies = bundle.get("companies")
    assert isinstance(companies, list) and len(companies) >= 100

    seen_tickers: set[str] = set()
    issues: list[str] = []

    for c in companies:
        tkr = str(c.get("ticker") or "")
        if not tkr:
            issues.append("Company missing ticker")
            continue
        if tkr in seen_tickers:
            issues.append(f"Duplicate ticker in stocks_bundle.json: {tkr}")
        seen_tickers.add(tkr)

        active = c.get("active", 1) != 0 and c.get("active_listing", True) is not False
        price = c.get("price") if c.get("price") is not None else c.get("last_price")
        if active and (_is_fin(price) and float(price) <= 0):
            issues.append(f"{tkr}: active company has non-positive price={price}")

        as_of = c.get("as_of_date") or c.get("last_date")
        if as_of is not None and not _valid_iso_date(as_of):
            issues.append(f"{tkr}: invalid date {as_of!r}")

        rsi = c.get("rsi_14")
        if _is_fin(rsi) and not (0.0 <= float(rsi) <= 100.0):
            issues.append(f"{tkr}: rsi_14 out of [0,100]: {rsi}")

        atr_pct = c.get("atr_pct")
        if _is_fin(atr_pct) and float(atr_pct) < 0.0:
            issues.append(f"{tkr}: negative atr_pct={atr_pct}")

        bb_l, bb_m, bb_u = c.get("bb_lower"), c.get("bb_mid"), c.get("bb_upper")
        if _is_fin(bb_l) and _is_fin(bb_m) and _is_fin(bb_u):
            if not (float(bb_l) <= float(bb_m) + 1e-6 and float(bb_m) <= float(bb_u) + 1e-6):
                issues.append(f"{tkr}: broken Bollinger order {bb_l} / {bb_m} / {bb_u}")

        mos_l, mos_h = c.get("mos_low"), c.get("mos_high")
        if _is_fin(mos_l) and _is_fin(mos_h) and float(mos_l) > float(mos_h) + 1e-6:
            issues.append(f"{tkr}: mos_low ({mos_l}) > mos_high ({mos_h})")

        bear, base, bull = c.get("fv_3y_bear"), c.get("fv_3y_base"), c.get("fv_3y_bull")
        if _is_fin(bear) and _is_fin(base) and _is_fin(bull):
            if not (float(bear) <= float(base) + 1e-4 and float(base) <= float(bull) + 1e-4):
                issues.append(f"{tkr}: inverted 3Y scenarios bear={bear} base={base} bull={bull}")

        d_lo, d_hi = c.get("day_low"), c.get("day_high")
        if _is_fin(d_lo) and _is_fin(d_hi) and float(d_lo) > float(d_hi) + 1e-6:
            issues.append(f"{tkr}: day_low ({d_lo}) > day_high ({d_hi})")

        detail_file = c.get("detail_file")
        if detail_file:
            dp = WEB_DATA / detail_file
            if not dp.is_file():
                issues.append(f"{tkr}: missing detail_file {detail_file}")

    assert not issues, f"stocks_bundle.json invariant violations ({len(issues)}):\n" + "\n".join(issues[:30])


def test_etf_bundle_metadata_technicals_and_history_invariants() -> None:
    bundle = _strict_json_loads(WEB_DATA / "etf_bundle.json")
    etfs = bundle.get("etfs")
    assert isinstance(etfs, list) and len(etfs) >= 12

    issues: list[str] = []
    for e in etfs:
        tkr = str(e.get("ticker") or "")
        for req_field in ("distribution", "ter_pct", "mgmt_fee_pct", "currency", "ike_ikze_eligible"):
            if e.get(req_field) is None or e.get(req_field) == "":
                issues.append(f"{tkr}: missing required metadata field '{req_field}'")

        ter = e.get("ter_pct")
        mgmt = e.get("mgmt_fee_pct")
        if _is_fin(ter) and not (0.0 <= float(ter) <= 5.0):
            issues.append(f"{tkr}: unreasonable ter_pct={ter}")
        if _is_fin(mgmt) and _is_fin(ter) and float(mgmt) > float(ter) + 0.05:
            issues.append(f"{tkr}: mgmt_fee_pct ({mgmt}) > ter_pct ({ter})")

        rsi = e.get("rsi_14")
        if _is_fin(rsi) and not (0.0 <= float(rsi) <= 100.0):
            issues.append(f"{tkr}: rsi_14 out of [0,100]: {rsi}")

        mdd = e.get("max_drawdown_pct")
        if _is_fin(mdd) and float(mdd) > 0.01:
            issues.append(f"{tkr}: positive max_drawdown_pct={mdd}")

        vol = e.get("vol_annual_pct")
        if _is_fin(vol) and float(vol) < 0.0:
            issues.append(f"{tkr}: negative vol_annual_pct={vol}")

        hf = e.get("history_file")
        if not hf or not (WEB_DATA / hf).is_file():
            issues.append(f"{tkr}: missing history_file={hf}")
            continue

        hist_doc = _strict_json_loads(WEB_DATA / hf)
        hist = hist_doc.get("history") if isinstance(hist_doc, dict) else hist_doc
        if not isinstance(hist, list) or len(hist) < 20:
            issues.append(f"{tkr}: history too short ({len(hist) if isinstance(hist, list) else 'invalid'})")
            continue

        prev_dt = ""
        for row in hist[-200:]:
            dt = str(row.get("trade_date") or "")
            if not _valid_iso_date(dt) or (prev_dt and dt <= prev_dt):
                issues.append(f"{tkr}: non-chronological or invalid trade_date {dt} after {prev_dt}")
                break
            prev_dt = dt
            cl = row.get("close")
            lo = row.get("low")
            hi = row.get("high")
            if not _is_fin(cl) or float(cl) <= 0:
                issues.append(f"{tkr}@{dt}: invalid close={cl}")
                break
            if _is_fin(lo) and _is_fin(hi) and float(lo) > float(hi) + 1e-6:
                issues.append(f"{tkr}@{dt}: low ({lo}) > high ({hi})")
                break

    assert not issues, f"etf_bundle.json invariant violations ({len(issues)}):\n" + "\n".join(issues[:30])


def test_sample_sqlite_database_integrity_and_ohlc_rules() -> None:
    db = ROOT / "data" / "sample_hetman_lite" / "data" / "hetman_gpw.db"
    assert db.is_file(), "Missing sample SQLite database"

    with sqlite3.connect(f"{db.resolve().as_uri()}?mode=ro", uri=True) as con:
        chk = con.execute("PRAGMA integrity_check").fetchone()[0]
        assert chk == "ok", f"SQLite integrity_check failed: {chk}"

        cols = {r[1] for r in con.execute("PRAGMA table_info(eod_prices)").fetchall()}
        assert {"ticker", "trade_date", "close"}.issubset(cols)
        bad_close = con.execute("SELECT COUNT(*) FROM eod_prices WHERE close IS NULL OR close <= 0").fetchone()[0]
        assert bad_close == 0, f"Found {bad_close} non-positive/NULL closes in sample eod_prices"

        if {"low", "high"}.issubset(cols):
            bad_hl = con.execute(
                "SELECT COUNT(*) FROM eod_prices WHERE low IS NOT NULL AND high IS NOT NULL AND low > high"
            ).fetchone()[0]
            assert bad_hl == 0, f"Found {bad_hl} inverted low > high bars in sample eod_prices"
