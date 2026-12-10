# ERD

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
| etl_runs | run_id PK, requested_date, started_at, ended_at, status, fetched_count, accepted_count, rejected_count, inserted_count, updated_count, duplicate_count, source_ref, source_sha256, raw_path, schema_version, error_message |
| quality_checks | check_id PK, run_id FK, rule_name, severity, evaluated_count, failed_count, status |
| rejected_records | reject_id PK, run_id FK, source_key, rule_name, raw_payload JSONB |

## 제약

- UNIQUE: `pitches(game_id, at_bat_number, pitch_number)`
- 인덱스: `games(game_date)`, `pitches(pitcher_id, game_id)`, `pitches(batter_id, game_id)`, `pitches(game_id, inning)`
- 인덱스는 실제 `EXPLAIN ANALYZE` 결과를 보고 조정합니다.
- 선수 메타데이터가 없으면 ID만 등록하고 이름은 NULL로 둡니다.

## 리그 및 출처

- `players`, `games`의 외부 식별자는 `(league, source, external_id)`로 고유합니다. 기존 MLB PK는 보존했습니다.
- `pitches`는 `(league, source, game_id)`와 두 참가 선수 키를 복합 FK로 검증합니다. `source_record_id`는 원천 경기 키와 타석·투구 순번을 사용합니다.
- `source_profiles`는 `(league, source, schema_version)`을 키로 지원 필드, 공개 리비전과 좌표 정의를 저장합니다. 공급자가 바뀌면 별도 버전으로 기록합니다.
- `tracking_data`의 KBO 추적 위치와 벡터는 기존 수치 컬럼에 추가됐습니다. `etl_runs`는 리그·출처·비투구 건수를 추가했습니다.
