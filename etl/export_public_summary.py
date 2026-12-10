"""Export non-identifying, league/season aggregates for a standalone Pages build."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

from sqlalchemy import text

from backend.app.db import engine

SUMMARY = """
    SELECT g.league, EXTRACT(YEAR FROM g.game_date)::int AS season,
           COUNT(DISTINCT g.game_id) AS games, COUNT(*) AS pitches,
           COUNT(DISTINCT p.pitcher_id) AS pitchers,
           COUNT(t.velocity_kmh) AS velocity_samples, ROUND(AVG(t.velocity_kmh), 2)::float AS avg_velocity_kmh,
           COUNT(*) FILTER (WHERE t.plate_x_cm IS NOT NULL AND t.plate_z_cm IS NOT NULL) AS plate_samples,
           COUNT(*) FILTER (WHERE t.vx_mps IS NOT NULL AND t.vy_mps IS NOT NULL AND t.vz_mps IS NOT NULL
             AND t.ax_mps2 IS NOT NULL AND t.ay_mps2 IS NOT NULL AND t.az_mps2 IS NOT NULL) AS vector_samples
    FROM games g JOIN pitches p USING (game_id) LEFT JOIN tracking_data t USING (pitch_id)
    WHERE p.description NOT IN ('automatic_ball','automatic_strike')
    GROUP BY g.league, season ORDER BY g.league, season
"""

QUALITY = """
    SELECT league, status, COUNT(*) AS runs, COALESCE(SUM(inserted_count), 0) AS inserted,
           COALESCE(SUM(rejected_count), 0) AS rejected
    FROM etl_runs GROUP BY league, status ORDER BY league,status
"""

SOURCES = """
    SELECT league,source,schema_version,definition->>'artifact_revision' AS revision
    FROM source_profiles
    WHERE (league='KBO' AND source='kbo-playbyplay') OR (league='MLB' AND source='statcast')
    ORDER BY league,source,schema_version
"""


def export(destination: Path):
    with engine.connect().execution_options(isolation_level="REPEATABLE READ") as conn, conn.begin():
        conn.execute(text("SET TRANSACTION READ ONLY"))
        result = {
            "version": 1,
            "captured_at": datetime.now(timezone.utc).isoformat(),
            "seasons": [dict(row) for row in conn.execute(text(SUMMARY)).mappings()],
            "runs": [dict(row) for row in conn.execute(text(QUALITY)).mappings()],
            "sources": [dict(row) for row in conn.execute(text(SOURCES)).mappings()],
        }
    if {row["league"] for row in result["seasons"]} != {"KBO", "MLB"}:
        raise ValueError("Cannot publish: the local database did not return both real leagues")
    destination.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    result = export(args.destination)
    print(f"{len(result['seasons'])} league/season rows exported at {result['captured_at']}")


if __name__ == "__main__":
    main()
