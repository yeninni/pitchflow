"""서비스·DB 상태."""

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import api as contract

router = APIRouter()


@router.get("/health", response_model=contract.Health)
def health(db: Session = Depends(get_db)) -> dict:
    db_ok = True
    detail = "ok"
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001
        db_ok = False
        detail = type(exc).__name__

    return {
        "status": "ok" if db_ok else "degraded",
        "database": {"connected": db_ok, "detail": detail},
    }
