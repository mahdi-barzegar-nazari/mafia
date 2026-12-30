/**
 * The per-player warnings without the DOM. A warning is the moderator's reminder that a player broke a table rule:
 * a MARKER with a count, nothing more. It changes no rule, vote, outcome or timer, and nothing happens at any count.
 *
 * The warnings are an object `{ playerId: count }` that holds only the non-zero counts, each a whole number from 1 to
 * `RULES.warnings.max`. Every function here returns a NEW object, or the very object it was given when nothing changes
 * (so a caller can tell a no-op with `===`), and never changes its argument. They are app state, not a game action:
 * `app/actions.js` calls these and undo never reaches them.
 */

import { RULES } from '../core/config.js';

/** The warning sign: U+26A0 and the variation selector that asks for the picture form, written with escapes. */
export const WARNING_SIGN = '\u26A0\uFE0F';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** True for a count that can be stored: a whole number from 1 to the maximum. */
function isStoredCount(value) {
    return Number.isInteger(value) && value >= 1 && value <= RULES.warnings.max;
}

/** `value` brought into 0..max: a whole number is clamped, anything else (a fraction, a string, NaN) is 0. */
export function clampCount(value) {
    if (!Number.isInteger(value)) return 0;
    return Math.min(RULES.warnings.max, Math.max(0, value));
}

/** The warnings of player `id`: 0 for a player with none, an id that is not a string and an entry that is not a stored count. */
export function countOf(warnings, id) {
    if (!isRecord(warnings) || typeof id !== 'string' || !Object.hasOwn(warnings, id)) return 0;
    return isStoredCount(warnings[id]) ? warnings[id] : 0;
}

/** True when one more warning can be given to `id` (below the maximum). */
export function canGive(warnings, id) {
    return typeof id === 'string' && id !== '' && countOf(warnings, id) < RULES.warnings.max;
}

/** True when a warning can be taken back from `id` (they have at least one). */
export function canTake(warnings, id) {
    return countOf(warnings, id) > 0;
}

/** `warnings` with the count of `id` set to `count` (0..max; 0 removes the entry), as a new object. */
function withCount(warnings, id, count) {
    const next = {};
    for (const key of Object.keys(isRecord(warnings) ? warnings : {})) {
        if (key !== id && countOf(warnings, key) > 0) next[key] = warnings[key];
    }
    const kept = clampCount(count);
    if (kept > 0) next[id] = kept;
    return next;
}

/** One more warning for `id`; at the maximum (or for an id that is not a string) nothing changes. */
export function giveWarning(warnings, id) {
    if (!canGive(warnings, id)) return warnings;
    return withCount(warnings, id, countOf(warnings, id) + 1);
}

/** One warning fewer for `id`, and the entry is gone at 0; a player with none (or an id that is not a string) is left as is. */
export function takeWarning(warnings, id) {
    if (!canTake(warnings, id)) return warnings;
    return withCount(warnings, id, countOf(warnings, id) - 1);
}

/**
 * The warnings read back from storage (untrusted JSON): `{ playerId: count }` with only the legal entries. An entry is
 * kept when `ids` (the player ids of THIS game) holds its id and its count is a whole number from 1 to the maximum;
 * anything else is dropped (a count of 0, 4, 1.5 or "2", an id that is not a player of the game). Not an object: `{}`.
 */
export function restoreWarnings(raw, ids) {
    const warnings = {};
    if (!isRecord(raw) || !Array.isArray(ids)) return warnings;
    for (const id of ids) {
        const count = countOf(raw, id);
        if (count > 0) warnings[id] = count;
    }
    return warnings;
}

/** The warnings setting read back from storage: a boolean as it is, anything else (missing, "yes", 1) is `fallback`. */
export function restoreWarningsSetting(raw, fallback) {
    return typeof raw === 'boolean' ? raw : fallback;
}

/** The warning signs of a count, one per warning ("" for 0): what the marker shows. */
export function signsOf(count) {
    return WARNING_SIGN.repeat(clampCount(count));
}

/** True when `id` is a player of the engine state `state` who is alive (a warning goes only to a living player). */
export function isLivingPlayer(state, id) {
    if (!state || !Array.isArray(state.players) || typeof id !== 'string') return false;
    return state.players.some((player) => player.id === id && player.alive === true);
}
