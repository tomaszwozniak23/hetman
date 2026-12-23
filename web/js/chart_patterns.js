const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

export function ema(values, period) {
  const result = Array(values.length).fill(null);
  if (!values.length) return result;
  const alpha = 2 / (period + 1);
  let average = values[0];
  result[0] = average;
  for (let index = 1; index < values.length; index += 1) {
    average = values[index] * alpha + average * (1 - alpha);
    result[index] = average;
  }
  return result;
}

export function sma(values, period) {
  let total = 0;
  let missing = 0;
  return values.map((value, index) => {
    if (finite(value)) total += Number(value);
    else missing += 1;
    if (index >= period) {
      if (finite(values[index - period])) total -= Number(values[index - period]);
      else missing -= 1;
    }
    return index >= period - 1 && missing === 0 ? total / period : null;
  });
}

export function rsi(values, period = 14) {
  const result = Array(values.length).fill(null);
  if (values.length <= period) return result;
  let gain = 0;
  let loss = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = values[index] - values[index - 1];
    gain += Math.max(change, 0);
    loss += Math.max(-change, 0);
  }
  gain /= period;
  loss /= period;
  result[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index] - values[index - 1];
    gain = (gain * (period - 1) + Math.max(change, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
    result[index] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return result;
}

export function evaluateCustomFormula(bars, expression) {
  if (typeof expression !== "string" || expression.length > 200) throw new Error("Nieprawidłowa długość wzoru.");
  const text = expression.toUpperCase().replace(/\s+/g, "");
  const tokens = text.match(/[A-Z_]+|\d+(?:\.\d+)?|[()+*/-]/g) || [];
  if (!tokens.length || tokens.join("") !== text) throw new Error("Nieobsługiwany znak we wzorze.");
  const closes = bars.map((bar) => bar.close);
  const volumes = bars.map((bar) => bar.volume);
  let position = 0;
  const primary = () => {
    const token = tokens[position++];
    if (token === "(") {
      const value = sum();
      if (tokens[position++] !== ")") throw new Error("Brak nawiasu zamykającego.");
      return value;
    }
    if (/^\d+(?:\.\d+)?$/.test(token || "")) return bars.map(() => Number(token));
    if (token === "CLOSE") return closes;
    if (token === "VOLUME") return volumes;
    if (["EMA", "SMA", "RSI", "SMA_VOL"].includes(token)) {
      if (tokens[position++] !== "(") throw new Error(`Oczekiwano okresu dla ${token}.`);
      const period = Number(tokens[position++]);
      if (!Number.isInteger(period) || period < 2 || period > 500 || tokens[position++] !== ")") throw new Error("Okres musi być liczbą całkowitą od 2 do 500.");
      if (token === "EMA") return ema(closes, period);
      if (token === "SMA") return sma(closes, period);
      if (token === "RSI") return rsi(closes, period);
      return sma(volumes, period);
    }
    throw new Error(`Nieobsługiwany element wzoru: ${token || "koniec"}.`);
  };
  const combine = (left, right, operator) => left.map((value, i) => {
    const other = right[i];
    if (!finite(value) || !finite(other) || (operator === "/" && Number(other) === 0)) return null;
    const a = Number(value), b = Number(other);
    const result = operator === "+" ? a + b : operator === "-" ? a - b : operator === "*" ? a * b : a / b;
    return Number.isFinite(result) ? result : null;
  });
  const product = () => {
    let value = primary();
    while (tokens[position] === "*" || tokens[position] === "/") {
      const operator = tokens[position++];
      value = combine(value, primary(), operator);
    }
    return value;
  };
  const sum = () => {
    let value = product();
    while (tokens[position] === "+" || tokens[position] === "-") {
      const operator = tokens[position++];
      value = combine(value, product(), operator);
    }
    return value;
  };
  const result = sum();
  if (position !== tokens.length) throw new Error("Nieoczekiwany element po końcu wzoru.");
  return result;
}

export function findPivots(bars, { k = 3, startIndex = 0 } = {}) {
  const radius = Math.max(1, Math.floor(k));
  const highs = [];
  const lows = [];
  for (let index = Math.max(radius, startIndex); index < bars.length - radius; index += 1) {
    if (!finite(bars[index].high) || !finite(bars[index].low)) continue;
    const high = Number(bars[index].high);
    const low = Number(bars[index].low);
    const neighbors = bars.slice(index - radius, index + radius + 1);
    if (neighbors.some((bar) => !finite(bar.high) || !finite(bar.low))) continue;
    const maxHigh = Math.max(...neighbors.map((bar) => Number(bar.high)));
    const minLow = Math.min(...neighbors.map((bar) => Number(bar.low)));
    const highMatches = neighbors.filter((bar) => Number(bar.high) === maxHigh).length;
    const lowMatches = neighbors.filter((bar) => Number(bar.low) === minLow).length;
    if (high === maxHigh && highMatches === 1) highs.push({ index, price: high });
    if (low === minLow && lowMatches === 1) lows.push({ index, price: low });
  }
  return { highs, lows };
}

export function detectMarketStructure(bars, { k = 3, volumeMultiplier = 1.5 } = {}) {
  if (!Array.isArray(bars)) return { swings: [], events: [] };
  const radius = Math.max(1, Math.floor(k));
  const pivots = findPivots(bars, { k: radius });
  const swings = [];
  for (const [points, high] of [[pivots.highs, true], [pivots.lows, false]]) {
    points.forEach((point, index) => {
      if (!index || point.price === points[index - 1].price) return;
      const higher = point.price > points[index - 1].price;
      swings.push({ ...point, type: high ? (higher ? "HH" : "LH") : (higher ? "HL" : "LL"), confirmedAt: point.index + radius });
    });
  }
  swings.sort((a, b) => a.index - b.index);
  const events = [];
  let high = null;
  let low = null;
  let highBroken = false;
  let lowBroken = false;
  let trend = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const newHigh = pivots.highs.find((point) => point.index + radius === i);
    const newLow = pivots.lows.find((point) => point.index + radius === i);
    if (newHigh) { high = newHigh.price; highBroken = false; }
    if (newLow) { low = newLow.price; lowBroken = false; }
    const bar = bars[i];
    if (!finite(bar.close) || !finite(bar.high) || !finite(bar.low)) continue;
    const close = Number(bar.close);
    const priorVolumes = bars.slice(Math.max(0, i - 20), i).map((item) => item.volume).filter((value) => finite(value) && Number(value) > 0).map(Number);
    const average = priorVolumes.length >= 5 ? priorVolumes.reduce((a, b) => a + b, 0) / priorVolumes.length : null;
    const elevated = average !== null && finite(bar.volume) && Number(bar.volume) >= average * volumeMultiplier;
    if (high !== null && !highBroken && close > high) {
      events.push({ index: i, price: high, type: "Break Resistance", direction: "up" }, { index: i, price: high, type: trend < 0 ? "CHoCH" : "BOS", direction: "up" });
      highBroken = true;
      trend = 1;
    } else if (high !== null && !highBroken && Number(bar.high) > high && close < high && elevated) {
      events.push({ index: i, price: high, type: "Fakeout / Sweep", direction: "down" });
    }
    if (low !== null && !lowBroken && close < low) {
      events.push({ index: i, price: low, type: "Break Below Support", direction: "down" }, { index: i, price: low, type: trend > 0 ? "CHoCH" : "BOS", direction: "down" });
      lowBroken = true;
      trend = -1;
    } else if (low !== null && !lowBroken && Number(bar.low) < low && close > low && elevated) {
      events.push({ index: i, price: low, type: "Fakeout / Sweep", direction: "up" });
    }
    if (low !== null && lowBroken && close > low) {
      events.push({ index: i, price: low, type: "Reclaim", direction: "up" });
      lowBroken = false;
    }
    if (high !== null && highBroken && close < high) {
      events.push({ index: i, price: high, type: "Reclaim", direction: "down" });
      highBroken = false;
    }
  }
  return { swings, events, priorHigh: pivots.highs.at(-1)?.price ?? null, priorLow: pivots.lows.at(-1)?.price ?? null };
}

