// Deterministic EOD analysis. Missing observations are never replaced with synthetic prices.
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function pearson(left, right) {
  if (left.length !== right.length || left.length < 2 || !left.every(finite) || !right.every(finite)) return null;
  const a = mean(left), b = mean(right);
  let xy = 0, xx = 0, yy = 0;
  left.forEach((value, i) => { const x = value - a, y = right[i] - b; xy += x * y; xx += x * x; yy += y * y; });
  return xx > 0 && yy > 0 ? Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))) : null;
}

function movingAverage(values, period) {
  const result = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) result[i] = sum / period;
  }
  return result;
}

export function averageTrueRange(bars, period = 14) {
  const result = Array(bars.length).fill(null);
  if (!Number.isInteger(period) || period < 1) throw new RangeError("Invalid ATR period");
  let sum = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i], previous = i ? bars[i - 1].close : b.close;
    if (![b.high, b.low, previous].every(finite) || b.high < b.low) return result;
    const range = Math.max(b.high - b.low, Math.abs(b.high - previous), Math.abs(b.low - previous));
    if (i < period) sum += range;
    if (i === period - 1) result[i] = sum / period;
    else if (i >= period) result[i] = (result[i - 1] * (period - 1) + range) / period;
  }
  return result;
}

export function supertrend(bars, period = 10, multiplier = 3) {
  if (!finite(multiplier) || multiplier <= 0) throw new RangeError("Invalid Supertrend multiplier");
  const ranges = averageTrueRange(bars, period), result = Array(bars.length).fill(null);
  let upper, lower, direction;
  bars.forEach((bar, i) => {
    if (ranges[i] === null) return;
    const mid = (bar.high + bar.low) / 2, up = mid + multiplier * ranges[i], down = mid - multiplier * ranges[i];
    if (direction === undefined) { upper = up; lower = down; direction = bar.close >= mid ? 1 : -1; }
    else {
      upper = up < upper || bars[i - 1].close > upper ? up : upper;
      lower = down > lower || bars[i - 1].close < lower ? down : lower;
      if (direction < 0 && bar.close > upper) direction = 1;
      else if (direction > 0 && bar.close < lower) direction = -1;
    }
    result[i] = { direction, value: direction > 0 ? lower : upper };
  });
  return result;
}

export function donchian(bars, period = 20) {
  if (!Number.isInteger(period) || period < 2) throw new RangeError("Invalid channel period");
  return bars.map((_, i) => {
    if (i < period - 1) return null;
    const slice = bars.slice(i - period + 1, i + 1);
    return { upper: Math.max(...slice.map((b) => b.high)), lower: Math.min(...slice.map((b) => b.low)) };
  });
}

export function zScore(values, period = 20) {
  if (!Number.isInteger(period) || period < 2) throw new RangeError("Invalid Z-score period");
  return values.map((value, i) => {
    if (i < period - 1) return null;
    const slice = values.slice(i - period + 1, i + 1), average = mean(slice);
    const sd = Math.sqrt(mean(slice.map((v) => (v - average) ** 2)));
    return sd > 0 ? (value - average) / sd : null;
  });
}

export function onBalanceVolume(bars) {
  let total = 0, started = false;
  return bars.map((bar, i) => {
    if (!finite(bar.volume) || bar.volume < 0) { started = false; total = 0; return null; }
    if (!started) { started = true; total = 0; return total; }
    total += Math.sign(bar.close - bars[i - 1].close) * bar.volume;
    return total;
  });
}

export function moneyFlowIndex(bars, period = 14) {
  if (!Number.isInteger(period) || period < 2) throw new RangeError("Invalid MFI period");
  return bars.map((_, i) => {
    if (i < period) return null;
    let positive = 0, negative = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const current = bars[j], previous = bars[j - 1];
      if (![current.high, current.low, current.close, current.volume, previous.high, previous.low, previous.close].every(finite) || current.volume < 0) return null;
      const typical = (current.high + current.low + current.close) / 3;
      const priorTypical = (previous.high + previous.low + previous.close) / 3;
      if (typical > priorTypical) positive += typical * current.volume;
      else if (typical < priorTypical) negative += typical * current.volume;
    }
    if (!positive && !negative) return null;
    return negative === 0 ? 100 : 100 - 100 / (1 + positive / negative);
  });
}

