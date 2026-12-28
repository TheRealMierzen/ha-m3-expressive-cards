import { HassEntity } from "../src/types";

export interface FixtureState {
  sleepEfficiency: number;
  /** Snellen denominator (20 = 20/20) — lower is better. */
  eyesightLeft: number;
  eyesightRight: number;
  restingHr: number;
  bodyFat: number;
  visceralFat: number;
  muscleMass: number;
  boneMass: number;
  weight: number;
  bmi: number;
  water: number;
  protein: number;
  /** Simulates one sensor going unavailable without removing it from the
   * card's config — exercises the "entity configured but state unknown"
   * path, distinct from "never configured" (that's tested by editing the
   * card's config itself in main.ts). */
  restingHrUnavailable: boolean;
  /** Wearable extras, optional so the older presets stay readable. */
  minutesAsleep?: number;
  hrv?: number;
  oxygen?: number;
  activeMinutes?: number;
  weighedDaysAgo?: number;
}

function entity(id: string, state: string, extra: Partial<HassEntity["attributes"]> = {}): HassEntity {
  return {
    entity_id: id,
    state,
    // Long-term statistics only exist for entities that declare one.
    attributes: { friendly_name: id, state_class: "measurement", ...extra },
  };
}

export function buildFixtureEntities(s: FixtureState): HassEntity[] {
  return [
    entity("sensor.sleep_efficiency", String(s.sleepEfficiency), { unit_of_measurement: "%" }),
    entity("sensor.eyesight_left", String(s.eyesightLeft)),
    entity("sensor.eyesight_right", String(s.eyesightRight)),
    entity(
      "sensor.resting_heart_rate",
      s.restingHrUnavailable ? "unavailable" : String(s.restingHr),
      { unit_of_measurement: "bpm" }
    ),
    entity("sensor.body_fat", String(s.bodyFat), { unit_of_measurement: "%" }),
    entity("sensor.visceral_fat", String(s.visceralFat)),
    entity("sensor.muscle_mass", String(s.muscleMass), { unit_of_measurement: "kg" }),
    entity("sensor.bone_mass", String(s.boneMass), { unit_of_measurement: "kg" }),
    entity("sensor.body_weight", String(s.weight), { unit_of_measurement: "kg" }),
    entity("sensor.bmi", String(s.bmi)),
    entity("sensor.body_water", String(s.water), { unit_of_measurement: "%" }),
    entity("sensor.body_protein", String(s.protein), { unit_of_measurement: "%" }),
    entity("sensor.time_asleep", String(s.minutesAsleep ?? 445), { unit_of_measurement: "min" }),
    entity("sensor.heart_rate_variability", String(s.hrv ?? 41), { unit_of_measurement: "ms" }),
    entity("sensor.heart_rate_variability_normal", "40", { unit_of_measurement: "ms" }),
    // The usual resting rate follows the preset, so recovery is driven by HRV alone.
    entity("sensor.resting_heart_rate_normal", String(s.restingHr), { unit_of_measurement: "bpm" }),
    entity("sensor.blood_oxygen", String(s.oxygen ?? 96.2), { unit_of_measurement: "%" }),
    entity("sensor.active_minutes_this_week", String(s.activeMinutes ?? 90), { unit_of_measurement: "min" }),
    entity("bodymiscale.me", "ok", {
      last_measurement_time: new Date(Date.now() - (s.weighedDaysAgo ?? 2) * 86_400_000).toISOString(),
    }),
  ];
}

/** Three whole-body scenarios spanning the good/ok/bad bands in compute.ts,
 * a "mixed" one where good and bad readings sit side by side and the two
 * eyes differ, a "typical" one with a stale scale, and "watch": a mostly
 * healthy day with three things off, each with a different past behind it. */
