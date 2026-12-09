# BEARS DATA LAB

> Baseball Tracking Data Engineering System  
> 프로야구 선수·경기 트래킹 데이터 통합 및 전력분석 지원 플랫폼

## 1. 프로젝트 목적

공개 MLB Statcast 실제 투구·타구 데이터를 수집, 정제, 표준화하고 관계형 데이터베이스에 적재하여 선수 및 경기 분석 API와 데이터 품질 모니터링 화면을 제공한다. 두산베어스 데이터 엔지니어 채용공고의 업무를 참고한 개인 포트폴리오 프로젝트이며, 구단 공식 서비스 또는 제휴 프로젝트가 아니다. KBO 구단 내부 데이터는 사용하지 않는다.

### 채용 직무와 연결되는 역량

| 채용 업무 | 구현 내용 |
|---|---|
| 트래킹 데이터 수집·가공·품질 관리 | 실제 Statcast 데이터 수집 및 검증 규칙 |
| 내부 DB 운영·유지보수 | PostgreSQL 스키마, 인덱스, 마이그레이션 |
| 경기·선수·트래킹 데이터 통합 | 선수·경기·투구 관계형 모델 및 ETL |
| 내부 분석 시스템 API 및 백엔드 | FastAPI 기반 조회 및 집계 API |
| 데이터 표준화·품질 관리 체계 | 단위 변환, 데이터 사전, 오류 격리, 적재 이력 |

## 2. 개발 범위 및 목표

- 실제 투구 데이터 100,000건 이상 적재 목표. 최초에는 1일 또는 1주 데이터로 검증 후 확대한다.
- 데이터 품질 검증 규칙 10개 이상, REST API 10개 이상을 목표로 한다.
- 날짜별 증분 수집, 재실행 시 중복 방지, 오류 복구를 구현한다.
- Docker Compose로 로컬 실행 환경을 구축한다.
- 실제 측정 결과만 포트폴리오에 기록한다. AWS 배포와 Airflow는 핵심 기능 완료 후 선택한다.
- 실시간 수집이 아닌 공개 데이터의 배치 수집을 기본으로 한다.

## 3. 데이터 출처

