const OPERATORS = [
  ["gt", "Powyżej (>)"],
  ["lt", "Poniżej (<)"],
  ["between", "Między (od–do)"],
];

function normalizeOptions(values) {
  return (typeof values === "function" ? values() : values || []).map((item) => (
    typeof item === "object" && item !== null
      ? { value: String(item.value ?? ""), label: String(item.label ?? item.value ?? "") }
      : { value: String(item), label: String(item) }
  ));
}

function filterHasValue(definition, rule) {
  if (definition.type === "boolean") return Boolean(rule.enabled);
  if (definition.type === "select") return rule.value !== "";
  if (rule.operator === "between") return rule.value !== "" || rule.upper !== "";
  return rule.value !== "";
}

export function mountFilterBuilder({
  container,
  toggleButton,
  panel,
  catalogRoot,
  activeRoot,
  definitions,
  getFilters,
  addFilter,
  updateFilter,
  removeFilter,
  onChange,
}) {
  const definitionById = new Map(definitions.map((item) => [item.id, item]));

  function updateCount() {
    const count = getFilters().filter((rule) => {
      const definition = definitionById.get(rule.id);
      return definition && filterHasValue(definition, rule);
    }).length;
    const badge = toggleButton.querySelector("[data-filter-count]");
    badge.textContent = String(count);
    badge.hidden = count === 0;
    toggleButton.classList.toggle("has-filters", count > 0);
    toggleButton.setAttribute("aria-label", `Filtry i wskaźniki · ${count} aktywnych`);
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggleButton.setAttribute("aria-expanded", String(open));
  }

  function renderCatalog() {
    catalogRoot.replaceChildren();
    const categories = [...new Set(definitions.map((item) => item.category))];
    for (const category of categories) {
      const section = document.createElement("section");
      section.className = "filter-builder-category";
      const heading = document.createElement("h3");
      heading.textContent = category;
      const list = document.createElement("div");
      list.className = "filter-builder-options";
      for (const definition of definitions.filter((item) => item.category === category)) {
        const existing = getFilters().some((rule) => rule.id === definition.id);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "filter-builder-option";
        button.dataset.addFilter = definition.id;
        button.disabled = existing;
        const label = document.createElement("span");
        label.textContent = definition.label;
        if (definition.unit) {
          const unit = document.createElement("small");
          unit.textContent = definition.unit;
          label.append(" ", unit);
        }
        const add = document.createElement("b");
        add.setAttribute("aria-hidden", "true");
        add.textContent = existing ? "✓" : "+";
        button.append(label, add);
        list.append(button);
      }
      section.append(heading, list);
      catalogRoot.append(section);
    }
  }

  function appendOperator(select, rule) {
    for (const [value, label] of OPERATORS) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = rule.operator === value;
      select.append(option);
    }
  }

  function appendValueInput(parent, definition, rule, which, placeholder) {
    const label = document.createElement("label");
    label.className = "filter-builder-value";
    const caption = document.createElement("span");
    caption.textContent = placeholder;
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.inputMode = "decimal";
    input.placeholder = placeholder;
    input.value = rule[which] ?? "";
    input.dataset.filterId = definition.id;
    input.dataset.filterValue = which;
    input.setAttribute("aria-label", `${definition.label} · ${placeholder}`);
    label.append(caption, input);
    parent.append(label);
  }

  function renderRule(definition, rule) {
    const pill = document.createElement("div");
    pill.className = "scanner-active-filter";
    pill.dataset.filterId = definition.id;
    const title = document.createElement("strong");
    title.textContent = definition.label;
    pill.append(title);

    if (definition.type === "number") {
      const operator = document.createElement("select");
      operator.className = "filter-builder-operator";
      operator.dataset.filterId = definition.id;
      operator.dataset.filterOperator = "";
      operator.setAttribute("aria-label", `Operator ${definition.label}`);
      appendOperator(operator, rule);
      pill.append(operator);
      if (rule.operator === "between") {
        appendValueInput(pill, definition, rule, "value", "Od");
        appendValueInput(pill, definition, rule, "upper", "Do");
      } else {
        appendValueInput(pill, definition, rule, "value", "Wartość");
      }
    } else if (definition.type === "select") {
      const select = document.createElement("select");
      select.className = "filter-builder-select";
      select.dataset.filterId = definition.id;
      select.dataset.filterValue = "value";
      select.setAttribute("aria-label", definition.label);
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Wybierz…";
      select.append(placeholder);
      const options = normalizeOptions(definition.options);
      if (rule.value && !options.some((option) => option.value === String(rule.value))) {
        options.push({ value: String(rule.value), label: String(rule.value) });
      }
      for (const item of options) {
        const option = document.createElement("option");
        option.value = item.value;
        option.textContent = item.label;
        option.selected = item.value === String(rule.value ?? "");
        select.append(option);
      }
      pill.append(select);
    } else if (definition.type === "boolean") {
      const label = document.createElement("label");
      label.className = "filter-builder-boolean";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(rule.enabled);
      input.dataset.filterId = definition.id;
      input.dataset.filterEnabled = "";
      label.append(input, document.createTextNode(definition.toggleLabel || "Włącz"));
      pill.append(label);
    }

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "filter-builder-remove";
    remove.dataset.removeFilter = definition.id;
    remove.setAttribute("aria-label", `Usuń filtr ${definition.label}`);
    remove.textContent = "×";
    pill.append(remove);
    return pill;
  }

  function renderActive() {
    activeRoot.replaceChildren();
    for (const rule of getFilters()) {
      const definition = definitionById.get(rule.id);
      if (definition) activeRoot.append(renderRule(definition, rule));
    }
    updateCount();
  }

  function onRuleInput(event, rerender) {
    const control = event.target.closest("[data-filter-id]");
    if (!control) return;
    const id = control.dataset.filterId;
    let patch;
    if (control.hasAttribute("data-filter-operator")) patch = { operator: control.value, upper: "" };
    else if (control.hasAttribute("data-filter-value")) patch = { [control.dataset.filterValue]: control.value };
    else if (control.hasAttribute("data-filter-enabled")) patch = { enabled: control.checked };
    else return;
    updateFilter(id, patch);
    if (rerender) renderActive();
    else updateCount();
    onChange();
  }

  toggleButton.addEventListener("click", () => setOpen(panel.hidden));
  panel.addEventListener("click", (event) => {
    if (event.target.closest("[data-filter-builder-close]")) {
      setOpen(false);
      return;
    }
    const button = event.target.closest("[data-add-filter]");
    if (!button || button.disabled) return;
    addFilter(button.dataset.addFilter);
    renderCatalog();
    renderActive();
    onChange();
  });
  activeRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-filter]");
    if (!button) return;
    removeFilter(button.dataset.removeFilter);
    renderCatalog();
    renderActive();
    onChange();
  });
  activeRoot.addEventListener("input", (event) => onRuleInput(event, false));
  activeRoot.addEventListener("change", (event) => {
    onRuleInput(event, event.target.matches("[data-filter-operator]"));
  });
  document.addEventListener("click", (event) => {
    if (!panel.hidden && !container.contains(event.target)) setOpen(false);
  });

  renderCatalog();
  renderActive();
  return { renderActive, renderCatalog, updateCount, setOpen };
}
