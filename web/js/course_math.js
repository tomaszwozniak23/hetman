const finite = (value) => Number.isFinite(Number(value));

function requireFinite(value, label) {
  if (!finite(value)) throw new TypeError(`${label} must be a finite number.`);
  return Number(value);
}

function requireRateAboveMinusOne(rate, label = "rate") {
  const parsed = requireFinite(rate, label);
  if (parsed <= -1) throw new RangeError(`${label} must be greater than -100%.`);
  return parsed;
}

export function futureValue(presentValue, annualRate, years, periodsPerYear = 1, method = "compound") {
  const pv = requireFinite(presentValue, "presentValue");
  const rate = requireRateAboveMinusOne(annualRate, "annualRate");
  const term = requireFinite(years, "years");
  const periods = requireFinite(periodsPerYear, "periodsPerYear");
  if (term < 0 || periods <= 0) throw new RangeError("years must be non-negative and periodsPerYear must be positive.");
  if (method === "continuous") return pv * Math.exp(rate * term);
  if (method === "simple") return pv * (1 + rate * term);
  return pv * (1 + rate / periods) ** (periods * term);
}

export function presentValue(futureAmount, annualRate, years, periodsPerYear = 1) {
  const amount = requireFinite(futureAmount, "futureAmount");
  const rate = requireRateAboveMinusOne(annualRate, "annualRate");
  const term = requireFinite(years, "years");
  const periods = requireFinite(periodsPerYear, "periodsPerYear");
  if (term < 0 || periods <= 0) throw new RangeError("years must be non-negative and periodsPerYear must be positive.");
  return amount / (1 + rate / periods) ** (periods * term);
}

export function annuityPresentValue(payment, annualRate, periods, paymentsPerYear = 1, due = false) {
  const amount = requireFinite(payment, "payment");
  const rate = requireRateAboveMinusOne(annualRate, "annualRate") / paymentsPerYear;
  const count = requireFinite(periods, "periods");
  if (count < 0 || paymentsPerYear <= 0) throw new RangeError("Invalid annuity periods.");
  const factor = rate === 0 ? count : (1 - (1 + rate) ** -count) / rate;
  return amount * factor * (due ? 1 + rate : 1);
}

export function netPresentValue(rate, cashFlows) {
  const discountRate = requireRateAboveMinusOne(rate, "rate");
  if (!Array.isArray(cashFlows) || !cashFlows.length) throw new TypeError("cashFlows must be a non-empty array.");
  return cashFlows.reduce((sum, flow, period) => sum + requireFinite(flow, `cashFlows[${period}]`) / (1 + discountRate) ** period, 0);
}

export function internalRateOfReturn(cashFlows, { tolerance = 1e-10, maxIterations = 300 } = {}) {
  if (!Array.isArray(cashFlows) || cashFlows.length < 2) throw new TypeError("IRR requires at least two cash flows.");
  const flows = cashFlows.map((flow, index) => requireFinite(flow, `cashFlows[${index}]`));
  if (!flows.some((flow) => flow < 0) || !flows.some((flow) => flow > 0)) return null;
  let low = -0.999999;
  let high = 1;
  let lowValue = netPresentValue(low, flows);
  let highValue = netPresentValue(high, flows);
  while (Math.sign(lowValue) === Math.sign(highValue) && high < 1e6) {
    high = high * 2 + 1;
    highValue = netPresentValue(high, flows);
  }
  if (Math.sign(lowValue) === Math.sign(highValue)) return null;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const midpoint = (low + high) / 2;
    const value = netPresentValue(midpoint, flows);
    if (Math.abs(value) <= tolerance || high - low <= tolerance) return midpoint;
    if (Math.sign(value) === Math.sign(lowValue)) {
      low = midpoint;
      lowValue = value;
    } else {
      high = midpoint;
      highValue = value;
    }
  }
  return (low + high) / 2;
}

