"""PostgreSQL 적재. 날짜 단위 트랜잭션, UPSERT, 중복 방지."""

from __future__ import annotations

import logging

import pandas as pd
from sqlalchemy import text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


def upsert_players(db: Session, df: pd.DataFrame) -> int:
    ids = pd.unique(pd.concat([df["pitcher_id"], df["batter_id"]]).dropna().astype(int))
    if len(ids) == 0:
        return 0
    db.execute(
        text(
            "INSERT INTO players (player_id) VALUES (:pid) "
            "ON CONFLICT (player_id) DO NOTHING"
        ),
        [{"pid": int(pid)} for pid in ids],
    )
    return len(ids)


def upsert_games(db: Session, df: pd.DataFrame) -> int:
    rows = (
        df[["game_id", "game_date", "home_team", "away_team"]]
        .dropna(subset=["game_id", "game_date"])
        .drop_duplicates(subset=["game_id"])
    )
    if rows.empty:
        return 0
    db.execute(
        text(
            "INSERT INTO games (game_id, game_date, home_team, away_team) "
            "VALUES (:game_id, :game_date, :home_team, :away_team) "
            "ON CONFLICT (game_id) DO UPDATE SET "
            "game_date = EXCLUDED.game_date, "
            "home_team = EXCLUDED.home_team, "
            "away_team = EXCLUDED.away_team"
        ),
        rows.to_dict("records"),
    )
    return len(rows)


def upsert_pitches(db: Session, df: pd.DataFrame) -> int:
    rows = df.dropna(subset=["game_id", "pitcher_id", "batter_id"]).copy()
    if rows.empty:
        return 0
    rows["inning"] = rows["inning"].astype("Int64").astype(object).where(rows["inning"].notna(), None)
    records = rows[
        [
            "game_id",
            "pitcher_id",
            "batter_id",
            "at_bat_number",
            "pitch_number",
            "inning",
            "inning_topbot",
            "pitch_type",
            "description",
            "events",
        ]
    ].to_dict("records")
    db.execute(
        text(
            "INSERT INTO pitches (game_id, pitcher_id, batter_id, at_bat_number, "
            "pitch_number, inning, inning_topbot, pitch_type, description, events) "
            "VALUES (:game_id, :pitcher_id, :batter_id, :at_bat_number, :pitch_number, "
            ":inning, :inning_topbot, :pitch_type, :description, :events) "
            "ON CONFLICT (game_id, at_bat_number, pitch_number) DO UPDATE SET "
            "pitcher_id = EXCLUDED.pitcher_id, batter_id = EXCLUDED.batter_id, "
            "inning = EXCLUDED.inning, inning_topbot = EXCLUDED.inning_topbot, "
            "pitch_type = EXCLUDED.pitch_type, description = EXCLUDED.description, "
            "events = EXCLUDED.events"
        ),
        records,
    )
    return len(records)
