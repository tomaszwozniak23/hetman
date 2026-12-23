import { countCompletedModules } from "./course_progress.js";

const BROKER_KEY = "hetman.broker_course.v2";
const QUANT_KEY = "hetman.quant_course.v1";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));

const state = {
  broker: null,
  quant: null,
  brokerCompleted: new Set(),
  quantCompleted: new Set(),
  statusFilter: "all",
  query: "",
  activeSyllabus: "quant",
};

function readCompleted(storageKey, modules) {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || "{}");
    const ids = new Set((modules || []).map((m) => m.id));
    const list = Array.isArray(raw.completedModules) ? raw.completedModules : [];
    return new Set(list.filter((id) => ids.has(id)));
  } catch {
    return new Set();
  }
}

function buildColumns() {
  const bMods = state.broker?.modules || [];
  const qMods = state.quant?.modules || [];
  const bDone = countCompletedModules(bMods, [...state.brokerCompleted]);
  const qDone = countCompletedModules(qMods, [...state.quantCompleted]);
  const bPct = bMods.length ? Math.round((bDone / bMods.length) * 100) : 0;
  const qPct = qMods.length ? Math.round((qDone / qMods.length) * 100) : 0;
  const bHours = Math.round((bMods.reduce((s, m) => s + (m.intro?.minutes || 50), 0) / 60) * 10) / 10;
  const qHours = Math.round((qMods.reduce((s, m) => s + (m.minutes || 55), 0) / 60) * 10) / 10;

  return [
    {
      id: "markets",
      title: "Rynki & Egzaminy",
      subtitle: "Regulacje, wycena fundamentalna i obligacje",
      cards: [
        {
          id: "broker",
          code: "01",
          provider: "Akademia HETMAN · Ścieżka KNF",
          title: "Kurs Maklerski — Od podstaw do egzaminu MPW",
          meta: `10 modułów · ok. ${bHours} godz. · Egzamin próbny`,
          badge: "Dostępny · Aktywny",
          badgeTone: "ok",
          status: "active",
          href: "broker_course.html",
          syllabusKey: "broker",
          progressPct: bPct,
          progressLabel: `${bDone} / ${bMods.length || 10} modułów (${bPct}%)`,
          keywords: "makler knf mpw instrumenty obligacje akcje wycena capm portfel aml etyka",
          accent: "blue",
        },
        {
          id: "bonds-pro",
          code: "03",
          provider: "Akademia HETMAN · Fixed Income",
          title: "Obligacje Skarbowe MF & Rynek Catalyst",
          meta: "6 modułów · EDO / COI / TOS · Duration i Convexity",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "obligacje edo coi tos catalyst rentownosc ytm duration inflacja cpi",
          accent: "slate",
        },
        {
          id: "fundamental",
          code: "04",
          provider: "Akademia HETMAN · Equity Research",
          title: "Analiza Fundamentalna Spółek GPW & DCF",
          meta: "8 modułów · RZiS, Cash Flow, Reverse DCF, MoS",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "fundamentalna dcf reverse dcf bilans piotroski altman mnozniki gpw",
          accent: "slate",
        },
      ],
    },
    {
      id: "quant",
      title: "Quant & Programowanie",
      subtitle: "Matematyka, statystyka, ekonometria i ML",
      cards: [
        {
          id: "quant",
          code: "02",
          provider: "Akademia HETMAN · Ścieżka Quant",
          title: "QUANT — Od zera do strategii",
          meta: `9 rozdziałów · 49 tematów · 9 labów · ok. ${qHours} godz.`,
          badge: "Nowość · Test 43 pkt",
          badgeTone: "emerald",
          status: "active",
          href: "quant_course.html",
          syllabusKey: "quant",
          progressPct: qPct,
          progressLabel: `${qDone} / ${qMods.length || 9} rozdziałów (${qPct}%)`,
          keywords: "quant matematyka statystyka python numpy pandas sql ekonometria garch arima kointegracja ito brown opcje mikrostruktura vwap ml walk-forward backtest kelly sharpe",
          accent: "emerald",
        },
        {
          id: "python-fin",
          code: "05",
          provider: "Akademia HETMAN · Data Engineering",
          title: "Python, Pandas & DuckDB dla Danych Rynkowych",
          meta: "7 modułów · ETL GPW · Wektoryzacja bez błędów",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "python pandas numpy duckdb sql etl dane gpw wektoryzacja",
          accent: "slate",
        },
        {
          id: "econometrics",
          code: "06",
          provider: "Akademia HETMAN · Time Series",
          title: "Ekonometria Stosowana i Modelowanie Zmienności",
          meta: "6 modułów · ADF, Engle-Granger, GARCH, HAR-RV",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "ekonometria szeregi czasowe adf garch kointegracja pairs trading",
          accent: "slate",
        },
      ],
    },
    {
      id: "portfolio",
      title: "Portfel & Pochodne",
      subtitle: "Alokacja kapitału, opcje i wykonanie zleceń",
      cards: [
        {
          id: "portfolio-mc",
          code: "07",
          provider: "Akademia HETMAN · Asset Allocation",
          title: "Zarządzanie Portfelem, Ryzyko i Monte Carlo",
          meta: "6 modułów · Risk Parity · Dekompozycja Eulera · IKE/OKI",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "portfel risk parity max sharpe euler monte carlo drawdown ike ikze oki",
          accent: "slate",
        },
        {
          id: "options-lab",
          code: "08",
          provider: "Akademia HETMAN · Derivatives",
          title: "Opcje, Greki i Strategie Wielonogowe",
          meta: "7 modułów · Black-Scholes · Delta Hedging · IV Surface",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "opcje call put black scholes delta gamma vega theta iron condor straddle",
          accent: "slate",
        },
        {
          id: "micro-exec",
          code: "09",
          provider: "Akademia HETMAN · Execution",
          title: "Mikrostruktura Arkusza i Algorytmy Wykonania",
          meta: "5 modułów · Order Book · VWAP / TWAP · Market Impact",
          badge: "Planowany",
          badgeTone: "muted",
          status: "planned",
          keywords: "mikrostruktura order book arkusz spread slippage vwap twap market making",
          accent: "slate",
        },
      ],
    },
  ];
}

