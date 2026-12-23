import { alignSeries, transform, pearson, rollingLagMatrix, runMultiFactorOLS, runHypotheticalStress, portfolioIndex } from "./macro_stats.js?v=3";
import { portfolioStore } from "./portfolio_store.js";

const $ = id => document.getElementById(id);
const valid = Number.isFinite;
const fmt = value => valid(value) ? new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 }).format(value) : "—";
const months = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const tenorOrder = ["3M", "6M", "1Y", "2Y", "3Y", "5Y", "10Y", "30Y"];
const darkLayout = { paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)", font: { color: "#b8c2d0", family: "Inter, sans-serif" },
  margin: { l: 0, r: 0, t: 35, b: 0 }, scene: { xaxis: { gridcolor: "#384252" }, yaxis: { gridcolor: "#384252" }, zaxis: { gridcolor: "#384252" } } };
let data = [], getCurrent, showChart, setTable, portfolio, holdings = [], perspectiveWorker, perspectiveTable, monthlyRows = [];

function changes(a, b, frequency = "daily") {
  const rows = alignSeries(a, b, frequency);
  return { dates: rows.map(r => r.date),
    x: transform(rows.map(r => r.a), a.is_rate ? "diff_bp" : "pct_change", frequency),
    y: transform(rows.map(r => r.b), b.is_rate ? "diff_bp" : "pct_change", frequency) };
}

function factor(id) { return data.find(s => s.id === $(id).value); }
function target() { return getCurrent()?.a; }
function factorUnit(s) { return s?.is_rate ? "pb" : "%"; }

function fit(targetSeries, factors) {
  if (!targetSeries || !factors.every(Boolean) || factors.some(f => f.id === targetSeries.id) || new Set(factors.map(f => f.id)).size !== factors.length) return null;
  const all = [targetSeries, ...factors];
  const dates = [...new Set(all.flatMap(s => s.values.map(v => v.date)))].sort();
  const columns = all.map(s => {
    const map = new Map(s.values.map(v => [v.date, v.value]));
    return transform(dates.map(date => map.get(date) ?? null), s.is_rate ? "diff_bp" : "pct_change");
  });
  const values = columns.map(c => c.slice(-504));
  const model = runMultiFactorOLS(values[0], values.slice(1));
  return model && model.n >= 30 ? model : null;
}

export async function makePortfolioSeries(series) {
  await portfolioStore.initialize();
  portfolio = portfolioStore.getActivePortfolio();
  holdings = [];
  for (const p of portfolio?.positions ?? []) {
    if (!p.weight_pct) continue;
    let asset = p.asset_type === "stock" ? series.find(s => s.id === `GPW_${p.ticker}`) : undefined;
    if (p.asset_type === "etf") {
      if (!/^[A-Z0-9]+$/.test(p.ticker)) throw new Error(`Nieprawidłowy ticker ETF: ${p.ticker}`);
      const response = await fetch(`data/etfs/${p.ticker}.json`);
      if (response.ok) {
        const detail = await response.json();
        asset = { id: `ETF_${p.ticker}`, name: p.ticker, is_rate: false,
          values: (detail.history || []).filter(r => valid(r.close)).map(r => ({ date: r.trade_date, value: r.close })) };
      }
    }
    holdings.push({ ticker: p.ticker, weight: p.weight_pct / 100 * (p.side === "SHORT" ? -1 : 1), asset });
  }
  const missing = holdings.filter(p => !p.asset?.values?.length).map(p => p.ticker);
  const values = missing.length ? [] : portfolioIndex(holdings.map(p => ({ weight: p.weight, values: p.asset.values })));
  const gross = holdings.reduce((sum, p) => sum + Math.abs(p.weight), 0) * 100;
  const net = holdings.reduce((sum, p) => sum + p.weight, 0) * 100;
  return { id: "ACTIVE_PORTFOLIO", name: `Aktywny portfel · ${portfolio?.name || "brak"}`, category: "Portfel",
    frequency: "daily", unit: "indeks modelowy", source: `Wagi brutto ${fmt(gross)}%, netto ${fmt(net)}%; stałe dzienne wagi, zerowy zwrot gotówki, bez kosztów; brak historii: ${missing.join(", ") || "nie"}`,
    last_date: values.at(-1)?.date ?? null, is_rate: false, values };
}

