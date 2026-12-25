import { portfolioStore } from "./portfolio_store.js";
import { mountFilterBuilder } from "./scanner_filter_builder.js?v=2";

const BUNDLE_URL = "data/etf_bundle.json";
const STOCKS_BUNDLE_URL = "data/stocks_bundle.json";
const PRESETS_KEY = "hetmanEtfScannerPresetsV1";
const CUSTOM_COLUMNS_KEY = "hetmanEtfCustomColumnsV1";
const moneyFormat = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integerFormat = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 });
const numberFormat = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (value, signed = false) => {
  if (!finite(value)) return "—";
  const number = Number(value);
  return `${signed && number > 0 ? "+" : ""}${numberFormat.format(number)}%`;
};
const num = (value, digits = 2) => finite(value)
  ? Number(value).toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits })
  : "—";
const money = (value, currency = "PLN") => finite(value)
  ? `${moneyFormat.format(Number(value))} ${currency || "PLN"}`
  : "—";
const finite = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const nullText = (value) => value == null || value === "" ? "—" : esc(value);

const columnMeta = {
  issuer: ["Emitent", "text"],
  exposure_region: ["Ekspozycja", "text"],
  asset_class: ["Klasa aktywów", "text"],
  market_venue: ["Giełda", "text"],
  currency: ["Waluta", "text"],
  price: ["Kurs", "money"],
  perf_1d_pct: ["1D %", "return"],
  perf_1m_pct: ["1M %", "return"],
  perf_3m_pct: ["3M %", "return"],
  perf_6m_pct: ["6M %", "return"],
  perf_1y_pct: ["1Y %", "return"],
  perf_ytd_pct: ["YTD %", "return"],
  cagr_3y_pct: ["CAGR 3Y", "return"],
  ter_pct: ["TER %", "percent"],
  mgmt_fee_pct: ["Zarządzanie / administracja %", "percent"],
  distribution: ["Acc / Dist", "text"],
  vol_annual_pct: ["Zmienność %", "percent"],
  max_drawdown_pct: ["Max DD %", "return"],
  sharpe_ratio: ["Sharpe", "ratio"],
  sortino_ratio: ["Sortino", "ratio"],
  calmar_ratio: ["Calmar", "ratio"],
  beta_wig20: ["Beta vs WIG20", "ratio"],
  var_95_daily_pct: ["VaR 95% · 1D", "percent"],
  replication: ["Replikacja", "text"],
  pln_hedged: ["PLN-Hedged", "boolean"],
  tracked_index: ["Indeks bazowy", "text"],
  ike_ikze_eligible: ["IKE / IKZE", "boolean"],
  avg_turnover_20d: ["Śr. obrót 20D", "money"],
  rsi_14: ["RSI 14", "ratio"],
  dist_ema200_pct: ["Odch. EMA200 %", "return"],
  atr_pct: ["ATR %", "percent"],
  day_open: ["Open", "money"],
  day_high: ["High (1D)", "money"],
  day_low: ["Low (1D)", "money"],
  gap_pct: ["Gap %", "return"],
  avg_vol_30d: ["Śr. wolumen 30D", "volume"],
  price_x_volume: ["Cena × Wolumen", "money"],
  perf_1w_pct: ["Perf 1W %", "return"],
  aroon_up: ["Aroon Up", "ratio"],
  aroon_down: ["Aroon Down", "ratio"],
  aroon_osc: ["Aroon Osc", "ratio"],
  adr_14: ["ADR (14)", "money"],
  adr_pct_14: ["ADR % (14)", "percent"],
  bb_pct_b: ["BB %B", "percent"],
  bb_width_pct: ["BB Szerokość %", "percent"],
  stoch_rsi_k: ["Stoch RSI %K", "ratio"],
  sma_20: ["SMA 20", "money"],
  sma_50: ["SMA 50", "money"],
  sma_200: ["SMA 200", "money"],
  mfi_14: ["MFI 14", "ratio"],
  momentum_10_pct: ["Momentum %", "return"],
  oscillator_rating: ["Rating oscylatorów", "text"],
  ma_rating: ["Rating średnich", "text"],
};

const columnSets = [
  { id: "overview", label: "Informacje", columns: ["issuer", "exposure_region", "asset_class", "currency", "price", "perf_1d_pct", "perf_1m_pct", "perf_1y_pct", "ter_pct", "distribution"] },
  { id: "market", label: "Dane rynkowe", columns: ["price", "perf_1d_pct", "day_open", "day_high", "day_low", "gap_pct", "avg_vol_30d", "price_x_volume", "perf_1w_pct", "perf_1m_pct", "perf_ytd_pct", "perf_1y_pct", "beta_wig20", "vol_annual_pct"] },
  { id: "technical", label: "Techniczne", columns: ["price", "rsi_14", "stoch_rsi_k", "mfi_14", "aroon_osc", "adr_14", "adr_pct_14", "bb_pct_b", "sma_20", "sma_50", "sma_200", "momentum_10_pct", "oscillator_rating", "ma_rating", "dist_ema200_pct", "atr_pct"] },
  { id: "risk", label: "Ryzyko i Jakość", columns: ["vol_annual_pct", "max_drawdown_pct", "sharpe_ratio", "sortino_ratio", "calmar_ratio", "beta_wig20", "correlation_wig20", "var_95_daily_pct", "cagr_3y_pct"] },
  { id: "structure", label: "Koszty i Dywidendy", columns: ["ter_pct", "mgmt_fee_pct", "distribution", "replication", "market_venue", "currency", "pln_hedged", "tracked_index", "ike_ikze_eligible"] },
  { id: "custom", label: "Własny", columns: [] },
];
const customColumnChoices = Object.keys(columnMeta);
const riskColors = {
  "Polska GPW": "#2962ff",
  USA: "#089981",
  Global: "#38bdf8",
  "Obligacje PL": "#ff9800",
  Gotówka: "#8b949e",
  Europa: "#38bdf8",
};
const chartInstances = new Map();
const detailCache = new Map();
let perspectiveWorker = null;
let perspectiveTable = null;
let etfs = [];
let bundle = null;
let portfolioBundle = null;
let stockCompanies = [];
let newsBundle = null;
let newsBundleError = null;
let activeTicker = null;
let activeDetail = null;
let activeTab = "scanner";
let activePreset = "all";
let activeFilterRules = [];
let filterBuilder = null;
let activeColumnSet = "overview";
let customColumns = [];
let sortColumn = "price";
let sortDirection = "desc";
let chartMode = "line";
let chartRange = "3Y";
let heatSizeKey = "mcap_mln";
let heatPeriodKey = "perf_1d_pct";
const overlays = new Set();
const indicatorPanels = new Set(["rsi"]);
const selectedBenchmarks = new Set();
let portfolioReady = false;
let statusTimer;

const ETF_FILTERS = [
  { id: "issuer", label: "Emitent", category: "Fundusz", type: "select", field: "issuer", options: () => [...new Set(etfs.map((item) => item.issuer).filter(Boolean))].sort() },
  { id: "region", label: "Ekspozycja", category: "Fundusz", type: "select", field: "exposure_region", options: () => [...new Set(etfs.map((item) => item.exposure_region).filter(Boolean))].sort() },
  { id: "asset_class", label: "Klasa aktywów", category: "Fundusz", type: "select", field: "asset_class", options: () => [...new Set(etfs.map((item) => item.asset_class).filter(Boolean))].sort() },
  { id: "venue", label: "Giełda", category: "Fundusz", type: "select", field: "market_venue", options: [{ value: "GPW", label: "GPW" }, { value: "foreign", label: "Zagranica" }] },
  { id: "currency", label: "Waluta", category: "Fundusz", type: "select", field: "currency", options: () => [...new Set(etfs.map((item) => item.currency).filter(Boolean))].sort() },
  { id: "hedged", label: "Zabezpieczenie PLN", category: "Koszty i struktura", type: "select", field: "pln_hedged", options: [{ value: "true", label: "PLN-hedged" }, { value: "false", label: "Bez hedge" }] },
  { id: "distribution", label: "Polityka wypłat", category: "Koszty i struktura", type: "select", field: "distribution", options: () => [...new Set(etfs.map((item) => item.distribution).filter(Boolean))].sort() },
  { id: "replication", label: "Replikacja", category: "Koszty i struktura", type: "select", field: "replication", options: () => [...new Set(etfs.map((item) => item.replication).filter(Boolean))].sort() },
  { id: "ter_pct", label: "TER", category: "Koszty i struktura", type: "number", unit: "%", field: "ter_pct" },
  { id: "perf_1d_pct", label: "Perf 1D", category: "Wyniki i ryzyko", type: "number", unit: "%", field: "perf_1d_pct" },
  { id: "perf_1m_pct", label: "Perf 1M", category: "Wyniki i ryzyko", type: "number", unit: "%", field: "perf_1m_pct" },
  { id: "perf_1y_pct", label: "Perf 1Y", category: "Wyniki i ryzyko", type: "number", unit: "%", field: "perf_1y_pct" },
  { id: "avg_turnover_20d", label: "Śr. obrót 20D", category: "Wyniki i ryzyko", type: "number", unit: "zł", field: "avg_turnover_20d" },
  { id: "vol_annual_pct", label: "Zmienność roczna", category: "Wyniki i ryzyko", type: "number", unit: "%", field: "vol_annual_pct" },
  { id: "max_drawdown_pct", label: "Max drawdown", category: "Wyniki i ryzyko", type: "number", unit: "%", field: "max_drawdown_pct" },
  { id: "rsi_14", label: "RSI (14)", category: "Techniczne", type: "number", field: "rsi_14" },
  { id: "dist_ema200_pct", label: "Odchylenie od EMA200", category: "Techniczne", type: "number", unit: "%", field: "dist_ema200_pct" },
  { id: "history", label: "Tylko z dostępną historią", category: "Techniczne", type: "boolean", enabled: true },
  { id: "gap_pct", label: "Gap %", category: "Wyniki i ryzyko", type: "number", unit: "%", field: "gap_pct" },
  { id: "aroon_osc", label: "Aroon Oscillator", category: "Techniczne", type: "number", field: "aroon_osc" },
  { id: "adr_pct_14", label: "ADR % (14)", category: "Techniczne", type: "number", unit: "%", field: "adr_pct_14" },
  { id: "mfi_14", label: "MFI (14)", category: "Techniczne", type: "number", field: "mfi_14" },
  { id: "stoch_rsi_k", label: "Stoch RSI %K", category: "Techniczne", type: "number", field: "stoch_rsi_k" },
];
const ETF_FILTER_BY_ID = new Map(ETF_FILTERS.map((item) => [item.id, item]));

