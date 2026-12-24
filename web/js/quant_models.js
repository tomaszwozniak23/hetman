/**
 * Zaawansowane modele ilosciowe inspirowane architektura tf-quant-finance:
 *  - SABR (Hagan et al. 2002) — analityczna zmiennosc implikowana i skew
 *  - Cox-Ross-Rubinstein (CRR) — wycena opcji amerykanskich + Early Exercise Premium
 *  - Heston Stochastic Volatility (Full Truncation Euler) vs GBM
 *  - Monte Carlo z Antithetic Variates + Common Random Numbers dla opcji egzotycznych
 */

import { bsmOption, normCdf } from "./options_math.js?v=1";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxMullerPair(rng) {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const mag = Math.sqrt(-2 * Math.log(u1));
  const ang = 2 * Math.PI * u2;
  return [mag * Math.cos(ang), mag * Math.sin(ang)];
}

/**
 * Przelicza intuicyjna zmiennosc ATM (np. 0.22) na parametr skali alpha w modelu SABR.
 */
export function sabrAlphaFromAtm(atmVol, forward, beta = 0.5) {
  return Math.max(1e-5, Number(atmVol) * Math.pow(Math.max(1e-6, Number(forward)), 1 - Number(beta)));
}

/**
 * Aproksymacja Hagana (2002) zmiennosci implikowanej Blacka dla modelu SABR.
 * Zwraca roczna zmiennosc implikowana (ulamek dziesietny, np. 0.235).
 */
export function sabrImpliedVol({ forward, strike, years, alpha, beta = 0.5, rho = -0.3, nu = 0.4 }) {
  const F = Number(forward);
  const K = Number(strike);
  const T = Math.max(1e-6, Number(years));
  const a = Math.max(1e-6, Number(alpha));
  const b = Math.max(0, Math.min(1, Number(beta)));
  const r = Math.max(-0.999, Math.min(0.999, Number(rho)));
  const v = Math.max(0, Number(nu));

  if (!(F > 0 && K > 0)) throw new RangeError("Forward i Strike w SABR muszą być dodatnie.");

  const oneMinusB = 1 - b;
  const fPow = Math.pow(F, oneMinusB);

  // Przypadek ATM (F ≈ K)
  if (Math.abs(F - K) / F < 1e-6) {
    const term1 = (oneMinusB * oneMinusB * a * a) / (24 * fPow * fPow);
    const term2 = (0.25 * r * b * v * a) / fPow;
    const term3 = ((2 - 3 * r * r) * v * v) / 24;
    return Math.max(0.005, (a / fPow) * (1 + (term1 + term2 + term3) * T));
  }

  const fk = F * K;
  const fkMid = Math.pow(fk, 0.5 * oneMinusB);
  const logFK = Math.log(F / K);
  const logFK2 = logFK * logFK;

  const z = (v / a) * fkMid * logFK;
  let zOverX = 1;
  if (Math.abs(z) >= 1e-7) {
    const disc = Math.max(1e-12, 1 - 2 * r * z + z * z);
    const num = Math.sqrt(disc) + z - r;
    const xOfZ = Math.log(Math.max(1e-12, num / (1 - r)));
    zOverX = Math.abs(xOfZ) > 1e-12 ? z / xOfZ : 1;
  }

  const denom = fkMid * (1 + (oneMinusB * oneMinusB * logFK2) / 24 + (Math.pow(oneMinusB, 4) * logFK2 * logFK2) / 1920);
  const corr = 1 + (
    (oneMinusB * oneMinusB * a * a) / (24 * Math.pow(fk, oneMinusB))
    + (0.25 * r * b * v * a) / fkMid
    + ((2 - 3 * r * r) * v * v) / 24
  ) * T;

  return Math.max(0.005, (a / denom) * zOverX * corr);
}

/**
 * Wycena opcji amerykanskiej i europejskiej na drzewie dwumianowym Cox-Ross-Rubinstein (CRR).
 * Zwraca cene amerykanska, europejska BSM oraz premie za wczesniejsze wykonanie (Early Exercise Premium).
 */
