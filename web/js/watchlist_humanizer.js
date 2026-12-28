/**
 * HETMAN Watchlist Humanizer — tlumaczy decyzje z karty najlepszej okazji na ludzki jezyk
 * oraz dodaje skrot do 5-stronicowego Raportu Spolki A4 i pytajniki ?.
 */

import { helpBtnHtml } from "./help_tooltips.js";

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function buildHumanWatchlistExplanation(company, ctx = {}) {
  if (!company) {
    return "Wybierz horyzont i kierunek, aby zobaczy\u0107 proste wyja\u015bnienie, dlaczego dana sp\u00f3\u0142ka znalaz\u0142a si\u0119 wysoko w rankingu.";
  }
  const ticker = company.ticker || "";
  const name = company.name || ticker;
  const px = toNum(company.price);
  const upside = toNum(company.upside_pro_pct);
  const fScore = toNum(company.piotroski_f_score);
  const distEma = toNum(company.dist_ema200_pct);
  const rsi = toNum(company.rsi_14);
  const turn = toNum(company.avg_turnover_20d);
  const horizon = String(ctx.horizon || "Swing").trim();
  const side = String(ctx.side || "LONG").toUpperCase();
  const scoreTxt = ctx.scoreText ? ` (${ctx.scoreText})` : "";

  const parts = [];

  if (side === "SHORT") {
    parts.push(`${name} (${ticker})${scoreTxt} trafia wysoko na list\u0119 ${horizon} SHORT, bo uk\u0142ad techniczny i s\u0142absza relacja ceny do warto\u015bci sprzyjaj\u0105 scenariuszowi spadkowemu.`);
  } else {
    parts.push(`${name} (${ticker})${scoreTxt} jest wysoko w rankingu ${horizon} LONG, bo dobrze skleja si\u0119 tutaj aktualny uk\u0142ad na wykresie z wymaganiami p\u0142ynno\u015bci.`);
  }

  if (upside !== null) {
    if (upside >= 15) {
      parts.push(`Fundamentalnie jest tu poduszka: model FV Pro widzi jeszcze +${upside.toFixed(1)}% potencja\u0142u w g\u00f3r\u0119, wi\u0119c wykres idzie w parze z wycen\u0105.`);
    } else if (upside <= -10) {
      parts.push(`Uwaga na wycen\u0119: kurs (${px !== null ? `${px.toFixed(2)} z\u0142` : "bie\u017c\u0105cy"}) jest o ${Math.abs(upside).toFixed(1)}% powy\u017cej naszego FV Pro. To znaczy, \u017ce to przede wszystkim zagranie pod momentum/trend \\u2014 trzymaj si\u0119 sztywno Stop-Lossa i nie zamieniaj tego w \u201einwestycj\u0119 na lata\u201d, je\u015bli ruch si\u0119 za\u0142amie.`);
    } else {
      parts.push(`Wycena FV Pro (${upside >= 0 ? "+" : ""}${upside.toFixed(1)}%) jest blisko obecnego kursu \\u2014 o wyniku zdecyduje przede wszystkim dynamika trendu i zdyscyplinowane prowadzenie pozycji.`);
    }
  }

  const trendFact = distEma !== null
    ? (distEma >= 0 ? `Nad EMA200 (+${distEma.toFixed(1)}%)` : `Pod EMA200 (${distEma.toFixed(1)}%, korekta)`)
    : "Brak EMA200";
  const rsiFact = rsi !== null ? `RSI ${rsi.toFixed(0)}` : null;
  const fFact = fScore !== null ? `F-Score ${fScore}/9` : null;
  const turnFact = turn !== null ? `Obr\u00f3t ${(turn / 1e6).toFixed(1)} mln/d` : null;
  const metricsLine = [trendFact, rsiFact, fFact, turnFact].filter(Boolean).join(" \u00b7 ");

  const valFact = upside !== null
    ? (upside >= 15
      ? `Dyskonto +${upside.toFixed(1)}% do FV Pro \u2014 wykres i fundamenty graj\u0105 razem.`
      : upside <= -10
        ? `Kurs +${Math.abs(upside).toFixed(1)}% powy\u017cej FV Pro \u2014 czyste momentum, pilnuj sztywnego SL.`
        : `Blisko FV Pro (${upside >= 0 ? "+" : ""}${upside.toFixed(1)}%) \u2014 decyduje si\u0142a trendu.`)
    : "Brak pe\u0142nej wyceny FV Pro \u2014 ocena g\u0142\u00f3wnie techniczna.";

  return `<ul class="wl-fact-list">`
    + `<li><strong>Setup (${horizon} ${side}):</strong> ${name} (${ticker})${scoreTxt} spe\u0142nia kryteria trendu i p\u0142ynno\u015bci.</li>`
    + `<li><strong>Wycena:</strong> ${valFact}</li>`
    + `<li><strong>Liczby:</strong> ${metricsLine}.</li>`
    + `</ul>`;
}

function mountWatchlistHumanizer() {
  if (typeof document === "undefined") return;
  const shell = document.querySelector("main.wl-shell");
  if (!shell || shell.dataset.humanizerBound === "1") return;
  shell.dataset.humanizerBound = "1";

  let companiesByTicker = new Map();

  function detectActiveContext(heroEl) {
    const text = heroEl ? heroEl.textContent || "" : "";
    const mTicker = text.match(/\b([A-Z0-9]{2,6})\s*[—–-]\s*[^\n]+/);
    const ticker = mTicker ? mTicker[1] : null;
    const mScore = text.match(/(\d{1,3})\s*\/\s*100\s*pkt/i);
    const activeHorizon = document.querySelector("[data-horizon].is-active, .wl-horizon button.is-active")?.textContent?.trim() || "Swing";
    const activeSide = document.querySelector("[data-side].is-active, [data-dir].is-active")?.textContent?.trim() || (text.includes("SHORT") ? "SHORT" : "LONG");
    return {
      ticker,
      scoreText: mScore ? `${mScore[1]}/100 pkt` : "",
      horizon: activeHorizon,
      side: activeSide,
    };
  }

  function refreshHumanBrief() {
    if (!companiesByTicker.size) return;
    const heroCard = shell.querySelector(".wl-hero-card, .wl-hero, [id*='hero']");
    if (!heroCard) return;

    const ctx = detectActiveContext(heroCard);
    const comp = ctx.ticker ? companiesByTicker.get(ctx.ticker) : null;
    if (!comp) return;

    const sig = `${comp.ticker}|${ctx.horizon}|${ctx.side}|${ctx.scoreText}`;
    let box = heroCard.querySelector(".wl-human-brief");
    if (box && box.dataset.sig === sig) return;

    if (!box) {
      box = document.createElement("div");
      box.className = "wl-human-brief";
      // Wstaw nad pierwszym przyciskiem breakdownu lub na dole karty hero
      const anchor = heroCard.querySelector("button[class*='breakdown'], button[id*='breakdown'], .wl-hero-actions");
      if (anchor && anchor.parentElement === heroCard) {
        heroCard.insertBefore(box, anchor);
      } else {
        heroCard.appendChild(box);
      }
    }
    box.dataset.sig = sig;
    const explanation = buildHumanWatchlistExplanation(comp, ctx);
    box.innerHTML =
      `<div class="wl-human-brief-title">`
      + `<span>Po ludzku: dlaczego ta sp\u00f3\u0142ka jest na czele?${helpBtnHtml("wl_score")}</span>`
      + `</div>`
      + `${explanation}`
      + `<div class="wl-human-brief-actions">`
      + `<a class="wl-human-report-link" href="report.html?ticker=${encodeURIComponent(comp.ticker)}">Otw\u00f3rz 5-stronicowy Raport A4 (${comp.ticker}) &rarr;</a>`
      + `</div>`;
  }

  let debounceTimer = null;
  const schedule = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refreshHumanBrief, 90);
  };

  fetch("data/stocks_bundle.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      for (const c of data?.companies || []) {
        if (c?.ticker) companiesByTicker.set(String(c.ticker).toUpperCase(), c);
      }
      refreshHumanBrief();
      const obs = new MutationObserver(schedule);
      obs.observe(shell, { childList: true, subtree: true });
    })
    .catch(() => {
      // ignore
    });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountWatchlistHumanizer());
  } else {
    mountWatchlistHumanizer();
  }
}
