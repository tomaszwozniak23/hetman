import { alignSeries, transform, correlationSummary, crossCorrelation, runMultiFactorOLS, computeEventStudy, runHistoricalStress } from "./macro_stats.js?v=33";
import { makePortfolioSeries, initExtras, activateExtras, updateExtras } from "./macro_lab_extras.js?v=33";
import { mountAnalysisLibrary } from "./analysis_library.js?v=33";
import STAT_CATALOG from "./stat_catalog.js?v=33";
import runStatisticalMethod from "./stat_engine.js?v=33";
import { isStat3DMethod, buildStat3DData, renderStat3D, purgeStat3D } from "./stat_3d.js?v=33";
import { exportHetmanChartPng } from "./chart_export.js?v=33";

const $ = id => document.getElementById(id);
const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
const on = (id, event, handler) => { $(id)?.addEventListener(event, handler); };
const format = value => Number.isFinite(value) ? new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 3 }).format(value) : (typeof value === "string" ? value : "—");

const SERIES_COLORS = ["#c9a86a", "#089981", "#6ea8fe", "#e6edf3", "#f23645", "#b48ead", "#d08770", "#4cc9f0"];
const SLOT_KEYS = ["one", "two", "three", "four"];
const MAX_SERIES = 8;

const charts = new Map();
let series = [];
let selectedSeriesIds = [];
let current = null;
const activeMethodBySlot = { one: null, two: null, three: null, four: null };
const workbenchState = {
  layout: "single",
  activeSlot: "one",
  panels: { one: "correlation", two: "regression" },
};

const chartOption = {
  backgroundColor: "transparent",
  color: SERIES_COLORS,
  textStyle: { color: "#c4c9d2", fontFamily: "Inter, sans-serif" },
  tooltip: { trigger: "axis", backgroundColor: "#0e1117", borderColor: "#2b3240", textStyle: { color: "#f4f6f9" } },
  grid: { left: 56, right: 28, top: 36, bottom: 48 },
  xAxis: { type: "category", axisLine: { lineStyle: { color: "#2b3240" } }, axisLabel: { color: "#9aa3b2" } },
  yAxis: { type: "value", scale: true, axisLabel: { color: "#9aa3b2" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
};

function visibleSlotsForLayout(layout) {
  if (layout === "split") return ["one", "two"];
  if (layout === "triple") return ["one", "two", "three"];
  if (layout === "quad") return ["one", "two", "three", "four"];
  return ["one"];
}

function getSelectedSeriesObjects() {
  return selectedSeriesIds.map(id => series.find(s => s.id === id)).filter(Boolean);
}

function getSeriesTags() {
  return getSelectedSeriesObjects().map((s, idx) => ({
    id: s.id,
    name: s.name || s.id,
    color: SERIES_COLORS[idx % SERIES_COLORS.length],
  }));
}

function syncHiddenSeriesSelects() {
  const selA = $("series-a"), selB = $("series-b");
  const first = selectedSeriesIds[0] || series[0]?.id || "";
  const second = selectedSeriesIds[1] || first;
  if (selA && first) selA.value = first;
  if (selB && second) selB.value = second;
}

function renderSeriesPills() {
  const wrap = $("series-pills-wrap");
  const addBtn = $("series-add-btn");
  if (!wrap || !addBtn) return;
  wrap.querySelectorAll(".series-pill").forEach(el => el.remove());

  const objs = getSelectedSeriesObjects();
  objs.forEach((item, idx) => {
    const pill = document.createElement("span");
    pill.className = "series-pill";
    const role = idx === 0 ? "A" : idx === 1 ? "B" : `S${idx + 1}`;
    const color = SERIES_COLORS[idx % SERIES_COLORS.length];
    pill.innerHTML = `<span class="series-pill-dot" style="background:${color}"></span>
      <span class="series-pill-role">${role}</span>
      <span>${item.name || item.id}</span>
      ${objs.length > 1 ? `<button type="button" class="series-pill-remove" data-remove-series="${item.id}" aria-label="Usuń ${item.name || item.id}">×</button>` : ""}`;
    wrap.insertBefore(pill, addBtn);
  });

  wrap.querySelectorAll("[data-remove-series]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.removeSeries;
      if (selectedSeriesIds.length <= 1) return;
      selectedSeriesIds = selectedSeriesIds.filter(s => s !== id);
      syncHiddenSeriesSelects();
      renderSeriesPills();
      renderSeriesPickerList($("series-picker-search")?.value || "");
      update();
    });
  });

  addBtn.hidden = selectedSeriesIds.length >= MAX_SERIES;
}

