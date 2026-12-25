/** The live alerts in plain words (English and Bangla), and which of them are new. Pure functions, so they can be tested. */

import type { LiveFeed, LiveItem, LiveSeverity } from "@/services/liveAlerts";
import { formatDay } from "./dates";
import { DISTRICTS_BN, toBnNum } from "./translations";

const TITLE: Record<LiveItem["kind"], [string, string]> = {
  model_alert: ["Get ready", "প্রস্তুত থাকুন"],
  above_danger: ["River above danger level", "নদী বিপদসীমার ওপরে"],
  near_danger: ["River close to danger level", "নদী বিপদসীমার কাছে"],
  rising_fast: ["River rising fast", "নদীর পানি দ্রুত বাড়ছে"],
  heavy_rain_ahead: ["Heavy rain ahead", "সামনে ভারী বৃষ্টি"],
};

export const placeOf = (i: LiveItem, bn: boolean) =>
  i.source === "river" ? (bn ? `${i.river} (${i.station})` : `${i.river} at ${i.station}`) : (bn && i.pcode ? DISTRICTS_BN[i.pcode] : null) ?? i.name ?? "";

export function liveTitle(i: LiveItem, bn: boolean): string {
  const [en, b] = i.kind === "model_alert" && i.severity === "danger" ? ["Flood danger", "বন্যার বিপদ"] : TITLE[i.kind];
  return `${bn ? b : en}: ${placeOf(i, bn)}`;
}

export function liveText(i: LiveItem, bn: boolean): string {
  const lang = bn ? "bn" : "en";
  const n = (v: number, digits = 2) => (bn ? toBnNum(v.toFixed(digits)) : v.toFixed(digits));
  const day = i.date ? formatDay(i.date, lang) : "";
  if (i.source === "model") {
    const p = i.probability ?? 0;
    const chance = p > 0.95 ? (bn ? "৯৫%-এর বেশি" : "more than 95%") : `${n(p * 100, 0)}%`;
    return bn ? `${day}। মডেলের হিসাবে সম্ভাবনা ${chance}।` : `For ${day}. The model puts the chance at ${chance}.`;
  }
  if (i.source === "watch")
    return bn ? `৫ দিনে ${n(i.total_mm ?? 0, 0)} মিমি বৃষ্টির পূর্বাভাস, সবচেয়ে বেশি ${day}।` : `${n(i.total_mm ?? 0, 0)} mm of rain forecast in 5 days, most of it on ${day}.`;
  const below = i.below_danger_m ?? 0;
  const where = below <= 0
    ? (bn ? `বিপদসীমার ${n(-below)} মি ওপরে` : `${n(-below)} m above the danger level`)
    : (bn ? `বিপদসীমার ${n(below)} মি নিচে` : `${n(below)} m below the danger level`);
  const rise = i.rise_1d_m != null && i.rise_1d_m > 0 ? (bn ? `, এক দিনে ${n(i.rise_1d_m)} মি বেড়েছে` : `, up ${n(i.rise_1d_m)} m in a day`) : "";
  return bn ? `${where}${rise}। ${day} মাপা (এফএফডব্লিউসি)।` : `${where}${rise}. Measured ${day} (FFWC).`;
}

export const liveLink = (i: LiveItem) =>
  i.source === "model" ? `/alerts?source=stored#alert-${i.pcode}` : i.source === "river" ? "/map?view=rivers" : "/alerts?source=stored#rain-watch";

/** One line for several new alerts at once: "3 new alerts: Feni, Sylhet and 1 more". */
export function groupTitle(items: LiveItem[], bn: boolean): string {
  const names = items.slice(0, 2).map((i) => placeOf(i, bn)).join(", ");
  const more = items.length - 2;
  return bn
    ? `${toBnNum(items.length)}টি নতুন সতর্কতা: ${names}${more > 0 ? ` ও আরও ${toBnNum(more)}টি` : ""}`
    : `${items.length} new alerts: ${names}${more > 0 ? ` and ${more} more` : ""}`;
}

export const worst = (items: LiveItem[]): LiveSeverity =>
  items.some((i) => i.severity === "danger") ? "danger" : items.some((i) => i.severity === "ready") ? "ready" : "watch";

/**
 * Which items are new, and what to remember. An alert that has ended is forgotten, so it alerts again if it comes back.
 * While its source cannot be read it is kept: a short outage must not announce the same alert twice.
 */
export function compareFeed(seen: string[], feed: LiveFeed): { fresh: LiveItem[]; seen: string[] } {
  const known = new Set(seen);
  const down = new Set(feed.sources.filter((s) => s.status !== "current" && s.status !== "out_of_season").map((s) => s.id as string));
  const now = feed.items.map((i) => i.id);
  return {
    fresh: feed.items.filter((i) => !known.has(i.id)),
    seen: Array.from(new Set([...now, ...seen.filter((id) => down.has(id.split("|")[0]))])),
  };
}
