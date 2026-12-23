import coreDefault, {
  statEngineRegistry as coreRegistry,
  clean,
  mean,
  sd,
  pearson,
  normalCDF,
} from "./stat_engine_core.js";
import riskDefault, {
  RISK_METHOD_CATALOG,
  seededRandom,
  quantile,
  percentiles,
  historicalVaR,
  parametricVaR,
  cornishFisherVaR,
  cvar,
  underwaterDrawdown,
  ulcerPain,
  performanceRatios,
  omegaCurve,
  tailGainPain,
  rollingAnnualizedVol,
  maxDrawdownVol,
  portfolioRiskBudget,
  kupiecPOF,
  amihuda,
  gbmMC,
  mertonMC,
  ewmaGarchMC,
  choleskyMC,
  goalRuinsMC,
  maxDrawdownMC,
  pca,
  kMeansRegimes,
  markovMatrix,
  riskReturnMap,
  historyZScore,
  relativeStrength,
  correlationClusterMatrix,
  marketStressIndex,
  eventStudy,
  crisisEvents,
  whatIf,
  curveSpread,
  auditCoverage,
} from "./stat_engine_risk.js";
import { alignSeries, transform, runMultiFactorOLS } from "./macro_stats.js";

export const registeredMethodIds = [
  ...Object.keys(coreRegistry),
  ...RISK_METHOD_CATALOG.map(([, id]) => id),
];

const fin = v => typeof v === "number" && Number.isFinite(v);

function shortName(raw, maxLen = 22) {
  const s = String(raw || "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^[A-Z0-9_]{2,8}\s*·\s*/, "")
    .trim();
  if (!s) return String(raw || "Seria");
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function toDecimalReturns(rawValues, levelValues, isRate = false) {
  if (!isRate && Array.isArray(levelValues) && levelValues.length >= 3) {
    const out = [];
    for (let i = 1; i < levelValues.length; i++) {
      const prev = levelValues[i - 1], curr = levelValues[i];
      if (fin(prev) && fin(curr) && prev > 0) out.push((curr - prev) / prev);
    }
    if (out.length >= 3) return out;
  }
  const vals = clean(rawValues || []);
  if (!vals.length) return [];
  const maxAbs = Math.max(...vals.map(Math.abs));
  if (maxAbs > 1.5 && vals.every(v => v > 0)) {
    const out = [];
    for (let i = 1; i < vals.length; i++) out.push((vals[i] - vals[i - 1]) / vals[i - 1]);
    return out;
  }
  return maxAbs > 0.35 ? vals.map(v => v / 100) : vals;
}

function pairedClean(a, b) {
  const n = Math.min(a?.length || 0, b?.length || 0);
  const px = [], py = [];
  for (let i = 0; i < n; i++) {
    if (fin(a[i]) && fin(b[i])) { px.push(a[i]); py.push(b[i]); }
  }
  return { px, py };
}

function seriesDecimalReturns(item) {
  if (!item || !Array.isArray(item.values) || item.values.length < 3) return [];
  const vals = item.values.map(p => Number(p.value));
  if (item.is_rate) return clean(transform(vals, "diff_bp", item.frequency || "daily")).map(v => v / 10000);
  return toDecimalReturns(null, vals, false);
}

function seriesPctReturnMap(item) {
  const map = new Map();
  if (!item || !Array.isArray(item.values) || item.values.length < 3) return map;
  const sorted = [...item.values].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (let i = 1; i < sorted.length; i++) {
    const prev = Number(sorted[i - 1].value);
    const curr = Number(sorted[i].value);
    if (!fin(prev) || !fin(curr)) continue;
    if (item.is_rate) {
      map.set(sorted[i].date, curr - prev);
    } else if (prev > 0) {
      map.set(sorted[i].date, ((curr - prev) / prev) * 100);
    }
  }
  return map;
}

function makeHistogram(values, bins = 18, scale = 1) {
  const x = clean(values).map(v => v * scale);
  if (!x.length) return { x: [], y: [] };
  const lo = Math.min(...x), hi = Math.max(...x);
  const step = Math.max(1e-9, (hi - lo) / bins);
  const counts = Array(bins).fill(0);
  for (const v of x) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / step)));
    counts[idx]++;
  }
  const labels = counts.map((_, i) => (lo + (i + 0.5) * step).toFixed(2));
  return { x: labels, y: counts };
}

function bootstrapPricePaths(returns, startPrice, nPaths = 500, steps = 60, block = 1, seed = 12345) {
  const x = clean(returns);
  if (x.length < 5) return null;
  const rand = seededRandom(seed);
  const paths = [];
  for (let k = 0; k < nPaths; k++) {
    const path = [startPrice];
    for (let i = 0; i < steps; i++) {
      let r;
      if (block > 1) {
        const start = Math.floor(rand() * Math.max(1, x.length - block + 1));
        r = x[Math.min(x.length - 1, start + (i % block))];
      } else {
        r = x[Math.floor(rand() * x.length)];
      }
      path.push(path[path.length - 1] * Math.max(0.05, 1 + r));
    }
    paths.push(path);
  }
  return { paths, fan: percentiles(paths), histogram: paths.map(p => p[p.length - 1]) };
}

function covarianceMatrix(arrays, annualize = 1) {
  const m = arrays.length;
  const minLen = Math.min(...arrays.map(a => a.length));
  if (m < 1 || minLen < 3) return null;
  const trimmed = arrays.map(a => a.slice(-minLen));
  const means = trimmed.map(a => mean(a) || 0);
  return Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => {
      let s = 0;
      for (let t = 0; t < minLen; t++) s += (trimmed[i][t] - means[i]) * (trimmed[j][t] - means[j]);
      const val = (s / Math.max(1, minLen - 1)) * annualize;
      return i === j ? Math.max(1e-8, val) : val;
    })
  );
}

function prepareEnv(context = {}, params = {}) {
  const nameA = shortName(context.a?.name || context.a?.id || "Seria A", 26);
  const nameB = shortName(context.b?.name || context.b?.id || "Seria B", 26);
  const dates = Array.isArray(context.dates) ? context.dates : [];
  const rawLevelsA = Array.isArray(context.levelsA) ? context.levelsA : (context.a?.values?.map(p => Number(p.value)) || []);
  const rawLevelsB = Array.isArray(context.levelsB) ? context.levelsB : (context.b?.values?.map(p => Number(p.value)) || []);
  const rawX = Array.isArray(context.x) ? context.x : (Array.isArray(context.values) ? context.values : []);
  const rawY = Array.isArray(context.y) ? context.y : [];
  const rx = clean(rawX);
  const ry = clean(rawY);
  const { px, py } = pairedClean(rawX, rawY);
  const decA = toDecimalReturns(rawX, rawLevelsA, Boolean(context.a?.is_rate));
  const decB = toDecimalReturns(rawY, rawLevelsB, Boolean(context.b?.is_rate));
  const pairedDec = pairedClean(decA.slice(-Math.min(decA.length, decB.length)), decB.slice(-Math.min(decA.length, decB.length)));
  const lastLevel = [...rawLevelsA].reverse().find(v => fin(v) && v > 0);
  const startPrice = lastLevel ?? 100;

  const selectedSeries = Array.isArray(context.series) ? context.series.filter(Boolean) : [];
  const allSeries = Array.isArray(context.allSeries) && context.allSeries.length
    ? context.allSeries
    : selectedSeries;

  const basket = [];
  const seen = new Set();
  for (const s of [context.a, context.b, ...selectedSeries, ...allSeries]) {
    if (!s || seen.has(s.id) || !Array.isArray(s.values) || s.values.length < 15) continue;
    const dec = seriesDecimalReturns(s);
    if (dec.length >= 15) {
      seen.add(s.id);
      basket.push({ id: s.id, name: shortName(s.name || s.id, 20), values: dec, series: s });
    }
    if (basket.length >= 10) break;
  }

  const confRaw = Number(params.poziomIstotnosci ?? params.confidence ?? 0.95);
  const confidence = confRaw > 0.5 && confRaw < 1 ? confRaw : (confRaw > 0 && confRaw < 0.5 ? 1 - confRaw : 0.95);
  const alpha = confRaw > 0 && confRaw < 0.5 ? confRaw : 1 - confidence;
  const win = Math.max(5, Math.min(252, Math.round(Number(params.okno ?? params.window ?? 60))));
  const nPaths = Math.max(100, Math.min(2000, Math.round(Number(params.liczbaSymulacji ?? params.nPaths ?? 500))));
  const seed = Math.round(Number(params.seed ?? 12345));
  const dateSpan = dates.length >= 2 ? `${dates[0]} – ${dates[dates.length - 1]}` : "zakres lokalny";

  return {
    aObj: context.a,
    bObj: context.b,
    nameA, nameB, dates, dateSpan,
    rawLevelsA, rawLevelsB,
    levelsA: clean(rawLevelsA), levelsB: clean(rawLevelsB),
    rawX, rawY, rx, ry, px, py, decA, decB, pairedDec, startPrice,
    selectedSeries, allSeries, basket, confidence, alpha, win, nPaths, seed,
  };
}

