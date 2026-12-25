from __future__ import annotations

import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"

VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}
MOJIBAKE_TOKENS = (
    "\ufffd", "Ã³", "Å‚", "Ä…", "Ä‡", "Ä™", "Å„", "Å›", "Åº", "Å¼",
    "â€”", "â€“", "â€ž", "â€ť", "Â·",
)


class StrictHTMLAuditor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.stack: list[tuple[str, int]] = []
        self.errors: list[str] = []
        self.ids: list[tuple[str, int]] = []
        self.local_refs: list[tuple[str, str, int]] = []
        self.inline_handlers: list[tuple[str, str, int]] = []
        self.has_charset_utf8 = False
        self.has_title = False
        self.in_title = False
        self.title_text = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        line = self.getpos()[0]
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if t == "meta" and attr_map.get("charset", "").lower() == "utf-8":
            self.has_charset_utf8 = True
        if t == "title":
            self.in_title = True

        if "id" in attr_map and attr_map["id"].strip():
            self.ids.append((attr_map["id"].strip(), line))

        for k, v in attrs:
            kl = k.lower()
            val = (v or "").strip()
            if kl.startswith("on"):
                self.inline_handlers.append((kl, f"<{t} {k}=\"{val[:50]}\">", line))
            if kl in ("href", "src") and val:
                if val.lower().startswith("javascript:"):
                    self.errors.append(f"L{line}: Forbidden javascript: URI in <{t} {k}>")
                elif not val.startswith(("http://", "https://", "mailto:", "tel:", "#", "data:")):
                    self.local_refs.append((kl, val, line))

        if t not in VOID_TAGS:
            self.stack.append((t, line))

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        line = self.getpos()[0]
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "meta" and attr_map.get("charset", "").lower() == "utf-8":
            self.has_charset_utf8 = True
        if "id" in attr_map and attr_map["id"].strip():
            self.ids.append((attr_map["id"].strip(), line))
        for k, v in attrs:
            kl = k.lower()
            val = (v or "").strip()
            if kl.startswith("on"):
                self.inline_handlers.append((kl, f"<{t} {k}=\"{val[:50]}\">", line))
            if kl in ("href", "src") and val:
                if val.lower().startswith("javascript:"):
                    self.errors.append(f"L{line}: Forbidden javascript: URI in <{t} {k}>")
                elif not val.startswith(("http://", "https://", "mailto:", "tel:", "#", "data:")):
                    self.local_refs.append((kl, val, line))

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        line = self.getpos()[0]
        if t == "title":
            self.in_title = False
            if self.title_text.strip():
                self.has_title = True
        if t in VOID_TAGS:
            return
        if not self.stack:
            self.errors.append(f"L{line}: Unexpected closing </{t}> with empty stack")
            return
        top_tag, top_line = self.stack[-1]
        if top_tag == t:
            self.stack.pop()
        else:
            # Try to recover if nested mismatch
            names = [s[0] for s in self.stack]
            if t in names:
                idx = len(self.stack) - 1 - names[::-1].index(t)
                unclosed = self.stack[idx + 1 :]
                self.errors.append(
                    f"L{line}: Mismatched </{t}> (unclosed inside: {unclosed})"
                )
                self.stack = self.stack[:idx]
            else:
                self.errors.append(
                    f"L{line}: Stray closing </{t}> (expected </{top_tag}> opened at L{top_line})"
                )

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_text += data


def test_strict_utf8_and_no_mojibake_across_codebase() -> None:
    skip = {".git", ".venv", "__pycache__", ".pytest_cache", "GMD_2026_09_csv_w_raw", "exports"}
    exts = {".html", ".js", ".css", ".py", ".json"}
    issues: list[str] = []

    for base in (ROOT / "web", ROOT / "modules", ROOT / "tests"):
        for p in sorted(base.rglob("*")):
            if any(part in skip for part in p.parts) or not p.is_file():
                continue
            if p.suffix.lower() not in exts or p.name == "test_torture_html_and_wiring.py":
                continue
            try:
                txt = p.read_text(encoding="utf-8", errors="strict")
            except UnicodeDecodeError as exc:
                issues.append(f"{p.relative_to(ROOT)}: invalid UTF-8 ({exc})")
                continue
            for tok in MOJIBAKE_TOKENS:
                if tok in txt:
                    issues.append(f"{p.relative_to(ROOT)}: mojibake token {tok!r}")
                    break

    assert not issues, "UTF-8 / Mojibake failures:\n" + "\n".join(issues[:30])


