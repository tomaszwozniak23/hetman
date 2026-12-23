/* HETMAN Portfolio Visualizer 1:1 Suite + Monte Carlo Engine */
const numFmt = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
const intFmt = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 });
const moneyFmt = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN", maximumFractionDigits: 0 });

const PALETTE = [
  "#2962ff", "#00c087", "#7c9cbf", "#3b7a8c", "#f59e0b",
  "#a78bfa", "#ec4899", "#38bdf8", "#84cc16", "#f97316",
];
const BENCH_COLOR = "#00c087";
const PORT_COLOR = "#2962ff";

const pvCharts = {};
let cpiCachePromise = null;
let currentState = null;
let activeSubTab = "summary";
let growthLogScale = false;
let growthInflAdj = false;
let rollingWindowMonths = 36;
let monthFilterYear = "ALL";
let mcConfig = {
  runs: 2000,
  years: 15,
  method: "bootstrap",
  monthlyFlow: 0,
  realMode: true,
  logScale: false,
  annualInflPct: 3.5,
};

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isFin = (v) => typeof v === "number" && Number.isFinite(v);
const fmtPct = (v, d = 2, signed = false) => (!isFin(v) ? "—" : `${signed && v > 0 ? "+" : ""}${v.toFixed(d).replace(".", ",")}%`);
const fmtNum = (v, d = 2) => (!isFin(v) ? "—" : v.toFixed(d).replace(".", ","));
const fmtPln = (v) => (!isFin(v) ? "—" : moneyFmt.format(v));
const fmtDateYm = (ym) => {
  if (!ym) return "—";
  const [y, m] = String(ym).split("-");
  const names = ["Sty", "Lut", "Mar", "Kwi", "Maj", "Cze", "Lip", "Sie", "Wrz", "Paź", "Lis", "Gru"];
  const mi = Number(m) - 1;
  return mi >= 0 && mi < 12 ? `${names[mi]} ${y}` : ym;
};
const fmtMonthsLen = (m) => {
  if (!isFin(m) || m <= 0) return "—";
  const y = Math.floor(m / 12);
  const rem = m % 12;
  if (y === 0) return `${rem} mies.`;
  if (rem === 0) return `${y} ${y === 1 ? "rok" : y < 5 ? "lata" : "lat"}`;
  return `${y} r. ${rem} mies.`;
};

function mean(arr) {
  const f = arr.filter(isFin);
  return f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0;
}
function sampleStd(arr) {
  const f = arr.filter(isFin);
  if (f.length < 2) return 0;
  const m = mean(f);
  return Math.sqrt(f.reduce((s, x) => s + (x - m) ** 2, 0) / (f.length - 1));
}
function percentile(arr, p) {
  const s = arr.filter(isFin).sort((a, b) => a - b);
  if (!s.length) return 0;
  const pos = (s.length - 1) * Math.max(0, Math.min(1, p));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
function skewness(arr) {
  const f = arr.filter(isFin);
  const n = f.length;
  if (n < 3) return null;
  const m = mean(f);
  const sd = sampleStd(f);
  if (sd <= 1e-12) return 0;
  const sum3 = f.reduce((acc, x) => acc + ((x - m) / sd) ** 3, 0);
  return (n / ((n - 1) * (n - 2))) * sum3;
}
function excessKurtosis(arr) {
  const f = arr.filter(isFin);
  const n = f.length;
  if (n < 4) return null;
  const m = mean(f);
  const sd = sampleStd(f);
  if (sd <= 1e-12) return 0;
  const sum4 = f.reduce((acc, x) => acc + ((x - m) / sd) ** 4, 0);
  const term1 = (n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3)) * sum4;
  const term2 = (3 * (n - 1) ** 2) / ((n - 2) * (n - 3));
  return term1 - term2;
}
function pearson(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i += 1) {
    const xa = a[i] - ma, xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const den = Math.sqrt(da * db);
  return den > 1e-12 ? num / den : 0;
}

// ============================================================
// 1. POLSKI INDEKS INFLACJI CPI (GUS DBW + EUROSTAT HICP)
// ============================================================
async function loadPolishCpiMap() {
  if (!cpiCachePromise) {
    cpiCachePromise = (async () => {
      try {
        const res = await fetch("data/macro_lab_bundle.json", { cache: "no-store" });
        if (!res.ok) return new Map();
        const data = await res.json();
        const series = Array.isArray(data?.series) ? data.series : [];
        const cpiIdx = series.find((s) => s.id === "GUS_DBW_CPI_IDX")?.values || [];
        const hicpYoy = series.find((s) => s.id === "EU_HICP_PL")?.values || [];

        const map = new Map(); // YYYY-MM -> index level
        cpiIdx.forEach((pt) => {
          const ym = String(pt.date || "").slice(0, 7);
          const v = Number(pt.value);
          if (ym.length === 7 && Number.isFinite(v) && v > 0) map.set(ym, v);
        });
        // Backfill sprzed 2020 za pomoca EU_HICP_PL (r/r %)
        const hicpMap = new Map();
        hicpYoy.forEach((pt) => {
          const ym = String(pt.date || "").slice(0, 7);
          const v = Number(pt.value);
          if (ym.length === 7 && Number.isFinite(v)) hicpMap.set(ym, v);
        });
        const sortedCpiMonths = [...map.keys()].sort();
        if (sortedCpiMonths.length && hicpMap.size) {
          let curYm = sortedCpiMonths[0];
          let curVal = map.get(curYm);
          const allHicpMonths = [...hicpMap.keys()].sort().reverse();
          for (const ym of allHicpMonths) {
            if (ym >= curYm) continue;
            const yoy = hicpMap.get(ym) ?? 2.5;
            const mRate = (1 + yoy / 100) ** (1 / 12) - 1;
            curVal = curVal / (1 + mRate);
            map.set(ym, curVal);
            curYm = ym;
          }
        }
        return map;
      } catch {
        return new Map();
      }
    })();
  }
  return cpiCachePromise;
}

// ============================================================
// 2. AGREGACJA DZIENNYCH SZEREGOW DO MIESIECZNYCH (1:1 PV)
// ============================================================
function buildMonthlyData(pvRaw, cpiMap) {
  const {
    dates,
    portfolio_daily_returns: pDaily,
    benchmark_daily_returns: bDaily,
    asset_daily_returns: aDaily,
    asset_weights: weights,
    asset_tickers: tickers,
    asset_names: names,
    asset_types: types,
    asset_sectors: sectors,
    asset_ter_pct: ters,
    initial_capital: initialCapital,
    rf_annual: rfAnnual,
    benchmark_main: benchmarkName,
  } = pvRaw;

  const nAssets = tickers.length;
  const groups = new Map();
  for (let i = 0; i < dates.length; i += 1) {
    const ym = String(dates[i]).slice(0, 7);
    if (!groups.has(ym)) {
      groups.set(ym, { p: 1, b: 1, a: Array(nAssets).fill(1), days: 0 });
    }
    const g = groups.get(ym);
    g.p *= (1 + (Number(pDaily[i]) || 0));
    g.b *= (1 + (Number(bDaily[i]) || 0));
    const row = aDaily[i] || [];
    for (let k = 0; k < nAssets; k += 1) {
      g.a[k] *= (1 + (Number(row[k]) || 0));
    }
    g.days += 1;
  }

  const months = [...groups.keys()].sort();
  const portRet = [];
  const benchRet = [];
  const assetRet = Array.from({ length: nAssets }, () => []);
  const inflMonthly = [];

  // Zbuduj szereg inflacji miesiecznej dopasowany do months
  const cpiKeys = [...cpiMap.keys()].sort();
  let lastKnownCpi = cpiKeys.length ? cpiMap.get(cpiKeys[0]) : 100;
  let prevCpi = null;
  months.forEach((ym) => {
    const g = groups.get(ym);
    portRet.push(g.p - 1);
    benchRet.push(g.b - 1);
    for (let k = 0; k < nAssets; k += 1) {
      assetRet[k].push(g.a[k] - 1);
    }
    const cpiVal = cpiMap.get(ym);
    if (isFin(cpiVal)) {
      const mInf = prevCpi ? (cpiVal / prevCpi - 1) : 0.0028;
      inflMonthly.push(mInf);
      prevCpi = cpiVal;
      lastKnownCpi = cpiVal;
    } else {
      const fallback = 0.0028; // ~3.4% r/r gdy brak odczytu
      inflMonthly.push(fallback);
      prevCpi = (prevCpi || lastKnownCpi) * (1 + fallback);
    }
  });

  // Krzywe nominalne i realne (korekta CPI PL)
  const portWealth = [];
  const benchWealth = [];
  const portRealWealth = [];
  const benchRealWealth = [];
  const cpiCum = [];
  let wp = initialCapital, wb = initialCapital, cpiFactor = 1;
  for (let i = 0; i < months.length; i += 1) {
    wp *= (1 + portRet[i]);
    wb *= (1 + benchRet[i]);
    cpiFactor *= (1 + inflMonthly[i]);
    portWealth.push(wp);
    benchWealth.push(wb);
    portRealWealth.push(wp / cpiFactor);
    benchRealWealth.push(wb / cpiFactor);
    cpiCum.push(cpiFactor);
  }

  // Zwroty roczne + inflacja roczna
  const yearBuckets = new Map();
  for (let i = 0; i < months.length; i += 1) {
    const yr = months[i].slice(0, 4);
    if (!yearBuckets.has(yr)) {
      yearBuckets.set(yr, { p: 1, b: 1, inf: 1, a: Array(nAssets).fill(1), endP: portWealth[i], endB: benchWealth[i], months: 0 });
    }
    const yb = yearBuckets.get(yr);
    yb.p *= (1 + portRet[i]);
    yb.b *= (1 + benchRet[i]);
    yb.inf *= (1 + inflMonthly[i]);
    for (let k = 0; k < nAssets; k += 1) yb.a[k] *= (1 + assetRet[k][i]);
    yb.endP = portWealth[i];
    yb.endB = benchWealth[i];
    yb.months += 1;
  }
  const annualRows = [...yearBuckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([year, yb]) => ({
    year,
    inflationPct: (yb.inf - 1) * 100,
    portPct: (yb.p - 1) * 100,
    portBalance: yb.endP,
    benchPct: (yb.b - 1) * 100,
    benchBalance: yb.endB,
    activePct: (yb.p - yb.b) * 100,
    assetsPct: yb.a.map((v) => (v - 1) * 100),
    months: yb.months,
  }));

  return {
    months,
    initialCapital,
    rfAnnual,
    benchmarkName,
    weights,
    tickers,
    names,
    types,
    sectors,
    ters,
    portRet,
    benchRet,
    assetRet,
    inflMonthly,
    portWealth,
    benchWealth,
    portRealWealth,
    benchRealWealth,
    annualRows,
  };
}

