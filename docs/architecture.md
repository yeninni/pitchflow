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
