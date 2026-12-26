/**
 * HETMAN Ultra Studio — Stage 2B:
 * 1) Multi-Chart 2x1 (W1+D1 top-down OR synchronized Asset A vs Asset B)
 * 2) Relative Strength & Pairs Trading Engine (A/B Ratio, log-spread Z-Score, Rolling Corr, Beta, OU Half-Life)
 * 3) Interactive 3D Multi-Horizon Surface (Time x Window x Z-Score / Corr / Spread %)
 */

import { causalSma, normalizeOhlcBars } from "./chart_strategy_replay.js";

function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function roundN(v, digits = 4) {
  const f = Math.pow(10, digits);
  return Math.round(toNum(v, 0) * f) / f;
}

function isoWeekBucket(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr));
  if (!m) return String(dateStr);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function monthBucket(dateStr) {
  const m = /^(\d{4})-(\d{2})/.exec(String(dateStr));
  return m ? `${m[1]}-${m[2]}-01` : String(dateStr);
}

/**
 * Pure causal OHLC aggregation D1 -> W1 / M1 preserving exact Open, max High, min Low, last Close, sum Volume.
 */
export function aggregateOhlcBars(rawBars, timeframe = "W1") {
  const bars = normalizeOhlcBars(rawBars);
  if (!bars.length) return [];
  const tf = String(timeframe || "D1").toUpperCase();
  if (tf === "D1") return bars.map((b) => ({ ...b }));

  const out = [];
  let curKey = null;
  let cur = null;

  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const key = tf === "M1" ? monthBucket(b.time) : isoWeekBucket(b.time);
    if (key !== curKey) {
      if (cur) out.push(cur);
      curKey = key;
      cur = {
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      };
    } else {
      cur.time = b.time;
      if (b.high > cur.high) cur.high = b.high;
      if (b.low < cur.low) cur.low = b.low;
      cur.close = b.close;
      cur.volume += b.volume;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Chronological inner join of two OHLC series by trading date.
 */
export function alignBarSeries(rawA, rawB) {
  const barsA = normalizeOhlcBars(rawA);
  const barsB = normalizeOhlcBars(rawB);
  const mapB = new Map();
  for (const b of barsB) mapB.set(b.time, b);

  const alignedA = [];
  const alignedB = [];
  for (const a of barsA) {
    const b = mapB.get(a.time);
    if (b && a.close > 0 && b.close > 0) {
      alignedA.push(a);
      alignedB.push(b);
    }
  }
  return { alignedA, alignedB };
}

/**
 * Ornstein-Uhlenbeck mean-reversion half-life (in trading sessions) estimated via causal OLS on Δs_t = a + b * s_{t-1}.
 */
export function estimateOuHalfLife(spreadValues) {
  const vals = spreadValues.filter((v) => Number.isFinite(v));
  const n = vals.length;
  if (n < 20) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  const m = n - 1;
  for (let i = 1; i < n; i += 1) {
    const x = vals[i - 1];
    const y = vals[i] - vals[i - 1];
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumXY += x * y;
  }
  const denom = m * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-12) return null;
  const slope = (m * sumXY - sumX * sumY) / denom;
  if (slope >= -1e-6 || slope <= -0.999) return null;
  const hl = -Math.log(2) / Math.log(1 + slope);
  if (!Number.isFinite(hl) || hl <= 0 || hl > 2000) return null;
  return roundN(hl, 1);
}

/**
 * Strictly causal Relative Strength & Pairs Trading Engine for A / B.
 */
export function computeRelativeSeries(rawA, rawB, options = {}) {
  const { alignedA, alignedB } = alignBarSeries(rawA, rawB);
  const n = alignedA.length;
  const zWindow = Math.max(10, Math.min(250, Math.round(toNum(options.zWindow, 60))));
  const corrWindow = Math.max(10, Math.min(250, Math.round(toNum(options.corrWindow, zWindow))));
  const maWindow = Math.max(5, Math.min(100, Math.round(toNum(options.maWindow, 20))));

  if (n < 5) {
    return {
      count: n,
      times: [],
      ratio: [],
      ratioIndexed: [],
      ratioSma: [],
      logSpread: [],
      zScore: [],
      rollingCorr: [],
      rollingBeta: [],
      summary: {
        latestRatio: null,
        totalRelReturnPct: 0,
        relReturn20dPct: 0,
        latestZScore: 0,
        latestCorr: 0,
        latestBeta: 0,
        halfLifeDays: null,
        regime: "BRAK DANYCH",
      },
    };
  }

  const times = new Array(n);
  const ratio = new Array(n);
  const ratioIndexed = new Array(n);
  const logSpread = new Array(n);
  const retA = new Array(n).fill(0);
  const retB = new Array(n).fill(0);

  const baseRatio = alignedA[0].close / alignedB[0].close;

  for (let i = 0; i < n; i += 1) {
    times[i] = alignedA[i].time;
    const r = alignedA[i].close / alignedB[i].close;
    ratio[i] = r;
    ratioIndexed[i] = (r / baseRatio) * 100;
    logSpread[i] = Math.log(r);
    if (i > 0) {
      retA[i] = Math.log(alignedA[i].close / alignedA[i - 1].close);
      retB[i] = Math.log(alignedB[i].close / alignedB[i - 1].close);
    }
  }

  const ratioSma = causalSma(ratio, maWindow);
  const zScore = new Array(n).fill(null);
  const rollingCorr = new Array(n).fill(null);
  const rollingBeta = new Array(n).fill(null);

  // Strictly causal rolling Z-Score of log(A/B)
  for (let i = zWindow - 1; i < n; i += 1) {
    let mean = 0;
    for (let k = i - zWindow + 1; k <= i; k += 1) mean += logSpread[k];
    mean /= zWindow;
    let sq = 0;
    for (let k = i - zWindow + 1; k <= i; k += 1) {
      const d = logSpread[k] - mean;
      sq += d * d;
    }
    const std = Math.sqrt(sq / zWindow);
    zScore[i] = std < 1e-12 ? 0 : (logSpread[i] - mean) / std;
  }

  // Strictly causal rolling Pearson Correlation & Beta(A vs B) on log returns
  for (let i = corrWindow; i < n; i += 1) {
    let meanA = 0;
    let meanB = 0;
    for (let k = i - corrWindow + 1; k <= i; k += 1) {
      meanA += retA[k];
      meanB += retB[k];
    }
    meanA /= corrWindow;
    meanB /= corrWindow;

    let cov = 0;
    let varA = 0;
    let varB = 0;
    for (let k = i - corrWindow + 1; k <= i; k += 1) {
      const da = retA[k] - meanA;
      const db = retB[k] - meanB;
      cov += da * db;
      varA += da * da;
      varB += db * db;
    }

    const denomCorr = Math.sqrt(varA * varB);
    rollingCorr[i] = denomCorr < 1e-15 ? 0 : Math.max(-1, Math.min(1, cov / denomCorr));
    rollingBeta[i] = varB < 1e-15 ? 0 : cov / varB;
  }

  const last = n - 1;
  const totalRelReturnPct = (ratio[last] / baseRatio - 1) * 100;
  const idx20 = Math.max(0, last - 20);
  const relReturn20dPct = (ratio[last] / ratio[idx20] - 1) * 100;
  const latestZ = zScore[last] ?? 0;
  const latestCorr = rollingCorr[last] ?? 0;
  const latestBeta = rollingBeta[last] ?? 0;
  const halfLifeDays = estimateOuHalfLife(logSpread.slice(Math.max(0, n - Math.max(120, zWindow * 2))));

  let regime = "NEUTRAL";
  if (latestZ >= 2.0) regime = "WYKUPIENIE RELATYWNE (+2σ)";
  else if (latestZ <= -2.0) regime = "WYPRZEDANIE RELATYWNE (-2σ)";
  else if (relReturn20dPct > 3 && latestZ > 0.5) regime = "PRZEWAGA A > B";
  else if (relReturn20dPct < -3 && latestZ < -0.5) regime = "SŁABOŚĆ A < B";

  return {
    count: n,
    times,
    ratio,
    ratioIndexed,
    ratioSma,
    logSpread,
    zScore,
    rollingCorr,
    rollingBeta,
    summary: {
      latestRatio: roundN(ratio[last], 4),
      totalRelReturnPct: roundN(totalRelReturnPct, 2),
      relReturn20dPct: roundN(relReturn20dPct, 2),
      latestZScore: roundN(latestZ, 2),
      latestCorr: roundN(latestCorr, 3),
      latestBeta: roundN(latestBeta, 2),
      halfLifeDays,
      regime,
    },
  };
}

/**
 * Builds a strictly causal 3D Surface matrix: X = time, Y = lookback window (days), Z = Z-Score | Correlation | Spread %.
 */
export function computeRelative3DSurface(rawA, rawB, options = {}) {
  const { alignedA, alignedB } = alignBarSeries(rawA, rawB);
  const mode = String(options.mode || "zscore");
  const windows = Array.isArray(options.windows) && options.windows.length
    ? options.windows
    : [10, 20, 40, 60, 90, 120];
  const maxPoints = Math.max(25, Math.min(140, Math.round(toNum(options.maxPoints, 80))));

  const n = alignedA.length;
  if (n < 20) {
    return { x: [], y: [], z: [], mode, zTitle: "" };
  }

  const maxWin = Math.max(...windows);
  const startIdx = Math.max(Math.min(15, n - 1), n - maxPoints);
  const x = [];
  for (let i = startIdx; i < n; i += 1) x.push(alignedA[i].time);

  const logSpread = alignedA.map((a, i) => Math.log(a.close / alignedB[i].close));
  const retA = new Array(n).fill(0);
  const retB = new Array(n).fill(0);
  for (let i = 1; i < n; i += 1) {
    retA[i] = Math.log(alignedA[i].close / alignedA[i - 1].close);
    retB[i] = Math.log(alignedB[i].close / alignedB[i - 1].close);
  }

  const y = windows.map((w) => `${w}D`);
  const z = [];

  for (const w of windows) {
    const effW = Math.min(w, Math.max(5, n - 1));
    const row = [];
    for (let i = startIdx; i < n; i += 1) {
      const lo = Math.max(0, i - effW + 1);
      const len = i - lo + 1;
      if (len < 4) {
        row.push(0);
        continue;
      }

      if (mode === "corr") {
        let mA = 0;
        let mB = 0;
        const cLo = Math.max(1, i - effW + 1);
        const cLen = i - cLo + 1;
        for (let k = cLo; k <= i; k += 1) {
          mA += retA[k];
          mB += retB[k];
        }
        mA /= cLen;
        mB /= cLen;
        let cov = 0;
        let vA = 0;
        let vB = 0;
        for (let k = cLo; k <= i; k += 1) {
          const da = retA[k] - mA;
          const db = retB[k] - mB;
          cov += da * db;
          vA += da * da;
          vB += db * db;
        }
        const denom = Math.sqrt(vA * vB);
        const corr = denom < 1e-15 ? 0 : Math.max(-1, Math.min(1, cov / denom));
        row.push(roundN(corr, 3));
      } else if (mode === "spread") {
        const prevIdx = Math.max(0, i - effW);
        const rNow = alignedA[i].close / alignedB[i].close;
        const rPrev = alignedA[prevIdx].close / alignedB[prevIdx].close;
        const pct = (rNow / rPrev - 1) * 100;
        row.push(roundN(Math.max(-80, Math.min(80, pct)), 2));
      } else {
        let mean = 0;
        for (let k = lo; k <= i; k += 1) mean += logSpread[k];
        mean /= len;
        let sq = 0;
        for (let k = lo; k <= i; k += 1) {
          const d = logSpread[k] - mean;
          sq += d * d;
        }
        const std = Math.sqrt(sq / len);
        const zv = std < 1e-12 ? 0 : (logSpread[i] - mean) / std;
        row.push(roundN(Math.max(-4, Math.min(4, zv)), 3));
      }
    }
    z.push(row);
  }

  const zTitle = mode === "corr"
    ? "Korelacja Pearsona"
    : mode === "spread"
      ? "Siła względna A/B (%)"
      : "Z-Score log(A/B)";

  return { x, y, z, mode, zTitle, maxWin };
}

// ==============================================================================
// 4. BROWSER UI CONTROLLER FOR STAGE 2B (3rd Tab in Ultra Studio)
// ==============================================================================

function el(id) {
  return document.getElementById(id);
}

function fmtSigned(val, suffix = "%") {
  const n = toNum(val, 0);
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}${suffix}`;
}

export function mountUltraMultiChartStudio() {
  const panel = el("ultra-panel-multichart");
  if (!panel || panel.dataset.mounted === "1") return;
  panel.dataset.mounted = "1";

  let barsA = [];
  let symbolA = "PKO";
  let barsB = [];
  let symbolB = "";
  let leftChart = null;
  let rightChart = null;
  let catalogRecords = [];
  let lastLoadedKeyB = "";

  function disposeMultiCharts() {
    if (leftChart) {
      leftChart.remove();
      leftChart = null;
    }
    if (rightChart) {
      rightChart.remove();
      rightChart = null;
    }
  }

  function createCandlePane(hostId, bars) {
    const host = el(hostId);
    const lw = window.LightweightCharts;
    if (!host || !lw || !bars.length) return null;
    host.innerHTML = "";
    const chart = lw.createChart(host, {
      width: Math.max(260, host.clientWidth || 560),
      height: 310,
      layout: { background: { color: "#090f1c" }, textColor: "#cbd5e1" },
      grid: { vertLines: { color: "rgba(148,163,184,0.08)" }, horzLines: { color: "rgba(148,163,184,0.08)" } },
      timeScale: { borderColor: "rgba(148,163,184,0.2)" },
      rightPriceScale: { borderColor: "rgba(148,163,184,0.2)" },
    });
    const opts = {
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    };
    let series = null;
    if (typeof chart.addSeries === "function" && lw.CandlestickSeries) {
      series = chart.addSeries(lw.CandlestickSeries, opts);
    } else if (typeof chart.addCandlestickSeries === "function") {
      series = chart.addCandlestickSeries(opts);
    }
    if (series) {
      series.setData(bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
      chart.timeScale().fitContent();
    }
    return chart;
  }

  function recordLabel(rec) {
    const sym = rec.ticker || rec.symbol || rec.code || rec.id || "";
    const name = rec.name || rec.label || "";
    return name && name !== sym ? `${sym} — ${name}` : sym;
  }

  function recordKey(rec) {
    return String(rec.key || rec.ticker || rec.symbol || rec.id || "");
  }

  async function ensureCatalogLoaded() {
    if (catalogRecords.length) return catalogRecords;
    const api = window.__hetmanChartApi;
    if (api && typeof api.getRecords === "function") {
      const fromApi = api.getRecords();
      if (Array.isArray(fromApi) && fromApi.length) {
        catalogRecords = fromApi;
        populateInstrumentBSelect();
        return catalogRecords;
      }
    }
    try {
      const [sRes, eRes] = await Promise.all([
        fetch("data/stocks_bundle.json").then((r) => (r.ok ? r.json() : null)),
        fetch("data/etf_bundle.json").then((r) => (r.ok ? r.json() : null)),
      ]);
      const list = [];
      for (const e of eRes?.etfs || []) {
        list.push({ key: `etf:${e.ticker}`, ticker: e.ticker, name: e.name || e.ticker, kind: "etf", raw: e });
      }
      for (const c of sRes?.companies || []) {
        list.push({ key: `stock:${c.ticker}`, ticker: c.ticker, name: c.name || c.ticker, kind: "stock", detail_file: c.detail_file, raw: c });
      }
      catalogRecords = list;
      populateInstrumentBSelect();
    } catch (_err) {
      // Fallback gracefully
    }
    return catalogRecords;
  }

  function populateInstrumentBSelect() {
    const sel = el("mc-bench-select");
    if (!sel || !catalogRecords.length) return;
    const prevVal = sel.value;
    sel.innerHTML = catalogRecords
      .map((rec) => `<option value="${recordKey(rec)}">${recordLabel(rec)}</option>`)
      .join("");

    if (prevVal && catalogRecords.some((r) => recordKey(r) === prevVal)) {
      sel.value = prevVal;
      return;
    }
    // Prefer WIG20 ETF or major liquid GPW benchmark different from symbolA
    const preferred = ["ETFBW20TR", "WIG20", "PKN", "KGH", "PZU", "LPP", "PKO"];
    let chosen = null;
    for (const sym of preferred) {
      chosen = catalogRecords.find((r) => {
        const s = String(r.ticker || r.symbol || "").toUpperCase();
        return s === sym && s !== String(symbolA).toUpperCase();
      });
      if (chosen) break;
    }
    if (!chosen) {
      chosen = catalogRecords.find((r) => String(r.ticker || r.symbol || "").toUpperCase() !== String(symbolA).toUpperCase()) || catalogRecords[0];
    }
    if (chosen) sel.value = recordKey(chosen);
  }

  async function loadBarsForRecord(rec) {
    if (!rec) return [];
    const api = window.__hetmanChartApi;
    if (api && typeof api.loadBars === "function" && !rec.raw) {
      try {
        const rows = await api.loadBars(rec);
        const norm = normalizeOhlcBars(rows);
        if (norm.length) return norm;
      } catch (_err) {
        // Fallback below
      }
    }
    if (rec.raw?.history) return normalizeOhlcBars(rec.raw.history);
    if (rec.raw?.bars) return normalizeOhlcBars(rec.raw.bars);
    const df = rec.detail_file || rec.raw?.detail_file;
    if (df) {
      const url = df.startsWith("data/") ? df : `data/${df}`;
      const res = await fetch(url);
      if (res.ok) {
        const payload = await res.json();
        const rows = payload.history || payload.ohlcv || payload.bars || payload.prices || [];
        return normalizeOhlcBars(rows);
      }
    }
    return [];
  }

  function renderMultiCharts() {
    if (panel.hidden || !barsA.length) return;
    disposeMultiCharts();

    const mode = el("mc-layout-mode")?.value || "mtf_w1_d1";
    const leftTitle = el("mc-left-title");
    const rightTitle = el("mc-right-title");

    if (mode === "mtf_w1_d1") {
      const weeklyA = aggregateOhlcBars(barsA, "W1");
      if (leftTitle) leftTitle.textContent = `${symbolA} — Interwał W1 (Trend główny, ${weeklyA.length} tyg.)`;
      if (rightTitle) rightTitle.textContent = `${symbolA} — Interwał D1 (Timing wejścia, ${barsA.length} sesji)`;
      leftChart = createCandlePane("mc-left-chart", weeklyA);
      rightChart = createCandlePane("mc-right-chart", barsA);
    } else {
      const { alignedA, alignedB } = alignBarSeries(barsA, barsB.length ? barsB : barsA);
      if (leftTitle) leftTitle.textContent = `Instrument A: ${symbolA} (${alignedA.length} wspólnych sesji)`;
      if (rightTitle) rightTitle.textContent = `Instrument B: ${symbolB || symbolA} (${alignedB.length} wspólnych sesji)`;
      leftChart = createCandlePane("mc-left-chart", alignedA);
      rightChart = createCandlePane("mc-right-chart", alignedB);

      // Synchronize time scales between pane A and pane B
      if (leftChart && rightChart) {
        let syncing = false;
        leftChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (syncing || !range) return;
          syncing = true;
          try { rightChart.timeScale().setVisibleLogicalRange(range); } catch (_e) { /* ignore */ }
          syncing = false;
        });
        rightChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (syncing || !range) return;
          syncing = true;
          try { leftChart.timeScale().setVisibleLogicalRange(range); } catch (_e) { /* ignore */ }
          syncing = false;
        });
      }
    }
  }

  function renderRelativeAnd3D() {
    if (!barsA.length || !barsB.length) return;
    const zWin = Math.max(15, Math.min(200, toNum(el("mc-z-window")?.value, 60)));
    const mode3d = el("mc-3d-mode")?.value || "zscore";

    const rel = computeRelativeSeries(barsA, barsB, { zWindow: zWin, corrWindow: zWin, maWindow: 20 });
    const s = rel.summary;

    const statusEl = el("mc-status-bar");
    if (statusEl) {
      statusEl.textContent = `Para: ${symbolA} / ${symbolB} | Wspólne sesje: ${rel.count} | Okno statystyczne: ${zWin}D | Reżim: ${s.regime}`;
    }

    const kpiHost = el("mc-kpi-grid");
    if (kpiHost) {
      const cards = [
        [`Ratio ${symbolA}/${symbolB}`, s.latestRatio !== null ? s.latestRatio.toFixed(4) : "—", ""],
        ["Siła względna (20D)", fmtSigned(s.relReturn20dPct), s.relReturn20dPct >= 0 ? "is-pos" : "is-neg"],
        ["Siła względna (cały okres)", fmtSigned(s.totalRelReturnPct), s.totalRelReturnPct >= 0 ? "is-pos" : "is-neg"],
        [`Z-Score (${zWin}D)`, `${s.latestZScore >= 0 ? "+" : ""}${s.latestZScore.toFixed(2)}σ`, Math.abs(s.latestZScore) >= 2 ? "is-neg" : "is-pos"],
        [`Korelacja / Beta`, `${s.latestCorr.toFixed(2)} / ${s.latestBeta.toFixed(2)}`, ""],
        ["Half-Life OU (dni)", s.halfLifeDays !== null ? `${s.halfLifeDays} sesji` : "Trend / brak MR", ""],
      ];
      kpiHost.innerHTML = cards
        .map(([lbl, val, cls]) => `<div class="ultra-kpi-card"><div class="ultra-kpi-label">${lbl}</div><div class="ultra-kpi-val ${cls}">${val}</div></div>`)
        .join("");
    }

    if (!window.Plotly) return;

    const relPlotEl = el("mc-relative-plot");
    if (relPlotEl && rel.times.length) {
      window.Plotly.newPlot(
        relPlotEl,
        [
          { x: rel.times, y: rel.ratio, type: "scatter", mode: "lines", name: `Ratio ${symbolA}/${symbolB}`, line: { color: "#38bdf8", width: 2.2 } },
          { x: rel.times, y: rel.ratioSma, type: "scatter", mode: "lines", name: "SMA(20) Ratio", line: { color: "#f59e0b", width: 1.4, dash: "dot" } },
          { x: rel.times, y: rel.zScore, type: "scatter", mode: "lines", name: `Z-Score (${zWin}D)`, yaxis: "y2", line: { color: "#a78bfa", width: 1.5 } },
        ],
        {
          title: { text: `Wykres relatywny ${symbolA} / ${symbolB} + Z-Score`, font: { size: 13, color: "#f8fafc" } },
          margin: { l: 56, r: 52, t: 36, b: 34 },
          paper_bgcolor: "#090f1c",
          plot_bgcolor: "#090f1c",
          font: { color: "#cbd5e1", size: 11 },
          legend: { orientation: "h", y: 1.09 },
          xaxis: { gridcolor: "rgba(148,163,184,0.08)" },
          yaxis: { title: "Ratio A/B", gridcolor: "rgba(148,163,184,0.08)" },
          yaxis2: { title: "Z-Score (σ)", overlaying: "y", side: "right", showgrid: false, range: [-3.5, 3.5] },
          shapes: [
            { type: "line", xref: "paper", yref: "y2", x0: 0, x1: 1, y0: 2, y1: 2, line: { color: "rgba(239,68,68,0.5)", dash: "dash", width: 1 } },
            { type: "line", xref: "paper", yref: "y2", x0: 0, x1: 1, y0: -2, y1: -2, line: { color: "rgba(16,185,129,0.5)", dash: "dash", width: 1 } },
          ],
        },
        { responsive: true, displayModeBar: false },
      );
    }

    const surfEl = el("mc-surface-3d-plot");
    const surf = computeRelative3DSurface(barsA, barsB, { mode: mode3d, maxPoints: 80 });
    if (surfEl && surf.x.length && surf.z.length) {
      window.Plotly.newPlot(
        surfEl,
        [
          {
            type: "surface",
            x: surf.x,
            y: surf.y,
            z: surf.z,
            colorscale: mode3d === "corr" ? "Viridis" : "RdBu",
            reversescale: mode3d !== "corr",
            colorbar: { title: { text: surf.zTitle, font: { size: 10 } }, thickness: 12, len: 0.75 },
          },
        ],
        {
          title: { text: `Powierzchnia 3D: ${surf.zTitle} (${symbolA}/${symbolB})`, font: { size: 13, color: "#f8fafc" } },
          margin: { l: 8, r: 8, t: 36, b: 10 },
          paper_bgcolor: "#090f1c",
          font: { color: "#cbd5e1", size: 10 },
          scene: {
            bgcolor: "#090f1c",
            xaxis: { title: "Czas", gridcolor: "rgba(148,163,184,0.16)" },
            yaxis: { title: "Okno", gridcolor: "rgba(148,163,184,0.16)" },
            zaxis: { title: surf.zTitle, gridcolor: "rgba(148,163,184,0.16)" },
            camera: { eye: { x: 1.55, y: 1.45, z: 0.95 } },
          },
        },
        { responsive: true, displayModeBar: false },
      );
    }
  }

  async function refreshAll(forceReloadB = false) {
    await ensureCatalogLoaded();
    const sel = el("mc-bench-select");
    const keyB = sel?.value || "";
    const recB = catalogRecords.find((r) => recordKey(r) === keyB) || catalogRecords[0];
    if (recB && (forceReloadB || keyB !== lastLoadedKeyB || !barsB.length)) {
      symbolB = recB.ticker || recB.symbol || recB.name || "BENCH";
      barsB = await loadBarsForRecord(recB);
      lastLoadedKeyB = keyB;
    }
    if (!barsB.length) {
      symbolB = symbolA;
      barsB = barsA.slice();
    }
    renderMultiCharts();
    renderRelativeAnd3D();
  }

  el("mc-layout-mode")?.addEventListener("change", () => renderMultiCharts());
  el("mc-bench-select")?.addEventListener("change", () => refreshAll(true));
  el("mc-z-window")?.addEventListener("change", () => renderRelativeAnd3D());
  el("mc-3d-mode")?.addEventListener("change", () => renderRelativeAnd3D());
  el("mc-run-btn")?.addEventListener("click", () => refreshAll(true));

  window.addEventListener("hetman:ultra-tab", (ev) => {
    if (ev.detail?.tab === "multichart") {
      refreshAll(false);
    }
  });

  function syncFromChartEvent(detail) {
    if (!detail || !Array.isArray(detail.bars) || detail.bars.length < 20) return;
    barsA = normalizeOhlcBars(detail.bars);
    symbolA = detail.record?.ticker || detail.record?.symbol || detail.record?.name || "GPW";
    ensureCatalogLoaded().then(() => {
      if (!panel.hidden) refreshAll(false);
    });
  }

  window.addEventListener("hetman:chart-data", (ev) => syncFromChartEvent(ev.detail));
  if (window.__hetmanLastChartData) {
    syncFromChartEvent(window.__hetmanLastChartData);
  }
}
