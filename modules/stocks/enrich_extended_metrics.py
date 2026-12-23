"""Wzbogaca stocks_bundle.json, web/data/stocks/*.json oraz etf_bundle.json o pelny zestaw wskaznikow."""
from __future__ import annotations

import argparse
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
STOCKS_BUNDLE = ROOT / "web" / "data" / "stocks_bundle.json"
STOCKS_DIR = ROOT / "web" / "data" / "stocks"
ETF_BUNDLE = ROOT / "web" / "data" / "etf_bundle.json"
ETFS_DIR = ROOT / "web" / "data" / "etfs"
PORTFOLIO_BUNDLE = ROOT / "web" / "data" / "portfolio_bundle.json"
YF_CACHE_PATH = ROOT / "data" / "yf_extended_cache.json"

RATING_PL = {
    "strong_buy": "Mocne kupuj",
    "buy": "Kupuj",
    "outperform": "Przeważaj",
    "hold": "Trzymaj",
    "underperform": "Niedoważaj",
    "sell": "Sprzedaj",
    "strong_sell": "Mocne sprzedaj",
}


def is_fin(v: Any) -> bool:
    if v is None or isinstance(v, bool):
        return False
    try:
        return math.isfinite(float(v))
    except (TypeError, ValueError):
        return False


def num(v: Any) -> float | None:
    return float(v) if is_fin(v) else None


def r2(v: Any, digits: int = 2) -> float | None:
    f = num(v)
    return round(f, digits) if f is not None else None


def safe_div(a: Any, b: Any, scale: float = 1.0) -> float | None:
    fa, fb = num(a), num(b)
    if fa is None or fb is None or abs(fb) < 1e-12:
        return None
    return (fa / fb) * scale


def sanitize(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: sanitize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize(v) for v in obj]
    if isinstance(obj, (np.floating, float)):
        return None if not math.isfinite(float(obj)) else float(obj)
    if isinstance(obj, (np.integer, int)) and not isinstance(obj, bool):
        return int(obj)
    return obj


def load_wig20_returns() -> dict[str, float]:
    if not PORTFOLIO_BUNDLE.exists():
        return {}
    pb = json.loads(PORTFOLIO_BUNDLE.read_text(encoding="utf-8"))
    wig = (pb.get("benchmarks") or {}).get("WIG20") or {}
    dates = wig.get("dates") or []
    closes = wig.get("closes") or wig.get("values") or []
    rets = wig.get("returns") or []
    out: dict[str, float] = {}
    if len(dates) == len(rets) and len(rets) > 10:
        for d, r in zip(dates, rets):
            if is_fin(r):
                out[str(d)[:10]] = float(r)
    elif len(dates) == len(closes) and len(closes) > 10:
        for i in range(1, len(dates)):
            p0, p1 = num(closes[i - 1]), num(closes[i])
            if p0 and p1 and p0 > 0:
                out[str(dates[i])[:10]] = (p1 / p0) - 1.0
    return out


