from __future__ import annotations

import json
from pathlib import Path

from modules.news.fetch_gpw_news import (
    clean_html,
    deduplicate_items,
    load_espi_items,
    parse_rss,
)


COMPANIES = [
    {"ticker": "PKN", "name": "ORLEN", "index_group": "WIG20"},
    {"ticker": "PKO", "name": "PKO Bank Polski", "index_group": "WIG20"},
    {"ticker": "ALE", "name": "Allegro", "index_group": "WIG20"},
]


def test_rss_parser_cleans_html_tags_companies_and_indices() -> None:
    rss = """<?xml version="1.0"?>
    <rss version="2.0"><channel><item>
      <title>ORLEN publikuje wyniki</title>
      <link>https://news.example/orlen</link>
      <description>&lt;p&gt;&lt;b&gt;Nowe dane&lt;/b&gt; dla &lt;i&gt;WIG20&lt;/i&gt;.&lt;/p&gt;</description>
      <pubDate>Sun, 20 Dec 2026 12:30:00 +0000</pubDate>
      <source url="https://news.example">Portal GPW</source>
    </item></channel></rss>"""

    items = parse_rss(rss, category="news", companies=COMPANIES)

    assert items == [{
        "tickers": ["PKN"],
        "index_tags": ["WIG20"],
        "category": "news",
        "title": "ORLEN publikuje wyniki",
        "summary": "Nowe dane dla WIG20.",
        "source": "Portal GPW",
        "image_url": None,
        "published_at": "2026-12-20T12:30:00+00:00",
        "url": "https://news.example/orlen",
    }]


def test_rss_images_use_media_enclosure_or_description_and_reject_local_urls() -> None:
    rss = """<rss xmlns:media="http://search.yahoo.com/mrss/"><channel>
    <item><title>A</title><link>https://example.test/a</link><media:thumbnail url="https://images.example/a.jpg"/></item>
    <item><title>B</title><link>https://example.test/b</link><enclosure type="image/jpeg" url="https://images.example/b.jpg"/></item>
    <item><title>C</title><link>https://example.test/c</link><description>&lt;img src="https://images.example/c.jpg"&gt;</description></item>
    <item><title>D</title><link>https://example.test/d</link><media:thumbnail url="http://127.0.0.1/private"/></item>
    </channel></rss>"""
    items = parse_rss(rss, category="news", companies=COMPANIES)
    assert [item["image_url"] for item in items] == [
        "https://images.example/a.jpg", "https://images.example/b.jpg",
        "https://images.example/c.jpg", None,
    ]


def test_clean_html_removes_markup_and_script_content() -> None:
    assert clean_html("<p>Wartość <b>netto</b>&nbsp; rośnie<script>ignore()</script></p>") == "Wartość netto rośnie"


def test_company_alias_matches_orlen_to_pkn_without_matching_lowercase_ale() -> None:
    items = parse_rss(
        """<rss><channel><item><title>ORLEN i ale na GPW</title>
        <link>https://example.test/1</link></item></channel></rss>""",
        category="news",
        companies=COMPANIES,
    )

    assert items[0]["tickers"] == ["PKN"]


def test_rss_parser_rejects_non_web_article_urls() -> None:
    items = parse_rss(
        """<rss><channel><item><title>Niebezpieczny link</title>
        <link>javascript:alert(1)</link></item></channel></rss>""",
        category="news",
        companies=COMPANIES,
    )

    assert items == []


def test_deduplication_uses_normalized_titles_and_tracking_free_urls() -> None:
    items = [
        {
            "title": "PKO — nowa rekomendacja!",
            "url": "https://example.test/pko?utm_source=rss",
            "category": "news",
            "published_at": "2026-12-20T12:00:00+00:00",
        },
        {
            "title": "pko nowa rekomendacja",
            "url": "https://mirror.test/pko",
            "category": "analysis",
            "published_at": "2026-12-20T11:00:00+00:00",
        },
        {
            "title": "Inny tekst",
            "url": "https://example.test/pko",
            "category": "news",
            "published_at": "2026-12-19T10:00:00+00:00",
        },
    ]

    unique = deduplicate_items(items)

    assert len(unique) == 1
    assert unique[0]["category"] == "analysis"


def test_deduplication_preserves_available_thumbnail() -> None:
    items = [
        {"title": "ORLEN", "url": "https://example.test/1", "category": "news", "image_url": "https://images.example/1.jpg"},
        {"title": "ORLEN", "url": "https://example.test/1", "category": "fundamental", "image_url": None},
    ]
    result = deduplicate_items(items)
    assert len(result) == 1
    assert result[0]["category"] == "fundamental"
    assert result[0]["image_url"] == "https://images.example/1.jpg"


def test_espi_cache_maps_ticker_and_leaves_missing_summary_null(tmp_path: Path) -> None:
    source = tmp_path / "espi.json"
    source.write_text(json.dumps({
        "items": [{
            "title": "ORLEN: raport bieżący",
            "link": "https://example.test/espi",
            "published": "Sun, 20 Dec 2026 12:30:00 +0000",
            "ticker": "PKN",
            "source": "ESPI",
        }]
    }), encoding="utf-8")

    items, error = load_espi_items(source, COMPANIES)

    assert error is None
    assert items[0]["tickers"] == ["PKN"]
    assert items[0]["summary"] is None
    assert items[0]["category"] == "espi"
