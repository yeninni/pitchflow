"""Contracts shared by the analysis API and the exported public files."""

from typing import Any

from pydantic import BaseModel


class PitcherHit(BaseModel):
    player_id: int
    player_name: str | None
    external_id: str
    pitch_count: int
    teams: list[str | None]


class TypeCount(BaseModel):
    type: str
    name: str
    count: int
    trajectory_count: int


class TunnelPair(BaseModel):
    first: str
    second: str
    release_distance_cm: float | None
    tunnel_distance_cm: float | None
    plate_distance_cm: float | None
    separation_cm: float | None
    velocity_difference_kmh: float | None
    flight_time_difference_ms: float | None


class TunnelGroup(BaseModel):
    type: str
    name: str
    count: int
    avg_velocity: float | None
    representative: dict[str, Any]
    pitches: list[dict[str, Any]]


class Tunneling(BaseModel):
    depth_m: float
    plane_m: float | None
    groups: list[TunnelGroup]
    pairs: list[TunnelPair]
    excluded: int
    reason: str | None


class Metric(BaseModel):
    key: str
    label: str
    value: float | None
    unit: str
    formula: str
    numerator: int | None
    denominator: int | None
    note: str | None


class Comment(BaseModel):
    category: str
    text: str
    sample: int
    held: bool = False
    evidence: dict[str, float | None] = {}


class Report(BaseModel):
    version: int
    source: str
    season: int | str
    player: dict[str, Any]
    kpis: list[Metric]
    types: list[dict[str, Any]]
    locations: dict[str, Any]
    situations: dict[str, Any]
    performance: list[dict[str, Any]]
    velocity: dict[str, list[float]]
    movement: list[tuple[float, float, str]]
    trend: list[dict[str, Any]]
    league: dict[str, Any]
    comments: list[Comment]
    thresholds: dict[str, int]


class Section(BaseModel):
    data: dict[str, Any]


class QualityRule(BaseModel):
    rule_id: str
    dimension: str
    name: str
    target: str
    severity: str
    cause: str
    action: str


class QualityResult(QualityRule):
    checked: int
    failed: int
    failure_pct: float | None
    status: str
    executed_at: str


class QualityOverview(BaseModel):
    league: str
    executed_at: str | None
    totals: dict[str, Any]
    seasons: list[dict[str, Any]]
    months: list[dict[str, Any]]
    teams: list[dict[str, Any]]
    missing: list[dict[str, Any]]
    anomalies: dict[str, Any]
    dimensions: dict[str, float | None]
    overall: float | None
    method: str


class QualityIssue(BaseModel):
    rule_id: str
    game_date: str | None
    record_key: str


class PipelineStage(BaseModel):
    stage: str
    label: str
    status: str
    started_at: str | None
    ended_at: str | None
    duration_seconds: float | None
    input_count: int | None
    output_count: int | None
    detail: str | None
    error: str | None


class QualityHistory(BaseModel):
    executed_at: str
    checked: int
    failed: int
    overall: float | None
