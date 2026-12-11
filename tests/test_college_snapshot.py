import json
from pathlib import Path

from etl.export_college_demo import CSV_SHA, PLANE_M

SNAPSHOT = Path(__file__).parents[1] / "frontend/public/college-scrimmages.json"


def test_published_college_rows_and_trajectory_crossings():
    snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    rows = snapshot["pitches"]
    assert snapshot["source"]["sha256"] == CSV_SHA
    assert snapshot["plane_m"] == PLANE_M
    assert len(rows) == 3344 and len(snapshot["games"]) == 21
    assert len({(p["game"], p["seq"]) for p in rows}) == len(rows)
    supported = 0
    for row in rows:
        if row["arc"] is None:
            assert row["plate"] == [None, None] and row["velocity"] is None
            continue
        origin, velocity, acceleration, t, residual_cm = row["arc"]
        positions = [o + v * t + .5 * a * t * t for o, v, a in zip(origin, velocity, acceleration)]
        assert abs(positions[1] - PLANE_M) < 1e-5
        assert abs(positions[0] * 100 - row["plate"][0]) <= residual_cm + 1e-3
        assert abs(positions[2] * 100 - row["plate"][1]) <= residual_cm + 1e-3
        supported += residual_cm <= 2
    assert supported == snapshot["quality"]["ready"] == 3339


def test_known_trackman_pitch_is_preserved_as_measured():
    pitch = json.loads(SNAPSHOT.read_text(encoding="utf-8"))["pitches"][0]
    assert (pitch["pitcher"], pitch["batter"], pitch["call"], pitch["type"]) == (
        "1000036206", "1000102964", "InPlay", "SL",
    )
    assert abs(pitch["velocity"] - 80.06796 * 1.609344) < 1e-5
    assert abs(pitch["plate"][0] - (-.77511 * 30.48)) < 1e-5
