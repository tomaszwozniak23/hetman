/**
 * HETMAN Home Product Showcase — przelacznik 2x Retina podgladow + szybkie linki
 */
function initHomeShowcase() {
  const root = document.getElementById("podglad-terminala");
  if (!root || root.dataset.bound === "1") return;
  root.dataset.bound = "1";

  const tabs = Array.from(root.querySelectorAll(".hetman-sc-tab"));
  const slides = Array.from(root.querySelectorAll(".hetman-sc-slide"));
  const urlEl = root.querySelector("#sc-chrome-url");
  const linkEl = root.querySelector("#sc-chrome-open");
  const titleEl = root.querySelector("#sc-cap-title");
  const descEl = root.querySelector("#sc-cap-desc");
  const linksRow = root.querySelector("#sc-quick-links");

  function activate(key) {
    const tab = tabs.find((t) => t.dataset.scKey === key) || tabs[0];
    if (!tab) return;
    tabs.forEach((t) => {
      const act = t === tab;
      t.classList.toggle("is-active", act);
      t.setAttribute("aria-selected", String(act));
    });
    slides.forEach((s) => {
      s.classList.toggle("is-active", s.dataset.scSlide === tab.dataset.scKey);
    });
    if (urlEl) urlEl.textContent = tab.dataset.scUrl || "";
    if (linkEl) linkEl.setAttribute("href", tab.dataset.scHref || "stocks.html");
    if (titleEl) titleEl.textContent = tab.dataset.scTitle || "";
    if (descEl) descEl.textContent = tab.dataset.scDesc || "";

    if (linksRow) {
      const raw = tab.dataset.scLinks || "";
      const items = raw
        .split("|")
        .map((pair) => pair.split("::"))
        .filter((p) => p.length === 2 && p[0] && p[1]);
      linksRow.innerHTML = items
        .map(([label, href]) => `<a class="sc-pill-link" href="${href}">${label} &rarr;</a>`)
        .join("");
    }
  }

  root.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".hetman-sc-tab");
    if (btn) activate(btn.dataset.scKey);
  });

  if (tabs[0]) activate(tabs[0].dataset.scKey);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initHomeShowcase);
} else {
  initHomeShowcase();
}
