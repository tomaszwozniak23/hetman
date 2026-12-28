const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

const SPECIAL_CATEGORIES = [
  ["favorites", "Ulubione ★"],
  ["formulas", "Moje formuły"],
  ["discover", "Odkrywaj (Nowości)"],
  ["presets", "Pakiety / Presety (6)"],
];

const MINI_CANDLES =
  '<g class="preview-candles" opacity="0.34">'
  + '<line x1="12" y1="30" x2="12" y2="44"/><rect x="10" y="34" width="4" height="7" fill="#f23645"/>'
  + '<line x1="24" y1="26" x2="24" y2="40"/><rect x="22" y="29" width="4" height="8" fill="#089981"/>'
  + '<line x1="36" y1="24" x2="36" y2="38"/><rect x="34" y="27" width="4" height="7" fill="#089981"/>'
  + '<line x1="48" y1="22" x2="48" y2="35"/><rect x="46" y="24" width="4" height="7" fill="#f23645"/>'
  + '<line x1="60" y1="18" x2="60" y2="32"/><rect x="58" y="21" width="4" height="8" fill="#089981"/>'
  + '<line x1="72" y1="14" x2="72" y2="28"/><rect x="70" y="17" width="4" height="7" fill="#089981"/>'
  + '<line x1="84" y1="16" x2="84" y2="29"/><rect x="82" y="18" width="4" height="7" fill="#f23645"/>'
  + '<line x1="96" y1="10" x2="96" y2="24"/><rect x="94" y="13" width="4" height="7" fill="#089981"/>'
  + '<line x1="106" y1="8" x2="106" y2="20"/><rect x="104" y="10" width="4" height="7" fill="#089981"/>'
  + "</g>";

