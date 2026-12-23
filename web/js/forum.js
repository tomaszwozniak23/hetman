const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

const controls = {
  search: $("#news-search"),
  category: $("#category-filter"),
  source: $("#source-filter"),
  index: $("#index-filter"),
  company: $("#company-filter"),
  sort: $("#news-sort"),
};
let items = [];
let companies = new Map();
let newsSources = [];

function formatDate(value) {
  if (!value) return "Brak zweryfikowanej daty";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Brak zweryfikowanej daty";
  return new Intl.DateTimeFormat("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function setCompany(ticker) {
  controls.company.value = ticker;
  renderFeed();
}

function renderCompany(company, ticker) {
  if (!company) {
    return `<button type="button" class="news-company-button" data-company="${escapeHtml(ticker)}">
      <span class="news-company-avatar">${escapeHtml(String(ticker).slice(0, 2))}</span>
      <span><strong>${escapeHtml(ticker)}</strong><small>Spółka GPW</small></span>
    </button>`;
  }
  const initials = String(company.ticker || ticker).slice(0, 2).toUpperCase();
  const logo = company.logo_url
    ? `<img src="${escapeHtml(company.logo_url)}" alt="" loading="lazy" onerror="this.remove()" />`
    : "";
  return `<button type="button" class="news-company-button" data-company="${escapeHtml(ticker)}">
    <span class="news-company-avatar">${logo}<span>${escapeHtml(initials)}</span></span>
    <span><strong>${escapeHtml(company.ticker || ticker)}</strong><small>${escapeHtml(company.name || "Spółka GPW")} · ${escapeHtml(company.index_group || "GPW")}</small></span>
  </button>`;
}

function renderItem(item) {
  const matched = (item.tickers || []).slice(0, 3);
  const companyCards = matched.length
    ? matched.map((ticker) => {
      const company = companies.get(ticker);
      return `<div class="news-company">${renderCompany(company, ticker)}
        <a class="news-company-link" href="stocks.html?symbol=${encodeURIComponent(ticker)}">Karta spółki →</a>
      </div>`;
    }).join("")
    : `<div class="news-company news-company-unmatched"><span class="news-index-label">${escapeHtml((item.index_tags || []).join(" · ") || "Rynek GPW")}</span><small>Nie przypisano konkretnej spółki</small></div>`;
  const categoryLabel = { news: "News", analysis: "Analiza", fundamental: "Fundamentalna", technical: "Techniczna", espi: "ESPI" }[item.category] || "Wpis";
  const summary = item.summary
    ? `<p class="news-summary">${escapeHtml(item.summary)}</p>`
    : "";
  const indexTags = (item.index_tags || []).map((tag) => `<span class="news-tag">${escapeHtml(tag)}</span>`).join("");
  return `<article class="news-card">
    <div class="news-thumbnail is-${escapeHtml(item.category)}"><span>${escapeHtml((item.source || "GPW").slice(0, 3).toUpperCase())}</span>${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}</div>
    <div class="news-card-copy">
      <div class="news-meta">
        <span class="news-category is-${escapeHtml(item.category)}">${categoryLabel}</span>
        <span>${escapeHtml(item.source || "Źródło niepodane")}</span>
        <time datetime="${escapeHtml(item.published_at || "")}">${escapeHtml(formatDate(item.published_at))}</time>
        ${indexTags}
      </div>
      <h2><a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a></h2>
      ${summary}
    </div>
    <aside class="news-card-companies" aria-label="Powiązane spółki">${companyCards}</aside>
  </article>`;
}

function renderFeed() {
  const query = controls.search.value.trim().toLocaleLowerCase("pl-PL");
  const category = controls.category.value;
  const source = controls.source.value;
  const index = controls.index.value;
  const ticker = controls.company.value;
  const sortBySource = controls.sort.value === "source";
  const filtered = items.filter((item) => {
    const text = `${item.title || ""} ${item.summary || ""} ${item.source || ""} ${(item.tickers || []).join(" ")}`.toLocaleLowerCase("pl-PL");
    return (!query || text.includes(query))
      && (!category || item.category === category)
      && (!source || item.source === source)
      && (!index || (item.index_tags || []).includes(index))
      && (!ticker || (item.tickers || []).includes(ticker));
  });
  filtered.sort((left, right) => {
    if (sortBySource) return String(left.source || "").localeCompare(String(right.source || ""), "pl");
    return String(right.published_at || "").localeCompare(String(left.published_at || ""));
  });
  $("#news-feed").innerHTML = filtered.map(renderItem).join("");
  const state = $("#forum-state");
  state.textContent = filtered.length
    ? `Wyświetlono ${filtered.length} z ${items.length} wpisów.`
    : "Brak wpisów pasujących do wybranych filtrów.";
  state.classList.toggle("is-empty", filtered.length === 0);
}

function renderPopularCompanies() {
  const counts = new Map();
  items.forEach((item) => (item.tickers || []).forEach((ticker) => counts.set(ticker, (counts.get(ticker) || 0) + 1)));
  const popular = [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 12);
  $("#forum-company-chips").innerHTML = `<span class="forum-chips-label">Najczęściej tagowane</span>${popular.map(([ticker, count]) =>
    `<button class="forum-company-chip" type="button" data-company="${escapeHtml(ticker)}">${escapeHtml(ticker)} <small>${count}</small></button>`,
  ).join("")}`;
}

function renderSourceStatus() {
  const good = newsSources.filter((source) => source.status === "ok").length;
  const errors = newsSources.filter((source) => source.status === "error");
  const unavailable = newsSources.filter((source) => source.status === "unavailable");
  const details = errors.map((source) => `${source.source}${source.query ? ` (${source.query})` : ""}: ${source.error || "błąd pobierania"}`);
  $("#forum-feed-meta").innerHTML = `<span>${items.length} wpisów</span><span>${good} źródeł dostępnych</span>${unavailable.length ? `<span>${unavailable.length} źródło niedostępne</span>` : ""}${details.length ? `<details><summary>${errors.length} źródeł z błędem</summary><ul>${details.map((detail) => `<li>${escapeHtml(detail)}</li>`).join("")}</ul></details>` : ""}`;
}

async function initForum() {
  try {
    const [newsResponse, stocksResponse] = await Promise.all([
      fetch("data/news_bundle.json"),
      fetch("data/stocks_bundle.json"),
    ]);
    if (!newsResponse.ok) throw new Error(`Pakiet wiadomości: HTTP ${newsResponse.status}`);
    if (!stocksResponse.ok) throw new Error(`Pakiet spółek: HTTP ${stocksResponse.status}`);
    const [news, stocks] = await Promise.all([newsResponse.json(), stocksResponse.json()]);
    items = Array.isArray(news.items) ? news.items : [];
    newsSources = Array.isArray(news.sources) ? news.sources : [];
    [...new Set(items.map((item) => item.source).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl")).forEach((source) => {
      const option = document.createElement("option");
      option.value = source;
      option.textContent = source;
      controls.source.append(option);
    });
    const merged = [...(news.companies || []), ...(stocks.companies || [])];
    merged.forEach((company) => {
      if (company.ticker) companies.set(company.ticker, { ...companies.get(company.ticker), ...company });
    });
    [...companies.values()].sort((left, right) => left.ticker.localeCompare(right.ticker)).forEach((company) => {
      const option = document.createElement("option");
      option.value = company.ticker;
      option.textContent = `${company.ticker} · ${company.name || "Spółka GPW"}`;
      controls.company.append(option);
    });
    const requestedTicker = new URLSearchParams(location.search).get("ticker");
    if (requestedTicker && companies.has(requestedTicker.toUpperCase())) controls.company.value = requestedTicker.toUpperCase();
    renderSourceStatus();
    renderPopularCompanies();
    renderFeed();
  } catch (error) {
    $("#forum-state").textContent = `Nie udało się załadować danych Forum: ${error.message}. Uruchom eksport modułem modules.news.fetch_gpw_news.`;
    $("#forum-state").classList.add("is-error");
    console.error(error);
  }
}

Object.values(controls).forEach((control) => control.addEventListener("input", renderFeed));
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-company]");
  if (button) setCompany(button.dataset.company);
});
$("#forum-clear").addEventListener("click", () => {
  controls.search.value = "";
  controls.category.value = "";
  controls.source.value = "";
  controls.index.value = "";
  controls.company.value = "";
  controls.sort.value = "date";
  renderFeed();
});
initForum();
