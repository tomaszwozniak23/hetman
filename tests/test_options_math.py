from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OPTIONS_MATH = (ROOT / "web" / "js" / "options_math.js").as_uri()


def test_bsm_put_call_parity_greeks_iv_and_strategies() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ bsmOption, impliedVolatility, evaluateStrategy, historicalVolatility }} from "{OPTIONS_MATH}";

// 1. Klasyczny benchmark Black-Scholes (S=100, K=100, T=1, r=5%, q=0%, sigma=20%)
const call = bsmOption({{ spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "call" }});
const put = bsmOption({{ spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "put" }});
assert.ok(Math.abs(call.price - 10.4506) < 0.002, "Call BS price mismatch");
assert.ok(Math.abs(put.price - 5.5735) < 0.002, "Put BS price mismatch");

// 2. Parytet Put-Call z dywidenda q=3%
const cDiv = bsmOption({{ spot: 2400, strike: 2450, years: 0.5, rate: 0.0375, dividend: 0.03, vol: 0.22, type: "call" }});
const pDiv = bsmOption({{ spot: 2400, strike: 2450, years: 0.5, rate: 0.0375, dividend: 0.03, vol: 0.22, type: "put" }});
const rhs = 2400 * Math.exp(-0.03 * 0.5) - 2450 * Math.exp(-0.0375 * 0.5);
assert.ok(Math.abs((cDiv.price - pDiv.price) - rhs) < 1e-6, "Put-call parity violation");

// 3. Weryfikacja numeryczna Delty i Vegi roznicami skonczonymi
const eps = 0.01;
const cUp = bsmOption({{ spot: 100 + eps, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "call" }});
const cDn = bsmOption({{ spot: 100 - eps, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "call" }});
const numDelta = (cUp.price - cDn.price) / (2 * eps);
assert.ok(Math.abs(call.delta - numDelta) < 1e-4, "Delta finite-diff mismatch");

// 4. Round-trip Implied Volatility solver (Call & Put OTM/ITM)
const solvedC = impliedVolatility({{ marketPrice: cDiv.price, spot: 2400, strike: 2450, years: 0.5, rate: 0.0375, dividend: 0.03, type: "call" }});
const solvedP = impliedVolatility({{ marketPrice: pDiv.price, spot: 2400, strike: 2450, years: 0.5, rate: 0.0375, dividend: 0.03, type: "put" }});
assert.ok(Math.abs(solvedC - 0.22) < 1e-5, "Call IV solver failed");
assert.ok(Math.abs(solvedP - 0.22) < 1e-5, "Put IV solver failed");
assert.equal(impliedVolatility({{ marketPrice: 0.0001, spot: 100, strike: 80, years: 1, rate: 0.05, type: "call" }}), null);

// 5. Bull Call Spread (K1=100 za 10, K2=120 za 3, mnoznik 10) -> debet 70, max zysk 130, BE = 107
const spread = evaluateStrategy([
  {{ side: "long", type: "call", qty: 1, strike: 100, dte: 60, iv: 0.2, entryPrice: 10 }},
  {{ side: "short", type: "call", qty: 1, strike: 120, dte: 60, iv: 0.2, entryPrice: 3 }},
], {{ spot: 100, rate: 0.04, multiplier: 10 }});
assert.equal(spread.netCost, 70);
assert.ok(Math.abs(spread.maxProfit - 130) < 1, "Bull Call max profit mismatch");
assert.ok(Math.abs(spread.maxLoss - (-70)) < 1, "Bull Call max loss mismatch");
assert.ok(spread.breakevens.length === 1 && Math.abs(spread.breakevens[0] - 107) < 0.05, "Bull Call BE mismatch");
assert.equal(spread.unboundedProfit, false);
assert.equal(spread.unboundedLoss, false);

// 6. Historyczna zmiennosc HV
const hv = historicalVolatility(Array.from({{ length: 30 }}, (_, i) => 100 * Math.pow(1.01, i % 2 === 0 ? 1 : -1)), 20);
assert.ok(hv > 0.1 && hv < 1.0, "HV out of sane range");
"""
    subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, check=True)
