import json

import joblib
import numpy as np
import pandas as pd
import pytest

from ml.evaluate import regression_metrics
from ml.features import (FEATURE_COLUMNS, HORIZON_DAYS, TARGET_COLUMN, build_features,
                         build_training_frame, complete_rows, latest_feature_row)
from ml.preprocessing import clean_daily
from ml.splits import assign_splits, compute_boundaries
from ml.train import BASELINE, train_from_frame


def synthetic_daily(days=1500, locations=(1, 2), seed=0):
    """Synthetic TEST data only (seasonal curve + noise). Never shown to users."""
    rng = np.random.default_rng(seed)
    dates = pd.date_range("2018-01-01", periods=days, freq="D")
    frames = []
    for loc in locations:
        base = 28 + 3 * loc + 6 * np.sin(2 * np.pi * (dates.dayofyear - 100) / 365.25)
        tmax = base + np.cumsum(rng.normal(0, 0.4, days)) * 0.2 + rng.normal(0, 1.0, days)
        frames.append(pd.DataFrame({
            "location_id": loc, "date": dates, "tmax_c": tmax, "tmin_c": tmax - 9 + rng.normal(0, 0.5, days),
            "tmean_c": tmax - 4, "humidity_pct": rng.uniform(30, 90, days), "precip_mm": rng.exponential(2, days),
            "wind_kmh": rng.uniform(3, 20, days), "pressure_hpa": 950 + rng.normal(0, 3, days),
        }))
    return pd.concat(frames, ignore_index=True)


# ---------- features ----------
def test_feature_columns_and_order_are_fixed():
    f = build_features(synthetic_daily(60, (1,)))
    assert list(f.columns) == FEATURE_COLUMNS


def test_features_do_not_use_future_data():
    df = synthetic_daily(60, (1,))
    original = build_features(df)
    changed = df.copy()
    changed.loc[changed["date"] > pd.Timestamp("2018-01-30"), ["tmax_c", "tmin_c", "precip_mm", "pressure_hpa"]] = 999.0
    after = build_features(changed)
    cutoff = pd.Timestamp("2018-01-30")
    pd.testing.assert_frame_equal(original.loc[:cutoff], after.loc[:cutoff])


def test_target_is_next_days_tmax():
    df = synthetic_daily(40, (1,))
    frame = build_training_frame(df)
    d0, d1 = pd.Timestamp("2018-01-10"), pd.Timestamp("2018-01-11")
    tmax = df.set_index("date")["tmax_c"]
    assert frame.loc[d0, TARGET_COLUMN] == pytest.approx(tmax[d1])


def test_missing_calendar_day_invalidates_dependent_rows():
    df = synthetic_daily(40, (1,))
    df = df[df["date"] != pd.Timestamp("2018-01-20")]
    frame = build_training_frame(df)
    complete = complete_rows(frame)
    assert pd.Timestamp("2018-01-20") not in complete.index
    assert pd.Timestamp("2018-01-21") not in complete.index  # its lag-1 and target chain is broken


def test_latest_feature_row_requires_enough_history():
    df = synthetic_daily(40, (1,))
    assert latest_feature_row(df).shape == (1, len(FEATURE_COLUMNS))
    with pytest.raises(ValueError):
        latest_feature_row(df.tail(3))


# ---------- preprocessing ----------
def test_cleaning_removes_duplicates_and_flags_bad_values():
    df = synthetic_daily(10, (1,))
    df = pd.concat([df, df.iloc[[0]]], ignore_index=True)  # duplicate row
    df.loc[2, "humidity_pct"] = 150          # impossible
    df.loc[3, ["tmin_c", "tmax_c"]] = [30, 20]  # tmin > tmax
    cleaned, report = clean_daily(df)
    assert report["duplicates_removed"] == 1
    assert report["out_of_range_values"]["humidity_pct"] == 1
    assert report["inconsistent_tmin_gt_tmax"] == 1
    assert cleaned["humidity_pct"].isna().sum() == 1


# ---------- splits ----------
def test_split_is_chronological_with_purge_gap():
    dates = pd.Series(pd.date_range("2020-01-01", periods=1000, freq="D"))
    b = compute_boundaries(dates)
    labels = assign_splits(dates, b, HORIZON_DAYS)
    train, val, test = (dates[labels == s] for s in ("train", "val", "test"))
    assert train.max() < val.min() <= val.max() < test.min()
    assert train.max() + pd.Timedelta(days=HORIZON_DAYS) < b["val_start"]
    assert val.max() + pd.Timedelta(days=HORIZON_DAYS) < b["test_start"]


# ---------- metrics ----------
def test_metrics_known_values():
    m = regression_metrics([1, 2, 3], [1, 2, 5])
    assert m["mae"] == pytest.approx(2 / 3)
    assert m["rmse"] == pytest.approx(np.sqrt(4 / 3))
    assert m["n"] == 3


# ---------- end-to-end training ----------
def test_training_saves_artifacts_and_metrics_match_saved_model(tmp_path):
    daily = synthetic_daily()
    meta = train_from_frame(daily, out_dir=tmp_path, version="vtest")

    assert (tmp_path / "model_vtest.joblib").exists() and (tmp_path / "active.json").exists()
    assert meta["selected_model"] in {"linear_regression", "random_forest", "gradient_boosting"}
    assert set(meta["metrics"]["test"]) == {BASELINE, "linear_regression", "random_forest", "gradient_boosting"}

    # chronological order of the reported periods
    sp = meta["splits"]
    assert sp["train"][1] < sp["validation"][0] <= sp["validation"][1] < sp["test"][0]

    # recompute the TEST metric independently from the saved model
    artifact = joblib.load(tmp_path / "model_vtest.joblib")
    assert artifact["feature_columns"] == FEATURE_COLUMNS
    cleaned, _ = clean_daily(daily)
    frame = complete_rows(build_training_frame(cleaned)).reset_index()
    test = frame[frame["date"] >= pd.Timestamp(sp["test"][0])]
    pred = artifact["model"].predict(test[artifact["feature_columns"]])
    recomputed = regression_metrics(test[TARGET_COLUMN], pred)
    assert recomputed["mae"] == pytest.approx(meta["metrics"]["test"][meta["selected_model"]]["mae"])
    assert json.loads((tmp_path / "model_vtest.json").read_text())["version"] == "vtest"


def test_training_refuses_tiny_datasets(tmp_path):
    with pytest.raises(ValueError):
        train_from_frame(synthetic_daily(40, (1,)), out_dir=tmp_path)


def test_prediction_range_is_stored_and_its_coverage_is_real(tmp_path):
    daily = synthetic_daily()
    meta = train_from_frame(daily, out_dir=tmp_path, version="vint")
    iv = meta["interval"]
    assert iv["level"] == 0.8 and iv["lower_offset"] < iv["upper_offset"] and 0.0 <= iv["test_coverage"] <= 1.0

    # recompute the test coverage independently from the saved model
    artifact = joblib.load(tmp_path / "model_vint.joblib")
    cleaned, _ = clean_daily(daily)
    frame = complete_rows(build_training_frame(cleaned)).reset_index()
    test = frame[frame["date"] >= pd.Timestamp(meta["splits"]["test"][0])]
    pred = artifact["model"].predict(test[artifact["feature_columns"]])
    y = test[TARGET_COLUMN].to_numpy()
    inside = ((y >= pred + iv["lower_offset"]) & (y <= pred + iv["upper_offset"])).mean()
    assert inside == pytest.approx(iv["test_coverage"])
