import { mountCommandPalette } from "./command_palette.js?v=3";

const analysisRoutes = [
  { href: "stocks.html", title: "Akcje", description: "Skaner GPW, karty spółek, DCF" },
  { href: "watchlist.html", title: "Watchlista Okazji", description: "Ranking Day / Swing / Long Term · Long & Short · FV Pro" },
  { href: "etf.html", title: "ETF", description: "Skaner GPW, Beta ETF, USA & Global" },
  { href: "portfolio.html", title: "Backtesting", description: "Portfel, Max Sharpe, WIG20/mWIG40/sWIG80" },
  { href: "options.html", title: "Opcje", description: "Wycena Black-Scholes, Greki, profile wypłat i strategie" },
  { href: "macro_lab.html", title: "Makro & Statystyka", description: "Korelacje, regresja OLS, Event Study, stress testy, 3D" },
];
const primaryRoutes = [
  { href: "charts.html", title: "Wykresy" },
  { href: "calendar.html", title: "Harmonogram" },
  { href: "forum.html", title: "Forum" },
  { href: "training.html", title: "Szkolenia" },
];

const currentPage = location.pathname.split("/").pop() || "index.html";

function createNavigation() {
  const nav = document.createElement("nav");
  nav.className = "site-navigation";
  nav.setAttribute("aria-label", "Nawigacja główna");
  nav.innerHTML = `
    <div class="site-analysis">
      <button class="site-analysis-trigger" type="button" aria-expanded="false">
        Analiza
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
      </button>
      <div class="site-analysis-menu" role="menu">
        ${analysisRoutes.map((route) => `
          <a class="site-analysis-item ${currentPage === route.href ? "is-current" : ""}"
             href="${route.href}" role="menuitem" ${currentPage === route.href ? 'aria-current="page"' : ""}>
            <span>${route.title}</span><small>${route.description}</small>
          </a>`).join("")}
      </div>
    </div>
    ${primaryRoutes.map((route) => `
      <a class="site-primary-link ${currentPage === route.href ? "is-current" : ""}"
         href="${route.href}" ${currentPage === route.href ? 'aria-current="page"' : ""}>
        ${route.title}
      </a>`).join("")}`;

  const trigger = nav.querySelector(".site-analysis-trigger");
  const analysis = nav.querySelector(".site-analysis");
  const setOpen = (open) => {
    analysis.classList.toggle("is-open", open);
    trigger.setAttribute("aria-expanded", String(open));
  };
  trigger.addEventListener("click", () => {
    const open = !analysis.classList.contains("is-open");
    analysis.classList.toggle("is-dismissed", !open);
    setOpen(open);
  });
  analysis.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") {
      analysis.classList.remove("is-dismissed");
      setOpen(true);
    }
  });
  analysis.addEventListener("pointerleave", () => {
    setOpen(false);
    analysis.classList.remove("is-dismissed");
  });
  document.addEventListener("click", (event) => {
    if (!nav.contains(event.target)) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && analysis.classList.contains("is-open")) {
      setOpen(false);
      if (analysis.matches(":hover")) analysis.classList.add("is-dismissed");
      trigger.focus();
    }
  });
  return nav;
}

function initNavigation() {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("../assets/terminal_tools.css?v=8", import.meta.url).href;
  document.head.append(stylesheet);
  const navigation = createNavigation();
  const commandHeader = document.querySelector(".cmd-bar");
  if (commandHeader) {
    commandHeader.querySelector(".cmd-left")?.after(navigation);
    commandHeader.querySelectorAll(".cmd-right a").forEach((link) => {
      if ([...analysisRoutes, ...primaryRoutes].some((route) => route.href === link.getAttribute("href"))) link.remove();
    });
    if (analysisRoutes.some((route) => route.href === currentPage)) {
      navigation.querySelector(".site-analysis-trigger").classList.add("is-current");
    }
    mountCommandPalette(commandHeader);
    return;
  }

  const homeHeader = document.querySelector(".topbar-inner");
  const oldNav = homeHeader?.querySelector(".nav-links");
  if (oldNav) {
    const github = oldNav.querySelector(".nav-github");
    oldNav.replaceWith(navigation);
    if (github) homeHeader.append(github);
  } else {
    homeHeader?.append(navigation);
  }
  mountCommandPalette(homeHeader);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initNavigation, { once: true });
} else {
  initNavigation();
}