export function americanCrrPrice({ spot, strike, years, rate, dividend = 0, vol, type = "put", steps = 160 }) {
  const S = Number(spot);
  const K = Number(strike);
  const T = Math.max(0, Number(years));
  const r = Number(rate);
  const q = Number(dividend || 0);
  const sigma = Math.max(0, Number(vol));
  const isCall = String(type).toLowerCase() !== "put";

  const euroBsm = bsmOption({ spot: S, strike: K, years: T, rate: r, dividend: q, vol: sigma, type }).price;
  if (T <= 1e-9 || sigma <= 1e-9) {
    const intrinsic = isCall ? Math.max(0, S - K) : Math.max(0, K - S);
    const am = Math.max(intrinsic, euroBsm);
    return { american: am, europeanBsm: euroBsm, earlyExercisePremium: Math.max(0, am - euroBsm), steps: 0 };
  }

  let N = Math.max(20, Math.min(600, Math.round(steps)));
  let dt = T / N;
  let u = Math.exp(sigma * Math.sqrt(dt));
  let d = 1 / u;
  let p = (Math.exp((r - q) * dt) - d) / (u - d);

  // Zabezpieczenie p w (0, 1) przy skrajnych stopach i niskiej vol
  while ((p <= 0.001 || p >= 0.999) && N < 600) {
    N = Math.min(600, N * 2);
    dt = T / N;
    u = Math.exp(sigma * Math.sqrt(dt));
    d = 1 / u;
    p = (Math.exp((r - q) * dt) - d) / (u - d);
  }
  p = Math.max(0, Math.min(1, p));
  const disc = Math.exp(-r * dt);

  const values = new Float64Array(N + 1);
  for (let j = 0; j <= N; j += 1) {
    const sT = S * Math.pow(u, j) * Math.pow(d, N - j);
    values[j] = isCall ? Math.max(0, sT - K) : Math.max(0, K - sT);
  }

  for (let i = N - 1; i >= 0; i -= 1) {
    for (let j = 0; j <= i; j += 1) {
      const hold = disc * (p * values[j + 1] + (1 - p) * values[j]);
      const sNode = S * Math.pow(u, j) * Math.pow(d, i - j);
      const ex = isCall ? Math.max(0, sNode - K) : Math.max(0, K - sNode);
      values[j] = hold > ex ? hold : ex;
    }
  }

  const american = Math.max(values[0], euroBsm);
  return {
    american,
    europeanBsm: euroBsm,
    earlyExercisePremium: Math.max(0, american - euroBsm),
    steps: N,
  };
}

/**
 * Analityczna cena odniesienia dla opcji waniliowych i binarnych (do audytu zbieznosci MC).
 */
export function analyticalReference({ spot, strike, years, rate, dividend = 0, vol, type = "call", exotic = "european" }) {
  const bsm = bsmOption({ spot, strike, years, rate, dividend, vol, type });
  if (exotic === "european") return bsm.price;
  if (exotic === "digital") {
    const disc = Math.exp(-Number(rate) * Math.max(0, Number(years)));
    const isCall = String(type).toLowerCase() !== "put";
    if (bsm.d2 == null) {
      const itm = isCall ? spot > strike : spot < strike;
      return itm ? disc : 0;
    }
    return disc * (isCall ? normCdf(bsm.d2) : normCdf(-bsm.d2));
  }
  return null;
}

/**
 * Silnik Monte Carlo (GBM oraz Heston Full Truncation Euler) z Antithetic Variates
 * i Common Random Numbers dla opcji europejskich, azjatyckich, barierowych i binarnych.
 */