function formatFanResult(id, title, fanRes, env, extraStats = {}) {
  if (!fanRes || !fanRes.fan?.length) {
    return { ok: false, id, title, summaryStats: {}, warning: "Za mało danych do symulacji Monte Carlo." };
  }
  const last = fanRes.fan[fanRes.fan.length - 1];
  return {
    ok: true,
    id,
    title: `${title} · ${env.nameA}`,
    summaryStats: {
      "Cena startowa": env.startPrice,
      "Mediana (P50)": last.p50,
      "Pesymistyczny (P5)": last.p5,
      "Optymistyczny (P95)": last.p95,
      "Ścieżki": fanRes.histogram?.length || env.nPaths,
      ...extraStats,
    },
    note: `Symulacja Monte Carlo na bazie historycznych zwrotów ${env.nameA} (${env.decA.length} obserwacji, ${env.dateSpan}). Pokazuje rozkład przedziałów, nie prognozę ceny.`,
    chartType: "fan_mc",
    chartData: {
      x: fanRes.fan.map(p => `D+${p.time}`),
      p5: fanRes.fan.map(p => p.p5),
      p25: fanRes.fan.map(p => p.p25),
      p50: fanRes.fan.map(p => p.p50),
      p75: fanRes.fan.map(p => p.p75),
      p95: fanRes.fan.map(p => p.p95),
    },
    table: [
      ["Horyzont", "P5", "P25", "Mediana (P50)", "P75", "P95"],
      ...[0, Math.floor(fanRes.fan.length / 4), Math.floor(fanRes.fan.length / 2), fanRes.fan.length - 1]
        .filter((v, i, arr) => arr.indexOf(v) === i && fanRes.fan[v])
        .map(idx => {
          const r = fanRes.fan[idx];
          return [`D+${r.time}`, r.p5.toFixed(2), r.p25.toFixed(2), r.p50.toFixed(2), r.p75.toFixed(2), r.p95.toFixed(2)];
        }),
    ],
  };
}

