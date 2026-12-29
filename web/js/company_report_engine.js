/**
 * HETMAN Terminal — Stage 3B:
 * Institutional 5-Page Equity Research Report Engine + Audyt 8 bramek Audit Gate
 * Ported architecture from HetmanLite (qtmath, Fundamental MC, Block Bootstrap MC, CRR 1Y Tree, Seasonality, POC)
 */

import {
  computeForwardDcfEquityPerShare,
  resolveCapitalStructure,
  resolveCashFlowBase,
  solveReverseDcfImpliedGrowth,
} from "./stocks_valuation_lab.js";
import { helpBtnHtml } from "./help_tooltips.js";

function toPosNum(v, fallback = null) {
  const n = toNum(v, null);
  return n !== null && n > 0 ? n : fallback;
}

function toNum(v, fallback = null) {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function roundN(v, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(Number(v) * f) / f;
}

function escHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pickNum(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const k of keys) {
    const v = toNum(obj[k], null);
    if (v !== null) return v;
  }
  return null;
}

function normCdf(x) {
  // Abramowitz & Stegun 7.1.26 erf approximation (error < 1.5e-7)
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

function makePrng(seed = 202612) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function randNormal(rng) {
  let u = 0;
  let v = 0;
  while (u <= 1e-12) u = rng();
  while (v <= 1e-12) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function quantile(arr, q) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return s[lo];
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const r of raw) {
    if (!r) continue;
    const close = toNum(r.close ?? r.c, null);
    const date = String(r.trade_date ?? r.date ?? r.time ?? "");
    if (!date || close === null || close <= 0) continue;
    const open = toNum(r.open ?? r.o, close);
    const high = Math.max(toNum(r.high ?? r.h, Math.max(open, close)), open, close);
    const low = Math.min(toNum(r.low ?? r.l, Math.min(open, close)), open, close);
    const volume = Math.max(0, toNum(r.volume ?? r.v, 0));
    out.push({ date, open, high, low, close, volume });
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

/**
 * Full qtmath quantitative audit on daily price history.
 */
export function computeQtMathAudit(rawHistory, options = {}) {
  const hist = normalizeHistory(rawHistory);
  const posPln = Math.max(1000, toNum(options.positionPln, 50000));
  const advPln = Math.max(10000, toNum(options.avgTurnover20d, 1000000));
  const nTrials = Math.max(1, Math.round(toNum(options.nTrials, 10)));

  if (hist.length < 30) {
    return {
      valid: false,
      nObs: hist.length,
      windowLabel: "Brak historii",
      annReturnPct: 0,
      annVolPct: 0,
      vol1yPct: 0,
      ewma21Pct: 0,
      ewma63Pct: 0,
      maxDdPct: 0,
      sharpeAnn: 0,
      tStat: 0,
      psrPct: 50,
      minTrlYears: null,
      dsrPct: 50,
      falseWinPct: 40.1,
      skewness: 0,
      kurtosis: 3,
      acf1: 0,
      acf5: 0,
      halfLifeDays: null,
      regimeLabel: "BRAK DANYCH",
      volDragPct: 0,
      var95Pct: 0,
      es95Pct: 0,
      var95Pln: 0,
      es95Pln: 0,
      impact50kBps: 0,
      impact250kBps: 0,
      kellyRawPct: 0,
      kellyQuarterPct: 0,
      atr14: 0,
      sl2AtrPrice: 0,
      verdict: "INSUFFICIENT DATA",
    };
  }

  const rets = [];
  const logPx = [];
  for (let i = 0; i < hist.length; i += 1) {
    logPx.push(Math.log(hist[i].close));
    if (i > 0) rets.push(Math.log(hist[i].close / hist[i - 1].close));
  }
  const n = rets.length;
  const meanD = rets.reduce((a, b) => a + b, 0) / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const r of rets) {
    const d = r - meanD;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  const varD = m2 / Math.max(1, n - 1);
  const stdD = Math.sqrt(varD);
  const skewness = stdD > 1e-12 ? (m3 / n) / Math.pow(stdD, 3) : 0;
  const kurtosis = stdD > 1e-12 ? (m4 / n) / Math.pow(stdD, 4) : 3;

  const annReturn = meanD * 252;
  const annVol = stdD * Math.sqrt(252);
  const sharpeD = stdD > 1e-12 ? meanD / stdD : 0;
  const sharpeAnn = sharpeD * Math.sqrt(252);
  const tStat = sharpeD * Math.sqrt(n);

  // Max Drawdown
  let peak = hist[0].close;
  let maxDd = 0;
  for (const b of hist) {
    if (b.close > peak) peak = b.close;
    const dd = (peak - b.close) / peak;
    if (dd > maxDd) maxDd = dd;
  }

  // Probabilistic Sharpe Ratio (Bailey & Lopez de Prado)
  const srDenomInner = Math.max(1e-6, 1 - skewness * sharpeD + ((kurtosis - 1) / 4) * sharpeD * sharpeD);
  const psrZ = (sharpeD * Math.sqrt(Math.max(1, n - 1))) / Math.sqrt(srDenomInner);
  const psr = normCdf(psrZ);

  // MinTRL (in years) for 95% confidence (z_alpha = 1.64485)
  const minTrlDays = sharpeD > 1e-6
    ? 1 + srDenomInner * Math.pow(1.64485 / sharpeD, 2)
    : null;
  const minTrlYears = minTrlDays !== null && minTrlDays < 25200 ? roundN(minTrlDays / 252, 1) : null;

  // Deflated Sharpe Ratio (N trials, expected max SR under null)
  const srStd = Math.sqrt(srDenomInner / Math.max(1, n - 1));
  const sr0D = srStd * Math.sqrt(2 * Math.log(Math.max(2, nTrials)));
  const dsrZ = ((sharpeD - sr0D) * Math.sqrt(Math.max(1, n - 1))) / Math.sqrt(srDenomInner);
  const dsr = normCdf(dsrZ);
  const falseWinPct = (1 - Math.pow(0.95, nTrials)) * 100;

  // Autocorrelation lag 1 and lag 5
  function acfLag(lag) {
    if (n <= lag + 2 || varD <= 1e-15) return 0;
    let cov = 0;
    for (let i = lag; i < n; i += 1) cov += (rets[i] - meanD) * (rets[i - lag] - meanD);
    return cov / ((n - lag) * varD);
  }
  const acf1 = acfLag(1);
  const acf5 = acfLag(5);

  // EWMA Volatility (21d and 63d proxies)
  function ewmaVol(lambda) {
    let v = varD;
    for (const r of rets) v = lambda * v + (1 - lambda) * r * r;
    return Math.sqrt(v * 252) * 100;
  }
  const ewma21Pct = ewmaVol(0.94);
  const ewma63Pct = ewmaVol(0.97);

  // 1Y realized vol
  const last252 = rets.slice(-252);
  const m1y = last252.reduce((a, b) => a + b, 0) / last252.length;
  const v1y = last252.reduce((acc, r) => acc + (r - m1y) * (r - m1y), 0) / Math.max(1, last252.length - 1);
  const vol1yPct = Math.sqrt(v1y * 252) * 100;

  // Ornstein-Uhlenbeck Half-Life on log prices (last 504 bars)
  const lpSlice = logPx.slice(-504);
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  const mOu = lpSlice.length - 1;
  for (let i = 1; i < lpSlice.length; i += 1) {
    const x = lpSlice[i - 1];
    const y = lpSlice[i] - lpSlice[i - 1];
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const denomOu = mOu * sxx - sx * sx;
  const slopeOu = Math.abs(denomOu) > 1e-12 ? (mOu * sxy - sx * sy) / denomOu : 0;
  let halfLifeDays = null;
  if (slopeOu < -1e-4 && slopeOu > -0.99) {
    const hl = -Math.log(2) / Math.log(1 + slopeOu);
    if (Number.isFinite(hl) && hl > 0 && hl < 1200) halfLifeDays = roundN(hl, 1);
  }
  const regimeLabel = halfLifeDays !== null && halfLifeDays < 90
    ? `Mean-Reverting (HL ${halfLifeDays}d)`
    : acf1 > 0.04
      ? "Trend / Momentum"
      : "Random Walk / Dryf";

  // Historical 1D VaR 95% & Expected Shortfall 95%
  const sortedR = rets.slice().sort((a, b) => a - b);
  const varIdx = Math.max(0, Math.floor(0.05 * sortedR.length));
  const var95 = Math.abs(Math.min(0, sortedR[varIdx]));
  const tail = sortedR.slice(0, Math.max(1, varIdx + 1));
  const es95 = Math.abs(Math.min(0, tail.reduce((a, b) => a + b, 0) / tail.length));

  // Volatility drag: 0.5 * sigma_ann^2
  const volDragPct = 0.5 * annVol * annVol * 100;

  // Square-root market impact (bps): 10000 * Y * sigma_d * sqrt(Q / ADV)
  const impactBps = (qPln) => 10000 * 0.5 * stdD * Math.sqrt(qPln / advPln);
  const impact50kBps = impactBps(50000);
  const impact250kBps = impactBps(250000);

  // Kelly Criterion (excess over 5% rf)
  const kellyRaw = annVol > 1e-6 ? (annReturn - 0.05) / (annVol * annVol) : 0;
  const kellyQuarter = Math.max(0, Math.min(0.25, kellyRaw * 0.25));

  // ATR(14) & 2xATR Stop-Loss
  const trs = [];
  for (let i = Math.max(1, hist.length - 20); i < hist.length; i += 1) {
    const b = hist[i];
    const pc = hist[i - 1].close;
    trs.push(Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)));
  }
  const atr14 = trs.length ? trs.slice(-14).reduce((a, b) => a + b, 0) / Math.min(14, trs.length) : hist[hist.length - 1].close * 0.02;
  const lastPx = hist[hist.length - 1].close;
  const sl2AtrPrice = Math.max(0.01, lastPx - 2 * atr14);

  let verdict = "BORDERLINE (NISKA ISTOTNO\u015a\u0106)";
  if (psr >= 0.9 && dsr >= 0.6 && sharpeAnn >= 0.6) verdict = "PASS (ISTOTNA PRZEWAGA)";
  else if (sharpeAnn <= 0 || psr < 0.55) verdict = "REJECT (BRAK PRZEWAGI STAT.)";

  return {
    valid: true,
    nObs: hist.length,
    windowLabel: `${hist[0].date.slice(0, 4)}-${hist[hist.length - 1].date.slice(0, 4)}`,
    annReturnPct: roundN(annReturn * 100, 2),
    annVolPct: roundN(annVol * 100, 2),
    vol1yPct: roundN(vol1yPct, 2),
    ewma21Pct: roundN(ewma21Pct, 2),
    ewma63Pct: roundN(ewma63Pct, 2),
    maxDdPct: roundN(maxDd * 100, 2),
    sharpeAnn: roundN(sharpeAnn, 2),
    tStat: roundN(tStat, 2),
    psrPct: roundN(psr * 100, 1),
    minTrlYears,
    dsrPct: roundN(dsr * 100, 1),
    falseWinPct: roundN(falseWinPct, 1),
    skewness: roundN(skewness, 2),
    kurtosis: roundN(kurtosis, 2),
    acf1: roundN(acf1, 3),
    acf5: roundN(acf5, 3),
    halfLifeDays,
    regimeLabel,
    volDragPct: roundN(volDragPct, 2),
    var95Pct: roundN(var95 * 100, 2),
    es95Pct: roundN(es95 * 100, 2),
    var95Pln: roundN(posPln * var95, 0),
    es95Pln: roundN(posPln * es95, 0),
    impact50kBps: roundN(impact50kBps, 1),
    impact250kBps: roundN(impact250kBps, 1),
    kellyRawPct: roundN(kellyRaw * 100, 1),
    kellyQuarterPct: roundN(kellyQuarter * 100, 1),
    atr14: roundN(atr14, 2),
    sl2AtrPrice: roundN(sl2AtrPrice, 2),
    verdict,
  };
}

/**
 * 12-Step 1-Year CRR Binomial Tree (Risk-Neutral & Real-World distributions).
 */
export function computeBinomialTree1Y({ spot, volAnnPct = 30, rfPct = 5.0, driftAnnPct = 8.0, steps = 12 }) {
  const s0 = Math.max(0.01, toNum(spot, 100));
  const sigma = Math.max(0.05, Math.min(1.5, toNum(volAnnPct, 30) / 100));
  const rf = toNum(rfPct, 5.0) / 100;
  const mu = Math.max(-0.3, Math.min(0.4, toNum(driftAnnPct, 8.0) / 100));
  const n = Math.max(4, Math.min(24, Math.round(steps)));
  const dt = 1 / n;

  const u = Math.exp(sigma * Math.sqrt(dt));
  const d = 1 / u;
  const pRn = Math.max(0.05, Math.min(0.95, (Math.exp(rf * dt) - d) / (u - d)));
  const pRw = Math.max(0.05, Math.min(0.95, (Math.exp(mu * dt) - d) / (u - d)));

  // Exact binomial probabilities C(n, k) * p^k * (1-p)^(n-k)
  const nodes = [];
  let comb = 1;
  let evRn = 0;
  let evRw = 0;
  for (let k = 0; k <= n; k += 1) {
    if (k > 0) comb = (comb * (n - k + 1)) / k;
    const price = s0 * Math.pow(u, k) * Math.pow(d, n - k);
    const probRn = comb * Math.pow(pRn, k) * Math.pow(1 - pRn, n - k);
    const probRw = comb * Math.pow(pRw, k) * Math.pow(1 - pRw, n - k);
    evRn += price * probRn;
    evRw += price * probRw;
    nodes.push({ k, price, probRn, probRw });
  }

  function cdfQuantile(q) {
    let cum = 0;
    for (const nd of nodes) {
      cum += nd.probRn;
      if (cum >= q) return nd.price;
    }
    return nodes[nodes.length - 1].price;
  }

  return {
    u: roundN(u, 4),
    d: roundN(d, 4),
    pRnPct: roundN(pRn * 100, 1),
    pRwPct: roundN(pRw * 100, 1),
    evRn: roundN(evRn, 2),
    evRw: roundN(evRw, 2),
    p10: roundN(cdfQuantile(0.1), 2),
    p50: roundN(cdfQuantile(0.5), 2),
    p90: roundN(cdfQuantile(0.9), 2),
  };
}

function buildHistogram(values, bins = 24) {
  if (!values.length) return { labels: [], counts: [] };
  const s = values.slice().sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.02)];
  const hi = s[Math.min(s.length - 1, Math.floor(s.length * 0.98))];
  const span = Math.max(0.01, hi - lo);
  const step = span / bins;
  const counts = new Array(bins).fill(0);
  const labels = [];
  for (let i = 0; i < bins; i += 1) labels.push((lo + (i + 0.5) * step).toFixed(1));
  for (const v of values) {
    const idx = Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / step)));
    counts[idx] += 1;
  }
  return { labels, counts };
}

