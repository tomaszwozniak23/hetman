import re
import sqlite3
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from urllib.parse import urljoin

import httpx
import pandas as pd

DB_PATH = Path("hetman_macro.db")
HEADERS = {"User-Agent": "HETMAN-Terminal/1.0"}

# Strony NBP, z których automatycznie wyciągamy aktualny link do .xlsx
NBP_CORE_CPI_PAGE = "https://nbp.pl/statystyka-i-sprawozdawczosc/inflacja-bazowa/"
NBP_M3_PAGE = "https://nbp.pl/statystyka-i-sprawozdawczosc/statystyka-monetarna-i-finansowa/podaz-pieniadza-m3-i-czynniki-jego-kreacji/"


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


def find_xlsx_url(client: httpx.Client, page_url: str, keyword: str) -> str:
    """Znajduje link do pliku .xlsx na stronie NBP pasujący do słowa kluczowego."""
    resp = client.get(page_url)
    resp.raise_for_status()
    links = re.findall(r'href=["\']([^"\']+\.xlsx?)["\']', resp.text, flags=re.IGNORECASE)
    for link in links:
        if keyword.lower() in link.lower():
            return urljoin(page_url, link)
    if links:
        return urljoin(page_url, links[0])
    raise RuntimeError(f"Nie znaleziono pliku XLSX na {page_url}")


def parse_core_cpi_xlsx(raw_bytes: bytes) -> pd.DataFrame:
    """
    Parsuje arkusz NBP z inflacją bazową (r/r).
    Szuka wiersza nagłówkowego z 'żywności i energii' i kolumny dat.
    """
    xl = pd.ExcelFile(BytesIO(raw_bytes))
    # Zwykle pierwszy arkusz zawiera dane r/r (analogiczny miesiąc roku poprzedniego = 100)
    sheet = xl.sheet_names[0]
    raw = xl.parse(sheet, header=None)

    header_row = None
    target_col = None
    for r_idx in range(min(20, len(raw))):
        row_vals = raw.iloc[r_idx].astype(str).str.lower()
        for c_idx, val in enumerate(row_vals):
            if "żywności" in val and "energii" in val:
                header_row = r_idx
                target_col = c_idx
                break
        if header_row is not None:
            break

    if header_row is None or target_col is None:
        raise ValueError(
            f"Nie znaleziono kolumny 'żywności i energii' w arkuszu '{sheet}'. "
            f"Dostępne arkusze: {xl.sheet_names}"
        )

    data = raw.iloc[header_row + 1 :].copy()
    # Pierwsza kolumna w plikach NBP to data (datetime lub 'YYYY-MM')
    dates = pd.to_datetime(data.iloc[:, 0], errors="coerce")
    vals = pd.to_numeric(
        data.iloc[:, target_col].astype(str).str.replace(",", ".", regex=False),
        errors="coerce",
    )

    out = pd.DataFrame({"obs_date": dates.dt.strftime("%Y-%m-%d"), "value": vals}).dropna()
    # NBP podaje czasem wskaźnik jako 103.5 zamiast 3.5% -> normalizacja do % r/r
    if not out.empty and out["value"].median() > 50:
        out["value"] = (out["value"] - 100.0).round(2)
    return out


