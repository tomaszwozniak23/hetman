// web/js/bg_telemetry.js - Zywe, monochromatyczne kafelki telemetrii w tle (wykresy, swiat, procesy, liczenie, automatyzacja)

(function () {
  const canvas = document.getElementById("telemetry-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  let w = 0, h = 0, dpr = 1;
  let t = 0;

  // Losowy, deterministyczny szum do wykresow
  const seriesA = Array.from({ length: 42 }, (_, i) => 0.5 + Math.sin(i * 0.28) * 0.22 + Math.cos(i * 0.13) * 0.12);
  const seriesB = Array.from({ length: 28 }, (_, i) => ({
    o: 0.45 + Math.sin(i * 0.35) * 0.18,
    c: 0.48 + Math.sin(i * 0.35 + 0.5) * 0.18,
    h: 0.68 + Math.sin(i * 0.35) * 0.15,
    l: 0.30 + Math.sin(i * 0.35) * 0.15,
  }));

  const calcMetrics = [
    { k: "YTM_PL10Y", base: 6.18, step: 0.01 },
    { k: "MOD_DUR",   base: 4.82, step: 0.02 },
    { k: "FISHER_R",  base: 1.94, step: 0.01 },
    { k: "SPREAD_EU", base: 2.97, step: 0.02 },
    { k: "CONVEXITY", base: 28.4, step: 0.15 },
    { k: "VAR_95",    base: 1.42, step: 0.01 },
  ];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawTileFrame(x, y, tw, th, label, pulse) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.07 + pulse * 0.05})`;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, tw, th);

    // Narozniki celownicze
    const c = 6;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.22 + pulse * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
    ctx.moveTo(x + tw - c, y); ctx.lineTo(x + tw, y); ctx.lineTo(x + tw, y + c);
    ctx.moveTo(x, y + th - c); ctx.lineTo(x, y + th); ctx.lineTo(x + c, y + th);
    ctx.moveTo(x + tw - c, y + th); ctx.lineTo(x + tw, y + th); ctx.lineTo(x + tw, y + th - c);
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(label, x + 12, y + 18);
  }

  // Kafelek 1: WYKRESY (swiece + krzywa)
  function drawChartsTile(x, y, tw, th) {
    const pulse = (Math.sin(t * 0.018) + 1) * 0.5;
    drawTileFrame(x, y, tw, th, "01 // WYKRESY & KRZYWE", pulse);

    const padX = 16, padY = 34, cw = tw - padX * 2, ch = th - 50;
    // Swiece
    const step = cw / seriesB.length;
    for (let i = 0; i < seriesB.length; i++) {
      const idx = (i + Math.floor(t * 0.05)) % seriesB.length;
      const b = seriesB[idx];
      const cx = x + padX + i * step + step * 0.5;
      const yH = y + padY + (1 - b.h) * ch;
      const yL = y + padY + (1 - b.l) * ch;
      const yO = y + padY + (1 - b.o) * ch;
      const yC = y + padY + (1 - b.c) * ch;

      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath(); ctx.moveTo(cx, yH); ctx.lineTo(cx, yL); ctx.stroke();

      ctx.fillStyle = yC < yO ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.09)";
      ctx.fillRect(cx - 2.5, Math.min(yO, yC), 5, Math.max(3, Math.abs(yC - yO)));
    }

    // Zywa krzywa na wierzchu
    ctx.strokeStyle = "rgba(255,255,255,0.42)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < seriesA.length; i++) {
      const px = x + padX + (i / (seriesA.length - 1)) * cw;
      const wave = Math.sin(i * 0.25 + t * 0.025) * 0.14 + Math.cos(i * 0.11 - t * 0.012) * 0.10;
      const py = y + padY + (0.48 - wave) * ch;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Kafelek 2: SWIAT (obracajacy sie siatkowy glob + wezel Warszawa)
  function drawWorldTile(x, y, tw, th) {
    const pulse = (Math.sin(t * 0.02 + 1.4) + 1) * 0.5;
    drawTileFrame(x, y, tw, th, "02 // ŚWIAT & RYNKI", pulse);

    const cx = x + tw * 0.5;
    const cy = y + th * 0.54;
    const r = Math.min(tw, th) * 0.34;

    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

    // Rownolezniki
    for (let lat = -0.6; lat <= 0.6; lat += 0.3) {
      const ry = cy + lat * r;
      const rx = Math.sqrt(Math.max(0, 1 - lat * lat)) * r;
      ctx.strokeStyle = "rgba(255,255,255,0.09)";
      ctx.beginPath(); ctx.ellipse(cx, ry, rx, rx * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // Obracajace sie poludniki
    for (let m = 0; m < 6; m++) {
      const ang = (m / 6) * Math.PI + t * 0.008;
      const rx = Math.abs(Math.cos(ang)) * r;
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // Pulsujacy wezel Warszawa + polaczenia
    const wx = cx + Math.sin(t * 0.008 + 0.4) * r * 0.35;
    const wy = cy - r * 0.28;
    const ringR = 4 + ((t * 0.35) % 24);
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.5 - ringR / 48)})`;
    ctx.beginPath(); ctx.arc(wx, wy, ringR, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath(); ctx.arc(wx, wy, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // Kafelek 3: PROCESY & AUTOMATYZACJA (wezly i plynace impulsy)
  function drawAutomationTile(x, y, tw, th) {
    const pulse = (Math.sin(t * 0.022 + 2.8) + 1) * 0.5;
    drawTileFrame(x, y, tw, th, "03 // PROCESY & AUTOMATYZACJA", pulse);

    const nodes = [
      { x: x + tw * 0.16, y: y + th * 0.42, lbl: "FEED" },
      { x: x + tw * 0.44, y: y + th * 0.34, lbl: "ETL" },
      { x: x + tw * 0.44, y: y + th * 0.72, lbl: "CALC" },
      { x: x + tw * 0.78, y: y + th * 0.52, lbl: "SYNC" },
    ];
    const edges = [[0, 1], [0, 2], [1, 3], [2, 3]];

    edges.forEach(([a, b], idx) => {
      const n1 = nodes[a], n2 = nodes[b];
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(n1.x, n1.y); ctx.lineTo(n2.x, n2.y); ctx.stroke();

      // Plynacy impuls pakietu danych
      const prog = ((t * 0.012 + idx * 0.27) % 1);
      const px = n1.x + (n2.x - n1.x) * prog;
      const py = n1.y + (n2.y - n1.y) * prog;
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillRect(px - 2, py - 2, 4, 4);
    });

    nodes.forEach((n) => {
      ctx.fillStyle = "#050507";
      ctx.strokeStyle = "rgba(255,255,255,0.34)";
      ctx.fillRect(n.x - 20, n.y - 11, 40, 22);
      ctx.strokeRect(n.x - 20, n.y - 11, 40, 22);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.fillText(n.lbl, n.x - 13, n.y + 3);
    });
  }

  // Kafelek 4: LICZENIE (zywe obliczenia ilosciowe i macierze)
  function drawCalcTile(x, y, tw, th) {
    const pulse = (Math.sin(t * 0.025 + 4.1) + 1) * 0.5;
    drawTileFrame(x, y, tw, th, "04 // SILNIK OBLICZEŃ", pulse);

    ctx.font = '10.5px "JetBrains Mono", monospace';
    calcMetrics.forEach((m, i) => {
      const ry = y + 40 + i * 20;
      if (ry > y + th - 10) return;
      const val = m.base + Math.sin(t * 0.02 + i * 1.7) * m.step * 4;
      const isHot = Math.floor(t / 28) % calcMetrics.length === i;
      ctx.fillStyle = isHot ? "rgba(255,255,255,0.58)" : "rgba(255,255,255,0.24)";
      ctx.fillText(m.k, x + 14, ry);
      ctx.fillText(val.toFixed(2), x + tw - 54, ry);

      // Mikro-pasek obciazenia obliczen
      const bw = Math.max(8, Math.min(tw - 135, (tw - 135) * (0.35 + ((Math.sin(t * 0.03 + i) + 1) * 0.3))));
      ctx.fillStyle = isHot ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.09)";
      ctx.fillRect(x + 86, ry - 6, bw, 3);
    });
  }

  function frame() {
    ctx.clearRect(0, 0, w, h);

    // Prawa i dolna strefa telemetrii (zeby nie zaklocac tekstu Hero po lewej, ale mocno ozywic tlo)
    const rightStart = Math.max(w * 0.50, 520);
    const availW = w - rightStart - 28;
    if (w >= 900 && availW > 280) {
      const colW = (availW - 14) * 0.5;
      const rowH = Math.min(205, (h - 130) * 0.44);
      const topY = 92;
      drawChartsTile(rightStart, topY, colW, rowH);
      drawWorldTile(rightStart + colW + 14, topY, colW, rowH);
      drawAutomationTile(rightStart, topY + rowH + 14, colW, rowH);
      drawCalcTile(rightStart + colW + 14, topY + rowH + 14, colW, rowH);
    } else {
      // Na mniejszych ekranach dwa subtelne kafelki na dole
      const cw = w - 32;
      drawChartsTile(16, h - 220, cw, 180);
    }

    t += 1;
    if (!document.hidden) requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) requestAnimationFrame(frame); });
  requestAnimationFrame(frame);
})();