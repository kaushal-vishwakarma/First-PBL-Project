"""Create all tables.  Run from the backend folder:  python -m app.database.init_db"""
from sqlalchemy import inspect

import app.models  # noqa: F401  (registers the tables)
from app.database.session import Base, engine


def init_db() -> list[str]:
    Base.metadata.create_all(engine)  # safe to run repeatedly
    return sorted(inspect(engine).get_table_names())


if __name__ == "__main__":
    print("Database ready. Tables:", ", ".join(init_db()))
