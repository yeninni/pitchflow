"""Store a validated batch in the transaction owned by the caller."""

from decimal import Decimal, ROUND_HALF_UP

import pandas as pd
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert

from .transform import BATTED, PITCH_COLUMNS, PITCH_KEY, TRACKING
from .adapters.mlb_statcast import MlbStatcast

metadata = sa.MetaData()


def table(name, columns):
    return sa.Table(name, metadata, *(sa.Column(col) for col in columns))


players = table("players", ["player_id", "external_id"])
games = table("games", ["game_id", "game_date", "home_team", "away_team", "external_id"])
pitches = table("pitches", ["pitch_id", *PITCH_COLUMNS, "source_record_id", "source_schema_version", "ingested_at"])
tracking = table("tracking_data", ["pitch_id", *TRACKING])
batted = table("batted_balls", ["pitch_id", *BATTED])


def records(frame, columns):
    rows = frame[list(columns)].astype(object)
    return rows.where(rows.notna(), None).to_dict("records")


def insert_rows(db, target, rows, keys, *, update=False, returning=None, timestamp=False):
    for start in range(0, len(rows), 500):
        stmt = insert(target).values(rows[start:start + 500])
        if update:
            changes = {col.name: stmt.excluded[col.name] for col in target.c
                       if col.name not in keys and col.name in rows[start]}
            stmt = stmt.on_conflict_do_update(
                index_elements=keys,
                set_=changes | ({"ingested_at": sa.func.clock_timestamp()} if timestamp else {}),
                where=sa.or_(*(target.c[col].is_distinct_from(value) for col, value in changes.items())),
            )
        else:
            stmt = stmt.on_conflict_do_nothing(index_elements=keys)
        if returning is None:
            db.execute(stmt)
        else:
            yield from db.scalars(stmt.returning(returning))


def upsert_players(db, df):
    ids = sorted(set(df.pitcher_id) | set(df.batter_id))
    list(insert_rows(db, players, [{"player_id": int(pid), "external_id": str(pid)} for pid in ids], ["player_id"]))


def upsert_games(db, df):
    game_rows = df.drop_duplicates("game_id").sort_values("game_id").assign(external_id=lambda r: r.game_id.astype(str))
    list(insert_rows(db, games, records(game_rows, games.c.keys()), ["game_id"]))
    for row in game_rows.itertuples():
        result = db.execute(
            sa.update(games).where(games.c.game_id == int(row.game_id),
                                   games.c.game_date == row.game_date)
            .values(home_team=row.home_team, away_team=row.away_team)
        )
        if result.rowcount != 1:
            raise ValueError(f"game_id {row.game_id} belongs to a different date")


def upsert_pitches(db, df):
    data = df.sort_values(PITCH_KEY).assign(source_schema_version=MlbStatcast.profile.schema_version)
    rows = records(data, PITCH_COLUMNS + ["source_record_id", "source_schema_version"])
    fresh = [row | {"ingested_at": sa.func.clock_timestamp()} for row in rows]
    inserted = set(insert_rows(db, pitches, fresh, PITCH_KEY, returning=pitches.c.pitch_id))
    updated = set(insert_rows(db, pitches, rows, PITCH_KEY, update=True, returning=pitches.c.pitch_id, timestamp=True))
    return inserted, updated


def measurement_records(frame, columns):
    rows = records(frame, ["pitch_id", *columns])
    for row in rows:
        for col in columns:
            value = row[col]
            if value is not None:
                row[col] = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return rows


def load_day(db, df):
    if df.empty:
        return 0, 0
    upsert_players(db, df)
    upsert_games(db, df)
    inserted, updated = upsert_pitches(db, df)
    ids = db.execute(
        sa.select(*(pitches.c[col] for col in [*PITCH_KEY, "pitch_id"]))
        .join(games, games.c.game_id == pitches.c.game_id)
        .where(games.c.game_date == df.game_date.iloc[0])
    ).mappings()
    measured = df.merge(pd.DataFrame(list(ids), columns=[*PITCH_KEY, "pitch_id"]), on=PITCH_KEY, how="left", validate="one_to_one")
    if measured.pitch_id.isna().any():
        raise RuntimeError("pitch IDs could not be resolved after upsert")
    tracking_rows = measurement_records(measured, TRACKING)
    batted_rows = measurement_records(measured[measured.is_batted_ball], BATTED)
    updated.update(insert_rows(db, tracking, tracking_rows, ["pitch_id"], update=True,
                               returning=tracking.c.pitch_id))
    updated.update(insert_rows(db, batted, batted_rows, ["pitch_id"], update=True,
                               returning=batted.c.pitch_id))
    updated.update(db.scalars(sa.delete(batted).where(
        batted.c.pitch_id.in_(measured.loc[~measured.is_batted_ball, "pitch_id"].tolist())
    ).returning(batted.c.pitch_id)))
    return len(inserted), len(updated - inserted)
