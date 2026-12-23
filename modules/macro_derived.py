import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

DB_PATH = Path("hetman_macro.db")


def load_series(conn: sqlite3.Connection, series_id: str) -> pd.Series:
    df = pd.read_sql_query(
        """
        SELECT obs_date, value
        FROM macro_observations
        WHERE series_id = ?
        ORDER BY obs_date
        """,
        conn,
        params=(series_id,),
    )
    if df.empty:
        return pd.Series(dtype=float)
    s = df.set_index(pd.to_datetime(df["obs_date"]))["value"].astype(float)
    s.name = series_id
    return s


def save_derived(conn: sqlite3.Connection, meta: tuple, s: pd.Series) -> int:
    series_id, name, category, freq, unit = meta
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    clean = s.dropna()
    if clean.empty:
        return 0

    conn.execute(
        """
        INSERT INTO macro_series_meta (
            series_id, provider, provider_code, name, category,
            frequency, unit, is_sa, last_updated_at
        )
        VALUES (?, 'DERIVED', ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(series_id) DO UPDATE SET
            name = excluded.name,
            last_updated_at = excluded.last_updated_at
        """,
        (series_id, series_id, name, category, freq, unit, now_iso),
    )

    rows = [
        (series_id, idx.strftime("%Y-%m-%d"), float(val), now_iso)
        for idx, val in clean.items()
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


def build_derived_series(conn: sqlite3.Connection) -> None:
    # 1. Spread PL 10Y - DE 10Y (premia za ryzyko Polski w p.p.)
    pl10 = load_series(conn, "PL_10Y_YIELD")
    de10 = load_series(conn, "DE_10Y_YIELD")
    if not pl10.empty and not de10.empty:
        spread = (pl10 - de10).dropna()
        n = save_derived(
            conn,
            ("PL_DE_10Y_SPREAD", "Spread rentowności PL10Y - DE10Y", "RATES", "M", "p.p."),
            spread,
        )
        print(f"[DERIVED] PL_DE_10Y_SPREAD  | {n:4d} obs")

    # 2. Miedź LME (Bank Światowy) przeliczona na PLN (średnia mies. NBP)
    cu_usd = load_series(conn, "WB_COPPER_USD")
    usd_pln = load_series(conn, "NBP_USD_PLN")
    if not cu_usd.empty and not usd_pln.empty:
        usd_m = usd_pln.resample("MS").mean()
        cu_pln = (cu_usd * usd_m).dropna()
        n = save_derived(
            conn,
            ("WB_COPPER_PLN", "Miedź LME w PLN (śr. mies.)", "COMMODITIES", "M", "PLN/mt"),
            cu_pln,
        )
        print(f"[DERIVED] WB_COPPER_PLN     | {n:4d} obs")


def build_snapshot_table(conn: sqlite3.Connection) -> None:
    """Tworzy tabelę macro_snapshot gotową pod heatmapę / tabelę w UI."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS macro_snapshot (
            series_id      TEXT PRIMARY KEY,
            name           TEXT,
            category       TEXT,
            frequency      TEXT,
            unit           TEXT,
            last_date      TEXT,
            last_value     REAL,
            prev_value     REAL,
            delta_1p       REAL,
            zscore_roll    REAL,
            obs_count      INTEGER,
            updated_at     TEXT
        )
        """
    )

    meta_df = pd.read_sql_query("SELECT * FROM macro_series_meta", conn)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    snapshot_rows = []

    for row in meta_df.itertuples(index=False):
        s = load_series(conn, row.series_id)
        if s.empty:
            continue

        last_val = float(s.iloc[-1])
        prev_val = float(s.iloc[-2]) if len(s) >= 2 else np.nan
        delta_1p = last_val - prev_val if pd.notna(prev_val) else np.nan

        # Okno kroczące: 252 dla D, 36 dla M, 12 dla Q
        win = {"D": 252, "M": 36, "Q": 12}.get(row.frequency, 36)
        tail = s.tail(win)
        std = tail.std(ddof=1)
        zscore = float((last_val - tail.mean()) / std) if len(tail) >= 6 and std > 0 else np.nan

        snapshot_rows.append(
            (
                row.series_id,
                row.name,
                row.category,
                row.frequency,
                row.unit,
                s.index[-1].strftime("%Y-%m-%d"),
                round(last_val, 4),
                round(prev_val, 4) if pd.notna(prev_val) else None,
                round(delta_1p, 4) if pd.notna(delta_1p) else None,
                round(zscore, 2) if pd.notna(zscore) else None,
                int(len(s)),
                now_iso,
            )
        )

    conn.execute("DELETE FROM macro_snapshot")
    conn.executemany(
        """
        INSERT INTO macro_snapshot VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        snapshot_rows,
    )
    conn.commit()
    print(f"[SNAPSHOT] Zaktualizowano {len(snapshot_rows)} serii w tabeli macro_snapshot.")


def run_derived() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        build_derived_series(conn)
        build_snapshot_table(conn)


if __name__ == "__main__":
    run_derived()