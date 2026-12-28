/**
 * HETMAN Ultra Studio — Stage 2A:
 * 1) Strict Anti-Lookahead Bar Replay & Paper Trading Simulator
 * 2) Institutional Strategy Tester (next-bar open execution, GPW commission, slippage, ATR SL/TP)
 */

function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round2(v) {
  return Math.round(toNum(v, 0) * 100) / 100;
}

export function normalizeOhlcBars(rawBars) {
  if (!Array.isArray(rawBars)) return [];
  const out = [];
  for (let i = 0; i < rawBars.length; i += 1) {
    const b = rawBars[i];
    if (!b) continue;
    const close = Number(b.close);
    const open = Number.isFinite(Number(b.open)) ? Number(b.open) : close;
    const high = Number.isFinite(Number(b.high)) ? Number(b.high) : Math.max(open, close);
    const low = Number.isFinite(Number(b.low)) ? Number(b.low) : Math.min(open, close);
    const time = b.time ?? b.trade_date ?? b.date;
    if (!time || !Number.isFinite(close) || close <= 0) continue;
    out.push({
      time: String(time),
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: Math.max(0, toNum(b.volume, 0)),
    });
  }
  return out;
}

// --- Pure causal indicators (zero lookahead by construction) ---
export function causalSma(values, period) {
  const p = Math.max(1, Math.round(period));
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= p) sum -= values[i - p];
    if (i >= p - 1) out[i] = sum / p;
  }
  return out;
}

export function causalEma(values, period) {
  const p = Math.max(1, Math.round(period));
  const out = new Array(values.length).fill(null);
  if (values.length < p) return out;
  let sum = 0;
  for (let i = 0; i < p; i += 1) sum += values[i];
  let prev = sum / p;
  out[p - 1] = prev;
  const k = 2 / (p + 1);
  for (let i = p; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function causalAtr(bars, period = 14) {
  const p = Math.max(1, Math.round(period));
  const out = new Array(bars.length).fill(null);
  if (!bars.length) return out;
  const trs = new Array(bars.length).fill(0);
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    if (i === 0) {
      trs[i] = Math.max(0, b.high - b.low);
    } else {
      const pc = bars[i - 1].close;
      trs[i] = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    }
  }
  if (bars.length < p) {
    let run = 0;
    for (let i = 0; i < bars.length; i += 1) {
      run += trs[i];
      out[i] = run / (i + 1);
    }
    return out;
  }
  let sum = 0;
  for (let i = 0; i < p; i += 1) sum += trs[i];
  let prev = sum / p;
  out[p - 1] = prev;
  for (let i = p; i < bars.length; i += 1) {
    prev = (prev * (p - 1) + trs[i]) / p;
    out[i] = prev;
  }
  return out;
}

export function causalRsi(values, period = 14) {
  const p = Math.max(2, Math.round(period));
  const out = new Array(values.length).fill(null);
  if (values.length <= p) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= p; i += 1) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gainSum += d;
    else lossSum -= d;
  }
  let avgGain = gainSum / p;
  let avgLoss = lossSum / p;
  out[p] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = p + 1; i < values.length; i += 1) {
    const d = values[i] - values[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (p - 1) + g) / p;
    avgLoss = (avgLoss * (p - 1) + l) / p;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function causalAdx(bars, period = 14) {
  const p = Math.max(2, Math.round(period));
  const n = bars.length;
  const out = new Array(n).fill(null);
  if (n < p * 2) return out;
  const tr = new Array(n).fill(0);
  const pdm = new Array(n).fill(0);
  const mdm = new Array(n).fill(0);
  for (let i = 1; i < n; i += 1) {
    const up = bars[i].high - bars[i - 1].high;
    const dn = bars[i - 1].low - bars[i].low;
    pdm[i] = up > dn && up > 0 ? up : 0;
    mdm[i] = dn > up && dn > 0 ? dn : 0;
    tr[i] = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - bars[i - 1].close),
      Math.abs(bars[i].low - bars[i - 1].close),
    );
  }
  let sTr = 0;
  let sPdm = 0;
  let sMdm = 0;
  for (let i = 1; i <= p; i += 1) {
    sTr += tr[i];
    sPdm += pdm[i];
    sMdm += mdm[i];
  }
  const dx = new Array(n).fill(null);
  for (let i = p; i < n; i += 1) {
    if (i > p) {
      sTr = sTr - sTr / p + tr[i];
      sPdm = sPdm - sPdm / p + pdm[i];
      sMdm = sMdm - sMdm / p + mdm[i];
    }
    const pdi = sTr > 0 ? (100 * sPdm) / sTr : 0;
    const mdi = sTr > 0 ? (100 * sMdm) / sTr : 0;
    const denom = pdi + mdi;
    dx[i] = denom > 0 ? (100 * Math.abs(pdi - mdi)) / denom : 0;
  }
  let adxSum = 0;
  for (let i = p; i < p * 2; i += 1) adxSum += dx[i] ?? 0;
  let prevAdx = adxSum / p;
  out[p * 2 - 1] = prevAdx;
  for (let i = p * 2; i < n; i += 1) {
    prevAdx = (prevAdx * (p - 1) + (dx[i] ?? 0)) / p;
    out[i] = prevAdx;
  }
  return out;
}

export function causalSupertrend(bars, period = 10, mult = 3.0) {
  const n = bars.length;
  const atr = causalAtr(bars, period);
  const trend = new Int8Array(n);
  const upper = new Array(n).fill(null);
  const lower = new Array(n).fill(null);
  for (let i = 0; i < n; i += 1) {
    if (atr[i] === null) continue;
    const hl2 = (bars[i].high + bars[i].low) / 2;
    let ub = hl2 + mult * atr[i];
    let lb = hl2 - mult * atr[i];
    if (i > 0 && upper[i - 1] !== null && lower[i - 1] !== null) {
      ub = ub < upper[i - 1] || bars[i - 1].close > upper[i - 1] ? ub : upper[i - 1];
      lb = lb > lower[i - 1] || bars[i - 1].close < lower[i - 1] ? lb : lower[i - 1];
    }
    upper[i] = ub;
    lower[i] = lb;
    if (i === 0 || trend[i - 1] === 0) {
      trend[i] = bars[i].close >= lb ? 1 : -1;
    } else if (trend[i - 1] === 1) {
      trend[i] = bars[i].close < lb ? -1 : 1;
    } else {
      trend[i] = bars[i].close > ub ? 1 : -1;
    }
  }
  return { trend, upper, lower };
}

// ==============================================================================
// 1. BAR REPLAY & PAPER TRADING ENGINE (STRICT ANTI-LOOKAHEAD)
// ==============================================================================

export function createReplayState(rawBars, options = {}) {
  const fullBars = normalizeOhlcBars(rawBars);
  const minCursor = Math.min(Math.max(15, fullBars.length - 1), Math.max(0, fullBars.length - 1));
  const defaultStart = Math.max(minCursor, Math.floor(fullBars.length * 0.6));
  const startIndex = Math.max(
    Math.min(10, Math.max(0, fullBars.length - 1)),
    Math.min(fullBars.length - 1, Math.round(toNum(options.startIndex, defaultStart))),
  );
  const initialCapital = Math.max(1000, toNum(options.initialCapital, 100000));
  const commissionPct = Math.max(0, Math.min(5, toNum(options.commissionPct, 0.19)));
  const startBar = fullBars[startIndex] || null;

  return {
    fullBars,
    startIndex,
    cursor: startIndex,
    initialCapital,
    cash: initialCapital,
    commissionPct,
    position: null,
    trades: [],
    equityHistory: startBar ? [{ time: startBar.time, equity: initialCapital }] : [],
  };
}

export function getVisibleBars(replayState) {
  if (!replayState || !Array.isArray(replayState.fullBars) || !replayState.fullBars.length) return [];
  return replayState.fullBars.slice(0, replayState.cursor + 1);
}

function replayUnrealizedPnl(pos, markPrice) {
  if (!pos) return 0;
  return pos.side === "LONG"
    ? (markPrice - pos.entryPrice) * pos.shares
    : (pos.entryPrice - markPrice) * pos.shares;
}

export function getReplayEquity(replayState) {
  const bar = replayState.fullBars[replayState.cursor];
  if (!bar) return replayState.cash;
  if (!replayState.position) return replayState.cash;
  if (replayState.position.side === "LONG") {
    return replayState.cash + replayState.position.shares * bar.close;
  }
  return replayState.cash + replayUnrealizedPnl(replayState.position, bar.close);
}

function finalizeReplayClose(replayState, exitPrice, bar, reason) {
  const pos = replayState.position;
  if (!pos) return null;
  const commRate = replayState.commissionPct / 100;
  const exitComm = pos.shares * exitPrice * commRate;
  const grossPnl = pos.side === "LONG"
    ? (exitPrice - pos.entryPrice) * pos.shares
    : (pos.entryPrice - exitPrice) * pos.shares;
  const netPnl = grossPnl - pos.entryComm - exitComm;

  if (pos.side === "LONG") {
    replayState.cash += pos.shares * exitPrice - exitComm;
  } else {
    replayState.cash += grossPnl - exitComm;
  }

  const rMultiple = pos.riskTotal > 0 ? netPnl / pos.riskTotal : 0;
  const trade = {
    id: replayState.trades.length + 1,
    side: pos.side,
    entryTime: pos.entryTime,
    entryPrice: round2(pos.entryPrice),
    exitTime: bar.time,
    exitPrice: round2(exitPrice),
    shares: pos.shares,
    pnl: round2(netPnl),
    pnlPct: round2((netPnl / (pos.shares * pos.entryPrice)) * 100),
    rMultiple: round2(rMultiple),
    commission: round2(pos.entryComm + exitComm),
    reason,
    barsHeld: Math.max(1, replayState.cursor - pos.entryIndex),
  };
  replayState.trades.push(trade);
  replayState.position = null;
  return trade;
}

