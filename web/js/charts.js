import { portfolioStore } from "./portfolio_store.js";
import { mountUltraChartStudio } from "./chart_strategy_replay.js";
import { mountUltraMultiChartStudio } from "./chart_multichart_relative.js";
import { mountAnalysisLibrary } from "./analysis_library.js?v=9";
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
  showEvents: true,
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

// ============================================================
// ODBUDOWANA WARSTWA SILNIKA WYKRESOW, RYSUNKOW I INICJALIZACJI
// ============================================================

const FAVORITES_KEY = "hetman.charts.favorites.v1";
const BUILTIN_PRESETS = {
  clean: { label: "Czysty wykres", autoFibo: null, indicators: structuredClone(DEFAULT_INDICATORS), catalog: [] },
  trend: {
    label: "Trend (EMA 20/50/200 + BB)",
    autoFibo: null,
    indicators: {
      overlays: { ...structuredClone(DEFAULT_INDICATORS.overlays), ema: [20, 50, 200], bb: true },
      panels: { ...structuredClone(DEFAULT_INDICATORS.panels), volume: true, rsi: true },
    },
    catalog: [],
  },
  momentum: {
    label: "Momentum (RSI + MACD + ATR)",
    autoFibo: null,
    indicators: {
      overlays: { ...structuredClone(DEFAULT_INDICATORS.overlays), ema: [20, 50] },
      panels: { ...structuredClone(DEFAULT_INDICATORS.panels), volume: true, rsi: true, macd: true, atr: true },
    },
    catalog: [],
  },
  smc: {
    label: "Struktura & SMC + Wolumen",
    autoFibo: "auto",
    indicators: {
      overlays: { ...structuredClone(DEFAULT_INDICATORS.overlays), volumeProfile: true, sr: true },
      panels: { ...structuredClone(DEFAULT_INDICATORS.panels), volume: true, delta: true },
    },
    catalog: ["swings", "bos-choch", "fvg"],
  },
};

let CHART_CATALOG_ITEMS = [];
let chartLibrary = null;
let drawResizeObserver = null;

function setLoading(visible, message = "Wczytywanie danych…") {
  const el = $("#chart-loading");
  if (!el) return;
  el.textContent = message;
  el.hidden = !visible;
  el.style.display = visible ? "" : "none";
}

function recordKey(record) {
  return record ? `${record.kind}:${record.ticker}` : "";
}

function loadLocalFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveLocalFavorites(set) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...set]));
  } catch {
    // ignore storage errors
  }
}

function isFavorite(record) {
  if (!record) return false;
  try {
    if (typeof portfolioStore?.isFavorite === "function") return Boolean(portfolioStore.isFavorite(record.ticker));
    if (typeof portfolioStore?.hasFavorite === "function") return Boolean(portfolioStore.hasFavorite(record.ticker));
    if (Array.isArray(portfolioStore?.favorites)) return portfolioStore.favorites.includes(record.ticker);
    if (portfolioStore?.favorites instanceof Set) return portfolioStore.favorites.has(record.ticker);
  } catch {
    // fallback below
  }
  return loadLocalFavorites().has(record.ticker);
}

function toggleFavorite(record) {
  if (!record) return false;
  try {
    if (typeof portfolioStore?.toggleFavorite === "function") {
      const res = portfolioStore.toggleFavorite(record.ticker);
      return typeof res === "boolean" ? res : isFavorite(record);
    }
  } catch {
    // fallback below
  }
  const favs = loadLocalFavorites();
  if (favs.has(record.ticker)) favs.delete(record.ticker);
  else favs.add(record.ticker);
  saveLocalFavorites(favs);
  return favs.has(record.ticker);
}

