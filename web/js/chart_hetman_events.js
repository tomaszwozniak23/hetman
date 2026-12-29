/**
 * HETMAN CHART EVENTS & FAIR VALUE OVERLAY (LightweightCharts v5)
 * Nasluchuje zdarzenia "hetman:chart-ready" z charts.js i doklada:
 *  1) Znaczniki na swiecach: [E] Raporty okresowe, [I+/I-] Insiderzy MAR, [R] Rekomendacje BM
 *  2) Poziome linie wyceny: Wartosc godziwa Hetman (12M), Strefa MoS, Konsensus BM
 *  3) Zasilenie prawego panelu "Ostatnie zdarzenia" konkretnymi wpisami dla aktywnej spolki
 */
(function () {
  "use strict";

  const cache = {
    bundle: null,
    corp: null,
    recs: null,
    details: new Map(),
  };

  const state = {
    showEvents: true,
    showFvLines: true,
    lastCtx: null,
    markersApi: null,
    priceLines: [],
  };

  async function fetchJson(url) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }

  async function ensureSharedData() {
    if (!cache.bundle) cache.bundle = await fetchJson("data/stocks_bundle.json");
    if (!cache.corp) cache.corp = await fetchJson("data/corporate_bundle.json");
    if (!cache.recs) cache.recs = await fetchJson("data/broker_recs_bundle.json");
  }

  async function getStockDetail(tk) {
    if (cache.details.has(tk)) return cache.details.get(tk);
    const d = await fetchJson(`data/stocks/${encodeURIComponent(tk)}.json`);
    if (d) cache.details.set(tk, d);
    return d;
  }

  function resolveTicker(record) {
    if (!record) return "";
    const cand = String(record.ticker || record.symbol || record.code || "").toUpperCase().replace(/\.WA$/, "");
    if (!cand) return "";
    return cand;
  }

  function snapToBarTime(bars, isoDate) {
    if (!isoDate || !bars?.length) return null;
    const d = String(isoDate).slice(0, 10);
    if (d.length < 10) return null;
    const firstT = String(bars[0].time || "").slice(0, 10);
    const lastT = String(bars[bars.length - 1].time || "").slice(0, 10);
    if (d < firstT || d > lastT) return null;
    // Znajdz pierwsza swiece >= d (albo ostatnia <= d)
    for (let i = 0; i < bars.length; i += 1) {
      const bt = String(bars[i].time || "").slice(0, 10);
      if (bt >= d) return bars[i].time;
    }
    return bars[bars.length - 1].time;
  }

  function clearLayers(mainSeries) {
    if (state.markersApi) {
      try { state.markersApi.setMarkers([]); } catch {}
    }
    if (mainSeries && state.priceLines.length) {
      for (const pl of state.priceLines) {
        try { mainSeries.removePriceLine(pl); } catch {}
      }
    }
    state.priceLines = [];
  }

  function ensureToolbarButtons() {
    const bar = document.getElementById("chart-toolbar");
    if (!bar) return;
    const spacer = bar.querySelector(".chart-toolbar-spacer");

    if (!document.getElementById("hetman-toggle-events")) {
      const btnEv = document.createElement("button");
      btnEv.id = "hetman-toggle-events";
      btnEv.type = "button";
      btnEv.className = "chart-tool-button";
      btnEv.title = "Pokaż/ukryj znaczniki zdarzeń na świecach: E (raporty), I (insiderzy MAR), R (rekomendacje BM)";
      btnEv.textContent = "Zdarzenia E/I/R";
      btnEv.addEventListener("click", () => {
        state.showEvents = !state.showEvents;
        syncButtonStyles();
        if (state.lastCtx) applyOverlay(state.lastCtx);
      });
      if (spacer) spacer.insertAdjacentElement("beforebegin", btnEv);
      else bar.appendChild(btnEv);
    }

    if (!document.getElementById("hetman-toggle-fv")) {
      const btnFv = document.createElement("button");
      btnFv.id = "hetman-toggle-fv";
      btnFv.type = "button";
      btnFv.className = "chart-tool-button";
      btnFv.title = "Pokaż/ukryj poziome linie: Wartość godziwa Hetman (12M), strefa MoS i Konsensus BM";
      btnFv.textContent = "Wycena FV/MoS";
      btnFv.addEventListener("click", () => {
        state.showFvLines = !state.showFvLines;
        syncButtonStyles();
        if (state.lastCtx) applyOverlay(state.lastCtx);
      });
      if (spacer) spacer.insertAdjacentElement("beforebegin", btnFv);
      else bar.appendChild(btnFv);
    }
    syncButtonStyles();
  }

  function syncButtonStyles() {
    const bEv = document.getElementById("hetman-toggle-events");
    const bFv = document.getElementById("hetman-toggle-fv");
    if (bEv) {
      bEv.setAttribute("aria-pressed", String(state.showEvents));
      bEv.style.borderColor = state.showEvents ? "#c9a86a" : "";
      bEv.style.color = state.showEvents ? "#e2c285" : "";
    }
    if (bFv) {
      bFv.setAttribute("aria-pressed", String(state.showFvLines));
      bFv.style.borderColor = state.showFvLines ? "#089981" : "";
      bFv.style.color = state.showFvLines ? "#26a69a" : "";
    }
  }

  function updateSidebarEvents(tk, items) {
    // Znajdz kontener "Ostatnie zdarzenia" w prawym panelu charts.html
    const targets = [
      document.getElementById("chart-events-list"),
      document.getElementById("chart-recent-events"),
      document.querySelector(".chart-events-list"),
      document.querySelector("[data-chart-events]"),
    ].filter(Boolean);

    let box = targets[0];
    if (!box) {
      // Fallback: szukaj po naglowku "Ostatnie zdarzenia"
      for (const el of document.querySelectorAll("h3, h4, .panel-title, .watchlist-title, strong, span")) {
        if (/ostatnie zdarzenia/i.test(el.textContent || "")) {
          const sib = el.nextElementSibling;
          if (sib) { box = sib; break; }
        }
      }
    }
    if (!box) return;
    if (!items.length) return;

    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
    const badgeColor = (kind) =>
      kind === "I+" ? "#26a69a" : kind === "I-" ? "#ef5350" : kind === "R" ? "#38bdf8" : "#c9a86a";

    box.innerHTML = items.slice(0, 7).map((it) => `
      <div style="padding:6px 8px;border-bottom:1px solid #1b212d;font-size:11.5px;line-height:1.35;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px;">
          <span style="font:700 10px monospace;color:${badgeColor(it.kind)};border:1px solid ${badgeColor(it.kind)};padding:1px 5px;">${esc(it.tag)}</span>
          <span style="color:#6e7b8f;font:500 10.5px monospace;">${esc(it.date)}</span>
        </div>
        <div style="color:#dbe3ef;">${esc(it.label)}</div>
      </div>
    `).join("");
  }

  async function applyOverlay(ctx) {
    const { mainSeries, bars, closeOnly, record } = ctx || {};
    if (!mainSeries || !Array.isArray(bars) || !bars.length) return;
    clearLayers(mainSeries);

    const tk = resolveTicker(record);
    if (!tk) return;
    await ensureSharedData();

    const comp = (cache.bundle?.companies || []).find((c) => String(c.ticker || "").toUpperCase() === tk);
    if (!comp) return; // Indeks / ETF bez karty spolki GPW

    const detail = await getStockDetail(tk);
    const LC = window.LightweightCharts;

    // 1) ZNACZNIKI ZDARZEN NA SWIECACH (E = raporty, I = insiderzy MAR, R = rekomendacje BM)
    const feedItems = [];
    const rawMarkers = [];

    // Raporty okresowe (E) z fundamentals_pit
    const fp = detail?.fundamentals_pit || {};
    const qList = [...(fp.quarters || []), ...(fp.fy || [])];
    const seenE = new Set();
    for (const q of qList) {
      const fdt = String(q.filing_date || "").slice(0, 10);
      if (fdt.length < 10 || seenE.has(fdt)) continue;
      seenE.add(fdt);
      const lbl = q.period_label || q.period_type || "Raport";
      const net = q.net_income != null ? ` · Zysk: ${Number(q.net_income).toFixed(1)} mln` : "";
      feedItems.push({ date: fdt, kind: "E", tag: "RAPORT", label: `Raport ${lbl}${net}` });
      const bt = snapToBarTime(bars, fdt);
      if (bt) {
        rawMarkers.push({
          time: bt,
          position: "belowBar",
          color: "#c9a86a",
          shape: "circle",
          text: `E ${String(lbl).slice(0, 7)}`,
        });
      }
    }

    // Insiderzy MAR (I+ / I-)
    for (const ins of cache.corp?.insiders_by_ticker?.[tk] || []) {
      const dt = String(ins.date || "").slice(0, 10);
      const isBuy = ins.side === "BUY";
      const isSell = ins.side === "SELL";
      const kind = isBuy ? "I+" : isSell ? "I-" : "I";
      feedItems.push({
        date: dt,
        kind,
        tag: isBuy ? "INSIDER KUPNO" : isSell ? "INSIDER SPRZED." : "INSIDER MAR",
        label: String(ins.person || "Transakcja MAR").slice(0, 95),
      });
      const bt = snapToBarTime(bars, dt);
      if (bt) {
        rawMarkers.push({
          time: bt,
          position: isBuy ? "belowBar" : "aboveBar",
          color: isBuy ? "#26a69a" : isSell ? "#ef5350" : "#e2c285",
          shape: isBuy ? "arrowUp" : isSell ? "arrowDown" : "square",
          text: isBuy ? "I+ KUP" : isSell ? "I- SPRZ" : "I",
        });
      }
    }

    // Rekomendacje domow maklerskich (R)
    for (const rec of cache.recs?.by_ticker?.[tk] || []) {
      const dt = String(rec.date || "").slice(0, 10);
      const tpTxt = rec.target_price ? ` → ${Number(rec.target_price).toFixed(2)} zł` : "";
      feedItems.push({
        date: dt,
        kind: "R",
        tag: "REKOMENDACJA",
        label: `${rec.broker}: ${rec.action}${tpTxt}`,
      });
      const bt = snapToBarTime(bars, dt);
      if (bt) {
        rawMarkers.push({
          time: bt,
          position: "aboveBar",
          color: "#38bdf8",
          shape: "circle",
          text: rec.target_price ? `R ${Math.round(Number(rec.target_price))}` : "R",
        });
      }
    }

    // Komunikaty ESPI do prawego panelu
    for (const esp of (cache.corp?.espi_by_ticker?.[tk] || []).slice(0, 4)) {
      feedItems.push({
        date: String(esp.date || "").slice(0, 10),
        kind: "E",
        tag: esp.system || "ESPI",
        label: String(esp.title || "").slice(0, 100),
      });
    }

    feedItems.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    updateSidebarEvents(tk, feedItems);

    if (state.showEvents && rawMarkers.length && !closeOnly && LC) {
      rawMarkers.sort((a, b) => String(a.time).localeCompare(String(b.time)));
      // Deduplikuj jesli na tej samej swiecy sa 2 identyczne teksty
      const dedup = [];
      const seenM = new Set();
      for (const m of rawMarkers) {
        const k = `${m.time}|${m.text}`;
        if (!seenM.has(k)) { seenM.add(k); dedup.push(m); }
      }
      try {
        if (typeof LC.createSeriesMarkers === "function") {
          state.markersApi = LC.createSeriesMarkers(mainSeries, dedup);
        }
      } catch {}
    }

    // 2) POZIOME LINIE WYCENY HETMAN (FV 12M, Strefa MoS, Konsensus BM)
    if (state.showFvLines && typeof mainSeries.createPriceLine === "function") {
      const rating = String(comp.rating || "").toUpperCase();
      const isSpecial = ["DISTRESS", "PIPELINE", "AUDYT"].includes(rating);
      const fv = Number(comp.fv_pro_12m);
      const mosLo = Number(comp.mos_low);
      const mosHi = Number(comp.mos_high);
      const bmTp = Number(comp.target_price);

      const addLine = (price, title, color, style) => {
        if (!Number.isFinite(price) || price <= 0) return;
        try {
          const pl = mainSeries.createPriceLine({
            price,
            color,
            lineWidth: style === 0 ? 2 : 1,
            lineStyle: style, // 0=Solid, 1=Dotted, 2=Dashed
            axisLabelVisible: true,
            title,
          });
          if (pl) state.priceLines.push(pl);
        } catch {}
      };

      if (!isSpecial && Number.isFinite(fv) && fv > 0) {
        addLine(fv, `Hetman FV 12M (${fv.toFixed(2)})`, "#c9a86a", 2);
        if (Number.isFinite(mosHi) && mosHi > 0) addLine(mosHi, `MoS góra (${mosHi.toFixed(2)})`, "#089981", 1);
        if (Number.isFinite(mosLo) && mosLo > 0) addLine(mosLo, `MoS dół (${mosLo.toFixed(2)})`, "rgba(8,153,129,0.65)", 1);
      }
      if (Number.isFinite(bmTp) && bmTp > 0) {
        addLine(bmTp, `Konsensus BM (${bmTp.toFixed(2)})`, "#38bdf8", 2);
      }
    }
  }

  window.addEventListener("hetman:chart-ready", (ev) => {
    state.lastCtx = ev.detail || null;
    ensureToolbarButtons();
    if (state.lastCtx) applyOverlay(state.lastCtx);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensureToolbarButtons, { once: true });
  else ensureToolbarButtons();
})();
