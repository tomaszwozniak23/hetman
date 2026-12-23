// web/js/bonds.js - Hetman Obligacje v13 (Clean Rewrite)

import { portfolioStore } from "./portfolio_store.js";

const BELKA_RATE = 0.19;
const IKZE_EXIT_TAX = 0.10;
const RECOVERY_RATE = 0.40;
const TENORS = ["3M", "6M", "1Y", "2Y", "3Y", "5Y", "10Y"];

let BUNDLE = null;
let ACTIVE_ACCOUNT = "belka";
let ACTIVE_SEGMENT = "all";
let ACTIVE_CURVE_MODE = "market";
let ACTIVE_TENOR_HISTORY = "CURVE";
let ACTIVE_PRESET = "scatter";
let SORT_COL = "Stopa_Realna_Roczna_Pct";
let SORT_DIR = "desc";
let SHOW_ALL_ROWS = false;
let LAST_COMPARISON = { summary: [], schedule: [], assumptions: {} };

let perspectiveWorker = null;
let perspectiveTable = null;
let curveChart = null;
let labCharts = {};
let portfolioStoreReady = false;
let portfolioToastTimer;

const fmtNum = (val, digits = 2) => {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return Number(val).toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
const fmtPct = (val, digits = 2) => (val === null || val === undefined || Number.isNaN(val) ? "—" : `${fmtNum(val, digits)}%`);
const fmtPln = (val) => (val === null || val === undefined || Number.isNaN(val) ? "—" : `${fmtNum(val, 2)} zł`);
const fmtPp = (val) => (val === null || val === undefined || Number.isNaN(val) ? "—" : `${val > 0 ? "+" : ""}${fmtNum(val, 2)} p.p.`);
const asOfLabel = (...dates) => {
  const knownDates = [...new Set(dates.filter(Boolean))];
  if (!knownDates.length) return "Stan na — (brak daty źródłowej)";
  const formatted = knownDates.map((value) => {
    const raw = String(value);
    const fullDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (fullDate) return `${fullDate[3]}.${fullDate[2]}.${fullDate[1]}`;
    const monthDate = raw.match(/^(\d{4})-(\d{2})$/);
    if (monthDate) return `${monthDate[2]}.${monthDate[1]}`;
    return raw;
  });
  return `Stan na ${formatted.join(" · ")}`;
};
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

function showPortfolioToast(message, isError = false) {
  let toast = document.getElementById("portfolio-action-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "portfolio-action-toast";
    toast.className = "pf-toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.toggle("is-error", isError);
  toast.classList.remove("hidden");
  clearTimeout(portfolioToastTimer);
  portfolioToastTimer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

function choosePortfolioForBond() {
  const state = portfolioStore.getState();
  if (state.portfolios.length <= 1) return state.active_portfolio_id;
  const choices = state.portfolios.map((item, index) => `${index + 1}. ${item.name}`).join("\n");
  const answer = window.prompt(`Numer portfela docelowego:\n${choices}`, String(state.portfolios.findIndex((item) => item.id === state.active_portfolio_id) + 1));
  if (answer === null) return null;
  const selected = state.portfolios[Number(answer) - 1];
  if (!selected) throw new Error("Nieprawidłowy numer portfela.");
  return selected.id;
}

function toggleBondFavorite(row) {
  const ticker = String(row.Instrument || "").toUpperCase();
  const favorite = portfolioStore.getState().favorites.some((item) => item.ticker === ticker && item.asset_type === "bond");
  if (favorite) portfolioStore.removeFavorite(ticker, "bond");
  else portfolioStore.addFavorite({ ticker, asset_type: "bond", side: "LONG" });
  if (BUNDLE) computeComparison();
  showPortfolioToast(favorite ? `Usunięto ${ticker} z Ulubionych.` : `Dodano ${ticker} do Ulubionych.`);
}

function addBondToPortfolio(row) {
  const ticker = String(row.Instrument || "").toUpperCase();
  const portfolioId = choosePortfolioForBond();
  if (!portfolioId) return;
  portfolioStore.addPosition(portfolioId, { ticker, asset_type: "bond", weight_pct: 10, side: "LONG" });
  showPortfolioToast(`Dodano ${ticker} do portfela.`);
}

function calcRealReturn(nominalNet, inflation) { return (1 + nominalNet) / (1 + inflation) - 1; }

function simulateRetailBond(spec, qty, { cpi, nbp, holdingYears, account }) {
  const principal = qty * 100;
  const actualYears = Math.min(holdingYears, spec.maturity_years);
  const isEarly = actualYears < spec.maturity_years - 1e-9;
  const rawFee = isEarly ? spec.early_redemption_fee_pln * qty : 0;
  const firstRate = spec.first_period_rate_pct / 100;
  const margin = (spec.margin_pct || 0) / 100;
  const ongoingTax = account === "belka" ? BELKA_RATE : 0;

  let totalGross = 0, totalTax = 0, totalNet = 0, appliedFee = 0;
  const schedule = [];

  if (spec.payout_mode === "maturity") {
    if (!isEarly) {
      totalGross = principal * firstRate * spec.maturity_years;
      totalTax = totalGross * ongoingTax;
      totalNet = totalGross - totalTax;
    }
    schedule.push({ Instrument: spec.code, Okres: isEarly ? "Wykup wcześniejszy" : "Okres 3M", Oprocentowanie_Pct: firstRate * 100, Odsetki_Brutto_PLN: totalGross, Podatek_PLN: totalTax, Odsetki_Netto_PLN: totalNet, Kapital_Po_Okresie_PLN: principal + totalNet });
  } else if (spec.payout_mode === "annual_cap") {
    const fullY = Math.floor(actualYears + 1e-9), remY = Math.max(0, actualYears - fullY);
    let capital = principal;
    for (let yr = 1; yr <= fullY; yr++) {
      const rate = yr === 1 || spec.rate_type === "fixed" ? firstRate : Math.max(0, cpi) + margin;
      const g = capital * rate; capital += g;
      schedule.push({ Instrument: spec.code, Okres: `Rok ${yr} (kap.)`, Oprocentowanie_Pct: rate * 100, Odsetki_Brutto_PLN: g, Podatek_PLN: 0, Odsetki_Netto_PLN: g, Kapital_Po_Okresie_PLN: capital });
    }
    if (remY > 1e-9) {
      const yr = fullY + 1;
      const rate = yr === 1 || spec.rate_type === "fixed" ? firstRate : Math.max(0, cpi) + margin;
      const g = capital * rate * remY; capital += g;
      schedule.push({ Instrument: spec.code, Okres: `Rok ${yr} (część)`, Oprocentowanie_Pct: rate * 100, Odsetki_Brutto_PLN: g, Podatek_PLN: 0, Odsetki_Netto_PLN: g, Kapital_Po_Okresie_PLN: capital });
    }
    totalGross = capital - principal;
    appliedFee = isEarly ? Math.min(totalGross, rawFee) : 0;
    const taxable = Math.max(0, totalGross - appliedFee);
    totalTax = taxable * ongoingTax; totalNet = taxable - totalTax;
  } else if (spec.payout_mode === "annual_payout") {
    const fullY = Math.floor(actualYears + 1e-9), remY = Math.max(0, actualYears - fullY);
    for (let yr = 1; yr <= fullY; yr++) {
      const rate = yr === 1 || spec.rate_type === "fixed" ? firstRate : Math.max(0, cpi) + margin;
      const g = principal * rate;
      let taxYr = g * ongoingTax, netYr = g - taxYr;
      if (isEarly && remY <= 1e-9 && yr === fullY) {
        appliedFee = Math.min(g + totalGross, rawFee);
        const taxable = Math.max(0, g - appliedFee);
        taxYr = taxable * ongoingTax; netYr = taxable - taxYr;
      }
      totalGross += g; totalTax += taxYr; totalNet += netYr;
      schedule.push({ Instrument: spec.code, Okres: `Rok ${yr}`, Oprocentowanie_Pct: rate * 100, Odsetki_Brutto_PLN: g, Podatek_PLN: taxYr, Odsetki_Netto_PLN: netYr, Kapital_Po_Okresie_PLN: principal + totalNet });
    }
    if (remY > 1e-9) {
      const yr = fullY + 1;
      const rate = yr === 1 || spec.rate_type === "fixed" ? firstRate : Math.max(0, cpi) + margin;
      const g = principal * rate * remY; totalGross += g;
      appliedFee = Math.min(fullY === 0 ? g : totalGross, rawFee);
      const feeCurr = Math.min(g, appliedFee), feeExc = Math.max(0, appliedFee - feeCurr);
      const taxable = Math.max(0, g - feeCurr);
      const taxP = taxable * ongoingTax, netP = taxable - taxP - feeExc;
      totalTax += taxP; totalNet += netP;
      schedule.push({ Instrument: spec.code, Okres: `Rok ${yr} (wykup)`, Oprocentowanie_Pct: rate * 100, Odsetki_Brutto_PLN: g, Podatek_PLN: taxP, Odsetki_Netto_PLN: netP, Kapital_Po_Okresie_PLN: principal + totalNet });
    }
  } else if (spec.payout_mode === "monthly") {
    const totalM = actualYears * 12, fullM = Math.floor(totalM + 1e-9), remM = Math.max(0, totalM - fullM);
    for (let m = 1; m <= fullM; m++) {
      const rate = m === 1 || spec.rate_type === "fixed" ? firstRate : Math.max(0, nbp) + margin;
      const g = (principal * rate) / 12;
      let taxM = g * ongoingTax, netM = g - taxM;
      if (isEarly && remM <= 1e-9 && m === fullM) {
        appliedFee = Math.min(m === 1 ? g : totalGross + g, rawFee);
        const feeCurr = Math.min(g, appliedFee), feeExc = Math.max(0, appliedFee - feeCurr);
        const taxable = Math.max(0, g - feeCurr);
        taxM = taxable * ongoingTax; netM = taxable - taxM - feeExc;
      }
      totalGross += g; totalTax += taxM; totalNet += netM;
      schedule.push({ Instrument: spec.code, Okres: `Miesiąc ${m}`, Oprocentowanie_Pct: rate * 100, Odsetki_Brutto_PLN: g, Podatek_PLN: taxM, Odsetki_Netto_PLN: netM, Kapital_Po_Okresie_PLN: principal + totalNet });
    }
    if (remM > 1e-9) {
      const m = fullM + 1;
      const rate = m === 1 || spec.rate_type === "fixed" ? firstRate : Math.max(0, nbp) + margin;
      const g = principal * rate * (remM / 12); totalGross += g;
      appliedFee = Math.min(fullM === 0 ? g : totalGross, rawFee);
      const feeCurr = Math.min(g, appliedFee), feeExc = Math.max(0, appliedFee - feeCurr);
      const taxable = Math.max(0, g - feeCurr);
      const taxP = taxable * ongoingTax, netP = taxable - taxP - feeExc;
      totalTax += taxP; totalNet += netP;
      schedule.push({ Instrument: spec.code, Okres: `Miesiąc ${m} (wykup)`, Oprocentowanie_Pct: rate * 100, Odsetki_Brutto_PLN: g, Podatek_PLN: taxP, Odsetki_Netto_PLN: netP, Kapital_Po_Okresie_PLN: principal + totalNet });
    }
  }

  // Reinwestycja krotszych obligacji (np. OTS 3M, ROR 1L) po stopie NBP do konca wybranego horyzontu
  let finalVal = principal + totalNet;
  const maturityValue = finalVal;
  const reinvestYears = Math.max(0, holdingYears - actualYears);
  if (reinvestYears > 1e-9) {
    const reinvRateNet = Math.max(0, nbp) * (1 - ongoingTax);
    finalVal = finalVal * Math.pow(1 + reinvRateNet, reinvestYears);
    totalNet = finalVal - principal;
  }

  if (account === "ikze") {
    const exitTax = finalVal * IKZE_EXIT_TAX;
    totalTax += exitTax;
    finalVal -= exitTax;
    totalNet = finalVal - principal;
  }

  const effectiveYears = Math.max(actualYears, holdingYears);
  const cumInfl = Math.pow(1 + cpi, effectiveYears) - 1;
  const nomTotal = finalVal / principal - 1;
  const nomAnn = Math.pow(Math.max(0.01, finalVal / principal), 1 / effectiveYears) - 1;
  const realTotal = calcRealReturn(nomTotal, cumInfl);
  const realAnn = Math.pow(Math.max(0.01, 1 + realTotal), 1 / effectiveYears) - 1;
  return { principal, actualYears, reinvestYears, maturityValue, isEarly, appliedFee, totalGross, totalTax, totalNet, finalVal, nomAnn, realAnn, schedule };
}

function priceFixedBond(nominal, couponDec, ytm, periods, freq = 1, redemption = nominal, fracElapsed = 0) {
  const r = ytm / freq, cpn = (nominal * couponDec) / freq;
  let pv = 0;
  for (let k = 1; k <= periods; k++) {
    const t = k - fracElapsed;
    pv += (cpn + (k === periods ? redemption : 0)) / Math.pow(1 + r, t);
  }
  return pv;
}

function solveYtm(dirtyPrice, nominal, couponDec, periods, freq = 1, redemption = nominal, fracElapsed = 0) {
  let low = -0.95 * freq + 1e-4, high = 5.0;
  let fLow = priceFixedBond(nominal, couponDec, low, periods, freq, redemption, fracElapsed) - dirtyPrice;
  for (let i = 0; i < 90; i++) {
    const mid = 0.5 * (low + high);
    const fMid = priceFixedBond(nominal, couponDec, mid, periods, freq, redemption, fracElapsed) - dirtyPrice;
    if (Math.abs(fMid) < 1e-8 || high - low < 1e-8) return mid;
    if (fLow * fMid <= 0) high = mid; else { low = mid; fLow = fMid; }
  }
  return 0.5 * (low + high);
}

function calcFixedRisk(cleanPln, nominal, couponDec, periods, freq, daysAccrued, daysInPeriod) {
  const ai = ((nominal * couponDec) / freq) * (daysAccrued / daysInPeriod);
  const dirty = cleanPln + ai;
  const frac = daysAccrued / daysInPeriod;
  const ytm = solveYtm(dirty, nominal, couponDec, periods, freq, nominal, frac);
  const r = ytm / freq, cpn = (nominal * couponDec) / freq;
  let wSum = 0, cSum = 0;
  for (let k = 1; k <= periods; k++) {
    const tPer = k - frac, tYr = tPer / freq;
    const pv = (cpn + (k === periods ? nominal : 0)) / Math.pow(1 + r, tPer);
    wSum += tYr * pv; cSum += tPer * (tPer + 1) * pv;
  }
  const macDur = wSum / dirty, modDur = macDur / (1 + r);
  const convexity = cSum / (dirty * freq * freq * Math.pow(1 + r, 2));
  const dv01 = dirty * modDur * 0.0001;
  return { cleanPln, ai, dirty, ytm, macDur, modDur, convexity, dv01, frac };
}

function evaluateLiquidity(lastTradeDate, turnover) {
  if (!lastTradeDate || turnover <= 0) return { grade: "Brak obr.", level: 0, stale: true, cls: "liq-dead" };
  const ref = new Date();
  const dt = new Date(`${lastTradeDate}T00:00:00Z`);
  const days = Math.max(0, Math.round((ref - dt) / 86400000));
  if (days > 14 || turnover < 50000) return { grade: "Niska", level: 1, stale: days > 14, cls: "liq-low" };
  if (days <= 7 && turnover >= 500000) return { grade: "Wysoka", level: 3, stale: false, cls: "liq-high" };
  return { grade: "Średnia", level: 2, stale: false, cls: "liq-mid" };
}

function setupPopovers() {
  const pop = document.getElementById("info-popover");
  const titleEl = document.getElementById("popover-title");
  const bodyEl = document.getElementById("popover-body");
  const closeBtn = document.getElementById("popover-close");
  const hide = () => pop.classList.add("hidden");

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".q-btn");
    if (btn) {
      e.stopPropagation();
      titleEl.textContent = btn.dataset.title || "Wyjaśnienie";
      bodyEl.textContent = btn.dataset.desc || "";
      pop.classList.remove("hidden");
      const rect = btn.getBoundingClientRect();
      const popW = 310;
      const left = Math.min(window.innerWidth - popW - 14, Math.max(14, rect.left - popW / 2 + 10));
      const top = rect.bottom + 150 > window.innerHeight ? rect.top - 140 : rect.bottom + 10;
      pop.style.left = `${left}px`;
      pop.style.top = `${Math.max(58, top)}px`;
      return;
    }
    if (!e.target.closest("#info-popover")) hide();
  });
  closeBtn.addEventListener("click", hide);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
}