function indicatorUid(id) {
  return `${id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function defaultParamsFromDef(def) {
  const out = {};
  const list = Array.isArray(def?.parameters) ? def.parameters : Array.isArray(def?.params) ? def.params : [];
  list.forEach((p) => {
    const key = p.key || p.id || p.name;
    if (key) out[key] = p.default ?? p.value ?? "";
  });
  return out;
}

function makeCatalogIndicator(id, overrideParams = {}) {
  const def = CHART_CATALOG_ITEMS.find((entry) => entry.id === id);
  const parameters = { ...defaultParamsFromDef(def), ...(overrideParams || {}) };
  return {
    uid: indicatorUid(id),
    id,
    title: def?.title || def?.name || id,
    parameters,
    visible: true,
    formula: def?.formula || null,
    placement: def?.placement || null,
  };
}

function loadCustomFormulas() {
  try {
    const raw = JSON.parse(localStorage.getItem(FORMULAS_STORAGE_KEY) || "[]");
    if (Array.isArray(raw)) return raw.filter((item) => item && item.id && item.formula);
  } catch {
    // ignore
  }
  try {
    const legacy = localStorage.getItem(FORMULA_STORAGE_KEY);
    if (legacy && legacy.trim()) return [{ id: "legacy-formula", name: "Własny wzór", formula: legacy.trim(), placement: "panel" }];
  } catch {
    // ignore
  }
  return [];
}

const DEFAULT_CUSTOM_CODE = `// Przykładowy własny wskaźnik (kod JS)
const fast = EMA(12);
const slow = EMA(26);
return Close.map((_, i) => (fast[i] != null && slow[i] != null) ? (fast[i] - slow[i]) : null);`;

function buildBaseCatalogItems() {
  const catItems = (Array.isArray(INDICATOR_CATALOG) ? INDICATOR_CATALOG : []).map((entry) => ({
    ...entry,
    id: entry.id,
    title: entry.title || entry.name || entry.id,
    category: entry.category || entry.family || "Wskaźniki",
    description: entry.description || "",
    parameters: Array.isArray(entry.parameters) ? entry.parameters : Array.isArray(entry.params) ? entry.params : [],
    aliases: Array.isArray(entry.aliases) ? entry.aliases : [],
    kind: entry.kind || "indicator",
  }));
  const formulaEditor = {
    id: "custom-formula",
    title: "Nowy skrypt wskaźnika (JS)",
    category: "Moje formuły",
    kind: "formula",
    preview: "code",
    description: "Napisz własny wskaźnik w JavaScript i zapisz go w bibliotece „Moje formuły”.",
    parameters: [],
    aliases: ["skrypt", "formula", "kod", "js"],
  };
  return [...catItems, formulaEditor];
}

function updateFormulaCatalog() {
  const base = buildBaseCatalogItems();
  const savedItems = (state.customFormulas || []).map((f) => ({
    id: f.id,
    title: f.name || f.id,
    category: "Moje formuły",
    kind: "formula",
    isSavedFormula: true,
    formula: f.formula,
    placement: f.placement || "panel",
    description: f.formula.slice(0, 140),
    parameters: [],
    aliases: ["własny", "skrypt", f.name || ""],
  }));
  CHART_CATALOG_ITEMS.length = 0;
  CHART_CATALOG_ITEMS.push(...base, ...savedItems);
  const countEl = $("#chart-catalog-count");
  if (countEl) countEl.textContent = String(CHART_CATALOG_ITEMS.length);
  chartLibrary?.refresh();
}

function syncCodeEditorVisibility(item) {
  const pane = $("#custom-code-editor-pane");
  const delBtn = $("#delete-formula");
  const isCode = Boolean(item && (item.id === "custom-formula" || item.kind === "formula"));
  if (pane) pane.hidden = !isCode;
  if (delBtn) delBtn.hidden = !Boolean(item?.isSavedFormula);
}

function mountChartLibrary() {
  const root = $("#chart-analysis-library");
  if (!root || typeof mountAnalysisLibrary !== "function") return;
  updateFormulaCatalog();
  chartLibrary = mountAnalysisLibrary(root, {
    items: CHART_CATALOG_ITEMS,
    favoriteStorageKey: "hetman.charts.library.favorites.v1",
    defaultCategory: INDICATOR_FAMILIES?.[0]?.label || CHART_CATALOG_ITEMS[0]?.category || "",
    formulaLabel: "Moje formuły",
    hiddenSpecial: ["favorites", "discover", "presets"],
    showFavorites: false,
    footerAction: {
      label: "+ Nowy wskaźnik (kod JS)",
      onClick: () => {
        chartLibrary?.select("custom-formula");
        const nEl = $("#custom-formula-name");
        const fEl = $("#custom-formula");
        const pEl = $("#custom-formula-placement");
        const msg = $("#formula-message");
        if (nEl) { nEl.value = ""; nEl.focus(); }
        if (fEl) fEl.value = DEFAULT_CUSTOM_CODE;
        if (pEl) pEl.value = "panel";
        if (msg) msg.textContent = "";
        syncCodeEditorVisibility({ id: "custom-formula", kind: "formula", isSavedFormula: false });
      },
    },
    onSelect: (item) => {
      syncCodeEditorVisibility(item);
      if (!item) return;
      if (item.formula || item.id === "custom-formula") {
        const fEl = $("#custom-formula");
        const nEl = $("#custom-formula-name");
        const pEl = $("#custom-formula-placement");
        if (fEl) fEl.value = item.formula || DEFAULT_CUSTOM_CODE;
        if (nEl) nEl.value = item.isSavedFormula ? item.title : "";
        if (pEl) pEl.value = item.placement || "panel";
      }
    },
    onAdd: (item, values) => {
      if (!item) return;
      if (replayLibraryCallback) {
        if (ANALYTICS_VIEW_MAP[item.id]) {
          showStatus("Moduły 3D/Quant wymagają pełnej historii — uruchom je na głównym wykresie.", true);
          return;
        }
        let replayEntry = null;
        if (item.id === "custom-formula") {
          const formula = $("#custom-formula")?.value?.trim();
          const name = $("#custom-formula-name")?.value?.trim() || "Własny skrypt";
          const placement = $("#custom-formula-placement")?.value || "panel";
          if (!formula) {
            showStatus("Wpisz wzór lub skrypt przed dodaniem.", true);
            return;
          }
          replayEntry = {
            uid: indicatorUid("replay-formula"),
            id: "custom-formula",
            title: name,
            parameters: {},
            visible: true,
            formula,
            placement,
          };
        } else {
          replayEntry = makeCatalogIndicator(item.id, values);
          if (item.formula) {
            replayEntry.formula = item.formula;
            replayEntry.placement = item.placement || "panel";
          }
        }
        const cb = replayLibraryCallback;
        replayLibraryCallback = null;
        toggleIndicatorModal(false);
        cb(replayEntry);
        return;
      }
      if (ANALYTICS_VIEW_MAP[item.id]) {
        toggleIndicatorModal(false);
        setAnalysisView(ANALYTICS_VIEW_MAP[item.id], item.id);
        return;
      }
      if (item.id === "custom-formula") {
        const formula = $("#custom-formula")?.value?.trim();
        const name = $("#custom-formula-name")?.value?.trim() || "Własny skrypt";
        const placement = $("#custom-formula-placement")?.value || "panel";
        if (!formula) {
          showStatus("Wpisz wzór lub skrypt przed dodaniem.", true);
          return;
        }
        state.catalogIndicators.push({
          uid: indicatorUid("custom-formula"),
          id: "custom-formula",
          title: name,
          parameters: {},
          visible: true,
          formula,
          placement,
        });
      } else if (state.editingIndicator) {
        const target = state.catalogIndicators.find((entry) => entry.uid === state.editingIndicator);
        if (target) {
          target.parameters = { ...target.parameters, ...(values || {}) };
          if (item.formula) target.formula = $("#custom-formula")?.value?.trim() || item.formula;
          target.visible = true;
        }
        state.editingIndicator = null;
      } else {
        const entry = makeCatalogIndicator(item.id, values);
        if (item.formula) {
          entry.formula = item.formula;
          entry.placement = item.placement || "panel";
        }
        state.catalogIndicators.push(entry);
      }
      renderActiveIndicators();
      toggleIndicatorModal(false);
      if (state.selected) refreshMainChart();
    },
    onAsk: (item) => {
      if (!item) return;
      const input = $("#quant-question");
      const panel = $("#quant-assistant"); if (!panel) return;
      if (panel) panel.hidden = false;
      if (input) input.value = `Wyjaśnij jak interpretować ${item.title} na wykresie ${state.selected?.ticker || ""}`;
      $("#quant-question-form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    },
  });
}

function toggleIndicatorModal(open) {
  if (!arguments[0]) replayLibraryCallback = null;
  const backdrop = $("#indicator-backdrop");
  if (!backdrop) return;
  const shouldOpen = Boolean(open);
  backdrop.hidden = !shouldOpen;
  backdrop.classList.toggle("is-open", shouldOpen);
  if (!shouldOpen) state.editingIndicator = null;
  else updateIndicatorControls();
}


// === HETMAN REPLAY & 3D ANALYTICS BRIDGE ===
const ANALYTICS_VIEW_MAP = {
  "sensitivity-3d": "sensitivity",
  "volume-surface-3d": "profile-3d",
  "momentum-terrain-3d": "profile-3d",
  "market-cloud-3d": "profile-3d",
  "arima-fan": "heatmap",
  "monthly-heatmap": "heatmap",
  "correlation-heatmap": "heatmap",
};

let replayLibraryCallback = null;

function computeMomentumThrustSeries(bars, period = 10) {
  if (!Array.isArray(bars) || bars.length < period + 2) return { values: [], markers: [] };
  const atrVals = [];
  let a = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const pc = i > 0 ? bars[i - 1].close : bars[i].close;
    const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc));
    a = i < 14 ? (a * i + tr) / (i + 1) : (a * 13 + tr) / 14;
    atrVals.push(a);
  }
  const denomScale = Math.sqrt(Math.max(1, period));
  const values = bars.map((b, i) => {
    if (i < period || !atrVals[i]) return null;
    return (b.close - bars[i - period].close) / (atrVals[i] * denomScale);
  });
  const markers = [];
  for (let i = period + 1; i < bars.length; i += 1) {
    const v = values[i];
    const pv = values[i - 1];
    if (!Number.isFinite(v) || !Number.isFinite(pv)) continue;
    if (v >= 1.5 && pv < 1.5) {
      markers.push({ time: bars[i].time, position: "belowBar", shape: "arrowUp", color: "#14b89a", text: "THRUST ↑" });
    } else if (v <= -1.5 && pv > -1.5) {
      markers.push({ time: bars[i].time, position: "aboveBar", shape: "arrowDown", color: "#f4506a", text: "THRUST ↓" });
    }
  }
  return { values, markers };
}

function ensureMomentumThrustRendered(bars, markersOut) {
  const mtItem = (state.catalogIndicators || []).find((x) => x.id === "momentum-thrust" && x.visible !== false);
  if (!mtItem) return;
  const alreadyHasPanel = (state.computedIndicators || []).some(
    ({ item, result }) =>
      item?.uid === mtItem.uid &&
      result?.placement !== "overlay" &&
      Array.isArray(result?.lines) &&
      result.lines.some((l) => Array.isArray(l.values) && l.values.some(isFiniteNumber)),
  );
  if (alreadyHasPanel) return;
  const period = Math.max(3, Math.min(60, Number(mtItem.parameters?.period) || 10));
  const mt = computeMomentumThrustSeries(bars, period);
  if (!mt.values.some(isFiniteNumber)) return;
  if (Array.isArray(markersOut) && mt.markers.length) {
    markersOut.push(...mt.markers);
  }
  state.computedIndicators = state.computedIndicators || [];
  state.computedIndicators.push({
    item: { ...mtItem, title: mtItem.title || `Momentum Thrust (${period})`, placement: "panel" },
    result: {
      placement: "panel",
      lines: [
        { name: `Thrust (${period})`, values: mt.values },
        { name: "+1.5σ", values: bars.map(() => 1.5) },
        { name: "-1.5σ", values: bars.map(() => -1.5) },
      ],
    },
  });
}

function drawCustomVolumeProfile(canvas, series, bars) {
  if (!canvas || !series || !Array.isArray(bars) || bars.length < 5) return;
  const parent = canvas.parentElement;
  if (!parent) return;
  const w = Math.max(100, parent.clientWidth || 600);
  const h = Math.max(120, parent.clientHeight || 360);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  let lo = Infinity;
  let hi = -Infinity;
  for (const b of bars) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return;

  const bins = 28;
  const step = (hi - lo) / bins;
  const upVol = new Array(bins).fill(0);
  const dnVol = new Array(bins).fill(0);
  for (const b of bars) {
    const mid = (b.high + b.low + b.close) / 3;
    const idx = Math.max(0, Math.min(bins - 1, Math.floor((mid - lo) / step)));
    const vol = Math.max(1, Number(b.volume) || 1);
    if (b.close >= b.open) upVol[idx] += vol;
    else dnVol[idx] += vol;
  }
  const totals = upVol.map((v, i) => v + dnVol[i]);
  const maxV = Math.max(...totals, 1);
  const pocIdx = totals.indexOf(maxV);
  const maxBarW = Math.min(130, w * 0.22);

  for (let i = 0; i < bins; i += 1) {
    const pTop = lo + (i + 1) * step;
    const pBot = lo + i * step;
    const y1 = series.priceToCoordinate(pTop);
    const y2 = series.priceToCoordinate(pBot);
    if (y1 == null || y2 == null) continue;
    const topY = Math.min(y1, y2);
    const barH = Math.max(2, Math.abs(y2 - y1) - 1);
    const totalW = (totals[i] / maxV) * maxBarW;
    const upW = (upVol[i] / maxV) * maxBarW;
    const rightX = w - 68;
    ctx.fillStyle = i === pocIdx ? "rgba(214, 176, 106, 0.55)" : "rgba(20, 184, 154, 0.26)";
    ctx.fillRect(rightX - totalW, topY, upW, barH);
    ctx.fillStyle = i === pocIdx ? "rgba(214, 176, 106, 0.42)" : "rgba(244, 80, 106, 0.26)";
    ctx.fillRect(rightX - totalW + upW, topY, Math.max(0, totalW - upW), barH);
  }
}

function renderIndicatorsOnReplayChart({ chart, series, bars, panelHost, vpCanvas, indicators }) {
  const createdSubCharts = [];
  const indMarkers = [];
  if (panelHost) panelHost.innerHTML = "";
  if (vpCanvas) {
    const c2d = vpCanvas.getContext("2d");
    if (c2d) c2d.clearRect(0, 0, vpCanvas.width, vpCanvas.height);
  }
  if (!chart || !series || !Array.isArray(bars) || !bars.length || !Array.isArray(indicators) || !indicators.length) {
    return { markers: indMarkers, subCharts: createdSubCharts };
  }

  const savedDisplayBars = state.displayBars;
  const savedCatalog = state.catalogIndicators;
  const savedComputed = state.computedIndicators;
  const savedPanels = state.panelCharts;

  try {
    state.displayBars = bars;
    state.catalogIndicators = indicators.filter((x) => x && x.visible !== false && !ANALYTICS_VIEW_MAP[x.id]);
    state.computedIndicators = [];
    state.panelCharts = [];

    try {
      const m = addCatalogOverlays(chart, series) || [];
      if (Array.isArray(m)) indMarkers.push(...m);
    } catch (err) {
      console.warn("Replay addCatalogOverlays:", err);
    }

    ensureMomentumThrustRendered(bars, indMarkers);

    if (panelHost) {
      (state.computedIndicators || []).forEach(({ item, result }) => {
        if (result?.placement === "overlay" || item?.placement === "overlay") return;
        const lines = (result?.lines || []).filter((l) => Array.isArray(l.values) && l.values.some(isFiniteNumber));
        if (!lines.length) return;
        createSubPanel(
          panelHost,
          item.title || item.id,
          bars,
          lines.map((l, idx) => ({
            name: l.name,
            values: l.values,
            color: SUB_PANEL_COLORS[idx % SUB_PANEL_COLORS.length],
          })),
        );
      });
    }

    if (vpCanvas && state.catalogIndicators.some((x) => x.id === "volume-profile")) {
      requestAnimationFrame(() => drawCustomVolumeProfile(vpCanvas, series, bars));
    }

    createdSubCharts.push(...(state.panelCharts || []));
  } finally {
    state.displayBars = savedDisplayBars;
    state.catalogIndicators = savedCatalog;
    state.computedIndicators = savedComputed;
    state.panelCharts = savedPanels;
  }

  return { markers: indMarkers, subCharts: createdSubCharts };
}

window.HetmanChartBridge = {
  openLibraryForReplay(onPicked) {
    replayLibraryCallback = typeof onPicked === "function" ? onPicked : null;
    toggleIndicatorModal(true);
  },
  getMainIndicators() {
    return (state.catalogIndicators || [])
      .filter((x) => x && x.visible !== false && !ANALYTICS_VIEW_MAP[x.id])
      .map((x) => ({
        ...x,
        uid: `replay_${x.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        parameters: { ...(x.parameters || {}) },
      }));
  },
  makeIndicator(id, params) {
    try {
      const entry = makeCatalogIndicator(id, params);
      if (entry) entry.uid = `replay_${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      return entry;
    } catch (_err) {
      return null;
    }
  },
  renderIndicatorsOnReplayChart,
  drawCustomVolumeProfile,
};

function ensureAnalyticsHeaderAndTabs(view, focusId) {
  const analytics = $("#chart-analytics");
  if (!analytics) return null;

  let ctxBar = $("#analytics-context-bar");
  if (!ctxBar) {
    ctxBar = document.createElement("div");
    ctxBar.id = "analytics-context-bar";
    ctxBar.className = "analytics-context-bar";
    analytics.insertBefore(ctxBar, analytics.firstChild);
  }

  const ticker = state.selected?.ticker || "GPW";
  const name = state.selected?.name || ticker;
  const bars = state.rawBars?.length ? state.rawBars : (state.displayBars || []);
  const lastDate = bars.at(-1)?.time || "—";

  const tabSets = {
    "profile-3d": [
      { id: "volume-surface-3d", label: "Profil wolumenu 3D" },
      { id: "momentum-terrain-3d", label: "Momentum Terrain 3D" },
      { id: "market-cloud-3d", label: "Chmura GPW 3D (139 spółek)" },
    ],
    heatmap: [
      { id: "monthly-heatmap", label: "Heatmapa miesięczna & sezonowość" },
      { id: "arima-fan", label: "ARIMA Forecast Fan" },
      { id: "correlation-heatmap", label: "Korelacje GPW" },
      { id: "pattern-match", label: "Podobne wzorce cenowe" },
    ],
    sensitivity: [
      { id: "sensitivity-3d", label: "3D Parameter Sensitivity" },
    ],
  };

  const tabs = tabSets[view] || [];
  const activeTab = (focusId && tabs.some((t) => t.id === focusId)) ? focusId : (tabs[0]?.id || null);

  ctxBar.innerHTML =
    `<div class="analytics-ctx-left">`
    + `<span class="analytics-ctx-badge">${name} (${ticker})</span>`
    + `<span class="analytics-ctx-meta">${state.interval || "1D"} · ${bars.length} sesji · EOD ${lastDate}</span>`
    + `</div>`
    + `<div class="analytics-ctx-tabs">`
    + tabs.map((t) =>
        `<button type="button" class="analytics-tab-btn ${t.id === activeTab ? "is-active" : ""}" data-analytics-focus="${t.id}">${t.label}</button>`
      ).join("")
    + `</div>`;

  ctxBar.querySelectorAll("[data-analytics-focus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setAnalysisView(view, btn.dataset.analyticsFocus);
    });
  });

  return activeTab;
}

function setAnalysisView(view, focusId = null) {
  state.analysisView = view || "main";
  state.analysisFocus = focusId || null;
  const analytics = $("#chart-analytics");
  const isAnalytics = state.analysisView !== "main";
  if (analytics) analytics.hidden = !isAnalytics;
  document.body.classList.toggle("analytics-modal-open", isAnalytics);

  const map = {
    sensitivity: $("#sensitivity-view"),
    heatmap: $("#heatmap-view"),
    forecast: $("#heatmap-view"),
    "profile-3d": $("#profile-3d-view"),
  };
  ["#sensitivity-view", "#heatmap-view", "#profile-3d-view"].forEach((sel) => {
    const el = $(sel);
    if (el) el.hidden = true;
  });

  if (isAnalytics) {
    const normView = state.analysisView === "forecast" ? "heatmap" : state.analysisView;
    const target = map[state.analysisView] || $("#sensitivity-view");
    if (target) target.hidden = false;
    const activeFocus = ensureAnalyticsHeaderAndTabs(normView, focusId);
    state.analysisFocus = activeFocus;
    if (analytics) analytics.scrollTop = 0;

    if (normView === "heatmap" && target) {
      const sections = [...target.querySelectorAll("section[data-lab-focus]")];
      if (sections.length) {
        const matched = sections.find((s) => s.dataset.labFocus === activeFocus) || sections[0];
        sections.forEach((s) => { s.hidden = s !== matched; });
      }
    }

    const drawNow = () => {
      if (normView === "sensitivity") renderSensitivity();
      else if (normView === "profile-3d") render3DProfiles(activeFocus);
      else renderHeatmapsAndForecast(activeFocus);

      setTimeout(() => {
        if (window.Plotly && analytics) {
          analytics.querySelectorAll(".js-plotly-plot").forEach((el) => {
            try { window.Plotly.Plots.resize(el); } catch (_e) {}
          });
        }
      }, 150);
    };
    requestAnimationFrame(drawNow);
  }
}

function updateIntervalAndRange() {
  state.displayBars = aggregateBars(state.rawBars || [], state.interval || "1D");
  setActiveButtons("[data-interval]", "interval", state.interval);
  setActiveButtons("[data-range]", "range", state.range);
  setActiveButtons("[data-chart-type]", "chartType", state.chartType);
  setActiveButtons("[data-chart-mode]", "chartMode", state.chartType);
  return state.displayBars;
}

function updateWatchlistQuickView() {
  const bars = state.displayBars?.length ? state.displayBars : state.rawBars;
  const last = bars?.[bars.length - 1];
  const openEl = $("#watchlist-open");
  const highEl = $("#watchlist-high");
  const lowEl = $("#watchlist-low");
  const volEl = $("#watchlist-volume");
  const rangeLbl = $("#watchlist-range-label");
  const marker = $("#watchlist-range-marker");
  if (openEl) openEl.textContent = last ? formatPrice(last.open) : "—";
  if (highEl) highEl.textContent = last ? formatPrice(last.high) : "—";
  if (lowEl) lowEl.textContent = last ? formatPrice(last.low) : "—";
  if (volEl) volEl.textContent = last && isFiniteNumber(last.volume) ? formatNumber(last.volume, 0) : "—";

  const wBars = (state.rawBars || []).slice(-252);
  if (wBars.length >= 2 && last) {
    const lo = Math.min(...wBars.map((b) => b.low));
    const hi = Math.max(...wBars.map((b) => b.high));
    const pctPos = hi > lo ? Math.max(0, Math.min(100, ((last.close - lo) / (hi - lo)) * 100)) : 50;
    if (rangeLbl) {
      rangeLbl.textContent = `Zakres 52T · ${formatNumber(pctPos, 1)}% (${formatPrice(lo)} – ${formatPrice(hi)})`;
      const gEl = rangeLbl.closest(".chart-range-gauge");
      if (gEl) gEl.style.setProperty("--range-pct", `${Math.max(0, Math.min(100, pctPos)).toFixed(1)}%`);
    }
    if (marker) {
      marker.style.left = "50%";
      marker.style.transform = `translateX(-50%) rotate(${-90 + (pctPos * 1.8)}deg)`;
    }
  } else {
    if (rangeLbl) rangeLbl.textContent = "Zakres 52T · —";
  }
}

function renderWatchlist() {
  const host = $("#watchlist-items");
  if (!host) return;
  const pool = [...state.stocks, ...state.etfs];
  const filter = state.watchlistFilter || "all";
  let items = pool.filter((item) => {
    const chg = Number(item.perf_1d_pct ?? item.change_1d_pct ?? 0);
    if (filter === "up" || filter === "gainers" || filter === "rising") return chg > 0;
    if (filter === "down" || filter === "losers" || filter === "falling") return chg < 0;
    return true;
  });
  // Ulubione zawsze na gorze
  items.sort((a, b) => {
    const fa = isFavorite(a) ? 1 : 0;
    const fb = isFavorite(b) ? 1 : 0;
    if (fa !== fb) return fb - fa;
    if (filter === "up" || filter === "gainers" || filter === "rising") {
      return (Number(b.perf_1d_pct ?? b.change_1d_pct) || -999) - (Number(a.perf_1d_pct ?? a.change_1d_pct) || -999);
    }
    if (filter === "down" || filter === "losers" || filter === "falling") {
      return (Number(a.perf_1d_pct ?? a.change_1d_pct) || 999) - (Number(b.perf_1d_pct ?? b.change_1d_pct) || 999);
    }
    return (Number(b.avg_turnover_20d) || 0) - (Number(a.avg_turnover_20d) || 0);
  });
  items = items.slice(0, 60);

  host.innerHTML = items.map((item) => {
    const key = recordKey(item);
    const active = state.selected && recordKey(state.selected) === key;
    const chg = item.perf_1d_pct ?? item.change_1d_pct;
    const cls = !isFiniteNumber(chg) ? "" : Number(chg) >= 0 ? "is-up" : "is-down";
    return `<button type="button" class="chart-watch-item ${active ? "is-active" : ""}" data-watch-key="${escapeHtml(key)}">
      <span class="watch-left">
        <strong class="watch-ticker">${escapeHtml(item.ticker)}</strong>
        <small class="watch-name">${escapeHtml(item.name || item.kind)}</small>
      </span>
      <span class="watch-right">
        <b class="watch-price">${formatPrice(item.price, item)}</b>
        <small class="watch-chg ${cls}">${formatSignedPct(chg)}</small>
      </span>
    </button>`;
  }).join("") || '<div class="chart-watch-empty">Brak instrumentów dla wybranego filtra.</div>';
}

function calcHeikinAshi(bars) {
  const out = [];
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    out.push({ ...b, open: haOpen, high: haHigh, low: haLow, close: haClose });
  }
  return out;
}

function drawVolumeProfile() {
  const canvas = $("#volume-profile-overlay");
  const wrap = $("#price-chart");
  if (!canvas || !wrap) return;
  const width = wrap.clientWidth || 0;
  const height = wrap.clientHeight || 0;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const showVp = Boolean(state.indicators?.overlays?.volumeProfile)
    || state.catalogIndicators.some((item) => item.id === "volume-profile" && item.visible);
  if (!showVp || !state.mainChart || !state.mainSeries || !state.displayBars?.length) return;

  try {
    const range = state.mainChart.timeScale().getVisibleLogicalRange();
    const bars = range
      ? state.displayBars.slice(Math.max(0, Math.floor(range.from)), Math.min(state.displayBars.length, Math.ceil(range.to) + 1))
      : state.displayBars.slice(-120);
    if (bars.length < 5) return;

    let vp = null;
    if (typeof calculateVolumeProfile === "function") {
      try { vp = calculateVolumeProfile(bars, 28); } catch { vp = null; }
    }
    const binsRaw = vp?.bins || vp?.levels || vp?.rows || (Array.isArray(vp) ? vp : null);
    let bins = [];
    if (Array.isArray(binsRaw) && binsRaw.length) {
      bins = binsRaw.map((b) => ({
        price: Number(b.price ?? b.mid ?? b.level ?? b.center),
        volume: Number(b.volume ?? b.total ?? b.vol ?? 0),
      })).filter((b) => Number.isFinite(b.price) && b.volume > 0);
    } else {
      const lo = Math.min(...bars.map((b) => b.low));
      const hi = Math.max(...bars.map((b) => b.high));
      const count = 24;
      if (hi > lo) {
        const step = (hi - lo) / count;
        const acc = Array.from({ length: count }, (_, idx) => ({ price: lo + (idx + 0.5) * step, volume: 0 }));
        bars.forEach((b) => {
          const idx = Math.max(0, Math.min(count - 1, Math.floor((b.close - lo) / step)));
          acc[idx].volume += Number(b.volume) || 0;
        });
        bins = acc.filter((x) => x.volume > 0);
      }
    }
    if (!bins.length) return;
    const maxVol = Math.max(...bins.map((b) => b.volume));
    const maxBarW = Math.min(140, width * 0.2);
    const barH = Math.max(3, Math.min(16, (height * 0.72) / bins.length));
    bins.forEach((b) => {
      const y = state.mainSeries.priceToCoordinate(b.price);
      if (y == null || y < 0 || y > height) return;
      const w = (b.volume / maxVol) * maxBarW;
      const isPoc = b.volume === maxVol;
      ctx.fillStyle = isPoc ? "rgba(255, 152, 0, 0.42)" : "rgba(56, 189, 248, 0.20)";
      ctx.fillRect(0, y - barH / 2, w, barH);
    });
  } catch {
    // ignore canvas drawing errors
  }
}

function computeAutoFiboBounds() {
  const bars = state.displayBars || [];
  if (!state.mainChart || bars.length < 5) return null;
  const range = state.mainChart.timeScale().getVisibleLogicalRange();
  const s = range ? Math.max(0, Math.floor(range.from)) : Math.max(0, bars.length - 120);
  const e = range ? Math.min(bars.length - 1, Math.ceil(range.to)) : bars.length - 1;
  if (e - s < 2) return null;
  let hiIdx = s;
  let loIdx = s;
  for (let i = s; i <= e; i += 1) {
    if (bars[i].high > bars[hiIdx].high) hiIdx = i;
    if (bars[i].low < bars[loIdx].low) loIdx = i;
  }
  const high = bars[hiIdx].high;
  const low = bars[loIdx].low;
  if (!(high > low)) return null;
  const upImpulse = loIdx <= hiIdx;
  const flipped = state.autoFibo === "flipped";
  const anchorUp = flipped ? !upImpulse : upImpulse;
  return { high, low, startIdx: Math.min(loIdx, hiIdx), endIdx: e, anchorUp, bars };
}

function drawChartAnnotations() {
  const svg = $("#chart-drawings");
  const wrap = $("#price-chart");
  if (!svg || !wrap) return;
  const width = wrap.clientWidth || 0;
  const height = wrap.clientHeight || 0;
  svg.setAttribute("viewBox", `0 0 ${Math.max(1, width)} ${Math.max(1, height)}`);
  svg.innerHTML = "";
  if (!state.mainChart || !state.mainSeries) return;

  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs = {}) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  };
  const ts = state.mainChart.timeScale();
  const plotRight = Math.max(80, width - 68);

  // 1. Auto-Fibonacci
  const showFibo = Boolean(state.autoFibo || state.indicators?.overlays?.fibonacci);
  if (showFibo) {
    const fib = computeAutoFiboBounds();
    if (fib) {
      const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      const yOf = (r) => {
        const price = fib.anchorUp ? fib.high - (fib.high - fib.low) * r : fib.low + (fib.high - fib.low) * r;
        return { price, y: state.mainSeries.priceToCoordinate(price) };
      };
      const p382 = yOf(0.382);
      const p618 = yOf(0.618);
      if (p382.y != null && p618.y != null) {
        svg.appendChild(mk("rect", {
          x: 0,
          y: Math.min(p382.y, p618.y),
          width: plotRight,
          height: Math.max(1, Math.abs(p618.y - p382.y)),
          fill: "rgba(255, 152, 0, 0.08)",
        }));
      }
      levels.forEach((lvl) => {
        const { price, y } = yOf(lvl);
        if (y == null || y < 0 || y > height) return;
        const golden = lvl === 0.382 || lvl === 0.5 || lvl === 0.618;
        svg.appendChild(mk("line", {
          x1: 0, y1: y, x2: plotRight, y2: y,
          stroke: golden ? "rgba(255, 152, 0, 0.72)" : "rgba(148, 163, 184, 0.42)",
          "stroke-width": golden ? 1.2 : 1,
          "stroke-dasharray": lvl === 0 || lvl === 1 ? "" : "4 3",
        }));
        const lbl = mk("text", {
          x: plotRight - 6, y: y - 4,
          fill: golden ? "#fbbf24" : "#94a3b8",
          "font-size": 10, "font-family": "JetBrains Mono, monospace", "text-anchor": "end",
        });
        lbl.textContent = `${(lvl * 100).toFixed(1)}% · ${formatPrice(price)}`;
        svg.appendChild(lbl);
      });
    }
  }

  // 2. Rysunki uzytkownika
  const list = [...(state.drawings || [])];
  if (state.drawingStart && state.drawingHover && state.drawMode !== "horizontal") {
    list.push({ type: state.drawMode, p1: state.drawingStart, p2: state.drawingHover, preview: true });
  }
  list.forEach((d) => {
    const color = d.preview ? "#38bdf8" : (d.color || "#38bdf8");
    const dash = d.preview ? "4 3" : "";
    if (d.type === "horizontal" && isFiniteNumber(d.price)) {
      const y = state.mainSeries.priceToCoordinate(Number(d.price));
      if (y == null) return;
      svg.appendChild(mk("line", { x1: 0, y1: y, x2: plotRight, y2: y, stroke: color, "stroke-width": 1.3, "stroke-dasharray": "5 3" }));
      const lbl = mk("text", { x: 8, y: y - 4, fill: color, "font-size": 10, "font-family": "JetBrains Mono, monospace" });
      lbl.textContent = formatPrice(d.price);
      svg.appendChild(lbl);
    } else if (d.p1 && d.p2) {
      const x1 = ts.timeToCoordinate(d.p1.time);
      const y1 = state.mainSeries.priceToCoordinate(Number(d.p1.price));
      const x2 = ts.timeToCoordinate(d.p2.time);
      const y2 = state.mainSeries.priceToCoordinate(Number(d.p2.price));
      if (x1 == null || y1 == null || x2 == null || y2 == null) return;
      if (d.type === "rect" || d.type === "rectangle" || d.type === "box") {
        svg.appendChild(mk("rect", {
          x: Math.min(x1, x2), y: Math.min(y1, y2),
          width: Math.max(1, Math.abs(x2 - x1)), height: Math.max(1, Math.abs(y2 - y1)),
          fill: "rgba(56, 189, 248, 0.12)", stroke: color, "stroke-width": 1.2, "stroke-dasharray": dash,
        }));
      } else {
        svg.appendChild(mk("line", { x1, y1, x2, y2, stroke: color, "stroke-width": 1.5, "stroke-dasharray": dash }));
      }
    }
  });
}

function setDrawMode(mode) {
  state.drawMode = mode || "cursor";
  state.drawingStart = null;
  state.drawingHover = null;
  document.querySelectorAll("[data-draw-mode]").forEach((btn) => {
    const isActive = btn.dataset.drawMode === "fibonacci"
      ? Boolean(state.autoFibo)
      : btn.dataset.drawMode === state.drawMode;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  });
  const wrap = $("#price-chart");
  if (wrap) wrap.style.cursor = state.drawMode === "cursor" ? "" : "crosshair";
  drawChartAnnotations();
}

function pointerToPoint(event) {
  if (!state.mainChart || !state.mainSeries) return null;
  const rect = $("#price-chart")?.getBoundingClientRect();
  if (!rect) return null;
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const time = state.mainChart.timeScale().coordinateToTime(x);
  const price = state.mainSeries.coordinateToPrice(y);
  if (!time || !isFiniteNumber(price)) return null;
  return { time, price: Number(price) };
}

function attachDrawingPointerHandlers() {
  const wrap = $("#price-chart");
  if (!wrap) return;
  wrap.addEventListener("pointerdown", (event) => {
    if (!state.selected || state.drawMode === "cursor" || event.button !== 0) return;
    const pt = pointerToPoint(event);
    if (!pt) return;
    if (state.drawMode === "horizontal") {
      const next = [...(state.drawings || []), { type: "horizontal", price: pt.price, color: "#38bdf8" }];
      saveDrawings(next);
      setDrawMode("cursor");
      showStatus(`Postawiono poziom S/R: ${formatPrice(pt.price)}`, false, true);
      return;
    }
    if (!state.drawingStart) {
      state.drawingStart = pt;
      state.drawingHover = pt;
    } else {
      const next = [...(state.drawings || []), { type: state.drawMode, p1: state.drawingStart, p2: pt, color: "#38bdf8" }];
      saveDrawings(next);
      setDrawMode("cursor");
      showStatus("Zapisano rysunek na wykresie.", false, true);
    }
    drawChartAnnotations();
  });
  wrap.addEventListener("pointermove", (event) => {
    if (state.drawMode === "cursor" || !state.drawingStart) return;
    const pt = pointerToPoint(event);
    if (!pt) return;
    state.drawingHover = pt;
    drawChartAnnotations();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.drawMode !== "cursor") {
      setDrawMode("cursor");
      showStatus("Anulowano tryb rysowania.", false, true);
    }
  });
}

function syncChartRanges(sourceChart, range) {
  if (!range || state.syncingCharts) return;
  state.syncingCharts = true;
  const all = [state.mainChart, ...(state.panelCharts || [])].filter(Boolean);
  all.forEach((chart) => {
    if (chart === sourceChart) return;
    try { chart.timeScale().setVisibleLogicalRange(range); } catch { /* ignore */ }
  });
  state.syncingCharts = false;
  requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
}

const SUB_PANEL_COLORS = ["#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#facc15"];

function createSubPanel(host, title, bars, seriesSpecs) {
  const { createChart, LineSeries, HistogramSeries, CrosshairMode } = window.LightweightCharts;
  const card = document.createElement("div");
  card.className = "indicator-panel-card";
  card.innerHTML = `<div class="indicator-panel-head"><span>${escapeHtml(title)}</span></div><div class="indicator-panel-body"></div>`;
  host.appendChild(card);
  const body = card.querySelector(".indicator-panel-body");
  const panelHeight = 132;
  const chart = createChart(body, {
    width: Math.max(200, host.clientWidth || 600),
    height: panelHeight,
    layout: { background: { color: "#090b0f" }, textColor: "#94a3b8", fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
    grid: { vertLines: { color: "rgba(255,255,255,0.03)" }, horzLines: { color: "rgba(255,255,255,0.05)" } },
    crosshair: { mode: CrosshairMode.Normal },
    rightPriceScale: {
      borderColor: "rgba(255,255,255,0.08)",
      minimumWidth: 68,
      scaleMargins: { top: 0.16, bottom: 0.14 },
    },
    timeScale: { borderColor: "rgba(255,255,255,0.08)", visible: false },
  });

  const lowerTitle = String(title || "").toLowerCase();
  let primarySeries = null;

  seriesSpecs.forEach((spec, idx) => {
    const pickedColor = (spec.color && spec.color !== "#2962ff") ? spec.color : SUB_PANEL_COLORS[idx % SUB_PANEL_COLORS.length];
    if (spec.type === "histogram") {
      const s = chart.addSeries(HistogramSeries, { color: pickedColor, priceLineVisible: false, lastValueVisible: false });
      const data = bars.map((b, i) => isFiniteNumber(spec.values[i]) ? {
        time: b.time,
        value: Number(spec.values[i]),
        color: typeof spec.colorFn === "function" ? spec.colorFn(Number(spec.values[i]), bars[i]) : pickedColor,
      } : null).filter(Boolean);
      s.setData(data);
      if (!primarySeries) primarySeries = s;
    } else {
      const s = chart.addSeries(LineSeries, {
        color: pickedColor,
        lineWidth: spec.lineWidth || 2,
        title: "",
        priceLineVisible: false,
        lastValueVisible: true,
      });
      s.setData(lineData(bars, spec.values));
      if (!primarySeries) primarySeries = s;
    }
  });

  // Subtelne linie referencyjne (70/30 dla RSI, 80/20 dla Stoch/MFI, 0 dla MACD/CMF/Z-Score)
  if (primarySeries && typeof primarySeries.createPriceLine === "function") {
    const addRef = (price, color) => primarySeries.createPriceLine({
      price,
      color,
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: false,
    });
    if (lowerTitle.includes("stoch") || lowerTitle.includes("mfi")) {
      addRef(80, "rgba(242, 54, 69, 0.45)");
      addRef(20, "rgba(0, 192, 135, 0.45)");
    } else if (lowerTitle.includes("rsi")) {
      addRef(70, "rgba(242, 54, 69, 0.45)");
      addRef(50, "rgba(148, 163, 184, 0.22)");
      addRef(30, "rgba(0, 192, 135, 0.45)");
    } else if (lowerTitle.includes("macd") || lowerTitle.includes("cmf") || lowerTitle.includes("z-score") || lowerTitle.includes("momentum")) {
      addRef(0, "rgba(148, 163, 184, 0.30)");
    }
  }

  fitHetmanChartWorkspace();
  chart.timeScale().subscribeVisibleLogicalRangeChange((r) => syncChartRanges(chart, r));
  state.panelCharts.push(chart);
}
function disposeCharts() {
  if (state.mainChart) {
    try { state.mainChart.remove(); } catch { /* ignore */ }
    state.mainChart = null;
    state.mainSeries = null;
  }
  (state.panelCharts || []).forEach((c) => {
    try { c.remove(); } catch { /* ignore */ }
  });
  state.panelCharts = [];
  state.comparisonSeries.clear();
  state.benchmarkZeroLine = null;
}


// === HETMAN CHARTS PRO (TV + LUXALGO NATIVE LAYER) ===
let hetmanProSuperTrendOn = true;

function computeProSuperTrend(bars, period = 10, mult = 3) {
  const line = [];
  const flips = [];
  if (!Array.isArray(bars) || bars.length < period + 2) return { line, flips };
  let atr = 0;
  let up = 0;
  let dn = 0;
  let dir = 1;
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const pc = i > 0 ? bars[i - 1].close : b.close;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    atr = i < period ? (atr * i + tr) / (i + 1) : (atr * (period - 1) + tr) / period;
    const mid = (b.high + b.low) / 2;
    const u = mid + mult * atr;
    const d = mid - mult * atr;
    up = i === 0 || u < up || pc > up ? u : up;
    dn = i === 0 || d > dn || pc < dn ? d : dn;
    const prev = dir;
    if (dir === 1 && b.close < dn) {
      dir = -1;
      up = u;
    } else if (dir === -1 && b.close > up) {
      dir = 1;
      dn = d;
    }
    if (i < period) continue;
    line.push({ time: b.time, value: dir === 1 ? dn : up, color: dir === 1 ? "#14b89a" : "#f4506a" });
    if (dir !== prev) {
      flips.push({
        time: b.time,
        position: dir === 1 ? "belowBar" : "aboveBar",
        shape: dir === 1 ? "arrowUp" : "arrowDown",
        color: dir === 1 ? "#14b89a" : "#f4506a",
        text: dir === 1 ? "TREND ↑" : "TREND ↓",
      });
    }
  }
  return { line, flips };
}

function attachHetmanProChartLayer(chart, mainSeries, bars, closeOnly) {
  const LC = window.LightweightCharts;
  const wrap = document.getElementById("chart-canvas-wrap");
  if (!chart || !mainSeries || !LC || !wrap || !Array.isArray(bars) || !bars.length) return;

  // 1. Spokojny motyw TV / Obsidian + marginesy pod wolumen
  try {
    chart.applyOptions({
      layout: {
        background: { color: "#0b0e14" },
        textColor: "#8b93a7",
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 12,
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.035)" },
        horzLines: { color: "rgba(255, 255, 255, 0.035)" },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.10, bottom: closeOnly ? 0.08 : 0.22 },
      },
      timeScale: {
        borderVisible: false,
        rightOffset: 8,
        minBarSpacing: 2,
      },
      crosshair: {
        mode: LC.CrosshairMode?.Normal ?? 0,
        vertLine: { color: "#596277", style: 3, labelBackgroundColor: "#1f2533" },
        horzLine: { color: "#596277", style: 3, labelBackgroundColor: "#1f2533" },
      },
    });
  } catch (_err) {}

  try {
    window.dispatchEvent(new CustomEvent("hetman:chart-ready", { detail: { chart, mainSeries, bars, closeOnly, record: state.selected } }));
  } catch (_err) {}

  // 2. Wbudowany polprzezroczysty wolumen na dolnych 18% glownego wykresu
  const hasVol = !closeOnly && bars.some((b) => Number(b.volume) > 0);
  if (hasVol && LC.HistogramSeries) {
    try {
      const volSeries = chart.addSeries(LC.HistogramSeries, {
        priceScaleId: "hetman-vol",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volSeries.setData(
        bars.map((b) => ({
          time: b.time,
          value: Number(b.volume) || 0,
          color: b.close >= b.open ? "rgba(20, 184, 154, 0.30)" : "rgba(244, 80, 106, 0.30)",
        })),
      );
    } catch (_err) {}
  }

  // 3. LuxAlgo SuperTrend (10x3) ze strzalkami zwrotu trendu (1-klik w HUD)
  let stSeries = null;
  let stMarkers = null;
  const stData = !closeOnly ? computeProSuperTrend(bars, 10, 3) : { line: [], flips: [] };
  if (!closeOnly && LC.LineSeries && stData.line.length) {
    try {
      stSeries = chart.addSeries(LC.LineSeries, {
        lineWidth: 2,
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        visible: hetmanProSuperTrendOn,
      });
      stSeries.setData(stData.line);
      if (typeof LC.createSeriesMarkers === "function") {
        stMarkers = LC.createSeriesMarkers(stSeries, hetmanProSuperTrendOn ? stData.flips : []);
      }
    } catch (_err) {}
  }

  // 4. HUD w lewym gornym rogu (Nazwa · Interwal · Data EOD + zywe OHLCV pod kursorem + przycisk Trend)
  let hud = document.getElementById("hp-chart-hud");
  if (!hud) {
    hud = document.createElement("div");
    hud.id = "hp-chart-hud";
    hud.className = "hp-legend";
    wrap.appendChild(hud);
  }

  const byTime = new Map(bars.map((b, idx) => [String(b.time), idx]));
  const nf = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vf = new Intl.NumberFormat("pl-PL", { notation: "compact", maximumFractionDigits: 2 });
  const lastDate = String(bars.at(-1)?.time || "—");

  const paintHud = (bar) => {
    const b = bar || bars.at(-1);
    if (!b) return;
    const idx = byTime.get(String(b.time));
    const prev = idx != null && idx > 0 ? bars[idx - 1].close : b.open;
    const chg = prev ? ((b.close / prev) - 1) * 100 : 0;
    const cls = chg >= 0 ? "is-up" : "is-down";
    const nameTxt =
      document.getElementById("instrument-name")?.textContent?.trim() ||
      document.getElementById("instrument-ticker")?.textContent?.trim() ||
      "GPW";
    const tickerTxt = document.getElementById("instrument-ticker")?.textContent?.trim() || "";
    const ivTxt = document.querySelector("[data-interval].is-active")?.textContent?.trim() || "1D";
    const vol = idx != null ? bars[idx]?.volume : b.volume;
    const titleLabel = tickerTxt && !nameTxt.includes(tickerTxt) ? `${nameTxt} (${tickerTxt})` : nameTxt;
    const ohlcHtml = closeOnly
      ? `<span>C <b class="${cls}">${nf.format(b.close)}</b></span>`
      : `<span>O <b class="${cls}">${nf.format(b.open)}</b></span>`
        + `<span>H <b class="${cls}">${nf.format(b.high)}</b></span>`
        + `<span>L <b class="${cls}">${nf.format(b.low)}</b></span>`
        + `<span>C <b class="${cls}">${nf.format(b.close)}</b></span>`;

    hud.innerHTML =
      `<div class="hp-hud-row">`
      + `<strong class="hp-hud-name">${titleLabel}</strong>`
      + `<span class="hp-hud-meta">${ivTxt} · GPW · EOD ${lastDate}</span>`
      + (stSeries
        ? `<button type="button" id="hp-trend-toggle" class="hp-trend-btn ${hetmanProSuperTrendOn ? "is-on" : ""}" aria-pressed="${hetmanProSuperTrendOn}" title="Nakładka trendu SuperTrend (10×3) — nie stanowi sygnału inwestycyjnego">Trend 10×3</button>`
        : "")
      + `</div>`
      + `<div class="hp-hud-ohlc">`
      + ohlcHtml
      + `<span class="hp-hud-chg ${cls}">${chg >= 0 ? "+" : ""}${nf.format(chg)}%</span>`
      + (vol != null && Number(vol) > 0 ? `<span class="hp-hud-vol">Wol. <b>${vf.format(vol)}</b></span>` : "")
      + `</div>`;

    const tBtn = hud.querySelector("#hp-trend-toggle");
    if (tBtn && stSeries) {
      tBtn.onclick = () => {
        hetmanProSuperTrendOn = !hetmanProSuperTrendOn;
        stSeries.applyOptions({ visible: hetmanProSuperTrendOn });
        if (stMarkers) stMarkers.setMarkers(hetmanProSuperTrendOn ? stData.flips : []);
        paintHud(b);
      };
    }
  };

  paintHud(bars.at(-1));
  try {
    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time) {
        paintHud(bars.at(-1));
        return;
      }
      const idx = byTime.get(String(param.time));
      paintHud(idx != null ? bars[idx] : bars.at(-1));
    });
  } catch (_err) {}
}

function fitHetmanChartWorkspace() {
  const ws = document.getElementById("chart-workspace");
  const wrap = document.getElementById("chart-canvas-wrap");
  if (!ws || !wrap) return;
  wrap.style.removeProperty("height");
  wrap.style.removeProperty("min-height");
  if (window.innerWidth < 960) {
    ws.style.removeProperty("height");
    ws.style.removeProperty("min-height");
    return;
  }
  const top = ws.getBoundingClientRect().top;
  const tbH = document.querySelector(".chart-timebar")?.offsetHeight || 34;
  const avail = Math.max(480, Math.floor(window.innerHeight - top - tbH - 4));
  ws.style.height = `${avail}px`;
  ws.style.minHeight = `${avail}px`;
}

if (typeof window !== "undefined" && !window.__hetmanChartFitBound) {
  window.__hetmanChartFitBound = true;
  window.addEventListener("resize", fitHetmanChartWorkspace, { passive: true });
  window.addEventListener("load", () => {
    fitHetmanChartWorkspace();
    setTimeout(fitHetmanChartWorkspace, 350);
  });
}


// === HETMAN GUARANTEED PATTERNS & STRUCTURE LAYER ===
function applyProPatternsAndStructure(bars, markersOut) {
  if (!Array.isArray(bars) || bars.length < 10) return;
  const structOn = $("#toggle-structure")?.getAttribute("aria-pressed") === "true";
  const patOn = $("#refresh-patterns")?.getAttribute("aria-pressed") === "true";
  const patSum = $("#pattern-summary");

  if (structOn) {
    let lastHi = null, lastLo = null;
    const recentStart = Math.max(5, bars.length - 120);
    for (let i = recentStart; i < bars.length - 3; i += 1) {
      let isHi = true, isLo = true;
      for (let k = -3; k <= 3; k += 1) {
        if (k === 0) continue;
        if (bars[i + k].high >= bars[i].high) isHi = false;
        if (bars[i + k].low <= bars[i].low) isLo = false;
      }
      if (isHi) {
        const tag = lastHi && bars[i].high > lastHi ? "HH" : "LH";
        lastHi = bars[i].high;
        markersOut.push({ time: bars[i].time, position: "aboveBar", shape: "circle", color: "#c9a86a", text: tag });
      }
      if (isLo) {
        const tag = lastLo && bars[i].low < lastLo ? "LL" : "HL";
        lastLo = bars[i].low;
        markersOut.push({ time: bars[i].time, position: "belowBar", shape: "circle", color: "#38bdf8", text: tag });
      }
    }
    if (lastHi != null) {
      for (let i = Math.max(recentStart, bars.length - 40); i < bars.length; i += 1) {
        if (bars[i].close > lastHi && bars[i - 1].close <= lastHi) {
          markersOut.push({ time: bars[i].time, position: "belowBar", shape: "arrowUp", color: "#14b89a", text: "BOS ↑" });
          break;
        }
      }
    }
    if (lastLo != null) {
      for (let i = Math.max(recentStart, bars.length - 40); i < bars.length; i += 1) {
        if (bars[i].close < lastLo && bars[i - 1].close >= lastLo) {
          markersOut.push({ time: bars[i].time, position: "aboveBar", shape: "arrowDown", color: "#f4506a", text: "BOS ↓" });
          break;
        }
      }
    }
  }

  if (patOn) {
    const found = [];
    const start = Math.max(2, bars.length - 100);
    for (let i = start; i < bars.length; i += 1) {
      const b = bars[i], p = bars[i - 1];
      const body = Math.abs(b.close - b.open);
      const range = Math.max(1e-6, b.high - b.low);
      const upW = b.high - Math.max(b.open, b.close);
      const loW = Math.min(b.open, b.close) - b.low;
      const pBody = Math.abs(p.close - p.open);
      let label = null, bull = true;

      if (b.close > b.open && p.close < p.open && b.open <= p.close && b.close >= p.open && body > pBody * 1.05) {
        label = "Objęcie ↑"; bull = true;
      } else if (b.close < b.open && p.close > p.open && b.open >= p.close && b.close <= p.open && body > pBody * 1.05) {
        label = "Objęcie ↓"; bull = false;
      } else if (loW >= body * 2.2 && upW <= range * 0.25 && body / range <= 0.35) {
        label = "Młot"; bull = true;
      } else if (upW >= body * 2.2 && loW <= range * 0.25 && body / range <= 0.35) {
        label = "Spad. gw."; bull = false;
      } else if (body / range < 0.09 && range > 0) {
        label = "Doji"; bull = b.close >= p.close;
      }

      if (label) {
        found.push({ time: b.time, label, bull });
        markersOut.push({
          time: b.time,
          position: bull ? "belowBar" : "aboveBar",
          shape: bull ? "arrowUp" : "arrowDown",
          color: bull ? "#14b89a" : "#f4506a",
          text: label,
        });
      }
    }
    if (patSum) {
      patSum.hidden = false;
      const recent = found.slice(-4).reverse();
      patSum.innerHTML = recent.length
        ? `<span class="chart-pattern-badge">Formacje (100 sesji · ${found.length} wykrytych):</span> `
          + recent.map((f) => `<span class="pat-pill ${f.bull ? "is-up" : "is-down"}">${f.label} (${f.time})</span>`).join(" ")
        : `<span class="chart-pattern-badge">Formacje: brak silnych układów świecowych w ostatnich 100 sesjach.</span>`;
    }
  } else if (patSum) {
    patSum.hidden = true;
  }

  markersOut.sort((a, b) => (String(a.time) < String(b.time) ? -1 : String(a.time) > String(b.time) ? 1 : 0));
}

function renderEngine() {
  const host = $("#price-chart");
  const panelHost = $("#indicator-panels");
  if (!host || !window.LightweightCharts) {
    showStatus("Biblioteka Lightweight Charts nie została załadowana.", true);
    return;
  }
  const bars = state.displayBars || [];
  if (!bars.length) {
    showStatus("Brak danych OHLCV dla wybranego instrumentu.", true);
    return;
  }

  disposeCharts();
  host.innerHTML = "";
  if (panelHost) panelHost.innerHTML = "";

  const { createChart, CandlestickSeries, BarSeries, LineSeries, AreaSeries, CrosshairMode } = window.LightweightCharts;
  const width = Math.max(300, host.clientWidth || host.parentElement?.clientWidth || 800);
  const height = Math.max(360, host.clientHeight || 480);

  const chart = createChart(host, {
    autoSize: true,
    width,
    height,
    layout: { background: { color: "#090b0f" }, textColor: "#9aa4b5", fontFamily: "'JetBrains Mono', monospace", fontSize: 11 },
    grid: { vertLines: { color: "rgba(255,255,255,0.035)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
    crosshair: { mode: CrosshairMode.Normal },
    rightPriceScale: { borderColor: "rgba(255,255,255,0.08)", minimumWidth: 68 },
    timeScale: { borderColor: "rgba(255,255,255,0.08)", rightOffset: 5 },
  });
  state.mainChart = chart;

  const closeOnly = state.selected?.kind === "indices";
  const type = closeOnly && !["line", "area"].includes(state.chartType) ? "line" : state.chartType;
  let series;
  if (type === "area") {
    series = chart.addSeries(AreaSeries, { lineColor: "#38bdf8", topColor: "rgba(56, 189, 248, 0.24)", bottomColor: "rgba(56, 189, 248, 0.01)", lineWidth: 2 });
    series.setData(bars.map((b) => ({ time: b.time, value: b.close })));
  } else if (type === "line") {
    series = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 2 });
    series.setData(bars.map((b) => ({ time: b.time, value: b.close })));
  } else if (type === "ohlc") {
    series = chart.addSeries(BarSeries, { upColor: "#00c087", downColor: "#f23645" });
    series.setData(bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
  } else {
    const candleBars = type === "heikin" ? calcHeikinAshi(bars) : bars;
    series = chart.addSeries(CandlestickSeries, {
      upColor: "#14b89a", downColor: "#f4506a",
      wickUpColor: "#14b89a", wickDownColor: "#f4506a",
      borderVisible: false,
    });
    series.setData(candleBars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
  }
  state.mainSeries = series;

  try { addPriceOverlays(chart, series); } catch (e) { console.warn("addPriceOverlays:", e); }
  let markers = [];
  try { markers = addCatalogOverlays(chart, series) || []; } catch (e) { console.warn("addCatalogOverlays:", e); }
  try { ensureMomentumThrustRendered(bars, markers); } catch (e) { console.warn("MomentumThrust:", e); }
  try { applyProPatternsAndStructure(bars, markers); } catch (e) { console.warn("PatternsStructure:", e); }
  fitHetmanChartWorkspace();
  attachHetmanProChartLayer(chart, series, bars, closeOnly);
  if (markers.length) {
    if (typeof window.LightweightCharts.createSeriesMarkers === "function") {
      window.LightweightCharts.createSeriesMarkers(series, markers);
    } else if (typeof series.setMarkers === "function") {
      series.setMarkers(markers);
    }
  }

  // Panele pod wykresem (wlaczone w state.indicators.panels + katalog + wlasne skrypty)
  if (panelHost) {
    const p = state.indicators?.panels || {};
    const closes = bars.map((b) => b.close);
    if (p.volume && !closeOnly) {
      createSubPanel(panelHost, "Wolumen", bars, [{
        type: "histogram",
        values: bars.map((b) => b.volume || 0),
        colorFn: (_, bar) => (bar.close >= bar.open ? "rgba(0, 192, 135, 0.55)" : "rgba(242, 54, 69, 0.55)"),
      }]);
    }
    if (p.delta && !closeOnly) {
      const deltaVals = bars.map((b) => {
        const span = b.high - b.low;
        const pos = span > 0 ? ((b.close - b.low) / span) * 2 - 1 : 0;
        return pos * (b.volume || 0);
      });
      createSubPanel(panelHost, `Delta wolumenu (est. EOD)`, bars, [{
        type: "histogram",
        values: deltaVals,
        colorFn: (val) => (val >= 0 ? "rgba(0, 192, 135, 0.6)" : "rgba(242, 54, 69, 0.6)"),
      }]);
    }
    if (p.rsi) {
      createSubPanel(panelHost, `RSI (${p.rsiPeriod || 14})`, bars, [{ name: "RSI", values: rsi(closes, p.rsiPeriod || 14), color: "#38bdf8" }]);
    }
    if (p.macd) {
      const f = ema(closes, p.macdFast || 12);
      const s = ema(closes, p.macdSlow || 26);
      const macdLine = closes.map((_, i) => isFiniteNumber(f[i]) && isFiniteNumber(s[i]) ? f[i] - s[i] : null);
      const sigLine = ema(macdLine.map((v) => v ?? 0), p.macdSignal || 9).map((v, i) => isFiniteNumber(macdLine[i]) ? v : null);
      const hist = macdLine.map((v, i) => isFiniteNumber(v) && isFiniteNumber(sigLine[i]) ? v - sigLine[i] : null);
      createSubPanel(panelHost, `MACD (${p.macdFast || 12},${p.macdSlow || 26},${p.macdSignal || 9})`, bars, [
        { type: "histogram", values: hist, colorFn: (val) => (val >= 0 ? "rgba(0, 192, 135, 0.55)" : "rgba(242, 54, 69, 0.55)") },
        { name: "MACD", values: macdLine, color: "#38bdf8" },
        { name: "Signal", values: sigLine, color: "#ff9800" },
      ]);
    }
    if (p.atr && !closeOnly) {
      createSubPanel(panelHost, `ATR (${p.atrPeriod || 14})`, bars, [{ name: "ATR", values: atr(bars, p.atrPeriod || 14), color: "#f59e0b" }]);
    }
    if (p.stochRsi) {
      const sr = stochasticRsi(closes, 14, 14);
      const kVals = Array.isArray(sr) ? sr : (sr?.k || sr?.K || []);
      createSubPanel(panelHost, "Stochastic RSI", bars, [{ name: "%K", values: kVals, color: "#38bdf8" }]);
    }
    if (p.adx && !closeOnly) {
      try {
        const res = adx(bars, p.adxPeriod || 14);
        const vals = Array.isArray(res) ? res : (res?.adx || res?.ADX || []);
        createSubPanel(panelHost, `ADX (${p.adxPeriod || 14})`, bars, [{ name: "ADX", values: vals, color: "#a78bfa" }]);
      } catch { /* ignore */ }
    }
    if (p.mfi && !closeOnly) {
      try {
        const vals = moneyFlowIndex(bars, p.mfiPeriod || 14);
        createSubPanel(panelHost, `MFI (${p.mfiPeriod || 14})`, bars, [{ name: "MFI", values: Array.isArray(vals) ? vals : [], color: "#34d399" }]);
      } catch { /* ignore */ }
    }
    if (p.obv && !closeOnly) {
      try {
        const vals = onBalanceVolume(bars);
        createSubPanel(panelHost, "OBV", bars, [{ name: "OBV", values: Array.isArray(vals) ? vals : [], color: "#60a5fa" }]);
      } catch { /* ignore */ }
    }
    if (p.cmf && !closeOnly) {
      try {
        const vals = chaikinMoneyFlow(bars, p.cmfPeriod || 20);
        createSubPanel(panelHost, `CMF (${p.cmfPeriod || 20})`, bars, [{ name: "CMF", values: Array.isArray(vals) ? vals : [], color: "#fbbf24" }]);
      } catch { /* ignore */ }
    }
    if (p.zscore) {
      try {
        const vals = zScore(closes, p.zscorePeriod || 20);
        createSubPanel(panelHost, `Z-Score (${p.zscorePeriod || 20})`, bars, [{ name: "Z", values: Array.isArray(vals) ? vals : [], color: "#f472b6" }]);
      } catch { /* ignore */ }
    }
    if (p.custom && state.customFormula) {
      try {
        const vals = runCustomIndicatorScript(bars, state.customFormula);
        createSubPanel(panelHost, `Własny: ${state.customFormula.slice(0, 36)}`, bars, [{ name: "Custom", values: vals, color: "#38bdf8" }]);
      } catch (e) {
        showStatus(`Własny skrypt: ${errorText(e)}`, true);
      }
    }
    (state.computedIndicators || []).forEach(({ item, result }) => {
      if (result.placement === "overlay" || item.placement === "overlay") return;
      const lines = (result.lines || []).filter((l) => Array.isArray(l.values) && l.values.some(isFiniteNumber));
      if (!lines.length) return;
      createSubPanel(panelHost, item.title, bars, lines.map((l, idx) => ({ name: l.name, values: l.values, color: SUB_PANEL_COLORS[idx % SUB_PANEL_COLORS.length] })));
    });
  }

  chart.timeScale().subscribeVisibleLogicalRangeChange((r) => syncChartRanges(chart, r));
  try { updateComparisonSeries(); } catch { /* ignore */ }
  applyRange();

  if (drawResizeObserver) drawResizeObserver.disconnect();
  if (typeof ResizeObserver !== "undefined") {
    drawResizeObserver = new ResizeObserver(() => {
      if (!state.mainChart) return;
      const w = Math.max(200, host.clientWidth || 600);
      const h = Math.max(320, host.clientHeight || 480);
      state.mainChart.applyOptions({ width: w, height: h });
      (state.panelCharts || []).forEach((pc) => pc.applyOptions({ width: w }));
      requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
    });
    drawResizeObserver.observe(host);
  }
  requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
}

function renderPatternSummary() {
  const desc = $("#pattern-description");
  if (!desc || !state.displayBars?.length) return;
  try {
    const pat = typeof detectPricePattern === "function" ? detectPricePattern(state.displayBars) : null;
    if (pat && (pat.name || pat.label)) {
      desc.textContent = `${pat.name || pat.label}${pat.description ? ` — ${pat.description}` : ""}`;
    } else {
      desc.textContent = "Brak wyraźnej formacji cenowej na bieżącym zakresie.";
    }
  } catch {
    desc.textContent = "Analiza formacji chwilowo niedostępna.";
  }
}

function renderQuantMetrics() {
  const host = $("#quant-metrics");
  const bars = state.displayBars || [];
  if (!host || bars.length < 15) return;
  const closes = bars.map((b) => b.close);
  const last = bars[bars.length - 1];
  const rsiArr = rsi(closes, 14);
  const atrArr = atr(bars, 14);
  const lastRsi = [...rsiArr].reverse().find(isFiniteNumber);
  const lastAtr = [...atrArr].reverse().find(isFiniteNumber);
  const atrPct = lastAtr && last.close ? (lastAtr / last.close) * 100 : null;
  const ret20 = closes.length > 20 ? ((last.close / closes[closes.length - 21]) - 1) * 100 : null;
  host.innerHTML = [
    ["Kurs", formatPrice(last.close)],
    ["Zwrot 20 sesji", formatSignedPct(ret20)],
    ["RSI (14)", isFiniteNumber(lastRsi) ? formatNumber(lastRsi, 1) : "—"],
    ["ATR % (14)", isFiniteNumber(atrPct) ? `${formatNumber(atrPct, 2)}%` : "—"],
  ].map(([k, v]) => `<div class="quant-metric"><span>${k}</span><strong>${v}</strong></div>`).join("");
}

function renderQuantEvents() {
  const evList = $("#quant-event-list");
  const evBar = $("#chart-events");
  const ticker = state.selected?.ticker;
  const matched = (state.news || []).filter((n) => {
    const t = String(n.ticker || n.symbol || "").toUpperCase();
    return ticker && t === ticker.toUpperCase();
  }).slice(0, 6);
  const html = matched.length
    ? matched.map((n) => `<div class="quant-ev-row"><small>${escapeHtml(String(n.date || n.published_at || "").slice(0, 10))}</small><span>${escapeHtml(n.title || n.headline || "")}</span></div>`).join("")
    : `<div class="quant-ev-empty">Brak świeżych zdarzeń ESPI/wiadomości dla ${escapeHtml(ticker || "instrumentu")}.</div>`;
  if (evList) evList.innerHTML = html;
  if (evBar) {
    evBar.hidden = !state.showEvents;
    if (state.showEvents) evBar.innerHTML = html;
  }
}

function quantResponse(question) {
  const q = String(question || "").toLowerCase();
  const bars = state.displayBars || [];
  if (!state.selected || bars.length < 20) {
    return "Wybierz instrument z co najmniej 20 świecami OHLCV, aby uruchomić analizę deterministyczną.";
  }

  const ticker = state.selected.ticker;
  const closes = bars.map((b) => Number(b.close));
  const volumes = bars.map((b) => Number(b.volume || 0));
  const last = bars[bars.length - 1];
  const lastClose = Number(last.close);

  const lastValid = (arr) => (Array.isArray(arr) ? [...arr].reverse().find(isFiniteNumber) : null);
  const e20 = lastValid(ema(closes, 20));
  const e50 = lastValid(ema(closes, 50));
  const s200 = lastValid(sma(closes, 200));
  const r14 = lastValid(rsi(closes, 14));
  const atr14 = lastValid(atr(bars, 14));
  const atrPct = isFiniteNumber(atr14) && lastClose > 0 ? (atr14 / lastClose) * 100 : null;

  const recentVols = volumes.slice(-21, -1).filter((v) => v > 0);
  const avgVol20 = recentVols.length ? recentVols.reduce((a, b) => a + b, 0) / recentVols.length : null;
  const rvol = avgVol20 && last.volume > 0 ? last.volume / avgVol20 : null;

  const ret20 = closes.length > 20 ? ((lastClose / closes[closes.length - 21]) - 1) * 100 : null;
  const ret63 = closes.length > 63 ? ((lastClose / closes[closes.length - 64]) - 1) * 100 : null;

  let adxVal = null;
  try {
    const adxOut = adx(bars, 14);
    adxVal = lastValid(adxOut?.adx || adxOut);
  } catch { /* ignore */ }

  let stDir = null;
  try {
    const stOut = supertrend(bars, 10, 3);
    const dirs = stOut?.direction || stOut?.dir || [];
    stDir = dirs.length ? dirs[dirs.length - 1] : null;
  } catch { /* ignore */ }

  let srLevels = { supports: [], resistances: [] };
  try {
    const sr = findSupportResistance(bars) || {};
    srLevels = {
      supports: (sr.supports || sr.support || []).filter(isFiniteNumber).slice(-2),
      resistances: (sr.resistances || sr.resistance || []).filter(isFiniteNumber).slice(0, 2),
    };
  } catch { /* ignore */ }

  const regime = isFiniteNumber(e20) && isFiniteNumber(e50)
    ? (lastClose > e20 && e20 > e50 && (!isFiniteNumber(s200) || lastClose > s200)
      ? "silny trend wzrostowy (kurs > EMA20 > EMA50)"
      : lastClose < e20 && e20 < e50 && (!isFiniteNumber(s200) || lastClose < s200)
        ? "silny trend spadkowy (kurs < EMA20 < EMA50)"
        : "konsolidacja / układ przejściowy")
    : "brak pełnych średnich";

  const rsiDesc = isFiniteNumber(r14)
    ? `${formatNumber(r14, 1)} (${r14 >= 70 ? "strefa wykupienia" : r14 >= 55 ? "zdrowy impet wzrostowy" : r14 <= 30 ? "strefa wyprzedania" : "strefa neutralna"})`
    : "—";

  // 1. Churn / Momentum / Wolumen
  if (q.includes("churn") || q.includes("momentum") || q.includes("wolumen") || q.includes("rvol")) {
    const skipGaps = Boolean($("#churn-skip-gaps")?.checked);
    const skipExpiry = Boolean($("#churn-skip-expiry")?.checked);
    let churnNote = "brak danych wolumenowych do Wyckoff Churn.";
    try {
      const ch = wyckoffChurn(bars, { skipGaps, skipExpiry });
      const hits = Array.isArray(ch?.events || ch) ? (ch.events || ch) : [];
      const recent = hits.slice(-3).map((e) => e.time || e.date).filter(Boolean);
      churnNote = hits.length
        ? `wykryto ${hits.length} sesji Wyckoff Churn (wysoki wolumen przy wąskim korpusie); ostatnie: ${recent.join(", ") || "w historii"}.`
        : "brak świeżych sygnałów Wyckoff Churn w aktualnym oknie.";
    } catch { /* ignore */ }
    return [
      `[${ticker} · Momentum & Wolumen]`,
      `RVOL (wolumen vs 20D): ${isFiniteNumber(rvol) ? `${formatNumber(rvol, 2)}×${rvol >= 1.5 ? " (podwyższona aktywność)" : " (w normie)"}` : "brak wolumenu"}.`,
      `RSI(14): ${rsiDesc}. Zwrot 20D: ${formatSignedPct(ret20)}, 63D: ${formatSignedPct(ret63)}.`,
      `Wyckoff Churn: ${churnNote}`,
    ].join(" ");
  }

  // 2. Breakdown -> Reclaim
  if (q.includes("replay") || q.includes("breakdown") || q.includes("reclaim")) {
    try {
      const rep = breakdownReplay(bars);
      const events = rep?.events || rep?.reclaims || (Array.isArray(rep) ? rep : []);
      if (!events.length) return `[${ticker} · Breakdown → Reclaim] Brak wyraźnych fałszywych wybić dołem z szybkim powrotem ponad wsparcie w widocznym zakresie.`;
      const lastEv = events[events.length - 1];
      return `[${ticker} · Breakdown → Reclaim] Zidentyfikowano ${events.length} zdarzeń w zakresie. Ostatnie: ${lastEv?.time || lastEv?.date || "niedawno"}${isFiniteNumber(lastEv?.return5d) ? `, zmiana +5 sesji: ${formatSignedPct(lastEv.return5d)}` : ""}.`;
    } catch {
      return `[${ticker} · Breakdown → Reclaim] Zbyt krótka historia do pełnego replayu struktury.`;
    }
  }

  // 3. Dopasowanie 9 swiec
  if (q.includes("pattern") || q.includes("dopasow") || q.includes("9 świec") || q.includes("analog")) {
    try {
      const pm = pricePatternMatch(bars);
      const matches = pm?.matches || pm?.topMatches || [];
      if (!matches.length) return `[${ticker} · Analogie 9 świec] Zbyt mało historii do wyszukania niepokrywających się analogii.`;
      const avgFwd = isFiniteNumber(pm?.avgForwardReturn)
        ? formatSignedPct(pm.avgForwardReturn)
        : formatSignedPct(matches.reduce((s, m) => s + Number(m.forwardReturn || 0), 0) / matches.length);
      return `[${ticker} · Analogie 9 świec] Znaleziono ${matches.length} najbliższe historyczne sekwencje (korelacja kształtu bez patrzenia w przyszłość). Średni ruch po 10 sesjach w analogiach: ${avgFwd}. Uwaga: podobieństwo historyczne nie jest gwarancją powtórzenia ruchu.`;
    } catch {
      return `[${ticker} · Analogie 9 świec] Niewystarczająca liczba świec do dopasowania wzorca.`;
    }
  }

  // 4. ARIMA vs naiwny
  if (q.includes("arima") || q.includes("naiwn")) {
    try {
      const fc = arimaForecast(bars);
      const u = fc?.theilU ?? fc?.theil_u;
      const dir = isFiniteNumber(fc?.nextReturnPct) ? formatSignedPct(fc.nextReturnPct) : "neutralny";
      return `[${ticker} · ARIMA(1,1,0) vs model naiwny] Szacunek kroczący: ${dir}${isFiniteNumber(u) ? `, Theil U = ${formatNumber(u, 3)} (${u < 1 ? "lekka przewaga nad błądzeniem losowym w próbie" : "brak przewagi nad modelem naiwnym — rynek bliski błądzeniu losowemu"})` : ""}. Otwórz panel Analizy → ARIMA Fan, aby zobaczyć pełny stożek 80%/95%.`;
    } catch {
      return `[${ticker} · ARIMA] Za krótki szereg zamknięć do estymacji ARIMA(1,1,0).`;
    }
  }

  // 5. Poziomy S/R, Fibo i Stop ATR
  if (q.includes("ryzyk") || q.includes("stop") || q.includes("fibo") || q.includes("wsparc") || q.includes("opór") || q.includes("cel")) {
    const stopDay = isFiniteNumber(atr14) ? lastClose - 1.5 * atr14 : null;
    const stopSwing = isFiniteNumber(atr14) ? lastClose - 2.0 * atr14 : null;
    const target2R = isFiniteNumber(atr14) ? lastClose + 4.0 * atr14 : null;
    const fib = computeAutoFiboBounds();
    const fibTxt = fib
      ? (() => {
        const f382 = fib.anchorUp ? fib.high - (fib.high - fib.low) * 0.382 : fib.low + (fib.high - fib.low) * 0.382;
        const f618 = fib.anchorUp ? fib.high - (fib.high - fib.low) * 0.618 : fib.low + (fib.high - fib.low) * 0.618;
        return `Fibo 38,2%–61,8%: ${formatPrice(Math.min(f382, f618))} – ${formatPrice(Math.max(f382, f618))}.`;
      })()
      : "";
    const srTxt = (srLevels.supports.length || srLevels.resistances.length)
      ? `Wsparcia: ${srLevels.supports.map((v) => formatPrice(v)).join(", ") || "—"} | Opory: ${srLevels.resistances.map((v) => formatPrice(v)).join(", ") || "—"}.`
      : "";
    return [
      `[${ticker} · Zmienność & Plan Ryzyka (Long)]`,
      `ATR(14) = ${formatPrice(atr14)} (${isFiniteNumber(atrPct) ? `${formatNumber(atrPct, 2)}%` : "—"} dziennie).`,
      isFiniteNumber(stopSwing) ? `Stop 1,5×ATR (krótki): ${formatPrice(stopDay)} | Stop 2×ATR (swing): ${formatPrice(stopSwing)} | Cel 2R (dla 2×ATR): ${formatPrice(target2R)}.` : "",
      srTxt,
      fibTxt,
    ].filter(Boolean).join(" ");
  }

  // 6. Domyslny pelny raport wykresu / trend i struktura
  const stLabel = stDir === 1 ? "zielony (wzrostowy)" : stDir === -1 ? "czerwony (spadkowy)" : "brak";
  const sma200Txt = isFiniteNumber(s200)
    ? `Odchylenie od SMA200: ${formatSignedPct(((lastClose / s200) - 1) * 100)}.`
    : "";
  const adxTxt = isFiniteNumber(adxVal)
    ? `ADX(14) = ${formatNumber(adxVal, 1)} (${adxVal >= 25 ? "wyraźny trend" : adxVal >= 20 ? "rodzący się trend" : "brak silnego trendu"}).`
    : "";
  const activeNames = (state.computedIndicators || []).map(({ item }) => item.title).slice(0, 4).join(", ");
  return [
    `[${ticker} · Raport deterministyczny]`,
    `Kurs: ${formatPrice(lastClose)} · Reżim: ${regime}.`,
    `SuperTrend(10,3): ${stLabel}. ${adxTxt} ${sma200Txt}`,
    `RSI(14): ${rsiDesc}. ATR%: ${isFiniteNumber(atrPct) ? `${formatNumber(atrPct, 2)}%` : "—"}. RVOL: ${isFiniteNumber(rvol) ? `${formatNumber(rvol, 2)}×` : "—"}.`,
    activeNames ? `Aktywne wskaźniki: ${activeNames}.` : "",
  ].filter(Boolean).join(" ");
}

function renderSensitivity() {
  const sum = $("#sensitivity-summary");
  const surf = $("#sensitivity-surface");
  const tbl = $("#sensitivity-table");
  const bars = state.displayBars || [];
  if (!bars.length) return;
  const mode = $("#sensitivity-mode")?.value || "sma";
  const win = Math.min(bars.length - 2, Math.max(30, Number($("#sensitivity-window")?.value) || 120));
  if (surf) surf.hidden = Boolean(state.sensitivityTable);
  if (tbl) tbl.hidden = !state.sensitivityTable;

  const closes = bars.map((b) => b.close);
  const startIdx = Math.max(1, bars.length - win - 1);
  const fastAxis = mode === "supertrend"
    ? [5, 7, 9, 10, 12, 14, 16, 18, 20, 24]
    : [5, 8, 10, 12, 15, 18, 20, 25, 30, 35];
  const slowAxis = mode === "supertrend"
    ? [1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0]
    : [20, 30, 40, 50, 60, 75, 90, 110, 130, 150];

  const smaArr = (p) => {
    const out = new Array(closes.length).fill(null);
    let s = 0;
    for (let i = 0; i < closes.length; i += 1) {
      s += closes[i];
      if (i >= p) s -= closes[i - p];
      if (i >= p - 1) out[i] = s / p;
    }
    return out;
  };

  const zMatrix = [];
  let best = { score: -Infinity, fast: fastAxis[0], slow: slowAxis[0] };

  for (let yi = 0; yi < slowAxis.length; yi += 1) {
    const slowVal = slowAxis[yi];
    const row = [];
    for (let xi = 0; xi < fastAxis.length; xi += 1) {
      const fastVal = fastAxis[xi];
      let cum = 0;
      let count = 0;
      if (mode === "supertrend") {
        const st = computeProSuperTrend(bars, fastVal, slowVal);
        const byT = new Map(st.line.map((pt) => [pt.time, pt.color === "#14b89a" ? 1 : -1]));
        for (let i = startIdx; i < bars.length - 1; i += 1) {
          const sig = byT.get(bars[i].time) || 0;
          const ret = (bars[i + 1].close / bars[i].close - 1) * 100;
          if (sig === 1) cum += ret;
          count += 1;
        }
      } else if (fastVal < slowVal) {
        const fArr = smaArr(fastVal);
        const sArr = smaArr(slowVal);
        for (let i = startIdx; i < bars.length - 1; i += 1) {
          if (fArr[i] != null && sArr[i] != null && fArr[i] > sArr[i]) {
            cum += (bars[i + 1].close / bars[i].close - 1) * 100;
          }
          count += 1;
        }
      }
      const val = count > 0 ? Math.round(cum * 100) / 100 : 0;
      row.push(val);
      if (val > best.score) best = { score: val, fast: fastVal, slow: slowVal };
    }
    zMatrix.push(row);
  }

  if (sum) {
    const pairLabel = mode === "supertrend"
      ? `ATR(${best.fast}) × ${best.slow}`
      : `SMA(${best.fast}) × SMA(${best.slow})`;
    sum.textContent = `Okno ${win} sesji · Najlepsza strefa w próbie: ${pairLabel} (${best.score >= 0 ? "+" : ""}${best.score.toFixed(2)}%). Wartość poglądowa in-sample.`;
  }

  if (tbl) {
    tbl.innerHTML = `<table class="quant-matrix-table"><thead><tr><th>${mode === "supertrend" ? "Mnożnik \ ATR" : "Slow \ Fast"}</th>`
      + fastAxis.map((f) => `<th>${f}</th>`).join("") + `</tr></thead><tbody>`
      + slowAxis.map((s, yi) => `<tr><th>${s}</th>` + zMatrix[yi].map((v) =>
          `<td style="color:${v >= 0 ? "#14b89a" : "#f4506a"}">${v >= 0 ? "+" : ""}${v.toFixed(1)}%</td>`
        ).join("") + `</tr>`).join("") + `</tbody></table>`;
  }

  if (surf && !state.sensitivityTable && window.Plotly) {
    window.Plotly.newPlot(
      surf,
      [{
        type: "surface",
        x: fastAxis,
        y: slowAxis,
        z: zMatrix,
        colorscale: [
          [0, "#7f1d1d"],
          [0.35, "#f4506a"],
          [0.5, "#1f2937"],
          [0.72, "#c9a86a"],
          [1, "#14b89a"],
        ],
        colorbar: { title: "Zwrot %", tickfont: { color: "#9aa4b5" }, titlefont: { color: "#d5dae5" } },
      }],
      {
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
        title: { text: `${state.selected?.name || ""} (${state.selected?.ticker || "GPW"}) — 3D Parameter Sensitivity`, font: { color: "#f4f6f9", size: 13 }, x: 0.02 },
        hoverlabel: PLOTLY_DARK_HOVER,
        margin: { l: 0, r: 0, t: 36, b: 10 },
        height: 460,
        scene: {
          bgcolor: "#0b0e14",
          xaxis: { title: mode === "supertrend" ? "Okres ATR" : "Fast SMA", gridcolor: "#1d2330", color: "#9aa4b5" },
          yaxis: { title: mode === "supertrend" ? "Mnożnik" : "Slow SMA", gridcolor: "#1d2330", color: "#9aa4b5" },
          zaxis: { title: "Skum. zwrot %", gridcolor: "#1d2330", color: "#9aa4b5" },
        },
      },
      { responsive: true, displaylogo: false },
    );
  }
}

