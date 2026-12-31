"""Normalize database and public TrackMan records to one analysis row."""

from sqlalchemy import text

from .movement import induced_cm
from .trajectory import reconstruct

DB_EVENTS = {
    "single": "single", "double": "double", "triple": "triple", "home_run": "homerun",
    "strikeout": "strikeout", "strikeout_double_play": "strikeout", "walk": "walk", "intent_walk": "walk",
    "hit_by_pitch": "hbp", "field_error": "error", "sac_fly": "sacrifice", "sac_bunt": "sacrifice",
    "sac_fly_double_play": "sacrifice", "sac_bunt_double_play": "sacrifice", "fielders_choice": "fielders_choice",
    **dict.fromkeys(("field_out", "force_out", "grounded_into_double_play", "double_play", "triple_play",
                     "fielders_choice_out", "other_out"), "out"),
}


def db_outcome(description):
    if description.startswith("swinging_strike") or description in {"missed_bunt"}:
        return "swinging"
    if description.startswith("hit_into_play"):
        return "inplay"
    return {"called_strike": "called", "foul": "foul", "foul_bunt": "foul", "foul_tip": "foul", "bunt_foul_tip": "foul", "ball": "ball",
            "blocked_ball": "ball", "pitchout": "ball", "hit_by_pitch": "hbp"}.get(description, "other")


ROWS_SQL = """
    SELECT p.pitch_id,p.game_id,g.game_date,p.pitcher_id,p.batter_id,p.at_bat_number,p.pitch_number,p.inning,p.pitch_type,
           p.description,p.events,p.source,p.source_schema_version,b.bats,b.player_name AS batter_name,
           CASE WHEN p.inning_topbot='Top' THEN g.home_team ELSE g.away_team END AS team,
           CASE WHEN p.inning_topbot='Top' THEN g.away_team ELSE g.home_team END AS opponent,
           c.balls,c.strikes,t.velocity_kmh,t.release_x_cm,t.release_y_cm,t.release_z_cm,t.plate_x_cm,t.plate_z_cm,
           t.zone_bottom_cm,t.zone_top_cm,t.vx_mps,t.vy_mps,t.vz_mps,t.ax_mps2,t.ay_mps2,t.az_mps2
    FROM pitches p JOIN games g USING (game_id) JOIN players b ON b.player_id=p.batter_id
    LEFT JOIN tracking_data t USING (pitch_id) LEFT JOIN pitch_context c USING (pitch_id)
    WHERE g.league=:league AND g.game_date>=:start AND g.game_date<:end
      AND p.description NOT IN ('automatic_ball','automatic_strike')
      AND (CAST(:player_id AS int) IS NULL OR p.pitcher_id=:player_id)
    ORDER BY g.game_date,p.game_id,p.at_bat_number,p.pitch_number
"""
pair = lambda a, b: None if a is None or b is None else (float(a), float(b))  # noqa: E731


def from_db(record, *, paths=True):
    path = reconstruct(record) if paths else {"status": "skipped"}
    arc = None
    if path["status"] == "ready":
        arc = {"origin": path["origin_m"], "velocity": path["velocity_mps"], "acceleration": path["acceleration_mps2"],
               "plane": path["plane_y_m"]}
    return {
        "id": record["pitch_id"], "game": record["game_id"], "date": record["game_date"].isoformat(),
        "pitcher": record["pitcher_id"], "batter": record["batter_name"] or record["batter_id"], "team": record["team"], "opponent": record["opponent"],
        "sequence": (record["at_bat_number"], record["pitch_number"]), "ordinal": record["pitch_number"], "inning": record["inning"],
        "balls": record["balls"], "strikes": record["strikes"], "type": record["pitch_type"] or "UN",
        "outcome": db_outcome(record["description"] or ""), "event": DB_EVENTS.get(record["events"]),
        "velocity": None if record["velocity_kmh"] is None else float(record["velocity_kmh"]),
        "release": pair(record["release_x_cm"], record["release_z_cm"]), "plate": pair(record["plate_x_cm"], record["plate_z_cm"]),
        "zone": pair(record["zone_bottom_cm"], record["zone_top_cm"]), "batter_side": record["bats"] if record["bats"] in {"L", "R"} else None,
        "arc": arc, "movement": induced_cm(arc, arc["plane"]) if arc else None,
    }


def season_rows(db, params, *, paths=True):
    return [from_db(row, paths=paths) for row in db.execute(text(ROWS_SQL), params).mappings()]


TRACKMAN_OUTCOMES = {
    "BallCalled": "ball", "BallinDirt": "ball", "StrikeCalled": "called", "StrikeSwinging": "swinging",
    "FoulBall": "foul", "InPlay": "inplay", "HitByPitch": "hbp",
}
TRACKMAN_EVENTS = {
    "Out": "out", "Single": "single", "Double": "double", "Triple": "triple", "HomeRun": "homerun", "Error": "error",
    "Sacrifice": "sacrifice", "FieldersChoice": "fielders_choice", "Strikeout": "strikeout", "Walk": "walk",
}


def from_trackman(p, date, plane):
    arc = None
    if p["arc"] and p["arc"][4] <= 2:
        arc = {"origin": p["arc"][0], "velocity": p["arc"][1], "acceleration": p["arc"][2], "plane": plane}
    outcome = TRACKMAN_OUTCOMES[p["call"]]
    return {
        "id": p["id"], "game": p["game"], "date": date, "pitcher": p["pitcher"], "batter": p["batter"],
        "team": p["team"], "opponent": p["opponent"], "sequence": p["seq"], "ordinal": p["ordinal"], "inning": p["inning"],
        "balls": p["balls"], "strikes": p["strikes"], "type": p["type"], "outcome": outcome,
        "event": "hbp" if outcome == "hbp" else TRACKMAN_EVENTS.get(p["result"]), "velocity": p["velocity"],
        "release": pair(*p["release"]), "plate": pair(*p["plate"]), "zone": None, "batter_side": None,
        "arc": arc, "movement": induced_cm(arc, plane) if arc else None,
    }
