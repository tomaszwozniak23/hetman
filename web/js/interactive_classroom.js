/**
 * HETMAN Interactive Classroom Engine (Step-by-Step Guided Workshop)
 * Dziala na obu kursach: quant_course.html oraz broker_course.html.
 * Format zajec: Wyklad Hetmana (1 konkretny klocek) -> Zadanie uzytkownika -> Podpowiedzi -> Rozwiazanie krok po kroku.
 */

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function renderLatexInto(el) {
  if (!el) return;
  if (window.katex && typeof window.katex.render === "function") {
    el.querySelectorAll("[data-tex]").forEach((node) => {
      const raw = String(node.dataset.tex || "").trim();
      if (!raw) return;
      try {
        window.katex.render(raw, node, {
          displayMode: node.dataset.display === "1",
          throwOnError: false,
        });
      } catch (_err) {
        node.textContent = raw;
      }
    });
  } else if (typeof window.renderMathInElement === "function") {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true },
        ],
        throwOnError: false,
      });
    } catch (_err) {
      // fallback
    }
  }
}


function formatFormulaHtml(f) {
  if (typeof f === "string") {
    return `<div class="hc-formula-row"><div data-tex="${esc(f)}" data-display="1">$$${esc(f)}$$</div></div>`;
  }
  if (f && typeof f === "object") {
    const label = f.label || f.name || f.title || "";
    const tex = f.latex || f.tex || f.formula || f.expr || f.expression || "";
    const note = f.note || f.desc || f.description || f.meaning || f.where || "";
    const texHtml = tex ? `<div data-tex="${esc(tex)}" data-display="1">$$${esc(tex)}$$</div>` : "";
    const lblHtml = label ? `<div class="hc-formula-lbl">${esc(label)}</div>` : "";
    const noteHtml = note ? `<div class="hc-formula-note">${esc(note)}</div>` : "";
    return `<div class="hc-formula-row">${lblHtml}${texHtml}${noteHtml}</div>`;
  }
  return "";
}

