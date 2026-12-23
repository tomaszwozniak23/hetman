import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CORE = (ROOT / "web" / "js" / "stat_engine_core.js").as_uri()
RISK = (ROOT / "web" / "js" / "stat_engine_risk.js").as_uri()
FACADE = (ROOT / "web" / "js" / "stat_engine.js").as_uri()
CATALOG = (ROOT / "web" / "js" / "stat_catalog.js").as_uri()
LAB_3D = (ROOT / "web" / "js" / "stat_3d.js").as_uri()


def run_node(script):
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr


def test_catalog_has_56_real_methods():
    run_node(f'''
import {{ METHOD_CATALOG, statEngineRegistry }} from "{CORE}";
import assert from "node:assert/strict";
assert.equal(METHOD_CATALOG.length, 56);
assert.equal(Object.keys(statEngineRegistry).length, 56);
''')


def test_correlations_and_welch():
    run_node(f'''
import {{ pearson, spearman, kendall, welchT, insufficient, statEngineRegistry }} from "{CORE}";
import assert from "node:assert/strict";
const x=[1,2,3,4,5], y=[2,4,6,8,10];
assert.ok(Math.abs(pearson(x,y)-1)<1e-12);
assert.ok(Math.abs(spearman([1,2,3,4,5],[5,4,3,2,1])+1)<1e-12);
assert.ok(kendall([1,2,3,4],[1,2,3,4])>0.99);
const w=welchT([1,2,3,4,5],[10,11,12,13,14]);
assert.ok(w.t<0 && w.p<.01);
const bad=insufficient("pearson","Pearson",2,3);
assert.equal(bad.ok,false); assert.ok(/Za mało danych/.test(bad.warning));
assert.equal(typeof statEngineRegistry.pearson_fisher_ci.fn,"function");
''')


def test_jarque_bera_ols_engle_granger_hurst_garch():
    run_node(f'''
import {{ jarqueBera, ols, engleGranger, hurst, garch11 }} from "{CORE}";
import assert from "node:assert/strict";
const jb=jarqueBera([-3,-2,-1,0,1,2,3,0,0,0,0,1,-1,2,-2]);
assert.ok(Number.isFinite(jb.jb));
const x=Array.from({{length:50}},(_,i)=>i);
const y=x.map(v=>3+2*v);
const m=ols(y,[x]);
assert.ok(Math.abs(m.coefficients[0]-3)<1e-7 && Math.abs(m.coefficients[1]-2)<1e-7 && m.r2>.999999);
const x2=x.map(i=>i*.7+Math.sin(i*.2));
const eg=engleGranger(x,x2);
assert.ok(eg.residuals.length===50 && Number.isFinite(eg.beta));
const h=hurst(Array.from({{length:128}},(_,i)=>100+i*.1+Math.sin(i*.17)*.2));
assert.ok(h && Number.isFinite(h.hurst));
const r=Array.from({{length:100}},(_,i)=>Math.sin(i*.8)*.01+(i%7===0?.03:0));
const g=garch11(r);
assert.ok(Number.isFinite(g.omega) && g.persistence>0 && g.persistence<1);
''')


def test_stat_catalog_is_complete_and_matches_engine():
    run_node(f'''
import STAT_CATALOG, {{ STAT_FAMILIES }} from "{CATALOG}";
import {{ registeredMethodIds }} from "{FACADE}";
import assert from "node:assert/strict";
assert.ok(STAT_CATALOG.length >= 100);
assert.equal(STAT_CATALOG.length, 104);
assert.equal(STAT_FAMILIES.length, 10);
for (const item of STAT_CATALOG) {{
  assert.ok(item.id && item.family && item.name && item.tag && item.description && item.hypothesis && item.previewSvg && item.defaultParams);
  if (item.family !== "Laboratorium 3D WebGL") assert.ok(registeredMethodIds.includes(item.id), `${{item.id}} missing from engine`);
}}
''')


def test_risk_catalog_and_facade():
    run_node(f'''
import {{ RISK_METHOD_CATALOG, riskRegistry }} from "{RISK}";
import {{ registeredMethodIds, runStatisticalMethod }} from "{FACADE}";
import assert from "node:assert/strict";
assert.equal(RISK_METHOD_CATALOG.length, 38);
assert.equal(Object.keys(riskRegistry).length, 38);
assert.ok(registeredMethodIds.includes("cornish_fisher_var"));
assert.equal(typeof runStatisticalMethod, "function");
''')


