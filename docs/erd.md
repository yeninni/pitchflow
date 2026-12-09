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
| etl_runs | run_id PK, requested_date, started_at, ended_at, status, fetched_count, accepted_count, rejected_count, inserted_count, updated_count, error_message |
| quality_checks | check_id PK, run_id FK, rule_name, severity, evaluated_count, failed_count, status |
| rejected_records | reject_id PK, run_id FK, source_key, rule_name, raw_payload JSONB |

## 제약

- UNIQUE: `pitches(game_id, at_bat_number, pitch_number)`
- 인덱스: `games(game_date)`, `pitches(pitcher_id, game_id)`, `pitches(batter_id, game_id)`, `pitches(game_id, inning)`
- 인덱스는 실제 `EXPLAIN ANALYZE` 결과를 보고 조정합니다.
- 선수 메타데이터가 없으면 ID만 등록하고 이름은 NULL로 둡니다.
