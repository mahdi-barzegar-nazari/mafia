/**
 * The action handler: the big switch behind `dispatch()`.
 *
 * This is the top of the dependency graph. It may import anything, and nothing may import it except
 * `app/wire.js`, which installs it as the handler behind `core/dispatch.js`. Everything below reaches it
 * only through that port, which is what keeps `core/`, `game/` and `ui/` free of import cycles.
 */

import { GAME_PHASES, RULES, VALID_PHASES } from '../core/config.js';
import { dispatch } from '../core/dispatch.js';
import { commitState, isMatchInProgress, setPhase } from '../core/phase.js';
import { gameState, resetScreenSession, session } from '../core/state.js';
import { clearSavedGame } from '../core/storage.js';
import { ACTION_TYPES } from '../game/constants.js';
import { applyAction, getState, undo } from '../game/engine.js';
import { formatNumber, getLang, isolate, normalizeLang, setLang, t } from '../i18n/index.js';
import { errorText } from '../ui/errorTexts.js';
import { clearToasts, showToast } from '../ui/feedback.js';
import { trapFocus } from '../ui/focusTrap.js';
import { isGuarded, isHideGuarded, markCardHidden, markCardShown } from '../ui/handOffGuard.js';
import { isOfferedTarget, nightModel } from '../ui/nightModel.js';
import { advanceReveal, playerCount } from '../ui/revealFlow.js';
import { hasSavedGame, loadSavedGame } from '../ui/savedGame.js';
import { applyDebtSwitchChange, applyPlayersCountChange, applyTimerSecondsChange, applyTimersSwitchChange, applyWarningsSwitchChange, prepareDeal, resetSetupForm } from '../ui/setup.js';
import { THEME_STORAGE_KEY, updateThemeMeta } from '../ui/theme.js';
import { passTurn, restart as timerRestart, toggle as timerToggle } from '../ui/timerModel.js';
import { stepCount, tallyOf, voteModel } from '../ui/voteModel.js';
import { warningsEnabled } from '../ui/warningMarker.js';
import { countOf, giveWarning, isLivingPlayer, takeWarning } from '../ui/warningsModel.js';
import { pauseTimer } from './timerRunner.js';

let lastFocusedElement = null;

/** The phases that show a game: they can only be entered while there is one. */
const PHASES_WITH_A_GAME = new Set(['reveal', ...GAME_PHASES]);

/** The screens whose button is "Continue" (CONTINUE of the engine), and the two screens with the vote steppers. */
const CONTINUE_PHASES = new Set(['morning', 'defense', 'dusk']);
const VOTE_PHASES = new Set(['day', 'revote']);

/** The screens that carry a moderator timer (the speeches of the day, the defenses). The record's key starts with the phase. */
const TIMER_PHASES = new Set(['day', 'defense']);

/**
 * What each timer action does (ui/timerModel.js): `(record, debts, timers)` gives the new `{ record, debts }`. Only Next
 * changes the debts (it settles the speaker who leaves); toggle and restart (which drops the overtime of the attempt)
 * settle nothing.
 */
const TIMER_MOVES = Object.freeze({
    TIMER_TOGGLE: (record) => ({ record: timerToggle(record) }),
    TIMER_NEXT: (record, debts, timers) => passTurn(record, debts, timers),
    TIMER_RESTART: (record) => ({ record: timerRestart(record) })
});

/** Open the shared confirm dialog with the "discard the game" texts; `onYes` runs only if the person says yes. */
function confirmDiscard(onYes) {
    document.getElementById('confirm-modal-title').textContent = t('confirm.discard.title');
    document.getElementById('confirm-modal-text').textContent = t('confirm.discard.text');
    session.pendingConfirmAction = onYes;
    dispatch({type: 'OPEN_MODAL', payload: 'confirm-modal'});
}

/** Leave the dealt game for good: it, its saved copy and everything the setup form held are gone. */
function discardGame(nextPhase) {
    gameState.game = null;
    gameState.timer = null;
    gameState.debts = {};
    gameState.warnings = {};
    gameState.reveal = { index: 0 };
    resetScreenSession();
    session.cardHiddenAt = null;
    clearSavedGame();
    resetSetupForm();
    setPhase(nextPhase);
}

