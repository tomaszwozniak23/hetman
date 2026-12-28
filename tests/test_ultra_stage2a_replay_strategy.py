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


def test_stage2a_replay_and_strategy_math_invariants_and_anti_lookahead() -> None:
    """Verify strict anti-lookahead, capital conservation, SL-before-TP, and all 5 strategies."""
    js = f"""
import assert from "node:assert/strict";
import {{
  STRATEGY_CATALOG,
  buildStrategySignals,
  closeReplayTrade,
  computeReplayStats,
  createReplayState,
  getReplayEquity,
  getVisibleBars,
  openReplayTrade,
  runStrategyBacktest,
  stepReplay,
}} from "{(ROOT / 'web' / 'js' / 'chart_strategy_replay.js').as_uri()}";

function makeTrendWaveBars(n = 320) {{
  const bars = [];
  let px = 100;
  for (let i = 0; i < n; i++) {{
    const dt = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    const wave = Math.sin(i / 14) * 2.8 + (i > 120 && i < 220 ? 0.35 : -0.15);
    const open = px;
    px = Math.max(20, px + wave);
    const high = Math.max(open, px) + 1.4;
    const low = Math.max(1, Math.min(open, px) - 1.3);
    bars.push({{ time: dt, open, high, low, close: px, volume: 40000 + (i * 500) }});
  }}
  return bars;
}}

const barsA = makeTrendWaveBars(320);
const CUT = 170;
const barsB = barsA.map((b, i) =>
  i <= CUT
    ? {{ ...b }}
    : {{ ...b, open: b.open * 4.5, high: b.high * 5.0, low: b.low * 0.2, close: b.close * 0.25 }}
);

// 1. Strict Anti-Lookahead Bias across ALL 5 built-in strategies
for (const strat of STRATEGY_CATALOG) {{
  const sigA = buildStrategySignals(barsA, {{ strategy: strat.id, fastPeriod: strat.fastDefault, slowPeriod: strat.slowDefault }});
  const sigB = buildStrategySignals(barsB, {{ strategy: strat.id, fastPeriod: strat.fastDefault, slowPeriod: strat.slowDefault }});
  for (let i = 0; i <= CUT; i++) {{
    assert.equal(sigA[i], sigB[i], `Lookahead signal leak in ${{strat.id}} at bar ${{i}}`);
  }}

  const resA = runStrategyBacktest(barsA, {{ strategy: strat.id, fastPeriod: strat.fastDefault, slowPeriod: strat.slowDefault, closeAtEnd: false }});
  const resB = runStrategyBacktest(barsB, {{ strategy: strat.id, fastPeriod: strat.fastDefault, slowPeriod: strat.slowDefault, closeAtEnd: false }});
  for (let i = 0; i <= CUT; i++) {{
    assert.equal(
      resA.equityCurve[i].equity,
      resB.equityCurve[i].equity,
      `Lookahead equity leak in ${{strat.id}} at bar ${{i}}: A=${{resA.equityCurve[i].equity}} vs B=${{resB.equityCurve[i].equity}}`,
    );
  }}

  // Capital conservation on full run with closeAtEnd=true
  const full = runStrategyBacktest(barsA, {{ strategy: strat.id, fastPeriod: strat.fastDefault, slowPeriod: strat.slowDefault, initialCapital: 100000, closeAtEnd: true }});
  const sumPnl = full.trades.reduce((acc, t) => acc + t.pnl, 0);
  assert.ok(
    Math.abs((100000 + sumPnl) - full.metrics.finalEquity) <= 0.5,
    `Capital conservation broken in ${{strat.id}}: 100000+${{sumPnl}} != ${{full.metrics.finalEquity}}`,
  );
  for (const [k, v] of Object.entries(full.metrics)) {{
    assert.ok(Number.isFinite(v), `Non-finite metric ${{k}} in ${{strat.id}}`);
  }}
}}

// 2. Bar Replay strict anti-lookahead + conservative SL-before-TP test
const rs = createReplayState(barsA, {{ startIndex: 100, initialCapital: 100000, commissionPct: 0.19 }});
assert.equal(getVisibleBars(rs).length, 101);
const pos = openReplayTrade(rs, {{ side: "LONG", riskPct: 1.0, slAtrMult: 2.0, tpR: 2.0 }});
assert.ok(pos && pos.shares > 0, "Replay trade should open cleanly");
stepReplay(rs, 5);
assert.equal(getVisibleBars(rs).length, 106);
if (rs.position) closeReplayTrade(rs, "MANUAL");
const stats = computeReplayStats(rs);
const replaySumPnl = rs.trades.reduce((a, t) => a + t.pnl, 0);
assert.ok(Math.abs((100000 + replaySumPnl) - getReplayEquity(rs)) <= 0.5, "Replay capital conservation failed");
assert.equal(stats.tradeCount, rs.trades.length);

// 3. Conservative SL-before-TP when a single volatile bar hits BOTH SL and TP
const trapBars = barsA.slice(0, 60).map((b) => ({{ ...b }}));
trapBars.push({{
  time: "2024-03-02",
  open: trapBars[59].close,
  high: trapBars[59].close * 1.5,
  low: trapBars[59].close * 0.5,
  close: trapBars[59].close * 1.2,
  volume: 999999,
}});
const rsTrap = createReplayState(trapBars, {{ startIndex: 59, initialCapital: 100000, commissionPct: 0.0 }});
openReplayTrade(rsTrap, {{ side: "LONG", riskPct: 2.0, slAtrMult: 1.5, tpR: 2.0 }});
const closed = stepReplay(rsTrap, 1);
assert.equal(closed.length, 1);
assert.equal(closed[0].reason, "STOP_LOSS", "Conservative fill MUST trigger STOP_LOSS before TAKE_PROFIT on same bar");

console.log(JSON.stringify({{ ok: true, strategiesTested: STRATEGY_CATALOG.length, replayTrades: rs.trades.length }}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"Stage 2A Node test failed:\n{proc.stderr}\n{proc.stdout}"
    data = json.loads(proc.stdout)
    assert data["ok"] is True
    assert data["strategiesTested"] == 5


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage2a_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage2a_playwright_e2e_bar_replay_and_strategy_tester(stage2a_server: str) -> None:
    """Full Chromium E2E test of Bar Replay paper trading + Strategy Tester on charts.html."""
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
                if resp.status >= 400 and resp.url.startswith(stage2a_server)
                else None,
            )

            page.goto(f"{stage2a_server}/charts.html?ticker=PKO", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#open-ultra-studio", timeout=10000)
            if not page.locator("#ultra-replay-strategy-studio").is_visible():
                page.click("#open-ultra-studio")
                page.wait_for_selector("#ultra-replay-strategy-studio", state="visible", timeout=10000)
                page.wait_for_timeout(450)
            page.wait_for_selector("#ultra-replay-strategy-studio", timeout=10000)
            page.wait_for_timeout(600)

            # 1. Bar Replay E2E: open LONG, advance 5 candles, close manually, verify trade row
            page.click("#replay-buy-btn")
            page.click("#replay-step5-btn")
            page.click("#replay-close-btn")
            page.wait_for_timeout(200)
            replay_rows = page.locator("#replay-trades-body tr").count()
            assert replay_rows >= 1, "Expected at least 1 closed paper trade in Bar Replay"
            assert "#" in page.inner_text("#replay-trades-body"), "Trade journal did not record closed trade"

            # 2. Strategy Tester E2E: switch tab, run 3 strategies, verify KPIs + Plotly equity curve
            page.click("#ultra-tab-strategy")
            page.wait_for_timeout(250)
            for strat_id in ("ema_cross", "donchian_turtle", "rsi_reversion"):
                page.select_option("#strat-select", strat_id)
                page.click("#strat-run-btn")
                page.wait_for_timeout(200)
                kpi_count = page.locator("#strat-kpi-grid .ultra-kpi-card").count()
                assert kpi_count == 8, f"Expected 8 strategy KPI cards for {strat_id}, got {kpi_count}"
            assert page.locator("#strat-equity-plot.js-plotly-plot, #strat-equity-plot .plot-container").count() >= 1, "Plotly equity curve did not mount"

            # 3. Layout check (no horizontal overflow on 1440px)
            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 12, f"Horizontal overflow on charts.html: {ov}"

            assert not page_errors, f"Stage 2A page errors: {page_errors}"
            assert not console_errors, f"Stage 2A console errors: {console_errors}"
            assert not local_http_errors, f"Stage 2A local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
