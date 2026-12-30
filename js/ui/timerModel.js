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
 *   base       the seconds setting of the segment (the same for every speaker; what the same-segment check compares)
 *   total      the ALLOWANCE of the speaker whose turn it is: `base`, or on the day with overtime debt on, `base` less
 *              that player's debt (never below the floor, see `allowance`)
 *   remaining  the seconds left for the speaker whose turn it is, a whole number from `total` down to 0; on the day
 *              with overtime debt on it goes on below 0 (overtime), down to `-MAX_OVERTIME` at the lowest
 *   running    true while the countdown counts
 *   finished   true when `remaining` reached 0 and the countdown stopped there (no overtime: debt off, or the defense)
 *   allDone    true when `next` was pressed on the last speaker: nobody's turn is left
 *
 * Time is counted in whole seconds, one `tick` per second (`remaining -= 1`), and never by reading a clock: whatever
 * the record says IS the time left. That is what makes pausing, hiding the page and a reload safe: no time is ever
 * "caught up" or counted while the page was away.
 *
 * OVERTIME DEBT (the `debt` field of the timers setting, off by default (opt-in), day speeches only). Each player has a carry:
 * a whole number of seconds from 0 downwards (a debt), kept in `debts` ({ playerId: carry }, only the non-zero ones).
 *   allowance of a turn  = max(floor, base + carry)            (floor = `RULES.speakSeconds.min`)
 *   when `next` leaves a speaker:  used = allowance - remaining  (remaining may be negative, so used may exceed the allowance)
 *                                  carry' = min(0, carry + base - used)
 * Going over `base` makes or deepens a debt, spare time pays a debt off first, and time left unused is never kept as
 * credit. Restart, pause and resume settle nothing. The defense timer has no overtime and no debt.
 *
 * Every function returns a NEW record (or the same one when nothing changes) and never changes its argument.
 */
import { RULES } from '../core/config.js';
import { getModeratorView } from '../game/view.js';

/** From this many seconds left (overtime included) the screen shows the "danger" look. */
export const DANGER_SECONDS = 10;

/** The most overtime a turn counts (seconds below 0); also the largest debt a player can carry. One hour less one second: 59:59. */
export const MAX_OVERTIME = 3599;

const KEY_PATTERN = /^(day|defense):[0-9]{1,6}$/;
const MAX_SPEAKERS = RULES.players.max;

/** The `RULES` range of the seconds of a segment kind ('day' or 'defense'). */
function rangeOf(kind) {
    return kind === 'defense' ? RULES.defenseSeconds : RULES.speakSeconds;
}

const kindOf = (key) => key.slice(0, key.indexOf(':'));

/**
 * True when overtime debt works for a segment of `kind` under the `timers` setting: only the DAY speeches, and only
 * while the setting is on. (The defense timer has no overtime, whatever the setting says.)
 */
function debtApplies(kind, timers) {
    return kind === 'day' && timers !== null && typeof timers === 'object' && timers.debt === true;
}

/** True when the record is a day record and overtime debt is on for it: its countdown goes below 0 and its turns settle. */
export function overtimeOn(record, timers) {
    return Boolean(record) && debtApplies(kindOf(record.key), timers);
}

/** True while a record's speaker is in overtime (below 0 seconds). */
export function isOvertime(record) {
    return Boolean(record) && !record.allDone && record.remaining < 0;
}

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

/** The seconds one speaker gets in a segment of `kind`, from the `timers` setting ({ enabled, speakSeconds, defenseSeconds, debt }). */
export function secondsFor(kind, timers) {
    return kind === 'defense' ? timers.defenseSeconds : timers.speakSeconds;
}

// ---------------------------------------------------------------------------------------------------
// Overtime debt: carries, allowance, settling
// ---------------------------------------------------------------------------------------------------