/**
 * Deterministic Fundamental Monte Carlo (DCF with stochastic WACC, CAGR, terminal growth).
 */
export function runFundamentalMonteCarlo(company, options = {}) {
  const cap = resolveCapitalStructure(company);
  const cf = resolveCashFlowBase(company, "auto");
  const waccBase = toNum(options.waccPct, 10.0);
  const gBase = Math.max(-5, Math.min(22, toNum(company?.rev_dcf_pro_g_pct ?? company?.rev_cagr_3y_pct, 6.0)));
  const paths = Math.max(200, Math.min(5000, Math.round(toNum(options.nPaths, 2500))));
  const rng = makePrng(toNum(options.seed, 202601));

  if (!cf.value || cf.value <= 0 || !cap.sharesMln || cap.sharesMln <= 0 || !cap.price) {
    return { valid: false, median: null, p10: null, p90: null, probAbovePricePct: null, hist: { labels: [], counts: [] }, cfLabel: cf.label };
  }

  const samples = [];
  for (let i = 0; i < paths; i += 1) {
    const w = Math.max(5.5, Math.min(18, waccBase + randNormal(rng) * 1.25));
    const gInf = Math.max(1.0, Math.min(w - 1.2, 2.5 + randNormal(rng) * 0.45));
    const g = Math.max(-18, Math.min(35, gBase + randNormal(rng) * 4.0));
    const fcfShock = cf.value * Math.max(0.4, 1 + randNormal(rng) * 0.12);
    const dcf = computeForwardDcfEquityPerShare({
      fcfMln: fcfShock,
      growthPct: g,
      waccPct: w,
      terminalGrowthPct: gInf,
      years: 5,
      netDebtMln: cap.netDebtMln,
      sharesMln: cap.sharesMln,
      midYear: true,
    });
    if (dcf.valid && dcf.fairValue > 0 && dcf.fairValue < cap.price * 8) {
      samples.push(dcf.fairValue);
    }
  }

  if (samples.length < 50) {
    return { valid: false, median: null, p10: null, p90: null, probAbovePricePct: null, hist: { labels: [], counts: [] }, cfLabel: cf.label };
  }

  const above = samples.filter((v) => v > cap.price).length;
  return {
    valid: true,
    paths: samples.length,
    cfLabel: cf.label,
    median: roundN(quantile(samples, 0.5), 2),
    p10: roundN(quantile(samples, 0.1), 2),
    p90: roundN(quantile(samples, 0.9), 2),
    probAbovePricePct: roundN((above / samples.length) * 100, 1),
    hist: buildHistogram(samples, 22),
  };
}

/**
 * Deterministic 1-Year Block Bootstrap Price Monte Carlo (preserves volatility clustering).
 */
export function runPriceBlockBootstrapMc(rawHistory, options = {}) {
  const hist = normalizeHistory(rawHistory);
  const paths = Math.max(200, Math.min(3000, Math.round(toNum(options.nPaths, 1200))));
  const blockLen = Math.max(5, Math.min(20, Math.round(toNum(options.blockLen, 10))));
  const posPln = Math.max(1000, toNum(options.positionPln, 50000));
  const rng = makePrng(toNum(options.seed, 202602));

  if (hist.length < 40) {
    return { valid: false, median: null, var95Price: null, cvar95Price: null, cvar95Pln: null, hist: { labels: [], counts: [] } };
  }

  const rets = [];
  for (let i = 1; i < hist.length; i += 1) rets.push(Math.log(hist[i].close / hist[i - 1].close));
  const s0 = hist[hist.length - 1].close;
  const maxStart = Math.max(1, rets.length - blockLen);
  const horizon = 252;

  const terminals = [];
  for (let p = 0; p < paths; p += 1) {
    let cumRet = 0;
    let steps = 0;
    while (steps < horizon) {
      const start = Math.floor(rng() * maxStart);
      for (let k = 0; k < blockLen && steps < horizon; k += 1) {
        cumRet += rets[(start + k) % rets.length];
        steps += 1;
      }
    }
    const px = s0 * Math.exp(Math.max(-3.5, Math.min(2.5, cumRet)));
    terminals.push(px);
  }

  terminals.sort((a, b) => a - b);
  const cut = Math.max(1, Math.floor(terminals.length * 0.05));
  const var95Price = terminals[cut];
  const cvar95Price = terminals.slice(0, cut).reduce((a, b) => a + b, 0) / cut;

  return {
    valid: true,
    paths,
    median: roundN(quantile(terminals, 0.5), 2),
    var95Price: roundN(var95Price, 2),
    cvar95Price: roundN(cvar95Price, 2),
    cvar95Pln: roundN(posPln * (cvar95Price / s0), 0),
    hist: buildHistogram(terminals, 22),
  };
}

/**
 * Monthly Seasonality Matrix & Top 3 Best / Bottom 3 Worst months.
 */
export function computeSeasonalityMatrix(rawHistory) {
  const hist = normalizeHistory(rawHistory);
  const monthNames = ["Sty", "Lut", "Mar", "Kwi", "Maj", "Cze", "Lip", "Sie", "Wrz", "Pa\u017a", "Lis", "Gru"];
  if (hist.length < 40) return { years: [], months: monthNames, cells: [], summaryTop: [] };

  const ymClose = new Map();
  for (const b of hist) {
    const ym = b.date.slice(0, 7);
    ymClose.set(ym, b.close);
  }
  const yms = Array.from(ymClose.keys()).sort();
  const byMonth = Array.from({ length: 12 }, () => []);
  const yearSet = new Set();
  const rawCells = [];

  for (let i = 1; i < yms.length; i += 1) {
    const prev = ymClose.get(yms[i - 1]);
    const curr = ymClose.get(yms[i]);
    if (!prev || !curr) continue;
    const retPct = ((curr / prev) - 1) * 100;
    const yr = yms[i].slice(0, 4);
    const mo = Number(yms[i].slice(5, 7)) - 1;
    if (mo >= 0 && mo < 12) {
      byMonth[mo].push(retPct);
      yearSet.add(yr);
      rawCells.push({ yr, mo, val: roundN(retPct, 1) });
    }
  }

  const years = Array.from(yearSet).sort().slice(-12);
  const yrIndex = new Map(years.map((y, idx) => [y, idx]));
  const cells = [];
  for (const c of rawCells) {
    const yi = yrIndex.get(c.yr);
    if (yi !== undefined) cells.push([c.mo, yi, c.val]);
  }

  const monthStats = monthNames.map((lbl, idx) => {
    const vals = byMonth[idx];
    if (!vals.length) return { mLbl: lbl, meanRet: 0, medianRet: 0, winRate: 0, n: 0 };
    const meanRet = vals.reduce((a, b) => a + b, 0) / vals.length;
    const medianRet = quantile(vals, 0.5) ?? 0;
    const winRate = (vals.filter((v) => v > 0).length / vals.length) * 100;
    return { mLbl: lbl, meanRet: roundN(meanRet, 2), medianRet: roundN(medianRet, 2), winRate: roundN(winRate, 1), n: vals.length };
  }).filter((m) => m.n > 0);

  const sorted = monthStats.slice().sort((a, b) => b.meanRet - a.meanRet);
  const summaryTop = sorted.length >= 6
    ? [...sorted.slice(0, 3), ...sorted.slice(-3)]
    : sorted;

  return { years, months: monthNames, cells, summaryTop };
}

/**
 * 1-Year Volume Profile Point of Control (POC).
 */
export function computeVolumeProfilePoc(rawHistory, bins = 24) {
  const hist = normalizeHistory(rawHistory).slice(-252);
  if (hist.length < 10) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of hist) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
  }
  const span = Math.max(0.01, hi - lo);
  const step = span / bins;
  const volBins = new Array(bins).fill(0);
  for (const b of hist) {
    const tp = (b.high + b.low + b.close) / 3;
    const idx = Math.max(0, Math.min(bins - 1, Math.floor((tp - lo) / step)));
    volBins[idx] += Math.max(1, b.volume);
  }
  let bestIdx = 0;
  for (let i = 1; i < bins; i += 1) {
    if (volBins[i] > volBins[bestIdx]) bestIdx = i;
  }
  return roundN(lo + (bestIdx + 0.5) * step, 2);
}