// ============================================================
// 3. KALKULATOR 27 METRYK RYZYKA & OBSUNIEC (1:1 PV)
// ============================================================
function computeDrawdowns(months, wealth, initialCapital) {
  const underwater = [];
  let peak = initialCapital;
  let peakIdx = -1;
  let active = null;
  const episodes = [];

  for (let i = 0; i < wealth.length; i += 1) {
    const w = wealth[i];
    if (w >= peak) {
      underwater.push(0);
      if (active) {
        active.recoveryBy = months[i];
        active.recoveryMonths = i - active.troughIdx;
        active.underwaterMonths = i - active.startIdx + 1;
        episodes.push(active);
        active = null;
      }
      peak = w;
      peakIdx = i;
    } else {
      const dd = (w / peak - 1) * 100;
      underwater.push(dd);
      if (!active) {
        active = {
          start: months[i],
          startIdx: i,
          trough: months[i],
          troughIdx: i,
          drawdownPct: dd,
          lengthMonths: 1,
          recoveryBy: null,
          recoveryMonths: null,
          underwaterMonths: null,
        };
      }
      if (dd < active.drawdownPct) {
        active.drawdownPct = dd;
        active.trough = months[i];
        active.troughIdx = i;
        active.lengthMonths = i - active.startIdx + 1;
      }
    }
  }
  if (active) {
    active.underwaterMonths = wealth.length - active.startIdx;
    episodes.push(active);
  }
  episodes.sort((a, b) => a.drawdownPct - b.drawdownPct);
  const maxDd = underwater.length ? Math.min(0, ...underwater) : 0;
  return { underwater, episodes, top10: episodes.slice(0, 10), maxDd };
}

function solveWithdrawalRate(monthlyReturns, inflMonthly, targetRatio) {
  // Binary search na stala realna stope wyplaty rocznej (SWR: targetRatio=0, PWR: targetRatio=1)
  if (monthlyReturns.length < 12) return null;
  let lo = 0, hi = 0.40;
  for (let iter = 0; iter < 32; iter += 1) {
    const mid = (lo + hi) / 2;
    let bal = 1.0;
    let cpi = 1.0;
    let survived = true;
    for (let i = 0; i < monthlyReturns.length; i += 1) {
      cpi *= (1 + (inflMonthly[i] || 0));
      const withdrawal = (mid / 12) * cpi;
      bal = bal * (1 + monthlyReturns[i]) - withdrawal;
      if (bal < 0) { survived = false; break; }
    }
    const realEnd = bal / cpi;
    if (survived && realEnd >= targetRatio) lo = mid;
    else hi = mid;
  }
  return lo * 100;
}

function computeSeriesMetrics(returns, benchReturns, inflMonthly, initialCapital, rfAnnual, months) {
  const n = returns.length;
  const rfMonthly = (1 + rfAnnual) ** (1 / 12) - 1;
  const wealth = [];
  let w = initialCapital;
  for (let i = 0; i < n; i += 1) { w *= (1 + returns[i]); wealth.push(w); }
  const endBalance = wealth[n - 1] ?? initialCapital;
  const totalReturnPct = (endBalance / initialCapital - 1) * 100;

  const meanM = mean(returns);
  const meanAnn = ((1 + meanM) ** 12 - 1) * 100;
  const geomM = n ? (Math.max(1e-9, endBalance / initialCapital) ** (1 / n) - 1) : 0;
  const cagr = ((1 + geomM) ** 12 - 1) * 100;

  const stdM = sampleStd(returns);
  const stdAnn = stdM * Math.sqrt(12) * 100;
  const downSq = returns.reduce((s, r) => s + Math.min(0, r) ** 2, 0);
  const downDevM = n ? Math.sqrt(downSq / n) : 0;

  const ddInfo = computeDrawdowns(months, wealth, initialCapital);
  const maxDdPct = ddInfo.maxDd;

  const sharpe = stdM > 1e-12 ? ((meanM - rfMonthly) / stdM) * Math.sqrt(12) : 0;
  const sortino = downDevM > 1e-12 ? ((meanM - rfMonthly) / downDevM) * Math.sqrt(12) : 0;
  const calmar = Math.abs(maxDdPct) > 1e-6 ? cagr / Math.abs(maxDdPct) : 0;

  // Relatywne wzgledem benchmarku
  const corr = benchReturns ? pearson(returns, benchReturns) : 1;
  const varB = benchReturns ? sampleStd(benchReturns) ** 2 : 0;
  const covPB = benchReturns ? (() => {
    const mp = mean(returns), mb = mean(benchReturns);
    let s = 0;
    for (let i = 0; i < n; i += 1) s += (returns[i] - mp) * (benchReturns[i] - mb);
    return n > 1 ? s / (n - 1) : 0;
  })() : varB;
  const beta = benchReturns && varB > 1e-12 ? covPB / varB : 1;
  const meanB = benchReturns ? mean(benchReturns) : meanM;
  const alphaM = (meanM - rfMonthly) - beta * (meanB - rfMonthly);
  const alphaAnn = ((1 + alphaM) ** 12 - 1) * 100;
  const r2 = (corr ** 2) * 100;
  const treynor = Math.abs(beta) > 1e-6 ? (((meanM - rfMonthly) * 12) / beta) * 100 : null;
  const stdBAnn = benchReturns ? sampleStd(benchReturns) * Math.sqrt(12) : stdAnn / 100;
  const m2 = (rfAnnual + sharpe * stdBAnn) * 100;

  let activeReturn = null, trackingError = null, infoRatio = null;
  let upsideCapture = 100, downsideCapture = 100;
  if (benchReturns && benchReturns !== returns) {
    const bEnd = benchReturns.reduce((acc, r) => acc * (1 + r), 1);
    const bCagr = ((Math.max(1e-9, bEnd) ** (12 / Math.max(1, n))) - 1) * 100;
    activeReturn = cagr - bCagr;
    const diffs = returns.map((r, i) => r - benchReturns[i]);
    trackingError = sampleStd(diffs) * Math.sqrt(12) * 100;
    infoRatio = trackingError > 1e-6 ? activeReturn / trackingError : 0;

    const upIdx = benchReturns.map((b, i) => (b > 0 ? i : -1)).filter((i) => i >= 0);
    const dnIdx = benchReturns.map((b, i) => (b < 0 ? i : -1)).filter((i) => i >= 0);
    if (upIdx.length) {
      const pUp = upIdx.reduce((a, i) => a * (1 + returns[i]), 1) ** (12 / upIdx.length) - 1;
      const bUp = upIdx.reduce((a, i) => a * (1 + benchReturns[i]), 1) ** (12 / upIdx.length) - 1;
      upsideCapture = Math.abs(bUp) > 1e-9 ? (pUp / bUp) * 100 : 100;
    }
    if (dnIdx.length) {
      const pDn = dnIdx.reduce((a, i) => a * (1 + returns[i]), 1) ** (12 / dnIdx.length) - 1;
      const bDn = dnIdx.reduce((a, i) => a * (1 + benchReturns[i]), 1) ** (12 / dnIdx.length) - 1;
      downsideCapture = Math.abs(bDn) > 1e-9 ? (pDn / bDn) * 100 : 100;
    }
  }

  // VaR / CVaR 5% (miesieczne, jako dodatni % straty jak w PV)
  const q05 = percentile(returns, 0.05);
  const histVar5 = Math.max(0, -q05 * 100);
  const analVar5 = Math.max(0, -(meanM - 1.6448536 * stdM) * 100);
  const tail = returns.filter((r) => r <= q05);
  const cvar5 = Math.max(0, -(tail.length ? mean(tail) : q05) * 100);

  const posCount = returns.filter((r) => r > 0).length;
  const posList = returns.filter((r) => r > 0);
  const negList = returns.filter((r) => r < 0);
  const gainLoss = posList.length && negList.length ? mean(posList) / Math.abs(mean(negList)) : null;

  const swr = solveWithdrawalRate(returns, inflMonthly, 0);
  const pwr = solveWithdrawalRate(returns, inflMonthly, 1);

  // Best / Worst year
  const yMap = new Map();
  months.forEach((ym, i) => {
    const y = ym.slice(0, 4);
    yMap.set(y, (yMap.get(y) ?? 1) * (1 + returns[i]));
  });
  const yArr = [...yMap.entries()].map(([year, fac]) => ({ year, pct: (fac - 1) * 100 }));
  yArr.sort((a, b) => b.pct - a.pct);
  const bestYear = yArr[0] || { year: "—", pct: 0 };
  const worstYear = yArr[yArr.length - 1] || { year: "—", pct: 0 };

  return {
    startBalance: initialCapital,
    endBalance,
    totalReturnPct,
    meanMonthlyPct: meanM * 100,
    meanAnnualPct: meanAnn,
    geomMonthlyPct: geomM * 100,
    cagrPct: cagr,
    stdMonthlyPct: stdM * 100,
    stdAnnualPct: stdAnn,
    downDevMonthlyPct: downDevM * 100,
    maxDdPct,
    corr,
    beta,
    alphaAnnPct: alphaAnn,
    r2Pct: r2,
    sharpe,
    sortino,
    treynorPct: treynor,
    calmar,
    m2Pct: m2,
    activeReturnPct: activeReturn,
    trackingErrorPct: trackingError,
    infoRatio,
    skew: skewness(returns),
    kurt: excessKurtosis(returns),
    histVar5Pct: histVar5,
    analVar5Pct: analVar5,
    cvar5Pct: cvar5,
    upsideCapturePct: upsideCapture,
    downsideCapturePct: downsideCapture,
    swrPct: swr,
    pwrPct: pwr,
    posCount,
    totalPeriods: n,
    posPct: n ? (posCount / n) * 100 : 0,
    gainLoss,
    bestYear,
    worstYear,
    ddInfo,
  };
}

function trailingMetric(returns, months, lastN, annualize = false) {
  if (!returns.length) return null;
  if (lastN === "YTD") {
    const lastYear = months[months.length - 1].slice(0, 4);
    const slice = returns.filter((_, i) => months[i].startsWith(lastYear));
    if (!slice.length) return null;
    return (slice.reduce((a, r) => a * (1 + r), 1) - 1) * 100;
  }
  if (lastN === "FULL") {
    const prod = returns.reduce((a, r) => a * (1 + r), 1);
    return annualize ? ((Math.max(1e-9, prod) ** (12 / returns.length)) - 1) * 100 : (prod - 1) * 100;
  }
  if (returns.length < lastN) return null;
  const slice = returns.slice(-lastN);
  const prod = slice.reduce((a, r) => a * (1 + r), 1);
  return annualize ? ((Math.max(1e-9, prod) ** (12 / lastN)) - 1) * 100 : (prod - 1) * 100;
}

function trailingStd(returns, lastN) {
  if (returns.length < lastN) return null;
  return sampleStd(returns.slice(-lastN)) * Math.sqrt(12) * 100;
}

function computeRollingSeries(returns, months, windowMonths) {
  const outDates = [];
  const outVals = [];
  if (returns.length < windowMonths) return { dates: outDates, values: outVals, avg: null, high: null, low: null };
  for (let i = windowMonths - 1; i < returns.length; i += 1) {
    let prod = 1;
    for (let j = i - windowMonths + 1; j <= i; j += 1) prod *= (1 + returns[j]);
    const ann = (Math.max(1e-9, prod) ** (12 / windowMonths) - 1) * 100;
    outDates.push(months[i]);
    outVals.push(ann);
  }
  return {
    dates: outDates,
    values: outVals,
    avg: mean(outVals),
    high: Math.max(...outVals),
    low: Math.min(...outVals),
  };
}

