import { renderPortfolioVisualizerSuite, resizePortfolioVisualizerCharts } from "./portfolio_pv_suite.js?v=1";
import { portfolioStore } from "./portfolio_store.js";
import { computeOptimalWeights, runPortfolioBacktest } from "./portfolio_engine.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const money = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
const percent = (value, digits = 2) => value == null || !Number.isFinite(Number(value)) ? "—" : `${Number(value) > 0 ? "+" : ""}${Number(value).toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const assetLabel = (type) => ({ stock: "Akcja", etf: "ETF", bond: "Obligacja" })[type] || type;

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Nie można załadować ${url} (HTTP ${response.status}).`);
  return response.json();
}

let portfolioBundle;
let stocksBundle;
let bondBundle;
let instruments = [];
let currentAssetType = "all";
let lastResult = null;
let currentEquityMode = "pln";
let chartInstances = {};
let enabledBenchmarks = new Set(["WIG20", "mWIG40", "sWIG80", "WIG"]);
let toastTimer;

function toast(message, error = false) {
  const element = $("#pf-toast");
  element.textContent = message;
  element.classList.toggle("is-error", error);
  element.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.add("hidden"), 3600);
}

function safely(action) {
  try {
    action();
  } catch (error) {
    toast(error.message, true);
  }
}

function activePortfolio() {
  return portfolioStore.getActivePortfolio();
}

function metaFor(position) {
  return instruments.find((item) => item.ticker === position.ticker && item.asset_type === position.asset_type) || {
    ticker: position.ticker, name: position.ticker, asset_type: position.asset_type,
  };
}

