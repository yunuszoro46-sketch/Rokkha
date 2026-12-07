"use client";

// Simulated flood zones for route safety (lib/routeSafety.ts), from today's
// district forecast and where people are waiting. The district shapes and the
// forecast are downloaded once per page; the zones are recomputed only when
// the set of places with people waiting changes.

import { useEffect, useMemo, useState } from "react";
import { getPredictions } from "@/services/api";
import { dhakaToday } from "@/lib/dates";
import { hazardZones, type DistrictForecast, type HazardZone, type NeedSpot } from "@/lib/routeSafety";
import { loadDistricts } from "../map/geoData";
import { useOpsState } from "./useOpsState";

type Districts = { features: { properties?: { pcode?: string } | null; geometry: { type: string; coordinates: unknown } | null }[] };

let forecastOnce: Promise<Map<string, DistrictForecast>> | null = null;
function loadForecast(day: string): Promise<Map<string, DistrictForecast>> {
  if (!forecastOnce) {
    forecastOnce = getPredictions(day)
      .then((list) => new Map(list.map((p) => [p.pcode, { pcode: p.pcode, probability: p.status === "predicted" ? p.probability : null, alert_level: p.alert_level }])))
      .catch(() => new Map());
  }
  return forecastOnce;
}

export interface Hazards {
  zones: HazardZone[];
  /** District pcode → 0-1 risk used, for the district tint and labels. */
  forecast: Map<string, DistrictForecast>;
  day: string;
  ready: boolean;
}

export function useHazards(): Hazards {
  const { state } = useOpsState();
  const [day] = useState(dhakaToday);
  const [districts, setDistricts] = useState<Districts | null>(null);
  const [forecast, setForecast] = useState<Map<string, DistrictForecast> | null>(null);

  useEffect(() => {
    let alive = true;
    loadDistricts().then((d) => alive && setDistricts(d as unknown as Districts)).catch(() => {});
    loadForecast(day).then((f) => alive && setForecast(f));
    return () => {
      alive = false;
    };
  }, [day]);

  const spots: NeedSpot[] = useMemo(() => {
    const areas = state?.areas ?? [];
    return areas
      .filter((a) => a.waiting > 0)
      .map((a) => {
        const full = a as { center?: { lng: number; lat: number }; district_pcode?: string | null };
        return full.center ? { id: a.pcode, district: full.district_pcode || a.pcode.slice(0, 6), lng: full.center.lng, lat: full.center.lat, waiting: a.waiting } : null;
      })
      .filter((s): s is NeedSpot => s !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [state]);
  const spotsKey = spots.map((s) => s.id).join(",");

  const zones = useMemo(
    () => (districts && forecast ? hazardZones(districts, forecast, spots, day) : []),
    // spots is re-made on each poll; its key only changes when the places change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [districts, forecast, spotsKey, day]
  );
  return { zones, forecast: forecast ?? new Map(), day, ready: !!districts && !!forecast };
}
