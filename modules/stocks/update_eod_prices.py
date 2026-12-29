"""
HETMAN — Automatyczne odswiezanie cen EOD GPW (web/data/stocks/*.json + stocks_bundle.json)
1) Pobiera najnowsze sesje z yfinance (batch) z fallbackiem na stooq.pl CSV.
2) Dopisuje nowe dni do history[] w web/data/stocks/{TICKER}.json.
3) Przelicza 1D/1W/1M/3M/1Y/YTD, RSI(14), EMA200, 52W, obroty 20D/30D oraz upside vs FV/Target.
"""
from __future__ import annotations

import csv
import io
import json
import math
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from modules.stocks import export_stocks_bundle as eb

ROOT = Path(__file__).resolve().parents[2]
WEB_DATA = ROOT / "web" / "data"
STOCKS_DIR = WEB_DATA / "stocks"
BUNDLE_PATH = WEB_DATA / "stocks_bundle.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
}


def _to_float(v: Any) -> float | None:
    try:
        x = float(v)
        return x if math.isfinite(x) else None
    except Exception:
        return None


def _fetch_yfinance_batch(tickers_map: dict[str, str]) -> dict[str, list[dict[str, Any]]]:
    """tickers_map: {GPW_TICKER: YF_SYMBOL (np. PKN.WA)}"""
    out: dict[str, list[dict[str, Any]]] = {}
    try:
        import yfinance as yf
    except ImportError:
        print("[INFO] Brak yfinance — uzywam fallbacku Stooq.")
        return out

    symbols = sorted(set(tickers_map.values()))
    rev_map: dict[str, list[str]] = {}
    for tk, sym in tickers_map.items():
        rev_map.setdefault(sym, []).append(tk)

    chunk_size = 45
    for i in range(0, len(symbols), chunk_size):
        chunk = symbols[i : i + chunk_size]
        try:
            df = yf.download(
                chunk,
                period="1mo",
                interval="1d",
                group_by="ticker",
                auto_adjust=False,
                progress=False,
                threads=True,
            )
        except Exception as err:
            print(f"[WARN] yfinance chunk {i}: {err}")
            continue
        if df is None or df.empty:
            continue

        multi = hasattr(df.columns, "levels") and len(df.columns.levels) > 1
        for sym in chunk:
            try:
                sub = df[sym] if multi else df
            except Exception:
                continue
            if sub is None or sub.empty:
                continue
            bars: list[dict[str, Any]] = []
            for dt_idx, row in sub.iterrows():
                cl = _to_float(row.get("Close"))
                if cl is None or cl <= 0:
                    continue
                op = _to_float(row.get("Open")) or cl
                hi = _to_float(row.get("High")) or max(op, cl)
                lo = _to_float(row.get("Low")) or min(op, cl)
                vol = _to_float(row.get("Volume")) or 0.0
                dt_s = dt_idx.strftime("%Y-%m-%d") if hasattr(dt_idx, "strftime") else str(dt_idx)[:10]
                bars.append({
                    "trade_date": dt_s,
                    "open": round(op, 4),
                    "high": round(hi, 4),
                    "low": round(lo, 4),
                    "close": round(cl, 4),
                    "volume": float(vol),
                    "turnover_pln": round(cl * vol, 2),
                })
            if bars:
                for tk in rev_map.get(sym, []):
                    out[tk] = bars
    return out


def _fetch_stooq_csv(tk: str) -> list[dict[str, Any]]:
    url = f"https://stooq.pl/q/d/l/?s={tk.lower()}&i=d"
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            txt = r.read().decode("utf-8", errors="replace")
    except Exception:
        return []
    if not txt or "Brak danych" in txt or len(txt) < 40:
        return []
    rows = list(csv.DictReader(io.StringIO(txt)))
    bars: list[dict[str, Any]] = []
    for row in rows[-25:]:
        dt_s = str(row.get("Data") or row.get("Date") or "")[:10]
        cl = _to_float(row.get("Zamkniecie") or row.get("Close"))
        if len(dt_s) != 10 or cl is None or cl <= 0:
            continue
        op = _to_float(row.get("Otwarcie") or row.get("Open")) or cl
        hi = _to_float(row.get("Najwyzszy") or row.get("High")) or max(op, cl)
        lo = _to_float(row.get("Najnizszy") or row.get("Low")) or min(op, cl)
        vol = _to_float(row.get("Wolumen") or row.get("Volume")) or 0.0
        bars.append({
            "trade_date": dt_s,
            "open": round(op, 4),
            "high": round(hi, 4),
            "low": round(lo, 4),
            "close": round(cl, 4),
            "volume": float(vol),
            "turnover_pln": round(cl * vol, 2),
        })
    return bars


