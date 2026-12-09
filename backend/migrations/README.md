# 마이그레이션

초기 스키마는 `001_initial.sql` 입니다.

```bash
psql -h localhost -U bears -d bears_data_lab -f backend/migrations/001_initial.sql
```

Alembic 을 붙이면 이 디렉터리 아래 `versions/` 에 리비전을 추가합니다.