export const PRESETS: Record<"good" | "ok" | "bad" | "mixed" | "typical" | "watch", FixtureState> = {
  watch: {
    sleepEfficiency: 88,
    eyesightLeft: 20,
    eyesightRight: 20,
    restingHr: 58,
    bodyFat: 19.8,
    visceralFat: 13,
    muscleMass: 60.1,
    boneMass: 3.4,
    weight: 78.4,
    bmi: 24.1,
    water: 56.1,
    protein: 17.4,
    restingHrUnavailable: false,
    minutesAsleep: 382,
    hrv: 33,
    oxygen: 96,
    activeMinutes: 90,
  },
  good: {
    sleepEfficiency: 92,
    eyesightLeft: 20,
    eyesightRight: 20,
    restingHr: 55,
    // Body fat and water sit where the male, female and blended bands all
    // overlap, so this preset is all clear whatever sex is set.
    bodyFat: 22,
    visceralFat: 6,
    muscleMass: 55,
    boneMass: 4.2,
    weight: 66.5,
    bmi: 21,
    water: 58,
    protein: 22,
    restingHrUnavailable: false,
  },
  ok: {
    sleepEfficiency: 78,
    eyesightLeft: 30,
    eyesightRight: 25,
    restingHr: 68,
    bodyFat: 22,
    visceralFat: 9,
    muscleMass: 50,
    boneMass: 3.4,
    weight: 64.5,
    bmi: 27,
    water: 58,
    protein: 17,
    restingHrUnavailable: false,
  },
  bad: {
    sleepEfficiency: 58,
    eyesightLeft: 60,
    eyesightRight: 70,
    restingHr: 88,
    bodyFat: 28,
    visceralFat: 13,
    muscleMass: 44,
    boneMass: 2.6,
    weight: 71,
    bmi: 33,
    water: 50,
    protein: 12,
    restingHrUnavailable: false,
    minutesAsleep: 310,
    hrv: 28,
    oxygen: 91.5,
    activeMinutes: 10,
  },
  mixed: {
    sleepEfficiency: 92, // good
    eyesightLeft: 20, // good
    eyesightRight: 50, // bad, and only the right eye says so
    restingHr: 55,
    bodyFat: 15, // good
    visceralFat: 13, // bad, right beside a good body fat
    muscleMass: 55, // good
    protein: 12, // bad, right beside a good muscle mass
    boneMass: 4.2,
    weight: 66.5, // takes BMI's verdict, but is not counted twice
    bmi: 33, // bad
    water: 68,
    restingHrUnavailable: false,
  },
  // An ordinary day whose last weigh-in is months old, so everything from
  // the scale is faded and left out of the verdict.
  typical: {
    sleepEfficiency: 80,
    eyesightLeft: 25,
    eyesightRight: 25,
    restingHr: 62,
    bodyFat: 20,
    visceralFat: 8,
    muscleMass: 50,
    boneMass: 3.0,
    weight: 70,
    bmi: 24,
    water: 58,
    protein: 18,
    restingHrUnavailable: false,
    activeMinutes: 170,
    weighedDaysAgo: 96,
  },
};

/** What an entity read a given number of days ago. */
export type Past = (daysAgo: number) => number;

/**
 * A past for every entity, derived from the same state the entities are
 * built from, so the two cannot disagree. By default each reading drifts
 * gently towards today's value. "watch" gives its three flagged readings
 * three different stories: visceral fat out of range for three weeks, sleep
 * short since two days ago, and a recovery that was normal until today.
 */
export function buildFixtureHistory(preset: string, s: FixtureState): Map<string, Past> {
  const drift = (now: number, perMonth: number): Past => (ago) => now - (perMonth * ago) / 30;
  const flat = (now: number): Past => () => now;
  const asleep = s.minutesAsleep ?? 445;
  const hrv = s.hrv ?? 41;
  const past = new Map<string, Past>([
    ["sensor.sleep_efficiency", drift(s.sleepEfficiency, 8)],
    ["sensor.time_asleep", drift(asleep, -30)],
    ["sensor.heart_rate_variability", drift(hrv, -2)],
    ["sensor.heart_rate_variability_normal", flat(40)],
    ["sensor.resting_heart_rate", drift(s.restingHr, -4)],
    ["sensor.resting_heart_rate_normal", flat(s.restingHr)],
    ["sensor.blood_oxygen", flat(s.oxygen ?? 96.2)],
    ["sensor.body_weight", drift(s.weight, -0.4)],
    ["sensor.bmi", drift(s.bmi, -0.1)],
    ["sensor.body_fat", drift(s.bodyFat, -0.3)],
    ["sensor.visceral_fat", flat(s.visceralFat)],
    ["sensor.muscle_mass", drift(s.muscleMass, 0.2)],
    ["sensor.bone_mass", flat(s.boneMass)],
    ["sensor.body_water", drift(s.water, 0.4)],
    ["sensor.body_protein", flat(s.protein)],
  ]);
  if (preset === "watch") {
    past.set("sensor.visceral_fat", (ago) => (ago > 23 ? 9 : ago > 5 ? 12 : s.visceralFat));
    past.set("sensor.time_asleep", (ago) => (ago <= 2 ? 375 : 438));
    past.set("sensor.heart_rate_variability", () => 41);
  }
  return past;
}
