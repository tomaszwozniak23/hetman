const DAYS_PER_YEAR = 252;
const RF_DEFAULT = 0.056;
const BENCHMARK_NAMES = ["WIG20", "mWIG40", "sWIG80", "WIG"];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value) => Number.isFinite(Number(value));
const safeNumber = (value, fallback = 0) => finite(value) ? Number(value) : fallback;

function projectCappedSimplex(values, cap) {
  const count = values.length;
  if (!count) return [];
  const effectiveCap = Math.max(Number(cap), 1 / count + 1e-6);
  const clean = values.map((value) => finite(value) ? Number(value) : 0);
  if (clean.every((value) => value <= 0)) return clean.map(() => 1 / count);
  let low = Math.min(...clean) - 1;
  let high = Math.max(...clean);
  for (let iteration = 0; iteration < 55; iteration += 1) {
    const middle = (low + high) / 2;
    const total = clean.reduce((sum, value) => sum + clamp(value - middle, 0, effectiveCap), 0);
    if (total > 1) low = middle;
    else high = middle;
  }
  const weights = clean.map((value) => clamp(value - (low + high) / 2, 0, effectiveCap));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return total > 1e-12 ? weights.map((value) => value / total) : clean.map(() => 1 / count);
}

function shrunkCovAnnual(returns) {
  const observations = returns.length;
  const assets = returns[0]?.length || 0;
  if (!assets) return [];
  if (assets === 1) {
    const values = returns.map((row) => safeNumber(row[0]));
    const mean = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
    const variance = observations >= 2
      ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (observations - 1) * DAYS_PER_YEAR
      : 0.04;
    return [[Math.max(1e-4, variance)]];
  }
  const means = Array.from({ length: assets }, (_, column) => returns.reduce((sum, row) => sum + safeNumber(row[column]), 0) / Math.max(1, observations));
  const covariance = Array.from({ length: assets }, (_, row) => Array.from({ length: assets }, (_, column) => {
    if (observations < 2) return 0;
    return returns.reduce((sum, values) => sum + (safeNumber(values[row]) - means[row]) * (safeNumber(values[column]) - means[column]), 0) / (observations - 1) * DAYS_PER_YEAR;
  }));
  const shrinkage = observations >= 120 ? 0.25 : 0.40;
  return covariance.map((row, i) => row.map((value, j) => (
    (1 - shrinkage) * value + (i === j ? shrinkage * Math.max(1e-4, covariance[i][i]) + 1e-4 : 0)
  )));
}

function matrixVector(matrix, vector) {
  return matrix.map((row) => row.reduce((sum, value, index) => sum + value * vector[index], 0));
}

function dot(left, right) {
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
}

function quadratic(vector, matrix) {
  return dot(vector, matrixVector(matrix, vector));
}

function inverse(matrix) {
  const size = matrix.length;
  const work = matrix.map((row, i) => row.concat(row.map((_, j) => Number(i === j))));
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(work[row][column]) > Math.abs(work[pivot][column])) pivot = row;
    }
    if (Math.abs(work[pivot][column]) < 1e-14) throw new Error("Macierz kowariancji jest osobliwa.");
    [work[column], work[pivot]] = [work[pivot], work[column]];
    const divisor = work[column][column];
    work[column] = work[column].map((value) => value / divisor);
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = work[row][column];
      work[row] = work[row].map((value, index) => value - factor * work[column][index]);
    }
  }
  return work.map((row) => row.slice(size));
}

export function computeOptimalWeights(returns, mode = "AUTO_MAX_SHARPE", maxWeightPct = 35, rfAnnual = RF_DEFAULT) {
  const observations = returns.length;
  const assets = returns[0]?.length || 0;
  if (!assets) return [];
  if (assets === 1) return [1];
  const cap = clamp(Number(maxWeightPct) / 100, 1 / assets, 1);
  const strategy = String(mode || "AUTO_MAX_SHARPE").toUpperCase();
  if (strategy === "AUTO_EQUAL" || observations < 15) return Array(assets).fill(1 / assets);

  const covariance = shrunkCovAnnual(returns);
  const vols = covariance.map((row, index) => Math.sqrt(Math.max(1e-6, row[index])));
  if (strategy === "AUTO_RISK_PARITY") {
    let weights = projectCappedSimplex(vols.map((vol) => 1 / vol), cap);
    for (let iteration = 0; iteration < 40; iteration += 1) {
      const portfolioVariance = quadratic(weights, covariance);
      if (portfolioVariance <= 1e-12) break;
      const riskContributions = weights.map((weight, index) => weight * matrixVector(covariance, weights)[index]);
      const next = projectCappedSimplex(weights.map((weight, index) => {
        const ratio = Math.sqrt((portfolioVariance / assets) / Math.max(1e-10, riskContributions[index]));
        return weight * clamp(ratio, 0.5, 1.8);
      }), cap);
      const delta = Math.max(...next.map((weight, index) => Math.abs(weight - weights[index])));
      weights = next;
      if (delta < 1e-5) break;
    }
    return weights;
  }
  if (strategy === "AUTO_MIN_VAR") {
    let weights = projectCappedSimplex(vols.map((vol) => 1 / (vol ** 2)), cap);
    const norm = Math.sqrt(covariance.reduce((sum, row) => sum + row.reduce((inner, value) => inner + value ** 2, 0), 0));
    const learningRate = 0.8 / Math.max(1e-3, norm);
    for (let iteration = 0; iteration < 120; iteration += 1) {
      const next = projectCappedSimplex(weights.map((weight, index) => weight - learningRate * matrixVector(covariance, weights)[index]), cap);
      const delta = Math.max(...next.map((weight, index) => Math.abs(weight - weights[index])));
      weights = next;
      if (delta < 1e-6) break;
    }
    return weights;
  }

  const meanReturns = Array.from({ length: assets }, (_, column) => (
    returns.reduce((sum, row) => sum + safeNumber(row[column]), 0) / observations * DAYS_PER_YEAR
  ));
  const shrunkMean = meanReturns.map((value) => 0.8 * value + 0.2 * meanReturns.reduce((sum, item) => sum + item, 0) / assets);
  let excessMean = shrunkMean.map((value) => value - rfAnnual);
  if (Math.max(...excessMean) <= 0.005) excessMean = shrunkMean.map((value) => value - Math.min(...shrunkMean) + 0.01);
  let weights;
  try {
    weights = projectCappedSimplex(matrixVector(inverse(covariance), excessMean.map((value) => Math.max(0.005, value))), cap);
  } catch {
    weights = Array(assets).fill(1 / assets);
  }
  const sharpe = (candidate) => dot(candidate, excessMean) / Math.sqrt(Math.max(1e-12, quadratic(candidate, covariance)));
  let bestWeights = [...weights];
  let bestSharpe = sharpe(weights);
  for (let step = 0; step < 120; step += 1) {
    const portfolioVol = Math.sqrt(Math.max(1e-12, quadratic(weights, covariance)));
    const covWeight = matrixVector(covariance, weights);
    const expectedExcess = dot(weights, excessMean);
    const gradient = excessMean.map((value, index) => (
      (value * portfolioVol - expectedExcess * covWeight[index] / portfolioVol) / (portfolioVol ** 2)
    ));
    const candidate = projectCappedSimplex(weights.map((weight, index) => weight + (0.15 / (1 + 0.03 * step)) * gradient[index]), cap);
    const candidateSharpe = sharpe(candidate);
    if (candidateSharpe > bestSharpe) {
      bestSharpe = candidateSharpe;
      bestWeights = [...candidate];
    }
    const delta = Math.max(...candidate.map((weight, index) => Math.abs(weight - weights[index])));
    weights = candidate;
    if (delta < 1e-6) break;
  }
  return bestWeights;
}

