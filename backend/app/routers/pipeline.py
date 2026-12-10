"""Read-only pipeline and quality history."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import api as contract
from ..models.etl_run import EtlRun
from .filters import dates, page, require_in_league

router = APIRouter()
RunId = Annotated[int, Path(gt=0, le=2_147_483_647)]


def run_result(row: EtlRun) -> dict:
    return {
        "run_id": row.run_id,
        "league": row.league,
        "source": row.source,
        "non_pitch_count": row.non_pitch_count,
        "requested_date": row.requested_date,
        "started_at": row.started_at,
        "ended_at": row.ended_at,
        "duration_seconds": ((row.ended_at - row.started_at).total_seconds()
                             if row.started_at and row.ended_at else None),
        "status": row.status,
        "fetched_count": row.fetched_count,
        "accepted_count": row.accepted_count,
        "rejected_count": row.rejected_count,
        "duplicate_count": row.duplicate_count,
        "inserted_count": row.inserted_count,
        "updated_count": row.updated_count,
        "schema_version": row.schema_version,
        "source_sha256": row.source_sha256,
    }


@router.get("/pipeline/runs", response_model=contract.Page[contract.Run])
def list_runs(
    window: Annotated[dict, Depends(dates)],
    pagination: Annotated[dict, Depends(page)],
    db: Annotated[Session, Depends(get_db)],
    status: Annotated[str | None, Query(pattern="^(running|success|empty|failed)$")] = None,
    league: contract.League = "MLB",
) -> dict:
    stmt = select(EtlRun).where(EtlRun.league == league)
    if window["start"] is not None:
        stmt = stmt.where(EtlRun.requested_date >= window["start"])
    if window["end"] is not None:
        stmt = stmt.where(EtlRun.requested_date <= window["end"])
    if status is not None:
        stmt = stmt.where(EtlRun.status == status)
    stmt = stmt.order_by(EtlRun.run_id.desc()).limit(pagination["limit"]).offset(pagination["offset"])
    return {"items": [run_result(row) for row in db.scalars(stmt)], **pagination}


@router.get("/pipeline/runs/{run_id}", response_model=contract.Run, responses=contract.NOT_FOUND)
def get_run(run_id: RunId, db: Annotated[Session, Depends(get_db)], league: contract.League = "MLB") -> dict:
    return run_result(require_in_league(db, EtlRun, run_id, league, "run"))


@router.get("/pipeline/runs/{run_id}/quality", response_model=contract.Items[contract.QualityCheck], responses=contract.NOT_FOUND)
def quality(run_id: RunId, db: Annotated[Session, Depends(get_db)], league: contract.League = "MLB") -> dict:
    require_in_league(db, EtlRun, run_id, league, "run")
    rows = db.execute(text("""
        SELECT rule_name, severity, evaluated_count, failed_count, status
        FROM quality_checks WHERE run_id = :run_id ORDER BY rule_name, check_id
    """), {"run_id": run_id}).mappings()
    return {"items": [dict(row) for row in rows]}


@router.get("/pipeline/runs/{run_id}/rejected", response_model=contract.Page[contract.Rejection], responses=contract.NOT_FOUND)
def rejected(
    run_id: RunId,
    pagination: Annotated[dict, Depends(page)],
    db: Annotated[Session, Depends(get_db)],
    league: contract.League = "MLB",
) -> dict:
    require_in_league(db, EtlRun, run_id, league, "run")
    rows = db.execute(text("""
        SELECT reject_id, source_key, rule_name FROM rejected_records
        WHERE run_id = :run_id ORDER BY reject_id LIMIT :limit OFFSET :offset
    """), pagination | {"run_id": run_id}).mappings()
    return {"items": [dict(row) for row in rows], **pagination}
