import { css } from "lit";
import { m3Tokens, m3Type } from "./m3.css";

/**
 * Material 3 Expressive surface for the body stats card.
 *
 * Every colour here is an M3 role from m3.css.ts — no literal hexes below
 * this line. Shape, motion and type likewise come from the token scale.
 */
export const cardStyles = css`
  ${m3Tokens}
  ${m3Type}

  /* Without this, any element that mixes a percentage width with its own
     padding renders wider than intended. */
  :host,
  :host *,
  :host *::before,
  :host *::after {
    box-sizing: border-box;
  }

  :host {
    display: block;
    color: var(--m3-on-surface);

    /* ---- the three health levels, aliased once ----
       Every reading on this card resolves to good / ok / bad / unset, and
       several components render that: attention cards, range bars, tiles and
       the cells behind the fold. Rather than each carrying four variants,
       one class sets these properties and the components read them. Adding a
       level, or restyling one, is a change here and nowhere else. Aliases of
       M3 roles, not roles themselves. */
    --lvl: var(--m3-outline);
    --on-lvl: var(--m3-surface);
  }
  .level-good {
    --lvl: var(--m3-success);
    --on-lvl: var(--m3-on-success);
  }
  .level-ok {
    --lvl: var(--m3-warning);
    --on-lvl: var(--m3-on-warning);
  }
  .level-bad {
    --lvl: var(--m3-error);
    --on-lvl: var(--m3-on-error);
  }
  .level-unset {
    --lvl: var(--m3-surface-container-highest);
    --on-lvl: var(--m3-on-surface-variant);
  }

  /* display:block is implicit in real HA but has no default here, so it's
     explicit — otherwise an undefined custom element defaults to
     display:inline and collapses. */
  ha-card {
    display: block;
    position: relative;
    border-radius: var(--m3-shape-xl);
    border: none;
    overflow: hidden;
    contain: content;
    /* container-type lives here (a shadow-DOM descendant), not on :host —
       :host is the actual element HA's sections-view grid measures for
       auto-row sizing, and container-type forces containment onto whatever
       it's set on. */
    container-type: inline-size;
    background: var(--m3-surface-container-low);
    color: var(--m3-on-surface);
    box-shadow: var(--m3-elevation-1);
  }

  .wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
  }

  /* --mdc-icon-size sizes the glyph ha-icon actually draws internally;
     width/height alone size the host box, and real HA's ha-icon can leave the
     drawn glyph at its own default size regardless. The flex/line-height
     block is the companion fix, and it is the one that actually works: real
     ha-icon inherits surrounding line-height, which inflates its box
     asymmetrically and renders the glyph visibly off-centre. A translateY
     nudge was tried on this card first — backed by a pixel measurement off a
     live screenshot — and did not hold up, because it is not a
     transform-shaped problem. Neither issue reproduces in the dev harness,
     whose mock ha-icon has no inherited line-height to begin with. Every
     icon on the card takes this block; each rule below only sets a size. */
  ha-icon {
    position: relative;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0;
    padding: 0;
    line-height: 0;
    width: 18px;
    height: 18px;
    min-width: 18px;
    min-height: 18px;
    --mdc-icon-size: 18px;
  }

  /* Every tappable surface on the card is a real button carrying the same
     state layer: a tint of its own content colour, never a second
     background. */
  button {
    position: relative;
    border: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    outline: none;
    overflow: hidden;
    -webkit-tap-highlight-color: transparent;
  }
  button::before {
    content: "";
    position: absolute;
    inset: 0;
    background: currentColor;
    opacity: 0;
    transition: opacity var(--m3-spring-effects-fast-duration) var(--m3-spring-effects-fast);
  }
  button:hover::before {
    opacity: var(--m3-state-hover);
  }
  button:active::before {
    opacity: var(--m3-state-pressed);
  }
  button:focus-visible {
    outline: 3px solid var(--m3-secondary);
    outline-offset: -3px;
  }
  button > * {
    position: relative;
  }

  /* ---------------------------------------------------------------- header */

  /* The headline is the card: how many readings want attention. The title
     steps back to a label above it. */
  .header {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 4px 4px 0;
  }
  .overline {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: var(--m3-on-surface-variant);
  }
  .overline ha-icon {
    color: var(--m3-primary);
  }
  .overline span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .headline {
    color: var(--m3-on-surface);
  }
  .headline.clear {
    color: var(--m3-success);
  }
  .supporting {
    color: var(--m3-on-surface-variant);
  }

  /* ------------------------------------------------------- attention cards */

  /* One column on a phone, side by side once there is room for two. The
     min() keeps a card narrower than 250px from overflowing its own grid. */
  .attn-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(250px, 100%), 1fr));
    gap: 8px;
  }
  .attn {
    /* A wash of the level over the card, named so the marker on the range
       bar can cut itself out of exactly this colour. No stronger than this:
       the value and a worsening change are drawn in the level's own colour
       on top of it, and at 16% the light theme's error red measured 4.46:1
       against its own wash. */
    --attn-bg: color-mix(in srgb, var(--lvl) 12%, var(--m3-surface-container-low));
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding: 14px;
    border-radius: var(--m3-shape-l-increased);
    background: var(--attn-bg);
    color: var(--m3-on-surface);
    text-align: left;
    transition: border-radius var(--m3-spring-spatial-fast-duration) var(--m3-spring-spatial-fast);
  }
  .attn:active {
    border-radius: var(--m3-shape-xl-increased);
  }
  /* The name keeps a floor and wraps inside it; when the value no longer
     fits beside that, it takes a line of its own. Nothing here is cut off
     with an ellipsis: a card that says Recov… has stopped saying what is
     wrong. */
  .attn-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    min-width: 0;
  }
  .attn-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border-radius: var(--m3-shape-m);
    background: var(--lvl);
    color: var(--on-lvl);
  }
  .attn-icon ha-icon {
    width: 22px;
    height: 22px;
    min-width: 22px;
    min-height: 22px;
    --mdc-icon-size: 22px;
  }
  .attn-name {
    flex: 1 1 96px;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .attn-since,
  .attn-hint {
    color: var(--m3-on-surface-variant);
  }
  .attn-value {
    flex-shrink: 0;
    margin-left: auto;
    color: var(--lvl);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  /* The hint and the change share a line while they fit and stack when they
     do not, which is what a three-across card on a wide panel needs. */
  .attn-mid {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 2px 12px;
  }

  /* ---- the range bar ----
     Where the reading sits against healthy: bad, borderline and healthy
     stretches in the order the numbers run, the one the reading is in at
     full strength. Position carries it as much as colour does. */
  /* Pushed to the foot of the card, so side by side the bars line up
     however many lines the text above them took. */
  .range {
    display: flex;
    align-items: center;
    height: 16px;
    margin-top: auto;
  }
  .range-bar {
    display: flex;
    gap: 3px;
    width: 100%;
  }
  .zone {
    height: 6px;
    min-width: 0;
    border-radius: var(--m3-shape-full);
    background: var(--lvl);
    opacity: 0.32;
  }
  .zone.active {
    opacity: 1;
  }
  .range-mark {
    position: absolute;
    top: 0;
    width: 6px;
    height: 16px;
    margin-left: -3px;
    border-radius: var(--m3-shape-full);
    background: var(--m3-on-surface);
    box-shadow: 0 0 0 3px var(--attn-bg);
  }
  .range-ends {
    display: flex;
    justify-content: space-between;
    margin-top: -10px;
    color: var(--m3-on-surface-variant);
    font-variant-numeric: tabular-nums;
  }

  /* ---- a reading's change against its own past ---- */
  .change {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--m3-on-surface-variant);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .change ha-icon {
    width: 12px;
    height: 12px;
    min-width: 12px;
    min-height: 12px;
    --mdc-icon-size: 12px;
  }
  .change.worse {
    color: var(--m3-error);
  }
  .change.better {
    color: var(--m3-success);
  }

  /* ----------------------------------------------------------------- tiles */

  /* The few readings kept on show. They sit as one group — rounded on the
     outside, nearly square where they meet — so four numbers read as one
     row and not as four cards. */
  .tiles {
    display: grid;
    grid-template-columns: repeat(var(--tiles, 4), minmax(0, 1fr));
    gap: 3px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-width: 0;
    padding: 12px 4px 10px;
    border-radius: var(--m3-shape-xs);
    background: var(--m3-surface-container-high);
    color: var(--m3-on-surface);
    text-align: center;
    transition: transform var(--m3-spring-spatial-fast-duration) var(--m3-spring-spatial-fast);
  }
  .tile:first-child {
    border-top-left-radius: var(--m3-shape-l-increased);
    border-bottom-left-radius: var(--m3-shape-l-increased);
  }
  .tile:last-child {
    border-top-right-radius: var(--m3-shape-l-increased);
    border-bottom-right-radius: var(--m3-shape-l-increased);
  }
  .tile:active {
    transform: scale(0.96);
  }
  .tile-icon,
  .cell-icon {
    color: var(--m3-primary);
  }
  .tile-value {
    max-width: 100%;
    margin-top: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .tile-label,
  .cell-label {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--m3-on-surface-variant);
  }
  /* A pinned reading that is out of range says so here too: the tile keeps
     its place whatever its level, so the row never reshuffles. */
  .tile.level-ok .tile-icon,
  .tile.level-bad .tile-icon,
  .tile.level-ok .tile-value,
  .tile.level-bad .tile-value,
  .cell.level-ok .cell-icon,
  .cell.level-bad .cell-icon,
  .cell.level-ok .cell-value,
  .cell.level-bad .cell-value {
    color: var(--lvl);
  }
  /* An old scale reading and one that is not reporting both lose their
     weight. Stale comes last so it also takes the colour off a verdict that
     can no longer be trusted. */
  .tile.missing .tile-value,
  .cell.missing .cell-value,
  .tile.stale .tile-value,
  .cell.stale .cell-value {
    color: var(--m3-on-surface-variant);
  }
  .tile.missing .tile-icon,
  .cell.missing .cell-icon,
  .tile.stale .tile-icon,
  .cell.stale .cell-icon {
    color: var(--m3-outline);
  }

  /* Four across stops fitting a value and its unit below this. */
  @container (max-width: 300px) {
    .tiles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .tiles .tile {
      border-radius: var(--m3-shape-m);
    }
  }

  /* ------------------------------------------------------------ the rest */

  /* The tiles and the list share a wrapper so the folded list, which is zero
     tall but still a flex item, does not cost the card a gap. */
  .readings {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  /* In the corner under the readings, so it rides down as they open. The
     negative margin takes back the part of the 48px target below the pill. */
  .more {
    align-self: flex-end;
    margin-bottom: -8px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 48px;
    height: 48px;
    padding: 0;
    background: none;
    color: var(--m3-on-surface-variant);
  }
  .more::before {
    display: none;
  }
  .more:focus-visible {
    outline: none;
  }
  .pill {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 52px;
    height: 32px;
    padding: 0 12px;
    box-sizing: border-box;
    border-radius: var(--m3-shape-l);
    background: var(--m3-surface-container-high);
    overflow: hidden;
    transition: border-radius var(--m3-spring-spatial-fast-duration) var(--m3-spring-spatial-fast);
  }
  .pill::before {
    content: "";
    position: absolute;
    inset: 0;
    background: currentColor;
    opacity: 0;
    transition: opacity var(--m3-spring-effects-fast-duration) var(--m3-spring-effects-fast);
  }
  .more:hover .pill::before {
    opacity: var(--m3-state-hover);
  }
  .more:focus-visible .pill {
    outline: 3px solid var(--m3-secondary);
    outline-offset: -3px;
  }
  .more.open .pill,
  .more:active .pill {
    border-radius: var(--m3-shape-s);
  }
  /* Everything behind it is healthy, and the pill says so without being
     opened. */
  .more.all-good .pill {
    background: color-mix(in srgb, var(--m3-success) 14%, var(--m3-surface-container-low));
    color: var(--m3-success);
  }
  /* The count and the arrow share one spot, and swap by passing through it. */
  .pill .count,
  .pill .chevron {
    grid-area: 1 / 1;
    transition:
      opacity var(--m3-spring-effects-fast-duration) var(--m3-spring-effects-fast),
      transform var(--m3-spring-spatial-default-duration) var(--m3-spring-spatial-default);
  }
  .pill .count {
    font-variant-numeric: tabular-nums;
  }
  .more.open .count {
    opacity: 0;
    transform: translateY(-16px);
  }
  .more:not(.open) .chevron {
    opacity: 0;
    transform: translateY(16px) rotate(180deg);
  }

  /* The animated wrapper itself carries no spacing of its own — .rest
     carries the margin — so a collapsed (max-height:0) body truly renders
     nothing. A spring's overshoot on max-height would be invisible anyway,
     so this takes the emphasized easing instead. Visibility goes last on the
     way shut, and keeps the folded rows out of the tab order. */
  .rest-wrap {
    overflow: hidden;
    visibility: hidden;
    transition:
      max-height var(--m3-spring-spatial-default-duration) var(--m3-ease-emphasized),
      visibility 0s var(--m3-spring-spatial-default-duration);
  }
  .rest-wrap.open {
    visibility: visible;
    transition:
      max-height var(--m3-spring-spatial-slow-duration) var(--m3-ease-emphasized),
      visibility 0s;
  }
  /* With no tiles above it the card's own gap is enough. */
  .rest-wrap:first-child .rest {
    margin-top: 0;
  }
  /* The M3 Expressive segmented list: a surface per row, 2px apart, square
     where they meet and round on the outside, like the tiles above. A list
     and not more tiles, because this is the reference under what the card
     leads with, and names and numbers each get one edge to line up on. */
  .rest {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    margin-top: 8px;
    border-radius: var(--m3-shape-l-increased);
    overflow: hidden;
  }
  .cell {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    min-height: 48px;
    padding: 8px 14px;
    border-radius: var(--m3-shape-xs);
    background: var(--m3-surface-container-high);
    color: var(--m3-on-surface);
    text-align: left;
    opacity: 0;
    transform: translateY(-12px) scale(0.96);
    transition:
      border-radius var(--m3-spring-spatial-fast-duration) var(--m3-spring-spatial-fast),
      opacity var(--m3-spring-effects-fast-duration) var(--m3-spring-effects-fast),
      transform var(--m3-spring-spatial-default-duration) var(--m3-spring-spatial-default);
  }
  /* Opening, the rows land one after the other; shut, they all go at once. */
  .open .cell {
    --wait: calc(var(--m3-spring-spatial-fast-duration) * 0.08 * var(--i, 0));
    opacity: 1;
    transform: none;
    transition-delay: 0s, var(--wait), var(--wait);
  }
  .cell:hover {
    border-radius: var(--m3-shape-m);
  }
  .cell:focus-visible,
  .cell:active {
    border-radius: var(--m3-shape-l);
  }
  .cell-icon {
    width: 20px;
    height: 20px;
    min-width: 20px;
    min-height: 20px;
    --mdc-icon-size: 20px;
  }
  @container (min-width: 440px) {
    .rest {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    /* An odd one out takes the whole last row rather than leaving a hole. */
    .cell:last-child:nth-child(odd) {
      grid-column: 1 / -1;
    }
  }
  .cell-label {
    flex: 1;
    min-width: 0;
  }
  .cell-value {
    flex-shrink: 0;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  /* --------------------------------------------------------------- notices */

  /* An old weigh-in is notable, not wrong: the warning container, not the
     error one. */
  .notice {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 10px 14px;
    border-radius: var(--m3-shape-l);
    background: var(--m3-warning-container);
    color: var(--m3-on-warning-container);
    text-align: left;
  }

  .empty {
    padding: 24px 16px;
    text-align: center;
    color: var(--m3-on-surface-variant);
    background: var(--m3-surface-container-high);
    border-radius: var(--m3-shape-l);
  }
`;