export function openReplayTrade(replayState, options = {}) {
  if (!replayState || replayState.position) return null;
  const visible = getVisibleBars(replayState);
  if (!visible.length) return null;
  const bar = visible[visible.length - 1];
  const side = String(options.side || "LONG").toUpperCase() === "SHORT" ? "SHORT" : "LONG";
  const slAtrMult = Math.max(0.25, toNum(options.slAtrMult, 2.0));
  const tpR = Math.max(0.5, toNum(options.tpR, 2.0));
  const riskPct = Math.max(0.1, Math.min(25, toNum(options.riskPct, 1.0)));

  // ATR computed strictly on visible bars (zero lookahead!)
  const atrSeries = causalAtr(visible, 14);
  const atrNow = atrSeries[atrSeries.length - 1] || bar.close * 0.02;
  const stopDist = Math.max(bar.close * 0.005, atrNow * slAtrMult);

  const entryPrice = bar.close;
  const stopLoss = side === "LONG" ? Math.max(0.01, entryPrice - stopDist) : entryPrice + stopDist;
  const takeProfit = side === "LONG" ? entryPrice + stopDist * tpR : Math.max(0.01, entryPrice - stopDist * tpR);

  const equity = getReplayEquity(replayState);
  const commRate = replayState.commissionPct / 100;
  const riskBudget = equity * (riskPct / 100);
  const sharesByRisk = Math.floor(riskBudget / stopDist);
  const maxAffordable = Math.floor((replayState.cash * 0.995) / (entryPrice * (1 + commRate)));
  const shares = Math.max(0, Math.min(sharesByRisk > 0 ? sharesByRisk : maxAffordable, maxAffordable));
  if (shares <= 0) return null;

  const entryComm = shares * entryPrice * commRate;
  if (side === "LONG") {
    replayState.cash -= shares * entryPrice + entryComm;
  } else {
    replayState.cash -= entryComm;
  }

  replayState.position = {
    side,
    entryTime: bar.time,
    entryIndex: replayState.cursor,
    entryPrice,
    shares,
    stopLoss,
    takeProfit,
    riskTotal: stopDist * shares,
    entryComm,
  };
  return replayState.position;
}

export function closeReplayTrade(replayState, reason = "MANUAL") {
  if (!replayState || !replayState.position) return null;
  const bar = replayState.fullBars[replayState.cursor];
  if (!bar) return null;
  return finalizeReplayClose(replayState, bar.close, bar, reason);
}

export function stepReplay(replayState, steps = 1) {
  const nSteps = Math.max(1, Math.round(steps));
  const closedEvents = [];
  for (let s = 0; s < nSteps; s += 1) {
    if (replayState.cursor >= replayState.fullBars.length - 1) break;
    replayState.cursor += 1;
    const bar = replayState.fullBars[replayState.cursor];

    if (replayState.position) {
      const pos = replayState.position;
      // Conservative institutional fill: check Stop-Loss BEFORE Take-Profit if both touched in same candle
      if (pos.side === "LONG") {
        if (bar.low <= pos.stopLoss) {
          const fill = Math.min(bar.open, pos.stopLoss);
          closedEvents.push(finalizeReplayClose(replayState, fill, bar, "STOP_LOSS"));
        } else if (bar.high >= pos.takeProfit) {
          const fill = Math.max(bar.open, pos.takeProfit);
          closedEvents.push(finalizeReplayClose(replayState, fill, bar, "TAKE_PROFIT"));
        }
      } else {
        if (bar.high >= pos.stopLoss) {
          const fill = Math.max(bar.open, pos.stopLoss);
          closedEvents.push(finalizeReplayClose(replayState, fill, bar, "STOP_LOSS"));
        } else if (bar.low <= pos.takeProfit) {
          const fill = Math.min(bar.open, pos.takeProfit);
          closedEvents.push(finalizeReplayClose(replayState, fill, bar, "TAKE_PROFIT"));
        }
      }
    }

    replayState.equityHistory.push({
      time: bar.time,
      equity: round2(getReplayEquity(replayState)),
    });
  }
  return closedEvents;
}

