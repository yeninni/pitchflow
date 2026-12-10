# PostgreSQL 마이그레이션

저장소 루트에서 환경 변수 또는 `.env`를 설정한 뒤 실행합니다.

```bash
alembic upgrade head
alembic current
```

`0001`은 초기 SQL을 버전 관리하고 `0002`는 원본 추적, 중복 건수, 품질 조회 인덱스와 상태 제약을 추가합니다. 기존 SQL로 초기화한 개발 DB에도 Alembic을 적용할 수 있습니다. 변경 시 새로운 리비전을 추가합니다.
