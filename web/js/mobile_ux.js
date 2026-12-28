/**
 * HETMAN Mobile UX Runtime
 * - Automatycznie nadaje klasy is-mobile-device / is-touch-device na <body>
 * - Centruje aktywna zakladke w poziomym pasku .cmd-tabs na malych ekranach
 * - Na charts.html (<= 960px) domyslnie zwija prawa watchliste, zeby wykres mial 100% ekranu,
 *   i dodaje kompaktowy przelacznik "Watchlista" w pasku narzedzi.
 */
(function () {
  function syncDeviceClasses() {
    const isMobile = window.innerWidth <= 960;
    const isTouch =
      (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
      "ontouchstart" in window;
    document.body.classList.toggle("is-mobile-device", isMobile);
    document.body.classList.toggle("is-touch-device", Boolean(isTouch));
  }

  function centerActiveTab() {
    if (window.innerWidth > 960) return;
    const activeTab = document.querySelector("header.cmd-bar .cmd-tab.is-active, header.cmd-bar .cmd-tab[aria-selected='true']");
    if (activeTab && typeof activeTab.scrollIntoView === "function") {
      try {
        activeTab.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
      } catch (_err) {
        // ignore older browsers
      }
    }
  }

  function setupMobileChartWatchlist() {
    const page = (window.location.pathname.split("/").pop() || "").toLowerCase();
    if (page !== "charts.html") return;
    if (window.innerWidth > 960) return;

    const wl = document.querySelector(".chart-watchlist");
    const toolbar = document.getElementById("chart-toolbar");
    if (!wl || !toolbar) return;

    document.body.classList.add("mobile-wl-collapsed");

    if (!document.getElementById("mobile-wl-toggle")) {
      const btn = document.createElement("button");
      btn.id = "mobile-wl-toggle";
      btn.type = "button";
      btn.className = "mobile-wl-fab";
      btn.textContent = "Watchlista";
      btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("click", () => {
        const collapsed = document.body.classList.toggle("mobile-wl-collapsed");
        btn.setAttribute("aria-expanded", String(!collapsed));
        btn.textContent = collapsed ? "Watchlista" : "Ukryj watchlistę";
      });
      toolbar.appendChild(btn);
    }
  }

  function boot() {
    syncDeviceClasses();
    centerActiveTab();
    setupMobileChartWatchlist();
    window.addEventListener("resize", syncDeviceClasses, { passive: true });
    window.addEventListener("orientationchange", () => {
      setTimeout(() => {
        syncDeviceClasses();
        centerActiveTab();
      }, 150);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
