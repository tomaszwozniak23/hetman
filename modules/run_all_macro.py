import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

import macro_derived
import macro_etl_dbnomics
import macro_etl_nbp_xlsx
import macro_etl_pl_apis
import macro_etl_stage3

DB_PATH = Path("hetman_macro.db")
SEED_CSV = Path("seed_history.csv")
SEED_XLSX = Path("seed_history.xlsx")
EXPORT_XLSX = Path("hetman_macro_export.xlsx")


def load_history_seed() -> None:
    """Ładuje jednorazowo archiwum (np. 2000–2020) bez nadpisywania świeżych danych z API."""
    seed_file = SEED_CSV if SEED_CSV.exists() else (SEED_XLSX if SEED_XLSX.exists() else None)
    if seed_file is None:
        print("[SKIP] Brak pliku seed_history.csv / seed_history.xlsx — pomijam archiwum.")
        return

    df = pd.read_csv(seed_file) if seed_file.suffix == ".csv" else pd.read_excel(seed_file)
    required = {"series_id", "obs_date", "value"}
    if not required.issubset(df.columns):
        raise ValueError(f"Plik {seed_file.name} musi mieć kolumny: {required}")

    df = df[["series_id", "obs_date", "value"]].dropna().copy()
    df["obs_date"] = pd.to_datetime(df["obs_date"]).dt.strftime("%Y-%m-%d")
    df["value"] = pd.to_numeric(df["value"], errors="coerce")
    df = df.dropna()

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = [
        (str(r.series_id), str(r.obs_date), float(r.value), now_iso)
        for r in df.itertuples(index=False)
    ]

    with sqlite3.connect(DB_PATH) as conn:
        macro_etl_dbnomics.init_db(conn)
        conn.executemany(
            """
            INSERT OR IGNORE INTO macro_observations (series_id, obs_date, value, fetched_at)
            VALUES (?, ?, ?, ?)
            """,
            rows,
        )
        conn.commit()
    print(f"[SEED] Załadowano/zweryfikowano {len(rows)} rekordów z {seed_file.name}.")


def export_to_excel() -> None:
    """Eksportuje zawsze świeży podgląd bazy SQLite do jednego pliku Excel."""
    if not DB_PATH.exists():
        return

    with sqlite3.connect(DB_PATH) as conn:
        snap = pd.read_sql_query(
            "SELECT * FROM macro_snapshot ORDER BY category, series_id", conn
        )
        obs = pd.read_sql_query(
            "SELECT obs_date, series_id, value FROM macro_observations ORDER BY obs_date",
            conn,
        )

    wide = obs.pivot(index="obs_date", columns="series_id", values="value").sort_index()

    with pd.ExcelWriter(EXPORT_XLSX, engine="openpyxl") as writer:
        snap.to_excel(writer, sheet_name="Snapshot", index=False)
        wide.to_excel(writer, sheet_name="Dane")

    print(f"[EXPORT] Zapisano gotowego Excela: {EXPORT_XLSX.resolve()}")


def main() -> None:
    steps = [
        ("ETAP 0: Archiwum historyczne (Seed)", load_history_seed),
        ("ETAP 1: DBnomics (Eurostat / ECB / WB)", macro_etl_dbnomics.run_etl),
        ("ETAP 2: NBP + PSE API v2", macro_etl_pl_apis.run_etl),
        ("ETAP 3: FRED + GUS DBW", macro_etl_stage3.run_etl),
        ("ETAP 3b: NBP XLSX (Inflacja bazowa + M3)", macro_etl_nbp_xlsx.run_etl),
        ("ETAP 4: Wskaźniki pochodne + Snapshot", macro_derived.run_derived),
        ("ETAP 5: Eksport do Excela", export_to_excel),
    ]

    for title, fn in steps:
        print(f"\n=== {title} ===")
        try:
            fn()
        except Exception as exc:
            print(f"[CRITICAL] {title} przerwany: {exc}")

    if DB_PATH.exists():
        with sqlite3.connect(DB_PATH) as conn:
            snap = pd.read_sql_query(
                """
                SELECT series_id, frequency AS f, last_date, last_value, delta_1p, zscore_roll AS z
                FROM macro_snapshot
                ORDER BY category, series_id
                """,
                conn,
            )
        print("\n=== STAN BAZY HETMAN MACRO ===")
        print(snap.to_string(index=False))


if __name__ == "__main__":
    main()