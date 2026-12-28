export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: {
    friendly_name?: string;
    icon?: string;
    unit_of_measurement?: string;
    [key: string]: unknown;
  };
}

/** A minimal slice of Home Assistant's Hass type, just what this card reads. */
export interface HomeAssistant {
  states: Record<string, HassEntity>;
  themes?: { darkMode?: boolean };
  callService(domain: string, service: string, serviceData?: Record<string, unknown>): void;
  /** Recorder statistics, for the week-on-week changes and for how long a
   * reading has been out of range. Optional: without it the card shows the
   * current readings and nothing about their past. */
  callWS?<T = unknown>(message: Record<string, unknown>): Promise<T>;
}

export interface BodyStatsCardConfig {
  type: string;
  title?: string;
  /** Optional, but several thresholds in compute.ts are sex-specific
   * (body fat %, muscle mass %, bone mass, body water %) because the
   * underlying research is — see compute.ts for sources. Omit to fall
   * back to a blended unisex band for those metrics. */
  sex?: "male" | "female";
  /** Optional — only sharpens the muscle mass band further, from a broad
   * all-ages envelope down to Withings' actual age-bracketed range (see
   * compute.ts). Not used for anything else; other age-adjusted charts
   * found during research weren't consistent enough to use responsibly. */
  age?: number;
  /** Up to four readings kept on show as tiles, by name: the entity options
   * below without their _entity suffix, or "recovery". Everything else that
   * is in range folds away behind the "more" row. Default: weight, body_fat,
   * resting_hr, activity. */
  pinned?: string[];
  /** sensor.*: 0-100 sleep efficiency. */
  sleep_efficiency_entity?: string;
  /** sensor.*: left-eye visual acuity from a standard Snellen eye test —
   * the entity is expected to hold just the denominator (20 for 20/20, 40
   * for 20/40); lower is better. Adjust compute.ts if your sensor reports a
   * different scale (logMAR, diopters, ...). Eyesight genuinely can differ
   * left vs right, so it gets its own entity per eye. */
  eyesight_left_entity?: string;
  /** sensor.*: right-eye visual acuity. See eyesight_left_entity. */
  eyesight_right_entity?: string;
  /** sensor.*: how long last night's sleep was, in minutes or hours (read
   * from the unit). */
  sleep_duration_entity?: string;
  /** sensor.*: overnight heart rate variability in ms. With
   * hrv_normal_entity it feeds the recovery reading. */
  hrv_entity?: string;
  /** sensor.*: your own usual HRV — a rolling average. There is no
   * population band worth judging HRV against, so without this (or the
   * resting-heart-rate equivalent) there is no recovery verdict. */
  hrv_normal_entity?: string;
  /** sensor.*: your own usual resting heart rate, same idea. */
  resting_hr_normal_entity?: string;
  /** sensor.*: blood oxygen %, from a wearable. */
  oxygen_entity?: string;
  /** sensor.*: active minutes so far this week. */
  activity_entity?: string;
  /** Weekly target for activity_entity. Default 150. */
  activity_goal?: number;
  /** When the scale last measured: either an entity whose state is a
   * timestamp, or one with a last_measurement_time attribute (bodymiscale).
   * Once it is older than stale_after_days, everything the scale feeds is
   * drawn faded and left out of the verdict. */
  last_measured_entity?: string;
  /** Default 14. */
  stale_after_days?: number;
  /** sensor.*: resting heart rate in bpm. */
  resting_hr_entity?: string;
  /** sensor.*: body fat %. */
  body_fat_entity?: string;
  /** sensor.*: visceral fat rating. */
  visceral_fat_entity?: string;
  /** sensor.*: muscle mass in kg, judged as a share of body weight when
   * weight_entity is set. */
  muscle_mass_entity?: string;
  /** sensor.*: bone mass in kg, judged against a reference for the body
   * weight when weight_entity is set. */
  bone_mass_entity?: string;
  /** sensor.*: body weight in kg. Has no health verdict of its own: it
   * takes bmi_entity's, since BMI (which accounts for height) is the
   * actual signal for whether a given weight is healthy, not some fixed
   * target weight. */
  weight_entity?: string;
  /** sensor.*: BMI. */
  bmi_entity?: string;
  /** sensor.*: body water %. */
  water_entity?: string;
  /** sensor.*: protein %. */
  protein_entity?: string;
}
