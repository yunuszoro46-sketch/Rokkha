/**
 * The GloFAS river series served by Open-Meteo changes level between 9 and 10 December 2026 at every river site
 * (for example Surma 266 → 181 m³/s, Feni 50 → 1.4 m³/s). A comparison with the 30-day average that spans that
 * date compares two different series, so it is paused, never shown as "running high" or "low".
 */

export const GLOFAS_SOURCE_BREAK = "2026-12-10";
const WINDOW_DAYS = 30;

const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

/** True when a 30-day river comparison for this day would mix values from before and after the source change. */
export function riverComparisonPaused(day: string | null | undefined): boolean {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return false;
  const d = dayNumber(day) - dayNumber(GLOFAS_SOURCE_BREAK);
  return d >= 0 && d <= WINDOW_DAYS;
}

export const RIVER_PAUSED_TEXT = {
  en: "30-day comparison paused: the river data source changed on 10 Dec",
  bn: "৩০ দিনের তুলনা স্থগিত: ১০ ডিসেম্বর নদীর তথ্যের উৎস বদলেছে",
};
