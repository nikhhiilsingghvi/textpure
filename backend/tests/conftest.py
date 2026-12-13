import os
import tempfile

# Must be set before the app is imported. Set TEST_DATABASE_URL to run against PostgreSQL.
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")
os.environ["STRIPE_SECRET_KEY"] = ""

import pytest
from fastapi.testclient import TestClient

from app.db import Base, engine, init_db
from app.main import app
from app.security import limiter

HEADERS = {"X-Requested-With": "textpure"}


@pytest.fixture(autouse=True)
def fresh_database():
    Base.metadata.drop_all(engine)
    init_db()
    limiter.hits.clear()
    yield


@pytest.fixture
def client():
    return TestClient(app, headers=HEADERS)


@pytest.fixture
def make_client():
    return lambda: TestClient(app, headers=HEADERS)
