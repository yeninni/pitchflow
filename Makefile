.PHONY: help up down db migrate api frontend contract etl test clean

API_PORT ?= 8100

help:
	@echo "make up      - PostgreSQL 개발 환경 기동"
	@echo "make down    - 전체 스택 종료"
	@echo "make db      - PostgreSQL만 기동"
	@echo "make migrate - Alembic 적용"
	@echo "make frontend - React 개발 서버"
	@echo "make contract - OpenAPI 계약 동기화 확인"
	@echo "make api     - FastAPI 개발 서버"
	@echo "make etl     - ETL 실행 (START/END 날짜 인자)"
	@echo "make test    - 테스트"
	@echo "make clean   - 캐시 정리"

up: db

down:
	docker compose down

db:
	docker compose up -d --wait db

migrate:
	alembic upgrade head

api:
	uvicorn backend.app.main:app --reload --host 127.0.0.1 --port $(API_PORT)

frontend:
	npm --prefix frontend run dev -- --host 0.0.0.0 --port 3000 --strictPort

contract:
	python -m contracts.export_openapi --check

etl:
	python -m etl.run --start $(START) --end $(END) $(foreach path,$(CSV),--csv "$(path)")

test:
	pytest -q

clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	rm -rf .pytest_cache htmlcov .coverage
