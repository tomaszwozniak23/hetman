// All functions retain missing observations rather than manufacturing market data.
const finite = value => typeof value === "number" && Number.isFinite(value);
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;

export function alignSeries(a, b, frequency = "daily") {
  function grid(series) {
    const map = new Map();
    for (const point of series.values) {
      if (finite(point.value)) map.set(frequency === "monthly" ? point.date.slice(0, 7) : point.date, point.value);
    }
    return map;
  }
  const left = grid(a), right = grid(b);
  const dates = [...new Set([...left.keys(), ...right.keys()])].sort();
  return dates.map(date => ({ date, a: left.get(date) ?? null, b: right.get(date) ?? null }));
}

export function transform(values, mode, frequency = "daily") {
  const valid = values.filter(finite);
  const avg = valid.length ? mean(valid) : null;
  const sd = valid.length ? Math.sqrt(mean(valid.map(v => (v - avg) ** 2))) : null;
  return values.map((value, i) => {
    if (!finite(value)) return null;
    if (mode === "levels") return value;
    if (mode === "zscore") return sd ? (value - avg) / sd : null;
    if (mode === "yoy" && frequency !== "monthly") return null;
    const n = mode === "yoy" ? 12 : 1;
    const prev = values[i - n];
    if (!finite(prev)) return null;
    if (mode === "diff_bp") return (value - prev) * 100;
    return prev !== 0 ? (value / prev - 1) * 100 : null;
  });
}

export function pearson(x, y) {
  const pairs = x.map((v, i) => [v, y[i]]).filter(([a, b]) => finite(a) && finite(b));
  if (pairs.length < 3) return null;
  const ax = mean(pairs.map(p => p[0])), ay = mean(pairs.map(p => p[1]));
  let xx = 0, yy = 0, xy = 0;
  for (const [a, b] of pairs) { xx += (a - ax) ** 2; yy += (b - ay) ** 2; xy += (a - ax) * (b - ay); }
  return xx && yy ? Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))) : null;
}

function ranks(values) {
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = Array(values.length);
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].value === sorted[i].value) j++;
    for (let k = i; k < j; k++) result[sorted[k].index] = (i + 1 + j) / 2;
    i = j;
  }
  return result;
}

export function spearman(x, y) {
  const pairs = x.map((v, i) => [v, y[i]]).filter(([a, b]) => finite(a) && finite(b));
  return pearson(ranks(pairs.map(p => p[0])), ranks(pairs.map(p => p[1])));
}

export function crossCorrelation(x, y, maxLag = 12) {
  const result = [];
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const a = [], b = [];
    for (let i = 0; i < x.length; i++) {
      const j = i + lag;
      if (j >= 0 && j < y.length && finite(x[i]) && finite(y[j])) { a.push(x[i]); b.push(y[j]); }
    }
    result.push({ lag, r: pearson(a, b), n: a.length });
  }
  return result;
}

export function rollingCorrelation(x, y, window) {
  return x.map((_, i) => i + 1 < window ? null : pearson(x.slice(i + 1 - window, i + 1), y.slice(i + 1 - window, i + 1)));
}

export function rollingLagMatrix(x, y, window = 60, maxLag = 8, step = 1) {
  if (!Number.isInteger(window) || window < 3 || !Number.isInteger(step) || step < 1 || !Number.isInteger(maxLag) || maxLag < 0) {
    throw new RangeError("Nieprawidłowe okno, krok lub zakres lag.");
  }
  const ends = [];
  for (let end = window - 1; end < Math.min(x.length, y.length); end += step) ends.push(end);
  const lags = Array.from({ length: 2 * maxLag + 1 }, (_, i) => i - maxLag);
  const counts = lags.map(() => []);
  const z = lags.map((lag, row) => ends.map(end => {
    const start = end - window + 1, a = [], b = [];
    for (let i = start; i <= end; i++) {
      const j = i + lag;
      if (j >= start && j <= end && finite(x[i]) && finite(y[j])) { a.push(x[i]); b.push(y[j]); }
    }
    counts[row].push(a.length);
    return a.length >= Math.max(10, Math.ceil(window * .6)) ? pearson(a, b) : null;
  }));
  return { ends, lags, z, counts };
}

export function portfolioIndex(positions) {
  const active = positions.filter(p => p.weight !== 0);
  if (!active.length || active.some(p => !finite(p.weight) || !Array.isArray(p.values) || p.values.length < 2)) return [];
  const maps = active.map(p => new Map(p.values.map(v => [v.date, v.value])));
  const dates = [...new Set(active.flatMap(p => p.values.map(v => v.date)))].sort();
  let segment = [], index = 100;
  for (let i = 1; i < dates.length; i++) {
    const changes = maps.map(map => [map.get(dates[i - 1]), map.get(dates[i])]);
    if (changes.some(([a, b]) => !finite(a) || !finite(b) || a <= 0 || b <= 0)) {
      segment = []; index = 100;
      continue;
    }
    const daily = changes.reduce((sum, [a, b], j) => sum + active[j].weight * (b / a - 1), 0);
    if (1 + daily <= 0) { segment = []; index = 100; continue; }
    if (!segment.length) segment.push({ date: dates[i - 1], value: index });
    index *= 1 + daily;
    segment.push({ date: dates[i], value: index });
  }
  return segment;
}

