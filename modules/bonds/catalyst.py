"""Silnik analizy i kontroli plynnosci obligacji rynku Catalyst (GPW).

Obsluguje:
- obligacje skarbowe hurtowe (DS, PS, OK, WZ),
- korporacyjne (z opcjami call/put i zabezpieczeniami),
- bankowe z klasyfikacja w hierarchii MREL (Covered, SP, SNP, Tier 2, AT1),
- listy zastawne i obligacje komunalne (JST).
"""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Literal, Sequence

from .math_engine import (
    calculate_accrued_interest,
    calculate_duration_convexity,
    calculate_ytc_or_ytp,
    calculate_ytm,
)

BondSegment = Literal["treasury_wholesale", "corporate", "bank", "covered_bond", "municipal"]
CouponType = Literal["fixed", "floating"]
BankTierCode = Literal["N/A", "Covered", "SP", "SNP", "Tier 2", "AT1"]
LiquidityGrade = Literal["WYSOKA", "SREDNIA", "NISKA", "BRAK_TRANSAKCJI"]

BANK_TIER_LEVEL_MAP: dict[str, int] = {
    "Covered": 1,
    "SP": 2,
    "SNP": 3,
    "Tier 2": 4,
    "AT1": 5,
}


@dataclass(frozen=True)
class CatalystBondRecord:
    """Pojedyncza seria obligacji notowana na Catalyst (lub wprowadzona z CSV)."""

    ticker: str
    issuer: str
    segment: BondSegment
    coupon_type: CouponType
    nominal: float
    clean_price_pct: float  # np. 100.50 oznacza 100,50% nominalu
    periods_remaining: int
    freq: int = 2  # na Catalyst dominuja wyplaty polroczne (2) lub roczne (1)
    days_accrued: int = 0
    days_in_period: int = 182
    fixed_rate_pct: float | None = None
    base_rate_name: str = ""  # np. "WIBOR 6M" lub "WIBOR 3M"
    base_rate_pct: float | None = None
    margin_pct: float = 0.0
    bank_tier: BankTierCode = "N/A"
    collateral: str = "Niezabezpieczone"
    call_price_pct: float | None = None
    periods_to_call: int | None = None
    put_price_pct: float | None = None
    periods_to_put: int | None = None
    last_trade_date: str | None = None  # YYYY-MM-DD
    turnover_30d_pln: float = 0.0
    data_status: str = "PRZYKLADOWE_DANE_TESTOWE"


@dataclass(frozen=True)
class LiquidityAssessment:
    grade: LiquidityGrade
    days_since_trade: int | None
    turnover_30d_pln: float
    is_stale_price: bool
    warning: str


@dataclass(frozen=True)
class CatalystBondAnalysis:
    ticker: str
    issuer: str
    segment: BondSegment
    bank_tier: BankTierCode
    bank_tier_level: int | None
    coupon_type: CouponType
    current_coupon_pct: float
    clean_price_pln: float
    accrued_interest_pln: float
    dirty_price_pln: float
    ytm_pct: float
    ytc_pct: float | None
    ytp_pct: float | None
    yield_to_worst_pct: float
    interest_rate_mod_duration: float
    credit_spread_duration: float
    convexity: float
    spread_over_benchmark_bps: float | None
    collateral: str
    liquidity: LiquidityAssessment
    data_status: str