function renderSeriesPickerList(query = "") {
  const list = $("series-picker-list");
  if (!list) return;
  const q = query.trim().toLowerCase();
  const filtered = series.filter(s =>
    !q ||
    String(s.name || "").toLowerCase().includes(q) ||
    String(s.id || "").toLowerCase().includes(q) ||
    String(s.category || "").toLowerCase().includes(q)
  );
  const grouped = new Map();
  for (const item of filtered) {
    const cat = item.category || "Inne";
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(item);
  }
  list.replaceChildren();
  if (!grouped.size) {
    const empty = document.createElement("p");
    empty.className = "macro-note";
    empty.style.padding = "12px";
    empty.textContent = "Brak pasujących serii.";
    list.append(empty);
    return;
  }
  for (const [cat, items] of grouped.entries()) {
    const header = document.createElement("div");
    header.className = "series-picker-group";
    header.textContent = `${cat} (${items.length})`;
    list.append(header);
    for (const item of items) {
      const active = selectedSeriesIds.includes(item.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `series-picker-item${active ? " is-selected" : ""}`;
      btn.innerHTML = `<span>${active ? "✓ " : "+ "}${item.name || item.id}</span><span class="series-picker-meta">${item.frequency || ""} · ${item.last_date || ""}</span>`;
      btn.addEventListener("click", () => {
        if (active) {
          if (selectedSeriesIds.length > 1) {
            selectedSeriesIds = selectedSeriesIds.filter(id => id !== item.id);
          }
        } else if (selectedSeriesIds.length < MAX_SERIES) {
          selectedSeriesIds = [...selectedSeriesIds, item.id];
        }
        syncHiddenSeriesSelects();
        renderSeriesPills();
        renderSeriesPickerList($("series-picker-search")?.value || "");
        update();
      });
      list.append(btn);
    }
  }
}

function normalizeFrequency(raw) {
  const v = String(raw || "daily").toLowerCase();
  if (v === "1m" || v === "monthly" || v === "miesięczna") return "monthly";
  return "daily";
}

function applyTransform(values, mode, isRate, frequency) {
  const m = String(mode || "change").toLowerCase();
  if (m === "log" || m === "log_returns") {
    return values.map((v, i) => (i > 0 && Number.isFinite(v) && Number.isFinite(values[i - 1]) && v > 0 && values[i - 1] > 0) ? Math.log(v / values[i - 1]) * 100 : null);
  }
  const mapped = m === "change" ? (isRate ? "diff_bp" : "pct_change")
    : m === "pct" ? "pct_change"
    : ["levels", "pct_change", "diff_bp", "yoy", "zscore"].includes(m) ? m
    : (isRate ? "diff_bp" : "pct_change");
  return transform(values, mapped, frequency);
}

function sliceByWindow(aligned, frequency) {
  const val = String($("macro-window")?.value || "max").toUpperCase();
  const perYear = frequency === "monthly" ? 12 : 252;
  if (val === "1R" || val === "1Y") return aligned.slice(-perYear);
  if (val === "3L" || val === "3Y") return aligned.slice(-perYear * 3);
  if (val === "5L" || val === "5Y") return aligned.slice(-perYear * 5);
  return aligned;
}

function showChart(id, option) {
  const element = $(id);
  if (!element) return;
  if (!window.echarts) { element.textContent = "Wykres niedostępny: nie załadowano ECharts."; return; }
  if (!charts.has(id)) charts.set(id, window.echarts.init(element));
  charts.get(id).setOption({ ...chartOption, ...option }, true);
  charts.get(id).resize();
}

function setTable(target, headings, rows) {
  if (!target) return;
  const table = document.createElement("table"), head = document.createElement("tr");
  headings.forEach(text => { const th = document.createElement("th"); th.textContent = text; head.append(th); });
  table.append(head);
  rows.forEach(row => {
    const tr = document.createElement("tr");
    row.forEach(value => { const td = document.createElement("td"); td.textContent = value; tr.append(td); });
    table.append(tr);
  });
  target.replaceChildren(table);
}

function metric(name, value) {
  const box = $("macro-metrics");
  if (!box) return;
  const item = document.createElement("span");
  item.textContent = `${name}: ${value}`;
  box.append(item);
}

function cleanupChartContainer(chartEl) {
  if (!chartEl) return;
  purgeStat3D(chartEl);
  if (window.echarts) {
    const inst = window.echarts.getInstanceByDom(chartEl);
    if (inst) inst.dispose();
  }
  chartEl.innerHTML = "";
}

function setActiveSlot(slot) {
  if (!SLOT_KEYS.includes(slot)) return;
  workbenchState.activeSlot = slot;
  SLOT_KEYS.forEach(key => {
    const el = $(`macro-slot-${key}`);
    el?.classList.toggle("is-active-slot", key === slot);
    const badge = document.querySelector(`[data-slot-badge="${key}"]`);
    if (badge) badge.hidden = key !== slot;
  });
}

function ensureSlotPlaceholders() {
  const visible = visibleSlotsForLayout(workbenchState.layout);
  visible.forEach(slot => {
    const el = $(`macro-slot-${slot}`);
    if (!el) return;
    const hasContent = Boolean(el.querySelector(".stat-result-renderer, [data-panel]:not([hidden])"));
    const existingHint = el.querySelector(".slot-empty-hint");
    if (!hasContent && !existingHint) {
      const hint = document.createElement("div");
      hint.className = "slot-empty-hint";
      hint.textContent = `Puste okno · kliknij, aby otworzyć Bibliotekę Statystyk (104) i dodać analizę`;
      hint.addEventListener("click", () => {
        setActiveSlot(slot);
        $("macro-open-library")?.click();
      });
      el.append(hint);
    } else if (hasContent && existingHint) {
      existingHint.remove();
    }
  });
}

function renderUniversalResult(result, slot = "one", options = {}) {
  const target = $(`macro-slot-${slot}`);
  if (!target) return;
  target.querySelector(".slot-empty-hint")?.remove();

  let panel = target.querySelector(".stat-result-renderer");
  if (panel) cleanupChartContainer(panel.querySelector(".stat-result-chart"));
  if (!panel) {
    panel = document.createElement("section");
    panel.className = "stat-result-renderer macro-card";
    const header = target.querySelector(".slot-header");
    if (header) header.after(panel);
    else target.prepend(panel);
  }

  const stats = result?.summaryStats || (result && typeof result === "object" ? result : {});
  const kpis = Object.entries(stats)
    .filter(([, v]) => typeof v === "number" || typeof v === "string")
    .slice(0, 10);
  const hyp = result?.hypothesis;
  const rawP = hyp?.p ?? result?.pValue; const pValue = Number.isFinite(rawP) ? rawP : null;
  const isReject = pValue != null && pValue < 0.05;
  const badgeClass = isReject ? "reject" : "neutral";
  const height = options.is3D ? 440 : 340;
  const titleText = result?.title || "Wynik statystyczny";

  panel.innerHTML = `<div class="chart-brand-header">
      <img src="assets/hetman-logo.svg" alt="HETMAN" class="chart-brand-logo" />
      <h2 style="margin:0;font-size:15px;">${titleText}</h2>
      <div class="chart-card-actions">
        <button type="button" class="btn-export-x" data-export-stat-panel="${slot}">Pobierz pod X (PNG)</button>
        <button type="button" class="btn-close-card" data-close-stat-panel="${slot}" aria-label="Zamknij analizę">×</button>
      </div>
    </div>
    <div class="stat-kpis">${kpis.map(([k, v]) => `<div><small>${k}</small><strong>${format(v)}</strong></div>`).join("")}</div>
    ${hyp || pValue != null ? `<div class="stat-interpretation ${badgeClass}"><strong>${isReject ? "Odrzuć H₀ (istotne)" : "Brak podstaw do odrzucenia H₀"}</strong><span>${typeof hyp === "string" ? hyp : ""}${pValue != null ? ` p = ${pValue < 0.0001 ? "<0,0001" : format(pValue)} · próg α = 0,05` : ""}</span></div>` : ""}
    ${result?.warning ? `<p class="macro-warning">${result.warning}</p>` : ""}
    ${result?.note ? `<p class="macro-note">${result.note}</p>` : ""}
    <div class="chart-stage">
      <img src="assets/hetman-logo.svg" alt="" aria-hidden="true" class="chart-watermark" />
      <div class="stat-result-chart" style="height:${height}px;width:100%;"></div>
    </div>
    ${result?.table ? `<div class="stat-result-table"></div>` : ""}`;

  const chartEl = panel.querySelector(".stat-result-chart");

  panel.querySelector("[data-close-stat-panel]")?.addEventListener("click", () => {
    cleanupChartContainer(chartEl);
    panel.remove();
    activeMethodBySlot[slot] = null;
    ensureSlotPlaceholders();
  });

  panel.querySelector("[data-export-stat-panel]")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const orig = btn.textContent;
    btn.textContent = "Generuję PNG…";
    btn.disabled = true;
    try {
      await exportHetmanChartPng({
        chartEl,
        title: titleText,
        subtitle: result?.note || "",
        seriesTags: getSeriesTags(),
        kpis: kpis.slice(0, 6).map(([k, v]) => [k, format(v)]),
        badge: pValue != null ? { text: `${isReject ? "Odrzuć H₀" : "Brak odrzucenia H₀"} · p=${pValue < 0.0001 ? "<0,0001" : format(pValue)}`, reject: isReject } : null,
        footer: result?.note || $("sources")?.textContent || "",
      });
    } catch (err) {
      console.error("PNG export failed:", err);
    } finally {
      btn.textContent = orig;
      btn.disabled = false;
    }
  });

  if (options.is3D) {
    renderStat3D(options.methodId, chartEl, options.context, options.params);
  } else if (window.echarts && chartEl) {
    const chart = window.echarts.init(chartEl);
    const cd = result?.chartData;
    const type = result?.chartType || "line";
    let option = {
      ...chartOption,
      xAxis: { ...chartOption.xAxis, data: cd?.x || [] },
      yAxis: { ...chartOption.yAxis },
      series: [{ type: type === "bar" ? "bar" : "line", data: cd?.y || (Array.isArray(cd) ? cd : []), showSymbol: false }],
    };

    if (type === "fan_mc" && cd?.p50) {
      option = {
        ...chartOption,
        legend: { data: ["P95", "P75", "Mediana (P50)", "P25", "P5"], textStyle: { color: "#c4c9d2" } },
        xAxis: { ...chartOption.xAxis, data: cd.x || [] },
        yAxis: { ...chartOption.yAxis },
        series: [
          { name: "P95", type: "line", data: cd.p95, showSymbol: false, lineStyle: { width: 1, type: "dashed", color: "#00c087" } },
          { name: "P75", type: "line", data: cd.p75, showSymbol: false, lineStyle: { width: 1.5, color: "#38bdf8" } },
          { name: "Mediana (P50)", type: "line", data: cd.p50, showSymbol: false, lineStyle: { width: 2.5, color: "#f4f6f9" } },
          { name: "P25", type: "line", data: cd.p25, showSymbol: false, lineStyle: { width: 1.5, color: "#ff9800" } },
          { name: "P5", type: "line", data: cd.p5, showSymbol: false, lineStyle: { width: 1, type: "dashed", color: "#f23645" } },
        ],
      };
    } else if (type === "underwater" && cd?.y) {
      option = {
        ...chartOption,
        xAxis: { ...chartOption.xAxis, data: cd.x || [] },
        yAxis: { ...chartOption.yAxis, max: 0 },
        series: [{ name: "Drawdown %", type: "line", data: cd.y, showSymbol: false, lineStyle: { color: "#f23645", width: 1.5 }, areaStyle: { color: "rgba(242,54,69,0.28)" } }],
      };
    } else if (type === "scatter_reg" && Array.isArray(cd?.points)) {
      option = {
        ...chartOption,
        tooltip: { trigger: "item" },
        xAxis: { type: "value", scale: true, axisLabel: { color: "#9aa3b2" }, splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } } },
        yAxis: { ...chartOption.yAxis },
        series: [{ type: "scatter", symbolSize: 6, itemStyle: { color: "#38bdf8", opacity: 0.85 }, data: cd.points }],
      };
    } else if (type === "multi_line" && Array.isArray(cd?.series)) {
      option = {
        ...chartOption,
        legend: { data: cd.series.map(s => s.name), textStyle: { color: "#c4c9d2" } },
        xAxis: { ...chartOption.xAxis, data: cd.x || [] },
        yAxis: { ...chartOption.yAxis },
        series: cd.series.map(s => ({ name: s.name, type: "line", data: s.data, showSymbol: false })),
      };
    } else if (type === "heatmap" && Array.isArray(cd?.matrix)) {
      const labels = cd.labels || cd.matrix.map((_, i) => String(i + 1));
      const cells = [];
      cd.matrix.forEach((row, i) => row.forEach((val, j) => cells.push([j, i, Number.isFinite(val) ? Number(val.toFixed(2)) : 0])));
      option = {
        ...chartOption,
        tooltip: { trigger: "item" },
        grid: { left: 110, right: 36, top: 20, bottom: 72 },
        xAxis: { type: "category", data: labels, axisLabel: { color: "#9aa3b2", rotate: 22 } },
        yAxis: { type: "category", data: labels, axisLabel: { color: "#9aa3b2" } },
        visualMap: { min: -1, max: 1, orient: "horizontal", left: "center", bottom: 0, textStyle: { color: "#9aa3b2" }, inRange: { color: ["#f23645", "#1a1d24", "#00c087"] } },
        series: [{ type: "heatmap", data: cells, label: { show: true, color: "#f4f6f9", fontSize: 10 } }],
      };
    } else if (Array.isArray(cd) && cd.length && typeof cd[0] === "number") {
      option = {
        ...chartOption,
        xAxis: { ...chartOption.xAxis, data: cd.map((_, i) => i) },
        yAxis: { ...chartOption.yAxis },
        series: [{ type: "bar", data: cd }],
      };
    }
    chart.setOption(option, true);
  }
  if (result?.table) setTable(panel.querySelector(".stat-result-table"), result.table[0] || [], result.table.slice(1) || []);
  ensureSlotPlaceholders();
}

