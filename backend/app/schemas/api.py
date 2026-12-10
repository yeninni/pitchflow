"""Stable JSON response types shared with the React client."""

from datetime import date, datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel

Item = TypeVar("Item")
League = Literal["KBO", "MLB"]
RunStatus = Literal["running", "success", "empty", "failed"]


class Items(BaseModel, Generic[Item]):
    items: list[Item]


class Page(Items[Item], Generic[Item]):
    limit: int
    offset: int


class DatabaseHealth(BaseModel):
    connected: bool
    detail: str


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    database: DatabaseHealth


class DailyOverview(BaseModel):
    game_date: date
    pitch_count: int
    accepted_count: int | None
    rejected_count: int | None
    duplicate_count: int | None


class SourceCapabilities(BaseModel):
    source: str
    schema_version: str
    capabilities: dict[str, bool]
    license: str | None
    artifact_revision: str | None
    source_url: str | None


class Overview(BaseModel):
    league: League
    sources: list[SourceCapabilities]
    pitch_count: int
    pitch_record_count: int
    player_count: int
    game_count: int
    quality_pass_pct: float | None
    daily: list[DailyOverview]


class SourceIdentity(BaseModel):
    league: League
    source: str
    external_id: str


class Player(SourceIdentity):
    player_id: int
    player_name: str | None
    bats: str | None
    throws: str | None


class Game(SourceIdentity):
    game_id: int
    game_date: date
    home_team: str | None
    away_team: str | None


class PitchTypeSummary(BaseModel):
    pitch_type: str | None
    sample_count: int
    velocity_sample_count: int
    avg_velocity_kmh: float | None
    spin_sample_count: int
    avg_spin_rpm: float | None
    pitch_pct: float


class Movement(BaseModel):
    pitch_type: str | None
    sample_count: int
    x_sample_count: int
    avg_x_cm: float | None
    z_sample_count: int
    avg_z_cm: float | None


class Analysis(Items[Item], Generic[Item]):
    measurement_policy: str


class Location(BaseModel):
    pitch_id: int
    pitch_type: str | None
    game_date: date
    plate_reference: Literal["front", "middle"] | None
    plate_z_method: Literal["derived_from_trajectory"] | None
    plate_x_cm: float
    plate_z_cm: float
    zone_top_cm: float | None
    zone_bottom_cm: float | None


class Locations(Page[Location]):
    measurement_policy: str


class Pitch(BaseModel):
    league: League
    source: str
    source_schema_version: str | None
    source_record_id: str | None
    pitch_id: int
    game_id: int
    pitcher_id: int
    batter_id: int
    at_bat_number: int
    pitch_number: int
    inning: int | None
    inning_topbot: str | None
    pitch_type: str | None
    description: str | None
    events: str | None
    velocity_kmh: float | None
    spin_rate_rpm: float | None
    plate_x_cm: float | None
    plate_z_cm: float | None
    exit_velocity_kmh: float | None
    launch_angle_deg: float | None
    distance_m: float | None


class InningSummary(BaseModel):
    inning: int | None
    inning_topbot: str | None
    sample_count: int
    velocity_sample_count: int
    avg_velocity_kmh: float | None


class Run(BaseModel):
    league: League
    source: str
    non_pitch_count: int
    run_id: int
    requested_date: date | None
    started_at: datetime | None
    ended_at: datetime | None
    duration_seconds: float | None
    status: RunStatus
    fetched_count: int
    accepted_count: int
    rejected_count: int
    duplicate_count: int
    inserted_count: int
    updated_count: int
    schema_version: str | None
    source_sha256: str | None


class QualityCheck(BaseModel):
    rule_name: str
    severity: Literal["error", "warning"]
    evaluated_count: int
    failed_count: int
    status: Literal["pass", "warn", "fail"]


class Rejection(BaseModel):
    reject_id: int
    source_key: str | None
    rule_name: str | None


class NotFound(BaseModel):
    detail: str


NOT_FOUND = {404: {"model": NotFound, "description": "Resource not found"}}


class SeasonSummary(BaseModel):
    season: int
    source: str
    game_count: int
    pitch_count: int
    velocity_sample_count: int
    avg_velocity_kmh: float | None


class TeamSummary(BaseModel):
    team: str
    source: str
    game_count: int
    pitcher_count: int
    pitch_count: int
    velocity_sample_count: int
    avg_velocity_kmh: float | None


class PitcherSummary(BaseModel):
    player_id: int
    player_name: str | None
    external_id: str
    source: str
    game_count: int
    pitch_count: int
    velocity_sample_count: int
    avg_velocity_kmh: float | None


class VectorSummary(BaseModel):
    tracking_reference_y_cm: float | None
    source: str
    source_schema_version: str | None
    pitch_type: str | None
    plate_reference: Literal["front", "middle"] | None
    plate_z_method: Literal["derived_from_trajectory"] | None
    pitch_count: int
    plate_count: int
    avg_plate_x_cm: float | None
    avg_plate_z_cm: float | None
    release_count: int
    avg_release_x_cm: float | None
    avg_release_y_cm: float | None
    avg_release_z_cm: float | None
    velocity_vector_count: int
    avg_vx_mps: float | None
    avg_vy_mps: float | None
    avg_vz_mps: float | None
    acceleration_vector_count: int
    avg_ax_mps2: float | None
    avg_ay_mps2: float | None
    avg_az_mps2: float | None
    positive_az_count: int
