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

def test_sabr_crr_american_heston_and_exotics_mc() -> None:
    quant_models = (ROOT / "web" / "js" / "quant_models.js").as_uri()
    script = f"""
import assert from "node:assert/strict";
import {{ bsmOption }} from "{OPTIONS_MATH}";
import {{ sabrAlphaFromAtm, sabrImpliedVol, americanCrrPrice, simulateExoticMc }} from "{quant_models}";

// 1. SABR (Hagan 2002): granica beta=1, nu=0 daje dokladnie alpha; ujemne rho daje skew (OTM Put IV > OTM Call IV)
const flat = sabrImpliedVol({{ forward: 100, strike: 110, years: 1, alpha: 0.25, beta: 1.0, rho: 0.0, nu: 0.0 }});
assert.ok(Math.abs(flat - 0.25) < 1e-6, "SABR flat limit failed");

const a = sabrAlphaFromAtm(0.22, 2400, 0.5);
const ivPutOtm = sabrImpliedVol({{ forward: 2400, strike: 2100, years: 0.25, alpha: a, beta: 0.5, rho: -0.5, nu: 0.5 }});
const ivAtm    = sabrImpliedVol({{ forward: 2400, strike: 2400, years: 0.25, alpha: a, beta: 0.5, rho: -0.5, nu: 0.5 }});
const ivCallOtm = sabrImpliedVol({{ forward: 2400, strike: 2700, years: 0.25, alpha: a, beta: 0.5, rho: -0.5, nu: 0.5 }});
assert.ok(ivPutOtm > ivAtm && ivPutOtm > ivCallOtm, "SABR negative rho should produce equity skew");

// 2. Opcja Amerykanska CRR vs Europejski BSM
const amPut = americanCrrPrice({{ spot: 100, strike: 120, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "put", steps: 160 }});
assert.ok(amPut.earlyExercisePremium > 0.5, "Deep ITM American Put should have clear early exercise premium");
const amCallNoDiv = americanCrrPrice({{ spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "call", steps: 160 }});
assert.ok(amCallNoDiv.earlyExercisePremium < 0.05, "Non-dividend American Call should match European BSM");

// 3. Zbieznosc Monte Carlo (Europejski Call vs BSM) + Heston z xi=0 redukuje sie do BSM + redukcja wariancji Antithetic
const bsmRef = bsmOption({{ spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2, type: "call" }}).price;
const mcEuro = simulateExoticMc({{
  spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.2,
  type: "call", exotic: "european", nPaths: 8000, nSteps: 40, antithetic: true, seed: 42,
  heston: {{ kappa: 2.0, theta: 0.04, xi: 0.0, rho: -0.5, v0: 0.04 }},
}});
const gbmDiff = Math.abs(mcEuro.gbm.price - bsmRef);
assert.ok(gbmDiff <= 3 * mcEuro.gbm.mcse, "GBM MC diff " + gbmDiff.toFixed(4) + " > 3*MCSE (" + (3 * mcEuro.gbm.mcse).toFixed(4) + ")");
const hestonDiff = Math.abs(mcEuro.heston.price - bsmRef);
assert.ok(hestonDiff <= 3 * mcEuro.heston.mcse, "Heston xi=0 diff " + hestonDiff.toFixed(4) + " > 3*MCSE (" + (3 * mcEuro.heston.mcse).toFixed(4) + ")");
assert.ok(mcEuro.gbm.mcse < mcEuro.gbm.rawMcse, "Antithetic variates must reduce MCSE");

// 4. Relacje bez arbitrazu: Azjatycka < Europejska, Barierowa Up-and-Out < Europejska, Digital ~ e^(-rT) N(d2)
const mcAsian = simulateExoticMc({{ spot: 100, strike: 100, years: 1, rate: 0.05, vol: 0.2, type: "call", exotic: "asian", nPaths: 4000, nSteps: 50, seed: 42 }});
assert.ok(mcAsian.gbm.price > 0 && mcAsian.gbm.price < bsmRef, "Asian Call must be cheaper than European Call");

const mcBarrier = simulateExoticMc({{ spot: 100, strike: 100, years: 1, rate: 0.05, vol: 0.2, type: "call", exotic: "barrier_uo", barrier: 120, nPaths: 4000, nSteps: 60, seed: 42 }});
assert.ok(mcBarrier.gbm.price >= 0 && mcBarrier.gbm.price < bsmRef * 0.6, "Up-and-out Call must be strictly cheaper than Vanilla");

const mcDigital = simulateExoticMc({{ spot: 100, strike: 100, years: 1, rate: 0.05, vol: 0.2, type: "call", exotic: "digital", nPaths: 6000, nSteps: 30, seed: 42 }});
const digDiff = Math.abs(mcDigital.gbm.price - mcDigital.analyticalRef);
assert.ok(digDiff <= 3 * mcDigital.gbm.mcse, "Digital MC diff " + digDiff.toFixed(4) + " > 3*MCSE (" + (3 * mcDigital.gbm.mcse).toFixed(4) + ")");
"""
    subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, check=True)