const PREVIEW_ART = {
  line: MINI_CANDLES + '<polyline stroke="#c9a86a" stroke-width="1.8" fill="none" points="6,41 24,35 42,31 60,25 78,21 96,15 110,11" />',
  sma: MINI_CANDLES + '<path stroke="#e2e8f0" stroke-width="1.8" fill="none" d="M6 40 Q36 33 64 25 T110 13" />',
  ema: MINI_CANDLES + '<polyline stroke="#c9a86a" stroke-width="1.8" fill="none" points="6,40 22,34 38,29 54,26 70,19 88,18 108,10" /><polyline stroke="#38bdf8" stroke-width="1.3" opacity="0.8" fill="none" points="6,44 26,39 48,34 72,27 94,21 110,16" />',
  wma: MINI_CANDLES + '<polyline stroke="#089981" stroke-width="1.9" fill="none" points="6,41 20,33 34,28 48,29 64,19 80,17 96,12 110,8" />',
  hma: MINI_CANDLES + '<path stroke="#38bdf8" stroke-width="2" fill="none" d="M6 40 C22 36, 30 24, 48 27 C66 30, 74 13, 110 9" />',
  dema: MINI_CANDLES + '<polyline stroke="#f59e0b" stroke-width="1.7" fill="none" points="6,42 24,33 40,26 56,24 72,16 90,15 110,9" /><polyline stroke="#c9a86a" stroke-dasharray="3 2" stroke-width="1.1" fill="none" points="6,44 36,36 72,24 110,15" />',
  tema: MINI_CANDLES + '<polyline stroke="#a78bfa" stroke-width="1.8" fill="none" points="6,39 18,31 32,26 48,28 62,17 78,15 94,10 110,7" />',
  kama: MINI_CANDLES + '<polyline stroke="#2dd4bf" stroke-width="1.8" fill="none" points="6,39 28,38 42,37 56,25 74,20 92,19 110,11" />',
  vwma: MINI_CANDLES + '<path stroke="#c9a86a" stroke-width="1.8" fill="none" d="M6 42 L26 36 L48 28 L72 20 L110 11" /><path fill="rgba(201,168,106,0.22)" d="M10 49v-6h6v6m14 0v-10h6v10m14 0v-14h6v14m14 0v-8h6v8m14 0v-12h6v12m14 0v-9h6v9"/>',
  vwap: MINI_CANDLES + '<polyline stroke="#f59e0b" stroke-width="1.9" fill="none" points="6,38 24,35 44,31 64,26 86,21 110,16" /><polyline stroke="rgba(245,158,11,0.45)" stroke-dasharray="2 2" fill="none" points="6,31 44,23 86,13 110,8" /><polyline stroke="rgba(245,158,11,0.45)" stroke-dasharray="2 2" fill="none" points="6,45 44,39 86,29 110,24" />',
  ribbon: '<polyline stroke="#089981" stroke-width="1.4" fill="none" points="4,40 32,31 62,21 92,13 112,8" /><polyline stroke="#38bdf8" stroke-width="1.2" opacity="0.85" fill="none" points="4,43 32,35 62,26 92,18 112,13" /><polyline stroke="#c9a86a" stroke-width="1.1" opacity="0.7" fill="none" points="4,46 32,39 62,31 92,23 112,18" /><polyline stroke="#94a3b8" stroke-width="1" opacity="0.5" fill="none" points="4,49 32,43 62,36 92,28 112,23" />',
  supertrend: MINI_CANDLES + '<path stroke="#089981" stroke-width="2" fill="none" d="M6 42H46" /><path stroke="#f23645" stroke-width="2" fill="none" d="M48 16H78" /><path stroke="#089981" stroke-width="2" fill="none" d="M80 30H110" />',
  rsi: '<rect x="4" y="14" width="108" height="24" fill="rgba(201,168,106,0.06)"/><line stroke="rgba(242,54,69,0.5)" stroke-dasharray="3 3" x1="4" y1="14" x2="112" y2="14" /><line stroke="rgba(8,153,129,0.5)" stroke-dasharray="3 3" x1="4" y1="38" x2="112" y2="38" /><polyline stroke="#a78bfa" stroke-width="1.8" fill="none" points="4,32 18,40 34,26 48,12 64,20 80,35 96,18 112,15" />',
  macd: '<path fill="#089981" opacity="0.6" d="M8 28v-8h5v8m7 0v-12h5v12m7 0v-5h5v5m49 0v-7h5v7m7 0v-11h5v11"/><path fill="#f23645" opacity="0.6" d="M38 28v9h5v-9m7 0v13h5v-13m7 0v6h5v-6"/><polyline stroke="#38bdf8" stroke-width="1.5" fill="none" points="6,30 28,17 56,36 88,24 110,14" /><polyline stroke="#f59e0b" stroke-width="1.2" fill="none" points="6,32 32,21 60,33 92,26 110,19" />',
  stoch: '<line stroke="rgba(255,255,255,0.2)" stroke-dasharray="2 3" x1="4" y1="12" x2="112" y2="12" /><line stroke="rgba(255,255,255,0.2)" stroke-dasharray="2 3" x1="4" y1="40" x2="112" y2="40" /><polyline stroke="#38bdf8" stroke-width="1.6" fill="none" points="6,36 22,12 40,38 58,16 76,40 94,14 110,20" /><polyline stroke="#f23645" stroke-width="1.2" fill="none" points="6,39 26,16 44,36 62,20 80,38 98,18 110,24" />',
  adx: '<polyline stroke="#c9a86a" stroke-width="1.8" fill="none" points="4,38 24,30 44,20 68,14 90,18 110,12" /><polyline stroke="#089981" stroke-width="1.2" fill="none" points="4,32 28,24 56,18 84,22 110,16" /><polyline stroke="#f23645" stroke-width="1.2" fill="none" points="4,22 28,34 56,38 84,36 110,40" />',
  channel: '<path fill="rgba(8,153,129,0.08)" d="M6 22 Q34 8 62 16 T110 7 L110 29 Q82 38 62 38 T6 44 Z"/><path stroke="#089981" stroke-width="1.3" fill="none" d="M6 22 Q34 8 62 16 T110 7" /><path stroke="#089981" stroke-width="1.3" fill="none" d="M6 44 Q34 30 62 38 T110 29" /><polyline stroke="#e2e8f0" stroke-width="1.5" fill="none" points="6,34 28,22 50,30 74,18 96,24 110,15" />',
  atr: '<path stroke="#f59e0b" stroke-width="1.8" fill="none" d="M6 42 L22 36 L38 20 L54 28 L70 12 L88 26 L108 18" /><line stroke="rgba(255,255,255,0.16)" x1="6" y1="44" x2="108" y2="44" />',
  volume: '<path fill="#089981" opacity="0.75" d="M8 46V30h8v16m20 0V12h8v34m20 0V18h8v28m20 0V14h8v32"/><path fill="#f23645" opacity="0.7" d="M18 46V22h8v24m20 0V26h8v20m20 0V28h8v18"/>',
  delta: '<line stroke="rgba(255,255,255,0.22)" x1="4" y1="26" x2="112" y2="26" /><path fill="#089981" d="M12 26V14h8v12m10 0V18h8v8m40 0V15h8v11m10 0V10h8v16"/><path fill="#f23645" d="M42 26v13h8V26m10 0v16h8V26"/>',
  smc: '<rect x="18" y="32" width="42" height="10" fill="rgba(8,153,129,0.18)" stroke="#089981" stroke-width="0.8"/><rect x="64" y="10" width="38" height="9" fill="rgba(242,54,69,0.18)" stroke="#f23645" stroke-width="0.8"/><polyline stroke="#e2e8f0" stroke-width="1.5" fill="none" points="6,40 26,20 44,34 68,14 88,26 108,10" /><line stroke="#c9a86a" stroke-dasharray="3 2" x1="26" y1="20" x2="72" y2="20" />',
  candles: '<g stroke-width="1.3"><line stroke="#089981" x1="16" y1="12" x2="16" y2="42"/><rect x="12" y="20" width="8" height="14" fill="#089981"/><line stroke="#f23645" x1="34" y1="16" x2="34" y2="44"/><rect x="30" y="22" width="8" height="12" fill="#f23645"/><line stroke="#089981" x1="52" y1="10" x2="52" y2="38"/><rect x="48" y="16" width="8" height="14" fill="#089981"/><line stroke="#089981" x1="70" y1="14" x2="70" y2="40"/><rect x="66" y="20" width="8" height="10" fill="#089981"/><line stroke="#f23645" x1="88" y1="18" x2="88" y2="44"/><rect x="84" y="24" width="8" height="12" fill="#f23645"/><line stroke="#089981" x1="104" y1="8" x2="104" y2="34"/><rect x="100" y="14" width="8" height="14" fill="#089981"/></g>',
  match: '<polyline stroke="#38bdf8" stroke-width="1.7" fill="none" points="4,38 18,26 32,33 46,16 60,22 74,11 88,18 106,10" /><polyline stroke="#c9a86a" stroke-dasharray="3 2" stroke-width="1.4" fill="none" points="4,42 18,31 32,37 46,21 60,26 74,16 88,22 106,14" />',
  replay: '<polyline stroke="#e2e8f0" stroke-width="1.6" fill="none" points="4,34 18,28 32,30 46,22 58,26" /><polyline stroke="#089981" stroke-dasharray="3 2" stroke-width="1.6" fill="none" points="58,26 74,18 90,14 108,9" /><line stroke="#c9a86a" stroke-width="1.4" x1="58" y1="6" x2="58" y2="46" />',
  surface: '<path stroke="#c9a86a" stroke-width="1.2" fill="none" d="M8 40 31 29 54 34 78 19 105 27M8 30 31 20 54 25 78 11 105 18M8 20 31 12 54 16 78 6 105 11"/><path stroke="#089981" stroke-width="1" opacity="0.7" fill="none" d="M8 20 8 40M31 12 31 29M54 16 54 34M78 6 78 19M105 11 105 27"/>',
  bars: '<path fill="#38bdf8" opacity="0.75" d="M10 44V30h10v14m12 0V20h10v24m12 0V12h10v32m12 0V24h10v20m12 0V7h10v37" />',
  flow: '<path stroke="#089981" stroke-width="1.8" fill="none" d="M7 39h20V17h20v14h20V24h20v12h17"/><path stroke="#c9a86a" stroke-width="1.2" fill="none" d="M27 17h20m20 14h20m20 5h17"/>',
  code: '<path stroke="#c9a86a" stroke-width="2" fill="none" d="M36 16 L20 26 L36 36 M80 16 L96 26 L80 36 M64 12 L52 40" />',
};

