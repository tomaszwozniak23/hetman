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


def test_stage2d_alert_scanner_logic_invariants_and_140_gpw_sweep() -> None:
    """Verify operators, null safety, AND/OR monotonicity, CSV export, and all 4 presets on 140 GPW stocks."""
    js_template = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  BUILTIN_ALERT_PRESETS,
  evaluateRule,
  exportScanResultsToCsv,
  scanCompaniesWithRules,
} from "__MOD__";

// 1. Operator exactness & strict null/NaN rejection
const sample = { ticker: "TST", rsi_14: 35, upside_pro_pct: 22.5, pe: null, roe_pct: Number.NaN };
assert.equal(evaluateRule(sample, { field: "rsi_14", op: "lt", value: 40 }), true);
assert.equal(evaluateRule(sample, { field: "rsi_14", op: "lte", value: 35 }), true);
assert.equal(evaluateRule(sample, { field: "rsi_14", op: "gt", value: 35 }), false);
assert.equal(evaluateRule(sample, { field: "rsi_14", op: "eq", value: 35 }), true);
assert.equal(evaluateRule(sample, { field: "upside_pro_pct", op: "between", value: 15, valueMax: 30 }), true);
assert.equal(evaluateRule(sample, { field: "upside_pro_pct", op: "between", value: 30, valueMax: 15 }), true);
assert.equal(evaluateRule(sample, { field: "pe", op: "lt", value: 100 }), false, "null MUST NOT coerce to 0");
assert.equal(evaluateRule(sample, { field: "roe_pct", op: "lte", value: 100 }), false, "NaN MUST NOT match");

// 2. Real 140-company GPW sweep & AND/OR set monotonicity
const bundle = JSON.parse(fs.readFileSync("__BUNDLE__", "utf8"));
const companies = bundle.companies;
assert.ok(companies.length >= 100);

const r1 = { field: "dist_ema200_pct", op: "gt", value: 0 };
const r2 = { field: "upside_pro_pct", op: "gt", value: 10 };
const s1 = scanCompaniesWithRules(companies, [r1], { combinator: "AND" });
const s2 = scanCompaniesWithRules(companies, [r2], { combinator: "AND" });
const sAnd = scanCompaniesWithRules(companies, [r1, r2], { combinator: "AND" });
const sOr = scanCompaniesWithRules(companies, [r1, r2], { combinator: "OR" });

assert.ok(sAnd.matchCount <= Math.min(s1.matchCount, s2.matchCount), "AND count must be <= min(r1, r2)");
assert.ok(sOr.matchCount >= Math.max(s1.matchCount, s2.matchCount), "OR count must be >= max(r1, r2)");
assert.equal(sAnd.matchCount + sOr.matchCount, s1.matchCount + s2.matchCount, "Inclusion-Exclusion identity broken");

// 3. All 4 built-in presets run cleanly and produce valid CSV
const presetCounts = {};
for (const p of BUILTIN_ALERT_PRESETS) {
  const res = scanCompaniesWithRules(companies, p.rules, { combinator: p.combinator });
  assert.equal(res.totalScanned, companies.length);
  presetCounts[p.id] = res.matchCount;
  const csv = exportScanResultsToCsv(res);
  assert.ok(csv.startsWith("Ticker,Nazwa,Sektor,"));
  assert.equal(csv.trim().split("\n").length, res.matchCount + 1);
}

console.log(JSON.stringify({ ok: true, scanned: companies.length, presetCounts }));
"""
    js = js_template.replace(
        "__MOD__", (ROOT / "web" / "js" / "watchlist_alert_scanner.js").as_uri()
    ).replace(
        "__BUNDLE__", (ROOT / "web" / "data" / "stocks_bundle.json").as_posix()
    )

    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"Stage 2D Node test failed:\n{proc.stderr}\n{proc.stdout}"
    data = json.loads(proc.stdout)
    assert data["ok"] is True


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage2d_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage2d_playwright_e2e_alert_scanner_and_localstorage_persistence(stage2d_server: str) -> None:
    """Chromium E2E test of Rule Builder, presets, localStorage save/reload persistence on watchlist.html."""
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
                if resp.status >= 400 and resp.url.startswith(stage2d_server)
                else None,
            )

            page.goto(f"{stage2d_server}/watchlist.html", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#ultra-alert-scanner", timeout=10000)
            page.click("#alert-toggle-collapse")
            page.wait_for_timeout(500)

            assert "Przeskanowano" in page.inner_text("#alert-status-bar")
            assert page.locator("#alert-presets-bar .ultra-preset-chip").count() == 4
            assert page.locator("#alert-kpi-grid .ultra-kpi-card").count() == 4

            # Click preset, add custom rule, save alert to localStorage
            page.click('[data-preset-id="dividend_fortress"]')
            page.click("#alert-add-rule-btn")
            assert page.locator("#alert-rules-list .ultra-rule-row").count() == 4

            page.fill("#alert-save-name", "E2E Dywidenda GPW")
            page.click("#alert-save-btn")
            page.wait_for_timeout(150)
            assert "E2E Dywidenda GPW" in page.inner_text("#alert-saved-list")

            # Reload page and verify localStorage persistence
            page.reload(wait_until="networkidle", timeout=30000)
            page.click("#alert-toggle-collapse")
            page.wait_for_timeout(450)
            assert "E2E Dywidenda GPW" in page.inner_text("#alert-saved-list"), "Saved alert did not persist in localStorage"

            # Switch to OR mode so we are guaranteed matching rows with action links
            page.select_option("#alert-combinator", "OR")
            page.click("#alert-scan-btn")
            page.wait_for_timeout(200)
            assert page.locator("#alert-results-body tr").count() >= 5
            assert page.locator('#alert-results-body a[href^="charts.html?ticker="]').count() >= 5

            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 12, f"Horizontal overflow on watchlist.html: {ov}"

            assert not page_errors, f"Stage 2D page errors: {page_errors}"
            assert not console_errors, f"Stage 2D console errors: {console_errors}"
            assert not local_http_errors, f"Stage 2D local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