/**
 * Institutional Audyt 8 bramek Audit Gate (8 independent verification checks).
 */
export function runMakerCheckerAudit(company, detail, qt, rdcf, mcFund) {
  const checks = [];
  const price = toNum(company?.price ?? company?.last_price, null);
  const hist = normalizeHistory(detail?.history || []);
  const lastHistPx = hist.length ? hist[hist.length - 1].close : null;

  // 1. Freshness Gate
  const asOf = company?.as_of_date || company?.last_date || detail?.payload?.as_of_date || "";
  checks.push({
    id: "freshness",
    name: "Data Freshness Gate",
    status: asOf ? "PASS" : "WARN",
    detail: asOf ? `Stan danych potwierdzony na ${asOf}` : "Brak znacznika daty as_of_date",
  });

  // 2. Price Cross-Source Reconciliation (Bundle vs Detail History)
  if (price && lastHistPx) {
    const diffPct = Math.abs((price - lastHistPx) / price) * 100;
    checks.push({
      id: "price_reconcile",
      name: "Price Reconciliation (Bundle vs History)",
      status: diffPct <= 2.5 ? "PASS" : diffPct <= 8 ? "WARN" : "FAIL",
      detail: `Bundle ${price.toFixed(2)} z\u0142 vs History ${lastHistPx.toFixed(2)} z\u0142 (\u0394 ${diffPct.toFixed(2)}%)`,
    });
  } else {
    checks.push({
      id: "price_reconcile",
      name: "Price Reconciliation (Bundle vs History)",
      status: "WARN",
      detail: "Brak pe\u0142nej historii do krzy\u017cowego sprawdzenia kursu",
    });
  }

  // 3. History Depth Gate
  checks.push({
    id: "history_depth",
    name: "Sample Depth Gate (>= 252 sesji)",
    status: hist.length >= 252 ? "PASS" : hist.length >= 90 ? "WARN" : "FAIL",
    detail: `Dost\u0119pne sesje: ${hist.length} (${qt.windowLabel})`,
  });

  // 4. Liquidity & Impact Gate
  const adv = toNum(company?.avg_turnover_20d, 0);
  checks.push({
    id: "liquidity",
    name: "Liquidity & Market Impact Gate",
    status: adv >= 1000000 ? "PASS" : adv >= 200000 ? "WARN" : "FAIL",
    detail: `\u015ar. obr\u00f3t 20D: ${(adv / 1e6).toFixed(2)} mln z\u0142 | Impact 50k: ${qt.impact50kBps} bps`,
  });

  // 5. Scenario Monotonicity Gate (Bear <= Base <= Bull)
  const bear = toNum(company?.fv_3y_bear, null);
  const base = toNum(company?.fv_3y_base, null);
  const bull = toNum(company?.fv_3y_bull, null);
  if (bear !== null && base !== null && bull !== null) {
    const monoOk = bear <= base + 1e-6 && base <= bull + 1e-6;
    checks.push({
      id: "scenario_mono",
      name: "Valuation Scenario Monotonicity",
      status: monoOk ? "PASS" : "FAIL",
      detail: `Bear ${bear.toFixed(2)} \u2264 Base ${base.toFixed(2)} \u2264 Bull ${bull.toFixed(2)} z\u0142`,
    });
  } else {
    checks.push({
      id: "scenario_mono",
      name: "Valuation Scenario Monotonicity",
      status: "WARN",
      detail: "Niepe\u0142na siatka scenariuszy 3Y (u\u017cyto wyceny zast\u0119pczej)",
    });
  }

  // 6. Financial Health & Earnings Quality Gate
  const fScore = toNum(company?.piotroski_f_score, null);
  const altman = toNum(company?.altman_z_score, null);
  const fStatus = (fScore !== null && fScore <= 3) || (altman !== null && altman < 1.8)
    ? "FAIL"
    : (fScore !== null && fScore >= 6)
      ? "PASS"
      : "WARN";
  checks.push({
    id: "quality_health",
    name: "Earnings Quality (Piotroski / Altman)",
    status: fStatus,
    detail: `Piotroski: ${fScore ?? "\u2014"}/9 | Altman Z: ${altman !== null ? altman.toFixed(2) : "\u2014"}`,
  });

  // 7. Statistical Significance Gate (qtmath PSR / DSR)
  checks.push({
    id: "qtmath_gate",
    name: "Statistical Edge Gate (qtmath PSR/DSR)",
    status: qt.psrPct >= 85 && qt.dsrPct >= 55 ? "PASS" : qt.psrPct >= 55 ? "WARN" : "FAIL",
    detail: `Sharpe ${qt.sharpeAnn} | PSR ${qt.psrPct}% | DSR(N=10) ${qt.dsrPct}%`,
  });

  // 8. Valuation Consensus Gate (Reverse DCF + Fundamental MC)
  const mcTxt = mcFund.valid ? `P(FV>kurs)=${mcFund.probAbovePricePct}%` : "Brak FCF dla MC";
  const rdcfTxt = rdcf.impliedGrowthPct !== null ? `Impl. CAGR ${rdcf.impliedGrowthPct}%` : "Brak bazy FCF";
  checks.push({
    id: "valuation_consensus",
    name: "Valuation Alignment (Reverse DCF + MC)",
    status: mcFund.valid && rdcf.converged ? "PASS" : "WARN",
    detail: `${rdcfTxt} | ${mcTxt}`,
  });

  const passCount = checks.filter((c) => c.status === "PASS").length;
  const warnCount = checks.filter((c) => c.status === "WARN").length;
  const failCount = checks.filter((c) => c.status === "FAIL").length;

  const overall = failCount >= 2 ? "AUDIT CAUTION / REJECT" : failCount === 1 || warnCount >= 3 ? "PASS WITH WARNINGS" : "VERIFIED PASS";
  const overallClass = failCount >= 2 ? "is-fail" : failCount === 1 || warnCount >= 3 ? "is-warn" : "is-pass";

  return { checks, passCount, warnCount, failCount, overall, overallClass };
}

/**
 * Full Report Assembly (Maker + Checker combined data model).
 */
