import { portfolioStore } from "./portfolio_store.js";
import { detectCandlestickPatterns, detectMarketStructure } from "./chart_patterns.js";
import { mountFilterBuilder } from "./scanner_filter_builder.js?v=2";
import { getPatternExplanation } from "./pattern_explanations.js";

document.addEventListener("click", (event) => {
  if (!event.target.closest("[data-fv-help]")) return;
  const dialog = document.getElementById("fv-help-dialog");
  if (dialog && !dialog.open) dialog.showModal();
});

const DATA_URL = "data/stocks_bundle.json";
const STOCKS = [];
const DETAILS = new Map();
const CHARTS = new Map();
const NF = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PCT = (value) => value == null || !Number.isFinite(Number(value)) ? "—" : `${NF.format(Number(value))}%`;
const SIGNED_PCT = (value) => value == null || !Number.isFinite(Number(value))
  ? "—" : `${Number(value) > 0 ? "+" : ""}${NF.format(Number(value))}%`;
const NUM = (value, digits = 2) => value == null || !Number.isFinite(Number(value))
  ? "—" : Number(value).toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const PLN = (value) => value == null || !Number.isFinite(Number(value)) ? "—" : `${NUM(value)} zł`;
const PP = (value) => value == null || !Number.isFinite(Number(value))
  ? "—" : `${Number(value) > 0 ? "+" : ""}${NUM(value)} p.p.`;
const finite = (value) => value != null && Number.isFinite(Number(value));
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const valueOrDash = (value) => value == null || value === "" ? "—" : esc(value);

