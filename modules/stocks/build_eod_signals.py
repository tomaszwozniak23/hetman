"""
HETMAN — Skaner Sygnalow Technicznych EOD (a la BiznesRadar)
Liczy sygnaly na ostatnich sesjach wszystkich spolek z web/data/stocks/*.json
i zapisuje web/data/eod_signals_bundle.json.
"""
from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
WEB_DATA = ROOT / "web" / "data"
STOCKS_DIR = WEB_DATA / "stocks"
BUNDLE_PATH = WEB_DATA / "stocks_bundle.json"
OUT_PATH = WEB_DATA / "eod_signals_bundle.json"


def _f(v: Any) -> float | None:
    try:
        n = float(v)
        return n if math.isfinite(n) else None
    except (TypeError, ValueError):
        return None


def _sma(vals: list[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(vals)
    if len(vals) < period:
        return out
    s = sum(vals[:period])
    out[period - 1] = s / period
    for i in range(period, len(vals)):
        s += vals[i] - vals[i - period]
        out[i] = s / period
    return out


def _ema(vals: list[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(vals)
    if len(vals) < period:
        return out
    k = 2.0 / (period + 1.0)
    ema = sum(vals[:period]) / period
    out[period - 1] = ema
    for i in range(period, len(vals)):
        ema = vals[i] * k + ema * (1.0 - k)
        out[i] = ema
    return out


def _rsi(closes: list[float], period: int = 14) -> list[float | None]:
    n = len(closes)
    out: list[float | None] = [None] * n
    if n <= period:
        return out
    gains, losses = 0.0, 0.0
    for i in range(1, period + 1):
        ch = closes[i] - closes[i - 1]
        if ch > 0:
            gains += ch
        else:
            losses -= ch
    avg_g = gains / period
    avg_l = losses / period
    out[period] = 100.0 if avg_l == 0 else 100.0 - 100.0 / (1.0 + avg_g / avg_l)
    for i in range(period + 1, n):
        ch = closes[i] - closes[i - 1]
        g = ch if ch > 0 else 0.0
        l = -ch if ch < 0 else 0.0
        avg_g = (avg_g * (period - 1) + g) / period
        avg_l = (avg_l * (period - 1) + l) / period
        out[i] = 100.0 if avg_l == 0 else 100.0 - 100.0 / (1.0 + avg_g / avg_l)
    return out


def _macd(closes: list[float]) -> tuple[list[float | None], list[float | None]]:
    e12 = _ema(closes, 12)
    e26 = _ema(closes, 26)
    line: list[float | None] = [None] * len(closes)
    valid_vals: list[float] = []
    valid_idx: list[int] = []
    for i in range(len(closes)):
        if e12[i] is not None and e26[i] is not None:
            v = e12[i] - e26[i]
            line[i] = v
            valid_vals.append(v)
            valid_idx.append(i)
    sig_raw = _ema(valid_vals, 9)
    sig: list[float | None] = [None] * len(closes)
    for idx, sv in zip(valid_idx, sig_raw):
        sig[idx] = sv
    return line, sig


def _bollinger(closes: list[float], period: int = 20, mult: float = 2.0):
    mid = _sma(closes, period)
    upper: list[float | None] = [None] * len(closes)
    lower: list[float | None] = [None] * len(closes)
    for i in range(period - 1, len(closes)):
        m = mid[i]
        if m is None:
            continue
        win = closes[i - period + 1 : i + 1]
        var = sum((x - m) ** 2 for x in win) / period
        sd = math.sqrt(var)
        upper[i] = m + mult * sd
        lower[i] = m - mult * sd
    return upper, mid, lower


def detect_stock_signals(meta: dict[str, Any], history: list[dict[str, Any]]) -> list[dict[str, Any]]:
    bars = []
    for b in history:
        c = _f(b.get("close"))
        dt = str(b.get("trade_date") or b.get("date") or b.get("time") or "")[:10]
        if c is None or c <= 0 or not dt:
            continue
        o = _f(b.get("open")) or c
        h = _f(b.get("high")) or max(o, c)
        l = _f(b.get("low")) or min(o, c)
        v = max(0.0, _f(b.get("volume")) or 0.0)
        bars.append({"date": dt, "open": o, "high": max(h, o, c), "low": min(l, o, c), "close": c, "volume": v})

    if len(bars) < 35:
        return []

    bars.sort(key=lambda x: x["date"])
    closes = [b["close"] for b in bars]
    highs = [b["high"] for b in bars]
    lows = [b["low"] for b in bars]
    vols = [b["volume"] for b in bars]
    n = len(bars)
    i = n - 1
    p = n - 2
    cur, prev = bars[i], bars[p]
    ret_1d = ((cur["close"] - prev["close"]) / prev["close"]) * 100.0 if prev["close"] > 0 else 0.0

    sma50 = _sma(closes, 50)
    sma200 = _sma(closes, 200)
    ema50 = _ema(closes, 50)
    rsi14 = _rsi(closes, 14)
    macd_l, macd_s = _macd(closes)
    bb_u, _, bb_l = _bollinger(closes, 20, 2.0)

    found: list[dict[str, Any]] = []

    def add(side: str, category: str, name: str, detail: str, strength: int = 2) -> None:
        found.append({
            "date": cur["date"],
            "ticker": meta.get("ticker", ""),
            "name": meta.get("name", ""),
            "sector": meta.get("sector_16") or "GPW",
            "index_group": meta.get("index_group") or "",
            "price": round(cur["close"], 2),
            "change_1d_pct": round(ret_1d, 2),
            "side": side,
            "category": category,
            "signal_name": name,
            "detail": detail,
            "strength": strength,
            "rating": meta.get("rating") or "",
            "upside_pro_pct": _f(meta.get("upside_pro_pct")),
        })

    # 1. MACD Crossover
    if None not in (macd_l[p], macd_s[p], macd_l[i], macd_s[i]):
        if macd_l[p] <= macd_s[p] and macd_l[i] > macd_s[i]:
            add("BUY", "MACD", "MACD — przecięcie w górę", f"MACD ({macd_l[i]:.2f}) przebił linię sygnałową ({macd_s[i]:.2f}) od dołu.", 2)
        elif macd_l[p] >= macd_s[p] and macd_l[i] < macd_s[i]:
            add("SELL", "MACD", "MACD — przecięcie w dół", f"MACD ({macd_l[i]:.2f}) spadł poniżej linii sygnałowej ({macd_s[i]:.2f}).", 2)

    # 2. RSI(14)
    if rsi14[p] is not None and rsi14[i] is not None:
        if rsi14[p] < 30.0 <= rsi14[i]:
            add("BUY", "RSI", "RSI(14) — wyjście z wyprzedania", f"RSI wzrósł z {rsi14[p]:.1f} do {rsi14[i]:.1f} (powrót powyżej 30).", 3)
        elif rsi14[i] <= 28.0:
            add("BUY", "RSI", "RSI(14) — skrajne wyprzedanie", f"RSI na poziomie {rsi14[i]:.1f} (strefa silnego wyprzedania < 28).", 2)
        elif rsi14[p] > 70.0 >= rsi14[i]:
            add("SELL", "RSI", "RSI(14) — wyjście z wykupienia", f"RSI spadł z {rsi14[p]:.1f} do {rsi14[i]:.1f} (powrót poniżej 70).", 2)
        elif rsi14[i] >= 74.0:
            add("SELL", "RSI", "RSI(14) — skrajne wykupienie", f"RSI na poziomie {rsi14[i]:.1f} (ryzyko korekty > 74).", 2)

    # 3. Średnie kroczące (SMA200, Golden/Death Cross, EMA50)
    if None not in (sma50[p], sma200[p], sma50[i], sma200[i]):
        if sma50[p] <= sma200[p] and sma50[i] > sma200[i]:
            add("BUY", "Średnie", "Złoty Krzyż (SMA50 > SMA200)", f"SMA50 ({sma50[i]:.2f}) przebiła SMA200 ({sma200[i]:.2f}) w górę.", 3)
        elif sma50[p] >= sma200[p] and sma50[i] < sma200[i]:
            add("SELL", "Średnie", "Krzyż Śmierci (SMA50 < SMA200)", f"SMA50 ({sma50[i]:.2f}) przebiła SMA200 ({sma200[i]:.2f}) w dół.", 3)

    if None not in (sma200[p], sma200[i]):
        if prev["close"] <= sma200[p] and cur["close"] > sma200[i]:
            add("BUY", "Średnie", "Przebicie SMA200 w górę", f"Kurs ({cur['close']:.2f} zł) zamknął się powyżej SMA200 ({sma200[i]:.2f} zł).", 3)
        elif prev["close"] >= sma200[p] and cur["close"] < sma200[i]:
            add("SELL", "Średnie", "Przebicie SMA200 w dół", f"Kurs ({cur['close']:.2f} zł) spadł poniżej SMA200 ({sma200[i]:.2f} zł).", 3)

    if None not in (ema50[p], ema50[i]):
        if prev["close"] <= ema50[p] and cur["close"] > ema50[i]:
            add("BUY", "Średnie", "Przebicie EMA50 w górę", f"Kurs ({cur['close']:.2f} zł) wyszedł nad EMA50 ({ema50[i]:.2f} zł).", 2)
        elif prev["close"] >= ema50[p] and cur["close"] < ema50[i]:
            add("SELL", "Średnie", "Przebicie EMA50 w dół", f"Kurs ({cur['close']:.2f} zł) spadł pod EMA50 ({ema50[i]:.2f} zł).", 2)

    # 4. Wybicia (52W High/Low, Donchian 20, Bollinger)
    if n >= 200:
        w52_hi = max(highs[max(0, i - 252) : i])
        w52_lo = min(lows[max(0, i - 252) : i])
        if cur["close"] > w52_hi:
            add("BUY", "Wybicia", "Nowe 52-tygodniowe maksimum", f"Zamknięcie {cur['close']:.2f} zł powyżej rocznego szczytu ({w52_hi:.2f} zł).", 3)
        elif cur["close"] < w52_lo:
            add("SELL", "Wybicia", "Nowe 52-tygodniowe minimum", f"Zamknięcie {cur['close']:.2f} zł poniżej rocznego dołka ({w52_lo:.2f} zł).", 3)

    don_hi = max(highs[i - 20 : i])
    don_lo = min(lows[i - 20 : i])
    if cur["close"] > don_hi:
        add("BUY", "Wybicia", "Wybicie Donchian(20) w górę", f"Kurs przebił 20-sesyjne maksimum ({don_hi:.2f} zł).", 2)
    elif cur["close"] < don_lo:
        add("SELL", "Wybicia", "Wybicie Donchian(20) w dół", f"Kurs przebił 20-sesyjne minimum ({don_lo:.2f} zł).", 2)

    if None not in (bb_u[p], bb_u[i], bb_l[p], bb_l[i]):
        if prev["close"] <= bb_u[p] and cur["close"] > bb_u[i]:
            add("BUY", "Wybicia", "Wybicie górą z Bollingera(20,2)", f"Zamknięcie ({cur['close']:.2f} zł) nad górną wstęgą ({bb_u[i]:.2f} zł).", 2)
        elif prev["close"] >= bb_l[p] and cur["close"] < bb_l[i]:
            add("SELL", "Wybicia", "Wybicie dołem z Bollingera(20,2)", f"Zamknięcie ({cur['close']:.2f} zł) pod dolną wstęgą ({bb_l[i]:.2f} zł).", 2)

    # 5. Wolumen & Formacje świecowe
    avg_vol20 = sum(vols[i - 20 : i]) / 20.0
    if avg_vol20 > 0 and cur["volume"] >= 2.2 * avg_vol20 and abs(ret_1d) >= 1.5:
        mult = cur["volume"] / avg_vol20
        if ret_1d > 0:
            add("BUY", "Wolumen", f"Skok wolumenu ({mult:.1f}x) na wzroście", f"Obrót {mult:.1f}x powyżej średniej 20D przy zmianie {ret_1d:+.2f}%.", 3)
        else:
            add("SELL", "Wolumen", f"Skok wolumenu ({mult:.1f}x) na spadku", f"Dystrybucja: wolumen {mult:.1f}x powyżej 20D przy zmianie {ret_1d:+.2f}%.", 3)

    body = abs(cur["close"] - cur["open"])
    rng = cur["high"] - cur["low"]
    p_body = abs(prev["close"] - prev["open"])
    if prev["close"] < prev["open"] and cur["close"] > cur["open"] and cur["open"] <= prev["close"] and cur["close"] >= prev["open"] and body > p_body * 1.05:
        add("BUY", "Świece", "Objęcie hossy (Bullish Engulfing)", f"Biała świeca w pełni objęła korpus poprzedniej spadkowej sesji ({ret_1d:+.2f}%).", 2)
    elif prev["close"] > prev["open"] and cur["close"] < cur["open"] and cur["open"] >= prev["close"] and cur["close"] <= prev["open"] and body > p_body * 1.05:
        add("SELL", "Świece", "Objęcie bessy (Bearish Engulfing)", f"Czarna świeca w pełni objęła korpus poprzedniej wzrostowej sesji ({ret_1d:+.2f}%).", 2)

    if rng > 0:
        lower_wick = min(cur["open"], cur["close"]) - cur["low"]
        upper_wick = cur["high"] - max(cur["open"], cur["close"])
        if lower_wick >= max(body * 2.3, rng * 0.58) and upper_wick <= rng * 0.22:
            add("BUY", "Świece", "Pin Bar / Młot popytowy", f"Dolny cień stanowi {lower_wick / rng * 100:.0f}% zakresu świecy — odrzucenie niższych cen.", 2)

    return found


def main() -> None:
    if not BUNDLE_PATH.exists():
        raise SystemExit(f"Brak pliku {BUNDLE_PATH}")
    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    companies = bundle.get("companies") or []
    all_signals: list[dict[str, Any]] = []
    by_ticker: dict[str, list[dict[str, Any]]] = {}
    scanned = 0
    latest_date = ""

    for comp in companies:
        tk = str(comp.get("ticker") or "").upper()
        if not tk:
            continue
        p = STOCKS_DIR / f"{tk}.json"
        if not p.exists():
            continue
        try:
            detail = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        history = detail.get("history") or []
        scanned += 1
        sigs = detect_stock_signals(comp, history)
        if sigs:
            by_ticker[tk] = sigs
            all_signals.extend(sigs)
            for s in sigs:
                if s["date"] > latest_date:
                    latest_date = s["date"]

    all_signals.sort(key=lambda x: (-x["strength"], x["side"] != "BUY", -abs(x["change_1d_pct"]), x["ticker"]))
    buys = sum(1 for s in all_signals if s["side"] == "BUY")
    sells = sum(1 for s in all_signals if s["side"] == "SELL")

    payload = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "latest_session_date": latest_date,
        "summary": {
            "stocks_scanned": scanned,
            "total_signals": len(all_signals),
            "buy_signals": buys,
            "sell_signals": sells,
            "stocks_with_signals": len(by_ticker),
        },
        "signals": all_signals,
        "by_ticker": by_ticker,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] eod_signals_bundle.json: {len(all_signals)} sygnalow (KUPNO: {buys}, SPRZEDAZ: {sells}) ze {scanned} spolek (sesja: {latest_date})")


if __name__ == "__main__":
    main()
