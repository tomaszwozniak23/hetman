(() => {
  const STORAGE_KEY = "hetman_logo_intro_seen_v1";
  const DURATION_MS = 1650;

  function buildOverlay() {
    if (document.getElementById("hetman-logo-intro")) return document.getElementById("hetman-logo-intro");
    const el = document.createElement("div");
    el.id = "hetman-logo-intro";
    el.setAttribute("role", "presentation");
    el.innerHTML =
      '<div class="hli-stage">' +
      '  <img src="assets/hetman-logo.svg" alt="HETMAN" />' +
      '  <span class="hli-glint" aria-hidden="true"></span>' +
      '</div>';
    el.addEventListener("click", () => dismiss(el));
    document.body.appendChild(el);
    return el;
  }

  function dismiss(el) {
    if (!el || el.dataset.done === "1") return;
    el.dataset.done = "1";
    el.classList.add("is-leaving");
    window.setTimeout(() => el.remove(), 500);
  }

  function runIntro(force = false) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (!force && sessionStorage.getItem(STORAGE_KEY) === "1") return;
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch (_err) {}

    const el = buildOverlay();
    window.setTimeout(() => dismiss(el), DURATION_MS);
  }

  window.HetmanLogoIntro = { replay: () => runIntro(true) };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => runIntro(false), { once: true });
  } else {
    runIntro(false);
  }
})();