def compute_ohlcv_metrics(history: list[dict[str, Any]], wig20_rets: dict[str, float]) -> dict[str, Any]:
    if not history or len(history) < 3:
        return {}
    rows = [r for r in history if is_fin(r.get("close"))]
    if len(rows) < 3:
        return {}
    dates = [str(r.get("trade_date") or r.get("date") or "")[:10] for r in rows]
    o = np.array([num(r.get("open")) or float(r["close"]) for r in rows], dtype=float)
    h = np.array([num(r.get("high")) or float(r["close"]) for r in rows], dtype=float)
    l = np.array([num(r.get("low")) or float(r["close"]) for r in rows], dtype=float)
    c = np.array([float(r["close"]) for r in rows], dtype=float)
    v = np.array([num(r.get("volume")) or 0.0 for r in rows], dtype=float)
    t = np.array([num(r.get("turnover_pln")) or (c[i] * v[i]) for i, r in enumerate(rows)], dtype=float)
    n = len(c)

    last_c, prev_c = c[-1], c[-2]
    last_o, last_h, last_l, last_v = o[-1], h[-1], l[-1], v[-1]
    gap_pct = ((last_o / prev_c) - 1.0) * 100.0 if prev_c > 0 else None
    day_range_pct = ((last_h - last_l) / last_l) * 100.0 if last_l > 0 else None
    price_x_volume = t[-1] if t[-1] > 0 else (last_c * last_v)

    def perf_back(k: int) -> float | None:
        if n > k and c[-1 - k] > 0:
            return ((last_c / c[-1 - k]) - 1.0) * 100.0
        return None

    # YTD
    last_yr = dates[-1][:4]
    prev_yr_idx = [i for i, d in enumerate(dates) if d[:4] < last_yr]
    perf_ytd = ((last_c / c[prev_yr_idx[-1]]) - 1.0) * 100.0 if prev_yr_idx and c[prev_yr_idx[-1]] > 0 else None

    # Daily returns, Volatility, Beta vs WIG20
    rets = np.diff(c) / np.where(c[:-1] > 0, c[:-1], np.nan)
    valid_rets = rets[-252:][np.isfinite(rets[-252:])]
    vol_ann = float(np.std(valid_rets, ddof=1) * math.sqrt(252) * 100.0) if len(valid_rets) >= 20 else None

    beta = None
    if wig20_rets:
        pair_a, pair_b = [], []
        for i in range(max(1, n - 252), n):
            br = wig20_rets.get(dates[i])
            ar = rets[i - 1]
            if br is not None and math.isfinite(ar):
                pair_a.append(ar)
                pair_b.append(br)
        if len(pair_a) >= 40:
            vb = float(np.var(pair_b, ddof=1))
            if vb > 1e-12:
                beta = float(np.cov(pair_a, pair_b, ddof=1)[0, 1] / vb)

    # Aroon (25)
    aroon_up = aroon_down = aroon_osc = None
    if n >= 26:
        w_h = h[-26:]
        w_l = l[-26:]
        days_since_hi = 25 - int(np.argmax(w_h))
        days_since_lo = 25 - int(np.argmin(w_l))
        aroon_up = ((25 - days_since_hi) / 25.0) * 100.0
        aroon_down = ((25 - days_since_lo) / 25.0) * 100.0
        aroon_osc = aroon_up - aroon_down

    # ADR & ADR% (14)
    adr_14 = adr_pct_14 = None
    if n >= 14:
        adr_14 = float(np.mean(h[-14:] - l[-14:]))
        ratios = np.where(l[-14:] > 0, h[-14:] / l[-14:], np.nan)
        if np.all(np.isfinite(ratios)):
            adr_pct_14 = float((np.mean(ratios) - 1.0) * 100.0)

    # SMA & EMA helpers
    s_close = pd.Series(c)
    sma_map = {p: (float(s_close.rolling(p).mean().iloc[-1]) if n >= p else None) for p in (10, 20, 50, 100, 200)}
    ema_map = {p: (float(s_close.ewm(span=p, adjust=False).mean().iloc[-1]) if n >= p else None) for p in (10, 20, 50, 100, 200)}

    # Bollinger Bands (20, 2)
    bb_upper = bb_mid = bb_lower = bb_pct_b = bb_width_pct = None
    if n >= 20:
        bb_mid = float(np.mean(c[-20:]))
        bb_sd = float(np.std(c[-20:], ddof=0))
        bb_upper = bb_mid + 2.0 * bb_sd
        bb_lower = bb_mid - 2.0 * bb_sd
        if bb_upper > bb_lower:
            bb_pct_b = ((last_c - bb_lower) / (bb_upper - bb_lower)) * 100.0
        if bb_mid > 0:
            bb_width_pct = ((bb_upper - bb_lower) / bb_mid) * 100.0

    # RSI (14) Wilder + Stochastic RSI (14, 14, 3)
    delta = s_close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    rsi_ser = 100.0 - (100.0 / (1.0 + rs))
    rsi_ser = rsi_ser.fillna(100.0).where(avg_loss.notna())
    rsi_14 = num(rsi_ser.iloc[-1]) if n >= 15 else None

    stoch_rsi_k = stoch_rsi_d = None
    if n >= 32:
        rmin = rsi_ser.rolling(14).min()
        rmax = rsi_ser.rolling(14).max()
        srsi = ((rsi_ser - rmin) / (rmax - rmin).replace(0, np.nan)) * 100.0
        k_ser = srsi.rolling(3).mean()
        d_ser = k_ser.rolling(3).mean()
        stoch_rsi_k = num(k_ser.iloc[-1])
        stoch_rsi_d = num(d_ser.iloc[-1])

    # MFI (14)
    mfi_14 = None
    if n >= 15 and np.sum(v[-14:]) > 0:
        tp = (h + l + c) / 3.0
        rmf = tp * v
        pos_mf = np.where(np.diff(tp) > 0, rmf[1:], 0.0)
        neg_mf = np.where(np.diff(tp) < 0, rmf[1:], 0.0)
        p_sum = float(np.sum(pos_mf[-14:]))
        n_sum = float(np.sum(neg_mf[-14:]))
        if n_sum == 0 and p_sum > 0:
            mfi_14 = 100.0
        elif n_sum > 0:
            mfi_14 = 100.0 - (100.0 / (1.0 + (p_sum / n_sum)))

    # Momentum (10) & MACD Hist
    mom_10 = float(last_c - c[-11]) if n >= 11 else None
    mom_10_pct = ((last_c / c[-11]) - 1.0) * 100.0 if n >= 11 and c[-11] > 0 else None
    macd_hist = None
    if n >= 35:
        ema12 = s_close.ewm(span=12, adjust=False).mean()
        ema26 = s_close.ewm(span=26, adjust=False).mean()
        macd = ema12 - ema26
        sig = macd.ewm(span=9, adjust=False).mean()
        macd_hist = num((macd - sig).iloc[-1])

    def score_to_label(score: float | None) -> str | None:
        if score is None:
            return None
        if score >= 0.5:
            return "Mocne kupuj"
        if score >= 0.12:
            return "Kupuj"
        if score <= -0.5:
            return "Mocne sprzedaj"
        if score <= -0.12:
            return "Sprzedaj"
        return "Neutralne"

    # Oscillator Rating
    osc_votes = []
    if rsi_14 is not None:
        osc_votes.append(1 if rsi_14 < 30 else (-1 if rsi_14 > 70 else 0))
    if stoch_rsi_k is not None:
        osc_votes.append(1 if stoch_rsi_k < 20 else (-1 if stoch_rsi_k > 80 else 0))
    if mfi_14 is not None:
        osc_votes.append(1 if mfi_14 < 20 else (-1 if mfi_14 > 80 else 0))
    if mom_10 is not None:
        osc_votes.append(1 if mom_10 > 0 else (-1 if mom_10 < 0 else 0))
    if aroon_osc is not None:
        osc_votes.append(1 if aroon_osc > 50 else (-1 if aroon_osc < -50 else 0))
    if macd_hist is not None:
        osc_votes.append(1 if macd_hist > 0 else (-1 if macd_hist < 0 else 0))
    osc_score = float(np.mean(osc_votes)) if osc_votes else None

    # Moving Average Rating
    ma_votes = []
    for p in (10, 20, 50, 100, 200):
        for mval in (sma_map[p], ema_map[p]):
            if mval is not None:
                ma_votes.append(1 if last_c > mval else (-1 if last_c < mval else 0))
    ma_score = float(np.mean(ma_votes)) if ma_votes else None

    return {
        "day_open": r2(last_o),
        "day_high": r2(last_h),
        "day_low": r2(last_l),
        "day_range_pct": r2(day_range_pct),
        "gap_pct": r2(gap_pct),
        "price_x_volume": r2(price_x_volume, 0),
        "avg_vol_30d": r2(float(np.mean(v[-30:])), 0) if n >= 5 else None,
        "perf_1w_pct": r2(perf_back(5)),
        "perf_ytd_pct": r2(perf_ytd),
        "volatility_ann_pct": r2(vol_ann),
        "beta": r2(beta),
        "aroon_up": r2(aroon_up, 1),
        "aroon_down": r2(aroon_down, 1),
        "aroon_osc": r2(aroon_osc, 1),
        "adr_14": r2(adr_14),
        "adr_pct_14": r2(adr_pct_14),
        "bb_upper": r2(bb_upper),
        "bb_mid": r2(bb_mid),
        "bb_lower": r2(bb_lower),
        "bb_pct_b": r2(bb_pct_b, 1),
        "bb_width_pct": r2(bb_width_pct),
        "stoch_rsi_k": r2(stoch_rsi_k, 1),
        "stoch_rsi_d": r2(stoch_rsi_d, 1),
        "sma_20": r2(sma_map[20]),
        "sma_50": r2(sma_map[50]),
        "sma_200": r2(sma_map[200]),
        "rsi_14": r2(rsi_14, 1),
        "mfi_14": r2(mfi_14, 1),
        "momentum_10": r2(mom_10),
        "momentum_10_pct": r2(mom_10_pct),
        "oscillator_score": r2(osc_score),
        "oscillator_rating": score_to_label(osc_score),
        "ma_score": r2(ma_score),
        "ma_rating": score_to_label(ma_score),
        "first_history_date": dates[0],
    }


