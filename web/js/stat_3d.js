// HETMAN Laboratorium 3D WebGL (Plotly.js) — 10 metod 3D z czystą warstwą obliczeniową.
import { clean, mean, sd, pearson } from "./stat_engine_core.js";
import { seededRandom, boxMuller, pca } from "./stat_engine_risk.js";
import { alignSeries, transform, runMultiFactorOLS } from "./macro_stats.js";

export const STAT_3D_IDS = [
  "lab_surface_yield",
  "lab_surface_vol",
  "lab_risk_return",
  "lab_factor_cloud",
  "lab_regime_scatter",
  "lab_correlation_surface",
  "lab_drawdown_mesh",
  "lab_mc_fan_3d",
  "lab_curve_spread",
  "lab_stress_cube",
];

export function isStat3DMethod(id) {
  return STAT_3D_IDS.includes(id);
}

function shortName(raw, maxLen = 22) {
  const s = String(raw || "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^[A-Z0-9_]{2,8}\s*·\s*/, "")
    .trim();
  if (!s) return String(raw || "Seria");
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

const DARK_SCENE = (xTitle, yTitle, zTitle, eye = { x: 1.55, y: 1.45, z: 0.95 }) => ({
  bgcolor: "#090a0d",
  xaxis: { title: { text: xTitle, font: { size: 11, color: "#cfd6e2" } }, color: "#9aa3b2", gridcolor: "rgba(255,255,255,0.09)", zerolinecolor: "rgba(255,255,255,0.22)", backgroundcolor: "#090a0d" },
  yaxis: { title: { text: yTitle, font: { size: 11, color: "#cfd6e2" } }, color: "#9aa3b2", gridcolor: "rgba(255,255,255,0.09)", zerolinecolor: "rgba(255,255,255,0.22)", backgroundcolor: "#090a0d" },
  zaxis: { title: { text: zTitle, font: { size: 11, color: "#cfd6e2" } }, color: "#9aa3b2", gridcolor: "rgba(255,255,255,0.09)", zerolinecolor: "rgba(255,255,255,0.22)", backgroundcolor: "#090a0d" },
  camera: { eye },
});

const DARK_LAYOUT = (xTitle, yTitle, zTitle, eye) => ({
  paper_bgcolor: "#090a0d",
  plot_bgcolor: "#090a0d",
  font: { color: "#c4c9d2", family: "Inter, sans-serif", size: 11 },
  margin: { l: 8, r: 8, t: 12, b: 8 },
  showlegend: false,
  scene: DARK_SCENE(xTitle, yTitle, zTitle, eye),
});

const COLORSCALE_BLUE = [
  [0, "#121826"],
  [0.25, "#1d3b73"],
  [0.5, "#2962ff"],
  [0.75, "#38bdf8"],
  [1, "#00c087"],
];

const COLORSCALE_DIV = [
  [0, "#f23645"],
  [0.5, "#1d222c"],
  [1, "#00c087"],
];

function sampleIndices(length, maxPoints = 40) {
  if (length <= maxPoints) return Array.from({ length }, (_, i) => i);
  const out = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(Math.round((i * (length - 1)) / (maxPoints - 1)));
  }
  return [...new Set(out)];
}

function tenorMonths(label) {
  const m = String(label).toUpperCase().match(/(\d+)\s*([MY])/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "Y" ? n * 12 : n;
}

function extractCurveSeries(allSeries) {
  const markets = [
    { code: "USA", match: s => /^(CURVE_US_|DGS)/i.test(s.id) },
    { code: "EUR", match: s => /^CURVE_EUR_/i.test(s.id) },
    { code: "PL", match: s => /^CURVE_PL_/i.test(s.id) },
  ];
  for (const market of markets) {
    const found = (allSeries || [])
      .filter(s => market.match(s) && Array.isArray(s.values) && s.values.length >= 5)
      .map(s => {
        const token = s.id.replace(/^(CURVE_US_|CURVE_EUR_|CURVE_PL_|DGS)/i, "");
        const tenor = /^\d+$/.test(token) ? `${token}Y` : token.toUpperCase();
        const months = tenorMonths(tenor);
        return { series: s, tenor, months };
      })
      .filter(item => item.months !== null)
      .sort((a, b) => a.months - b.months);
    if (found.length >= 2) return { market: market.code, items: found };
  }
  return null;
}

function seriesReturns(item) {
  if (!item || !Array.isArray(item.values) || item.values.length < 3) return [];
  const raw = item.values.map(p => Number(p.value));
  const mode = item.is_rate ? "diff_bp" : "pct_change";
  return clean(transform(raw, mode, item.frequency || "daily"));
}

function seriesReturnMap(item) {
  const map = new Map();
  if (!item || !Array.isArray(item.values) || item.values.length < 3) return map;
  const sorted = [...item.values].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (let i = 1; i < sorted.length; i++) {
    const prev = Number(sorted[i - 1].value);
    const curr = Number(sorted[i].value);
    if (!Number.isFinite(prev) || !Number.isFinite(curr)) continue;
    if (item.is_rate) {
      map.set(sorted[i].date, curr - prev);
    } else if (prev > 0) {
      map.set(sorted[i].date, ((curr - prev) / prev) * 100);
    }
  }
  return map;
}

function pairedClean(a, b) {
  const n = Math.min(a?.length || 0, b?.length || 0);
  const xs = [], ys = [];
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(a[i]) && Number.isFinite(b[i])) {
      xs.push(a[i]);
      ys.push(b[i]);
    }
  }
  return { xs, ys };
}

