/**
 * GET /alerts/live: what needs attention right now, asked every minute by open pages.
 * Real sources only. A source that is late, out of season or down says so and adds nothing.
 */

import { API_BASE, timedFetch } from "./common/client";

export type LiveSeverity = "danger" | "ready" | "watch";
export type LiveSourceId = "model" | "river" | "watch";

export interface LiveItem {
  id: string;
  source: LiveSourceId;
  kind: "model_alert" | "above_danger" | "near_danger" | "rising_fast" | "heavy_rain_ahead";
  severity: LiveSeverity;
  date: string | null;
  since: string | null;
  pcode?: string;
  name?: string;
  /** Flood model only. A rain or river notice never carries a chance. */
  probability?: number;
  raised?: boolean;
  station?: string;
  river?: string;
  level_m?: number;
  danger_level_m?: number;
  below_danger_m?: number;
  rise_1d_m?: number | null;
  total_mm?: number;
}

export interface LiveSource {
  id: LiveSourceId;
  status: "current" | "waiting" | "out_of_season" | "stale" | "unavailable" | "disabled";
  updated_at: string | null;
}

export interface LiveFeed {
  checked_at: string;
  items: LiveItem[];
  sources: LiveSource[];
}

export async function getLiveAlerts(): Promise<LiveFeed> {
  const res = await timedFetch(`${API_BASE}/alerts/live`, { cache: "no-store" }, 40_000);
  if (!res.ok) throw new Error(`/alerts/live: ${res.status}`);
  return (await res.json()) as LiveFeed;
}
