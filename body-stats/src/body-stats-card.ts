import { LitElement, TemplateResult, html, nothing } from "lit";
import { customElement, query, state } from "lit/decorators.js";
import "./body-stats-card-editor";
import { cardStyles } from "./card.css";
import { computeVals, daysSinceMeasured, Level, MetricKey } from "./compute";
import { deriveTrends, fetchSeries, Series, sinceText, Trend } from "./history";
import { buildReadings, directionOf, pinnedReadings, Reading } from "./readings";
import { BodyStatsCardConfig, HomeAssistant } from "./types";

const DEFAULT_CONFIG: Partial<BodyStatsCardConfig> = {
  title: "Body Stats",
};

const CONFIG_ENTITY_KEYS: (keyof BodyStatsCardConfig)[] = [
  "sleep_efficiency_entity",
  "eyesight_left_entity",
  "eyesight_right_entity",
  "resting_hr_entity",
  "body_fat_entity",
  "visceral_fat_entity",
  "muscle_mass_entity",
  "bone_mass_entity",
  "weight_entity",
  "bmi_entity",
  "water_entity",
  "protein_entity",
  "sleep_duration_entity",
  "hrv_entity",
  "hrv_normal_entity",
  "resting_hr_normal_entity",
  "oxygen_entity",
  "activity_entity",
];

/** The recorder's daily figures move once an hour at most. */
const HISTORY_REFRESH_MS = 30 * 60_000;
/** After a failed request, so a recorder that is down is not asked again on
 * every state change in the house. */
const HISTORY_RETRY_MS = 5 * 60_000;

function configuredIds(config: BodyStatsCardConfig): string[] {
  const ids = CONFIG_ENTITY_KEYS.map((key) => config[key]).filter(
    (id): id is string => typeof id === "string" && id !== ""
  );
  return [...new Set(ids)];
}

/** Only re-renders when one of the entities this card actually reads
 * changes, not on every unrelated hass update elsewhere in the system. */
function entitySignature(hass: HomeAssistant, config: BodyStatsCardConfig): string {
  // The age of the last weigh-in moves with the clock, not with a state.
  const measured = String(daysSinceMeasured(hass, config, Date.now()));
  return measured + "|" + CONFIG_ENTITY_KEYS.map((key) => {
    const id = config[key];
    if (typeof id !== "string" || id === "") return "";
    const e = hass.states[id];
    return e ? `${id}:${e.state}` : `${id}:_`;
  }).join("|");
}

const LEVEL_WORD: Record<Level, string> = { good: "in range", ok: "borderline", bad: "out of range" };

@customElement("m3-body-stats-card")
export class BodyStatsCard extends LitElement {
  static styles = cardStyles;

  private _hass?: HomeAssistant;
  private _lastSignature = "";

  @state() private _config!: BodyStatsCardConfig;
  // Folded by default: the card's job at a glance is what needs attention
  // and the pinned few. The rest is what you open on purpose.
  @state() private _expanded = false;
  /** Daily means from the recorder, once they have arrived. */
  @state() private _series?: Series;

  @query('[data-ref="rest-body"]') private _restBodyEl?: HTMLElement;
  private _syncedRestBodyEl?: HTMLElement;

  /** The entity set the series in hand (or in flight) was asked for. */
  private _historyKey = "";
  private _historyAt = 0;
  private _historyToken = 0;

  private _trendsKey = "";
  private _trends = new Map<MetricKey, Trend>();

