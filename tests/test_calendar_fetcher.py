import datetime as dt
import json

from modules.macro_calendar.fetch_calendar import (
    collect_espi_events,
    collect_filing_events,
    parse_fomc_html,
    parse_gus_calendar_html,
    parse_rpp_html,
)


def test_official_schedule_parsers_keep_real_date_ranges() -> None:
    rpp_html = """
    <h2>2026</h2><table>
      <tr><th>miesiąc</th><th>posiedzenia decyzyjne dwudniowe</th></tr>
      <tr><td>styczeń</td><td>13-14 (wtorek-środa)</td></tr>
    </table>
    <h2>2027</h2><table><tr><td>luty</td><td>2-3 (wtorek-środa)</td></tr></table>
    """
    rpp = parse_rpp_html(rpp_html, {2026, 2027})
    assert [(row["date"], row["end_date"]) for row in rpp] == [
        ("2026-01-13", "2026-01-14"),
        ("2027-02-02", "2027-02-03"),
    ]

    fomc_html = """
    <div class="panel">
      <div class="panel-heading">2026 FOMC Meetings</div>
      <div class="fomc-meeting">
        <span class="fomc-meeting__month">January</span>
        <span class="fomc-meeting__date">27-28*</span>
      </div>
    </div>
    """
    fomc = parse_fomc_html(fomc_html, {2026})
    assert [(row["date"], row["end_date"]) for row in fomc] == [("2026-01-27", "2026-01-28")]


def test_gus_parser_only_keeps_cpi_calendar_entries() -> None:
    page_url = "https://stat.gov.pl/kalendarium/01-2026.html"
    html = """
    <div class="news">
      <h3 class="title"><a href="/obszary-tematyczne/ceny-handel/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-styczniu-2026/">Ceny towarów i usług konsumpcyjnych</a></h3>
      <span class="events-popup-date-day">15</span>
    </div>
    <div class="news">
      <h3 class="title"><a href="/obszary-tematyczne/ludnosc/ludnosc/">Ludność</a></h3>
      <span class="events-popup-date-day">20</span>
    </div>
    <div class="news">
      <h3 class="title"><a href="/sygnalne/komunikaty/komunikat-w-sprawie-wskaznika-cen-towarow-i-uslug-konsumpcyjnych-w-pierwszym-polroczu-2026-r/">Komunikat CPI za półrocze</a></h3>
      <span class="events-popup-date-day">22</span>
    </div>
    """
    events = parse_gus_calendar_html(html, 2026, 1, page_url)
    assert len(events) == 1
    assert events[0]["date"] == "2026-01-15"
    assert events[0]["source_url"].startswith("https://stat.gov.pl/")


def test_local_event_import_excludes_future_filing_dates_and_keeps_espi_source(tmp_path) -> None:
    data_dir = tmp_path / "web" / "data"
    details_dir = data_dir / "stocks"
    details_dir.mkdir(parents=True)
    (details_dir / "AAA.json").write_text(json.dumps({
        "ticker": "AAA",
        "fundamentals_pit": {
            "annual": [
                {"filing_date": "2025-03-20", "period_type": "FY", "period_label": "2024"},
                {"filing_date": "2027-03-20", "period_type": "FY", "period_label": "2026"},
            ],
        },
    }), encoding="utf-8")
    filings = collect_filing_events(
        tmp_path, [{"ticker": "AAA", "detail_file": "stocks/AAA.json"}], dt.date(2026, 1, 1)
    )
    assert len(filings) == 1
    assert filings[0]["date"] == "2025-03-20"
    assert filings[0]["origin"] == "filing"

    espi = collect_espi_events({
        "items": [
            {"category": "espi", "title": "Raport bieżący", "published_at": "2025-06-02T10:00:00+00:00",
             "url": "https://example.test/raport", "tickers": ["AAA"], "source": "ESPI"},
            {"category": "espi", "title": "Raport bieżący", "published_at": "2025-06-02T10:00:00+00:00",
             "url": "https://example.test/raport", "tickers": ["AAA"], "source": "ESPI"},
            {"category": "espi", "title": "Przyszły komunikat", "published_at": "2027-06-02T10:00:00+00:00",
             "url": "https://example.test/future", "tickers": ["AAA"]},
            {"category": "news", "title": "Nie ESPI", "published_at": "2025-06-02T10:00:00+00:00"},
        ],
    }, dt.date(2026, 1, 1))
    assert len(espi) == 1
    assert espi[0]["date"] == "2025-06-02"
    assert espi[0]["source_url"] == "https://example.test/raport"

def test_ecb_gpw_holidays_and_triple_witching() -> None:
    from modules.macro_calendar.fetch_calendar import (
        ecb_events,
        gpw_holiday_events,
        triple_witching_events,
    )
    ecb, _ = ecb_events({2027})
    assert len(ecb) == 8
    assert ecb[0]["date"] == "2027-02-04"
    assert ecb[-1]["date"] == "2027-12-16"

    hols, _ = gpw_holiday_events({2026, 2027})
    dates = {e["date"] for e in hols}
    assert {"2026-12-24", "2026-12-28", "2026-12-31", "2027-01-01", "2027-03-26"}.issubset(dates)

    witch, _ = triple_witching_events({2027})
    assert [e["date"] for e in witch] == ["2027-03-19", "2027-06-18", "2027-09-17", "2027-12-17"]
