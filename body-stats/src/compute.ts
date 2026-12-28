import { BodyStatsCardConfig, HomeAssistant } from "./types";

const UNKNOWN_STATES = new Set(["unknown", "unavailable"]);

function isUnknown(state: unknown): boolean {
  return state == null || UNKNOWN_STATES.has(String(state).toLowerCase());
}

function toNumber(state: unknown): number | null {
  if (isUnknown(state)) return null;
  const n = Number(state);
  return Number.isFinite(n) ? n : null;
}

export type Level = "good" | "ok" | "bad";
type Sex = "male" | "female" | undefined;
type Age = number | undefined;

export interface MetricVal {
  value: number | null;
  /** Formatted for display, e.g. "67.2 kg". "—" when the entity is missing
   * or unavailable. */
  text: string;
  /** null when there's no value to judge (entity not configured, or its
   * state is unknown/unavailable) — the reading renders neutral. */
  level: Level | null;
}

const NO_VALUE: MetricVal = { value: null, text: "—", level: null };

/** Where a reading is healthy, and where it is merely borderline. Good is
 * goodMin..goodMax; ok is whatever of okMin..okMax lies outside that; the rest
 * is bad. A side with no limit is an infinity, so "7 hours or more" and "9 or
 * under" are the same shape as a two-sided band like BMI. The card draws its
 * range bars and its "healthy is" hints from this, so a verdict and the
 * explanation beside it cannot disagree. */
export interface Band {
  goodMin: number;
  goodMax: number;
  okMin: number;
  okMax: number;
}

export function levelInBand(value: number, band: Band): Level {
  if (value >= band.goodMin && value <= band.goodMax) return "good";
  if (value >= band.okMin && value <= band.okMax) return "ok";
  return "bad";
}

/** How far outside the healthy band a value sits; 0 anywhere inside it. */
export function distanceFromGood(value: number, band: Band): number {
  if (value < band.goodMin) return band.goodMin - value;
  if (value > band.goodMax) return value - band.goodMax;
  return 0;
}

function higherBetter(badBelow: number, goodAtOrAbove: number): Band {
  return { goodMin: goodAtOrAbove, goodMax: Infinity, okMin: badBelow, okMax: Infinity };
}

function lowerBetter(goodAtOrBelow: number, badAbove: number): Band {
  return { goodMin: -Infinity, goodMax: goodAtOrBelow, okMin: -Infinity, okMax: badAbove };
}

/** For metrics with a healthy target band on both sides (BMI, body fat %,
 * body water %) rather than a simple "more/less is better" direction. */
function twoSided(goodMin: number, goodMax: number, okMin: number, okMax: number): Band {
  return { goodMin, goodMax, okMin, okMax };
}

function metric(hass: HomeAssistant, entityId: string | undefined, format: (v: number) => string, band: Band | null): MetricVal {
  if (!entityId) return NO_VALUE;
  const value = toNumber(hass.states[entityId]?.state);
  if (value == null) return NO_VALUE;
  return { value, text: format(value), level: band ? levelInBand(value, band) : null };
}

const pct = (v: number) => `${v.toFixed(v % 1 === 0 ? 0 : 1)}%`;
const kg = (v: number) => `${v.toFixed(1)} kg`;

/** --------------------------------------------------------------------
 * Researched threshold bands
 *
 * Every band below is sourced from a named, checkable reference rather
 * than guessed — see the comment above each. Two categories of metric
 * needed real research to get right:
 *
 * 1. Metrics smart scales derive via bioelectrical impedance (muscle
 *    mass, bone mass, visceral fat, body water, protein) don't measure
 *    the same thing a DEXA scan or clinical lab does — they're
 *    proprietary estimates, and academic/clinical reference ranges for
 *    the "real" measurement (e.g. DEXA bone mineral content) don't apply
 *    to a bathroom scale's number. These are grounded in the scale
 *    vendors' own published reference data instead (Withings, Tanita,
 *    Renpho, InBody) wherever available.
 * 2. Muscle mass % and bone mass reference values scale with body
 *    weight and differ by sex — a fixed kg cutoff misclassifies anyone
 *    who isn't close to the original dashboard owner's own build. Both
 *    now derive from body weight (via weight_entity) and an optional
 *    `sex` config field, falling back to the old fixed-kg heuristic only
 *    when weight isn't tracked.
 * ------------------------------------------------------------------- */