| 출처 | 용도 |
|---|---|
| [Baseball Savant Statcast Search](https://baseballsavant.mlb.com/statcast_search) | 실제 투구·타구 데이터 |
| [Statcast CSV Docs](https://baseballsavant.mlb.com/csv-docs) | 필드 정의 및 단위 확인 |
| [pybaseball](https://github.com/jldbc/pybaseball) | Python 수집 라이브러리 |
| [KBO](https://www.koreabaseball.com/) | 국내 기록 체계 참고 |

초기 범위: 2025-04-01~2025-04-07. 이후 날짜별로 확대한다. 실제 응답 스키마, 제공 여부, 이용 조건을 구현 시 확인한다. 원본 데이터의 공개 저장소 재배포는 이용 조건 확인 전까지 하지 않는다. 선수 이름이 포함된 필드를 투수 이름으로 단정하지 말고 MLB 선수 ID에 대응하는 검증된 메타데이터로 매핑한다.

## 4. 기술 스택

| 영역 | 기술 |
|---|---|
| 수집 | Python, pybaseball |
| 처리 | Pandas, NumPy, PyArrow |
| 원본 저장 | 날짜별 Parquet |
| DB | PostgreSQL, SQLAlchemy, Alembic |
| API | FastAPI, Pydantic |
| UI | React, Plotly |
| 자동화 | CLI + cron 또는 수동 실행, Airflow 선택 |
| 인프라 | Docker, Docker Compose, AWS EC2 선택 |
| 테스트 | pytest, PostgreSQL 통합 테스트 |
| 버전 관리 | Git, GitHub, GitHub Actions 선택 |

## 5. 시스템 아키텍처

```mermaid
flowchart TD
    A[MLB Statcast] --> B[Python 날짜별 수집]
    B --> C[Raw Parquet]
    C --> D[정제 및 표준화]
    D --> E{품질 검증}
    E -->|통과| F[PostgreSQL]
    E -->|실패| G[Rejected Records]
    F --> H[FastAPI]
    H --> I[React 분석 대시보드]
    B --> J[ETL 실행 로그]
    E --> J
    F --> J
    G --> J
    J --> H
```

원본 보존 → 표준화 → 검증 → 트랜잭션 적재 → 집계 API → 화면 표시 순서로 구현한다. 실제 데이터가 없는 경우 빈 상태를 표시하고 가상 데이터를 실제 결과처럼 표시하지 않는다.

## 6. 데이터 사전

| 원본 필드 | 의미 | 표준화 |
|---|---|---|
| game_pk | 경기 ID | 정수 |
| game_date | 경기 날짜 | date |
| pitcher, batter | 투수·타자 MLB ID | 정수 |
| at_bat_number, pitch_number | 타석·투구 순번 | 정수 |
| inning, inning_topbot | 이닝 및 초·말 | 정수, 범주 |
| home_team, away_team | 홈·원정팀 | 팀 코드 |
| pitch_type | 구종 | 원본 코드 보존 |
| release_speed | 구속 mph | km/h = mph × 1.609344 |
| release_spin_rate | 회전수 RPM | RPM |
| release_pos_x, release_pos_z | 릴리스 좌우·높이 | ft × 30.48 → cm |
| plate_x, plate_z | 홈플레이트 통과 좌표 | ft × 30.48 → cm |
| pfx_x, pfx_z | 수평·수직 무브먼트 | ft × 30.48 → cm |
| sz_top, sz_bot | 스트라이크존 상·하단 | ft × 30.48 → cm |
| launch_speed | 타구 속도 mph | km/h |
| launch_angle | 타구 발사각 | degree |
| hit_distance_sc | 추정 비거리 ft | m = ft × 0.3048 |
| description | 투구 결과 | 원본 범주 |
| events | 타석 결과 | nullable |

원본 수치와 원본 컬럼 정의는 Parquet 및 데이터 사전에 보존한다. 좌표 방향은 출처 문서 기준으로 표시한다. 서로 다른 시즌의 측정 정의가 바뀌는 경우 무조건 합치지 말고 스키마 버전 및 측정 기준을 기록한다.

## 7. 데이터베이스 설계

```mermaid
erDiagram
    PLAYERS ||--o{ PITCHES : pitcher
    PLAYERS ||--o{ PITCHES : batter
    GAMES ||--o{ PITCHES : contains
    PITCHES ||--o| TRACKING_DATA : measured
    PITCHES ||--o| BATTED_BALLS : hit
    ETL_RUNS ||--o{ QUALITY_CHECKS : records
    ETL_RUNS ||--o{ REJECTED_RECORDS : quarantines
```

| 테이블 | 핵심 컬럼 |
|---|---|
| players | player_id PK, player_name nullable, bats, throws |
| games | game_id PK, game_date, home_team, away_team |
| pitches | pitch_id PK, game_id FK, pitcher_id FK, batter_id FK, at_bat_number, pitch_number, inning, inning_topbot, pitch_type, description, events |
| tracking_data | pitch_id PK/FK, velocity_kmh, spin_rate_rpm, release_x_cm, release_z_cm, plate_x_cm, plate_z_cm, movement_x_cm, movement_z_cm, zone_top_cm, zone_bottom_cm |
| batted_balls | pitch_id PK/FK, exit_velocity_kmh, launch_angle_deg, distance_m |
| etl_runs | run_id PK, requested_date, started_at, ended_at, status, fetched_count, accepted_count, rejected_count, inserted_count, updated_count, error_message |
| quality_checks | check_id PK, run_id FK, rule_name, severity, evaluated_count, failed_count, status |
| rejected_records | reject_id PK, run_id FK, source_key, rule_name, raw_payload JSONB |

필수 UNIQUE 제약: `pitches(game_id, at_bat_number, pitch_number)`.
인덱스: `games(game_date)`, `pitches(pitcher_id, game_id)`, `pitches(batter_id, game_id)`, `pitches(game_id, inning)` 등. 실제 EXPLAIN ANALYZE 결과를 보고 조정한다.
선수 메타데이터가 아직 확보되지 않으면 ID만 등록하고 이름은 NULL로 둔다. 타구 데이터는 타구 이벤트에 해당하는 행만 생성하며 측정값은 결측 가능하다.

## 8. ETL 구현 요구사항

1. 날짜 범위를 CLI 인자로 받는다. 날짜별 요청으로 분할한다.
2. 수집 시작 시 etl_runs에 실행 정보를 기록한다.
3. 네트워크 오류는 제한된 횟수의 지수 백오프로 재시도한다. 빈 결과와 수집 실패를 구분한다.
4. 원본을 `data/raw/statcast/date=YYYY-MM-DD/`에 보존한다. 재수집 시 원본 버전을 구분한다.
5. 필수 컬럼, 자료형, 중복 및 결측을 확인한다.
6. 단위를 변환하고 표준 스키마로 매핑한다.
7. 오류 행을 격리하고, 검증 규칙별 실패 수를 저장한다.
8. 선수 및 경기 → 투구 → 트래킹 및 타구 순으로 배치 UPSERT한다.
9. 날짜 단위 트랜잭션으로 적재한다. 실패 시 롤백하고 실행 로그는 별도 트랜잭션으로 남긴다.
10. 동일 날짜 재실행 시 중복 투구가 생성되지 않아야 한다. 수정된 원본은 갱신할 수 있어야 한다.
11. 수집·승인·격리·적재 건수와 소요 시간을 로그로 남긴다. 중복 제거 건수와 오류 건수를 구분한다.

### 데이터 품질 규칙

| ID | 규칙 | 처리 |
|---|---|---|
| DQ01 | 필수 컬럼 누락 | 해당 배치 중단 |
| DQ02 | 경기 ID 누락 또는 잘못된 타입 | 격리 |
| DQ03 | 투수·타자 ID 누락 또는 잘못된 타입 | 격리 |
| DQ04 | 타석·투구 순번 누락 또는 비양수 | 격리 |
| DQ05 | 투구 복합키 중복 | 동일 행 제거, 충돌 행 격리 |
| DQ06 | 날짜 형식 오류 또는 요청 범위 불일치 | 격리 |
| DQ07 | 구속·회전수 비정상 범위 | 경고 및 검토 대상으로 분리 |
| DQ08 | 좌표 및 무브먼트 비정상 범위 | 경고 |
| DQ09 | 비타구 이벤트의 타구 측정값 존재 | 경고 |
| DQ10 | 단위 변환 값 불일치 | 격리 또는 구현 오류 중단 |
| DQ11 | 참조 무결성 위반 | 적재 실패 및 롤백 |
| DQ12 | 스키마 변경 또는 미등록 구종 | 경고 및 원본 보존 |

측정되지 않은 구속·회전수·좌표는 임의로 0으로 채우지 않는다. 헛스윙 등의 비타구 이벤트에 타구 속도가 없는 것은 정상이다. 물리적 범위의 구체적 임계값은 실제 분포와 출처 정의를 확인 후 설정 파일에서 관리한다. 경고와 적재 차단 오류를 분리한다.

## 9. REST API 설계

기본 경로: `/api/v1`. 날짜 필터, 페이지네이션, 정렬 옵션, 입력값 검증을 공통 적용한다.

| Method | Endpoint | 기능 |
|---|---|---|
| GET | /health | 서비스 및 DB 연결 상태 |
| GET | /overview | 선수·경기·투구 건수 및 적재 현황 |
| GET | /players | 선수 검색 및 목록 |
| GET | /players/{id} | 선수 상세 |
| GET | /players/{id}/pitch-summary | 구종별 구속·회전수 및 비율 |
| GET | /players/{id}/locations | 투구 좌표 및 스트라이크존 |
| GET | /players/{id}/movement | 구종별 무브먼트 |
| GET | /games | 날짜별 경기 목록 |
| GET | /games/{id} | 경기 상세 |
| GET | /games/{id}/pitches | 경기별 투구 목록 |
| GET | /games/{id}/inning-summary | 이닝별 투구 집계 |
| GET | /pipeline/runs | ETL 실행 이력 |
| GET | /pipeline/runs/{id}/quality | 실행별 품질 검증 결과 |
| GET | /pipeline/runs/{id}/rejected | 격리 데이터 조회 |

분석 API는 구종별 표본 수 및 결측 제외 기준을 응답에 포함한다. 대량 좌표 조회는 기간 및 최대 행 수 제한을 둔다. 쓰기·수집 실행은 초기에는 CLI로만 제공한다. 공개 배포 시 내부 오류 원문과 관리 API는 노출하지 않는다.

## 10. UI/UX 설계

네이비·화이트 기반의 야구 전력분석 도구 스타일. 구단 공식 로고나 공식 서비스로 오인되는 표현 없이 독립 포트폴리오임을 표시한다.

| 화면 | 기능 |
|---|---|
| Overview | 적재 투구 건수, 선수 수, 경기 수, 품질 통과율, 날짜별 적재 추이 |
| Player Analysis | 선수 검색, 구종별 비율·평균 구속·회전수, 타구 지표 |
| Game Analysis | 경기 선택, 이닝별 투구 수와 구속 변화, 경기 투구 기록 |
| Tracking Lab | 투구 위치 산점도, 스트라이크존, 구종별 무브먼트, 구속·회전수 분포 |
| Data Pipeline | 실행 성공/실패, 소요 시간, 적재 건수, 검증 결과, 격리 데이터 |

공통: 날짜 범위, 구종, 선수 및 경기 필터. 로딩·빈 결과·오류 상태 제공. 스트라이크존은 타자별 높이 차이를 고려하며 고정 존을 사용하면 참고용임을 표시한다. KPI는 실제 API 응답으로 렌더링한다. 품질 통과율 = 승인 행 수 / 검증 대상 행 수 × 100 (분모 0은 N/A, 중복 처리 정의 문서화).

## 11. GitHub 디렉터리 구조

```text
bears-data-lab/
├── README.md
├── PROJECT_SPEC.md
├── .gitignore
├── .env.example
├── docker-compose.yml
├── Makefile
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── db.py
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── routers/
│   │   └── services/
│   └── migrations/
├── etl/
│   ├── __init__.py
│   ├── collect.py
│   ├── transform.py
│   ├── validate.py
│   ├── load.py
│   └── run.py
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
├── data/
│   └── raw/               # git 제외
├── tests/
│   ├── fixtures/          # 소규모 합성 테스트 데이터만
│   ├── test_transform.py
│   ├── test_quality.py
│   ├── test_idempotency.py
│   └── test_api.py
└── docs/
    ├── architecture.md
    ├── data_dictionary.md
    ├── erd.md
    └── benchmark.md
```

비밀번호, `.env`, 실제 원본 데이터, 캐시, 가상환경, 빌드 산출물은 커밋하지 않는다. 의존성 버전을 고정하고 실행 명령을 README에 기록한다.

## 12. 최초 수집 예제

```bash
python -m venv .venv
source .venv/bin/activate
pip install pybaseball pandas pyarrow
```

Windows PowerShell의 경우 활성화 명령은 `.venv\\Scripts\\Activate.ps1`이다.

```python
from pathlib import Path
from pybaseball import statcast, cache

cache.enable()
df = statcast(start_dt="2025-04-01", end_dt="2025-04-07")
if df.empty:
    raise RuntimeError("No tracking records returned; inspect source and dates")
path = Path("data/raw/statcast_sample.parquet")
path.parent.mkdir(parents=True, exist_ok=True)
df.to_parquet(path, index=False)
print(f"Rows: {len(df):,}, columns: {len(df.columns)}")
print(df[["game_pk", "pitcher", "batter", "pitch_type", "release_speed",
          "release_spin_rate", "plate_x", "plate_z"]].head(10))
```

이 코드는 초기 데이터 탐색용이며 실행 검증 전이다. 운영 ETL에서는 날짜별 저장 및 오류 처리로 확장한다.

## 13. 테스트 및 완료 기준

- 단위 변환과 결측 처리 테스트 통과.
- 정상·오류·중복·스키마 누락 입력에 대한 검증 테스트 통과.
- 동일 데이터 두 번 적재 후 투구 건수 불변 확인.
- 적재 중 오류 발생 시 롤백 및 실패 이력 확인.
- FK 및 UNIQUE 제약 확인.
- API 정상 응답, 잘못된 파라미터, 없는 선수 및 경기 처리 확인.
- 실제 원본과 SQL 집계값 및 UI 표시값 대조.
- Docker Compose 기반 실행 절차 재현.
- 실제 적재 건수, 실행 시간, 검증 결과, 쿼리 지연 시간 기록. 성능 개선을 주장할 때는 동일 조건에서 전후 비교.

## 14. 일정 (지원 마감 2026-12-23 18:00 기준)

| 기간 | 개발 목표 |
|---|---|
| 12/9~10 | 저장소 초기화, 실제 데이터 확보, 데이터 사전 |
| 12/11~12 | PostgreSQL 및 ERD, 마이그레이션 |
| 12/13~14 | ETL 및 품질 검증, 증분 적재 |
| 12/15~16 | FastAPI 조회 API |
| 12/17~18 | React 분석 및 품질 모니터링 UI |
| 12/19~20 | 테스트, Docker, 성능 측정, 선택적 배포 |
| 12/21~22 | README, 포트폴리오, 지원서 제출 |

우선순위: 실제 데이터 수집 → DB → ETL 품질 및 재실행 안정성 → API → UI → 선택적 배포. 일정이 부족하면 Airflow, AWS, 고급 시각화를 제외한다.

## 15. Codex 개발 지시문

이 파일을 프로젝트 루트의 `PROJECT_SPEC.md`로 사용한다. 먼저 기존 저장소 상태와 개발 환경을 확인한다. 비어 있는 저장소라면 위 구조를 초기화하고 Docker Compose 기반 PostgreSQL, Python 의존성, .env.example, .gitignore, README를 구성한다. 그 다음 실제 Statcast 소량 수집을 시도하고 원본 스키마를 확인한 뒤 데이터 사전과 DB 마이그레이션을 작성한다. 이후 ETL, API, UI 순서로 작은 단계별 구현 및 테스트를 진행한다.

각 단계마다 변경 파일, 실행 명령, 검증 결과, 미완료 사항을 명시한다. 실행하지 않은 테스트를 성공으로 표시하거나, 실제 수집이 실패했는데 합성 데이터를 실제 데이터로 표시하지 않는다. 합성 데이터는 테스트에서만 사용하고 명시적으로 구분한다. 외부 데이터 이용 조건 및 라이브러리 버전은 확인한다. 데이터 수집이 막히면 오류 원인을 기록하고 사용자가 내려받은 Statcast CSV를 입력으로 사용할 수 있는 경로를 제공한다. 실제 측정 결과 없이 수집 건수, 품질 통과율, 응답 시간 등을 만들어 내지 않는다. 기존 사용자 작업을 임의로 삭제하거나 외부 저장소에 비밀 정보 또는 원본 데이터 파일을 게시하지 않는다.

## 16. 최종 제출 산출물

GitHub 저장소, 실행 가능한 코드, 실제 데이터 기반 대시보드 스크린샷, ERD, 데이터 사전, ETL 흐름도, API 명세, 테스트 결과, 성능 측정 기록, 포트폴리오 요약 페이지. 프로젝트 명칭은 가칭이며 실제 두산베어스 내부 시스템 또는 공식 사업으로 표현하지 않는다.