function buildYieldSurface(context) {
  const found = extractCurveSeries(context.allSeries || context.series);
  if (!found) {
    return {
      ok: false,
      id: "lab_surface_yield",
      title: "Powierzchnia krzywej dochodowości 3D",
      warning: "Brak co najmniej 2 tenorów krzywej dochodowości w załadowanym pakiecie (dla Polski lokalnie dostępny jest tylko węzeł 10Y).",
    };
  }
  const dateMaps = found.items.map(it => new Map(it.series.values.map(p => [p.date, Number(p.value)])));
  const allDates = [...new Set(found.items.flatMap(it => it.series.values.map(p => p.date)))].sort();
  const commonDates = allDates.filter(d => dateMaps.every(m => Number.isFinite(m.get(d))));
  const dates = commonDates.length >= 5 ? commonDates : allDates;
  const idxs = sampleIndices(dates.length, 42);
  const xDates = idxs.map(i => dates[i]);
  const yTenors = found.items.map(it => it.tenor);
  const z = found.items.map((_, ti) => {
    let last = found.items[ti].series.values.find(p => Number.isFinite(Number(p.value)))?.value ?? 0;
    return xDates.map(d => {
      const v = dateMaps[ti].get(d);
      if (Number.isFinite(v)) { last = v; return v; }
      return Number(last);
    });
  });
  const latestCurve = z.map(row => row[row.length - 1]);
  const spread = latestCurve[latestCurve.length - 1] - latestCurve[0];
  return {
    ok: true,
    id: "lab_surface_yield",
    title: `Powierzchnia krzywej dochodowości 3D (${found.market})`,
    summaryStats: {
      "Rynek": found.market,
      "Liczba tenorów": yTenors.length,
      "Próbki czasu": xDates.length,
      "Nachylenie ostatnie (p.p.)": spread,
    },
    traces: [{ type: "surface", x: xDates, y: yTenors, z, colorscale: COLORSCALE_BLUE, colorbar: { title: "%", tickcolor: "#aeb4bf" } }],
    layout: DARK_LAYOUT("Data", "Tenor", "Rentowność (%)"),
    note: found.market !== "PL" ? "Dla Polski lokalny pakiet posiada wyłącznie miesięczny węzeł 10Y — wyświetlono pełną krzywą z dostępnymi tenorami." : null,
  };
}

function buildVolSurface(context) {
  const r = clean(context.x || []);
  const dates = (context.dates || []).slice(-r.length);
  if (r.length < 25) {
    return { ok: false, id: "lab_surface_vol", title: "Powierzchnia zmienności 3D", warning: "Potrzeba co najmniej 25 obserwacji zwrotów dla struktury terminowej zmienności." };
  }
  const windows = [5, 10, 20, 40, 60, 120].filter(w => w < r.length - 2);
  if (windows.length < 2) windows.push(Math.max(4, Math.floor(r.length / 3)));
  const maxWin = windows[windows.length - 1];
  const validRange = Array.from({ length: r.length - maxWin }, (_, i) => i + maxWin);
  const picked = sampleIndices(validRange.length, 45).map(i => validRange[i]);
  const xLabels = picked.map(idx => dates[idx] || `t=${idx}`);
  const scale = r.some(v => Math.abs(v) > 0.5) ? 1 : 100;
  const z = windows.map(w =>
    picked.map(idx => {
      const slice = r.slice(idx - w + 1, idx + 1);
      const s = sd(slice);
      return Number.isFinite(s) ? s * Math.sqrt(252) * scale : 0;
    })
  );
  const flat = z.flat();
  return {
    ok: true,
    id: "lab_surface_vol",
    title: `Powierzchnia zmienności Term Structure 3D · ${shortName(context.a?.name)}`,
    summaryStats: {
      "Okna (sesje)": `${windows[0]}–${windows[windows.length - 1]}`,
      "Min zmienność (%)": Math.min(...flat),
      "Maks zmienność (%)": Math.max(...flat),
      "Średnia zmienność (%)": mean(flat),
    },
    traces: [{ type: "surface", x: xLabels, y: windows.map(w => `${w}D`), z, colorscale: COLORSCALE_BLUE, colorbar: { title: "Vol %" } }],
    layout: DARK_LAYOUT("Czas", "Okno", "Zmienność roczna (%)"),
  };
}

