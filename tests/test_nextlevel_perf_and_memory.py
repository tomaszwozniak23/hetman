from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_performance_budgets_and_node_memory_leak_stress() -> None:
    """Enforce strict runtime latency budgets and verify zero unbounded heap retention under GC."""
    js = f"""
import fs from "node:fs";
import {{ performance }} from "node:perf_hooks";
import {{ rankWatchlist }} from "{(ROOT / 'web' / 'js' / 'watchlist_engine.js').as_uri()}";
import {{ bsmOption }} from "{(ROOT / 'web' / 'js' / 'options_math.js').as_uri()}";
import {{ simulateExoticMc }} from "{(ROOT / 'web' / 'js' / 'quant_models.js').as_uri()}";
import {{ INDICATOR_CATALOG }} from "{(ROOT / 'web' / 'js' / 'indicators_catalog.js').as_uri()}";
import {{ calculateIndicator }} from "{(ROOT / 'web' / 'js' / 'chart_indicators.js').as_uri()}";

const stocks = JSON.parse(fs.readFileSync("{ (ROOT / 'web' / 'data' / 'stocks_bundle.json').as_posix() }", "utf8")).companies;
const etfs = JSON.parse(fs.readFileSync("{ (ROOT / 'web' / 'data' / 'etf_bundle.json').as_posix() }", "utf8")).etfs;

const bars = [];
let px = 100;
for (let i = 0; i < 260; i++) {{
  const dt = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
  const op = px;
  px = Math.max(10, px + Math.sin(i * 0.25) * 2.1);
  bars.push({{ time: dt, trade_date: dt, open: op, high: Math.max(op, px) + 1.0, low: Math.min(op, px) - 1.0, close: px, volume: 50000 + i * 100 }});
}}

// --- 1. Performance Budgets ---
const t0 = performance.now();
for (const horizon of ["day", "swing", "longterm"]) {{
  for (const direction of ["LONG", "SHORT"]) {{
    rankWatchlist(stocks, {{ horizon, direction, etfs, capital: 50_000, includeFiltered: true }});
  }}
}}
const watchlist6RunsMs = performance.now() - t0;

const t1 = performance.now();
for (let i = 0; i < 2000; i++) {{
  bsmOption({{ spot: 100 + (i % 50), strike: 110, years: 0.75, rate: 0.05, dividend: 0.02, vol: 0.25, type: i % 2 ? "call" : "put" }});
}}
const bsm2000Ms = performance.now() - t1;

const activeIndicators = INDICATOR_CATALOG.filter((it) => it.kind !== "preset" && !it.disabled);
const t2 = performance.now();
for (const item of activeIndicators) {{
  const params = {{}};
  for (const p of item.parameters || item.params || []) if (p?.name) params[p.name] = p.value ?? p.default;
  calculateIndicator(item.id, bars, params, {{ benchmarkBars: bars }});
}}
const catalogFullSweepMs = performance.now() - t2;

const t3 = performance.now();
simulateExoticMc({{ spot: 100, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.22, type: "call", exotic: "asian", nPaths: 10000, nSteps: 40, antithetic: true, seed: 42 }});
const mc10kMs = performance.now() - t3;

// --- 2. Memory Leak Stress Test (with --expose-gc) ---
global.gc();
global.gc();
const heapBeforeMb = process.memoryUsage().heapUsed / (1024 * 1024);

for (let iter = 0; iter < 150; iter++) {{
  rankWatchlist(stocks, {{ horizon: "swing", direction: iter % 2 ? "LONG" : "SHORT", etfs, capital: 50_000 }});
  for (let j = 0; j < 50; j++) {{
    bsmOption({{ spot: 100 + j, strike: 105, years: 0.5, rate: 0.05, dividend: 0.01, vol: 0.3, type: "call" }});
  }}
  if (iter % 15 === 0) {{
    for (const item of activeIndicators) {{
      const params = {{}};
      for (const p of item.parameters || item.params || []) if (p?.name) params[p.name] = p.value ?? p.default;
      calculateIndicator(item.id, bars, params, {{ benchmarkBars: bars }});
    }}
  }}
}}

global.gc();
global.gc();
const heapAfterMb = process.memoryUsage().heapUsed / (1024 * 1024);
const heapDeltaMb = heapAfterMb - heapBeforeMb;

console.log(JSON.stringify({{
  watchlist6RunsMs: Number(watchlist6RunsMs.toFixed(1)),
  bsm2000Ms: Number(bsm2000Ms.toFixed(1)),
  catalogFullSweepMs: Number(catalogFullSweepMs.toFixed(1)),
  mc10kMs: Number(mc10kMs.toFixed(1)),
  heapBeforeMb: Number(heapBeforeMb.toFixed(2)),
  heapAfterMb: Number(heapAfterMb.toFixed(2)),
  heapDeltaMb: Number(heapDeltaMb.toFixed(2)),
}}));
"""
    proc = subprocess.run(
        ["node", "--expose-gc", "--input-type=module", "-e", js],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"Perf/memory script failed:\n{proc.stderr}"
    m = json.loads(proc.stdout)

    assert m["watchlist6RunsMs"] < 800, f"Watchlist 6x full scan too slow: {m['watchlist6RunsMs']} ms (budget < 800ms)"
    assert m["bsm2000Ms"] < 300, f"2000 BSM evaluations too slow: {m['bsm2000Ms']} ms (budget < 300ms)"
    assert m["catalogFullSweepMs"] < 2500, f"Full indicator catalog sweep too slow: {m['catalogFullSweepMs']} ms (budget < 2500ms)"
    assert m["mc10kMs"] < 2000, f"MC 10k paths too slow: {m['mc10kMs']} ms (budget < 2000ms)"
    assert m["heapDeltaMb"] < 25.0, (
        f"Potential Node memory leak: retained heap grew by +{m['heapDeltaMb']} MB "
        f"(before={m['heapBeforeMb']} MB, after={m['heapAfterMb']} MB)"
    )
