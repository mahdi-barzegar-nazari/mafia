/**
 * The single mutable game state, plus ephemeral per-page session state.
 */

import { DEFAULT_PLAYERS_COUNT, DEFAULT_TIMERS, DEFAULT_WARNINGS_ENABLED } from './config.js';

/**
 * The format of a saved game (see `persist` in `core/storage.js`). Bump it when the shape of `gameState` changes:
 * a record of any other version is ignored. Version 2 added `game` and `reveal`. Version 3 (step 3B) changed what
 * `phase` can be: after the reveal it is the engine's own phase, and the temporary `moderator` phase is gone.
 * Version 4 (the vote and night rules fix) adds the engine phases `defense` and `revote`, and the game inside is of
 * `GAME_SAVE_VERSION` 2 (js/game/constants.js). Version 5 (the moderator timers) adds `settings.timers` and the
 * `timer` record; the game inside is unchanged (the engine knows nothing of the timers). Version 6 (overtime debt for
 * the speaking timer) adds `settings.timers.debt` and `debts`, and the timer record gets `base` (the seconds setting)
 * beside `total` (now the allowance of the speaker whose turn it is) and may count below 0. Version 7 (per-player
 * warnings) adds `settings.warnings` (a boolean) and `warnings` ({ playerId: count }); the game inside is unchanged.
 */
export const SAVE_VERSION = 7;

export const gameState = {
    version: SAVE_VERSION,
    stateVersion: 1,
    // welcome, setup, reveal, or (from the last role card on) the phase of the rules engine for `game`. Re-derived from
    // the engine after every action and every undo, so the two can never disagree.
    phase: 'welcome',
    // App-level settings, not rules of the engine. `timers` is { enabled, speakSeconds, defenseSeconds, debt }: the setup
    // form's choice, kept for the whole game (and saved with it) and put back to the defaults by a new game. `warnings`
    // is a boolean (the per-player warnings switch of the form), kept and reset the same way.
    settings: { playersCount: DEFAULT_PLAYERS_COUNT, timers: { ...DEFAULT_TIMERS }, warnings: DEFAULT_WARNINGS_ENABLED },
    // Unused since step 3A: the players of a game are inside the game object itself (the rules engine owns them).
    players: [],
    // The game of the rules engine (js/game/), plain JSON, or null while there is none. Only app/ and ui/ read it
    // through the engine's API; core/ just carries it and saves it.
    game: null,
    // How many players have already seen their role in the reveal phase: the index of the player whose
    // hand-off gate comes next. No secret in it.
    reveal: { index: 0 },
    // The moderator timer of the day or defense screen (ui/timerModel.js), or null: { key, order, index, base, total,
    // remaining, running, finished, allDone } (`total` is the allowance of the speaker whose turn it is, `remaining` can be
    // below 0 in overtime). Saved with the game so a reload comes back to the same speaker and the same seconds, but always
    // paused (a restored record is never running). It is not a game action: undo does not touch it.
    timer: null,
    // The overtime debts of the day speaking timer, kept for the whole game: { playerId: seconds }, each a whole number
    // below 0 (a debt; a player with no entry has none). Only the Next button of the timer changes it; saved with the
    // game, cleared by a new game, never touched by undo (it is not a game action).
    debts: {},
    // The warnings the moderator has given, kept for the whole game: { playerId: count }, each a whole number from 1 to
    // `RULES.warnings.max` (a player with no entry has none; only non-zero entries are stored). A marker only: it changes
    // no rule, vote, outcome or timer. Saved with the game, cleared by a new game, never touched by undo (it is app
    // state, not a game action). The pure logic is ui/warningsModel.js.
    warnings: {}
};

/**
 * Ephemeral UI/session state. Never persisted; resets on reload.
 *
 * Everything the game screens need beyond `gameState.game` and `gameState.reveal` lives here, so a reload always
 * lands on the screen the engine says it should (the current night step, nothing selected, nothing revealed).
 */
export const session = {
    /** callback run by the shared confirm modal's "yes" button */
    pendingConfirmAction: null,
    /** true while the role card of the reveal phase is on screen (the hand-off gate otherwise); never saved, so a reload always lands on a gate */
    revealCardOpen: false,
    /** true while the players panel shows the roles; hidden again whenever the phase changes and whenever the page is hidden */
    rolesShown: false,
    /** true while the morning's moderator notes are open; hidden again whenever the phase changes and whenever the page is hidden */
    notesShown: false,
    /** the player id picked for the current night step but not yet confirmed, or null; cleared by every action, undo, phase change and page hide */
    nightTarget: null,
    /** the vote being counted on the day and revote screens: { playerId: count } with only the non-zero counts; reset on every phase change and every undo */
    voteCounts: {},
    /** the clock reading (see ui/clock.js) at which the last role card was hidden, or null; what the 800 ms hand-off guard measures from */
    cardHiddenAt: null,
    /** the clock reading at which the last role card was shown, or null; what the guard on "Hide and pass on" measures from. Reset with the rest of the card state */
    cardShownAt: null
};

/**
 * Put every toggle and pending choice of the game screens back to its closed, empty state: no role card, no
 * roles in the players panel, no notes, nothing picked, no votes counted. It does NOT touch `cardHiddenAt`: the
 * hand-off guard must outlive the change from the last role card to the first night. `cardShownAt` belongs to the
 * card and goes with it.
 */
export function resetScreenSession() {
    session.revealCardOpen = false;
    session.cardShownAt = null;
    session.rolesShown = false;
    session.notesShown = false;
    session.nightTarget = null;
    session.voteCounts = {};
}

function replaceContents(target, next) {
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, next);
}

/** Swap in a restored game without breaking every module's reference to `gameState`. */
export function replaceGameState(next) {
    replaceContents(gameState, next);
}
