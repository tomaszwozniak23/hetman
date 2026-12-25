/**
 * Deterministic GPW Opportunity Watchlist Engine (Day Trading / Swing / Long Term × Long / Short).
 * Implements liquidity/volatility gates, market regime filter (EMA50/SMA200), 0-100 scoring,
 * FV Pro confluence, sector-aware fundamentals, and ATR-based position sizing.
 * Zero DOM dependencies — shared directly by the browser UI and Node/pytest test suite.
 */

export const HORIZON_CONFIG = {
  day: {
    id: "day",
    label: "Day Trading (Radar EOD)",
    minTurnoverPln: 10_000_000,
    minAtrPct: 2.0,
    maxAtrPct: Infinity,
    defaultRiskPct: 0.5,
    stopAtrMult: 1.5,
    targetR: 2.0,
    maxPortfolioPct: 25,
    note: "Dane EOD (D1) wyłapują płynne i zmienne spółki na otwarcie sesji; wejście 5M (VWAP, CVD, wybicie 9:00–9:30) weryfikuj w checkliście.",
  },
  swing: {
    id: "swing",
    label: "Swing (3–20 sesji)",
    minTurnoverPln: 2_000_000,
    minAtrPct: 1.5,
    maxAtrPct: 6.0,
    defaultRiskPct: 1.0,
    stopAtrMult: 2.0,
    targetR: 2.0,
    maxPortfolioPct: 20,
    note: "Interwał D1 · Stop 2×ATR(14), cel min. 2R, stop czasowy 10 sesji bez ruchu.",
  },
  longterm: {
    id: "longterm",
    label: "Long Term (1–5 lat)",
    minTurnoverPln: 500_000,
    minAtrPct: 0.0,
    maxAtrPct: Infinity,
    defaultRiskPct: 1.0,
    stopAtrMult: 2.5,
    targetR: 2.0,
    maxPortfolioPct: 10,
    note: "Jakość, wzrost, bilans, gotówka i wycena FV Pro z korektą sektorową (banki, deweloperzy, gry). Maks. 10% portfela w jedną spółkę.",
  },
};

export const SECTOR_GUIDANCE = {
  banks: "Banki: kluczowe C/WK względem ROE, marża odsetkowa, koszty/dochody, koszt ryzyka i CET1 (dług/EBITDA nie ma zastosowania).",
  insurance: "Ubezpieczyciele: wskaźnik mieszany (COR), wypłacalność (Solvency II), ROE i stabilność dywidendy.",
  real_estate: "Deweloperzy: sprzedaż i przekazania mieszkań, bank ziemi, dług netto/kapitał własny.",
  mining: "Surowce: ceny surowców, koszt wydobycia i faza cyklu (niskie C/Z na szczycie cyklu bywa pułapką).",
  energy: "Energetyka / paliwa: marże regulowane i rafineryjne, CAPEX transformacyjny, ryzyko regulacyjne.",
  gaming: "Gry: harmonogram premier, zapas gotówki netto i dywersyfikacja tytułów.",
  biotech: "Biotechnologia: pas startowy gotówki (ile kwartałów finansowania), kamienie milowe badań i partnerzy.",
  retail: "Handel: sprzedaż porównywalna (LFL), marża brutto i rotacja zapasów.",
  ecommerce: "E-commerce: wzrost GMV, marża operacyjna, koszty logistyki i konwersja FCF.",
};

const INDEX_ETF_MAP = {
  WIG20: "ETFBW20TR",
  mWIG40: "ETFBM40TR",
  sWIG80: "ETFBS80TR",
};

const FINANCIAL_SECTORS = new Set(["banks", "insurance", "financials", "banki", "ubezpieczenia"]);

const isFin = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
const num = (v, fallback = null) => (isFin(v) ? Number(v) : fallback);