function exposureModel(factors) {
  const a = target();
  if (factors.length < 2 || !factors.every(Boolean)) return { error: "Wybierz dwa dostępne czynniki makro." };
  if (!a || a.is_rate) return { error: "Wybierz aktywo cenowe lub aktywny portfel jako serię A." };
  if (a.id === "ACTIVE_PORTFOLIO") {
    if (!holdings.length) return { error: "Aktywny portfel nie ma pozycji z wagą." };
    const positions = holdings.map(p => ({ ...p, model: p.asset ? fit(p.asset, factors) : null }));
    if (positions.some(p => !p.model)) return { positions, error: "Brak historii lub minimum 30 wspólnych obserwacji dla części pozycji. Nie wyliczono wyniku portfela." };
    return { positions, betas: factors.map((_, i) => positions.reduce((sum, p) => sum + p.weight * p.model.coefficients[i + 1], 0)) };
  }
  const model = fit(a, factors);
  return model ? { model, betas: model.coefficients.slice(1) } : { error: "Brak minimum 30 wspólnych obserwacji albo osobliwy model. Wybierz inne czynniki." };
}

function shockLimit(id, s) {
  const input = $(id), limit = s?.is_rate ? 100 : id === "shock-1" ? 20 : 10;
  input.min = -limit; input.max = limit; input.step = s?.is_rate ? 5 : 1;
  input.value = Math.max(-limit, Math.min(limit, Number(input.value)));
}

function renderWhatIf() {
  const factors = [], shocks = [];
  for (const i of [1, 2, 3, 4]) {
    const item = factor(`factor-${i}`), input = $(`shock-${i}`);
    input.disabled = !item;
    if (item) { shockLimit(input.id, item); factors.push(item); shocks.push(Number(input.value)); }
    $(`shock-${i}-value`).textContent = item ? `${fmt(Number(input.value))} ${factorUnit(item)}` : "—";
  }
  const model = exposureModel(factors);
  const result = model.betas ? runHypotheticalStress(model.betas, shocks) : null;
  const capital = Number(portfolio?.initial_capital);
  $("whatif-result").textContent = model.error || `Wpływ: ${fmt(result)}%${target()?.id === "ACTIVE_PORTFOLIO" && valid(capital) ? ` · ${fmt(result / 100 * capital)} PLN względem kapitału początkowego (${fmt(capital)} PLN), nie bieżącej wartości rachunku` : ""}. Model liniowy; alfa pominięta.`;
  if (model.positions) {
    setTable($("whatif-positions"), ["Pozycja", "Waga ze znakiem", "Wkład do portfela", "N"], model.positions.map(p => [
      p.ticker, `${fmt(p.weight * 100)}%`,
      p.model ? `${fmt(p.weight * runHypotheticalStress(p.model.coefficients.slice(1), shocks))}%` : "Brak modelu",
      p.model ? String(p.model.n) : "—"]));
  } else $("whatif-positions").replaceChildren();
  return model;
}

function curves(market) {
  return tenorOrder.map(t => data.find(s => s.id === `CURVE_${market}_${t}`)).filter(Boolean);
}

function updateCurveDates() {
  const rows = curves($("gc-market").value);
  const dates = [...new Set(rows.flatMap(s => s.values.map(p => p.date)))].sort().reverse();
  for (const id of ["gc-date", "gc-base"]) {
    const selected = $(id).value;
    $(id).replaceChildren(...dates.map(date => { const o = document.createElement("option"); o.value = date; o.textContent = date; return o; }));
    if (dates.includes(selected)) $(id).value = selected;
  }
  if (dates.length > 1 && $("gc-base").value === $("gc-date").value) $("gc-base").value = dates[Math.min(20, dates.length - 1)];
}

