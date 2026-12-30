import json
from pathlib import Path

import pytest

from backend.app.services import pitch_rows
from backend.app.services.scouting import MIN_REPORT, build_report, comments, kpis, performance, pitch_order, tally

ROOT = Path(__file__).resolve().parents[1]


def row(**changes):
    return {"id": 1, "game": 1, "date": "2025-04-01", "pitcher": 7, "batter": 9, "team": "A", "opponent": "B", "sequence": 1, "ordinal": 1,
            "inning": 1, "balls": 0, "strikes": 0, "type": "FF", "outcome": "ball", "event": None, "velocity": 140.0, "release": (0.0, 180.0),
            "plate": (0.0, 75.0), "zone": None, "batter_side": None, "arc": None, "movement": None} | changes


def metric(rows, key):
    return next(k for k in kpis(rows) if k["key"] == key)


def test_whiff_rate_and_swinging_strike_rate_use_different_denominators():
    rows = [row(outcome=o) for o in ("swinging", "foul", "inplay", "inplay", "ball", "called", "ball", "ball")]
    whiff, swstr = metric(rows, "whiff_pct"), metric(rows, "swstr_pct")
    assert (whiff["numerator"], whiff["denominator"], whiff["value"]) == (1, 4, 25.0)
    assert (swstr["numerator"], swstr["denominator"], swstr["value"]) == (1, 8, 12.5)
    assert metric(rows, "strike_pct")["value"] == 62.5


def test_metrics_without_input_are_null_not_zero():
    rows = [row(velocity=None, plate=None, ordinal=2)]
    for key in ("avg_velocity", "zone_pct", "whiff_pct", "batting_avg", "strikeout_pct", "first_strike_pct"):
        assert metric(rows, key)["value"] is None


def test_average_against_excludes_walks_and_sacrifices():
    rows = [row(event=e) for e in ("single", "out", "strikeout", "walk", "hbp", "sacrifice")]
    assert (metric(rows, "batting_avg")["numerator"], metric(rows, "batting_avg")["denominator"]) == (1, 3)
    assert metric(rows, "strikeout_pct")["denominator"] == 6


def test_zone_uses_batter_zone_when_available():
    assert tally([row(plate=(0.0, 110.0))])["zone_pct"] == 0
    assert tally([row(plate=(0.0, 110.0), zone=(50.0, 115.0))])["zone_pct"] == 100


def test_pitch_count_restarts_for_each_game():
    rows = [row(game=g, date=f"2025-04-0{g}", sequence=s) for g in (1, 2) for s in range(1, 18)]
    pitch_order(rows)
    assert max(r["order"] for r in rows) == 17
    first, second = performance(rows)[:2]
    assert (first["pitches"], second["pitches"], first["games"]) == (30, 4, 2)


def test_small_samples_hold_the_comments():
    report = build_report([row(sequence=i) for i in range(MIN_REPORT - 1)], [row()], player={}, season=2025, source="test")
    assert [c.get("held") for c in report["comments"]] == [True]


def test_comment_numbers_come_from_the_rows():
    rows = [row(sequence=i, type="SL" if i % 2 else "FF", strikes=2 if i % 2 else 0) for i in range(100)]
    pitch_order(rows)
    report = build_report(rows, rows, player={}, season=2025, source="test")
    note = next(c for c in report["comments"] if c["category"] == "결정구 패턴")
    assert note["evidence"] == {"value": 100.0, "reference": 50.0}
    assert "50.0%p" in note["text"]
    assert not any(word in c["text"] for c in comments(rows, report["types"], report["league"]) for word in ("지쳤", "부상 위험"))


def test_unavailable_situations_are_declared():
    cases = {c["key"]: c for c in build_report([row()], [row()], player={}, season=2025, source="t")["situations"]["cases"]}
    for key in ("side_L", "side_R", "runners", "scoring"):
        assert cases[key]["pitches"] is None and cases[key]["reason"]


def test_every_public_call_and_result_is_mapped():
    data = json.loads((ROOT / "frontend/public/college-scrimmages.json").read_text())
    rows = [pitch_rows.from_trackman(p, "2023-01-01", data["plane_m"]) for p in data["pitches"]]
    assert {p["result"] for p in data["pitches"]} - {None} <= set(pitch_rows.TRACKMAN_EVENTS)
    assert sum(r["arc"] is not None for r in rows) == 3339


@pytest.mark.parametrize("path", sorted((ROOT / "frontend/public/data/reports").glob("*.json"))[:6], ids=lambda p: p.stem)
def test_published_report_is_reproducible(path):
    data = json.loads((ROOT / "frontend/public/college-scrimmages.json").read_text())
    season, pitcher = path.stem.split("-")
    dates = {g["id"]: g["date"] for g in data["games"]}
    raw = [p for p in data["pitches"] if p["pitcher"] == pitcher and dates[p["game"]].startswith(season)]
    report = json.loads(path.read_text())
    values = {k["key"]: k for k in report["kpis"]}
    swings = [p for p in raw if p["call"] in {"StrikeSwinging", "FoulBall", "InPlay"}]
    assert report["player"]["pitches"] == len(raw)
    assert values["whiff_pct"]["denominator"] == len(swings)
    assert values["whiff_pct"]["numerator"] == sum(p["call"] == "StrikeSwinging" for p in raw)
    assert sum(t["count"] for t in report["types"]) == len(raw)
    assert sum(b["pitches"] for b in report["performance"]) == len(raw)
    assert sum(m["pitches"] for m in report["situations"]["matrix"]) == len(raw)
