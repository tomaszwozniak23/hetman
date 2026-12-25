import { HORIZON_CONFIG, rankWatchlist } from "./watchlist_engine.js?v=1";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const fin = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));
const fmtNum = (v, d = 2) => fin(v) ? Number(v).toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
const fmtPln = (v) => fin(v) ? `${fmtNum(v, 2)} zł` : "—";
const fmtPct = (v, signed = true) => fin(v) ? `${signed && Number(v) > 0 ? "+" : ""}${fmtNum(v, 1)}%` : "—";

const state = {
  companies: [],
  etfs: [],
  news: [],
  horizon: "swing",
  direction: "LONG",
  indexFilter: "ALL",
  includeFiltered: false,
  search: "",
  capital: 50000,
  riskPct: 1.0,
  selectedTicker: null,
  lastResult: null,
};

function renderRegimes(regimes) {
  const host = document.getElementById("wl-regimes");
  if (!host) return;
  host.innerHTML = Object.values(regimes).map((r) => {
    const tone = r.status === "normal" ? "is-good" : r.status === "caution" ? "is-mid" : "is-bad";
    return `<div class="wl-regime-card ${tone}">
      <div class="wl-regime-top">
        <strong>${esc(r.index)}</strong>
        <span class="wl-regime-proxy">${esc(r.proxy)}</span>
      </div>
      <div class="wl-regime-label">${esc(r.label)}</div>
      <div class="wl-regime-meta">1D: ${fmtPct(r.perf1d)} · 3M: ${fmtPct(r.perf3m)}</div>
    </div>`;
  }).join("");
}

function renderHero(result) {
  const host = document.getElementById("wl-hero-card");
  if (!host) return;
  const pick = result.topPick;
  const cfg = HORIZON_CONFIG[state.horizon];
  if (!pick) {
    host.className = "wl-hero-card is-empty";
    host.innerHTML = `
      <div class="wl-hero-badge">DYSCYPLINA KAPITAŁOWA · BRAK SETUPU ≥ 75 PKT (R:R ≥ 2:1)</div>
      <h2>Dziś brak pełnej okazji w trybie ${esc(cfg.label)} (${esc(state.direction)})</h2>
      <p>Żadna spółka nie przeszła jednocześnie filtrów płynności, rynku, progu <strong>75 pkt</strong> oraz relacji zysk/ryzyko <strong>min. 2:1</strong>. Zgodnie z zasadami systemu brak transakcji to również prawidłowa decyzja. Obserwuj kandydatów z przedziału 60–74 pkt poniżej.</p>`;
    return;
  }
  const p = pick.plan;
  host.className = "wl-hero-card is-ready";
  host.innerHTML = `
    <div class="wl-hero-top">
      <div>
        <div class="wl-hero-badge">NAJLEPSZA OKAZJA DNIA · ${esc(cfg.label.toUpperCase())} · ${esc(state.direction)}</div>
        <h2>${esc(pick.ticker)} — ${esc(pick.name)}</h2>
        <p class="wl-hero-sub">${esc(pick.indexGroup)} · Sektor: ${esc(pick.sector)} · FV Pro: <strong>${fmtPln(pick.fvPro12m)}</strong> (${fmtPct(pick.fvUpsidePct)})</p>
      </div>
      <div class="wl-hero-score">
        <span>${pick.score}</span>
        <small>/ 100 pkt</small>
      </div>
    </div>
    <div class="wl-hero-plan">
      <div><span>Wejście</span><strong>${fmtPln(p?.entry)}</strong></div>
      <div><span>Stop-Loss</span><strong>${fmtPln(p?.stop)}</strong></div>
      <div><span>Cel (min. 2R)</span><strong>${fmtPln(p?.target)}</strong></div>
      <div><span>Zysk / Ryzyko</span><strong>${p ? `${p.rr.toFixed(2)} : 1` : "—"}</strong></div>
      <div><span>Sugerowana pozycja</span><strong>${p ? `${p.shares} szt. (${fmtPln(p.positionValue)})` : "—"}</strong></div>
    </div>
    <div class="wl-hero-actions">
      <button type="button" class="btn-term-solid" data-wl-inspect="${esc(pick.ticker)}">Zobacz pełny breakdown</button>
      <a class="btn-term" href="stocks.html?ticker=${encodeURIComponent(pick.rawTicker)}">Karta spółki</a>
      <a class="btn-term" href="charts.html?ticker=${encodeURIComponent(pick.rawTicker)}">Otwórz wykres</a>
    </div>`;
}

function renderSummary(result) {
  const c = result.counts;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
  set("wl-kpi-candidates", c.candidates);
  set("wl-kpi-watch", c.watch);
  set("wl-kpi-passed", c.passedFilters);
  set("wl-kpi-universe", c.totalUniverse);
  const noteEl = document.getElementById("wl-horizon-note");
  if (noteEl) noteEl.textContent = HORIZON_CONFIG[state.horizon].note;
}

function renderTable(result) {
  const tbody = document.getElementById("wl-table-body");
  const empty = document.getElementById("wl-empty");
  if (!tbody) return;
  const q = state.search.trim().toLowerCase();
  const visible = result.rows.filter((r) => !q || `${r.ticker} ${r.name} ${r.sector}`.toLowerCase().includes(q));

  if (!visible.length) {
    tbody.innerHTML = "";
    empty?.classList.remove("hidden");
    return;
  }
  empty?.classList.add("hidden");

  tbody.innerHTML = visible.map((r) => {
    const toneCls = r.verdict.tone === "good" ? "is-good" : r.verdict.tone === "mid" ? "is-mid" : r.verdict.tone === "warn" ? "is-warn" : "is-muted";
    const fvTone = fin(r.fvUpsidePct) ? (r.fvUpsidePct >= 10 ? "stocks-positive" : r.fvUpsidePct <= -10 ? "stocks-negative" : "") : "";
    const selected = state.selectedTicker === r.ticker ? "is-selected" : "";
    const p = r.plan;
    return `<tr class="wl-row ${selected} ${r.passedFilters ? "" : "is-filtered"}" data-wl-row="${esc(r.ticker)}">
      <td>
        <div class="wl-stock-cell">
          <span class="stock-ticker-pill">${esc(r.ticker)}</span>
          <div><strong>${esc(r.name)}</strong><small>${esc(r.indexGroup)} · ${esc(r.sector)}</small></div>
        </div>
      </td>
      <td class="num">
        <div class="wl-score-wrap">
          <strong class="wl-score-num ${toneCls}">${r.score}</strong>
          <div class="wl-score-bar"><i class="${toneCls}" style="width:${r.score}%"></i></div>
        </div>
      </td>
      <td><span class="wl-verdict ${toneCls}">${esc(r.verdict.label)}</span></td>
      <td class="num">${fmtPln(r.price)}<br/><small class="${fin(r.perf1d) ? (r.perf1d >= 0 ? "stocks-positive" : "stocks-negative") : ""}">${fmtPct(r.perf1d)}</small></td>
      <td class="num">${fmtPln(r.fvPro12m)}<br/><small class="${fvTone}">${fmtPct(r.fvUpsidePct)}</small></td>
      <td class="num">${fin(r.turnover20dMln) ? `${fmtNum(r.turnover20dMln, 1)} mln` : "—"}<br/><small>ATR ${fin(r.atrPct) ? fmtNum(r.atrPct, 2) + "%" : "—"}</small></td>
      <td class="num">${fin(r.rsi14) ? fmtNum(r.rsi14, 1) : "—"}<br/><small>RVOL ${fin(r.rvol) ? fmtNum(r.rvol, 2) + "×" : "—"}</small></td>
      <td class="num">${p ? `${fmtPln(p.stop)} / ${fmtPln(p.target)}` : "—"}<br/><small>${p ? `R:R ${p.rr.toFixed(2)}:1` : "—"}</small></td>
      <td class="num">${p ? `${p.shares} szt.` : "—"}<br/><small>${p ? fmtPln(p.positionValue) : "—"}</small></td>
    </tr>`;
  }).join("");
}

function renderDetail(row) {
  const host = document.getElementById("wl-detail-panel");
  if (!host) return;
  if (!row) {
    host.innerHTML = `<div class="wl-detail-empty">Kliknij dowolną spółkę w tabeli, aby zobaczyć pełną punktację krok po kroku, wpływ FV Pro oraz plan zarządzania pozycją.</div>`;
    return;
  }
  const p = row.plan;
  const intradayChecklist = state.horizon === "day"
    ? `<div class="wl-checklist">
        <h4>Checklista 5-minutowa przed wejściem (Live)</h4>
        <label><input type="checkbox" /> Kurs ${state.direction === "LONG" ? "nad rosnącym" : "pod opadającym"} VWAP sesyjnym</label>
        <label><input type="checkbox" /> Wybicie maksimum/minimum z 9:00–9:30 z RVOL ≥ 2</label>
        <label><input type="checkbox" /> EMA 9 ${state.direction === "LONG" ? "nad" : "pod"} EMA 20 na interwale 5 min + zgodny SuperTrend (10/3)</label>
        <label><input type="checkbox" /> Zamknięcie pozycji przed 17:00 (uwaga na zmienność o 15:30 — otwarcie USA)</label>
      </div>`
    : "";

  const guardrails = [];
  if (p?.cappedByPortfolio) guardrails.push("Ograniczono do maks. 10% portfela (limit koncentracji Long Term).");
  if (p?.cappedByLiquidity) guardrails.push("Ograniczono do maks. 1% średniego dziennego obrotu (bezpiecznik płynności).");
  if (row.blockedByMarket) guardrails.push("Indeks bazowy poniżej SMA200 — system odradza nowe pozycje Swing Long.");
  if (!row.passedFilters) guardrails.push(`Odrzucona na filtrze wstępnym: ${row.filterReasons.join("; ")}.`);

  host.innerHTML = `
    <div class="wl-detail-head">
      <div>
        <span class="stock-ticker-pill">${esc(row.ticker)}</span>
        <h3>${esc(row.name)}</h3>
        <small>${esc(row.indexGroup)} · ${esc(row.sector)} · Tryb: ${esc(HORIZON_CONFIG[state.horizon].label)} (${esc(state.direction)})</small>
      </div>
      <div class="wl-detail-score"><strong>${row.score}</strong><span>/ 100</span></div>
    </div>
    ${guardrails.length ? `<div class="wl-alerts">${guardrails.map((g) => `<p>⚠ ${esc(g)}</p>`).join("")}</div>` : ""}
    ${row.sectorGuidance ? `<div class="wl-sector-note"><strong>Specyfika sektora:</strong> ${esc(row.sectorGuidance)}</div>` : ""}
    <div class="wl-fv-box">
      <div><span>Kurs bieżący</span><strong>${fmtPln(row.price)}</strong></div>
      <div><span>FV Pro (12M)</span><strong>${fmtPln(row.fvPro12m)}</strong></div>
      <div><span>Potencjał FV Pro</span><strong>${fmtPct(row.fvUpsidePct)}</strong></div>
      <div><span>Strefa MoS</span><strong>${fin(row.mosLow) && fin(row.mosHigh) ? `${fmtNum(row.mosLow, 2)} – ${fmtNum(row.mosHigh, 2)} zł` : "—"}</strong></div>
    </div>
    <h4>Rozbicie punktacji (0–100 pkt)</h4>
    <div class="wl-breakdown">
      ${row.breakdown.map((b) => `
        <div class="wl-crit">
          <div class="wl-crit-top"><span>${esc(b.name)}</span><strong>${b.earned} / ${b.max}</strong></div>
          <div class="wl-crit-bar"><i style="width:${b.max > 0 ? Math.min(100, (b.earned / b.max) * 100) : 0}%"></i></div>
          <small>${esc(b.detail)}</small>
        </div>`).join("")}
    </div>
    ${p ? `
      <h4>Plan transakcji i wielkość pozycji</h4>
      <div class="wl-plan-grid">
        <div><span>Wejście</span><strong>${fmtPln(p.entry)}</strong></div>
        <div><span>Stop-Loss</span><strong>${fmtPln(p.stop)}</strong></div>
        <div><span>Cel</span><strong>${fmtPln(p.target)}</strong></div>
        <div><span>Relacja R:R</span><strong>${p.rr.toFixed(2)} : 1</strong></div>
        <div><span>Liczba akcji</span><strong>${p.shares} szt.</strong></div>
        <div><span>Wartość pozycji</span><strong>${fmtPln(p.positionValue)}</strong></div>
        <div><span>Ryzyko (PLN)</span><strong>${fmtPln(p.riskPln)}</strong></div>
        <div><span>Mnożnik rynku</span><strong>${Math.round(p.regimeMultiplier * 100)}%</strong></div>
      </div>` : ""}
    ${intradayChecklist}
    <div class="wl-detail-links">
      <a class="btn-term-solid" href="stocks.html?ticker=${encodeURIComponent(row.rawTicker)}">Otwórz kartę spółki</a>
      <a class="btn-term" href="charts.html?ticker=${encodeURIComponent(row.rawTicker)}">Otwórz wykres</a>
    </div>`;
}

