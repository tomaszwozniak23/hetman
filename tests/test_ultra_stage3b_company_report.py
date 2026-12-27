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


def test_stage3b_company_report_qtmath_mc_crr_and_maker_checker_gates() -> None:
    """Verify qtmath invariants, CRR binomial tree identities, deterministic MC, and Maker-Checker catching corrupted data."""
    js_template = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildCompanyReportModel,
  computeBinomialTree1Y,
  computeQtMathAudit,
  computeSeasonalityMatrix,
  computeVolumeProfilePoc,
  runFundamentalMonteCarlo,
  runMakerCheckerAudit,
  runPriceBlockBootstrapMc,
} from "__MOD__";

const bundle = JSON.parse(fs.readFileSync("__BUNDLE__", "utf8"));
const ale = bundle.companies.find((c) => c.ticker === "ALE") || bundle.companies[0];
const detailPath = "__WEB__/" + (ale.detail_file.startsWith("data/") ? ale.detail_file : "data/" + ale.detail_file);
const detail = JSON.parse(fs.readFileSync(detailPath, "utf8"));

// 1. Full real-company report assembly
const model = buildCompanyReportModel(ale, detail, { waccPct: 10.0, positionPln: 50000, author: "Test Desk" });
assert.equal(model.ticker, ale.ticker);
assert.equal(model.scenarios.length, 3);
assert.ok(model.evPrice12m > 0 && Number.isFinite(model.evPrice12m));
assert.equal(model.audit.checks.length, 8);

// 2. qtmath invariants
const qt = model.qt;
assert.equal(qt.valid, true);
assert.ok(qt.psrPct >= 0 && qt.psrPct <= 100);
assert.ok(qt.dsrPct >= 0 && qt.dsrPct <= 100);
assert.ok(qt.es95Pct >= qt.var95Pct - 1e-6, "Expected Shortfall must be >= VaR");
assert.ok(qt.impact250kBps > qt.impact50kBps, "250k impact must exceed 50k impact");
const expDrag = 0.5 * Math.pow(qt.annVolPct / 100, 2) * 100;
assert.ok(Math.abs(qt.volDragPct - expDrag) < 0.15, "Volatility drag mismatch");

// 3. CRR 1Y Binomial Tree identities (u * d == 1, P10 <= P50 <= P90)
const tree = computeBinomialTree1Y({ spot: 100, volAnnPct: 28, rfPct: 5.0, driftAnnPct: 9.0, steps: 12 });
assert.ok(Math.abs(tree.u * tree.d - 1.0) < 1e-3);
assert.ok(tree.p10 <= tree.p50 && tree.p50 <= tree.p90);
assert.ok(Math.abs(tree.evRn - 100 * Math.exp(0.05)) < 0.25, `Risk-neutral EV drift mismatch: ${tree.evRn}`);

// 4. Deterministic Monte Carlo reproducibility
const mcA = runFundamentalMonteCarlo(ale, { waccPct: 10, nPaths: 600, seed: 777 });
const mcB = runFundamentalMonteCarlo(ale, { waccPct: 10, nPaths: 600, seed: 777 });
assert.equal(mcA.median, mcB.median);
assert.equal(mcA.probAbovePricePct, mcB.probAbovePricePct);

const pxA = runPriceBlockBootstrapMc(detail.history, { nPaths: 500, seed: 888 });
const pxB = runPriceBlockBootstrapMc(detail.history, { nPaths: 500, seed: 888 });
assert.equal(pxA.median, pxB.median);
assert.ok(pxA.cvar95Price <= pxA.var95Price + 1e-6);

// 5. Volume Profile POC & Seasonality sanity
const poc = computeVolumeProfilePoc(detail.history);
assert.ok(poc !== null && poc > 0);
const seas = computeSeasonalityMatrix(detail.history);
assert.ok(seas.cells.length > 0);

// 6. Adversarial Maker-Checker test: corrupted price & inverted scenarios MUST trigger FAIL gates
const badCompany = { ...ale, price: ale.price * 2.5, fv_3y_bear: 200, fv_3y_base: 100, fv_3y_bull: 50, avg_turnover_20d: 10000 };
const badAudit = runMakerCheckerAudit(badCompany, detail, qt, model.rdcf, mcA);
const failedIds = badAudit.checks.filter((c) => c.status === "FAIL").map((c) => c.id);
assert.ok(failedIds.includes("price_reconcile"), "Maker-Checker must FAIL on 2.5x price mismatch");
assert.ok(failedIds.includes("scenario_mono"), "Maker-Checker must FAIL on inverted bear/base/bull");
assert.ok(failedIds.includes("liquidity"), "Maker-Checker must FAIL on illiquid turnover");
assert.equal(badAudit.overall, "AUDIT CAUTION / REJECT");

console.log(JSON.stringify({ ok: true, ticker: ale.ticker, overall: model.audit.overall, failedIds }));
"""
    js = (
        js_template.replace("__MOD__", (ROOT / "web" / "js" / "company_report_engine.js").as_uri())
        .replace("__BUNDLE__", (ROOT / "web" / "data" / "stocks_bundle.json").as_posix())
        .replace("__WEB__", WEB.as_posix())
    )
    proc = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0, f"Stage 3B Node test failed:\n{proc.stderr}\n{proc.stdout}"
    assert json.loads(proc.stdout)["ok"] is True


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage3b_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage3b_playwright_e2e_company_report_5_sheets_and_maker_checker(stage3b_server: str) -> None:
    """Chromium E2E test of web/report.html: 5 A4 sheets, 5 ECharts canvases, Maker-Checker banner, company switch, home nav."""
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
                if resp.status >= 400 and resp.url.startswith(stage3b_server)
                else None,
            )

            page.goto(f"{stage3b_server}/report.html?ticker=ALE", wait_until="load", timeout=30000)
            page.wait_for_selector("#rep-ticker-select option", state="attached", timeout=10000)
            page.wait_for_timeout(750)

            assert page.locator(".rep-sheet").count() == 5, "Expected 5 A4 report sheets"
            assert "MAKER-CHECKER AUDIT" in page.inner_text("#rep-mc-banner")
            assert page.locator("#rep-s1-kpis .rep-kpi").count() == 6
            assert page.locator("#rep-s2-audit-notes li").count() == 8
            for chart_id in ("#rep-chart-cfo", "#rep-chart-mc-fund", "#rep-chart-mc-price", "#rep-chart-rel", "#rep-chart-season"):
                assert page.locator(f"{chart_id} canvas").count() >= 1, f"Missing ECharts canvas in {chart_id}"

            # Switch to PKO (bank without positive FCF) and verify clean fallback + re-render
            page.select_option("#rep-ticker-select", "PKO")
            page.wait_for_timeout(650)
            assert "PKO" in page.inner_text("#rep-s1-title")

            # Verify zero horizontal overflow on 1440px
            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 12, f"Horizontal overflow on report.html: {ov}"

            # Verify home navigation works
            page.locator('header a[href="index.html"]').first.click()
            page.wait_for_url("**/index.html", timeout=10000)

            assert not page_errors, f"Stage 3B page errors: {page_errors}"
            assert not console_errors, f"Stage 3B console errors: {console_errors}"
            assert not local_http_errors, f"Stage 3B local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
