"""Populate optional UI context from local, already authorized source files."""

import argparse
from datetime import date
from pathlib import Path

import pandas as pd
from sqlalchemy import text

from backend.app.db import engine
from etl.adapters.kbo_playbyplay import KboPlayByPlay
from etl.adapters.mlb_statcast import MlbStatcast

FIELDS = ["game_pk", "at_bat_number", "pitch_number", "balls", "strikes", "post_home_score", "post_away_score"]


def load_context(league, paths, start, end):
    adapter = KboPlayByPlay() if league == "KBO" else MlbStatcast()
    batches = adapter.read_exports(paths, start, end)
    if not batches:
        raise ValueError("No source game dates in the selected range")
    with engine.begin() as conn:
        conn.execute(text("""
            CREATE TEMP TABLE context_input (
                external_id text, at_bat int, pitch_no int, balls smallint, strikes smallint,
                post_home smallint, post_away smallint, sha text
            ) ON COMMIT DROP
        """))
        for batch in batches.values():
            raw = batch.frame[FIELDS]
            raw = raw.loc[raw.pitch_number.gt(0)].copy()
            raw["game_pk"] = raw["game_pk"].astype(str)
            for col in FIELDS[3:]:
                n = pd.to_numeric(raw[col], errors="coerce")
                max_value = {"balls": 3, "strikes": 2}.get(col, 32767)
                raw[col] = n.where(n.between(0, max_value) & n.mod(1).eq(0)).astype("Int64")
            raw = raw.assign(sha=batch.source_sha256).astype(object)
            raw = raw.where(raw.notna(), None)
            with conn.connection.driver_connection.cursor() as cursor, cursor.copy("COPY context_input FROM STDIN") as copy:
                for row in raw.itertuples(index=False, name=None):
                    copy.write_row(row)
        conn.execute(text("ANALYZE context_input"))
        result = conn.execute(text("""
            INSERT INTO pitch_context AS c
                (pitch_id, balls, strikes, post_home_score, post_away_score, source_sha256)
            SELECT p.pitch_id, i.balls, i.strikes, i.post_home, i.post_away, i.sha
            FROM context_input i
            JOIN games g ON g.league=:league AND g.source=:source AND g.external_id=i.external_id
            JOIN pitches p ON p.game_id=g.game_id AND p.at_bat_number=i.at_bat AND p.pitch_number=i.pitch_no
            ON CONFLICT (pitch_id) DO UPDATE SET
                (balls,strikes,post_home_score,post_away_score,source_sha256) =
                (excluded.balls,excluded.strikes,excluded.post_home_score,excluded.post_away_score,excluded.source_sha256)
            WHERE c IS DISTINCT FROM excluded
        """), {"league": league, "source": adapter.profile.source})
    return result.rowcount


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--league", choices=["KBO", "MLB"], required=True)
    parser.add_argument("--start", type=date.fromisoformat, required=True)
    parser.add_argument("--end", type=date.fromisoformat, required=True)
    parser.add_argument("files", type=Path, nargs="+")
    args = parser.parse_args()
    if args.start > args.end:
        parser.error("--start must be on or before --end")
    print(f"Context rows inserted or changed: {load_context(args.league, args.files, args.start, args.end):,}")


if __name__ == "__main__":
    main()