// ==========================================
// TAB 1: PELNA KRZYWA 3M - 10Y (WSZYSTKIE CZASY WIDOCZNE) + HISTORIA
// ==========================================
function renderCurveAndMacro() {
  const snap = BUNDLE.snapshot;
  const nbpRef = snap.nbp_rates?.rates_pct?.reference;
  const plCurveObj = snap.pl_yield_curve?.yields_pct || {};
  const pl10y = plCurveObj["10Y"] ?? snap.ecb_pl_10y?.yield_10y_pct;
  const eurCurve = snap.ecb_eur_curve?.yields_pct || {};
  const usCurve = snap.us_treasury_curve?.yields_pct || {};
  const spreadPlEur = pl10y != null && eurCurve["10Y"] != null ? pl10y - eurCurve["10Y"] : null;

  const kpis = [
    { label: "Stopa referencyjna", val: fmtPct(nbpRef), asOf: asOfLabel(snap.nbp_rates?.as_of_date), desc: "Główna stopa procentowa RPP — kotwica krótkiego końca w Polsce oraz podstawa dla ROR i DOR." },
    { label: "Polska 10Y", val: fmtPct(pl10y), asOf: asOfLabel(snap.pl_yield_curve?.as_of_date, snap.ecb_pl_10y?.as_of_date), desc: "Rentowność 10-letnich obligacji skarbowych Polski — barometr oczekiwań inflacji i ryzyka kraju." },
    { label: "Strefa euro 10Y", val: fmtPct(eurCurve["10Y"]), asOf: asOfLabel(snap.ecb_eur_curve?.as_of_date), desc: "Rentowność najbezpieczniejszych 10-letnich obligacji strefy euro (rating AAA)." },
    { label: "USA 10Y", val: fmtPct(usCurve["10Y"]), asOf: asOfLabel(snap.us_treasury_curve?.as_of_date), desc: "Amerykańskie 10-latki — główny światowy benchmark wyceny długu i kapitału." },
    { label: "Premia Polska — euro", val: fmtPp(spreadPlEur), asOf: asOfLabel(snap.pl_yield_curve?.as_of_date, snap.ecb_eur_curve?.as_of_date), desc: "Różnica rentowności 10Y Polski względem strefy euro AAA w punktach procentowych." },
  ];

  document.getElementById("kpi-strip").innerHTML = kpis
    .map(
      (k) => `
      <div class="term-kpi">
        <div class="kpi-top">
          <span class="kpi-lbl">${k.label}</span>
          <button class="q-btn" type="button" data-title="${k.label}" data-desc="${k.desc}">?</button>
        </div>
        <div class="kpi-num">${k.val}</div>
        <div class="kpi-as-of">${k.asOf}</div>
      </div>`
    )
    .join("");

  renderCurveOrHistoryChart();
}

