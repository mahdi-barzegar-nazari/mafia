/**
 * The vote steppers without the DOM, for the first vote (day) and the second (revote), and the defense list. The
 * moderator counts the raised hands and gives each candidate a number of votes; the screen shows a minus, the count
 * and a plus for each. Pure functions on a counts object `{ playerId: count }` that holds only the non-zero counts:
 *
 *  - a count is a whole number from 0 to `maxVotes` (the living players - 1: nobody votes for himself). Every voter
 *    may vote for several people, so there is NO limit on the total (the engine refuses a count above `maxVotes`
 *    with INVALID_TALLY, and the plus button is disabled before that);
 *  - `stepCount` returns a NEW object and never changes the one it was given;
 *  - `tallyOf` is what `CAST_VOTES` carries: the non-zero counts of the candidates only.
 */

import { getModeratorView } from '../game/view.js';

/**
 * `counts` brought into a legal shape for `candidateIds` and `maxVotes`: unknown ids, zeros and anything that is not
 * a whole positive number dropped, and a count above `maxVotes` brought down to it. Always a fresh object.
 */
export function clampCounts(counts, candidateIds, maxVotes) {
    const clean = {};
    const source = counts !== null && typeof counts === 'object' ? counts : {};
    for (const id of candidateIds) {
        const value = Object.hasOwn(source, id) ? source[id] : 0;
        if (!Number.isInteger(value) || value <= 0) continue;
        const kept = Math.min(value, maxVotes);
        if (kept > 0) clean[id] = kept;
    }
    return clean;
}

/**
 * One press of a minus (`delta` -1) or a plus (`delta` +1) for the player `id`. A plus at `maxVotes`, a minus at 0, a
 * player who is not a candidate and a `delta` that is not exactly 1 or -1 all leave the counts as they are.
 */
export function stepCount(counts, id, delta, candidateIds, maxVotes) {
    const base = clampCounts(counts, candidateIds, maxVotes);
    if (!candidateIds.includes(id) || (delta !== 1 && delta !== -1)) return base;
    const current = Object.hasOwn(base, id) ? base[id] : 0;
    const next = current + delta;
    if (next < 0 || next > maxVotes) return base;
    if (next === 0) {
        delete base[id];
        return base;
    }
    base[id] = next;
    return base;
}

/** The tally `CAST_VOTES` takes: the non-zero counts of the candidates, in the order of `candidateIds`. */
export function tallyOf(counts, candidateIds, maxVotes) {
    return clampCounts(counts, candidateIds, maxVotes);
}

/**
 * The first-vote or second-vote screen for `state`, or null when `state` is not a day or a revote:
 *
 *   stage     'first' (day) or 'second' (revote)
 *   rows      [{ id, name, count, canMinus, canPlus, reached }] for every candidate, in player order (the living
 *             players, or only the defenders in the second vote); `reached` is true from the quorum up
 *   quorum    the votes a candidate needs (fixed when the first vote opened)
 *   maxVotes  the most votes one candidate can get (living players - 1)
 *   reached   how many candidates have reached the quorum so far
 */
export function voteModel(state, counts) {
    const view = getModeratorView(state);
    if (!view || !view.vote) return null;
    const { stage, candidateIds, quorum, maxVotes } = view.vote;
    const clean = clampCounts(counts, candidateIds, maxVotes);
    const names = new Map(state.players.map((player) => [player.id, player.name]));
    const rows = candidateIds.map((id) => {
        const count = Object.hasOwn(clean, id) ? clean[id] : 0;
        return { id, name: names.get(id), count, canMinus: count > 0, canPlus: count < maxVotes, reached: count >= quorum };
    });
    return { stage, rows, quorum, maxVotes, reached: rows.filter((row) => row.reached).length };
}

/**
 * The defense screen for `state`, or null when `state` is not in its defense: `{ quorum, defenders: [{ id, name,
 * votes }] }`, the defenders in the order they speak (most first-vote votes first, then in player order) with their
 * first-vote counts.
 */
export function defenseModel(state) {
    const view = getModeratorView(state);
    if (!view || view.phase !== 'defense') return null;
    const names = new Map(state.players.map((player) => [player.id, player.name]));
    const defenders = view.defenderIds.map((id) => ({ id, name: names.get(id), votes: state.vote.first[id] ?? 0 }));
    return { quorum: state.vote.quorum, defenders };
}
