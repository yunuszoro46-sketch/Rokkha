/**
 * District outlook: GET /outlook/districts/{pcode}.
 *
 * Live weather and river forecasts for the coming days (Open-Meteo best-match rain forecast, 16 days; GloFAS v4 river
 * flow, 30 days, with the ensemble spread). These are forecasts of rain and river flow, NOT a flood probability: the
 * flood model is validated only for the day it is issued. Each part can be unavailable on its own; nothing is
 * filled with zero and nothing falls back to simulated data.
 */

import { API_BASE, timedFetch } from "./common/client";
import type { Loaded } from "./alerts";

export interface RainDay { date: string; mm: number | null; chance: number | null }
export interface RiverDay {
  date: string; forecast: boolean; flow: number | null; median: number | null;
  p25: number | null; p75: number | null; min: number | null; max: number | null;
}

export interface OutlookRain {
  status: "available" | "unavailable"; source: string; reason?: string;
  days?: RainDay[]; total_5d?: number | null; total_15d?: number | null; missing_days?: number;
  heavy_days_5d?: string[]; heavy_days_15d?: string[]; very_heavy_days_15d?: string[]; heavy_rain_rule?: string;
}

export interface OutlookRiver {
  status: "available" | "unavailable"; source: string; reason?: string;
  site_id?: string; site_name?: string; link_class?: string; distance_km?: number | null; local?: boolean;
  days?: RiverDay[]; peak?: { date: string; median: number } | null; trend?: "rising" | "falling" | "steady" | null;
  comparison_note?: string;
  comparison_note_bn?: string;
}

export interface DistrictOutlook {
  district: { pcode: string; name: string; division: string };
  generated_at: string;
  rain: OutlookRain;
  river: OutlookRiver;
  signals: { heavy_rain_next_5_days: boolean; heavy_rain_next_15_days: boolean; local_river_rising: boolean; rain_known: boolean; river_known: boolean };
  is_flood_probability: false;
  limitations: string[];
  attribution: string[];
}

export async function getDistrictOutlook(pcode: string): Promise<Loaded<DistrictOutlook>> {
  try {
    const res = await timedFetch(`${API_BASE}/outlook/districts/${encodeURIComponent(pcode)}`);
    if (res.ok) return { kind: "ok", data: (await res.json()) as DistrictOutlook };
    return res.status === 404 ? { kind: "none" } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}