function renderCurveOrHistoryChart() {
  const snap = BUNDLE.snapshot;
  const hist = BUNDLE.history || {};
  const nbpRef = snap.nbp_rates?.rates_pct?.reference;
  const plCurveObj = snap.pl_yield_curve?.yields_pct || {};
  const estSet = new Set(snap.pl_yield_curve?.estimated_tenors || []);
  const pl10y = plCurveObj["10Y"] ?? snap.ecb_pl_10y?.yield_10y_pct;
  const eurCurve = snap.ecb_eur_curve?.yields_pct || {};
  const usCurve = snap.us_treasury_curve?.yields_pct || {};

  const chartEl = document.getElementById("yield-curve-chart");
  if (!window.echarts || !chartEl) return;
  if (!curveChart) {
    curveChart = echarts.init(chartEl);
    window.addEventListener("resize", () => curveChart && curveChart.resize());
  }

  const plVal = (k) => (k === "3M" ? (plCurveObj["3M"] ?? nbpRef ?? null) : k === "10Y" ? (pl10y ?? null) : (plCurveObj[k] ?? null));

  // Tryb Detaliczna MF
  if (ACTIVE_CURVE_MODE === "retail" && ACTIVE_TENOR_HISTORY === "CURVE") {
    document.getElementById("curve-main-title").textContent = "OFERTA DETALICZNA SKARBU PAŃSTWA (3M — 12Y)";
    const mf = BUNDLE.mf_retail_offer.bonds;
    curveChart.setOption(
      {
        backgroundColor: "transparent",
        tooltip: { trigger: "axis", backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.24)", textStyle: { color: "#fff", fontFamily: "JetBrains Mono", fontSize: 12 }, valueFormatter: (v) => `${fmtNum(v, 2)}%` },
        grid: { left: 54, right: 24, top: 44, bottom: 36 },
        xAxis: { type: "category", data: mf.map((b) => `${b.code} (${b.maturity_years < 1 ? "3M" : b.maturity_years + "L"})`), axisLine: { lineStyle: { color: "rgba(255,255,255,0.16)" } }, axisLabel: { color: "#c4c7d4", fontFamily: "JetBrains Mono", fontSize: 11 } },
        yAxis: { type: "value", min: 0, axisLabel: { color: "#9ea2b0", fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 0)}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
        series: [{ name: "Oprocentowanie 1. okresu", type: "bar", barWidth: "42%", label: { show: true, position: "top", color: "#fff", fontFamily: "JetBrains Mono", fontSize: 10.5, formatter: (p) => `${fmtNum(p.value, 2)}%` }, data: mf.map((b) => b.first_period_rate_pct), itemStyle: { color: "#ffffff" } }],
      },
      true
    );
    document.getElementById("tenor-matrix-body").innerHTML = mf
      .map((b) => `<tr><td class="mono">${b.code}</td><td class="num text-white">${fmtPct(b.first_period_rate_pct)}</td><td class="num text-muted">${b.margin_pct > 0 ? `+${fmtNum(b.margin_pct, 2)}%` : "stałe"}</td><td class="num text-muted">${b.maturity_years < 1 ? "3M" : `${b.maturity_years}L`}</td></tr>`)
      .join("");
    document.getElementById("curve-diagnosis").innerHTML = `<span class="diag-lbl">OFERTA DETALICZNA MF</span><p>Wszystkie 8 serii Skarbu Państwa (od 3-miesięcznych OTS po 12-letnie ROD). Kliknij dowolny tenor u góry, aby sprawdzić historię rynkową.</p>`;
    return;
  }

  // Matryca tenorow 3M - 10Y (klikalna)
  document.getElementById("tenor-matrix-body").innerHTML = TENORS.map((tk) => {
    const activeCls = ACTIVE_TENOR_HISTORY === tk ? "is-row-active" : "";
    const estBadge = estSet.has(tk) ? ` <span class="est-tag">szac.</span>` : "";
    return `
      <tr class="matrix-click-row ${activeCls}" data-tenor="${tk}">
        <td class="mono">${tk}</td>
        <td class="num text-white">${fmtPct(plVal(tk))}${estBadge}</td>
        <td class="num" style="color:#93c5fd;">${fmtPct(usCurve[tk])}</td>
        <td class="num" style="color:#38bdf8;">${fmtPct(eurCurve[tk])}</td>
      </tr>`;
  }).join("");

  // Tryb historii konkretnego tenoru
  if (ACTIVE_TENOR_HISTORY !== "CURVE") {
    const tk = ACTIVE_TENOR_HISTORY;
    document.getElementById("curve-main-title").textContent = `WYKRES HISTORYCZNY: TENOR ${tk}`;

    const usH = (hist.us && hist.us[tk]) || [];
    const eurH = (hist.eur && hist.eur[tk]) || [];
    const plH = (hist.pl && hist.pl[tk] && hist.pl[tk].length)
      ? hist.pl[tk]
      : (tk === "3M" ? (hist.pl_3m || []) : tk === "10Y" ? (hist.pl_10y || []) : []);

    const dateSet = new Set([
      ...usH.map((x) => x.date),
      ...eurH.map((x) => x.date),
      ...plH.map((x) => (x.date.length === 7 ? `${x.date}-01` : x.date)),
    ]);
    const dates = Array.from(dateSet).sort();

    const toSeries = (arr, isMonthly) => {
      const map = new Map(arr.map((x) => [isMonthly && x.date.length === 7 ? `${x.date}-01` : x.date, x.val]));
      return dates.map((d) => (map.has(d) ? map.get(d) : null));
    };

    const series = [];
    if (plH.length) {
      series.push({
        name: `Polska ${tk}`, type: "line",
        step: (tk === "3M" && (!hist.pl || !hist.pl["3M"])) ? "end" : false,
        connectNulls: true, data: toSeries(plH, tk === "10Y"),
        lineStyle: { color: "#ffffff", width: 2.5 }, itemStyle: { color: "#ffffff" }, symbolSize: 5,
      });
    }
    if (usH.length) {
      series.push({
        name: `USA ${tk}`, type: "line", connectNulls: true, data: toSeries(usH, false),
        lineStyle: { color: "#60a5fa", width: 1.9 }, itemStyle: { color: "#60a5fa" }, symbol: "none",
      });
    }
    if (eurH.length) {
      series.push({
        name: `Euro AAA ${tk}`, type: "line", connectNulls: true, data: toSeries(eurH, false),
        lineStyle: { color: "#38bdf8", width: 1.7, type: "dashed" }, itemStyle: { color: "#38bdf8" }, symbol: "none",
      });
    }

    curveChart.setOption(
      {
        backgroundColor: "transparent",
        tooltip: {
          trigger: "axis", backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.24)",
          textStyle: { color: "#ffffff", fontFamily: "JetBrains Mono", fontSize: 12 },
          valueFormatter: (v) => (v == null ? "—" : `${fmtNum(v, 2)}%`),
        },
        legend: { top: 8, right: 16, textStyle: { color: "#c4c7d4", fontFamily: "JetBrains Mono", fontSize: 11 } },
        grid: { left: 54, right: 24, top: 50, bottom: 36 },
        xAxis: { type: "category", data: dates, axisLine: { lineStyle: { color: "rgba(255,255,255,0.16)" } }, axisLabel: { color: "#9ea2b0", fontFamily: "JetBrains Mono", fontSize: 10.5 } },
        yAxis: { type: "value", scale: true, axisLabel: { color: "#9ea2b0", fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 1)}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
        series,
      },
      true
    );

    const plHistNote = plH.length
      ? `Polska seria historyczna zawiera ${plH.length} oficjalnych obserwacji.`
      : `Oficjalne darmowe API (NBP/ECB) udostępnia historię Polski dla 3M (archiwum RPP) i 10Y (ECB) — dla ${tk} pokazano historię USA i Euro AAA.`;
    document.getElementById("curve-diagnosis").innerHTML = `<span class="diag-lbl">HISTORIA TENORU ${tk}</span><p>${plHistNote}</p>`;
    return;
  }

  // PELNA KRZYWA 3M - 10Y (wszystkie 7 etykiet czasu zawsze widoczne, nic sie nie urywa)
  document.getElementById("curve-main-title").textContent = "KRZYWA DOCHODOWOŚCI (3M — 10Y)";

  const plData = TENORS.map((tk) => ({
    value: plVal(tk),
    symbol: estSet.has(tk) ? "emptyCircle" : "circle",
    symbolSize: estSet.has(tk) ? 8 : 9,
    itemStyle: { color: "#ffffff", borderColor: "#ffffff", borderWidth: 2 },
  }));
  const usData = TENORS.map((tk) => usCurve[tk] ?? null);
  const eurData = TENORS.map((tk) => eurCurve[tk] ?? null);

  curveChart.setOption(
    {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "cross", lineStyle: { color: "rgba(255,255,255,0.22)" } },
        backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.26)", borderWidth: 1,
        textStyle: { color: "#ffffff", fontFamily: "JetBrains Mono", fontSize: 12 },
        formatter: (params) => {
          if (!params || !params.length) return "";
          const tk = params[0].axisValue;
          const lines = [`<strong>Tenor ${tk}</strong>`];
          params.forEach((p) => {
            const val = typeof p.value === "object" && p.value !== null ? p.value.value : p.value;
            const suffix = p.seriesName === "Polska" && estSet.has(tk) ? " (szac.)" : "";
            lines.push(`${p.marker} ${p.seriesName}: ${val == null ? "—" : fmtNum(val, 2) + "%"}${suffix}`);
          });
          return lines.join("<br/>");
        },
      },
      legend: { top: 8, right: 16, textStyle: { color: "#c4c7d4", fontFamily: "JetBrains Mono", fontSize: 11 } },
      grid: { left: 54, right: 28, top: 52, bottom: 36 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: TENORS,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.18)" } },
        splitLine: { show: true, lineStyle: { color: "rgba(255,255,255,0.06)" } },
        axisLabel: { color: "#d4d7e0", fontFamily: "JetBrains Mono", fontSize: 11.5 },
      },
      yAxis: {
        type: "value", scale: true,
        axisLabel: { color: "#9ea2b0", fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 1)}%` },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } },
      },
      series: [
        {
          name: "Polska", type: "line", smooth: 0.18, connectNulls: true, data: plData,
          lineStyle: { color: "#ffffff", width: 2.6 },
          itemStyle: { color: "#ffffff" },
        },
        {
          name: "USA", type: "line", smooth: 0.18, connectNulls: true, data: usData,
          lineStyle: { color: "#60a5fa", width: 1.9 },
          itemStyle: { color: "#60a5fa" }, symbolSize: 6,
        },
        {
          name: "Euro AAA", type: "line", smooth: 0.18, connectNulls: true, data: eurData,
          lineStyle: { color: "#38bdf8", width: 1.7, type: "dashed" },
          itemStyle: { color: "#38bdf8" }, symbolSize: 5,
        },
      ],
    },
    true
  );

  const pl2y = plVal("2Y");
  const us2s10s = usCurve["10Y"] != null && usCurve["2Y"] != null ? usCurve["10Y"] - usCurve["2Y"] : null;
  const pl2s10s = pl10y != null && pl2y != null ? pl10y - pl2y : null;

  document.getElementById("curve-diagnosis").innerHTML = `
    <span class="diag-lbl">DIAGNOZA KSZTAŁTU KRZYWEJ</span>
    <p>Nachylenie 2s10s (10Y — 2Y) w Polsce wynosi <strong>${fmtPp(pl2s10s)}</strong> (USA 2s10s: <strong>${fmtPp(us2s10s)}</strong>). Puste kółka oznaczają węzły doszacowane liniowo. Kliknij dowolny tenor, aby zobaczyć jego historię.</p>
  `;
}

// ==========================================
// TAB 2: POROWNYWARKA (SPOJNY HORYZONT + LAB LINK)
// ==========================================
function computeComparison() {
  const amount = Math.max(100, Number(document.getElementById("inp-amount").value) || 10000);
  const years = Math.max(0.25, Number(document.getElementById("inp-years").value) || 3);
  const cpiPct = Number(document.getElementById("inp-cpi").value) || 0;
  const nbpPct = Number(document.getElementById("inp-nbp").value) || 0;
  const wiborPct = Number(document.getElementById("inp-wibor").value) || 0;
  const fltLiq = document.getElementById("flt-liq").value;
  const fltCpn = document.getElementById("flt-cpn").value;
  const maxDurRaw = document.getElementById("flt-max-dur").value;
  const maxDur = maxDurRaw !== "" ? Number(maxDurRaw) : null;
  const hideDistressed = document.getElementById("chk-hide-distressed").checked;
  const hideUnknownCpn = document.getElementById("chk-hide-unknown-cpn").checked;
  const query = (document.getElementById("inp-search").value || "").trim().toLowerCase();

  const pl10yBench = BUNDLE.snapshot?.pl_yield_curve?.yields_pct?.["10Y"] ?? BUNDLE.snapshot?.ecb_pl_10y?.yield_10y_pct ?? 5.8;
  const cpiDec = cpiPct / 100;
  const nbpDec = nbpPct / 100;
  const qty = Math.floor(amount / 100);

  const counts = { all: 0, mf: 0, wholesale: 0, bank: 0, corporate: 0, municipal: 0 };
  const allRows = [];
  const schedule = [];

  for (const b of BUNDLE.mf_retail_offer.bonds) {
    const res = simulateRetailBond(b, qty, { cpi: cpiDec, nbp: nbpDec, holdingYears: years, account: ACTIVE_ACCOUNT });
    const cpnKind = b.rate_type === "cpi" ? "cpi" : b.rate_type === "nbp" ? "floating" : "fixed";
    counts.all++; counts.mf++;
    const reinvTxt = res.reinvestYears > 1e-9
      ? `Wykup po ${fmtNum(res.actualYears, 2)} l. (${fmtPln(res.maturityValue)}), następnie reinwestycja przez ${fmtNum(res.reinvestYears, 2)} l. po stopie NBP (${fmtPct(nbpPct)}).`
      : (res.isEarly
        ? `Wykup wcześniejszy po ${fmtNum(res.actualYears, 2)} l. (opłata ${fmtPln(res.appliedFee)}, bez naruszenia kapitału).`
        : `Trzymane do wykupu (${b.maturity_years < 1 ? "3 mies." : b.maturity_years + " lat"}).`);

    allRows.push({
      Instrument: b.code,
      Emitent: b.name,
      SegmentKey: "mf",
      Segment: "Skarbowa MF",
      Klasa_MREL: "Skarb Państwa",
      CouponKind: cpnKind,
      CouponKnown: true,
      Cena_Pct: 100.0,
      Wykup: b.maturity_years < 1 ? "3M" : `${b.maturity_years}L`,
      Kupon_Biezacy_Pct: Number(b.first_period_rate_pct),
      Stopa_Roczna_Netto_Pct: Number((res.nomAnn * 100).toFixed(2)),
      Stopa_Realna_Roczna_Pct: Number((res.realAnn * 100).toFixed(2)),
      Zysk_Netto_PLN: Number(res.totalNet.toFixed(2)),
      Wartosc_Koncowa_PLN: Number(res.finalVal.toFixed(2)),
      Duration_Stopy_Lat: 0,
      Periods_Remaining: Math.max(1, Math.round(b.maturity_years)),
      Freq: 1,
      Margin_Pct: b.margin_pct || 0,
      Implied_PD_Pct: 0.0,
      RiskLevel: "NISKIE",
      RiskCls: "risk-low",
      Plynnosc: "Wykup MF",
      LiqLevel: 3,
      PlynnoscCls: "liq-high",
      SourceLabel: "MF ↗",
      SourceUrl: b.source_url || "https://www.obligacjeskarbowe.pl/",
      DetailNote: `${reinvTxt} Rachunek: ${ACTIVE_ACCOUNT.toUpperCase()}.`,
    });
    schedule.push(...res.schedule);
  }

  const segMap = {
    treasury_wholesale: { key: "wholesale", label: "Hurtowa SP" },
    covered_bond: { key: "bank", label: "List zastawny" },
    bank: { key: "bank", label: "Bankowa" },
    corporate: { key: "corporate", label: "Korporacyjna" },
    municipal: { key: "municipal", label: "Komunalna" },
  };

  for (const b of BUNDLE.catalyst.bonds) {
    const segInfo = segMap[b.segment] || { key: "corporate", label: b.segment };
    const liq = evaluateLiquidity(b.last_trade_date, b.turnover_30d_pln || 0);
    const couponKnown = b.coupon_known !== false && (b.coupon_type === "fixed" ? b.fixed_rate_pct != null : b.margin_pct != null);

    counts.all++;
    counts[segInfo.key] = (counts[segInfo.key] || 0) + 1;

    const cleanPct = Number(b.clean_price_pct || 100);
    const nom = Number(b.nominal || 1000);
    const maturityLabel = b.maturity_date || (b.years_to_maturity ? `${fmtNum(b.years_to_maturity, 1)}L` : "—");

    if (!couponKnown) {
      allRows.push({
        Instrument: b.ticker.replace(/_DEMO$/i, ""),
        Emitent: b.issuer,
        SegmentKey: segInfo.key,
        Segment: segInfo.label,
        Klasa_MREL: b.bank_tier && b.bank_tier !== "N/A" ? b.bank_tier : "—",
        CouponKind: b.coupon_type || "floating",
        CouponKnown: false,
        Cena_Pct: cleanPct,
        Wykup: maturityLabel,
        Kupon_Biezacy_Pct: null,
        Stopa_Roczna_Netto_Pct: null,
        Stopa_Realna_Roczna_Pct: null,
        Zysk_Netto_PLN: null,
        Wartosc_Koncowa_PLN: null,
        Duration_Stopy_Lat: null,
        Periods_Remaining: b.periods_remaining || 4,
        Freq: b.freq || 2,
        Margin_Pct: 0,
        Implied_PD_Pct: null,
        RiskLevel: "B/D KUPONU",
        RiskCls: "risk-muted",
        Plynnosc: liq.grade,
        LiqLevel: liq.level,
        PlynnoscCls: liq.cls,
        SourceLabel: "Catalyst ↗",
        SourceUrl: b.source_url || "https://gpwcatalyst.pl/notowania-obligacji",
        DetailNote: "Tabela zbiorcza GPW nie publikuje bieżącego kuponu tej serii — kliknij link Catalyst, aby sprawdzić kartę emisji.",
      });
      continue;
    }

    const currentCpnPct = b.coupon_type === "fixed" ? Number(b.fixed_rate_pct) : wiborPct + Number(b.margin_pct || 0);
    const cpnDec = currentCpnPct / 100;
    const cleanPln = nom * (cleanPct / 100);
    const bondYears = Math.max(0.25, Number(b.years_to_maturity || (b.periods_remaining || 2) / (b.freq || 2)));
    let risk;
    if (b.coupon_type === "fixed" && currentCpnPct === 0.0) {
      const ytmZ = Math.pow(100.0 / cleanPct, 1.0 / bondYears) - 1.0;
      risk = { cleanPln, ai: 0, dirty: cleanPln, ytm: ytmZ, macDur: bondYears, modDur: bondYears / (1 + ytmZ), convexity: bondYears * (bondYears + 1) / Math.pow(1 + ytmZ, 2), frac: 0 };
    } else {
      risk = calcFixedRisk(cleanPln, nom, cpnDec, Math.max(1, b.periods_remaining || 2), b.freq || 2, b.days_accrued || 0, b.days_in_period || 182);
    }

    const ytmPct = risk.ytm * 100;
    let ytcPct = null;
    if (b.call_price_pct && b.periods_to_call) {
      ytcPct = solveYtm(risk.dirty, nom, cpnDec, b.periods_to_call, b.freq || 2, nom * (b.call_price_pct / 100), risk.frac) * 100;
    }
    const ytwPct = ytcPct !== null ? Math.min(ytmPct, ytcPct) : ytmPct;
    const irDur = b.coupon_type === "fixed"
      ? risk.modDur
      : Math.max(0, ((b.days_in_period || 182) - (b.days_accrued || 0)) / 365) / (1 + risk.ytm / (b.freq || 2));

    const ytwDec = ytwPct / 100;
    const units = Math.floor(amount / risk.dirty);
    const invested = units * risk.dirty;
    const cashLeft = amount - invested;
    const ongoingTax = ACTIVE_ACCOUNT === "belka" ? BELKA_RATE : 0;
    const netBondRate = ytwDec > 0 ? ytwDec * (1 - ongoingTax) : ytwDec;
    const reinvestRate = nbpDec * (1 - ongoingTax);

    let estFinal = 0, reinvestNote = "";
    if (years <= bondYears) {
      estFinal = invested * Math.pow(1 + netBondRate, years) + cashLeft;
      reinvestNote = `Zakup ${units} szt. po cenie brudnej ${fmtPln(risk.dirty)} (reszta ${fmtPln(cashLeft)}).`;
    } else {
      const atMaturity = invested * Math.pow(1 + netBondRate, bondYears);
      const remYears = years - bondYears;
      estFinal = atMaturity * Math.pow(1 + reinvestRate, remYears) + cashLeft;
      reinvestNote = `Wykup po ${fmtNum(bondYears, 1)} l. (${fmtPln(atMaturity)}), dalej reinwestycja przez ${fmtNum(remYears, 1)} l. po stopie NBP (${fmtPct(nbpPct)}).`;
    }

    if (ACTIVE_ACCOUNT === "ikze") estFinal = estFinal * (1 - IKZE_EXIT_TAX);

    const estProfit = estFinal - amount;
    const effNetAnn = Math.pow(Math.max(0.01, estFinal / amount), 1 / years) - 1;
    const realAnn = calcRealReturn(effNetAnn, cpiDec);

    const spreadOverPl = Math.max(0, ytwPct - pl10yBench);
    const impliedPd = segInfo.key === "wholesale" ? 0.0 : Number((spreadOverPl / (1 - RECOVERY_RATE)).toFixed(2));
    const isDistressed = ytwPct > 12.0 || cleanPct < 88.0 || impliedPd > 8.0;
    const riskLevel = segInfo.key === "wholesale" || b.bank_tier === "Covered"
      ? "NISKIE"
      : isDistressed ? "WYSOKIE (!)" : spreadOverPl > 2.5 ? "PODWYŻSZONE" : "UMIARKOWANE";
    const riskCls = riskLevel === "NISKIE" ? "risk-low" : isDistressed ? "risk-high" : "risk-med";

    allRows.push({
      Instrument: b.ticker.replace(/_DEMO$/i, ""),
      Emitent: b.issuer,
      SegmentKey: segInfo.key,
      Segment: segInfo.label,
      Klasa_MREL: b.bank_tier && b.bank_tier !== "N/A" ? b.bank_tier : "—",
      CouponKind: b.coupon_type || "floating",
      CouponKnown: true,
      Cena_Pct: cleanPct,
      Wykup: maturityLabel,
      Kupon_Biezacy_Pct: Number(currentCpnPct.toFixed(2)),
      Stopa_Roczna_Netto_Pct: Number((effNetAnn * 100).toFixed(2)),
      Stopa_Realna_Roczna_Pct: Number((realAnn * 100).toFixed(2)),
      Zysk_Netto_PLN: Number(estProfit.toFixed(2)),
      Wartosc_Koncowa_PLN: Number(estFinal.toFixed(2)),
      Duration_Stopy_Lat: Number(irDur.toFixed(2)),
      Periods_Remaining: b.periods_remaining || 4,
      Freq: b.freq || 1,
      Margin_Pct: b.margin_pct || 0,
      Implied_PD_Pct: impliedPd,
      RiskLevel: riskLevel,
      RiskCls: riskCls,
      Plynnosc: liq.grade,
      LiqLevel: liq.level,
      PlynnoscCls: liq.cls,
      SourceLabel: "Catalyst ↗",
      SourceUrl: b.source_url || "https://gpwcatalyst.pl/notowania-obligacji",
      DetailNote: `${reinvestNote} YTM: ${fmtPct(ytmPct)}${ytcPct != null ? `, YTC: ${fmtPct(ytcPct)}` : ""}.`,
    });
  }

  Object.entries(counts).forEach(([k, v]) => {
    const el = document.getElementById(`cnt-${k}`);
    if (el) el.textContent = String(v);
  });

  const filtered = allRows
    .filter((r) => ACTIVE_SEGMENT === "all" || r.SegmentKey === ACTIVE_SEGMENT)
    .filter((r) => !hideUnknownCpn || r.CouponKnown)
    .filter((r) => !hideDistressed || r.RiskCls !== "risk-high")
    .filter((r) => fltLiq === "all" || (fltLiq === "mid" ? r.LiqLevel >= 2 : r.LiqLevel >= 3))
    .filter((r) => fltCpn === "all" || r.CouponKind === fltCpn)
    .filter((r) => maxDur === null || r.Duration_Stopy_Lat === null || r.Duration_Stopy_Lat <= maxDur)
    .filter((r) => !query || (`${r.Instrument} ${r.Emitent} ${r.Segment} ${r.Klasa_MREL}`).toLowerCase().includes(query));

  filtered.sort((a, b) => {
    const va = a[SORT_COL], vb = b[SORT_COL];
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "string") return SORT_DIR === "asc" ? va.localeCompare(vb, "pl") : vb.localeCompare(va, "pl");
    return SORT_DIR === "asc" ? va - vb : vb - va;
  });

  LAST_COMPARISON = {
    summary: filtered,
    schedule,
    assumptions: {
      Kwota_PLN: amount, Horyzont_Lat: years, Inflacja_CPI_Pct: cpiPct,
      Stopa_NBP_Pct: nbpPct, WIBOR_6M_Pct: wiborPct, Rachunek: ACTIVE_ACCOUNT.toUpperCase(),
    },
  };

  renderSpotlights(filtered, { cpiPct, years });
  renderComparisonTable(filtered);
  updatePerspective(filtered.filter((r) => r.CouponKnown));
}

function renderSpotlights(rows, { cpiPct, years }) {
  const el = document.getElementById("compare-spotlights");
  const mfRows = rows.filter((r) => r.SegmentKey === "mf" && r.Stopa_Realna_Roczna_Pct != null);
  const bestMf = [...mfRows].sort((a, b) => b.Stopa_Realna_Roczna_Pct - a.Stopa_Realna_Roczna_Pct)[0];

  const priced = rows.filter((r) => r.CouponKnown && r.Stopa_Realna_Roczna_Pct != null);
  const marketPriced = priced.filter((r) => r.SegmentKey !== "mf" && r.RiskCls !== "risk-high");
  const sortedMarket = [...marketPriced].sort((a, b) => a.Stopa_Realna_Roczna_Pct - b.Stopa_Realna_Roczna_Pct);
  const medMarket = sortedMarket.length ? sortedMarket[Math.floor(sortedMarket.length / 2)].Stopa_Realna_Roczna_Pct : null;

  el.innerHTML = `
    <div class="spot-cell">
      <div class="kpi-top">
        <span class="kpi-lbl">NAJWYŻSZA REALNA MF (CPI ${fmtNum(cpiPct, 1)}% • ${fmtNum(years, 1)}L)</span>
        <button class="q-btn" type="button" data-title="Wynik symulacji MF" data-desc="Najwyższa realna stopa zwrotu wśród detalicznych obligacji Skarbu Państwa dla wpisanych założeń (materiał edukacyjny, nie rekomendacja).">?</button>
      </div>
      <div class="spot-row">
        <span class="spot-ticker">${bestMf ? bestMf.Instrument : "—"}</span>
        <span class="spot-val ${bestMf && bestMf.Stopa_Realna_Roczna_Pct >= 0 ? "text-pos" : "text-neg"}">${bestMf ? fmtPct(bestMf.Stopa_Realna_Roczna_Pct) : "—"}</span>
      </div>
    </div>
    <div class="spot-cell">
      <div class="kpi-top">
        <span class="kpi-lbl">MEDIANA RYNKOWA (Z PEŁNĄ WYCENĄ)</span>
        <button class="q-btn" type="button" data-title="Mediana serii z wyceną" data-desc="Mediana realnej stopy zwrotu dla obligacji rynkowych posiadających pełny kupon i cenę (bez serii distressed).">?</button>
      </div>
      <div class="spot-row">
        <span class="spot-ticker">${sortedMarket.length} serii</span>
        <span class="spot-val text-white">${fmtPct(medMarket)}</span>
      </div>
    </div>
    <div class="spot-cell">
      <div class="kpi-top">
        <span class="kpi-lbl">POKRYCIE DANYMI KUPONOWYMI</span>
        <button class="q-btn" type="button" data-title="Pokrycie kuponami" data-desc="Liczba serii z pełną wyceną (MF + hurtowe SP) wobec całego katalogu notowań GPW Catalyst. Włącz filtr 'Tylko serie z pełną wyceną' po lewej, aby ukryć wiersze b/d.">?</button>
      </div>
      <div class="spot-row">
        <span class="spot-ticker">${priced.length} / ${rows.length}</span>
        <span class="spot-val text-muted" style="font-size:12px;">${ACTIVE_ACCOUNT.toUpperCase()}</span>
      </div>
    </div>
  `;
}

function renderComparisonTable(rows) {
  const pricedCount = rows.filter((r) => r.CouponKnown).length;
  document.getElementById("compare-count-badge").textContent = `${pricedCount} Z WYCENĄ • ${rows.length} ŁĄCZNIE`;
  const limit = SHOW_ALL_ROWS ? rows.length : 100;
  const visible = rows.slice(0, limit);
  const validReals = visible.map((r) => r.Stopa_Realna_Roczna_Pct).filter((v) => v !== null);
  const maxAbsReal = Math.max(1, ...validReals.map(Math.abs));

  document.getElementById("compare-tbody").innerHTML = visible
    .map((r, idx) => {
      const hasReal = r.Stopa_Realna_Roczna_Pct !== null;
      const isPos = hasReal && r.Stopa_Realna_Roczna_Pct >= 0;
      const barPct = hasReal ? Math.min(100, Math.round((Math.abs(r.Stopa_Realna_Roczna_Pct) / maxAbsReal) * 100)) : 0;
      const riskDisplay = r.Implied_PD_Pct !== null && r.Implied_PD_Pct > 0
        ? `${r.RiskLevel} • PD ${fmtNum(r.Implied_PD_Pct, 1)}%`
        : r.RiskLevel;
      const durHtml = r.SegmentKey === "mf"
        ? `<span class="text-muted" title="Obligacje detaliczne nieobrotowe">—</span>`
        : (r.Duration_Stopy_Lat != null ? fmtNum(r.Duration_Stopy_Lat, 2) : "—");
      const ticker = String(r.Instrument || "").toUpperCase();
      const starred = portfolioStoreReady && portfolioStore.getState().favorites.some((item) => item.ticker === ticker && item.asset_type === "bond");

      return `
        <tr class="bond-row-click" data-idx="${idx}" data-ticker="${escapeHtml(ticker)}">
          <td><span class="t-ticker">${r.Instrument}</span><span class="t-sub">${r.Emitent}</span></td>
          <td><span class="t-seg">${r.Segment}</span><span class="t-sub mono">${r.Klasa_MREL}</span></td>
          <td class="num">${fmtNum(r.Cena_Pct, 2)}%</td>
          <td class="mono" style="font-size:11.5px;color:var(--text-muted);white-space:nowrap;">${r.Wykup}</td>
          <td class="num">${r.Kupon_Biezacy_Pct != null ? fmtPct(r.Kupon_Biezacy_Pct) : "b/d"}</td>
          <td class="num">${r.Stopa_Roczna_Netto_Pct != null ? fmtPct(r.Stopa_Roczna_Netto_Pct) : "b/d"}</td>
          <td class="num">
            ${
              hasReal
                ? `<div class="real-cell"><span class="${isPos ? "text-pos" : "text-neg"}">${isPos ? "\u25B2 +" : "\u25BC "}${fmtPct(r.Stopa_Realna_Roczna_Pct)}</span><div class="mini-bar-track"><div class="mini-bar-fill ${isPos ? "bar-pos" : "bar-neg"}" style="width:${barPct}%"></div></div></div>`
                : `<span class="text-muted">b/d</span>`
            }
          </td>
          <td class="num text-white">${r.Zysk_Netto_PLN != null ? fmtPln(r.Zysk_Netto_PLN) : "—"}</td>
          <td class="num">${durHtml}</td>
          <td><span class="risk-pill ${r.RiskCls}">${riskDisplay}</span></td>
          <td><span class="liq-pill ${r.PlynnoscCls}">${r.Plynnosc}</span></td>
          <td><a href="${r.SourceUrl}" target="_blank" rel="noopener noreferrer" class="src-link" onclick="event.stopPropagation()">${r.SourceLabel}</a></td>
          <td class="pf-row-actions"><button class="pf-icon-action ${starred ? "is-starred" : ""}" data-bond-favorite type="button" aria-label="Ulubione ${escapeHtml(ticker)}">★</button><button class="pf-icon-action" data-bond-add type="button" aria-label="Dodaj ${escapeHtml(ticker)} do portfela">+</button></td>
        </tr>
      `;
    })
    .join("");

  const moreWrap = document.getElementById("table-more-wrap");
  if (rows.length > limit) {
    moreWrap.classList.remove("hidden");
    document.getElementById("btn-show-all").textContent = `Pokaż wszystkie ${rows.length} obligacji`;
  } else {
    moreWrap.classList.add("hidden");
  }
}

function openBondDetail(row) {
  const drawer = document.getElementById("bond-detail-drawer");
  document.getElementById("detail-ticker").textContent = `${row.Instrument} // ${row.Segment.toUpperCase()}`;
  document.getElementById("detail-content").innerHTML = `
    <div class="detail-box">
      <h4 style="font-size:17px;margin-bottom:4px;color:#fff;">${row.Emitent}</h4>
      <p style="font-size:13px;color:var(--text-muted);margin-bottom:18px;">${row.DetailNote}</p>
      <div class="lab-results" style="margin-bottom:18px;">
        <div class="res-row"><span>Cena rynkowa (% nominału)</span><span class="mono">${fmtNum(row.Cena_Pct, 2)}%</span></div>
        <div class="res-row"><span>Data / termin wykupu</span><span class="mono">${row.Wykup}</span></div>
        <div class="res-row"><span>Kupon bieżący</span><span class="mono">${row.Kupon_Biezacy_Pct != null ? fmtPct(row.Kupon_Biezacy_Pct) : "b/d"}</span></div>
        <div class="res-row"><span>Stopa roczna netto (${ACTIVE_ACCOUNT.toUpperCase()})</span><span class="mono">${row.Stopa_Roczna_Netto_Pct != null ? fmtPct(row.Stopa_Roczna_Netto_Pct) : "b/d"}</span></div>
        <div class="res-row"><span>Realna stopa roczna (Fisher)</span><span class="mono">${row.Stopa_Realna_Roczna_Pct != null ? fmtPct(row.Stopa_Realna_Roczna_Pct) : "b/d"}</span></div>
        <div class="res-row"><span>Kapitał końcowy (w horyzoncie)</span><span class="mono text-white">${row.Wartosc_Koncowa_PLN != null ? fmtPln(row.Wartosc_Koncowa_PLN) : "—"}</span></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        <div class="portfolio-inline-actions">
          <button type="button" class="pf-icon-action" data-detail-bond-favorite aria-label="Ulubione ${escapeHtml(row.Instrument)}">★</button>
          <button type="button" class="btn-term-solid" data-detail-bond-add>+ Portfel</button>
        </div>
        <button type="button" id="btn-send-to-lab" class="btn-term-solid">OTWÓRZ W LABORATORIUM →</button>
        <a href="${row.SourceUrl}" target="_blank" rel="noopener noreferrer" class="btn-term" style="text-decoration:none;text-align:center;">WERYFIKUJ ŻRÓDŁO ↗</a>
      </div>
    </div>
  `;
  const sendBtn = document.getElementById("btn-send-to-lab");
  document.querySelector("[data-detail-bond-favorite]")?.addEventListener("click", () => toggleBondFavorite(row));
  document.querySelector("[data-detail-bond-add]")?.addEventListener("click", () => {
    try { addBondToPortfolio(row); } catch (error) { showPortfolioToast(error.message, true); }
  });
  if (sendBtn) {
    sendBtn.onclick = () => {
      drawer.classList.add("hidden");
      if (row.CouponKind === "floating") {
        document.getElementById("frn-clean").value = row.Cena_Pct || 100;
        document.getElementById("frn-margin").value = row.Margin_Pct || 0;
        switchTab("lab");
        updateLabs();
        document.getElementById("lab-card-frn")?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        document.getElementById("lab-clean").value = row.Cena_Pct || 100;
        if (row.Kupon_Biezacy_Pct != null) document.getElementById("lab-cpn").value = row.Kupon_Biezacy_Pct;
        document.getElementById("lab-per").value = row.Periods_Remaining || 5;
        document.getElementById("lab-freq").value = row.Freq || 1;
        switchTab("lab");
        updateLabs();
        document.getElementById("lab-card-fixed")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };
  }
  drawer.classList.remove("hidden");
}

