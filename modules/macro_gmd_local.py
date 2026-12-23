r"""
HETMAN — Lokalny importer Global Macro Database (GMD_2026_09_csv_w_raw).
Zero zapytań sieciowych — czyta wyłącznie potrzebne kolumny z dysku i dopina do macro_lab_bundle.json.
Uruchomienie: .\.venv\Scripts\python.exe -m modules.macro_gmd_local
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from modules.env_config import get_gmd_dir

ROOT = Path(__file__).resolve().parents[1]
BUNDLE_PATH = ROOT / "web" / "data" / "macro_lab_bundle.json"

COUNTRIES = [
    ("POL", "Polska"),
    ("DEU", "Niemcy"),
    ("USA", "USA"),
    ("CHN", "Chiny"),
    ("CZE", "Czechy"),
    ("GBR", "Wielka Brytania"),
]

# (prefix_pliku, nazwa_kolumny, etykieta_PL, kategoria, is_rate, min_rok, licz_yoy)
GMD_SPECS = [
    ("rGDP", "rGDP", "PKB realne (poziom · GMD)", "Global Macro Database (GMD)", False, 1970, True),
    ("rGDP_pc_USD", "rGDP_pc_USD", "PKB realne per capita (USD · GMD)", "Global Macro Database (GMD)", False, 1970, False),
    ("infl", "infl", "Inflacja roczna (% · GMD)", "Global Macro Database (GMD)", True, 1970, False),
    ("unemp", "unemp", "Stopa bezrobocia (% · GMD)", "Global Macro Database (GMD)", True, 1970, False),
    ("cbrate", "cbrate", "Stopa banku centralnego (% · GMD)", "Global Macro Database (GMD)", True, 1970, False),
    ("ltrate", "ltrate", "Rentowność obligacji długoterminowych (% · GMD)", "Global Macro Database (GMD)", True, 1970, False),
    ("gen_govdebt_GDP", "gen_govdebt_GDP", "Dług publiczny (% PKB · GMD)", "Global Macro Database · Fiskalne", True, 1970, False),
    ("gen_govdef_GDP", "gen_govdef_GDP", "Deficyt sektora finansów publ. (% PKB · GMD)", "Global Macro Database · Fiskalne", True, 1970, False),
    ("rHPI", "rHPI", "Realne ceny mieszkań (rHPI · GMD)", "Global Macro Database · Nieruchomości i Kredyt", False, 1970, False),
    ("REER", "REER", "Realny efektywny kurs walutowy (REER · GMD)", "Global Macro Database · Nieruchomości i Kredyt", False, 1970, False),
    ("M3", "M3", "Podaż pieniądza M3 (GMD)", "Global Macro Database · Nieruchomości i Kredyt", False, 1970, True),
    ("CA_GDP", "CA_GDP", "Saldo rachunku bieżącego (% PKB · GMD)", "Global Macro Database · Handel i Inwestycje", True, 1970, False),
    ("exports_GDP", "exports_GDP", "Eksport (% PKB · GMD)", "Global Macro Database · Handel i Inwestycje", True, 1970, False),
    ("inv_GDP", "inv_GDP", "Inwestycje (% PKB · GMD)", "Global Macro Database · Handel i Inwestycje", True, 1970, False),
    ("BankingCrisis", "BankingCrisis", "Kryzys bankowy (0/1 · GMD)", "Global Macro Database · Kryzysy", True, 1950, False),
    ("CurrencyCrisis", "CurrencyCrisis", "Kryzys walutowy (0/1 · GMD)", "Global Macro Database · Kryzysy", True, 1950, False),
    ("SovDebtCrisis", "SovDebtCrisis", "Kryzys długu suwerennego (0/1 · GMD)", "Global Macro Database · Kryzysy", True, 1950, False),
]


def _find_csv(gmd_dir: Path, prefix: str) -> Path | None:
    exact = sorted(gmd_dir.glob(f"{prefix}_*.csv"))
    if exact:
        return exact[-1]
    direct = gmd_dir / f"{prefix}.csv"
    return direct if direct.exists() else None


def _build_series(
    sid: str,
    name: str,
    category: str,
    values: list[dict[str, Any]],
    is_rate: bool,
    source_file: str,
) -> dict[str, Any] | None:
    if len(values) < 8:
        return None
    return {
        "id": sid,
        "name": name,
        "category": category,
        "frequency": "annual",
        "is_rate": is_rate,
        "source": f"Global Macro Database ({source_file})",
        "last_date": values[-1]["date"],
        "values": values,
    }


def load_gmd_series(max_year: int = 2026) -> tuple[list[dict[str, Any]], dict[str, str]]:
    gmd_dir = get_gmd_dir()
    if not gmd_dir.exists():
        raise FileNotFoundError(f"Brak katalogu GMD: {gmd_dir}")

    iso_set = {iso for iso, _ in COUNTRIES}
    iso_names = dict(COUNTRIES)
    out: list[dict[str, Any]] = []
    status: dict[str, str] = {}

    for prefix, var_col, label, category, is_rate, min_year, compute_yoy in GMD_SPECS:
        csv_path = _find_csv(gmd_dir, prefix)
        if not csv_path:
            status[f"GMD_{prefix}"] = "missing_file"
            continue

        # Czytamy wyłącznie potrzebne kolumny (szybko i lekko pamięciowo)
        wanted = {"ISO3", "year", var_col, "forecast"}
        df = pd.read_csv(csv_path, usecols=lambda c: c in wanted, low_memory=False)
        if "ISO3" not in df.columns or "year" not in df.columns or var_col not in df.columns:
            status[f"GMD_{prefix}"] = "schema_mismatch"
            continue

        df = df[df["ISO3"].isin(iso_set)].copy()
        df["year"] = pd.to_numeric(df["year"], errors="coerce")
        df[var_col] = pd.to_numeric(df[var_col], errors="coerce")

        # Odetnij prognozy (forecast == 1) oraz lata przyszłe
        if "forecast" in df.columns:
            fc = pd.to_numeric(df["forecast"], errors="coerce").fillna(0)
            df = df[fc == 0]

        df = df.dropna(subset=["year", var_col])
        df["year"] = df["year"].astype(int)
        df = df[(df["year"] >= min_year) & (df["year"] <= max_year)]

        for iso, pl_name in COUNTRIES:
            sub = df[df["ISO3"] == iso].drop_duplicates(subset=["year"], keep="last").sort_values("year")
            if sub.empty:
                continue

            pts: list[dict[str, Any]] = []
            for yr, val in zip(sub["year"], sub[var_col]):
                fv = float(val)
                if math.isfinite(fv):
                    pts.append({"date": f"{yr}-12-31", "value": round(fv, 6)})

            sid = f"GMD_{iso}_{prefix}"
            item = _build_series(sid, f"{pl_name} · {label}", category, pts, is_rate, csv_path.name)
            if item:
                out.append(item)
                status[sid] = "local"

            # Dodatkowa seria dynamiki r/r % dla PKB realnego i M3 (tylko kolejne lata bez luk)
            if compute_yoy and len(pts) >= 10:
                yoy_pts: list[dict[str, Any]] = []
                years = sub["year"].tolist()
                vals = sub[var_col].tolist()
                for i in range(1, len(years)):
                    if years[i] == years[i - 1] + 1 and vals[i - 1] > 0:
                        pct = ((float(vals[i]) / float(vals[i - 1])) - 1.0) * 100.0
                        if math.isfinite(pct):
                            yoy_pts.append({"date": f"{years[i]}-12-31", "value": round(pct, 4)})
                yoy_sid = f"GMD_{iso}_{prefix}_YOY"
                yoy_label = f"{pl_name} · {label.replace('(poziom · GMD)', 'r/r (% · GMD)').replace('(GMD)', 'r/r (% · GMD)')}"
                yoy_item = _build_series(yoy_sid, yoy_label, category, yoy_pts, True, csv_path.name)
                if yoy_item:
                    out.append(yoy_item)
                    status[yoy_sid] = "local"

    return out, status


def main() -> None:
    if not BUNDLE_PATH.exists():
        raise FileNotFoundError(f"Brak pliku {BUNDLE_PATH}.")

    bundle = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    before = len(bundle.get("series", []))

    gmd_series, gmd_status = load_gmd_series()
    by_id = {s["id"]: s for s in bundle.get("series", []) if isinstance(s, dict) and s.get("id")}
    for item in gmd_series:
        by_id[item["id"]] = item

    bundle["series"] = list(by_id.values())
    bundle.setdefault("source_status", {}).update(gmd_status)
    bundle["generated_at_utc"] = datetime.now(timezone.utc).isoformat()
    BUNDLE_PATH.write_text(json.dumps(bundle, ensure_ascii=False), encoding="utf-8")

    after = len(bundle["series"])
    size_mb = BUNDLE_PATH.stat().st_size / (1024 * 1024)
    print(f"[OK] Global Macro Database załadowana lokalnie: {len(gmd_series)} serii (6 krajów)")
    print(f"     Serii w pakiecie: {before} -> {after} (+{after - before}) | Rozmiar bundle: {size_mb:.2f} MB")


if __name__ == "__main__":
    main()