from __future__ import annotations

import functools
import http.server
import json
import re
import subprocess
import threading
from pathlib import Path
from typing import Any, Iterator

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n")


def _all_html_pages() -> list[Path]:
    pages: list[Path] = []
    for p in sorted(WEB.glob("*.html")):
        head = _read(p)[:400].lower()
        if "<!doctype html" in head or "<html" in head:
            pages.append(p)
    return pages


def test_audit_01_all_js_syntax() -> None:
    """Sprawdza skladnie wszystkich plikow .js w web/js przez node --check."""
    js_files = sorted((WEB / "js").rglob("*.js"))
    assert js_files, "Brak plikow JS w web/js"
    failures: list[str] = []
    for jf in js_files:
        proc = subprocess.run(["node", "--check", str(jf)], cwd=ROOT, capture_output=True, text=True)
        if proc.returncode != 0:
            failures.append(f"{jf.relative_to(ROOT)}:\n{proc.stderr.strip()}")
    print(f"\n[AUDIT JS] Sprawdzono {len(js_files)} plikow .js | bledy: {len(failures)}")
    assert not failures, "Bledy skladni JS:\n" + "\n".join(failures)


def test_audit_02_all_html_local_assets_and_links() -> None:
    """Weryfikuje kazdy lokalny href/src we wszystkich plikach web/*.html (zero martwych linkow i 404)."""
    pages = _all_html_pages()
    assert pages, "Brak plikow HTML w web/"
    attr_re = re.compile(r"""(?:href|src)\s*=\s*["']([^"']+)["']""", re.I)
    broken: list[str] = []
    total_refs = 0

    for page in pages:
        txt = _read(page)
        for m in attr_re.finditer(txt):
            raw = m.group(1).strip()
            if not raw or raw.startswith(("#", "http://", "https://", "//", "mailto:", "tel:", "javascript:", "data:")):
                continue
            if "${" in raw or "{{" in raw:
                continue
            clean = raw.split("?", 1)[0].split("#", 1)[0].lstrip("/")
            if not clean:
                continue
            total_refs += 1
            target = WEB / clean
            if not target.exists():
                broken.append(f"{page.name} -> {raw} (brak {clean})")

    print(f"\n[AUDIT HTML] Sprawdzono {len(pages)} stron i {total_refs} lokalnych linkow/zasobow | martwe: {len(broken)}")
    assert not broken, "Martwe linki/zasoby w HTML:\n" + "\n".join(broken)


