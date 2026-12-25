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
  /** A past day with no stored forecast, worked out afterwards from earlier data only. */
  replay?: boolean;
}

/** The satellite pass closest to a past day, up to a few days before or after it. */
export interface ObservedNear {
  date: string;
  days_from_chosen: number;
  flooded_share: number;
  observed_share: number;
  flooded: boolean;
}

/** A past day's flags against those passes (only districts that have both). */
export interface DayComparison {
  window_days: number;
  districts_compared: number;
  observed_flooded: number;
  caught: number;
  missed: number;
  false_alarms: number;
}

export interface PastPeriod {
  start: string;
  end: string;
  name: string;
  name_bn: string;
  /** The day in the period with the most districts seen flooded: the one to open. */
  day: string;
  districts_flooded: number;
}

export interface ScenarioHistory {
  first_day: string | null;
  events: PastPeriod[];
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
  /** Finished days only (null or missing otherwise). */
  observed?: Record<string, ObservedNear> | null;
  comparison?: DayComparison | null;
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

let pastDays: Promise<ScenarioHistory> | null = null;

/** Which past days can be opened. A server without this answer simply offers none. */
export function getScenarioHistory(): Promise<ScenarioHistory> {
  pastDays ??= getJson<ScenarioHistory>("/scenario/history").catch(() => {
    pastDays = null;
    return { first_day: null, events: [] };
  });
  return pastDays;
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

/** A real past flood played day by day (GET /scenario/simulation). Real dates and data; always labelled as simulated. */
export interface FloodChoice { id: string; day: string; name: string; name_bn: string }
export type SimulationDay = ScenarioDay & { comparison: DayComparison };
export interface Simulation {
  simulated: true;
  flood: FloodChoice;
  floods: FloodChoice[];
  today: string;
  days: SimulationDay[];
  before: SimulationDay;
  rivers: RiverSeries[];
}

const simulations = new Map<string, Promise<Simulation>>();

export function getSimulation(flood = ""): Promise<Simulation> {
  let found = simulations.get(flood);
  if (!found) {
    found = getJson<Simulation>(`/scenario/simulation${flood ? `?flood=${encodeURIComponent(flood)}` : ""}`);
    found.catch(() => simulations.delete(flood));
    simulations.set(flood, found);
  }
  return found;
}
