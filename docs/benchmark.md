# 측정 기록

2026-12-09 UTC, Codex Cloud, Docker Compose PostgreSQL 16.16에서 측정했습니다. 실제 CSV 25,477행 적재 후 결과입니다.

| 항목 | 측정 조건 | 관측값 |
|---|---|---:|
| 최초 날짜 적재 | 4월 1일, 3,704행, 일별 ETL 1회 | 2.320초 |
| 첫 적재 범위 | 7일의 최초 성공 실행, 파일 보존·검증 및 트랜잭션, 다운로드 제외 | 일별 0.878–2.596초 |
| 7일 원본 재처리 | 기존 Parquet 사용, 일별 적재 로그 근거 | 일별 0.754–2.277초 |
| 경기별 투구 50행 조회 | 첫 게임, 아래 SQL 1회, 공유 버퍼 hit 4/read 2 | 실행 0.111ms, 계획 0.350ms |
| 투구 테이블 크기 | `pg_total_relation_size`로 인덱스 포함 | 4,562,944 bytes |
| 트래킹/타구 테이블 크기 | `pg_total_relation_size`로 인덱스 포함 | 3,366,912 / 425,984 bytes |

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT pitch_id, at_bat_number, pitch_number
FROM pitches
WHERE game_id = (SELECT min(game_id) FROM games)
ORDER BY at_bat_number, pitch_number
LIMIT 50;
```

플랜은 `uq_pitch_key` 인덱스 스캔을 사용했습니다. 수치는 단일 Cloud 환경 관측값입니다. API 지연 분포와 10만 건 부하 테스트는 후속 작업입니다.

## KBO 4시즌 대량 적재

2026-12-09 UTC, 기존 Cloud PostgreSQL 16.16 환경. 고정 Parquet 4개를 읽어 날짜별 Parquet 보존, 품질 검사, COPY 임시 테이블, UPSERT를 실행했습니다.

| 관측 항목 | 값 |
|---|---:|
| 전체 실행 시간 | 206.945초 |
| 날짜 단위 거래 | 652건 |
| 승인된 실제 투구 | 882,451건 |
| 해당 실행에서 신규 삽입 | 880,872건 |
| 입력 투구 처리율 | 약 4,264구/초 |
| 날짜별 적재 시간 중앙값 | 약 0.304초 |
| KBO 선수 위치 50행 SQL | 1.705ms, 외부 ID·투수 경기·트래킹 PK 인덱스 사용 |
| 2025 KBO HH 21,746구 평균 SQL | 137.274ms, 병렬 실행 계획 |
| 두 리그 투구·트래킹·타구 테이블 크기 | 340,525,056 / 144,211,968 / 9,912,320 bytes |

전체 실행 전 검증용으로 첫 경기일 1,579구를 먼저 적재했습니다. 전체 실행에서 해당 날짜를 다시 읽었으며 기존 행은 그대로였습니다. 테이블 크기는 인덱스를 포함합니다. SQL 시간에는 HTTP 직렬화와 네트워크 지연이 포함되지 않습니다.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.pitch_id, t.plate_x_cm, t.plate_z_cm
FROM pitches p JOIN tracking_data t USING (pitch_id)
WHERE p.pitcher_id = (
    SELECT player_id FROM players
    WHERE league='KBO' AND source='kbo-playbyplay' AND external_id='54640'
)
ORDER BY p.game_id, p.at_bat_number, p.pitch_number
LIMIT 50;
```

최종 공유 메모리 설정에서 로컬 HTTP 응답을 한 번 예열하고 경로별 12회 순차 측정했습니다. 같은 환경에서 브라우저 검증도 실행했습니다. p95는 이 소표본에서 nearest-rank 최댓값입니다.

| API | 응답 행 | p50 | p95 |
|---|---:|---:|---:|
| KBO 시즌 전체 | 4 | 2,275.0ms | 4,827.0ms |
| KBO 2025 구단 | 10 | 420.0ms | 587.6ms |
| KBO 2025 HH 투수 | 23 | 122.1ms | 201.3ms |
| KBO 2026 HH 벡터 | 19 | 182.4ms | 293.0ms |