export function chaikinMoneyFlow(bars, period = 20) {
  if (!Number.isInteger(period) || period < 2) throw new RangeError("Invalid CMF period");
  return bars.map((_, i) => {
    if (i < period - 1) return null;
    let flow = 0, volume = 0;
    for (const bar of bars.slice(i - period + 1, i + 1)) {
      if (![bar.high, bar.low, bar.close, bar.volume].every(finite) || bar.high < bar.low || bar.volume < 0) return null;
      flow += (bar.high === bar.low ? 0 : (2 * bar.close - bar.high - bar.low) / (bar.high - bar.low)) * bar.volume;
      volume += bar.volume;
    }
    return volume > 0 ? flow / volume : null;
  });
}

export function anchoredVwap(bars, anchor = "week") {
  if (!["week", "month", "swing"].includes(anchor)) throw new RangeError("Invalid VWAP anchor");
  const lastSwing = anchor === "swing" ? marketStructure(bars).swings.at(-1)?.index : null;
  let key = null, weighted = 0, volume = 0, missing = false;
  return bars.map((bar, i) => {
    const date = new Date(`${bar.time}T00:00:00Z`);
    const monday = new Date(date);
    monday.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const nextKey = anchor === "month" ? bar.time.slice(0, 7) : anchor === "week" ? monday.toISOString().slice(0, 10) : "swing";
    if (nextKey !== key) { key = nextKey; weighted = 0; volume = 0; missing = false; }
    if (anchor === "swing" && (lastSwing === undefined || lastSwing === null || i < lastSwing)) return null;
    if (!finite(bar.volume) || bar.volume < 0) { missing = true; return null; }
    if (missing) return null;
    weighted += (bar.high + bar.low + bar.close) / 3 * bar.volume;
    volume += bar.volume;
    return volume > 0 ? weighted / volume : null;
  });
}

export function stochastic(bars, period = 14, smooth = 3) {
  const raw = bars.map((bar, i) => {
    if (i < period - 1) return null;
    const slice = bars.slice(i - period + 1, i + 1);
    const high = Math.max(...slice.map((b) => b.high)), low = Math.min(...slice.map((b) => b.low));
    return high > low ? 100 * (bar.close - low) / (high - low) : null;
  });
  const average = (values) => values.map((_, i) => {
    const slice = values.slice(i - smooth + 1, i + 1);
    return slice.length === smooth && slice.every(finite) ? mean(slice) : null;
  });
  const k = average(raw);
  return { k, d: average(k) };
}

export function adx(bars, period = 14) {
  if (!Number.isInteger(period) || period < 2) throw new RangeError("Invalid ADX period");
  const result = Array(bars.length).fill(null), dx = [];
  let tr = 0, plus = 0, minus = 0;
  for (let i = 1; i < bars.length; i += 1) {
    const b = bars[i], prev = bars[i - 1], up = b.high - prev.high, down = prev.low - b.low;
    const range = Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
    const positive = up > down && up > 0 ? up : 0, negative = down > up && down > 0 ? down : 0;
    if (i <= period) { tr += range; plus += positive; minus += negative; }
    else { tr = tr - tr / period + range; plus = plus - plus / period + positive; minus = minus - minus / period + negative; }
    if (i < period) continue;
    const p = tr > 0 ? 100 * plus / tr : 0, m = tr > 0 ? 100 * minus / tr : 0;
    dx.push(p + m > 0 ? 100 * Math.abs(p - m) / (p + m) : 0);
    if (dx.length === period) result[i] = mean(dx);
    else if (dx.length > period) result[i] = (result[i - 1] * (period - 1) + dx.at(-1)) / period;
  }
  return result;
}

