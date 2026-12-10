"""Shared query parameters for date and pagination filters."""

from datetime import date

from fastapi import HTTPException, Query
from fastapi.exceptions import RequestValidationError

DATES_SQL = """
    (CAST(:start AS date) IS NULL OR g.game_date >= :start)
    AND (CAST(:end AS date) IS NULL OR g.game_date <= :end)
"""


def dates(start: date | None = None, end: date | None = None) -> dict:
    if start is not None and end is not None and start > end:
        reject_end("start must be on or before end")
    return {"start": start, "end": end}


def reject_end(message: str) -> None:
    raise RequestValidationError([{"loc": ["query", "end"], "msg": message, "type": "value_error"}])


def page(limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)) -> dict:
    return {"limit": limit, "offset": offset}


def require_in_league(db, model, key: int, league: str, name: str):
    row = db.get(model, key)
    if row is None or row.league != league:
        raise HTTPException(404, f"{name} not found")
    return row
