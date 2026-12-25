from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENGINE_URI = (ROOT / "web" / "js" / "watchlist_engine.js").as_uri()
STOCKS_JSON = (ROOT / "web" / "data" / "stocks_bundle.json").as_posix()
ETF_JSON = (ROOT / "web" / "data" / "etf_bundle.json").as_posix()


def test_watchlist_engine_filters_scoring_fv_pro_and_position_sizing() -> None:
    script = f"""
import assert from "node:assert/strict";
import fs from "node:fs";
import {{
  checkLiquidityAndVolatility,
  computePositionPlan,
  rankWatchlist,
  scoreLongTerm,
  scoreSwing,
}} from "{ENGINE_URI}";

// 1. Liquidity & ATR gates match specification
const illiquid = {{ active: 1, price: 50, avg_turnover_20d: 800_000, atr_pct: 3.0 }};
assert.equal(checkLiquidityAndVolatility(illiquid, "day").passed, false);
assert.equal(checkLiquidityAndVolatility(illiquid, "swing").passed, false);
assert.equal(checkLiquidityAndVolatility(illiquid, "longterm").passed, true);

const highAtr = {{ active: 1, price: 50, avg_turnover_20d: 15_000_000, atr_pct: 8.5 }};
assert.equal(checkLiquidityAndVolatility(highAtr, "day").passed, true);
assert.equal(checkLiquidityAndVolatility(highAtr, "swing").passed, false);

// 2. Position sizing: 50,000 PLN, 1% risk (500 PLN), price=100, ATR=1.5% -> Swing stop 2xATR = 97 -> 166 shares
const plan = computePositionPlan(
  {{ price: 100, atr_pct: 1.5, avg_turnover_20d: 20_000_000 }},
  {{ horizon: "swing", direction: "LONG", capital: 50_000, riskPct: 1.0 }}
);
assert.equal(plan.stop, 97);
assert.equal(plan.target, 106);
assert.equal(plan.rr, 2);
assert.equal(plan.shares, 166);
assert.equal(plan.positionValue, 16600);

// 3. Liquidity cap (max 1% of 20D turnover)
const capped = computePositionPlan(
  {{ price: 100, atr_pct: 1.5, avg_turnover_20d: 600_000 }},
  {{ horizon: "swing", direction: "LONG", capital: 50_000, riskPct: 1.0 }}
);
assert.equal(capped.cappedByLiquidity, true);
assert.ok(capped.positionValue <= 6000);

// 4. FV Pro boosts undervalued Long and overvalued Short
const baseStock = {{
  ticker: "AAA", index_group: "WIG20", sector_16: "ecommerce",
  price: 100, sma_20: 98, sma_50: 94, sma_200: 85, bb_pct_b: 0.9,
  rsi_14: 62, ma_score: 0.8, aroon_osc: 60, perf_3m_pct: 18,
  price_x_volume: 30_000_000, avg_turnover_20d: 15_000_000, atr_pct: 2.5,
  roe_pct: 18, roic_pct: 14, rev_cagr_3y_pct: 12, eps_growth_yoy_pct: 15,
  pe: 12, ev_ebitda: 8, net_debt_ebitda: 0.8, ebitda_interest_coverage: 10,
  cfo_mln: 100, net_income_mln: 100, fcf_ttm_mln: 60, div_yield_pct: 3.5, piotroski_f_score: 7
}};
const ltUnder = scoreLongTerm({{ ...baseStock, upside_pro_pct: 30 }}, {{ direction: "LONG" }});
const ltOver = scoreLongTerm({{ ...baseStock, upside_pro_pct: -25 }}, {{ direction: "LONG" }});
assert.ok(ltUnder.score > ltOver.score, "Undervalued FV Pro must score higher in Long Term LONG");
assert.ok(ltUnder.score >= 75, "Strong undervalued compounder should be a >=75 candidate");

const swLongGood = scoreSwing({{ ...baseStock, upside_pro_pct: 20 }}, {{ direction: "LONG", benchmark: {{ perf3m: 5 }} }});
assert.ok(swLongGood.score >= 75, "Strong Swing breakout with FV Pro should reach >=75");

// 5. Bank sector adaptation (no false penalty for missing net_debt_ebitda)
const bank = {{
  ticker: "PKO", sector_16: "banks", price: 60, roe_pct: 18, pb: 1.3,
  rev_cagr_3y_pct: 12, eps_growth_yoy_pct: 14, upside_pro_pct: 20,
  net_income_mln: 8000, div_yield_pct: 6.0, piotroski_f_score: 7,
}};
const bankScore = scoreLongTerm(bank, {{ direction: "LONG" }});
assert.ok(bankScore.score >= 75, "Strong undervalued bank should score >=75 without debt/EBITDA penalty");

// 6. Smoke test on real bundled 140 GPW companies + 12 ETFs across all 3 horizons & both directions
const stocks = JSON.parse(fs.readFileSync("{STOCKS_JSON}", "utf8")).companies;
const etfs = JSON.parse(fs.readFileSync("{ETF_JSON}", "utf8")).etfs;
for (const horizon of ["day", "swing", "longterm"]) {{
  for (const direction of ["LONG", "SHORT"]) {{
    const res = rankWatchlist(stocks, {{ horizon, direction, etfs, capital: 50_000, includeFiltered: true }});
    assert.equal(res.rows.length, stocks.length);
    for (const row of res.rows) {{
      assert.ok(row.score >= 0 && row.score <= 100, "Score must stay within 0..100");
    }}
  }}
}}
"""
    subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, check=True)