export function detectDoubleBottom(bars, { k = 3, tolerance = 0.03 } = {}) {
  if (!Array.isArray(bars)) return null;
  const { lows } = findPivots(bars, { k });
  const [first, second] = lows.slice(-2);
  if (!first || !second || second.index - first.index < k * 2 || first.price <= 0
      || Math.abs(second.price / first.price - 1) > tolerance) return null;
  const between = bars.slice(first.index + 1, second.index);
  if (!between.length) return null;
  const neckline = Math.max(...between.map((bar) => Number(bar.high)));
  if (!(neckline > Math.max(first.price, second.price))) return null;
  const breakoutIndex = bars.findIndex((bar, index) => index > second.index + k && Number(bar.close) > neckline);
  return { pattern: "Podwójne dno", first, second, neckline, breakoutIndex, status: breakoutIndex >= 0 ? "wybicie" : "bez wybicia" };
}

export function detectCandlestickPatterns(bars) {
  if (!Array.isArray(bars)) return [];
  const found = [];
  bars.forEach((bar, i) => {
    if (![bar.open, bar.high, bar.low, bar.close].every(finite)) return;
    const { open, high, low, close } = Object.fromEntries(["open", "high", "low", "close"].map((key) => [key, Number(bar[key])]));
    const range = high - low;
    if (range <= 0) return;
    const body = Math.abs(close - open);
    const upper = high - Math.max(open, close);
    const lower = Math.min(open, close) - low;
    const add = (name, direction = "neutral") => found.push({ index: i, name, direction });
    if (body <= range * 0.1) {
      add(lower >= range * 0.6 ? "Dragonfly Doji" : upper >= range * 0.6 ? "Gravestone Doji" : "Doji");
    } else {
      if (lower >= body * 2 && upper <= body * 0.5) add("Młot / Wisielec");
      if (upper >= body * 2 && lower <= body * 0.5) add("Odwrócony młot / Spadająca gwiazda");
      if (body >= range * 0.9) add(close > open ? "Marubozu bycze" : "Marubozu niedźwiedzie", close > open ? "up" : "down");
    }
    const prev = bars[i - 1];
    if (!prev || ![prev.open, prev.close, prev.high, prev.low].every(finite)) return;
    if (high < Number(prev.high) && low > Number(prev.low)) add("Inside Bar");
    if (high > Number(prev.high) && low < Number(prev.low)) add("Outside Bar");
    if (close > open && Number(prev.close) < Number(prev.open) && open <= Number(prev.close) && close >= Number(prev.open)) add("Objęcie hossy", "up");
    if (close < open && Number(prev.close) > Number(prev.open) && open >= Number(prev.close) && close <= Number(prev.open)) add("Objęcie bessy", "down");
  });
  return found;
}