// ============================================================
// 4. SILNIK MONTE CARLO (BOOTSTRAP BLOKOWY 3M + PARAMETRYCZNY)
// ============================================================
function runMonteCarlo(mData, cfg) {
  const runs = Math.max(200, Math.min(5000, Number(cfg.runs) || 2000));
  const years = Math.max(1, Math.min(40, Number(cfg.years) || 15));
  const steps = years * 12;
  const startCap = mData.initialCapital;
  const flow = Number(cfg.monthlyFlow) || 0;
  const mInfl = cfg.realMode ? ((1 + (Number(cfg.annualInflPct) || 3.5) / 100) ** (1 / 12) - 1) : 0;
  const hist = mData.portRet;
  const nHist = hist.length;
  const mu = mean(hist);
  const sig = Math.max(1e-6, sampleStd(hist));

  // Macierz wartosci rocznych (years + 1 kolumn: rok 0..years)
  const yearlyMatrix = Array.from({ length: years + 1 }, () => new Float64Array(runs));
  const finalWealth = new Float64Array(runs);
  const maxDds = new Float64Array(runs);
  const worstYears = new Float64Array(runs);
  const cagrs = new Float64Array(runs);
  const totalContributed = startCap + Math.max(0, flow) * steps;
  const inflTarget = startCap * ((1 + (Number(cfg.annualInflPct) || 3.5) / 100) ** years) + Math.max(0, flow) * steps;

  let spareGauss = null;
  const randNormal = () => {
    if (spareGauss !== null) { const v = spareGauss; spareGauss = null; return v; }
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    spareGauss = mag * Math.sin(2.0 * Math.PI * v);
    return mag * Math.cos(2.0 * Math.PI * v);
  };

  const blockLen = Math.min(3, Math.max(1, nHist));
  for (let r = 0; r < runs; r += 1) {
    let w = startCap;
    let peak = startCap;
    let worstDd = 0;
    let yrStartW = startCap;
    let worstYr = 0;
    yearlyMatrix[0][r] = startCap;

    let blockStart = 0;
    let blockPos = blockLen;

    for (let m = 1; m <= steps; m += 1) {
      let ret;
      if (cfg.method === "parametric") {
        const logMu = Math.log(Math.max(0.05, 1 + mu)) - 0.5 * sig * sig;
        ret = Math.exp(logMu + sig * randNormal()) - 1;
      } else {
        if (blockPos >= blockLen) {
          blockStart = Math.floor(Math.random() * nHist);
          blockPos = 0;
        }
        ret = hist[(blockStart + blockPos) % nHist];
        blockPos += 1;
      }
      const effRet = (1 + ret) / (1 + mInfl) - 1;
      w = Math.max(0, w * (1 + effRet) + flow);
      if (w > peak) peak = w;
      if (peak > 0) {
        const dd = (w / peak - 1) * 100;
        if (dd < worstDd) worstDd = dd;
      }
      if (m % 12 === 0) {
        const yrIdx = m / 12;
        yearlyMatrix[yrIdx][r] = w;
        if (yrStartW > 0) {
          const yrRet = (w / yrStartW - 1) * 100;
          if (yrIdx === 1 || yrRet < worstYr) worstYr = yrRet;
        }
        yrStartW = w;
      }
    }
    finalWealth[r] = w;
    maxDds[r] = worstDd;
    worstYears[r] = worstYr;
    const baseForCagr = Math.max(1, totalContributed);
    cagrs[r] = ((Math.max(1, w) / baseForCagr) ** (1 / years) - 1) * 100;
  }

  const pctKeys = [5, 10, 25, 50, 75, 90, 95];
  const trajectories = Object.fromEntries(pctKeys.map((k) => [k, []]));
  const yearLabels = [];
  for (let y = 0; y <= years; y += 1) {
    yearLabels.push(`Rok ${y}`);
    const col = Array.from(yearlyMatrix[y]).sort((a, b) => a - b);
    pctKeys.forEach((k) => trajectories[k].push(percentile(col, k / 100)));
  }

  const finalArr = Array.from(finalWealth);
  const ddArr = Array.from(maxDds);
  const wyArr = Array.from(worstYears);
  const cagrArr = Array.from(cagrs);

  const summaryRows = pctKeys.map((k) => ({
    pct: `P${k}`,
    endBalance: percentile(finalArr, k / 100),
    cagrPct: percentile(cagrArr, k / 100),
    maxDdPct: percentile(ddArr, (100 - k) / 100), // nizsze P -> glebszy DD
    worstYearPct: percentile(wyArr, k / 100),
  }));

  const probProfit = (finalArr.filter((v) => v >= totalContributed).length / runs) * 100;
  const probBeatInfl = (finalArr.filter((v) => v >= (cfg.realMode ? totalContributed : inflTarget)).length / runs) * 100;
  const probDd20 = (ddArr.filter((v) => v <= -20).length / runs) * 100;
  const probDd30 = (ddArr.filter((v) => v <= -30).length / runs) * 100;
  const probRuined = (finalArr.filter((v) => v <= 1).length / runs) * 100;

  // Histogram kapitału końcowego (przyciety do P98, zeby outliery nie splaszczyly slupkow)
  const hiCap = Math.max(startCap * 1.2, percentile(finalArr, 0.97));
  const loCap = Math.max(0, percentile(finalArr, 0.01));
  const bins = 24;
  const step = Math.max(1, (hiCap - loCap) / bins);
  const histLabels = [];
  const histCounts = Array(bins).fill(0);
  for (let b = 0; b < bins; b += 1) {
    const edge = loCap + b * step;
    histLabels.push(edge >= 1000 ? `${Math.round(edge / 1000)}k` : `${Math.round(edge)}`);
  }
  finalArr.forEach((v) => {
    const idx = Math.max(0, Math.min(bins - 1, Math.floor((v - loCap) / step)));
    histCounts[idx] += 1;
  });

  return {
    runs,
    years,
    yearLabels,
    trajectories,
    summaryRows,
    medianEnd: percentile(finalArr, 0.5),
    p10End: percentile(finalArr, 0.1),
    p90End: percentile(finalArr, 0.9),
    medianDd: percentile(ddArr, 0.5),
    probProfit,
    probBeatInfl,
    probDd20,
    probDd30,
    probRuined,
    histLabels,
    histCounts,
    histPcts: histCounts.map((c) => Number(((c / runs) * 100).toFixed(2))),
  };
}

// ============================================================
// 5. HELPERY ECHARTS
// ============================================================
function getChart(id) {
  const el = document.getElementById(id);
  if (!el || !window.echarts) return null;
  if (pvCharts[id] && pvCharts[id].getDom() !== el) {
    try { pvCharts[id].dispose(); } catch {}
    delete pvCharts[id];
  }
  if (!pvCharts[id]) {
    pvCharts[id] = window.echarts.init(el);
  }
  return pvCharts[id];
}

function baseOpts() {
  return {
    backgroundColor: "transparent",
    animation: false,
    textStyle: { color: "#9aa4b2", fontFamily: "Inter, sans-serif" },
    grid: { top: 34, right: 24, bottom: 38, left: 68 },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#141923",
      borderColor: "#2d3545",
      textStyle: { color: "#f1f5f9", fontSize: 12 },
    },
    xAxis: {
      type: "category",
      axisLine: { lineStyle: { color: "#2a303c" } },
      axisLabel: { color: "#8c96a8", hideOverlap: true },
    },
    yAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } },
      axisLabel: { color: "#8c96a8" },
    },
  };
}

export function resizePortfolioVisualizerCharts() {
  Object.values(pvCharts).forEach((ch) => {
    try { ch?.resize(); } catch {}
  });
}

