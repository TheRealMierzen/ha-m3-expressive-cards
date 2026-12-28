import { Band, ComputedBodyStats, Level, MetricKey, MetricVal, distanceFromGood, formatHours } from "./compute";
import { BodyStatsCardConfig } from "./types";

/** How far back a reading's change is measured. A wearable's figures move
 * night to night, so they are held against the week before. A scale's move
 * slowly, and over a week most of what shows is the scale's own noise, so
 * they are held against a month ago. */
export type TrendWindow = 7 | 30;

interface Spec {
  key: MetricKey;
  label: string;
  /** For a tile a quarter of the card wide. */
  short: string;
  icon: string;
  /** The config options whose entities this reading is made from; the first
   * is the one a tap opens. */
  entities: Array<keyof BodyStatsCardConfig>;
  /** Comes from the scale, so it fades once the last weigh-in is old. */
  scale?: boolean;
  window?: TrendWindow;
  /** The ends of the range bar, where the band alone does not suggest them. */
  domain?: [number, number];
  /** A value on the bar's scale, as text. */
  format?: (v: number) => string;
  /** Said in place of the line worked out from the band. */
  hint?: string;
  /** A change in the value, as text without its sign. "" for one too small
   * to show. */
  change?: (d: number) => string;
}

const fixed = (digits: number, unit = "") => (v: number) => `${v.toFixed(digits)}${unit}`;
const whole = (unit = "") => (v: number) => `${Math.round(v)}${unit}`;
/** A change, hidden when it rounds to nothing at the precision shown. */
const changeOf = (digits: number, unit = "") => (d: number) => (Number(d.toFixed(digits)) === 0 ? "" : `${d.toFixed(digits)}${unit}`);

function changeInHours(d: number): string {
  const minutes = Math.round(d * 60);
  if (minutes === 0) return "";
  return minutes < 60 ? `${minutes} min` : formatHours(d);
}

/** In the order they read on the card: last night first, then the heart,
 * then what the scale says, then the eyes. */
const SPECS: Spec[] = [
  { key: "sleep_duration", label: "Time asleep", short: "Asleep", icon: "mdi:sleep", entities: ["sleep_duration_entity"], window: 7, domain: [4, 9], format: (v) => `${v} h`, change: changeInHours },
  { key: "sleep_efficiency", label: "Sleep efficiency", short: "Efficiency", icon: "mdi:bed-clock", entities: ["sleep_efficiency_entity"], window: 7, domain: [60, 100], format: whole("%"), change: changeOf(0, "%") },
  { key: "recovery", label: "Recovery", short: "Recovery", icon: "mdi:heart-flash", entities: ["hrv_entity", "resting_hr_entity", "hrv_normal_entity", "resting_hr_normal_entity"] },
  { key: "hrv", label: "Heart rate variability", short: "HRV", icon: "mdi:sine-wave", entities: ["hrv_entity"], window: 7, change: changeOf(0, " ms") },
  { key: "resting_hr", label: "Resting heart rate", short: "Resting HR", icon: "mdi:heart-pulse", entities: ["resting_hr_entity"], window: 7, domain: [40, 100], format: whole(" bpm"), change: changeOf(0, " bpm") },
  { key: "oxygen", label: "Blood oxygen", short: "Oxygen", icon: "mdi:lungs", entities: ["oxygen_entity"], window: 7, domain: [86, 100], format: whole("%"), change: changeOf(0, "%") },
  { key: "activity", label: "Active this week", short: "Active", icon: "mdi:run-fast", entities: ["activity_entity"] },
  { key: "weight", label: "Weight", short: "Weight", icon: "mdi:scale-bathroom", entities: ["weight_entity"], scale: true, window: 30, change: changeOf(1, " kg") },
  { key: "bmi", label: "BMI", short: "BMI", icon: "mdi:human-male-height", entities: ["bmi_entity"], scale: true, window: 30, format: fixed(1), change: changeOf(1) },
  { key: "body_fat", label: "Body fat", short: "Body fat", icon: "mdi:water-opacity", entities: ["body_fat_entity"], scale: true, window: 30, format: whole("%"), change: changeOf(1, "%") },
  { key: "visceral_fat", label: "Visceral fat", short: "Visceral", icon: "mdi:chart-donut", entities: ["visceral_fat_entity"], scale: true, window: 30, domain: [1, 20], format: whole(), change: changeOf(0) },
  { key: "muscle_mass", label: "Muscle mass", short: "Muscle", icon: "mdi:arm-flex", entities: ["muscle_mass_entity"], scale: true, window: 30, format: whole(" kg"), change: changeOf(1, " kg") },
  { key: "protein", label: "Protein", short: "Protein", icon: "mdi:food-drumstick", entities: ["protein_entity"], scale: true, window: 30, domain: [10, 22], format: whole("%"), change: changeOf(1, "%") },
  { key: "bone_mass", label: "Bone mass", short: "Bone", icon: "mdi:bone", entities: ["bone_mass_entity"], scale: true, window: 30, format: fixed(1, " kg"), change: changeOf(2, " kg") },
  { key: "water", label: "Body water", short: "Water", icon: "mdi:water-percent", entities: ["water_entity"], scale: true, window: 30, format: whole("%"), change: changeOf(1, "%") },
  { key: "eyesight_left", label: "Left eye", short: "Left eye", icon: "mdi:eye-outline", entities: ["eyesight_left_entity"], hint: "Healthy is 20/20 or better", domain: [10, 60], format: (v) => `20/${Math.round(v)}` },
  { key: "eyesight_right", label: "Right eye", short: "Right eye", icon: "mdi:eye-outline", entities: ["eyesight_right_entity"], hint: "Healthy is 20/20 or better", domain: [10, 60], format: (v) => `20/${Math.round(v)}` },
];