function status(message, isError = false) {
  const element = document.getElementById("etf-status");
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.classList.add("is-visible");
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => element.classList.remove("is-visible"), isError ? 7000 : 2800);
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Nie można załadować ${url} (HTTP ${response.status}).`);
  return response.json();
}

function loadStoredPresets() {
  const raw = localStorage.getItem(PRESETS_KEY);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Zapisane presety ETF mają nieprawidłowy format.");
  return parsed.filter((item) => item && typeof item.name === "string" && item.filters);
}

function loadCustomColumns() {
  const raw = localStorage.getItem(CUSTOM_COLUMNS_KEY);
  if (!raw) return ["price", "perf_1d_pct", "perf_1m_pct", "perf_1y_pct", "ter_pct", "sharpe_ratio"];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Zapisany zestaw kolumn ETF ma nieprawidłowy format.");
  return parsed.filter((item) => customColumnChoices.includes(item));
}

function isFavorite(ticker) {
  return portfolioReady && portfolioStore.getState().favorites.some((item) => item.ticker === ticker && item.asset_type === "etf");
}

function toastAction(message, isError = false) {
  let toast = document.getElementById("portfolio-action-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "portfolio-action-toast";
    toast.className = "pf-toast";
    toast.setAttribute("role", "status");
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.toggle("is-error", isError);
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3000);
}

function toggleFavorite(ticker) {
  if (!portfolioReady) throw new Error("Magazyn portfela nie jest jeszcze gotowy.");
  if (isFavorite(ticker)) {
    portfolioStore.removeFavorite(ticker, "etf");
    toastAction(`Usunięto ${ticker} z Ulubionych.`);
  } else {
    portfolioStore.addFavorite({ ticker, asset_type: "etf", side: "LONG" });
    toastAction(`Dodano ${ticker} do Ulubionych.`);
  }
  renderScanner();
  if (activeTicker === ticker) renderAssetActions(ticker);
}

function choosePortfolio() {
  const state = portfolioStore.getState();
  if (state.portfolios.length <= 1) return state.active_portfolio_id;
  const choices = state.portfolios.map((item, index) => `${index + 1}. ${item.name}`).join("\n");
  const answer = window.prompt(`Numer portfela docelowego:\n${choices}`, "1");
  if (answer === null) return null;
  const selected = state.portfolios[Number(answer) - 1];
  if (!selected) throw new Error("Nieprawidłowy numer portfela.");
  return selected.id;
}

function addToPortfolio(ticker) {
  if (!portfolioReady) throw new Error("Magazyn portfela nie jest jeszcze gotowy.");
  const portfolioId = choosePortfolio();
  if (!portfolioId) return;
  portfolioStore.addPosition(portfolioId, { ticker, asset_type: "etf", weight_pct: 10, side: "LONG" });
  toastAction(`Dodano ${ticker} do portfela.`);
}

function setTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".etf-tabs [data-tab]").forEach((button) => {
    const active = button.dataset.tab === tab;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".etf-workspace > .term-view").forEach((view) => {
    view.classList.toggle("is-active", view.dataset.view === tab);
  });
  if (tab === "company" && activeTicker) {
    if (activeDetail?.ticker === activeTicker) renderCompanyCharts();
    else {
      const ticker = activeTicker;
      loadDetail(ticker).then((detail) => {
        if (activeTab === "company" && activeTicker === ticker) renderCompany(detail);
      }).catch((error) => status(error.message, true));
    }
  }
  if (tab === "calculator") calculateDca();
  if (tab === "compare") {
    renderRiskMap();
    renderComparison().catch((error) => status(error.message, true));
  }
  resizeCharts();
}

function bindTabs() {
  document.querySelectorAll(".etf-tabs [data-tab]").forEach((button) => {
    button.addEventListener("click", () => setTab(button.dataset.tab));
  });
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input, select, textarea")) return;
    const keyTabs = { "1": "scanner", "2": "company", "3": "calculator", "4": "compare" };
    if (keyTabs[event.key]) setTab(keyTabs[event.key]);
  });
}

function med(values) {
  const sorted = values.filter(finite).map(Number).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function renderKpis() {
  const betaCount = etfs.filter((item) => item.issuer === "Beta ETF" && item.market_venue === "GPW").length;
  const terMedian = med(etfs.map((item) => item.ter_pct));
  const returnMedian = med(etfs.map((item) => item.perf_1y_pct));
  const cards = [
    ["ETF-y w bazie", integerFormat.format(etfs.length), "Instrumenty GPW i rynki zagraniczne"],
    ["Beta ETF · GPW", integerFormat.format(betaCount), "Rodzina notowana w Warszawie"],
    ["Mediana TER", terMedian == null ? "—" : `${num(terMedian)}%`, "Tylko wartości z metadanych"],
    ["Mediana zwrotu 1Y", pct(returnMedian, true), "Dostępna historia notowań"],
  ];
  document.getElementById("etf-kpis").innerHTML = cards.map(([label, value, note]) => `
    <div class="term-kpi"><span class="kpi-lbl">${esc(label)}</span><strong class="kpi-val">${esc(value)}</strong><small>${esc(note)}</small></div>
  `).join("");
}

function currentFilters() {
  return {
    search: document.getElementById("etf-filter-search").value.trim(),
    activeFilters: activeFilterRules.map((rule) => ({ ...rule })),
  };
}

function normalizeEtfRule(rule) {
  const definition = ETF_FILTER_BY_ID.get(rule?.id);
  if (!definition) return null;
  if (definition.type === "number") {
    return {
      id: rule.id,
      operator: ["gt", "lt", "between"].includes(rule.operator) ? rule.operator : "gt",
      value: rule.value == null ? "" : String(rule.value),
      upper: rule.upper == null ? "" : String(rule.upper),
    };
  }
  if (definition.type === "select") return { id: rule.id, operator: "eq", value: rule.value == null ? "" : String(rule.value) };
  return { id: rule.id, enabled: rule.enabled !== false };
}

function normalizeEtfFilters(filters = {}) {
  if (Array.isArray(filters.activeFilters)) {
    return [...new Map(filters.activeFilters.map(normalizeEtfRule).filter(Boolean).map((rule) => [rule.id, rule])).values()];
  }
  const rules = [];
  for (const [oldKey, id] of [
    ["issuer", "issuer"], ["region", "region"], ["assetClass", "asset_class"],
    ["currency", "currency"], ["distribution", "distribution"],
  ]) {
    if (filters[oldKey]) rules.push(normalizeEtfRule({ id, value: filters[oldKey] }));
  }
  if (filters.venue) rules.push(normalizeEtfRule({ id: "venue", value: filters.venue }));
  if (filters.hedged) rules.push(normalizeEtfRule({ id: "hedged", value: filters.hedged }));
  if (filters.historyOnly) rules.push(normalizeEtfRule({ id: "history", enabled: true }));
  const ranges = [
    { id: "ter_pct", lower: "", upper: filters.terMax, operator: "lt" },
    { id: "perf_1y_pct", lower: filters.perfMin, upper: filters.perfMax },
    { id: "rsi_14", lower: filters.rsiMin, upper: filters.rsiMax },
  ];
  for (const range of ranges) {
    if (!range.lower && !range.upper) continue;
    const hasBoth = Boolean(range.lower && range.upper);
    rules.push(normalizeEtfRule({
      id: range.id,
      operator: hasBoth ? "between" : range.lower ? "gt" : range.operator || "lt",
      value: range.lower || range.upper,
      upper: hasBoth ? range.upper : "",
    }));
  }
  return [...new Map(rules.filter(Boolean).map((rule) => [rule.id, rule])).values()];
}

function restoreFilters(filters = {}) {
  document.getElementById("etf-filter-search").value = filters.search || "";
  activeFilterRules = normalizeEtfFilters(filters);
  filterBuilder?.renderCatalog();
  filterBuilder?.renderActive();
}

function etfRuleIsConfigured(definition, rule) {
  if (definition.type === "boolean") return Boolean(rule.enabled);
  if (definition.type === "select") return rule.value !== "";
  return rule.operator === "between" ? rule.value !== "" || rule.upper !== "" : rule.value !== "";
}

function matchesEtfRule(item, rule) {
  const definition = ETF_FILTER_BY_ID.get(rule.id);
  if (!definition || !etfRuleIsConfigured(definition, rule)) return true;
  if (definition.type === "boolean") return rule.id === "history" ? Number(item.history_count) > 0 : true;
  if (definition.type === "select") {
    const value = item[definition.field];
    if (rule.id === "venue" && rule.value === "foreign") return Boolean(value) && value !== "GPW";
    return String(value ?? "") === rule.value;
  }
  const value = item[definition.field];
  if (!finite(value)) return false;
  const lower = rule.value === "" ? null : Number(rule.value);
  const upper = rule.upper === "" ? null : Number(rule.upper);
  if (rule.operator === "gt") return lower == null || Number(value) > lower;
  if (rule.operator === "lt") return lower == null || Number(value) < lower;
  return (lower == null || Number(value) >= lower) && (upper == null || Number(value) <= upper);
}

function matchesPreset(item) {
  switch (activePreset) {
    case "beta": return item.issuer === "Beta ETF" && item.market_venue === "GPW";
    case "usa": return item.exposure_region === "USA";
    case "poland": return item.exposure_region === "Polska GPW";
    case "bonds": return ["Obligacje", "Gotówka"].includes(item.asset_class);
    case "hedged": return item.pln_hedged === true;
    case "low-ter": return finite(item.ter_pct) && Number(item.ter_pct) < 0.5;
    case "momentum": return finite(item.perf_3m_pct) && Number(item.perf_3m_pct) > 10
      && finite(item.dist_ema200_pct) && Number(item.dist_ema200_pct) > 0;
    default: return true;
  }
}

function filteredEtfs() {
  const filters = currentFilters();
  const query = filters.search.toLowerCase();
  const matches = etfs.filter((item) => {
    const searchable = `${item.ticker} ${item.name || ""} ${item.tracked_index || ""} ${item.issuer || ""}`.toLowerCase();
    return matchesPreset(item)
      && (!query || searchable.includes(query))
      && filters.activeFilters.every((rule) => matchesEtfRule(item, rule));
  });
  return matches.sort((a, b) => {
    const first = a[sortColumn];
    const second = b[sortColumn];
    const order = sortDirection === "asc" ? 1 : -1;
    if (!finite(first) || !finite(second)) return String(first ?? "").localeCompare(String(second ?? "")) * order;
    return (Number(first) - Number(second)) * order;
  });
}

function activeColumns() {
  return activeColumnSet === "custom"
    ? customColumns
    : columnSets.find((set) => set.id === activeColumnSet)?.columns || columnSets[0].columns;
}

function formatColumn(item, key) {
  const [label, type] = columnMeta[key] || [key, "text"];
  const value = item[key];
  if (type === "money") return money(value, item.currency);
  if (type === "return") return pct(value, true);
  if (type === "percent") return pct(value);
  if (type === "ratio") return num(value);
  if (type === "volume") return value == null ? "—" : num(value, 0);
  if (type === "boolean") return value == null ? "—" : value ? "Tak" : "Nie";
  return nullText(value);
}

function renderColumnTabs() {
  document.getElementById("etf-column-tabs").innerHTML = columnSets.map((set) => `
    <button class="stocks-column-tab ${activeColumnSet === set.id ? "is-active" : ""}" type="button" role="tab"
      aria-selected="${activeColumnSet === set.id}" data-column-set="${set.id}">${esc(set.label)}</button>
  `).join("");
  document.querySelectorAll("#etf-column-tabs [data-column-set]").forEach((button) => {
    button.addEventListener("click", () => {
      activeColumnSet = button.dataset.columnSet;
      renderColumnTabs();
      renderScanner();
    });
  });
}

function renderColumnPopover() {
  const target = document.getElementById("etf-columns-popover");
  target.innerHTML = `<strong>Widoczne kolumny</strong>${customColumnChoices.map((key) => `
    <label><input type="checkbox" data-etf-custom-column="${key}" ${customColumns.includes(key) ? "checked" : ""}/>
      ${esc(columnMeta[key][0])}</label>`).join("")}`;
  target.querySelectorAll("[data-etf-custom-column]").forEach((input) => {
    input.addEventListener("change", () => {
      const key = input.dataset.etfCustomColumn;
      customColumns = input.checked
        ? [...new Set([...customColumns, key])]
        : customColumns.filter((column) => column !== key);
      localStorage.setItem(CUSTOM_COLUMNS_KEY, JSON.stringify(customColumns));
      activeColumnSet = "custom";
      renderColumnTabs();
      renderScanner();
      renderColumnPopover();
    });
  });
}

function issuerCell(item) {
  const initials = String(item.issuer || item.ticker).replace(/[^A-Z0-9]/gi, "").slice(0, 2).toUpperCase() || "E";
  const starred = isFavorite(item.ticker);
  return `<div class="stock-issuer">
    <span class="etf-issuer-mark" aria-hidden="true">${esc(initials)}</span>
    <span class="stock-issuer-copy"><span class="etf-ticker-pill stock-ticker-pill">${esc(item.ticker)}</span><span class="stock-name">${esc(item.name || "")}</span></span>
    <span class="etf-cell-actions"><button type="button" class="pf-icon-action ${starred ? "is-starred" : ""}" data-etf-action="favorite" aria-label="Ulubione ${esc(item.ticker)}">★</button>
      <button type="button" class="pf-icon-action" data-etf-action="add" aria-label="Dodaj ${esc(item.ticker)} do portfela">+</button></span>
  </div>`;
}

function cellClass(item, key) {
  const type = columnMeta[key]?.[1];
  if (type === "return" || type === "percent") {
    const value = Number(item[key]);
    return Number.isFinite(value) ? (value >= 0 ? "num text-pos" : "num text-neg") : "num";
  }
  return type === "money" || type === "ratio" ? "num" : "";
}

function renderScanner() {
  if (!document.getElementById("etf-table-body")) return;
  const rows = filteredEtfs();
  const columns = activeColumns();
  document.getElementById("etf-count").textContent = `${rows.length} / ${etfs.length}`;
  document.getElementById("etf-table-head").innerHTML = `<tr>
    <th><button data-sort="ticker" type="button">ETF <span>⌄</span></button></th>
    ${columns.map((key) => `<th class="${["money", "ratio", "percent", "return"].includes(columnMeta[key]?.[1]) ? "num" : ""}">
      <button data-sort="${key}" type="button">${esc(columnMeta[key]?.[0] || key)} <span>⌄</span></button></th>`).join("")}
  </tr>`;
  document.getElementById("etf-table-body").innerHTML = rows.map((item) => `<tr data-etf-ticker="${esc(item.ticker)}" tabindex="0">
    <td>${issuerCell(item)}</td>${columns.map((key) => {
      const formatted = formatColumn(item, key);
      const value = key === "market_venue" && item.market_venue ? `${formatted}` : formatted;
      return `<td class="${cellClass(item, key)}">${esc(value)}</td>`;
    }).join("")}</tr>`).join("");
  document.getElementById("etf-empty").classList.toggle("hidden", rows.length > 0);
  document.querySelectorAll("#etf-table-head [data-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      sortDirection = sortColumn === button.dataset.sort && sortDirection === "desc" ? "asc" : "desc";
      sortColumn = button.dataset.sort;
      renderScanner();
    });
  });
  document.querySelectorAll("#etf-table-body tr").forEach((row) => {
    row.addEventListener("click", (event) => {
      const action = event.target.closest("[data-etf-action]");
      if (action) {
        event.preventDefault();
        event.stopPropagation();
        try {
          if (action.dataset.etfAction === "favorite") toggleFavorite(row.dataset.etfTicker);
          else addToPortfolio(row.dataset.etfTicker);
        } catch (error) {
          toastAction(error.message, true);
        }
        return;
      }
      openEtf(row.dataset.etfTicker);
    });
    row.addEventListener("keydown", (event) => {
      if (event.target === row && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        openEtf(row.dataset.etfTicker);
      }
    });
  });
  renderActiveFilters();
  if (!document.getElementById("etf-perspective-panel").classList.contains("hidden")) loadPerspective(rows);
}

function renderActiveFilters() {
  const target = document.getElementById("etf-active-filters");
  const search = document.getElementById("etf-filter-search").value.trim();
  target.innerHTML = search
    ? `<span class="etf-active-filter">Szukaj: ${esc(search)}<button type="button" data-clear-search aria-label="Usuń wyszukiwanie">×</button></span>`
    : "";
  target.querySelector("[data-clear-search]")?.addEventListener("click", () => {
    document.getElementById("etf-filter-search").value = "";
    renderScanner();
  });
}

function applyBuiltinPreset(id) {
  activePreset = id;
  document.querySelectorAll("#etf-builtin-presets [data-preset]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.preset === id);
  });
  renderScanner();
}

function renderSavedPresets() {
  const presets = loadStoredPresets();
  const target = document.getElementById("etf-saved-presets");
  target.innerHTML = presets.map((preset) => `
    <span class="etf-saved-preset"><button class="stocks-preset" type="button" data-load-preset="${esc(preset.id)}">${esc(preset.name)}</button>
      <button type="button" data-delete-preset="${esc(preset.id)}" aria-label="Usuń preset ${esc(preset.name)}">×</button></span>
  `).join("");
  target.querySelectorAll("[data-load-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const preset = loadStoredPresets().find((item) => item.id === button.dataset.loadPreset);
      if (!preset) throw new Error("Nie znaleziono zapisanego presetu ETF.");
      activePreset = "all";
      restoreFilters(preset.filters);
      activeColumnSet = columnSets.some((set) => set.id === preset.columnSet) ? preset.columnSet : "overview";
      renderColumnTabs();
      renderScanner();
    });
  });
  target.querySelectorAll("[data-delete-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const updated = loadStoredPresets().filter((item) => item.id !== button.dataset.deletePreset);
      localStorage.setItem(PRESETS_KEY, JSON.stringify(updated));
      renderSavedPresets();
    });
  });
}

function savePreset() {
  const name = window.prompt("Nazwa presetu ETF:");
  if (!name?.trim()) return;
  const presets = loadStoredPresets();
  presets.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    filters: currentFilters(),
    columnSet: activeColumnSet,
  });
  localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  renderSavedPresets();
  status(`Zapisano preset „${name.trim()}”.`);
}

function bindFilters() {
  filterBuilder = mountFilterBuilder({
    container: document.getElementById("etf-filter-builder"),
    toggleButton: document.getElementById("etf-filter-builder-toggle"),
    panel: document.getElementById("etf-filter-builder-panel"),
    catalogRoot: document.getElementById("etf-filter-builder-categories"),
    activeRoot: document.getElementById("etf-active-filter-rules"),
    definitions: ETF_FILTERS,
    getFilters: () => activeFilterRules,
    addFilter(id) {
      const definition = ETF_FILTER_BY_ID.get(id);
      if (!definition || activeFilterRules.some((rule) => rule.id === id)) return;
      activeFilterRules.push(definition.type === "number"
        ? { id, operator: "gt", value: "", upper: "" }
        : definition.type === "select" ? { id, operator: "eq", value: "" } : { id, enabled: true });
    },
    updateFilter(id, patch) {
      const rule = activeFilterRules.find((item) => item.id === id);
      if (rule) Object.assign(rule, patch);
    },
    removeFilter(id) { activeFilterRules = activeFilterRules.filter((rule) => rule.id !== id); },
    onChange() { renderScanner(); },
  });
  document.getElementById("etf-filter-search").addEventListener("input", renderScanner);
  document.getElementById("etf-clear-filters").addEventListener("click", () => {
    restoreFilters();
    applyBuiltinPreset("all");
  });
  document.querySelectorAll("#etf-builtin-presets [data-preset]").forEach((button) => {
    button.addEventListener("click", () => applyBuiltinPreset(button.dataset.preset));
  });
  document.getElementById("etf-save-preset").addEventListener("click", () => {
    try { savePreset(); } catch (error) { status(error.message, true); }
  });
  document.getElementById("etf-columns-btn").addEventListener("click", () => {
    document.getElementById("etf-columns-popover").classList.toggle("hidden");
  });
  document.addEventListener("click", (event) => {
    const wrap = document.getElementById("etf-columns-btn").parentElement;
    if (!wrap.contains(event.target)) document.getElementById("etf-columns-popover").classList.add("hidden");
  });
  renderSavedPresets();
  renderColumnPopover();
}

function setTableView(perspective) {
  document.getElementById("etf-table-panel").classList.toggle("hidden", perspective);
  document.getElementById("etf-perspective-panel").classList.toggle("hidden", !perspective);
  document.getElementById("etf-table-view").classList.toggle("is-active", !perspective);
  document.getElementById("etf-perspective-view").classList.toggle("is-active", perspective);
  if (perspective) loadPerspective(filteredEtfs());
}

async function loadPerspective(rows) {
  const viewer = document.getElementById("etf-perspective");
  if (!viewer || !rows.length) return;
  try {
    const perspective = await import("https://cdn.jsdelivr.net/npm/@finos/perspective@2.10.1/dist/cdn/perspective.js");
    const data = rows.map((item) => ({
      ticker: item.ticker,
      name: item.name || "",
      issuer: item.issuer || "",
      region: item.exposure_region || "",
      currency: item.currency || "",
      price: item.price,
      perf_1y_pct: item.perf_1y_pct,
      ter_pct: item.ter_pct,
      volatility_pct: item.vol_annual_pct,
      max_drawdown_pct: item.max_drawdown_pct,
    }));
    if (!perspectiveWorker) perspectiveWorker = perspective.default.worker();
    if (perspectiveTable) {
      await perspectiveTable.replace(data);
    } else {
      perspectiveTable = await perspectiveWorker.table(data);
      await viewer.load(perspectiveTable);
    }
    await viewer.restore({
      plugin: "Datagrid",
      columns: ["ticker", "name", "issuer", "region", "currency", "price", "perf_1y_pct", "ter_pct", "volatility_pct", "max_drawdown_pct"],
    });
  } catch (error) {
    status(`Nie można załadować widoku Perspective: ${error.message}`, true);
    setTableView(false);
  }
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const columns = activeColumns();
  const rows = [["Ticker", "Nazwa", ...columns.map((key) => columnMeta[key]?.[0] || key)]];
  for (const item of filteredEtfs()) rows.push([item.ticker, item.name || "", ...columns.map((key) => item[key] ?? "")]);
  const content = rows.map((row) => row.map((value) => `"${String(value).replace(".", ",").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  download("hetman_etf.csv", `\ufeff${content}`, "text/csv;charset=utf-8");
}

