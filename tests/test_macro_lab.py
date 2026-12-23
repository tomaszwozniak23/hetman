import json
import sqlite3
import subprocess
from pathlib import Path
from urllib.error import URLError

from modules.macro.export_macro_lab import build_bundle, fetch_fred, sector_indices


ROOT = Path(__file__).resolve().parents[1]
STATS = (ROOT / "web" / "js" / "macro_stats.js").as_uri()


def test_offline_export_with_cached_series_and_local_database(tmp_path, monkeypatch):
    root = tmp_path / "project"
    lite = tmp_path / "lite"
    (root / "data").mkdir(parents=True)
    (lite / "data").mkdir(parents=True)
    (root / "data" / "macro_lab_cache.json").write_text(json.dumps({
        "DGS10": [{"date": "2024-01-02", "value": 4.1},
                  {"date": "2024-01-03", "value": float("nan")}]
    }))
    with sqlite3.connect(lite / "data" / "hetman_gpw.db") as con:
        con.executescript("""
            CREATE TABLE universe_140(ticker TEXT, name TEXT, index_group TEXT, sector_16 TEXT);
            CREATE TABLE eod_prices(ticker TEXT, trade_date TEXT, close REAL);
            CREATE TABLE macro_series(obs_date TEXT, series_id TEXT, value REAL, source TEXT);
            INSERT INTO universe_140 VALUES ('ABC', 'Przykład', 'WIG20', 'banki');
            INSERT INTO eod_prices VALUES ('ABC', '2024-01-02', 10);
        """)
    monkeypatch.setattr("modules.macro.export_macro_lab.fetch_fred", lambda _: (_ for _ in ()).throw(URLError("offline")))
    monkeypatch.setattr("modules.macro.export_macro_lab.fetch_nbp", lambda *_: (_ for _ in ()).throw(URLError("offline")))
    monkeypatch.setattr("modules.macro.export_macro_lab.time.sleep", lambda _: None)
    cache = root / "data" / "macro_lab_cache.json"
    bundle = build_bundle(root, lite, refresh_online=True)
    assert {s["id"] for s in bundle["series"]} == {"DGS10", "GPW_ABC"}
    assert bundle["series"][0]["values"] == [{"date": "2024-01-02", "value": 4.1}]
    assert "błąd" in bundle["source_status"]["DGS10"]
    json.dumps(bundle, allow_nan=False)
    assert "NaN" not in cache.read_text()


