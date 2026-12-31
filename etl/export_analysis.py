"""Generate the public analysis files from licensed or aggregate inputs only.

The college TrackMan file is CC BY 4.0, so pitch-level output is published. KBO and
MLB quality files contain recorded aggregate counts and no pitch rows.
"""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import shutil

from backend.app.services import pitch_rows, quality_catalog as catalog, tunneling
from backend.app.services.scouting import build_report, name
from etl.quality import audit_rows, trackman_records

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "TrackMan V3 대학 연습 경기 (Nathan David Pifer, CC BY 4.0)"


def rounded(value, digits=5):
    if isinstance(value, float):
        return round(value, digits)
    if isinstance(value, dict):
        return {k: rounded(v, digits) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [rounded(v, digits) for v in value]
    return value


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rounded(value), ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")


def recorded_quality(league, summary, evidence, profile):
    """Only rules whose counts exist in dated project records are filled in."""
    seasons = [s for s in summary["seasons"] if s["league"] == league]
    proof = next(r for r in evidence["reconciliation"] if r["league"] == league)
    total = lambda key: sum(s[key] for s in seasons)  # noqa: E731
    pitches, when = total("pitches"), summary["captured_at"]
    counts = {"C02": (pitches, pitches - total("velocity_samples")), "C03": (pitches, pitches - total("plate_samples")),
              "U01": (proof["db_pitches"], proof["duplicates"]), "K01": (proof["db_pitches"], proof["missing_tracking_rows"])}
    loaded_source = None
    if league == "KBO":
        loaded_source = sum(p["pitch_rows"] for p in profile.values())
        counts |= {"C05": (pitches, pitches - total("vector_samples")), "K03": (loaded_source, abs(loaded_source - proof["db_pitches"]))}
    runs = [r for r in summary["runs"] if r["league"] == league]
    results = [catalog.result(rule, *value, when) for rule, value in counts.items()]
    results.sort(key=lambda r: list(catalog.BY_ID).index(r["rule_id"]))
    pipeline = catalog.blank_pipeline()
    for stage in pipeline:
        if stage["stage"] == "postgresql":
            good, bad = (sum(r["runs"] for r in runs if (r["status"] == "failed") == failed) for failed in (False, True))
            stage.update(status="failed" if bad and not good else "recorded", output_count=sum(r["inserted"] for r in runs),
                         detail=f"성공 {good}회, 실패 {bad}회 · {when[:10]} 집계. 단계별 시작과 종료 시각은 기록 없음")
        if stage["stage"] == "source" and loaded_source:
            stage.update(status="recorded", output_count=loaded_source, detail="고정 리비전 원본 프로파일의 투구 행 수")
    return {
        "league": league, "scope": "recorded", "executed_at": when,
        "note": "운영 DB를 조회해 남긴 집계 기록입니다. 상세 투구와 규칙별 실패 행은 공개하지 않습니다.",
        "totals": {"games": proof["games"], "pitches": proof["db_pitches"], "loaded": proof["db_pitches"], "source": loaded_source,
                   "pitchers": None, "players": None, "reconstructable": None, "reconstructable_pct": None, "vectors": total("vector_samples") or None,
                   "last_run": when},
        "seasons": [{"label": s["season"], "pitches": s["pitches"], "games": s["games"]} for s in seasons], "months": [], "teams": [],
        "missing": [{"column": c, "label": label, "missing": pitches - total(k), "rate": 100 * (pitches - total(k)) / pitches}
                    for c, label, k in (("velocity_kmh", "구속", "velocity_samples"), ("plate_x_cm", "플레이트 좌표", "plate_samples"),
                                        *((("vx_mps", "운동 벡터", "vector_samples"),) if league == "KBO" else ()))],
        "anomalies": {"rules": [], "games": []}, "results": results, "issues": [], "pipeline": pipeline,
        "history": [{"executed_at": when, "checked": sum(r["checked"] for r in results), "failed": sum(r["failed"] for r in results),
                     "overall": catalog.score(results)["overall"]}], **catalog.score(results)}


def export(source, summary, evidence, profile, destination):
    clock = lambda: datetime.now(timezone.utc)  # noqa: E731
    stages = {s["stage"]: s for s in catalog.blank_pipeline()}

    def timed(stage, work, incoming, detail):
        started = clock()
        value, count = work()
        ended = clock()
        stages[stage].update(status="success", started_at=started.isoformat(), ended_at=ended.isoformat(), input_count=incoming,
                             duration_seconds=round((ended - started).total_seconds(), 3), output_count=count, detail=detail)
        return value

    def read():
        value = json.loads(source.read_text(encoding="utf-8"))
        return value, len(value["pitches"])

    data = timed("extract", read, None, "저장된 공개 이벤트 파일 읽기")
    pinned = data["quality"]["rows"]
    stages["source"].update(status="recorded", output_count=pinned, detail=f"Mendeley revision {data['source']['revision']} · SHA-256 {data['source']['sha256'][:12]}…")
    dates = {g["id"]: g["date"] for g in data["games"]}

    def normalize():
        value = [pitch_rows.from_trackman(p, dates[p["game"]], data["plane_m"]) for p in data["pitches"]]
        return value, len(value)

    rows = timed("transform", normalize, pinned, "분석 행으로 표준화")

    def validate():
        value = audit_rows(trackman_records(data), source_count=pinned, executed_at=clock().isoformat())
        return value, len(rows)

    results, issues, metrics = timed("validation", validate, len(rows), "규칙 카탈로그 실행")
    stages["raw_storage"]["detail"] = "이번 실행은 보관된 공개 파일에서 시작함"
    stages["postgresql"]["detail"] = "대학 공개 자료는 PostgreSQL에 적재하지 않음"
    hands = {p["pitcher"]: {"Right": "R", "Left": "L"}.get(p["hand"]) for p in data["pitches"] if p["hand"] in {"Right", "Left"}}

    if destination.exists():
        shutil.rmtree(destination)

    def publish():
        index = []
        for season in sorted({r["date"][:4] for r in rows}, reverse=True):
            everyone = [r for r in rows if r["date"].startswith(season)]
            for pitcher in sorted({r["pitcher"] for r in everyone}):
                own = [r for r in everyone if r["pitcher"] == pitcher]
                player = {"id": pitcher, "name": f"ID {pitcher}", "throws": hands.get(pitcher), "bats": None, "league": "COLLEGE"}
                write(destination / "reports" / f"{season}-{pitcher}.json", build_report(own, everyone, player=player, season=season, source=SOURCE))
                write(destination / "tunneling" / f"{season}-{pitcher}.json", tunneling.payload(own, tunneling.DEFAULT_DEPTH_M, name))
                index.append({"player_id": pitcher, "player_name": player["name"], "season": season, "teams": sorted({r["team"] for r in own}),
                              "throws": player["throws"], "pitch_count": len(own), "trajectory_count": sum(r["arc"] is not None for r in own),
                              "types": sorted({r["type"] for r in own})})
        write(destination / "players" / "index.json", {"items": index})
        return index, len(index)

    index = timed("export", publish, len(rows), "선수별 보고서와 터널링 정적 파일")
    executed = results[0]["executed_at"]
    write(destination / "quality" / "COLLEGE.json", {
        "league": "COLLEGE", "scope": "audited", "executed_at": executed, "note": "공개 파일 전체에 규칙을 실행한 결과입니다.", **metrics,
        "results": results, "issues": issues, "pipeline": list(stages.values()),
        "history": [{"executed_at": executed, "checked": sum(r["checked"] for r in results), "failed": sum(r["failed"] for r in results),
                     "overall": catalog.score(results)["overall"]}], **catalog.score(results)})
    for league in ("KBO", "MLB"):
        write(destination / "quality" / f"{league}.json", recorded_quality(league, summary, evidence, profile))
    write(destination / "manifest.json", {
        "version": 1, "generated_at": clock().isoformat(), "source": data["source"] | {"label": SOURCE}, "seasons": sorted({i["season"] for i in index}, reverse=True),
        "pitches": len(rows), "pitchers": len({i["player_id"] for i in index}), "files": {"reports": len(index), "tunneling": len(index), "quality": 3}})
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    public = ROOT / "frontend/public"
    parser.add_argument("--summary", type=Path, default=ROOT / "docs/recorded_summary.json", help="approved aggregate written by etl.export_public_summary")
    parser.add_argument("--destination", type=Path, default=public / "data")
    args = parser.parse_args()
    load = lambda path: json.loads(path.read_text(encoding="utf-8"))  # noqa: E731
    results = export(public / "college-scrimmages.json", load(args.summary), load(public / "portfolio-evidence.json"), load(ROOT / "docs/kbo_profile.json"), args.destination)
    for r in results:
        print(r["rule_id"], r["name"], r["checked"], r["failed"], r["status"])


if __name__ == "__main__":
    main()