def test_risk_simulation_multivariate_methods():
    run_node(f'''
import {{ cornishFisherVaR, cvar, kupiecPOF, pca, choleskyMC, blockBootstrapMC, kMeansRegimes }} from "{RISK}";
import assert from "node:assert/strict";
const r=[-.04,-.03,-.02,-.01,.0,.01,.02,.03,.04,.05];
assert.ok(Number.isFinite(cornishFisherVaR(r,.95)));
assert.ok(Number.isFinite(cvar(r,.95)));
const pof=kupiecPOF(5,100,.95);
assert.ok(pof && Number.isFinite(pof.lr));
const data=Array.from({{length:30}},(_,i)=>[i+Math.sin(i),i*.5+Math.cos(i)]);
const pc=pca(data);
assert.ok(pc && pc.values.length===2 && pc.loadings.length===2);
const mc=choleskyMC(100,[[.04,.01],[.01,.09]],200,12,7);
assert.ok(mc && mc.fan.length===13 && mc.histogram.length===200);
const boot=blockBootstrapMC([-.02,-.01,.01,.02,.03],200,12,3,7);
assert.ok(boot && boot.histogram.length===200);
const regimes=kMeansRegimes([[.01,.1],[.02,.12],[.2,.5],[.21,.55]],2);
assert.ok(regimes && regimes.labels.length===4);
''')

def test_stat_3d_all_10_generators():
    run_node(f'''
import {{ STAT_3D_IDS, buildStat3DData }} from "{LAB_3D}";
import STAT_CATALOG from "{CATALOG}";
import assert from "node:assert/strict";

const catalog3d = STAT_CATALOG.filter(item => item.family === "Laboratorium 3D WebGL").map(item => item.id);
assert.deepEqual([...STAT_3D_IDS].sort(), [...catalog3d].sort());

const dates = Array.from({{ length: 90 }}, (_, i) => `2026-01-${{String((i % 28) + 1).padStart(2, "0")}}_${{Math.floor(i / 28)}}`);
const makeSeries = (id, name, base, phase, isRate = false) => ({{
  id,
  name,
  is_rate: isRate,
  frequency: "daily",
  values: dates.map((date, i) => ({{ date, value: isRate ? base + 0.2 * Math.sin(i * 0.1 + phase) : base * Math.exp(0.0005 * i + 0.03 * Math.sin(i * 0.2 + phase)) }})),
}});

const allSeries = [
  makeSeries("CURVE_US_3M", "USA 3M", 4.1, 0, true),
  makeSeries("CURVE_US_2Y", "USA 2Y", 4.3, 0.3, true),
  makeSeries("CURVE_US_10Y", "USA 10Y", 4.6, 0.7, true),
  makeSeries("WIG20", "WIG20", 2400, 0.1),
  makeSeries("MWIG40", "mWIG40", 6200, 0.5),
  makeSeries("NBP_USD_PLN", "USD/PLN", 4.0, 1.1),
  makeSeries("SECTOR_BANKS", "Banki", 1000, 1.6),
  makeSeries("SECTOR_TECH", "Tech", 500, 2.2),
];

const x = Array.from({{ length: 90 }}, (_, i) => 0.001 + 0.015 * Math.sin(i * 0.35) + 0.005 * Math.cos(i * 0.7));
const y = Array.from({{ length: 90 }}, (_, i) => 0.0005 + 0.012 * Math.sin(i * 0.35 + 0.4) - 0.004 * Math.cos(i * 0.5));
const context = {{ x, y, dates, a: allSeries[3], b: allSeries[5], series: [allSeries[3], allSeries[5]], allSeries }};

for (const id of STAT_3D_IDS) {{
  const spec = buildStat3DData(id, context, {{ punkty: 100 }});
  assert.equal(spec.ok, true, `3D method ${{id}} failed: ${{spec.warning}}`);
  assert.ok(Array.isArray(spec.traces) && spec.traces.length >= 1, `No traces for ${{id}}`);
  const trace = spec.traces[0];
  const nums = Array.isArray(trace.z?.[0]) ? trace.z.flat() : trace.z;
  assert.ok(nums.length > 0 && nums.every(Number.isFinite), `Non-finite values in ${{id}}`);
}}
''')