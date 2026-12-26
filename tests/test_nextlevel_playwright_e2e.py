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
def local_web_server() -> Iterator[str]:
    handler = functools.partial(_QuietHandler, directory=str(WEB))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def _attach_error_collectors(page, base_url: str) -> tuple[list[str], list[str], list[str]]:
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
        if resp.status >= 400 and resp.url.startswith(base_url)
        else None,
    )
    return page_errors, console_errors, local_http_errors


def test_playwright_every_html_page_zero_errors_404s_and_overflow(local_web_server: str) -> None:
    """Open EVERY web/*.html page in real Chromium (desktop + mobile) and enforce zero runtime/HTTP/overflow issues."""
    html_pages = sorted(p.name for p in WEB.glob("*.html"))
    assert len(html_pages) >= 8

    failures: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            # Desktop audit across ALL pages
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            for page_name in html_pages:
                page = ctx.new_page()
                page_errors, console_errors, local_http_errors = _attach_error_collectors(page, local_web_server)
                page.goto(f"{local_web_server}/{page_name}", wait_until="networkidle", timeout=30000)
                page.wait_for_timeout(450)

                overflow = page.evaluate(
                    "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, textLen: (document.body.innerText || '').trim().length })"
                )
                if overflow["textLen"] < 40:
                    failures.append(f"{page_name}: rendered almost empty body (textLen={overflow['textLen']})")
                if overflow["sw"] > overflow["iw"] + 12:
                    failures.append(f"{page_name} [1440px]: horizontal overflow scrollWidth={overflow['sw']} > innerWidth={overflow['iw']}")
                for e in page_errors:
                    failures.append(f"{page_name}: PAGEERROR {e}")
                for e in console_errors:
                    failures.append(f"{page_name}: CONSOLE.ERROR {e}")
                for e in local_http_errors:
                    failures.append(f"{page_name}: LOCAL HTTP {e}")
                page.close()
            ctx.close()

            # Mobile viewport smoke check on core terminal pages
            m_ctx = browser.new_context(viewport={"width": 390, "height": 844})
            for page_name in ("index.html", "stocks.html", "watchlist.html", "charts.html", "etf.html"):
                if page_name not in html_pages:
                    continue
                page = m_ctx.new_page()
                page_errors, _, local_http_errors = _attach_error_collectors(page, local_web_server)
                page.goto(f"{local_web_server}/{page_name}", wait_until="networkidle", timeout=30000)
                page.wait_for_timeout(300)
                for e in page_errors:
                    failures.append(f"{page_name} [mobile]: PAGEERROR {e}")
                for e in local_http_errors:
                    failures.append(f"{page_name} [mobile]: LOCAL HTTP {e}")
                page.close()
            m_ctx.close()
        finally:
            browser.close()

    assert not failures, f"Playwright full-site audit failures ({len(failures)}):\n" + "\n".join(failures[:35])


def test_playwright_interactive_flows_and_browser_dom_heap_leak_stress(local_web_server: str) -> None:
    """Exercise interactive UI flows and stress-test browser DOM node count & JS heap via CDP."""
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page_errors, console_errors, local_http_errors = _attach_error_collectors(page, local_web_server)
            cdp = ctx.new_cdp_session(page)
            cdp.send("Performance.enable")

            def cdp_metrics() -> dict[str, float]:
                cdp.send("HeapProfiler.collectGarbage")
                res = cdp.send("Performance.getMetrics")
                return {m["name"]: float(m["value"]) for m in res["metrics"]}

            # 1. Watchlist interactive E2E + 30-cycle DOM/Heap leak torture
            page.goto(f"{local_web_server}/watchlist.html", wait_until="networkidle", timeout=30000)
            page.wait_for_selector("#wl-table-body tr", timeout=10000)
            initial_rows = page.locator("#wl-table-body tr").count()
            assert initial_rows > 0, "Watchlist table did not populate"

            # Warmup clicks and lock baseline state (swing + LONG)
            for h in ("day", "longterm", "swing"):
                page.click(f'[data-wl-horizon="{h}"]')
            page.click('[data-wl-direction="LONG"]')
            page.wait_for_timeout(150)
            base_m = cdp_metrics()
            base_live_dom = page.evaluate("() => document.querySelectorAll('*').length")

            horizons = ["day", "swing", "longterm"]
            dirs = ["LONG", "SHORT"]
            for i in range(30):
                page.click(f'[data-wl-horizon="{horizons[i % 3]}"]')
                page.click(f'[data-wl-direction="{dirs[i % 2]}"]')
            page.fill("#wl-capital", "100000")

            # Return to identical state (swing + LONG) for exact apples-to-apples leak audit
            page.click('[data-wl-horizon="swing"]')
            page.click('[data-wl-direction="LONG"]')
            page.wait_for_timeout(200)

            after_m = cdp_metrics()
            after_live_dom = page.evaluate("() => document.querySelectorAll('*').length")
            node_growth = after_m.get("Nodes", 0) - base_m.get("Nodes", 0)
            listener_growth = after_m.get("JSEventListeners", 0) - base_m.get("JSEventListeners", 0)
            heap_growth_mb = (after_m.get("JSHeapUsedSize", 0) - base_m.get("JSHeapUsedSize", 0)) / (1024 * 1024)

            assert after_live_dom == base_live_dom, (
                f"Live DOM leak on watchlist.html: {base_live_dom} -> {after_live_dom}"
            )
            assert listener_growth <= 5, f"Event listener leak on watchlist.html: +{listener_growth:.0f}"
            assert node_growth < 300, f"Browser CDP node leak on watchlist.html: +{node_growth:.0f}"
            assert heap_growth_mb < 20.0, f"Browser JSHeap leak on watchlist.html: +{heap_growth_mb:.2f} MB"

            # 2. Stocks scanner E2E
            page.goto(f"{local_web_server}/stocks.html", wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(500)
            body_text = page.inner_text("body")
            assert "PKO" in body_text or "PKN" in body_text or "KGH" in body_text, "Stocks page missing major GPW tickers"

            # 3. ETF scanner E2E
            page.goto(f"{local_web_server}/etf.html", wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(400)
            assert "ETFBW20TR" in page.inner_text("body"), "ETF page missing ETFBW20TR"

            # 4. Charts page E2E
            page.goto(f"{local_web_server}/charts.html?ticker=PKO", wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(600)
            assert page.locator("canvas").count() > 0, "Charts page did not render any canvas"

            assert not page_errors, "Interactive E2E page errors:\n" + "\n".join(page_errors)
            assert not console_errors, "Interactive E2E console errors:\n" + "\n".join(console_errors)
            assert not local_http_errors, "Interactive E2E local HTTP 404/500:\n" + "\n".join(local_http_errors)

            ctx.close()
        finally:
            browser.close()