def _stmt_val(df: Any, candidates: list[str], col_idx: int = 0) -> float | None:
    if df is None or getattr(df, "empty", True):
        return None
    if df.shape[1] <= col_idx:
        return None
    idx_map = {str(k).strip().lower(): k for k in df.index}
    for name in candidates:
        key = idx_map.get(name.lower())
        if key is not None:
            v = df.loc[key].iloc[col_idx]
            if is_fin(v):
                return float(v)
    return None


def fetch_yf_single(yf_symbol: str) -> dict[str, Any]:
    import yfinance as yf  # type: ignore

    tk = yf.Ticker(yf_symbol)
    info = {}
    try:
        info = tk.info or {}
    except Exception:
        info = {}

    out: dict[str, Any] = {
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "yf_symbol": yf_symbol,
        "target_price": num(info.get("targetMeanPrice")),
        "target_median": num(info.get("targetMedianPrice")),
        "target_high": num(info.get("targetHighPrice")),
        "target_low": num(info.get("targetLowPrice")),
        "analyst_count": int(info["numberOfAnalystOpinions"]) if is_fin(info.get("numberOfAnalystOpinions")) else None,
        "analyst_rating_key": info.get("recommendationKey"),
        "analyst_rating_mean": num(info.get("recommendationMean")),
        "float_shares": num(info.get("floatShares")),
        "shares_outstanding": num(info.get("sharesOutstanding")),
        "held_pct_insiders": num(info.get("heldPercentInsiders")),
        "employees": int(info["fullTimeEmployees"]) if is_fin(info.get("fullTimeEmployees")) else None,
        "beta_yf": num(info.get("beta")),
        "first_trade_ms": num(info.get("firstTradeDateMilliseconds") or info.get("firstTradeDateEpochUtc")),
        "pre_market_price": num(info.get("preMarketPrice")),
        "pre_market_change_pct": num(info.get("preMarketChangePercent")),
        "post_market_price": num(info.get("postMarketPrice")),
        "post_market_change_pct": num(info.get("postMarketChangePercent")),
    }

    # Rekomendacje / zmiany ocen BM (upgrades_downgrades + recommendations_summary)
    recs: list[dict[str, Any]] = []
    try:
        ud = tk.upgrades_downgrades
        if ud is not None and not ud.empty:
            for dt_idx, row in ud.head(15).iterrows():
                recs.append({
                    "date": str(dt_idx)[:10],
                    "institution": str(row.get("Firm") or "Dom maklerski"),
                    "rating": str(row.get("ToGrade") or row.get("Action") or ""),
                    "from_rating": str(row.get("FromGrade") or ""),
                    "target_price": num(row.get("currentPriceTarget")),
                    "source": "Yahoo Finance",
                })
    except Exception:
        pass
    out["recommendations"] = recs

    # Rozklad glosow analitykow (strongBuy / buy / hold / sell / strongSell)
    try:
        rs = tk.recommendations_summary
        if rs is not None and not rs.empty:
            r0 = rs.iloc[0]
            out["rec_summary"] = {
                "strong_buy": int(r0.get("strongBuy", 0) or 0),
                "buy": int(r0.get("buy", 0) or 0),
                "hold": int(r0.get("hold", 0) or 0),
                "sell": int(r0.get("sell", 0) or 0),
                "strong_sell": int(r0.get("strongSell", 0) or 0),
            }
    except Exception:
        pass

    # Sprawozdania (w PLN -> przeliczamy na mln PLN, dzielac przez 1e6)
    try:
        inc = tk.income_stmt
        bs = tk.balance_sheet
        cf = tk.cashflow
        for prefix, col in (("cur", 0), ("prev", 1)):
            out[f"{prefix}_total_revenue_mln"] = safe_div(_stmt_val(inc, ["Total Revenue", "Operating Revenue"], col), 1e6)
            out[f"{prefix}_cost_of_sales_mln"] = safe_div(_stmt_val(inc, ["Cost Of Revenue", "Reconciled Cost Of Revenue"], col), 1e6)
            out[f"{prefix}_gross_profit_mln"] = safe_div(_stmt_val(inc, ["Gross Profit"], col), 1e6)
            out[f"{prefix}_rd_mln"] = safe_div(_stmt_val(inc, ["Research And Development"], col), 1e6)
            out[f"{prefix}_ebit_mln"] = safe_div(_stmt_val(inc, ["Operating Income", "EBIT"], col), 1e6)
            out[f"{prefix}_ebitda_mln"] = safe_div(_stmt_val(inc, ["EBITDA", "Normalized EBITDA"], col), 1e6)
            out[f"{prefix}_interest_exp_mln"] = safe_div(_stmt_val(inc, ["Interest Expense", "Interest Expense Non Operating"], col), 1e6)
            out[f"{prefix}_net_income_mln"] = safe_div(_stmt_val(inc, ["Net Income", "Net Income Common Stockholders"], col), 1e6)
            out[f"{prefix}_eps_basic"] = _stmt_val(inc, ["Basic EPS"], col)
            out[f"{prefix}_eps_diluted"] = _stmt_val(inc, ["Diluted EPS"], col)

            out[f"{prefix}_total_assets_mln"] = safe_div(_stmt_val(bs, ["Total Assets"], col), 1e6)
            out[f"{prefix}_current_assets_mln"] = safe_div(_stmt_val(bs, ["Current Assets", "Total Current Assets"], col), 1e6)
            out[f"{prefix}_cash_st_mln"] = safe_div(_stmt_val(bs, ["Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents"], col), 1e6)
            out[f"{prefix}_inventory_mln"] = safe_div(_stmt_val(bs, ["Inventory"], col), 1e6)
            out[f"{prefix}_goodwill_mln"] = safe_div(_stmt_val(bs, ["Goodwill", "Goodwill And Other Intangible Assets"], col), 1e6)
            out[f"{prefix}_current_liab_mln"] = safe_div(_stmt_val(bs, ["Current Liabilities", "Total Current Liabilities"], col), 1e6)
            out[f"{prefix}_total_liab_mln"] = safe_div(_stmt_val(bs, ["Total Liabilities Net Minority Interest", "Total Liabilities"], col), 1e6)
            out[f"{prefix}_total_debt_mln"] = safe_div(_stmt_val(bs, ["Total Debt"], col), 1e6)
            out[f"{prefix}_long_term_debt_mln"] = safe_div(_stmt_val(bs, ["Long Term Debt"], col), 1e6)
            out[f"{prefix}_total_equity_mln"] = safe_div(_stmt_val(bs, ["Stockholders Equity", "Common Stock Equity", "Total Equity Gross Minority Interest"], col), 1e6)
            out[f"{prefix}_retained_earnings_mln"] = safe_div(_stmt_val(bs, ["Retained Earnings"], col), 1e6)
            out[f"{prefix}_shares_mln"] = safe_div(_stmt_val(bs, ["Ordinary Shares Number", "Share Issued"], col), 1e6)

            out[f"{prefix}_cfo_mln"] = safe_div(_stmt_val(cf, ["Operating Cash Flow"], col), 1e6)
            out[f"{prefix}_cfi_mln"] = safe_div(_stmt_val(cf, ["Investing Cash Flow"], col), 1e6)
            out[f"{prefix}_cff_mln"] = safe_div(_stmt_val(cf, ["Financing Cash Flow"], col), 1e6)
            out[f"{prefix}_fcf_mln"] = safe_div(_stmt_val(cf, ["Free Cash Flow"], col), 1e6)
    except Exception:
        pass
    return sanitize(out)