function isRebalance(previousDate, currentDate, frequency, walkForward) {
  if (!previousDate || !currentDate) return false;
  const prior = new Date(`${previousDate}T00:00:00Z`);
  const current = new Date(`${currentDate}T00:00:00Z`);
  const freq = frequency === "NONE" && walkForward ? "Q" : frequency;
  if (freq === "Q") return Math.floor(prior.getUTCMonth() / 3) !== Math.floor(current.getUTCMonth() / 3) || prior.getUTCFullYear() !== current.getUTCFullYear();
  if (freq === "H") return Math.floor(prior.getUTCMonth() / 6) !== Math.floor(current.getUTCMonth() / 6) || prior.getUTCFullYear() !== current.getUTCFullYear();
  if (freq === "Y") return prior.getUTCFullYear() !== current.getUTCFullYear();
  if (freq === "M") return prior.getUTCMonth() !== current.getUTCMonth() || prior.getUTCFullYear() !== current.getUTCFullYear();
  return false;
}

export function simulateEquityWithFees({
  returns, dates, tickers, sides, initialWeights, initialCapital = 10000,
  feeCommissionPct = 0.39, feeTerAnnualPct = 0, shortBorrowAnnualPct = 1.5,
  rebalanceFreq = "Q", taxBelka = false, allocMode = "MANUAL",
  maxWeightPct = 35, rfAnnual = RF_DEFAULT,
}) {
  const days = returns.length;
  const assets = tickers.length;
  if (!days || !assets) throw new Error("Brak obserwacji do symulacji portfela.");
  const signs = sides.map((value) => String(value).toUpperCase() === "SHORT" ? -1 : 1);
  const shortFlags = sides.map((value) => String(value).toUpperCase() === "SHORT" ? 1 : 0);
  const directedReturns = returns.map((row) => row.map((value, index) => safeNumber(value) * signs[index]));
  const strategy = String(allocMode || "MANUAL").toUpperCase();
  const walkForward = ["AUTO_MAX_SHARPE", "AUTO_RISK_PARITY", "AUTO_MIN_VAR"].includes(strategy);
  let currentWeights = walkForward ? Array(assets).fill(1 / assets) : [...initialWeights];
  const grossValues = currentWeights.map((weight) => weight * initialCapital);
  let netValues = currentWeights.map((weight) => weight * (initialCapital - initialCapital * Math.max(0, feeCommissionPct / 100)));
  let commissionPaid = initialCapital * Math.max(0, feeCommissionPct / 100);
  let terPaid = 0;
  let borrowPaid = 0;
  let rebalances = 0;
  let previousNet = initialCapital;
  const grossCurve = [];
  const netCurve = [];
  const netDailyReturns = [];
  const dailyTer = Math.max(0, feeTerAnnualPct / 100) / DAYS_PER_YEAR;
  const dailyBorrow = Math.max(0, shortBorrowAnnualPct / 100) / DAYS_PER_YEAR;
  const commissionRate = Math.max(0, feeCommissionPct / 100);

  for (let day = 0; day < days; day += 1) {
    directedReturns[day].forEach((value, index) => {
      const step = Math.max(0.05, 1 + value);
      grossValues[index] = Math.max(0, grossValues[index] * step);
      netValues[index] = Math.max(0, netValues[index] * step);
    });
    if (dailyTer > 0) {
      terPaid += netValues.reduce((sum, value) => sum + value, 0) * dailyTer;
      netValues = netValues.map((value) => value * (1 - dailyTer));
    }
    if (dailyBorrow > 0) {
      const cost = netValues.reduce((sum, value, index) => sum + value * shortFlags[index], 0) * dailyBorrow;
      borrowPaid += cost;
      netValues = netValues.map((value, index) => value * (1 - shortFlags[index] * dailyBorrow));
    }
    const shouldRebalance = day > 0 && isRebalance(dates[day - 1], dates[day], rebalanceFreq, walkForward);
    if (shouldRebalance) {
      const target = walkForward && day >= 60
        ? computeOptimalWeights(directedReturns.slice(0, day), strategy, maxWeightPct, rfAnnual)
        : currentWeights;
      const grossTotal = grossValues.reduce((sum, value) => sum + value, 0);
      const netTotal = netValues.reduce((sum, value) => sum + value, 0);
      const fee = netValues.reduce((sum, value, index) => sum + Math.abs(target[index] * netTotal - value), 0) * commissionRate;
      commissionPaid += fee;
      target.forEach((weight, index) => {
        grossValues[index] = weight * grossTotal;
        netValues[index] = weight * Math.max(0, netTotal - fee);
      });
      currentWeights = target;
      rebalances += 1;
    }
    const grossTotal = grossValues.reduce((sum, value) => sum + value, 0);
    const netTotal = netValues.reduce((sum, value) => sum + value, 0);
    grossCurve.push(grossTotal);
    netCurve.push(netTotal);
    netDailyReturns.push(previousNet > 0 ? netTotal / previousNet - 1 : 0);
    previousNet = netTotal;
  }

  const grossFinal = grossCurve[grossCurve.length - 1] ?? initialCapital;
  const netFinalBeforeTax = netCurve[netCurve.length - 1] ?? initialCapital;
  const tax = taxBelka ? Math.max(0, netFinalBeforeTax - initialCapital) * 0.19 : 0;
  const netFinal = netFinalBeforeTax - tax;
  const years = Math.max(1 / DAYS_PER_YEAR, days / DAYS_PER_YEAR);
  const grossReturn = (grossFinal / initialCapital - 1) * 100;
  const netReturn = (netFinal / initialCapital - 1) * 100;
  const excess = netDailyReturns.map((value) => value - rfAnnual / DAYS_PER_YEAR);
  const excessVol = sampleStd(excess);
  return {
    gross_curve: grossCurve,
    net_curve: netCurve,
    net_daily_returns: netDailyReturns,
    initial_capital: round(initialCapital, 2),
    final_gross_pln: round(grossFinal, 2),
    final_net_pln: round(netFinal, 2),
    profit_gross_pln: round(grossFinal - initialCapital, 2),
    profit_net_pln: round(netFinal - initialCapital, 2),
    gross_ret_pct: round(grossReturn, 2),
    net_ret_pct: round(netReturn, 2),
    cagr_gross_pct: round((Math.max(1, grossFinal) / initialCapital) ** (1 / years) * 100 - 100, 2),
    cagr_net_pct: round((Math.max(1, netFinal) / initialCapital) ** (1 / years) * 100 - 100, 2),
    sharpe_net: round(excessVol > 1e-12 ? mean(excess) / excessVol * Math.sqrt(DAYS_PER_YEAR) : 0, 3),
    max_dd_net_pct: round(maxDrawdown(netCurve), 2),
    fees_commission_pln: round(commissionPaid, 2),
    fees_ter_pln: round(terPaid, 2),
    fees_short_borrow_pln: round(borrowPaid, 2),
    fees_total_pln: round(commissionPaid + terPaid + borrowPaid, 2),
    tax_belka_pln: round(tax, 2),
    fee_drag_pp: round(grossReturn - netReturn, 2),
    n_rebalances: rebalances,
  };
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + safeNumber(value), 0) / values.length : 0;
}