def _ema_last(vals: list[float], p: int) -> float | None:
    if len(vals) < p:
        return None
    ema = sum(vals[:p]) / p
    k = 2.0 / (p + 1.0)
    for v in vals[p:]:
        ema = v * k + ema * (1.0 - k)
    return ema


def _rsi_last(vals: list[float], p: int = 14) -> float | None:
    if len(vals) < p + 2:
        return None
    gains, losses = [], []
    for i in range(1, len(vals)):
        d = vals[i] - vals[i - 1]
        gains.append(max(0.0, d))
        losses.append(max(0.0, -d))
    ag = sum(gains[:p]) / p
    al = sum(losses[:p]) / p
    for i in range(p, len(gains)):
        ag = (ag * (p - 1) + gains[i]) / p
        al = (al * (p - 1) + losses[i]) / p
    if al <= 1e-12:
        return 100.0
    rs = ag / al
    return round(100.0 - (100.0 / (1.0 + rs)), 2)


def _pct_change(cur: float, ref: float | None) -> float | None:
    if ref is None or ref <= 0:
        return None
    return round(((cur / ref) - 1.0) * 100.0, 2)


def main() -> None:
    if not BUNDLE_PATH.is_file():
        raise SystemExit(f"Brak {BUNDLE_PATH}")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    comps = bundle.get("companies") or []

    # Mapowanie GPW ticker -> symbol yfinance (.WA)
    yf_map: dict[str, str] = {}
    for c in comps:
        tk = str(c.get("ticker") or "").upper()
        if not tk:
            continue
        alias_tk = "EBP" if tk == "SPL" else str(c.get("current_ticker") or tk).upper()
        yf_sym = str(c.get("yf_ticker") or f"{alias_tk}.WA") if tk != "SPL" else "EBP.WA"
        if "." not in yf_sym:
            yf_sym = f"{yf_sym}.WA"
        yf_map[tk] = yf_sym

    print(f"[1/2] Pobieranie swiezych sesji EOD dla {len(yf_map)} spolek GPW (yfinance batch)...")
    fresh_map = _fetch_yfinance_batch(yf_map)
    missing = [tk for tk in yf_map if tk not in fresh_map]
    if missing:
        print(f"[1b/2] Fallback Stooq CSV dla {len(missing)} brakujacych spolek...")
        for tk in missing:
            bars = _fetch_stooq_csv(tk)
            if bars:
                fresh_map[tk] = bars
            time.sleep(0.15)

    updated_cnt = 0
    latest_global_date = ""

    for comp in comps:
        tk = str(comp.get("ticker") or "").upper()
        det_p = STOCKS_DIR / f"{tk}.json"
        if not det_p.is_file():
            continue
        new_bars = fresh_map.get(tk) or []
        if not new_bars:
            continue

        detail = json.loads(det_p.read_text(encoding="utf-8"))
        hist = detail.get("history") or []
        by_dt = {str(b.get("trade_date") or "")[:10]: b for b in hist if b.get("trade_date")}
        last_old = max(by_dt.keys()) if by_dt else ""
        added = 0
        for b in new_bars:
            dt_s = b["trade_date"]
            if dt_s > last_old or (dt_s == last_old and abs(float(by_dt[dt_s]["close"]) - b["close"]) > 1e-4):
                by_dt[dt_s] = b
                added += 1

        if added == 0:
            if last_old > latest_global_date:
                latest_global_date = last_old
            continue

        merged = [by_dt[k] for k in sorted(by_dt.keys())]
        detail["history"] = merged

        closes = [float(b["close"]) for b in merged if _to_float(b.get("close")) and float(b["close"]) > 0]
        if not closes:
            continue
        last_b = merged[-1]
        px = float(last_b["close"])
        dt_last = str(last_b["trade_date"])[:10]
        if dt_last > latest_global_date:
            latest_global_date = dt_last

        prev_cl = closes[-2] if len(closes) >= 2 else None
        ch_1d = _pct_change(px, prev_cl)
        ch_1w = _pct_change(px, closes[-6] if len(closes) >= 6 else None)
        ch_1m = _pct_change(px, closes[-22] if len(closes) >= 22 else None)
        ch_3m = _pct_change(px, closes[-64] if len(closes) >= 64 else None)
        ch_1y = _pct_change(px, closes[-252] if len(closes) >= 252 else closes[0])

        cur_yr = dt_last[:4]
        prev_yr_bars = [float(b["close"]) for b in merged if str(b.get("trade_date", ""))[:4] < cur_yr]
        ch_ytd = _pct_change(px, prev_yr_bars[-1] if prev_yr_bars else closes[0])

        vols30 = [float(b.get("volume") or 0.0) for b in merged[-30:]]
        turns20 = [float(b.get("turnover_pln") or (float(b["close"]) * float(b.get("volume") or 0.0))) for b in merged[-20:]]
        avg_v30 = round(sum(vols30) / max(1, len(vols30)), 0)
        avg_t20 = round(sum(turns20) / max(1, len(turns20)), 2)

        win252 = merged[-252:]
        hi52 = max(float(b.get("high") or b["close"]) for b in win252)
        lo52 = min(float(b.get("low") or b["close"]) for b in win252)
        pos52 = round(((px - lo52) / max(1e-6, hi52 - lo52)) * 100.0, 2)

        rsi14 = _rsi_last(closes, 14)
        ema200 = _ema_last(closes, 200)
        dist200 = round(((px / ema200) - 1.0) * 100.0, 2) if (ema200 and ema200 > 0) else None

        # Aktualizacja stocks_bundle.json
        comp["price"] = round(px, 2)
        comp["as_of_date"] = dt_last
        comp["change_1d_pct"] = ch_1d
        comp["perf_1d_pct"] = ch_1d
        comp["perf_1w_pct"] = ch_1w
        comp["perf_1m_pct"] = ch_1m
        comp["perf_3m_pct"] = ch_3m
        comp["perf_1y_pct"] = ch_1y
        comp["perf_ytd_pct"] = ch_ytd
        comp["avg_vol_30d"] = avg_v30
        comp["avg_turnover_20d"] = avg_t20
        comp["high_52w"] = round(hi52, 2)
        comp["low_52w"] = round(lo52, 2)
        comp["pos_52w_pct"] = pos52
        if rsi14 is not None:
            comp["rsi_14"] = rsi14
        if dist200 is not None:
            comp["dist_ema200_pct"] = dist200

        # Przeliczenie upside wzgledem nowego kursu (bez zmiany samej FV)
        fv_pro = _to_float(comp.get("fv_pro_12m"))
        if fv_pro is not None and fv_pro > 0:
            comp["upside_pro_pct"] = round(((fv_pro / px) - 1.0) * 100.0, 1)
        fv_std = _to_float(comp.get("fv_std_12m"))
        if fv_std is not None and fv_std > 0:
            comp["upside_std_pct"] = round(((fv_std / px) - 1.0) * 100.0, 1)
        tp = _to_float(comp.get("target_price"))
        if tp is not None and tp > 0:
            comp["target_upside_pct"] = round(((tp / px) - 1.0) * 100.0, 1)

        # Aktualizacja extended_metrics i serii technicznej w {tk}.json
        ext = detail.setdefault("extended_metrics", {})
        ext["day_open"] = round(float(last_b.get("open") or px), 2)
        ext["day_high"] = round(float(last_b.get("high") or px), 2)
        ext["day_low"] = round(float(last_b.get("low") or px), 2)
        ext["day_range_pct"] = round(((ext["day_high"] - ext["day_low"]) / max(1e-6, ext["day_low"])) * 100.0, 2)
        if prev_cl and prev_cl > 0:
            ext["gap_pct"] = round(((ext["day_open"] / prev_cl) - 1.0) * 100.0, 2)
        ext["price_x_volume"] = round(float(last_b.get("turnover_pln") or 0.0), 0)
        ext["avg_vol_30d"] = avg_v30
        ext["perf_1w_pct"] = ch_1w
        ext["perf_ytd_pct"] = ch_ytd

        detail["technical"] = eb._technical_analysis(merged, fv_pro)
        det_p.write_text(json.dumps(eb.sanitize_json(detail), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        updated_cnt += 1

    if updated_cnt > 0:
        bundle["generated_at_utc"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        if latest_global_date:
            bundle["as_of_date"] = latest_global_date
        BUNDLE_PATH.write_text(json.dumps(eb.sanitize_json(bundle), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"[OK] EOD odswiezone: zaktualizowano {updated_cnt}/{len(comps)} spolek. Najnowsza sesja: {latest_global_date or 'bez zmian'}")


if __name__ == "__main__":
    main()