export function modifiedInternalRateOfReturn(cashFlows, financeRate, reinvestmentRate) {
  if (!Array.isArray(cashFlows) || cashFlows.length < 2) throw new TypeError("MIRR requires at least two cash flows.");
  const finance = requireRateAboveMinusOne(financeRate, "financeRate");
  const reinvest = requireRateAboveMinusOne(reinvestmentRate, "reinvestmentRate");
  const lastPeriod = cashFlows.length - 1;
  let presentNegatives = 0;
  let futurePositives = 0;
  cashFlows.forEach((value, period) => {
    const flow = requireFinite(value, `cashFlows[${period}]`);
    if (flow < 0) presentNegatives += flow / (1 + finance) ** period;
    if (flow > 0) futurePositives += flow * (1 + reinvest) ** (lastPeriod - period);
  });
  if (presentNegatives === 0 || futurePositives === 0) return null;
  return (futurePositives / -presentNegatives) ** (1 / lastPeriod) - 1;
}

export function bondPrice({ face = 1000, couponRate, yieldRate, years, frequency = 2 }) {
  const nominal = requireFinite(face, "face");
  const coupon = requireFinite(couponRate, "couponRate");
  const yieldValue = requireRateAboveMinusOne(yieldRate, "yieldRate");
  const term = requireFinite(years, "years");
  const paymentFrequency = requireFinite(frequency, "frequency");
  if (nominal <= 0 || term <= 0 || paymentFrequency <= 0) throw new RangeError("Bond face, maturity, and frequency must be positive.");
  const count = Math.max(1, Math.round(term * paymentFrequency));
  const periodRate = yieldValue / paymentFrequency;
  const couponPayment = nominal * coupon / paymentFrequency;
  let price = 0;
  for (let period = 1; period <= count; period += 1) {
    const flow = couponPayment + (period === count ? nominal : 0);
    price += flow / (1 + periodRate) ** period;
  }
  return price;
}

export function bondMetrics({ face = 1000, couponRate, yieldRate, years, frequency = 2 }) {
  const price = bondPrice({ face, couponRate, yieldRate, years, frequency });
  const count = Math.max(1, Math.round(years * frequency));
  const periodRate = yieldRate / frequency;
  const couponPayment = face * couponRate / frequency;
  let weightedTime = 0;
  let convexityNumerator = 0;
  for (let period = 1; period <= count; period += 1) {
    const flow = couponPayment + (period === count ? face : 0);
    const discounted = flow / (1 + periodRate) ** period;
    weightedTime += (period / frequency) * discounted;
    convexityNumerator += period * (period + 1) * discounted;
  }
  const macaulayDuration = weightedTime / price;
  const modifiedDuration = macaulayDuration / (1 + periodRate);
  const convexity = convexityNumerator / (price * (1 + periodRate) ** 2 * frequency ** 2);
  return {
    price,
    macaulayDuration,
    modifiedDuration,
    convexity,
    dv01: price * modifiedDuration * 0.0001,
  };
}

export function accruedInterest({ face = 1000, couponRate, daysElapsed, periodDays, dayCount = "ACT/ACT", frequency = 2 }) {
  const coupon = requireFinite(face, "face") * requireFinite(couponRate, "couponRate") / frequency;
  const elapsed = requireFinite(daysElapsed, "daysElapsed");
  const fullPeriod = requireFinite(periodDays, "periodDays");
  if (elapsed < 0 || fullPeriod <= 0 || elapsed > fullPeriod || frequency <= 0) throw new RangeError("Invalid accrued-interest day counts.");
  const denominator = dayCount === "30/360" ? 360 / frequency
    : dayCount === "ACT/360" ? 360 / frequency
      : dayCount === "ACT/365" ? 365 / frequency
        : fullPeriod;
  return coupon * elapsed / denominator;
}

