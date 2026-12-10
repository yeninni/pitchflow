from datetime import timedelta

import pandas as pd

from etl.transform import standardize
from etl.validate import check_required_columns, run_all


def check(raw, day):
    return run_all(raw, standardize(raw), day)


def test_required_columns_report_source_schema(synthetic):
    assert check_required_columns(synthetic).status == "pass"
    assert check_required_columns(synthetic.drop(columns="game_pk")).failed == 1


def test_exact_duplicate_and_conflict_are_distinct(synthetic, day):
    raw = pd.concat([synthetic, synthetic.iloc[:1],
                     synthetic.iloc[1:].assign(release_speed=99)], ignore_index=True)
    result = check(raw, day)
    assert result.duplicates == {2}
    assert result.rejected == {1: ["DQ05_conflicting_key"], 3: ["DQ05_conflicting_key"]}


def test_missing_ids_and_fractional_sequences_quarantined(synthetic, day):
    raw = synthetic.astype({"game_pk": object, "pitch_number": object, "pitcher": object})
    raw.loc[0, ["game_pk", "pitch_number", "pitcher"]] = [None, 1.5, "unknown"]
    raw.loc[1, "game_date"] = str(day + timedelta(days=1))
    assert check(raw, day).rejected == {
        0: ["DQ02_game_id", "DQ03_player_ids", "DQ04_sequence"],
        1: ["DQ06_requested_date"],
    }


def test_legitimate_nulls_and_schema_drift(synthetic, day):
    raw = synthetic.assign(pitch_type=["NEW", None], launch_speed=[None, None], new_column=123)
    result = check(raw, day)
    checks = {item.rule: item for item in result.checks}
    assert result.rejected == {}
    assert checks["DQ09_contact_measurements"].status == "pass"
    assert checks["DQ12_pitch_type"].failed == 1
    assert checks["DQ12_schema_drift"].status == "warn"


def test_bad_measurement_is_quarantined_but_outlier_warns(synthetic, day):
    raw = synthetic.assign(release_speed=["invalid", "120"])
    result = check(raw, day)
    assert result.rejected == {0: ["DQ10_measurement_conversion"]}
    assert next(item for item in result.checks if item.rule == "DQ07_velocity_kmh").failed == 1


def test_foul_contact_with_measurement_is_valid(synthetic, day):
    raw = synthetic.assign(type=["S", "S"], description=["foul", "swinging_strike"], launch_speed=[10, 10])
    result = check(raw, day)
    assert next(item for item in result.checks if item.rule == "DQ09_contact_measurements").failed == 1
    assert result.rejected == {}