export function parameterSensitivity(bars, { mode = "sma", window = 120 } = {}) {
  if (!["sma", "supertrend"].includes(mode) || !Number.isInteger(window) || window < 1) throw new RangeError("Invalid sensitivity settings");
  if (!bars.every((bar) => finite(bar.close) && bar.close > 0)) throw new TypeError("Invalid closes");
  const xs = Array.from({ length: 16 }, (_, i) => mode === "sma" ? i + 3 : i + 5);
  const ys = Array.from({ length: 16 }, (_, i) => mode === "sma" ? 20 + i * 2 : 1 + i * 0.25);
  const closes = bars.map((bar) => bar.close), averages = new Map();
  if (mode === "sma") [...xs, ...ys].forEach((period) => { if (!averages.has(period)) averages.set(period, movingAverage(closes, period)); });
  const cells = ys.map((y) => xs.map((x) => {
    const trend = mode === "supertrend" ? supertrend(bars, x, y) : null;
    let hits = 0, count = 0;
    for (let i = Math.max(0, bars.length - 1 - window); i < bars.length - 1; i += 1) {
      const fast = averages.get(x)?.[i], slow = averages.get(y)?.[i];
      const signal = trend ? trend[i]?.direction : fast !== null && slow !== null ? Math.sign(fast - slow) : 0;
      const actual = Math.sign(closes[i + 1] - closes[i]);
      if (!signal || !actual) continue;
      count += 1;
      if (signal === actual) hits += 1;
    }
    return { x, y, hits, count, score: count ? hits / count * 100 : null };
  }));
  let plateau = null;
  cells.forEach((row, y) => row.forEach((cell, x) => {
    if (cell.score === null || cell.count < Math.min(window, 30)) return;
    const neighbors = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const other = cells[y + dy]?.[x + dx];
      if (other?.score !== null && other?.score !== undefined && other.count >= Math.min(window, 30)) neighbors.push(other.score);
    }
    if (neighbors.length >= 4 && (!plateau || mean(neighbors) > plateau.meanScore)) {
      plateau = { x: cell.x, y: cell.y, meanScore: mean(neighbors), neighbors: neighbors.length };
    }
  }));
  return { mode, window, xs, ys, cells, plateau };
}

export function pricePatternMatch(bars, { length = 9, lookback = 250, horizon = 10, top = 3 } = {}) {
  if (![length, lookback, horizon, top].every(Number.isInteger) || length < 3 || lookback < length || horizon < 1 || top < 1) throw new RangeError("Invalid pattern settings");
  const closes = bars.map((bar) => bar.close), end = closes.length - 1, start = end - length + 1;
  if (start < 0 || !closes.every((value) => finite(value) && value > 0)) return { matches: [], current: [], averageForwardPct: null };
  const normalize = (part) => part.map((value) => (value / part[0] - 1) * 100);
  const current = normalize(closes.slice(start));
  const matches = [];
  for (let last = Math.max(length - 1, start - lookback); last + horizon < start; last += 1) {
    const path = normalize(closes.slice(last - length + 1, last + 1));
    const correlation = pearson(current, path);
    if (correlation === null) continue;
    matches.push({ start: last - length + 1, end: last, time: bars[last].time, correlation, path,
      forwardPct: (closes[last + horizon] / closes[last] - 1) * 100 });
  }
  matches.sort((a, b) => b.correlation - a.correlation || b.end - a.end);
  const selected = matches.slice(0, top);
  return { current, matches: selected, averageForwardPct: selected.length ? mean(selected.map((item) => item.forwardPct)) : null, horizon };
}

export function volumeProfile(bars, bins = 24, valueArea = 0.7) {
  if (!Number.isInteger(bins) || bins < 2 || !(valueArea > 0 && valueArea <= 1)) throw new RangeError("Invalid profile settings");
  const valid = bars.filter((b) => [b.low, b.high, b.volume].every(finite) && b.high >= b.low && b.volume > 0);
  if (!valid.length) return null;
  const low = Math.min(...valid.map((b) => b.low)), high = Math.max(...valid.map((b) => b.high));
  if (high === low) return { poc: low, val: low, vah: high, totalVolume: valid.reduce((s, b) => s + b.volume, 0), bins: [] };
  const step = (high - low) / bins, weights = Array(bins).fill(0);
  valid.forEach((bar) => {
    const first = Math.max(0, Math.min(bins - 1, Math.floor((bar.low - low) / step)));
    const last = Math.max(0, Math.min(bins - 1, Math.floor((bar.high - low) / step)));
    for (let i = first; i <= last; i += 1) weights[i] += bar.volume / (last - first + 1);
  });
  const totalVolume = weights.reduce((sum, value) => sum + value, 0), peak = weights.indexOf(Math.max(...weights));
  let bottom = peak, top = peak, included = weights[peak];
  while (included < totalVolume * valueArea && (bottom > 0 || top < bins - 1)) {
    if (bottom > 0 && (top === bins - 1 || weights[bottom - 1] >= weights[top + 1])) included += weights[--bottom];
    else included += weights[++top];
  }
  return { poc: low + (peak + 0.5) * step, val: low + bottom * step, vah: low + (top + 1) * step, totalVolume, bins: weights };
}

