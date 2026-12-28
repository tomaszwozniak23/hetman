(() => {
  let timerId = null;

  function runIntro() {
    if (timerId) clearTimeout(timerId);
    document.querySelectorAll("#hetman-logo-intro").forEach((n) => n.remove());

    const el = document.createElement("div");
    el.id = "hetman-logo-intro";
    el.setAttribute("role", "presentation");
    el.innerHTML =
      '<div class="hli-stage">' +
      '  <img src="assets/hetman-logo.svg" alt="HETMAN" />' +
      '  <span class="hli-glint" aria-hidden="true"></span>' +
      '</div>';

    el.addEventListener("click", () => el.remove());
    el.addEventListener("animationend", (e) => {
      if (e.animationName === "hliOverlayFade") el.remove();
    });

    (document.body || document.documentElement).appendChild(el);
    timerId = setTimeout(() => el.remove(), 2600);
  }

  window.HetmanLogoIntro = { replay: runIntro };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runIntro, { once: true });
  } else {
    runIntro();
  }
})();
