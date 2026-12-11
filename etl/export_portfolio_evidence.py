"""Record read-only PostgreSQL/API measurements from a loopback development server."""

import argparse
from datetime import datetime, timezone
import json
from math import ceil
from pathlib import Path
from statistics import median
from time import perf_counter
from urllib.request import urlopen
from xml.etree import ElementTree

from sqlalchemy import text

from backend.app.db import engine

ORIGIN = "http://127.0.0.1:8100/api/v1"
SAMPLES = 7


def request(path):
    started = perf_counter()
    with urlopen(ORIGIN + path, timeout=30) as reply:
        body = json.load(reply)
    return body, (perf_counter() - started) * 1000


def explain_indexes(plan):
    if "Index Name" in plan:
        yield plan["Index Name"]
    for child in plan.get("Plans", []):
        yield from explain_indexes(child)


def test_counts(report):
    cases = ElementTree.parse(report).findall(".//testcase")
    passed = [case.attrib["name"] for case in cases if not list(case)]
    return {"total": len(cases), "passed": len(passed),
            "failures": sum(c.find("failure") is not None or c.find("error") is not None for c in cases),
            "skipped": sum(c.find("skipped") is not None for c in cases),
            "idempotency": [name for name in passed if name.startswith((
                "test_csv_replay_and_corrections", "test_unique_constraint", "test_serialization_failure_retries"))]}


def export(report, destination):
    with engine.connect() as connection, connection.begin():
        connection.execute(text("SET TRANSACTION READ ONLY"))
        rows = connection.execute(text("""
            SELECT g.league, COUNT(*) AS db_pitches, COUNT(DISTINCT g.game_id) AS games,
              COUNT(*) - COUNT(DISTINCT (p.game_id,p.at_bat_number,p.pitch_number)) AS duplicates,
              COUNT(*) FILTER (WHERE t.pitch_id IS NULL) AS missing_tracking_rows
            FROM games g JOIN pitches p USING (game_id) LEFT JOIN tracking_data t USING (pitch_id)
            WHERE p.description NOT IN ('automatic_ball','automatic_strike')
            GROUP BY g.league ORDER BY g.league
        """)).mappings().all()
        result = connection.execute(text("""
            EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
            SELECT pitch_id,at_bat_number,pitch_number FROM pitches
            WHERE game_id = (SELECT min(game_id) FROM games WHERE league='KBO')
            ORDER BY at_bat_number,pitch_number LIMIT 50
        """)).scalar_one()[0]
    parity, http = [], []
    for row in rows:
        data, _ = request(f"/analytics/seasons?league={row['league']}")
        api_pitches = sum(item["pitch_count"] for item in data["items"])
        if row["db_pitches"] != api_pitches or row["games"] != sum(item["game_count"] for item in data["items"]):
            raise ValueError(f"API/SQL mismatch for {row['league']}")
        parity.append(dict(row) | {"api_pitches": api_pitches})
    for path in (
        "/ui/catalog?league=KBO",
        "/analytics/teams?league=KBO&season=2025",
        "/analytics/teams?league=MLB&season=2025",
    ):
        request(path)
        values = sorted(request(path)[1] for _ in range(SAMPLES))
        http.append({"path": path, "p50_ms": round(median(values), 2),
                     "p95_ms": round(values[ceil(.95 * len(values)) - 1], 2)})
    tests = test_counts(report)
    if tests["failures"] or tests["skipped"] or not tests["idempotency"]:
        raise ValueError("A complete, passing local test report is required")
    evidence = {
        "version": 1, "recorded_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "reconciliation": parity, "http": {"samples": SAMPLES, "items": http},
        "sql": {"planning_ms": result["Planning Time"], "execution_ms": result["Execution Time"],
                "indexes": sorted(set(explain_indexes(result["Plan"])))},
        "tests": tests,
    }
    destination.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return evidence


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("junit", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print(json.dumps(export(args.junit, args.destination), ensure_ascii=False, indent=2))