function setTab(tab) {
  $$(".cmd-tab[data-tab]").forEach((button) => {
    const active = button.dataset.tab === tab;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  $$("[data-tab-panel]").forEach((panel) => panel.classList.toggle("is-active", panel.dataset.tabPanel === tab));
  Object.values(chartInstances).forEach((chart) => chart?.resize());
  resizePortfolioVisualizerCharts();
}

function setFormValue(id, value) {
  const input = document.getElementById(id);
  if (!input || document.activeElement === input) return;
  if (input.type === "checkbox") input.checked = Boolean(value);
  else input.value = value ?? "";
}

function renderPortfolioSelector() {
  const state = portfolioStore.getState();
  $("#pf-select").innerHTML = state.portfolios.map((portfolio) => (
    `<option value="${esc(portfolio.id)}">${esc(portfolio.name)}</option>`
  )).join("");
  $("#pf-select").value = state.active_portfolio_id;
  renderSettings();
}

function renderSettings() {
  const portfolio = activePortfolio();
  if (!portfolio) return;
  setFormValue("pf-capital", portfolio.initial_capital);
  setFormValue("pf-commission", portfolio.fee_commission_pct);
  setFormValue("pf-ter", portfolio.fee_ter_annual_pct);
  setFormValue("pf-short-cost", portfolio.short_borrow_annual_pct);
  setFormValue("pf-belka", portfolio.tax_belka);
  setFormValue("pf-duration-sensitivity", portfolio.duration_sensitivity);
  setFormValue("pf-benchmark", portfolio.benchmark_main);
  setFormValue("pf-rebalance", portfolio.rebalance_freq);
  setFormValue("pf-alloc-mode", portfolio.alloc_mode);
  setFormValue("pf-max-weight", portfolio.max_weight_pct);
  setFormValue("pf-optimizer-cap", portfolio.max_weight_pct);
}

function renderPositions() {
  const portfolio = activePortfolio();
  const body = $("#pf-positions");
  if (!portfolio?.positions.length) {
    body.innerHTML = `<tr><td colspan="8" class="pf-empty-cell">Dodaj instrument, aby rozpocząć budowę portfela.</td></tr>`;
    $("#pf-weight-sum").textContent = "0,00%";
    $("#pf-weight-sum").classList.remove("is-balanced", "is-unbalanced");
    renderAllocation();
    return;
  }
  const total = portfolio.positions.reduce((sum, position) => sum + Number(position.weight_pct || 0), 0);
  const balanced = Math.abs(total - 100) < 0.02;
  $("#pf-weight-sum").textContent = `Suma wag: ${number.format(total)}%`;
  $("#pf-weight-sum").classList.toggle("is-balanced", balanced);
  $("#pf-weight-sum").classList.toggle("is-unbalanced", !balanced);
  body.innerHTML = portfolio.positions.map((position) => {
    const meta = metaFor(position);
    const weight = Number(position.weight_pct || 0);
    const risk = lastResult?.assets?.find((item) => item.ticker === position.ticker && item.asset_type === position.asset_type)?.risk_contribution_pct;
    const returns = meta.perf_1y_pct ?? meta.perf_1m_pct;
    return `<tr data-ticker="${esc(position.ticker)}" data-asset-type="${esc(position.asset_type)}">
      <td><span class="pf-instrument"><span class="pf-symbol">${esc(position.ticker.slice(0, 3))}</span><span><b>${esc(position.ticker)}</b><small>${esc(meta.name || "")}</small></span></span></td>
      <td><span class="pf-class-tag ${esc(position.asset_type)}">${esc(assetLabel(position.asset_type))}</span></td>
      <td>${position.asset_type === "bond" ? '<span class="text-muted">LONG</span>' : `<select class="pf-side" aria-label="Kierunek ${esc(position.ticker)}"><option value="LONG" ${position.side !== "SHORT" ? "selected" : ""}>LONG</option><option value="SHORT" ${position.side === "SHORT" ? "selected" : ""}>SHORT</option></select>`}</td>
      <td class="num"><input class="pf-weight-input" type="number" min="0" max="100" step="0.1" value="${weight.toFixed(2)}" aria-label="Waga ${esc(position.ticker)}" /></td>
      <td><input class="pf-weight-range" type="range" min="0" max="100" step="0.25" value="${Math.min(100, weight)}" aria-label="Suwak wagi ${esc(position.ticker)}" /></td>
      <td class="num">${risk == null ? "—" : `${number.format(risk)}%`}</td>
      <td class="num ${Number(returns) >= 0 ? "text-pos" : "text-neg"}">${percent(returns)}</td>
      <td><button class="pf-icon-action is-danger" data-remove-position type="button" aria-label="Usuń ${esc(position.ticker)}">×</button></td>
    </tr>`;
  }).join("");
  renderAllocation();
}

function allocationBuckets() {
  const portfolio = activePortfolio();
  const mode = $("#pf-allocation-group").value;
  const buckets = new Map();
  portfolio.positions.forEach((position) => {
    const meta = metaFor(position);
    const key = mode === "class"
      ? assetLabel(position.asset_type)
      : mode === "sector"
        ? (meta.sector_16 || assetLabel(position.asset_type))
        : position.ticker;
    buckets.set(key, (buckets.get(key) || 0) + Number(position.weight_pct || 0));
  });
  return [...buckets.entries()].map(([name, value]) => ({ name, value: Number(value.toFixed(4)) }));
}

function renderAllocation() {
  const element = $("#pf-allocation-chart");
  if (!element || !window.echarts) return;
  chartInstances.allocation ||= echarts.init(element);
  const _rawAlloc = allocationBuckets(); const _nzAlloc = _rawAlloc.filter((d) => Number(d?.value) > 0.001); const data = _nzAlloc.length ? _nzAlloc : _rawAlloc;
  chartInstances.allocation.setOption({
    backgroundColor: "transparent",
    tooltip: { trigger: "item", formatter: (item) => `${esc(item.name)}<br>${number.format(item.value)}%` },
    color: ["#c9a86a", "#089981", "#5e81ac", "#81a1c1", "#a3be8c", "#b48ead", "#d08770", "#737d8c", "#e5c07b", "#3b9c9c"],
    series: [{
      type: "pie", radius: ["55%", "78%"], center: ["50%", "48%"],
      itemStyle: { borderColor: "#181d27", borderWidth: 3 },
      label: { show: true, color: "#c6cbd3", formatter: "{b}" },
      data,
    }],
  }, true);
  $("#pf-allocation-legend").innerHTML = data.map((item) => `<span><b>${esc(item.name)}</b><i>${number.format(item.value)}%</i></span>`).join("");
}

function searchResults() {
  const query = $("#pf-search").value.trim().toLowerCase();
  return instruments.filter((item) => (
    item.asset_type !== "bond"
    && (currentAssetType === "all" || item.asset_type === currentAssetType)
    && (!query || `${item.ticker} ${item.name}`.toLowerCase().includes(query))
  )).slice(0, query ? 40 : 12);
}

function renderSearchResults() {
  const results = searchResults();
  $("#pf-search-results").innerHTML = results.length
    ? results.map((item) => `<button type="button" class="pf-search-result" data-add-ticker="${esc(item.ticker)}" data-add-type="${esc(item.asset_type)}">
        <span><b>${esc(item.ticker)}</b><small>${esc(item.name || "")}</small></span><i>${esc(assetLabel(item.asset_type))}</i><span class="pf-add-plus">+</span>
      </button>`).join("")
    : `<div class="pf-search-empty">Brak instrumentów pasujących do wyszukiwania.</div>`;
}

function renderFavorites() {
  const favorites = portfolioStore.getState().favorites;
  const target = $("#pf-favorites");
  if (!favorites.length) {
    target.innerHTML = `<div class="pf-search-empty">Brak Ulubionych. Dodaj je gwiazdką z modułu Akcje lub ETF.</div>`;
    return;
  }
  target.innerHTML = ["stock", "etf", "bond"].map((type) => {
    const entries = favorites.filter((favorite) => favorite.asset_type === type);
    if (!entries.length) return "";
    const cards = entries.map((favorite) => {
      const meta = metaFor(favorite);
      const yieldValue = favorite.asset_type === "bond" ? meta.Stopa_Roczna_Netto_Pct : null;
      const quote = favorite.asset_type === "bond" ? percent(yieldValue) : (meta.price == null ? "—" : `${number.format(meta.price)} zł`);
      return `<article class="pf-favorite-card" data-ticker="${esc(favorite.ticker)}" data-asset-type="${esc(favorite.asset_type)}">
        <div class="pf-favorite-top"><span class="pf-class-tag ${esc(favorite.asset_type)}">${esc(assetLabel(favorite.asset_type))}</span><button type="button" class="pf-icon-action is-starred" data-remove-favorite aria-label="Usuń z Ulubionych">★</button></div>
        <h3>${esc(favorite.ticker)}</h3><p>${esc(meta.name || "")}</p><div class="pf-favorite-price">${quote}</div>
        <label class="pf-note">Notatka<input data-favorite-note value="${esc(favorite.note)}" placeholder="Dodaj notatkę…" /></label>
        ${favorite.asset_type !== "bond" ? `<label class="pf-note">Strona<select data-favorite-side><option value="LONG" ${favorite.side !== "SHORT" ? "selected" : ""}>LONG</option><option value="SHORT" ${favorite.side === "SHORT" ? "selected" : ""}>SHORT</option></select></label>` : ""}
        ${favorite.asset_type === "bond"
          ? '<small class="text-muted">Zapis historyczny — dodawanie wyłączone.</small>'
          : '<button class="btn-term-solid" data-add-favorite-position type="button">+ Dodaj do portfela</button>'}
      </article>`;
    }).join("");
    return `<section class="pf-favorite-group"><h2>${esc(assetLabel(type))}</h2><div class="pf-favorite-cards">${cards}</div></section>`;
  }).join("");
}

function renderFavoriteQuickSelect() {
  const favorites = portfolioStore.getState().favorites.filter((item) => item.asset_type !== "bond");
  const select = $("#pf-favorite-quick-select");
  const current = select.value;
  select.innerHTML = `<option value="">Wybierz Ulubiony…</option>${favorites.map((item) => {
    const key = `${item.asset_type}:${item.ticker}`;
    return `<option value="${esc(key)}">${esc(item.ticker)} · ${esc(assetLabel(item.asset_type))}</option>`;
  }).join("")}`;
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function renderEtfs() {
  $("#pf-etfs").innerHTML = (portfolioBundle.etfs || []).map((etf) => {
    const starred = portfolioStore.getState().favorites.some((item) => item.ticker === etf.ticker && item.asset_type === "etf");
    return `<tr data-ticker="${esc(etf.ticker)}">
      <td><b>${esc(etf.ticker)}</b><small class="pf-row-sub">${esc(etf.name || "")}</small></td>
      <td class="num">${etf.price == null ? "—" : `${number.format(etf.price)} zł`}</td>
      <td class="num ${Number(etf.perf_1d_pct) >= 0 ? "text-pos" : "text-neg"}">${percent(etf.perf_1d_pct)}</td>
      <td class="num ${Number(etf.perf_1m_pct) >= 0 ? "text-pos" : "text-neg"}">${percent(etf.perf_1m_pct)}</td>
      <td class="num ${Number(etf.perf_3m_pct) >= 0 ? "text-pos" : "text-neg"}">${percent(etf.perf_3m_pct)}</td>
      <td class="num ${Number(etf.perf_1y_pct) >= 0 ? "text-pos" : "text-neg"}">${percent(etf.perf_1y_pct)}</td>
      <td class="num">${etf.avg_turnover_20d == null ? "—" : money.format(etf.avg_turnover_20d)}</td>
      <td class="pf-row-actions"><button class="pf-icon-action ${starred ? "is-starred" : ""}" data-etf-favorite type="button" title="Ulubione">★</button><button class="pf-icon-action" data-etf-add type="button" title="Dodaj do portfela">+</button></td>
    </tr>`;
  }).join("");
}

function renderAll() {
  if (!portfolioBundle) return;
  renderPortfolioSelector();
  renderPositions();
  renderSearchResults();
  renderFavorites();
  renderFavoriteQuickSelect();
  renderEtfs();
}

function buildInstruments() {
  const rows = [];
  (stocksBundle.companies || []).forEach((item) => rows.push({ ...item, ticker: item.ticker, asset_type: "stock" }));
  (portfolioBundle.etfs || []).forEach((item) => rows.push({ ...item, ticker: item.ticker, asset_type: "etf" }));
  (bondBundle.catalyst?.bonds || []).forEach((item) => rows.push({
    ...item, ticker: item.ticker, name: item.issuer || item.ticker, asset_type: "bond", price: item.clean_price_pct,
  }));
  (bondBundle.mf_retail_offer?.bonds || []).forEach((item) => rows.push({
    ...item, ticker: item.code, name: item.name, asset_type: "bond", price: 100,
  }));
  const unique = new Map();
  rows.forEach((item) => unique.set(`${item.asset_type}:${String(item.ticker).toUpperCase()}`, { ...item, ticker: String(item.ticker).toUpperCase() }));
  instruments = [...unique.values()];
}

function persistSettings() {
  const portfolio = activePortfolio();
  portfolioStore.updatePortfolio(portfolio.id, {
    initial_capital: Math.max(100, Number($("#pf-capital").value) || 10000),
    fee_commission_pct: Math.max(0, Number($("#pf-commission").value) || 0),
    fee_ter_annual_pct: Math.max(0, Number($("#pf-ter").value) || 0),
    short_borrow_annual_pct: Math.max(0, Number($("#pf-short-cost").value) || 0),
    tax_belka: $("#pf-belka").checked,
    duration_sensitivity: $("#pf-duration-sensitivity").checked,
    benchmark_main: $("#pf-benchmark").value,
    rebalance_freq: $("#pf-rebalance").value,
    alloc_mode: $("#pf-alloc-mode").value,
    max_weight_pct: clampWeight(Number($("#pf-max-weight").value)),
  });
}

function clampWeight(value) {
  return Math.max(10, Math.min(100, Number.isFinite(value) ? value : 35));
}

function selectPortfolioForAction() {
  const state = portfolioStore.getState();
  if (state.portfolios.length <= 1) return state.active_portfolio_id;
  const choices = state.portfolios.map((item, index) => `${index + 1}. ${item.name}`).join("\n");
  const selected = window.prompt(`Numer portfela docelowego:\n${choices}`, String(state.portfolios.findIndex((item) => item.id === state.active_portfolio_id) + 1));
  if (selected === null) return null;
  const index = Number(selected) - 1;
  const portfolio = state.portfolios[index];
  if (!portfolio) throw new Error("Nieprawidłowy numer portfela.");
  return portfolio.id;
}

function addPosition(ticker, type, weight = 10, side = "LONG", portfolioId = activePortfolio().id) {
  if (type === "bond") throw new Error("Dodawanie obligacji jest wyłączone; istniejące pozycje pozostają w portfelu.");
  portfolioStore.addPosition(portfolioId, { ticker, asset_type: type, weight_pct: weight, side });
  toast(`Dodano ${ticker} do portfela.`);
}

function toggleFavorite(ticker, type, side = "LONG", note = "") {
  const exists = portfolioStore.getState().favorites.some((item) => item.ticker === ticker && item.asset_type === type);
  if (exists) portfolioStore.removeFavorite(ticker, type);
  else portfolioStore.addFavorite({ ticker, asset_type: type, side, note });
  toast(exists ? `Usunięto ${ticker} z Ulubionych.` : `Dodano ${ticker} do Ulubionych.`);
}

async function applyOptimizer(mode) {
  const portfolio = activePortfolio();
  if (!portfolio.positions.length) throw new Error("Dodaj pozycje przed optymalizacją.");
  $("#pf-engine-status").textContent = "Obliczanie wag…";
  const config = { ...portfolio, alloc_mode: mode, max_weight_pct: clampWeight(Number($("#pf-optimizer-cap").value)) };
  const result = await runPortfolioBacktest({
    positions: portfolio.positions,
    portfolio: config,
    portfolioBundle,
    bondBundle,
    assetMetadata: instruments,
    years: Number($("#pf-horizon").value),
  });
  const allocation = result.allocation_comparison.find((item) => item.mode === mode);
  if (!allocation) throw new Error("Silnik nie zwrócił wag wybranej strategii.");
  portfolioStore.updatePortfolio(portfolio.id, { alloc_mode: mode, max_weight_pct: config.max_weight_pct });
  portfolioStore.setPositionWeights(portfolio.id, allocation.weights);
  $("#pf-engine-status").textContent = "";
  toast(`Zastosowano alokację ${mode.replace("AUTO_", "").replaceAll("_", " ")}.`);
}

function renderKpis(result) {
  const metrics = result.risk_metrics;
  const perf = result.performance;
  const items = [
    ["Wartość końcowa", money.format(perf.final_net_pln), "po kosztach i podatku"],
    ["CAGR", percent(perf.cagr_net_pct), "roczna stopa zwrotu"],
    ["Sharpe", number.format(metrics.sharpe), "premia za ryzyko"],
    ["Sortino", number.format(metrics.sortino), "ryzyko spadkowe"],
    ["Max drawdown", percent(metrics.max_dd_pct), "największe obsunięcie"],
    ["Alfa roczna", percent(metrics.alpha_annual_pct), `vs ${result.portfolio.benchmark_main}`],
  ];
  $("#pf-kpis").innerHTML = items.map(([label, value, note]) => `<div class="term-kpi"><span class="kpi-lbl">${label}</span><strong>${value}</strong><small>${note}</small></div>`).join("");
}

function chartBase() {
  return {
    backgroundColor: "transparent",
    textStyle: { color: "#9aa4b2", fontFamily: "Inter, sans-serif" },
    animation: false,
    grid: { top: 24, right: 24, bottom: 34, left: 64 },
    xAxis: { type: "category", boundaryGap: false, axisLine: { lineStyle: { color: "#2a2e39" } }, axisLabel: { color: "#8b949e", hideOverlap: true } },
    yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } }, axisLabel: { color: "#8b949e" } },
    tooltip: { trigger: "axis", backgroundColor: "#181d27", borderColor: "#2a2e39", textStyle: { color: "#f0f3fa" } },
  };
}

