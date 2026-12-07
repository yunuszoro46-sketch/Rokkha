// Simulated rescue requests for the rescue portal's mission map (demo only).
//
// Everything here is generated in the browser from a fixed seed (area + day),
// so every visit on the same day shows the same requests and nothing is sent
// to the backend. The triage rules are real and explained on screen.

export type Priority = "critical" | "urgent" | "standard";
export type SimNeed = "medical" | "evacuation" | "food_water" | "house_danger";
export type SimVulnerable = "children" | "elderly" | "pregnant" | "disability";
export type MissionStatus = "waiting" | "accepted" | "en_route" | "arrived" | "rescued";

export interface OperatingArea {
  id: string;
  en: string;
  bn: string;
  base: { en: string; bn: string };
  lng: number;
  lat: number;
}

/** Flood-prone places a demo team can operate from (team base = a real town centre). */
export const OPERATING_AREAS: OperatingArea[] = [
  { id: "sunamganj", en: "Sunamganj", bn: "সুনামগঞ্জ", base: { en: "Sunamganj town control room", bn: "সুনামগঞ্জ শহর নিয়ন্ত্রণ কক্ষ" }, lng: 91.3995, lat: 25.0682 },
  { id: "sylhet", en: "Sylhet", bn: "সিলেট", base: { en: "Sylhet city control room", bn: "সিলেট শহর নিয়ন্ত্রণ কক্ষ" }, lng: 91.8687, lat: 24.8949 },
  { id: "kurigram", en: "Kurigram", bn: "কুড়িগ্রাম", base: { en: "Kurigram town control room", bn: "কুড়িগ্রাম শহর নিয়ন্ত্রণ কক্ষ" }, lng: 89.6366, lat: 25.8054 },
  { id: "sirajganj", en: "Sirajganj", bn: "সিরাজগঞ্জ", base: { en: "Sirajganj town control room", bn: "সিরাজগঞ্জ শহর নিয়ন্ত্রণ কক্ষ" }, lng: 89.7006, lat: 24.4534 },
  { id: "jamalpur", en: "Jamalpur", bn: "জামালপুর", base: { en: "Jamalpur town control room", bn: "জামালপুর শহর নিয়ন্ত্রণ কক্ষ" }, lng: 89.937, lat: 24.9375 },
  { id: "netrokona", en: "Netrokona", bn: "নেত্রকোনা", base: { en: "Netrokona town control room", bn: "নেত্রকোনা শহর নিয়ন্ত্রণ কক্ষ" }, lng: 90.727, lat: 24.8703 },
];

export interface Survivor {
  id: string;
  reference: string;
  lng: number;
  lat: number;
  people: number;
  needs: SimNeed[];
  vulnerable: SimVulnerable[];
  seriousInjury: boolean;
  waterRising: boolean;
  waitedMin: number; // at the moment the scenario starts
  /** Rising water only: minutes from the start until the place becomes life-threatening (water at the roof). */
  dangerMin: number | null;
  place: { en: string; bn: string };
  note: { en: string; bn: string };
}