function sampleStd(values) {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (safeNumber(value) - average) ** 2, 0) / (values.length - 1));
}

function round(value, digits = 2) {
  const number = safeNumber(value, 0);
  const factor = 10 ** digits;
  return Math.round((number + Number.EPSILON) * factor) / factor;
}

function maxDrawdown(wealth) {
  let high = 0;
  let minimum = 0;
  wealth.forEach((value) => {
    high = Math.max(high, value);
    if (high > 0) minimum = Math.min(minimum, value / high - 1);
  });
  return minimum * 100;
}

function percentile(values, percentileValue) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * percentileValue;
  const lower = Math.floor(position);
  const fraction = position - lower;
  return sorted[lower] + (sorted[Math.min(sorted.length - 1, lower + 1)] - sorted[lower]) * fraction;
}

function capm(assetReturns, benchmarkReturns, rfDaily) {
  if (assetReturns.length < 10 || sampleStd(benchmarkReturns.map((value) => value - rfDaily)) < 1e-12) {
    return { alpha_annual_pct: 0, beta: 1 };
  }
  const x = benchmarkReturns.map((value) => value - rfDaily);
  const y = assetReturns.map((value) => value - rfDaily);
  const xMean = mean(x);
  const yMean = mean(y);
  const sumSquares = x.reduce((sum, value) => sum + (value - xMean) ** 2, 0);
  const cross = x.reduce((sum, value, index) => sum + (value - xMean) * (y[index] - yMean), 0);
  const beta = sumSquares > 1e-14 ? cross / sumSquares : 1;
  return { alpha_annual_pct: (yMean - beta * xMean) * DAYS_PER_YEAR * 100, beta };
}