export function marketStructure(bars, k = 3) {
  if (!Number.isInteger(k) || k < 1) throw new RangeError("Invalid pivot size");
  let high = null, low = null, priorHigh = null, priorLow = null, direction = 0;
  const swings = [], events = [];
  for (let i = k * 2; i < bars.length; i += 1) {
    const p = i - k, bar = bars[p], neighbors = bars.slice(p - k, p + k + 1);
    if (neighbors.every((b, index) => index === k || b.high < bar.high)) {
      swings.push({ index: p, confirmedAt: i, type: priorHigh === null ? "H" : bar.high > priorHigh ? "HH" : "LH", price: bar.high });
      high = { price: bar.high, broken: false }; priorHigh = bar.high;
    }
    if (neighbors.every((b, index) => index === k || b.low > bar.low)) {
      swings.push({ index: p, confirmedAt: i, type: priorLow === null ? "L" : bar.low > priorLow ? "HL" : "LL", price: bar.low });
      low = { price: bar.low, broken: false }; priorLow = bar.low;
    }
    const up = high && !high.broken && bars[i].close > high.price;
    const down = low && !low.broken && bars[i].close < low.price;
    if (up || down) {
      const next = up ? 1 : -1, level = up ? high : low;
      events.push({ index: i, time: bars[i].time, type: direction && direction !== next ? "CHoCH" : "BOS", direction: next, price: level.price });
      level.broken = true; direction = next;
    }
  }
  return { swings, events, direction };
}

export function breakdownReplay(bars, { k = 3, tolerance = 0.01 } = {}) {
  const pivots = marketStructure(bars, k).swings.filter((point) => ["L", "HL", "LL"].includes(point.type));
  let support = null, episode = null;
  const events = [];
  for (let i = 0; i < bars.length; i += 1) {
    const pivot = pivots.findLast((point) => point.confirmedAt === i);
    if (pivot && !episode) support = pivot.price;
    if (support === null) continue;
    const b = bars[i];
    if (!episode && b.close < support) {
      episode = { support, breakIndex: i, failedRetestIndex: null };
      events.push({ type: "Breakdown", index: i, time: b.time, price: support });
    } else if (episode && i > episode.breakIndex) {
      if (episode.failedRetestIndex === null && b.high >= support * (1 - tolerance) && b.close < support) {
        episode.failedRetestIndex = i;
        events.push({ type: "Failed Retest", index: i, time: b.time, price: support });
      } else if (episode.failedRetestIndex !== null && b.close > support) {
        events.push({ type: "Reclaim", index: i, time: b.time, price: support, breakIndex: episode.breakIndex, failedRetestIndex: episode.failedRetestIndex });
        episode = null; support = null;
      }
    }
  }
  return { events, active: episode };
}

function regression(pairs) {
  if (pairs.length < 3) return null;
  const x = mean(pairs.map((p) => p[0])), y = mean(pairs.map((p) => p[1]));
  const variance = pairs.reduce((s, p) => s + (p[0] - x) ** 2, 0);
  if (variance <= 0) return null;
  const slope = pairs.reduce((s, p) => s + (p[0] - x) * (p[1] - y), 0) / variance;
  return { slope, intercept: y - slope * x };
}

export function wyckoffChurn(bars, { window = 60, skipGaps = false, skipThirdFriday = false } = {}) {
  const events = [], history = [];
  for (let i = 1; i < bars.length; i += 1) {
    const b = bars[i], previous = bars[i - 1].close;
    if (![b.volume, b.high, b.low, b.open, previous].every(finite) || b.volume <= 0 || previous <= 0 || b.high <= b.low) continue;
    const date = new Date(`${b.time}T00:00:00Z`);
    if (skipGaps && Math.abs(b.open / previous - 1) > 0.03) continue;
    if (skipThirdFriday && date.getUTCDay() === 5 && date.getUTCDate() >= 15 && date.getUTCDate() <= 21) continue;
    const point = [Math.log(b.volume), Math.log((b.high - b.low) / previous)], training = history.slice(-window);
    const fit = regression(training);
    if (fit && training.length >= Math.min(window, 20)) {
      const residuals = training.map((p) => p[1] - fit.intercept - fit.slope * p[0]);
      const deviation = Math.sqrt(mean(residuals.map((v) => v * v)));
      const residual = point[1] - fit.intercept - fit.slope * point[0];
      if (deviation > 0 && residual < -deviation && point[0] > mean(training.map((p) => p[0]))) {
        events.push({ index: i, time: b.time, residual, deviation, volume: b.volume });
      }
    }
    history.push(point);
  }
  return events;
}

