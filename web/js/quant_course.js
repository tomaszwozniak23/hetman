import { countCompletedModules, quizPassed } from "./course_progress.js";

const STORAGE_KEY = "hetman.quant_course.v1";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));

const fmt = (n, d = 2) => Number.isFinite(Number(n))
  ? Number(n).toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d })
  : "—";

function renderTex(tex, displayMode = false) {
  try {
    if (window.katex?.renderToString) {
      return window.katex.renderToString(String(tex), { displayMode, throwOnError: false });
    }
  } catch { /* fallback */ }
  return `<code>${escapeHtml(tex)}</code>`;
}

// Normal CDF dla Black-Scholes
function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

// Deterministyczny generator losowy (Mulberry32) do stabilnych symulacji
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng) {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const state = {
  course: null,
  view: "module", // "glossary" | "module" | "exam"
  currentModuleId: "01",
  step: "theory", // "theory" | "code" | "lab" | "exercises" | "quiz"
  completedModules: new Set(),
  bestExamScore: null,
  activeCharts: [],
  examTimer: null,
  examSecondsLeft: 3600,
};

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const ids = new Set((state.course?.modules || []).map((m) => m.id));
    state.completedModules = new Set((Array.isArray(raw.completedModules) ? raw.completedModules : []).filter((id) => ids.has(id)));
    if (raw.currentModule && ids.has(raw.currentModule)) state.currentModuleId = raw.currentModule;
    if (Number.isFinite(raw.bestExamScore)) state.bestExamScore = raw.bestExamScore;
  } catch { /* ignore */ }
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      completedModules: [...state.completedModules],
      currentModule: state.currentModuleId,
      bestExamScore: state.bestExamScore,
    }));
  } catch { /* ignore */ }
}

function disposeLabCharts() {
  state.activeCharts.forEach((c) => { try { c.dispose(); } catch { /* ignore */ } });
  state.activeCharts = [];
}

function mountChart(elId, option) {
  const el = document.getElementById(elId);
  if (!el || !window.echarts) return null;
  const chart = window.echarts.init(el, null, { renderer: "canvas" });
  chart.setOption({ backgroundColor: "transparent", animation: false, ...option });
  state.activeCharts.push(chart);
  return chart;
}

function currentModule() {
  return (state.course?.modules || []).find((m) => m.id === state.currentModuleId) || state.course?.modules?.[0];
}

function updateHeaderAndSidebar() {
  const mods = state.course.modules;
  const done = countCompletedModules(mods, [...state.completedModules]);
  const pct = mods.length ? Math.round((done / mods.length) * 100) : 0;
  document.getElementById("quant-progress-value").textContent = `${pct}%`;
  document.getElementById("quant-progress-bar").style.width = `${pct}%`;
  document.getElementById("quant-progress-count").textContent = `${done} z ${mods.length} rozdziałów ukończonych${state.bestExamScore != null ? ` · Test: ${state.bestExamScore}/43 pkt` : ""}`;

  const nav = document.getElementById("quant-module-list");
  nav.innerHTML = mods.map((m) => {
    const active = state.view === "module" && m.id === state.currentModuleId;
    const isDone = state.completedModules.has(m.id);
    return `<button type="button" class="course-module-item ${active ? "is-active" : ""} ${isDone ? "is-done" : ""}" data-mod-id="${m.id}">
      <span class="course-mod-num">${m.id}</span>
      <span class="course-mod-copy"><strong>${escapeHtml(m.title)}</strong><small>${escapeHtml(m.stage)} · ${m.lessons.length} tematów</small></span>
      <span class="course-mod-mark">${isDone ? "✓" : ""}</span>
    </button>`;
  }).join("");

  document.getElementById("quant-glossary-btn").classList.toggle("is-active", state.view === "glossary");
  document.getElementById("quant-exam-btn").classList.toggle("is-active", state.view === "exam");
}

function renderStepsBar() {
  const stepsEl = document.getElementById("quant-steps");
  if (state.view !== "module") {
    stepsEl.innerHTML = "";
    stepsEl.hidden = true;
    return;
  }
  stepsEl.hidden = false;
  const mod = currentModule();
  const steps = [
    ["theory", `1. Teoria & Wzory (${mod.lessons.length})`],
    ["code", `2. Kod (${mod.code_example?.language || "Python"})`],
    ["lab", "3. Laboratorium na żywo"],
    ["exercises", `4. Zadania (${mod.exercises.length})`],
    ["quiz", `5. Quiz zaliczeniowy (${mod.quiz.length})`],
  ];
  stepsEl.innerHTML = steps.map(([id, label]) => `
    <button type="button" class="course-step-btn ${state.step === id ? "is-active" : ""}" data-step="${id}">${label}</button>
  `).join("");
}

function renderGlossaryView() {
  const c = state.course;
  document.getElementById("quant-module-number").textContent = "PRZEWODNIK STARTOWY";
  document.getElementById("quant-module-title").textContent = "Zanim zaczniesz · Symbole i słowniczek";
  document.getElementById("quant-module-tagline").textContent = "Wracaj tu zawsze, gdy trafisz na nieznany znak lub pojęcie ilościowe.";
  document.getElementById("quant-module-badge").textContent = "Mapa nauki";

  document.getElementById("quant-stage").innerHTML = `
    <div class="quant-grid-3">
      ${c.intro_roles.map((r) => `<article class="quant-card"><h4>${escapeHtml(r.role)}</h4><p>${escapeHtml(r.desc)}</p></article>`).join("")}
    </div>

    <article class="quant-card" style="margin-top:14px;">
      <h3>Orientacyjny plan nauki (~10 godz. tygodniowo)</h3>
      <table class="term-table">
        <thead><tr><th>Etap</th><th>Zakres</th><th>Szacowany czas</th></tr></thead>
        <tbody>
          ${c.roadmap.map((r) => `<tr><td><strong>${escapeHtml(r.stage)}</strong></td><td>${escapeHtml(r.chapters)}</td><td class="mono">${escapeHtml(r.time)}</td></tr>`).join("")}
        </tbody>
      </table>
    </article>

    <div class="quant-split-2" style="margin-top:14px;">
      <article class="quant-card">
        <h3>Symbole matematyczne</h3>
        <div class="quant-sym-list">
          ${c.symbols.map((s) => `<div class="quant-sym-row"><span class="quant-sym-box">${renderTex(s.sym)}</span><span>${escapeHtml(s.meaning)}</span></div>`).join("")}
        </div>
      </article>
      <article class="quant-card">
        <h3>Słowniczek quanta</h3>
        <div class="quant-gloss-list">
          ${c.glossary.map((g) => `<div class="quant-gloss-row"><strong>${escapeHtml(g.term)}</strong><span>${escapeHtml(g.def)}</span></div>`).join("")}
        </div>
      </article>
    </div>

    <div class="quant-nav-footer">
      <button type="button" class="training-primary-button" id="start-ch01">Przejdź do Rozdziału 01: Matematyka →</button>
    </div>
  `;
  document.getElementById("start-ch01")?.addEventListener("click", () => {
    state.view = "module";
    state.currentModuleId = "01";
    state.step = "theory";
    render();
  });
}