function buildRiskReturn3D(context, params = {}) {
  const candidates = (context.allSeries || context.series || [])
    .filter(s => !s.is_rate && Array.isArray(s.values) && s.values.length >= 30)
    .slice(0, 8);
  const nSim = Math.min(600, Math.max(80, Number(params.punkty) || 350));
  const rand = seededRandom(42);
  const xs = [], ys = [], zs = [], labels = [];

  if (candidates.length >= 3) {
    const returnsList = candidates.map(c => seriesReturns(c));
    const minLen = Math.min(...returnsList.map(r => r.length));
    if (minLen >= 20) {
      const trimmed = returnsList.map(r => r.slice(-minLen));
      const scale = trimmed[0].some(v => Math.abs(v) > 0.5) ? 0.01 : 1;
      const mat = trimmed.map(r => r.map(v => v * scale));
      const means = mat.map(r => (mean(r) || 0) * 252);
      const m = mat.length;
      const cov = Array.from({ length: m }, (_, i) =>
        Array.from({ length: m }, (_, j) => {
          const mi = mean(mat[i]) || 0, mj = mean(mat[j]) || 0;
          let sum = 0;
          for (let t = 0; t < minLen; t++) sum += (mat[i][t] - mi) * (mat[j][t] - mj);
          return (sum / Math.max(1, minLen - 1)) * 252;
        })
      );
      for (let k = 0; k < nSim; k++) {
        const rawW = Array.from({ length: m }, () => -Math.log(Math.max(1e-6, rand())));
        const sumW = rawW.reduce((s, v) => s + v, 0);
        const w = rawW.map(v => v / sumW);
        const ret = w.reduce((s, wi, i) => s + wi * means[i], 0);
        let varP = 0;
        for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) varP += w[i] * w[j] * cov[i][j];
        const vol = Math.sqrt(Math.max(1e-9, varP));
        const sharpe = vol > 0 ? ret / vol : 0;
        xs.push(vol * 100);
        ys.push(ret * 100);
        zs.push(sharpe);
        labels.push(`Portfel #${k + 1} · Sharpe ${sharpe.toFixed(2)}`);
      }
    }
  }

  if (!xs.length) {
    const { xs: ra, ys: rb } = pairedClean(context.x, context.y);
    if (ra.length < 10) {
      return { ok: false, id: "lab_risk_return", title: "Mapa ryzyko–zwrot 3D", warning: "Za mało obserwacji do wyznaczenia granicy efektywnej 3D." };
    }
    const scale = ra.some(v => Math.abs(v) > 0.5) ? 0.01 : 1;
    const a = ra.map(v => v * scale), b = rb.map(v => v * scale);
    for (let i = 0; i <= 100; i++) {
      const w = i / 100;
      const p = a.map((v, idx) => w * v + (1 - w) * b[idx]);
      const ret = (mean(p) || 0) * 252;
      const vol = (sd(p) || 0.001) * Math.sqrt(252);
      const sharpe = ret / vol;
      xs.push(vol * 100);
      ys.push(ret * 100);
      zs.push(sharpe);
      labels.push(`Waga A: ${i}% · Sharpe ${sharpe.toFixed(2)}`);
    }
  }

  const maxSharpe = Math.max(...zs);
  const bestIdx = zs.indexOf(maxSharpe);
  return {
    ok: true,
    id: "lab_risk_return",
    title: "Granica efektywna i mapa ryzyko–zwrot 3D",
    summaryStats: {
      "Liczba portfeli": xs.length,
      "Maks. Sharpe": maxSharpe,
      "Zwrot maks. Sharpe (%)": ys[bestIdx],
      "Ryzyko maks. Sharpe (%)": xs[bestIdx],
    },
    traces: [{
      type: "scatter3d",
      mode: "markers",
      x: xs,
      y: ys,
      z: zs,
      text: labels,
      marker: { size: 4, color: zs, colorscale: COLORSCALE_BLUE, opacity: 0.85, colorbar: { title: "Sharpe" } },
    }],
    layout: DARK_LAYOUT("Ryzyko σ (%)", "Zwrot roczny (%)", "Sharpe Ratio"),
  };
}