function renderGC() {
  const list = curves($("gc-market").value), date = $("gc-date").value, base = $("gc-base").value;
  const names = list.map(s => s.id.split("_").at(-1));
  const exact = (s, day) => s.values.find(v => v.date === day)?.value ?? null;
  const now = list.map(s => exact(s, date)), prev = list.map(s => exact(s, base));
  $("gc-note").textContent = $("gc-market").value === "PL"
    ? "Dostępny tylko PL 10Y z miesięczną datą okresu; NBP 3M nie jest rentownością obligacji. Pozostałe tenory pominięto."
    : "Tylko obserwacje z wybranych dat, bez interpolacji ani przenoszenia poprzednich wartości.";
  showChart("gc-chart", { legend: { data: [date, base], textStyle: { color: "#ccd5e2" } },
    xAxis: { type: "category", data: names }, yAxis: { type: "value", scale: true },
    series: [{ name: date, type: "line", data: now }, { name: base, type: "line", data: prev }] });
  setTable($("gc-table"), ["Tenor", `${date} (%)`, `${base} (%)`, "Zmiana (pb)"], names.map((name, i) => [
    name, fmt(now[i]), fmt(prev[i]), valid(now[i]) && valid(prev[i]) ? fmt((now[i] - prev[i]) * 100) : "—"]));
  $("gc-table").querySelectorAll("tr:not(:first-child)").forEach((row, i) => {
    if (valid(now[i]) && valid(prev[i])) row.lastChild.className = now[i] >= prev[i] ? "positive" : "negative";
  });
}

async function plot(traces, axisTitles, message) {
  const el = $("plot-3d");
  $("plot-3d-status").textContent = message;
  if (!window.Plotly) { el.textContent = "Plotly niedostępne — nie załadowano biblioteki."; return; }
  if (!traces.length) { window.Plotly.purge(el); el.replaceChildren(); return; }
  try {
    await window.Plotly.react(el, traces, { ...darkLayout, scene: { ...darkLayout.scene,
      xaxis: { ...darkLayout.scene.xaxis, title: axisTitles[0] },
      yaxis: { ...darkLayout.scene.yaxis, title: axisTitles[1] },
      zaxis: { ...darkLayout.scene.zaxis, title: axisTitles[2] } } }, { responsive: true, displaylogo: false });
  } catch (error) {
    $("plot-3d-status").textContent = `Nie można wyrenderować 3D: ${error.message}`;
  }
}

