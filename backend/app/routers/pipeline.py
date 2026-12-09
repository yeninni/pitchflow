"""ETL 실행 이력과 품질 결과."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.etl_run import EtlRun

router = APIRouter()


@router.get("/pipeline/runs")
def list_runs(
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict:
    stmt = select(EtlRun).order_by(EtlRun.started_at.desc()).limit(limit)
    rows = db.scalars(stmt).all()
    return {
        "items": [
            {
                "run_id": r.run_id,
                "requested_date": r.requested_date.isoformat() if r.requested_date else None,
                "status": r.status,
                "fetched_count": r.fetched_count,
                "accepted_count": r.accepted_count,
                "rejected_count": r.rejected_count,
                "inserted_count": r.inserted_count,
                "updated_count": r.updated_count,
            }
            for r in rows
        ]
    }


@router.get("/pipeline/runs/{run_id}")
def get_run(run_id: int, db: Session = Depends(get_db)) -> dict:
    row = db.get(EtlRun, run_id)
    if row is None:
        raise HTTPException(status_code=404, detail="run not found")
    return {
        "run_id": row.run_id,
        "requested_date": row.requested_date.isoformat() if row.requested_date else None,
        "status": row.status,
        "error_message": row.error_message,
    }
