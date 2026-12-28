import { computeVals, MetricKey } from "./compute";
import { buildReadings, Reading } from "./readings";
import { BodyStatsCardConfig, HassEntity, HomeAssistant } from "./types";

const DAY_MS = 86_400_000;

/** How far back the card asks the recorder. Long enough to say "for two
 * months" about something that has been out of range that long. */
export const HISTORY_DAYS = 92;

/** A day with no figure takes the last one before it, up to this many days
 * back: a scale stepped on every few days still has a weight on the days
 * between, and after a fortnight it no longer does. */
const CARRY_DAYS = 14;

/** Fewer nights than this is not a week to compare against. */
const MIN_WEEK_POINTS = 3;

/** One figure per day per entity, indexed by how many days ago; 0 is today. */
export type Series = Map<string, Array<number | undefined>>;

interface StatisticRow {
  start: number | string;
  mean?: number | null;
}

function startOfDay(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The hour, local time, a finished night is read at. Late enough for a
 * sleep-in to have synced, early enough that the next night has not begun. */
const NIGHT_READ_HOUR = 20;

function startMs(row: StatisticRow): number {
  return typeof row.start === "number" ? row.start : Date.parse(row.start);
}

/**
 * One figure per day per entity from the recorder's long-term statistics, the
 * same source the activity heatmap reads. Home Assistant only keeps them for
 * entities that declare a state_class, so a template sensor or an
 * input_number without one simply has no past here, and the card shows its
 * current value alone.
 *
 * Most entities take the day's mean. The ones in `nightly` cannot: a wearable
 * publishes a night while it is still being slept, so the sensor reads twenty
 * minutes from midnight until the full night syncs next morning, and the
 * day's mean lands hours short of any night actually slept. Those are read
 * once a day in the evening instead, from the hourly statistics.
 */
export async function fetchSeries(hass: HomeAssistant, ids: string[], nightly: string[], now: number): Promise<Series> {
  const series: Series = new Map();
  if (typeof hass.callWS !== "function" || ids.length === 0) return series;
  const today = startOfDay(now);
  const ask = (period: "day" | "hour", wanted: string[]): Promise<Record<string, StatisticRow[]>> =>
    wanted.length === 0
      ? Promise.resolve({})
      : hass.callWS!<Record<string, StatisticRow[]>>({
          type: "recorder/statistics_during_period",
          start_time: new Date(today - HISTORY_DAYS * DAY_MS).toISOString(),
          end_time: new Date(now).toISOString(),
          statistic_ids: wanted,
          period,
          types: ["mean"],
        });
  const [daily, hourly] = await Promise.all([
    ask("day", ids.filter((id) => !nightly.includes(id))),
    ask("hour", ids.filter((id) => nightly.includes(id))),
  ]);

  for (const id of ids) {
    const byHour = nightly.includes(id);
    const rows = (byHour ? hourly : daily)?.[id];
    if (!Array.isArray(rows)) continue;
    const days: Array<number | undefined> = [];
    // Rows come oldest first, so the last hour that qualifies wins.
    for (const row of rows) {
      const start = startMs(row);
      if (!Number.isFinite(start) || typeof row.mean !== "number" || !Number.isFinite(row.mean)) continue;
      if (byHour && new Date(start).getHours() > NIGHT_READ_HOUR) continue;
      // Rounded, not floored: a daylight-saving day is 23 or 25 hours long.
      const ago = Math.round((today - startOfDay(start)) / DAY_MS);
      if (ago >= 0 && ago <= HISTORY_DAYS) days[ago] = row.mean;
    }
    if (days.some((v) => v !== undefined)) series.set(id, days);
  }
  return series;
}

/** How long a reading has been out of range. */
export interface Since {
  /** Whole days before today it was already out of range; 0 is new today. */
  days: number;
  /** It was out of range as far back as the recorder goes, so this is a
   * floor and not a count. */
  open: boolean;
}

export interface Trend {
  /** Current value minus the value it is held against, in the reading's own
   * unit. Null when there is not enough past to say. */
  delta: number | null;
  since: Since | null;
}

/** The value an entity had a given number of days ago, carried forward over
 * short gaps. */
function valueAt(days: Array<number | undefined>, ago: number): number | undefined {
  for (let back = ago; back <= ago + CARRY_DAYS && back < days.length; back++) {
    if (days[back] !== undefined) return days[back];
  }
  return undefined;
}

/**
 * Changes and durations for every reading, worked out by replaying the past
 * through the same computeVals the card shows today with. Each earlier day
 * becomes a set of states holding that day's figures, so a reading's verdict
 * that day comes from the same bands, the same body-weight-relative maths
 * and the same recovery rule as its verdict now, with nothing restated.
 */
export function deriveTrends(
  hass: HomeAssistant,
  config: BodyStatsCardConfig,
  readings: Reading[],
  series: Series,
  now: number
): Map<MetricKey, Trend> {
  const trends = new Map<MetricKey, Trend>();
  if (series.size === 0) return trends;

  // The weigh-in date has no past here, and an old one must not fade the days
  // being replayed.
  const past: BodyStatsCardConfig = { ...config, last_measured_entity: undefined };
  const today = startOfDay(now);
  const byDay: Array<Map<MetricKey, Reading>> = [];
  for (let ago = 1; ago <= HISTORY_DAYS; ago++) {
    const states: Record<string, HassEntity> = {};
    for (const [id, days] of series) {
      const value = valueAt(days, ago);
      const live = hass.states[id];
      if (value === undefined || !live) continue;
      states[id] = { ...live, state: String(value) };
    }
    const then: HomeAssistant = { ...hass, states };
    const at = today - ago * DAY_MS;
    byDay[ago] = new Map(buildReadings(past, computeVals(then, past, at)).map((r) => [r.key, r]));
  }

  for (const reading of readings) {
    const valueOn = (ago: number): number | null => byDay[ago]?.get(reading.key)?.val.value ?? null;
    const levelOn = (ago: number) => byDay[ago]?.get(reading.key)?.val.level ?? null;

    let delta: number | null = null;
    const current = reading.val.value;
    if (current != null && reading.window === 7) {
      const week: number[] = [];
      for (let ago = 1; ago <= 7; ago++) {
        const v = valueOn(ago);
        if (v != null) week.push(v);
      }
      if (week.length >= MIN_WEEK_POINTS) delta = current - week.reduce((a, b) => a + b, 0) / week.length;
    } else if (current != null && reading.window === 30) {
      const before = valueOn(30);
      if (before != null) delta = current - before;
    }

    let since: Since | null = null;
    const level = reading.val.level;
    if (level != null && level !== "good" && levelOn(1) != null) {
      let days = 0;
      while (days < HISTORY_DAYS) {
        const then = levelOn(days + 1);
        if (then == null || then === "good") break;
        days++;
      }
      // Stopped on a day with no verdict: if nothing older has one either,
      // the run goes back past what the recorder holds.
      let open = days >= HISTORY_DAYS;
      if (!open && levelOn(days + 1) == null) {
        open = true;
        for (let ago = days + 2; ago <= HISTORY_DAYS; ago++) {
          if (levelOn(ago) != null) {
            open = false;
            break;
          }
        }
      }
      since = { days, open };
    }

    if (delta != null || since != null) trends.set(reading.key, { delta, since });
  }
  return trends;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Since Tuesday", "For 3 weeks". Deliberately coarse: past a week nobody
 * needs the day count, and the daily means behind it are not that exact. */
export function sinceText(since: Since, now: number): string {
  const { days, open } = since;
  if (days >= 60) return `${open ? "For over" : "For"} ${Math.floor(days / 30)} months`;
  if (days >= 14) return `${open ? "For over" : "For"} ${Math.floor(days / 7)} weeks`;
  if (days >= 7) return "For over a week";
  if (open) return days <= 1 ? "For at least a day" : `For at least ${days} days`;
  if (days === 0) return "New today";
  if (days === 1) return "Since yesterday";
  return `Since ${WEEKDAYS[new Date(startOfDay(now) - days * DAY_MS).getDay()]}`;
}