function renderCatalog() {
  const columns = buildColumns();
  const q = state.query.trim().toLowerCase();
  const host = document.getElementById("academy-columns");

  host.innerHTML = columns.map((col) => {
    const filtered = col.cards.filter((card) => {
      if (state.statusFilter !== "all" && card.status !== state.statusFilter) return false;
      if (!q) return true;
      return `${card.title} ${card.provider} ${card.meta} ${card.keywords}`.toLowerCase().includes(q);
    });
    const cardsHtml = filtered.length
      ? filtered.map((card) => {
          const isAct = card.status === "active";
          return `<article class="coursera-card ${isAct ? "is-active-course" : "is-planned"} accent-${card.accent}">
            <div class="coursera-card-top">
              <div class="coursera-icon" aria-hidden="true">${escapeHtml(card.code)}</div>
              <div class="coursera-card-copy">
                <span class="coursera-provider">${escapeHtml(card.provider)}</span>
                <h3>${isAct ? `<a href="${card.href}">${escapeHtml(card.title)}</a>` : escapeHtml(card.title)}</h3>
                <p class="coursera-meta">${escapeHtml(card.meta)}</p>
              </div>
            </div>
            ${isAct ? `
              <div class="coursera-progress-wrap">
                <div class="coursera-progress-bar"><span style="width:${card.progressPct}%"></span></div>
                <small>${escapeHtml(card.progressLabel)}</small>
              </div>` : ""}
            <div class="coursera-card-foot">
              <span class="coursera-badge tone-${card.badgeTone}">${escapeHtml(card.badge)}</span>
              ${isAct ? `
                <div class="coursera-actions">
                  <button type="button" class="coursera-link-btn" data-preview-syllabus="${card.syllabusKey}">Sylabus</button>
                  <a class="coursera-go-btn" href="${card.href}">${card.progressPct > 0 ? "Kontynuuj →" : "Rozpocznij →"}</a>
                </div>` : `<span class="coursera-soon">W przygotowaniu</span>`}
            </div>
          </article>`;
        }).join("")
      : `<div class="coursera-empty">Brak kursów w tej kategorii dla bieżącego filtra.</div>`;

    return `<section class="coursera-col">
      <header class="coursera-col-head">
        <h3>${escapeHtml(col.title)} <span aria-hidden="true">→</span></h3>
        <small>${escapeHtml(col.subtitle)}</small>
      </header>
      <div class="coursera-col-list">${cardsHtml}</div>
    </section>`;
  }).join("");

  // Statystyki w hero
  const totalMods = (state.broker?.modules?.length || 0) + (state.quant?.modules?.length || 0);
  const doneMods = countCompletedModules(state.broker?.modules || [], [...state.brokerCompleted])
    + countCompletedModules(state.quant?.modules || [], [...state.quantCompleted]);
  const pct = totalMods ? Math.round((doneMods / totalMods) * 100) : 0;
  document.getElementById("stat-done-modules").textContent = `${doneMods} / ${totalMods}`;
  document.getElementById("stat-total-pct").textContent = `${pct}%`;
}

