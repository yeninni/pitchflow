from datetime import date
import os
from pathlib import Path
from uuid import uuid4

import pandas as pd
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from etl.collect import SourceBatch


@pytest.fixture
def day():
    return date(2025, 4, 1)


@pytest.fixture
def synthetic():
    return pd.read_csv(Path(__file__).with_name("fixtures") / "synthetic_statcast.csv")


@pytest.fixture
def batch():
    return lambda frame: SourceBatch(frame, "synthetic test fixture", "0" * 64)


@pytest.fixture
def pg_sessions(monkeypatch):
    if os.getenv("RUN_DB_TESTS") != "1":
        pytest.skip("set RUN_DB_TESTS=1 to run against PostgreSQL")
    from alembic import command
    from alembic.config import Config
    from backend.app.db import engine
    from etl import run

    schema = f"pitchflow_test_{uuid4().hex}"
    with engine.begin() as conn:
        conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
    isolated = create_engine(engine.url, connect_args={"options": f"-c search_path={schema}"})
    try:
        with isolated.connect() as conn:
            config = Config("alembic.ini")
            config.attributes["connection"] = conn
            command.upgrade(config, "head")
        sessions = sessionmaker(bind=isolated)
        monkeypatch.setattr(run, "SessionLocal", sessions)
        yield sessions
    finally:
        isolated.dispose()
        with engine.begin() as conn:
            conn.exec_driver_sql(f"DROP SCHEMA {schema} CASCADE")
