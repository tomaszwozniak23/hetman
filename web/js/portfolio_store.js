const STORAGE_KEY = "hetman.portfolio-store.v1";
const ASSET_TYPES = new Set(["stock", "etf", "bond"]);
const DEFAULTS = {
  initial_capital: 10000,
  fee_commission_pct: 0.39,
  fee_ter_annual_pct: 0,
  tax_belka: false,
  short_borrow_annual_pct: 1.5,
  rebalance_freq: "Q",
  benchmark_main: "WIG20",
  alloc_mode: "MANUAL",
  max_weight_pct: 35,
  duration_sensitivity: true,
};

const clone = (value) => JSON.parse(JSON.stringify(value));
const assetType = (value) => ASSET_TYPES.has(value) ? value : "stock";
const side = (value) => String(value || "LONG").toUpperCase() === "SHORT" ? "SHORT" : "LONG";

function normalizePosition(position = {}) {
  const ticker = String(position.ticker || "").trim().toUpperCase();
  return {
    ticker,
    asset_type: assetType(position.asset_type),
    weight_pct: Math.max(0, Number(position.weight_pct) || 0),
    side: side(position.side),
  };
}

function normalizePortfolio(portfolio = {}, index = 0) {
  return {
    id: String(portfolio.id ?? `portfolio-${index + 1}`),
    name: String(portfolio.name || `Portfel ${index + 1}`),
    description: String(portfolio.description || ""),
    ...DEFAULTS,
    ...Object.fromEntries(Object.keys(DEFAULTS).filter((key) => portfolio[key] !== undefined).map((key) => [key, portfolio[key]])),
    tax_belka: Boolean(portfolio.tax_belka),
    positions: Array.isArray(portfolio.positions) ? portfolio.positions.map(normalizePosition).filter((item) => item.ticker) : [],
  };
}

function normalizeFavorite(favorite = {}) {
  const ticker = String(favorite.ticker || "").trim().toUpperCase();
  return {
    ticker,
    asset_type: assetType(favorite.asset_type),
    side: side(favorite.side),
    note: String(favorite.note || ""),
    created_at: favorite.created_at || new Date().toISOString(),
  };
}

function defaultState(seedPortfolios = [], seedFavorites = []) {
  const portfolios = (Array.isArray(seedPortfolios) ? seedPortfolios : []).map(normalizePortfolio);
  if (!portfolios.length) portfolios.push(normalizePortfolio({ id: "portfolio-1", name: "Portfel główny" }, 0));
  return {
    version: 1,
    active_portfolio_id: portfolios[0].id,
    portfolios,
    favorites: (Array.isArray(seedFavorites) ? seedFavorites : []).map(normalizeFavorite).filter((item) => item.ticker),
  };
}

class PortfolioStore {
  constructor() {
    this.state = null;
    this.seedState = null;
    this.listeners = new Set();
  }

