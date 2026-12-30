"""Audit stored pitches with the published rule catalogue.

``audit_database`` evaluates SQL on PostgreSQL and stores one audit. ``audit_rows``
applies the same rules in Python to a public file. A test loads identical records
through both and requires equal counts.
"""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import logging

from sqlalchemy import bindparam, text
from sqlalchemy.dialects.postgresql import JSONB

from backend.app.services import quality_catalog as catalog
from backend.app.services.trajectory import FEET_TO_M, flight_time
from etl.validate import RANGES

ISSUE_LIMIT = 50
POSITIONS = ("release_x_cm", "release_z_cm", "plate_x_cm", "plate_z_cm")
VECTOR = ("release_y_cm", "vx_mps", "vy_mps", "vz_mps", "ax_mps2", "ay_mps2", "az_mps2")
logger = logging.getLogger(__name__)

BASE = """
    CREATE TEMP TABLE quality_base ON COMMIT DROP AS
    WITH source_rows AS (
        SELECT p.pitch_id,p.game_id,g.game_date,g.home_team,g.away_team,p.at_bat_number,p.pitch_number,p.pitch_type,
               p.source_record_id,p.pitcher_id,p.batter_id,p.source,
               CASE WHEN p.inning_topbot='Top' THEN g.home_team ELSE g.away_team END AS team,
               t.pitch_id IS NOT NULL AS has_tracking,t.velocity_kmh,t.release_x_cm,t.release_y_cm,t.release_z_cm,t.plate_x_cm,t.plate_z_cm,
               t.vx_mps,t.vy_mps,t.vz_mps,t.ax_mps2,t.ay_mps2,t.az_mps2,c.balls,c.strikes,
               COALESCE((sp.definition->'capabilities'->>'vectors')::boolean,FALSE) AS vector_source,
               CASE WHEN EXTRACT(YEAR FROM g.game_date)=2023 THEN 17.0/12 ELSE 17.0/24 END * 0.3048 AS plane
        FROM pitches p JOIN games g USING (game_id) LEFT JOIN tracking_data t USING (pitch_id) LEFT JOIN pitch_context c USING (pitch_id)
        LEFT JOIN source_profiles sp ON (p.league,p.source,p.source_schema_version)=(sp.league,sp.source,sp.schema_version)
        WHERE p.league=:league
    ), measured AS (
        SELECT *,COUNT(*) OVER (PARTITION BY game_id,at_bat_number,pitch_number) AS key_copies,
               ROW_NUMBER() OVER (PARTITION BY game_id,at_bat_number,pitch_number ORDER BY pitch_id) AS key_order,
               ROW_NUMBER() OVER (PARTITION BY source,source_record_id ORDER BY pitch_id) AS source_order,
               LAG(pitch_number) OVER pa AS previous_number,LAG(balls) OVER pa AS previous_balls,LAG(strikes) OVER pa AS previous_strikes,
               (release_x_cm IS NOT NULL AND release_z_cm IS NOT NULL AND release_y_cm IS NOT NULL AND vx_mps IS NOT NULL AND vy_mps IS NOT NULL
                AND vz_mps IS NOT NULL AND ax_mps2 IS NOT NULL AND ay_mps2 IS NOT NULL AND az_mps2 IS NOT NULL) AS has_vector,
               vy_mps::float8^2 - 2*ay_mps2::float8*(release_y_cm::float8/100-plane) AS discriminant
        FROM source_rows WINDOW pa AS (PARTITION BY game_id,at_bat_number ORDER BY pitch_number,pitch_id)
    )
    SELECT *,CASE WHEN has_vector AND vy_mps<0 AND discriminant>0 AND release_y_cm/100>plane
                  THEN 2*(release_y_cm::float8/100-plane)/(-vy_mps::float8+sqrt(GREATEST(discriminant,0))) END AS flight_s
    FROM measured
"""
RELEASE_OUT, PLATE_OUT = (" OR ".join(f"{c} NOT BETWEEN {RANGES[c][0]} AND {RANGES[c][1]}" for c in cols) for cols in (POSITIONS[:2], POSITIONS[2:]))
# Each entry is (records checked, records failed) for one row of quality_base.
ROW_SQL = {
    "C01": ("TRUE", "pitch_type IS NULL"),
    "C02": ("TRUE", "velocity_kmh IS NULL"),
    "C03": ("TRUE", "plate_x_cm IS NULL OR plate_z_cm IS NULL"),
    "C04": ("TRUE", "release_x_cm IS NULL OR release_z_cm IS NULL"),
    "C05": ("vector_source", "NOT has_vector"),
    "C06": ("TRUE", "balls IS NULL OR strikes IS NULL"),
    "U01": ("TRUE", "key_order>1"),
    "U02": ("source_record_id IS NOT NULL", "source_order>1"),
    "V01": ("velocity_kmh IS NOT NULL", "velocity_kmh NOT BETWEEN {} AND {}".format(*RANGES["velocity_kmh"])),
    "V02": ("COALESCE(release_x_cm,release_z_cm,plate_x_cm,plate_z_cm) IS NOT NULL", f"COALESCE({RELEASE_OUT} OR {PLATE_OUT},FALSE)"),
    "V03": ("balls IS NOT NULL AND strikes IS NOT NULL", "balls NOT BETWEEN 0 AND 3 OR strikes NOT BETWEEN 0 AND 2"),
    "V04": ("vector_source AND has_vector AND plate_x_cm IS NOT NULL",
            "flight_s IS NULL OR flight_s NOT BETWEEN 0.20 AND 0.95 OR "
            "abs(release_x_cm::float8/100+vx_mps::float8*flight_s+0.5*ax_mps2::float8*flight_s^2-plate_x_cm::float8/100)>0.01"),
    "K01": ("TRUE", "NOT has_tracking"),
    "K02": ("TRUE", "pitch_number<>COALESCE(previous_number,0)+1"),
    "K04": ("previous_balls IS NOT NULL AND balls IS NOT NULL", "balls<previous_balls OR strikes<previous_strikes"),
}
SET_SQL = {
    "K03": """
        WITH latest AS (SELECT DISTINCT ON (source,requested_date) source,requested_date,accepted_count FROM etl_runs
                        WHERE league=:league AND status IN ('success','empty') ORDER BY source,requested_date,ended_at DESC,run_id DESC),
             loaded AS (SELECT source,game_date,COUNT(*) AS rows FROM quality_base GROUP BY source,game_date)
        SELECT COALESCE(SUM(GREATEST(accepted_count,COALESCE(rows,0))),0) AS checked,COALESCE(SUM(ABS(accepted_count-COALESCE(rows,0))),0) AS failed
        FROM latest LEFT JOIN loaded ON (latest.source,latest.requested_date)=(loaded.source,loaded.game_date)""",
    "F01": """
        WITH days AS (SELECT DISTINCT source,game_date FROM quality_base)
        SELECT COUNT(*) AS checked,COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM etl_runs r WHERE r.league=:league AND r.source=days.source
               AND r.requested_date=days.game_date AND r.status='success')) AS failed FROM days""",
    "F02": """
        SELECT COUNT(*) AS checked,COUNT(*) FILTER (WHERE last_run IS NULL OR last_run::date<latest) AS failed FROM (
            SELECT MAX(game_date) AS latest,(SELECT MAX(ended_at) FROM etl_runs WHERE league=:league AND status='success') AS last_run
            FROM quality_base HAVING COUNT(*)>0) s""",
}
MISSING = {"pitch_type": "구종", "velocity_kmh": "구속", "release_x_cm": "릴리스 좌우", "release_z_cm": "릴리스 높이",
           "plate_x_cm": "플레이트 좌우", "plate_z_cm": "플레이트 높이", "balls": "볼", "strikes": "스트라이크"}


