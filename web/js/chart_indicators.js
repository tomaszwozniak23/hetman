import {
  anchoredVwap, breakdownReplay, chaikinMoneyFlow, marketStructure, moneyFlowIndex,
  momentumThrust, onBalanceVolume, pricePatternMatch, supertrend, volumeProfile, wyckoffChurn,
} from "./chart_quant.js";
import {
  detectCandlestickPatterns, detectDoubleBottom, detectMarketStructure, detectPricePattern, findPivots, findSupportResistance,
} from "./chart_patterns.js";

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const nulls = (length) => Array(length).fill(null);

function periodValue(parameters, name, fallback, min = 2, max = 500) {
  const value = parameters[name] == null || parameters[name] === "" ? fallback : Number(parameters[name]);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name}: wymagany okres od ${min} do ${max}.`);
  }
  return value;
}

function scalarValue(parameters, name, fallback, min, max) {
  const value = parameters[name] == null || parameters[name] === "" ? fallback : Number(parameters[name]);
  if (!finite(value) || value < min || value > max) throw new RangeError(`${name}: nieprawidłowa wartość.`);
  return value;
}

function rolling(values, period, calculate) {
  return values.map((_, index) => {
    if (index < period - 1) return null;
    const window = values.slice(index - period + 1, index + 1);
    if (!window.every(finite)) return null;
    const result = calculate(window, index);
    return finite(result) ? result : null;
  });
}

function combine(...args) {
  const calculate = args.pop();
  return args[0].map((_, index) => {
    const values = args.map((array) => array[index]);
    if (!values.every(finite)) return null;
    const result = calculate(...values);
    return finite(result) ? result : null;
  });
}

function lag(values, count) {
  return values.map((_, index) => index >= count ? values[index - count] : null);
}

export function simpleMovingAverage(values, period) {
  return rolling(values, period, mean);
}

export function exponentialMovingAverage(values, period, alpha = 2 / (period + 1)) {
  const result = nulls(values.length);
  let average = null;
  let seed = [];
  values.forEach((value, index) => {
    if (!finite(value)) { average = null; seed = []; return; }
    if (average === null) {
      seed.push(value);
      if (seed.length === period) {
        average = mean(seed);
        result[index] = average;
      }
    } else {
      average += alpha * (value - average);
      result[index] = average;
    }
  });
  return result;
}

export function weightedMovingAverage(values, period) {
  const denominator = period * (period + 1) / 2;
  return rolling(values, period, (window) => window.reduce((sum, value, index) => sum + value * (index + 1), 0) / denominator);
}

export function hullMovingAverage(values, period) {
  const half = weightedMovingAverage(values, Math.max(1, Math.floor(period / 2)));
  const full = weightedMovingAverage(values, period);
  return weightedMovingAverage(combine(half, full, (a, b) => 2 * a - b), Math.max(1, Math.floor(Math.sqrt(period))));
}

function rma(values, period) {
  return exponentialMovingAverage(values, period, 1 / period);
}

function rsiValues(values, period) {
  const changes = values.map((value, index) => index && finite(value) && finite(values[index - 1]) ? value - values[index - 1] : null);
  const gains = rma(changes.map((value) => finite(value) ? Math.max(value, 0) : null), period);
  const losses = rma(changes.map((value) => finite(value) ? Math.max(-value, 0) : null), period);
  return combine(gains, losses, (gain, loss) => gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
}

function rollingHighLow(bars, period) {
  return {
    high: rolling(bars.map((bar) => bar.high), period, (window) => Math.max(...window)),
    low: rolling(bars.map((bar) => bar.low), period, (window) => Math.min(...window)),
  };
}

function trueRange(bars) {
  return bars.map((bar, index) => {
    const previous = index ? bars[index - 1].close : bar.close;
    if (![bar.high, bar.low, previous].every(finite) || bar.high < bar.low) return null;
    return Math.max(bar.high - bar.low, Math.abs(bar.high - previous), Math.abs(bar.low - previous));
  });
}

export function averageTrueRange(bars, period) {
  return rma(trueRange(bars), period);
}

function channel(bars, period) {
  const bounds = rollingHighLow(bars, period);
  return { upper: bounds.high, middle: combine(bounds.high, bounds.low, (high, low) => (high + low) / 2), lower: bounds.low };
}

export function ichimoku(bars, conversion = 9, base = 26, span = 52, displacement = 26) {
  const midpoint = (period) => {
    const bounds = rollingHighLow(bars, period);
    return combine(bounds.high, bounds.low, (high, low) => (high + low) / 2);
  };
  const tenkan = midpoint(conversion);
  const kijun = midpoint(base);
  return {
    tenkan,
    kijun,
    senkouA: lag(combine(tenkan, kijun, (a, b) => (a + b) / 2), displacement),
    senkouB: lag(midpoint(span), displacement),
  };
}

export function parabolicSar(bars, step = 0.02, maximum = 0.2) {
  const result = nulls(bars.length);
  if (bars.length < 2 || !bars.slice(0, 2).every((bar) => [bar.high, bar.low, bar.close].every(finite))) return result;
  let rising = bars[1].close >= bars[0].close;
  let sar = rising ? Math.min(bars[0].low, bars[1].low) : Math.max(bars[0].high, bars[1].high);
  let extreme = rising ? Math.max(bars[0].high, bars[1].high) : Math.min(bars[0].low, bars[1].low);
  let acceleration = step;
  result[1] = sar;
  for (let index = 2; index < bars.length; index += 1) {
    const bar = bars[index], previous = bars[index - 1], before = bars[index - 2];
    if (![bar.high, bar.low, previous.high, previous.low, before.high, before.low].every(finite)) break;
    sar += acceleration * (extreme - sar);
    sar = rising ? Math.min(sar, previous.low, before.low) : Math.max(sar, previous.high, before.high);
    if (rising && bar.low < sar) {
      rising = false; sar = extreme; extreme = bar.low; acceleration = step;
    } else if (!rising && bar.high > sar) {
      rising = true; sar = extreme; extreme = bar.high; acceleration = step;
    } else if (rising && bar.high > extreme) {
      extreme = bar.high; acceleration = Math.min(maximum, acceleration + step);
    } else if (!rising && bar.low < extreme) {
      extreme = bar.low; acceleration = Math.min(maximum, acceleration + step);
    }
    result[index] = sar;
  }
  return result;
}

export function commodityChannelIndex(bars, period) {
  const typical = bars.map((bar) => [bar.high, bar.low, bar.close].every(finite) ? (bar.high + bar.low + bar.close) / 3 : null);
  return rolling(typical, period, (window) => {
    const average = mean(window);
    const deviation = mean(window.map((value) => Math.abs(value - average)));
    return deviation ? (window.at(-1) - average) / (0.015 * deviation) : NaN;
  });
}

export function keltnerChannel(bars, period, multiplier = 2) {
  const middle = exponentialMovingAverage(bars.map((bar) => bar.close), period);
  const atr = averageTrueRange(bars, period);
  return {
    middle,
    upper: combine(middle, atr, (value, range) => value + multiplier * range),
    lower: combine(middle, atr, (value, range) => value - multiplier * range),
  };
}

export function zScore(values, period) {
  return rolling(values, period, (window) => {
    const average = mean(window);
    const deviation = Math.sqrt(mean(window.map((value) => (value - average) ** 2)));
    return deviation ? (window.at(-1) - average) / deviation : NaN;
  });
}

export function pivotPoints(bars, method = "standard") {
  if (!["standard", "fibonacci", "camarilla"].includes(method)) throw new RangeError("Nieznana metoda punktów pivot.");
  const levels = { pivot: nulls(bars.length), r1: nulls(bars.length), s1: nulls(bars.length), r2: nulls(bars.length), s2: nulls(bars.length), r3: nulls(bars.length), s3: nulls(bars.length) };
  for (let index = 1; index < bars.length; index += 1) {
    const { high, low, close } = bars[index - 1];
    if (![high, low, close].every(finite) || high < low) continue;
    const pivot = (high + low + close) / 3;
    const range = high - low;
    levels.pivot[index] = pivot;
    if (method === "fibonacci") {
      levels.r1[index] = pivot + 0.382 * range; levels.s1[index] = pivot - 0.382 * range;
      levels.r2[index] = pivot + 0.618 * range; levels.s2[index] = pivot - 0.618 * range;
      levels.r3[index] = pivot + range; levels.s3[index] = pivot - range;
    } else if (method === "camarilla") {
      levels.r1[index] = close + 1.1 * range / 12; levels.s1[index] = close - 1.1 * range / 12;
      levels.r2[index] = close + 1.1 * range / 6; levels.s2[index] = close - 1.1 * range / 6;
      levels.r3[index] = close + 1.1 * range / 4; levels.s3[index] = close - 1.1 * range / 4;
    } else if (method === "standard") {
      levels.r1[index] = 2 * pivot - low; levels.s1[index] = 2 * pivot - high;
      levels.r2[index] = pivot + range; levels.s2[index] = pivot - range;
      levels.r3[index] = high + 2 * (pivot - low); levels.s3[index] = low - 2 * (high - pivot);
    }
  }
  return levels;
}

function lineResult(placement, values, names = {}) {
  const entries = Array.isArray(values) ? [["Wartość", values]] : Object.entries(values);
  return { placement, lines: entries.map(([name, data]) => ({ name: names[name] || name, values: data })) };
}

function volatilityBands(values, period, multiplier) {
  const middle = simpleMovingAverage(values, period);
  const deviation = rolling(values, period, (window) => {
    const average = mean(window);
    return Math.sqrt(mean(window.map((value) => (value - average) ** 2)));
  });
  return {
    middle,
    upper: combine(middle, deviation, (average, sd) => average + multiplier * sd),
    lower: combine(middle, deviation, (average, sd) => average - multiplier * sd),
  };
}

function directionalMovement(bars, period) {
  const plus = nulls(bars.length), minus = nulls(bars.length);
  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index], previous = bars[index - 1];
    if (![current.high, current.low, previous.high, previous.low].every(finite)) continue;
    const up = current.high - previous.high, down = previous.low - current.low;
    plus[index] = up > down && up > 0 ? up : 0;
    minus[index] = down > up && down > 0 ? down : 0;
  }
  const ranges = rma(trueRange(bars).map((value, index) => index ? value : null), period);
  const positive = combine(rma(plus, period), ranges, (value, range) => range ? 100 * value / range : 0);
  const negative = combine(rma(minus, period), ranges, (value, range) => range ? 100 * value / range : 0);
  const dx = combine(positive, negative, (a, b) => a + b ? 100 * Math.abs(a - b) / (a + b) : 0);
  return { ADX: rma(dx, period), "+DI": positive, "-DI": negative };
}

function regressionValues(values, period, squared = false) {
  return rolling(values, period, (window) => {
    const xMean = (period - 1) / 2, yMean = mean(window);
    let xy = 0, xx = 0, yy = 0;
    window.forEach((value, index) => {
      xy += (index - xMean) * (value - yMean);
      xx += (index - xMean) ** 2;
      yy += (value - yMean) ** 2;
    });
    return squared ? (yy ? xy * xy / (xx * yy) : NaN) : xy / xx;
  });
}

function stochasticValues(values, highs, lows, period) {
  const high = rolling(highs, period, (window) => Math.max(...window));
  const low = rolling(lows, period, (window) => Math.min(...window));
  return combine(values, high, low, (value, top, bottom) => top === bottom ? NaN : 100 * (value - bottom) / (top - bottom));
}

function flowLine(bars) {
  let sum = 0;
  return bars.map((bar) => {
    if (![bar.high, bar.low, bar.close, bar.volume].every(finite) || bar.volume < 0 || bar.high < bar.low) {
      sum = 0;
      return null;
    }
    sum += bar.high === bar.low ? 0 : (2 * bar.close - bar.high - bar.low) / (bar.high - bar.low) * bar.volume;
    return sum;
  });
}

function accumulated(values) {
  let sum = 0;
  return values.map((value) => {
    if (!finite(value)) { sum = 0; return null; }
    sum += value;
    return sum;
  });
}

function rateOfChange(values, period) {
  return combine(values, lag(values, period), (value, previous) => previous ? 100 * (value / previous - 1) : NaN);
}

function returns(values) {
  return values.map((value, index) => index && finite(value) && finite(values[index - 1]) && values[index - 1] > 0
    ? value / values[index - 1] - 1 : null);
}

function percentRank(values, period) {
  return values.map((value, index) => {
    const previous = values.slice(index - period, index);
    return finite(value) && previous.length === period && previous.every(finite)
      ? 100 * previous.filter((item) => item < value).length / period : null;
  });
}

function kaufman(values, period, fast, slow) {
  const result = nulls(values.length);
  for (let index = period - 1; index < values.length; index += 1) {
    const window = values.slice(index - period + 1, index + 1);
    if (!window.every(finite)) continue;
    if (!finite(result[index - 1])) { result[index] = mean(window); continue; }
    if (index < period || !finite(values[index - period])) continue;
    let volatility = 0;
    for (let i = index - period + 1; i <= index; i += 1) volatility += Math.abs(values[i] - values[i - 1]);
    const efficiency = volatility ? Math.abs(values[index] - values[index - period]) / volatility : 0;
    const smoothing = (efficiency * (2 / (fast + 1) - 2 / (slow + 1)) + 2 / (slow + 1)) ** 2;
    result[index] = result[index - 1] + smoothing * (values[index] - result[index - 1]);
  }
  return result;
}

function streaks(values) {
  let count = 0;
  return values.map((value, index) => {
    if (!finite(value)) { count = 0; return null; }
    if (!index || !finite(values[index - 1])) { count = 0; return 0; }
    const direction = Math.sign(value - values[index - 1]);
    count = direction === 0 ? 0 : Math.sign(count) === direction ? count + direction : direction;
    return count;
  });
}

function fisherTransform(bars, period) {
  const middle = bars.map((bar) => [bar.high, bar.low].every(finite) ? (bar.high + bar.low) / 2 : null);
  const top = rolling(middle, period, (window) => Math.max(...window));
  const bottom = rolling(middle, period, (window) => Math.min(...window));
  let previous = 0, fisher = 0;
  const values = middle.map((value, index) => {
    if (![value, top[index], bottom[index]].every(finite)) return null;
    const normalized = top[index] === bottom[index] ? 0 : 2 * ((value - bottom[index]) / (top[index] - bottom[index]) - 0.5);
    previous = Math.max(-0.999, Math.min(0.999, 0.33 * normalized + 0.67 * previous));
    fisher = 0.5 * Math.log((1 + previous) / (1 - previous)) + 0.5 * fisher;
    return fisher;
  });
  return { Fisher: values, Sygnał: lag(values, 1) };
}

function aroon(bars, period) {
  const high = bars.map((bar) => bar.high), low = bars.map((bar) => bar.low);
  const up = rolling(high, period + 1, (window) => {
    const peak = Math.max(...window);
    const last = window.lastIndexOf(peak);
    return 100 * last / period;
  });
  const down = rolling(low, period + 1, (window) => {
    const trough = Math.min(...window);
    const last = window.lastIndexOf(trough);
    return 100 * last / period;
  });
  return { Up: up, Down: down, Oscylator: combine(up, down, (a, b) => a - b) };
}

function vortex(bars, period) {
  const positive = nulls(bars.length), negative = nulls(bars.length);
  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index], previous = bars[index - 1];
    if (![current.high, current.low, previous.high, previous.low].every(finite)) continue;
    positive[index] = Math.abs(current.high - previous.low);
    negative[index] = Math.abs(current.low - previous.high);
  }
  const sum = (values) => rolling(values, period, (window) => window.reduce((a, b) => a + b, 0));
  const range = sum(trueRange(bars).map((value, index) => index ? value : null));
  return {
    "VI+": combine(sum(positive), range, (value, total) => total ? value / total : 0),
    "VI-": combine(sum(negative), range, (value, total) => total ? value / total : 0),
  };
}

export function calculateIndicator(id, bars, parameters = {}, context = {}) {
  if (!Array.isArray(bars)) throw new TypeError("Historia wskaźnika musi być tablicą.");
  const close = bars.map((bar) => bar.close);
  const high = bars.map((bar) => bar.high);
  const low = bars.map((bar) => bar.low);
  const open = bars.map((bar) => bar.open);
  const volume = bars.map((bar) => bar.volume);
  const p = (fallback) => periodValue(parameters, "period", fallback);
  const multiplier = (fallback) => scalarValue(parameters, "multiplier", fallback, 0.01, 20);
  const typical = combine(high, low, close, (h, l, c) => (h + l + c) / 3);
  const medianPrice = combine(high, low, (h, l) => (h + l) / 2);
  const change = combine(close, lag(close, 1), (current, previous) => current - previous);
  const panels = (values) => lineResult("panel", values);
  const overlays = (values) => lineResult("overlay", values);

  switch (id) {
    case "sma": return overlays(simpleMovingAverage(close, p(20)));
    case "ema": return overlays(exponentialMovingAverage(close, p(20)));
    case "wma": return overlays(weightedMovingAverage(close, p(20)));
    case "hma": return overlays(hullMovingAverage(close, p(20)));
    case "dema": {
      const first = exponentialMovingAverage(close, p(20)), second = exponentialMovingAverage(first, p(20));
      return overlays(combine(first, second, (a, b) => 2 * a - b));
    }
    case "tema": {
      const first = exponentialMovingAverage(close, p(20)), second = exponentialMovingAverage(first, p(20)), third = exponentialMovingAverage(second, p(20));
      return overlays(combine(first, second, third, (a, b, c) => 3 * a - 3 * b + c));
    }
    case "kama": return overlays(kaufman(close, p(10), periodValue(parameters, "fast", 2), periodValue(parameters, "slow", 30)));
    case "vwma": {
      const product = combine(close, volume, (price, amount) => amount >= 0 ? price * amount : NaN);
      const sums = (values) => rolling(values, p(20), (window) => window.reduce((a, b) => a + b, 0));
      return overlays(combine(sums(product), sums(volume), (amount, total) => total > 0 ? amount / total : NaN));
    }
    case "rma": return overlays(rma(close, p(14)));
    case "zlema": {
      const period = p(20), lagged = lag(close, Math.floor((period - 1) / 2));
      return overlays(exponentialMovingAverage(combine(close, lagged, (value, previous) => 2 * value - previous), period));
    }
    case "alma": {
      const period = p(20), offset = scalarValue(parameters, "offset", 0.85, 0, 1), sigma = scalarValue(parameters, "sigma", 6, 0.1, 50);
      const center = offset * (period - 1), width = period / sigma;
      const weights = Array.from({ length: period }, (_, i) => Math.exp(-((i - center) ** 2) / (2 * width ** 2)));
      const total = weights.reduce((a, b) => a + b, 0);
      return overlays(rolling(close, period, (window) => window.reduce((sum, value, i) => sum + value * weights[i], 0) / total));
    }
    case "t3": {
      const period = p(5), v = scalarValue(parameters, "factor", 0.7, 0, 1), averages = [close];
      for (let i = 0; i < 6; i += 1) averages.push(exponentialMovingAverage(averages.at(-1), period));
      return overlays(combine(averages[3], averages[4], averages[5], averages[6], (a, b, c, d) =>
        (1 + 3 * v + 3 * v ** 2 + v ** 3) * a + (-3 * v - 6 * v ** 2 - 3 * v ** 3) * b
        + (3 * v ** 2 + 3 * v ** 3) * c - v ** 3 * d));
    }
    case "ema-ribbon": {
      const periods = String(parameters.periods ?? "8,13,21,34,55").split(",").map((value) => Number(value.trim()));
      if (!periods.length || periods.length > 8 || periods.some((value) => !Number.isInteger(value) || value < 2 || value > 500)) {
        throw new RangeError("Podaj do ośmiu okresów EMA od 2 do 500.");
      }
      return overlays(Object.fromEntries([...new Set(periods)].map((period) => [`EMA ${period}`, exponentialMovingAverage(close, period)])));
    }
    case "supertrend": return overlays(supertrend(bars, p(10), multiplier(3)).map((item) => item?.value ?? null));
    case "parabolic-sar": {
      const step = scalarValue(parameters, "step", 0.02, 0.001, 0.2), maximum = scalarValue(parameters, "maximum", 0.2, 0.01, 1);
      if (step > maximum) throw new RangeError("Przyspieszenie nie może przekraczać maksimum.");
      return overlays(parabolicSar(bars, step, maximum));
    }
    case "ichimoku": return overlays(ichimoku(bars,
      periodValue(parameters, "conversion", 9), periodValue(parameters, "base", 26),
      periodValue(parameters, "span", 52), periodValue(parameters, "displacement", 26, 1)));
    case "rsi": return panels(rsiValues(close, p(14)));
    case "rsi-2": return panels(rsiValues(close, p(2)));
    case "connors-rsi": return panels(combine(rsiValues(close, 3), rsiValues(streaks(close), 2), percentRank(rateOfChange(close, 1), p(100)), (a, b, c) => (a + b + c) / 3));
    case "stochastic": {
      const k = stochasticValues(close, high, low, p(14));
      return panels({ "%K": k, "%D": simpleMovingAverage(k, periodValue(parameters, "smooth", 3)) });
    }
    case "stochastic-rsi": {
      const values = rsiValues(close, p(14));
      const raw = stochasticValues(values, values, values, periodValue(parameters, "stochPeriod", 14));
      const k = simpleMovingAverage(raw, periodValue(parameters, "smooth", 3));
      return panels({ "%K": k, "%D": simpleMovingAverage(k, 3) });
    }
    case "macd":
    case "ppo": {
      const fast = periodValue(parameters, "fast", 12), slow = periodValue(parameters, "slow", 26), signal = periodValue(parameters, "signal", 9);
      if (fast >= slow) throw new RangeError("Okres szybki musi być krótszy od wolnego.");
      const first = exponentialMovingAverage(close, fast), second = exponentialMovingAverage(close, slow);
      const values = combine(first, second, (a, b) => id === "ppo" ? (b ? 100 * (a - b) / b : NaN) : a - b);
      const signalValues = exponentialMovingAverage(values, signal);
      return panels({ [id.toUpperCase()]: values, Sygnał: signalValues, Histogram: combine(values, signalValues, (a, b) => a - b) });
    }
    case "cci": return panels(commodityChannelIndex(bars, p(20)));
    case "williams-r": {
      const bounds = rollingHighLow(bars, p(14));
      return panels(combine(close, bounds.high, bounds.low, (value, top, bottom) => top === bottom ? NaN : -100 * (top - value) / (top - bottom)));
    }
    case "roc": return panels(rateOfChange(close, p(12)));
    case "momentum": return panels(combine(close, lag(close, p(10)), (value, previous) => value - previous));
    case "cmo": {
      const gains = change.map((value) => finite(value) ? Math.max(value, 0) : null);
      const losses = change.map((value) => finite(value) ? Math.max(-value, 0) : null);
      const sums = (values) => rolling(values, p(14), (window) => window.reduce((a, b) => a + b, 0));
      return panels(combine(sums(gains), sums(losses), (a, b) => a + b ? 100 * (a - b) / (a + b) : 0));
    }
    case "trix": {
      const period = p(15), a = exponentialMovingAverage(close, period), b = exponentialMovingAverage(a, period), c = exponentialMovingAverage(b, period);
      return panels(rateOfChange(c, 1));
    }
    case "tsi": {
      const slow = periodValue(parameters, "slow", 25), fast = periodValue(parameters, "fast", 13);
      const smooth = (values) => exponentialMovingAverage(exponentialMovingAverage(values, slow), fast);
      const absolute = change.map((value) => finite(value) ? Math.abs(value) : null);
      return panels(combine(smooth(change), smooth(absolute), (a, b) => b ? 100 * a / b : 0));
    }
    case "ultimate": {
      const previous = lag(close, 1);
      const buying = combine(close, low, previous, (c, l, prev) => c - Math.min(l, prev));
      const ranges = combine(high, low, previous, (h, l, prev) => Math.max(h, prev) - Math.min(l, prev));
      const ratio = (period) => combine(simpleMovingAverage(buying, period), simpleMovingAverage(ranges, period), (a, b) => b ? a / b : NaN);
      const short = periodValue(parameters, "short", 7), middle = periodValue(parameters, "middle", 14), long = periodValue(parameters, "long", 28);
      if (!(short < middle && middle < long)) throw new RangeError("Okna oscylatora muszą rosnąć.");
      return panels(combine(ratio(short), ratio(middle), ratio(long), (a, b, c) => 100 * (4 * a + 2 * b + c) / 7));
    }
    case "awesome": {
      const fast = periodValue(parameters, "fast", 5), slow = periodValue(parameters, "slow", 34);
      if (fast >= slow) throw new RangeError("Okres szybki musi być krótszy od wolnego.");
      return panels(combine(simpleMovingAverage(medianPrice, fast), simpleMovingAverage(medianPrice, slow), (a, b) => a - b));
    }
    case "kst": {
      const terms = [[10, 10], [15, 10], [20, 10], [30, 15]].map(([period, smooth]) => simpleMovingAverage(rateOfChange(close, period), smooth));
      const values = combine(...terms, (a, b, c, d) => a + 2 * b + 3 * c + 4 * d);
      return panels({ KST: values, Sygnał: simpleMovingAverage(values, periodValue(parameters, "signal", 9)) });
    }
    case "fisher": return panels(fisherTransform(bars, p(10)));
    case "dpo": {
      const period = p(20);
      return panels(combine(lag(close, Math.floor(period / 2) + 1), simpleMovingAverage(close, period), (price, average) => price - average));
    }
    case "bop": return panels(combine(open, high, low, close, (o, h, l, c) => h === l ? 0 : (c - o) / (h - l)));
    case "elder-impulse": {
      const average = exponentialMovingAverage(close, p(13));
      const macd = combine(exponentialMovingAverage(close, 12), exponentialMovingAverage(close, 26), (a, b) => a - b);
      const histogram = combine(macd, exponentialMovingAverage(macd, 9), (a, b) => a - b);
      return panels(combine(average, lag(average, 1), histogram, lag(histogram, 1), (a, previous, hist, previousHist) =>
        a > previous && hist > previousHist ? 1 : a < previous && hist < previousHist ? -1 : 0));
    }
    case "adx": return panels(directionalMovement(bars, p(14)));
    case "aroon": return panels(aroon(bars, p(25)));
    case "vortex": return panels(vortex(bars, p(14)));
    case "regression-slope": return panels(regressionValues(close, p(20)));
    case "regression-r2": return panels(regressionValues(close, p(20), true));
    case "mass-index": {
      const spread = combine(high, low, (h, l) => h - l), first = exponentialMovingAverage(spread, 9), second = exponentialMovingAverage(first, 9);
      const ratio = combine(first, second, (a, b) => b ? a / b : 0);
      return panels(rolling(ratio, p(25), (window) => window.reduce((a, b) => a + b, 0)));
    }
    case "bollinger": return overlays(volatilityBands(close, p(20), multiplier(2)));
    case "bollinger-width":
    case "bollinger-percent": {
      const bands = volatilityBands(close, p(20), multiplier(2));
      return panels(id === "bollinger-width"
        ? combine(bands.upper, bands.lower, bands.middle, (u, l, m) => m ? 100 * (u - l) / m : NaN)
        : combine(close, bands.upper, bands.lower, (value, u, l) => u !== l ? (value - l) / (u - l) : NaN));
    }
    case "keltner": return overlays(keltnerChannel(bars, p(20), multiplier(2)));
    case "donchian": return overlays(channel(bars, p(20)));
    case "starc": {
      const middle = simpleMovingAverage(close, p(20)), atr = averageTrueRange(bars, p(20)), factor = multiplier(1.33);
      return overlays({ middle, upper: combine(middle, atr, (a, b) => a + factor * b), lower: combine(middle, atr, (a, b) => a - factor * b) });
    }
    case "envelopes": {
      const middle = simpleMovingAverage(close, p(20)), factor = scalarValue(parameters, "percent", 2.5, 0.01, 100) / 100;
      return overlays({ middle, upper: middle.map((value) => finite(value) ? value * (1 + factor) : null), lower: middle.map((value) => finite(value) ? value * (1 - factor) : null) });
    }
    case "atr": return panels(averageTrueRange(bars, p(14)));
    case "natr": return panels(combine(averageTrueRange(bars, p(14)), close, (value, price) => price ? 100 * value / price : NaN));
    case "true-range": return panels(trueRange(bars));
    case "chaikin-volatility": {
      const range = exponentialMovingAverage(combine(high, low, (h, l) => h - l), p(10));
      return panels(rateOfChange(range, periodValue(parameters, "changePeriod", 10)));
    }
    case "historical-volatility": {
      const logReturns = combine(close, lag(close, 1), (a, b) => a > 0 && b > 0 ? Math.log(a / b) : NaN);
      const hv = (period) => rolling(logReturns, period, (window) => {
        const average = mean(window);
        return Math.sqrt(mean(window.map((value) => (value - average) ** 2)) * 252) * 100;
      });
      return panels({ "HV 20": hv(p(20)), "HV 60": hv(periodValue(parameters, "longPeriod", 60)) });
    }
    case "ulcer-index": {
      const peak = rolling(close, p(14), (window) => Math.max(...window));
      const drawdown = combine(close, peak, (price, max) => max ? 100 * (price / max - 1) : NaN);
      return panels(rolling(drawdown, p(14), (window) => Math.sqrt(mean(window.map((value) => value ** 2)))));
    }
    case "chandelier": {
      const bounds = rollingHighLow(bars, p(22)), atr = averageTrueRange(bars, p(22)), factor = multiplier(3);
      return overlays({ Long: combine(bounds.high, atr, (a, b) => a - factor * b), Short: combine(bounds.low, atr, (a, b) => a + factor * b) });
    }
    case "volume": return panels({ Wolumen: volume });
    case "relative-volume": {
      const average = simpleMovingAverage(volume, p(20));
      return panels({ "Średnia wolumenu": average, RelVol: combine(volume, average, (a, b) => b > 0 ? a / b : NaN) });
    }
    case "vwap-week": return overlays(anchoredVwap(bars, "week"));
    case "vwap-month": return overlays(anchoredVwap(bars, "month"));
    case "vwap-swing": return overlays(anchoredVwap(bars, "swing"));
    case "volume-profile": {
      const profile = volumeProfile(bars, periodValue(parameters, "bins", 24, 8, 80), scalarValue(parameters, "valueArea", 0.7, 0.5, 0.9));
      return { placement: "overlay", lines: [], levels: profile ? [
        { name: "POC", value: profile.poc }, { name: "VAH", value: profile.vah }, { name: "VAL", value: profile.val },
      ] : [] };
    }
    case "delta-cvd": {
      const delta = bars.map((bar) => [bar.high, bar.low, bar.close, bar.volume].every(finite) && bar.volume >= 0 && bar.high >= bar.low
        ? bar.high === bar.low ? 0 : bar.volume * (2 * bar.close - bar.high - bar.low) / (bar.high - bar.low) : null);
      return panels({ "Delta EOD": delta, CVD: accumulated(delta) });
    }
    case "obv": return panels(onBalanceVolume(bars));
    case "mfi": return panels(moneyFlowIndex(bars, p(14)));
    case "cmf": return panels(chaikinMoneyFlow(bars, p(20)));
    case "ad-line": return panels(flowLine(bars));
    case "chaikin-oscillator": {
      const flow = flowLine(bars);
      return panels(combine(exponentialMovingAverage(flow, 3), exponentialMovingAverage(flow, 10), (a, b) => a - b));
    }
    case "vpt": return panels(accumulated(combine(volume, returns(close), (amount, changeValue) => amount >= 0 ? amount * changeValue : NaN)));
    case "force-index": return panels(exponentialMovingAverage(combine(change, volume, (delta, amount) => amount >= 0 ? delta * amount : NaN), p(13)));
    case "emv": {
      const distance = combine(medianPrice, lag(medianPrice, 1), (a, b) => a - b);
      const values = combine(distance, high, low, volume, (move, h, l, amount) => amount > 0 ? move * (h - l) / amount * 1000000 : NaN);
      return panels(simpleMovingAverage(values, p(14)));
    }
    case "pvo": {
      const fast = periodValue(parameters, "fast", 12), slow = periodValue(parameters, "slow", 26), signal = periodValue(parameters, "signal", 9);
      if (fast >= slow) throw new RangeError("Okres szybki musi być krótszy od wolnego.");
      const values = combine(exponentialMovingAverage(volume, fast), exponentialMovingAverage(volume, slow), (a, b) => b ? 100 * (a - b) / b : NaN);
      return panels({ PVO: values, Sygnał: exponentialMovingAverage(values, signal) });
    }
    default: return calculateStructuralIndicator(id, bars, parameters, context);
  }
}

function markerResult(markers, extra = {}) {
  return { placement: "overlay", lines: [], markers, ...extra };
}

function fibLevels(bars, ratios, period) {
  const recent = bars.slice(-period);
  const pivots = findPivots(recent, { k: 3 });
  const points = [...pivots.highs.map((point) => ({ ...point, type: "high" })), ...pivots.lows.map((point) => ({ ...point, type: "low" }))]
    .sort((a, b) => a.index - b.index);
  const last = points.at(-1), first = last && [...points].reverse().find((point) => point.type !== last.type && point.index < last.index);
  if (!first || !last) return [];
  return ratios.map((ratio) => ({ name: `Fib ${(ratio * 100).toFixed(1)}%`, value: last.price + (first.price - last.price) * ratio }));
}

function fairValueGaps(bars) {
  const zones = [];
  for (let index = 2; index < bars.length; index += 1) {
    const first = bars[index - 2], last = bars[index];
    if (![first.high, first.low, last.high, last.low].every(finite)) continue;
    const up = last.low > first.high;
    const down = last.high < first.low;
    if (!up && !down) continue;
    const upper = up ? last.low : first.low, lower = up ? first.high : last.high;
    let end = bars.length - 1;
    for (let i = index + 1; i < bars.length; i += 1) {
      if (up ? bars[i].low <= lower : bars[i].high >= upper) { end = i; break; }
    }
    zones.push({ start: index, end, upper, lower, direction: up ? "up" : "down", label: "FVG" });
  }
  return zones.slice(-20);
}

function orderBlocks(bars, radius, lookback) {
  const events = marketStructure(bars, radius).events;
  const zones = [];
  for (const event of events) {
    const up = event.direction > 0;
    for (let index = event.index - 1; index >= Math.max(0, event.index - lookback); index -= 1) {
      const bar = bars[index];
      if (![bar.open, bar.close, bar.high, bar.low].every(finite)) continue;
      if (up ? bar.close < bar.open : bar.close > bar.open) {
        zones.push({ start: index, end: Math.min(bars.length - 1, event.index + lookback), upper: bar.high, lower: bar.low, direction: up ? "up" : "down", label: "Order Block" });
        break;
      }
    }
  }
  return zones.slice(-20);
}

function doubleTop(bars, radius, tolerance) {
  const highs = findPivots(bars, { k: radius }).highs;
  const [first, second] = highs.slice(-2);
  if (!first || !second || second.index - first.index < radius * 2 || first.price <= 0
      || Math.abs(second.price / first.price - 1) > tolerance) return null;
  const between = bars.slice(first.index + 1, second.index);
  if (!between.length) return null;
  const neckline = Math.min(...between.map((bar) => bar.low));
  if (!(neckline < Math.min(first.price, second.price))) return null;
  const breakoutIndex = bars.findIndex((bar, index) => index > second.index + radius && bar.close < neckline);
  return { first, second, neckline, breakoutIndex };
}

function candlePatternMarkers(bars, reversal) {
  const matches = detectCandlestickPatterns(bars).filter((item) => reversal
    ? /Młot|Wisielec|gwiazda|Objęcie/i.test(item.name)
    : /Marubozu|Inside|Outside|Doji/i.test(item.name));
  for (let index = 2; index < bars.length; index += 1) {
    const [a, b, c] = bars.slice(index - 2, index + 1);
    if (![a.open, a.close, a.high, a.low, b.open, b.close, b.high, b.low, c.open, c.close, c.high, c.low].every(finite)) continue;
    if (reversal && b.high > b.low && Math.abs(b.close - b.open) <= (b.high - b.low) * 0.1) {
      if (a.close < a.open && b.high < a.low && c.low > b.high && c.close > c.open) matches.push({ index, name: "Abandoned Baby · wzrostowa", direction: "up" });
      if (a.close > a.open && b.low > a.high && c.high < b.low && c.close < c.open) matches.push({ index, name: "Abandoned Baby · spadkowa", direction: "down" });
    }
    if (reversal) {
      const body = Math.abs(c.close - c.open), upper = c.high - Math.max(c.open, c.close), lower = Math.min(c.open, c.close) - c.low;
      if (body > 0 && (lower >= body * 2.5 || upper >= body * 2.5)) {
        matches.push({ index, name: "Pin Bar", direction: lower > upper ? "up" : "down" });
      }
      const middleBody = Math.abs(b.close - b.open), firstBody = Math.abs(a.close - a.open);
      if (firstBody > 0 && middleBody <= firstBody * 0.4) {
        if (a.close < a.open && c.close > c.open && c.close > (a.open + a.close) / 2) matches.push({ index, name: "Gwiazda poranna", direction: "up" });
        if (a.close > a.open && c.close < c.open && c.close < (a.open + a.close) / 2) matches.push({ index, name: "Gwiazda wieczorna", direction: "down" });
      }
    }
    if (!reversal) {
      const rising = [a, b, c].every((bar) => bar.close > bar.open)
        && a.close < b.close && b.close < c.close && b.open >= a.open && b.open <= a.close && c.open >= b.open && c.open <= b.close;
      const falling = [a, b, c].every((bar) => bar.close < bar.open)
        && a.close > b.close && b.close > c.close && b.open <= a.open && b.open >= a.close && c.open <= b.open && c.open >= b.close;
      if (rising || falling) matches.push({ index, name: rising ? "Trzej Żołnierze" : "Trzy Kruki", direction: rising ? "up" : "down" });
    }
  }
  return matches.slice(-60).map((item) => ({ index: item.index, text: item.name, direction: item.direction }));
}

function relativeToBenchmark(bars, benchmarkBars) {
  const benchmark = new Map((benchmarkBars || []).map((bar) => [bar.time, bar.close]));
  let base = null;
  return bars.map((bar) => {
    const other = benchmark.get(bar.time);
    if (!(bar.close > 0) || !(other > 0)) return null;
    const ratio = bar.close / other;
    if (base === null) base = ratio;
    return 100 * ratio / base;
  });
}

function rollingBeta(bars, benchmarkBars, period) {
  const benchmark = new Map((benchmarkBars || []).map((bar) => [bar.time, bar.close]));
  const aligned = bars.map((bar) => benchmark.get(bar.time) ?? null);
  const ownReturns = returns(bars.map((bar) => bar.close)), benchmarkReturns = returns(aligned);
  return bars.map((_, index) => {
    if (index < period) return null;
    const own = ownReturns.slice(index - period + 1, index + 1);
    const other = benchmarkReturns.slice(index - period + 1, index + 1);
    if (!own.every(finite) || !other.every(finite)) return null;
    const ownMean = mean(own), otherMean = mean(other);
    const covariance = own.reduce((sum, value, i) => sum + (value - ownMean) * (other[i] - otherMean), 0);
    const variance = other.reduce((sum, value) => sum + (value - otherMean) ** 2, 0);
    return variance ? covariance / variance : null;
  });
}

function calculateStructuralIndicator(id, bars, parameters, context) {
  const period = (fallback) => periodValue(parameters, "period", fallback);
  const close = bars.map((bar) => bar.close);
  const structure = () => marketStructure(bars, periodValue(parameters, "radius", 3, 1, 12));
  const markers = (events) => events.map((item) => ({
    index: item.index, text: item.type || item.label || id, direction: item.direction === -1 || item.direction === "down" ? "down" : "up",
  }));
  switch (id) {
    case "sensitivity-3d":
    case "volume-surface-3d":
    case "momentum-terrain-3d":
    case "arima-fan":
    case "monthly-heatmap":
    case "pattern-match":
    case "correlation-heatmap":
    case "market-cloud-3d":
      return { placement: "view", view: id, lines: [] };
    case "zscore": return lineResult("panel", zScore(close, period(20)));
    case "relative-strength": return lineResult("panel", relativeToBenchmark(bars, context.benchmarkBars));
    case "rolling-beta": return lineResult("panel", rollingBeta(bars, context.benchmarkBars, period(60)));
    case "range-52w": {
      const n = period(252);
      const highs = bars.map((bar) => finite(bar.high) ? bar.high : bar.close);
      const lows = bars.map((bar) => finite(bar.low) ? bar.low : bar.close);
      const top = rolling(highs, n, (window) => Math.max(...window)), bottom = rolling(lows, n, (window) => Math.min(...window));
      return lineResult("panel", {
        "Od maksimum %": combine(close, top, (value, peak) => peak ? 100 * (value / peak - 1) : NaN),
        "Od minimum %": combine(close, bottom, (value, trough) => trough ? 100 * (value / trough - 1) : NaN),
      });
    }
    case "drawdown": {
      let peak = null;
      return lineResult("panel", close.map((value) => {
        if (!finite(value) || value <= 0) { peak = null; return null; }
        peak = peak === null ? value : Math.max(peak, value);
        return 100 * (value / peak - 1);
      }));
    }
    default: break;
  }
  if (!bars.every((bar) => [bar.open, bar.high, bar.low, bar.close].every(finite))) {
    return markerResult([], { reason: "Analiza wymaga pełnych danych OHLC." });
  }
  switch (id) {
    case "swings": return markerResult(structure().swings.slice(-60).map((item) => ({
      index: item.index, text: item.type, direction: item.type.endsWith("H") ? "down" : "up",
    })));
    case "bos-choch": return markerResult(markers(structure().events.slice(-60)));
    case "strong-high-low": {
      const result = structure(), found = [];
      for (const event of result.events) {
        const point = [...result.swings].reverse().find((swing) => swing.confirmedAt <= event.index
          && (event.direction > 0 ? ["L", "HL", "LL"].includes(swing.type) : ["H", "HH", "LH"].includes(swing.type)));
        if (point) found.push({ index: point.index, text: event.direction > 0 ? "Strong Low" : "Strong High", direction: event.direction > 0 ? "up" : "down" });
      }
      return markerResult(found.slice(-60));
    }
    case "equal-high-low": {
      const radius = periodValue(parameters, "radius", 3, 1, 12), tolerance = scalarValue(parameters, "tolerance", 0.2, 0.01, 10) / 100;
      const pivots = findPivots(bars, { k: radius }), found = [];
      for (const [points, type] of [[pivots.highs, "EQH"], [pivots.lows, "EQL"]]) {
        points.forEach((point, index) => {
          const previous = points[index - 1];
          if (previous && previous.price > 0 && Math.abs(point.price / previous.price - 1) <= tolerance) {
            found.push({ index: point.index, text: type, direction: type === "EQH" ? "down" : "up" });
          }
        });
      }
      return markerResult(found.slice(-60));
    }
    case "fvg": return markerResult([], { zones: fairValueGaps(bars) });
    case "order-blocks": return markerResult([], { zones: orderBlocks(bars, periodValue(parameters, "radius", 3, 1, 12), period(10)) });
    case "support-resistance": {
      const zones = findSupportResistance(bars, { lookback: period(180) });
      return markerResult([], { levels: [...zones.supports.map((zone) => ({ name: "Wsparcie", value: zone.mid })), ...zones.resistances.map((zone) => ({ name: "Opór", value: zone.mid }))] });
    }
    case "liquidity-sweep": return markerResult(detectMarketStructure(bars).events.filter((item) => item.type === "Fakeout / Sweep").slice(-60).map((item) => ({ index: item.index, text: item.type, direction: item.direction })));
    case "fib-quarters": return markerResult([], { levels: fibLevels(bars, [0, 0.25, 0.5, 0.75, 1], period(120)) });
    case "auto-fibonacci": return markerResult([], { levels: fibLevels(bars, [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], period(120)) });
    case "pivot-points": return lineResult("overlay", pivotPoints(bars, parameters.method || "standard"));
    case "wyckoff-churn": return markerResult(wyckoffChurn(bars, { window: period(60) }).slice(-60).map((item) => ({ index: item.index, text: "Churn", direction: "down" })));
    case "breakdown-replay": return markerResult(markers(breakdownReplay(bars).events.slice(-60)));
    case "momentum-thrust": return markerResult(momentumThrust(bars, { period: period(14) }).slice(-60).map((item) => ({ index: item.index, text: "Thrust", direction: "up" })));
    case "volatility-breakout": {
      const n = period(10), factor = scalarValue(parameters, "multiplier", 0.5, 0.1, 10), found = [];
      bars.forEach((bar, index) => {
        if (index < n) return;
        const previous = bars[index - 1];
        const stretch = mean(bars.slice(index - n, index).map((item) => Math.min(item.high - item.open, item.open - item.low)));
        const williams = factor * (previous.high - previous.low);
        if (bar.high >= bar.open + stretch) found.push({ index, text: "Crabel ↑", direction: "up" });
        if (bar.low <= bar.open - stretch) found.push({ index, text: "Crabel ↓", direction: "down" });
        if (bar.high >= bar.open + williams) found.push({ index, text: "Williams ↑", direction: "up" });
        if (bar.low <= bar.open - williams) found.push({ index, text: "Williams ↓", direction: "down" });
      });
      return markerResult(found.slice(-60));
    }
    case "dead-cat-bounce": {
      const found = [];
      for (let index = 25; index < bars.length; index += 1) {
        const start = bars[index - 25].close, trough = bars[index - 5].close, current = bars[index].close;
        if (start > 0 && trough > 0 && trough / start - 1 <= -0.2 && current / trough - 1 >= 0.05) {
          found.push({ index, text: "Odbicie po spadku", direction: "up" });
        }
      }
      return markerResult(found.slice(-60));
    }
    case "triangles-channels": {
      const result = detectPricePattern(bars, { lookback: period(120), k: 3 });
      const segments = result.pattern ? [
        { name: "Opór", start: result.resistance.start, end: result.resistance.end },
        { name: "Wsparcie", start: result.support.start, end: result.support.end },
      ] : [];
      return markerResult(result.pattern ? [{ index: bars.length - 1, text: result.pattern, direction: "up" }] : [], { reason: result.reason, segments });
    }
    case "double-top-bottom": {
      const radius = periodValue(parameters, "radius", 3, 1, 12);
      const bottom = detectDoubleBottom(bars, { k: radius });
      const top = doubleTop(bars, radius, 0.03);
      const found = [];
      if (bottom) found.push({ index: bottom.breakoutIndex >= 0 ? bottom.breakoutIndex : bottom.second.index, text: `Podwójne dno · ${bottom.status}`, direction: "up" });
      if (top) found.push({ index: top.breakoutIndex >= 0 ? top.breakoutIndex : top.second.index, text: `Podwójny szczyt · ${top.breakoutIndex >= 0 ? "wybicie" : "bez wybicia"}`, direction: "down" });
      return markerResult(found, { levels: [
        ...(bottom ? [{ name: "Linia szyi · dno", value: bottom.neckline }] : []),
        ...(top ? [{ name: "Linia szyi · szczyt", value: top.neckline }] : []),
      ] });
    }
    case "candles-reversal": return markerResult(candlePatternMarkers(bars, true));
    case "candles-continuation": return markerResult(candlePatternMarkers(bars, false));
    case "pin-bar": return markerResult(candlePatternMarkers(bars, true).filter((item) => item.text === "Pin Bar"));
    case "abandoned-baby": return markerResult(candlePatternMarkers(bars, true).filter((item) => item.text.startsWith("Abandoned Baby")));
    default: throw new RangeError(`Nieznany wskaźnik: ${id}`);
  }
}