export function momentumThrust(bars, { period = 14, base = 10, multiplier = 1.5 } = {}) {
  const ranges = averageTrueRange(bars, period), events = [];
  let averageGain = 0, averageLoss = 0;
  const rsiValues = Array(bars.length).fill(null);
  for (let i = 1; i < bars.length; i += 1) {
    const change = bars[i].close - bars[i - 1].close;
    if (i <= 14) { averageGain += Math.max(0, change) / 14; averageLoss += Math.max(0, -change) / 14; }
    else { averageGain = (averageGain * 13 + Math.max(0, change)) / 14; averageLoss = (averageLoss * 13 + Math.max(0, -change)) / 14; }
    if (i >= 14) rsiValues[i] = averageLoss === 0 ? (averageGain > 0 ? 100 : 50) : 100 - 100 / (1 + averageGain / averageLoss);
  }
  for (let i = Math.max(period + base, 15); i < bars.length; i += 1) {
    const previousAtr = ranges[i - 1], baseline = ranges.slice(i - base - 1, i - 1).filter(finite);
    if (!finite(previousAtr) || previousAtr <= 0 || baseline.length < base) continue;
    const rsi = rsiValues[i];
    if (previousAtr <= mean(baseline) && bars[i].close - bars[i - 1].close > multiplier * previousAtr && rsi >= 60) {
      events.push({ index: i, time: bars[i].time, atr: previousAtr, rsi, change: bars[i].close - bars[i - 1].close });
    }
  }
  return events;
}

function ar1(values) {
  const pairs = values.slice(1).map((value, i) => [values[i], value]);
  const fit = regression(pairs);
  if (!fit) return null;
  const residuals = pairs.map(([x, y]) => y - fit.intercept - fit.slope * x);
  return { ...fit, residuals, sigma: Math.sqrt(mean(residuals.map((value) => value * value))) };
}

export function arimaForecast(bars, { horizon = 10, train = 60, test = 60 } = {}) {
  if (![horizon, train, test].every(Number.isInteger) || horizon < 1 || train < 10 || test < 1) throw new RangeError("Invalid forecast settings");
  if (!bars.every((bar) => finite(bar.close) && bar.close > 0)) return null;
  const returns = bars.slice(1).map((bar, i) => Math.log(bar.close / bars[i].close));
  if (returns.length <= train + 1) return null;
  const errors = [], naive = [];
  for (let i = Math.max(train, returns.length - test); i < returns.length; i += 1) {
    const previous = returns.slice(Math.max(0, i - train), i), model = ar1(previous);
    if (!model) continue;
    errors.push(returns[i] - (model.intercept + model.slope * previous.at(-1)));
    naive.push(returns[i]);
  }
  const sample = returns.slice(-train), model = ar1(sample);
  if (!model || !errors.length) return null;
  const denominator = naive.reduce((sum, value) => sum + value * value, 0);
  const theilU = denominator > 0 ? Math.sqrt(errors.reduce((sum, value) => sum + value * value, 0) / denominator) : null;
  const residuals = model.residuals, n = residuals.length, center = mean(residuals);
  const variance = residuals.reduce((sum, value) => sum + (value - center) ** 2, 0);
  const lags = Math.min(10, Math.floor(n / 5));
  let q = 0;
  if (variance > 0) for (let lag = 1; lag <= lags; lag += 1) {
    let cov = 0;
    for (let i = lag; i < n; i += 1) cov += (residuals[i] - center) * (residuals[i - lag] - center);
    q += (cov / variance) ** 2 / (n - lag);
  }
  const forecast = [];
  let predictedReturn = sample.at(-1), logPrice = Math.log(bars.at(-1).close), accumulatedVariance = 0, weight = 0;
  for (let step = 1; step <= horizon; step += 1) {
    predictedReturn = model.intercept + model.slope * predictedReturn;
    logPrice += predictedReturn;
    weight = 1 + model.slope * weight;
    accumulatedVariance += model.sigma ** 2 * weight ** 2;
    const sd = Math.sqrt(accumulatedVariance);
    forecast.push({ step, price: Math.exp(logPrice), lower80: Math.exp(logPrice - 1.28155 * sd), upper80: Math.exp(logPrice + 1.28155 * sd), lower95: Math.exp(logPrice - 1.95996 * sd), upper95: Math.exp(logPrice + 1.95996 * sd) });
  }
  return { model: "ARIMA(1,1,0) na log-cenie", theilU, testCount: errors.length, ljungBox: variance > 0 ? n * (n + 2) * q : null, lags, forecast, phi: model.slope };
}
