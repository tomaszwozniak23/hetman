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
  candles: '<g><path d="M16 12v31m16-24v30m18-35v27m18-20v30m18-32v34m17-26v19" /><rect x="12" y="21" width="8" height="13"/><rect x="28" y="25" width="8" height="11"/><rect x="46" y="18" width="8" height="14"/><rect x="64" y="23" width="8" height="12"/><rect x="82" y="16" width="8" height="14"/><rect x="99" y="24" width="8" height="10"/></g>',
  match: '<polyline points="4,38 16,27 28,34 40,17 52,22 64,11 76,18 88,9 106,15" /><polyline class="preview-alt" points="4,42 16,34 28,29 40,22 52,25 64,15 76,19 88,11 106,13" />',
  replay: '<polyline points="4,14 18,16 31,18 43,20 54,40 65,34 76,42 88,26 98,19 108,14" /><line class="preview-mark" x1="52" y1="8" x2="52" y2="47"/><line class="preview-mark" x1="86" y1="8" x2="86" y2="47"/>',
  surface: '<path d="M8 40 31 29 54 34 78 19 105 27M8 30 31 20 54 25 78 11 105 18M8 20 31 12 54 16 78 5 105 10"/><path class="preview-alt" d="M8 20v20m23-28v17m23-13v18m24-29v25m27-17v17" />',
  bars: '<path d="M10 44V30h10v14m12 0V20h10v24m12 0V12h10v32m12 0V24h10v20m12 0V7h10v37" />',
  flow: '<path d="M7 39h20V17h20v14h20V24h20v12h17"/><path class="preview-alt" d="M27 17h20m20 14h20m20 5h17"/>',
};

function previewSvg(kind, large = false) {
  if (typeof kind === "string" && kind.includes("<svg")) return kind.replace("<svg", `<svg class="analysis-library-preview ${large ? "is-large" : ""}"`).replace('viewBox="0 0 116 52"', 'viewBox="0 0 116 52"');
  const art = PREVIEW_ART[kind] || PREVIEW_ART.line;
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
  let selectedCategory = defaultCategory || items[0]?.category || "";
  let selectedItem = items[0] || null;
  let favorites = new Set();
  try {
    const stored = JSON.parse(localStorage.getItem(favoriteStorageKey) || "[]");
    if (!Array.isArray(stored) || stored.some((value) => typeof value !== "string")) {
      throw new Error("Nieprawidłowy format listy ulubionych.");
    }
    favorites = new Set(stored);
  } catch (error) {
    status.textContent = `Nie można odczytać ulubionych: ${error.message}`;
  }

  const visibleItems = () => {
    const query = search.value.trim().toLocaleLowerCase("pl-PL");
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
    const families = [...new Set(items.filter((item) => item.kind !== "preset").map((item) => item.category))];
    const special = SPECIAL_CATEGORIES.map(([id, defaultLabel]) => {
      const label = id === "formulas" ? formulaLabel : defaultLabel;
      const count = id === "favorites" ? favorites.size
        : id === "formulas" ? items.filter((item) => item.kind === "formula").length
          : id === "discover" ? items.filter((item) => item.isNew).length
            : items.filter((item) => item.kind === "preset").length;
      return { id, label, count };
    });
    const familyRows = families.map((family) => ({ id: family, label: family, count: items.filter((item) => item.kind !== "preset" && item.category === family).length }));
    categoryRoot.innerHTML = [...special, ...familyRows].map((row) => `
      <button type="button" class="analysis-library-category ${selectedCategory === row.id ? "is-active" : ""}" data-library-category="${escapeHtml(row.id)}">
        <span>${escapeHtml(row.label)}</span><small>${row.count}</small>
      </button>`).join("");
  };

  const renderCards = () => {
    const filtered = visibleItems();
    cardsRoot.innerHTML = filtered.length ? filtered.map((item) => `
      <article class="analysis-library-card ${selectedItem?.id === item.id ? "is-selected" : ""}">
        <button type="button" class="analysis-library-select" data-library-select="${escapeHtml(item.id)}" aria-pressed="${selectedItem?.id === item.id}">
          ${previewSvg(item.preview)}
          <strong>${escapeHtml(item.title)}</strong>
          <small>${escapeHtml(item.category)}${item.isNew ? " · Nowość" : ""}${item.disabled ? " · Niedostępne" : ""}</small>
        </button>
        <button type="button" class="analysis-library-star" data-library-star="${escapeHtml(item.id)}" aria-label="${favorites.has(item.id) ? "Usuń z ulubionych" : "Dodaj do ulubionych"}">${favorites.has(item.id) ? "★" : "☆"}</button>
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
      favoriteButton.disabled = true;
      if (askButton) askButton.hidden = true;
      return;
    }
    title.textContent = selectedItem.title;
    category.textContent = selectedItem.category;
    description.textContent = selectedItem.description;
    preview.innerHTML = previewSvg(selectedItem.preview, true);
    params.innerHTML = (selectedItem.parameters || []).map((parameter) => `
      <label class="analysis-library-param">${escapeHtml(parameter.label)}
        ${parameter.options
    ? `<select data-library-param="${escapeHtml(parameter.name)}">${parameter.options.map(([value, label]) => `<option value="${escapeHtml(value)}" ${value === parameter.value ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select>`
    : `<input type="${parameter.type || "number"}" data-library-param="${escapeHtml(parameter.name)}"
          value="${escapeHtml(parameter.value ?? "")}" ${parameter.min == null ? "" : `min="${escapeHtml(parameter.min)}"`} ${parameter.max == null ? "" : `max="${escapeHtml(parameter.max)}"`} ${parameter.step == null ? "" : `step="${escapeHtml(parameter.step)}"`} />`}
      </label>`).join("") || '<small class="analysis-library-param-note">To narzędzie nie ma parametrów do zmiany.</small>';
    addButton.disabled = Boolean(selectedItem.disabled);
    addButton.title = selectedItem.disabled ? "Ta analiza nie jest dostępna w bieżącym pakiecie." : "";
    favoriteButton.disabled = false;
    favoriteButton.textContent = favorites.has(selectedItem.id) ? "★ Ulubione" : "☆ Ulubione";
    if (askButton) askButton.hidden = typeof onAsk !== "function";
  };

  const selectItem = (item) => {
    selectedItem = item;
    renderCards();
    renderDetails();
    onSelect(item);
  };
  const toggleFavorite = (id) => {
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id); else next.add(id);
    try {
      localStorage.setItem(favoriteStorageKey, JSON.stringify([...next]));
      favorites = next;
      status.textContent = "";
      renderNavigation();
      renderCards();
      renderDetails();
    } catch (error) {
      status.textContent = `Nie można zapisać ulubionych: ${error.message}`;
    }
  };

  categoryRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-library-category]");
    if (!button) return;
    selectedCategory = button.dataset.libraryCategory;
    search.value = "";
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
  search.addEventListener("input", renderCards);
  addButton.addEventListener("click", () => {
    if (!selectedItem) return;
    const values = Object.fromEntries([...params.querySelectorAll("[data-library-param]")].map((input) => [input.dataset.libraryParam, input.value]));
    onAdd(selectedItem, values);
  });
  favoriteButton.addEventListener("click", () => {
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
    refresh: () => { renderNavigation(); renderCards(); renderDetails(); },
    select: (id) => {
      const item = items.find((row) => row.id === id);
      if (item) {
        selectedCategory = item.category;
        renderNavigation();
        selectItem(item);
      }
    },
  };
}