function exportXlsx() {
  if (!globalThis.XLSX) {
    status("Biblioteka XLSX nie została załadowana.", true);
    return;
  }
  const columns = activeColumns();
  const rows = filteredEtfs().map((item) => ({
    Ticker: item.ticker,
    Nazwa: item.name || "",
    ...Object.fromEntries(columns.map((key) => [columnMeta[key]?.[0] || key, item[key] ?? ""])),
  }));
  const sheet = globalThis.XLSX.utils.json_to_sheet(rows);
  const workbook = globalThis.XLSX.utils.book_new();
  globalThis.XLSX.utils.book_append_sheet(workbook, sheet, "ETF");
  globalThis.XLSX.writeFile(workbook, "hetman_etf.xlsx");
}

async function loadDetail(ticker) {
  if (detailCache.has(ticker)) return detailCache.get(ticker);
  const item = etfs.find((record) => record.ticker === ticker);
  if (!item) throw new Error(`Nie znaleziono ETF ${ticker}.`);
  if (!item.history_file) {
    const empty = { ticker, history: [], technical: { series: [], setup: {} }, drawdown: [], annual_returns: [] };
    detailCache.set(ticker, empty);
    return empty;
  }
  const detail = await fetchJson(`data/${item.history_file}`);
  const technicalByDate = new Map((detail.technical?.series || []).map((point) => [point.trade_date, point]));
  detail.history = (detail.history || []).map((row) => ({ ...row, ...(technicalByDate.get(row.trade_date) || {}) }));
  detailCache.set(ticker, detail);
  return detail;
}

