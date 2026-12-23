function updateControl(control) {
  const trigger = control.querySelector("[data-range-trigger]");
  const clear = control.querySelector("[data-range-clear]");
  const inputs = [...control.querySelectorAll('input[type="number"]')];
  const unit = control.dataset.rangeUnit || "";
  const label = control.dataset.rangeLabel || "Zakres";
  const min = inputs.length > 1 ? inputs[0].value.trim() : control.dataset.rangeBound === "min" ? inputs[0]?.value.trim() : "";
  const max = inputs.length > 1 ? inputs[1].value.trim() : control.dataset.rangeBound === "max" ? inputs[0]?.value.trim() : "";
  const active = Boolean(min || max);
  let text = label;
  if (min && max) text = `${label} ${min}–${max}${unit}`;
  else if (min) text = `${label} ≥ ${min}${unit}`;
  else if (max) text = `${label} ≤ ${max}${unit}`;
  if (trigger.firstChild) trigger.firstChild.textContent = text;
  trigger.classList.toggle("is-active", active);
  trigger.setAttribute("aria-label", text);
  clear.hidden = !active;
}

export function syncRangeFilterPopovers(root = document) {
  root.querySelectorAll(".stocks-range-control").forEach(updateControl);
}

export function initializeRangeFilterPopovers(root = document) {
  const controls = [...root.querySelectorAll(".stocks-range-control")];
  if (!controls.length) return;
  const closeAll = () => controls.forEach((control) => {
    const trigger = control.querySelector("[data-range-trigger]");
    const popover = control.querySelector(".stocks-range-popover");
    popover.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  });
  controls.forEach((control) => {
    const trigger = control.querySelector("[data-range-trigger]");
    const clear = control.querySelector("[data-range-clear]");
    const popover = control.querySelector(".stocks-range-popover");
    const inputs = [...control.querySelectorAll('input[type="number"]')];
    trigger.addEventListener("click", () => {
      const opening = popover.hidden;
      closeAll();
      popover.hidden = !opening;
      trigger.setAttribute("aria-expanded", String(opening));
    });
    clear.addEventListener("click", () => {
      inputs.forEach((input) => {
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      closeAll();
    });
    inputs.forEach((input) => input.addEventListener("input", () => updateControl(control)));
  });
  root.addEventListener("click", (event) => {
    if (!event.target.closest(".stocks-range-control")) closeAll();
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAll();
  });
}