async function fetchStockBarsCached(tkr) {
  window.__hetmanCorrBarsCache = window.__hetmanCorrBarsCache || {};
  const key = String(tkr || "").toUpperCase();
  if (window.__hetmanCorrBarsCache[key]) return window.__hetmanCorrBarsCache[key];
  try {
    const resp = await fetch(`data/stocks/${encodeURIComponent(key)}.json`);
    if (!resp.ok) return null;
    const data = await resp.json();
    const raw = data.history || data.bars || data.ohlc || [];
    const norm = raw
      .map((b) => ({ time: b.trade_date || b.date || b.time, close: Number(b.close) }))
      .filter((b) => b.time && Number.isFinite(b.close) && b.close > 0);
    window.__hetmanCorrBarsCache[key] = norm;
    return norm;
  } catch (_err) {
    return null;
  }
}

function renderHeatmapsAndForecast(activeFocus = null) {
  const root = $("#heatmap-view");
  if (!root || !window.Plotly) return;
  const bars = state.rawBars?.length ? state.rawBars : (state.displayBars || []);
  if (!bars.length) return;

  const ticker = state.selected?.ticker || "GPW";
  const name = state.selected?.name || ticker;

  const findPlot = (focusKey, fallbackSel) => {
    const sec = root.querySelector(`section[data-lab-focus="${focusKey}"]`);
    return sec?.querySelector(".chart-analytic-plot") || (fallbackSel ? $(fallbackSel) : null);
  };

  // 1. HEATMAPA ZWROTOW MIESIECZNYCH & SEZONOWOSC GPW
  const hmPlot = $("#returns-heatmap") || findPlot("monthly-heatmap", "#monthly-heatmap-plot");
  if (hmPlot && !hmPlot.closest("section")?.hidden) {
    const monthsPl = ["Sty", "Lut", "Mar", "Kwi", "Maj", "Cze", "Lip", "Sie", "Wrz", "Paź", "Lis", "Gru"];
    const monthEndClose = new Map();
    for (const b of bars) {
      const ym = String(b.time || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym) && Number.isFinite(b.close) && b.close > 0) {
        monthEndClose.set(ym, b.close);
      }
    }
    const sortedYm = [...monthEndClose.keys()].sort();
    const years = [...new Set(sortedYm.map((ym) => ym.slice(0, 4)))].sort();
    const grid = years.map(() => new Array(12).fill(null));
    const colSums = new Array(12).fill(0);
    const colCnts = new Array(12).fill(0);

    for (let i = 1; i < sortedYm.length; i += 1) {
      const prevC = monthEndClose.get(sortedYm[i - 1]);
      const currC = monthEndClose.get(sortedYm[i]);
      const yr = sortedYm[i].slice(0, 4);
      const mo = Number(sortedYm[i].slice(5, 7)) - 1;
      const yi = years.indexOf(yr);
      if (yi >= 0 && mo >= 0 && mo < 12 && prevC > 0) {
        const ret = Math.round(((currC / prevC) - 1) * 1000) / 10;
        grid[yi][mo] = ret;
        colSums[mo] += ret;
        colCnts[mo] += 1;
      }
    }
    const avgRow = colSums.map((s, m) => (colCnts[m] > 0 ? Math.round((s / colCnts[m]) * 10) / 10 : null));
    const yLabels = [...years, "Średnia"];
    const zAll = [...grid, avgRow];
    const txtAll = zAll.map((row) => row.map((v) => (v == null ? "" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`)));

    window.Plotly.newPlot(
      hmPlot,
      [{
        type: "heatmap",
        x: monthsPl,
        y: yLabels,
        z: zAll,
        text: txtAll,
        texttemplate: "%{text}",
        textfont: { color: "#f8fafc", size: 12 },
        colorscale: [[0, "#991b1b"], [0.35, "#f4506a"], [0.5, "#151a24"], [0.7, "#0f766e"], [1, "#14b89a"]],
        zmid: 0,
        xgap: 3,
        ygap: 3,
        colorbar: { title: "Zwrot %", tickfont: { color: "#9aa4b5" }, titlefont: { color: "#d5dae5" } },
        hovertemplate: `<b>${name} (${ticker})</b><br>Okres: %{x} %{y}<br>Stopa zwrotu: %{text}<extra></extra>`,
      }],
      {
        title: { text: `${name} (${ticker}) — Heatmapa zwrotów miesięcznych i sezonowość`, font: { color: "#f4f6f9", size: 14 }, x: 0.02 },
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 12 },
        hoverlabel: PLOTLY_DARK_HOVER,
        margin: { l: 74, r: 24, t: 46, b: 36 },
        height: 440,
        xaxis: { side: "top", color: "#cbd5e1" },
        yaxis: { autorange: "reversed", color: "#cbd5e1" },
      },
      { responsive: true, displaylogo: false },
    );
  }


  // 1B. SEZONOWOSC DNI TYGODNIA (#weekday-heatmap: Pon..Pt)
  const wdPlot = $("#weekday-heatmap");
  if (wdPlot && !wdPlot.closest("section")?.hidden) {
    const daysPl = ["Pon", "Wt", "Śr", "Czw", "Pt"];
    const sums = [0, 0, 0, 0, 0];
    const wins = [0, 0, 0, 0, 0];
    const cnts = [0, 0, 0, 0, 0];
    for (let i = 1; i < bars.length; i += 1) {
      const prev = bars[i - 1].close;
      const curr = bars[i].close;
      if (!(prev > 0 && curr > 0)) continue;
      const dt = new Date(bars[i].time);
      const dow = dt.getDay(); // 1=Mon..5=Fri
      if (dow < 1 || dow > 5) continue;
      const r = ((curr / prev) - 1) * 100;
      sums[dow - 1] += r;
      if (r > 0) wins[dow - 1] += 1;
      cnts[dow - 1] += 1;
    }
    const avgRet = sums.map((s, i) => (cnts[i] ? Math.round((s / cnts[i]) * 1000) / 1000 : 0));
    const winPct = wins.map((w, i) => (cnts[i] ? Math.round((w / cnts[i]) * 1000) / 10 : 0));
    window.Plotly.newPlot(
      wdPlot,
      [{
        type: "bar",
        x: daysPl,
        y: avgRet,
        text: avgRet.map((v, i) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}% (${winPct[i]}%↑)`),
        textposition: "outside",
        textfont: { color: "#cbd5e1", size: 11 },
        marker: { color: avgRet.map((v) => (v >= 0 ? "#14b89a" : "#f4506a")) },
        hovertemplate: `<b>${name} (${ticker}) · %{x}</b><br>Średni zwrot dzienny: %{y:+.3f}%<br>Szczegóły: %{text}<extra></extra>`,
      }],
      {
        title: { text: `${name} (${ticker}) — Sezonowość dni tygodnia (średni zwrot dzienny i % sesji wzrostowych)`, font: { color: "#f4f6f9", size: 13 }, x: 0.02 },
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
        hoverlabel: PLOTLY_DARK_HOVER,
        margin: { l: 54, r: 20, t: 44, b: 34 },
        height: 300,
        xaxis: { color: "#cbd5e1" },
        yaxis: { title: "Śr. zwrot %", gridcolor: "#1d2330", color: "#9aa4b5", zerolinecolor: "#334155" },
      },
      { responsive: true, displaylogo: false },
    );
  }

  // 2. ARIMA(1,1,0) FORECAST FAN
  const fcPlot = findPlot("arima-fan", "#forecast-plot");
  if (fcPlot && !fcPlot.closest("section")?.hidden) {
    const hist = bars.slice(-90);
    const logRets = [];
    for (let i = 1; i < hist.length; i += 1) {
      if (hist[i - 1].close > 0 && hist[i].close > 0) {
        logRets.push(Math.log(hist[i].close / hist[i - 1].close));
      }
    }
    const mean = logRets.reduce((a, b) => a + b, 0) / Math.max(1, logRets.length);
    let num = 0, den = 0;
    for (let i = 1; i < logRets.length; i += 1) {
      num += (logRets[i] - mean) * (logRets[i - 1] - mean);
      den += (logRets[i - 1] - mean) ** 2;
    }
    const phi = den > 0 ? Math.max(-0.5, Math.min(0.5, num / den)) : 0;
    const resid = logRets.slice(1).map((r, i) => r - (mean + phi * (logRets[i] - mean)));
    const sigma = Math.sqrt(resid.reduce((a, b) => a + b * b, 0) / Math.max(1, resid.length));

    const lastBar = hist.at(-1);
    const lastDate = new Date(lastBar.time);
    const horizon = 20;
    const fDates = [lastBar.time];
    const fMean = [lastBar.close];
    const fHi80 = [lastBar.close], fLo80 = [lastBar.close];
    const fHi95 = [lastBar.close], fLo95 = [lastBar.close];

    let curLog = Math.log(lastBar.close);
    let curRet = logRets.at(-1) || mean;
    const d = new Date(lastDate);
    for (let h = 1; h <= horizon; h += 1) {
      do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
      curRet = mean + phi * (curRet - mean);
      curLog += curRet;
      const sdH = sigma * Math.sqrt(h);
      fDates.push(d.toISOString().slice(0, 10));
      fMean.push(Math.round(Math.exp(curLog) * 100) / 100);
      fHi80.push(Math.round(Math.exp(curLog + 1.2816 * sdH) * 100) / 100);
      fLo80.push(Math.round(Math.exp(curLog - 1.2816 * sdH) * 100) / 100);
      fHi95.push(Math.round(Math.exp(curLog + 1.96 * sdH) * 100) / 100);
      fLo95.push(Math.round(Math.exp(curLog - 1.96 * sdH) * 100) / 100);
    }

    const sumEl = $("#forecast-summary");
    if (sumEl) {
      sumEl.textContent = `${name} (${ticker}) · Horyzont 20 sesji · Mediana: ${fMean.at(-1).toFixed(2)} zł | Przedział 80%: ${fLo80.at(-1).toFixed(2)} – ${fHi80.at(-1).toFixed(2)} zł | Dzienna zmienność σ = ${(sigma * 100).toFixed(2)}%.`;
    }

    window.Plotly.newPlot(
      fcPlot,
      [
        { x: fDates, y: fHi95, mode: "lines", line: { width: 0 }, showlegend: false, hoverinfo: "skip" },
        { x: fDates, y: fLo95, mode: "lines", fill: "tonexty", fillcolor: "rgba(201,168,106,0.12)", line: { width: 0 }, name: "Przedział 95%", hovertemplate: "Dolne 95%: %{y:.2f} zł<extra></extra>" },
        { x: fDates, y: fHi80, mode: "lines", line: { width: 0 }, showlegend: false, hoverinfo: "skip" },
        { x: fDates, y: fLo80, mode: "lines", fill: "tonexty", fillcolor: "rgba(20,184,154,0.20)", line: { width: 0 }, name: "Przedział 80%", hovertemplate: "Dolne 80%: %{y:.2f} zł<extra></extra>" },
        { x: hist.map((b) => b.time), y: hist.map((b) => b.close), mode: "lines", name: `${ticker} (historia)`, line: { color: "#e2e8f0", width: 2 }, hovertemplate: "%{x}<br>Kurs: %{y:.2f} zł<extra></extra>" },
        { x: fDates, y: fMean, mode: "lines", name: "Ścieżka ARIMA(1,1,0)", line: { color: "#c9a86a", width: 2.2, dash: "dash" }, hovertemplate: "%{x}<br>Prognoza: %{y:.2f} zł<extra></extra>" },
      ],
      {
        title: { text: `${name} (${ticker}) — ARIMA(1,1,0) Forecast Fan (20 sesji)`, font: { color: "#f4f6f9", size: 14 }, x: 0.02 },
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
        hoverlabel: PLOTLY_DARK_HOVER,
        legend: { orientation: "h", y: 1.06, x: 0.02 },
        margin: { l: 58, r: 22, t: 54, b: 36 },
        height: 440,
        xaxis: { gridcolor: "#1d2330", color: "#9aa4b5" },
        yaxis: { title: "Kurs (PLN)", gridcolor: "#1d2330", color: "#9aa4b5" },
      },
      { responsive: true, displaylogo: false },
    );
  }

  // 3. PODOBNE WZORCE CENOWE
  const pmPlot = findPlot("pattern-match", "#pattern-match-plot");
  if (pmPlot && !pmPlot.closest("section")?.hidden && bars.length > 60) {
    const win = 20, fwd = 10;
    const cur = bars.slice(-win).map((b) => b.close);
    const norm = (arr) => { const b0 = arr[0] || 1; return arr.map((v) => (v / b0) * 100); };
    const corr = (a, b) => {
      const n = a.length;
      const ma = a.reduce((s, x) => s + x, 0) / n;
      const mb = b.reduce((s, x) => s + x, 0) / n;
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < n; i += 1) {
        const xa = a[i] - ma, xb = b[i] - mb;
        num += xa * xb; da += xa * xa; db += xb * xb;
      }
      return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
    };

    const curN = norm(cur);
    const cands = [];
    for (let i = 0; i <= bars.length - win * 2 - fwd; i += 5) {
      const seg = bars.slice(i, i + win).map((b) => b.close);
      const r = corr(curN, norm(seg));
      if (Number.isFinite(r)) cands.push({ idx: i, r, date: bars[i].time });
    }
    cands.sort((a, b) => b.r - a.r);
    const top3 = cands.slice(0, 3);
    const xCur = Array.from({ length: win }, (_, i) => i - win + 1);
    const xAll = Array.from({ length: win + fwd }, (_, i) => i - win + 1);
    const palette = ["#14b89a", "#38bdf8", "#a78bfa"];

    window.Plotly.newPlot(
      pmPlot,
      [
        ...top3.map((m, k) => ({
          x: xAll,
          y: norm(bars.slice(m.idx, m.idx + win + fwd).map((b) => b.close)),
          mode: "lines",
          name: `Analog ${m.date} (r=${m.r.toFixed(2)})`,
          line: { color: palette[k], width: 1.7, dash: "dot" },
          hovertemplate: `Analog ${m.date}<br>Dzień: %{x}<br>Indeks: %{y:.1f}<extra></extra>`,
        })),
        {
          x: xCur,
          y: curN,
          mode: "lines",
          name: `Bieżące 20 sesji (${ticker})`,
          line: { color: "#c9a86a", width: 2.8 },
          hovertemplate: `${ticker} teraz<br>Dzień: %{x}<br>Indeks: %{y:.1f}<extra></extra>`,
        },
      ],
      {
        title: { text: `${name} (${ticker}) — 3 najbardziej podobne układy z historii + 10 sesji kontynuacji`, font: { color: "#f4f6f9", size: 14 }, x: 0.02 },
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
        hoverlabel: PLOTLY_DARK_HOVER,
        shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: "rgba(255,255,255,0.28)", dash: "dash" } }],
        margin: { l: 54, r: 20, t: 48, b: 36 },
        height: 440,
        xaxis: { title: "Sesje względem dziś (0 = dziś)", gridcolor: "#1d2330", color: "#9aa4b5" },
        yaxis: { title: "Baza = 100", gridcolor: "#1d2330", color: "#9aa4b5" },
      },
      { responsive: true, displaylogo: false },
    );
  }

  // 4. KORELACJE SEKTOROWE I BLUE-CHIPY GPW
  const corrPlot = findPlot("correlation-heatmap", "#correlation-heatmap-plot");
  if (corrPlot && !corrPlot.closest("section")?.hidden) {
    const peers = [...new Set([ticker.toUpperCase(), "PKN", "PKO", "KGH", "ALE", "LPP", "PZU", "CDR", "XTB"])].slice(0, 8);
    Promise.all(peers.map((t) => fetchStockBarsCached(t))).then((seriesList) => {
      const validPairs = peers
        .map((t, i) => ({ t, data: seriesList[i] }))
        .filter((p) => Array.isArray(p.data) && p.data.length > 40);
      if (validPairs.length < 2) return;

      const retMaps = validPairs.map(({ t, data }) => {
        const m = new Map();
        const sl = data.slice(-140);
        for (let i = 1; i < sl.length; i += 1) m.set(sl[i].time, (sl[i].close / sl[i - 1].close) - 1);
        return { t, m };
      });

      const n = retMaps.length;
      const mat = Array.from({ length: n }, () => new Array(n).fill(1));
      for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
          const xs = [], ys = [];
          for (const [dt, v] of retMaps[i].m.entries()) {
            if (retMaps[j].m.has(dt)) { xs.push(v); ys.push(retMaps[j].m.get(dt)); }
          }
          let r = 0;
          if (xs.length >= 15) {
            const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
            const my = ys.reduce((a, b) => a + b, 0) / ys.length;
            let num = 0, dx = 0, dy = 0;
            for (let k = 0; k < xs.length; k += 1) {
              const a = xs[k] - mx, b = ys[k] - my;
              num += a * b; dx += a * a; dy += b * b;
            }
            r = dx > 0 && dy > 0 ? Math.round((num / Math.sqrt(dx * dy)) * 100) / 100 : 0;
          }
          mat[i][j] = r;
          mat[j][i] = r;
        }
      }

      const labels = retMaps.map((x) => x.t);
      window.Plotly.newPlot(
        corrPlot,
        [{
          type: "heatmap",
          x: labels,
          y: labels,
          z: mat,
          zmin: -1,
          zmax: 1,
          text: mat.map((row) => row.map((v) => v.toFixed(2))),
          texttemplate: "%{text}",
          textfont: { color: "#f8fafc", size: 12 },
          colorscale: [[0, "#f4506a"], [0.5, "#141923"], [1, "#14b89a"]],
          xgap: 3,
          ygap: 3,
          colorbar: { title: "Pearson r", tickfont: { color: "#9aa4b5" }, titlefont: { color: "#d5dae5" } },
          hovertemplate: "<b>%{y} × %{x}</b><br>Korelacja zwrotów (120D): %{z:.2f}<extra></extra>",
        }],
        {
          title: { text: `Macierz korelacji dziennych zwrotów GPW · aktywna: ${name} (${ticker})`, font: { color: "#f4f6f9", size: 14 }, x: 0.02 },
          paper_bgcolor: "#0b0e14",
          plot_bgcolor: "#0b0e14",
          font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 12 },
          hoverlabel: PLOTLY_DARK_HOVER,
          margin: { l: 64, r: 24, t: 46, b: 36 },
          height: 460,
          xaxis: { side: "top", color: "#cbd5e1" },
          yaxis: { autorange: "reversed", color: "#cbd5e1" },
        },
        { responsive: true, displaylogo: false },
      );
    });
  }
}