function portfolioToast(message, isError = false) {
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

function stockIsFavorite(ticker) {
  return portfolioReady && portfolioStore.getState().favorites.some((item) => item.ticker === ticker && item.asset_type === "stock");
}

function toggleStockFavorite(ticker) {
  const isFavorite = stockIsFavorite(ticker);
  if (isFavorite) portfolioStore.removeFavorite(ticker, "stock");
  else portfolioStore.addFavorite({ ticker, asset_type: "stock", side: "LONG" });
  portfolioToast(isFavorite ? `Usunięto ${ticker} z Ulubionych.` : `Dodano ${ticker} do Ulubionych.`);
  renderCompanyAssetActions(findCompany(ticker));
  if (activeDetail) renderCompanySidebar(findCompany(ticker), activeDetail.history || [], findCompany(ticker)?.price);
}

function chooseStockPortfolio() {
  const state = portfolioStore.getState();
  if (state.portfolios.length <= 1) return state.active_portfolio_id;
  const choices = state.portfolios.map((item, index) => `${index + 1}. ${item.name}`).join("\n");
  const answer = window.prompt(`Numer portfela docelowego:\n${choices}`, String(state.portfolios.findIndex((item) => item.id === state.active_portfolio_id) + 1));
  if (answer === null) return null;
  const selected = state.portfolios[Number(answer) - 1];
  if (!selected) throw new Error("Nieprawidłowy numer portfela.");
  return selected.id;
}

function addStockToPortfolio(ticker) {
  const portfolioId = chooseStockPortfolio();
  if (!portfolioId) return;
  portfolioStore.addPosition(portfolioId, { ticker, asset_type: "stock", weight_pct: 10, side: "LONG" });
  portfolioToast(`Dodano ${ticker} do portfela.`);
  const company = findCompany(ticker);
  if (company && activeDetail) renderCompanySidebar(company, activeDetail.history || [], company.price);
}

function renderCompanyAssetActions(company) {
  const target = document.getElementById("company-asset-actions");
  if (!target || !company || !portfolioReady) return;
  const starred = stockIsFavorite(company.ticker);
  target.innerHTML = `<button type="button" class="pf-icon-action ${starred ? "is-starred" : ""}" data-company-favorite aria-label="${starred ? "Usuń z" : "Dodaj do"} Ulubionych">★ Ulubione</button>
    <button type="button" class="btn-term-solid" data-company-add>+ Portfel</button>`;
  target.querySelector("[data-company-favorite]").addEventListener("click", () => toggleStockFavorite(company.ticker));
  target.querySelector("[data-company-add]").addEventListener("click", () => {
    try { addStockToPortfolio(company.ticker); } catch (error) { portfolioToast(error.message, true); }
  });
}

let bundle = null;
let activeTicker = null;
let activeDetail = null;
let sortColumn = "mcap_mln";
let sortDirection = "desc";
let perspectiveWorker = null;
let perspectiveTable = null;
let currentPreset = "upside";
let activeFilterPreset = "all";
let activeFilterRules = [];
let filterBuilder = null;
let activeColumnSet = "market";
let customColumns = [];
let priceChartMode = "line";
let priceChartRange = "3Y";
let activeTechnicalOverlays = new Set();
let activeTechnicalPanels = new Set();
let fundamentalsPeriod = "fy";
let financialStatement = "income";
let cycleView = "clock";
let portfolioReady = false;
let portfolioToastTimer;
let newsBundle = null;
let newsBundlePromise = null;
let newsBundleError = null;

const PRESETS_STORAGE_KEY = "hetmanStockScannerPresetsV1";
const COLUMNS_STORAGE_KEY = "hetmanStockCustomColumnsV1";
const COLUMN_SETS = [
  { id: "market", label: "Dane rynkowe", columns: ["price", "perf_1d_pct", "day_open", "day_high", "day_low", "gap_pct", "avg_vol_30d", "price_x_volume", "perf_1m_pct", "perf_ytd_pct", "perf_1y_pct", "beta", "volatility_ann_pct"] },
  { id: "overview", label: "Informacje", columns: ["sector_16", "price", "target_price", "target_upside_pct", "analyst_rating", "fv_pro_12m", "upside_pro_pct", "free_float_pct", "ipo_date", "rating"] },
  { id: "technical", label: "Techniczne", columns: ["price", "rsi_14", "stoch_rsi_k", "mfi_14", "aroon_osc", "adr_14", "adr_pct_14", "bb_pct_b", "sma_20", "sma_50", "sma_200", "momentum_10_pct", "oscillator_rating", "ma_rating", "tech_gate_status"] },
  { id: "financials", label: "Finansowe", columns: ["total_revenue_mln", "cost_of_sales_est_mln", "gross_profit_mln", "rd_expense_mln", "operating_income_mln", "ebitda_mln", "net_income_mln", "eps_basic", "eps_diluted", "cfo_mln", "cfi_mln", "cff_mln", "fcf_mln", "fcf_est_mln", "dcf_value", "cash_short_term_mln", "goodwill_mln", "net_debt_mln", "total_debt_mln", "total_equity_mln", "total_liabilities_mln"] },
  { id: "valuation", label: "Wycena", columns: ["price", "fv_pro_12m", "upside_pro_pct", "target_price", "earnings_yield_pct", "ev_mcap_ratio_pct", "ev_ebitda", "ev_sales", "ev_fcf", "price_to_sales", "price_to_nwc", "pe", "pb", "mos"] },
  { id: "growth", label: "Wzrost", columns: ["rev_growth_yoy_pct", "rev_cagr_3y_pct", "ebitda_growth_yoy_pct", "ebit_growth_yoy_pct", "net_income_growth_yoy_pct", "eps_growth_yoy_pct", "fcf_growth_yoy_pct", "cagr_3y_pct"] },
  { id: "quality", label: "Marże i Zdrowie", columns: ["gross_margin_pct", "ebitda_margin_pct", "ebit_margin_pct", "net_margin_pct", "fcf_margin_pct", "roa_pct", "roe_pct", "roce_pct", "roic_pct", "current_ratio", "quick_ratio", "cash_ratio", "debt_to_assets", "debt_to_ebitda", "total_debt_to_capital_pct", "asset_to_equity", "ebitda_interest_coverage", "bvps", "employees", "revenue_per_employee_k", "piotroski_f_score", "altman_z_score", "zmijewski_score"] },
  { id: "dividends", label: "Dywidendy", columns: ["price", "dps", "div_yield_pct", "payout_pct", "payout_fcf_pct"] },
  { id: "custom", label: "Własny (Custom)", columns: [] },
];
const COLUMN_META = {
  // Informacje
  sector_16: ["Sektor", "text"],
  ipo_date: ["Debiut / historia od", "date"],
  free_float_pct: ["Free Float %", "percent"],
  target_price: ["Target Price (BM)", "money"],
  target_upside_pct: ["Potencjał BM %", "return"],
  analyst_rating: ["Ocena analityków", "badge"],
  analyst_count: ["Liczba analityków", "int"],
  rating: ["Rating Hetman", "badge"],
  fv_pro_12m: ["FV Pro 12M", "money"],
  fv_std_12m: ["FV Std 12M", "money"],
  upside_pro_pct: ["Upside FV Pro %", "return"],
  rev_dcf_spread_pp: ["Rev. DCF spread", "points"],
  cagr_3y_pct: ["CAGR 3Y (FV)", "return"],
  rr_3y: ["R/R 3Y", "ratio"],
  mos: ["Strefa MoS", "mos"],
  mcap_mln: ["Kapitalizacja", "millions"],
  // Dane rynkowe
  price: ["Kurs", "money"],
  perf_1d_pct: ["Zmiana 1D %", "return"],
  day_open: ["Open", "money"],
  day_high: ["High (1D)", "money"],
  day_low: ["Low (1D)", "money"],
  day_range_pct: ["Zakres H/L %", "percent"],
  gap_pct: ["Gap %", "return"],
  avg_vol_30d: ["Śr. wolumen 30D", "volume"],
  avg_turnover_20d: ["Śr. obrót 20D", "money"],
  price_x_volume: ["Cena × Wolumen", "money"],
  perf_1w_pct: ["Perf 1W %", "return"],
  perf_1m_pct: ["Perf 1M %", "return"],
  perf_3m_pct: ["Perf 3M %", "return"],
  perf_6m_pct: ["Perf 6M %", "return"],
  perf_ytd_pct: ["Perf YTD %", "return"],
  perf_1y_pct: ["Perf 1Y %", "return"],
  beta: ["Beta (WIG20)", "ratio"],
  volatility_ann_pct: ["Zmienność r/r %", "percent"],
  pre_market_price: ["Pre-market", "money"],
  pre_market_gap_pct: ["Pre-market Gap %", "return"],
  post_market_price: ["Post-market", "money"],
  post_market_gap_pct: ["Post-market Gap %", "return"],
  // Techniczne
  aroon_up: ["Aroon Up", "ratio"],
  aroon_down: ["Aroon Down", "ratio"],
  aroon_osc: ["Aroon Osc", "ratio"],
  adr_14: ["ADR (14)", "money"],
  adr_pct_14: ["ADR % (14)", "percent"],
  bb_upper: ["BB Górna", "money"],
  bb_mid: ["BB Środkowa", "money"],
  bb_lower: ["BB Dolna", "money"],
  bb_pct_b: ["BB %B", "percent"],
  bb_width_pct: ["BB Szerokość %", "percent"],
  stoch_rsi_k: ["Stoch RSI %K", "ratio"],
  stoch_rsi_d: ["Stoch RSI %D", "ratio"],
  sma_20: ["SMA 20", "money"],
  sma_50: ["SMA 50", "money"],
  sma_200: ["SMA 200", "money"],
  rsi_14: ["RSI 14", "ratio"],
  mfi_14: ["MFI 14", "ratio"],
  momentum_10: ["Momentum (10)", "money"],
  momentum_10_pct: ["Momentum %", "return"],
  oscillator_rating: ["Rating oscylatorów", "badge"],
  ma_rating: ["Rating średnich", "badge"],
  dist_ema200_pct: ["Odch. EMA200 %", "return"],
  atr_pct: ["ATR %", "percent"],
  tech_gate_status: ["Bramka tech.", "gate"],
  // Finansowe
  total_revenue_mln: ["Przychody całk.", "millions"],
  net_revenue_mln: ["Przychody netto", "millions"],
  cost_of_sales_mln: ["Koszt sprzedaży", "millions"],
  cost_of_sales_est_mln: ["Koszt sprz. (est.)", "millions"],
  gross_profit_mln: ["Zysk brutto", "millions"],
  rd_expense_mln: ["R&D", "millions"],
  operating_income_mln: ["Zysk oper. (EBIT)", "millions"],
  ebitda_mln: ["EBITDA", "millions"],
  net_income_mln: ["Zysk netto", "millions"],
  eps_basic: ["EPS (Basic)", "money"],
  eps_diluted: ["EPS (Diluted)", "money"],
  cfo_mln: ["CF Operacyjny", "millions"],
  cfi_mln: ["CF Inwestycyjny", "millions"],
  cff_mln: ["CF Finansowy", "millions"],
  fcf_mln: ["Free Cash Flow", "millions"],
  fcf_ttm_mln: ["FCF TTM", "millions"],
  fcf_est_mln: ["FCF (est.)", "millions"],
  dcf_value: ["DCF (FV / akcję)", "money"],
  cash_short_term_mln: ["Gotówka i inw. kr.", "millions"],
  goodwill_mln: ["Goodwill", "millions"],
  net_debt_mln: ["Dług netto", "millions"],
  total_debt_mln: ["Dług całkowity", "millions"],
  total_equity_mln: ["Kapitał własny", "millions"],
  total_liabilities_mln: ["Zobowiązania całk.", "millions"],
  // Wycena
  pe: ["P/E", "ratio"],
  pb: ["P/B", "ratio"],
  earnings_yield_pct: ["Earnings Yield %", "percent"],
  ev_mln: ["Enterprise Value", "millions"],
  ev_mcap_ratio_pct: ["EV / MCap %", "percent"],
  ev_ebitda: ["EV/EBITDA", "ratio"],
  ev_sales: ["EV/Sales", "ratio"],
  ev_fcf: ["EV/FCF", "ratio"],
  price_to_sales: ["Price / Sales", "ratio"],
  price_to_nwc: ["Price / NWC", "ratio"],
  // Wzrost
  rev_growth_yoy_pct: ["Przychody r/r %", "return"],
  rev_cagr_3y_pct: ["Przychody CAGR 3Y", "return"],
  ebitda_growth_yoy_pct: ["EBITDA r/r %", "return"],
  ebit_growth_yoy_pct: ["EBIT r/r %", "return"],
  net_income_growth_yoy_pct: ["Zysk netto r/r %", "return"],
  eps_growth_yoy_pct: ["EPS r/r %", "return"],
  fcf_growth_yoy_pct: ["FCF r/r %", "return"],
  // Marze i Zdrowie
  gross_margin_pct: ["Marża brutto %", "percent"],
  ebitda_margin_pct: ["Marża EBITDA %", "percent"],
  ebit_margin_pct: ["Marża EBIT %", "percent"],
  net_margin_pct: ["Marża netto %", "percent"],
  fcf_margin_pct: ["Marża FCF %", "percent"],
  roa_pct: ["ROA %", "percent"],
  roe_pct: ["ROE %", "percent"],
  roce_pct: ["ROCE %", "percent"],
  roic_pct: ["ROIC %", "percent"],
  current_ratio: ["Current Ratio", "ratio"],
  quick_ratio: ["Quick Ratio", "ratio"],
  cash_ratio: ["Cash Ratio", "ratio"],
  debt_to_assets: ["Dług / Aktywa", "ratio"],
  debt_to_ebitda: ["Dług / EBITDA", "ratio"],
  net_debt_ebitda: ["Dług netto/EBITDA", "ratio"],
  debt_equity: ["Dług / Kapitał", "ratio"],
  total_debt_to_capital_pct: ["Dług / Kap. całk. %", "percent"],
  asset_to_equity: ["Aktywa / Kapitał", "ratio"],
  ebitda_interest_coverage: ["EBITDA / Odsetki", "ratio"],
  bvps: ["BVPS", "money"],
  employees: ["Pracownicy", "int"],
  revenue_per_employee_k: ["Przychód / prac.", "thousands"],
  piotroski_f_score: ["Piotroski F-Score", "fscore"],
  altman_z_score: ["Altman Z-Score", "ratio"],
  zmijewski_score: ["Zmijewski Score", "ratio"],
  // Dywidendy
  dps: ["DPS (Dywidenda)", "money"],
  div_yield_pct: ["Stopa dywidendy %", "percent"],
  payout_pct: ["Payout / EPS %", "percent"],
  payout_fcf_pct: ["Payout / FCF %", "percent"],
};
const STOCK_FILTERS = [
  { id: "index", label: "Indeks", category: "Informacyjne i Płynność", type: "select", options: () => [
    { value: "WIG20", label: "WIG20" }, { value: "mWIG40", label: "mWIG40" },
    { value: "sWIG80", label: "sWIG80" }, { value: "other", label: "Pozostałe" },
  ], field: "index_group" },
  { id: "sector", label: "Sektor", category: "Informacyjne i Płynność", type: "select", options: () => [...new Set((bundle?.companies || []).map((item) => item.sector_16).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl-PL")), field: "sector_16" },
  { id: "price", label: "Kurs", category: "Informacyjne i Płynność", type: "number", unit: "zł", field: "price" },
  { id: "mcap_mln", label: "Kapitalizacja", category: "Informacyjne i Płynność", type: "number", unit: "mln zł", field: "mcap_mln" },
  { id: "avg_turnover_20d", label: "Śr. obrót 20D", category: "Informacyjne i Płynność", type: "number", unit: "zł", field: "avg_turnover_20d" },
  { id: "avg_vol_30d", label: "Śr. wolumen 30D", category: "Informacyjne i Płynność", type: "number", unit: "akcji", field: "avg_vol_30d" },
  { id: "pe", label: "P/E", category: "Wycena & FV Pro", type: "number", field: "pe" },
  { id: "pb", label: "P/B", category: "Wycena & FV Pro", type: "number", field: "pb" },
  { id: "ev_ebitda", label: "EV/EBITDA", category: "Wycena & FV Pro", type: "number", field: "ev_ebitda" },
  { id: "div_yield_pct", label: "Stopa dywidendy", category: "Wycena & FV Pro", type: "number", unit: "%", field: "div_yield_pct" },
  { id: "upside_pro_pct", label: "FV Pro Upside", category: "Wycena & FV Pro", type: "number", unit: "%", field: "upside_pro_pct" },
  { id: "rating", label: "Rating", category: "Wycena & FV Pro", type: "select", options: () => [...new Set((bundle?.companies || []).map((item) => item.rating).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl-PL")), field: "rating" },
  { id: "mos", label: "Tylko strefa MoS", category: "Wycena & FV Pro", type: "boolean", enabled: true },
  { id: "full_fv", label: "Tylko pełna FV Pro", category: "Wycena & FV Pro", type: "boolean", enabled: true },
  { id: "roe_pct", label: "ROE", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "roe_pct" },
  { id: "ebit_margin_pct", label: "Marża EBIT", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "ebit_margin_pct" },
  { id: "fcf_margin_pct", label: "Marża FCF", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "fcf_margin_pct" },
  { id: "net_debt_ebitda", label: "Dług netto / EBITDA", category: "Fundamentalne (Jakość i Wzrost)", type: "number", field: "net_debt_ebitda" },
  { id: "debt_equity", label: "Zadłużenie / Kapitał", category: "Fundamentalne (Jakość i Wzrost)", type: "number", field: "debt_equity" },
  { id: "rev_growth_yoy_pct", label: "Wzrost przychodów r/r", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "rev_growth_yoy_pct" },
  { id: "net_income_growth_yoy_pct", label: "Wzrost zysku netto r/r", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "net_income_growth_yoy_pct" },
  { id: "rsi_14", label: "RSI (14)", category: "Techniczne", type: "number", field: "rsi_14" },
  { id: "dist_ema200_pct", label: "Odchylenie od EMA200", category: "Techniczne", type: "number", unit: "%", field: "dist_ema200_pct" },
  { id: "atr_pct", label: "ATR", category: "Techniczne", type: "number", unit: "%", field: "atr_pct" },
  { id: "perf_1d_pct", label: "Perf 1D", category: "Techniczne", type: "number", unit: "%", field: "perf_1d_pct" },
  { id: "perf_1m_pct", label: "Perf 1M", category: "Techniczne", type: "number", unit: "%", field: "perf_1m_pct" },
  { id: "perf_3m_pct", label: "Perf 3M", category: "Techniczne", type: "number", unit: "%", field: "perf_3m_pct" },
  { id: "perf_6m_pct", label: "Perf 6M", category: "Techniczne", type: "number", unit: "%", field: "perf_6m_pct" },
  { id: "perf_1y_pct", label: "Perf 1Y", category: "Techniczne", type: "number", unit: "%", field: "perf_1y_pct" },
  { id: "target_upside_pct", label: "Potencjał wg BM", category: "Wycena & FV Pro", type: "number", unit: "%", field: "target_upside_pct" },
  { id: "analyst_rating", label: "Ocena analityków (BM)", category: "Wycena & FV Pro", type: "select", options: () => [...new Set((bundle?.companies || []).map((item) => item.analyst_rating).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl-PL")), field: "analyst_rating" },
  { id: "earnings_yield_pct", label: "Earnings Yield", category: "Wycena & FV Pro", type: "number", unit: "%", field: "earnings_yield_pct" },
  { id: "price_to_sales", label: "Price / Sales", category: "Wycena & FV Pro", type: "number", field: "price_to_sales" },
  { id: "free_float_pct", label: "Free Float", category: "Informacyjne i Płynność", type: "number", unit: "%", field: "free_float_pct" },
  { id: "beta", label: "Beta (WIG20)", category: "Informacyjne i Płynność", type: "number", field: "beta" },
  { id: "volatility_ann_pct", label: "Zmienność r/r", category: "Informacyjne i Płynność", type: "number", unit: "%", field: "volatility_ann_pct" },
  { id: "piotroski_f_score", label: "Piotroski F-Score", category: "Fundamentalne (Jakość i Wzrost)", type: "number", field: "piotroski_f_score" },
  { id: "altman_z_score", label: "Altman Z-Score", category: "Fundamentalne (Jakość i Wzrost)", type: "number", field: "altman_z_score" },
  { id: "zmijewski_score", label: "Zmijewski Score", category: "Fundamentalne (Jakość i Wzrost)", type: "number", field: "zmijewski_score" },
  { id: "roic_pct", label: "ROIC", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "roic_pct" },
  { id: "roce_pct", label: "ROCE", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "roce_pct" },
  { id: "ebitda_margin_pct", label: "Marża EBITDA", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "ebitda_margin_pct" },
  { id: "net_margin_pct", label: "Marża netto", category: "Fundamentalne (Jakość i Wzrost)", type: "number", unit: "%", field: "net_margin_pct" },
  { id: "aroon_osc", label: "Aroon Oscillator", category: "Techniczne", type: "number", field: "aroon_osc" },
  { id: "adr_pct_14", label: "ADR % (14)", category: "Techniczne", type: "number", unit: "%", field: "adr_pct_14" },
  { id: "mfi_14", label: "MFI (14)", category: "Techniczne", type: "number", field: "mfi_14" },
  { id: "stoch_rsi_k", label: "Stoch RSI %K", category: "Techniczne", type: "number", field: "stoch_rsi_k" },
  { id: "oscillator_rating", label: "Rating oscylatorów", category: "Techniczne", type: "select", options: () => ["Mocne kupuj", "Kupuj", "Neutralne", "Sprzedaj", "Mocne sprzedaj"].map((v) => ({ value: v, label: v })), field: "oscillator_rating" },
  { id: "ma_rating", label: "Rating średnich", category: "Techniczne", type: "select", options: () => ["Mocne kupuj", "Kupuj", "Neutralne", "Sprzedaj", "Mocne sprzedaj"].map((v) => ({ value: v, label: v })), field: "ma_rating" },
];
const STOCK_FILTER_BY_ID = new Map(STOCK_FILTERS.map((item) => [item.id, item]));
const CUSTOM_COLUMN_KEYS = [...new Set(COLUMN_SETS.flatMap((set) => set.columns).concat(Object.keys(COLUMN_META)))];

let statusTimer = null;
function status(message, isError = false) {
  const element = document.getElementById("stocks-status");
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.classList.add("is-visible");
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => element.classList.remove("is-visible"), isError ? 7000 : 2800);
}

function setupPopovers() {
  const popover = document.getElementById("info-popover");
  const title = document.getElementById("popover-title");
  const body = document.getElementById("popover-body");
  const patternDialog = document.getElementById("pattern-help-dialog");
  const hide = () => popover.classList.add("hidden");
  document.addEventListener("click", (event) => {
    const patternButton = event.target.closest("[data-pattern-help]");
    if (patternButton) {
      const name = patternButton.dataset.patternHelp;
      const explanation = getPatternExplanation(name, patternButton.dataset.patternDirection);
      if (!explanation) {
        status(`Brak objaśnienia formacji: ${name}.`, true);
        return;
      }
      document.getElementById("pattern-help-title").textContent = name;
      document.getElementById("pattern-help-illustration").innerHTML = explanation.svg;
      document.getElementById("pattern-help-description").textContent = explanation.description;
      document.getElementById("pattern-help-confirmation").textContent = explanation.confirmation;
      if (!patternDialog.open) patternDialog.showModal();
      return;
    }
    const button = event.target.closest(".q-btn");
    if (button) {
      event.stopPropagation();
      title.textContent = button.dataset.title || "Wyjaśnienie";
      body.textContent = button.dataset.desc || "";
      popover.classList.remove("hidden");
      const rect = button.getBoundingClientRect();
      popover.style.left = `${Math.max(14, Math.min(window.innerWidth - 324, rect.left - 145))}px`;
      popover.style.top = `${rect.bottom + 160 > window.innerHeight ? Math.max(58, rect.top - 150) : rect.bottom + 10}px`;
    } else if (!event.target.closest("#info-popover")) {
      hide();
    }
  });
  document.getElementById("popover-close").addEventListener("click", hide);
  document.getElementById("pattern-help-close").addEventListener("click", () => patternDialog.close());
  patternDialog.addEventListener("click", (event) => { if (event.target === patternDialog) patternDialog.close(); });
}

function setupTabs() {
  const activate = (tab) => {
    document.querySelectorAll(".cmd-tab").forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", String(selected));
    });
    document.querySelectorAll(".term-view").forEach((view) => {
      view.classList.toggle("is-active", view.dataset.view === tab);
    });
    if (tab === "company" && activeTicker) loadCompany(activeTicker);
    if (tab === "cycle") renderCycle();
    if (tab === "calculator") calculateDcf();
    window.setTimeout(() => CHARTS.forEach((chart) => chart.resize()), 0);
  };
  document.querySelectorAll(".cmd-tab").forEach((button) => button.addEventListener("click", () => activate(button.dataset.tab)));
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.matches("input, select, textarea, [contenteditable=true]")) return;
    const tabs = ["scanner", "company", "calculator", "cycle"];
    if (/^[1-4]$/.test(event.key)) activate(tabs[Number(event.key) - 1]);
  });
}

function chartFor(id) {
  const element = document.getElementById(id);
  if (!element || !window.echarts) return null;
  let chart = CHARTS.get(id);
  if (!chart) {
    chart = window.echarts.init(element);
    CHARTS.set(id, chart);
  }
  return chart;
}

const axisStyle = {
  axisLine: { lineStyle: { color: "rgba(255,255,255,.16)" } },
  axisLabel: { color: "#8a8d98", fontFamily: "JetBrains Mono, monospace", fontSize: 10 },
  splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } },
};

function setOptions(id, option) {
  const chart = chartFor(id);
  if (chart) chart.setOption(option, true);
}

function fullValuation(company) {
  return finite(company.fv_pro_12m);
}

function inMos(company) {
  return finite(company.price) && finite(company.mos_low) && finite(company.mos_high)
    && company.price >= company.mos_low && company.price <= company.mos_high;
}

function belowTechGate(company) {
  const gate = String(company.tech_gate_status || "").toUpperCase();
  return gate !== "" && !["PASS", "OK", "GREEN", "GO"].some((accepted) => gate.startsWith(accepted));
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function renderKpis() {
  const companies = (bundle.companies || []).filter((item) => item.active_listing !== false);
  const medianUpside = median(companies.map((item) => item.upside_pro_pct).filter(finite).map(Number));
  const gates = companies.filter(belowTechGate).length;
  const mos = companies.filter(inMos).length;
  const kpis = [
    ["Aktywne spółki GPW", NUM(companies.length, 0), '<path d="M4 19V9m5 10V5m6 14v-7m5 7V3"/><path d="M2 19h20"/>', "neutral"],
    ["Pełna wycena FV Pro", NUM(companies.filter(fullValuation).length, 0), '<path d="M12 3 4 7v5c0 5 3.4 8 8 9 4.6-1 8-4 8-9V7z"/><path d="m8 12 2.5 2.5L16 9"/>', "blue"],
    ["Mediana upside Pro", PCT(medianUpside), '<path d="M4 17 10 11l4 4 6-8"/><path d="M14 7h6v6"/>', "green"],
    ["Bramka tech. / strefa MoS", `${gates} / ${mos}`, '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', "amber"],
  ];
  document.getElementById("stocks-kpis").innerHTML = kpis.map(([label, value, icon, accent]) => `
    <div class="term-kpi stocks-kpi stocks-kpi-${accent}">
      <svg class="stocks-kpi-icon" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>
      <div class="stocks-kpi-copy"><div class="kpi-top"><span class="kpi-lbl">${label}</span></div><div class="kpi-num">${value}</div></div>
    </div>
  `).join("");
}

function populateFilters() {
  filterBuilder?.renderCatalog();
}

function normalizeFilterRule(rule) {
  const definition = STOCK_FILTER_BY_ID.get(rule?.id);
  if (!definition) return null;
  if (definition.type === "number") {
    const operator = ["gt", "lt", "between"].includes(rule.operator) ? rule.operator : "gt";
    return { id: rule.id, operator, value: rule.value == null ? "" : String(rule.value), upper: rule.upper == null ? "" : String(rule.upper) };
  }
  if (definition.type === "select") return { id: rule.id, operator: "eq", value: rule.value == null ? "" : String(rule.value) };
  return { id: rule.id, enabled: rule.enabled !== false };
}

function normalizeFilterRules(filters = {}) {
  const source = Array.isArray(filters.activeFilters) ? filters.activeFilters : [];
  const rules = source.map(normalizeFilterRule).filter(Boolean);
  if (rules.length || Array.isArray(filters.activeFilters)) {
    return [...new Map(rules.map((rule) => [rule.id, rule])).values()];
  }
  const legacy = [];
  for (const [id, value] of [["index", filters.index], ["sector", filters.sector], ["rating", filters.rating]]) {
    if (value) legacy.push(normalizeFilterRule({ id, value }));
  }
  if (filters.complete) legacy.push(normalizeFilterRule({ id: "full_fv", enabled: true }));
  if (filters.mcapMin != null && filters.mcapMin !== "") legacy.push(normalizeFilterRule({ id: "mcap_mln", operator: "gt", value: filters.mcapMin }));
  const aliases = {
    price: "price", pe: "pe", roe_pct: "roe_pct", div_yield_pct: "div_yield_pct",
    upside_pro_pct: "upside_pro_pct", perf_1m_pct: "perf_1m_pct", rsi_14: "rsi_14",
  };
  for (const [oldKey, id] of Object.entries(aliases)) {
    const range = filters.ranges?.[oldKey];
    if (!range || (range.min == null && range.max == null)) continue;
    const min = range.min == null ? "" : String(range.min);
    const max = range.max == null ? "" : String(range.max);
    legacy.push(normalizeFilterRule({
      id,
      operator: min && max ? "between" : min ? "gt" : "lt",
      value: min || max,
      upper: min && max ? max : "",
    }));
  }
  return [...new Map(legacy.filter(Boolean).map((rule) => [rule.id, rule])).values()];
}

function readFilters() {
  return {
    search: document.getElementById("filter-search").value.trim(),
    activeFilters: activeFilterRules.map((rule) => ({ ...rule })),
  };
}

function applyFilters(filters = {}) {
  document.getElementById("filter-search").value = filters.search || "";
  activeFilterRules = normalizeFilterRules(filters);
  filterBuilder?.renderCatalog();
  filterBuilder?.renderActive();
}

function filterRuleIsConfigured(definition, rule) {
  if (definition.type === "boolean") return Boolean(rule.enabled);
  if (definition.type === "select") return rule.value !== "";
  return rule.operator === "between" ? rule.value !== "" || rule.upper !== "" : rule.value !== "";
}

function matchesFilterRule(company, rule) {
  const definition = STOCK_FILTER_BY_ID.get(rule.id);
  if (!definition || !filterRuleIsConfigured(definition, rule)) return true;
  if (definition.type === "boolean") return rule.id === "mos" ? inMos(company) : fullValuation(company);
  if (definition.type === "select") {
    const value = company[definition.field];
    if (rule.id === "index" && rule.value === "other") return !["WIG20", "mWIG40", "sWIG80"].includes(value);
    return String(value ?? "") === rule.value;
  }
  const value = company[definition.field];
  if (!finite(value)) return false;
  const lower = rule.value === "" ? null : Number(rule.value);
  const upper = rule.upper === "" ? null : Number(rule.upper);
  if (rule.operator === "gt") return lower == null || Number(value) > lower;
  if (rule.operator === "lt") return lower == null || Number(value) < lower;
  return (lower == null || Number(value) >= lower) && (upper == null || Number(value) <= upper);
}

function matchesPreset(company) {
  switch (activeFilterPreset) {
    case "full": return fullValuation(company);
    case "value-mos": return (finite(company.upside_pro_pct) && company.upside_pro_pct > 15) || inMos(company);
    case "quality": return finite(company.roe_pct) && company.roe_pct > 12 && finite(company.fcf_ttm_mln) && company.fcf_ttm_mln > 0;
    case "dividend": return finite(company.div_yield_pct) && company.div_yield_pct > 3;
    case "momentum": return finite(company.perf_3m_pct) && company.perf_3m_pct > 10
      && finite(company.dist_ema200_pct) && company.dist_ema200_pct > 0;
    case "wig20": return company.index_group === "WIG20";
    default: return true;
  }
}

function filteredCompanies() {
  const filters = readFilters();
  const search = filters.search.toLocaleLowerCase("pl-PL");
  return bundle.companies.filter((company) => {
    const searchable = `${company.ticker} ${company.current_ticker || ""} ${(company.ticker_aliases || []).join(" ")} ${company.name || ""}`.toLocaleLowerCase("pl-PL");
    const matchesSearch = !search || searchable.includes(search);
    if (company.active_listing === false && !search) return false;
    return matchesSearch
      && activeFilterRules.every((rule) => matchesFilterRule(company, rule))
      && matchesPreset(company);
  }).sort((a, b) => {
    const left = sortColumn === "ticker" ? a.ticker : a[sortColumn];
    const right = sortColumn === "ticker" ? b.ticker : b[sortColumn];
    const result = finite(left) && finite(right)
      ? Number(left) - Number(right)
      : String(left ?? "").localeCompare(String(right ?? ""), "pl-PL");
    return result * (sortDirection === "asc" ? 1 : -1);
  });
}

function currentColumns() {
  if (activeColumnSet === "custom") {
    return customColumns.length ? customColumns : COLUMN_SETS[0].columns;
  }
  return COLUMN_SETS.find((set) => set.id === activeColumnSet)?.columns || COLUMN_SETS[0].columns;
}

function displayColumnValue(company, key) {
  const value = key === "mos"
    ? (inMos(company) ? "W STREFIE" : finite(company.mos_low) && finite(company.mos_high) ? `${NUM(company.mos_low)}–${NUM(company.mos_high)}` : null)
    : company[key];
  if (!finite(value)) {
    if (value == null || value === "") return "—";
    if (key === "sector_16" || key === "rating" || key === "tech_gate_status" || key === "mos") return esc(value);
  }
  const type = COLUMN_META[key]?.[1];
  if (type === "money") return PLN(value);
  if (type === "millions") return value == null ? "—" : `${NUM(value, 1)} mln zł`;
  if (type === "thousands") return value == null ? "—" : `${NUM(value, 1)} tys. zł`;
  if (type === "volume" || type === "int") return value == null ? "—" : NUM(value, 0);
  if (type === "fscore") return value == null ? "—" : `${NUM(value, 0)} / 9`;
  if (type === "percent") return PCT(value);
  if (type === "return") {
    if (!finite(value)) return "—";
    return `${Number(value) > 0 ? "+" : ""}${PCT(value)}`;
  }
  if (type === "points") return PP(value);
  if (type === "ratio") return NUM(value);
  if (type === "date") return value == null ? "—" : esc(String(value).slice(0, 10));
  return value == null ? "—" : esc(value);
}

function ratingToneClass(val) {
  const s = String(val || "").toLowerCase();
  if (!s) return "";
  if (/mocne kup|strong.?buy|kupuj|buy|przewa|outperform|akumul/.test(s)) return "stocks-positive";
  if (/sprzedaj|sell|niedowa|underperform|reduk/.test(s)) return "stocks-negative";
  return "";
}

function columnClass(key, company = null) {
  const type = COLUMN_META[key]?.[1];
  if (type === "return") return `num ${!finite(company?.[key]) ? "" : Number(company[key]) >= 0 ? "stocks-positive" : "stocks-negative"}`;
  if (type === "badge") return `stocks-badge-cell ${ratingToneClass(company?.[key])}`;
  if (type === "fscore") {
    const v = Number(company?.[key]);
    return `num ${!finite(v) ? "" : v >= 7 ? "stocks-positive" : v <= 3 ? "stocks-negative" : ""}`;
  }
  return ["money", "millions", "thousands", "volume", "int", "ratio", "percent", "points"].includes(type) ? "num" : "";
}

function sectorColor(sector) {
  const palette = [
    "#a9c5ff", "#b8a8e8", "#d1b07b", "#e2a99a", "#b8cf9d",
    "#99c8dd", "#a4b9e8", "#d4a1bf", "#b1d5bc", "#c9c6a7",
    "#9bc5bd", "#deb97f", "#c7a6dd", "#d8bc91", "#d29d88",
    "#adc3d2", "#c8b49a", "#c5b5e8", "#96cbd0", "#aab9cf",
  ];
  const value = String(sector || "").trim().toLowerCase();
  if (!value) return "#b8bec9";
  let hash = 0;
  for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

function issuerCell(company) {
  const color = sectorColor(company.sector_16);
  const fallback = esc(String(company.ticker || "?").slice(0, 2).toUpperCase());
  const shownTicker = company.current_ticker || company.ticker;
  const starred = stockIsFavorite(company.ticker);
  const logo = company.logo_url
    ? `<img class="stock-avatar-image" src="${esc(company.logo_url)}" alt="" loading="lazy" />` : "";
  return `<div class="stock-issuer" style="--sector-accent:${color}">
    <span class="stock-avatar">${logo}<span class="stock-avatar-initials">${fallback}</span></span>
    <span class="stock-issuer-copy"><span class="stock-ticker-pill">${esc(shownTicker)}</span><span class="stock-name">${esc(company.current_name || company.name || "")}</span>${company.listing_status_label ? `<small class="stock-listing-status">${esc(company.listing_status_label)}</small>` : company.current_ticker !== company.ticker ? `<small class="stock-listing-status">${esc(company.ticker)} · mapowanie od użytkownika${company.ticker_change_date ? ` · ${esc(company.ticker_change_date)}` : ""}</small>` : ""}</span>
    <span class="portfolio-row-actions"><button type="button" class="pf-icon-action ${starred ? "is-starred" : ""}" data-stock-action="favorite" aria-label="Ulubione ${esc(company.ticker)}">★</button><button type="button" class="pf-icon-action" data-stock-action="add" aria-label="Dodaj ${esc(company.ticker)} do portfela">+</button></span>
  </div>`;
}

function renderColumnTabs() {
  document.getElementById("column-set-tabs").innerHTML = COLUMN_SETS.map((set) => `
    <button class="stocks-column-tab ${activeColumnSet === set.id ? "is-active" : ""}" role="tab" aria-selected="${activeColumnSet === set.id}" data-column-set="${set.id}" type="button">${esc(set.label)}</button>
  `).join("");
  document.getElementById("column-set-tabs").querySelectorAll("[data-column-set]").forEach((button) => {
    button.addEventListener("click", () => {
      activeColumnSet = button.dataset.columnSet;
      renderColumnTabs();
      if (activeColumnSet === "custom") openCustomColumns();
      renderScanner();
    });
  });
}

function renderActiveFilters({ skipBuilderRender = false } = {}) {
  const filters = readFilters();
  const chips = [];
  if (activeFilterPreset !== "all") {
    const title = document.querySelector(`#builtin-presets [data-preset="${activeFilterPreset}"]`)?.textContent || activeFilterPreset;
    chips.push({ key: "preset", label: title });
  }
  if (filters.search) chips.push({ key: "search", label: `Szukaj: ${filters.search}` });
  const target = document.getElementById("active-filter-chips");
  target.innerHTML = chips.map((chip) => `<button class="stocks-active-chip" data-clear-filter="${esc(chip.key)}" type="button">${esc(chip.label)} <span aria-hidden="true">×</span></button>`).join("");
  if (!skipBuilderRender) filterBuilder?.renderActive();
}

function storedPresets() {
  try {
    const stored = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter((item) => item && typeof item.name === "string") : [];
  } catch (error) {
    status(`Nie można odczytać presetów z localStorage: ${error.message}`, true);
    return [];
  }
}

function renderSavedPresets() {
  document.getElementById("saved-presets").innerHTML = storedPresets().map((preset) => `
    <span class="stocks-user-preset ${preset.name === activeFilterPreset ? "is-active" : ""}">
      <button type="button" data-load-user-preset="${esc(preset.name)}">${esc(preset.name)}</button>
      <button type="button" data-delete-user-preset="${esc(preset.name)}" aria-label="Usuń preset ${esc(preset.name)}">×</button>
    </span>
  `).join("");
}

function updateBuiltinPresetState() {
  document.querySelectorAll("#builtin-presets [data-preset]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.preset === activeFilterPreset);
  });
}

function saveCurrentPreset() {
  const name = window.prompt("Nazwa presetu:");
  if (!name || !name.trim()) return;
  const preset = {
    name: name.trim(),
    filters: readFilters(),
    filterPreset: activeFilterPreset,
    columnSet: activeColumnSet,
    customColumns: [...customColumns],
  };
  const presets = storedPresets().filter((item) => item.name !== preset.name);
  presets.push(preset);
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
    renderSavedPresets();
    status(`Zapisano preset „${preset.name}” wraz z filtrami i zestawem kolumn.`);
  } catch (error) {
    status(`Nie można zapisać presetu w localStorage: ${error.message}`, true);
  }
}

function applyUserPreset(name) {
  const preset = storedPresets().find((item) => item.name === name);
  if (!preset) return;
  applyFilters(preset.filters);
  activeFilterPreset = ["all", "full", "value-mos", "quality", "dividend", "momentum", "wig20"].includes(preset.filterPreset)
    ? preset.filterPreset : "all";
  activeColumnSet = COLUMN_SETS.some((set) => set.id === preset.columnSet) ? preset.columnSet : "overview";
  customColumns = Array.isArray(preset.customColumns)
    ? preset.customColumns.filter((key) => CUSTOM_COLUMN_KEYS.includes(key)) : customColumns;
  persistCustomColumns();
  renderColumnTabs();
  updateBuiltinPresetState();
  renderSavedPresets();
  renderScanner();
  status(`Wczytano preset „${name}”.`);
}

function deleteUserPreset(name) {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(storedPresets().filter((preset) => preset.name !== name)));
    renderSavedPresets();
    status(`Usunięto preset „${name}”.`);
  } catch (error) {
    status(`Nie można usunąć presetu z localStorage: ${error.message}`, true);
  }
}