function performanceStats(returns, initialCapital, rfAnnual) {
  const daily = returns.map((value) => safeNumber(value));
  const n = daily.length;
  const curve = [];
  let value = initialCapital;
  daily.forEach((item) => {
    value *= 1 + item;
    curve.push(value);
  });
  const years = Math.max(1 / DAYS_PER_YEAR, n / DAYS_PER_YEAR);
  const excess = daily.map((item) => item - rfAnnual / DAYS_PER_YEAR);
  const downside = excess.map((item) => Math.min(0, item));
  const downsideDeviation = Math.sqrt(mean(downside.map((item) => item ** 2)));
  const vol = sampleStd(daily);
  const sharpe = sampleStd(excess) > 1e-12 ? mean(excess) / sampleStd(excess) * Math.sqrt(DAYS_PER_YEAR) : 0;
  const sortino = downsideDeviation > 1e-12 ? mean(excess) / downsideDeviation * Math.sqrt(DAYS_PER_YEAR) : 0;
  const final = curve[curve.length - 1] ?? initialCapital;
  const cagr = (Math.max(1, final) / initialCapital) ** (1 / years) * 100 - 100;
  const dd = maxDrawdown(curve);
  return {
    curve,
    final_pln: round(final),
    profit_pln: round(final - initialCapital),
    total_return_pct: round((final / initialCapital - 1) * 100),
    cagr_pct: round(cagr),
    ann_vol_pct: round(vol * Math.sqrt(DAYS_PER_YEAR) * 100),
    sharpe: round(sharpe, 3),
    sortino: round(sortino, 3),
    calmar: round(Math.abs(dd) > 1e-12 ? cagr / Math.abs(dd) : 0, 3),
    max_dd_pct: round(dd),
    var95_pct: round(percentile(daily, 0.05) * 100),
    cvar95_pct: round(mean(daily.filter((value) => value <= percentile(daily, 0.05))) * 100),
  };
}

function correlation(left, right) {
  if (left.length < 2 || right.length < 2) return 0;
  const leftMean = mean(left);
  const rightMean = mean(right);
  const leftDev = left.map((value) => value - leftMean);
  const rightDev = right.map((value) => value - rightMean);
  const denominator = Math.sqrt(dot(leftDev, leftDev) * dot(rightDev, rightDev));
  return denominator > 1e-12 ? dot(leftDev, rightDev) / denominator : 0;
}

function correlationMatrix(returns) {
  const assets = returns[0]?.length || 0;
  const columns = Array.from({ length: assets }, (_, column) => returns.map((row) => row[column]));
  return columns.map((left, i) => columns.map((right, j) => i === j ? 1 : correlation(left, right)));
}

function weeklyReturns(returns, dates) {
  const grouped = new Map();
  dates.forEach((date, index) => {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const daysUntilFriday = (5 - weekday + 7) % 7;
    const weekEnding = new Date(Date.parse(`${date}T00:00:00Z`) + daysUntilFriday * 86400000).toISOString().slice(0, 10);
    if (!grouped.has(weekEnding)) grouped.set(weekEnding, Array(returns[index].length).fill(1));
    const row = grouped.get(weekEnding);
    returns[index].forEach((value, column) => { row[column] *= 1 + safeNumber(value); });
  });
  const weeklyRows = [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, row]) => row.map((factor) => factor - 1));
  return weeklyRows.slice(1);
}

function annualReturns(dates, returns) {
  const years = new Map();
  dates.forEach((date, index) => {
    const year = String(date).slice(0, 4);
    years.set(year, (years.get(year) || 1) * (1 + safeNumber(returns[index])));
  });
  return [...years.entries()].map(([year, factor]) => ({ year, return_pct: round((factor - 1) * 100) }));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Nie można odczytać ${url} (HTTP ${response.status}).`);
  return response.json();
}

function rateForBond(bond, rfAnnualPct) {
  if (bond.rate_type) {
    const base = safeNumber(bond.first_period_rate_pct, rfAnnualPct);
    return (base + safeNumber(bond.margin_pct)) / 100;
  }
  if (finite(bond.fixed_rate_pct)) return Number(bond.fixed_rate_pct) / 100;
  const base = finite(bond.base_rate_pct) ? Number(bond.base_rate_pct) : rfAnnualPct;
  return (base + safeNumber(bond.margin_pct)) / 100;
}

function buildBondHistory(position, bondBundle, benchmarkDates, rfAnnualPct, durationSensitivity) {
  const ticker = String(position.ticker).toUpperCase();
  const marketBond = bondBundle?.catalyst?.bonds?.find((bond) => String(bond.ticker).toUpperCase() === ticker);
  const retailBond = bondBundle?.mf_retail_offer?.bonds?.find((bond) => String(bond.code).toUpperCase() === ticker);
  const bond = marketBond || retailBond;
  if (!bond) throw new Error(`Brak parametrów obligacji ${ticker} w lokalnym pakiecie obligacji.`);
  const annualRate = rateForBond(bond, rfAnnualPct);
  const startValue = marketBond ? safeNumber(bond.clean_price_pct, 100) : 100;
  const periodsPerYear = marketBond
    ? Math.max(1, safeNumber(bond.freq, 1))
    : (bond.payout_mode === "maturity" ? 1 : 12);
  const ratesHistory = [...(((bondBundle?.snapshot?.nbp_rates?.history_ref) || []))]
    .filter((item) => item?.date && finite(item.val))
    .sort((left, right) => left.date.localeCompare(right.date));
  const currentReference = safeNumber(bondBundle?.snapshot?.nbp_rates?.rates_pct?.reference, rfAnnualPct);
  const estimatedDuration = safeNumber(
    bond.duration_years ?? bond.Duration_Stopy_Lat,
    Math.max(0.25, safeNumber(bond.years_to_maturity, 1) / (1 + annualRate / periodsPerYear)),
  );
  let rateIndex = 0;
  const origin = benchmarkDates[0];
  return {
    ticker,
    name: marketBond?.issuer || retailBond.name || ticker,
    asset_type: "bond",
    sector_16: "obligacje",
    index_group: "Obligacje",
    simulated: true,
    simulation_note: `Symulowana kapitalizacja kuponu${marketBond && durationSensitivity ? " z przybliżeniem duration na bazie stopy NBP" : ""}; nie jest historyczną wyceną rynkową.`,
    history: benchmarkDates.map((date) => {
      const elapsedDays = Math.max(0, (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${origin}T00:00:00Z`)) / 86400000);
      while (rateIndex + 1 < ratesHistory.length && ratesHistory[rateIndex + 1].date <= date) rateIndex += 1;
      const historicalReference = ratesHistory[rateIndex]?.date <= date ? Number(ratesHistory[rateIndex].val) : currentReference;
      const duration = Math.max(0.25, estimatedDuration - elapsedDays / 365.25);
      const durationFactor = marketBond && durationSensitivity
        ? Math.max(0.5, 1 - duration * (historicalReference - currentReference) / 100)
        : 1;
      return {
        trade_date: date,
        close: startValue * ((1 + Math.max(-0.99, annualRate) / periodsPerYear) ** (elapsedDays / 365.25 * periodsPerYear)) * durationFactor,
      };
    }),
    annual_rate_pct: round(annualRate * 100),
  };
}