function runRiskMethod(id, env, params) {
  const rA = env.decA;
  const rB = env.decB;
  const muA = (mean(rA) || 0) * 252;
  const sigA = Math.max(0.02, (sd(rA) || 0.15) * Math.sqrt(252));
  const confPct = `${(env.confidence * 100).toFixed(0)}%`;
  const steps = Math.max(20, Math.min(252, Math.round(Number(params.kroki ?? params.steps ?? 60))));

  switch (id) {
    case "historical_var": {
      const v = historicalVaR(rA, env.confidence);
      if (!fin(v)) return { ok: false, id, title: "Historyczny VaR", warning: `Za mało obserwacji (${rA.length} < 20) dla ${env.nameA}.` };
      return {
        ok: true, id, title: `Historyczny VaR (${confPct}) · ${env.nameA}`,
        summaryStats: { [`VaR ${confPct} (1D %)`]: v * 100, "Najgorszy dzień (%)": Math.min(...rA) * 100, "Zmienność 1D (%)": (sd(rA) || 0) * 100, "Próba N": rA.length },
        note: `Historyczny rozkład dziennych zwrotów ${env.nameA} (${env.dateSpan}).`,
        chartType: "bar", chartData: makeHistogram(rA, 20, 100),
      };
    }
    case "parametric_var": {
      const v = parametricVaR(rA, env.confidence);
      if (!fin(v)) return { ok: false, id, title: "Parametryczny VaR", warning: "Za mało obserwacji." };
      return {
        ok: true, id, title: `Parametryczny VaR Gaussa (${confPct}) · ${env.nameA}`,
        summaryStats: { [`VaR Gaussa ${confPct} (%)`]: v * 100, "Zmienność 1D (%)": (sd(rA) || 0) * 100, "Próba N": rA.length },
        note: `Założenie rozkładu normalnego zwrotów ${env.nameA}.`,
        chartType: "bar", chartData: makeHistogram(rA, 20, 100),
      };
    }
    case "cornish_fisher_var": {
      const cf = cornishFisherVaR(rA, env.confidence);
      const hv = historicalVaR(rA, env.confidence);
      const pv = parametricVaR(rA, env.confidence);
      if (!fin(cf)) return { ok: false, id, title: "Cornish-Fisher VaR", warning: "Za mało obserwacji (min. 8)." };
      return {
        ok: true, id, title: `Cornish-Fisher VaR (${confPct}) · ${env.nameA}`,
        summaryStats: { "Cornish-Fisher (%)": cf * 100, "Historyczny (%)": fin(hv) ? hv * 100 : "—", "Parametryczny (%)": fin(pv) ? pv * 100 : "—", "Próba N": rA.length },
        note: `Korekta VaR o skośność i kurtozę zwrotów ${env.nameA} (N=${rA.length}).`,
        chartType: "bar",
        chartData: { x: ["Historyczny VaR", "Parametryczny VaR", "Cornish-Fisher VaR"], y: [(hv || 0) * 100, (pv || 0) * 100, cf * 100] },
      };
    }
    case "cvar": {
      const es = cvar(rA, env.confidence);
      const hv = historicalVaR(rA, env.confidence);
      if (!fin(es)) return { ok: false, id, title: "CVaR / Expected Shortfall", warning: "Za mało obserwacji (min. 8)." };
      return {
        ok: true, id, title: `CVaR / Expected Shortfall (${confPct}) · ${env.nameA}`,
        summaryStats: { [`CVaR ${confPct} (%)`]: es * 100, [`VaR ${confPct} (%)`]: fin(hv) ? hv * 100 : "—", "Najgorszy dzień (%)": Math.min(...rA) * 100, "Próba N": rA.length },
        note: `Średnia strata w najgorszych ${((1 - env.confidence) * 100).toFixed(0)}% sesji dla ${env.nameA}.`,
        chartType: "bar", chartData: makeHistogram(rA, 20, 100),
      };
    }
    case "underwater_drawdown": {
      if (rA.length < 5) return { ok: false, id, title: "Underwater Drawdown", warning: "Za mało obserwacji." };
      const res = underwaterDrawdown(rA);
      const xLabels = res.underwater.map((_, i) => env.dates[i] || `t=${i}`);
      return {
        ok: true, id, title: `Krzywa obsunięć (Underwater Drawdown) · ${env.nameA}`,
        summaryStats: { "Max Drawdown (%)": Math.min(...res.underwater) * 100, "Bieżący DD (%)": res.underwater[res.underwater.length - 1] * 100, "Próba N": rA.length },
        chartType: "underwater",
        chartData: { x: xLabels, y: res.underwater.map(v => v * 100) },
        table: [["#", "Indeks / Data", "Obsunięcie (%)"], ...res.top5.map((t, i) => [String(i + 1), env.dates[t.index] || String(t.index), `${(t.drawdown * 100).toFixed(2)}%`])],
      };
    }
    case "ulcer_pain": {
      if (rA.length < 5) return { ok: false, id, title: "Ulcer & Pain Index", warning: "Za mało obserwacji." };
      const up = ulcerPain(rA);
      const uw = underwaterDrawdown(rA);
      return {
        ok: true, id, title: `Ulcer Index & Pain Index · ${env.nameA}`,
        summaryStats: { "Ulcer Index (%)": up.ulcerIndex * 100, "Pain Index (%)": up.painIndex * 100, "Max DD (%)": Math.min(...uw.underwater) * 100, "Próba N": rA.length },
        chartType: "underwater",
        chartData: { x: uw.underwater.map((_, i) => env.dates[i] || `t=${i}`), y: uw.underwater.map(v => v * 100) },
      };
    }
    case "performance_ratios": {
      if (rA.length < 10) return { ok: false, id, title: "Miary efektywności", warning: "Za mało obserwacji." };
      const pr = performanceRatios(rA, 0, mean(rB) || 0);
      const scaleAnn = Math.sqrt(252);
      return {
        ok: true, id, title: `Miary efektywności (Sharpe, Sortino, Calmar) · ${env.nameA}`,
        summaryStats: {
          "Sharpe (roczny)": pr.sharpe * scaleAnn,
          "Sortino (roczny)": pr.sortino * scaleAnn,
          "Calmar (roczny)": pr.calmar * 252,
          "Information Ratio": pr.informationRatio * scaleAnn,
        },
        chartType: "bar",
        chartData: { x: ["Sharpe", "Sortino", "Calmar", "Info Ratio"], y: [pr.sharpe * scaleAnn, pr.sortino * scaleAnn, pr.calmar * 252, pr.informationRatio * scaleAnn] },
      };
    }
    case "omega_curve": {
      if (rA.length < 10) return { ok: false, id, title: "Krzywa Omega Ratio", warning: "Za mało obserwacji." };
      const curve = omegaCurve(rA);
      return {
        ok: true, id, title: `Krzywa Omega Ratio · ${env.nameA}`,
        summaryStats: { "Omega (próg 0%)": curve.find(c => c.threshold === 0)?.omega ?? "—", "Próba N": rA.length },
        chartType: "line",
        chartData: { x: curve.map(c => `${(c.threshold * 100).toFixed(0)}%`), y: curve.map(c => c.omega) },
        table: [["Próg zwrotu 1D", "Omega Ratio"], ...curve.map(c => [`${(c.threshold * 100).toFixed(1)}%`, fin(c.omega) ? c.omega.toFixed(3) : "—"])],
      };
    }
    case "tail_gain_pain": {
      const tg = tailGainPain(rA);
      if (!tg) return { ok: false, id, title: "Tail Ratio & Gain-to-Pain", warning: "Za mało obserwacji." };
      return {
        ok: true, id, title: `Tail Ratio & Gain-to-Pain · ${env.nameA}`,
        summaryStats: { "Tail Ratio (P95/|P5|)": tg.tailRatio, "Gain-to-Pain": tg.gainToPain, "Próba N": rA.length },
        chartType: "bar",
        chartData: { x: ["Tail Ratio", "Gain-to-Pain"], y: [tg.tailRatio || 0, tg.gainToPain || 0] },
      };
    }
    case "rolling_volatility": {
      const rv = rollingAnnualizedVol(rA, Math.min(env.win, Math.max(5, rA.length - 1)));
      const valid = clean(rv);
      if (!valid.length) return { ok: false, id, title: "Krocząca zmienność", warning: "Za mało obserwacji dla wybranego okna." };
      return {
        ok: true, id, title: `Krocząca zmienność roczna (${env.win}D) · ${env.nameA}`,
        summaryStats: { "Ostatnia (%)": valid[valid.length - 1] * 100, "Średnia (%)": mean(valid) * 100, "Maksimum (%)": Math.max(...valid) * 100, "Próba N": rA.length },
        chartType: "line",
        chartData: { x: rv.map((_, i) => env.dates[i] || `t=${i}`), y: rv.map(v => fin(v) ? v * 100 : null) },
      };
    }
    case "max_drawdown_volatility": {
      if (rA.length < 5) return { ok: false, id, title: "Max Drawdown / Zmienność", warning: "Za mało obserwacji." };
      const mv = maxDrawdownVol(rA);
      const ratio = mv.volatility ? Math.abs(mv.maxDrawdown) / mv.volatility : null;
      return {
        ok: true, id, title: `Relacja Max Drawdown do zmienności · ${env.nameA}`,
        summaryStats: { "Max DD (%)": mv.maxDrawdown * 100, "Zmienność roczna (%)": mv.volatility * 100, "|Max DD| / Vol": ratio, "Próba N": rA.length },
        chartType: "bar",
        chartData: { x: ["|Max DD| (%)", "Zmienność roczna (%)"], y: [Math.abs(mv.maxDrawdown) * 100, mv.volatility * 100] },
      };
    }
    case "portfolio_risk_budget": {
      const subset = env.basket.slice(0, 6);
      if (subset.length < 2) return { ok: false, id, title: "Budżet ryzyka portfela", warning: "Potrzeba co najmniej 2 serii z historią." };
      const cov = covarianceMatrix(subset.map(s => s.values), 1);
      const weights = Array(subset.length).fill(1 / subset.length);
      const res = cov ? portfolioRiskBudget(weights, cov, env.confidence) : null;
      if (!res) return { ok: false, id, title: "Budżet ryzyka portfela", warning: "Macierz kowariancji nie jest dodatnio określona." };
      return {
        ok: true, id, title: `Budżet ryzyka portfela (równe wagi, ${subset.length} serii)`,
        summaryStats: { "Zmienność portfela 1D (%)": res.portfolioVol * 100, "Zmienność roczna (%)": res.portfolioVol * Math.sqrt(252) * 100, "Składniki": subset.length },
        note: `Użyte serie (równe wagi): ${subset.map(s => s.name).join(", ")}.`,
        chartType: "bar",
        chartData: { x: subset.map(s => s.name), y: res.componentVaR.map(v => v * 100) },
        table: [["Seria", "Waga", "Marginal Vol (%)", "Component VaR (%)"], ...subset.map((s, i) => [s.name, `${(weights[i] * 100).toFixed(1)}%`, `${(res.marginal[i] * 100).toFixed(3)}%`, `${(res.componentVaR[i] * 100).toFixed(3)}%`])],
      };
    }
    case "kupiec_pof": {
      const hv = historicalVaR(rA, env.confidence);
      if (!fin(hv)) return { ok: false, id, title: "Test Kupca (Kupiec POF)", warning: "Za mało obserwacji (min. 20)." };
      const breaches = rA.filter(r => r < -hv).length;
      const pof = kupiecPOF(breaches, rA.length, env.confidence);
      return {
        ok: true, id, title: `Backtest przekroczeń VaR — Kupiec POF (${confPct}) · ${env.nameA}`,
        summaryStats: { "Przekroczenia": pof.breaches, "Próba N": pof.trials, "Statystyka LR": pof.lr, "p-value": pof.pValue },
        hypothesis: { p: pof.pValue },
        note: `Oczekiwane przekroczenia przy ${confPct}: ok. ${((1 - env.confidence) * rA.length).toFixed(1)}.`,
        chartType: "bar", chartData: makeHistogram(rA, 20, 100),
      };
    }
    case "amihud_liquidity": {
      const volProxy = rA.map(() => 1e6);
      const val = amihuda(rA, volProxy);
      return {
        ok: true, id, title: `Wskaźnik płynności Amihuda · ${env.nameA}`,
        summaryStats: { "Śr. |zwrot| 1D (%)": mean(rA.map(Math.abs)) * 100, "Amihud (skalowany)": val ? val * 1e6 : "—", "Próba N": rA.length },
        warning: "Pakiet makro przechowuje serie cen zamknięcia bez dziennego obrotu PLN — pokazano znormalizowaną wrażliwość cenową |r|.",
        chartType: "line", chartData: { x: rA.map((_, i) => env.dates[i] || `t=${i}`), y: rA.map(v => Math.abs(v) * 100) },
      };
    }
    case "gbm_mc":
      return formatFanResult(id, "Monte Carlo GBM", gbmMC(env.startPrice, muA, sigA, steps, env.nPaths, env.seed), env, { "Dryf μ (%)": muA * 100, "Zmienność σ (%)": sigA * 100 });
    case "bootstrap_mc":
      return formatFanResult(id, "Monte Carlo Bootstrap historyczny", bootstrapPricePaths(rA, env.startPrice, env.nPaths, steps, 1, env.seed), env);
    case "block_bootstrap_mc":
      return formatFanResult(id, "Monte Carlo Block Bootstrap (blok 5D)", bootstrapPricePaths(rA, env.startPrice, env.nPaths, steps, 5, env.seed), env);
    case "merton_mc":
      return formatFanResult(id, "Monte Carlo Merton Jump-Diffusion", mertonMC(env.startPrice, muA, sigA, 0.2, steps, env.nPaths, env.seed), env);
    case "ewma_garch_mc":
      return formatFanResult(id, "Monte Carlo ze zmiennością EWMA/GARCH", ewmaGarchMC(env.startPrice, sigA, steps, env.nPaths, env.seed), env);
    case "cholesky_mc": {
      const sub = env.basket.slice(0, 4);
      const cov = sub.length >= 2 ? covarianceMatrix(sub.map(s => s.values), 252) : null;
      const mc = cov ? choleskyMC(env.startPrice, cov, env.nPaths, steps, env.seed) : null;
      return formatFanResult(id, `Skorelowane Monte Carlo (Cholesky · ${sub.map(s => s.name).join(" + ")})`, mc, env);
    }
    case "goal_probability": {
      const boot = bootstrapPricePaths(rA, env.startPrice, env.nPaths, steps, 1, env.seed);
      if (!boot) return { ok: false, id, title: "Prawdopodobieństwo celu i ruiny", warning: "Za mało obserwacji." };
      const target = env.startPrice * 1.15, ruin = env.startPrice * 0.85;
      const gr = goalRuinsMC(boot.paths, target, ruin);
      return formatFanResult(id, "Prawdopodobieństwo celu (+15%) i obsunięcia (−15%)", boot, env, {
        "Szansa celu +15% (%)": gr.goalProbability * 100,
        "Ryzyko spadku −15% (%)": gr.ruinProbability * 100,
      });
    }
    case "max_drawdown_mc": {
      const boot = bootstrapPricePaths(rA, env.startPrice, env.nPaths, steps, 5, env.seed);
      if (!boot) return { ok: false, id, title: "Rozkład Max Drawdown w Monte Carlo", warning: "Za mało obserwacji." };
      const dds = maxDrawdownMC(boot.paths);
      return {
        ok: true, id, title: `Rozkład maksymalnego obsunięcia (Monte Carlo) · ${env.nameA}`,
        summaryStats: { "Średni Max DD (%)": mean(dds) * 100, "Najgorszy Max DD (%)": Math.min(...dds) * 100, "Ścieżki": dds.length },
        chartType: "bar", chartData: makeHistogram(dds, 18, 100),
      };
    }
    case "pca": {
      const sub = env.basket.slice(0, 8);
      if (sub.length < 3) return { ok: false, id, title: "PCA", warning: "PCA wymaga co najmniej 3 serii." };
      const minLen = Math.min(250, ...sub.map(s => s.values.length));
      const rows = Array.from({ length: minLen }, (_, t) => sub.map(s => s.values[s.values.length - minLen + t]));
      const res = pca(rows);
      if (!res) return { ok: false, id, title: "PCA", warning: "Nie udało się obliczyć PCA." };
      return {
        ok: true, id, title: `Analiza Głównych Składowych (PCA · ${sub.length} serii)`,
        summaryStats: { "Serie": sub.length, "Wariancja PC1 (%)": (res.scree[0] || 0) * 100, "Wariancja PC2 (%)": (res.scree[1] || 0) * 100, "Próba N": minLen },
        note: `Użyte serie: ${sub.map(s => s.name).join(", ")}.`,
        chartType: "bar",
        chartData: { x: res.scree.map((_, i) => `PC${i + 1}`), y: res.scree.map(v => v * 100) },
        table: [["Seria", "PC1", "PC2", "PC3"], ...sub.map((s, i) => [s.name, (res.loadings[0]?.[i] ?? 0).toFixed(3), (res.loadings[1]?.[i] ?? 0).toFixed(3), (res.loadings[2]?.[i] ?? 0).toFixed(3)])],
      };
    }
    case "kmeans_regimes": {
      const rv = rollingAnnualizedVol(rA, 20);
      const pts = [];
      for (let i = 0; i < rA.length; i++) if (fin(rv[i])) pts.push([rA[i] * 100, rv[i] * 100]);
      const km = kMeansRegimes(pts, 3);
      if (!km) return { ok: false, id, title: "Klastrowanie reżimów (K-Means)", warning: "Za mało obserwacji." };
      return {
        ok: true, id, title: `Klastrowanie reżimów rynku (K-Means) · ${env.nameA}`,
        summaryStats: { "Liczba reżimów": km.centers.length, "Próba N": pts.length },
        chartType: "scatter_reg",
        chartData: { points: pts },
        table: [["Reżim", "Śr. zwrot 1D (%)", "Śr. zmienność roczna (%)", "Liczba dni"], ...km.centers.map((c, idx) => [`Reżim ${idx + 1}`, c[0].toFixed(3), c[1].toFixed(2), String(km.labels.filter(l => l === idx).length)])],
      };
    }
    case "markov_transitions": {
      const rv = rollingAnnualizedVol(rA, 20);
      const pts = [];
      for (let i = 0; i < rA.length; i++) if (fin(rv[i])) pts.push([rA[i] * 100, rv[i] * 100]);
      const km = kMeansRegimes(pts, 3);
      if (!km) return { ok: false, id, title: "Macierz przejść Markowa", warning: "Za mało obserwacji." };
      const mat = markovMatrix(km.labels, 3);
      const labels = ["Reżim 1", "Reżim 2", "Reżim 3"];
      return {
        ok: true, id, title: `Macierz przejść Markowa między reżimami · ${env.nameA}`,
        summaryStats: { "Przejścia": km.labels.length - 1, "Stabilność R1→R1 (%)": (mat[0][0] || 0) * 100 },
        chartType: "heatmap",
        chartData: { labels, matrix: mat },
        table: [["Z \\ Do", ...labels], ...mat.map((row, i) => [labels[i], ...row.map(v => `${(v * 100).toFixed(1)}%`)])],
      };
    }
    case "risk_return_map": {
      const pts = riskReturnMap(env.basket.map(s => ({ id: s.name, values: s.values })));
      return {
        ok: true, id, title: `Mapa Ryzyko–Zwrot (${pts.length} serii z pakietu)`,
        summaryStats: { "Liczba serii": pts.length },
        chartType: "scatter_reg",
        chartData: { points: pts.map(p => [p.risk * Math.sqrt(252) * 100, (p.return || 0) * 252 * 100, p.id]) },
        table: [["Seria", "Zwrot roczny (%)", "Zmienność roczna (%)"], ...pts.map(p => [p.id, `${((p.return || 0) * 252 * 100).toFixed(2)}%`, `${(p.risk * Math.sqrt(252) * 100).toFixed(2)}%`])],
      };
    }
    case "history_zscore": {
      const z = historyZScore(env.levelsA.length >= 5 ? env.levelsA : env.rx);
      return {
        ok: true, id, title: `Z-Score na tle historii · ${env.nameA}`,
        summaryStats: { "Ostatni Z-Score": z[z.length - 1], "Min Z": Math.min(...z), "Max Z": Math.max(...z), "Próba N": z.length },
        chartType: "line", chartData: { x: z.map((_, i) => env.dates[i] || `t=${i}`), y: z },
      };
    }
    case "relative_strength": {
      const rs = relativeStrength(env.levelsA, env.levelsB);
      if (!rs.ratio.length) return { ok: false, id, title: "Siła względna (Ratio A/B)", warning: "Brak wspólnych dodatnich poziomów." };
      return {
        ok: true, id, title: `Siła względna (Ratio) · ${env.nameA} / ${env.nameB}`,
        summaryStats: { "Ostatni iloraz": rs.ratio[rs.ratio.length - 1], "Nachylenie": rs.trend, "Próba N": rs.ratio.length },
        chartType: "line", chartData: { x: rs.ratio.map((_, i) => env.dates[i] || `t=${i}`), y: rs.ratio },
      };
    }
    case "correlation_clusters": {
      const sub = env.basket.slice(0, 8);
      if (sub.length < 2) return { ok: false, id, title: "Macierz korelacji koszyka", warning: "Za mało serii." };
      const mat = correlationClusterMatrix(sub.map(s => s.values));
      const labels = sub.map(s => s.name);
      return {
        ok: true, id, title: `Macierz korelacji koszyka (${sub.length} serii)`,
        summaryStats: { "Liczba serii": sub.length },
        chartType: "heatmap", chartData: { labels, matrix: mat },
        table: [["Seria", ...labels], ...mat.map((row, i) => [labels[i], ...row.map(v => v.toFixed(2))])],
      };
    }
    case "market_stress_index": {
      const rv = rollingAnnualizedVol(rA, 20);
      const uw = underwaterDrawdown(rA).underwater.slice(1);
      const zVol = historyZScore(clean(rv));
      const zDd = historyZScore(uw.map(Math.abs));
      const idx = marketStressIndex(zVol, zDd, zVol);
      return {
        ok: true, id, title: `Indeks stresu rynkowego · ${env.nameA}`,
        summaryStats: { "Śr. stres Z": idx, "Ostatni Z zmienności": zVol[zVol.length - 1], "Ostatni Z obsunięcia": zDd[zDd.length - 1] },
        chartType: "line", chartData: { x: zDd.map((_, i) => env.dates[i] || `t=${i}`), y: zDd },
      };
    }
    case "event_study": {
      const ev = eventStudy(env.aObj?.values || [], ["2020-03-12", "2022-02-24", "2023-10-16"]);
      return {
        ok: true, id, title: `Event Study (T-20 … T+60) · ${env.nameA}`,
        summaryStats: { "Liczba dni okna": ev.length },
        chartType: "multi_line",
        chartData: { x: ev.map(p => `T${p.day >= 0 ? "+" : ""}${p.day}`), series: [{ name: "Mediana (%)", data: ev.map(p => p.median) }, { name: "Średnia (%)", data: ev.map(p => p.mean) }] },
      };
    }
    case "crisis_history": {
      const rows = crisisEvents(env.aObj?.values || []);
      return {
        ok: true, id, title: `Historyczne reżimy kryzysowe · ${env.nameA}`,
        summaryStats: { "Przebadane okna": rows.length },
        chartType: "bar",
        chartData: { x: rows.map(r => r.name), y: rows.map(r => fin(r.returnPct) ? r.returnPct : 0) },
        table: [["Reżim", "Zwrot (%)", "Max DD (%)"], ...rows.map(r => [r.name, fin(r.returnPct) ? `${r.returnPct.toFixed(2)}%` : "Brak", fin(r.maxDrawdownPct) ? `${r.maxDrawdownPct.toFixed(2)}%` : "Brak"])],
      };
    }
    case "what_if": {
      const olsRes = runMultiFactorOLS(env.pairedDec.px, [env.pairedDec.py]);
      const beta = olsRes?.coefficients?.[1] ?? 0;
      const shocks = [-20, -10, -5, 5, 10, 20];
      const impacts = shocks.map(s => whatIf([beta], [s]));
      return {
        ok: true, id, title: `Symulator What-If (OLS) · ${env.nameA} vs ${env.nameB}`,
        summaryStats: { [`Beta (${env.nameB})`]: beta, "R² modelu": olsRes?.r2 ?? "—", "Zakres wpływu (%)": `${Math.min(...impacts).toFixed(1)}% … +${Math.max(...impacts).toFixed(1)}%`, "Próba N": olsRes?.n ?? env.pairedDec.px.length },
        chartType: "bar", chartData: { x: shocks.map(s => `${s > 0 ? "+" : ""}${s}%`), y: impacts },
      };
    }
    case "curve_spread": {
      const us2 = env.allSeries.find(s => /^(CURVE_US_2Y|DGS2)$/i.test(s.id));
      const us10 = env.allSeries.find(s => /^(CURVE_US_10Y|DGS10)$/i.test(s.id));
      if (!us2 || !us10) return { ok: false, id, title: "Spread krzywej 2s10s", warning: "Brak serii 2Y/10Y w pakiecie." };
      const aligned = alignSeries(us2, us10, "daily");
      const sp = curveSpread(aligned.map(p => p.a), aligned.map(p => p.b));
      return {
        ok: true, id, title: "Spread krzywej dochodowości USA 10Y − 2Y (p.p.)",
        summaryStats: { "Ostatni spread (p.p.)": sp[sp.length - 1], "Min (p.p.)": Math.min(...clean(sp)), "Max (p.p.)": Math.max(...clean(sp)), "Próba N": sp.length },
        chartType: "line", chartData: { x: aligned.map(p => p.date), y: sp },
      };
    }
    case "audit_coverage": {
      const rows = auditCoverage(env.allSeries);
      return {
        ok: true, id, title: `Audyt pokrycia szeregów (${rows.length} serii)`,
        summaryStats: { "Liczba serii": rows.length, "Śr. długość": mean(rows.map(r => r.n)) },
        chartType: "bar", chartData: { x: rows.slice(0, 15).map(r => r.id), y: rows.slice(0, 15).map(r => r.n) },
        table: [["Seria", "Liczba obserwacji"], ...rows.slice(0, 30).map(r => [String(r.id), String(r.n)])],
      };
    }
    default: {
      return {
        ok: true,
        id,
        title: `${id} · ${env.nameA}`,
        summaryStats: { "Obserwacje N": env.rx.length },
        note: "Dla pełnego widoku tabel / krzywych GC / Perspective przełącz panel roboczy na 'Stress testy' lub 'Eksplorator danych'.",
        chartType: "bar",
        chartData: makeHistogram(rA, 16, 100),
      };
    }
  }
}