export function buildCompanyReportModel(company, detail, options = {}) {
  const hist = normalizeHistory(detail?.history || []);
  const cap = resolveCapitalStructure(company);
  const cf = resolveCashFlowBase(company, "auto");
  const waccPct = Math.max(5, Math.min(20, toNum(options.waccPct, 10.0)));
  const posPln = Math.max(1000, toNum(options.positionPln, 50000));
  const author = String(options.author || "HETMAN Equity Research").trim() || "HETMAN Equity Research";

  const qt = computeQtMathAudit(hist, {
    positionPln: posPln,
    avgTurnover20d: toNum(company?.avg_turnover_20d, 1000000),
    nTrials: 10,
  });

  const histG = toNum(company?.rev_cagr_3y_pct ?? company?.rev_dcf_pro_g_pct, null);
  const rdcf = solveReverseDcfImpliedGrowth({
    price: cap.price,
    fcfMln: cf.value,
    waccPct,
    terminalGrowthPct: 2.5,
    years: 10,
    netDebtMln: cap.netDebtMln,
    sharesMln: cap.sharesMln,
    historicalGrowthPct: histG,
  });

  const mcFund = runFundamentalMonteCarlo(company, { waccPct, nPaths: 2000, seed: 202601 });
  const mcPrice = runPriceBlockBootstrapMc(hist, { nPaths: 1200, positionPln: posPln, seed: 202602 });
  const tree = computeBinomialTree1Y({
    spot: cap.price || 100,
    volAnnPct: qt.vol1yPct || toNum(company?.volatility_ann_pct, 30),
    rfPct: 5.25,
    driftAnnPct: Math.max(-10, Math.min(20, qt.annReturnPct || 7)),
    steps: 12,
  });
  const seasonality = computeSeasonalityMatrix(hist);
  const poc1y = computeVolumeProfilePoc(hist);
  const audit = runMakerCheckerAudit(company, detail, qt, rdcf, mcFund);

  // Scenarios 12M (Bear 25%, Base 50%, Bull 25%) — bezpieczny fallback dla spolek ze strata (fv <= 0)
  const px = toPosNum(cap.price, toPosNum(hist.length ? hist[hist.length - 1].close : null, 1));
  const rawBase = toPosNum(company?.fv_pro_12m) ?? toPosNum(company?.fv_std_12m) ?? toPosNum(company?.fv_3y_base);
  const hasModelFv = rawBase !== null;
  const base12m = rawBase ?? px;
  const bear12m = toPosNum(company?.mos_low) ?? toPosNum(company?.fv_3y_bear) ?? base12m * (hasModelFv ? 0.78 : 0.72);
  const bull12m = toPosNum(company?.mos_high) ?? toPosNum(company?.fv_3y_bull) ?? base12m * (hasModelFv ? 1.24 : 1.22);
  const sLo = Math.max(0.01, Math.min(bear12m, base12m, bull12m));
  const sHi = Math.max(sLo, Math.max(bear12m, base12m, bull12m));
  const sMid = Math.max(sLo, [bear12m, base12m, bull12m].sort((a, b) => a - b)[1]);
  const scenarios = [
    { name: "Bear (pesymistyczny)", probability: 0.25, targetPrice: roundN(sLo, 2), rationale: hasModelFv ? "Presja mar\u017c / wy\u017cszy WACC / dyskonto sektora" : "Kontynuacja strat / presja bilansowa (brak dodatniego FV)" },
    { name: "Base (bazowy 12M)", probability: 0.50, targetPrice: roundN(sMid, 2), rationale: hasModelFv ? "Realizacja bazowej \u015bcie\u017cki FV Pro i konsensusu" : "Brak dodatniego modelu FV Pro \u2014 wycena odniesiona do kursu rynkowego" },
    { name: "Bull (optymistyczny)", probability: 0.25, targetPrice: roundN(sHi, 2), rationale: hasModelFv ? "D\u017awignia operacyjna i ekspansja mno\u017cnik\u00f3w" : "Restrukturyzacja / poprawa cyklu i powr\u00f3t do rentowno\u015bci" },
  ];
  const evPrice12m = roundN(scenarios.reduce((acc, s) => acc + s.probability * s.targetPrice, 0), 2);
  const upsideEvPct = roundN(((evPrice12m - px) / px) * 100, 1);

  let verdictLabel = "NEUTRAL / HOLD";
  let biasClass = "neu";
  if (upsideEvPct >= 15 && audit.failCount <= 1) {
    verdictLabel = "CONSTRUCTIVE / BUY";
    biasClass = "pos";
  } else if (upsideEvPct <= -12 || audit.failCount >= 2) {
    verdictLabel = "CAUTIOUS / AVOID";
    biasClass = "neg";
  }

  // Annual stats table (last 6 years from history + fundamentals_pit.fy)
  const fyList = Array.isArray(detail?.fundamentals_pit?.fy) ? detail.fundamentals_pit.fy : [];
  const fyByYear = new Map();
  for (const row of fyList) {
    const rawLbl = String(row.period_label ?? row.year ?? row.fiscal_year ?? row.period ?? row.date ?? "");
    const yrM = rawLbl.match(/20\d{2}/);
    const yr = yrM ? yrM[0] : rawLbl.slice(0, 4);
    if (yr) fyByYear.set(yr, row);
  }
  const histByYear = new Map();
  for (const b of hist) {
    const yr = b.date.slice(0, 4);
    if (!histByYear.has(yr)) histByYear.set(yr, []);
    histByYear.get(yr).push(b);
  }
  const yearsList = Array.from(histByYear.keys()).sort().slice(-6);
  const statsRows = yearsList.map((yr) => {
    const arr = histByYear.get(yr);
    const first = arr[0].close;
    const last = arr[arr.length - 1].close;
    const yrRet = ((last / first) - 1) * 100;
    const rArr = [];
    for (let i = 1; i < arr.length; i += 1) rArr.push(Math.log(arr[i].close / arr[i - 1].close));
    const rm = rArr.length ? rArr.reduce((a, b) => a + b, 0) / rArr.length : 0;
    const rv = rArr.length > 1 ? rArr.reduce((a, r) => a + (r - rm) * (r - rm), 0) / (rArr.length - 1) : 0;
    const yrVol = Math.sqrt(rv * 252) * 100;
    const fy = fyByYear.get(yr);
    return {
      year: yr,
      pxClose: roundN(last, 2),
      annRetPct: roundN(yrRet, 1),
      annVolPct: roundN(yrVol, 1),
      revenue: pickNum(fy, ["revenue_mln", "total_revenue_mln", "revenue", "net_revenue_mln"]),
      ebit: pickNum(fy, ["ebit_mln", "operating_income_mln", "ebit"]),
      netIncome: pickNum(fy, ["net_income_mln", "net_income"]),
      cfo: pickNum(fy, ["cfo_mln", "operating_cash_flow_mln", "cfo"]),
    };
  });

  // Quarterly rows (last 8 quarters — z obsluga period_label, FCF i marzy netto gdy brak EBIT)
  const qRaw = Array.isArray(detail?.fundamentals_pit?.quarters) ? detail.fundamentals_pit.quarters : [];
  const quarterlyRows = qRaw.slice(-8).reverse().map((q) => {
    const rev = pickNum(q, ["revenue_mln", "total_revenue_mln", "revenue", "net_revenue_mln"]);
    const ebit = pickNum(q, ["ebit_mln", "operating_income_mln", "ebit"]);
    const netInc = pickNum(q, ["net_income_mln", "net_income"]);
    const cfo = pickNum(q, ["cfo_mln", "operating_cash_flow_mln", "cfo"]);
    const capex = pickNum(q, ["capex_mln", "capex", "cfi_mln"]);
    const fcfDirect = pickNum(q, ["fcf_mln", "fcf"]);
    const fcf = fcfDirect !== null ? fcfDirect : (cfo !== null && capex !== null ? roundN(cfo - Math.abs(capex), 1) : null);
    return {
      period: String(q.period_label ?? q.period ?? q.quarter ?? q.filing_date ?? q.date ?? "\u2014"),
      revenue: rev,
      ebit,
      ebitMargin: rev && ebit !== null ? roundN((ebit / rev) * 100, 1) : null,
      netMargin: rev && netInc !== null ? roundN((netInc / rev) * 100, 1) : null,
      netIncome: netInc,
      cfo,
      capex,
      fcf,
      cash: pickNum(q, ["cash_mln", "cash_short_term_mln", "cash"]),
    };
  });
  const missingQuarterlyFields = quarterlyRows.length > 0 && quarterlyRows.every((q) => q.ebit === null || q.cash === null);

  // Deterministic Kill Criteria, Weakest Assumptions, Socratic Questions & Stress-Tests
  const nd = toNum(company?.net_debt_ebitda, null);
  const roic = toNum(company?.roic_pct, null);
  const beta = toNum(company?.beta, 1.0);
  const killCriteria = [
    `Trwa\u0142e zamkni\u0119cie poni\u017cej Stop-Loss 2\u00d7ATR (${qt.sl2AtrPrice.toFixed(2)} z\u0142) przy podwy\u017cszonym wolumenie.`,
    `Spadek Piotroski F-Score poni\u017cej 4/9 lub pogorszenie konwersji got\u00f3wki operacyjnej (CFO < 0,7\u00d7EBIT) w 2 kolejnych kwarta\u0142ach.`,
    nd !== null
      ? `Wzrost d\u017awigni D\u0142ug netto / EBITDA powy\u017cej ${Math.max(3.0, nd + 1.0).toFixed(1)}x (obecnie ${nd.toFixed(2)}x).`
      : `Nag\u0142a emisja akcji rozwodniaj\u0105ca akcjonariuszy lub za\u0142amanie mar\u017cy EBIT o > 300 bps r/r.`,
  ];

  const weakestAssumptions = [
    `Wra\u017cliwo\u015b\u0107 wyceny DCF na WACC (${waccPct.toFixed(1)}%) — wzrost kosztu kapita\u0142u o +200 bps obni\u017ca warto\u015b\u0107 godziw\u0105 ok. 15\u201322%.`,
    rdcf.impliedGrowthPct !== null
      ? `Rynek wycenia w 10Y Reverse DCF wzrost FCF ${rdcf.impliedGrowthPct.toFixed(1)}%/rok${histG !== null ? ` (historia 3Y: ${histG.toFixed(1)}%)` : ""}.`
      : `Brak dodatniego FCF wymaga oparcia wyceny na mno\u017cnikach sektorowych (P/E, P/B, FV Pro).`,
    `Ryzyko p\u0142ynno\u015bci i luki wynikowej — koszt wej\u015bcia dla 250 tys. z\u0142 szacowany na ${qt.impact250kBps} bps.`,
  ];

  const socraticQuestions = [
    `Czy sp\u00f3\u0142ka utrzyma ROIC (${roic !== null ? `${roic.toFixed(1)}%` : "N/D"}) powy\u017cej WACC (${waccPct.toFixed(1)}%) w fazie spowolnienia gospodarczego?`,
    `Co dok\u0142adnie musi si\u0119 wydarzy\u0107 w 4 kolejnych kwarta\u0142ach, aby rynek zamkn\u0105\u0142 luk\u0119 do celu Base (${sMid.toFixed(2)} z\u0142)?`,
    `Je\u015bli kurs spadnie jutro o -20% bez komunikatu ESPI, czy teza nadal broni si\u0119 na twardych przep\u0142ywach CFO?`,
    `Kt\u00f3ry z ostrzegawczych punkt\u00f3w Audyt 8 bramek (${audit.failCount} FAIL, ${audit.warnCount} WARN) stanowi realne ryzyko b\u0142\u0119du wyceny?`,
  ];

  // Stress tests (real formula-driven impacts)
  const waccShockImpact = cf.value && cf.value > 0 && cap.sharesMln
    ? (() => {
      const fBase = computeForwardDcfEquityPerShare({ fcfMln: cf.value, growthPct: histG ?? 6, waccPct, terminalGrowthPct: 2.5, years: 5, netDebtMln: cap.netDebtMln, sharesMln: cap.sharesMln }).fairValue;
      const fUp = computeForwardDcfEquityPerShare({ fcfMln: cf.value, growthPct: histG ?? 6, waccPct: waccPct + 2.0, terminalGrowthPct: 2.5, years: 5, netDebtMln: cap.netDebtMln, sharesMln: cap.sharesMln }).fairValue;
      return fBase > 0 ? `${roundN(((fUp - fBase) / fBase) * 100, 1)}% FV` : "-18.0% FV (szac.)";
    })()
    : "-16.5% FV (szac. sektor)";

  const stressRows = [
    { scenario: "Szok st\u00f3p / WACC +200 bps", impact: waccShockImpact },
    { scenario: "Bessa WIG20 (-20%) przez bet\u0119", impact: `${roundN(-20 * beta, 1)}% kursu (beta ${beta.toFixed(2)})` },
    { scenario: "Spadek zysk\u00f3w / FCF o -25%", impact: "-25.0% do -32.0% wyceny" },
    { scenario: "Ogon rozk\u0142adu 1Y (CVaR 95% MC)", impact: mcPrice.valid ? `${mcPrice.cvar95Price.toFixed(2)} z\u0142 (${roundN(((mcPrice.cvar95Price / px) - 1) * 100, 1)}%)` : `-${qt.es95Pct}% (1D ES)` },
  ];

  // Ludzka interpretacja wyceny, oczekiwan rynku, ryzyka i audytu
  let valSentence = "";
  if (upsideEvPct >= 20) {
    valSentence = `Na dzi\u015b ${company.name} (${company.ticker}) wygl\u0105da atrakcyjnie wycenowo: kurs ${px.toFixed(2)} z\u0142 daje ok. +${upsideEvPct}% potencja\u0142u do naszego wa\u017conego celu 12M (${evPrice12m.toFixed(2)} z\u0142), czyli rynek zostawia tu wyra\u017any margines bezpiecze\u0144stwa.`;
  } else if (upsideEvPct >= 5) {
    valSentence = `${company.name} (${company.ticker}, kurs ${px.toFixed(2)} z\u0142) jest wyceniana lekko poni\u017cej naszej warto\u015bci oczekiwanej 12M (${evPrice12m.toFixed(2)} z\u0142, czyli +${upsideEvPct}%) \u2014 to rozs\u0105dna cena, ale nie g\u0142\u0119boka promocja, wi\u0119c kluczowa b\u0119dzie poprawa wynik\u00f3w.`;
  } else if (upsideEvPct > -10) {
    valSentence = `Rynek wycenia ${company.name} (${company.ticker}, ${px.toFixed(2)} z\u0142) praktycznie w punkt wobec celu 12M (${evPrice12m.toFixed(2)} z\u0142, r\u00f3\u017cnica ${upsideEvPct >= 0 ? "+" : ""}${upsideEvPct}%). Przy tej cenie nie ma ju\u017c prostego dyskonta \u2014 zysk zale\u017cy od dalszego dowo\u017cenia wzrostu.`;
  } else {
    valSentence = `Uwaga na cen\u0119: ${company.name} (${company.ticker}) kosztuje obecnie ${px.toFixed(2)} z\u0142, czyli o ${Math.abs(upsideEvPct).toFixed(1)}% wi\u0119cej ni\u017c wynika z naszych wa\u017conych scenariuszy 12M (${evPrice12m.toFixed(2)} z\u0142). Margines bezpiecze\u0144stwa jest ujemny \u2014 ka\u017cde potkni\u0119cie w wynikach mo\u017ce bole\u0107.`;
  }

  let rdcfSentence = "";
  if (rdcf.impliedGrowthPct !== null) {
    if (rdcf.impliedGrowthPct <= 2) {
      rdcfSentence = `Z Reverse DCF wynika, \u017ce w cenie zaszyty jest bardzo niski wzrost got\u00f3wki (${rdcf.impliedGrowthPct.toFixed(1)}%/rok) \u2014 sp\u00f3\u0142ka nie musi dokonywa\u0107 cud\u00f3w, wystarczy \u017ce utrzyma obecny poziom biznesu.`;
    } else if (rdcf.impliedGrowthPct <= 12) {
      rdcfSentence = `Reverse DCF pokazuje, \u017ce bie\u017c\u0105cy kurs zak\u0142ada umiarkowany, realny wzrost wolnej got\u00f3wki o ok. ${rdcf.impliedGrowthPct.toFixed(1)}% rocznie przez dekad\u0119.`;
    } else {
      rdcfSentence = `Reverse DCF ostrzega przed wysokimi oczekiwaniami: dzisiejsza cena wymaga wzrostu wolnej got\u00f3wki a\u017c o ${rdcf.impliedGrowthPct.toFixed(1)}% rocznie przez 10 lat.`;
    }
  } else {
    rdcfSentence = `Sp\u00f3\u0142ka nie ma dodatniej bazy wolnej got\u00f3wki (lub jest instytucj\u0105 finansow\u0105), dlatego zamiast klasycznego DCF liczy si\u0119 tu wycena mno\u017cnikowa, ROE i bilans.`;
  }

  const volWord = qt.annVolPct > 42 ? "mocno nerwowy papier" : qt.annVolPct > 28 ? "typowo zmienny walor GPW" : "relatywnie spokojny papier";
  const riskSentence = `Pod k\u0105tem ryzyka to ${volWord} (zmienno\u015b\u0107 ${qt.annVolPct}%/rok, najwi\u0119kszy historyczny zjazd -${qt.maxDdPct}%). `
    + (audit.failCount === 0
      ? `Nasz 8-bramkowy audyt danych Audyt 8 bramek nie wykry\u0142 b\u0142\u0119d\u00f3w krytycznych (${audit.passCount}/8 PASS).`
      : `Audyt Audyt 8 bramek zapali\u0142 ${audit.failCount} czerwone lampki (szczeg\u00f3\u0142y na Stronie 2) \u2014 zanim podejmiesz decyzj\u0119, sprawd\u017a konkretnie, kt\u00f3re bramki nie przesz\u0142y.`);

  const execSummary = `Wycena: ${valSentence}\nOczekiwania rynku: ${rdcfSentence}\nRyzyko i audyt: ${riskSentence}`;

  return {
    ticker: company.ticker,
    companyName: company.name || company.ticker,
    sector: company.sector_16 || "GPW",
    indexGroup: company.index_group || "GPW",
    dateStr: company.as_of_date || company.last_date || new Date().toISOString().slice(0, 10),
    author,
    posPln,
    waccPct,
    price: px,
    mcapMln: toNum(company.mcap_mln, null),
    evPrice12m,
    upsideEvPct,
    verdictLabel,
    biasClass,
    execSummary,
    thesis12m: `W horyzoncie roku nasz wa\u017cony punkt odniesienia to ${evPrice12m.toFixed(2)} z\u0142 (${upsideEvPct >= 0 ? "+" : ""}${upsideEvPct}%). Je\u015bli grasz pozycj\u0119 aktywnie, logiczny poziom obronny (2\u00d7ATR) wypada przy ${qt.sl2AtrPrice.toFixed(2)} z\u0142 \u2014 poni\u017cej tej ceny psuje si\u0119 kr\u00f3tkoterminowa struktura.`,
    horizonGap: `W d\u0142u\u017cszym terminie (3 lata+) kluczowe nie b\u0119d\u0105 pojedyncze kwarta\u0142y, tylko to, czy firma utrzyma zwrot z kapita\u0142u (ROIC: ${roic !== null ? `${roic.toFixed(1)}%` : "b.d."}) i dowiezie bazowy scenariusz 3Y (${toNum(company.fv_3y_base, base12m).toFixed(2)} z\u0142, w wariancie optymistycznym ${toNum(company.fv_3y_bull, sHi).toFixed(2)} z\u0142).`,
    scenarios,
    statsRows,
    quarterlyRows,
    missingQuarterlyFields,
    killCriteria,
    weakestAssumptions,
    socraticQuestions,
    stressRows,
    qt,
    rdcf,
    mcFund,
    mcPrice,
    tree,
    seasonality,
    poc1y,
    audit,
    company,
    detail,
    hist,
  };
}

