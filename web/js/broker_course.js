import {
  blackScholes,
  bondPrice,
  futureValue,
  fraSettlement,
  gordonGrowthValue,
  incomePropertyValue,
  portfolioVariance,
  wacc,
  expectedAfterTaxReturn,
} from "./course_math.js";
import { countCompletedModules, quizPassed } from "./course_progress.js";

const STORAGE_KEY = "hetman.broker_course.v2";
const STEPS = [
  ["overview", "Cel modułu"],
  ["lesson-0", "Lekcja 1"],
  ["lesson-1", "Lekcja 2"],
  ["laboratory", "Laboratorium"],
  ["exercises", "Zadania"],
  ["decisions", "Decyzje"],
  ["flashcards", "Fiszki"],
  ["quiz", "Quiz"],
];
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const formatNumber = (value, digits = 2) => new Intl.NumberFormat("pl-PL", {
  minimumFractionDigits: 0,
  maximumFractionDigits: digits,
}).format(value);

let course;
let moduleIndex = 0;
let activeStep = "overview";
let progress = { completedModules: [], completedActivities: [], masteredCards: [] };
let progressReadOnly = false;
let flashIndex = 0;
let questionSession = [];
let questionIndex = 0;
let questionScore = 0;
let examMode = false;
let chartInstance;

const moduleList = document.getElementById("course-module-list");
const content = document.getElementById("course-content");
const status = document.getElementById("course-status");

function saveProgress() {
  if (!progressReadOnly) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (error) {
      status.textContent = `Nie udało się zapisać postępu: ${error.message}`;
      status.classList.add("is-error");
      console.error("Nie udało się zapisać postępu kursu.", error);
    }
  }
  renderProgress();
  renderModuleList();
}

function loadProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    progress = {
      completedModules: Array.isArray(stored.completedModules) ? stored.completedModules : [],
      completedActivities: Array.isArray(stored.completedActivities) ? stored.completedActivities : [],
      masteredCards: Array.isArray(stored.masteredCards) ? stored.masteredCards : [],
      currentModule: stored.currentModule,
    };
  } catch (error) {
    progressReadOnly = true;
    status.textContent = "Zapisany postęp jest uszkodzony i nie został nadpisany. Możesz kontynuować bez zapisywania.";
    status.classList.add("is-error");
    console.error("Nie udało się odczytać postępu kursu.", error);
  }
}

function renderProgress() {
  const total = course?.modules.length || 0;
  const completed = countCompletedModules(course.modules, progress.completedModules);
  const percent = total ? Math.round((completed / total) * 100) : 0;
  document.getElementById("course-progress-value").textContent = `${percent}%`;
  document.getElementById("course-progress-bar").style.width = `${percent}%`;
  document.getElementById("course-progress-count").textContent = `${completed} z ${total} modułów ukończonych`;
}

function activeModule() {
  return course.modules[moduleIndex];
}

function renderModuleList() {
  moduleList.innerHTML = course.modules.map((module, index) => {
    const isActive = index === moduleIndex;
    const isComplete = progress.completedModules.includes(module.id);
    return `<button type="button" class="course-module-link ${isActive ? "is-active" : ""} ${isComplete ? "is-complete" : ""}" data-module-index="${index}" aria-current="${isActive ? "step" : "false"}">
      <span class="course-module-index">${module.id}</span><span>${escapeHtml(module.title)}</span><i aria-hidden="true">${isComplete ? "✓" : ""}</i>
    </button>`;
  }).join("");
  moduleList.querySelectorAll("[data-module-index]").forEach((button) => {
    button.addEventListener("click", () => {
      moduleIndex = Number(button.dataset.moduleIndex);
      progress.currentModule = activeModule().id;
      saveProgress();
      activeStep = "overview";
      flashIndex = 0;
      renderModule();
    });
  });
}