const PLOTLY_DARK_HOVER = {
  bgcolor: "#141923",
  bordercolor: "#c9a86a",
  font: { color: "#f4f6f9", family: "Inter, system-ui, sans-serif", size: 12 },
  align: "left",
};

async function loadGpwStocksFor3D() {
  if (window.__hetmanStocks3DCache) return window.__hetmanStocks3DCache;
  const rel = "data/stocks_bundle.json";
  if (rel) {
    try {
      const resp = await fetch(rel);
      if (resp.ok) {
        const data = await resp.json();
        const arr = Array.isArray(data?.companies) ? data.companies : (Array.isArray(data) ? data : []);
        if (arr.length) {
          window.__hetmanStocks3DCache = arr;
          return arr;
        }
      }
    } catch (_err) {}
  }
  const fromRecords = [...(state.records?.values?.() || [])].filter((r) => r && r.kind === "stocks");
  window.__hetmanStocks3DCache = fromRecords;
  return fromRecords;
}

function render3DProfiles(activeFocus = null) {
  const root = $("#profile-3d-view");
  if (!root || !window.Plotly) return;
  const bars = state.rawBars?.length ? state.rawBars : (state.displayBars || []);
  if (!bars.length) return;

  const ticker = state.selected?.ticker || "GPW";
  const name = state.selected?.name || ticker;
  const plots = [...root.querySelectorAll(".chart-analytic-plot")];
  const volPlot = plots[0] || null;
  const terrainPlot = plots[1] || null;
  const cloudPlot = plots[2] || null;

  const focusOrder = ["volume-surface-3d", "momentum-terrain-3d", "market-cloud-3d"];
  const subSections = [...root.querySelectorAll(":scope > section")];
  if (subSections.length === 3 && activeFocus && focusOrder.includes(activeFocus)) {
    subSections.forEach((sec, idx) => {
      sec.hidden = focusOrder[idx] !== activeFocus;
    });
  } else {
    const showAll = !activeFocus || !focusOrder.includes(activeFocus);
    plots.forEach((pEl, idx) => {
      const visible = showAll || focusOrder[idx] === activeFocus;
      pEl.hidden = !visible;
      let prev = pEl.previousElementSibling;
      let steps = 0;
      while (prev && !prev.classList.contains("chart-analytic-plot") && steps < 3) {
        prev.hidden = !visible;
        if (prev.tagName === "H2" || prev.tagName === "H3") break;
        prev = prev.previousElementSibling;
        steps += 1;
      }
    });
  }

  const baseScene = (xT, yT, zT) => ({
    bgcolor: "#0b0e14",
    camera: { eye: { x: 1.55, y: 1.45, z: 1.05 } },
    xaxis: { title: { text: xT, font: { color: "#c9a86a", size: 11 } }, gridcolor: "#1d2330", color: "#9aa4b5", zerolinecolor: "#2a3142" },
    yaxis: { title: { text: yT, font: { color: "#c9a86a", size: 11 } }, gridcolor: "#1d2330", color: "#9aa4b5", zerolinecolor: "#2a3142" },
    zaxis: { title: { text: zT, font: { color: "#c9a86a", size: 11 } }, gridcolor: "#1d2330", color: "#9aa4b5", zerolinecolor: "#2a3142" },
  });

  // 1. PROFIL WOLUMENU W CZASIE 3D
  if (volPlot && !volPlot.hidden) {
    const slice = bars.slice(-120);
    const nTime = Math.min(12, Math.max(4, Math.floor(slice.length / 8)));
    const nPrice = 18;
    const minP = Math.min(...slice.map((b) => b.low));
    const maxP = Math.max(...slice.map((b) => b.high));
    const pStep = Math.max(1e-6, (maxP - minP) / nPrice);
    const tChunk = Math.max(1, Math.floor(slice.length / nTime));

    const xDates = [];
    const yPrices = Array.from({ length: nPrice }, (_, i) => Math.round((minP + (i + 0.5) * pStep) * 100) / 100);
    const zGrid = Array.from({ length: nPrice }, () => new Array(nTime).fill(0));

    for (let ti = 0; ti < nTime; ti += 1) {
      const seg = slice.slice(ti * tChunk, ti === nTime - 1 ? slice.length : (ti + 1) * tChunk);
      xDates.push(seg[0]?.time || `T${ti + 1}`);
      for (const b of seg) {
        const vol = Math.max(0, Number(b.volume) || 0);
        if (!vol) continue;
        const bLo = Math.max(0, Math.min(nPrice - 1, Math.floor((b.low - minP) / pStep)));
        const bHi = Math.max(bLo, Math.min(nPrice - 1, Math.floor((b.high - minP) / pStep)));
        const share = vol / (bHi - bLo + 1);
        for (let pi = bLo; pi <= bHi; pi += 1) zGrid[pi][ti] += share;
      }
    }

    window.Plotly.newPlot(
      volPlot,
      [{
        type: "surface",
        x: xDates,
        y: yPrices,
        z: zGrid,
        colorscale: [[0, "#0d1320"], [0.3, "#1d4ed8"], [0.65, "#c9a86a"], [1, "#14b89a"]],
        colorbar: { title: "Wolumen", tickfont: { color: "#9aa4b5" }, titlefont: { color: "#d5dae5" } },
        hovertemplate: `<b>${name} (${ticker})</b><br>Okres: %{x}<br>Strefa ceny: %{y:.2f} zł<br>Wolumen: %{z:,.0f} szt.<extra></extra>`,
      }],
      {
        title: { text: `${name} (${ticker}) — Profil wolumenu w czasie 3D (120 sesji)`, font: { color: "#f4f6f9", size: 13 }, x: 0.02 },
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
        hoverlabel: PLOTLY_DARK_HOVER,
        margin: { l: 0, r: 0, t: 36, b: 8 },
        height: 480,
        scene: baseScene("Okres", "Cena (PLN)", "Wolumen (szt.)"),
      },
      { responsive: true, displaylogo: false },
    );
  }

  // 2. MOMENTUM TERRAIN 3D
  if (terrainPlot && !terrainPlot.hidden) {
    const horizons = [5, 10, 15, 20, 30, 45, 60];
    const maxH = 60;
    const endIdx = bars.length;
    const startIdx = Math.max(maxH, endIdx - 60);
    const xDates = [];
    for (let i = startIdx; i < endIdx; i += 1) xDates.push(bars[i].time);

    const zGrid = horizons.map((h) => {
      const row = [];
      for (let i = startIdx; i < endIdx; i += 1) {
        const prev = bars[i - h]?.close;
        const curr = bars[i]?.close;
        row.push(prev > 0 ? Math.round(((curr / prev) - 1) * 10000) / 100 : 0);
      }
      return row;
    });

    window.Plotly.newPlot(
      terrainPlot,
      [{
        type: "surface",
        x: xDates,
        y: horizons,
        z: zGrid,
        colorscale: [[0, "#991b1b"], [0.35, "#f4506a"], [0.5, "#1f2937"], [0.75, "#c9a86a"], [1, "#14b89a"]],
        cmid: 0,
        colorbar: { title: "Zwrot %", tickfont: { color: "#9aa4b5" }, titlefont: { color: "#d5dae5" } },
        hovertemplate: `<b>${name} (${ticker})</b><br>Data: %{x}<br>Horyzont: %{y} sesji<br>Stopa zwrotu: %{z:+.2f}%<extra></extra>`,
      }],
      {
        title: { text: `${name} (${ticker}) — Momentum Terrain 3D (zwroty dla okien 5–60 sesji)`, font: { color: "#f4f6f9", size: 13 }, x: 0.02 },
        paper_bgcolor: "#0b0e14",
        plot_bgcolor: "#0b0e14",
        font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
        hoverlabel: PLOTLY_DARK_HOVER,
        margin: { l: 0, r: 0, t: 36, b: 8 },
        height: 480,
        scene: baseScene("Data sesji", "Horyzont (dni)", "Zwrot (%)"),
      },
      { responsive: true, displaylogo: false },
    );
  }

  // 3. CHMURA GPW 3D
  if (cloudPlot && !cloudPlot.hidden) {
    loadGpwStocksFor3D().then((companies) => {
      const valid = companies
        .map((c) => {
          const ret = Number(c.ret_3m_pct ?? c.return_3m_pct ?? c.ret_1m_pct ?? c.return_1m_pct ?? c.change_1m_pct ?? c.change_pct ?? c.ret_1d_pct ?? 0);
          const atrPct = Number(c.atr_pct ?? c.atr_14_pct ?? c.volatility_20d_pct ?? c.volatility_pct ?? c.range_52w_pct ?? 2.5);
          const rawTurn = c.avg_turnover_20d_mln ?? c.turnover_20d_mln ?? c.turnover_mln ??
            (Number.isFinite(Number(c.avg_turnover_20d)) ? Number(c.avg_turnover_20d) / 1e6 : null) ??
            (Number.isFinite(Number(c.turnover_pln)) ? Number(c.turnover_pln) / 1e6 : null) ??
            (Number.isFinite(Number(c.volume)) && Number.isFinite(Number(c.price)) ? (Number(c.volume) * Number(c.price)) / 1e6 : 0);
          const turn = Number(rawTurn);
          return {
            ticker: String(c.ticker || ""),
            name: String(c.name || c.ticker || ""),
            sector: String(c.sector || "GPW"),
            ret,
            atrPct,
            turn,
          };
        })
        .filter((r) => r.ticker && Number.isFinite(r.ret) && Number.isFinite(r.atrPct) && Number.isFinite(r.turn) && r.turn >= 0);

      const others = valid.filter((r) => r.ticker.toUpperCase() !== ticker.toUpperCase());
      const active = valid.filter((r) => r.ticker.toUpperCase() === ticker.toUpperCase());

      const traces = [{
        type: "scatter3d",
        mode: "markers",
        name: "Spółki GPW",
        x: others.map((r) => r.ret),
        y: others.map((r) => r.atrPct),
        z: others.map((r) => Math.round(r.turn * 100) / 100),
        customdata: others.map((r) => [r.ticker, r.name, r.sector]),
        marker: {
          size: 5,
          color: others.map((r) => r.ret),
          colorscale: [[0, "#f4506a"], [0.5, "#94a3b8"], [1, "#14b89a"]],
          cmid: 0,
          opacity: 0.85,
          line: { color: "rgba(255,255,255,0.2)", width: 0.5 },
        },
        hovertemplate: "<b>%{customdata[0]} — %{customdata[1]}</b><br>Sektor: %{customdata[2]}<br>Zwrot: %{x:+.2f}%<br>ATR / Zmienność: %{y:.2f}%<br>Obrót: %{z:.2f} mln zł<extra></extra>",
      }];

      if (active.length) {
        traces.push({
          type: "scatter3d",
          mode: "markers+text",
          name: `Aktywna: ${ticker}`,
          x: active.map((r) => r.ret),
          y: active.map((r) => r.atrPct),
          z: active.map((r) => Math.round(r.turn * 100) / 100),
          text: active.map((r) => r.ticker),
          textposition: "top center",
          textfont: { color: "#facc15", size: 13 },
          customdata: active.map((r) => [r.ticker, r.name, r.sector]),
          marker: { size: 9, symbol: "diamond", color: "#facc15", line: { color: "#ffffff", width: 1.5 } },
          hovertemplate: "<b>★ %{customdata[0]} — %{customdata[1]}</b><br>Sektor: %{customdata[2]}<br>Zwrot: %{x:+.2f}%<br>ATR / Zmienność: %{y:.2f}%<br>Obrót: %{z:.2f} mln zł<extra></extra>",
        });
      }

      window.Plotly.newPlot(
        cloudPlot,
        traces,
        {
          title: { text: `Rynek GPW 3D (${valid.length} spółek) · podświetlona: ${name} (${ticker})`, font: { color: "#f4f6f9", size: 13 }, x: 0.02 },
          paper_bgcolor: "#0b0e14",
          plot_bgcolor: "#0b0e14",
          font: { color: "#cbd5e1", family: "Inter, system-ui, sans-serif", size: 11 },
          hoverlabel: PLOTLY_DARK_HOVER,
          legend: { orientation: "h", y: 1.02, x: 0.65, font: { color: "#cbd5e1" } },
          margin: { l: 0, r: 0, t: 38, b: 8 },
          height: 500,
          scene: baseScene("Zwrot (%)", "ATR / Zmienność (%)", "Obrót (mln zł)"),
        },
        { responsive: true, displaylogo: false },
      );
    });
  }
}