function buildMethodContext() {
  if (!current) return null;
  const selectedObjs = getSelectedSeriesObjects();
  const selectedSet = new Set(selectedObjs.map(s => s.id));
  const prioritizedAll = [...selectedObjs, ...series.filter(s => !selectedSet.has(s.id))];
  return {
    x: current.x,
    y: current.shifted,
    levelsA: current.levelsA,
    levelsB: current.levelsB,
    dates: current.dates,
    a: current.a,
    b: current.b,
    series: selectedObjs,
    allSeries: prioritizedAll,
    values: current.x,
  };
}

function runCatalogMethod(item, params = {}, slotOverride = null) {
  if (!item || item.disabled || !current) return;
  const slot = slotOverride || workbenchState.activeSlot;
  const context = buildMethodContext();
  activeMethodBySlot[slot] = { item, params };

  if (isStat3DMethod(item.id)) {
    const previewSpec = buildStat3DData(item.id, context, params);
    renderUniversalResult(previewSpec, slot, { is3D: true, methodId: item.id, context, params });
  } else {
    const output = runStatisticalMethod(item.id, context, params);
    renderUniversalResult(
      output && typeof output === "object"
        ? output
        : { ok: true, id: item.id, title: item.title || item.name, summaryStats: {}, chartType: "line", chartData: output },
      slot
    );
  }
  const backdrop = $("macro-library-backdrop");
  if (backdrop) backdrop.hidden = true;
}