function renderModule() {
  const module = activeModule();
  document.getElementById("course-module-number").textContent = `Moduł ${module.id} · ${module.intro.minutes} min`;
  document.getElementById("course-module-title").textContent = module.title;
  document.getElementById("course-module-intro").textContent = module.intro.points.join(" ");
  document.getElementById("course-module-progress").textContent = progress.completedModules.includes(module.id) ? "Ukończony ✓" : "W toku";
  renderModuleList();
  renderSteps();
  renderStepContent();
}

function renderSteps() {
  const nav = document.getElementById("course-steps");
  const steps = [
    STEPS[0],
    ...activeModule().lessons.map((_, index) => [`lesson-${index}`, `Lekcja ${index + 1}`]),
    ...STEPS.slice(3),
  ];
  nav.innerHTML = steps.map(([id, label]) => `<button type="button" class="course-step ${activeStep === id ? "is-active" : ""}" data-course-step="${id}" aria-current="${activeStep === id ? "step" : "false"}">${label}</button>`).join("");
  nav.querySelectorAll("[data-course-step]").forEach((button) => {
    button.addEventListener("click", () => {
      activeStep = button.dataset.courseStep;
      renderSteps();
      renderStepContent();
    });
  });
}

function renderFormula(formula) {
  return `<div class="course-formula"><span>${escapeHtml(formula.label)}</span><div>\\(${escapeHtml(formula.latex.replace(/\\\\/g, "\\"))}\\)</div></div>`;
}

function renderLesson(lesson, index) {
  const comparison = lesson.comparison
    ? `<div class="course-comparison"><table><thead><tr>${lesson.comparison.headers.map((value) => `<th>${escapeHtml(value)}</th>`).join("")}</tr></thead><tbody>${lesson.comparison.rows.map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
    : "";
  return `<article class="course-lesson">
    <div class="course-section-label">Lekcja ${index + 1}</div>
    <h3>${escapeHtml(lesson.title)}</h3>
    <p>${escapeHtml(lesson.body)}</p>
    <div class="course-formulas">${lesson.formulas.map(renderFormula).join("")}</div>
    ${comparison}
    <aside class="course-trap"><strong>Uwaga egzaminacyjna</strong><p>${escapeHtml(lesson.exam_trap)}</p></aside>
    <button class="training-secondary-button" type="button" data-complete="${activeModule().id}-lesson-${index}">Oznacz lekcję jako przerobioną</button>
  </article>`;
}

function renderOverview() {
  const module = activeModule();
  const done = progress.completedModules.includes(module.id);
  return `<section class="course-overview">
    <div class="course-overview-card"><span>Cel nauki</span><ul>${module.intro.points.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul></div>
    <div class="course-overview-grid">
      <div><strong>${module.lessons.length}</strong><span>lekcje</span></div>
      <div><strong>${module.calc_exercises.length}</strong><span>zadania obliczeniowe</span></div>
      <div><strong>${module.decisions.length}</strong><span>case'y decyzyjne</span></div>
      <div><strong>${module.quiz.length}</strong><span>pytania kontrolne</span></div>
    </div>
    <p class="course-synthetic-note">Treść kursu jest autorskim materiałem edukacyjnym. Przykłady liczbowe są dydaktyczne, nie opisują rekomendacji ani prognoz rynkowych.</p>
    <p>${done ? "Poziom ukończony ✓" : "Aby zaliczyć poziom, zdobądź co najmniej 70% w quizie."} ${course.modules[moduleIndex + 1] ? `Dalej: ${escapeHtml(course.modules[moduleIndex + 1].title)}.` : "To ostatni poziom kursu."}</p>
  </section>`;
}

const LAB_PARAMETERS = {
  "01": ["Stopa kontraktowa FRA", 1, 10, 0.1, 5, "%"],
  "02": ["Stopa roczna", 1, 20, 0.5, 8, "%"],
  "03": ["Kupon roczny", 0, 15, 0.5, 6, "%"],
  "04": ["Dywidenda w następnym roku", 1, 20, 0.5, 5, "zł"],
  "05": ["Współczynnik awersji do strat", 1, 4, 0.1, 2.2, "×"],
  "06": ["Korelacja aktywów", -1, 1, 0.1, 0, ""],
  "07": ["Zmienność", 5, 60, 1, 16, "%"],
  "08": ["Koszt kapitału własnego", 5, 25, 0.5, 12, "%"],
  "09": ["Roczny NOI", 50000, 250000, 5000, 125000, "zł"],
  "10": ["Oczekiwany zwrot akcji", 0, 20, 0.5, 8, "%"],
};

function makeLabOption(module, parameter = LAB_PARAMETERS[module.id][4]) {
  const moduleId = module.id;
  const x = [];
  let title = "";
  let seriesName = "";
  let values = [];
  let yName = "";

  if (moduleId === "01") {
    title = "Rozliczenie FRA w zależności od stopy referencyjnej";
    seriesName = "Rozliczenie";
    yName = "zł";
    for (let rate = 0.02; rate <= 0.0801; rate += 0.005) {
      x.push(`${(rate * 100).toFixed(1)}%`);
      values.push(fraSettlement({ notional: 1000000, contractRate: parameter / 100, referenceRate: rate, startMonths: 3, endMonths: 9 }));
    }
  } else if (moduleId === "02") {
    title = "Wartość końcowa dla częstotliwości kapitalizacji";
    seriesName = "Wartość końcowa";
    yName = "zł";
    [1, 2, 4, 12, 365].forEach((frequency) => {
      x.push(frequency === 365 ? "ciągła" : `${frequency}× / rok`);
      values.push(futureValue(1000, parameter / 100, 3, frequency, frequency === 365 ? "continuous" : "compound"));
    });
  } else if (moduleId === "03") {
    title = "Cena obligacji przy różnych YTM";
    seriesName = "Cena";
    yName = "zł";
    for (let yieldRate = 0.02; yieldRate <= 0.0801; yieldRate += 0.005) {
      x.push(`${(yieldRate * 100).toFixed(1)}%`);
      values.push(bondPrice({ face: 1000, couponRate: parameter / 100, yieldRate, years: 3, frequency: 2 }));
    }
  } else if (moduleId === "04") {
    title = "Model Gordona przy różnych stopach wymaganych";
    seriesName = "Wartość akcji";
    yName = "zł";
    for (let rate = 0.04; rate <= 0.2001; rate += 0.02) {
      x.push(`${(rate * 100).toFixed(0)}%`);
      values.push(gordonGrowthValue(parameter, rate, 0.02));
    }
  } else if (moduleId === "05") {
    title = "Funkcja wartości teorii perspektywy";
    seriesName = "Subiektywna wartość";
    yName = "pkt";
    for (let outcome = -100; outcome <= 100; outcome += 10) {
      x.push(String(outcome));
      values.push(outcome < 0 ? -parameter * Math.pow(-outcome, 0.88) : Math.pow(outcome, 0.88));
    }
  } else if (moduleId === "06") {
    title = "Portfele Markowitza: ryzyko i oczekiwany zwrot";
    for (let index = 0; index <= 20; index += 1) {
      const weight = index / 20;
      const risk = Math.sqrt(portfolioVariance({ weight1: weight, volatility1: 0.2, volatility2: 0.15, correlation: parameter })) * 100;
      values.push([risk, (weight * 0.1 + (1 - weight) * 0.06) * 100]);
    }
    return {
      title: { text: title, left: 8, top: 0, textStyle: { color: "#d7dce5", fontSize: 11 } },
      tooltip: { trigger: "item", formatter: (point) => `Ryzyko: ${formatNumber(point.value[0])}%<br>Oczekiwany zwrot: ${formatNumber(point.value[1])}%` },
      grid: { left: 58, right: 24, top: 35, bottom: 45 },
      xAxis: { type: "value", name: "Ryzyko %", nameLocation: "middle", nameGap: 28, axisLabel: { color: "#9aa4b2" }, nameTextStyle: { color: "#9aa4b2" } },
      yAxis: { type: "value", name: "Zwrot %", scale: true, axisLabel: { color: "#9aa4b2" }, nameTextStyle: { color: "#9aa4b2" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
      series: [{ name: "Dopuszczalne portfele", type: "line", data: values, symbolSize: 5, lineStyle: { color: "#5b8cff" }, itemStyle: { color: "#5b8cff" } }],
    };
  } else if (moduleId === "07") {
    title = "Wartość opcji call względem kursu bazowego";
    seriesName = "Call";
    yName = "zł";
    for (let spot = 40; spot <= 64; spot += 2) {
      x.push(`${spot}`);
      values.push(blackScholes({ spot, strike: 52, years: 0.5, riskFreeRate: 0.01, volatility: parameter / 100 }).call);
    }
  } else if (moduleId === "08") {
    title = "WACC przy zmianie udziału długu";
    seriesName = "WACC";
    yName = "%";
    for (let debtWeight = 0; debtWeight <= 0.5001; debtWeight += 0.05) {
      x.push(`${(debtWeight * 100).toFixed(0)}%`);
      values.push(wacc({ equity: 1 - debtWeight, debt: debtWeight, costOfEquity: parameter / 100, costOfDebt: 0.07, taxRate: 0.19 }) * 100);
    }
  } else if (moduleId === "09") {
    title = "Wartość dochodowa przy zmianie stopy kapitalizacji";
    seriesName = "Wartość";
    yName = "zł";
    for (let capRate = 0.03; capRate <= 0.1001; capRate += 0.01) {
      x.push(`${(capRate * 100).toFixed(0)}%`);
      values.push(incomePropertyValue(parameter, capRate));
    }
  } else {
    title = "Zwrot netto przy zmianie udziału akcji";
    seriesName = "Zwrot netto";
    yName = "%";
    for (let equityWeight = 0; equityWeight <= 1.0001; equityWeight += 0.1) {
      x.push(`${(equityWeight * 100).toFixed(0)}%`);
      const debtWeight = 1 - equityWeight;
      values.push(expectedAfterTaxReturn([equityWeight, debtWeight, 0], [parameter / 100, 0.04, 0.02], 0.19).net * 100);
    }
  }

  return {
    title: { text: title, left: 8, top: 0, textStyle: { color: "#d7dce5", fontSize: 11, fontWeight: 500 } },
    tooltip: { trigger: "axis", valueFormatter: (value) => `${formatNumber(value)} ${yName}` },
    grid: { left: 58, right: 24, top: 24, bottom: 36 },
    xAxis: { type: "category", data: x, axisLabel: { color: "#9aa4b2" }, axisLine: { lineStyle: { color: "#343a46" } } },
    yAxis: { type: "value", name: yName, nameTextStyle: { color: "#9aa4b2" }, axisLabel: { color: "#9aa4b2" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
    series: [{ name: seriesName, type: moduleId === "02" ? "bar" : "line", data: values, smooth: true, symbolSize: 5, lineStyle: { color: "#5b8cff", width: 2 }, itemStyle: { color: "#5b8cff" }, areaStyle: { color: "rgba(91,140,255,.10)" } }],
  };
}

function renderLab() {
  const module = activeModule();
  const chartOption = makeLabOption(module);
  const chartTitle = chartOption.title.text;
  const [label, min, max, step, value, unit] = LAB_PARAMETERS[module.id];
  const notes = {
    "04": "Stały wzrost dywidendy wynosi 2%; stopa wymagana musi być wyższa od wzrostu. Model nie uwzględnia zmienności wzrostu.",
    "05": "Przykładowa funkcja wartości: potęga 0,88 oraz regulowana awersja do strat. Jednostki są umowne.",
    "06": "Dwa aktywa: oczekiwane zwroty 10% i 6%, zmienności 20% i 15%; wagi bez krótkiej sprzedaży. Pokazano cały zbiór portfeli, nie tylko część efektywną.",
    "08": "Ilustracja utrzymuje koszty kapitału na stałym poziomie; w praktyce koszt długu i kapitału może zmieniać się wraz z dźwignią.",
    "10": "Ilustracja miesza wyłącznie akcje i obligacje. Podatek jest uproszczonym założeniem dydaktycznym.",
  };
  const description = notes[module.id] || "Wykres opiera się na jawnych, przykładowych założeniach dydaktycznych, a nie danych rynkowych.";
  content.innerHTML = `<section class="course-lab">
    <div class="course-lab-heading"><div><span class="course-section-label">Laboratorium ${escapeHtml(module.lab_id)}</span><h3>${escapeHtml(chartTitle)}</h3></div><span class="course-lab-tag">Symulacja edukacyjna</span></div>
    <label class="course-lab-control">${escapeHtml(label)}: <output id="lab-value">${value} ${escapeHtml(unit)}</output><input id="lab-parameter" type="range" min="${min}" max="${max}" step="${step}" value="${value}" /></label>
    <div id="course-lab-chart" class="course-lab-chart" role="img" aria-label="${escapeHtml(chartTitle)}"></div>
    <p class="course-synthetic-note">${escapeHtml(description)}</p>
    <div class="course-trap"><strong>Interpretacja</strong><p>Sprawdź kierunek zależności i wrażliwość wyniku na założenia. Wykres nie stanowi sygnału inwestycyjnego ani rekomendacji.</p></div>
    <button class="training-secondary-button" type="button" data-complete="${module.id}-lab">Oznacz laboratorium jako wykonane</button>
  </section>`;
  if (!window.echarts) {
    document.getElementById("course-lab-chart").innerHTML = `<p class="course-library-fallback">Biblioteka wykresów ECharts nie załadowała się. Sprawdź połączenie z CDN, aby wyświetlić laboratorium.</p>`;
    return;
  }
  chartInstance?.dispose();
  chartInstance = window.echarts.init(document.getElementById("course-lab-chart"), null, { renderer: "canvas" });
  chartInstance.setOption(chartOption);
  document.getElementById("lab-parameter").addEventListener("input", (event) => {
    const parameter = Number(event.target.value);
    document.getElementById("lab-value").textContent = `${formatNumber(parameter)} ${unit}`;
    chartInstance.setOption(makeLabOption(module, parameter));
  });
}

function renderExercises() {
  const module = activeModule();
  content.innerHTML = `<section class="course-exercises"><p class="course-section-intro">Wpisz wynik liczbowy. W zadaniach procentowych wpisuj wartość w punktach procentowych (np. 9,47), chyba że polecenie wyraźnie prosi o zapis dziesiętny.</p>
    ${module.calc_exercises.map((exercise) => {
      const complete = progress.completedActivities.includes(exercise.id);
      return `<article class="course-exercise ${complete ? "is-complete" : ""}">
        <div class="course-exercise-heading"><div><span class="course-section-label">${escapeHtml(exercise.id)}</span><h3>${escapeHtml(exercise.title)}</h3></div><span>${escapeHtml(exercise.unit)}</span></div>
        <p>${escapeHtml(exercise.prompt)}</p>
        ${exercise.hint_latex ? `<div class="course-exercise-formula">\\(${escapeHtml(exercise.hint_latex.replace(/\\\\/g, "\\"))}\\)</div>` : ""}
        <div class="course-answer-row"><label for="answer-${escapeHtml(exercise.id)}">Twoja odpowiedź (${escapeHtml(exercise.unit)})</label><input id="answer-${escapeHtml(exercise.id)}" type="number" step="any" inputmode="decimal" aria-label="Odpowiedź: ${escapeHtml(exercise.title)}" /><button class="training-primary-button" type="button" data-check-exercise="${escapeHtml(exercise.id)}">Sprawdź</button></div>
        <div class="course-answer-feedback" id="feedback-${escapeHtml(exercise.id)}" aria-live="polite"></div>
        <details class="course-solution"><summary>Pokaż rozwiązanie krok po kroku</summary><ol>${exercise.solution_steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol></details>
      </article>`;
    }).join("")}</section>`;
  content.querySelectorAll("[data-check-exercise]").forEach((button) => {
    button.addEventListener("click", () => {
      const exercise = module.calc_exercises.find((item) => item.id === button.dataset.checkExercise);
      const input = document.getElementById(`answer-${exercise.id}`);
      const answer = Number(input.value);
      const feedback = document.getElementById(`feedback-${exercise.id}`);
      if (!input.value.trim() || !Number.isFinite(answer)) {
        feedback.textContent = "Wpisz poprawną wartość liczbową.";
        feedback.className = "course-answer-feedback is-error";
        return;
      }
      const correct = Math.abs(answer - exercise.expected) <= exercise.tolerance;
      feedback.textContent = correct ? `Poprawnie. Wynik: ${formatNumber(exercise.expected)} ${exercise.unit}.` : `Jeszcze raz. Sprawdź jednostkę i zaokrąglenie. Odpowiedź kontrolna: ${formatNumber(exercise.expected)} ${exercise.unit}.`;
      feedback.className = `course-answer-feedback ${correct ? "is-correct" : "is-error"}`;
      if (correct && !progress.completedActivities.includes(exercise.id)) {
        progress.completedActivities.push(exercise.id);
        saveProgress();
      }
    });
  });
}

function renderDecisions() {
  const module = activeModule();
  content.innerHTML = `<section class="course-decisions">${module.decisions.map((decision) => `<article class="course-decision" data-decision="${escapeHtml(decision.id)}">
    <span class="course-section-label">Case study · ${escapeHtml(decision.id)}</span><h3>Jaką decyzję podejmiesz?</h3>
    <p>${escapeHtml(decision.scenario)}</p>
    <div class="course-decision-options">${decision.options.map((option) => `<button type="button" class="course-decision-option" data-decision-option="${escapeHtml(option.id)}"><strong>${escapeHtml(option.label)}</strong><span>${escapeHtml(option.impact)}</span></button>`).join("")}</div>
    <div class="course-decision-feedback" aria-live="polite"></div>
  </article>`).join("")}</section>`;
  content.querySelectorAll("[data-decision]").forEach((card) => {
    const decision = module.decisions.find((item) => item.id === card.dataset.decision);
    card.querySelectorAll("[data-decision-option]").forEach((button) => {
      button.addEventListener("click", () => {
        card.querySelectorAll("button").forEach((option) => { option.disabled = true; });
        const selected = decision.options.find((option) => option.id === button.dataset.decisionOption);
        button.classList.add(selected.id === decision.correct_option ? "is-correct" : "is-incorrect");
        const feedback = card.querySelector(".course-decision-feedback");
        feedback.innerHTML = `<strong>${selected.id === decision.correct_option ? "Dobra analiza" : "Przeanalizuj ponownie założenia"}</strong><p>${escapeHtml(decision.analysis)}</p>`;
        if (!progress.completedActivities.includes(decision.id)) {
          progress.completedActivities.push(decision.id);
          saveProgress();
        }
      });
    });
  });
}

function flashcards() {
  return activeModule().lessons.map((lesson, index) => ({
    id: `${activeModule().id}-card-${index}`,
    front: lesson.title,
    back: lesson.body,
    trap: lesson.exam_trap,
  }));
}

function renderFlashcards() {
  const deck = flashcards();
  if (flashIndex >= deck.length) flashIndex = 0;
  const card = deck[flashIndex];
  const mastered = progress.masteredCards.includes(card.id);
  content.innerHTML = `<section class="course-flashcards">
    <div class="flashcard-toolbar"><span>Fiszka ${flashIndex + 1} z ${deck.length}</span><div class="flashcard-arrows"><button type="button" data-flash-move="-1" aria-label="Poprzednia fiszka">←</button><button type="button" data-flash-move="1" aria-label="Następna fiszka">→</button></div></div>
    <button class="flashcard course-flashcard" type="button" aria-expanded="false">
      <span class="flashcard-hint">Kliknij kartę, aby zobaczyć odpowiedź</span><strong>${escapeHtml(card.front)}</strong>
      <span class="flashcard-back"><span>${escapeHtml(card.back)}</span><small><strong>Pułapka:</strong> ${escapeHtml(card.trap)}</small></span>
    </button>
    <div class="flashcard-actions"><button class="training-secondary-button" type="button" data-card-action="repeat">Powtórz</button><button class="training-primary-button" type="button" data-card-action="master">${mastered ? "Opanowana ✓" : "Umiem"}</button></div>
  </section>`;
  content.querySelector(".course-flashcard").addEventListener("click", (event) => {
    const flipped = event.currentTarget.classList.toggle("is-flipped");
    event.currentTarget.setAttribute("aria-expanded", String(flipped));
  });
  content.querySelectorAll("[data-flash-move]").forEach((button) => button.addEventListener("click", () => {
    flashIndex = (flashIndex + Number(button.dataset.flashMove) + deck.length) % deck.length;
    renderFlashcards();
  }));
  content.querySelectorAll("[data-card-action]").forEach((button) => button.addEventListener("click", () => {
    if (button.dataset.cardAction === "master" && !progress.masteredCards.includes(card.id)) {
      progress.masteredCards.push(card.id);
      saveProgress();
    }
    flashIndex = (flashIndex + 1) % deck.length;
    renderFlashcards();
  }));
}

function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function prepareQuestion(question) {
  const options = question.options.map((label, index) => ({ label, correct: index === question.correct }));
  const shuffledOptions = shuffled(options);
  return {
    ...question,
    options: shuffledOptions.map((option) => option.label),
    correct: shuffledOptions.findIndex((option) => option.correct),
    selected: null,
  };
}

function startQuestions(isExam) {
  examMode = isExam;
  const questions = isExam ? course.modules.flatMap((module) => module.quiz) : activeModule().quiz;
  questionSession = shuffled(questions).slice(0, isExam ? 20 : questions.length).map(prepareQuestion);
  questionIndex = 0;
  questionScore = 0;
  renderQuestion();
}

function renderQuestion() {
  const isComplete = questionIndex >= questionSession.length;
  if (isComplete) {
    const resultPercent = Math.round((questionScore / questionSession.length) * 100);
    const passed = !examMode && quizPassed(questionScore, questionSession.length);
    if (passed && !progress.completedModules.includes(activeModule().id)) {
      progress.completedModules.push(activeModule().id);
      saveProgress();
      document.getElementById("course-module-progress").textContent = "Ukończony ✓";
    }
    content.innerHTML = `<section class="quiz-content quiz-result"><span>${examMode ? "Egzamin próbny" : "Quiz modułu"} · wynik końcowy</span><strong>${questionScore} / ${questionSession.length}</strong><p>${resultPercent}% poprawnych odpowiedzi${examMode ? "" : passed ? " · Poziom ukończony ✓" : " · Próg zaliczenia: 70%"}</p><p class="training-disclaimer">To autorski materiał pomocniczy, nie oficjalny egzamin KNF.</p><button class="training-primary-button" type="button" data-restart-quiz>${examMode ? "Losuj nowy egzamin" : "Powtórz quiz"}</button></section>`;
    content.querySelector("[data-restart-quiz]").addEventListener("click", () => startQuestions(examMode));
    return;
  }
  const question = questionSession[questionIndex];
  if (!question) return;
  const moduleName = course.modules.find((module) => module.id === question.module_id)?.title || "";
  const options = question.options.map((option, index) => {
    const className = question.selected === null ? "" : index === question.correct ? "is-correct" : index === question.selected ? "is-incorrect" : "";
    return `<button type="button" class="quiz-option ${className}" data-question-option="${index}" ${question.selected !== null ? "disabled" : ""}><span>${"ABCD"[index]}</span>${escapeHtml(option)}</button>`;
  }).join("");
  content.innerHTML = `<section class="quiz-content">
    <div class="quiz-question-head"><span>${examMode ? "Egzamin" : "Quiz"} · pytanie ${questionIndex + 1} z ${questionSession.length}</span><span>${escapeHtml(moduleName)}</span></div>
    <h3>${escapeHtml(question.question)}</h3><div class="quiz-options">${options}</div>
    ${question.selected !== null ? `<div class="quiz-explanation"><strong>${question.selected === question.correct ? "Poprawna odpowiedź" : "Nie tym razem"}</strong><p>${escapeHtml(question.explanation)}</p></div><button class="training-primary-button quiz-next" type="button">${questionIndex + 1 === questionSession.length ? "Zobacz wynik" : "Następne pytanie"} →</button>` : ""}
    <p class="training-disclaimer">Materiał edukacyjny, nie jest oficjalnym egzaminem KNF.</p>
  </section>`;
  content.querySelectorAll("[data-question-option]").forEach((button) => button.addEventListener("click", () => {
    if (question.selected !== null) return;
    question.selected = Number(button.dataset.questionOption);
    if (question.selected === question.correct) questionScore += 1;
    renderQuestion();
  }));
  content.querySelector(".quiz-next")?.addEventListener("click", () => {
    questionIndex += 1;
    renderQuestion();
  });
}

function renderStepContent() {
  chartInstance?.dispose();
  chartInstance = null;
  const module = activeModule();
  if (activeStep === "overview") content.innerHTML = renderOverview();
  else if (/^lesson-\d+$/.test(activeStep)) {
    const lessonIndex = Number(activeStep.slice("lesson-".length));
    content.innerHTML = renderLesson(module.lessons[lessonIndex], lessonIndex);
  }
  else if (activeStep === "laboratory") renderLab();
  else if (activeStep === "exercises") renderExercises();
  else if (activeStep === "decisions") renderDecisions();
  else if (activeStep === "flashcards") renderFlashcards();
  else if (activeStep === "quiz") startQuestions(false);
  content.querySelectorAll("[data-complete]").forEach((button) => button.addEventListener("click", () => {
    if (!progress.completedActivities.includes(button.dataset.complete)) progress.completedActivities.push(button.dataset.complete);
    button.textContent = "Oznaczono jako wykonane ✓";
    button.disabled = true;
    saveProgress();
  }));
  if (window.renderMathInElement) {
    window.renderMathInElement(content, {
      delimiters: [
        { left: "\\(", right: "\\)", display: false },
        { left: "\\[", right: "\\]", display: true },
      ],
      throwOnError: false,
    });
  }
}

async function initCourse() {
  try {
    const response = await fetch("data/broker_course_full.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    course = await response.json();
    if (!Array.isArray(course.modules) || course.modules.length !== 10 || course.modules.some((module) => !module.lessons || module.lessons.length < 2)) {
      throw new Error("Dane kursu mają nieoczekiwany format.");
    }
    loadProgress();
    const savedIndex = course.modules.findIndex((module) => module.id === progress.currentModule);
    if (savedIndex >= 0) moduleIndex = savedIndex;
    document.getElementById("course-title").textContent = course.title;
    document.getElementById("course-disclaimer").textContent = course.disclaimer;
    document.getElementById("course-origin").textContent = course.content_origin;
    renderProgress();
    renderModule();
    if (!progressReadOnly) {
      status.textContent = `${course.modules.length} modułów · ${course.modules.reduce((sum, module) => sum + module.quiz.length, 0)} pytań kontrolnych.`;
    }
    window.addEventListener("resize", () => chartInstance?.resize());
  } catch (error) {
    status.textContent = `Nie udało się uruchomić kursu: ${error.message}`;
    status.classList.add("is-error");
    console.error("Nie udało się załadować autorskiego kursu.", error);
  }
}

document.getElementById("course-exam-launch").addEventListener("click", () => {
  activeStep = "quiz";
  renderSteps();
  startQuestions(true);
});
initCourse();