export function fraSettlement({ notional, contractRate, referenceRate, startMonths = 3, endMonths = 9, dayCount = 360, receive = true }) {
  const principal = requireFinite(notional, "notional");
  const contract = requireRateAboveMinusOne(contractRate, "contractRate");
  const market = requireRateAboveMinusOne(referenceRate, "referenceRate");
  const start = requireFinite(startMonths, "startMonths");
  const end = requireFinite(endMonths, "endMonths");
  const basis = requireFinite(dayCount, "dayCount");
  if (principal < 0 || end <= start || basis <= 0) throw new RangeError("Invalid FRA notional or period.");
  const tenor = (end - start) * 30 / basis;
  const settlement = principal * (market - contract) * tenor / (1 + market * tenor);
  return receive ? settlement : -settlement;
}

export function gordonGrowthValue(nextDividend, requiredReturn, growthRate) {
  const dividend = requireFinite(nextDividend, "nextDividend");
  const required = requireRateAboveMinusOne(requiredReturn, "requiredReturn");
  const growth = requireRateAboveMinusOne(growthRate, "growthRate");
  if (required <= growth) throw new RangeError("Gordon model requires requiredReturn greater than growthRate.");
  return dividend / (required - growth);
}

export function subscriptionRightValue(sharePrice, subscriptionPrice, oldSharesPerNewShare = 1) {
  const price = requireFinite(sharePrice, "sharePrice");
  const subscription = requireFinite(subscriptionPrice, "subscriptionPrice");
  const ratio = requireFinite(oldSharesPerNewShare, "oldSharesPerNewShare");
  if (ratio <= 0) throw new RangeError("oldSharesPerNewShare must be positive.");
  const exRightPrice = (ratio * price + subscription) / (ratio + 1);
  return { exRightPrice, rightValue: price - exRightPrice };
}

function normalDensity(value) {
  return Math.exp(-0.5 * value * value) / Math.sqrt(2 * Math.PI);
}

