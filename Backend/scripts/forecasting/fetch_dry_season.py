"""
Dry-season inputs the project never collected: December to March rain (ERA5) and the river-flow gaps of
2025-26 (GloFAS), both from Open-Meteo, at exactly the points and models the stored history uses.

Writes data/ml/dry_season/rain.json and river.json ({site_id: {day: value}}). It never touches the database:
scripts/forecasting/refit_all_years.py merges these files with the stored March-November series. An interrupted
run continues where it stopped. Free-tier limits are respected (one request per pause).

Usage (from the Backend folder):  python scripts/forecasting/fetch_dry_season.py
"""

import json
import sys
import time
from pathlib import Path

import httpx

BACKEND = Path(__file__).resolve().parents[2]
OUT = BACKEND / "data" / "ml" / "dry_season"
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
FLOOD = "https://flood-api.open-meteo.com/v1/flood"
SITES = json.loads((BACKEND / "data" / "ingestion" / "sites.json").read_text())["sites"]
CHUNK = 16


def get(client, url, params):
    for attempt in range(8):
        try:
            response = client.get(url, params=params)
            if response.status_code == 200:
                body = response.json()
                return body if isinstance(body, list) else [body]
            problem = f"HTTP {response.status_code} {response.text[:120]}"
            if response.status_code not in (429, 500, 502, 503, 504):
                raise SystemExit(problem)
        except httpx.TransportError as error:
            problem = repr(error)
        print("  waiting:", problem, flush=True)
        time.sleep(65 if attempt < 4 else 900)
    raise SystemExit("The source kept failing; run again later to continue.")


def fetch(client, url, variable, extra, sites, periods, path, pause):
    stored = json.loads(path.read_text()) if path.exists() else {"done": [], "series": {}}
    for start, end in periods:
        for i in range(0, len(sites), CHUNK):
            part = sites[i:i + CHUNK]
            key = f"{start}|{i}"
            if key in stored["done"]:
                continue
            answers = get(client, url, {
                "latitude": ",".join(f"{s['location']['coordinates'][1]:.5f}" for s in part),
                "longitude": ",".join(f"{s['location']['coordinates'][0]:.5f}" for s in part),
                "daily": variable, "start_date": start, "end_date": end, "timezone": "UTC", **extra,
            })
            if len(answers) != len(part):
                raise SystemExit("The source answered for a different number of places than asked.")
            for site, answer in zip(part, answers):
                series = stored["series"].setdefault(site["site_id"], {})
                series.update({d: v for d, v in zip(answer["daily"]["time"], answer["daily"][variable]) if v is not None})
            stored["done"].append(key)
            path.write_text(json.dumps(stored))
            time.sleep(pause)
        print(variable, start, end, "done", flush=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    districts = [s for s in SITES if s["kind"] == "district"]
    rivers = [s for s in SITES if s["kind"] == "river"]
    print(len(districts), "rain points,", len(rivers), "river points")
    with httpx.Client(timeout=120, headers={"User-Agent": "python-httpx"}) as client:
        fetch(client, FLOOD, "river_discharge", {}, rivers,
              [("2024-12-01", "2025-03-31"), ("2025-12-01", "2026-03-31")], OUT / "river.json", 5)
        # December of one year to the end of February of the next; March to November is stored already.
        winters = [("2016-01-01", "2016-02-29")] + [(f"{y}-12-01", f"{y + 1}-02-28") for y in range(2016, 2026)]
        winters += [("2020-02-29", "2020-02-29"), ("2024-02-29", "2024-02-29")]  # leap days
        fetch(client, ARCHIVE, "precipitation_sum", {"models": "era5"}, districts, winters, OUT / "rain.json", 5)


if __name__ == "__main__":
    sys.exit(main())
