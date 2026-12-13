import joblib
import pandas as pd
import pytest

from ml.features import FEATURE_COLUMNS, build_training_frame, complete_rows
from ml.predict import ArtifactError, backtest, load_artifact, predict_next_day
from ml.preprocessing import clean_daily
from ml.train import train_from_frame
from tests.test_ml import synthetic_daily


@pytest.fixture
def trained(tmp_path):
    daily = synthetic_daily(locations=(1,))
    meta = train_from_frame(daily, out_dir=tmp_path, version="vcore")
    artifact = load_artifact(tmp_path / meta["model_file"])
    return daily, meta, artifact, tmp_path


def test_prediction_matches_manual_model_call(trained):
    daily, meta, artifact, _ = trained
    recent = daily.tail(14)
    out = predict_next_day(artifact, recent)
    # manual path: rebuild features independently and call the model directly
    from ml.features import latest_feature_row
    manual = float(artifact["model"].predict(latest_feature_row(recent)[FEATURE_COLUMNS])[0])
    assert out["value"] == pytest.approx(round(manual, 1))
    assert out["as_of_date"] == recent["date"].max().strftime("%Y-%m-%d")
    assert out["target_date"] == (recent["date"].max() + pd.Timedelta(days=1)).strftime("%Y-%m-%d")
    assert list(out["features"]) == FEATURE_COLUMNS


def test_prediction_rejects_incomplete_history(trained):
    _, _, artifact, _ = trained
    with pytest.raises(ValueError):
        predict_next_day(artifact, synthetic_daily(30, (1,)).tail(4))
    gappy = synthetic_daily(30, (1,)).tail(14).copy()
    gappy.iloc[-1, gappy.columns.get_loc("tmax_c")] = float("nan")
    with pytest.raises(ValueError):
        predict_next_day(artifact, gappy)


def test_feature_mismatch_is_refused(trained):
    _, meta, artifact, tmp_path = trained
    broken = dict(artifact, feature_columns=list(reversed(FEATURE_COLUMNS)))
    joblib.dump(broken, tmp_path / "broken.joblib")
    with pytest.raises(ArtifactError):
        load_artifact(tmp_path / "broken.joblib")


def test_backtest_reproduces_reported_test_metrics(trained):
    daily, meta, artifact, _ = trained
    test_start = meta["splits"]["test"][0]
    start = pd.Timestamp(test_start) - pd.Timedelta(days=10)
    result = backtest(artifact, test_start, daily[daily["date"] >= start])
    reported = meta["metrics"]["test"][meta["selected_model"]]
    assert result["n"] == reported["n"]
    assert result["model"]["mae"] == pytest.approx(reported["mae"])
    assert result["baseline"]["mae"] == pytest.approx(meta["metrics"]["test"]["persistence_baseline"]["mae"])
    assert all(row["date"] > test_start for row in result["series"])


def test_backtest_empty_when_no_rows(trained):
    daily, _, artifact, _ = trained
    assert backtest(artifact, "2999-01-01", daily)["n"] == 0