async function loadAssetHistory(position, context) {
  const ticker = String(position.ticker).toUpperCase();
  const key = `${position.asset_type}:${ticker}`;
  if (context.cache.has(key)) return context.cache.get(key);
  let result;
  if (position.asset_type === "bond") {
    result = buildBondHistory(position, context.bondBundle, context.benchmarkDates, context.rfAnnualPct, context.durationSensitivity);
  } else {
    const folder = position.asset_type === "etf" ? "etfs" : "stocks";
    const detail = await fetchJson(`data/${folder}/${encodeURIComponent(ticker)}.json`);
    const history = detail.history || [];
    if (!history.length) throw new Error(`Brak historii kursu dla ${ticker}.`);
    const metadata = context.assetMetadata.get(`${position.asset_type}:${ticker}`) || {};
    result = { ...metadata, ticker, asset_type: position.asset_type, history, simulated: false };
  }
  context.cache.set(key, result);
  return result;
}

function buildAlignedReturns(histories, selectedDates) {
  const dates = [...new Set(histories.flatMap((asset) => asset.history.map((item) => item.trade_date)).concat(selectedDates || []))].sort();
  const priceMaps = histories.map((asset) => {
    const map = new Map();
    asset.history.forEach((item) => {
      if (finite(item.close) && Number(item.close) > 0) map.set(item.trade_date, Number(item.close));
    });
    return map;
  });
  let previous = priceMaps.map(() => null);
  const rows = [];
  const alignedDates = [];
  dates.forEach((date) => {
    const values = priceMaps.map((map, index) => {
      if (map.has(date)) previous[index] = map.get(date);
      return previous[index];
    });
    if (values.every((value) => value !== null)) {
      alignedDates.push(date);
      rows.push(values);
    }
  });
  if (rows.length < 16) throw new Error("Za krótki wspólny okres historii instrumentów (wymagane co najmniej 15 sesji).");
  const returns = rows.slice(1).map((row, index) => row.map((value, column) => clamp(value / rows[index][column] - 1, -0.5, 0.8)));
  return { dates: alignedDates.slice(1), returns };
}

function drawdownCurve(values) {
  let peak = 0;
  return values.map((value) => {
    peak = Math.max(peak, value);
    return peak > 0 ? (value / peak - 1) * 100 : 0;
  });
}

function benchmarkReturnsFor(benchmark, dates) {
  const returns = new Map((benchmark?.dates || []).map((date, index) => [date, safeNumber(benchmark.returns?.[index])]));
  return dates.map((date) => returns.get(date) || 0);
}

function metricBundle(returns, benchmarkReturns, initialCapital, rfAnnual) {
  const portfolio = performanceStats(returns, initialCapital, rfAnnual);
  const bench = performanceStats(benchmarkReturns, initialCapital, rfAnnual);
  const regression = capm(returns, benchmarkReturns, rfAnnual / DAYS_PER_YEAR);
  const active = returns.map((value, index) => value - benchmarkReturns[index]);
  const trackingError = sampleStd(active) * Math.sqrt(DAYS_PER_YEAR) * 100;
  return {
    ...portfolio,
    beta: round(regression.beta, 3),
    alpha_annual_pct: round(regression.alpha_annual_pct, 2),
    information_ratio: round(trackingError > 1e-9 ? mean(active) * DAYS_PER_YEAR * 100 / trackingError : 0, 3),
    tracking_error_pct: round(trackingError, 2),
    benchmark: bench,
  };
}

