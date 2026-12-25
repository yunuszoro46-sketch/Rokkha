/** The 5-day rain watch in plain words, with its own colours: it is never one of the flood levels and has no percentage. */

import type { WatchDistrict, WatchLevel, WatchSignal } from "@/services/outlook";
import { toBnNum } from "./translations";

export const WATCH: Record<WatchLevel, { en: string; bn: string; color: string; soft: string; ink: string }> = {
  stay_alert: { en: "Stay alert", bn: "সতর্ক থাকুন", color: "#6D28D9", soft: "#EFE8FC", ink: "#5B21B6" },
  watch: { en: "Keep watch", bn: "নজর রাখুন", color: "#B79DF2", soft: "#F6F2FE", ink: "#5B21B6" },
  none: { en: "No heavy rain expected", bn: "ভারী বৃষ্টির পূর্বাভাস নেই", color: "#DDE9E1", soft: "#F1F7F3", ink: "#2F5B45" },
  unknown: { en: "Not known", bn: "জানা নেই", color: "#F0E6D2", soft: "#F7F3EA", ink: "#4F5F53" },
};

export const weekday = (iso: string, bn: boolean) => {
  const s = new Date(`${iso}T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");
  return bn ? toBnNum(s) : s;
};

/** One or two short sentences. A missing day is said, never read as dry. */
export function watchSentence(w: WatchSignal, bn: boolean): string {
  const n = (v: number) => (bn ? toBnNum(Math.round(v)) : String(Math.round(v)));
  const parts: string[] = [];
  const heavy = w.heavy_days[0];
  if (w.level === "unknown") return bn ? "সামনের ৫ দিনের বৃষ্টির পুরো পূর্বাভাস পাওয়া যায়নি।" : "The rain forecast for the next 5 days is not complete.";
  if (heavy) parts.push(bn ? `${weekday(heavy.date, bn)} ভারী বৃষ্টির পূর্বাভাস (${n(heavy.mm)} মিমি)।` : `Heavy rain expected on ${weekday(heavy.date, bn)} (${n(heavy.mm)} mm).`);
  else if (w.level !== "none" && w.total_mm != null) parts.push(bn ? `৫ দিনে অনেক বৃষ্টির পূর্বাভাস (${n(w.total_mm)} মিমি)।` : `A lot of rain expected over 5 days (${n(w.total_mm)} mm).`);
  else parts.push(bn ? "সামনের ৫ দিনে ভারী বৃষ্টির পূর্বাভাস নেই।" : "No heavy rain expected in the next 5 days.");
  if (w.river_rise) parts.push(bn ? `নদীর প্রবাহ ${weekday(w.river_rise.date, bn)} পর্যন্ত ${n(w.river_rise.percent)}% বাড়তে পারে।` : `River flow may rise ${n(w.river_rise.percent)}% by ${weekday(w.river_rise.date, bn)}.`);
  if (w.level === "stay_alert") parts.push(bn ? "সতর্ক থাকুন ও প্রতিদিন দেখুন।" : "Stay alert and check every day.");
  return parts.join(" ");
}

export const flagged = (rows: WatchDistrict[]) =>
  rows.filter((d) => d.level === "stay_alert" || d.level === "watch")
    .sort((a, b) => (a.level === b.level ? (b.total_mm ?? 0) - (a.total_mm ?? 0) : a.level === "stay_alert" ? -1 : 1));

export const WATCH_RECORD = {
  en: "How often is this right? Checked on the 2024 and 2025 forecasts, a flagged district was about 4 to 7 times as likely to start flooding within a week as one that was not. Still, about 19 of 20 flags had no flood, and roughly half of new floods came without a flag. It is a reason to look out, not a flood forecast.",
  bn: "এটি কতটা ঠিক হয়? ২০২৪ ও ২০২৫ সালের পূর্বাভাসে যাচাই করে দেখা গেছে, চিহ্নিত জেলায় এক সপ্তাহের মধ্যে বন্যা শুরুর সম্ভাবনা অন্য জেলার প্রায় ৪ থেকে ৭ গুণ। তবু ২০টির মধ্যে প্রায় ১৯টি চিহ্নে বন্যা হয়নি, আর নতুন বন্যার প্রায় অর্ধেক চিহ্ন ছাড়াই এসেছে। এটি নজর রাখার কারণ, বন্যার পূর্বাভাস নয়।",
};