export async function render3D() {
  if ($("view-3d").value === "curve") {
    const market = $("curve-market-3d").value, list = curves(market);
    if (list.length < 2) return plot([], [], "Za mało rzeczywistych tenorów, by narysować powierzchnię; PL 10Y dostępne w tabeli GC.");
    const dates = [...new Set(list.flatMap(s => s.values.map(v => v.date)))].sort();
    const z = list.map(s => { const map = new Map(s.values.map(v => [v.date, v.value])); return dates.map(d => map.get(d) ?? null); });
    return plot([{ type: "surface", x: dates, y: list.map(s => s.id.split("_").at(-1)), z, colorscale: "Viridis", connectgaps: false }],
      ["Data", "Tenor", "Rentowność %"], "Obserwowane węzły; bez interpolacji braków.");
  }
  if ($("view-3d").value === "correlation") {
    const { a, b } = getCurrent(), values = changes(a, b, $("frequency").value);
    const matrix = rollingLagMatrix(values.x, values.y, Number($("rolling-window").value), 8, 5);
    if (!matrix.z.some(row => row.some(valid))) return plot([], [], "Za mało wspólnych obserwacji dla wybranego okna.");
    return plot([{ type: "surface", x: matrix.ends.map(i => values.dates[i]), y: matrix.lags, z: matrix.z, customdata: matrix.counts,
      hovertemplate: "Data %{x}<br>Lag %{y}<br>r %{z:.3f}<br>N %{customdata}<extra></extra>",
      colorscale: "RdBu", cmin: -1, cmax: 1, connectgaps: false }], ["Data", "Lag", "Korelacja r"],
      "Lag +k: A wyprzedza B; oba punkty mieszczą się w oknie.");
  }
  if ($("view-3d").value === "stress") {
    const f1 = factor("factor-1"), f2 = factor("factor-2"), model = exposureModel([f1, f2]);
    if (!model.betas) return plot([], [], model.error);
    const xMax = f1.is_rate ? 100 : 20, yMax = f2.is_rate ? 100 : 10;
    const x = Array.from({ length: 21 }, (_, i) => -xMax + 2 * xMax * i / 20);
    const y = Array.from({ length: 21 }, (_, i) => -yMax + 2 * yMax * i / 20);
    const z = y.map(v => x.map(u => runHypotheticalStress(model.betas, [u, v])));
    return plot([{ type: "surface", x, y, z, colorscale: "RdBu" }],
      [`${f1.name} (${factorUnit(f1)})`, `${f2.name} (${factorUnit(f2)})`, "Wpływ %"], "Liniowy model OLS, bez alfy i bez gwarancji; przy portfelu suma ważonych modeli pozycji.");
  }
  const macro = factor("factor-1"), groups = new Map();
  if (!macro) return plot([], [], "Wybierz dostępny czynnik makro.");
  for (const s of data.filter(s => (s.category === "Spółki GPW" || s.id.startsWith("SECTOR_")) && s.values.length >= 253)) {
    const prices = s.values.slice(-253), ret = (prices.at(-1).value / prices[0].value - 1) * 100;
    const returns = transform(prices.map(v => v.value), "pct_change").filter(valid);
    if (returns.length < 200) continue;
    const avg = returns.reduce((a, b) => a + b, 0) / returns.length;
    const vol = Math.sqrt(returns.reduce((a, b) => a + (b - avg) ** 2, 0) / (returns.length - 1)) * Math.sqrt(252);
    const c = changes(s, macro), x = c.x.slice(-504), y = c.y.slice(-504);
    const n = x.filter((v, i) => valid(v) && valid(y[i])).length, r = pearson(x, y);
    if (n < 60 || r === null) continue;
    const group = s.sector || "Pozostałe";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ x: ret, y: vol, z: r, name: s.name, n });
  }
  const traces = [...groups].map(([name, rows]) => ({ type: "scatter3d", mode: "markers", name,
    x: rows.map(r => r.x), y: rows.map(r => r.y), z: rows.map(r => r.z),
    text: rows.map(r => `${r.name} · N=${r.n}`), hovertemplate: "%{text}<br>Zwrot %{x:.2f}%<br>Zmienność %{y:.2f}%<br>r %{z:.3f}<extra></extra>", marker: { size: 4 } }));
  return plot(traces, ["Zwrot 252 sesje %", "Zmienność roczna %", `Korelacja z ${macro?.name}`],
    traces.length ? "Każdy punkt wymaga 253 cen i co najmniej 60 wspólnych zmian. Kolor oznacza sektor. Sektory używają bieżącego składu i są obciążone survivorship bias." : "Brak wystarczających danych do chmury.");
}

function monthShift(month, shift) {
  const [year, part] = month.split("-").map(Number);
  const value = new Date(Date.UTC(year, part - 1 + shift, 1));
  return value.toISOString().slice(0, 7);
}

function monthMap(series) {
  const map = new Map();
  for (const point of series.values) if (valid(point.value)) map.set(point.date.slice(0, 7), point.value);
  return map;
}

function monthlyChange(map, month, periods, isRate) {
  const value = map.get(month), previous = map.get(monthShift(month, -periods));
  if (!valid(value) || !valid(previous)) return null;
  return isRate ? (value - previous) * 100 : previous ? (value / previous - 1) * 100 : null;
}

