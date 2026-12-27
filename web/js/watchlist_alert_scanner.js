/**
 * HETMAN Ultra Studio — Stage 2D:
 * Local GPW Alert Scanner & Rule Builder (140 companies, AND/OR logic, localStorage persistence, CSV export)
 */

export const ALERT_STORAGE_KEY = "hetman_ultra_alert_rules_v1";

export const ALERT_FIELDS = [
  { id: "upside_pro_pct", label: "Upside FV Pro (%)", unit: "%", defaultVal: 15 },
  { id: "upside_std_pct", label: "Upside FV Std (%)", unit: "%", defaultVal: 15 },
  { id: "rsi_14", label: "RSI (14)", unit: "", defaultVal: 40 },
  { id: "dist_ema200_pct", label: "Dystans do EMA200 (%)", unit: "%", defaultVal: 0 },
  { id: "price", label: "Kurs (PLN)", unit: "z\u0142", defaultVal: 20 },
  { id: "pe", label: "C/Z (P/E)", unit: "x", defaultVal: 15 },
  { id: "ev_ebitda", label: "EV/EBITDA", unit: "x", defaultVal: 10 },
  { id: "pb", label: "C/WK (P/B)", unit: "x", defaultVal: 1.5 },
  { id: "roe_pct", label: "ROE (%)", unit: "%", defaultVal: 12 },
  { id: "roic_pct", label: "ROIC (%)", unit: "%", defaultVal: 10 },
  { id: "piotroski_f_score", label: "Piotroski F-Score (0-9)", unit: "", defaultVal: 7 },
  { id: "div_yield_pct", label: "Stopa dywidendy (%)", unit: "%", defaultVal: 5 },
  { id: "rev_growth_yoy_pct", label: "Wzrost przychod\u00f3w YoY (%)", unit: "%", defaultVal: 10 },
  { id: "net_debt_ebitda", label: "D\u0142ug netto / EBITDA", unit: "x", defaultVal: 2.0 },
  { id: "avg_turnover_20d", label: "\u015ar. obrót 20D (PLN)", unit: "z\u0142", defaultVal: 1000000 },
  { id: "mcap_mln", label: "Kapitalizacja (mln z\u0142)", unit: "mln", defaultVal: 500 },
  { id: "perf_1m_pct", label: "Zmiana 1M (%)", unit: "%", defaultVal: 5 },
  { id: "perf_1y_pct", label: "Zmiana 1R (%)", unit: "%", defaultVal: 10 },
];

export const ALERT_OPERATORS = [
  { id: "gt", label: ">" },
  { id: "gte", label: ">=" },
  { id: "lt", label: "<" },
  { id: "lte", label: "<=" },
  { id: "eq", label: "==" },
  { id: "between", label: "pomi\u0119dzy" },
];

export const BUILTIN_ALERT_PRESETS = [
  {
    id: "trend_pullback_value",
    name: "Trend + Pullback + Value",
    combinator: "AND",
    rules: [
      { field: "dist_ema200_pct", op: "gt", value: 0 },
      { field: "rsi_14", op: "lt", value: 48 },
      { field: "upside_pro_pct", op: "gt", value: 10 },
    ],
  },
  {
    id: "quality_deep_value",
    name: "Quality Deep Value (F-Score 7+)",
    combinator: "AND",
    rules: [
      { field: "piotroski_f_score", op: "gte", value: 7 },
      { field: "upside_pro_pct", op: "gt", value: 15 },
      { field: "pe", op: "between", value: 1, valueMax: 16 },
    ],
  },
  {
    id: "dividend_fortress",
    name: "Dywidendowe Pewniaki",
    combinator: "AND",
    rules: [
      { field: "div_yield_pct", op: "gte", value: 4.5 },
      { field: "net_debt_ebitda", op: "lte", value: 2.5 },
      { field: "roe_pct", op: "gte", value: 10 },
    ],
  },
  {
    id: "liquid_momentum",
    name: "P\u0142ynny Momentum (2M+ obrotu)",
    combinator: "AND",
    rules: [
      { field: "avg_turnover_20d", op: "gte", value: 2000000 },
      { field: "dist_ema200_pct", op: "gt", value: 0 },
      { field: "perf_1m_pct", op: "gt", value: 3 },
    ],
  },
];

function toFiniteNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Evaluates a single numeric rule against one company record.
 * Missing / null / NaN fields strictly evaluate to false (never coerced to 0).
 */
export function evaluateRule(company, rule) {
  if (!company || !rule || !rule.field) return false;
  const actual = toFiniteNum(company[rule.field]);
  const target = toFiniteNum(rule.value);
  if (actual === null || target === null) return false;

  const op = String(rule.op || "gt");
  if (op === "gt") return actual > target;
  if (op === "gte") return actual >= target;
  if (op === "lt") return actual < target;
  if (op === "lte") return actual <= target;
  if (op === "eq") return Math.abs(actual - target) <= 1e-6;
  if (op === "between") {
    const hi = toFiniteNum(rule.valueMax);
    if (hi === null) return false;
    const lo = Math.min(target, hi);
    const up = Math.max(target, hi);
    return actual >= lo && actual <= up;
  }
  return false;
}

export function evaluateRuleGroup(company, rules, combinator = "AND") {
  const validRules = (rules || []).filter((r) => r && r.field && toFiniteNum(r.value) !== null);
  if (!validRules.length) return { matched: false, hitCount: 0, totalRules: 0 };

  let hitCount = 0;
  for (const r of validRules) {
    if (evaluateRule(company, r)) hitCount += 1;
  }
  const comb = String(combinator || "AND").toUpperCase() === "OR" ? "OR" : "AND";
  const matched = comb === "AND" ? hitCount === validRules.length : hitCount > 0;
  return { matched, hitCount, totalRules: validRules.length };
}

export function scanCompaniesWithRules(companies, rules, options = {}) {
  const combinator = String(options.combinator || "AND").toUpperCase() === "OR" ? "OR" : "AND";
  const sectorFilter = String(options.sector || "ALL");
  const indexFilter = String(options.index || "ALL");
  const sortBy = String(options.sortBy || "upside_pro_pct");
  const sortDir = String(options.sortDir || "desc") === "asc" ? 1 : -1;

  const matches = [];
  for (const c of companies || []) {
    if (!c) continue;
    if (sectorFilter !== "ALL" && String(c.sector_16 || "") !== sectorFilter) continue;
    if (indexFilter !== "ALL" && String(c.index_group || "") !== indexFilter) continue;

    const ev = evaluateRuleGroup(c, rules, combinator);
    if (ev.matched) {
      matches.push({ company: c, hitCount: ev.hitCount, totalRules: ev.totalRules });
    }
  }

  matches.sort((a, b) => {
    const va = toFiniteNum(a.company[sortBy]);
    const vb = toFiniteNum(b.company[sortBy]);
    if (va === null && vb === null) return String(a.company.ticker).localeCompare(String(b.company.ticker));
    if (va === null) return 1;
    if (vb === null) return -1;
    if (va === vb) return String(a.company.ticker).localeCompare(String(b.company.ticker));
    return (va - vb) * sortDir;
  });

  return {
    totalScanned: (companies || []).length,
    matchCount: matches.length,
    combinator,
    matches,
  };
}

