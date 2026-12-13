"""Chronological train / validation / test split (no shuffling).
A purge gap equal to the forecast horizon is removed before each boundary so a training
row's TARGET day never falls inside the next period."""
import pandas as pd


def compute_boundaries(dates: pd.Series, val_frac: float = 0.15, test_frac: float = 0.15) -> dict:
    uniq = sorted(pd.to_datetime(dates).dt.normalize().unique())
    n = len(uniq)
    if n < 30:
        raise ValueError("Not enough distinct dates to split.")
    val_start = uniq[int(n * (1 - val_frac - test_frac))]
    test_start = uniq[int(n * (1 - test_frac))]
    return {"val_start": pd.Timestamp(val_start), "test_start": pd.Timestamp(test_start)}


def assign_splits(dates: pd.Series, bounds: dict, horizon_days: int = 1) -> pd.Series:
    d = pd.to_datetime(dates).dt.normalize()
    gap = pd.Timedelta(days=horizon_days)
    labels = pd.Series(None, index=d.index, dtype=object)
    labels[d + gap < bounds["val_start"]] = "train"
    labels[(d >= bounds["val_start"]) & (d + gap < bounds["test_start"])] = "val"
    labels[d >= bounds["test_start"]] = "test"
    return labels  # None = purged rows