function persistCustomColumns() {
  try {
    localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(customColumns));
  } catch (error) {
    status(`Nie można zapisać zestawu kolumn w localStorage: ${error.message}`, true);
  }
}

function openCustomColumns() {
  const popover = document.getElementById("custom-columns-popover");
  const defaultSet = CUSTOM_COLUMN_KEYS.slice(0, 8);
  const renderCount = () => {
    const n = popover.querySelectorAll("[data-custom-column]:checked").length;
    const badge = popover.querySelector("[data-columns-count]");
    if (badge) badge.textContent = `Wybrano: ${n}`;
  };
  popover.innerHTML = `
    <div class="stocks-columns-head">
      <div style="display:flex;align-items:center;gap:8px;">
        <span>WIDOCZNE KOLUMNY</span>
        <span class="stocks-columns-count" data-columns-count>Wybrano: ${customColumns.length}</span>
      </div>
      <button type="button" data-close-columns aria-label="Zamknij">×</button>
    </div>
    <div class="stocks-columns-options">
      ${CUSTOM_COLUMN_KEYS.map((key) => {
        const checked = customColumns.includes(key);
        return `<label class="col-chip ${checked ? "is-checked" : ""}">
          <input type="checkbox" data-custom-column="${key}" ${checked ? "checked" : ""}/>
          <span class="col-chip-dot" aria-hidden="true"></span>
          <span>${esc(COLUMN_META[key]?.[0] || key)}</span>
        </label>`;
      }).join("")}
    </div>
    <div class="stocks-columns-footer">
      <div class="stocks-columns-quick">
        <button class="stocks-action" type="button" data-cols-all>Wszystkie</button>
        <button class="stocks-action" type="button" data-cols-reset>Domyślne</button>
      </div>
      <button class="btn-term-solid" type="button" data-save-columns>ZAPISZ ZESTAW</button>
    </div>`;
  popover.classList.remove("hidden");
  popover.querySelectorAll(".col-chip input[type='checkbox']").forEach((cb) => {
    cb.addEventListener("change", () => {
      cb.closest(".col-chip")?.classList.toggle("is-checked", cb.checked);
      renderCount();
    });
  });
  popover.querySelector("[data-cols-all]")?.addEventListener("click", () => {
    popover.querySelectorAll(".col-chip input[type='checkbox']").forEach((cb) => {
      cb.checked = true;
      cb.closest(".col-chip")?.classList.add("is-checked");
    });
    renderCount();
  });
  popover.querySelector("[data-cols-reset]")?.addEventListener("click", () => {
    popover.querySelectorAll(".col-chip input[type='checkbox']").forEach((cb) => {
      const on = defaultSet.includes(cb.dataset.customColumn);
      cb.checked = on;
      cb.closest(".col-chip")?.classList.toggle("is-checked", on);
    });
    renderCount();
  });
  popover.querySelector("[data-close-columns]").addEventListener("click", () => popover.classList.add("hidden"));
  popover.querySelector("[data-save-columns]").addEventListener("click", () => {
    customColumns = [...popover.querySelectorAll("[data-custom-column]:checked")].map((input) => input.dataset.customColumn);
    if (!customColumns.length) {
      status("Wybierz co najmniej jedną kolumnę niestandardową.", true);
      return;
    }
    activeColumnSet = "custom";
    persistCustomColumns();
    renderColumnTabs();
    renderScanner();
    popover.classList.add("hidden");
  });
}

function clearSingleFilter(key) {
  if (key === "preset") activeFilterPreset = "all";
  else if (key === "search") document.getElementById("filter-search").value = "";
  updateBuiltinPresetState();
  renderScanner();
}

function activateBuiltinPreset(preset) {
  activeFilterPreset = preset;
  applyFilters();
  updateBuiltinPresetState();
  renderScanner();
}

function setupScreener() {
  filterBuilder = mountFilterBuilder({
    container: document.getElementById("stock-filter-builder"),
    toggleButton: document.getElementById("filter-builder-toggle"),
    panel: document.getElementById("filter-builder-panel"),
    catalogRoot: document.getElementById("filter-builder-categories"),
    activeRoot: document.getElementById("active-filter-rules"),
    definitions: STOCK_FILTERS,
    getFilters: () => activeFilterRules,
    addFilter(id) {
      const definition = STOCK_FILTER_BY_ID.get(id);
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
    onChange() { renderScanner({ skipBuilderRender: true }); },
  });
  document.getElementById("filter-search").addEventListener("input", () => renderScanner({ skipBuilderRender: true }));
  document.getElementById("builtin-presets").addEventListener("click", (event) => {
    const button = event.target.closest("[data-preset]");
    if (button) activateBuiltinPreset(button.dataset.preset);
  });
  document.getElementById("saved-presets").addEventListener("click", (event) => {
    const load = event.target.closest("[data-load-user-preset]");
    const remove = event.target.closest("[data-delete-user-preset]");
    if (load) applyUserPreset(load.dataset.loadUserPreset);
    if (remove) deleteUserPreset(remove.dataset.deleteUserPreset);
  });
  document.getElementById("save-preset-btn").addEventListener("click", saveCurrentPreset);
  document.getElementById("clear-filters-btn").addEventListener("click", () => activateBuiltinPreset("all"));
  document.getElementById("active-filter-chips").addEventListener("click", (event) => {
    const button = event.target.closest("[data-clear-filter]");
    if (button) clearSingleFilter(button.dataset.clearFilter);
  });
  document.getElementById("custom-columns-btn").addEventListener("click", () => {
    const popover = document.getElementById("custom-columns-popover");
    if (popover.classList.contains("hidden")) openCustomColumns();
    else popover.classList.add("hidden");
  });
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMNS_STORAGE_KEY) || "[]");
    if (Array.isArray(saved)) customColumns = saved.filter((key) => CUSTOM_COLUMN_KEYS.includes(key));
  } catch (error) {
    status(`Nie można odczytać kolumn z localStorage: ${error.message}`, true);
  }
  updateBuiltinPresetState();
  renderSavedPresets();
  renderColumnTabs();
}

function renderScanner({ skipBuilderRender = false } = {}) {
  const companies = filteredCompanies();
  const activeCount = bundle.companies.filter((company) => company.active_listing !== false).length;
  const visibleActive = companies.filter((company) => company.active_listing !== false).length;
  const visibleDelisted = companies.length - visibleActive;
  document.getElementById("stock-count").textContent = `${visibleActive} / ${activeCount}${visibleDelisted ? ` · ${visibleDelisted} wycofana` : ""}`;
  document.getElementById("stocks-empty").classList.toggle("hidden", companies.length > 0);
  const columns = currentColumns();
  document.getElementById("stocks-table-head").innerHTML = `<tr>
    <th><button data-sort="ticker" type="button">Spółka <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 4 4 4 4-4"/></svg></button></th>
    ${columns.map((key) => `<th class="${columnClass(key).includes("num") ? "num" : ""}"><button data-sort="${key}" type="button">${esc(COLUMN_META[key]?.[0] || key)} <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 4 4 4 4-4"/></svg></button></th>`).join("")}
  </tr>`;
  document.getElementById("stocks-table-body").innerHTML = companies.map((company) => {
    const cells = columns.map((key) => {
      const type = COLUMN_META[key]?.[1];
      const statusClass = key === "tech_gate_status" ? (belowTechGate(company) ? "stocks-negative" : "stocks-positive") : "";
      const content = key === "rating" || key === "tech_gate_status"
        ? `<span class="stocks-value-tag ${statusClass}">${displayColumnValue(company, key)}</span>`
        : displayColumnValue(company, key);
      return `<td class="${columnClass(key, company)}">${content}</td>`;
    }).join("");
    return `<tr data-ticker="${esc(company.ticker)}" tabindex="0"><td>${issuerCell(company)}</td>${cells}</tr>`;
  }).join("");
  document.getElementById("stocks-table-head").querySelectorAll("[data-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.sort;
      sortDirection = sortColumn === next && sortDirection === "desc" ? "asc" : "desc";
      sortColumn = next;
      renderScanner();
    });
  });
  document.querySelectorAll(".stock-avatar-image").forEach((image) => {
    image.addEventListener("load", () => image.parentElement.classList.add("has-logo"));
    image.addEventListener("error", () => image.remove());
  });
  document.querySelectorAll("#stocks-table-body tr").forEach((row) => {
    const open = (event) => {
      const action = event.target.closest("[data-stock-action]");
      if (action) {
        event.preventDefault();
        event.stopPropagation();
        try {
          if (action.dataset.stockAction === "favorite") toggleStockFavorite(row.dataset.ticker);
          else addStockToPortfolio(row.dataset.ticker);
          renderScanner();
        } catch (error) {
          portfolioToast(error.message, true);
        }
        return;
      }
      openCompany(row.dataset.ticker);
    };
    row.addEventListener("click", open);
    row.addEventListener("keydown", (event) => {
      if (event.target !== row) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  });
  renderActiveFilters({ skipBuilderRender });
  if (!document.getElementById("stocks-perspective-panel").classList.contains("hidden")) {
    updatePerspective(companies);
  }
}

function exportRows() {
  return filteredCompanies().map((company) => [
    company.ticker ?? "",
    company.name ?? "",
    ...currentColumns().map((key) => company[key] ?? (key === "mos" ? (inMos(company) ? "W STREFIE" : "") : "")),
  ]);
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
  const rows = [["Ticker", "Spółka", ...currentColumns().map((key) => COLUMN_META[key]?.[0] || key)], ...exportRows()];
  const csv = rows.map((row) => row.map((cell) => {
    const value = typeof cell === "number" ? String(cell).replace(".", ",") : String(cell);
    return `"${value.replace(/"/g, '""')}"`;
  }).join(";")).join("\r\n");
  downloadBlob(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }), "hetman_akcje_gpw.csv");
}

function exportXlsx() {
  if (!window.XLSX) {
    status("Eksport XLSX niedostępny: nie załadowano biblioteki SheetJS.", true);
    return;
  }
  const rows = [["Ticker", "Spółka", ...currentColumns().map((key) => COLUMN_META[key]?.[0] || key)], ...exportRows()];
  const sheet = window.XLSX.utils.aoa_to_sheet(rows);
  const book = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(book, sheet, "Akcje GPW");
  window.XLSX.writeFile(book, "hetman_akcje_gpw.xlsx");
}

function setPreset(preset) {
  currentPreset = preset;
  document.querySelectorAll("#perspective-presets .sw-btn").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.preset === preset);
  });
  updatePerspective(filteredCompanies());
}

async function updatePerspective(companies) {
  const viewer = document.getElementById("stocks-perspective");
  if (!viewer || !companies.length) return;
  const fields = ["ticker", "name", "index_group", "sector_16", "bucket_4", "price", "fv_pro_12m", "upside_pro_pct", "rr_3y", "cagr_3y_pct", "rating", "tech_gate_status"];
  const rows = companies.map((company) => Object.fromEntries(fields.map((field) => [field, company[field] ?? null])));
  try {
    const perspective = await import("https://cdn.jsdelivr.net/npm/@finos/perspective@2.10.1/dist/cdn/perspective.js");
    if (!perspectiveWorker) perspectiveWorker = perspective.default.worker();
    if (perspectiveTable) await perspectiveTable.replace(rows);
    else {
      perspectiveTable = await perspectiveWorker.table(rows);
      await viewer.load(perspectiveTable);
    }
    const configs = {
      upside: { plugin: "X/Y Scatter", columns: ["upside_pro_pct", "rr_3y"], group_by: ["sector_16"], split_by: ["index_group"] },
      sector: { plugin: "Datagrid", group_by: ["sector_16"], split_by: [], columns: ["ticker", "upside_pro_pct", "cagr_3y_pct", "rr_3y"] },
      pivot: { plugin: "Datagrid", group_by: ["sector_16"], split_by: ["rating"], columns: ["upside_pro_pct", "rr_3y"] },
    };
    await viewer.restore(configs[currentPreset]);
  } catch (error) {
    status(`Nie udało się uruchomić FINOS Perspective: ${error.message}`, true);
  }
}

async function setupPerspective() {
  const tableButton = document.getElementById("view-table-btn");
  const perspectiveButton = document.getElementById("view-perspective-btn");
  const tablePanel = document.getElementById("stocks-table-panel");
  const perspectivePanel = document.getElementById("stocks-perspective-panel");
  tableButton.addEventListener("click", () => {
    tableButton.classList.add("is-active");
    perspectiveButton.classList.remove("is-active");
    tablePanel.classList.remove("hidden");
    perspectivePanel.classList.add("hidden");
  });
  perspectiveButton.addEventListener("click", () => {
    tableButton.classList.remove("is-active");
    perspectiveButton.classList.add("is-active");
    tablePanel.classList.add("hidden");
    perspectivePanel.classList.remove("hidden");
    updatePerspective(filteredCompanies());
  });
  document.querySelectorAll("#perspective-presets .sw-btn").forEach((button) => {
    button.addEventListener("click", () => setPreset(button.dataset.preset));
  });
}

function setupCompanySubtabs() {
  const activate = (tab) => {
    document.querySelectorAll("[data-company-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.companyPanel !== tab;
    });
    document.querySelectorAll("[data-company-subtab]").forEach((button) => {
      const selected = button.dataset.companySubtab === tab;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", String(selected));
    });
    window.setTimeout(() => CHARTS.forEach((chart) => chart.resize()), 0);
  };
  document.querySelectorAll("[data-company-subtab]").forEach((button) => {
    button.addEventListener("click", () => activate(button.dataset.companySubtab));
  });
  document.getElementById("company-watchlist").addEventListener("click", (event) => {
    const button = event.target.closest("[data-company-watch]");
    if (button) openCompany(button.dataset.companyWatch);
  });
  activate("overview");
}

function openCompany(ticker) {
  const company = findCompany(ticker);
  if (!company) return;
  activeTicker = company.ticker;
  const selector = document.getElementById("company-select");
  selector.value = company.ticker;
  document.querySelector('.cmd-tab[data-tab="company"]').click();
}

function findCompany(ticker) {
  const normalized = String(ticker || "").toUpperCase();
  return bundle?.companies.find((company) => company.ticker === normalized
    || company.current_ticker === normalized
    || (company.ticker_aliases || []).includes(normalized));
}

