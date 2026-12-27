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


def test_stage3a_investor_profiler_archetypes_and_140_gpw_matching() -> None:
    """Verify all 18 questions, distinct archetype classification, and live 140-stock + 12-ETF matching."""
    js_template = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  INVESTOR_ARCHETYPES,
  PROFILER_AXES,
  PROFILER_QUESTIONS,
  evaluateInvestorProfile,
  matchEtfsForProfile,
  matchStocksForProfile,
} from "__MOD__";

assert.equal(PROFILER_QUESTIONS.length, 18);
assert.equal(PROFILER_AXES.length, 6);
assert.equal(Object.keys(INVESTOR_ARCHETYPES).length, 7);

const stocks = JSON.parse(fs.readFileSync("__STOCKS__", "utf8")).companies;
const etfs = JSON.parse(fs.readFileSync("__ETFS__", "utf8")).etfs;

function fillAll(idx) {
  const ans = {};
  for (const q of PROFILER_QUESTIONS) ans[q.id] = idx;
  return ans;
}

// Conservative/passive profile vs aggressive/active profile must yield different archetypes & risk scores
const pLow = evaluateInvestorProfile(fillAll(0));
const pHigh = evaluateInvestorProfile(fillAll(3));
assert.ok(pLow.axes.risk < pHigh.axes.risk, "Aggressive profile must have higher risk score");
assert.notEqual(pLow.archetype.id, pHigh.archetype.id, "Extreme profiles must classify into distinct archetypes");

// Dividend-oriented answers
const divAns = fillAll(1);
divAns.q3_goal = 1;
divAns.q8_philosophy = 1;
divAns.q13_dividends = 0;
divAns.q15_governance = 1;
const pDiv = evaluateInvestorProfile(divAns);

for (const prof of [pLow, pDiv, pHigh]) {
  for (const ax of PROFILER_AXES) {
    assert.ok(prof.axes[ax.id] >= 0 && prof.axes[ax.id] <= 100, `Axis ${ax.id} out of bounds`);
  }
  const matched = matchStocksForProfile(stocks, prof, 10);
  assert.equal(matched.recommended.length, 10);
  assert.equal(matched.avoided.length, 10);
  assert.ok(matched.recommended[0].fitScore >= matched.recommended[9].fitScore);
  assert.ok(matched.avoided[0].fitScore <= matched.avoided[9].fitScore);
  assert.ok(matched.recommended[0].fitScore > matched.avoided[0].fitScore);

  const etfRecs = matchEtfsForProfile(etfs, prof);
  assert.ok(etfRecs.length >= 3);
}

console.log(JSON.stringify({ ok: true, low: pLow.archetype.id, div: pDiv.archetype.id, high: pHigh.archetype.id }));
"""
    js = (
        js_template.replace("__MOD__", (ROOT / "web" / "js" / "investor_profiler.js").as_uri())
        .replace("__STOCKS__", (ROOT / "web" / "data" / "stocks_bundle.json").as_posix())
        .replace("__ETFS__", (ROOT / "web" / "data" / "etf_bundle.json").as_posix())
    )
    proc = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0, f"Stage 3A Node test failed:\n{proc.stderr}\n{proc.stdout}"
    assert json.loads(proc.stdout)["ok"] is True


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage3a_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage3a_playwright_e2e_investor_profiler(stage3a_server: str) -> None:
    """Chromium E2E test of profiler.html: 18 questions, ECharts radar, Top 10 recommended/avoided, localStorage."""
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
                if resp.status >= 400 and resp.url.startswith(stage3a_server)
                else None,
            )

            page.goto(f"{stage3a_server}/profiler.html", wait_until="networkidle", timeout=30000)
            page.wait_for_selector(".profiler-q-card", timeout=10000)
            assert page.locator(".profiler-q-card").count() == 18

            # Wizard step navigation E2E: Next, Stepper jump, Prev, Show All
            assert page.locator('.profiler-axis-section[data-sec-idx="0"]').is_visible()
            assert not page.locator('.profiler-axis-section[data-sec-idx="1"]').is_visible()
            page.click("#profiler-next-btn")
            assert not page.locator('.profiler-axis-section[data-sec-idx="0"]').is_visible()
            assert page.locator('.profiler-axis-section[data-sec-idx="1"]').is_visible()
            page.click('[data-step-idx="4"]')
            assert page.locator('.profiler-axis-section[data-sec-idx="4"]').is_visible()
            page.click("#profiler-prev-btn")
            assert page.locator('.profiler-axis-section[data-sec-idx="3"]').is_visible()
            page.click("#profiler-view-mode-btn")
            assert page.locator('.profiler-axis-section[data-sec-idx="0"]').is_visible()
            assert page.locator('.profiler-axis-section[data-sec-idx="5"]').is_visible()

            page.click("#profiler-demo-fill-btn")
            page.wait_for_timeout(450)

            assert page.locator("#profiler-results-section").is_visible()
            assert page.locator("#profiler-radar-chart canvas").count() >= 1, "ECharts 6-axis radar missing"
            assert page.locator("#profiler-recommended-body tr").count() == 10
            assert page.locator("#profiler-avoided-body tr").count() == 10
            assert page.locator("#profiler-fa-list li").count() >= 3
            assert page.locator("#profiler-ta-list li").count() >= 2

            # Verify localStorage persistence across reload
            page.reload(wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(450)
            assert page.locator("#profiler-results-section").is_visible(), "Profile did not persist across reload"

            ov = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 12, f"Horizontal overflow on profiler.html: {ov}"
            assert page.locator('#profiler-home-link[href="index.html"]').is_visible()
            page.locator('header a.cmd-brand[href="index.html"]').click()
            page.wait_for_url("**/index.html", timeout=10000)

            assert not page_errors, f"Stage 3A page errors: {page_errors}"
            assert not console_errors, f"Stage 3A console errors: {console_errors}"
            assert not local_http_errors, f"Stage 3A local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