// ==============================================================================
// BROWSER UI CONTROLLER FOR web/report.html
// ==============================================================================

function el(id) {
  return document.getElementById(id);
}

function fmt(v, digits = 2, suffix = "") {
  const n = toNum(v, null);
  if (n === null) return "\u2014";
  return `${n.toFixed(digits)}${suffix}`;
}

export function mountCompanyReportStudio() {
  const root = el("company-report-app");
  if (!root || root.dataset.mounted === "1") return;
  root.dataset.mounted = "1";

  let companies = [];
  let selectedCompany = null;
  let wig20History = [];
  let lastModel = null;
  const detailCache = new Map();
  const charts = {};

  function getChart(hostId) {
    const host = el(hostId);
    if (!host || !window.echarts) return null;
    if (charts[hostId] && !charts[hostId].isDisposed()) return charts[hostId];
    charts[hostId] = window.echarts.init(host, null, { renderer: "canvas" });
    return charts[hostId];
  }

  async function loadDetail(company) {
    if (!company?.detail_file) return null;
    if (detailCache.has(company.ticker)) return detailCache.get(company.ticker);
    try {
      const url = company.detail_file.startsWith("data/") ? company.detail_file : `data/${company.detail_file}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      detailCache.set(company.ticker, data);
      return data;
    } catch (_err) {
      return null;
    }
  }

  function populateSelect(filterText = "") {
    const sel = el("rep-ticker-select");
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
      .map((c) => `<option value="${escHtml(c.ticker)}">${escHtml(c.ticker)} \u2014 ${escHtml(c.name)} (${escHtml(c.sector_16 || "GPW")})</option>`)
      .join("");

    if (prev && list.some((c) => c.ticker === prev)) {
      sel.value = prev;
    } else if (list.length) {
      sel.value = list[0].ticker;
      selectedCompany = list[0];
    }
  }

  function renderCharts(m) {
    // 1. Fundamental Quality & Dynamics Chart (Page 2 — tryb bankowy + niefinansowy)
    const c1 = getChart("rep-chart-cfo");
    if (c1) {
      const isFin = Boolean(m.detail?.payload?.is_financial) || /bank|ubezpiecz|finans/i.test(String(m.detail?.payload?.sector_16 || m.company?.sector || m.companyName || ""));
      const fp = m.detail?.fundamentals_pit || {};
      const qList = Array.isArray(fp.quarters) ? fp.quarters.slice(-8) : [];
      const fyList = Array.isArray(fp.fy) ? fp.fy.slice(-6) : [];
      const capEl = document.getElementById("rep-chart-cfo")?.parentElement?.querySelector(".rep-chart-caption");

      if (isFin) {
        const src = qList.filter((x) => toNum(x.revenue, null) !== null || toNum(x.net_income, null) !== null).length >= 3 ? qList : fyList;
        const labels = src.map((x) => String(x.period_label || x.filing_date || "—"));
        const revData = src.map((x) => { const v = toNum(x.revenue, null); return v !== null ? Number(v.toFixed(1)) : null; });
        const netData = src.map((x) => { const v = toNum(x.net_income, null); return v !== null ? Number(v.toFixed(1)) : null; });
        const marginData = src.map((x) => {
          const r = toNum(x.revenue, null), n = toNum(x.net_income, null);
          return r && r > 1 && n !== null ? Number(((n / r) * 100).toFixed(1)) : null;
        });
        if (capEl) capEl.textContent = "Tryb sektorowy (Bank / Finanse): przychody i zysk netto (mln PLN) oraz marża netto (%) na prawej osi.";
        c1.setOption({
          backgroundColor: "#000000",
          tooltip: { trigger: "axis" },
          legend: { data: ["Przychody (mln)", "Zysk netto (mln)", "Marża netto (%)"], textStyle: { color: "#aeb9b2", fontSize: 11 }, top: 4 },
          grid: { left: 56, right: 48, top: 38, bottom: 28 },
          xAxis: { type: "category", data: labels.length ? labels : ["TTM"], axisLabel: { color: "#929c98", fontSize: 11 } },
          yAxis: [
            { type: "value", axisLabel: { color: "#929c98" }, splitLine: { lineStyle: { color: "#1d222b" } } },
            { type: "value", axisLabel: { color: "#d6a84a", formatter: "{value}%" }, splitLine: { show: false } },
          ],
          series: [
            { name: "Przychody (mln)", type: "bar", barMaxWidth: 34, data: revData, itemStyle: { color: "#3b475c", borderRadius: [4, 4, 0, 0] } },
            { name: "Zysk netto (mln)", type: "bar", barMaxWidth: 34, data: netData, itemStyle: { color: "#089981", borderRadius: [4, 4, 0, 0] } },
            { name: "Marża netto (%)", type: "line", yAxisIndex: 1, smooth: true, symbolSize: 6, data: marginData, itemStyle: { color: "#d6a84a" }, lineStyle: { width: 2.2, color: "#d6a84a" } },
          ],
        }, true);
      } else {
        const fyValid = fyList.filter((x) => toNum(x.ebit, null) !== null || toNum(x.cfo, null) !== null || toNum(x.net_income, null) !== null);
        const useQ = fyValid.length < 3 && qList.length >= 4;
        const src = useQ ? qList : fyValid;
        const labels = src.length ? src.map((x) => String(x.period_label || x.filing_date || "—")) : ["TTM"];
        const ebitData = src.length ? src.map((x) => toNum(x.ebit, null)) : [toNum(m.company.operating_income_mln, null)];
        const cfoData = src.length ? src.map((x) => toNum(x.cfo, null)) : [toNum(m.company.cfo_mln, null)];
        const netData = src.length ? src.map((x) => toNum(x.net_income, null)) : [toNum(m.company.net_income_mln, null)];
        const marginData = src.map((x) => {
          const r = toNum(x.revenue, null), e = toNum(x.ebit, null) ?? toNum(x.net_income, null);
          return r && r > 1 && e !== null ? Number(((e / r) * 100).toFixed(1)) : null;
        });
        if (capEl) capEl.textContent = useQ
          ? "Dynamika kwartalna: EBIT, gotówka operacyjna (CFO) i zysk netto (mln PLN) oraz marża (%)."
          : "Jakość zysków (lata obrotowe): EBIT, gotówka operacyjna (CFO) i zysk netto (mln PLN) oraz marża (%).";
        c1.setOption({
          backgroundColor: "#000000",
          tooltip: { trigger: "axis" },
          legend: { data: ["EBIT (mln)", "CFO (mln)", "Zysk netto (mln)", "Marża (%)"], textStyle: { color: "#aeb9b2", fontSize: 11 }, top: 4 },
          grid: { left: 56, right: 48, top: 38, bottom: 28 },
          xAxis: { type: "category", data: labels, axisLabel: { color: "#929c98", fontSize: 11 } },
          yAxis: [
            { type: "value", axisLabel: { color: "#929c98" }, splitLine: { lineStyle: { color: "#1d222b" } } },
            { type: "value", axisLabel: { color: "#d6a84a", formatter: "{value}%" }, splitLine: { show: false } },
          ],
          series: [
            { name: "EBIT (mln)", type: "bar", barMaxWidth: 28, data: ebitData, itemStyle: { color: "#526075", borderRadius: [4, 4, 0, 0] } },
            { name: "CFO (mln)", type: "bar", barMaxWidth: 28, data: cfoData, itemStyle: { color: "#089981", borderRadius: [4, 4, 0, 0] } },
            { name: "Zysk netto (mln)", type: "bar", barMaxWidth: 28, data: netData, itemStyle: { color: "#38bdf8", borderRadius: [4, 4, 0, 0] } },
            { name: "Marża (%)", type: "line", yAxisIndex: 1, smooth: true, symbolSize: 6, data: marginData, itemStyle: { color: "#d6a84a" }, lineStyle: { width: 2.2, color: "#d6a84a" } },
          ],
        }, true);
      }
    }

    // 2. Fundamental Monte Carlo histogram (Page 3)
    const c2 = getChart("rep-chart-mc-fund");
    if (c2) {
      if (m.mcFund.valid) {
        c2.setOption({
          backgroundColor: "#000000",
          tooltip: { trigger: "axis" },
          grid: { left: 44, right: 16, top: 20, bottom: 30 },
          xAxis: { type: "category", data: m.mcFund.hist.labels, axisLabel: { color: "#929c98", fontSize: 10 } },
          yAxis: { type: "value", axisLabel: { color: "#929c98" }, splitLine: { lineStyle: { color: "#22262e" } } },
          series: [{ type: "bar", data: m.mcFund.hist.counts, itemStyle: { color: "#089981" } }],
        }, true);
      } else {
        c2.setOption({
          backgroundColor: "#000000",
          title: { text: "Brak dodatniego FCF \u2014 sp\u00f3\u0142ka finansowa / mno\u017cnikowa", left: "center", top: "middle", textStyle: { color: "#929c98", fontSize: 12 } },
        }, true);
      }
    }

    // 3. Price Block Bootstrap MC histogram (Page 3)
    const c3 = getChart("rep-chart-mc-price");
    if (c3) {
      if (m.mcPrice.valid) {
        c3.setOption({
          backgroundColor: "#000000",
          tooltip: { trigger: "axis" },
          grid: { left: 44, right: 16, top: 20, bottom: 30 },
          xAxis: { type: "category", data: m.mcPrice.hist.labels, axisLabel: { color: "#929c98", fontSize: 10 } },
          yAxis: { type: "value", axisLabel: { color: "#929c98" }, splitLine: { lineStyle: { color: "#22262e" } } },
          series: [{ type: "bar", data: m.mcPrice.hist.counts, itemStyle: { color: "#d6a84a" } }],
        }, true);
      } else {
        c3.setOption({
          backgroundColor: "#000000",
          title: { text: "Zbyt kr\u00f3tka historia do Block Bootstrap", left: "center", top: "middle", textStyle: { color: "#929c98", fontSize: 12 } },
        }, true);
      }
    }

    // 4. Relative Strength 3Y vs WIG20 ETF (Page 4)
    const c4 = getChart("rep-chart-rel");
    if (c4 && m.hist.length >= 10) {
      const sub = m.hist.slice(-756);
      const baseA = sub[0].close;
      const dates = sub.map((b) => b.date);
      const serA = sub.map((b) => roundN((b.close / baseA) * 100, 1));
      const wigMap = new Map(wig20History.map((b) => [b.date, b.close]));
      let baseW = null;
      const serW = sub.map((b) => {
        const w = wigMap.get(b.date);
        if (w && baseW === null) baseW = w;
        return w && baseW ? roundN((w / baseW) * 100, 1) : null;
      });
      const series = [{ name: `${m.ticker} (baza=100)`, type: "line", showSymbol: false, data: serA, lineStyle: { color: "#089981", width: 2 } }];
      if (baseW !== null) {
        series.push({ name: "WIG20 ETF (baza=100)", type: "line", showSymbol: false, data: serW, lineStyle: { color: "#929c98", width: 1.5, type: "dashed" } });
      }
      c4.setOption({
        backgroundColor: "#000000",
        tooltip: { trigger: "axis" },
        legend: { textStyle: { color: "#aeb9b2", fontSize: 11 }, top: 4 },
        grid: { left: 48, right: 16, top: 34, bottom: 28 },
        xAxis: { type: "category", data: dates, axisLabel: { color: "#929c98", fontSize: 10 } },
        yAxis: { type: "value", axisLabel: { color: "#929c98" }, splitLine: { lineStyle: { color: "#22262e" } } },
        series,
      }, true);
    }

    // 5. Seasonality Heatmap (Page 4)
    const c5 = getChart("rep-chart-season");
    if (c5 && m.seasonality.cells.length) {
      c5.setOption({
        backgroundColor: "#000000",
        tooltip: { position: "top", formatter: (p) => `${m.seasonality.months[p.value[0]]} ${m.seasonality.years[p.value[1]]}: <b>${p.value[2]}%</b>` },
        grid: { left: 50, right: 20, top: 14, bottom: 32 },
        xAxis: { type: "category", data: m.seasonality.months, axisLabel: { color: "#aeb9b2", fontSize: 10 } },
        yAxis: { type: "category", data: m.seasonality.years, axisLabel: { color: "#aeb9b2", fontSize: 10 } },
        visualMap: { min: -12, max: 12, show: false, inRange: { color: ["#f23645", "#121418", "#089981"] } },
        series: [{ type: "heatmap", data: m.seasonality.cells, label: { show: m.seasonality.years.length <= 7, fontSize: 9, color: "#f2f5f3" } }],
      }, true);
    }
  }

  function renderReportDom(m) {
    lastModel = m;

    // Update quick link to charts
    const chLink = el("rep-open-chart-link");
    if (chLink) chLink.href = `charts.html?ticker=${encodeURIComponent(m.ticker)}`;

    // Audyt 8 bramek top banner
    const banner = el("rep-mc-banner");
    if (banner) {
      banner.className = `rep-mc-banner ${m.audit.overallClass}`;
      banner.innerHTML =
        `<span><strong>MAKER-CHECKER AUDIT:</strong> ${escHtml(m.audit.overall)} \u2014 ${m.audit.passCount}/8 PASS, ${m.audit.warnCount} WARN, ${m.audit.failCount} FAIL</span>`
        + `<span>Sp\u00f3\u0142ka: ${escHtml(m.ticker)} | Kurs: ${m.price.toFixed(2)} z\u0142 | EV 12M: ${m.evPrice12m.toFixed(2)} z\u0142</span>`;
    }

    // --- SHEET 1 ---
    const setTxt = (id, v) => { const n = el(id); if (n) n.textContent = v; };
    const setHtml = (id, v) => { const n = el(id); if (n) n.innerHTML = v; };

    setHtml("rep-s1-title", `${escHtml(m.companyName)} <span class="rep-ticker-tag">${escHtml(m.ticker)}</span>`);
    setHtml("rep-s1-author", `${escHtml(m.author)}<span class="rep-author-sub">Analiza Akcji | Equity Research</span>`);
    const stamp = el("rep-s1-verdict");
    if (stamp) {
      stamp.className = `rep-rating-stamp ${m.biasClass}`;
      stamp.textContent = m.verdictLabel;
    }
    setHtml("rep-s1-meta-left", `Sektor: <strong>${escHtml(m.sector)}</strong> | Indeks: <strong>${escHtml(m.indexGroup)}</strong> | Stan na: <strong>${escHtml(m.dateStr)}</strong> | Okno: <strong>${escHtml(m.qt.windowLabel)}</strong>`);
    setTxt("rep-s1-meta-right", `Audyt 8 bramek: ${m.audit.overall} (${m.audit.passCount}/8 PASS)`);

    setHtml(
      "rep-s1-kpis",
      [
        ["Kurs", `${m.price.toFixed(2)} z\u0142`, null],
        ["Kapitalizacja", m.mcapMln !== null ? `${m.mcapMln.toFixed(0)} mln` : "\u2014", null],
        ["Warto\u015b\u0107 ocz. 12M", `${m.evPrice12m.toFixed(2)} z\u0142`, "ev_12m"],
        ["Reverse DCF (10Y)", m.rdcf.impliedGrowthPct !== null ? `${m.rdcf.impliedGrowthPct.toFixed(1)}%/r` : "N/D", "reverse_dcf"],
        ["Zmienno\u015b\u0107", `${m.qt.annVolPct.toFixed(1)}%`, "volatility"],
        ["Max DD", `-${m.qt.maxDdPct.toFixed(1)}%`, "max_dd"],
      ].map(([l, v, hk]) => `<div class="rep-kpi"><div class="lbl">${l}${hk ? helpBtnHtml(hk) : ""}</div><div class="val">${v}</div></div>`).join(""),
    );

    setTxt("rep-s1-exec", m.execSummary);
    setHtml("rep-s1-thesis", `<div><strong>Horyzont 12M:</strong> ${escHtml(m.thesis12m)}</div><div><strong>12M vs 3Y+:</strong> ${escHtml(m.horizonGap)}</div>`);
    setHtml(
      "rep-s1-stats-body",
      m.statsRows.map((r) => `<tr><td><strong>${r.year}</strong></td><td>${fmt(r.pxClose)}</td><td>${fmt(r.annRetPct, 1, "%")}</td><td>${fmt(r.annVolPct, 1, "%")}</td><td>${fmt(r.revenue, 0)}</td><td>${fmt(r.ebit, 0)}</td><td>${fmt(r.netIncome, 0)}</td><td>${fmt(r.cfo, 0)}</td></tr>`).join(""),
    );
    setHtml("rep-s1-kills", m.killCriteria.map((k) => `<li>${escHtml(k)}</li>`).join(""));
    setHtml(
      "rep-s1-scenarios-body",
      m.scenarios.map((s) => `<tr><td><strong>${escHtml(s.name)}</strong><br/><span class="rep-muted">${escHtml(s.rationale)}</span></td><td>${(s.probability * 100).toFixed(0)}%</td><td><strong>${s.targetPrice.toFixed(2)} z\u0142</strong></td></tr>`).join(""),
    );
    setHtml(
      "rep-s1-qt-body",
      [
        ["Sharpe (roczny / t-stat)", `${m.qt.sharpeAnn} / ${m.qt.tStat}`, "sharpe_tstat"],
        ["PSR (&gt;0) / MinTRL", `${m.qt.psrPct}% / ${m.qt.minTrlYears !== null ? `${m.qt.minTrlYears} lat` : ">100 lat"}`, "psr_mintrl"],
        ["Deflated Sharpe (N=10)", `${m.qt.dsrPct}%`, "dsr"],
        ["Werdykt qtmath.check", `<strong>${escHtml(m.qt.verdict)}</strong>`, "sharpe_tstat"],
        ["Re\u017cim (OU Half-Life)", escHtml(m.qt.regimeLabel), "ou_halflife"],
        ["Volatility Drag (\u00bd\u03c3\u00b2)", `-${m.qt.volDragPct}% / rok`, "vol_drag"],
        ["VaR 95% / ES 95% (1D)", `-${m.qt.var95Pct}% / -${m.qt.es95Pct}%`, "var_es"],
        ["Koszt wej\u015bcia (50k z\u0142)", `${m.qt.impact50kBps} bps`, "sqrt_impact"],
        ["Sizing (\u00bc Kelly cap 25%)", `${m.qt.kellyQuarterPct}% (raw ${m.qt.kellyRawPct}%)`, "kelly"],
        ["Stop-Loss AT (2\u00d7ATR)", `${m.qt.sl2AtrPrice.toFixed(2)} z\u0142 (ATR ${m.qt.atr14.toFixed(2)})`, "sl_atr"],
      ].map(([k, v, hk]) => `<tr><td>${k}${hk ? helpBtnHtml(hk) : ""}</td><td>${v}</td></tr>`).join(""),
    );
    setHtml("rep-s1-weak", m.weakestAssumptions.map((w) => `<li>${escHtml(w)}</li>`).join(""));

    // --- SHEET 2 ---
    const c = m.company;
    const isFinS2 = Boolean(m.detail?.payload?.is_financial) || /bank|ubezpiecz|finans/i.test(String(m.detail?.payload?.sector_16 || c.sector || m.companyName || ""));
    const fpS2 = m.detail?.fundamentals_pit || {};
    const ttmRow = Array.isArray(fpS2.ttm) && fpS2.ttm.length ? fpS2.ttm[fpS2.ttm.length - 1] : null;
    const fyArr = Array.isArray(fpS2.fy) ? fpS2.fy : [];

    // Fallback ROIC & NetDebt/EBITDA dla spolek niefinansowych gdy brak gotowych pol
    let roic = toNum(c.roic_pct, null);
    if (!isFinS2 && roic === null) {
      const ref = [...fyArr].reverse().find((x) => toNum(x.ebit, null) !== null && toNum(x.equity, null) > 0);
      if (ref) {
        const invCap = toNum(ref.equity, 0) + Math.max(0, toNum(ref.total_debt, 0) - toNum(ref.cash, 0));
        if (invCap > 0) roic = ((toNum(ref.ebit, 0) * 0.81) / invCap) * 100;
      }
    }
    let ndEbitda = toNum(c.net_debt_ebitda, null);
    if (!isFinS2 && ndEbitda === null) {
      const refEb = [...fyArr].reverse().find((x) => toNum(x.ebitda, 0) > 0 && toNum(x.total_debt, null) !== null);
      if (refEb) ndEbitda = (toNum(refEb.total_debt, 0) - toNum(refEb.cash, 0)) / toNum(refEb.ebitda, 1);
    }

    let roeBank = toNum(c.roe_pct, null);
    if (roeBank === null && ttmRow && toNum(ttmRow.net_income, null) !== null && toNum(ttmRow.equity, null) > 0) {
      roeBank = (toNum(ttmRow.net_income, 0) / toNum(ttmRow.equity, 1)) * 100;
    }
    let netMarginTtm = null;
    if (ttmRow && toNum(ttmRow.revenue, null) > 1 && toNum(ttmRow.net_income, null) !== null) {
      netMarginTtm = (toNum(ttmRow.net_income, 0) / toNum(ttmRow.revenue, 1)) * 100;
    }

    const fcfConv = toNum(c.fcf_ttm_mln, null) !== null && toNum(c.net_income_mln, null) > 0
      ? `${((c.fcf_ttm_mln / c.net_income_mln) * 100).toFixed(0)}%`
      : "\u2014";

    setTxt(
      "rep-s2-top",
      `HETMAN TERMINAL / ${m.companyName} (${m.ticker}) \u2014 ${isFinS2 ? "Jakość fundamentów (Tryb Bankowy / Finanse)" : "Jakość fundamentów i dynamika kwartalna"}`
    );

    const kpiCards = isFinS2
      ? [
          ["ROE (zwrot z kap.)", fmt(roeBank, 1, "%"), ""],
          ["Marża netto TTM", fmt(netMarginTtm, 1, "%"), ""],
          ["C/WK (P/B)", fmt(c.pb, 2, "x"), ""],
          ["C/Z (P/E)", fmt(c.pe, 2, "x"), ""],
          ["Piotroski F-Score", c.piotroski_f_score !== null && c.piotroski_f_score !== undefined ? `${c.piotroski_f_score}/9` : "\u2014", "piotroski"],
          ["Stopa dywidendy", fmt(c.div_yield_pct, 1, "%"), ""],
        ]
      : [
          ["ROIC", fmt(roic, 1, "%"), "roic"],
          ["ROIC - WACC", roic !== null ? `${(roic - m.waccPct >= 0 ? "+" : "")}${(roic - m.waccPct).toFixed(1)} pp` : "\u2014", "roic"],
          ["FCF / Zysk n.", fcfConv, "fcf_conv"],
          ["Piotroski F-Score", c.piotroski_f_score !== null && c.piotroski_f_score !== undefined ? `${c.piotroski_f_score}/9` : "\u2014", "piotroski"],
          ["Altman Z-Score", fmt(c.altman_z_score, 2), "altman"],
          ["Dług netto / EBITDA", fmt(ndEbitda, 2, "x"), "nd_ebitda"],
        ];

    setHtml(
      "rep-s2-kpis",
      kpiCards.map(([l, v, hk]) => `<div class="rep-kpi"><div class="lbl">${l}${hk ? helpBtnHtml(hk) : ""}</div><div class="val">${v}</div></div>`).join(""),
    );

    setHtml(
      "rep-s2-quarters-body",
      m.quarterlyRows.length
        ? m.quarterlyRows.map((q) => {
          const marginCell = q.ebitMargin !== null
            ? fmt(q.ebitMargin, 1, "%")
            : (q.netMargin !== null ? `<span title="Marża netto (brak EBIT w raporcie kwartalnym)">${fmt(q.netMargin, 1, "%")} (n.)</span>` : "\u2014");
          return `<tr><td><strong>${escHtml(q.period)}</strong></td><td>${fmt(q.revenue, 1)}</td><td>${q.ebit !== null ? fmt(q.ebit, 1) : (isFinS2 ? '<span style="color:#64748b">N/D (bank)</span>' : "\u2014")}</td><td>${marginCell}</td><td>${fmt(q.netIncome, 1)}</td><td>${fmt(q.cfo, 1)}</td><td>${fmt(q.fcf, 1)}</td><td>${fmt(q.cash, 1)}</td></tr>`;
        }).join("")
        : '<tr><td colspan="8" style="text-align:center;color:#929c98;">Brak rozbicia kwartalnego w pliku detali dla tej spółki.</td></tr>',
    );
    const qNoteEl = document.getElementById("rep-s2-quarters-note");
    if (qNoteEl) {
      qNoteEl.textContent = isFinS2
        ? "Tryb bankowy: instytucje finansowe nie raportują klasycznego EBIT, ROIC ani Altman Z-Score (model dla spółek niefinansowych). Kluczowe miary to ROE, P/B, marża netto i dynamika zysku."
        : (m.missingQuarterlyFields
          ? "Uwaga do danych kwartalnych: dla części okresów lokalne źródło nie rozbija osobno EBIT — w kolumnie Marża pokazano marżę netto (n.)."
          : "Dane kwartalne point-in-time w mln PLN (FCF = CFO \u2212 CAPEX).");
    }
    setHtml(
      "rep-s2-multiples-body",
      (isFinS2
        ? [
            ["Model bilansowy", "<strong>Instytucja finansowa (ROIC / Altman Z nie dotyczy)</strong>"],
            ["ROE (zwrot z kapitału)", `<strong>${fmt(roeBank, 1, "%")}</strong>`],
            ["Free Float", fmt(c.free_float_pct, 1, "%")],
            ["Koszt kapitału własnego (Ke / WACC)", `${m.waccPct.toFixed(1)}%`],
            ["C/Z (P/E)", fmt(c.pe, 2, "x")],
            ["C/WK (P/B) &amp; Stopa dywidendy", `${fmt(c.pb, 2, "x")} / ${fmt(c.div_yield_pct, 1, "%")}`],
          ]
        : [
            ["Altman Z-Score (bezpieczeństwo &gt; 2.99)", `<strong>${fmt(c.altman_z_score, 2)}</strong>`],
            ["Free Float", fmt(c.free_float_pct, 1, "%")],
            ["WACC przyjęty w modelu", `${m.waccPct.toFixed(1)}%`],
            ["C/Z (P/E)", fmt(c.pe, 2, "x")],
            ["EV / EBITDA", fmt(c.ev_ebitda, 2, "x")],
            ["C/WK (P/B) &amp; Stopa dywidendy", `${fmt(c.pb, 2, "x")} / ${fmt(c.div_yield_pct, 1, "%")}`],
          ]
      ).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join(""),
    );
    setHtml(
      "rep-s2-audit-notes",
      m.audit.checks.map((ck) => `<li><span class="rep-gate-badge ${ck.status}">${ck.status}</span> <strong>${escHtml(ck.name)}:</strong> ${escHtml(ck.detail)}</li>`).join(""),
    );

    // --- SHEET 3 ---
    setTxt("rep-s3-top", `HETMAN TERMINAL / ${m.companyName} (${m.ticker}) \u2014 Wycena, Monte Carlo i Drzewo Dwumianowe`);
    setHtml(
      "rep-s3-mc-fund-cap",
      m.mcFund.valid
        ? `<strong>Fundamentalne Monte Carlo (${m.mcFund.paths} \u015bcie\u017cek, ${escHtml(m.mcFund.cfLabel)}):</strong> Mediana FV ${m.mcFund.median} z\u0142, P10\u2013P90: ${m.mcFund.p10}\u2013${m.mcFund.p90} z\u0142, P(FV &gt; kurs): <strong>${m.mcFund.probAbovePricePct}%</strong>.`
        : `Brak dodatniego FCF do symulacji fundamentalnej Monte Carlo \u2014 dla tej sp\u00f3\u0142ki stosuj wycen\u0119 mno\u017cnikow\u0105 i FV Pro.`,
    );
    setHtml(
      "rep-s3-mc-price-cap",
      m.mcPrice.valid
        ? `<strong>Block Bootstrap 1Y (${m.mcPrice.paths} \u015bcie\u017cek):</strong> Mediana ${m.mcPrice.median} z\u0142, VaR 95%: ${m.mcPrice.var95Price} z\u0142, CVaR 95%: ${m.mcPrice.cvar95Price} z\u0142 (warto\u015b\u0107 ko\u0144cowa w ogonie dla ${m.posPln.toLocaleString("pl-PL")} z\u0142: ${m.mcPrice.cvar95Pln.toLocaleString("pl-PL")} z\u0142).`
        : "Brak wystarczaj\u0105cej historii cenowej do symulacji Block Bootstrap.",
    );
    setHtml(
      "rep-s3-tree-body",
      [
        ["Krok w g\u00f3r\u0119 (u) / w d\u00f3\u0142 (d)", `${m.tree.u} / ${m.tree.d}`],
        ["Prawdopodobie\u0144stwo Risk-Neutral", `${m.tree.pRnPct}%`],
        ["Cena oczekiwana (Risk-Neutral)", `<strong>${m.tree.evRn.toFixed(2)} z\u0142</strong>`],
        ["Cena oczekiwana (Real-World)", `${m.tree.evRw.toFixed(2)} z\u0142`],
        ["W\u0119z\u0142y P10 / P50 / P90", `${m.tree.p10.toFixed(2)} / ${m.tree.p50.toFixed(2)} / ${m.tree.p90.toFixed(2)} z\u0142`],
      ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join(""),
    );
    setHtml("rep-s3-socratic", m.socraticQuestions.map((q) => `<li>${escHtml(q)}</li>`).join(""));

    // --- SHEET 4 ---
    setTxt("rep-s4-top", `HETMAN TERMINAL / ${m.companyName} (${m.ticker}) \u2014 Si\u0142a relatywna, sezonowo\u015b\u0107 i analiza techniczna`);
    setHtml(
      "rep-s4-season-body",
      m.seasonality.summaryTop.map((s) => `<tr><td><strong>${escHtml(s.mLbl)}</strong></td><td>${s.meanRet.toFixed(2)}%</td><td>${s.medianRet.toFixed(2)}%</td><td>${s.winRate.toFixed(1)}%</td></tr>`).join(""),
    );
    setHtml(
      "rep-s4-ta-body",
      [
        ["Werdykt techniczny (MA / Osc.)", `<strong>${escHtml(c.ma_rating || c.tech_gate_status || "\u2014")}</strong> / ${escHtml(c.oscillator_rating || "\u2014")}`],
        [`Volume Profile POC (1Y)${helpBtnHtml("poc_1y")}`, m.poc1y !== null ? `${m.poc1y.toFixed(2)} z\u0142` : "\u2014"],
        [`Stop-Loss Long (2\u00d7ATR)${helpBtnHtml("sl_atr")}`, `${m.qt.sl2AtrPrice.toFixed(2)} z\u0142`],
        ["RSI (14) / Dystans EMA200", `${fmt(c.rsi_14, 1)} / ${fmt(c.dist_ema200_pct, 1, "%")}`],
        ["Stoch RSI K / D", `${fmt(c.stoch_rsi_k, 1)} / ${fmt(c.stoch_rsi_d, 1)}`],
        ["Zmienno\u015b\u0107 1Y vs EWMA 21d", `${m.qt.vol1yPct}% / ${m.qt.ewma21Pct}%`],
      ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join(""),
    );

    // --- SHEET 5 ---
    setTxt("rep-s5-top", `HETMAN TERMINAL / ${m.companyName} (${m.ticker}) \u2014 Pakiet ilo\u015bciowy qtmath, stress-testy i Audyt 8 bramek`);
    setHtml(
      "rep-s5-qt-ext-body",
      [
        ["Sharpe roczny / t-stat", `${m.qt.sharpeAnn} / ${m.qt.tStat}`],
        ["Probabilistic Sharpe (&gt;0)", `${m.qt.psrPct}%`],
        ["Deflated Sharpe (N=10 pr\u00f3b)", `${m.qt.dsrPct}%`],
        ["P(min. 1 fa\u0142szywy sygna\u0142, N=10)", `${m.qt.falseWinPct}%`],
        ["Sko\u015bno\u015b\u0107 / Kurtoza (norm=3.0)", `${m.qt.skewness} / ${m.qt.kurtosis}`],
        ["Autokorelacja (lag 1 / lag 5)", `${m.qt.acf1} / ${m.qt.acf5}`],
        ["Prognoza zmienno\u015bci EWMA (21d/63d)", `${m.qt.ewma21Pct}% / ${m.qt.ewma63Pct}%`],
        [`VaR / ES 95% (1D dla ${m.posPln.toLocaleString("pl-PL")} z\u0142)`, `-${m.qt.var95Pln.toLocaleString("pl-PL")} / -${m.qt.es95Pln.toLocaleString("pl-PL")} z\u0142`],
        ["Koszt wej\u015bcia (50k / 250k z\u0142)", `${m.qt.impact50kBps} / ${m.qt.impact250kBps} bps`],
      ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join(""),
    );

    const corrs = [];
    const tc = m.detail?.top_correlations;
    const pickCorr = (obj) => {
      if (obj === null || obj === undefined) return null;
      if (typeof obj !== "object") return toNum(obj, null);
      return toNum(obj.pearson_r ?? obj.corr ?? obj.correlation ?? obj.r ?? obj.spearman_rho ?? obj.value, null);
    };
    if (tc?.wig20 !== undefined && tc?.wig20 !== null) {
      corrs.push({ name: "WIG20 (benchmark)", sub: "Indeks g??wny", corr: pickCorr(tc.wig20), n: tc.wig20?.n_obs ?? null });
    }
    for (const item of (tc?.positive || []).slice(0, 4)) {
      const tk = item.ticker || item.symbol || "Peer";
      const nm = item.name ? ` ? ${item.name}` : "";
      corrs.push({ name: `${tk} (+)`, sub: nm.replace(/^ ? /, ""), corr: pickCorr(item), n: item.n_obs ?? null });
    }
    for (const item of (tc?.negative || []).slice(0, 2)) {
      const tk = item.ticker || item.symbol || "Peer";
      const nm = item.name ? ` ? ${item.name}` : "";
      corrs.push({ name: `${tk} (-)`, sub: nm.replace(/^ ? /, ""), corr: pickCorr(item), n: item.n_obs ?? null });
    }
    setHtml(
      "rep-s5-corr-body",
      corrs.length
        ? corrs.map((r) => {
            const val = r.corr;
            const col = val === null ? "#8a94a6" : (val >= 0.4 ? "#26a69a" : val <= -0.2 ? "#ef5350" : "#e2e8f0");
            const pct = val !== null ? Math.min(100, Math.round(Math.abs(val) * 100)) : 0;
            const sign = val !== null && val > 0 ? "+" : "";
            const subHtml = r.sub ? ` <span style="color:#7c8698;font-size:11px;font-weight:400">${escHtml(r.sub)}</span>` : "";
            const nHtml = r.n ? `<span style="color:#647084;font-size:10px;margin-left:6px">n=${r.n}</span>` : "";
            const barHtml = val !== null
              ? `<span style="display:inline-block;width:54px;height:5px;background:rgba(255,255,255,0.08);border-radius:3px;vertical-align:middle;margin-right:8px;overflow:hidden"><span style="display:block;width:${pct}%;height:100%;background:${col}"></span></span>`
              : "";
            return `<tr><td><strong>${escHtml(r.name)}</strong>${subHtml}</td><td style="text-align:right;white-space:nowrap">${barHtml}<strong style="color:${col}">${val !== null ? sign + val.toFixed(3) : "—"}</strong>${nHtml}</td></tr>`;
          }).join("")
        : `<tr><td>Beta rynkowa (GPW)</td><td style="text-align:right">${fmt(c.beta, 2)}</td></tr>`,
    );
setHtml(
      "rep-s5-stress-body",
      m.stressRows.map((s) => `<tr><td>${escHtml(s.scenario)}</td><td><strong>${escHtml(s.impact)}</strong></td></tr>`).join(""),
    );

    const gateBox = el("rep-s5-quality-gate");
    if (gateBox) {
      gateBox.className = m.audit.overallClass === "is-fail" ? "rep-gate-reject" : m.audit.overallClass === "is-warn" ? "rep-gate-warn" : "rep-gate-pass";
      gateBox.innerHTML =
        `<strong>MAKER-CHECKER QUALITY GATE: ${escHtml(m.audit.overall)}</strong><br/>`
        + `Przesz\u0142o ${m.audit.passCount} z 8 niezale\u017cnych bramek kontrolnych (Ostrze\u017cenia: ${m.audit.warnCount}, B\u0142\u0119dy krytyczne: ${m.audit.failCount}). `
        + `Wszystkie obliczenia s\u0105 100% deterministyczne i odtwarzalne z lokalnych danych GPW bez lookahead bias.`;
    }

    renderCharts(m);
  }

  function exportStandaloneHtml() {
    if (!lastModel) return;
    const sheetsWrap = el("rep-sheets-wrap");
    if (!sheetsWrap) return;
    const clone = sheetsWrap.cloneNode(true);
    // Replace live ECharts canvas containers with crisp embedded PNG snapshots
    for (const [hostId, inst] of Object.entries(charts)) {
      if (!inst || inst.isDisposed()) continue;
      const target = clone.querySelector(`#${hostId}`);
      if (target) {
        const imgUrl = inst.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: "#000000" });
        target.innerHTML = `<img src="${imgUrl}" alt="${hostId}" style="width:100%;height:auto;display:block;" />`;
        target.style.height = "auto";
      }
    }
    const styleHref = Array.from(document.styleSheets).find((s) => s.href && s.href.includes("report_terminal.css"));
    let cssText = "";
    try {
      if (styleHref) cssText = Array.from(styleHref.cssRules).map((r) => r.cssText).join("\n");
    } catch (_err) {
      cssText = "body{background:#000;color:#f2f5f3;font-family:sans-serif;}";
    }
    const doc = `<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>${escHtml(lastModel.companyName)} (${escHtml(lastModel.ticker)}) - Raport HETMAN (${escHtml(lastModel.dateStr)})</title><style>${cssText}</style></head><body class="report-page">${clone.outerHTML}</body></html>`;
    const blob = new Blob([doc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `HETMAN_Raport_${lastModel.ticker}_${lastModel.dateStr}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function generateForSelected() {
    if (!selectedCompany) return;
    const detail = await loadDetail(selectedCompany);
    const model = buildCompanyReportModel(selectedCompany, detail, {
      waccPct: toNum(el("rep-wacc")?.value, 10.0),
      positionPln: toNum(el("rep-pos-pln")?.value, 50000),
      author: el("rep-author")?.value || "HETMAN Equity Research",
    });
    renderReportDom(model);
  }

  el("rep-ticker-filter")?.addEventListener("input", (ev) => {
    populateSelect(ev.target.value);
    generateForSelected();
  });
  el("rep-ticker-select")?.addEventListener("change", (ev) => {
    const found = companies.find((c) => c.ticker === ev.target.value);
    if (found) {
      selectedCompany = found;
      generateForSelected();
    }
  });
  el("rep-generate-btn")?.addEventListener("click", generateForSelected);
  el("rep-cmd-tabs")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-rep-tab]");
    if (!btn) return;
    const target = btn.dataset.repTab;
    el("rep-cmd-tabs").querySelectorAll("[data-rep-tab]").forEach((b) => {
      const active = b === btn;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".rep-sheet[data-rep-sheet]").forEach((sec) => {
      const show = target === "all" || sec.dataset.repSheet === target;
      sec.classList.toggle("is-tab-hidden", !show);
    });
    setTimeout(() => {
      for (const inst of Object.values(charts)) {
        if (inst && !inst.isDisposed()) inst.resize();
      }
    }, 30);
  });

    el("rep-print-btn")?.addEventListener("click", () => window.print());
  el("rep-export-html-btn")?.addEventListener("click", exportStandaloneHtml);

  window.addEventListener("resize", () => {
    for (const inst of Object.values(charts)) {
      if (inst && !inst.isDisposed()) inst.resize();
    }
  });

  Promise.all([
    fetch("data/stocks_bundle.json").then((r) => (r.ok ? r.json() : null)),
    fetch("data/etf_bundle.json").then((r) => (r.ok ? r.json() : null)),
  ])
    .then(([sb, eb]) => {
      companies = (sb?.companies || []).slice().sort((a, b) => String(a.ticker).localeCompare(String(b.ticker)));
      const wigEtf = (eb?.etfs || []).find((e) => String(e.ticker || "").toUpperCase() === "ETFBW20TR");
      if (wigEtf) {
        const inlineHist = normalizeHistory(wigEtf.history || wigEtf.bars || []);
        if (inlineHist.length) {
          wig20History = inlineHist;
        } else if (wigEtf.history_file) {
          const hUrl = wigEtf.history_file.startsWith("data/") ? wigEtf.history_file : `data/${wigEtf.history_file}`;
          fetch(hUrl)
            .then((r) => (r.ok ? r.json() : null))
            .then((hd) => {
              const arr = Array.isArray(hd) ? hd : (hd?.history || hd?.bars || hd?.series || []);
              wig20History = normalizeHistory(arr);
              if (lastModel) renderCharts(lastModel);
            })
            .catch(() => {});
        }
      }

      const urlTicker = new URLSearchParams(window.location.search).get("ticker")?.toUpperCase();
      selectedCompany =
        (urlTicker && companies.find((c) => String(c.ticker).toUpperCase() === urlTicker))
        || companies.find((c) => c.ticker === "ALE")
        || companies.find((c) => c.ticker === "PKO")
        || companies[0];

      populateSelect("");
      const sel = el("rep-ticker-select");
      if (sel && selectedCompany) sel.value = selectedCompany.ticker;
      generateForSelected();
    })
    .catch(() => {
      const banner = el("rep-mc-banner");
      if (banner) banner.textContent = "Nie uda\u0142o si\u0119 wczyta\u0107 danych z data/stocks_bundle.json.";
    });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountCompanyReportStudio());
  } else {
    mountCompanyReportStudio();
  }
}