export function correlationSummary(x, y) {
  const pairs = x.map((v, i) => [v, y[i]]).filter(([a, b]) => finite(a) && finite(b));
  const a = pairs.map(p => p[0]), b = pairs.map(p => p[1]), r = pearson(a, b), n = pairs.length;
  const ci = r !== null && n > 3 && Math.abs(r) < 1
    ? [Math.tanh(Math.atanh(r) - 1.96 / Math.sqrt(n - 3)), Math.tanh(Math.atanh(r) + 1.96 / Math.sqrt(n - 3))] : null;
  return { r, rho: spearman(a, b), n, ci, t: r !== null && Math.abs(r) < 1 ? r * Math.sqrt((n - 2) / (1 - r * r)) : null };
}

export function runMultiFactorOLS(y, factors) {
  const rows = y.map((v, i) => [v, ...factors.map(f => f[i])]).filter(row => row.every(finite));
  const p = factors.length + 1, n = rows.length;
  if (n <= p) return null;
  const matrix = Array.from({ length: p }, () => Array(p * 2 + 1).fill(0));
  for (const row of rows) {
    const x = [1, ...row.slice(1)];
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) matrix[i][j] += x[i] * x[j];
      matrix[i][2 * p] += x[i] * row[0];
    }
  }
  for (let i = 0; i < p; i++) matrix[i][p + i] = 1;
  const scale = Math.max(...matrix.map(row => Math.max(...row.slice(0, p).map(Math.abs))));
  for (let i = 0; i < p; i++) {
    let pivot = i;
    for (let j = i + 1; j < p; j++) if (Math.abs(matrix[j][i]) > Math.abs(matrix[pivot][i])) pivot = j;
    if (Math.abs(matrix[pivot][i]) < scale * 1e-12) return null;
    [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
    const divisor = matrix[i][i];
    matrix[i] = matrix[i].map(v => v / divisor);
    for (let j = 0; j < p; j++) if (j !== i) {
      const f = matrix[j][i];
      matrix[j] = matrix[j].map((v, k) => v - f * matrix[i][k]);
    }
  }
  const coefficients = matrix.map(row => row[2 * p]);
  const avg = mean(rows.map(row => row[0]));
  const sse = rows.reduce((sum, row) => sum + (row[0] - coefficients[0] - row.slice(1).reduce((s, x, i) => s + x * coefficients[i + 1], 0)) ** 2, 0);
  const sst = rows.reduce((sum, row) => sum + (row[0] - avg) ** 2, 0);
  const residualSE = Math.sqrt(sse / (n - p));
  const se = matrix.map((row, i) => Math.sqrt(Math.max(0, row[p + i] * residualSE ** 2)));
  const r2 = sst ? 1 - sse / sst : null;
  return { coefficients, se, t: coefficients.map((v, i) => se[i] ? v / se[i] : null),
    r2, adjustedR2: r2 === null ? null : 1 - (1 - r2) * (n - 1) / (n - p), residualSE, n };
}

export function computeEventStudy(points, dates, before = 20, after = 60) {
  const sorted = points.filter(p => finite(p.value)).slice().sort((a, b) => a.date.localeCompare(b.date));
  const paths = dates.map(date => {
    if (!sorted.length || date < sorted[0].date || date > sorted[sorted.length - 1].date) return null;
    const i = sorted.findIndex(p => p.date >= date);
    if (i < 0 || !sorted[i].value) return null;
    return Array.from({ length: before + after + 1 }, (_, j) => {
      const point = sorted[i + j - before];
      return point ? (point.value / sorted[i].value - 1) * 100 : null;
    });
  }).filter(Boolean);
  const quantile = (a, q) => { const x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.ceil(x)] - a[i]) * (x - i); };
  return Array.from({ length: before + after + 1 }, (_, i) => {
    const vals = paths.map(p => p[i]).filter(finite).sort((a, b) => a - b);
    return { day: i - before, n: vals.length, mean: vals.length ? mean(vals) : null,
      median: vals.length ? quantile(vals, .5) : null, q25: vals.length ? quantile(vals, .25) : null,
      q75: vals.length ? quantile(vals, .75) : null,
      hitRate: vals.length ? vals.filter(v => v > 0).length / vals.length * 100 : null };
  });
}

export function runHistoricalStress(points, start, end) {
  const p = points.filter(v => v.date >= start && v.date <= end && finite(v.value)).sort((a, b) => a.date.localeCompare(b.date));
  if (p.length < 2 || !p[0].value) return null;
  let peak = p[0].value, drawdown = 0;
  for (const row of p) { peak = Math.max(peak, row.value); if (peak) drawdown = Math.min(drawdown, (row.value / peak - 1) * 100); }
  return { from: p[0].date, to: p[p.length - 1].date, returnPct: (p[p.length - 1].value / p[0].value - 1) * 100, maxDrawdownPct: drawdown };
}

export function runHypotheticalStress(betas, shocks) {
  if (betas.length !== shocks.length || !betas.every(finite) || !shocks.every(finite)) return null;
  return betas.reduce((sum, beta, i) => sum + beta * shocks[i], 0);
}
