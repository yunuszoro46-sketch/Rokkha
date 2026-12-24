/**
 * The scenario every screen reads: GET /scenario (the week), /scenario/day and /scenario/rivers.
 *
 * Demo mode = a fixed, labelled simulated monsoon day; live mode = the real model's stored forecast.
 * The server decides (one switch). If the server cannot be reached, the request fails and the UI says
 * the picture is unavailable; a saved scenario is never shifted to today and shown as current data.
 */

import { API_BASE, timedFetch } from "./common/client";
import type { AlertItem, DistrictPrediction } from "../types/api";
import type { RainForecastRow, SatelliteLatest } from "../components/map/mapLayers";
import type { FloodLevel } from "../lib/levels";

export type ScenarioMode = "demo" | "live";
export type LevelCounts = Record<FloodLevel, number>;
export type ScenarioPrediction = DistrictPrediction & { level: FloodLevel };

export interface ScenarioDay {
  date: string;
  /** Days from the scenario's today (negative = past). */
  offset: number;
  predictions: ScenarioPrediction[];
  counts: LevelCounts;
}

export interface ScenarioWeek {
  mode: ScenarioMode;
  /** True in demo mode: every number is simulated and must be labelled so. */
  simulated: boolean;
  today: string;
  start: string;
  end: string;
  issued_at: string | null;
  thresholds: { watch: number; alert: number };
  disclaimer: { en: string; bn: string };
  days: ScenarioDay[];
  /** The day before `start` (for "change since yesterday" on the first day). */
  before: ScenarioDay;
  /** Legacy saved-copy marker; this client no longer creates saved scenarios. */
  saved?: boolean;
  /** Legacy saved-copy issue time; never shown as a current forecast time. */
  saved_issued_at?: string | null;
}

export interface Facilities {
  total: number;
  in_zone: number;
  at_risk: number;
  shelters: number;
}

export interface ScenarioDayView extends ScenarioDay {
  mode: ScenarioMode;
  simulated: boolean;
  alerts: (AlertItem & { simulated?: boolean })[];
  /** Demo only (null in live mode: those layers come from their own endpoints). */
  satellite: SatelliteLatest[] | null;
  rain: RainForecastRow[] | null;
  facilities: Record<string, Facilities> | null;
  /** Legacy saved-copy marker; this client no longer creates saved day views. */
  saved?: boolean;
}

export interface RiverSeries {
  site_id: string;
  name: string;
  river: string | null;
  district_pcode: string;
  lng: number;
  lat: number;
  series: { date: string; value: number; forecast: boolean }[];
}

async function getJson<T>(path: string): Promise<T> {
  const res = await timedFetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

let week: Promise<ScenarioWeek> | null = null;

export function getScenarioWeek(): Promise<ScenarioWeek> {
  week ??= getJson<ScenarioWeek>("/scenario").catch((error) => {
    week = null;
    throw error;
  });
  return week;
}

const days = new Map<string, Promise<ScenarioDayView>>();

export function getScenarioDay(day: string): Promise<ScenarioDayView> {
  let found = days.get(day);
  if (!found) {
    found = getJson<ScenarioDayView>(`/scenario/day?day=${day}`);
    found.catch(() => days.delete(day));
    days.set(day, found);
  }
  return found;
}

let rivers: Promise<RiverSeries[]> | null = null;

export function getScenarioRivers(): Promise<RiverSeries[]> {
  rivers ??= getJson<{ stations: RiverSeries[] }>("/scenario/rivers")
    .then((r) => r.stations)
    .catch((error) => {
      rivers = null;
      throw error;
    });
  return rivers;
}

export interface ScenarioShelter {
  id: string;
  area_id: string;
  district_pcode: string;
  name_en: string;
  name_bn: string;
  kind: string;
  capacity: number;
  status: "open" | "filling" | "almost" | "full";
  lng: number;
  lat: number;
  /** Always true today: only the demo world has shelters; they are labelled "Demo shelter". */
  demo: boolean;
}

let shelters: Promise<ScenarioShelter[]> | null = null;

/** Shelters near the rescue areas (demo only; empty in live mode). */
export function getScenarioShelters(): Promise<ScenarioShelter[]> {
  shelters ??= getJson<{ shelters: ScenarioShelter[] }>("/scenario/shelters")
    .then((r) => r.shelters)
    .catch(() => {
      shelters = null;
      return [];
    });
  return shelters;
}
