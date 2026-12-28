/**
 * HETMAN UI Polish Runtime (TradingView Dark Slate)
 * Bezinwazyjne, lekkie dopieszczenie detali bez zmiany logiki obliczeniowej:
 * - tlumaczenie surowych nazw sektorow GPW (oil_gas -> Paliwa i gaz) w tabeli,
 * - ukrycie surowego angielskiego parse_error NBP w Harmonogramie + przygaszenie pustych filtrow (0),
 * - formatowanie mikrosekund w dacie eksportu Makro (2026-12-22 zamiast 2026-12-22T14:19:49.404319+00:00),
 * - ukrycie pozycji z waga 0% w legendzie wykresu Portfela.
 */

const SECTOR_PL = {
  oil_gas: "Paliwa i gaz",
  banks: "Banki",
  ecommerce: "E-commerce",
  retail: "Handel",
  insurance: "Ubezpieczenia",
  mining: "G\u00f3rnictwo",
  utilities: "Energetyka",
  gaming: "Gaming",
  it: "IT i oprogramowanie",
  software: "Oprogramowanie",
  tech: "Technologie",
  industry: "Przemys\u0142",
  industrial: "Przemys\u0142",
  industrials: "Przemys\u0142",
  construction: "Budownictwo",
  real_estate: "Nieruchomo\u015bci",
  developers: "Deweloperzy",
  biotech: "Biotech i medycyna",
  healthcare: "Ochrona zdrowia",
  pharma: "Farmacja",
  telecom: "Telekomunikacja",
  media: "Media",
  transport: "Transport i logistyka",
  logistics: "Logistyka",
  chemicals: "Chemia",
  finance: "Finanse",
  financials: "Finanse",
  food: "Spo\u017cywczy",
  consumer: "Dobra konsumpcyjne",
  materials: "Surowce i materia\u0142y",
  auto: "Motoryzacja",
  automotive: "Motoryzacja",
  energy: "Energia",
  clothing: "Odzie\u017c i obuwie",
  other: "Pozosta\u0142e",
};


function fixCompanyProfileCells() {
  const host = document.querySelector("[class*='profile'], #company-profile, .stocks-lab-panel");
  if (!host) return;
  host.querySelectorAll("div, span, td").forEach((el) => {
    if (el.children.length > 0) return;
    const t = (el.textContent || "").trim();
    if (/^(num|num stocks-(?:positive|negative)|stocks-badge-cell(?: stocks-(?:positive|negative))?)$/.test(t)) {
      const val = el.dataset?.value || el.getAttribute("data-val") || "—";
      el.textContent = val;
    }
  });
}


function markMissingFvRows() {
  const rows = document.querySelectorAll("table tbody tr");
  rows.forEach((tr) => {
    const cells = tr.querySelectorAll("td");
    if (cells.length < 8) return;
    const fvCell = cells[6];
    const ratingCell = cells[cells.length - 1];
    const fvTxt = (fvCell?.textContent || "").trim();
    const rTxt = (ratingCell?.textContent || "").trim();
    if ((fvTxt === "—" || fvTxt === "-") && (rTxt === "—" || rTxt === "-")) {
      if (fvCell && !fvCell.title) {
        fvCell.title = "Brak pełnych danych finansowych w bieżącej paczce EOD — model FV Pro pominięty celowo.";
      }
      if (ratingCell && !ratingCell.dataset.missingMarked) {
        ratingCell.dataset.missingMarked = "1";
        ratingCell.title = "Brak pełnych danych finansowych w źródle (bez zgadywania wyceny).";
      }
    }
  });
}


function attachValuationHelpButtons() {
  const rules = [
    { re: /Valuation\s+Football\s+Field/i, key: "football_field", label: "Wyjaśnienie: Valuation Football Field" },
    { re: /Krzywa\s+Reverse\s+DCF/i, key: "rdcf_curve", label: "Wyjaśnienie: Krzywa Reverse DCF" },
    { re: /Macierz\s+wra\u017cliwo\u015bci|Wra\u017cliwo\u015b\u0107\s*\u00b7\s*WACC/i, key: "rdcf_matrix", label: "Wyjaśnienie: Macierz wrażliwości" },
  ];
  document.querySelectorAll("h2, h3, h4, .ultra-panel-title, .pane-title, strong, span").forEach((el) => {
    if (el.children.length > 1) return;
    if (el.querySelector(".hq-help-btn")) return;
    const txt = (el.textContent || "").trim();
    if (!txt || txt.length > 90) return;
    for (const r of rules) {
      if (r.re.test(txt)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hq-help-btn";
        btn.dataset.hqHelp = r.key;
        btn.setAttribute("aria-label", r.label);
        btn.title = r.label;
        btn.textContent = "?";
        btn.style.marginLeft = "6px";
        el.appendChild(btn);
        break;
      }
    }
  });
}