def parse_m3_xlsx(raw_bytes: bytes) -> pd.DataFrame:
    """
    Parsuje plik NBP 'Podaż pieniądza M3 i czynniki jego kreacji'.
    Obsługuje układ, gdzie daty są w wierszu (kolumny = miesiące), a M3 w wierszu.
    """
    xl = pd.ExcelFile(BytesIO(raw_bytes))
    # Szukamy arkusza ze stanami (zwykle 'Stany' lub pierwszy arkusz)
    sheet = next((s for s in xl.sheet_names if "stan" in s.lower()), xl.sheet_names[0])
    raw = xl.parse(sheet, header=None)

    # 1. Znajdź wiersz z datami (najwięcej poprawnych dat w wierszu)
    date_row_idx = None
    parsed_dates = None
    for r_idx in range(min(15, len(raw))):
        cand = pd.to_datetime(raw.iloc[r_idx], errors="coerce")
        if cand.notna().sum() >= 12:
            date_row_idx = r_idx
            parsed_dates = cand
            break

    # 2. Znajdź wiersz z etykietą 'Podaż pieniądza M3' lub 'M3'
    m3_row_idx = None
    for r_idx in range(len(raw)):
        label = str(raw.iloc[r_idx, 0]).strip().lower()
        if "podaż pieniądza m3" in label or label == "m3":
            m3_row_idx = r_idx
            break

    if date_row_idx is None or m3_row_idx is None:
        raise ValueError(
            f"Nie udało się sparsować M3 z arkusza '{sheet}' "
            f"(date_row={date_row_idx}, m3_row={m3_row_idx}). Arkusze: {xl.sheet_names}"
        )

    records = []
    for c_idx, dt in enumerate(parsed_dates):
        if pd.isna(dt):
            continue
        val = pd.to_numeric(
            str(raw.iloc[m3_row_idx, c_idx]).replace(" ", "").replace(",", "."),
            errors="coerce",
        )
        if pd.notna(val):
            records.append({"obs_date": dt.strftime("%Y-%m-%d"), "value": float(val)})

    return pd.DataFrame(records).sort_values("obs_date")


def run_etl() -> None:
    with sqlite3.connect(DB_PATH) as conn, httpx.Client(
        headers=HEADERS, timeout=30.0, follow_redirects=True
    ) as client:
        # 1. Inflacja bazowa (r/r)
        try:
            url_core = find_xlsx_url(client, NBP_CORE_CPI_PAGE, "bazow")
            raw_core = client.get(url_core).content
            df_core = parse_core_cpi_xlsx(raw_core)
            meta_core = (
                "PL_CORE_CPI_YOY",
                "NBP_XLSX",
                url_core,
                "Polska: Inflacja bazowa (bez żywności i energii, r/r)",
                "INFLATION",
                "M",
                "% YoY",
                0,
            )
            n = upsert_series(conn, meta_core, df_core)
            print(f"[OK] {'PL_CORE_CPI_YOY':18s} | {n:4d} obs")
        except Exception as exc:
            print(f"[ERR] {'PL_CORE_CPI_YOY':17s} -> {exc}")

        # 2. Podaż pieniądza M3 (poziom + dynamika r/r)
        try:
            url_m3 = find_xlsx_url(client, NBP_M3_PAGE, "m3")
            raw_m3 = client.get(url_m3).content
            df_m3 = parse_m3_xlsx(raw_m3)

            meta_m3 = (
                "PL_M3_MLN",
                "NBP_XLSX",
                url_m3,
                "Polska: Podaż pieniądza M3 (stany)",
                "MONEY",
                "M",
                "mln PLN",
                0,
            )
            n_lvl = upsert_series(conn, meta_m3, df_m3)
            print(f"[OK] {'PL_M3_MLN':18s} | {n_lvl:4d} obs")

            # Od razu liczymy M3 r/r (%)
            df_m3_yoy = df_m3.copy()
            df_m3_yoy["value"] = df_m3_yoy["value"].pct_change(12) * 100.0
            df_m3_yoy = df_m3_yoy.dropna()
            meta_m3_yoy = (
                "PL_M3_YOY",
                "NBP_XLSX",
                url_m3,
                "Polska: Podaż pieniądza M3 (r/r)",
                "MONEY",
                "M",
                "% YoY",
                0,
            )
            n_yoy = upsert_series(conn, meta_m3_yoy, df_m3_yoy)
            print(f"[OK] {'PL_M3_YOY':18s} | {n_yoy:4d} obs")
        except Exception as exc:
            print(f"[ERR] {'PL_M3':17s} -> {exc}")


if __name__ == "__main__":
    run_etl()