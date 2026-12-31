"""Read stored quality audits. Audits are produced by ``python -m etl.quality``."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import analysis as contract
from ..schemas.api import NOT_FOUND, Items, League, Page
from ..services import quality_catalog as catalog
from .analytics import items
from .filters import page

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]


def latest(db, league):
    row = db.execute(text("SELECT * FROM data_quality_audits WHERE league=:league ORDER BY audit_id DESC LIMIT 1"), {"league": league}).mappings().one_or_none()
    if row is None:
        raise HTTPException(404, "품질 검증 실행 기록이 없습니다.")
    return row


def results_of(db, audit):
    stored = {r["rule_id"]: r for r in items(db, "SELECT rule_id,checked_count,failed_count FROM data_quality_results WHERE audit_id=:id", {"id": audit["audit_id"]})["items"]}
    return [catalog.result(rule, stored[rule]["checked_count"], stored[rule]["failed_count"], audit["ended_at"].isoformat())
            for rule in catalog.BY_ID if rule in stored]


@router.get("/quality/overview", response_model=contract.QualityOverview, responses=NOT_FOUND)
def overview(db: Db, league: League = "KBO"):
    audit = latest(db, league)
    return {"league": league, "executed_at": audit["ended_at"].isoformat(), **audit["metrics"], **catalog.score(results_of(db, audit))}


@router.get("/quality/rules", response_model=Items[contract.QualityRule])
def rules():
    return {"items": catalog.RULES}


@router.get("/quality/results", response_model=Items[contract.QualityResult], responses=NOT_FOUND)
def results(db: Db, league: League = "KBO", dimension: Literal["completeness", "uniqueness", "validity", "consistency", "freshness"] | None = None,
            status: Literal["pass", "warn", "fail", "not_applicable"] | None = None):
    rows = results_of(db, latest(db, league))
    return {"items": [r for r in rows if (not dimension or r["dimension"] == dimension) and (not status or r["status"] == status)]}


@router.get("/quality/issues", response_model=Page[contract.QualityIssue], responses=NOT_FOUND)
def issues(db: Db, pagination: Annotated[dict, Depends(page)], league: League = "KBO", rule_id: Annotated[str | None, Query(max_length=8)] = None):
    return items(db, """
        SELECT rule_id,game_date::text,record_key FROM data_quality_issues
        WHERE audit_id=:id AND (CAST(:rule AS text) IS NULL OR rule_id=:rule) ORDER BY issue_id LIMIT :limit OFFSET :offset
    """, pagination | {"id": latest(db, league)["audit_id"], "rule": rule_id}) | pagination


@router.get("/quality/pipeline", response_model=Items[contract.PipelineStage])
def pipeline(db: Db, league: League = "KBO"):
    """Latest recorded run per stage. A stage without a record stays unrecorded."""
    stored = {r["stage"]: r for r in items(db, """
        SELECT DISTINCT ON (s.stage) s.*,r.requested_date,r.error_message FROM etl_stage_runs s JOIN etl_runs r USING (run_id)
        WHERE r.league=:league ORDER BY s.stage,s.ended_at DESC
    """, {"league": league})["items"]}
    stages = catalog.blank_pipeline()
    for stage in stages:
        if row := stored.get(stage["stage"]):
            stage.update(status=row["status"], started_at=row["started_at"].isoformat(), ended_at=row["ended_at"].isoformat(),
                         duration_seconds=(row["ended_at"] - row["started_at"]).total_seconds(), input_count=row["input_count"],
                         output_count=row["output_count"], error=row["error_message"] if row["status"] == "failed" else None,
                         detail=f"실행 {row['run_id']} · 대상일 {row['requested_date']}")
    return {"items": stages}


@router.get("/quality/history", response_model=Items[contract.QualityHistory])
def history(db: Db, league: League = "KBO", limit: Annotated[int, Query(ge=1, le=200)] = 50):
    audits = items(db, "SELECT audit_id,ended_at FROM data_quality_audits WHERE league=:league ORDER BY audit_id DESC LIMIT :limit",
                   {"league": league, "limit": limit})["items"]
    output = []
    for audit in reversed(audits):
        rows = results_of(db, audit)
        output.append({"executed_at": audit["ended_at"].isoformat(), "checked": sum(r["checked"] for r in rows),
                       "failed": sum(r["failed"] for r in rows), "overall": catalog.score(rows)["overall"]})
    return {"items": output}