function refreshMainChart() {
  try {
    const _ultraDetail = { record: state.selected, bars: barsForIndicators(), interval: state.interval };
    window.__hetmanLastChartData = _ultraDetail;
    window.dispatchEvent(new CustomEvent("hetman:chart-data", { detail: _ultraDetail }));
  } catch (_err) {
    // Non-blocking sync
  }
  if (!state.selected || !state.displayBars?.length) return;
  calculateActiveIndicators();
  renderActiveIndicators();
  renderEngine();
  renderPatternSummary();
  renderQuantMetrics();
  renderQuantEvents();
  updateWatchlistQuickView();
}

async function selectInstrument(record) {
  if (!record) return;
  setLoading(true, `Ładowanie ${record.ticker}…`);
  try {
    const { bars, detail } = await loadBars(record);
    state.selected = record;
    state.rawBars = bars;
    state.selectedDetail = detail;
    state.drawings = loadDrawings();
    updateIntervalAndRange();
    updateInstrumentSummary();
    renderWatchlist();
    hideInstrumentResults();
    const popup = $("#instrument-search-popup");
    if (popup) popup.hidden = true;
    refreshMainChart();
    const url = new URL(location.href);
    url.searchParams.set("ticker", record.ticker);
    history.replaceState(null, "", url.toString());
    showStatus(`Załadowano ${record.ticker} (${bars.length} sesji).`, false, true);
  } catch (err) {
    showStatus(`Nie udało się załadować ${record.ticker}: ${errorText(err)}`, true);
  } finally {
    setLoading(false);
  }
}

