"""Cleaning and validation of daily records loaded from the database."""
import numpy as np
import pandas as pd

VALID_RANGES = {  # physically plausible bounds; values outside become missing (NaN)
    "tmax_c": (-60, 60), "tmin_c": (-60, 60), "tmean_c": (-60, 60),
    "humidity_pct": (0, 100), "precip_mm": (0, 1000), "wind_kmh": (0, 250), "pressure_hpa": (500, 1100),
}


def _num(x):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else float(x)


def clean_daily(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Returns (cleaned frame, data-quality report). Nothing is imputed."""
    out = df.copy()
    out["date"] = pd.to_datetime(out["date"])
    rows_in = len(out)
    out = out.drop_duplicates(subset=["location_id", "date"]).sort_values(["location_id", "date"]).reset_index(drop=True)

    out_of_range = {}
    for col, (lo, hi) in VALID_RANGES.items():
        bad = (out[col] < lo) | (out[col] > hi)
        out_of_range[col] = int(bad.sum())
        out.loc[bad, col] = np.nan

    inconsistent = out["tmin_c"] > out["tmax_c"]
    out.loc[inconsistent, ["tmin_c", "tmax_c", "tmean_c"]] = np.nan

    report = {
        "rows_in": rows_in,
        "duplicates_removed": rows_in - len(out),
        "out_of_range_values": out_of_range,
        "inconsistent_tmin_gt_tmax": int(inconsistent.sum()),
        "missing_by_column": {c: int(out[c].isna().sum()) for c in VALID_RANGES},
        "extremes": {c: {"min": _num(out[c].min()), "max": _num(out[c].max())} for c in VALID_RANGES},
    }
    return out, report
