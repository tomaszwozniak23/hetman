"""Straznik jakosci danych obligacyjnych (Quality Gate) â€” HETMAN Terminal."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any


@dataclass(frozen=True)
class QualityReport:
    passed: bool
    errors: tuple[str, ...]
    warnings: tuple[str, ...]
    derived_spreads_bps: dict[str, float | None]


def _check_yield_range(label: str, val: float | None, errors: list[str]) -> None:
    if val is None:
        return
    if not (-2.0 <= val <= 25.0):
        errors.append(f"Podejrzana wartosc rentownosci dla {label}: {val}% (poza przedzialem [-2%, 25%]).")


def validate_snapshot(snapshot: dict[str, Any], current_month: str | None = None) -> QualityReport:
    """Przeprowadza kontrole jakosci kompletnego snapshotu danych obligacyjnych."""
    errors: list[str] = []
    warnings: list[str] = []
    month_now = current_month or datetime.now(timezone.utc).strftime("%Y-%m")

    # 1. Kontrola NBP
    nbp = snapshot.get("nbp_rates", {})
    ref_rate = (nbp.get("rates_pct") or {}).get("reference")
    if ref_rate is None:
        errors.append("Brak stopy referencyjnej NBP.")
    else:
        _check_yield_range("NBP stopa referencyjna", ref_rate, errors)

    # 2. Kontrola kursow walut NBP
    fx = (snapshot.get("nbp_fx") or {}).get("fx_pln") or {}
    for ccy in ("EUR", "USD"):
        val = fx.get(ccy)
        if val is None or not (1.5 <= val <= 10.0):
            warnings.append(f"Brak lub podejrzany kurs {ccy}/PLN: {val}")

    # 3. Kontrola krzywej EUR AAA (ECB)
    eur_curve = (snapshot.get("ecb_eur_curve") or {}).get("yields_pct") or {}
    for tenor, val in eur_curve.items():
        _check_yield_range(f"EUR AAA {tenor}", val, errors)
    if eur_curve.get("10Y") is None:
        warnings.append("Brak rentownosci 10Y w krzywej EUR AAA (ECB).")

    # 4. Kontrola krzywej US Treasury
    us_curve = (snapshot.get("us_treasury_curve") or {}).get("yields_pct") or {}
    for tenor, val in us_curve.items():
        _check_yield_range(f"US Treasury {tenor}", val, errors)
    if us_curve.get("10Y") is None:
        warnings.append("Brak rentownosci 10Y w krzywej US Treasury.")

    # 5. Kontrola PL 10Y (ECB)
    pl_10y = (snapshot.get("ecb_pl_10y") or {}).get("yield_10y_pct")
    if pl_10y is None:
        warnings.append("Brak miesiecznej referencyjnej rentownosci PL 10Y z ECB.")
    else:
        _check_yield_range("PL 10Y (ECB)", pl_10y, errors)

    # 6. Kontrola oferty detalicznej MF
    mf = snapshot.get("mf_retail_offer") or {}
    if mf.get("status") != "VERIFIED":
        warnings.append(
            f"Oferta detaliczna MF ma status '{mf.get('status')}'. "
            "Zweryfikuj stawki na obligacjeskarbowe.pl i ustaw VERIFIED."
        )
    if mf.get("effective_month") != month_now:
        warnings.append(
            f"Oferta MF dotyczy miesiaca {mf.get('effective_month')}, a biezacy miesiac to {month_now}."
        )
    for bond in mf.get("bonds", []):
        _check_yield_range(f"MF {bond.get('code')}", bond.get("first_period_rate_pct"), errors)

    # 7. Pochodne spready w punktach bazowych (bps = % * 100)
    def _spread_bps(a: float | None, b: float | None) -> float | None:
        if a is None or b is None:
            return None
        return round((a - b) * 100.0, 1)

    spreads = {
        "us_10y_minus_3m_bps": _spread_bps(us_curve.get("10Y"), us_curve.get("3M")),
        "eur_10y_minus_3m_bps": _spread_bps(eur_curve.get("10Y"), eur_curve.get("3M")),
        "pl_10y_minus_eur_10y_bps": _spread_bps(pl_10y, eur_curve.get("10Y")),
        "pl_10y_minus_us_10y_bps": _spread_bps(pl_10y, us_curve.get("10Y")),
    }

    return QualityReport(
        passed=len(errors) == 0,
        errors=tuple(errors),
        warnings=tuple(warnings),
        derived_spreads_bps=spreads,
    )