def rows_of(db, sql, **params):
    return [dict(r) for r in db.execute(text(sql), params).mappings()]


def database_metrics(db, league):
    missing = ",".join(f"COUNT(*)-COUNT({column}) AS {column}" for column in MISSING)
    totals = rows_of(db, f"""
        SELECT COUNT(DISTINCT game_id) AS games,COUNT(*) AS pitches,COUNT(DISTINCT pitcher_id) AS pitchers,COUNT(DISTINCT batter_id) AS batters,
               MIN(game_date)::text AS first_date,MAX(game_date)::text AS last_date,{missing} FROM quality_base""")[0]
    players = db.scalar(text("SELECT COUNT(*) FROM players WHERE league=:league"), {"league": league})
    check, bad = ROW_SQL["V04"]
    reconstructable = db.scalar(text(f"SELECT COUNT(*) FILTER (WHERE ({check}) AND NOT ({bad})) FROM quality_base"))
    run_rows = rows_of(db, """
        SELECT COALESCE(SUM(fetched_count),0) AS source,COALESCE(SUM(accepted_count),0) AS accepted,COALESCE(SUM(rejected_count),0) AS rejected,
               COALESCE(SUM(non_pitch_count),0) AS non_pitch,COALESCE(SUM(duplicate_count),0) AS duplicate,MAX(ended_at)::text AS last_run
        FROM (SELECT DISTINCT ON (source,requested_date) * FROM etl_runs WHERE league=:league AND status IN ('success','empty')
              ORDER BY source,requested_date,ended_at DESC,run_id DESC) latest""", league=league)[0]
    failures = [f"COUNT(*) FILTER (WHERE ({c}) AND ({b})) AS {rule.lower()}" for rule, (c, b) in ROW_SQL.items()]
    games = rows_of(db, f"SELECT game_id::text AS game,game_date::text AS date,{','.join(failures)} FROM quality_base GROUP BY game_id,game_date")
    return finish_metrics(
        {**{k: totals[k] for k in ("games", "pitches", "pitchers", "batters", "first_date", "last_date")}, "players": players,
         "reconstructable": reconstructable, "loaded": totals["pitches"], **run_rows},
        {column: totals[column] for column in MISSING}, games,
        rows_of(db, "SELECT EXTRACT(YEAR FROM game_date)::int AS label,COUNT(*) AS pitches,COUNT(DISTINCT game_id) AS games FROM quality_base GROUP BY 1 ORDER BY 1"),
        rows_of(db, "SELECT to_char(game_date,'YYYY-MM') AS label,COUNT(*) AS pitches FROM quality_base GROUP BY 1 ORDER BY 1"),
        rows_of(db, "SELECT team AS label,COUNT(*) AS pitches FROM quality_base WHERE team IS NOT NULL GROUP BY 1 ORDER BY 2 DESC,1"))


