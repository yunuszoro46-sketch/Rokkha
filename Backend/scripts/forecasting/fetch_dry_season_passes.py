"""
Satellite flood observations for December to March (build_gfm_labels.py collects April to November only).

Same measurement code, separate cache (data/labels/.cache_winter), so the live labels file never changes here.
Usage (from the Backend folder):  python scripts/forecasting/fetch_dry_season_passes.py 2025-01 2025-02 ...
With no months it only rebuilds data/labels/dry_season_observations.json from the cache. Months already cached are skipped, and streams with different months can run side by side.
"""

import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(BACKEND), str(BACKEND / "scripts")]

import httpx  # noqa: E402

import build_gfm_labels as labels  # noqa: E402

labels.CACHE_DIR = BACKEND / "data" / "labels" / ".cache_winter"
labels.OUTPUT_FILE = BACKEND / "data" / "labels" / "dry_season_observations.json"
labels.WORKERS = 6

if __name__ == "__main__":
    districts = labels.load_districts()
    with httpx.Client(timeout=60, headers={"User-Agent": "python-httpx"}) as client:
        for text in sys.argv[1:]:
            labels.fetch_month(client, *labels.parse_month(text), districts)
    labels.assemble(districts)