function renderEquityChart(result) {
  const element = $("#pf-equity-chart");
  chartInstances.equity ||= echarts.init(element);
  const dates = result.curves.dates;
  const portfolioBase = result.performance.initial_capital;
  const series = [{
    name: "Portfel",
    type: "line",
    showSymbol: false,
    smooth: false,
    lineStyle: { width: 2.5, color: "#2962ff" },
    areaStyle: { color: "rgba(41,98,255,0.12)" },
    data: result.curves.portfolio_net.map((value) => currentEquityMode === "pln" ? value : (value / portfolioBase - 1) * 100),
  }];
  const palette = { WIG20: "#ff9800", mWIG40: "#089981", sWIG80: "#f23645", WIG: "#38bdf8" };
  Object.entries(result.benchmarks).forEach(([name, metrics]) => {
    if (!enabledBenchmarks.has(name)) return;
    series.push({
      name, type: "line", showSymbol: false, lineStyle: { width: name === result.portfolio.benchmark_main ? 2 : 1.3, color: palette[name] || "#8b949e" },
      data: metrics.curve.map((value) => currentEquityMode === "pln" ? value : (value / portfolioBase - 1) * 100),
    });
  });
  chartInstances.equity.setOption({
    ...chartBase(),
    legend: { top: 0, right: 20, textStyle: { color: "#9aa4b2" }, data: series.map((item) => item.name) },
    xAxis: { ...chartBase().xAxis, data: dates, axisLabel: { ...chartBase().xAxis.axisLabel, formatter: (value) => String(value).slice(0, 7) } },
    yAxis: { ...chartBase().yAxis, axisLabel: { formatter: (value) => currentEquityMode === "pln" ? number.format(value) : `${number.format(value)}%` } },
    series,
  }, true);
  const toggleRoot = $("#pf-benchmark-toggles");
  toggleRoot.innerHTML = Object.keys(result.benchmarks).map((name) => `<button type="button" data-benchmark-toggle="${esc(name)}" class="${enabledBenchmarks.has(name) ? "is-active" : ""}">${esc(name)}</button>`).join("");
  toggleRoot.querySelectorAll("[data-benchmark-toggle]").forEach((button) => button.addEventListener("click", () => {
    const name = button.dataset.benchmarkToggle;
    if (enabledBenchmarks.has(name)) enabledBenchmarks.delete(name);
    else enabledBenchmarks.add(name);
    renderEquityChart(result);
  }));
}

