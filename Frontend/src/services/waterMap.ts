// Rain and rivers for the animated map: GET /outlook/water-map (the days ahead, or a real past flood).
// Missing values stay missing: nothing here is filled in, and nothing falls back to made-up data.
import { API_BASE, timedFetch } from "./common/client";

export type Trend = "rising" | "falling" | "steady" | null;
export interface RiverDay { trend: Trend; change_pct: number | null; flow_m3s: number | null; fuller_than_pct: number | null }
export interface RiverSite {
  site_id: string; name: string; river: string | null; district_pcode: string; lng: number; lat: number;
  days: Record<string, RiverDay>;
}
/** `named` is false when the date was chosen from the calendar and belongs to no known flood. */
export interface PastFlood { id: string; day: string; name: string; name_bn: string; named?: boolean }
export interface WaterMapData {
  mode: "live" | "replay";
  flood: PastFlood | null;
  floods: PastFlood[];
  /** The first and last past day that can be opened. */
  dates?: { first: string; last: string } | null;
  today: string;
  status: "available" | "unavailable";
  stale: boolean;
  updated_at: string | null;
  days: string[];
  /** day -> district pcode -> mm */
  rain: Record<string, Record<string, number>>;
  rivers: RiverSite[];
  sources: { rain: string; rivers: string };
}

export async function getWaterMap(flood: string | null): Promise<WaterMapData> {
  const res = await timedFetch(`${API_BASE}/outlook/water-map${flood ? `?flood=${encodeURIComponent(flood)}` : ""}`);
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as WaterMapData;
}

export interface WaterPicture { id: string; file: string; name: string; start: string; end: string; area_sqkm: number; looked_share: number }
export interface WaterPictures {
  bounds: [number, number, number, number];
  events: WaterPicture[];
  possible: { file: string; return_period_years: number };
  attribution: string;
}
let pictures: Promise<WaterPictures> | null = null;
/** Satellite pictures of past flood water (Backend/scripts/build_flood_water_maps.py). */
export function getWaterPictures(): Promise<WaterPictures> {
  pictures ??= fetch("/geo/water/index.json").then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  });
  pictures.catch(() => { pictures = null; });
  return pictures;
}