def test_audit_03_all_stocks_scanner_and_detail_files() -> None:
    """Audytuje wszystkie 140 spolek GPW w stocks_bundle.json oraz ich pliki detali i historie cen."""
    bundle_p = WEB / "data" / "stocks_bundle.json"
    assert bundle_p.is_file(), "Brak web/data/stocks_bundle.json"
    bundle = json.loads(_read(bundle_p))
    companies: list[dict[str, Any]] = bundle.get("companies", [])
    assert len(companies) >= 100, f"Za malo spolek w stocks_bundle.json: {len(companies)}"

    required_fields = ["ticker", "name", "price", "detail_file"]
    tracked_fields = [
        "sector_16", "index_group", "mcap_mln", "fv_pro_12m", "upside_pro_pct",
        "volatility_ann_pct", "avg_turnover_20d", "pe", "pb", "ev_ebitda",
        "roic_pct", "roe_pct", "piotroski_f_score", "altman_z_score",
        "div_yield_pct", "rsi_14", "dist_ema200_pct",
    ]
    missing_counts = {k: 0 for k in tracked_fields}
    hard_errors: list[str] = []
    short_history: list[str] = []
    no_quarters: list[str] = []
    no_fy: list[str] = []

    delisted_empty: list[str] = []
    for c in companies:
        t = str(c.get("ticker") or "?")
        px = c.get("price")
        # Jesli spolka zostala wycofana / brak notowan i historii, zliczamy jako delisted_empty (max 2 dopuszczalne)
        if px is None:
            df_raw0 = str(c.get("detail_file") or "")
            df_p0 = WEB / (df_raw0 if df_raw0.startswith("data/") else f"data/{df_raw0}")
            hist0 = json.loads(_read(df_p0)).get("history") if df_p0.is_file() else []
            if not hist0:
                delisted_empty.append(t)
                continue
        for rf in required_fields:
            if c.get(rf) in (None, "", 0):
                hard_errors.append(f"{t}: brak pola wymaganego {rf}")
        if not isinstance(px, (int, float)) or px <= 0:
            hard_errors.append(f"{t}: niepoprawna cena={px}")

        for tf in tracked_fields:
            if c.get(tf) is None:
                missing_counts[tf] += 1

        df_raw = str(c.get("detail_file") or "")
        if df_raw:
            df_path = WEB / (df_raw if df_raw.startswith("data/") else f"data/{df_raw}")
            if not df_path.is_file():
                hard_errors.append(f"{t}: brak pliku detali {df_raw}")
            else:
                try:
                    det = json.loads(_read(df_path))
                except Exception as exc:
                    hard_errors.append(f"{t}: uszkodzony JSON {df_raw} ({exc})")
                    continue
                hist = det.get("history") or []
                if len(hist) < 60:
                    short_history.append(f"{t}({len(hist)})")
                pit = det.get("fundamentals_pit") or {}
                if not pit.get("quarters"):
                    no_quarters.append(t)
                if not pit.get("fy"):
                    no_fy.append(t)

    print(f"\n[AUDIT STOCKS] Spolek: {len(companies)} | bledy krytyczne: {len(hard_errors)}")
    print("  Pokrycie pol w stocks_bundle.json (brakujace z", len(companies), "):")
    for k, cnt in missing_counts.items():
        pct = 100.0 * (len(companies) - cnt) / len(companies)
        print(f"    - {k:<20}: {len(companies)-cnt:>3}/{len(companies)} ({pct:5.1f}%)")
    print(f"  Krotka historia (<60 sesji): {len(short_history)} {short_history[:10]}")
    print(f"  Brak fundamentals_pit.quarters: {len(no_quarters)} {no_quarters[:12]}")
    print(f"  Brak fundamentals_pit.fy:       {len(no_fy)} {no_fy[:12]}")

    print(f"  Wycofane / puste tickery bez notowan: {delisted_empty}")
    assert len(delisted_empty) <= 2, f"Za duzo pustych tickerow bez notowan: {delisted_empty}"
    assert not hard_errors, "Bledy krytyczne spolek:\n" + "\n".join(hard_errors[:30])


