# BEARS DATA LAB

> Baseball Tracking Data Engineering System
> 프로야구 선수·경기 트래킹 데이터 통합 및 전력분석 지원 플랫폼

공개 MLB Statcast 데이터를 수집·정제·표준화해 관계형 DB에 적재하고, 분석 API와 데이터 품질 모니터링 화면을 제공하는 개인 포트폴리오 프로젝트입니다.

> **이 프로젝트는 개인 포트폴리오이며, 두산베어스 또는 KBO 구단의 공식 서비스가 아닙니다.**
> KBO 구단 내부 데이터는 사용하지 않습니다. 모든 데이터는 MLB Statcast 공개 데이터입니다.

## 상태

| 항목 | 상태 |
|---|---|
| 저장소 초기화 | 완료 |
| 데이터 수집 | 진행 예정 |
| DB 스키마 | 진행 예정 |
| ETL | 진행 예정 |
| API | 진행 예정 |
| UI | 진행 예정 |

실제 적재 건수·품질 통과율·응답 시간은 측정 후에만 기록합니다. 측정 전에는 비워 둡니다.

## 무엇을 보여 주려는가

두산베어스 데이터 엔지니어 채용공고의 업무를 참고해 만들었습니다.

| 채용 업무 | 이 프로젝트의 구현 |
|---|---|
| 트래킹 데이터 수집·가공·품질 관리 | Statcast 수집 및 검증 규칙 |
| 내부 DB 운영·유지보수 | PostgreSQL 스키마, 인덱스, 마이그레이션 |
| 경기·선수·트래킹 데이터 통합 | 선수·경기·투구 관계형 모델과 ETL |
| 내부 분석 시스템 API·백엔드 | FastAPI 조회·집계 API |
| 데이터 표준화·품질 관리 체계 | 단위 변환, 데이터 사전, 오류 격리, 적재 이력 |

## 데이터 출처

| 출처 | 용도 |
|---|---|
| [Baseball Savant Statcast Search](https://baseballsavant.mlb.com/statcast_search) | 실제 투구·타구 데이터 |
| [Statcast CSV Docs](https://baseballsavant.mlb.com/csv-docs) | 필드 정의 및 단위 |
| [pybaseball](https://github.com/jldbc/pybaseball) | Python 수집 라이브러리 |
| [KBO](https://www.koreabaseball.com/) | 국내 기록 체계 참고 |

초기 수집 범위는 2025-04-01 ~ 2025-04-07입니다. 원본 데이터는 이용 조건 확인 전까지 이 저장소에 올리지 않습니다(`data/`는 git 제외).

## 기술 스택

| 영역 | 기술 |
|---|---|
| 수집 | Python, pybaseball |
| 처리 | Pandas, NumPy, PyArrow |
| 원본 저장 | 날짜별 Parquet |
| DB | PostgreSQL, SQLAlchemy, Alembic |
| API | FastAPI, Pydantic |
| UI | React, Plotly |
| 인프라 | Docker, Docker Compose |
| 테스트 | pytest |

## 구조

```text
bears-data-lab/
├── PROJECT_SPEC.md        # 상세 기획·설계 문서
├── docker-compose.yml
├── Makefile
├── backend/               # FastAPI 앱, 모델, 라우터, 마이그레이션
├── etl/                   # 수집·변환·검증·적재
├── frontend/              # React 대시보드
├── data/                  # 원본·중간 산출물 (git 제외)
├── tests/
└── docs/                  # 아키텍처, 데이터 사전, ERD, 벤치마크
```

## 시작하기

```bash
cp .env.example .env      # 값 채우기
docker compose up -d db   # PostgreSQL
```

ETL과 API 실행 방법은 각 단계가 완성되는 대로 이 문서에 추가합니다.

## 문서

- [PROJECT_SPEC.md](PROJECT_SPEC.md) — 전체 기획, 데이터 사전, DB 설계, API 명세, 품질 규칙
- [docs/architecture.md](docs/architecture.md) — 시스템 구조
- [docs/data_dictionary.md](docs/data_dictionary.md) — 필드 정의와 단위 변환
- [docs/erd.md](docs/erd.md) — 테이블 관계
- [docs/benchmark.md](docs/benchmark.md) — 측정 기록

## 라이선스

개인 포트폴리오 목적의 프로젝트입니다. 사용한 외부 데이터와 라이브러리의 이용 조건을 따릅니다.
