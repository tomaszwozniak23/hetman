from __future__ import annotations

import subprocess
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
QUANT = (ROOT / "web" / "js" / "chart_quant.js").as_uri()


def test_quant_models_use_observed_data_and_causal_windows() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ parameterSensitivity, pricePatternMatch, volumeProfile, marketStructure,
  breakdownReplay, wyckoffChurn, momentumThrust, arimaForecast, moneyFlowIndex, chaikinMoneyFlow }} from "{QUANT}";

const bars = Array.from({{length: 240}}, (_, i) => {{
  const close = 100 + i * .08 + 2 * Math.sin(i / 7);
  return {{time: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
    open: close - .2, high: close + 1, low: close - 1, close, volume: 1000 + (i % 9) * 100}};
}});
for (const mode of ["sma", "supertrend"]) {{
  const grid = parameterSensitivity(bars, {{mode, window: 60}});
  assert.equal(grid.cells.length, 16);
  assert.ok(grid.cells.every(row => row.length === 16));
  assert.ok(grid.cells.flat().every(cell => cell.count <= 60 && cell.hits <= cell.count));
  assert.ok(grid.cells.flat().some(cell => cell.count === 60));
}}
const cell = parameterSensitivity(bars, {{window: 60}}).cells[0][0];
let hits = 0, count = 0;
for (let i = bars.length - 61; i < bars.length - 1; i++) {{
  const avg = n => bars.slice(i - n + 1, i + 1).reduce((s, b) => s + b.close, 0) / n;
  const signal = Math.sign(avg(cell.x) - avg(cell.y)), next = Math.sign(bars[i + 1].close - bars[i].close);
  if (signal && next) {{ count++; if (signal === next) hits++; }}
}}
assert.deepEqual([cell.hits, cell.count], [hits, count]);

const path = [100,102,101,104,103,107,106,108,110];
const closes = [...path, ...Array.from({{length: 30}}, (_, i) => 112 + Math.sin(i)), ...path.map(v => v * 2)];
const patternBars = closes.map((close, i) => ({{close, time: String(i)}}));
const match = pricePatternMatch(patternBars, {{length: 9, lookback: 100, horizon: 10}});
assert.ok(Math.abs(match.matches[0].correlation - 1) < 1e-12);
assert.ok(match.matches[0].end + 10 < closes.length - 9);
assert.equal(pricePatternMatch(patternBars.slice(-9)).matches.length, 0);

const profile = volumeProfile([
  {{low: 99, high: 101, volume: 1000}}, {{low: 99, high: 101, volume: 1000}},
  {{low: 90, high: 91, volume: 10}}, {{low: 109, high: 110, volume: 10}},
]);
assert.ok(profile.poc > 98 && profile.poc < 102);
assert.ok(Math.abs(profile.totalVolume - 2020) < 1e-8);
assert.ok(profile.val <= profile.poc && profile.poc <= profile.vah);
assert.equal(volumeProfile([{{low: 1, high: 2, volume: null}}]), null);
const flowBars = Array.from({{length: 21}}, (_, i) => ({{high: i + 2, low: i, close: i + 1.5, volume: 100}}));
assert.equal(moneyFlowIndex(flowBars).at(-1), 100);
assert.equal(chaikinMoneyFlow(flowBars).at(-1), .5);
flowBars[19].volume = null;
assert.equal(moneyFlowIndex(flowBars).at(-1), null);
assert.equal(chaikinMoneyFlow(flowBars).at(-1), null);

const lows = [10,8,10,9,10,7,10,8,10,6,9,10];
const highs = [12,10,13,11,14,9,13,10,12,8,12,14];
const structure = marketStructure(lows.map((low, i) => ({{low, high: highs[i], close: (low + highs[i])/2}})), 1);
assert.ok(structure.events.some(e => e.type === "BOS" && e.direction === -1));
assert.ok(structure.swings.every(e => e.confirmedAt === e.index + 1));
const replay = [10,8,10,7,7.9,8.5].map((low, i) => ({{
  time: String(i), low, high: [11,10,11,9,8.2,9.5][i], close: [10,9,10,7.5,7.9,8.6][i]
}}));
assert.deepEqual(breakdownReplay(replay, {{k:1}}).events.map(e => e.type), ["Breakdown", "Failed Retest", "Reclaim"]);

const churnBars = Array.from({{length: 80}}, (_, i) => {{
  const volume = 1000 + (i % 10) * 300, spread = Math.sqrt(volume) / 10 * (1 + (i % 3) * .03);
  return {{time: new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10), open:100, close:100,
    high:100 + spread, low:100 - spread, volume}};
}});
churnBars.push({{time:'2025-03-22',open:100,close:100,high:100.1,low:99.9,volume:4000}});
assert.equal(wyckoffChurn(churnBars).at(-1).index, 80);
const impulse = Array.from({{length: 50}}, (_, i) => ({{time:String(i), open:100, close:100, high:101, low:99, volume:100}}));
impulse.push({{time:'50', open:100, close:105, high:105, low:99, volume:100}});
assert.equal(momentumThrust(impulse).at(-1).index, 50);

const forecast = arimaForecast(bars);
assert.equal(forecast.forecast.length, 10);
assert.equal(forecast.testCount, 60);
assert.ok(Number.isFinite(forecast.theilU) && Number.isFinite(forecast.ljungBox));
assert.ok(forecast.forecast.every(p => p.lower95 <= p.lower80 && p.lower80 <= p.price && p.price <= p.upper80 && p.upper80 <= p.upper95));
assert.equal(arimaForecast(bars.slice(0, 20)), null);
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script], cwd=ROOT,
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout


def test_arima_holdout_and_ljung_box_match_independent_calculation() -> None:
    returns = [0.002 * math.sin(i * 0.63) + 0.0007 * math.cos(i * 0.19) for i in range(90)]
    prices = [100.0]
    for value in returns:
        prices.append(prices[-1] * math.exp(value))
    script = f"""
import {{ arimaForecast }} from "{QUANT}";
const prices = {json.dumps(prices)};
console.log(JSON.stringify(arimaForecast(prices.map(close => ({{close}})), {{train: 30, test: 20}})));
"""
    actual = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "--eval", script], cwd=ROOT, text=True,
    ))

    def fit(sample: list[float]) -> tuple[float, float, list[float]]:
        x, y = sample[:-1], sample[1:]
        mx, my = sum(x) / len(x), sum(y) / len(y)
        slope = sum((a - mx) * (b - my) for a, b in zip(x, y)) / sum((a - mx) ** 2 for a in x)
        intercept = my - slope * mx
        return intercept, slope, [b - intercept - slope * a for a, b in zip(x, y)]

    errors = []
    for i in range(len(returns) - 20, len(returns)):
        sample = returns[i - 30:i]
        intercept, slope, _ = fit(sample)
        errors.append(returns[i] - (intercept + slope * sample[-1]))
    expected_u = math.sqrt(sum(x * x for x in errors) / sum(x * x for x in returns[-20:]))
    _, _, residuals = fit(returns[-30:])
    center = sum(residuals) / len(residuals)
    denominator = sum((x - center) ** 2 for x in residuals)
    n = len(residuals)
    lags = min(10, n // 5)
    expected_q = n * (n + 2) * sum(
        (sum((residuals[i] - center) * (residuals[i - lag] - center)
             for i in range(lag, n)) / denominator) ** 2 / (n - lag)
        for lag in range(1, lags + 1)
    )
    assert math.isclose(actual["theilU"], expected_u, abs_tol=1e-10)
    assert math.isclose(actual["ljungBox"], expected_q, abs_tol=1e-10)
    assert actual["lags"] == lags
