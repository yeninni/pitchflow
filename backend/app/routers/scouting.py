"""Tunneling and scouting endpoints. The public static files use the same services."""

from collections import Counter
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..models.player import Player
from ..schemas import analysis as contract
from ..schemas.api import NOT_FOUND, Items, League
from ..services import pitch_rows, tunneling
from ..services.scouting import build_report, name
from .analytics import FIELDING_TEAM, Season, Team, items, season_window
from .filters import require_in_league

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
PlayerKey = Annotated[int, Path(gt=0, le=2_147_483_647)]


def pitcher_rows(db, player_id, league, season, *, paths=True):
    player = require_in_league(db, Player, player_id, league, "player")
    rows = pitch_rows.season_rows(db, season_window(league, season) | {"player_id": player_id}, paths=paths)
    if not rows:
        raise HTTPException(404, "이 시즌에 기록된 투구가 없습니다.")
    return player, rows


def report(db, player_id, league, season):
    player, rows = pitcher_rows(db, player_id, league, season)
    everyone = pitch_rows.season_rows(db, season_window(league, season) | {"player_id": None}, paths=False)
    return build_report(rows, everyone, season=season, source=player.source, player={
        "id": player.player_id, "name": player.player_name or f"ID {player.external_id}", "throws": player.throws, "bats": player.bats,
        "league": league})


@router.get("/players/search", response_model=Items[contract.PitcherHit])
def search(season: Season, db: Db, league: League = "KBO", q: Annotated[str, Query(max_length=120)] = "", team: Team = None,
           limit: Annotated[int, Query(ge=1, le=200)] = 50):
    escaped = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return items(db, f"""
        SELECT p.pitcher_id AS player_id,pl.player_name,pl.external_id,COUNT(*) AS pitch_count,
               ARRAY_AGG(DISTINCT {FIELDING_TEAM}) AS teams
        FROM pitches p JOIN games g USING (game_id) JOIN players pl ON pl.player_id=p.pitcher_id
        WHERE g.league=:league AND g.game_date>=:start AND g.game_date<:end
          AND p.description NOT IN ('automatic_ball','automatic_strike')
          AND (CAST(:team AS text) IS NULL OR ({FIELDING_TEAM})=:team)
          AND (pl.player_name ILIKE :like OR pl.external_id=:exact OR :exact='')
        GROUP BY p.pitcher_id,pl.player_name,pl.external_id ORDER BY pitch_count DESC,p.pitcher_id LIMIT :limit
    """, season_window(league, season) | {"like": f"%{escaped}%", "exact": q.strip(), "team": team, "limit": limit})


@router.get("/players/{player_id}/pitch-types", response_model=Items[contract.TypeCount], responses=NOT_FOUND)
def types(player_id: PlayerKey, season: Season, db: Db, league: League = "KBO"):
    _, rows = pitcher_rows(db, player_id, league, season)
    ready = Counter(r["type"] for r in rows if r["arc"])
    return {"items": [{"type": code, "name": name(code), "count": count, "trajectory_count": ready[code]}
                      for code, count in Counter(r["type"] for r in rows).most_common()]}


@router.get("/players/{player_id}/tunneling", response_model=contract.Tunneling, responses=NOT_FOUND)
def tunnel(player_id: PlayerKey, season: Season, db: Db, league: League = "KBO",
           types: Annotated[str, Query(description="쉼표로 구분한 구종 코드 최대 4개. 비우면 전체", max_length=40)] = "",
           depth_m: Annotated[float, Query(gt=0.5, le=15)] = tunneling.DEFAULT_DEPTH_M,
           sample: Annotated[int, Query(ge=1, le=400)] = 400):
    codes = [c for c in types.split(",") if c]
    if len(codes) > 4:
        raise HTTPException(422, "구종은 4개까지 비교할 수 있습니다.")
    _, rows = pitcher_rows(db, player_id, league, season)
    return tunneling.payload(rows, depth_m, name, codes=codes, sample=sample, split_reference=True)


@router.get("/players/{player_id}/scouting-report", response_model=contract.Report, responses=NOT_FOUND)
def scouting(player_id: PlayerKey, season: Season, db: Db, league: League = "KBO"):
    return report(db, player_id, league, season)


@router.get("/players/{player_id}/pitch-location", response_model=contract.Section, responses=NOT_FOUND)
def location(player_id: PlayerKey, season: Season, db: Db, league: League = "KBO"):
    return {"data": report(db, player_id, league, season)["locations"]}


@router.get("/players/{player_id}/situational-stats", response_model=contract.Section, responses=NOT_FOUND)
def situational(player_id: PlayerKey, season: Season, db: Db, league: League = "KBO"):
    return {"data": report(db, player_id, league, season)["situations"]}


@router.get("/players/{player_id}/performance-trend", response_model=contract.Section, responses=NOT_FOUND)
def performance(player_id: PlayerKey, season: Season, db: Db, league: League = "KBO"):
    return {"data": {"buckets": report(db, player_id, league, season)["performance"]}}


