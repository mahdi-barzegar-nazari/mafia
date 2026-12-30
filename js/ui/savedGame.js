/**
 * The saved game, checked. `core/storage.js` hands over the raw record (it sits below the rules engine and does not
 * know what a game is); this file decides whether what is in it can be resumed. Nothing in storage is trusted: the
 * game must replay (`deserializeGame` validates the setup and every action), the phase must be one a game can be
 * resumed in, and the reveal index is brought back to a real player. Anything else is "no save".
 *
 * The phase of a game that is past the reveal is not taken from the label that was saved: it is the engine's own
 * phase of the replayed game, so a stale or edited label can never put the wrong screen on top of a game.
 */

import { DEFAULT_TIMERS, DEFAULT_WARNINGS_ENABLED } from '../core/config.js';
import { readSavedState } from '../core/storage.js';
import { getState } from '../game/engine.js';
import { deserializeGame } from '../game/persistence.js';
import { sanitizeRevealIndex } from './revealFlow.js';
import { restoreDebts, restoreRecord, restoreTimerSettings } from './timerModel.js';
import { restoreWarnings, restoreWarningsSetting } from './warningsModel.js';

/** The phases a saved game can come back to. The welcome and setup screens hold no game, so they are never saved. */
export const RESUMABLE_PHASES = Object.freeze(['reveal', 'night', 'morning', 'day', 'defense', 'revote', 'dusk', 'ended']);

/**
 * The game that can be resumed: `{ phase, game, revealIndex, timers, timer, debts, warningsEnabled, warnings }`, or null when nothing is saved or what
 * is saved is not a usable game. `game` is the engine's own, re-validated copy; `revealIndex` is 0 outside the reveal
 * phase. `timers` is the saved timers setting (each field legal, or its default) and `timer` the saved timer record
 * brought into a legal shape and ALWAYS stopped (`running` false), or null: a reload never resumes a countdown.
 * `debts` are the saved overtime debts of the players of this game, only the legal ones (see `restoreDebts`), or `{}`.
 * `warningsEnabled` is the saved warnings switch (a missing or invalid one is on) and `warnings` the saved warnings of the
 * players of this game, only the legal ones, counts 1 to 3 (see `restoreWarnings`), or `{}`.
 * `phase` is `'reveal'` for a game saved while the roles were being handed out (that is only possible while the
 * game has no action yet), otherwise the engine's phase of the game. It never throws, whatever storage holds.
 */
export function loadSavedGame() {
    try {
        const state = readSavedState();
        if (state === null) return null;
        if (!RESUMABLE_PHASES.includes(state.phase)) return null;
        const loaded = deserializeGame(JSON.stringify(state.game));
        if (!loaded.ok) return null;
        const count = loaded.game.setup.players.length;
        const timers = restoreTimerSettings(state.settings !== null && typeof state.settings === 'object' ? state.settings.timers : undefined, DEFAULT_TIMERS);
        const timer = timers.enabled ? restoreRecord(state.timer, timers) : null;
        const playerIds = loaded.game.setup.players.map((player) => player.id);
        const debts = restoreDebts(state.debts, playerIds);
        const warnings = restoreWarnings(state.warnings, playerIds);
        const warningsEnabled = restoreWarningsSetting(state.settings !== null && typeof state.settings === 'object' ? state.settings.warnings : undefined, DEFAULT_WARNINGS_ENABLED);
        if (state.phase === 'reveal') {
            if (loaded.game.actions.length > 0) return null;
            const saved = state.reveal;
            const revealIndex = sanitizeRevealIndex(saved !== null && typeof saved === 'object' ? saved.index : undefined, count);
            return { phase: 'reveal', game: loaded.game, revealIndex, timers, timer: null, debts, warningsEnabled, warnings };
        }
        const derived = getState(loaded.game);
        if (!derived) return null;
        return { phase: derived.phase, game: loaded.game, revealIndex: 0, timers, timer, debts, warningsEnabled, warnings };
    } catch (e) {
        return null;
    }
}

/** True when `loadSavedGame` finds a game to resume (what decides whether the welcome screen offers it). */
export function hasSavedGame() {
    return loadSavedGame() !== null;
}