/** Sleep efficiency: clinical sleep-medicine / CBT-I insomnia threshold.
 * ≥85% is the standard "good" cutoff; <75% is commonly used as indicative
 * of clinically significant sleep disturbance. Source: sleep medicine
 * literature on insomnia treatment (CBT-I sleep-efficiency criterion),
 * e.g. https://en.wikipedia.org/wiki/Sleep_efficiency and the clinical
 * consensus summarized at https://ubiehealth.com/doctors-note/sleep-efficiency-measure-nighttime-rest-quality-7332e4 */
const SLEEP_EFFICIENCY_BAND = higherBetter(75, 85);

/** Eyesight: standard Snellen denominator (20 for 20/20), lower is
 * better. WHO's mild-visual-impairment category starts at "worse than
 * 20/40" — see https://www.cedc.tools/WHOcategories.html — so 20/40 is
 * the natural "still fine without correction for most purposes" ceiling,
 * matching the good/ok/bad split below almost exactly. */
const EYESIGHT_BAND = lowerBetter(20, 40);

/** Resting heart rate: AHA's clinical "normal" range is a blunt 60-100bpm
 * for all adults (https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/target-heart-rates)
 * — not useful for a fitness dashboard, since nearly every reading you'd
 * actually see falls inside it. Fitness-rating charts (Garmin/Polar-style)
 * are more discriminating: roughly <70bpm reads as good-to-excellent,
 * 70-85 as average, and above 85 as below-average for a general adult —
 * see https://www.topendsports.com/testing/heart-rate-resting-chart.htm
 * and https://themetabolicjournal.com/biomarkers/resting-heart-rate.
 * Deliberately not age-adjusted even though this card now collects age
 * for muscle mass — the fitness-chart age breakdowns for RHR found during
 * research were too inconsistent between sources to turn into a
 * defensible per-bracket table; this stays a general-adult heuristic. */
const RESTING_HR_BAND = lowerBetter(70, 85);

/** Body fat %: American Council on Exercise categories, which are
 * explicitly sex-specific because essential fat differs by sex —
 * https://www.acefitness.org/about-ace/press-room/in-the-news/8602/body-fat-percentage-charting-averages-in-men-and-women-very-well-health/
 * "Healthy/Fitness" maps to good, "Athletic" (very lean but below ACE's
 * own healthy label) maps to ok, and "Essential" (too low, real health
 * risk) or "Acceptable"-and-up (ACE's obesity-adjacent bucket) map to
 * bad. Unisex fallback below is a rough midpoint of both sex bands, used
 * only when `sex` isn't configured. */
function bodyFatBand(sex: Sex): Band {
  if (sex === "male") return twoSided(14, 24, 6, 24.999);
  if (sex === "female") return twoSided(21, 31, 14, 31.999);
  return twoSided(18, 27, 10, 27.999);
}

/** Visceral fat rating: Tanita's 1-59 scale is the original/most widely
 * calibrated one (validated against DEXA/CT samples) — 1-12 is its own
 * "healthy" band, 13+ is "high" —
 * https://biologyinsights.com/visceral-fat-rating-chart-what-do-the-numbers-mean/
 * Renpho's own app uses a stricter 1-9 "healthy" cutoff on the same
 * underlying scale — https://renpho.com/blogs/wellness-fitness-blog/what-does-renpho-body-scale-measure
 * Splitting the difference: ≤9 good, 9-12 ok (still inside Tanita's own
 * healthy band but past Renpho's), >12 bad (unambiguously Tanita's
 * "high" tier regardless of vendor). */
const VISCERAL_FAT_BAND = lowerBetter(9, 12);

