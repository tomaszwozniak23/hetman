from __future__ import annotations

import functools
import http.server
import json
import math
import subprocess
import threading
from pathlib import Path
from typing import Iterator

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def _py_forward_dcf(
    fcf_mln: float,
    growth_pct: float,
    wacc_pct: float,
    term_g_pct: float,
    years: int,
    net_debt_mln: float,
    shares_mln: float,
    mid_year: bool,
) -> float:
    g = growth_pct / 100.0
    wacc = wacc_pct / 100.0
    gi = term_g_pct / 100.0
    pv_cf = 0.0
    fcf = fcf_mln
    for t in range(1, years + 1):
        fcf *= 1.0 + g
        exp = (t - 0.5) if mid_year else float(t)
        pv_cf += fcf / ((1.0 + wacc) ** exp)
    tv = (fcf * (1.0 + gi)) / (wacc - gi)
    pv_tv = tv / ((1.0 + wacc) ** years)
    return (pv_cf + pv_tv - net_debt_mln) / shares_mln


def test_stage2c_reverse_dcf_golden_reference_and_all_140_gpw_companies() -> None:
    """Verify Python-vs-JS DCF golden match, bisection round-trip, monotonicity, and 140-company sweep."""
    golden_cases = [
        {"fcfMln": 1200.0, "growthPct": 8.5, "waccPct": 10.0, "terminalGrowthPct": 2.5, "years": 5, "netDebtMln": 1500.0, "sharesMln": 1050.0, "midYear": True},
        {"fcfMln": 450.0, "growthPct": 14.0, "waccPct": 11.2, "terminalGrowthPct": 3.0, "years": 7, "netDebtMln": -800.0, "sharesMln": 98.0, "midYear": False},
        {"fcfMln": 80.0, "growthPct": -3.0, "waccPct": 9.5, "terminalGrowthPct": 2.0, "years": 10, "netDebtMln": 120.0, "sharesMln": 25.0, "midYear": True},
    ]

    js_template = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildReverseDcfSensitivityGrid,
  buildValuationFootballField,
  computeForwardDcfEquityPerShare,
  computeSectorBenchmarks,
  resolveCapitalStructure,
  resolveCashFlowBase,
  solveReverseDcfImpliedGrowth,
} from "__MOD__";

const goldenCases = __CASES__;
const goldenOut = goldenCases.map((c) => computeForwardDcfEquityPerShare(c).fairValue);

// 1. Round-trip identity: DCF(ReverseDCF(price)) == price + monotonicity checks
for (const c of goldenCases) {
  const targetPrice = computeForwardDcfEquityPerShare(c).fairValue;
  const solved = solveReverseDcfImpliedGrowth({ ...c, price: targetPrice });
  assert.equal(solved.converged, true, "Bisection failed to converge on synthetic fair price");
  assert.ok(Math.abs(solved.impliedGrowthPct - c.growthPct) < 0.02, `Implied g mismatch: ${solved.impliedGrowthPct} vs ${c.growthPct}`);

  // Higher WACC => strictly higher required growth
  const hiWacc = solveReverseDcfImpliedGrowth({ ...c, waccPct: c.waccPct + 1.5, price: targetPrice });
  assert.ok(hiWacc.impliedGrowthPct > solved.impliedGrowthPct, "Monotonicity broken: higher WACC must require higher g*");

  // Higher terminal growth => strictly lower required explicit growth
  const hiTerm = solveReverseDcfImpliedGrowth({ ...c, terminalGrowthPct: c.terminalGrowthPct + 0.75, price: targetPrice });
  assert.ok(hiTerm.impliedGrowthPct < solved.impliedGrowthPct, "Monotonicity broken: higher g_inf must require lower g*");

  // Higher market price => strictly higher required growth
  const hiPx = solveReverseDcfImpliedGrowth({ ...c, price: targetPrice * 1.25 });
  assert.ok(hiPx.impliedGrowthPct > solved.impliedGrowthPct, "Monotonicity broken: higher price must require higher g*");
}

// 2. Full 140-company GPW sweep (real data from stocks_bundle.json)
const bundle = JSON.parse(fs.readFileSync("__BUNDLE__", "utf8"));
const companies = bundle.companies;
assert.ok(companies.length >= 100);
const benchmarks = computeSectorBenchmarks(companies);

