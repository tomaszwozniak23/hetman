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
  selectedSyllabus: null, // null = ukryty na starcie!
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

function getCourseCards() {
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
      id: "broker",
      code: "01",
      provider: "Akademia HETMAN \u00b7 \u015acie\u017cka KNF / MPW",
      title: "Kurs Maklerski \u2014 Od podstaw do egzaminu MPW",
      desc: "Kompletne przygotowanie do egzaminu Maklera Papier\u00f3w Warto\u015bciowych: matematyka finansowa, wycena obligacji i akcji, instrumenty pochodne, regulacje oraz case studies decyzyjne.",
      chips: [`${bMods.length || 10} modu\u0142\u00f3w`, `ok. ${bHours} godz.`, "Zadania obliczeniowe", "Egzamin pr\u00f3bny", "Tryb Zaj\u0119\u0107 Krok po Kroku"],
      href: "broker_course.html",
      progressPct: bPct,
      progressLabel: `${bDone} / ${bMods.length || 10} modu\u0142\u00f3w (${bPct}%)`,
    },
    {
      id: "quant",
      code: "02",
      provider: "Akademia HETMAN \u00b7 \u015acie\u017cka QUANT",
      title: "QUANT \u2014 Od zera do w\u0142asnej strategii",
      desc: "Praktyczna droga od algebry liniowej, statystyki i ekonometrii przez kod Pythona, mikrostruktur\u0119 rynku i ML a\u017c po w\u0142asny projekt badawczy i test 43 pkt.",
      chips: [`${qMods.length || 9} rozdzia\u0142\u00f3w`, `ok. ${qHours} godz.`, "9 laboratori\u00f3w + Python", "Test 43 pkt", "Tryb Zaj\u0119\u0107 Krok po Kroku"],
      href: "quant_course.html",
      progressPct: qPct,
      progressLabel: `${qDone} / ${qMods.length || 9} rozdzia\u0142\u00f3w (${qPct}%)`,
    },
  ];
}

function renderStats() {
  const bMods = state.broker?.modules || [];
  const qMods = state.quant?.modules || [];
  const total = bMods.length + qMods.length;
  const done = countCompletedModules(bMods, [...state.brokerCompleted]) + countCompletedModules(qMods, [...state.quantCompleted]);
  const pct = total ? Math.round((done / total) * 100) : 0;

  const elActive = document.getElementById("stat-active-courses");
  const elDone = document.getElementById("stat-done-modules");
  const elPct = document.getElementById("stat-total-pct");
  if (elActive) elActive.textContent = "2";
  if (elDone) elDone.textContent = `${done} / ${total || 19}`;
  if (elPct) elPct.textContent = `${pct}%`;
}

function renderCards() {
  const host = document.getElementById("academy-columns");
  if (!host) return;
  const cards = getCourseCards();
  host.innerHTML = cards
    .map((c) => {
      const sel = state.selectedSyllabus === c.id;
      return `
      <article class="academy-course-card${sel ? " is-selected" : ""}" data-course-card="${c.id}" tabindex="0" role="button" aria-expanded="${sel}">
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="academy-card-top">
            <div>
              <div class="academy-card-provider">${escapeHtml(c.provider)}</div>
              <h3 class="academy-card-title">${escapeHtml(c.title)}</h3>
            </div>
            <span class="academy-code-badge">${escapeHtml(c.code)}</span>
          </div>
          <p class="academy-card-desc">${escapeHtml(c.desc)}</p>
          <div class="academy-card-highlights">
            ${c.chips.map((ch, idx) => `<span class="academy-chip${idx === c.chips.length - 1 ? " is-accent" : ""}">${escapeHtml(ch)}</span>`).join("")}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="academy-progress-row">
            <div class="academy-progress-meta">
              <span>Tw\u00f3j post\u0119p</span>
              <span>${escapeHtml(c.progressLabel)}</span>
            </div>
            <div class="academy-progress-track">
              <div class="academy-progress-fill" style="width:${c.progressPct}%;"></div>
            </div>
          </div>
          <div class="academy-card-actions">
            <span class="academy-chip is-accent">Dost\u0119pny \u00b7 Aktywny</span>
            <div class="academy-card-btns">
              <button type="button" class="btn-term" data-open-syllabus="${c.id}">${sel ? "Ukryj sylabus" : "Podejrzyj sylabus"}</button>
              <a class="btn-term-solid" href="${escapeHtml(c.href)}" style="text-decoration:none;" data-launch-link="1">Rozpocznij zaj\u0119cia &rarr;</a>
            </div>
          </div>
        </div>
      </article>`;
    })
    .join("");
}