function normalCdf(value) {
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

export function blackScholes({ spot, strike, years, riskFreeRate, volatility, dividendYield = 0 }) {
  const s = requireFinite(spot, "spot");
  const k = requireFinite(strike, "strike");
  const t = requireFinite(years, "years");
  const r = requireRateAboveMinusOne(riskFreeRate, "riskFreeRate");
  const sigma = requireFinite(volatility, "volatility");
  const q = requireRateAboveMinusOne(dividendYield, "dividendYield");
  if (s <= 0 || k <= 0 || t < 0 || sigma < 0) throw new RangeError("Invalid Black-Scholes input.");
  if (t === 0 || sigma === 0) {
    const discountedStrike = k * Math.exp(-r * t);
    const discountedSpot = s * Math.exp(-q * t);
    return { call: Math.max(0, discountedSpot - discountedStrike), put: Math.max(0, discountedStrike - discountedSpot), d1: null, d2: null };
  }
  const rootT = Math.sqrt(t);
  const d1 = (Math.log(s / k) + (r - q + sigma * sigma / 2) * t) / (sigma * rootT);
  const d2 = d1 - sigma * rootT;
  return {
    call: s * Math.exp(-q * t) * normalCdf(d1) - k * Math.exp(-r * t) * normalCdf(d2),
    put: k * Math.exp(-r * t) * normalCdf(-d2) - s * Math.exp(-q * t) * normalCdf(-d1),
    d1,
    d2,
  };
}

export function blackScholesGreeks({ spot, strike, years, riskFreeRate, volatility, dividendYield = 0 }, type = "call") {
  const s = requireFinite(spot, "spot");
  const k = requireFinite(strike, "strike");
  const t = requireFinite(years, "years");
  const r = requireRateAboveMinusOne(riskFreeRate, "riskFreeRate");
  const sigma = requireFinite(volatility, "volatility");
  const q = requireRateAboveMinusOne(dividendYield, "dividendYield");
  if (s <= 0 || k <= 0 || t <= 0 || sigma <= 0) throw new RangeError("Greeks require positive spot, strike, maturity, and volatility.");
  const { d1, d2 } = blackScholes({ spot: s, strike: k, years: t, riskFreeRate: r, volatility: sigma, dividendYield: q });
  const density = normalDensity(d1);
  const isCall = type === "call";
  return {
    delta: Math.exp(-q * t) * (normalCdf(d1) - (isCall ? 0 : 1)),
    gamma: Math.exp(-q * t) * density / (s * sigma * Math.sqrt(t)),
    vega: s * Math.exp(-q * t) * density * Math.sqrt(t),
    theta: isCall
      ? -s * Math.exp(-q * t) * density * sigma / (2 * Math.sqrt(t)) - r * k * Math.exp(-r * t) * normalCdf(d2) + q * s * Math.exp(-q * t) * normalCdf(d1)
      : -s * Math.exp(-q * t) * density * sigma / (2 * Math.sqrt(t)) + r * k * Math.exp(-r * t) * normalCdf(-d2) - q * s * Math.exp(-q * t) * normalCdf(-d1),
    rho: isCall
      ? k * t * Math.exp(-r * t) * normalCdf(d2)
      : -k * t * Math.exp(-r * t) * normalCdf(-d2),
  };
}

export function putCallParityDifference({ spot, strike, years, riskFreeRate, callPrice, putPrice, dividendYield = 0 }) {
  const expected = requireFinite(spot, "spot") * Math.exp(-requireFinite(dividendYield, "dividendYield") * years)
    - requireFinite(strike, "strike") * Math.exp(-requireFinite(riskFreeRate, "riskFreeRate") * years);
  return requireFinite(callPrice, "callPrice") - requireFinite(putPrice, "putPrice") - expected;
}

export function hedgeFutures({ portfolioValue, currentBeta, targetBeta, futuresPrice, multiplier }) {
  const value = requireFinite(portfolioValue, "portfolioValue");
  const betaChange = requireFinite(currentBeta, "currentBeta") - requireFinite(targetBeta, "targetBeta");
  const contractNotional = requireFinite(futuresPrice, "futuresPrice") * requireFinite(multiplier, "multiplier");
  if (value < 0 || contractNotional <= 0) throw new RangeError("Invalid portfolio or futures notional.");
  return Math.round(value * betaChange / contractNotional);
}

export function weightedMoments(returns, probabilities = null) {
  if (!Array.isArray(returns) || !returns.length) throw new TypeError("returns must be a non-empty array.");
  const values = returns.map((value, index) => requireFinite(value, `returns[${index}]`));
  const weights = probabilities ? probabilities.map((value, index) => requireFinite(value, `probabilities[${index}]`)) : values.map(() => 1 / values.length);
  if (weights.length !== values.length || weights.some((weight) => weight < 0)) throw new RangeError("Invalid probability weights.");
  const sumWeights = weights.reduce((sum, value) => sum + value, 0);
  if (sumWeights <= 0) throw new RangeError("Probability weights must sum to a positive value.");
  const normalized = weights.map((weight) => weight / sumWeights);
  const mean = values.reduce((sum, value, index) => sum + value * normalized[index], 0);
  const variance = values.reduce((sum, value, index) => sum + normalized[index] * (value - mean) ** 2, 0);
  const nonNegativeGross = values.every((value) => value > -1);
  const geometricMean = nonNegativeGross
    ? Math.exp(values.reduce((sum, value, index) => sum + normalized[index] * Math.log1p(value), 0)) - 1
    : null;
  const downsideVariance = values.reduce((sum, value, index) => sum + normalized[index] * Math.min(value, 0) ** 2, 0);
  return { mean, variance, standardDeviation: Math.sqrt(variance), geometricMean, downsideVariance };
}

export function valueAtRisk(returns, confidence = 0.95) {
  const level = requireFinite(confidence, "confidence");
  if (!Array.isArray(returns) || !returns.length || level <= 0 || level >= 1) throw new RangeError("Invalid VaR input.");
  const sorted = returns.map((value, index) => requireFinite(value, `returns[${index}]`)).sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil((1 - level) * sorted.length) - 1);
  return Math.max(0, -sorted[index]);
}

