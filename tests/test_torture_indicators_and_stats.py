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
        raise AssertionError(f"Node indicator/stats torture failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")


def test_technical_indicators_invariants_and_full_catalog_stress() -> None:
    js = r"""
import assert from "node:assert/strict";
import { ema, sma, rsi, findSupportResistance } from "__PATTERNS__";
import {
  adx, averageTrueRange, chaikinMoneyFlow, donchian, moneyFlowIndex,
  onBalanceVolume, stochastic, supertrend, zScore,
} from "__QUANT__";
import { INDICATOR_CATALOG } from "__CATALOG__";
import { calculateIndicator } from "__INDICATORS__";

function makeBars(kind, n = 260) {
  const bars = [];
  let px = 100.0;
  let seed = 42;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  for (let i = 0; i < n; i++) {
    const dt = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    if (kind === "flat") {
      bars.push({ time: dt, trade_date: dt, open: 100, high: 100, low: 100, close: 100, volume: 10000 });
    } else if (kind === "up") {
      px += 0.5;
      bars.push({ time: dt, trade_date: dt, open: px - 0.3, high: px + 0.2, low: px - 0.4, close: px, volume: 50000 });
    } else if (kind === "down") {
      px = Math.max(5, px - 0.35);
      bars.push({ time: dt, trade_date: dt, open: px + 0.3, high: px + 0.4, low: px - 0.2, close: px, volume: 50000 });
    } else {
      const shock = (rand() - 0.49) * 4.2;
      const open = px;
      px = Math.max(10, px + shock);
      const hi = Math.max(open, px) + rand() * 1.5;
      const lo = Math.max(1, Math.min(open, px) - rand() * 1.5);
      const vol = kind === "zero_vol" ? 0 : Math.round(20000 + rand() * 200000);
      bars.push({ time: dt, trade_date: dt, open, high: hi, low: lo, close: px, volume: vol });
    }
  }
  return bars;
}

const flat = makeBars("flat", 260);
const up = makeBars("up", 260);
const down = makeBars("down", 260);
const normal = makeBars("normal", 260);
const zeroVol = makeBars("zero_vol", 120);
const tiny = makeBars("normal", 5);

// 1. Flat series invariants: SMA == 100, EMA == 100, ATR == 0, no Infinity
const flatCloses = flat.map((b) => b.close);
for (const v of sma(flatCloses, 20).filter((x) => x != null)) {
  assert.ok(Math.abs(v - 100) < 1e-9, `Flat SMA drifted: ${v}`);
}
for (const v of ema(flatCloses, 20).filter((x) => x != null)) {
  assert.ok(Math.abs(v - 100) < 1e-9, `Flat EMA drifted: ${v}`);
}
const flatAtr = averageTrueRange(flat, 14);
const flatAtrVals = (Array.isArray(flatAtr) ? flatAtr : flatAtr?.values || []).filter((x) => x != null);
for (const v of flatAtrVals) {
  assert.ok(Number.isFinite(v) && Math.abs(v) < 1e-9, `Flat ATR must be 0, got ${v}`);
}

// 2. RSI strict bounds [0, 100] & monotonic trend reaction
const upRsi = rsi(up.map((b) => b.close), 14).filter((x) => x != null);
const dnRsi = rsi(down.map((b) => b.close), 14).filter((x) => x != null);
const nmRsi = rsi(normal.map((b) => b.close), 14).filter((x) => x != null);
for (const v of [...upRsi, ...dnRsi, ...nmRsi]) {
  assert.ok(Number.isFinite(v) && v >= -1e-9 && v <= 100 + 1e-9, `RSI out of [0,100]: ${v}`);
}
assert.ok(upRsi.at(-1) > 90, `Pure uptrend RSI should be >90, got ${upRsi.at(-1)}`);
assert.ok(dnRsi.at(-1) < 10, `Pure downtrend RSI should be <10, got ${dnRsi.at(-1)}`);

// 3. Normal series invariants for ADX, MFI, Donchian, ATR, CMF, Stochastic, Z-Score, OBV, SuperTrend
const nmAtr = averageTrueRange(normal, 14);
for (const v of (Array.isArray(nmAtr) ? nmAtr : nmAtr?.values || []).filter((x) => x != null)) {
  assert.ok(Number.isFinite(v) && v >= 0, `Negative/invalid ATR: ${v}`);
}
const nmAdx = adx(normal, 14);
for (const v of (Array.isArray(nmAdx) ? nmAdx : nmAdx?.adx || []).filter((x) => x != null)) {
  assert.ok(Number.isFinite(v) && v >= -1e-6 && v <= 100 + 1e-6, `ADX out of [0,100]: ${v}`);
}
const nmMfi = moneyFlowIndex(normal, 14);
for (const v of (Array.isArray(nmMfi) ? nmMfi : nmMfi?.values || []).filter((x) => x != null)) {
  assert.ok(Number.isFinite(v) && v >= -1e-6 && v <= 100 + 1e-6, `MFI out of [0,100]: ${v}`);
}
const nmCmf = chaikinMoneyFlow(normal, 20);
for (const v of (Array.isArray(nmCmf) ? nmCmf : nmCmf?.values || []).filter((x) => x != null)) {
  assert.ok(Number.isFinite(v) && v >= -1.01 && v <= 1.01, `CMF out of [-1,1]: ${v}`);
}
const nmDon = donchian(normal, 20);
if (nmDon?.upper && nmDon?.lower) {
  for (let i = 0; i < nmDon.upper.length; i++) {
    if (nmDon.upper[i] != null && nmDon.lower[i] != null) {
      assert.ok(nmDon.upper[i] >= nmDon.lower[i] - 1e-9, `Donchian upper < lower at ${i}`);
    }
  }
}
assert.doesNotThrow(() => supertrend(normal, 10, 3));
assert.doesNotThrow(() => stochastic(normal, 14, 3, 3));
assert.doesNotThrow(() => onBalanceVolume(normal));
assert.doesNotThrow(() => zScore(normal.map((b) => b.close), 20));
assert.doesNotThrow(() => findSupportResistance(normal));

// 4. Exhaustive stress test of EVERY indicator in INDICATOR_CATALOG across 4 datasets
const barsFirst = false; // calculateIndicator(id, bars, parameters, context)
const catalogFailures = [];
let catalogTested = 0;

function checkNoInfinity(val, label) {
  if (typeof val === "number") {
    if (val === Infinity || val === -Infinity) catalogFailures.push(`${label}: returned Infinity`);
    return;
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < Math.min(val.length, 300); i++) {
      const el = val[i];
      if (typeof el === "number" && (el === Infinity || el === -Infinity)) {
        catalogFailures.push(`${label}[${i}]: Infinity`);
        break;
      }
      if (el && typeof el === "object" && typeof el.value === "number" && !Number.isFinite(el.value)) {
        catalogFailures.push(`${label}[${i}].value: non-finite (${el.value})`);
        break;
      }
    }
  }
}

for (const item of INDICATOR_CATALOG) {
  if (item.kind === "preset" || item.disabled) continue;
  const params = {};
  for (const p of item.parameters || item.params || []) {
    if (p?.name) params[p.name] = p.value ?? p.default;
  }
  for (const [dsName, ds] of [["normal", normal], ["flat", flat], ["zeroVol", zeroVol], ["tiny", tiny]]) {
    try {
      const out = barsFirst
        ? calculateIndicator(ds, item.id, params, { benchmarkBars: normal })
        : calculateIndicator(item.id, ds, params, { benchmarkBars: normal });
      if (out && typeof out === "object") {
        for (const [k, v] of Object.entries(out)) {
          if (k === "series" && Array.isArray(v)) {
            for (const s of v) checkNoInfinity(s?.values || s?.data, `${item.id}(${dsName}).${s?.name || "series"}`);
          } else {
            checkNoInfinity(v, `${item.id}(${dsName}).${k}`);
          }
        }
      }
      catalogTested++;
    } catch (err) {
      catalogFailures.push(`${item.id} on ${dsName}: THREW ${err.message}`);
    }
  }
}
assert.equal(catalogFailures.length, 0, `Catalog stress failures (${catalogFailures.length}, ok=${catalogTested}):\n` + catalogFailures.slice(0, 30).join("\n"));
assert.ok(catalogTested >= 100, `Expected >=100 catalog executions, got ${catalogTested}`);
""".replace("__PATTERNS__", (ROOT / "web" / "js" / "chart_patterns.js").as_uri()).replace(
        "__QUANT__", (ROOT / "web" / "js" / "chart_quant.js").as_uri()
    ).replace(
        "__CATALOG__", (ROOT / "web" / "js" / "indicators_catalog.js").as_uri()
    ).replace(
        "__INDICATORS__", (ROOT / "web" / "js" / "chart_indicators.js").as_uri()
    )
    _run_node(js)