export function evaluatePortfolioAudit({ riskMetrics, performance, positions, portfolioWeights, correlations, benchmarkMetrics, portfolioMetadata = [] }) {
  const sharpe = safeNumber(riskMetrics.sharpe);
  const maxDrawdownPct = safeNumber(riskMetrics.max_dd_pct);
  const effectiveAssets = safeNumber(riskMetrics.effective_assets, positions.length);
  const averageCorrelation = safeNumber(riskMetrics.average_correlation);
  const hhi = safeNumber(riskMetrics.hhi);
  const benchmarkReturn = safeNumber(benchmarkMetrics?.total_return_pct);
  const spread = safeNumber(performance.net_ret_pct) - benchmarkReturn;
  const totalCost = safeNumber(performance.fees_total_pln);
  const finalValue = Math.max(1, safeNumber(performance.final_net_pln));
  const costPct = totalCost / finalValue * 100;
  const weights = positions.map((position, index) => ({
    ...position,
    weight_pct: safeNumber(portfolioWeights[index]) * 100,
    risk_contribution_pct: safeNumber(riskMetrics.risk_contributions_pct?.[index]),
    annual_return_pct: safeNumber(riskMetrics.asset_returns_pct?.[index]),
  }));
  const largest = weights.reduce((max, item) => item.weight_pct > (max?.weight_pct ?? -1) ? item : max, null);
  const assetClassWeights = {};
  const sectorWeights = {};
  weights.forEach((item) => {
    const typeLabel = item.asset_type === "stock" ? "Akcje" : item.asset_type === "etf" ? "ETF" : "Obligacje";
    assetClassWeights[typeLabel] = (assetClassWeights[typeLabel] || 0) + item.weight_pct;
    const metadata = portfolioMetadata.find((entry) => entry.ticker === item.ticker && entry.asset_type === item.asset_type) || {};
    const sector = metadata.sector_16 || typeLabel;
    sectorWeights[sector] = (sectorWeights[sector] || 0) + item.weight_pct;
  });
  const classCount = Object.values(assetClassWeights).filter((value) => value > 0.01).length;
  const largestSectorShare = Math.max(0, ...Object.values(sectorWeights)) / 100;
  const scoreParts = {
    sharpe: clamp((sharpe + 0.2) / 1.6, 0, 1) * 25,
    drawdown: clamp((50 + maxDrawdownPct) / 40, 0, 1) * 20,
    diversification: clamp(effectiveAssets / 8, 0, 1) * 10
      + clamp(1 - Math.max(0, averageCorrelation), 0, 1) * 5
      + clamp((classCount - 1) / 2, 0, 1) * 5
      + clamp(1 - largestSectorShare, 0, 1) * 5,
    benchmark: clamp((spread + 10) / 30, 0, 1) * 20,
    costs: clamp(1 - costPct / 5, 0, 1) * 10,
  };
  const score = Math.round(Object.values(scoreParts).reduce((sum, value) => sum + value, 0));
  const grade = score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
  const strongest = [];
  const risks = [];
  if (sharpe >= 1) strongest.push(`Sharpe ${sharpe.toFixed(2)} — dodatnia premia za ryzyko w badanym okresie.`);
  if (spread > 0) strongest.push(`Zwrot portfela przewyższył benchmark o ${spread.toFixed(2)} p.p.`);
  if (effectiveAssets >= 5) strongest.push(`Efektywna liczba pozycji wynosi ${effectiveAssets.toFixed(1)} (HHI ${hhi.toFixed(3)}).`);
  if (averageCorrelation < 0.35 && positions.length > 1) strongest.push(`Średnia korelacja składników wynosi ${averageCorrelation.toFixed(2)}.`);
  if (classCount >= 2) strongest.push(`Ekspozycja obejmuje ${classCount} klasy aktywów.`);
  if (!strongest.length) strongest.push(`Portfel zawiera ${positions.length} pozycji; analiza obejmuje ${riskMetrics.observations || 0} sesji.`);
  if (largest && largest.weight_pct > 35) risks.push(`Największa pozycja ${largest.ticker} stanowi ${largest.weight_pct.toFixed(1)}% portfela.`);
  if (sharpe < 0.5) risks.push(`Sharpe ${sharpe.toFixed(2)} jest poniżej progu 0,50.`);
  if (maxDrawdownPct < -25) risks.push(`Maksymalne obsunięcie wyniosło ${maxDrawdownPct.toFixed(1)}%.`);
  if (positions.length > 1 && averageCorrelation > 0.7) risks.push(`Średnia korelacja ${averageCorrelation.toFixed(2)} wskazuje na małą dywersyfikację.`);
  if (largestSectorShare > 0.5) risks.push(`Największy sektor ma ${ (largestSectorShare * 100).toFixed(1) }% ekspozycji.`);
  for (let left = 0; left < positions.length; left += 1) {
    for (let right = left + 1; right < positions.length; right += 1) {
      if (Math.abs(safeNumber(correlations[left]?.[right])) >= 0.7) {
        risks.push(`Korelacja ${positions[left].ticker}–${positions[right].ticker} wynosi ${safeNumber(correlations[left][right]).toFixed(2)}.`);
      }
    }
  }
  if (!assetClassWeights.Obligacje) risks.push("Portfel nie ma ekspozycji na obligacje ani bufora dłużnego.");
  if (costPct > 2) risks.push(`Koszty ${totalCost.toFixed(2)} zł odpowiadają ${costPct.toFixed(2)}% wartości końcowej.`);
  if (spread < 0) risks.push(`Zwrot portfela był niższy od benchmarku o ${Math.abs(spread).toFixed(2)} p.p.`);
  if (!risks.length) risks.push(`Największa pozycja to ${largest?.ticker || "—"} (${largest?.weight_pct.toFixed(1) || "0.0"}%); koszty wyniosły ${totalCost.toFixed(2)} zł.`);
  return {
    score,
    grade,
    score_parts: Object.fromEntries(Object.entries(scoreParts).map(([key, value]) => [key, round(value, 1)])),
    hhi: round(hhi, 4),
    effective_assets: round(effectiveAssets, 2),
    average_correlation: round(averageCorrelation, 3),
    asset_class_weights: Object.fromEntries(Object.entries(assetClassWeights).map(([key, value]) => [key, round(value, 2)])),
    sector_weights: Object.fromEntries(Object.entries(sectorWeights).map(([key, value]) => [key, round(value, 2)])),
    strengths: strongest,
    risks,
    weights,
    correlation_matrix: correlations,
  };
}

