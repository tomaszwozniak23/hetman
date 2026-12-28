/**
 * HETMAN Ultra Studio — Stage 2C:
 * 1) Deterministic 2-Stage Forward DCF & Bisection Reverse DCF Solver ("Co wycenia rynek?")
 * 2) Sector Percentile Multiples & Investment-Banking Valuation Football Field (up to 7 ranges)
 * 3) Interactive ECharts 5.5.1 Valuation Lab mounted on stocks.html
 */

function toNum(v, fallback = null) {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function roundN(v, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(Number(v) * f) / f;
}

function quantileSorted(sorted, q) {
  const n = sorted.length;
  if (!n) return null;
  if (n === 1) return sorted[0];
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Resolve effective shares (mln) and net debt (mln) safely from a stocks_bundle company record.
 */
export function resolveCapitalStructure(company) {
  const price = toNum(company?.price ?? company?.last_price, null);
  let sharesMln = toNum(company?.shares_mln, null);
  const mcapMln = toNum(company?.mcap_mln, null);
  if ((!sharesMln || sharesMln <= 0) && mcapMln && mcapMln > 0 && price && price > 0) {
    sharesMln = mcapMln / price;
  }

  let netDebtMln = toNum(company?.net_debt_mln, null);
  if (netDebtMln === null) {
    const ev = toNum(company?.ev_mln, null);
    if (ev !== null && mcapMln !== null) {
      netDebtMln = ev - mcapMln;
    } else {
      const debt = toNum(company?.total_debt_mln, 0);
      const cash = toNum(company?.cash_short_term_mln, 0);
      netDebtMln = debt - cash;
    }
  }
  return { price, sharesMln, mcapMln, netDebtMln: netDebtMln ?? 0 };
}

/**
 * Resolve cash-flow base (mln) according to selected mode: "fcf_ttm" | "fcf_est" | "net_income" | "auto".
 */
export function resolveCashFlowBase(company, baseMode = "auto") {
  const fcfTtm = toNum(company?.fcf_ttm_mln, null);
  const fcfStd = toNum(company?.fcf_mln, null);
  const fcfEst = toNum(company?.fcf_est_mln, null);
  const netInc = toNum(company?.net_income_mln, null);
  const cfo = toNum(company?.cfo_mln, null);

  if (baseMode === "fcf_ttm") {
    const val = fcfTtm ?? fcfStd;
    return { value: val, label: "FCF TTM" };
  }
  if (baseMode === "fcf_est") {
    const val = fcfEst ?? fcfTtm ?? fcfStd;
    return { value: val, label: "FCF Est." };
  }
  if (baseMode === "net_income") {
    return { value: netInc, label: "Zysk netto (Owner Proxy)" };
  }

  // Auto mode: prefer positive FCF TTM -> FCF -> FCF Est -> Net Income
  if (fcfTtm !== null && fcfTtm > 0) return { value: fcfTtm, label: "FCF TTM" };
  if (fcfStd !== null && fcfStd > 0) return { value: fcfStd, label: "FCF" };
  if (fcfEst !== null && fcfEst > 0) return { value: fcfEst, label: "FCF Est." };
  if (netInc !== null && netInc > 0) return { value: netInc, label: "Zysk netto (proxy)" };
  if (cfo !== null && cfo > 0) return { value: cfo, label: "CFO (proxy)" };
  return { value: fcfTtm ?? fcfStd ?? netInc, label: "Brak dodatniego FCF" };
}

/**
 * Standard 2-stage FCFF DCF returning Fair Value per Share.
 */
export function computeForwardDcfEquityPerShare({
  fcfMln,
  growthPct,
  waccPct,
  terminalGrowthPct = 2.5,
  years = 5,
  netDebtMln = 0,
  sharesMln,
  midYear = true,
}) {
  const fcf0 = toNum(fcfMln, null);
  const g = toNum(growthPct, 0) / 100;
  const wacc = toNum(waccPct, 10) / 100;
  const gInf = toNum(terminalGrowthPct, 2.5) / 100;
  const n = Math.max(1, Math.min(15, Math.round(toNum(years, 5))));
  const nd = toNum(netDebtMln, 0);
  const sh = toNum(sharesMln, null);

  if (fcf0 === null || fcf0 <= 0) return { valid: false, reason: "NON_POSITIVE_FCF", fairValue: null };
  if (sh === null || sh <= 0) return { valid: false, reason: "INVALID_SHARES", fairValue: null };
  if (wacc <= gInf + 0.005) return { valid: false, reason: "WACC_BELOW_TERMINAL_G", fairValue: null };
  if (1 + g <= 0.01) return { valid: false, reason: "GROWTH_TOO_LOW", fairValue: null };

  let pvCashFlows = 0;
  let fcfT = fcf0;
  const yearly = [];

  for (let t = 1; t <= n; t += 1) {
    fcfT *= 1 + g;
    const exp = midYear ? t - 0.5 : t;
    const pv = fcfT / Math.pow(1 + wacc, exp);
    pvCashFlows += pv;
    yearly.push({ year: t, fcf: fcfT, pv });
  }

  const terminalValue = (fcfT * (1 + gInf)) / (wacc - gInf);
  const pvTerminal = terminalValue / Math.pow(1 + wacc, n);
  const enterpriseValue = pvCashFlows + pvTerminal;
  const equityValue = enterpriseValue - nd;
  const fairValue = equityValue / sh;

  return {
    valid: Number.isFinite(fairValue),
    reason: "OK",
    pvCashFlows,
    pvTerminal,
    terminalSharePct: enterpriseValue > 0 ? (pvTerminal / enterpriseValue) * 100 : 0,
    enterpriseValue,
    equityValue,
    fairValue,
    yearly,
  };
}

/**
 * Reverse DCF bisection solver: finds 5Y-10Y FCF CAGR g* such that DCF(g*) == current market price.
 */
export function solveReverseDcfImpliedGrowth({
  price,
  fcfMln,
  waccPct = 10.0,
  terminalGrowthPct = 2.5,
  years = 5,
  netDebtMln = 0,
  sharesMln,
  midYear = true,
  minGrowthPct = -45,
  maxGrowthPct = 85,
  historicalGrowthPct = null,
}) {
  const px = toNum(price, null);
  const fcf0 = toNum(fcfMln, null);
  const sh = toNum(sharesMln, null);

  if (px === null || px <= 0 || fcf0 === null || fcf0 <= 0 || sh === null || sh <= 0) {
    return {
      converged: false,
      status: "INVALID_INPUT",
      impliedGrowthPct: null,
      spreadVsHistoryPp: null,
      verdict: "BRAK BAZY FCF",
    };
  }
  if (waccPct <= terminalGrowthPct + 0.5) {
    return {
      converged: false,
      status: "INVALID_WACC",
      impliedGrowthPct: null,
      spreadVsHistoryPp: null,
      verdict: "WACC MUSI BYĆ > g∞ + 0.5%",
    };
  }

  const evalAt = (gPct) => computeForwardDcfEquityPerShare({
    fcfMln: fcf0,
    growthPct: gPct,
    waccPct,
    terminalGrowthPct,
    years,
    netDebtMln,
    sharesMln: sh,
    midYear,
  }).fairValue;

  let lo = minGrowthPct;
  let hi = maxGrowthPct;
  const fLo = evalAt(lo);
  const fHi = evalAt(hi);

  if (fLo === null || fHi === null) {
    return {
      converged: false,
      status: "MODEL_ERROR",
      impliedGrowthPct: null,
      spreadVsHistoryPp: null,
      verdict: "BŁĄD MODELU",
    };
  }

  if (px <= fLo) {
    return {
      converged: false,
      status: "BELOW_MIN",
      impliedGrowthPct: lo,
      spreadVsHistoryPp: historicalGrowthPct !== null ? roundN(lo - historicalGrowthPct, 2) : null,
      verdict: "EKSTREMALNE DYSKONTO (< -45%)",
    };
  }
  if (px >= fHi) {
    return {
      converged: false,
      status: "ABOVE_MAX",
      impliedGrowthPct: hi,
      spreadVsHistoryPp: historicalGrowthPct !== null ? roundN(hi - historicalGrowthPct, 2) : null,
      verdict: "EKSTREMALNE OCZEKIWANIA (> +85%)",
    };
  }

  for (let iter = 0; iter < 65; iter += 1) {
    const mid = 0.5 * (lo + hi);
    const fMid = evalAt(mid);
    if (fMid < px) lo = mid;
    else hi = mid;
  }

  const implied = 0.5 * (lo + hi);
  const hist = toNum(historicalGrowthPct, null);
  const spread = hist !== null ? implied - hist : null;

  let verdict = "WYCENA ZGODNA Z FUNDAMENTAMI";
  if (spread !== null) {
    if (spread <= -5) verdict = "NIEDOWARTOŚCIOWANE OCZEKIWANIA";
    else if (spread >= 12) verdict = "EKSTREMALNE OCZEKIWANIA";
    else if (spread >= 4) verdict = "WYSOKIE OCZEKIWANIA (PREMIUM)";
  } else if (implied <= 3) {
    verdict = "NISKIE OCZEKIWANIA RYNKU";
  } else if (implied >= 18) {
    verdict = "WYSOKIE OCZEKIWANIA RYNKU";
  }

  return {
    converged: true,
    status: "OK",
    impliedGrowthPct: roundN(implied, 2),
    spreadVsHistoryPp: spread !== null ? roundN(spread, 2) : null,
    verdict,
    checkPrice: roundN(evalAt(implied), 4),
  };
}

/**
 * Computes WACC x Terminal Growth sensitivity grid of market-implied FCF CAGR (%).
 */
export function buildReverseDcfSensitivityGrid({
  price,
  fcfMln,
  waccPct = 10.0,
  terminalGrowthPct = 2.5,
  years = 5,
  netDebtMln = 0,
  sharesMln,
  midYear = true,
}) {
  const waccSteps = [-2.0, -1.0, 0.0, 1.0, 2.0].map((d) => roundN(Math.max(4.5, waccPct + d), 2));
  const termSteps = [-1.0, -0.5, 0.0, 0.5, 1.0].map((d) => roundN(Math.max(0.5, terminalGrowthPct + d), 2));

  const matrix = waccSteps.map((w) =>
    termSteps.map((tg) => {
      if (w <= tg + 0.5) return { wacc: w, termG: tg, impliedG: null, status: "INVALID" };
      const r = solveReverseDcfImpliedGrowth({
        price,
        fcfMln,
        waccPct: w,
        terminalGrowthPct: tg,
        years,
        netDebtMln,
        sharesMln,
        midYear,
      });
      return { wacc: w, termG: tg, impliedG: r.impliedGrowthPct, status: r.status };
    }),
  );

  return { waccSteps, termSteps, matrix };
}

/**
 * Computes sector & market-wide Q25/Median/Q75 multiples across all companies.
 */
export function computeSectorBenchmarks(companies) {
  const metrics = [
    { key: "pe", min: 2, max: 120 },
    { key: "ev_ebitda", min: 1.5, max: 60 },
    { key: "pb", min: 0.15, max: 25 },
  ];

  const bySector = {};
  const marketRaw = { pe: [], ev_ebitda: [], pb: [] };

  for (const c of companies || []) {
    const sec = c?.sector_16 || "Inne";
    if (!bySector[sec]) bySector[sec] = { pe: [], ev_ebitda: [], pb: [] };
    for (const m of metrics) {
      const val = toNum(c?.[m.key], null);
      if (val !== null && val >= m.min && val <= m.max) {
        bySector[sec][m.key].push(val);
        marketRaw[m.key].push(val);
      }
    }
  }

  function summarize(arr) {
    const sorted = arr.slice().sort((a, b) => a - b);
    if (!sorted.length) return null;
    return {
      n: sorted.length,
      q25: roundN(quantileSorted(sorted, 0.25), 2),
      median: roundN(quantileSorted(sorted, 0.5), 2),
      q75: roundN(quantileSorted(sorted, 0.75), 2),
    };
  }

  const market = {
    pe: summarize(marketRaw.pe),
    ev_ebitda: summarize(marketRaw.ev_ebitda),
    pb: summarize(marketRaw.pb),
  };

  const sectors = {};
  for (const [sec, buckets] of Object.entries(bySector)) {
    sectors[sec] = {
      pe: buckets.pe.length >= 3 ? summarize(buckets.pe) : market.pe,
      ev_ebitda: buckets.ev_ebitda.length >= 3 ? summarize(buckets.ev_ebitda) : market.ev_ebitda,
      pb: buckets.pb.length >= 3 ? summarize(buckets.pb) : market.pb,
    };
  }
  return { sectors, market };
}

function makeRange(id, label, rawLow, rawMid, rawHigh, note, isValuation = true) {
  const nums = [toNum(rawLow, null), toNum(rawMid, null), toNum(rawHigh, null)].filter(
    (v) => v !== null && v > 0 && Number.isFinite(v),
  );
  if (nums.length < 2) return null;
  nums.sort((a, b) => a - b);
  const low = roundN(nums[0], 2);
  const high = roundN(nums[nums.length - 1], 2);
  const mid = nums.length === 3 ? roundN(nums[1], 2) : roundN((low + high) / 2, 2);
  if (!(low > 0 && high >= low)) return null;
  return { id, label, low, mid, high, note, isValuation };
}

/**
 * Builds the institutional Valuation Football Field (up to 7 ranges) + composite fair value summary.
 */
export function buildValuationFootballField(company, benchmarks, detailData = null, dcfOptions = {}) {
  const { price, sharesMln, netDebtMln } = resolveCapitalStructure(company);
  const sec = company?.sector_16 || "Inne";
  const secBench = benchmarks?.sectors?.[sec] || benchmarks?.market || {};
  const ranges = [];

  // 1. 52-Week Trading Range (from detailData.history if loaded)
  const hist = detailData?.history;
  if (Array.isArray(hist) && hist.length >= 10) {
    const slice = hist.slice(-252);
    let lo52 = Infinity;
    let hi52 = -Infinity;
    for (const row of slice) {
      const l = toNum(row.low ?? row.close, null);
      const h = toNum(row.high ?? row.close, null);
      if (l !== null && l > 0 && l < lo52) lo52 = l;
      if (h !== null && h > hi52) hi52 = h;
    }
    if (Number.isFinite(lo52) && Number.isFinite(hi52) && hi52 >= lo52) {
      const r = makeRange("range_52w", "Zakres 52W (Rynek)", lo52, (lo52 + hi52) / 2, hi52, "Min–Max z ostatnich 252 sesji", false);
      if (r) ranges.push(r);
    }
  }

  // 2. Live 2-Stage DCF Scenario Band (Bear: WACC+1.5% / g-2%, Base, Bull: WACC-1.5% / g+2%)
  const cf = resolveCashFlowBase(company, dcfOptions.baseMode || "auto");
  const wacc = toNum(dcfOptions.waccPct, 10.0);
  const termG = toNum(dcfOptions.terminalGrowthPct, 2.5);
  const years = toNum(dcfOptions.years, 5);
  const midYear = dcfOptions.midYear !== false;
  const baseG = Math.max(-10, Math.min(25, toNum(dcfOptions.baseGrowthPct, toNum(company?.rev_dcf_pro_g_pct, toNum(company?.rev_cagr_3y_pct, 6.0)))));

  if (cf.value !== null && cf.value > 0 && sharesMln && sharesMln > 0) {
    const bear = computeForwardDcfEquityPerShare({ fcfMln: cf.value, growthPct: baseG - 2.5, waccPct: wacc + 1.5, terminalGrowthPct: Math.max(1.0, termG - 0.5), years, netDebtMln, sharesMln, midYear });
    const base = computeForwardDcfEquityPerShare({ fcfMln: cf.value, growthPct: baseG, waccPct: wacc, terminalGrowthPct: termG, years, netDebtMln, sharesMln, midYear });
    const bull = computeForwardDcfEquityPerShare({ fcfMln: cf.value, growthPct: baseG + 2.5, waccPct: Math.max(termG + 1.5, wacc - 1.5), terminalGrowthPct: termG + 0.5, years, netDebtMln, sharesMln, midYear });
    const r = makeRange(
      "dcf_live",
      `DCF 2-Etapowy (${cf.label})`,
      bear.fairValue,
      base.fairValue,
      bull.fairValue,
      `WACC ${(wacc - 1.5).toFixed(1)}–${(wacc + 1.5).toFixed(1)}%, baza g=${baseG.toFixed(1)}%`,
      true,
    );
    if (r) ranges.push(r);
  }

  // 3. Hetman 3Y Scenarios (Bear / Base / Bull)
  const r3y = makeRange(
    "hetman_3y",
    "Scenariusze 3Y (Hetman)",
    company?.fv_3y_bear,
    company?.fv_3y_base,
    company?.fv_3y_bull,
    "Horyzont 3-letni Bear–Base–Bull",
    true,
  );
  if (r3y) ranges.push(r3y);

  // 4. Fair Value Pro + Margin of Safety Zone
  const rMos = makeRange(
    "fv_pro_mos",
    "Strefa FV Pro + MoS",
    company?.mos_low ?? company?.fv_std_12m,
    company?.fv_pro_12m,
    company?.mos_high ?? company?.fv_pro_tr_12m,
    "Wycena 12M Pro i pasmo marginesu bezpieczeństwa",
    true,
  );
  if (rMos) ranges.push(rMos);

  // 5. Sector P/E Multiple Band (Q25 - Median - Q75)
  const eps = toNum(company?.eps_diluted ?? company?.eps_basic, null);
  if (eps !== null && eps > 0 && secBench.pe) {
    const rPe = makeRange(
      "mult_pe",
      `Mnożnik P/E vs ${sec}`,
      eps * secBench.pe.q25,
      eps * secBench.pe.median,
      eps * secBench.pe.q75,
      `Sektor Q25–Q75: ${secBench.pe.q25}x–${secBench.pe.q75}x (med. ${secBench.pe.median}x)`,
      true,
    );
    if (rPe) ranges.push(rPe);
  }

  // 6. Sector EV/EBITDA Multiple Band (Q25 - Median - Q75)
  const ebitda = toNum(company?.ebitda_mln, null);
  if (ebitda !== null && ebitda > 0 && sharesMln && sharesMln > 0 && secBench.ev_ebitda) {
    const evLo = (ebitda * secBench.ev_ebitda.q25 - netDebtMln) / sharesMln;
    const evMd = (ebitda * secBench.ev_ebitda.median - netDebtMln) / sharesMln;
    const evHi = (ebitda * secBench.ev_ebitda.q75 - netDebtMln) / sharesMln;
    const rEv = makeRange(
      "mult_ev_ebitda",
      `EV/EBITDA vs ${sec}`,
      evLo,
      evMd,
      evHi,
      `Sektor Q25–Q75: ${secBench.ev_ebitda.q25}x–${secBench.ev_ebitda.q75}x (med. ${secBench.ev_ebitda.median}x)`,
      true,
    );
    if (rEv) ranges.push(rEv);
  }

  // 7. Sector P/B Multiple Band (critical for GPW banks & insurers)
  const bvps = toNum(company?.bvps, null);
  if (bvps !== null && bvps > 0 && secBench.pb) {
    const rPb = makeRange(
      "mult_pb",
      `Mnożnik P/B vs ${sec}`,
      bvps * secBench.pb.q25,
      bvps * secBench.pb.median,
      bvps * secBench.pb.q75,
      `Sektor Q25–Q75: ${secBench.pb.q25}x–${secBench.pb.q75}x (med. ${secBench.pb.median}x)`,
      true,
    );
    if (rPb) ranges.push(rPb);
  }

  // Consensus across active valuation methods (excluding 52W market history)
  const valRanges = ranges.filter((r) => r.isValuation);
  const lows = valRanges.map((r) => r.low).sort((a, b) => a - b);
  const mids = valRanges.map((r) => r.mid).sort((a, b) => a - b);
  const highs = valRanges.map((r) => r.high).sort((a, b) => a - b);

  const consensusLow = lows.length ? roundN(quantileSorted(lows, 0.5), 2) : null;
  const consensusMid = mids.length ? roundN(quantileSorted(mids, 0.5), 2) : null;
  const consensusHigh = highs.length ? roundN(quantileSorted(highs, 0.5), 2) : null;
  const consensusUpsidePct = consensusMid !== null && price && price > 0
    ? roundN(((consensusMid - price) / price) * 100, 2)
    : null;

  return {
    ticker: company?.ticker || "",
    price,
    sector: sec,
    ranges,
    consensus: {
      modelCount: valRanges.length,
      low: consensusLow,
      mid: consensusMid,
      high: consensusHigh,
      upsidePct: consensusUpsidePct,
    },
  };
}

// ==============================================================================
// 3. BROWSER UI CONTROLLER FOR stocks.html (ECharts 5.5.1)
// ==============================================================================

function el(id) {
  return document.getElementById(id);
}

function fmtSigned(val, suffix = "%") {
  const n = toNum(val, null);
  if (n === null) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}${suffix}`;
}

export function mountUltraValuationLab() {
  const root = el("ultra-valuation-lab");
  if (!root || root.dataset.mounted === "1") return;
  root.dataset.mounted = "1";

  let companies = [];
  let benchmarks = null;
  let selectedCompany = null;
  const detailCache = new Map();
  let ffChart = null;
  let rdcfChart = null;
  const collapseBody = el("val-collapsible-body");
  const collapseBtn = el("val-toggle-collapse");

  function setLabExpanded(expanded) {
    if (collapseBody) collapseBody.hidden = !expanded;
    if (collapseBtn) collapseBtn.textContent = expanded ? "Zwi? panel wycen" : "Rozwi? panel wycen";
    if (expanded) {
      setTimeout(() => {
        if (ffChart && !ffChart.isDisposed()) ffChart.resize();
        if (rdcfChart && !rdcfChart.isDisposed()) rdcfChart.resize();
        renderSelectedCompany();
      }, 40);
    }
  }

  // HETMAN_DEFAULT_OPEN_FINANCES
  if (collapseBody) collapseBody.hidden = false;
  if (collapseBtn) collapseBtn.textContent = "Zwiń panel wycen";
  collapseBtn?.addEventListener("click", () => {
    setLabExpanded(Boolean(collapseBody?.hidden));
  });
  // Resize ECharts po przelaczeniu na Karta spolki -> Finanse
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest('[data-company-subtab="finances"], [data-tab="company"]');
    if (t) {
      setTimeout(() => {
        if (ffChart && !ffChart.isDisposed()) ffChart.resize();
        if (rdcfChart && !rdcfChart.isDisposed()) rdcfChart.resize();
      }, 80);
    }
  });
  const finPanelEl = document.getElementById("company-panel-finances");
  if (finPanelEl && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => {
      if (!finPanelEl.hidden) {
        setTimeout(() => {
          if (ffChart && !ffChart.isDisposed()) ffChart.resize();
          if (rdcfChart && !rdcfChart.isDisposed()) rdcfChart.resize();
        }, 60);
      }
    }).observe(finPanelEl, { attributes: true, attributeFilter: ["hidden", "class"] });
  }
  if (new URLSearchParams(window.location.search).get("ticker") || window.location.hash === "#valuation") {
    setLabExpanded(true);
  }

  function ensureChart(hostId, currentInst) {
    const host = el(hostId);
    if (!host || !window.echarts) return null;
    if (currentInst && !currentInst.isDisposed()) return currentInst;
    return window.echarts.init(host, null, { renderer: "canvas" });
  }

  async function loadDetail(company) {
    if (!company?.detail_file) return null;
    const key = company.ticker;
    if (detailCache.has(key)) return detailCache.get(key);
    try {
      const url = company.detail_file.startsWith("data/") ? company.detail_file : `data/${company.detail_file}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      detailCache.set(key, data);
      return data;
    } catch (_err) {
      return null;
    }
  }

  function populateSelect(filterText = "") {
    const sel = el("val-ticker-select");
    if (!sel) return;
    const q = String(filterText || "").trim().toLowerCase();
    const list = q
      ? companies.filter(
        (c) =>
          String(c.ticker || "").toLowerCase().includes(q)
          || String(c.name || "").toLowerCase().includes(q)
          || String(c.sector_16 || "").toLowerCase().includes(q),
      )
      : companies;

    const prev = selectedCompany?.ticker || sel.value;
    sel.innerHTML = list
      .map((c) => `<option value="${c.ticker}">${c.ticker} — ${c.name} (${c.sector_16 || "GPW"})</option>`)
      .join("");

    if (prev && list.some((c) => c.ticker === prev)) {
      sel.value = prev;
    } else if (list.length) {
      sel.value = list[0].ticker;
      selectedCompany = list[0];
    }
  }

  function renderFootballChart(ff) {
    ffChart = ensureChart("val-football-chart", ffChart);
    if (!ffChart) return;

    const validRanges = ff.ranges.slice().reverse();
    if (!validRanges.length) {
      ffChart.clear();
      return;
    }

    const labels = validRanges.map((r) => r.label);
    const bases = validRanges.map((r) => r.low);
    const spans = validRanges.map((r) => roundN(Math.max(0.01, r.high - r.low), 2));
    const mids = validRanges.map((r) => r.mid);
    const maxVal = Math.max(
      ff.price || 0,
      ...validRanges.map((r) => r.high),
    );

    ffChart.setOption({
      backgroundColor: "#090f1c",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter(params) {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = validRanges[idx];
          if (!r) return "";
          return `<b>${r.label}</b><br/>Min: ${r.low.toFixed(2)} zł<br/>Mediana/Base: <b>${r.mid.toFixed(2)} zł</b><br/>Max: ${r.high.toFixed(2)} zł<br/><span style="color:#94a3b8">${r.note}</span>`;
        },
      },
      grid: { left: 165, right: 28, top: 28, bottom: 32 },
      xAxis: {
        type: "value",
        name: "PLN",
        min: 0,
        max: roundN(maxVal * 1.12, 2),
        axisLabel: { color: "#94a3b8", fontSize: 11 },
        splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } },
      },
      yAxis: {
        type: "category",
        data: labels,
        axisLabel: { color: "#e2e8f0", fontSize: 11 },
        axisLine: { lineStyle: { color: "rgba(148,163,184,0.25)" } },
      },
      series: [
        {
          name: "Base",
          type: "bar",
          stack: "ff",
          silent: true,
          itemStyle: { color: "transparent" },
          data: bases,
        },
        {
          name: "Zakres wyceny",
          type: "bar",
          stack: "ff",
          barWidth: 18,
          data: spans.map((v, idx) => ({
            value: v,
            itemStyle: {
              color: validRanges[idx].isValuation ? "rgba(56, 189, 248, 0.52)" : "rgba(148, 163, 184, 0.38)",
              borderColor: validRanges[idx].isValuation ? "#38bdf8" : "#94a3b8",
              borderWidth: 1,
              borderRadius: 4,
            },
          })),
          markLine: ff.price
            ? {
              symbol: ["none", "none"],
              silent: true,
              lineStyle: { color: "#f59e0b", width: 2, type: "dashed" },
              label: { formatter: `Kurs ${ff.price.toFixed(2)}`, color: "#fcd34d", fontWeight: "bold", position: "insideEndTop" },
              data: [{ xAxis: ff.price }],
            }
            : undefined,
        },
        {
          name: "Mediana / Base",
          type: "scatter",
          symbol: "diamond",
          symbolSize: 10,
          itemStyle: { color: "#34d399", borderColor: "#064e3b", borderWidth: 1 },
          data: mids,
        },
      ],
    }, true);
  }

  function renderReverseDcfCurve(company, cf, cap, rdcf, opts) {
    rdcfChart = ensureChart("val-rdcf-curve-chart", rdcfChart);
    if (!rdcfChart) return;

    if (!cf.value || cf.value <= 0 || !cap.sharesMln || cap.sharesMln <= 0) {
      rdcfChart.setOption({
        backgroundColor: "#090f1c",
        title: {
          text: `Brak dodatniego FCF dla ${company.ticker} — użyj mnożników P/B i P/E na wykresie obok`,
          left: "center",
          top: "middle",
          textStyle: { color: "#94a3b8", fontSize: 13 },
        },
      }, true);
      return;
    }

    const xs = [];
    const ys = [];
    for (let g = -15; g <= 35; g += 2.5) {
      const res = computeForwardDcfEquityPerShare({
        fcfMln: cf.value,
        growthPct: g,
        waccPct: opts.waccPct,
        terminalGrowthPct: opts.terminalGrowthPct,
        years: opts.years,
        netDebtMln: cap.netDebtMln,
        sharesMln: cap.sharesMln,
        midYear: opts.midYear,
      });
      xs.push(g);
      ys.push(res.valid ? roundN(Math.max(0, res.fairValue), 2) : null);
    }

    const markLines = [];
    if (cap.price) {
      markLines.push({
        yAxis: cap.price,
        lineStyle: { color: "#f59e0b", width: 2, type: "dashed" },
        label: { formatter: `Kurs ${cap.price.toFixed(2)} zł`, color: "#fcd34d" },
      });
    }
    if (rdcf.converged && rdcf.impliedGrowthPct >= -15 && rdcf.impliedGrowthPct <= 35) {
      markLines.push({
        xAxis: rdcf.impliedGrowthPct,
        lineStyle: { color: "#38bdf8", width: 2 },
        label: { formatter: `Rynek: ${rdcf.impliedGrowthPct.toFixed(1)}%`, color: "#7dd3fc" },
      });
    }
    const histG = toNum(company.rev_cagr_3y_pct, null);
    if (histG !== null && histG >= -15 && histG <= 35) {
      markLines.push({
        xAxis: roundN(histG, 1),
        lineStyle: { color: "#34d399", width: 1.5, type: "dotted" },
        label: { formatter: `3Y Hist: ${histG.toFixed(1)}%`, color: "#6ee7b7", position: "insideStartTop" },
      });
    }

    rdcfChart.setOption({
      backgroundColor: "#090f1c",
      tooltip: {
        trigger: "axis",
        formatter(params) {
          const p = params?.[0];
          if (!p) return "";
          return `CAGR FCF: <b>${p.value[0]}%</b><br/>Wartość godziwa: <b>${Number(p.value[1]).toFixed(2)} zł</b>`;
        },
      },
      grid: { left: 58, right: 24, top: 32, bottom: 38 },
      xAxis: {
        type: "value",
        name: "CAGR FCF (%)",
        nameLocation: "middle",
        nameGap: 24,
        min: -15,
        max: 35,
        axisLabel: { color: "#94a3b8", formatter: "{value}%" },
        splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } },
      },
      yAxis: {
        type: "value",
        name: "PLN",
        axisLabel: { color: "#94a3b8" },
        splitLine: { lineStyle: { color: "rgba(148,163,184,0.12)" } },
      },
      series: [
        {
          name: "Wartość DCF",
          type: "line",
          smooth: true,
          showSymbol: false,
          lineStyle: { color: "#38bdf8", width: 2.5 },
          areaStyle: { color: "rgba(56, 189, 248, 0.12)" },
          data: xs.map((x, idx) => [x, ys[idx]]),
          markLine: { symbol: ["none", "none"], silent: true, data: markLines },
        },
      ],
    }, true);
  }

  function renderSensitivityTable(grid, histG) {
    const thead = el("val-sens-head");
    const tbody = el("val-sens-body");
    if (!thead || !tbody) return;

    thead.innerHTML = `<tr><th>WACC \\ g∞</th>${grid.termSteps.map((tg) => `<th>g∞ = ${tg.toFixed(1)}%</th>`).join("")}</tr>`;
    tbody.innerHTML = grid.matrix
      .map((row, rIdx) => {
        const w = grid.waccSteps[rIdx];
        const cells = row
          .map((cell, cIdx) => {
            const centerCls = rIdx === 2 && cIdx === 2 ? " is-center" : "";
            if (cell.impliedG === null) return `<td class="${centerCls}">—</td>`;
            let tone = "is-fair";
            if (histG !== null) {
              if (cell.impliedG <= histG - 3) tone = "is-cheap";
              else if (cell.impliedG >= histG + 5) tone = "is-rich";
            } else if (cell.impliedG <= 5) {
              tone = "is-cheap";
            } else if (cell.impliedG >= 15) {
              tone = "is-rich";
            }
            const prefix = cell.status === "BELOW_MIN" ? "<" : cell.status === "ABOVE_MAX" ? ">" : "";
            return `<td class="${tone}${centerCls}">${prefix}${cell.impliedG.toFixed(1)}%</td>`;
          })
          .join("");
        return `<tr><td><b>WACC ${w.toFixed(1)}%</b></td>${cells}</tr>`;
      })
      .join("");
  }

  async function renderSelectedCompany() {
    if (!selectedCompany) return;
    const c = selectedCompany;
    const detail = await loadDetail(c);

    const waccPct = Math.max(5.0, Math.min(20.0, toNum(el("val-wacc")?.value, 10.0)));
    const terminalGrowthPct = Math.max(0.5, Math.min(6.0, toNum(el("val-term-g")?.value, 2.5)));
    const years = Math.max(3, Math.min(10, Math.round(toNum(el("val-years")?.value, 5))));
    const baseMode = el("val-cf-base")?.value || "auto";
    const midYear = Boolean(el("val-midyear")?.checked ?? true);

    const cap = resolveCapitalStructure(c);
    const cf = resolveCashFlowBase(c, baseMode);
    const histG = toNum(c.rev_cagr_3y_pct ?? c.rev_dcf_pro_g_pct, null);

    const rdcf = solveReverseDcfImpliedGrowth({
      price: cap.price,
      fcfMln: cf.value,
      waccPct,
      terminalGrowthPct,
      years,
      netDebtMln: cap.netDebtMln,
      sharesMln: cap.sharesMln,
      midYear,
      historicalGrowthPct: histG,
    });

    const ff = buildValuationFootballField(c, benchmarks, detail, {
      waccPct,
      terminalGrowthPct,
      years,
      baseMode,
      midYear,
    });

    const grid = buildReverseDcfSensitivityGrid({
      price: cap.price,
      fcfMln: cf.value,
      waccPct,
      terminalGrowthPct,
      years,
      netDebtMln: cap.netDebtMln,
      sharesMln: cap.sharesMln,
      midYear,
    });

    const statusEl = el("val-status-bar");
    if (statusEl) {
      const cfStr = cf.value !== null ? `${cf.label}: ${cf.value.toFixed(1)} mln zł` : "Brak dodatniego FCF (spółka finansowa / ujemny FCF)";
      statusEl.textContent = `${c.ticker} (${c.name}) | Sektor: ${c.sector_16 || "GPW"} | Kurs: ${cap.price ? cap.price.toFixed(2) : "—"} zł | ${cfStr} | Aktywne modele na boisku: ${ff.ranges.length}`;
    }

    const kpiHost = el("val-kpi-grid");
    if (kpiHost) {
      const cons = ff.consensus;
      const impliedTxt = rdcf.impliedGrowthPct !== null
        ? `${rdcf.status === "BELOW_MIN" ? "<" : rdcf.status === "ABOVE_MAX" ? ">" : ""}${rdcf.impliedGrowthPct.toFixed(1)}% / rok`
        : "N/D (P/B / P/E)";
      const histTxt = histG !== null ? `${histG.toFixed(1)}%` : "—";
      const spreadTxt = rdcf.spreadVsHistoryPp !== null ? ` (spread ${rdcf.spreadVsHistoryPp >= 0 ? "+" : ""}${rdcf.spreadVsHistoryPp.toFixed(1)} pp)` : "";
      const fvPro = toNum(c.fv_pro_12m, null);
      const upPro = toNum(c.upside_pro_pct, null);
      const fScore = toNum(c.piotroski_f_score, null);
      const roic = toNum(c.roic_pct, null);

      const cards = [
        ["Mediana Football Field", cons.mid !== null ? `${cons.mid.toFixed(2)} zł (${fmtSigned(cons.upsidePct)})` : "—", cons.upsidePct >= 0 ? "is-pos" : "is-neg"],
        [`Implikowany CAGR (${years}Y)`, impliedTxt, rdcf.spreadVsHistoryPp !== null && rdcf.spreadVsHistoryPp <= 0 ? "is-pos" : ""],
        ["Wzrost hist. 3Y + Spread", `${histTxt}${spreadTxt}`, ""],
        ["FV Pro 12M (Hetman)", fvPro !== null ? `${fvPro.toFixed(2)} zł (${fmtSigned(upPro)})` : "—", upPro >= 0 ? "is-pos" : "is-neg"],
        ["Jakość (Piotroski / ROIC)", `${fScore !== null ? `${fScore}/9` : "—"} | ${roic !== null ? `${roic.toFixed(1)}%` : "—"}`, ""],
        ["Werdykt oczekiwań", rdcf.verdict, rdcf.verdict.includes("NIEDOWARTOŚCIOWANE") || rdcf.verdict.includes("DYSKONTO") ? "is-pos" : rdcf.verdict.includes("EKSTREMALNE OCZEKIWANIA") ? "is-neg" : ""],
      ];
      kpiHost.innerHTML = cards
        .map(([lbl, val, cls]) => `<div class="ultra-kpi-card"><div class="ultra-kpi-label">${lbl}</div><div class="ultra-kpi-val ${cls}">${val}</div></div>`)
        .join("");
    }

    renderFootballChart(ff);
    renderReverseDcfCurve(c, cf, cap, rdcf, { waccPct, terminalGrowthPct, years, midYear });
    renderSensitivityTable(grid, histG);
  }

  el("val-ticker-filter")?.addEventListener("input", (ev) => {
    populateSelect(ev.target.value);
    renderSelectedCompany();
  });
  el("val-ticker-select")?.addEventListener("change", (ev) => {
    const found = companies.find((c) => c.ticker === ev.target.value);
    if (found) {
      selectedCompany = found;
      renderSelectedCompany();
    }
  });
  for (const id of ["val-wacc", "val-term-g", "val-years", "val-cf-base", "val-midyear"]) {
    el(id)?.addEventListener("change", renderSelectedCompany);
  }
  el("val-run-btn")?.addEventListener("click", renderSelectedCompany);

  window.addEventListener("resize", () => {
    if (ffChart && !ffChart.isDisposed()) ffChart.resize();
    if (rdcfChart && !rdcfChart.isDisposed()) rdcfChart.resize();
  });

  // Bootstrap from stocks_bundle.json
  fetch("data/stocks_bundle.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((bundle) => {
      if (!bundle || !Array.isArray(bundle.companies) || !bundle.companies.length) return;
      companies = bundle.companies.slice().sort((a, b) => String(a.ticker).localeCompare(String(b.ticker)));
      benchmarks = computeSectorBenchmarks(companies);

      const urlTicker = new URLSearchParams(window.location.search).get("ticker")?.toUpperCase();
      selectedCompany =
        (urlTicker && companies.find((c) => String(c.ticker).toUpperCase() === urlTicker))
        || companies.find((c) => c.ticker === "ALE")
        || companies.find((c) => toNum(c.fcf_ttm_mln, 0) > 0)
        || companies[0];

      populateSelect("");
      const sel = el("val-ticker-select");
      if (sel && selectedCompany) sel.value = selectedCompany.ticker;
      renderSelectedCompany();
    })
    .catch(() => {
      const statusEl = el("val-status-bar");
      if (statusEl) statusEl.textContent = "Nie udało się wczytać danych wycen z data/stocks_bundle.json.";
    });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountUltraValuationLab());
  } else {
    mountUltraValuationLab();
  }
}