function loadCustomPresets() {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESET_STORAGE_KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function populatePresetSelect() {
  const sel = $("#chart-preset");
  if (!sel) return;
  const current = sel.value;
  const builtin = Object.entries(BUILTIN_PRESETS).map(([id, p]) => `<option value="${escapeHtml(id)}">${escapeHtml(p.label)}</option>`);
  const custom = Object.entries(state.customPresets || {}).map(([id, p]) => `<option value="custom:${escapeHtml(id)}">${escapeHtml(p.label || id)} (własny)</option>`);
  sel.innerHTML = [...builtin, ...custom].join("");
  if (current && [...sel.options].some((o) => o.value === current)) sel.value = current;
}

function selectPreset(key) {
  const isCustom = String(key).startsWith("custom:");
  const preset = isCustom ? state.customPresets[String(key).slice(7)] : BUILTIN_PRESETS[key];
  if (!preset) return;
  state.indicators = structuredClone(preset.indicators || DEFAULT_INDICATORS);
  state.autoFibo = preset.autoFibo || null;
  state.catalogIndicators = (preset.catalog || []).map((id) => typeof id === "string" ? makeCatalogIndicator(id) : id);
  updateIndicatorControls();
  renderActiveIndicators();
  if (state.selected) refreshMainChart();
  showStatus(`Zastosowano układ: ${preset.label || key}`, false, true);
}

function saveCustomPreset() {
  const name = window.prompt("Nazwa własnego układu wykresu:");
  if (!name || !name.trim()) return;
  const id = name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  state.customPresets[id] = {
    label: name.trim(),
    autoFibo: state.autoFibo || null,
    indicators: structuredClone(state.indicators),
    catalog: state.catalogIndicators.map((c) => ({ ...c })),
  };
  try {
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(state.customPresets));
    populatePresetSelect();
    const sel = $("#chart-preset");
    if (sel) sel.value = `custom:${id}`;
    showStatus(`Zapisano układ „${name.trim()}”.`, false, true);
  } catch (err) {
    showStatus(`Nie można zapisać układu: ${errorText(err)}`, true);
  }
}