export function computeReplayStats(replayState) {
  const equity = getReplayEquity(replayState);
  const netPnl = equity - replayState.initialCapital;
  const netReturnPct = (netPnl / replayState.initialCapital) * 100;
  const trades = replayState.trades;
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossWin = wins.reduce((acc, t) => acc + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((acc, t) => acc + t.pnl, 0));
  const winRatePct = trades.length ? (wins.length / trades.length) * 100 : 0;
  const avgR = trades.length ? trades.reduce((acc, t) => acc + t.rMultiple, 0) / trades.length : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99.9 : 0;

  let peak = replayState.initialCapital;
  let maxDd = 0;
  for (const pt of replayState.equityHistory) {
    if (pt.equity > peak) peak = pt.equity;
    if (peak > 0) {
      const dd = ((peak - pt.equity) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }

  return {
    equity: round2(equity),
    netPnl: round2(netPnl),
    netReturnPct: round2(netReturnPct),
    tradeCount: trades.length,
    winRatePct: round2(winRatePct),
    avgR: round2(avgR),
    profitFactor: round2(profitFactor),
    maxDrawdownPct: round2(maxDd),
    progressPct: replayState.fullBars.length
      ? round2(((replayState.cursor + 1) / replayState.fullBars.length) * 100)
      : 0,
  };
}

// ==============================================================================
// 2. INSTITUTIONAL STRATEGY TESTER ENGINE (ZERO LOOKAHEAD, NEXT-BAR OPEN FILL)
// ==============================================================================

export const STRATEGY_CATALOG = [
  { id: "ema_cross", name: "EMA Cross + filtr SMA200", fastDefault: 12, slowDefault: 26 },
  { id: "rsi_reversion", name: "RSI Mean Reversion (30 / 65)", fastDefault: 14, slowDefault: 30 },
  { id: "donchian_turtle", name: "Donchian Turtle Breakout (20 / 10)", fastDefault: 20, slowDefault: 10 },
  { id: "macd_trend", name: "MACD Momentum + filtr SMA200", fastDefault: 12, slowDefault: 26 },
  { id: "supertrend_adx", name: "SuperTrend + filtr siły trendu ADX", fastDefault: 10, slowDefault: 20 },
];

export function buildStrategySignals(bars, config = {}) {
  const n = bars.length;
  const signals = new Int8Array(n);
  if (n < 30) return signals;

  const strategy = String(config.strategy || "ema_cross");
  const closes = bars.map((b) => b.close);
  const fast = Math.max(2, Math.round(toNum(config.fastPeriod, 12)));
  const slow = Math.max(3, Math.round(toNum(config.slowPeriod, 26)));

  if (strategy === "ema_cross") {
    const f = causalEma(closes, Math.min(fast, slow - 1));
    const s = causalEma(closes, Math.max(slow, fast + 1));
    const trendFilter = causalSma(closes, Math.min(200, Math.max(50, Math.floor(n / 3))));
    for (let i = 1; i < n; i += 1) {
      if (f[i] === null || s[i] === null || f[i - 1] === null || s[i - 1] === null) continue;
      const crossUp = f[i - 1] <= s[i - 1] && f[i] > s[i];
      const crossDn = f[i - 1] >= s[i - 1] && f[i] < s[i];
      const aboveTrend = trendFilter[i] === null || closes[i] >= trendFilter[i];
      if (crossUp && aboveTrend) signals[i] = 1;
      else if (crossDn) signals[i] = -1;
    }
    return signals;
  }

  if (strategy === "rsi_reversion") {
    const rsi = causalRsi(closes, Math.max(5, fast));
    const oversold = Math.max(15, Math.min(45, slow));
    const exitLevel = Math.min(85, oversold + 35);
    for (let i = 1; i < n; i += 1) {
      if (rsi[i] === null || rsi[i - 1] === null) continue;
      if (rsi[i - 1] < oversold && rsi[i] >= oversold) signals[i] = 1;
      else if (rsi[i] >= exitLevel) signals[i] = -1;
    }
    return signals;
  }

  if (strategy === "donchian_turtle") {
    const entryLen = Math.max(5, fast);
    const exitLen = Math.max(3, slow);
    for (let i = Math.max(entryLen, exitLen); i < n; i += 1) {
      let hi = -Infinity;
      for (let k = i - entryLen; k < i; k += 1) if (bars[k].high > hi) hi = bars[k].high;
      let lo = Infinity;
      for (let k = i - exitLen; k < i; k += 1) if (bars[k].low < lo) lo = bars[k].low;
      if (bars[i].close > hi) signals[i] = 1;
      else if (bars[i].close < lo) signals[i] = -1;
    }
    return signals;
  }

  if (strategy === "macd_trend") {
    const ef = causalEma(closes, Math.min(fast, slow - 1));
    const es = causalEma(closes, Math.max(slow, fast + 1));
    const macd = closes.map((_, i) => (ef[i] !== null && es[i] !== null ? ef[i] - es[i] : 0));
    const sigLine = causalEma(macd, 9);
    const sma200 = causalSma(closes, Math.min(200, Math.max(50, Math.floor(n / 3))));
    for (let i = 30; i < n; i += 1) {
      if (sigLine[i] === null || sigLine[i - 1] === null) continue;
      const bullCross = macd[i - 1] <= sigLine[i - 1] && macd[i] > sigLine[i];
      const bearCross = macd[i - 1] >= sigLine[i - 1] && macd[i] < sigLine[i];
      if (bullCross && (sma200[i] === null || closes[i] >= sma200[i])) signals[i] = 1;
      else if (bearCross) signals[i] = -1;
    }
    return signals;
  }

  if (strategy === "supertrend_adx") {
    const st = causalSupertrend(bars, Math.max(5, fast), 3.0);
    const adxArr = causalAdx(bars, 14);
    const adxMin = Math.max(10, Math.min(40, slow));
    for (let i = 1; i < n; i += 1) {
      if (st.trend[i] === 1 && st.trend[i - 1] === -1 && (adxArr[i] === null || adxArr[i] >= adxMin)) {
        signals[i] = 1;
      } else if (st.trend[i] === -1 && st.trend[i - 1] === 1) {
        signals[i] = -1;
      }
    }
    return signals;
  }

  return signals;
}

export function runStrategyBacktest(rawBars, config = {}) {
  const bars = normalizeOhlcBars(rawBars);
  const initialCapital = Math.max(1000, toNum(config.initialCapital, 100000));
  const commissionPct = Math.max(0, Math.min(5, toNum(config.commissionPct, 0.19)));
  const slippageBps = Math.max(0, Math.min(200, toNum(config.slippageBps, 5)));
  const slAtrMult = Math.max(0, toNum(config.slAtrMult, 2.0));
  const tpR = Math.max(0, toNum(config.tpR, 2.5));
  const allowShort = String(config.direction || "long_only") === "long_short";
  const closeAtEnd = config.closeAtEnd !== false;

  if (bars.length < 30) {
    return {
      metrics: {
        totalReturnPct: 0,
        buyHoldReturnPct: 0,
        alphaPct: 0,
        cagrPct: 0,
        maxDrawdownPct: 0,
        sharpe: 0,
        sortino: 0,
        winRatePct: 0,
        profitFactor: 0,
        expectancyR: 0,
        avgWinPct: 0,
        avgLossPct: 0,
        tradeCount: 0,
        totalCommission: 0,
        finalEquity: initialCapital,
        exposurePct: 0,
      },
      equityCurve: [],
      trades: [],
      markers: [],
    };
  }

  const signals = Array.isArray(config.customSignals)
    ? config.customSignals
    : buildStrategySignals(bars, config);
  const atrArr = causalAtr(bars, 14);
  const commRate = commissionPct / 100;
  const slipRate = slippageBps / 10000;

  let cash = initialCapital;
  let pos = null;
  let totalCommission = 0;
  let barsInMarket = 0;
  const trades = [];
  const markers = [];
  const equityCurve = [];
  const bhStart = bars[0].close;

  function closePos(exitPrice, bar, idx, reason) {
    const exitComm = pos.shares * exitPrice * commRate;
    const grossPnl = pos.side === "LONG"
      ? (exitPrice - pos.entryPrice) * pos.shares
      : (pos.entryPrice - exitPrice) * pos.shares;
    const netPnl = grossPnl - pos.entryComm - exitComm;
    if (pos.side === "LONG") {
      cash += pos.shares * exitPrice - exitComm;
    } else {
      cash += grossPnl - exitComm;
    }
    totalCommission += exitComm;
    const rMult = pos.riskTotal > 0 ? netPnl / pos.riskTotal : 0;
    trades.push({
      id: trades.length + 1,
      side: pos.side,
      entryIndex: pos.entryIndex,
      exitIndex: idx,
      entryTime: pos.entryTime,
      entryPrice: round2(pos.entryPrice),
      exitTime: bar.time,
      exitPrice: round2(exitPrice),
      shares: pos.shares,
      pnl: round2(netPnl),
      pnlPct: round2((netPnl / (pos.shares * pos.entryPrice)) * 100),
      rMultiple: round2(rMult),
      commission: round2(pos.entryComm + exitComm),
      reason,
      barsHeld: Math.max(1, idx - pos.entryIndex),
    });
    markers.push({
      time: bar.time,
      position: pos.side === "LONG" ? "aboveBar" : "belowBar",
      color: netPnl >= 0 ? "#34d399" : "#f87171",
      shape: pos.side === "LONG" ? "arrowDown" : "arrowUp",
      text: `${reason} (${netPnl >= 0 ? "+" : ""}${round2(netPnl)})`,
    });
    pos = null;
  }

  function openPos(side, rawPrice, bar, idx, prevAtr) {
    const fillPrice = side === "LONG" ? rawPrice * (1 + slipRate) : Math.max(0.01, rawPrice * (1 - slipRate));
    const shares = Math.floor((cash * 0.995) / (fillPrice * (1 + commRate)));
    if (shares <= 0) return;
    const entryComm = shares * fillPrice * commRate;
    if (side === "LONG") cash -= shares * fillPrice + entryComm;
    else cash -= entryComm;
    totalCommission += entryComm;

    const atrVal = prevAtr || fillPrice * 0.02;
    const stopDist = slAtrMult > 0 ? Math.max(fillPrice * 0.005, atrVal * slAtrMult) : 0;
    const stopLoss = stopDist > 0
      ? (side === "LONG" ? Math.max(0.01, fillPrice - stopDist) : fillPrice + stopDist)
      : null;
    const takeProfit = stopDist > 0 && tpR > 0
      ? (side === "LONG" ? fillPrice + stopDist * tpR : Math.max(0.01, fillPrice - stopDist * tpR))
      : null;

    pos = {
      side,
      entryIndex: idx,
      entryTime: bar.time,
      entryPrice: fillPrice,
      shares,
      stopLoss,
      takeProfit,
      riskTotal: stopDist > 0 ? stopDist * shares : fillPrice * 0.05 * shares,
      entryComm,
    };
    markers.push({
      time: bar.time,
      position: side === "LONG" ? "belowBar" : "aboveBar",
      color: side === "LONG" ? "#38bdf8" : "#f59e0b",
      shape: side === "LONG" ? "arrowUp" : "arrowDown",
      text: side,
    });
  }

  let peakEq = initialCapital;
  let maxDdPct = 0;

  for (let i = 0; i < bars.length; i += 1) {
    const bar = bars[i];

    // Execute pending signal from PREVIOUS bar close (i - 1) at THIS bar open (i) -> zero lookahead!
    if (i > 0) {
      const prevSig = signals[i - 1];
      if (pos) {
        if (pos.side === "LONG" && prevSig === -1) {
          closePos(Math.max(0.01, bar.open * (1 - slipRate)), bar, i, "SIGNAL");
        } else if (pos.side === "SHORT" && prevSig === 1) {
          closePos(bar.open * (1 + slipRate), bar, i, "SIGNAL");
        }
      }
      if (!pos) {
        if (prevSig === 1) openPos("LONG", bar.open, bar, i, atrArr[i - 1]);
        else if (prevSig === -1 && allowShort) openPos("SHORT", bar.open, bar, i, atrArr[i - 1]);
      }
    }

    // Intrabar Stop-Loss / Take-Profit check (conservative: SL before TP)
    if (pos) {
      barsInMarket += 1;
      if (pos.side === "LONG") {
        if (pos.stopLoss !== null && bar.low <= pos.stopLoss) {
          const fill = Math.max(0.01, Math.min(bar.open, pos.stopLoss) * (1 - slipRate));
          closePos(fill, bar, i, "STOP_LOSS");
        } else if (pos.takeProfit !== null && bar.high >= pos.takeProfit) {
          const fill = Math.max(bar.open, pos.takeProfit) * (1 - slipRate);
          closePos(fill, bar, i, "TAKE_PROFIT");
        }
      } else {
        if (pos.stopLoss !== null && bar.high >= pos.stopLoss) {
          const fill = Math.max(bar.open, pos.stopLoss) * (1 + slipRate);
          closePos(fill, bar, i, "STOP_LOSS");
        } else if (pos.takeProfit !== null && bar.low <= pos.takeProfit) {
          const fill = Math.max(0.01, Math.min(bar.open, pos.takeProfit) * (1 + slipRate));
          closePos(fill, bar, i, "TAKE_PROFIT");
        }
      }
    }

    // Close open position on final bar if requested (clean accounting)
    if (closeAtEnd && pos && i === bars.length - 1) {
      const fill = pos.side === "LONG" ? bar.close * (1 - slipRate) : bar.close * (1 + slipRate);
      closePos(Math.max(0.01, fill), bar, i, "END_OF_DATA");
    }

    const eq = !pos
      ? cash
      : pos.side === "LONG"
        ? cash + pos.shares * bar.close
        : cash + (pos.entryPrice - bar.close) * pos.shares;
    if (eq > peakEq) peakEq = eq;
    const ddPct = peakEq > 0 ? ((peakEq - eq) / peakEq) * 100 : 0;
    if (ddPct > maxDdPct) maxDdPct = ddPct;

    equityCurve.push({
      time: bar.time,
      equity: round2(eq),
      buyHold: round2(initialCapital * (bar.close / bhStart)),
      drawdownPct: round2(-ddPct),
    });
  }

  const finalEquity = equityCurve[equityCurve.length - 1]?.equity ?? initialCapital;
  const totalReturnPct = ((finalEquity - initialCapital) / initialCapital) * 100;
  const buyHoldReturnPct = ((bars[bars.length - 1].close - bhStart) / bhStart) * 100;
  const years = Math.max(1 / 252, bars.length / 252);
  const cagrPct = finalEquity > 0 ? (Math.pow(finalEquity / initialCapital, 1 / years) - 1) * 100 : -100;

  // Daily returns for Sharpe & Sortino
  const rets = [];
  for (let i = 1; i < equityCurve.length; i += 1) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) rets.push((equityCurve[i].equity - prev) / prev);
  }
  const meanRet = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const variance = rets.length > 1
    ? rets.reduce((acc, r) => acc + (r - meanRet) * (r - meanRet), 0) / (rets.length - 1)
    : 0;
  const stdRet = Math.sqrt(variance);
  const negRets = rets.filter((r) => r < 0);
  const downVar = negRets.length
    ? negRets.reduce((acc, r) => acc + r * r, 0) / rets.length
    : 0;
  const downStd = Math.sqrt(downVar);
  const sharpe = stdRet > 1e-12 ? (meanRet / stdRet) * Math.sqrt(252) : 0;
  const sortino = downStd > 1e-12 ? (meanRet / downStd) * Math.sqrt(252) : 0;

  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossWin = wins.reduce((a, t) => a + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnl, 0));
  const winRatePct = trades.length ? (wins.length / trades.length) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99.9 : 0;
  const expectancyR = trades.length ? trades.reduce((a, t) => a + t.rMultiple, 0) / trades.length : 0;
  const avgWinPct = wins.length ? wins.reduce((a, t) => a + t.pnlPct, 0) / wins.length : 0;
  const avgLossPct = losses.length ? losses.reduce((a, t) => a + t.pnlPct, 0) / losses.length : 0;

  return {
    metrics: {
      totalReturnPct: round2(totalReturnPct),
      buyHoldReturnPct: round2(buyHoldReturnPct),
      alphaPct: round2(totalReturnPct - buyHoldReturnPct),
      cagrPct: round2(cagrPct),
      maxDrawdownPct: round2(maxDdPct),
      sharpe: round2(sharpe),
      sortino: round2(sortino),
      winRatePct: round2(winRatePct),
      profitFactor: round2(profitFactor),
      expectancyR: round2(expectancyR),
      avgWinPct: round2(avgWinPct),
      avgLossPct: round2(avgLossPct),
      tradeCount: trades.length,
      totalCommission: round2(totalCommission),
      finalEquity: round2(finalEquity),
      exposurePct: round2((barsInMarket / bars.length) * 100),
    },
    equityCurve,
    trades,
    markers,
  };
}

