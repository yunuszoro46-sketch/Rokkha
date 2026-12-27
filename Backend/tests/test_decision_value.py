import json

import pytest

from scripts import decision_value as dv


def test_a_perfect_warning_is_worth_one_and_a_useless_one_nothing():
    assert dv.value(caught=10, missed=0, false_alarms=0, rows=100, share=0.2) == pytest.approx(1)
    # Never warning is exactly the "never act" habit.
    assert dv.value(caught=0, missed=10, false_alarms=0, rows=100, share=0.2) == pytest.approx(0)


def test_worked_example():
    # 8 of 10 caught, 4 false alarms: spends 12 * 0.2 + 2 = 4.4; the habit loses 10; perfect loses 2.
    assert dv.value(8, 2, 4, 100, 0.2) == pytest.approx((10 - 4.4) / (10 - 2))


def test_the_published_file_matches_the_results():
    assert json.loads((dv.ML / "decision_value.json").read_text()) == dv.table()
