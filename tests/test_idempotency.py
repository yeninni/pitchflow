"""동일 데이터를 두 번 적재해도 투구 건수가 늘지 않는지 확인한다.

PostgreSQL 통합 테스트라 DB 가 없으면 건너뛴다.
"""

import os

import pytest

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_DB_TESTS") != "1", reason="DB 통합 테스트는 RUN_DB_TESTS=1 일 때만 실행"
)


def test_upsert_is_idempotent():
    import pandas as pd
    from sqlalchemy import text

    from backend.app.db import SessionLocal
    from etl import load

    df = pd.DataFrame(
        {
            "game_id": [999999],
            "pitcher_id": [1],
            "batter_id": [2],
            "at_bat_number": [1],
            "pitch_number": [1],
            "inning": [1],
            "inning_topbot": ["Top"],
            "pitch_type": ["FF"],
            "description": ["called_strike"],
            "events": [None],
        }
    )
    db = SessionLocal()
    try:
        db.execute(text("INSERT INTO players (player_id) VALUES (1),(2) ON CONFLICT DO NOTHING"))
        db.execute(
            text("INSERT INTO games (game_id, game_date) VALUES (999999, '2025-04-01') ON CONFLICT DO NOTHING")
        )
        load.upsert_pitches(db, df)
        db.commit()
        first = db.execute(text("SELECT count(*) FROM pitches WHERE game_id = 999999")).scalar_one()
        load.upsert_pitches(db, df)
        db.commit()
        second = db.execute(text("SELECT count(*) FROM pitches WHERE game_id = 999999")).scalar_one()
        assert first == second
    finally:
        db.rollback()
        db.close()