// ==============================================================================
// 3. BROWSER UI CONTROLLER FOR charts.html
// ==============================================================================

function el(id) {
  return document.getElementById(id);
}

function fmtSigned(val, suffix = "%") {
  const n = toNum(val, 0);
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}${suffix}`;
}

function fmtPln(val) {
  return `${toNum(val, 0).toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;
}


// --- Anti-lookahead indicator math for Bar Replay (strictly on visible bars 0..cursor) ---
function computeReplaySma(bars, period) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i += 1) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) out.push({ time: bars[i].time, value: round2(sum / period) });
  }
  return out;
}

function computeReplayEma(bars, period) {
  const out = [];
  if (bars.length < period) return out;
  const k = 2 / (period + 1);
  let ema = 0;
  for (let i = 0; i < period; i += 1) ema += bars[i].close;
  ema /= period;
  out.push({ time: bars[period - 1].time, value: round2(ema) });
  for (let i = period; i < bars.length; i += 1) {
    ema = bars[i].close * k + ema * (1 - k);
    out.push({ time: bars[i].time, value: round2(ema) });
  }
  return out;
}

function computeReplayBollinger(bars, period = 20, mult = 2) {
  const upper = [];
  const lower = [];
  for (let i = period - 1; i < bars.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) sum += bars[j].close;
    const mean = sum / period;
    let varSum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = bars[j].close - mean;
      varSum += d * d;
    }
    const sd = Math.sqrt(varSum / period);
    upper.push({ time: bars[i].time, value: round2(mean + mult * sd) });
    lower.push({ time: bars[i].time, value: round2(mean - mult * sd) });
  }
  return { upper, lower };
}

function computeReplayVwap(bars) {
  const out = [];
  let cumPV = 0;
  let cumV = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
    const v = Math.max(1, toNum(bars[i].volume, 1));
    cumPV += tp * v;
    cumV += v;
    out.push({ time: bars[i].time, value: round2(cumPV / cumV) });
  }
  return out;
}

function computeReplayDonchian(bars, period = 20) {
  const upper = [];
  const lower = [];
  for (let i = period - 1; i < bars.length; i += 1) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j += 1) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    upper.push({ time: bars[i].time, value: round2(hi) });
    lower.push({ time: bars[i].time, value: round2(lo) });
  }
  return { upper, lower };
}

function computeReplayRsiLast(bars, period = 14) {
  if (bars.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgG = gains / period;
  let avgL = losses / period;
  for (let i = period + 1; i < bars.length; i += 1) {
    const diff = bars[i].close - bars[i - 1].close;
    avgG = (avgG * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgL = (avgL * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  if (avgL === 0) return 100;
  const rs = avgG / avgL;
  return Math.round((100 - 100 / (1 + rs)) * 10) / 10;
}


// --- Bar Replay 2.0: dodatkowe wskazniki (SuperTrend, Keltner, MACD, ATR) + detektor formacji i debrief edukacyjny ---
function computeReplaySuperTrend(bars, period = 10, mult = 3) {
  const line = [];
  if (bars.length < period + 2) return line;
  let atr = 0, up = 0, dn = 0, dir = 1;
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const pc = i > 0 ? bars[i - 1].close : b.close;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    atr = i < period ? (atr * i + tr) / (i + 1) : (atr * (period - 1) + tr) / period;
    const mid = (b.high + b.low) / 2;
    const u = mid + mult * atr, d = mid - mult * atr;
    up = i === 0 || u < up || pc > up ? u : up;
    dn = i === 0 || d > dn || pc < dn ? d : dn;
    if (dir === 1 && b.close < dn) { dir = -1; up = u; }
    else if (dir === -1 && b.close > up) { dir = 1; dn = d; }
    if (i >= period) line.push({ time: b.time, value: round2(dir === 1 ? dn : up), color: dir === 1 ? "#14b89a" : "#f4506a" });
  }
  return line;
}

function computeReplayKeltner(bars, period = 20, mult = 2) {
  const mid = computeReplayEma(bars, period);
  const upper = [];
  const lower = [];
  if (!mid.length) return { upper, lower };
  const atrVals = [];
  let atr = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const pc = i > 0 ? bars[i - 1].close : bars[i].close;
    const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc));
    atr = i < period ? (atr * i + tr) / (i + 1) : (atr * (period - 1) + tr) / period;
    atrVals.push(atr);
  }
  const offset = bars.length - mid.length;
  for (let i = 0; i < mid.length; i += 1) {
    const a = atrVals[i + offset] || 0;
    upper.push({ time: mid[i].time, value: round2(mid[i].value + mult * a) });
    lower.push({ time: mid[i].time, value: round2(mid[i].value - mult * a) });
  }
  return { upper, lower };
}

function computeReplayMacdLast(bars) {
  const e12 = computeReplayEma(bars, 12);
  const e26 = computeReplayEma(bars, 26);
  if (!e12.length || !e26.length) return null;
  const map12 = new Map(e12.map((x) => [x.time, x.value]));
  const macdLine = e26.filter((x) => map12.has(x.time)).map((x) => ({ time: x.time, close: map12.get(x.time) - x.value }));
  if (macdLine.length < 9) return null;
  const sig = computeReplayEma(macdLine, 9);
  const m = macdLine.at(-1).close;
  const s = sig.at(-1)?.value ?? 0;
  return { macd: round2(m), signal: round2(s), hist: round2(m - s) };
}

function computeReplayAtrPctLast(bars, period = 14) {
  if (bars.length <= period) return null;
  let atr = 0;
  for (let i = 1; i < bars.length; i += 1) {
    const pc = bars[i - 1].close;
    const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc));
    atr = i <= period ? (atr * (i - 1) + tr) / i : (atr * (period - 1) + tr) / period;
  }
  const c = bars.at(-1).close;
  return c > 0 ? Math.round((atr / c) * 1000) / 10 : null;
}

function detectReplayPatternAt(bars, idx) {
  if (!bars || idx < 2 || idx >= bars.length) return "Brak wyraźnej formacji świecowej (ruch w środku konsolidacji)";
  const b = bars[idx];
  const p = bars[idx - 1];
  const body = Math.abs(b.close - b.open);
  const range = Math.max(1e-6, b.high - b.low);
  const upWick = b.high - Math.max(b.open, b.close);
  const loWick = Math.min(b.open, b.close) - b.low;
  const pBody = Math.abs(p.close - p.open);
  const tags = [];

  if (b.close > b.open && p.close < p.open && b.open <= p.close && b.close >= p.open && body > pBody) {
    tags.push("Objęcie hossy (Bullish Engulfing)");
  } else if (b.close < b.open && p.close > p.open && b.open >= p.close && b.close <= p.open && body > pBody) {
    tags.push("Objęcie bessy (Bearish Engulfing)");
  }
  if (loWick >= body * 2.1 && upWick <= range * 0.25 && body / range <= 0.35) {
    tags.push("Pin Bar popytowy / Młot (odrzucenie dołka)");
  } else if (upWick >= body * 2.1 && loWick <= range * 0.25 && body / range <= 0.35) {
    tags.push("Spadająca gwiazda / Pin Bar podażowy (odrzucenie szczytu)");
  } else if (body / range < 0.12) {
    tags.push("Doji (równowaga / niezdecydowanie rynku)");
  }

  if (b.low > p.high) tags.push("Luka wzrostowa (Gap Up)");
  else if (b.high < p.low) tags.push("Luka spadkowa (Gap Down)");

  const winStart = Math.max(0, idx - 20);
  let hi20 = -Infinity, lo20 = Infinity;
  for (let j = winStart; j < idx; j += 1) {
    if (bars[j].high > hi20) hi20 = bars[j].high;
    if (bars[j].low < lo20) lo20 = bars[j].low;
  }
  if (b.close > hi20) tags.push("Wybicie powyżej 20-sesyjnego szczytu (Donchian Breakout)");
  else if (b.close < lo20) tags.push("Przełamanie 20-sesyjnego wsparcia (Breakdown)");

  return tags.length ? tags.join(" + ") : "Świeca kontynuacyjna / środek lokalnego zakresu";
}

