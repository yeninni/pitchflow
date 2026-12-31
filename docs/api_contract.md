# 읽기 전용 API 계약

기본 경로는 `/api/v1`입니다. OpenAPI 3.1 계약은 [contracts/openapi.json](../contracts/openapi.json)에 고정했습니다. 로컬 서버는 `/docs`와 `/openapi.json`을 제공합니다.

| 화면 | 시작 요청 | 추가 요청 |
|---|---|---|
| 데이터 현황 | `GET /overview` | `GET /health` |
| 선수 | `GET /players?q=<MLB ID>` | `GET /players/{id}`, `/pitch-summary`, `/locations`, `/movement` |
| 경기 | `GET /games?start=2025-04-01&end=2025-04-07` | `GET /games/{id}`, `/pitches`, `/inning-summary` |
| 파이프라인 | `GET /pipeline/runs` | `GET /pipeline/runs/{id}`, `/quality`, `/rejected` |

- 날짜는 ISO `YYYY-MM-DD`이고 시작일과 종료일을 포함합니다. 위치 조회에는 두 날짜가 필요하며 최대 31일입니다.
- 목록의 기본 페이지는 50행이며 `limit` 범위는 1–200입니다. `offset`을 함께 보냅니다. 이닝은 초·말 순서, 경기 투구는 타석·투구 순서, ETL 이력은 최신 실행 ID 순서로 반환합니다.
- HTTP 404는 존재하지 않는 ID, HTTP 422는 유효하지 않은 ID·날짜·페이지 값입니다. 검색과 기간 조회는 결과가 없으면 빈 목록을 반환합니다. 임의 정렬 옵션은 후속 개선 범위입니다.
- `pitch_record_count`에는 자동 볼·스트라이크가 포함됩니다. `pitch_count`와 투수 표본, 이닝 투구 수는 해당 행을 제외합니다. 게임 투구 상세에서는 자동 판정도 조회할 수 있습니다.
- 구속, 회전수, 좌표, 평균과 표본 수는 JSON 숫자입니다. 평균에서 측정값별 `null`을 제외합니다. 좌표 응답의 `plate_reference`는 2025년까지 `front`, 2026년 이후 `middle`입니다.
- 품질 통과율은 날짜별 마지막 성공 또는 정상 빈 실행의 `accepted / (accepted + rejected)`입니다. 동일 복제 행은 분모에서 빠집니다. 분모가 0이면 `null`입니다. 경고가 있는 승인 행도 분자에 들어갑니다.
- 선수 이름 등 검증 전 메타데이터와 측정 누락은 `null`입니다. 격리 API는 키와 규칙을 반환합니다. 원본 행과 내부 오류는 로컬 PostgreSQL에서 운영자가 조회합니다.

## 계약 변경

```bash
python -m contracts.export_openapi
make contract
```

프론트는 `frontend/src/api/client.js`에서 경로와 파라미터를 관리합니다. 현재 데이터 현황 화면이 연결돼 있으며 나머지 화면은 독립 브랜치에서 시작할 수 있습니다.

## 리그와 KBO 분석

기존 조회 API의 `league` 생략 기본값은 MLB입니다. 명시적으로 `league=KBO`를 보내면 KBO만 반환합니다. 선수·경기 상세의 경로 ID는 내부 정수이며 목록은 리그·출처·외부 ID를 함께 제공합니다. ETL 이력에서 `non_pitch_count`는 보존 대상이지만 실제 투구 통계에서 제외한 원본 행 수입니다.

| 경로 | 파라미터 | 반환 |
|---|---|---|
| `GET /analytics/seasons` | `league` | 시즌·출처별 경기, 실제 투구 및 구속 집계 |
| `GET /analytics/teams` | `season`, `league` | 수비 구단별 경기·투수·구속 표본 |
| `GET /analytics/pitchers` | `season`, `league`, `team`, `limit`, `offset` | 선수 ID, 이름, 실제 투구·구속 |
| `GET /analytics/vectors` | `season`, `league`, `team`, `player_id` | 구종·출처·기준면 및 추적 y별 위치·벡터 평균과 완전 표본 수 |

