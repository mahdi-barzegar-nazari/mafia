/**
 * The day's vote without the state machine: the quorum, what a tally may hold and what a first or a second vote
 * decides. Pure functions on ids and numbers: no DOM, no storage, no state of a game is changed here
 * (`engine.js` applies what these decide).
 *
 * A tally is `{ playerId: votes }`. Every voter may vote for several people, so there is no cap on the total: each
 * candidate's votes are a whole number from 0 to `alive - 1` (nobody votes for himself).
 */
import { isPlainObject } from './json.js';
import { VOTE_OUTCOMES } from './constants.js';

/** The votes a candidate needs: half of the living players, rounded up (8 alive: 4, 7 alive: 4, 3 alive: 2). */
export function quorumFor(alive) {
    return Math.ceil(alive / 2);
}

/**
 * The tally as it is stored (only the candidates that were given, in the order of `candidateIds`, plain zeros), or
 * null when it is not legal: not a plain object, a key that is not a candidate, a count that is not a whole number
 * from 0 to `maxVotes`.
 */
export function readTally(input, candidateIds, maxVotes) {
    if (!isPlainObject(input)) return null;
    if (!Object.keys(input).every((key) => candidateIds.includes(key))) return null;
    const tally = {};
    for (const id of candidateIds) {
        if (!Object.hasOwn(input, id)) continue;
        const count = input[id];
        if (!Number.isInteger(count) || count < 0 || count > maxVotes) return null;
        tally[id] = count === 0 ? 0 : count;
    }
    return tally;
}

/** The votes of `id` in a tally (0 for a candidate the tally does not name). */
function votesOf(tally, id) {
    return Object.hasOwn(tally, id) ? tally[id] : 0;
}

/** The candidates with at least `quorum` votes, the most votes first and, among equals, in the order of `candidateIds`. */
export function reachingQuorum(tally, candidateIds, quorum) {
    return candidateIds
        .filter((id) => votesOf(tally, id) >= quorum)
        .sort((a, b) => votesOf(tally, b) - votesOf(tally, a) || candidateIds.indexOf(a) - candidateIds.indexOf(b));
}

/**
 * What the first vote decides, from its tally, the living players in order, the quorum and the rule `defense`:
 *  - `{ kind: 'outcome', outcome: 'noQuorum' }`: nobody reached the quorum, nobody is eliminated;
 *  - `{ kind: 'defense', defenders }`: the defenders speak and are voted on again. With `defense` on they are every
 *    candidate that reached the quorum; with it off, only the candidates tied at the top of those that did;
 *  - `{ kind: 'eliminate', eliminated }`: `defense` is off and one candidate has the highest count: out at once.
 */
export function decideFirstVote(tally, candidateIds, quorum, defense) {
    const reaching = reachingQuorum(tally, candidateIds, quorum);
    if (reaching.length === 0) return { kind: 'outcome', outcome: VOTE_OUTCOMES.NO_QUORUM };
    if (defense) return { kind: 'defense', defenders: reaching };
    const top = votesOf(tally, reaching[0]);
    const leaders = reaching.filter((id) => votesOf(tally, id) === top);
    if (leaders.length === 1) return { kind: 'eliminate', eliminated: leaders[0] };
    return { kind: 'defense', defenders: leaders };
}

/**
 * What the second vote decides, from its tally (only defenders in it), the defenders and the quorum. `{ outcome,
 * eliminated }` with `eliminated` an id or null. The highest count wins only when it reaches the quorum and one
 * defender alone holds it. A highest count below the quorum is `belowQuorumAfterDefense` even when it is shared (no
 * count could have won); a shared highest count at or above the quorum is `tieAfterDefense`.
 */
export function decideSecondVote(tally, defenders, quorum) {
    const top = Math.max(0, ...defenders.map((id) => votesOf(tally, id)));
    if (top < quorum) return { outcome: VOTE_OUTCOMES.BELOW_QUORUM_AFTER_DEFENSE, eliminated: null };
    const leaders = defenders.filter((id) => votesOf(tally, id) === top);
    if (leaders.length > 1) return { outcome: VOTE_OUTCOMES.TIE_AFTER_DEFENSE, eliminated: null };
    return { outcome: VOTE_OUTCOMES.ELIMINATED, eliminated: leaders[0] };
}
