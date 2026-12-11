"""Export release-approved KBO summaries, with no individual pitches or vectors."""
import argparse
import json
from pathlib import Path
import re

from sqlalchemy import text

from backend.app.db import engine
from backend.app.routers.analytics import FIELDING_TEAM, season_window

QUERY = f"""
SELECT a.player_id AS id, a.player_name AS name, p.pitch_type AS type,
       count(*) AS pitches, count(t.velocity_kmh) AS measured,
       round(avg(t.velocity_kmh),2)::float AS average, max(t.velocity_kmh)::float AS maximum
FROM games g JOIN pitches p USING(game_id) JOIN players a ON a.player_id=p.pitcher_id
LEFT JOIN tracking_data t USING(pitch_id)
WHERE g.league='KBO' AND p.source='kbo-playbyplay' AND g.game_date>=:start
  AND g.game_date<:end AND ({FIELDING_TEAM})=:team
  AND p.description NOT IN ('automatic_ball','automatic_strike')
GROUP BY a.player_id,a.player_name,p.pitch_type ORDER BY a.player_id,p.pitch_type
"""


def write(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")


def export(approval, root):
    release = json.loads(approval.read_text())
    reference = release.get("reference")
    scopes = release.get("scopes")
    if (release.get("kind") != "kbo-player-aggregates" or not isinstance(reference, str)
            or not reference.strip() or not isinstance(scopes, dict) or not scopes or root.exists()):
        raise ValueError("An explicit approval scope and a fresh output directory are required")
    for year, teams in scopes.items():
        if not re.fullmatch(r"20[0-9]{2}", year) or not isinstance(teams, list) or not teams or any(
                not isinstance(team, str) or not re.fullmatch(r"[A-Z]{2}", team) for team in teams):
            raise ValueError("Invalid season/team scope")
    with engine.connect().execution_options(isolation_level="REPEATABLE READ") as conn, conn.begin():
        conn.execute(text("SET TRANSACTION READ ONLY"))
        for year, teams in scopes.items():
            write(root / year / "index.json", {"teams": sorted(set(teams))})
            for team in sorted(set(teams)):
                players = {}
                for row in conn.execute(text(QUERY), season_window("KBO", int(year)) | {"team": team}).mappings():
                    player = players.setdefault(row["id"], {"name": row["name"], "pitches": 0, "groups": []})
                    player["pitches"] += row["pitches"]
                    player["groups"].append({key: row[key] for key in ("type", "pitches", "measured", "average", "maximum")})
                roster = []
                for id_, player in players.items():
                    write(root / year / team / f"{id_}.json", player)
                    roster.append({"id": id_, "name": player["name"], "pitches": player["pitches"]})
                write(root / year / team / "index.json", {"players": roster})
    write(root / "index.json", {"version": 1, "reference": reference, "seasons": sorted(scopes, reverse=True)})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("approval", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export(args.approval, args.output)
