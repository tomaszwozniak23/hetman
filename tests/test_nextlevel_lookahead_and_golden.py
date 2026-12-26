from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _run_node_json(js_code: str) -> dict:
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_code],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise AssertionError(f"Node error:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
    return json.loads(proc.stdout)


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _norm_pdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


def _py_bsm(spot: float, strike: float, years: float, rate: float, dividend: float, vol: float, opt_type: str) -> dict:
    sqrt_t = math.sqrt(years)
    d1 = (math.log(spot / strike) + (rate - dividend + 0.5 * vol * vol) * years) / (vol * sqrt_t)
    d2 = d1 - vol * sqrt_t
    df_q = math.exp(-dividend * years)
    df_r = math.exp(-rate * years)
    pdf_d1 = _norm_pdf(d1)

    if opt_type == "call":
        price = spot * df_q * _norm_cdf(d1) - strike * df_r * _norm_cdf(d2)
        delta = df_q * _norm_cdf(d1)
        theta_annual = (
            -(spot * df_q * pdf_d1 * vol) / (2.0 * sqrt_t)
            - rate * strike * df_r * _norm_cdf(d2)
            + dividend * spot * df_q * _norm_cdf(d1)
        )
        rho_raw = strike * years * df_r * _norm_cdf(d2)
    else:
        price = strike * df_r * _norm_cdf(-d2) - spot * df_q * _norm_cdf(-d1)
        delta = -df_q * _norm_cdf(-d1)
        theta_annual = (
            -(spot * df_q * pdf_d1 * vol) / (2.0 * sqrt_t)
            + rate * strike * df_r * _norm_cdf(-d2)
            - dividend * spot * df_q * _norm_cdf(-d1)
        )
        rho_raw = -strike * years * df_r * _norm_cdf(-d2)

    gamma = (df_q * pdf_d1) / (spot * vol * sqrt_t)
    vega_raw = spot * df_q * pdf_d1 * sqrt_t
    return {
        "price": price,
        "delta": delta,
        "gamma": gamma,
        "vega_raw": vega_raw,
        "theta_annual": theta_annual,
        "rho_raw": rho_raw,
    }


def _py_crr_american(
    spot: float, strike: float, years: float, rate: float, dividend: float, vol: float, opt_type: str, steps: int = 160
) -> float:
    dt = years / steps
    u = math.exp(vol * math.sqrt(dt))
    d = 1.0 / u
    p = (math.exp((rate - dividend) * dt) - d) / (u - d)
    disc = math.exp(-rate * dt)
    is_call = opt_type == "call"

    vals = [
        max(0.0, (spot * (u**j) * (d ** (steps - j)) - strike) if is_call else (strike - spot * (u**j) * (d ** (steps - j))))
        for j in range(steps + 1)
    ]
    for i in range(steps - 1, -1, -1):
        for j in range(i + 1):
            hold = disc * (p * vals[j + 1] + (1.0 - p) * vals[j])
            s_node = spot * (u**j) * (d ** (i - j))
            ex = max(0.0, (s_node - strike) if is_call else (strike - s_node))
            vals[j] = max(hold, ex)
    return max(vals[0], _py_bsm(spot, strike, years, rate, dividend, vol, opt_type)["price"])


def test_anti_lookahead_bias_strict_causal_and_catalog() -> None:
    """Corrupting future bars (t > 150) MUST NOT alter causal indicators at t <= 150 by even 1e-9."""
    js = r"""
import { ema, sma, rsi } from "__PATTERNS__";
import {
  adx, averageTrueRange, chaikinMoneyFlow, donchian, moneyFlowIndex,
  onBalanceVolume, stochastic, supertrend, zScore,
} from "__QUANT__";
import { INDICATOR_CATALOG } from "__CATALOG__";
import { calculateIndicator } from "__INDICATORS__";

function makeBars(n = 260) {
  const bars = [];
  let px = 100.0;
  let seed = 2026;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  for (let i = 0; i < n; i++) {
    const dt = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    const open = px;
    px = Math.max(15, px + (rand() - 0.48) * 3.8);
    const high = Math.max(open, px) + rand() * 1.4;
    const low = Math.max(1, Math.min(open, px) - rand() * 1.4);
    const volume = Math.round(30000 + rand() * 150000);
    bars.push({ time: dt, trade_date: dt, open, high, low, close: px, volume });
  }
  return bars;
}

const CUT = 150;
const CHECK_IDXS = [100, 140, 149, 150];
const barsA = makeBars(260);
const barsB = barsA.map((b, i) => {
  if (i <= CUT) return { ...b };
  const shock = i % 2 === 0 ? 5.5 : 0.12;
  return {
    ...b,
    open: b.open * shock,
    high: b.high * shock * 1.15,
    low: Math.max(0.05, b.low * shock * 0.85),
    close: b.close * shock,
    volume: b.volume * 12,
  };
});

function extractSeriesArrays(obj, n, prefix = "") {
  const out = [];
  const walk = (node, p) => {
    if (!node) return;
    if (Array.isArray(node)) {
      if (node.length === n) {
        const vals = node.map((el) => (typeof el === "number" ? el : (el && typeof el === "object" && typeof el.value === "number" ? el.value : null)));
        if (vals.some((v) => v !== null)) out.push({ name: p, vals });
      } else {
        node.forEach((el, idx) => {
          if (el && typeof el === "object") walk(el, `${p}[${idx}]`);
        });
      }
      return;
    }
    if (typeof node === "object") {
      for (const [k, v] of Object.entries(node)) {
        if (k === "markers" || k === "levels" || k === "zones" || k === "meta") continue;
        walk(v, p ? `${p}.${k}` : k);
      }
    }
  };
  walk(obj, prefix);
  return out;
}

function diffSeries(label, outA, outB, n) {
  const arrA = extractSeriesArrays(outA, n, label);
  const arrB = extractSeriesArrays(outB, n, label);
  const leaks = [];
  for (let s = 0; s < Math.min(arrA.length, arrB.length); s++) {
    for (const idx of CHECK_IDXS) {
      const a = arrA[s].vals[idx];
      const b = arrB[s].vals[idx];
      if (a === null && b === null) continue;
      if (a === null || b === null || Math.abs(a - b) > 1e-9) {
        leaks.push(`${arrA[s].name}@t=${idx}: A=${a} vs B=${b}`);
        break;
      }
    }
  }
  return leaks;
}

const directChecks = [
  ["sma(20)", sma(barsA.map((b) => b.close), 20), sma(barsB.map((b) => b.close), 20)],
  ["ema(20)", ema(barsA.map((b) => b.close), 20), ema(barsB.map((b) => b.close), 20)],
  ["rsi(14)", rsi(barsA.map((b) => b.close), 14), rsi(barsB.map((b) => b.close), 14)],
  ["atr(14)", averageTrueRange(barsA, 14), averageTrueRange(barsB, 14)],
  ["adx(14)", adx(barsA, 14), adx(barsB, 14)],
  ["cmf(20)", chaikinMoneyFlow(barsA, 20), chaikinMoneyFlow(barsB, 20)],
  ["donchian(20)", donchian(barsA, 20), donchian(barsB, 20)],
  ["mfi(14)", moneyFlowIndex(barsA, 14), moneyFlowIndex(barsB, 14)],
  ["obv", onBalanceVolume(barsA), onBalanceVolume(barsB)],
  ["stochastic", stochastic(barsA, 14, 3, 3), stochastic(barsB, 14, 3, 3)],
  ["supertrend", supertrend(barsA, 10, 3), supertrend(barsB, 10, 3)],
  ["zScore(20)", zScore(barsA.map((b) => b.close), 20), zScore(barsB.map((b) => b.close), 20)],
];

const directLeaks = [];
for (const [name, a, b] of directChecks) {
  directLeaks.push(...diffSeries(name, a, b, barsA.length));
}

// Non-causal by mathematical definition (e.g. centered DPO, full-window profile, zigzag, shifted chikou)
const ALLOWED_NON_CAUSAL = /zigzag|profile|fib|dpo|ichimoku|centered|pivot_full|regression_channel|all_time/i;
const catalogLeaks = [];
let catalogChecked = 0;

for (const item of INDICATOR_CATALOG) {
  if (item.kind === "preset" || item.disabled || ALLOWED_NON_CAUSAL.test(item.id)) continue;
  const params = {};
  for (const p of item.parameters || item.params || []) {
    if (p?.name) params[p.name] = p.value ?? p.default;
  }
  const outA = calculateIndicator(item.id, barsA, params, { benchmarkBars: barsA });
  const outB = calculateIndicator(item.id, barsB, params, { benchmarkBars: barsA });
  catalogChecked++;
  const leaks = diffSeries(item.id, outA, outB, barsA.length);
  if (leaks.length) catalogLeaks.push(leaks[0]);
}

console.log(JSON.stringify({ directLeaks, catalogLeaks, catalogChecked }));
""".replace("__PATTERNS__", (ROOT / "web" / "js" / "chart_patterns.js").as_uri()).replace(
        "__QUANT__", (ROOT / "web" / "js" / "chart_quant.js").as_uri()
    ).replace(
        "__CATALOG__", (ROOT / "web" / "js" / "indicators_catalog.js").as_uri()
    ).replace(
        "__INDICATORS__", (ROOT / "web" / "js" / "chart_indicators.js").as_uri()
    )

    res = _run_node_json(js)
    assert res["catalogChecked"] >= 40, f"Too few indicators checked: {res['catalogChecked']}"
    assert not res["directLeaks"], "LOOKAHEAD BIAS in core functions:\n" + "\n".join(res["directLeaks"])
    assert not res["catalogLeaks"], (
        f"LOOKAHEAD BIAS detected in {len(res['catalogLeaks'])} catalog indicators:\n"
        + "\n".join(res["catalogLeaks"][:30])
    )


def test_cross_language_golden_reference_python_vs_js() -> None:
    """Compare JS math/indicator/watchlist engines against independent pure-Python golden formulas."""
    bsm_cases = [
        {"spot": 100.0, "strike": 100.0, "years": 1.0, "rate": 0.05, "dividend": 0.0, "vol": 0.20, "type": "call"},
        {"spot": 100.0, "strike": 100.0, "years": 1.0, "rate": 0.05, "dividend": 0.0, "vol": 0.20, "type": "put"},
        {"spot": 2450.0, "strike": 2600.0, "years": 0.5, "rate": 0.0575, "dividend": 0.032, "vol": 0.27, "type": "call"},
        {"spot": 2450.0, "strike": 2300.0, "years": 0.5, "rate": 0.0575, "dividend": 0.032, "vol": 0.27, "type": "put"},
        {"spot": 55.5, "strike": 48.0, "years": 2.25, "rate": 0.04, "dividend": 0.05, "vol": 0.42, "type": "call"},
        {"spot": 55.5, "strike": 65.0, "years": 0.15, "rate": 0.04, "dividend": 0.01, "vol": 0.35, "type": "put"},
    ]

    # Deterministic 60-bar OHLCV series shared by Python and JS
    bars = []
    px = 100.0
    for i in range(60):
        delta = math.sin(i * 0.4) * 2.5 + (0.4 if i % 3 else -0.6)
        op = px
        px = max(20.0, px + delta)
        bars.append({
            "time": f"2026-01-{(i % 28) + 1:02d}",
            "open": round(op, 4),
            "high": round(max(op, px) + 1.2, 4),
            "low": round(min(op, px) - 1.1, 4),
            "close": round(px, 4),
            "volume": 10000 + (i * 731) % 50000,
        })

    js = f"""
import {{ bsmOption }} from "{(ROOT / 'web' / 'js' / 'options_math.js').as_uri()}";
import {{ americanCrrPrice }} from "{(ROOT / 'web' / 'js' / 'quant_models.js').as_uri()}";
import {{ sma }} from "{(ROOT / 'web' / 'js' / 'chart_patterns.js').as_uri()}";
import {{ donchian, onBalanceVolume }} from "{(ROOT / 'web' / 'js' / 'chart_quant.js').as_uri()}";
import {{ computePositionPlan }} from "{(ROOT / 'web' / 'js' / 'watchlist_engine.js').as_uri()}";

const cases = {json.dumps(bsm_cases)};
const bars = {json.dumps(bars)};

const bsmOut = cases.map((c) => bsmOption(c));
const crrOut = cases.map((c) => americanCrrPrice({{ ...c, steps: 160 }}).american);
const smaOut = sma(bars.map((b) => b.close), 20);
const donOut = donchian(bars, 20);
const obvOut = onBalanceVolume(bars);
const posPlan = computePositionPlan(
  {{ price: 123.45, atr_pct: 2.4, avg_turnover_20d: 18_000_000 }},
  {{ horizon: "swing", direction: "LONG", capital: 80_000, riskPct: 1.25 }}
);

console.log(JSON.stringify({{ bsmOut, crrOut, smaOut, donOut, obvOut, posPlan }}));
"""
    js_res = _run_node_json(js)

    # 1. Verify BSM price & all 5 Greeks against independent Python math.erf implementation
    for case, js_g in zip(bsm_cases, js_res["bsmOut"], strict=True):
        py_g = _py_bsm(
            case["spot"], case["strike"], case["years"], case["rate"], case["dividend"], case["vol"], case["type"]
        )
        assert math.isclose(js_g["price"], py_g["price"], rel_tol=1e-5, abs_tol=1e-5), (
            f"BSM price divergence: JS={js_g['price']} vs Py={py_g['price']}"
        )
        assert math.isclose(js_g["delta"], py_g["delta"], rel_tol=1e-4, abs_tol=1e-5), (
            f"BSM delta divergence: JS={js_g['delta']} vs Py={py_g['delta']}"
        )
        assert math.isclose(js_g["gamma"], py_g["gamma"], rel_tol=1e-4, abs_tol=1e-6), (
            f"BSM gamma divergence: JS={js_g['gamma']} vs Py={py_g['gamma']}"
        )
        vega_match = math.isclose(js_g["vega"], py_g["vega_raw"], rel_tol=1e-4, abs_tol=1e-4) or math.isclose(
            js_g["vega"], py_g["vega_raw"] / 100.0, rel_tol=1e-4, abs_tol=1e-4
        )
        assert vega_match, f"BSM vega divergence: JS={js_g['vega']} vs Py={py_g['vega_raw']}"

        theta_match = any(
            math.isclose(js_g["theta"], py_g["theta_annual"] / d, rel_tol=1e-3, abs_tol=1e-3) for d in (1.0, 365.0, 252.0)
        )
        assert theta_match, f"BSM theta divergence: JS={js_g['theta']} vs Py_annual={py_g['theta_annual']}"

        rho_match = math.isclose(js_g["rho"], py_g["rho_raw"], rel_tol=1e-4, abs_tol=1e-4) or math.isclose(
            js_g["rho"], py_g["rho_raw"] / 100.0, rel_tol=1e-4, abs_tol=1e-4
        )
        assert rho_match, f"BSM rho divergence: JS={js_g['rho']} vs Py={py_g['rho_raw']}"

    # 2. Verify CRR Binomial American price against independent Python tree
    for case, js_am in zip(bsm_cases, js_res["crrOut"], strict=True):
        py_am = _py_crr_american(
            case["spot"], case["strike"], case["years"], case["rate"], case["dividend"], case["vol"], case["type"], 160
        )
        assert math.isclose(js_am, py_am, rel_tol=1e-5, abs_tol=1e-4), (
            f"CRR American divergence: JS={js_am} vs Py={py_am} for {case}"
        )

    # 3. Verify SMA(20) exact match
    closes = [b["close"] for b in bars]
    for i in range(19, len(closes)):
        expected_sma = sum(closes[i - 19 : i + 1]) / 20.0
        assert math.isclose(js_res["smaOut"][i], expected_sma, rel_tol=1e-9, abs_tol=1e-9), (
            f"SMA(20) mismatch at {i}: JS={js_res['smaOut'][i]} vs Py={expected_sma}"
        )

    # 4. Verify Donchian(20) upper/lower exact match
    don = js_res["donOut"]
    if isinstance(don, dict) and "upper" in don and "lower" in don:
        for i in range(19, len(bars)):
            exp_hi = max(b["high"] for b in bars[i - 19 : i + 1])
            exp_lo = min(b["low"] for b in bars[i - 19 : i + 1])
            assert math.isclose(don["upper"][i], exp_hi, abs_tol=1e-9)
            assert math.isclose(don["lower"][i], exp_lo, abs_tol=1e-9)

    # 5. Verify OBV step direction exact match
    obv = js_res["obvOut"]
    obv_vals = obv if isinstance(obv, list) else obv.get("values", [])
    if len(obv_vals) == len(bars):
        for i in range(1, len(bars)):
            if obv_vals[i] is not None and obv_vals[i - 1] is not None:
                diff = obv_vals[i] - obv_vals[i - 1]
                if bars[i]["close"] > bars[i - 1]["close"]:
                    assert math.isclose(diff, bars[i]["volume"], abs_tol=1e-6)
                elif bars[i]["close"] < bars[i - 1]["close"]:
                    assert math.isclose(diff, -bars[i]["volume"], abs_tol=1e-6)
                else:
                    assert math.isclose(diff, 0.0, abs_tol=1e-6)

    # 6. Verify Watchlist Position Sizing exact arithmetic
    entry = 123.45
    stop_dist = entry * 0.024 * 2.0
    exp_stop = round(entry - stop_dist, 2)
    exp_target = round(entry + 2.0 * stop_dist, 2)
    exp_shares = math.floor((80_000 * 0.0125) / stop_dist)
    plan = js_res["posPlan"]
    assert math.isclose(plan["stop"], exp_stop, abs_tol=0.02)
    assert math.isclose(plan["target"], exp_target, abs_tol=0.02)
    assert plan["shares"] == exp_shares, f"Position shares mismatch: JS={plan['shares']} vs Py={exp_shares}"
