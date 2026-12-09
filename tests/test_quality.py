import pandas as pd

from etl.validate import check_duplicates, check_required_columns, run_all


def _base(**over):
    data = {
        "game_id": [1, 1],
        "pitcher_id": [10, 10],
        "batter_id": [20, 21],
        "at_bat_number": [1, 1],
        "pitch_number": [1, 2],
        "game_date": ["2025-04-01", "2025-04-01"],
    }
    data.update(over)
    return pd.DataFrame(data)


def test_required_columns_pass():
    assert check_required_columns(_base()).status == "pass"


def test_duplicate_key_detected():
    df = _base(pitch_number=[1, 1])
    result, dups = check_duplicates(df)
    assert result.failed == 1
    assert len(dups) == 1


def test_bad_sequence_quarantined():
    df = _base(pitch_number=[0, 2])
    results, rejected = run_all(df)
    assert len(rejected) == 1
    assert any(r.rule == "DQ04_sequence" and r.failed == 1 for r in results)