def test_statistics_with_known_samples():
    script = f"""
import assert from "node:assert/strict";
import {{pearson, spearman, crossCorrelation, runMultiFactorOLS, computeEventStudy, runHistoricalStress, runHypotheticalStress, alignSeries}} from "{STATS}";
assert.ok(Math.abs(pearson([1,2,3,4], [2,4,6,8]) - 1) < 1e-12);
assert.ok(Math.abs(spearman([1,2,3,4], [9,7,5,3]) + 1) < 1e-12);
const x = [2,7,1,8,2,8,1,8,2,8,4,5,9,0,3,6,7,1,4,2];
const y = [null,null,...x];
assert.equal(crossCorrelation(x, y, 4).sort((a,b) => Math.abs(b.r) - Math.abs(a.r))[0].lag, 2);
const x1 = Array.from({{length: 40}}, (_,i) => i);
const x2 = x1.map(i => Math.sin(i));
const out = runMultiFactorOLS(x1.map((v,i) => 4 + 2*v - 3*x2[i]), [x1,x2]);
assert.ok(Math.abs(out.coefficients[0]-4) < 1e-8 && Math.abs(out.coefficients[1]-2) < 1e-8 && Math.abs(out.coefficients[2]+3) < 1e-8 && out.r2 > .999999);
const points = [100,110,99,121].map((value,i) => ({{date:`2024-01-0${{i+1}}`,value}}));
assert.ok(Math.abs(computeEventStudy(points,['2024-01-02'],1,2).at(-1).mean - 10) < 1e-10);
assert.equal(computeEventStudy(points,['2020-01-01'],1,2)[0].n, 0);
const stress = runHistoricalStress(points,'2024-01-01','2024-01-04');
assert.ok(Math.abs(stress.returnPct-21)<1e-10 && Math.abs(stress.maxDrawdownPct+10)<1e-10);
assert.equal(runHypotheticalStress([2,-1], [3,4]), 2);
assert.equal(alignSeries({{values:[{{date:'2024-01-01',value:1}}]}},{{values:[{{date:'2024-01-02',value:2}}]}})[0].b,null);
"""
    result = subprocess.run(["node", "--input-type=module", "--eval", script], cwd=ROOT, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_rolling_lag_and_portfolio_stress():
    script = f"""
import assert from "node:assert/strict";
import {{rollingLagMatrix, runHypotheticalStress, portfolioIndex}} from "{STATS}";
const x = Array.from({{length:80}}, (_,i) => Math.sin(i * 1.7) + Math.cos(i * .3));
const y = [null,null,...x.slice(0,-2)];
const matrix = rollingLagMatrix(x,y,30,8,5);
assert.equal(matrix.z.length,17);
assert.ok(matrix.z[10].every(v => Math.abs(v-1)<1e-12));
assert.ok(matrix.counts[10].every(v => v === 28));
assert.ok(matrix.ends.every(i => i >= 29 && i < x.length));
const missing = rollingLagMatrix(x,Array(80).fill(null),30,8);
assert.ok(missing.z.flat().every(v => v === null));
assert.equal(runHypotheticalStress([.5,-.02],[-10,100]), -7);
assert.equal(runHypotheticalStress([.5,NaN],[-10,100]), null);
const a = [100,110,121].map((value,i) => ({{date:`2024-01-0${{i+1}}`,value}}));
const b = [100,90,81].map((value,i) => ({{date:`2024-01-0${{i+1}}`,value}}));
const portfolio = portfolioIndex([{{weight:.5,values:a}},{{weight:.5,values:b}}]);
assert.equal(portfolio.length,3);
assert.ok(Math.abs(portfolio[2].value-100)<1e-10);
assert.equal(portfolioIndex([{{weight:1,values:a}},{{weight:1,values:[]}}]).length,0);
"""
    result = subprocess.run(["node", "--input-type=module", "--eval", script], cwd=ROOT, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_nbp_chunks_and_cached_values_survive_failure(tmp_path, monkeypatch):
    root = tmp_path / "project"
    lite = tmp_path / "lite"
    (root / "data").mkdir(parents=True)
    calls = []

    def nbp(code, start, end):
        from datetime import date
        assert (date.fromisoformat(end) - date.fromisoformat(start)).days <= 364
        calls.append((code, start, end))
        return [(start, 3.5)]

    monkeypatch.setattr("modules.macro.export_macro_lab.fetch_fred", lambda _: (_ for _ in ()).throw(TimeoutError("FRED")))
    monkeypatch.setattr("modules.macro.export_macro_lab.fetch_nbp", nbp)
    monkeypatch.setattr("modules.macro.export_macro_lab.time.sleep", lambda _: None)
    bundle = build_bundle(root, lite, refresh_online=True)
    assert {s["id"] for s in bundle["series"]} == {"NBP_USD_PLN", "NBP_EUR_PLN", "NBP_CHF_PLN", "NBP_GOLD_PLN"}
    assert len(calls) >= 20
    assert "timeout" in bundle["source_status"]["DFF"]
    assert "pominięto" in bundle["source_status"]["DGS10"]


def test_equal_weight_sector_uses_only_consecutive_observed_prices():
    grouped = {
        ("A", "A", "banks"): [("2024-01-02", 100), ("2024-01-03", 110), ("2024-01-04", 121)],
        ("B", "B", "banks"): [("2024-01-02", 100), ("2024-01-03", 90)],
    }
    values = sector_indices(grouped)[0]["values"]
    assert values[0] == {"date": "2024-01-02", "value": 100}
    assert abs(values[1]["value"] - 100) < 1e-10
    assert abs(values[2]["value"] - 110) < 1e-10


def test_fred_retries_timeout_with_browser_headers(monkeypatch):
    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def read(self, _limit):
            return b"observation_date,DFF\n2024-01-02,5.33\n"

    calls = []

    def open_url(request, timeout):
        calls.append((request, timeout))
        if len(calls) == 1:
            raise TimeoutError("timeout")
        return Response()

    monkeypatch.setattr("modules.macro.export_macro_lab.urllib.request.urlopen", open_url)
    assert fetch_fred("DFF") == [("2024-01-02", "5.33")]
    assert len(calls) == 2
    assert calls[0][1] == 12
    assert "cosd=2020-01-01" in calls[0][0].full_url
    assert calls[0][0].get_header("User-agent").startswith("Mozilla/5.0")
    assert calls[0][0].get_header("Accept") == "text/csv,*/*"