function deleteCustomPreset() {
  const sel = $("#chart-preset");
  const val = sel?.value || "";
  if (!val.startsWith("custom:")) {
    showStatus("Wybierz najpierw własny układ (oznaczony jako własny).", true);
    return;
  }
  const id = val.slice(7);
  delete state.customPresets[id];
  try {
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(state.customPresets));
    populatePresetSelect();
    showStatus("Usunięto własny układ.", false, true);
  } catch (err) {
    showStatus(`Nie można usunąć układu: ${errorText(err)}`, true);
  }
}

function toggleCatalogGroup(ids) {
  const enabled = ids.every((id) => state.catalogIndicators.some((item) => item.id === id && item.visible));
  if (enabled) {
    state.catalogIndicators = state.catalogIndicators.filter((item) => !ids.includes(item.id));
  } else {
    ids.forEach((id) => {
      const existing = state.catalogIndicators.find((item) => item.id === id);
      if (existing) existing.visible = true;
      else state.catalogIndicators.push(makeCatalogIndicator(id));
    });
  }
  renderActiveIndicators();
  if (state.selected) refreshMainChart();
  return !enabled;
}

function zoomChart(factor) {
  const scale = state.mainChart?.timeScale();
  const range = scale?.getVisibleLogicalRange();
  if (!range) return;
  const center = (range.from + range.to) / 2;
  const half = ((range.to - range.from) * factor) / 2;
  scale.setVisibleLogicalRange({ from: center - half, to: center + half });
}