function renderAssetActions(ticker) {
  const target = document.getElementById("etf-asset-actions");
  if (!target || !portfolioReady) return;
  const starred = isFavorite(ticker);
  target.innerHTML = `<button type="button" class="pf-icon-action ${starred ? "is-starred" : ""}" data-etf-favorite aria-label="${starred ? "Usuń z" : "Dodaj do"} Ulubionych">★ Ulubione</button>
    <button type="button" class="btn-term-solid" data-etf-add>+ Do portfela</button>`;
  target.querySelector("[data-etf-favorite]").addEventListener("click", () => toggleFavorite(ticker));
  target.querySelector("[data-etf-add]").addEventListener("click", () => {
    try { addToPortfolio(ticker); } catch (error) { toastAction(error.message, true); }
  });
}

function constituentIndex(item) {
  const ticker = String(item.ticker || "").toUpperCase();
  const index = String(item.tracked_index || "").toUpperCase();
  if (["ETFBW20TR", "ETFBW20LV", "ETFBW20ST", "ETFW20L"].includes(ticker) || index.includes("WIG20")) return "WIG20";
  if (ticker === "ETFBM40TR" || index.includes("MWIG40")) return "mWIG40";
  if (ticker === "ETFBS80TR" || index.includes("SWIG80")) return "sWIG80";
  return null;
}

function renderConstituentList(elementId, rows, metricKey = null) {
  const target = document.getElementById(elementId);
  if (!rows.length) {
    target.innerHTML = '<p class="etf-constituent-empty">Brak wartości w lokalnym pakiecie.</p>';
    return;
  }
  target.innerHTML = `<div class="etf-constituent-list">${rows.map((company) => `
    <button type="button" class="etf-constituent-item" data-etf-stock-ticker="${esc(company.ticker)}">
      <span><strong>${esc(company.current_ticker || company.ticker)}</strong><small>${esc(company.current_name || company.name || "")}</small></span>
      <b>${metricKey === "mcap_mln" ? (finite(company[metricKey]) ? `${num(company[metricKey], 0)} mln zł` : "—")
        : metricKey ? pct(company[metricKey], true) : ""}</b>
    </button>`).join("")}</div>`;
}

function renderEtfConstituents(item) {
  const section = document.getElementById("etf-constituents");
  const index = constituentIndex(item);
  if (!index) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const constituents = stockCompanies.filter((company) => company.index_group === index && company.active_listing !== false);
  const sizeKey = heatSizeKey;
  const periodKey = heatPeriodKey;
  const periodName = { perf_1d_pct: "1D", perf_1m_pct: "1M", perf_1y_pct: "1Y" }[periodKey];
  document.getElementById("etf-constituent-note").textContent =
    `Skład odtworzony z pola index_group=${index} w lokalnym stocks_bundle.json. To skład indeksu bazowego, nie rzeczywiste udziały ETF. Zmiany pochodzą z pakietu spółek.`;
  const sized = constituents.filter((company) => finite(company[sizeKey]) && Number(company[sizeKey]) > 0);
  const returns = constituents.map((company) => Number(company[periodKey])).filter(Number.isFinite);
  const magnitude = Math.max(1, ...returns.map(Math.abs));
  const heatColor = (value) => {
    if (!finite(value)) return "#343a46";
    const alpha = .3 + Math.min(.55, Math.abs(Number(value)) / magnitude * .55);
    return Number(value) >= 0 ? `rgba(8,153,129,${alpha})` : `rgba(242,54,69,${alpha})`;
  };
  if (!sized.length) {
    chartNode("etf-components-chart", {
      backgroundColor: "transparent",
      title: { text: "Brak kapitalizacji / obrotu dla składników indeksu", left: "center", top: "middle", textStyle: { color: "#9cb0d1", fontSize: 12, fontWeight: "normal" } },
      series: [],
    });
  } else {
    const chart = chartNode("etf-components-chart", {
      backgroundColor: "transparent",
      tooltip: {
        formatter: ({ data }) => `${esc(data.currentTicker)} · ${esc(data.fullName)}<br/>${periodName}: ${pct(data.change, true)}<br/>${sizeKey === "mcap_mln" ? "Kapitalizacja" : "Obrót 20D"}: ${sizeKey === "mcap_mln" ? `${num(data.size, 0)} mln zł` : `${num(data.size, 0)} zł`}`,
      },
      series: [{
        type: "treemap",
        data: sized.map((company) => ({
          name: company.current_ticker || company.ticker,
          ticker: company.ticker,
          currentTicker: company.current_ticker || company.ticker,
          fullName: company.current_name || company.name || "",
          size: Number(company[sizeKey]),
          change: finite(company[periodKey]) ? Number(company[periodKey]) : null,
          value: Number(company[sizeKey]),
          itemStyle: { color: heatColor(company[periodKey]), borderColor: "#000000", borderWidth: 2 },
        })),
        visibleMin: 1,
        squareRatio: 1.1,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        label: { show: true, color: "#f4f6f9", fontFamily: "Inter", fontSize: 11, formatter: "{b}" },
        upperLabel: { show: false },
        levels: [{ itemStyle: { borderWidth: 2, gapWidth: 2, borderColor: "#000000" } }],
      }],
    });
    chart?.off("click");
    chart?.on("click", (params) => {
      if (params.data?.ticker) window.location.href = `stocks.html?symbol=${encodeURIComponent(params.data.ticker)}`;
    });
  }
  const bySize = [...constituents].filter((company) => finite(company.mcap_mln)).sort((a, b) => Number(b.mcap_mln) - Number(a.mcap_mln)).slice(0, 5);
  const movers = [...constituents].filter((company) => finite(company[periodKey])).sort((a, b) => Number(b[periodKey]) - Number(a[periodKey]));
  renderConstituentList("etf-components-largest", bySize, "mcap_mln");
  renderConstituentList("etf-components-gainers", movers.filter((company) => Number(company[periodKey]) > 0).slice(0, 5), periodKey);
  renderConstituentList("etf-components-losers", movers.filter((company) => Number(company[periodKey]) < 0).slice(-5).reverse(), periodKey);

  const constituentTickers = new Set(constituents.flatMap((company) => [company.ticker, company.current_ticker, ...(company.ticker_aliases || [])].filter(Boolean).map((value) => String(value).toUpperCase())));
  const news = (newsBundle?.items || []).filter((entry) => (entry.tickers || []).some((ticker) => constituentTickers.has(String(ticker).toUpperCase())))
    .filter((entry) => entry.published_at && !Number.isNaN(Date.parse(entry.published_at)) && Date.parse(entry.published_at) <= Date.now())
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).slice(0, 4);
  const newsTarget = document.getElementById("etf-components-news");
  if (newsBundleError) newsTarget.innerHTML = `<p class="etf-constituent-empty">Nie można wczytać news_bundle.json: ${esc(newsBundleError)}</p>`;
  else newsTarget.innerHTML = news.length ? news.map((entry) => {
    const date = new Date(entry.published_at).toLocaleDateString("pl-PL");
    const link = /^https:\/\//i.test(entry.url || "");
    return `<article class="etf-constituent-news"><small>${esc(date)} · ${esc(entry.source || "")} · ${esc((entry.tickers || []).join(", "))}</small><strong>${link ? `<a href="${esc(entry.url)}" target="_blank" rel="noopener noreferrer">${esc(entry.title || "Wiadomość")}</a>` : esc(entry.title || "Wiadomość")}</strong></article>`;
  }).join("") : '<p class="etf-constituent-empty">Brak dopasowanych wiadomości w lokalnym pakiecie.</p>';
}