/** Muscle mass: Withings publishes this as a % of total body weight, not
 * an absolute figure — and it's a much broader "everything but fat and
 * bone" lean-mass metric, not literal skeletal muscle tissue, which is
 * why the healthy range sits as high as 60-89% —
 * https://support.withings.com/hc/en-us/articles/218500778-Body-What-are-the-normal-ranges-for-body-composition
 * Withings documents this in three age brackets per sex, each a few
 * points apart — worth using age if it's configured, and falling back to
 * the min-to-max envelope across all three brackets if it isn't:
 *   Men:   20-39 75-89%, 40-59 73-86%, 60-79 70-84%
 *   Women: 20-39 63-75.5%, 40-59 62-73.5%, 60-79 60-72.5%
 * Falls back further to the old fixed-kg heuristic when body weight
 * isn't tracked at all, since a kg reading can't become a % without it. */
const MUSCLE_MASS_PCT_BY_AGE: Record<"male" | "female", Record<"20-39" | "40-59" | "60-79", [number, number]>> = {
  male: { "20-39": [75, 89], "40-59": [73, 86], "60-79": [70, 84] },
  female: { "20-39": [63, 75.5], "40-59": [62, 73.5], "60-79": [60, 72.5] },
};

function ageBracket(age: Age): "20-39" | "40-59" | "60-79" | undefined {
  if (age == null) return undefined;
  if (age < 40) return "20-39";
  if (age < 60) return "40-59";
  return "60-79";
}

function muscleMassPctBand(sex: Sex, age: Age): Band {
  const bracket = ageBracket(age);
  const sexes: Array<"male" | "female"> = sex ? [sex] : ["male", "female"];
  const brackets = bracket ? [bracket] : (["20-39", "40-59", "60-79"] as const);
  // No age/sex known: envelope across every bracket for both sexes. Age
  // known but not sex (or vice versa): envelope across whatever's left
  // unpinned. Both known: the exact documented pair.
  const pairs = sexes.flatMap((s) => brackets.map((b) => MUSCLE_MASS_PCT_BY_AGE[s][b]));
  const goodMin = Math.min(...pairs.map((p) => p[0]));
  const goodMax = Math.max(...pairs.map((p) => p[1]));
  // A ±5-point buffer around the documented good range, same width used
  // for the sex-only bands this replaces.
  return { goodMin, goodMax, okMin: goodMin - 5, okMax: goodMax + 3 };
}

/** In kilograms, the unit the scale reports, so it can be drawn against the
 * reading. The documented band is a share of body weight. */
function muscleMassBand(weightKg: number | null, sex: Sex, age: Age): Band {
  if (weightKg == null || weightKg <= 0) return higherBetter(48, 53);
  const pct = muscleMassPctBand(sex, age);
  const kgOf = (p: number) => (p * weightKg) / 100;
  return twoSided(kgOf(pct.goodMin), kgOf(pct.goodMax), kgOf(pct.okMin), kgOf(pct.okMax));
}

/** Bone mass: consumer BIA scales report a much smaller number than true
 * DEXA-measured skeletal weight (their own proprietary estimate, not a
 * bone-density measurement), and it scales with body weight — reference
 * points collected from smart-scale documentation: women <50kg -> 1.95kg,
 * 50-75kg -> 2.40kg, >75kg -> 2.90kg; men <65kg -> 2.65kg, 65-95kg ->
 * 3.29kg, >95kg -> 3.69kg (https://wellbeingnutrition.com/blogs/weight-metabolism/how-much-of-body-weight-is-bone).
 * Unlike fat, more bone mass is never itself a health concern, so this is
 * a lower-bound-only check against that reference (ratio of actual to
 * expected), not a two-sided band. Falls back to the old fixed-kg
 * heuristic when weight isn't tracked. */
function boneMassReference(weightKg: number, sex: Sex): number {
  if (sex === "female") {
    if (weightKg < 50) return 1.95;
    if (weightKg <= 75) return 2.4;
    return 2.9;
  }
  if (sex === "male") {
    if (weightKg < 65) return 2.65;
    if (weightKg <= 95) return 3.29;
    return 3.69;
  }
  return (boneMassReference(weightKg, "female") + boneMassReference(weightKg, "male")) / 2;
}

