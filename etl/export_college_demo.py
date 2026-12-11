"""Build the public TrackMan scrimmage snapshot from a pinned, licensed archive."""

import argparse
from collections import Counter
import csv
from datetime import datetime
import hashlib
import io
import json
from math import hypot, isfinite
from pathlib import Path
from statistics import median, quantiles
from zipfile import ZipFile

from backend.app.services.trajectory import FEET_TO_M, flight_time

ARCHIVE_URL = "https://data.mendeley.com/public-api/zip/xfnz6mkdzm/download/3"
SOURCE_DOI = "https://doi.org/10.17632/xfnz6mkdzm.3"
CSV_SHA = "7b7b8974107be6181dcf1880d609034ef9f7556f9fb13aec021a52d37cd0c190"
PLANE_M = 17 / 12 * FEET_TO_M
PITCH_TYPES = {
    "Fastball": "FB", "Slider": "SL", "ChangeUp": "CH", "Curveball": "CU",
    "Cutter": "FC", "Sinker": "SI", "Knuckleball": "KN", "Splitter": "FS",
}
FIELDS = {
    "RelSpeed": "velocity_kmh", "RelSide": "release_x_cm", "RelHeight": "release_z_cm",
    "PlateLocSide": "plate_x_cm", "PlateLocHeight": "plate_z_cm", "SpinRate": "spin_rpm",
}


def number(row, key, scale=1):
    raw = row[key]
    if not raw:
        return None
    x = float(raw) * scale
    if not isfinite(x):
        raise ValueError(f"Non-finite {key}")
    return round(x, 5)


def arc(row):
    if not row["PitchTrajectoryXc0"]:
        return None
    # TrackMan trajectory axes are depth, vertical, right-handed lateral. Standardize
    # to catcher-facing lateral, depth from back tip of the plate, and height.
    vector = [
        [number(row, f"PitchTrajectoryZc{i}", -scale),
         number(row, f"PitchTrajectoryXc{i}", scale),
         number(row, f"PitchTrajectoryYc{i}", scale)]
        for i, scale in enumerate((FEET_TO_M, FEET_TO_M, 2 * FEET_TO_M))
    ]
    origin, velocity, acceleration = vector
    duration = flight_time(origin[1], velocity[1], acceleration[1], PLANE_M)
    if duration is None:
        raise ValueError("Unexpected plate crossing in the pinned source")
    x, _, z = [o + v * duration + .5 * a * duration ** 2 for o, v, a in zip(*vector)]
    error = hypot(x - float(row["PlateLocSide"]) * FEET_TO_M, z - float(row["PlateLocHeight"]) * FEET_TO_M)
    return [*vector, round(duration, 8), round(error * 100, 4)]


def export(archive, destination):
    with ZipFile(archive) as zipped:
        filename, = [path for path in zipped.namelist() if path.endswith("/Track_Combo.csv")]
        raw = zipped.read(filename)
    if hashlib.sha256(raw).hexdigest() != CSV_SHA:
        raise ValueError("Track_Combo.csv differs from revision 3")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    empty = Counter()
    games, pitches = [], []
    game = None
    date_anomalies = 0
    for pitch_id, row in enumerate(reader, 1):
        empty.update(key for key, value in row.items() if value == "")
        date = datetime.strptime(row["Date"], "%m/%d/%Y").date().isoformat()
        pitch_number = int(row["PitchNo"])
        if pitch_number == 1:
            game = {"id": len(games) + 1, "date": date, "teams": [], "pitches": 0, "runs": [0, 0]}
            games.append(game)
        if not game or pitch_number != game["pitches"] + 1:
            raise ValueError("Inconsistent game boundary or pitch sequence")
        if game["date"] != date:
            if date != "1900-01-04" or row["RelSpeed"]:
                raise ValueError("Unexpected game-date mismatch")
            date_anomalies += 1
        half = {"Top": 0, "Bottom": 1}[row["Top/Bottom"]]
        for team in (row["PitcherTeam"], row["BatterTeam"]):
            if team not in game["teams"]:
                game["teams"].append(team)
        game["pitches"] += 1
        game["runs"][half] += int(row["RunsScored"])
        pitches.append({
            "id": pitch_id, "game": game["id"], "seq": pitch_number,
            "inning": int(row["Inning"]), "half": half, "pa": int(row["PAofInning"]),
            "ordinal": int(row["PitchofPA"]), "balls": int(row["Balls"]), "strikes": int(row["Strikes"]),
            "pitcher": row["PitcherId"], "batter": row["BatterId"], "team": row["PitcherTeam"],
            "opponent": row["BatterTeam"], "hand": row["PitcherThrows"] or None,
            "type": PITCH_TYPES[row["TaggedPitchType"]], "call": row["PitchCall"],
            "result": next((row[k] for k in ("PlayResult", "KorBB") if row[k] != "Undefined"), None),
            "runs": int(row["RunsScored"]),
            "velocity": number(row, "RelSpeed", 1.609344),
            "release": [number(row, key, FEET_TO_M * 100) for key in ("RelSide", "RelHeight")],
            "plate": [number(row, key, FEET_TO_M * 100) for key in ("PlateLocSide", "PlateLocHeight")],
            "arc": arc(row),
        })
    if len(pitches) != 3344 or len(games) != 21 or len(reader.fieldnames) != 141:
        raise ValueError("Unexpected shape for the pinned revision")
    errors = [p["arc"][-1] for p in pitches if p["arc"]]
    ready = sum(error <= 2 for error in errors)
    if len(errors) != 3339 or not 0.3 < quantiles(errors, n=100)[94] < 0.6:
        raise ValueError("Unexpected 3D coverage or coordinate residuals in the pinned source")
    summary = {
        "rows": len(pitches), "games": len(games), "columns": len(reader.fieldnames), "ready": ready,
        "pitchers": len({p["pitcher"] for p in pitches}), "batters": len({p["batter"] for p in pitches}),
        "missing": [{"name": name, "field": field, "empty": empty[name]} for name, field in FIELDS.items()],
        "vector_missing": len(pitches) - len(errors), "crossing_failed": len(errors) - ready,
        "date_anomalies": date_anomalies,
        "median_residual_cm": round(median(errors), 4), "p95_residual_cm": round(quantiles(errors, n=100)[94], 4),
        "duplicates": len(pitches) - len({(p["game"], p["seq"]) for p in pitches}),
        "raw_missing": [[column, empty[column]] for column in reader.fieldnames],
    }
    payload = {"version": 1, "source": {"doi": SOURCE_DOI, "author": "Nathan David Pifer", "revision": 3,
               "sha256": CSV_SHA, "license": "https://creativecommons.org/licenses/by/4.0/"},
               "plane_m": PLANE_M, "games": games, "pitches": pitches, "quality": summary}
    destination.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    export(args.archive, args.destination)
