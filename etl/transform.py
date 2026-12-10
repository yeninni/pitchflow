"""Map a Statcast export to PostgreSQL columns while keeping missing values."""

import numpy as np
import pandas as pd

MPH_TO_KMH = 1.609344
FT_TO_CM = 30.48
FT_TO_M = 0.3048

PITCH_KEY = ["game_id", "at_bat_number", "pitch_number"]
PITCH_COLUMNS = PITCH_KEY + [
    "pitcher_id", "batter_id", "inning", "inning_topbot", "pitch_type", "description", "events",
]
TRACKING = {
    "velocity_kmh": ("release_speed", MPH_TO_KMH),
    "spin_rate_rpm": ("release_spin_rate", 1),
    "release_x_cm": ("release_pos_x", FT_TO_CM),
    "release_z_cm": ("release_pos_z", FT_TO_CM),
    "plate_x_cm": ("plate_x", FT_TO_CM),
    "plate_z_cm": ("plate_z", FT_TO_CM),
    "movement_x_cm": ("pfx_x", FT_TO_CM),
    "movement_z_cm": ("pfx_z", FT_TO_CM),
    "zone_top_cm": ("sz_top", FT_TO_CM),
    "zone_bottom_cm": ("sz_bot", FT_TO_CM),
}
BATTED = {
    "exit_velocity_kmh": ("launch_speed", MPH_TO_KMH),
    "launch_angle_deg": ("launch_angle", 1),
    "distance_m": ("hit_distance_sc", FT_TO_M),
}
MEASUREMENTS = TRACKING | BATTED
VECTOR_MEASUREMENTS = {
    "release_y_cm": ("release_pos_y", FT_TO_CM),
    "vx_mps": ("vx0", FT_TO_M), "vy_mps": ("vy0", FT_TO_M), "vz_mps": ("vz0", FT_TO_M),
    "ax_mps2": ("ax", FT_TO_M), "ay_mps2": ("ay", FT_TO_M), "az_mps2": ("az", FT_TO_M),
}


def to_kmh(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce") * MPH_TO_KMH


def to_cm(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce") * FT_TO_CM


def to_m(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce") * FT_TO_M


def numeric(df: pd.DataFrame, col: str) -> pd.Series:
    if col not in df or pd.api.types.is_bool_dtype(df[col]):
        return pd.Series(np.nan, index=df.index)
    return pd.to_numeric(df[col], errors="coerce")


def standardize(
    df: pd.DataFrame, *, external_ids=False, measurements=MEASUREMENTS,
) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    for target, col in {
        "game_id": "game_pk", "pitcher_id": "pitcher", "batter_id": "batter",
        "at_bat_number": "at_bat_number", "pitch_number": "pitch_number", "inning": "inning",
    }.items():
        if external_ids and target in {"game_id", "pitcher_id", "batter_id"}:
            identifiers = df[col].astype("string").str.strip()
            out[target] = identifiers.where(identifiers.str.len().between(1, 128) & ~identifiers.str.contains(r"[\x00-\x1f]", regex=True))
            continue
        values = numeric(df, col)
        valid = values.between(1, 2_147_483_647) & values.mod(1).eq(0)
        out[target] = values.where(valid).astype("Int64")

    dates = df["game_date"].astype("string")
    parsed = pd.to_datetime(dates, errors="coerce", format="%Y-%m-%d")
    out["game_date"] = parsed.where(dates.eq(parsed.dt.strftime("%Y-%m-%d"))).dt.date
    for col in ("inning_topbot", "home_team", "away_team", "pitch_type", "description", "events"):
        out[col] = df[col].astype("string").replace(r"^\s*$", pd.NA, regex=True) if col in df else pd.NA
    for target, (col, factor) in measurements.items():
        out[target] = numeric(df, col) * factor
    for target in MEASUREMENTS.keys() - measurements.keys():
        out[target] = np.nan
    out["is_batted_ball"] = df.get("type", pd.Series(pd.NA, index=df.index)).eq("X")
    return out
