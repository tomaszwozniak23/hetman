/**
 * HETMAN X-CARD EXPORTER (1200x675 px, 16:9)
 * Generuje gotowe, ostre karty PNG w stylu Obsidian / Financial Times:
 *  1) Karta Spolki GPW (Kurs, Wartosc godziwa 12M, Konsensus BM, KPI)
 *  2) Karta Fact-Checkera (Werdykt, Zgodnosc %, Fakty vs Teza, Red Flags)
 */
(function () {
  "use strict";

  const W = 1200;
  const H = 675;

  function toNum(v) {
    const n = Number(v);
    return v !== null && v !== undefined && v !== "" && Number.isFinite(n) ? n : null;
  }
  function fmt(v, d = 2, suf = "") {
    const n = toNum(v);
    if (n === null) return "-";
    return `${n.toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d })}${suf}`;
  }
  function fmtSigned(v, d = 1, suf = "%") {
    const n = toNum(v);
    if (n === null) return "-";
    return `${n > 0 ? "+" : ""}${fmt(n, d, suf)}`;
  }

  function wrapLines(ctx, text, maxW, maxLines = 2) {
    const words = String(text || "").split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    if (lines.length === maxLines && words.length > 0) {
      const last = lines[maxLines - 1];
      if (ctx.measureText(last).width > maxW) {
        lines[maxLines - 1] = last.slice(0, Math.max(4, last.length - 4)) + "...";
      }
    }
    return lines;
  }

  function drawBaseFrame(ctx, subtitleRight) {
    // Tlo Obsidian
    ctx.fillStyle = "#080b10";
    ctx.fillRect(0, 0, W, H);

    // Subtelna siatka techniczna
    ctx.strokeStyle = "rgba(255,255,255,0.025)";
    ctx.lineWidth = 1;
    for (let x = 60; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 60; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Zlota belka gorna (3px) + obramowanie redakcyjne
    ctx.fillStyle = "#c9a86a";
    ctx.fillRect(0, 0, W, 4);
    ctx.strokeStyle = "#1f2532";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // Masthead
    ctx.fillStyle = "#c9a86a";
    ctx.font = "700 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("HETMAN // GPW QUANT TERMINAL", 52, 62);

    ctx.fillStyle = "#7e8b9e";
    ctx.textAlign = "right";
    ctx.font = "600 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(subtitleRight, W - 52, 62);
    ctx.textAlign = "left";

    ctx.strokeStyle = "#1d2330";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(52, 76); ctx.lineTo(W - 52, 76); ctx.stroke();

    // Stopka
    ctx.strokeStyle = "#1d2330";
    ctx.beginPath(); ctx.moveTo(52, H - 62); ctx.lineTo(W - 52, H - 62); ctx.stroke();
    ctx.fillStyle = "#64748b";
    ctx.font = "500 11.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("hetman.tomaszwozniak24.workers.dev  |  Hetman Quant v9.0.1", 52, H - 38);
    ctx.textAlign = "right";
    ctx.fillText("Material edukacyjno-analityczny. Nie stanowi rekomendacji inwestycyjnej.", W - 52, H - 38);
    ctx.textAlign = "left";
  }

  function renderCompanyCardCanvas(company, detail) {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const dt = company.as_of_date || detail?.payload?.as_of_date || "";
    drawBaseFrame(ctx, `GPW: ${company.ticker}  |  SESJA: ${dt}`);

    // Nazwa spolki + sektor
    ctx.fillStyle = "#f8fafc";
    ctx.font = "400 42px Georgia, 'Times New Roman', serif";
    ctx.fillText(`${company.name || company.ticker}`, 52, 130);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 14px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(`${company.ticker}  ·  ${company.index_group || "GPW"}  ·  ${company.sector_16 || ""}`.toUpperCase(), 52, 158);

    // Kurs po prawej
    const ch1d = toNum(company.perf_1d_pct ?? company.change_1d_pct);
    ctx.textAlign = "right";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 40px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(fmt(company.price, 2, " PLN"), W - 52, 132);
    ctx.fillStyle = ch1d === null ? "#94a3b8" : ch1d >= 0 ? "#26a69a" : "#ef5350";
    ctx.font = "700 16px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(`1D: ${fmtSigned(ch1d, 2, "%")}   |   1R: ${fmtSigned(company.perf_1y_pct, 1, "%")}`, W - 52, 160);
    ctx.textAlign = "left";

    // Srodkowy blok 2 kolumny: Lewa = Wartosc godziwa Hetman (12M), Prawa = Konsensus BM & Rating
    const rating = String(company.rating || "BRAK").toUpperCase();
    const fvPro = toNum(company.fv_pro_12m);
    const upPro = toNum(company.upside_pro_pct);
    const isSpecial = ["DISTRESS", "PIPELINE", "AUDYT", "BRAK DANYCH"].includes(rating) || fvPro === null;

    // Karta Lewa (Wycena Hetman)
    ctx.fillStyle = "#0e131b";
    ctx.fillRect(52, 190, 536, 178);
    ctx.strokeStyle = "#252d3c";
    ctx.lineWidth = 1;
    ctx.strokeRect(52, 190, 536, 178);
    ctx.fillStyle = "#c9a86a";
    ctx.fillRect(52, 190, 4, 178);

    ctx.fillStyle = "#c9a86a";
    ctx.font = "700 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("WARTOSC GODZIWA HETMAN (12M)", 76, 220);

    if (isSpecial) {
      ctx.fillStyle = "#e2c285";
      ctx.font = "700 28px 'JetBrains Mono', Consolas, monospace";
      const lbl = rating === "PIPELINE" ? "MODEL PROJEKTOWY (rNPV)" : rating === "DISTRESS" ? "BRAK WYCENY (DISTRESS)" : "WYMAGA AUDYTU";
      ctx.fillText(lbl, 76, 270);
      const note = (detail?.payload?.audit_flags || [])[0] || "Spolka poza standardowym modelem DCF — sprawdz zakladke Audyt.";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "400 14px Inter, Segoe UI, sans-serif";
      const ls = wrapLines(ctx, note, 486, 2);
      ls.forEach((l, idx) => ctx.fillText(l, 76, 308 + idx * 22));
    } else {
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 44px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(fmt(fvPro, 2, " PLN"), 76, 278);

      ctx.fillStyle = upPro !== null && upPro >= 0 ? "#26a69a" : "#ef5350";
      ctx.font = "700 22px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(fmtSigned(upPro, 1, "%"), 76, 314);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 13px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(`Strefa MoS: ${fmt(company.mos_low, 2)} - ${fmt(company.mos_high, 2, " PLN")}   |   3Y CAGR: ${fmtSigned(company.cagr_3y_pct, 1, "%")}`, 76, 348);
    }

    // Karta Prawa (Konsensus BM + Rating + Tech Gate)
    ctx.fillStyle = "#0e131b";
    ctx.fillRect(612, 190, 536, 178);
    ctx.strokeStyle = "#252d3c";
    ctx.strokeRect(612, 190, 536, 178);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("KONSENSUS DOMOW MAKLERSKICH & WERDYKT", 636, 220);

    const tp = toNum(company.target_price);
    const tpUp = toNum(company.target_upside_pct);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 32px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(tp !== null ? fmt(tp, 2, " PLN") : "Brak konsensusu", 636, 268);

    if (tpUp !== null) {
      ctx.fillStyle = tpUp >= 0 ? "#26a69a" : "#ef5350";
      ctx.font = "700 16px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(`Potencjal BM: ${fmtSigned(tpUp, 1, "%")} (${company.analyst_rating || "—"})`, 636, 298);
    }

    // Pill ratingu
    const ratCol = /DYSKONTO|KUP|AKUMUL/.test(rating) ? "#089981" : /PREMIA|UNIK|DISTRESS|AUDYT/.test(rating) ? "#ef5350" : "#c9a86a";
    ctx.fillStyle = ratCol;
    ctx.fillRect(636, 320, 170, 30);
    ctx.fillStyle = "#080b10";
    ctx.font = "700 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(`STATUS: ${rating}`, 648, 340);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(`Tech Gate: ${company.tech_gate_status || "N/D"}`, 824, 340);

    // Dolna siatka 6 KPI (dla bankow: NIM, C/I, ROE, C/WK, DY, MCap; dla reszty: C/Z, C/WK, ROE, DY, Piotroski, MCap)
    const bm = detail?.bank_metrics || null;
    const kpis = bm
      ? [
          ["MARZA ODSETKOWA (NIM)", fmt(bm.nim_pct, 2, "%")],
          ["KOSZTY / DOCHODY (C/I)", fmt(bm.ci_pct, 1, "%")],
          ["RENTOWNOSC ROE", fmt(bm.roe_pct ?? company.roe_pct, 1, "%")],
          ["CENA / WK (P/BV)", fmt(company.pb, 2, "x")],
          ["STOPA DYWIDENDY", fmt(company.div_yield_pct, 2, "%")],
          ["KAPITALIZACJA", fmt(company.mcap_mln, 0, " mln")],
        ]
      : [
          ["CENA / ZYSK (C/Z)", fmt(company.pe, 1, "x")],
          ["CENA / WK (C/WK)", fmt(company.pb, 2, "x")],
          ["RENTOWNOSC ROE", fmt(company.roe_pct, 1, "%")],
          ["STOPA DYWIDENDY", fmt(company.div_yield_pct, 2, "%")],
          ["PIOTROSKI F-SCORE", company.piotroski_f_score != null ? `${company.piotroski_f_score} / 9` : "-"],
          ["RSI (14) / EMA200", `${fmt(company.rsi_14, 0)}  /  ${fmtSigned(company.dist_ema200_pct, 0, "%")}`],
        ];

    const colW = (W - 104 - 50) / 6;
    kpis.forEach(([lbl, val], idx) => {
      const x = 52 + idx * (colW + 10);
      const y = 400;
      ctx.fillStyle = "#0e131b";
      ctx.fillRect(x, y, colW, 92);
      ctx.strokeStyle = "#1f2634";
      ctx.strokeRect(x, y, colW, 92);
      ctx.fillStyle = "#7b8799";
      ctx.font = "700 10px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(lbl, x + 12, y + 26);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 20px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(val, x + 12, y + 66);
    });

    // Pasek zakresu 52T na dole
    const lo52 = toNum(company.low_52w);
    const hi52 = toNum(company.high_52w);
    const px = toNum(company.price);
    if (lo52 && hi52 && hi52 > lo52 && px) {
      const pct = Math.max(0, Math.min(1, (px - lo52) / (hi52 - lo52)));
      ctx.fillStyle = "#7b8799";
      ctx.font = "600 12px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(`ZAKRES 52 TYGODNI:  ${fmt(lo52, 2, " PLN")}  —  ${fmt(hi52, 2, " PLN")}  (pozycja: ${(pct * 100).toFixed(0)}%)`, 52, 534);
      ctx.fillStyle = "#1a202c";
      ctx.fillRect(52, 548, W - 104, 8);
      ctx.fillStyle = "#c9a86a";
      ctx.fillRect(52, 548, (W - 104) * pct, 8);
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.arc(52 + (W - 104) * pct, 552, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    return canvas;
  }

  function renderFactCheckCardCanvas(report) {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const c = report.company;
    drawBaseFrame(ctx, `HETMAN FACT-CHECKER  |  ${c.ticker} (${c.as_of_date || ""})`);

    const scoreCol = report.pct >= 72 ? "#26a69a" : report.pct >= 48 ? "#e2c285" : "#ef5350";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "400 34px Georgia, 'Times New Roman', serif";
    ctx.fillText(`Audyt tezy: ${c.name} (${c.ticker})`, 52, 126);

    ctx.fillStyle = scoreCol;
    ctx.font = "700 18px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(report.verdictTitle, 52, 158);

    // Wynik procentowy po prawej
    ctx.textAlign = "right";
    ctx.fillStyle = "#7b8799";
    ctx.font = "700 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("ZGODNOSC Z DANYMI", W - 52, 108);
    ctx.fillStyle = scoreCol;
    ctx.font = "700 48px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(`${report.pct}%`, W - 52, 156);
    ctx.textAlign = "left";

    // Top 4 punkty matrycy
    const topChecks = (report.checks || []).slice(0, 4);
    topChecks.forEach((ck, idx) => {
      const y = 186 + idx * 72;
      ctx.fillStyle = "#0e131b";
      ctx.fillRect(52, y, W - 104, 62);
      ctx.strokeStyle = "#1f2634";
      ctx.strokeRect(52, y, W - 104, 62);

      const stCol = ck.status === "POTWIERDZONE" ? "#26a69a" : /FALSZ|FAŁSZ|SPRZECZ|NACIAG|NACIĄG/i.test(ck.status) ? "#ef5350" : "#e2c285";
      ctx.fillStyle = stCol;
      ctx.fillRect(52, y, 4, 62);
      ctx.font = "700 11px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(`[${ck.status}] ${ck.area.toUpperCase()}`, 72, y + 23);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 14px Inter, Segoe UI, sans-serif";
      const line = wrapLines(ctx, ck.title, W - 150, 1)[0] || ck.title;
      ctx.fillText(line, 72, y + 46);
    });

    // Red Flags na dole
    const rfs = (report.redFlags || []).slice(0, 2);
    if (rfs.length) {
      ctx.fillStyle = "#180f12";
      ctx.fillRect(52, 486, W - 104, 108);
      ctx.strokeStyle = "#4c1d24";
      ctx.strokeRect(52, 486, W - 104, 108);
      ctx.fillStyle = "#f87171";
      ctx.font = "700 12px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(`CZEGO AUTOR NIE POWIEDZIAL (RED FLAGS: ${report.redFlags.length})`, 72, 512);
      ctx.fillStyle = "#e2c6ca";
      ctx.font = "400 13.5px Inter, Segoe UI, sans-serif";
      rfs.forEach((rf, i) => {
        const line = wrapLines(ctx, `! ${rf}`, W - 150, 1)[0] || rf;
        ctx.fillText(line, 72, 540 + i * 26);
      });
    } else {
      ctx.fillStyle = "#0d1715";
      ctx.fillRect(52, 486, W - 104, 70);
      ctx.strokeStyle = "#164e3f";
      ctx.strokeRect(52, 486, W - 104, 70);
      ctx.fillStyle = "#26a69a";
      ctx.font = "700 14px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText("BRAK KRYTYCZNYCH RED FLAGOW W BAZIE HETMANA (FCF, DLUG, INSIDERZY MAR).", 72, 526);
    }

    return canvas;
  }

  function openExportModal(canvas, filename) {
    let modal = document.getElementById("hetman-xcard-modal");
    if (modal) modal.remove();
    modal = document.createElement("div");
    modal.id = "hetman-xcard-modal";
    modal.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(4,6,10,0.86);display:flex;align-items:center;justify-content:center;padding:20px;";
    const dataUrl = canvas.toDataURL("image/png");

    modal.innerHTML = `
      <div style="background:#0c0f15;border:1px solid #2b3240;border-top:3px solid #c9a86a;max-width:920px;width:100%;padding:18px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <div style="font:700 10.5px monospace;letter-spacing:0.14em;color:#c9a86a;text-transform:uppercase;">EKSPORT GRAFIKI NA X / LINKEDIN (1200 x 675 PX)</div>
            <div style="font-size:13px;color:#94a3b8;margin-top:2px;">Kliknij "Kopiuj obraz", a potem wklej Ctrl+V bezposrednio w posta na X.</div>
          </div>
          <button type="button" id="hx-close" style="background:transparent;border:1px solid #2b3240;color:#cbd5e1;padding:6px 11px;cursor:pointer;">Zamknij</button>
        </div>
        <img src="${dataUrl}" alt="Karta Hetman na X" style="width:100%;height:auto;border:1px solid #1e2430;display:block;" />
        <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
          <button type="button" id="hx-copy" style="padding:9px 16px;border:1px solid #394152;background:#141923;color:#e2c285;font:700 12px monospace;text-transform:uppercase;cursor:pointer;">Kopiuj obraz do schowka</button>
          <a id="hx-dl" href="${dataUrl}" download="${filename}" style="padding:9px 18px;border:1px solid #c9a86a;background:#c9a86a;color:#090b10;font:700 12px monospace;text-transform:uppercase;text-decoration:none;">Pobierz PNG (1200x675)</a>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById("hx-close")?.addEventListener("click", () => modal.remove());
    document.getElementById("hx-copy")?.addEventListener("click", async (ev) => {
      try {
        const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
        if (blob && navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
          ev.target.textContent = "Skopiowano! Wklej Ctrl+V na X";
        } else {
          ev.target.textContent = "Uzyj przycisku Pobierz PNG";
        }
      } catch {
        ev.target.textContent = "Przegladarka zablokowala schowek — pobierz PNG";
      }
    });
  }

  window.HetmanXCard = {
    exportCompany(company, detail) {
      if (!company) return;
      const canvas = renderCompanyCardCanvas(company, detail);
      openExportModal(canvas, `hetman-${String(company.ticker || "gpw").toLowerCase()}-card.png`);
    },
    exportFactCheck(report) {
      if (!report?.company) return;
      const canvas = renderFactCheckCardCanvas(report);
      openExportModal(canvas, `hetman-factcheck-${String(report.company.ticker || "gpw").toLowerCase()}.png`);
    },
  };
})();
