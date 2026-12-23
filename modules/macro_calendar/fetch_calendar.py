"""Build a provenance-labelled market calendar from official schedules and local data."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "data" / "calendar_bundle.json"
RPP_URL = "https://nbp.pl/polityka-pieniezna/rada-polityki-pienieznej/harmonogram-rpp/"
FOMC_URL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
GUS_URL = "https://stat.gov.pl/kalendarium/{month:02d}-{year}.html"
MONTHS_PL = {
    "styczeń": 1, "stycznia": 1, "luty": 2, "lutego": 2, "marzec": 3, "marca": 3,
    "kwiecień": 4, "kwietnia": 4, "maj": 5, "maja": 5, "czerwiec": 6, "czerwca": 6,
    "lipiec": 7, "lipca": 7, "sierpień": 8, "sierpnia": 8, "wrzesień": 9, "września": 9,
    "październik": 10, "października": 10, "listopad": 11, "listopada": 11,
    "grudzień": 12, "grudnia": 12,
}
MONTHS_EN = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
}

# NBP's official table is also kept as a provenance-labelled fallback for blocked requests.
RPP_FALLBACK = {
    2026: [(1, "13-14"), (2, "3-4"), (3, "3-4"), (4, "8-9"), (5, "5-6"), (6, "1-2"),
           (7, "7-8"), (8, "25"), (9, "8-9"), (10, "6-7"), (11, "3-4"), (12, "1-2")],
    2027: [(1, "12-13"), (2, "2-3"), (3, "2-3"), (4, "6-7"), (5, "5-6"), (6, "1-2"),
           (7, "6-7"), (8, "24"), (9, "7-8"), (10, "5-6"), (11, "3-4"), (12, "7-8")],
}
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
}


def read_json(path: Path, default):
    if not path.is_file():
        return default
    with path.open(encoding="utf-8") as file:
        return json.load(file)


def valid_date(value: object) -> bool:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        dt.date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _session() -> requests.Session:
    session = requests.Session()
    session.headers.update(HEADERS)
    return session


def fetch_html(session: requests.Session, url: str, attempts: int = 2) -> tuple[str | None, str]:
    last_error = "brak odpowiedzi"
    for attempt in range(attempts):
        try:
            response = session.get(url, timeout=20)
            response.raise_for_status()
            return response.text, "online"
        except requests.RequestException as error:
            last_error = f"{type(error).__name__}: {error}"
            if attempt + 1 < attempts:
                time.sleep(0.35 * (attempt + 1))
    return None, f"unavailable: {last_error}"


def _rpp_rows_from_html(html: str, years: set[int]) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    events: list[dict] = []
    active_year: int | None = None
    for node in soup.find_all(["h1", "h2", "h3", "h4", "table"]):
        if node.name != "table":
            match = re.search(r"\b(20\d{2})\b", node.get_text(" ", strip=True))
            if match:
                active_year = int(match.group(1))
            continue
        if active_year not in years:
            continue
        for row in node.select("tr"):
            cells = [cell.get_text(" ", strip=True) for cell in row.find_all(["th", "td"])]
            if len(cells) < 2:
                continue
            month_name = re.sub(r"\s+", " ", cells[0]).strip().lower()
            month = MONTHS_PL.get(month_name)
            day_match = re.search(r"\b(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\b", cells[1])
            if month is None or not day_match:
                continue
            start_day = int(day_match.group(1))
            end_day = int(day_match.group(2) or day_match.group(1))
            try:
                date = dt.date(active_year, month, start_day)
                end_date = dt.date(active_year, month, end_day)
            except ValueError:
                continue
            events.append({
                "date": date.isoformat(), "end_date": end_date.isoformat(), "year": active_year,
                "month": month, "title": "Posiedzenie decyzyjne RPP",
            })
    return events


def parse_rpp_html(html: str, years: set[int]) -> list[dict]:
    return _rpp_rows_from_html(html, years)


def rpp_fallback_events(years: set[int]) -> list[dict]:
    events = []
    for year in sorted(years):
        for month, day_range in RPP_FALLBACK.get(year, []):
            days = [int(value) for value in re.findall(r"\d+", day_range)]
            if not days:
                continue
            try:
                date = dt.date(year, month, days[0])
                end_date = dt.date(year, month, days[-1])
            except ValueError:
                continue
            events.append({"date": date.isoformat(), "end_date": end_date.isoformat(), "year": year,
                           "month": month, "title": "Posiedzenie decyzyjne RPP"})
    return events


def _event(identifier: str, date: str, title: str, category: str, source: str, source_url: str,
           *, end_date: str | None = None, importance: str = "Wysoka", origin: str = "official",
           status: str = "online", **extra) -> dict:
    result = {
        "id": identifier, "date": date, "title": title, "category": category,
        "importance": importance, "source": source, "source_url": source_url,
        "origin": origin, "source_status": status,
    }
    if end_date and end_date != date:
        result["end_date"] = end_date
    result.update(extra)
    return result


def rpp_events(session: requests.Session, years: set[int]) -> tuple[list[dict], str]:
    html, status = fetch_html(session, RPP_URL)
    rows = parse_rpp_html(html, years) if html else []
    if html and not rows:
        status = "parse_error: official NBP page returned no parsable schedule rows"
    covered = {row["year"] for row in rows}
    if covered == years:
        return [
            _event(f"rpp-{row['date']}", row["date"], row["title"], "Decyzja RPP / Fed",
                   "NBP · Harmonogram posiedzeń RPP", RPP_URL, end_date=row["end_date"], status="online")
            for row in rows
        ], "online"
    fallback = rpp_fallback_events(years - covered)
    fallback_status = "verified_fallback" if fallback else status
    events = [
        _event(f"rpp-{row['date']}", row["date"], row["title"], "Decyzja RPP / Fed",
               "NBP · Harmonogram posiedzeń RPP", RPP_URL, end_date=row["end_date"],
               status="online" if row["year"] in covered else fallback_status)
        for row in rows
    ]
    events.extend(
        _event(f"rpp-{row['date']}", row["date"], row["title"], "Decyzja RPP / Fed",
               "NBP · oficjalna tabela (zweryfikowany fallback)", RPP_URL, end_date=row["end_date"],
               status="verified_fallback")
        for row in fallback
    )
    online_note = f"{len(covered)} lat odczytano online" if covered else "brak parsowalnych danych online"
    fallback_years = ", ".join(str(year) for year in sorted({row["year"] for row in fallback}))
    fallback_note = f"; zweryfikowana tabela NBP: {len(fallback)} terminów ({fallback_years})" if fallback else ""
    return events, f"{online_note}{fallback_note} · status: {status}"


def parse_fomc_html(html: str, years: set[int]) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    events = []
    for panel in soup.select("div.panel"):
        heading = panel.select_one(".panel-heading, .panel-title, h2, h3")
        if not heading:
            continue
        year_match = re.search(r"\b(20\d{2})\b", heading.get_text(" ", strip=True))
        if not year_match:
            continue
        year = int(year_match.group(1))
        if year not in years:
            continue
        for meeting in panel.select(".fomc-meeting"):
            month_node = meeting.select_one(".fomc-meeting__month")
            date_node = meeting.select_one(".fomc-meeting__date")
            if not month_node or not date_node:
                continue
            month = MONTHS_EN.get(month_node.get_text(" ", strip=True).lower())
            day_match = re.search(r"\b(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?", date_node.get_text(" ", strip=True))
            if month is None or not day_match:
                continue
            first = int(day_match.group(1))
            last = int(day_match.group(2) or first)
            try:
                date = dt.date(year, month, first)
                end_date = dt.date(year, month, last)
            except ValueError:
                continue
            events.append({
                "date": date.isoformat(), "end_date": end_date.isoformat(),
                "title": "Posiedzenie FOMC", "meeting_text": meeting.get_text(" ", strip=True),
            })
    return events


def fomc_events(session: requests.Session, years: set[int]) -> tuple[list[dict], str]:
    html, status = fetch_html(session, FOMC_URL)
    rows = parse_fomc_html(html, years) if html else []
    events = [
        _event(f"fomc-{row['date']}", row["date"], row["title"], "Decyzja RPP / Fed",
               "Federal Reserve · FOMC calendar", FOMC_URL, end_date=row["end_date"], status="online",
               note=row["meeting_text"])
        for row in rows
    ]
    if not rows and status == "online":
        status = "parse_error: official calendar did not match expected meeting markup"
    return events, f"{status}; {len(events)} terminów"


def parse_gus_calendar_html(html: str, year: int, month: int, page_url: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    events = []
    pattern = re.compile(r"wskaznik(?:i|a)?-cen-towarow-i-uslug-konsumpcyjnych", re.I)
    for card in soup.select("div.news"):
        link = card.select_one("h3.title a")
        day_node = card.select_one(".events-popup-date-day")
        if not link or not day_node:
            continue
        title = link.get_text(" ", strip=True)
        href = urljoin(page_url, link.get("href", ""))
        source_text = f"{href} {title}".lower().replace("ł", "l")
        if not pattern.search(href.lower()) or any(term in source_text for term in ("kwartal", "polroc", "sredniorocz", "roczny")):
            continue
        day_match = re.search(r"\b(\d{1,2})\b", day_node.get_text(" ", strip=True))
        if not day_match:
            continue
        try:
            date = dt.date(year, month, int(day_match.group(1)))
        except ValueError:
            continue
        events.append({
            "date": date.isoformat(), "title": title or "Publikacja CPI",
            "source_url": href, "calendar_url": page_url,
        })
    return events


def gus_events(session: requests.Session, year: int) -> tuple[list[dict], dict[str, str]]:
    events = []
    statuses: dict[str, str] = {}
    for month in range(1, 13):
        url = GUS_URL.format(month=month, year=year)
        html, status = fetch_html(session, url, attempts=3)
        if html:
            rows = parse_gus_calendar_html(html, year, month, url)
            macro_rows = parse_gus_macro_html(html, year, month, url)
            events.extend(
                _event(f"gus-cpi-{row['date']}-{hashlib.sha256(row['title'].encode('utf-8')).hexdigest()[:8]}",
                       row["date"], row["title"], "Odczyt CPI / Makro", "GUS · kalendarium publikacji",
                       row["source_url"], importance="Wysoka", status="online", time="10:00", calendar_url=row["calendar_url"])
                for row in rows
            )
            events.extend(
                _event(f"gus-macro-{row['date']}-{hashlib.sha256(row['title'].encode('utf-8')).hexdigest()[:8]}",
                       row["date"], row["title"], "Odczyt CPI / Makro", "GUS · kalendarium publikacji",
                       row["source_url"], importance=row["importance"], status="online", time="10:00", calendar_url=row["calendar_url"])
                for row in macro_rows
            )
            statuses[f"GUS {month:02d}/{year}"] = f"online; {len(rows)} CPI + {len(macro_rows)} macro"
        else:
            statuses[f"GUS {month:02d}/{year}"] = status
    return events, statuses


def _published_date(value: object) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        published = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return published.astimezone().date().isoformat() if published.tzinfo else published.date().isoformat()


def collect_espi_events(news_bundle: dict, today: dt.date) -> list[dict]:
    events = []
    seen = set()
    for item in news_bundle.get("items", []):
        if not isinstance(item, dict) or str(item.get("category", "")).lower() != "espi":
            continue
        date = _published_date(item.get("published_at"))
        if not date or date > today.isoformat():
            continue
        raw_tickers = item.get("tickers")
        tickers = sorted({str(ticker).strip().upper() for ticker in raw_tickers if str(ticker).strip()}) if isinstance(raw_tickers, list) else []
        title = str(item.get("title") or "Komunikat ESPI")
        url = item.get("url") if isinstance(item.get("url"), str) else ""
        key = f"{date}|{url}|{title}|{'/'.join(tickers)}"
        if key in seen:
            continue
        seen.add(key)
        identifier = "espi-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
        events.append(_event(
            identifier, date, title, "Wiadomości / ESPI",
            f"ESPI · {item.get('source') or 'lokalny pakiet'}", url,
            importance="", origin="news", status="local_bundle",
            ticker=tickers[0] if tickers else "", tickers=tickers,
        ))
    return events


def collect_filing_events(root: Path, companies: list[dict], today: dt.date) -> list[dict]:
    events = []
    seen = set()
    for company in companies:
        ticker = str(company.get("ticker") or "").upper()
        detail_file = company.get("detail_file")
        if not ticker or not isinstance(detail_file, str):
            continue
        path = root / "web" / "data" / detail_file
        if not path.resolve().is_relative_to((root / "web" / "data").resolve()):
            continue
        detail = read_json(path, {})
        fundamentals = detail.get("fundamentals_pit", {})
        if not isinstance(fundamentals, dict):
            continue
        for block in fundamentals.values():
            rows = block if isinstance(block, list) else [block]
            for row in rows:
                if not isinstance(row, dict):
                    continue
                date = row.get("filing_date")
                if not valid_date(date) or date > today.isoformat():
                    continue
                key = (ticker, date, row.get("period_type"), row.get("period_label"))
                if key in seen:
                    continue
                seen.add(key)
                period = " ".join(str(value) for value in (row.get("period_type"), row.get("period_label")) if value)
                suffix = f" {period}" if period else ""
                events.append(_event(
                    "filing-" + hashlib.sha256("|".join(map(str, key)).encode("utf-8")).hexdigest()[:16],
                    date, f"{ticker} · raport{suffix}", "Wyniki spółki",
                    "fundamentals_pit.filing_date · data historyczna; może oznaczać koniec okresu",
                    "", importance="", origin="filing", status="local_bundle", ticker=ticker,
                    note="Data z lokalnego fundamentals_pit; nie jest prognozą przyszłej publikacji.",
                ))
    return events



# === HETMAN EXTENDED CALENDAR SOURCES (ECB, GPW, WITCHING, GUS MACRO) ===
ECB_URL = "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html"
GPW_HOLIDAYS_URL = "https://www.gpw.pl/dni-bez-sesji"

# Oficjalne terminy decyzji Rady Prezesow EBC (dzien 2 - decyzja o 14:15 CET; projekcje w III, VI, IX, XII)
VERIFIED_ECB_MEETINGS: dict[int, list[tuple[str, str, bool]]] = {
    2026: [
        ("2026-03-18", "2026-03-19", True),
        ("2026-06-10", "2026-06-11", True),
        ("2026-09-09", "2026-09-10", True),
        ("2026-10-28", "2026-10-29", False),
        ("2026-12-16", "2026-12-17", True),
    ],
    2027: [
        ("2027-02-03", "2027-02-04", False),
        ("2027-03-17", "2027-03-18", True),
        ("2027-04-28", "2027-04-29", False),
        ("2027-06-09", "2027-06-10", True),
        ("2027-07-21", "2027-07-22", False),
        ("2027-09-08", "2027-09-09", True),
        ("2027-10-27", "2027-10-28", False),
        ("2027-12-15", "2027-12-16", True),
    ],
}

# Oficjalne dni bez sesji na GPW (Uchwaly Zarzadu GPW Nr 753/2025 i Nr 754/2025) + kluczowe daty rozliczeniowe PIT-38
VERIFIED_GPW_HOLIDAYS: dict[int, list[tuple[str, str, str, str]]] = {
    2026: [
        ("2026-01-01", "GPW: dzień bez sesji — Nowy Rok", "Średnia", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-01-06", "GPW: dzień bez sesji — Święto Trzech Króli", "Średnia", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-04-03", "GPW: dzień bez sesji — Wielki Piątek", "Średnia", "Dodatkowy dzień bez sesji (Uchwała Nr 753/2025)."),
        ("2026-04-06", "GPW: dzień bez sesji — Poniedziałek Wielkanocny", "Średnia", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-05-01", "GPW: dzień bez sesji — Święto Pracy", "Średnia", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-06-04", "GPW: dzień bez sesji — Boże Ciało", "Średnia", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-11-11", "GPW: dzień bez sesji — Święto Niepodległości", "Średnia", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-12-24", "GPW: dzień bez sesji — Wigilia Bożego Narodzenia", "Wysoka", "Brak sesji na GPW (Wall Street handluje skróconą sesją do 19:00 CET)."),
        ("2026-12-25", "GPW: dzień bez sesji — Boże Narodzenie", "Wysoka", "Uchwała Zarządu GPW Nr 753/2025."),
        ("2026-12-28", "GPW: ostatnia sesja do rozliczenia PIT-38 za 2026 (cykl D+2)", "Wysoka", "Transakcje kasowe z 28.12 rozliczą się 30.12 (jeszcze w 2026 r.); handel 29–30.12 wchodzi już do PIT za 2027 r."),
        ("2026-12-30", "GPW: ostatnia sesja giełdowa 2026 r.", "Średnia", "Po sesji GPW anuluje niezrealizowane zlecenia; rozliczenie kasowe D+2 już w styczniu 2027."),
        ("2026-12-31", "GPW: dzień bez sesji — Sylwester", "Wysoka", "Dodatkowy dzień bez sesji (Uchwała Nr 753/2025)."),
    ],
    2027: [
        ("2027-01-01", "GPW: dzień bez sesji — Nowy Rok", "Wysoka", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-01-06", "GPW: dzień bez sesji — Święto Trzech Króli", "Średnia", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-03-26", "GPW: dzień bez sesji — Wielki Piątek", "Średnia", "Dodatkowy dzień bez sesji (Uchwała Nr 754/2025)."),
        ("2027-03-29", "GPW: dzień bez sesji — Poniedziałek Wielkanocny", "Średnia", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-05-03", "GPW: dzień bez sesji — Święto Konstytucji 3 Maja", "Średnia", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-05-27", "GPW: dzień bez sesji — Boże Ciało", "Średnia", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-11-01", "GPW: dzień bez sesji — Wszystkich Świętych", "Średnia", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-11-11", "GPW: dzień bez sesji — Święto Niepodległości", "Średnia", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-12-24", "GPW: dzień bez sesji — Wigilia Bożego Narodzenia", "Wysoka", "Uchwała Zarządu GPW Nr 754/2025."),
        ("2027-12-28", "GPW: ostatnia sesja do rozliczenia PIT-38 za 2027 (cykl D+2)", "Wysoka", "Ostatni dzień rozliczenia transakcji kasowych w roku podatkowym 2027."),
        ("2027-12-30", "GPW: ostatnia sesja giełdowa 2027 r.", "Średnia", "Ostatni dzień handlu w 2027 r."),
        ("2027-12-31", "GPW: dzień bez sesji — Sylwester", "Wysoka", "Dodatkowy dzień bez sesji (Uchwała Nr 754/2025)."),
    ],
}


def ecb_events(years: set[int]) -> tuple[list[dict], str]:
    events: list[dict] = []
    for y in sorted(years):
        for start_iso, decision_iso, has_proj in VERIFIED_ECB_MEETINGS.get(y, []):
            suffix = " (+ projekcje makro)" if has_proj else ""
            events.append(_event(
                f"ecb-{decision_iso}",
                decision_iso,
                f"Decyzja EBC ws. stóp procentowych{suffix}",
                "Decyzja RPP / Fed",
                "EBC · oficjalny harmonogram Rady Prezesów",
                ECB_URL,
                importance="Wysoka",
                origin="ecb",
                status="verified_schedule",
                time="14:15",
                note=f"Dwudniowe posiedzenie Rady Prezesów EBC ({start_iso}–{decision_iso}); publikacja decyzji o 14:15 CET, konferencja 14:45 CET.",
            ))
    return events, f"zweryfikowany harmonogram EBC: {len(events)} posiedzeń ({', '.join(map(str, sorted(years)))})"


def gpw_holiday_events(years: set[int]) -> tuple[list[dict], str]:
    events: list[dict] = []
    for y in sorted(years):
        for day_iso, title, imp, note in VERIFIED_GPW_HOLIDAYS.get(y, []):
            events.append(_event(
                f"gpw-cal-{day_iso}-{hashlib.sha256(title.encode('utf-8')).hexdigest()[:6]}",
                day_iso,
                title,
                "Dni bez sesji GPW",
                "GPW · uchwały Zarządu (dni bez sesji i rozliczenia D+2)",
                GPW_HOLIDAYS_URL,
                importance=imp,
                origin="gpw_schedule",
                status="verified_schedule",
                note=note,
            ))
    return events, f"uchwały Zarządu GPW: {len(events)} terminów ({', '.join(map(str, sorted(years)))})"


def third_friday(year: int, month: int) -> dt.date:
    first = dt.date(year, month, 1)
    offset = (4 - first.weekday()) % 7  # 4 = piatek
    return first + dt.timedelta(days=offset + 14)


def triple_witching_events(years: set[int]) -> tuple[list[dict], str]:
    events: list[dict] = []
    q_labels = {3: "Q1 (H)", 6: "Q2 (M)", 9: "Q3 (U)", 12: "Q4 (Z)"}
    holiday_set = {day_iso for y in years for day_iso, title, _, _ in VERIFIED_GPW_HOLIDAYS.get(y, []) if "dzień bez sesji" in title}
    for y in sorted(years):
        for month, q_lbl in q_labels.items():
            d = third_friday(y, month)
            while d.isoformat() in holiday_set or d.weekday() >= 5:
                d -= dt.timedelta(days=1)
            events.append(_event(
                f"gpw-witching-{d.isoformat()}",
                d.isoformat(),
                f"Trzy Wiedźmy GPW · wygasanie serii FW20 / OW20 {q_lbl}",
                "Wygasanie / Trzy Wiedźmy",
                "GPW · regulamin pochodnych (3. piątek kwartału)",
                "https://www.gpw.pl/instrumenty-pochodne",
                importance="Wysoka",
                origin="gpw_derivatives",
                status="deterministic",
                time="16:00",
                note="Kwartalne wygasanie kontraktów terminowych i opcji na WIG20/mWIG40 — podwyższone obroty i zmienność w ostatniej godzinie sesji (godzina cudów 16:00–17:00).",
            ))
    return events, f"wyliczone deterministycznie: {len(events)} wygaśnięć FW20/OW20"


def parse_gus_macro_html(html: str, year: int, month: int, page_url: str) -> list[dict]:
    """Wyciaga dodatkowe kluczowe publikacje makro z kalendarium GUS (PKB, produkcja, detal, bezrobocie)."""
    soup = BeautifulSoup(html, "html.parser")
    macro_rules = [
        (re.compile(r"produkt-krajowy-brutto|szybki-szacunek-produktu-krajowego-brutto|wstepny-szacunek-produktu-krajowego", re.I), "Wysoka"),
        (re.compile(r"dynamika-produkcji-przemyslowej", re.I), "Wysoka"),
        (re.compile(r"dynamika-sprzedazy-detalicznej", re.I), "Średnia"),
        (re.compile(r"przecietne-zatrudnienie-i-wynagrodzenie-w-sektorze-przedsiebiorstw", re.I), "Średnia"),
        (re.compile(r"bezrobocie-rejestrowane|stopa-bezrobocia", re.I), "Średnia"),
    ]
    out: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for card in soup.select("div.news"):
        link = card.select_one("h3.title a")
        day_node = card.select_one(".events-popup-date-day")
        if not link or not day_node:
            continue
        title = link.get_text(" ", strip=True)
        href = urljoin(page_url, link.get("href", ""))
        low_blob = f"{href} {title}".lower().replace("ł", "l")
        if any(bad in low_blob for bad in ("wojewodz", "w-latach", "w latach", "wyrownan", "od-20", "od 20", "powiat", "gmin")):
            continue
        matched_imp = None
        for pat, imp in macro_rules:
            if pat.search(href.lower()):
                matched_imp = imp
                break
        if not matched_imp:
            continue
        day_match = re.search(r"\b(\d{1,2})\b", day_node.get_text(" ", strip=True))
        if not day_match:
            continue
        try:
            date = dt.date(year, month, int(day_match.group(1)))
        except ValueError:
            continue
        k = (date.isoformat(), title)
        if k in seen:
            continue
        seen.add(k)
        out.append({
            "date": date.isoformat(),
            "title": title,
            "importance": matched_imp,
            "source_url": href,
            "calendar_url": page_url,
        })
    return out


def build_bundle(root: Path = ROOT, year: int | None = None, today: dt.date | None = None,
                 session: requests.Session | None = None) -> dict:
    current_day = today or dt.date.today()
    calendar_year = year or current_day.year
    schedule_years = {calendar_year, calendar_year + 1}
    http = session or _session()

    rpp, rpp_status = rpp_events(http, schedule_years)
    fomc, fomc_status = fomc_events(http, schedule_years)
    ecb, ecb_status = ecb_events(schedule_years)
    gpw_hols, gpw_hols_status = gpw_holiday_events(schedule_years)
    witching, witching_status = triple_witching_events(schedule_years)
    gus: list[dict] = []
    gus_status: dict[str, str] = {}
    for g_year in sorted(schedule_years):
        g_ev, g_st = gus_events(http, g_year)
        gus.extend(g_ev)
        gus_status.update(g_st)
    news = read_json(root / "web" / "data" / "news_bundle.json", {})
    stocks = read_json(root / "web" / "data" / "stocks_bundle.json", {})
    espi = collect_espi_events(news, current_day)
    filings = collect_filing_events(root, stocks.get("companies", []), current_day)
    events = rpp + fomc + ecb + gpw_hols + witching + gus + espi + filings
    events.sort(key=lambda item: (item["date"], item.get("title", ""), item["id"]))
    source_status = {
        "rpp": rpp_status,
        "fomc": fomc_status,
        "ecb": ecb_status,
        "gpw_holidays": gpw_hols_status,
        "gpw_witching": witching_status,
        **gus_status,
        "espi": f"local news bundle; {len(espi)} historical events",
        "filing_date": f"local stocks bundle; {len(filings)} historical filing dates",
    }
    return {
        "generated_at_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "coverage": {
            "calendar_year": calendar_year,
            "official_meeting_years": sorted(schedule_years),
            "filing_dates_through": current_day.isoformat(),
        },
        "source_status": source_status,
        "sources": [
            {"id": "rpp", "name": "NBP · Harmonogram posiedzeń RPP", "url": RPP_URL, "status": rpp_status},
            {"id": "fomc", "name": "Federal Reserve · FOMC calendar", "url": FOMC_URL, "status": fomc_status},
            {"id": "ecb", "name": "EBC · Harmonogram Rady Prezesów", "url": ECB_URL, "status": ecb_status},
            {"id": "gpw_holidays", "name": "GPW · Dni bez sesji i rozliczenia PIT-38", "url": GPW_HOLIDAYS_URL, "status": gpw_hols_status},
            {"id": "gpw_witching", "name": "GPW · Trzy Wiedźmy (FW20/OW20)", "url": "https://www.gpw.pl/instrumenty-pochodne", "status": witching_status},
            {"id": "gus", "name": "GUS · kalendarium publikacji", "url": "https://stat.gov.pl/kalendarium/", "status": gus_status},
            {"id": "espi", "name": "Lokalny pakiet ESPI", "url": "", "status": source_status["espi"]},
            {"id": "filing_date", "name": "Lokalne fundamentals_pit", "url": "", "status": source_status["filing_date"]},
        ],
        "events": events,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, default=dt.date.today().year, help="Rok kalendarza GUS (domyślnie bieżący).")
    args = parser.parse_args()
    bundle = build_bundle(year=args.year)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as file:
        json.dump(bundle, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(f"Zapisano {len(bundle['events'])} wydarzeń: {OUT}")
    for source, status in bundle["source_status"].items():
        print(f"{source}: {status}")


if __name__ == "__main__":
    main()
