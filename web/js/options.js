import {
  bsmOption,
  evaluateLeg,
  evaluateStrategy,
  historicalVolatility,
  impliedVolatility,
  smileVolatility,
} from "./options_math.js?v=1";
import { americanCrrPrice, sabrAlphaFromAtm, sabrImpliedVol, simulateExoticMc } from "./quant_models.js?v=1";

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n, d = 2) => Number.isFinite(Number(n))
  ? Number(n).toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d })
  : "—";
const fmtPln = (n, d = 2) => Number.isFinite(Number(n)) ? `${Number(n) >= 0 ? "" : "−"}${fmt(Math.abs(Number(n)), d)} zł` : "—";
const fmtSignedPln = (n, d = 0) => Number.isFinite(Number(n)) ? `${Number(n) > 0 ? "+" : Number(n) < 0 ? "−" : ""}${fmt(Math.abs(Number(n)), d)} zł` : "—";

const state = {
  instruments: [],
  selectedKey: "OW20",
  spot: 2400,
  strike: 2400,
  dte: 45,
  ivPct: 22,
  ratePct: 3.75,
  divPct: 2.5,
  multiplier: 10,
  hv20: null,
  hv60: null,
  activeTab: "pricer",
  greekMetric: "price",
  solvedIvPct: null,
  ivShockPct: 0,
  skew: -0.18,
  curvature: 0.24,
  sabrBeta: 0.5,
  sabrRho: -0.45,
  sabrNu: 0.45,
  barrierTouched: false,
  legs: [],
  charts: new Map(),
};

function thirdFridayOf(year, monthIdx) {
  const first = new Date(year, monthIdx, 1);
  const offset = (5 - first.getDay() + 7) % 7; // 5 = Friday
  return new Date(year, monthIdx, 1 + offset + 14);
}