def evaluate_liquidity(
    last_trade_date: str | None,
    turnover_30d_pln: float,
    reference_date: date | None = None,
) -> LiquidityAssessment:
    """Twardy filtr plynnosci Catalysta â€” chroni przed wycena po martwym kursie."""
    ref = reference_date or date.today()

    if not last_trade_date or turnover_30d_pln <= 0.0:
        return LiquidityAssessment(
            grade="BRAK_TRANSAKCJI",
            days_since_trade=None,
            turnover_30d_pln=max(0.0, turnover_30d_pln),
            is_stale_price=True,
            warning="Brak aktualnych transakcji â€” kurs moze byc nieaktualny, ostroznie ze zleceniem PKC.",
        )

    trade_dt = date.fromisoformat(last_trade_date)
    days_since = max(0, (ref - trade_dt).days)

    if days_since > 14 or turnover_30d_pln < 50_000.0:
        stale = days_since > 14
        msg = (
            f"Niska plynnosc (ostatnia transakcja {days_since} dni temu, obrot 30d: "
            f"{turnover_30d_pln:,.0f} PLN). Uzywaj wylacznie zlecen z limitem ceny."
        ).replace(",", " ")
        return LiquidityAssessment(
            grade="NISKA",
            days_since_trade=days_since,
            turnover_30d_pln=turnover_30d_pln,
            is_stale_price=stale,
            warning=msg,
        )

    if days_since <= 7 and turnover_30d_pln >= 500_000.0:
        return LiquidityAssessment(
            grade="WYSOKA",
            days_since_trade=days_since,
            turnover_30d_pln=turnover_30d_pln,
            is_stale_price=False,
            warning="",
        )

    return LiquidityAssessment(
        grade="SREDNIA",
        days_since_trade=days_since,
        turnover_30d_pln=turnover_30d_pln,
        is_stale_price=False,
        warning="Umiarkowana plynnosc â€” przed transakcja sprawdz arkusz ofert (spread kupno/sprzedaz).",
    )


def analyze_catalyst_bond(
    bond: CatalystBondRecord,
    *,
    override_base_rate_pct: float | None = None,
    benchmark_yield_pct: float | None = None,
    reference_date: date | None = None,
) -> CatalystBondAnalysis:
    """Przelicza pelny zestaw miar wyceny, opcji call/put, duration i plynnosci."""
    if bond.coupon_type == "fixed":
        if bond.fixed_rate_pct is None:
            raise ValueError(f"{bond.ticker}: obligacja stalokuponowa wymaga fixed_rate_pct.")
        current_coupon_pct = bond.fixed_rate_pct
    else:
        base_pct = override_base_rate_pct if override_base_rate_pct is not None else bond.base_rate_pct
        if base_pct is None:
            raise ValueError(f"{bond.ticker}: obligacja zmiennokuponowa wymaga base_rate_pct.")
        current_coupon_pct = base_pct + bond.margin_pct

    coupon_dec = current_coupon_pct / 100.0
    clean_pln = bond.nominal * (bond.clean_price_pct / 100.0)
    ai_pln = calculate_accrued_interest(
        nominal=bond.nominal,
        annual_coupon_rate=coupon_dec,
        days_accrued=bond.days_accrued,
        days_in_period=bond.days_in_period,
        freq=bond.freq,
    )
    dirty_pln = clean_pln + ai_pln
    fraction_elapsed = bond.days_accrued / bond.days_in_period

    risk = calculate_duration_convexity(
        clean_price=clean_pln,
        nominal=bond.nominal,
        annual_coupon_rate=coupon_dec,
        periods_remaining=bond.periods_remaining,
        freq=bond.freq,
        days_accrued=bond.days_accrued,
        days_in_period=bond.days_in_period,
    )

    ytm_pct = risk.ytm * 100.0

    # Opcja Call (YTC) i Put (YTP)
    ytc_pct: float | None = None
    if bond.call_price_pct is not None and bond.periods_to_call is not None:
        ytc = calculate_ytc_or_ytp(
            dirty_price=dirty_pln,
            nominal=bond.nominal,
            annual_coupon_rate=coupon_dec,
            periods_to_option=bond.periods_to_call,
            option_price=bond.nominal * (bond.call_price_pct / 100.0),
            freq=bond.freq,
            fraction_elapsed=fraction_elapsed,
        )
        ytc_pct = ytc * 100.0

    ytp_pct: float | None = None
    if bond.put_price_pct is not None and bond.periods_to_put is not None:
        ytp = calculate_ytc_or_ytp(
            dirty_price=dirty_pln,
            nominal=bond.nominal,
            annual_coupon_rate=coupon_dec,
            periods_to_option=bond.periods_to_put,
            option_price=bond.nominal * (bond.put_price_pct / 100.0),
            freq=bond.freq,
            fraction_elapsed=fraction_elapsed,
        )
        ytp_pct = ytp * 100.0

    # Yield to Worst = najnizsza z (YTM, YTC) z punktu widzenia ryzyka wczesniejszego wykupu przez emitenta
    ytw_pct = min(ytm_pct, ytc_pct) if ytc_pct is not None else ytm_pct

    # Kluczowa roznica (sylabus maklerski / CFA):
    # - Staly kupon: Modified Duration = pelna wrazliwosc na stopy procentowe.
    # - Zmienny kupon (FRN): duration stopy % ~ czas do resetu najblizszego kuponu,
    #   natomiast credit_spread_duration odpowiada wrazliwosci na zmiane marzy kredytowej emitenta.
    if bond.coupon_type == "fixed":
        ir_mod_duration = risk.modified_duration
        credit_spread_duration = risk.modified_duration
    else:
        years_to_reset = max(0.0, (bond.days_in_period - bond.days_accrued) / 365.0)
        ir_mod_duration = years_to_reset / (1.0 + risk.ytm / bond.freq)
        credit_spread_duration = risk.modified_duration

    spread_bps = (
        round((ytm_pct - benchmark_yield_pct) * 100.0, 1)
        if benchmark_yield_pct is not None
        else None
    )

    liquidity = evaluate_liquidity(
        last_trade_date=bond.last_trade_date,
        turnover_30d_pln=bond.turnover_30d_pln,
        reference_date=reference_date,
    )

    return CatalystBondAnalysis(
        ticker=bond.ticker,
        issuer=bond.issuer,
        segment=bond.segment,
        bank_tier=bond.bank_tier,
        bank_tier_level=BANK_TIER_LEVEL_MAP.get(bond.bank_tier),
        coupon_type=bond.coupon_type,
        current_coupon_pct=round(current_coupon_pct, 4),
        clean_price_pln=round(clean_pln, 2),
        accrued_interest_pln=round(ai_pln, 2),
        dirty_price_pln=round(dirty_pln, 2),
        ytm_pct=round(ytm_pct, 4),
        ytc_pct=round(ytc_pct, 4) if ytc_pct is not None else None,
        ytp_pct=round(ytp_pct, 4) if ytp_pct is not None else None,
        yield_to_worst_pct=round(ytw_pct, 4),
        interest_rate_mod_duration=round(ir_mod_duration, 4),
        credit_spread_duration=round(credit_spread_duration, 4),
        convexity=round(risk.convexity, 4),
        spread_over_benchmark_bps=spread_bps,
        collateral=bond.collateral,
        liquidity=liquidity,
        data_status=bond.data_status,
    )