function formatComparisonHtml(comp) {
  if (!comp) return "";
  if (typeof comp === "string") return `<p>${esc(comp)}</p>`;
  if (Array.isArray(comp)) {
    const items = comp.map((item) => {
      if (typeof item === "string") return `<li>${esc(item)}</li>`;
      if (item && typeof item === "object") {
        const vals = Object.values(item).filter((v) => v !== null && v !== undefined && v !== "");
        return `<li>${vals.map((v, i) => (i === 0 ? `<strong>${esc(v)}</strong>` : esc(v))).join(" \u2014 ")}</li>`;
      }
      return "";
    }).filter(Boolean);
    return items.length ? `<ul>${items.join("")}</ul>` : "";
  }
  if (typeof comp === "object") {
    const title = comp.title || comp.heading || "";
    const headers = Array.isArray(comp.headers || comp.columns) ? (comp.headers || comp.columns) : null;
    const rows = Array.isArray(comp.rows || comp.items) ? (comp.rows || comp.items) : null;
    if (rows && rows.length) {
      const ths = headers ? `<thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>` : "";
      const trs = rows.map((r) => {
        const cells = Array.isArray(r) ? r : Object.values(r || {});
        return `<tr>${cells.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`;
      }).join("");
      return (title ? `<div class="hc-comp-title">${esc(title)}</div>` : "")
        + `<table class="hc-comp-table">${ths}<tbody>${trs}</tbody></table>`;
    }
    const pairs = Object.entries(comp).filter(([k]) => !["title", "heading"].includes(k));
    if (pairs.length) {
      return (title ? `<div class="hc-comp-title">${esc(title)}</div>` : "")
        + `<ul>${pairs.map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(Array.isArray(v) ? v.join(", ") : v)}</li>`).join("")}</ul>`;
    }
  }
  return "";
}

function normalizeCalcInput(raw) {
  const cleaned = String(raw ?? "").trim().replace(/\s+/g, "").replace(",", ".").replace("%", "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Składa moduł kursu w przeplataną ścieżkę: Wykład -> Zadanie -> Wykład -> Zadanie -> Podsumowanie.
 */
export function buildClassroomSequence(courseType, mod) {
  if (!mod) return [];
  const lessons = Array.isArray(mod.lessons) ? mod.lessons : [];
  const tasks = [];

  if (courseType === "quant") {
    for (const ex of mod.exercises || []) {
      tasks.push({
        kind: "calc",
        id: ex.id || `ex_${tasks.length}`,
        title: "Zadanie obliczeniowe — Twoja kolej",
        prompt: ex.prompt || "",
        expected: Number(ex.expected),
        tolerance: Number(ex.tolerance ?? 0.05),
        unit: ex.unit || "",
        hint1: "Wypisz dane wej\u015bciowe z tre\u015bci i sprawd\u017a jednostki (np. % vs u\u0142amek dziesi\u0119tny).",
        hint2: ex.hint_latex || (lessons[0]?.formulas?.[0] ? `Skorzystaj ze wzoru z lekcji: ${typeof lessons[0].formulas[0] === "string" ? lessons[0].formulas[0] : (lessons[0].formulas[0].latex || lessons[0].formulas[0].formula || lessons[0].formulas[0].label || "")}` : "Rozbij obliczenie na dwa proste kroki po\u015brednie."),
        solutionSteps: Array.isArray(ex.solution) ? ex.solution : [String(ex.solution || "Sprawd\u017a podstawienie do wzoru.")],
      });
    }
    for (const q of mod.quiz || []) {
      tasks.push({
        kind: "mcq",
        id: q.id || `q_${tasks.length}`,
        title: "Sprawd\u017a intuicj\u0119 (mini-quiz)",
        prompt: q.q || q.question || "",
        options: Array.isArray(q.options) ? q.options : [],
        correctIndex: Number(q.answer ?? q.correct ?? 0),
        hint1: "Odrzu\u0107 najpierw odpowiedzi skrajne lub sprzeczne z definicj\u0105 z poprzedniego kroku.",
        hint2: "Zastan\u00f3w si\u0119, co si\u0119 zmienia w praktyce na rynku, gdy ruszysz g\u0142\u00f3wnym parametrem ze wzoru.",
        explanation: q.explain || q.explanation || "",
      });
    }
  } else {
    for (const ex of mod.calc_exercises || []) {
      tasks.push({
        kind: "calc",
        id: ex.id || `bex_${tasks.length}`,
        title: ex.title ? `Zadanie: ${ex.title}` : "Zadanie obliczeniowe MPW",
        prompt: ex.prompt || "",
        inputs: ex.inputs || null,
        expected: Number(ex.expected),
        tolerance: Number(ex.tolerance ?? 0.05),
        unit: ex.unit || "",
        hint1: "Spisz parametry z tre\u015bci, pilnuj okresu kapitalizacji / liczby dni w roku i zaokr\u0105glaj dopiero ko\u0144cowy wynik.",
        hint2: ex.hint_latex || "Zastosuj g\u0142\u00f3wny wz\u00f3r z wyk\u0142adu i przelicz procenty na u\u0142amek dziesi\u0119tny.",
        solutionSteps: Array.isArray(ex.solution_steps) ? ex.solution_steps : [String(ex.solution_steps || "")],
      });
    }
    for (const dec of mod.decisions || []) {
      tasks.push({
        kind: "mcq",
        id: dec.id || `bdec_${tasks.length}`,
        title: "Case study decyzyjne — co robisz jako makler?",
        prompt: dec.scenario || "",
        options: Array.isArray(dec.options) ? dec.options : [],
        correctIndex: Number(dec.correct_option ?? 0),
        hint1: "Pomy\u015bl najpierw o wymogach regulacyjnych (KNF / najlepsza egzekucja / ochrona klienta) i ryzyku operacyjnym.",
        hint2: "Wybierz opcj\u0119, kt\u00f3ra minimalizuje konflikt interes\u00f3w i trzyma si\u0119 twardej procedury.",
        explanation: dec.analysis || "",
      });
    }
    for (const q of (mod.quiz || []).slice(0, 4)) {
      tasks.push({
        kind: "mcq",
        id: q.id || `bq_${tasks.length}`,
        title: "Pytanie w stylu egzaminu MPW",
        prompt: q.question || q.q || "",
        options: Array.isArray(q.options) ? q.options : [],
        correctIndex: Number(q.correct ?? q.answer ?? 0),
        hint1: "Uwa\u017caj na typowe s\u0142owa-pu\u0142apki egzaminacyjne (\u201ezawsze\u201d, \u201ewy\u0142\u0105cznie\u201d, \u201enigdy\u201d).",
        hint2: "Wr\u00f3\u0107 my\u015blami do ramki \u201ePu\u0142apka egzaminacyjna\u201d z wyk\u0142adu Hetmana.",
        explanation: q.explanation || q.explain || "",
      });
    }
  }

  // Przeplatanie: 1 lekcja -> 1 zadanie (jak na prawdziwych zajeciach)
  const seq = [];
  let li = 0;
  let ti = 0;
  while (li < lessons.length || ti < tasks.length) {
    if (li < lessons.length) {
      seq.push({ kind: "lecture", id: `lec_${li}`, index: li + 1, lesson: lessons[li] });
      li += 1;
    }
    if (ti < tasks.length) {
      seq.push(tasks[ti]);
      ti += 1;
    }
  }
  seq.push({ kind: "summary", id: "summary" });
  return seq;
}

function initClassroom() {
  const isQuant = Boolean(document.getElementById("quant-main-panel"));
  const isBroker = Boolean(document.getElementById("course-steps") && document.getElementById("course-content"));
  if (!isQuant && !isBroker) return;

  const courseType = isQuant ? "quant" : "broker";
  const dataUrl = isQuant ? "data/quant_course_full.json" : "data/broker_course_full.json";
  const storageKey = isQuant ? "hetman.quant_course.v1" : "hetman.broker_course.v2";
  const mainPanel = isQuant ? document.getElementById("quant-main-panel") : document.getElementById("course-steps")?.parentElement;
  const legacyStepsEl = isQuant ? document.getElementById("quant-steps") : document.getElementById("course-steps");
  const legacyStageEl = isQuant ? document.getElementById("quant-stage") : document.getElementById("course-content");
  const modTitleEl = isQuant ? document.getElementById("quant-module-title") : document.getElementById("course-module-title");
  const modListEl = isQuant ? document.getElementById("quant-module-list") : document.getElementById("course-module-list");

  if (!mainPanel || !legacyStepsEl || !legacyStageEl || mainPanel.dataset.hcMounted === "1") return;
  mainPanel.dataset.hcMounted = "1";

  let courseData = null;
  let activeModIdx = 0;
  let classroomMode = true; // domyslnie aktywne Zajecia krok po kroku!
  let currentStepIdx = 0;
  // Stan per modul: { [stepId]: { solved, passed, picked, inputVal, hintsShown, showSolution } }
  const stepStatesByMod = new Map();

  // Wstawiamy belke przelacznika trybu + host warsztatu zaraz nad starymi zakladkami
  const modeBar = document.createElement("div");
  modeBar.className = "hc-mode-bar";
  modeBar.id = "hc-mode-bar";
  modeBar.innerHTML =
    `<div class="hc-mode-left">`
    + `<div class="hc-mode-pill-group" role="tablist" aria-label="Tryb nauki">`
    + `<button type="button" class="hc-mode-btn is-active" data-hc-mode="classroom" aria-selected="true">Zaj\u0119cia z Hetmanem (Krok po kroku)</button>`
    + `<button type="button" class="hc-mode-btn" data-hc-mode="classic" aria-selected="false">Widok klasyczny (Notatki, Kod &amp; Lab)</button>`
    + `</div>`
    + `<span class="hc-mode-hint">Najpierw krotkie wyja\u015bnienie \u2192 od razu Twoje zadanie \u2192 podpowiedzi i rozwi\u0105zanie</span>`
    + `</div>`;

  const host = document.createElement("section");
  host.id = "hetman-classroom-host";
  host.className = "hc-shell";
  host.setAttribute("aria-label", "Zajecia krok po kroku z Hetmanem");

  legacyStepsEl.parentElement.insertBefore(modeBar, legacyStepsEl);
  legacyStepsEl.parentElement.insertBefore(host, legacyStepsEl);

  function syncLegacyVisibility() {
    document.body.classList.toggle("hc-classroom-active", classroomMode);
    host.hidden = !classroomMode;
    legacyStepsEl.style.display = classroomMode ? "none" : "";
    legacyStageEl.style.display = classroomMode ? "none" : "";
    modeBar.querySelectorAll("[data-hc-mode]").forEach((btn) => {
      const act = (btn.dataset.hcMode === "classroom") === classroomMode;
      btn.classList.toggle("is-active", act);
      btn.setAttribute("aria-selected", String(act));
    });
  }

  function getModStateMap(modId) {
    if (!stepStatesByMod.has(modId)) stepStatesByMod.set(modId, {});
    return stepStatesByMod.get(modId);
  }

  function markModuleCompletedInStorage(modId) {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "{}");
      const list = Array.isArray(raw.completedModules) ? raw.completedModules : [];
      if (!list.includes(modId)) {
        list.push(modId);
        raw.completedModules = list;
        localStorage.setItem(storageKey, JSON.stringify(raw));
      }
    } catch (_err) {
      // ignore
    }
  }

  function renderCurrentStep() {
    syncLegacyVisibility();
    if (!classroomMode || !courseData?.modules?.length) return;

    const mod = courseData.modules[activeModIdx] || courseData.modules[0];
    const seq = buildClassroomSequence(courseType, mod);
    if (!seq.length) return;
    currentStepIdx = Math.max(0, Math.min(seq.length - 1, currentStepIdx));

    const stMap = getModStateMap(mod.id);
    const step = seq[currentStepIdx];
    const st = stMap[step.id] || (stMap[step.id] = { solved: false, passed: false, picked: null, inputVal: "", hintsShown: 0, showSolution: false });

    const totalTasks = seq.filter((s) => s.kind === "calc" || s.kind === "mcq").length;
    const passedTasks = seq.filter((s) => (s.kind === "calc" || s.kind === "mcq") && stMap[s.id]?.passed).length;

    const railHtml = seq
      .map((s, idx) => {
        const isAct = idx === currentStepIdx;
        const isTask = s.kind === "calc" || s.kind === "mcq";
        const isDone = s.kind === "lecture" ? Boolean(stMap[s.id]?.solved) : Boolean(stMap[s.id]?.passed);
        const lbl = s.kind === "lecture" ? `W${s.index}` : s.kind === "summary" ? "FINA\u0141" : `ZAD`;
        return `<button type="button" class="hc-step-dot${isAct ? " is-active" : ""}${isDone ? " is-done" : ""}${isTask ? " is-task" : ""}" data-hc-jump="${idx}">${idx + 1}. ${lbl}</button>`;
      })
      .join("");

    let bodyHtml = "";

    if (step.kind === "lecture") {
      const l = step.lesson || {};
      const formulas = Array.isArray(l.formulas) ? l.formulas : [];
      const stepsArr = Array.isArray(l.steps) ? l.steps : [];
      const plainText = l.plain || "";
      const whatText = l.what || l.body || "";
      const whyText = l.why || l.finance_use || "";
      const compHtml = formatComparisonHtml(l.comparison);
      const trapText = l.trap || l.exam_trap || "";

      const rightBoxTitle = whyText
        ? "Po co to na rynku i jak dzia\u0142a"
        : compHtml
          ? "Por\u00f3wnanie i rozr\u00f3\u017cnienie (klucz na egzamin)"
          : l.example
            ? "Przyk\u0142ad praktyczny"
            : "";
      const rightBoxBody = whyText
        ? `<p>${esc(whyText)}</p>`
        : compHtml
          ? compHtml
          : l.example
            ? `<p>${esc(l.example)}</p>`
            : "";

      const mainContentHtml = rightBoxBody
        ? `<div class="hc-2col"><div class="hc-box"><h4>Co musisz wiedzie\u0107</h4><p>${esc(whatText)}</p></div><div class="hc-box"><h4>${rightBoxTitle}</h4>${rightBoxBody}</div></div>`
        : `<div class="hc-box" style="margin-bottom:16px;"><h4>Co musisz wiedzie\u0107</h4><p>${esc(whatText)}</p></div>`;

      bodyHtml =
        `<span class="hc-role-badge is-mentor">HETMAN MENTOR \u00b7 KROK ${currentStepIdx + 1} Z ${seq.length} \u00b7 WYK\u0141AD</span>`
        + `<h3 class="hc-step-title">${esc(l.title || `Temat ${step.index}`)}</h3>`
        + (plainText ? `<div class="hc-plain-callout"><span>Po ludzku (esencja w 1 zdaniu)</span>${esc(plainText)}</div>` : "")
        + mainContentHtml
        + (formulas.length
          ? `<div class="hc-formula-strip">${formulas.map((f) => formatFormulaHtml(f)).join("")}</div>`
          : "")
        + (l.example && whyText ? `<div class="hc-box" style="margin-bottom:12px;"><h4>Przyk\u0142ad liczbowy Hetmana</h4><p>${esc(l.example)}</p></div>` : "")
        + (stepsArr.length ? `<div class="hc-box" style="margin-bottom:12px;"><h4>Algorytm my\u015blenia krok po kroku</h4><ol>${stepsArr.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></div>` : "")
        + (trapText ? `<div class="hc-trap-box"><strong>Pu\u0142apka, na kt\u00f3rej wyk\u0142ada si\u0119 wi\u0119kszo\u015b\u0107</strong>${esc(trapText)}</div>` : "");
    } else if (step.kind === "calc") {
      const hintsHtml = [];
      if (st.hintsShown >= 1) {
        hintsHtml.push(`<div class="hc-hint-box"><strong>Podpowied\u017a 1 (od czego zacz\u0105\u0107):</strong> ${esc(step.hint1)}</div>`);
      }
      if (st.hintsShown >= 2) {
        hintsHtml.push(`<div class="hc-hint-box"><strong>Podpowied\u017a 2 (wz\u00f3r / trop):</strong> <span data-tex="${esc(step.hint2)}">${esc(step.hint2)}</span></div>`);
      }

      let fbHtml = "";
      if (st.solved) {
        if (st.passed) {
          fbHtml = `<div class="hc-feedback-box is-ok"><strong>Brawo! Dobra odpowied\u017a.</strong> Tw\u00f3j wynik (<b>${esc(st.inputVal)} ${esc(step.unit)}</b>) mie\u015bci si\u0119 w tolerancji (oczekiwane: <b>${step.expected} ${esc(step.unit)}</b>).</div>`;
        } else {
          const userN = normalizeCalcInput(st.inputVal);
          const dir = userN !== null ? (userN > step.expected ? "Tw\u00f3j wynik jest za wysoki" : "Tw\u00f3j wynik jest za niski") : "Wpisz poprawn\u0105 liczb\u0119";
          fbHtml = `<div class="hc-feedback-box is-err"><strong>Jeszcze nie to \u2014 ${dir}.</strong> Spr\u00f3buj poprawi\u0107 obliczenie, kliknij Podpowied\u017a albo popro\u015b Hetmana o pe\u0142ne rozwi\u0105zanie krok po kroku.</div>`;
        }
      }

      const solHtml = st.showSolution || st.passed
        ? `<div class="hc-solution-walkthrough"><h5>Hetman t\u0142umaczy rozwi\u0105zanie krok po kroku</h5><ol class="profiler-list" style="margin:0;padding-left:18px;color:#d6dde8;">${step.solutionSteps.filter(Boolean).map((s) => `<li>${esc(s)}</li>`).join("")}</ol><p style="margin:8px 0 0;font-family:var(--font-mono);color:#089981;">Wynik ko\u0144cowy: <strong>${step.expected} ${esc(step.unit)}</strong></p></div>`
        : "";

      bodyHtml =
        `<span class="hc-role-badge is-student">TWOJA KOLEJ \u00b7 KROK ${currentStepIdx + 1} Z ${seq.length} \u00b7 ZADANIE OBLICZENIOWE</span>`
        + `<h3 class="hc-step-title">${esc(step.title)}</h3>`
        + `<div class="hc-task-prompt">${esc(step.prompt)}</div>`
        + `<div class="hc-calc-row">`
        + `<input id="hc-calc-input" class="hc-calc-input" type="text" inputmode="decimal" placeholder="Wpisz sw\u00f3j wynik..." value="${esc(st.inputVal)}" />`
        + (step.unit ? `<span class="hc-unit-tag">${esc(step.unit)}</span>` : "")
        + `<button type="button" id="hc-check-calc-btn" class="btn-term-solid">Sprawd\u017a moj\u0105 odpowied\u017a</button>`
        + `</div>`
        + `<div class="hc-mentor-tools">`
        + `<button type="button" id="hc-hint-btn" class="btn-term">${st.hintsShown === 0 ? "Podpowied\u017a 1 od Hetmana" : st.hintsShown === 1 ? "Podpowied\u017a 2 (wz\u00f3r)" : "Pokazano obie podpowiedzi"}</button>`
        + `<button type="button" id="hc-reveal-sol-btn" class="btn-term">Poka\u017c rozwi\u0105zanie krok po kroku</button>`
        + `</div>`
        + hintsHtml.join("")
        + fbHtml
        + solHtml;
    } else if (step.kind === "mcq") {
      const letters = ["A", "B", "C", "D", "E"];
      const optsHtml = step.options
        .map((opt, idx) => {
          let cls = "hc-opt-btn";
          if (st.solved) {
            if (idx === step.correctIndex) cls += " is-correct";
            else if (idx === st.picked && idx !== step.correctIndex) cls += " is-wrong";
          } else if (idx === st.picked) {
            cls += " is-picked";
          }
          return `<button type="button" class="${cls}" data-hc-opt="${idx}"><span class="hc-opt-letter">${letters[idx] || idx + 1}</span><span>${esc(opt)}</span></button>`;
        })
        .join("");

      const hintsHtml = [];
      if (st.hintsShown >= 1) hintsHtml.push(`<div class="hc-hint-box"><strong>Podpowied\u017a 1:</strong> ${esc(step.hint1)}</div>`);
      if (st.hintsShown >= 2) hintsHtml.push(`<div class="hc-hint-box"><strong>Podpowied\u017a 2:</strong> ${esc(step.hint2)}</div>`);

      let fbHtml = "";
      if (st.solved) {
        fbHtml = st.passed
          ? `<div class="hc-feedback-box is-ok"><strong>Celnie!</strong> Dobrze wy\u0142apa\u0142e\u015b mechanizm.</div>`
          : `<div class="hc-feedback-box is-err"><strong>Tym razem pud\u0142o.</strong> Poprawna odpowied\u017a to <b>${letters[step.correctIndex] || step.correctIndex + 1}</b> \u2014 przeczytaj poni\u017csze wyja\u015bnienie Hetmana, \u017ceby ten b\u0142\u0105d ju\u017c nie wr\u00f3ci\u0142.</div>`;
      }

      const solHtml = st.solved || st.showSolution
        ? `<div class="hc-solution-walkthrough"><h5>Hetman t\u0142umaczy dlaczego</h5><p style="margin:0;color:#d6dde8;font-size:13.2px;line-height:1.58;">${esc(step.explanation || "Zwr\u00f3\u0107 uwag\u0119 na za\u0142o\u017cenia podane w tre\u015bci zadania.")}</p></div>`
        : "";

      bodyHtml =
        `<span class="hc-role-badge is-student">TWOJA KOLEJ \u00b7 KROK ${currentStepIdx + 1} Z ${seq.length} \u00b7 DECYZJA / QUIZ</span>`
        + `<h3 class="hc-step-title">${esc(step.title)}</h3>`
        + `<div class="hc-task-prompt">${esc(step.prompt)}</div>`
        + `<div class="hc-options-list">${optsHtml}</div>`
        + `<div class="hc-mentor-tools">`
        + `<button type="button" id="hc-check-mcq-btn" class="btn-term-solid"${st.picked === null ? " disabled" : ""}>Zatwierd\u017a wyb\u00f3r</button>`
        + `<button type="button" id="hc-hint-btn" class="btn-term">${st.hintsShown === 0 ? "Podpowied\u017a 1" : st.hintsShown === 1 ? "Podpowied\u017a 2" : "Pokazano podpowiedzi"}</button>`
        + `</div>`
        + hintsHtml.join("")
        + fbHtml
        + solHtml;
    } else {
      const pct = totalTasks ? Math.round((passedTasks / totalTasks) * 100) : 100;
      const hasNextMod = activeModIdx < courseData.modules.length - 1;
      markModuleCompletedInStorage(mod.id);
      bodyHtml =
        `<span class="hc-role-badge is-mentor">PODSUMOWANIE ZAJ\u0118\u0106 \u00b7 MODU\u0141 UKO\u0143CZONY</span>`
        + `<h3 class="hc-step-title">Dobra robota! Przeszed\u0142e\u015b rozdzia\u0142: ${esc(mod.title)}</h3>`
        + `<div class="hc-plain-callout"><span>Tw\u00f3j wynik z aktywnych zada\u0144</span>Zaliczono <strong>${passedTasks} / ${totalTasks}</strong> zada\u0144 (${pct}%). Modu\u0142 zosta\u0142 zapisany w Twoim lokalnym post\u0119pie.</div>`
        + `<div class="hc-mentor-tools">`
        + `<button type="button" id="hc-open-classic-lab" class="btn-term">Otw\u00f3rz Laboratorium na \u017cywo / Kod Pythona</button>`
        + (hasNextMod ? `<button type="button" id="hc-next-module-btn" class="btn-term-solid">Przejd\u017a do nast\u0119pnego rozdzia\u0142u &rarr;</button>` : "")
        + `</div>`;
    }

    const nextLabel = step.kind === "lecture"
      ? "Rozumiem \u2014 przejd\u017a do zadania &rarr;"
      : currentStepIdx === seq.length - 1
        ? "Koniec modu\u0142u"
        : "Nast\u0119pny krok &rarr;";

    host.innerHTML =
      `<div class="hc-progress-card">`
      + `<div class="hc-progress-top">`
      + `<span>Zaj\u0119cia: <strong>${esc(mod.title)}</strong> \u00b7 Krok ${currentStepIdx + 1} / ${seq.length}</span>`
      + `<span class="hc-score-chip">Zaliczono zada\u0144: ${passedTasks} / ${totalTasks}</span>`
      + `</div>`
      + `<div class="hc-step-rail">${railHtml}</div>`
      + `</div>`
      + `<article class="hc-stage-card">`
      + bodyHtml
      + `<div class="hc-nav-footer">`
      + `<button type="button" id="hc-prev-step-btn" class="btn-term"${currentStepIdx === 0 ? " disabled" : ""}>&larr; Poprzedni krok</button>`
      + `<span class="hc-mode-hint">${step.kind === "lecture" ? "Przeczytaj ten 1 klocek i kliknij dalej, aby prze\u0107wiczy\u0107 go na zadaniu." : "Najpierw spr\u00f3buj sam \u2014 dopiero potem zagl\u0105daj w rozwi\u0105zanie."}</span>`
      + `<button type="button" id="hc-next-step-btn" class="btn-term-solid"${currentStepIdx === seq.length - 1 ? " disabled" : ""}>${nextLabel}</button>`
      + `</div>`
      + `</article>`;

    renderLatexInto(host);
  }

  // Obsluga klikniec w tryb nauki
  modeBar.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-hc-mode]");
    if (!btn) return;
    classroomMode = btn.dataset.hcMode === "classroom";
    renderCurrentStep();
  });

  // Obsluga interakcji wewnatrz Zajec
  host.addEventListener("click", (ev) => {
    if (!courseData?.modules?.length) return;
    userHasInteracted = true;
    const mod = courseData.modules[activeModIdx] || courseData.modules[0];
    const seq = buildClassroomSequence(courseType, mod);
    const step = seq[currentStepIdx];
    const stMap = getModStateMap(mod.id);
    const st = stMap[step.id] || (stMap[step.id] = { solved: false, passed: false, picked: null, inputVal: "", hintsShown: 0, showSolution: false });

    const jumpBtn = ev.target.closest("[data-hc-jump]");
    if (jumpBtn) {
      currentStepIdx = Number(jumpBtn.dataset.hcJump) || 0;
      renderCurrentStep();
      return;
    }

    const optBtn = ev.target.closest("[data-hc-opt]");
    if (optBtn && step.kind === "mcq") {
      st.picked = Number(optBtn.dataset.hcOpt);
      st.solved = false;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-check-mcq-btn") && step.kind === "mcq" && st.picked !== null) {
      st.solved = true;
      st.passed = st.picked === step.correctIndex;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-check-calc-btn") && step.kind === "calc") {
      const inp = host.querySelector("#hc-calc-input");
      st.inputVal = inp ? inp.value : "";
      const num = normalizeCalcInput(st.inputVal);
      st.solved = true;
      const tol = Math.max(Math.abs(step.tolerance || 0.05), Math.abs(step.expected) * 0.015);
      st.passed = num !== null && Math.abs(num - step.expected) <= tol;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-hint-btn")) {
      st.hintsShown = Math.min(2, (st.hintsShown || 0) + 1);
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-reveal-sol-btn")) {
      st.showSolution = true;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-prev-step-btn") && currentStepIdx > 0) {
      currentStepIdx -= 1;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-next-step-btn") && currentStepIdx < seq.length - 1) {
      if (step.kind === "lecture") st.solved = true;
      currentStepIdx += 1;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-open-classic-lab")) {
      classroomMode = false;
      renderCurrentStep();
      return;
    }

    if (ev.target.closest("#hc-next-module-btn")) {
      const nextIdx = Math.min(courseData.modules.length - 1, activeModIdx + 1);
      activeModIdx = nextIdx;
      currentStepIdx = 0;
      // Zsynchronizuj rowniez boczne menu kursu
      const sideButtons = modListEl?.querySelectorAll("button");
      if (sideButtons && sideButtons[nextIdx]) sideButtons[nextIdx].click();
      renderCurrentStep();
    }
  });

  // Synchronizacja po kliknieciu rozdzialu w bocznym menu
  let userHasInteracted = false;
  function syncActiveModuleFromDom(fromSidebarClick = false) {
    if (!courseData?.modules?.length || !modTitleEl) return;
    const t = (modTitleEl.textContent || "").trim();
    const idx = courseData.modules.findIndex((m) => String(m.title || "").trim() === t);
    if (idx >= 0 && idx !== activeModIdx) {
      if (!fromSidebarClick && userHasInteracted) return;
      activeModIdx = idx;
      currentStepIdx = 0;
      renderCurrentStep();
    }
  }

  modListEl?.addEventListener("click", () => {
    setTimeout(() => syncActiveModuleFromDom(true), 40);
  });

  // Jesli uzytkownik kliknie Egzamin koncowy lub Slowniczek w bocznym menu — automatycznie przejdz do klasycznego widoku
  document.getElementById("quant-exam-btn")?.addEventListener("click", () => {
    classroomMode = false;
    syncLegacyVisibility();
  });
  document.getElementById("quant-glossary-btn")?.addEventListener("click", () => {
    classroomMode = false;
    syncLegacyVisibility();
  });
  document.getElementById("course-exam-launch")?.addEventListener("click", () => {
    classroomMode = false;
    syncLegacyVisibility();
  });

  if (modTitleEl && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => syncActiveModuleFromDom()).observe(modTitleEl, { childList: true, characterData: true, subtree: true });
  }

  fetch(dataUrl)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      courseData = data;
      syncActiveModuleFromDom();
      renderCurrentStep();
    })
    .catch(() => {
      classroomMode = false;
      syncLegacyVisibility();
    });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initClassroom());
  } else {
    initClassroom();
  }
}
