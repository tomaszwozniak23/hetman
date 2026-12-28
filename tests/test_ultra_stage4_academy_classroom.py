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
def stage4_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_stage4_academy_two_active_courses_click_syllabus_and_step_by_step_classroom(stage4_server: str) -> None:
    """Verify training.html has only 2 active courses, syllabus appears only after click, and both courses run interactive Step-by-Step."""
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
                if resp.status >= 400 and resp.url.startswith(stage4_server)
                else None,
            )

            # 1. TRAINING.HTML: dokladnie 2 aktywne kursy, brak Planowanych, sylabus ukryty na starcie
            page.goto(f"{stage4_server}/training.html", wait_until="load", timeout=30000)
            page.wait_for_selector(".academy-course-card", timeout=10000)
            assert page.locator(".academy-course-card").count() == 2, "Oczekiwano dokladnie 2 aktywnych kursow"
            assert "Planowany" not in page.inner_text("main"), "Nieaktywne kursy Planowany powinny zostac usuniete"
            assert page.locator("#program-kursu").is_hidden(), "Sylabus powinien byc ukryty przed kliknieciem w szkolenie"

            # Klik w szkolenie QUANT -> sylabus sie pojawia
            page.click('[data-course-card="quant"]')
            page.wait_for_selector("#program-kursu:not([hidden])", timeout=5000)
            assert "QUANT" in page.inner_text("#syllabus-title")
            assert page.locator(".academy-syl-item").count() >= 8

            # Klik w szkolenie Maklerski -> sylabus przelacza sie na Maklerski
            page.click('[data-course-card="broker"]')
            assert "Maklerski" in page.inner_text("#syllabus-title")

            # 2. QUANT_COURSE.HTML: Zajecia z Hetmanem krok po kroku (Wyklad -> Zadanie -> Podpowiedz -> Rozwiazanie)
            page.goto(f"{stage4_server}/quant_course.html", wait_until="load", timeout=30000)
            page.wait_for_selector("#hetman-classroom-host .hc-stage-card", timeout=10000)
            assert "HETMAN MENTOR" in page.inner_text("#hetman-classroom-host")

            # Przejdz do kroku 2 (Zadanie obliczeniowe)
            page.click("#hc-next-step-btn")
            page.wait_for_selector("#hc-calc-input", timeout=5000)
            assert "TWOJA KOLEJ" in page.inner_text("#hetman-classroom-host")

            # Kliknij podpowiedz + sprawdz rozwiazanie
            page.click("#hc-hint-btn")
            assert page.locator(".hc-hint-box").count() == 1
            page.fill("#hc-calc-input", "99999")
            page.click("#hc-check-calc-btn")
            assert page.locator(".hc-feedback-box.is-err").is_visible()
            page.click("#hc-reveal-sol-btn")
            assert page.locator(".hc-solution-walkthrough").is_visible()

            # Przelacznik na widok klasyczny i z powrotem
            page.click('[data-hc-mode="classic"]')
            assert page.locator("#hetman-classroom-host").is_hidden()
            page.click('[data-hc-mode="classroom"]')
            assert page.locator("#hetman-classroom-host").is_visible()

            # 3. BROKER_COURSE.HTML: Zajecia krok po kroku dzialaja tak samo
            page.goto(f"{stage4_server}/broker_course.html", wait_until="load", timeout=30000)
            page.wait_for_selector("#hetman-classroom-host .hc-stage-card", timeout=10000)
            assert "HETMAN MENTOR" in page.inner_text("#hetman-classroom-host")
            page.click("#hc-next-step-btn")
            assert "TWOJA KOLEJ" in page.inner_text("#hetman-classroom-host")
            # Przeklikaj tez krok W3 (wzory w broker_course) i sprawdz ze nigdzie nie ma [object Object]
            for j_idx in range(min(5, page.locator("[data-hc-jump]").count())):
                page.locator(f'[data-hc-jump="{j_idx}"]').click()
                assert "[object Object]" not in page.inner_text("#hetman-classroom-host"), f"[object Object] w broker_course krok {j_idx}"

            assert not page_errors, f"Stage 4 page errors: {page_errors}"
            assert not console_errors, f"Stage 4 console errors: {console_errors}"
            assert not local_http_errors, f"Stage 4 local HTTP errors: {local_http_errors}"
            ctx.close()
        finally:
            browser.close()
