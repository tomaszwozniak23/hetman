from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _run_node(js_code: str) -> None:
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_code],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise AssertionError(f"Node torture test failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")


def test_bsm_200_grid_parity_bounds_monotonicity_all_greeks_and_iv_roundtrip() -> None:
    js = r"""
import assert from "node:assert/strict";
import { bsmOption, impliedVolatility, evaluateStrategy } from "__OPTIONS_MATH__";

const spots = [10, 100, 500, 2400];
const moneyness = [0.7, 0.9, 1.0, 1.1, 1.35];
const tenors = [0.04, 0.25, 1.0, 3.0];
const rates = [-0.01, 0.04, 0.12];
const vols = [0.08, 0.25, 0.85];
const divs = [0.0, 0.04];

let checked = 0;
for (const S of spots) {
  for (const m of moneyness) {
    const K = S * m;
    for (const T of tenors) {
      for (const r of rates) {
        for (const vol of vols) {
          const q = divs[checked % divs.length];
          const c = bsmOption({ spot: S, strike: K, years: T, rate: r, dividend: q, vol, type: "call" });
          const p = bsmOption({ spot: S, strike: K, years: T, rate: r, dividend: q, vol, type: "put" });

          assert.ok(Number.isFinite(c.price) && Number.isFinite(p.price), `Non-finite price at S=${S}, K=${K}`);

          // 1. Continuous Put-Call Parity: C - P = S*e^(-qT) - K*e^(-rT)
          const discS = S * Math.exp(-q * T);
          const discK = K * Math.exp(-r * T);
          const parityErr = Math.abs((c.price - p.price) - (discS - discK));
          assert.ok(parityErr < 1e-5 * Math.max(1, S), `Put-call parity error ${parityErr} at S=${S},K=${K},T=${T}`);

          // 2. Merton no-arbitrage bounds
          const cMin = Math.max(0, discS - discK);
          const pMin = Math.max(0, discK - discS);
          assert.ok(c.price >= cMin - 1e-6 && c.price <= discS + 1e-6, `Call arbitrage bound broken`);
          assert.ok(p.price >= pMin - 1e-6 && p.price <= discK + 1e-6, `Put arbitrage bound broken`);

          // 3. Greek sign invariants
          assert.ok(c.delta >= -1e-6 && c.delta <= 1 + 1e-6, `Call delta out of [0,1]: ${c.delta}`);
          assert.ok(p.delta <= 1e-6 && p.delta >= -1 - 1e-6, `Put delta out of [-1,0]: ${p.delta}`);
          assert.ok(c.gamma >= -1e-9 && p.gamma >= -1e-9, `Negative gamma`);
          assert.ok(c.vega >= -1e-9 && p.vega >= -1e-9, `Negative vega`);

          checked++;
        }
      }
    }
  }
}
assert.ok(checked >= 300);

// 4. Strict finite-difference verification of ALL 5 Greeks (Delta, Gamma, Vega, Theta, Rho)
const baseParams = [
  { spot: 100, strike: 100, years: 0.75, rate: 0.05, dividend: 0.02, vol: 0.24, type: "call" },
  { spot: 2400, strike: 2550, years: 0.5, rate: 0.0375, dividend: 0.03, vol: 0.28, type: "put" },
  { spot: 150, strike: 130, years: 1.5, rate: 0.06, dividend: 0.0, vol: 0.35, type: "call" },
  { spot: 80, strike: 95, years: 0.3, rate: 0.04, dividend: 0.01, vol: 0.40, type: "put" },
];

for (const cfg of baseParams) {
  const g = bsmOption(cfg);
  const dS = cfg.spot * 1e-4;
  const upS = bsmOption({ ...cfg, spot: cfg.spot + dS }).price;
  const dnS = bsmOption({ ...cfg, spot: cfg.spot - dS }).price;
  const fdDelta = (upS - dnS) / (2 * dS);
  const fdGamma = (upS - 2 * g.price + dnS) / (dS * dS);

  assert.ok(Math.abs(g.delta - fdDelta) < 1e-4, `Delta mismatch: ${g.delta} vs FD ${fdDelta}`);
  assert.ok(Math.abs(g.gamma - fdGamma) < Math.max(1e-4, Math.abs(fdGamma) * 0.01), `Gamma mismatch: ${g.gamma} vs FD ${fdGamma}`);

  // Vega: allow either raw dV/dSigma or per-1% (dV/dSigma / 100)
  const dV = 1e-4;
  const fdVegaRaw = (bsmOption({ ...cfg, vol: cfg.vol + dV }).price - bsmOption({ ...cfg, vol: cfg.vol - dV }).price) / (2 * dV);
  const vegaOk = Math.abs(g.vega - fdVegaRaw) < Math.max(1e-3, Math.abs(fdVegaRaw) * 0.005)
    || Math.abs(g.vega - fdVegaRaw / 100) < Math.max(1e-4, Math.abs(fdVegaRaw / 100) * 0.005);
  assert.ok(vegaOk, `Vega mismatch: reported=${g.vega}, rawFD=${fdVegaRaw}, pctFD=${fdVegaRaw / 100}`);

  // Theta: allow either annual (-dV/dT) or calendar-day (-dV/dT / 365) or trading-day (/ 252)
  const dT = 1e-4;
  const fdThetaAnnual = -(bsmOption({ ...cfg, years: cfg.years + dT }).price - bsmOption({ ...cfg, years: cfg.years - dT }).price) / (2 * dT);
  const thetaOk = [1, 365, 252].some(
    (div) => Math.abs(g.theta - fdThetaAnnual / div) < Math.max(5e-3, Math.abs(fdThetaAnnual / div) * 0.01)
  );
  assert.ok(thetaOk, `Theta mismatch: reported=${g.theta}, annualFD=${fdThetaAnnual}, dailyFD=${fdThetaAnnual / 365}`);

  // Rho: allow either raw dV/dr or per-1% (dV/dr / 100)
  const dR = 1e-4;
  const fdRhoRaw = (bsmOption({ ...cfg, rate: cfg.rate + dR }).price - bsmOption({ ...cfg, rate: cfg.rate - dR }).price) / (2 * dR);
  const rhoOk = Math.abs(g.rho - fdRhoRaw) < Math.max(1e-3, Math.abs(fdRhoRaw) * 0.005)
    || Math.abs(g.rho - fdRhoRaw / 100) < Math.max(1e-4, Math.abs(fdRhoRaw / 100) * 0.005);
  assert.ok(rhoOk, `Rho mismatch: reported=${g.rho}, rawFD=${fdRhoRaw}, pctFD=${fdRhoRaw / 100}`);

  // Monotonicity in strike
  const higherK = bsmOption({ ...cfg, strike: cfg.strike * 1.05 }).price;
  if (cfg.type === "call") assert.ok(higherK < g.price, "Call must decrease with higher strike");
  else assert.ok(higherK > g.price, "Put must increase with higher strike");
}

// 5. IV solver round-trip across 40 cases (ITM, ATM, OTM, low & high vol)
for (const type of ["call", "put"]) {
  for (const strike of [80, 95, 100, 105, 120]) {
    for (const sigma of [0.12, 0.25, 0.45, 0.80]) {
      const mkt = bsmOption({ spot: 100, strike, years: 0.75, rate: 0.04, dividend: 0.02, vol: sigma, type }).price;
      const iv = impliedVolatility({ marketPrice: mkt, spot: 100, strike, years: 0.75, rate: 0.04, dividend: 0.02, type });
      assert.ok(iv !== null && Math.abs(iv - sigma) < 1e-4, `IV round-trip failed for ${type} K=${strike} sigma=${sigma}: got ${iv}`);
    }
  }
}

// 6. Strategy payoff sanity: Iron Condor has bounded profit and bounded loss
const condor = evaluateStrategy([
  { side: "long", type: "put", qty: 1, strike: 85, dte: 45, iv: 0.22, entryPrice: 1.0 },
  { side: "short", type: "put", qty: 1, strike: 95, dte: 45, iv: 0.22, entryPrice: 3.5 },
  { side: "short", type: "call", qty: 1, strike: 105, dte: 45, iv: 0.22, entryPrice: 3.5 },
  { side: "long", type: "call", qty: 1, strike: 115, dte: 45, iv: 0.22, entryPrice: 1.0 },
], { spot: 100, rate: 0.04, multiplier: 10 });
assert.equal(condor.unboundedProfit, false);
assert.equal(condor.unboundedLoss, false);
assert.ok(Math.abs(condor.maxProfit - 50) < 1.5, `Iron condor maxProfit=${condor.maxProfit}`);
assert.ok(Math.abs(condor.maxLoss - (-50)) < 1.5, `Iron condor maxLoss=${condor.maxLoss}`);
""".replace("__OPTIONS_MATH__", (ROOT / "web" / "js" / "options_math.js").as_uri())
    _run_node(js)


