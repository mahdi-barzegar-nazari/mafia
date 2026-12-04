/**
 * The sentences of the morning, the dusk and the end of the game, in the active language: the one place that turns
 * the plain outcomes of `ui/outcomes.js` into text. A player's name always goes through `isolate()` (it can be in
 * either script and must not reorder the sentence around it); a role is named only when the outcome carries one,
 * which the engine allows only with the rule "reveal the role of eliminated players".
 */

import { VOTE_OUTCOMES } from '../game/constants.js';
import { formatNumber, isolate, t } from '../i18n/index.js';
import { roleName } from './roleTexts.js';

/**
 * `withRole` when the outcome carries a role that has a name, else `plain`; both take `{ name }` and the `extra`
 * parameters, `withRole` also `{ role }`.
 */
function nameAndRole(outcome, plainKey, roleKey, extra = {}) {
    const name = isolate(outcome.name);
    const role = outcome.role ? roleName(outcome.role) : '';
    return role ? t(roleKey, { name, role, ...extra }) : t(plainKey, { name, ...extra });
}

/** The morning's public announcement for a `morningOutcome`. */
export function morningText(outcome) {
    if (!outcome) return '';
    if (outcome.kind === 'death') return nameAndRole(outcome, 'morning.death', 'morning.death.role');
    return t('morning.nobody');
}

/**
 * The result of the day's voting for a `duskOutcome`, one text per outcome with the numbers where they help: an
 * elimination (with the role only when announced), no quorum, a tie after the defense, a top count below the quorum.
 */
export function duskText(outcome) {
    if (!outcome) return '';
    const quorum = formatNumber(outcome.quorum);
    switch (outcome.kind) {
        case VOTE_OUTCOMES.ELIMINATED:
            return nameAndRole(outcome, 'dusk.eliminated', 'dusk.eliminated.role', { count: formatNumber(outcome.count) });
        case VOTE_OUTCOMES.NO_QUORUM:
            return t('dusk.noQuorum', { quorum });
        case VOTE_OUTCOMES.TIE_AFTER_DEFENSE:
            return t('dusk.tieAfterDefense', { count: formatNumber(outcome.count) });
        case VOTE_OUTCOMES.BELOW_QUORUM_AFTER_DEFENSE:
            return t('dusk.belowQuorumAfterDefense', { count: formatNumber(outcome.count), quorum });
        default:
            return '';
    }
}

/** "The town wins" or "The mafia wins" for a `winnerOutcome`; '' when there is no winner to announce. */
export function winnerText(winner) {
    if (winner === 'town') return t('ended.winner.town');
    if (winner === 'mafia') return t('ended.winner.mafia');
    return '';
}

/** One moderator note (from `moderatorNotes`) as a sentence. */
export function noteText(note) {
    const name = isolate(note.name);
    if (note.kind === 'check') return t(note.isMafia ? 'morning.note.check.mafia' : 'morning.note.check.innocent', { name });
    return t('morning.note.saved', { name });
}

/** What the moderator tells the detective, from `nightModel(...).detective`: "{name} is mafia" or "{name} is not mafia". */
export function detectiveAnswerText(detective) {
    if (!detective) return '';
    return t(detective.isMafia ? 'night.detective.mafia' : 'night.detective.innocent', { name: isolate(detective.name) });
}