def finish_metrics(totals, missing, games, seasons, months, teams):
    active = [rule for rule in ROW_SQL if any(g[rule.lower()] for g in games)]
    worst = sorted(games, key=lambda g: (-sum(g[r.lower()] for r in active), g["date"], g["game"]))[:30]
    worst.sort(key=lambda g: (g["date"], g["game"]))
    pitches = totals["pitches"]
    return {
        "totals": totals | {"reconstructable_pct": round(100 * totals["reconstructable"] / pitches, 4) if pitches else None},
        "seasons": seasons, "months": months, "teams": teams,
        "missing": [{"column": c, "label": label, "missing": missing[c], "rate": round(100 * missing[c] / pitches, 4) if pitches else None}
                    for c, label in MISSING.items()],
        "anomalies": {"rules": active, "games": [{"label": f"{g['date']} #{g['game']}", "values": [g[r.lower()] for r in active]} for g in worst]},
    }


def audit_database(db, league, *, now=None):
    """Evaluate and store one audit in the caller's transaction. Source rows are never changed."""
    started = now or datetime.now(timezone.utc)
    db.execute(text("DROP TABLE IF EXISTS quality_base"))
    db.execute(text(BASE), {"league": league})
    counted = rows_of(db, "SELECT " + ",".join(
        f"COUNT(*) FILTER (WHERE {c}) AS {r}_n,COUNT(*) FILTER (WHERE ({c}) AND ({b})) AS {r}_f" for r, (c, b) in ROW_SQL.items()) + " FROM quality_base")[0]
    counts = {r: (counted[f"{r.lower()}_n"], counted[f"{r.lower()}_f"]) for r in ROW_SQL}
    for rule, sql in SET_SQL.items():
        found = rows_of(db, sql, league=league)
        counts[rule] = (found[0]["checked"], found[0]["failed"]) if found else (0, 0)
    metrics = database_metrics(db, league)
    audit_id = db.execute(text("""
        INSERT INTO data_quality_audits (league,started_at,ended_at,metrics) VALUES (:league,:started,clock_timestamp(),:metrics) RETURNING audit_id
    """).bindparams(bindparam("metrics", type_=JSONB)), {"league": league, "started": started, "metrics": json.loads(json.dumps(metrics, default=int))}).scalar_one()
    db.execute(text("INSERT INTO data_quality_results (audit_id,rule_id,checked_count,failed_count) VALUES (:audit,:rule,:checked,:failed)"),
               [{"audit": audit_id, "rule": r, "checked": c, "failed": f} for r, (c, f) in counts.items()])
    for rule, (check, bad) in ROW_SQL.items():
        if counts[rule][1]:
            db.execute(text(f"""
                INSERT INTO data_quality_issues (audit_id,rule_id,game_date,record_key)
                SELECT :audit,:rule,game_date,concat_ws('/',game_id,at_bat_number,pitch_number) FROM quality_base
                WHERE ({check}) AND ({bad}) ORDER BY game_date DESC,pitch_id LIMIT :limit"""), {"audit": audit_id, "rule": rule, "limit": ISSUE_LIMIT})
    return audit_id


