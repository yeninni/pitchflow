# 개발 및 검증 기록

2026-12-09 UTC, Codex Cloud. Python 3.12.14, PostgreSQL 16.16, Node 24.22.3을 사용했습니다.

## 1. 저장소와 PostgreSQL

- 초기 스켈레톤을 체크아웃하고 원격의 PITCHFLOW 이름 변경 커밋을 확인했습니다.
- `docker compose up -d --wait db`에서 PostgreSQL이 healthy 상태에 도달했습니다. 루프백 바인딩 재기동 후 `alembic current`로 `0002 (head)`를 확인했습니다.
- `alembic upgrade head --sql`, `alembic upgrade head`, 동일 명령 재실행을 검증했습니다. 별도의 빈 Compose 볼륨과 PITCHFLOW 기본 DB 설정으로 다시 실행해 4월 1일 3,704건 적재, 재실행 신규 삽입 및 갱신 각각 0건을 확인했습니다. 첫 단계 스켈레톤 테스트는 6개 통과, DB 테스트 3개 생략이었습니다.

## 2. 실제 수집과 스키마 확인

- 공식 Statcast Search에서 2025년 정규시즌의 투구 단위 CSV를 받았습니다. 첫 파일은 3,704행과 119개 컬럼이었습니다.
- 주간 내보내기는 25,000행으로 제한되어 첫 날짜의 전체 레코드와 대조했을 때 477행이 빠졌습니다. 이 파일을 적재에서 제외하고 4월 1일, 4월 2–4일, 4월 5–7일 세 내보내기를 사용했습니다.
- 실제 복합키 중복은 0건입니다. 87경기, 고유 MLB 참여 선수 ID 790개를 확인했습니다.
- 릴리스 구속 결측 116건, 회전수 결측 117건, 플레이트 x/z 결측 각각 119건입니다. 인플레이 4,385건 중 출구 속도 4,364건이 측정값을 갖습니다. 자동 판정은 119건이고, 파울 측정값은 원본에 보존했습니다.
- [CSV 정의](https://baseballsavant.mlb.com/csv-docs), [공식 내보내기](https://baseballsavant.mlb.com/statcast_search), [pybaseball](https://github.com/jldbc/pybaseball), [MLB 이용약관](https://www.mlb.com/official-information/terms-of-use)을 확인했습니다. 라이브 수집과 네트워크 재시도는 실행하지 않았습니다.

## 3. 날짜별 ETL 및 품질

| 날짜 | 원본·승인 행 | 실제 투구 | 격리 | 제거한 복제 행 |
|---|---:|---:|---:|---:|
| 2025-04-01 | 3,704 | 3,690 | 0 | 0 |
| 2025-04-02 | 4,295 | 4,276 | 0 | 0 |
| 2025-04-03 | 1,451 | 1,446 | 0 | 0 |
| 2025-04-04 | 4,385 | 4,351 | 0 | 0 |
| 2025-04-05 | 4,012 | 4,004 | 0 | 0 |
| 2025-04-06 | 4,667 | 4,638 | 0 | 0 |
| 2025-04-07 | 2,963 | 2,953 | 0 | 0 |
| **합계** | **25,477** | **25,358** | **0** | **0** |

4월 1일 단독 적재, 3개 CSV를 함께 지정한 주간 적재, 저장된 Parquet로 주간 재실행을 각각 수행했습니다. 마지막 7일 실행은 신규 삽입 및 갱신 각각 0건, 17개 검증 항목의 실패 및 경고 0건입니다. 재현 명령은 [README](../README.md)에 있습니다.

## 4. API 계약과 프론트엔드

- Pydantic 응답 모델을 사용하는 조회 15개를 OpenAPI 3.1로 생성했습니다. `python -m contracts.export_openapi --check`로 코드와 계약의 일치 여부를 검사합니다.
- `RUN_DB_TESTS=1 STATCAST_REAL_DIR=data/inbox python -m pytest -q`에서 42개 통과. 각 실제 복합키와 참가 ID, 측정값과 결측, 타구 상태를 CSV와 PostgreSQL 사이에서 대조했고, 실제 API 집계도 CSV와 일치했습니다. Starlette TestClient의 AnyIO 폐기 예정 별칭 경고 1건이 있었습니다.
- 임시 DB 스키마에서 합성 fixture로 복제·충돌 행, 잘못된 값, 스키마 드리프트, FK 롤백, 출처 수정, DB 트랜잭션 재시도, API 404·422를 확인했습니다.
- `npm run build`를 통과했습니다. `npm audit --omit=dev`는 실행 당시 취약점 0개를 보고했습니다. 로컬 Vite 프록시를 통해 실제 `/api/v1/overview`가 투구 25,358건과 7일 적재 이력을 반환했습니다. Playwright Chromium에서 KPI 네 개와 날짜별 7행이 실제 API와 일치했고, 합성 빈 응답과 HTTP 503 응답에서는 KPI가 표시되지 않았습니다. 최초 Chromium DOM 덤프는 시간 초과로 종료됐으며 Playwright 스모크 테스트로 다시 검증했습니다.

## 남은 작업

선수 메타데이터, 날짜와 데이터 범위 확대, 선수·경기·트래킹·품질 화면, 원격 CI/PR 실행이 남아 있습니다. 새 이름으로 조회한 원격 저장소는 작업 당시 Public 상태였습니다. Private 전환, 팀원 초대와 원격 브랜치/PR 게시를 확인한 뒤 팀 개발을 시작합니다.

## 초기 입력 파일 무결성

| CSV 구간 | SHA-256 |
|---|---|
| 4월 1일 | `7679299235f3663cd2511fd0d859aa1124c0da3e014375558fed7dffcf78c250` |
| 4월 2–4일 | `c52b1bf6c341b187ffb9fe7feab3be128ad29343db762c3f38a486f1815fb5a0` |
| 4월 5–7일 | `ec6941bf68b8a05b075e95c439e2a4861cc6bb97907301c82974c45b50b808fe` |

원격 게시 제외 확인에 사용한 명령은 `git check-ignore .env data/inbox/statcast-2025-04-01.csv`입니다.
