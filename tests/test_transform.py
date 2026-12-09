import pandas as pd

from etl.transform import MPH_TO_KMH, standardize, to_cm, to_kmh


def test_to_kmh_converts():
    s = pd.Series([100.0])
    assert round(float(to_kmh(s).iloc[0]), 4) == round(100 * MPH_TO_KMH, 4)


def test_to_cm_keeps_nan():
    s = pd.Series([None])
    assert pd.isna(to_cm(s).iloc[0])


def test_standardize_does_not_fill_missing_with_zero():
    raw = pd.DataFrame(
        {
            "game_pk": [1],
            "game_date": ["2025-04-01"],
            "pitcher": [10],
            "batter": [20],
            "at_bat_number": [1],
            "pitch_number": [1],
            "release_speed": [None],
        }
    )
    out = standardize(raw)
    assert pd.isna(out["velocity_kmh"].iloc[0])
