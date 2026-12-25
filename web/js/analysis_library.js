const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

const SPECIAL_CATEGORIES = [
  ["favorites", "Ulubione ★"],
  ["formulas", "Moje formuły"],
  ["discover", "Odkrywaj (Nowości)"],
  ["presets", "Pakiety / Presety (6)"],
];

const PREVIEW_ART = {
  line: '<polyline points="4,42 18,34 30,37 43,19 57,27 70,12 86,20 106,7" />',
  ema: '<polyline points="4,42 22,35 40,32 58,24 76,20 94,14 110,9" /><polyline class="preview-alt" points="4,45 22,41 40,38 58,33 76,28 94,23 110,18" />',
  ribbon: '<polyline points="4,44 30,36 58,26 86,18 110,10" /><polyline class="preview-alt" points="4,46 30,40 58,32 86,24 110,16" /><polyline class="preview-alt" opacity="0.55" points="4,48 30,44 58,38 86,31 110,23" />',
  supertrend: '<polyline points="6,36 22,30 38,24 54,18 68,26 84,32 100,22 110,14" /><path class="preview-mark" d="M6 42H54M56 14H92M94 36H110" />',
  rsi: '<line class="preview-mark" stroke-dasharray="3 3" x1="4" y1="14" x2="112" y2="14" /><line class="preview-mark" stroke-dasharray="3 3" x1="4" y1="38" x2="112" y2="38" /><polyline points="4,30 18,16 32,24 46,12 60,29 74,41 88,26 106,18" />',
  macd: '<path class="preview-alt" d="M10 28V20h6v8m8 0V15h6v13m8 0V22h6v6m8 0V36h6v-8m8 0V42h6v-14m8 0V34h6v-6m8 0V18h6v10" /><polyline points="6,34 24,20 44,24 64,36 86,30 108,16" />',
  stoch: '<line class="preview-mark" stroke-dasharray="2 3" x1="4" y1="12" x2="112" y2="12" /><line class="preview-mark" stroke-dasharray="2 3" x1="4" y1="40" x2="112" y2="40" /><polyline points="4,36 20,14 36,22 52,42 68,18 84,12 108,34" /><polyline class="preview-alt" points="4,39 20,20 36,24 52,38 68,24 84,16 108,30" />',
  adx: '<polyline points="4,38 24,30 44,20 68,14 90,18 110,12" /><polyline class="preview-alt" points="4,24 24,34 44,38 68,42 90,36 110,40" /><polyline class="preview-mark" points="4,42 24,38 44,31 68,24 90,22 110,20" />',
  channel: '<path class="preview-alt" d="M6 26 Q34 10 62 18 T110 8" /><path class="preview-alt" d="M6 46 Q34 32 62 40 T110 28" /><polyline points="6,36 26,22 46,32 66,24 88,30 110,18" />',
  atr: '<path d="M6 42 L22 36 L38 22 L54 28 L70 12 L88 26 L108 18" /><path class="preview-alt" d="M6 44 L108 44" />',
  volume: '<path d="M8 46V32h8v14m10 0V20h8v26m10 0V10h8v36m10 0V26h8v20m10 0V16h8v30m10 0V28h8v18m10 0V12h8v34" />',
  delta: '<line class="preview-mark" x1="4" y1="26" x2="112" y2="26" /><path d="M12 26V14h8v12m10 0V18h8v8m10 0V38h8V26m10 0V42h8V26m10 0V16h8v10m10 0V10h8v16" />',
  smc: '<polyline points="6,40 26,20 44,32 68,12 88,24 108,8" /><line class="preview-mark" stroke-dasharray="4 2" x1="26" y1="20" x2="80" y2="20" /><rect class="preview-alt" x="44" y="30" width="32" height="7" />',
  candles: '<g><path d="M16 12v31m16-24v30m18-35v27m18-20v30m18-32v34m17-26v19" /><rect x="12" y="21" width="8" height="13"/><rect x="28" y="25" width="8" height="11"/><rect x="46" y="18" width="8" height="14"/><rect x="64" y="23" width="8" height="12"/><rect x="82" y="16" width="8" height="14"/><rect x="99" y="24" width="8" height="10"/></g>',
  match: '<polyline points="4,38 16,27 28,34 40,17 52,22 64,11 76,18 88,9 106,15" /><polyline class="preview-alt" points="4,42 16,34 28,29 40,22 52,25 64,15 76,19 88,11 106,13" />',
  replay: '<polyline points="4,14 18,16 31,18 43,20 54,40 65,34 76,42 88,26 98,19 108,14" /><line class="preview-mark" x1="52" y1="8" x2="52" y2="47"/><line class="preview-mark" x1="86" y1="8" x2="86" y2="47"/>',
  surface: '<path d="M8 40 31 29 54 34 78 19 105 27M8 30 31 20 54 25 78 11 105 18M8 20 31 12 54 16 78 5 105 10"/><path class="preview-alt" d="M8 20v20m23-28v17m23-13v18m24-29v25m27-17v17" />',
  bars: '<path d="M10 44V30h10v14m12 0V20h10v24m12 0V12h10v32m12 0V24h10v20m12 0V7h10v37" />',
  flow: '<path d="M7 39h20V17h20v14h20V24h20v12h17"/><path class="preview-alt" d="M27 17h20m20 14h20m20 5h17"/>',
  code: '<path d="M36 16 L20 26 L36 36 M80 16 L96 26 L80 36 M64 12 L52 40" />',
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
  if (id.includes("rsi") || id.includes("cci") || id.includes("cmo") || id.includes("roc") || id.includes("momentum") || id.includes("trix") || id.includes("tsi") || id.includes("kst") || id.includes("dpo") || id.includes("bop")) return "rsi";
  if (id.includes("adx") || id.includes("aroon") || id.includes("vortex") || id.includes("regression") || id.includes("mass")) return "adx";
  if (id.includes("bollinger") || id.includes("keltner") || id.includes("donchian") || id.includes("starc") || id.includes("envelope")) return "channel";
  if (id.includes("atr") || id.includes("true-range") || id.includes("volatility") || id.includes("ulcer")) return "atr";
  if (id.includes("delta") || id.includes("cvd") || id.includes("cmf") || id.includes("chaikin")) return "delta";
  if (id.includes("vwap") || id.includes("sma") || id.includes("ema") || id.includes("wma") || id.includes("hma") || id.includes("kama") || id.includes("alma") || id.includes("rma") || id.includes("t3")) return "ema";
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
    if (askButton) askButton.hidden = typeof onAsk !== "function";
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
