import { portfolioStore } from "./portfolio_store.js";

const STORAGE_KEY = "hetman.calendar.v1";
const CATEGORIES = ["Decyzja RPP / Fed", "Odczyt CPI / Makro", "Wygasanie / Trzy Wiedźmy", "Dni bez sesji GPW", "Wyniki spółki", "Dywidenda", "Walne / WZA", "Wykup obligacji", "Własne"];
const LEVELS = ["Wysoka", "Średnia", "Niska"];
const REMINDERS = ["none", "planned", "done"];
const CATEGORY_TONES = {
  "Decyzja RPP / Fed": "cat-bank",
  "Odczyt CPI / Makro": "cat-macro",
  "Wygasanie / Trzy Wiedźmy": "cat-witch",
  "Dni bez sesji GPW": "cat-gpw",
  "Wyniki spółki": "cat-earnings",
  "Dywidenda": "cat-div",
  "Walne / WZA": "cat-wza",
  "Wykup obligacji": "cat-bond",
  "Wiadomości / ESPI": "cat-espi",
  "Własne": "cat-user",
};
const catTone = (category) => CATEGORY_TONES[category] || "cat-user";
const addDaysIso = (baseIso, days) => {
  const d = new Date(`${baseIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const formatCountdown = (targetMs, nowMs) => {
  const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  const pad = (v) => String(v).padStart(2, "0");
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s` : `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
};
const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const safeUrl = (value) => {
  if (!value) return "";
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : ""; } catch { return ""; }
};
const icsEscape = (value) => String(value ?? "").replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");

function foldIcs(line) {
  const encoder = new TextEncoder();
  const result = [];
  let part = "";
  for (const char of line) {
    if (encoder.encode(part + char).length > 75) { result.push(part); part = " "; }
    part += char;
  }
  result.push(part);
  return result.join("\r\n");
}

export function createIcs(events, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HETMAN//Kalendarz//PL", "CALSCALE:GREGORIAN"];
  for (const event of events) {
    if (!validDate(event.date)) throw new Error(`Nieprawidłowa data wydarzenia: ${event.date}`);
    if (event.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event.time)) throw new Error("Nieprawidłowa godzina wydarzenia.");
    const day = event.date.replace(/-/g, "");
    const uid = String(event.id || `${day}-${event.title}`).replace(/[^a-zA-Z0-9._-]/g, "_");
    const description = [event.note, event.source, event.ticker ? `Ticker: ${event.ticker}` : ""].filter(Boolean).join("\n");
    lines.push("BEGIN:VEVENT", `UID:${uid}@hetman.local`, `DTSTAMP:${stamp}`);
    lines.push(event.time ? `DTSTART:${day}T${event.time.replace(":", "")}00` : `DTSTART;VALUE=DATE:${day}`);
    lines.push(`SUMMARY:${icsEscape(event.title)}`);
    if (description) lines.push(`DESCRIPTION:${icsEscape(description)}`);
    if (safeUrl(event.url)) lines.push(`URL:${safeUrl(event.url)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcs).join("\r\n") + "\r\n";
}

export function verifiedBondEvents(bonds, portfolio) {
  return bonds.filter((item) => item.maturity_date_verified === true && validDate(item.maturity_date) && portfolio.has(item.ticker))
    .map((item) => ({ id: `bond-${item.ticker}-${item.maturity_date}`, date: item.maturity_date, title: `Wykup ${item.ticker}`, ticker: item.ticker, category: "Wykup obligacji", importance: "", source: item.source_name || "Catalyst", url: item.source_url || "", origin: "bond" }));
}

function validateUserEvent(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id || raw.id.length > 200
      || typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 200
      || !validDate(raw.date) || (raw.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time))
      || !CATEGORIES.includes(raw.category) || !LEVELS.includes(raw.importance)
      || !REMINDERS.includes(raw.reminder) || typeof raw.completed !== "boolean"
      || typeof raw.ticker !== "string" || raw.ticker.length > 30
      || typeof raw.note !== "string" || raw.note.length > 4000
      || typeof raw.url !== "string" || (raw.url && !safeUrl(raw.url))) {
    throw new Error("Nieprawidłowy format wydarzenia w formularzu lub kopii JSON.");
  }
  return {
    id: raw.id, title: raw.title.trim(), date: raw.date, time: raw.time || "",
    category: raw.category, importance: raw.importance, reminder: raw.reminder,
    completed: raw.completed, ticker: raw.ticker.trim().toUpperCase(), note: raw.note,
    url: safeUrl(raw.url), source: "Wpis użytkownika", origin: "user",
  };
}