// ---------- seeded random numbers (FNV-1a + mulberry32) ----------
export function seeded(key: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- geometry ----------
const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function destPoint(lng: number, lat: number, bearingDeg: number, km: number): [number, number] {
  const d = km / R;
  const b = rad(bearingDeg);
  const p1 = rad(lat);
  const l1 = rad(lng);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [(l2 * 180) / Math.PI, (p2 * 180) / Math.PI];
}

// ---------- request content ----------
const PLACE_PARTS: { en: string; bn: string }[] = [
  { en: "Uttar Para", bn: "উত্তর পাড়া" },
  { en: "Dakshin Para", bn: "দক্ষিণ পাড়া" },
  { en: "Purba Para", bn: "পূর্ব পাড়া" },
  { en: "Paschim Para", bn: "পশ্চিম পাড়া" },
  { en: "Haor Para", bn: "হাওর পাড়া" },
  { en: "Char Para", bn: "চর পাড়া" },
  { en: "Ghat Para", bn: "ঘাট পাড়া" },
  { en: "Bazar Para", bn: "বাজার পাড়া" },
  { en: "Mia Bari", bn: "মিয়া বাড়ি" },
  { en: "Khan Bari", bn: "খান বাড়ি" },
  { en: "Bandh Para", bn: "বাঁধ পাড়া" },
  { en: "Notun Gram", bn: "নতুন গ্রাম" },
  { en: "Majher Char", bn: "মাঝের চর" },
  { en: "Kandi Para", bn: "কান্দি পাড়া" },
];

const LANDMARKS: { en: string; bn: string }[] = [
  { en: "near the mosque", bn: "মসজিদের কাছে" },
  { en: "behind the primary school", bn: "প্রাথমিক বিদ্যালয়ের পেছনে" },
  { en: "by the embankment", bn: "বাঁধের পাশে" },
  { en: "near the bazar", bn: "বাজারের কাছে" },
  { en: "beside the pond", bn: "পুকুরের পাশে" },
  { en: "next to the tube well", bn: "নলকূপের পাশে" },
  { en: "near the bridge", bn: "ব্রিজের কাছে" },
];

const NOTES: Record<string, { en: string; bn: string }[]> = {
  injury: [
    { en: "Man fell from the roof, leg badly hurt.", bn: "ছাদ থেকে পড়ে একজনের পা মারাত্মক আহত।" },
    { en: "Child with high fever and breathing trouble.", bn: "শিশুর প্রবল জ্বর, শ্বাসকষ্ট।" },
    { en: "Old woman unconscious since morning.", bn: "সকাল থেকে বৃদ্ধা অজ্ঞান।" },
  ],
  pregnant: [{ en: "Woman in labour, needs a hospital.", bn: "প্রসব বেদনা, হাসপাতালে নিতে হবে।" }],
  house: [
    { en: "House wall cracking, water at window level.", bn: "ঘরের দেয়াল ফাটছে, পানি জানালা পর্যন্ত।" },
    { en: "On the tin roof, water still rising.", bn: "টিনের চালে আছি, পানি এখনও বাড়ছে।" },
  ],
  evacuation: [
    { en: "Family on the roof, need a boat.", bn: "পরিবার ছাদে, নৌকা দরকার।" },
    { en: "Cannot leave, road under water.", bn: "বের হতে পারছি না, রাস্তা পানির নিচে।" },
  ],
  food: [
    { en: "No food or clean water for two days.", bn: "দুই দিন খাবার ও বিশুদ্ধ পানি নেই।" },
    { en: "Tube well flooded, children drinking flood water.", bn: "নলকূপ ডুবে গেছে, শিশুরা বন্যার পানি খাচ্ছে।" },
  ],
};

const pick = <T,>(rnd: () => number, list: T[]): T => list[Math.floor(rnd() * list.length)];

/**
 * Candidate requests around a centre point. More are made than are shown: the
 * caller drops those outside Bangladesh or far from any road, then keeps the first ones.
 */
export function makeCandidates(areaId: string, day: string, center: { lng: number; lat: number }, count = 40): Survivor[] {
  const rnd = seeded(`${areaId}|${day}`);
  const out: Survivor[] = [];
  for (let i = 0; i < count; i++) {
    const bearing = rnd() * 360;
    const km = 1.2 + Math.pow(rnd(), 0.8) * 9.5;
    const [lng, lat] = destPoint(center.lng, center.lat, bearing, km);

    const peopleRoll = rnd();
    const people = peopleRoll < 0.15 ? 1 : peopleRoll < 0.75 ? 2 + Math.floor(rnd() * 4) : 6 + Math.floor(rnd() * 6);
    const vulnerable: SimVulnerable[] = [];
    if (rnd() < 0.45) vulnerable.push("children");
    if (rnd() < 0.35) vulnerable.push("elderly");
    if (rnd() < 0.08) vulnerable.push("pregnant");
    if (rnd() < 0.08) vulnerable.push("disability");
    const seriousInjury = rnd() < 0.14;
    const waterRising = rnd() < 0.35;
    const needs: SimNeed[] = [];
    if (seriousInjury || vulnerable.includes("pregnant") || rnd() < 0.12) needs.push("medical");
    if (rnd() < 0.6 || waterRising) needs.push("evacuation");
    if (rnd() < 0.45) needs.push("food_water");
    if (rnd() < 0.2) needs.push("house_danger");
    if (!needs.length) needs.push("food_water");

    const noteKind = seriousInjury
      ? "injury"
      : vulnerable.includes("pregnant")
        ? "pregnant"
        : needs.includes("house_danger")
          ? "house"
          : needs.includes("evacuation")
            ? "evacuation"
            : "food";
    const part = pick(rnd, PLACE_PARTS);
    const mark = pick(rnd, LANDMARKS);
    out.push({
      id: `${areaId}-${i}`,
      reference: `RK-${(4000 + Math.floor(seeded(`${areaId}${day}${i}`)() * 5999)).toString()}`,
      lng,
      lat,
      people,
      needs,
      vulnerable,
      seriousInjury,
      waterRising,
      waitedMin: 6 + Math.floor(Math.pow(rnd(), 1.4) * 260),
      place: { en: `${part.en}, ${mark.en}`, bn: `${part.bn}, ${mark.bn}` },
      note: pick(rnd, NOTES[noteKind]),
      // Own generator, so adding this did not move the requests themselves.
      dangerMin: waterRising ? 35 + Math.floor(seeded(`${areaId}${day}${i}danger`)() * 200) : null,
    });
  }
  return out;
}

// ---------- triage ----------
/**
 * Plain rules, shown to the team:
 *  Critical: someone seriously ill or injured, a woman in labour, or a house
 *            breaking up while the water rises.
 *  Urgent:   children, elderly, disabled or pregnant people, rising water,
 *            or waiting more than 3 hours.
 *  Standard: everyone else.
 */
export function triage(s: Survivor, waitedMin: number, dangerLeftMin: number | null = null): Priority {
  if (s.seriousInjury) return "critical";
  // Foresight: the water reaches a dangerous level within the hour.
  if (dangerLeftMin !== null && dangerLeftMin <= 60) return "critical";
  if (s.vulnerable.includes("pregnant") && s.needs.includes("medical")) return "critical";
  if (s.needs.includes("house_danger") && s.waterRising) return "critical";
  if (s.vulnerable.length || s.waterRising || waitedMin >= 180) return "urgent";
  return "standard";
}

export const PRIORITY_RANK: Record<Priority, number> = { critical: 0, urgent: 1, standard: 2 };

export const PRIORITY_STYLE: Record<Priority, { color: string; soft: string; en: string; bn: string }> = {
  critical: { color: "#C62828", soft: "#FDECEA", en: "Critical", bn: "সংকটাপন্ন" },
  urgent: { color: "#E07B00", soft: "#FFF3E0", en: "Urgent", bn: "জরুরি" },
  standard: { color: "#1565C0", soft: "#E8F0FB", en: "Standard", bn: "সাধারণ" },
};

export const NEED_TEXT: Record<SimNeed, { en: string; bn: string }> = {
  medical: { en: "Medical", bn: "চিকিৎসা" },
  evacuation: { en: "Evacuation", bn: "উদ্ধার/সরানো" },
  food_water: { en: "Food & water", bn: "খাবার ও পানি" },
  house_danger: { en: "House unsafe", bn: "ঘর ঝুঁকিতে" },
};

export const VULNERABLE_TEXT: Record<SimVulnerable, { en: string; bn: string }> = {
  children: { en: "Children", bn: "শিশু" },
  elderly: { en: "Elderly", bn: "বয়স্ক" },
  pregnant: { en: "Pregnant", bn: "গর্ভবতী" },
  disability: { en: "Disability", bn: "প্রতিবন্ধী" },
};

export const STATUS_STEPS: MissionStatus[] = ["accepted", "en_route", "arrived", "rescued"];

/** Minutes a team is assumed to spend at each place (loading people, first aid). */
export const ON_SCENE_MIN = 15;

export interface PlanStop {
  id: string;
  legMin: number;
  legKm: number;
  arriveMin: number; // minutes from now
  late: boolean; // arrives after the water becomes dangerous there
  estimated: boolean;
}

/**
 * The order to go, looking ahead: highest priority first; within it the
 * place nearest to where the team will be after the previous stop (not
 * nearest to the base), then the longest wait. `matrix[i][j]` = minutes
 * from point i to point j, with index 0 = the team.
 */
export function planMissions(
  items: { id: string; idx: number; priority: Priority; waited: number; dangerLeft: number | null }[],
  minutes: number[][],
  km: number[][],
  estimated: boolean,
  start: { at: number; t: number } = { at: 0, t: 0 }
): PlanStop[] {
  const left = [...items];
  const plan: PlanStop[] = [];
  let at = start.at;
  let t = start.t;
  while (left.length) {
    const top = Math.min(...left.map((x) => PRIORITY_RANK[x.priority]));
    const pool = left.filter((x) => PRIORITY_RANK[x.priority] === top);
    pool.sort((a, b) => minutes[at][a.idx] - minutes[at][b.idx] || b.waited - a.waited);
    const next = pool[0];
    const leg = minutes[at][next.idx];
    const arrive = t + leg;
    plan.push({
      id: next.id,
      legMin: leg,
      legKm: km[at][next.idx],
      arriveMin: arrive,
      late: next.dangerLeft !== null && arrive > next.dangerLeft,
      estimated,
    });
    t = arrive + ON_SCENE_MIN;
    at = next.idx;
    left.splice(left.indexOf(next), 1);
  }
  return plan;
}
