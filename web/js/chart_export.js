// HETMAN Chart Export — generator kart 1600x900 PNG (16:9 HiDPI pod X / LinkedIn)
const W = 1600;
const H = 900;
const BG = "#050608";
const PANEL = "#0b0d11";
const BORDER = "#222732";

let cachedLogoDataUrl = null;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function getHetmanLogoImage() {
  if (cachedLogoDataUrl) {
    try { return await loadImage(cachedLogoDataUrl); } catch { cachedLogoDataUrl = null; }
  }
  try {
    const res = await fetch("assets/hetman-logo.svg");
    if (res.ok) {
      let svgText = await res.text();
      if (!/width=/.test(svgText)) {
        svgText = svgText.replace("<svg", '<svg width="360" height="44"');
      }
      cachedLogoDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      return await loadImage(cachedLogoDataUrl);
    }
  } catch {}
  return null;
}

function drawRoundedRect(ctx, x, y, w, h, r = 0) {
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, w, h);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  }
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const s = String(text || "");
  if (ctx.measureText(s).width <= maxWidth) return s;
  let cut = s;
  while (cut.length > 4 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

async function captureChartDataUrl(chartEl) {
  if (!chartEl) return null;
  if (window.Plotly && chartEl.classList.contains("js-plotly-plot")) {
    return await window.Plotly.toImage(chartEl, {
      format: "png",
      width: 1480,
      height: 580,
      scale: 2,
    });
  }
  if (window.echarts) {
    const inst = window.echarts.getInstanceByDom(chartEl);
    if (inst) {
      return inst.getDataURL({
        type: "png",
        pixelRatio: 2,
        backgroundColor: PANEL,
      });
    }
  }
  const canvas = chartEl.querySelector("canvas");
  if (canvas) return canvas.toDataURL("image/png");
  return null;
}

export async function exportHetmanChartPng({
  chartEl,
  title = "Analiza statystyczna",
  subtitle = "",
  seriesTags = [],
  kpis = [],
  badge = null,
  footer = "",
}) {
  const chartUrl = await captureChartDataUrl(chartEl);
  if (!chartUrl) throw new Error("Nie udało się pobrać obrazu wykresu.");

  const [chartImg, logoImg] = await Promise.all([
    loadImage(chartUrl),
    getHetmanLogoImage(),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // 1. Tło i zewnętrzna rama
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 4);
  ctx.fill();
  ctx.stroke();

  // 2. Nagłówek z logo HETMAN + tagi serii
  const padX = 56;
  let cursorY = 54;

  if (logoImg) {
    const ratio = logoImg.naturalWidth && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 8;
    const logoH = 26;
    const logoW = Math.min(230, logoH * ratio);
    ctx.drawImage(logoImg, padX, cursorY, logoW, logoH);
    ctx.fillStyle = "#5b6475";
    ctx.font = "600 13px Inter, Segoe UI, sans-serif";
    ctx.fillText("/  MAKRO & STATYSTYKA RESEARCH", padX + logoW + 16, cursorY + 18);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 24px Inter, Segoe UI, sans-serif";
    ctx.fillText("HETMAN", padX, cursorY + 21);
    ctx.fillStyle = "#5b6475";
    ctx.font = "600 13px Inter, Segoe UI, sans-serif";
    ctx.fillText("/  MAKRO & STATYSTYKA RESEARCH", padX + 124, cursorY + 18);
  }

  // Pigułki wybranych serii po prawej
  if (seriesTags.length) {
    ctx.font = "600 12px Inter, Segoe UI, sans-serif";
    let rightX = W - padX;
    for (let i = seriesTags.length - 1; i >= 0; i--) {
      const tag = seriesTags[i];
      const label = truncateText(ctx, tag.name || tag, 170);
      const tw = ctx.measureText(label).width;
      const boxW = tw + 34;
      const bx = rightX - boxW;
      if (bx < 620) break;
      ctx.fillStyle = "#12151c";
      ctx.strokeStyle = "#262c38";
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, bx, cursorY - 2, boxW, 28, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tag.color || "#2962ff";
      ctx.beginPath();
      ctx.arc(bx + 13, cursorY + 12, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#dce2ec";
      ctx.fillText(label, bx + 24, cursorY + 16);
      rightX = bx - 8;
    }
  }

  // Linia oddzielająca nagłówek
  ctx.strokeStyle = "#1b1f29";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 96);
  ctx.lineTo(W - padX, 96);
  ctx.stroke();

  // 3. Tytuł i badge hipotezy
  cursorY = 132;
  ctx.fillStyle = "#f4f6f9";
  ctx.font = "700 25px Inter, Segoe UI, sans-serif";
  const maxTitleW = badge ? W - padX * 2 - 290 : W - padX * 2;
  ctx.fillText(truncateText(ctx, title, maxTitleW), padX, cursorY);

  if (badge?.text) {
    ctx.font = "600 13px Inter, Segoe UI, sans-serif";
    const bt = truncateText(ctx, badge.text, 260);
    const bw = ctx.measureText(bt).width + 24;
    const bx = W - padX - bw;
    ctx.fillStyle = badge.reject ? "rgba(0, 192, 135, 0.14)" : "#131720";
    ctx.strokeStyle = badge.reject ? "#00c087" : "#2b3240";
    drawRoundedRect(ctx, bx, cursorY - 22, bw, 30, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = badge.reject ? "#00c087" : "#c4c9d2";
    ctx.fillText(bt, bx + 12, cursorY - 2);
  }

  if (subtitle) {
    ctx.fillStyle = "#8b93a1";
    ctx.font = "400 13px Inter, Segoe UI, sans-serif";
    ctx.fillText(truncateText(ctx, subtitle, W - padX * 2), padX, cursorY + 22);
    cursorY += 32;
  } else {
    cursorY += 16;
  }

  // 4. Pasek KPI
  const shownKpis = kpis.slice(0, 6);
  if (shownKpis.length) {
    const gap = 10;
    const totalW = W - padX * 2;
    const cardW = (totalW - gap * (shownKpis.length - 1)) / shownKpis.length;
    const cardH = 56;
    shownKpis.forEach(([label, val], idx) => {
      const cx = padX + idx * (cardW + gap);
      ctx.fillStyle = "#101319";
      ctx.strokeStyle = "#202531";
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, cx, cursorY, cardW, cardH, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#8b93a1";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.fillText(truncateText(ctx, label, cardW - 20), cx + 12, cursorY + 20);

      ctx.fillStyle = "#f4f6f9";
      ctx.font = "700 17px Inter, Segoe UI, sans-serif";
      ctx.fillText(truncateText(ctx, val, cardW - 20), cx + 12, cursorY + 44);
    });
    cursorY += cardH + 16;
  }

  // 5. Obszar wykresu (zachowanie proporcji bez rozciągania)
  const footerY = H - 56;
  const chartBoxX = padX;
  const chartBoxY = cursorY;
  const chartBoxW = W - padX * 2;
  const chartBoxH = Math.max(260, footerY - chartBoxY - 16);

  ctx.fillStyle = "#08090c";
  ctx.strokeStyle = "#1b202a";
  drawRoundedRect(ctx, chartBoxX, chartBoxY, chartBoxW, chartBoxH, 3);
  ctx.fill();
  ctx.stroke();

  const innerPad = 10;
  const availW = chartBoxW - innerPad * 2;
  const availH = chartBoxH - innerPad * 2;
  const scale = Math.min(availW / chartImg.width, availH / chartImg.height);
  const drawW = chartImg.width * scale;
  const drawH = chartImg.height * scale;
  const drawX = chartBoxX + (chartBoxW - drawW) / 2;
  const drawY = chartBoxY + (chartBoxH - drawH) / 2;
  ctx.drawImage(chartImg, drawX, drawY, drawW, drawH);

  // Dyskretny znak wodny HETMAN w lewym górnym rogu wykresu
  ctx.save();
  ctx.globalAlpha = 0.22;
  if (logoImg) {
    const ratio = logoImg.naturalWidth && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 8;
    const wmH = 18;
    const wmW = wmH * ratio; ctx.drawImage(logoImg, chartBoxX + chartBoxW - wmW - 18, chartBoxY + chartBoxH - wmH - 14, wmW, wmH);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 16px Inter, Segoe UI, sans-serif";
    ctx.fillText("HETMAN", chartBoxX + chartBoxW - 96, chartBoxY + chartBoxH - 16);
  }
  ctx.restore();

  // 6. Stopka ze źródłem i datą
  const today = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = "#767f90";
  ctx.font = "400 12px Inter, Segoe UI, sans-serif";
  ctx.fillText(truncateText(ctx, footer || "Dane lokalne HETMAN · bez interpolacji brakujących obserwacji", 1040), padX, footerY + 14);
  const rightFoot = `HETMAN Terminal · Materiał analityczny · ${today}`;
  const rfw = ctx.measureText(rightFoot).width;
  ctx.fillText(rightFoot, W - padX - rfw, footerY + 14);

  // 7. Pobierz plik PNG
  const slug = String(title)
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48) || "wykres";

  const link = document.createElement("a");
  link.download = `hetman_${slug}_${today}.png`;
  link.href = canvas.toDataURL("image/png");
  document.body.append(link);
  link.click();
  link.remove();
}