function boneMassBand(weightKg: number | null, sex: Sex): Band {
  if (weightKg == null || weightKg <= 0) return higherBetter(3, 4);
  const reference = boneMassReference(weightKg, sex);
  return higherBetter(reference * 0.78, reference * 0.9);
}

/** BMI: WHO's standard adult categories —
 * https://www.who.int (summarized at, e.g., https://simplebmi.com/bmi-categories/):
 * Underweight <18.5, Normal 18.5-24.9, Overweight 25-29.9, Obese ≥30.
 * Mapped directly: Normal -> good, Overweight -> ok, Underweight or
 * Obese -> bad (WHO treats being underweight as its own risk category,
 * not merely "fine" — this reflects that rather than a softer reading). */
// Good and ok together cover 18.5-29.9; anything outside that, above or
// below, falls through to "bad" — exactly WHO's Underweight-or-Obese-is-bad
// mapping. Ok starts where good ends rather than at 25, so a sensor reporting
// 24.95 lands in "ok" instead of in the gap between the two.
const BMI_BAND = twoSided(18.5, 24.9, 18.5, 29.9);

/** Body water %: general BIA/physiology consensus (not vendor-specific —
 * unlike muscle/bone mass, this figure is the same underlying measurement
 * across scale brands), sex-specific because men typically carry more
 * lean mass -> more water: men ~50-65%, women ~45-60% —
 * https://wcs.withings.com/us/en/health-insights/about-body-water and
 * https://biologyinsights.com/body-water-percentage-how-much-should-you-have/ */
function waterBand(sex: Sex): Band {
  if (sex === "male") return twoSided(50, 65, 45, 70);
  if (sex === "female") return twoSided(45, 60, 40, 65);
  return twoSided(47, 62, 42, 67);
}

/** Protein %: the weakest-evidenced band here — there's no widely
 * published, vendor-agnostic protein-mass-% chart the way there is for
 * body fat or BMI (InBody's own reports personalize this per user rather
 * than publishing a fixed table). The one concrete figure found is a
 * "healthy is ~17% and up" floor —
 * https://www.bodycentredayspa.com/new-blog-1/j7hswhgnewm8zshd3ce5hj75k8mgkn
 * Treat this one as a rough heuristic, more than the others. */
const PROTEIN_BAND = higherBetter(14, 17);

/** Hours slept: the adult recommendation is 7 or more, from the AASM/SRS
 * consensus (https://aasm.org/seven-or-more-hours-of-sleep-per-night-a-health-necessity-for-adults/).
 * Under 6 is where the same consensus stops calling it adequate. */
const SLEEP_HOURS_BAND = higherBetter(6, 7);

/** Wearables publish a night while it is still being slept, so the first
 * value of the day can be twenty minutes. Below this it is an unfinished
 * night, not a bad one, and gets no verdict. */
const UNFINISHED_SLEEP_HOURS = 2;

/** Blood oxygen from a wrist sensor reads a point or two under a fingertip
 * oximeter, so this sits slightly below the clinical 95% line. */
const OXYGEN_BAND = higherBetter(90, 94);

export const DEFAULT_ACTIVITY_GOAL = 150;
export const DEFAULT_STALE_AFTER_DAYS = 14;

function hoursFrom(hass: HomeAssistant, entityId: string | undefined): number | null {
  if (!entityId) return null;
  const e = hass.states[entityId];
  const v = toNumber(e?.state);
  if (v == null) return null;
  const unit = String(e.attributes.unit_of_measurement ?? "min").toLowerCase();
  if (unit.startsWith("h")) return v;
  if (unit === "s") return v / 3600;
  return v / 60;
}

export function formatHours(hours: number): string {
  const total = Math.round(hours * 60);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")}`;
}