async function loadCompany(ticker) {
  const company = findCompany(ticker);
  if (!company) return;
  activeTicker = company.ticker;
  document.getElementById("company-select").value = company.ticker;
  document.getElementById("company-meta").textContent = `Dane: ${company.as_of_date || company.last_date || "—"} · FV Pro: ${company.valuation_source === "computed_local" ? "obliczenie lokalne" : company.valuation_source === "snapshot" ? "snapshot" : "brak danych"}`;
  try {
    let detail = DETAILS.get(company.ticker);
    if (!detail) {
      const response = await fetch(`data/${company.detail_file || `stocks/${encodeURIComponent(ticker)}.json`}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      detail = await response.json();
      DETAILS.set(company.ticker, detail);
    }
    if (activeTicker !== company.ticker) return;
    activeDetail = detail;
    renderCompany(company, detail);
  } catch (error) {
    if (activeTicker !== company.ticker) return;
    activeDetail = null;
    status(`Nie udało się załadować karty ${company.ticker}: ${error.message}`, true);
    document.getElementById("fundamentals-table").innerHTML = `<div class="stocks-empty">Brak szczegółów dla ${esc(company.ticker)}.</div>`;
  }
}

function companySummary(company) {
  const history = activeDetail?.history || [];
  const last = history.at(-1);
  const previous = history.at(-2);
  const price = finite(company.price) ? Number(company.price) : finite(last?.close) ? Number(last.close) : null;
  const previousClose = finite(previous?.close) ? Number(previous.close) : null;
  const dailyChange = price != null && previousClose != null ? price - previousClose : null;
  const dailyPercent = finite(company.change_1d_pct)
    ? Number(company.change_1d_pct)
    : dailyChange != null && previousClose !== 0 ? dailyChange / previousClose * 100 : null;
  const items = [
    ["Kurs", PLN(price)], ["1D", SIGNED_PCT(dailyPercent), dailyPercent],
    ["1Y", SIGNED_PCT(company.perf_1y_pct), company.perf_1y_pct],
    ["Kapitalizacja", company.mcap_mln == null ? "—" : `${NUM(company.mcap_mln, 0)} mln zł`],
    ["Śr. obrót 20D", company.avg_turnover_20d == null ? "—" : `${NUM(company.avg_turnover_20d, 0)} zł`],
    ["Rating", valueOrDash(company.rating)],
  ];
  document.getElementById("company-overview").innerHTML = items.map(([label, value, change]) => `
    <div class="spot-cell"><span class="kpi-lbl">${label}</span><strong class="spot-val ${finite(change) ? Number(change) >= 0 ? "stocks-positive" : "stocks-negative" : ""}">${value}</strong></div>`).join("");
  const logo = document.getElementById("company-logo");
  logo.style.setProperty("--sector-accent", sectorColor(company.sector_16));
  logo.classList.remove("has-logo");
  logo.innerHTML = `${company.logo_url ? `<img class="stock-avatar-image" src="${esc(company.logo_url)}" alt="" />` : ""}<span class="stock-avatar-initials">${esc(String(company.ticker || "?").slice(0, 2).toUpperCase())}</span>`;
  const logoImage = logo.querySelector(".stock-avatar-image");
  if (logoImage) {
    logoImage.addEventListener("load", () => logo.classList.add("has-logo"));
    logoImage.addEventListener("error", () => logoImage.remove());
  }
  document.getElementById("company-title").textContent = company.current_name || company.name || company.current_ticker || company.ticker;
  const shownTicker = company.current_ticker || company.ticker;
  const historic = shownTicker !== company.ticker ? ` · dawniej ${company.ticker}` : "";
  const delisted = company.listing_status_label ? ` · ${company.listing_status_label}` : "";
  document.getElementById("company-exchange-badge").textContent = `${shownTicker} · GPW${company.index_group ? ` · ${company.index_group}` : ""}${historic}${delisted}`;
  const priceSource = company.price_source === "yfinance_cache"
    ? `Yahoo Finance cache · ${company.price_source_symbol || "ticker niepodany"}`
    : company.price_source || "brak potwierdzonego kursu";
  const mappingSource = "";
  const listingSource = "";
  document.getElementById("company-meta").textContent =
    `Dane: ${company.as_of_date || company.last_date || "—"} · źródło kursu: ${priceSource} · FV Pro: ${company.valuation_source === "computed_local" ? "obliczenie lokalne" : company.valuation_source === "snapshot" ? "snapshot" : "brak danych"}${mappingSource}${listingSource}`;
  document.getElementById("company-quote").innerHTML = `
    <strong>${PLN(price)}</strong>
    <span class="${finite(dailyPercent) ? Number(dailyPercent) >= 0 ? "stocks-positive" : "stocks-negative" : ""}">
      ${dailyChange == null ? "—" : `${dailyChange > 0 ? "+" : ""}${PLN(dailyChange)}`} ${SIGNED_PCT(dailyPercent)}
    </span>`;
  const yearRows = history.slice(-252);
  const yearLows = yearRows.filter((row) => finite(row.low)).map((row) => Number(row.low));
  const yearHighs = yearRows.filter((row) => finite(row.high)).map((row) => Number(row.high));
  const yearLow = yearLows.length ? Math.min(...yearLows) : null;
  const yearHigh = yearHighs.length ? Math.max(...yearHighs) : null;
  const position = yearLow != null && yearHigh != null && yearHigh > yearLow && price != null
    ? Math.max(0, Math.min(100, (price - yearLow) / (yearHigh - yearLow) * 100)) : null;
  document.getElementById("company-52w").innerHTML = yearLow == null || yearHigh == null
    ? '<span class="company-range-label">Zakres 52 tygodni</span><span class="company-range-empty">Brak historii cen</span>'
    : `<span class="company-range-label">Zakres 52 tygodni · ${position == null ? "pozycja kursu: —" : `kurs w ${PCT(position)}`}</span>
      <div class="company-range-track" role="img" aria-label="Zakres 52 tygodni od ${PLN(yearLow)} do ${PLN(yearHigh)}">${position == null ? "" : `<i style="left:${position}%"></i>`}</div>
      <div class="company-range-values"><span>${PLN(yearLow)}</span><span>${PLN(yearHigh)}</span></div>`;
  renderCompanyAssetActions(company);
  renderCompanySidebar(company, history, price);
}

function renderCompanySidebar(company, history, price) {
  const entries = new Map([[company.ticker, { company, tags: ["Aktywna karta"] }]]);
  if (portfolioReady) {
    const state = portfolioStore.getState();
    for (const favorite of state.favorites) {
      if (favorite.asset_type !== "stock") continue;
      const item = findCompany(favorite.ticker);
      if (!item) continue;
      const entry = entries.get(item.ticker) || { company: item, tags: [] };
      entry.tags.push("Ulubione");
      entries.set(item.ticker, entry);
    }
    const portfolio = state.portfolios.find((item) => item.id === state.active_portfolio_id);
    for (const position of portfolio?.positions || []) {
      if (position.asset_type !== "stock") continue;
      const item = findCompany(position.ticker);
      if (!item) continue;
      const entry = entries.get(item.ticker) || { company: item, tags: [] };
      entry.tags.push("Portfel");
      entries.set(item.ticker, entry);
    }
  }
  document.getElementById("company-watchlist").innerHTML = [...entries.values()].map(({ company: item, tags }) => `
    <button class="company-watch-item ${item.ticker === company.ticker ? "is-current" : ""}" type="button" data-company-watch="${esc(item.ticker)}">
      <span><strong>${esc(item.current_ticker || item.ticker)}</strong><small>${esc(item.current_name || item.name || "")}</small></span>
      <small>${esc([...new Set(tags)].join(" · "))}</small>
    </button>`).join("");
  const recent = history.slice(-30);
  const volume = recent.at(-1)?.volume;
  document.getElementById("company-quick-stats").innerHTML = `
    <div><span>Kurs</span><strong>${PLN(price)}</strong></div>
    <div><span>Wolumen 1D</span><strong>${finite(volume) ? NUM(volume, 0) : "—"}</strong></div>
    <div><span>Śr. wolumen 30D</span><strong>${finite(company.avg_vol_30d) ? NUM(company.avg_vol_30d, 0) : "—"}</strong></div>
    <div><span>Śr. obrót 20D</span><strong>${finite(company.avg_turnover_20d) ? `${NUM(company.avg_turnover_20d, 0)} zł` : "—"}</strong></div>`;
}

function renderCompanyOverviewChart(company, history) {
  document.getElementById("company-full-chart").href = `charts.html?symbol=${encodeURIComponent(company.ticker)}`;
  const rows = history.filter((row) => row.trade_date && finite(row.close)).slice(-180);
  if (!rows.length) {
    setOptions("company-overview-chart", {
      backgroundColor: "transparent",
      title: { text: "Brak zweryfikowanej historii cen", left: "center", top: "middle", textStyle: { color: "#9cb0d1", fontSize: 12, fontWeight: "normal" } },
      xAxis: { show: false }, yAxis: { show: false }, series: [],
    });
    return;
  }
  const previous = history.length > 1 && finite(history.at(-2)?.close) ? Number(history.at(-2).close) : null;
  setOptions("company-overview-chart", {
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", valueFormatter: (value) => PLN(value) },
    grid: { left: 62, right: 22, top: 24, bottom: 34 },
    xAxis: { type: "category", data: rows.map((row) => row.trade_date), ...axisStyle, axisLabel: { ...axisStyle.axisLabel, hideOverlap: true } },
    yAxis: { type: "value", scale: true, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value) } },
    series: [{
      name: company.current_ticker || company.ticker,
      type: "line",
      data: rows.map((row) => Number(row.close)),
      showSymbol: false,
      lineStyle: { color: "#2962ff", width: 2 },
      areaStyle: { color: "rgba(41,98,255,.09)" },
      ...(previous == null ? {} : { markLine: {
        symbol: "none",
        label: { formatter: "Poprzednie zamknięcie", color: "#c5c9d1", fontSize: 10 },
        lineStyle: { color: "#777d88", type: "dashed", width: 1 },
        data: [{ yAxis: previous }],
      } }),
    }],
  });
}

function renderFairValueSummary(company) {
  const isComplete = finite(company.fv_pro_12m);
  const price = finite(company.price) ? Number(company.price) : null;
  const inRange = finite(company.mos_low) && finite(company.mos_high) && price != null
    ? price >= Number(company.mos_low) && price <= Number(company.mos_high) : null;
  document.getElementById("company-fv-summary").innerHTML = `
    <div class="company-fv-value">${isComplete ? PLN(company.fv_pro_12m) : "—"}</div>
    <div class="company-fv-row"><span>Upside Pro</span><strong class="${finite(company.upside_pro_pct) ? Number(company.upside_pro_pct) >= 0 ? "stocks-positive" : "stocks-negative" : ""}">${SIGNED_PCT(company.upside_pro_pct)}</strong></div>
    <div class="company-fv-row"><span>Strefa MoS</span><strong>${inRange == null ? "—" : inRange ? "Kurs w strefie" : "Poza strefą"}${finite(company.mos_low) && finite(company.mos_high) ? ` · ${PLN(company.mos_low)}–${PLN(company.mos_high)}` : ""}</strong></div>
    <div class="company-fv-row"><span>Rating Hetman</span><strong>${valueOrDash(company.rating)}</strong></div>
    <div class="company-fv-row"><span>Konsensus BM (Target)</span><strong>${finite(company.target_price) ? `${PLN(company.target_price)} (${SIGNED_PCT(company.target_upside_pct)})` : "—"}</strong></div>
    <small>Źródło: ${company.valuation_source === "snapshot" ? "zapisany snapshot" : company.valuation_source === "computed_local" ? "obliczenie lokalne FV Pro" : "brak potwierdzonej wyceny"}.</small>`;
}

function loadNewsBundle() {
  if (newsBundle) return Promise.resolve(newsBundle);
  if (!newsBundlePromise && !newsBundleError) {
    newsBundlePromise = fetch("data/news_bundle.json")
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        newsBundle = data;
        newsBundleError = null;
        return data;
      })
      .catch((error) => {
        newsBundleError = error;
        newsBundlePromise = null;
        throw error;
      });
  }
  return newsBundlePromise;
}

function renderCompanyNews(company) {
  const targets = [document.getElementById("company-latest-news"), document.getElementById("company-news-list")];
  if (!newsBundle) {
    const message = newsBundleError
      ? `Nie można wczytać lokalnego pakietu wiadomości: ${newsBundleError.message}`
      : "Ładowanie wiadomości z lokalnego pakietu…";
    targets.forEach((target) => { target.innerHTML = `<p class="company-news-empty">${esc(message)}</p>`; });
    if (!newsBundlePromise) {
      loadNewsBundle().then(() => {
        if (activeTicker === company.ticker) renderCompanyNews(company);
      }).catch(() => {
        if (activeTicker === company.ticker) renderCompanyNews(company);
      });
    }
    return;
  }
  const tickers = new Set([company.ticker, company.current_ticker, ...(company.ticker_aliases || [])].filter(Boolean).map((value) => String(value).toUpperCase()));
  const items = (newsBundle.items || []).filter((item) => (item.tickers || []).some((ticker) => tickers.has(String(ticker).toUpperCase())))
    .filter((item) => item.published_at && !Number.isNaN(Date.parse(item.published_at)) && Date.parse(item.published_at) <= Date.now())
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  const renderItem = (item) => {
    const date = new Date(item.published_at).toLocaleDateString("pl-PL");
    const link = /^https:\/\//i.test(item.url || "");
    return `<article class="company-news-item"><small>${esc(date)} · ${esc(item.source || "Źródło niepodane")} · ${esc(item.category || "Wiadomość")}</small>
      <strong>${link ? `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title || "Wiadomość bez tytułu")}</a>` : esc(item.title || "Wiadomość bez tytułu")}</strong>
      ${item.summary ? `<p>${esc(item.summary)}</p>` : ""}</article>`;
  };
  targets[0].innerHTML = items.length ? items.slice(0, 3).map(renderItem).join("") : '<p class="company-news-empty">Brak wiadomości przypisanych do tego tickera w pakiecie.</p>';
  targets[1].innerHTML = items.length ? items.map(renderItem).join("") : '<p class="company-news-empty">Brak wiadomości przypisanych do tego tickera w pakiecie.</p>';
}

function renderCompanyTechnicalGauge(company, detail) {
  const latest = detail.technical?.series?.at(-1) || {};
  const price = finite(company.price) ? Number(company.price) : null;
  const votes = [];
  for (const key of ["ema_20", "ema_50", "ema_200", "sma_50", "sma_200"]) {
    if (price == null || !finite(latest[key])) continue;
    votes.push(price > Number(latest[key]) ? "buy" : price < Number(latest[key]) ? "sell" : "neutral");
  }
  if (finite(latest.rsi_14)) votes.push(Number(latest.rsi_14) < 30 ? "buy" : Number(latest.rsi_14) > 70 ? "sell" : "neutral");
  if (finite(latest.macd) && finite(latest.macd_signal)) votes.push(Number(latest.macd) > Number(latest.macd_signal) ? "buy" : Number(latest.macd) < Number(latest.macd_signal) ? "sell" : "neutral");
  if (finite(latest.atr_14)) votes.push("neutral");
  const counts = { buy: votes.filter((vote) => vote === "buy").length, neutral: votes.filter((vote) => vote === "neutral").length, sell: votes.filter((vote) => vote === "sell").length };
  const gauge = document.getElementById("company-technical-gauge");
  if (!votes.length) {
    const previousChart = CHARTS.get("company-technical-gauge");
    if (previousChart) {
      previousChart.dispose();
      CHARTS.delete("company-technical-gauge");
    }
    gauge.innerHTML = '<div class="company-news-empty">Brak wystarczających danych wskaźnikowych.</div>';
    requestAnimationFrame(() => CHARTS.get("company-technical-gauge")?.resize());
  document.getElementById("company-technical-votes").textContent = "";
    return;
  }
  const prevGauge = CHARTS.get("company-technical-gauge");
  if (prevGauge) { prevGauge.dispose(); CHARTS.delete("company-technical-gauge"); }
  gauge.innerHTML = "";
  const score = ((counts.buy + counts.neutral / 2) / votes.length) * 100;
  setOptions("company-technical-gauge", {
    backgroundColor: "transparent",
    series: [{
      type: "gauge", min: 0, max: 100, startAngle: 180, endAngle: 0, radius: "92%",
      center: ["50%", "76%"],
      axisLine: { lineStyle: { width: 13, color: [[.25, "#f23645"], [.75, "#777d88"], [1, "#089981"]] } },
      pointer: { length: "62%", width: 4, itemStyle: { color: "#f4f6f9" } },
      axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false },
      detail: { valueAnimation: false, formatter: (value) => value < 35 ? "Sprzedaj" : value > 65 ? "Kup" : "Neutralnie", color: "#f4f6f9", fontSize: 13, offsetCenter: [0, "20%"] },
      data: [{ value: score }],
    }],
  });
  document.getElementById("company-technical-votes").textContent = `Kup: ${counts.buy} · Neutralne: ${counts.neutral} · Sprzedaj: ${counts.sell} · N=${votes.length}. ATR jest zmiennością, nie kierunkiem.`;
}

function renderCompanyTechnicalPatterns(history) {
  const target = document.getElementById("company-technical-patterns");
  if (!history.length) {
    target.innerHTML = '<p class="company-news-empty">Brak historii OHLCV do analizy formacji.</p>';
    return;
  }
  const candles = detectCandlestickPatterns(history).slice(-8).reverse();
  const structure = detectMarketStructure(history).events.slice(-8).reverse();
  const rows = [
    ...candles.map((item) => ({ kind: "Świeca", name: item.name, date: history[item.index]?.trade_date, direction: item.direction })),
    ...structure.map((item) => ({ kind: "Struktura", name: item.type, date: history[item.index]?.trade_date, direction: item.direction })),
  ].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 12);
  target.innerHTML = rows.length
    ? `<div class="stocks-scroll"><table class="term-table"><thead><tr><th>ŹRÓDŁO</th><th>FORMACJA / ZDARZENIE</th><th>DATA</th><th>KIERUNEK</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.kind)}</td><td>${esc(row.name)} <button type="button" class="pattern-help-button" data-pattern-help="${esc(row.name)}" data-pattern-direction="${esc(row.direction)}" aria-label="Wyjaśnij ${esc(row.name)}">?</button></td><td>${valueOrDash(row.date)}</td><td>${row.direction === "up" ? "Wzrostowy" : row.direction === "down" ? "Spadkowy" : "Neutralny"}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="company-news-empty">Brak wykrytych formacji w dostępnej historii.</p>';
}

function setupTechnicalControls() {
  document.querySelectorAll("#price-chart-modes [data-chart-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      priceChartMode = button.dataset.chartMode;
      document.querySelectorAll("#price-chart-modes [data-chart-mode]").forEach((item) => item.classList.toggle("is-active", item === button));
      if (activeTicker && activeDetail) renderPriceChart(findCompany(activeTicker), activeDetail.history || [], activeDetail.technical || {});
    });
  });
  document.querySelectorAll("#price-chart-ranges [data-chart-range]").forEach((button) => {
    button.addEventListener("click", () => {
      priceChartRange = button.dataset.chartRange;
      document.querySelectorAll("#price-chart-ranges [data-chart-range]").forEach((item) => item.classList.toggle("is-active", item === button));
      if (activeTicker && activeDetail) renderPriceChart(findCompany(activeTicker), activeDetail.history || [], activeDetail.technical || {});
    });
  });
  const picker = document.getElementById("indicator-picker");
  const pickerButton = document.getElementById("indicator-picker-btn");
  const popover = document.getElementById("indicator-popover");
  pickerButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const opening = popover.classList.contains("hidden");
    popover.classList.toggle("hidden", !opening);
    pickerButton.setAttribute("aria-expanded", String(opening));
  });
  document.addEventListener("click", (event) => {
    if (!picker.contains(event.target)) {
      popover.classList.add("hidden");
      pickerButton.setAttribute("aria-expanded", "false");
    }
  });
  document.querySelectorAll("#indicator-popover [data-overlay]").forEach((button) => {
    button.addEventListener("click", () => {
      const overlay = button.dataset.overlay;
      if (activeTechnicalOverlays.has(overlay)) activeTechnicalOverlays.delete(overlay);
      else activeTechnicalOverlays.add(overlay);
      button.classList.toggle("is-active", activeTechnicalOverlays.has(overlay));
      if (activeTicker && activeDetail) renderPriceChart(findCompany(activeTicker), activeDetail.history || [], activeDetail.technical || {});
    });
  });
  document.querySelectorAll("#indicator-popover [data-panel]").forEach((button) => {
    button.addEventListener("click", () => {
      const panel = button.dataset.panel;
      if (activeTechnicalPanels.has(panel)) activeTechnicalPanels.delete(panel);
      else activeTechnicalPanels.add(panel);
      button.classList.toggle("is-active", activeTechnicalPanels.has(panel));
      if (activeTicker && activeDetail) renderPriceChart(findCompany(activeTicker), activeDetail.history || [], activeDetail.technical || {});
    });
  });
}

function setupFundamentalsControls() {
  document.querySelectorAll("#fundamentals-period-tabs [data-period]").forEach((button) => {
    button.addEventListener("click", () => {
      fundamentalsPeriod = button.dataset.period;
      document.querySelectorAll("#fundamentals-period-tabs [data-period]").forEach((item) => item.classList.toggle("is-active", item === button));
      if (activeTicker && activeDetail) renderFundamentals(findCompany(activeTicker), activeDetail);
    });
  });
  document.querySelectorAll("#financial-statement-tabs [data-statement]").forEach((button) => {
    button.addEventListener("click", () => {
      financialStatement = button.dataset.statement;
      document.querySelectorAll("#financial-statement-tabs [data-statement]").forEach((item) => item.classList.toggle("is-active", item === button));
      if (activeTicker && activeDetail) renderFundamentals(findCompany(activeTicker), activeDetail);
    });
  });
}

function setupCycleControls() {
  document.querySelectorAll("#cycle-view-tabs [data-cycle-view]").forEach((button) => {
    button.addEventListener("click", () => {
      cycleView = button.dataset.cycleView;
      document.querySelectorAll("#cycle-view-tabs [data-cycle-view]").forEach((item) => item.classList.toggle("is-active", item === button));
      document.getElementById("cycle-clock-chart").classList.toggle("hidden", cycleView !== "clock");
      document.getElementById("cycle-date-markers").classList.toggle("hidden", cycleView !== "clock");
      document.getElementById("cycle-chart").classList.toggle("hidden", cycleView !== "timeline");
      document.getElementById("cycle-chart-title").textContent = cycleView === "clock"
        ? "Zegar cyklu · poziom × momentum" : "Poziom vs momentum · ostatnie 24 miesiące";
      if (bundle) {
        renderCycle();
        window.setTimeout(() => CHARTS.forEach((chart) => chart.resize()), 0);
      }
    });
  });
}

function renderTechnicalPlan(company, technical) {
  const setup = technical.setup;
  const latest = technical.series?.at(-1) || {};
  const price = company.price;
  const atr = latest.atr_14;
  const ema200 = latest.ema_200;
  const trend = finite(price) && finite(ema200)
    ? Number(price) > Number(ema200) ? "Byczy" : "Niedźwiedzi"
    : "Brak danych";
  const rsiStatus = finite(latest.rsi_14)
    ? Number(latest.rsi_14) > 70 ? "Wykupienie" : Number(latest.rsi_14) < 30 ? "Wyprzedanie" : "Neutralny"
    : "Brak danych";
  const macdStatus = finite(latest.macd) && finite(latest.macd_signal)
    ? Number(latest.macd) > Number(latest.macd_signal) ? "Byczy" : "Niedźwiedzi"
    : "Brak danych";
  const averageState = (value) => finite(price) && finite(value)
    ? Number(price) >= Number(value) ? "Kurs powyżej średniej" : "Kurs poniżej średniej"
    : "";
  const values = [
    ["EMA 20", PLN(latest.ema_20), averageState(latest.ema_20)],
    ["EMA 50", PLN(latest.ema_50), averageState(latest.ema_50)],
    ["EMA 200", PLN(latest.ema_200), trend],
    ["SMA 50", PLN(latest.sma_50), averageState(latest.sma_50)],
    ["SMA 200", PLN(latest.sma_200), averageState(latest.sma_200)],
    ["RSI (14)", latest.rsi_14 == null ? "—" : NUM(latest.rsi_14), rsiStatus],
    ["MACD", latest.macd == null ? "—" : `${NUM(latest.macd)} · sygnał ${NUM(latest.macd_signal)}`, macdStatus],
    ["ATR (14)", atr == null ? "—" : `${PLN(atr)} · ${finite(price) && price !== 0 ? PCT(atr / price * 100) : "—"}`, ""],
    ["Trend vs EMA200", finite(ema200) ? trend : "—", trend],
    ["Stop-Loss", PLN(setup?.stop_loss), ""],
    ["Take-Profit", PLN(setup?.take_profit), ""],
    ["Risk / Reward", setup?.risk_reward == null ? "—" : NUM(setup.risk_reward), ""],
  ];
  const fib = setup?.fib_levels || {};
  document.getElementById("technical-plan").innerHTML = `
    <div class="technical-metric-grid">${values.map(([label, value, state]) => `<div class="technical-metric"><span>${label}</span><strong>${value}</strong>${state ? `<small class="technical-state">${esc(state)}</small>` : ""}</div>`).join("")}</div>
    <div class="fib-levels"><span class="pane-title">Zniesienia Fibonacciego</span>${Object.entries(fib).map(([ratio, value]) => `<span class="fib-level"><b>${PCT(Number(ratio) * 100)}</b><span>${PLN(value)}</span></span>`).join("") || '<span class="text-muted">Brak wystarczających danych cenowych.</span>'}</div>`;
}

function bollingerBands(history, period = 20) {
  const closes = history.map((row) => finite(row.close) ? Number(row.close) : null);
  return closes.map((close, index) => {
    if (close == null || index + 1 < period) return { upper: null, lower: null };
    const window = closes.slice(index + 1 - period, index + 1);
    if (window.some((value) => value == null)) return { upper: null, lower: null };
    const mean = window.reduce((sum, value) => sum + value, 0) / period;
    const deviation = Math.sqrt(window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period);
    return { upper: mean + 2 * deviation, lower: mean - 2 * deviation };
  });
}