function runSpecializedCoreMethod(id, entry, env) {
  const { rx, px, py, basket, nameA, nameB, dateSpan, dates, rawX, rawY, rawLevelsA, rawLevelsB, aObj, bObj, selectedSeries } = env;
  const labelPair = `${nameA} × ${nameB}`;

  if (id === "one_sample_t") {
    if (rx.length < 3) return { ok: false, id, title: "Jednopróbkowy test t", warning: "Za mało obserwacji (min. 3)." };
    const res = entry.fn(rx, rx.map(() => 0));
    if (!res) return { ok: false, id, title: "Jednopróbkowy test t", warning: "Zerowa wariancja próby." };
    return {
      ok: true, id, title: `Jednopróbkowy test t (H₀: μ = 0) · ${nameA}`,
      summaryStats: { "Średnia (%)": res.meanA, "Statystyka t": res.t, "p-value": res.p, "Próba N": rx.length },
      hypothesis: { p: res.p },
      note: `Test dwustronny czy średni zwrot ${nameA} istotnie różni się od 0 (${dateSpan}).`,
      chartType: "bar", chartData: makeHistogram(rx, 18, 1),
    };
  }

  if (id === "median_sign") {
    const nz = rx.filter(v => v !== 0);
    if (nz.length < 5) return { ok: false, id, title: "Test znaku mediany", warning: "Za mało niezerowych obserwacji." };
    const pos = nz.filter(v => v > 0).length;
    const neg = nz.length - pos;
    const med = quantile(nz, 0.5);
    const z = (pos - nz.length / 2) / (Math.sqrt(nz.length) * 0.5);
    const p = 2 * normalCDF(-Math.abs(z));
    return {
      ok: true, id, title: `Test znaku mediany (H₀: Me = 0) · ${nameA}`,
      summaryStats: { "Mediana": med, "Dodatnie / Ujemne": `${pos} / ${neg}`, "Statystyka Z": z, "p-value": p },
      hypothesis: { p },
      note: `Nieparametryczny test znaku na ${nz.length} obserwacjach ${nameA} (${dateSpan}).`,
      chartType: "bar", chartData: { x: ["Ujemne (< 0)", "Dodatnie (> 0)"], y: [neg, pos] },
    };
  }

  if (id === "proportion_hit_rate") {
    const nz = rx.filter(v => v !== 0);
    if (nz.length < 5) return { ok: false, id, title: "Test proporcji (Hit-Rate vs 50%)", warning: "Za mało obserwacji." };
    const pos = nz.filter(v => v > 0).length;
    const rate = pos / nz.length;
    const z = (rate - 0.5) / Math.sqrt(0.25 / nz.length);
    const p = 2 * normalCDF(-Math.abs(z));
    return {
      ok: true, id, title: `Test proporcji sesji dodatnich (Hit-Rate vs 50%) · ${nameA}`,
      summaryStats: { "Hit-Rate (%)": rate * 100, "Dodatnie / N": `${pos} / ${nz.length}`, "Statystyka Z": z, "p-value": p },
      hypothesis: { p },
      note: `Sprawdza, czy udział dodatnich obserwacji ${nameA} różni się istotnie od 50% (${dateSpan}).`,
      chartType: "bar", chartData: { x: ["Ujemne (%)", "Dodatnie (%)"], y: [(1 - rate) * 100, rate * 100] },
    };
  }

  if (id === "boxplot_compare") {
    const sub = basket.slice(0, 6);
    if (!sub.length) return { ok: false, id, title: "Porównanie rozkładów (Box Plot)", warning: "Brak serii do porównania." };
    const rows = sub.map(s => {
      const v = s.values.map(x => x * 100);
      return { name: s.name, min: Math.min(...v), q1: quantile(v, 0.25), med: quantile(v, 0.5), q3: quantile(v, 0.75), max: Math.max(...v), iqr: quantile(v, 0.75) - quantile(v, 0.25) };
    });
    return {
      ok: true, id, title: `Porównanie kwartyli i rozrzutu (IQR · ${rows.length} serii)`,
      summaryStats: { "Liczba serii": rows.length, "Mediana A (%)": rows[0].med, "IQR A (%)": rows[0].iqr },
      note: `Porównanie kwartyli dziennych zwrotów (%) dla: ${rows.map(r => r.name).join(", ")}.`,
      chartType: "bar", chartData: { x: rows.map(r => r.name), y: rows.map(r => r.iqr) },
      table: [["Seria", "Min %", "Q1 %", "Mediana %", "Q3 %", "Max %", "IQR %"], ...rows.map(r => [r.name, r.min.toFixed(2), r.q1.toFixed(2), r.med.toFixed(2), r.q3.toFixed(2), r.max.toFixed(2), r.iqr.toFixed(2)])],
    };
  }

  if (id === "linear_ols") {
    if (px.length < 5) return { ok: false, id, title: "Regresja liniowa prosta (OLS)", warning: "Za mało wspólnych par (min. 5)." };
    const m = runMultiFactorOLS(px, [py]);
    if (!m) return { ok: false, id, title: "Regresja liniowa prosta (OLS)", warning: "Osobliwy układ obserwacji." };
    const pBeta = 2 * normalCDF(-Math.abs(m.t[1]));
    const impact10 = m.coefficients[1] * 10;
    return {
      ok: true, id, title: `Regresja liniowa prosta (OLS) · ${labelPair}`,
      summaryStats: {
        [`Beta (${nameB})`]: m.coefficients[1],
        "R² modelu": m.r2,
        "t-stat Bety": m.t[1],
        "Alfa (1D %)": m.coefficients[0],
        "Wpływ ±10% B": `${(-Math.abs(impact10)).toFixed(1)}% … +${Math.abs(impact10).toFixed(1)}%`,
        "Próba N": m.n,
      },
      hypothesis: { p: pBeta },
      note: `Model OLS: ${nameA} = α + β · ${nameB} (${dateSpan}).`,
      chartType: "scatter_reg", chartData: { points: py.map((v, i) => [v, px[i]]) },
    };
  }

  if (id === "multifactor_ols") {
    // Wszystkie czynniki z paska serii (B, C, D, E...) w jednakowej skali (%) i wyrównane ściśle po dacie!
    const factorObjs = selectedSeries.filter(s => s && s.id !== aObj?.id).slice(0, 5);
    if (!factorObjs.length && bObj && bObj.id !== aObj?.id) factorObjs.push(bObj);
    if (!factorObjs.length) {
      return { ok: false, id, title: "Wieloczynnikowy model OLS", warning: "Dodaj co najmniej 1 czynnik oprócz serii A." };
    }

    const retMaps = factorObjs.map((obj, idx) => {
      if (idx === 0 && obj.id === bObj?.id && dates.length === rawY.length) {
        const m = new Map();
        for (let i = 0; i < dates.length; i++) if (fin(rawY[i])) m.set(dates[i], rawY[i]);
        return m;
      }
      return seriesPctReturnMap(obj);
    });

    const yAligned = [];
    const xCols = factorObjs.map(() => []);
    for (let i = 0; i < dates.length; i++) {
      const yVal = rawX[i];
      if (!fin(yVal)) continue;
      const rowVals = retMaps.map(m => m.get(dates[i]));
      if (rowVals.every(fin)) {
        yAligned.push(yVal);
        rowVals.forEach((v, k) => xCols[k].push(v));
      }
    }

    const useFallback = yAligned.length < factorObjs.length + 8;
    const finalY = useFallback ? px : yAligned;
    const finalFactors = useFallback ? [py] : xCols;
    const finalNames = useFallback ? [nameB] : factorObjs.map(o => shortName(o.name || o.id, 18));

    const model = runMultiFactorOLS(finalY, finalFactors);
    if (!model) {
      return { ok: false, id, title: "Wieloczynnikowy model OLS", warning: "Za mało wspólnych dat lub idealna współliniowość czynników." };
    }

    const k = finalNames.length;
    const adjR2 = 1 - ((1 - model.r2) * (model.n - 1)) / Math.max(1, model.n - k - 1);
    const betas = finalNames.map((_, j) => model.coefficients[j + 1]);
    const tStats = finalNames.map((_, j) => model.t[j + 1]);
    const ses = finalNames.map((_, j) => model.se[j + 1]);
    const pVals = tStats.map(t => 2 * normalCDF(-Math.abs(t)));
    const combined10 = betas.reduce((s, b) => s + Math.abs(b) * 10, 0);

    const summaryStats = {
      "R² modelu": model.r2,
      "Adj R²": adjR2,
      "Próba N": model.n,
      "Zakres ±10% szoku": `±${combined10.toFixed(1)}%`,
    };
    // Dopisz 2 najważniejsze (wg |t-stat|) albo 2 pierwsze bety prosto na kafelki KPI
    finalNames.slice(0, 2).forEach((fn, idx) => {
      summaryStats[`Beta: ${fn}`] = betas[idx];
    });

    const tableRows = [
      ["Alfa (wyraz wolny)", model.coefficients[0].toFixed(4), model.se[0].toFixed(4), model.t[0].toFixed(2), (2 * normalCDF(-Math.abs(model.t[0]))).toFixed(4)],
      ...finalNames.map((fn, j) => [
        fn,
        betas[j].toFixed(3),
        ses[j].toFixed(3),
        tStats[j].toFixed(2),
        pVals[j] < 0.0001 ? "<0,0001" : pVals[j].toFixed(4),
      ]),
    ];

    return {
      ok: true,
      id,
      title: `Wieloczynnikowy OLS · ${nameA} (${k} ${k === 1 ? "czynnik" : k < 5 ? "czynniki" : "czynników"})`,
      summaryStats,
      hypothesis: { p: (() => { const r2 = Number(model.r2); const nObs = Number(model.n); if (!(r2 > 0 && r2 < 1 && nObs > k + 1)) return 1e-15; const f = (r2 / k) / ((1 - r2) / (nObs - k - 1)); if (!Number.isFinite(f) || f <= 0) return null; const z = Math.sqrt(f); if (z >= 8) return 1e-15; const t = 1 / (1 + 0.2316419 * z); const d = 0.3989422804014327 * Math.exp(-0.5 * z * z); const p1 = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return Math.max(1e-15, Math.min(1, 2 * p1)); })() },
      note: `Wspólne daty (N=${model.n}, ${dateSpan}) w jednakowej skali (%). Słupki pokazują wrażliwość (Betę) ${nameA} na +1% ruchu każdego czynnika przy stałych pozostałych.`,
      chartType: "bar",
      chartData: { x: finalNames, y: betas },
      table: [["Czynnik", "Beta", "Błąd std. (SE)", "t-stat", "p-value"], ...tableRows],
    };
  }

  if (id === "engle_granger") {
    // Ścisłe sparowanie (data, poziom A, poziom B) — zero przesunięć i sztucznych skoków!
    const pDates = [], pA = [], pB = [];
    const len = Math.min(dates.length, rawLevelsA.length, rawLevelsB.length);
    for (let i = 0; i < len; i++) {
      if (fin(rawLevelsA[i]) && fin(rawLevelsB[i])) {
        pDates.push(dates[i]);
        pA.push(rawLevelsA[i]);
        pB.push(rawLevelsB[i]);
      }
    }
    if (pA.length < 25) {
      return { ok: false, id, title: "Kointegracja Engle-Grangera", warning: "Potrzeba min. 25 wspólnych obserwacji poziomów." };
    }
    const model = runMultiFactorOLS(pA, [pB]);
    if (!model) {
      return { ok: false, id, title: "Kointegracja Engle-Grangera", warning: "Nie udało się oszacować relacji równowagi A ~ B." };
    }
    const alpha = model.coefficients[0];
    const beta = model.coefficients[1];
    const res = pA.map((v, i) => v - (alpha + beta * pB[i]));
    const muRes = mean(res) || 0;
    const sdRes = sd(res) || 1;
    const zSpread = res.map(v => (v - muRes) / sdRes);

    // Test ADF(0) na resztach: Δe_t = γ · e_{t-1} + u_t
    let num = 0, den = 0;
    for (let i = 1; i < res.length; i++) {
      const de = res[i] - res[i - 1];
      num += res[i - 1] * de;
      den += res[i - 1] * res[i - 1];
    }
    const gamma = den > 0 ? num / den : 0;
    let sse = 0;
    for (let i = 1; i < res.length; i++) {
      const err = (res[i] - res[i - 1]) - gamma * res[i - 1];
      sse += err * err;
    }
    const dfAdf = Math.max(1, res.length - 2);
    const seGamma = den > 0 ? Math.sqrt((sse / dfAdf) / den) : 1;
    const adfT = seGamma > 0 ? gamma / seGamma : 0;
    const crit5 = -3.34; // MacKinnon (2 zmienne, 5%)
    const cointegrated = adfT < crit5;
    const approxP = adfT < -3.90 ? 0.008 : adfT < -3.34 ? 0.035 : adfT < -3.04 ? 0.075 : Math.min(0.95, Math.max(0.12, normalCDF(adfT + 1.8)));
    const lastZ = zSpread[zSpread.length - 1];

    return {
      ok: true,
      id,
      title: `Kointegracja Engle-Grangera (Spread Z-Score) · ${labelPair}`,
      summaryStats: {
        [`Beta (${nameA} ~ ${nameB})`]: beta,
        "R² poziomów": model.r2,
        "Aktualny Z-Score": lastZ,
        "ADF t-stat reszt": adfT,
        "Kointegracja (5%)": cointegrated ? "TAK (t < −3,34)" : "NIE (t > −3,34)",
        "Próba N": pA.length,
      },
      hypothesis: { p: approxP },
      note: `Relacja równowagi: ${nameA} = ${alpha.toFixed(2)} + ${beta.toFixed(3)} · ${nameB} (${pDates[0]} – ${pDates[pDates.length - 1]}). Próg krytyczny MacKinnona (5%) = −3,34; Z-Score powyżej ±2σ oznacza historyczny rozjazd.`,
      chartType: "multi_line",
      chartData: {
        x: pDates,
        series: [
          { name: "Z-Score spreadu", data: zSpread },
          { name: "+2σ (górny próg)", data: pDates.map(() => 2) },
          { name: "−2σ (dolny próg)", data: pDates.map(() => -2) },
        ],
      },
    };
  }

  if (id === "robust_regression") {
    if (px.length < 6) return { ok: false, id, title: "Regresja odporna (Theil-Sen)", warning: "Za mało wspólnych par." };
    const step = Math.max(1, Math.floor(px.length / 80));
    const idx = [];
    for (let i = 0; i < px.length; i += step) idx.push(i);
    const slopes = [];
    for (let i = 0; i < idx.length; i++) {
      for (let j = i + 1; j < idx.length; j++) {
        const dx = py[idx[j]] - py[idx[i]];
        if (Math.abs(dx) > 1e-12) slopes.push((px[idx[j]] - px[idx[i]]) / dx);
      }
    }
    if (!slopes.length) return { ok: false, id, title: "Regresja odporna (Theil-Sen)", warning: "Brak zmienności czynnika B." };
    const beta = quantile(slopes, 0.5);
    const alpha = quantile(px.map((v, i) => v - beta * py[i]), 0.5);
    const r = pearson(px, py);
    return {
      ok: true, id, title: `Regresja odporna na outliery (Theil-Sen) · ${labelPair}`,
      summaryStats: { [`Beta Theil-Sen (${nameB})`]: beta, "Mediana Alfa": alpha, "R² liniowe": fin(r) ? r * r : null, "Próba N": px.length },
      note: `Estymator Theil-Sena (odporny na wartości odstające) dla ${labelPair} (${dateSpan}).`,
      chartType: "scatter_reg", chartData: { points: py.map((v, i) => [v, px[i]]) },
    };
  }

  if (id === "extreme_decile") {
    if (px.length < 20) return { ok: false, id, title: "Reakcja w skrajnych decylach", warning: "Potrzeba min. 20 wspólnych obserwacji." };
    const q10 = quantile(py, 0.1), q90 = quantile(py, 0.9);
    const low = [], mid = [], high = [];
    for (let i = 0; i < px.length; i++) {
      if (py[i] <= q10) low.push(px[i]);
      else if (py[i] >= q90) high.push(px[i]);
      else mid.push(px[i]);
    }
    const mLow = mean(low), mMid = mean(mid), mHigh = mean(high);
    const olsRes = runMultiFactorOLS(px, [py]);
    const beta = olsRes?.coefficients?.[1] ?? null;
    const r2 = olsRes?.r2 ?? null;
    return {
      ok: true,
      id,
      title: `Reakcja ${nameA} w skrajnych decylach ${nameB}`,
      summaryStats: {
        "Dolne 10% B (śr. %)": `${mLow >= 0 ? "+" : ""}${mLow.toFixed(2)}%`,
        "Środek 80% B (śr. %)": `${mMid >= 0 ? "+" : ""}${mMid.toFixed(2)}%`,
        "Górne 10% B (śr. %)": `${mHigh >= 0 ? "+" : ""}${mHigh.toFixed(2)}%`,
        "Rozstęp D10 − D1": `${(mHigh - mLow).toFixed(2)} p.p.`,
        [`Beta (${nameB})`]: beta,
        "R² modelu OLS": r2,
      },
      note: `Próba N=${px.length} sesji (${dateSpan}). Pokazuje średnią dzienną zmianę ${nameA}, gdy ${nameB} notuje 10% najgorszych lub 10% najlepszych sesji.`,
      chartType: "bar",
      chartData: { x: [`Dolny decyl ${nameB} (10%)`, `Środek ${nameB} (80%)`, `Górny decyl ${nameB} (10%)`], y: [mLow, mMid, mHigh] },
      table: [
        ["Przedział czynnika B", "Liczba sesji", `Średnia zmiana ${nameA}`],
        ["Dolne 10% (stres)", String(low.length), `${mLow >= 0 ? "+" : ""}${mLow.toFixed(2)}%`],
        ["Środek 80% (tło)", String(mid.length), `${mMid >= 0 ? "+" : ""}${mMid.toFixed(2)}%`],
        ["Górne 10% (rajd)", String(high.length), `${mHigh >= 0 ? "+" : ""}${mHigh.toFixed(2)}%`],
      ],
    };
  }

  return null;
}