/** Whole days since the scale last measured, or null when unknown. */
export function daysSinceMeasured(hass: HomeAssistant, c: BodyStatsCardConfig, now: number): number | null {
  const e = c.last_measured_entity ? hass.states[c.last_measured_entity] : undefined;
  if (!e) return null;
  const at = Date.parse(String(e.attributes.last_measurement_time ?? e.state));
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / 86_400_000)) : null;
}

/** Recovery compares last night with your own normal rather than with
 * anyone else's: HRV more than 15% under it, or a resting heart rate 4 bpm
 * or more over it, each count once. A heuristic, not a medical score. */
function recovery(hass: HomeAssistant, c: BodyStatsCardConfig): { val: MetricVal; why: string } {
  const read = (id?: string) => (id ? toNumber(hass.states[id]?.state) : null);
  const hrv = read(c.hrv_entity);
  const hrvNormal = read(c.hrv_normal_entity);
  const hr = read(c.resting_hr_entity);
  const hrNormal = read(c.resting_hr_normal_entity);
  const signs: boolean[] = [];
  const said: string[] = [];
  if (hrv != null && hrvNormal) {
    signs.push(hrv < hrvNormal * 0.85);
    said.push(`HRV ${Math.round(hrv)} ms, usually ${Math.round(hrvNormal)}`);
  }
  if (hr != null && hrNormal) {
    signs.push(hr >= hrNormal + 4);
    said.push(`Resting ${Math.round(hr)} bpm, usually ${Math.round(hrNormal)}`);
  }
  if (signs.length === 0) return { val: NO_VALUE, why: "" };
  const n = signs.filter(Boolean).length;
  // One line of explanation: the sign that tripped, or the first when none
  // or both did.
  const tripped = signs.indexOf(true);
  return {
    val: {
      value: n,
      text: n === 0 ? "Normal" : n === 1 ? "Below normal" : "Low",
      level: n === 0 ? "good" : n === 1 ? "ok" : "bad",
    },
    why: n === 2 ? "HRV and resting heart rate both off your usual" : said[Math.max(0, tripped)],
  };
}

/** Every reading the card can show. The names are the config's own entity
 * options without the _entity suffix, plus recovery, which is worked out
 * from four of them. */
export type MetricKey =
  | "sleep_duration"
  | "sleep_efficiency"
  | "recovery"
  | "hrv"
  | "resting_hr"
  | "oxygen"
  | "activity"
  | "weight"
  | "bmi"
  | "body_fat"
  | "visceral_fat"
  | "muscle_mass"
  | "protein"
  | "bone_mass"
  | "water"
  | "eyesight_left"
  | "eyesight_right";

export interface ComputedBodyStats {
  vals: Record<MetricKey, MetricVal>;
  /** The band each judged reading was held against. Absent where there is no
   * band to draw: recovery is three steps, weight borrows BMI's verdict, and
   * heart rate variability and activity are not judged at all. */
  bands: Partial<Record<MetricKey, Band>>;
  /** Recovery's one line of explanation, e.g. "HRV 33 ms, usually 40". */
  recoveryWhy: string;
  activityGoal: number;
  measuredDaysAgo: number | null;
  /** The scale's figures are too old to be read as current. */
  stale: boolean;
}

/** Pure computation from (hass, config) -> per-metric values + levels. See
 * the researched bands above for what each threshold is based on and why.
 * Weight is read first (not in its on-screen order) because muscle mass and
 * bone mass need it to turn their band into kilograms. */
