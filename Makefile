.PHONY: help up down db api etl test lint clean

help:
	@echo "make up      - 전체 스택 기동 (docker compose)"
	@echo "make down    - 전체 스택 종료"
	@echo "make db      - PostgreSQL만 기동"
	@echo "make api     - FastAPI 개발 서버"
	@echo "make etl     - ETL 실행 (START/END 날짜 인자)"
	@echo "make test    - 테스트"
	@echo "make clean   - 캐시 정리"

up:
	docker compose up -d

down:
	docker compose down

db:
	docker compose up -d db

api:
	cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

etl:
	python -m etl.run --start $(START) --end $(END)

test:
	pytest -q

clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	rm -rf .pytest_cache htmlcov .coverage