export const METRIC_KEYS: MetricKey[] = SPECS.map((s) => s.key);
export const METRIC_LABELS: Record<string, string> = Object.fromEntries(SPECS.map((s) => [s.key, s.label]));

/** The tiles kept on show when the config names none: the four that answer
 * "how am I doing" without opening anything. */
export const DEFAULT_PINNED: MetricKey[] = ["weight", "body_fat", "resting_hr", "activity"];
export const MAX_PINNED = 4;

/** One stretch of a range bar. */
export interface Zone {
  level: Level;
  /** Share of the bar's width, 0-1. */
  share: number;
  /** The reading sits in this one. */
  active: boolean;
}

export interface Range {
  zones: Zone[];
  /** Where the reading sits along the bar, 0-1. */
  at: number;
  low: string;
  high: string;
}

export interface Reading {
  key: MetricKey;
  label: string;
  short: string;
  icon: string;
  val: MetricVal;
  /** Opened on tap. */
  entityId?: string;
  /** Every entity this reading is made from. */
  entityIds: string[];
  /** A scale reading whose last weigh-in is too old: shown faded and left
   * out of the verdict. */
  stale: boolean;
  /** Counted in "n of m in range". False for weight, which repeats BMI's
   * verdict, and for anything stale or without a verdict. */
  judged: boolean;
  /** One line on what healthy looks like, or on why this reads as it does. */
  hint: string;
  range: Range | null;
  band: Band | null;
  window: TrendWindow | null;
  /** A fixed line in place of a change, e.g. "of 150". */
  note: string;
  change: (d: number) => string;
}

function hintFor(spec: Spec, band: Band): string {
  if (spec.hint) return spec.hint;
  const f = spec.format ?? ((v: number) => String(v));
  // The bare number where the unit would only repeat itself.
  const n = (v: number) => f(v).replace(/ (kg|bpm)$/, "");
  const unit = /(kg|bpm)$/.exec(f(0))?.[0];
  const tail = unit ? ` ${unit}` : "";
  const low = Number.isFinite(band.goodMin);
  const high = Number.isFinite(band.goodMax);
  if (low && high) return `Healthy is ${n(band.goodMin)} to ${n(band.goodMax)}${tail}`;
  if (high) return `Healthy is ${n(band.goodMax)}${tail} or under`;
  if (low) return `Aim for ${n(band.goodMin)}${tail} or more`;
  return "";
}

/** The bar a reading is drawn against: bad, borderline and healthy stretches
 * in the order the numbers run, with the reading marked on it. */
function rangeFor(spec: Spec, band: Band, value: number): Range {
  const edges = [band.okMin, band.goodMin, band.goodMax, band.okMax].filter(Number.isFinite);
  let [lo, hi] = spec.domain ?? [Math.min(...edges), Math.max(...edges)];
  if (!spec.domain) {
    const pad = (hi - lo) * 0.3 || Math.abs(hi) * 0.2 || 1;
    lo -= pad;
    hi += pad;
  }
  // A reading off the end of the usual scale stretches it rather than
  // sitting on the edge looking like a reading that is merely at the limit.
  const reach = (hi - lo) * 0.06;
  lo = Math.min(lo, value - reach);
  hi = Math.max(hi, value + reach);

  const cuts = [...new Set([lo, ...edges.filter((e) => e > lo && e < hi), hi])].sort((a, b) => a - b);
  const levelAt = (x: number): Level =>
    x >= band.goodMin && x <= band.goodMax ? "good" : x >= band.okMin && x <= band.okMax ? "ok" : "bad";
  const zones: Zone[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const from = cuts[i];
    const to = cuts[i + 1];
    const level = levelAt((from + to) / 2);
    const share = (to - from) / (hi - lo);
    const last = zones[zones.length - 1];
    if (last && last.level === level) last.share += share;
    else zones.push({ level, share, active: false });
  }
  // Slivers too thin to see (body fat's borderline strip above the band is
  // a thousandth of a point wide) would only add a stray gap to the bar.
  const visible = zones.filter((z) => z.share >= 0.02);
  const current = levelAt(value);
  const at = (value - lo) / (hi - lo);
  let run = 0;
  for (const zone of visible) {
    const total = visible.reduce((sum, z) => sum + z.share, 0);
    const end = run + zone.share / total;
    if (zone.level === current && at >= run - 0.001 && at <= end + 0.001) zone.active = true;
    run = end;
  }
  if (!visible.some((z) => z.active)) {
    const fallback = visible.find((z) => z.level === current);
    if (fallback) fallback.active = true;
  }
  const f = spec.format ?? ((v: number) => String(v));
  return { zones: visible, at: Math.min(0.97, Math.max(0.03, at)), low: f(lo), high: f(hi) };
}