function renderPriceChart(company, history, technical = {}) {
  const seriesData = technical.series || [];
  const count = ({ "1M": 21, "3M": 63, "6M": 126, "1Y": 252, "3Y": 750 })[priceChartRange] || 750;
  const start = Math.max(0, history.length - count);
  const rows = history.slice(start);
  const indicatorRows = seriesData.slice(start);
  const dates = rows.map((row) => row.trade_date);
  const panelKeys = ["rsi", "macd", "atr"].filter((key) => activeTechnicalPanels.has(key));
  const chartElement = document.getElementById("price-chart");
  chartElement.style.height = `${420 + panelKeys.length * 75}px`;
  const priceValues = priceChartMode === "candlestick"
    ? rows.map((row) => [row.open, row.close, row.low, row.high])
    : rows.map((row) => row.close);
  const colors = {
    ema_20: "#2962ff", ema_50: "#ff9800", ema_200: "#38bdf8",
    sma_50: "#089981", sma_200: "#38bdf8",
  };
  const series = [{
    name: "Kurs",
    type: priceChartMode === "candlestick" ? "candlestick" : "line",
    xAxisIndex: 0,
    yAxisIndex: 0,
    data: priceValues,
    showSymbol: false,
    itemStyle: { color: "#089981", color0: "#f23645", borderColor: "#089981", borderColor0: "#f23645" },
    lineStyle: { color: "#e5e7eb", width: 1.6 },
  }];
  const overlaySpecs = [
    ["ema20", "ema_20", "EMA 20"], ["ema50", "ema_50", "EMA 50"],
    ["ema200", "ema_200", "EMA 200"], ["sma50", "sma_50", "SMA 50"],
    ["sma200", "sma_200", "SMA 200"],
  ];
  for (const [overlay, key, label] of overlaySpecs) {
    if (!activeTechnicalOverlays.has(overlay)) continue;
    series.push({
      name: label, type: "line", xAxisIndex: 0, yAxisIndex: 0,
      data: indicatorRows.map((row) => row[key]), showSymbol: false, connectNulls: false,
      lineStyle: { color: colors[key], width: key.endsWith("200") ? 1.8 : 1.2 },
    });
  }
  if (activeTechnicalOverlays.has("bollinger")) {
    const bands = bollingerBands(rows);
    for (const [key, name] of [["upper", "BB upper"], ["lower", "BB lower"]]) {
      series.push({
        name, type: "line", xAxisIndex: 0, yAxisIndex: 0,
        data: bands.map((point) => point[key]), showSymbol: false, connectNulls: false,
        lineStyle: { color: "#8b949e", width: 1, type: "dashed" },
      });
    }
  }
  const markLineData = [];
  if (activeTechnicalOverlays.has("fibonacci")) {
    for (const [ratio, value] of Object.entries(technical.setup?.fib_levels || {})) {
      markLineData.push({ name: `Fibo ${ratio}`, yAxis: value, lineStyle: { color: "#9ca3af", type: "dotted" } });
    }
  }
  if (activeTechnicalOverlays.has("setup")) {
    if (finite(technical.setup?.stop_loss)) markLineData.push({ name: "Stop-Loss", yAxis: technical.setup.stop_loss, lineStyle: { color: "#f23645", type: "dashed" } });
    if (finite(technical.setup?.take_profit)) markLineData.push({ name: "Take-Profit", yAxis: technical.setup.take_profit, lineStyle: { color: "#089981", type: "dashed" } });
  }
  if (activeTechnicalOverlays.has("valuation")) {
    for (const [name, value, color] of [
      ["FV Pro", company.fv_pro_12m, "#f8fafc"],
      ["FV Std", company.fv_std_12m, "#93c5fd"],
      ["FV 3Y", company.fv_3y_base, "#38bdf8"],
    ]) if (finite(value)) markLineData.push({ name, yAxis: value, lineStyle: { color, type: "dashed" } });
  }
  if (markLineData.length) {
    series[0].markLine = {
      symbol: "none",
      label: { show: true, position: "end", color: "#f3f4f6", fontSize: 10, formatter: ({ name, value }) => `${name} ${NUM(value)}` },
      data: markLineData,
    };
  }
  const panelTop = 67 - panelKeys.length * 5;
  const volumeTop = panelTop + 6;
  const indicatorTop = volumeTop + 14;
  const indicatorHeight = panelKeys.length
    ? (95 - indicatorTop - (panelKeys.length - 1) * 2) / panelKeys.length
    : 0;
  const grid = [
    { left: 64, right: 180, top: 24, height: `${panelTop}%` },
    { left: 64, right: 180, top: `${volumeTop}%`, height: "11%" },
    ...panelKeys.map((_, index) => ({
      left: 64, right: 180, top: `${indicatorTop + index * (indicatorHeight + 2)}%`,
      height: `${indicatorHeight}%`,
    })),
  ];
  const axisCount = 2 + panelKeys.length;
  const xAxes = Array.from({ length: axisCount }, (_, index) => ({
    type: "category", data: dates, gridIndex: index, boundaryGap: index === 0 && priceChartMode === "candlestick",
    axisLabel: { ...axisStyle.axisLabel, show: index === axisCount - 1 },
    axisLine: axisStyle.axisLine, splitLine: { show: false },
  }));
  const yAxes = [
    { type: "value", gridIndex: 0, scale: true, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value) } },
    { type: "value", gridIndex: 1, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, show: false } },
    ...panelKeys.map((key, index) => ({
      type: "value", gridIndex: index + 2, ...axisStyle,
      ...(key === "rsi" ? { min: 0, max: 100 } : {}),
      axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value, 0) },
    })),
  ];
  const chartSeries = [
    ...series,
    {
      name: "Wolumen", type: "bar", xAxisIndex: 1, yAxisIndex: 1,
      data: rows.map((row, index) => ({
        value: row.volume,
        itemStyle: { color: index > 0 && Number(row.close) < Number(rows[index - 1].close) ? "#f23645" : "#089981" },
      })),
    },
  ];
  panelKeys.forEach((key, panelIndex) => {
    const axisIndex = panelIndex + 2;
    if (key === "rsi") {
      chartSeries.push({
        name: "RSI (14)", type: "line", xAxisIndex: axisIndex, yAxisIndex: axisIndex,
        data: indicatorRows.map((row) => row.rsi_14), showSymbol: false,
        lineStyle: { color: "#b388ff", width: 1.3 },
        markArea: {
          silent: true, label: { show: false },
          data: [
            [{ yAxis: 0, itemStyle: { color: "rgba(242,54,69,.08)" } }, { yAxis: 30 }],
            [{ yAxis: 70, itemStyle: { color: "rgba(38,166,154,.08)" } }, { yAxis: 100 }],
          ],
        },
        markLine: { symbol: "none", lineStyle: { color: "rgba(255,255,255,.3)", type: "dashed" }, label: { show: false }, data: [{ yAxis: 30 }, { yAxis: 70 }] },
      });
    } else if (key === "macd") {
      chartSeries.push(
        {
          name: "MACD histogram", type: "bar", xAxisIndex: axisIndex, yAxisIndex: axisIndex,
          data: indicatorRows.map((row) => ({
            value: row.macd_hist,
            itemStyle: { color: finite(row.macd_hist) && row.macd_hist >= 0 ? "#089981" : "#f23645" },
          })),
        },
        { name: "MACD", type: "line", xAxisIndex: axisIndex, yAxisIndex: axisIndex, data: indicatorRows.map((row) => row.macd), showSymbol: false, lineStyle: { color: "#2962ff", width: 1.2 } },
        { name: "Sygnał", type: "line", xAxisIndex: axisIndex, yAxisIndex: axisIndex, data: indicatorRows.map((row) => row.macd_signal), showSymbol: false, lineStyle: { color: "#ff9800", width: 1.1 } },
      );
    } else {
      chartSeries.push({
        name: "ATR (14)", type: "line", xAxisIndex: axisIndex, yAxisIndex: axisIndex,
        data: indicatorRows.map((row) => row.atr_14), showSymbol: false,
        lineStyle: { color: "#38bdf8", width: 1.3 },
      });
    }
  });
  const option = {
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", axisPointer: { type: "cross" }, valueFormatter: (value) => NUM(value) },
    axisPointer: { link: [{ xAxisIndex: Array.from({ length: axisCount }, (_, index) => index) }] },
    grid,
    graphic: panelKeys.map((key, index) => ({
      type: "text", left: 10, top: `${indicatorTop + index * (indicatorHeight + 2)}%`,
      style: { text: key.toUpperCase(), fill: "#8b949e", font: "10px Inter" },
    })),
    xAxis: xAxes,
    yAxis: yAxes,
    dataZoom: [{ type: "inside", xAxisIndex: Array.from({ length: axisCount }, (_, index) => index), start: 0, end: 100 }],
    series: chartSeries,
  };
  setOptions("price-chart", option);
  renderTechnicalPlan(company, technical);
}