function renderTheoryStep(mod) {
  const warmupHtml = Array.isArray(mod.warmup) && mod.warmup.length
    ? `<div class="quant-warmup-grid">${mod.warmup.map((w) => `
        <article class="quant-card quant-warmup">
          <h4>${escapeHtml(w.title)}</h4>
          <ul>${w.points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>
        </article>`).join("")}</div>`
    : "";

  const lessonsHtml = mod.lessons.map((l) => `
    <article class="quant-lesson-card">
      <header class="quant-lesson-head">
        <span class="quant-lesson-id">${escapeHtml(l.id)}</span>
        <h3>${escapeHtml(l.title)}</h3>
      </header>
      <div class="quant-plain-callout">
        <span>ŁOPATOLOGICZNIE</span>
        <strong>${escapeHtml(l.plain)}</strong>
      </div>
      <div class="quant-lesson-two">
        <div>
          <h4>Czym to jest?</h4>
          <p>${escapeHtml(l.what)}</p>
        </div>
        <div>
          <h4>Po co to i kiedy w finansach?</h4>
          <p>${escapeHtml(l.why)}</p>
          <p class="quant-finance-tag"><strong>Praktyka:</strong> ${escapeHtml(l.finance_use)}</p>
        </div>
      </div>
      <div class="quant-formula-box">
        <span class="quant-box-lbl">${l.is_code_formula ? "ZAPIS W KODZIE" : "WZORY"}</span>
        <div class="quant-formula-list">
          ${l.formulas.map((f) => l.is_code_formula ? `<pre class="quant-inline-code"><code>${escapeHtml(f)}</code></pre>` : `<div class="quant-tex-line">${renderTex(f, true)}</div>`).join("")}
        </div>
        <small class="quant-legend">${escapeHtml(l.legend)}</small>
      </div>
      <div class="quant-lesson-two">
        <div>
          <h4>Przykład z liczbami</h4>
          <p>${escapeHtml(l.example)}</p>
        </div>
        <div>
          <h4>Krok po kroku</h4>
          <ol class="quant-steps-ol">${l.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>
        </div>
      </div>
      <div class="quant-trap-box">
        <span>UWAGA, PUŁAPKA!</span>
        <p>${escapeHtml(l.trap)}</p>
      </div>
    </article>
  `).join("");

  document.getElementById("quant-stage").innerHTML = `
    ${warmupHtml}
    <div class="quant-lessons-stack">${lessonsHtml}</div>
    <div class="quant-nav-footer">
      <button type="button" class="training-primary-button" data-goto-step="code">Dalej: Przykład w kodzie →</button>
    </div>
  `;
}

function renderCodeStep(mod) {
  const ex = mod.code_example || { language: "python", title: "Przykład kodu", code: "" };
  document.getElementById("quant-stage").innerHTML = `
    <article class="quant-card quant-code-card">
      <div class="quant-code-head">
        <div>
          <span class="quant-box-lbl">${escapeHtml((ex.language || "python").toUpperCase())}</span>
          <h3>${escapeHtml(ex.title)}</h3>
        </div>
        <button type="button" class="coursera-link-btn" id="copy-quant-code">Kopiuj kod</button>
      </div>
      <pre class="quant-code-pre"><code>${escapeHtml(ex.code)}</code></pre>
      <p class="text-muted" style="margin-top:10px;font-size:12px;">
        Wskazówka: uruchom ten snippet lokalnie w swoim <code>.venv</code> (Python z <code>numpy</code>, <code>pandas</code>, <code>scikit-learn</code>), a następnie zmień parametry wejściowe i zobacz reakcję wyniku.
      </p>
    </article>
    <div class="quant-nav-footer">
      <button type="button" class="training-secondary-button" data-goto-step="theory">← Wróć do teorii</button>
      <button type="button" class="training-primary-button" data-goto-step="lab">Dalej: Laboratorium na żywo →</button>
    </div>
  `;
  document.getElementById("copy-quant-code")?.addEventListener("click", async (e) => {
    try {
      await navigator.clipboard.writeText(ex.code);
      e.target.textContent = "Skopiowano ✓";
      setTimeout(() => { e.target.textContent = "Kopiuj kod"; }, 1600);
    } catch { /* ignore */ }
  });
}

// ============================================================
// 9 INTERAKTYWNYCH LABORATORIÓW NA ŻYWO (ECharts 5)
// ============================================================
function renderLabStep(mod) {
  const stage = document.getElementById("quant-stage");
  const labId = mod.lab_id;

  const wrap = (controlsHtml, kpisHtml, chartNote = "") => `
    <article class="quant-card quant-lab-card">
      <div class="quant-lab-head">
        <div>
          <span class="quant-box-lbl">INTERAKTYWNE LABORATORIUM</span>
          <h3>${escapeHtml(mod.lab_title)}</h3>
        </div>
      </div>
      <div class="quant-lab-controls">${controlsHtml}</div>
      <div class="quant-lab-kpis" id="lab-kpis">${kpisHtml}</div>
      <div id="quant-lab-chart" class="quant-lab-chart"></div>
      ${chartNote ? `<p class="text-muted" style="font-size:11.5px;margin-top:8px;">${chartNote}</p>` : ""}
    </article>
    <div class="quant-nav-footer">
      <button type="button" class="training-secondary-button" data-goto-step="code">← Przykład kodu</button>
      <button type="button" class="training-primary-button" data-goto-step="exercises">Dalej: Zadania z kluczem →</button>
    </div>
  `;

  if (labId === "lab_math") {
    stage.innerHTML = wrap(
      `<label>Parametr a (P = aq − bq²) <input id="l-a" type="range" min="4" max="30" step="1" value="10" /><b id="l-a-v">10</b></label>
       <label>Parametr b <input id="l-b" type="range" min="0.5" max="4" step="0.5" value="1" /><b id="l-b-v">1.0</b></label>
       <label>Stopa ciągła r (%) dla 1000 zł / 10 lat <input id="l-r" type="range" min="1" max="15" step="0.5" value="5" /><b id="l-r-v">5.0%</b></label>`,
      "",
      "Punkt szczytowy paraboli leży dokładnie tam, gdzie pochodna P'(q) = a − 2bq wynosi zero."
    );
    const update = () => {
      disposeLabCharts();
      const a = Number(document.getElementById("l-a").value);
      const b = Number(document.getElementById("l-b").value);
      const r = Number(document.getElementById("l-r").value) / 100;
      document.getElementById("l-a-v").textContent = a;
      document.getElementById("l-b-v").textContent = fmt(b, 1);
      document.getElementById("l-r-v").textContent = `${fmt(r * 100, 1)}%`;
      const qOpt = a / (2 * b);
      const pMax = a * qOpt - b * qOpt * qOpt;
      const kCont = 1000 * Math.exp(r * 10);
      const kAnn = 1000 * Math.pow(1 + r, 10);
      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Optimum q* (P'=0)</span><strong>${fmt(qOpt, 2)}</strong></div>
        <div><span>Maksymalny zysk P(q*)</span><strong>${fmt(pMax, 2)}</strong></div>
        <div><span>1000 zł ciągle (10L)</span><strong>${fmt(kCont, 2)} zł</strong></div>
        <div><span>1000 zł rocznie (10L)</span><strong>${fmt(kAnn, 2)} zł</strong></div>`;
      const maxX = Math.max(10, Math.ceil(a / b));
      const xs = [];
      const ys = [];
      for (let i = 0; i <= 40; i += 1) {
        const q = (maxX * i) / 40;
        xs.push(Number(q.toFixed(2)));
        ys.push(Number((a * q - b * q * q).toFixed(2)));
      }
      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        grid: { left: 48, right: 20, top: 24, bottom: 32 },
        xAxis: { type: "category", data: xs, axisLabel: { color: "#8b949e" }, axisLine: { lineStyle: { color: "#2d333b" } } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series: [{ name: "Zysk P(q)", type: "line", data: ys, smooth: true, showSymbol: false, lineStyle: { color: "#38bdf8", width: 2.5 }, areaStyle: { color: "rgba(56,189,248,0.12)" } }],
      });
    };
    ["l-a", "l-b", "l-r"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_stats") {
    stage.innerHTML = wrap(
      `<label>Średni zwrot dzienny μ (%) <input id="l-mu" type="range" min="-0.05" max="0.15" step="0.01" value="0.04" /><b id="l-mu-v">0.04%</b></label>
       <label>Zmienność dzienna σ (%) <input id="l-sig" type="range" min="0.4" max="3.0" step="0.1" value="1.0" /><b id="l-sig-v">1.0%</b></label>
       <label>Prior Bayesa: % strategii z przewagą <input id="l-prior" type="range" min="2" max="50" step="2" value="10" /><b id="l-prior-v">10%</b></label>`,
      "",
      "Histogram 1 500 rocznych ścieżek (252 dni) kapitału startowego 1,00 zł + aktualizacja Bayesa po jednym dobrym kwartale (80% vs 20%)."
    );
    const update = () => {
      disposeLabCharts();
      const mu = Number(document.getElementById("l-mu").value) / 100;
      const sig = Number(document.getElementById("l-sig").value) / 100;
      const prior = Number(document.getElementById("l-prior").value) / 100;
      document.getElementById("l-mu-v").textContent = `${fmt(mu * 100, 2)}%`;
      document.getElementById("l-sig-v").textContent = `${fmt(sig * 100, 1)}%`;
      document.getElementById("l-prior-v").textContent = `${Math.round(prior * 100)}%`;

      const rng = mulberry32(42);
      const N = 1500;
      const finals = [];
      for (let s = 0; s < N; s += 1) {
        let cap = 1;
        for (let d = 0; d < 252; d += 1) cap *= Math.max(0.01, 1 + mu + sig * randn(rng));
        finals.push(cap);
      }
      finals.sort((a, b) => a - b);
      const med = finals[Math.floor(N / 2)];
      const pLoss = (finals.filter((v) => v < 1).length / N) * 100;
      const tStat = (mu / (sig / Math.sqrt(252)));
      const post = ((0.8 * prior) / (0.8 * prior + 0.2 * (1 - prior))) * 100;

      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Mediana kapitału (1R)</span><strong>${fmt(med, 3)}×</strong></div>
        <div><span>Szansa straty (&lt; 1,0)</span><strong>${fmt(pLoss, 1)}%</strong></div>
        <div><span>Statystyka t (252 dni)</span><strong>${fmt(tStat, 2)}</strong></div>
        <div><span>Bayes po dobrym Q</span><strong>${fmt(post, 1)}%</strong></div>`;

      const lo = finals[Math.floor(N * 0.01)], hi = finals[Math.floor(N * 0.99)];
      const bins = 28;
      const step = Math.max(0.01, (hi - lo) / bins);
      const counts = new Array(bins).fill(0);
      const labels = Array.from({ length: bins }, (_, i) => (lo + (i + 0.5) * step).toFixed(2));
      finals.forEach((v) => {
        const idx = Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / step)));
        counts[idx] += 1;
      });
      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        grid: { left: 48, right: 20, top: 20, bottom: 32 },
        xAxis: { type: "category", data: labels, axisLabel: { color: "#8b949e" } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series: [{
          name: "Liczba ścieżek",
          type: "bar",
          data: counts.map((v, i) => ({ value: v, itemStyle: { color: Number(labels[i]) < 1 ? "#f23645" : "#00c087" } })),
        }],
      });
    };
    ["l-mu", "l-sig", "l-prior"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_code") {
    stage.innerHTML = wrap(
      `<label>Okno średniej SMA (dni) <input id="l-win" type="range" min="3" max="40" step="1" value="10" /><b id="l-win-v">10</b></label>
       <label>Koszt transakcji (bps) <input id="l-cost" type="range" min="0" max="50" step="5" value="15" /><b id="l-cost-v">15 bps</b></label>`,
      "",
      "Porównanie tej samej strategii SMA na losowym błądzeniu ceny: czerwona krzywa bez shift(1) „zarabia” wyłącznie przez podglądanie przyszłości (look-ahead bias)!"
    );
    const update = () => {
      disposeLabCharts();
      const win = Number(document.getElementById("l-win").value);
      const cost = Number(document.getElementById("l-cost").value) / 10000;
      document.getElementById("l-win-v").textContent = win;
      document.getElementById("l-cost-v").textContent = `${Math.round(cost * 10000)} bps`;

      const rng = mulberry32(77);
      const n = 260;
      const prices = [100];
      for (let i = 1; i < n; i += 1) prices.push(prices[i - 1] * (1 + 0.0002 + 0.014 * randn(rng)));
      const smaArr = prices.map((_, i) => i < win - 1 ? null : prices.slice(i - win + 1, i + 1).reduce((a, b) => a + b, 0) / win);
      const eqHonest = [1], eqLeak = [1], eqBh = [1];
      let prevSig = 0, trades = 0;
      for (let i = 1; i < n; i += 1) {
        const ret = prices[i] / prices[i - 1] - 1;
        const sigToday = smaArr[i] != null && prices[i] > smaArr[i] ? 1 : 0;
        const sigYest = smaArr[i - 1] != null && prices[i - 1] > smaArr[i - 1] ? 1 : 0;
        const fee = sigYest !== prevSig ? cost : 0;
        if (sigYest !== prevSig) trades += 1;
        prevSig = sigYest;
        eqHonest.push(eqHonest[i - 1] * (1 + sigYest * ret - fee));
        eqLeak.push(eqLeak[i - 1] * (1 + sigToday * ret));
        eqBh.push(eqBh[i - 1] * (1 + ret));
      }
      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Uczciwy (shift(1))</span><strong>${fmt((eqHonest.at(-1) - 1) * 100, 1)}%</strong></div>
        <div><span>Fałszywy (look-ahead!)</span><strong style="color:#f23645;">${fmt((eqLeak.at(-1) - 1) * 100, 1)}%</strong></div>
        <div><span>Kup i trzymaj</span><strong>${fmt((eqBh.at(-1) - 1) * 100, 1)}%</strong></div>
        <div><span>Liczba zmian pozycji</span><strong>${trades}</strong></div>`;

      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        legend: { textStyle: { color: "#9aa4b5" }, top: 0 },
        grid: { left: 48, right: 20, top: 32, bottom: 28 },
        xAxis: { type: "category", data: prices.map((_, i) => `D${i}`), axisLabel: { color: "#8b949e" } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series: [
          { name: "Bez shift(1) — look-ahead!", type: "line", data: eqLeak.map((v) => +v.toFixed(3)), showSymbol: false, lineStyle: { color: "#f23645", width: 2, type: "dashed" } },
          { name: "Uczciwy (shift(1) + koszty)", type: "line", data: eqHonest.map((v) => +v.toFixed(3)), showSymbol: false, lineStyle: { color: "#00c087", width: 2 } },
          { name: "Kup i trzymaj", type: "line", data: eqBh.map((v) => +v.toFixed(3)), showSymbol: false, lineStyle: { color: "#64748b", width: 1.5 } },
        ],
      });
    };
    ["l-win", "l-cost"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_econ") {
    stage.innerHTML = wrap(
      `<label>Reakcja na szok α <input id="l-alpha" type="range" min="0.02" max="0.25" step="0.01" value="0.08" /><b id="l-alpha-v">0.08</b></label>
       <label>Pamięć zmienności β <input id="l-beta" type="range" min="0.50" max="0.93" step="0.01" value="0.88" /><b id="l-beta-v">0.88</b></label>`,
      "",
      "Symulacja GARCH(1,1): zobacz, jak wyższe α + β (bliskie 1) tworzy realistyczne klastry burz zmienności (jak na str. 27 PDF)."
    );
    const update = () => {
      disposeLabCharts();
      let alpha = Number(document.getElementById("l-alpha").value);
      let beta = Number(document.getElementById("l-beta").value);
      if (alpha + beta >= 0.99) beta = Number((0.98 - alpha).toFixed(2));
      document.getElementById("l-alpha-v").textContent = fmt(alpha, 2);
      document.getElementById("l-beta-v").textContent = fmt(beta, 2);
      const omega = 0.000004;
      const rng = mulberry32(19);
      const n = 360;
      const rets = [], sigHi = [], sigLo = [];
      let varT = 0.0001;
      for (let i = 0; i < n; i += 1) {
        const s = Math.sqrt(varT);
        const r = s * randn(rng);
        rets.push(+(r * 100).toFixed(2));
        sigHi.push(+(2 * s * 100).toFixed(2));
        sigLo.push(+(-2 * s * 100).toFixed(2));
        varT = omega + alpha * r * r + beta * varT;
      }
      const uncond = Math.sqrt(omega / Math.max(0.01, 1 - alpha - beta)) * 100;
      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Trwałość (α + β)</span><strong>${fmt(alpha + beta, 2)}</strong></div>
        <div><span>Długoterm. σ dzienna</span><strong>${fmt(uncond, 2)}%</strong></div>
        <div><span>Długoterm. σ roczna</span><strong>${fmt(uncond * Math.sqrt(252), 1)}%</strong></div>
        <div><span>Max pasmo ±2σ</span><strong>±${fmt(Math.max(...sigHi), 2)}%</strong></div>`;
      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        grid: { left: 48, right: 20, top: 24, bottom: 28 },
        xAxis: { type: "category", data: rets.map((_, i) => i), axisLabel: { color: "#8b949e" } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series: [
          { name: "Zwrot dzienny %", type: "line", data: rets, showSymbol: false, lineStyle: { color: "#f472b6", width: 1 } },
          { name: "+2σ GARCH", type: "line", data: sigHi, showSymbol: false, lineStyle: { color: "#f8fafc", width: 1.5 } },
          { name: "−2σ GARCH", type: "line", data: sigLo, showSymbol: false, lineStyle: { color: "#f8fafc", width: 1.5 } },
        ],
      });
    };
    ["l-alpha", "l-beta"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_finmath") {
    stage.innerHTML = wrap(
      `<label>Cena S = K = 100 zł · Zmienność σ (%) <input id="l-vol" type="range" min="5" max="60" step="1" value="20" /><b id="l-vol-v">20%</b></label>
       <label>Stopa wolna od ryzyka r (%) <input id="l-rf" type="range" min="0" max="10" step="0.5" value="5" /><b id="l-rf-v">5.0%</b></label>
       <label>Czas do wygaśnięcia T (lata) <input id="l-t" type="range" min="0.25" max="3" step="0.25" value="1" /><b id="l-t-v">1.0</b></label>`,
      "",
      "20 trajektorii ruchu Browna z teoretyczną obwiednią ±2σ√t (jak na str. 35 PDF) oraz bieżąca wycena Blacka-Scholesa i koszt zmienności Itô (−½σ²)."
    );
    const update = () => {
      disposeLabCharts();
      const sig = Number(document.getElementById("l-vol").value) / 100;
      const r = Number(document.getElementById("l-rf").value) / 100;
      const T = Number(document.getElementById("l-t").value);
      document.getElementById("l-vol-v").textContent = `${Math.round(sig * 100)}%`;
      document.getElementById("l-rf-v").textContent = `${fmt(r * 100, 1)}%`;
      document.getElementById("l-t-v").textContent = fmt(T, 2);

      const d1 = (Math.log(1) + (r + 0.5 * sig * sig) * T) / (sig * Math.sqrt(T));
      const d2 = d1 - sig * Math.sqrt(T);
      const call = 100 * normCdf(d1) - 100 * Math.exp(-r * T) * normCdf(d2);
      const put = call - 100 + 100 * Math.exp(-r * T);
      const drag = 0.5 * sig * sig * 100;

      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Call (BS, ATM)</span><strong>${fmt(call, 2)} zł</strong></div>
        <div><span>Put (BS, ATM)</span><strong>${fmt(put, 2)} zł</strong></div>
        <div><span>Delta Call</span><strong>${fmt(normCdf(d1), 3)}</strong></div>
        <div><span>Lemat Itô (−½σ²/rok)</span><strong style="color:#f59e0b;">−${fmt(drag, 2)} p.p.</strong></div>`;

      const rng = mulberry32(101);
      const steps = 120;
      const dt = T / steps;
      const xs = Array.from({ length: steps + 1 }, (_, i) => (i * dt).toFixed(2));
      const envHi = xs.map((t) => +(2 * sig * Math.sqrt(Number(t)) * 100).toFixed(1));
      const envLo = envHi.map((v) => -v);
      const series = [];
      for (let p = 0; p < 14; p += 1) {
        let w = 0;
        const pts = [0];
        for (let i = 1; i <= steps; i += 1) {
          w += sig * Math.sqrt(dt) * randn(rng) * 100;
          pts.push(+w.toFixed(1));
        }
        series.push({ type: "line", data: pts, showSymbol: false, silent: true, lineStyle: { color: "rgba(245, 158, 11, 0.35)", width: 1 } });
      }
      series.push({ name: "+2σ√t", type: "line", data: envHi, showSymbol: false, lineStyle: { color: "#f8fafc", width: 2 } });
      series.push({ name: "−2σ√t", type: "line", data: envLo, showSymbol: false, lineStyle: { color: "#f8fafc", width: 2 } });
      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        grid: { left: 48, right: 20, top: 20, bottom: 28 },
        xAxis: { type: "category", data: xs, axisLabel: { color: "#8b949e" } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series,
      });
    };
    ["l-vol", "l-rf", "l-t"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_markets") {
    stage.innerHTML = wrap(
      `<label>Cena wykonania K (zł) <input id="l-k" type="range" min="70" max="130" step="5" value="100" /><b id="l-k-v">100 zł</b></label>
       <label>Premia opcyjna (zł) <input id="l-prem" type="range" min="1" max="20" step="1" value="5" /><b id="l-prem-v">5 zł</b></label>
       <label>Duration obligacji (D) przy Δy = +1 p.p. <input id="l-dur" type="range" min="1" max="12" step="0.5" value="7" /><b id="l-dur-v">7.0</b></label>`,
      "",
      "Profile wypłat netto na wygaśnięciu dla kupionej opcji Call i Put (jak na str. 42 PDF) + przybliżona reakcja ceny obligacji na ruch stóp o +1 p.p."
    );
    const update = () => {
      disposeLabCharts();
      const K = Number(document.getElementById("l-k").value);
      const prem = Number(document.getElementById("l-prem").value);
      const dur = Number(document.getElementById("l-dur").value);
      document.getElementById("l-k-v").textContent = `${K} zł`;
      document.getElementById("l-prem-v").textContent = `${prem} zł`;
      document.getElementById("l-dur-v").textContent = fmt(dur, 1);

      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Próg rentowności Call</span><strong>${fmt(K + prem, 2)} zł</strong></div>
        <div><span>Próg rentowności Put</span><strong>${fmt(K - prem, 2)} zł</strong></div>
        <div><span>Max strata (Long)</span><strong style="color:#f23645;">−${fmt(prem, 2)} zł</strong></div>
        <div><span>Obligacja (Δy = +1 p.p.)</span><strong style="color:#f59e0b;">≈ −${fmt(dur, 1)}%</strong></div>`;

      const xs = [], callY = [], putY = [];
      for (let s = 50; s <= 150; s += 2) {
        xs.push(s);
        callY.push(Math.max(s - K, 0) - prem);
        putY.push(Math.max(K - s, 0) - prem);
      }
      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        legend: { textStyle: { color: "#9aa4b5" }, top: 0 },
        grid: { left: 48, right: 20, top: 32, bottom: 28 },
        xAxis: { type: "category", data: xs, axisLabel: { color: "#8b949e" } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "{value} zł" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series: [
          { name: "Long Call", type: "line", data: callY, showSymbol: false, lineStyle: { color: "#f59e0b", width: 2.5 } },
          { name: "Long Put", type: "line", data: putY, showSymbol: false, lineStyle: { color: "#38bdf8", width: 2.5 } },
        ],
      });
    };
    ["l-k", "l-prem", "l-dur"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_micro") {
    stage.innerHTML = wrap(
      `<label>Zlecenie rynkowe KUPNA (szt.) <input id="l-qty" type="range" min="50" max="600" step="25" value="300" /><b id="l-qty-v">300 szt.</b></label>
       <label>Zmienność dzienna σ (%) <input id="l-msig" type="range" min="1" max="5" step="0.5" value="2" /><b id="l-msig-v">2.0%</b></label>`,
      "",
      "Symulator arkusza zleceń (jak na str. 50 PDF): obserwuj, jak większe zlecenie rynkowe „zjada” kolejne poziomy sprzedaży i podnosi slippage (bps)."
    );
    const book = [
      { p: 100.30, q: 250, side: "ask" },
      { p: 100.20, q: 300, side: "ask" },
      { p: 100.10, q: 100, side: "ask" },
      { p: 99.90, q: 200, side: "bid" },
      { p: 99.80, q: 500, side: "bid" },
    ];
    const update = () => {
      disposeLabCharts();
      const qty = Number(document.getElementById("l-qty").value);
      const sig = Number(document.getElementById("l-msig").value);
      document.getElementById("l-qty-v").textContent = `${qty} szt.`;
      document.getElementById("l-msig-v").textContent = `${fmt(sig, 1)}%`;

      const asks = book.filter((b) => b.side === "ask").sort((a, b) => a.p - b.p);
      let rem = qty, cost = 0, filled = 0;
      asks.forEach((lvl) => {
        const take = Math.min(rem, lvl.q);
        cost += take * lvl.p;
        filled += take;
        rem -= take;
      });
      const avgPx = filled ? cost / filled : 100;
      const mid = 100.0;
      const slipBps = ((avgPx - mid) / mid) * 10000;
      const imbalance = (200 - 100) / (200 + 100);
      const impact = sig * Math.sqrt(qty / 30000);

      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Śr. cena wykonania (VWAP)</span><strong>${fmt(avgPx, 3)} zł</strong></div>
        <div><span>Slippage vs mid (100,00)</span><strong style="color:#f59e0b;">+${fmt(slipBps, 1)} bps</strong></div>
        <div><span>Imbalance (L1)</span><strong>+${fmt(imbalance, 2)}</strong></div>
        <div><span>Impact (V=30k szt.)</span><strong>${fmt(impact, 2)}%</strong></div>`;

      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        grid: { left: 60, right: 24, top: 20, bottom: 28 },
        xAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        yAxis: { type: "category", data: book.map((b) => b.p.toFixed(2)), inverse: true, axisLabel: { color: "#e2e8f0" } },
        series: [{
          name: "Wolumen (szt.)",
          type: "bar",
          data: book.map((b) => ({ value: b.q, itemStyle: { color: b.side === "ask" ? "#f23645" : "#00c087" } })),
        }],
      });
    };
    ["l-qty", "l-msig"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  if (labId === "lab_ml") {
    stage.innerHTML = wrap(
      `<label>Trafność modelu p (%) <input id="l-acc" type="range" min="45" max="65" step="1" value="53" /><b id="l-acc-v">53%</b></label>
       <label>Zysk/Strata na trejd (%) <input id="l-zs" type="range" min="0.5" max="3.0" step="0.25" value="1.0" /><b id="l-zs-v">1.00%</b></label>
       <label>Koszt transakcji k (%) <input id="l-kcost" type="range" min="0" max="0.40" step="0.02" value="0.10" /><b id="l-kcost-v">0.10%</b></label>`,
      "",
      "Krzywa przeuczenia (Train vs Test error, jak na str. 59 PDF) oraz kalkulator oczekiwanego wyniku netto E = p·Z − (1−p)·S − k."
    );
    const update = () => {
      disposeLabCharts();
      const p = Number(document.getElementById("l-acc").value) / 100;
      const zs = Number(document.getElementById("l-zs").value);
      const k = Number(document.getElementById("l-kcost").value);
      document.getElementById("l-acc-v").textContent = `${Math.round(p * 100)}%`;
      document.getElementById("l-zs-v").textContent = `${fmt(zs, 2)}%`;
      document.getElementById("l-kcost-v").textContent = `${fmt(k, 2)}%`;

      const expNet = p * zs - (1 - p) * zs - k;
      const breakevenP = ((zs + k) / (2 * zs)) * 100;
      document.getElementById("lab-kpis").innerHTML = `
        <div><span>Wynik oczekiwany / trejd</span><strong style="color:${expNet >= 0 ? "#00c087" : "#f23645"};">${expNet >= 0 ? "+" : ""}${fmt(expNet, 3)}%</strong></div>
        <div><span>Wynik po 100 trejdach</span><strong style="color:${expNet >= 0 ? "#00c087" : "#f23645"};">${expNet >= 0 ? "+" : ""}${fmt(expNet * 100, 1)}%</strong></div>
        <div><span>Próg opłacalności p*</span><strong>${fmt(breakevenP, 1)}%</strong></div>
        <div><span>Werdykt</span><strong>${expNet > 0 ? "Dodatnia przewaga" : "Koszty zjadają sygnał"}</strong></div>`;

      const xs = Array.from({ length: 30 }, (_, i) => i + 1);
      const trainErr = xs.map((x) => +(0.1 + 0.85 * Math.exp(-x / 6)).toFixed(3));
      const testErr = xs.map((x) => +(0.12 + 0.85 * Math.exp(-x / 6) + 0.0011 * Math.pow(Math.max(0, x - 9), 2)).toFixed(3));
      mountChart("quant-lab-chart", {
        tooltip: { trigger: "axis" },
        legend: { textStyle: { color: "#9aa4b5" }, top: 0 },
        grid: { left: 48, right: 20, top: 32, bottom: 28 },
        xAxis: { type: "category", name: "Złożoność", data: xs, axisLabel: { color: "#8b949e" } },
        yAxis: { type: "value", axisLabel: { color: "#8b949e" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
        series: [
          { name: "Błąd treningowy", type: "line", data: trainErr, showSymbol: false, lineStyle: { color: "#38bdf8", width: 2.5 } },
          { name: "Błąd testowy (OOS)", type: "line", data: testErr, showSymbol: false, lineStyle: { color: "#f23645", width: 2.5 } },
        ],
      });
    };
    ["l-acc", "l-zs", "l-kcost"].forEach((id) => document.getElementById(id).addEventListener("input", update));
    update();
    return;
  }

  // lab_research (Rozdział 9): Position sizing + Kelly + Asymetria obsunięcia
  stage.innerHTML = wrap(
    `<label>Ryzyko na transakcję f (%) <input id="l-risk" type="range" min="0.5" max="10" step="0.5" value="1" /><b id="l-risk-v">1.0%</b></label>
     <label>Szansa wygranej p (%) (Kelly) <input id="l-kp" type="range" min="35" max="70" step="1" value="55" /><b id="l-kp-v">55%</b></label>
     <label>Stosunek Zysk/Ryzyko b <input id="l-kb" type="range" min="0.8" max="3.0" step="0.1" value="1.5" /><b id="l-kb-v">1.5×</b></label>`,
    "",
    "Zjawisko asymetrii obsunięcia: wykres pokazuje, jaki zysk (%) musisz wypracować, aby odrobić daną stratę, oraz ile kapitału zostanie po 10 stratach z rzędu."
  );
  const update = () => {
    disposeLabCharts();
    const f = Number(document.getElementById("l-risk").value) / 100;
    const p = Number(document.getElementById("l-kp").value) / 100;
    const b = Number(document.getElementById("l-kb").value);
    document.getElementById("l-risk-v").textContent = `${fmt(f * 100, 1)}%`;
    document.getElementById("l-kp-v").textContent = `${Math.round(p * 100)}%`;
    document.getElementById("l-kb-v").textContent = `${fmt(b, 1)}×`;

    const after10 = 10000 * Math.pow(1 - f, 10);
    const kelly = Math.max(0, p - (1 - p) / b) * 100;
    const halfKelly = kelly / 2;
    const pos20k = Math.floor((20000 * f) / 4);

    document.getElementById("lab-kpis").innerHTML = `
      <div><span>Po 10 stratach (z 10k zł)</span><strong>${fmt(after10, 0)} zł</strong></div>
      <div><span>Pełny Kelly f*</span><strong>${fmt(kelly, 1)}%</strong></div>
      <div><span>Bezpieczny ½ Kelly</span><strong style="color:#00c087;">${fmt(halfKelly, 1)}%</strong></div>
      <div><span>N akcji (20k zł, stop 4 zł)</span><strong>${pos20k} szt.</strong></div>`;

    const losses = [5, 10, 15, 20, 30, 40, 50, 60, 70, 80];
    const needed = losses.map((l) => +(((1 / (1 - l / 100)) - 1) * 100).toFixed(1));
    mountChart("quant-lab-chart", {
      tooltip: { trigger: "axis", formatter: (pts) => `Strata −${pts[0].name}% → potrzeba +${pts[0].value}% do odrobienia` },
      grid: { left: 52, right: 20, top: 24, bottom: 28 },
      xAxis: { type: "category", data: losses.map((l) => `-${l}%`), axisLabel: { color: "#8b949e" } },
      yAxis: { type: "value", axisLabel: { color: "#8b949e", formatter: "+{value}%" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } } },
      series: [{ name: "Wymagany zysk na powrót", type: "bar", data: needed, itemStyle: { color: "#f59e0b" } }],
    });
  };
  ["l-risk", "l-kp", "l-kb"].forEach((id) => document.getElementById(id).addEventListener("input", update));
  update();
}

function checkNumberAnswer(raw, expected, tolerance = 0.05, absMatch = false) {
  const cleaned = String(raw ?? "").replace(/\s+/g, "").replace(",", ".").replace(/[%złszt.]/gi, "");
  if (!cleaned) return false;
  const val = Number(cleaned);
  if (!Number.isFinite(val)) return false;
  if (absMatch) return Math.abs(Math.abs(val) - Math.abs(expected)) <= tolerance;
  return Math.abs(val - expected) <= tolerance;
}

function checkTextAnswer(raw, expected) {
  const n = (s) => String(s || "").toLowerCase().replace(/\s+/g, "").replace(/[-_]/g, "");
  return n(raw).includes(n(expected));
}

function renderExercisesStep(mod) {
  document.getElementById("quant-stage").innerHTML = `
    <div class="quant-ex-list">
      ${mod.exercises.map((ex, idx) => `
        <article class="quant-card quant-ex-card" data-ex-idx="${idx}">
          <span class="quant-box-lbl">ZADANIE ${escapeHtml(ex.id)}</span>
          <p class="quant-ex-prompt">${escapeHtml(ex.prompt)}</p>
          <div class="quant-ex-input-row">
            <input type="text" class="quant-ex-input" id="ex-in-${idx}" placeholder="${ex.answer_type === "number" ? "Wpisz wynik liczbowy..." : "Wpisz odpowiedź..."}" />
            ${ex.unit ? `<span class="quant-ex-unit">${escapeHtml(ex.unit)}</span>` : ""}
            <button type="button" class="coursera-go-btn" data-check-ex="${idx}">Sprawdź</button>
            <button type="button" class="coursera-link-btn" data-show-sol="${idx}">Pokaż rozwiązanie</button>
          </div>
          <div class="quant-ex-feedback" id="ex-fb-${idx}"></div>
        </article>`).join("")}
    </div>
    <div class="quant-nav-footer">
      <button type="button" class="training-secondary-button" data-goto-step="lab">← Laboratorium</button>
      <button type="button" class="training-primary-button" data-goto-step="quiz">Dalej: Quiz zaliczeniowy →</button>
    </div>
  `;

  document.querySelectorAll("[data-check-ex]").forEach((btn) => btn.addEventListener("click", () => {
    const idx = Number(btn.dataset.checkEx);
    const ex = mod.exercises[idx];
    const val = document.getElementById(`ex-in-${idx}`).value;
    const ok = ex.answer_type === "number"
      ? checkNumberAnswer(val, ex.expected, ex.tolerance)
      : checkTextAnswer(val, ex.expected);
    const fb = document.getElementById(`ex-fb-${idx}`);
    fb.className = `quant-ex-feedback ${ok ? "is-ok" : "is-err"}`;
    fb.innerHTML = ok
      ? `<strong>Poprawnie!</strong> ${escapeHtml(ex.solution)}`
      : `<strong>Spróbuj jeszcze raz</strong> albo kliknij „Pokaż rozwiązanie”.`;
  }));

  document.querySelectorAll("[data-show-sol]").forEach((btn) => btn.addEventListener("click", () => {
    const idx = Number(btn.dataset.showSol);
    const ex = mod.exercises[idx];
    const fb = document.getElementById(`ex-fb-${idx}`);
    fb.className = "quant-ex-feedback is-info";
    fb.innerHTML = `<strong>Rozwiązanie:</strong> ${escapeHtml(ex.solution)}`;
  }));
}

function renderQuizStep(mod) {
  const mods = state.course.modules;
  const curIdx = mods.findIndex((m) => m.id === mod.id);
  const nextMod = mods[curIdx + 1];

  document.getElementById("quant-stage").innerHTML = `
    <form id="quant-quiz-form" class="quant-quiz-form">
      ${mod.quiz.map((q, qi) => `
        <fieldset class="quant-card quant-quiz-q">
          <legend>Pytanie ${qi + 1} / ${mod.quiz.length}</legend>
          <p class="quant-ex-prompt">${escapeHtml(q.q)}</p>
          <div class="quant-radio-list">
            ${q.options.map((opt, oi) => `
              <label class="quant-radio-opt">
                <input type="radio" name="q-${qi}" value="${oi}" />
                <span>${escapeHtml(opt)}</span>
              </label>`).join("")}
          </div>
          <div class="quant-q-explain" id="q-exp-${qi}" hidden></div>
        </fieldset>`).join("")}
      <div class="quant-nav-footer">
        <button type="submit" class="training-primary-button">Sprawdź quiz i zalicz rozdział</button>
        ${nextMod ? `<button type="button" class="training-secondary-button" id="goto-next-mod">Następny rozdział (${nextMod.id}: ${escapeHtml(nextMod.title)}) →</button>` : `<button type="button" class="training-secondary-button" id="goto-final-exam">Przejdź do Testu końcowego (43 pkt) →</button>`}
      </div>
      <div id="quant-quiz-result" class="quant-quiz-result" hidden></div>
    </form>
  `;

  document.getElementById("quant-quiz-form").addEventListener("submit", (e) => {
    e.preventDefault();
    let score = 0;
    mod.quiz.forEach((q, qi) => {
      const picked = document.querySelector(`input[name="q-${qi}"]:checked`);
      const ok = picked && Number(picked.value) === q.answer;
      if (ok) score += 1;
      const exp = document.getElementById(`q-exp-${qi}`);
      exp.hidden = false;
      exp.className = `quant-q-explain ${ok ? "is-ok" : "is-err"}`;
      exp.innerHTML = `${ok ? "✓ Dobrze." : `✗ Poprawna odpowiedź: <b>${escapeHtml(q.options[q.answer])}</b>.`} ${escapeHtml(q.explain)}`;
    });
    const passed = quizPassed(score, mod.quiz.length);
    const resEl = document.getElementById("quant-quiz-result");
    resEl.hidden = false;
    resEl.className = `quant-quiz-result ${passed ? "is-ok" : "is-err"}`;
    if (passed) {
      state.completedModules.add(mod.id);
      saveProgress();
      updateHeaderAndSidebar();
      document.getElementById("quant-module-badge").textContent = "Ukończony ✓";
      resEl.innerHTML = `<strong>Rozdział ${mod.id} zaliczony (${score}/${mod.quiz.length})!</strong> Postęp został zapisany lokalnie.`;
    } else {
      resEl.innerHTML = `<strong>Wynik: ${score}/${mod.quiz.length}.</strong> Do zaliczenia potrzeba min. 70% — sprawdź wyjaśnienia powyżej i spróbuj ponownie.`;
    }
  });

  document.getElementById("goto-next-mod")?.addEventListener("click", () => {
    state.currentModuleId = nextMod.id;
    state.step = "theory";
    saveProgress();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.getElementById("goto-final-exam")?.addEventListener("click", () => {
    state.view = "exam";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

function renderExamView() {
  const ex = state.course.final_exam;
  document.getElementById("quant-module-number").textContent = "EGZAMIN KOŃCOWY · 43 PKT";
  document.getElementById("quant-module-title").textContent = ex.title;
  document.getElementById("quant-module-tagline").textContent = `Część A: ${ex.part_a.length} pytań zamkniętych (po 1 pkt) · Część B: ${ex.part_b.length} zadań obliczeniowych (po 2 pkt). Kalkulator dozwolony.`;
  document.getElementById("quant-module-badge").textContent = "Czas: 60:00";

  if (state.examTimer) clearInterval(state.examTimer);
  state.examSecondsLeft = (ex.time_minutes || 60) * 60;
  state.examTimer = setInterval(() => {
    if (state.view !== "exam") { clearInterval(state.examTimer); return; }
    state.examSecondsLeft = Math.max(0, state.examSecondsLeft - 1);
    const m = Math.floor(state.examSecondsLeft / 60);
    const s = state.examSecondsLeft % 60;
    const badge = document.getElementById("quant-module-badge");
    if (badge) badge.textContent = `Pozostało: ${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }, 1000);

  document.getElementById("quant-stage").innerHTML = `
    <form id="quant-final-exam-form" class="quant-quiz-form">
      <h3 class="quant-exam-sec">Część A · Pytania jednokrotnego wyboru (33 × 1 pkt)</h3>
      <div class="quant-exam-grid">
        ${ex.part_a.map((item, idx) => `
          <fieldset class="quant-card quant-quiz-q">
            <legend>Pytanie ${item.id}</legend>
            <p class="quant-ex-prompt">${escapeHtml(item.q)}</p>
            <div class="quant-radio-list">
              ${item.options.map((opt, oi) => `
                <label class="quant-radio-opt">
                  <input type="radio" name="exa-${idx}" value="${oi}" />
                  <span>${String.fromCharCode(65 + oi)}) ${escapeHtml(opt)}</span>
                </label>`).join("")}
            </div>
            <div class="quant-q-explain" id="exa-exp-${idx}" hidden></div>
          </fieldset>`).join("")}
      </div>

      <h3 class="quant-exam-sec" style="margin-top:20px;">Część B · Zadania obliczeniowe (5 × 2 pkt)</h3>
      <div class="quant-ex-list">
        ${ex.part_b.map((item, idx) => `
          <article class="quant-card quant-ex-card">
            <span class="quant-box-lbl">ZADANIE ${escapeHtml(item.id)} (2 PKT)</span>
            <p class="quant-ex-prompt">${escapeHtml(item.prompt)}</p>
            <div class="quant-ex-input-row">
              <input type="text" class="quant-ex-input" id="exb-${idx}" placeholder="Wpisz wynik liczbowy..." />
              ${item.unit ? `<span class="quant-ex-unit">${escapeHtml(item.unit)}</span>` : ""}
            </div>
            <div class="quant-q-explain" id="exb-exp-${idx}" hidden></div>
          </article>`).join("")}
      </div>

      <div class="quant-nav-footer">
        <button type="submit" class="training-primary-button">Zakończ test i oblicz ocenę (maks. 43 pkt)</button>
      </div>
      <div id="quant-exam-summary" class="quant-quiz-result" hidden></div>

      <article class="quant-card" style="margin-top:18px;">
        <span class="quant-box-lbl">PROJEKT NA ZALICZENIE</span>
        <h3>Twój pierwszy własny projekt ilościowy</h3>
        <p>${escapeHtml(ex.capstone_project)}</p>
      </article>
    </form>
  `;

  document.getElementById("quant-final-exam-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.examTimer) clearInterval(state.examTimer);
    let scoreA = 0, scoreB = 0;

    ex.part_a.forEach((item, idx) => {
      const picked = document.querySelector(`input[name="exa-${idx}"]:checked`);
      const ok = picked && Number(picked.value) === item.answer;
      if (ok) scoreA += 1;
      const el = document.getElementById(`exa-exp-${idx}`);
      el.hidden = false;
      el.className = `quant-q-explain ${ok ? "is-ok" : "is-err"}`;
      el.innerHTML = `${ok ? "✓ +1 pkt." : `✗ Poprawna: <b>${String.fromCharCode(65 + item.answer)}) ${escapeHtml(item.options[item.answer])}</b>.`} ${escapeHtml(item.explain)}`;
    });

    ex.part_b.forEach((item, idx) => {
      const val = document.getElementById(`exb-${idx}`).value;
      const ok = checkNumberAnswer(val, item.expected, item.tolerance, Boolean(item.abs_match));
      if (ok) scoreB += 2;
      const el = document.getElementById(`exb-exp-${idx}`);
      el.hidden = false;
      el.className = `quant-q-explain ${ok ? "is-ok" : "is-err"}`;
      el.innerHTML = `${ok ? "✓ +2 pkt." : "✗ 0 pkt."} <b>Klucz:</b> ${escapeHtml(item.solution)}`;
    });

    const total = scoreA + scoreB;
    const grade = ex.grading.find((g) => total >= g.min && total <= g.max) || ex.grading.at(-1);
    if (state.bestExamScore == null || total > state.bestExamScore) {
      state.bestExamScore = total;
      saveProgress();
      updateHeaderAndSidebar();
    }
    const sum = document.getElementById("quant-exam-summary");
    sum.hidden = false;
    sum.className = `quant-quiz-result ${total >= 29 ? "is-ok" : "is-err"}`;
    sum.innerHTML = `<strong>Wynik testu: ${total} / ${ex.max_points} pkt (Część A: ${scoreA}/33, Część B: ${scoreB}/10) — ${escapeHtml(grade.label)}.</strong><br/>${escapeHtml(grade.advice)}`;
    sum.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

function render() {
  disposeLabCharts();
  updateHeaderAndSidebar();
  renderStepsBar();

  if (state.view === "glossary") {
    renderGlossaryView();
    return;
  }
  if (state.view === "exam") {
    renderExamView();
    return;
  }

  const mod = currentModule();
  document.getElementById("quant-module-number").textContent = `ROZDZIAŁ ${mod.id} · ${mod.stage.toUpperCase()} · ~${mod.minutes} MIN`;
  document.getElementById("quant-module-title").textContent = mod.title;
  document.getElementById("quant-module-tagline").textContent = mod.tagline;
  document.getElementById("quant-module-badge").textContent = state.completedModules.has(mod.id) ? "Ukończony ✓" : "W trakcie";

  if (state.step === "theory") renderTheoryStep(mod);
  else if (state.step === "code") renderCodeStep(mod);
  else if (state.step === "lab") renderLabStep(mod);
  else if (state.step === "exercises") renderExercisesStep(mod);
  else renderQuizStep(mod);

  document.querySelectorAll("[data-goto-step]").forEach((btn) => btn.addEventListener("click", () => {
    state.step = btn.dataset.gotoStep;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
}

async function init() {
  try {
    const resp = await fetch("data/quant_course_full.json");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    state.course = await resp.json();
    loadProgress();

    document.getElementById("quant-title").textContent = state.course.title;
    document.getElementById("quant-disclaimer").textContent = state.course.disclaimer;
    document.getElementById("quant-origin").textContent = state.course.origin;

    document.getElementById("quant-module-list").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mod-id]");
      if (!btn) return;
      state.view = "module";
      state.currentModuleId = btn.dataset.modId;
      state.step = "theory";
      saveProgress();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    document.getElementById("quant-steps").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-step]");
      if (!btn) return;
      state.step = btn.dataset.step;
      render();
    });

    document.getElementById("quant-glossary-btn").addEventListener("click", () => {
      state.view = "glossary";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    document.getElementById("quant-exam-btn").addEventListener("click", () => {
      state.view = "exam";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    window.addEventListener("resize", () => {
      state.activeCharts.forEach((c) => { try { c.resize(); } catch { /* ignore */ } });
    });

    render();
  } catch (err) {
    document.getElementById("quant-stage").innerHTML = `<div class="quant-card">Nie udało się załadować kursu Quant: ${escapeHtml(err.message)}</div>`;
  }
}

init();
