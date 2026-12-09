"""원본 → 표준 스키마 변환. 단위 변환은 데이터 사전의 계수를 그대로 쓴다."""

from __future__ import annotations

import pandas as pd

MPH_TO_KMH = 1.609344
FT_TO_CM = 30.48
FT_TO_M = 0.3048


def _num(df: pd.DataFrame, col: str) -> pd.Series:
    """컬럼이 없으면 전부 NaN인 시리즈를 만든다(원본 스키마 차이 방어)."""
    if col not in df.columns:
        return pd.Series([pd.NA] * len(df), index=df.index, dtype="Float64")
    return pd.to_numeric(df[col], errors="coerce")


def to_kmh(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce") * MPH_TO_KMH


def to_cm(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce") * FT_TO_CM


def to_m(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce") * FT_TO_M


def standardize(df: pd.DataFrame) -> pd.DataFrame:
    """표준 컬럼으로 매핑한다. 측정되지 않은 값은 0이 아니라 NaN으로 둔다."""
    out = pd.DataFrame(index=df.index)

    out["game_id"] = _num(df, "game_pk").astype("Int64")
    out["game_date"] = pd.to_datetime(df.get("game_date"), errors="coerce").dt.date
    out["pitcher_id"] = _num(df, "pitcher").astype("Int64")
    out["batter_id"] = _num(df, "batter").astype("Int64")
    out["at_bat_number"] = _num(df, "at_bat_number").astype("Int64")
    out["pitch_number"] = _num(df, "pitch_number").astype("Int64")
    out["inning"] = _num(df, "inning").astype("Int64")
    for col in ("inning_topbot", "home_team", "away_team", "pitch_type", "description", "events"):
        out[col] = df[col] if col in df.columns else pd.NA

    out["velocity_kmh"] = to_kmh(_num(df, "release_speed"))
    out["spin_rate_rpm"] = _num(df, "release_spin_rate")
    out["release_x_cm"] = to_cm(_num(df, "release_pos_x"))
    out["release_z_cm"] = to_cm(_num(df, "release_pos_z"))
    out["plate_x_cm"] = to_cm(_num(df, "plate_x"))
    out["plate_z_cm"] = to_cm(_num(df, "plate_z"))
    out["movement_x_cm"] = to_cm(_num(df, "pfx_x"))
    out["movement_z_cm"] = to_cm(_num(df, "pfx_z"))
    out["zone_top_cm"] = to_cm(_num(df, "sz_top"))
    out["zone_bottom_cm"] = to_cm(_num(df, "sz_bot"))

    out["exit_velocity_kmh"] = to_kmh(_num(df, "launch_speed"))
    out["launch_angle_deg"] = _num(df, "launch_angle")
    out["distance_m"] = to_m(_num(df, "hit_distance_sc"))

    return out