function fitLine(points) {
  if (points.length < 2) return null;
  const meanX = points.reduce((sum, point) => sum + point.index, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.price, 0) / points.length;
  const varianceX = points.reduce((sum, point) => sum + (point.index - meanX) ** 2, 0);
  if (!varianceX) return null;
  const slope = points.reduce((sum, point) => sum + (point.index - meanX) * (point.price - meanY), 0) / varianceX;
  const intercept = meanY - slope * meanX;
  const total = points.reduce((sum, point) => sum + (point.price - meanY) ** 2, 0);
  const residual = points.reduce((sum, point) => sum + (point.price - (slope * point.index + intercept)) ** 2, 0);
  const r2 = total > 0 ? 1 - residual / total : 1;
  return {
    slope,
    intercept,
    r2: clamp(r2, 0, 1),
    startIndex: points[0].index,
    endIndex: points.at(-1).index,
    valueAt(index) {
      return slope * index + intercept;
    },
  };
}

function classifyTrendlines(upper, lower, span, meanPrice) {
  const upperMovePct = (upper.slope * span / meanPrice) * 100;
  const lowerMovePct = (lower.slope * span / meanPrice) * 100;
  const flat = 1.1;
  const directional = 1.5;
  if (upperMovePct > directional && lowerMovePct < -directional) return "Odwrócony trójkąt / formacja rozszerzająca się";
  if (upperMovePct < -directional && lowerMovePct > directional) return "Trójkąt symetryczny";
  if (Math.abs(upperMovePct) <= flat && lowerMovePct > directional) return "Trójkąt zwyżkujący";
  if (upperMovePct < -directional && Math.abs(lowerMovePct) <= flat) return "Trójkąt zniżkujący";

  const sameDirection = Math.sign(upperMovePct) === Math.sign(lowerMovePct) && Math.sign(upperMovePct) !== 0;
  const similarSlope = Math.abs(upperMovePct - lowerMovePct) <= Math.max(Math.abs(upperMovePct), Math.abs(lowerMovePct)) * 0.4;
  if (sameDirection && similarSlope) return upperMovePct > 0 ? "Kanał wzrostowy" : "Kanał spadkowy";
  return null;
}

