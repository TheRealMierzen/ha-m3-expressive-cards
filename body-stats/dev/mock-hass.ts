import { HassEntity, HomeAssistant } from "../src/types";
import type { Past } from "./fixtures";

const DAY_MS = 86_400_000;

/**
 * `history` stands in for the recorder: a figure per day per entity, answered in
 * the shape recorder/statistics_during_period uses (rows keyed by statistic
 * id, each with a millisecond `start`). Pass none to see the card with no
 * past at all, which is what an entity without a state_class gets.
 */
export function buildMockHass(entities: HassEntity[], darkMode: boolean, history?: Map<string, Past>): HomeAssistant {
  const states: Record<string, HassEntity> = {};
  for (const entity of entities) {
    states[entity.entity_id] = entity;
  }
  return {
    states,
    themes: { darkMode },
    callService: () => {
      // This card never calls a service — every entity here is read-only.
    },
    callWS: <T>(message: Record<string, unknown>): Promise<T> => {
      const response: Record<string, Array<{ start: number; end: number; mean: number }>> = {};
      if (message.type === "recorder/statistics_during_period" && history) {
        const from = new Date(String(message.start_time));
        from.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        for (const id of (message.statistic_ids as string[]) ?? []) {
          const past = history.get(id);
          if (!past) continue;
          const rows = [];
          // Hourly rows behave like a real wearable: a sliver of the night
          // until it syncs at ten, and of the next one late in the evening.
          if (message.period === "hour") {
            for (let start = from.getTime(); start <= Date.now(); start += DAY_MS / 24) {
              const at = new Date(start);
              const hour = at.getHours();
              const ago = Math.round((today.getTime() - at.setHours(0, 0, 0, 0)) / DAY_MS);
              const synced = hour >= 10 && hour <= 21;
              rows.push({ start, end: start + DAY_MS / 24, mean: past(ago) * (synced ? 1 : 0.1) });
            }
            response[id] = rows;
            continue;
          }
          for (let start = from.getTime(); start <= today.getTime(); start += DAY_MS) {
            const ago = Math.round((today.getTime() - start) / DAY_MS);
            rows.push({ start, end: start + DAY_MS, mean: past(ago) });
          }
          response[id] = rows;
        }
      }
      return new Promise((resolve) => window.setTimeout(() => resolve(response as unknown as T), 150));
    },
  };
}
