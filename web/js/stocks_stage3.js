/**
 * HETMAN STAGE 3 v2 — EOD Signals, Insider Trading (MAR), ESPI/EBI, "Kiedy sprawozdania?" & Corporate Governance
 */
(function () {
  "use strict";

  const state = {
    eod: null,
    corp: null,
    earnings: null,
    subtab: "eod",       // "eod" | "insiders" | "espi" | "earnings"
    eodSide: "ALL",
    eodCat: "ALL",
    eodSearch: "",
    insSide: "ALL",
    insSearch: "",
    espiSys: "ALL",
    espiSearch: "",
    earnSearch: "",
  };

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }
  function fmt(v, d = 2, suf = "") {
    const n = Number(v);
    if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return "—";
    return `${n.toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d })}${suf}`;
  }
  function fmtSigned(v, d = 1, suf = "%") {
    const n = Number(v);
    if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return "—";
    return `${n > 0 ? "+" : ""}${fmt(n, d, suf)}`;
  }

  async function ensureData() {
    if (!state.eod) { try { const r = await fetch("data/eod_signals_bundle.json", { cache: "no-store" }); if (r.ok) state.eod = await r.json(); } catch {} }
    if (!state.corp) { try { const r = await fetch("data/corporate_bundle.json", { cache: "no-store" }); if (r.ok) state.corp = await r.json(); } catch {} }
    if (!state.earnings) { try { const r = await fetch("data/earnings_calendar.json", { cache: "no-store" }); if (r.ok) state.earnings = await r.json(); } catch {} }
  }

  function jumpToCompany(ticker) {
    if (!ticker) return;
    hideSignalsTab();
    const fcPanel = document.getElementById("hetman-factcheck-panel");
    if (fcPanel) fcPanel.hidden = true;
    if (typeof window.__hetmanOpenCompany === "function") window.__hetmanOpenCompany(ticker);
  }

  async function renderSignalsTab() {
    await ensureData();
    const host = document.getElementById("hetman-signals-panel");
    if (!host) return;

    const eodSum = state.eod?.summary || { total_signals: 0, buy_signals: 0, sell_signals: 0, stocks_scanned: 0 };
    const corpSum = state.corp?.summary || { insiders_count: 0, espi_count: 0, companies_with_governance: 0 };
    const earnSum = state.earnings?.summary || { upcoming_count: 0, recent_count: 0 };

    let contentHtml = "";
    if (state.subtab === "eod") contentHtml = renderEodView();
    else if (state.subtab === "insiders") contentHtml = renderInsidersView();
    else if (state.subtab === "espi") contentHtml = renderEspiView();
    else contentHtml = renderEarningsView();

    host.innerHTML = `
      <div class="hs3-wrap">
        <header class="hs3-masthead">
          <div>
            <div class="hs3-eyebrow">HETMAN MARKET FEED // SYGNAŁY, INSIDERZY &amp; RAPORTY OKRESOWE</div>
            <h2 class="hs3-title">Puls rynku GPW i kalendarz sprawozdań</h2>
            <div class="hs3-sub">
              Sesja EOD: <strong>${esc(state.eod?.latest_session_date || "—")}</strong> ·
              Przeskanowano: <strong>${eodSum.stocks_scanned} spółek</strong> ·
              Rejestr KRS/Akcjonariat: <strong>${corpSum.companies_with_governance} spółek</strong>
            </div>
          </div>
          <nav class="hs3-tabs" role="tablist">
            <button type="button" class="hs3-tab ${state.subtab === "eod" ? "is-active" : ""}" data-hs3-sub="eod">Sygnały EOD (${eodSum.total_signals})</button>
            <button type="button" class="hs3-tab ${state.subtab === "insiders" ? "is-active" : ""}" data-hs3-sub="insiders">Insiderzy MAR (${corpSum.insiders_count})</button>
            <button type="button" class="hs3-tab ${state.subtab === "espi" ? "is-active" : ""}" data-hs3-sub="espi">ESPI / EBI (${corpSum.espi_count})</button>
            <button type="button" class="hs3-tab ${state.subtab === "earnings" ? "is-active" : ""}" data-hs3-sub="earnings">Kiedy sprawozdania? (${earnSum.upcoming_count + earnSum.recent_count})</button>
          </nav>
        </header>
        ${contentHtml}
      </div>
    `;

    host.querySelectorAll("[data-hs3-sub]").forEach((b) => b.addEventListener("click", () => { state.subtab = b.dataset.hs3Sub; renderSignalsTab(); }));
    host.querySelectorAll("[data-hs3-tk]").forEach((b) => b.addEventListener("click", () => jumpToCompany(b.dataset.hs3Tk)));
    document.getElementById("hs3-eod-side")?.addEventListener("change", (e) => { state.eodSide = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-eod-cat")?.addEventListener("change", (e) => { state.eodCat = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-eod-q")?.addEventListener("input", (e) => { state.eodSearch = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-ins-side")?.addEventListener("change", (e) => { state.insSide = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-ins-q")?.addEventListener("input", (e) => { state.insSearch = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-espi-sys")?.addEventListener("change", (e) => { state.espiSys = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-espi-q")?.addEventListener("input", (e) => { state.espiSearch = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-earn-q")?.addEventListener("input", (e) => { state.earnSearch = e.target.value; renderSignalsTab(); });
  }

  function renderEodView() {
    const all = state.eod?.signals || [];
    const cats = Array.from(new Set(all.map((s) => s.category))).sort();
    const q = state.eodSearch.trim().toLowerCase();
    const rows = all.filter((s) => {
      if (state.eodSide !== "ALL" && s.side !== state.eodSide) return false;
      if (state.eodCat !== "ALL" && s.category !== state.eodCat) return false;
      if (q && !`${s.ticker} ${s.name} ${s.signal_name} ${s.detail} ${s.sector}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const buys = rows.filter((r) => r.side === "BUY").length;
    const sells = rows.filter((r) => r.side === "SELL").length;

    return `
      <div class="hs3-kpi-grid">
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Aktywne sygnały</div><div class="hs3-kpi-val">${rows.length}</div><div class="hs3-kpi-sub">Z ${all.length} na zamknięciu sesji</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Sygnały kupna</div><div class="hs3-kpi-val hs3-pos">${buys}</div><div class="hs3-kpi-sub">Wybicia i przecięcia bycze</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Sygnały sprzedaży</div><div class="hs3-kpi-val hs3-neg">${sells}</div><div class="hs3-kpi-sub">Słabość / dystrybucja</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Struktura sesji</div><div class="hs3-kpi-val ${buys >= sells ? "hs3-pos" : "hs3-neg"}">${rows.length ? `${Math.round((buys / rows.length) * 100)}% BYK` : "—"}</div><div class="hs3-kpi-sub">Udział sygnałów kupna</div></div>
      </div>
      <div class="hs3-card">
        <div class="hs3-card-head">
          <h4 class="hs3-card-title">Skaner sygnałów technicznych EOD</h4>
          <div class="hs3-filters">
            <input id="hs3-eod-q" class="hs3-input" type="search" placeholder="Filtruj ticker, nazwę lub sygnał..." value="${esc(state.eodSearch)}" />
            <select id="hs3-eod-side" class="hs3-select">
              <option value="ALL" ${state.eodSide === "ALL" ? "selected" : ""}>Wszystkie kierunki</option>
              <option value="BUY" ${state.eodSide === "BUY" ? "selected" : ""}>Tylko KUPNO</option>
              <option value="SELL" ${state.eodSide === "SELL" ? "selected" : ""}>Tylko SPRZEDAŻ</option>
            </select>
            <select id="hs3-eod-cat" class="hs3-select">
              <option value="ALL" ${state.eodCat === "ALL" ? "selected" : ""}>Wszystkie kategorie</option>
              ${cats.map((c) => `<option value="${esc(c)}" ${state.eodCat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="hs3-table-wrap"><table class="hs3-table">
          <thead><tr><th>Sesja</th><th>Spółka</th><th>Kierunek</th><th>Sygnał</th><th>Szczegóły</th><th>Kurs</th><th>1D</th><th>Wycena 12M</th><th>Siła</th></tr></thead>
          <tbody>${rows.length ? rows.map((s) => `<tr>
            <td>${esc(s.date)}</td>
            <td><button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(s.ticker)}">${esc(s.ticker)}</button> <span class="hs3-sub">${esc(s.name)}</span></td>
            <td><span class="hs3-pill ${s.side === "BUY" ? "hs3-buy" : "hs3-sell"}">${s.side === "BUY" ? "KUPNO" : "SPRZEDAŻ"}</span></td>
            <td><strong>${esc(s.signal_name)}</strong><div class="hs3-sub">${esc(s.category)}</div></td>
            <td style="max-width:310px;white-space:normal;color:#cbd5e1;">${esc(s.detail)}</td>
            <td><strong>${fmt(s.price, 2, " zł")}</strong></td>
            <td class="${s.change_1d_pct >= 0 ? "hs3-pos" : "hs3-neg"}">${fmtSigned(s.change_1d_pct, 2, "%")}</td>
            <td class="${s.upside_pro_pct !== null && s.upside_pro_pct >= 0 ? "hs3-pos" : "hs3-neg"}">${s.upside_pro_pct !== null ? fmtSigned(s.upside_pro_pct, 1, "%") : "—"}</td>
            <td><span class="hs3-stars">${"★".repeat(s.strength || 1)}${"☆".repeat(3 - (s.strength || 1))}</span></td>
          </tr>`).join("") : `<tr><td colspan="9" class="hs3-sub" style="text-align:center;padding:24px;">Brak sygnałów dla wybranego filtra.</td></tr>`}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderInsidersView() {
    const all = state.corp?.insiders_feed || [];
    const q = state.insSearch.trim().toLowerCase();
    const rows = all.filter((r) => (state.insSide === "ALL" || r.side === state.insSide) && (!q || `${r.ticker} ${r.company} ${r.person}`.toLowerCase().includes(q)));
    const buys = rows.filter((r) => r.side === "BUY");
    const sells = rows.filter((r) => r.side === "SELL");
    return `
      <div class="hs3-kpi-grid">
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Transakcje MAR</div><div class="hs3-kpi-val">${rows.length}</div><div class="hs3-kpi-sub">Art. 19 rozporządzenia MAR</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Zakupy insiderów</div><div class="hs3-kpi-val hs3-pos">${buys.length}</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Sprzedaże insiderów</div><div class="hs3-kpi-val hs3-neg">${sells.length}</div></div>
      </div>
      <div class="hs3-card">
        <div class="hs3-card-head">
          <h4 class="hs3-card-title">Rejestr transakcji insiderów (MAR art. 19)</h4>
          <div class="hs3-filters">
            <input id="hs3-ins-q" class="hs3-input" type="search" placeholder="Szukaj spółki lub osoby..." value="${esc(state.insSearch)}" />
            <select id="hs3-ins-side" class="hs3-select">
              <option value="ALL" ${state.insSide === "ALL" ? "selected" : ""}>Wszystkie</option>
              <option value="BUY" ${state.insSide === "BUY" ? "selected" : ""}>Tylko KUPNO</option>
              <option value="SELL" ${state.insSide === "SELL" ? "selected" : ""}>Tylko SPRZEDAŻ</option>
            </select>
          </div>
        </div>
        <div class="hs3-table-wrap"><table class="hs3-table">
          <thead><tr><th>Data</th><th>Spółka</th><th>Strona</th><th>Osoba / Komunikat</th><th>Wolumen</th><th>Cena</th><th>Wartość</th><th>Źródło</th></tr></thead>
          <tbody>${rows.length ? rows.map((r) => `<tr>
            <td>${esc(r.date || "—")}</td>
            <td>${r.ticker ? `<button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(r.ticker)}">${esc(r.ticker)}</button> ` : ""}<strong>${esc(r.company)}</strong></td>
            <td><span class="hs3-pill ${r.side === "BUY" ? "hs3-buy" : r.side === "SELL" ? "hs3-sell" : "hs3-gold"}">${r.side === "BUY" ? "KUPNO" : r.side === "SELL" ? "SPRZEDAŻ" : "MAR"}</span></td>
            <td style="max-width:340px;white-space:normal;">${esc(r.person)}</td>
            <td>${r.volume ? fmt(r.volume, 0) : "—"}</td>
            <td>${r.price ? fmt(r.price, 2, " zł") : "—"}</td>
            <td><strong>${r.value_pln ? fmt(r.value_pln, 0, " zł") : "—"}</strong></td>
            <td>${r.url ? `<a class="hs3-link" href="${esc(r.url)}" target="_blank" rel="noopener">Zobacz &nearr;</a>` : esc(r.source)}</td>
          </tr>`).join("") : `<tr><td colspan="8" class="hs3-sub" style="text-align:center;padding:24px;">Brak rekordów Insider Trading.</td></tr>`}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderEspiView() {
    const all = state.corp?.espi_feed || [];
    const q = state.espiSearch.trim().toLowerCase();
    const rows = all.filter((r) => {
      if (state.espiSys === "ESPI" && r.system !== "ESPI") return false;
      if (state.espiSys === "EBI" && r.system !== "EBI") return false;
      if (state.espiSys === "MAR" && r.category !== "MAR / Insider") return false;
      if (state.espiSys === "PERIODIC" && r.category !== "Raport okresowy") return false;
      if (q && !`${r.ticker} ${r.title} ${r.source}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return `
      <div class="hs3-card">
        <div class="hs3-card-head">
          <h4 class="hs3-card-title">Komunikaty giełdowe ESPI / EBI</h4>
          <div class="hs3-filters">
            <input id="hs3-espi-q" class="hs3-input" type="search" placeholder="Szukaj po spółce lub frazie..." value="${esc(state.espiSearch)}" />
            <select id="hs3-espi-sys" class="hs3-select">
              <option value="ALL" ${state.espiSys === "ALL" ? "selected" : ""}>Wszystkie (ESPI + EBI)</option>
              <option value="ESPI" ${state.espiSys === "ESPI" ? "selected" : ""}>Tylko ESPI</option>
              <option value="EBI" ${state.espiSys === "EBI" ? "selected" : ""}>Tylko EBI</option>
              <option value="PERIODIC" ${state.espiSys === "PERIODIC" ? "selected" : ""}>Raporty okresowe</option>
              <option value="MAR" ${state.espiSys === "MAR" ? "selected" : ""}>MAR / Insider</option>
            </select>
          </div>
        </div>
        <div class="hs3-table-wrap"><table class="hs3-table">
          <thead><tr><th>Data</th><th>Spółka</th><th>Typ</th><th>Tytuł komunikatu</th><th>Źródło</th></tr></thead>
          <tbody>${rows.length ? rows.map((r) => `<tr>
            <td>${esc(r.date || "—")}</td>
            <td>${r.ticker ? `<button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(r.ticker)}">${esc(r.ticker)}</button>` : '<span class="hs3-sub">GPW</span>'}</td>
            <td><span class="hs3-pill ${r.category === "MAR / Insider" ? "hs3-gold" : r.category === "Raport okresowy" ? "hs3-buy" : ""}">${esc(r.category || r.system)}</span></td>
            <td style="white-space:normal;">${esc(r.title)}</td>
            <td>${r.url ? `<a class="hs3-link" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.source)} &nearr;</a>` : esc(r.source)}</td>
          </tr>`).join("") : `<tr><td colspan="5" class="hs3-sub" style="text-align:center;padding:24px;">Brak komunikatów dla filtra.</td></tr>`}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderEarningsView() {
    const q = state.earnSearch.trim().toLowerCase();
    const upcoming = (state.earnings?.upcoming || []).filter((r) => !q || `${r.ticker} ${r.name} ${r.report_type}`.toLowerCase().includes(q));
    const recent = (state.earnings?.recent || []).filter((r) => !q || `${r.ticker} ${r.name} ${r.period_label}`.toLowerCase().includes(q));
    const dayTag = (d) => d === 0 ? '<span class="hs3-pill hs3-sell">DZIŚ</span>' : d === 1 ? '<span class="hs3-pill hs3-gold">JUTRO</span>' : `<span class="hs3-pill">Za ${d} dni</span>`;

    return `
      <div class="hs3-card">
        <div class="hs3-card-head">
          <div><h4 class="hs3-card-title">Nadchodzące sprawozdania finansowe GPW (${upcoming.length})</h4><div class="hs3-sub">Planowane daty publikacji raportów okresowych</div></div>
          <input id="hs3-earn-q" class="hs3-input" type="search" placeholder="Filtruj spółkę w obu tabelach..." value="${esc(state.earnSearch)}" />
        </div>
        <div class="hs3-table-wrap" style="max-height:300px;"><table class="hs3-table">
          <thead><tr><th>Data</th><th>Odliczanie</th><th>Spółka</th><th>Sektor</th><th>Rodzaj raportu</th><th>Źródło</th></tr></thead>
          <tbody>${upcoming.length ? upcoming.map((u) => `<tr>
            <td><strong>${esc(u.date)}</strong></td>
            <td>${dayTag(u.days_left)}</td>
            <td><button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(u.ticker)}">${esc(u.ticker)}</button> <span class="hs3-sub">${esc(u.name)}</span></td>
            <td class="hs3-sub">${esc(u.sector)}</td>
            <td style="white-space:normal;">${esc(u.report_type)}</td>
            <td><a class="hs3-link" href="${esc(u.url)}" target="_blank" rel="noopener">Kalendarium &nearr;</a></td>
          </tr>`).join("") : `<tr><td colspan="6" class="hs3-sub" style="text-align:center;padding:18px;">Brak zaplanowanych publikacji w najbliższym oknie (okres przełomu roku — daty raportów rocznych pojawią się w kalendarium w styczniu).</td></tr>`}</tbody>
        </table></div>
      </div>

      <div class="hs3-card">
        <div class="hs3-card-head">
          <div><h4 class="hs3-card-title">Ostatnie 35 opublikowanych sprawozdań okresowych GPW</h4><div class="hs3-sub">Najnowsze wyniki z bazy PIT z szybkim przejściem do raportu Equity Research</div></div>
        </div>
        <div class="hs3-table-wrap"><table class="hs3-table">
          <thead><tr><th>Data publikacji</th><th>Spółka</th><th>Okres</th><th>Przychody (mln)</th><th>EBITDA (mln)</th><th>Zysk netto (mln)</th><th>Marża netto</th><th>Raport</th></tr></thead>
          <tbody>${recent.length ? recent.map((r) => `<tr>
            <td>${esc(r.date)}</td>
            <td><button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(r.ticker)}">${esc(r.ticker)}</button> <span class="hs3-sub">${esc(r.name)}</span></td>
            <td><span class="hs3-pill">${esc(r.period_label)}</span></td>
            <td>${fmt(r.revenue, 1)}</td>
            <td>${r.is_financial ? '<span class="hs3-sub">N/D (bank)</span>' : fmt(r.ebitda, 1)}</td>
            <td class="${r.net_income !== null ? (r.net_income >= 0 ? "hs3-pos" : "hs3-neg") : ""}"><strong>${fmt(r.net_income, 1)}</strong></td>
            <td>${r.net_margin_pct !== null ? fmt(r.net_margin_pct, 1, "%") : "—"}</td>
            <td><a class="hs3-link" href="report.html?ticker=${encodeURIComponent(r.ticker)}" target="_blank" rel="noopener">Otwórz &nearr;</a></td>
          </tr>`).join("") : `<tr><td colspan="8" class="hs3-sub" style="text-align:center;padding:20px;">Brak rekordów sprawozdań.</td></tr>`}</tbody>
        </table></div>
      </div>
    `;
  }

  // Profil spółki: Akcjonariat + Zarząd + Rada + ESPI/EOD
  async function renderCompanyGovernance(company) {
    await ensureData();
    const profSec = document.getElementById("company-panel-profile");
    if (!profSec || !company) return;
    let host = document.getElementById("hetman-corp-profile-grid");
    if (!host) { host = document.createElement("div"); host.id = "hetman-corp-profile-grid"; host.className = "hs3-corp-grid"; profSec.appendChild(host); }

    const tk = String(company.ticker || "").toUpperCase();
    const gov = state.corp?.companies?.[tk] || null;
    const espiList = state.corp?.espi_by_ticker?.[tk] || [];
    const insList = state.corp?.insiders_by_ticker?.[tk] || [];
    const eodList = state.eod?.by_ticker?.[tk] || [];
    const shareholders = gov?.shareholders || [];
    const sumPct = shareholders.reduce((s, x) => s + (Number(x.pct) || 0), 0);
    const freeFloat = company.free_float_pct ?? (sumPct > 0 && sumPct < 100 ? Math.max(0, 100 - sumPct) : null);

    const shHtml = shareholders.length ? `<div class="hs3-table-wrap" style="max-height:290px;"><table class="hs3-table">
      <thead><tr><th>Akcjonariusz</th><th>Udział %</th><th>Akcje</th><th>Data</th></tr></thead>
      <tbody>${shareholders.map((sh) => `<tr><td style="white-space:normal;"><strong>${esc(sh.name)}</strong>${sh.pct != null ? `<div class="hs3-bar-track"><div class="hs3-bar-fill" style="width:${Math.min(100, sh.pct)}%"></div></div>` : ""}</td><td><strong>${sh.pct != null ? fmt(sh.pct, 2, "%") : "—"}</strong></td><td>${sh.shares != null ? fmt(sh.shares, 0) : "—"}</td><td class="hs3-sub">${esc(sh.date || "—")}</td></tr>`).join("")}</tbody>
    </table></div>` : `<div class="hs3-sub">Brak pobranego akcjonariatu dla ${esc(tk)}.</div>`;

    const mgmt = gov?.management_board || [];
    const sup = gov?.supervisory_board || [];
    const combinedFeed = [
      ...eodList.map((s) => `<div class="hs3-espi-item"><div class="hs3-espi-meta"><span class="hs3-pill ${s.side === "BUY" ? "hs3-buy" : "hs3-sell"}">EOD ${s.side === "BUY" ? "KUPNO" : "SPRZEDAŻ"}</span><span>${esc(s.date)}</span></div><div><strong>${esc(s.signal_name)}</strong> — <span class="hs3-sub">${esc(s.detail)}</span></div></div>`),
      ...insList.map((ins) => `<div class="hs3-espi-item"><div class="hs3-espi-meta"><span class="hs3-pill ${ins.side === "BUY" ? "hs3-buy" : ins.side === "SELL" ? "hs3-sell" : "hs3-gold"}">INSIDER ${ins.side}</span><span>${esc(ins.date)}</span></div><div>${esc(ins.person)}</div></div>`),
      ...espiList.map((rep) => `<div class="hs3-espi-item"><div class="hs3-espi-meta"><span class="hs3-pill">${esc(rep.system)}</span><span>${esc(rep.date)}</span></div><div>${esc(rep.title)} ${rep.url ? `<a class="hs3-link" href="${esc(rep.url)}" target="_blank" rel="noopener">Treść &nearr;</a>` : ""}</div></div>`),
    ].join("");

    host.innerHTML = `
      <section class="hs3-card"><div class="hs3-card-head"><div><h4 class="hs3-card-title">Znaczący akcjonariusze (${esc(tk)})</h4><div class="hs3-sub">${gov?.krs ? `KRS: ${esc(gov.krs)} · NIP: ${esc(gov.nip || "—")}` : "Struktura akcjonariatu"}</div></div>${freeFloat !== null ? `<span class="hs3-pill hs3-gold">Free Float: ${fmt(freeFloat, 1, "%")}</span>` : ""}</div>${shHtml}</section>
      <section class="hs3-card"><div class="hs3-card-head"><div><h4 class="hs3-card-title">Zarząd (${mgmt.length})</h4><div class="hs3-sub">${gov?.krs_as_of ? `Stan KRS: ${esc(gov.krs_as_of)}` : "Organ reprezentacji"}</div></div>${gov?.website ? `<a class="hs3-link" href="${esc(gov.website)}" target="_blank" rel="noopener">Strona WWW &nearr;</a>` : ""}</div>${mgmt.length ? `<div class="hs3-person-list">${mgmt.map((m) => `<div class="hs3-person"><strong>${esc(m.name)}</strong><span class="hs3-pill hs3-gold">${esc(m.role)}</span></div>`).join("")}</div>` : `<div class="hs3-sub">${gov?.ceo ? `CEO: ${esc(gov.ceo)}` : "Brak danych KRS."}</div>`}${gov?.representation_rules ? `<div class="hs3-sub"><strong>Reprezentacja:</strong> ${esc(gov.representation_rules)}</div>` : ""}</section>
      <section class="hs3-card"><div class="hs3-card-head"><h4 class="hs3-card-title">Rada Nadzorcza (${sup.length})</h4></div>${sup.length ? `<div class="hs3-person-list">${sup.map((m) => `<div class="hs3-person"><span>${esc(m.name)}</span><span class="hs3-pill">${esc(m.role)}</span></div>`).join("")}</div>` : `<div class="hs3-sub">Brak danych KRS.</div>`}</section>
      <section class="hs3-card"><div class="hs3-card-head"><div><h4 class="hs3-card-title">ESPI / EBI, Insiderzy i Sygnały EOD (${esc(tk)})</h4><div class="hs3-sub">ESPI: ${espiList.length} · Insiderzy: ${insList.length} · EOD: ${eodList.length}</div></div><button type="button" class="hs3-tk-btn" id="hs3-open-all-signals">Otwórz rejestr &rarr;</button></div><div class="hs3-espi-list">${combinedFeed || `<div class="hs3-sub" style="padding:10px;">Brak bieżących zdarzeń.</div>`}</div></section>
    `;
    document.getElementById("hs3-open-all-signals")?.addEventListener("click", () => openSignalsTab("espi"));
  }

  function openSignalsTab(subtab = null) {
    if (subtab) state.subtab = subtab;
    const sigTab = document.querySelector('.cmd-tab[data-tab="signals"]');
    const sigPanel = document.getElementById("hetman-signals-panel");
    if (!sigPanel) return;
    document.querySelectorAll(".cmd-tabs .cmd-tab").forEach((t) => { const a = t === sigTab; t.classList.toggle("is-active", a); t.setAttribute("aria-selected", String(a)); });
    const parent = sigPanel.parentElement;
    if (parent) Array.from(parent.children).forEach((el) => {
      if (el === sigPanel) { el.hidden = false; el.style.display = ""; }
      else if (el.tagName === "SECTION" || el.classList.contains("stocks-section")) el.style.display = "none";
    });
    renderSignalsTab();
  }
  function hideSignalsTab() {
    const sigTab = document.querySelector('.cmd-tab[data-tab="signals"]');
    const sigPanel = document.getElementById("hetman-signals-panel");
    if (!sigPanel) return;
    sigTab?.classList.remove("is-active"); sigTab?.setAttribute("aria-selected", "false"); sigPanel.hidden = true;
    const parent = sigPanel.parentElement;
    if (parent) Array.from(parent.children).forEach((el) => { if (el !== sigPanel && el.id !== "hetman-factcheck-panel" && el.style.display === "none") el.style.display = ""; });
  }
  function setupSignalsTab() {
    const sigTab = document.querySelector('.cmd-tab[data-tab="signals"]');
    if (!sigTab) return;
    sigTab.addEventListener("click", (ev) => { ev.stopImmediatePropagation(); openSignalsTab(); }, true);
    document.querySelectorAll('.cmd-tabs .cmd-tab:not([data-tab="signals"])').forEach((t) => t.addEventListener("click", () => hideSignalsTab(), true));
  }

  window.addEventListener("hetman:company-rendered", (ev) => { if (ev.detail?.company) renderCompanyGovernance(ev.detail.company); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { setupSignalsTab(); ensureData(); }, { once: true });
  else { setupSignalsTab(); ensureData(); }

  // Imienna lista biur maklerskich pod osią "Rekomendacje biur maklerskich vs Hetman"
  let brokerRecsCache = null;
  async function ensureBrokerRecs() {
    if (brokerRecsCache) return brokerRecsCache;
    try {
      const r = await fetch("data/broker_recs_bundle.json", { cache: "no-store" });
      if (r.ok) brokerRecsCache = await r.json();
    } catch {}
    return brokerRecsCache;
  }

  async function renderNamedBrokers(company) {
    if (!company?.ticker) return;
    const duel = document.getElementById("company-broker-duel");
    if (!duel) return;
    const data = await ensureBrokerRecs();
    const tk = String(company.ticker).toUpperCase();
    const list = data?.by_ticker?.[tk] || [];
    const spot = Number(company.price) || null;

    let box = document.getElementById("hetman-named-brokers");
    if (!box) {
      box = document.createElement("div");
      box.id = "hetman-named-brokers";
      box.style.marginTop = "14px";
      box.style.borderTop = "1px solid #1e2430";
      box.style.paddingTop = "12px";
      duel.appendChild(box);
    }

    if (!list.length) {
      box.innerHTML = `<div class="hs3-sub">Brak publicznych imiennych rekomendacji domów maklerskich dla <strong>${esc(tk)}</strong> w ostatnich miesiącach (konsensus powyżej pochodzi z agregatu rynkowego).</div>`;
      return;
    }

    const actCls = (a) => /kup|akumul|przeważ|buy/i.test(a) ? "hs3-buy" : /sprzed|reduk|niedoważ|sell/i.test(a) ? "hs3-sell" : "hs3-gold";
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
        <div class="hs3-card-title" style="font-size:11px;">Źródłowe rekomendacje domów maklerskich (${list.length})</div>
        <span class="hs3-sub">Źródło: BiznesRadar / Raporty DM</span>
      </div>
      <div class="hs3-table-wrap" style="max-height:240px;">
        <table class="hs3-table">
          <thead><tr><th>Data</th><th>Biuro maklerskie</th><th>Analityk</th><th>Rekomendacja</th><th>Cena docelowa</th><th>Potencjał vs kurs</th></tr></thead>
          <tbody>
            ${list.map((r) => {
              const up = (r.target_price && spot) ? ((r.target_price - spot) / spot) * 100 : null;
              return `<tr>
                <td>${esc(r.date || "-")}</td>
                <td><strong>${esc(r.broker)}</strong></td>
                <td class="hs3-sub">${esc(r.analyst || "-")}</td>
                <td><span class="hs3-pill ${actCls(r.action)}">${esc(r.action)}</span></td>
                <td><strong>${r.target_price ? fmt(r.target_price, 2, " zł") : "-"}</strong></td>
                <td class="${up !== null ? (up >= 0 ? "hs3-pos" : "hs3-neg") : ""}">${up !== null ? fmtSigned(up, 1, "%") : "-"}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  window.addEventListener("hetman:company-rendered", (ev) => {
    if (ev.detail?.company) renderNamedBrokers(ev.detail.company);
  });


  // Dedykowany panel wskaznikow bankowych (NIM, C/I, CoR, L/D, ROE, ROA) w zakladce Finanse
  let bankMetricsCache = null;
  async function ensureBankMetrics() {
    if (bankMetricsCache) return bankMetricsCache;
    try {
      const r = await fetch("data/bank_metrics_bundle.json", { cache: "no-store" });
      if (r.ok) bankMetricsCache = await r.json();
    } catch {}
    return bankMetricsCache;
  }

  async function renderBankKpisPanel(company, detail) {
    const finSec = document.getElementById("company-panel-finances");
    if (!finSec || !company) return;
    const oldBox = document.getElementById("hetman-bank-kpis-card");
    if (oldBox) oldBox.remove();
    if (company.sector_16 !== "banks") return;

    const bmData = await ensureBankMetrics();
    const k = detail?.bank_metrics || bmData?.banks?.[String(company.ticker).toUpperCase()];
    if (!k) return;

    const box = document.createElement("section");
    box.id = "hetman-bank-kpis-card";
    box.className = "hs3-card";
    box.style.marginBottom = "14px";
    box.style.borderLeft = "3px solid #c9a86a";
    box.innerHTML = `
      <div class="hs3-card-head">
        <div>
          <h4 class="hs3-card-title">Wskaźniki bankowe (TTM do ${esc(k.latest_quarter || "—")}) — ${esc(company.ticker)}</h4>
          <div class="hs3-sub">Banki nie raportują EBIT/EBITDA — kluczowe miary rentowności, efektywności kosztowej i ryzyka kredytowego</div>
        </div>
        <span class="hs3-pill hs3-gold">SEKTOR BANKOWY</span>
      </div>
      <div class="hs3-kpi-grid">
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Marża odsetkowa (NIM)</div><div class="hs3-kpi-val hs3-pos">${fmt(k.nim_pct, 2, "%")}</div><div class="hs3-kpi-sub">NII TTM: ${fmt(k.nii_ttm_mln, 0, " mln")}</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Koszty / Dochody (C/I)</div><div class="hs3-kpi-val">${fmt(k.ci_pct, 1, "%")}</div><div class="hs3-kpi-sub">Niżej = wyższa efektywność</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Koszt ryzyka (CoR)</div><div class="hs3-kpi-val">${fmt(k.cor_pct, 2, "%")}</div><div class="hs3-kpi-sub">Odpisy / portfel kredytowy</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Kredyty / Depozyty (L/D)</div><div class="hs3-kpi-val">${fmt(k.ltd_pct, 1, "%")}</div><div class="hs3-kpi-sub">Płynność bilansowa</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">ROE / ROA (TTM)</div><div class="hs3-kpi-val hs3-pos">${fmt(k.roe_pct, 1, "%")} / ${fmt(k.roa_pct, 2, "%")}</div><div class="hs3-kpi-sub">Kapitał/Aktywa: ${fmt(k.equity_to_assets_pct, 1, "%")}</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Udział prowizji (NFCI)</div><div class="hs3-kpi-val">${fmt(k.fee_share_pct, 1, "%")}</div><div class="hs3-kpi-sub">NFCI TTM: ${fmt(k.nfci_ttm_mln, 0, " mln")}</div></div>
      </div>
    `;
    finSec.prepend(box);
  }

  window.addEventListener("hetman:company-rendered", (ev) => {
    if (ev.detail?.company) renderBankKpisPanel(ev.detail.company, ev.detail.detail);
  });

})();
