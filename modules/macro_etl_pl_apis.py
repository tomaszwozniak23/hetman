import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import httpx
import pandas as pd

DB_PATH = Path("hetman_macro.db")
HEADERS = {"Accept": "application/json", "User-Agent": "HETMAN-Terminal/1.0"}


def upsert_series(
    conn: sqlite3.Connection,
    meta: tuple,
    df: pd.DataFrame,
) -> int:
    """Zapisuje metadane i obserwacje (kolumny: obs_date, value) do SQLite."""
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


# =====================================================================
# 1. NBP API — Kursy średnie walut (Tabela A, paczki po 90 dni)
# =====================================================================
def fetch_nbp_fx(
    client: httpx.Client,
    currency: str,
    start_date: date,
    end_date: date,
) -> pd.DataFrame:
    records = []
    cur_start = start_date

    while cur_start <= end_date:
        cur_end = min(cur_start + timedelta(days=89), end_date)
        url = (
            f"https://api.nbp.pl/api/exchangerates/rates/A/"
            f"{currency}/{cur_start.isoformat()}/{cur_end.isoformat()}/?format=json"
        )
        resp = client.get(url)
        if resp.status_code == 404:
            # Brak notowań w danym oknie (np. same święta)
            cur_start = cur_end + timedelta(days=1)
            continue
        resp.raise_for_status()

        for r in resp.json().get("rates", []):
            records.append({"obs_date": r["effectiveDate"], "value": r["mid"]})

        cur_start = cur_end + timedelta(days=1)

    return pd.DataFrame(records)


# =====================================================================
# 2. PSE API v2 — RCE (cena energii) i zapotrzebowanie KSE (agregacja D)
# =====================================================================
def fetch_pse_odata(
    client: httpx.Client,
    endpoint: str,
    start_date: date,
    end_date: date,
) -> list[dict]:
    """Pobiera dane z PSE API v2 z obsługą paginacji OData (nextLink)."""
    base_url = f"https://api.raporty.pse.pl/api/{endpoint}"
    params = {
        "$filter": (
            f"business_date ge '{start_date.isoformat()}' "
            f"and business_date le '{end_date.isoformat()}'"
        ),
        "$first": 5000,
    }

    all_rows = []
    url = base_url
    while url:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
        all_rows.extend(payload.get("value", []))
        url = payload.get("nextLink")
        params = None  # nextLink ma już parametry w URL

    return all_rows


def fetch_pse_daily_mean(
    client: httpx.Client,
    endpoint: str,
    value_col: str,
    start_date: date,
    end_date: date,
) -> pd.DataFrame:
    rows = fetch_pse_odata(client, endpoint, start_date, end_date)
    if not rows:
        return pd.DataFrame(columns=["obs_date", "value"])

    df = pd.DataFrame(rows)
    if value_col not in df.columns:
        raise KeyError(
            f"Brak kolumny '{value_col}' w {endpoint}. Dostępne: {list(df.columns)}"
        )

    df[value_col] = pd.to_numeric(df[value_col], errors="coerce")
    daily = (
        df.groupby("business_date", as_index=False)[value_col]
        .mean()
        .rename(columns={"business_date": "obs_date", value_col: "value"})
    )
    return daily


# =====================================================================
# URUCHOMIENIE ETL
# =====================================================================
def run_etl() -> None:
    today = date.today()
    nbp_start = date(2020, 1, 1)
    # RCE w nowej formule 15-min wystartowało 14.06.2024
    pse_start = date(2024, 6, 14)

    with sqlite3.connect(DB_PATH) as conn, httpx.Client(
        headers=HEADERS, timeout=30.0
    ) as client:
        # 1. NBP: USD/PLN oraz EUR/PLN
        for curr in ("USD", "EUR"):
            series_id = f"NBP_{curr}_PLN"
            try:
                df = fetch_nbp_fx(client, curr, nbp_start, today)
                meta = (
                    series_id,
                    "NBP",
                    f"exchangerates/rates/A/{curr}",
                    f"Kurs średni NBP {curr}/PLN",
                    "FX",
                    "D",
                    "PLN",
                    0,
                )
                n = upsert_series(conn, meta, df)
                print(f"[OK] {series_id:18s} | {n:4d} obs")
            except Exception as exc:
                print(f"[ERR] {series_id:17s} -> {exc}")

        # 2. PSE: RCE (Rynkowa Cena Energii, średnia dobowa PLN/MWh)
        try:
            df_rce = fetch_pse_daily_mean(
                client, "rce-pln", "rce_pln", pse_start, today
            )
            meta_rce = (
                "PL_PSE_RCE_D",
                "PSE",
                "rce-pln",
                "Polska: Rynkowa Cena Energii (RCE, śr. dobowa)",
                "ENERGY",
                "D",
                "PLN/MWh",
                0,
            )
            n = upsert_series(conn, meta_rce, df_rce)
            print(f"[OK] {'PL_PSE_RCE_D':18s} | {n:4d} obs")
        except Exception as exc:
            print(f"[ERR] {'PL_PSE_RCE_D':17s} -> {exc}")

        # 3. PSE: Zapotrzebowanie na moc KSE (średnia dobowa MW)
        try:
            df_load = fetch_pse_daily_mean(
                client, "kse-load", "load_actual", pse_start, today
            )
            meta_load = (
                "PL_PSE_LOAD_D",
                "PSE",
                "kse-load",
                "Polska: Zapotrzebowanie na moc KSE (śr. dobowa)",
                "ENERGY",
                "D",
                "MW",
                0,
            )
            n = upsert_series(conn, meta_load, df_load)
            print(f"[OK] {'PL_PSE_LOAD_D':18s} | {n:4d} obs")
        except Exception as exc:
            print(f"[ERR] {'PL_PSE_LOAD_D':17s} -> {exc}")


if __name__ == "__main__":
    run_etl()