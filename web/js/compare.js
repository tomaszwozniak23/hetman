/**
 * HETMAN PEER COMPARE — Porownywarka 2-4 spolek GPW + wykres % + eksport PNG na X
 */
(function () {
  "use strict";

  const COLORS = ["#c9a86a", "#26a69a", "#38bdf8", "#f472b6"];
  const PRESETS = [
    { label: "Banki WIG20", tickers: ["PKO", "PEO", "MBK", "ALR"] },
    { label: "Retail & E-com", tickers: ["LPP", "DNP", "ALE", "PCO"] },
    { label: "Tech & Fintech", tickers: ["XTB", "ACP", "SNT", "TXT"] },
    { label: "Paliwa & Energia", tickers: ["PKN", "PGE", "TPE", "ENA"] },
    { label: "Deweloperzy", tickers: ["DOM", "DVL", "1AT", "MUR"] },
  ];

  const state = {
    companies: [],
    byTicker: new Map(),
    bankMetrics: {},
    details: new Map(),
    selected: ["PKO", "PEO", "MBK", "ALR"],
    rangeBars: 252,
    chart: null,
  };

  function toNum(v) {
    const n = Number(v);
    return v !== null && v !== undefined && v !== "" && Number.isFinite(n) ? n : null;
  }
  function fmt(v, d = 2, suf = "") {
    const n = toNum(v);
    if (n === null) return "—";
    return `${n.toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d })}${suf}`;
  }
  function fmtSigned(v, d = 1, suf = "%") {
    const n = toNum(v);
    if (n === null) return "—";
    return `${n > 0 ? "+" : ""}${fmt(n, d, suf)}`;
  }
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  async function loadDetail(tk) {
    if (!tk) return null;
    if (state.details.has(tk)) return state.details.get(tk);
    try {
      const r = await fetch(`data/stocks/${encodeURIComponent(tk)}.json`, { cache: "no-store" });
      if (r.ok) {
        const d = await r.json();
        state.details.set(tk, d);
        return d;
      }
    } catch {}
    return null;
  }

  function activeTickers() {
    return [...new Set(state.selected.filter((tk) => tk && state.byTicker.has(tk)))];
  }

  function renderPresets() {
    const host = document.getElementById("pc-presets");
    if (!host) return;
    host.innerHTML = PRESETS.map((p, i) => `<button type="button" class="pc-btn" data-preset="${i}">${esc(p.label)}</button>`).join("");
    host.querySelectorAll("[data-preset]").forEach((btn) => btn.addEventListener("click", () => {
      const p = PRESETS[Number(btn.dataset.preset)];
      if (!p) return;
      state.selected = p.tickers.slice(0, 4);
      while (state.selected.length < 4) state.selected.push("");
      renderSelectors();
      refreshAll();
    }));
  }

  function renderSelectors() {
    const host = document.getElementById("pc-selectors");
    if (!host) return;
    const sorted = state.companies.slice().sort((a, b) => String(a.ticker).localeCompare(String(b.ticker)));
    host.innerHTML = [0, 1, 2, 3].map((idx) => {
      const cur = state.selected[idx] || "";
      return `
        <div class="pc-slot" style="border-top-color:${COLORS[idx]}">
          <label for="pc-sel-${idx}">Spółka ${idx + 1}${idx >= 2 ? " (opcjonalnie)" : ""}</label>
          <select id="pc-sel-${idx}" class="pc-select" data-slot="${idx}">
            ${idx >= 2 ? `<option value="">— Brak —</option>` : ""}
            ${sorted.map((c) => `<option value="${esc(c.ticker)}" ${cur === c.ticker ? "selected" : ""}>${esc(c.ticker)} — ${esc(c.name)}</option>`).join("")}
          </select>
        </div>
      `;
    }).join("");
    host.querySelectorAll("select").forEach((sel) => sel.addEventListener("change", (e) => {
      state.selected[Number(e.target.dataset.slot)] = e.target.value;
      refreshAll();
    }));
  }

  async function renderRelChart(tks) {
    const dom = document.getElementById("pc-rel-chart");
    if (!dom || !window.echarts) return;
    const details = await Promise.all(tks.map((tk) => loadDetail(tk)));

    // Wspolna os dat z ostatnich N sesji
    const maps = details.map((d) => {
      const m = new Map();
      for (const b of d?.history || []) {
        const dt = String(b.trade_date || "").slice(0, 10);
        const cl = toNum(b.close);
        if (dt.length === 10 && cl && cl > 0) m.set(dt, cl);
      }
      return m;
    });
    const allDates = Array.from(new Set(maps.flatMap((m) => Array.from(m.keys())))).sort();
    const dates = allDates.slice(-state.rangeBars);

    const series = tks.map((tk, idx) => {
      const m = maps[idx];
      let base = null;
      let lastVal = null;
      const data = dates.map((dt) => {
        const v = m.get(dt) ?? lastVal;
        if (v !== null && v !== undefined) lastVal = v;
        if (v === null || v === undefined) return null;
        if (base === null) base = v;
        return Number((((v / base) - 1) * 100).toFixed(2));
      });
      return {
        name: tk,
        type: "line",
        showSymbol: false,
        smooth: false,
        lineStyle: { width: 2.2, color: COLORS[idx % COLORS.length] },
        itemStyle: { color: COLORS[idx % COLORS.length] },
        data,
      };
    });

    if (state.chart) { try { state.chart.dispose(); } catch {} }
    state.chart = window.echarts.init(dom, null, { renderer: "canvas" });
    state.chart.setOption({
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        backgroundColor: "#0c0f15",
        borderColor: "#c9a86a",
        borderWidth: 1,
        textStyle: { color: "#f1f5f9", fontSize: 12 },
        valueFormatter: (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${Number(v).toFixed(2)}%`),
      },
      legend: { top: 0, textStyle: { color: "#cbd5e1", fontFamily: "JetBrains Mono, monospace", fontSize: 11 } },
      grid: { left: 52, right: 20, top: 34, bottom: 28 },
      xAxis: { type: "category", data: dates, axisLine: { lineStyle: { color: "#262d3c" } }, axisLabel: { color: "#7e8b9e", fontSize: 11 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#191f2b" } }, axisLabel: { color: "#7e8b9e", fontSize: 11, formatter: "{value}%" } },
      series,
    });
  }

  function renderTable(tks) {
    const host = document.getElementById("pc-table-host");
    if (!host) return;
    const comps = tks.map((tk) => state.byTicker.get(tk)).filter(Boolean);
    const anyBank = comps.some((c) => c.sector_16 === "banks");
    const bm = (c) => state.bankMetrics?.[c.ticker] || state.details.get(c.ticker)?.bank_metrics || {};

    const sections = [
      {
        title: "Notowania i skala",
        rows: [
          { lbl: "Kurs zamknięcia (PLN)", get: (c) => toNum(c.price), fmt: (v) => fmt(v, 2, " zł") },
          { lbl: "Zmiana 1D", get: (c) => toNum(c.perf_1d_pct ?? c.change_1d_pct), fmt: (v) => fmtSigned(v, 2, "%"), best: "max" },
          { lbl: "Zmiana 1M", get: (c) => toNum(c.perf_1m_pct), fmt: (v) => fmtSigned(v, 1, "%"), best: "max" },
          { lbl: "Zmiana 1R", get: (c) => toNum(c.perf_1y_pct), fmt: (v) => fmtSigned(v, 1, "%"), best: "max" },
          { lbl: "Kapitalizacja (mln PLN)", get: (c) => toNum(c.mcap_mln), fmt: (v) => fmt(v, 0, " mln") },
        ],
      },
      {
        title: "Wycena Hetman Quant v9.0.1 vs Konsensus BM",
        rows: [
          { lbl: "Wartość godziwa Hetman (12M)", get: (c) => (["DISTRESS", "PIPELINE", "AUDYT"].includes(String(c.rating || "").toUpperCase()) ? null : toNum(c.fv_pro_12m)), fmt: (v, c) => (v !== null ? fmt(v, 2, " zł") : String(c.rating || "BRAK")) },
          { lbl: "Potencjał wg Hetmana", get: (c) => (["DISTRESS", "PIPELINE", "AUDYT"].includes(String(c.rating || "").toUpperCase()) ? null : toNum(c.upside_pro_pct)), fmt: (v) => fmtSigned(v, 1, "%"), best: "max" },
          { lbl: "Rating Hetman", get: (c) => null, fmt: (_v, c) => `<span class="pc-pill">${esc(c.rating || "—")}</span>` },
          { lbl: "Konsensus BM (Target)", get: (c) => toNum(c.target_price), fmt: (v) => fmt(v, 2, " zł") },
          { lbl: "Potencjał wg BM", get: (c) => toNum(c.target_upside_pct), fmt: (v) => fmtSigned(v, 1, "%"), best: "max" },
        ],
      },
      {
        title: "Mnożniki i dywidenda",
        rows: [
          { lbl: "C/Z (P/E)", get: (c) => { const v = toNum(c.pe); return v && v > 0 ? v : null; }, fmt: (v) => fmt(v, 1, "x"), best: "min" },
          { lbl: "C/WK (P/BV)", get: (c) => { const v = toNum(c.pb); return v && v > 0 ? v : null; }, fmt: (v) => fmt(v, 2, "x"), best: "min" },
          { lbl: "EV / EBITDA", get: (c) => { const v = toNum(c.ev_ebitda); return v && v > 0 ? v : null; }, fmt: (v) => fmt(v, 1, "x"), best: "min" },
          { lbl: "Stopa dywidendy (DY%)", get: (c) => toNum(c.div_yield_pct), fmt: (v) => fmt(v, 2, "%"), best: "max" },
          { lbl: "Payout z zysku", get: (c) => toNum(c.payout_pct), fmt: (v) => fmt(v, 0, "%") },
        ],
      },
      ...(anyBank ? [{
        title: "Wskaźniki bankowe (TTM)",
        rows: [
          { lbl: "Marża odsetkowa (NIM)", get: (c) => toNum(bm(c).nim_pct), fmt: (v) => fmt(v, 2, "%"), best: "max" },
          { lbl: "Koszty / Dochody (C/I)", get: (c) => toNum(bm(c).ci_pct), fmt: (v) => fmt(v, 1, "%"), best: "min" },
          { lbl: "Koszt ryzyka (CoR)", get: (c) => toNum(bm(c).cor_pct), fmt: (v) => fmt(v, 2, "%"), best: "min" },
          { lbl: "Kredyty / Depozyty (L/D)", get: (c) => toNum(bm(c).ltd_pct), fmt: (v) => fmt(v, 1, "%") },
          { lbl: "ROA (TTM)", get: (c) => toNum(bm(c).roa_pct), fmt: (v) => fmt(v, 2, "%"), best: "max" },
        ],
      }] : []),
      {
        title: "Jakość, wzrost i technika",
        rows: [
          { lbl: "Rentowność ROE", get: (c) => toNum(bm(c).roe_pct ?? c.roe_pct), fmt: (v) => fmt(v, 1, "%"), best: "max" },
          { lbl: "Marża netto", get: (c) => toNum(c.net_margin_pct), fmt: (v) => fmt(v, 1, "%"), best: "max" },
          { lbl: "Przychody r/r", get: (c) => toNum(c.rev_growth_yoy_pct), fmt: (v) => fmtSigned(v, 1, "%"), best: "max" },
          { lbl: "Zysk netto r/r", get: (c) => toNum(c.net_income_growth_yoy_pct), fmt: (v) => fmtSigned(v, 1, "%"), best: "max" },
          { lbl: "Piotroski F-Score", get: (c) => toNum(c.piotroski_f_score), fmt: (v) => (v !== null ? `${v}/9` : "—"), best: "max" },
          { lbl: "Dług netto / EBITDA", get: (c) => toNum(c.net_debt_ebitda), fmt: (v) => fmt(v, 2, "x"), best: "min" },
          { lbl: "RSI (14)", get: (c) => toNum(c.rsi_14), fmt: (v) => fmt(v, 1) },
          { lbl: "Dystans do EMA200", get: (c) => toNum(c.dist_ema200_pct), fmt: (v) => fmtSigned(v, 1, "%") },
        ],
      },
    ];

    const thead = `<tr><th>Metryka</th>${comps.map((c, idx) => `
      <th style="border-top:3px solid ${COLORS[idx % COLORS.length]}">
        <a href="stocks.html?ticker=${encodeURIComponent(c.ticker)}" style="color:#f8fafc;text-decoration:none;font-family:'JetBrains Mono',monospace;">${esc(c.ticker)}</a>
        <div style="font-size:11px;font-weight:400;color:#8391a6;">${esc(c.name)}</div>
      </th>`).join("")}</tr>`;

    const tbody = sections.map((sec) => {
      const headRow = `<tr class="pc-sec-row"><td colspan="${comps.length + 1}">${esc(sec.title)}</td></tr>`;
      const dataRows = sec.rows.map((r) => {
        const vals = comps.map((c) => r.get(c));
        const valid = vals.filter((v) => v !== null);
        let bestVal = null;
        if (r.best === "max" && valid.length >= 2) bestVal = Math.max(...valid);
        if (r.best === "min" && valid.length >= 2) bestVal = Math.min(...valid);
        return `<tr><td>${esc(r.lbl)}</td>${comps.map((c, i) => {
          const v = vals[i];
          const isBest = bestVal !== null && v === bestVal;
          return `<td class="${isBest ? "pc-best" : ""}">${r.fmt(v, c)}</td>`;
        }).join("")}</tr>`;
      }).join("");
      return headRow + dataRows;
    }).join("");

    host.innerHTML = `<table class="pc-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
  }

  function exportComparePng() {
    const tks = activeTickers();
    const comps = tks.map((tk) => state.byTicker.get(tk)).filter(Boolean);
    if (!comps.length) return;
    const W = 1200, H = 675;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#080b10"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#c9a86a"; ctx.fillRect(0, 0, W, 4);
    ctx.strokeStyle = "#1f2532"; ctx.lineWidth = 2; ctx.strokeRect(24, 24, W - 48, H - 48);

    ctx.fillStyle = "#c9a86a"; ctx.font = "700 13px 'JetBrains Mono', monospace";
    ctx.fillText("HETMAN // PEER COMPARE GPW", 52, 62);
    ctx.textAlign = "right"; ctx.fillStyle = "#7e8b9e";
    ctx.fillText(`SESJA: ${comps[0].as_of_date || ""}`, W - 52, 62);
    ctx.textAlign = "left";

    ctx.fillStyle = "#f8fafc"; ctx.font = "400 34px Georgia, serif";
    ctx.fillText(`Porównanie: ${comps.map((c) => c.ticker).join(" vs ")}`, 52, 114);

    const anyBank = comps.some((c) => c.sector_16 === "banks");
    const bm = (c) => state.bankMetrics?.[c.ticker] || {};
    const rows = [
      ["Kurs (PLN)", (c) => fmt(c.price, 2, " zl")],
      ["Zmiana 1R", (c) => fmtSigned(c.perf_1y_pct, 1, "%")],
      ["Wartosc godziwa 12M", (c) => (["DISTRESS", "PIPELINE", "AUDYT"].includes(String(c.rating || "").toUpperCase()) ? String(c.rating) : fmt(c.fv_pro_12m, 2, " zl"))],
      ["Potencjal Hetman", (c) => (["DISTRESS", "PIPELINE", "AUDYT"].includes(String(c.rating || "").toUpperCase()) ? "-" : fmtSigned(c.upside_pro_pct, 1, "%"))],
      ["Konsensus BM", (c) => fmt(c.target_price, 2, " zl")],
      ["C/Z  |  C/WK", (c) => `${fmt(c.pe, 1, "x")}  |  ${fmt(c.pb, 2, "x")}`],
      ...(anyBank
        ? [["NIM  |  C/I", (c) => `${fmt(bm(c).nim_pct, 2, "%")}  |  ${fmt(bm(c).ci_pct, 1, "%")}`]]
        : [["Marza netto", (c) => fmt(c.net_margin_pct, 1, "%")]]),
      ["ROE  |  DY%", (c) => `${fmt(bm(c).roe_pct ?? c.roe_pct, 1, "%")}  |  ${fmt(c.div_yield_pct, 1, "%")}`],
      ["Rating Hetman", (c) => String(c.rating || "-")],
    ];

    const col0 = 260;
    const colW = (W - 104 - col0) / comps.length;
    const startY = 148;
    const rowH = 44;

    // Naglowek tabeli
    ctx.fillStyle = "#111621"; ctx.fillRect(52, startY, W - 104, 46);
    comps.forEach((c, i) => {
      const x = 52 + col0 + i * colW;
      ctx.fillStyle = COLORS[i % COLORS.length]; ctx.fillRect(x, startY, colW - 2, 3);
      ctx.fillStyle = "#f8fafc"; ctx.font = "700 18px 'JetBrains Mono', monospace";
      ctx.fillText(c.ticker, x + 16, startY + 30);
    });

    rows.forEach(([lbl, fn], rIdx) => {
      const y = startY + 46 + rIdx * rowH;
      ctx.fillStyle = rIdx % 2 === 0 ? "#0c0f15" : "#0a0d13";
      ctx.fillRect(52, y, W - 104, rowH);
      ctx.strokeStyle = "#1a202c"; ctx.beginPath(); ctx.moveTo(52, y + rowH); ctx.lineTo(W - 52, y + rowH); ctx.stroke();
      ctx.fillStyle = "#94a3b8"; ctx.font = "600 13px Inter, sans-serif";
      ctx.fillText(lbl, 66, y + 27);
      comps.forEach((c, i) => {
        const x = 52 + col0 + i * colW;
        const txt = fn(c);
        ctx.fillStyle = txt.startsWith("+") ? "#26a69a" : txt.startsWith("-") && txt.endsWith("%") ? "#ef5350" : "#f8fafc";
        ctx.font = "700 14.5px 'JetBrains Mono', monospace";
        ctx.fillText(txt, x + 16, y + 27);
      });
    });

    ctx.fillStyle = "#64748b"; ctx.font = "500 11.5px 'JetBrains Mono', monospace";
    ctx.fillText("hetman.tomaszwozniak24.workers.dev/compare  |  Hetman Quant v9.0.1", 52, H - 38);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `hetman-compare-${comps.map((c) => c.ticker.toLowerCase()).join("-")}.png`;
    a.click();
  }

  async function refreshAll() {
    const tks = activeTickers();
    if (!tks.length) return;
    await renderRelChart(tks);
    renderTable(tks);
  }

  async function init() {
    const [bRes, bmRes] = await Promise.all([
      fetch("data/stocks_bundle.json", { cache: "no-store" }),
      fetch("data/bank_metrics_bundle.json", { cache: "no-store" }).catch(() => null),
    ]);
    if (bRes.ok) {
      const b = await bRes.json();
      state.companies = b.companies || [];
      for (const c of state.companies) state.byTicker.set(String(c.ticker).toUpperCase(), c);
    }
    if (bmRes && bmRes.ok) {
      const bm = await bmRes.json();
      state.bankMetrics = bm.banks || {};
    }

    // Obsluga parametru ?tickers=PKO,PEO,MBK
    const qp = new URLSearchParams(location.search).get("tickers");
    if (qp) {
      const list = qp.split(",").map((s) => s.trim().toUpperCase()).filter((tk) => state.byTicker.has(tk)).slice(0, 4);
      if (list.length >= 2) {
        state.selected = list;
        while (state.selected.length < 4) state.selected.push("");
      }
    }

    renderPresets();
    renderSelectors();
    document.querySelectorAll("#pc-range-seg button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#pc-range-seg button").forEach((x) => x.classList.remove("is-active"));
      b.classList.add("is-active");
      state.rangeBars = Number(b.dataset.range) || 252;
      refreshAll();
    }));
    document.getElementById("pc-export-x")?.addEventListener("click", exportComparePng);
    window.addEventListener("resize", () => { if (state.chart) try { state.chart.resize(); } catch {} });
    await refreshAll();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