def row_checks(row):
    """Python form of ROW_SQL: rule -> (checked, failed)."""
    vector = all(row[c] is not None for c in VECTOR) and row["release_x_cm"] is not None and row["release_z_cm"] is not None
    counted = row["balls"] is not None and row["strikes"] is not None
    crossing_failed = None
    if vector and row["plate_x_cm"] is not None:
        time = flight_time(row["release_y_cm"] / 100, row["vy_mps"], row["ay_mps2"], row["plane"])
        crossing_failed = time is None or abs(row["release_x_cm"] / 100 + row["vx_mps"] * time + .5 * row["ax_mps2"] * time ** 2 - row["plate_x_cm"] / 100) > .01
    outside = lambda c: row[c] is not None and not RANGES[c][0] <= row[c] <= RANGES[c][1]  # noqa: E731
    before = row["previous"]
    return {
        "C01": (True, row["pitch_type"] is None), "C02": (True, row["velocity_kmh"] is None),
        "C03": (True, row["plate_x_cm"] is None or row["plate_z_cm"] is None),
        "C04": (True, row["release_x_cm"] is None or row["release_z_cm"] is None),
        "C05": (row["vector_source"], not vector), "C06": (True, not counted),
        "U01": (True, row["key_order"] > 1), "U02": (row["source_record_id"] is not None, row["source_order"] > 1),
        "V01": (row["velocity_kmh"] is not None, outside("velocity_kmh")),
        "V02": (any(row[c] is not None for c in POSITIONS), any(outside(c) for c in POSITIONS)),
        "V03": (counted, counted and not (0 <= row["balls"] <= 3 and 0 <= row["strikes"] <= 2)),
        "V04": (row["vector_source"] and crossing_failed is not None, bool(crossing_failed)),
        "K01": (True, not row["has_tracking"]),
        "K02": (True, row["pitch_number"] != (before["pitch_number"] if before else 0) + 1),
        "K04": (bool(before) and before["balls"] is not None and counted,
                bool(before) and counted and before["balls"] is not None and (row["balls"] < before["balls"] or row["strikes"] < before["strikes"])),
    }


