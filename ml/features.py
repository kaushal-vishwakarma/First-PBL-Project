"""Feature engineering. The SAME code is used for training and (Step 7) for prediction,
so feature names, order, units and logic cannot drift apart.

Target: maximum temperature (°C) of the NEXT calendar day.
Every feature uses only information from day t or earlier (no future data)."""
import numpy as np
import pandas as pd

FEATURE_VERSION = "1"
HORIZON_DAYS = 1
TARGET_COLUMN = "target_tmax_next_day"
TARGET_DESCRIPTION = "Next-day maximum temperature (°C)"

FEATURE_COLUMNS = [
    "tmax_t", "tmax_lag1", "tmax_lag2", "tmax_lag3", "tmax_lag7",
    "tmin_t", "tmin_lag1",
    "tmax_roll3", "tmax_roll7",
    "humidity_t", "precip_t", "precip_roll3",
    "wind_t", "pressure_t", "pressure_change_1d",
    "doy_sin", "doy_cos",
]

REQUIRED_DAILY_COLUMNS = ["date", "tmax_c", "tmin_c", "humidity_pct", "precip_mm", "wind_kmh", "pressure_hpa"]


def _daily_index(daily: pd.DataFrame) -> pd.DataFrame:
    """One location -> consecutive calendar days (gaps become NaN rows), so shift(k) means k DAYS."""
    d = daily.copy()
    d["date"] = pd.to_datetime(d["date"])
    d = d.sort_values("date").drop_duplicates("date").set_index("date")
    return d.asfreq("D")


def build_features(daily: pd.DataFrame) -> pd.DataFrame:
    """daily: ONE location, columns REQUIRED_DAILY_COLUMNS. Returns FEATURE_COLUMNS indexed by date.
    Values are NaN where they cannot be computed (missing history)."""
    missing = [c for c in REQUIRED_DAILY_COLUMNS if c not in daily.columns]
    if missing:
        raise ValueError(f"Missing columns: {missing}")
    d = _daily_index(daily)
    f = pd.DataFrame(index=d.index)
    f["tmax_t"] = d["tmax_c"]
    for k in (1, 2, 3, 7):
        f[f"tmax_lag{k}"] = d["tmax_c"].shift(k)
    f["tmin_t"] = d["tmin_c"]
    f["tmin_lag1"] = d["tmin_c"].shift(1)
    f["tmax_roll3"] = d["tmax_c"].rolling(3, min_periods=3).mean()
    f["tmax_roll7"] = d["tmax_c"].rolling(7, min_periods=7).mean()
    f["humidity_t"] = d["humidity_pct"]
    f["precip_t"] = d["precip_mm"]
    f["precip_roll3"] = d["precip_mm"].rolling(3, min_periods=3).sum()
    f["wind_t"] = d["wind_kmh"]
    f["pressure_t"] = d["pressure_hpa"]
    f["pressure_change_1d"] = d["pressure_hpa"] - d["pressure_hpa"].shift(1)
    angle = 2 * np.pi * f.index.dayofyear.to_numpy() / 365.25
    f["doy_sin"] = np.sin(angle)
    f["doy_cos"] = np.cos(angle)
    return f[FEATURE_COLUMNS]


def build_training_frame(daily_all: pd.DataFrame) -> pd.DataFrame:
    """All locations (column location_id) -> features + target, indexed by date."""
    parts = []
    for loc_id, g in daily_all.groupby("location_id"):
        f = build_features(g)
        tmax = _daily_index(g)["tmax_c"]
        f[TARGET_COLUMN] = tmax.shift(-HORIZON_DAYS)  # value of the following day
        f.insert(0, "location_id", loc_id)
        parts.append(f)
    out = pd.concat(parts)
    out.index.name = "date"
    return out


def complete_rows(frame: pd.DataFrame) -> pd.DataFrame:
    """Keep rows with every feature and the target present (no imputation)."""
    return frame.dropna(subset=FEATURE_COLUMNS + [TARGET_COLUMN])


def latest_feature_row(daily_recent: pd.DataFrame) -> pd.DataFrame:
    """Inference: features for the LAST day of the supplied recent history (needs >= 8 days)."""
    f = build_features(daily_recent)
    last = f.iloc[[-1]]
    if last.isna().any(axis=1).iloc[0]:
        bad = [c for c in FEATURE_COLUMNS if pd.isna(last.iloc[0][c])]
        raise ValueError(f"Not enough complete recent data to build features (missing: {bad})")
    return last
