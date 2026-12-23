from __future__ import annotations

import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PATTERNS_MODULE = (ROOT / "web" / "js" / "chart_patterns.js").as_uri()
EXPLANATIONS_MODULE = (ROOT / "web" / "js" / "pattern_explanations.js").as_uri()


def test_geometry_detector_and_volume_profile_with_synthetic_data() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ detectPricePattern, calculateVolumeProfile }} from "{PATTERNS_MODULE}";

function makeSeries(kind) {{
  const highsAt = new Set([10, 30, 50, 70, 90]);
  const lowsAt = new Set([15, 35, 55, 75, 95]);
  return Array.from({{ length: 100 }}, (_, index) => {{
    let upper;
    let lower;
    if (kind === "symmetric") {{
      upper = 120 - 0.14 * index;
      lower = 80 + 0.14 * index;
    }} else if (kind === "ascending") {{
      upper = 112;
      lower = 85 + 0.14 * index;
    }} else {{
      upper = 100 + 0.14 * index;
      lower = 100 - 0.14 * index;
    }}
    const close = (upper + lower) / 2;
    const high = upper + (highsAt.has(index) ? 0.2 : -0.7);
    const low = lower - (lowsAt.has(index) ? 0.2 : -0.7);
    return {{ open: close - 0.1, high, low, close, volume: 1000, time: `2026-01-${{String(index + 1).padStart(2, "0")}}` }};
  }});
}}

assert.equal(detectPricePattern(makeSeries("symmetric")).pattern, "Trójkąt symetryczny");
assert.equal(detectPricePattern(makeSeries("ascending")).pattern, "Trójkąt zwyżkujący");
assert.equal(detectPricePattern(makeSeries("broadening")).pattern, "Odwrócony trójkąt / formacja rozszerzająca się");

const profile = calculateVolumeProfile([
  {{ open: 100, high: 101, low: 99, close: 100.5, volume: 1000 }},
  {{ open: 100, high: 101, low: 99, close: 100.4, volume: 1000 }},
  {{ open: 100, high: 101, low: 99, close: 100.3, volume: 1000 }},
  {{ open: 90, high: 91, low: 90, close: 90.5, volume: 10 }},
  {{ open: 109, high: 110, low: 109, close: 109.5, volume: 10 }},
]);
assert.ok(profile.poc >= 98 && profile.poc <= 102, `POC outside high-volume price region: ${{profile.poc}}`);
assert.ok(profile.vah >= profile.poc && profile.poc >= profile.val);
assert.ok(Math.abs(profile.totalVolume - 3020) < 1e-6);
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr or result.stdout


def test_market_structure_candles_and_double_bottom() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ detectMarketStructure, detectDoubleBottom, detectCandlestickPatterns }} from "{PATTERNS_MODULE}";
import {{ getPatternExplanation }} from "{EXPLANATIONS_MODULE}";

const lows = [10,8,10,9,10,7,10,8,10,6,9,10];
const highs = [12,10,13,11,14,9,13,10,12,8,12,14];
const bars = lows.map((low, i) => ({{ low, high: highs[i], open: low + .5, close: (low + highs[i]) / 2, volume: 100 }}));
const structure = detectMarketStructure(bars, {{ k: 1 }});
assert.ok(["HH", "HL", "LH", "LL"].every((type) => structure.swings.some((point) => point.type === type)));
assert.ok(structure.events.some((event) => event.type === "BOS" && event.direction === "down"));
assert.ok(structure.swings.every((point) => point.confirmedAt === point.index + 1));

const sweep = [
  ...Array.from({{ length: 5 }}, () => ({{ open: 9, high: 10, low: 8, close: 9, volume: 100 }})),
  {{ open: 9, high: 12, low: 8, close: 9, volume: 100 }},
  {{ open: 9, high: 10, low: 8, close: 9, volume: 100 }},
  {{ open: 9, high: 13, low: 8, close: 11, volume: 200 }},
];
assert.ok(detectMarketStructure(sweep, {{ k: 1 }}).events.some((event) => event.index === 7 && event.type === "Fakeout / Sweep"));
sweep[7].volume = 100;
assert.ok(!detectMarketStructure(sweep, {{ k: 1 }}).events.some((event) => event.index === 7 && event.type === "Fakeout / Sweep"));

const bottom = [10,9,7,9,10,9,7.1,9,10,12].map((low, i) => ({{ low, high: low + 2, open: low + 1, close: i === 9 ? 13 : low + 1, volume: 100 }}));
assert.equal(detectDoubleBottom(bottom, {{ k: 1 }}).status, "wybicie");
assert.equal(detectDoubleBottom(bottom.slice(0, -1), {{ k: 1 }}).status, "bez wybicia");
const candles = [
  {{ open: 10, close: 9, high: 10.1, low: 8.9 }},
  {{ open: 8.9, close: 10.2, high: 10.3, low: 8.8 }},
  {{ open: 10, close: 10, high: 11, low: 9 }},
];
const patterns = detectCandlestickPatterns(candles);
assert.ok(patterns.some((item) => item.name === "Objęcie hossy"));
assert.ok(patterns.some((item) => item.name === "Doji"));
assert.deepEqual(detectCandlestickPatterns([{{ open: null, close: 1, high: 2, low: 0 }}]), []);
for (const name of [
  "BOS", "CHoCH", "Break Resistance", "Break Below Support", "Fakeout / Sweep", "Reclaim",
  "Inside Bar", "Outside Bar", "Młot / Wisielec", "Odwrócony młot / Spadająca gwiazda",
  "Marubozu bycze", "Marubozu niedźwiedzie", "Objęcie hossy", "Objęcie bessy",
  "Doji", "Dragonfly Doji", "Gravestone Doji", "Pin Bar", "Podwójne dno", "Podwójny szczyt",
]) {{
  const explanation = getPatternExplanation(name, "up");
  assert.ok(explanation?.svg.includes("<svg") && explanation.description && explanation.confirmation, name);
}}
assert.notEqual(getPatternExplanation("BOS", "up").svg, getPatternExplanation("BOS", "down").svg);
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout


def test_custom_formula_is_safe_and_respects_missing_data() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ evaluateCustomFormula }} from "{PATTERNS_MODULE}";
const bars = [
  {{close: 10, volume: 100}},
  {{close: 20, volume: 200}},
  {{close: 30, volume: null}},
  {{close: 40, volume: 400}},
];
const ratio = evaluateCustomFormula(bars, "Close / SMA(2) * 100");
assert.equal(ratio[0], null);
assert.ok(Math.abs(ratio[1] - 200 / 1.5) < 1e-10);
assert.equal(ratio[2], 120);
assert.ok(Math.abs(ratio[3] - 4000 / 35) < 1e-10);
assert.deepEqual(evaluateCustomFormula(bars, "Volume / SMA_VOL(2)"), [null, 200 / 150, null, null]);
assert.deepEqual(evaluateCustomFormula(bars, "Close / (2 + 3)"), [2, 4, 6, 8]);
assert.deepEqual(evaluateCustomFormula(bars, "Close / 0"), [null, null, null, null]);
assert.throws(() => evaluateCustomFormula(bars, "globalThis.alert(1)"));
assert.throws(() => evaluateCustomFormula(bars, "SMA(0)"));
assert.throws(() => evaluateCustomFormula(bars, "Close +"));
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout
