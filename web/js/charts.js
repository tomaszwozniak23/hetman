import { portfolioStore } from "./portfolio_store.js";
import { mountAnalysisLibrary } from "./analysis_library.js?v=2";
import { INDICATOR_CATALOG, INDICATOR_FAMILIES } from "./indicators_catalog.js?v=2";
import { calculateIndicator } from "./chart_indicators.js?v=2";
import {
  calculateVolumeProfile,
  detectPricePattern,
  detectMarketStructure,
  detectDoubleBottom,
  detectCandlestickPatterns,
  ema,
  sma,
  rsi,
  evaluateCustomFormula,
  findPivots,
  findSupportResistance,
} from "./chart_patterns.js";
import {
  adx, anchoredVwap, arimaForecast, averageTrueRange, breakdownReplay, chaikinMoneyFlow, donchian,
  marketStructure, moneyFlowIndex, momentumThrust, onBalanceVolume, parameterSensitivity, pricePatternMatch,
  stochastic, supertrend, volumeProfile, wyckoffChurn, zScore,
} from "./chart_quant.js";

function runCustomIndicatorScript(bars, rawCode) {
  const code = String(rawCode || "").trim();
  if (!code) throw new Error("Wpisz kod lub wzor wskaznika.");
  if (!Array.isArray(bars) || !bars.length) return [];
  const isFullScript = /\b(return|const|let|var|for|while|function|if)\b|;|=>|\n/.test(code);
  if (!isFullScript) {
    return evaluateCustomFormula(bars, code);
  }
  const Open = bars.map((b) => Number(b.open ?? b.close));
  const High = bars.map((b) => Number(b.high ?? b.close));
  const Low = bars.map((b) => Number(b.low ?? b.close));
  const Close = bars.map((b) => Number(b.close));
  const Volume = bars.map((b) => Number(b.volume ?? 0));

  const SMA = (period = 20, src = Close) => sma(src, Math.max(1, Math.round(period)));
  const EMA = (period = 20, src = Close) => ema(src, Math.max(1, Math.round(period)));
  const RSI = (period = 14, src = Close) => rsi(src, Math.max(2, Math.round(period)));
  const ATR = (period = 14) => averageTrueRange(bars, Math.max(1, Math.round(period)));
  const SMA_VOL = (period = 20) => sma(Volume, Math.max(1, Math.round(period)));
  const STDEV = (period = 20, src = Close) => {
    const p = Math.max(2, Math.round(period));
    return src.map((_, i) => {
      if (i < p - 1) return null;
      const slice = src.slice(i - p + 1, i + 1).filter(Number.isFinite);
      if (slice.length < p) return null;
      const m = slice.reduce((a, b) => a + b, 0) / p;
      const v = slice.reduce((a, b) => a + (b - m) ** 2, 0) / p;
      return Math.sqrt(v);
    });
  };
  const HIGHEST = (period = 20, src = High) => {
    const p = Math.max(1, Math.round(period));
    return src.map((_, i) => (i < p - 1 ? null : Math.max(...src.slice(i - p + 1, i + 1))));
  };
  const LOWEST = (period = 20, src = Low) => {
    const p = Math.max(1, Math.round(period));
    return src.map((_, i) => (i < p - 1 ? null : Math.min(...src.slice(i - p + 1, i + 1))));
  };

  const fn = new Function(
    "bars", "Open", "High", "Low", "Close", "Volume",
    "SMA", "EMA", "RSI", "ATR", "SMA_VOL", "STDEV", "HIGHEST", "LOWEST",
    `"use strict";\n${code}`
  );
  const rawOut = fn(bars, Open, High, Low, Close, Volume, SMA, EMA, RSI, ATR, SMA_VOL, STDEV, HIGHEST, LOWEST);
  const arr = Array.isArray(rawOut) ? rawOut : (Array.isArray(rawOut?.values) ? rawOut.values : null);
  if (!arr) throw new Error("Skrypt musi zwrocic tablice liczb (np. return Close.map(...);).");
  const out = bars.map((_, i) => {
    const v = Number(arr[i]);
    return Number.isFinite(v) ? v : null;
  });
  if (!out.some((v) => v !== null)) throw new Error("Skrypt zwrocil same puste wartosci (null/NaN).");
  return out;
}

const PRESET_STORAGE_KEY = "hetman.charts.presets.v1";
const FORMULA_STORAGE_KEY = "hetman.charts.formula.v1";
const FORMULAS_STORAGE_KEY = "hetman.charts.formulas.v2";
const DRAWINGS_STORAGE_KEY = "hetman.charts.drawings.v1";
const COLORS = ["#2962ff", "#38bdf8", "#089981", "#ff9800", "#f23645", "#00c087", "#aeb4bf"];
const DELTA_NOTE = "Estymacja EOD na podstawie pozycji zamknięcia w zakresie świecy (dane dzienne bez ticków bid/ask)";
const DEFAULT_INDICATORS = {
  overlays: { ema: [], sma: [], bb: false, bbPeriod: 20, bbDeviation: 2, fibonacci: false, sr: false, fv: false, volumeProfile: false, patterns: false, structure: false, candles: false, supertrend: false, supertrendPeriod: 10, supertrendMultiplier: 3, donchian: false, donchianPeriod: 20, keltner: false, keltnerPeriod: 20, vwap: false, vwapAnchor: "week", quantChurn: false, quantReplay: false, quantThrust: false, quantMatch: false },
  panels: { volume: false, delta: false, rsi: false, rsiPeriod: 14, macd: false, macdFast: 12, macdSlow: 26, macdSignal: 9, atr: false, atrPeriod: 14, stochRsi: false, custom: false, relative: false, range52w: false, adx: false, adxPeriod: 14, stochastic: false, zscore: false, zscorePeriod: 20, obv: false, mfi: false, mfiPeriod: 14, cmf: false, cmfPeriod: 20 },
};

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const isFiniteNumber = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

const state = {
  stocks: [],
  etfs: [],
  indices: [],
  records: new Map(),
  seriesCache: new Map(),
  selected: null,
  rawBars: [],
  displayBars: [],
  interval: "1D",
  range: "3M",
  chartType: "candles",
  indicators: structuredClone(DEFAULT_INDICATORS),
  catalogIndicators: [],
  computedIndicators: [],
  editingIndicator: null,
  customFormulas: [],
  showEvents: false,
  drawMode: "cursor",
  drawingStart: null,
  drawings: [],
  drawingAbort: null,
  comparisons: [],
  customPresets: {},
  charts: [],
  panelCharts: [],
  mainChart: null,
  mainSeries: null,
  viewStartTime: null,
  viewEndTime: null,
  comparisonSeries: new Map(),
  benchmarkZeroLine: null,
  portfolioReady: false,
  renderSequence: 0,
  syncingCharts: false,
  analysisView: "main",
  analyticsFocus: null,
  analyticsSequence: 0,
  analyticsCharts: [],
  news: [],
  selectedDetail: null,
  customFormula: "EMA(20) - EMA(50)",
  sensitivityTable: false,
  chartDirty: false,
  watchlistFilter: "all",
  watchlistSequence: 0,
};

function showStatus(message, isError = false, autoHide = false) {
  const element = $("#chart-status");
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.classList.toggle("is-visible", Boolean(message));
  if (autoHide && !isError) window.setTimeout(() => element.classList.remove("is-visible"), 3600);
}

function formatNumber(value, digits = 2) {
  if (!isFiniteNumber(value)) return "—";
  return Number(value).toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatPrice(value, record = state.selected) {
  if (!isFiniteNumber(value)) return "—";
  const currency = record?.currency || "PLN";
  const amount = Number(value).toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (record?.kind === "indices") return amount;
  return currency === "PLN" ? `${amount} zł` : `${amount} ${currency}`;
}

function formatSignedPct(value) {
  if (!isFiniteNumber(value)) return "—";
  const number = Number(value);
  return `${number > 0 ? "+" : ""}${number.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function updateIndicatorControls() {
  const { overlays, panels } = state.indicators;
  $("#overlay-ema").checked = overlays.ema.length > 0;
  $("#ema-periods").value = overlays.ema.join(",") || "20,50,200";
  $("#overlay-sma").checked = overlays.sma.length > 0;
  $("#sma-periods").value = overlays.sma.join(",") || "50,200";
  $("#overlay-bb").checked = overlays.bb;
  $("#bb-period").value = overlays.bbPeriod;
  $("#bb-deviation").value = overlays.bbDeviation;
  $("#overlay-fibonacci").checked = overlays.fibonacci;
  $("#overlay-sr").checked = overlays.sr;
  $("#overlay-fv").checked = overlays.fv;
  $("#overlay-volume-profile").checked = overlays.volumeProfile;
  $("#overlay-patterns").checked = overlays.patterns;
  $("#overlay-structure").checked = Boolean(overlays.structure);
  $("#overlay-candles").checked = Boolean(overlays.candles);
  ["supertrend", "donchian", "keltner", "vwap"].forEach((name) => { $(`#overlay-${name}`).checked = Boolean(overlays[name]); });
  [["churn", "quantChurn"], ["replay", "quantReplay"], ["thrust", "quantThrust"], ["match", "quantMatch"]].forEach(([id, name]) => { $(`#overlay-quant-${id}`).checked = Boolean(overlays[name]); });
  $("#supertrend-period").value = overlays.supertrendPeriod ?? 10;
  $("#supertrend-multiplier").value = overlays.supertrendMultiplier ?? 3;
  $("#donchian-period").value = overlays.donchianPeriod ?? 20;
  $("#keltner-period").value = overlays.keltnerPeriod ?? 20;
  $("#vwap-anchor").value = overlays.vwapAnchor ?? "week";
  $("#toggle-structure").setAttribute("aria-pressed", String(Boolean(overlays.structure)));
  Object.entries({
    "panel-volume": panels.volume,
    "panel-delta": panels.delta,
    "panel-rsi": panels.rsi,
    "panel-macd": panels.macd,
    "panel-atr": panels.atr,
    "panel-stoch-rsi": panels.stochRsi,
    "panel-custom": panels.custom,
    "panel-relative": panels.relative,
    "panel-52w": panels.range52w,
    "panel-adx": panels.adx,
    "panel-stochastic": panels.stochastic,
    "panel-zscore": panels.zscore,
    "panel-obv": panels.obv,
    "panel-mfi": panels.mfi,
    "panel-cmf": panels.cmf,
  }).forEach(([id, value]) => { $(`#${id}`).checked = value; });
  $("#rsi-period").value = panels.rsiPeriod;
  $("#macd-fast").value = panels.macdFast;
  $("#macd-slow").value = panels.macdSlow;
  $("#macd-signal").value = panels.macdSignal;
  $("#atr-period").value = panels.atrPeriod;
  $("#adx-period").value = panels.adxPeriod ?? 14;
  $("#zscore-period").value = panels.zscorePeriod ?? 20;
  $("#mfi-period").value = panels.mfiPeriod ?? 14;
  $("#cmf-period").value = panels.cmfPeriod ?? 20;
  $("#custom-formula").value = state.customFormula;
}

function parsePeriodList(value, fallback) {
  const periods = String(value).split(",")
    .map((item) => Number.parseInt(item.trim(), 10))
    .filter((item) => Number.isInteger(item) && item >= 2 && item <= 500);
  return [...new Set(periods)].sort((left, right) => left - right).slice(0, 8).length
    ? [...new Set(periods)].sort((left, right) => left - right).slice(0, 8)
    : fallback;
}

function readIndicatorControls() {
  const number = (selector, fallback, min, max) => {
    const value = Number($(selector).value);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
  };
  return {
    overlays: {
      ema: $("#overlay-ema").checked ? parsePeriodList($("#ema-periods").value, [20, 50, 200]) : [],
      sma: $("#overlay-sma").checked ? parsePeriodList($("#sma-periods").value, [50, 200]) : [],
      bb: $("#overlay-bb").checked,
      bbPeriod: number("#bb-period", 20, 2, 200),
      bbDeviation: Math.min(5, Math.max(0.5, Number($("#bb-deviation").value) || 2)),
      fibonacci: $("#overlay-fibonacci").checked,
      sr: $("#overlay-sr").checked,
      fv: $("#overlay-fv").checked,
      volumeProfile: $("#overlay-volume-profile").checked,
      patterns: $("#overlay-patterns").checked,
      structure: $("#overlay-structure").checked,
      candles: $("#overlay-candles").checked,
      supertrend: $("#overlay-supertrend").checked,
      supertrendPeriod: number("#supertrend-period", 10, 2, 100),
      supertrendMultiplier: Math.min(10, Math.max(0.5, Number($("#supertrend-multiplier").value) || 3)),
      donchian: $("#overlay-donchian").checked,
      donchianPeriod: number("#donchian-period", 20, 2, 200),
      keltner: $("#overlay-keltner").checked,
      keltnerPeriod: number("#keltner-period", 20, 2, 200),
      vwap: $("#overlay-vwap").checked,
      vwapAnchor: $("#vwap-anchor").value,
      quantChurn: $("#overlay-quant-churn").checked,
      quantReplay: $("#overlay-quant-replay").checked,
      quantThrust: $("#overlay-quant-thrust").checked,
      quantMatch: $("#overlay-quant-match").checked,
    },
    panels: {
      volume: $("#panel-volume").checked,
      delta: $("#panel-delta").checked,
      rsi: $("#panel-rsi").checked,
      rsiPeriod: number("#rsi-period", 14, 2, 100),
      macd: $("#panel-macd").checked,
      macdFast: number("#macd-fast", 12, 2, 100),
      macdSlow: number("#macd-slow", 26, 3, 200),
      macdSignal: number("#macd-signal", 9, 2, 100),
      atr: $("#panel-atr").checked,
      atrPeriod: number("#atr-period", 14, 2, 100),
      stochRsi: $("#panel-stoch-rsi").checked,
      custom: $("#panel-custom").checked,
      relative: $("#panel-relative").checked,
      range52w: $("#panel-52w").checked,
      adx: $("#panel-adx").checked,
      adxPeriod: number("#adx-period", 14, 2, 100),
      stochastic: $("#panel-stochastic").checked,
      zscore: $("#panel-zscore").checked,
      zscorePeriod: number("#zscore-period", 20, 2, 200),
      obv: $("#panel-obv").checked,
      mfi: $("#panel-mfi").checked,
      mfiPeriod: number("#mfi-period", 14, 2, 200),
      cmf: $("#panel-cmf").checked,
      cmfPeriod: number("#cmf-period", 20, 2, 200),
    },
  };
}

function normalizeBars(rows, { closeOnly = false } = {}) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  return rows.map((row) => {
    const time = String(row.trade_date || row.date || row.time || "").slice(0, 10);
    if (!isFiniteNumber(row.close ?? row.value) || (!closeOnly && ![row.open, row.high, row.low].every(isFiniteNumber))) return null;
    const close = Number(row.close ?? row.value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(time) || !Number.isFinite(close) || seen.has(time)) return null;
    seen.add(time);
    const open = closeOnly ? close : Number(row.open);
    const high = closeOnly ? close : Number(row.high);
    const low = closeOnly ? close : Number(row.low);
    if (![open, high, low].every(Number.isFinite) || high < low) return null;
    return {
      time,
      open,
      high,
      low,
      close,
      volume: closeOnly || row.volume == null ? null : Math.max(0, Number(row.volume)),
      turnover: row.turnover_pln == null ? null : Number(row.turnover_pln),
    };
  }).filter(Boolean).sort((left, right) => left.time.localeCompare(right.time));
}

function periodKey(time, interval) {
  if (interval === "1D") return time;
  const date = new Date(`${time}T00:00:00Z`);
  if (interval === "1M") return `${time.slice(0, 7)}-01`;
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day);
  return date.toISOString().slice(0, 10);
}

function aggregateBars(bars, interval) {
  if (interval === "1D") return bars.map((bar) => ({ ...bar }));
  const groups = new Map();
  bars.forEach((bar) => {
    const key = periodKey(bar.time, interval);
    if (!groups.has(key)) {
      groups.set(key, { ...bar, time: key, volume: isFiniteNumber(bar.volume) ? Number(bar.volume) : 0, hasVolume: isFiniteNumber(bar.volume) });
      return;
    }
    const group = groups.get(key);
    group.high = Math.max(group.high, bar.high);
    group.low = Math.min(group.low, bar.low);
    group.close = bar.close;
    if (isFiniteNumber(bar.volume)) {
      group.volume += Number(bar.volume);
      group.hasVolume = true;
    }
  });
  return [...groups.values()].map(({ hasVolume, ...bar }) => ({ ...bar, volume: hasVolume ? bar.volume : null }));
}

function atr(bars, period = 14) {
  const values = bars.map((bar, index) => {
    const previousClose = bars[index - 1]?.close ?? bar.close;
    return Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose));
  });
  const result = Array(values.length).fill(null);
  if (values.length < period) return result;
  let average = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  result[period - 1] = average;
  for (let index = period; index < values.length; index += 1) {
    average = (average * (period - 1) + values[index]) / period;
    result[index] = average;
  }
  return result;
}

function bollinger(values, period, deviation) {
  const mid = sma(values, period);
  const upper = Array(values.length).fill(null);
  const lower = Array(values.length).fill(null);
  for (let index = period - 1; index < values.length; index += 1) {
    const mean = mid[index];
    const variance = values.slice(index - period + 1, index + 1)
      .reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const band = Math.sqrt(variance) * deviation;
    upper[index] = mean + band;
    lower[index] = mean - band;
  }
  return { mid, upper, lower };
}

function stochasticRsi(values, rsiPeriod = 14, stochPeriod = 14) {
  const rsiValues = rsi(values, rsiPeriod);
  const raw = Array(values.length).fill(null);
  for (let index = rsiPeriod + stochPeriod - 1; index < values.length; index += 1) {
    const window = rsiValues.slice(index - stochPeriod + 1, index + 1).filter(isFiniteNumber);
    if (window.length !== stochPeriod) continue;
    const min = Math.min(...window);
    const max = Math.max(...window);
    raw[index] = max === min ? 0 : ((rsiValues[index] - min) / (max - min)) * 100;
  }
  const compact = raw.map((value) => value ?? 0);
  const k = sma(compact, 3).map((value, index) => raw[index] == null ? null : value);
  const dValues = sma(k.map((value) => value ?? 0), 3).map((value, index) => k[index] == null ? null : value);
  return { k, d: dValues };
}

function lineData(bars, values) {
  return bars.map((bar, index) => isFiniteNumber(values[index])
    ? { time: bar.time, value: Number(values[index]) }
    : { time: bar.time });
}

function periodCount(range, interval) {
  const counts = {
    "1D": { "1M": 21, "3M": 63, "6M": 126, "1Y": 252, "3Y": 756 },
    "1W": { "1M": 4, "3M": 13, "6M": 26, "1Y": 52, "3Y": 156 },
    "1M": { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36 },
  };
  return range === "Max" ? Infinity : counts[interval]?.[range] || 63;
}

function priceLine(series, price, title, color, lineStyle = 2) {
  if (!isFiniteNumber(price) || !series?.createPriceLine) return null;
  return series.createPriceLine({
    price: Number(price),
    color,
    lineWidth: 1,
    lineStyle,
    axisLabelVisible: true,
    title,
  });
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

function groupRecords() {
  state.records.clear();
  [...state.stocks, ...state.etfs, ...state.indices].forEach((record) => {
    state.records.set(`${record.kind}:${record.ticker}`, record);
  });
}

function currentGroupRecords() {
  const group = $("#instrument-group").value;
  return group === "stocks" ? state.stocks : group === "etfs" ? state.etfs : group === "indices" ? state.indices : [...state.stocks, ...state.etfs, ...state.indices];
}

function renderInstrumentResults(query = "") {
  const container = $("#instrument-results");
  const normalized = query.trim().toLocaleLowerCase("pl-PL");
  const matches = currentGroupRecords().filter((record) => (
    !normalized || `${record.ticker} ${record.name || ""}`.toLocaleLowerCase("pl-PL").includes(normalized)
  )).slice(0, 50);
  if (!matches.length) {
    container.innerHTML = `<div class="chart-no-results">Brak instrumentów pasujących do wyszukiwania.</div>`;
  } else {
    container.innerHTML = matches.map((record) => `
      <button class="chart-instrument-result" type="button" role="option" data-record="${escapeHtml(`${record.kind}:${record.ticker}`)}">
        <span class="chart-result-avatar">${escapeHtml(record.ticker.slice(0, 2))}</span>
        <span><strong>${escapeHtml(record.ticker)}</strong><small>${escapeHtml(record.name || record.index_group || record.kind)}</small></span>
        <span class="chart-result-kind">${escapeHtml(record.groupLabel)}</span>
      </button>`).join("");
  }
  container.hidden = false;
}

function hideInstrumentResults() {
  $("#instrument-results").hidden = true;
}

function populateComparisonSelect() {
  const select = $("#compare-instrument");
  const records = [...state.stocks, ...state.etfs, ...state.indices]
    .sort((left, right) => left.kind.localeCompare(right.kind) || left.ticker.localeCompare(right.ticker));
  const groups = new Map();
  records.forEach((record) => {
    if (!groups.has(record.groupLabel)) groups.set(record.groupLabel, []);
    groups.get(record.groupLabel).push(record);
  });
  select.innerHTML = `<option value="">Wybierz benchmark lub spółkę</option>${[...groups.entries()].map(([label, items]) =>
    `<optgroup label="${escapeHtml(label)}">${items.map((record) =>
      `<option value="${escapeHtml(`${record.kind}:${record.ticker}`)}">${escapeHtml(record.ticker)} · ${escapeHtml(record.name || "")}</option>`,
    ).join("")}</optgroup>`,
  ).join("")}`;
}

function updateInstrumentSummary() {
  const record = state.selected;
  if (!record) return;
  updateIntervalAndRange();
  const latest = state.rawBars.at(-1);
  const previous = state.rawBars.at(-2);
  const change = latest && previous && previous.close !== 0 ? (latest.close / previous.close - 1) * 100 : null;
  const avatar = $("#instrument-avatar");
  avatar.innerHTML = record.logo_url ? `<img src="${escapeHtml(record.logo_url)}" alt="" onerror="this.remove()" /><span>${escapeHtml(record.ticker.slice(0, 2))}</span>` : escapeHtml(record.ticker.slice(0, 2));
  $("#instrument-ticker").textContent = record.ticker;
  $("#instrument-name").textContent = record.name || record.groupLabel;
  $("#instrument-price").textContent = latest ? formatPrice(latest.close, record) : "—";
  const changeElement = $("#instrument-change");
  changeElement.textContent = formatSignedPct(change);
  changeElement.classList.toggle("is-positive", Number(change) >= 0);
  changeElement.classList.toggle("is-negative", Number(change) < 0);
  $("#instrument-source").textContent = record.kind === "indices" ? "Zamknięcia · lokalny benchmark" : `${record.as_of_date || latest?.time || "Dane lokalne"}`;
  $("#chart-last-session").textContent = latest?.time ? `Ostatnia sesja: ${latest.time}` : "Brak sesji";
  $("#instrument-favorite").textContent = isFavorite(record) ? "★" : "☆";
  $("#instrument-favorite").setAttribute("aria-label", isFavorite(record) ? "Usuń z ulubionych" : "Dodaj do ulubionych");
  updateWatchlistQuickView();
}

function addRecordList(source, kind, groupLabel) {
  return (Array.isArray(source) ? source : []).map((record) => ({ ...record, kind, groupLabel }));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

async function loadBars(record) {
  const cacheKey = `${record.kind}:${record.ticker}`;
  if (state.seriesCache.has(cacheKey)) return state.seriesCache.get(cacheKey);
  let bars;
  let detail = null;
  if (record.kind === "indices") {
    const benchmark = record.benchmark;
    const closes = Array.isArray(benchmark.closes) ? benchmark.closes : [];
    const rows = benchmark.dates.map((date, index) => ({ trade_date: date, close: closes[index] }));
    bars = normalizeBars(rows, { closeOnly: true });
  } else {
    const detailPath = record.kind === "stocks"
      ? record.detail_file || `stocks/${encodeURIComponent(record.ticker)}.json`
      : record.history_file;
    if (!detailPath) throw new Error(`Brak pliku historii dla ${record.ticker}.`);
    detail = await fetchJson(`data/${detailPath.split("/").map(encodeURIComponent).join("/")}`);
    bars = normalizeBars(detail.history || []);
  }
  if (!bars.length) throw new Error(`Brak lokalnej historii OHLCV dla ${record.ticker}.`);
  const result = { bars, detail, closeOnly: record.kind === "indices" };
  state.seriesCache.set(cacheKey, result);
  return result;
}

function setActiveButtons(selector, dataAttribute, value) {
  document.querySelectorAll(selector).forEach((button) => {
    const active = button.dataset[dataAttribute] === value;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function applyRange() {
  const chart = state.mainChart;
  if (!chart || !state.displayBars.length) return;
  const periods = periodCount(state.range, state.interval);
  const ytdIndex = state.range === "YTD" ? state.displayBars.findIndex((bar) => bar.time >= `${state.displayBars.at(-1).time.slice(0, 4)}-01-01`) : -1;
  const startIndex = state.range === "YTD" ? Math.max(0, ytdIndex) : Number.isFinite(periods) ? Math.max(0, state.displayBars.length - periods) : 0;
  const first = state.displayBars[startIndex];
  const last = state.displayBars.at(-1);
  if (!first || !last) return;
  const range = { from: first.time, to: last.time };
  try {
    if (first.time === last.time) {
      const logical = { from: Math.max(-1, startIndex - 1), to: startIndex + 1 };
      chart.timeScale().setVisibleLogicalRange(logical);
      state.panelCharts.forEach((panelChart) => panelChart.timeScale().setVisibleLogicalRange(logical));
    } else {
      chart.timeScale().setVisibleRange(range);
      state.panelCharts.forEach((panelChart) => panelChart.timeScale().setVisibleRange(range));
    }
  } catch (error) {
    showStatus(`Nie można ustawić zakresu wykresu: ${errorText(error)}`, true);
  }
  state.viewStartTime = first.time;
  state.viewEndTime = last.time;
  updateComparisonSeries();
  drawVolumeProfile();
}

function comparisonPercentData(comparison) {
  const firstVisibleIndex = Math.max(0, state.displayBars.length - periodCount(state.range, state.interval));
  const baseTime = state.displayBars[firstVisibleIndex]?.time || state.displayBars[0]?.time;
  if (!baseTime) return [];
  const firstBenchmark = comparison.bars.find((bar) => bar.time >= baseTime);
  if (!firstBenchmark || firstBenchmark.close === 0) return [];
  return comparison.bars
    .filter((bar) => bar.time >= firstBenchmark.time)
    .map((bar) => ({
      time: bar.time,
      value: ((bar.close / firstBenchmark.close) - 1) * 100,
    }))
    .filter((point) => Number.isFinite(point.value));
}

function updateComparisonSeries() {
  if (!state.mainChart || !window.LightweightCharts) return;
  const { LineSeries } = window.LightweightCharts;
  const activeKeys = new Set(state.comparisons.map((c) => c.key));
  for (const [key, series] of [...state.comparisonSeries.entries()]) {
    if (!activeKeys.has(key)) {
      try { state.mainChart.removeSeries(series); } catch {}
      state.comparisonSeries.delete(key);
    }
  }
  if (state.benchmarkZeroLine) {
    try { (state.benchmarkZeroOwner || state.mainSeries)?.removePriceLine(state.benchmarkZeroLine); } catch {}
    state.benchmarkZeroLine = null;
    state.benchmarkZeroOwner = null;
  }
  let firstCompSeries = null;
  state.comparisons.forEach((comparison) => {
    let series = state.comparisonSeries.get(comparison.key);
    if (!series) {
      series = state.mainChart.addSeries(LineSeries, {
        color: comparison.color,
        lineWidth: 2,
        priceScaleId: "left",
        lastValueVisible: true,
        priceLineVisible: false,
        title: comparison.record.ticker,
        priceFormat: { type: "custom", minMove: 0.01, formatter: (value) => `${formatNumber(value, 1)}%` },
      });
      state.comparisonSeries.set(comparison.key, series);
    }
    series.applyOptions({ color: comparison.color, title: comparison.record.ticker });
    series.setData(comparisonPercentData(comparison));
    if (!firstCompSeries) firstCompSeries = series;
  });
  if (state.comparisons.length && firstCompSeries) {
    state.mainChart.priceScale("left").applyOptions({ visible: true, borderColor: "#2a2e39" });
    state.benchmarkZeroLine = priceLine(firstCompSeries, 0, "0% benchmark", "#697386", 2);
    state.benchmarkZeroOwner = firstCompSeries;
  } else {
    state.mainChart.priceScale("left").applyOptions({ visible: false });
  }
}

function renderComparisonChips() {
  $("#comparison-chips").innerHTML = state.comparisons.map((comparison) => `
    <span class="chart-comparison-chip" style="--comparison-color:${comparison.color}">
      <i></i><strong>${escapeHtml(comparison.record.ticker)}</strong><small>zwrot %</small>
      <button type="button" data-remove-comparison="${escapeHtml(comparison.key)}" aria-label="Usuń benchmark ${escapeHtml(comparison.record.ticker)}">×</button>
    </span>`).join("");
}

async function addComparison(key) {
  const record = state.records.get(key);
  if (!record) return;
  if (key === `${state.selected.kind}:${state.selected.ticker}`) {
    showStatus("Wybierz inny instrument niż aktualnie wyświetlany.", true, true);
    return;
  }
  if (state.comparisons.some((comparison) => comparison.key === key)) return;
  try {
    const { bars } = await loadBars(record);
    const comparison = { key, record, bars, color: COLORS[state.comparisons.length % COLORS.length] };
    state.comparisons.push(comparison);
    renderComparisonChips();
    if (!state.mainChart) renderEngine();
    else {
      state.mainChart.priceScale("left").applyOptions({ visible: true, borderColor: "#2a2e39" });
      updateComparisonSeries();
    }
    showStatus(`Dodano ${record.ticker} jako benchmark zwrotu procentowego.`, false, true);
  } catch (error) {
    showStatus(`Nie można dodać porównania ${record.ticker}: ${errorText(error)}`, true);
  }
}

function removeComparison(key) {
  const removed = state.comparisons.find((c) => c.key === key);
  state.comparisons = state.comparisons.filter((comparison) => comparison.key !== key);
  const series = state.comparisonSeries.get(key);
  if (series && state.mainChart) {
    if (state.benchmarkZeroLine && state.benchmarkZeroOwner === series) {
      try { series.removePriceLine(state.benchmarkZeroLine); } catch {}
      state.benchmarkZeroLine = null;
      state.benchmarkZeroOwner = null;
    }
    try { state.mainChart.removeSeries(series); } catch {}
    state.comparisonSeries.delete(key);
  }
  renderComparisonChips();
  updateComparisonSeries();
  if (removed) showStatus(`Usuni?to benchmark ${removed.record.ticker}.`, false, true);
}

function addLineOverlay(chart, bars, values, title, color, lineWidth = 1) {
  const { LineSeries } = window.LightweightCharts;
  const series = chart.addSeries(LineSeries, {
    color,
    lineWidth,
    title,
    lastValueVisible: false,
    priceLineVisible: false,
    crosshairMarkerVisible: false,
  });
  series.setData(lineData(bars, values));
  return series;
}

function addPriceOverlays(chart, series) {
  const bars = state.displayBars;
  const closes = bars.map((bar) => bar.close);
  const { overlays } = state.indicators;
  overlays.ema.forEach((period, index) => addLineOverlay(chart, bars, ema(closes, period), `EMA ${period}`, COLORS[index % COLORS.length]));
  overlays.sma.forEach((period, index) => addLineOverlay(chart, bars, sma(closes, period), `SMA ${period}`, COLORS[(index + 3) % COLORS.length]));

  if (overlays.bb) {
    const bands = bollinger(closes, overlays.bbPeriod, overlays.bbDeviation);
    addLineOverlay(chart, bars, bands.upper, "BB upper", "#9aa4b2");
    addLineOverlay(chart, bars, bands.mid, "BB middle", "#7284a1");
    addLineOverlay(chart, bars, bands.lower, "BB lower", "#9aa4b2");
  }

  const hasOhlc = state.selected.kind !== "indices";
  if (hasOhlc && overlays.supertrend) {
    addLineOverlay(chart, bars, supertrend(bars, overlays.supertrendPeriod ?? 10, overlays.supertrendMultiplier ?? 3).map((v) => v?.value), "Supertrend", "#ff9800", 2);
  }
  if (hasOhlc && overlays.donchian) {
    const channel = donchian(bars, overlays.donchianPeriod ?? 20);
    addLineOverlay(chart, bars, channel.map((v) => v?.upper), "Donchian górny", "#089981");
    addLineOverlay(chart, bars, channel.map((v) => v?.lower), "Donchian dolny", "#f23645");
  }
  if (hasOhlc && overlays.keltner) {
    const period = overlays.keltnerPeriod ?? 20, middle = ema(closes, period), ranges = averageTrueRange(bars, period);
    addLineOverlay(chart, bars, middle.map((v, i) => ranges[i] === null ? null : v + 2 * ranges[i]), "Keltner górny", "#8ba7ed");
    addLineOverlay(chart, bars, middle.map((v, i) => ranges[i] === null ? null : v - 2 * ranges[i]), "Keltner dolny", "#8ba7ed");
  }
  if (state.indicators?.panels?.custom && $("#custom-formula-placement")?.value === "overlay") {
    try {
      const vals = runCustomIndicatorScript(bars, state.customFormula);
      addLineOverlay(chart, bars, vals, $("#custom-formula-name")?.value?.trim() || "Wlasny skrypt", "#facc15", 2);
    } catch {}
  }
  if (hasOhlc && overlays.vwap) {
    addLineOverlay(chart, bars, anchoredVwap(bars, overlays.vwapAnchor ?? "week"), "VWAP EOD", "#ffa726", 2);
  }
  if (hasOhlc && overlays.fibonacci && state.rawBars.length) {
    const swing = state.rawBars.slice(-120);
    const pivots = findPivots(swing, { k: 3 });
    const latestHigh = pivots.highs.at(-1);
    const latestLow = pivots.lows.at(-1);
    const lastUpSwing = latestHigh && latestLow && latestHigh.index > latestLow.index;
    const anchor = lastUpSwing
      ? [...pivots.lows].reverse().find((point) => point.index < latestHigh.index)
      : [...pivots.highs].reverse().find((point) => latestLow && point.index < latestLow.index);
    const endpoint = lastUpSwing ? latestHigh : latestLow;
    if (anchor && endpoint) {
      const range = Math.abs(endpoint.price - anchor.price);
      [0.236, 0.382, 0.5, 0.618, 0.786].forEach((ratio) => {
        const price = lastUpSwing
          ? endpoint.price - range * ratio
          : endpoint.price + range * ratio;
        priceLine(series, price, `Fib ${(ratio * 100).toFixed(1)}%`, "#38bdf8", 2);
      });
    }
  }

  if (hasOhlc && overlays.sr && state.rawBars.length) {
    const zones = findSupportResistance(state.rawBars, { lookback: 180 });
    zones.supports.forEach((zone, index) => priceLine(series, zone.mid, `Wsparcie ${index + 1}`, "#089981", 2));
    zones.resistances.forEach((zone, index) => priceLine(series, zone.mid, `Opór ${index + 1}`, "#f23645", 2));
  }

  if (overlays.fv && state.selected.kind === "stocks") {
    priceLine(series, state.selected.fv_pro_12m, "FV Pro", "#ff9800", 2);
    priceLine(series, state.selected.mos_low, "MoS dolna", "#089981", 3);
    priceLine(series, state.selected.mos_high, "MoS górna", "#089981", 3);
  }
}

function benchmarkBarsForIndicators() {
  const benchmark = state.indices.find((item) => item.ticker === "WIG20")?.benchmark;
  if (!benchmark) return [];
  const rows = benchmark.dates.map((date, index) => ({ trade_date: date, close: benchmark.closes[index] }));
  return aggregateBars(normalizeBars(rows, { closeOnly: true }), state.interval);
}

function barsForIndicators() {
  return state.selected?.kind === "indices"
    ? state.displayBars.map((bar) => ({ ...bar, open: null, high: null, low: null, volume: null }))
    : state.displayBars;
}

function calculateActiveIndicators() {
  const benchmarkBars = benchmarkBarsForIndicators();
  const bars = barsForIndicators();
  state.computedIndicators = state.catalogIndicators.filter((item) => item.visible).map((item) => {
    try {
      const result = item.formula
        ? { placement: "panel", lines: [{ name: item.title, values: runCustomIndicatorScript(bars, item.formula) }] }
        : calculateIndicator(item.id, bars, item.parameters, { benchmarkBars });
      return { item, result };
    } catch (error) {
      showStatus(`${item.title}: ${errorText(error)}`, true);
      return { item, result: { placement: "panel", lines: [], reason: errorText(error) } };
    }
  });
}

function addCatalogOverlays(chart, series) {
  const markers = [];
  state.computedIndicators.forEach(({ item, result }, itemIndex) => {
    if (result.placement !== "overlay") return;
    (result.lines || []).forEach((line, index) => {
      if (line.values.some(isFiniteNumber)) addLineOverlay(chart, state.displayBars, line.values, `${item.title} · ${line.name}`, COLORS[(itemIndex + index) % COLORS.length]);
    });
    if (item.id !== "volume-profile") (result.levels || []).forEach((level) => priceLine(series, level.value, level.name, COLORS[itemIndex % COLORS.length]));
    (result.segments || []).forEach((segment, index) => {
      const start = state.displayBars[segment.start.index], end = state.displayBars[segment.end.index];
      if (!start || !end || !isFiniteNumber(segment.start.price) || !isFiniteNumber(segment.end.price)) return;
      const line = chart.addSeries(window.LightweightCharts.LineSeries, {
        color: COLORS[(itemIndex + index) % COLORS.length], lineWidth: 2, lineStyle: 2,
        title: segment.name, lastValueVisible: false, priceLineVisible: false,
      });
      line.setData([{ time: start.time, value: segment.start.price }, { time: end.time, value: segment.end.price }]);
    });
    (result.markers || []).forEach((marker) => {
      const bar = state.displayBars[marker.index];
      if (!bar) return;
      markers.push({
        time: bar.time, position: marker.direction === "down" ? "aboveBar" : "belowBar",
        color: marker.direction === "down" ? "#f23645" : "#38bdf8", shape: "circle", text: marker.text,
      });
    });
  });
  return markers;
}

function renderActiveIndicators() {
  const target = $("#active-indicators");
  target.innerHTML = state.catalogIndicators.map((item) => `<div class="chart-active-indicator ${item.visible ? "" : "is-muted"}">
    <span>${escapeHtml(item.title)}</span>
    <button type="button" data-indicator-toggle="${escapeHtml(item.uid)}" aria-label="${item.visible ? "Ukryj" : "Pokaż"} ${escapeHtml(item.title)}" title="${item.visible ? "Ukryj" : "Pokaż"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${item.visible ? "" : '<path d="M4 4l16 16"/>'}</svg></button>
    <button type="button" data-indicator-settings="${escapeHtml(item.uid)}" aria-label="Ustawienia ${escapeHtml(item.title)}" title="Ustawienia"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/></svg></button>
    <button type="button" data-indicator-remove="${escapeHtml(item.uid)}" aria-label="Usuń ${escapeHtml(item.title)}" title="Usuń">×</button>
  </div>`).join("");
  const enabled = (id) => state.catalogIndicators.some((item) => item.id === id && item.visible);
  $("#toggle-structure").setAttribute("aria-pressed", String(["swings", "bos-choch", "strong-high-low", "fvg"].every(enabled)));
  $("#refresh-patterns").setAttribute("aria-pressed", String(["candles-reversal", "candles-continuation", "triangles-channels"].every(enabled)));
  $("#pattern-summary").hidden = !state.indicators.overlays.patterns && !enabled("triangles-channels");
}

function drawingStore() {
  const raw = localStorage.getItem(DRAWINGS_STORAGE_KEY);
  if (!raw) return {};
  const value = JSON.parse(raw);
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("Nieprawidłowy format zapisanych rysunków.");
  return value;
}

function drawingKey() {
  return `${state.selected.kind}:${state.selected.ticker}`;
}

function loadDrawings() {
  try {
    const stored = drawingStore()[drawingKey()] || [];
    if (!Array.isArray(stored) || stored.some((item) => !item || !["trend", "horizontal", "fibonacci", "measure"].includes(item.type)
      || !Array.isArray(item.points) || item.points.some((point) => typeof point.time !== "string" || !isFiniteNumber(point.price)))) {
      throw new Error("Nieprawidłowe punkty rysunków.");
    }
    state.drawings = stored;
  } catch (error) {
    state.drawings = [];
    showStatus(`Nie można odczytać rysunków: ${errorText(error)}`, true);
  }
}

function saveDrawings(drawings) {
  const store = drawingStore();
  store[drawingKey()] = drawings;
  localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(store));
  state.drawings = drawings;
}

function setDrawMode(mode) {
  state.drawMode = mode || "cursor";
  state.drawingStart = null;
  state.drawingHover = null;
  document.querySelectorAll("[data-draw-mode]").forEach((button) => button.addEventListener("click", () => {
  const mode = button.dataset.drawMode;
  if (mode === "fibonacci") {
    state.autoFibo = !state.autoFibo ? "auto" : state.autoFibo === "auto" ? "flipped" : null;
    setDrawMode("cursor");
    button.classList.toggle("is-active", Boolean(state.autoFibo));
    button.setAttribute("aria-pressed", String(Boolean(state.autoFibo)));
    drawChartAnnotations();
    showStatus(
      state.autoFibo === "auto"
        ? "Wlaczono Auto-Fibonacci dla widocznego zakresu (kliknij ponownie, aby odwrocic)."
        : state.autoFibo === "flipped"
          ? "Odwrocono kierunek Auto-Fibonacci (kliknij ponownie, aby wylaczyc)."
          : "Wylaczono Auto-Fibonacci.",
      false,
      true
    );
    return;
  }
  setDrawMode(mode);
  if (state.autoFibo) {
    document.querySelector('[data-draw-mode="fibonacci"]')?.classList.add("is-active");
    document.querySelector('[data-draw-mode="fibonacci"]')?.setAttribute("aria-pressed", "true");
  }
  if (state.drawMode !== "cursor") {
    showStatus(state.drawMode === "horizontal" ? "Kliknij na wykresie, aby postawic poziom S/R." : "Kliknij dwa punkty lub przeciagnij na wykresie (Esc anuluje).", false, true);
  }
}));
$("#clear-drawings")?.addEventListener("click", () => {
  if (!state.selected) return;
  try {
    const manualCount = state.drawings.length;
    const hadAutoFibo = Boolean(state.indicators?.overlays?.fibonacci || state.autoFibo);
    state.autoFibo = null;
    saveDrawings([]);
    state.drawingStart = null;
    state.drawingHover = null;
    if (hadAutoFibo) {
      state.indicators.overlays.fibonacci = false;
      updateIndicatorControls();
      refreshMainChart();
    }
    setDrawMode("cursor");
    showStatus(manualCount || hadAutoFibo ? "Wyczyszczono wszystkie rysunki i zniesienia Fibonacciego." : "Brak rysunk?w do usuni?cia.", false, true);
  } catch (error) {
    showStatus(`Nie mo?na usun?? rysunk?w: ${errorText(error)}`, true);
  }
});
$("#toggle-chart-events")?.addEventListener("click", () => {
  state.showEvents = !state.showEvents;
  $("#toggle-chart-events").setAttribute("aria-pressed", String(state.showEvents));
  $("#chart-events").hidden = !state.showEvents;
  if (state.selected) refreshMainChart();
});
$("#chart-fullscreen")?.addEventListener("click", async () => {
  const open = !document.body.classList.contains("chart-is-fullscreen");
  document.body.classList.toggle("chart-is-fullscreen", open);
  $("#chart-fullscreen").setAttribute("aria-pressed", String(open));
  try {
    if (open && document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen();
    else if (!open && document.fullscreenElement) await document.exitFullscreen();
  } catch (error) {
    showStatus(`Nie można przełączyć pełnego ekranu przeglądarki: ${errorText(error)}`, true);
  }
  window.dispatchEvent(new Event("resize"));
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && document.body.classList.contains("chart-is-fullscreen")) {
    document.body.classList.remove("chart-is-fullscreen");
    $("#chart-fullscreen").setAttribute("aria-pressed", "false");
  }
});
$("#close-analytics")?.addEventListener("click", () => setAnalysisView("main"));
["churn-skip-gaps", "churn-skip-expiry"].forEach((id) => $(`#${id}`).addEventListener("change", () => {
  if (state.indicators.overlays.quantChurn) renderEngine();
  else renderQuantEvents();
  $("#quant-answer").textContent = quantResponse("churn");
}));
document.querySelectorAll("[data-quant-question]").forEach((button) => button.addEventListener("click", () => {
  $("#quant-answer").textContent = quantResponse(button.dataset.quantQuestion);
}));
$("#quant-question-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const rawQuery = $("#quant-question").value.trim();
  const query = rawQuery.toLocaleLowerCase("pl-PL");
  const kind = /arima|theil|prognoz/.test(query) ? "arima"
    : /churn|momentum|thrust/.test(query) ? "churn"
      : /reclaim|breakdown|retest/.test(query) ? "replay"
        : /dopasow|analog|swiec|pattern/.test(query) ? "pattern"
          : /trend|struktur|smc|rsi|atr|poc|vah|val/.test(query) ? "trend" : "";
  const deterministic = quantResponse(kind);
  const useOllama = $("#quant-use-ollama")?.checked;
  if (!useOllama || !rawQuery) {
    $("#quant-answer").textContent = deterministic;
    return;
  }
  const model = ($("#quant-ollama-model")?.value || "qwen3:8b").trim();
  const lastBar = state.displayBars.at(-1);
  const activeSummary = state.computedIndicators.map(({ item, result }) => {
    const vals = (result.lines || []).map((l) => {
      const lv = [...(l.values || [])].reverse().find(isFiniteNumber);
      return isFiniteNumber(lv) ? `${l.name || item.title}=${lv.toFixed(2)}` : null;
    }).filter(Boolean).join(", ");
    return `${item.title}: ${vals || "aktywny"}`;
  }).join("; ");
  const ctx = `Instrument: ${state.selected?.ticker || "?"} (${state.interval}), ostatnia cena: ${lastBar?.close ?? "?"}, data: ${lastBar?.time ?? "?"}.\nSilnik Hetman: ${deterministic}\nAktywne wskazniki: ${activeSummary || "brak"}.`;
  $("#quant-answer").textContent = `Lokalny LLM (${model}) analizuje liczby z Hetmana...`;
  try {
    const resp = await fetch("http://localhost:11434/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: "system", content: "Jestes asystentem ilosciowym terminala HETMAN (GPW). Odpowiadaj krotko po polsku wylacznie na bazie podanych liczb. Nie wymyslaj wartosci i nie dawaj rekomendacji kupna/sprzedazy." },
          { role: "user", content: `${ctx}\n\nPytanie uzytkownika: ${rawQuery}` }
        ]
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const reply = data?.message?.content?.trim();
    $("#quant-answer").textContent = reply || deterministic;
  } catch (err) {
    $("#quant-answer").textContent = `${deterministic}\n\n[Lokalny LLM Ollama niedostepny: ${errorText(err)}. Uruchom: OLLAMA_ORIGINS=* ollama serve]`;
  }
});
["sensitivity-mode", "sensitivity-window"].forEach((id) => $(`#${id}`).addEventListener("change", () => {
  renderSensitivity().catch((error) => showStatus(`Nie można obliczyć siatki: ${errorText(error)}`, true));
}));
$("#sensitivity-surface-button")?.addEventListener("click", () => {
  state.sensitivityTable = false;
  renderSensitivity().catch((error) => showStatus(`Nie można narysować siatki: ${errorText(error)}`, true));
});
$("#sensitivity-table-button")?.addEventListener("click", () => {
  state.sensitivityTable = true;
  renderSensitivity().catch((error) => showStatus(`Nie można narysować siatki: ${errorText(error)}`, true));
});
$("#open-indicators")?.addEventListener("click", () => toggleIndicatorModal(true));
$("#close-indicators")?.addEventListener("click", () => toggleIndicatorModal(false));
$("#indicator-backdrop")?.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) toggleIndicatorModal(false);
});
$("#active-indicators")?.addEventListener("click", (event) => {
  const toggle = event.target.closest("[data-indicator-toggle]");
  const settings = event.target.closest("[data-indicator-settings]");
  const remove = event.target.closest("[data-indicator-remove]");
  const uid = toggle?.dataset.indicatorToggle || settings?.dataset.indicatorSettings || remove?.dataset.indicatorRemove;
  const item = state.catalogIndicators.find((entry) => entry.uid === uid);
  if (!item) return;
  if (toggle) item.visible = !item.visible;
  if (remove) state.catalogIndicators = state.catalogIndicators.filter((entry) => entry.uid !== uid);
  if (settings) {
    const definition = CHART_CATALOG_ITEMS.find((entry) => entry.id === item.id);
    if (!definition) { showStatus("Nie znaleziono definicji zapisanej formuły.", true); return; }
    state.editingIndicator = uid;
    chartLibrary.select(item.id);
    if (item.formula) $("#custom-formula").value = item.formula;
    $("#chart-analysis-library").querySelectorAll("[data-library-param]").forEach((input) => {
      if (item.parameters[input.dataset.libraryParam] !== undefined) input.value = item.parameters[input.dataset.libraryParam];
    });
    toggleIndicatorModal(true);
    return;
  }
  renderActiveIndicators();
  if (state.selected) refreshMainChart();
});
$("#apply-indicators")?.addEventListener("click", () => {
  state.indicators = readIndicatorControls();
  updateIndicatorControls();
  toggleIndicatorModal(false);
  refreshMainChart();
});
document.querySelectorAll("[data-formula-preset]").forEach((btn) => btn.addEventListener("click", () => {
  const f = btn.dataset.formulaPreset;
  const n = btn.dataset.formulaName || "W?asny skrypt";
  $("#custom-formula").value = f;
  if (!$("#custom-formula-name").value.trim()) $("#custom-formula-name").value = n;
  $("#custom-formula").dispatchEvent(new Event("input"));
}));
$("#custom-formula")?.addEventListener("input", () => {
  const formula = $("#custom-formula").value.trim();
  const msg = $("#formula-message");
  if (!msg) return;
  if (!formula) { msg.textContent = "Wpisz wz?r, np. EMA(20) - EMA(50)."; msg.className = "formula-msg"; return; }
  try {
    if (state.displayBars.length) runCustomIndicatorScript(state.displayBars, formula);
    msg.textContent = "? Sk?adnia poprawna ? gotowe do zapisu i dodania na wykres.";
    msg.className = "formula-msg is-ok";
  } catch (error) {
    msg.textContent = `B??d sk?adni: ${errorText(error)}`;
    msg.className = "formula-msg is-err";
  }
});
$("#save-formula")?.addEventListener("click", () => {
  const name = $("#custom-formula-name").value.trim() || "W?asny oscylator";
  const formula = $("#custom-formula").value.trim();
  try {
    if (!formula) throw new Error("Wpisz wz?r wska?nika.");
    runCustomIndicatorScript(state.displayBars, formula);
    const existing = state.customFormulas.find((item) => item.name === name);
    const saved = { id: existing?.id || `formula-${indicatorUid()}`, name, formula };
    const next = [...state.customFormulas.filter((item) => item.id !== saved.id), saved];
    localStorage.setItem(FORMULAS_STORAGE_KEY, JSON.stringify(next));
    state.customFormulas = next;
    state.customFormula = formula;
    state.indicators.panels.custom = true;
    updateIndicatorControls();
    updateFormulaCatalog();
    chartLibrary.select(saved.id);
    if (state.selected) refreshMainChart();
    const msg = $("#formula-message");
    if (msg) { msg.textContent = `? Zapisano ?${name}? i dodano panel pod wykresem.`; msg.className = "formula-msg is-ok"; }
  } catch (error) {
    const msg = $("#formula-message");
    if (msg) { msg.textContent = `Nie mo?na zapisa? wzoru: ${errorText(error)}`; msg.className = "formula-msg is-err"; }
  }
});
$("#delete-formula")?.addEventListener("click", () => {
  const selected = chartLibrary.getSelected();
  if (!selected?.isSavedFormula) return;
  try {
    const next = state.customFormulas.filter((item) => item.id !== selected.id);
    localStorage.setItem(FORMULAS_STORAGE_KEY, JSON.stringify(next));
    state.customFormulas = next;
    updateFormulaCatalog();
    chartLibrary.select("custom-formula");
    $("#formula-message").textContent = "Usuni?to zapisany wz?r.";
  } catch (error) {
    $("#formula-message").textContent = `Nie mo?na usun?? wzoru: ${errorText(error)}`;
  }
});
function toggleCatalogGroup(ids) {
  const enabled = ids.every((id) => state.catalogIndicators.some((item) => item.id === id && item.visible));
  if (enabled) state.catalogIndicators = state.catalogIndicators.filter((item) => !ids.includes(item.id));
  else ids.forEach((id) => {
    const existing = state.catalogIndicators.find((item) => item.id === id);
    if (existing) existing.visible = true;
    else state.catalogIndicators.push(makeCatalogIndicator(id));
  });
  renderActiveIndicators();
  if (state.selected) refreshMainChart();
  return !enabled;
}

$("#toggle-structure")?.addEventListener("click", () => {
  const enabled = toggleCatalogGroup(["swings", "bos-choch", "strong-high-low", "fvg"]);
  $("#toggle-structure").setAttribute("aria-pressed", String(enabled));
});
function zoomChart(factor) {
  const scale = state.mainChart?.timeScale();
  const range = scale?.getVisibleLogicalRange();
  if (!range) return;
  const center = (range.from + range.to) / 2;
  const half = (range.to - range.from) * factor / 2;
  scale.setVisibleLogicalRange({ from: center - half, to: center + half });
}
$("#chart-zoom-in")?.addEventListener("click", () => zoomChart(0.8));
$("#chart-zoom-out")?.addEventListener("click", () => zoomChart(1.25));
$("#chart-fit")?.addEventListener("click", () => state.mainChart?.timeScale().fitContent());
$("#refresh-patterns")?.addEventListener("click", () => {
  const enabled = toggleCatalogGroup(["candles-reversal", "candles-continuation", "triangles-channels"]);
  $("#refresh-patterns").setAttribute("aria-pressed", String(enabled));
  $("#pattern-summary").hidden = !enabled;
});
$("#chart-preset")?.addEventListener("change", (event) => selectPreset(event.target.value));
$("#save-chart-preset")?.addEventListener("click", saveCustomPreset);
$("#delete-chart-preset")?.addEventListener("click", deleteCustomPreset);
window.addEventListener("resize", () => { drawVolumeProfile(); drawChartAnnotations(); });
["wheel", "dblclick", "pointermove"].forEach((type) => $("#price-chart")?.addEventListener(type, (event) => {
  if (type !== "pointermove" || event.buttons) requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
}));

initialize();
