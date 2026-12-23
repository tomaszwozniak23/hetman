const ROUTES = [
  ["Akcje", "stocks.html"], ["ETF", "etf.html"],
  ["Portfel / Backtesting", "portfolio.html"], ["Wykresy", "charts.html"],
  ["Makro & Statystyka", "macro_lab.html"], ["Harmonogram", "calendar.html"],
  ["Opcje & Pochodne", "options.html"], ["Forum", "forum.html"], ["Szkolenia", "training.html"], ["Kurs Maklerski", "broker_course.html"], ["Kurs QUANT", "quant_course.html"],
];
const normalize = (text) => String(text || "").toLocaleLowerCase("pl-PL")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").trim();

export function parseCommand(query, instruments = []) {
  const text = normalize(query);
  if (!text) return ROUTES.map(([label, href]) => ({ label, href, kind: "Moduł" }));
  const parts = text.split(/\s+/);
  const action = parts.length > 1 ? parts.at(-1) : "";
  const symbol = parts.slice(0, -1).join(" ");
  const instrument = instruments.find((item) => normalize(item.ticker) === symbol);
  if (instrument && ["rsi", "wykres", "dcf", "news", "forum", "kalendarz", "opcje"].includes(action)) {
    const ticker = encodeURIComponent(instrument.ticker);
    let href;
    if (action === "rsi" || action === "wykres") href = `charts.html?symbol=${ticker}${action === "rsi" ? "&indicator=RSI" : ""}`;
    else if (action === "dcf") href = instrument.kind === "etf" ? `etf.html?symbol=${ticker}` : `stocks.html?symbol=${ticker}`;
    else if (action === "news" || action === "forum") href = `forum.html?ticker=${ticker}`;
    else if (action === "opcje") href = `options.html?symbol=${ticker}`;
    else href = `calendar.html?symbol=${ticker}`;
    return [{ label: `${instrument.ticker} · ${action.toUpperCase()}`, href, kind: "Komenda" }];
  }
  const routes = ROUTES.filter(([label]) => normalize(label).includes(text))
    .map(([label, href]) => ({ label, href, kind: "Moduł" }));
  const found = instruments.filter((item) => normalize(`${item.ticker} ${item.name || ""}`).includes(text))
    .sort((a, b) => Number(normalize(b.ticker) === text) - Number(normalize(a.ticker) === text))
    .slice(0, 15).map((item) => ({
      label: `${item.ticker} · ${item.name || ""}`,
      href: `${item.kind === "etf" ? "etf" : "stocks"}.html?symbol=${encodeURIComponent(item.ticker)}`,
      kind: item.kind === "etf" ? "ETF" : "Spółka GPW",
    }));
  return [...routes, ...found];
}

export function mountCommandPalette(header) {
  if (!header || document.getElementById("command-palette")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "command-trigger";
  button.textContent = "Szukaj / Komendy · Ctrl+K";
  button.setAttribute("aria-label", "Otwórz wyszukiwarkę komend");
  header.append(button);
  const dialog = document.createElement("dialog");
  dialog.id = "command-palette";
  dialog.className = "command-palette";
  dialog.setAttribute("aria-label", "Wyszukiwarka komend");
  dialog.innerHTML = `<div class="command-head"><span>⌕</span><input id="command-input" type="search" autocomplete="off" placeholder="Szukaj modułu, spółki lub wpisz PKO RSI…" aria-label="Szukaj komend" /><kbd>ESC</kbd></div><div id="command-status" role="status"></div><div id="command-results" role="listbox" aria-label="Wyniki"></div><div class="command-footer">↑ ↓ wybór &nbsp; · &nbsp; Enter otwiera &nbsp; · &nbsp; Esc zamyka</div>`;
  document.body.append(dialog);
  const input = dialog.querySelector("#command-input");
  const results = dialog.querySelector("#command-results");
  const status = dialog.querySelector("#command-status");
  let instruments = [];
  let loadPromise;
  let selected = 0;
  let matches = [];

  function render() {
    matches = parseCommand(input.value, instruments);
    selected = Math.min(selected, Math.max(0, matches.length - 1));
    results.replaceChildren();
    matches.forEach((item, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "command-result";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === selected));
      const label = document.createElement("span");
      label.textContent = item.label;
      const kind = document.createElement("small");
      kind.textContent = item.kind;
      option.append(label, kind);
      option.addEventListener("click", () => { location.href = item.href; });
      results.append(option);
    });
    if (!matches.length) results.textContent = "Brak wyników.";
  }
  async function open() {
    if (dialog.open) return;
    dialog.showModal();
    input.value = "";
    selected = 0;
    render();
    input.focus();
    if (!loadPromise) {
      status.textContent = "Ładowanie instrumentów…";
      loadPromise = Promise.all(["stocks", "etf"].map(async (name) => {
        const response = await fetch(`data/${name}_bundle.json`);
        if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
        const bundle = await response.json();
        return (name === "stocks" ? bundle.companies : bundle.etfs).map((item) => ({ ...item, kind: name }));
      })).then((lists) => { instruments = lists.flat(); status.textContent = ""; render(); })
        .catch((error) => { status.textContent = `Nie można wczytać instrumentów: ${error.message}`; loadPromise = null; });
    }
    await loadPromise;
  }
  button.addEventListener("click", open);
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open();
    }
  });
  input.addEventListener("input", () => { selected = 0; render(); });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (matches.length) selected = (selected + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      render();
      results.children[selected]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && matches[selected]) {
      event.preventDefault();
      location.href = matches[selected].href;
    }
  });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => button.focus());
}
