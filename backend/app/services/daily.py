"""Hourly -> daily aggregation. Shared by the history API and (later) the ML pipeline,
so training data and displayed data are computed identically."""
import numpy as np
import pandas as pd

# A day needs at least this many valid hourly values for a variable, otherwise
# that variable is reported as missing (None) instead of a misleading partial value.
MIN_HOURS_PER_DAY = 18

HOURLY_VARS = {
    "t": "temperature_2m",
    "rh": "relative_humidity_2m",
    "p": "precipitation",
    "w": "wind_speed_10m",
    "ps": "surface_pressure",
}


def hourly_to_daily(hourly: dict) -> pd.DataFrame:
    df = pd.DataFrame({"time": pd.to_datetime(hourly["time"])})
    for short, name in HOURLY_VARS.items():
        df[short] = pd.to_numeric(pd.Series(hourly[name]), errors="coerce")
    df = df.drop_duplicates(subset="time")
    df["date"] = df["time"].dt.strftime("%Y-%m-%d")

    g = df.groupby("date")
    out = pd.DataFrame(
        {
            "tmax_c": g["t"].max(),
            "tmin_c": g["t"].min(),
            "tmean_c": g["t"].mean(),
            "humidity_pct": g["rh"].mean(),
            "precip_mm": g["p"].sum(min_count=1),
            "wind_kmh": g["w"].mean(),
            "pressure_hpa": g["ps"].mean(),
        }
    )
    counts = g[list(HOURLY_VARS)].count()
    source = {
        "tmax_c": "t", "tmin_c": "t", "tmean_c": "t", "humidity_pct": "rh",
        "precip_mm": "p", "wind_kmh": "w", "pressure_hpa": "ps",
    }
    for col, src in source.items():
        out.loc[counts[src] < MIN_HOURS_PER_DAY, col] = np.nan

    out = out.round(1).reset_index().rename(columns={"date": "time"})
    return out


def frame_to_lists(df: pd.DataFrame) -> dict:
    """DataFrame -> {column: [values]} with NaN converted to None (valid JSON)."""
    result = {}
    for col in df.columns:
        series = df[col]
        result[col] = series.astype(object).where(series.notna(), None).tolist()
    return result