function initCalendar() {
  const now = new Date();
  const state = { month: new Date(now.getFullYear(), now.getMonth(), 1), view: "month", category: "", symbol: "", user: [], auto: [], tracked: new Set(), portfolio: new Set(), stocks: [], etfs: [], tvLoaded: false };
  const status = (message, error = false) => { $("#calendar-status").textContent = message; $("#calendar-status").classList.toggle("is-error", error); };
  const readStored = () => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const data = JSON.parse(raw);
    if (data.version !== 1 || !Array.isArray(data.events)) throw new Error("Nieobsługiwany format kalendarza w localStorage.");
    const records = data.events.map(validateUserEvent);
    if (new Set(records.map((item) => item.id)).size !== records.length) throw new Error("Powtórzone identyfikatory wydarzeń w localStorage.");
    return records;
  };
  const save = (items) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, events: items }));
    state.user = items;
  };
  const download = (name, data, type) => {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const sourceUrl = (url) => safeUrl(url);
  const filtered = () => {
    const text = $("#cal-search").value.toLocaleLowerCase("pl-PL").trim();
    const importance = $("#cal-importance").value;
    const range = $("#cal-range").value;
    const today = localDate();
    const month = `${state.month.getFullYear()}-${String(state.month.getMonth() + 1).padStart(2, "0")}`;
    return [...state.user, ...state.auto].filter((event) => {
      const tickerList = event.tickers || (event.ticker ? [event.ticker] : []);
      return (!text || `${event.date} ${event.title} ${event.ticker || ""} ${tickerList.join(" ")} ${event.note || ""} ${event.source}`.toLocaleLowerCase("pl-PL").includes(text))
        && (!state.symbol || tickerList.includes(state.symbol))
        && (event.origin !== "filing" || state.tracked.has(event.ticker) || event.ticker === state.symbol)
        && (!state.category || event.category === state.category)
        && (!importance || event.importance === importance)
        && (!$("#cal-portfolio").checked || tickerList.some((ticker) => state.tracked.has(ticker)))
        && (range === "all" || (range === "upcoming" && event.date >= today) || (range === "week" && event.date >= today && event.date <= addDaysIso(today, 7)) || (range === "next30" && event.date >= today && event.date <= addDaysIso(today, 30)) || (range === "history" && event.date < today) || (range === "month" && event.date.startsWith(month)));
    }).sort((a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || "") || a.title.localeCompare(b.title, "pl"));
  };
  let heroTimer = null;

  const eventTargetMs = (event) => {
    const timePart = event.time && /^\d{2}:\d{2}$/.test(event.time) ? `${event.time}:00` : "09:00:00";
    return Date.parse(`${event.date}T${timePart}`);
  };

  function renderHeroCountdown() {
    const host = $("#cal-hero-countdown");
    if (!host) return;
    const today = localDate();
    const nowMs = Date.now();
    const allUpcoming = [...state.user, ...state.auto]
      .filter((e) => !e.completed && e.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "23:59").localeCompare(b.time || "23:59"));

    const nextHigh = allUpcoming.find((e) => e.importance === "Wysoka") || allUpcoming[0];
    const nextBank = allUpcoming.find((e) => e.category === "Decyzja RPP / Fed");
    const nextWitch = allUpcoming.find((e) => e.category === "Wygasanie / Trzy Wiedźmy");
    const nextGpw = allUpcoming.find((e) => e.category === "Dni bez sesji GPW");

    const daysLabel = (ev) => {
      if (!ev) return "—";
      const d = Math.round((Date.parse(`${ev.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
      if (d <= 0) return "DZIŚ";
      if (d === 1) return "JUTRO";
      return `za ${d} dni`;
    };

    const card = (eyebrow, ev, cls, live = false) => {
      if (!ev) {
        return `<article class="cal-hero-card ${cls}">
          <span class="cal-hero-eyebrow">${eyebrow}</span>
          <strong class="cal-hero-timer">—</strong>
          <p class="cal-hero-title">Brak zaplanowanych wpisów</p>
        </article>`;
      }
      const timerTxt = live ? formatCountdown(eventTargetMs(ev), nowMs) : daysLabel(ev);
      return `<article class="cal-hero-card ${cls} ${catTone(ev.category)}" data-hero-date="${escapeHtml(ev.date)}">
        <div class="cal-hero-top">
          <span class="cal-hero-eyebrow">${eyebrow}</span>
          <span class="cal-hero-date">${escapeHtml(ev.date)}${ev.time ? ` · ${escapeHtml(ev.time)}` : ""}</span>
        </div>
        <strong class="cal-hero-timer" ${live ? `data-countdown-ms="${eventTargetMs(ev)}"` : ""}>${escapeHtml(timerTxt)}</strong>
        <p class="cal-hero-title">${escapeHtml(ev.title)}</p>
        <small class="cal-hero-meta">${escapeHtml(ev.category)}${ev.importance ? ` · ${escapeHtml(ev.importance)}` : ""}</small>
      </article>`;
    };

    host.innerHTML = [
      card("NAJBLIŻSZY KLUCZOWY TERMIN", nextHigh, "is-primary", true),
      card("BANKI CENTRALNE · RPP / FED / EBC", nextBank, "", false),
      card("GPW · TRZY WIEDŹMY (FW20 / OW20)", nextWitch, "", false),
      card("GPW · SESJE I ROZLICZENIA D+2", nextGpw, "", false),
    ].join("");

    if (heroTimer) clearInterval(heroTimer);
    const liveEl = host.querySelector("[data-countdown-ms]");
    if (liveEl) {
      const targetMs = Number(liveEl.dataset.countdownMs);
      heroTimer = setInterval(() => {
        if (!document.body.contains(liveEl)) { clearInterval(heroTimer); return; }
        liveEl.textContent = formatCountdown(targetMs, Date.now());
      }, 1000);
    }
  }

  const eventHtml = (event) => {
    const source = sourceUrl(event.url);
    const tickerList = event.tickers || (event.ticker ? [event.ticker] : []);
    const inPortfolio = tickerList.some((tk) => state.tracked.has(tk));
    const tone = catTone(event.category);
    const actions = event.origin === "user"
      ? `<button type="button" data-edit="${escapeHtml(event.id)}">Edytuj</button><button type="button" data-complete="${escapeHtml(event.id)}">${event.completed ? "Przywróć" : "Zrobione"}</button><button type="button" data-delete="${escapeHtml(event.id)}">Usuń</button>`
      : "";
    const impBadge = event.importance
      ? `<span class="cal-imp imp-${event.importance === "Wysoka" ? "high" : event.importance === "Średnia" ? "med" : "low"}">${escapeHtml(event.importance)}</span>`
      : "";
    const portBadge = inPortfolio ? '<span class="cal-port-badge">PORTFEL</span>' : "";
    const tickerTag = event.ticker ? `<span class="cal-ticker-pill">${escapeHtml(event.ticker)}</span>` : "";
    const provenance = event.source_status
      ? ` · ${event.source_status === "online" ? "online" : event.source_status === "verified_schedule" || event.source_status === "verified_fallback" ? "oficjalny harmonogram" : event.source_status === "deterministic" ? "regulamin GPW" : "pakiet lokalny"}`
      : "";
    return `<article class="cal-event ${tone} ${event.completed ? "is-completed" : ""} ${inPortfolio ? "is-portfolio" : ""}">
      <div class="cal-event-date">
        <strong>${escapeHtml(event.date)}</strong>
        ${event.time ? `<span>${escapeHtml(event.time)}</span>` : "<span>cały dzień</span>"}
      </div>
      <div class="cal-event-body">
        <div class="cal-event-meta">
          <span class="cal-cat-pill ${tone}">${escapeHtml(event.category)}</span>
          ${impBadge}${tickerTag}${portBadge}
        </div>
        <h3>${source ? `<a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(event.title)}</a>` : escapeHtml(event.title)}</h3>
        ${event.note ? `<p class="cal-event-note">${escapeHtml(event.note)}</p>` : ""}
        <small class="cal-event-source">${escapeHtml(event.source || "")}${provenance}</small>
      </div>
      <div class="cal-event-actions">
        ${actions}
        <button type="button" data-ics="${escapeHtml(event.id)}" title="Pobierz do kalendarza (.ics)">.ics</button>
      </div>
    </article>`;
  };

  function render() {
    renderHeroCountdown();
    const events = filtered();

    // Policz ile wydarzen przypada na kazda kategorie w biezacym zakresie/wyszukiwaniu (bez filtra kategorii)
    const savedCat = state.category;
    state.category = "";
    const poolForCounts = filtered();
    state.category = savedCat;
    const catCounts = new Map();
    poolForCounts.forEach((ev) => catCounts.set(ev.category, (catCounts.get(ev.category) || 0) + 1));

    $("#cal-month-title").textContent = state.month.toLocaleDateString("pl-PL", { month: "long", year: "numeric" });
    document.querySelectorAll("[data-cal-view]").forEach((button) => button.classList.toggle("is-active", button.dataset.calView === state.view));
    $("#cal-month-nav").hidden = state.view !== "month" && $("#cal-range").value !== "month";

    const allCats = ["", ...CATEGORIES, "Wiadomości / ESPI"];
    $("#cal-categories").innerHTML = allCats.map((category) => {
      const cnt = category ? (catCounts.get(category) || 0) : poolForCounts.length;
      const active = state.category === category;
      const tone = category ? catTone(category) : "";
      return `<button type="button" class="${active ? "is-active" : ""} ${tone}" data-category="${escapeHtml(category)}">${escapeHtml(category || "Wszystkie")} <span class="cal-cat-count">${cnt}</span></button>`;
    }).join("");

    if (state.view === "month") {
      const first = new Date(state.month.getFullYear(), state.month.getMonth(), 1);
      const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
      // W siatce miesiaca pokazujemy wydarzenia z tego miesiaca z pominieciem ograniczenia "upcoming", zeby kalendarz nie byl pusty przy cofaniu miesiecy
      const monthEvents = [...state.user, ...state.auto].filter((ev) => {
        const tickerList = ev.tickers || (ev.ticker ? [ev.ticker] : []);
        const imp = $("#cal-importance").value;
        return (!state.symbol || tickerList.includes(state.symbol))
          && (ev.origin !== "filing" || state.tracked.has(ev.ticker) || ev.ticker === state.symbol)
          && (!state.category || ev.category === state.category)
          && (!imp || ev.importance === imp)
          && (!$("#cal-portfolio").checked || tickerList.some((tk) => state.tracked.has(tk)));
      });
      const groups = new Map();
      monthEvents.forEach((event) => { if (!groups.has(event.date)) groups.set(event.date, []); groups.get(event.date).push(event); });

      let html = `<div class="cal-month">${["PN", "WT", "ŚR", "CZ", "PT", "SB", "ND"].map((day) => `<div class="cal-weekday">${day}</div>`).join("")}`;
      const todayIso = localDate();
      for (let i = 0; i < 42; i += 1) {
        const day = new Date(start); day.setDate(start.getDate() + i);
        const date = localDate(day), daily = groups.get(date) || [];
        const isHoliday = daily.some((e) => e.category === "Dni bez sesji GPW" && e.title.includes("dzień bez sesji"));
        const chips = daily.slice(0, 3).map((ev) => `<button type="button" class="cal-day-pill ${catTone(ev.category)}" data-day="${date}" title="${escapeHtml(ev.title)}">${escapeHtml(ev.title)}</button>`).join("");
        const more = daily.length > 3 ? `<button type="button" class="cal-day-more" data-day="${date}">+${daily.length - 3} więcej</button>` : "";
        html += `<div class="cal-day ${day.getMonth() !== first.getMonth() ? "is-outside" : ""} ${date === todayIso ? "is-today" : ""} ${isHoliday ? "is-holiday" : ""}">
          <div class="cal-day-head"><span>${day.getDate()}</span>${isHoliday ? '<small class="cal-closed-dot" title="Dzień bez sesji GPW">GPW OFF</small>' : ""}</div>
          <div class="cal-day-items">${chips}${more}</div>
        </div>`;
      }
      $("#cal-content").innerHTML = html + "</div>";
      $("#cal-agenda").hidden = false;
      $("#cal-agenda-count").textContent = `${events.length} wydarzeń`;
      $("#cal-agenda-content").innerHTML = events.length
        ? `<div class="cal-list">${events.map(eventHtml).join("")}</div>`
        : '<div class="cal-empty">Brak wydarzeń dla wybranych filtrów.</div>';
    } else {
      $("#cal-content").innerHTML = events.length
        ? `<div class="cal-${state.view}">${events.map(eventHtml).join("")}</div>`
        : '<div class="cal-empty">Brak wydarzeń dla wybranych filtrów.</div>';
      $("#cal-agenda").hidden = true;
    }

    const todayIso = localDate();
    const end30 = addDaysIso(todayIso, 30);
    const upcoming = [...state.user, ...state.auto]
      .filter((event) => !event.completed && event.date >= todayIso && event.date <= end30
        && (event.origin !== "filing" || state.tracked.has(event.ticker)))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "23:59").localeCompare(b.time || "23:59"));

    $("#cal-upcoming").innerHTML = upcoming.length ? upcoming.slice(0, 14).map((event) => {
      const days = Math.round((Date.parse(`${event.date}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
      const when = days === 0 ? "DZIŚ" : days === 1 ? "JUTRO" : `za ${days} dni`;
      return `<div class="cal-upcoming-item ${catTone(event.category)}">
        <div class="cal-up-top"><span>${escapeHtml(event.date)}${event.time ? ` · ${escapeHtml(event.time)}` : ""}</span><b>${when}</b></div>
        <strong>${escapeHtml(event.title)}</strong>
        <small>${escapeHtml(event.category)}</small>
      </div>`;
    }).join("") : '<div class="cal-empty">Brak wpisów na najbliższe 30 dni.</div>';
  }

  function edit(event) {
    $("#cal-dialog-title").textContent = event ? "Edytuj wydarzenie" : "Dodaj wydarzenie";
    $("#cal-form").reset();
    $("#cal-id").value = event?.id || "";
    $("#cal-title").value = event?.title || "";
    $("#cal-category").value = event?.category || "Własne";
    $("#cal-date").value = event?.date || localDate();
    $("#cal-time").value = event?.time || "";
    $("#cal-level").value = event?.importance || "Średnia";
    $("#cal-ticker").value = event?.ticker || "";
    $("#cal-note").value = event?.note || "";
    $("#cal-url").value = event?.url || "";
    $("#cal-reminder").value = event?.reminder || "none";
    $("#cal-dialog").showModal();
  }
  async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
  }
  async function loadSources() {
    const warnings = [];
    const sources = ["data/calendar_bundle.json", "data/stocks_bundle.json", "data/etf_bundle.json", "data/bonds_bundle.json", "data/news_bundle.json"];
    const loaded = await Promise.all(sources.map((url) => fetchJson(url).catch((error) => { warnings.push(error.message); return null; })));
    const [calendarBundle, stocks, etfs, bonds, news] = loaded;
    state.stocks = stocks?.companies || [];
    state.etfs = etfs?.etfs || [];
    const suggestions = [...state.stocks, ...state.etfs, ...(bonds?.catalyst?.bonds || [])];
    const tickerOptions = new Map(suggestions.filter((item) => item.ticker).map((item) => [item.ticker, item]));
    $("#cal-tickers").innerHTML = [...tickerOptions.values()].map((item) => `<option value="${escapeHtml(item.ticker)}">${escapeHtml(item.name || item.issuer || "")}</option>`).join("");
    try {
      await portfolioStore.initialize();
      const snapshot = portfolioStore.getState();
      const portfolio = portfolioStore.getActivePortfolio();
      state.portfolio = new Set((portfolio?.positions || []).map((item) => item.ticker));
      state.tracked = new Set([...state.portfolio, ...snapshot.favorites.map((item) => item.ticker)]);
    } catch (error) { warnings.push(`Portfel: ${error.message}`); }
    const today = localDate();
    const imported = (calendarBundle?.events || []).filter((item) => validDate(item.date)
      && !(item.origin === "filing" && item.date > today)).map((item) => ({
      ...item,
      ticker: String(item.ticker || "").toUpperCase(),
      tickers: Array.isArray(item.tickers) ? item.tickers.map((ticker) => String(ticker).toUpperCase()) : (item.ticker ? [String(item.ticker).toUpperCase()] : []),
      url: item.source_url || item.url || "",
      source: item.source || "lokalny pakiet kalendarza",
      origin: item.origin || "calendar_bundle",
    }));
    state.auto.push(...imported);
    if (!calendarBundle) {
      const stockTickers = state.stocks.filter((item) => state.tracked.has(item.ticker) || item.ticker === state.symbol);
      const details = await Promise.all(stockTickers.map(async (item) => {
        try { return await fetchJson(`data/${item.detail_file}`); }
        catch (error) { warnings.push(`${item.ticker}: ${error.message}`); return null; }
      }));
      for (const detail of details.filter(Boolean)) {
        const seen = new Set();
        for (const row of Object.values(detail.fundamentals_pit || {}).flat()) {
          if (!validDate(row.filing_date) || row.filing_date > today) continue;
          const key = `${row.filing_date}-${row.period_type}-${row.period_label}`;
          if (seen.has(key)) continue;
          seen.add(key);
          state.auto.push({ id: `filing-${detail.ticker}-${key}`, date: row.filing_date, title: `${detail.ticker} · raport ${row.period_type || ""} ${row.period_label || ""}`, ticker: detail.ticker, tickers: [detail.ticker], category: "Wyniki spółki", importance: "", source: "fundamentals_pit.filing_date · historyczne; możliwy koniec okresu", origin: "filing" });
        }
      }
    }
    const catalyst = bonds?.catalyst?.bonds || [];
    state.auto.push(...verifiedBondEvents(catalyst, state.portfolio));
    if (catalyst.some((item) => item.maturity_date && item.maturity_date_verified !== true)) warnings.push("Daty wykupu Catalyst bez jawnego potwierdzenia pochodzenia pominięto (źródło może stosować daty szacowane).");
    const datedNews = (news?.items || []).filter((item) => item.published_at && !Number.isNaN(Date.parse(item.published_at)) && Date.parse(item.published_at) <= Date.now()).sort((a,b) => Date.parse(b.published_at) - Date.parse(a.published_at));
    const newsItems = (calendarBundle ? [] : datedNews.filter((item) => item.category === "espi"))
      .concat(datedNews.filter((item) => item.category !== "espi" && (item.tickers || []).length).slice(0, 100));
    newsItems.forEach((item, index) => {
      const date = localDate(new Date(item.published_at));
      state.auto.push({ id: `news-${index}-${date}`, date, title: item.title || "Wiadomość", ticker: (item.tickers || [])[0] || "", tickers: item.tickers || [], category: "Wiadomości / ESPI", importance: "", source: `${item.category === "espi" ? "ESPI" : "Wiadomości"} · ${item.source || "lokalny pakiet"}`, url: item.url || "", origin: "news" });
    });
    const calendarStatus = Object.entries(calendarBundle?.source_status || {})
      .filter(([, value]) => String(value).includes("unavailable") || String(value).includes("parse_error"))
      .map(([source, value]) => `${source}: ${value}`);
    const sourceNotice = [...warnings, ...calendarStatus].join(" · ");
    status(sourceNotice ? `Kalendarz gotowy z ograniczeniami źródeł: ${sourceNotice}` : `Wczytano ${imported.length} dat ze źródeł lokalnych i oficjalnych.`, Boolean(sourceNotice));
    render();
  }
  function widget() {
    state.tvLoaded = true;
    const container = $("#tv-widget");
    container.replaceChildren();
    const widgetContainer = document.createElement("div");
    widgetContainer.className = "tradingview-widget-container__widget";
    container.append(widgetContainer);
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-events.js";
    script.async = true;
    script.textContent = JSON.stringify({ colorTheme: "dark", isTransparent: false, width: "100%", height: 650, locale: "pl", importanceFilter: $("#tv-importance").value, countryFilter: "pl,us,eu,de" });
    script.addEventListener("error", () => { $("#tv-widget-status").textContent = "Nie można załadować zewnętrznego widżetu TradingView. Sprawdź połączenie."; });
    $("#tv-widget-status").textContent = "Zewnętrzne źródło TradingView · połączenie internetowe wymagane.";
    container.append(script);
  }
  $("#cal-category").innerHTML = CATEGORIES.map((category) => `<option>${escapeHtml(category)}</option>`).join("");
  try { state.user = readStored(); } catch (error) { status(`Nie można odczytać kalendarza: ${error.message}`, true); return; }
  $("#calendar-add").addEventListener("click", () => edit(null));
  $("#cal-close").addEventListener("click", () => $("#cal-dialog").close());
  $("#cal-cancel").addEventListener("click", () => $("#cal-dialog").close());
  $("#cal-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const id = $("#cal-id").value || crypto.randomUUID();
      const previous = state.user.find((item) => item.id === id);
      const item = validateUserEvent({ id, title: $("#cal-title").value, category: $("#cal-category").value, date: $("#cal-date").value, time: $("#cal-time").value, importance: $("#cal-level").value, ticker: $("#cal-ticker").value, note: $("#cal-note").value, url: $("#cal-url").value, reminder: $("#cal-reminder").value, completed: previous?.completed || false });
      save([...state.user.filter((row) => row.id !== id), item]);
      $("#cal-dialog").close(); status("Zapisano wydarzenie lokalnie."); render();
    } catch (error) { status(`Nie zapisano wydarzenia: ${error.message}`, true); }
  });
  ["#cal-search", "#cal-importance", "#cal-range", "#cal-portfolio"].forEach((selector) => $(selector).addEventListener("input", render));
  document.querySelectorAll("[data-cal-view]").forEach((button) => button.addEventListener("click", () => { state.view = button.dataset.calView; render(); }));
  $("#cal-categories").addEventListener("click", (event) => { const button = event.target.closest("[data-category]"); if (button) { state.category = button.dataset.category; render(); } });
  $("#cal-prev").addEventListener("click", () => { state.month.setMonth(state.month.getMonth() - 1); render(); });
  $("#cal-next").addEventListener("click", () => { state.month.setMonth(state.month.getMonth() + 1); render(); });
  $("#cal-today").addEventListener("click", () => { state.month = new Date(now.getFullYear(), now.getMonth(), 1); render(); });
  $("#cal-symbol-clear").addEventListener("click", () => { state.symbol = ""; $("#cal-symbol-filter").hidden = true; render(); });
  const handleEventAction = (event) => {
    const button = event.target.closest("button"); if (!button) return;
    const all = [...state.user, ...state.auto];
    if (button.dataset.day) { state.view = "list"; $("#cal-search").value = button.dataset.day; $("#cal-range").value = "all"; render(); return; }
    const id = button.dataset.edit || button.dataset.complete || button.dataset.delete || button.dataset.ics;
    const item = all.find((row) => row.id === id);
    if (!item) return;
    try {
      if (button.dataset.edit) edit(item);
      else if (button.dataset.complete) { save(state.user.map((row) => row.id === id ? { ...row, completed: !row.completed } : row)); render(); }
      else if (button.dataset.delete && confirm(`Usunąć wydarzenie „${item.title}”?`)) { save(state.user.filter((row) => row.id !== id)); render(); }
      else if (button.dataset.ics) download("hetman-wydarzenie.ics", createIcs([item]), "text/calendar;charset=utf-8");
    } catch (error) { status(`Nie wykonano operacji: ${error.message}`, true); }
  };
  $("#cal-content").addEventListener("click", handleEventAction);
  $("#cal-agenda-content").addEventListener("click", handleEventAction);
  $("#cal-export-ics").addEventListener("click", () => { try { download("hetman-harmonogram.ics", createIcs(filtered()), "text/calendar;charset=utf-8"); } catch (error) { status(`Eksport .ics: ${error.message}`, true); } });
  $("#cal-export-json").addEventListener("click", () => download("hetman-kalendarz.json", JSON.stringify({ version: 1, events: state.user }, null, 2), "application/json;charset=utf-8"));
  $("#cal-import-button").addEventListener("click", () => $("#cal-import").click());
  $("#cal-import").addEventListener("change", async (event) => {
    const file = event.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !Array.isArray(data.events)) throw new Error("Nieobsługiwany format kopii.");
      const incoming = data.events.map(validateUserEvent);
      if (new Set(incoming.map((item) => item.id)).size !== incoming.length) throw new Error("Powtórzone identyfikatory w kopii.");
      const merged = new Map(state.user.map((item) => [item.id, item]));
      incoming.forEach((item) => merged.set(item.id, item));
      save([...merged.values()]); status(`Zaimportowano ${incoming.length} wydarzeń.`); render();
    } catch (error) { status(`Import nie powiódł się: ${error.message}`, true); }
    event.target.value = "";
  });
  document.querySelectorAll("[data-calendar-tab]").forEach((button) => button.addEventListener("click", () => {
    const tv = button.dataset.calendarTab === "tradingview";
    $("#calendar-local").hidden = tv; $("#calendar-tradingview").hidden = !tv;
    document.querySelectorAll("[data-calendar-tab]").forEach((item) => item.classList.toggle("is-active", item === button));
    if (tv && !state.tvLoaded) widget();
  }));
  $("#tv-importance").addEventListener("change", widget);
  const requested = new URLSearchParams(location.search).get("symbol");
  if (requested) {
    state.symbol = requested.toUpperCase();
    $("#cal-symbol-label").textContent = `Filtr instrumentu: ${state.symbol}`;
    $("#cal-symbol-filter").hidden = false;
    $("#cal-range").value = "all";
    state.view = "list";
  }
  render();
  loadSources().catch((error) => status(`Nie można załadować źródeł: ${error.message}`, true));
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initCalendar, { once: true });
  else initCalendar();
}