function median(values) {
  const clean = values.filter(isFin).map(Number).sort((a, b) => a - b);
  if (!clean.length) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

export function normalizeIndexGroup(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (s.includes("WIG20")) return "WIG20";
  if (s.includes("MWIG40")) return "mWIG40";
  if (s.includes("SWIG80")) return "sWIG80";
  return "WIG20";
}

export function isFinancialSector(company) {
  const sec = String(company?.sector_16 || "").toLowerCase();
  return FINANCIAL_SECTORS.has(sec) || sec.includes("bank") || sec.includes("ubezpiecz");
}

export function getFvProUpsidePct(company) {
  const direct = num(company?.upside_pro_pct);
  if (direct !== null) return direct;
  const price = num(company?.price ?? company?.last_price);
  const fv = num(company?.fv_pro_12m ?? company?.fv_pro_tr_12m);
  if (price !== null && price > 0 && fv !== null && fv > 0) {
    return ((fv / price) - 1) * 100;
  }
  return null;
}

export function computeRvol(company) {
  const pxVol = num(company?.price_x_volume);
  const avgTurn = num(company?.avg_turnover_20d);
  if (pxVol !== null && avgTurn !== null && avgTurn > 0) {
    return pxVol / avgTurn;
  }
  return null;
}

/**
 * Evaluates market filter for WIG20, mWIG40, sWIG80 using index ETFs (with stock-breadth fallback).
 */
export function evaluateMarketRegimes(etfs = [], companies = []) {
  const etfByTicker = new Map((etfs || []).map((e) => [String(e.ticker || "").toUpperCase(), e]));
  const regimes = {};

  for (const [idxName, etfTicker] of Object.entries(INDEX_ETF_MAP)) {
    const proxy = etfByTicker.get(etfTicker);
    const groupComps = (companies || []).filter((c) => normalizeIndexGroup(c.index_group) === idxName);

    let price = num(proxy?.price);
    let ema50 = num(proxy?.ema_50 ?? proxy?.sma_50);
    let sma200 = num(proxy?.sma_200 ?? proxy?.ema_200);
    let perf1d = num(proxy?.perf_1d_pct);
    let perf3m = num(proxy?.perf_3m_pct);
    let source = proxy ? etfTicker : "mediana spółek";

    if (perf1d === null) perf1d = median(groupComps.map((c) => c.perf_1d_pct ?? c.change_1d_pct)) ?? 0;
    if (perf3m === null) perf3m = median(groupComps.map((c) => c.perf_3m_pct)) ?? 0;

    let status = "normal";
    let label = "Trend wzrostowy (100% pozycji)";
    let sizeMultiplierLong = 1.0;
    let sizeMultiplierShort = 0.5;
    let blockSwingLong = false;

    if (price !== null && sma200 !== null && price < sma200) {
      status = "bear";
      label = "Poniżej SMA200 (brak nowych swingów Long)";
      sizeMultiplierLong = 0.0;
      sizeMultiplierShort = 1.0;
      blockSwingLong = true;
    } else if (price !== null && ema50 !== null && price < ema50) {
      status = "caution";
      label = "Poniżej EMA50 (połowa pozycji Long)";
      sizeMultiplierLong = 0.5;
      sizeMultiplierShort = 1.0;
    } else if (price === null && groupComps.length) {
      const above200 = groupComps.filter((c) => num(c.price) > num(c.sma_200)).length / groupComps.length;
      const above50 = groupComps.filter((c) => num(c.price) > num(c.sma_50)).length / groupComps.length;
      if (above200 < 0.4) {
        status = "bear";
        label = "Słaba szerokość < SMA200 (blokada swing Long)";
        sizeMultiplierLong = 0.0;
        sizeMultiplierShort = 1.0;
        blockSwingLong = true;
      } else if (above50 < 0.5) {
        status = "caution";
        label = "Szerokość < EMA50 (50% pozycji Long)";
        sizeMultiplierLong = 0.5;
        sizeMultiplierShort = 1.0;
      }
    }

    regimes[idxName] = {
      index: idxName,
      proxy: source,
      status,
      label,
      sizeMultiplierLong,
      sizeMultiplierShort,
      blockSwingLong,
      perf1d,
      perf3m,
      aboveEma50: price !== null && ema50 !== null ? price >= ema50 : status === "normal",
      aboveSma200: price !== null && sma200 !== null ? price >= sma200 : status !== "bear",
    };
  }
  return regimes;
}

export function buildCatalystSet(newsBundle, maxAgeDays = 28, referenceDate = null) {
  const items = Array.isArray(newsBundle)
    ? newsBundle
    : Array.isArray(newsBundle?.items)
      ? newsBundle.items
      : Array.isArray(newsBundle?.news)
        ? newsBundle.news
        : [];
  const map = new Map();
  const refMs = referenceDate ? Date.parse(referenceDate) : null;
  for (const item of items) {
    const tkr = String(item?.ticker || item?.symbol || "").trim().toUpperCase();
    if (!tkr) continue;
    const rawDate = String(item?.date || item?.published_at || item?.filing_date || "").slice(0, 10);
    if (refMs && rawDate) {
      const dMs = Date.parse(rawDate);
      if (Number.isFinite(dMs) && (refMs - dMs) / 86_400_000 > maxAgeDays) continue;
    }
    const list = map.get(tkr) || [];
    list.push({ date: rawDate, title: String(item?.title || item?.headline || "Komunikat ESPI") });
    map.set(tkr, list);
  }
  return map;
}

export function computeSectorMedians(companies = []) {
  const buckets = new Map();
  for (const c of companies) {
    const sec = String(c?.sector_16 || "other").toLowerCase();
    if (!buckets.has(sec)) buckets.set(sec, { pe: [], evEbitda: [], pb: [] });
    const b = buckets.get(sec);
    const pe = num(c.pe);
    const ev = num(c.ev_ebitda);
    const pb = num(c.pb);
    if (pe !== null && pe > 0 && pe < 120) b.pe.push(pe);
    if (ev !== null && ev > 0 && ev < 80) b.evEbitda.push(ev);
    if (pb !== null && pb > 0 && pb < 30) b.pb.push(pb);
  }
  const out = {};
  for (const [sec, b] of buckets.entries()) {
    out[sec] = {
      pe: median(b.pe),
      evEbitda: median(b.evEbitda),
      pb: median(b.pb),
    };
  }
  return out;
}

export function checkLiquidityAndVolatility(company, horizon) {
  const cfg = HORIZON_CONFIG[horizon] || HORIZON_CONFIG.swing;
  const reasons = [];
  const price = num(company?.price ?? company?.last_price);
  const turnover = num(company?.avg_turnover_20d);
  const atrPct = num(company?.atr_pct);

  if (company?.active === 0 || company?.active_listing === false) {
    reasons.push("Spółka nieaktywna / wycofana z GPW");
  }
  if (price === null || price <= 0) {
    reasons.push("Brak aktualnego kursu");
  }
  if (turnover === null || turnover < cfg.minTurnoverPln) {
    const minM = (cfg.minTurnoverPln / 1_000_000).toFixed(1);
    const curM = turnover !== null ? (turnover / 1_000_000).toFixed(2) : "brak";
    reasons.push(`Obrót 20D (${curM} mln zł) < min. ${minM} mln zł`);
  }
  if (cfg.minAtrPct > 0) {
    if (atrPct === null || atrPct < cfg.minAtrPct) {
      reasons.push(`ATR% (${atrPct != null ? atrPct.toFixed(2) + "%" : "brak"}) < min. ${cfg.minAtrPct}%`);
    } else if (Number.isFinite(cfg.maxAtrPct) && atrPct > cfg.maxAtrPct) {
      reasons.push(`ATR% (${atrPct.toFixed(2)}%) > maks. ${cfg.maxAtrPct}%`);
    }
  }
  return { passed: reasons.length === 0, reasons };
}

function makeCriterion(name, earned, max, detail) {
  return { name, earned: Math.round(earned * 10) / 10, max, detail };
}

export function scoreDayTrading(company, { direction = "LONG", benchmark = null, catalysts = [] } = {}) {
  const isLong = direction === "LONG";
  const price = num(company?.price ?? company?.last_price, 0);
  const open = num(company?.day_open);
  const high = num(company?.day_high);
  const low = num(company?.day_low);
  const sma20 = num(company?.sma_20);
  const sma50 = num(company?.sma_50);
  const rsi = num(company?.rsi_14);
  const rvol = computeRvol(company);
  const perf1d = num(company?.perf_1d_pct ?? company?.change_1d_pct);
  const bench1d = num(benchmark?.perf1d, 0);
  const rs1d = perf1d !== null ? perf1d - bench1d : null;
  const maScore = num(company?.ma_score);
  const fvUpside = getFvProUpsidePct(company);

  const breakdown = [];

  // 1. RVOL (20 pkt)
  let pRvol = 0;
  if (rvol !== null) {
    if (rvol >= 2.0) pRvol = 20;
    else if (rvol >= 1.5) pRvol = 12;
    else if (rvol >= 1.15) pRvol = 6;
  }
  breakdown.push(makeCriterion("RVOL (wolumen vs 20D)", pRvol, 20, rvol !== null ? `${rvol.toFixed(2)}× (cel ≥ 2,0×)` : "Brak wolumenu"));

  // 2. Presja sesyjna / zamknięcie w zakresie (proxy VWAP/CVD z D1) (20 pkt)
  let pClosePos = 0;
  let closePosTxt = "Brak zakresu OHLC";
  if (high !== null && low !== null && high > low) {
    const pos = (price - low) / (high - low);
    const dirBody = open !== null ? (isLong ? price > open : price < open) : false;
    closePosTxt = `Zamknięcie w ${(pos * 100).toFixed(0)}% zakresu dnia`;
    if (isLong) {
      if (pos >= 0.72 && dirBody) pClosePos = 20;
      else if (pos >= 0.55) pClosePos = 10;
    } else {
      if (pos <= 0.28 && dirBody) pClosePos = 20;
      else if (pos <= 0.45) pClosePos = 10;
    }
  }
  breakdown.push(makeCriterion("Presja zamknięcia (proxy VWAP/CVD)", pClosePos, 20, closePosTxt));

  // 3. Trend D1 / EMA-SMA (15 pkt)
  let pTrend = 0;
  if (sma20 !== null && sma50 !== null) {
    const aligned = isLong ? (price > sma20 && sma20 > sma50) : (price < sma20 && sma20 < sma50);
    const partial = isLong ? price > sma20 : price < sma20;
    pTrend = aligned ? 15 : partial ? 8 : 0;
  }
  breakdown.push(makeCriterion("Kontekst trendu D1 (SMA20/50)", pTrend, 15, sma20 !== null ? `Kurs ${price > sma20 ? ">" : "<"} SMA20 (${sma20.toFixed(2)})` : "Brak SMA"));

  // 4. Siła względna 1D do indeksu (15 pkt)
  let pRs = 0;
  if (rs1d !== null) {
    const edge = isLong ? rs1d : -rs1d;
    if (edge >= 1.5) pRs = 15;
    else if (edge >= 1.0) pRs = 12;
    else if (edge >= 0.4) pRs = 6;
  }
  breakdown.push(makeCriterion("Siła względna 1D vs indeks", pRs, 15, rs1d !== null ? `${rs1d >= 0 ? "+" : ""}${rs1d.toFixed(2)} p.p.` : "Brak danych"));

  // 5. Sygnał techniczny / MA Score (10 pkt)
  let pTech = 0;
  if (maScore !== null) {
    const dirScore = isLong ? maScore : -maScore;
    if (dirScore >= 0.5) pTech = 10;
    else if (dirScore > 0.1) pTech = 5;
  }
  breakdown.push(makeCriterion("Układ średnich (proxy SuperTrend)", pTech, 10, company?.ma_rating || (maScore !== null ? `Score ${maScore.toFixed(2)}` : "Brak")));

  // 6. RSI 55-75 (Long) / 25-45 (Short) (5 pkt)
  let pRsi = 0;
  if (rsi !== null) {
    if (isLong ? (rsi >= 55 && rsi <= 75) : (rsi >= 25 && rsi <= 45)) pRsi = 5;
    else if (isLong ? (rsi >= 48 && rsi < 55) : (rsi > 45 && rsi <= 52)) pRsi = 2.5;
  }
  breakdown.push(makeCriterion(isLong ? "RSI 55–75 (zdrowy impet)" : "RSI 25–45 (presja podaży)", pRsi, 5, rsi !== null ? `RSI(14) = ${rsi.toFixed(1)}` : "Brak RSI"));

  // 7. Katalizator ESPI (10 pkt)
  const pCat = catalysts.length > 0 ? 10 : 0;
  breakdown.push(makeCriterion("Świeży katalizator ESPI / News", pCat, 10, catalysts.length ? `${catalysts.length} wpis(y) — ${catalysts[0].title.slice(0, 48)}` : "Brak świeżych komunikatów"));

  // 8. Konfluencja FV Pro (5 pkt)
  let pFv = 0;
  if (fvUpside !== null) {
    if (isLong ? fvUpside >= 10 : fvUpside <= -10) pFv = 5;
    else if (isLong ? fvUpside >= 0 : fvUpside <= 0) pFv = 2.5;
  }
  breakdown.push(makeCriterion("Konfluencja FV Pro", pFv, 5, fvUpside !== null ? `Potencjał FV Pro: ${fvUpside >= 0 ? "+" : ""}${fvUpside.toFixed(1)}%` : "Brak FV Pro"));

  const total = Math.min(100, Math.round(breakdown.reduce((s, c) => s + c.earned, 0)));
  return { score: total, breakdown };
}

export function scoreSwing(company, { direction = "LONG", benchmark = null, catalysts = [] } = {}) {
  const isLong = direction === "LONG";
  const price = num(company?.price ?? company?.last_price, 0);
  const sma20 = num(company?.sma_20);
  const sma50 = num(company?.sma_50);
  const sma200 = num(company?.sma_200);
  const rsi = num(company?.rsi_14);
  const bbPctB = num(company?.bb_pct_b);
  const aroonOsc = num(company?.aroon_osc);
  const maScore = num(company?.ma_score);
  const rvol = computeRvol(company);
  const perf3m = num(company?.perf_3m_pct);
  const bench3m = num(benchmark?.perf3m, 0);
  const rs63 = perf3m !== null ? perf3m - bench3m : null;
  const fvUpside = getFvProUpsidePct(company);

  const breakdown = [];

  // 1. Trend główny: Kurs > SMA200 i SMA20 > SMA50 (25 pkt)
  let pTrend = 0;
  if (sma20 !== null && sma50 !== null && sma200 !== null) {
    const full = isLong ? (price > sma200 && sma20 > sma50) : (price < sma200 && sma20 < sma50);
    const half = isLong ? (price > sma200 || sma20 > sma50) : (price < sma200 || sma20 < sma50);
    pTrend = full ? 25 : half ? 12 : 0;
  }
  breakdown.push(makeCriterion(
    isLong ? "Trend: Kurs > SMA200 i SMA20 > SMA50" : "Trend: Kurs < SMA200 i SMA20 < SMA50",
    pTrend,
    25,
    sma200 !== null ? `SMA200=${sma200.toFixed(2)}, SMA50=${sma50?.toFixed(2) ?? "—"}, SMA20=${sma20?.toFixed(2) ?? "—"}` : "Brak SMA200",
  ));

  // 2. Siła względna 63 sesje (3M) vs indeks (20 pkt)
  let pRs = 0;
  if (rs63 !== null) {
    const edge = isLong ? rs63 : -rs63;
    if (edge >= 5) pRs = 20;
    else if (edge > 0) pRs = 14;
    else if (edge >= -3) pRs = 5;
  }
  breakdown.push(makeCriterion("Siła względna 63D (3M) vs indeks", pRs, 20, rs63 !== null ? `${rs63 >= 0 ? "+" : ""}${rs63.toFixed(1)} p.p.` : "Brak 3M"));

  // 3. Układ: wybicie (BB %B blisko szczytu) lub cofnięcie do SMA20 (15 pkt)
  let pSetup = 0;
  let setupDesc = "Brak wyraźnego układu";
  const distSma20 = sma20 !== null && sma20 > 0 ? ((price - sma20) / sma20) * 100 : null;
  const isBreakout = bbPctB !== null ? (isLong ? bbPctB >= 0.85 : bbPctB <= 0.15) : false;
  const isPullback = distSma20 !== null ? (isLong ? (distSma20 >= -1.5 && distSma20 <= 3.0) : (distSma20 <= 1.5 && distSma20 >= -3.0)) : false;
  if (isBreakout) {
    pSetup = 15;
    setupDesc = isLong ? `Wybicie w górę (BB %B = ${bbPctB.toFixed(2)})` : `Wybicie w dół (BB %B = ${bbPctB.toFixed(2)})`;
  } else if (isPullback) {
    pSetup = 15;
    setupDesc = `Cofnięcie do SMA20 (dystans ${distSma20 >= 0 ? "+" : ""}${distSma20.toFixed(1)}%)`;
  } else if (distSma20 !== null && Math.abs(distSma20) <= 6) {
    pSetup = 7;
    setupDesc = `Blisko średniej SMA20 (${distSma20 >= 0 ? "+" : ""}${distSma20.toFixed(1)}%)`;
  }
  breakdown.push(makeCriterion("Układ: wybicie lub cofnięcie do SMA20", pSetup, 15, setupDesc));

  // 4. Wolumen potwierdzający układ (15 pkt)
  let pVol = 0;
  let volDesc = rvol !== null ? `RVOL = ${rvol.toFixed(2)}×` : "Brak RVOL";
  if (rvol !== null) {
    if (isBreakout && rvol >= 1.5) { pVol = 15; volDesc += " (wybicie na wysokim wolumenie)"; }
    else if (isPullback && rvol <= 1.05) { pVol = 15; volDesc += " (ciche cofnięcie pod średnią)"; }
    else if (rvol >= 1.2) { pVol = 8; volDesc += " (podwyższona aktywność)"; }
  }
  breakdown.push(makeCriterion("Potwierdzenie wolumenem (RVOL)", pVol, 15, volDesc));

  // 5. Siła trendu i kierunek (SuperTrend proxy / Aroon / MA Score) (10 pkt)
  let pDir = 0;
  const dirMa = maScore !== null ? (isLong ? maScore : -maScore) : 0;
  const dirAroon = aroonOsc !== null ? (isLong ? aroonOsc : -aroonOsc) : 0;
  if (dirMa >= 0.4 && dirAroon >= 20) pDir = 10;
  else if (dirMa > 0 || dirAroon > 20) pDir = 5;
  breakdown.push(makeCriterion("Siła trendu (MA Score / Aroon)", pDir, 10, `MA=${maScore?.toFixed(2) ?? "—"}, Aroon=${aroonOsc?.toFixed(0) ?? "—"}`));

  // 6. RSI 50–70 (Long) / 30–50 (Short) (5 pkt)
  let pRsi = 0;
  if (rsi !== null) {
    if (isLong ? (rsi >= 50 && rsi <= 70) : (rsi >= 30 && rsi <= 50)) pRsi = 5;
    else if (isLong ? (rsi >= 42 && rsi < 50) : (rsi > 50 && rsi <= 58)) pRsi = 2.5;
  }
  breakdown.push(makeCriterion(isLong ? "RSI 50–70" : "RSI 30–50", pRsi, 5, rsi !== null ? `RSI(14) = ${rsi.toFixed(1)}` : "Brak RSI"));

  // 7. Konfluencja FV Pro (5 pkt) + Katalizator (5 pkt)
  let pFv = 0;
  if (fvUpside !== null) {
    const inMos = num(company?.mos_high) !== null && price <= num(company.mos_high);
    if (isLong) {
      if (fvUpside >= 15 || inMos) pFv = 5;
      else if (fvUpside >= 5) pFv = 3;
    } else {
      if (fvUpside <= -15) pFv = 5;
      else if (fvUpside <= -5) pFv = 3;
    }
  }
  breakdown.push(makeCriterion("Konfluencja FV Pro (MoS / dyskonto)", pFv, 5, fvUpside !== null ? `FV Pro: ${fvUpside >= 0 ? "+" : ""}${fvUpside.toFixed(1)}%` : "Brak FV Pro"));

  const pCat = catalysts.length > 0 ? 5 : 0;
  breakdown.push(makeCriterion("Katalizator (ESPI / 4 tyg.)", pCat, 5, catalysts.length ? catalysts[0].title.slice(0, 50) : "Brak świeżego ESPI"));

  const total = Math.min(100, Math.round(breakdown.reduce((s, c) => s + c.earned, 0)));
  return { score: total, breakdown };
}

export function scoreLongTerm(company, { direction = "LONG", sectorMedians = {} } = {}) {
  const isLong = direction === "LONG";
  const isFinSec = isFinancialSector(company);
  const secKey = String(company?.sector_16 || "other").toLowerCase();
  const secMed = sectorMedians[secKey] || {};

  const roe = num(company?.roe_pct);
  const roic = num(company?.roic_pct);
  const revCagr3 = num(company?.rev_cagr_3y_pct ?? company?.rev_growth_yoy_pct);
  const epsG = num(company?.eps_growth_yoy_pct ?? company?.net_income_growth_yoy_pct);
  const pe = num(company?.pe);
  const evEbitda = num(company?.ev_ebitda);
  const pb = num(company?.pb);
  const netDebtEbitda = num(company?.net_debt_ebitda);
  const intCov = num(company?.ebitda_interest_coverage);
  const cfo = num(company?.cfo_mln);
  const ni = num(company?.net_income_mln);
  const fcf = num(company?.fcf_ttm_mln ?? company?.fcf_mln);
  const divYield = num(company?.div_yield_pct);
  const payout = num(company?.payout_pct);
  const piotroski = num(company?.piotroski_f_score);
  const fvUpside = getFvProUpsidePct(company);
  const rr3y = num(company?.rr_3y);
  const price = num(company?.price ?? company?.last_price);
  const mosHigh = num(company?.mos_high);

  const breakdown = [];

  // 1. Jakość (25 pkt)
  let pQual = 0;
  if (isLong) {
    if (isFinSec) {
      if (roe !== null && roe >= 15) pQual += 16;
      else if (roe !== null && roe >= 11) pQual += 9;
      if (piotroski !== null && piotroski >= 6) pQual += 9;
      else if (roe !== null && roe >= 13) pQual += 6;
    } else {
      if (roe !== null && roe >= 15) pQual += 13;
      else if (roe !== null && roe >= 10) pQual += 7;
      if (roic !== null && roic >= 10) pQual += 12;
      else if (roic !== null && roic >= 6) pQual += 6;
    }
  } else {
    // Short fundamentalny: słaba rentowność / degradacja jakości
    if (roe !== null && roe < 6) pQual += 15;
    else if (roe !== null && roe < 10) pQual += 8;
    if (!isFinSec && roic !== null && roic < 5) pQual += 10;
    else if (piotroski !== null && piotroski <= 3) pQual += 10;
  }
  breakdown.push(makeCriterion(
    isFinSec ? "Jakość (Bank/Finanse: ROE & F-Score)" : "Jakość (ROE > 15%, ROIC > 10%)",
    Math.min(25, pQual),
    25,
    `ROE=${roe?.toFixed(1) ?? "—"}%, ROIC=${roic?.toFixed(1) ?? "—"}%, F-Score=${piotroski ?? "—"}`,
  ));

  // 2. Wzrost (20 pkt)
  let pGrowth = 0;
  if (isLong) {
    if (revCagr3 !== null && revCagr3 >= 8) pGrowth += 12;
    else if (revCagr3 !== null && revCagr3 >= 3) pGrowth += 6;
    if (epsG !== null && epsG >= 8) pGrowth += 8;
    else if (epsG !== null && epsG > 0) pGrowth += 4;
  } else {
    if (revCagr3 !== null && revCagr3 < 0) pGrowth += 12;
    else if (revCagr3 !== null && revCagr3 < 3) pGrowth += 6;
    if (epsG !== null && epsG < -10) pGrowth += 8;
    else if (epsG !== null && epsG < 0) pGrowth += 4;
  }
  breakdown.push(makeCriterion("Wzrost (Przychody 3Y & EPS YoY)", Math.min(20, pGrowth), 20, `CAGR 3Y=${revCagr3?.toFixed(1) ?? "—"}%, EPS YoY=${epsG?.toFixed(1) ?? "—"}%`));

  // 3. Wycena + FV Pro (25 pkt — kluczowy filar z FV Pro!)
  let pVal = 0;
  if (isLong) {
    // 15 pkt z FV Pro (potencjał + strefa MoS + 3Y R/R)
    if (fvUpside !== null) {
      if (fvUpside >= 25 || (mosHigh !== null && price !== null && price <= mosHigh)) pVal += 15;
      else if (fvUpside >= 12) pVal += 11;
      else if (fvUpside >= 0) pVal += 5;
    } else if (rr3y !== null && rr3y >= 2.0) {
      pVal += 10;
    }
    // 10 pkt z mnożników vs sektor
    if (isFinSec) {
      const justifiedPb = roe !== null ? Math.max(0.5, roe / 11.5) : null;
      if (pb !== null && justifiedPb !== null && pb <= justifiedPb * 0.95) pVal += 10;
      else if (pb !== null && secMed.pb !== null && pb <= secMed.pb) pVal += 6;
    } else {
      const peOk = pe !== null && pe > 0 && (secMed.pe ? pe <= secMed.pe : pe <= 16);
      const evOk = evEbitda !== null && evEbitda > 0 && (secMed.evEbitda ? evEbitda <= secMed.evEbitda : evEbitda <= 10);
      if (peOk && evOk) pVal += 10;
      else if (peOk || evOk) pVal += 5;
    }
  } else {
    if (fvUpside !== null) {
      if (fvUpside <= -20) pVal += 15;
      else if (fvUpside <= -10) pVal += 10;
      else if (fvUpside < 0) pVal += 4;
    }
    const expensivePe = pe !== null && (secMed.pe ? pe > secMed.pe * 1.25 : pe > 25);
    const expensiveEv = !isFinSec && evEbitda !== null && (secMed.evEbitda ? evEbitda > secMed.evEbitda * 1.25 : evEbitda > 15);
    if (expensivePe && expensiveEv) pVal += 10;
    else if (expensivePe || expensiveEv) pVal += 5;
  }
  breakdown.push(makeCriterion(
    "Wycena & FV Pro (MoS + mnożniki vs sektor)",
    Math.min(25, pVal),
    25,
    `FV Pro=${fvUpside != null ? (fvUpside >= 0 ? "+" : "") + fvUpside.toFixed(1) + "%" : "—"}, C/Z=${pe?.toFixed(1) ?? "—"}, EV/EBITDA=${evEbitda?.toFixed(1) ?? "—"}, C/WK=${pb?.toFixed(2) ?? "—"}`,
  ));

  // 4. Bilans (15 pkt)
  let pBal = 0;
  let balTxt = "";
  if (isFinSec) {
    // Banki/ubezpieczyciele: ocena na podstawie F-Score i rentowności kapitału zamiast długu netto/EBITDA
    pBal = isLong ? (piotroski !== null && piotroski >= 5 ? 12 : 8) : (piotroski !== null && piotroski <= 3 ? 12 : 4);
    balTxt = "Sektor finansowy — ocena bilansu dostosowana (bez dług/EBITDA)";
  } else if (isLong) {
    if (netDebtEbitda !== null && netDebtEbitda < 2.0) pBal += 10;
    else if (netDebtEbitda !== null && netDebtEbitda < 3.0) pBal += 5;
    if (intCov !== null && intCov >= 5.0) pBal += 5;
    else if (netDebtEbitda !== null && netDebtEbitda <= 0) pBal += 5; // gotówka netto
    balTxt = `Dług netto/EBITDA=${netDebtEbitda?.toFixed(2) ?? "—"}, Pokrycie odsetek=${intCov?.toFixed(1) ?? "—"}×`;
  } else {
    if (netDebtEbitda !== null && netDebtEbitda >= 3.5) pBal += 10;
    else if (netDebtEbitda !== null && netDebtEbitda >= 2.5) pBal += 5;
    if (intCov !== null && intCov < 2.5) pBal += 5;
    balTxt = `Dług netto/EBITDA=${netDebtEbitda?.toFixed(2) ?? "—"}, Pokrycie odsetek=${intCov?.toFixed(1) ?? "—"}×`;
  }
  breakdown.push(makeCriterion("Bilans (Dług netto/EBITDA < 2, pokrycie > 5)", Math.min(15, pBal), 15, balTxt));

  // 5. Gotówka (10 pkt)
  let pCash = 0;
  if (isFinSec) {
    pCash = isLong ? (ni !== null && ni > 0 ? 8 : 2) : (ni !== null && ni < 0 ? 8 : 2);
  } else if (isLong) {
    const cfoRatio = cfo !== null && ni !== null && ni > 0 ? cfo / ni : null;
    if (cfoRatio !== null && cfoRatio >= 0.8) pCash += 5;
    if (fcf !== null && fcf > 0) pCash += 5;
  } else {
    if (fcf !== null && fcf < 0) pCash += 6;
    if (cfo !== null && cfo < 0) pCash += 4;
  }
  breakdown.push(makeCriterion("Gotówka (CFO ≥ 80% zysku netto, FCF > 0)", Math.min(10, pCash), 10, `CFO=${cfo?.toFixed(1) ?? "—"} mln, FCF=${fcf?.toFixed(1) ?? "—"} mln`));

  // 6. Dywidenda i jakość ładu / F-Score (5 pkt)
  let pDiv = 0;
  if (isLong) {
    if (divYield !== null && divYield >= 2.0 && (payout === null || payout <= 95)) pDiv += 3;
    else if (divYield !== null && divYield > 0) pDiv += 1.5;
    if (piotroski !== null && piotroski >= 6) pDiv += 2;
  } else {
    if (piotroski !== null && piotroski <= 3) pDiv += 5;
    else if (divYield === 0 && fcf !== null && fcf < 0) pDiv += 3;
  }
  breakdown.push(makeCriterion("Dywidenda i siła fundamentalna (F-Score)", Math.min(5, pDiv), 5, `Stopa dyw.=${divYield?.toFixed(1) ?? "—"}%, F-Score=${piotroski ?? "—"}`));

  const total = Math.min(100, Math.round(breakdown.reduce((s, c) => s + c.earned, 0)));
  return { score: total, breakdown };
}

/**
 * Computes exact trade plan & position sizing with liquidity and concentration guardrails.
 */
export function computePositionPlan(company, {
  horizon = "swing",
  direction = "LONG",
  capital = 50_000,
  riskPct = null,
  marketRegime = null,
} = {}) {
  const cfg = HORIZON_CONFIG[horizon] || HORIZON_CONFIG.swing;
  const isLong = direction === "LONG";
  const entry = num(company?.price ?? company?.last_price);
  if (entry === null || entry <= 0) {
    return null;
  }

  const atrPct = num(company?.atr_pct, 2.5);
  const atrVal = entry * (Math.max(0.5, atrPct) / 100);
  const stopDist = atrVal * cfg.stopAtrMult;
  const stop = isLong ? Math.max(0.01, entry - stopDist) : entry + stopDist;
  const riskPerShare = Math.abs(entry - stop);

  // Target: min 2R, a w Long Term także FV Pro jeśli jest korzystniejsze
  const fvPro = num(company?.fv_pro_12m ?? company?.fv_pro_tr_12m);
  let target = isLong ? entry + riskPerShare * cfg.targetR : Math.max(0.01, entry - riskPerShare * cfg.targetR);
  if (horizon === "longterm" && fvPro !== null && fvPro > 0) {
    if (isLong && fvPro > entry) target = fvPro;
    if (!isLong && fvPro < entry) target = fvPro;
  }

  const rewardPerShare = Math.abs(target - entry);
  const rr = riskPerShare > 0 ? rewardPerShare / riskPerShare : 0;

  // Market regime position multiplier
  let regimeMult = 1.0;
  if (marketRegime && horizon !== "longterm") {
    regimeMult = isLong ? marketRegime.sizeMultiplierLong : marketRegime.sizeMultiplierShort;
  }
  const effectiveRiskPct = (riskPct !== null && Number.isFinite(Number(riskPct)) ? Number(riskPct) : cfg.defaultRiskPct);
  const riskPln = Math.max(0, capital) * (effectiveRiskPct / 100) * (horizon === "swing" ? regimeMult : 1.0);

  let shares = riskPerShare > 0 ? Math.floor(riskPln / riskPerShare) : 0;
  let positionValue = shares * entry;

  // Hard cap 1: Long Term max 10% portfolio per company
  const maxPortVal = capital * (cfg.maxPortfolioPct / 100);
  let cappedByPortfolio = false;
  if (horizon === "longterm" && positionValue > maxPortVal && entry > 0) {
    shares = Math.floor(maxPortVal / entry);
    positionValue = shares * entry;
    cappedByPortfolio = true;
  }

  // Hard cap 2: Max 1% of 20D average daily turnover (liquidity guardrail from PDF)
  const avgTurn = num(company?.avg_turnover_20d);
  let cappedByLiquidity = false;
  if (avgTurn !== null && avgTurn > 0) {
    const maxLiqVal = avgTurn * 0.01;
    if (positionValue > maxLiqVal) {
      shares = Math.floor(maxLiqVal / entry);
      positionValue = shares * entry;
      cappedByLiquidity = true;
    }
  }

  return {
    entry: Number(entry.toFixed(2)),
    stop: Number(stop.toFixed(2)),
    target: Number(target.toFixed(2)),
    riskPerShare: Number(riskPerShare.toFixed(2)),
    rr: Number(rr.toFixed(2)),
    shares,
    positionValue: Number(positionValue.toFixed(2)),
    riskPln: Number(riskPln.toFixed(2)),
    effectiveRiskPct,
    regimeMultiplier: regimeMult,
    cappedByPortfolio,
    cappedByLiquidity,
  };
}

export function verdictForScore(score, passedFilters, blockedByMarket = false) {
  if (!passedFilters) return { code: "filtered", label: "Odfiltrowana", tone: "muted" };
  if (blockedByMarket) return { code: "blocked", label: "Blokada rynku (<SMA200)", tone: "warn" };
  if (score >= 75) return { code: "candidate", label: "Kandydat (≥75)", tone: "good" };
  if (score >= 60) return { code: "watch", label: "Obserwacja (60–74)", tone: "mid" };
  return { code: "skip", label: "Pomiń (<60)", tone: "muted" };
}

/**
 * Full 4-step GPW Watchlist ranking pipeline across all 140 companies.
 */
export function rankWatchlist(companies = [], {
  horizon = "swing",
  direction = "LONG",
  etfs = [],
  news = [],
  capital = 50_000,
  riskPct = null,
  indexFilter = "ALL",
  includeFiltered = false,
} = {}) {
  const regimes = evaluateMarketRegimes(etfs, companies);
  const sectorMedians = computeSectorMedians(companies);
  const latestAsOf = companies.map((c) => c.as_of_date || c.last_date).filter(Boolean).sort().at(-1) || null;
  const catalystMap = buildCatalystSet(news, 28, latestAsOf);

  const rows = [];
  for (const company of companies) {
    const idxGroup = normalizeIndexGroup(company.index_group);
    if (indexFilter !== "ALL" && idxGroup !== indexFilter) continue;

    const ticker = String(company.current_ticker || company.ticker || "").toUpperCase();
    const filterCheck = checkLiquidityAndVolatility(company, horizon);
    const marketRegime = regimes[idxGroup] || regimes.WIG20;
    const catalysts = catalystMap.get(ticker) || catalystMap.get(String(company.ticker || "").toUpperCase()) || [];

    let scored;
    if (horizon === "day") {
      scored = scoreDayTrading(company, { direction, benchmark: marketRegime, catalysts });
    } else if (horizon === "longterm") {
      scored = scoreLongTerm(company, { direction, sectorMedians });
    } else {
      scored = scoreSwing(company, { direction, benchmark: marketRegime, catalysts });
    }

    const blockedByMarket = horizon === "swing" && direction === "LONG" && Boolean(marketRegime?.blockSwingLong);
    const plan = computePositionPlan(company, { horizon, direction, capital, riskPct, marketRegime });
    const verdict = verdictForScore(scored.score, filterCheck.passed, blockedByMarket);
    const fvUpside = getFvProUpsidePct(company);
    const rvol = computeRvol(company);

    const row = {
      ticker,
      rawTicker: company.ticker,
      name: company.current_name || company.name || ticker,
      indexGroup: idxGroup,
      sector: company.sector_16 || "other",
      sectorGuidance: SECTOR_GUIDANCE[String(company.sector_16 || "").toLowerCase()] || null,
      price: num(company.price ?? company.last_price),
      perf1d: num(company.perf_1d_pct ?? company.change_1d_pct),
      perf3m: num(company.perf_3m_pct),
      turnover20dMln: num(company.avg_turnover_20d) !== null ? num(company.avg_turnover_20d) / 1_000_000 : null,
      atrPct: num(company.atr_pct),
      rsi14: num(company.rsi_14),
      rvol,
      fvPro12m: num(company.fv_pro_12m ?? company.fv_pro_tr_12m),
      fvUpsidePct: fvUpside,
      mosLow: num(company.mos_low),
      mosHigh: num(company.mos_high),
      roePct: num(company.roe_pct),
      roicPct: num(company.roic_pct),
      pe: num(company.pe),
      pb: num(company.pb),
      sma200: num(company.sma_200),
      passedFilters: filterCheck.passed,
      filterReasons: filterCheck.reasons,
      blockedByMarket,
      marketRegime,
      catalysts,
      score: scored.score,
      breakdown: scored.breakdown,
      verdict,
      plan,
    };

    if (includeFiltered || filterCheck.passed) {
      rows.push(row);
    }
  }

  rows.sort((a, b) => {
    if (a.passedFilters !== b.passedFilters) return a.passedFilters ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return (b.fvUpsidePct ?? -999) - (a.fvUpsidePct ?? -999);
  });

  const passedRows = rows.filter((r) => r.passedFilters && !r.blockedByMarket);
  const candidates = passedRows.filter((r) => r.score >= 75);
  const watch = passedRows.filter((r) => r.score >= 60 && r.score < 75);
  const topPick = candidates.find((r) => (r.plan?.rr ?? 0) >= 2.0) || null;

  return {
    horizon,
    direction,
    asOfDate: latestAsOf,
    regimes,
    rows,
    topPick,
    counts: {
      totalUniverse: companies.length,
      displayed: rows.length,
      passedFilters: passedRows.length,
      candidates: candidates.length,
      watch: watch.length,
    },
  };
}