function renderTables() {
  const monthly = data.filter(s => s.frequency === "monthly" && s.category.startsWith("Makro"));
  const dates = monthly.flatMap(s => s.values.map(v => v.date.slice(0, 7))).sort();
  if (!dates.length) {
    $("macro-heat-table").textContent = "Brak miesięcznych serii makro.";
  } else {
    const last = dates.at(-1), columns = Array.from({ length: 12 }, (_, i) => monthShift(last, i - 11));
    const period = $("macro-change").value === "yoy" ? 12 : 1;
    setTable($("macro-heat-table"), ["Seria / jednostka", ...columns], monthly.map(s => {
      const map = monthMap(s);
      return [`${s.name} (${s.is_rate ? "pb" : "%"})`, ...columns.map(m => fmt(monthlyChange(map, m, period, s.is_rate)))];
    }));
    $("macro-heat-table").querySelectorAll("tr:not(:first-child)").forEach(row => {
      [...row.children].slice(1).forEach(cell => {
        const n = Number(cell.textContent.replace(",", ".").replace(/\s/g, ""));
        if (cell.textContent !== "—" && Number.isFinite(n)) cell.className = n >= 0 ? "positive" : "negative";
      });
    });
  }
  const indices = data.filter(s => s.category === "Indeksy i sektory GPW");
  const factors = data.filter(s => ["NBP_USD_PLN", "NBP_EUR_PLN", "NBP_GOLD_PLN", "CURVE_US_10Y", "CURVE_EUR_10Y"].includes(s.id));
  const selected = [...indices, ...factors, ...monthly].slice(0, 12);
  const maps = selected.map(monthMap), dateSet = [...new Set(maps.flatMap(m => [...m.keys()]))].sort();
  const returns = selected.map((s, i) => dateSet.map(date => monthlyChange(maps[i], date, 1, s.is_rate)));
  const cells = [];
  for (let i = 0; i < selected.length; i++) for (let j = 0; j < selected.length; j++) {
    const count = returns[i].filter((v, k) => valid(v) && valid(returns[j][k])).length;
    const r = count >= 6 ? pearson(returns[i], returns[j]) : null;
    if (r !== null) cells.push([i, j, r, count]);
  }
  showChart("correlation-matrix", { tooltip: { formatter: p => `${selected[p.value[0]].name} / ${selected[p.value[1]].name}<br>r: ${fmt(p.value[2])} · N=${p.value[3]}` },
    grid: { left: 140, right: 30, top: 15, bottom: 130 },
    xAxis: { type: "category", data: selected.map(s => s.name), axisLabel: { rotate: 55, color: "#aab5c5" } },
    yAxis: { type: "category", data: selected.map(s => s.name), axisLabel: { color: "#aab5c5" } },
    visualMap: { min: -1, max: 1, show: false, inRange: { color: ["#bd545b", "#202a38", "#55bc96"] } },
    series: [{ type: "heatmap", data: cells, label: { show: false } }] });
  const explorer = data.filter(s => s.category !== "Spółki GPW" && s.id !== "ACTIVE_PORTFOLIO");
  monthlyRows = explorer.flatMap(s => {
    const map = monthMap(s);
    return [...map.entries()].map(([month, value]) => ({ miesiąc: month, seria: s.name, kategoria: s.category,
      poziom: value, zmiana: monthlyChange(map, month, 1, s.is_rate), jednostka_zmiany: s.is_rate ? "pb" : "%" }));
  });
}

async function loadPerspective() {
  const viewer = $("macro-perspective"), status = $("perspective-status");
  try {
    if (!monthlyRows.length) { status.textContent = "Brak danych do załadowania."; return; }
    if (typeof viewer.load !== "function") throw new Error("Komponent Perspective nie załadował się z CDN.");
    const perspective = await import("https://cdn.jsdelivr.net/npm/@finos/perspective@2.10.1/dist/cdn/perspective.js");
    if (!perspectiveWorker) perspectiveWorker = perspective.default.worker();
    if (perspectiveTable) await perspectiveTable.replace(monthlyRows);
    else { perspectiveTable = await perspectiveWorker.table(monthlyRows); await viewer.load(perspectiveTable); }
    const exampleSeries = ["WIG20", "NBP_USD_PLN"].map(id => data.find(s => s.id === id)?.name).filter(Boolean);
    const presets = {
      table: { plugin: "Datagrid", group_by: [], split_by: [], filter: [], columns: ["miesiąc", "seria", "kategoria", "zmiana", "jednostka_zmiany"] },
      pivot: { plugin: "Datagrid", group_by: ["miesiąc"], split_by: ["seria"], filter: [], columns: ["zmiana"] },
      chart: { plugin: "Y Line", group_by: ["miesiąc"], split_by: ["seria"], filter: [["seria", "in", exampleSeries]], columns: ["zmiana"] },
    };
    await viewer.restore(presets[$("perspective-preset").value]);
    status.textContent = `${monthlyRows.length} obserwacji miesięcznych. W kolumnie zmian porównuj tylko zgodne jednostki.${$("perspective-preset").value === "chart" ? ` Wykres startowy: ${exampleSeries.join(", ")}; filtr można zmienić w Perspective.` : ""}`;
  } catch (error) {
    status.textContent = `Perspective niedostępne: ${error.message}`;
  }
}

