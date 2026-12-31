"""Rule catalogue and scoring shared by the audit job, API and static export."""

DIMENSIONS = {"completeness": "완전성", "uniqueness": "유일성", "validity": "유효성", "consistency": "일관성", "freshness": "최신성"}
WEIGHTS = {"completeness": 30, "uniqueness": 20, "validity": 25, "consistency": 20, "freshness": 5}
METHOD = ("규칙별 품질률 = (검사 − 실패) ÷ 검사 × 100. 영역 점수는 같은 영역의 검사 수와 실패 수를 합산해 계산합니다. "
          "종합 점수는 완전성 30, 유일성 20, 유효성 25, 일관성 20, 최신성 5의 가중 평균이며 검사 대상이 없는 영역은 빼고 가중치를 다시 나눕니다.")

_RULES = (
    ("C01", "completeness", "구종 누락", "pitches.pitch_type", "warning", "원천의 구종 분류가 비어 있음", "결측으로 보존하고 구종별 분석에서 미분류로 집계"),
    ("C02", "completeness", "구속 누락", "tracking_data.velocity_kmh", "warning", "계측 장비가 구속을 남기지 않은 투구", "평균과 최고 구속 계산에서 제외"),
    ("C03", "completeness", "플레이트 좌표 누락", "tracking_data.plate_x_cm, plate_z_cm", "warning", "트래킹이 플레이트 통과 전에 끊김", "존 투구율과 위치 분석의 분모에서 제외"),
    ("C04", "completeness", "릴리스 좌표 누락", "tracking_data.release_x_cm, release_z_cm", "warning", "릴리스 시점의 계측이 없음", "릴리스 분석에서 제외"),
    ("C05", "completeness", "운동 벡터 누락", "tracking_data.v*, a*", "warning", "위치, 속도, 가속도 9개 값 중 하나 이상이 없음", "3D 리플레이와 터널링에서 제외"),
    ("C06", "completeness", "볼카운트 누락", "pitch_context.balls, strikes", "warning", "투구 전 카운트가 적재되지 않음", "카운트별 분석에서 제외"),
    ("U01", "uniqueness", "투구 키 중복", "pitches(game_id, at_bat_number, pitch_number)", "error", "같은 투구가 두 번 이상 적재됨", "복합 고유 제약으로 차단하고 재처리는 갱신으로 처리"),
    ("U02", "uniqueness", "원천 레코드 중복", "pitches.source_record_id", "error", "원천 식별자가 겹침", "원천별 고유 제약으로 차단"),
    ("V01", "validity", "구속 범위", "tracking_data.velocity_kmh", "warning", "95~180km/h를 벗어난 값", "값을 고치지 않고 검토 대상으로 표시"),
    ("V02", "validity", "좌표 범위", "tracking_data 위치 좌표", "warning", "품질 기준 범위를 벗어난 릴리스 또는 플레이트 좌표", "값을 고치지 않고 검토 대상으로 표시"),
    ("V03", "validity", "볼카운트 범위", "pitch_context.balls, strikes", "error", "볼 0~3, 스트라이크 0~2를 벗어난 값", "해당 레코드 격리"),
    ("V04", "validity", "궤적 교차점 오차", "tracking_data 운동 벡터", "warning", "재구성 궤적과 기록된 가로 위치가 1cm 넘게 다르거나 플레이트에 도달하지 않음", "3D 리플레이와 터널링에서 제외"),
    ("K01", "consistency", "투구와 트래킹 연결", "pitches → tracking_data", "error", "투구 행에 대응하는 트래킹 행이 없음", "해당 날짜를 다시 적재"),
    ("K02", "consistency", "타석 내 투구 순번", "pitches.pitch_number", "warning", "타석 안에서 투구 번호가 1부터 이어지지 않음", "원천의 누락 투구인지 확인"),
    ("K03", "consistency", "원천과 적재 건수", "etl_runs.accepted_count ↔ pitches", "error", "마지막 성공 실행의 승인 건수와 저장된 행 수가 다름", "해당 날짜를 다시 적재하고 대사"),
    ("K04", "consistency", "볼카운트 진행", "pitch_context.balls, strikes", "warning", "같은 타석에서 카운트가 줄어듦", "원천 기록 순서 확인"),
    ("F01", "freshness", "경기일별 실행 기록", "etl_runs.requested_date", "warning", "투구가 있는 날짜에 성공한 ETL 실행 기록이 없음", "실행 이력 확인 후 재실행"),
    ("F02", "freshness", "마지막 실행 시점", "etl_runs.ended_at", "warning", "마지막 성공 실행이 최신 경기일보다 이전", "최신 날짜 수집 실행"),
)
RULES = [dict(zip(("rule_id", "dimension", "name", "target", "severity", "cause", "action"), r, strict=True)) for r in _RULES]
BY_ID = {r["rule_id"]: r for r in RULES}
STAGES = (("source", "원천"), ("extract", "추출"), ("raw_storage", "원본 보관"), ("transform", "변환"), ("validation", "검증"),
          ("postgresql", "PostgreSQL 적재"), ("export", "API 및 정적 내보내기"), ("dashboard", "대시보드"))


def rate(checked, failed):
    return round(100 * (checked - failed) / checked, 4) if checked else None


def result(rule_id, checked, failed, executed_at):
    rule = BY_ID[rule_id]
    status = "not_applicable" if not checked else "pass" if not failed else "fail" if rule["severity"] == "error" else "warn"
    return rule | {"checked": int(checked), "failed": int(failed), "status": status, "executed_at": executed_at,
                   "failure_pct": round(100 * failed / checked, 4) if checked else None}


def score(results):
    dimensions = {}
    for key in DIMENSIONS:
        group = [r for r in results if r["dimension"] == key]
        dimensions[key] = rate(sum(r["checked"] for r in group), sum(r["failed"] for r in group))
    known = {k: v for k, v in dimensions.items() if v is not None}
    total = sum(WEIGHTS[k] for k in known)
    return {"dimensions": dimensions, "overall": round(sum(v * WEIGHTS[k] for k, v in known.items()) / total, 2) if total else None,
            "method": METHOD}


def blank_pipeline():
    return [{"stage": key, "label": label, "status": "unrecorded", "started_at": None, "ended_at": None, "duration_seconds": None,
             "input_count": None, "output_count": None, "detail": "기록 없음", "error": None} for key, label in STAGES]
