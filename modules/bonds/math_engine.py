"""Silnik matematyczny wyceny i analizy obligacji â€” HETMAN Terminal.

Wszystkie obliczenia opieraja sie na jawnych, weryfikowalnych wzorach:
- polskie obligacje detaliczne MF (kapitalizacja vs wyplata, podloga deflacyjna,
  ochrona kapitalu przy wczesniejszym wykupie, podatek Belki 19% vs IKE/IKZE),
- wzor Fishera dla realnej stopy zwrotu,
- cena czysta/brudna, narosle odsetki (AI), YTM, YTC/YTP, Duration (Macaulay/Modified), Convexity,
- obligacje zamienne na akcje oraz obligacje katastrofowe (Cat Bonds).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Sequence

BELKA_TAX_RATE = 0.19


@dataclass(frozen=True)
class RetailBondSpec:
    """Parametry pojedynczej serii detalicznych obligacji skarbowych MF."""

    code: str  # np. "OTS", "ROR", "DOR", "TOS", "COI", "EDO"
    name: str
    maturity_years: float
    rate_type: Literal["fixed", "nbp", "cpi"]
    first_period_rate: float  # np. 0.06 dla 6.0% w skali roku
    margin: float = 0.0  # marza ponad CPI lub stope NBP (0 dla staloprocentowych)
    payout_mode: Literal["maturity", "monthly", "annual_payout", "annual_cap"] = "annual_cap"
    early_redemption_fee_per_bond: float = 0.0  # w PLN za sztuke o nominale 100 zl
    nominal_per_bond: float = 100.0


@dataclass(frozen=True)
class PeriodCashflow:
    """Pojedynczy okres w harmonogramie przeplywow."""

    period_label: str
    annual_rate: float
    gross_interest: float
    tax: float
    net_interest: float
    ending_capital: float


@dataclass(frozen=True)
class RetailBondResult:
    """Wynik symulacji inwestycji w detaliczne obligacje skarbowe."""

    code: str
    quantity: int
    principal: float
    holding_years: float
    is_early_redemption: bool
    early_redemption_fee_applied: float
    total_gross_interest: float
    total_tax: float
    total_net_interest: float
    final_value: float
    nominal_total_return: float
    nominal_annualized_return: float
    real_total_return: float
    real_annualized_return: float
    schedule: tuple[PeriodCashflow, ...]


@dataclass(frozen=True)
class BondRiskMetrics:
    """Miary ryzyka stopy procentowej i ceny obligacji stalokuponowej."""

    clean_price: float
    accrued_interest: float
    dirty_price: float
    ytm: float
    macaulay_duration: float
    modified_duration: float
    convexity: float


@dataclass(frozen=True)
class ConvertibleBondAnalysis:
    """Wynik analizy obligacji zamiennej na akcje."""

    conversion_price: float
    conversion_value: float
    conversion_premium_pct: float
    investment_premium_pct: float
    parity_value_per_bond: float
    payoff_regime: str


@dataclass(frozen=True)
class CatBondAnalysis:
    """Wynik symulacji obligacji katastrofowej (Cat Bond)."""

    total_coupon_rate: float
    expected_loss_rate: float
    expected_annual_return: float
    no_trigger_payoff: float
    trigger_payoff: float


def calculate_after_tax_return(gross_return: float, tax_rate: float = BELKA_TAX_RATE) -> float:
    """Oblicza stope zwrotu po opodatkowaniu (strata nie generuje podatku)."""
    if tax_rate < 0.0 or tax_rate >= 1.0:
        raise ValueError("Stawka podatku musi miescic sie w przedziale [0, 1).")
    if gross_return <= 0.0:
        return gross_return
    return gross_return * (1.0 - tax_rate)


def calculate_real_return(nominal_net_return: float, inflation_rate: float) -> float:
    """Dokladny wzor Fishera: r_real = (1 + r_netto) / (1 + pi) - 1."""
    if 1.0 + inflation_rate <= 0.0:
        raise ValueError("Inflacja musi spelniac warunek 1 + pi > 0.")
    return (1.0 + nominal_net_return) / (1.0 + inflation_rate) - 1.0


def _get_rate_for_index(series: Sequence[float] | float, idx: int) -> float:
    """Zwraca wartosc stopy referencyjnej (CPI/NBP) dla zadanego okresu (0-based)."""
    if isinstance(series, (int, float)):
        return float(series)
    if len(series) == 0:
        return 0.0
    if idx < len(series):
        return float(series[idx])
    return float(series[-1])


def simulate_retail_bond(
    spec: RetailBondSpec,
    quantity: int,
    *,
    expected_cpi: Sequence[float] | float = 0.035,
    expected_nbp_rate: Sequence[float] | float = 0.0525,
    holding_years: float | None = None,
    tax_rate: float = BELKA_TAX_RATE,
) -> RetailBondResult:
    """Symuluje polska obligacje detaliczna MF zgodnie z logika listow emisyjnych.

    Kluczowe mechaniki:
    - OTS: jednorazowy okres 3M, wczesniejszy wykup zeruje odsetki bez naruszenia kapitalu.
    - TOS / EDO: coroczna kapitalizacja, podatek Belki pobierany raz na koncu (lub przy wykupie).
    - COI: coroczna wyplata odsetek, podatek Belki pobierany co roku od wyplacanego kuponu.
    - ROR / DOR: comiesieczna wyplata odsetek (1. miesiac staly, kolejne NBP + marza).
    - Podloga deflacyjna: przy CPI < 0 do wzoru wchodzi 0% + marza.
    - Wczesniejszy wykup: oplata nie moze obnizyc lacznej kwoty ponizej wplaconego kapitalu.
    """
    if quantity <= 0:
        raise ValueError("Liczba obligacji musi byc dodatnia.")
    if tax_rate < 0.0 or tax_rate >= 1.0:
        raise ValueError("Stawka podatku musi miescic sie w przedziale [0, 1).")

    principal = quantity * spec.nominal_per_bond
    actual_years = spec.maturity_years if holding_years is None else min(holding_years, spec.maturity_years)
    if actual_years <= 0.0:
        raise ValueError("Okres utrzymywania musi byc dodatni.")

    is_early = actual_years < spec.maturity_years - 1e-9
    raw_fee = spec.early_redemption_fee_per_bond * quantity if is_early else 0.0

    schedule: list[PeriodCashflow] = []
    total_gross = 0.0
    total_tax = 0.0
    total_net = 0.0
    applied_fee = 0.0

    # --- Przypadek 1: OTS (3-miesieczne, wyplata na koncu) ---
    if spec.payout_mode == "maturity":
        if is_early:
            # Wczesniejszy wykup OTS oznacza brak odsetek i zwrot 100% kapitalu
            applied_fee = principal * spec.first_period_rate * actual_years
            schedule.append(
                PeriodCashflow("Wykup wczesniejszy", spec.first_period_rate, 0.0, 0.0, 0.0, principal)
            )
        else:
            gross = principal * spec.first_period_rate * spec.maturity_years
            tax = gross * tax_rate
            net = gross - tax
            total_gross, total_tax, total_net = gross, tax, net
            schedule.append(
                PeriodCashflow("Okres 3M", spec.first_period_rate, gross, tax, net, principal + net)
            )
        final_value = principal + total_net

    # --- Przypadek 2: TOS / EDO (kapitalizacja roczna, podatek raz na koncu) ---
    elif spec.payout_mode == "annual_cap":
        full_years = int(actual_years + 1e-9)
        rem_year = max(0.0, actual_years - full_years)
        capital = principal

        for yr in range(1, full_years + 1):
            if yr == 1 or spec.rate_type == "fixed":
                rate = spec.first_period_rate
            else:
                cpi_val = _get_rate_for_index(expected_cpi, yr - 2)
                rate = max(0.0, cpi_val) + spec.margin
            gross_yr = capital * rate
            capital += gross_yr
            schedule.append(
                PeriodCashflow(f"Rok {yr} (kap.)", rate, gross_yr, 0.0, gross_yr, capital)
            )

        if rem_year > 1e-9:
            yr = full_years + 1
            if yr == 1 or spec.rate_type == "fixed":
                rate = spec.first_period_rate
            else:
                cpi_val = _get_rate_for_index(expected_cpi, yr - 2)
                rate = max(0.0, cpi_val) + spec.margin
            gross_part = capital * rate * rem_year
            capital += gross_part
            schedule.append(
                PeriodCashflow(f"Rok {yr} (czesc {rem_year:.2f})", rate, gross_part, 0.0, gross_part, capital)
            )

        total_gross = capital - principal
        applied_fee = min(total_gross, raw_fee) if is_early else 0.0
        taxable_interest = max(0.0, total_gross - applied_fee)
        total_tax = taxable_interest * tax_rate
        total_net = taxable_interest - total_tax
        final_value = principal + total_net

    # --- Przypadek 3: COI (wyplata roczna, podatek co roku) ---
    elif spec.payout_mode == "annual_payout":
        full_years = int(actual_years + 1e-9)
        rem_year = max(0.0, actual_years - full_years)

        for yr in range(1, full_years + 1):
            if yr == 1 or spec.rate_type == "fixed":
                rate = spec.first_period_rate
            else:
                cpi_val = _get_rate_for_index(expected_cpi, yr - 2)
                rate = max(0.0, cpi_val) + spec.margin
            gross_yr = principal * rate
            # Jezeli wczesniejszy wykup wypada dokladnie na koniec ostatniego pelnego roku
            if is_early and rem_year <= 1e-9 and yr == full_years:
                applied_fee = min(gross_yr + total_gross, raw_fee)
                taxable_yr = max(0.0, gross_yr - applied_fee)
                tax_yr = taxable_yr * tax_rate
                net_yr = taxable_yr - tax_yr
            else:
                tax_yr = gross_yr * tax_rate
                net_yr = gross_yr - tax_yr
            total_gross += gross_yr
            total_tax += tax_yr
            total_net += net_yr
            schedule.append(
                PeriodCashflow(f"Rok {yr}", rate, gross_yr, tax_yr, net_yr, principal + total_net)
            )

        if rem_year > 1e-9:
            yr = full_years + 1
            if yr == 1 or spec.rate_type == "fixed":
                rate = spec.first_period_rate
            else:
                cpi_val = _get_rate_for_index(expected_cpi, yr - 2)
                rate = max(0.0, cpi_val) + spec.margin
            gross_part = principal * rate * rem_year
            total_gross += gross_part
            # Oplata nie narusza wplaconego kapitalu (lacznie z wyplaconymi odsetkami)
            applied_fee = min(gross_part if full_years == 0 else total_gross, raw_fee)
            fee_from_current = min(gross_part, applied_fee)
            fee_excess = max(0.0, applied_fee - fee_from_current)
            taxable_part = max(0.0, gross_part - fee_from_current)
            tax_part = taxable_part * tax_rate
            net_part = taxable_part - tax_part - fee_excess
            total_tax += tax_part
            total_net += net_part
            schedule.append(
                PeriodCashflow(
                    f"Rok {yr} (wykup czesc.)",
                    rate,
                    gross_part,
                    tax_part,
                    net_part,
                    principal + total_net,
                )
            )

        final_value = principal + total_net

    # --- Przypadek 4: ROR / DOR (wyplata miesieczna) ---
    elif spec.payout_mode == "monthly":
        total_months_float = actual_years * 12.0
        full_months = int(total_months_float + 1e-9)
        rem_month = max(0.0, total_months_float - full_months)

        for m in range(1, full_months + 1):
            if m == 1 or spec.rate_type == "fixed":
                rate = spec.first_period_rate
            else:
                nbp_val = _get_rate_for_index(expected_nbp_rate, m - 2)
                rate = max(0.0, nbp_val) + spec.margin
            gross_m = principal * rate / 12.0
            if is_early and rem_month <= 1e-9 and m == full_months:
                applied_fee = min(gross_m if m == 1 else total_gross + gross_m, raw_fee)
                fee_curr = min(gross_m, applied_fee)
                fee_exc = max(0.0, applied_fee - fee_curr)
                taxable_m = max(0.0, gross_m - fee_curr)
                tax_m = taxable_m * tax_rate
                net_m = taxable_m - tax_m - fee_exc
            else:
                tax_m = gross_m * tax_rate
                net_m = gross_m - tax_m
            total_gross += gross_m
            total_tax += tax_m
            total_net += net_m
            schedule.append(
                PeriodCashflow(f"Miesiac {m}", rate, gross_m, tax_m, net_m, principal + total_net)
            )

        if rem_month > 1e-9:
            m = full_months + 1
            if m == 1 or spec.rate_type == "fixed":
                rate = spec.first_period_rate
            else:
                nbp_val = _get_rate_for_index(expected_nbp_rate, m - 2)
                rate = max(0.0, nbp_val) + spec.margin
            gross_part = principal * rate * (rem_month / 12.0)
            total_gross += gross_part
            applied_fee = min(gross_part if full_months == 0 else total_gross, raw_fee)
            fee_curr = min(gross_part, applied_fee)
            fee_exc = max(0.0, applied_fee - fee_curr)
            taxable_part = max(0.0, gross_part - fee_curr)
            tax_part = taxable_part * tax_rate
            net_part = taxable_part - tax_part - fee_exc
            total_tax += tax_part
            total_net += net_part
            schedule.append(
                PeriodCashflow(
                    f"Miesiac {m} (wykup czesc.)",
                    rate,
                    gross_part,
                    tax_part,
                    net_part,
                    principal + total_net,
                )
            )

        final_value = principal + total_net
    else:
        raise ValueError(f"Nieznany tryb wyplaty: {spec.payout_mode}")

    # Skumulowana inflacja za okres trzymania (do wzoru Fishera)
    cumulative_cpi_factor = 1.0
    full_cpi_years = int(actual_years)
    rem_cpi_year = actual_years - full_cpi_years
    for idx in range(full_cpi_years):
        cumulative_cpi_factor *= 1.0 + _get_rate_for_index(expected_cpi, idx)
    if rem_cpi_year > 1e-9:
        last_cpi = _get_rate_for_index(expected_cpi, full_cpi_years)
        cumulative_cpi_factor *= (1.0 + last_cpi) ** rem_cpi_year

    cumulative_inflation = cumulative_cpi_factor - 1.0
    nominal_total_return = (final_value / principal) - 1.0
    nominal_annualized_return = (final_value / principal) ** (1.0 / actual_years) - 1.0
    real_total_return = calculate_real_return(nominal_total_return, cumulative_inflation)
    real_annualized_return = (1.0 + real_total_return) ** (1.0 / actual_years) - 1.0

    return RetailBondResult(
        code=spec.code,
        quantity=quantity,
        principal=principal,
        holding_years=actual_years,
        is_early_redemption=is_early,
        early_redemption_fee_applied=applied_fee,
        total_gross_interest=total_gross,
        total_tax=total_tax,
        total_net_interest=total_net,
        final_value=final_value,
        nominal_total_return=nominal_total_return,
        nominal_annualized_return=nominal_annualized_return,
        real_total_return=real_total_return,
        real_annualized_return=real_annualized_return,
        schedule=tuple(schedule),
    )


def calculate_accrued_interest(
    nominal: float,
    annual_coupon_rate: float,
    days_accrued: int,
    days_in_period: int,
    freq: int = 1,
) -> float:
    """Narosle odsetki: AI = (N * c / m) * (d_narosle / d_okresu)."""
    if days_in_period <= 0 or days_accrued < 0 or days_accrued > days_in_period:
        raise ValueError("Nieprawidlowa liczba dni odsetkowych.")
    if freq <= 0:
        raise ValueError("Czestotliwosc wyplat musi byc dodatnia.")
    period_coupon = nominal * annual_coupon_rate / freq
    return period_coupon * (days_accrued / days_in_period)


def price_fixed_bond(
    nominal: float,
    annual_coupon_rate: float,
    ytm: float,
    periods_remaining: int,
    *,
    freq: int = 1,
    redemption_price: float | None = None,
    fraction_elapsed: float = 0.0,
) -> float:
    """Wycenia cene brudna obligacji stalokuponowej (z opcjonalnym ulamkiem okresu)."""
    if periods_remaining <= 0:
        raise ValueError("Liczba pozostalych okresow musi byc dodatnia.")
    if freq <= 0:
        raise ValueError("Czestotliwosc musi byc dodatnia.")
    if not (0.0 <= fraction_elapsed < 1.0):
        raise ValueError("Ulamek minionego okresu musi miescic sie w [0, 1).")

    r = ytm / freq
    if 1.0 + r <= 0.0:
        raise ValueError("Stopa dyskontowa w okresie musi spelniac 1 + ytm/freq > 0.")

    coupon = nominal * annual_coupon_rate / freq
    redemption = nominal if redemption_price is None else redemption_price

    pv = 0.0
    for k in range(1, periods_remaining + 1):
        t = k - fraction_elapsed
        cf = coupon + (redemption if k == periods_remaining else 0.0)
        pv += cf / ((1.0 + r) ** t)
    return pv


def calculate_ytm(
    dirty_price: float,
    nominal: float,
    annual_coupon_rate: float,
    periods_remaining: int,
    *,
    freq: int = 1,
    redemption_price: float | None = None,
    fraction_elapsed: float = 0.0,
    tol: float = 1e-10,
) -> float:
    """Wyznacza roczna stope zwrotu do wykupu (YTM) metoda bisekcji z gwarancja zbieznosci."""
    if dirty_price <= 0.0:
        raise ValueError("Cena brudna musi byc dodatnia.")

    low = -0.95 * freq + 1e-4
    high = 5.0

    f_low = (
        price_fixed_bond(
            nominal,
            annual_coupon_rate,
            low,
            periods_remaining,
            freq=freq,
            redemption_price=redemption_price,
            fraction_elapsed=fraction_elapsed,
        )
        - dirty_price
    )
    f_high = (
        price_fixed_bond(
            nominal,
            annual_coupon_rate,
            high,
            periods_remaining,
            freq=freq,
            redemption_price=redemption_price,
            fraction_elapsed=fraction_elapsed,
        )
        - dirty_price
    )

    if f_low * f_high > 0:
        raise ValueError("Nie udalo sie znalezc YTM w rozsÄ…dnym zakresie [-95%, 500%].")

    for _ in range(120):
        mid = 0.5 * (low + high)
        f_mid = (
            price_fixed_bond(
                nominal,
                annual_coupon_rate,
                mid,
                periods_remaining,
                freq=freq,
                redemption_price=redemption_price,
                fraction_elapsed=fraction_elapsed,
            )
            - dirty_price
        )
        if abs(f_mid) < tol or (high - low) < tol:
            return mid
        if f_low * f_mid <= 0:
            high = mid
            f_high = f_mid
        else:
            low = mid
            f_low = f_mid

    return 0.5 * (low + high)


def calculate_ytc_or_ytp(
    dirty_price: float,
    nominal: float,
    annual_coupon_rate: float,
    periods_to_option: int,
    option_price: float,
    *,
    freq: int = 1,
    fraction_elapsed: float = 0.0,
) -> float:
    """Oblicza Yield to Call (YTC) lub Yield to Put (YTP) do daty realizacji opcji."""
    return calculate_ytm(
        dirty_price=dirty_price,
        nominal=nominal,
        annual_coupon_rate=annual_coupon_rate,
        periods_remaining=periods_to_option,
        freq=freq,
        redemption_price=option_price,
        fraction_elapsed=fraction_elapsed,
    )


def calculate_duration_convexity(
    clean_price: float,
    nominal: float,
    annual_coupon_rate: float,
    periods_remaining: int,
    *,
    freq: int = 1,
    days_accrued: int = 0,
    days_in_period: int = 365,
    redemption_price: float | None = None,
) -> BondRiskMetrics:
    """Wyznacza cene brudna, YTM, Macaulay Duration, Modified Duration oraz Convexity."""
    ai = calculate_accrued_interest(nominal, annual_coupon_rate, days_accrued, days_in_period, freq=freq)
    dirty_price = clean_price + ai
    fraction_elapsed = days_accrued / days_in_period

    ytm = calculate_ytm(
        dirty_price=dirty_price,
        nominal=nominal,
        annual_coupon_rate=annual_coupon_rate,
        periods_remaining=periods_remaining,
        freq=freq,
        redemption_price=redemption_price,
        fraction_elapsed=fraction_elapsed,
    )

    r = ytm / freq
    coupon = nominal * annual_coupon_rate / freq
    redemption = nominal if redemption_price is None else redemption_price

    weighted_time_sum = 0.0
    convexity_sum = 0.0

    for k in range(1, periods_remaining + 1):
        t_periods = k - fraction_elapsed
        t_years = t_periods / freq
        cf = coupon + (redemption if k == periods_remaining else 0.0)
        pv_k = cf / ((1.0 + r) ** t_periods)
        weighted_time_sum += t_years * pv_k
        convexity_sum += t_periods * (t_periods + 1.0) * pv_k

    mac_duration = weighted_time_sum / dirty_price
    mod_duration = mac_duration / (1.0 + r)
    convexity = convexity_sum / (dirty_price * (freq ** 2) * ((1.0 + r) ** 2))

    return BondRiskMetrics(
        clean_price=clean_price,
        accrued_interest=ai,
        dirty_price=dirty_price,
        ytm=ytm,
        macaulay_duration=mac_duration,
        modified_duration=mod_duration,
        convexity=convexity,
    )


def analyze_convertible_bond(
    nominal: float,
    conversion_ratio: float,
    stock_price: float,
    bond_market_price: float,
    straight_bond_floor: float,
) -> ConvertibleBondAnalysis:
    """Analizuje obligacje zamienna na akcje (parytet, wartosc konwersji, premie)."""
    if conversion_ratio <= 0.0 or stock_price <= 0.0 or straight_bond_floor <= 0.0:
        raise ValueError("Parametry obligacji zamiennej musza byc dodatnie.")

    conversion_price = nominal / conversion_ratio
    conversion_value = conversion_ratio * stock_price
    conversion_premium = (bond_market_price - conversion_value) / conversion_value
    investment_premium = (bond_market_price - straight_bond_floor) / straight_bond_floor

    if conversion_value >= straight_bond_floor * 1.15:
        regime = "Zachowanie zblizone do akcji (wysoka wrazliwosc na kurs)"
    elif conversion_value <= straight_bond_floor * 0.85:
        regime = "Zachowanie zblizone do klasycznej obligacji (ochrona podlogi dluznej)"
    else:
        regime = "Strefa hybrydowa (zrownowazona asymetria zysku i ryzyka)"

    return ConvertibleBondAnalysis(
        conversion_price=conversion_price,
        conversion_value=conversion_value,
        conversion_premium_pct=conversion_premium,
        investment_premium_pct=investment_premium,
        parity_value_per_bond=max(conversion_value, straight_bond_floor),
        payoff_regime=regime,
    )


def analyze_cat_bond(
    nominal: float,
    risk_free_rate: float,
    risk_spread: float,
    trigger_probability: float,
    loss_severity: float = 1.0,
) -> CatBondAnalysis:
    """Symuluje profil wyplaty 1-rocznej obligacji katastrofowej (Cat Bond)."""
    if not (0.0 <= trigger_probability <= 1.0):
        raise ValueError("Prawdopodobienstwo zdarzenia musi byc w [0, 1].")
    if not (0.0 <= loss_severity <= 1.0):
        raise ValueError("Skala straty (loss_severity) musi byc w [0, 1].")

    total_coupon = risk_free_rate + risk_spread
    expected_loss = trigger_probability * loss_severity
    expected_return = (1.0 - trigger_probability) * total_coupon - expected_loss

    no_trigger_payoff = nominal * (1.0 + total_coupon)
    trigger_payoff = nominal * (1.0 - loss_severity)

    return CatBondAnalysis(
        total_coupon_rate=total_coupon,
        expected_loss_rate=expected_loss,
        expected_annual_return=expected_return,
        no_trigger_payoff=no_trigger_payoff,
        trigger_payoff=trigger_payoff,
    )