function renderSyllabus() {
  const host = document.getElementById("catalog-syllabus");
  const titleEl = document.getElementById("syllabus-title");
  const descEl = document.getElementById("syllabus-desc");
  const ctaBtn = document.getElementById("syllabus-launch-btn");

  document.querySelectorAll("[data-syllabus-course]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.syllabusCourse === state.activeSyllabus);
  });

  if (state.activeSyllabus === "quant" && state.quant) {
    const c = state.quant;
    titleEl.textContent = `02 · ${c.title}`;
    descEl.textContent = "9 rozdziałów łączących intuicję „łopatologicznie”, wzory LaTeX, kod Python/SQL, 9 interaktywnych laboratoriów ECharts, 27 zadań i egzamin końcowy (43 pkt).";
    ctaBtn.href = "quant_course.html";
    ctaBtn.textContent = "Otwórz kurs QUANT — Od zera do strategii →";
    host.innerHTML = c.modules.map((m) => `
      <details class="training-syllabus-module">
        <summary>
          <span>Rozdział ${escapeHtml(m.id)} · ${escapeHtml(m.stage)} · ${m.minutes} min ${state.quantCompleted.has(m.id) ? "· Ukończony ✓" : ""}</span>
          <strong>${escapeHtml(m.title)}</strong>
        </summary>
        <p>${escapeHtml(m.tagline)}</p>
        <p><b>Tematy (${m.lessons.length}):</b> ${m.lessons.map((l) => `${escapeHtml(l.id)} ${escapeHtml(l.title)}`).join(" · ")}</p>
        <p><b>Praktyka:</b> ${escapeHtml(m.lab_title)} · ${m.exercises.length} zadania z kluczem · kod ${escapeHtml(m.code_example?.language || "Python")} · quiz zaliczeniowy.</p>
      </details>`).join("");
  } else if (state.broker) {
    const c = state.broker;
    titleEl.textContent = `01 · ${c.title}`;
    descEl.textContent = "10 poziomów łączących teorię i wzory z laboratorium, dwoma zadaniami, dwoma decyzjami i testem zaliczeniowym oraz egzaminem próbnym KNF.";
    ctaBtn.href = "broker_course.html";
    ctaBtn.textContent = "Otwórz Kurs Maklerski (MPW) →";
    host.innerHTML = c.modules.map((m) => `
      <details class="training-syllabus-module">
        <summary>
          <span>Poziom ${escapeHtml(m.id)} · ${m.intro.minutes} min ${state.brokerCompleted.has(m.id) ? "· Ukończony ✓" : ""}</span>
          <strong>${escapeHtml(m.title)}</strong>
        </summary>
        <p>${m.intro.points.map(escapeHtml).join(" ")}</p>
        <p><b>Tematy:</b> ${m.lessons.map((l) => escapeHtml(l.title)).join(" · ")}</p>
        <p><b>Praktyka:</b> ${m.calc_exercises.map((e) => escapeHtml(e.title)).join(" · ")}. Laboratorium, ${m.decisions.length} decyzje i test ${m.quiz.length} pytań.</p>
      </details>`).join("");
  }
}

async function initTrainingCatalog() {
  const [bRes, qRes] = await Promise.allSettled([
    fetch("data/broker_course_full.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch("data/quant_course_full.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  ]);
  if (bRes.status === "fulfilled") {
    state.broker = bRes.value;
    state.brokerCompleted = readCompleted(BROKER_KEY, state.broker.modules);
  }
  if (qRes.status === "fulfilled") {
    state.quant = qRes.value;
    state.quantCompleted = readCompleted(QUANT_KEY, state.quant.modules);
  }
  renderCatalog();
  renderSyllabus();

  document.getElementById("academy-search")?.addEventListener("input", (e) => {
    state.query = e.target.value;
    renderCatalog();
  });
  document.querySelectorAll("[data-status-filter]").forEach((btn) => btn.addEventListener("click", () => {
    state.statusFilter = btn.dataset.statusFilter;
    document.querySelectorAll("[data-status-filter]").forEach((b) => b.classList.toggle("is-active", b === btn));
    renderCatalog();
  }));
  document.getElementById("academy-columns")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preview-syllabus]");
    if (!btn) return;
    state.activeSyllabus = btn.dataset.previewSyllabus;
    renderSyllabus();
    document.getElementById("program-kursu")?.scrollIntoView({ behavior: "smooth" });
  });
  document.querySelectorAll("[data-syllabus-course]").forEach((btn) => btn.addEventListener("click", () => {
    state.activeSyllabus = btn.dataset.syllabusCourse;
    renderSyllabus();
  }));
}

initTrainingCatalog();