function resizeAllCharts() {
  charts.forEach(chart => chart.resize());
  document.querySelectorAll(".stat-result-chart").forEach(el => {
    if (window.Plotly && el.classList.contains("js-plotly-plot")) {
      try { window.Plotly.Plots.resize(el); } catch {}
    } else if (window.echarts) {
      window.echarts.getInstanceByDom(el)?.resize();
    }
  });
}

function update() {
  const selectedObjs = getSelectedSeriesObjects();
  const a = selectedObjs[0];
  const b = selectedObjs[1] || a;
  if (!a || !b) return;

  const frequency = normalizeFrequency($("frequency")?.value);
  const mode = $("transform")?.value || "change";
  const lag = Number($("lag")?.value || 0);

  const aligned = sliceByWindow(alignSeries(a, b, frequency), frequency);
  const dates = aligned.map(p => p.date);
  const levelA = aligned.map(p => p.a);
  const levelB = aligned.map(p => p.b);
  const x = applyTransform(levelA, mode, a.is_rate, frequency);
  const y = applyTransform(levelB, mode, b.is_rate, frequency);
  const shifted = x.map((_, i) => y[i + lag] ?? null);
  current = { a, b, dates, x, y, shifted, levelsA: levelA, levelsB: levelB };

  const stats = correlationSummary(x, shifted);
  const lags = crossCorrelation(x, y);
  const optimal = lags.filter(v => v.r !== null).sort((l, r) => Math.abs(r.r) - Math.abs(l.r))[0];

  $("macro-metrics")?.replaceChildren();
  metric("Pearson r", format(stats.r));
  metric("Spearman ρ", format(stats.rho));
  metric("R²", format(stats.r === null ? null : stats.r ** 2));
  metric("N", stats.n);
  metric("95% CI", stats.ci ? `${format(stats.ci[0])} … ${format(stats.ci[1])}` : "—");
  metric("Lag opt.", optimal ? `${optimal.lag}` : "—");

  const levelWarning = $("level-warning");
  if (levelWarning) levelWarning.hidden = mode !== "levels";

  setText(
    "sources",
    `Aktywne serie (${selectedObjs.length}): ${selectedObjs.map(s => `${s.name} (${s.last_date})`).join(" · ")}. Wykres główny: wspólna skala Baza = 100; statystyki liczone na transformacji „${$("transform")?.selectedOptions?.[0]?.textContent || mode}”.`
  );

  const normalizeBase100 = values => {
    const first = values.find(Number.isFinite);
    return first ? values.map(v => Number.isFinite(v) ? (v / first) * 100 : null) : values;
  };

  // Wykres główny Baza = 100 dla WSZYSTKICH wybranych serii (A, B, C, D, E, F...)
  const chartSeries = selectedObjs.map((s, idx) => {
    let rawLevels;
    if (idx === 0) rawLevels = levelA;
    else if (idx === 1) rawLevels = levelB;
    else {
      const map = new Map((s.values || []).map(p => [p.date, Number(p.value)]));
      rawLevels = dates.map(d => {
        const v = map.get(d);
        return Number.isFinite(v) ? v : null;
      });
    }
    return {
      name: s.name || s.id,
      type: "line",
      data: normalizeBase100(rawLevels),
      showSymbol: false,
      connectNulls: true,
      lineStyle: { width: idx < 2 ? 2 : 1.6, color: SERIES_COLORS[idx % SERIES_COLORS.length] },
    };
  });

  showChart("dual-chart", {
    legend: { data: chartSeries.map(s => s.name), textStyle: { color: "#ccd5e2" }, top: 4 },
    xAxis: { ...chartOption.xAxis, data: dates },
    yAxis: [{ ...chartOption.yAxis, name: "Baza = 100", min: "dataMin" }],
    dataZoom: [{ type: "inside" }, { type: "slider", showDetail: false, bottom: 4, height: 16 }],
    series: chartSeries,
  });

  showChart("lag-chart", {
    xAxis: { ...chartOption.xAxis, data: lags.map(v => v.lag) },
    series: [{ type: "bar", data: lags.map(v => v.r), itemStyle: { color: (p) => (Number(p?.value) >= 0 ? "#089981" : "#f23645") } }],
  });

  const model = runMultiFactorOLS(x, [shifted]);
  setTable($("ols-results"), ["Parametr", "Współczynnik", "Błąd standardowy", "t-stat"],
    model ? [
      ["Alfa", format(model.coefficients[0]), format(model.se[0]), format(model.t[0])],
      [b.name, format(model.coefficients[1]), format(model.se[1]), format(model.t[1])],
      ["R² / N", `${format(model.r2)} / ${model.n}`, "—", "—"],
    ] : [["Brak danych lub osobliwy model", "—", "—", "—"]]);

  const periods = [
    ["COVID-19", "2020-02-19", "2020-03-23"],
    ["Inflacja i stopy", "2021-10-01", "2022-10-14"],
    ["Wojna w Ukrainie", "2022-02-23", "2022-03-08"],
    ["Rajd powyborczy", "2023-10-13", "2023-12-29"],
  ];
  setTable($("stress-results"), ["Okno", "Dostępny zakres", "Zwrot", "Max DD"], periods.map(([name, from, to]) => {
    const v = a.is_rate ? null : runHistoricalStress(a.values, from, to);
    return v ? [name, `${v.from} – ${v.to}`, `${format(v.returnPct)}%`, `${format(v.maxDrawdownPct)}%`] : [name, a.is_rate ? "Niedostępne dla stóp" : "Brak notowań", "—", "—"];
  }));

  try { updateExtras(); } catch (err) { console.warn("updateExtras:", err); }
  for (const slot of SLOT_KEYS) {
    if (activeMethodBySlot[slot]) runCatalogMethod(activeMethodBySlot[slot].item, activeMethodBySlot[slot].params, slot);
  }
}