function profileItem(label, value, link = null) {
  const content = link && /^https:\/\//i.test(link)
    ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(value || "Karta funduszu")}</a>`
    : esc(value ?? "—");
  return `<div class="etf-profile-item"><small>${esc(label)}</small><strong>${content}</strong></div>`;
}

function renderCompany(detail) {
  const item = etfs.find((record) => record.ticker === detail.ticker);
  if (!item) return;
  activeTicker = item.ticker;
  activeDetail = detail;
  const initials = String(item.issuer || item.ticker).replace(/[^A-Z0-9]/gi, "").slice(0, 2).toUpperCase();
  document.getElementById("etf-issuer-badge").textContent = initials || "ETF";
  document.getElementById("etf-card-title").textContent = item.name || item.ticker;
  document.getElementById("etf-card-meta").textContent = `${item.ticker} · ${item.market_venue || "—"} · ${item.exposure_region || "—"}`;
  document.getElementById("etf-chart-date").textContent = item.as_of_date ? `Ostatnia sesja: ${item.as_of_date}` : "Brak notowań";
  document.getElementById("etf-card-price").innerHTML = `<strong>${money(item.price, item.currency)}</strong><small class="${finite(item.perf_1d_pct) ? (item.perf_1d_pct >= 0 ? "etf-trend-up" : "etf-trend-down") : "etf-muted"}">${pct(item.perf_1d_pct, true)} · 1D</small>`;
  const overview = [
    ["Zwrot 1Y", pct(item.perf_1y_pct, true)],
    ["TER", finite(item.ter_pct) ? pct(item.ter_pct) : "Brak danych w pakiecie"],
    ["Zmienność", pct(item.vol_annual_pct)],
    ["Max drawdown", pct(item.max_drawdown_pct, true)],
    ["Sharpe", num(item.sharpe_ratio)],
  ];
  document.getElementById("etf-card-overview").innerHTML = overview.map(([label, value]) => `<div class="spot-cell"><span class="kpi-lbl">${esc(label)}</span><strong class="spot-ticker">${esc(value)}</strong></div>`).join("");
  const meta = item;
  document.getElementById("etf-profile").innerHTML = [
    profileItem("Co śledzi", meta.short_description || meta.tracked_index),
    profileItem("Emitent", meta.issuer),
    profileItem("Indeks bazowy", meta.tracked_index),
    profileItem("Replikacja", meta.replication),
    profileItem("Polityka wypłat", meta.distribution),
    profileItem("Opłata za zarządzanie i administrację", finite(meta.mgmt_fee_pct) ? pct(meta.mgmt_fee_pct) : null),
    profileItem("Źródło TER", meta.ter_source_url ? `Emitent · ${meta.metadata_as_of || "data nieznana"}` : null, meta.ter_source_url),
    profileItem("Waluta / hedge PLN", meta.fx_note || (meta.currency == null ? null : `${meta.currency} · ${meta.pln_hedged == null ? "—" : meta.pln_hedged ? "PLN-Hedged" : "bez hedge"}`)),
    profileItem("IKE / IKZE", meta.ike_ikze_eligible == null ? null : meta.ike_ikze_eligible ? "Dostępny (IKE / IKZE)" : "Niepotwierdzony"),
    profileItem("Karta funduszu", meta.factsheet_url ? "Otwórz dokument" : null, meta.factsheet_url),
  ].join("");
  document.getElementById("etf-company-select").value = item.ticker;
  renderAssetActions(item.ticker);
  renderEtfConstituents(item);
  renderTechSummary(item);
  renderCompanyCharts();
}

async function openEtf(ticker) {
  try {
    const detail = await loadDetail(ticker);
    setTab("company");
    renderCompany(detail);
    requestAnimationFrame(() => resizeCharts());
  } catch (error) {
    status(error.message, true);
  }
}

function rangeHistory(history) {
  const counts = { "1M": 21, "3M": 63, "6M": 126, "1Y": 252, "3Y": 756 };
  return chartRange === "MAX" ? history : history.slice(-Math.min(history.length, counts[chartRange] || history.length));
}

function chartNode(id, option) {
  if (!globalThis.echarts) {
    status("Biblioteka wykresów ECharts nie została załadowana.", true);
    return null;
  }
  const element = document.getElementById(id);
  if (!element) return null;
  let chart = chartInstances.get(id);
  if (!chart || chart.isDisposed()) {
    chart = globalThis.echarts.init(element, "dark");
    chartInstances.set(id, chart);
  }
  chart.setOption(option, true);
  return chart;
}

function priceChartOption(history, item, detail) {
  const dates = history.map((row) => row.trade_date);
  const prices = history.map((row) => row.close);
  const volume = history.map((row, index) => ({
    value: row.volume,
    itemStyle: { color: index === 0 || row.close >= history[index - 1].close ? "#089981" : "#f23645" },
  }));
  const series = [];
  if (chartMode === "candles") {
    series.push({
      name: item.ticker,
      type: "candlestick",
      data: history.map((row) => [row.open, row.close, row.low, row.high]),
      itemStyle: { color: "#089981", color0: "#f23645", borderColor: "#089981", borderColor0: "#f23645" },
    });
  } else {
    series.push({ name: item.ticker, type: "line", data: prices, showSymbol: false, lineStyle: { color: "#dce5f5", width: 1.8 }, areaStyle: { color: "rgba(41,98,255,.08)" } });
  }
  const overlayColors = { ema_20: "#ff9800", ema_50: "#2962ff", ema_200: "#38bdf8", sma_50: "#089981", sma_200: "#f23645" };
  for (const key of ["ema_20", "ema_50", "ema_200", "sma_50", "sma_200"]) {
    if (overlays.has(key)) series.push({ name: key.toUpperCase().replace("_", " "), type: "line", data: history.map((row) => row[key]), showSymbol: false, connectNulls: false, lineStyle: { width: 1.2, color: overlayColors[key] } });
  }
  if (overlays.has("bollinger")) {
    for (const [key, label, color] of [
      ["bb_upper", "BB upper", "#9aa7bc"], ["bb_mid", "BB mid", "#72819a"], ["bb_lower", "BB lower", "#9aa7bc"],
    ]) series.push({ name: label, type: "line", data: history.map((row) => row[key]), showSymbol: false, connectNulls: false, lineStyle: { width: 1, type: "dashed", color } });
  }
  const setup = detail.technical?.setup || {};
  const lines = [];
  if (overlays.has("fibonacci")) {
    Object.entries(setup.fib_levels || {}).forEach(([ratio, value]) => {
      if (finite(value)) lines.push({ name: `Fib ${ratio}`, yAxis: Number(value), lineStyle: { color: "#68758a", type: "dashed", width: 1 }, label: { formatter: `Fib ${ratio}`, color: "#aeb7c5", fontSize: 9 } });
    });
  }
  if (overlays.has("sl_tp")) {
    for (const [key, label, color] of [["stop_loss", "SL", "#f23645"], ["take_profit", "TP", "#089981"]]) {
      if (finite(setup[key])) lines.push({ name: label, yAxis: Number(setup[key]), lineStyle: { color, type: "dashed", width: 1.2 }, label: { formatter: `${label} ${num(setup[key])}`, color, fontSize: 10 } });
    }
  }
  if (lines.length) series[0].markLine = { symbol: ["none", "none"], silent: true, data: lines };
  for (const benchmarkName of selectedBenchmarks) {
    const benchmark = portfolioBundle?.benchmarks?.[benchmarkName];
    if (!benchmark?.dates?.length || !benchmark.closes?.length) continue;
    const map = new Map(benchmark.dates.map((date, index) => [date, benchmark.closes[index]]));
    const matching = dates.map((date) => map.get(date));
    const base = matching.find((value) => finite(value));
    if (!finite(base) || Number(base) === 0) continue;
    series.push({
      name: `${benchmarkName} · baza 100`, type: "line", yAxisIndex: 2,
      data: matching.map((value) => finite(value) ? Number(value) / Number(base) * 100 : null),
      showSymbol: false, connectNulls: false, lineStyle: { width: 1.4, type: "dashed", color: riskColors[benchmarkName] || "#ff9800" },
    });
  }
  series.push({ name: "Wolumen", type: "bar", xAxisIndex: 1, yAxisIndex: 1, data: volume, barMaxWidth: 6, itemStyle: { opacity: .65 } });
  return {
    backgroundColor: "transparent",
    animation: false,
    legend: { top: 0, textStyle: { color: "#aeb7c5", fontSize: 10 } },
    grid: [{ left: 58, right: 68, top: 34, height: "64%" }, { left: 58, right: 68, top: "79%", height: "12%" }],
    tooltip: { trigger: "axis", axisPointer: { type: "cross" } },
    xAxis: [
      { type: "category", data: dates, boundaryGap: chartMode === "candles", axisLabel: { color: "#8b949e", hideOverlap: true, fontSize: 9 }, axisLine: { lineStyle: { color: "#2a2e39" } }, gridIndex: 0 },
      { type: "category", data: dates, axisLabel: { show: false }, axisLine: { show: false }, axisTick: { show: false }, gridIndex: 1 },
    ],
    yAxis: [
      { scale: true, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e", fontSize: 9 }, gridIndex: 0 },
      { scale: true, show: false, gridIndex: 1 },
      { min: 0, max: "dataMax", show: false, gridIndex: 0 },
    ],
    dataZoom: [{ type: "inside", xAxisIndex: [0, 1], start: Math.max(0, 100 - 100 * Math.min(1, 180 / Math.max(1, history.length))), end: 100 }],
    series,
  };
}

function renderTechSummary(item) {
  const setup = activeDetail?.technical?.setup || {};
  const trend = finite(item.dist_ema200_pct)
    ? Number(item.dist_ema200_pct) > 0 ? "Byczy" : Number(item.dist_ema200_pct) < -2 ? "Niedźwiedzi" : "Neutralny"
    : "—";
  const pairs = [
    ["RSI (14)", num(item.rsi_14)],
    ["MACD", finite(item.macd) && finite(item.macd_signal) ? (item.macd > item.macd_signal ? "Byczy" : "Niedźwiedzi") : "—"],
    ["ATR (14)", finite(item.atr_14) ? `${num(item.atr_14)} · ${pct(item.atr_pct)}` : "—"],
    ["Trend vs EMA200", trend],
    ["Stop-Loss", money(setup.stop_loss, item.currency)],
    ["Take-Profit", money(setup.take_profit, item.currency)],
    ["Risk / Reward", num(setup.risk_reward)],
    ["Fibo 0.618", money(setup.fib_levels?.["0.618"], item.currency)],
  ];
  document.getElementById("etf-tech-summary").innerHTML = pairs.map(([label, value]) => `
    <div class="etf-tech-chip"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>
  `).join("");
}

function renderIndicatorPanels(history) {
  const target = document.getElementById("etf-tech-panels");
  target.innerHTML = [...indicatorPanels].map((panel) => `
    <div class="etf-tech-panel"><h3>${panel === "rsi" ? "RSI (14)" : panel === "macd" ? "MACD (12, 26, 9)" : "ATR (14)"}</h3>
      <div id="etf-panel-${panel}" class="etf-tech-panel-chart"></div></div>
  `).join("");
  for (const [id, chart] of [...chartInstances]) {
    if (id.startsWith("etf-panel-") && !indicatorPanels.has(id.replace("etf-panel-", ""))) {
      chart.dispose();
      chartInstances.delete(id);
    }
  }
  const dates = history.map((row) => row.trade_date);
  if (indicatorPanels.has("rsi")) {
    chartNode("etf-panel-rsi", {
      backgroundColor: "transparent", grid: { left: 52, right: 18, top: 18, bottom: 20 },
      tooltip: { trigger: "axis" }, xAxis: { type: "category", data: dates, axisLabel: { color: "#8b949e", hideOverlap: true } },
      yAxis: { min: 0, max: 100, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e" } },
      series: [{ name: "RSI", type: "line", data: history.map((row) => row.rsi_14), showSymbol: false, lineStyle: { color: "#38bdf8" }, markLine: { symbol: "none", lineStyle: { color: "#596477", type: "dashed" }, data: [{ yAxis: 70 }, { yAxis: 30 }] } }],
    });
  }
  if (indicatorPanels.has("macd")) {
    chartNode("etf-panel-macd", {
      backgroundColor: "transparent", grid: { left: 52, right: 18, top: 18, bottom: 20 },
      tooltip: { trigger: "axis" }, legend: { top: 0, textStyle: { color: "#8b949e" } },
      xAxis: { type: "category", data: dates, axisLabel: { color: "#8b949e", hideOverlap: true } },
      yAxis: { scale: true, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e" } },
      series: [
        { name: "MACD", type: "line", data: history.map((row) => row.macd), showSymbol: false, lineStyle: { color: "#2962ff" } },
        { name: "Signal", type: "line", data: history.map((row) => row.macd_signal), showSymbol: false, lineStyle: { color: "#ff9800" } },
        { name: "Histogram", type: "bar", data: history.map((row) => ({ value: row.macd_hist, itemStyle: { color: Number(row.macd_hist) >= 0 ? "#089981" : "#f23645" } })) },
      ],
    });
  }
  if (indicatorPanels.has("atr")) {
    chartNode("etf-panel-atr", {
      backgroundColor: "transparent", grid: { left: 52, right: 18, top: 18, bottom: 20 },
      tooltip: { trigger: "axis" }, xAxis: { type: "category", data: dates, axisLabel: { color: "#8b949e", hideOverlap: true } },
      yAxis: { scale: true, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e" } },
      series: [{ name: "ATR 14", type: "line", data: history.map((row) => row.atr_14), showSymbol: false, lineStyle: { color: "#ff9800" } }],
    });
  }
}

function riskTable(item) {
  const rows = [
    ["CAGR 3Y", pct(item.cagr_3y_pct, true)],
    ["Zmienność roczna", pct(item.vol_annual_pct)],
    ["Sharpe · rf NBP", num(item.sharpe_ratio)],
    ["Sortino", num(item.sortino_ratio)],
    ["Calmar", num(item.calmar_ratio)],
    ["Max drawdown", pct(item.max_drawdown_pct, true)],
    ["Najlepszy miesiąc", pct(item.best_month_pct, true)],
    ["Najgorszy miesiąc", pct(item.worst_month_pct, true)],
    ["VaR 95% · 1D", pct(item.var_95_daily_pct)],
    ["Korelacja z WIG20", num(item.correlation_wig20)],
    ["Beta vs WIG20", num(item.beta_wig20)],
  ];
  return `<table class="term-table"><thead><tr><th>Metryka</th><th class="num">Wartość</th></tr></thead><tbody>${rows.map(([label, value]) => `<tr><td>${esc(label)}</td><td class="num">${esc(value)}</td></tr>`).join("")}</tbody></table>`;
}

function renderCompanyCharts() {
  if (!activeDetail || activeTab !== "company") return;
  const item = etfs.find((record) => record.ticker === activeTicker);
  const history = rangeHistory(activeDetail.history || []);
  if (!history.length) {
    for (const id of ["etf-price-chart", "etf-drawdown-chart", "etf-annual-chart"]) {
      const chart = chartInstances.get(id);
      if (chart && !chart.isDisposed()) chart.dispose();
      chartInstances.delete(id);
    }
    document.getElementById("etf-price-chart").innerHTML = `<div class="etf-no-data">Brak zweryfikowanej historii notowań dla tego ETF-u. Cena i wskaźniki pozostają niedostępne.</div>`;
    document.getElementById("etf-tech-panels").innerHTML = "";
    document.getElementById("etf-risk-table").innerHTML = riskTable(item);
    return;
  }
  document.getElementById("etf-price-chart").innerHTML = "";
  chartNode("etf-price-chart", priceChartOption(history, item, activeDetail));
  renderIndicatorPanels(history);
  document.getElementById("etf-risk-table").innerHTML = riskTable(item);
  const drawdown = activeDetail.drawdown || [];
  const drawdownMap = new Map(drawdown.map((point) => [point.trade_date, point.drawdown_pct]));
  const ddPoints = history.map((point) => [point.trade_date, drawdownMap.get(point.trade_date) ?? point.drawdown_pct]);
  chartNode("etf-drawdown-chart", {
    backgroundColor: "transparent", grid: { left: 56, right: 20, top: 18, bottom: 24 },
    tooltip: { trigger: "axis" }, xAxis: { type: "category", data: ddPoints.map((point) => point[0]), axisLabel: { color: "#8b949e", hideOverlap: true } },
    yAxis: { max: 0, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e", formatter: "{value}%" } },
    series: [{ name: "Drawdown", type: "line", data: ddPoints.map((point) => point[1]), showSymbol: false, lineStyle: { color: "#f23645" }, areaStyle: { color: "rgba(242,54,69,.20)" } }],
  });
  const annual = activeDetail.annual_returns || [];
  chartNode("etf-annual-chart", {
    backgroundColor: "transparent", grid: { left: 56, right: 20, top: 18, bottom: 26 },
    tooltip: { trigger: "axis", valueFormatter: (value) => pct(value, true) },
    xAxis: { type: "category", data: annual.map((row) => `${row.year}${row.partial ? "*" : ""}`), axisLabel: { color: "#8b949e" } },
    yAxis: { splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e", formatter: "{value}%" } },
    series: [{ type: "bar", data: annual.map((row) => ({ value: row.return_pct, itemStyle: { color: Number(row.return_pct) >= 0 ? "#089981" : "#f23645" } })), barMaxWidth: 34 }],
  });
}

function bindCompanyControls() {
  const select = document.getElementById("etf-company-select");
  select.innerHTML = etfs.map((item) => `<option value="${esc(item.ticker)}">${esc(item.ticker)} · ${esc(item.name || "")}</option>`).join("");
  select.addEventListener("change", () => openEtf(select.value));
  document.querySelectorAll("[data-etf-chart]").forEach((button) => button.addEventListener("click", () => {
    chartMode = button.dataset.etfChart;
    document.querySelectorAll("[data-etf-chart]").forEach((item) => item.classList.toggle("is-active", item === button));
    renderCompanyCharts();
  }));
  document.querySelectorAll("[data-etf-range]").forEach((button) => button.addEventListener("click", () => {
    chartRange = button.dataset.etfRange;
    document.querySelectorAll("[data-etf-range]").forEach((item) => item.classList.toggle("is-active", item === button));
    renderCompanyCharts();
  }));
  document.querySelectorAll("[data-etf-heat-size]").forEach((button) => button.addEventListener("click", () => {
    heatSizeKey = button.dataset.etfHeatSize;
    document.querySelectorAll("[data-etf-heat-size]").forEach((item) => item.classList.toggle("is-active", item === button));
    if (activeTicker) renderEtfConstituents(etfs.find((item) => item.ticker === activeTicker));
  }));
  document.querySelectorAll("[data-etf-heat-period]").forEach((button) => button.addEventListener("click", () => {
    heatPeriodKey = button.dataset.etfHeatPeriod;
    document.querySelectorAll("[data-etf-heat-period]").forEach((item) => item.classList.toggle("is-active", item === button));
    if (activeTicker) renderEtfConstituents(etfs.find((item) => item.ticker === activeTicker));
  }));
  document.getElementById("etf-constituents").addEventListener("click", (event) => {
    const button = event.target.closest("[data-etf-stock-ticker]");
    if (button) window.location.href = `stocks.html?symbol=${encodeURIComponent(button.dataset.etfStockTicker)}`;
  });
  document.getElementById("etf-indicator-btn").addEventListener("click", (event) => {
    const popover = document.getElementById("etf-indicator-popover");
    const open = popover.classList.toggle("hidden") === false;
    event.currentTarget.setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-etf-overlay]").forEach((input) => input.addEventListener("change", () => {
    if (input.checked) overlays.add(input.dataset.etfOverlay);
    else overlays.delete(input.dataset.etfOverlay);
    renderCompanyCharts();
  }));
  document.querySelectorAll("[data-etf-panel]").forEach((input) => input.addEventListener("change", () => {
    if (input.checked) indicatorPanels.add(input.dataset.etfPanel);
    else indicatorPanels.delete(input.dataset.etfPanel);
    renderCompanyCharts();
  }));
  document.querySelectorAll("[data-etf-benchmark]").forEach((input) => input.addEventListener("change", () => {
    if (input.checked) selectedBenchmarks.add(input.dataset.etfBenchmark);
    else selectedBenchmarks.delete(input.dataset.etfBenchmark);
    renderCompanyCharts();
  }));
  document.addEventListener("click", (event) => {
    const picker = document.getElementById("etf-indicator-picker");
    if (!picker.contains(event.target)) {
      document.getElementById("etf-indicator-popover").classList.add("hidden");
      document.getElementById("etf-indicator-btn").setAttribute("aria-expanded", "false");
    }
  });
}

function dcaSimulation(years, annualReturn, ter, fee, initial, monthly, account) {
  const grossMonthly = Math.pow(1 + annualReturn / 100, 1 / 12) - 1;
  const netMonthly = Math.pow(Math.max(0.000001, (1 + annualReturn / 100) * (1 - ter / 100)), 1 / 12) - 1;
  let balance = initial * (1 - fee / 100);
  let withoutTer = balance;
  const totalContributions = initial + monthly * years * 12;
  const annualValues = [{ year: 0, balance }];
  for (let month = 1; month <= years * 12; month += 1) {
    balance = balance * (1 + netMonthly) + monthly * (1 - fee / 100);
    withoutTer = withoutTer * (1 + grossMonthly) + monthly * (1 - fee / 100);
    if (month % 12 === 0) annualValues.push({ year: month / 12, balance });
  }
  const profit = Math.max(0, balance - totalContributions);
  const taxRate = account === "ike" ? 0 : account === "ikze" ? 0.1 : 0.19;
  const tax = account === "ikze" ? balance * taxRate : profit * taxRate;
  const afterTax = balance - tax;
  return {
    nominal: afterTax,
    beforeTax: balance,
    real: afterTax / Math.pow(1 + Number(document.getElementById("dca-inflation").value || 0) / 100, years),
    contributions: totalContributions,
    profit: afterTax - totalContributions,
    terCost: Math.max(0, withoutTer - balance),
    tax,
    annualValues,
  };
}

function dcaValues() {
  const value = (id) => Number(document.getElementById(id).value);
  if (!document.getElementById("dca-return").value.trim()
      || !document.getElementById("dca-ter").value.trim()) {
    throw new Error("Wpisz oczekiwaną stopę zwrotu i TER. Niepotwierdzone parametry nie są przyjmowane jako zero.");
  }
  const values = {
    initial: value("dca-initial"),
    monthly: value("dca-monthly"),
    years: value("dca-years"),
    annualReturn: value("dca-return"),
    ter: value("dca-ter"),
    fee: value("dca-fee"),
    inflation: value("dca-inflation"),
  };
  if (Object.values(values).some((number) => !Number.isFinite(number))
      || values.initial < 0 || values.monthly < 0 || values.years < 1 || values.years > 50
      || values.annualReturn <= -100 || values.ter < 0 || values.ter >= 100
      || values.fee < 0 || values.fee >= 100 || values.inflation <= -100) {
    throw new Error("Sprawdź parametry kalkulatora: kwoty i koszty muszą być poprawnymi wartościami.");
  }
  return values;
}

function calculateDca() {
  if (!document.getElementById("dca-results")) return;
  try {
    const input = dcaValues();
    const account = document.getElementById("dca-account").value;
    const selected = dcaSimulation(input.years, input.annualReturn, input.ter, input.fee, input.initial, input.monthly, account);
    const belka = dcaSimulation(input.years, input.annualReturn, input.ter, input.fee, input.initial, input.monthly, "belka");
    const ike = dcaSimulation(input.years, input.annualReturn, input.ter, input.fee, input.initial, input.monthly, "ike");
    const ikze = dcaSimulation(input.years, input.annualReturn, input.ter, input.fee, input.initial, input.monthly, "ikze");
    const selectedLabel = { belka: "Belka 19%", ike: "IKE 0%", ikze: "IKZE 10%" }[account];
    const cards = [
      ["Wartość końcowa · nominalna", selected.nominal],
      ["Wartość końcowa · realna", selected.real],
      ["Suma wpłat", selected.contributions],
      ["Zysk netto po podatku", selected.profit],
      ["Koszt TER · utracony efekt składanego", selected.terCost],
      ["Oszczędność IKE vs Belka", Math.max(0, ike.nominal - belka.nominal)],
    ];
    document.getElementById("dca-results").innerHTML = cards.map(([label, value]) => `
      <div class="etf-result-card"><small>${esc(label)}</small><strong>${money(value)}</strong></div>
    `).join("");
    const year = input.years;
    const growth = selected.annualValues;
    chartNode("dca-growth-chart", {
      backgroundColor: "transparent", grid: { left: 64, right: 20, top: 25, bottom: 28 },
      tooltip: { trigger: "axis", valueFormatter: (value) => money(value) },
      legend: { top: 0, textStyle: { color: "#aeb7c5" } },
      xAxis: { type: "category", data: growth.map((row) => row.year), name: "Rok", axisLabel: { color: "#8b949e" } },
      yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: (value) => integerFormat.format(value) }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [
        { name: "Wartość", type: "line", data: growth.map((row) => row.balance), smooth: true, areaStyle: { opacity: .12 }, lineStyle: { color: "#2962ff" } },
        { name: "Wpłaty", type: "line", data: growth.map((row) => input.initial + input.monthly * row.year * 12), showSymbol: false, lineStyle: { type: "dashed", color: "#8b949e" } },
      ],
    });
    const accountResults = [belka, ike, ikze];
    chartNode("dca-account-chart", {
      backgroundColor: "transparent", grid: { left: 56, right: 18, top: 20, bottom: 24 },
      tooltip: { trigger: "axis", valueFormatter: (value) => money(value) },
      xAxis: { type: "category", data: ["Belka 19%", "IKE 0%", "IKZE 10%"], axisLabel: { color: "#aeb7c5" } },
      yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [{ type: "bar", data: accountResults.map((result, index) => ({ value: result.nominal, itemStyle: { color: ["#ff9800", "#089981", "#2962ff"][index] } })) }],
    });
    const horizons = [...new Set([5, 10, 15, 20, 30, year].filter((value) => value <= 50))].sort((a, b) => a - b);
    const rates = [3, 5, 7, 9, 11];
    const table = `<table class="term-table"><thead><tr><th>Horyzont</th>${rates.map((rate) => `<th class="num">${rate}%</th>`).join("")}</tr></thead><tbody>
      ${horizons.map((horizon) => `<tr><th>${horizon} lat</th>${rates.map((rate) => {
        const result = dcaSimulation(horizon, rate, input.ter, input.fee, input.initial, input.monthly, account).nominal;
        const diff = result - selected.nominal;
        const color = diff >= 0 ? `rgba(8,153,129,${Math.min(.24, .08 + Math.abs(diff) / Math.max(1, selected.nominal) * .12)})` : `rgba(242,54,69,${Math.min(.24, .08 + Math.abs(diff) / Math.max(1, selected.nominal) * .12)})`;
        const base = horizon === year && rate === input.annualReturn;
        return `<td class="num" style="background:${base ? "rgba(41,98,255,.35)" : color}">${money(result)}</td>`;
      }).join("")}</tr>`).join("")}
    </tbody></table><p class="pf-footnote">Wariant wprowadzonych założeń: ${esc(selectedLabel)}. Symulacja ma charakter ilustracyjny.</p>`;
    document.getElementById("dca-sensitivity").innerHTML = table;
  } catch (error) {
    document.getElementById("dca-results").innerHTML = `<div class="etf-no-data">${esc(error.message)}</div>`;
  }
}

function bindCalculator() {
  document.getElementById("dca-calculate").addEventListener("click", calculateDca);
  document.getElementById("dca-account").addEventListener("change", calculateDca);
  document.getElementById("etf-load-parameters").addEventListener("click", () => {
    const item = etfs.find((record) => record.ticker === activeTicker);
    if (!item) {
      status("Wybierz ETF na karcie, aby załadować jego parametry.", true);
      return;
    }
    document.getElementById("dca-ter").value = finite(item.ter_pct) ? item.ter_pct : "";
    document.getElementById("dca-return").value = finite(item.cagr_3y_pct) ? Number(item.cagr_3y_pct).toFixed(2) : "";
    calculateDca();
    status(`Załadowano dostępne parametry ${item.ticker}; brakujące wartości pozostawiono puste.`);
  });
}

function populateCompareSelects() {
  const options = etfs.map((item) => `<option value="${esc(item.ticker)}">${esc(item.ticker)} · ${esc(item.name || "")}</option>`).join("");
  const selects = [...document.querySelectorAll(".etf-compare-select")];
  const preferred = ["ETFBM40TR", "ETFBW20TR", "ETFBSPXPL", "ETFBCASH"];
  selects.forEach((select, index) => {
    select.innerHTML = `<option value="">— brak —</option>${options}`;
    const preferredTicker = preferred[index];
    select.value = etfs.some((item) => item.ticker === preferredTicker) ? preferredTicker : (etfs[index]?.ticker || "");
    select.addEventListener("change", renderComparison);
  });
}

function selectedEtfs() {
  return [...document.querySelectorAll(".etf-compare-select")].map((select) => select.value).filter(Boolean)
    .filter((ticker, index, list) => list.indexOf(ticker) === index);
}

function dailyReturnsByDate(history) {
  const output = new Map();
  for (let index = 1; index < history.length; index += 1) {
    const previous = Number(history[index - 1].close);
    const current = Number(history[index].close);
    if (previous > 0 && Number.isFinite(current)) output.set(history[index].trade_date, current / previous - 1);
  }
  return output;
}

async function renderComparison() {
  if (activeTab !== "compare") return;
  const tickers = selectedEtfs();
  const details = await Promise.all(tickers.map((ticker) => loadDetail(ticker)));
  const byTicker = new Map(details.map((detail) => [detail.ticker, detail]));
  const histories = tickers.map((ticker) => (byTicker.get(ticker)?.history || []).filter((row) => finite(row.close)));
  const dateSets = histories.map((history) => new Set(history.map((row) => row.trade_date)));
  const commonDates = histories.length
    ? [...dateSets[0]].filter((date) => dateSets.every((set) => set.has(date))).sort()
    : [];
  const colors = ["#2962ff", "#089981", "#ff9800", "#38bdf8"];
  chartNode("etf-compare-chart", {
    backgroundColor: "transparent", grid: { left: 58, right: 20, top: 30, bottom: 28 },
    tooltip: { trigger: "axis" }, legend: { top: 0, textStyle: { color: "#aeb7c5" } },
    xAxis: { type: "category", data: commonDates, axisLabel: { color: "#8b949e", hideOverlap: true } },
    yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    dataZoom: [{ type: "inside" }],
    series: tickers.map((ticker, index) => {
      const history = histories[index];
      const closeMap = new Map(history.map((row) => [row.trade_date, Number(row.close)]));
      const base = commonDates.length ? closeMap.get(commonDates[0]) : null;
      return { name: ticker, type: "line", data: commonDates.map((date) => finite(base) ? closeMap.get(date) / base * 100 : null), showSymbol: false, lineStyle: { color: colors[index], width: 1.7 } };
    }),
  });

  const ddSeries = tickers.map((ticker, index) => {
    const closeMap = new Map(histories[index].map((row) => [row.trade_date, Number(row.close)]));
    let peak = 0;
    return {
      name: ticker,
      type: "line",
      data: commonDates.map((date) => {
        const value = closeMap.get(date);
        if (!finite(value)) return null;
        peak = Math.max(peak, value);
        return (value / peak - 1) * 100;
      }),
      showSymbol: false,
      lineStyle: { color: colors[index] },
    };
  });
  chartNode("etf-compare-drawdown", {
    backgroundColor: "transparent", grid: { left: 56, right: 18, top: 24, bottom: 24 },
    tooltip: { trigger: "axis" }, legend: { top: 0, textStyle: { color: "#aeb7c5" } },
    xAxis: { type: "category", data: commonDates, axisLabel: { color: "#8b949e", hideOverlap: true } },
    yAxis: { max: 0, axisLabel: { color: "#8b949e", formatter: "{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    series: ddSeries,
  });

  const returnMaps = histories.map(dailyReturnsByDate);
  const correlation = [];
  for (let row = 0; row < tickers.length; row += 1) {
    for (let column = 0; column < tickers.length; column += 1) {
      const overlap = [...returnMaps[row].keys()].filter((date) => returnMaps[column].has(date));
      const left = overlap.map((date) => returnMaps[row].get(date));
      const right = overlap.map((date) => returnMaps[column].get(date));
      const meanLeft = left.reduce((sum, value) => sum + value, 0) / Math.max(1, left.length);
      const meanRight = right.reduce((sum, value) => sum + value, 0) / Math.max(1, right.length);
      const covariance = left.reduce((sum, value, index) => sum + (value - meanLeft) * (right[index] - meanRight), 0);
      const varianceLeft = left.reduce((sum, value) => sum + (value - meanLeft) ** 2, 0);
      const varianceRight = right.reduce((sum, value) => sum + (value - meanRight) ** 2, 0);
      const value = overlap.length > 1 && varianceLeft > 0 && varianceRight > 0
        ? covariance / Math.sqrt(varianceLeft * varianceRight) : null;
      correlation.push([column, row, finite(value) ? Number(value.toFixed(2)) : null]);
    }
  }
  chartNode("etf-correlation-chart", {
    backgroundColor: "transparent", grid: { left: 75, right: 20, top: 20, bottom: 60 },
    tooltip: { position: "top", formatter: (params) => `${tickers[params.value[1]]} / ${tickers[params.value[0]]}: ${num(params.value[2])}` },
    xAxis: { type: "category", data: tickers, axisLabel: { color: "#aeb7c5", rotate: 25 } },
    yAxis: { type: "category", data: tickers, axisLabel: { color: "#aeb7c5" } },
    visualMap: { min: -1, max: 1, calculable: false, orient: "horizontal", left: "center", bottom: 2, inRange: { color: ["#f23645", "#272d38", "#089981"] }, textStyle: { color: "#8b949e" } },
    series: [{ type: "heatmap", data: correlation, label: { show: true, color: "#f0f3fa", formatter: (params) => finite(params.value[2]) ? params.value[2] : "—" }, emphasis: { itemStyle: { borderColor: "#f0f3fa", borderWidth: 1 } } }],
  });
  const fields = [
    ["TER", (item) => pct(item.ter_pct)], ["1Y", (item) => pct(item.perf_1y_pct, true)],
    ["CAGR 3Y", (item) => pct(item.cagr_3y_pct, true)], ["Zmienność", (item) => pct(item.vol_annual_pct)],
    ["Sharpe", (item) => num(item.sharpe_ratio)], ["Max DD", (item) => pct(item.max_drawdown_pct, true)],
    ["Hedge", (item) => item.pln_hedged == null ? "—" : item.pln_hedged ? "Tak" : "Nie"],
    ["Acc / Dist", (item) => item.distribution || "—"],
  ];
  document.getElementById("etf-compare-table").innerHTML = `<table class="term-table"><thead><tr><th>ETF</th>${fields.map(([label]) => `<th class="num">${esc(label)}</th>`).join("")}</tr></thead><tbody>
    ${tickers.map((ticker) => {
      const item = etfs.find((record) => record.ticker === ticker);
      return `<tr><td><button class="etf-inline-link" data-open-etf="${esc(ticker)}" type="button">${esc(ticker)}</button></td>${fields.map(([, formatter]) => `<td class="num">${esc(formatter(item))}</td>`).join("")}</tr>`;
    }).join("")}</tbody></table>`;
  document.querySelectorAll("[data-open-etf]").forEach((button) => button.addEventListener("click", () => openEtf(button.dataset.openEtf)));
}

function renderRiskMap() {
  const exposureGroups = [...new Set(etfs.map((item) => item.exposure_region).filter(Boolean))];
  const data = etfs.filter((item) => finite(item.vol_annual_pct) && (finite(item.perf_1y_pct) || finite(item.cagr_3y_pct)));
  chartNode("etf-risk-map", {
    backgroundColor: "transparent", grid: { left: 68, right: 26, top: 24, bottom: 50 },
    tooltip: { formatter: (params) => {
      const item = params.data.record;
      return `${esc(item.ticker)} · ${esc(item.name || "")}<br/>Zmienność: ${pct(item.vol_annual_pct)}<br/>Zwrot: ${pct(finite(item.perf_1y_pct) ? item.perf_1y_pct : item.cagr_3y_pct, true)}`;
    } },
    xAxis: { name: "Zmienność roczna %", nameLocation: "middle", nameGap: 32, axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    yAxis: { name: "Zwrot 1Y / CAGR %", nameLocation: "middle", nameGap: 48, axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    legend: { top: 0, textStyle: { color: "#aeb7c5" } },
    series: exposureGroups.map((region) => ({
      name: region,
      type: "scatter",
      symbolSize: (value) => Math.max(9, Math.min(20, 8 + Math.sqrt(Number(value[2] || 1)))),
      itemStyle: { color: riskColors[region] || "#8b949e", opacity: .88 },
      data: data.filter((item) => item.exposure_region === region).map((item) => ({
        name: item.ticker,
        value: [item.vol_annual_pct, finite(item.perf_1y_pct) ? item.perf_1y_pct : item.cagr_3y_pct, item.history_count],
        record: item,
      })),
    })),
  });
  const chart = chartInstances.get("etf-risk-map");
  chart?.off("click");
  chart?.on("click", (params) => {
    const ticker = params.data?.record?.ticker;
    if (ticker) openEtf(ticker);
  });
}

function bindCompare() {
  document.getElementById("etf-table-view").addEventListener("click", () => setTableView(false));
  document.getElementById("etf-perspective-view").addEventListener("click", () => setTableView(true));
  document.getElementById("etf-export-csv").addEventListener("click", exportCsv);
  document.getElementById("etf-export-xlsx").addEventListener("click", exportXlsx);
  populateCompareSelects();
}

function setupPopovers() {
  const popover = document.getElementById("etf-info-popover");
  document.addEventListener("click", (event) => {
    const button = event.target.closest(".q-btn[data-title]");
    if (button) {
      document.getElementById("etf-popover-title").textContent = button.dataset.title;
      document.getElementById("etf-popover-body").textContent = button.dataset.desc || "";
      popover.classList.remove("hidden");
      const rect = button.getBoundingClientRect();
      popover.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - 320))}px`;
      popover.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - 190)}px`;
      return;
    }
    if (!event.target.closest("#etf-info-popover")) popover.classList.add("hidden");
  });
  document.getElementById("etf-popover-close").addEventListener("click", () => popover.classList.add("hidden"));
}

function resizeCharts() {
  for (const chart of chartInstances.values()) {
    if (!chart.isDisposed()) chart.resize();
  }
}

function bindWindow() {
  window.addEventListener("resize", resizeCharts);
}

async function init() {
  try {
    const [etfData, portfolioData, stocksData] = await Promise.all([
      fetchJson(BUNDLE_URL),
      fetchJson("data/portfolio_bundle.json"),
      fetchJson(STOCKS_BUNDLE_URL),
    ]);
    bundle = etfData;
    portfolioBundle = portfolioData;
    stockCompanies = Array.isArray(stocksData.companies) ? stocksData.companies : [];
    try {
      newsBundle = await fetchJson("data/news_bundle.json");
    } catch (error) {
      newsBundleError = error.message;
      status(`Wiadomości składników ETF są niedostępne: ${error.message}`, true);
    }
    etfs = Array.isArray(bundle.etfs) ? bundle.etfs : [];
    if (!etfs.length) throw new Error("Pakiet ETF nie zawiera instrumentów.");
    await portfolioStore.initialize(portfolioBundle);
    portfolioReady = true;
    customColumns = loadCustomColumns();
    renderKpis();
    renderColumnTabs();
    bindTabs();
    bindFilters();
    bindCompanyControls();
    bindCalculator();
    bindCompare();
    setupPopovers();
    bindWindow();
    document.querySelectorAll(".q-btn[data-title]").forEach((button) => {
      if (button.closest("#etf-info-popover")) return;
      button.setAttribute("aria-label", button.dataset.title);
    });
    renderScanner();
    const first = etfs.find((item) => Number(item.history_count) > 0) || etfs[0];
    activeTicker = first.ticker;
    document.getElementById("etf-company-select").value = first.ticker;
    const requested = (new URLSearchParams(location.search).get("symbol") || "").toUpperCase();
    if (requested && etfs.some((item) => item.ticker === requested)) await openEtf(requested);
  } catch (error) {
    status(error.message, true);
  }
}

document.addEventListener("DOMContentLoaded", init);