def filter_catalyst_analyses(
    analyses: Sequence[CatalystBondAnalysis],
    *,
    segments: Sequence[BondSegment] | None = None,
    min_ytm_pct: float | None = None,
    max_ir_duration: float | None = None,
    exclude_stale_prices: bool = False,
    min_turnover_30d_pln: float = 0.0,
) -> list[CatalystBondAnalysis]:
    """Filtruje przeliczone serie Catalysta wedlug kryteriow jakosci i ryzyka."""
    out: list[CatalystBondAnalysis] = []
    for item in analyses:
        if segments and item.segment not in segments:
            continue
        if min_ytm_pct is not None and item.ytm_pct < min_ytm_pct:
            continue
        if max_ir_duration is not None and item.interest_rate_mod_duration > max_ir_duration:
            continue
        if exclude_stale_prices and item.liquidity.is_stale_price:
            continue
        if item.liquidity.turnover_30d_pln < min_turnover_30d_pln:
            continue
        out.append(item)
    return sorted(out, key=lambda x: x.yield_to_worst_pct, reverse=True)


def load_catalyst_json(filepath: str | Path = "data/catalyst_sample.json") -> list[CatalystBondRecord]:
    """Wczytuje liste serii Catalyst z pliku JSON."""
    path = Path(filepath)
    if not path.exists():
        raise FileNotFoundError(f"Brak pliku danych Catalyst: {path}")
    raw = json.loads(path.read_text(encoding="utf-8"))
    default_status = raw.get("status", "PRZYKLADOWE_DANE_TESTOWE")
    records: list[CatalystBondRecord] = []
    for row in raw.get("bonds", []):
        records.append(
            CatalystBondRecord(
                ticker=row["ticker"],
                issuer=row["issuer"],
                segment=row["segment"],
                coupon_type=row["coupon_type"],
                nominal=float(row["nominal"]),
                clean_price_pct=float(row["clean_price_pct"]),
                periods_remaining=int(row["periods_remaining"]),
                freq=int(row.get("freq", 2)),
                days_accrued=int(row.get("days_accrued", 0)),
                days_in_period=int(row.get("days_in_period", 182)),
                fixed_rate_pct=float(row["fixed_rate_pct"]) if row.get("fixed_rate_pct") is not None else None,
                base_rate_name=row.get("base_rate_name", ""),
                base_rate_pct=float(row["base_rate_pct"]) if row.get("base_rate_pct") is not None else None,
                margin_pct=float(row.get("margin_pct", 0.0)),
                bank_tier=row.get("bank_tier", "N/A"),
                collateral=row.get("collateral", "Niezabezpieczone"),
                call_price_pct=float(row["call_price_pct"]) if row.get("call_price_pct") is not None else None,
                periods_to_call=int(row["periods_to_call"]) if row.get("periods_to_call") is not None else None,
                put_price_pct=float(row["put_price_pct"]) if row.get("put_price_pct") is not None else None,
                periods_to_put=int(row["periods_to_put"]) if row.get("periods_to_put") is not None else None,
                last_trade_date=row.get("last_trade_date"),
                turnover_30d_pln=float(row.get("turnover_30d_pln", 0.0)),
                data_status=row.get("data_status", default_status),
            )
        )
    return records


