"""Shared calendar-day and observed-data version rules.

The live portal and alerts use Bangladesh calendar days. The observed-data
collections can be versioned so a Dhaka backfill never mixes with UTC-day
values while the old pipeline is still running.
"""
import os
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

DHAKA = ZoneInfo("Asia/Dhaka")

_COLLECTIONS = {
    "rain_history": ("rain_daily", "rain_daily_dhaka"),
    "rain_recent": ("rain_recent_daily", "rain_recent_daily_dhaka"),
    "river_history": ("river_discharge_daily", "river_discharge_daily_dhaka"),
    "river_forecast": ("river_discharge_daily", "river_discharge_daily_dhaka"),
}


def _version() -> str:
    try:
        from app.core.config import settings
        return settings.OBSERVED_DATA_VERSION
    except Exception:
        # Offline label scripts do not need a database configuration.
        return os.environ.get("OBSERVED_DATA_VERSION", "utc")


def is_dhaka() -> bool:
    return _version() == "dhaka"


def dhaka_today(now: datetime | None = None):
    return (now or datetime.now(timezone.utc)).astimezone(DHAKA).date()


def observed_today(now: datetime | None = None):
    moment = now or datetime.now(timezone.utc)
    return dhaka_today(moment) if is_dhaka() else moment.date()


def observed_collection(kind: str) -> str:
    utc_name, dhaka_name = _COLLECTIONS[kind]
    return dhaka_name if is_dhaka() else utc_name


def observed_timezone() -> str:
    return "Asia/Dhaka" if is_dhaka() else "UTC"


def observed_utc_offset() -> int:
    return 21600 if is_dhaka() else 0


def observed_day_basis() -> str:
    return "Asia/Dhaka" if is_dhaka() else "UTC"


def observed_issue_time() -> str:
    return "00:00 Bangladesh time" if is_dhaka() else "00:00 UTC"


def observed_labels_filename() -> str:
    return "district_flood_observations_dhaka.json" if is_dhaka() else "district_flood_observations.json"


def observed_cache_dirname() -> str:
    return ".cache_dhaka" if is_dhaka() else ".cache"


def observed_model_stem() -> str:
    return "flood_model_dhaka" if is_dhaka() else "flood_model"


def observed_model_readme_filename() -> str:
    return "README_dhaka.md" if is_dhaka() else "README.md"
