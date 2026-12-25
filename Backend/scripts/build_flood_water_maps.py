"""
Pictures of real flood water for the public map, one per past flood, from data/flood/flood_grid.npz (~90 m, UNOSAT).

    python scripts/build_flood_water_maps.py

Writes Frontend/public/geo/water/<event>.png and index.json. Each picture is in web-map projection, about 280 m a pixel.
A pixel's strength is the share of its cells where satellites saw flood water, so small floods are never enlarged.
Grey means no satellite picture was analysed there: not looked at is not the same as dry.
"possible.png" is different: MODELLED depth in a 1-in-100-year river flood (JRC), not something that happened.
"""
import json
import struct
import zlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "Frontend" / "public" / "geo" / "water"
STEP = 3  # source cells per output pixel, each way

# palette index -> RGBA
NOT_LOOKED = 1
SHARES = [(0.10, (96, 165, 250, 150)), (0.35, (59, 130, 246, 205)), (0.65, (37, 99, 235, 235)), (1.01, (29, 78, 216, 250))]
DEPTHS = {1: (147, 197, 253, 215), 2: (59, 130, 246, 230), 3: (30, 64, 175, 240), 4: (30, 64, 175, 240)}  # 3 m and more read as one step


def png(path: Path, pixels: np.ndarray, palette: list[tuple]) -> None:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    h, w = pixels.shape
    packed = ((pixels[:, 0::2] << 4) | np.pad(pixels[:, 1::2], ((0, 0), (0, w % 2)))).astype(np.uint8)  # 4 bits a pixel
    raw = b"".join(b"\x00" + row.tobytes() for row in packed)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 4, 3, 0, 0, 0))
                     + chunk(b"PLTE", b"".join(bytes(c[:3]) for c in palette)) + chunk(b"tRNS", bytes(c[3] for c in palette))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def main() -> None:
    grid = np.load(ROOT / "Backend" / "data" / "flood" / "flood_grid.npz")
    a, _, west, _, e, north = grid["transform"]
    seen, wet, hazard = grid["observed_mask"], grid["flooded_mask"], grid["hazard"]
    rows, cols = seen.shape
    south, east = north + rows * e, west + cols * a

    w = cols // STEP
    east = west + w * STEP * a
    merc = lambda lat: np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))
    h = round((merc(north) - merc(south)) / np.radians(a * STEP))
    # Each output row starts at an even step in map projection; find the source rows it covers.
    edges = np.degrees(2 * np.arctan(np.exp(np.linspace(merc(north), merc(south), h + 1))) - np.pi / 2)
    first = np.clip(np.floor((edges[:-1] - north) / e).astype(int), 0, rows - 1)

    def pooled(mask: np.ndarray) -> np.ndarray:
        """Share of true cells in every output pixel."""
        across = mask[:, :w * STEP].reshape(rows, w, STEP).sum(axis=2, dtype=np.float32)
        total = np.vstack([np.zeros((1, w), np.float32), np.cumsum(across, axis=0, dtype=np.float64)])
        last = np.minimum(np.maximum(np.append(first[1:], rows), first + 1), rows)
        return ((total[last] - total[first]) / ((last - first)[:, None] * STEP)).astype(np.float32)

    districts = json.loads((ROOT / "Backend/data/flood/district_flood_history.json").read_text(encoding="utf-8"))
    events = {ev["event_id"]: ev for ev in districts["events"]}
    # Land is any cell some event, the hazard model or the permanent-water layer covers.
    land = pooled((seen > 0) | (hazard > 0)) >= 0.5

    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for bit, event_id in enumerate(grid["event_ids"]):
        looked, water = pooled((seen >> bit) & 1), pooled((wet >> bit) & 1)
        out = np.zeros((h, w), np.uint8)
        out[land & (looked < 0.5)] = NOT_LOOKED
        for i in range(len(SHARES) - 1, -1, -1):
            out[(water > 0.02) & (water < SHARES[i][0])] = 2 + i
        png(OUT / f"{event_id}.png", out, [(0, 0, 0, 0), (120, 113, 108, 70)] + [c for _, c in SHARES])
        ev = events[str(event_id)]
        index.append({"id": str(event_id), "file": f"/geo/water/{event_id}.png", "name": ev["name"], "start": ev["start"], "end": ev["end"],
                      "area_sqkm": round(ev["flooded_area_sqkm"]), "looked_share": round(float((looked[land] >= 0.5).mean()), 2)})

    depth = (hazard >> 3) & 7
    out = np.zeros((h, w), np.uint8)
    for cls in (1, 2, 3, 4):
        out[pooled((depth == cls) & (hazard < 64)) >= 0.3] = cls
    png(OUT / "possible.png", out, [(0, 0, 0, 0)] + [DEPTHS[c] for c in (1, 2, 3, 4)])

    (OUT / "index.json").write_text(json.dumps({
        "bounds": [round(float(v), 6) for v in (west, south, east, north)],
        "events": index,
        "possible": {"file": "/geo/water/possible.png", "return_period_years": 100},
        "attribution": "Flood water: UNOSAT (CC BY-SA). Modelled depth: JRC, © European Union.",
    }, indent=1), encoding="utf-8")
    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size // 1024, "KB")
    print(json.dumps(index, indent=0)[:3000])


if __name__ == "__main__":
    main()
