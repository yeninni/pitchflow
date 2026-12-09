"""데이터 품질 규칙. 경고와 적재 차단을 분리한다."""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd


@dataclass
class CheckResult:
    rule: str
    severity: str  # "error" | "warning"
    evaluated: int
    failed: int

    @property
    def status(self) -> str:
        if self.failed == 0:
            return "pass"
        return "fail" if self.severity == "error" else "warn"


REQUIRED_COLUMNS = ["game_id", "pitcher_id", "batter_id", "at_bat_number", "pitch_number", "game_date"]


def check_required_columns(df: pd.DataFrame) -> CheckResult:
    """DQ01: 필수 컬럼 누락."""
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    return CheckResult("DQ01_required_columns", "error", len(REQUIRED_COLUMNS), len(missing))


def check_key_types(df: pd.DataFrame) -> list[CheckResult]:
    """DQ02~DQ04: 키 결측·타입, 순번 비양수."""
    results = []
    for col, rule in (
        ("game_id", "DQ02_game_id"),
        ("pitcher_id", "DQ03_pitcher_id"),
        ("batter_id", "DQ03_batter_id"),
    ):
        failed = int(df[col].isna().sum()) if col in df else len(df)
        results.append(CheckResult(rule, "error", len(df), failed))

    if "at_bat_number" in df and "pitch_number" in df:
        bad = (df["at_bat_number"].fillna(0) <= 0) | (df["pitch_number"].fillna(0) <= 0)
        results.append(CheckResult("DQ04_sequence", "error", len(df), int(bad.sum())))

    return results


def check_duplicates(df: pd.DataFrame) -> tuple[CheckResult, pd.DataFrame]:
    """DQ05: 투구 복합키 중복. 첫 행만 남긴다."""
    keys = ["game_id", "at_bat_number", "pitch_number"]
    if not all(k in df.columns for k in keys):
        return CheckResult("DQ05_duplicate_key", "error", len(df), len(df)), df.iloc[0:0]

    dup_mask = df.duplicated(subset=keys, keep="first")
    return (
        CheckResult("DQ05_duplicate_key", "error", len(df), int(dup_mask.sum())),
        df[dup_mask],
    )


def check_ranges(df: pd.DataFrame) -> list[CheckResult]:
    """DQ07~DQ08: 구속·회전수·좌표 비정상 범위. 경고만."""
    results = []

    if "velocity_kmh" in df:
        v = df["velocity_kmh"]
        bad = v.notna() & ((v < 80) | (v > 180))
        results.append(CheckResult("DQ07_velocity_range", "warning", int(v.notna().sum()), int(bad.sum())))

    if "spin_rate_rpm" in df:
        s = df["spin_rate_rpm"]
        bad = s.notna() & ((s < 500) | (s > 4000))
        results.append(CheckResult("DQ07_spin_range", "warning", int(s.notna().sum()), int(bad.sum())))

    if "plate_x_cm" in df:
        x = df["plate_x_cm"]
        bad = x.notna() & (x.abs() > 150)
        results.append(CheckResult("DQ08_plate_x_range", "warning", int(x.notna().sum()), int(bad.sum())))

    return results


def run_all(df: pd.DataFrame) -> tuple[list[CheckResult], pd.DataFrame]:
    """모든 규칙을 실행하고 (결과 목록, 격리할 행)을 돌려준다."""
    results = [check_required_columns(df)]
    if results[0].failed:
        return results, df.iloc[0:0]

    results.extend(check_key_types(df))
    dup_result, dup_rows = check_duplicates(df)
    results.append(dup_result)
    results.extend(check_ranges(df))

    # 차단 규칙에 걸린 행을 격리 대상으로 모은다
    bad_mask = (
        df["game_id"].isna()
        | df["pitcher_id"].isna()
        | df["batter_id"].isna()
        | (df["at_bat_number"].fillna(0) <= 0)
        | (df["pitch_number"].fillna(0) <= 0)
    )
    return results, df[bad_mask]