def test_stat_and_portfolio_core_modules_import_and_sanity() -> None:
    js = r"""
import assert from "node:assert/strict";
import * as statCore from "__STAT_CORE__";
import * as statRisk from "__STAT_RISK__";
import * as macroStats from "__MACRO_STATS__";
import * as portEngine from "__PORT_ENGINE__";
import * as courseMath from "__COURSE_MATH__";

assert.ok(Object.keys(statCore).length > 0, "stat_engine_core.js exports empty");
assert.ok(Object.keys(statRisk).length > 0, "stat_engine_risk.js exports empty");
assert.ok(Object.keys(macroStats).length > 0, "macro_stats.js exports empty");
assert.ok(Object.keys(portEngine).length > 0, "portfolio_engine.js exports empty");
assert.ok(Object.keys(courseMath).length > 0, "course_math.js exports empty");

// Verify normal CDF invariants if exported
const normCdf = statCore.normalCdf || statCore.normCdf || statCore.cdfNormal;
if (typeof normCdf === "function") {
  assert.ok(Math.abs(normCdf(0) - 0.5) < 1e-6, "Phi(0) must equal 0.5");
  for (const x of [0.5, 1.0, 1.96, 3.0]) {
    const sum = normCdf(x) + normCdf(-x);
    assert.ok(Math.abs(sum - 1.0) < 1e-6, `Phi(${x}) + Phi(-${x}) != 1 (${sum})`);
  }
}

// Verify mean/std/corr helpers if exported
const corrFn = statCore.pearson || statCore.correlation || macroStats.pearsonCorrelation || macroStats.correlation;
if (typeof corrFn === "function") {
  const x = [1, 2, 3, 4, 5, 6];
  const y = [2, 4, 6, 8, 10, 12];
  const z = [12, 10, 8, 6, 4, 2];
  const rPos = corrFn(x, y);
  const rNeg = corrFn(x, z);
  if (typeof rPos === "number") assert.ok(Math.abs(rPos - 1.0) < 1e-9, `Perfect corr != 1: ${rPos}`);
  if (typeof rNeg === "number") assert.ok(Math.abs(rNeg - (-1.0)) < 1e-9, `Perfect anti-corr != -1: ${rNeg}`);
}
""".replace("__STAT_CORE__", (ROOT / "web" / "js" / "stat_engine_core.js").as_uri()).replace(
        "__STAT_RISK__", (ROOT / "web" / "js" / "stat_engine_risk.js").as_uri()
    ).replace(
        "__MACRO_STATS__", (ROOT / "web" / "js" / "macro_stats.js").as_uri()
    ).replace(
        "__PORT_ENGINE__", (ROOT / "web" / "js" / "portfolio_engine.js").as_uri()
    ).replace(
        "__COURSE_MATH__", (ROOT / "web" / "js" / "course_math.js").as_uri()
    )
    _run_node(js)
