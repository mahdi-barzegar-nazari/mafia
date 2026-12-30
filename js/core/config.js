/**
 * Game rules and theme colors. Pure data and pure functions, no DOM.
 */

/**
 * The screens that exist. A phase named here has a `#screen-<phase>` section in index.html. `welcome` and `setup`
 * are outside a game; `reveal` (the roles are handed out one player at a time) and the seven phases of the rules
 * engine (`night`, `morning`, `day`, `defense`, `revote`, `dusk`, `ended`) belong to a game in progress (see `isMatchInProgress` in
 * core/phase.js). After the reveal, `gameState.phase` is always the engine's own phase of `gameState.game`.
 */
export const VALID_PHASES = new Set(['welcome', 'setup', 'reveal', 'night', 'morning', 'day', 'defense', 'revote', 'dusk', 'ended']);

/**
 * The phases that show the game screens and their shared chrome: exactly the phases of the rules engine, which the
 * app mirrors one for one (js/game/constants.js names them; core/ cannot import game/, so the list is repeated here
 * and tests/unit/game-screens.test.mjs checks that the two agree).
 */
export const GAME_PHASES = Object.freeze(['night', 'morning', 'day', 'defense', 'revote', 'dusk', 'ended']);

/**
 * How long a press is ignored after a role card was hidden, in milliseconds. A second, quick tap on the spot of
 * "Hide and pass on" lands on whatever the next screen has there (the next player's "I am ..." button, or on the
 * first night screen a control of the moderator) while the person who hid the card still holds the phone. See
 * ui/handOffGuard.js.
 */
export const HAND_OFF_GUARD_MS = 800;

/**
 * The help texts behind the (i) buttons of the setup form (`data-info="key"` in index.html). The texts themselves are
 * in the translation catalogs as `info.<key>.title` and `info.<key>.text`; `showInfoModal` (core/dispatch.js) reads
 * them with `t()` and ignores any other key.
 */
export const INFO_KEYS = Object.freeze(['doctorSelfSave', 'godfather', 'revealRoleOnDeath', 'defense', 'timers', 'debt', 'warnings']);

/**
 * The limits of the setup form. `players` is a rule of the game; `speakSeconds` and `defenseSeconds` are the legal
 * range (in seconds) of the two moderator timers. The timers are an aid, not a rule: nothing in the rules engine reads
 * them (js/game/ never touches them), they are limits of the form only. `RULES.warnings` has only a `max`: the most warnings one player
 * can carry (a marker the moderator gives for a broken table rule; nothing happens at any count, and the engine does
 * not know them either).
 */
export const RULES = {
    players: { min: 3, max: 20 },
    speakSeconds: { min: 15, max: 300 },
    defenseSeconds: { min: 15, max: 300 },
    warnings: { max: 3 }
};

/** What the players-count field shows before anything else is typed (`index.html` carries the same value). */
export const DEFAULT_PLAYERS_COUNT = 8;

/**
 * The timers of the setup form before anything is changed: on, a minute per speaker, a minute of defense and overtime
 * debt OFF (`debt` is opt-in: when switched on, the day speaking timer keeps counting below 0 and the overtime is taken
 * off that player's next turn; it has no effect on the defense timer). This is the shape of
 * `gameState.settings.timers` (see core/state.js); both numbers are whole seconds inside their range in `RULES`.
 */
export const DEFAULT_TIMERS = Object.freeze({ enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false });

/** The per-player warnings switch of the setup form before anything is changed: on (`gameState.settings.warnings`, a boolean). */
export const DEFAULT_WARNINGS_ENABLED = true;

export const THEME_COLORS = {
    default: '#090d16',
    noir: '#120e0a',
    classic: '#0d0d0d',
    emerald: '#061412',
    crimson: '#14080a',
    sunset: '#1a0f0a',
    cyber: '#05010f',
    ocean: '#04121a'
};