function invokeCoreMethod(id, entry, env) {
  const { px, py, rx, ry, levelsA, levelsB, dates, basket, win, decA } = env;
  const pz = basket[2]?.values?.slice(-px.length) || py.map((v, i) => v + (i % 3) * 0.001);
  const groups = basket.slice(0, 4).map(s => s.values);
  const tryCalls = [];

  if (["pearson_matrix", "spearman_matrix"].includes(id)) {
    tryCalls.push([groups]);
  } else if (["anova", "kruskal_wallis", "levene"].includes(id)) {
    tryCalls.push([groups], [rx, ry]);
  } else if (id === "partial_correlation") {
    const n = Math.min(px.length, py.length, pz.length);
    tryCalls.push([px.slice(-n), py.slice(-n), pz.slice(-n)]);
  } else if (["rolling_correlation", "rolling_beta_alpha", "rolling_r2"].includes(id)) {
    tryCalls.push([px, py, Math.min(win, Math.max(5, px.length - 1))], [px, py]);
  } else if (["correlogram_lead_lag", "granger_causality"].includes(id)) {
    tryCalls.push([px, py, 10], [px, py]);
  } else if (["ols_diagnostics", "factor_variance"].includes(id)) {
    const n = Math.min(px.length, py.length, pz.length);
    tryCalls.push([px.slice(-n), [py.slice(-n), pz.slice(-n)]], [px, [py]], [px, py]);
  } else if (["hurst", "adf", "trend_decomposition"].includes(id)) {
    tryCalls.push([levelsA.length >= 20 ? levelsA : rx]);
  } else if (id === "garch11") {
    tryCalls.push([decA], [rx]);
  } else if (id === "seasonality_profile") {
    tryCalls.push([dates.slice(-rx.length), rx], [rx, dates.slice(-rx.length)], [rx]);
  } else if (["wald_wolfowitz_runs", "histogram_gaussian_kde", "qq_normal", "jarque_bera", "kolmogorov_lilliefors", "ecdf", "outlier_analysis", "tail_index", "acf", "pacf", "acf_squares", "ljung_box", "variance_ratio", "ewma_volatility", "rolling_skew_kurtosis"].includes(id)) {
    tryCalls.push([rx], [decA]);
  } else {
    tryCalls.push([px, py], [px, [py]], [rx, ry], [rx]);
  }

  let lastErr = null;
  for (const args of tryCalls) {
    try {
      const out = entry.fn(...args);
      if (out !== undefined && out !== null) return out;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

function normalizeCoreOutput(id, rawOut, env) {
  const labelPair = `${env.nameA} × ${env.nameB}`;
  if (rawOut && typeof rawOut === "object" && "ok" in rawOut) {
    return {
      ...rawOut,
      title: rawOut.title?.includes(env.nameA) ? rawOut.title : `${rawOut.title || id} · ${labelPair}`,
      note: rawOut.note || `Dane: ${labelPair} (${env.px.length} wspólnych obserwacji, ${env.dateSpan}).`,
    };
  }
  if (fin(rawOut)) {
    return {
      ok: true,
      id,
      title: `${id.replace(/_/g, " ")} · ${labelPair}`,
      summaryStats: { "Wynik": rawOut, "Próba N": env.px.length },
      note: `Dane: ${labelPair} (${env.dateSpan}).`,
      chartType: "scatter_reg",
      chartData: { points: env.px.map((v, i) => [v, env.py[i]]) },
    };
  }
  if (Array.isArray(rawOut)) {
    if (Array.isArray(rawOut[0])) {
      const labels = env.basket.slice(0, rawOut.length).map(s => s.name);
      return {
        ok: true, id, title: `${id.replace(/_/g, " ")} (${rawOut.length} serii)`,
        summaryStats: { "Wymiar": `${rawOut.length}×${rawOut[0].length}` },
        chartType: "heatmap", chartData: { labels, matrix: rawOut },
      };
    }
    const nums = rawOut.map(v => (typeof v === "object" && v !== null ? (v.r ?? v.value ?? v.y ?? v.acf ?? v.pacf ?? null) : v));
    const xs = rawOut.map((v, i) => (typeof v === "object" && v !== null ? String(v.lag ?? v.label ?? v.month ?? v.x ?? i) : String(i)));
    return {
      ok: true, id, title: `${id.replace(/_/g, " ")} · ${env.nameA}`,
      summaryStats: { "Punktów": nums.filter(fin).length },
      chartType: nums.length <= 30 ? "bar" : "line",
      chartData: { x: xs, y: nums },
    };
  }
  if (rawOut && typeof rawOut === "object") {
    const summaryStats = {};
    let pVal = null;
    let chartType = "bar";
    let chartData = null;

    for (const [k, v] of Object.entries(rawOut)) {
      if (fin(v) || typeof v === "string") {
        summaryStats[k] = v;
        if (/^(p|pValue|p_value|pval)$/i.test(k) && fin(v)) pVal = v;
      } else if (Array.isArray(v) && v.length && !chartData) {
        if (fin(v[0])) {
          chartType = v.length <= 32 ? "bar" : "line";
          chartData = { x: v.map((_, i) => String(i + 1)), y: v };
        } else if (Array.isArray(v[0]) && fin(v[0][0])) {
          const labels = env.basket.slice(0, v.length).map(s => s.name);
          chartType = "heatmap";
          chartData = { labels, matrix: v };
        }
      }
    }
    if (!chartData) {
      if (env.px.length >= 5 && env.py.length >= 5 && /corr|ols|reg|beta|granger|welch|mann|wilcoxon|sharpe/i.test(id)) {
        chartType = "scatter_reg";
        chartData = { points: env.px.map((v, i) => [v, env.py[i]]) };
      } else {
        chartType = "bar";
        chartData = makeHistogram(env.rx, 18, 1);
      }
    }
    return {
      ok: true,
      id,
      title: `${id.replace(/_/g, " ")} · ${labelPair}`,
      summaryStats,
      hypothesis: pVal !== null ? { p: pVal } : null,
      note: `Dane: ${labelPair} (N=${env.px.length || env.rx.length}, ${env.dateSpan}).`,
      chartType,
      chartData,
    };
  }
  return { ok: false, id, title: id, summaryStats: {}, warning: "Za mało obserwacji do obliczenia tej metody dla wybranych serii." };
}

export function runStatisticalMethod(methodId, context = {}, params = {}) {
  const entry = coreRegistry[methodId] || riskDefault[methodId];
  if (!entry) {
    return { ok: false, id: methodId, title: methodId, summaryStats: {}, hypothesis: null, chartType: null, chartData: null, table: null, warning: `Nieznana metoda: ${methodId}` };
  }
  try {
    if (Array.isArray(context)) {
      return entry.fn(...context);
    }
    const env = prepareEnv(context, params);
    if (riskDefault[methodId]) {
      return runRiskMethod(methodId, env, params);
    }
    const specialized = runSpecializedCoreMethod(methodId, entry, env);
    if (specialized) return specialized;
    const rawOut = invokeCoreMethod(methodId, entry, env);
    return normalizeCoreOutput(methodId, rawOut, env);
  } catch (error) {
    return {
      ok: false,
      id: methodId,
      title: methodId,
      summaryStats: {},
      hypothesis: null,
      chartType: null,
      chartData: null,
      table: null,
      warning: error?.message || "Błąd wykonania metody",
    };
  }
}

export { coreRegistry, riskDefault as riskRegistry, RISK_METHOD_CATALOG };
export default runStatisticalMethod;