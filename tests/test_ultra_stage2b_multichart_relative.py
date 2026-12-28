from __future__ import annotations

import functools
import http.server
import json
import subprocess
import threading
from pathlib import Path
from typing import Iterator

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def test_stage2b_multichart_relative_math_anti_lookahead_and_3d_surface() -> None:
    """Verify OHLC aggregation invariants, A/A identities, scaling invariance, anti-lookahead, and 3D matrix."""
    js = f"""
import assert from "node:assert/strict";
import {{
  aggregateOhlcBars,
  alignBarSeries,
  computeRelative3DSurface,
  computeRelativeSeries,
  estimateOuHalfLife,
}} from "{(ROOT / 'web' / 'js' / 'chart_multichart_relative.js').as_uri()}";

function makeSeries(n = 200, seedStart = 17, drift = 0.001, basePx = 100) {{
  const bars = [];
  let px = basePx;
  let seed = seedStart;
  const rand = () => {{ seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; }};
  const d = new Date(Date.UTC(2025, 0, 2));
  while (bars.length < n) {{
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) {{
      const open = px;
      const ret = drift + (rand() - 0.5) * 0.04;
      px = Math.max(5, px * Math.exp(ret));
      const high = Math.max(open, px) * (1 + rand() * 0.01);
      const low = Math.max(1, Math.min(open, px) * (1 - rand() * 0.01));
      bars.push({{
        time: d.toISOString().slice(0, 10),
        open,
        high,
        low,
        close: px,
        volume: Math.round(20000 + rand() * 80000),
      }});
    }}
    d.setUTCDate(d.getUTCDate() + 1);
  }}
  return bars;
}}

const barsA = makeSeries(200, 101, 0.0012, 120);
const barsB = makeSeries(200, 202, 0.0004, 60);

// 1. D1 -> W1 & M1 aggregation exact invariants
const w1 = aggregateOhlcBars(barsA, "W1");
const m1 = aggregateOhlcBars(barsA, "M1");
assert.ok(w1.length > 20 && w1.length < barsA.length / 3);
assert.ok(m1.length >= 6 && m1.length < w1.length);
const sumVolD1 = barsA.reduce((a, b) => a + b.volume, 0);
assert.equal(w1.reduce((a, b) => a + b.volume, 0), sumVolD1, "W1 volume conservation failed");
assert.equal(m1.reduce((a, b) => a + b.volume, 0), sumVolD1, "M1 volume conservation failed");
assert.equal(w1[0].open, barsA[0].open);
assert.equal(w1[w1.length - 1].close, barsA[barsA.length - 1].close);
assert.ok(Math.abs(Math.max(...w1.map((b) => b.high)) - Math.max(...barsA.map((b) => b.high))) < 1e-9);
assert.ok(Math.abs(Math.min(...w1.map((b) => b.low)) - Math.min(...barsA.map((b) => b.low))) < 1e-9);

// 2. Self-ratio identity A / A -> ratio=1, Z=0, corr=1, beta=1
const selfRel = computeRelativeSeries(barsA, barsA, {{ zWindow: 40, corrWindow: 40 }});
assert.equal(selfRel.count, barsA.length);
assert.ok(Math.abs(selfRel.summary.latestRatio - 1.0) < 1e-9);
assert.ok(Math.abs(selfRel.summary.latestZScore) < 1e-9);
assert.ok(Math.abs(selfRel.summary.latestCorr - 1.0) < 1e-6);
assert.ok(Math.abs(selfRel.summary.latestBeta - 1.0) < 1e-6);

// 3. Scale invariance: (2 * A) / B has exact 2x ratio, identical Z-Score & correlation
const barsA2 = barsA.map((b) => ({{ ...b, open: b.open * 2, high: b.high * 2, low: b.low * 2, close: b.close * 2 }}));
const rel1 = computeRelativeSeries(barsA, barsB, {{ zWindow: 50, corrWindow: 50 }});
const rel2 = computeRelativeSeries(barsA2, barsB, {{ zWindow: 50, corrWindow: 50 }});
assert.ok(Math.abs(rel2.summary.latestRatio - 2 * rel1.summary.latestRatio) < 1e-3);
assert.ok(Math.abs(rel2.summary.latestZScore - rel1.summary.latestZScore) < 1e-6);
assert.ok(Math.abs(rel2.summary.latestCorr - rel1.summary.latestCorr) < 1e-6);
assert.ok(Math.abs(rel2.summary.latestBeta - rel1.summary.latestBeta) < 1e-6);

// 4. Strict Anti-Lookahead Bias on Relative Series (corrupt t > 120)
const CUT = 120;
const barsAShock = barsA.map((b, i) => (i <= CUT ? {{ ...b }} : {{ ...b, close: b.close * 6.0 }}));
const barsBShock = barsB.map((b, i) => (i <= CUT ? {{ ...b }} : {{ ...b, close: b.close * 0.15 }}));
const relClean = computeRelativeSeries(barsA, barsB, {{ zWindow: 40, corrWindow: 40 }});
const relShock = computeRelativeSeries(barsAShock, barsBShock, {{ zWindow: 40, corrWindow: 40 }});
for (const idx of [50, 80, 119, 120]) {{
  assert.ok(Math.abs(relClean.ratio[idx] - relShock.ratio[idx]) < 1e-12, `Ratio lookahead at ${{idx}}`);
  assert.ok(Math.abs(relClean.zScore[idx] - relShock.zScore[idx]) < 1e-9, `Z-Score lookahead at ${{idx}}`);
  assert.ok(Math.abs(relClean.rollingCorr[idx] - relShock.rollingCorr[idx]) < 1e-9, `Corr lookahead at ${{idx}}`);
  assert.ok(Math.abs(relClean.rollingBeta[idx] - relShock.rollingBeta[idx]) < 1e-9, `Beta lookahead at ${{idx}}`);
}}

// 5. OU Half-Life sanity check on synthetic mean-reverting AR(1) series (phi = 0.9 -> HL ~ 6.58)
const mr = [0];
let mrSeed = 1337;
const mrRand = () => {{ mrSeed = (mrSeed * 1664525 + 1013904223) >>> 0; return mrSeed / 0x100000000; }};
for (let i = 1; i < 600; i++) mr.push(0.9 * mr[i - 1] + (mrRand() - 0.5) * 0.2);
const hl = estimateOuHalfLife(mr);
assert.ok(hl !== null && hl > 3.5 && hl < 14, `Unexpected OU half-life: ${{hl}}`);

// 6. 3D Surface matrix integrity across all 3 modes
for (const mode of ["zscore", "corr", "spread"]) {{
  const s3d = computeRelative3DSurface(barsA, barsB, {{ mode, maxPoints: 60 }});
  assert.equal(s3d.x.length, 60);
  assert.equal(s3d.y.length, 6);
  assert.equal(s3d.z.length, 6);
  for (const row of s3d.z) {{
    assert.equal(row.length, 60);
    for (const v of row) assert.ok(Number.isFinite(v), `Non-finite 3D value in mode ${{mode}}`);
  }}
}}

console.log(JSON.stringify({{ ok: true, w1Len: w1.length, hl }}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"Stage 2B Node test failed:\n{proc.stderr}\n{proc.stdout}"
    assert json.loads(proc.stdout)["ok"] is True


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage2b_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage2b_playwright_e2e_multichart_relative_and_3d_surface(stage2b_server: str) -> None:
    """Chromium E2E test for Multi-Chart 2x1, Relative A/B chart, and 3D Surface on charts.html."""
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page_errors: list[str] = []
            console_errors: list[str] = []
            local_http_errors: list[str] = []
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error" and "ERR_NAME_NOT_RESOLVED" not in msg.text
                else None,
            )
            page.on(
                "response",
                lambda resp: local_http_errors.append(f"{resp.status} {resp.url}")
                if resp.status >= 400 and resp.url.startswith(stage2b_server)
                else None,
            )

            page.goto(f"{stage2b_server}/charts.html?ticker=PKO", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#open-ultra-studio", timeout=10000)
            if not page.locator("#ultra-replay-strategy-studio").is_visible():
                page.click("#open-ultra-studio")
                page.wait_for_selector("#ultra-replay-strategy-studio", state="visible", timeout=10000)
                page.wait_for_timeout(400)
            page.wait_for_selector("#ultra-tab-multichart", timeout=10000)
            page.click("#ultra-tab-multichart")
            page.wait_for_timeout(800)

            # 1. Verify both Multi-Chart panes rendered canvases (W1 + D1)
            assert page.locator("#mc-left-chart canvas").count() >= 1, "Left Multi-Chart canvas missing"
            assert page.locator("#mc-right-chart canvas").count() >= 1, "Right Multi-Chart canvas missing"

            # 2. Switch to synchronized A vs B layout and verify re-render
            page.select_option("#mc-layout-mode", "pair_sync")
            page.wait_for_timeout(350)
            assert page.locator("#mc-left-chart canvas").count() >= 1
            assert page.locator("#mc-right-chart canvas").count() >= 1

            # 3. Verify 6 KPI cards + Plotly 2D Relative chart + Plotly 3D Surface across modes
            assert page.locator("#mc-kpi-grid .ultra-kpi-card").count() == 6, "Expected 6 relative KPI cards"
            assert page.locator("#mc-relative-plot.js-plotly-plot, #mc-relative-plot .plot-container").count() >= 1
            for mode_3d in ("zscore", "corr", "spread"):
                page.select_option("#mc-3d-mode", mode_3d)
                page.wait_for_timeout(250)
                assert page.locator("#mc-surface-3d-plot.js-plotly-plot, #mc-surface-3d-plot .plot-container").count() >= 1

            # 4. Layout check (zero horizontal overflow)
            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 12, f"Horizontal overflow on charts.html Stage 2B: {ov}"

            assert not page_errors, f"Stage 2B page errors: {page_errors}"
            assert not console_errors, f"Stage 2B console errors: {console_errors}"
            assert not local_http_errors, f"Stage 2B local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
