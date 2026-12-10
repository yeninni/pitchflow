"""Reconstruct a bounded constant-acceleration path for the verified KBO artifact."""

from math import hypot, isfinite, sqrt

FEET_TO_M = 0.3048
KBO_SCHEMA = "v0-e2cd82b06490"
MODEL = "kbo-constant-acceleration-v1"
REFERENCE_TEXT = "트래킹 파라미터 기반 재구성 궤적 (실제 연속 측정 영상 아님)"
REFERENCE_DISTANCES = (50 * FEET_TO_M, 55 * FEET_TO_M)
SAMPLES = 41


def flight_time(y, vy, ay, plane):
    """First crossing toward the plate. Rationalized root also handles ay=0."""
    distance = y - plane
    discriminant = vy * vy - 2 * ay * distance
    if distance <= 0 or vy >= 0 or discriminant <= 0:
        return None
    time = 2 * distance / (-vy + sqrt(discriminant))
    return time if 0.20 <= time <= 0.95 else None


def reconstruct(row):
    if row["source"] != "kbo-playbyplay" or row["source_schema_version"] != KBO_SCHEMA:
        return {"status": "unavailable", "reason": "재구성 기준이 검증된 벡터를 제공하지 않는 출처입니다."}
    columns = ("release_x_cm", "release_y_cm", "release_z_cm", "vx_mps", "vy_mps", "vz_mps",
               "ax_mps2", "ay_mps2", "az_mps2", "plate_x_cm")
    if any(row[col] is None or not isfinite(float(row[col])) for col in columns):
        return {"status": "unavailable", "reason": "벡터 또는 교차점 검증용 가로 위치가 누락됐습니다."}

    x, y, z = (float(row[c]) / 100 for c in columns[:3])
    vx, vy, vz, ax, ay, az = (float(row[c]) for c in columns[3:9])
    if not any(abs(y - observed) <= 0.002 for observed in REFERENCE_DISTANCES):
        return {"status": "unavailable", "reason": "검증 범위의 시작 기준면을 벗어난 투구입니다."}
    front = row["game_date"].year == 2023
    plane = (17 / 12 if front else 17 / 24) * FEET_TO_M
    duration = flight_time(y, vy, ay, plane)
    if duration is None or az > 0:
        return {"status": "unavailable", "reason": "플레이트 방향의 물리 검증을 통과하지 못했습니다."}

    def point(t):
        return {
            "time_s": t,
            "x_m": x + vx * t + 0.5 * ax * t * t,
            "y_m": y + vy * t + 0.5 * ay * t * t,
            "z_m": z + vz * t + 0.5 * az * t * t,
            "speed_mps": hypot(vx + ax * t, vy + ay * t, vz + az * t),
        }

    crossing = point(duration)
    observed_x = float(row["plate_x_cm"]) / 100
    residual = abs(crossing["x_m"] - observed_x)
    if residual > 0.01:
        return {"status": "unavailable", "reason": "원본 가로 교차점과의 오차가 1cm를 초과합니다."}
    stored_z = row.get("plate_z_cm")
    return {
        "status": "ready",
        "label": REFERENCE_TEXT,
        "model_version": MODEL,
        "duration_s": duration,
        "plane": "front" if front else "middle",
        "plane_y_m": plane,
        "origin_m": [x, y, z],
        "velocity_mps": [vx, vy, vz],
        "acceleration_mps2": [ax, ay, az],
        "observed_plate_x_m": observed_x,
        "source_plate_z_m": float(stored_z) / 100 if stored_z is not None else None,
        "source_plate_z_plane": "middle",
        "x_residual_m": residual,
        "points": [point(duration * i / (SAMPLES - 1)) for i in range(SAMPLES)],
    }