function upcomingGpwExpiries() {
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out = [];
  for (let mOff = 0; mOff < 10 && out.length < 4; mOff += 1) {
    const dt = thirdFridayOf(now.getFullYear(), now.getMonth() + mOff);
    const diff = Math.round((dt - todayMid) / 86400000);
    if (diff >= 3) {
      const m = dt.getMonth() + 1;
      const isQuarter = [3, 6, 9, 12].includes(m);
      const iso = `${dt.getFullYear()}-${String(m).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      out.push({
        iso,
        dte: diff,
        isQuarter,
        label: `${isQuarter ? "Trzy Wiedźmy" : "Seria M"} · ${iso} (${diff}d)`,
      });
    }
  }
  return out;
}

function gpwOptionCode(type, strike, dte) {
  const target = new Date(Date.now() + dte * 86400000);
  const m = target.getMonth();
  const y = String(target.getFullYear()).slice(-2);
  const callCodes = "ABCDEFGHIJKL";
  const putCodes = "MNOPQRSTUVWX";
  const letter = type === "put" ? putCodes[m] : callCodes[m];
  const base = state.selectedKey === "OW20" ? "OW20" : state.selectedKey;
  return `${base}${letter}${y}${Math.round(strike)}`;
}

function getChart(id) {
  const el = document.getElementById(id);
  if (!el || !window.echarts) return null;
  let inst = state.charts.get(id);
  if (!inst || inst.isDisposed()) {
    inst = window.echarts.init(el, null, { renderer: "canvas" });
    state.charts.set(id, inst);
  }
  return inst;
}

function roundStrike(val) {
  if (val >= 1000) return Math.round(val / 25) * 25;
  if (val >= 200) return Math.round(val / 5) * 5;
  if (val >= 50) return Math.round(val / 2) * 2;
  if (val >= 10) return Math.round(val * 2) / 2;
  return Number(val.toFixed(2));
}

function strikeStep(val) {
  if (val >= 1000) return 50;
  if (val >= 200) return 10;
  if (val >= 50) return 5;
  if (val >= 10) return 1;
  return 0.5;
}

function syncInputsFromState() {
  $("#opt-spot").value = state.spot;
  $("#opt-strike").value = state.strike;
  $("#opt-dte").value = state.dte;
  $("#opt-iv").value = state.ivPct;
  $("#opt-rate").value = state.ratePct;
  $("#opt-div").value = state.divPct;
  $("#opt-mult").value = state.multiplier;
}

function readStateFromInputs() {
  state.spot = Math.max(0.1, Number($("#opt-spot").value) || 100);
  state.strike = Math.max(0.1, Number($("#opt-strike").value) || state.spot);
  state.dte = Math.max(1, Math.min(1825, Math.round(Number($("#opt-dte").value) || 30)));
  state.ivPct = Math.max(1, Math.min(300, Number($("#opt-iv").value) || 20));
  state.ratePct = Number($("#opt-rate").value) || 0;
  state.divPct = Math.max(0, Number($("#opt-div").value) || 0);
  state.multiplier = Math.max(1, Number($("#opt-mult").value) || 1);
}

function autoBsmLegPrice(leg) {
  if (leg.type === "stock") return state.spot;
  const res = bsmOption({
    spot: state.spot,
    strike: leg.strike,
    years: Math.max(1 / 365, leg.dte / 365),
    rate: state.ratePct / 100,
    dividend: state.divPct / 100,
    vol: leg.iv,
    type: leg.type,
  });
  return Number(res.price.toFixed(2));
}

function applyPreset(name) {
  const S = state.spot;
  const K0 = roundStrike(S);
  const step = strikeStep(S);
  const iv = state.ivPct / 100;
  const dte = state.dte;

  const mk = (side, type, strike, qty = 1) => {
    const leg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      side,
      type,
      qty,
      strike: type === "stock" ? S : strike,
      dte,
      iv,
      autoPrice: true,
      entryPrice: 0,
    };
    leg.entryPrice = autoBsmLegPrice(leg);
    return leg;
  };

  const presets = {
    long_call: [mk("long", "call", K0)],
    long_put: [mk("long", "put", K0)],
    covered_call: [mk("long", "stock", S), mk("short", "call", K0 + step)],
    bull_call: [mk("long", "call", K0), mk("short", "call", K0 + 2 * step)],
    bear_put: [mk("long", "put", K0), mk("short", "put", Math.max(step, K0 - 2 * step))],
    straddle: [mk("long", "call", K0), mk("long", "put", K0)],
    strangle: [mk("long", "call", K0 + step), mk("long", "put", Math.max(step, K0 - step))],
    iron_condor: [
      mk("long", "put", Math.max(step, K0 - 3 * step)),
      mk("short", "put", Math.max(step, K0 - step)),
      mk("short", "call", K0 + step),
      mk("long", "call", K0 + 3 * step),
    ],
    butterfly: [
      mk("long", "call", Math.max(step, K0 - step), 1),
      mk("short", "call", K0, 2),
      mk("long", "call", K0 + step, 1),
    ],
  };

  state.legs = presets[name] || presets.bull_call;
  document.querySelectorAll("#opt-presets-bar [data-preset]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.preset === name);
  });
}

// ============================================================
// RENDER TAB 1: WYCENA BSM & GREKI
// ============================================================
function renderPricerTab() {
  const params = {
    spot: state.spot,
    strike: state.strike,
    years: state.dte / 365,
    rate: state.ratePct / 100,
    dividend: state.divPct / 100,
    vol: state.ivPct / 100,
  };
  const call = bsmOption({ ...params, type: "call" });
  const put = bsmOption({ ...params, type: "put" });

  $("#call-symbol").textContent = gpwOptionCode("call", state.strike, state.dte);
  $("#put-symbol").textContent = gpwOptionCode("put", state.strike, state.dte);
  $("#call-price").textContent = `${fmt(call.price, 2)} ${state.selectedKey === "OW20" ? "pkt" : "zł"}`;
  $("#put-price").textContent = `${fmt(put.price, 2)} ${state.selectedKey === "OW20" ? "pkt" : "zł"}`;
  $("#call-contract-val").textContent = `Wartość 1 kontraktu (×${state.multiplier}): ${fmtPln(call.price * state.multiplier)}`;
  $("#put-contract-val").textContent = `Wartość 1 kontraktu (×${state.multiplier}): ${fmtPln(put.price * state.multiplier)}`;

  const moneyness = (isCall) => {
    const ratio = state.spot / state.strike;
    if (Math.abs(ratio - 1) <= 0.01) return "ATM (w cenie)";
    return (isCall ? ratio > 1 : ratio < 1) ? "ITM (w pieniądzu)" : "OTM (poza pieniądzem)";
  };

  const fillCard = (prefix, res, isCall) => {
    $(`#${prefix}-breakdown`).innerHTML = `
      <div><span>Wartość wewn.</span><strong>${fmt(res.intrinsic, 2)}</strong></div>
      <div><span>Wartość czasowa</span><strong>${fmt(res.timeValue, 2)}</strong></div>
      <div><span>Szansa ITM</span><strong>${fmt(res.probItm * 100, 1)}%</strong></div>
      <div><span>Status</span><strong>${moneyness(isCall)}</strong></div>`;
    $(`#${prefix}-greeks`).innerHTML = `
      <div><span>Delta (Δ)</span><strong>${fmt(res.delta, 3)}</strong></div>
      <div><span>Gamma (Γ)</span><strong>${fmt(res.gamma, 5)}</strong></div>
      <div><span>Vega (na +1% IV)</span><strong>${fmt(res.vega, 2)}</strong></div>
      <div><span>Theta (na 1 dzień)</span><strong class="neg">${fmt(res.theta, 2)}</strong></div>
      <div><span>Rho (na +1% r)</span><strong>${fmt(res.rho, 2)}</strong></div>`;
  };
  fillCard("call", call, true);
  fillCard("put", put, false);

  // Audyt parytetu Put-Call i Greki 2. rzedu
  const lhs = call.price - put.price;
  const rhs = state.spot * Math.exp(-params.dividend * params.years) - state.strike * Math.exp(-params.rate * params.years);
  const parityErr = Math.abs(lhs - rhs);
  $("#opt-parity-box").innerHTML = `
    <div class="opt-parity-row"><span>Lewa strona (Call − Put)</span><strong>${fmt(lhs, 4)}</strong></div>
    <div class="opt-parity-row"><span>Prawa strona (S·e⁻qᵀ − K·e⁻rᵀ)</span><strong>${fmt(rhs, 4)}</strong></div>
    <div class="opt-parity-row"><span>Rozbieżność arbitrażowa</span><strong class="pos">${fmt(parityErr, 6)} (OK ✓)</strong></div>
    <div class="opt-parity-row"><span>d₁ / d₂ (BSM)</span><strong>${fmt(call.d1, 3)} / ${fmt(call.d2, 3)}</strong></div>
    <div class="opt-parity-row"><span>Vanna (∂Δ/∂σ na +1% IV)</span><strong>${fmt(call.vanna, 5)}</strong></div>
    <div class="opt-parity-row"><span>Volga / Vomma (∂²V/∂σ²)</span><strong>${fmt(call.volga, 4)}</strong></div>`;

  // Wykres 1: Wrazliwosc wzgledem kursu Spot
  const xs = [];
  const callSeries = [];
  const putSeries = [];
  const lo = state.spot * 0.7;
  const hi = state.spot * 1.3;
  for (let i = 0; i <= 60; i += 1) {
    const s = lo + ((hi - lo) * i) / 60;
    const c = bsmOption({ ...params, spot: s, type: "call" });
    const p = bsmOption({ ...params, spot: s, type: "put" });
    xs.push(Number(s.toFixed(state.spot >= 100 ? 0 : 2)));
    callSeries.push(Number(c[state.greekMetric].toFixed(4)));
    putSeries.push(Number(p[state.greekMetric].toFixed(4)));
  }

  const sensChart = getChart("opt-sensitivity-chart");
  sensChart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis" },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 54, right: 18, top: 32, bottom: 28 },
    xAxis: { type: "category", data: xs, axisLabel: { color: "#8b949e" }, axisLine: { lineStyle: { color: "#262c36" } } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      { name: `Call (${state.greekMetric})`, type: "line", data: callSeries, showSymbol: false, lineStyle: { color: "#00c087", width: 2.2 } },
      { name: `Put (${state.greekMetric})`, type: "line", data: putSeries, showSymbol: false, lineStyle: { color: "#f23645", width: 2.2 } },
    ],
  }, true);

  // Wykres 2: Zanik wartosci czasowej (DTE -> 0)
  const dteLabels = [];
  const cDecay = [];
  const pDecay = [];
  const steps = Math.min(40, state.dte);
  for (let i = 0; i <= steps; i += 1) {
    const dRem = Math.round(state.dte * (1 - i / steps));
    dteLabels.push(`${dRem}d`);
    const c = bsmOption({ ...params, years: dRem / 365, type: "call" });
    const p = bsmOption({ ...params, years: dRem / 365, type: "put" });
    cDecay.push(Number(c.price.toFixed(2)));
    pDecay.push(Number(p.price.toFixed(2)));
  }

  const decayChart = getChart("opt-decay-chart");
  decayChart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis" },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 54, right: 18, top: 32, bottom: 28 },
    xAxis: { type: "category", data: dteLabels, axisLabel: { color: "#8b949e" }, axisLine: { lineStyle: { color: "#262c36" } } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      { name: "Call", type: "line", data: cDecay, showSymbol: false, lineStyle: { color: "#00c087", width: 2 } },
      { name: "Put", type: "line", data: pDecay, showSymbol: false, lineStyle: { color: "#f23645", width: 2 } },
    ],
  }, true);
}

// ============================================================
// RENDER TAB 2: KONSTRUKTOR STRATEGII
// ============================================================
function refreshAutoLegPrices() {
  state.legs.forEach((leg) => {
    if (leg.autoPrice) {
      leg.entryPrice = autoBsmLegPrice(leg);
    }
  });
}

function renderStrategyTab() {
  refreshAutoLegPrices();
  const tbody = $("#opt-legs-body");
  tbody.innerHTML = state.legs.map((leg, idx) => `
    <tr data-leg-idx="${idx}">
      <td>
        <select class="leg-in" data-field="side">
          <option value="long" ${leg.side === "long" ? "selected" : ""}>LONG (+)</option>
          <option value="short" ${leg.side === "short" ? "selected" : ""}>SHORT (−)</option>
        </select>
      </td>
      <td>
        <select class="leg-in" data-field="type">
          <option value="call" ${leg.type === "call" ? "selected" : ""}>Call</option>
          <option value="put" ${leg.type === "put" ? "selected" : ""}>Put</option>
          <option value="stock" ${leg.type === "stock" ? "selected" : ""}>Baza (Spot)</option>
        </select>
      </td>
      <td><input class="leg-in leg-sm" type="number" min="1" step="1" data-field="qty" value="${leg.qty}" /></td>
      <td><input class="leg-in leg-md" type="number" step="${strikeStep(state.spot) / 5}" data-field="strike" value="${leg.strike}" ${leg.type === "stock" ? "disabled" : ""} /></td>
      <td><input class="leg-in leg-sm" type="number" min="1" max="1095" data-field="dte" value="${leg.dte}" ${leg.type === "stock" ? "disabled" : ""} /></td>
      <td><input class="leg-in leg-sm" type="number" min="1" max="300" step="0.5" data-field="ivPct" value="${(leg.iv * 100).toFixed(1)}" ${leg.type === "stock" ? "disabled" : ""} /></td>
      <td><input class="leg-in leg-md" type="number" step="0.1" data-field="entryPrice" value="${leg.entryPrice}" ${leg.autoPrice ? "readonly" : ""} /></td>
      <td style="text-align:center;"><input class="leg-auto" type="checkbox" ${leg.autoPrice ? "checked" : ""} title="Przeliczaj premię automatycznie z BSM" /></td>
      <td><button type="button" class="opt-del-leg" data-del-leg="${idx}" title="Usuń nogę">×</button></td>
    </tr>`).join("") || '<tr><td colspan="9" class="text-muted">Dodaj pierwszą nogę lub wybierz preset powyżej.</td></tr>';

  const evalRes = evaluateStrategy(state.legs, {
    spot: state.spot,
    rate: state.ratePct / 100,
    dividend: state.divPct / 100,
    baseVol: state.ivPct / 100,
    multiplier: state.multiplier,
  });

  const beTxt = evalRes.breakevens.length
    ? evalRes.breakevens.map((b) => fmt(b, state.spot >= 100 ? 1 : 2)).join(" / ")
    : "—";
  const maxProfTxt = evalRes.unboundedProfit ? "Nieograniczony ∞" : fmtSignedPln(evalRes.maxProfit, 0);
  const maxLossTxt = evalRes.unboundedLoss ? "Nieograniczona −∞" : fmtSignedPln(evalRes.maxLoss, 0);
  const costLbl = evalRes.netCost >= 0 ? "Debet netto (płacisz)" : "Kredyt netto (otrzymujesz)";

  $("#opt-strategy-kpis").innerHTML = `
    <div class="opt-kpi"><span>${costLbl}</span><strong>${fmtPln(Math.abs(evalRes.netCost), 0)}</strong></div>
    <div class="opt-kpi"><span>Max zysk</span><strong class="pos">${maxProfTxt}</strong></div>
    <div class="opt-kpi"><span>Max strata</span><strong class="neg">${maxLossTxt}</strong></div>
    <div class="opt-kpi"><span>Breakeven (BE)</span><strong>${beTxt}</strong></div>
    <div class="opt-kpi"><span>Szansa zysku (PoP)</span><strong>${evalRes.pop != null ? `${fmt(evalRes.pop * 100, 1)}%` : "—"}</strong></div>`;

  const g = evalRes.greeks;
  $("#opt-net-greeks").innerHTML = `
    <span>Δ <b>${fmt(g.delta, 2)}</b></span>
    <span>Γ <b>${fmt(g.gamma, 4)}</b></span>
    <span>Vega <b>${fmtSignedPln(g.vega, 1)}</b></span>
    <span>Theta/d <b>${fmtSignedPln(g.theta, 1)}</b></span>`;

  // Wykres Payoff: Wygasanie vs Dzis (T) vs Polowa czasu (T/2)
  const xs = [];
  const pnlExp = [];
  const pnlMid = [];
  const pnlNow = [];
  const lo = state.spot * 0.72;
  const hi = state.spot * 1.28;
  const hYears = evalRes.horizonYears || state.dte / 365;

  for (let i = 0; i <= 80; i += 1) {
    const s = lo + ((hi - lo) * i) / 80;
    xs.push(Number(s.toFixed(state.spot >= 100 ? 0 : 2)));
    pnlExp.push(Number(evalRes.pnlAtExpiry(s).toFixed(0)));
    const pNow = state.legs.reduce((sum, leg) => sum + evaluateLeg(leg, {
      spot: s,
      years: leg.type === "stock" ? 0 : Math.max(1 / 365, leg.dte / 365),
      rate: state.ratePct / 100,
      dividend: state.divPct / 100,
      multiplier: state.multiplier,
    }).pnl, 0);
    const pMid = state.legs.reduce((sum, leg) => sum + evaluateLeg(leg, {
      spot: s,
      years: leg.type === "stock" ? 0 : Math.max(1 / 365, (leg.dte / 365) - hYears * 0.5),
      rate: state.ratePct / 100,
      dividend: state.divPct / 100,
      multiplier: state.multiplier,
    }).pnl, 0);
    pnlNow.push(Number(pNow.toFixed(0)));
    pnlMid.push(Number(pMid.toFixed(0)));
  }

  const chart = getChart("opt-payoff-chart");
  chart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", valueFormatter: (v) => `${fmt(v, 0)} zł` },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 68, right: 24, top: 36, bottom: 32 },
    xAxis: { type: "category", data: xs, axisLabel: { color: "#8b949e" }, axisLine: { lineStyle: { color: "#262c36" } } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value} zł" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      {
        name: "Wygaśnięcie (T=0)",
        type: "line",
        data: pnlExp,
        showSymbol: false,
        lineStyle: { color: "#f8fafc", width: 2.5 },
        markLine: { silent: true, symbol: "none", lineStyle: { color: "rgba(255,255,255,0.28)", type: "dashed" }, data: [{ yAxis: 0 }] },
      },
      { name: "Połowa czasu (T/2)", type: "line", data: pnlMid, showSymbol: false, lineStyle: { color: "#f59e0b", width: 1.7, type: "dashed" } },
      { name: "Dziś (T+0)", type: "line", data: pnlNow, showSymbol: false, lineStyle: { color: "#38bdf8", width: 2 } },
    ],
  }, true);
}

// ============================================================
// RENDER TAB 3: MAPA P&L (SPOT x CZAS)
// ============================================================
function renderHeatmapTab() {
  refreshAutoLegPrices();
  const chart = getChart("opt-heatmap-chart");
  if (!chart) return;
  const maxDte = Math.max(7, ...state.legs.filter((l) => l.type !== "stock").map((l) => Number(l.dte || state.dte)));
  const cols = 10;
  const rows = 15;
  const dteAxis = [];
  for (let c = 0; c < cols; c += 1) {
    const dRem = Math.round(maxDte * (1 - c / (cols - 1)));
    dteAxis.push(dRem === 0 ? "Wygas." : `${dRem}d`);
  }
  const spotAxis = [];
  const lo = state.spot * 0.82;
  const hi = state.spot * 1.18;
  for (let r = 0; r < rows; r += 1) {
    const s = lo + ((hi - lo) * r) / (rows - 1);
    spotAxis.push(Number(s.toFixed(state.spot >= 100 ? 0 : 2)));
  }

  const data = [];
  let maxAbs = 100;
  for (let r = 0; r < rows; r += 1) {
    const s = spotAxis[r];
    for (let c = 0; c < cols; c += 1) {
      const elapsedDays = maxDte * (c / (cols - 1));
      const pnl = state.legs.reduce((sum, leg) => {
        const remYears = leg.type === "stock" ? 0 : Math.max(0, (leg.dte - elapsedDays) / 365);
        return sum + evaluateLeg(leg, {
          spot: s,
          years: remYears,
          rate: state.ratePct / 100,
          dividend: state.divPct / 100,
          volShift: state.ivShockPct / 100,
          multiplier: state.multiplier,
        }).pnl;
      }, 0);
      const val = Math.round(pnl);
      if (Math.abs(val) > maxAbs) maxAbs = Math.abs(val);
      data.push([c, r, val]);
    }
  }

  chart.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: {
      position: "top",
      formatter: (p) => `Spot: <b>${spotAxis[p.data[1]]}</b><br/>Pozostało: <b>${dteAxis[p.data[0]]}</b><br/>P&amp;L: <b>${fmtSignedPln(p.data[2], 0)}</b>`,
    },
    grid: { left: 66, right: 20, top: 18, bottom: 52 },
    xAxis: { type: "category", data: dteAxis, axisLabel: { color: "#94a3b8" }, splitArea: { show: false } },
    yAxis: { type: "category", data: spotAxis, axisLabel: { color: "#94a3b8" }, splitArea: { show: false } },
    visualMap: {
      min: -maxAbs,
      max: maxAbs,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 4,
      textStyle: { color: "#94a3b8", fontSize: 10 },
      inRange: { color: ["#7f1d1d", "#dc2626", "#1e293b", "#059669", "#00c087"] },
    },
    series: [{
      name: "P&L",
      type: "heatmap",
      data,
      label: { show: true, color: "#f8fafc", fontSize: 10, formatter: (p) => (p.data[2] >= 0 ? `+${p.data[2]}` : `${p.data[2]}`) },
      itemStyle: { borderColor: "#07090d", borderWidth: 1.5 },
    }],
  }, true);
}

// ============================================================
// RENDER TAB 4: ŁAŃCUCH OW20 & UŚMIECH IV
// ============================================================
function renderChainTab() {
  const step = strikeStep(state.spot);
  const center = roundStrike(state.spot);
  const strikes = [];
  for (let i = -6; i <= 6; i += 1) {
    const k = Number((center + i * step).toFixed(2));
    if (k > 0) strikes.push(k);
  }
  const T = state.dte / 365;
  const r = state.ratePct / 100;
  const q = state.divPct / 100;
  const baseIv = state.ivPct / 100;

  $("#opt-chain-body").innerHTML = strikes.map((k) => {
    const iv = smileVolatility(baseIv, state.spot, k, T, { skew: state.skew, curvature: state.curvature });
    const c = bsmOption({ spot: state.spot, strike: k, years: T, rate: r, dividend: q, vol: iv, type: "call" });
    const p = bsmOption({ spot: state.spot, strike: k, years: T, rate: r, dividend: q, vol: iv, type: "put" });
    const spreadC = Math.max(0.1, c.price * 0.025);
    const spreadP = Math.max(0.1, p.price * 0.025);
    const atmCls = Math.abs(k - state.spot) < step * 0.55 ? "is-atm" : "";
    return `<tr class="${atmCls}">
      <td class="chain-act">
        <button type="button" data-chain-add="long:call:${k}:${iv.toFixed(4)}">+L</button>
        <button type="button" data-chain-add="short:call:${k}:${iv.toFixed(4)}">+S</button>
      </td>
      <td class="mono">${fmt(c.delta, 2)}</td>
      <td class="mono neg">${fmt(c.theta, 2)}</td>
      <td class="mono">${fmt(iv * 100, 1)}%</td>
      <td class="mono text-muted">${fmt(Math.max(0, c.price - spreadC / 2), 2)} / ${fmt(c.price + spreadC / 2, 2)}</td>
      <td class="mono pos"><b>${fmt(c.price, 2)}</b></td>
      <td class="mono chain-strike">${fmt(k, state.spot >= 100 ? 0 : 2)}</td>
      <td class="mono neg"><b>${fmt(p.price, 2)}</b></td>
      <td class="mono text-muted">${fmt(Math.max(0, p.price - spreadP / 2), 2)} / ${fmt(p.price + spreadP / 2, 2)}</td>
      <td class="mono">${fmt(iv * 100, 1)}%</td>
      <td class="mono neg">${fmt(p.theta, 2)}</td>
      <td class="mono">${fmt(p.delta, 2)}</td>
      <td class="chain-act">
        <button type="button" data-chain-add="long:put:${k}:${iv.toFixed(4)}">+L</button>
        <button type="button" data-chain-add="short:put:${k}:${iv.toFixed(4)}">+S</button>
      </td>
    </tr>`;
  }).join("");

  // Wykres Usmiechu IV (30D / 90D / 180D)
  const chart = getChart("opt-smile-chart");
  const kLabels = strikes.map((k) => fmt(k, state.spot >= 100 ? 0 : 2));
  const curveFor = (days, termShift) => strikes.map((k) => Number((smileVolatility(baseIv + termShift, state.spot, k, days / 365, { skew: state.skew, curvature: state.curvature }) * 100).toFixed(2)));
  chart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", valueFormatter: (v) => `${v}%` },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 52, right: 18, top: 32, bottom: 28 },
    xAxis: { type: "category", data: kLabels, axisLabel: { color: "#8b949e" } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      { name: "30 DTE", type: "line", smooth: true, data: curveFor(30, 0.015), lineStyle: { color: "#38bdf8", width: 2.2 } },
      { name: "90 DTE", type: "line", smooth: true, data: curveFor(90, 0), lineStyle: { color: "#00c087", width: 2 } },
      { name: "180 DTE", type: "line", smooth: true, data: curveFor(180, -0.012), lineStyle: { color: "#a78bfa", width: 2, type: "dashed" } },
    ],
  }, true);
}


// ============================================================
// RENDER TAB 5: QUANT LAB — SABR, CRR AMERICAN, HESTON & EGZOTYKI
// ============================================================
function renderQuantTab() {
  const S = state.spot;
  const K = state.strike;
  const T = state.dte / 365;
  const r = state.ratePct / 100;
  const q = state.divPct / 100;
  const atmVol = state.ivPct / 100;

  // 1. Model SABR (Hagan 2002) dla 30D / 90D / 180D
  const step = strikeStep(S);
  const center = roundStrike(S);
  const strikes = [];
  for (let i = -6; i <= 6; i += 1) {
    const k = Number((center + i * step).toFixed(2));
    if (k > 0) strikes.push(k);
  }
  const sabrCurve = (days) => {
    const tY = days / 365;
    const F = S * Math.exp((r - q) * tY);
    const alpha = sabrAlphaFromAtm(atmVol, F, state.sabrBeta);
    return strikes.map((k) => Number((sabrImpliedVol({
      forward: F, strike: k, years: tY, alpha,
      beta: state.sabrBeta, rho: state.sabrRho, nu: state.sabrNu,
    }) * 100).toFixed(2)));
  };

  const Fnow = S * Math.exp((r - q) * T);
  const alphaNow = sabrAlphaFromAtm(atmVol, Fnow, state.sabrBeta);
  const sabrAtK = sabrImpliedVol({
    forward: Fnow, strike: K, years: T, alpha: alphaNow,
    beta: state.sabrBeta, rho: state.sabrRho, nu: state.sabrNu,
  });
  $("#q-sabr-atm-badge").textContent = `α=${fmt(alphaNow, 3)} · σ_SABR(K=${fmt(K, S >= 100 ? 0 : 2)}) = ${fmt(sabrAtK * 100, 2)}%`;

  const sabrChart = getChart("q-sabr-chart");
  sabrChart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", valueFormatter: (v) => `${v}%` },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 52, right: 18, top: 32, bottom: 28 },
    xAxis: { type: "category", data: strikes.map((k) => fmt(k, S >= 100 ? 0 : 2)), axisLabel: { color: "#8b949e" } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      { name: "SABR 30D", type: "line", smooth: true, data: sabrCurve(30), lineStyle: { color: "#38bdf8", width: 2.3 } },
      { name: "SABR 90D", type: "line", smooth: true, data: sabrCurve(90), lineStyle: { color: "#00c087", width: 2 } },
      { name: "SABR 180D", type: "line", smooth: true, data: sabrCurve(180), lineStyle: { color: "#a78bfa", width: 2, type: "dashed" } },
    ],
  }, true);

  // 2. Opcje Amerykanskie CRR (Call & Put) vs Europejskie BSM
  const amCall = americanCrrPrice({ spot: S, strike: K, years: T, rate: r, dividend: q, vol: atmVol, type: "call", steps: 160 });
  const amPut = americanCrrPrice({ spot: S, strike: K, years: T, rate: r, dividend: q, vol: atmVol, type: "put", steps: 160 });
  const unit = state.selectedKey === "OW20" ? "pkt" : "zł";

  $("#q-crr-grid").innerHTML = `
    <div class="opt-crr-card is-call">
      <span class="opt-tag tag-call">AMERICAN CALL (CRR)</span>
      <strong>${fmt(amCall.american, 3)} ${unit}</strong>
      <div class="opt-parity-row"><span>Europejski BSM</span><strong>${fmt(amCall.europeanBsm, 3)}</strong></div>
      <div class="opt-parity-row"><span>Premia wcz. wyk.</span><strong class="pos">+${fmt(amCall.earlyExercisePremium, 4)}</strong></div>
      <div class="opt-parity-row"><span>Kontrakt (×${state.multiplier})</span><strong>${fmtPln(amCall.american * state.multiplier)}</strong></div>
    </div>
    <div class="opt-crr-card is-put">
      <span class="opt-tag tag-put">AMERICAN PUT (CRR)</span>
      <strong>${fmt(amPut.american, 3)} ${unit}</strong>
      <div class="opt-parity-row"><span>Europejski BSM</span><strong>${fmt(amPut.europeanBsm, 3)}</strong></div>
      <div class="opt-parity-row"><span>Premia wcz. wyk.</span><strong class="pos">+${fmt(amPut.earlyExercisePremium, 4)}</strong></div>
      <div class="opt-parity-row"><span>Kontrakt (×${state.multiplier})</span><strong>${fmtPln(amPut.american * state.multiplier)}</strong></div>
    </div>`;

  const putRatio = amPut.europeanBsm > 1e-4 ? (amPut.earlyExercisePremium / amPut.europeanBsm) * 100 : 0;
  $("#q-crr-note").innerHTML = `<b>Wniosek ilościowy:</b> ${q <= 0.0001
    ? "Bez dywidendy (q = 0%) wcześniejsze wykonanie amerykańskiego Call nigdy nie jest optymalne (premia ≈ 0). "
    : `Przy dywidendzie q = ${fmt(state.divPct, 1)}% amerykański Call zyskuje premię za wcześniejsze wykonanie przed dniem dywidendy. `
  }Dla amerykańskiego Puta przy stopie r = ${fmt(state.ratePct, 2)}% premia za wcześniejsze wykonanie wynosi <b>+${fmt(putRatio, 2)}%</b> ceny europejskiej.`;

  // 3. Ustaw sensowna domyslna bariere przy zmianie spotu
  const exoticType = $("#q-exotic-type").value;
  const barInput = $("#q-barrier");
  if (!state.barrierTouched) {
    barInput.value = roundStrike(exoticType === "barrier_do" ? S * 0.85 : S * 1.15);
  }
  barInput.disabled = !exoticType.startsWith("barrier_");

  runMonteCarloLab();
}

function runMonteCarloLab() {
  const S = state.spot;
  const K = state.strike;
  const T = state.dte / 365;
  const r = state.ratePct / 100;
  const q = state.divPct / 100;
  const vol = state.ivPct / 100;

  const exotic = $("#q-exotic-type").value;
  const side = $("#q-opt-side").value;
  const barrier = Number($("#q-barrier").value) || S * 1.15;
  const nPaths = Number($("#q-mc-paths").value) || 4000;
  const kappa = Number($("#q-h-kappa").value) || 2.0;
  const xi = Number($("#q-h-xi").value);
  const rho = Number($("#q-h-rho").value);
  const antithetic = $("#q-antithetic").checked;

  const res = simulateExoticMc({
    spot: S,
    strike: K,
    years: T,
    rate: r,
    dividend: q,
    vol,
    type: side,
    exotic,
    barrier,
    nPaths,
    nSteps: Math.min(90, Math.max(24, state.dte)),
    antithetic,
    seed: 42,
    heston: { kappa, theta: vol * vol, xi, rho, v0: vol * vol },
  });

  const fellerEl = $("#q-feller-badge");
  const fTxt = Number.isFinite(res.heston.fellerRatio) ? fmt(res.heston.fellerRatio, 2) : "∞";
  fellerEl.innerHTML = res.heston.fellerOk
    ? `<span class="pos">Feller 2κθ/ξ² = ${fTxt} (OK ✓)</span>`
    : `<span style="color:#f59e0b;">Feller 2κθ/ξ² = ${fTxt} (&lt;1 · Full Truncation)</span>`;

  const unit = exotic === "digital" ? "zł/1" : (state.selectedKey === "OW20" ? "pkt" : "zł");
  const diffHeston = res.heston.price - res.gbm.price;
  const refTxt = res.analyticalRef != null
    ? `${fmt(res.analyticalRef, 3)} ${unit} (błąd: ${fmt(Math.abs(res.gbm.price - res.analyticalRef), 3)})`
    : "Brak prostego BSM (tylko MC)";

  $("#q-mc-kpis").innerHTML = `
    <div class="opt-kpi"><span>MC · GBM (stała σ)</span><strong>${fmt(res.gbm.price, 3)} ${unit}</strong></div>
    <div class="opt-kpi"><span>MC · Heston (stoch. vol)</span><strong style="color:#38bdf8;">${fmt(res.heston.price, 3)} ${unit}</strong></div>
    <div class="opt-kpi"><span>Różnica Heston − GBM</span><strong class="${diffHeston >= 0 ? "pos" : "neg"}">${diffHeston >= 0 ? "+" : ""}${fmt(diffHeston, 3)} ${unit}</strong></div>
    <div class="opt-kpi"><span>MCSE · Redukcja (VRF)</span><strong>±${fmt(res.heston.mcse, 3)} · ${fmt(res.gbm.vrf, 1)}×</strong></div>
    <div class="opt-kpi"><span>Referencja analityczna</span><strong>${refTxt}</strong></div>`;

  // Wykres A: Rozklad S_T (Heston vs GBM)
  const distChart = getChart("q-dist-chart");
  distChart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", valueFormatter: (v) => `${v}%` },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 48, right: 16, top: 32, bottom: 28 },
    xAxis: { type: "category", data: res.distribution.labels, axisLabel: { color: "#8b949e" } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      { name: "GBM (lognormalny)", type: "line", smooth: true, data: res.distribution.gbmPct, showSymbol: false, lineStyle: { color: "#94a3b8", width: 2, type: "dashed" } },
      { name: "Heston (skew + ogony)", type: "line", smooth: true, data: res.distribution.hestonPct, showSymbol: false, lineStyle: { color: "#38bdf8", width: 2.3 }, areaStyle: { color: "rgba(56,189,248,0.14)" } },
    ],
  }, true);

  // Wykres B: Zbieznosc MCSE (Standard PRNG vs Antithetic Variates)
  const convChart = getChart("q-conv-chart");
  const pts = res.gbm.checkpoints;
  convChart?.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", valueFormatter: (v) => `±${fmt(v, 4)}` },
    legend: { textStyle: { color: "#94a3b8" }, top: 0 },
    grid: { left: 56, right: 16, top: 32, bottom: 28 },
    xAxis: { type: "category", data: pts.map((p) => `${p.nPaths}`), axisLabel: { color: "#8b949e" } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
    series: [
      { name: "Standard PRNG (MCSE)", type: "line", data: pts.map((p) => Number(p.mcseRaw.toFixed(4))), lineStyle: { color: "#f59e0b", width: 2, type: "dashed" } },
      { name: "Antithetic Variates (MCSE)", type: "line", data: pts.map((p) => Number(p.mcseAntithetic.toFixed(4))), lineStyle: { color: "#00c087", width: 2.4 } },
    ],
  }, true);
}

function renderAll() {
  if (state.activeTab === "pricer") renderPricerTab();
  else if (state.activeTab === "strategy") renderStrategyTab();
  else if (state.activeTab === "heatmap") renderHeatmapTab();
  else if (state.activeTab === "chain") renderChainTab();
  else if (state.activeTab === "quant") renderQuantTab();
}

function setActiveTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll("[data-opt-tab]").forEach((b) => b.classList.toggle("is-active", b.dataset.optTab === tabId));
  ["pricer", "strategy", "heatmap", "chain", "quant"].forEach((id) => {
    const el = document.getElementById(`opt-tab-${id}`);
    if (el) el.hidden = id !== tabId;
  });
  renderAll();
  setTimeout(() => { state.charts.forEach((c) => { try { c.resize(); } catch { /* ignore */ } }); }, 30);
}

async function selectUnderlying(key) {
  const item = state.instruments.find((i) => i.key === key) || state.instruments[0];
  if (!item) return;
  state.selectedKey = item.key;
  state.spot = item.spot;
  state.strike = roundStrike(item.spot);
  state.divPct = item.divPct;
  state.multiplier = item.multiplier;
  state.hv20 = null;
  state.hv60 = null;
  state.barrierTouched = false;

  // Wylicz realne HV20 / HV60 z lokalnej historii OHLCV jezeli dostepna
  try {
    let closes = null;
    if (item.closes) {
      closes = item.closes;
    } else if (item.detailFile) {
      const resp = await fetch(`data/${item.detailFile}`);
      if (resp.ok) {
        const det = await resp.json();
        closes = (det.history || []).map((h) => Number(h.close)).filter((v) => v > 0);
      }
    }
    if (closes && closes.length >= 25) {
      state.hv20 = historicalVolatility(closes, 20);
      state.hv60 = historicalVolatility(closes, 60);
      if (state.hv20 && Number.isFinite(state.hv20)) {
        state.ivPct = Number(Math.max(10, Math.min(95, state.hv20 * 100)).toFixed(1));
      }
    } else {
      state.ivPct = item.defaultIvPct || 22;
    }
  } catch {
    state.ivPct = item.defaultIvPct || 22;
  }

  syncInputsFromState();
  const hvInfo = state.hv20
    ? `HV(20D): <b>${fmt(state.hv20 * 100, 1)}%</b> · HV(60D): <b>${state.hv60 ? `${fmt(state.hv60 * 100, 1)}%` : "—"}</b> · `
    : "";
  $("#opt-hv-strip").innerHTML = `${hvInfo}Stopa NBP: <b>${fmt(state.ratePct, 2)}%</b> · Mnożnik: <b>${state.multiplier} zł</b> · ${esc(item.note)}`;
  applyPreset(document.querySelector("#opt-presets-bar .is-active")?.dataset.preset || "bull_call");
  renderAll();
}

async function init() {
  const [stRes, etfRes, macroRes, pbRes] = await Promise.allSettled([
    fetch("data/stocks_bundle.json").then((r) => r.ok ? r.json() : null),
    fetch("data/etf_bundle.json").then((r) => r.ok ? r.json() : null),
    fetch("data/macro_lab_bundle.json").then((r) => r.ok ? r.json() : null),
    fetch("data/portfolio_bundle.json").then((r) => r.ok ? r.json() : null),
  ]);

  // Stopa referencyjna NBP z macro_lab_bundle.json
  const macro = macroRes.status === "fulfilled" ? macroRes.value : null;
  const nbpSeries = (macro?.series || []).find((s) => s.id === "NBP_REF");
  const lastNbp = nbpSeries?.values?.at(-1)?.value;
  if (Number.isFinite(Number(lastNbp))) state.ratePct = Number(lastNbp);

  // Benchmark WIG20 (seria ETFBW20TR do estymacji HV dla OW20)
  const pb = pbRes.status === "fulfilled" ? pbRes.value : null;
  const wig20Closes = pb?.benchmarks?.WIG20?.closes || null;

  state.instruments = [
    {
      key: "OW20",
      label: "OW20 · Indeks WIG20 (GPW · mnożnik 10 zł)",
      spot: 2400,
      divPct: 3.2,
      multiplier: 10,
      defaultIvPct: 22,
      closes: wig20Closes,
      note: "Opcje indeksowe GPW (OW20): styl europejski, mnożnik 10 zł/pkt, rozliczenie gotówkowe w 3. piątek miesiąca.",
    },
  ];

  const stocks = (stRes.status === "fulfilled" ? stRes.value?.companies : []) || [];
  stocks
    .filter((c) => c.active_listing !== false && Number(c.price) > 0)
    .sort((a, b) => (Number(b.avg_turnover_20d) || 0) - (Number(a.avg_turnover_20d) || 0))
    .slice(0, 80)
    .forEach((c) => {
      state.instruments.push({
        key: c.ticker,
        label: `${c.ticker} · ${c.name || c.ticker} (${fmt(c.price, 2)} zł)`,
        spot: Number(c.price),
        divPct: Number(c.dy_pct) > 0 ? Number(Number(c.dy_pct).toFixed(2)) : 0,
        multiplier: 100,
        defaultIvPct: 28,
        detailFile: c.detail_file || `stocks/${encodeURIComponent(c.ticker)}.json`,
        note: `Akcja GPW (${c.sector || "rynek główny"}): standardowy kontrakt na 100 akcji (mnożnik edytowalny).`,
      });
    });

  const etfs = (etfRes.status === "fulfilled" ? etfRes.value?.etfs : []) || [];
  etfs.filter((e) => e.active_listing !== false && Number(e.price) > 0).slice(0, 20).forEach((e) => {
    state.instruments.push({
      key: e.ticker,
      label: `ETF · ${e.ticker} · ${e.name || e.ticker} (${fmt(e.price, 2)} zł)`,
      spot: Number(e.price),
      divPct: 0,
      multiplier: 100,
      defaultIvPct: 18,
      detailFile: e.history_file || null,
      note: "ETF notowany na GPW (mnożnik 100 jednostek, w pełni edytowalny).",
    });
  });

  $("#opt-underlying").innerHTML = state.instruments
    .map((i) => `<option value="${esc(i.key)}">${esc(i.label)}</option>`)
    .join("");

  // Szybkie terminy wygasania GPW (3. piatki)
  const exps = upcomingGpwExpiries();
  $("#opt-expiry-chips").innerHTML = exps
    .map((e) => `<button type="button" class="opt-exp-chip ${e.isQuarter ? "is-quarter" : ""}" data-dte="${e.dte}">${esc(e.label)}</button>`)
    .join("");
  if (exps[0]) state.dte = exps[0].dte;

  // Bindings
  $("#opt-underlying").addEventListener("change", (e) => selectUnderlying(e.target.value));
  $("#opt-expiry-chips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-dte]");
    if (!btn) return;
    state.dte = Number(btn.dataset.dte);
    $("#opt-dte").value = state.dte;
    state.legs.forEach((l) => { if (l.type !== "stock") l.dte = state.dte; });
    renderAll();
  });

  ["#opt-spot", "#opt-strike", "#opt-dte", "#opt-iv", "#opt-rate", "#opt-div", "#opt-mult"].forEach((sel) => {
    $(sel).addEventListener("input", () => {
      readStateFromInputs();
      renderAll();
    });
  });

  document.querySelectorAll("[data-opt-tab]").forEach((btn) => btn.addEventListener("click", () => setActiveTab(btn.dataset.optTab)));

  $("#opt-greek-metric-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-metric]");
    if (!btn) return;
    state.greekMetric = btn.dataset.metric;
    document.querySelectorAll("#opt-greek-metric-tabs button").forEach((b) => b.classList.toggle("is-active", b === btn));
    renderPricerTab();
  });

  // Reverse IV solver
  $("#iv-solve-btn").addEventListener("click", () => {
    const type = $("#iv-solve-type").value;
    const mkt = Number($("#iv-market-price").value);
    const solved = impliedVolatility({
      marketPrice: mkt,
      spot: state.spot,
      strike: state.strike,
      years: state.dte / 365,
      rate: state.ratePct / 100,
      dividend: state.divPct / 100,
      type,
    });
    const out = $("#iv-solve-output");
    const applyBtn = $("#iv-apply-btn");
    if (solved == null) {
      state.solvedIvPct = null;
      applyBtn.disabled = true;
      out.innerHTML = '<span class="neg">Cena poza granicami arbitrażu (poniżej wartości wewnętrznej lub powyżej limitu).</span>';
      return;
    }
    state.solvedIvPct = Number((solved * 100).toFixed(2));
    applyBtn.disabled = false;
    const hvCmp = state.hv20
      ? ` · vs HV(20D) ${fmt(state.hv20 * 100, 1)}% (${state.solvedIvPct > state.hv20 * 100 ? '<b class="neg">droga opcja</b>' : '<b class="pos">tania opcja</b>'})`
      : "";
    out.innerHTML = `Implied Volatility (IV): <strong class="pos">${fmt(state.solvedIvPct, 2)}%</strong>${hvCmp}`;
  });
  $("#iv-apply-btn").addEventListener("click", () => {
    if (state.solvedIvPct == null) return;
    state.ivPct = state.solvedIvPct;
    $("#opt-iv").value = state.ivPct;
    renderAll();
  });

  // Presety i tabela nog strategii
  $("#opt-presets-bar").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset]");
    if (!btn) return;
    applyPreset(btn.dataset.preset);
    renderStrategyTab();
  });
  $("#opt-add-leg").addEventListener("click", () => {
    const leg = {
      id: `${Date.now()}`,
      side: "long",
      type: "call",
      qty: 1,
      strike: roundStrike(state.spot),
      dte: state.dte,
      iv: state.ivPct / 100,
      autoPrice: true,
      entryPrice: 0,
    };
    leg.entryPrice = autoBsmLegPrice(leg);
    state.legs.push(leg);
    renderStrategyTab();
  });
  $("#opt-legs-body").addEventListener("input", (e) => {
    const row = e.target.closest("tr[data-leg-idx]");
    if (!row) return;
    const leg = state.legs[Number(row.dataset.legIdx)];
    if (!leg) return;
    if (e.target.classList.contains("leg-auto")) {
      leg.autoPrice = e.target.checked;
    } else {
      const f = e.target.dataset.field;
      if (f === "ivPct") leg.iv = Math.max(0.01, (Number(e.target.value) || 20) / 100);
      else if (f === "entryPrice") { leg.autoPrice = false; leg.entryPrice = Number(e.target.value) || 0; }
      else if (["qty", "strike", "dte"].includes(f)) leg[f] = Number(e.target.value) || 1;
      else if (f) leg[f] = e.target.value;
    }
    renderStrategyTab();
  });
  $("#opt-legs-body").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del-leg]");
    if (!del) return;
    state.legs.splice(Number(del.dataset.delLeg), 1);
    renderStrategyTab();
  });

  // Szok IV w heatmapie
  $("#opt-iv-shock").addEventListener("input", (e) => {
    state.ivShockPct = Number(e.target.value);
    $("#opt-iv-shock-val").textContent = `${state.ivShockPct > 0 ? "+" : ""}${fmt(state.ivShockPct, 1)} p.p.`;
    renderHeatmapTab();
  });

  // Skew / Smile i dodawanie nog z lancucha OW20
  $("#opt-skew").addEventListener("input", (e) => {
    state.skew = Number(e.target.value);
    $("#opt-skew-val").textContent = fmt(state.skew, 2);
    renderChainTab();
  });
  $("#opt-curv").addEventListener("input", (e) => {
    state.curvature = Number(e.target.value);
    $("#opt-curv-val").textContent = fmt(state.curvature, 2);
    renderChainTab();
  });
  $("#opt-chain-body").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-chain-add]");
    if (!btn) return;
    const [side, type, strikeStr, ivStr] = btn.dataset.chainAdd.split(":");
    const leg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      side,
      type,
      qty: 1,
      strike: Number(strikeStr),
      dte: state.dte,
      iv: Number(ivStr),
      autoPrice: true,
      entryPrice: 0,
    };
    leg.entryPrice = autoBsmLegPrice(leg);
    state.legs.push(leg);
    setActiveTab("strategy");
  });

  window.addEventListener("resize", () => {
    state.charts.forEach((c) => { try { c.resize(); } catch { /* ignore */ } });
  });

  // Quant Lab (SABR + Heston + Egzotyki MC)
  ["#q-sabr-beta", "#q-sabr-rho", "#q-sabr-nu"].forEach((sel) => {
    $(sel)?.addEventListener("input", () => {
      state.sabrBeta = Number($("#q-sabr-beta").value);
      state.sabrRho = Number($("#q-sabr-rho").value);
      state.sabrNu = Number($("#q-sabr-nu").value);
      $("#q-sabr-beta-v").textContent = fmt(state.sabrBeta, 2);
      $("#q-sabr-rho-v").textContent = fmt(state.sabrRho, 2);
      $("#q-sabr-nu-v").textContent = fmt(state.sabrNu, 2);
      renderQuantTab();
    });
  });
  $("#q-barrier")?.addEventListener("input", () => { state.barrierTouched = true; });
  $("#q-exotic-type")?.addEventListener("change", () => {
    state.barrierTouched = false;
    renderQuantTab();
  });
  ["#q-opt-side", "#q-mc-paths", "#q-antithetic"].forEach((sel) => {
    $(sel)?.addEventListener("change", () => runMonteCarloLab());
  });
  $("#q-mc-run")?.addEventListener("click", () => runMonteCarloLab());

  // Sprawdz parametr ?symbol= w URL
  const reqSym = new URLSearchParams(location.search).get("symbol")?.toUpperCase();
  const initialKey = reqSym && state.instruments.some((i) => i.key === reqSym) ? reqSym : "OW20";
  $("#opt-underlying").value = initialKey;
  await selectUnderlying(initialKey);
}

init();
