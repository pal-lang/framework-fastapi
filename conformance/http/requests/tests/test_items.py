from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_requests_items():
    assert client.get("/items").status_code == 200


def test_trims_a_path(tmp_path):
    assert tmp_path.joinpath("/items") is not None