/**
 * The carry of player `id` in `debts` ({ playerId: seconds }): a whole number from -`MAX_OVERTIME` up to 0. A player
 * with no entry, `debts` that is not an object and an entry that is not such a number all give 0 (no debt).
 */
export function carryOf(debts, id) {
    if (debts === null || typeof debts !== 'object' || Array.isArray(debts) || typeof id !== 'string' || !Object.hasOwn(debts, id)) return 0;
    const carry = debts[id];
    return Number.isInteger(carry) && carry < 0 && carry >= -MAX_OVERTIME ? carry : 0;
}

/**
 * The seconds a speaker gets at the start of a turn: `base` (the speaking seconds setting) less the debt, but never
 * less than the floor (`RULES.speakSeconds.min`): max(floor, base + carry). `carry` is 0 or negative.
 */
export function allowance(base, carry = 0) {
    return Math.max(RULES.speakSeconds.min, base + carry);
}

/**
 * The carry a speaker has after a turn: min(0, carry + base - used), where used = allowance - remaining (so
 * `remaining` below 0 counts as time used beyond the allowance). Going over `base` makes or deepens the debt, spare
 * time pays it off first, and time left unused is never kept as credit (the result is never above 0). The debt of
 * one player never goes deeper than `MAX_OVERTIME`, the most a saved game accepts.
 */
export function settledCarry({ base, allowance: given, remaining, carry }) {
    const used = given - remaining;
    return Math.max(-MAX_OVERTIME, Math.min(0, carry + base - used));
}

/** `debts` with the carry of `id` set to `carry` (a carry of 0 removes the entry); the same object when nothing changes. */
function withCarry(debts, id, carry) {
    const current = debts !== null && typeof debts === 'object' && !Array.isArray(debts) ? debts : {};
    if (carryOf(current, id) === carry) return debts;
    const copy = { ...current };
    if (carry === 0) delete copy[id];
    else copy[id] = carry;
    return copy;
}

/**
 * The debts after the speaker whose turn it is has been let go (`next` is about to run): the carry of that player is
 * settled from the record (`base`, `total` = the allowance of the turn, `remaining`). Returns `debts` itself when
 * nothing is to settle: no overtime debt for this record (debt off, or the defense), nobody's turn left, or a carry that
 * stays as it was. Restart, pause and resume never call this: they settle nothing.
 */
export function settle(record, debts, timers) {
    if (!record || record.allDone || !overtimeOn(record, timers)) return debts;
    const id = currentId(record);
    if (id === null) return debts;
    const carry = settledCarry({ base: record.base, allowance: record.total, remaining: record.remaining, carry: carryOf(debts, id) });
    return withCarry(debts, id, carry);
}

/** What the speaker `id` of `record`'s next turn gets: the allowance with the debt in it when overtime debt applies, `base` otherwise. */
function turnTotal(record, debts, timers, id) {
    return overtimeOn(record, timers) ? allowance(record.base, carryOf(debts, id)) : record.base;
}

/**
 * A fresh record for a segment: the first speaker's turn, the full time, not running. An empty `order` is safe: the
 * record is simply `allDone` (nobody to time). `seconds` must be a whole number of at least 1 (anything else counts as 1).
 * `debts` is given only for a segment with overtime debt (the day, with the setting on): the first speaker's allowance
 * then has their debt taken off; without it the allowance is the full `seconds`.
 */
export function startSegment({ key, order, seconds, debts }) {
    const ids = Array.isArray(order) ? order.filter((id) => typeof id === 'string' && id !== '') : [];
    const base = Number.isInteger(seconds) && seconds >= 1 ? seconds : 1;
    const total = debts !== undefined && debts !== null && ids.length > 0 ? allowance(base, carryOf(debts, ids[0])) : base;
    return { key: String(key), order: ids, index: 0, base, total, remaining: total, running: false, finished: false, allDone: ids.length === 0 };
}

/** The id of the player whose turn it is, or null when nobody's turn is left (`allDone`) or there is no record. */
export function currentId(record) {
    if (!record || record.allDone) return null;
    return record.order[record.index] ?? null;
}