def test_audit_04_all_140_company_reports_build_cleanly() -> None:
    """Przepuszcza WSZYSTKIE 140 spolek przez buildCompanyReportModel (qtmath, Reverse DCF, MC, CRR, Maker-Checker)."""
    js_template = r"""
import fs from "node:fs";
import { buildCompanyReportModel } from "__MOD__";

const bundle = JSON.parse(fs.readFileSync("__BUNDLE__", "utf8"));
const companies = bundle.companies || [];
const crashes = [];
const nanIssues = [];
let passVerdict = 0;
let warnVerdict = 0;
let failVerdict = 0;
let withMcFund = 0;
let withRdcf = 0;
let withQuarters = 0;

for (const c of companies) {
  try {
    const df = c.detail_file.startsWith("data/") ? c.detail_file : "data/" + c.detail_file;
    const detail = JSON.parse(fs.readFileSync("__WEB__/" + df, "utf8"));
    const m = buildCompanyReportModel(c, detail, { waccPct: 10.0, positionPln: 50000 });
    if (!Number.isFinite(m.evPrice12m) || m.evPrice12m <= 0) nanIssues.push(`${c.ticker}: evPrice12m=${m.evPrice12m}`);
    if (!Number.isFinite(m.qt.annVolPct)) nanIssues.push(`${c.ticker}: annVolPct=${m.qt.annVolPct}`);
    if (m.scenarios.length !== 3) nanIssues.push(`${c.ticker}: scenarios=${m.scenarios.length}`);
    if (m.audit.checks.length !== 8) nanIssues.push(`${c.ticker}: auditChecks=${m.audit.checks.length}`);
    if (!m.execSummary || m.execSummary.length < 80) nanIssues.push(`${c.ticker}: krotkie execSummary`);

    if (m.audit.overallClass === "is-pass") passVerdict += 1;
    else if (m.audit.overallClass === "is-warn") warnVerdict += 1;
    else failVerdict += 1;

    if (m.mcFund.valid) withMcFund += 1;
    if (m.rdcf.impliedGrowthPct !== null) withRdcf += 1;
    if (m.quarterlyRows.length > 0) withQuarters += 1;
  } catch (err) {
    crashes.push(`${c.ticker}: ${err && err.message ? err.message : String(err)}`);
  }
}

console.log(JSON.stringify({
  total: companies.length,
  crashes,
  nanIssues,
  passVerdict,
  warnVerdict,
  failVerdict,
  withMcFund,
  withRdcf,
  withQuarters,
}));
"""
    js = (
        js_template.replace("__MOD__", (WEB / "js" / "company_report_engine.js").as_uri())
        .replace("__BUNDLE__", (WEB / "data" / "stocks_bundle.json").as_posix())
        .replace("__WEB__", WEB.as_posix())
    )
    proc = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True)
    assert proc.returncode == 0, f"Crash Node podczas testu 140 raportow:\n{proc.stderr}\n{proc.stdout}"
    res = json.loads(proc.stdout)
    print(
        f"\n[AUDIT REPORTS 140/140] Przemielono: {res['total']} | crashe: {len(res['crashes'])} | NaN/braki: {len(res['nanIssues'])}\n"
        f"  Maker-Checker: PASS={res['passVerdict']}, WARN={res['warnVerdict']}, FAIL={res['failVerdict']}\n"
        f"  Pokrycie modeli: ReverseDCF={res['withRdcf']}/{res['total']}, MC_Fund={res['withMcFund']}/{res['total']}, Kwartaly={res['withQuarters']}/{res['total']}"
    )
    assert not res["crashes"], f"Crashe raportow: {res['crashes'][:15]}"
    assert not res["nanIssues"], f"Bledy NaN/pol w raportach: {res['nanIssues'][:15]}"


def test_audit_05_all_etfs_and_json_bundles() -> None:
    """Audytuje wszystkie ETF-y w etf_bundle.json oraz poprawnosc wszystkich JSON-ow w web/data/."""
    etf_p = WEB / "data" / "etf_bundle.json"
    assert etf_p.is_file(), "Brak web/data/etf_bundle.json"
    etf_data = json.loads(_read(etf_p))
    etfs: list[dict[str, Any]] = etf_data.get("etfs", [])
    assert len(etfs) >= 8, f"Za malo ETF-ow: {len(etfs)}"

    etf_issues: list[str] = []
    etf_field_gaps: list[str] = []
    for e in etfs:
        t = str(e.get("ticker") or "?")
        px = e.get("price") if e.get("price") is not None else e.get("last_price")
        if not t or t == "?":
            etf_issues.append("ETF bez tickera")
        if px is None or not isinstance(px, (int, float)) or px <= 0:
            etf_issues.append(f"{t}: brak/zla cena ({px})")
        ter = e.get("ter_pct") if e.get("ter_pct") is not None else e.get("ter")
        hist = e.get("history") or e.get("bars") or []
        hf = e.get("history_file")
        if not hist and hf:
            hpath = WEB / (hf if hf.startswith("data/") else f"data/{hf}")
            if not hpath.is_file():
                etf_issues.append(f"{t}: brak pliku historii {hf}")
            else:
                hjson = json.loads(_read(hpath))
                hist = hjson if isinstance(hjson, list) else (hjson.get("history") or hjson.get("bars") or hjson.get("series") or [])
        missing_opt = []
        if ter is None:
            missing_opt.append("TER")
        if len(hist) < 20:
            missing_opt.append(f"hist={len(hist)}")
        if missing_opt:
            etf_field_gaps.append(f"{t}({','.join(missing_opt)})")

    # Walidacja parsowania wszystkich glownych plikow JSON w web/data/
    top_jsons = sorted((WEB / "data").glob("*.json"))
    bad_jsons: list[str] = []
    for jp in top_jsons:
        try:
            json.loads(_read(jp))
        except Exception as exc:
            bad_jsons.append(f"{jp.name}: {exc}")

    print(
        f"\n[AUDIT ETF & DATA] ETF-ow: {len(etfs)} | bledy krytyczne: {len(etf_issues)} | braki opcjonalne: {etf_field_gaps}\n"
        f"  Glowne pliki JSON w web/data/: {len(top_jsons)} | uszkodzone: {len(bad_jsons)}"
    )
    assert not etf_issues, "Bledy ETF:\n" + "\n".join(etf_issues)
    assert not bad_jsons, "Uszkodzone JSON-y:\n" + "\n".join(bad_jsons)


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