function buildReplayTradeDebrief(trade, fullBars) {
  const entryIdx = fullBars.findIndex((b) => b.time === trade.entryTime);
  const exitIdx = fullBars.findIndex((b) => b.time === trade.exitTime);
  const sliceAtEntry = entryIdx > 0 ? fullBars.slice(0, entryIdx + 1) : fullBars.slice(0, 30);
  const ema20 = computeReplayEma(sliceAtEntry, 20).at(-1)?.value ?? null;
  const ema50 = computeReplayEma(sliceAtEntry, 50).at(-1)?.value ?? null;
  const rsi = computeReplayRsiLast(sliceAtEntry, 14);
  const atrPct = computeReplayAtrPctLast(sliceAtEntry, 14);
  const entryPattern = detectReplayPatternAt(fullBars, entryIdx);
  const exitPattern = detectReplayPatternAt(fullBars, exitIdx);

  const px = trade.entryPrice;
  const bullTrend = ema20 && ema50 ? (px >= ema20 && ema20 >= ema50) : null;
  const bearTrend = ema20 && ema50 ? (px <= ema20 && ema20 <= ema50) : null;
  const withTrend = (trade.side === "LONG" && bullTrend) || (trade.side === "SHORT" && bearTrend);
  const counterTrend = (trade.side === "LONG" && bearTrend) || (trade.side === "SHORT" && bullTrend);

  const trendTxt = withTrend
    ? `Z trendem (${trade.side} zgodny z układem EMA20/EMA50)`
    : counterTrend
      ? `Pod prąd trendu (${trade.side} przeciwko EMA20/EMA50 — wyższe ryzyko wybicia SL)`
      : "Rynek w konsolidacji / mieszane średnie EMA20 vs EMA50";

  const rsiTxt = rsi !== null
    ? (rsi >= 70 ? `RSI(14) = ${rsi} (strefa wykupienia — ryzyko korekty)`
      : rsi <= 30 ? `RSI(14) = ${rsi} (strefa wyprzedania — ryzyko odbicia)`
      : `RSI(14) = ${rsi} (strefa neutralna)`)
    : "Za mało świec na RSI(14)";

  const win = trade.pnl >= 0;
  let lesson = "";
  if (win && withTrend) {
    lesson = `Dobre zagranie z dominującym kierunkiem (${trade.rMultiple >= 0 ? "+" : ""}${trade.rMultiple}R). Połączenie trendu (EMA20/50) z dyscypliną R:R dało przewagę statystyczną.`;
  } else if (win && counterTrend) {
    lesson = `Transakcja zakończona zyskiem (+${trade.rMultiple}R), ale była grana pod prąd trendu — w dłuższym terminie takie setupy mają niższy Win Rate, więc wymagają szybszej ochrony zysku.`;
  } else if (!win && counterTrend) {
    lesson = `Kluczowa lekcja: wejście ${trade.side} nastąpiło przeciwko trendowi EMA20/50 (${trade.reason}). Przy zagraniu pod prąd poczekaj najpierw na wybicie struktury lub wyraźną formację odwrócenia.`;
  } else if (!win && rsi !== null && ((trade.side === "LONG" && rsi > 68) || (trade.side === "SHORT" && rsi < 32))) {
    lesson = `Wejście po silnym rozciągnięciu momentum (${rsiTxt}). Gonienie ceny na ekstremum często kończy się złapaniem lokalnej korekty na Stop-Lossie.`;
  } else {
    lesson = `Zamknięcie z wynikiem ${trade.rMultiple}R (${trade.reason}). Nawet poprawny setup traci w ~40–50% przypadków — sprawdź, czy wielkość pozycji i SL (ATR ${atrPct ?? "—"}%) odpowiadały zmienności waloru.`;
  }

  return {
    header: `Analiza transakcji #${trade.id || ""} · ${trade.side} · ${trade.pnl >= 0 ? "+" : ""}${trade.rMultiple}R (${trade.reason})`,
    win,
    trendTxt,
    entryPattern,
    exitPattern,
    rsiTxt,
    atrTxt: atrPct !== null ? `Zmienność dzienna ATR(14) = ${atrPct}%` : "",
    lesson,
  };
}

const REPLAY_CATALOG = [
  { id: "ema9", group: "Trend", label: "EMA 9", color: "#facc15" },
  { id: "ema20", group: "Trend", label: "EMA 20", color: "#c9a86a" },
  { id: "ema50", group: "Trend", label: "EMA 50", color: "#38bdf8" },
  { id: "sma50", group: "Trend", label: "SMA 50", color: "#94a3b8" },
  { id: "sma200", group: "Trend", label: "SMA 200", color: "#e2e8f0" },
  { id: "supertrend", group: "Trend", label: "SuperTrend (10×3)", color: "#14b89a" },
  { id: "vwap", group: "Trend", label: "VWAP (sesyjny)", color: "#f59e0b" },
  { id: "bb20", group: "Kanały", label: "Bollinger Bands (20,2)", color: "#089981" },
  { id: "donchian20", group: "Kanały", label: "Donchian (20)", color: "#a78bfa" },
  { id: "keltner20", group: "Kanały", label: "Keltner (20×2)", color: "#fb7185" },
];

const REPLAY_OVERLAY_DEFS = [
  { id: "ema20", label: "EMA 20", color: "#c9a86a" },
  { id: "ema50", label: "EMA 50", color: "#38bdf8" },
  { id: "sma200", label: "SMA 200", color: "#e2e8f0" },
  { id: "bb20", label: "Bollinger (20,2)", color: "#089981" },
  { id: "vwap", label: "VWAP", color: "#f59e0b" },
  { id: "donchian20", label: "Donchian 20", color: "#a78bfa" },
];

