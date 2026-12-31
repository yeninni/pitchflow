"""Induced movement over the last 40 ft before the plate, from an acceleration vector."""

from .trajectory import FEET_TO_M
from .tunneling import time_at_depth

GRAVITY = 9.80665
WINDOW_M = 40 * FEET_TO_M


def induced_cm(arc, plane):
    """Source acceleration includes gravity, so it is added back to the vertical axis."""
    start, end = time_at_depth(arc, plane + WINDOW_M), time_at_depth(arc, plane)
    if start is None or end is None:
        return None
    share = 50 * (end - start) ** 2
    return share * arc["acceleration"][0], share * (arc["acceleration"][2] + GRAVITY)