/** Recovery has three steps rather than a scale, so its bar is three equal
 * stretches with the marker in the middle of one. */
function recoveryRange(val: MetricVal): Range | null {
  if (val.value == null || val.level == null) return null;
  const order: Level[] = ["bad", "ok", "good"];
  return {
    zones: order.map((level) => ({ level, share: 1 / 3, active: level === val.level })),
    at: (order.indexOf(val.level) + 0.5) / 3,
    low: "Low",
    high: "Normal",
  };
}

/** Every configured reading, in display order. */
export function buildReadings(c: BodyStatsCardConfig, v: ComputedBodyStats): Reading[] {
  const hasUsual = Boolean(c.hrv_normal_entity || c.resting_hr_normal_entity);
  const readings: Reading[] = [];
  for (const spec of SPECS) {
    const entityIds = spec.entities.map((option) => c[option]).filter((id): id is string => typeof id === "string" && id !== "");
    const own = c[spec.entities[0]];
    if (spec.key === "recovery") {
      if (!hasUsual) continue;
    } else if (typeof own !== "string" || own === "") {
      continue;
    }
    // Heart rate variability is judged through recovery, which already says
    // the number. It gets a row of its own only when there is no usual
    // figure to judge it against.
    if (spec.key === "hrv" && hasUsual) continue;

    const val = v.vals[spec.key];
    const stale = v.stale && spec.scale === true;
    const band = v.bands[spec.key] ?? null;
    const range =
      spec.key === "recovery" ? recoveryRange(val) : band && val.value != null ? rangeFor(spec, band, val.value) : null;
    readings.push({
      key: spec.key,
      label: spec.label,
      short: spec.short,
      icon: spec.icon,
      val,
      entityId: spec.key === "recovery" ? (c.hrv_entity ?? c.resting_hr_entity) : entityIds[0],
      entityIds,
      stale,
      judged: val.level != null && !stale && spec.key !== "weight",
      hint: spec.key === "recovery" ? v.recoveryWhy : band ? hintFor(spec, band) : "",
      range,
      band,
      window: spec.window ?? null,
      note: spec.key === "activity" ? `of ${v.activityGoal}` : "",
      change: spec.change ?? (() => ""),
    });
  }
  return readings;
}

/** Which readings stand as tiles. A name the config gives that is not wired
 * up is skipped rather than drawn empty, and the default set is topped up
 * from whatever else is there, so a card with only a wearable still gets
 * four tiles. A set chosen in the config is taken as chosen. */
export function pinnedReadings(c: BodyStatsCardConfig, readings: Reading[]): Reading[] {
  const byKey = new Map(readings.map((r) => [r.key as string, r]));
  if (Array.isArray(c.pinned)) {
    return c.pinned.map((key) => byKey.get(key)).filter((r): r is Reading => r !== undefined).slice(0, MAX_PINNED);
  }
  const picked = DEFAULT_PINNED.map((key) => byKey.get(key)).filter((r): r is Reading => r !== undefined);
  for (const reading of readings) {
    if (picked.length >= MAX_PINNED) break;
    if (!picked.includes(reading)) picked.push(reading);
  }
  return picked;
}

export type Direction = "better" | "worse" | "neutral";

/** Whether a change moved a reading towards its healthy band or away from
 * it. A move that stays inside the band is neither: resting heart rate going
 * from 55 to 58 is not news. */
export function directionOf(reading: Reading, delta: number): Direction {
  if (!reading.band || reading.val.value == null) return "neutral";
  const now = distanceFromGood(reading.val.value, reading.band);
  const before = distanceFromGood(reading.val.value - delta, reading.band);
  if (now > before) return "worse";
  if (now < before) return "better";
  return "neutral";
}