function renderProfile(company, profile = {}) {
  const missing = '<p class="profile-missing">Brak danych w lokalnym cache i dostępnych źródłach profilu.</p>';
  const site = /^https:\/\//i.test(profile.website || "");
  const profileFacts = [
    ["Sektor", profile.sector || company.sector_16],
    ["Indeks", company.index_group],
    ["Rynek", "GPW · Polska"],
    ["Branża", profile.industry],
    ["Kraj działalności", profile.country],
    ["Liczba pracowników", finite(profile.full_time_employees) ? NUM(profile.full_time_employees, 0) : null],
  ];
  document.getElementById("company-profile-facts").innerHTML = `
    <dl class="company-profile-facts">${profileFacts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${valueOrDash(value)}</dd></div>`).join("")}
    <div><dt>Strona</dt><dd>${site ? `<a href="${esc(profile.website)}" target="_blank" rel="noopener noreferrer">${esc(profile.website)}</a>` : "—"}</dd></div>
    </dl>${profile.profile_source ? `<small class="profile-source">${esc(profile.profile_source)} · stan cache: ${valueOrDash(profile.profile_as_of)}</small>` : ""}`;
  const descriptionAvailable = Boolean(profile.description);
  document.getElementById("company-description").innerHTML = descriptionAvailable
    ? `<p>${esc(profile.description)}</p><span class="profile-source">${valueOrDash(profile.description_source)}</span>`
    : missing;
  const management = Array.isArray(profile.management) ? profile.management : [];
  document.getElementById("company-management").innerHTML = management.length
    ? `<ul class="profile-list">${management.map((item) => {
      const tenure = item.tenure || item.appointed_at;
      const age = finite(item.age) ? `Wiek: ${NUM(item.age, 0)}` : finite(item.birth_year) ? `Rok urodzenia: ${NUM(item.birth_year, 0)}` : "";
      return `<li><strong>${valueOrDash(item.name)}</strong><span>${valueOrDash(item.title)}</span><small>${[tenure, age].filter(Boolean).map(esc).join(" · ") || "Brak danych o stażu i wieku."}</small></li>`;
    }).join("")}</ul>${profile.management_as_of ? `<small class="profile-source">Pobrano: ${esc(profile.management_as_of)}</small>` : ""}`
    : missing;
  const holders = Array.isArray(profile.major_holders) ? profile.major_holders : [];
  const institutional = Array.isArray(profile.institutional_holders) ? profile.institutional_holders : [];
  document.getElementById("company-shareholders").innerHTML = holders.length || institutional.length
    ? `${holders.length ? `<dl class="company-holder-list">${holders.map((item) => `<div><dt>${valueOrDash(item.label || item.name)}</dt><dd>${valueOrDash(item.value ?? item.pct ?? item.shares)}</dd></div>`).join("")}</dl><small class="profile-source">${valueOrDash(profile.major_holders_source)} · stan cache: ${valueOrDash(profile.major_holders_as_of)}</small>` : ""}
      ${institutional.length ? `<p class="profile-source">Udziałowcy instytucjonalni · ${valueOrDash(profile.institutional_holders_source)}</p><dl class="company-holder-list">${institutional.map((item) => `<div><dt>${valueOrDash(item.name)}</dt><dd>${finite(item.ownership_fraction) ? PCT(Number(item.ownership_fraction) * 100) : finite(item.shares) ? `${NUM(item.shares, 0)} akcji` : "—"}${item.as_of_date ? ` · ${esc(item.as_of_date)}` : ""}</dd></div>`).join("")}</dl>` : ""}`
    : missing;
  const recommendations = Array.isArray(profile.recommendations) ? profile.recommendations : [];
  const consensus = profile.consensus;
  const items = recommendations.map((item) => `<tr><td>${valueOrDash(item.date)}</td><td>${valueOrDash(item.institution)}</td><td>${valueOrDash(item.rating)}</td><td class="num">${PLN(item.target_price)}</td></tr>`).join("");
  const consensusHtml = consensus?.metrics?.length
    ? `<p class="profile-source">Konsensus · ${valueOrDash(consensus.as_of_date)}</p>${consensus.metrics.map((metric) => `<div class="res-row"><span>${valueOrDash(metric.label || metric.name || metric.metric)}</span><strong>${valueOrDash(metric.value)}</strong></div>`).join("")}`
    : "";
  document.getElementById("company-consensus").innerHTML = items
    ? `<div class="stocks-scroll"><table class="term-table"><thead><tr><th>DATA</th><th>INSTYTUCJA</th><th>REKOMENDACJA</th><th class="num">CENA DOCELOWA</th></tr></thead><tbody>${items}</tbody></table></div>${consensusHtml}<small class="profile-source">Stan źródła: ${valueOrDash(profile.profile_as_of)}</small>`
    : consensusHtml || missing;
  document.querySelector("#company-description").closest(".company-profile-card").classList.toggle("is-empty", !descriptionAvailable);
  document.querySelector("#company-management").closest(".company-profile-card").classList.toggle("is-empty", !management.length);
  document.querySelector("#company-shareholders").closest(".company-profile-card").classList.toggle("is-empty", !holders.length && !institutional.length);
  const extCons = profile.broker_consensus_ext;
  if (!items && !consensusHtml && extCons && (finite(extCons.target_mean) || extCons.analyst_rating)) {
    document.getElementById("company-consensus").innerHTML = `
      <div class="res-row"><span>Ocena analityków (BM)</span><strong>${valueOrDash(extCons.analyst_rating)}</strong></div>
      <div class="res-row"><span>Target średni</span><strong>${PLN(extCons.target_mean)}</strong></div>
      <div class="res-row"><span>Target min. / max.</span><strong>${PLN(extCons.target_low)} – ${PLN(extCons.target_high)}</strong></div>
      <div class="res-row"><span>Liczba analityków</span><strong>${valueOrDash(extCons.analyst_count)}</strong></div>
      <small class="profile-source">Stan danych: ${valueOrDash(extCons.as_of)}</small>`;
  }
  const hasAnyCons = Boolean(items || consensusHtml || (extCons && (finite(extCons.target_mean) || extCons.analyst_rating)));
  document.querySelector("#company-consensus").closest(".company-profile-card").classList.toggle("is-empty", !hasAnyCons);
  const activeComp = bundle?.companies?.find((entry) => entry.ticker === activeTicker) || null;
  if (activeComp) {
    renderBrokerVsFvDuel(activeComp, profile);
    renderExtendedDossier(activeComp);
  }
}


function renderBrokerVsFvDuel(company, profile) {
  const host = document.getElementById("company-broker-duel");
  if (!host || !company) return;
  const ext = profile?.broker_consensus_ext || {};
  const recs = Array.isArray(profile?.recommendations) ? profile.recommendations : [];
  const price = finite(company.price) ? Number(company.price) : null;
  const fvPro = finite(company.fv_pro_12m) ? Number(company.fv_pro_12m) : null;
  const fvStd = finite(company.fv_std_12m) ? Number(company.fv_std_12m) : null;
  const targetMean = finite(ext.target_mean ?? company.target_price) ? Number(ext.target_mean ?? company.target_price) : null;
  const targetLow = finite(ext.target_low) ? Number(ext.target_low) : null;
  const targetHigh = finite(ext.target_high) ? Number(ext.target_high) : null;
  const bmUpside = (targetMean != null && price) ? ((targetMean / price) - 1) * 100 : (finite(company.target_upside_pct) ? Number(company.target_upside_pct) : null);
  const fvUpside = finite(company.upside_pro_pct) ? Number(company.upside_pro_pct) : null;
  const spreadPp = (fvUpside != null && bmUpside != null) ? (fvUpside - bmUpside) : null;

  // Zakres wizualny osi ceny vs BM vs FV Pro
  const axisPoints = [price, targetLow, targetMean, targetHigh, fvPro, fvStd].filter((v) => finite(v) && v > 0);
  let rangeBarHtml = "";
  if (axisPoints.length >= 2 && price) {
    const lo = Math.min(...axisPoints) * 0.92;
    const hi = Math.max(...axisPoints) * 1.08;
    const pos = (v) => Math.max(2, Math.min(98, ((v - lo) / Math.max(1e-6, hi - lo)) * 100));
    const bmBand = (targetLow && targetHigh)
      ? `<div class="duel-band" style="left:${pos(targetLow)}%;width:${Math.max(2, pos(targetHigh) - pos(targetLow))}%" title="Zakres BM: ${PLN(targetLow)} – ${PLN(targetHigh)}"></div>`
      : "";
    rangeBarHtml = `
      <div class="duel-axis-wrap">
        <div class="duel-axis-track">
          ${bmBand}
          <span class="duel-pin is-price" style="left:${pos(price)}%" title="Kurs bieżący: ${PLN(price)}"><i>Kurs</i><b>${PLN(price)}</b></span>
          ${targetMean ? `<span class="duel-pin is-bm" style="left:${pos(targetMean)}%" title="Target BM: ${PLN(targetMean)}"><i>BM</i><b>${PLN(targetMean)}</b></span>` : ""}
          ${fvPro ? `<span class="duel-pin is-fv" style="left:${pos(fvPro)}%" title="Hetman FV Pro: ${PLN(fvPro)}"><i>FV Pro</i><b>${PLN(fvPro)}</b></span>` : ""}
        </div>
      </div>`;
  }

  // Rozklad glosow analitykow (strongBuy -> strongSell)
  const sum = ext.summary;
  let votesHtml = "";
  if (sum) {
    const totalV = (sum.strong_buy || 0) + (sum.buy || 0) + (sum.hold || 0) + (sum.sell || 0) + (sum.strong_sell || 0);
    if (totalV > 0) {
      const seg = (cnt, cls, lbl) => cnt > 0 ? `<span class="duel-vseg ${cls}" style="width:${(cnt / totalV) * 100}%" title="${lbl}: ${cnt}">${cnt}</span>` : "";
      votesHtml = `
        <div class="duel-votes">
          <div class="duel-votes-head"><span>Rozkład ocen BM (${totalV})</span><small>Kupuj / Trzymaj / Sprzedaj</small></div>
          <div class="duel-votes-bar">
            ${seg((sum.strong_buy || 0) + (sum.buy || 0), "is-buy", "Kupuj / Mocne kupuj")}
            ${seg(sum.hold || 0, "is-hold", "Trzymaj")}
            ${seg((sum.sell || 0) + (sum.strong_sell || 0), "is-sell", "Sprzedaj / Mocne sprzedaj")}
          </div>
        </div>`;
    }
  }

  const recsRows = recs.slice(0, 8).map((r) => `
    <tr>
      <td>${valueOrDash(r.date)}</td>
      <td><b>${valueOrDash(r.institution)}</b></td>
      <td class="${ratingToneClass(r.rating)}">${valueOrDash(r.rating)}${r.from_rating ? ` <small class="text-muted">(poprz. ${esc(r.from_rating)})</small>` : ""}</td>
      <td class="num">${finite(r.target_price) ? PLN(r.target_price) : "—"}</td>
    </tr>`).join("");

  const verdict = spreadPp == null
    ? "Zestawienie modelu ilościowego Hetman z dostępnym konsensusem analityków rynkowych."
    : spreadPp >= 10
      ? `Model Hetman FV Pro jest o ${NUM(spreadPp, 1)} p.p. bardziej optymistyczny niż konsensus BM.`
      : spreadPp <= -10
        ? `Model Hetman FV Pro jest o ${NUM(Math.abs(spreadPp), 1)} p.p. ostrożniejszy niż konsensus BM.`
        : `Model Hetman FV Pro i konsensus BM są zbliżone (różnica ${NUM(spreadPp, 1)} p.p.).`;

  host.innerHTML = `
    <div class="pane-bar">
      <span class="pane-title">Rekomendacje biur maklerskich vs. Wycena modelowa Hetman (FV Pro)</span>
      <span class="text-muted">${esc(verdict)}</span>
    </div>
    <div class="duel-grid">
      <div class="duel-col is-bm">
        <div class="duel-col-head"><span>Konsensus Biur Maklerskich</span><strong class="${ratingToneClass(ext.analyst_rating || company.analyst_rating)}">${valueOrDash(ext.analyst_rating || company.analyst_rating)}</strong></div>
        <div class="duel-big">${targetMean != null ? PLN(targetMean) : "Brak targetu BM"}</div>
        <div class="duel-sub">Potencjał vs kurs: <b class="${bmUpside == null ? "" : bmUpside >= 0 ? "stocks-positive" : "stocks-negative"}">${SIGNED_PCT(bmUpside)}</b>${ext.analyst_count ? ` · ${ext.analyst_count} analityków` : ""}</div>
        <div class="duel-meta-grid">
          <div><small>Target min.</small><b>${targetLow != null ? PLN(targetLow) : "—"}</b></div>
          <div><small>Mediana BM</small><b>${finite(ext.target_median) ? PLN(ext.target_median) : "—"}</b></div>
          <div><small>Target max.</small><b>${targetHigh != null ? PLN(targetHigh) : "—"}</b></div>
        </div>
        ${votesHtml}
      </div>

      <div class="duel-col is-hetman">
        <div class="duel-col-head"><span>Wycena modelowa Hetman (FV Pro)</span><strong class="${ratingToneClass(company.rating)}">${valueOrDash(company.rating)}</strong></div>
        <div class="duel-big">${fvPro != null ? PLN(fvPro) : "—"}</div>
        <div class="duel-sub">Potencjał 12M: <b class="${fvUpside == null ? "" : fvUpside >= 0 ? "stocks-positive" : "stocks-negative"}">${SIGNED_PCT(fvUpside)}</b> · CAGR 3Y: <b>${SIGNED_PCT(company.cagr_3y_pct)}</b></div>
        <div class="duel-meta-grid">
          <div><small>FV Std 12M</small><b>${fvStd != null ? PLN(fvStd) : "—"}</b></div>
          <div><small>Strefa MoS</small><b>${finite(company.mos_low) && finite(company.mos_high) ? `${PLN(company.mos_low)}–${PLN(company.mos_high)}` : "—"}</b></div>
          <div><small>3Y Base / Bull</small><b>${finite(company.fv_3y_base) ? PLN(company.fv_3y_base) : "—"} / ${finite(company.fv_3y_bull) ? PLN(company.fv_3y_bull) : "—"}</b></div>
        </div>
        <small class="duel-disclaimer">Wycena ilościowa (DCF + mnożniki) ma charakter wyłącznie analityczno-edukacyjny i nie stanowi rekomendacji inwestycyjnej.</small>
      </div>
    </div>
    ${rangeBarHtml}
    ${recsRows ? `<div class="stocks-scroll duel-recs-wrap"><table class="term-table"><thead><tr><th>Data</th><th>Biuro maklerskie / Instytucja</th><th>Rekomendacja</th><th class="num">Cena docelowa</th></tr></thead><tbody>${recsRows}</tbody></table></div>` : ""}
  `;
}

let activeDossierTab = "info";
function renderExtendedDossier(company) {
  const host = document.getElementById("company-extended-dossier");
  if (!host || !company) return;
  const groups = [
    { id: "info", label: "Informacje", keys: ["sector_16", "ipo_date", "free_float_pct", "target_price", "target_upside_pct", "analyst_rating", "analyst_count", "fv_pro_12m", "upside_pro_pct", "rating", "mcap_mln"] },
    { id: "market", label: "Dane rynkowe", keys: ["price", "perf_1d_pct", "day_open", "day_high", "day_low", "day_range_pct", "gap_pct", "avg_vol_30d", "price_x_volume", "avg_turnover_20d", "perf_1w_pct", "perf_1m_pct", "perf_3m_pct", "perf_6m_pct", "perf_ytd_pct", "perf_1y_pct", "beta", "volatility_ann_pct", "pre_market_price", "pre_market_gap_pct", "post_market_price", "post_market_gap_pct"] },
    { id: "tech", label: "Techniczne", keys: ["aroon_up", "aroon_down", "aroon_osc", "adr_14", "adr_pct_14", "bb_upper", "bb_mid", "bb_lower", "bb_pct_b", "bb_width_pct", "stoch_rsi_k", "stoch_rsi_d", "sma_20", "sma_50", "sma_200", "rsi_14", "mfi_14", "momentum_10", "momentum_10_pct", "oscillator_rating", "ma_rating", "atr_pct", "dist_ema200_pct"] },
    { id: "fin", label: "Finansowe", keys: ["total_revenue_mln", "net_revenue_mln", "cost_of_sales_mln", "cost_of_sales_est_mln", "gross_profit_mln", "rd_expense_mln", "operating_income_mln", "ebitda_mln", "net_income_mln", "eps_basic", "eps_diluted", "dps", "cfo_mln", "cfi_mln", "cff_mln", "fcf_mln", "fcf_est_mln", "dcf_value", "cash_short_term_mln", "goodwill_mln", "net_debt_mln", "total_debt_mln", "total_equity_mln", "total_liabilities_mln"] },
    { id: "val", label: "Wycena", keys: ["pe", "pb", "earnings_yield_pct", "ev_mln", "ev_mcap_ratio_pct", "ev_ebitda", "ev_sales", "ev_fcf", "price_to_sales", "price_to_nwc", "fv_pro_12m", "fv_std_12m", "upside_pro_pct"] },
    { id: "growth", label: "Wzrost", keys: ["rev_growth_yoy_pct", "rev_cagr_3y_pct", "ebitda_growth_yoy_pct", "ebit_growth_yoy_pct", "net_income_growth_yoy_pct", "eps_growth_yoy_pct", "fcf_growth_yoy_pct", "cagr_3y_pct"] },
    { id: "margins", label: "Marże i Zdrowie", keys: ["gross_margin_pct", "ebitda_margin_pct", "ebit_margin_pct", "net_margin_pct", "fcf_margin_pct", "roa_pct", "roe_pct", "roce_pct", "roic_pct", "current_ratio", "quick_ratio", "cash_ratio", "debt_to_assets", "debt_to_ebitda", "net_debt_ebitda", "total_debt_to_capital_pct", "asset_to_equity", "ebitda_interest_coverage", "bvps", "employees", "revenue_per_employee_k", "piotroski_f_score", "altman_z_score", "zmijewski_score"] },
    { id: "div", label: "Dywidendy", keys: ["dps", "div_yield_pct", "payout_pct", "payout_fcf_pct"] },
  ];

  const drawBody = () => {
    const grp = groups.find((g) => g.id === activeDossierTab) || groups[0];
    const itemsHtml = grp.keys.map((k) => {
      const lbl = COLUMN_META[k]?.[0] || k;
      const val = displayColumnValue(company, k);
      const cls = columnClass(k, company);
      return `<div class="dossier-kv"><span>${esc(lbl)}</span><strong class="${cls}">${val}</strong></div>`;
    }).join("");
    const note = grp.id === "market" && company.pre_market_price == null
      ? `<p class="dossier-note">GPW nie prowadzi amerykańskiej sesji pre-market ani post-market (obowiązuje TKO i dogrywka) — pola pre/post wyświetlają wartości wyłącznie dla rynków z aktywnym handlem pozasesyjnym.</p>`
      : "";
    const bodyEl = host.querySelector("[data-dossier-body]");
    if (bodyEl) bodyEl.innerHTML = `<div class="dossier-grid">${itemsHtml}</div>${note}`;
  };

  host.innerHTML = `
    <div class="pane-bar">
      <span class="pane-title">Pełny profil wskaźników spółki · ${esc(company.ticker)}</span>
      <div class="dossier-tabs" role="tablist">
        ${groups.map((g) => `<button type="button" class="${activeDossierTab === g.id ? "is-active" : ""}" data-dossier-tab="${g.id}">${esc(g.label)}</button>`).join("")}
      </div>
    </div>
    <div data-dossier-body></div>
  `;
  drawBody();
  host.querySelectorAll("[data-dossier-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeDossierTab = btn.dataset.dossierTab;
      host.querySelectorAll("[data-dossier-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
      drawBody();
    });
  });
}

function renderFootballPitch(company) {
  const labels = ["3Y Bear", "MoS low", "Cena", "FV Std 12M", "FV Pro 12M", "3Y Base", "3Y Weighted", "3Y Bull", "MoS high"];
  const values = [company.fv_3y_bear, company.mos_low, company.price, company.fv_std_12m, company.fv_pro_12m, company.fv_3y_base, company.fv_3y_weighted, company.fv_3y_bull, company.mos_high];
  const barColors = ["#f23645", "#089981", "#f8fafc", "#60a5fa", "#ff9800", "#38bdf8", "#38bdf8", "#34d399", "#089981"];
  setOptions("football-chart", {
    backgroundColor: "transparent", tooltip: { trigger: "axis", valueFormatter: PLN },
    grid: { left: 112, right: 70, top: 22, bottom: 30 },
    xAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value) } }, yAxis: { type: "category", data: labels, inverse: true, axisLabel: { color: "#a7a9b0", fontSize: 10 } },
    series: [{ type: "bar", data: values.map((value, index) => ({
      value: finite(value) ? Number(value) : null,
      itemStyle: { color: barColors[index] },
    })), barWidth: 12, label: { show: true, position: "right", color: "#d6d7dc", formatter: ({ value }) => finite(value) ? NUM(value) : "—" } }],
  });
}

const STATEMENT_FIELDS = {
  income: [
    ["revenue", "Przychody"], ["ebit", "EBIT"], ["ebitda", "EBITDA"], ["net_income", "Zysk netto"],
    ["ebit_margin_pct", "Marża EBIT %"], ["net_margin_pct", "Marża netto %"],
  ],
  balance: [["equity", "Kapitał własny"], ["total_debt", "Dług"], ["cash", "Gotówka"], ["net_debt", "Dług netto"]],
  cashflow: [["cfo", "Przepływy operacyjne"], ["capex", "CAPEX"], ["fcf", "Wolne przepływy pieniężne"]],
  ratios: [["eps", "EPS"], ["bvps", "BVPS"], ["dps", "DPS"], ["roe_pct", "ROE %"], ["nim_pct", "NIM %"], ["cor_pct", "CoR %"], ["npl_pct", "NPL %"]],
};

const STATEMENT_LABELS = { income: "Rachunek zysków i strat", balance: "Bilans", cashflow: "Przepływy pieniężne", ratios: "Wskaźniki i bankowe" };

function emptyFinancialChart(id, message) {
  setOptions(id, {
    backgroundColor: "transparent",
    title: { text: message, left: "center", top: "middle", textStyle: { color: "#9cb0d1", fontSize: 12, fontWeight: "normal" } },
    xAxis: { show: false }, yAxis: { show: false }, series: [],
  });
}

function renderFinancialCharts(rows) {
  const labels = rows.map((row) => row.period_label || "—");
  const anyResults = rows.some((row) => finite(row.revenue) || finite(row.net_income));
  if (!anyResults) emptyFinancialChart("fundamentals-chart", "Brak raportowanych przychodów i zysku netto");
  else {
    setOptions("fundamentals-chart", {
      backgroundColor: "transparent",
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { textStyle: { color: "#c5c9d1" } },
      grid: { left: 64, right: 56, top: 38, bottom: 36 },
      xAxis: { type: "category", data: labels, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, hideOverlap: true } },
      yAxis: [
        { type: "value", name: "mln PLN", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value, 0) } },
        { type: "value", name: "Marża netto %", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => PCT(value) }, splitLine: { show: false } },
      ],
      series: [
        { name: "Przychody · mln", type: "bar", data: rows.map((row) => row.revenue), itemStyle: { color: "#2962ff" } },
        { name: "Zysk netto · mln", type: "bar", data: rows.map((row) => row.net_income), itemStyle: { color: "#00c087" } },
        {
          name: "Marża netto %", type: "line", yAxisIndex: 1, data: rows.map((row) =>
            finite(row.net_income) && finite(row.revenue) && Number(row.revenue) !== 0
              ? Number(row.net_income) / Number(row.revenue) * 100 : null),
          showSymbol: false, lineStyle: { color: "#ff9800", width: 2 },
        },
      ],
    });
  }

  const fullRow = [...rows].reverse().find((r) => finite(r.revenue) && finite(r.ebit) && finite(r.net_income));
  const simpleRow = !fullRow ? [...rows].reverse().find((r) => finite(r.revenue) && finite(r.net_income)) : null;
  const last = fullRow || simpleRow || rows.at(-1);
  document.getElementById("financial-waterfall-title").textContent = last?.period_label
    ? `Konwersja przychodów · ${last.period_label}${simpleRow ? " (bez EBIT kw.)" : ""} · waterfall`
    : "Konwersja przychodów · waterfall";
  if (!last || !finite(last.revenue) || !finite(last.net_income)) {
    emptyFinancialChart("financial-waterfall-chart", "Brak raportowanych danych przychodu i zysku netto");
  } else {
    const revenue = Number(last.revenue), netIncome = Number(last.net_income);
    const steps = finite(last.ebit)
      ? (() => {
        const ebit = Number(last.ebit);
        return [
          { label: "Przychody", from: 0, to: revenue, total: true, color: revenue >= 0 ? "#c9a86a" : "#f23645" },
          { label: "Koszty operacyjne¹", from: revenue, to: ebit, color: ebit >= revenue ? "#089981" : "#f23645" },
          { label: "EBIT", from: 0, to: ebit, total: true, color: ebit >= 0 ? "#38bdf8" : "#f23645" },
          { label: "Podatki i fin.²", from: ebit, to: netIncome, color: netIncome >= ebit ? "#089981" : "#f23645" },
          { label: "Zysk netto", from: 0, to: netIncome, total: true, color: netIncome >= 0 ? "#089981" : "#f23645" },
        ];
      })()
      : [
        { label: "Przychody", from: 0, to: revenue, total: true, color: revenue >= 0 ? "#c9a86a" : "#f23645" },
        { label: "Koszty, fin. i podatki", from: revenue, to: netIncome, color: netIncome >= revenue ? "#089981" : "#f23645" },
        { label: "Zysk netto", from: 0, to: netIncome, total: true, color: netIncome >= 0 ? "#089981" : "#f23645" },
      ];
    setOptions("financial-waterfall-chart", {
      backgroundColor: "transparent",
      animation: false,
      tooltip: { trigger: "axis", valueFormatter: (value) => `${NUM(value, 0)} mln PLN` },
      grid: { left: 58, right: 18, top: 24, bottom: 52 },
      xAxis: { type: "category", data: steps.map((step) => step.label), ...axisStyle, axisLabel: { ...axisStyle.axisLabel, interval: 0, rotate: 18 } },
      yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value, 0) } },
      series: [
        { name: "Poziom początkowy", type: "bar", stack: "waterfall", data: steps.map((step) => step.total ? Math.min(0, step.to) : Math.min(step.from, step.to)), itemStyle: { color: "transparent", borderColor: "transparent" }, emphasis: { disabled: true } },
        { name: "Wartość · mln PLN", type: "bar", stack: "waterfall", data: steps.map((step) => ({ value: Math.abs(step.to - step.from), itemStyle: { color: step.color } })), label: { show: true, position: "top", color: "#f4f6f9", formatter: ({ value }) => NUM(value, 0) } },
      ],
    });
  }

  const balanceFields = [["total_debt", "Dług całkowity", "#f23645"], ["cash", "Gotówka i ekwiwalenty", "#089981"], ["equity", "Kapitał własny", "#c9a86a"]];
  const bRows = rows.filter((row) => balanceFields.some(([key]) => finite(row[key])));
  if (!bRows.length) emptyFinancialChart("financial-debt-chart", "Brak raportowanych danych bilansu w wybranym układzie");
  else setOptions("financial-debt-chart", {
    backgroundColor: "transparent", tooltip: { trigger: "axis" }, legend: { textStyle: { color: "#c5c9d1" } },
    grid: { left: 62, right: 18, top: 36, bottom: 34 },
    xAxis: { type: "category", data: bRows.map((r) => r.period_label || "—"), ...axisStyle, axisLabel: { ...axisStyle.axisLabel, hideOverlap: true } },
    yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value, 0) } },
    series: balanceFields.map(([key, name, color]) => ({ name: `${name} · mln`, type: "bar", data: bRows.map((row) => row[key]), itemStyle: { color } })),
  });

  const epsFcf = rows.map((row) => ({
    eps: finite(row.eps) ? Number(row.eps) : null,
    fcfPerShare: finite(row.fcf) && finite(row.shares_mln) && Number(row.shares_mln) > 0 ? Number(row.fcf) / Number(row.shares_mln) : null,
  }));
  if (!epsFcf.some((row) => row.eps != null || row.fcfPerShare != null)) emptyFinancialChart("financial-eps-fcf-chart", "Brak EPS lub FCF/akcję w danych");
  else setOptions("financial-eps-fcf-chart", {
    backgroundColor: "transparent", tooltip: { trigger: "axis", valueFormatter: (value) => PLN(value) }, legend: { textStyle: { color: "#c5c9d1" } },
    grid: { left: 58, right: 18, top: 36, bottom: 34 },
    xAxis: { type: "category", data: labels, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, hideOverlap: true } },
    yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value) } },
    series: [
      { name: "EPS · PLN/akcję", type: "bar", data: epsFcf.map((row) => row.eps), itemStyle: { color: "#2962ff" } },
      { name: "FCF · PLN/akcję", type: "bar", data: epsFcf.map((row) => row.fcfPerShare), itemStyle: { color: "#00c087" } },
    ],
  });
  document.getElementById("financial-waterfall-chart").dataset.period = last?.period_label || "";
}

function renderFundamentals(company, detail) {
  const pit = detail.fundamentals_pit || { fy: [], quarters: [] };
  const periods = (pit[fundamentalsPeriod] || []).slice();
  const financialRows = periods.slice(-8);
  document.getElementById("fundamentals-chart-title").textContent = `Wyniki · ${fundamentalsPeriod === "fy" ? "roczne" : "kwartalne"}`;
  renderFinancialCharts(financialRows);
  const fields = STATEMENT_FIELDS[financialStatement];
  const rows = fields.map(([field, label]) => {
    if (field === "ebit_margin_pct" || field === "net_margin_pct") {
      const numerator = field === "ebit_margin_pct" ? "ebit" : "net_income";
      return { label, values: financialRows.map((row) => finite(row[numerator]) && finite(row.revenue) && row.revenue !== 0 ? Number(row[numerator]) / Number(row.revenue) * 100 : null), type: "percent" };
    }
    if (field === "net_debt") {
      return { label, values: financialRows.map((row) => finite(row.total_debt) && finite(row.cash) ? Number(row.total_debt) - Number(row.cash) : null) };
    }
    return { label, values: financialRows.map((row) => row[field]), type: field.endsWith("_pct") ? "percent" : "number" };
  });
  const changeRows = financialRows.map((row, index) => {
    const previous = fundamentalsPeriod === "quarters" ? financialRows[index - 4] : financialRows[index - 1];
    if (!previous || !finite(row.revenue) || !finite(previous.revenue) || previous.revenue === 0) return null;
    return ((Number(row.revenue) / Number(previous.revenue)) - 1) * 100;
  });
  rows.push({ label: fundamentalsPeriod === "quarters" ? "Przychody · zmiana r/r %" : "Przychody · zmiana r/r %", values: changeRows, type: "percent" });
  document.getElementById("fundamentals-table").innerHTML = `
    <table class="term-table financial-statement-table"><thead><tr><th>${esc(STATEMENT_LABELS[financialStatement])}</th>${financialRows.map((row) => `<th class="num">${valueOrDash(row.period_label)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr><td>${esc(row.label)}</td>${row.values.map((value) => `<td class="num ${row.type === "percent" && finite(value) ? Number(value) >= 0 ? "stocks-positive" : "stocks-negative" : ""}">${value == null ? "—" : row.type === "percent" ? PCT(value) : NUM(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    ${financialRows.length ? "" : '<div class="stocks-empty">Brak historii fundamentals PIT dla tego zakresu.</div>'}`;
}

const MODEL_FIELD_LABELS = {
  base: "Scenariusz bazowy", bear: "Scenariusz pesymistyczny", bull: "Scenariusz optymistyczny",
  base_tr_3y_pct: "Zwrot bazowy 3Y %", bear_tr_3y_pct: "Zwrot pesymistyczny 3Y %",
  bull_tr_3y_pct: "Zwrot optymistyczny 3Y %", weighted_tr_3y_pct: "Zwrot ważony 3Y %",
  beta_blume: "Beta Blume", bv_growth_req_pct: "Wymagany wzrost wartości księgowej %",
  bvps_estimated: "Szacowana wartość księgowa na akcję", cagr_3y_pct: "CAGR 3Y %",
  comp_score: "Wynik porównawczy", convergence_path: "Ścieżka konwergencji",
  cycle_phase: "Faza cyklu", cycle_score: "Wynik cyklu",
  dcf_fcff_12m: "DCF FCFF (12M)", ddm_2stage_12m: "Dwustopniowy DDM (12M)",
  delta_g: "Zmiana wzrostu", delta_g_pp: "Zmiana wzrostu p.p.",
  delta_ke: "Zmiana kosztu kapitału własnego", delta_ke_pp: "Zmiana kosztu kapitału własnego p.p.",
  delta_roe_bank: "Zmiana ROE banku", delta_roe_pp: "Zmiana ROE p.p.",
  dependence_note: "Uwagi o zależnościach", dispersion_pct: "Rozproszenie %",
  div_12m_est: "Szacowana dywidenda 12M", div_3y_cum: "Skumulowana dywidenda 3Y",
  e_gaps_pro: "Luki E · Pro", e_gaps_std: "Luki E · standard",
  ebit_norm_mln: "Znormalizowany EBIT · mln zł", ev_mln: "Wartość przedsiębiorstwa · mln zł",
  exclusions: "Wyłączenia", exit_ev_ebit: "Końcowy mnożnik EV/EBIT",
  forward_pe_12m: "Forward P/E (12M)", fv_12m_ex_div: "FV 12M bez dywidendy",
  fv_12m_tr: "FV 12M z dywidendą", fv_3y_base: "FV 3Y · bazowa",
  fv_3y_bear: "FV 3Y · pesymistyczna", fv_3y_bull: "FV 3Y · optymistyczna",
  fv_3y_weighted: "FV 3Y · ważona", fv_ev_today: "Bieżąca FV · EV",
  fv_pe_today: "Bieżąca FV · P/E", fv_pro_12m_ex_div: "FV Pro 12M bez dywidendy",
  fv_pro_12m_tr: "FV Pro 12M z dywidendą", fv_today: "Bieżąca FV",
  fv_today_pro: "Bieżąca FV Pro", g_impl_pctile: "Percentyl wzrostu implikowanego",
  g_pro_pctile: "Percentyl wzrostu Pro", g_term_pct: "Wzrost rezydualny %",
  gap_y1_pp: "Luka w pierwszym roku p.p.", gdp_yoy: "PKB r/r",
  hamilton_mom3m: "Hamilton · zmiana 3M", hamilton_z: "Hamilton · wynik Z",
  impairment_bypass: "Pominięcie odpisu", implied_margin_pct: "Implikowana marża %",
  implied_roic_pct: "Implikowany ROIC %", is_low_margin_model: "Model niskiej marży",
  is_stable_leader: "Stabilny lider", justified_pbv_12m: "Uzasadnione P/BV (12M)",
  ke_pct: "Koszt kapitału własnego %", ke_pro_pct: "Koszt kapitału własnego Pro %",
  macro_adjustments: "Korekty makro", margin_cv: "Zmienność marży",
  margin_norm_pct: "Znormalizowana marża %", margin_start_pct: "Marża początkowa %",
  mcap_mln: "Kapitalizacja · mln zł", mcap_ref_mln: "Kapitalizacja referencyjna · mln zł",
  mcap_ref_src: "Źródło kapitalizacji referencyjnej", method_family: "Rodzina modelu",
  mi_eff_share_pct: "Efektywny udział mniejszości %", minority_interest_mln: "Udziały mniejszości · mln zł",
  model: "Model", mos_entry_high: "Górna granica MoS", mos_entry_low: "Dolna granica MoS",
  nbp_rate: "Stopa NBP", net_debt_mln: "Dług netto · mln zł", ohlson_omega: "Omega Ohlsona",
  omega: "Omega", omega_label: "Oznaczenie omega", payout_cap_used_pct: "Zastosowany limit wypłaty %",
  pbv_cur: "Bieżące P/BV", pe_fy1: "P/E · pierwszy rok", pe_fy2: "P/E · drugi rok",
  pe_ltm: "P/E LTM", phase: "Faza", phi_eff: "Efektywne phi",
  pi_0: "Prawdopodobieństwo początkowe", pi_stationary: "Prawdopodobieństwo stacjonarne",
  pillar_1_label: "Filar 1 · nazwa", pillar_1_val: "Filar 1 · wartość",
  pillar_2_label: "Filar 2 · nazwa", pillar_2_val: "Filar 2 · wartość",
  pillar_3_label: "Filar 3 · nazwa", pillar_3_val: "Filar 3 · wartość",
  regime: "Reżim", rev_mln: "Przychody · mln zł",
  reverse_dcf_implied_g_pct: "Implikowany wzrost Reverse DCF %",
  reverse_dcf_pro_g_pct: "Wzrost Pro w Reverse DCF %",
  reverse_dcf_spread_pp: "Różnica wzrostu Reverse DCF p.p.",
  roe_pro_pct: "ROE Pro %", roic_own_pct: "ROIC spółki %",
  roic_spread_pp: "Różnica ROIC p.p.", roic_term_pct: "Docelowy ROIC %",
  rr_3y: "Relacja zysku do ryzyka 3Y", rr_scenario: "Relacja zysku do ryzyka · scenariusz",
  shares_mln: "Liczba akcji · mln", sp_pct: "Premia za wielkość %",
  spread_metric_label: "Nazwa miary różnicy", tv_ev_pct: "Wartość rezydualna / EV %",
  unemp_rate: "Stopa bezrobocia", upside_ex_div_pct: "Potencjał bez dywidendy %",
  upside_pro_ex_div_pct: "Potencjał Pro bez dywidendy %", upside_pro_tr_pct: "Potencjał Pro z dywidendą %",
  upside_today_pct: "Bieżący potencjał %", upside_tr_pct: "Potencjał z dywidendą %",
  w_dcf: "Waga DCF", w_dcf_frozen: "Zamrożona waga DCF",
  wacc_pct: "WACC %", wacc_pro_pct: "WACC Pro %", weights_label: "Opis wag", year: "Rok",
};

function flattenedMetricRows(value, prefix = "", depth = 0) {
  if (value == null || depth > 2) return [];
  if (Array.isArray(value)) {
    return value.slice(0, 12).flatMap((item, index) => flattenedMetricRows(item, `${prefix} ${index + 1}`, depth + 1));
  }
  if (typeof value !== "object") return [{ label: prefix, value }];
  return Object.entries(value).flatMap(([key, item]) => {
    const label = `${prefix ? `${prefix} · ` : ""}${MODEL_FIELD_LABELS[key] || key.replaceAll("_", " ")}`;
    return item != null && typeof item === "object"
      ? flattenedMetricRows(item, label, depth + 1)
      : [{ label, value: item }];
  }).slice(0, 32);
}

function renderPayload(company, detail) {
  const payload = detail.payload || {};
  const modelBreakdown = document.getElementById("model-breakdown");
  const previousChart = CHARTS.get("company-monte-carlo-chart");
  if (previousChart) {
    previousChart.dispose();
    CHARTS.delete("company-monte-carlo-chart");
  }
  if (!Object.keys(payload).length) {
    modelBreakdown.innerHTML = '<div class="stocks-empty">Brak zapisanej wyceny modelowej dla tej spółki.</div>';
    return;
  }
  const sections = [
    ["Wycena standardowa", payload.fv_standard],
    ["Wycena FV Pro", payload.fv_pro],
    ["Scenariusze 3Y", payload.horizon_3y],
    ["Dodatkowe rozbicie modelu", payload.breakdown],
  ];
  const html = sections.filter(([, value]) => value != null).map(([label, value]) => {
    const rows = flattenedMetricRows(value);
    return rows.length
      ? `<section class="model-section"><h3>${esc(label)}</h3><div class="model-metric-grid">${rows.map((row) => `<div class="model-metric"><span>${esc(row.label)}</span><strong>${valueOrDash(row.value)}</strong></div>`).join("")}</div></section>`
      : "";
  }).join("");
  const monteCarlo = payload.monte_carlo;
  let monteCarloOption = null;
  let monteCarloHtml = '<section class="model-section"><h3>Monte Carlo</h3><p class="text-muted">Brak wyników Monte Carlo w źródłowym payloadzie wyceny.</p></section>';
  if (monteCarlo && typeof monteCarlo === "object") {
    const suffix = ["p10_today", "p50_today", "p90_today"].some((key) => finite(monteCarlo[key])) ? "today" : "tr";
    const percentileValues = [
      ["P10", monteCarlo[`p10_${suffix}`], "#f23645"],
      ["P50 (mediana)", monteCarlo[`p50_${suffix}`], "#2962ff"],
      ["P90", monteCarlo[`p90_${suffix}`], "#089981"],
    ].filter(([, value]) => finite(value));
    const mcMetrics = [
      ["Scenariusze powyżej obecnej ceny", finite(monteCarlo.prob_above_pct) ? PCT(monteCarlo.prob_above_pct) : "—"],
      ["Główny czynnik wariancji", valueOrDash(monteCarlo.top_variance_driver)],
      ["Podstawa rozkładu", valueOrDash(monteCarlo.basis)],
    ];
    monteCarloHtml = `<section class="model-section"><h3>Monte Carlo${monteCarlo.basis ? ` · ${esc(monteCarlo.basis)}` : ""}</h3>
      ${percentileValues.length ? `<div id="company-monte-carlo-chart" class="monte-carlo-chart" aria-label="Percentyle wyceny Monte Carlo"></div>${percentileValues.length < 3 ? '<p class="text-muted">Część percentyli nie jest dostępna w źródle.</p>' : ""}` : '<p class="text-muted">Brak percentyli w źródłowym rozkładzie.</p>'}
      <div class="model-metric-grid">${mcMetrics.map(([label, value]) => `<div class="model-metric"><span>${esc(label)}</span><strong>${value}</strong></div>`).join("")}</div></section>`;
    if (percentileValues.length) {
      monteCarloOption = {
        backgroundColor: "transparent",
        tooltip: { trigger: "axis", valueFormatter: PLN },
        grid: { left: 105, right: 90, top: 20, bottom: 30 },
        xAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value) } },
        yAxis: { type: "category", data: percentileValues.map(([label]) => label), inverse: true, ...axisStyle },
        series: [{
          type: "bar",
          data: percentileValues.map(([, value, color]) => ({
            value: Number(value),
            itemStyle: { color },
          })),
          label: { show: true, position: "right", color: "#f0f3fa", formatter: ({ value }) => PLN(value) },
          ...(finite(company.price) ? { markLine: { symbol: "none", lineStyle: { color: "#f4f6f9" }, label: { formatter: "Cena", color: "#f0f3fa" }, data: [{ xAxis: Number(company.price) }] } } : {}),
        }],
      };
    }
  }
  const sensitivity = payload.sensitivity_grid;
  let sensitivityHtml = '<section class="model-section"><h3>Macierz wrażliwości</h3><p class="text-muted">Brak macierzy w źródłowym payloadzie wyceny.</p></section>';
  if (sensitivity && Array.isArray(sensitivity.rows) && Array.isArray(sensitivity.cols)) {
    const rows = sensitivity.rows;
    const cols = sensitivity.cols;
    const matrixValues = rows.flatMap((row) => Array.isArray(row) ? row : row.values || []).map(Number).filter(Number.isFinite);
    const minValue = Math.min(...matrixValues);
    const maxValue = Math.max(...matrixValues);
    sensitivityHtml = `<section class="model-section"><h3>Macierz wrażliwości</h3><div class="stocks-scroll"><table class="term-table"><thead><tr><th>${esc(sensitivity.row_label || "Parametr")} \\ ${esc(sensitivity.col_label || "Scenariusz")}</th>${cols.map((col) => `<th class="num">${esc(col)}</th>`).join("")}</tr></thead><tbody>${rows.map((row, index) => {
      const cells = Array.isArray(row) ? row : row.values || [];
      const label = Array.isArray(row) ? sensitivity.row_labels?.[index] ?? index : row.label ?? row.row_label ?? index;
      return `<tr><td>${esc(label)}</td>${cells.map((cell) => {
        const numeric = Number(cell);
        const position = maxValue === minValue ? 0.5 : (numeric - minValue) / (maxValue - minValue);
        const comparedToPrice = finite(company.price) && Number.isFinite(numeric) ? numeric - company.price : 0;
        const background = Number.isFinite(numeric) ? comparedToPrice >= 0 ? `rgba(34,197,94,${0.08 + position * 0.2})` : `rgba(239,68,68,${0.08 + (1 - position) * 0.2})` : "transparent";
        return `<td class="num heat-cell" style="background:${background}">${valueOrDash(cell)}</td>`;
      }).join("")}</tr>`;
    }).join("")}</tbody></table></div></section>`;
  }
  const flags = payload.audit_flags;
  const flagList = Array.isArray(flags) ? flags : flags && typeof flags === "object" ? Object.entries(flags).filter(([, value]) => Boolean(value)).map(([key]) => key) : [];
  const flagHtml = flagList.length
    ? `<section class="model-section"><h3>FLAGI AUDYTOWE</h3><div class="audit-tags">${flagList.map((flag) => `<span class="audit-tag">${esc(flag)}</span>`).join("")}</div></section>`
    : '<section class="model-section"><h3>Flagi audytowe</h3><p class="text-muted">Brak flag w źródłowym payloadzie wyceny.</p></section>';
  modelBreakdown.innerHTML = html + monteCarloHtml + sensitivityHtml + flagHtml
    || '<div class="stocks-empty">Brak szczegółów w źródłowym payloadzie wyceny.</div>';
  if (monteCarloOption) setOptions("company-monte-carlo-chart", monteCarloOption);
}

function renderCorrelations(detail) {
  const rows = detail.correlations || [];
  document.getElementById("company-correlations").innerHTML = rows.length ? `
    <div class="stocks-scroll"><table class="term-table"><thead><tr><th>SERIA MAKRO</th><th>METRYKA</th><th class="num">N</th><th class="num">PEARSON r</th><th class="num">SPEARMAN ρ</th><th>WIARYGODNOŚĆ</th></tr></thead>
    <tbody>${rows.map((row) => `<tr><td>${valueOrDash(row.macro_series_id)}</td><td>${valueOrDash(row.metric_name)}</td><td class="num">${valueOrDash(row.n_obs)}</td><td class="num">${NUM(row.pearson_r)}</td><td class="num">${NUM(row.spearman_rho)}</td><td>${valueOrDash(row.reliability)}</td></tr>`).join("")}</tbody></table></div>`
    : '<div class="stocks-empty">Brak zapisanych korelacji makro dla spółki.</div>';
}

function renderMarketComparisons(detail) {
  const peers = detail.peers || [];
  const peersElement = document.getElementById("company-peers");
  peersElement.innerHTML = peers.length ? `
    <div class="stocks-scroll"><table class="term-table"><thead><tr><th>SPÓŁKA</th><th class="num">KURS</th><th class="num">P/E</th><th class="num">ROE</th><th class="num">UPSIDE PRO</th><th class="num">KAPITALIZACJA MLN ZŁ</th></tr></thead>
    <tbody>${peers.map((peer) => `<tr><td><button class="stocks-action" data-peer="${esc(peer.ticker)}" type="button">${esc(peer.ticker)} · ${esc(peer.name || "")}</button></td><td class="num">${PLN(peer.price)}</td><td class="num">${NUM(peer.pe)}</td><td class="num">${PCT(peer.roe_pct)}</td><td class="num">${SIGNED_PCT(peer.upside_pro_pct)}</td><td class="num">${NUM(peer.mcap_mln)}</td></tr>`).join("")}</tbody></table></div>`
    : '<div class="stocks-empty">Brak porównywalnych spółek w pakiecie.</div>';
  peersElement.querySelectorAll("[data-peer]").forEach((button) => {
    button.addEventListener("click", () => openCompany(button.dataset.peer));
  });
  const data = detail.top_correlations || {};
  const rows = [...(data.positive || []).map((row) => ({...row, group: "Dodatnie"})),
    ...(data.negative || []).map((row) => ({...row, group: "Ujemne"}))];
  const index = data.wig20;
  document.getElementById("company-market-correlations").innerHTML = `
    <p class="stocks-inline-note">Pearson, dzienne stopy zwrotu z eod_prices, do 252 sesji; min. 30 wspólnych obserwacji.
      WIG20: ${index ? `${NUM(index.pearson_r, 3)} (N=${index.n_obs}, do ${esc(index.as_of_date)})` : "brak wystarczających danych indeksu"}.</p>
    ${rows.length ? `<div class="stocks-scroll"><table class="term-table"><thead><tr><th>GRUPA</th><th>SPÓŁKA</th><th class="num">PEARSON r</th><th class="num">N</th><th>DO DNIA</th></tr></thead>
    <tbody>${rows.map((row) => `<tr><td>${row.group}</td><td>${esc(row.ticker)} · ${esc(row.name || "")}</td><td class="num">${NUM(row.pearson_r, 3)}</td><td class="num">${row.n_obs}</td><td>${esc(row.as_of_date)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="stocks-empty">Brak wystarczającej wspólnej historii zwrotów.</div>'}`;
}

function renderCompany(company, detail) {
  queueMicrotask(() => window.dispatchEvent(new CustomEvent("hetman:company-rendered", { detail: { company, detail } })));

  companySummary(company);
  renderProfile(company, detail.company_profile || {});
  renderCompanyOverviewChart(company, detail.history || []);
  renderFairValueSummary(company);
  renderCompanyTechnicalGauge(company, detail);
  renderCompanyNews(company);
  renderPriceChart(company, detail.history || [], detail.technical || {});
  renderCompanyTechnicalPatterns(detail.history || []);
  renderFootballPitch(company);
  renderFundamentals(company, detail);
  renderPayload(company, detail);
  renderMarketComparisons(detail);
  renderCorrelations(detail);
  calculateDcf();
  window.requestAnimationFrame(() => CHARTS.forEach((chart) => chart.resize()));
}

function populateCompanySelect() {
  const select = document.getElementById("company-select");
  select.innerHTML = bundle.companies.map((company) =>
    `<option value="${esc(company.ticker)}">${esc(company.current_ticker || company.ticker)} · ${esc(company.current_name || company.name || "")}</option>`
  ).join("");
  select.addEventListener("change", () => loadCompany(select.value));
}

function dcfEnterpriseValue(revenue, growth, margin, wacc, terminalGrowth) {
  const components = dcfValueComponents(revenue, growth, margin, wacc, terminalGrowth);
  return components?.enterpriseValue ?? null;
}

function dcfValueComponents(revenue, growth, margin, wacc, terminalGrowth) {
  if (!(wacc > terminalGrowth) || !(wacc > -1) || growth <= -1) return null;
  let forecastPresentValue = 0;
  let projectedRevenue = revenue;
  for (let year = 1; year <= 5; year += 1) {
    projectedRevenue *= 1 + growth;
    forecastPresentValue += projectedRevenue * margin * (1 - 0.19) / ((1 + wacc) ** year);
  }
  const terminalCashFlow = projectedRevenue * (1 + terminalGrowth) * margin * (1 - 0.19);
  const terminalPresentValue = terminalCashFlow / (wacc - terminalGrowth) / ((1 + wacc) ** 5);
  return {
    forecastPresentValue,
    terminalPresentValue,
    enterpriseValue: forecastPresentValue + terminalPresentValue,
  };
}

function calculatorInputs() {
  const read = (id) => Number(document.getElementById(id).value);
  return {
    revenue: read("dcf-revenue"),
    growth: read("dcf-growth") / 100,
    margin: read("dcf-margin") / 100,
    wacc: read("dcf-wacc") / 100,
    terminal: read("dcf-terminal") / 100,
    netDebt: read("dcf-net-debt"),
    shares: read("dcf-shares"),
  };
}

function calculateDcf() {
  const input = calculatorInputs();
  const valid = Object.values(input).every(Number.isFinite) && input.revenue > 0 && input.shares > 0
    && input.wacc > input.terminal && input.wacc > -1 && input.growth > -1;
  const result = document.getElementById("dcf-result");
  const sensitivity = document.getElementById("dcf-sensitivity");
  const reverse = document.getElementById("reverse-dcf-result");
  if (!valid) {
    result.innerHTML = '<span class="text-neg">Sprawdź dane wejściowe: WACC musi być większy od g terminalnego.</span>';
    sensitivity.innerHTML = "";
    reverse.innerHTML = '<span class="text-muted">Wprowadź poprawne dane modelu.</span>';
    document.getElementById("reverse-dcf-interpretation").textContent = "";
    return;
  }
  const components = dcfValueComponents(input.revenue, input.growth, input.margin, input.wacc, input.terminal);
  const ev = components.enterpriseValue;
  const fairValue = (ev - input.netDebt) / input.shares;
  const company = activeTicker ? findCompany(activeTicker) : null;
  const marketPrice = company?.price;
  const upside = finite(marketPrice) && marketPrice !== 0 ? (fairValue / marketPrice - 1) * 100 : null;
  result.innerHTML = `<div class="res-row"><span>Fair value / akcję</span><strong class="mono">${PLN(fairValue)}</strong></div>
    <div class="res-row"><span>Upside względem kursu</span><strong class="mono">${PCT(upside)}</strong></div>
    <div class="res-row"><span>Wartość kapitału</span><strong class="mono">${NUM(ev - input.netDebt)} mln</strong></div>`;
  setOptions("dcf-compare-chart", {
    backgroundColor: "transparent", title: { text: "Kurs rynkowy vs fair value", textStyle: { color: "#b8bec9", fontSize: 12, fontFamily: "Inter" } },
    grid: { left: 112, right: 24, top: 38, bottom: 20 },
    xAxis: { type: "value", ...axisStyle },
    yAxis: { type: "category", data: ["Fair value", "Kurs rynkowy"], axisLabel: { color: "#b8bec9" } },
    series: [{ type: "bar", data: [
      { value: fairValue, itemStyle: { color: finite(marketPrice) && fairValue >= marketPrice ? "#089981" : "#f23645" } },
      { value: finite(marketPrice) ? Number(marketPrice) : null, itemStyle: { color: "#d1d5db" } },
    ], label: { show: true, position: "right", color: "#f3f4f6", formatter: ({ value }) => PLN(value) } }],
  });
  setOptions("dcf-value-breakdown-chart", {
    backgroundColor: "transparent", title: { text: "Struktura wartości przedsiębiorstwa", textStyle: { color: "#b8bec9", fontSize: 12, fontFamily: "Inter" } },
    tooltip: { trigger: "item", valueFormatter: (value) => `${NUM(value)} mln` },
    legend: { bottom: 0, textStyle: { color: "#a7a9b0", fontSize: 10 } },
    series: [{ type: "pie", radius: ["42%", "68%"], center: ["50%", "48%"], data: [
      { name: `PV przepływów · ${PCT(components.forecastPresentValue / ev * 100)}`, value: Math.max(0, components.forecastPresentValue), itemStyle: { color: "#2962ff" } },
      { name: `Terminal Value · ${PCT(components.terminalPresentValue / ev * 100)}`, value: Math.max(0, components.terminalPresentValue), itemStyle: { color: "#ff9800" } },
    ], label: { show: false } }],
  });

  const growths = [-0.1, -0.05, 0, 0.05, 0.1].map((offset) => input.growth + offset);
  const waccs = [-0.02, -0.01, 0, 0.01, 0.02].map((offset) => input.wacc + offset);
  sensitivity.innerHTML = `<table class="term-table"><thead><tr><th>WACC \\ g1</th>${growths.map((growth) => `<th class="num">${PCT(growth * 100)}</th>`).join("")}</tr></thead>
    <tbody>${waccs.map((wacc) => `<tr><td>${PCT(wacc * 100)}</td>${growths.map((growth) => {
      const sensitivityValue = dcfEnterpriseValue(input.revenue, growth, input.margin, wacc, input.terminal);
      const perShare = sensitivityValue == null ? null : (sensitivityValue - input.netDebt) / input.shares;
      const relative = finite(perShare) && finite(marketPrice) ? perShare >= marketPrice : null;
      const background = relative == null ? "transparent" : relative ? "rgba(8,153,129,.16)" : "rgba(242,54,69,.15)";
      return `<td class="num sensitivity-cell ${wacc === input.wacc && growth === input.growth ? "is-base" : ""}" style="background:${background}">${perShare == null ? "—" : PLN(perShare)}</td>`;
    }).join("")}</tr>`).join("")}</tbody></table>`;

  if (!company || !finite(marketPrice)) {
    reverse.innerHTML = '<span class="text-muted">Wybierz spółkę z dostępnym kursem, aby rozwiązać Reverse DCF.</span>';
    setOptions("reverse-dcf-chart", { series: [] });
    document.getElementById("reverse-dcf-interpretation").textContent = "";
    return;
  }
  const targetValue = marketPrice * input.shares + input.netDebt;
  const f = (growth) => dcfEnterpriseValue(input.revenue, growth, input.margin, input.wacc, input.terminal) - targetValue;
  let low = -0.5;
  let high = 3;
  let fLow = f(low);
  let fHigh = f(high);
  if (!finite(fLow) || !finite(fHigh) || fLow * fHigh > 0) {
    reverse.innerHTML = '<span class="text-muted">Brak rozwiązania w zakresie wzrostu od −50% do 300% rocznie.</span>';
    setOptions("reverse-dcf-chart", { series: [] });
    document.getElementById("reverse-dcf-interpretation").textContent = "W przyjętym przedziale model nie znajduje stopy wzrostu zgodnej z bieżącą wyceną.";
    return;
  }
  for (let iteration = 0; iteration < 90; iteration += 1) {
    const middle = (low + high) / 2;
    if (f(low) * f(middle) <= 0) high = middle;
    else low = middle;
  }
  const impliedGrowth = (low + high) / 2;
  const expectedSpread = Number.isFinite(input.growth) ? (input.growth - impliedGrowth) * 100 : null;
  reverse.innerHTML = `<div class="res-row"><span>Wzrost implikowany przez rynek</span><strong class="mono">${PCT(impliedGrowth * 100)}</strong></div>
    <div class="res-row"><span>Twoje założenie g1</span><strong class="mono">${PCT(input.growth * 100)}</strong></div>
    <div class="res-row"><span>Różnica założeń − rynek</span><strong class="mono">${PCT(expectedSpread)}</strong></div>
    <div class="stocks-inline-note">Kapitalizacja przy kursie ${PLN(marketPrice)} i ${NUM(input.shares)} mln akcji; model oparty na FCFF EBIT po podatku.</div>`;
  setOptions("reverse-dcf-chart", {
    backgroundColor: "transparent", title: { text: "Założenia wzrostu przychodów", textStyle: { color: "#b8bec9", fontSize: 12, fontFamily: "Inter" } },
    grid: { left: 224, right: 32, top: 38, bottom: 24 },
    xAxis: { ...axisStyle, type: "value", axisLabel: { ...axisStyle.axisLabel, formatter: (value) => PCT(value) } },
    yAxis: { type: "category", data: ["Twoje założenie g1", "Wzrost implikowany przez rynek"], axisLabel: { color: "#b8bec9" } },
    series: [{ type: "bar", data: [
      { value: input.growth * 100, itemStyle: { color: "#3b82f6" } },
      { value: impliedGrowth * 100, itemStyle: { color: "#ff9800" } },
    ], label: { show: true, position: "right", color: "#fff", formatter: ({ value }) => PCT(value) } }],
  });
  const interpretation = impliedGrowth > input.growth
    ? "Rynek zakłada szybszy wzrost przychodów niż Twoje założenie — wycena wymaga bardziej optymistycznego scenariusza."
    : impliedGrowth < input.growth
      ? "Twoje założenie wzrostu jest wyższe od implikowanego przez kurs — rynek wycenia spółkę bardziej konserwatywnie."
      : "Twoje założenie wzrostu jest zbliżone do tempa implikowanego przez bieżący kurs.";
  document.getElementById("reverse-dcf-interpretation").textContent = interpretation;
}

function loadCalculatorFromCompany() {
  const company = activeTicker ? findCompany(activeTicker) : null;
  if (!company || !activeDetail) {
    status("Najpierw wybierz i załaduj kartę spółki.", true);
    return;
  }
  const pit = activeDetail.fundamentals_pit || {};
  const quarters = pit.quarters || [];
  const recent = quarters.slice(-4);
  const annualRevenue = recent.length === 4 && recent.every((row) => finite(row.revenue))
    ? recent.reduce((total, row) => total + Number(row.revenue), 0)
    : pit.fy?.at(-1)?.revenue;
  const annualEbit = recent.length === 4 && recent.every((row) => finite(row.ebit))
    ? recent.reduce((total, row) => total + Number(row.ebit), 0)
    : pit.fy?.at(-1)?.ebit;
  const latest = [...(pit.quarters || []), ...(pit.fy || [])].sort((a, b) => String(b.filing_date).localeCompare(String(a.filing_date)))[0] || {};
  const payload = activeDetail.payload || {};
  const breakdown = payload.breakdown || {};
  const netDebt = finite(breakdown.net_debt_mln) ? breakdown.net_debt_mln
    : finite(latest.total_debt) && finite(latest.cash) ? latest.total_debt - latest.cash : null;
  const shares = finite(breakdown.shares_mln) ? breakdown.shares_mln : latest.shares_mln;
  if (finite(annualRevenue)) document.getElementById("dcf-revenue").value = annualRevenue;
  if (finite(annualRevenue) && finite(annualEbit)) document.getElementById("dcf-margin").value = Number(annualEbit) / Number(annualRevenue) * 100;
  if (finite(netDebt)) document.getElementById("dcf-net-debt").value = netDebt;
  if (finite(shares)) document.getElementById("dcf-shares").value = shares;
  calculateDcf();
  status(`Kalkulator wczytał dostępne dane dla ${activeTicker}; brakujące założenia pozostały bez zmian.`);
}

function renderCycle() {
  if (!bundle) return;
  const cycle = bundle.macro_cycle || {};
  document.getElementById("cycle-phase").textContent = cycle.phase_label || cycle.phase || "BRAK DANYCH";
  document.getElementById("cycle-as-of").textContent = cycle.as_of_date ? `STAN NA ${cycle.as_of_date}` : "";
  const trail = (cycle.trail_24m || []).filter((point) => finite(point.level) && finite(point.momentum));
  const latest = trail.at(-1);
  const previous = trail.at(-2);
  const magnitude = Math.max(1, ...trail.flatMap((point) => [Math.abs(Number(point.level)), Math.abs(Number(point.momentum))])) * 1.15;
  const xMin = Math.min(-magnitude, ...trail.map((point) => Number(point.level) * 1.1));
  const xMax = Math.max(magnitude, ...trail.map((point) => Number(point.level) * 1.1));
  const yMin = Math.min(-magnitude, ...trail.map((point) => Number(point.momentum) * 1.1));
  const yMax = Math.max(magnitude, ...trail.map((point) => Number(point.momentum) * 1.1));
  const clockSeries = [
    {
      name: "Ścieżka cyklu",
      type: "line",
      data: trail.map((point) => [point.level, point.momentum]),
      showSymbol: false,
      lineStyle: { color: "#c5ceda", width: 2 },
      markArea: {
        silent: true,
        label: { show: false },
        data: [
          [{ xAxis: xMin, yAxis: 0, itemStyle: { color: "rgba(41,98,255,.10)" } }, { xAxis: 0, yAxis: yMax }],
          [{ xAxis: 0, yAxis: 0, itemStyle: { color: "rgba(8,153,129,.10)" } }, { xAxis: xMax, yAxis: yMax }],
          [{ xAxis: xMin, yAxis: yMin, itemStyle: { color: "rgba(242,54,69,.09)" } }, { xAxis: 0, yAxis: 0 }],
          [{ xAxis: 0, yAxis: yMin, itemStyle: { color: "rgba(215,166,75,.09)" } }, { xAxis: xMax, yAxis: 0 }],
        ],
      },
      markLine: {
        silent: true, symbol: "none", lineStyle: { color: "rgba(240,243,250,.6)", width: 1.2 },
        label: { show: false },
        data: [[{ coord: [0, yMin] }, { coord: [0, yMax] }], [{ coord: [xMin, 0] }, { coord: [xMax, 0] }]],
      },
    },
    {
      name: "Odczyty miesięczne",
      type: "scatter",
      data: trail.map((point, index) => ({
        value: [point.level, point.momentum],
        date: point.date,
        phase: point.phase,
        isLatest: index === trail.length - 1,
        itemStyle: { color: index === trail.length - 1 ? "#ffffff" : "#8993a4" },
      })),
      symbolSize: (value, params) => params.data.isLatest ? 13 : 5,
      ...(latest ? {
        markPoint: {
          symbol: "circle",
          symbolSize: 17,
          data: [{ coord: [latest.level, latest.momentum], date: latest.date, phase: latest.phase || cycle.phase_label || cycle.phase }],
          itemStyle: { color: "#ffffff", borderColor: "#2962ff", borderWidth: 3 },
          label: {
            show: true,
            position: "right",
            color: "#ffffff",
            fontSize: 10,
            formatter: `${latest.date || ""} · ${latest.phase || cycle.phase_label || cycle.phase || ""}`,
          },
        },
      } : {}),
    },
  ];
  if (latest && previous) {
    clockSeries.push({
      name: "Kierunek",
      type: "line",
      data: [[previous.level, previous.momentum], [latest.level, latest.momentum]],
      showSymbol: true,
      symbol: ["none", "arrow"],
      symbolSize: 12,
      lineStyle: { color: "#ffffff", width: 2.5 },
      silent: true,
      z: 5,
    });
  }
  setOptions("cycle-clock-chart", {
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "item", formatter: ({ data }) => {
      const coordinates = data?.value || data;
      return `${esc(data?.date || "")}<br/>Poziom: ${NUM(coordinates?.[0])}<br/>Momentum: ${NUM(coordinates?.[1])}<br/>${esc(data?.phase || "")}`;
    } },
    grid: { left: 70, right: 48, top: 44, bottom: 56 },
    graphic: [
      { type: "text", left: "9%", top: "5%", style: { text: "I. Ożywienie", fill: "#91b8ff", font: "600 12px Inter" } },
      { type: "text", right: "8%", top: "5%", style: { text: "II. Ekspansja", fill: "#73d1c3", font: "600 12px Inter" } },
      { type: "text", right: "8%", bottom: "8%", style: { text: "III. Spowolnienie", fill: "#e5bd72", font: "600 12px Inter" } },
      { type: "text", left: "9%", bottom: "8%", style: { text: "IV. Recesja", fill: "#f28a92", font: "600 12px Inter" } },
    ],
    xAxis: { type: "value", min: xMin, max: xMax, name: "Poziom · Z-score", nameLocation: "middle", nameGap: 32, ...axisStyle },
    yAxis: { type: "value", min: yMin, max: yMax, name: "Momentum 3M", nameLocation: "middle", nameGap: 48, ...axisStyle },
    series: clockSeries,
  });
  document.getElementById("cycle-date-markers").innerHTML = trail
    .map((point, index) => ({ point, index }))
    .filter(({ index }) => index % 3 === 0 || index === trail.length - 1)
    .map(({ point }) => `<span class="cycle-date-marker" title="${esc(point.phase || "")}">${esc(String(point.date || "").slice(0, 7))}</span>`)
    .join("");
  setOptions("cycle-chart", {
    backgroundColor: "transparent", tooltip: { trigger: "axis", valueFormatter: (value) => NUM(value) }, legend: { textStyle: { color: "#a7a9b0" } },
    grid: { left: 55, right: 20, top: 38, bottom: 44 },
    xAxis: { type: "category", data: trail.map((point) => point.date), ...axisStyle },
    yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => NUM(value) } },
    series: [
      { name: "Poziom", type: "line", data: trail.map((point) => point.level), showSymbol: false, lineStyle: { color: "#ffffff" } },
      { name: "Momentum", type: "line", data: trail.map((point) => point.momentum), showSymbol: false, lineStyle: { color: "#888b95", type: "dashed" } },
    ],
  });
  const list = (value) => Array.isArray(value) ? value.join(", ") : value || "Brak danych";
  const ctx = cycle.macro_context || {};
  document.getElementById("cycle-sectors").innerHTML = `
    <div class="res-row"><span>Faza cyklu (GUS DBW)</span><strong>${valueOrDash(cycle.phase_description || cycle.phase_label || cycle.phase)}</strong></div>
    <div class="res-row"><span>Sektory preferowane</span><strong>${esc(list(cycle.favorable_sectors))}</strong></div>
    ${cycle.neutral_sectors ? `<div class="res-row"><span>Sektory neutralne</span><strong>${esc(list(cycle.neutral_sectors))}</strong></div>` : ""}
    <div class="res-row"><span>Sektory niepreferowane</span><strong>${esc(list(cycle.unfavorable_sectors))}</strong></div>
    <div class="res-row"><span>Reżim alokacyjny GPW</span><strong>${valueOrDash(cycle.sector_alignment)}</strong></div>
    <div class="res-row"><span>Kontekst makro PL</span><strong>CPI GUS: ${finite(ctx.cpi_yoy_pct) ? `${NUM(ctx.cpi_yoy_pct)}%` : "—"} · Stopa NBP: ${finite(ctx.nbp_rate_pct) ? `${NUM(ctx.nbp_rate_pct)}%` : "—"} · Realna stopa: ${finite(ctx.real_policy_rate_pct) ? `${Number(ctx.real_policy_rate_pct) > 0 ? "+" : ""}${NUM(ctx.real_policy_rate_pct)} p.p.` : "—"}${finite(ctx.real_wage_yoy_pct) ? ` · Płace realne r/r: ${Number(ctx.real_wage_yoy_pct) > 0 ? "+" : ""}${NUM(ctx.real_wage_yoy_pct)}%` : ""}</strong></div>`;

  const components = Array.isArray(cycle.components) ? cycle.components : [];
  const indicatorCards = components.length
    ? components.map((comp) => {
        const valTxt = finite(comp.value) ? `${NUM(comp.value)}${comp.unit === "%" ? "%" : ` ${comp.unit || ""}`}` : "Brak danych";
        const zTxt = finite(comp.z_score) ? `${Number(comp.z_score) >= 0 ? "+" : ""}${NUM(comp.z_score)}σ` : "—";
        const zCls = !finite(comp.z_score) ? "" : Number(comp.z_score) >= 0.15 ? "stocks-positive" : Number(comp.z_score) <= -0.15 ? "stocks-negative" : "";
        const d3 = finite(comp.delta_3m) ? `${Number(comp.delta_3m) > 0 ? "+" : ""}${NUM(comp.delta_3m)} ${comp.unit === "%" ? "p.p." : "pkt"} (3M)` : "brak delty 3M";
        return `<article class="cycle-explanation-card">
          <h3>${esc(comp.label)} <span class="text-muted">(${comp.weight_pct}%)</span></h3>
          <strong>${valTxt} <small class="${zCls}" style="font-size:12px;font-weight:500;">(${zTxt})</small></strong>
          <p>${esc(comp.obs_month || "—")} · ${d3} · mediana: ${NUM(comp.median_hist)}${comp.unit === "%" ? "%" : ""}</p>
        </article>`;
      }).join("")
    : "";

  const level = cycle.cycle_level_z;
  const momentum = cycle.cycle_momentum_3m;
  const levelMeaning = finite(level) ? Number(level) >= 0 ? "powyżej wieloletniego trendu" : "poniżej wieloletniego trendu" : "brak odczytu";
  const momentumMeaning = finite(momentum) ? Number(momentum) >= 0 ? "aktywność przyspiesza" : "aktywność hamuje" : "brak odczytu";
  const phaseFromSigns = finite(level) && finite(momentum)
    ? Number(level) < 0
      ? Number(momentum) >= 0 ? "I. Ożywienie" : "IV. Recesja / dołek"
      : Number(momentum) >= 0 ? "II. Ekspansja" : "III. Spowolnienie"
    : cycle.phase_label || cycle.phase || "brak danych";

  document.getElementById("cycle-explanation").innerHTML = `
    <div class="cycle-legend"><span>Oś X: poziom kompozytu GUS (Z-score)</span><span>Oś Y: zmiana poziomu w 3 miesiące</span><span>Źródło: ${esc(cycle.engine || "GUS DBW")}</span><span>I Ożywienie → II Ekspansja → III Spowolnienie → IV Recesja</span></div>
    <p class="cycle-explanation-note"><strong>Dlaczego ta ćwiartka?</strong> ${finite(level) && finite(momentum) ? `Poziom kompozytu GUS DBW wynosi <strong>${NUM(level, 3)}σ</strong> (${levelMeaning}), a momentum 3M to <strong>${NUM(momentum, 3)}</strong> (${momentumMeaning}) → <strong>${esc(phaseFromSigns)}</strong>.` : "Brak pełnych danych do wyznaczenia ćwiartki."}</p>
    <article class="cycle-explanation-card"><h3>Poziom cyklu · GUS Z-score</h3><strong>${finite(level) ? `${Number(level) >= 0 ? "+" : ""}${NUM(level, 3)}σ` : "—"}</strong><p>${levelMeaning} · próba ${NUM(cycle.n_months, 0)} mies.</p></article>
    <article class="cycle-explanation-card"><h3>Momentum · 3M</h3><strong>${finite(momentum) ? `${Number(momentum) >= 0 ? "+" : ""}${NUM(momentum, 3)}` : "—"}</strong><p>${momentumMeaning} · stan ${esc(cycle.as_of_month || "—")}</p></article>
    ${indicatorCards}
    <p class="cycle-explanation-note"><strong>Metodologia GUS DBW:</strong> ${esc(cycle.methodology || "Kompozyt 6 miesięcznych szeregów GUS DBW.")}</p>`;
  renderShorts();
  renderBacktest();
}

let shortsExpanded = false;
function renderShorts() {
  const rows = [...(bundle.knf_shorts || [])].sort((a, b) => (Number(b.position_pct) || 0) - (Number(a.position_pct) || 0));
  const limit = 5;
  const visible = shortsExpanded ? rows : rows.slice(0, limit);
  const hiddenCount = Math.max(0, rows.length - limit);
  document.getElementById("shorts-count").textContent = `${rows.length} pozycji`;
  const host = document.getElementById("shorts-table");
  if (!rows.length) {
    host.innerHTML = '<div class="stocks-empty">Brak pliku lub aktywnych wpisów rejestru KNF.</div>';
    return;
  }
  const ribbon = hiddenCount > 0
    ? `<button type="button" class="shorts-ribbon-btn" id="shorts-toggle-btn">${shortsExpanded ? "Zwiń rejestr do TOP 5 ↑" : `Pokaż pozostałe ${hiddenCount} pozycji rejestru KNF ↓`}</button>`
    : "";
  host.innerHTML = `
    <table class="term-table"><thead><tr><th>Posiadacz</th><th>Emitent</th><th>ISIN</th><th class="num">Pozycja %</th><th>Data obliczenia</th><th>Aktualizacja</th><th>Kraj</th></tr></thead>
    <tbody>${visible.map((row) => `<tr><td>${valueOrDash(row.holder)}</td><td>${valueOrDash(row.issuer)}</td><td class="mono">${valueOrDash(row.isin)}</td><td class="num">${PCT(row.position_pct)}</td><td>${valueOrDash(row.calculation_date)}</td><td>${valueOrDash(row.updated_date)}</td><td>${valueOrDash(row.holder_country)}</td></tr>`).join("")}</tbody></table>${ribbon}`;
  document.getElementById("shorts-toggle-btn")?.addEventListener("click", () => {
    shortsExpanded = !shortsExpanded;
    renderShorts();
  });
}

function renderBacktest() {
  const audit = bundle.backtest_pit || {};
  const gated = audit.gated_ok || {};
  const raw = audit.raw_all || {};
  document.getElementById("backtest-summary").innerHTML = [
    ["Obserwacje gated / raw", `${NUM(gated.n_obs, 0)} / ${NUM(raw.n_obs, 0)}`],
    ["IC FV Std · gated", NUM(gated.ic_fv_std?.pooled_ic)],
    ["IC FV Pro · gated", NUM(gated.ic_fv_pro?.pooled_ic)],
    ["Spread Q5−Q1 · FV Pro", PP(gated.spread_q5_pro_pp)],
  ].map(([label, value]) => `<div class="term-kpi"><div class="kpi-top"><span class="kpi-lbl">${label}</span></div><div class="kpi-num">${value}</div></div>`).join("");
  const metrics = [
    ["N obserwacji", "n_obs"], ["IC FV Std", "ic_fv_std"], ["IC FV Pro", "ic_fv_pro"],
    ["IC Pro − Std", "ic_pro_minus_std"], ["Spread Q5 Pro (p.p.)", "spread_q5_pro_pp"],
    ["Spread Q5 Std (p.p.)", "spread_q5_std_pp"], ["Brier calibration", "brier_calibration"],
  ];
  document.getElementById("backtest-comparison").innerHTML = `<table class="term-table"><thead><tr><th>MIARA</th><th class="num">GATED_OK</th><th class="num">RAW_ALL</th></tr></thead><tbody>${
    metrics.map(([label, key]) => {
      const value = (item) => key.startsWith("ic_")
        ? item[key]?.pooled_ic : key === "brier_calibration" ? item[key]?.brier_vs_pos_ret : item[key];
      return `<tr><td>${label}</td><td class="num">${key.includes("spread") ? PP(gated[key]) : NUM(value(gated))}</td><td class="num">${key.includes("spread") ? PP(raw[key]) : NUM(value(raw))}</td></tr>`;
    }).join("")
  }</tbody></table>`;
  const quintiles = gated.quintiles_pro || [];
  setOptions("quintile-chart", {
    backgroundColor: "transparent", tooltip: { trigger: "axis", valueFormatter: (value) => PCT(value) }, grid: { left: 55, right: 20, top: 20, bottom: 38 },
    xAxis: { type: "category", data: quintiles.map((item) => `Q${item.bucket}`), ...axisStyle },
    yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => PCT(value) } },
    series: [{
      type: "bar",
      data: quintiles.map((item) => ({
        value: item.ret_mean_pct,
        itemStyle: { color: ["#f23645", "#d27a80", "#8b949e", "#36a89d", "#089981"][Math.max(0, Math.min(4, Number(item.bucket) - 1))] },
      })),
    }],
  });
  const ratings = Object.entries(gated.by_rating || {});
  setOptions("rating-chart", {
    backgroundColor: "transparent", tooltip: { trigger: "axis", valueFormatter: (value) => PCT(value) }, grid: { left: 110, right: 24, top: 20, bottom: 34 },
    xAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (value) => PCT(value) } }, yAxis: { type: "category", data: ratings.map(([name]) => name), ...axisStyle },
    series: [{
      type: "bar",
      data: ratings.map(([, item]) => ({
        value: item.ret_mean_pct,
        itemStyle: {
          color: finite(item.ret_mean_pct)
            ? Number(item.ret_mean_pct) >= 0 ? "#089981" : "#f23645"
            : "#8b949e",
        },
      })),
    }],
  });
  document.getElementById("backtest-caveats").innerHTML = (audit.caveats || []).length
    ? `<ul>${audit.caveats.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`
    : '<span class="text-muted">Brak zastrzeżeń w pliku audytu.</span>';
}