/** Begin the reveal of a freshly dealt game. Whatever was saved before is replaced. */
function startGame(game) {
    // The timers and the warnings switch the form was dealt with belong to this game; the form itself goes back to its defaults.
    const timers = { ...gameState.settings.timers };
    const warningsOn = gameState.settings.warnings;
    gameState.game = game;
    gameState.timer = null;
    gameState.debts = {};
    gameState.warnings = {};
    gameState.reveal = { index: 0 };
    resetScreenSession();
    session.cardHiddenAt = null;
    clearSavedGame();
    resetSetupForm();
    gameState.settings.timers = timers;
    gameState.settings.warnings = warningsOn;
    // The message of an earlier refusal ("write the name of player 3") must not follow the form onto the hand-off screen.
    clearToasts();
    setPhase('reveal');
}

/** The phase the rules engine says `gameState.game` is in, or null when there is no game (or one that cannot be replayed). */
function enginePhase() {
    const state = gameState.game ? getState(gameState.game) : null;
    return state ? state.phase : null;
}

/** True when the game screens are up: a game exists and the app is in one of the engine's phases. */
function inGame() {
    return Boolean(gameState.game) && GAME_PHASES.includes(gameState.phase);
}

/**
 * Take `game` (the result of an accepted action or undo) as the current one. Whatever a move makes stale is dropped
 * (the pick of the night, the votes being counted), and the phase is DERIVED again from the engine, never guessed:
 * a new phase goes through `setPhase` (which closes every toggle), the same phase is only redrawn and saved.
 */
function adoptGame(game) {
    gameState.game = game;
    session.nightTarget = null;
    session.voteCounts = {};
    const phase = enginePhase();
    if (phase !== null && phase !== gameState.phase) setPhase(phase);
    else commitState();
}

/**
 * Give a warning to (`WARNING_ADD`) or take one back from (`WARNING_REMOVE`) the player `id`. A warning is a marker the
 * moderator keeps, not a game action: the engine, the undo history, the votes and the timers are not touched. Only
 * while a game is on (not on the last screen), with the warnings setting on, and only for a LIVING player of the
 * game; anything else, a count already at its limit (3, or 0) included, is ignored without a word. A change is
 * redrawn, saved and confirmed by a polite toast.
 */
function moveWarning(type, id) {
    if (!inGame() || gameState.phase === 'ended' || isGuarded() || !warningsEnabled()) return;
    const state = getState(gameState.game);
    if (!isLivingPlayer(state, id)) return;
    const next = (type === 'WARNING_ADD' ? giveWarning : takeWarning)(gameState.warnings, id);
    if (next === gameState.warnings) return;
    gameState.warnings = next;
    commitState();
    const player = state.players.find((candidate) => candidate.id === id);
    showToast(t(type === 'WARNING_ADD' ? 'warnings.toast.added' : 'warnings.toast.removed', {
        name: isolate(player.name),
        count: formatNumber(countOf(next, id)),
        max: formatNumber(RULES.warnings.max)
    }));
}

/** Apply `action` to the game and adopt the result, or tell the person (in words) and redraw when the engine refuses. */
function play(action) {
    const result = applyAction(gameState.game, action);
    if (result.ok) {
        adoptGame(result.game);
        return;
    }
    // The screens only offer what the engine allows, so this should not happen; if it does, say so in words and redraw
    // from the engine so the screen cannot keep showing something that is not true.
    session.nightTarget = null;
    commitState();
    showToast(errorText(result.error));
}