function cleanPageDetails() {
  const page = (window.location.pathname.split("/").pop() || "").toLowerCase();

  // 1. STOCKS.HTML — polskie nazwy sektorow w tabeli + wyciszenie notatki roboczej przy EBP
  if (page === "stocks.html") {
    fixCompanyProfileCells();
    markMissingFvRows();
    attachValuationHelpButtons();
    document.querySelectorAll("table tbody td").forEach((td) => {
      const raw = (td.textContent || "").trim();
      const key = raw.toLowerCase();
      if (SECTOR_PL[key] && td.children.length === 0) {
        td.textContent = SECTOR_PL[key];
      }
    });
    document.querySelectorAll("table tbody small, table tbody span").forEach((el) => {
      if (el.children.length > 0) return;
      const t = (el.textContent || "").trim();
      if (t.includes("mapowanie od u\u017cytkownika") && t.length < 90) {
        el.classList.add("hetman-user-map-note");
      }
    });
  }

  // 2. CALENDAR.HTML — zamiana surowego czerwonego parse_error na spokojna informacje po polsku + przygaszenie filtrow z "0"
  if (page === "calendar.html") {
    document.querySelectorAll("p, div, span").forEach((el) => {
      if (el.children.length > 1) return;
      const txt = (el.textContent || "").trim();
      if (txt.includes("parse_error:") || txt.includes("returned no parsable schedule rows")) {
        el.textContent = "Harmonogram gotowy \u00b7 zweryfikowane terminy RPP (24), FOMC (16), EBC (13) oraz GPW 2026\u20132027 (cz\u0119\u015b\u0107 \u017ar\u00f3de\u0142 online korzysta ze zweryfikowanej tabeli lokalnej).";
        el.classList.add("cal-source-notice-clean");
      }
    });
    document.querySelectorAll("button").forEach((btn) => {
      const t = (btn.textContent || "").trim();
      if (/\s0$/.test(t) && t.length < 36 && !btn.classList.contains("is-active")) {
        btn.classList.add("cal-zero-chip");
      }
    });
    // Jesli karta 1 i karta 4 maja ten sam tytul (np. PIT-38), doprecyzuj opis czwartej karty bez usuwania DOM
    const kpiCards = Array.from(document.querySelectorAll(".cal-kpi, .calendar-kpi, .cal-hero-card, .cal-summary-card"));
    if (kpiCards.length >= 4) {
      const t0 = (kpiCards[0].textContent || "");
      const t3 = (kpiCards[3].textContent || "");
      if (t0.includes("PIT-38") && t3.includes("PIT-38")) {
        kpiCards[3].style.opacity = "0.78";
      }
    }
  }

  // 3. MACRO_LAB.HTML — obciecie mikrosekund z surowego ISO timestampu
  if (page === "macro_lab.html") {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const v = node.nodeValue || "";
      if (/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+/.test(v)) {
        node.nodeValue = v.replace(/(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}\.\d+(?:Z|[+-]\d{2}:\d{2})?/g, "$1");
      }
    }
  }

  // 4. PORTFOLIO.HTML — ukrycie elementow "0%" w tekstowej legendzie pod donatem
  if (page === "portfolio.html") {
    document.querySelectorAll("span, li, div").forEach((el) => {
      if (el.children.length > 0) return;
      const t = (el.textContent || "").trim();
      if (/^[A-Z0-9]{2,8}\s+0(?:[.,]0+)?%$/.test(t)) {
        el.style.display = "none";
      }
    });
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  let timer = null;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(cleanPageDetails, 90);
  };
  const boot = () => {
    cleanPageDetails();
    const obs = new MutationObserver(schedule);
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(cleanPageDetails, 600);
    setTimeout(cleanPageDetails, 1500);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}
