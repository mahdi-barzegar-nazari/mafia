/**
 * The moderator timers without the DOM, the clock or an interval: pure functions on a timer record. A timer is an aid
 * for the moderator. It is not part of the rules and not a game action, so nothing here (and nothing in js/game/) can
 * change a vote, a quorum or an outcome; running out of time only ends the countdown.
 *
 * One record times one SEGMENT: the speeches of one day (the living players, in player order) or the defenses of one
 * day (the defenders, in the order the engine gives them):
 *
 *   key        'day:<round>' or 'defense:<round>'; a new key is a new segment
 *   order      the player ids that speak, in turn
 *   index      whose turn it is: `order[index]` (equal to `order.length` once everyone has spoken)
 *   total      the seconds one speaker gets (the full time)
 *   remaining  the seconds left for the speaker whose turn it is, a whole number from 0 to `total`, never negative
 *   running    true while the countdown counts
 *   finished   true when `remaining` reached 0 for the speaker whose turn it is
 *   allDone    true when `next` was pressed on the last speaker: nobody's turn is left
 *
 * Time is counted in whole seconds, one `tick` per second (`remaining -= 1`), and never by reading a clock: whatever
 * the record says IS the time left. That is what makes pausing, hiding the page and a reload safe: no time is ever
 * "caught up" or counted while the page was away.
 *
 * Every function returns a NEW record (or the same one when nothing changes) and never changes its argument.
 */
import { RULES } from '../core/config.js';
import { getModeratorView } from '../game/view.js';

/** From this many seconds left (and above 0) the screen shows the "danger" look. */
export const DANGER_SECONDS = 10;

const KEY_PATTERN = /^(day|defense):[0-9]{1,6}$/;
const MAX_SPEAKERS = RULES.players.max;

/** The `RULES` range of the seconds of a segment kind ('day' or 'defense'). */
function rangeOf(kind) {
    return kind === 'defense' ? RULES.defenseSeconds : RULES.speakSeconds;
}

const kindOf = (key) => key.slice(0, key.indexOf(':'));

/**
 * Who speaks now, from an engine state (`getState`): `{ kind, key, order }`, or null for a phase without a timer
 * (night, morning, revote, dusk, ended) and for anything that is not a state.
 *  - day: the LIVING players, in player order, key `day:<round>`;
 *  - defense: the defenders, in the order the defense list shows them (`getModeratorView().defenderIds`), key
 *    `defense:<round>`.
 */
export function timerPlan(state) {
    if (state === null || typeof state !== 'object' || !Array.isArray(state.players)) return null;
    if (state.phase === 'day') return { kind: 'day', key: `day:${state.round}`, order: state.players.filter((player) => player.alive).map((player) => player.id) };
    if (state.phase === 'defense') {
        const view = getModeratorView(state);
        return { kind: 'defense', key: `defense:${state.round}`, order: [...view.defenderIds] };
    }
    return null;
}

/** The seconds one speaker gets in a segment of `kind`, from the `timers` setting ({ enabled, speakSeconds, defenseSeconds }). */
export function secondsFor(kind, timers) {
    return kind === 'defense' ? timers.defenseSeconds : timers.speakSeconds;
}

/**
 * A fresh record for a segment: the first speaker's turn, the full time, not running. An empty `order` is safe: the
 * record is simply `allDone` (nobody to time). `seconds` must be a whole number of at least 1 (anything else counts as 1).
 */
export function startSegment({ key, order, seconds }) {
    const ids = Array.isArray(order) ? order.filter((id) => typeof id === 'string' && id !== '') : [];
    const total = Number.isInteger(seconds) && seconds >= 1 ? seconds : 1;
    return { key: String(key), order: ids, index: 0, total, remaining: total, running: false, finished: false, allDone: ids.length === 0 };
}

/** The id of the player whose turn it is, or null when nobody's turn is left (`allDone`) or there is no record. */
export function currentId(record) {
    if (!record || record.allDone) return null;
    return record.order[record.index] ?? null;
}

/**
 * One second passes: `remaining` goes down by exactly 1 and never below 0; on reaching 0 the record stops
 * (`running` false) and is `finished`. A record with nobody's turn (`allDone`) is returned as it is. The caller (the
 * runner) ticks only a running record; this function does not look at `running`.
 */
export function tick(record) {
    if (!record || record.allDone) return record;
    const remaining = Math.max(0, record.remaining - 1);
    if (remaining === 0) return { ...record, remaining: 0, running: false, finished: true };
    return { ...record, remaining };
}

/** Start, pause or resume. Does nothing once the time is up or everyone has spoken (use `restart` or `next`). */
export function toggle(record) {
    if (!record || record.allDone || record.finished) return record;
    return { ...record, running: !record.running };
}

/**
 * Move on to the next speaker: the full time again, NOT running (the moderator presses start for each speaker). On the
 * last speaker the record becomes `allDone`. Does nothing when everyone has already spoken.
 */
export function next(record) {
    if (!record || record.allDone) return record;
    const index = record.index + 1;
    if (index >= record.order.length) return { ...record, index: record.order.length, remaining: record.total, running: false, finished: false, allDone: true };
    return { ...record, index, remaining: record.total, running: false, finished: false };
}

/** Give the speaker whose turn it is the full time again, stopped. Does nothing when everyone has already spoken. */
export function restart(record) {
    if (!record || record.allDone) return record;
    return { ...record, remaining: record.total, running: false, finished: false };
}

/** The same record stopped (a record that is not running is returned as it is). */
export function pause(record) {
    if (!record || !record.running) return record;
    return { ...record, running: false };
}

/**
 * The record a screen should carry for `plan` (`timerPlan` of the current state, or null for a phase without a timer)
 * under the `timers` setting:
 *  - timers off: no record;
 *  - the same segment (same key, same speakers, same time per speaker): the record is KEPT, so a vote that is closed
 *    and undone, or a same-day return to the screen, does not reset the speaker timer;
 *  - any other segment (a new day, the defense of the day): a fresh record;
 *  - a phase without a timer: the record is kept, but stopped.
 * Whoever calls this clears the record itself when there is no game or the game is left for the welcome screen.
 */
export function syncSegment(record, plan, timers) {
    if (!timers || timers.enabled !== true) return null;
    if (plan === null) return record ? pause(record) : null;
    const seconds = secondsFor(plan.kind, timers);
    const same = record && record.key === plan.key && record.total === seconds && record.order.length === plan.order.length && record.order.every((id, i) => id === plan.order[i]);
    return same ? record : startSegment({ key: plan.key, order: plan.order, seconds });
}

/**
 * A record read back from storage (untrusted JSON), brought into a legal shape, or null when it is not a timer record
 * at all. It is ALWAYS stopped: a reload never resumes a countdown by itself and never counts the time spent away.
 */
export function restoreRecord(raw) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const { key, order, index, total, remaining } = raw;
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) return null;
    if (!Array.isArray(order) || order.length > MAX_SPEAKERS || order.some((id) => typeof id !== 'string' || id === '' || id.length > 64) || new Set(order).size !== order.length) return null;
    const range = rangeOf(kindOf(key));
    if (!Number.isInteger(total) || total < range.min || total > range.max) return null;
    if (!Number.isInteger(index) || index < 0 || index > order.length) return null;
    if (!Number.isInteger(remaining) || remaining < 0 || remaining > total) return null;
    const allDone = index >= order.length;
    return { key, order: [...order], index, total, remaining: allDone ? total : remaining, running: false, finished: !allDone && remaining === 0, allDone };
}

/** `timers` read back from storage: each field as it is when legal, the default of `defaults` otherwise. */
export function restoreTimerSettings(raw, defaults) {
    const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const pick = (value, range, fallback) => (Number.isInteger(value) && value >= range.min && value <= range.max ? value : fallback);
    return {
        enabled: typeof source.enabled === 'boolean' ? source.enabled : defaults.enabled,
        speakSeconds: pick(source.speakSeconds, RULES.speakSeconds, defaults.speakSeconds),
        defenseSeconds: pick(source.defenseSeconds, RULES.defenseSeconds, defaults.defenseSeconds)
    };
}

/** `{ minutes, seconds }` of a number of seconds (negative and odd values count as 0). */
export function clockParts(remaining) {
    const total = Number.isInteger(remaining) && remaining > 0 ? remaining : 0;
    return { minutes: Math.floor(total / 60), seconds: total % 60 };
}

/** "MM:SS" in plain digits (the screen turns the digits into the language's own). */
export function clockText(remaining) {
    const { minutes, seconds } = clockParts(remaining);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * What the panel looks like: 'allDone' (nobody's turn is left), 'finished' (time is up), 'danger' (10 seconds or fewer
 * left, running or not) or 'normal'.
 */
export function panelState(record) {
    if (!record) return 'normal';
    if (record.allDone) return 'allDone';
    if (record.finished) return 'finished';
    if (record.remaining <= DANGER_SECONDS) return 'danger';
    return 'normal';
}