export function mountUltraChartStudio() {
  const root = el("ultra-replay-strategy-studio");
  if (!root || root.dataset.mounted === "1") return;
  root.dataset.mounted = "1";

  let activeBars = [];
  let activeSymbol = "GPW";
  let replayState = null;
  let replayChart = null;
  let replayCandleSeries = null;
  let replayMarkersApi = null;
  let replayPriceLines = [];
  let replayOverlaySeries = [];
  let replaySubCharts = [];
  let replayResizeObs = null;
  let replayIndicatorMode = "indicators"; // "indicators" | "price_action"
  let replayCatalogIndicators = [];
  let replayDefaultBooted = false;
  let playTimer = null;

  const tabReplayBtn = el("ultra-tab-replay");
  const tabStrategyBtn = el("ultra-tab-strategy");
  const tabMultiBtn = el("ultra-tab-multichart");
  const panelReplay = el("ultra-panel-replay");
  const panelStrategy = el("ultra-panel-strategy");
  const panelMulti = el("ultra-panel-multichart");
  const openBtn = el("open-ultra-studio");

  function switchTab(name) {
    const isReplay = name === "replay";
    const isStrat = name === "strategy";
    const isMulti = name === "multichart";
    tabReplayBtn?.classList.toggle("is-active", isReplay);
    tabStrategyBtn?.classList.toggle("is-active", isStrat);
    tabMultiBtn?.classList.toggle("is-active", isMulti);
    if (panelReplay) panelReplay.hidden = !isReplay;
    if (panelStrategy) panelStrategy.hidden = !isStrat;
    if (panelMulti) panelMulti.hidden = !isMulti;
    if (isReplay) renderReplayChart();
    else if (isStrat && window.Plotly && el("strat-equity-plot")?.classList.contains("js-plotly-plot")) {
      window.Plotly.Plots.resize(el("strat-equity-plot"));
    }
    window.dispatchEvent(new CustomEvent("hetman:ultra-tab", { detail: { tab: name } }));
  }

  tabReplayBtn?.addEventListener("click", () => switchTab("replay"));
  tabStrategyBtn?.addEventListener("click", () => switchTab("strategy"));
  tabMultiBtn?.addEventListener("click", () => switchTab("multichart"));
  openBtn?.addEventListener("click", () => {
    root.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  function stopAutoPlay() {
    if (playTimer !== null) {
      clearInterval(playTimer);
      playTimer = null;
    }
    const playBtn = el("replay-play-btn");
    if (playBtn) playBtn.textContent = "Play";
  }

  function clearReplayOverlaySeries() {
    if (replayChart && replayOverlaySeries.length) {
      for (const s of replayOverlaySeries) {
        try { replayChart.removeSeries(s); } catch (_err) {}
      }
    }
    replayOverlaySeries = [];
    if (replaySubCharts.length) {
      for (const sc of replaySubCharts) {
        try { sc.remove(); } catch (_err) {}
      }
      replaySubCharts = [];
    }
    const pHost = el("replay-indicator-panels");
    if (pHost) pHost.innerHTML = "";
    const vp = el("replay-vp-overlay");
    if (vp) {
      const ctx = vp.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, vp.width, vp.height);
    }
  }

  function addReplayLineSeries(opts) {
    const lw = window.LightweightCharts;
    if (!replayChart || !lw) return null;
    if (typeof replayChart.addSeries === "function" && lw.LineSeries) {
      return replayChart.addSeries(lw.LineSeries, opts);
    }
    if (typeof replayChart.addLineSeries === "function") {
      return replayChart.addLineSeries(opts);
    }
    return null;
  }

  function syncReplayActiveChips() {
    const box = el("replay-active-chips");
    if (!box) return;
    if (replayIndicatorMode === "price_action") {
      box.innerHTML = `<span class="replay-pa-note">Tryb Price Action — czyste świece bez nakładek</span>`;
      return;
    }
    if (!replayCatalogIndicators.length) {
      box.innerHTML = `<span class="replay-pa-note">Brak wskaźników — kliknij „+ Wskaźniki (biblioteka)” lub „Kopiuj z wykresu”</span>`;
      return;
    }
    box.innerHTML = replayCatalogIndicators.map((entry) =>
      `<button type="button" class="replay-ind-chip is-active" data-replay-remove-uid="${entry.uid}" title="Kliknij, aby usunąć z Bar Replay">`
      + `<i style="background:#d6b06a"></i>${entry.title || entry.id} <b style="opacity:.65">×</b></button>`
    ).join("");
  }

  function ensureReplayIndicatorToolbar() {
    const host = el("replay-chart-host");
    if (!host) return;
    if (!replayDefaultBooted && window.HetmanChartBridge?.makeIndicator) {
      replayDefaultBooted = true;
      if (!replayCatalogIndicators.length) {
        const defEma = window.HetmanChartBridge.makeIndicator("ema", { period: 20 });
        if (defEma) replayCatalogIndicators.push(defEma);
      }
    }

    if (!el("replay-indicator-panels")) {
      const pHost = document.createElement("div");
      pHost.id = "replay-indicator-panels";
      pHost.className = "indicator-panels replay-indicator-panels";
      host.insertAdjacentElement("afterend", pHost);
    }

    if (!el("replay-edu-debrief")) {
      const edu = document.createElement("div");
      edu.id = "replay-edu-debrief";
      edu.className = "replay-edu-debrief";
      edu.hidden = true;
      (el("replay-indicator-panels") || host).insertAdjacentElement("afterend", edu);
    }

    if (el("replay-ind-toolbar")) {
      syncReplayActiveChips();
      return;
    }

    const bar = document.createElement("div");
    bar.id = "replay-ind-toolbar";
    bar.className = "replay-ind-toolbar";
    bar.innerHTML =
      `<div class="replay-mode-group" role="group" aria-label="Tryb treningu Bar Replay">`
      + `<button type="button" class="replay-mode-btn is-active" data-replay-mode="indicators">Ze wskaźnikami</button>`
      + `<button type="button" class="replay-mode-btn" data-replay-mode="price_action">Price Action (czysty wykres)</button>`
      + `</div>`
      + `<div class="replay-lib-actions">`
      + `<button type="button" id="replay-open-full-library" class="replay-picker-trigger">+ Wskaźniki (biblioteka)</button>`
      + `<button type="button" id="replay-sync-from-main" class="replay-secondary-btn" title="Skopiuj aktywne wskaźniki i skrypty z głównego wykresu">Kopiuj z wykresu</button>`
      + `</div>`
      + `<div id="replay-active-chips" class="replay-ind-chips"></div>`
      + `<span id="replay-osc-readout" class="replay-rsi-pill">RSI(14): — · ATR: —</span>`;
    host.parentElement?.insertBefore(bar, host);
    syncReplayActiveChips();

    bar.addEventListener("click", (ev) => {
      if (ev.target.closest("#replay-open-full-library")) {
        if (window.HetmanChartBridge?.openLibraryForReplay) {
          window.HetmanChartBridge.openLibraryForReplay((entry) => {
            if (!entry) return;
            replayIndicatorMode = "indicators";
            bar.querySelectorAll("[data-replay-mode]").forEach((b) =>
              b.classList.toggle("is-active", b.dataset.replayMode === "indicators")
            );
            replayCatalogIndicators.push(entry);
            syncReplayActiveChips();
            renderReplayChart();
          });
        }
        return;
      }

      if (ev.target.closest("#replay-sync-from-main")) {
        const copied = window.HetmanChartBridge?.getMainIndicators?.() || [];
        if (copied.length) {
          replayIndicatorMode = "indicators";
          bar.querySelectorAll("[data-replay-mode]").forEach((b) =>
            b.classList.toggle("is-active", b.dataset.replayMode === "indicators")
          );
          replayCatalogIndicators = copied;
          syncReplayActiveChips();
          renderReplayChart();
        }
        return;
      }

      const mBtn = ev.target.closest("[data-replay-mode]");
      if (mBtn) {
        replayIndicatorMode = mBtn.dataset.replayMode === "price_action" ? "price_action" : "indicators";
        bar.querySelectorAll("[data-replay-mode]").forEach((b) =>
          b.classList.toggle("is-active", b.dataset.replayMode === replayIndicatorMode)
        );
        syncReplayActiveChips();
        renderReplayChart();
        return;
      }

      const rmBtn = ev.target.closest("[data-replay-remove-uid]");
      if (rmBtn) {
        const uid = rmBtn.dataset.replayRemoveUid;
        replayCatalogIndicators = replayCatalogIndicators.filter((x) => x.uid !== uid);
        syncReplayActiveChips();
        renderReplayChart();
      }
    });
  }

  function disposeReplayChart() {
    clearReplayOverlaySeries();
    if (replayResizeObs) {
      try { replayResizeObs.disconnect(); } catch (_err) {}
      replayResizeObs = null;
    }
    replayPriceLines = [];
    replayMarkersApi = null;
    replayCandleSeries = null;
    if (replayChart) {
      replayChart.remove();
      replayChart = null;
    }
  }

  function ensureReplayChart() {
    const host = el("replay-chart-host");
    const lw = window.LightweightCharts;
    if (!host || !lw) return false;
    if (replayChart && replayCandleSeries) return true;
    host.innerHTML = "";
    replayChart = lw.createChart(host, {
      width: Math.max(300, host.clientWidth || 800),
      height: 360,
      layout: { background: { color: "#08090c" }, textColor: "#cbd5e1" },
      grid: { vertLines: { color: "rgba(148,163,184,0.08)" }, horzLines: { color: "rgba(148,163,184,0.08)" } },
      timeScale: { borderColor: "rgba(148,163,184,0.2)" },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.22 } },
    });
    const opts = {
      upColor: "#14b89a",
      downColor: "#f4506a",
      wickUpColor: "#14b89a",
      wickDownColor: "#f4506a",
      borderVisible: false,
    };
    if (typeof replayChart.addSeries === "function" && lw.CandlestickSeries) {
      replayCandleSeries = replayChart.addSeries(lw.CandlestickSeries, opts);
    } else if (typeof replayChart.addCandlestickSeries === "function") {
      replayCandleSeries = replayChart.addCandlestickSeries(opts);
    }
    if (replayCandleSeries && typeof lw.createSeriesMarkers === "function") {
      replayMarkersApi = lw.createSeriesMarkers(replayCandleSeries, []);
    }
    host.style.position = "relative";
    if (!el("replay-vp-overlay")) {
      const vp = document.createElement("canvas");
      vp.id = "replay-vp-overlay";
      vp.className = "volume-profile-overlay";
      vp.setAttribute("aria-hidden", "true");
      host.appendChild(vp);
    }
    try {
      replayChart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
        if (!r || !replaySubCharts.length) return;
        for (const sc of replaySubCharts) {
          try { sc.timeScale().setVisibleLogicalRange(r); } catch (_err) {}
        }
      });
    } catch (_err) {}
    ensureReplayIndicatorToolbar();
    if (typeof ResizeObserver !== "undefined" && host) {
      replayResizeObs = new ResizeObserver(() => {
        if (replayChart && host.clientWidth > 200) {
          replayChart.applyOptions({ width: host.clientWidth });
          for (const sc of replaySubCharts) {
            try { sc.applyOptions({ width: host.clientWidth }); } catch (_err) {}
          }
        }
      });
      replayResizeObs.observe(host);
    }
    return Boolean(replayCandleSeries);
  }

  function renderReplayChart() {
    if (!replayState || !ensureReplayChart()) return;
    ensureReplayIndicatorToolbar();
    const hostEl = el("replay-chart-host");
    if (replayChart && hostEl && hostEl.clientWidth > 200) {
      replayChart.applyOptions({ width: hostEl.clientWidth });
    }
    const vis = getVisibleBars(replayState);
    replayCandleSeries.setData(
      vis.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })),
    );

    // Wskazniki Replay liczone scisle na vis (0..cursor — zero lookahead bias!)
    // Przechwytujemy nowo dodane serie na replayChart zeby je czysto usunac przed kolejnym krokiem
    clearReplayOverlaySeries();
    const lw = window.LightweightCharts;
    if (lw?.HistogramSeries && vis.some((b) => toNum(b.volume, 0) > 0)) {
      try {
        const vSer = replayChart.addSeries(lw.HistogramSeries, {
          priceScaleId: "replay-vol",
          priceFormat: { type: "volume" },
          lastValueVisible: false,
          priceLineVisible: false,
        });
        vSer.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
        vSer.setData(vis.map((b) => ({
          time: b.time,
          value: toNum(b.volume, 0),
          color: b.close >= b.open ? "rgba(20,184,154,0.28)" : "rgba(244,80,106,0.28)",
        })));
        replayOverlaySeries.push(vSer);
      } catch (_err) {}
    }

    let replayIndMarkers = [];
    const oscPill = el("replay-osc-readout");
    if (replayIndicatorMode === "indicators") {
      if (oscPill) {
        const rsiVal = computeReplayRsiLast(vis, 14);
        const atrPct = computeReplayAtrPctLast(vis, 14);
        oscPill.textContent = `RSI(14): ${rsiVal !== null ? rsiVal.toFixed(1) : "—"} · ATR: ${atrPct !== null ? `${atrPct}%` : "—"}`;
        oscPill.hidden = false;
      }

      if (window.HetmanChartBridge?.renderIndicatorsOnReplayChart && replayCatalogIndicators.length) {
        const origAdd = replayChart.addSeries.bind(replayChart);
        replayChart.addSeries = (...args) => {
          const created = origAdd(...args);
          if (created) replayOverlaySeries.push(created);
          return created;
        };
        try {
          const res = window.HetmanChartBridge.renderIndicatorsOnReplayChart({
            chart: replayChart,
            series: replayCandleSeries,
            bars: vis,
            panelHost: el("replay-indicator-panels"),
            vpCanvas: el("replay-vp-overlay"),
            indicators: replayCatalogIndicators,
          });
          replaySubCharts = res?.subCharts || [];
          replayIndMarkers = res?.markers || [];
          const visRange = replayChart.timeScale().getVisibleLogicalRange();
          if (visRange && replaySubCharts.length) {
            replaySubCharts.forEach((sc) => {
              try { sc.timeScale().setVisibleLogicalRange(visRange); } catch (_e) {}
            });
          }
        } finally {
          replayChart.addSeries = origAdd;
        }
      }
    } else if (oscPill) {
      oscPill.hidden = true;
    }

    // Edukacyjny debrief po zamknieciu transakcji (dlaczego tak sie stalo + wykryta formacja)
    const eduBox = el("replay-edu-debrief");
    if (eduBox) {
      const lastTrade = replayState.trades?.at(-1);
      if (!lastTrade) {
        eduBox.hidden = true;
      } else {
        const d = buildReplayTradeDebrief(lastTrade, replayState.fullBars);
        eduBox.hidden = false;
        eduBox.className = `replay-edu-debrief ${d.win ? "is-win" : "is-loss"}`;
        eduBox.innerHTML =
          `<div class="replay-edu-head"><strong>${d.header}</strong><span>Moduł edukacyjny · analiza po zagraniu</span></div>`
          + `<ul class="replay-edu-list">`
          + `<li><strong>Trend przy wejściu:</strong> ${d.trendTxt}.</li>`
          + `<li><strong>Formacja / struktura (wejście → wyjście):</strong> ${d.entryPattern} &rarr; ${d.exitPattern}.</li>`
          + `<li><strong>Momentum i ryzyko:</strong> ${d.rsiTxt}${d.atrTxt ? ` · ${d.atrTxt}` : ""}.</li>`
          + `<li><strong>Wniosek do zapamiętania:</strong> ${d.lesson}</li>`
          + `</ul>`;
      }
    }

    for (const pl of replayPriceLines) {
      try {
        replayCandleSeries.removePriceLine(pl);
      } catch (_err) {
        // Ignore already removed lines
      }
    }
    replayPriceLines = [];

    if (replayState.position) {
      const p = replayState.position;
      replayPriceLines.push(
        replayCandleSeries.createPriceLine({ price: p.entryPrice, color: "#38bdf8", lineWidth: 1, lineStyle: 0, title: `${p.side} @ ${p.entryPrice.toFixed(2)}` }),
        replayCandleSeries.createPriceLine({ price: p.stopLoss, color: "#ef4444", lineWidth: 1, lineStyle: 2, title: `SL ${p.stopLoss.toFixed(2)}` }),
        replayCandleSeries.createPriceLine({ price: p.takeProfit, color: "#10b981", lineWidth: 1, lineStyle: 2, title: `TP ${p.takeProfit.toFixed(2)}` }),
      );
    }

    const markers = Array.isArray(replayIndMarkers) ? [...replayIndMarkers] : [];
    for (const t of replayState.trades) {
      markers.push({
        time: t.entryTime,
        position: t.side === "LONG" ? "belowBar" : "aboveBar",
        color: t.side === "LONG" ? "#38bdf8" : "#f59e0b",
        shape: t.side === "LONG" ? "arrowUp" : "arrowDown",
        text: t.side,
      });
      markers.push({
        time: t.exitTime,
        position: t.side === "LONG" ? "aboveBar" : "belowBar",
        color: t.pnl >= 0 ? "#34d399" : "#f87171",
        shape: t.side === "LONG" ? "arrowDown" : "arrowUp",
        text: `${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple}R`,
      });
    }
    markers.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    if (replayMarkersApi) replayMarkersApi.setMarkers(markers);
    else if (typeof replayCandleSeries.setMarkers === "function") replayCandleSeries.setMarkers(markers);
  }

  function renderReplayUi() {
    if (!replayState) return;
    const stats = computeReplayStats(replayState);
    const bar = replayState.fullBars[replayState.cursor];
    const statusEl = el("replay-status-bar");
    if (statusEl && bar) {
      const posTxt = replayState.position
        ? ` | Otwarta pozycja: ${replayState.position.side} ${replayState.position.shares} szt. @ ${replayState.position.entryPrice.toFixed(2)} (SL ${replayState.position.stopLoss.toFixed(2)}, TP ${replayState.position.takeProfit.toFixed(2)})`
        : " | Brak otwartej pozycji";
      statusEl.textContent = `${activeSymbol} — Świeca ${replayState.cursor + 1}/${replayState.fullBars.length} (${bar.time}) | Kurs: ${bar.close.toFixed(2)}${posTxt}`;
    }

    const kpiHost = el("replay-kpi-grid");
    if (kpiHost) {
      const cards = [
        ["Kapitał bieżący", fmtPln(stats.equity), stats.netPnl >= 0 ? "is-pos" : "is-neg"],
        ["Wynik netto", `${fmtPln(stats.netPnl)} (${fmtSigned(stats.netReturnPct)})`, stats.netPnl >= 0 ? "is-pos" : "is-neg"],
        ["Win Rate", `${stats.winRatePct.toFixed(1)}% (${stats.tradeCount})`, ""],
        ["Średnie R-Multiple", `${stats.avgR >= 0 ? "+" : ""}${stats.avgR.toFixed(2)}R`, stats.avgR >= 0 ? "is-pos" : "is-neg"],
        ["Profit Factor", stats.profitFactor.toFixed(2), ""],
        ["Max Drawdown", `-${stats.maxDrawdownPct.toFixed(2)}%`, stats.maxDrawdownPct > 10 ? "is-neg" : ""],
      ];
      kpiHost.innerHTML = cards
        .map(([lbl, val, cls]) => `<div class="ultra-kpi-card"><div class="ultra-kpi-label">${lbl}</div><div class="ultra-kpi-val ${cls}">${val}</div></div>`)
        .join("");
    }

    const tbody = el("replay-trades-body");
    if (tbody) {
      if (!replayState.trades.length) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#94a3b8;">Brak zamkniętych zagrań — otwórz pozycję LONG lub SHORT i przewiń świece.</td></tr>';
      } else {
        tbody.innerHTML = replayState.trades
          .slice()
          .reverse()
          .map((t) => {
            const cls = t.pnl >= 0 ? "is-pos" : "is-neg";
            const pill = t.side === "LONG" ? "ultra-pill-long" : "ultra-pill-short";
            return `<tr><td>#${t.id}</td><td><span class="ultra-pill ${pill}">${t.side}</span></td><td>${t.entryTime}</td><td>${t.entryPrice.toFixed(2)}</td><td>${t.exitTime}</td><td>${t.exitPrice.toFixed(2)}</td><td class="${cls}">${fmtPln(t.pnl)}</td><td class="${cls}">${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple.toFixed(2)}R</td><td>${t.reason}</td></tr>`;
          })
          .join("");
      }
    }
    renderReplayChart();
  }

  function initReplayFromControls() {
    stopAutoPlay();
    if (!activeBars.length) return;
    const startPct = Math.max(20, Math.min(90, toNum(el("replay-start-pct")?.value, 65)));
    const startIndex = Math.max(15, Math.min(activeBars.length - 2, Math.floor((activeBars.length * startPct) / 100)));
    replayState = createReplayState(activeBars, {
      startIndex,
      initialCapital: toNum(el("replay-capital")?.value, 100000),
      commissionPct: toNum(el("replay-comm")?.value, 0.19),
    });
    renderReplayUi();
  }

  el("replay-reset-btn")?.addEventListener("click", initReplayFromControls);
  el("replay-step1-btn")?.addEventListener("click", () => {
    if (!replayState) return;
    stepReplay(replayState, 1);
    renderReplayUi();
  });
  el("replay-step5-btn")?.addEventListener("click", () => {
    if (!replayState) return;
    stepReplay(replayState, 5);
    renderReplayUi();
  });
  el("replay-play-btn")?.addEventListener("click", () => {
    if (playTimer !== null) {
      stopAutoPlay();
      return;
    }
    if (!replayState) return;
    const btn = el("replay-play-btn");
    if (btn) btn.textContent = "Pauza";
    playTimer = setInterval(() => {
      if (!replayState || replayState.cursor >= replayState.fullBars.length - 1) {
        stopAutoPlay();
        return;
      }
      stepReplay(replayState, 1);
      renderReplayUi();
    }, 650);
  });

  function openReplayAction(side) {
    if (!replayState) return;
    openReplayTrade(replayState, {
      side,
      riskPct: toNum(el("replay-risk-pct")?.value, 1.0),
      slAtrMult: toNum(el("replay-sl-atr")?.value, 2.0),
      tpR: toNum(el("replay-tp-r")?.value, 2.0),
    });
    renderReplayUi();
  }

  el("replay-buy-btn")?.addEventListener("click", () => openReplayAction("LONG"));
  el("replay-sell-btn")?.addEventListener("click", () => openReplayAction("SHORT"));
  el("replay-close-btn")?.addEventListener("click", () => {
    if (!replayState) return;
    closeReplayTrade(replayState, "MANUAL");
    renderReplayUi();
  });

  // --- Strategy Tester UI ---
  function runAndRenderStrategy() {
    if (!activeBars.length) return;
    const stratId = el("strat-select")?.value || "ema_cross";
    const result = runStrategyBacktest(activeBars, {
      strategy: stratId,
      fastPeriod: toNum(el("strat-fast")?.value, 12),
      slowPeriod: toNum(el("strat-slow")?.value, 26),
      slAtrMult: toNum(el("strat-sl-atr")?.value, 2.0),
      tpR: toNum(el("strat-tp-r")?.value, 2.5),
      commissionPct: toNum(el("strat-comm")?.value, 0.19),
      slippageBps: toNum(el("strat-slippage")?.value, 5),
      direction: el("strat-direction")?.value || "long_only",
      initialCapital: toNum(el("strat-capital")?.value, 100000),
    });

    const m = result.metrics;
    const statusEl = el("strat-status-bar");
    if (statusEl) {
      statusEl.textContent = `${activeSymbol} | Strategia: ${stratId} | Świec: ${activeBars.length} | Transakcje: ${m.tradeCount} | Ekspozycja rynkowa: ${m.exposurePct.toFixed(1)}% | Zapłacone prowizje: ${fmtPln(m.totalCommission)}`;
    }

    const kpiHost = el("strat-kpi-grid");
    if (kpiHost) {
      const cards = [
        ["Zwrot strategii", fmtSigned(m.totalReturnPct), m.totalReturnPct >= 0 ? "is-pos" : "is-neg"],
        ["Buy & Hold", fmtSigned(m.buyHoldReturnPct), m.buyHoldReturnPct >= 0 ? "is-pos" : "is-neg"],
        ["Alpha vs B&H", fmtSigned(m.alphaPct), m.alphaPct >= 0 ? "is-pos" : "is-neg"],
        ["Max Drawdown", `-${m.maxDrawdownPct.toFixed(2)}%`, m.maxDrawdownPct > 20 ? "is-neg" : ""],
        ["Sharpe / Sortino", `${m.sharpe.toFixed(2)} / ${m.sortino.toFixed(2)}`, m.sharpe >= 1 ? "is-pos" : ""],
        ["Profit Factor", m.profitFactor.toFixed(2), m.profitFactor >= 1.3 ? "is-pos" : ""],
        ["Win Rate", `${m.winRatePct.toFixed(1)}% (${m.tradeCount})`, ""],
        ["Expectancy (R)", `${m.expectancyR >= 0 ? "+" : ""}${m.expectancyR.toFixed(2)}R`, m.expectancyR >= 0 ? "is-pos" : "is-neg"],
      ];
      kpiHost.innerHTML = cards
        .map(([lbl, val, cls]) => `<div class="ultra-kpi-card"><div class="ultra-kpi-label">${lbl}</div><div class="ultra-kpi-val ${cls}">${val}</div></div>`)
        .join("");
    }

    const plotEl = el("strat-equity-plot");
    if (plotEl && window.Plotly && result.equityCurve.length) {
      const times = result.equityCurve.map((p) => p.time);
      const eqVals = result.equityCurve.map((p) => p.equity);
      const bhVals = result.equityCurve.map((p) => p.buyHold);
      const ddVals = result.equityCurve.map((p) => p.drawdownPct);
      window.Plotly.newPlot(
        plotEl,
        [
          { x: times, y: eqVals, type: "scatter", mode: "lines", name: "Strategia (PLN)", line: { color: "#38bdf8", width: 2.2 } },
          { x: times, y: bhVals, type: "scatter", mode: "lines", name: "Buy & Hold (PLN)", line: { color: "#94a3b8", width: 1.5, dash: "dot" } },
          { x: times, y: ddVals, type: "scatter", mode: "lines", fill: "tozeroy", name: "Drawdown %", yaxis: "y2", line: { color: "rgba(239,68,68,0.65)", width: 1 }, fillcolor: "rgba(239,68,68,0.16)" },
        ],
        {
          margin: { l: 58, r: 52, t: 24, b: 36 },
          paper_bgcolor: "#090f1c",
          plot_bgcolor: "#090f1c",
          font: { color: "#cbd5e1", size: 11 },
          legend: { orientation: "h", y: 1.12 },
          xaxis: { gridcolor: "rgba(148,163,184,0.08)" },
          yaxis: { title: "Kapitał (PLN)", gridcolor: "rgba(148,163,184,0.08)" },
          yaxis2: { title: "DD %", overlaying: "y", side: "right", showgrid: false, range: [-Math.max(15, m.maxDrawdownPct * 1.4), 5] },
        },
        { responsive: true, displayModeBar: false },
      );
    }

    const tbody = el("strat-trades-body");
    if (tbody) {
      if (!result.trades.length) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#94a3b8;">Strategia nie wygenerowała transakcji dla tych parametrów.</td></tr>';
      } else {
        tbody.innerHTML = result.trades
          .slice()
          .reverse()
          .map((t) => {
            const cls = t.pnl >= 0 ? "is-pos" : "is-neg";
            const pill = t.side === "LONG" ? "ultra-pill-long" : "ultra-pill-short";
            return `<tr><td>#${t.id}</td><td><span class="ultra-pill ${pill}">${t.side}</span></td><td>${t.entryTime}</td><td>${t.entryPrice.toFixed(2)}</td><td>${t.exitTime}</td><td>${t.exitPrice.toFixed(2)}</td><td class="${cls}">${fmtPln(t.pnl)} (${fmtSigned(t.pnlPct)})</td><td class="${cls}">${t.rMultiple >= 0 ? "+" : ""}${t.rMultiple.toFixed(2)}R</td><td>${t.reason}</td></tr>`;
          })
          .join("");
      }
    }
  }

  el("strat-select")?.addEventListener("change", (ev) => {
    const def = STRATEGY_CATALOG.find((s) => s.id === ev.target.value);
    if (def) {
      const f = el("strat-fast");
      const s = el("strat-slow");
      if (f) f.value = String(def.fastDefault);
      if (s) s.value = String(def.slowDefault);
    }
    runAndRenderStrategy();
  });
  el("strat-run-btn")?.addEventListener("click", runAndRenderStrategy);

  function syncFromChartEvent(detail) {
    if (!detail || !Array.isArray(detail.bars) || detail.bars.length < 20) return;
    activeBars = normalizeOhlcBars(detail.bars);
    activeSymbol = detail.record?.ticker || detail.record?.symbol || detail.record?.name || "GPW";
    const sub = el("ultra-studio-symbol");
    if (sub) sub.textContent = `${activeSymbol} (${activeBars.length} świec)`;
    disposeReplayChart();
    initReplayFromControls();
    runAndRenderStrategy();
  }

  window.addEventListener("hetman:chart-data", (ev) => syncFromChartEvent(ev.detail));
  if (window.__hetmanLastChartData) {
    syncFromChartEvent(window.__hetmanLastChartData);
  }
}

