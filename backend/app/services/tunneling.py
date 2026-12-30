"""Pitch tunneling on constant-acceleration paths.

Axes: x lateral (catcher view, right positive), y depth from the back tip of home
plate, z height. Units are metres and seconds; public metrics are cm, km/h and ms.
"""

from collections import Counter
from math import hypot, sqrt
from statistics import median

from .trajectory import FEET_TO_M

DEFAULT_DEPTH_M = 23.8 * FEET_TO_M
GRID_STEPS = 48


def time_at_depth(arc, depth, *, extend=False):
    """Seconds from release to a depth in front of the plate, or None.

    ``extend`` also accepts depths behind the release point and returns a negative time.
    """
    origin, velocity, acceleration = arc["origin"], arc["velocity"], arc["acceleration"]
    distance = origin[1] - depth
    if (distance < -1e-9 and not extend) or velocity[1] >= 0:
        return None
    discriminant = velocity[1] ** 2 - 2 * acceleration[1] * distance
    if discriminant <= 0:
        return None
    time = 2 * distance / (-velocity[1] + sqrt(discriminant))
    return time if extend else max(0.0, time)


def position(arc, time):
    return [o + v * time + 0.5 * a * time * time
            for o, v, a in zip(arc["origin"], arc["velocity"], arc["acceleration"], strict=True)]


def at_depth(arc, depth, *, extend=False):
    time = time_at_depth(arc, depth, extend=extend)
    if time is None:
        return None
    x, _, z = position(arc, time)
    return {"x": x, "z": z, "t": time}


def representative(arcs, plane, steps=GRID_STEPS):
    """Median lateral position, height and time on shared depths. Not a real pitch.

    Paths start at the median release depth. Pitches released slightly closer are
    extended backwards so that every depth uses the same sample.
    """
    if not arcs:
        return None
    start = median(arc["origin"][1] for arc in arcs)
    points = []
    for i in range(steps + 1):
        depth = start + (plane - start) * i / steps
        states = [state for arc in arcs if (state := at_depth(arc, depth, extend=True))]
        points.append({"y": depth, "x": median(s["x"] for s in states),
                       "z": median(s["z"] for s in states), "t": median(s["t"] for s in states)})
    first = points[0]["t"]
    for point in points:
        point["t"] -= first
    return {"sample_count": len(arcs), "start_depth_m": start, "points": points}


def path_at(path, depth):
    """Interpolate a representative path by depth."""
    points = path["points"]
    if depth > points[0]["y"] + 1e-9 or depth < points[-1]["y"] - 1e-9:
        return None
    for before, after in zip(points, points[1:]):
        if after["y"] <= depth + 1e-12:
            share = (before["y"] - depth) / (before["y"] - after["y"])
            return {key: before[key] + share * (after[key] - before[key]) for key in ("x", "z", "t")}
    return {key: points[-1][key] for key in ("x", "z", "t")}


def gap_cm(a, b):
    return None if a is None or b is None else 100 * hypot(a["x"] - b["x"], a["z"] - b["z"])


def compare(first, second, plane, depth=DEFAULT_DEPTH_M, *, lookup=at_depth, starts=None):
    """Distances between two paths at release, the reference depth and the plate."""
    if starts is None:
        starts = [{"x": item["origin"][0], "z": item["origin"][2]} for item in (first, second)]
    tunnel = gap_cm(lookup(first, depth), lookup(second, depth))
    plates = [lookup(item, plane) for item in (first, second)]
    plate = gap_cm(*plates)
    return {
        "release_distance_cm": gap_cm(*starts),
        "tunnel_distance_cm": tunnel,
        "plate_distance_cm": plate,
        "separation_cm": None if tunnel is None or plate is None else plate - tunnel,
        "flight_time_difference_ms": None if None in plates else 1000 * (plates[1]["t"] - plates[0]["t"]),
    }


def compare_paths(first, second, plane, depth=DEFAULT_DEPTH_M):
    starts = [{key: item["points"][0][key] for key in ("x", "z")} for item in (first, second)]
    return compare(first, second, plane, depth, lookup=path_at, starts=starts)


PITCH_KEYS = ("id", "date", "game", "opponent", "team", "inning", "balls", "strikes", "ordinal", "outcome", "event", "batter",
              "batter_side", "velocity", "arc", "plate", "release", "type")


def payload(rows, depth, name, *, codes=(), sample=400, split_reference=False):
    """Pitches, representative paths and pairs. Mixed measurement references are never merged."""
    ready = [r for r in rows if r["arc"]]
    if not ready:
        return {"depth_m": depth, "plane_m": None, "groups": [], "pairs": [], "excluded": len(rows), "reason": "재구성 가능한 운동 벡터가 없습니다."}

    def frame(r):
        return round(r["arc"]["plane"], 4), round(r["arc"]["origin"][1], 1) if split_reference else None

    chosen = Counter(map(frame, ready)).most_common(1)[0][0]
    ready = [r for r in ready if frame(r) == chosen]
    plane = ready[0]["arc"]["plane"]
    groups = []
    for code, count in Counter(r["type"] for r in ready).most_common():
        if codes and code not in codes:
            continue
        pitches = [r for r in ready if r["type"] == code]
        speeds = [r["velocity"] for r in pitches if r["velocity"] is not None]
        groups.append({"type": code, "name": name(code), "count": count,
                       "avg_velocity": sum(speeds) / len(speeds) if speeds else None,
                       "representative": representative([r["arc"] for r in pitches], plane),
                       "pitches": [{k: r[k] for k in PITCH_KEYS} for r in pitches[:: max(1, -(-count // sample))]]})
    pairs = [{"first": a["type"], "second": b["type"],
              "velocity_difference_kmh": None if None in (a["avg_velocity"], b["avg_velocity"]) else b["avg_velocity"] - a["avg_velocity"],
              **compare_paths(a["representative"], b["representative"], plane, depth)}
             for i, a in enumerate(groups) for b in groups[i + 1:]]
    return {"depth_m": depth, "plane_m": plane, "groups": groups, "pairs": pairs, "excluded": len(rows) - len(ready), "reason": None}
