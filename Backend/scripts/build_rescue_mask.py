"""Everything outside Bangladesh, for the rescue maps (Frontend/public/geo/rescue-mask.json).

public/geo/mask.json is simplified to about 200 m, which is fine for the national maps. The rescue maps zoom to single
streets, so this one is joined from the finer upazila boundaries and kept within about 35 m. The channels between the coastal
islands count as inside: rescue boats use them.

"names" in the file is a much lighter outline. The map tests every town name against it, which is slow with the full one.

    python -m scripts.build_rescue_mask      (from Backend/)
"""
import json
from pathlib import Path

import shapely
from shapely.geometry import box, shape

BACKEND = Path(__file__).resolve().parents[1]
SOURCE = BACKEND / "data" / "boundaries" / "bangladesh_upazilas.geojson"
OUT = BACKEND.parent / "Frontend" / "public" / "geo" / "rescue-mask.json"
COAST = box(89.3, 21.2, 91.95, 22.95)  # away from the borders with India and Myanmar
CHANNEL = 0.08  # degrees: channels up to about 16 km wide are closed
WORLD = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]


def country() -> shapely.Geometry:
    parts = [shape(f["geometry"]).buffer(0) for f in json.loads(SOURCE.read_text())["features"]]
    # A hair of buffer closes the slivers between neighbours.
    land = shapely.union_all(parts).buffer(0.00005)
    channels = land.intersection(COAST).buffer(CHANNEL).buffer(-CHANNEL).intersection(COAST)
    return shapely.union_all([land, channels]).simplify(0.0003).buffer(0)


def outlines(area: shapely.Geometry, decimals: int) -> list:
    parts = area.geoms if area.geom_type == "MultiPolygon" else [area]
    return [[[round(x, decimals), round(y, decimals)] for x, y in p.exterior.coords] for p in parts]


def main() -> None:
    whole = country()
    rings = [ring[::-1] for ring in outlines(whole, 5)]
    names = outlines(whole.simplify(0.008), 3)
    mask = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [WORLD, *rings]}}],
            "names": {"type": "MultiPolygon", "coordinates": [[ring] for ring in names]}}
    OUT.write_text(json.dumps(mask, separators=(",", ":")))
    print(f"{OUT.name}: {len(rings)} parts, {sum(map(len, rings))} points ({sum(map(len, names))} for names), {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