def load_catalyst_csv(filepath: str | Path) -> list[CatalystBondRecord]:
    """Wczytuje wlasny plik CSV uzytkownika (separator ';' lub ',') z polskimi przecinkami."""
    path = Path(filepath)
    text = path.read_text(encoding="utf-8-sig")
    delimiter = ";" if text.splitlines()[0].count(";") >= text.splitlines()[0].count(",") else ","

    def _opt_float(val: str | None) -> float | None:
        if val is None or not val.strip():
            return None
        return float(val.strip().replace(",", "."))

    def _opt_int(val: str | None) -> int | None:
        if val is None or not val.strip():
            return None
        return int(float(val.strip().replace(",", ".")))

    records: list[CatalystBondRecord] = []
    for row in csv.DictReader(text.splitlines(), delimiter=delimiter):
        records.append(
            CatalystBondRecord(
                ticker=row["ticker"].strip(),
                issuer=row["issuer"].strip(),
                segment=row["segment"].strip(),  # type: ignore[arg-type]
                coupon_type=row["coupon_type"].strip(),  # type: ignore[arg-type]
                nominal=_opt_float(row.get("nominal")) or 1000.0,
                clean_price_pct=_opt_float(row.get("clean_price_pct")) or 100.0,
                periods_remaining=_opt_int(row.get("periods_remaining")) or 4,
                freq=_opt_int(row.get("freq")) or 2,
                days_accrued=_opt_int(row.get("days_accrued")) or 0,
                days_in_period=_opt_int(row.get("days_in_period")) or 182,
                fixed_rate_pct=_opt_float(row.get("fixed_rate_pct")),
                base_rate_name=(row.get("base_rate_name") or "").strip(),
                base_rate_pct=_opt_float(row.get("base_rate_pct")),
                margin_pct=_opt_float(row.get("margin_pct")) or 0.0,
                bank_tier=(row.get("bank_tier") or "N/A").strip(),  # type: ignore[arg-type]
                collateral=(row.get("collateral") or "Niezabezpieczone").strip(),
                call_price_pct=_opt_float(row.get("call_price_pct")),
                periods_to_call=_opt_int(row.get("periods_to_call")),
                put_price_pct=_opt_float(row.get("put_price_pct")),
                periods_to_put=_opt_int(row.get("periods_to_put")),
                last_trade_date=(row.get("last_trade_date") or "").strip() or None,
                turnover_30d_pln=_opt_float(row.get("turnover_30d_pln")) or 0.0,
                data_status="IMPORT_UZYTKOWNIKA_CSV",
            )
        )
    return records