function csvCell(val) {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportScanResultsToCsv(scanResult) {
  const header = [
    "Ticker",
    "Nazwa",
    "Sektor",
    "Indeks",
    "Kurs",
    "Upside_FV_Pro_pct",
    "RSI_14",
    "Dist_EMA200_pct",
    "PE",
    "ROE_pct",
    "F_Score",
    "Div_Yield_pct",
  ];
  const lines = [header.join(",")];
  for (const item of scanResult?.matches || []) {
    const c = item.company;
    lines.push(
      [
        c.ticker,
        c.name,
        c.sector_16,
        c.index_group,
        c.price,
        c.upside_pro_pct,
        c.rsi_14,
        c.dist_ema200_pct,
        c.pe,
        c.roe_pct,
        c.piotroski_f_score,
        c.div_yield_pct,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

// ==============================================================================
// BROWSER UI CONTROLLER FOR watchlist.html
// ==============================================================================

function el(id) {
  return document.getElementById(id);
}

function fmtNum(v, digits = 2, suffix = "") {
  const n = toFiniteNum(v);
  if (n === null) return "\u2014";
  return `${n.toFixed(digits)}${suffix}`;
}

function fmtSigned(v, digits = 1, suffix = "%") {
  const n = toFiniteNum(v);
  if (n === null) return "\u2014";
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}${suffix}`;
}

function loadSavedSets() {
  try {
    const raw = window.localStorage.getItem(ALERT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
}

function persistSavedSets(sets) {
  try {
    window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(sets));
  } catch (_err) {
    // Ignore storage quota errors
  }
}

export function mountUltraAlertScanner() {
  const root = el("ultra-alert-scanner");
  if (!root || root.dataset.mounted === "1") return;
  root.dataset.mounted = "1";

  let companies = [];
  let activeRules = BUILTIN_ALERT_PRESETS[0].rules.map((r) => ({ ...r }));
  let savedSets = loadSavedSets();
  let lastScan = null;
  const collapseBody = el("alert-collapsible-body");
  const collapseBtn = el("alert-toggle-collapse");
  collapseBtn?.addEventListener("click", () => {
    if (!collapseBody) return;
    collapseBody.hidden = !collapseBody.hidden;
    collapseBtn.textContent = collapseBody.hidden ? "Rozwi\u0144 skaner alert\u00f3w" : "Zwi\u0144 skaner alert\u00f3w";
  });

  function renderPresetChips() {
    const host = el("alert-presets-bar");
    if (!host) return;
    host.innerHTML = BUILTIN_ALERT_PRESETS.map(
      (p) => `<button type="button" class="ultra-preset-chip" data-preset-id="${p.id}">${p.name}</button>`,
    ).join("");
  }

  function renderSavedPills() {
    const host = el("alert-saved-list");
    if (!host) return;
    if (!savedSets.length) {
      host.innerHTML = '<span style="font-size:12px;color:#94a3b8;">Brak zapisanych alert\u00f3w u\u017cytkownika \u2014 wpisz nazw\u0119 i kliknij Zapisz alert.</span>';
      return;
    }
    host.innerHTML = savedSets
      .map(
        (s, idx) =>
          `<span class="ultra-saved-pill"><button type="button" data-saved-load="${idx}" title="Wczytaj alert">${s.name} (${s.combinator}, ${s.rules.length})</button><button type="button" class="is-del" data-saved-del="${idx}" title="Usu\u0144">&times;</button></span>`,
      )
      .join("");
  }

  function renderRulesEditor() {
    const host = el("alert-rules-list");
    if (!host) return;
    const fieldOpts = (sel) =>
      ALERT_FIELDS.map((f) => `<option value="${f.id}"${f.id === sel ? " selected" : ""}>${f.label}</option>`).join("");
    const opOpts = (sel) =>
      ALERT_OPERATORS.map((o) => `<option value="${o.id}"${o.id === sel ? " selected" : ""}>${o.label}</option>`).join("");

    host.innerHTML = activeRules
      .map((r, idx) => {
        const isBetween = r.op === "between";
        const valMaxHtml = isBetween
          ? `<span style="color:#94a3b8;font-size:12px;">do</span><input type="number" step="any" class="ultra-rule-val" data-rule-idx="${idx}" data-rule-prop="valueMax" value="${r.valueMax ?? r.value}" />`
          : "";
        return (
          `<div class="ultra-rule-row" data-rule-row="${idx}">`
          + `<select data-rule-idx="${idx}" data-rule-prop="field">${fieldOpts(r.field)}</select>`
          + `<select data-rule-idx="${idx}" data-rule-prop="op">${opOpts(r.op)}</select>`
          + `<input type="number" step="any" class="ultra-rule-val" data-rule-idx="${idx}" data-rule-prop="value" value="${r.value}" />`
          + valMaxHtml
          + `<button type="button" class="ultra-btn" data-rule-del="${idx}" title="Usu\u0144 warunek">Usu\u0144</button>`
          + `</div>`
        );
      })
      .join("");
  }

  function runScanAndRender() {
    const combinator = el("alert-combinator")?.value || "AND";
    const sector = el("alert-sector-filter")?.value || "ALL";
    const index = el("alert-index-filter")?.value || "ALL";
    const sortBy = el("alert-sort-by")?.value || "upside_pro_pct";

    lastScan = scanCompaniesWithRules(companies, activeRules, { combinator, sector, index, sortBy });

    const statusEl = el("alert-status-bar");
    if (statusEl) {
      statusEl.textContent = `Przeskanowano ${lastScan.totalScanned} sp\u00f3\u0142ek GPW (${combinator}, ${activeRules.length} regu\u0142) \u2014 trafie\u0144: ${lastScan.matchCount}`;
    }

    const kpiHost = el("alert-kpi-grid");
    if (kpiHost) {
      const hitPct = lastScan.totalScanned ? (lastScan.matchCount / lastScan.totalScanned) * 100 : 0;
      const upsides = lastScan.matches.map((m) => toFiniteNum(m.company.upside_pro_pct)).filter((v) => v !== null);
      const avgUpside = upsides.length ? upsides.reduce((a, b) => a + b, 0) / upsides.length : null;
      const rsis = lastScan.matches.map((m) => toFiniteNum(m.company.rsi_14)).filter((v) => v !== null);
      const avgRsi = rsis.length ? rsis.reduce((a, b) => a + b, 0) / rsis.length : null;

      const cards = [
        ["Trafione sp\u00f3\u0142ki", `${lastScan.matchCount} / ${lastScan.totalScanned} (${hitPct.toFixed(1)}%)`, lastScan.matchCount > 0 ? "is-pos" : ""],
        ["\u015ar. Upside FV Pro", fmtSigned(avgUpside, 1, "%"), avgUpside !== null && avgUpside >= 0 ? "is-pos" : "is-neg"],
        ["\u015ar. RSI (14)", fmtNum(avgRsi, 1), ""],
        ["Zapisane alerty", String(savedSets.length), ""],
      ];
      kpiHost.innerHTML = cards
        .map(([lbl, val, cls]) => `<div class="ultra-kpi-card"><div class="ultra-kpi-label">${lbl}</div><div class="ultra-kpi-val ${cls}">${val}</div></div>`)
        .join("");
    }

    const tbody = el("alert-results-body");
    if (!tbody) return;
    if (!lastScan.matches.length) {
      tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:#94a3b8;">\u017badna sp\u00f3\u0142ka nie spe\u0142nia obecnie wszystkich warunk\u00f3w \u2014 poluzuj progi lub prze\u0142\u0105cz tryb na OR.</td></tr>';
      return;
    }

    tbody.innerHTML = lastScan.matches
      .map(({ company: c }) => {
        const upCls = toFiniteNum(c.upside_pro_pct) >= 0 ? "is-pos" : "is-neg";
        const emaCls = toFiniteNum(c.dist_ema200_pct) >= 0 ? "is-pos" : "is-neg";
        return (
          `<tr>`
          + `<td><b>${c.ticker}</b></td>`
          + `<td>${c.name || ""}</td>`
          + `<td>${c.sector_16 || "\u2014"}</td>`
          + `<td>${fmtNum(c.price, 2)} z\u0142</td>`
          + `<td class="${upCls}">${fmtSigned(c.upside_pro_pct, 1, "%")}</td>`
          + `<td>${fmtNum(c.rsi_14, 1)}</td>`
          + `<td class="${emaCls}">${fmtSigned(c.dist_ema200_pct, 1, "%")}</td>`
          + `<td>${fmtNum(c.pe, 1, "x")}</td>`
          + `<td>${c.piotroski_f_score ?? "\u2014"}/9</td>`
          + `<td><a class="ultra-link-pill" href="charts.html?ticker=${encodeURIComponent(c.ticker)}">Wykres</a><a class="ultra-link-pill" href="stocks.html?ticker=${encodeURIComponent(c.ticker)}">Wycena</a></td>`
          + `</tr>`
        );
      })
      .join("");
  }

  // Delegated events (zero listener leaks)
  el("alert-presets-bar")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-preset-id]");
    if (!btn) return;
    const preset = BUILTIN_ALERT_PRESETS.find((p) => p.id === btn.dataset.presetId);
    if (!preset) return;
    activeRules = preset.rules.map((r) => ({ ...r }));
    const combEl = el("alert-combinator");
    if (combEl) combEl.value = preset.combinator;
    renderRulesEditor();
    runScanAndRender();
  });

  el("alert-rules-list")?.addEventListener("change", (ev) => {
    const target = ev.target;
    const idx = Number(target.dataset.ruleIdx);
    const prop = target.dataset.ruleProp;
    if (!Number.isInteger(idx) || !activeRules[idx] || !prop) return;
    if (prop === "field" || prop === "op") {
      activeRules[idx][prop] = target.value;
      if (prop === "op" && target.value === "between" && activeRules[idx].valueMax === undefined) {
        activeRules[idx].valueMax = Number(activeRules[idx].value) + 10;
      }
      renderRulesEditor();
    } else {
      activeRules[idx][prop] = Number(target.value);
    }
    runScanAndRender();
  });

  el("alert-rules-list")?.addEventListener("click", (ev) => {
    const delBtn = ev.target.closest("[data-rule-del]");
    if (!delBtn) return;
    const idx = Number(delBtn.dataset.ruleDel);
    if (!Number.isInteger(idx) || activeRules.length <= 1) return;
    activeRules.splice(idx, 1);
    renderRulesEditor();
    runScanAndRender();
  });

  el("alert-add-rule-btn")?.addEventListener("click", () => {
    const nextField = ALERT_FIELDS[activeRules.length % ALERT_FIELDS.length];
    activeRules.push({ field: nextField.id, op: "gt", value: nextField.defaultVal });
    renderRulesEditor();
    runScanAndRender();
  });

  el("alert-scan-btn")?.addEventListener("click", runScanAndRender);
  for (const id of ["alert-combinator", "alert-sector-filter", "alert-index-filter", "alert-sort-by"]) {
    el(id)?.addEventListener("change", runScanAndRender);
  }

  el("alert-save-btn")?.addEventListener("click", () => {
    const nameInput = el("alert-save-name");
    const name = String(nameInput?.value || "").trim() || `Alert #${savedSets.length + 1}`;
    const combinator = el("alert-combinator")?.value || "AND";
    const entry = {
      name,
      combinator,
      rules: activeRules.map((r) => ({ ...r })),
      savedAt: new Date().toISOString().slice(0, 10),
    };
    savedSets = savedSets.filter((s) => s.name !== name);
    savedSets.unshift(entry);
    persistSavedSets(savedSets);
    if (nameInput) nameInput.value = "";
    renderSavedPills();
    runScanAndRender();
  });

  el("alert-saved-list")?.addEventListener("click", (ev) => {
    const loadBtn = ev.target.closest("[data-saved-load]");
    if (loadBtn) {
      const idx = Number(loadBtn.dataset.savedLoad);
      const item = savedSets[idx];
      if (!item) return;
      activeRules = item.rules.map((r) => ({ ...r }));
      const combEl = el("alert-combinator");
      if (combEl) combEl.value = item.combinator || "AND";
      renderRulesEditor();
      runScanAndRender();
      return;
    }
    const delBtn = ev.target.closest("[data-saved-del]");
    if (delBtn) {
      const idx = Number(delBtn.dataset.savedDel);
      if (!Number.isInteger(idx)) return;
      savedSets.splice(idx, 1);
      persistSavedSets(savedSets);
      renderSavedPills();
      runScanAndRender();
    }
  });

  el("alert-export-csv-btn")?.addEventListener("click", () => {
    if (!lastScan) return;
    const csv = exportScanResultsToCsv(lastScan);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hetman_alert_scan.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  renderPresetChips();
  renderRulesEditor();
  renderSavedPills();

  fetch("data/stocks_bundle.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((bundle) => {
      if (!bundle || !Array.isArray(bundle.companies)) return;
      companies = bundle.companies;

      const secSel = el("alert-sector-filter");
      if (secSel) {
        const secs = Array.from(new Set(companies.map((c) => c.sector_16).filter(Boolean))).sort();
        secSel.innerHTML = '<option value="ALL">Wszystkie sektory</option>'
          + secs.map((s) => `<option value="${s}">${s}</option>`).join("");
      }

      const idxSel = el("alert-index-filter");
      if (idxSel) {
        const idxs = Array.from(new Set(companies.map((c) => c.index_group).filter(Boolean))).sort();
        idxSel.innerHTML = '<option value="ALL">Wszystkie indeksy</option>'
          + idxs.map((s) => `<option value="${s}">${s}</option>`).join("");
      }

      runScanAndRender();
    })
    .catch(() => {
      const statusEl = el("alert-status-bar");
      if (statusEl) statusEl.textContent = "Nie uda\u0142o si\u0119 wczyta\u0107 data/stocks_bundle.json.";
    });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountUltraAlertScanner());
  } else {
    mountUltraAlertScanner();
  }
}
