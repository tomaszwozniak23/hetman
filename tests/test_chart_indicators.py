from __future__ import annotations

import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ENGINE = (ROOT / "web" / "js" / "chart_indicators.js").as_uri()
CATALOG = (ROOT / "web" / "js" / "indicators_catalog.js").as_uri()


def test_catalog_is_executable_and_has_no_nonfinite_outputs() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ INDICATOR_CATALOG, INDICATOR_FAMILIES }} from "{CATALOG}";
import {{ calculateIndicator }} from "{ENGINE}";
const bars = Array.from({{length: 700}}, (_, i) => {{
  const close = 100 + i * .08 + 4 * Math.sin(i / 7);
  return {{time: new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10),
    open: close - .4, high: close + 2, low: close - 2, close, volume: 10000 + i * 5}};
}});
const finiteTree = (value) => typeof value === "number" ? Number.isFinite(value)
  : Array.isArray(value) ? value.every(finiteTree)
    : value && typeof value === "object" ? Object.values(value).every(finiteTree) : true;
assert.ok(INDICATOR_CATALOG.length >= 100);
assert.equal(INDICATOR_FAMILIES.length, 8);
assert.equal(new Set(INDICATOR_CATALOG.map((item) => item.id)).size, INDICATOR_CATALOG.length);
for (const [family, minimum] of INDICATOR_FAMILIES.map((name, index) => [name, [16,20,6,14,14,10,12,10][index]])) {{
  assert.ok(INDICATOR_CATALOG.filter((item) => item.category === family).length >= minimum, family);
}}
for (const item of INDICATOR_CATALOG) {{
  const result = calculateIndicator(item.id, bars, {{}}, {{benchmarkBars: bars}});
  const numbers = (result.lines || []).flatMap((line) => line.values);
  assert.ok(finiteTree(result), item.id);
  assert.ok((result.lines || []).every((line) => line.values.length === bars.length), item.id);
  assert.ok(numbers.every((value) => value === null || Number.isFinite(value)), item.id);
  if (["overlay", "panel"].includes(item.placement)) {{
    assert.ok(numbers.some(Number.isFinite) || (result.levels || []).some((level) => Number.isFinite(level.value)), item.id);
  }}
}}
assert.throws(() => calculateIndicator("unknown", bars));
const gaps = bars.slice(0, 40).map((bar, i) => i === 20 ? {{...bar, high:null, low:null, volume:null}} : bar);
for (const id of ["cci", "mfi", "cmf", "vpt", "atr"]) {{
  assert.ok(calculateIndicator(id, gaps).lines.flatMap((line) => line.values)
    .every((value) => value === null || Number.isFinite(value)), id);
}}
assert.equal(calculateIndicator("fvg", gaps).reason, "Analiza wymaga pełnych danych OHLC.");
assert.equal(calculateIndicator("zscore", Array.from({{length: 25}}, () => ({{close:10}}))).lines[0].values.at(-1), null);
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout


def test_indicator_values_match_known_examples() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ calculateIndicator, hullMovingAverage, ichimoku, parabolicSar, pivotPoints }} from "{ENGINE}";
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${{actual}} != ${{expected}}`);
const values = Array.from({{length: 10}}, (_, i) => i + 1);
near(hullMovingAverage(values, 4)[4], 5);
near(hullMovingAverage(values, 4)[9], 10);
const cloudBars = values.map((_, i) => ({{high:i + 2, low:i, open:i + 1, close:i + 1, volume:100}}));
const cloud = ichimoku(cloudBars, 3, 4, 5, 2);
near(cloud.tenkan[2], 2);
near(cloud.kijun[3], 2.5);
near(cloud.senkouA[5], 2.75);
near(cloud.senkouB[6], 3);
const trend = values.map((_, i) => ({{open:10+i, high:11+i, low:9+i, close:10+i, volume:100}}));
const st = calculateIndicator("supertrend", trend, {{period:3,multiplier:2}}).lines[0].values;
near(st[2], 8);
near(st[3], 9);
const sarBars = values.map((_, i) => ({{high:10+i, low:8+i, close:9+i}}));
const sar = parabolicSar(sarBars);
near(sar[1], 8);
near(sar[2], 8);
near(sar[3], 8.16);
const cciBars = [1,2,3].map((x) => ({{open:x,high:x,low:x,close:x,volume:100}}));
near(calculateIndicator("cci", cciBars, {{period:3}}).lines[0].values[2], 100);
const mfiBars = [1,2,3,2,4].map((x) => ({{open:x,high:x,low:x,close:x,volume:100}}));
near(calculateIndicator("mfi", mfiBars, {{period:3}}).lines[0].values[3], 100 - 100 / 3.5);
const cmfBars = [{{high:10,low:0,close:10,volume:100}},{{high:10,low:0,close:0,volume:300}}];
near(calculateIndicator("cmf", cmfBars, {{period:2}}).lines[0].values[1], -.5);
const dc = calculateIndicator("donchian", trend, {{period:3}}).lines;
near(dc.find((line) => line.name === "upper").values[2], 13);
near(dc.find((line) => line.name === "lower").values[2], 9);
const kc = calculateIndicator("keltner", trend, {{period:3,multiplier:2}}).lines;
near(kc.find((line) => line.name === "middle").values[2], 11);
near(kc.find((line) => line.name === "upper").values[2], 15);
near(kc.find((line) => line.name === "lower").values[2], 7);
near(calculateIndicator("zscore", cciBars, {{period:3}}).lines[0].values[2], Math.sqrt(1.5));
const points = pivotPoints([{{high:12,low:6,close:9}},{{high:13,low:7,close:10}}]);
assert.throws(() => pivotPoints([], "unknown"));
near(points.pivot[1], 9);
near(points.r1[1], 12);
near(points.s1[1], 6);
near(points.r2[1], 15);
near(points.s2[1], 3);
const highs = new Set([10,30,50,70,90]), lows = new Set([15,35,55,75,95]);
const triangle = Array.from({{length:100}}, (_, i) => {{
  const upper = 120 - .14*i, lower = 80 + .14*i, close = (upper + lower)/2;
  return {{open:close-.1,close,high:upper+(highs.has(i) ? .2 : -.7),low:lower-(lows.has(i) ? .2 : -.7),volume:1000}};
}});
assert.equal(calculateIndicator("triangles-channels", triangle).segments.length, 2);
const reversal = [
  {{open:11,high:12,low:9,close:9.5,volume:100}},
  {{open:8,high:8.5,low:7.5,close:8,volume:100}},
  {{open:9,high:11,low:8.8,close:10.5,volume:100}},
  {{open:10,high:10.3,low:8,close:10.2,volume:100}},
];
assert.ok(calculateIndicator("abandoned-baby", reversal).markers.some((item) => item.text.includes("wzrostowa")));
assert.ok(calculateIndicator("pin-bar", reversal).markers.some((item) => item.text === "Pin Bar"));
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout
