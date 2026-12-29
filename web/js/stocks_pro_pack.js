/**
 * HETMAN PRO PACK v2
 * - Belka "Wartość godziwa Hetman (12M)" pod nagłówkiem (nie psuje grida Ulubione/Portfel)
 * - Auto-resize dla #company-technical-gauge
 * - Heatmapa GPW & ETF (ECharts Treemap)
 * - Średnie kroczące + Pivot Points
 * - Tabela dywidend + Raporty okresowe
 * - Hetman Fact-Checker (Editorial UI + Cel cenowy + Detektor Red Flags z danych i insiderów)
 */
(function () {
  "use strict";

  const state = {
    stocksBundle: null,
    etfBundle: null,
    corpBundle: null,
    currentCompany: null,
    currentDetail: null,
    heatmapChart: null,
    hmMarket: "gpw",
    hmMetric: "perf_1d_pct",
    hmSize: "mcap_mln",
    hmIndex: "ALL",
    pivotMethod: "standard",
    pivotTf: "daily",
    fcTicker: "",
    fcStance: "auto",
    fcTarget: "",
    fcText: "",
    fcLastReport: null,
  };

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
    if (/DYSKONTO|KUP|BUY|AKUMUL|SILN/.test(s)) return "hpp-pill-pos";
    if (/PREMIA|SPRZED|SELL|REDUK|UNIK|AUDYT|DISTRESS/.test(s)) return "hpp-pill-neg";
    if (/PASM|TRZYM|HOLD|NEUTR|OBSERW/.test(s)) return "hpp-pill-gold";
    return "hpp-pill-muted";
  }
  function isBankOrFin(company, detail) {
    if (detail?.payload?.is_financial) return true;
    return /bank|ubezpiecz|finans/i.test(String(company?.sector_16 || detail?.payload?.sector_16 || company?.name || ""));
  }

  async function ensureBundles() {
    if (!state.stocksBundle) {
      try { const r = await fetch("data/stocks_bundle.json", { cache: "no-store" }); if (r.ok) state.stocksBundle = await r.json(); } catch {}
    }
    if (!state.etfBundle) {
      try { const r = await fetch("data/etf_bundle.json", { cache: "no-store" }); if (r.ok) state.etfBundle = await r.json(); } catch {}
    }
    if (!state.corpBundle) {
      try { const r = await fetch("data/corporate_bundle.json", { cache: "no-store" }); if (r.ok) state.corpBundle = await r.json(); } catch {}
    }
  }

  async function loadCompanyDetail(ticker) {
    const tk = String(ticker || "").toUpperCase();
    if (state.currentDetail && String(state.currentDetail.ticker || "").toUpperCase() === tk) return state.currentDetail;
    try { const r = await fetch(`data/stocks/${tk}.json`, { cache: "no-store" }); if (r.ok) return await r.json(); } catch {}
    return null;
  }

  // =========================================================================
  // 1. BELKA "WARTOŚĆ GODZIWA HETMAN (12M)" POD .stocks-company-head
  // =========================================================================
  function renderFvProHeader(company, detail) {
    const headEl = document.querySelector(".stocks-company-head");
    if (!headEl || !company) return;

    // Usun ewentualny stary element wewnatrz .stocks-company-head
    const oldInside = headEl.querySelector("#hetman-fv-pro-card");
    if (oldInside) oldInside.remove();

    let host = document.getElementById("hetman-fv-pro-card");
    if (!host) {
      host = document.createElement("div");
      host.id = "hetman-fv-pro-card";
      host.className = "hpp-fv-strip";
      headEl.insertAdjacentElement("afterend", host);
    }

    const fvPro = toNum(company.fv_pro_12m, toNum(detail?.payload?.fv_pro?.fv_pro_12m_ex_div, null));
    const upPro = toNum(company.upside_pro_pct, null);
    const rating = company.rating || detail?.payload?.rating || "BRAK";
    const mosL = toNum(company.mos_low, null);
    const mosH = toNum(company.mos_high, null);
    const cagr3y = toNum(company.cagr_3y_pct, null);
    const rr3y = toNum(company.rr_3y, null);
    const gate = company.tech_gate_status || "—";
    const gateCls = /PASS|OK|POZYT/i.test(gate) ? "hpp-pill-pos" : /FAIL|NEGAT/i.test(gate) ? "hpp-pill-neg" : "hpp-pill-muted";
    const upCls = upPro === null ? "" : upPro >= 0 ? "hpp-pos" : "hpp-neg";

    const ratingUp = String(rating || "").toUpperCase();
    const isSpecialMode = ratingUp === "DISTRESS" || ratingUp === "PIPELINE" || ratingUp === "AUDYT" || ratingUp === "BRAK DANYCH" || fvPro === null;
    const topAuditNote = (detail?.payload?.audit_flags || []).find((f) => /v9\.0|niewiarygod|koncesj|Gaming|Biotech|DISTRESS/i.test(f)) || "";
    const headlineTxt = ratingUp === "PIPELINE"
      ? "MODEL PROJEKTOWY (rNPV)"
      : ratingUp === "DISTRESS"
        ? "BRAK WYCENY (DISTRESS)"
        : ratingUp === "AUDYT"
          ? "WYMAGA AUDYTU"
          : (fvPro !== null ? fmt(fvPro, 2, " zł") : "BRAK WYCENY");
    const subUpsideHtml = isSpecialMode
      ? (ratingUp === "AUDYT" && fvPro !== null ? `<span class="hpp-muted" style="font-size:11px;">(surowy odczyt: ${fmt(fvPro, 2, " zł")})</span>` : "")
      : `<span class="hpp-fv-upside ${upCls}">${upPro !== null ? fmtSigned(upPro, 1, "%") : ""}</span>`;

    host.innerHTML = `
      <div class="hpp-fv-main">
        <span class="hpp-fv-kicker">Wartość godziwa Hetman (12M) · v9.0</span>
        <div class="hpp-fv-row">
          <span class="hpp-fv-price" style="${isSpecialMode ? "font-size:16px;color:#e2c285;" : ""}">${headlineTxt}</span>
          ${subUpsideHtml}
        </div>
        <div class="hpp-fv-badges">
          <span class="hpp-pill ${ratingClass(rating)}">Rating: ${esc(rating)}</span>
          <span class="hpp-pill ${gateCls}">Tech Gate: ${esc(gate)}</span>
        </div>
      </div>
      <div class="hpp-fv-meta">
        <div>Strefa MoS: <strong>${mosL !== null && mosH !== null ? `${fmt(mosL, 2)} – ${fmt(mosH, 2)} zł` : "—"}</strong></div>
        <div>Horyzont 3Y: <strong class="${cagr3y !== null && cagr3y >= 10 ? "hpp-pos" : ""}">${cagr3y !== null ? `${fmtSigned(cagr3y, 1, "%")} CAGR` : "—"}</strong> · Omega/R:R <strong>${rr3y !== null ? fmt(rr3y, 2, "x") : "—"}</strong></div>
        <div>${isSpecialMode && topAuditNote ? `<span class="hpp-gold">${esc(topAuditNote.slice(0, 125))}</span>` : `Wycena bazowa (STD): <strong>${fmt(company.fv_std_12m, 2, " zł")}</strong> (${fmtSigned(company.upside_std_pct, 1, "%")})`}</div>
        <div>Konsensus maklerski: <strong>${fmt(company.target_price, 2, " zł")}</strong>${company.analyst_count ? ` (${company.analyst_count} analit.)` : ""}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <button type="button" class="hpp-fc-quickbtn" id="hpp-open-fc-company">Audyt / Fact-Check ${esc(company.ticker)} &rarr;</button>
        <button type="button" class="hpp-fc-quickbtn" id="hpp-export-x-company" style="border-color:#c9a86a;">Karta PNG na X &nearr;</button>
      </div>
    `;

    document.getElementById("hpp-open-fc-company")?.addEventListener("click", () => openFactCheckerTab(company.ticker));
    document.getElementById("hpp-export-x-company")?.addEventListener("click", () => window.HetmanXCard?.exportCompany(company, detail));
  }

  // Pilnuj poprawnego rozmiaru zegara technicznego po zmianie zakładki
  function setupGaugeResizeGuard() {
    const gaugeEl = document.getElementById("company-technical-gauge");
    if (!gaugeEl || !window.ResizeObserver) return;
    const ro = new ResizeObserver(() => {
      if (gaugeEl.offsetWidth > 40 && window.echarts) {
        const inst = window.echarts.getInstanceByDom(gaugeEl);
        if (inst) {
          try { inst.resize(); } catch {}
        }
      }
    });
    ro.observe(gaugeEl);
  }

  // =========================================================================
  // 2. HEATMAPA RYNKU GPW I ETF-ÓW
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
    if (t > 0) return `rgb(${Math.round(28 - t * 20)}, ${Math.round(92 + t * 88)}, ${Math.round(78 + t * 42)})`;
    const at = -t;
    return `rgb(${Math.round(115 + at * 95)}, ${Math.round(38 - at * 18)}, ${Math.round(44 - at * 18)})`;
  }

  function metricLabel(m) {
    return {
      perf_1d_pct: "Zmiana 1D",
      perf_1w_pct: "Zmiana 1T",
      perf_1m_pct: "Zmiana 1M",
      perf_1y_pct: "Zmiana 1R",
      upside_pro_pct: "Potencjał (Wartość godziwa 12M)",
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
            <select id="hpp-hm-index" class="hpp-select">
              <option value="ALL" ${state.hmIndex === "ALL" ? "selected" : ""}>Wszystkie indeksy (GPW)</option>
              <option value="WIG20" ${state.hmIndex === "WIG20" ? "selected" : ""}>WIG20</option>
              <option value="mWIG40" ${state.hmIndex === "mWIG40" ? "selected" : ""}>mWIG40</option>
              <option value="sWIG80" ${state.hmIndex === "sWIG80" ? "selected" : ""}>sWIG80</option>
            </select>
          ` : ""}
          <select id="hpp-hm-metric" class="hpp-select">
            <option value="perf_1d_pct" ${state.hmMetric === "perf_1d_pct" ? "selected" : ""}>Kolor: Zmiana 1D (%)</option>
            <option value="perf_1w_pct" ${state.hmMetric === "perf_1w_pct" ? "selected" : ""}>Kolor: Zmiana 1T (%)</option>
            <option value="perf_1m_pct" ${state.hmMetric === "perf_1m_pct" ? "selected" : ""}>Kolor: Zmiana 1M (%)</option>
            <option value="perf_1y_pct" ${state.hmMetric === "perf_1y_pct" ? "selected" : ""}>Kolor: Zmiana 1R (%)</option>
            ${state.hmMarket === "gpw" ? `<option value="upside_pro_pct" ${state.hmMetric === "upside_pro_pct" ? "selected" : ""}>Kolor: Potencjał wyceny 12M (%)</option>` : ""}
            <option value="rsi_14" ${state.hmMetric === "rsi_14" ? "selected" : ""}>Kolor: RSI (14)</option>
          </select>
          <select id="hpp-hm-size" class="hpp-select">
            ${state.hmMarket === "gpw" ? `<option value="mcap_mln" ${state.hmSize === "mcap_mln" ? "selected" : ""}>Rozmiar: Kapitalizacja (MCap)</option>` : ""}
            <option value="avg_turnover_20d" ${state.hmSize === "avg_turnover_20d" ? "selected" : ""}>Rozmiar: Obrót 20D</option>
            <option value="equal" ${state.hmSize === "equal" ? "selected" : ""}>Rozmiar: Równe kafelki</option>
          </select>
        </div>
        <span class="hpp-muted">Kliknij kafelek spółki, aby otworzyć jej Kartę</span>
      </div>
      <div id="hpp-hm-canvas" class="hpp-hm-canvas"></div>
      <div class="hpp-hm-legend">
        <span>Spadek / Drogie</span><span class="hpp-hm-grad"></span><span>Wzrost / Potencjał</span>
        <span id="hpp-hm-count" style="margin-left:auto;"></span>
      </div>
    `;
    panel.querySelectorAll("[data-hm-market]").forEach((btn) => btn.addEventListener("click", () => {
      state.hmMarket = btn.dataset.hmMarket;
      if (state.hmMarket === "etf" && state.hmMetric === "upside_pro_pct") state.hmMetric = "perf_1d_pct";
      if (state.hmMarket === "etf" && state.hmSize === "mcap_mln") state.hmSize = "avg_turnover_20d";
      renderHeatmapPanel();
    }));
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
        const mv = toNum(c[state.hmMetric], state.hmMetric === "perf_1d_pct" ? toNum(c.change_1d_pct, 0) : null);
        const sz = state.hmSize === "equal" ? 1 : Math.max(10, toNum(c[state.hmSize], 10));
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push({ name: c.ticker, value: [sz, mv], meta: c, itemStyle: { color: heatColor(mv, state.hmMetric), borderColor: "#090c11", borderWidth: 1.5 } });
        count += 1;
      }
    } else {
      for (const e of state.etfBundle?.etfs || []) {
        const sec = e.asset_class || e.exposure_region || "ETF";
        const mv = toNum(e[state.hmMetric], 0);
        const sz = state.hmSize === "equal" ? 1 : Math.max(1000, toNum(e.avg_turnover_20d, 10000));
        if (!groups.has(sec)) groups.set(sec, []);
        groups.get(sec).push({ name: e.ticker, value: [sz, mv], meta: e, isEtf: true, itemStyle: { color: heatColor(mv, state.hmMetric), borderColor: "#090c11", borderWidth: 1.5 } });
        count += 1;
      }
    }

    const treeData = Array.from(groups.entries()).map(([sec, children]) => ({ name: sec, children }));
    const cntEl = document.getElementById("hpp-hm-count");
    if (cntEl) cntEl.textContent = `Wyświetlono: ${count} instrumentów w ${treeData.length} sektorach`;

    if (state.heatmapChart) { try { state.heatmapChart.dispose(); } catch {} }
    const chart = window.echarts.init(dom, null, { renderer: "canvas" });
    state.heatmapChart = chart;
    const curMetric = state.hmMetric;

    chart.setOption({
      backgroundColor: "#07090d",
      tooltip: {
        backgroundColor: "#0c0f15",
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
            return `<div style="min-width:190px"><div style="font-weight:700;color:#e2c285">${esc(m.ticker)} · ${esc(m.name)}</div>
              <div style="color:#94a3b8;font-size:11px;margin-bottom:5px">${esc(m.asset_class || "")} · TER ${fmt(m.ter_pct, 2, "%")}</div>
              <div>Kurs: <strong>${fmt(m.price, 2)} ${esc(m.currency || "")}</strong> · ${esc(metricLabel(curMetric))}: <strong>${mvStr}</strong></div></div>`;
          }
          return `<div style="min-width:210px"><div style="font-weight:700;color:#e2c285">${esc(m.ticker)} · ${esc(m.name)}</div>
            <div style="color:#94a3b8;font-size:11px;margin-bottom:5px">${esc(m.sector_16 || "")} · ${esc(m.index_group || "GPW")}</div>
            <div>Kurs: <strong>${fmt(m.price, 2, " zł")}</strong> · ${esc(metricLabel(curMetric))}: <strong>${mvStr}</strong></div>
            <div>Wartość godziwa 12M: <strong>${fmt(m.fv_pro_12m, 2, " zł")}</strong> (${fmtSigned(m.upside_pro_pct, 1, "%")}) · ${esc(m.rating || "—")}</div>
            <div>MCap: ${fmt(m.mcap_mln, 0, " mln")} · C/Z: ${fmt(m.pe, 1, "x")} · DY: ${fmt(m.div_yield_pct, 1, "%")}</div></div>`;
        },
      },
      series: [{
        type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, width: "100%", height: "100%",
        upperLabel: { show: true, height: 22, color: "#cbd5e1", backgroundColor: "#111620", fontSize: 11, fontWeight: 700, padding: [2, 6] },
        itemStyle: { borderColor: "#090c11", borderWidth: 2, gapWidth: 2 },
        levels: [{ itemStyle: { borderColor: "#07090d", borderWidth: 3, gapWidth: 3 } }, { itemStyle: { borderColor: "#18202e", borderWidth: 2, gapWidth: 1 }, upperLabel: { show: true } }],
        label: {
          show: true,
          formatter(p) {
            const mv = p.data?.value?.[1];
            const txt = mv === null || mv === undefined ? "—" : (curMetric === "rsi_14" ? `RSI ${mv.toFixed(0)}` : `${mv > 0 ? "+" : ""}${mv.toFixed(1)}%`);
            return `{tk|${p.name}}\n{vl|${txt}}`;
          },
          rich: { tk: { fontSize: 12, fontWeight: 700, color: "#fff", lineHeight: 16 }, vl: { fontSize: 10.5, fontWeight: 600, color: "rgba(255,255,255,0.88)", lineHeight: 14 } },
        },
        data: treeData,
      }],
    });

    chart.on("click", (params) => {
      const d = params?.data;
      if (!d?.meta) return;
      if (d.isEtf) window.location.href = `charts.html?ticker=${encodeURIComponent(d.meta.ticker)}`;
      else if (typeof window.__hetmanOpenCompany === "function") window.__hetmanOpenCompany(d.meta.ticker);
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
  // 3. ŚREDNIE KROCZĄCE + PIVOT POINTS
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
        d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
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
      return { R3: C + (R * 1.1) / 4, R2: C + (R * 1.1) / 6, R1: C + (R * 1.1) / 12, PP: P, S1: C - (R * 1.1) / 12, S2: C - (R * 1.1) / 6, S3: C - (R * 1.1) / 4 };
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
      host.innerHTML = `<div class="hpp-card"><div class="hpp-muted">Brak historii OHLCV do policzenia średnich i Pivot Points.</div></div>`;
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
      return { p, sVal, eVal, sSig: evalSig(sVal), eSig: evalSig(eVal) };
    });

    const totalMa = Math.max(1, buyCnt + sellCnt + neuCnt);
    const consensus = buyCnt >= totalMa * 0.75 ? ["SILNE KUPUJ", "hpp-pill-pos"]
      : buyCnt > sellCnt ? ["KUPUJ", "hpp-pill-pos"]
      : sellCnt >= totalMa * 0.75 ? ["SILNE SPRZEDAJ", "hpp-pill-neg"]
      : sellCnt > buyCnt ? ["SPRZEDAJ", "hpp-pill-neg"] : ["NEUTRALNIE", "hpp-pill-gold"];

    const pivOhlc = aggregateOhlcForPivot(history, state.pivotTf);
    const piv = calcPivots(pivOhlc, state.pivotMethod);
    const pivLevels = piv ? [
      { k: "R3", label: "Opór 3 (R3)", v: piv.R3 }, { k: "R2", label: "Opór 2 (R2)", v: piv.R2 }, { k: "R1", label: "Opór 1 (R1)", v: piv.R1 },
      { k: "PP", label: "Pivot (PP)", v: piv.PP },
      { k: "S1", label: "Wsparcie 1 (S1)", v: piv.S1 }, { k: "S2", label: "Wsparcie 2 (S2)", v: piv.S2 }, { k: "S3", label: "Wsparcie 3 (S3)", v: piv.S3 },
    ] : [];

    let spotIns = false;
    const pivRows = [];
    for (const lv of pivLevels) {
      if (!spotIns && spot >= lv.v) { pivRows.push({ k: "SPOT", label: `Kurs aktualny (${company.ticker})`, v: spot, isSpot: true }); spotIns = true; }
      pivRows.push(lv);
    }
    if (!spotIns && pivLevels.length) pivRows.push({ k: "SPOT", label: `Kurs aktualny (${company.ticker})`, v: spot, isSpot: true });

    host.innerHTML = `
      <section class="hpp-card">
        <div class="hpp-card-head">
          <div><h4 class="hpp-card-title">Średnie kroczące — Sygnały (${esc(company.ticker)})</h4>
            <div class="hpp-muted">Kupuj: <strong class="hpp-pos">${buyCnt}</strong> · Neutral: <strong>${neuCnt}</strong> · Sprzedaj: <strong class="hpp-neg">${sellCnt}</strong></div></div>
          <span class="hpp-pill ${consensus[1]}">${consensus[0]}</span>
        </div>
        <div class="hpp-meter-bar">
          <div class="hpp-meter-buy" style="width:${(buyCnt / totalMa) * 100}%"></div>
          <div class="hpp-meter-neu" style="width:${(neuCnt / totalMa) * 100}%"></div>
          <div class="hpp-meter-sell" style="width:${(sellCnt / totalMa) * 100}%"></div>
        </div>
        <div class="hpp-table-wrap"><table class="hpp-table">
          <thead><tr><th>Okres</th><th>SMA</th><th>Sygnał SMA</th><th>EMA</th><th>Sygnał EMA</th></tr></thead>
          <tbody>${maRows.map((r) => `<tr><td><strong>MA ${r.p}</strong></td><td>${fmt(r.sVal, 2)}</td><td><span class="hpp-pill ${r.sSig.cls}">${r.sSig.txt}</span></td><td>${fmt(r.eVal, 2)}</td><td><span class="hpp-pill ${r.eSig.cls}">${r.eSig.txt}</span></td></tr>`).join("")}</tbody>
        </table></div>
      </section>
      <section class="hpp-card">
        <div class="hpp-card-head">
          <div><h4 class="hpp-card-title">Pivot Points (Punkty zwrotne)</h4>
            <div class="hpp-muted">${esc(pivOhlc?.label || "")} · H: ${fmt(pivOhlc?.high, 2)} · L: ${fmt(pivOhlc?.low, 2)} · C: ${fmt(pivOhlc?.close, 2)}</div></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <div class="hpp-seg">${[["standard", "Classic"], ["fibonacci", "Fib"], ["camarilla", "Camarilla"], ["woodie", "Woodie"]].map(([id, lbl]) => `<button type="button" data-piv-method="${id}" class="${state.pivotMethod === id ? "is-active" : ""}">${lbl}</button>`).join("")}</div>
            <div class="hpp-seg">${[["daily", "1D"], ["weekly", "1W"], ["monthly", "1M"]].map(([id, lbl]) => `<button type="button" data-piv-tf="${id}" class="${state.pivotTf === id ? "is-active" : ""}">${lbl}</button>`).join("")}</div>
          </div>
        </div>
        <div class="hpp-table-wrap"><table class="hpp-table">
          <thead><tr><th>Poziom</th><th>Opis</th><th>Cena (PLN)</th><th>Dystans</th></tr></thead>
          <tbody>${pivRows.map((r) => {
            const dist = spot > 0 ? ((r.v - spot) / spot) * 100 : 0;
            return `<tr class="${r.isSpot ? "is-spot" : ""}"><td><strong>${r.k}</strong></td><td>${esc(r.label)}</td><td><strong>${fmt(r.v, 2, " zł")}</strong></td><td class="${r.isSpot ? "" : r.v > spot ? "hpp-pos" : "hpp-neg"}">${r.isSpot ? "BIEŻĄCY KURS" : fmtSigned(dist, 2, "%")}</td></tr>`;
          }).join("")}</tbody>
        </table></div>
      </section>
    `;
    host.querySelectorAll("[data-piv-method]").forEach((b) => b.addEventListener("click", () => { state.pivotMethod = b.dataset.pivMethod; renderTechnicalProPanel(company, detail); }));
    host.querySelectorAll("[data-piv-tf]").forEach((b) => b.addEventListener("click", () => { state.pivotTf = b.dataset.pivTf; renderTechnicalProPanel(company, detail); }));
  }

  // =========================================================================
  // 4. TABELA DYWIDEND + RAPORTY OKRESOWE (TRYB BANKOWY vs KORPORACYJNY)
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

    const isFin = isBankOrFin(company, detail);
    const fp = detail?.fundamentals_pit || {};
    const fy = Array.isArray(fp.fy) ? [...fp.fy].reverse() : [];
    const qs = Array.isArray(fp.quarters) ? [...fp.quarters].reverse().slice(0, 8) : [];
    const spot = toNum(company.price, null);
    const paidYears = fy.filter((r) => toNum(r.dps, 0) > 0).length;

    const divRowsHtml = fy.length ? fy.slice(0, 8).map((r) => {
      const dps = toNum(r.dps, null);
      const eps = toNum(r.eps, null);
      const payout = dps !== null && eps && eps > 0 ? (dps / eps) * 100 : null;
      const dyAtSpot = dps !== null && spot > 0 ? (dps / spot) * 100 : null;
      const st = dps === null ? '<span class="hpp-muted">—</span>' : dps > 0 ? '<span class="hpp-pill hpp-pill-pos">Wypłacona</span>' : '<span class="hpp-pill hpp-pill-muted">Brak</span>';
      return `<tr><td><strong>${esc(r.period_label || "—")}</strong></td><td><strong>${dps !== null ? fmt(dps, 2, " zł") : "—"}</strong></td><td>${fmt(eps, 2, " zł")}</td><td>${payout !== null ? fmt(payout, 0, "%") : "—"}</td><td class="hpp-pos">${dyAtSpot !== null && dps > 0 ? fmt(dyAtSpot, 1, "%") : "—"}</td><td>${st}</td></tr>`;
    }).join("") : `<tr><td colspan="6" class="hpp-muted">Brak historii rocznej DPS.</td></tr>`;

    const repRowsHtml = qs.length ? qs.map((q) => {
      const rev = toNum(q.revenue, null);
      const ebit = toNum(q.ebit, null);
      const ebitda = toNum(q.ebitda, null);
      const net = toNum(q.net_income, null);
      const eq = toNum(q.equity, null);
      const roeQ = toNum(q.roe_pct, (eq && eq > 1 && net !== null) ? ((net * 4) / eq) * 100 : null);
      const mNet = rev && rev > 1 && net !== null ? (net / rev) * 100 : null;
      const mEbit = !isFin && rev && rev > 1 && ebit !== null ? (ebit / rev) * 100 : null;
      return `<tr>
        <td><strong>${esc(q.period_label || "—")}</strong><div class="hpp-muted" style="font-size:10px">${esc(String(q.filing_date || "").slice(0, 10))}</div></td>
        <td>${fmt(rev, 1)}</td>
        <td>${isFin ? fmt(roeQ, 1, "%") : fmt(ebitda, 1)}</td>
        <td class="${net !== null ? (net >= 0 ? "hpp-pos" : "hpp-neg") : ""}"><strong>${fmt(net, 1)}</strong></td>
        <td>${isFin ? fmt(mNet, 1, "%") : `${fmt(mEbit, 1, "%")} / ${fmt(mNet, 1, "%")}`}</td>
        <td><a class="hpp-link-btn" href="report.html?ticker=${encodeURIComponent(company.ticker)}" target="_blank" rel="noopener">Raport &nearr;</a></td>
      </tr>`;
    }).join("") : `<tr><td colspan="6" class="hpp-muted">Brak danych kwartalnych.</td></tr>`;

    host.innerHTML = `
      <section class="hpp-card">
        <div class="hpp-card-head">
          <div><h4 class="hpp-card-title">Tabela dywidend (${esc(company.ticker)})</h4><div class="hpp-muted">Historia roczna PIT oraz pokrycie wypłat</div></div>
          <span class="hpp-pill ${toNum(company.div_yield_pct, 0) >= 4 ? "hpp-pill-pos" : "hpp-pill-muted"}">DY: ${fmt(company.div_yield_pct, 2, "%")}</span>
        </div>
        <div class="hpp-kpi-row">
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">DPS (TTM)</div><div class="hpp-kpi-val">${fmt(company.dps, 2, " zł")}</div></div>
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">Payout</div><div class="hpp-kpi-val">${fmt(company.payout_pct, 0, "%")}</div><div class="hpp-kpi-sub">FCF: ${fmt(company.payout_fcf_pct, 0, "%")}</div></div>
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">Prognoza 3Y</div><div class="hpp-kpi-val hpp-pos">${fmt(company.div_3y_cum, 2, " zł")}</div></div>
          <div class="hpp-kpi"><div class="hpp-kpi-lbl">Regularność</div><div class="hpp-kpi-val">${paidYears}/${fy.length || 0}</div></div>
        </div>
        <div class="hpp-table-wrap"><table class="hpp-table">
          <thead><tr><th>Rok</th><th>DPS</th><th>EPS</th><th>Payout</th><th>DY (dziś)</th><th>Status</th></tr></thead>
          <tbody>${divRowsHtml}</tbody>
        </table></div>
      </section>
      <section class="hpp-card">
        <div class="hpp-card-head">
          <div>
            <h4 class="hpp-card-title">Raporty okresowe i marże (${isFin ? "Tryb bankowy / finansowy" : "mln PLN"})</h4>
            <div class="hpp-muted">${isFin ? "Instytucje finansowe nie raportują EBIT/EBITDA — prezentowane są przychody bankowe, ROE i marża netto" : "Przychody, EBITDA, Zysk netto oraz Marża EBIT / Netto (ostatnie 8 kwartałów)"}</div>
          </div>
          <a class="hpp-link-btn" href="report.html?ticker=${encodeURIComponent(company.ticker)}" target="_blank" rel="noopener">Pełny raport &nearr;</a>
        </div>
        <div class="hpp-table-wrap"><table class="hpp-table">
          <thead><tr><th>Okres</th><th>Przychody</th><th>${isFin ? "ROE (ann.)" : "EBITDA"}</th><th>Zysk netto</th><th>${isFin ? "Marża netto" : "Marża EBIT / Netto"}</th><th>Raport</th></tr></thead>
          <tbody>${repRowsHtml}</tbody>
        </table></div>
      </section>
    `;
  }

  // =========================================================================
  // 5. HETMAN FACT-CHECKER — EDITORIAL DESIGN + RED FLAGS DETECTOR
  // =========================================================================
  const FC_EXAMPLES = [
    { label: "Bycza teza: PKN", ticker: "PKN", target: "150", text: "PKN Orlen ma niskie C/Z 7, dywidendę 8% i mocne fundamenty. Cel 150 zł w 12 miesięcy, kupuj!" },
    { label: "Wybicie: XTB", ticker: "XTB", target: "", text: "XTB ma ROE ponad 30%, bezpieczny bilans bez długu i RSI poniżej 30. Idealny moment pod odbicie." },
    { label: "Niedźwiedzia: PKO", ticker: "PKO", target: "40", text: "PKO BP jest drogie przy C/WK 2.5, bańka na bankach pęka — sprzedaj zanim spadnie na 40 zł." },
  ];

  function detectTickerFromText(text, companies) {
    if (!text || !companies?.length) return "";
    const dm = text.match(/\$([A-Z0-9]{2,5})\b/);
    if (dm && companies.find((c) => c.ticker === dm[1])) return dm[1];
    const low = text.toLowerCase();
    for (const c of companies) {
      const nm = String(c.name || "").toLowerCase().replace(/\bs\.a\.?\b|\bspółka akcyjna\b/g, "").trim();
      if (nm.length >= 4 && low.includes(nm)) return c.ticker;
      const w0 = nm.split(/\s+/)[0];
      if (w0 && w0.length >= 5 && low.includes(w0)) return c.ticker;
    }
    const toks = new Set(text.match(/\b[A-Z0-9]{3}\b/g) || []);
    for (const c of companies) if (toks.has(c.ticker)) return c.ticker;
    return "";
  }
  function parseNumM(m) {
    if (!m || !m[1]) return null;
    const n = Number(String(m[1]).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  function evaluateFactCheck(company, detail, text, forcedStance, explicitTarget) {
    const low = String(text || "").toLowerCase();
    const isFin = isBankOrFin(company, detail);
    const checks = [];
    const redFlags = [];
    const addCheck = (status, area, title, detailText, scoreDelta) => checks.push({ status, area, title, detailText, scoreDelta });

    const bullHits = (low.match(/kupuj|tani[aeo]?|niedowartościow|okazj|wzrost|hoss|wybici|long|potencjał|mocn|świetn|atrakcyjn|akumul|bycz/g) || []).length;
    const bearHits = (low.match(/sprzedaj|drogi[ae]?|przewartościow|bańk|spadek|spadk|bess|krach|short|słab|bankru|katastrof|niedźwied|reduk/g) || []).length;
    const stance = forcedStance !== "auto" ? forcedStance : (bullHits >= bearHits ? (bullHits > 0 ? "bull" : "neutral") : "bear");

    const spot = toNum(company.price, null);
    const fvPro = toNum(company.fv_pro_12m, null);
    const upPro = toNum(company.upside_pro_pct, null);
    const realPe = toNum(company.pe, null);
    const realPb = toNum(company.pb, null);
    const realDy = toNum(company.div_yield_pct, null);
    const realRoe = toNum(company.roe_pct, null);
    const realRsi = toNum(company.rsi_14, null);

    // Target price (z pola albo z tekstu)
    const tpM = low.match(/(?:cel|target|wycena|cena\s+docelowa|tp|dojdzie\s+do|pójdzie\s+na|wzrośnie\s+do|spadnie\s+na|spadnie\s+do|kierunek)\s*(?:to|na|w\s+okolice|ok\.?|~|:|=)?\s*(\d+(?:[.,]\d+)?)\s*(?:zł|pln)?/);
    const claimedTp = toNum(String(explicitTarget || "").replace(",", "."), parseNumM(tpM));
    if (claimedTp !== null && spot !== null && fvPro !== null) {
      const impUp = ((claimedTp - spot) / spot) * 100;
      const diffVsFv = ((claimedTp - fvPro) / fvPro) * 100;
      if (Math.abs(diffVsFv) <= 18) addCheck("POTWIERDZONE", "Cena docelowa", `Cel ${fmt(claimedTp, 2, " zł")} (${fmtSigned(impUp, 1, "%")}) spójny z wyceną Hetmana`, `Wartość godziwa Hetman (12M) wynosi ${fmt(fvPro, 2, " zł")} (różnica ${fmtSigned(diffVsFv, 1, "%")}).`, 1);
      else if (diffVsFv > 18) addCheck("NACIĄGANE", "Cena docelowa", `Cel ${fmt(claimedTp, 2, " zł")} jest o ${fmt(diffVsFv, 1, "%")} powyżej wyceny 12M (${fmt(fvPro, 2, " zł")})`, `Wymaga wyraźnie agresywniejszych założeń niż model Hetmana (scenariusz 3Y Bull: ${fmt(company.fv_3y_bull, 2, " zł")}).`, -1);
      else addCheck("UWAGA", "Cena docelowa", `Cel ${fmt(claimedTp, 2, " zł")} jest o ${fmt(Math.abs(diffVsFv), 1, "%")} niżej niż wycena 12M (${fmt(fvPro, 2, " zł")})`, `Scenariusz 3Y Bear modelu: ${fmt(company.fv_3y_bear, 2, " zł")}.`, 0);
    }

    const peM = low.match(/(?:c\/z|p\/e|\bpe\b)\s*(?:=|to|wynosi|ok\.?|poniżej|powyżej|<|>)?\s*(\d+(?:[.,]\d+)?)/);
    const cPe = parseNumM(peM);
    if (cPe !== null && realPe !== null) {
      const err = Math.abs(cPe - realPe) / Math.max(1, Math.abs(realPe));
      addCheck(err <= 0.18 ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Mnożnik C/Z", `Podano C/Z ${fmt(cPe, 1)} vs baza ${fmt(realPe, 2, "x")}`, err <= 0.18 ? "Wartość zgodna z aktualnym TTM." : `Rozbieżność ${fmt(err * 100, 0, "%")} — prawdopodobnie nieaktualny wynik lub skorygowany zysk.`, err <= 0.18 ? 1 : -1);
    }

    const pbM = low.match(/(?:c\/wk|p\/b|\bpb\b)\s*(?:=|to|wynosi|ok\.?|poniżej|powyżej|<|>)?\s*(\d+(?:[.,]\d+)?)/);
    const cPb = parseNumM(pbM);
    if (cPb !== null && realPb !== null) {
      const err = Math.abs(cPb - realPb) / Math.max(0.2, Math.abs(realPb));
      addCheck(err <= 0.18 ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Mnożnik C/WK", `Podano C/WK ${fmt(cPb, 2)} vs baza ${fmt(realPb, 2, "x")}`, err <= 0.18 ? "Wartość zgodna z bieżącym bilansem." : `Rozbieżność ${fmt(err * 100, 0, "%")} względem ksiąg.`, err <= 0.18 ? 1 : -1);
    }

    const dyM = low.match(/(?:dywidend[aęy]|stopa\s+dywidendy|\bdy\b)\s*(?:=|to|wynosi|ok\.?|ponad|blisko)?\s*(\d+(?:[.,]\d+)?)\s*%/);
    const cDy = parseNumM(dyM);
    if (cDy !== null && realDy !== null) {
      const ok = Math.abs(cDy - realDy) <= 1.5;
      addCheck(ok ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Dywidenda", `Podano DY ${fmt(cDy, 1, "%")} vs baza ${fmt(realDy, 1, "%")}`, `DPS TTM: ${fmt(company.dps, 2, " zł")}, Payout z zysku: ${fmt(company.payout_pct, 0, "%")}.`, ok ? 1 : -1);
    }

    const roeM = low.match(/\broe\b\s*(?:=|to|wynosi|ok\.?|ponad|powyżej|poniżej|<|>)?\s*(\d+(?:[.,]\d+)?)\s*%/);
    const cRoe = parseNumM(roeM);
    if (cRoe !== null && realRoe !== null) {
      const ok = /ponad|powyżej|>/.test(roeM[0]) ? realRoe >= cRoe - 1 : Math.abs(realRoe - cRoe) <= 4;
      addCheck(ok ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Rentowność ROE", `Teza ROE ${fmt(cRoe, 1, "%")} vs realne ${fmt(realRoe, 1, "%")}`, ok ? "Rentowność kapitału własnego potwierdza argument." : `Rzeczywiste ROE TTM wynosi ${fmt(realRoe, 1, "%")}.`, ok ? 1 : -1);
    }

    const rsiM = low.match(/\brsi\b(?:\s*\(?14\)?)?\s*(?:=|to|wynosi|ok\.?|poniżej|powyżej|<|>)?\s*(\d+(?:[.,]\d+)?)/);
    const cRsi = parseNumM(rsiM);
    if (cRsi !== null && realRsi !== null) {
      const ok = /poniżej|</.test(rsiM[0]) ? realRsi <= cRsi + 3 : /powyżej|>/.test(rsiM[0]) ? realRsi >= cRsi - 3 : Math.abs(realRsi - cRsi) <= 6;
      addCheck(ok ? "POTWIERDZONE" : "FAŁSZ / NIEAKTUALNE", "Technika: RSI", `Teza RSI ${fmt(cRsi, 0)} vs bieżące RSI(14) = ${fmt(realRsi, 1)}`, ok ? "Odczyt oscylatora zgodny z opisem." : "Wartość nieaktualna albo z innego interwału.", ok ? 1 : -1);
    }

    // 5 Filarów Hetmana
    if (fvPro !== null && upPro !== null) {
      const fvAligns = (stance === "bull" && upPro >= 10) || (stance === "bear" && upPro <= -5) || stance === "neutral";
      const fvConflict = (stance === "bull" && upPro < -5) || (stance === "bear" && upPro > 20);
      addCheck(fvAligns ? "POTWIERDZONE" : fvConflict ? "SPRZECZNE" : "UWAGA", "Filar 1: Wycena 12M", `Wartość godziwa Hetman (12M): ${fmt(fvPro, 2, " zł")} (${fmtSigned(upPro, 1, "%")}) · Rating: ${company.rating || "—"}`, `Strefa MoS: ${fmt(company.mos_low, 2)} – ${fmt(company.mos_high, 2, " zł")}. Konsensus maklerski: ${fmt(company.target_price, 2, " zł")}.`, fvAligns ? 1 : fvConflict ? -1 : 0);
    }

    const fScore = toNum(company.piotroski_f_score, null);
    const strongQ = (fScore !== null && fScore >= 6) || (realRoe !== null && realRoe >= 14);
    const weakQ = (fScore !== null && fScore <= 3) || (realRoe !== null && realRoe < 4);
    const qualOk = stance === "bull" ? !weakQ : stance === "bear" ? !strongQ : true;
    addCheck(qualOk ? (strongQ || weakQ ? "POTWIERDZONE" : "UWAGA") : "SPRZECZNE", "Filar 2: Jakość", `Piotroski: ${fScore !== null ? `${fScore}/9` : "—"} · ROE: ${fmt(realRoe, 1, "%")} · Marża netto: ${fmt(company.net_margin_pct, 1, "%")}`, `Przychody r/r: ${fmtSigned(company.rev_growth_yoy_pct, 1, "%")}, Zysk netto r/r: ${fmtSigned(company.net_income_growth_yoy_pct, 1, "%")}.${isFin ? " (Sektor finansowy)" : ` ROIC: ${fmt(company.roic_pct, 1, "%")}.`}`, qualOk ? (strongQ ? 1 : 0) : -1);

    if (isFin) {
      addCheck("UWAGA", "Filar 3: Bilans (Finanse)", `Instytucja finansowa — Altman Z i Dług/EBITDA nie obowiązują`, `Kluczowe metryki: C/WK ${fmt(company.pb, 2, "x")}, ROE ${fmt(realRoe, 1, "%")}, Marża netto ${fmt(company.net_margin_pct, 1, "%")}.`, 0);
    } else {
      const z = toNum(company.altman_z_score, null);
      const nd = toNum(company.net_debt_ebitda, null);
      const risky = (z !== null && z < 1.8) || (nd !== null && nd > 3.5);
      addCheck(risky && stance === "bull" ? "UWAGA" : "POTWIERDZONE", "Filar 3: Bilans", `Altman Z: ${fmt(z, 2)} · Dług netto / EBITDA: ${fmt(nd, 2, "x")}`, risky ? "Podwyższona dźwignia lub strefa stresu Altmana." : `Bezpieczna struktura bilansu (Cash ratio: ${fmt(company.cash_ratio, 2)}).`, risky && stance === "bull" ? -0.5 : 0.5);
    }

    const dist200 = toNum(company.dist_ema200_pct, null);
    const trendUp = dist200 !== null && dist200 > 0;
    const techOk = (stance === "bull" && trendUp) || (stance === "bear" && !trendUp);
    addCheck(techOk ? "POTWIERDZONE" : "UWAGA", "Filar 4: Trend", `Dystans do EMA200: ${fmtSigned(dist200, 1, "%")} · Średnie: ${company.ma_rating || "—"} · RSI(14): ${fmt(realRsi, 1)}`, `Bramka techniczna: ${company.tech_gate_status || "—"}. Zmiana 1M: ${fmtSigned(company.perf_1m_pct, 1, "%")}, 1R: ${fmtSigned(company.perf_1y_pct, 1, "%")}.`, techOk ? 1 : -0.5);

    const rr = toNum(company.rr_3y, null);
    const cagr = toNum(company.cagr_3y_pct, null);
    addCheck(rr !== null && rr >= 2 && cagr >= 10 ? "POTWIERDZONE" : (rr !== null && rr < 1 && stance === "bull" ? "SPRZECZNE" : "UWAGA"), "Filar 5: Asymetria 3Y", `3Y CAGR: ${fmtSigned(cagr, 1, "%")} · Omega / R:R: ${fmt(rr, 2, "x")}`, `Scenariusze 3Y — Bear: ${fmt(company.fv_3y_bear, 2, " zł")} / Base: ${fmt(company.fv_3y_base, 2, " zł")} / Bull: ${fmt(company.fv_3y_bull, 2, " zł")}.`, rr >= 2 && stance === "bull" ? 1 : (rr < 1 && stance === "bull" ? -1 : 0));

    // DETEKTOR "CZEGO AUTOR NIE POWIEDZIAŁ" (RED FLAGS)
    if (!isFin && toNum(company.fcf_ttm_mln, 0) < 0) redFlags.push(`Ujemne wolne przepływy pieniężne (FCF TTM = ${fmt(company.fcf_ttm_mln, 1, " mln zł")}) — zysk księgowy nie zamienia się w gotówkę.`);
    if (toNum(company.rev_growth_yoy_pct, 0) < -3) redFlags.push(`Spadające przychody r/r (${fmtSigned(company.rev_growth_yoy_pct, 1, "%")}) — biznes się kurczy.`);
    if (toNum(company.net_income_growth_yoy_pct, 0) < -15) redFlags.push(`Mocny spadek zysku netto r/r (${fmtSigned(company.net_income_growth_yoy_pct, 1, "%")}).`);
    if (!isFin && toNum(company.net_debt_ebitda, 0) > 3.5) redFlags.push(`Wysokie zadłużenie: Dług netto / EBITDA = ${fmt(company.net_debt_ebitda, 2, "x")}.`);
    if (toNum(company.payout_pct, 0) > 105) redFlags.push(`Dywidenda nie ma pokrycia w zysku (Payout = ${fmt(company.payout_pct, 0, "%")}).`);
    if (realRsi !== null && realRsi >= 72 && stance === "bull") redFlags.push(`Silne wykupienie techniczne: RSI(14) = ${fmt(realRsi, 1)} — podwyższone ryzyko korekty po wejściu.`);
    if (String(company.rating || "").toUpperCase() === "AUDYT") redFlags.push(`Flaga AUDYT w modelu Hetmana — wycena fundamentalna mocno odbiega od rynkowej (wymaga analizy jakościowej wzrostu/zdarzeń jednorazowych).`);
    const insList = state.corpBundle?.insiders_by_ticker?.[company.ticker] || [];
    const insSells = insList.filter((x) => x.side === "SELL");
    if (insSells.length && stance === "bull") redFlags.push(`Wykryto sprzedaż akcji przez insiderów (MAR art. 19): ${insSells.length} zgłoszeń (ostatnie: ${insSells[0].date || "niedawno"}).`);

    const rawSum = checks.reduce((s, c) => s + (c.scoreDelta > 0 ? 1 : c.scoreDelta < 0 ? 0 : 0.55), 0);
    const pct = Math.round((rawSum / Math.max(1, checks.length)) * 100);
    const fails = checks.filter((c) => /FAŁSZ|SPRZECZ|NACIĄG/.test(c.status)).length;
    const verdictTitle = pct >= 72 && fails === 0 ? "TEZA POTWIERDZONA PRZEZ DANE HETMANA" : pct >= 48 && fails <= 1 ? "CZĘŚCIOWO ZGODNA — WYMAGA WERYFIKACJI" : "TEZA NACIĄGANA LUB SPRZECZNA Z DANYMI";
    const verdictCls = pct >= 72 && fails === 0 ? "hpp-verdict-pass" : pct >= 48 && fails <= 1 ? "hpp-verdict-warn" : "hpp-verdict-fail";

    return { company, stance, pct, verdictTitle, verdictCls, checks, fails, redFlags };
  }

  async function renderFactCheckerView() {
    await ensureBundles();
    const host = document.getElementById("hetman-factcheck-panel");
    if (!host) return;
    const companies = (state.stocksBundle?.companies || []).slice().sort((a, b) => String(a.ticker).localeCompare(String(b.ticker)));
    if (!state.fcTicker && state.currentCompany?.ticker) state.fcTicker = state.currentCompany.ticker;

    const rep = state.fcLastReport;
    const stCls = (st) => st === "POTWIERDZONE" ? "hpp-pill-pos" : /FAŁSZ|SPRZECZ|NACIĄG/.test(st) ? "hpp-pill-neg" : "hpp-pill-gold";

    host.innerHTML = `
      <div class="hpp-fc-wrap">
        <header class="hpp-fc-masthead">
          <div>
            <div class="hpp-fc-eyebrow">HETMAN RESEARCH AUDIT // WERYFIKATOR TEZ INWESTYCYJNYCH</div>
            <h2 class="hpp-fc-title">Audyt cudzych analiz i rekomendacji GPW</h2>
            <div class="hpp-muted">Wklej post z X, rekomendację albo podaj sam cel cenowy z filmu na YouTube. Deterministyczny silnik konfrontuje tezę z bazą fundamentalną, techniczną i rejestrem insiderów MAR.</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${FC_EXAMPLES.map((ex, i) => `<button type="button" class="hpp-btn-ghost" data-fc-ex="${i}">${esc(ex.label)}</button>`).join("")}
          </div>
        </header>

        <div class="hpp-fc-desk">
          <section class="hpp-card">
            <div class="hpp-card-head"><h4 class="hpp-card-title">Treść analizy do audytu</h4><span class="hpp-muted">Obsługuje liczby: cel, C/Z, C/WK, DY%, ROE, RSI</span></div>
            <textarea id="hpp-fc-input" class="hpp-fc-textarea" placeholder="Wklej treść analizy lub wpisz krótko główną tezę (np. 'PKN jest tani przy C/Z 7, cel 150 zł')...">${esc(state.fcText)}</textarea>
            <div style="display:flex;justify-content:flex-end;">
              <button type="button" id="hpp-fc-run" class="hpp-btn-gold">Uruchom audyt danych &rarr;</button>
            </div>
          </section>

          <aside class="hpp-card">
            <div class="hpp-card-head"><h4 class="hpp-card-title">Parametry tezy (szybki tryb)</h4></div>
            <label style="display:flex;flex-direction:column;gap:5px;font-size:11px;color:#8b97aa;text-transform:uppercase;letter-spacing:0.05em;">
              <span>Spółka GPW</span>
              <select id="hpp-fc-ticker" class="hpp-select">
                <option value="">Auto-wykryj z treści...</option>
                ${companies.map((c) => `<option value="${esc(c.ticker)}" ${state.fcTicker === c.ticker ? "selected" : ""}>${esc(c.ticker)} — ${esc(c.name)}</option>`).join("")}
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:5px;font-size:11px;color:#8b97aa;text-transform:uppercase;letter-spacing:0.05em;">
              <span>Kierunek tezy autora</span>
              <select id="hpp-fc-stance" class="hpp-select">
                <option value="auto" ${state.fcStance === "auto" ? "selected" : ""}>Auto-wykryj z tekstu</option>
                <option value="bull" ${state.fcStance === "bull" ? "selected" : ""}>Bycza (Kupuj / Tanie / Wzrost)</option>
                <option value="bear" ${state.fcStance === "bear" ? "selected" : ""}>Niedźwiedzia (Sprzedaj / Drogie / Spadek)</option>
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:5px;font-size:11px;color:#8b97aa;text-transform:uppercase;letter-spacing:0.05em;">
              <span>Cel cenowy autora (PLN, opcjonalnie)</span>
              <input id="hpp-fc-target" class="hpp-input" type="text" inputmode="decimal" placeholder="np. 150.00" value="${esc(state.fcTarget)}" />
            </label>
          </aside>
        </div>

        ${rep ? `
          <div class="hpp-verdict-banner ${rep.verdictCls}">
            <div>
              <div class="hpp-fv-kicker" style="margin-bottom:5px;">WERDYKT AUDYTU · ${esc(rep.company.ticker)} (${esc(rep.company.name)}) · TEZA: ${rep.stance === "bull" ? "BYCZA" : rep.stance === "bear" ? "NIEDŹWIEDZIA" : "NEUTRALNA"}</div>
              <h3 style="margin:0 0 5px;font-family:Georgia,serif;font-size:20px;font-weight:400;color:#fff;">${esc(rep.verdictTitle)}</h3>
              <div class="hpp-muted" style="color:#cbd5e1;">Kryteria: ${rep.checks.length} · Sprzeczności: <strong>${rep.fails}</strong> · Kurs: <strong>${fmt(rep.company.price, 2, " zł")}</strong> · Wartość godziwa Hetman (12M): <strong>${fmt(rep.company.fv_pro_12m, 2, " zł")}</strong></div>
            </div>
            <div style="display:flex;align-items:center;gap:16px;">
              <div style="text-align:right;">
                <div class="hpp-muted" style="text-transform:uppercase;font-size:10px;letter-spacing:0.08em;">Zgodność</div>
                <div class="hpp-score-ring ${rep.pct >= 72 ? "hpp-pos" : rep.pct >= 48 ? "hpp-gold" : "hpp-neg"}">${rep.pct}%</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;">
                <button type="button" id="hpp-fc-xcard" class="hpp-btn-gold" style="padding:6px 11px;">Karta PNG na X</button>
                <button type="button" id="hpp-fc-copy" class="hpp-btn-ghost">Kopiuj raport tekstowy</button>
                <button type="button" id="hpp-fc-goto-card" class="hpp-btn-ghost">Karta ${esc(rep.company.ticker)} &rarr;</button>
              </div>
            </div>
          </div>

          ${rep.redFlags.length ? `
            <div class="hpp-redflags">
              <h4>Czego autor nie powiedział — Wykryte ryzyka (Red Flags: ${rep.redFlags.length})</h4>
              <ul>${rep.redFlags.map((rf) => `<li>${esc(rf)}</li>`).join("")}</ul>
            </div>
          ` : ""}

          <div class="hpp-card">
            <div class="hpp-card-head">
              <h4 class="hpp-card-title">Matryca weryfikacji (Fakty z bazy Hetmana vs Teza)</h4>
              <a class="hpp-link-btn" href="report.html?ticker=${encodeURIComponent(rep.company.ticker)}" target="_blank" rel="noopener">Pełny raport Equity Research &nearr;</a>
            </div>
            <div class="hpp-check-list">
              ${rep.checks.map((ck) => `
                <div class="hpp-check-item">
                  <div><span class="hpp-pill ${stCls(ck.status)}">${esc(ck.status)}</span></div>
                  <div>
                    <div style="font-weight:700;color:#f8fafc;margin-bottom:2px;">[${esc(ck.area)}] ${esc(ck.title)}</div>
                    <div style="color:#9aa6b8;">${esc(ck.detailText)}</div>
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
      state.fcTicker = ex.ticker; state.fcTarget = ex.target; state.fcText = ex.text; state.fcStance = "auto";
      runFactCheckNow();
    }));
    document.getElementById("hpp-fc-ticker")?.addEventListener("change", (e) => { state.fcTicker = e.target.value; });
    document.getElementById("hpp-fc-stance")?.addEventListener("change", (e) => { state.fcStance = e.target.value; });
    document.getElementById("hpp-fc-target")?.addEventListener("input", (e) => { state.fcTarget = e.target.value; });
    document.getElementById("hpp-fc-input")?.addEventListener("input", (e) => { state.fcText = e.target.value; });
    document.getElementById("hpp-fc-run")?.addEventListener("click", runFactCheckNow);
    document.getElementById("hpp-fc-xcard")?.addEventListener("click", () => { if (rep) window.HetmanXCard?.exportFactCheck(rep); });
    document.getElementById("hpp-fc-goto-card")?.addEventListener("click", () => {
      if (rep?.company?.ticker && typeof window.__hetmanOpenCompany === "function") { hideFactCheckerTab(); window.__hetmanOpenCompany(rep.company.ticker); }
    });
    document.getElementById("hpp-fc-copy")?.addEventListener("click", async (ev) => {
      if (!rep) return;
      const lines = [
        `HETMAN AUDYT: ${rep.company.ticker} (${rep.company.name}) — Zgodność: ${rep.pct}%`,
        `Werdykt: ${rep.verdictTitle}`,
        `Kurs: ${fmt(rep.company.price, 2, " zł")} | Wartość godziwa (12M): ${fmt(rep.company.fv_pro_12m, 2, " zł")} (${fmtSigned(rep.company.upside_pro_pct, 1, "%")}) | Rating: ${rep.company.rating || "—"}`,
        ...rep.checks.map((c) => `• [${c.status}] ${c.title}`),
        ...(rep.redFlags.length ? ["Red Flags:", ...rep.redFlags.map((rf) => `! ${rf}`)] : []),
      ];
      try { await navigator.clipboard.writeText(lines.join("\n")); ev.target.textContent = "Skopiowano!"; setTimeout(() => { ev.target.textContent = "Kopiuj raport tekstowy"; }, 1600); } catch {}
    });
  }

  async function runFactCheckNow() {
    await ensureBundles();
    const companies = state.stocksBundle?.companies || [];
    let tk = state.fcTicker || detectTickerFromText(state.fcText, companies);
    const comp = companies.find((c) => c.ticker === tk);
    if (!comp) { alert("Wybierz spółkę z listy albo wpisz jej ticker (np. PKN, XTB, PKO) w treści analizy."); return; }
    state.fcTicker = comp.ticker;
    const detail = await loadCompanyDetail(comp.ticker);
    state.fcLastReport = evaluateFactCheck(comp, detail, state.fcText, state.fcStance, state.fcTarget);
    renderFactCheckerView();
  }

  function openFactCheckerTab(prefillTicker = "") {
    const fcTab = document.querySelector('.cmd-tab[data-tab="factcheck"]');
    const fcPanel = document.getElementById("hetman-factcheck-panel");
    if (!fcPanel) return;
    document.querySelectorAll(".cmd-tabs .cmd-tab").forEach((t) => {
      const active = t === fcTab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
    });
    const parent = fcPanel.parentElement;
    if (parent) {
      Array.from(parent.children).forEach((el) => {
        if (el === fcPanel) { el.hidden = false; el.style.display = ""; }
        else if (el.tagName === "SECTION" || el.classList.contains("stocks-section")) el.style.display = "none";
      });
    }
    if (prefillTicker) {
      state.fcTicker = prefillTicker;
      if (!state.fcText) state.fcText = `${prefillTicker} wygląda atrakcyjnie fundamentalnie i technicznie — sprawdź wycenę 12M, bilans i trend.`;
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
        if (el !== fcPanel && el.id !== "hetman-signals-panel" && el.style.display === "none") el.style.display = "";
      });
    }
  }

  function setupFactCheckerTab() {
    const fcTab = document.querySelector('.cmd-tab[data-tab="factcheck"]');
    if (!fcTab) return;
    fcTab.addEventListener("click", (ev) => { ev.stopImmediatePropagation(); openFactCheckerTab(); }, true);
    document.querySelectorAll('.cmd-tabs .cmd-tab:not([data-tab="factcheck"])').forEach((t) => t.addEventListener("click", () => hideFactCheckerTab(), true));
  }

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
    setupGaugeResizeGuard();
    ensureBundles();
    if (new URLSearchParams(location.search).get("tab") === "factcheck") {
      setTimeout(() => openFactCheckerTab(), 120);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