신규 분석 경로 기본값은 KBO입니다. 속도 벡터와 가속도 벡터 평균에는 각 벡터의 세 축이 모두 있는 행만 사용합니다. 추적 위치는 세 축, 플레이트 위치는 두 축이 있는 행만 평균에 포함합니다. 생략되거나 지원하지 않는 값은 NULL입니다.

## 6개 화면의 추가 읽기 경로

| 경로 | 목적 |
|---|---|
| `GET /ui/catalog` | 리그별 시즌 및 최근 경기일 |
| `GET /ui/overview` | 시즌·수비 구단의 실제 투구 KPI, 구종, 월별 구속, 소스 |
| `GET /ui/player` | 투수의 구종별 사분위수 및 일별 평균, 최대 600개 균등 순서 좌표 표본 |
| `GET /ui/pitches` | 경기 또는 투수 조건의 실제 투구 목록, 최대 200행 페이지네이션 |
| `GET /pitches/{id}/trajectory` | 포수 기준 좌표의 원본 파라미터와 별도 모델 응답 |
| `GET /ui/matchup` | 상대 타석, 타수, 헛스윙/스윙, 직전 카운트 및 위치 |
| `GET /ui/game-context` | 기존 원본의 마지막 투구에서 확인한 홈/원정 점수 |
| `GET /ui/data` | 기간별 실행 상태, 규칙, 최근 성공 출처 대사, 필드 제공 범위 |

신규 경로는 KBO 기본값을 사용한다. 기존 API 기본값은 유지했다. 궤적 응답은 `trajectory.status`로 가용성을 알리고, `ready`일 때 모델 버전, 초 단위 시간, 원본 x와 모델 종점 오차 및 SI 좌표를 반환한다. [좌표 기준과 통계 분모](ui_delivery.md)

`GET /ui/pitches`는 선택적으로 `team`과 `game_date`를 받아 투구를 경기 당시 수비팀과 날짜로 좁힙니다. `replay_candidate`는 필요한 벡터를 갖춘 후보를 표시하며, 최종 재생 가능 여부는 `GET /pitches/{id}/trajectory`의 `trajectory.status`로 확인합니다. 궤적 응답의 `pitch`에는 `league`, `pitcher_team`, `opponent_team`, `balls`, `strikes`가 추가됐습니다. 확인할 수 없는 값은 `null`입니다. [리플레이 사용법](ui_delivery.md)

`GET /games`의 선택적 `pitcher_id`는 지정된 리그와 날짜 범위에서 해당 투수가 실제 투구한 경기만 반환합니다. `team`을 함께 지정하면 해당 투수가 그 구단의 수비팀으로 등판한 경기만 반환합니다. 두 값을 생략하면 기존 경기 목록과 페이지네이션을 사용합니다.

## 분석과 품질 경로

모든 경로는 읽기 전용이며 `league` 기본값은 KBO입니다. 선수 경로는 `season`이 필수입니다.

| 경로 | 반환 |
|---|---|
| `GET /players/search` | 시즌 투수 검색. `q`, `team`, `limit` |
| `GET /players/{id}/pitch-types` | 구종별 투구 수와 궤적 복원 가능 수 |
| `GET /players/{id}/tunneling` | 투구, 대표 궤적, 구종 쌍 지표. `types` 최대 4개, `depth_m`, `sample` |
| `GET /players/{id}/scouting-report` | 보고서 전체 |
| `GET /players/{id}/pitch-location` | 보고서의 위치 부분 |
| `GET /players/{id}/situational-stats` | 보고서의 상황 부분 |
| `GET /players/{id}/performance-trend` | 보고서의 투구 수 구간 부분 |
| `GET /quality/overview`, `/rules`, `/results`, `/issues`, `/pipeline`, `/history` | 저장된 마지막 품질 검증. 실행 기록이 없으면 404, 단계 기록이 없으면 `unrecorded` |