function buildFactorCloud3D(context) {
  const pool = (context.allSeries || context.series || [])
    .filter(s => Array.isArray(s.values) && s.values.length >= 25)
    .slice(0, 14);
  if (pool.length < 3) {
    return { ok: false, id: "lab_factor_cloud", title: "Chmura czynników PCA 3D", warning: "PCA 3D wymaga co najmniej 3 serii w pakiecie danych." };
  }
  const retSeries = pool.map(s => ({ name: shortName(s.name || s.id), values: seriesReturns(s) })).filter(s => s.values.length >= 20);
  if (retSeries.length < 3) {
    return { ok: false, id: "lab_factor_cloud", title: "Chmura czynników PCA 3D", warning: "Za mało serii o pełnej historii zwrotów dla 3 składowych głównych." };
  }
  const minLen = Math.min(250, ...retSeries.map(s => s.values.length));
  const rows = Array.from({ length: minLen }, (_, t) => retSeries.map(s => s.values[s.values.length - minLen + t]));
  const res = pca(rows);
  if (!res || res.loadings.length < 3) {
    return { ok: false, id: "lab_factor_cloud", title: "Chmura czynników PCA 3D", warning: "Nie udało się wyznaczyć 3 składowych głównych PCA." };
  }
  const pc1 = res.loadings[0], pc2 = res.loadings[1], pc3 = res.loadings[2];
  const names = retSeries.map(s => s.name);
  const var3 = ((res.scree[0] || 0) + (res.scree[1] || 0) + (res.scree[2] || 0)) * 100;
  return {
    ok: true,
    id: "lab_factor_cloud",
    title: "Chmura czynników PCA 3D (PC1 × PC2 × PC3)",
    summaryStats: {
      "Liczba serii": names.length,
      "Wariancja PC1 (%)": (res.scree[0] || 0) * 100,
      "Wariancja PC2 (%)": (res.scree[1] || 0) * 100,
      "Łącznie PC1–PC3 (%)": var3,
    },
    traces: [{
      type: "scatter3d",
      mode: "markers+text",
      x: pc1,
      y: pc2,
      z: pc3,
      text: names,
      textposition: "top center",
      textfont: { size: 9, color: "#aeb4bf" },
      marker: { size: 6, color: pc1, colorscale: COLORSCALE_DIV, opacity: 0.9 },
    }],
    layout: DARK_LAYOUT("PC1", "PC2", "PC3"),
  };
}

function buildRegimeScatter3D(context) {
  const pool = (context.allSeries || context.series || [])
    .filter(s => !s.is_rate && Array.isArray(s.values) && s.values.length >= 40);
  const factor = context.b || pool[0];
  const xs = [], ys = [], zs = [], labels = [];

  if (pool.length >= 5 && factor) {
    for (const item of pool.slice(0, 60)) {
      const aligned = alignSeries(item, factor, "daily");
      if (aligned.length < 30) continue;
      const ra = transform(aligned.map(p => p.a), "pct_change", "daily");
      const rb = transform(aligned.map(p => p.b), "pct_change", "daily");
      const { xs: a, ys: b } = pairedClean(ra, rb);
      if (a.length < 20) continue;
      const recent = aligned.slice(-Math.min(252, aligned.length));
      const ret1y = recent[0].a ? ((recent[recent.length - 1].a / recent[0].a) - 1) * 100 : (mean(a) || 0) * 252;
      const scale = a.some(v => Math.abs(v) > 0.5) ? 1 : 100;
      const vol = (sd(a) || 0) * Math.sqrt(252) * scale;
      const r = pearson(a, b);
      const sdB = sd(b);
      const beta = Number.isFinite(r) && sdB ? r * ((sd(a) || 0) / sdB) : 0;
      if (Number.isFinite(ret1y) && Number.isFinite(vol) && Number.isFinite(beta)) {
        xs.push(ret1y);
        ys.push(vol);
        zs.push(beta);
        labels.push(`${shortName(item.name || item.id)} · β=${beta.toFixed(2)}`);
      }
    }
  }

  if (xs.length < 4) {
    const { xs: a, ys: b } = pairedClean(context.x, context.y);
    const w = 20;
    if (a.length < w + 4) {
      return { ok: false, id: "lab_regime_scatter", title: "Reżimy rynku i wrażliwość 3D", warning: "Za mało obserwacji do wyznaczenia chmury wrażliwości 3D." };
    }
    const scale = a.some(v => Math.abs(v) > 0.5) ? 1 : 100;
    for (let i = w; i < a.length; i += Math.max(1, Math.floor((a.length - w) / 50))) {
      const sa = a.slice(i - w, i), sb = b.slice(i - w, i);
      const ret = (mean(sa) || 0) * 252 * (scale === 1 ? 1 : 100);
      const vol = (sd(sa) || 0) * Math.sqrt(252) * scale;
      const r = pearson(sa, sb) || 0;
      xs.push(ret);
      ys.push(vol);
      zs.push(r);
      labels.push(`Okno t=${i} · r=${r.toFixed(2)}`);
    }
  }

  return {
    ok: true,
    id: "lab_regime_scatter",
    title: `Przestrzeń wrażliwości i reżimów 3D (vs ${shortName(factor?.name)})`,
    summaryStats: {
      "Liczba punktów": xs.length,
      "Śr. zwrot (%)": mean(xs),
      "Śr. zmienność (%)": mean(ys),
      "Śr. Beta / r": mean(zs),
    },
    traces: [{
      type: "scatter3d",
      mode: "markers",
      x: xs,
      y: ys,
      z: zs,
      text: labels,
      marker: { size: 5, color: zs, colorscale: COLORSCALE_DIV, opacity: 0.9, colorbar: { title: "β / r" } },
    }],
    layout: DARK_LAYOUT("Zwrot (%)", "Zmienność roczna (%)", "Beta / Korelacja"),
  };
}

