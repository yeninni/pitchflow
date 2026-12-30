from math import sqrt

import pytest

from backend.app.services import tunneling
from backend.app.services.movement import GRAVITY, induced_cm
from backend.app.services.trajectory import FEET_TO_M

PLANE = 17 / 12 * FEET_TO_M


def arc(x=0.0, z=1.8, vx=0.0, vy=-40.0, vz=0.0, ax=0.0, ay=0.0, az=0.0, y=16.0):
    return {"origin": [x, y, z], "velocity": [vx, vy, vz], "acceleration": [ax, ay, az]}


def test_depth_time_solves_the_quadratic():
    path = arc(ay=8.0)
    time = tunneling.time_at_depth(path, 6.0)
    assert 16 - 40 * time + 4 * time ** 2 == pytest.approx(6.0)
    assert time == pytest.approx((40 - sqrt(1600 - 160)) / 8)


@pytest.mark.parametrize("path", [arc(vy=5.0), arc(ay=200.0)])
def test_unreachable_plate_returns_none(path):
    assert tunneling.time_at_depth(path, PLANE) is None


def test_default_reference_is_23_8_feet():
    assert tunneling.DEFAULT_DEPTH_M == pytest.approx(7.25424)


def test_hand_checked_pair():
    # Same release. The second pitch moves sideways at 2 m/s and 40 m/s forward.
    result = tunneling.compare(arc(), arc(vx=2.0), 0.4, 8.4)
    assert result["release_distance_cm"] == 0
    assert result["tunnel_distance_cm"] == pytest.approx(100 * 2 * 7.6 / 40)
    assert result["plate_distance_cm"] == pytest.approx(100 * 2 * 15.6 / 40)
    assert result["separation_cm"] == pytest.approx(100 * 2 * 8 / 40)
    assert result["flight_time_difference_ms"] == pytest.approx(0)


def test_flight_time_is_measured_from_each_release():
    result = tunneling.compare(arc(), arc(vy=-32.0), 0.0, 8.0)
    assert result["flight_time_difference_ms"] == pytest.approx(1000 * (16 / 32 - 16 / 40))


def test_representative_is_a_median_and_ignores_one_outlier():
    path = tunneling.representative([arc(x=0.0), arc(x=0.1), arc(x=5.0)], PLANE)
    assert path["sample_count"] == 3
    assert {round(p["x"], 6) for p in path["points"]} == {0.1}
    assert path["points"][0]["t"] == 0
    assert path["points"][-1]["y"] == pytest.approx(PLANE)


def test_representative_flight_time_uses_median_release_depth():
    path = tunneling.representative([arc(y=16.0), arc(y=16.4), arc(y=16.8)], 0.0)
    assert path["points"][-1]["t"] == pytest.approx(16.4 / 40)


def test_interpolated_path_matches_single_pitch():
    pitch = arc(vx=1.5, az=-9.0, ay=7.0)
    path = tunneling.representative([pitch], PLANE)
    actual, stored = tunneling.at_depth(pitch, 7.25), tunneling.path_at(path, 7.25)
    assert stored["x"] == pytest.approx(actual["x"], abs=1e-4)
    assert stored["z"] == pytest.approx(actual["z"], abs=1e-3)


def test_gravity_is_already_in_the_source_acceleration():
    # A ball that only falls by gravity has no induced movement.
    assert induced_cm(arc(az=-GRAVITY), PLANE) == pytest.approx((0, 0))
    assert induced_cm(arc(az=0.0), PLANE)[1] > 0


def test_payload_keeps_measurement_references_apart():
    rows = [{"id": i, "type": "FF", "velocity": 140.0, "arc": arc(y=y) | {"plane": PLANE}} | dict.fromkeys(
        set(tunneling.PITCH_KEYS) - {"id", "type", "velocity", "arc"}) for i, y in enumerate((15.24, 15.24, 16.764))]
    result = tunneling.payload(rows, tunneling.DEFAULT_DEPTH_M, str, split_reference=True)
    assert result["groups"][0]["count"] == 2
    assert result["excluded"] == 1


def test_payload_without_vectors_explains_why():
    assert tunneling.payload([{"arc": None}], 7.0, str)["reason"]