/**
 * One second passes: `remaining` goes down by exactly 1.
 *  - Without overtime (`timers.debt` off, or the defense, or no `timers` given): never below 0; on reaching 0 the record
 *    stops (`running` false) and is `finished`.
 *  - With overtime (the day, `timers.debt` on): it does not stop at 0 but goes on below it, one second at a time, and
 *    is never `finished`; it stops only at `-MAX_OVERTIME` (`running` false), where the counting ends.
 * A record with nobody's turn (`allDone`) is returned as it is. The caller (the runner) ticks only a running record;
 * this function does not look at `running`.
 */
export function tick(record, timers) {
    if (!record || record.allDone) return record;
    if (overtimeOn(record, timers)) {
        const remaining = Math.max(-MAX_OVERTIME, record.remaining - 1);
        return remaining === -MAX_OVERTIME ? { ...record, remaining, running: false } : { ...record, remaining };
    }
    const remaining = Math.max(0, record.remaining - 1);
    if (remaining === 0) return { ...record, remaining: 0, running: false, finished: true };
    return { ...record, remaining };
}

/** Start, pause or resume. Does nothing once the time is up (or the overtime has reached its end) or everyone has spoken (use `restart` or `next`). */
export function toggle(record) {
    if (!record || record.allDone || record.finished || record.remaining <= -MAX_OVERTIME) return record;
    return { ...record, running: !record.running };
}

/**
 * Move on to the next speaker: THEIR allowance (with `debts` and `timers`, see `allowance`; the plain `base` when
 * overtime debt does not apply), NOT running (the moderator presses start for each speaker). On the last speaker the
 * record becomes `allDone`. Does nothing when everyone has already spoken. The leaving speaker is NOT settled here:
 * `settle` does that (`passTurn` runs both).
 */
export function next(record, debts, timers) {
    if (!record || record.allDone) return record;
    const index = record.index + 1;
    if (index >= record.order.length) return { ...record, index: record.order.length, remaining: record.total, running: false, finished: false, allDone: true };
    const total = turnTotal(record, debts, timers, record.order[index]);
    return { ...record, index, total, remaining: total, running: false, finished: false };
}

/**
 * What the Next button does: the leaving speaker is settled into the debts, then the turn goes on. Returns
 * `{ record, debts }`; both are the arguments themselves when nothing changes (everyone has already spoken).
 */
export function passTurn(record, debts, timers) {
    if (!record || record.allDone) return { record, debts };
    const settled = settle(record, debts, timers);
    return { record: next(record, settled, timers), debts: settled };
}

/** Give the speaker whose turn it is the full allowance again, stopped, with any overtime dropped. Settles nothing. Does nothing when everyone has already spoken. */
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
 * under the `timers` setting and the `debts` of the game:
 *  - timers off: no record;
 *  - the same segment (same key, same speakers, same BASE seconds per speaker): the record is KEPT, so a vote that is
 *    closed and undone, or a same-day return to the screen, does not reset the speaker timer. (The allowance of the
 *    speaker is not compared: it changes from turn to turn and is part of the record.)
 *  - any other segment (a new day, the defense of the day): a fresh record, the first speaker's allowance with their debt in it;
 *  - a phase without a timer: the record is kept, but stopped.
 * Whoever calls this clears the record itself when there is no game or the game is left for the welcome screen.
 */
export function syncSegment(record, plan, timers, debts) {
    if (!timers || timers.enabled !== true) return null;
    if (plan === null) return record ? pause(record) : null;
    const seconds = secondsFor(plan.kind, timers);
    const same = record && record.key === plan.key && record.base === seconds && record.order.length === plan.order.length && record.order.every((id, i) => id === plan.order[i]);
    if (same) return record;
    return startSegment({ key: plan.key, order: plan.order, seconds, debts: debtApplies(plan.kind, timers) ? (debts ?? {}) : undefined });
}