function renderEvents() {
  if (!current) return;
  if (current.a.is_rate) {
    setText("event-results", "Event Study w stopach zwrotu nie jest dostępne dla serii stóp lub zmian procentowych.");
    if (charts.has("event-chart")) charts.get("event-chart").clear();
    return;
  }
  const rawDates = $("event-dates")?.value || "";
  const dates = rawDates.split(",").map(s => s.trim()).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s));
  const events = computeEventStudy(current.a.values, dates);
  showChart("event-chart", {
    xAxis: { ...chartOption.xAxis, data: events.map(v => v.day) },
    series: [
      { name: "Mediana", type: "line", data: events.map(v => v.median), showSymbol: false },
      { name: "Średnia", type: "line", data: events.map(v => v.mean), showSymbol: false },
    ],
  });
  setTable($("event-results"), ["Dzień", "Średni zwrot", "Mediana", "Hit rate", "N"],
    [5, 20, 60].map(day => { const row = events.find(v => v.day === day); return [`+${day}`, format(row?.mean), format(row?.median), format(row?.hitRate), String(row?.n ?? 0)]; }));
}

function renderWorkbench() {
  const visible = visibleSlotsForLayout(workbenchState.layout);
  if (!visible.includes(workbenchState.activeSlot)) setActiveSlot("one");

  SLOT_KEYS.forEach(slot => {
    const el = $(`macro-slot-${slot}`);
    if (el) el.hidden = !visible.includes(slot);
  });

  const panelOneName = workbenchState.panels.one;
  document.querySelectorAll("[data-panel]").forEach(panel => {
    const name = panel.dataset.panel;
    if (name === panelOneName) {
      $("macro-slot-one")?.append(panel);
      panel.hidden = false;
    } else {
      panel.hidden = true;
      $("macro-panel-storage")?.append(panel);
    }
  });

  if ($("macro-workbench")) $("macro-workbench").dataset.layout = workbenchState.layout;
  document.querySelectorAll("[data-workbench-layout]").forEach(button => {
    const active = button.dataset.workbenchLayout === workbenchState.layout;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  if ($("workbench-panel-one")) $("workbench-panel-one").value = panelOneName;

  update();
  if (panelOneName === "regression") renderEvents();
  try { activateExtras(panelOneName); } catch (err) { console.warn("activateExtras:", err); }
  ensureSlotPlaceholders();
  window.setTimeout(resizeAllCharts, 30);
}

const macroCatalogItems = STAT_CATALOG.map(item => ({
  id: item.id,
  title: item.name,
  category: item.family,
  kind: "analysis",
  panel: isStat3DMethod(item.id) ? "three" : "correlation",
  preview: item.previewSvg,
  description: item.description,
  aliases: [item.tag, item.hypothesis, item.what],
  disabled: false,
  parameters: Object.entries(item.defaultParams || {}).map(([name, value]) => ({
    name,
    label: name,
    value,
    type: typeof value === "boolean" ? "checkbox" : "number",
    min: typeof value === "number" ? 0 : undefined,
  })),
}));

if ($("macro-analysis-library")) {
  mountAnalysisLibrary($("macro-analysis-library"), {
    items: macroCatalogItems,
    favoriteStorageKey: "hetman.macro.analysis-favorites.v1",
    defaultCategory: "Korelacje",
    onAdd: (item, params) => runCatalogMethod(item, params),
  });
}

async function init() {
  try {
    const response = await fetch("data/macro_lab_bundle.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    series = data.series;
    if (series.length < 2) throw new Error("Potrzebne są co najmniej dwie serie.");
    let portfolioError = "";
    try { series.push(await makePortfolioSeries(series)); }
    catch (error) { portfolioError = ` Brak aktywnego portfela.`; }

    for (const id of ["series-a", "series-b"]) {
      const selectEl = $(id);
      if (!selectEl) continue;
      for (const item of series) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        selectEl.append(option);
      }
    }

    const defaultA = series.find(s => s.id === "WIG20")?.id || series[0].id;
    const defaultB = series.find(s => /EUR.?PLN/i.test(s.id) || s.id === "VIXCLS")?.id || series[1].id;
    selectedSeriesIds = defaultA === defaultB ? [defaultA] : [defaultA, defaultB];
    syncHiddenSeriesSelects();
    renderSeriesPills();
    renderSeriesPickerList();

    const unavailable = Object.values(data.source_status || {}).filter(value => value !== "online" && value !== "cache").length;
    setText("macro-status", `${series.length} serii · stan na ${String(data.generated_at_utc || "").slice(0, 10)} · źródła offline: ${unavailable}.${portfolioError}`);
    setTable($("series-table"), ["Seria", "Częstotliwość", "Ostatnia data", "Źródło"],
      series.map(s => [s.name, s.frequency, s.last_date, s.source]));

    // Popover "+ Dodaj serię"
    on("series-add-btn", "click", (e) => {
      e.stopPropagation();
      const pop = $("series-picker-popover");
      if (!pop) return;
      pop.hidden = !pop.hidden;
      if (!pop.hidden) {
        renderSeriesPickerList($("series-picker-search")?.value || "");
        $("series-picker-search")?.focus();
      }
    });
    on("series-picker-close", "click", () => { if ($("series-picker-popover")) $("series-picker-popover").hidden = true; });
    on("series-picker-search", "input", e => renderSeriesPickerList(e.target.value));
    document.addEventListener("click", (e) => {
      const pop = $("series-picker-popover");
      if (pop && !pop.hidden && !pop.contains(e.target) && e.target !== $("series-add-btn")) {
        pop.hidden = true;
      }
    });

    // Kliknięcie w slot ustawia go jako aktywne okno
    SLOT_KEYS.forEach(slot => {
      $(`macro-slot-${slot}`)?.addEventListener("mousedown", () => setActiveSlot(slot));
    });

    // Eksport głównego wykresu i korelogramu pod X
    on("export-main-chart-btn", "click", async (e) => {
      const btn = e.currentTarget;
      const orig = btn.textContent;
      btn.textContent = "Generuję PNG…";
      btn.disabled = true;
      try {
        const kpiPairs = [...document.querySelectorAll("#macro-metrics > span")].map(el => {
          const [k, ...rest] = el.textContent.split(":");
          return [k.trim(), rest.join(":").trim()];
        });
        await exportHetmanChartPng({
          chartEl: $("dual-chart"),
          title: `Porównanie szeregów (Baza = 100) · ${getSelectedSeriesObjects().map(s => s.name).join(" vs ")}`,
          subtitle: `Transformacja statystyk: ${$("transform")?.selectedOptions?.[0]?.textContent || ""} · Okno: ${$("macro-window")?.value || ""}`,
          seriesTags: getSeriesTags(),
          kpis: kpiPairs,
          footer: $("sources")?.textContent || "",
        });
      } catch (err) {
        console.error(err);
      } finally {
        btn.textContent = orig;
        btn.disabled = false;
      }
    });

    on("export-lag-chart-btn", "click", async (e) => {
      const btn = e.currentTarget;
      const orig = btn.textContent;
      btn.textContent = "Generuję PNG…";
      btn.disabled = true;
      try {
        await exportHetmanChartPng({
          chartEl: $("lag-chart"),
          title: `Korelogram Lead / Lag · ${current?.a?.name || "A"} × ${current?.b?.name || "B"}`,
          subtitle: "Dodatni lag oznacza wyprzedzanie serii A względem serii B",
          seriesTags: getSeriesTags().slice(0, 2),
          footer: $("sources")?.textContent || "",
        });
      } finally {
        btn.textContent = orig;
        btn.disabled = false;
      }
    });

    for (const id of ["frequency", "transform", "macro-window"]) {
      on(id, "input", update);
      on(id, "change", update);
    }
    on("run-events", "click", renderEvents);

    document.querySelectorAll("[data-workbench-layout]").forEach(button => button.addEventListener("click", () => {
      workbenchState.layout = button.dataset.workbenchLayout;
      renderWorkbench();
    }));

    on("workbench-panel-one", "change", e => {
      workbenchState.panels.one = e.target.value;
      renderWorkbench();
    });

    on("macro-open-library", "click", () => {
      const backdrop = $("macro-library-backdrop");
      if (backdrop) backdrop.hidden = false;
      document.querySelector("#macro-library-backdrop [data-library-search]")?.focus();
    });
    on("macro-library-close", "click", () => {
      const backdrop = $("macro-library-backdrop");
      if (backdrop) backdrop.hidden = true;
      $("macro-open-library")?.focus();
    });
    on("macro-library-backdrop", "click", event => {
      if (event.target === event.currentTarget) $("macro-library-close")?.click();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        if ($("series-picker-popover") && !$("series-picker-popover").hidden) $("series-picker-popover").hidden = true;
        else if ($("macro-library-backdrop") && !$("macro-library-backdrop").hidden) $("macro-library-close")?.click();
      }
    });
    window.addEventListener("resize", resizeAllCharts);

    try { initExtras({ series, getCurrent: () => current, showChart, setTable }); }
    catch (err) { console.warn("initExtras:", err); }

    renderWorkbench();
  } catch (error) {
    setText("macro-status", `Nie można załadować danych: ${error.message}. Uruchom eksporter modułu makro.`);
    console.error("macro_lab init error:", error);
  }
}
init();