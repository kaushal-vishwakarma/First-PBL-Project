import math

from app.core.cache import TTLCache
from app.services.daily import MIN_HOURS_PER_DAY, frame_to_lists, hourly_to_daily


def make_hourly(days, temp_fn=lambda d, h: 20.0 + h, drop=None):
    """Synthetic TEST input (not shown to users). drop: set of (day, hour) set to None."""
    drop = drop or set()
    times, t, rh, p, w, ps = [], [], [], [], [], []
    for d in range(days):
        for h in range(24):
            times.append(f"2024-01-{d + 1:02d}T{h:02d}:00")
            missing = (d, h) in drop
            t.append(None if missing else temp_fn(d, h))
            rh.append(None if missing else 50.0)
            p.append(None if missing else 0.5)
            w.append(None if missing else 10.0)
            ps.append(None if missing else 1000.0)
    return {"time": times, "temperature_2m": t, "relative_humidity_2m": rh,
            "precipitation": p, "wind_speed_10m": w, "surface_pressure": ps}


def test_daily_values_computed_from_hourly():
    df = hourly_to_daily(make_hourly(2))
    assert list(df["time"]) == ["2024-01-01", "2024-01-02"]
    row = df.iloc[0]
    assert row["tmax_c"] == 43.0          # 20 + 23
    assert row["tmin_c"] == 20.0
    assert math.isclose(row["tmean_c"], 31.5)
    assert row["precip_mm"] == 12.0       # 24 * 0.5
    assert row["humidity_pct"] == 50.0


def test_day_with_too_many_missing_hours_becomes_missing():
    drop = {(0, h) for h in range(24 - MIN_HOURS_PER_DAY + 1)}  # one hour too many missing
    df = hourly_to_daily(make_hourly(2, drop=drop))
    assert math.isnan(df.iloc[0]["tmax_c"])
    assert not math.isnan(df.iloc[1]["tmax_c"])


def test_few_missing_hours_still_counts():
    df = hourly_to_daily(make_hourly(1, drop={(0, 3), (0, 4)}))
    assert not math.isnan(df.iloc[0]["tmean_c"])


def test_duplicate_timestamps_removed():
    data = make_hourly(1)
    for k in data:
        data[k] = data[k] + data[k][:5]  # repeat first five hours
    df = hourly_to_daily(data)
    assert df.iloc[0]["precip_mm"] == 12.0


def test_nan_becomes_none_for_json():
    df = hourly_to_daily(make_hourly(1, drop={(0, h) for h in range(24)}))
    lists = frame_to_lists(df)
    assert lists["tmax_c"] == [None]
    assert lists["time"] == ["2024-01-01"]


def test_cache_expiry_and_clear():
    c = TTLCache()
    c.set("a", 1, ttl_seconds=60)
    assert c.get("a") == 1
    c.set("b", 2, ttl_seconds=-1)   # already expired
    assert c.get("b") is None
    c.clear()
    assert c.get("a") is None


def test_cache_evicts_when_full():
    c = TTLCache(maxsize=2)
    c.set("a", 1, 10)
    c.set("b", 2, 20)
    c.set("c", 3, 30)
    assert c.get("c") == 3 and len([k for k in "abc" if c.get(k) is not None]) == 2
