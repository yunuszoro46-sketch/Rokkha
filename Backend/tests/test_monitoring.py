"""
Request monitoring (app/core/monitoring.py): failures are counted and get a reference, and nothing personal is kept.
"""

import json

import pytest

from app.core.config import settings
from app.core.monitoring import monitor
from app.main import app
from tests.test_api_rescue import ADMIN, account

SECRET = "01700-000009"
ORIGIN = {"Origin": settings.CORS_ORIGINS[0]}


@pytest.fixture(autouse=True)
def fresh():
    monitor.reset()
    yield
    monitor.reset()


@pytest.fixture
def broken_route():
    path = "/api/v1/test-broken/{person}"

    async def broken(person: str):
        raise RuntimeError(f"could not reach {person}")

    app.add_api_route(path, broken)
    route = app.router.routes[-1]
    yield path
    app.router.routes.remove(route)


def test_an_unexpected_error_gets_a_reference_and_no_details(client, broken_route):
    answer = client.get(f"/api/v1/test-broken/{SECRET}", headers=ORIGIN)
    seen = monitor.snapshot()
    assert answer.status_code == 500
    assert seen["server_errors"] == 1
    assert seen["recent_errors"][0]["reference"] in answer.json()["detail"]
    assert SECRET not in answer.text and "RuntimeError" not in answer.text
    # The website can read the answer, and it keeps the browser protections.
    assert answer.headers["access-control-allow-origin"] == ORIGIN["Origin"]
    assert answer.headers["x-content-type-options"] == "nosniff"


def test_only_the_route_pattern_is_kept(client, broken_route):
    client.get(f"/api/v1/test-broken/{SECRET}?q={SECRET}")
    client.get(f"/no-such-page/{SECRET}")
    seen = json.dumps(monitor.snapshot(), default=str)
    assert SECRET not in seen
    assert f"GET {broken_route}" in seen


def test_normal_answers_and_refusals_are_not_server_errors(client):
    client.get("/api/v1/health")
    client.get("/no-such-page")
    seen = monitor.snapshot()
    assert seen["requests"] == 2 and seen["server_errors"] == 0
    assert seen["by_status"] == {"2xx": 1, "4xx": 1}
    assert seen["response_ms"]["median"] is not None


def test_only_an_admin_can_read_it(client):
    assert client.get(f"{ADMIN}/system-health").status_code == 401
    body = client.get(f"{ADMIN}/system-health", headers=account(client, "admin@example.org", "admin")).json()
    assert body["application_errors"]["available"] is True


def test_memory_stays_bounded():
    for i in range(3000):
        monitor.record("GET /x", 500, 5000)
        monitor.record_error(str(i), "GET /x", ValueError())
    seen = monitor.snapshot()
    assert len(monitor.times) == 1000 and len(seen["recent_errors"]) == 20
    assert seen["recent_errors"][0]["reference"] == "2999" and seen["slow_requests"] == 3000
