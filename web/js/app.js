document.addEventListener("DOMContentLoaded", () => {
  const splash = document.getElementById("splash");
  const replayBtn = document.getElementById("replay-intro");
  const tiles = Array.from(document.querySelectorAll(".reveal-tile"));

  let timers = [];
  let observer = null;

  function clearAllTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
  }

  function setupTileObserver() {
    if (observer) observer.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    tiles.forEach((t) => observer.observe(t));
  }

  function playIntro() {
    if (!splash) return;
    clearAllTimers();
    // Intro zawsze aktywne (pominiecie: klik lub Esc)

    document.body.classList.add("splash-lock");
    document.body.classList.remove("app-revealed");
    tiles.forEach((t) => t.classList.remove("is-visible"));
    splash.classList.remove("is-hidden", "is-ready", "is-devour");

    void splash.offsetWidth;
    splash.classList.add("is-ready");

    timers.push(
      setTimeout(() => {
        splash.classList.add("is-devour");
        document.body.classList.add("app-revealed");
        setupTileObserver();
      }, 680)
    );

    timers.push(setTimeout(() => finishIntro(), 1820));
  }

  function finishIntro() {
    clearAllTimers();
    if (splash) splash.classList.add("is-hidden");
    document.body.classList.remove("splash-lock");
    document.body.classList.add("app-revealed");
    setupTileObserver();
  }

  if (splash) {
    splash.addEventListener("click", finishIntro);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !splash.classList.contains("is-hidden")) finishIntro();
    });
    playIntro();
  } else {
    document.body.classList.add("app-revealed");
    setupTileObserver();
  }

  if (replayBtn) {
    replayBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      playIntro();
    });
  }

  // ==========================================
  // PASEK CERTYFIKATOW: plynny ruch W PRAWO + przeciaganie myszka/dotykiem
  // ==========================================
  const marquee = document.getElementById("certs-marquee");
  const track = document.getElementById("certs-track");
  if (marquee && track) {
    const firstGroup = track.querySelector(".certs-group");
    if (firstGroup) {
      // Klonujemy grupe zeby petla w prawo byla w 100% bezszwowa
      const clone = firstGroup.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      track.appendChild(clone);

      let groupWidth = firstGroup.offsetWidth || 2400;
      let offset = -groupWidth;
      let isHover = false;
      let isDragging = false;
      let dragStartX = 0;
      let dragStartOffset = 0;
      const speedPxPerFrame = 0.72; // ruch w prawa strone

      function wrapOffset() {
        if (groupWidth <= 0) return;
        while (offset >= 0) offset -= groupWidth;
        while (offset < -groupWidth) offset += groupWidth;
      }

      function recalcWidth() {
        const w = firstGroup.offsetWidth;
        if (w > 100) {
          groupWidth = w;
          wrapOffset();
        }
      }

      window.addEventListener("resize", recalcWidth);
      marquee.addEventListener("mouseenter", () => { isHover = true; });
      marquee.addEventListener("mouseleave", () => { isHover = false; });

      marquee.addEventListener("pointerdown", (e) => {
        isDragging = true;
        dragStartX = e.clientX;
        dragStartOffset = offset;
        marquee.classList.add("is-dragging");
        marquee.setPointerCapture(e.pointerId);
      });

      marquee.addEventListener("pointermove", (e) => {
        if (!isDragging) return;
        offset = dragStartOffset + (e.clientX - dragStartX);
        wrapOffset();
      });

      const stopDrag = () => {
        isDragging = false;
        marquee.classList.remove("is-dragging");
      };
      marquee.addEventListener("pointerup", stopDrag);
      marquee.addEventListener("pointercancel", stopDrag);

      function tick() {
        if (!isDragging && !isHover) {
          offset += speedPxPerFrame; // plynie caly czas w prawa strone
          wrapOffset();
        }
        track.style.transform = `translate3d(${offset}px, 0, 0)`;
        requestAnimationFrame(tick);
      }

      setTimeout(recalcWidth, 250);
      requestAnimationFrame(tick);
    }
  }
});

// Clean image fallback without inline onerror attributes
document.querySelectorAll("img[data-hide-on-error]").forEach((img) => {
  const hide = () => {
    const mode = img.getAttribute("data-hide-on-error");
    const target = mode === "parent" ? img.parentElement : img;
    if (target) target.style.display = "none";
  };
  img.addEventListener("error", hide, { once: true });
  if (img.complete && img.naturalWidth === 0) hide();
});
