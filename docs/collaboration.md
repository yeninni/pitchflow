# 두 사람의 개발 흐름

역할 표는 킥오프에서 확정할 초안입니다.

| 담당 | 주 작업 경로 | 다음 작업 브랜치 | 검증 |
|---|---|---|---|
| A · 예린 | `etl/`, `backend/`, DB 통합 테스트, 데이터 문서 | `feat/player-metadata`, `feat/etl-review` | 실제 CSV ↔ Parquet ↔ PostgreSQL, 갱신·롤백·재실행 |
| B · 팀원 | `frontend/`, 프론트 테스트 | `feat/player-ui`, `feat/game-ui`, `feat/pipeline-ui` | OpenAPI 계약, 로딩·빈 상태·오류, 실제 집계와 화면 대조 |
| 공동 | `contracts/`, `PROJECT_SPEC.md`, `AGENTS.md`, ERD, CI | `feat/api-contract-…` | 계약 변경 리뷰, 상대 환경 실행, PR 병합 |

## 브랜치와 PR

1. GitHub 저장소의 가시성이 Private인지 확인하고 팀원을 Collaborator로 초대합니다.
2. `main`을 기준으로 이슈를 만듭니다. 이슈에 담당자, 리뷰어, 변경 파일 범위, 완료 기준을 기록합니다.
3. 초기화 브랜치 `feat/pitchflow-foundation`을 첫 PR로 검토합니다. 이후 각자 최신 `main`에서 브랜치를 만들고 명세·계약에 영향이 있으면 같은 이슈에서 먼저 합의합니다.
4. 작게 커밋하고 PR에 실행 명령, 실제 결과, 남은 작업을 적습니다. 상대 리뷰와 CI 통과 후 병합합니다. GitHub에서 사용 가능한 경우 보호 규칙으로 `main` 직접 push를 막고 PR 승인 1건과 CI 두 작업을 요구합니다.
5. 프론트 팀원은 OpenAPI로 즉시 화면을 개발할 수 있습니다. 로컬 API 없이 검증할 때는 테스트에서만 명시적으로 합성 fixture를 주입합니다. 수치가 없는 개발 화면은 빈 상태나 연결 오류를 표시합니다.

## 첫 작업 이슈 초안

| 이슈 | 담당 | 완료 기준 |
|---|---|---|
| 공식 선수 메타데이터 | A | MLB ID 검증, 기존 ID 유지, 조회 API의 이름과 검색 테스트 |
| 품질 검토 도구 | A | 날짜별 이상치 조사, 원본과 규칙 교차 확인, 적재 이력 보존 |
| 선수 및 경기 화면 | B | 목록·상세, 날짜 및 구종 필터, 단위와 표본 수 표시 |
| Tracking Lab 및 Pipeline | B | 위치·무브먼트 차트와 적재/품질 화면, null 처리, API 응답 대조 |
| 통합 데모 | 공동 | 상대 환경에서 실제 데이터 적재 및 재실행, 화면 표시, 문서 재현 |

[PR 템플릿](../.github/pull_request_template.md) · [API 계약](../contracts/openapi.json) · [API 사용법](api_contract.md)