  async initialize(options = {}) {
    if (this.state) return this.getState();
    let seeds = options;
    if (!Array.isArray(options.seed_portfolios) && !Array.isArray(options.seed_favorites)) {
      const response = await fetch(options.bundleUrl || "data/portfolio_bundle.json");
      if (!response.ok) throw new Error(`Nie można załadować portfela startowego (HTTP ${response.status}).`);
      seeds = await response.json();
    }
    this.seedState = defaultState(seeds.seed_portfolios, seeds.seed_favorites);
    let raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      this.state = clone(this.seedState);
      this.persist();
    } else {
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error("Dane portfela w localStorage są uszkodzone. Wyeksportuj kopię, a następnie zresetuj magazyn.");
      }
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.portfolios) || !Array.isArray(parsed.favorites)) {
        throw new Error("Format danych portfela w localStorage nie jest obsługiwany.");
      }
      this.state = {
        version: 1,
        active_portfolio_id: String(parsed.active_portfolio_id || ""),
        portfolios: parsed.portfolios.map(normalizePortfolio),
        favorites: parsed.favorites.map(normalizeFavorite).filter((item) => item.ticker),
      };
      if (!this.state.portfolios.some((portfolio) => portfolio.id === this.state.active_portfolio_id)) {
        this.state.active_portfolio_id = this.state.portfolios[0]?.id || "";
      }
    }
    return this.getState();
  }

  getState() {
    if (!this.state) throw new Error("Magazyn portfela nie został zainicjalizowany.");
    return clone(this.state);
  }

  getActivePortfolio() {
    const state = this.getState();
    return state.portfolios.find((portfolio) => portfolio.id === state.active_portfolio_id) || null;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (error) {
      throw new Error(`Nie można zapisać portfela w localStorage: ${error.message}`);
    }
    const snapshot = this.getState();
    this.listeners.forEach((listener) => listener(snapshot));
  }

  setActivePortfolio(id) {
    const target = String(id);
    if (!this.state.portfolios.some((portfolio) => portfolio.id === target)) throw new Error("Nie znaleziono wybranego portfela.");
    this.state.active_portfolio_id = target;
    this.persist();
  }

  createPortfolio(name) {
    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("Podaj nazwę portfela.");
    const id = globalThis.crypto?.randomUUID ? crypto.randomUUID() : `portfolio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.state.portfolios.push(normalizePortfolio({ ...DEFAULTS, id, name: cleanName }));
    this.state.active_portfolio_id = id;
    this.persist();
    return id;
  }

  renamePortfolio(id, name) {
    const portfolio = this.requirePortfolio(id);
    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("Nazwa portfela nie może być pusta.");
    portfolio.name = cleanName;
    this.persist();
  }

  updatePortfolio(id, patch) {
    const portfolio = this.requirePortfolio(id);
    const allowed = new Set(Object.keys(DEFAULTS).concat(["description"]));
    Object.entries(patch).forEach(([key, value]) => {
      if (allowed.has(key)) portfolio[key] = key === "tax_belka" ? Boolean(value) : value;
    });
    this.persist();
  }

  deletePortfolio(id) {
    if (this.state.portfolios.length <= 1) throw new Error("Nie można usunąć ostatniego portfela.");
    const target = String(id);
    this.state.portfolios = this.state.portfolios.filter((portfolio) => portfolio.id !== target);
    if (this.state.active_portfolio_id === target) this.state.active_portfolio_id = this.state.portfolios[0].id;
    this.persist();
  }

  addPosition(portfolioId, position) {
    const portfolio = this.requirePortfolio(portfolioId);
    const item = normalizePosition(position);
    if (!item.ticker) throw new Error("Ticker instrumentu nie może być pusty.");
    const existing = portfolio.positions.find((entry) => entry.ticker === item.ticker && entry.asset_type === item.asset_type);
    if (existing) {
      existing.weight_pct = item.weight_pct || existing.weight_pct;
      existing.side = item.side;
    } else {
      portfolio.positions.push(item);
    }
    this.persist();
  }

  updatePosition(portfolioId, ticker, assetTypeValue, patch) {
    const portfolio = this.requirePortfolio(portfolioId);
    const position = portfolio.positions.find((entry) => entry.ticker === String(ticker).toUpperCase() && entry.asset_type === assetType(assetTypeValue));
    if (!position) throw new Error(`Nie znaleziono pozycji ${ticker}.`);
    if (patch.weight_pct !== undefined) position.weight_pct = Math.max(0, Number(patch.weight_pct) || 0);
    if (patch.side !== undefined && position.asset_type !== "bond") position.side = side(patch.side);
    this.persist();
  }

  setPositionWeights(portfolioId, weights) {
    const portfolio = this.requirePortfolio(portfolioId);
    if (!Array.isArray(weights) || weights.length !== portfolio.positions.length) throw new Error("Liczba nowych wag musi odpowiadać liczbie pozycji.");
    portfolio.positions.forEach((position, index) => {
      position.weight_pct = Math.max(0, Number(weights[index]) || 0);
    });
    this.persist();
  }

  removePosition(portfolioId, ticker, type) {
    const portfolio = this.requirePortfolio(portfolioId);
    portfolio.positions = portfolio.positions.filter((entry) => !(entry.ticker === String(ticker).toUpperCase() && entry.asset_type === assetType(type)));
    this.persist();
  }

  normalizeWeights(portfolioId, equal = false) {
    const portfolio = this.requirePortfolio(portfolioId);
    const count = portfolio.positions.length;
    if (!count) return;
    if (equal) {
      portfolio.positions.forEach((position) => { position.weight_pct = 100 / count; });
    } else {
      const sum = portfolio.positions.reduce((total, position) => total + position.weight_pct, 0);
      if (sum <= 0) throw new Error("Nie można normalizować wag o sumie równej zero.");
      portfolio.positions.forEach((position) => { position.weight_pct = position.weight_pct / sum * 100; });
    }
    this.persist();
  }

  addFavorite(favorite) {
    const item = normalizeFavorite(favorite);
    if (!item.ticker) throw new Error("Ticker ulubionego instrumentu nie może być pusty.");
    const index = this.state.favorites.findIndex((entry) => entry.ticker === item.ticker && entry.asset_type === item.asset_type);
    if (index >= 0) this.state.favorites[index] = { ...this.state.favorites[index], ...item };
    else this.state.favorites.unshift(item);
    this.persist();
  }

  removeFavorite(ticker, type) {
    this.state.favorites = this.state.favorites.filter((item) => !(item.ticker === String(ticker).toUpperCase() && item.asset_type === assetType(type)));
    this.persist();
  }

  updateFavorite(ticker, type, patch) {
    const item = this.state.favorites.find((entry) => entry.ticker === String(ticker).toUpperCase() && entry.asset_type === assetType(type));
    if (!item) throw new Error(`Nie znaleziono ulubionego instrumentu ${ticker}.`);
    if (patch.note !== undefined) item.note = String(patch.note);
    if (patch.side !== undefined) item.side = side(patch.side);
    this.persist();
  }

  importJson(json) {
    let parsed;
    try {
      parsed = typeof json === "string" ? JSON.parse(json) : json;
    } catch {
      throw new Error("Importowany plik nie zawiera poprawnego JSON.");
    }
    if (!parsed || !Array.isArray(parsed.portfolios) || !Array.isArray(parsed.favorites)) throw new Error("Plik JSON nie zawiera portfeli i Ulubionych.");
    this.state = defaultState(parsed.portfolios, parsed.favorites);
    this.state.active_portfolio_id = String(parsed.active_portfolio_id || this.state.portfolios[0].id);
    this.persist();
  }

  resetToSeed() {
    if (!this.seedState) throw new Error("Brak zapisanej konfiguracji startowej z bazy.");
    this.state = clone(this.seedState);
    this.persist();
  }

  exportJson() {
    return JSON.stringify(this.getState(), null, 2);
  }

  requirePortfolio(id) {
    const portfolio = this.state.portfolios.find((item) => item.id === String(id));
    if (!portfolio) throw new Error("Nie znaleziono portfela.");
    return portfolio;
  }
}

export const portfolioStore = new PortfolioStore();
export { STORAGE_KEY };