// ============================================================
// 6. RENDEROWANIE POSZCZEGOLNYCH PODZAKLADEK
// ============================================================
function renderSummaryTab(st) {
  const { mData, portMetrics: pm, benchMetrics: bm, result } = st;
  const host = document.getElementById("pv-panel-summary");
  if (!host) return;

  const allocRows = mData.tickers.map((t, i) => `
    <tr>
      <td><span class="pv-dot" style="background:${PALETTE[i % PALETTE.length]}"></span><b>${esc(t)}</b></td>
      <td>${esc(mData.names[i])}</td>
      <td class="num">${fmtPct(mData.weights[i] * 100)}</td>
    </tr>`).join("");

  const benchRel = pm.cagrPct - bm.cagrPct;
  const worstDdEp = pm.ddInfo.episodes[0];
  const benchDdEp = bm.ddInfo.episodes[0];

  const perfSummaryRows = [
    ["Kapitał początkowy", fmtPln(pm.startBalance), fmtPln(bm.startBalance)],
    ["Kapitał końcowy", fmtPln(pm.endBalance), fmtPln(bm.endBalance)],
    ["Roczna stopa zwrotu (CAGR)", fmtPct(pm.cagrPct, 2, true), fmtPct(bm.cagrPct, 2, true)],
    ["Odchylenie standardowe (r/r)", fmtPct(pm.stdAnnualPct), fmtPct(bm.stdAnnualPct)],
    ["Najlepszy rok", `${fmtPct(pm.bestYear.pct, 2, true)} (${pm.bestYear.year})`, `${fmtPct(bm.bestYear.pct, 2, true)} (${bm.bestYear.year})`],
    ["Najgorszy rok", `${fmtPct(pm.worstYear.pct, 2, true)} (${pm.worstYear.year})`, `${fmtPct(bm.worstYear.pct, 2, true)} (${bm.worstYear.year})`],
    ["Maksymalne obsunięcie (Max DD)", fmtPct(pm.maxDdPct), fmtPct(bm.maxDdPct)],
    ["Wskaźnik Sharpe'a", fmtNum(pm.sharpe), fmtNum(bm.sharpe)],
    ["Wskaźnik Sortino", fmtNum(pm.sortino), fmtNum(bm.sortino)],
    ["Aktywny zwrot (Active Return)", fmtPct(pm.activeReturnPct, 2, true), "—"],
    ["Tracking Error", fmtPct(pm.trackingErrorPct), "—"],
    ["Information Ratio", fmtNum(pm.infoRatio), "—"],
    ["Korelacja z benchmarkiem", fmtNum(pm.corr), "1,00"],
  ];

  const trailingRows = [
    { name: "Portfel", ret: mData.portRet },
    { name: mData.benchmarkName, ret: mData.benchRet },
  ].map((row) => `
    <tr>
      <td><b>${esc(row.name)}</b></td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, 3, false), 2, true)}</td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, "YTD", false), 2, true)}</td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, 12, false), 2, true)}</td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, 36, true), 2, true)}</td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, 60, true), 2, true)}</td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, 120, true), 2, true)}</td>
      <td class="num">${fmtPct(trailingMetric(row.ret, mData.months, "FULL", true), 2, true)}</td>
      <td class="num">${fmtPct(trailingStd(row.ret, 36))}</td>
      <td class="num">${fmtPct(trailingStd(row.ret, 60))}</td>
    </tr>`).join("");

  host.innerHTML = `
    <div class="pv-grid-2">
      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Alokacja portfela (${fmtDateYm(mData.months[0])} – ${fmtDateYm(mData.months.at(-1))})</span></div>
        <div class="pv-alloc-layout">
          <div id="pv-alloc-donut" class="pv-chart-sm"></div>
          <div class="term-table-wrap"><table class="term-table pf-table"><thead><tr><th>Ticker</th><th>Nazwa</th><th class="num">Waga</th></tr></thead><tbody>${allocRows}</tbody></table></div>
        </div>
      </div>

      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Highlights · Portfel vs ${esc(mData.benchmarkName)}</span></div>
        <div class="pv-highlights">
          <div class="pv-hl-box">
            <span class="pv-hl-eyebrow">Zwrot zannualizowany (CAGR)</span>
            <strong class="${pm.cagrPct >= 0 ? "text-pos" : "text-neg"}">${fmtPct(pm.cagrPct, 2, true)}</strong>
            <small>Względem ${esc(mData.benchmarkName)}: <b class="${benchRel >= 0 ? "text-pos" : "text-neg"}">${fmtPct(benchRel, 2, true)}</b></small>
          </div>
          <div class="pv-hl-box">
            <span class="pv-hl-eyebrow">Zmienność i obsunięcie</span>
            <strong>${fmtPct(pm.stdAnnualPct)}</strong>
            <small>Max Drawdown: <b class="text-neg">${fmtPct(pm.maxDdPct)}</b></small>
          </div>
          <div class="pv-hl-box">
            <span class="pv-hl-eyebrow">Efektywność (Sharpe / Capture)</span>
            <strong>${fmtNum(pm.sharpe)}</strong>
            <small>Up / Down Capture: <b>${fmtNum(pm.upsideCapturePct, 1)}%</b> / <b>${fmtNum(pm.downsideCapturePct, 1)}%</b></small>
          </div>
        </div>
        <div class="pv-narrative">
          <p><b>Wzrost portfela:</b> ${fmtPln(pm.startBalance)} zainwestowane w ${fmtDateYm(mData.months[0])} urosło do <b>${fmtPln(pm.endBalance)}</b> na koniec ${fmtDateYm(mData.months.at(-1))} (zwrot skumulowany <b>${fmtPct(pm.totalReturnPct, 2, true)}</b>). W tym samym czasie ${esc(mData.benchmarkName)} osiągnął <b>${fmtPln(bm.endBalance)}</b> (${fmtPct(bm.totalReturnPct, 2, true)}).</p>
          <p><b>Zwrot:</b> Portfel generował <b>${fmtPct(pm.cagrPct, 2, true)}</b> rocznie przy <b>${pm.posCount} z ${pm.totalPeriods}</b> dodatnich miesięcy (${fmtPct(pm.posPct)}). Najlepszy rok: <b>${pm.bestYear.year}</b> (${fmtPct(pm.bestYear.pct, 2, true)}), najgorszy: <b>${pm.worstYear.year}</b> (${fmtPct(pm.worstYear.pct, 2, true)}).</p>
          <p><b>Ryzyko:</b> Najgłębsze obsunięcie wyniosło <b>${fmtPct(pm.maxDdPct)}</b>${worstDdEp ? ` (${fmtDateYm(worstDdEp.start)}–${fmtDateYm(worstDdEp.trough)}, odbudowa: ${worstDdEp.recoveryBy ? fmtMonthsLen(worstDdEp.recoveryMonths) : "w trakcie"})` : ""}, wobec <b>${fmtPct(bm.maxDdPct)}</b> dla benchmarku${benchDdEp ? ` (${fmtDateYm(benchDdEp.start)}–${fmtDateYm(benchDdEp.trough)})` : ""}. Portfel przechwycił <b>${fmtNum(pm.upsideCapturePct, 1)}%</b> wzrostów i <b>${fmtNum(pm.downsideCapturePct, 1)}%</b> spadków rynku.</p>
        </div>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Performance Summary · Portfel vs ${esc(mData.benchmarkName)}</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Metryka</th><th class="num">Portfel</th><th class="num">${esc(mData.benchmarkName)}</th></tr></thead>
          <tbody>${perfSummaryRows.map(([k, p, b]) => `<tr><td>${k}</td><td class="num"><b>${p}</b></td><td class="num">${b}</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar">
        <span class="pane-title">Portfolio Growth · Wzrost kapitału</span>
        <div class="pv-inline-controls">
          <label class="pv-chk"><input id="pv-growth-log" type="checkbox" ${growthLogScale ? "checked" : ""} /> Skala logarytmiczna</label>
          <label class="pv-chk"><input id="pv-growth-infl" type="checkbox" ${growthInflAdj ? "checked" : ""} /> Korekta o inflację (CPI PL)</label>
        </div>
      </div>
      <div id="pv-growth-chart" class="pv-chart-lg"></div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annual Returns · Zwroty roczne (Portfel vs ${esc(mData.benchmarkName)})</span></div>
      <div id="pv-annual-chart" class="pv-chart-md"></div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Trailing Returns · Zwroty i zmienność w horyzontach</span><span class="text-muted">Stan na ${fmtDateYm(mData.months.at(-1))}</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead>
            <tr>
              <th rowspan="2">Portfel / Benchmark</th>
              <th colspan="3" class="num pv-th-group">Total Return</th>
              <th colspan="4" class="num pv-th-group">Annualized Return</th>
              <th colspan="2" class="num pv-th-group">Ann. Std Dev</th>
            </tr>
            <tr>
              <th class="num">3M</th><th class="num">YTD</th><th class="num">1R</th>
              <th class="num">3L</th><th class="num">5L</th><th class="num">10L</th><th class="num">Pełny</th>
              <th class="num">3L</th><th class="num">5L</th>
            </tr>
          </thead>
          <tbody>${trailingRows}</tbody>
        </table>
      </div>
    </div>
  `;

  // Donut alokacji
  const donut = getChart("pv-alloc-donut");
  donut?.setOption({
    backgroundColor: "transparent",
    tooltip: { trigger: "item", formatter: "{b}: <b>{d}%</b>" },
    series: [{
      type: "pie",
      radius: ["54%", "80%"],
      itemStyle: { borderColor: "#0e1118", borderWidth: 2 },
      label: { color: "#cfd5e0", fontSize: 11, formatter: "{b}\n{d}%" },
      data: mData.tickers.map((t, i) => ({
        name: t,
        value: Number((mData.weights[i] * 100).toFixed(2)),
        itemStyle: { color: PALETTE[i % PALETTE.length] },
      })),
    }],
  }, true);

  // Portfolio Growth
  const drawGrowth = () => {
    const ch = getChart("pv-growth-chart");
    if (!ch) return;
    const pSeries = growthInflAdj ? mData.portRealWealth : mData.portWealth;
    const bSeries = growthInflAdj ? mData.benchRealWealth : mData.benchWealth;
    ch.setOption({
      ...baseOpts(),
      legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
      xAxis: { ...baseOpts().xAxis, boundaryGap: false, data: mData.months },
      yAxis: {
        ...baseOpts().yAxis,
        type: growthLogScale ? "log" : "value",
        scale: true,
        axisLabel: { color: "#8c96a8", formatter: (v) => `${intFmt.format(v)} zł` },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: (items) => `${fmtDateYm(items[0]?.axisValue)}${growthInflAdj ? " (realnie CPI PL)" : ""}<br>` +
          items.map((it) => `<span style="color:${it.color}">●</span> ${esc(it.seriesName)}: <b>${fmtPln(it.value)}</b>`).join("<br>"),
      },
      series: [
        { name: "Portfel", type: "line", showSymbol: false, lineStyle: { width: 2.5, color: PORT_COLOR }, areaStyle: { color: "rgba(41,98,255,0.12)" }, data: pSeries.map((v) => Math.max(1, Number(v.toFixed(2)))) },
        { name: mData.benchmarkName, type: "line", showSymbol: false, lineStyle: { width: 2, color: BENCH_COLOR }, data: bSeries.map((v) => Math.max(1, Number(v.toFixed(2)))) },
      ],
    }, true);
  };
  drawGrowth();

  document.getElementById("pv-growth-log")?.addEventListener("change", (ev) => { growthLogScale = ev.target.checked; drawGrowth(); });
  document.getElementById("pv-growth-infl")?.addEventListener("change", (ev) => { growthInflAdj = ev.target.checked; drawGrowth(); });

  // Annual Returns
  const ann = getChart("pv-annual-chart");
  ann?.setOption({
    ...baseOpts(),
    legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, data: mData.annualRows.map((r) => r.year) },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    tooltip: {
      ...baseOpts().tooltip,
      formatter: (items) => `<b>${items[0]?.axisValue}</b><br>` + items.map((it) => `${esc(it.seriesName)}: <b>${fmtPct(it.value, 2, true)}</b>`).join("<br>"),
    },
    series: [
      { name: "Portfel", type: "bar", barMaxWidth: 26, itemStyle: { color: PORT_COLOR, borderRadius: [3, 3, 0, 0] }, data: mData.annualRows.map((r) => Number(r.portPct.toFixed(2))) },
      { name: mData.benchmarkName, type: "bar", barMaxWidth: 26, itemStyle: { color: BENCH_COLOR, borderRadius: [3, 3, 0, 0] }, data: mData.annualRows.map((r) => Number(r.benchPct.toFixed(2))) },
    ],
  }, true);
}

function renderActiveTab(st) {
  const { mData } = st;
  const host = document.getElementById("pv-panel-active");
  if (!host) return;

  const nM = mData.months.length;
  const nA = mData.tickers.length;

  // Skumulowany wklad w aktywny zwrot na kazdy miesiac: w_k * (r_k - r_b)
  const cumContrib = Array.from({ length: nA }, () => []);
  const running = Array(nA).fill(0);
  for (let i = 0; i < nM; i += 1) {
    for (let k = 0; k < nA; k += 1) {
      running[k] += mData.weights[k] * (mData.assetRet[k][i] - mData.benchRet[i]) * 100;
      cumContrib[k].push(Number(running[k].toFixed(2)));
    }
  }

  const contribWindow = (k, lastN) => {
    const start = lastN === "FULL" ? 0 : Math.max(0, nM - lastN);
    if (lastN !== "FULL" && nM < lastN) return null;
    let sum = 0;
    for (let i = start; i < nM; i += 1) sum += mData.weights[k] * (mData.assetRet[k][i] - mData.benchRet[i]) * 100;
    return sum;
  };

  // Up vs Down Market
  const upMonths = [], dnMonths = [];
  for (let i = 0; i < nM; i += 1) {
    const diff = (mData.portRet[i] - mData.benchRet[i]) * 100;
    if (mData.benchRet[i] >= 0) upMonths.push(diff);
    else dnMonths.push(diff);
  }
  const summarizeMarket = (label, arr) => {
    const above = arr.filter((d) => d > 0);
    const below = arr.filter((d) => d <= 0);
    return `<tr>
      <td><b>${label}</b></td>
      <td class="num">${above.length}</td>
      <td class="num">${below.length}</td>
      <td class="num">${arr.length}</td>
      <td class="num">${arr.length ? fmtPct((above.length / arr.length) * 100, 0) : "—"}</td>
      <td class="num text-pos">${above.length ? fmtPct(mean(above), 2, true) : "—"}</td>
      <td class="num text-neg">${below.length ? fmtPct(mean(below), 2, true) : "—"}</td>
      <td class="num"><b>${arr.length ? fmtPct(mean(arr), 2, true) : "—"}</b></td>
    </tr>`;
  };

  // Decyle miesiecznych zwrotow benchmarku (jak str. 12 PDF)
  const pairs = mData.benchRet.map((b, i) => ({ b: b * 100, p: mData.portRet[i] * 100 })).sort((x, y) => x.b - y.b);
  const nBuckets = Math.min(10, Math.max(4, Math.floor(pairs.length / 2)));
  const bSize = pairs.length / nBuckets;
  const bucketLabels = [], bucketPort = [], bucketBench = [];
  for (let i = 0; i < nBuckets; i += 1) {
    const sl = pairs.slice(Math.floor(i * bSize), Math.floor((i + 1) * bSize));
    if (!sl.length) continue;
    const avgB = mean(sl.map((x) => x.b));
    const avgP = mean(sl.map((x) => x.p));
    bucketLabels.push(`${avgB.toFixed(1)}%`);
    bucketBench.push(Number(avgB.toFixed(2)));
    bucketPort.push(Number(avgP.toFixed(2)));
  }

  host.innerHTML = `
    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annualized Active Return · Roczny zwrot aktywny (Portfel − ${esc(mData.benchmarkName)})</span></div>
      <div id="pv-active-annual-chart" class="pv-chart-md"></div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Active Return Contribution · Skumulowany wkład składników w aktywny zwrot</span></div>
      <div id="pv-active-contrib-chart" class="pv-chart-md"></div>
      <div class="term-table-wrap pv-mt">
        <table class="term-table pf-table">
          <thead><tr><th>Składnik</th><th class="num">1R</th><th class="num">3L</th><th class="num">5L</th><th class="num">10L</th><th class="num">Pełny okres</th></tr></thead>
          <tbody>${mData.tickers.map((t, k) => `<tr><td><b>${esc(t)}</b> · ${esc(mData.names[k])}</td><td class="num">${fmtPct(contribWindow(k, 12), 2, true)}</td><td class="num">${fmtPct(contribWindow(k, 36), 2, true)}</td><td class="num">${fmtPct(contribWindow(k, 60), 2, true)}</td><td class="num">${fmtPct(contribWindow(k, 120), 2, true)}</td><td class="num"><b>${fmtPct(contribWindow(k, "FULL"), 2, true)}</b></td></tr>`).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Rolling Active Return · Kroczący aktywny zwrot (12M)</span></div>
      <div id="pv-rolling-active-chart" class="pv-chart-md"></div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Up vs. Down Market Performance · Portfel vs ${esc(mData.benchmarkName)}</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Typ rynku</th><th class="num">Powyżej bench.</th><th class="num">Poniżej bench.</th><th class="num">Razem</th><th class="num">% Powyżej</th><th class="num">Śr. aktywny (+)</th><th class="num">Śr. aktywny (−)</th><th class="num">Śr. łącznie</th></tr></thead>
          <tbody>
            ${summarizeMarket("Rynek wzrostowy (Up Market)", upMonths)}
            ${summarizeMarket("Rynek spadkowy (Down Market)", dnMonths)}
            ${summarizeMarket("Razem (Total)", [...upMonths, ...dnMonths])}
          </tbody>
        </table>
      </div>
      <div id="pv-decile-market-chart" class="pv-chart-md pv-mt"></div>
    </div>
  `;

  getChart("pv-active-annual-chart")?.setOption({
    ...baseOpts(),
    xAxis: { ...baseOpts().xAxis, data: mData.annualRows.map((r) => r.year) },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    series: [{
      name: "Active Return",
      type: "bar",
      barMaxWidth: 34,
      data: mData.annualRows.map((r) => ({ value: Number(r.activePct.toFixed(2)), itemStyle: { color: r.activePct >= 0 ? PORT_COLOR : "#f23645" } })),
    }],
  }, true);

  getChart("pv-active-contrib-chart")?.setOption({
    ...baseOpts(),
    legend: { top: 2, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, data: mData.months },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    series: mData.tickers.map((t, k) => ({
      name: t,
      type: "bar",
      stack: "active",
      itemStyle: { color: PALETTE[k % PALETTE.length] },
      data: cumContrib[k],
    })),
  }, true);

  // Rolling 12M Active Return
  const win = Math.min(12, Math.max(3, Math.floor(nM / 2)));
  const rollDates = [], rollActive = [], cumActive = [];
  let runSum = 0;
  for (let i = win - 1; i < nM; i += 1) {
    let pProd = 1, bProd = 1;
    for (let j = i - win + 1; j <= i; j += 1) { pProd *= (1 + mData.portRet[j]); bProd *= (1 + mData.benchRet[j]); }
    const act = ((pProd ** (12 / win) - 1) - (bProd ** (12 / win) - 1)) * 100;
    runSum += (mData.portRet[i] - mData.benchRet[i]) * 100;
    rollDates.push(mData.months[i]);
    rollActive.push(Number(act.toFixed(2)));
    cumActive.push(Number(runSum.toFixed(2)));
  }
  getChart("pv-rolling-active-chart")?.setOption({
    ...baseOpts(),
    legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, data: rollDates },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    series: [
      { name: `Kroczący Active Return (${win}M)`, type: "bar", itemStyle: { color: PORT_COLOR }, data: rollActive },
      { name: "Skumulowana różnica (%)", type: "line", showSymbol: false, lineStyle: { color: BENCH_COLOR, width: 2 }, data: cumActive },
    ],
  }, true);

  getChart("pv-decile-market-chart")?.setOption({
    ...baseOpts(),
    legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, name: `Koszyki zwrotów ${mData.benchmarkName}`, nameLocation: "middle", nameGap: 24, data: bucketLabels },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    series: [
      { name: "Portfel", type: "bar", itemStyle: { color: PORT_COLOR }, data: bucketPort },
      { name: mData.benchmarkName, type: "bar", itemStyle: { color: BENCH_COLOR }, data: bucketBench },
    ],
  }, true);
}

function renderMetricsTab(st) {
  const { mData, portMetrics: pm, benchMetrics: bm } = st;
  const host = document.getElementById("pv-panel-metrics");
  if (!host) return;

  const metricRows = [
    ["Średnia arytmetyczna (miesięczna)", fmtPct(pm.meanMonthlyPct), fmtPct(bm.meanMonthlyPct)],
    ["Średnia arytmetyczna (roczna)", fmtPct(pm.meanAnnualPct), fmtPct(bm.meanAnnualPct)],
    ["Średnia geometryczna (miesięczna)", fmtPct(pm.geomMonthlyPct), fmtPct(bm.geomMonthlyPct)],
    ["Średnia geometryczna / CAGR (roczna)", fmtPct(pm.cagrPct), fmtPct(bm.cagrPct)],
    ["Odchylenie standardowe (miesięczne)", fmtPct(pm.stdMonthlyPct), fmtPct(bm.stdMonthlyPct)],
    ["Odchylenie standardowe (roczne)", fmtPct(pm.stdAnnualPct), fmtPct(bm.stdAnnualPct)],
    ["Odchylenie spadkowe / Downside Dev (mies.)", fmtPct(pm.downDevMonthlyPct), fmtPct(bm.downDevMonthlyPct)],
    ["Maksymalne obsunięcie (Max Drawdown)", fmtPct(pm.maxDdPct), fmtPct(bm.maxDdPct)],
    ["Korelacja z benchmarkiem", fmtNum(pm.corr), "1,00"],
    ["Beta", fmtNum(pm.beta), "1,00"],
    ["Alfa Jensena (roczna)", fmtPct(pm.alphaAnnPct, 2, true), "0,00%"],
    ["R² (współczynnik determinacji)", fmtPct(pm.r2Pct), "100,00%"],
    ["Sharpe Ratio", fmtNum(pm.sharpe), fmtNum(bm.sharpe)],
    ["Sortino Ratio", fmtNum(pm.sortino), fmtNum(bm.sortino)],
    ["Treynor Ratio (%)", fmtNum(pm.treynorPct), fmtNum(bm.treynorPct)],
    ["Calmar Ratio", fmtNum(pm.calmar), fmtNum(bm.calmar)],
    ["Modigliani-Modigliani (M²)", fmtPct(pm.m2Pct), fmtPct(bm.m2Pct)],
    ["Active Return (roczny)", fmtPct(pm.activeReturnPct, 2, true), "—"],
    ["Tracking Error (roczny)", fmtPct(pm.trackingErrorPct), "—"],
    ["Information Ratio", fmtNum(pm.infoRatio), "—"],
    ["Skośność (Skewness)", fmtNum(pm.skew), fmtNum(bm.skew)],
    ["Kurtoza nadwyżkowa (Excess Kurtosis)", fmtNum(pm.kurt), fmtNum(bm.kurt)],
    ["Historical Value-at-Risk (5% mies.)", fmtPct(pm.histVar5Pct), fmtPct(bm.histVar5Pct)],
    ["Analytical Value-at-Risk (5% mies.)", fmtPct(pm.analVar5Pct), fmtPct(bm.analVar5Pct)],
    ["Conditional VaR / CVaR (5% mies.)", fmtPct(pm.cvar5Pct), fmtPct(bm.cvar5Pct)],
    ["Upside Capture Ratio (%)", `${fmtNum(pm.upsideCapturePct)}%`, "100,00%"],
    ["Downside Capture Ratio (%)", `${fmtNum(pm.downsideCapturePct)}%`, "100,00%"],
    ["Safe Withdrawal Rate (SWR)", fmtPct(pm.swrPct), fmtPct(bm.swrPct)],
    ["Perpetual Withdrawal Rate (PWR)", fmtPct(pm.pwrPct), fmtPct(bm.pwrPct)],
    ["Dodatnie miesiące", `${pm.posCount} z ${pm.totalPeriods} (${fmtPct(pm.posPct)})`, `${bm.posCount} z ${bm.totalPeriods} (${fmtPct(bm.posPct)})`],
    ["Gain / Loss Ratio", fmtNum(pm.gainLoss), fmtNum(bm.gainLoss)],
  ];

  const assetHeaders = mData.tickers.map((t) => `<th class="num">${esc(t)}</th>`).join("");
  const annTableRows = [...mData.annualRows].reverse().map((r) => `
    <tr>
      <td><b>${r.year}</b></td>
      <td class="num">${fmtPct(r.inflationPct)}</td>
      <td class="num ${r.portPct >= 0 ? "text-pos" : "text-neg"}"><b>${fmtPct(r.portPct, 2, true)}</b></td>
      <td class="num">${fmtPln(r.portBalance)}</td>
      <td class="num ${r.benchPct >= 0 ? "text-pos" : "text-neg"}">${fmtPct(r.benchPct, 2, true)}</td>
      <td class="num">${fmtPln(r.benchBalance)}</td>
      ${r.assetsPct.map((v) => `<td class="num ${v >= 0 ? "text-pos" : "text-neg"}">${fmtPct(v, 2, true)}</td>`).join("")}
    </tr>`).join("");

  const yearsAvail = [...new Set(mData.months.map((m) => m.slice(0, 4)))].sort().reverse();
  if (monthFilterYear !== "ALL" && !yearsAvail.includes(monthFilterYear)) monthFilterYear = "ALL";

  const renderMonthRows = () => {
    const out = [];
    for (let i = mData.months.length - 1; i >= 0; i -= 1) {
      const ym = mData.months[i];
      const [y, mo] = ym.split("-");
      if (monthFilterYear !== "ALL" && y !== monthFilterYear) continue;
      const pPct = mData.portRet[i] * 100;
      const bPct = mData.benchRet[i] * 100;
      out.push(`<tr>
        <td><b>${y}</b></td><td class="num">${mo}</td>
        <td class="num ${pPct >= 0 ? "text-pos" : "text-neg"}"><b>${fmtPct(pPct, 2, true)}</b></td>
        <td class="num">${fmtPln(mData.portWealth[i])}</td>
        <td class="num ${bPct >= 0 ? "text-pos" : "text-neg"}">${fmtPct(bPct, 2, true)}</td>
        <td class="num">${fmtPln(mData.benchWealth[i])}</td>
        ${mData.tickers.map((_, k) => {
          const ap = mData.assetRet[k][i] * 100;
          return `<td class="num ${ap >= 0 ? "text-pos" : "text-neg"}">${fmtPct(ap, 2, true)}</td>`;
        }).join("")}
      </tr>`);
    }
    return out.join("");
  };

  host.innerHTML = `
    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Risk and Return Metrics · 31 wskaźników (Portfel vs ${esc(mData.benchmarkName)})</span><span class="text-muted">Miary VaR na danych miesięcznych</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Metryka</th><th class="num">Portfel</th><th class="num">${esc(mData.benchmarkName)}</th></tr></thead>
          <tbody>${metricRows.map(([k, p, b]) => `<tr><td>${k}</td><td class="num"><b>${p}</b></td><td class="num">${b}</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annual Returns · Tabela zwrotów rocznych (z inflacją CPI PL)</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Rok</th><th class="num">Inflacja CPI</th><th class="num">Portfel %</th><th class="num">Portfel PLN</th><th class="num">${esc(mData.benchmarkName)} %</th><th class="num">${esc(mData.benchmarkName)} PLN</th>${assetHeaders}</tr></thead>
          <tbody>${annTableRows}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar">
        <span class="pane-title">Monthly Returns · Tabela zwrotów miesięcznych (${mData.months.length} mies.)</span>
        <label class="pv-inline-sel">Rok <select id="pv-month-year"><option value="ALL">Wszystkie lata</option>${yearsAvail.map((y) => `<option value="${y}" ${monthFilterYear === y ? "selected" : ""}>${y}</option>`).join("")}</select></label>
      </div>
      <div class="term-table-wrap pv-scroll-table">
        <table class="term-table pf-table">
          <thead><tr><th>Rok</th><th class="num">Mies.</th><th class="num">Portfel %</th><th class="num">Portfel PLN</th><th class="num">${esc(mData.benchmarkName)} %</th><th class="num">${esc(mData.benchmarkName)} PLN</th>${assetHeaders}</tr></thead>
          <tbody id="pv-monthly-tbody">${renderMonthRows()}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("pv-month-year")?.addEventListener("change", (ev) => {
    monthFilterYear = ev.target.value;
    const tb = document.getElementById("pv-monthly-tbody");
    if (tb) tb.innerHTML = renderMonthRows();
  });
}

function renderDrawdownsTab(st) {
  const { mData, portMetrics: pm, benchMetrics: bm } = st;
  const host = document.getElementById("pv-panel-drawdowns");
  if (!host) return;

  // Historical Market Stress Periods
  const stressCatalog = [
    { name: "Krach COVID-19", start: "2020-01", end: "2020-03" },
    { name: "Wojna UA & Bessa inflacyjna", start: "2022-01", end: "2022-09" },
    { name: "Korekta stóp procentowych", start: "2023-08", end: "2023-10" },
    { name: "Korekta wiosenna 2025", start: "2025-02", end: "2025-04" },
    { name: "Zmienność jesienna 2026", start: "2026-08", end: "2026-11" },
  ];
  const stressRows = stressCatalog.map((sp) => {
    const idxs = mData.months.map((m, i) => (m >= sp.start && m <= sp.end ? i : -1)).filter((i) => i >= 0);
    if (!idxs.length) return null;
    const pRet = (idxs.reduce((a, i) => a * (1 + mData.portRet[i]), 1) - 1) * 100;
    const bRet = (idxs.reduce((a, i) => a * (1 + mData.benchRet[i]), 1) - 1) * 100;
    return `<tr><td><b>${esc(sp.name)}</b></td><td>${fmtDateYm(sp.start)}</td><td>${fmtDateYm(sp.end)}</td><td class="num ${pRet >= 0 ? "text-pos" : "text-neg"}"><b>${fmtPct(pRet, 2, true)}</b></td><td class="num ${bRet >= 0 ? "text-pos" : "text-neg"}">${fmtPct(bRet, 2, true)}</td></tr>`;
  }).filter(Boolean).join("");

  const ddTable = (episodes) => episodes.length ? episodes.map((ep, idx) => `
    <tr>
      <td class="num"><b>${idx + 1}</b></td>
      <td>${fmtDateYm(ep.start)}</td>
      <td>${fmtDateYm(ep.trough)}</td>
      <td class="num">${fmtMonthsLen(ep.lengthMonths)}</td>
      <td>${ep.recoveryBy ? fmtDateYm(ep.recoveryBy) : '<span class="text-muted">W trakcie</span>'}</td>
      <td class="num">${ep.recoveryMonths ? fmtMonthsLen(ep.recoveryMonths) : "—"}</td>
      <td class="num">${fmtMonthsLen(ep.underwaterMonths)}</td>
      <td class="num text-neg"><b>${fmtPct(ep.drawdownPct)}</b></td>
    </tr>`).join("") : `<tr><td colspan="8" class="text-muted">Brak zarejestrowanych obsunięć w wybranym okresie.</td></tr>`;

  host.innerHTML = `
    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Underwater Drawdowns · Obsunięcia od szczytu (Portfel vs ${esc(mData.benchmarkName)})</span></div>
      <div id="pv-dd-chart" class="pv-chart-md"></div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Historical Market Stress Periods · Zachowanie w okresach stresu</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Okres stresu</th><th>Start</th><th>Koniec</th><th class="num">Portfel</th><th class="num">${esc(mData.benchmarkName)}</th></tr></thead>
          <tbody>${stressRows || '<tr><td colspan="5" class="text-muted">Wybrany horyzont nie obejmuje predefiniowanych okresów kryzysowych.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Top 10 najgorszych obsunięć — Portfel</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th class="num">#</th><th>Start</th><th>Dno</th><th class="num">Czas spadku</th><th>Odbudowa</th><th class="num">Czas odbudowy</th><th class="num">Pod wodą łącznie</th><th class="num">Drawdown</th></tr></thead>
          <tbody>${ddTable(pm.ddInfo.top10)}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Top 10 najgorszych obsunięć — ${esc(mData.benchmarkName)}</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th class="num">#</th><th>Start</th><th>Dno</th><th class="num">Czas spadku</th><th>Odbudowa</th><th class="num">Czas odbudowy</th><th class="num">Pod wodą łącznie</th><th class="num">Drawdown</th></tr></thead>
          <tbody>${ddTable(bm.ddInfo.top10)}</tbody>
        </table>
      </div>
    </div>
  `;

  getChart("pv-dd-chart")?.setOption({
    ...baseOpts(),
    legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, boundaryGap: false, data: mData.months },
    yAxis: { ...baseOpts().yAxis, max: 0, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    series: [
      { name: "Portfel", type: "line", showSymbol: false, lineStyle: { width: 2.2, color: PORT_COLOR }, areaStyle: { color: "rgba(41,98,255,0.16)" }, data: pm.ddInfo.underwater.map((v) => Number(v.toFixed(2))) },
      { name: mData.benchmarkName, type: "line", showSymbol: false, lineStyle: { width: 1.8, color: BENCH_COLOR }, data: bm.ddInfo.underwater.map((v) => Number(v.toFixed(2))) },
    ],
  }, true);
}

function renderAssetsTab(st) {
  const { mData, portMetrics: pm } = st;
  const host = document.getElementById("pv-panel-assets");
  if (!host) return;

  const nA = mData.tickers.length;
  const assetMetrics = mData.tickers.map((_, k) =>
    computeSeriesMetrics(mData.assetRet[k], mData.benchRet, mData.inflMonthly, mData.initialCapital, mData.rfAnnual, mData.months)
  );

  // Alokacja klas i sektorow
  const classMap = new Map();
  const sectorMap = new Map();
  const typeLabel = { stock: "Akcje GPW", etf: "ETF", bond: "Obligacje" };
  mData.tickers.forEach((_, k) => {
    const wPct = mData.weights[k] * 100;
    const cl = typeLabel[mData.types[k]] || mData.types[k];
    classMap.set(cl, (classMap.get(cl) || 0) + wPct);
    const sec = mData.sectors[k] || "Inne";
    sectorMap.set(sec, (sectorMap.get(sec) || 0) + wPct);
  });
  const sectorEntries = [...sectorMap.entries()].sort((a, b) => a[1] - b[1]);

  // Return Decomposition (PLN) — wklad kazdego aktywa przeskalowany do dokladnego zysku netto PLN
  const rawGain = Array(nA).fill(0);
  let prevW = mData.initialCapital;
  for (let i = 0; i < mData.months.length; i += 1) {
    for (let k = 0; k < nA; k += 1) rawGain[k] += prevW * mData.weights[k] * mData.assetRet[k][i];
    prevW = mData.portWealth[i];
  }
  const netGain = pm.endBalance - pm.startBalance;
  const rawSum = rawGain.reduce((a, b) => a + b, 0);
  const plnAttrib = Math.abs(rawSum) > 1e-6 ? rawGain.map((g) => (g / rawSum) * netGain) : rawGain;

  // Risk Decomposition (%) — metoda Eulera na miesiecznej macierzy kowariancji
  const means = mData.assetRet.map((r) => mean(r));
  const nM = mData.months.length;
  const cov = Array.from({ length: nA }, (_, i) => Array.from({ length: nA }, (_, j) => {
    let s = 0;
    for (let t = 0; t < nM; t += 1) s += (mData.assetRet[i][t] - means[i]) * (mData.assetRet[j][t] - means[j]);
    return nM > 1 ? s / (nM - 1) : 0;
  }));
  const sigmaW = Array.from({ length: nA }, (_, i) => cov[i].reduce((s, c, j) => s + c * mData.weights[j], 0));
  const portVar = mData.weights.reduce((s, w, i) => s + w * sigmaW[i], 0);
  const riskContribPct = mData.weights.map((w, i) => (portVar > 1e-12 ? (w * sigmaW[i] / portVar) * 100 : w * 100));

  // Macierz korelacji miesiecznych: aktywa + Portfel + Benchmark
  const corrLabels = [...mData.tickers, "Portfel", mData.benchmarkName];
  const corrSeries = [...mData.assetRet, mData.portRet, mData.benchRet];
  const corrMatrix = corrSeries.map((a) => corrSeries.map((b) => pearson(a, b)));

  host.innerHTML = `
    <div class="pv-grid-2">
      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Asset Allocation · Klasy aktywów</span></div>
        <div id="pv-class-donut" class="pv-chart-sm"></div>
      </div>
      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Equity &amp; Asset Sectors · Ekspozycja sektorowa</span></div>
        <div id="pv-sector-bar" class="pv-chart-sm"></div>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Portfolio Assets · Statystyki poszczególnych składników</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Ticker</th><th>Nazwa</th><th class="num">Waga</th><th class="num">CAGR</th><th class="num">Stdev</th><th class="num">Najl. rok</th><th class="num">Najg. rok</th><th class="num">Max DD</th><th class="num">Sharpe</th><th class="num">Sortino</th></tr></thead>
          <tbody>${mData.tickers.map((t, k) => {
            const am = assetMetrics[k];
            return `<tr><td><b>${esc(t)}</b></td><td>${esc(mData.names[k])}</td><td class="num">${fmtPct(mData.weights[k] * 100)}</td><td class="num ${am.cagrPct >= 0 ? "text-pos" : "text-neg"}"><b>${fmtPct(am.cagrPct, 2, true)}</b></td><td class="num">${fmtPct(am.stdAnnualPct)}</td><td class="num text-pos">${fmtPct(am.bestYear.pct, 2, true)}</td><td class="num text-neg">${fmtPct(am.worstYear.pct, 2, true)}</td><td class="num text-neg">${fmtPct(am.maxDdPct)}</td><td class="num">${fmtNum(am.sharpe)}</td><td class="num">${fmtNum(am.sortino)}</td></tr>`;
          }).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Portfolio Asset Performance · Zwroty w horyzontach</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead><tr><th>Składnik</th><th class="num">3M</th><th class="num">YTD</th><th class="num">1R</th><th class="num">3L (r/r)</th><th class="num">5L (r/r)</th><th class="num">TER</th></tr></thead>
          <tbody>${mData.tickers.map((t, k) => `<tr><td><b>${esc(t)}</b> · ${esc(mData.names[k])}</td><td class="num">${fmtPct(trailingMetric(mData.assetRet[k], mData.months, 3, false), 2, true)}</td><td class="num">${fmtPct(trailingMetric(mData.assetRet[k], mData.months, "YTD", false), 2, true)}</td><td class="num">${fmtPct(trailingMetric(mData.assetRet[k], mData.months, 12, false), 2, true)}</td><td class="num">${fmtPct(trailingMetric(mData.assetRet[k], mData.months, 36, true), 2, true)}</td><td class="num">${fmtPct(trailingMetric(mData.assetRet[k], mData.months, 60, true), 2, true)}</td><td class="num">${mData.ters[k] != null ? fmtPct(mData.ters[k]) : "—"}</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="pv-grid-2">
      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Portfolio Return Decomposition · Wkład w zysk (PLN)</span></div>
        <div id="pv-ret-decomp-chart" class="pv-chart-sm"></div>
        <div class="term-table-wrap pv-mt">
          <table class="term-table pf-table">
            <thead><tr><th>Ticker</th><th>Nazwa</th><th class="num">Wkład w wynik</th></tr></thead>
            <tbody>${mData.tickers.map((t, k) => `<tr><td><b>${esc(t)}</b></td><td>${esc(mData.names[k])}</td><td class="num ${plnAttrib[k] >= 0 ? "text-pos" : "text-neg"}"><b>${fmtPln(plnAttrib[k])}</b></td></tr>`).join("")}</tbody>
          </table>
        </div>
      </div>

      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Portfolio Risk Decomposition · Wkład w zmienność (%)</span></div>
        <div id="pv-risk-decomp-chart" class="pv-chart-sm"></div>
        <div class="term-table-wrap pv-mt">
          <table class="term-table pf-table">
            <thead><tr><th>Ticker</th><th>Nazwa</th><th class="num">Waga</th><th class="num">Wkład w ryzyko</th></tr></thead>
            <tbody>${mData.tickers.map((t, k) => `<tr><td><b>${esc(t)}</b></td><td>${esc(mData.names[k])}</td><td class="num">${fmtPct(mData.weights[k] * 100)}</td><td class="num"><b>${fmtPct(riskContribPct[k])}</b></td></tr>`).join("")}</tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Monthly Correlations · Macierz korelacji miesięcznych (z Portfelem i ${esc(mData.benchmarkName)})</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table pv-corr-table">
          <thead><tr><th>Instrument</th>${corrLabels.map((l) => `<th class="num">${esc(l)}</th>`).join("")}</tr></thead>
          <tbody>${mData.tickers.map((t, i) => `<tr><td><b>${esc(t)}</b></td>${corrMatrix[i].map((v) => {
            const bg = v >= 0.7 ? "rgba(0,192,135,0.22)" : v <= -0.2 ? "rgba(242,54,69,0.22)" : "transparent";
            return `<td class="num" style="background:${bg}">${fmtNum(v)}</td>`;
          }).join("")}</tr>`).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annual Returns by Asset · Roczne stopy zwrotu poszczególnych składników</span></div>
      <div id="pv-assets-annual-chart" class="pv-chart-md"></div>
    </div>
  `;

  getChart("pv-class-donut")?.setOption({
    backgroundColor: "transparent",
    tooltip: { trigger: "item", formatter: "{b}: <b>{d}%</b>" },
    series: [{
      type: "pie", radius: ["52%", "78%"],
      itemStyle: { borderColor: "#0e1118", borderWidth: 2 },
      label: { color: "#cfd5e0", fontSize: 11, formatter: "{b} ({d}%)" },
      data: [...classMap.entries()].map(([name, val], i) => ({ name, value: Number(val.toFixed(2)), itemStyle: { color: PALETTE[i % PALETTE.length] } })),
    }],
  }, true);

  getChart("pv-sector-bar")?.setOption({
    ...baseOpts(),
    grid: { top: 14, right: 32, bottom: 26, left: 120 },
    xAxis: { type: "value", axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    yAxis: { type: "category", data: sectorEntries.map(([k]) => k), axisLabel: { color: "#cbd5e1", fontSize: 11 } },
    series: [{ type: "bar", barMaxWidth: 18, itemStyle: { color: PORT_COLOR, borderRadius: [0, 3, 3, 0] }, data: sectorEntries.map(([, v]) => Number(v.toFixed(2))) }],
  }, true);

  getChart("pv-ret-decomp-chart")?.setOption({
    ...baseOpts(),
    grid: { top: 14, right: 32, bottom: 26, left: 74 },
    xAxis: { type: "value", axisLabel: { color: "#8c96a8", formatter: (v) => `${intFmt.format(v)} zł` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    yAxis: { type: "category", data: mData.tickers, axisLabel: { color: "#cbd5e1" } },
    series: [{ type: "bar", barMaxWidth: 20, data: plnAttrib.map((v) => ({ value: Number(v.toFixed(0)), itemStyle: { color: v >= 0 ? BENCH_COLOR : "#f23645" } })) }],
  }, true);

  getChart("pv-risk-decomp-chart")?.setOption({
    ...baseOpts(),
    grid: { top: 14, right: 32, bottom: 26, left: 74 },
    xAxis: { type: "value", axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    yAxis: { type: "category", data: mData.tickers, axisLabel: { color: "#cbd5e1" } },
    series: [{ type: "bar", barMaxWidth: 20, itemStyle: { color: "#f59e0b" }, data: riskContribPct.map((v) => Number(v.toFixed(2))) }],
  }, true);

  getChart("pv-assets-annual-chart")?.setOption({
    ...baseOpts(),
    legend: { top: 2, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, data: mData.annualRows.map((r) => r.year) },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    series: mData.tickers.map((t, k) => ({
      name: t,
      type: "bar",
      itemStyle: { color: PALETTE[k % PALETTE.length] },
      data: mData.annualRows.map((r) => Number(r.assetsPct[k].toFixed(2))),
    })),
  }, true);
}

function renderRollingTab(st) {
  const { mData } = st;
  const host = document.getElementById("pv-panel-rolling");
  if (!host) return;

  const periods = [
    { label: "1 rok", months: 12 },
    { label: "3 lata", months: 36 },
    { label: "5 lat", months: 60 },
    { label: "7 lat", months: 84 },
    { label: "10 lat", months: 120 },
  ];
  const rollStats = periods.map((p) => ({
    ...p,
    port: computeRollingSeries(mData.portRet, mData.months, p.months),
    bench: computeRollingSeries(mData.benchRet, mData.months, p.months),
  }));

  const chart1y = rollStats[0];
  const chart3y = rollStats[1];
  const chart5y = rollStats[2];

  host.innerHTML = `
    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Rolling Returns · Podsumowanie kroczących stóp zwrotu (zannualizowanych)</span><span class="text-muted">Dostępne miesiące: ${mData.months.length}</span></div>
      <div class="term-table-wrap">
        <table class="term-table pf-table">
          <thead>
            <tr>
              <th rowspan="2">Okno kroczące</th>
              <th colspan="3" class="num pv-th-group">Portfel</th>
              <th colspan="3" class="num pv-th-group">${esc(mData.benchmarkName)}</th>
            </tr>
            <tr><th class="num">Średnia</th><th class="num">Maks.</th><th class="num">Min.</th><th class="num">Średnia</th><th class="num">Maks.</th><th class="num">Min.</th></tr>
          </thead>
          <tbody>${rollStats.map((r) => `
            <tr>
              <td><b>${r.label}</b></td>
              <td class="num"><b>${fmtPct(r.port.avg, 2, true)}</b></td>
              <td class="num text-pos">${fmtPct(r.port.high, 2, true)}</td>
              <td class="num text-neg">${fmtPct(r.port.low, 2, true)}</td>
              <td class="num">${fmtPct(r.bench.avg, 2, true)}</td>
              <td class="num text-pos">${fmtPct(r.bench.high, 2, true)}</td>
              <td class="num text-neg">${fmtPct(r.bench.low, 2, true)}</td>
            </tr>`).join("")}</tbody>
        </table>
      </div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annualized Rolling Return — 1 Rok</span></div>
      ${chart1y.dates.length ? '<div id="pv-roll-1y" class="pv-chart-md"></div>' : '<p class="pv-empty">Wymaga co najmniej 12 miesięcy danych.</p>'}
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annualized Rolling Return — 3 Lata</span></div>
      ${chart3y.dates.length ? '<div id="pv-roll-3y" class="pv-chart-md"></div>' : '<p class="pv-empty">Zwiększ horyzont w zakładce „01 Budowa portfela” do min. 3L–5L, aby zobaczyć kroczące okna 3-letnie.</p>'}
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Annualized Rolling Return — 5 Lat</span></div>
      ${chart5y.dates.length ? '<div id="pv-roll-5y" class="pv-chart-md"></div>' : '<p class="pv-empty">Wymaga co najmniej 60 miesięcy (5 lat) wspólnej historii składników.</p>'}
    </div>
  `;

  const drawRoll = (id, stat) => {
    if (!stat.dates.length) return;
    getChart(id)?.setOption({
      ...baseOpts(),
      legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
      xAxis: { ...baseOpts().xAxis, boundaryGap: false, data: stat.dates },
      yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
      series: [
        { name: "Portfel", type: "line", showSymbol: false, lineStyle: { width: 2.2, color: PORT_COLOR }, data: stat.port.values.map((v) => Number(v.toFixed(2))) },
        { name: mData.benchmarkName, type: "line", showSymbol: false, lineStyle: { width: 1.8, color: BENCH_COLOR }, data: stat.bench.values.map((v) => Number(v.toFixed(2))) },
      ],
    }, true);
  };
  drawRoll("pv-roll-1y", chart1y);
  drawRoll("pv-roll-3y", chart3y);
  drawRoll("pv-roll-5y", chart5y);
}

function renderMonteCarloTab(st) {
  const { mData } = st;
  const host = document.getElementById("pv-panel-mc");
  if (!host) return;

  const mc = runMonteCarlo(mData, mcConfig);

  host.innerHTML = `
    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Symulacja Monte Carlo · Konfiguracja scenariuszy</span><span class="text-muted">Na bazie ${mData.months.length} mies. historii portfela</span></div>
      <div class="pv-mc-controls">
        <label>Liczba ścieżek
          <select id="pv-mc-runs">
            <option value="1000" ${mcConfig.runs === 1000 ? "selected" : ""}>1 000</option>
            <option value="2000" ${mcConfig.runs === 2000 ? "selected" : ""}>2 000</option>
            <option value="5000" ${mcConfig.runs === 5000 ? "selected" : ""}>5 000</option>
          </select>
        </label>
        <label>Horyzont (lata)
          <select id="pv-mc-years">
            ${[5, 10, 15, 20, 25, 30].map((y) => `<option value="${y}" ${mcConfig.years === y ? "selected" : ""}>${y} lat</option>`).join("")}
          </select>
        </label>
        <label>Metoda losowania
          <select id="pv-mc-method">
            <option value="bootstrap" ${mcConfig.method === "bootstrap" ? "selected" : ""}>Bootstrap blokowy (3M · grube ogony)</option>
            <option value="parametric" ${mcConfig.method === "parametric" ? "selected" : ""}>Parametryczny (GBM log-normalny)</option>
          </select>
        </label>
        <label>Dopłata / wypłata mies. (PLN)
          <input id="pv-mc-flow" type="number" step="100" value="${mcConfig.monthlyFlow}" />
        </label>
        <label>Zakładana inflacja (%/r)
          <input id="pv-mc-infl" type="number" min="0" max="20" step="0.1" value="${mcConfig.annualInflPct}" />
        </label>
        <label class="pv-chk pv-mc-chk"><input id="pv-mc-real" type="checkbox" ${mcConfig.realMode ? "checked" : ""} /> Wartości realne (po inflacji)</label>
        <label class="pv-chk pv-mc-chk"><input id="pv-mc-log" type="checkbox" ${mcConfig.logScale ? "checked" : ""} /> Skala logarytmiczna</label>
        <button id="pv-mc-run-btn" type="button" class="btn-term-solid">Przelicz Monte Carlo</button>
      </div>
    </div>

    <div class="pv-mc-kpis">
      <div class="term-kpi"><span class="kpi-lbl">Mediana (P50)</span><strong>${fmtPln(mc.medianEnd)}</strong><small>po ${mc.years} latach${mcConfig.realMode ? " (realnie)" : ""}</small></div>
      <div class="term-kpi"><span class="kpi-lbl">Pesymistyczny (P10)</span><strong>${fmtPln(mc.p10End)}</strong><small>dolne 10% ścieżek</small></div>
      <div class="term-kpi"><span class="kpi-lbl">Optymistyczny (P90)</span><strong class="text-pos">${fmtPln(mc.p90End)}</strong><small>górne 10% ścieżek</small></div>
      <div class="term-kpi"><span class="kpi-lbl">Szansa na zysk</span><strong class="text-pos">${fmtPct(mc.probProfit, 1)}</strong><small>powyżej wpłaconego kapitału</small></div>
      <div class="term-kpi"><span class="kpi-lbl">Mediana Max DD</span><strong class="text-neg">${fmtPct(mc.medianDd, 1)}</strong><small>Szansa na DD &gt; 30%: ${fmtPct(mc.probDd30, 1)}</small></div>
    </div>

    <div class="term-pane pv-card">
      <div class="pane-bar"><span class="pane-title">Monte Carlo Fan Chart · Percentyle ścieżek kapitału (P10 / P25 / P50 / P75 / P90)</span></div>
      <div id="pv-mc-fan-chart" class="pv-chart-lg"></div>
    </div>

    <div class="pv-grid-2">
      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Rozkład kapitału końcowego (${intFmt.format(mc.runs)} symulacji)</span></div>
        <div id="pv-mc-hist-chart" class="pv-chart-md"></div>
      </div>

      <div class="term-pane pv-card">
        <div class="pane-bar"><span class="pane-title">Tabela percentyli Monte Carlo</span></div>
        <div class="term-table-wrap">
          <table class="term-table pf-table">
            <thead><tr><th>Percentyl</th><th class="num">Kapitał końcowy</th><th class="num">CAGR</th><th class="num">Max DD</th><th class="num">Najgorszy rok</th></tr></thead>
            <tbody>${mc.summaryRows.map((r) => `
              <tr class="${r.pct === "P50" ? "pf-portfolio-row" : ""}">
                <td><b>${r.pct}</b></td>
                <td class="num"><b>${fmtPln(r.endBalance)}</b></td>
                <td class="num ${r.cagrPct >= 0 ? "text-pos" : "text-neg"}">${fmtPct(r.cagrPct, 2, true)}</td>
                <td class="num text-neg">${fmtPct(r.maxDdPct)}</td>
                <td class="num text-neg">${fmtPct(r.worstYearPct, 2, true)}</td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  // Fan Chart
  getChart("pv-mc-fan-chart")?.setOption({
    ...baseOpts(),
    legend: { top: 2, right: 16, textStyle: { color: "#aeb7c4" } },
    xAxis: { ...baseOpts().xAxis, boundaryGap: false, data: mc.yearLabels },
    yAxis: {
      ...baseOpts().yAxis,
      type: mcConfig.logScale ? "log" : "value",
      scale: true,
      axisLabel: { color: "#8c96a8", formatter: (v) => `${intFmt.format(v)} zł` },
    },
    tooltip: {
      ...baseOpts().tooltip,
      formatter: (items) => `<b>${items[0]?.axisValue}</b><br>` + items.map((it) => `<span style="color:${it.color}">●</span> ${esc(it.seriesName)}: <b>${fmtPln(it.value)}</b>`).join("<br>"),
    },
    series: [
      { name: "P90 (optymistyczny)", type: "line", showSymbol: false, lineStyle: { width: 1.6, color: "#00c087", type: "dashed" }, data: mc.trajectories[90].map((v) => Math.max(1, Math.round(v))) },
      { name: "P75", type: "line", showSymbol: false, lineStyle: { width: 1.4, color: "#38bdf8" }, areaStyle: { color: "rgba(56,189,248,0.06)" }, data: mc.trajectories[75].map((v) => Math.max(1, Math.round(v))) },
      { name: "P50 (mediana)", type: "line", showSymbol: false, lineStyle: { width: 3, color: "#2962ff" }, data: mc.trajectories[50].map((v) => Math.max(1, Math.round(v))) },
      { name: "P25", type: "line", showSymbol: false, lineStyle: { width: 1.4, color: "#f59e0b" }, data: mc.trajectories[25].map((v) => Math.max(1, Math.round(v))) },
      { name: "P10 (pesymistyczny)", type: "line", showSymbol: false, lineStyle: { width: 1.8, color: "#f23645", type: "dashed" }, data: mc.trajectories[10].map((v) => Math.max(1, Math.round(v))) },
    ],
  }, true);

  // Histogram
  getChart("pv-mc-hist-chart")?.setOption({
    ...baseOpts(),
    xAxis: { ...baseOpts().xAxis, data: mc.histLabels, axisLabel: { color: "#8c96a8", rotate: 35 } },
    yAxis: { ...baseOpts().yAxis, axisLabel: { color: "#8c96a8", formatter: (v) => `${v}%` } },
    tooltip: { ...baseOpts().tooltip, formatter: (items) => `Próg ~${items[0]?.axisValue} PLN<br>Udział ścieżek: <b>${items[0]?.value}%</b>` },
    series: [{ name: "Udział ścieżek", type: "bar", itemStyle: { color: PORT_COLOR, borderRadius: [3, 3, 0, 0] }, data: mc.histPcts }],
  }, true);

  document.getElementById("pv-mc-run-btn")?.addEventListener("click", () => {
    mcConfig = {
      runs: Number(document.getElementById("pv-mc-runs")?.value || 2000),
      years: Number(document.getElementById("pv-mc-years")?.value || 15),
      method: document.getElementById("pv-mc-method")?.value || "bootstrap",
      monthlyFlow: Number(document.getElementById("pv-mc-flow")?.value || 0),
      annualInflPct: Number(document.getElementById("pv-mc-infl")?.value || 3.5),
      realMode: Boolean(document.getElementById("pv-mc-real")?.checked),
      logScale: Boolean(document.getElementById("pv-mc-log")?.checked),
    };
    renderMonteCarloTab(st);
  });
}

function switchSubTab(tabId) {
  activeSubTab = tabId;
  document.querySelectorAll("[data-pv-subtab]").forEach((btn) => {
    const active = btn.dataset.pvSubtab === tabId;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-pv-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.pvPanel !== tabId;
  });
  if (!currentState) return;
  if (tabId === "summary") renderSummaryTab(currentState);
  else if (tabId === "active") renderActiveTab(currentState);
  else if (tabId === "metrics") renderMetricsTab(currentState);
  else if (tabId === "drawdowns") renderDrawdownsTab(currentState);
  else if (tabId === "assets") renderAssetsTab(currentState);
  else if (tabId === "rolling") renderRollingTab(currentState);
  else if (tabId === "mc") renderMonteCarloTab(currentState);
  setTimeout(resizePortfolioVisualizerCharts, 20);
}

// ============================================================
// 7. GLOWNY PUNKT WEJSCIA
// ============================================================
export async function renderPortfolioVisualizerSuite(result) {
  const root = document.getElementById("pf-pv-suite");
  if (!root || !result?.pv_raw) return;

  if (!root.dataset.pvMounted) {
    root.dataset.pvMounted = "1";
    root.innerHTML = `
      <nav class="pv-subnav" role="tablist" aria-label="Sekcje raportu backtestingu">
        <button type="button" class="is-active" data-pv-subtab="summary" role="tab" aria-selected="true">01 Podsumowanie &amp; Wzrost</button>
        <button type="button" data-pv-subtab="active" role="tab" aria-selected="false">02 Aktywny zwrot &amp; Rynek</button>
        <button type="button" data-pv-subtab="metrics" role="tab" aria-selected="false">03 Metryki (31) &amp; Zwroty</button>
        <button type="button" data-pv-subtab="drawdowns" role="tab" aria-selected="false">04 Obsunięcia (DD)</button>
        <button type="button" data-pv-subtab="assets" role="tab" aria-selected="false">05 Składniki &amp; Dekompozycja</button>
        <button type="button" data-pv-subtab="rolling" role="tab" aria-selected="false">06 Zwroty kroczące</button>
        <button type="button" data-pv-subtab="mc" role="tab" aria-selected="false">07 Monte Carlo</button>
      </nav>
      <div id="pv-panel-summary" class="pv-panel" data-pv-panel="summary"></div>
      <div id="pv-panel-active" class="pv-panel" data-pv-panel="active" hidden></div>
      <div id="pv-panel-metrics" class="pv-panel" data-pv-panel="metrics" hidden></div>
      <div id="pv-panel-drawdowns" class="pv-panel" data-pv-panel="drawdowns" hidden></div>
      <div id="pv-panel-assets" class="pv-panel" data-pv-panel="assets" hidden></div>
      <div id="pv-panel-rolling" class="pv-panel" data-pv-panel="rolling" hidden></div>
      <div id="pv-panel-mc" class="pv-panel" data-pv-panel="mc" hidden></div>
    `;
    root.querySelectorAll("[data-pv-subtab]").forEach((btn) => {
      btn.addEventListener("click", () => switchSubTab(btn.dataset.pvSubtab));
    });
    window.addEventListener("resize", () => resizePortfolioVisualizerCharts());
  }

  const cpiMap = await loadPolishCpiMap();
  const mData = buildMonthlyData(result.pv_raw, cpiMap);
  const portMetrics = computeSeriesMetrics(mData.portRet, mData.benchRet, mData.inflMonthly, mData.initialCapital, mData.rfAnnual, mData.months);
  const benchMetrics = computeSeriesMetrics(mData.benchRet, mData.benchRet, mData.inflMonthly, mData.initialCapital, mData.rfAnnual, mData.months);

  currentState = { result, mData, portMetrics, benchMetrics };
  switchSubTab(activeSubTab);
}
