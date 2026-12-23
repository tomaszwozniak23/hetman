import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import dbnomics
import pandas as pd

DB_PATH = Path("hetman_macro.db")

# Katalog serii: (series_id, dbnomics_code, name, category, frequency, unit, is_sa)
# Uwaga: kody DBnomics mają format "PROVIDER/DATASET/SERIES_CODE"
SERIES_CATALOG = [
    # --- EUROSTAT: Inflacja & Przemysł ---
    (
        "PL_HICP_YOY",
        "Eurostat/prc_hicp_manr/M.RCH_A.CP00.PL",
        "Polska: HICP (r/r)",
        "INFLATION",
        "M",
        "% YoY",
        0,
    ),
    (
        "PL_PPI_YOY",
        "Eurostat/sts_inpp_m/M.PCH_SM.B-D.NSA.I21.PL",
        "Polska: PPI przemysł (r/r)",
        "INFLATION",
        "M",
        "% YoY",
        0,
    ),
    # --- EUROSTAT: Rynek pracy & Koniunktura ---
    (
        "PL_UNEMP_BAEL",
        "Eurostat/une_rt_m/M.SA.TOTAL.PC_ACT.T.PL",
        "Polska: Bezrobocie BAEL (SA)",
        "LABOR",
        "M",
        "%",
        1,
    ),
    (
        "PL_ESI",
        "Eurostat/ei_bssi_m_r2/M.BS-ESI-I.SA.PL",
        "Polska: Economic Sentiment Indicator (ESI)",
        "LEADING",
        "M",
        "index",
        1,
    ),
    # --- EBC: Rentowności obligacji 10Y (do spreadu PL10Y - DE10Y) ---
    (
        "PL_10Y_YIELD",
        "ECB/IRS/M.PL.L.L40.CI.0000.PLN.N.Z",
        "Polska: Rentowność obligacji 10Y",
        "RATES",
        "M",
        "%",
        0,
    ),
    (
        "DE_10Y_YIELD",
        "ECB/IRS/M.DE.L.L40.CI.0000.EUR.N.Z",
        "Niemcy: Rentowność obligacji 10Y",
        "RATES",
        "M",
        "%",
        0,
    ),
    # --- BANK ŚWIATOWY: Surowce (Pink Sheet) ---
    (
        "WB_COPPER_USD",
        "WB/commodity_prices/M.COPPER",
        "Miedź (LME, średnia mies. USD/mt)",
        "COMMODITIES",
        "M",
        "USD/mt",
        0,
    ),
    (
        "WB_SILVER_USD",
        "WB/commodity_prices/M.SILVER",
        "Srebro (USD/toz)",
        "COMMODITIES",
        "M",
        "USD/toz",
        0,
    ),
    (
        "WB_BRENT_USD",
        "WB/commodity_prices/M.CRUDE_BRENT",
        "Ropa Brent (USD/bbl)",
        "COMMODITIES",
        "M",
        "USD/bbl",
        0,
    ),
]


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS macro_series_meta (
            series_id       TEXT PRIMARY KEY,
            provider        TEXT NOT NULL,
            provider_code   TEXT NOT NULL,
            name            TEXT NOT NULL,
            category        TEXT NOT NULL,
            frequency       TEXT NOT NULL,
            unit            TEXT NOT NULL,
            is_sa           INTEGER DEFAULT 0,
            last_updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS macro_observations (
            series_id       TEXT NOT NULL,
            obs_date        TEXT NOT NULL,
            value           REAL,
            fetched_at      TEXT NOT NULL,
            PRIMARY KEY (series_id, obs_date),
            FOREIGN KEY (series_id) REFERENCES macro_series_meta(series_id)
        );

        CREATE INDEX IF NOT EXISTS idx_macro_obs_date
            ON macro_observations(obs_date);
        """
    )
    conn.commit()


def fetch_and_store_series(conn: sqlite3.Connection, item: tuple) -> int:
    series_id, dbn_code, name, category, freq, unit, is_sa = item
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    df = dbnomics.fetch_series(dbn_code)
    if df is None or df.empty:
        raise ValueError(f"Brak danych dla kodu: {dbn_code}")

    # Czyszczenie: zostawiamy tylko period i value, usuwamy NaN
    clean = df[["period", "value"]].dropna(subset=["value"]).copy()
    clean["obs_date"] = pd.to_datetime(clean["period"]).dt.strftime("%Y-%m-%d")
    clean["value"] = pd.to_numeric(clean["value"], errors="coerce")
    clean = clean.dropna(subset=["value"])

    # Upsert metadanych
    conn.execute(
        """
        INSERT INTO macro_series_meta (
            series_id, provider, provider_code, name, category,
            frequency, unit, is_sa, last_updated_at
        )
        VALUES (?, 'DBNOMICS', ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(series_id) DO UPDATE SET
            provider_code = excluded.provider_code,
            name = excluded.name,
            last_updated_at = excluded.last_updated_at
        """,
        (series_id, dbn_code, name, category, freq, unit, is_sa, now_iso),
    )

    # Upsert obserwacji
    rows = [
        (series_id, row.obs_date, float(row.value), now_iso)
        for row in clean.itertuples(index=False)
    ]
    conn.executemany(
        """
        INSERT INTO macro_observations (series_id, obs_date, value, fetched_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(series_id, obs_date) DO UPDATE SET
            value = excluded.value,
            fetched_at = excluded.fetched_at
        """,
        rows,
    )
    conn.commit()
    return len(rows)


def run_etl() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        init_db(conn)
        for item in SERIES_CATALOG:
            series_id, dbn_code = item[0], item[1]
            try:
                count = fetch_and_store_series(conn, item)
                print(f"[OK] {series_id:15s} | {count:4d} obs | {dbn_code}")
            except Exception as exc:
                print(f"[ERR] {series_id:14s} | {dbn_code} -> {exc}")


if __name__ == "__main__":
    run_etl()