/**
 * A record read back from storage (untrusted JSON), brought into a legal shape, or null when it is not a timer record
 * at all (or is not a legal one: whatever is null is simply made again from the game). It is ALWAYS stopped: a reload
 * never resumes a countdown by itself and never counts the time spent away. `timers` (the restored setting) says
 * whether overtime debt is on: only then can a day record be below 0 (down to `-MAX_OVERTIME`) or have an allowance
 * smaller than its `base`.
 */
export function restoreRecord(raw, timers) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const { key, order, index, base, total, remaining } = raw;
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) return null;
    if (!Array.isArray(order) || order.length > MAX_SPEAKERS || order.some((id) => typeof id !== 'string' || id === '' || id.length > 64) || new Set(order).size !== order.length) return null;
    const kind = kindOf(key);
    const range = rangeOf(kind);
    const overtime = debtApplies(kind, timers);
    if (!Number.isInteger(base) || base < range.min || base > range.max) return null;
    if (!Number.isInteger(total) || total > base || total < (overtime ? RULES.speakSeconds.min : base)) return null;
    if (!Number.isInteger(index) || index < 0 || index > order.length) return null;
    if (!Number.isInteger(remaining) || remaining > total || remaining < (overtime ? -MAX_OVERTIME : 0)) return null;
    const allDone = index >= order.length;
    return { key, order: [...order], index, base, total, remaining: allDone ? total : remaining, running: false, finished: !allDone && remaining === 0 && !overtime, allDone };
}

/**
 * The debts read back from storage (untrusted JSON): `{ playerId: carry }` with only the legal entries. An entry is kept
 * when `ids` (the player ids of the game) holds its id and its carry is a whole number below 0 and not below
 * -`MAX_OVERTIME`; anything else is dropped (no debt). Not an object: `{}`.
 */
export function restoreDebts(raw, ids) {
    const debts = {};
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(ids)) return debts;
    for (const id of ids) {
        const carry = carryOf(raw, id);
        if (carry !== 0) debts[id] = carry;
    }
    return debts;
}

/** `timers` read back from storage: each field as it is when legal, the default of `defaults` otherwise. */
export function restoreTimerSettings(raw, defaults) {
    const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const pick = (value, range, fallback) => (Number.isInteger(value) && value >= range.min && value <= range.max ? value : fallback);
    return {
        enabled: typeof source.enabled === 'boolean' ? source.enabled : defaults.enabled,
        speakSeconds: pick(source.speakSeconds, RULES.speakSeconds, defaults.speakSeconds),
        defenseSeconds: pick(source.defenseSeconds, RULES.defenseSeconds, defaults.defenseSeconds),
        debt: typeof source.debt === 'boolean' ? source.debt : defaults.debt
    };
}

/** `{ minutes, seconds }` of the size of a number of seconds (odd values count as 0; the sign is `clockText`'s business). */
export function clockParts(remaining) {
    const total = Number.isInteger(remaining) ? Math.abs(remaining) : 0;
    return { minutes: Math.floor(total / 60), seconds: total % 60 };
}

/** "MM:SS" in plain digits (the screen turns the digits into the language's own); "-MM:SS" for overtime (below 0). */
export function clockText(remaining) {
    const { minutes, seconds } = clockParts(remaining);
    const sign = Number.isInteger(remaining) && remaining < 0 ? '-' : '';
    return `${sign}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * What the panel looks like: 'allDone' (nobody's turn is left), 'finished' (time is up and the countdown stopped),
 * 'danger' (10 seconds or fewer left, running or not, and every second of overtime) or 'normal'.
 */
export function panelState(record) {
    if (!record) return 'normal';
    if (record.allDone) return 'allDone';
    if (record.finished) return 'finished';
    if (record.remaining <= DANGER_SECONDS) return 'danger';
    return 'normal';
}
