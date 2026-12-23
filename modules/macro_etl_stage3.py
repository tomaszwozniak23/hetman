import os
import sqlite3
from datetime import datetime, timezone
from io import StringIO
from pathlib import Path

import httpx
import pandas as pd

DB_PATH = Path("hetman_macro.db")
HEADERS = {"User-Agent": "HETMAN-Terminal/1.0"}

# =====================================================================
# 1. FRED — Globalne tło (bezpośredni CSV, ZERO klucza API)
# =====================================================================
FRED_CATALOG = [
    (
        "US_HY_OAS",
        "BAMLH0A0HYM2",
        "USA: High Yield Credit Spread (ICE BofA OAS)",
        "GLOBAL_RISK",
        "D",
        "%",
    ),
    (
        "US_IG_OAS",
        "BAMLC0A0CM",
        "USA: Investment Grade Credit Spread (ICE BofA OAS)",
        "GLOBAL_RISK",
        "D",
        "%",
    ),
    (
        "US_10Y2Y",
        "T10Y2Y",
        "USA: Spread krzywej dochodowości 10Y-2Y",
        "GLOBAL_RATES",
        "D",
        "%",
    ),
    (
        "US_BROAD_USD",
        "DTWEXBGS",
        "USA: Nominal Broad U.S. Dollar Index",
        "GLOBAL_FX",
        "D",
        "index",
    ),
]


def upsert_series(conn: sqlite3.Connection, meta: tuple, df: pd.DataFrame) -> int:
    series_id, provider, provider_code, name, category, freq, unit, is_sa = meta
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    clean = df[["obs_date", "value"]].dropna().copy()
    clean["value"] = pd.to_numeric(clean["value"], errors="coerce")
    clean = clean.dropna()

    conn.execute(
        """
        INSERT INTO macro_series_meta (
            series_id, provider, provider_code, name, category,
            frequency, unit, is_sa, last_updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(series_id) DO UPDATE SET
            provider_code = excluded.provider_code,
            name = excluded.name,
            last_updated_at = excluded.last_updated_at
        """,
        (series_id, provider, provider_code, name, category, freq, unit, is_sa, now_iso),
    )

    rows = [
        (series_id, str(row.obs_date), float(row.value), now_iso)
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


def fetch_fred_csv(client: httpx.Client, fred_id: str) -> pd.DataFrame:
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={fred_id}"
    resp = client.get(url)
    resp.raise_for_status()

    df = pd.read_csv(StringIO(resp.text))
    # FRED zwraca pierwszą kolumnę jako 'observation_date' (starsze: 'DATE')
    date_col = df.columns[0]
    val_col = df.columns[1]
    df = df.rename(columns={date_col: "obs_date", val_col: "value"})
    df["value"] = pd.to_numeric(df["value"], errors="coerce")
    return df[["obs_date", "value"]].dropna()


# =====================================================================
# 2. GUS DBW API — Konektor pod polskie szeregi miesięczne
# =====================================================================
def fetch_gus_dbw_year(
    client: httpx.Client,
    api_key: str,
    id_zmienna: int,
    id_przekroj: int,
    year: int,
    id_okres: int = 247,  # 247 = okresy miesięczne (1..12) w słowniku DBW
) -> list[dict]:
    """
    Pobiera dane z GUS DBW dla jednego roku.
    Uwaga: id_zmienna i id_przekroj sprawdzisz w dokumentacji Swaggera:
    https://api-dbw.stat.gov.pl/
    """
    url = "https://api-dbw.stat.gov.pl/api/1.1.0/variable/variable-data-section"
    params = {
        "id-zmienna": id_zmienna,
        "id-przekroj": id_przekroj,
        "id-rok": year,
        "id-okres": id_okres,
        "ile-na-stronie": 5000,
        "numer-strony": 0,
        "lang": "pl",
    }
    headers = {**HEADERS, "X-ClientId": api_key, "Accept": "application/json"}
    resp = client.get(url, params=params, headers=headers)
    resp.raise_for_status()
    return resp.json().get("data", [])


# =====================================================================
# URUCHOMIENIE ETL
# =====================================================================
def run_etl() -> None:
    with sqlite3.connect(DB_PATH) as conn, httpx.Client(
        headers=HEADERS, timeout=30.0, follow_redirects=True
    ) as client:
        # 1. FRED (działa od strzała, bez klucza)
        for series_id, fred_id, name, cat, freq, unit in FRED_CATALOG:
            try:
                df = fetch_fred_csv(client, fred_id)
                meta = (series_id, "FRED", fred_id, name, cat, freq, unit, 0)
                n = upsert_series(conn, meta, df)
                print(f"[OK] {series_id:15s} | {n:5d} obs | FRED:{fred_id}")
            except Exception as exc:
                print(f"[ERR] {series_id:14s} | FRED:{fred_id} -> {exc}")

        # 2. GUS DBW (odpali się, gdy ustawisz zmienną GUS_DBW_API_KEY)
        gus_key = os.getenv("GUS_DBW_API_KEY")
        if not gus_key:
            print("[SKIP] GUS DBW — ustaw zmienną środowiskową GUS_DBW_API_KEY, żeby pobierać.")
        else:
            print("[INFO] Klucz GUS_DBW_API_KEY wykryty — gotowe do podpięcia id_zmienna/id_przekroj.")


if __name__ == "__main__":
    run_etl()