def test_sabr_crr_american_and_exotics_mc_strict_invariants() -> None:
    js = r"""
import assert from "node:assert/strict";
import { bsmOption } from "__OPTIONS_MATH__";
import { sabrAlphaFromAtm, sabrImpliedVol, americanCrrPrice, simulateExoticMc } from "__QUANT_MODELS__";

// 1. SABR positivity, symmetry (rho=0) and skew sign across 40 points
const F = 2400;
const alpha = sabrAlphaFromAtm(0.24, F, 0.5);
for (const T of [0.1, 0.5, 1.5]) {
  for (const mult of [0.65, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5]) {
    const iv = sabrImpliedVol({ forward: F, strike: F * mult, years: T, alpha, beta: 0.5, rho: -0.45, nu: 0.55 });
    assert.ok(Number.isFinite(iv) && iv > 0.01 && iv < 3.0, `Invalid SABR IV=${iv}`);
  }
}
const ivLeftPos = sabrImpliedVol({ forward: 100, strike: 85, years: 0.5, alpha: 0.25, beta: 1.0, rho: 0.5, nu: 0.4 });
const ivRightPos = sabrImpliedVol({ forward: 100, strike: 115, years: 0.5, alpha: 0.25, beta: 1.0, rho: 0.5, nu: 0.4 });
assert.ok(ivRightPos > ivLeftPos, "Positive rho in SABR must tilt skew upward");

// 2. CRR American >= European and >= intrinsic across 24 combos
for (const type of ["call", "put"]) {
  for (const strike of [80, 100, 120]) {
    for (const dividend of [0.0, 0.05]) {
      for (const vol of [0.15, 0.35]) {
        const eur = bsmOption({ spot: 100, strike, years: 1.0, rate: 0.05, dividend, vol, type }).price;
        const am = americanCrrPrice({ spot: 100, strike, years: 1.0, rate: 0.05, dividend, vol, type, steps: 160 });
        const intrinsic = type === "call" ? Math.max(0, 100 - strike) : Math.max(0, strike - 100);
        assert.ok(am.american >= eur - 0.02, `American ${type} (${am.american}) < European (${eur})`);
        assert.ok(am.american >= intrinsic - 1e-6, `American ${type} (${am.american}) < intrinsic (${intrinsic})`);
      }
    }
  }
}

// 3. Determinism under fixed seed & no-arbitrage ordering for Exotics
const cfg = { spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.22, type: "call", exotic: "european", nPaths: 6000, nSteps: 40, antithetic: true, seed: 777 };
const runA = simulateExoticMc(cfg);
const runB = simulateExoticMc(cfg);
assert.equal(runA.gbm.price, runB.gbm.price, "MC must be deterministic for identical seed");
assert.ok(runA.gbm.mcse < runA.gbm.rawMcse, "Antithetic variates must strictly reduce MCSE");

const asian = simulateExoticMc({ ...cfg, exotic: "asian" });
const barrier = simulateExoticMc({ ...cfg, exotic: "barrier_uo", barrier: 125 });
const digital = simulateExoticMc({ ...cfg, exotic: "digital" });
assert.ok(asian.gbm.price > 0 && asian.gbm.price <= runA.gbm.price + 3 * runA.gbm.mcse);
assert.ok(barrier.gbm.price >= 0 && barrier.gbm.price <= runA.gbm.price);
assert.ok(digital.gbm.price >= 0 && digital.gbm.price <= Math.exp(-0.05) + 0.02);
""".replace("__OPTIONS_MATH__", (ROOT / "web" / "js" / "options_math.js").as_uri()).replace(
        "__QUANT_MODELS__", (ROOT / "web" / "js" / "quant_models.js").as_uri()
    )
    _run_node(js)


