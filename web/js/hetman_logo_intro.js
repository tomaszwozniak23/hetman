(() => {
  let timerId = null;

  function hetmanQueenSvg() {
    return (
      '<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<circle cx="60" cy="24" r="7" fill="#c9a86a"/>' +
      '<circle cx="26" cy="40" r="6" fill="#c9a86a"/>' +
      '<circle cx="94" cy="40" r="6" fill="#c9a86a"/>' +
      '<path d="M28 45L42 84H78L92 45L71 64L60 33L49 64L28 45Z" fill="#f4f6f9" stroke="#c9a86a" stroke-width="3" stroke-linejoin="round"/>' +
      '<rect x="36" y="88" width="48" height="10" rx="3" fill="#c9a86a"/>' +
      '<rect x="30" y="101" width="60" height="8" rx="4" fill="#f4f6f9"/>' +
      '</svg>'
    );
  }

  function runIntro() {
    if (timerId) clearTimeout(timerId);
    document.querySelectorAll("#hetman-logo-intro").forEach((n) => n.remove());

    const el = document.createElement("div");
    el.id = "hetman-logo-intro";
    el.setAttribute("role", "presentation");

    const stage = document.createElement("div");
    stage.className = "hli-stage";

    const mark = document.createElement("div");
    mark.className = "hli-mark";
    mark.innerHTML = hetmanQueenSvg();

    const word = document.createElement("div");
    word.className = "hli-word";
    word.textContent = "HETMAN";

    stage.appendChild(mark);
    stage.appendChild(word);
    el.appendChild(stage);

    const img = new Image();
    img.src = "assets/hetman-logo.svg?v=9";
    img.alt = "HETMAN";
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        mark.innerHTML = "";
        mark.appendChild(img);
        word.remove();
      }
    };

    el.addEventListener("click", () => el.remove());
    el.addEventListener("animationend", (e) => {
      if (e.animationName === "hliBlackFade") el.remove();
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
