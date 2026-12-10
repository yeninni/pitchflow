"""Validate a Statcast batch and distinguish rejection, deduplication and warnings."""

from dataclasses import dataclass, field
from datetime import date
import json
from pathlib import Path

import numpy as np
import pandas as pd

from .collect import OBSERVED_COLUMNS, REQUIRED_COLUMNS
from .transform import MEASUREMENTS, PITCH_KEY, numeric

RANGES = json.loads(Path(__file__).with_name("quality_ranges.json").read_text())
PITCH_TYPES = set("CH CS CU EP FA FC FF FO FS FT KC KN PO SC SI SL ST SV".split())
CONTACT_RESULTS = {"hit_into_play", "foul", "foul_bunt", "foul_tip", "bunt_foul_tip"}


@dataclass(frozen=True)
class CheckResult:
    rule: str
    severity: str
    evaluated: int
    failed: int

    @property
    def status(self) -> str:
        return "pass" if self.failed == 0 else {"error": "fail", "warning": "warn"}[self.severity]


@dataclass
class Validation:
    checks: list[CheckResult]
    rejected: dict[int, list[str]]
    duplicates: set[int]
    non_pitch: set[int] = field(default_factory=set)


def check_required_columns(raw: pd.DataFrame, required=REQUIRED_COLUMNS) -> CheckResult:
    return CheckResult("DQ01_required_columns", "error", len(required),
                       len(required - set(raw.columns)))


def run_all(
    raw: pd.DataFrame, std: pd.DataFrame, day: date, *,
    source_raw=None, required=REQUIRED_COLUMNS, observed=OBSERVED_COLUMNS,
    measurements=MEASUREMENTS, pitch_types=PITCH_TYPES,
) -> Validation:
    original = raw if source_raw is None else source_raw
    validation = Validation([check_required_columns(original, required)], {}, set())

    def record(rule: str, mask: pd.Series, *, severity="error", evaluated=len(raw), quarantine=True):
        failures = mask.fillna(False)
        validation.checks.append(CheckResult(rule, severity, evaluated, int(failures.sum())))
        if severity == "error" and quarantine:
            for index in failures[failures].index:
                validation.rejected.setdefault(index, []).append(rule)

    record("DQ02_game_id", std.game_id.isna())
    record("DQ03_player_ids", std[["pitcher_id", "batter_id"]].isna().any(axis=1))
    record("DQ04_sequence", std[["at_bat_number", "pitch_number"]].isna().any(axis=1))
    record("DQ06_requested_date", std.game_date.ne(day))
    invalid_context = (
        std.inning.isna() | ~std.inning_topbot.isin(["Top", "Bot"])
        | std.description.isna() | ~raw["type"].isin(["B", "S", "X"])
        | std.home_team.isna() | std.away_team.isna() | std.home_team.eq(std.away_team)
    )
    for col, length in {"home_team": 8, "away_team": 8, "pitch_type": 8, "description": 64, "events": 64}.items():
        invalid_context |= std[col].astype("string").str.len().gt(length).fillna(False)
    record("DQ13_game_context", invalid_context)

    conversion_error = pd.Series(False, index=raw.index)
    for target, (source, factor) in measurements.items():
        if source not in raw:
            continue
        converted = std[target].astype(float)
        source_values = numeric(raw, source).astype(float)
        # Match the scale and precision of the database numeric columns.
        limit = 10_000 if target in {"velocity_kmh", "exit_velocity_kmh", "launch_angle_deg"} else 100_000
        valid = np.isfinite(converted) & (converted.abs() < limit - 0.005)
        valid &= np.isclose(converted / factor, source_values, rtol=1e-12, atol=1e-12)
        conversion_error |= raw[source].notna() & ~valid
    record("DQ10_measurement_conversion", conversion_error)

    eligible = std.drop(index=list(validation.rejected))
    teams = eligible.groupby("game_id")[["home_team", "away_team"]].transform("nunique")
    record("DQ13_conflicting_game_teams", teams.gt(1).any(axis=1), evaluated=len(eligible))
    eligible = std.drop(index=list(validation.rejected))
    repeated = eligible.duplicated(PITCH_KEY, keep=False)
    same_row = original.loc[eligible.index].duplicated(keep="first")
    distinct = eligible.loc[~same_row]
    conflicting_keys = distinct[distinct.duplicated(PITCH_KEY, keep=False)][PITCH_KEY]
    conflicts = pd.MultiIndex.from_frame(eligible[PITCH_KEY]).isin(pd.MultiIndex.from_frame(conflicting_keys))
    conflict_mask = pd.Series(conflicts, index=eligible.index)
    record("DQ05_conflicting_key", conflict_mask, evaluated=len(eligible))
    removed = repeated & same_row & ~conflict_mask
    record("DQ05_exact_duplicate", removed, severity="warning", evaluated=len(eligible))
    validation.duplicates = set(removed[removed].index)

    for col in ("velocity_kmh", "spin_rate_rpm"):
        values = std[col]
        record(f"DQ07_{col}", values.notna() & ~values.between(*RANGES[col]),
               severity="warning", evaluated=int(values.notna().sum()))

    positions = [col for col in RANGES if col.endswith("_cm")]
    outside = pd.DataFrame({col: std[col].notna() & ~std[col].between(*RANGES[col]) for col in positions})
    record("DQ08_position_range", outside.any(axis=1), severity="warning",
           evaluated=int(std[positions].notna().any(axis=1).sum()))
    contact_measured = std[["exit_velocity_kmh", "launch_angle_deg", "distance_m"]].notna().any(axis=1)
    record("DQ09_contact_measurements", contact_measured & ~std.description.isin(CONTACT_RESULTS) & ~std.is_batted_ball,
           severity="warning", evaluated=int(contact_measured.sum()))
    if pitch_types is not None:
        record("DQ12_pitch_type", std.pitch_type.notna() & ~std.pitch_type.isin(pitch_types),
               severity="warning", evaluated=int(std.pitch_type.notna().sum()))
    validation.checks.append(CheckResult("DQ12_schema_drift", "warning", len(observed | set(original)),
                                         len(observed.symmetric_difference(original.columns))))
    return validation