function getPerspectivePresetConfig(preset) {
  if (preset === "scatter") {
    return {
      plugin: "X/Y Scatter", theme: "Pro Dark", settings: false,
      group_by: ["Instrument"], split_by: ["Segment"],
      columns: ["Duration_Stopy_Lat", "Stopa_Realna_Roczna_Pct", "Kupon_Biezacy_Pct", "Zysk_Netto_PLN"],
      aggregates: { Duration_Stopy_Lat: "avg", Stopa_Realna_Roczna_Pct: "avg", Kupon_Biezacy_Pct: "avg", Zysk_Netto_PLN: "avg" },
    };
  }
  if (preset === "bar") {
    return {
      plugin: "Y Bar", theme: "Pro Dark", settings: false,
      group_by: ["Segment", "Instrument"], split_by: [],
      columns: ["Stopa_Realna_Roczna_Pct"], sort: [["Stopa_Realna_Roczna_Pct", "desc"]],
      aggregates: { Stopa_Realna_Roczna_Pct: "avg" },
    };
  }
  if (preset === "treemap") {
    return {
      plugin: "Treemap", theme: "Pro Dark", settings: false,
      group_by: ["Segment", "Instrument"], split_by: [],
      columns: ["Wartosc_Koncowa_PLN", "Stopa_Realna_Roczna_Pct"],
      aggregates: { Wartosc_Koncowa_PLN: "avg", Stopa_Realna_Roczna_Pct: "avg" },
    };
  }
  return {
    plugin: "Datagrid", theme: "Pro Dark", settings: false,
    group_by: ["Segment"], split_by: [],
    columns: ["Instrument", "Cena_Pct", "Kupon_Biezacy_Pct", "Stopa_Realna_Roczna_Pct", "Duration_Stopy_Lat", "Implied_PD_Pct"],
    sort: [["Stopa_Realna_Roczna_Pct", "desc"]],
  };
}

