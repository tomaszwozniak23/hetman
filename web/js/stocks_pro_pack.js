/**
 * HETMAN PRO PACK v1
 * 1) FV Pro & Rating Card right next to price in Company Card header
 * 2) GPW & ETF Market Heatmap (ECharts Treemap) inside Scanner
 * 3) Moving Averages Buy/Sell Matrix + Pivot Points (Standard/Fib/Camarilla/Woodie) in Technical tab
 * 4) Historical Dividend Table + Periodic Reports Feed (from fundamentals_pit) in Finances tab
 * 5) Hetman Fact-Checker — deterministic verifier of external fundamental & technical theses
 */
(function () {
  "use strict";

  const state = {
    stocksBundle: null,
    etfBundle: null,
    currentCompany: null,
    currentDetail: null,
    heatmapChart: null,
    hmMarket: "gpw",      // "gpw" | "etf"
    hmMetric: "perf_1d_pct",
    hmSize: "mcap_mln",
    hmIndex: "ALL",
    pivotMethod: "standard",
    pivotTf: "daily",
    fcTicker: "",
    fcStance: "auto",
    fcText: "",
    fcLastReport: null,
  };

  // ---------------- Utils ----------------
  function toNum(v, fb = null) {
    if (v === null || v === undefined || v === "") return fb;
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  }
  function fmt(v, d = 2, suf = "") {
    const n = toNum(v, null);
    if (n === null) return "—";
    return `${n.toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d })}${suf}`;
  }
  function fmtSigned(v, d = 1, suf = "%") {
    const n = toNum(v, null);
    if (n === null) return "—";
    return `${n > 0 ? "+" : ""}${fmt(n, d, suf)}`;
  }
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }
  function ratingClass(r) {
    const s = String(r || "").toUpperCase();
    if (/KUP|BUY|AKUMUL|SILN/.test(s)) return "hpp-pill-pos";
    if (/SPRZED|SELL|REDUK|UNIK/.test(s)) return "hpp-pill-neg";
    if (/TRZYM|HOLD|NEUTR|OBSERW/.test(s)) return "hpp-pill-gold";
    return "hpp-pill-muted";
  }
  function isBankOrFin(company, detail) {
    if (detail?.payload?.is_financial) return true;
    return /bank|ubezpiecz|finans/i.test(String(company?.sector_16 || detail?.payload?.sector_16 || company?.name || ""));
  }

  async function ensureBundles() {
    if (!state.stocksBundle) {
      try {
        const r = await fetch("data/stocks_bundle.json", { cache: "no-store" });
        if (r.ok) state.stocksBundle = await r.json();
      } catch {}
    }
    if (!state.etfBundle) {
      try {
        const r = await fetch("data/etf_bundle.json", { cache: "no-store" });
        if (r.ok) state.etfBundle = await r.json();
      } catch {}
    }
  }

  async function loadCompanyDetail(ticker) {
    const tk = String(ticker || "").toUpperCase();
    if (state.currentDetail && String(state.currentDetail.ticker || "").toUpperCase() === tk) {
      return state.currentDetail;
    }
    try {
      const r = await fetch(`data/stocks/${tk}.json`, { cache: "no-store" });
      if (r.ok) return await r.json();
    } catch {}
    return null;
  }

  // =========================================================================
  // 1. HETMAN RATING / FV PRO OBOK KURSU W KARCIE SPÓŁKI
  // =========================================================================
  function renderFvProHeader(company, detail) {
    const quoteEl = document.getElementById("company-quote");
    if (!quoteEl || !company) return;
    let host = document.getElementById("hetman-fv-pro-card");
    if (!host) {
      host = document.createElement("div");
      host.id = "hetman-fv-pro-card";
      host.className = "hpp-fv-strip";
      quoteEl.insertAdjacentElement("afterend", host);
    }

    const fvPro = toNum(company.fv_pro_12m, toNum(detail?.payload?.fv_pro?.fair_value_12m, null));
    const upPro = toNum(company.upside_pro_pct, null);
    const rating = company.rating || detail?.payload?.rating || "BRAK";
    const mosL = toNum(company.mos_low, null);
    const mosH = toNum(company.mos_high, null);
    const cagr3y = toNum(company.cagr_3y_pct, null);
    const rr3y = toNum(company.rr_3y, null);
    const gate = company.tech_gate_status || "—";
    const gateCls = /PASS|OK|POZYT|BYK/i.test(gate) ? "hpp-pill-pos" : /FAIL|NEGAT|BLOK|PONIŻ/i.test(gate) ? "hpp-pill-neg" : "hpp-pill-muted";
    const upCls = upPro === null ? "" : upPro >= 0 ? "hpp-pos" : "hpp-neg";

    host.innerHTML = `
      <div class="hpp-fv-main">
        <span class="hpp-fv-kicker">Hetman FV Pro (12M)</span>
        <div class="hpp-fv-row">
          <span class="hpp-fv-price">${fvPro !== null ? fmt(fvPro, 2, " zł") : "N/D"}</span>
          <span class="hpp-fv-upside ${upCls}">${upPro !== null ? fmtSigned(upPro, 1, "%") : ""}</span>
        </div>
        <div class="hpp-fv-badges">
          <span class="hpp-pill ${ratingClass(rating)}">Rating: ${esc(rating)}</span>
          <span class="hpp-pill ${gateCls}">Tech Gate: ${esc(gate)}</span>
        </div>
      </div>
      <div class="hpp-fv-meta">
        <div>Strefa MOS: <strong style="color:#f1f5f9">${mosL !== null && mosH !== null ? `${fmt(mosL, 2)} – ${fmt(mosH, 2)} zł` : "—"}</strong></div>
        <div>Horyzont 3Y: <strong class="${cagr3y !== null && cagr3y >= 10 ? "hpp-pos" : ""}">${cagr3y !== null ? `${fmtSigned(cagr3y, 1, "%")} CAGR` : "—"}</strong> · R:R <strong style="color:#f1f5f9">${rr3y !== null ? fmt(rr3y, 2, "x") : "—"}</strong></div>
        <div>Wycena std.: <strong style="color:#cbd5e1">${fmt(company.fv_std_12m, 2, " zł")}</strong> (${fmtSigned(company.upside_std_pct, 1, "%")})</div>
      </div>
      <button type="button" class="hpp-fc-quickbtn" id="hpp-open-fc-company">Fact-Check ${esc(company.ticker)} &rarr;</button>
    `;

    document.getElementById("hpp-open-fc-company")?.addEventListener("click", () => {
      openFactCheckerTab(company.ticker);
    });
  }

  // =========================================================================
  // 2. HEATMAPA RYNKU GPW I ETF-ÓW (ECHARTS TREEMAP)
  // =========================================================================
  function heatColor(val, metric) {
    const v = toNum(val, null);
    if (v === null) return "#1e2430";
    if (metric === "rsi_14") {
      if (v <= 30) return "#059669";
      if (v <= 42) return "#0f766e";
      if (v < 58) return "#273040";
      if (v < 70) return "#991b1b";
      return "#dc2626";
    }
    const scale = metric === "perf_1d_pct" ? 4.0 : metric === "perf_1w_pct" ? 7.0 : metric === "perf_1m_pct" ? 12.0 : 35.0;
    const t = Math.max(-1, Math.min(1, v / scale));
    if (Math.abs(t) < 0.06) return "#222936";
    if (t > 0) {
      const g = Math.round(92 + t * 88);
      const r = Math.round(28 - t * 20);
      const b = Math.round(78 + t * 42);
      return `rgb(${r}, ${g}, ${b})`;
    }
    const at = -t;
    const r = Math.round(115 + at * 95);
    const g = Math.round(38 - at * 18);
    const b = Math.round(44 - at * 18);
    return `rgb(${r}, ${g}, ${b})`;
  }

  function metricLabel(m) {
    return {
      perf_1d_pct: "Zmiana 1D",
      perf_1w_pct: "Zmiana 1T",
      perf_1m_pct: "Zmiana 1M",
      perf_1y_pct: "Zmiana 1R",
      upside_pro_pct: "Potencjał FV Pro",
      rsi_14: "RSI (14)",
    }[m] || m;
  }

  function renderHeatmapPanel() {
    const panel = document.getElementById("stocks-heatmap-panel");
    if (!panel) return;
    panel.innerHTML = `
      <div class="hpp-hm-toolbar">
        <div class="hpp-hm-controls">
          <div class="hpp-seg" role="group" aria-label="Rynek">
            <button type="button" data-hm-market="gpw" class="${state.hmMarket === "gpw" ? "is-active" : ""}">Akcje GPW</button>
            <button type="button" data-hm-market="etf" class="${state.hmMarket === "etf" ? "is-active" : ""}">ETF-y</button>
          </div>
          ${state.hmMarket === "gpw" ? `
            <select id="hpp-hm-index" class="hpp-select" title="Indeks">
              <option value="ALL" ${state.hmIndex === "ALL" ? "selected" : ""}>Wszystkie indeksy (GPW)</option>
              <option value="WIG20" ${state.hmIndex === "WIG20" ? "selected" : ""}>WIG20</option>
              <option value="mWIG40" ${state.hmIndex === "mWIG40" ? "selected" : ""}>mWIG40</option>
              <option value="sWIG80" ${state.hmIndex === "sWIG80" ? "selected" : ""}>sWIG80</option>
            </select>
          ` : ""}
          <select id="hpp-hm-metric" class="hpp-select" title="Kolor kafelków">
            <option value="perf_1d_pct" ${state.hmMetric === "perf_1d_pct" ? "selected" : ""}>Kolor: Zmiana 1D (%)</option>
            <option value="perf_1w_pct" ${state.hmMetric === "perf_1w_pct" ? "selected" : ""}>Kolor: Zmiana 1T (%)</option>
            <option value="perf_1m_pct" ${state.hmMetric === "perf_1m_pct" ? "selected" : ""}>Kolor: Zmiana 1M (%)</option>
            <option value="perf_1y_pct" ${state.hmMetric === "perf_1y_pct" ? "selected" : ""}>Kolor: Zmiana 1R (%)</option>
            ${state.hmMarket === "gpw" ? `<option value="upside_pro_pct" ${state.hmMetric === "upside_pro_pct" ? "selected" : ""}>Kolor: Potencjał FV Pro (%)</option>` : ""}
            <option value="rsi_14" ${state.hmMetric === "rsi_14" ? "selected" : ""}>Kolor: RSI (14)</option>
          </select>
          <select id="hpp-hm-size" class="hpp-select" title="Rozmiar kafelków">
            ${state.hmMarket === "gpw" ? `<option value="mcap_mln" ${state.hmSize === "mcap_mln" ? "selected" : ""}>Rozmiar: Kapitalizacja (MCap)</option>` : ""}
            <option value="avg_turnover_20d" ${state.hmSize === "avg_turnover_20d" ? "selected" : ""}>Rozmiar: Obrót 20D</option>
            <option value="equal" ${state.hmSize === "equal" ? "selected" : ""}>Rozmiar: Równe kafelki</option>
          </select>
        </div>
        <span class="hpp-muted">Kliknij kafelek spółki, aby otworzyć jej Kartę</span>
      </div>
      <div id="hpp-hm-canvas" class="hpp-hm-canvas"></div>
      <div class="hpp-hm-legend">
        <span>Spadek / Drogie</span>
        <span class="hpp-hm-grad"></span>
        <span>Wzrost / Potencjał</span>
        <span id="hpp-hm-count" style="margin-left:auto;"></span>
      </div>
    `;

    panel.querySelectorAll("[data-hm-market]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.hmMarket = btn.dataset.hmMarket;
        if (state.hmMarket === "etf" && state.hmMetric === "upside_pro_pct") state.hmMetric = "perf_1d_pct";
        if (state.hmMarket === "etf" && state.hmSize === "mcap_mln") state.hmSize = "avg_turnover_20d";
        renderHeatmapPanel();
      });
    });
    document.getElementById("hpp-hm-index")?.addEventListener("change", (e) => { state.hmIndex = e.target.value; drawHeatmapChart(); });
    document.getElementById("hpp-hm-metric")?.addEventListener("change", (e) => { state.hmMetric = e.target.value; drawHeatmapChart(); });
    document.getElementById("hpp-hm-size")?.addEventListener("change", (e) => { state.hmSize = e.target.value; drawHeatmapChart(); });
    drawHeatmapChart();
  }

  async function drawHeatmapChart() {
    await ensureBundles();
    const dom = document.getElementById("hpp-hm-canvas");
    if (!dom || !window.echarts) return;

    const groups = new Map();
    let count = 0;

    if (state.hmMarket === "gpw") {
      const list = (state.stocksBundle?.companies || []).filter((c) => {
        if (c.active === false) return false;
        if (state.hmIndex !== "ALL" && String(c.index_group || "").toUpperCase() !== state.hmIndex.toUpperCase()) return false;
        return true;
      });
      for (const c of list) {
        const sec = c.sector_16 || "Inne GPW";
        const metricVal = toNum(c[state.hmMetric], state.hmMetric === "perf_1d_pct" ? toNum(c.change_1d_pct, 0) : null);
        const sz = state.hmSize === "equal" ? 1 : Math.max(10, toNum(c[state.hmSize], 10));
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push({
          name: c.ticker,
          value: [sz, metricVal],
          meta: c,
          itemStyle: { color: heatColor(metricVal, state.hmMetric), borderColor: "#0a0d12", borderWidth: 1.5 },
        });
        count += 1;
      }
    } else {
      const list = state.etfBundle?.etfs || [];
      for (const e of list) {
        const sec = e.asset_class || e.exposure_region || "ETF";
        const metricVal = toNum(e[state.hmMetric], 0);
        const sz = state.hmSize === "equal" ? 1 : Math.max(1000, toNum(e.avg_turnover_20d, 10000));
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push({
          name: e.ticker,
          value: [sz, metricVal],
          meta: e,
          isEtf: true,
          itemStyle: { color: heatColor(metricVal, state.hmMetric), borderColor: "#0a0d12", borderWidth: 1.5 },
        });
        count += 1;
      }
    }

    const treeData = Array.from(groups.entries()).map(([sec, children]) => ({
      name: sec,
      children,
    }));

    const cntEl = document.getElementById("hpp-hm-count");
    if (cntEl) cntEl.textContent = `Wyświetlono: ${count} instrumentów w ${treeData.length} sektorach`;

    if (state.heatmapChart) {
      try { state.heatmapChart.dispose(); } catch {}
    }
    const chart = window.echarts.init(dom, null, { renderer: "canvas" });
    state.heatmapChart = chart;
    const curMetric = state.hmMetric;

    chart.setOption({
      backgroundColor: "#07090d",
      tooltip: {
        backgroundColor: "#10141c",
        borderColor: "#c9a86a",
        borderWidth: 1,
        textStyle: { color: "#f1f5f9", fontSize: 12 },
        formatter(info) {
          const d = info.data;
          if (!d?.meta) return `<strong>${esc(info.name)}</strong>`;
          const m = d.meta;
          const mv = d.value?.[1];
          const mvStr = curMetric === "rsi_14" ? fmt(mv, 1) : fmtSigned(mv, 2, "%");
          if (d.isEtf) {
            return `<div style="min-width:190px">
              <div style="font-weight:700;color:#f3d494">${esc(m.ticker)} · ${esc(m.name)}</div>
              <div style="color:#94a3b8;font-size:11px;margin-bottom:6px">${esc(m.asset_class || "")} · TER ${fmt(m.ter_pct, 2, "%")}</div>
              <div>Kurs: <strong>${fmt(m.price, 2)} ${esc(m.currency || "")}</strong></div>
              <div>${esc(metricLabel(curMetric))}: <strong>${mvStr}</strong></div>
              <div>1R: ${fmtSigned(m.perf_1y_pct, 1, "%")} · Sharpe: ${fmt(m.sharpe_ratio, 2)}</div>
            </div>`;
          }
          return `<div style="min-width:205px">
            <div style="font-weight:700;color:#f3d494">${esc(m.ticker)} · ${esc(m.name)}</div>
            <div style="color:#94a3b8;font-size:11px;margin-bottom:6px">${esc(m.sector_16 || "")} · ${esc(m.index_group || "GPW")}</div>
            <div>Kurs: <strong>${fmt(m.price, 2, " zł")}</strong> · ${esc(metricLabel(curMetric))}: <strong>${mvStr}</strong></div>
            <div>FV Pro: <strong>${fmt(m.fv_pro_12m, 2, " zł")}</strong> (${fmtSigned(m.upside_pro_pct, 1, "%")}) · Rating: <strong>${esc(m.rating || "—")}</strong></div>
            <div>MCap: ${fmt(m.mcap_mln, 0, " mln")} · C/Z: ${fmt(m.pe, 1, "x")} · DY: ${fmt(m.div_yield_pct, 1, "%")}</div>
            <div style="color:#c9a86a;font-size:11px;margin-top:4px">Kliknij, aby otworzyć Kartę spółki &rarr;</div>
          </div>`;
        },
      },
      series: [{
        type: "treemap",
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        width: "100%",
        height: "100%",
        upperLabel: {
          show: true,
          height: 22,
          color: "#cbd5e1",
          backgroundColor: "#111620",
          fontSize: 11,
          fontWeight: 700,
          padding: [2, 6],
        },
        itemStyle: { borderColor: "#0a0d12", borderWidth: 2, gapWidth: 2 },
        levels: [
          { itemStyle: { borderColor: "#07090d", borderWidth: 3, gapWidth: 3 } },
          { itemStyle: { borderColor: "#18202e", borderWidth: 2, gapWidth: 1 }, upperLabel: { show: true } },
        ],
        label: {
          show: true,
          formatter(p) {
            const mv = p.data?.value?.[1];
            const txt = mv === null || mv === undefined ? "—" : (curMetric === "rsi_14" ? `RSI ${mv.toFixed(0)}` : `${mv > 0 ? "+" : ""}${mv.toFixed(1)}%`);
            return `{tk|${p.name}}\n{vl|${txt}}`;
          },
          rich: {
            tk: { fontSize: 12, fontWeight: 700, color: "#ffffff", lineHeight: 16 },
            vl: { fontSize: 10.5, fontWeight: 600, color: "rgba(255,255,255,0.88)", lineHeight: 14 },
          },
        },
        data: treeData,
      }],
    });

    chart.on("click", (params) => {
      const d = params?.data;
      if (!d?.meta) return;
      if (d.isEtf) {
        window.location.href = `charts.html?ticker=${encodeURIComponent(d.meta.ticker)}`;
      } else if (typeof window.__hetmanOpenCompany === "function") {
        window.__hetmanOpenCompany(d.meta.ticker);
      }
    });
  }

  function setupHeatmapToggle() {
    const btn = document.getElementById("view-heatmap-btn");
    const tblBtn = document.getElementById("view-table-btn");
    const perspBtn = document.getElementById("view-perspective-btn");
    const tblPanel = document.getElementById("stocks-table-panel");
    const perspPanel = document.getElementById("stocks-perspective-panel");
    const hmPanel = document.getElementById("stocks-heatmap-panel");
    if (!btn || !hmPanel) return;

    btn.addEventListener("click", () => {
      tblBtn?.classList.remove("is-active");
      perspBtn?.classList.remove("is-active");
      btn.classList.add("is-active");
      if (tblPanel) tblPanel.style.display = "none";
      if (perspPanel) perspPanel.style.display = "none";
      hmPanel.hidden = false;
      renderHeatmapPanel();
    });

    const hideHm = () => {
      btn.classList.remove("is-active");
      hmPanel.hidden = true;
      if (tblPanel) tblPanel.style.display = "";
      if (perspPanel) perspPanel.style.display = "";
    };
    tblBtn?.addEventListener("click", hideHm);
    perspBtn?.addEventListener("click", hideHm);
  }

  // =========================================================================
  // 3. ŚREDNIE KROCZĄCE (KUPUJ/SPRZEDAJ) + PIVOT POINTS (DANE TECHNICZNE)
  // =========================================================================
  function calcSmaLast(closes, p) {
    if (closes.length < p) return null;
    let s = 0;
    for (let i = closes.length - p; i < closes.length; i += 1) s += closes[i];
    return s / p;
  }
  function calcEmaLast(closes, p) {
    if (closes.length < p) return null;
    let ema = 0;
    for (let i = 0; i < p; i += 1) ema += closes[i];
    ema /= p;
    const k = 2 / (p + 1);
    for (let i = p; i < closes.length; i += 1) ema = closes[i] * k + ema * (1 - k);
    return ema;
  }

  function aggregateOhlcForPivot(history, tf) {
    if (!Array.isArray(history) || !history.length) return null;
    if (tf === "daily") {
      const b = history[history.length - 1];
      return { high: toNum(b.high, b.close), low: toNum(b.low, b.close), close: toNum(b.close), label: `Sesja ${String(b.trade_date || b.date || "").slice(0, 10)}` };
    }
    const buckets = new Map();
    for (const b of history) {
      const dt = String(b.trade_date || b.date || "").slice(0, 10);
      if (dt.length < 10) continue;
      let key;
      if (tf === "monthly") key = dt.slice(0, 7);
      else {
        const d = new Date(`${dt}T12:00:00Z`);
        const day = (d.getUTCDay() + 6) % 7;
        d.setUTCDate(d.getUTCDate() - day);
        key = d.toISOString().slice(0, 10);
      }
      if (!buckets.has(key)) buckets.set(key, { high: -Infinity, low: Infinity, close: toNum(b.close), count: 0, key });
      const bk = buckets.get(key);
      bk.high = Math.max(bk.high, toNum(b.high, b.close));
      bk.low = Math.min(bk.low, toNum(b.low, b.close));
      bk.close = toNum(b.close);
      bk.count += 1;
    }
    const arr = Array.from(buckets.values());
    if (!arr.length) return null;
    // Prefer last completed period if current bucket has few bars
    const pick = arr.length >= 2 && arr[arr.length - 1].count < (tf === "monthly" ? 15 : 4) ? arr[arr.length - 2] : arr[arr.length - 1];
    return { high: pick.high, low: pick.low, close: pick.close, label: tf === "monthly" ? `Miesiąc ${pick.key}` : `Tydzień od ${pick.key}` };
  }

  function calcPivots(ohlc, method) {
    if (!ohlc) return null;
    const { high: H, low: L, close: C } = ohlc;
    const R = H - L;
    if (method === "fibonacci") {
      const P = (H + L + C) / 3;
      return { R3: P + R, R2: P + 0.618 * R, R1: P + 0.382 * R, PP: P, S1: P - 0.382 * R, S2: P - 0.618 * R, S3: P - R };
    }
    if (method === "camarilla") {
      const P = (H + L + C) / 3;
      return {
        R3: C + (R * 1.1) / 4, R2: C + (R * 1.1) / 6, R1: C + (R * 1.1) / 12,
        PP: P,
        S1: C - (R * 1.1) / 12, S2: C - (R * 1.1) / 6, S3: C - (R * 1.1) / 4,
      };
    }
    if (method === "woodie") {
      const P = (H + L + 2 * C) / 4;
      return { R3: H + 2 * (P - L), R2: P + R, R1: 2 * P - L, PP: P, S1: 2 * P - H, S2: P - R, S3: L - 2 * (H - P) };
    }
    const P = (H + L + C) / 3;
    return { R3: H + 2 * (P - L), R2: P + R, R1: 2 * P - L, PP: P, S1: 2 * P - H, S2: P - R, S3: L - 2 * (H - P) };
  }

  function renderTechnicalProPanel(company, detail) {
    const techSec = document.getElementById("company-panel-technical");
    if (!techSec || !company) return;
    let host = document.getElementById("hetman-tech-pro-grid");
    if (!host) {
      host = document.createElement("div");
      host.id = "hetman-tech-pro-grid";
      host.className = "hpp-grid-2";
      techSec.appendChild(host);
    }

    const history = Array.isArray(detail?.history) ? detail.history : [];
    const closes = history.map((b) => toNum(b.close, null)).filter((v) => v !== null && v > 0);
    const spot = closes.length ? closes[closes.length - 1] : toNum(company.price, null);

    if (!closes.length || spot === null) {
      host.innerHTML = `<div class="hpp-card"><div class="hpp-muted">Brak historii OHLCV do policzenia średnich kroczących i Pivot Points.</div></div>`;
      return;
    }

    const periods = [5, 10, 20, 50, 100, 200];
    let buyCnt = 0, sellCnt = 0, neuCnt = 0;
    const maRows = periods.map((p) => {
      const sVal = calcSmaLast(closes, p);
      const eVal = calcEmaLast(closes, p);
      const evalSig = (v) => {
        if (v === null) return { txt: "—", cls: "hpp-pill-muted" };
        const diff = (spot - v) / v;
        if (diff > 0.0015) { buyCnt += 1; return { txt: "KUPUJ", cls: "hpp-pill-pos" }; }
        if (diff < -0.0015) { sellCnt += 1; return { txt: "SPRZEDAJ", cls: "hpp-pill-neg" }; }
        neuCnt += 1;
        return { txt: "NEUTRAL", cls: "hpp-pill-gold" };
      };
      const sSig = evalSig(sVal);
      const eSig = evalSig(eVal);
      return { p, sVal, eVal, sSig, eSig };
    });

    const totalMa = Math.max(1, buyCnt + sellCnt + neuCnt);
    const consensus = buyCnt >= totalMa * 0.75 ? ["SILNE KUPUJ", "hpp-pill-pos"]
      : buyCnt > sellCnt ? ["KUPUJ", "hpp-pill-pos"]
      : sellCnt >= totalMa * 0.75 ? ["SILNE SPRZEDAJ", "hpp-pill-neg"]
      : sellCnt > buyCnt ? ["SPRZEDAJ", "hpp-pill-neg"]
      : ["NEUTRALNIE", "hpp-pill-gold"];

    const pivOhlc = aggregateOhlcForPivot(history, state.pivotTf);
    const piv = calcPivots(pivOhlc, state.pivotMethod);
    const pivLevels = piv ? [
      { k: "R3", label: "Opór 3 (R3)", v: piv.R3 },
      { k: "R2", label: "Opór 2 (R2)", v: piv.R2 },
      { k: "R1", label: "Opór 1 (R1)", v: piv.R1 },
      { k: "PP", label: "Pivot (PP)", v: piv.PP },
      { k: "S1", label: "Wsparcie 1 (S1)", v: piv.S1 },
      { k: "S2", label: "Wsparcie 2 (S2)", v: piv.S2 },
      { k: "S3", label: "Wsparcie 3 (S3)", v: piv.S3 },
    ] : [];

    // Insert current spot position row for instant visual reading
    let spotInserted = false;
    const pivRowsWithSpot = [];
    for (const lv of pivLevels) {
      if (!spotInserted && spot >= lv.v) {
        pivRowsWithSpot.push({ k: "SPOT", label: `Kurs aktualny (${company.ticker})`, v: spot, isSpot: true });
        spotInserted = true;
      }
      pivRowsWithSpot.push(lv);
    }
    if (!spotInserted && pivLevels.length) {
      pivRowsWithSpot.push({ k: "SPOT", label: `Kurs aktualny (${company.ticker})`, v: spot, isSpot: true });
    }

    host.innerHTML = `
      <section class="hpp-card">
        <div class="hpp-card-head">
          <div>
            <h4 class="hpp-card-title">Średnie kroczące — Sygnały (${esc(company.ticker)})</h4>
            <div class="hpp-muted">Kupuj: <strong class="hpp-pos">${buyCnt}</strong> · Neutral: <strong>${neuCnt}</strong> · Sprzedaj: <strong class="hpp-neg">${sellCnt}</strong></div>
          </div>
          <span class="hpp-pill ${consensus[1]}">${consensus[0]}</span>
        </div>
        <div class="hpp-meter-bar">
          <div class="hpp-meter-buy" style="width:${(buyCnt / totalMa) * 100}%"></div>
          <div class="hpp-meter-neu" style="width:${(neuCnt / totalMa) * 100}%"></div>
          <div class="hpp-meter-sell" style="width:${(sellCnt / totalMa) * 100}%"></div>
        </div>
        <div class="hpp-table-wrap">
          <table class="hpp-table">
            <thead><tr><th>Okres</th><th>SMA</th><th>Sygnał SMA</th><th>EMA</th><th>Sygnał EMA</th></tr></thead>
            <tbody>
              ${maRows.map((r) => `<tr>
                <td><strong>MA ${r.p}</strong></td>
                <td>${fmt(r.sVal, 2)}</td>
                <td><span class="hpp-pill ${r.sSig.cls}">${r.sSig.txt}</span></td>
                <td>${fmt(r.eVal, 2)}</td>
                <td><span class="hpp-pill ${r.eSig.cls}">${r.eSig.txt}</span></td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>

      <section class="hpp-card">
        <div class="hpp-card-head">
          <div>
            <h4 class="hpp-card-title">Pivot Points (Punkty zwrotne)</h4>
            <div class="hpp-muted">${esc(pivOhlc?.label || "")} · H: ${fmt(pivOhlc?.high, 2)} · L: ${fmt(pivOhlc?.low, 2)} · C: ${fmt(pivOhlc?.close, 2)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <div class="hpp-seg">
              ${[["standard", "Classic"], ["fibonacci", "Fib"], ["camarilla", "Camarilla"], ["woodie", "Woodie"]].map(([id, lbl]) =>
                `<button type="button" data-piv-method="${id}" class="${state.pivotMethod === id ? "is-active" : ""}">${lbl}</button>`
              ).join("")}
            </div>
            <div class="hpp-seg">
              ${[["daily", "1D"], ["weekly", "1W"], ["monthly", "1M"]].map(([id, lbl]) =>
                `<button type="button" data-piv-tf="${id}" class="${state.pivotTf === id ? "is-active" : ""}">${lbl}</button>`
              ).join("")}
            </div>
          </div>
        </div>
        <div class="hpp-table-wrap">
          <table class="hpp-table">
            <thead><tr><th>Poziom</th><th>Opis</th><th>Cena (PLN)</th><th>Dystans od kursu</th></tr></thead>
            <tbody>
              ${pivRowsWithSpot.map((r) => {
                const dist = spot > 0 ? ((r.v - spot) / spot) * 100 : 0;
                const dCls = r.isSpot ? "" : r.v > spot ? "hpp-pos" : "hpp-neg";
                return `<tr class="${r.isSpot ? "is-spot" : ""}">
                  <td><strong>${r.k}</strong></td>
                  <td>${esc(r.label)}</td>
                  <td><strong>${fmt(r.v, 2, " zł")}</strong></td>
                  <td class="${dCls}">${r.isSpot ? "BIEŻĄCY KURS" : fmtSigned(dist, 2, "%")}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;

    host.querySelectorAll("[data-piv-method]").forEach((b) => b.addEventListener("click", () => {
      state.pivotMethod = b.dataset.pivMethod;
      renderTechnicalProPanel(company, detail);
    }));
    host.querySelectorAll("[data-piv-tf]").forEach((b) => b.addEventListener("click", () => {
      state.pivotTf = b.dataset.pivTf;
      renderTechnicalProPanel(company, detail);
    }));
  }

  // =========================================================================
  // 4. TABELA DYWIDEND + OSTATNIE RAPORTY OKRESOWE (Z FUNDAMENTALS_PIT)
  // =========================================================================
  function renderDividendsAndReports(company, detail) {
    const finSec = document.getElementById("company-panel-finances");
    if (!finSec || !company) return;
    let host = document.getElementById("hetman-dividends-panel");
    if (!host) {
      host = document.createElement("div");
      host.id = "hetman-dividends-panel";
      host.className = "hpp-grid-2";
      finSec.appendChild(host);
    }

    const fp = detail?.fundamentals_pit || {};
    const fy = Array.isArray(fp.fy) ? [...fp.fy].reverse() : [];
    const qs = Array.isArray(fp.quarters) ? [...fp.quarters].reverse().slice(0, 8) : [];
    const spot = toNum(company.price, null);
    const paidYears = fy.filter((r) => toNum(r.dps, 0) > 0).length;

    const divRowsHtml = fy.length
      ? fy.slice(0, 8).map((r) => {
          const dps = toNum(r.dps, null);
          const eps = toNum(r.eps, null);
          const payout = dps !== null && eps && eps > 0 ? (dps / eps) * 100 : null;
          const dyAtSpot = dps !== null && spot > 0 ? (dps / spot) * 100 : null;
          const status = dps === null ? '<span class="hpp-muted">Brak danych</span>'
            : dps > 0 ? '<span class="hpp-pill hpp-pill-pos">Wypłacona</span>'
            : '<span class="hpp-pill hpp-pill-muted">Brak dywidendy</span>';
          return `<tr>
            <td><strong>${esc(r.period_label || r.filing_date || "—")}</strong></td>
            <td><strong>${dps !== null ? fmt(dps, 2, " zł") : "—"}</strong></td>
            <td>${fmt(eps, 2, " zł")}</td>
            <td class="${payout !== null && payout > 95 ? "hpp-neg" : ""}">${payout !== null ? fmt(payout, 0, "%") : "—"}</td>
            <td class="hpp-pos">${dyAtSpot !== null && dps > 0 ? fmt(dyAtSpot, 1, "%") : "—"}</td>
            <td>${status}</td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="6" class="hpp-muted" style="text-align:center;">Brak historii rocznej DPS w pliku spółki.</td></tr>`;

    const repRowsHtml = qs.length
      ? qs.map((q) => {
          const rev = toNum(q.revenue, null);
          const ebitda = toNum(q.ebitda, null);
          const net = toNum(q.net_income, null);
          const margin = rev && rev > 1 && net !== null ? (net / rev) * 100 : null;
          return `<tr>
            <td><strong>${esc(q.period_label || "—")}</strong><div class="hpp-muted" style="font-size:10px">${esc(String(q.filing_date || "").slice(0, 10))}</div></td>
            <td>${fmt(rev, 1)}</td>
            <td>${ebitda !== null ? fmt(ebitda, 1) : '<span class="hpp-muted">—</span>'}</td>
            <td class="${net !== null ? (net >= 0 ? "hpp-pos" : "hpp-neg") : ""}"><strong>${fmt(net, 1)}</strong></td>
            <td>${margin !== null ? fmt(margin, 1, "%") : "—"}</td>
            <td><a class="hpp-link-btn" href="report.html?ticker=${encodeURIComponent(company.ticker)}" target="_blank" rel="noopener">Raport &nearr;</a></td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="6" class="hpp-muted" style="text-align:center;">Brak danych kwartalnych w pliku spółki.</td></tr>`;

    host.innerHTML = `
      <section class="hpp-card">
        <div class="hpp-card-head">
          <div>
            <h4 class="hpp-card-title">Tabela dywidend i polityka wypłat (${esc(company.ticker)})</h4>
            <div class="hpp-muted">Historia roczna z danych PIT oraz aktualne wskaźniki pokrycia</div>
          </div>
          <span class="hpp-pill ${toNum(company.div_yield_pct, 0) >= 4 ? "hpp-pill-pos" : "hpp-pill-muted"}">DY: ${fmt(company.div_yield_pct, 2, "%")}</span>
        </div>
        <div class="hpp-kpi-row">
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">DPS (TTM)</div><div class="hpp-kpi-val">${fmt(company.dps, 2, " zł")}</div><div class="hpp-kpi-sub">Na 1 akcję</div></div>
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">Payout (Zysk)</div><div class="hpp-kpi-val">${fmt(company.payout_pct, 0, "%")}</div><div class="hpp-kpi-sub">Z FCF: ${fmt(company.payout_fcf_pct, 0, "%")}</div></div>
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">Prognoza 3Y</div><div class="hpp-kpi-val hpp-pos">${fmt(company.div_3y_cum, 2, " zł")}</div><div class="hpp-kpi-sub">Skumulowane 3 lata</div></div>
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">Regularność</div><div class="hpp-kpi-val">${paidYears}/${fy.length || 0} lat</div><div class="hpp-kpi-sub">W historii PIT</div></div>
        </div>
        <div class="hpp-table-wrap">
          <table class="hpp-table">
            <thead><tr><th>Rok</th><th>DPS</th><th>EPS</th><th>Payout</th><th>DY (do dziś)</th><th>Status</th></tr></thead>
            <tbody>${divRowsHtml}</tbody>
          </table>
        </div>
      </section>

      <section class="hpp-card">
        <div class="hpp-card-head">
          <div>
            <h4 class="hpp-card-title">Raporty okresowe — przegląd wyników (mln PLN)</h4>
            <div class="hpp-muted">Przychody, EBITDA, Zysk netto i Marża netto (ostatnie 8 kwartałów)</div>
          </div>
          <a class="hpp-link-btn" href="report.html?ticker=${encodeURIComponent(company.ticker)}" target="_blank" rel="noopener">Pełny raport Equity Research &nearr;</a>
        </div>
        <div class="hpp-table-wrap">
          <table class="hpp-table">
            <thead><tr><th>Okres</th><th>Przychody</th><th>EBITDA</th><th>Zysk netto</th><th>Marża n.</th><th>Szczegóły</th></tr></thead>
            <tbody>${repRowsHtml}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  // =========================================================================
  // 5. HETMAN FACT-CHECKER — WERYFIKATOR ANALIZ FUNDAMENTALNYCH I TECHNICZNYCH
  // =========================================================================
  const FC_EXAMPLES = [
    {
      label: "Przykład 1: Bycza teza (PKN)",
      ticker: "PKN",
      text: "PKN Orlen jest skrajnie tani — C/Z 7, dywidenda 8%, silny trend wzrostowy na wykresie i mocne fundamenty. Moim zdaniem cel to 150 zł w 12 miesięcy, kupuj bez wahania!",
    },
    {
      label: "Przykład 2: Techniczne wybicie (XTB)",
      ticker: "XTB",
      text: "XTB ma świetne ROE ponad 30%, bardzo bezpieczny bilans bez długu i RSI poniżej 30 więc jest mocno wyprzedane. Idealny moment pod odbicie i wybicie w górę.",
    },
    {
      label: "Przykład 3: Niedźwiedzia teza (PKO)",
      ticker: "PKO",
      text: "PKO BP jest już bardzo drogie przy C/WK 2.5, bańka na bankach pęka, trend spadkowy i słabe wyniki — sprzedaj zanim spadnie na 40 zł.",
    },
  ];

  function detectTickerFromText(text, companies) {
    if (!text || !companies?.length) return "";
    // 1. Explicit $TICKER
    const dollarM = text.match(/\$([A-Z0-9]{2,5})\b/);
    if (dollarM) {
      const found = companies.find((c) => c.ticker === dollarM[1]);
      if (found) return found.ticker;
    }
    // 2. Company name match (case-insensitive, min 4 chars)
    const low = text.toLowerCase();
    for (const c of companies) {
      const nm = String(c.name || "").toLowerCase().replace(/\bs\.a\.?\b|\bspółka akcyjna\b/g, "").trim();
      if (nm.length >= 4 && low.includes(nm)) return c.ticker;
      const firstWord = nm.split(/\s+/)[0];
      if (firstWord && firstWord.length >= 5 && low.includes(firstWord)) return c.ticker;
    }
    // 3. Exact UPPERCASE ticker token (avoids matching Polish "ale"/"ten" in lowercase)
    const upperTokens = new Set((text.match(/\b[A-Z0-9]{3}\b/g) || []));
    for (const c of companies) {
      if (upperTokens.has(c.ticker)) return c.ticker;
    }
    return "";
  }

  function parseNumFromMatch(m) {
    if (!m || !m[1]) return null;
    const n = Number(String(m[1]).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  function evaluateFactCheck(company, detail, text, forcedStance) {
    const low = String(text || "").toLowerCase();
    const isFin = isBankOrFin(company, detail);
    const checks = [];
    const addCheck = (status, area, title, detailText, scoreDelta) => {
      checks.push({ status, area, title, detailText, scoreDelta });
    };

    // 1. Detect stance
    let bullHits = (low.match(/kupuj|tani[aeo]?|niedowartościow|okazj|wzrost|hoss|wybici|long|potencjał|mocn|świetn|atrakcyjn|akumul|bycz/g) || []).length;
    let bearHits = (low.match(/sprzedaj|drogi[ae]?|przewartościow|bańk|spadek|spadk|bess|krach|short|słab|bankru|katastrof|niedźwied|reduk/g) || []).length;
    const stance = forcedStance !== "auto" ? forcedStance : (bullHits >= bearHits ? (bullHits > 0 ? "bull" : "neutral") : "bear");

    // 2. Numeric claims verification
    const spot = toNum(company.price, null);
    const fvPro = toNum(company.fv_pro_12m, null);
    const upPro = toNum(company.upside_pro_pct, null);

    // Target price
    const tpM = low.match(/(?:cel|target|wycena|cena\s+docelowa|tp|dojdzie\s+do|pójdzie\s+na|wzrośnie\s+do|spadnie\s+na|spadnie\s+do|kierunek)\s*(?:to|na|w\s+okolice|ok\.?|~|:|=)?\s*(\d+(?:[.,]\d+)?)\s*(?:zł|pln)?/);
    const claimedTp = parseNumFromMatch(tpM);
    if (claimedTp !== null && spot !== null) {
      const impliedUp = ((claimedTp - spot) / spot) * 100;
      if (fvPro !== null) {
        const diffVsFv = ((claimedTp - fvPro) / fvPro) * 100;
        if (Math.abs(diffVsFv) <= 18) {
          addCheck("POTWIERDZONE", "Cena docelowa", `Cel ${fmt(claimedTp, 2, " zł")} (${fmtSigned(impliedUp, 1, "%")}) spójny z FV Pro`, `Model Hetman FV Pro (12M) wskazuje ${fmt(fvPro, 2, " zł")} (różnica ${fmtSigned(diffVsFv, 1, "%")}). Cel mieści się w rozsądnym paśmie wyceny.`, 1);
        } else if (diffVsFv > 18) {
          addCheck("NACIĄGANE", "Cena docelowa", `Cel ${fmt(claimedTp, 2, " zł")} wyraźnie powyżej FV Pro (${fmt(fvPro, 2, " zł")})`, `Założony target jest o ${fmt(diffVsFv, 1, "%")} wyższy od 12-miesięcznej wyceny FV Pro Hetmana (scenariusz 3Y Bull: ${fmt(company.fv_3y_bull, 2, " zł")}). Wymaga bardzo agresywnych założeń.`, -1);
        } else {
          addCheck("UWAGA", "Cena docelowa", `Cel ${fmt(claimedTp, 2, " zł")} znacznie poniżej FV Pro (${fmt(fvPro, 2, " zł")})`, `Założony target leży o ${fmt(Math.abs(diffVsFv), 1, "%")} niżej niż wycena fundamentalna FV Pro (3Y Bear: ${fmt(company.fv_3y_bear, 2, " zł")}).`, 0);
        }
      }
    }

    // P/E
    const peM = low.match(/(?:c\/z|p\/e|\bpe\b)\s*(?:=|to|wynosi|ok\.?|poniżej|powyżej|<|>)?\s*(\d+(?:[.,]\d+)?)/);
    const claimedPe = parseNumFromMatch(peM);
    const realPe = toNum(company.pe, null);
    if (claimedPe !== null && realPe !== null) {
      const err = Math.abs(claimedPe - realPe) / Math.max(1, Math.abs(realPe));
      if (err <= 0.18) addCheck("POTWIERDZONE", "Liczba: C/Z", `Deklarowane C/Z ${fmt(claimedPe, 1)} zgodne z danymi (${fmt(realPe, 2, "x")})`, `Wartość podana w analizie odpowiada bieżącemu mnożnikowi TTM w bazie Hetmana.`, 1);
      else addCheck("FAŁSZ / NIEAKTUALNE", "Liczba: C/Z", `Rozbieżność C/Z: podano ${fmt(claimedPe, 1)}, realnie ${fmt(realPe, 2, "x")}`, `Różnica wynosi ${fmt(err * 100, 0, "%")} — autor prawdopodobnie korzysta ze starych wyników albo pomylił zysk skorygowany z raportowanym.`, -1);
    }

    // P/B
    const pbM = low.match(/(?:c\/wk|p\/b|\bpb\b)\s*(?:=|to|wynosi|ok\.?|poniżej|powyżej|<|>)?\s*(\d+(?:[.,]\d+)?)/);
    const claimedPb = parseNumFromMatch(pbM);
    const realPb = toNum(company.pb, null);
    if (claimedPb !== null && realPb !== null) {
      const err = Math.abs(claimedPb - realPb) / Math.max(0.2, Math.abs(realPb));
      if (err <= 0.18) addCheck("POTWIERDZONE", "Liczba: C/WK", `Deklarowane C/WK ${fmt(claimedPb, 2)} zgodne z bazą (${fmt(realPb, 2, "x")})`, `Mnożnik ceny do wartości księgowej jest aktualny.`, 1);
      else addCheck("FAŁSZ / NIEAKTUALNE", "Liczba: C/WK", `Rozbieżność C/WK: podano ${fmt(claimedPb, 2)}, realnie ${fmt(realPb, 2, "x")}`, `Dane w tekście odbiegają o ${fmt(err * 100, 0, "%")} od aktualnego bilansu.`, -1);
    }

    // Dividend yield
    const dyM = low.match(/(?:dywidend[aęy]|stopa\s+dywidendy|\bdy\b)\s*(?:=|to|wynosi|ok\.?|ponad|blisko)?\s*(\d+(?:[.,]\d+)?)\s*%/);
    const claimedDy = parseNumFromMatch(dyM);
    const realDy = toNum(company.div_yield_pct, null);
    if (claimedDy !== null && realDy !== null) {
      const diff = Math.abs(claimedDy - realDy);
      if (diff <= 1.5) addCheck("POTWIERDZONE", "Liczba: Dywidenda", `Stopa dywidendy ${fmt(claimedDy, 1, "%")} potwierdzona (baza: ${fmt(realDy, 1, "%")})`, `Payout z zysku: ${fmt(company.payout_pct, 0, "%")}, z FCF: ${fmt(company.payout_fcf_pct, 0, "%")}.`, 1);
      else addCheck("FAŁSZ / NIEAKTUALNE", "Liczba: Dywidenda", `Podano DY ${fmt(claimedDy, 1, "%")}, w bazie Hetmana ${fmt(realDy, 1, "%")}`, `Sprawdź czy autor nie cytuje zeszłorocznej wypłaty względem starego kursu (DPS TTM = ${fmt(company.dps, 2, " zł")}).`, -1);
    }

    // ROE
    const roeM = low.match(/\broe\b\s*(?:=|to|wynosi|ok\.?|ponad|powyżej|poniżej|<|>)?\s*(\d+(?:[.,]\d+)?)\s*%/);
    const claimedRoe = parseNumFromMatch(roeM);
    const realRoe = toNum(company.roe_pct, null);
    if (claimedRoe !== null && realRoe !== null) {
      const ok = /ponad|powyżej|>/.test(roeM[0]) ? realRoe >= claimedRoe - 1 : Math.abs(realRoe - claimedRoe) <= 4;
      addCheck(ok ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Liczba: ROE", `Teza o ROE ${fmt(claimedRoe, 1, "%")} vs realne ${fmt(realRoe, 1, "%")}`, ok ? `Rentowność kapitału własnego potwierdza argument autora.` : `Rzeczywiste ROE TTM wynosi ${fmt(realRoe, 1, "%")}.`, ok ? 1 : -1);
    }

    // RSI
    const rsiM = low.match(/\brsi\b(?:\s*\(?14\)?)?\s*(?:=|to|wynosi|ok\.?|poniżej|powyżej|<|>)?\s*(\d+(?:[.,]\d+)?)/);
    const claimedRsi = parseNumFromMatch(rsiM);
    const realRsi = toNum(company.rsi_14, null);
    if (claimedRsi !== null && realRsi !== null) {
      const ok = /poniżej|</.test(rsiM[0]) ? realRsi <= claimedRsi + 3 : /powyżej|>/.test(rsiM[0]) ? realRsi >= claimedRsi - 3 : Math.abs(realRsi - claimedRsi) <= 6;
      addCheck(ok ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Technika: RSI", `Teza o RSI (${fmt(claimedRsi, 0)}) vs aktualne RSI(14) = ${fmt(realRsi, 1)}`, ok ? `Aktualny odczyt oscylatora RSI(14) pokrywa się z opisem.` : `Bieżące RSI(14) to ${fmt(realRsi, 1)} — teza jest nieaktualna lub dotyczy innego interwału.`, ok ? 1 : -1);
    }

    // 3. Qualitative claims vs 5 Hetman Pillars (always evaluated!)
    // Pillar A: Valuation
    if (fvPro !== null && upPro !== null) {
      const fvAligns = (stance === "bull" && upPro >= 10) || (stance === "bear" && upPro <= -5) || stance === "neutral";
      const fvConflict = (stance === "bull" && upPro < -5) || (stance === "bear" && upPro > 20);
      addCheck(
        fvAligns ? "POTWIERDZONE" : fvConflict ? "SPRZECZNE" : "UWAGA",
        "Filar 1: Wycena FV Pro",
        `FV Pro 12M: ${fmt(fvPro, 2, " zł")} (${fmtSigned(upPro, 1, "%")}) · Rating: ${company.rating || "—"}`,
        fvConflict
          ? `Model fundamentalny Hetmana przeczy kierunkowi tej tezy — wycena wskazuje ${fmtSigned(upPro, 1, "%")} względem obecnego kursu (${fmt(spot, 2, " zł")}).`
          : `Strefa bezpieczeństwa MOS: ${fmt(company.mos_low, 2)} – ${fmt(company.mos_high, 2, " zł")}. Konsensus maklerski: ${fmt(company.target_price, 2, " zł")} (${company.analyst_count || 0} analit.).`,
        fvAligns ? 1 : fvConflict ? -1 : 0
      );
    }

    // Pillar B: Fundamental Quality
    const fScore = toNum(company.piotroski_f_score, null);
    const strongQual = (fScore !== null && fScore >= 6) || (realRoe !== null && realRoe >= 14);
    const weakQual = (fScore !== null && fScore <= 3) || (realRoe !== null && realRoe < 4);
    const qualOk = stance === "bull" ? !weakQual : stance === "bear" ? !strongQual : true;
    addCheck(
      qualOk ? (strongQual || weakQual ? "POTWIERDZONE" : "UWAGA") : "SPRZECZNE",
      "Filar 2: Jakość fundamentów",
      `Piotroski F-Score: ${fScore !== null ? `${fScore}/9` : "—"} · ROE: ${fmt(realRoe, 1, "%")} · Marża netto: ${fmt(company.net_margin_pct, 1, "%")}`,
      `Dynamika przychodów r/r: ${fmtSigned(company.rev_growth_yoy_pct, 1, "%")}, zysku netto r/r: ${fmtSigned(company.net_income_growth_yoy_pct, 1, "%")}.${!isFin ? ` ROIC: ${fmt(company.roic_pct, 1, "%")}.` : " (Tryb bankowy: oceniane przez ROE i C/WK)."}`,
      qualOk ? (strongQual ? 1 : 0) : -1
    );

    // Pillar C: Balance Sheet Safety
    if (isFin) {
      addCheck("UWAGA", "Filar 3: Bilans (Bank / Finanse)", `Instytucja finansowa — Altman Z i Dług netto/EBITDA nie mają zastosowania`, `Dla sektora finansowego kluczowe są C/WK (${fmt(company.pb, 2, "x")}), ROE (${fmt(realRoe, 1, "%")}) i marża netto (${fmt(company.net_margin_pct, 1, "%")}).`, 0);
    } else {
      const z = toNum(company.altman_z_score, null);
      const nd = toNum(company.net_debt_ebitda, null);
      const safeBal = (z === null || z >= 2.6) && (nd === null || nd <= 2.2);
      const riskyBal = (z !== null && z < 1.8) || (nd !== null && nd > 3.8);
      const balClaimSafe = /bez dług|zdrowy bilans|bezpieczn|gotówk/.test(low);
      const balStatus = balClaimSafe ? (safeBal ? "POTWIERDZONE" : "SPRZECZNE") : (riskyBal && stance === "bull" ? "UWAGA" : "POTWIERDZONE");
      addCheck(
        balStatus,
        "Filar 3: Bezpieczeństwo bilansu",
        `Altman Z-Score: ${fmt(z, 2)} · Dług netto / EBITDA: ${fmt(nd, 2, "x")}`,
        riskyBal ? `Podwyższone ryzyko bilansowe (Altman Z < 1.8 lub dźwignia > 3.8x) — teza bycza wymaga dodatkowej ostrożności.` : `Bilans nie wykazuje sygnałów stresu finansowego (Cash ratio: ${fmt(company.cash_ratio, 2)}).`,
        balStatus === "SPRZECZNE" ? -1 : riskyBal && stance === "bull" ? -0.5 : 0.5
      );
    }

    // Pillar D: Trend & Technicals
    const dist200 = toNum(company.dist_ema200_pct, null);
    const maRat = company.ma_rating || "—";
    const trendUp = dist200 !== null && dist200 > 0;
    const claimsUpTrend = /trend wzrost|hoss|wybici|silny trend/.test(low);
    const claimsDownTrend = /trend spadk|bess|załamani/.test(low);
    let techStatus = "UWAGA";
    let techDelta = 0;
    if (claimsUpTrend) { techStatus = trendUp ? "POTWIERDZONE" : "SPRZECZNE"; techDelta = trendUp ? 1 : -1; }
    else if (claimsDownTrend) { techStatus = !trendUp ? "POTWIERDZONE" : "SPRZECZNE"; techDelta = !trendUp ? 1 : -1; }
    else if ((stance === "bull" && trendUp) || (stance === "bear" && !trendUp)) { techStatus = "POTWIERDZONE"; techDelta = 1; }
    else if (stance !== "neutral") { techStatus = "UWAGA"; techDelta = -0.5; }

    addCheck(
      techStatus,
      "Filar 4: Trend i technika",
      `Dystans do EMA200: ${fmtSigned(dist200, 1, "%")} · Średnie: ${maRat} · RSI(14): ${fmt(realRsi, 1)}`,
      `Bramka techniczna Hetmana: ${company.tech_gate_status || "—"}. Zmiana 1M: ${fmtSigned(company.perf_1m_pct, 1, "%")}, 1R: ${fmtSigned(company.perf_1y_pct, 1, "%")}.`,
      techDelta
    );

    // Pillar E: 3Y Risk/Reward
    const rr = toNum(company.rr_3y, null);
    const cagr = toNum(company.cagr_3y_pct, null);
    const rrGood = rr !== null && rr >= 2.0 && cagr !== null && cagr >= 10;
    addCheck(
      rrGood ? "POTWIERDZONE" : (rr !== null && rr < 1.0 && stance === "bull" ? "SPRZECZNE" : "UWAGA"),
      "Filar 5: Asymetria 3Y (Risk/Reward)",
      `3Y CAGR: ${fmtSigned(cagr, 1, "%")} · Asymetria R:R: ${fmt(rr, 2, "x")}`,
      `Scenariusze 3Y Hetmana — Bear: ${fmt(company.fv_3y_bear, 2, " zł")} / Base: ${fmt(company.fv_3y_base, 2, " zł")} / Bull: ${fmt(company.fv_3y_bull, 2, " zł")}.`,
      rrGood && stance === "bull" ? 1 : (rr !== null && rr < 1.0 && stance === "bull" ? -1 : 0)
    );

    // Compute 0-100 credibility score
    const maxScore = checks.length;
    const rawSum = checks.reduce((s, c) => s + (c.scoreDelta > 0 ? 1 : c.scoreDelta < 0 ? 0 : 0.55), 0);
    const pct = Math.round((rawSum / Math.max(1, maxScore)) * 100);
    const fails = checks.filter((c) => /FAŁSZ|SPRZECZ|NACIĄG/.test(c.status)).length;

    let verdictTitle, verdictCls;
    if (pct >= 72 && fails === 0) { verdictTitle = "TEZA POTWIERDZONA PRZEZ DANE HETMANA"; verdictCls = "hpp-verdict-pass"; }
    else if (pct >= 48 && fails <= 1) { verdictTitle = "CZĘŚCIOWO ZGODNA — WYMAGA WERYFIKACJI"; verdictCls = "hpp-verdict-warn"; }
    else { verdictTitle = "TEZA NACIĄGANA LUB SPRZECZNA Z DANYMI"; verdictCls = "hpp-verdict-fail"; }

    return { company, stance, pct, verdictTitle, verdictCls, checks, fails };
  }

  async function renderFactCheckerView() {
    await ensureBundles();
    const host = document.getElementById("hetman-factcheck-panel");
    if (!host) return;
    const companies = (state.stocksBundle?.companies || []).slice().sort((a, b) => String(a.ticker).localeCompare(String(b.ticker)));
    if (!state.fcTicker && state.currentCompany?.ticker) state.fcTicker = state.currentCompany.ticker;

    const rep = state.fcLastReport;
    const statusBadge = (st) => {
      if (st === "POTWIERDZONE") return "hpp-pill-pos";
      if (/FAŁSZ|SPRZECZ|NACIĄG/.test(st)) return "hpp-pill-neg";
      return "hpp-pill-gold";
    };

    host.innerHTML = `
      <div class="hpp-fc-wrap">
        <div class="hpp-fc-hero">
          <div>
            <h2>Hetman Fact-Checker — Audytor cudzych analiz GPW</h2>
            <div class="hpp-muted">Wklej post z X, rekomendację albo tezę z forum. Deterministyczny silnik (0 zł, bez halucynacji AI) wyciąga liczby i zderza je z twardymi danymi fundamentalnymi i technicznymi Hetmana.</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${FC_EXAMPLES.map((ex, i) => `<button type="button" class="hpp-btn-ghost" data-fc-ex="${i}">${esc(ex.label)}</button>`).join("")}
          </div>
        </div>

        <div class="hpp-card">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;color:#8b97aa;">
              <span>Spółka GPW (opcjonalnie — wykrywa też automatycznie z tekstu)</span>
              <select id="hpp-fc-ticker" class="hpp-select" style="min-width:240px;">
                <option value="">Auto-wykryj spółkę z treści...</option>
                ${companies.map((c) => `<option value="${esc(c.ticker)}" ${state.fcTicker === c.ticker ? "selected" : ""}>${esc(c.ticker)} — ${esc(c.name)}</option>`).join("")}
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;color:#8b97aa;">
              <span>Kierunek tezy</span>
              <select id="hpp-fc-stance" class="hpp-select">
                <option value="auto" ${state.fcStance === "auto" ? "selected" : ""}>Auto-wykryj z tekstu</option>
                <option value="bull" ${state.fcStance === "bull" ? "selected" : ""}>Bycza (Kupuj / Tanie / Wzrost)</option>
                <option value="bear" ${state.fcStance === "bear" ? "selected" : ""}>Niedźwiedzia (Sprzedaj / Drogie / Spadek)</option>
              </select>
            </label>
          </div>
          <textarea id="hpp-fc-input" class="hpp-fc-textarea" placeholder="Wklej tu treść analizy technicznej lub fundamentalnej (np. 'PKN ma C/Z 7, dywidendę 8%, silny trend wzrostowy, cel 150 zł')...">${esc(state.fcText)}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="hpp-muted">Weryfikuje m.in.: <code>cena docelowa</code>, <code>C/Z</code>, <code>C/WK</code>, <code>dywidenda %</code>, <code>ROE</code>, <code>RSI</code>, <code>FV Pro</code>, <code>Piotroski</code>, <code>Altman Z</code>, <code>EMA200</code>.</span>
            <button type="button" id="hpp-fc-run" class="hpp-btn-gold">Zweryfikuj wg danych Hetmana &rarr;</button>
          </div>
        </div>

        ${rep ? `
          <div class="hpp-verdict-banner ${rep.verdictCls}">
            <div>
              <div class="hpp-fv-kicker" style="margin-bottom:4px;">Werdykt Hetmana · ${esc(rep.company.ticker)} (${esc(rep.company.name)}) · Wykryta teza: ${rep.stance === "bull" ? "BYCZA (LONG)" : rep.stance === "bear" ? "NIEDŹWIEDZIA (SHORT)" : "NEUTRALNA"}</div>
              <h3 style="margin:0 0 4px;font-size:16px;color:#fff;">${esc(rep.verdictTitle)}</h3>
              <div class="hpp-muted" style="color:#cbd5e1;">Przeanalizowano ${rep.checks.length} kryteriów (sprzeczności / nieścisłości: <strong>${rep.fails}</strong>). Kurs: <strong>${fmt(rep.company.price, 2, " zł")}</strong> · FV Pro: <strong>${fmt(rep.company.fv_pro_12m, 2, " zł")}</strong>.</div>
            </div>
            <div style="display:flex;align-items:center;gap:14px;">
              <div style="text-align:right;">
                <div class="hpp-muted">Zgodność z faktami</div>
                <div class="hpp-score-ring ${rep.pct >= 72 ? "hpp-pos" : rep.pct >= 48 ? "hpp-gold" : "hpp-neg"}">${rep.pct}%</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;">
                <button type="button" id="hpp-fc-copy" class="hpp-btn-ghost">Kopiuj raport (X / Discord)</button>
                <button type="button" id="hpp-fc-goto-card" class="hpp-btn-ghost">Otwórz Kartę ${esc(rep.company.ticker)} &rarr;</button>
              </div>
            </div>
          </div>

          <div class="hpp-card">
            <div class="hpp-card-head">
              <h4 class="hpp-card-title">Szczegółowa tabela weryfikacji (Fakty vs Teza)</h4>
              <a class="hpp-link-btn" href="report.html?ticker=${encodeURIComponent(rep.company.ticker)}" target="_blank" rel="noopener">Pełny raport Equity Research &nearr;</a>
            </div>
            <div class="hpp-check-list">
              ${rep.checks.map((ck) => `
                <div class="hpp-check-item">
                  <div><span class="hpp-pill ${statusBadge(ck.status)}">${esc(ck.status)}</span></div>
                  <div>
                    <div style="font-weight:700;color:#f8fafc;margin-bottom:2px;">[${esc(ck.area)}] ${esc(ck.title)}</div>
                    <div style="color:#a8b3c4;">${esc(ck.detailText)}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    `;

    host.querySelectorAll("[data-fc-ex]").forEach((btn) => btn.addEventListener("click", () => {
      const ex = FC_EXAMPLES[Number(btn.dataset.fcEx)];
      if (!ex) return;
      state.fcTicker = ex.ticker;
      state.fcText = ex.text;
      state.fcStance = "auto";
      runFactCheckNow();
    }));

    document.getElementById("hpp-fc-ticker")?.addEventListener("change", (e) => { state.fcTicker = e.target.value; });
    document.getElementById("hpp-fc-stance")?.addEventListener("change", (e) => { state.fcStance = e.target.value; });
    document.getElementById("hpp-fc-input")?.addEventListener("input", (e) => { state.fcText = e.target.value; });
    document.getElementById("hpp-fc-run")?.addEventListener("click", runFactCheckNow);

    document.getElementById("hpp-fc-goto-card")?.addEventListener("click", () => {
      if (rep?.company?.ticker && typeof window.__hetmanOpenCompany === "function") {
        hideFactCheckerTab();
        window.__hetmanOpenCompany(rep.company.ticker);
      }
    });

    document.getElementById("hpp-fc-copy")?.addEventListener("click", async (ev) => {
      if (!rep) return;
      const lines = [
        `HETMAN FACT-CHECK: ${rep.company.ticker} (${rep.company.name}) — Zgodność: ${rep.pct}%`,
        `Werdykt: ${rep.verdictTitle}`,
        `Kurs: ${fmt(rep.company.price, 2, " zł")} | FV Pro (12M): ${fmt(rep.company.fv_pro_12m, 2, " zł")} (${fmtSigned(rep.company.upside_pro_pct, 1, "%")}) | Rating: ${rep.company.rating || "—"}`,
        ...rep.checks.map((c) => `• [${c.status}] ${c.title}`),
      ];
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        ev.target.textContent = "Skopiowano!";
        setTimeout(() => { ev.target.textContent = "Kopiuj raport (X / Discord)"; }, 1600);
      } catch {}
    });
  }

  async function runFactCheckNow() {
    await ensureBundles();
    const companies = state.stocksBundle?.companies || [];
    let tk = state.fcTicker;
    if (!tk) tk = detectTickerFromText(state.fcText, companies);
    const comp = companies.find((c) => c.ticker === tk);
    if (!comp) {
      alert("Wybierz spółkę z listy albo wpisz jej ticker (np. PKN, XTB, PKO) w treści analizy.");
      return;
    }
    state.fcTicker = comp.ticker;
    const detail = await loadCompanyDetail(comp.ticker);
    state.fcLastReport = evaluateFactCheck(comp, detail, state.fcText, state.fcStance);
    renderFactCheckerView();
  }

  // Tab management for Fact-Checker
  function openFactCheckerTab(prefillTicker = "") {
    const fcTab = document.querySelector('.cmd-tab[data-tab="factcheck"]');
    const fcPanel = document.getElementById("hetman-factcheck-panel");
    if (!fcPanel) return;

    document.querySelectorAll(".cmd-tabs .cmd-tab").forEach((t) => {
      const isFc = t === fcTab;
      t.classList.toggle("is-active", isFc);
      t.setAttribute("aria-selected", String(isFc));
    });

    const parent = fcPanel.parentElement;
    if (parent) {
      Array.from(parent.children).forEach((el) => {
        if (el === fcPanel) el.hidden = false;
        else if (el.tagName === "SECTION" || el.classList.contains("stocks-section")) {
          el.dataset.hppWasHidden = el.hidden ? "1" : "0";
          el.style.display = "none";
        }
      });
    }
    if (prefillTicker) {
      state.fcTicker = prefillTicker;
      if (!state.fcText) {
        const comp = (state.stocksBundle?.companies || []).find((c) => c.ticker === prefillTicker);
        if (comp) {
          state.fcText = `${comp.ticker} wygląda ciekawie fundamentalnie — sprawdź wycenę FV Pro, bezpieczeństwo bilansu i trend techniczny.`;
        }
      }
    }
    renderFactCheckerView();
  }

  function hideFactCheckerTab() {
    const fcTab = document.querySelector('.cmd-tab[data-tab="factcheck"]');
    const fcPanel = document.getElementById("hetman-factcheck-panel");
    if (!fcPanel) return;
    fcTab?.classList.remove("is-active");
    fcTab?.setAttribute("aria-selected", "false");
    fcPanel.hidden = true;
    const parent = fcPanel.parentElement;
    if (parent) {
      Array.from(parent.children).forEach((el) => {
        if (el !== fcPanel && el.style.display === "none") el.style.display = "";
      });
    }
  }

  function setupFactCheckerTab() {
    const fcTab = document.querySelector('.cmd-tab[data-tab="factcheck"]');
    if (!fcTab) return;
    fcTab.addEventListener("click", (ev) => {
      ev.stopImmediatePropagation();
      openFactCheckerTab();
    }, true);

    document.querySelectorAll('.cmd-tabs .cmd-tab:not([data-tab="factcheck"])').forEach((t) => {
      t.addEventListener("click", () => hideFactCheckerTab(), true);
    });
  }

  // =========================================================================
  // INIT & HOOKS
  // =========================================================================
  window.addEventListener("hetman:company-rendered", (ev) => {
    const { company, detail } = ev.detail || {};
    if (!company) return;
    state.currentCompany = company;
    state.currentDetail = detail;
    renderFvProHeader(company, detail);
    renderTechnicalProPanel(company, detail);
    renderDividendsAndReports(company, detail);
  });

  window.addEventListener("resize", () => {
    if (state.heatmapChart && !document.getElementById("stocks-heatmap-panel")?.hidden) {
      try { state.heatmapChart.resize(); } catch {}
    }
  });

  function init() {
    setupHeatmapToggle();
    setupFactCheckerTab();
    ensureBundles();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
