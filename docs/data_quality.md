# 데이터 품질

`etl/quality.py`가 규칙 18개를 실행합니다. DB는 SQL로, 공개 파일은 Python으로 검사하며 같은 데이터를 두 경로에 넣었을 때 건수가 같은지 테스트합니다. 검증은 원본 행을 수정하지 않습니다.

| ID | 영역 | 항목 | 대상 | 심각도 |
|---|---|---|---|---|
| C01 | 완전성 | 구종 누락 | `pitches.pitch_type` | 경고 |
| C02 | 완전성 | 구속 누락 | `tracking_data.velocity_kmh` | 경고 |
| C03 | 완전성 | 플레이트 좌표 누락 | `tracking_data.plate_x_cm, plate_z_cm` | 경고 |
| C04 | 완전성 | 릴리스 좌표 누락 | `tracking_data.release_x_cm, release_z_cm` | 경고 |
| C05 | 완전성 | 운동 벡터 누락 | `tracking_data.v*, a*` | 경고 |
| C06 | 완전성 | 볼카운트 누락 | `pitch_context.balls, strikes` | 경고 |
| U01 | 유일성 | 투구 키 중복 | `pitches(game_id, at_bat_number, pitch_number)` | 오류 |
| U02 | 유일성 | 원천 레코드 중복 | `pitches.source_record_id` | 오류 |
| V01 | 유효성 | 구속 범위 | `tracking_data.velocity_kmh` | 경고 |
| V02 | 유효성 | 좌표 범위 | `tracking_data 위치 좌표` | 경고 |
| V03 | 유효성 | 볼카운트 범위 | `pitch_context.balls, strikes` | 오류 |
| V04 | 유효성 | 궤적 교차점 오차 | `tracking_data 운동 벡터` | 경고 |
| K01 | 일관성 | 투구와 트래킹 연결 | `pitches → tracking_data` | 오류 |
| K02 | 일관성 | 타석 내 투구 순번 | `pitches.pitch_number` | 경고 |
| K03 | 일관성 | 원천과 적재 건수 | `etl_runs.accepted_count ↔ pitches` | 오류 |
| K04 | 일관성 | 볼카운트 진행 | `pitch_context.balls, strikes` | 경고 |
| F01 | 최신성 | 경기일별 실행 기록 | `etl_runs.requested_date` | 경고 |
| F02 | 최신성 | 마지막 실행 시점 | `etl_runs.ended_at` | 경고 |

## 점수

규칙별 품질률은 (검사 − 실패) ÷ 검사 × 100이고 검사 수가 0이면 N/A입니다. 영역 점수는 같은 영역의 검사와 실패를 합산합니다. 종합 점수는 완전성 30, 유일성 20, 유효성 25, 일관성 20, 최신성 5의 가중 평균이며 검사 대상이 없는 영역은 빼고 가중치를 다시 나눕니다.

## 공개 화면의 범위

- **대학 야구:** 공개 파일 3,344구에 규칙을 실제로 실행한 결과입니다.
- **KBO, MLB:** 2026-12-11에 DB를 조회해 남긴 집계 기록에서 확인되는 규칙만 표시합니다. 이번 작업에서 KBO DB에 규칙을 다시 실행하지 않았습니다. 로컬에서 `python -m etl.quality --league KBO`를 실행하면 전체 결과가 저장됩니다.