function resolvePreviewKey(item) {
  if (!item) return "line";
  if (typeof item.preview === "string" && item.preview.includes("<svg")) return item.preview;
  const id = String(item.id || "").toLowerCase();
  const cat = String(item.category || "").toLowerCase();
  if (item.kind === "formula" || id.includes("formula")) return "code";
  if (id.includes("ribbon") || id.includes("ichimoku")) return "ribbon";
  if (id.includes("supertrend") || id.includes("sar") || id.includes("chandelier")) return "supertrend";
  if (id.includes("macd") || id.includes("ppo") || id.includes("awesome") || id.includes("elder")) return "macd";
  if (id.includes("stoch") || id.includes("williams") || id.includes("fisher") || id.includes("ultimate")) return "stoch";
  if (id.includes("rsi") || id.includes("cci") || id.includes("cmo") || id.includes("roc") || id.includes("momentum") || id.includes("trix")) return "rsi";
  if (id.includes("adx") || id.includes("aroon") || id.includes("vortex") || id.includes("regression") || id.includes("mass")) return "adx";
  if (id.includes("bollinger") || id.includes("keltner") || id.includes("donchian") || id.includes("starc") || id.includes("envelope")) return "channel";
  if (id.includes("atr") || id.includes("true-range") || id.includes("volatility") || id.includes("ulcer")) return "atr";
  if (id.includes("delta") || id.includes("cvd") || id.includes("cmf") || id.includes("chaikin")) return "delta";
  if (id.includes("vwap")) return "vwap";
  if (id.includes("vwma")) return "vwma";
  if (id.includes("dema")) return "dema";
  if (id.includes("tema")) return "tema";
  if (id.includes("hma") || id.includes("hull")) return "hma";
  if (id.includes("kama") || id.includes("kaufman")) return "kama";
  if (id.includes("wma")) return "wma";
  if (id.includes("sma")) return "sma";
  if (id.includes("ema")) return "ema";
  if (id.includes("volume") || id.includes("obv") || id.includes("mfi") || id.includes("ad-line") || id.includes("vpt")) return "volume";
  if (id.includes("bos") || id.includes("fvg") || id.includes("swing") || id.includes("strong") || cat.includes("smart money")) return "smc";
  if (id.includes("candle") || id.includes("wyckoff") || id.includes("triangle") || cat.includes("wyckoff")) return "candles";
  if (id.includes("surface") || id.includes("3d") || id.includes("cloud") || id.includes("terrain") || cat.includes("3d")) return "surface";
  if (id.includes("match")) return "match";
  if (id.includes("replay")) return "replay";
  if (item.preview && PREVIEW_ART[item.preview]) return item.preview;
  if (cat.includes("trend")) return "ema";
  if (cat.includes("momentum")) return "rsi";
  if (cat.includes("zmienno")) return "channel";
  if (cat.includes("wolumen")) return "volume";
  return "line";
}

