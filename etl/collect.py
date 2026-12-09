"""Statcast 수집. 날짜 범위를 날짜별로 나눠 요청하고 원본을 Parquet으로 보존한다."""

from __future__ import annotations

import logging
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

logger = logging.getLogger(__name__)

# 원본 보존에 필요한 최소 컬럼 (데이터 사전 기준)
RAW_COLUMNS = [
    "game_pk",
    "game_date",
    "pitcher",
    "batter",
    "at_bat_number",
    "pitch_number",
    "inning",
    "inning_topbot",
    "home_team",
    "away_team",
    "pitch_type",
    "description",
    "events",
    "release_speed",
    "release_spin_rate",
    "release_pos_x",
    "release_pos_z",
    "plate_x",
    "plate_z",
    "pfx_x",
    "pfx_z",
    "sz_top",
    "sz_bot",
    "launch_speed",
    "launch_angle",
    "hit_distance_sc",
]


def daterange(start: date, end: date):
    cur = start
    while cur <= end:
        yield cur
        cur += timedelta(days=1)


def raw_path(raw_dir: Path, day: date) -> Path:
    return raw_dir / f"date={day.isoformat()}" / "statcast.parquet"


def collect_day(day: date, raw_dir: Path, *, force: bool = False) -> Path:
    """하루치를 수집해 Parquet으로 저장한다. 이미 있으면 재사용한다."""
    out = raw_path(raw_dir, day)
    if out.exists() and not force:
        logger.info("skip %s (raw exists)", day)
        return out

    from pybaseball import cache, statcast

    cache.enable()
    df = statcast(start_dt=day.isoformat(), end_dt=day.isoformat())
    if df is None or df.empty:
        raise RuntimeError(f"No records returned for {day.isoformat()}")

    missing = [c for c in RAW_COLUMNS if c not in df.columns]
    if missing:
        logger.warning("%s: missing columns %s", day, missing)

    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(out, index=False)
    logger.info("%s rows=%d -> %s", day, len(df), out)
    return out


def collect_range(start: date, end: date, raw_dir: Path, *, force: bool = False) -> list[Path]:
    paths = []
    for day in daterange(start, end):
        try:
            paths.append(collect_day(day, raw_dir, force=force))
        except Exception as exc:  # noqa: BLE001
            logger.error("collect failed for %s: %s", day, exc)
    return paths