def test_html_structure_balanced_tags_and_unique_ids() -> None:
    failures: list[str] = []
    for html_path in sorted(WEB.glob("*.html")):
        raw = html_path.read_text(encoding="utf-8")
        if not raw.lstrip().lower().startswith("<!doctype html>"):
            failures.append(f"{html_path.name}: missing <!doctype html>")

        auditor = StrictHTMLAuditor()
        auditor.feed(raw)
        auditor.close()

        if not auditor.has_charset_utf8:
            failures.append(f"{html_path.name}: missing <meta charset=\"utf-8\">")
        if not auditor.has_title:
            failures.append(f"{html_path.name}: missing non-empty <title>")
        for err in auditor.errors:
            failures.append(f"{html_path.name}: {err}")
        for unclosed_tag, open_line in auditor.stack:
            failures.append(f"{html_path.name}: unclosed <{unclosed_tag}> opened at L{open_line}")

        seen_ids: dict[str, int] = {}
        for id_val, line in auditor.ids:
            if id_val in seen_ids:
                failures.append(
                    f"{html_path.name}: duplicate id=\"{id_val}\" at L{line} (first at L{seen_ids[id_val]})"
                )
            else:
                seen_ids[id_val] = line

    assert not failures, "HTML structure / tag balance / duplicate ID errors:\n" + "\n".join(failures)


def test_html_all_local_assets_and_links_exist() -> None:
    missing: list[str] = []
    for html_path in sorted(WEB.glob("*.html")):
        auditor = StrictHTMLAuditor()
        auditor.feed(html_path.read_text(encoding="utf-8"))
        auditor.close()
        for attr, ref, line in auditor.local_refs:
            clean = unquote(ref.split("?", 1)[0].split("#", 1)[0]).strip()
            if not clean:
                continue
            target = (html_path.parent / clean).resolve()
            if not target.exists():
                missing.append(f"{html_path.name}:L{line} {attr}=\"{ref}\" -> missing {clean}")

    assert not missing, "Broken local href/src references in HTML:\n" + "\n".join(missing)


def test_html_and_js_security_audit_inline_handlers_and_eval() -> None:
    findings: list[str] = []
    for html_path in sorted(WEB.glob("*.html")):
        auditor = StrictHTMLAuditor()
        auditor.feed(html_path.read_text(encoding="utf-8"))
        auditor.close()
        for attr, snippet, line in auditor.inline_handlers:
            findings.append(f"{html_path.name}:L{line} inline handler {attr} in {snippet}")

    eval_re = re.compile(r"\beval\s*\(")
    for js_path in sorted((WEB / "js").glob("*.js")):
        txt = js_path.read_text(encoding="utf-8")
        for idx, ln in enumerate(txt.splitlines(), 1):
            stripped = ln.strip()
            if stripped.startswith("//") or stripped.startswith("*"):
                continue
            if eval_re.search(ln):
                findings.append(f"web/js/{js_path.name}:L{idx} forbidden eval(): {stripped[:80]}")

    assert not findings, "Security / inline-handler findings:\n" + "\n".join(findings)


def test_css_balanced_braces() -> None:
    issues: list[str] = []
    for css_path in sorted((WEB / "assets").glob("*.css")):
        raw = css_path.read_text(encoding="utf-8")
        # Strip /* ... */ comments and string literals
        cleaned = re.sub(r"/\*.*?\*/", "", raw, flags=re.DOTALL)
        cleaned = re.sub(r'"(?:\\.|[^"\\])*"', '""', cleaned)
        cleaned = re.sub(r"'(?:\\.|[^'\\])*'", "''", cleaned)
        depth = 0
        for idx, ch in enumerate(cleaned):
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth < 0:
                    issues.append(f"{css_path.name}: extra closing '}}' at char {idx}")
                    break
        if depth != 0:
            issues.append(f"{css_path.name}: unbalanced CSS braces (final depth={depth})")

    assert not issues, "CSS syntax errors:\n" + "\n".join(issues)