function buildCorrelationSurface3D(context) {
  const { xs: a, ys: b } = pairedClean(context.x, context.y);
  const dates = (context.dates || []).slice(-a.length);
  const maxLag = 8;
  const win = Math.min(60, Math.max(15, Math.floor(a.length / 3)));
  if (a.length < win + maxLag * 2 + 2) {
    return { ok: false, id: "lab_correlation_surface", title: "Powierzchnia korelacji × Lead/Lag 3D", warning: "Zbyt krótka wspólna próba dla powierzchni kroczącej korelacji Lead/Lag." };
  }
  const lags = Array.from({ length: maxLag * 2 + 1 }, (_, i) => i - maxLag);
  const starts = [];
  for (let i = maxLag; i <= a.length - win - maxLag; i++) starts.push(i);
  const picked = sampleIndices(starts.length, 32).map(i => starts[i]);
  const xDates = picked.map(s => dates[s + win - 1] || `t=${s + win}`);
  const z = lags.map(lag =>
    picked.map(s => {
      const sa = a.slice(s, s + win);
      const sb = b.slice(s + lag, s + lag + win);
      const r = pearson(sa, sb);
      return Number.isFinite(r) ? r : 0;
    })
  );
  const flat = z.flat();
  return {
    ok: true,
    id: "lab_correlation_surface",
    title: `Powierzchnia kroczącej korelacji × Lead/Lag (${win} okr.)`,
    summaryStats: {
      "Okno korelacji": win,
      "Zakres lagów": `${-maxLag} … +${maxLag}`,
      "Min korelacja r": Math.min(...flat),
      "Maks korelacja r": Math.max(...flat),
    },
    traces: [{ type: "surface", x: xDates, y: lags, z, colorscale: COLORSCALE_DIV, cmin: -1, cmax: 1, colorbar: { title: "r" } }],
    layout: DARK_LAYOUT("Czas", "Lag (okresy)", "Korelacja r"),
  };
}

function buildDrawdownMesh3D(context) {
  const r = clean(context.x || []);
  const dates = (context.dates || []).slice(-r.length);
  if (r.length < 25) {
    return { ok: false, id: "lab_drawdown_mesh", title: "Siatka drawdownów 3D", warning: "Potrzeba co najmniej 25 obserwacji do wyznaczenia siatki obsunięć." };
  }
  const scale = r.some(v => Math.abs(v) > 0.5) ? 0.01 : 1;
  const wealth = [100];
  for (const v of r) wealth.push(wealth[wealth.length - 1] * Math.max(0.01, 1 + v * scale));
  const windows = [10, 20, 40, 60, 120, 252].filter(w => w < wealth.length - 1);
  if (windows.length < 2) windows.push(Math.max(5, Math.floor(wealth.length / 2)));
  const start = windows[windows.length - 1];
  const valid = Array.from({ length: wealth.length - start }, (_, i) => i + start);
  const picked = sampleIndices(valid.length, 45).map(i => valid[i]);
  const xDates = picked.map(idx => dates[idx - 1] || `t=${idx}`);
  const z = windows.map(w =>
    picked.map(idx => {
      let peak = -Infinity;
      for (let k = idx - w; k <= idx; k++) if (wealth[k] > peak) peak = wealth[k];
      return peak > 0 ? ((wealth[idx] / peak) - 1) * 100 : 0;
    })
  );
  const flat = z.flat();
  return {
    ok: true,
    id: "lab_drawdown_mesh",
    title: `Siatka obsunięć (Drawdown 3D) · ${shortName(context.a?.name)}`,
    summaryStats: {
      "Najgłębsze obsunięcie (%)": Math.min(...flat),
      "Śr. obsunięcie (%)": mean(flat),
      "Okna analizy": windows.map(w => `${w}D`).join(", "),
    },
    traces: [{ type: "surface", x: xDates, y: windows.map(w => `${w}D`), z, colorscale: COLORSCALE_DIV, colorbar: { title: "DD %" } }],
    layout: DARK_LAYOUT("Czas", "Okno maksimum", "Drawdown (%)"),
  };
}