function resolveRecordFromElement(el) {
  if (!el) return null;
  const key = el.dataset.watchKey || el.dataset.instrumentKey || el.dataset.key;
  if (key && state.records.has(key)) return state.records.get(key);
  const ticker = (el.dataset.ticker || el.dataset.symbol || "").toUpperCase();
  if (ticker) {
    for (const rec of state.records.values()) {
      if (rec.ticker.toUpperCase() === ticker) return rec;
    }
  }
  const firstTok = (el.textContent || "").trim().split(/\s+/)[0]?.toUpperCase();
  if (firstTok) {
    for (const rec of state.records.values()) {
      if (rec.ticker.toUpperCase() === firstTok) return rec;
    }
  }
  return null;
}

function bindEvents() {
  // Wyszukiwarka instrumentow
  $("#instrument-search-toggle")?.addEventListener("click", () => {
    const popup = $("#instrument-search-popup");
    if (!popup) return;
    popup.hidden = !popup.hidden;
    if (!popup.hidden) {
      renderInstrumentResults($("#instrument-search")?.value || "");
      $("#instrument-search")?.focus();
    }
  });
  $("#instrument-group")?.addEventListener("change", () => renderInstrumentResults($("#instrument-search")?.value || ""));
  $("#instrument-search")?.addEventListener("input", (event) => renderInstrumentResults(event.target.value));
  $("#instrument-results")?.addEventListener("click", (event) => {
    const btn = event.target.closest("button, [data-ticker], [data-key], [data-instrument-key], .instrument-result");
    const rec = resolveRecordFromElement(btn);
    if (rec) selectInstrument(rec);
  });
  $("#instrument-favorite")?.addEventListener("click", () => {
    if (!state.selected) return;
    const nowFav = toggleFavorite(state.selected);
    updateInstrumentSummary();
    renderWatchlist();
    showStatus(nowFav ? `Dodano ${state.selected.ticker} do ulubionych.` : `Usunięto ${state.selected.ticker} z ulubionych.`, false, true);
  });

  // Interwaly, zakresy i typy wykresu
  document.querySelectorAll("[data-interval]").forEach((btn) => btn.addEventListener("click", () => {
    state.interval = btn.dataset.interval;
    updateIntervalAndRange();
    if (state.selected) refreshMainChart();
  }));
  document.querySelectorAll("[data-range]").forEach((btn) => btn.addEventListener("click", () => {
    state.range = btn.dataset.range;
    setActiveButtons("[data-range]", "range", state.range);
    applyRange();
    requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
  }));
  document.querySelectorAll("[data-chart-type]").forEach((btn) => btn.addEventListener("click", () => {
    state.chartType = btn.dataset.chartType;
    updateIntervalAndRange();
    if (state.selected) refreshMainChart();
  }));
  document.querySelectorAll("[data-chart-mode]").forEach((btn) => btn.addEventListener("click", () => {
    state.chartType = btn.dataset.chartMode;
    updateIntervalAndRange();
    if (state.selected) refreshMainChart();
  }));

  // Watchlista i filtry
  $("#watchlist-toggle")?.addEventListener("click", () => {
    const w = $("#chart-watchlist");
    if (w) w.hidden = !w.hidden;
  });
  $("#watchlist-close")?.addEventListener("click", () => {
    const w = $("#chart-watchlist");
    if (w) w.hidden = true;
  });
  $("#watchlist-items")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-watch-key]");
    const rec = btn && state.records.get(btn.dataset.watchKey);
    if (rec) selectInstrument(rec);
  });
  document.querySelectorAll("[data-watchlist-filter]").forEach((btn) => btn.addEventListener("click", () => {
    state.watchlistFilter = btn.dataset.watchlistFilter;
    setActiveButtons("[data-watchlist-filter]", "watchlistFilter", state.watchlistFilter);
    renderWatchlist();
  }));

  // Porownania
  $("#add-comparison")?.addEventListener("click", () => {
    const key = $("#compare-instrument")?.value;
    if (key) addComparison(key);
  });
  $("#comparison-chips")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-remove-comparison]");
    if (btn) removeComparison(btn.dataset.removeComparison);
  });

  // Tryby rysowania + Auto-Fibonacci (1-klik)
  document.querySelectorAll("[data-draw-mode]").forEach((button) => button.addEventListener("click", () => {
    const mode = button.dataset.drawMode;
    if (mode === "fibonacci") {
      state.autoFibo = !state.autoFibo ? "auto" : state.autoFibo === "auto" ? "flipped" : null;
      setDrawMode("cursor");
      showStatus(
        state.autoFibo === "auto"
          ? "Włączono Auto-Fibonacci dla widocznego zakresu (kliknij ponownie, aby odwrócić)."
          : state.autoFibo === "flipped"
            ? "Odwrócono kierunek Auto-Fibonacci (kliknij ponownie, aby wyłączyć)."
            : "Wyłączono Auto-Fibonacci.",
        false,
        true
      );
      return;
    }
    setDrawMode(mode);
    if (state.drawMode !== "cursor") {
      showStatus(state.drawMode === "horizontal" ? "Kliknij na wykresie, aby postawić poziom S/R." : "Kliknij dwa punkty na wykresie (Esc anuluje).", false, true);
    }
  }));
  $("#clear-drawings")?.addEventListener("click", () => {
    if (!state.selected) return;
    try {
      const manualCount = (state.drawings || []).length;
      const hadAutoFibo = Boolean(state.indicators?.overlays?.fibonacci || state.autoFibo);
      state.autoFibo = null;
      saveDrawings([]);
      state.drawingStart = null;
      state.drawingHover = null;
      if (hadAutoFibo && state.indicators?.overlays) {
        state.indicators.overlays.fibonacci = false;
        updateIndicatorControls();
        refreshMainChart();
      }
      setDrawMode("cursor");
      showStatus(manualCount || hadAutoFibo ? "Wyczyszczono wszystkie rysunki i zniesienia Fibonacciego." : "Brak rysunków do usunięcia.", false, true);
    } catch (error) {
      showStatus(`Nie można usunąć rysunków: ${errorText(error)}`, true);
    }
  });

  // Zdarzenia, pelny ekran, Quant Assistant
  $("#toggle-chart-events")?.addEventListener("click", () => {
    state.showEvents = !state.showEvents;
    renderQuantEvents();
  });
  $("#chart-fullscreen")?.addEventListener("click", async () => {
    try {
      const target = $("#chart-workspace") || document.documentElement;
      if (!document.fullscreenElement) await target.requestFullscreen();
      else await document.exitFullscreen();
    } catch (error) {
      showStatus(`Pełny ekran niedostępny: ${errorText(error)}`, true);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
  });
  $("#assistant-toggle")?.addEventListener("click", () => {
    const panel = $("#quant-assistant"); if (!panel) return;
    if (panel) panel.hidden = !panel.hidden;
  });
  $("#assistant-close")?.addEventListener("click", () => {
    const panel = $("#quant-assistant"); if (!panel) return;
    if (panel) panel.hidden = true;
  });
  ["churn-skip-gaps", "churn-skip-expiry"].forEach((id) => $(`#${id}`)?.addEventListener("change", () => {
    if (state.indicators?.overlays?.quantChurn && state.selected) renderEngine();
  }));
  document.querySelectorAll("[data-quant-question]").forEach((btn) => btn.addEventListener("click", () => {
    const input = $("#quant-question");
    if (input) input.value = btn.dataset.quantQuestion || btn.textContent.trim();
    $("#quant-question-form")?.dispatchEvent(new Event("submit", { cancelable: true }));
  }));
  $("#quant-question-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const q = $("#quant-question")?.value?.trim() || "raport";
    const ans = $("#quant-answer");
    if (!ans) return;
    ans.textContent = quantResponse(q);
  });

  // Panel analityczny i wrazliwosc
  $("#close-analytics")?.addEventListener("click", () => setAnalysisView("main"));
  ["sensitivity-mode", "sensitivity-window"].forEach((id) => $(`#${id}`)?.addEventListener("change", () => renderSensitivity()));
  $("#sensitivity-surface-button")?.addEventListener("click", () => { state.sensitivityTable = false; renderSensitivity(); });
  $("#sensitivity-table-button")?.addEventListener("click", () => { state.sensitivityTable = true; renderSensitivity(); });

  // Modal wskaznikow i wlasnych skryptow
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
      chartLibrary?.select(item.id);
      if (item.formula && $("#custom-formula")) $("#custom-formula").value = item.formula;
      $("#chart-analysis-library")?.querySelectorAll("[data-library-param]").forEach((input) => {
        if (item.parameters?.[input.dataset.libraryParam] !== undefined) input.value = item.parameters[input.dataset.libraryParam];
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
    const fEl = $("#custom-formula");
    if (fEl) fEl.value = btn.dataset.formulaPreset || "";
  }));
  $("#custom-formula")?.addEventListener("input", () => {
    const msg = $("#formula-message");
    if (!msg) return;
    try {
      if (state.displayBars?.length && $("#custom-formula").value.trim()) {
        runCustomIndicatorScript(state.displayBars.slice(-60), $("#custom-formula").value);
        msg.textContent = "Składnia poprawna.";
        msg.className = "formula-msg is-ok";
      } else {
        msg.textContent = "";
      }
    } catch (error) {
      msg.textContent = errorText(error);
      msg.className = "formula-msg is-err";
    }
  });
  $("#save-formula")?.addEventListener("click", () => {
    try {
      const formula = $("#custom-formula")?.value?.trim();
      const name = $("#custom-formula-name")?.value?.trim() || "Własny skrypt";
      const placement = $("#custom-formula-placement")?.value || "panel";
      if (!formula) throw new Error("Wpisz treść formuły lub skryptu.");
      if (state.displayBars?.length) runCustomIndicatorScript(state.displayBars, formula);
      const id = `formula-${name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}`;
      const saved = { id, name, formula, placement };
      const next = [...state.customFormulas.filter((item) => item.id !== saved.id), saved];
      localStorage.setItem(FORMULAS_STORAGE_KEY, JSON.stringify(next));
      state.customFormulas = next;
      state.customFormula = formula;
      if (state.indicators?.panels) state.indicators.panels.custom = placement === "panel";
      updateIndicatorControls();
      updateFormulaCatalog();
      chartLibrary?.select(saved.id);
      if (state.selected) refreshMainChart();
      const msg = $("#formula-message");
      if (msg) { msg.textContent = `Zapisano „${name}” i dodano do wykresu.`; msg.className = "formula-msg is-ok"; }
    } catch (error) {
      const msg = $("#formula-message");
      if (msg) { msg.textContent = `Nie można zapisać wzoru: ${errorText(error)}`; msg.className = "formula-msg is-err"; }
    }
  });
  $("#delete-formula")?.addEventListener("click", () => {
    const selected = chartLibrary?.getSelected();
    if (!selected?.isSavedFormula) return;
    try {
      const next = state.customFormulas.filter((item) => item.id !== selected.id);
      localStorage.setItem(FORMULAS_STORAGE_KEY, JSON.stringify(next));
      state.customFormulas = next;
      updateFormulaCatalog();
      chartLibrary?.select("custom-formula");
      const msg = $("#formula-message");
      if (msg) msg.textContent = "Usunięto zapisany wzór.";
    } catch (error) {
      const msg = $("#formula-message");
      if (msg) msg.textContent = `Nie można usunąć wzoru: ${errorText(error)}`;
    }
  });

  // Struktura, formacje, presety, zoom
  $("#toggle-structure")?.addEventListener("click", () => {
    const enabled = toggleCatalogGroup(["swings", "bos-choch", "strong-high-low", "fvg"]);
    $("#toggle-structure")?.setAttribute("aria-pressed", String(enabled));
  });
  $("#refresh-patterns")?.addEventListener("click", () => {
    const enabled = toggleCatalogGroup(["candles-reversal", "candles-continuation", "triangles-channels"]);
    $("#refresh-patterns")?.setAttribute("aria-pressed", String(enabled));
    const ps = $("#pattern-summary");
    if (ps) ps.hidden = !enabled;
  });
  $("#chart-preset")?.addEventListener("change", (event) => selectPreset(event.target.value));
  $("#save-chart-preset")?.addEventListener("click", saveCustomPreset);
  $("#delete-chart-preset")?.addEventListener("click", deleteCustomPreset);
  $("#chart-zoom-in")?.addEventListener("click", () => zoomChart(0.8));
  $("#chart-zoom-out")?.addEventListener("click", () => zoomChart(1.25));
  $("#chart-fit")?.addEventListener("click", () => {
    state.mainChart?.timeScale().fitContent();
    requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
  });
  $("#chart-last-session")?.addEventListener("click", () => {
    state.mainChart?.timeScale().scrollToRealTime();
    requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
  });

  window.addEventListener("resize", () => { drawVolumeProfile(); drawChartAnnotations(); });
  ["wheel", "dblclick", "pointermove"].forEach((type) => $("#price-chart")?.addEventListener(type, (event) => {
    if (type !== "pointermove" || event.buttons) requestAnimationFrame(() => { drawVolumeProfile(); drawChartAnnotations(); });
  }));
  attachDrawingPointerHandlers();
}

async function initialize() {
  window.__hetmanChartApi = {
    getRecords: () => Object.values(state).find((v) => Array.isArray(v) && v.length > 5 && v[0] && (v[0].ticker || v[0].symbol || v[0].key)) || [],
    loadBars: (rec) => loadBars(rec),
  };
  mountUltraChartStudio();
  mountUltraMultiChartStudio();
  setLoading(true, "Wczytywanie danych…");
  try {
    if (!window.LightweightCharts) {
      throw new Error("Brak biblioteki Lightweight Charts (CDN niedostępny).");
    }
    state.customFormulas = loadCustomFormulas();
    state.customPresets = loadCustomPresets();
    state.autoFibo = null;

    const [stRes, etfRes, pbRes, newsRes] = await Promise.allSettled([
      fetchJson("data/stocks_bundle.json"),
      fetchJson("data/etf_bundle.json"),
      fetchJson("data/portfolio_bundle.json"),
      fetchJson("data/news_bundle.json"),
    ]);

    const stocksData = stRes.status === "fulfilled" ? stRes.value : {};
    const etfsData = etfRes.status === "fulfilled" ? etfRes.value : {};
    const portData = pbRes.status === "fulfilled" ? pbRes.value : {};
    const newsData = newsRes.status === "fulfilled" ? newsRes.value : [];

    state.stocks = addRecordList(
      (stocksData.companies || []).filter((c) => c.active_listing !== false),
      "stocks",
      "Akcje GPW"
    );
    state.etfs = addRecordList(
      (etfsData.etfs || []).filter((e) => e.active_listing !== false && e.price != null),
      "etfs",
      "ETF"
    );
    const benchEntries = Object.entries(portData.benchmarks || {}).map(([tk, bench]) => {
      const closes = Array.isArray(bench?.closes) ? bench.closes : [];
      const lastPrice = closes.length ? closes[closes.length - 1] : null;
      return { ticker: tk, name: bench?.name || tk, benchmark: bench, price: lastPrice, perf_1d_pct: null };
    });
    state.indices = addRecordList(benchEntries, "indices", "Indeksy");

    state.records.clear();
    [...state.stocks, ...state.etfs, ...state.indices].forEach((rec) => {
      state.records.set(recordKey(rec), rec);
    });
    state.news = Array.isArray(newsData) ? newsData : (newsData?.items || newsData?.news || newsData?.articles || []);

    populatePresetSelect();
    populateComparisonSelect();
    updateIndicatorControls();
    mountChartLibrary();
    bindEvents();

    const params = new URLSearchParams(location.search);
    const wanted = (params.get("ticker") || params.get("symbol") || "").trim().toUpperCase();
    const allRecs = [...state.stocks, ...state.etfs, ...state.indices];
    const initial = (wanted && allRecs.find((r) => r.ticker.toUpperCase() === wanted))
      || state.stocks.find((r) => r.ticker === "PKN")
      || state.stocks.find((r) => r.ticker === "PKO")
      || allRecs[0];

    if (!initial) {
      throw new Error("Nie znaleziono żadnych instrumentów w lokalnych plikach web/data/.");
    }
    await selectInstrument(initial);
  } catch (err) {
    console.error("[charts init]", err);
    showStatus(`Błąd uruchamiania wykresów: ${errorText(err)}`, true);
    setLoading(true, `Błąd: ${errorText(err)}`);
    return;
  }
  setLoading(false);
}

initialize();

if (typeof window !== "undefined" && !window.__hetmanAnalyticsEscBound) {
  window.__hetmanAnalyticsEscBound = true;
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.analysisView && state.analysisView !== "main") {
      setAnalysisView("main");
    }
  });
}