function previewSvg(kindOrItem, large = false) {
  const key = typeof kindOrItem === "object" ? resolvePreviewKey(kindOrItem) : kindOrItem;
  if (typeof key === "string" && key.includes("<svg")) {
    return key.replace("<svg", `<svg class="analysis-library-preview ${large ? "is-large" : ""}"`).replace('viewBox="0 0 116 52"', 'viewBox="0 0 116 52"');
  }
  const art = PREVIEW_ART[key] || PREVIEW_ART.line;
  return `<svg class="analysis-library-preview ${large ? "is-large" : ""}" viewBox="0 0 116 52" role="img" aria-label="Podgląd wskaźnika">
    <path class="preview-grid" d="M3 10H113M3 26H113M3 42H113"/>
    ${art}
  </svg>`;
}

export function mountAnalysisLibrary(root, {
  items,
  favoriteStorageKey,
  defaultCategory,
  formulaLabel = "Moje formuły",
  hiddenSpecial = [],
  showFavorites = true,
  footerAction = null,
  onSelect = () => {},
  onAdd,
  onAsk,
}) {
  const categoryRoot = root.querySelector("[data-library-categories]");
  const cardsRoot = root.querySelector("[data-library-cards]");
  const search = root.querySelector("[data-library-search]") || root.parentElement.querySelector("[data-library-search]");
  const preview = root.querySelector("[data-library-preview]");
  const title = root.querySelector("[data-library-title]");
  const category = root.querySelector("[data-library-item-category]");
  const description = root.querySelector("[data-library-description]");
  const params = root.querySelector("[data-library-parameters]");
  const addButton = root.querySelector("[data-library-add]");
  const favoriteButton = root.querySelector("[data-library-favorite]");
  const askButton = root.querySelector("[data-library-ask]");
  const status = root.querySelector("[data-library-status]");
  const hiddenSet = new Set(hiddenSpecial || []);
  let selectedCategory = defaultCategory || items[0]?.category || "";
  let selectedItem = items[0] || null;
  let favorites = new Set();

  if (showFavorites && favoriteStorageKey) {
    try {
      const stored = JSON.parse(localStorage.getItem(favoriteStorageKey) || "[]");
      if (!Array.isArray(stored) || stored.some((value) => typeof value !== "string")) {
        throw new Error("Nieprawidłowy format listy ulubionych.");
      }
      favorites = new Set(stored);
    } catch (error) {
      if (status) status.textContent = `Nie można odczytać ulubionych: ${error.message}`;
    }
  }
  if (favoriteButton) favoriteButton.hidden = !showFavorites;

  const visibleItems = () => {
    const query = (search?.value || "").trim().toLocaleLowerCase("pl-PL");
    return items.filter((item) => {
      if (query) return `${item.title} ${item.category} ${(item.aliases || []).join(" ")} ${item.description}`.toLocaleLowerCase("pl-PL").includes(query);
      if (selectedCategory === "favorites") return favorites.has(item.id);
      if (selectedCategory === "formulas") return item.kind === "formula";
      if (selectedCategory === "discover") return Boolean(item.isNew);
      if (selectedCategory === "presets") return item.kind === "preset";
      return item.category === selectedCategory;
    });
  };

  const renderNavigation = () => {
    const families = [
      ...new Set(
        items
          .filter((item) => item.kind !== "preset" && item.kind !== "formula" && item.category !== formulaLabel)
          .map((item) => item.category)
      ),
    ];
    const special = SPECIAL_CATEGORIES
      .filter(([id]) => !hiddenSet.has(id) && (showFavorites || id !== "favorites"))
      .map(([id, defaultLabel]) => {
        const label = id === "formulas" ? formulaLabel : defaultLabel;
        const count = id === "favorites" ? favorites.size
          : id === "formulas" ? items.filter((item) => item.kind === "formula").length
            : id === "discover" ? items.filter((item) => item.isNew).length
              : items.filter((item) => item.kind === "preset").length;
        return { id, label, count };
      });
    const familyRows = families.map((family) => ({
      id: family,
      label: family,
      count: items.filter((item) => item.kind !== "preset" && item.kind !== "formula" && item.category === family).length,
    }));
    const listHtml = [...familyRows, ...special].map((row) => `
      <button type="button" class="analysis-library-category ${selectedCategory === row.id ? "is-active" : ""}" data-library-category="${escapeHtml(row.id)}">
        <span>${escapeHtml(row.label)}</span><small>${row.count}</small>
      </button>`).join("");
    const footerHtml = footerAction
      ? `<div class="analysis-library-nav-footer"><button type="button" class="analysis-library-new-code-btn" data-library-footer-action>${escapeHtml(footerAction.label)}</button></div>`
      : "";
    categoryRoot.innerHTML = `<div class="analysis-library-nav-list">${listHtml}</div>${footerHtml}`;
  };

  const renderCards = () => {
    const filtered = visibleItems();
    cardsRoot.innerHTML = filtered.length ? filtered.map((item) => `
      <article class="analysis-library-card ${selectedItem?.id === item.id ? "is-selected" : ""}">
        <button type="button" class="analysis-library-select" data-library-select="${escapeHtml(item.id)}" aria-pressed="${selectedItem?.id === item.id}">
          ${previewSvg(item)}
          <strong>${escapeHtml(item.title)}</strong>
          <p class="al-card-desc">${escapeHtml(item.description || item.category || "")}</p>
          <small>${escapeHtml(item.category)}${item.isNew ? " · Nowość" : ""}${item.disabled ? " · Niedostępne" : ""}</small>
        </button>
        ${showFavorites ? `<button type="button" class="analysis-library-star" data-library-star="${escapeHtml(item.id)}" aria-label="${favorites.has(item.id) ? "Usuń z ulubionych" : "Dodaj do ulubionych"}">${favorites.has(item.id) ? "★" : "☆"}</button>` : ""}
      </article>`).join("") : '<p class="analysis-library-empty">Brak wyników w tej kategorii.</p>';
  };

  const renderDetails = () => {
    if (!selectedItem) {
      title.textContent = "Wybierz analizę";
      category.textContent = "";
      description.textContent = "Dostępne narzędzia korzystają wyłącznie z lokalnych danych.";
      preview.innerHTML = previewSvg("line", true);
      params.replaceChildren();
      addButton.disabled = true;
      if (favoriteButton) favoriteButton.disabled = true;
      if (askButton) askButton.hidden = true;
      return;
    }
    title.textContent = selectedItem.title;
    category.textContent = selectedItem.category;
    description.textContent = selectedItem.description;
    preview.innerHTML = previewSvg(selectedItem, true);
    params.innerHTML = (selectedItem.parameters || []).map((parameter) => `
      <label class="analysis-library-param">${escapeHtml(parameter.label)}
        ${parameter.options
    ? `<select data-library-param="${escapeHtml(parameter.name)}">${parameter.options.map(([value, label]) => `<option value="${escapeHtml(value)}" ${value === parameter.value ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select>`
    : `<input type="${parameter.type || "number"}" data-library-param="${escapeHtml(parameter.name)}"
          value="${escapeHtml(parameter.value ?? "")}" ${parameter.min == null ? "" : `min="${escapeHtml(parameter.min)}"`} ${parameter.max == null ? "" : `max="${escapeHtml(parameter.max)}"`} ${parameter.step == null ? "" : `step="${escapeHtml(parameter.step)}"`} />`}
      </label>`).join("") || (selectedItem.kind === "formula" ? "" : '<small class="analysis-library-param-note">Ten wskaźnik używa domyślnych parametrów.</small>');
    addButton.disabled = Boolean(selectedItem.disabled);
    addButton.title = selectedItem.disabled ? "Ta analiza nie jest dostępna w bieżącym pakiecie." : "";
    if (favoriteButton) {
      favoriteButton.hidden = !showFavorites;
      favoriteButton.disabled = false;
      favoriteButton.textContent = favorites.has(selectedItem.id) ? "★ Ulubione" : "☆ Ulubione";
    }
    if (askButton) askButton.hidden = true;
  };

  const selectItem = (item) => {
    selectedItem = item;
    renderCards();
    renderDetails();
    onSelect(item);
  };
  const toggleFavorite = (id) => {
    if (!showFavorites) return;
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id); else next.add(id);
    try {
      localStorage.setItem(favoriteStorageKey, JSON.stringify([...next]));
      favorites = next;
      if (status) status.textContent = "";
      renderNavigation();
      renderCards();
      renderDetails();
    } catch (error) {
      if (status) status.textContent = `Nie można zapisać ulubionych: ${error.message}`;
    }
  };

  categoryRoot.addEventListener("click", (event) => {
    const footerBtn = event.target.closest("[data-library-footer-action]");
    if (footerBtn && footerAction?.onClick) {
      footerAction.onClick();
      return;
    }
    const button = event.target.closest("[data-library-category]");
    if (!button) return;
    selectedCategory = button.dataset.libraryCategory;
    if (search) search.value = "";
    renderNavigation();
    renderCards();
  });
  cardsRoot.addEventListener("click", (event) => {
    const star = event.target.closest("[data-library-star]");
    if (star) {
      toggleFavorite(star.dataset.libraryStar);
      return;
    }
    const button = event.target.closest("[data-library-select]");
    const item = items.find((row) => row.id === button?.dataset.librarySelect);
    if (item) selectItem(item);
  });
  search?.addEventListener("input", renderCards);
  addButton.addEventListener("click", () => {
    if (!selectedItem) return;
    const values = Object.fromEntries([...params.querySelectorAll("[data-library-param]")].map((input) => [input.dataset.libraryParam, input.value]));
    onAdd(selectedItem, values);
  });
  favoriteButton?.addEventListener("click", () => {
    if (!selectedItem) return;
    toggleFavorite(selectedItem.id);
  });
  askButton?.addEventListener("click", () => { if (selectedItem && onAsk) onAsk(selectedItem); });

  renderNavigation();
  renderDetails();
  renderCards();
  if (selectedItem) onSelect(selectedItem);
  return {
    getSelected: () => selectedItem,
    setCategory: (catId) => {
      selectedCategory = catId;
      if (search) search.value = "";
      renderNavigation();
      renderCards();
    },
    refresh: () => { renderNavigation(); renderCards(); renderDetails(); },
    select: (id) => {
      const item = items.find((row) => row.id === id);
      if (item) {
        selectedCategory = item.kind === "formula" ? "formulas" : item.category;
        renderNavigation();
        selectItem(item);
      }
    },
  };
}
