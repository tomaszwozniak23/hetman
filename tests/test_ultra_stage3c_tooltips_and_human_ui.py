from __future__ import annotations

import functools
import http.server
import threading
from pathlib import Path
from typing import Iterator

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def stage3c_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage3c_playwright_tooltips_human_report_options_and_watchlist(stage3c_server: str) -> None:
    """Verify ? tooltips on report/options/watchlist, human Executive Summary, ALE quarters fix, and clean Watchlist."""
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
                if resp.status >= 400 and resp.url.startswith(stage3c_server)
                else None,
            )

            # 1. RAPORT SPOLKI (ALE): pytajniki ?, ludzki opis, poprawne etykiety kwartalow
            page.goto(f"{stage3c_server}/report.html?ticker=ALE", wait_until="load", timeout=30000)
            page.wait_for_selector("#rep-s1-kpis .hq-help-btn", timeout=10000)
            page.wait_for_timeout(500)

            rep_help_cnt = page.locator(".hq-help-btn").count()
            assert rep_help_cnt >= 18, f"Expected >= 18 help (?) buttons on report.html, got {rep_help_cnt}"

            # Klikniecie ? otwiera popover z ludzkim opisem i wzorem; Escape zamyka
            page.locator('#rep-s1-kpis .hq-help-btn[data-help-key="reverse_dcf"]').click()
            page.wait_for_selector(".hq-popover:not([hidden])", timeout=5000)
            pop_txt = page.inner_text(".hq-popover")
            assert "reverse dcf" in pop_txt.lower() and "po ludzku" in pop_txt.lower()
            page.keyboard.press("Escape")
            assert page.locator(".hq-popover").is_hidden()

            # Ludzki Executive Summary + poprawne kwartały (period_label np. 2026/Q2, bez samych pauz)
            exec_txt = page.inner_text("#rep-s1-exec")
            assert len(exec_txt) > 120 and "notowana jest po" not in exec_txt
            q_txt = page.inner_text("#rep-s2-quarters-body")
            assert "202" in q_txt and "Q" in q_txt, f"Expected period_label quarters for ALE, got: {q_txt[:120]}"

            ov_rep = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov_rep["sw"] <= ov_rep["iw"] + 12, f"Overflow on report.html: {ov_rep}"

            # 2. OPCJE: pytajniki ? przy panelach + otwieranie popovera
            page.goto(f"{stage3c_server}/options.html", wait_until="load", timeout=30000)
            page.wait_for_selector(".hq-help-btn", timeout=10000)
            opt_help_cnt = page.locator(".hq-help-btn").count()
            assert opt_help_cnt >= 10, f"Expected >= 10 help (?) buttons on options.html, got {opt_help_cnt}"
            page.locator(".hq-help-btn").first.click()
            page.wait_for_selector(".hq-popover:not([hidden])", timeout=5000)
            assert "po ludzku" in page.inner_text(".hq-popover").lower()
            page.keyboard.press("Escape")

            # 3. WATCHLISTA: brak smieci .cmd-tab w naglowku + boks "Po ludzku" + pytajniki ?
            page.goto(f"{stage3c_server}/watchlist.html", wait_until="load", timeout=30000)
            page.wait_for_selector(".wl-human-brief", timeout=12000)
            assert page.locator("header.cmd-bar .cmd-tab").count() == 0, "Stare zakladki ze stocks.html wrocily do watchlist.html!"
            assert page.locator(".wl-human-brief").is_visible()
            assert "po ludzku" in page.inner_text(".wl-human-brief").lower()
            assert page.locator(".hq-help-btn").count() >= 3

            assert not page_errors, f"Stage 3C page errors: {page_errors}"
            assert not console_errors, f"Stage 3C console errors: {console_errors}"
            assert not local_http_errors, f"Stage 3C local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