export function detectPricePattern(bars, options = {}) {
  const lookback = clamp(Math.floor(options.lookback || 120), 60, 180);
  const k = clamp(Math.floor(options.k || 3), 2, 12);
  if (!Array.isArray(bars) || bars.length < 60) {
    return { pattern: null, reason: "Za mało danych — potrzeba co najmniej 60 świec.", pivots: { highs: [], lows: [] } };
  }

  const startIndex = Math.max(0, bars.length - lookback);
  const pivots = findPivots(bars, { k, startIndex });
  const upperPoints = pivots.highs.slice(-4);
  const lowerPoints = pivots.lows.slice(-4);
  if (upperPoints.length < 2 || lowerPoints.length < 2) {
    return { pattern: null, reason: "Brak co najmniej dwóch potwierdzonych pivotów na obu liniach.", pivots };
  }

  const upper = fitLine(upperPoints);
  const lower = fitLine(lowerPoints);
  const minR2 = Number.isFinite(options.minR2) ? options.minR2 : 0.55;
  if (!upper || !lower || upper.r2 < minR2 || lower.r2 < minR2) {
    return { pattern: null, reason: "Dopasowanie linii pivotów jest zbyt słabe.", pivots };
  }

  const lastIndex = bars.length - 1;
  const firstIndex = Math.max(upperPoints[0].index, lowerPoints[0].index);
  for (let index = firstIndex; index <= lastIndex; index += 1) {
    if (upper.valueAt(index) <= lower.valueAt(index)) {
      return { pattern: null, reason: "Linie trendu przecinają się w badanym oknie.", pivots };
    }
  }

  const meanPrice = (upperPoints.reduce((sum, point) => sum + point.price, 0)
    + lowerPoints.reduce((sum, point) => sum + point.price, 0))
    / (upperPoints.length + lowerPoints.length);
  const pattern = classifyTrendlines(upper, lower, Math.max(1, lastIndex - firstIndex), meanPrice);
  const close = Number(bars[lastIndex].close);
  const upperNow = upper.valueAt(lastIndex);
  const lowerNow = lower.valueAt(lastIndex);
  const widthPct = close > 0 ? ((upperNow - lowerNow) / close) * 100 : null;
  if (!pattern || !finite(widthPct) || widthPct < 0.5 || widthPct > 45) {
    return { pattern: null, reason: "Brak wyraźnej formacji geometrycznej w bieżącym oknie.", pivots };
  }

  return {
    pattern,
    reason: null,
    quality: Math.round(Math.min(upper.r2, lower.r2) * 100),
    breakoutRangePct: Number(widthPct.toFixed(2)),
    resistance: {
      start: { index: upperPoints[0].index, price: upper.valueAt(upperPoints[0].index) },
      end: { index: lastIndex, price: upperNow },
      r2: Number(upper.r2.toFixed(3)),
    },
    support: {
      start: { index: lowerPoints[0].index, price: lower.valueAt(lowerPoints[0].index) },
      end: { index: lastIndex, price: lowerNow },
      r2: Number(lower.r2.toFixed(3)),
    },
    pivots,
  };
}

export function findSupportResistance(bars, options = {}) {
  if (!Array.isArray(bars) || bars.length < 20) return { supports: [], resistances: [], zones: [] };
  const lookback = clamp(Math.floor(options.lookback || 180), 60, 250);
  const startIndex = Math.max(0, bars.length - lookback);
  const windowBars = bars.slice(startIndex);
  const { highs, lows } = findPivots(bars, {
    k: clamp(Math.floor(options.k || 4), 2, 12),
    startIndex,
  });
  const allPivots = [...highs.map((point) => ({ ...point, type: "resistance" })), ...lows.map((point) => ({ ...point, type: "support" }))]
    .sort((left, right) => left.price - right.price);
  const close = Number(bars.at(-1).close);
  const high = Math.max(...windowBars.map((bar) => Number(bar.high)));
  const low = Math.min(...windowBars.map((bar) => Number(bar.low)));
  const tolerance = Math.max(Math.abs(close) * ((options.maxWidthPct || 2.5) / 100), (high - low) * 0.015);
  const clusters = [];
  allPivots.forEach((pivot) => {
    const cluster = clusters.at(-1);
    if (cluster && Math.abs(pivot.price - cluster.mean) <= tolerance) {
      cluster.points.push(pivot);
      const weight = (point) => finite(bars[point.index].volume) && Number(bars[point.index].volume) > 0 ? Number(bars[point.index].volume) : 0;
      const volume = cluster.points.reduce((sum, point) => sum + weight(point), 0);
      cluster.mean = volume > 0
        ? cluster.points.reduce((sum, point) => sum + point.price * weight(point), 0) / volume
        : cluster.points.reduce((sum, point) => sum + point.price, 0) / cluster.points.length;
    } else {
      clusters.push({ mean: pivot.price, points: [pivot] });
    }
  });

  const zones = clusters.map((cluster) => {
    const prices = cluster.points.map((point) => point.price);
    const lo = Math.min(...prices);
    const hi = Math.max(...prices);
    const touches = windowBars.reduce((count, bar) => (
      count + Number((Number(bar.high) >= lo && Number(bar.high) <= hi)
        || (Number(bar.low) >= lo && Number(bar.low) <= hi))
    ), 0);
    return {
      lo: Number(lo.toFixed(4)),
      hi: Number(hi.toFixed(4)),
      mid: Number(cluster.mean.toFixed(4)),
      strength: cluster.points.length * 20 + touches,
      pivotCount: cluster.points.length,
    };
  }).sort((left, right) => right.strength - left.strength).slice(0, 8);

  return {
    zones,
    supports: zones.filter((zone) => zone.hi < close).sort((a, b) => close - a.mid - (close - b.mid)).slice(0, 3),
    resistances: zones.filter((zone) => zone.lo > close).sort((a, b) => a.mid - b.mid).slice(0, 3),
  };
}