export function prospectValue(outcomes, lossAversion = 2.25, curvature = 0.88, probabilityWeight = 0.65) {
  const lambda = requireFinite(lossAversion, "lossAversion");
  const alpha = requireFinite(curvature, "curvature");
  const beta = requireFinite(probabilityWeight, "probabilityWeight");
  if (!Array.isArray(outcomes) || !outcomes.length || lambda <= 0 || alpha <= 0 || beta <= 0) throw new RangeError("Invalid prospect-theory input.");
  const weight = (probability) => {
    if (probability <= 0 || probability >= 1) return probability;
    return probability ** beta / (probability ** beta + (1 - probability) ** beta) ** (1 / beta);
  };
  return outcomes.reduce((sum, outcome) => {
    const result = requireFinite(outcome.value, "outcome.value");
    const probability = requireFinite(outcome.probability, "outcome.probability");
    if (probability < 0 || probability > 1) throw new RangeError("Probabilities must be between zero and one.");
    const utility = result >= 0 ? result ** alpha : -lambda * (-result) ** alpha;
    return sum + weight(probability) * utility;
  }, 0);
}

export function portfolioVariance({ weight1, volatility1, volatility2, correlation }) {
  const w1 = requireFinite(weight1, "weight1");
  const w2 = 1 - w1;
  const s1 = requireFinite(volatility1, "volatility1");
  const s2 = requireFinite(volatility2, "volatility2");
  const rho = requireFinite(correlation, "correlation");
  if (w1 < 0 || w1 > 1 || s1 < 0 || s2 < 0 || rho < -1 || rho > 1) throw new RangeError("Invalid portfolio inputs.");
  const variance = w1 ** 2 * s1 ** 2 + w2 ** 2 * s2 ** 2 + 2 * w1 * w2 * rho * s1 * s2;
  return Math.max(0, variance);
}

export function jensenAlpha(assetReturn, riskFreeRate, beta, marketReturn) {
  return requireFinite(assetReturn, "assetReturn")
    - (requireFinite(riskFreeRate, "riskFreeRate")
      + requireFinite(beta, "beta") * (requireFinite(marketReturn, "marketReturn") - requireFinite(riskFreeRate, "riskFreeRate")));
}

export function weightedCovariance(firstReturns, secondReturns, probabilities = null) {
  if (!Array.isArray(firstReturns) || firstReturns.length !== secondReturns?.length || !firstReturns.length) {
    throw new TypeError("Return arrays must have the same non-zero length.");
  }
  const first = firstReturns.map((value, index) => requireFinite(value, `firstReturns[${index}]`));
  const second = secondReturns.map((value, index) => requireFinite(value, `secondReturns[${index}]`));
  const weights = probabilities ? probabilities.map((value, index) => requireFinite(value, `probabilities[${index}]`)) : first.map(() => 1 / first.length);
  if (weights.length !== first.length || weights.some((weight) => weight < 0)) throw new RangeError("Invalid probability weights.");
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) throw new RangeError("Probability weights must sum to a positive value.");
  const normalized = weights.map((weight) => weight / total);
  const mean1 = first.reduce((sum, value, index) => sum + value * normalized[index], 0);
  const mean2 = second.reduce((sum, value, index) => sum + value * normalized[index], 0);
  return first.reduce((sum, value, index) => sum + normalized[index] * (value - mean1) * (second[index] - mean2), 0);
}

