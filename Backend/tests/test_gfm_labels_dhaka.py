"""
Pure tests for the Bangladesh-day satellite label handling (no network, no
raster fetch):

- scripts/build_gfm_labels.py converts each STAC acquisition datetime to the
  observation day (Asia/Dhaka when OBSERVED_DATA_VERSION=dhaka, the legacy
  UTC day otherwise) before grouping passes;
- the cache directory, the output file and the API repository's label file
  follow the shared app.modules.day_calendar helpers, so the dhaka and utc
  pipelines never read each other's labels.

The labels script is imported only to reach its pure helpers; like
test_gfm_label_counting.py it needs rasterio for the import.
"""

import importlib.util
from pathlib import Path

import pytest

from app.core.config import settings
from app.modules.day_calendar import (
    observed_cache_dirname,
    observed_day_basis,
    observed_labels_filename,
)

pytest.importorskip("rasterio")  # the labels script imports rasterio at module level

BACKEND = Path(__file__).resolve().parent.parent
SCRIPT = BACKEND / "scripts" / "build_gfm_labels.py"
REPOSITORY = BACKEND / "app" / "modules" / "geospatial" / "repository.py"


def load_module(name, path):
    """Execute a file as a fresh module (not registered in sys.modules)."""
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gfm = load_module("build_gfm_labels", SCRIPT)


# ==========================================
# Acquisition datetime -> observation day
# ==========================================

# Dhaka is UTC+6: a pass at 19:30 UTC is already 01:30 the next day in Dhaka.

def test_utc_basis_keeps_the_utc_date():
    assert gfm.acquisition_day("2022-05-23T19:30:00Z", dhaka=False) == "2022-05-23"


def test_dhaka_basis_moves_a_late_utc_evening_pass_to_the_next_day():
    assert gfm.acquisition_day("2022-05-23T19:30:00Z", dhaka=True) == "2022-05-24"


def test_dhaka_basis_keeps_a_morning_utc_pass_on_the_same_day():
    # 06:00 UTC = 12:00 in Dhaka, same calendar day in both bases.
    assert gfm.acquisition_day("2022-05-23T06:00:00Z", dhaka=True) == "2022-05-23"
    assert gfm.acquisition_day("2022-05-23T06:00:00Z", dhaka=False) == "2022-05-23"


def test_dhaka_basis_crosses_the_year_boundary():
    # 31 Dec 18:30 UTC is 1 Jan 00:30 in Dhaka.
    assert gfm.acquisition_day("2022-12-31T18:30:00Z", dhaka=True) == "2023-01-01"
    assert gfm.acquisition_day("2022-12-31T18:30:00Z", dhaka=False) == "2022-12-31"


def test_acquisition_day_accepts_offset_and_naive_datetimes():
    assert gfm.acquisition_day("2022-05-23T19:30:00+00:00", dhaka=True) == "2022-05-24"
    # A datetime without a timezone is read as UTC (STAC always carries one).
    assert gfm.acquisition_day("2022-05-23T19:30:00", dhaka=True) == "2022-05-24"


def test_acquisition_day_defaults_to_the_configured_version(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "dhaka")
    assert gfm.acquisition_day("2022-05-23T19:30:00Z") == "2022-05-24"

    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "utc")
    assert gfm.acquisition_day("2022-05-23T19:30:00Z") == "2022-05-23"


# ==========================================
# Method metadata says which day basis was used
# ==========================================

def test_day_basis_label_says_bangladesh_day_for_dhaka(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "dhaka")
    assert gfm.day_basis_label() == "Bangladesh day (Asia/Dhaka)"


def test_day_basis_label_says_utc_for_the_legacy_version(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "utc")
    assert gfm.day_basis_label() == "UTC day"


# ==========================================
# Path selection per observed-data version
# ==========================================

def test_shared_helpers_choose_dhaka_paths(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "dhaka")
    assert observed_labels_filename() == "district_flood_observations_dhaka.json"
    assert observed_cache_dirname() == ".cache_dhaka"
    assert observed_day_basis() == "Asia/Dhaka"


def test_shared_helpers_keep_legacy_paths_for_utc(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "utc")
    assert observed_labels_filename() == "district_flood_observations.json"
    assert observed_cache_dirname() == ".cache"
    assert observed_day_basis() == "UTC"


def test_script_uses_dhaka_cache_and_output_file(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "dhaka")
    module = load_module("build_gfm_labels_dhaka", SCRIPT)
    assert module.CACHE_DIR == module.LABELS_DIR / ".cache_dhaka"
    assert module.OUTPUT_FILE == module.LABELS_DIR / "district_flood_observations_dhaka.json"


def test_script_keeps_legacy_cache_and_output_file_for_utc(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "utc")
    module = load_module("build_gfm_labels_utc", SCRIPT)
    assert module.CACHE_DIR == module.LABELS_DIR / ".cache"
    assert module.OUTPUT_FILE == module.LABELS_DIR / "district_flood_observations.json"


def test_repository_label_file_follows_the_shared_helper():
    from app.modules.geospatial import repository

    assert repository.SATELLITE_OBSERVATIONS_FILE == (
        repository.DATA_DIR / "labels" / observed_labels_filename()
    )


def test_repository_chooses_the_label_file_per_version(monkeypatch):
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "dhaka")
    dhaka_repo = load_module("geospatial_repository_dhaka", REPOSITORY)
    assert dhaka_repo.SATELLITE_OBSERVATIONS_FILE.name == "district_flood_observations_dhaka.json"

    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "utc")
    utc_repo = load_module("geospatial_repository_utc", REPOSITORY)
    assert utc_repo.SATELLITE_OBSERVATIONS_FILE.name == "district_flood_observations.json"