function buildMcFan3D(context, params = {}) {
  const r = clean(context.x || []);
  if (r.length < 15) {
    return { ok: false, id: "lab_mc_fan_3d", title: "Powierzchnia gęstości Monte Carlo 3D", warning: "Potrzeba co najmniej 15 zwrotów do kalibracji symulacji Monte Carlo 3D." };
  }
  const scale = r.some(v => Math.abs(v) > 0.5) ? 0.01 : 1;
  const scaled = r.map(v => v * scale);
  const mu = (mean(scaled) || 0) * 252;
  const sigma = Math.max(0.02, (sd(scaled) || 0.15) * Math.sqrt(252));
  const nPaths = Math.min(800, Math.max(150, Number(params.punkty) * 4 || 400));
  const steps = 36;
  const rand = seededRandom(12345);
  const paths = [];
  for (let k = 0; k < nPaths; k++) {
    const p = [100];
    for (let t = 1; t <= steps; t++) {
      const zVal = boxMuller(rand);
      p.push(p[t - 1] * Math.exp((mu - 0.5 * sigma * sigma) / 252 + (sigma / Math.sqrt(252)) * zVal));
    }
    paths.push(p);
  }
  const allPrices = paths.flat();
  const minP = Math.min(...allPrices), maxP = Math.max(...allPrices);
  const bins = 20;
  const stepP = Math.max(1e-6, (maxP - minP) / bins);
  const yPrices = Array.from({ length: bins }, (_, b) => minP + (b + 0.5) * stepP);
  const xDays = Array.from({ length: steps + 1 }, (_, t) => t);
  const z = Array.from({ length: bins }, () => Array(steps + 1).fill(0));
  for (let t = 0; t <= steps; t++) {
    for (let k = 0; k < nPaths; k++) {
      const b = Math.min(bins - 1, Math.max(0, Math.floor((paths[k][t] - minP) / stepP)));
      z[b][t] += (100 / nPaths);
    }
  }
  const finals = paths.map(p => p[steps]).sort((a, b) => a - b);
  return {
    ok: true,
    id: "lab_mc_fan_3d",
    title: `Powierzchnia gęstości Monte Carlo 3D (${nPaths} ścieżek)`,
    summaryStats: {
      "Dryf roczny μ (%)": mu * 100,
      "Zmienność σ (%)": sigma * 100,
      "Mediana końcowa (baza 100)": finals[Math.floor(finals.length * 0.5)],
      "Percentyl P5 / P95": `${finals[Math.floor(finals.length * 0.05)].toFixed(1)} / ${finals[Math.floor(finals.length * 0.95)].toFixed(1)}`,
    },
    traces: [{ type: "surface", x: xDays, y: yPrices, z, colorscale: COLORSCALE_BLUE, colorbar: { title: "Gęstość %" } }],
    layout: DARK_LAYOUT("Horyzont (dni)", "Cena (baza = 100)", "Gęstość ścieżek (%)"),
  };
}

function buildCurveSpreadOrKde3D(context) {
  const { xs: a, ys: b } = pairedClean(context.x, context.y);
  if (a.length < 20) {
    return { ok: false, id: "lab_curve_spread", title: "Powierzchnia łącznego rozkładu gęstości 2D KDE (3D)", warning: "Za mało wspólnych obserwacji do estymacji powierzchni gęstości 3D." };
  }
  const gridN = 20;
  const minA = Math.min(...a), maxA = Math.max(...a);
  const minB = Math.min(...b), maxB = Math.max(...b);
  const bwA = Math.max(1e-5, 1.06 * (sd(a) || 1) * Math.pow(a.length, -0.2));
  const bwB = Math.max(1e-5, 1.06 * (sd(b) || 1) * Math.pow(b.length, -0.2));
  const gx = Array.from({ length: gridN }, (_, i) => minA + (i / (gridN - 1)) * (maxA - minA));
  const gy = Array.from({ length: gridN }, (_, j) => minB + (j / (gridN - 1)) * (maxB - minB));
  const z = gy.map(yv =>
    gx.map(xv => {
      let sum = 0;
      for (let i = 0; i < a.length; i++) {
        const da = (xv - a[i]) / bwA;
        const db = (yv - b[i]) / bwB;
        sum += Math.exp(-0.5 * (da * da + db * db));
      }
      return sum / (a.length * 2 * Math.PI * bwA * bwB);
    })
  );
  const flat = z.flat();
  return {
    ok: true,
    id: "lab_curve_spread",
    title: `Łączny rozkład gęstości 3D (2D KDE) · ${shortName(context.a?.name)} × ${shortName(context.b?.name)}`,
    summaryStats: {
      "Wspólne obserwacje N": a.length,
      "Korelacja Pearsona r": pearson(a, b),
      "Maks. gęstość KDE": Math.max(...flat),
    },
    traces: [{ type: "surface", x: gx, y: gy, z, colorscale: COLORSCALE_BLUE, colorbar: { title: "KDE" } }],
    layout: DARK_LAYOUT(shortName(context.a?.name), shortName(context.b?.name), "Gęstość"),
  };
}

