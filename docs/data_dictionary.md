# 데이터 사전

원본 필드와 표준화 방식을 기록합니다. 원본 수치와 원본 컬럼 정의는 Parquet 및 이 문서에 함께 보존합니다.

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

## 원칙

- 측정되지 않은 값은 0으로 채우지 않고 NULL로 둡니다.
- 좌표 방향은 출처 문서 기준으로 표시합니다.
- 시즌 간 측정 정의가 바뀌면 스키마 버전과 측정 기준을 기록하고 무조건 합치지 않습니다.
- 선수 이름이 포함된 필드를 투수 이름으로 단정하지 않습니다. MLB 선수 ID로 검증된 메타데이터에 매핑합니다.

## 2025년 4월 관측 스키마

- 원본 119개 컬럼을 [스키마 기준 파일](../etl/statcast_columns.json)에 기록했습니다. 원본 CSV의 SHA-256, 요청일, 출처, 스키마 버전을 Parquet 메타데이터에 저장합니다.
- 복합키와 선수 ID는 정수, 경기 날짜는 ISO 문자열, 측정값은 결측 허용 실수로 관측했습니다. 적재 시 날짜와 양의 정수 ID를 검증하며, 표준 측정값의 PostgreSQL 저장 정밀도는 소수점 둘째 자리입니다.
- 좌우·높이 좌표 및 무브먼트는 포수 시점 기준입니다. `plate_x`와 `plate_z`는 2025년까지 플레이트 앞면, 2026년부터 가운데 기준입니다. [Statcast CSV Docs](https://baseballsavant.mlb.com/csv-docs)
- `type = X`인 인플레이 이벤트만 `batted_balls`를 생성합니다. 파울의 타구 측정값도 원본 Parquet에 보존하며 DQ09 정상 접촉으로 처리합니다. 자동 볼과 스트라이크는 이벤트 순서와 복합키 보존을 위해 `pitches`에 저장합니다.
- 관측 범위는 구속 62.4–103.2 mph, 회전수 71–3,533 RPM, 수평 플레이트 좌표 약 −4.08–4.23 ft입니다. 검토 임계값은 [quality_ranges.json](../etl/quality_ranges.json)에 두었습니다.

## KBO Play-by-Play v0와 MLB Statcast 비교

| 영역 | KBO v0 | MLB 2025 | 공통 저장 동작 |
|---|---|---|---|
| 스키마 | Parquet 48개 필드, 경기일 UTF-8 문자열, 선수·경기 ID 문자열 | CSV 119개 필드, 선수·경기 ID 정수 | 날짜형 검증, 외부 문자열 ID 분리, 내부 FK 유지 |
| 투구 순번 | 경기 내 타석 순번 및 타석 내 투구 순번, `pitch_number=0`은 투구 없는 타석 | 양의 타석·투구 순번, 자동 볼·스트라이크 식별 가능 | 원본을 보존하고 물리 투구와 비투구 이벤트를 별도 집계 |
| 구종 | `pitch_type`은 게시자 매핑, `_naver_pitch_name`은 출처 라벨 | `pitch_type`은 Statcast 코드 | 정규 코드 저장, KBO 라벨은 원본에 보존 |
| 구속 | `release_speed_kmh` km/h | `release_speed` mph | km/h. KBO 값은 배율 1 |
| 플레이트 | `plate_x` 원천 가로 좌표, `plate_z` 궤적 계산값. 둘 다 ft | `plate_x`, `plate_z` ft | cm. KBO 2023 앞면, 2024–2026 가운데. MLB 2025 앞면 |
| 추적 위치 | `release_pos_x/y/z` ft. 2026년 게시본 y는 50·55ft 두 집단 | `release_pos_x/z` ft 기존 적재 | cm. KBO의 y는 투구별 공급 기준 위치로 보존하며 손에서 놓는 위치로 해석하지 않는다 |
| 속도·가속도 벡터 | `vx0/vy0/vz0` ft/s, `ax/ay/az` ft/s² | 해당 원본 필드 보유, 기존 적재 파이프라인의 벡터 컬럼 미적재 | KBO는 × 0.3048로 m/s 및 m/s². 50ft·55ft 표본을 분리 |
| 이벤트 및 미지원 측정 | 인플레이 여부와 타석 결과, 회전수·무브먼트·타구 속도/각도/거리 미제공 | 회전, 무브먼트, 타구 측정 포함 | KBO 타석 결과는 마지막 실제 투구에만 매핑. 미제공 필드는 NULL/N/A |

KBO 좌표는 동일 시즌·출처·기준면 내에서 비교한다. 속도 벡터 크기는 판독 시점의 값이므로 원천 레이더 구속과 동일한 변수로 해석하지 않는다. `plate_z` 계산 여부와 시즌별 기준면은 API에 포함한다. [고정 v0 스키마](https://huggingface.co/datasets/slothman3878/kbo_playbyplay/blob/e2cd82b064902a4d42de128de6bf9043e62c6d80/v0/schema.yaml)

## 품질 검증 테이블

| 테이블 | 내용 |
|---|---|
| `data_quality_audits` | 리그별 검증 실행 한 번과 집계 지표(JSONB) |
| `data_quality_results` | 실행별 규칙의 검사 수와 실패 수 |
| `data_quality_issues` | 규칙마다 최근 실패 행 최대 50개의 키 |
| `etl_stage_runs` | ETL 실행 한 번의 단계별 시각, 상태, 입력과 출력 건수 |

`0006` 마이그레이션은 이 테이블만 추가합니다. 기존 테이블과 행은 바꾸지 않습니다.