function renderSyllabus() {
  const sec = document.getElementById("program-kursu");
  if (!sec) return;

  if (!state.selectedSyllabus) {
    sec.hidden = true;
    return;
  }

  const isQuant = state.selectedSyllabus === "quant";
  const data = isQuant ? state.quant : state.broker;
  const completedSet = isQuant ? state.quantCompleted : state.brokerCompleted;
  const mods = data?.modules || [];

  sec.hidden = false;
  const titleEl = document.getElementById("syllabus-title");
  const descEl = document.getElementById("syllabus-desc");
  const listEl = document.getElementById("catalog-syllabus");
  const launchEl = document.getElementById("syllabus-launch-btn");

  if (titleEl) {
    titleEl.textContent = isQuant
      ? "02 \u00b7 QUANT \u2014 Od zera do w\u0142asnej strategii"
      : "01 \u00b7 Kurs Maklerski \u2014 Od podstaw do egzaminu MPW";
  }
  if (descEl) {
    descEl.textContent = isQuant
      ? "Kliknij Rozpocznij zaj\u0119cia, aby wej\u015b\u0107 w tryb krok po kroku z zadaniami i podpowiedziami Hetmana. Poni\u017cej pe\u0142na lista 9 rozdzia\u0142\u00f3w."
      : "10 modu\u0142\u00f3w obejmuj\u0105cych ca\u0142y zakres obliczeniowy i regulacyjny KNF MPW \u2014 ka\u017cdy modu\u0142 ma zaj\u0119cia krok po kroku, zadania i quiz.";
  }
  if (launchEl) {
    launchEl.setAttribute("href", isQuant ? "quant_course.html" : "broker_course.html");
  }

  if (listEl) {
    listEl.innerHTML = `<div class="academy-syllabus-list">${mods
      .map((m, idx) => {
        const done = completedSet.has(m.id);
        const lessonsCnt = (m.lessons || []).length;
        const tasksCnt = isQuant
          ? (m.exercises || []).length + (m.quiz || []).length
          : (m.calc_exercises || []).length + (m.decisions || []).length + (m.quiz || []).length;
        const mins = isQuant ? (m.minutes || 50) : (m.intro?.minutes || 50);
        return `
        <div class="academy-syl-item${done ? " is-done" : ""}">
          <span class="academy-syl-num">${String(idx + 1).padStart(2, "0")}</span>
          <div>
            <div class="academy-syl-title">${escapeHtml(m.title)}</div>
            <div class="academy-syl-meta">${lessonsCnt} blok\u00f3w wyk\u0142adu \u00b7 ${tasksCnt} zada\u0144 aktywnych \u00b7 ~${mins} min${done ? " \u00b7 Uko\u0144czono" : ""}</div>
          </div>
        </div>`;
      })
      .join("")}</div>`;
  }
}

function toggleCourseSyllabus(courseId) {
  state.selectedSyllabus = state.selectedSyllabus === courseId ? null : courseId;
  renderCards();
  renderSyllabus();
  if (state.selectedSyllabus) {
    setTimeout(() => {
      document.getElementById("program-kursu")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 30);
  }
}

function bindEvents() {
  const host = document.getElementById("academy-columns");
  host?.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-launch-link]")) return;
    const btn = ev.target.closest("[data-open-syllabus]");
    if (btn) {
      ev.stopPropagation();
      toggleCourseSyllabus(btn.dataset.openSyllabus);
      return;
    }
    const card = ev.target.closest("[data-course-card]");
    if (card) {
      toggleCourseSyllabus(card.dataset.courseCard);
    }
  });

  host?.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    const card = ev.target.closest("[data-course-card]");
    if (card) {
      ev.preventDefault();
      toggleCourseSyllabus(card.dataset.courseCard);
    }
  });

  document.getElementById("syllabus-close-btn")?.addEventListener("click", () => {
    state.selectedSyllabus = null;
    renderCards();
    renderSyllabus();
  });
}

async function init() {
  bindEvents();
  const [brokerRes, quantRes] = await Promise.all([
    fetch("data/broker_course_full.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch("data/quant_course_full.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  state.broker = brokerRes;
  state.quant = quantRes;
  state.brokerCompleted = readCompleted(BROKER_KEY, brokerRes?.modules || []);
  state.quantCompleted = readCompleted(QUANT_KEY, quantRes?.modules || []);
  renderStats();
  renderCards();
  renderSyllabus();
}

init();