function exportCsv() {
  const fields = ["miesiąc", "seria", "kategoria", "poziom", "zmiana", "jednostka_zmiany"];
  const quote = value => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const lines = [fields.map(quote).join(";"), ...monthlyRows.map(row => fields.map(key =>
    typeof row[key] === "number" ? `"${String(row[key]).replace(".", ",")}"` : quote(row[key])).join(";"))];
  const url = URL.createObjectURL(new Blob(["\ufeff", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "hetman_makro.csv"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportXlsx() {
  if (!window.XLSX) { $("perspective-status").textContent = "Eksport XLSX niedostępny: nie załadowano SheetJS."; return; }
  const book = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(book, window.XLSX.utils.json_to_sheet(monthlyRows), "Makro");
  window.XLSX.writeFile(book, "hetman_makro.xlsx");
}

export function initExtras(options) {
  ({ series: data, getCurrent, showChart, setTable } = options);
  const candidates = data.filter(s => ["WIG20", "NBP_USD_PLN", "CURVE_US_10Y", "VIXCLS", "DCOILBRENTEU", "NBP_REF"].includes(s.id));
  for (const id of ["factor-1", "factor-2", "factor-3", "factor-4", "factor-3d-1", "factor-3d-2"]) {
    if (id === "factor-3" || id === "factor-4") { const opt = document.createElement("option"); opt.value = ""; opt.textContent = "Wyłączony"; $(id).append(opt); }
    for (const s of candidates) { const opt = document.createElement("option"); opt.value = s.id; opt.textContent = s.name; $(id).append(opt); }
  }
  $("factor-1").value = candidates.some(s => s.id === "WIG20") ? "WIG20" : candidates[0]?.id ?? "";
  $("factor-2").value = candidates.some(s => s.id === "NBP_USD_PLN") ? "NBP_USD_PLN" : candidates[1]?.id ?? "";
  $("factor-3d-1").value = $("factor-1").value;
  $("factor-3d-2").value = $("factor-2").value;
  updateCurveDates();
  for (const id of ["factor-1", "factor-2", "factor-3", "factor-4", "shock-1", "shock-2", "shock-3", "shock-4"]) $(id).addEventListener("input", () => {
    $("factor-3d-1").value = $("factor-1").value;
    $("factor-3d-2").value = $("factor-2").value;
    renderWhatIf();
    if (!document.querySelector('[data-panel="three"]').hidden && ["scatter", "stress"].includes($("view-3d").value)) void render3D();
  });
  for (const i of [1, 2]) $(`factor-3d-${i}`).addEventListener("input", () => {
    $(`factor-${i}`).value = $(`factor-3d-${i}`).value;
    renderWhatIf();
    void render3D();
  });
  for (const id of ["view-3d", "curve-market-3d", "rolling-window"]) $(id).addEventListener("input", () => { void render3D(); });
  $("gc-market").addEventListener("change", () => { updateCurveDates(); renderGC(); });
  for (const id of ["gc-date", "gc-base"]) $(id).addEventListener("change", renderGC);
  $("macro-change").addEventListener("change", renderTables);
  $("perspective-load").addEventListener("click", () => { void loadPerspective(); });
  $("perspective-preset").addEventListener("change", () => { if (perspectiveTable) void loadPerspective(); });
  $("macro-csv").addEventListener("click", exportCsv);
  $("macro-xlsx").addEventListener("click", exportXlsx);
}

export function activateExtras(tab) {
  if (tab === "three") void render3D();
  if (tab === "stress") { renderWhatIf(); renderGC(); }
  if (tab === "tables") renderTables();
}

export function updateExtras() {
  if (!document.querySelector('[data-panel="stress"]').hidden) renderWhatIf();
  if (!document.querySelector('[data-panel="three"]').hidden) void render3D();
}
