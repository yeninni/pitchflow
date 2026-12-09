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