async function applyPerspectivePreset(preset) {
  ACTIVE_PRESET = preset;
  const viewer = document.getElementById("hetman-perspective");
  if (!viewer || !perspectiveTable) return;
  try { await viewer.restore(getPerspectivePresetConfig(preset)); } catch (_) {}
}

async function updatePerspective(rows) {
  const viewer = document.getElementById("hetman-perspective");
  if (!viewer || !rows.length) return;
  const cleanRows = rows.map(({ PlynnoscCls, RiskCls, SegmentKey, SourceLabel, SourceUrl, DetailNote, CouponKnown, CouponKind, LiqLevel, Periods_Remaining, Freq, Margin_Pct, ...rest }) => rest);
  try {
    if (!perspectiveWorker) {
      const mod = await import("https://cdn.jsdelivr.net/npm/@finos/perspective@2.10.1/dist/cdn/perspective.js");
      perspectiveWorker = mod.default.worker();
    }
    if (perspectiveTable) await perspectiveTable.replace(cleanRows);
    else {
      perspectiveTable = await perspectiveWorker.table(cleanRows);
      await viewer.load(perspectiveTable);
      await viewer.restore(getPerspectivePresetConfig(ACTIVE_PRESET));
    }
  } catch (_) {}
}

function exportCsvFromBrowser() {
  const rows = LAST_COMPARISON.summary.map(({ PlynnoscCls, RiskCls, SegmentKey, DetailNote, CouponKnown, CouponKind, LiqLevel, Periods_Remaining, Freq, Margin_Pct, ...rest }) => rest);
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const formatCell = (v) => (typeof v === "number" ? v.toFixed(2).replace(".", ",") : `"${String(v ?? "").replace(/"/g, '""')}"`);
  const lines = [headers.join(";"), ...rows.map((r) => headers.map((h) => formatCell(r[h])).join(";"))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "hetman_obligacje.csv"; a.click();
  URL.revokeObjectURL(a.href);
}

function exportExcelFromBrowser() {
  if (!window.XLSX) return;
  const wb = XLSX.utils.book_new();
  const cleanSummary = LAST_COMPARISON.summary.map(({ PlynnoscCls, RiskCls, SegmentKey, DetailNote, CouponKnown, CouponKind, LiqLevel, Periods_Remaining, Freq, Margin_Pct, ...rest }) => rest);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cleanSummary), "Porownanie");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(LAST_COMPARISON.schedule), "Harmonogram");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Object.entries(LAST_COMPARISON.assumptions).map(([Parametr, Wartosc]) => ({ Parametr, Wartosc }))), "Zalozenia");
  XLSX.writeFile(wb, "hetman_obligacje.xlsx");
}