export async function runPortfolioBacktest({
  positions,
  portfolio,
  portfolioBundle,
  bondBundle,
  assetMetadata = [],
  years = 3,
  onProgress = () => {},
}) {
  if (!Array.isArray(positions) || !positions.length) throw new Error("Dodaj co najmniej jeden instrument do portfela.");
  const rfAnnual = safeNumber(portfolioBundle?.rf_annual_pct, RF_DEFAULT * 100) / 100;
  const metadataMap = new Map(assetMetadata.map((item) => [`${item.asset_type}:${item.ticker}`, item]));
  const benchmarks = portfolioBundle?.benchmarks || {};
  const benchmarkMain = BENCHMARK_NAMES.includes(portfolio?.benchmark_main) ? portfolio.benchmark_main : "WIG20";
  const benchmarkDates = benchmarks[benchmarkMain]?.dates || Object.values(benchmarks)[0]?.dates || [];
  const cache = new Map();
  const context = {
    cache,
    bondBundle,
    benchmarkDates,
    rfAnnualPct: rfAnnual * 100,
    durationSensitivity: Boolean(portfolio?.duration_sensitivity),
    assetMetadata: metadataMap,
  };
  onProgress("Ładowanie historii instrumentów…");
  const loaded = await Promise.all(positions.map((position) => loadAssetHistory(position, context)));
  const simulationNotes = loaded.filter((asset) => asset.simulated).map((asset) => asset.simulation_note);
  const aligned = buildAlignedReturns(loaded, benchmarkDates);
  const latestDate = aligned.dates[aligned.dates.length - 1];
  const periodYears = Number(years);
  const startDate = periodYears > 0
    ? new Date(Date.parse(`${latestDate}T00:00:00Z`) - periodYears * 366 * 86400000).toISOString().slice(0, 10)
    : aligned.dates[0];
  const startIndex = Math.max(0, aligned.dates.findIndex((date) => date >= startDate));
  const dates = aligned.dates.slice(startIndex);
  const rawReturns = aligned.returns.slice(startIndex);
  if (rawReturns.length < 15) throw new Error("Wybrany horyzont zawiera mniej niż 15 wspólnych sesji.");

  const sides = positions.map((position) => position.asset_type === "bond" ? "LONG" : (position.side === "SHORT" ? "SHORT" : "LONG"));
  const directedReturns = rawReturns.map((row) => row.map((value, index) => value * (sides[index] === "SHORT" ? -1 : 1)));
  const rawWeightSum = positions.reduce((sum, position) => sum + Math.max(0, safeNumber(position.weight_pct)), 0);
  const manualWeights = rawWeightSum > 0
    ? positions.map((position) => Math.max(0, safeNumber(position.weight_pct)) / rawWeightSum)
    : Array(positions.length).fill(1 / positions.length);
  const allocationMode = String(portfolio?.alloc_mode || "MANUAL").toUpperCase();
  const maxWeight = clamp(safeNumber(portfolio?.max_weight_pct, 35), 10, 100);
  const initialWeights = allocationMode === "MANUAL"
    ? manualWeights
    : computeOptimalWeights(directedReturns, allocationMode, maxWeight, rfAnnual);
  onProgress("Symulacja kosztów, rebalansowania i benchmarków…");
  const simulation = simulateEquityWithFees({
    returns: rawReturns,
    dates,
    tickers: positions.map((position) => position.ticker),
    sides,
    initialWeights,
    initialCapital: Math.max(100, safeNumber(portfolio?.initial_capital, 10000)),
    feeCommissionPct: safeNumber(portfolio?.fee_commission_pct, 0.39),
    feeTerAnnualPct: safeNumber(portfolio?.fee_ter_annual_pct),
    shortBorrowAnnualPct: safeNumber(portfolio?.short_borrow_annual_pct, 1.5),
    rebalanceFreq: portfolio?.rebalance_freq || "Q",
    taxBelka: Boolean(portfolio?.tax_belka),
    allocMode: allocationMode,
    maxWeightPct: maxWeight,
    rfAnnual,
  });
  const portfolioReturns = directedReturns.map((row) => dot(row, initialWeights));
  const benchmarkComparison = {};
  const benchmarkReturns = {};
  BENCHMARK_NAMES.forEach((name) => {
    const alignedReturns = benchmarkReturnsFor(benchmarks[name], dates);
    if (benchmarks[name] && alignedReturns.length) {
      benchmarkReturns[name] = alignedReturns;
      const comparison = metricBundle(portfolioReturns, alignedReturns, simulation.initial_capital, rfAnnual);
      benchmarkComparison[name] = {
        ...comparison.benchmark,
        beta: comparison.beta,
        alpha_annual_pct: comparison.alpha_annual_pct,
        information_ratio: comparison.information_ratio,
      };
    }
  });
  const mainReturns = benchmarkReturns[benchmarkMain] || benchmarkReturns[Object.keys(benchmarkReturns)[0]] || Array(dates.length).fill(0);
  const riskMetrics = metricBundle(portfolioReturns, mainReturns, simulation.initial_capital, rfAnnual);
  const matrix = correlationMatrix(weeklyReturns(directedReturns, dates));
  const covariance = shrunkCovAnnual(directedReturns);
  const portVol = Math.sqrt(Math.max(1e-12, quadratic(initialWeights, covariance)));
  const covTimesWeight = matrixVector(covariance, initialWeights);
  const riskContributions = initialWeights.map((weight, index) => portVol > 1e-9 ? weight * covTimesWeight[index] / (portVol ** 2) * 100 : weight * 100);
  const hhi = initialWeights.reduce((sum, weight) => sum + weight ** 2, 0);
  const averageCorrelations = matrix.length > 1
    ? matrix.flatMap((row, i) => row.slice(i + 1)).reduce((sum, value, _, array) => sum + value / array.length, 0)
    : 0;
  riskMetrics.hhi = round(hhi, 4);
  riskMetrics.effective_assets = round(hhi > 1e-9 ? 1 / hhi : positions.length, 2);
  riskMetrics.average_correlation = round(averageCorrelations, 3);
  riskMetrics.risk_contributions_pct = riskContributions.map((value) => round(value, 2));
  riskMetrics.asset_returns_pct = positions.map((_, index) => {
    const series = directedReturns.map((row) => row[index]);
    return round(((Math.max(1e-6, series.reduce((product, value) => product * (1 + value), 1)) ** (DAYS_PER_YEAR / series.length)) - 1) * 100, 2);
  });
  riskMetrics.observations = dates.length;
  const mainBenchmark = benchmarkComparison[benchmarkMain] || benchmarkComparison[Object.keys(benchmarkComparison)[0]] || performanceStats([], simulation.initial_capital, rfAnnual);
  const audit = evaluatePortfolioAudit({
    riskMetrics,
    performance: simulation,
    positions,
    portfolioWeights: initialWeights,
    correlations: matrix,
    benchmarkMetrics: mainBenchmark,
    portfolioMetadata: assetMetadata,
  });
  const curves = {
    dates,
    portfolio_net: simulation.net_curve,
    portfolio_drawdown: drawdownCurve(simulation.net_curve),
  };
  Object.entries(benchmarkComparison).forEach(([name, metrics]) => {
    curves[name] = metrics.curve;
    curves[`${name}_drawdown`] = drawdownCurve(metrics.curve);
  });
  const assets = positions.map((position, index) => ({
    ...position,
    side: sides[index],
    weight_pct: round(initialWeights[index] * 100, 2),
    annual_return_pct: riskMetrics.asset_returns_pct[index],
    risk_contribution_pct: riskMetrics.risk_contributions_pct[index],
    avg_correlation: round(matrix[index].filter((_, j) => j !== index).reduce((sum, value, _, array) => sum + value / Math.max(1, array.length), 0), 3),
    simulated: loaded[index].simulated,
    simulation_note: loaded[index].simulation_note || null,
  }));
  return {
    portfolio: {
      ...portfolio,
      benchmark_main: benchmarkComparison[benchmarkMain] ? benchmarkMain : Object.keys(benchmarkComparison)[0] || benchmarkMain,
      date_range: [dates[0], latestDate],
      trading_days: dates.length,
      n_positions: positions.length,
      simulated_bonds: loaded.filter((asset) => asset.simulated).length,
    },
    performance: simulation,
    risk_metrics: riskMetrics,
    benchmarks: benchmarkComparison,
    assets,
    correlation_matrix: Object.fromEntries(positions.map((position, index) => [
      position.ticker,
      Object.fromEntries(positions.map((other, otherIndex) => [other.ticker, round(matrix[index][otherIndex], 3)])),
    ])),
    curves,
    annual_returns: {
      portfolio: annualReturns(dates, simulation.net_daily_returns),
      benchmarks: Object.fromEntries(Object.entries(benchmarkReturns).map(([name, series]) => [name, annualReturns(dates, series)])),
    },
    audit,
    allocation_comparison: ["AUTO_MAX_SHARPE", "AUTO_MIN_VAR", "AUTO_RISK_PARITY", "AUTO_EQUAL"].map((mode) => {
      const weights = computeOptimalWeights(directedReturns, mode, maxWeight, rfAnnual);
      const result = simulateEquityWithFees({
        returns: rawReturns, dates, tickers: positions.map((position) => position.ticker), sides,
        initialWeights: weights, initialCapital: simulation.initial_capital,
        feeCommissionPct: safeNumber(portfolio?.fee_commission_pct, 0.39),
        feeTerAnnualPct: safeNumber(portfolio?.fee_ter_annual_pct),
        shortBorrowAnnualPct: safeNumber(portfolio?.short_borrow_annual_pct, 1.5),
        rebalanceFreq: portfolio?.rebalance_freq || "Q",
        taxBelka: Boolean(portfolio?.tax_belka), allocMode: mode,
        maxWeightPct: maxWeight, rfAnnual,
      });
      return {
        mode,
        weights: weights.map((weight) => round(weight * 100, 2)),
        final_net_pln: result.final_net_pln,
        net_return_pct: result.net_ret_pct,
        cagr_pct: result.cagr_net_pct,
        sharpe: result.sharpe_net,
        max_drawdown_pct: result.max_dd_net_pct,
      };
    }),
    pv_raw: {
      dates,
      rf_annual: rfAnnual,
      initial_capital: simulation.initial_capital,
      benchmark_main: benchmarkComparison[benchmarkMain] ? benchmarkMain : Object.keys(benchmarkComparison)[0] || benchmarkMain,
      portfolio_daily_returns: simulation.net_daily_returns,
      benchmark_daily_returns: mainReturns,
      asset_daily_returns: directedReturns,
      asset_weights: initialWeights,
      asset_tickers: positions.map((position) => position.ticker),
      asset_names: positions.map((position) => metadataMap.get(`${position.asset_type}:${position.ticker}`)?.name || position.ticker),
      asset_types: positions.map((position) => position.asset_type),
      asset_sectors: positions.map((position) => {
        const meta = metadataMap.get(`${position.asset_type}:${position.ticker}`);
        return meta?.sector || meta?.category || (position.asset_type === "etf" ? "ETF" : position.asset_type === "bond" ? "Obligacje" : "Inne");
      }),
      asset_ter_pct: positions.map((position) => {
        const meta = metadataMap.get(`${position.asset_type}:${position.ticker}`);
        const raw = meta?.ter_pct ?? meta?.expense_ratio ?? null;
        return finite(raw) ? Number(raw) : null;
      }),
    },
    simulation_notes: simulationNotes,
  };
}

export { projectCappedSimplex, shrunkCovAnnual, performanceStats };
