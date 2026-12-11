"""Public trajectory response, with source parameters separate from reconstructed points."""

from datetime import date
from typing import Literal

from pydantic import BaseModel

from .api import League


class PitchParameters(BaseModel):
    pitch_id: int
    game_id: int
    game_date: date
    pitch_type: str | None
    inning: int | None
    inning_topbot: str | None
    at_bat_number: int
    pitch_number: int
    source: str
    source_schema_version: str | None
    description: str | None
    velocity_kmh: float | None
    plate_x_cm: float | None
    plate_z_cm: float | None
    zone_top_cm: float | None
    zone_bottom_cm: float | None
    pitcher_name: str | None
    batter_name: str | None
    release_x_cm: float | None
    release_y_cm: float | None
    release_z_cm: float | None
    vx_mps: float | None
    vy_mps: float | None
    vz_mps: float | None
    ax_mps2: float | None
    ay_mps2: float | None
    az_mps2: float | None
    league: League | None = None
    pitcher_id: int | None = None
    home_team: str | None = None
    away_team: str | None = None
    pitcher_team: str | None = None
    opponent_team: str | None = None
    balls: int | None = None
    strikes: int | None = None


class PathPoint(BaseModel):
    time_s: float
    x_m: float
    y_m: float
    z_m: float
    speed_mps: float


class Reconstructed(BaseModel):
    status: Literal["ready"]
    label: str
    model_version: str
    duration_s: float
    plane: Literal["front", "middle"]
    plane_y_m: float
    origin_m: tuple[float, float, float]
    velocity_mps: tuple[float, float, float]
    acceleration_mps2: tuple[float, float, float]
    observed_plate_x_m: float
    source_plate_z_m: float | None
    source_plate_z_plane: Literal["middle"]
    x_residual_m: float
    points: list[PathPoint]


class Unavailable(BaseModel):
    status: Literal["unavailable"]
    reason: str


class TrajectoryReply(BaseModel):
    pitch: PitchParameters
    trajectory: Reconstructed | Unavailable
