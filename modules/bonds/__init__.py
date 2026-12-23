"""Modul analizy i wyceny obligacji â€” HETMAN Terminal."""

from .catalog import BANK_DEBT_HIERARCHY, BOND_TYPES_CATALOG
from .catalyst import (
    CatalystBondAnalysis,
    CatalystBondRecord,
    analyze_catalyst_bond,
    evaluate_liquidity,
    filter_catalyst_analyses,
    load_catalyst_csv,
    load_catalyst_json,
)
from .comparator import (
    ComparisonReport,
    ComparisonScenario,
    export_report_bundle,
    run_side_by_side_comparison,
)
from .math_engine import (
    BELKA_TAX_RATE,
    RetailBondResult,
    RetailBondSpec,
    analyze_cat_bond,
    analyze_convertible_bond,
    calculate_accrued_interest,
    calculate_after_tax_return,
    calculate_duration_convexity,
    calculate_real_return,
    calculate_ytc_or_ytp,
    calculate_ytm,
    price_fixed_bond,
    simulate_retail_bond,
)

__all__ = [
    "BELKA_TAX_RATE",
    "BANK_DEBT_HIERARCHY",
    "BOND_TYPES_CATALOG",
    "RetailBondSpec",
    "RetailBondResult",
    "CatalystBondRecord",
    "CatalystBondAnalysis",
    "ComparisonScenario",
    "ComparisonReport",
    "calculate_after_tax_return",
    "calculate_real_return",
    "simulate_retail_bond",
    "calculate_accrued_interest",
    "price_fixed_bond",
    "calculate_ytm",
    "calculate_ytc_or_ytp",
    "calculate_duration_convexity",
    "analyze_convertible_bond",
    "analyze_cat_bond",
    "evaluate_liquidity",
    "analyze_catalyst_bond",
    "filter_catalyst_analyses",
    "load_catalyst_json",
    "load_catalyst_csv",
    "run_side_by_side_comparison",
    "export_report_bundle",
]