// ==========================================
// TAB 3: LABORATORIUM (100% POLSKIE FORMATY OSI I SPOJNE LEGENDY)
// ==========================================
function ensureMiniChart(id) {
  const el = document.getElementById(id);
  if (!window.echarts || !el) return null;
  if (!labCharts[id]) {
    labCharts[id] = echarts.init(el);
    window.addEventListener("resize", () => labCharts[id] && labCharts[id].resize());
  }
  return labCharts[id];
}

function updateLabs() {
  // 1. Staly kupon + krzywa Cena vs Rentownosc (Convexity) z punktem biezacym
  const nom = Number(document.getElementById("lab-nom").value) || 1000;
  const cleanPct = Number(document.getElementById("lab-clean").value) || 100;
  const cpnPct = Number(document.getElementById("lab-cpn").value) || 5;
  const per = Math.max(1, Math.round(Number(document.getElementById("lab-per").value) || 1));
  const freq = Math.max(1, Math.round(Number(document.getElementById("lab-freq").value) || 1));
  const daysInPer = Math.round(365 / freq);
  const daysAcc = Math.min(daysInPer - 1, Math.max(0, Number(document.getElementById("lab-days").value) || 0));
  const callP = Number(document.getElementById("lab-call-p").value) || 100;
  const callN = Math.min(per, Math.max(1, Math.round(Number(document.getElementById("lab-call-n").value) || 1)));

  const risk = calcFixedRisk(nom * (cleanPct / 100), nom, cpnPct / 100, per, freq, daysAcc, daysInPer);
  const ytc = solveYtm(risk.dirty, nom, cpnPct / 100, callN, freq, nom * (callP / 100), risk.frac);
  const ytw = Math.min(risk.ytm, ytc);
  const dy = 0.01;
  const dP_lin = -risk.modDur * dy * 100;
  const dP_conv = (-risk.modDur * dy + 0.5 * risk.convexity * dy * dy) * 100;

  document.getElementById("lab-fixed-out").innerHTML = `
    <div class="res-row"><span>Narosłe odsetki (AI) / Cena brudna</span><span class="mono text-white">${fmtPln(risk.ai)} / ${fmtPln(risk.dirty)}</span></div>
    <div class="res-row"><span>YTM / YTC / <strong>YTW</strong></span><span class="mono text-pos">${fmtPct(risk.ytm * 100)} / ${fmtPct(ytc * 100)} / <strong>${fmtPct(ytw * 100)}</strong></span></div>
    <div class="res-row"><span>DV01 (zmiana ceny przy +1 bp)</span><span class="mono">${fmtPln(-risk.dv01)}</span></div>
    <div class="res-row"><span>Zmiana przy +1 p.p. (Dur / z Convexity)</span><span class="mono text-warn">${fmtNum(dP_lin, 2)}% / ${fmtNum(dP_conv, 2)}%</span></div>
    <div class="res-row"><span>Macaulay Dur. / Convexity</span><span class="mono">${fmtNum(risk.macDur, 2)} l. / ${fmtNum(risk.convexity, 1)}</span></div>
  `;

  const chFixed = ensureMiniChart("chart-lab-fixed");
  if (chFixed) {
    const yGrid = [], pExact = [], pLin = [];
    let midIdx = 5;
    for (let i = 0; i <= 10; i++) {
      const s = -2.5 + i * 0.5;
      const y = Math.max(0.005, risk.ytm + s / 100);
      yGrid.push(`${fmtNum(y * 100, 1)}%`);
      pExact.push(Number(priceFixedBond(nom, cpnPct / 100, y, per, freq, nom, risk.frac).toFixed(1)));
      pLin.push(Number((risk.dirty * (1 - risk.modDur * (y - risk.ytm))).toFixed(1)));
    }
    chFixed.setOption({
      backgroundColor: "transparent",
      tooltip: { trigger: "axis", backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.22)", textStyle: { color: "#fff", fontFamily: "JetBrains Mono", fontSize: 11 }, valueFormatter: (v) => fmtPln(v) },
      legend: { top: 2, right: 6, textStyle: { color: "#b4b7c4", fontSize: 10, fontFamily: "JetBrains Mono" } },
      grid: { left: 56, right: 14, top: 30, bottom: 26 },
      xAxis: { type: "category", data: yGrid, axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono" } },
      yAxis: { type: "value", scale: true, axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 0)} zł` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [
        {
          name: "Cena dokładna", type: "line", smooth: 0.25, data: pExact,
          itemStyle: { color: "#ffffff" }, lineStyle: { color: "#ffffff", width: 2 }, symbol: "none",
          markPoint: { symbolSize: 9, itemStyle: { color: "#089981" }, label: { show: false }, data: [{ coord: [midIdx, pExact[midIdx]] }] },
        },
        {
          name: "Przybliżenie Dur.", type: "line", data: pLin,
          itemStyle: { color: "#8a8d98" }, lineStyle: { color: "#8a8d98", width: 1.5, type: "dashed" }, symbol: "none",
        },
      ],
    });
  }

  // 2. FRN (os Y od 0%, podswietlenie szoku, etykiety na slupkach)
  const fNom = Number(document.getElementById("frn-nom").value) || 1000;
  const fClean = Number(document.getElementById("frn-clean").value) || 100;
  const fBase = Number(document.getElementById("frn-base").value) || 4.0;
  const fMargin = Number(document.getElementById("frn-margin").value) || 3.5;
  const fYears = Math.max(0.5, Number(document.getElementById("frn-years").value) || 4);
  const fReset = Math.max(1, Math.min(182, Number(document.getElementById("frn-reset").value) || 90));
  const fShock = Number(document.getElementById("frn-shock").value) || 0;

  const curCpn = fBase + fMargin;
  const shockedCpn = Math.max(0, fBase + fShock) + fMargin;
  const discountMargin = fMargin + (100 - fClean) / fYears;
  const resetDur = (fReset / 365) / (1 + (curCpn / 100) / 2);
  const annualDiffPln = fNom * ((shockedCpn - curCpn) / 100);

  document.getElementById("lab-frn-out").innerHTML = `
    <div class="res-row"><span>Bieżący kupon / Po szoku RPP</span><span class="mono text-white">${fmtPct(curCpn)} / ${fmtPct(shockedCpn)}</span></div>
    <div class="res-row"><span>Discount Margin (DM ponad wskaźnik)</span><span class="mono text-pos">+${fmtNum(discountMargin, 2)} p.p.</span></div>
    <div class="res-row"><span>Reset Duration (ryzyko stopy %)</span><span class="mono">${fmtNum(resetDur, 2)} lat (${fReset} dni)</span></div>
    <div class="res-row"><span>Zmiana rocznych odsetek po szoku</span><span class="mono ${annualDiffPln >= 0 ? "text-pos" : "text-warn"}">${annualDiffPln >= 0 ? "+" : ""}${fmtPln(annualDiffPln)}</span></div>
  `;

  const chFrn = ensureMiniChart("chart-lab-frn");
  if (chFrn) {
    const shockVals = [-2, -1, 0, 1, 2];
    const shockLbls = ["-2,0", "-1,0", "0,0", "+1,0", "+2,0"];
    const cpns = shockVals.map((s) => Number((Math.max(0, fBase + s) + fMargin).toFixed(2)));
    chFrn.setOption({
      backgroundColor: "transparent",
      tooltip: { trigger: "axis", backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.22)", textStyle: { color: "#fff", fontFamily: "JetBrains Mono", fontSize: 11 }, valueFormatter: (v) => `${fmtNum(v, 2)}%` },
      grid: { left: 48, right: 14, top: 28, bottom: 26 },
      xAxis: { type: "category", data: shockLbls.map((s) => `RPP ${s}`), axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono" } },
      yAxis: { type: "value", min: 0, axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 0)}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [{
        name: "Kupon FRN", type: "bar", barWidth: "42%",
        label: { show: true, position: "top", color: "#e4e4e7", fontFamily: "JetBrains Mono", fontSize: 10, formatter: (p) => `${fmtNum(p.value, 2)}%` },
        data: shockVals.map((s, i) => ({ value: cpns[i], itemStyle: { color: Math.abs(s - fShock) < 0.26 ? "#ffffff" : "#4b4e5a" } })),
      }],
    });
  }

  // 3. Zamienna na akcje
  const cNom = Number(document.getElementById("conv-nom").value) || 1000;
  const cRatio = Math.max(0.01, Number(document.getElementById("conv-ratio").value) || 1);
  const cStock = Math.max(0.01, Number(document.getElementById("conv-stock").value) || 1);
  const cPrice = Number(document.getElementById("conv-price").value) || 1000;
  const cFloor = Math.max(1, Number(document.getElementById("conv-floor").value) || 900);
  const convPrice = cNom / cRatio, convVal = cRatio * cStock;
  const convPrem = ((cPrice - convVal) / convVal) * 100;
  const invPrem = ((cPrice - cFloor) / cFloor) * 100;
  const breakEvenStock = cPrice / cRatio;

  document.getElementById("lab-conv-out").innerHTML = `
    <div class="res-row"><span>Cena konwersji / Próg break-even</span><span class="mono">${fmtPln(convPrice)} / ${fmtPln(breakEvenStock)}</span></div>
    <div class="res-row"><span>Wartość konwersji (parytet × kurs)</span><span class="mono text-white">${fmtPln(convVal)}</span></div>
    <div class="res-row"><span>Premia konwersji / ponad podłogę</span><span class="mono">${fmtPct(convPrem)} / ${fmtPct(invPrem)}</span></div>
  `;

  const chConv = ensureMiniChart("chart-lab-conv");
  if (chConv) {
    const pxGrid = [], parityLine = [], floorLine = [];
    for (let m = 0.4; m <= 1.81; m += 0.2) {
      const sp = convPrice * m;
      pxGrid.push(`${fmtNum(sp, 0)} zł`);
      parityLine.push(Number(Math.max(cFloor, cRatio * sp).toFixed(0)));
      floorLine.push(Number(cFloor.toFixed(0)));
    }
    chConv.setOption({
      backgroundColor: "transparent",
      tooltip: { trigger: "axis", backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.22)", textStyle: { color: "#fff", fontFamily: "JetBrains Mono", fontSize: 11 }, valueFormatter: (v) => fmtPln(v) },
      legend: { top: 2, right: 6, textStyle: { color: "#b4b7c4", fontSize: 10, fontFamily: "JetBrains Mono" } },
      grid: { left: 56, right: 14, top: 30, bottom: 26 },
      xAxis: { type: "category", data: pxGrid, axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono" } },
      yAxis: { type: "value", scale: true, axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 0)} zł` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [
        { name: "Profil wypłaty", type: "line", data: parityLine, itemStyle: { color: "#ffffff" }, lineStyle: { color: "#ffffff", width: 2.2 }, symbol: "none" },
        { name: "Podłoga dłużna", type: "line", data: floorLine, itemStyle: { color: "#8a8d98" }, lineStyle: { color: "#8a8d98", width: 1.5, type: "dashed" }, symbol: "none" },
      ],
    });
  }

  // 4. Cat Bond
  const kNom = Number(document.getElementById("cat-nom").value) || 1000;
  const kRf = (Number(document.getElementById("cat-rf").value) || 0) / 100;
  const kSpr = (Number(document.getElementById("cat-spread").value) || 0) / 100;
  const kProb = Math.min(1, Math.max(0, (Number(document.getElementById("cat-prob").value) || 0) / 100));
  const kSev = Math.min(1, Math.max(0, (Number(document.getElementById("cat-sev").value) || 0) / 100));
  const totCpn = kRf + kSpr, expLoss = kProb * kSev, expRet = (1 - kProb) * totCpn - expLoss;
  const multiple = expLoss > 0 ? kSpr / expLoss : null;

  document.getElementById("lab-cat-out").innerHTML = `
    <div class="res-row"><span>Kupon roczny / Multiple (Spread / EL)</span><span class="mono text-white">${fmtPct(totCpn * 100)} / ${multiple != null ? `${fmtNum(multiple, 2)}x` : "—"}</span></div>
    <div class="res-row"><span>Oczekiwana strata (EL) / Zwrot E[R]</span><span class="mono"><span class="text-neg">-${fmtPct(expLoss * 100)}</span> / <span class="${expRet >= 0 ? "text-pos" : "text-neg"}">${fmtPct(expRet * 100)}</span></span></div>
    <div class="res-row"><span>Bez zdarzenia / Przy triggerze</span><span class="mono"><span class="text-pos">${fmtPln(kNom * (1 + totCpn))}</span> / <span class="text-neg">${fmtPln(kNom * (1 - kSev))}</span></span></div>
  `;

  const chCat = ensureMiniChart("chart-lab-cat");
  if (chCat) {
    chCat.setOption({
      backgroundColor: "transparent",
      tooltip: { trigger: "axis", backgroundColor: "#08090c", borderColor: "rgba(255,255,255,0.22)", textStyle: { color: "#fff", fontFamily: "JetBrains Mono", fontSize: 11 }, valueFormatter: (v) => fmtPln(v) },
      grid: { left: 56, right: 14, top: 26, bottom: 26 },
      xAxis: { type: "category", data: ["Brak katastrofy", "Strata 50%", "Pełny trigger"], axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono" } },
      yAxis: { type: "value", min: 0, axisLabel: { color: "#9ea2b0", fontSize: 10, fontFamily: "JetBrains Mono", formatter: (v) => `${fmtNum(v, 0)} zł` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [{
        type: "bar", barWidth: "40%",
        label: { show: true, position: "top", color: "#e4e4e7", fontFamily: "JetBrains Mono", fontSize: 10, formatter: (p) => fmtPln(p.value) },
        data: [
          { value: Number((kNom * (1 + totCpn)).toFixed(0)), itemStyle: { color: "#089981" } },
          { value: Number((kNom * (1 - kSev * 0.5)).toFixed(0)), itemStyle: { color: "#ff9800" } },
          { value: Number((kNom * (1 - kSev)).toFixed(0)), itemStyle: { color: "#f23645" } },
        ],
      }],
    });
  }
}

// ==========================================
// TAB 4: CENTRALNA KARTA ATLASU ZE STRZALKAMI PO BOKACH
// ==========================================
function getAtlasDiagramSvg(id) {
  const diagrams = {
    treasury_retail: `<svg viewBox="0 0 260 64" fill="none"><line x1="12" y1="52" x2="248" y2="52" stroke="rgba(255,255,255,0.2)"/><rect x="24" y="34" width="22" height="18" fill="rgba(255,255,255,0.28)"/><rect x="64" y="28" width="22" height="24" fill="rgba(255,255,255,0.45)"/><rect x="104" y="22" width="22" height="30" fill="rgba(255,255,255,0.65)"/><rect x="144" y="14" width="22" height="38" fill="#ffffff"/><rect x="196" y="8" width="38" height="44" stroke="#ffffff" stroke-width="1.5" fill="rgba(255,255,255,0.12)"/><text x="200" y="34" fill="#fff" font-family="JetBrains Mono" font-size="9">WYKUP</text></svg>`,
    municipal: `<svg viewBox="0 0 260 64" fill="none"><path d="M24 52V28L46 18L68 28V52M94 52V20H136V52M160 52V32L186 22L212 32V52" stroke="rgba(255,255,255,0.65)" stroke-width="1.4"/><line x1="12" y1="52" x2="248" y2="52" stroke="rgba(255,255,255,0.25)"/><text x="172" y="16" fill="#a7aab6" font-family="JetBrains Mono" font-size="9">JST / RIO</text></svg>`,
    corporate: `<svg viewBox="0 0 260 64" fill="none"><path d="M16 46 L72 34 L128 38 L184 20 L244 14" stroke="#ffffff" stroke-width="1.8"/><path d="M16 54 L244 42" stroke="rgba(255,255,255,0.3)" stroke-dasharray="3 3"/><text x="140" y="14" fill="#a7aab6" font-family="JetBrains Mono" font-size="9">+ MARŻA KREDYTOWA</text></svg>`,
    bank: `<svg viewBox="0 0 260 64" fill="none"><rect x="20" y="10" width="220" height="8" fill="#ffffff"/><rect x="34" y="22" width="192" height="8" fill="rgba(255,255,255,0.65)"/><rect x="48" y="34" width="164" height="8" fill="rgba(255,255,255,0.38)"/><rect x="64" y="46" width="132" height="8" fill="rgba(255,255,255,0.18)"/></svg>`,
    covered_bond: `<svg viewBox="0 0 260 64" fill="none"><path d="M130 8 L168 18 V36 C168 48 150 56 130 60 C110 56 92 48 92 36 V18 Z" stroke="#ffffff" stroke-width="1.6" fill="rgba(255,255,255,0.08)"/><path d="M130 16 L156 23 V35 C156 43 144 49 130 52 C116 49 104 43 104 35 V23 Z" stroke="rgba(255,255,255,0.45)" stroke-width="1.2"/></svg>`,
    convertible: `<svg viewBox="0 0 260 64" fill="none"><line x1="16" y1="46" x2="244" y2="46" stroke="rgba(255,255,255,0.22)" stroke-dasharray="3 3"/><path d="M16 46 L124 46 L236 10" stroke="#ffffff" stroke-width="2"/><circle cx="124" cy="46" r="3.5" fill="#ffffff"/><text x="20" y="40" fill="#a7aab6" font-family="JetBrains Mono" font-size="8.5">PODŁOGA</text><text x="166" y="18" fill="#fff" font-family="JetBrains Mono" font-size="8.5">KONWERSJA</text></svg>`,
    put_call: `<svg viewBox="0 0 260 64" fill="none"><path d="M16 50 Q 110 44, 150 22 L 244 22" stroke="#ffffff" stroke-width="1.8"/><line x1="150" y1="10" x2="150" y2="56" stroke="rgba(255,255,255,0.35)" stroke-dasharray="3 3"/><text x="158" y="18" fill="#a7aab6" font-family="JetBrains Mono" font-size="8.5">SUFIT CALL</text></svg>`,
    revenue: `<svg viewBox="0 0 260 64" fill="none"><rect x="18" y="20" width="62" height="24" stroke="rgba(255,255,255,0.5)"/><rect x="102" y="20" width="62" height="24" stroke="#ffffff" fill="rgba(255,255,255,0.08)"/><rect x="186" y="20" width="58" height="24" stroke="rgba(255,255,255,0.5)"/><path d="M80 32H102M164 32H186" stroke="#ffffff" stroke-width="1.4"/><text x="26" y="35" fill="#a7aab6" font-family="JetBrains Mono" font-size="8.5">PROJEKT</text><text x="114" y="35" fill="#fff" font-family="JetBrains Mono" font-size="8.5">DSCR</text><text x="196" y="35" fill="#a7aab6" font-family="JetBrains Mono" font-size="8.5">SPŁATA</text></svg>`,
    catastrophe: `<svg viewBox="0 0 260 64" fill="none"><path d="M16 18 L184 18 L188 54 L244 54" stroke="#ffffff" stroke-width="2"/><line x1="186" y1="8" x2="186" y2="58" stroke="#f23645" stroke-dasharray="3 3"/><text x="22" y="14" fill="#089981" font-family="JetBrains Mono" font-size="8.5">WYSOKI KUPON</text><text x="192" y="48" fill="#f23645" font-family="JetBrains Mono" font-size="8.5">TRIGGER</text></svg>`,
  };
  return diagrams[id] || diagrams.treasury_retail;
}

function renderAtlasAndPyramid() {
  document.getElementById("bank-pyramid").innerHTML = BUNDLE.bank_hierarchy
    .map(
      (t) => `
      <div class="pyramid-tier pyramid-click" data-level="${t.level}" data-seg="${t.filter_segment || "bank"}">
        <span class="tier-lvl">0${t.level}</span>
        <div><div class="tier-name">${t.name}</div><span class="tier-safety">${t.safety_label}</span></div>
        <p class="tier-desc">${t.description}</p>
        <div class="tier-note">${t.catalyst_note}</div>
      </div>`
    )
    .join("");

  document.getElementById("atlas-grid").innerHTML = BUNDLE.catalog
    .map((c, idx) => {
      const risksHtml = (c.risk_types || [])
        .map(([name, lvl]) => {
          const cls = lvl.startsWith("Wysok") ? "rk-high" : lvl.startsWith("Nisk") ? "rk-low" : "rk-med";
          return `<span class="risk-tag ${cls}">${name}: ${lvl}</span>`;
        })
        .join("");

      const sourcesHtml = (c.academic_sources || [])
        .map(([lbl, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${lbl} ↗</a>`)
        .join("");

      return `
      <article class="atlas-card ${idx === 0 ? "is-spotlight" : ""}">
        <div class="atlas-visual">${getAtlasDiagramSvg(c.id)}</div>
        <div class="atlas-head">
          <div><span class="atlas-cat">${c.category}</span><h4>${c.name}</h4></div>
          <button type="button" class="atlas-lab-btn" data-lab="${c.lab_target || "fixed"}">Laboratorium →</button>
        </div>
        <p class="atlas-desc">${c.plain_explanation}</p>
        <div class="atlas-risk-tags">${risksHtml}</div>
        <div class="atlas-formula">${c.formula_label}</div>
        <div class="atlas-example"><strong>Przykład:</strong> ${c.simple_example}</div>
        <p class="atlas-risk">${c.risk_note}</p>
        <div class="atlas-sources"><span>Żródła i literatura:</span> ${sourcesHtml}</div>
      </article>`;
    })
    .join("");
}

function setupAtlasCarousel() {
  const track = document.getElementById("atlas-grid");
  const pillsWrap = document.getElementById("atlas-nav-pills");
  const counterEl = document.getElementById("atlas-counter");
  const prevBtn = document.getElementById("atlas-prev");
  const nextBtn = document.getElementById("atlas-next");
  if (!track || !BUNDLE || !BUNDLE.catalog) return;

  const cards = Array.from(track.querySelectorAll(".atlas-card"));
  if (!cards.length) return;
  let activeIdx = 0;

  if (pillsWrap) {
    pillsWrap.innerHTML = BUNDLE.catalog
      .map((c, idx) => `<button type="button" class="atlas-pill ${idx === 0 ? "is-active" : ""}" data-slide="${idx}">0${idx + 1} ${c.name.split("(")[0].trim()}</button>`)
      .join("");
  }

  function showSlide(index) {
    activeIdx = (index + cards.length) % cards.length;
    cards.forEach((card, i) => card.classList.toggle("is-spotlight", i === activeIdx));
    if (counterEl) counterEl.textContent = `0${activeIdx + 1} / 0${cards.length}`;
    if (pillsWrap) {
      pillsWrap.querySelectorAll(".atlas-pill").forEach((p, i) => p.classList.toggle("is-active", i === activeIdx));
    }
  }

  if (prevBtn) prevBtn.addEventListener("click", () => showSlide(activeIdx - 1));
  if (nextBtn) nextBtn.addEventListener("click", () => showSlide(activeIdx + 1));

  if (pillsWrap) {
    pillsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest(".atlas-pill");
      if (btn) showSlide(Number(btn.dataset.slide));
    });
  }

  document.addEventListener("keydown", (e) => {
    const atlasTab = document.getElementById("tab-atlas");
    if (!atlasTab || !atlasTab.classList.contains("is-active")) return;
    if (e.key === "ArrowRight") showSlide(activeIdx + 1);
    if (e.key === "ArrowLeft") showSlide(activeIdx - 1);
  });

  showSlide(0);
}

function switchTab(target) {
  document.querySelectorAll(".cmd-tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === target));
  document.querySelectorAll(".term-view").forEach((v) => v.classList.toggle("is-active", v.id === `tab-${target}`));
  if (target === "curve" && curveChart) curveChart.resize();
  if (target === "lab") Object.values(labCharts).forEach((ch) => ch && ch.resize());
}

async function init() {
  setupPopovers();

  const drawer = document.getElementById("sources-drawer");
  document.getElementById("btn-open-sources").addEventListener("click", () => drawer.classList.toggle("hidden"));
  document.getElementById("btn-close-sources").addEventListener("click", () => drawer.classList.add("hidden"));
  drawer.addEventListener("click", (e) => { if (e.target === drawer) drawer.classList.add("hidden"); });

  const detailDrawer = document.getElementById("bond-detail-drawer");
  document.getElementById("btn-close-detail").addEventListener("click", () => detailDrawer.classList.add("hidden"));
  detailDrawer.addEventListener("click", (e) => { if (e.target === detailDrawer) detailDrawer.classList.add("hidden"); });

  document.querySelectorAll(".cmd-tab").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

  document.addEventListener("keydown", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    const map = { "1": "curve", "2": "compare", "3": "lab", "4": "atlas" };
    if (map[e.key]) switchTab(map[e.key]);
  });

  document.querySelectorAll("#curve-mode-switch .sw-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#curve-mode-switch .sw-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      ACTIVE_CURVE_MODE = btn.dataset.mode;
      ACTIVE_TENOR_HISTORY = "CURVE";
      document.querySelectorAll("#tenor-history-pills .th-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.tenor === "CURVE"));
      renderCurveOrHistoryChart();
    });
  });

  function selectTenorHistory(tenor) {
    ACTIVE_TENOR_HISTORY = tenor;
    ACTIVE_CURVE_MODE = "market";
    document.querySelectorAll("#curve-mode-switch .sw-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.mode === "market"));
    document.querySelectorAll("#tenor-history-pills .th-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.tenor === tenor));
    renderCurveOrHistoryChart();
  }

  document.querySelectorAll("#tenor-history-pills .th-btn").forEach((btn) => btn.addEventListener("click", () => selectTenorHistory(btn.dataset.tenor)));
  document.getElementById("tenor-matrix-body").addEventListener("click", (e) => {
    const tr = e.target.closest("tr.matrix-click-row");
    if (tr && tr.dataset.tenor) selectTenorHistory(tr.dataset.tenor);
  });

  document.querySelectorAll(".term-table th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.sort;
      if (SORT_COL === col) SORT_DIR = SORT_DIR === "desc" ? "asc" : "desc";
      else { SORT_COL = col; SORT_DIR = "desc"; }
      document.querySelectorAll(".term-table th.sortable").forEach((h) => h.classList.remove("is-sorted-asc", "is-sorted-desc"));
      th.classList.add(SORT_DIR === "asc" ? "is-sorted-asc" : "is-sorted-desc");
      computeComparison();
    });
  });

  document.getElementById("compare-tbody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr.bond-row-click");
    if (!tr) return;
    const portfolioAction = e.target.closest("[data-bond-favorite], [data-bond-add]");
    if (portfolioAction) {
      e.preventDefault();
      e.stopPropagation();
      const row = LAST_COMPARISON.summary[Number(tr.dataset.idx)];
      if (!row) return;
      try {
        if (portfolioAction.matches("[data-bond-favorite]")) toggleBondFavorite(row);
        else addBondToPortfolio(row);
      } catch (error) {
        showPortfolioToast(error.message, true);
      }
      return;
    }
    const row = LAST_COMPARISON.summary[Number(tr.dataset.idx)];
    if (row) openBondDetail(row);
  });

  document.getElementById("bank-pyramid").addEventListener("click", (e) => {
    const tier = e.target.closest(".pyramid-click");
    if (!tier) return;
    ACTIVE_SEGMENT = tier.dataset.seg || "bank";
    document.querySelectorAll("#segment-filters .seg-row").forEach((b) => b.classList.toggle("is-active", b.dataset.seg === ACTIVE_SEGMENT));
    switchTab("compare");
    computeComparison();
  });

  document.getElementById("atlas-grid").addEventListener("click", (e) => {
    const btn = e.target.closest(".atlas-lab-btn");
    if (!btn) return;
    switchTab("lab");
    document.getElementById(`lab-card-${btn.dataset.lab}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  document.querySelectorAll("#account-switch .sw-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#account-switch .sw-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      ACTIVE_ACCOUNT = btn.dataset.acc;
      computeComparison();
    });
  });

  document.querySelectorAll("#horizon-presets button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#horizon-presets button").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      document.getElementById("inp-years").value = btn.dataset.yr;
      computeComparison();
    });
  });

  document.querySelectorAll("#segment-filters .seg-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#segment-filters .seg-row").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      ACTIVE_SEGMENT = btn.dataset.seg;
      SHOW_ALL_ROWS = false;
      computeComparison();
    });
  });

  document.querySelectorAll("#perspective-presets .sw-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#perspective-presets .sw-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      applyPerspectivePreset(btn.dataset.preset);
    });
  });

  document.getElementById("btn-persp-config").addEventListener("click", async () => {
    const viewer = document.getElementById("hetman-perspective");
    if (viewer && viewer.toggleConfig) await viewer.toggleConfig();
  });

  document.getElementById("btn-show-all").addEventListener("click", () => {
    SHOW_ALL_ROWS = true;
    renderComparisonTable(LAST_COMPARISON.summary);
  });

  const btnTable = document.getElementById("view-table-btn");
  const btnPersp = document.getElementById("view-perspective-btn");
  const panelTable = document.getElementById("compare-table-panel");
  const panelPersp = document.getElementById("compare-perspective-panel");
  btnTable.addEventListener("click", () => {
    btnTable.classList.add("is-active"); btnPersp.classList.remove("is-active");
    panelTable.classList.remove("hidden"); panelPersp.classList.add("hidden");
  });
  btnPersp.addEventListener("click", () => {
    btnPersp.classList.add("is-active"); btnTable.classList.remove("is-active");
    panelPersp.classList.remove("hidden"); panelTable.classList.add("hidden");
    applyPerspectivePreset(ACTIVE_PRESET);
  });

  try {
    const resp = await fetch("./data/bonds_bundle.json?v=" + Date.now());
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    BUNDLE = await resp.json();
    await portfolioStore.initialize();
    portfolioStoreReady = true;
  } catch (error) {
    showPortfolioToast(`Nie udało się zainicjalizować danych obligacji lub portfela: ${error.message}`, true);
    return;
  }

  const liveNbp = BUNDLE.snapshot?.nbp_rates?.rates_pct?.reference;
  if (liveNbp != null) {
    document.getElementById("inp-nbp").value = Number(liveNbp).toFixed(2);
    document.getElementById("inp-wibor").value = (Number(liveNbp) + 0.25).toFixed(2);
  }

  ["inp-amount", "inp-years", "inp-cpi", "inp-nbp", "inp-wibor", "inp-search", "flt-liq", "flt-cpn", "flt-max-dur", "chk-hide-distressed", "chk-hide-unknown-cpn"].forEach((id) => {
    document.getElementById(id).addEventListener("input", computeComparison);
    document.getElementById(id).addEventListener("change", computeComparison);
  });
  document.querySelectorAll("#tab-lab input").forEach((el) => el.addEventListener("input", updateLabs));
  document.getElementById("btn-export-csv").addEventListener("click", exportCsvFromBrowser);
  document.getElementById("btn-export-xlsx").addEventListener("click", exportExcelFromBrowser);

  renderCurveAndMacro();
  computeComparison();
  updateLabs();
  renderAtlasAndPyramid();
  setupAtlasCarousel();
}

document.addEventListener("DOMContentLoaded", init);