function recomputeAndRender() {
  const result = rankWatchlist(state.companies, {
    horizon: state.horizon,
    direction: state.direction,
    etfs: state.etfs,
    news: state.news,
    capital: state.capital,
    riskPct: state.riskPct,
    indexFilter: state.indexFilter,
    includeFiltered: state.includeFiltered,
  });
  state.lastResult = result;
  const asOfEl = document.getElementById("wl-as-of");
  if (asOfEl) asOfEl.textContent = result.asOfDate ? `Dane EOD: ${result.asOfDate}` : "";
  renderRegimes(result.regimes);
  renderSummary(result);
  renderHero(result);
  renderTable(result);

  const selected = result.rows.find((r) => r.ticker === state.selectedTicker) || result.topPick || result.rows[0] || null;
  state.selectedTicker = selected?.ticker || null;
  renderDetail(selected);
}

function bindEvents() {
  document.querySelectorAll("[data-wl-horizon]").forEach((btn) => btn.addEventListener("click", () => {
    state.horizon = btn.dataset.wlHorizon;
    state.riskPct = HORIZON_CONFIG[state.horizon].defaultRiskPct;
    const riskInput = document.getElementById("wl-risk-pct");
    if (riskInput) riskInput.value = String(state.riskPct);
    document.querySelectorAll("[data-wl-horizon]").forEach((b) => b.classList.toggle("is-active", b === btn));
    state.selectedTicker = null;
    recomputeAndRender();
  }));

  document.querySelectorAll("[data-wl-direction]").forEach((btn) => btn.addEventListener("click", () => {
    state.direction = btn.dataset.wlDirection;
    document.querySelectorAll("[data-wl-direction]").forEach((b) => b.classList.toggle("is-active", b === btn));
    state.selectedTicker = null;
    recomputeAndRender();
  }));

  document.getElementById("wl-index-filter")?.addEventListener("change", (e) => {
    state.indexFilter = e.target.value;
    recomputeAndRender();
  });
  document.getElementById("wl-show-filtered")?.addEventListener("change", (e) => {
    state.includeFiltered = e.target.checked;
    recomputeAndRender();
  });
  document.getElementById("wl-search")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    if (state.lastResult) renderTable(state.lastResult);
  });
  document.getElementById("wl-capital")?.addEventListener("input", (e) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v) && v >= 0) { state.capital = v; recomputeAndRender(); }
  });
  document.getElementById("wl-risk-pct")?.addEventListener("input", (e) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v) && v > 0 && v <= 20) { state.riskPct = v; recomputeAndRender(); }
  });

  document.addEventListener("click", (e) => {
    const inspectBtn = e.target.closest("[data-wl-inspect]");
    if (inspectBtn && state.lastResult) {
      const row = state.lastResult.rows.find((r) => r.ticker === inspectBtn.dataset.wlInspect);
      if (row) {
        state.selectedTicker = row.ticker;
        renderTable(state.lastResult);
        renderDetail(row);
        document.getElementById("wl-detail-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      return;
    }
    const tr = e.target.closest("[data-wl-row]");
    if (tr && state.lastResult) {
      const row = state.lastResult.rows.find((r) => r.ticker === tr.dataset.wlRow);
      if (row) {
        state.selectedTicker = row.ticker;
        renderTable(state.lastResult);
        renderDetail(row);
      }
    }
  });
}

async function init() {
  bindEvents();
  try {
    const [stocksResp, etfResp, newsResp] = await Promise.all([
      fetch("data/stocks_bundle.json"),
      fetch("data/etf_bundle.json").catch(() => null),
      fetch("data/news_bundle.json").catch(() => null),
    ]);
    if (!stocksResp.ok) throw new Error(`Nie można wczytać stocks_bundle.json (HTTP ${stocksResp.status})`);
    const stocksData = await stocksResp.json();
    state.companies = Array.isArray(stocksData.companies) ? stocksData.companies : [];
    if (etfResp?.ok) {
      const etfData = await etfResp.json();
      state.etfs = Array.isArray(etfData.etfs) ? etfData.etfs : [];
    }
    if (newsResp?.ok) {
      state.news = await newsResp.json();
    }
    recomputeAndRender();
  } catch (err) {
    const host = document.getElementById("wl-hero-card");
    if (host) host.innerHTML = `<p class="stocks-negative">Błąd ładowania danych: ${esc(err.message)}</p>`;
  }
}

init();
