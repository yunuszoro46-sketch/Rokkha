// The numbers behind "Data for experts" (public/data/expert.json, written by Backend/scripts/build_expert_data.py) and the
// delivered flood model itself, run in the browser: the same trees, the same calibration, the same two levels.

export interface Tree { f: number[]; c: number[]; l: number[]; r: number[]; d: number[] }
export type Curve = [number[], number[]];
export interface Scored { pr: Curve; roc: Curve; pr_auc: number; roc_auc: number }
/** cut-off, floods caught, floods missed, false alarms */
export type SweepRow = [number, number, number, number];
export interface Period {
  model: Scored; persistence: Scored; sweep: SweepRow[]; rows: number; floods: number;
  histogram: { edges: number[]; flood: number[]; dry: number[] };
  reliability: { bin: string; rows: number; mean_predicted: number; observed_rate: number }[];
}
export interface Season {
  district: string; pcode: string; year: number; start: string; river_km: number; learned: boolean; tuned: boolean;
  chance: (number | null)[]; rain: (number | null)[]; river: (number | null)[]; passes: [number, number][];
}
export interface Example { kind: "caught" | "missed" | "false_alarm" | "dry"; district: string; date: string; flooded_share: number; chance: number; x: (number | null)[] }
type LeadScores = { candidate: number; persistence: number; climatology: number; rain_only: number };
interface Warned { pr_auc: number; brier: number; watch: { caught: number; false_alarms: number }; alert: { caught: number; false_alarms: number } }
export interface ExpertData {
  model_version: string; features: string[]; settings: Record<string, number>; importance: Record<string, number>;
  calibration: { x: number[]; y: number[] }; thresholds: { watch: number; alert: number }; base: number; trees: Tree[];
  ranges: [number, number, number][];
  rows: Record<string, { rows: number; floods: number }>;
  by_year: [number, number, number][]; by_month: [number, number, number][];
  learning: Record<"train" | "validation" | "test", [number, number][]>;
  response: Record<string, [number, number, number, number][]>;
  correlation: number[][];
  periods: Record<"test" | "check", Period>;
  baselines: Record<"test" | "check", { persistence: number; climatology: number }>;
  onset: { floods: number; pr_auc: number; at_watch: { floods_caught: number; floods_missed: number; false_alarms: number } };
  held_out_division: Record<string, { rows: number; floods: number; pr_auc: number | null }>;
  /** pcode, name, division, passes, caught, missed, false alarms (Get ready level, 2023 to 2025) */
  districts: [string, string, string, number, number, number, number][];
  examples: Example[]; seasons: Season[];
  experiments: {
    candidates: { name: string; test: number; check: number; test_watch: number[] }[];
    lead: { days: number; test_2023_2024: LeadScores; check_2025: LeadScores }[];
    without_satellite_sets: { name: string; inputs: number; pr_auc: number }[];
    retrain: { delivered: Warned; refitted: Warned; difference_95ci: [number, number] };
    value: Record<"test_2023_2024" | "check_2025", { cost_share: number; model: number; simple_rule: number; model_level: string }[]>;
  };
}

let pending: Promise<ExpertData> | null = null;
export function loadExpertData(): Promise<ExpertData> {
  pending ??= fetch("/data/expert.json").then((r) => {
    if (!r.ok) throw new Error(`expert.json: ${r.status}`);
    return r.json() as Promise<ExpertData>;
  });
  pending.catch(() => { pending = null; }); // a failed download can be tried again
  return pending;
}

export type Inputs = (number | null)[];