export function wacc({ equity, debt, costOfEquity, costOfDebt, taxRate = 0 }) {
  const e = requireFinite(equity, "equity");
  const d = requireFinite(debt, "debt");
  const total = e + d;
  if (e < 0 || d < 0 || total <= 0) throw new RangeError("Equity and debt must have a positive total.");
  const tax = requireFinite(taxRate, "taxRate");
  if (tax < 0 || tax > 1) throw new RangeError("taxRate must be between zero and one.");
  return e / total * requireFinite(costOfEquity, "costOfEquity")
    + d / total * requireFinite(costOfDebt, "costOfDebt") * (1 - tax);
}

export function realOptionToDelay({ projectValue, investmentCost, upFactor, downFactor, riskFreeRate, years = 1 }) {
  const value = requireFinite(projectValue, "projectValue");
  const cost = requireFinite(investmentCost, "investmentCost");
  const up = requireFinite(upFactor, "upFactor");
  const down = requireFinite(downFactor, "downFactor");
  const rate = requireRateAboveMinusOne(riskFreeRate, "riskFreeRate");
  const term = requireFinite(years, "years");
  if (value <= 0 || cost < 0 || up <= down || term <= 0) throw new RangeError("Invalid real-option inputs.");
  const grossRiskFree = (1 + rate) ** term;
  const probabilityUp = (grossRiskFree - down) / (up - down);
  if (probabilityUp < 0 || probabilityUp > 1) throw new RangeError("Risk-neutral probability lies outside [0, 1].");
  const payoffUp = Math.max(value * up - cost, 0);
  const payoffDown = Math.max(value * down - cost, 0);
  return {
    value: (probabilityUp * payoffUp + (1 - probabilityUp) * payoffDown) / grossRiskFree,
    probabilityUp,
    payoffUp,
    payoffDown,
  };
}

export function netOperatingIncome({ rent, occupancyRate, operatingCostRate = 0 }) {
  const grossRent = requireFinite(rent, "rent");
  const occupancy = requireFinite(occupancyRate, "occupancyRate");
  const costs = requireFinite(operatingCostRate, "operatingCostRate");
  if (grossRent < 0 || occupancy < 0 || occupancy > 1 || costs < 0 || costs > 1) throw new RangeError("Invalid property cash-flow assumptions.");
  return grossRent * occupancy * (1 - costs);
}

export function incomePropertyValue(noi, capitalizationRate) {
  const income = requireFinite(noi, "noi");
  const capRate = requireFinite(capitalizationRate, "capitalizationRate");
  if (income < 0 || capRate <= 0) throw new RangeError("NOI must be non-negative and capitalization rate positive.");
  return income / capRate;
}

export function mortgagePayment(principal, annualRate, years, paymentsPerYear = 12) {
  const amount = requireFinite(principal, "principal");
  const rate = requireRateAboveMinusOne(annualRate, "annualRate") / paymentsPerYear;
  const count = requireFinite(years, "years") * paymentsPerYear;
  if (amount < 0 || count <= 0 || paymentsPerYear <= 0) throw new RangeError("Invalid mortgage inputs.");
  return rate === 0 ? amount / count : amount * rate / (1 - (1 + rate) ** -count);
}

export function expectedAfterTaxReturn(weights, expectedReturns, taxRate = 0.19) {
  if (!Array.isArray(weights) || weights.length !== expectedReturns?.length || !weights.length) {
    throw new TypeError("Weights and expectedReturns must have the same non-zero length.");
  }
  const tax = requireFinite(taxRate, "taxRate");
  if (tax < 0 || tax > 1) throw new RangeError("taxRate must be between zero and one.");
  const totalWeight = weights.reduce((sum, value) => sum + requireFinite(value, "weight"), 0);
  if (Math.abs(totalWeight - 1) > 1e-6) throw new RangeError("Portfolio weights must sum to one.");
  const gross = weights.reduce((sum, weight, index) => sum + weight * requireFinite(expectedReturns[index], "expectedReturn"), 0);
  return { gross, net: gross > 0 ? gross * (1 - tax) : gross };
}