export function calculateVolumeProfile(bars, options = {}) {
  const eligible = (Array.isArray(bars) ? bars : []).filter((bar) => (
    finite(bar.low) && finite(bar.high) && finite(bar.volume) && Number(bar.volume) > 0 && Number(bar.high) >= Number(bar.low)
  ));
  if (!eligible.length) return { poc: null, vah: null, val: null, bins: [], totalVolume: 0 };

  const binCount = clamp(Math.floor(options.bins || 30), 8, 80);
  const valueAreaPct = clamp(Number(options.valueAreaPct || 0.7), 0.5, 0.9);
  const minPrice = Math.min(...eligible.map((bar) => Number(bar.low)));
  const maxPrice = Math.max(...eligible.map((bar) => Number(bar.high)));
  if (maxPrice <= minPrice) {
    const volume = eligible.reduce((sum, bar) => sum + Number(bar.volume), 0);
    const price = minPrice;
    return {
      poc: price,
      vah: price,
      val: price,
      totalVolume: volume,
      bins: [{ low: price, high: price, price, volume, upVolume: volume, downVolume: 0 }],
    };
  }

  const step = (maxPrice - minPrice) / binCount;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    low: minPrice + step * index,
    high: minPrice + step * (index + 1),
    price: minPrice + step * (index + 0.5),
    volume: 0,
    upVolume: 0,
    downVolume: 0,
  }));
  for (const bar of eligible) {
    const low = Number(bar.low);
    const high = Number(bar.high);
    const first = clamp(Math.floor((low - minPrice) / step), 0, binCount - 1);
    const last = clamp(Math.floor((high - minPrice) / step), 0, binCount - 1);
    const share = Number(bar.volume) / (last - first + 1);
    const rising = Number(bar.close) >= Number(bar.open);
    for (let index = first; index <= last; index += 1) {
      bins[index].volume += share;
      if (rising) bins[index].upVolume += share;
      else bins[index].downVolume += share;
    }
  }

  let pocIndex = 0;
  for (let index = 1; index < bins.length; index += 1) {
    if (bins[index].volume > bins[pocIndex].volume) pocIndex = index;
  }
  const targetVolume = bins.reduce((sum, bin) => sum + bin.volume, 0) * valueAreaPct;
  let lowerIndex = pocIndex;
  let upperIndex = pocIndex;
  let accumulated = bins[pocIndex].volume;
  while (accumulated < targetVolume && (lowerIndex > 0 || upperIndex < bins.length - 1)) {
    const below = lowerIndex > 0 ? bins[lowerIndex - 1].volume : -1;
    const above = upperIndex < bins.length - 1 ? bins[upperIndex + 1].volume : -1;
    if (above >= below) {
      upperIndex += 1;
      accumulated += bins[upperIndex].volume;
    } else {
      lowerIndex -= 1;
      accumulated += bins[lowerIndex].volume;
    }
  }
  return {
    poc: bins[pocIndex].price,
    vah: bins[upperIndex].high,
    val: bins[lowerIndex].low,
    totalVolume: bins.reduce((sum, bin) => sum + bin.volume, 0),
    bins,
  };
}