def test_es_module_syntax_and_import_export_graph() -> None:
    js_files = sorted((WEB / "js").glob("*.js"))
    syntax_errors: list[str] = []
    for jf in js_files:
        proc = subprocess.run(["node", "--check", str(jf)], capture_output=True, text=True)
        if proc.returncode != 0:
            syntax_errors.append(f"{jf.name}: {proc.stderr.strip()}")
    assert not syntax_errors, "Node JS syntax errors:\n" + "\n".join(syntax_errors)

    # Static import-export resolution check across all ES modules
    import_re = re.compile(
        r"""import\s+(?:(?:\*\s+as\s+\w+)|(?:\{([^}]+)\})|(\w+))\s+from\s+["'](\.[^"']+)["']""",
        re.DOTALL,
    )
    export_cache: dict[Path, set[str]] = {}

    def get_exports(path: Path) -> set[str]:
        if path in export_cache:
            return export_cache[path]
        src = path.read_text(encoding="utf-8")
        names: set[str] = set()
        for m in re.finditer(r"\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)", src):
            names.add(m.group(1))
        for m in re.finditer(r"\bexport\s*\{([^}]+)\}", src):
            for chunk in m.group(1).split(","):
                part = chunk.strip()
                if not part:
                    continue
                if " as " in part:
                    names.add(part.split(" as ", 1)[1].strip())
                else:
                    names.add(part)
        if re.search(r"\bexport\s+default\b", src):
            names.add("default")
        export_cache[path] = names
        return names

    graph_errors: list[str] = []
    for jf in js_files:
        src = jf.read_text(encoding="utf-8")
        for m in import_re.finditer(src):
            named_block, default_imp, rel_spec = m.group(1), m.group(2), m.group(3)
            clean_rel = rel_spec.split("?", 1)[0]
            target = (jf.parent / clean_rel).resolve()
            if not target.is_file():
                graph_errors.append(f"{jf.name}: broken import '{rel_spec}' (file not found)")
                continue
            exported = get_exports(target)
            if default_imp and "default" not in exported:
                graph_errors.append(f"{jf.name}: default import '{default_imp}' missing in {target.name}")
            if named_block:
                for raw_item in named_block.split(","):
                    item = raw_item.strip()
                    if not item:
                        continue
                    orig = item.split(" as ", 1)[0].strip()
                    if orig not in exported:
                        graph_errors.append(
                            f"{jf.name}: imported symbol '{orig}' not exported by {target.name}"
                        )

    assert not graph_errors, "ES module import/export graph errors:\n" + "\n".join(graph_errors)


def test_js_to_html_unguarded_dom_id_wiring() -> None:
    """Detect unguarded document.getElementById('X').prop calls where #X does not exist in HTML or dynamic JS."""
    pairs = [
        ("stocks.html", "stocks.js"),
        ("etf.html", "etf.js"),
        ("charts.html", "charts.js"),
        ("watchlist.html", "watchlist.js"),
        ("options.html", "options.js"),
        ("macro_lab.html", "macro_lab.js"),
        ("portfolio.html", "portfolio.js"),
        ("bonds.html", "bonds.js"),
        ("calendar.html", "calendar.js"),
        ("forum.html", "forum.js"),
        ("training.html", "training.js"),
    ]
    # Collect IDs dynamically created by global shared nav/palette scripts
    shared_js = ""
    for shared_name in ("site_nav.js", "command_palette.js"):
        sp = WEB / "js" / shared_name
        if sp.is_file():
            shared_js += "\n" + sp.read_text(encoding="utf-8")

    id_def_re = re.compile(r"""\bid\s*=\s*["']([A-Za-z0-9_-]+)["']|\.id\s*=\s*["']([A-Za-z0-9_-]+)["']""")
    unguarded_get_re = re.compile(r"""document\.getElementById\(\s*["']([A-Za-z0-9_-]+)["']\s*\)\s*\.""")

    dead_refs: list[str] = []
    for html_name, js_name in pairs:
        hp = WEB / html_name
        jp = WEB / "js" / js_name
        if not hp.is_file() or not jp.is_file():
            continue
        html_txt = hp.read_text(encoding="utf-8")
        js_txt = jp.read_text(encoding="utf-8")

        defined_ids: set[str] = set()
        for m in id_def_re.finditer(html_txt + "\n" + js_txt + "\n" + shared_js):
            defined_ids.add(m.group(1) or m.group(2))

        for line_no, line in enumerate(js_txt.splitlines(), 1):
            stripped = line.strip()
            if stripped.startswith("//"):
                continue
            for m in unguarded_get_re.finditer(line):
                dom_id = m.group(1)
                if dom_id not in defined_ids:
                    dead_refs.append(
                        f"{js_name}:L{line_no} unguarded getElementById('{dom_id}').* missing in {html_name}"
                    )

    assert not dead_refs, "Dead unguarded DOM ID references (null-crash risk):\n" + "\n".join(dead_refs)
