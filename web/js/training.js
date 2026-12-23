import { countCompletedModules } from "./course_progress.js";

const STORAGE_KEY = "hetman.broker_course.v2";
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

async function initTrainingCatalog() {
  const progressText = document.getElementById("catalog-progress-text");
  try {
    const response = await fetch("data/broker_course_full.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const course = await response.json();
    const progress = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const ids = new Set(course.modules.map((module) => module.id));
    const completed = new Set((Array.isArray(progress.completedModules) ? progress.completedModules : []).filter((id) => ids.has(id)));
    const count = countCompletedModules(course.modules, [...completed]);
    const percent = course.modules.length ? Math.round((count / course.modules.length) * 100) : 0;
    const current = course.modules.find((module) => module.id === progress.currentModule) || course.modules.find((module) => !completed.has(module.id)) || course.modules[0];
    const minutes = course.modules.reduce((sum, module) => sum + module.intro.minutes, 0);
    document.getElementById("catalog-progress-bar").style.width = `${percent}%`;
    progressText.textContent = `Poziom ${current.id} · ${percent}% · ${count} / ${course.modules.length} ukończonych · około ${Math.floor(minutes / 60)} godz. ${minutes % 60} min`;
    document.getElementById("catalog-syllabus").innerHTML = course.modules.map((module) => `<details class="training-syllabus-module">
      <summary><span>Poziom ${escapeHtml(module.id)} · ${module.intro.minutes} min ${completed.has(module.id) ? "· Ukończony ✓" : ""}</span><strong>${escapeHtml(module.title)}</strong></summary>
      <p>${module.intro.points.map(escapeHtml).join(" ")}</p>
      <p><b>Tematy:</b> ${module.lessons.map((lesson) => escapeHtml(lesson.title)).join(" · ")}</p>
      <p><b>Praktyka:</b> ${module.calc_exercises.map((exercise) => escapeHtml(exercise.title)).join(" · ")}. Laboratorium, ${module.decisions.length} case'y oraz ${module.quiz.length} pytań.</p>
    </details>`).join("");
  } catch (error) {
    progressText.textContent = `Nie udało się odczytać postępu kursu: ${error.message}`;
    console.error("Nie udało się załadować postępu katalogu szkoleń.", error);
  }
}

initTrainingCatalog();
