from __future__ import annotations

import functools
import http.server
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB_DIR = Path(__file__).resolve().parents[1] / "web"

MOBILE_PAGES = [
    "index.html",
    "stocks.html",
    "etf.html",
    "report.html?ticker=PKN",
    "watchlist.html",
    "portfolio.html",
    "options.html",
    "macro_lab.html",
    "charts.html?ticker=PKN",
    "calendar.html",
    "forum.html",
    "training.html",
    "profiler.html",
    "broker_course.html",
    "quant_course.html",
]


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt: str, *args: object) -> None:
        return


def test_mobile_390px_layout_no_overflow_and_chart_usability() -> None:
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0),
        functools.partial(_QuietHandler, directory=str(WEB_DIR)),
    )
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base_url = f"http://127.0.0.1:{port}"

    overflow_issues: list[str] = []
    js_errors: list[str] = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                is_mobile=True,
                has_touch=True,
            )
            page = context.new_page()
            page.on("pageerror", lambda err: js_errors.append(f"{page.url}: {err}"))

            for route in MOBILE_PAGES:
                page.goto(f"{base_url}/{route}", wait_until="load", timeout=30000)
                page.wait_for_timeout(450)

                metrics = page.evaluate(
                    """() => ({
                      innerW: window.innerWidth,
                      scrollW: document.documentElement.scrollWidth,
                      hasMobileClass: document.body.classList.contains("is-mobile-device")
                    })"""
                )
                assert metrics["hasMobileClass"], f"Brak klasy is-mobile-device na {route}"
                if metrics["scrollW"] > metrics["innerW"] + 2:
                    overflow_issues.append(
                        f"{route}: scrollWidth={metrics['scrollW']} > innerWidth={metrics['innerW']}"
                    )

                if route.startswith("charts.html"):
                    # Na telefonie wykres musi zajmowac pelna szerokosc (lewy pasek i watchlista nie moga go zjadac)
                    chart_box = page.locator("#price-chart").bounding_box()
                    assert chart_box is not None and chart_box["width"] >= 320, (
                        f"Wykres za waski na telefonie: {chart_box}"
                    )
                    assert page.locator("#mobile-wl-toggle").count() == 1, (
                        "Brak mobilnego przelacznika Watchlisty na charts.html"
                    )

                if route == "index.html":
                    # Przelaczenie zakladki w Product Showcase na telefonie
                    stocks_tab = page.locator('.hetman-sc-tab[data-sc-key="stocks"]')
                    if stocks_tab.count():
                        stocks_tab.click()
                        assert stocks_tab.get_attribute("aria-selected") == "true"

            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    assert not js_errors, "Bledy JS w trybie mobilnym:\n" + "\n".join(js_errors)
    assert not overflow_issues, "Poziomy overflow na 390px:\n" + "\n".join(overflow_issues)
