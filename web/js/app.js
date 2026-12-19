document.addEventListener("DOMContentLoaded", () => {
  const splash = document.getElementById("splash");
  const replayBtn = document.getElementById("replay-intro");
  const root = document.documentElement;

  let partTimer = null;
  let hideTimer = null;

  function playIntro() {
    clearTimeout(partTimer);
    clearTimeout(hideTimer);

    document.body.classList.add("splash-lock");
    splash.classList.remove("is-hidden", "is-parting");

    // Krótki moment na wyostrzenie logo, po czym litery się rozchodzą
    partTimer = setTimeout(() => {
      splash.classList.add("is-parting");
    }, 650);

    hideTimer = setTimeout(() => {
      finishIntro();
    }, 1450);
  }

  function finishIntro() {
    clearTimeout(partTimer);
    clearTimeout(hideTimer);
    splash.classList.add("is-hidden");
    document.body.classList.remove("splash-lock");
  }

  // Kliknięcie albo Esc natychmiast pomija animację
  splash.addEventListener("click", finishIntro);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !splash.classList.contains("is-hidden")) {
      finishIntro();
    }
  });

  if (replayBtn) {
    replayBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      playIntro();
    });
  }

  // Subtelne podświetlenie siatki pod kursorem (tylko na desktopie)
  window.addEventListener(
    "pointermove",
    (e) => {
      root.style.setProperty("--mouse-x", `${e.clientX}px`);
      root.style.setProperty("--mouse-y", `${e.clientY}px`);
    },
    { passive: true }
  );

  playIntro();
});