export function handleAction(action) {
    switch(action.type) {
        case 'CHANGE_THEME':
            document.body.setAttribute('data-theme', action.payload);
            updateThemeMeta(action.payload);
            try {
                localStorage.setItem(THEME_STORAGE_KEY, action.payload);
            } catch(e){}
            break;
        case 'SET_LANG': {
            // Only a real, supported language code counts: normalizeLang maps everything else (undefined, an
            // array, 'de', '__proto__') to the default, which then differs from the request.
            const lang = action.payload;
            if (normalizeLang(lang) !== lang) return;
            // A match keeps the language it was started in, so nothing can switch it while one is running.
            if (isMatchInProgress()) return;
            if (lang === getLang()) return;
            setLang(lang);
            break;
        }
        case 'NAVIGATE': {
            const to = action.payload;
            if (!VALID_PHASES.has(to)) break;
            if (PHASES_WITH_A_GAME.has(to)) {
                // A game screen needs a game, and a screen after the reveal must be the engine's own phase.
                if (!gameState.game) break;
                if (to === 'reveal' ? gameState.game.actions.length > 0 : enginePhase() !== to) break;
            }
            setPhase(to);
            break;
        }
        case 'SET_PLAYERS_COUNT':
            applyPlayersCountChange();
            break;
        case 'SET_TIMERS_ENABLED':
            applyTimersSwitchChange();
            break;
        case 'SET_TIMER_SECONDS':
            applyTimerSecondsChange(action.payload);
            break;
        case 'SET_TIMER_DEBT':
            applyDebtSwitchChange();
            break;
        case 'SET_WARNINGS_ENABLED':
            applyWarningsSwitchChange();
            break;
        case 'DEAL_GAME': {
            const game = prepareDeal();
            if (!game) break;
            // A saved game that was never resumed is not thrown away without asking.
            if (hasSavedGame()) confirmDiscard(() => startGame(game));
            else startGame(game);
            break;
        }
        case 'RESUME_GAME': {
            const saved = loadSavedGame();
            // Nothing usable any more (it was cleared or damaged since the welcome screen was drawn): stay put.
            if (!saved) {
                setPhase('welcome');
                break;
            }
            gameState.game = saved.game;
            gameState.reveal = { index: saved.revealIndex };
            // The timer comes back where it was and ALWAYS stopped (`loadSavedGame` never hands over a running one).
            gameState.settings.timers = saved.timers;
            gameState.timer = saved.timer;
            gameState.debts = saved.debts;
            // The warnings switch the game was dealt with, and the warnings given so far (only the legal ones).
            gameState.settings.warnings = saved.warningsEnabled;
            gameState.warnings = saved.warnings;
            // Only the game itself comes back: no card open, no role shown, nothing picked, no votes counted.
            resetScreenSession();
            session.cardHiddenAt = null;
            setPhase(saved.phase);
            break;
        }
        case 'REVEAL_SHOW':
            if (gameState.phase !== 'reveal' || !gameState.game) break;
            // A quick second tap after "Hide and pass on" lands on this button: it must not show the next role.
            if (isGuarded()) break;
            session.revealCardOpen = true;
            markCardShown();
            commitState();
            break;
        case 'REVEAL_HIDE': {
            // Only a card that is showing can be hidden and passed on: a stray second tap must not skip a player.
            if (gameState.phase !== 'reveal' || !gameState.game || !session.revealCardOpen) break;
            // The reverse double tap: a quick second tap on "I am {name}" lands on this button and would hide a card its
            // player has barely seen, with no way back to it. Nothing changes: the card stays, the index stays.
            if (isHideGuarded()) break;
            session.revealCardOpen = false;
            markCardHidden();
            const next = advanceReveal(gameState.reveal && gameState.reveal.index, playerCount(gameState.game));
            gameState.reveal = { index: next.index };
            // After the last card the game is in the engine's first phase (the first night).
            if (next.done) setPhase(enginePhase() ?? 'night');
            else commitState();
            break;
        }
        case 'CONFIRM_LEAVE_REVEAL':
            if (gameState.phase === 'reveal') confirmDiscard(() => discardGame('setup'));
            break;
        case 'CONFIRM_NEW_GAME':
            if (inGame() && !isGuarded()) confirmDiscard(() => discardGame('welcome'));
            break;
        case 'NEW_GAME_NOW':
            // The game is over: nothing to lose, so no question.
            if (gameState.phase === 'ended' && gameState.game && !isGuarded()) discardGame('welcome');
            break;
        case 'TOGGLE_ROLES':
            if (!inGame() || gameState.phase === 'ended' || isGuarded()) break;
            session.rolesShown = !session.rolesShown;
            commitState();
            break;
        case 'TOGGLE_NOTES':
            if (!inGame() || gameState.phase !== 'morning' || isGuarded()) break;
            session.notesShown = !session.notesShown;
            commitState();
            break;
        case 'NIGHT_SELECT': {
            if (!inGame() || gameState.phase !== 'night' || isGuarded()) break;
            const model = nightModel(getState(gameState.game));
            const id = action.payload;
            // Only a name the engine offers for this step; picking the same name again takes the pick back.
            if (!isOfferedTarget(model, id)) break;
            session.nightTarget = session.nightTarget === id ? null : id;
            commitState();
            break;
        }
        case 'NIGHT_CONFIRM': {
            if (!inGame() || gameState.phase !== 'night' || isGuarded()) break;
            const model = nightModel(getState(gameState.game));
            if (!model || !model.current || !isOfferedTarget(model, session.nightTarget)) break;
            play({ type: model.current.action, target: session.nightTarget });
            break;
        }
        case 'NIGHT_END':
            // Only a night that waits for it (every required step recorded): the button is not even on screen before.
            if (!inGame() || gameState.phase !== 'night' || isGuarded()) break;
            if (!nightModel(getState(gameState.game))?.readyToEnd) break;
            play({ type: ACTION_TYPES.END_NIGHT });
            break;
        case 'CONTINUE_GAME':
            if (!inGame() || !CONTINUE_PHASES.has(gameState.phase) || isGuarded()) break;
            play({ type: ACTION_TYPES.CONTINUE });
            break;
        case 'VOTE_STEP': {
            if (!inGame() || !VOTE_PHASES.has(gameState.phase) || isGuarded()) break;
            const model = voteModel(getState(gameState.game), session.voteCounts);
            const payload = action.payload;
            if (!model || payload === null || typeof payload !== 'object') break;
            // The candidates of this vote (the defenders in the second one), each from 0 to alive - 1.
            const candidateIds = model.rows.map((row) => row.id);
            session.voteCounts = stepCount(session.voteCounts, payload.id, payload.delta, candidateIds, model.maxVotes);
            commitState();
            break;
        }
        case 'VOTE_CLOSE': {
            if (!inGame() || !VOTE_PHASES.has(gameState.phase) || isGuarded()) break;
            const model = voteModel(getState(gameState.game), session.voteCounts);
            if (!model) break;
            const candidateIds = model.rows.map((row) => row.id);
            play({ type: ACTION_TYPES.CAST_VOTES, tally: tallyOf(session.voteCounts, candidateIds, model.maxVotes) });
            break;
        }
        case 'UNDO_GAME': {
            if (!inGame() || isGuarded()) break;
            const result = undo(gameState.game);
            if (result.ok) adoptGame(result.game);
            break;
        }
        case 'TIMER_TOGGLE':
        case 'TIMER_NEXT':
        case 'TIMER_RESTART': {
            // Only on a screen that has a timer, with timers on and a record for this very screen.
            if (!inGame() || !TIMER_PHASES.has(gameState.phase) || isGuarded()) break;
            const record = gameState.timer;
            if (gameState.settings.timers.enabled !== true || !record || !record.key.startsWith(`${gameState.phase}:`)) break;
            const moved = TIMER_MOVES[action.type](record, gameState.debts, gameState.settings.timers);
            if (moved.record === record) break;
            gameState.timer = moved.record;
            // Only Next settles a speaker: the new debts come back with the record (unchanged for the other moves).
            if (moved.debts !== undefined) gameState.debts = moved.debts;
            // Redrawn and saved like every other move; the runner follows the record (see wire.js).
            commitState();
            break;
        }
        case 'WARNING_ADD':
        case 'WARNING_REMOVE':
            moveWarning(action.type, action.payload);
            break;
        case 'HIDE_SECRETS': {
            // The page is going out of sight: a running timer stops (and stays stopped when the page returns); a role
            // card goes back to its gate, the players panel and the moderator notes close, and a name picked but not
            // confirmed is dropped. The votes being counted are not secret and stay (a phone that locks in the middle of
            // a count must not lose it).
            pauseTimer();
            if (!session.revealCardOpen && !session.rolesShown && !session.notesShown && session.nightTarget === null) break;
            session.revealCardOpen = false;
            session.rolesShown = false;
            session.notesShown = false;
            session.nightTarget = null;
            if (PHASES_WITH_A_GAME.has(gameState.phase)) commitState();
            break;
        }
        case 'OPEN_MODAL': {
            lastFocusedElement = document.activeElement;
            const modal = document.getElementById(action.payload);
            if (modal) {
                modal.classList.remove('hidden');
                document.getElementById('main-content-root').inert = true;
                document.body.style.overflow = 'hidden';
                trapFocus(modal);
            }
            break;
        }
        case 'CLOSE_MODAL': {
            const modal = document.getElementById(action.payload);
            if (modal) {
                modal.classList.add('hidden');
                modal.onkeydown = null;
            }
            if (!document.querySelector('.modal-overlay:not(.hidden)')) {
                document.getElementById('main-content-root').inert = false;
                document.body.style.overflow = '';
                if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
                    lastFocusedElement.focus();
                }
            }
            break;
        }
    }
}