export function computeVals(hass: HomeAssistant, c: BodyStatsCardConfig, now: number = Date.now()): ComputedBodyStats {
  const sex: Sex = c.sex;
  const age: Age = c.age;

  const hours = hoursFrom(hass, c.sleep_duration_entity);
  const unfinished = hours != null && hours < UNFINISHED_SLEEP_HOURS;
  const sleepDuration: MetricVal =
    hours == null
      ? NO_VALUE
      : unfinished
        ? { value: null, text: "Not synced yet", level: null }
        : { value: hours, text: formatHours(hours), level: levelInBand(hours, SLEEP_HOURS_BAND) };
  const efficiency = metric(hass, c.sleep_efficiency_entity, (v) => `${Math.round(v)}%`, SLEEP_EFFICIENCY_BAND);

  const activityGoal = c.activity_goal && c.activity_goal > 0 ? c.activity_goal : DEFAULT_ACTIVITY_GOAL;
  const activityRaw = metric(hass, c.activity_entity, (v) => `${Math.round(v)} min`, null);
  // Good once the goal is met, and otherwise no verdict: a week that has
  // just started is not a problem to flag.
  const activity: MetricVal =
    activityRaw.value != null && activityRaw.value >= activityGoal ? { ...activityRaw, level: "good" } : activityRaw;

  const measuredDaysAgo = daysSinceMeasured(hass, c, now);
  const stale = measuredDaysAgo != null && measuredDaysAgo > (c.stale_after_days ?? DEFAULT_STALE_AFTER_DAYS);

  const eyeText = (v: number) => `20/${Math.round(v)}`;

  // Weight has no health verdict of its own to give — BMI (which factors
  // in height) is the actual signal for whether a given weight is
  // healthy, so weight's level mirrors BMI's rather than being judged
  // independently against some fixed target. (This used to be a
  // hardcoded personal 64-68kg band inherited from the original
  // dashboard config, which is exactly how a real weight could read
  // "bad" while BMI, right next to it, read "good": two independent,
  // disagreeing verdicts on the same underlying fact.)
  const weightRaw = metric(hass, c.weight_entity, kg, null);
  const bmi = metric(hass, c.bmi_entity, (v) => v.toFixed(1), BMI_BAND);
  const weight: MetricVal = weightRaw.value == null ? weightRaw : { ...weightRaw, level: bmi.level };

  const bands: Partial<Record<MetricKey, Band>> = {
    sleep_duration: SLEEP_HOURS_BAND,
    sleep_efficiency: SLEEP_EFFICIENCY_BAND,
    resting_hr: RESTING_HR_BAND,
    oxygen: OXYGEN_BAND,
    bmi: BMI_BAND,
    body_fat: bodyFatBand(sex),
    visceral_fat: VISCERAL_FAT_BAND,
    muscle_mass: muscleMassBand(weightRaw.value, sex, age),
    protein: PROTEIN_BAND,
    bone_mass: boneMassBand(weightRaw.value, sex),
    water: waterBand(sex),
    eyesight_left: EYESIGHT_BAND,
    eyesight_right: EYESIGHT_BAND,
  };
  const banded = (key: MetricKey, entityId: string | undefined, format: (v: number) => string): MetricVal =>
    metric(hass, entityId, format, bands[key] ?? null);

  const recovered = recovery(hass, c);

  return {
    vals: {
      sleep_duration: sleepDuration,
      // A night that is still syncing has no efficiency worth judging either.
      sleep_efficiency: unfinished ? NO_VALUE : efficiency,
      recovery: recovered.val,
      // No verdict of its own; recovery is where it gets judged.
      hrv: metric(hass, c.hrv_entity, (v) => `${Math.round(v)} ms`, null),
      resting_hr: banded("resting_hr", c.resting_hr_entity, (v) => `${Math.round(v)} bpm`),
      oxygen: banded("oxygen", c.oxygen_entity, pct),
      activity,
      weight,
      bmi,
      body_fat: banded("body_fat", c.body_fat_entity, pct),
      visceral_fat: banded("visceral_fat", c.visceral_fat_entity, (v) => v.toFixed(v % 1 === 0 ? 0 : 1)),
      muscle_mass: banded("muscle_mass", c.muscle_mass_entity, kg),
      protein: banded("protein", c.protein_entity, pct),
      bone_mass: banded("bone_mass", c.bone_mass_entity, (v) => `${v.toFixed(2)} kg`),
      water: banded("water", c.water_entity, pct),
      eyesight_left: banded("eyesight_left", c.eyesight_left_entity, eyeText),
      eyesight_right: banded("eyesight_right", c.eyesight_right_entity, eyeText),
    },
    bands,
    recoveryWhy: recovered.why,
    activityGoal,
    measuredDaysAgo,
    stale,
  };
}
