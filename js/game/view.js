/**
 * What the moderator may choose at this moment, derived from a state. Pure; ids and flags only, no text.
 */
import { NIGHT_STEPS } from '../data/roles.js';
import { PHASES } from './constants.js';
import { isMafiaTeam } from './roles.js';

/**
 * `{ phase, round, step, readyToEnd, steps, vote, defenderIds, canContinue }` for a state from `getState`, or null
 * for null.
 *  - `step`: the night step to play now, or null.
 *  - `readyToEnd`: true while the night waits only for END_NIGHT (every required step is recorded).
 *  - `steps` (night only, else []): per step { step, alive, required, skippable, done, current, actorIds, targetIds }.
 *    `actorIds` are the living players who wake for the step; `targetIds` are who they may choose (empty for a step
 *    nobody is alive for: it accepts no action). The mafia team may choose only living players who are not on the
 *    mafia team.
 *  - `vote` (day and revote only, else null): { stage, candidateIds, quorum, maxVotes }. `stage` is 'first' or
 *    'second'; `candidateIds` are the living players (first vote) or the defenders (second); `quorum` is the votes a
 *    candidate needs; `maxVotes` is how many votes one candidate can get at most (living players - 1).
 *  - `defenderIds` (defense only, else []): who speaks in his own defense, most votes first.
 *  - `canContinue`: whether CONTINUE is legal (morning, defense and dusk).
 */
export function getModeratorView(state) {
    if (state === null || typeof state !== 'object') return null;
    const aliveIds = state.players.filter((p) => p.alive).map((p) => p.id);
    const night = state.phase === PHASES.NIGHT;

    const steps = night
        ? NIGHT_STEPS.map((def) => {
              const entry = state.steps.find((s) => s.step === def.step);
              const actorIds = state.players.filter((p) => p.alive && def.roles.includes(p.role)).map((p) => p.id);
              let targetIds = entry.alive ? aliveIds : [];
              if (def.step === 'mafia') targetIds = state.players.filter((p) => p.alive && !isMafiaTeam(p.role)).map((p) => p.id);
              if (def.step === 'doctor' && actorIds.length > 0) {
                  const mode = state.rules.doctorSelfSave;
                  if (mode === 'never' || (mode === 'once' && state.doctorSelfSaveUsed)) {
                      targetIds = targetIds.filter((id) => id !== actorIds[0]);
                  }
              }
              if (def.step === 'detective') targetIds = targetIds.filter((id) => !actorIds.includes(id));
              return {
                  step: def.step,
                  alive: entry.alive,
                  required: entry.required,
                  skippable: entry.skippable,
                  done: entry.done,
                  current: state.step === def.step,
                  actorIds,
                  targetIds
              };
          })
        : [];

    let vote = null;
    if (state.phase === PHASES.DAY || state.phase === PHASES.REVOTE) {
        const second = state.phase === PHASES.REVOTE;
        const candidateIds = second ? aliveIds.filter((id) => state.vote.defenders.includes(id)) : aliveIds;
        vote = { stage: second ? 'second' : 'first', candidateIds, quorum: state.vote.quorum, maxVotes: aliveIds.length - 1 };
    }

    return {
        phase: state.phase,
        round: state.round,
        step: night ? state.step : null,
        readyToEnd: night && state.readyToEnd === true,
        steps,
        vote,
        defenderIds: state.phase === PHASES.DEFENSE ? [...state.vote.defenders] : [],
        canContinue: state.phase === PHASES.MORNING || state.phase === PHASES.DEFENSE || state.phase === PHASES.DUSK
    };
}