  set hass(hass: HomeAssistant) {
    this._hass = hass;
    // Reflects HA's actual theme setting, not the OS-level
    // prefers-color-scheme media feature — those two can disagree.
    this.setAttribute("data-theme", hass.themes?.darkMode ? "dark" : "light");
    if (!this._config) return;
    this._ensureHistory();
    const signature = entitySignature(hass, this._config);
    if (signature === this._lastSignature) return;
    this._lastSignature = signature;
    this.requestUpdate();
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  setConfig(config: BodyStatsCardConfig): void {
    if (!config) {
      throw new Error("Invalid configuration");
    }
    this._config = { ...DEFAULT_CONFIG, ...config };
    this._lastSignature = "";
    this._trendsKey = "";
    // Open/closed state is left alone: the editor preview calls this on
    // every keystroke, and a card that folded here would fold under the
    // field being typed in.
    if (this._hass) this._ensureHistory();
  }

  static getStubConfig(): BodyStatsCardConfig {
    return {
      type: "custom:m3-body-stats-card",
      title: "Body Stats",
      sleep_efficiency_entity: "sensor.sleep_efficiency",
      eyesight_left_entity: "sensor.eyesight_left",
      eyesight_right_entity: "sensor.eyesight_right",
      resting_hr_entity: "sensor.resting_heart_rate",
      body_fat_entity: "sensor.body_fat",
      visceral_fat_entity: "sensor.visceral_fat",
      muscle_mass_entity: "sensor.muscle_mass",
      bone_mass_entity: "sensor.bone_mass",
      weight_entity: "sensor.body_weight",
      bmi_entity: "sensor.bmi",
      water_entity: "sensor.body_water",
      protein_entity: "sensor.body_protein",
      sleep_duration_entity: "sensor.time_asleep",
      hrv_entity: "sensor.heart_rate_variability",
      hrv_normal_entity: "sensor.heart_rate_variability_normal",
      resting_hr_normal_entity: "sensor.resting_heart_rate_normal",
      oxygen_entity: "sensor.blood_oxygen",
      activity_entity: "sensor.active_minutes_this_week",
    };
  }

  static getConfigElement(): HTMLElement {
    return document.createElement("m3-body-stats-card-editor");
  }

  /** Asks the recorder for the past when the entity set changes, and again
   * once what is in hand has gone old. Driven from the hass setter, which
   * Home Assistant calls often enough that no timer is needed, and which
   * stops being called when the card leaves the page. */
  private _ensureHistory(): void {
    const hass = this._hass;
    const config = this._config;
    if (!hass || !config || typeof hass.callWS !== "function") return;
    const ids = configuredIds(config);
    const key = ids.join("|");
    const now = Date.now();
    const wait = this._series ? HISTORY_REFRESH_MS : HISTORY_RETRY_MS;
    if (key === this._historyKey && now - this._historyAt < wait) return;
    if (key !== this._historyKey) this._series = undefined;
    this._historyKey = key;
    this._historyAt = now;
    const token = ++this._historyToken;
    const nightly = [this._config.sleep_duration_entity, this._config.sleep_efficiency_entity].filter(
      (id): id is string => typeof id === "string" && id !== ""
    );
    fetchSeries(hass, ids, nightly, now).then(
      (series) => {
        if (token !== this._historyToken) return;
        this._series = series;
        this._trendsKey = "";
      },
      () => {
        // No past to show; the current readings stand on their own.
      }
    );
  }

  private _trendsFor(readings: Reading[], now: number): Map<MetricKey, Trend> {
    if (!this._hass || !this._series) return new Map();
    const key = `${this._lastSignature}#${this._historyAt}#${Math.floor(now / 86_400_000)}`;
    if (key !== this._trendsKey) {
      this._trendsKey = key;
      this._trends = deriveTrends(this._hass, this._config, readings, this._series, now);
    }
    return this._trends;
  }

  protected updated(): void {
    // A newly-mounted body (first render, or after the row it belongs to
    // came back) needs its max-height snapped to the current open/closed
    // state with no animation — _toggleRest animates explicitly and must
    // not be fought here.
    const body = this._restBodyEl;
    if (body && body !== this._syncedRestBodyEl) {
      this._syncedRestBodyEl = body;
      body.style.maxHeight = this._expanded ? "none" : "0";
    }
  }

  /** Teardown for the expand/collapse currently running on a body element,
      so a new toggle can cancel it instead of racing it. */
  private _expandCleanups = new WeakMap<HTMLElement, () => void>();

  private _prefersReducedMotion(): boolean {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  private _animateExpand(el: HTMLElement, open: boolean): void {
    // Spammed toggles: tear down the previous run first. Its transitionend
    // listener would otherwise still be armed and fire at the end of *this*
    // animation, snapping max-height back to the superseded target — the
    // section visibly jumping to whatever the first click was heading for.
    this._expandCleanups.get(el)?.();

    if (this._prefersReducedMotion()) {
      el.style.maxHeight = open ? "none" : "0";
      return;
    }

    // Animate from the height that is on screen right now — mid-flight that
    // is somewhere between 0 and the content height, not either endpoint —
    // so an interrupted section continues from where it is instead of
    // snapping to 0 (or to full height) before moving.
    const from = el.offsetHeight;
    const to = open ? el.scrollHeight : 0;
    if (from === to) {
      el.style.maxHeight = open ? "none" : "0";
      return;
    }
    el.style.maxHeight = `${from}px`;
    void el.offsetHeight; // flush the start value so the change below transitions

    const cleanup = (): void => {
      el.removeEventListener("transitionend", onDone);
      el.removeEventListener("transitioncancel", onDone);
      this._expandCleanups.delete(el);
    };
    const onDone = (e: TransitionEvent): void => {
      if (e.target !== el || e.propertyName !== "max-height") return;
      // A cancel can be the run before this one, reported late: events are
      // queued, and by then the listener here is this run's. If something is
      // still moving, this run is not over.
      const moving = el.getAnimations().some((a) => (a as CSSTransition).transitionProperty === "max-height");
      if (e.type === "transitioncancel" && moving) return;
      cleanup();
      // Release the clamp, so an open section can grow with its content.
      if (open) el.style.maxHeight = "none";
    };
    el.addEventListener("transitionend", onDone);
    el.addEventListener("transitioncancel", onDone);
    this._expandCleanups.set(el, cleanup);
    el.style.maxHeight = `${to}px`;
  }

  private _toggleRest(): void {
    this._expanded = !this._expanded;
    void this.updateComplete.then(() => {
      if (this._restBodyEl) this._animateExpand(this._restBodyEl, this._expanded);
    });
  }

  private _openMoreInfo(entityId?: string): void {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        detail: { entityId },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _levelClass(reading: Reading): string {
    const level = reading.val.level;
    const missing = reading.val.value == null ? " missing" : "";
    return `${level ? `level-${level}` : "level-unset"}${reading.stale ? " stale" : ""}${missing}`;
  }

  /** The reading's change against its own past: an arrow and a number,
   * tinted only when the move was towards or away from healthy. */
  private _renderChange(reading: Reading, trend: Trend | undefined, spelled: boolean, steady = true): TemplateResult | typeof nothing {
    if (reading.note) return html`<span class="change m3-label-small">${reading.note}</span>`;
    const delta = trend?.delta;
    if (delta == null || reading.window == null || reading.stale) return nothing;
    const against = reading.window === 7 ? "the average of the last 7 days" : "30 days ago";
    const size = reading.change(Math.abs(delta));
    if (size === "") {
      if (!steady) return nothing;
      return html`<span class="change m3-label-small" title="No change against ${against}">Steady</span>`;
    }
    const up = delta > 0;
    const direction = directionOf(reading, delta);
    const verdict = direction === "neutral" ? "" : `, ${direction}`;
    const said = `${up ? "Up" : "Down"} ${size} against ${against}${verdict}`;
    return html`
      <span class="change ${direction} m3-label-small" title=${said} aria-label=${said}>
        <ha-icon icon=${up ? "mdi:arrow-up" : "mdi:arrow-down"}></ha-icon>
        <span>${size}${spelled ? (reading.window === 7 ? " vs 7-day average" : " in 30 days") : ""}</span>
      </span>
    `;
  }

  private _renderRange(reading: Reading): TemplateResult | typeof nothing {
    const range = reading.range;
    if (!range) return nothing;
    return html`
      <span class="range" aria-hidden="true">
        <span class="range-bar">
          ${range.zones.map(
            (zone) => html`<span class="zone level-${zone.level}${zone.active ? " active" : ""}" style="flex:${zone.share.toFixed(4)} 1 0"></span>`
          )}
        </span>
        <span class="range-mark" style="left:${(range.at * 100).toFixed(1)}%"></span>
      </span>
      <span class="range-ends m3-label-small" aria-hidden="true"><span>${range.low}</span><span>${range.high}</span></span>
    `;
  }

  /** One reading that needs attention: what it is, how far off, which way it
   * is heading and for how long. */
  private _renderAttention(reading: Reading, trend: Trend | undefined, now: number): TemplateResult {
    const since = trend?.since ? sinceText(trend.since, now) : "";
    const level = reading.val.level as Level;
    return html`
      <button
        type="button"
        class="attn ${this._levelClass(reading)}"
        aria-label="${reading.label}: ${reading.val.text}, ${LEVEL_WORD[level]}${since ? `. ${since}` : ""}${reading.hint ? `. ${reading.hint}` : ""}"
        @click=${() => this._openMoreInfo(reading.entityId)}
      >
        <span class="attn-top">
          <span class="attn-icon"><ha-icon icon=${reading.icon}></ha-icon></span>
          <span class="attn-name">
            <span class="m3-title-small-emphasized">${reading.label}</span>
            ${since ? html`<span class="attn-since m3-body-small">${since}</span>` : nothing}
          </span>
          <span class="attn-value ${reading.val.text.length > 8 ? "m3-title-medium-emphasized" : "m3-headline-small-emphasized"}"
            >${reading.val.text}</span
          >
        </span>
        <span class="attn-mid">
          <span class="attn-hint m3-body-small">${reading.hint}</span>
          ${this._renderChange(reading, trend, true)}
        </span>
        ${this._renderRange(reading)}
      </button>
    `;
  }

  private _renderTile(reading: Reading, trend: Trend | undefined): TemplateResult {
    return html`
      <button
        type="button"
        class="tile ${this._levelClass(reading)}"
        aria-label="${reading.label}: ${reading.val.text}"
        @click=${() => this._openMoreInfo(reading.entityId)}
      >
        <ha-icon class="tile-icon" icon=${reading.icon}></ha-icon>
        <span class="tile-value m3-title-medium-emphasized">${reading.val.text}</span>
        <span class="tile-label m3-label-small">${reading.short}</span>
        ${this._renderChange(reading, trend, false)}
      </button>
    `;
  }

  /** The corner control for the readings kept out of sight: how many there
   * are, or the way back once they are open. The button is the 48px touch
   * target and the pill inside it is what shows. */
  private _renderMore(count: number, inRange: boolean): TemplateResult {
    const what = `${count} more ${count === 1 ? "reading" : "readings"}`;
    return html`
      <button
        type="button"
        class="more ${this._expanded ? "open" : ""} ${inRange ? "all-good" : ""}"
        aria-expanded=${this._expanded ? "true" : "false"}
        aria-label="${this._expanded ? "Hide" : "Show"} ${what}"
        title="${this._expanded ? "Hide" : "Show"} ${what}"
        @click=${() => this._toggleRest()}
      >
        <span class="pill">
          <span class="count m3-label-large">+${count}</span>
          <ha-icon class="chevron" icon="mdi:chevron-up"></ha-icon>
        </span>
      </button>
    `;
  }

  private _renderCell(reading: Reading, trend: Trend | undefined, index: number): TemplateResult {
    return html`
      <button
        type="button"
        class="cell ${this._levelClass(reading)}"
        style="--i:${index}"
        aria-label="${reading.label}: ${reading.val.text}"
        @click=${() => this._openMoreInfo(reading.entityId)}
      >
        <ha-icon class="cell-icon" icon=${reading.icon}></ha-icon>
        <span class="cell-label m3-body-medium">${reading.label}</span>
        ${this._renderChange(reading, trend, false, false)}
        <span class="cell-value m3-title-small-emphasized">${reading.val.text}</span>
      </button>
    `;
  }

  private _supporting(readings: Reading[], measuredDaysAgo: number | null, stale: boolean): string {
    const judged = readings.filter((r) => r.judged);
    const good = judged.filter((r) => r.val.level === "good").length;
    const parts: string[] = [];
    if (judged.length > 0) parts.push(`${good} of ${judged.length} in range`);
    // An old weigh-in has its own notice further down.
    if (measuredDaysAgo != null && !stale) {
      parts.push(
        measuredDaysAgo === 0 ? "weighed today" : measuredDaysAgo === 1 ? "weighed yesterday" : `weighed ${measuredDaysAgo} days ago`
      );
    }
    const silent = readings.filter((r) => r.val.text === "—").length;
    if (silent > 0) parts.push(`${silent} not reporting`);
    return parts.join(" · ");
  }

  protected render() {
    if (!this._config || !this._hass) {
      return nothing;
    }
    const c = this._config;
    const now = Date.now();
    const v = computeVals(this._hass, c, now);
    const readings = buildReadings(c, v);
    const title = c.title || "Body Stats";

    if (readings.length === 0) {
      return html`
        <ha-card>
          <div class="wrap">
            <div class="overline"><ha-icon icon="mdi:human"></ha-icon><span class="m3-label-medium">${title}</span></div>
            <div class="empty m3-body-medium">Add entities in the card editor to light this up.</div>
          </div>
        </ha-card>
      `;
    }

    const trends = this._trendsFor(readings, now);
    const order: Record<Level, number> = { bad: 0, ok: 1, good: 2 };
    const watch = readings
      .filter((r) => r.judged && r.val.level !== "good")
      .sort((a, b) => order[a.val.level as Level] - order[b.val.level as Level]);
    const judged = readings.filter((r) => r.judged).length;
    const pinned = pinnedReadings(c, readings);
    const rest = readings.filter((r) => !watch.includes(r) && !pinned.includes(r));
    const restInRange = rest.every((r) => r.val.level === "good" && !r.stale);

    const headline =
      watch.length > 0 ? `${watch.length} to watch` : judged > 0 ? "All in range" : "Nothing to judge yet";
    const supporting = this._supporting(readings, v.measuredDaysAgo, v.stale);

    return html`
      <ha-card>
        <div class="wrap">
          <div class="header">
            <div class="overline"><ha-icon icon="mdi:human"></ha-icon><span class="m3-label-medium">${title}</span></div>
            <div class="headline m3-display-small-emphasized ${watch.length === 0 && judged > 0 ? "clear" : ""}">${headline}</div>
            ${supporting ? html`<div class="supporting m3-body-medium">${supporting}</div>` : nothing}
          </div>

          ${watch.length > 0
            ? html`<div class="attn-list">${watch.map((r) => this._renderAttention(r, trends.get(r.key), now))}</div>`
            : nothing}

          ${v.stale
            ? html`
                <button type="button" class="notice" @click=${() => this._openMoreInfo(c.last_measured_entity)}>
                  <ha-icon icon="mdi:scale-bathroom"></ha-icon>
                  <span class="m3-body-medium"
                    >Last weighed ${v.measuredDaysAgo} ${v.measuredDaysAgo === 1 ? "day" : "days"} ago. Scale readings are left
                    out until the next one.</span
                  >
                </button>
              `
            : nothing}

          ${pinned.length > 0 || rest.length > 0
            ? html`
                <div class="readings">
                  ${pinned.length > 0
                    ? html`
                        <div class="tiles" style="--tiles:${pinned.length}">
                          ${pinned.map((r) => this._renderTile(r, trends.get(r.key)))}
                        </div>
                      `
                    : nothing}
                  ${rest.length > 0
                    ? html`
                        <div class="rest-wrap ${this._expanded ? "open" : ""}" data-ref="rest-body" style="max-height:0">
                          <div class="rest">${rest.map((r, i) => this._renderCell(r, trends.get(r.key), i))}</div>
                        </div>
                        ${this._renderMore(rest.length, restInRange)}
                      `
                    : nothing}
                </div>
              `
            : nothing}
        </div>
      </ha-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-body-stats-card": BodyStatsCard;
  }
  interface Window {
    customCards?: Array<{ type: string; name: string; description: string; preview?: boolean }>;
  }
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "m3-body-stats-card",
  name: "M3 Body Stats Card",
  description: "What needs attention across body composition, sleep and heart readings, with how each has moved",
});
