from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CALENDAR = (ROOT / "web" / "js" / "calendar.js").as_uri()
COMMANDS = (ROOT / "web" / "js" / "command_palette.js").as_uri()


def test_ics_and_command_parsing() -> None:
    script = f"""
import assert from "node:assert/strict";
import {{ createIcs, verifiedBondEvents }} from "{CALENDAR}";
import {{ parseCommand }} from "{COMMANDS}";
const ics = createIcs([
  {{ id:"id-1", title:"Zażółć, gęślą; PKO", date:"2027-01-21", time:"", note:"Linia 1\\nLinia 2", source:"Wpis użytkownika" }},
  {{ id:"id-2", title:"Wyniki", date:"2027-02-01", time:"10:30", note:"", source:"Własne" }}
], new Date("2026-12-21T12:00:00Z"));
assert.ok(ics.startsWith("BEGIN:VCALENDAR\\r\\n"));
assert.ok(ics.endsWith("END:VCALENDAR\\r\\n"));
assert.ok(ics.includes("BEGIN:VEVENT\\r\\n"));
assert.ok(ics.includes("DTSTART;VALUE=DATE:20270121\\r\\n"));
assert.ok(ics.includes("DTSTART:20270201T103000\\r\\n"));
assert.ok(ics.includes("SUMMARY:Zażółć\\\\, gęślą\\\\; PKO"));
assert.ok(ics.includes("Linia 1\\\\nLinia 2"));
assert.ok(ics.split("\\r\\n").every(line => new TextEncoder().encode(line).length <= 75));
assert.throws(() => createIcs([{{id:"x", title:"x", date:"2027-02-30"}}]));
const bonds = [{{ticker:"AAA",maturity_date:"2027-01-25"}},{{ticker:"BBB",maturity_date:"2027-01-25",maturity_date_verified:true}},{{ticker:"CCC",maturity_date:"2027-01-25",maturity_date_verified:true}}];
assert.deepEqual(verifiedBondEvents(bonds, new Set(["AAA", "BBB"])).map(item => item.ticker), ["BBB"]);
const instruments = [{{ticker:"PKO",name:"PKO Bank Polski",kind:"stocks"}},{{ticker:"ALR",name:"Alior Bank",kind:"stocks"}}];
assert.equal(parseCommand("PKO RSI", instruments)[0].href, "charts.html?symbol=PKO&indicator=RSI");
assert.equal(parseCommand("ALR DCF", instruments)[0].href, "stocks.html?symbol=ALR");
assert.equal(parseCommand("Makro", instruments)[0].href, "macro_lab.html");
assert.deepEqual(parseCommand("Obligacje", instruments), []);
assert.ok(parseCommand("", instruments).every(item => item.href !== "bonds.html"));
assert.equal(parseCommand("PKO NEWS", instruments)[0].href, "forum.html?ticker=PKO");
assert.equal(parseCommand("PKO KALENDARZ", instruments)[0].href, "calendar.html?symbol=PKO");
"""
    subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, check=True)