def compute_fundamental_extensions(comp: dict[str, Any], detail: dict[str, Any], yf_rec: dict[str, Any]) -> dict[str, Any]:
    pit = detail.get("fundamentals_pit") or {}
    fy = pit.get("fy") or []
    ttm_list = pit.get("ttm") or []
    ttm = ttm_list[-1] if isinstance(ttm_list, list) and ttm_list else (ttm_list if isinstance(ttm_list, dict) else {})
    fy_cur = fy[-1] if len(fy) >= 1 else {}
    fy_prev = fy[-2] if len(fy) >= 2 else {}
    fy_old3 = fy[-4] if len(fy) >= 4 else (fy[0] if len(fy) >= 3 else {})
    prof = detail.get("company_profile") or {}
    is_fin_sector = bool((detail.get("payload") or {}).get("is_financial")) or str(comp.get("sector_16") or "").lower() in ("banki", "ubezpieczenia", "finanse")

    def pick(*vals: Any) -> float | None:
        for x in vals:
            fx = num(x)
            if fx is not None:
                return fx
        return None

    price = num(comp.get("price"))
    mcap = num(comp.get("mcap_mln"))
    shares_mln = pick(comp.get("shares_mln"), ttm.get("shares_mln"), fy_cur.get("shares_mln"), yf_rec.get("cur_shares_mln"))

    # RZiS / CF / Bilans (mln PLN)
    total_rev = pick(ttm.get("revenue"), fy_cur.get("revenue"), yf_rec.get("cur_total_revenue_mln"))
    prev_rev = pick(fy_prev.get("revenue"), yf_rec.get("prev_total_revenue_mln"))
    net_rev = total_rev
    cost_of_sales = pick(yf_rec.get("cur_cost_of_sales_mln"))
    gross_profit = pick(yf_rec.get("cur_gross_profit_mln"), (total_rev - cost_of_sales) if (total_rev is not None and cost_of_sales is not None) else None)
    rd_exp = pick(yf_rec.get("cur_rd_mln"))
    ebit = pick(ttm.get("ebit"), fy_cur.get("ebit"), yf_rec.get("cur_ebit_mln"))
    prev_ebit = pick(fy_prev.get("ebit"), yf_rec.get("prev_ebit_mln"))
    ebitda = pick(ttm.get("ebitda"), fy_cur.get("ebitda"), yf_rec.get("cur_ebitda_mln"))
    prev_ebitda = pick(fy_prev.get("ebitda"), yf_rec.get("prev_ebitda_mln"))
    net_inc = pick(ttm.get("net_income"), fy_cur.get("net_income"), yf_rec.get("cur_net_income_mln"))
    prev_net_inc = pick(fy_prev.get("net_income"), yf_rec.get("prev_net_income_mln"))
    eps_basic = pick(ttm.get("eps"), fy_cur.get("eps"), yf_rec.get("cur_eps_basic"), safe_div(net_inc, shares_mln))
    prev_eps = pick(fy_prev.get("eps"), yf_rec.get("prev_eps_basic"))
    eps_diluted = pick(yf_rec.get("cur_eps_diluted"), eps_basic)
    dps = pick(comp.get("dps"), ttm.get("dps"), fy_cur.get("dps"))

    cfo = pick(ttm.get("cfo"), fy_cur.get("cfo"), yf_rec.get("cur_cfo_mln"))
    cfi = pick(yf_rec.get("cur_cfi_mln"))
    cff = pick(yf_rec.get("cur_cff_mln"))
    fcf = pick(comp.get("fcf_ttm_mln"), ttm.get("fcf"), fy_cur.get("fcf"), yf_rec.get("cur_fcf_mln"))
    prev_fcf = pick(fy_prev.get("fcf"), yf_rec.get("prev_fcf_mln"))

    cash = pick(ttm.get("cash"), fy_cur.get("cash"), yf_rec.get("cur_cash_st_mln"))
    total_debt = pick(ttm.get("total_debt"), fy_cur.get("total_debt"), yf_rec.get("cur_total_debt_mln"))
    net_debt = (total_debt - cash) if (total_debt is not None and cash is not None) else None
    equity = pick(ttm.get("equity"), fy_cur.get("equity"), yf_rec.get("cur_total_equity_mln"))
    goodwill = pick(yf_rec.get("cur_goodwill_mln"))
    total_assets = pick(yf_rec.get("cur_total_assets_mln"))
    prev_assets = pick(yf_rec.get("prev_total_assets_mln"))
    curr_assets = pick(yf_rec.get("cur_current_assets_mln"))
    prev_curr_assets = pick(yf_rec.get("prev_current_assets_mln"))
    curr_liab = pick(yf_rec.get("cur_current_liab_mln"))
    prev_curr_liab = pick(yf_rec.get("prev_current_liab_mln"))
    inventory = pick(yf_rec.get("cur_inventory_mln"))
    total_liab = pick(yf_rec.get("cur_total_liab_mln"), (total_assets - equity) if (total_assets is not None and equity is not None) else None)
    interest_exp = pick(yf_rec.get("cur_interest_exp_mln"))
    retained_earn = pick(yf_rec.get("cur_retained_earnings_mln"))

    # Estymacje konserwatywne (jesli brak forward z feedu: projekcja na bazie tempa wzrostu, z capem +/-25%)
    rev_g = pick(comp.get("rev_growth_yoy_pct"), safe_div((total_rev - prev_rev) if (total_rev is not None and prev_rev) else None, abs(prev_rev) if prev_rev else None, 100.0))
    g_clamped = max(-0.20, min(0.25, (rev_g or 0.0) / 100.0))
    cost_of_sales_est = (cost_of_sales * (1.0 + g_clamped)) if cost_of_sales is not None else None
    fcf_est = (fcf * (1.0 + g_clamped)) if fcf is not None else None
    dcf_value = pick(comp.get("fv_pro_12m"), comp.get("fv_std_12m"))

    # Wycena
    ev_mln = (mcap + net_debt) if (mcap is not None and net_debt is not None) else mcap
    earnings_yield = safe_div(100.0, comp.get("pe")) if (num(comp.get("pe")) and float(comp["pe"]) > 0) else safe_div(net_inc, mcap, 100.0)
    ev_mcap_ratio_pct = safe_div(ev_mln, mcap, 100.0)
    nwc = (curr_assets - curr_liab) if (curr_assets is not None and curr_liab is not None) else None
    price_to_nwc = safe_div(mcap, nwc) if (nwc is not None and nwc > 0) else None
    price_to_sales = safe_div(mcap, total_rev) if (total_rev is not None and total_rev > 0) else None
    ev_sales = safe_div(ev_mln, total_rev) if (total_rev is not None and total_rev > 0) else None
    ev_fcf = safe_div(ev_mln, fcf) if (fcf is not None and fcf > 0) else None

    # Wzrost
    def yoy(cur_v: float | None, prev_v: float | None) -> float | None:
        if cur_v is None or prev_v is None or abs(prev_v) < 1e-6:
            return None
        return ((cur_v - prev_v) / abs(prev_v)) * 100.0

    rev_cagr_3y = None
    old_rev = num(fy_old3.get("revenue"))
    if total_rev and old_rev and total_rev > 0 and old_rev > 0 and len(fy) >= 3:
        yrs = max(1, len(fy) - 1)
        rev_cagr_3y = (((total_rev / old_rev) ** (1.0 / yrs)) - 1.0) * 100.0

    # Marze, plynnosc, zadluzenie, rentownosc
    gross_margin_pct = safe_div(gross_profit, total_rev, 100.0)
    ebitda_margin_pct = safe_div(ebitda, total_rev, 100.0)
    ebit_margin_pct = pick(comp.get("ebit_margin_pct"), safe_div(ebit, total_rev, 100.0))
    net_margin_pct = safe_div(net_inc, total_rev, 100.0)
    bvps = pick(ttm.get("bvps"), fy_cur.get("bvps"), safe_div(equity, shares_mln))
    asset_to_equity = safe_div(total_assets, equity) if (equity is not None and equity > 0) else None
    cash_ratio = safe_div(cash, curr_liab) if (curr_liab is not None and curr_liab > 0) else None
    current_ratio = safe_div(curr_assets, curr_liab) if (curr_liab is not None and curr_liab > 0) else None
    quick_ratio = safe_div((curr_assets - (inventory or 0.0)) if curr_assets is not None else None, curr_liab) if (curr_liab is not None and curr_liab > 0) else None
    debt_to_assets = safe_div(total_debt, total_assets) if (total_assets is not None and total_assets > 0) else None
    debt_to_ebitda = safe_div(total_debt, ebitda) if (ebitda is not None and ebitda > 0) else None
    ebitda_interest_cov = safe_div(ebitda, abs(interest_exp)) if (interest_exp is not None and abs(interest_exp) > 1e-6) else None
    total_debt_to_cap_pct = safe_div(total_debt, (total_debt + equity) if (total_debt is not None and equity is not None and (total_debt + equity) > 0) else None, 100.0)

    roa_pct = safe_div(net_inc, total_assets, 100.0)
    cap_employed = (total_assets - curr_liab) if (total_assets is not None and curr_liab is not None) else ((total_debt or 0.0) + equity if equity is not None else None)
    roce_pct = safe_div(ebit, cap_employed, 100.0) if (cap_employed is not None and cap_employed > 0) else None
    inv_capital = ((total_debt or 0.0) + equity - (cash or 0.0)) if equity is not None else None
    roic_pct = safe_div((ebit * 0.81) if ebit is not None else None, inv_capital, 100.0) if (inv_capital is not None and inv_capital > 0) else None

    employees = pick(yf_rec.get("employees"), prof.get("full_time_employees"))
    rev_per_emp_k = safe_div(total_rev * 1000.0 if total_rev is not None else None, employees) if (employees and employees > 0) else None

    # Piotroski F-Score (0-9, liczony na bazie dostepnych kryteriow, min. 5 kryteriow aby byl miarodajny)
    f_pts = 0
    f_checked = 0
    if net_inc is not None:
        f_checked += 1
        f_pts += int(net_inc > 0)
    if cfo is not None:
        f_checked += 1
        f_pts += int(cfo > 0)
    if net_inc is not None and cfo is not None:
        f_checked += 1
        f_pts += int(cfo > net_inc)
    if roa_pct is not None and prev_net_inc is not None and prev_assets and prev_assets > 0:
        prev_roa = (prev_net_inc / prev_assets) * 100.0
        f_checked += 1
        f_pts += int(roa_pct > prev_roa)
    elif net_inc is not None and prev_net_inc is not None:
        f_checked += 1
        f_pts += int(net_inc > prev_net_inc)
    cur_ltd = pick(yf_rec.get("cur_long_term_debt_mln"), total_debt)
    prev_ltd = pick(yf_rec.get("prev_long_term_debt_mln"), fy_prev.get("total_debt"))
    if cur_ltd is not None and prev_ltd is not None:
        f_checked += 1
        if total_assets and prev_assets and total_assets > 0 and prev_assets > 0:
            f_pts += int((cur_ltd / total_assets) <= (prev_ltd / prev_assets))
        else:
            f_pts += int(cur_ltd <= prev_ltd)
    if current_ratio is not None and prev_curr_assets is not None and prev_curr_liab and prev_curr_liab > 0:
        f_checked += 1
        f_pts += int(current_ratio > (prev_curr_assets / prev_curr_liab))
    prev_sh = pick(fy_prev.get("shares_mln"), yf_rec.get("prev_shares_mln"))
    if shares_mln is not None and prev_sh is not None:
        f_checked += 1
        f_pts += int(shares_mln <= prev_sh * 1.005)
    prev_gp = num(yf_rec.get("prev_gross_profit_mln"))
    if gross_margin_pct is not None and prev_gp is not None and prev_rev and prev_rev > 0:
        f_checked += 1
        f_pts += int(gross_margin_pct > (prev_gp / prev_rev) * 100.0)
    elif ebit_margin_pct is not None and prev_ebit is not None and prev_rev and prev_rev > 0:
        f_checked += 1
        f_pts += int(ebit_margin_pct > (prev_ebit / prev_rev) * 100.0)
    if total_rev is not None and prev_rev is not None and total_assets and prev_assets and total_assets > 0 and prev_assets > 0:
        f_checked += 1
        f_pts += int((total_rev / total_assets) > (prev_rev / prev_assets))
    piotroski = int(round(f_pts * (9.0 / f_checked))) if f_checked >= 5 else None

    # Altman Z-Score i Zmijewski X-Score (wylacznie dla spolek niefinansowych z bilansem)
    altman_z = None
    zmijewski_x = None
    if not is_fin_sector and total_assets and total_assets > 0 and total_liab and total_liab > 0:
        if nwc is not None and ebit is not None and mcap is not None and total_rev is not None:
            re_val = retained_earn if retained_earn is not None else (equity * 0.5 if equity is not None else 0.0)
            altman_z = (
                1.2 * (nwc / total_assets)
                + 1.4 * (re_val / total_assets)
                + 3.3 * (ebit / total_assets)
                + 0.6 * (mcap / total_liab)
                + 1.0 * (total_rev / total_assets)
            )
        if net_inc is not None and current_ratio is not None:
            zmijewski_x = -4.336 - 4.513 * (net_inc / total_assets) + 5.679 * (total_liab / total_assets) + 0.004 * current_ratio

    # Informacje: Free Float %, IPO, Target Price i Analyst Rating
    free_float_pct = None
    if is_fin(yf_rec.get("float_shares")) and is_fin(yf_rec.get("shares_outstanding")) and float(yf_rec["shares_outstanding"]) > 0:
        free_float_pct = max(0.0, min(100.0, (float(yf_rec["float_shares"]) / float(yf_rec["shares_outstanding"])) * 100.0))
    else:
        ins = num(yf_rec.get("held_pct_insiders"))
        if ins is None:
            for mh in (prof.get("major_holders") or []):
                if str(mh.get("label", "")).lower() == "insiderspercentheld":
                    ins = num(mh.get("value"))
                    break
        if ins is not None:
            ins_pct = ins * 100.0 if ins <= 1.0 else ins
            free_float_pct = max(0.0, min(100.0, 100.0 - ins_pct))

    ipo_date = None
    ft = num(yf_rec.get("first_trade_ms"))
    if ft is not None and ft > 0:
        ts_sec = ft / 1000.0 if ft > 1e11 else ft
        try:
            ipo_date = datetime.fromtimestamp(ts_sec, tz=timezone.utc).strftime("%Y-%m-%d")
        except Exception:
            ipo_date = None

    # Rekomendacje BM (polaczenie lokalnych z profile + yfinance)
    local_recs = prof.get("recommendations") if isinstance(prof.get("recommendations"), list) else []
    yf_recs = yf_rec.get("recommendations") if isinstance(yf_rec.get("recommendations"), list) else []
    all_recs = local_recs or yf_recs
    target_price = pick(yf_rec.get("target_price"))
    if target_price is None and all_recs:
        tps = [num(r.get("target_price")) for r in all_recs if num(r.get("target_price"))]
        if tps:
            target_price = float(np.mean(tps))
    target_upside_pct = safe_div((target_price - price) if (target_price is not None and price) else None, price, 100.0)
    raw_rkey = str(yf_rec.get("analyst_rating_key") or "").lower().strip()
    analyst_rating = RATING_PL.get(raw_rkey)
    if not analyst_rating and target_upside_pct is not None:
        analyst_rating = "Kupuj" if target_upside_pct >= 12 else ("Sprzedaj" if target_upside_pct <= -10 else "Trzymaj")

    return {
        "target_price": r2(target_price),
        "target_upside_pct": r2(target_upside_pct),
        "analyst_rating": analyst_rating,
        "analyst_count": yf_rec.get("analyst_count"),
        "free_float_pct": r2(free_float_pct, 1),
        "ipo_date": ipo_date,
        "pre_market_price": r2(yf_rec.get("pre_market_price")),
        "pre_market_gap_pct": r2(yf_rec.get("pre_market_change_pct")),
        "post_market_price": r2(yf_rec.get("post_market_price")),
        "post_market_gap_pct": r2(yf_rec.get("post_market_change_pct")),
        "eps_basic": r2(eps_basic),
        "eps_diluted": r2(eps_diluted),
        "cost_of_sales_mln": r2(cost_of_sales),
        "cost_of_sales_est_mln": r2(cost_of_sales_est),
        "gross_profit_mln": r2(gross_profit),
        "total_revenue_mln": r2(total_rev),
        "net_revenue_mln": r2(net_rev),
        "operating_income_mln": r2(ebit),
        "ebitda_mln": r2(ebitda),
        "net_income_mln": r2(net_inc),
        "rd_expense_mln": r2(rd_exp),
        "cfo_mln": r2(cfo),
        "cfi_mln": r2(cfi),
        "cff_mln": r2(cff),
        "fcf_mln": r2(fcf),
        "fcf_est_mln": r2(fcf_est),
        "dcf_value": r2(dcf_value),
        "cash_short_term_mln": r2(cash),
        "goodwill_mln": r2(goodwill),
        "net_debt_mln": r2(net_debt),
        "total_debt_mln": r2(total_debt),
        "total_equity_mln": r2(equity),
        "total_liabilities_mln": r2(total_liab),
        "earnings_yield_pct": r2(earnings_yield),
        "ev_mln": r2(ev_mln),
        "ev_mcap_ratio_pct": r2(ev_mcap_ratio_pct, 1),
        "ev_sales": r2(ev_sales),
        "ev_fcf": r2(ev_fcf),
        "price_to_nwc": r2(price_to_nwc),
        "price_to_sales": r2(price_to_sales),
        "ebitda_growth_yoy_pct": r2(yoy(ebitda, prev_ebitda)),
        "ebit_growth_yoy_pct": r2(yoy(ebit, prev_ebit)),
        "eps_growth_yoy_pct": r2(yoy(eps_basic, prev_eps)),
        "fcf_growth_yoy_pct": r2(yoy(fcf, prev_fcf)),
        "rev_cagr_3y_pct": r2(rev_cagr_3y),
        "altman_z_score": r2(altman_z),
        "asset_to_equity": r2(asset_to_equity),
        "bvps": r2(bvps),
        "cash_ratio": r2(cash_ratio),
        "current_ratio": r2(current_ratio),
        "quick_ratio": r2(quick_ratio),
        "debt_to_assets": r2(debt_to_assets),
        "debt_to_ebitda": r2(debt_to_ebitda),
        "ebitda_interest_coverage": r2(ebitda_interest_cov),
        "gross_margin_pct": r2(gross_margin_pct),
        "ebitda_margin_pct": r2(ebitda_margin_pct),
        "net_margin_pct": r2(net_margin_pct),
        "employees": int(employees) if employees is not None else None,
        "revenue_per_employee_k": r2(rev_per_emp_k, 1),
        "piotroski_f_score": piotroski,
        "roa_pct": r2(roa_pct),
        "roce_pct": r2(roce_pct),
        "roic_pct": r2(roic_pct),
        "zmijewski_score": r2(zmijewski_x),
        "total_debt_to_capital_pct": r2(total_debt_to_cap_pct),
        "broker_recs_count": len(all_recs),
        "_yf_recs": yf_recs,
        "_rec_summary": yf_rec.get("rec_summary"),
        "_target_high": r2(yf_rec.get("target_high")),
        "_target_low": r2(yf_rec.get("target_low")),
        "_target_median": r2(yf_rec.get("target_median")),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sync-yf", action="store_true", help="Dociagnij rekomendacje, target price i pelny bilans z yfinance (z lokalnym cache)")
    parser.add_argument("--limit", type=int, default=0, help="Opcjonalny limit spolek do pobrania w --sync-yf (0 = wszystkie)")
    parser.add_argument("--refresh-days", type=int, default=7, help="Odswiezaj cache starszy niz N dni")
    args = parser.parse_args()

    wig20_rets = load_wig20_returns()
    yf_cache: dict[str, Any] = json.loads(YF_CACHE_PATH.read_text(encoding="utf-8")) if YF_CACHE_PATH.exists() else {}

    sb = json.loads(STOCKS_BUNDLE.read_text(encoding="utf-8"))
    companies = sb.get("companies") or []

    if args.sync_yf:
        today = datetime.now(timezone.utc).date()
        targets = companies[: args.limit] if args.limit > 0 else companies
        fetched = 0
        for idx, comp in enumerate(targets, 1):
            tk = comp["ticker"]
            yf_sym = comp.get("yf_ticker") or f"{tk}.WA"
            prev = yf_cache.get(tk) or {}
            if prev.get("fetched_at"):
                try:
                    age = (today - datetime.strptime(prev["fetched_at"], "%Y-%m-%d").date()).days
                    if age < args.refresh_days:
                        continue
                except Exception:
                    pass
            try:
                yf_cache[tk] = fetch_yf_single(yf_sym)
                fetched += 1
                if fetched % 10 == 0 or idx == len(targets):
                    YF_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
                    YF_CACHE_PATH.write_text(json.dumps(sanitize(yf_cache), ensure_ascii=False), encoding="utf-8")
                    print(f"  [yfinance] {idx}/{len(targets)} ({tk}) -> zapisano cache ({fetched} pobranych)")
                time.sleep(0.25)
            except Exception as exc:
                print(f"  [warn] {tk} ({yf_sym}): {exc}")
        YF_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        YF_CACHE_PATH.write_text(json.dumps(sanitize(yf_cache), ensure_ascii=False), encoding="utf-8")

    # 1. Wzbogacenie 140 spolek (stocks_bundle.json + web/data/stocks/{TICKER}.json)
    enriched_stocks = 0
    recs_populated = 0
    for comp in companies:
        tk = comp["ticker"]
        det_path = STOCKS_DIR / f"{tk}.json"
        detail = json.loads(det_path.read_text(encoding="utf-8")) if det_path.exists() else {}
        yf_rec = yf_cache.get(tk) or {}

        tech_ext = compute_ohlcv_metrics(detail.get("history") or [], wig20_rets)
        fund_ext = compute_fundamental_extensions(comp, detail, yf_rec)

        yf_recs = fund_ext.pop("_yf_recs", [])
        rec_summary = fund_ext.pop("_rec_summary", None)
        t_high = fund_ext.pop("_target_high", None)
        t_low = fund_ext.pop("_target_low", None)
        t_med = fund_ext.pop("_target_median", None)

        if not fund_ext.get("ipo_date") and tech_ext.get("first_history_date"):
            fund_ext["ipo_date"] = tech_ext["first_history_date"]
        if fund_ext.get("beta") is None and tech_ext.get("beta") is None and is_fin(yf_rec.get("beta_yf")):
            tech_ext["beta"] = r2(yf_rec.get("beta_yf"))

        merged = {**tech_ext, **fund_ext}
        for k, v in merged.items():
            if v is not None or k not in comp:
                comp[k] = v

        # Zapisz rowniez rekomendacje i pelne extended_metrics do pliku szczegolowego spolki
        if det_path.exists():
            prof = detail.setdefault("company_profile", {})
            if yf_recs and not prof.get("recommendations"):
                prof["recommendations"] = yf_recs
            if any(x is not None for x in (fund_ext.get("target_price"), t_high, t_low, rec_summary)):
                prof["broker_consensus_ext"] = sanitize({
                    "target_mean": fund_ext.get("target_price"),
                    "target_median": t_med,
                    "target_high": t_high,
                    "target_low": t_low,
                    "analyst_rating": fund_ext.get("analyst_rating"),
                    "analyst_count": fund_ext.get("analyst_count"),
                    "summary": rec_summary,
                    "as_of": yf_rec.get("fetched_at"),
                })
            if prof.get("recommendations") or prof.get("broker_consensus_ext"):
                recs_populated += 1
            detail["extended_metrics"] = sanitize(merged)
            det_path.write_text(json.dumps(sanitize(detail), ensure_ascii=False), encoding="utf-8")
        enriched_stocks += 1

    STOCKS_BUNDLE.write_text(json.dumps(sanitize(sb), ensure_ascii=False), encoding="utf-8")

    # 2. Wzbogacenie 14 ETF-ow (etf_bundle.json) o pelny zestaw Danych rynkowych + Technicznych
    eb = json.loads(ETF_BUNDLE.read_text(encoding="utf-8"))
    enriched_etfs = 0
    for etf in eb.get("etfs") or []:
        tk = etf["ticker"]
        ep = ETFS_DIR / f"{tk}.json"
        if not ep.exists():
            continue
        ed = json.loads(ep.read_text(encoding="utf-8"))
        hist = ed.get("history") or ed.get("bars") or ed.get("prices") or []
        tech_ext = compute_ohlcv_metrics(hist, wig20_rets)
        for k, v in tech_ext.items():
            if v is not None or k not in etf:
                etf[k] = v
        enriched_etfs += 1
    ETF_BUNDLE.write_text(json.dumps(sanitize(eb), ensure_ascii=False), encoding="utf-8")

    print(f"[OK] Wzbogacono {enriched_stocks} spolek GPW (konsensus/rekomendacje: {recs_populated}) oraz {enriched_etfs} ETF-ow.")


if __name__ == "__main__":
    main()