function buildStressCube3D(context) {
  const dates = context.dates || [];
  const rawX = context.x || [];
  const rawY = context.y || [];
  const sA = shortName(context.a?.name || context.a?.id || "Seria A", 20);
  const s1 = shortName(context.b?.name || context.b?.id || "Czynnik 1", 18);

  const selectedPool = Array.isArray(context.series) ? context.series : [];
  const fallbackPool = Array.isArray(context.allSeries) ? context.allSeries : [];
  const third = [...selectedPool, ...fallbackPool].find(
    s => s && s.id !== context.a?.id && s.id !== context.b?.id && Array.isArray(s.values) && s.values.length >= 20
  );

  // Wyrównanie wszystkich 3 serii ściśle po dacie (bez przesunięć między giełdami)
  const ret3Map = third ? seriesReturnMap(third) : new Map();
  const yy = [], f1 = [], f2 = [];
  let hasThird = false;
  if (third && dates.length === rawX.length && dates.length === rawY.length) {
    for (let i = 0; i < dates.length; i++) {
      const v3 = ret3Map.get(dates[i]);
      if (Number.isFinite(rawX[i]) && Number.isFinite(rawY[i]) && Number.isFinite(v3)) {
        yy.push(rawX[i]);
        f1.push(rawY[i]);
        f2.push(v3);
      }
    }
    hasThird = yy.length >= 15;
  }

  let s2 = hasThird ? shortName(third.name || third.id, 18) : "Czynnik 2";
  if (!hasThird) {
    yy.length = 0; f1.length = 0; f2.length = 0;
    const { xs: aClean, ys: bClean } = pairedClean(rawX, rawY);
    if (aClean.length < 15) {
      return { ok: false, id: "lab_stress_cube", title: "Powierzchnia stress-testu 2-czynnikowego 3D", warning: "Za mało obserwacji do kalibracji modelu OLS stress-testu." };
    }
    aClean.forEach((v, i) => { yy.push(v); f1.push(bClean[i]); });
  }

  const olsRes = runMultiFactorOLS(yy, hasThird ? [f1, f2] : [f1]);
  const beta1 = olsRes?.coefficients?.[1] ?? 0.5;
  const beta2 = hasThird ? (olsRes?.coefficients?.[2] ?? 0) : 0;

  const shocks1 = Array.from({ length: 17 }, (_, i) => -20 + i * 2.5);
  const shocks2 = Array.from({ length: 17 }, (_, i) => -10 + i * 1.25);
  const z = shocks2.map(v2 => shocks1.map(v1 => beta1 * v1 + beta2 * v2));
  const flat = z.flat();
  const minZ = Math.min(...flat);
  const maxZ = Math.max(...flat);

  const zLow = beta1 * -20 + beta2 * -10;
  const zHigh = beta1 * 20 + beta2 * 10;
  const zMid = 0;

  // Czytelny rzut szeroko na lico płaszczyzny (zamiast widoku z boku na krawędź)
  const layout = DARK_LAYOUT(
    `Szok ${s1} (%)`,
    `Szok ${s2} (%)`,
    `Zmiana ${sA} (%)`,
    { x: 0.65, y: -2.25, z: 1.12 }
  );
  layout.scene.aspectmode = "manual";
  layout.scene.aspectratio = { x: 1.15, y: 0.95, z: 0.8 };

  return {
    ok: true,
    id: "lab_stress_cube",
    title: `Stress-test 2-czynnikowy 3D · ${sA} (${s1} × ${s2})`,
    summaryStats: {
      [`Beta: ${s1}`]: beta1,
      [`Beta: ${s2}`]: beta2,
      "R² modelu OLS": olsRes?.r2 ?? null,
      "Próba N": olsRes?.n ?? yy.length,
      "Zakres wpływu (%)": `${minZ.toFixed(1)}% … +${maxZ.toFixed(1)}%`,
    },
    traces: [
      {
        type: "surface",
        x: shocks1,
        y: shocks2,
        z,
        colorscale: COLORSCALE_DIV,
        opacity: 0.92,
        contours: {
          x: { show: true, color: "rgba(255,255,255,0.16)", width: 1 },
          y: { show: true, color: "rgba(255,255,255,0.16)", width: 1 },
          z: { show: true, usecolormap: false, color: "rgba(255,255,255,0.35)", width: 1, project: { z: true } },
        },
        hovertemplate: `${s1}: %{x:+.1f}%<br>${s2}: %{y:+.1f}%<br>Szac. zmiana ${sA}: %{z:+.1f}%<extra></extra>`,
        colorbar: { title: "Δ %", tickcolor: "#aeb4bf", len: 0.78 },
      },
      {
        type: "scatter3d",
        mode: "markers+text",
        x: [-20, 0, 20],
        y: [-10, 0, 10],
        z: [zLow, zMid, zHigh],
        text: [
          `Stres (−20%/−10%): ${zLow >= 0 ? "+" : ""}${zLow.toFixed(1)}%`,
          "Baza (0%): 0,0%",
          `Rajd (+20%/+10%): ${zHigh >= 0 ? "+" : ""}${zHigh.toFixed(1)}%`,
        ],
        textposition: ["bottom right", "top center", "top left"],
        textfont: { size: 11, color: "#f4f6f9" },
        marker: { size: 5, color: ["#f23645", "#e2e8f0", "#00c087"], line: { color: "#090a0d", width: 1 } },
        hoverinfo: "skip",
      },
    ],
    layout,
    note: `Jak czytać 3D: lewo→prawo to szok ${s1} (−20%…+20%), przód→tył to szok ${s2} (−10%…+10%), wysokość i kolor Z to szacowana reakcja ${sA} (%). Model liniowy OLS — w kryzysie korelacje mogą rosnąć nieliniowo.`,
  };
}