function init() {
  window.__hetmanOpenCompany = openCompany;

  setupPopovers();
  setupTabs();
  setupCompanySubtabs();
  setupScreener();
  setupPerspective();
  setupTechnicalControls();
  setupFundamentalsControls();
  setupCycleControls();
  document.getElementById("btn-export-csv").addEventListener("click", exportCsv);
  document.getElementById("btn-export-xlsx").addEventListener("click", exportXlsx);
  document.getElementById("load-company-data").addEventListener("click", loadCalculatorFromCompany);
  ["dcf-revenue", "dcf-growth", "dcf-margin", "dcf-wacc", "dcf-terminal", "dcf-net-debt", "dcf-shares"]
    .forEach((id) => document.getElementById(id).addEventListener("input", calculateDcf));
  window.addEventListener("resize", () => CHARTS.forEach((chart) => chart.resize()));
  fetch(DATA_URL).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }).then(async (data) => {
    bundle = data;
    STOCKS.push(...(data.companies || []));
    if (!STOCKS.length) throw new Error("Pakiet nie zawiera aktywnych spółek.");
    await portfolioStore.initialize();
    portfolioReady = true;
    renderKpis();
    populateFilters();
    populateCompanySelect();
    renderScanner();
    const requestedTicker = new URLSearchParams(location.search).get("symbol")?.toUpperCase();
    const initialCompany = requestedTicker ? findCompany(requestedTicker) : null;
    activeTicker = initialCompany?.ticker || STOCKS[0].ticker;
    document.getElementById("company-select").value = activeTicker;
    if (initialCompany) openCompany(initialCompany.ticker);
    else loadCompany(activeTicker);
    renderCycle();
  }).catch((error) => {
    status(`Nie udało się załadować pakietu danych (${DATA_URL}): ${error.message}`, true);
    document.getElementById("stocks-table-body").innerHTML = "";
    document.getElementById("stocks-empty").textContent = "Uruchom eksport danych modułem modules.stocks.export_stocks_bundle.";
    document.getElementById("stocks-empty").classList.remove("hidden");
  });
}

document.addEventListener("DOMContentLoaded", init);