export function simulateExoticMc({
  spot,
  strike,
  years,
  rate,
  dividend = 0,
  vol = 0.22,
  type = "call",
  exotic = "european", // "european" | "asian" | "barrier_uo" | "barrier_do" | "digital"
  barrier = null,
  nPaths = 4000,
  nSteps = 60,
  antithetic = true,
  seed = 42,
  heston = { kappa: 2.0, theta: 0.0484, xi: 0.45, rho: -0.65, v0: 0.0484 },
}) {
  const S0 = Number(spot);
  const K = Number(strike);
  const T = Math.max(1 / 365, Number(years));
  const r = Number(rate);
  const q = Number(dividend || 0);
  const sigma = Math.max(1e-4, Number(vol));
  const isCall = String(type).toLowerCase() !== "put";

  const H = barrier != null ? Number(barrier) : (exotic === "barrier_uo" ? S0 * 1.15 : S0 * 0.85);
  const steps = Math.max(10, Math.min(252, Math.round(nSteps)));
  const dt = T / steps;
  const sqrtDt = Math.sqrt(dt);
  const disc = Math.exp(-r * T);

  const kappa = Math.max(0.01, Number(heston?.kappa ?? 2.0));
  const theta = Math.max(1e-5, Number(heston?.theta ?? sigma * sigma));
  const xi = Math.max(0, Number(heston?.xi ?? 0.45));
  const rho = Math.max(-0.995, Math.min(0.995, Number(heston?.rho ?? -0.65)));
  const rhoComp = Math.sqrt(Math.max(0, 1 - rho * rho));
  const v0 = Math.max(1e-5, Number(heston?.v0 ?? sigma * sigma));
  const fellerRatio = xi > 1e-9 ? (2 * kappa * theta) / (xi * xi) : Infinity;

  const totalPaths = Math.max(200, Math.min(20000, Math.round(nPaths / 2) * 2));
  const nPairs = totalPaths / 2;
  const rng = mulberry32(seed);

  const payoffFromPath = (sT, avgS, maxS, minS) => {
    if (exotic === "barrier_uo" && maxS >= H) return 0;
    if (exotic === "barrier_do" && minS <= H) return 0;
    if (exotic === "asian") return isCall ? Math.max(0, avgS - K) : Math.max(0, K - avgS);
    if (exotic === "digital") return (isCall ? sT > K : sT < K) ? 1 : 0;
    return isCall ? Math.max(0, sT - K) : Math.max(0, K - sT);
  };

  // Zbieramy wyniki dla GBM oraz Hestona na tych samych losowaniach (Common Random Numbers)
  const gbmPairPayoffs = new Float64Array(nPairs);
  const gbmRawPayoffs = new Float64Array(totalPaths);
  const hestonPairPayoffs = new Float64Array(nPairs);
  const hestonRawPayoffs = new Float64Array(totalPaths);

  const terminalGbm = new Float64Array(totalPaths);
  const terminalHeston = new Float64Array(totalPaths);

  const driftGbm = (r - q - 0.5 * sigma * sigma) * dt;
  const volStepGbm = sigma * sqrtDt;

  for (let p = 0; p < nPairs; p += 1) {
    let gLogA = Math.log(S0);
    let gLogB = gLogA;
    let gSumA = 0, gSumB = 0;
    let gMaxA = S0, gMaxB = S0, gMinA = S0, gMinB = S0;

    let hLogA = gLogA, hLogB = gLogA;
    let vA = v0, vB = v0;
    let hSumA = 0, hSumB = 0;
    let hMaxA = S0, hMaxB = S0, hMinA = S0, hMinB = S0;

    for (let s = 0; s < steps; s += 1) {
      const [z1, zPerp] = boxMullerPair(rng);
      const z2 = rho * z1 + rhoComp * zPerp;

      // Sciezka A (+Z) i B (-Z dla Antithetic, albo niezalezna gdy antithetic=false)
      let z1B = -z1;
      let z2B = -z2;
      if (!antithetic) {
        const [u1B, uPerpB] = boxMullerPair(rng);
        z1B = u1B;
        z2B = rho * u1B + rhoComp * uPerpB;
      }

      // GBM
      gLogA += driftGbm + volStepGbm * z1;
      gLogB += driftGbm + volStepGbm * z1B;
      const gSA = Math.exp(gLogA);
      const gSB = Math.exp(gLogB);
      gSumA += gSA; gSumB += gSB;
      if (gSA > gMaxA) gMaxA = gSA;
      if (gSB > gMaxB) gMaxB = gSB;
      if (gSA < gMinA) gMinA = gSA;
      if (gSB < gMinB) gMinB = gSB;

      // Heston (Full Truncation Euler)
      const vPosA = vA > 0 ? vA : 0;
      const vPosB = vB > 0 ? vB : 0;
      const sqVA = Math.sqrt(vPosA);
      const sqVB = Math.sqrt(vPosB);

      hLogA += (r - q - 0.5 * vPosA) * dt + sqVA * sqrtDt * z1;
      hLogB += (r - q - 0.5 * vPosB) * dt + sqVB * sqrtDt * z1B;
      vA = vA + kappa * (theta - vPosA) * dt + xi * sqVA * sqrtDt * z2;
      vB = vB + kappa * (theta - vPosB) * dt + xi * sqVB * sqrtDt * z2B;

      const hSA = Math.exp(hLogA);
      const hSB = Math.exp(hLogB);
      hSumA += hSA; hSumB += hSB;
      if (hSA > hMaxA) hMaxA = hSA;
      if (hSB > hMaxB) hMaxB = hSB;
      if (hSA < hMinA) hMinA = hSA;
      if (hSB < hMinB) hMinB = hSB;
    }

    const gEndA = Math.exp(gLogA), gEndB = Math.exp(gLogB);
    const hEndA = Math.exp(hLogA), hEndB = Math.exp(hLogB);
    terminalGbm[2 * p] = gEndA;
    terminalGbm[2 * p + 1] = gEndB;
    terminalHeston[2 * p] = hEndA;
    terminalHeston[2 * p + 1] = hEndB;

    const gpA = disc * payoffFromPath(gEndA, gSumA / steps, gMaxA, gMinA);
    const gpB = disc * payoffFromPath(gEndB, gSumB / steps, gMaxB, gMinB);
    gbmRawPayoffs[2 * p] = gpA;
    gbmRawPayoffs[2 * p + 1] = gpB;
    gbmPairPayoffs[p] = 0.5 * (gpA + gpB);

    const hpA = disc * payoffFromPath(hEndA, hSumA / steps, hMaxA, hMinA);
    const hpB = disc * payoffFromPath(hEndB, hSumB / steps, hMaxB, hMinB);
    hestonRawPayoffs[2 * p] = hpA;
    hestonRawPayoffs[2 * p + 1] = hpB;
    hestonPairPayoffs[p] = 0.5 * (hpA + hpB);
  }

  const summarize = (rawArr, pairArr) => {
    const arr = antithetic ? pairArr : rawArr;
    const n = arr.length;
    let sum = 0;
    for (let i = 0; i < n; i += 1) sum += arr[i];
    const mean = sum / n;
    let sq = 0;
    for (let i = 0; i < n; i += 1) {
      const diff = arr[i] - mean;
      sq += diff * diff;
    }
    const variance = sq / Math.max(1, n - 1);
    const mcse = Math.sqrt(variance / n);

    // Zawsze wylicz raw MCSE (dla oceny wspolczynnika redukcji wariancji VRF)
    let rawSum = 0;
    for (let i = 0; i < rawArr.length; i += 1) rawSum += rawArr[i];
    const rawMean = rawSum / rawArr.length;
    let rawSq = 0;
    for (let i = 0; i < rawArr.length; i += 1) {
      const d = rawArr[i] - rawMean;
      rawSq += d * d;
    }
    const rawMcse = Math.sqrt((rawSq / Math.max(1, rawArr.length - 1)) / rawArr.length);
    const vrf = mcse > 1e-12 ? (rawMcse * rawMcse) / (mcse * mcse) : 1;

    // Sciezka zbieznosci w 10 krokach
    const checkpoints = [];
    for (let k = 1; k <= 10; k += 1) {
      const subPairs = Math.max(10, Math.floor((nPairs * k) / 10));
      const subRaw = subPairs * 2;
      let sA = 0;
      for (let i = 0; i < subPairs; i += 1) sA += pairArr[i];
      const mA = sA / subPairs;
      let vA2 = 0;
      for (let i = 0; i < subPairs; i += 1) { const d = pairArr[i] - mA; vA2 += d * d; }
      const seAnti = Math.sqrt((vA2 / Math.max(1, subPairs - 1)) / subPairs);

      let sR = 0;
      for (let i = 0; i < subRaw; i += 1) sR += rawArr[i];
      const mR = sR / subRaw;
      let vR2 = 0;
      for (let i = 0; i < subRaw; i += 1) { const d = rawArr[i] - mR; vR2 += d * d; }
      const seRaw = Math.sqrt((vR2 / Math.max(1, subRaw - 1)) / subRaw);

      checkpoints.push({ nPaths: subRaw, price: mA, mcseAntithetic: seAnti, mcseRaw: seRaw });
    }

    return { price: mean, mcse, rawMcse, vrf, checkpoints };
  };

  const gbmStats = summarize(gbmRawPayoffs, gbmPairPayoffs);
  const hestonStats = summarize(hestonRawPayoffs, hestonPairPayoffs);
  const refPrice = analyticalReference({ spot: S0, strike: K, years: T, rate: r, dividend: q, vol: sigma, type, exotic });

  // Histogram porownawczy S_T (GBM vs Heston)
  const loBin = S0 * Math.max(0.35, 1 - 2.6 * sigma * Math.sqrt(T));
  const hiBin = S0 * (1 + 2.8 * sigma * Math.sqrt(T));
  const nBins = 26;
  const binW = Math.max(0.01, (hiBin - loBin) / nBins);
  const gbmHist = new Array(nBins).fill(0);
  const hestonHist = new Array(nBins).fill(0);
  const binLabels = Array.from({ length: nBins }, (_, i) => Number((loBin + (i + 0.5) * binW).toFixed(S0 >= 100 ? 0 : 2)));

  for (let i = 0; i < totalPaths; i += 1) {
    const idxG = Math.max(0, Math.min(nBins - 1, Math.floor((terminalGbm[i] - loBin) / binW)));
    const idxH = Math.max(0, Math.min(nBins - 1, Math.floor((terminalHeston[i] - loBin) / binW)));
    gbmHist[idxG] += 1;
    hestonHist[idxH] += 1;
  }

  return {
    exotic,
    barrier: H,
    nPaths: totalPaths,
    nSteps: steps,
    antithetic,
    analyticalRef: refPrice,
    gbm: gbmStats,
    heston: {
      ...hestonStats,
      fellerRatio,
      fellerOk: fellerRatio >= 1.0,
    },
    distribution: {
      labels: binLabels,
      gbmPct: gbmHist.map((c) => Number(((c / totalPaths) * 100).toFixed(2))),
      hestonPct: hestonHist.map((c) => Number(((c / totalPaths) * 100).toFixed(2))),
    },
  };
}
