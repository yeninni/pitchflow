# 아키텍처

```mermaid
flowchart TD
    A[Baseball Savant CSV] --> B[출처 어댑터 및 날짜 분할]
    K[KBO 고정 Parquet 또는 승인 CSV] --> B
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

원본 보존 → 표준화 → 검증 → 트랜잭션 적재 → 집계 API → 화면 표시 순서로 구현합니다.

실제 데이터가 없는 경우 빈 상태를 표시하고, 가상 데이터를 실제 결과처럼 표시하지 않습니다.

## 분석 화면의 데이터 경로

계산은 `backend/app/services`의 `tunneling.py`, `scouting.py`, `quality_catalog.py`에 한 번만 정의합니다. 로컬 모드는 FastAPI가, 공개 모드는 `etl/export_analysis.py`가 같은 함수를 호출해 같은 모양의 JSON을 만듭니다. 기준 거리를 바꾸며 다시 계산해야 하는 터널링만 `frontend/src/analysis/tunneling.js`에 옮겼고, 테스트에서 모든 공개 구종 쌍을 Python 결과와 대조합니다.

```text
PostgreSQL ── services ── FastAPI ─────────┐
                 │                         ├─ api/analysis.js ─ Pitch Lab, Scouting Report, Data Quality
공개 TrackMan ── export_analysis ─ public/data ┘
```
