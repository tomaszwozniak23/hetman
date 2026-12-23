from __future__ import annotations

import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
BUILDER = (ROOT / "web" / "js" / "scanner_filter_builder.js").as_uri()


def test_blurring_a_value_does_not_cancel_removing_the_filter() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ mountFilterBuilder }} from "{BUILDER}";

class Element {{
  constructor() {{
    this.children = [];
    this.dataset = {{}};
    this.listeners = {{}};
    this.classList = {{ toggle() {{}} }};
    this.parent = null;
  }}
  append(...children) {{
    for (const child of children) {{ child.parent = this; this.children.push(child); }}
  }}
  replaceChildren(...children) {{
    this.children.forEach((child) => {{ child.parent = null; }});
    this.children = [];
    this.append(...children);
  }}
  addEventListener(name, callback) {{ this.listeners[name] = callback; }}
  setAttribute() {{}}
  hasAttribute(name) {{
    const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    return name.startsWith("data-") && Object.hasOwn(this.dataset, key);
  }}
  matches(selector) {{ return this.hasAttribute(selector.slice(1, -1)); }}
  closest(selector) {{ return this.matches(selector) ? this : this.parent?.closest(selector) || null; }}
  contains(child) {{
    for (let node = child; node; node = node.parent) if (node === this) return true;
    return false;
  }}
  emit(name, target) {{ this.listeners[name]({{ target }}); }}
}}
const find = (node, predicate) => predicate(node) ? node : node.children.map((child) => find(child, predicate)).find(Boolean);
globalThis.document = {{ createElement: () => new Element(), addEventListener() {{}} }};
const activeRoot = new Element();
const toggleButton = new Element();
toggleButton.querySelector = () => new Element();
let rules = [{{id: "price", operator: "gt", value: "", upper: ""}}];
const builder = mountFilterBuilder({{
  container: new Element(), toggleButton, panel: new Element(), catalogRoot: new Element(), activeRoot,
  definitions: [{{id: "price", label: "Kurs", category: "Dane", type: "number"}}],
  getFilters: () => rules, addFilter() {{}},
  updateFilter: (id, patch) => Object.assign(rules.find((rule) => rule.id === id), patch),
  removeFilter: (id) => {{ rules = rules.filter((rule) => rule.id !== id); }},
  onChange() {{}},
}});
const input = find(activeRoot, (element) => element.dataset.filterValue === "value");
const remove = find(activeRoot, (element) => element.dataset.removeFilter === "price");
input.value = "100";
activeRoot.emit("input", input);
activeRoot.emit("change", input);
if (activeRoot.contains(remove)) activeRoot.emit("click", remove);
assert.deepEqual(rules, []);

rules = [{{id: "price", operator: "gt", value: "10", upper: ""}}];
builder.renderActive();
const operator = find(activeRoot, (element) => Object.hasOwn(element.dataset, "filterOperator"));
operator.value = "between";
activeRoot.emit("change", operator);
assert.equal(rules[0].operator, "between");
assert.ok(find(activeRoot, (element) => element.dataset.filterValue === "upper"));
"""
    result = subprocess.run(
        ["node", "--input-type=module", "--eval", script],
        cwd=ROOT, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout
