import pytest
from conftest import TEST_DATABASE
from fastapi.testclient import TestClient

from app import database
from app.main import app

client = TestClient(app)

# A public profile: no login needed, and it opens the database.
PROFILE_URL = "/talents/00000000-0000-4000-8000-000000000000"


def test_health_returns_ok():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_a_database_that_does_not_answer_is_a_503(monkeypatch):
    monkeypatch.setattr(database, "DATABASE", TEST_DATABASE)
    monkeypatch.setattr(database, "PORT", 1)  # nothing listens here

    response = client.get(PROFILE_URL)

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


def test_a_missing_password_is_a_503(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DATABASE", TEST_DATABASE)
    monkeypatch.setattr(database, "BACKEND", tmp_path)  # no .env here
    monkeypatch.delenv("POSTGRES_PASSWORD", raising=False)

    response = client.get(PROFILE_URL)

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


@pytest.mark.parametrize("url", ["/players", "/players/batch?ids=1", "/players/1",
                                 "/players/1/similar"])
def test_the_pro_player_routes_are_gone(url):
    assert client.get(url).status_code == 404