function renderDrawdownChart(result) {
  chartInstances.drawdown ||= echarts.init($("#pf-drawdown-chart"));
  const series = [{
    name: "Portfel", type: "line", showSymbol: false, lineStyle: { color: "#2962ff", width: 2 },
    data: result.curves.portfolio_drawdown,
  }];
  Object.keys(result.benchmarks).forEach((name) => {
    if (!enabledBenchmarks.has(name)) return;
    series.push({ name, type: "line", showSymbol: false, lineStyle: { width: 1, opacity: 0.65 }, data: result.curves[`${name}_drawdown`] });
  });
  chartInstances.drawdown.setOption({
    ...chartBase(), grid: { top: 20, right: 22, bottom: 30, left: 58 },
    xAxis: { ...chartBase().xAxis, data: result.curves.dates },
    yAxis: { ...chartBase().yAxis, axisLabel: { formatter: (value) => `${number.format(value)}%` } },
    legend: { top: 0, textStyle: { color: "#9aa4b2" } },
    series,
  }, true);
}

function renderAnnualChart(result) {
  chartInstances.annual ||= echarts.init($("#pf-annual-chart"));
  const portfolioMap = new Map(result.annual_returns.portfolio.map((item) => [item.year, item.return_pct]));
  const benchmarkMaps = Object.fromEntries(Object.entries(result.annual_returns.benchmarks).map(([name, values]) => [
    name,
    new Map(values.map((item) => [item.year, item.return_pct])),
  ]));
  const years = [...portfolioMap.keys()];
  const palette = { WIG20: "#ff9800", mWIG40: "#089981", sWIG80: "#f23645", WIG: "#38bdf8" };
  chartInstances.annual.setOption({
    ...chartBase(), grid: { top: 18, right: 18, bottom: 32, left: 58 },
    legend: { top: 0, textStyle: { color: "#9aa4b2" } },
    xAxis: { type: "category", data: years, axisLine: { lineStyle: { color: "#2a2e39" } } },
    yAxis: { type: "value", axisLabel: { formatter: (value) => `${number.format(value)}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    series: [
      { name: "Portfel", type: "bar", itemStyle: { color: (item) => item.value >= 0 ? "#2962ff" : "#f23645" }, data: years.map((year) => portfolioMap.get(year)) },
      ...Object.entries(benchmarkMaps).map(([name, values]) => ({
        name, type: "bar", itemStyle: { color: palette[name] || "#8b949e" },
        data: years.map((year) => values.get(year) ?? null),
      })),
    ],
    tooltip: { trigger: "axis", formatter: (items) => `${items[0].axisValue}<br>${items.map((item) => `${esc(item.seriesName)}: ${percent(item.value)}`).join("<br>")}` },
  }, true);
}

function renderBenchmarkTable(result) {
  const rows = Object.entries(result.benchmarks).map(([name, metrics]) => {
    return `<tr><td><b>${esc(name)}</b><small class="pf-row-sub">${esc(portfolioBundle.benchmarks[name]?.source_detail || portfolioBundle.benchmarks[name]?.source || "")}</small></td>
      <td class="num ${metrics.total_return_pct >= 0 ? "text-pos" : "text-neg"}">${percent(metrics.total_return_pct)}</td>
      <td class="num">${percent(metrics.cagr_pct)}</td><td class="num">${percent(metrics.ann_vol_pct)}</td>
      <td class="num">${number.format(metrics.sharpe)}</td><td class="num text-neg">${percent(metrics.max_dd_pct)}</td>
      <td class="num">${number.format(metrics.beta)}</td><td class="num">${percent(metrics.alpha_annual_pct)}</td></tr>`;
  });
  $("#pf-benchmark-table").innerHTML = `<tr class="pf-portfolio-row"><td><b>Portfel</b><small class="pf-row-sub">vs ${esc(result.portfolio.benchmark_main)}</small></td><td class="num">${percent(result.performance.net_ret_pct)}</td><td class="num">${percent(result.performance.cagr_net_pct)}</td><td class="num">${percent(result.risk_metrics.ann_vol_pct)}</td><td class="num">${number.format(result.risk_metrics.sharpe)}</td><td class="num text-neg">${percent(result.risk_metrics.max_dd_pct)}</td><td class="num">${number.format(result.risk_metrics.beta)}</td><td class="num">${percent(result.risk_metrics.alpha_annual_pct)}</td></tr>${rows.join("")}`;
}

function renderAudit(result) {
  const audit = result.audit;
  const metrics = result.risk_metrics;
  const performance = result.performance;
  $("#pf-audit-header").innerHTML = `<div class="pf-grade-card"><span>Ocena portfela</span><strong>${audit.grade}</strong><b>${audit.score} / 100</b></div>
    <div class="pf-audit-metrics"><span><small>HHI</small><b>${number.format(audit.hhi)}</b></span><span><small>Efektywne pozycje</small><b>${number.format(audit.effective_assets)}</b></span><span><small>Śr. korelacja</small><b>${number.format(audit.average_correlation)}</b></span>
    ${Object.entries(audit.asset_class_weights).map(([name, value]) => `<span><small>${esc(name)}</small><b>${number.format(value)}%</b></span>`).join("")}
    <span><small>Calmar</small><b>${number.format(metrics.calmar)}</b></span><span><small>Beta</small><b>${number.format(metrics.beta)}</b></span>
    <span><small>VaR / CVaR 95%</small><b>${percent(metrics.var95_pct)} / ${percent(metrics.cvar95_pct)}</b></span>
    <span><small>Information ratio</small><b>${number.format(metrics.information_ratio)}</b></span><span><small>Koszty łącznie</small><b>${money.format(performance.fees_total_pln)}</b></span></div>`;
  $("#pf-strengths").innerHTML = audit.strengths.map((text) => `<li>${esc(text)}</li>`).join("");
  $("#pf-risks").innerHTML = audit.risks.map((text) => `<li>${esc(text)}</li>`).join("");
  renderCorrelationChart(result);
  renderRiskContribution(result);
}

function renderCorrelationChart(result) {
  const names = result.assets.map((item) => item.ticker);
  chartInstances.correlation ||= echarts.init($("#pf-correlation-chart"));
  const values = [];
  names.forEach((row, i) => names.forEach((column, j) => values.push([j, i, result.correlation_matrix[row][column]])));
  chartInstances.correlation.setOption({
    backgroundColor: "transparent",
    tooltip: { position: "top", formatter: (item) => `${names[item.data[1]]} × ${names[item.data[0]]}<br>${number.format(item.data[2])}` },
    grid: { top: 14, left: 92, right: 22, bottom: 80 },
    xAxis: { type: "category", data: names, splitArea: { show: true }, axisLabel: { rotate: 45, color: "#aeb7c4" }, axisLine: { lineStyle: { color: "#343b49" } } },
    yAxis: { type: "category", data: names, splitArea: { show: true }, axisLabel: { color: "#aeb7c4" }, axisLine: { lineStyle: { color: "#343b49" } } },
    visualMap: { min: -1, max: 1, calculable: true, orient: "horizontal", left: "center", bottom: 4, textStyle: { color: "#9aa4b2" }, inRange: { color: ["#f23645", "#202632", "#089981"] } },
    series: [{ type: "heatmap", data: values, label: { show: names.length <= 12, color: "#f0f3fa", formatter: (item) => Number(item.data[2]).toFixed(2) }, emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,.4)" } } }],
  }, true);
}

function renderRiskContribution(result) {
  chartInstances.contributions ||= echarts.init($("#pf-risk-contribution-chart"));
  const assets = result.assets;
  chartInstances.contributions.setOption({
    ...chartBase(), grid: { top: 16, left: 106, right: 32, bottom: 32 },
    legend: { top: 0, textStyle: { color: "#9aa4b2" } },
    xAxis: { type: "value", axisLabel: { formatter: (value) => `${number.format(value)}%` }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    yAxis: { type: "category", data: assets.map((item) => item.ticker), axisLabel: { color: "#c6cbd3" } },
    series: [
      { name: "Waga kapitałowa", type: "bar", itemStyle: { color: "#2962ff" }, data: assets.map((item) => item.weight_pct) },
      { name: "Kontrybucja do ryzyka", type: "bar", itemStyle: { color: "#ff9800" }, data: assets.map((item) => item.risk_contribution_pct) },
    ],
  }, true);
}

function renderResults(result) {
  renderKpis(result);
  if ($("#pf-equity-chart")) renderEquityChart(result);
  if ($("#pf-drawdown-chart")) renderDrawdownChart(result);
  if ($("#pf-annual-chart")) renderAnnualChart(result);
  renderBenchmarkTable(result);
  renderAudit(result);
  renderPortfolioVisualizerSuite(result);
  const notes = result.simulation_notes.length ? ` · ${result.simulation_notes.length} symulowana ścieżka obligacji` : "";
  $("#pf-engine-status").textContent = `${result.portfolio.trading_days} sesji · ${result.portfolio.date_range[0]}–${result.portfolio.date_range[1]}${notes}`;
}

async function runBacktest() {
  persistSettings();
  const portfolio = activePortfolio();
  $("#pf-engine-status").textContent = "Przygotowanie…";
  try {
    lastResult = await runPortfolioBacktest({
      positions: portfolio.positions,
      portfolio,
      portfolioBundle,
      bondBundle,
      assetMetadata: instruments,
      years: Number($("#pf-horizon").value),
      onProgress: (message) => { $("#pf-engine-status").textContent = message; },
    });
    renderResults(lastResult);
    toast(`Backtest zakończony: ${lastResult.portfolio.trading_days} sesji.`);
  } catch (error) {
    $("#pf-engine-status").textContent = "";
    toast(error.message, true);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  if (!lastResult) throw new Error("Najpierw uruchom backtest.");
  const rows = [["Data", "Portfel PLN", ...Object.keys(lastResult.benchmarks)]];
  lastResult.curves.dates.forEach((date, index) => rows.push([
    date,
    lastResult.curves.portfolio_net[index],
    ...Object.keys(lastResult.benchmarks).map((name) => lastResult.curves[name][index]),
  ]));
  const csv = `\uFEFF${rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""').replace(".", ",")}"`).join(";")).join("\r\n")}`;
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "hetman_backtest.csv");
}

function exportXlsx() {
  if (!lastResult) throw new Error("Najpierw uruchom backtest.");
  if (!window.XLSX) throw new Error("Biblioteka XLSX nie została załadowana.");
  const rows = lastResult.curves.dates.map((date, index) => ({
    Data: date,
    "Portfel PLN": lastResult.curves.portfolio_net[index],
    ...Object.fromEntries(Object.keys(lastResult.benchmarks).map((name) => [name, lastResult.curves[name][index]])),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "Backtest");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(lastResult.assets), "Pozycje");
  XLSX.writeFile(workbook, "hetman_backtest.xlsx");
}

function bindEvents() {
  $$(".cmd-tab[data-tab]").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
  document.addEventListener("keydown", (event) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    const tab = { "1": "build", "2": "backtest", "3": "risk", "4": "favorites" }[event.key];
    if (tab) setTab(tab);
  });
  $("#pf-select").addEventListener("change", (event) => safely(() => portfolioStore.setActivePortfolio(event.target.value)));
  $("#pf-new").addEventListener("click", () => safely(() => {
    const name = window.prompt("Nazwa nowego portfela:");
    if (name) portfolioStore.createPortfolio(name);
  }));
  $("#pf-rename").addEventListener("click", () => safely(() => {
    const portfolio = activePortfolio();
    const name = window.prompt("Nowa nazwa portfela:", portfolio.name);
    if (name) portfolioStore.renamePortfolio(portfolio.id, name);
  }));
  $("#pf-delete").addEventListener("click", () => safely(() => {
    const portfolio = activePortfolio();
    if (window.confirm(`Usunąć portfel „${portfolio.name}”?`)) portfolioStore.deletePortfolio(portfolio.id);
  }));
  $("#pf-reset").addEventListener("click", () => safely(() => {
    if (window.confirm("Przywrócić portfele i Ulubione do ostatniego stanu z lokalnej bazy? Bieżące zmiany zostaną zastąpione.")) {
      portfolioStore.resetToSeed();
      lastResult = null;
      toast("Przywrócono portfele i Ulubione z bazy.");
    }
  }));
  $("#pf-export").addEventListener("click", () => safely(() => downloadBlob(new Blob([portfolioStore.exportJson()], { type: "application/json" }), "hetman_portfolios.json")));
  $("#pf-import").addEventListener("change", async (event) => {
    const [file] = event.target.files || [];
    if (!file) return;
    try {
      portfolioStore.importJson(await file.text());
      toast("Zaimportowano portfele i Ulubione.");
    } catch (error) {
      toast(error.message, true);
    }
    event.target.value = "";
  });
  ["pf-capital", "pf-commission", "pf-ter", "pf-short-cost", "pf-belka", "pf-duration-sensitivity", "pf-benchmark", "pf-rebalance", "pf-alloc-mode", "pf-max-weight"].forEach((id) => {
    document.getElementById(id).addEventListener("change", () => safely(persistSettings));
  });
  $("#pf-asset-types").addEventListener("click", (event) => {
    const button = event.target.closest("[data-asset-type]");
    if (!button) return;
    currentAssetType = button.dataset.assetType;
    $$("#pf-asset-types [data-asset-type]").forEach((item) => item.classList.toggle("is-active", item === button));
    renderSearchResults();
  });
  $("#pf-search").addEventListener("input", renderSearchResults);
  $("#pf-search-results").addEventListener("click", (event) => {
    const button = event.target.closest("[data-add-ticker]");
    if (button) safely(() => addPosition(button.dataset.addTicker, button.dataset.addType));
  });
  $("#pf-positions").addEventListener("change", (event) => safely(() => {
    const row = event.target.closest("tr[data-ticker]");
    if (!row) return;
    const portfolio = activePortfolio();
    const patch = event.target.matches(".pf-weight-input")
      ? { weight_pct: Number(event.target.value) }
      : event.target.matches(".pf-weight-range")
        ? { weight_pct: Number(event.target.value) }
        : event.target.matches(".pf-side")
          ? { side: event.target.value }
          : null;
    if (patch) portfolioStore.updatePosition(portfolio.id, row.dataset.ticker, row.dataset.assetType, patch);
  }));
  $("#pf-positions").addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-position]");
    const row = button?.closest("tr[data-ticker]");
    if (row) safely(() => portfolioStore.removePosition(activePortfolio().id, row.dataset.ticker, row.dataset.assetType));
  });
  $("#pf-normalize").addEventListener("click", () => safely(() => portfolioStore.normalizeWeights(activePortfolio().id, false)));
  $$(".pf-optimizer-row [data-optimize]").forEach((button) => button.addEventListener("click", () => {
    applyOptimizer(button.dataset.optimize).catch((error) => {
      $("#pf-engine-status").textContent = "";
      toast(error.message, true);
    });
  }));
  $("#pf-allocation-group").addEventListener("change", renderAllocation);
  $("#pf-add-favorite").addEventListener("click", () => safely(() => {
    const value = $("#pf-favorite-quick-select").value;
    if (!value) throw new Error("Wybierz instrument z listy Ulubionych.");
    const [type, ticker] = value.split(":");
    const favorite = portfolioStore.getState().favorites.find((item) => item.asset_type === type && item.ticker === ticker);
    if (!favorite) throw new Error("Wybrany instrument nie jest już na liście Ulubionych.");
    const target = selectPortfolioForAction();
    if (target) addPosition(favorite.ticker, favorite.asset_type, 10, favorite.side, target);
  }));
  $("#pf-favorites").addEventListener("click", (event) => {
    const card = event.target.closest("[data-ticker][data-asset-type]");
    if (!card) return;
    const ticker = card.dataset.ticker;
    const type = card.dataset.assetType;
    if (event.target.closest("[data-remove-favorite]")) safely(() => portfolioStore.removeFavorite(ticker, type));
    if (event.target.closest("[data-add-favorite-position]")) safely(() => {
      const target = selectPortfolioForAction();
      if (target) addPosition(ticker, type, 10, portfolioStore.getState().favorites.find((item) => item.ticker === ticker && item.asset_type === type)?.side, target);
    });
  });
  $("#pf-favorites").addEventListener("change", (event) => safely(() => {
    const card = event.target.closest("[data-ticker][data-asset-type]");
    if (!card) return;
    const patch = event.target.matches("[data-favorite-note]") ? { note: event.target.value } : event.target.matches("[data-favorite-side]") ? { side: event.target.value } : null;
    if (patch) portfolioStore.updateFavorite(card.dataset.ticker, card.dataset.assetType, patch);
  }));
  $("#pf-etfs").addEventListener("click", (event) => {
    const row = event.target.closest("tr[data-ticker]");
    if (!row) return;
    const ticker = row.dataset.ticker;
    if (event.target.closest("[data-etf-favorite]")) safely(() => toggleFavorite(ticker, "etf"));
    if (event.target.closest("[data-etf-add]")) safely(() => {
      const target = selectPortfolioForAction();
      if (target) addPosition(ticker, "etf", 10, "LONG", target);
    });
  });
  $("#pf-run-backtest").addEventListener("click", runBacktest);
  $("[data-jump-backtest]").addEventListener("click", () => {
    setTab("backtest");
    if (!lastResult) runBacktest();
  });
  $$(".pf-segmented [data-equity-mode]").forEach((button) => button.addEventListener("click", () => {
    currentEquityMode = button.dataset.equityMode;
    $$(".pf-segmented [data-equity-mode]").forEach((item) => item.classList.toggle("is-active", item === button));
    if (lastResult) renderEquityChart(lastResult);
  }));
  $("#pf-export-csv").addEventListener("click", () => safely(exportCsv));
  $("#pf-export-xlsx").addEventListener("click", () => safely(exportXlsx));
  window.addEventListener("resize", () => Object.values(chartInstances).forEach((chart) => chart?.resize()));
}

async function init() {
  try {
    [portfolioBundle, stocksBundle, bondBundle] = await Promise.all([
      fetchJson("data/portfolio_bundle.json"),
      fetchJson("data/stocks_bundle.json"),
      fetchJson("data/bonds_bundle.json"),
    ]);
    await portfolioStore.initialize(portfolioBundle);
    buildInstruments();
    bindEvents();
    portfolioStore.subscribe(() => renderAll());
    renderAll();
    $("#pf-horizon").addEventListener("change", () => {
      const selected = $("#pf-horizon").value;
      if (lastResult && selected !== String(lastResult.portfolio.horizon)) lastResult = null;
    });
  } catch (error) {
    toast(error.message, true);
    throw error;
  }
}

document.addEventListener("DOMContentLoaded", init);