export function buildStat3DData(methodId, context = {}, params = {}) {
  let spec;
  switch (methodId) {
    case "lab_surface_yield": spec = buildYieldSurface(context, params); break;
    case "lab_surface_vol": spec = buildVolSurface(context, params); break;
    case "lab_risk_return": spec = buildRiskReturn3D(context, params); break;
    case "lab_factor_cloud": spec = buildFactorCloud3D(context, params); break;
    case "lab_regime_scatter": spec = buildRegimeScatter3D(context, params); break;
    case "lab_correlation_surface": spec = buildCorrelationSurface3D(context, params); break;
    case "lab_drawdown_mesh": spec = buildDrawdownMesh3D(context, params); break;
    case "lab_mc_fan_3d": spec = buildMcFan3D(context, params); break;
    case "lab_curve_spread": spec = buildCurveSpreadOrKde3D(context, params); break;
    case "lab_stress_cube": spec = buildStressCube3D(context, params); break;
    default:
      return { ok: false, id: methodId, title: methodId, warning: `Nieznana metoda 3D: ${methodId}` };
  }
  if (!spec || !spec.ok) return spec;

  const nameA = shortName(context.a?.name || context.a?.id || "Seria A", 24);
  const nameB = shortName(context.b?.name || context.b?.id || "Seria B", 24);
  const dates = context.dates || [];
  const span = dates.length >= 2 ? `${dates[0]} – ${dates[dates.length - 1]}` : "zakres pakietu";
  const pairMethods = new Set(["lab_correlation_surface", "lab_curve_spread"]);
  const singleMethods = new Set(["lab_surface_vol", "lab_drawdown_mesh", "lab_mc_fan_3d"]);
  const scopeLabel = pairMethods.has(methodId)
    ? `${nameA} × ${nameB}`
    : singleMethods.has(methodId)
      ? nameA
      : `Pakiet makro/GPW (czynnik: ${nameB})`;

  if (!spec.title.includes(nameA) && (pairMethods.has(methodId) || singleMethods.has(methodId))) {
    spec.title = `${spec.title} · ${scopeLabel}`;
  }
  const autoNote = `Okres próby: ${span}.`;
  spec.note = spec.note ? `${spec.note} ${autoNote}` : `${scopeLabel} · ${autoNote}`;
  return spec;
}

export function purgeStat3D(container) {
  if (!container || typeof window === "undefined") return;
  if (window.Plotly && container.classList?.contains("js-plotly-plot")) {
    try { window.Plotly.purge(container); } catch {}
  }
}

export function renderStat3D(methodId, container, context = {}, params = {}) {
  const spec = buildStat3DData(methodId, context, params);
  if (!container || typeof window === "undefined") return spec;
  purgeStat3D(container);
  if (!spec.ok) {
    container.textContent = spec.warning || "Brak danych do wyświetlenia wykresu 3D.";
    return spec;
  }
  if (!window.Plotly) {
    container.textContent = "Wykres 3D niedostępny: nie załadowano Plotly.js.";
    return spec;
  }
  window.Plotly.newPlot(container, spec.traces, spec.layout, {
    responsive: true,
    displaylogo: false,
    modeBarButtonsToRemove: ["toImage", "sendDataToCloud"],
  });
  return spec;
}

export default renderStat3D;