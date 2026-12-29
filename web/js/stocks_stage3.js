/**
 * HETMAN STAGE 3 — EOD Signals, Insider Trading (MAR), ESPI/EBI & Corporate Governance
 */
(function () {
  "use strict";

  const state = {
    eod: null,
    corp: null,
    subtab: "eod",       // "eod" | "insiders" | "espi"
    eodSide: "ALL",
    eodCat: "ALL",
    eodSearch: "",
    insSide: "ALL",
    insSearch: "",
    espiSys: "ALL",
    espiSearch: "",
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
    if (!state.eod) {
      try {
        const r = await fetch("data/eod_signals_bundle.json", { cache: "no-store" });
        if (r.ok) state.eod = await r.json();
      } catch {}
    }
    if (!state.corp) {
      try {
        const r = await fetch("data/corporate_bundle.json", { cache: "no-store" });
        if (r.ok) state.corp = await r.json();
      } catch {}
    }
  }

  function jumpToCompany(ticker) {
    if (!ticker) return;
    hideSignalsTab();
    const fcPanel = document.getElementById("hetman-factcheck-panel");
    if (fcPanel) fcPanel.hidden = true;
    if (typeof window.__hetmanOpenCompany === "function") {
      window.__hetmanOpenCompany(ticker);
    }
  }

  // =========================================================================
  // A. ZAKŁADKA "SYGNAŁY & INSIDERZY" (EOD + INSIDER TRADING + ESPI/EBI)
  // =========================================================================
  async function renderSignalsTab() {
    await ensureData();
    const host = document.getElementById("hetman-signals-panel");
    if (!host) return;

    const eodSum = state.eod?.summary || { total_signals: 0, buy_signals: 0, sell_signals: 0, stocks_scanned: 0 };
    const corpSum = state.corp?.summary || { insiders_count: 0, espi_count: 0, companies_with_governance: 0 };

    let contentHtml = "";
    if (state.subtab === "eod") contentHtml = renderEodView();
    else if (state.subtab === "insiders") contentHtml = renderInsidersView();
    else contentHtml = renderEspiView();

    host.innerHTML = `
      <div class="hs3-wrap">
        <div class="hs3-hero">
          <div>
            <h2>Sygnały EOD GPW, Insider Trading (MAR) i Komunikaty ESPI / EBI</h2>
            <div class="hs3-sub">
              Ostatnia sesja EOD: <strong>${esc(state.eod?.latest_session_date || "—")}</strong> ·
              Przeskanowano: <strong>${eodSum.stocks_scanned} spółek</strong> ·
              Profile KRS/Akcjonariat: <strong>${corpSum.companies_with_governance} spółek</strong>
            </div>
          </div>
          <div class="hs3-tabs">
            <button type="button" class="hs3-tab ${state.subtab === "eod" ? "is-active" : ""}" data-hs3-sub="eod">Sygnały EOD (${eodSum.total_signals})</button>
            <button type="button" class="hs3-tab ${state.subtab === "insiders" ? "is-active" : ""}" data-hs3-sub="insiders">Insider Trading MAR (${corpSum.insiders_count})</button>
            <button type="button" class="hs3-tab ${state.subtab === "espi" ? "is-active" : ""}" data-hs3-sub="espi">Komunikaty ESPI / EBI (${corpSum.espi_count})</button>
          </div>
        </div>
        ${contentHtml}
      </div>
    `;

    host.querySelectorAll("[data-hs3-sub]").forEach((b) => b.addEventListener("click", () => {
      state.subtab = b.dataset.hs3Sub;
      renderSignalsTab();
    }));
    host.querySelectorAll("[data-hs3-tk]").forEach((b) => b.addEventListener("click", () => {
      jumpToCompany(b.dataset.hs3Tk);
    }));

    // Filter bindings
    document.getElementById("hs3-eod-side")?.addEventListener("change", (e) => { state.eodSide = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-eod-cat")?.addEventListener("change", (e) => { state.eodCat = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-eod-q")?.addEventListener("input", (e) => { state.eodSearch = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-ins-side")?.addEventListener("change", (e) => { state.insSide = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-ins-q")?.addEventListener("input", (e) => { state.insSearch = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-espi-sys")?.addEventListener("change", (e) => { state.espiSys = e.target.value; renderSignalsTab(); });
    document.getElementById("hs3-espi-q")?.addEventListener("input", (e) => { state.espiSearch = e.target.value; renderSignalsTab(); });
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
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Aktywne sygnały (filtr)</div><div class="hs3-kpi-val">${rows.length}</div><div class="hs3-kpi-sub">Z ${all.length} wykrytych EOD</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Sygnały KUPNO</div><div class="hs3-kpi-val hs3-pos">${buys}</div><div class="hs3-kpi-sub">Przebicia i wybicia bycze</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Sygnały SPRZEDAŻ</div><div class="hs3-kpi-val hs3-neg">${sells}</div><div class="hs3-kpi-sub">Słabość / dystrybucja</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Bilans rynku (EOD)</div><div class="hs3-kpi-val ${buys >= sells ? "hs3-pos" : "hs3-neg"}">${rows.length ? `${Math.round((buys / rows.length) * 100)}% BYK` : "—"}</div><div class="hs3-kpi-sub">Udział sygnałów kupna</div></div>
      </div>

      <div class="hs3-card">
        <div class="hs3-card-head">
          <h4 class="hs3-card-title">Skaner sygnałów technicznych (zamknięcie sesji)</h4>
          <div class="hs3-filters">
            <input id="hs3-eod-q" class="hs3-input" type="search" placeholder="Szukaj spółki lub sygnału (np. MACD, SMA200, PKN)..." value="${esc(state.eodSearch)}" />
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
        <div class="hs3-table-wrap">
          <table class="hs3-table">
            <thead><tr><th>Sesja</th><th>Spółka</th><th>Kierunek</th><th>Sygnał</th><th>Szczegóły</th><th>Kurs</th><th>1D</th><th>FV Pro</th><th>Siła</th></tr></thead>
            <tbody>
              ${rows.length ? rows.map((s) => `<tr>
                <td>${esc(s.date)}</td>
                <td><button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(s.ticker)}">${esc(s.ticker)}</button> <span class="hs3-sub">${esc(s.name)}</span></td>
                <td><span class="hs3-pill ${s.side === "BUY" ? "hs3-buy" : "hs3-sell"}">${s.side === "BUY" ? "KUPNO" : "SPRZEDAŻ"}</span></td>
                <td><strong>${esc(s.signal_name)}</strong><div class="hs3-sub">${esc(s.category)}</div></td>
                <td style="max-width:310px;white-space:normal;color:#cbd5e1;">${esc(s.detail)}</td>
                <td><strong>${fmt(s.price, 2, " zł")}</strong></td>
                <td class="${s.change_1d_pct >= 0 ? "hs3-pos" : "hs3-neg"}">${fmtSigned(s.change_1d_pct, 2, "%")}</td>
                <td class="${s.upside_pro_pct !== null && s.upside_pro_pct >= 0 ? "hs3-pos" : "hs3-neg"}">${s.upside_pro_pct !== null ? fmtSigned(s.upside_pro_pct, 1, "%") : "—"}</td>
                <td><span class="hs3-stars">${"★".repeat(s.strength || 1)}${"☆".repeat(3 - (s.strength || 1))}</span></td>
              </tr>`).join("") : `<tr><td colspan="9" class="hs3-sub" style="text-align:center;padding:24px;">Brak sygnałów dla wybranego filtra. Uruchom <code>python -m modules.stocks.build_eod_signals</code>.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderInsidersView() {
    const all = state.corp?.insiders_feed || [];
    const q = state.insSearch.trim().toLowerCase();
    const rows = all.filter((r) => {
      if (state.insSide !== "ALL" && r.side !== state.insSide) return false;
      if (q && !`${r.ticker} ${r.company} ${r.person} ${r.source}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const buys = rows.filter((r) => r.side === "BUY");
    const sells = rows.filter((r) => r.side === "SELL");
    const buyVal = buys.reduce((s, r) => s + (Number(r.value_pln) || 0), 0);
    const sellVal = sells.reduce((s, r) => s + (Number(r.value_pln) || 0), 0);

    return `
      <div class="hs3-kpi-grid">
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Transakcje MAR (filtr)</div><div class="hs3-kpi-val">${rows.length}</div><div class="hs3-kpi-sub">Art. 19 rozporządzenia MAR</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Zakupy insiderów</div><div class="hs3-kpi-val hs3-pos">${buys.length}</div><div class="hs3-kpi-sub">${buyVal > 0 ? `${fmt(buyVal / 1e6, 2, " mln zł")}` : "Zgłoszenia kupna"}</div></div>
        <div class="hs3-kpi"><div class="hs3-kpi-lbl">Sprzedaże insiderów</div><div class="hs3-kpi-val hs3-neg">${sells.length}</div><div class="hs3-kpi-sub">${sellVal > 0 ? `${fmt(sellVal / 1e6, 2, " mln zł")}` : "Zgłoszenia sprzedaży"}</div></div>
      </div>

      <div class="hs3-card">
        <div class="hs3-card-head">
          <h4 class="hs3-card-title">Feed Insider Trading — transakcje zarządu i osób powiązanych</h4>
          <div class="hs3-filters">
            <input id="hs3-ins-q" class="hs3-input" type="search" placeholder="Szukaj spółki, osoby lub komunikatu..." value="${esc(state.insSearch)}" />
            <select id="hs3-ins-side" class="hs3-select">
              <option value="ALL" ${state.insSide === "ALL" ? "selected" : ""}>Wszystkie transakcje</option>
              <option value="BUY" ${state.insSide === "BUY" ? "selected" : ""}>Tylko KUPNO</option>
              <option value="SELL" ${state.insSide === "SELL" ? "selected" : ""}>Tylko SPRZEDAŻ</option>
            </select>
          </div>
        </div>
        <div class="hs3-table-wrap">
          <table class="hs3-table">
            <thead><tr><th>Data</th><th>Spółka</th><th>Strona</th><th>Osoba / Komunikat</th><th>Wolumen</th><th>Cena</th><th>Wartość (PLN)</th><th>Źródło</th></tr></thead>
            <tbody>
              ${rows.length ? rows.map((r) => `<tr>
                <td>${esc(r.date || "—")}</td>
                <td>${r.ticker ? `<button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(r.ticker)}">${esc(r.ticker)}</button> ` : ""}<strong>${esc(r.company)}</strong></td>
                <td><span class="hs3-pill ${r.side === "BUY" ? "hs3-buy" : r.side === "SELL" ? "hs3-sell" : "hs3-gold"}">${r.side === "BUY" ? "KUPNO" : r.side === "SELL" ? "SPRZEDAŻ" : "MAR"}</span></td>
                <td style="max-width:340px;white-space:normal;">${esc(r.person)}</td>
                <td>${r.volume ? fmt(r.volume, 0) : "—"}</td>
                <td>${r.price ? fmt(r.price, 2, " zł") : "—"}</td>
                <td><strong>${r.value_pln ? fmt(r.value_pln, 0, " zł") : "—"}</strong></td>
                <td>${r.url ? `<a class="hs3-link" href="${esc(r.url)}" target="_blank" rel="noopener">Zobacz &nearr;</a>` : esc(r.source)}</td>
              </tr>`).join("") : `<tr><td colspan="8" class="hs3-sub" style="text-align:center;padding:24px;">Brak rekordów Insider Trading. Uruchom <code>python -m modules.stocks.fetch_corporate_espi --quick</code>.</td></tr>`}
            </tbody>
          </table>
        </div>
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
      if (q && !`${r.ticker} ${r.title} ${r.source} ${r.category}`.toLowerCase().includes(q)) return false;
      return true;
    });

    return `
      <div class="hs3-card">
        <div class="hs3-card-head">
          <h4 class="hs3-card-title">Komunikaty giełdowe ESPI / EBI</h4>
          <div class="hs3-filters">
            <input id="hs3-espi-q" class="hs3-input" type="search" placeholder="Szukaj po spółce lub słowie (np. dywidenda, skup, raport)..." value="${esc(state.espiSearch)}" />
            <select id="hs3-espi-sys" class="hs3-select">
              <option value="ALL" ${state.espiSys === "ALL" ? "selected" : ""}>Wszystkie (ESPI + EBI)</option>
              <option value="ESPI" ${state.espiSys === "ESPI" ? "selected" : ""}>Tylko ESPI</option>
              <option value="EBI" ${state.espiSys === "EBI" ? "selected" : ""}>Tylko EBI</option>
              <option value="PERIODIC" ${state.espiSys === "PERIODIC" ? "selected" : ""}>Raporty okresowe</option>
              <option value="MAR" ${state.espiSys === "MAR" ? "selected" : ""}>MAR / Transakcje</option>
            </select>
          </div>
        </div>
        <div class="hs3-table-wrap">
          <table class="hs3-table">
            <thead><tr><th>Data</th><th>Spółka</th><th>Typ</th><th>Tytuł komunikatu</th><th>Źródło</th></tr></thead>
            <tbody>
              ${rows.length ? rows.map((r) => `<tr>
                <td>${esc(r.date || "—")}</td>
                <td>${r.ticker ? `<button type="button" class="hs3-tk-btn" data-hs3-tk="${esc(r.ticker)}">${esc(r.ticker)}</button>` : '<span class="hs3-sub">GPW</span>'}</td>
                <td><span class="hs3-pill ${r.category === "MAR / Insider" ? "hs3-gold" : r.category === "Raport okresowy" ? "hs3-buy" : ""}">${esc(r.category || r.system)}</span></td>
                <td style="white-space:normal;">${esc(r.title)}</td>
                <td>${r.url ? `<a class="hs3-link" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.source)} &nearr;</a>` : esc(r.source)}</td>
              </tr>`).join("") : `<tr><td colspan="5" class="hs3-sub" style="text-align:center;padding:24px;">Brak komunikatów dla wybranego filtra.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // B. PROFIL SPÓŁKI: AKCJONARIUSZE + ZARZĄD + RADA NADZORCZA + ESPI/EBI
  // =========================================================================
  async function renderCompanyGovernance(company) {
    await ensureData();
    const profSec = document.getElementById("company-panel-profile");
    if (!profSec || !company) return;

    let host = document.getElementById("hetman-corp-profile-grid");
    if (!host) {
      host = document.createElement("div");
      host.id = "hetman-corp-profile-grid";
      host.className = "hs3-corp-grid";
      profSec.appendChild(host);
    }

    const tk = String(company.ticker || "").toUpperCase();
    const gov = state.corp?.companies?.[tk] || null;
    const espiList = state.corp?.espi_by_ticker?.[tk] || [];
    const insList = state.corp?.insiders_by_ticker?.[tk] || [];
    const eodList = state.eod?.by_ticker?.[tk] || [];

    const shareholders = gov?.shareholders || [];
    const sumPct = shareholders.reduce((s, x) => s + (Number(x.pct) || 0), 0);
    const freeFloat = company.free_float_pct ?? (sumPct > 0 && sumPct < 100 ? Math.max(0, 100 - sumPct) : null);

    const shHtml = shareholders.length
      ? `<div class="hs3-table-wrap" style="max-height:290px;"><table class="hs3-table">
          <thead><tr><th>Akcjonariusz</th><th>Udział %</th><th>Liczba akcji</th><th>Data</th></tr></thead>
          <tbody>${shareholders.map((sh) => `<tr>
            <td style="white-space:normal;">
              <strong>${esc(sh.name)}</strong>
              ${sh.pct != null ? `<div class="hs3-bar-track"><div class="hs3-bar-fill" style="width:${Math.min(100, sh.pct)}%"></div></div>` : ""}
            </td>
            <td><strong>${sh.pct != null ? fmt(sh.pct, 2, "%") : "—"}</strong></td>
            <td>${sh.shares != null ? fmt(sh.shares, 0) : "—"}</td>
            <td class="hs3-sub">${esc(sh.date || "—")}</td>
          </tr>`).join("")}</tbody>
        </table></div>`
      : `<div class="hs3-sub" style="padding:10px 0;">Brak pobranego akcjonariatu dla <strong>${esc(tk)}</strong>. Uruchom <code>python -m modules.stocks.fetch_corporate_espi --tickers ${esc(tk)}</code> (lub <code>--all</code>).</div>`;

    const mgmt = gov?.management_board || [];
    const mgmtHtml = mgmt.length
      ? `<div class="hs3-person-list">${mgmt.map((m) => `<div class="hs3-person"><strong>${esc(m.name)}</strong><span class="hs3-pill hs3-gold">${esc(m.role)}</span></div>`).join("")}</div>`
      : `<div class="hs3-sub" style="padding:10px 0;">${gov?.ceo ? `CEO: <strong>${esc(gov.ceo)}</strong> (pełny skład zarządu dostępny po pobraniu KRS).` : `Brak pobranego składu Zarządu dla ${esc(tk)}.`}</div>`;

    const sup = gov?.supervisory_board || [];
    const supHtml = sup.length
      ? `<div class="hs3-person-list">${sup.map((m) => `<div class="hs3-person"><span>${esc(m.name)}</span><span class="hs3-pill">${esc(m.role)}</span></div>`).join("")}</div>`
      : `<div class="hs3-sub" style="padding:10px 0;">Brak pobranego składu Rady Nadzorczej dla ${esc(tk)}.</div>`;

    const combinedFeedHtml = [
      ...eodList.map((s) => `<div class="hs3-espi-item">
        <div class="hs3-espi-meta"><span class="hs3-pill ${s.side === "BUY" ? "hs3-buy" : "hs3-sell"}">EOD ${s.side === "BUY" ? "KUPNO" : "SPRZEDAŻ"}</span><span>${esc(s.date)}</span><span>${esc(s.category)}</span></div>
        <div><strong>${esc(s.signal_name)}</strong> — <span class="hs3-sub">${esc(s.detail)}</span></div>
      </div>`),
      ...insList.map((ins) => `<div class="hs3-espi-item">
        <div class="hs3-espi-meta"><span class="hs3-pill ${ins.side === "BUY" ? "hs3-buy" : ins.side === "SELL" ? "hs3-sell" : "hs3-gold"}">INSIDER ${ins.side === "BUY" ? "KUPNO" : ins.side === "SELL" ? "SPRZEDAŻ" : "MAR"}</span><span>${esc(ins.date)}</span>${ins.value_pln ? `<strong>${fmt(ins.value_pln, 0, " zł")}</strong>` : ""}</div>
        <div>${esc(ins.person)} ${ins.url ? `<a class="hs3-link" href="${esc(ins.url)}" target="_blank" rel="noopener">Zobacz &nearr;</a>` : ""}</div>
      </div>`),
      ...espiList.map((rep) => `<div class="hs3-espi-item">
        <div class="hs3-espi-meta"><span class="hs3-pill">${esc(rep.system)}</span><span>${esc(rep.date)}</span><span>${esc(rep.category)}</span></div>
        <div>${esc(rep.title)} ${rep.url ? `<a class="hs3-link" href="${esc(rep.url)}" target="_blank" rel="noopener">Treść &nearr;</a>` : ""}</div>
      </div>`),
    ].join("");

    host.innerHTML = `
      <section class="hs3-card">
        <div class="hs3-card-head">
          <div>
            <h4 class="hs3-card-title">Znaczący akcjonariusze (${esc(tk)})</h4>
            <div class="hs3-sub">${gov?.krs ? `KRS: ${esc(gov.krs)} · NIP: ${esc(gov.nip || "—")}` : "Struktura akcjonariatu GPW"}</div>
          </div>
          ${freeFloat !== null ? `<span class="hs3-pill hs3-gold">Free Float: ${fmt(freeFloat, 1, "%")}</span>` : ""}
        </div>
        ${shHtml}
      </section>

      <section class="hs3-card">
        <div class="hs3-card-head">
          <div>
            <h4 class="hs3-card-title">Zarząd (${mgmt.length})</h4>
            <div class="hs3-sub">${gov?.krs_as_of ? `Stan KRS na ${esc(gov.krs_as_of)}` : "Organ reprezentacji"}</div>
          </div>
          ${gov?.website ? `<a class="hs3-link" href="${esc(gov.website)}" target="_blank" rel="noopener">Strona spółki &nearr;</a>` : ""}
        </div>
        ${mgmtHtml}
        ${gov?.representation_rules ? `<div class="hs3-sub" style="border-top:1px solid rgba(255,255,255,0.06);padding-top:8px;"><strong>Reprezentacja:</strong> ${esc(gov.representation_rules)}</div>` : ""}
      </section>

      <section class="hs3-card">
        <div class="hs3-card-head">
          <div>
            <h4 class="hs3-card-title">Rada Nadzorcza (${sup.length})</h4>
            <div class="hs3-sub">Organ nadzoru (Otwarte API KRS)</div>
          </div>
        </div>
        ${supHtml}
      </section>

      <section class="hs3-card">
        <div class="hs3-card-head">
          <div>
            <h4 class="hs3-card-title">Komunikaty ESPI / EBI, Insiderzy i Sygnały EOD (${esc(tk)})</h4>
            <div class="hs3-sub">ESPI/EBI: ${espiList.length} · Insiderzy MAR: ${insList.length} · Sygnały EOD: ${eodList.length}</div>
          </div>
          <button type="button" class="hs3-tk-btn" id="hs3-open-all-signals">Pełny skaner rynku &rarr;</button>
        </div>
        <div class="hs3-espi-list">
          ${combinedFeedHtml || `<div class="hs3-sub" style="padding:10px 0;">Brak ostatnich komunikatów ESPI/EBI, transakcji insiderów ani sygnałów EOD dla ${esc(tk)}.</div>`}
        </div>
      </section>
    `;

    document.getElementById("hs3-open-all-signals")?.addEventListener("click", () => openSignalsTab("espi"));
  }

  // =========================================================================
  // C. ZARZĄDZANIE ZAKŁADKĄ W GÓRNEJ BELCE
  // =========================================================================
  function openSignalsTab(subtab = null) {
    if (subtab) state.subtab = subtab;
    const sigTab = document.querySelector('.cmd-tab[data-tab="signals"]');
    const sigPanel = document.getElementById("hetman-signals-panel");
    if (!sigPanel) return;

    document.querySelectorAll(".cmd-tabs .cmd-tab").forEach((t) => {
      const active = t === sigTab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
    });

    const parent = sigPanel.parentElement;
    if (parent) {
      Array.from(parent.children).forEach((el) => {
        if (el === sigPanel) {
          el.hidden = false;
          el.style.display = "";
        } else if (el.tagName === "SECTION" || el.classList.contains("stocks-section")) {
          el.style.display = "none";
        }
      });
    }
    renderSignalsTab();
  }

  function hideSignalsTab() {
    const sigTab = document.querySelector('.cmd-tab[data-tab="signals"]');
    const sigPanel = document.getElementById("hetman-signals-panel");
    if (!sigPanel) return;
    sigTab?.classList.remove("is-active");
    sigTab?.setAttribute("aria-selected", "false");
    sigPanel.hidden = true;
    const parent = sigPanel.parentElement;
    if (parent) {
      Array.from(parent.children).forEach((el) => {
        if (el !== sigPanel && el.id !== "hetman-factcheck-panel" && el.style.display === "none") {
          el.style.display = "";
        }
      });
    }
  }

  function setupSignalsTab() {
    const sigTab = document.querySelector('.cmd-tab[data-tab="signals"]');
    if (!sigTab) return;
    sigTab.addEventListener("click", (ev) => {
      ev.stopImmediatePropagation();
      openSignalsTab();
    }, true);

    document.querySelectorAll('.cmd-tabs .cmd-tab:not([data-tab="signals"])').forEach((t) => {
      t.addEventListener("click", () => hideSignalsTab(), true);
    });
  }

  window.addEventListener("hetman:company-rendered", (ev) => {
    const { company } = ev.detail || {};
    if (company) renderCompanyGovernance(company);
  });

  function init() {
    setupSignalsTab();
    ensureData();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