/** The nodes one tree visits for these inputs, from the top to its leaf. */
export function treePath(tree: Tree, x: Inputs): number[] {
  const path = [0];
  let node = 0;
  while (tree.l[node] !== -1) {
    const v = x[tree.f[node]];
    // XGBoost compares 32-bit numbers; a missing value follows the direction learned in training.
    const left = v == null ? tree.d[node] === 1 : Math.fround(v) < Math.fround(tree.c[node]);
    node = left ? tree.l[node] : tree.r[node];
    path.push(node);
  }
  return path;
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function calibrate(raw: number, curve: { x: number[]; y: number[] }): number {
  const { x, y } = curve;
  if (raw <= x[0]) return y[0];
  for (let i = 1; i < x.length; i++) {
    if (raw <= x[i]) return x[i] === x[i - 1] ? y[i] : y[i - 1] + ((raw - x[i - 1]) / (x[i] - x[i - 1])) * (y[i] - y[i - 1]);
  }
  return y[y.length - 1];
}

/** Every tree's vote, the running total after each one, and the chance that comes out. */
export function score(data: Pick<ExpertData, "trees" | "base" | "calibration">, x: Inputs) {
  const start = Math.log(data.base / (1 - data.base));
  const votes = data.trees.map((t) => { const p = treePath(t, x); return t.c[p[p.length - 1]]; });
  const totals = [start];
  for (const v of votes) totals.push(totals[totals.length - 1] + v);
  const raw = sigmoid(totals[totals.length - 1]);
  return { start, votes, totals, raw, chance: calibrate(raw, data.calibration) };
}

export type Level = "low" | "get_ready" | "danger";
export const levelOf = (chance: number, t: { watch: number; alert: number }): Level => (chance >= t.alert ? "danger" : chance >= t.watch ? "get_ready" : "low");

/** Which team first: Backend/app/modules/operations/recommend.py. */
export const WAIT_LIMIT = { critical: 60, urgent: 120, standard: 180 } as const;
export type Priority = keyof typeof WAIT_LIMIT;
export function teamScore(t: { capability: number; minutes: number; rescuers: number; people: number; vulnerable: boolean; medic: boolean; priority: Priority }) {
  const limit = WAIT_LIMIT[t.priority];
  const reach = t.minutes <= limit ? 1 : Math.max(0.4, 1 - (0.6 * (t.minutes - limit)) / (2 * limit));
  const parts = {
    capability: 40 * t.capability,
    travel: 35 * Math.exp(-t.minutes / 36),
    capacity: 15 * Math.min(1, (t.rescuers * 3) / Math.max(1, t.people)),
    care: 10 * (!t.vulnerable || t.medic ? 1 : 0.3),
  };
  return { parts, reach, score: Math.round((parts.capability + parts.travel + parts.capacity + parts.care) * reach) };
}

interface Words { en: string; bn: string }
export const INPUTS: { id: string; group: "rain" | "river" | "land" | "satellite" | "season"; unit: string; formula?: "rainSum" | "riverLog" | "riverChange" | "riverRatio"; name: Words; how: Words; share?: boolean }[] = [
  { id: "rain_1d", group: "rain", unit: "mm", formula: "rainSum", name: { en: "Rain, last day", bn: "বৃষ্টি, গত ১ দিন" }, how: { en: "Total rain the day before", bn: "আগের দিনের মোট বৃষ্টি" } },
  { id: "rain_3d", group: "rain", unit: "mm", formula: "rainSum", name: { en: "Rain, 3 days", bn: "বৃষ্টি, ৩ দিন" }, how: { en: "Total of the 3 days before", bn: "আগের ৩ দিনের মোট" } },
  { id: "rain_7d", group: "rain", unit: "mm", formula: "rainSum", name: { en: "Rain, 7 days", bn: "বৃষ্টি, ৭ দিন" }, how: { en: "Total of the 7 days before", bn: "আগের ৭ দিনের মোট" } },
  { id: "rain_14d", group: "rain", unit: "mm", formula: "rainSum", name: { en: "Rain, 14 days", bn: "বৃষ্টি, ১৪ দিন" }, how: { en: "Total of the 14 days before", bn: "আগের ১৪ দিনের মোট" } },
  { id: "rain_30d", group: "rain", unit: "mm", formula: "rainSum", name: { en: "Rain, 30 days", bn: "বৃষ্টি, ৩০ দিন" }, how: { en: "Total of the 30 days before: how wet the ground is", bn: "আগের ৩০ দিনের মোট: মাটি কতটা ভেজা" } },
  { id: "river_log_discharge", group: "river", unit: "log₁₀ m³/s", formula: "riverLog", name: { en: "River flow (log)", bn: "নদীর প্রবাহ (লগ)" }, how: { en: "Yesterday's modelled flow, on a log scale", bn: "গতকালের মডেল-প্রবাহ, লগ স্কেলে" } },
  { id: "river_change_3d", group: "river", unit: "%", share: true, formula: "riverChange", name: { en: "River change, 3 days", bn: "নদীর পরিবর্তন, ৩ দিন" }, how: { en: "How much the flow rose or fell in 3 days", bn: "৩ দিনে প্রবাহ কতটা বেড়েছে বা কমেছে" } },
  { id: "river_vs_30d_mean", group: "river", unit: "×", formula: "riverRatio", name: { en: "River against its month", bn: "মাসের তুলনায় নদী" }, how: { en: "Yesterday's flow divided by its mean over the 30 days before", bn: "গতকালের প্রবাহ ÷ আগের ৩০ দিনের গড়" } },
  { id: "river_distance_km", group: "land", unit: "km", name: { en: "Distance to the river point", bn: "নদী-বিন্দুর দূরত্ব" }, how: { en: "From the district's rain point to the nearest of 9 river points", bn: "জেলার বৃষ্টি-বিন্দু থেকে ৯টি নদী-বিন্দুর নিকটতমটি" } },
  { id: "hazard_share_10yr", group: "land", unit: "%", share: true, name: { en: "Land in the 10-year flood zone", bn: "১০ বছরের বন্যা-এলাকায় জমি" }, how: { en: "Share of the district a 1-in-10-year river flood would cover (JRC model)", bn: "১০ বছরে একবারের নদী-বন্যায় জেলার যত অংশ ডুবত (JRC মডেল)" } },
  { id: "hazard_share_100yr", group: "land", unit: "%", share: true, name: { en: "Land in the 100-year flood zone", bn: "১০০ বছরের বন্যা-এলাকায় জমি" }, how: { en: "The same for a 1-in-100-year flood", bn: "১০০ বছরে একবারের বন্যার জন্য একই হিসাব" } },
  { id: "last_flooded_share", group: "satellite", unit: "%", share: true, name: { en: "Flooded share, last pass", bn: "ডোবা অংশ, শেষ ছবি" }, how: { en: "Share under unusual water at the latest satellite pass", bn: "শেষ স্যাটেলাইট ছবিতে অস্বাভাবিক পানির নিচে থাকা অংশ" } },
  { id: "days_since_last_observation", group: "satellite", unit: "d", name: { en: "Age of that pass", bn: "ওই ছবির বয়স" }, how: { en: "Days since that pass (up to 30)", bn: "ওই ছবির পর কত দিন গেছে (সর্বোচ্চ ৩০)" } },
  { id: "max_flooded_share_14d", group: "satellite", unit: "%", share: true, name: { en: "Highest flooded share, 14 days", bn: "সর্বোচ্চ ডোবা অংশ, ১৪ দিন" }, how: { en: "The most water seen in the last two weeks", bn: "গত দুই সপ্তাহে দেখা সর্বোচ্চ পানি" } },
  { id: "month", group: "season", unit: "", name: { en: "Month", bn: "মাস" }, how: { en: "Month number, 1 to 12", bn: "মাসের নম্বর, ১ থেকে ১২" } },
];

export const GROUPS: Record<(typeof INPUTS)[number]["group"], Words> = {
  rain: { en: "Rain", bn: "বৃষ্টি" }, river: { en: "River", bn: "নদী" }, land: { en: "Land", bn: "ভূমি" },
  satellite: { en: "Satellite", bn: "স্যাটেলাইট" }, season: { en: "Season", bn: "মৌসুম" },
};
