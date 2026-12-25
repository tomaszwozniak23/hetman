from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest


PROJECT_ROOT = Path(__file__).resolve().parents[1]
from modules.config import get_hetman_lite_dir

REFERENCE_ROOT = get_hetman_lite_dir()
REFERENCE_ENGINE = REFERENCE_ROOT / "core" / "portfolio_engine.py"
NODE = shutil.which("node")


@pytest.mark.skipif(not REFERENCE_ENGINE.is_file() or NODE is None, reason="Wymagany lokalny HetmanLite i Node.js")
def test_js_optimizer_and_fee_simulation_match_hetmanlite() -> None:
    sys.path.insert(0, str(REFERENCE_ROOT))
    from core.portfolio_engine import _simulate_equity_with_fees, compute_optimal_weights

    observation_count = 220
    returns = np.asarray([
        [
            0.00035 + np.sin(index / 8) * 0.008,
            0.00015 + np.cos(index / 11) * 0.006,
            0.00025 + np.sin(index / 7 + 1.4) * 0.01,
        ]
        for index in range(observation_count)
    ])
    sim_returns = np.asarray([
        [0.0004 + np.sin(index / 5) * 0.008, 0.0002 + np.cos(index / 9) * 0.006]
        for index in range(84)
    ])
    sim_dates = pd.bdate_range("2025-01-02", periods=len(sim_returns)).strftime("%Y-%m-%d").tolist()
    input_data = {
        "returns": returns.tolist(),
        "sim_returns": sim_returns.tolist(),
        "sim_dates": sim_dates,
    }
    script = """
      import { computeOptimalWeights, simulateEquityWithFees } from './web/js/portfolio_engine.js';
      const input = JSON.parse(process.env.PF_PARITY_INPUT);
      const options = {
        returns: input.sim_returns,
        dates: input.sim_dates,
        tickers: ['AAA', 'BBB'],
        sides: ['LONG', 'SHORT'],
        initialWeights: [0.6, 0.4],
        initialCapital: 25000,
        feeCommissionPct: 0.25,
        feeTerAnnualPct: 0.8,
        shortBorrowAnnualPct: 2.5,
        rebalanceFreq: 'Q',
        taxBelka: true,
        allocMode: 'MANUAL',
        maxWeightPct: 35,
        rfAnnual: 0.056,
      };
      const simulation = simulateEquityWithFees(options);
      console.log(JSON.stringify({
        max_sharpe: computeOptimalWeights(input.returns, 'AUTO_MAX_SHARPE', 35, 0.056),
        min_variance: computeOptimalWeights(input.returns, 'AUTO_MIN_VAR', 35, 0.056),
        simulation,
      }));
    """
    environment = os.environ.copy()
    environment["PF_PARITY_INPUT"] = json.dumps(input_data)
    process = subprocess.run(
        [NODE, "--input-type=module", "--eval", script],
        cwd=PROJECT_ROOT,
        env=environment,
        capture_output=True,
        text=True,
        check=True,
        timeout=30,
    )
    actual = json.loads(process.stdout)

    expected_max_sharpe = compute_optimal_weights(returns, "AUTO_MAX_SHARPE", 35, 0.056)
    expected_min_variance = compute_optimal_weights(returns, "AUTO_MIN_VAR", 35, 0.056)
    assert actual["max_sharpe"] == pytest.approx(expected_max_sharpe.tolist(), abs=2e-3)
    assert actual["min_variance"] == pytest.approx(expected_min_variance.tolist(), abs=2e-3)

    sim_frame = pd.DataFrame(sim_returns, index=pd.to_datetime(sim_dates), columns=["AAA", "BBB"])
    expected_simulation = _simulate_equity_with_fees(
        sim_frame,
        ["AAA", "BBB"],
        ["LONG", "SHORT"],
        np.asarray([0.6, 0.4]),
        25000,
        0.25,
        0.8,
        2.5,
        "Q",
        True,
        alloc_mode="MANUAL",
        max_weight_pct=35,
        rf_annual=0.056,
    )
    for key in ("final_gross_pln", "final_net_pln", "fees_commission_pln", "fees_ter_pln", "fees_short_borrow_pln", "tax_belka_pln", "n_rebalances"):
        assert actual["simulation"][key] == pytest.approx(expected_simulation[key], abs=1e-6)
    assert actual["simulation"]["gross_curve"] == pytest.approx(expected_simulation["gross_curve"].tolist(), abs=1e-7)
    assert actual["simulation"]["net_curve"] == pytest.approx(expected_simulation["net_curve"].tolist(), abs=1e-7)