@pytest.fixture(scope="module")
def full_audit_server() -> Iterator[str]:
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_QuietHandler, directory=str(WEB)))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_audit_06_all_html_endpoints_playwright_crawl(full_audit_server: str) -> None:
    """Przejezdza Chromium po KAZDEJ podstronie web/*.html: HTTP 200, 0 pageerror, 0 console.error, 0 local 404, brak overflow."""
    pages = _all_html_pages()
    failures: list[str] = []
    summary_rows: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()

            for html_file in pages:
                page_errors: list[str] = []
                console_errors: list[str] = []
                local_http_errors: list[str] = []

                def _on_pe(err: Any) -> None:
                    page_errors.append(str(err))

                def _on_ce(msg: Any) -> None:
                    if msg.type == "error" and "ERR_NAME_NOT_RESOLVED" not in msg.text:
                        console_errors.append(msg.text)

                def _on_resp(resp: Any) -> None:
                    if resp.status >= 400 and resp.url.startswith(full_audit_server):
                        local_http_errors.append(f"{resp.status} {resp.url.replace(full_audit_server, '')}")

                page.on("pageerror", _on_pe)
                page.on("console", _on_ce)
                page.on("response", _on_resp)
                try:
                    resp = page.goto(f"{full_audit_server}/{html_file.name}", wait_until="load", timeout=30000)
                    page.wait_for_timeout(550)
                    status = resp.status if resp else 0
                    metrics = page.evaluate("""() => ({
                      textLen: (document.body?.innerText || '').trim().length,
                      sw: document.documentElement.scrollWidth,
                      iw: window.innerWidth,
                    })""")
                    ov = metrics["sw"] - metrics["iw"]
                    ok = status == 200 and not page_errors and not console_errors and not local_http_errors and metrics["textLen"] > 40 and ov <= 16
                    summary_rows.append(
                        f"  {'OK  ' if ok else 'FAIL'} | {html_file.name:<22} | HTTP {status} | txt={metrics['textLen']:>5} | ov={ov:+d}px | pe={len(page_errors)} ce={len(console_errors)} http4xx={len(local_http_errors)}"
                    )
                    if not ok:
                        failures.append(
                            f"{html_file.name}: status={status}, ov={ov}px, pe={page_errors[:2]}, ce={console_errors[:2]}, http={local_http_errors[:3]}"
                        )
                finally:
                    page.remove_listener("pageerror", _on_pe)
                    page.remove_listener("console", _on_ce)
                    page.remove_listener("response", _on_resp)

            ctx.close()
        finally:
            browser.close()

    print("\n[AUDIT ENDPOINTS PLAYWRIGHT]\n" + "\n".join(summary_rows))
    assert not failures, "Problemy na podstronach:\n" + "\n".join(failures)