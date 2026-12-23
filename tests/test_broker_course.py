import json
import math
import subprocess
from pathlib import Path

from modules.training.build_broker_course import OUTPUT, build_course


ROOT = Path(__file__).resolve().parents[1]


def test_course_has_ten_original_complete_modules():
    course = build_course()

    assert len(course["modules"]) == 10
    assert "autorski" in course["content_origin"].lower()
    assert len({module["id"] for module in course["modules"]}) == 10
    assert all(module.get("lab_id") for module in course["modules"])
    assert all(len(module["lessons"]) >= 2 for module in course["modules"])
    assert all(len(module["calc_exercises"]) == 2 for module in course["modules"])
    assert all(len(module["decisions"]) == 2 for module in course["modules"])
    assert sum(len(module["quiz"]) for module in course["modules"]) >= 50
    assert len(course["modules"][0]["lessons"]) >= 3
    assert any("rachunek przepływów" in lesson["body"].lower() for lesson in course["modules"][3]["lessons"])
    assert any("aml" in lesson["title"].lower() for lesson in course["modules"][9]["lessons"])


def test_generated_course_json_matches_builder():
    generated = json.loads(OUTPUT.read_text(encoding="utf-8"))
    assert generated == build_course()


def test_progress_deduplicates_valid_levels_and_quiz_requires_70_percent():
    script = """
import { countCompletedModules, quizPassed } from './web/js/course_progress.js';
const modules = [{id:'01'}, {id:'02'}];
console.log(JSON.stringify({
  count: countCompletedModules(modules, ['01', '01', '99']),
  passed: [quizPassed(7, 10), quizPassed(6, 10), quizPassed(0, 0), quizPassed(11, 10)],
}));
"""
    actual = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", script], cwd=ROOT, text=True,
    ))
    assert actual == {"count": 1, "passed": [True, False, False, False]}


def test_math_examples_match_course_answer_keys():
    script = """
import {
  accruedInterest, blackScholes, bondPrice, expectedAfterTaxReturn,
  futureValue, fraSettlement, gordonGrowthValue, hedgeFutures,
  incomePropertyValue, jensenAlpha, netPresentValue, netOperatingIncome,
  subscriptionRightValue, weightedCovariance, weightedMoments, wacc
} from './web/js/course_math.js';
const values = {
  fra: fraSettlement({notional: 1000000, contractRate: .05, referenceRate: .055, startMonths: 3, endMonths: 9, dayCount: 360}),
  index: (40 + 60 + 100) / 3,
  quarterly: futureValue(1000, .08, 3, 4),
  npv: netPresentValue(.1, [-10000, 4000, 4000, 4000]),
  bond: bondPrice({face: 1000, couponRate: .06, yieldRate: .05, years: 3, frequency: 2}),
  accrued: accruedInterest({face: 1000, couponRate: .08, daysElapsed: 90, periodDays: 180, dayCount: 'ACT/ACT', frequency: 2}),
  gordon: gordonGrowthValue(16.68, .1, .04),
  right: subscriptionRightValue(110, 100, 1).rightValue,
  geometric: weightedMoments([-.5, 1]).geometricMean * 100,
  deviation: weightedMoments([-.1, .1]).standardDeviation * 100,
  covariance: weightedCovariance([-.1, .1], [-.05, .05], [.5, .5]),
  alpha: jensenAlpha(.12, .03, 1.2, .09) * 100,
  bsm: blackScholes({spot: 50, strike: 52, years: .5, riskFreeRate: .01, volatility: .163}).call,
  hedge: hedgeFutures({portfolioValue: 10000000, currentBeta: 1.72, targetBeta: 1, futuresPrice: 3200, multiplier: 20}),
  wacc: wacc({equity: 60000000, debt: 40000000, costOfEquity: .12, costOfDebt: .07, taxRate: .19}) * 100,
  investmentNpv: netPresentValue(.1, [-1000, 600, 600]),
  noi: netOperatingIncome({rent: 150000, occupancyRate: .9, operatingCostRate: 1 / 9}),
  property: incomePropertyValue(125000, .06),
  afterTax: expectedAfterTaxReturn([.5, .3, .2], [.08, .04, .02], .19).net * 100,
};
console.log(JSON.stringify(values));
"""
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e", script],
        cwd=ROOT,
        text=True,
    )
    actual = json.loads(raw)
    expected = {
        "fra": 2433.09,
        "index": 66.67,
        "quarterly": 1268.24,
        "npv": -52.59,
        "bond": 1027.54,
        "accrued": 20,
        "gordon": 278,
        "right": 5,
        "geometric": 0,
        "deviation": 10,
        "covariance": 0.005,
        "alpha": 1.8,
        "bsm": 1.57,
        "hedge": 113,
        "wacc": 9.468,
        "investmentNpv": 41.32,
        "noi": 120000,
        "property": 2083333.33,
        "afterTax": 4.536,
    }

    for key, target in expected.items():
        assert math.isclose(actual[key], target, rel_tol=0, abs_tol=0.03), key