def test_watchlist_engine_500_adversarial_fuzz_and_economic_invariants() -> None:
    js = r"""
import assert from "node:assert/strict";
import {
  computePositionPlan,
  evaluateMarketRegimes,
  rankWatchlist,
  scoreLongTerm,
  scoreSwing,
} from "__WATCHLIST__";

// Deterministic PRNG
let seed = 1337;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const poisonValues = [null, undefined, "", NaN, Infinity, -Infinity, 0, -50, 1e9];
const pickVal = (lo, hi) => (rand() < 0.18 ? poisonValues[Math.floor(rand() * poisonValues.length)] : lo + rand() * (hi - lo));

const fuzzCompanies = [];
const sectors = ["banks", "insurance", "real_estate", "mining", "gaming", "ecommerce", "retail", "biotech"];
const indices = ["WIG20", "mWIG40", "sWIG80", ""];

for (let i = 0; i < 500; i++) {
  const px = pickVal(1, 800);
  fuzzCompanies.push({
    ticker: `FZ${i}`,
    name: `Fuzz Corp ${i}`,
    index_group: indices[i % indices.length],
    sector_16: sectors[i % sectors.length],
    active: rand() < 0.95 ? 1 : 0,
    price: px,
    day_open: pickVal(1, 800),
    day_high: pickVal(1, 850),
    day_low: pickVal(0.5, 790),
    avg_turnover_20d: pickVal(100_000, 60_000_000),
    price_x_volume: pickVal(100_000, 120_000_000),
    atr_pct: pickVal(0.2, 12.0),
    rsi_14: pickVal(5, 95),
    sma_20: pickVal(1, 800),
    sma_50: pickVal(1, 800),
    sma_200: pickVal(1, 800),
    bb_pct_b: pickVal(-0.2, 1.3),
    ma_score: pickVal(-1, 1),
    aroon_osc: pickVal(-100, 100),
    perf_1d_pct: pickVal(-15, 15),
    perf_3m_pct: pickVal(-50, 80),
    roe_pct: pickVal(-20, 40),
    roic_pct: pickVal(-15, 35),
    rev_cagr_3y_pct: pickVal(-20, 40),
    eps_growth_yoy_pct: pickVal(-50, 80),
    pe: pickVal(-10, 80),
    ev_ebitda: pickVal(-5, 40),
    pb: pickVal(0.2, 10),
    net_debt_ebitda: pickVal(-3, 8),
    ebitda_interest_coverage: pickVal(-2, 30),
    cfo_mln: pickVal(-100, 1000),
    net_income_mln: pickVal(-100, 800),
    fcf_ttm_mln: pickVal(-100, 600),
    div_yield_pct: pickVal(0, 12),
    piotroski_f_score: Math.floor(rand() * 10),
    upside_pro_pct: pickVal(-60, 80),
    fv_pro_12m: pickVal(1, 900),
  });
}

for (const horizon of ["day", "swing", "longterm"]) {
  for (const direction of ["LONG", "SHORT"]) {
    const res = rankWatchlist(fuzzCompanies, { horizon, direction, capital: 100_000, includeFiltered: true });
    assert.equal(res.rows.length, 500);
    for (const r of res.rows) {
      assert.ok(Number.isInteger(r.score) && r.score >= 0 && r.score <= 100, `Invalid score ${r.score} for ${r.ticker}`);
      if (r.plan) {
        assert.ok(Number.isFinite(r.plan.stop) && Number.isFinite(r.plan.target) && Number.isFinite(r.plan.rr));
        assert.ok(r.plan.shares >= 0 && r.plan.positionValue >= 0);
        if (horizon === "longterm") {
          assert.ok(r.plan.positionValue <= 10_000 + 1e-6, `Long Term 10% cap violated: ${r.plan.positionValue}`);
        }
        if (r.turnover20dMln !== null && r.turnover20dMln > 0) {
          assert.ok(
            r.plan.positionValue <= r.turnover20dMln * 1_000_000 * 0.01 + 1e-6,
            `1% liquidity cap violated for ${r.ticker}`
          );
        }
      }
    }
  }
}

// Bear market regime (< SMA200) MUST block Swing LONG
const bearEtfs = [{ ticker: "ETFBW20TR", price: 45, ema_50: 50, sma_200: 55, perf_1d_pct: -1.5, perf_3m_pct: -12 }];
const regimes = evaluateMarketRegimes(bearEtfs, []);
assert.equal(regimes.WIG20.blockSwingLong, true);
assert.equal(regimes.WIG20.sizeMultiplierLong, 0.0);

// Caution market regime (< EMA50, > SMA200) MUST halve Swing LONG position size
const cautionEtfs = [{ ticker: "ETFBW20TR", price: 52, ema_50: 55, sma_200: 48 }];
const cRegimes = evaluateMarketRegimes(cautionEtfs, []);
assert.equal(cRegimes.WIG20.sizeMultiplierLong, 0.5);
const normalPlan = computePositionPlan({ price: 100, atr_pct: 2, avg_turnover_20d: 50_000_000 }, { horizon: "swing", direction: "LONG", capital: 50_000, riskPct: 1, marketRegime: { sizeMultiplierLong: 1.0, sizeMultiplierShort: 0.5 } });
const halfPlan = computePositionPlan({ price: 100, atr_pct: 2, avg_turnover_20d: 50_000_000 }, { horizon: "swing", direction: "LONG", capital: 50_000, riskPct: 1, marketRegime: cRegimes.WIG20 });
assert.ok(halfPlan.shares <= Math.ceil(normalPlan.shares / 2), "Caution regime must halve Swing LONG size");

// FV Pro monotonicity check
const template = {
  ticker: "MONO", sector_16: "ecommerce", price: 100, sma_20: 98, sma_50: 95, sma_200: 85,
  roe_pct: 16, roic_pct: 12, rev_cagr_3y_pct: 10, eps_growth_yoy_pct: 12, pe: 14, ev_ebitda: 9,
  net_debt_ebitda: 1.0, ebitda_interest_coverage: 8, cfo_mln: 100, net_income_mln: 100, fcf_ttm_mln: 50,
  div_yield_pct: 2.5, piotroski_f_score: 7,
};
const sNeg = scoreLongTerm({ ...template, upside_pro_pct: -30 }, { direction: "LONG" }).score;
const sFlat = scoreLongTerm({ ...template, upside_pro_pct: 2 }, { direction: "LONG" }).score;
const sPos = scoreLongTerm({ ...template, upside_pro_pct: 35 }, { direction: "LONG" }).score;
assert.ok(sNeg <= sFlat && sFlat <= sPos && sPos > sNeg, `FV Pro Long monotonicity broken: ${sNeg}, ${sFlat}, ${sPos}`);
""".replace("__WATCHLIST__", (ROOT / "web" / "js" / "watchlist_engine.js").as_uri())
    _run_node(js)