// HETMAN_DOCK_TOGGLE_FIX_V2
if (typeof document !== "undefined") {
  const _bindDockV2 = () => {
    const openBtn = document.getElementById("open-ultra-studio");
    const closeBtn = document.getElementById("close-ultra-studio");
    const studio = document.getElementById("ultra-replay-strategy-studio");
    if (!studio || studio.dataset.dockFixV2 === "1") return;
    studio.dataset.dockFixV2 = "1";
    openBtn?.addEventListener("click", (ev) => {
      const wasHidden = Boolean(studio.hidden);
      if (wasHidden) {
        // Przy otwieraniu NIE blokujemy propagacji, zeby oryginalny init/render Replay normalnie ruszyl
        studio.hidden = false;
        openBtn.setAttribute("aria-expanded", "true");
        setTimeout(() => {
          studio.scrollIntoView({ behavior: "smooth", block: "start" });
          window.dispatchEvent(new Event("resize"));
        }, 60);
      } else {
        // Przy zamykaniu blokujemy, zeby stary handler nie przewijal do ukrytego docka
        ev.preventDefault();
        ev.stopImmediatePropagation();
        studio.hidden = true;
        openBtn.setAttribute("aria-expanded", "false");
        setTimeout(() => window.dispatchEvent(new Event("resize")), 40);
      }
    }, true);
    closeBtn?.addEventListener("click", () => {
      studio.hidden = true;
      if (openBtn) openBtn.setAttribute("aria-expanded", "false");
      setTimeout(() => window.dispatchEvent(new Event("resize")), 40);
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", _bindDockV2);
  } else {
    _bindDockV2();
  }
}
