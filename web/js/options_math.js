/**
 * Silnik wyceny opcji europejskich Black-Scholes-Merton (z dywidenda q),
 * Greki 1. i 2. rzedu, hybrydowy solver Implied Volatility oraz silnik strategii wielonogowych.
 */

const INV_SQRT_2PI = 0.3989422804014327;

export function normPdf(x) {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
}

export function normCdf(x) {
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.2316419 * ax);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const p = normPdf(ax) * poly;
  return x >= 0 ? 1 - p : p;
}

/**
 * Pelna wycena Black-Scholes-Merton dla pojedynczej opcji (call lub put).
 * r, q, sigma w ulamkach dziesietnych (np. 0.0375 = 3.75%, 0.22 = 22%).
 * T w latach (np. 30 / 365).
 */
export function bsmOption({ spot, strike, years, rate, dividend = 0, vol, type = "call" }) {
  const S = Number(spot);
  const K = Number(strike);
  const T = Math.max(0, Number(years));
  const r = Number(rate);
  const q = Number(dividend || 0);
  const sigma = Math.max(0, Number(vol));
  const isCall = String(type).toLowerCase() !== "put";

  if (!(S > 0 && K > 0)) {
    throw new RangeError("Spot i Strike muszą być dodatnie.");
  }

  const intrinsic = isCall ? Math.max(0, S - K) : Math.max(0, K - S);

  if (T <= 1e-9 || sigma <= 1e-9) {
    const discS = S * Math.exp(-q * T);
    const discK = K * Math.exp(-r * T);
    const price = isCall ? Math.max(0, discS - discK) : Math.max(0, discK - discS);
    const itm = isCall ? S > K : S < K;
    return {
      price,
      intrinsic,
      timeValue: Math.max(0, price - intrinsic),
      d1: null,
      d2: null,
      probItm: itm ? 1 : (S === K ? 0.5 : 0),
      delta: isCall ? (itm ? 1 : 0) : (itm ? -1 : 0),
      gamma: 0,
      vega: 0,
      theta: 0,
      rho: 0,
      vanna: 0,
      volga: 0,
    };
  }

  const sqrtT = Math.sqrt(T);
  const discQ = Math.exp(-q * T);
  const discR = Math.exp(-r * T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const pdf1 = normPdf(d1);
  const nd1 = normCdf(d1);
  const nd2 = normCdf(d2);

  const price = isCall
    ? S * discQ * nd1 - K * discR * nd2
    : K * discR * normCdf(-d2) - S * discQ * normCdf(-d1);

  const delta = isCall ? discQ * nd1 : discQ * (nd1 - 1);
  const gamma = (discQ * pdf1) / (S * sigma * sqrtT);
  const vegaRaw = S * discQ * pdf1 * sqrtT; // na +100% IV
  const vega = vegaRaw / 100;               // na +1 p.p. IV

  const thetaAnnual = isCall
    ? (-S * discQ * pdf1 * sigma) / (2 * sqrtT) - r * K * discR * nd2 + q * S * discQ * nd1
    : (-S * discQ * pdf1 * sigma) / (2 * sqrtT) + r * K * discR * normCdf(-d2) - q * S * discQ * normCdf(-d1);
  const theta = thetaAnnual / 365;          // na 1 dzien kalendarzowy

  const rhoRaw = isCall ? K * T * discR * nd2 : -K * T * discR * normCdf(-d2);
  const rho = rhoRaw / 100;                 // na +1 p.p. stopy r

  const vanna = (-discQ * pdf1 * (d2 / sigma)) / 100;
  const volga = (vegaRaw * ((d1 * d2) / sigma)) / 10000;

  return {
    price,
    intrinsic,
    timeValue: Math.max(0, price - intrinsic),
    d1,
    d2,
    probItm: isCall ? nd2 : normCdf(-d2),
    delta,
    gamma,
    vega,
    theta,
    rho,
    vanna,
    volga,
  };
}

/**
 * Hybrydowy solver Implied Volatility (Newton-Raphson z bezpiecznikiem bisekcji).
 * Zwraca zmiennosc roczna (ulamek) albo null, jesli cena lezy poza granicami arbitrazu.
 */
export function impliedVolatility({ marketPrice, spot, strike, years, rate, dividend = 0, type = "call" }) {
  const target = Number(marketPrice);
  const S = Number(spot);
  const K = Number(strike);
  const T = Number(years);
  const r = Number(rate);
  const q = Number(dividend || 0);
  const isCall = String(type).toLowerCase() !== "put";

  if (!(target > 0 && S > 0 && K > 0 && T > 0)) return null;

  const discS = S * Math.exp(-q * T);
  const discK = K * Math.exp(-r * T);
  const lowerBound = isCall ? Math.max(0, discS - discK) : Math.max(0, discK - discS);
  const upperBound = isCall ? discS : discK;
  if (target <= lowerBound + 1e-8 || target >= upperBound - 1e-8) return null;

  let lo = 1e-5;
  let hi = 5.0;
  let sigma = Math.min(Math.max(Math.sqrt((2 * Math.PI) / T) * (target / S), 0.05), 1.5);

  for (let i = 0; i < 80; i += 1) {
    const res = bsmOption({ spot: S, strike: K, years: T, rate: r, dividend: q, vol: sigma, type });
    const diff = res.price - target;
    if (Math.abs(diff) < 1e-7) return sigma;

    if (diff > 0) hi = sigma;
    else lo = sigma;

    const vegaRaw = res.vega * 100;
    const next = vegaRaw > 1e-8 ? sigma - diff / vegaRaw : NaN;
    if (Number.isFinite(next) && next > lo && next < hi) {
      sigma = next;
    } else {
      sigma = 0.5 * (lo + hi);
    }
    if (hi - lo < 1e-8) return sigma;
  }
  return sigma;
}

/**
 * Wylicza historyczna zmiennosc zannualizowana HV z tablicy cen zamkniecia.
 */
export function historicalVolatility(closes, window = 20) {
  if (!Array.isArray(closes) || closes.length < window + 1) return null;
  const slice = closes.slice(-(window + 1)).map(Number).filter((v) => v > 0);
  if (slice.length < window + 1) return null;
  const rets = [];
  for (let i = 1; i < slice.length; i += 1) {
    rets.push(Math.log(slice[i] / slice[i - 1]));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, rets.length - 1);
  return Math.sqrt(variance * 252);
}

/**
 * Zwraca teoretyczny usmiech zmiennosci (skew + wypuklosc) dla zadanego strike'u.
 */
export function smileVolatility(baseVol, spot, strike, years, { skew = -0.18, curvature = 0.25 } = {}) {
  const m = Math.log(strike / spot) / Math.max(0.15, Math.sqrt(Math.max(years, 1 / 365)));
  const shifted = baseVol * (1 + skew * m + curvature * m * m);
  return Math.max(0.05, Math.min(2.0, shifted));
}

/**
 * Wycenia pojedyncza noge strategii (call, put lub stock) w zadanej cenie spot i czasie T.
 */
export function evaluateLeg(leg, { spot, years, rate, dividend = 0, volShift = 0, multiplier = 1 }) {
  const dir = leg.side === "short" ? -1 : 1;
  const qty = Math.max(1, Number(leg.qty || 1));
  const scale = dir * qty * multiplier;

  if (leg.type === "stock") {
    const entry = Number(leg.entryPrice ?? spot);
    return {
      value: spot * scale,
      pnl: (spot - entry) * scale,
      delta: scale,
      gamma: 0,
      vega: 0,
      theta: 0,
      rho: 0,
    };
  }

  const legVol = Math.max(0.005, Number(leg.iv) + Number(volShift || 0));
  const res = bsmOption({
    spot,
    strike: leg.strike,
    years: Math.max(0, years),
    rate,
    dividend,
    vol: legVol,
    type: leg.type,
  });
  const entry = Number(leg.entryPrice);
  return {
    value: res.price * scale,
    pnl: (res.price - entry) * scale,
    delta: res.delta * scale,
    gamma: res.gamma * scale,
    vega: res.vega * scale,
    theta: res.theta * scale,
    rho: res.rho * scale,
  };
}

/**
 * Ocenia cala strategie wielonogowa: koszt netto, P&L na wygasnieciu, punkty breakeven,
 * max zysk/strata, prawdopodobienstwo zysku (PoP) i zagregowane Greki.
 */
export function evaluateStrategy(legs, { spot, rate, dividend = 0, baseVol = 0.22, multiplier = 1, horizonYears = null }) {
  const activeLegs = (legs || []).filter((l) => l && l.active !== false);
  if (!activeLegs.length) {
    return {
      netCost: 0,
      greeks: { delta: 0, gamma: 0, vega: 0, theta: 0, rho: 0 },
      breakevens: [],
      maxProfit: 0,
      maxLoss: 0,
      unboundedProfit: false,
      unboundedLoss: false,
      pop: null,
    };
  }

  const optionLegs = activeLegs.filter((l) => l.type !== "stock");
  const minYears = horizonYears != null
    ? Math.max(1 / 365, Number(horizonYears))
    : optionLegs.length
      ? Math.min(...optionLegs.map((l) => Math.max(1 / 365, Number(l.dte || 30) / 365)))
      : 30 / 365;

  // Koszt wejscia (dodatni = debet / placisz, ujemny = kredyt / otrzymujesz premie)
  const netCost = activeLegs.reduce((sum, leg) => {
    const dir = leg.side === "short" ? -1 : 1;
    return sum + dir * Number(leg.qty || 1) * Number(leg.entryPrice || 0) * multiplier;
  }, 0);

  // Greki na dzis
  const greeks = { delta: 0, gamma: 0, vega: 0, theta: 0, rho: 0 };
  activeLegs.forEach((leg) => {
    const y = leg.type === "stock" ? 0 : Math.max(1 / 365, Number(leg.dte || 30) / 365);
    const ev = evaluateLeg(leg, { spot, years: y, rate, dividend, multiplier });
    greeks.delta += ev.delta;
    greeks.gamma += ev.gamma;
    greeks.vega += ev.vega;
    greeks.theta += ev.theta;
    greeks.rho += ev.rho;
  });

  const pnlAtExpiry = (sTest) => activeLegs.reduce((sum, leg) => {
    const remY = leg.type === "stock" ? 0 : Math.max(0, (Number(leg.dte || 30) / 365) - minYears);
    return sum + evaluateLeg(leg, { spot: sTest, years: remY, rate, dividend, multiplier }).pnl;
  }, 0);

  // Siatka punktow krytycznych (0.01*S, wszystkie strike'i, gęsta siatka do 2.2*S)
  const strikes = optionLegs.map((l) => Number(l.strike)).filter((v) => v > 0);
  const loS = Math.max(0.01, Math.min(spot * 0.4, ...(strikes.length ? strikes.map((k) => k * 0.5) : [spot * 0.4])));
  const hiS = Math.max(spot * 1.8, ...(strikes.length ? strikes.map((k) => k * 1.5) : [spot * 1.8]));
  const grid = [];
  const N = 260;
  for (let i = 0; i <= N; i += 1) grid.push(loS + ((hiS - loS) * i) / N);
  strikes.forEach((k) => { grid.push(k); grid.push(Math.max(0.01, k - 0.01)); grid.push(k + 0.01); });
  grid.sort((a, b) => a - b);

  const vals = grid.map((s) => ({ s, pnl: pnlAtExpiry(s) }));
  let maxProfit = -Infinity;
  let maxLoss = Infinity;
  vals.forEach((pt) => {
    if (pt.pnl > maxProfit) maxProfit = pt.pnl;
    if (pt.pnl < maxLoss) maxLoss = pt.pnl;
  });

  // Sprawdz nachylenie w prawo (czy zysk lub strata jest nieograniczona przy S -> inf)
  const slopeHigh = pnlAtExpiry(hiS * 1.25) - pnlAtExpiry(hiS);
  const unboundedProfit = slopeHigh > 1e-4 * multiplier;
  const unboundedLoss = slopeHigh < -1e-4 * multiplier;

  // Wyznaczanie punktow breakeven (zmiana znaku P&L na wygasnieciu)
  const breakevens = [];
  for (let i = 1; i < vals.length; i += 1) {
    const a = vals[i - 1];
    const b = vals[i];
    if (Math.abs(a.pnl) < 1e-6) {
      if (!breakevens.length || Math.abs(a.s - breakevens.at(-1)) > spot * 0.002) breakevens.push(a.s);
    } else if ((a.pnl < 0 && b.pnl > 0) || (a.pnl > 0 && b.pnl < 0)) {
      // Bisekcja dla dokladnego pierwiastka
      let l = a.s;
      let rS = b.s;
      let pl = a.pnl;
      for (let it = 0; it < 28; it += 1) {
        const mid = 0.5 * (l + rS);
        const pm = pnlAtExpiry(mid);
        if ((pl < 0 && pm < 0) || (pl > 0 && pm > 0)) { l = mid; pl = pm; }
        else rS = mid;
      }
      const root = 0.5 * (l + rS);
      if (!breakevens.length || Math.abs(root - breakevens.at(-1)) > spot * 0.002) breakevens.push(root);
    }
  }

  // Przyblizone Probability of Profit (PoP) z calkowania rozkladu lognormalnego w horyzoncie minYears
  const effVol = optionLegs.length
    ? optionLegs.reduce((s, l) => s + Number(l.iv || baseVol), 0) / optionLegs.length
    : baseVol;
  const sigT = Math.max(1e-4, effVol * Math.sqrt(minYears));
  const muLn = Math.log(spot) + (rate - dividend - 0.5 * effVol * effVol) * minYears;
  let pop = 0;
  const zMin = -4.2;
  const zMax = 4.2;
  const zSteps = 160;
  const dz = (zMax - zMin) / zSteps;
  for (let i = 0; i < zSteps; i += 1) {
    const z = zMin + (i + 0.5) * dz;
    const sT = Math.exp(muLn + sigT * z);
    if (pnlAtExpiry(sT) > 0) pop += normPdf(z) * dz;
  }

  return {
    netCost,
    greeks,
    breakevens,
    maxProfit,
    maxLoss,
    unboundedProfit,
    unboundedLoss,
    pop: Math.max(0, Math.min(1, pop)),
    horizonYears: minYears,
    pnlAtExpiry,
  };
}
