// Words and colours of the animated map. Rain uses blues and purple, so it is never mistaken for a flood level.
import type { Trend } from "@/services/waterMap";

export type Words = { en: string; bn: string };
export type RainId = "dry" | "light" | "rain" | "heavy" | "very" | "unknown";
export interface RainClass { id: RainId; min: number; color: string; drops: number; label: Words; amount: Words }

// Heavy (44 mm) and very heavy (89 mm) follow the Bangladesh Meteorological Department.
export const RAIN: RainClass[] = [
  { id: "very", min: 89, color: "#5B21B6", drops: 46, label: { en: "Very heavy rain", bn: "অতি ভারী বৃষ্টি" }, amount: { en: "89 mm or more", bn: "৮৯ মিমি বা বেশি" } },
  { id: "heavy", min: 44, color: "#1D5FC2", drops: 32, label: { en: "Heavy rain", bn: "ভারী বৃষ্টি" }, amount: { en: "44 to 88 mm", bn: "৪৪ থেকে ৮৮ মিমি" } },
  { id: "rain", min: 11, color: "#5BB0EA", drops: 18, label: { en: "Rain", bn: "বৃষ্টি" }, amount: { en: "11 to 43 mm", bn: "১১ থেকে ৪৩ মিমি" } },
  { id: "light", min: 1, color: "#BFE3F7", drops: 7, label: { en: "A little rain", bn: "অল্প বৃষ্টি" }, amount: { en: "1 to 10 mm", bn: "১ থেকে ১০ মিমি" } },
  { id: "dry", min: 0, color: "#EDF1E8", drops: 0, label: { en: "No rain", bn: "বৃষ্টি নেই" }, amount: { en: "less than 1 mm", bn: "১ মিমির কম" } },
];
export const UNKNOWN: RainClass = { id: "unknown", min: -1, color: "#F0E6D2", drops: 0, label: { en: "No data", bn: "তথ্য নেই" }, amount: { en: "", bn: "" } };

export function rainClass(mm: number | null | undefined): RainClass {
  if (mm == null || Number.isNaN(mm)) return UNKNOWN;
  // The classes are whole millimetres, like the numbers people see.
  const shown = mm < 1 ? 0 : Math.round(mm);
  return RAIN.find((c) => shown >= c.min) ?? UNKNOWN;
}

export const TREND: Record<"rising" | "steady" | "falling" | "unknown", { color: string; label: Words }> = {
  rising: { color: "#C2410C", label: { en: "Rising", bn: "বাড়ছে" } },
  steady: { color: "#1D6FB8", label: { en: "Steady", bn: "স্থির" } },
  falling: { color: "#0F766E", label: { en: "Going down", bn: "কমছে" } },
  unknown: { color: "#78716C", label: { en: "No data", bn: "তথ্য নেই" } },
};
export const trendOf = (t: Trend | undefined) => TREND[t ?? "unknown"];

/** How full a river is next to all its other stored days. Null when that cannot be compared. */
export function fullness(pct: number | null | undefined): Words | null {
  if (pct == null) return null;
  if (pct >= 95) return { en: "Extremely full", bn: "একেবারে ভরা" };
  if (pct >= 80) return { en: "Very full", bn: "খুব ভরা" };
  if (pct >= 40) return { en: "Usual", bn: "স্বাভাবিক" };
  return { en: "Low", bn: "কম পানি" };
}

export type GaugeState = "over" | "near" | "below";
export const GAUGE: Record<GaugeState, { color: string; label: Words }> = {
  over: { color: "#DC2626", label: { en: "At or over the danger line", bn: "বিপদসীমায় বা ওপরে" } },
  near: { color: "#D97706", label: { en: "Less than 1 m below it", bn: "১ মিটারের কম নিচে" } },
  below: { color: "#15803D", label: { en: "More than 1 m below it", bn: "১ মিটারের বেশি নিচে" } },
};
export const gaugeState = (belowDanger: number): GaugeState => (belowDanger <= 0 ? "over" : belowDanger < 1 ? "near" : "below");

export const RIVER_NAME: Record<string, { short: Words; at: Words }> = {
  "surma-sunamganj": { short: { en: "Surma", bn: "সুরমা" }, at: { en: "Sunamganj", bn: "সুনামগঞ্জ" } },
  "kushiyara-sherpur": { short: { en: "Kushiyara", bn: "কুশিয়ারা" }, at: { en: "Sherpur, Moulvibazar", bn: "শেরপুর, মৌলভীবাজার" } },
  "jamuna-bahadurabad": { short: { en: "Jamuna", bn: "যমুনা" }, at: { en: "Bahadurabad", bn: "বাহাদুরাবাদ" } },
  "jamuna-sirajganj": { short: { en: "Jamuna", bn: "যমুনা" }, at: { en: "Sirajganj", bn: "সিরাজগঞ্জ" } },
  "ganges-hardinge-bridge": { short: { en: "Padma", bn: "পদ্মা" }, at: { en: "Hardinge Bridge", bn: "হার্ডিঞ্জ ব্রিজ" } },
  "padma-goalundo": { short: { en: "Padma", bn: "পদ্মা" }, at: { en: "Goalundo", bn: "গোয়ালন্দ" } },
  "meghna-bhairab": { short: { en: "Meghna", bn: "মেঘনা" }, at: { en: "Bhairab", bn: "ভৈরব" } },
  "teesta-kaunia": { short: { en: "Teesta", bn: "তিস্তা" }, at: { en: "Kaunia", bn: "কাউনিয়া" } },
  "feni-area-river": { short: { en: "River near Feni", bn: "ফেনীর কাছের নদী" }, at: { en: "Feni", bn: "ফেনী" } },
};

export const DEPTH: { color: string; label: Words; note: Words }[] = [
  { color: "#93C5FD", label: { en: "Up to your waist", bn: "কোমর পর্যন্ত" }, note: { en: "less than 1 metre", bn: "১ মিটারের কম" } },
  { color: "#3B82F6", label: { en: "Over your head", bn: "মাথার ওপরে" }, note: { en: "1 to 3 metres", bn: "১ থেকে ৩ মিটার" } },
  { color: "#1E40AF", label: { en: "As high as a house", bn: "ঘরের সমান উঁচু" }, note: { en: "3 metres or more", bn: "৩ মিটার বা বেশি" } },
];

/** Joins river pieces that meet end to end, so moving water runs along the whole river instead of restarting at each piece. */
export function joinLines(lines: [number, number][][]): [number, number][][] {
  const id = (p: [number, number]) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const starts = new Map<string, number[]>();
  lines.forEach((l, i) => { const k = id(l[0]); starts.set(k, [...(starts.get(k) ?? []), i]); });
  const ends = new Set(lines.map((l) => id(l[l.length - 1])));
  const used = new Set<number>();
  const out: [number, number][][] = [];
  const follow = (i: number) => {
    const line = [...lines[i]];
    used.add(i);
    for (;;) {
      const next = (starts.get(id(line[line.length - 1])) ?? []).find((j) => !used.has(j));
      if (next == null) break;
      used.add(next);
      line.push(...lines[next].slice(1));
    }
    out.push(line);
  };
  lines.forEach((l, i) => { if (!ends.has(id(l[0])) && !used.has(i)) follow(i); }); // from each source downstream
  lines.forEach((_, i) => { if (!used.has(i)) follow(i); });
  return out;
}