let validRdcfCount = 0;
let validFfCount = 0;
for (const c of companies) {
  const cap = resolveCapitalStructure(c);
  const cf = resolveCashFlowBase(c, "auto");
  const rdcf = solveReverseDcfImpliedGrowth({
    price: cap.price,
    fcfMln: cf.value,
    waccPct: 10.0,
    terminalGrowthPct: 2.5,
    years: 5,
    netDebtMln: cap.netDebtMln,
    sharesMln: cap.sharesMln,
    historicalGrowthPct: c.rev_cagr_3y_pct,
  });
  if (rdcf.impliedGrowthPct !== null) {
    assert.ok(Number.isFinite(rdcf.impliedGrowthPct), `Non-finite implied g for ${c.ticker}`);
    validRdcfCount++;
  }

  const ff = buildValuationFootballField(c, benchmarks, null, { waccPct: 10.0, terminalGrowthPct: 2.5, years: 5 });
  if (ff.ranges.length > 0) validFfCount++;
  for (const r of ff.ranges) {
    assert.ok(Number.isFinite(r.low) && Number.isFinite(r.mid) && Number.isFinite(r.high), `Non-finite FF bar in ${c.ticker}`);
    assert.ok(r.low > 0 && r.low <= r.mid + 1e-6 && r.mid <= r.high + 1e-6, `Invalid FF ordering in ${c.ticker}:${r.id} -> ${r.low}/${r.mid}/${r.high}`);
  }

  const grid = buildReverseDcfSensitivityGrid({
    price: cap.price,
    fcfMln: cf.value,
    waccPct: 10.0,
    terminalGrowthPct: 2.5,
    years: 5,
    netDebtMln: cap.netDebtMln,
    sharesMln: cap.sharesMln,
  });
  assert.equal(grid.matrix.length, 5);
  assert.equal(grid.matrix[0].length, 5);
}

console.log(JSON.stringify({ goldenOut, companyCount: companies.length, validRdcfCount, validFfCount }));
"""
    js = (
        js_template.replace("__MOD__", (ROOT / "web" / "js" / "stocks_valuation_lab.js").as_uri())
        .replace("__CASES__", json.dumps(golden_cases))
        .replace("__BUNDLE__", (ROOT / "web" / "data" / "stocks_bundle.json").as_posix())
    )

    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"Stage 2C Node test failed:\n{proc.stderr}\n{proc.stdout}"
    data = json.loads(proc.stdout)

    # Cross-language check against independent Python DCF formula
    for case, js_fv in zip(golden_cases, data["goldenOut"], strict=True):
        py_fv = _py_forward_dcf(
            case["fcfMln"],
            case["growthPct"],
            case["waccPct"],
            case["terminalGrowthPct"],
            case["years"],
            case["netDebtMln"],
            case["sharesMln"],
            case["midYear"],
        )
        assert math.isclose(js_fv, py_fv, rel_tol=1e-9, abs_tol=1e-9), f"DCF JS vs Python mismatch: {js_fv} vs {py_fv}"

    assert data["validRdcfCount"] >= 80, f"Too few companies with valid Reverse DCF: {data['validRdcfCount']}"
    assert data["validFfCount"] >= 120, f"Too few companies with Football Field: {data['validFfCount']}"


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage2c_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage2c_playwright_e2e_reverse_dcf_and_football_field(stage2c_server: str) -> None:
    """Chromium E2E test for Reverse DCF & Valuation Football Field on stocks.html."""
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
                if resp.status >= 400 and resp.url.startswith(stage2c_server)
                else None,
            )

            page.route("**/*fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
            page.route("**/*fonts.gstatic.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
            page.goto(f"{stage2c_server}/stocks.html?ticker=ALE", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#val-ticker-select option", state="attached", timeout=10000)
            page.wait_for_timeout(600)

            opt_count = page.locator("#val-ticker-select option").count()
            assert opt_count >= 100, f"Expected 100+ GPW tickers in Valuation Lab, got {opt_count}"
            assert page.locator("#val-kpi-grid .ultra-kpi-card").count() == 6
            assert page.locator("#val-football-chart canvas").count() >= 1, "Football Field ECharts canvas missing"
            assert page.locator("#val-rdcf-curve-chart canvas").count() >= 1, "Reverse DCF ECharts canvas missing"
            assert page.locator("#val-sens-body tr").count() == 5, "Sensitivity matrix must have 5 rows"

            # Verify live WACC sensitivity reacts monotonically in UI
            kpi_before = page.locator("#val-kpi-grid .ultra-kpi-card").nth(1).inner_text()
            if not page.locator("#val-wacc").is_visible():
                if not page.locator("#ultra-valuation-lab").is_visible():
                    page.click('[data-tab="company"]')
                    page.wait_for_timeout(300)
                    page.click('[data-company-subtab="finances"]')
                    page.wait_for_timeout(350)
                if not page.locator("#val-wacc").is_visible() and page.locator("#val-toggle-collapse").count():
                    page.click("#val-toggle-collapse")
                    page.wait_for_timeout(300)
                page.wait_for_selector("#val-wacc", state="visible", timeout=10000)
            page.fill("#val-wacc", "12.5")
            page.click("#val-run-btn")
            page.wait_for_timeout(250)
            kpi_after = page.locator("#val-kpi-grid .ultra-kpi-card").nth(1).inner_text()
            assert kpi_before != kpi_after, f"Implied growth KPI did not update after WACC change: {kpi_before}"

            # Switch to a major bank (PKO) to verify graceful P/B + P/E fallback without errors
            page.select_option("#val-ticker-select", "PKO")
            page.wait_for_timeout(450)
            assert "PKO" in page.inner_text("#val-status-bar")
            assert page.locator("#val-football-chart canvas").count() >= 1

            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 12, f"Horizontal overflow on stocks.html: {ov}"

            assert not page_errors, f"Stage 2C page errors: {page_errors}"
            assert not console_errors, f"Stage 2C console errors: {console_errors}"
            assert not local_http_errors, f"Stage 2C local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