def audit_rows(rows, *, source_count, executed_at):
    """Apply the catalogue to file records ordered by game, plate appearance and pitch."""
    keys, records, previous = Counter(), Counter(), {}
    counts, issues = defaultdict(lambda: [0, 0]), []
    games = defaultdict(Counter)
    for row in rows:
        key = row["game_id"], row["at_bat_number"], row["pitch_number"]
        keys[key] += 1
        records[row["source_record_id"]] += 1
        row = row | {"key_order": keys[key], "source_order": records[row["source_record_id"]], "previous": previous.get(key[:2])}
        previous[key[:2]] = row
        for rule, (checked, failed) in row_checks(row).items():
            counts[rule][0] += checked
            if checked and failed:
                counts[rule][1] += 1
                games[row["game_id"], row["game_date"]][rule.lower()] += 1
                if sum(i["rule_id"] == rule for i in issues) < ISSUE_LIMIT:
                    issues.append({"rule_id": rule, "game_date": row["game_date"], "record_key": "/".join(map(str, key))})
        row.pop("previous")
    counts["K03"] = [max(source_count, len(rows)), abs(source_count - len(rows))]
    results = [catalog.result(r["rule_id"], *counts.get(r["rule_id"], (0, 0)), executed_at) for r in catalog.RULES]
    grouped = lambda label: [{"label": k, "pitches": v} for k, v in sorted(Counter(map(label, rows)).items())]  # noqa: E731
    seasons = grouped(lambda r: int(r["game_date"][:4]))
    for s in seasons:
        s["games"] = len({r["game_id"] for r in rows if r["game_date"].startswith(str(s["label"]))})
    ready = counts["V04"][0] - counts["V04"][1]
    dates = sorted(r["game_date"] for r in rows)
    metrics = finish_metrics(
        {"games": len({r["game_id"] for r in rows}), "pitches": len(rows), "pitchers": len({r["pitcher_id"] for r in rows}),
         "batters": len({r["batter_id"] for r in rows}), "players": len({r["pitcher_id"] for r in rows} | {r["batter_id"] for r in rows}),
         "first_date": dates[0], "last_date": dates[-1], "reconstructable": ready, "loaded": len(rows), "source": source_count,
         "accepted": len(rows), "rejected": 0, "non_pitch": 0, "duplicate": 0, "last_run": None},
        {c: sum(r[c] is None for r in rows) for c in MISSING},
        [{"game": str(g), "date": d} | {r.lower(): c[r.lower()] for r in ROW_SQL} for (g, d), c in
         ((key, games.get(key, Counter())) for key in dict.fromkeys((r["game_id"], r["game_date"]) for r in rows))],
        seasons, grouped(lambda r: r["game_date"][:7]), sorted(grouped(lambda r: r["team"]), key=lambda t: -t["pitches"]))
    return results, issues, metrics


def trackman_records(data):
    """Public TrackMan rows with the column names used in PostgreSQL."""
    dates = {g["id"]: g["date"] for g in data["games"]}
    numbers = {}
    output = []
    for p in data["pitches"]:
        pa = p["game"], p["inning"], p["half"], p["pa"]
        numbers.setdefault(pa, 1 + sum(k[0] == p["game"] for k in numbers))
        origin, velocity, acceleration = p["arc"][:3] if p["arc"] else ([None] * 3,) * 3
        output.append({
            "game_id": p["game"], "game_date": dates[p["game"]], "at_bat_number": numbers[pa], "pitch_number": p["ordinal"],
            "pitch_type": p["type"], "source_record_id": str(p["id"]), "pitcher_id": p["pitcher"], "batter_id": p["batter"], "team": p["team"],
            "has_tracking": True, "vector_source": True, "velocity_kmh": p["velocity"], "release_x_cm": p["release"][0], "release_z_cm": p["release"][1],
            "release_y_cm": origin[1] and origin[1] * 100, "plate_x_cm": p["plate"][0], "plate_z_cm": p["plate"][1], "balls": p["balls"], "strikes": p["strikes"],
            **{name: value for names, values in ((VECTOR[1:4], velocity), (VECTOR[4:], acceleration)) for name, value in zip(names, values, strict=True)},
            "plane": 17 / 12 * FEET_TO_M,
        })
    return output


def main():
    from backend.app.db import SessionLocal

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--league", choices=("KBO", "MLB"), default="KBO")
    args = parser.parse_args()
    with SessionLocal.begin() as db:
        audit_id = audit_database(db, args.league)
        summary = rows_of(db, "SELECT COUNT(*) AS rules,COUNT(*) FILTER (WHERE failed_count>0) AS failing FROM data_quality_results WHERE audit_id=:id", id=audit_id)[0]
    logger.info("%s audit=%s rules=%s with_failures=%s", args.league, audit_id, summary["rules"], summary["failing"])


if __name__ == "__main__":
    main()
