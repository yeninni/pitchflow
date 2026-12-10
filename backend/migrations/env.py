from alembic import context

from backend.app.db import engine


def run_migrations():
    if context.is_offline_mode():
        context.configure(url=engine.url, dialect_opts={"paramstyle": "named"})
        with context.begin_transaction():
            context.run_migrations()
        return
    connection = context.config.attributes.get("connection")
    if connection is not None:
        migrate(connection)
    else:
        with engine.connect() as connection:
            migrate(connection)


def migrate(connection):
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()


run_migrations()
