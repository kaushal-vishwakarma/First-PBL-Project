import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import model_registry
from tests.test_ml import synthetic_daily
from ml.train import train_from_frame

client = TestClient(app)


def test_info_reports_not_trained_when_no_model(tmp_path, monkeypatch):
    monkeypatch.setattr(model_registry, "MODEL_DIR", tmp_path)
    r = client.get("/api/models/info")
    assert r.status_code == 200 and r.json()["trained"] is False
    assert client.get("/api/models/metrics").status_code == 404


def test_info_and_metrics_reflect_saved_model(tmp_path, monkeypatch):
    meta = train_from_frame(synthetic_daily(), out_dir=tmp_path, version="vapi")
    monkeypatch.setattr(model_registry, "MODEL_DIR", tmp_path)
    info = client.get("/api/models/info").json()
    chosen = meta["selected_model"]
    assert info["trained"] is True and info["version"] == "vapi" and info["model_name"] == chosen
    assert info["metrics"]["mae"] == pytest.approx(meta["metrics"]["test"][chosen]["mae"])
    full = client.get("/api/models/metrics").json()
    assert set(full["metrics"]["validation"]) == set(meta["metrics"]["validation"])
