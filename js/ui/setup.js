/**
 * Setup screen: the players-count field, one name field per player, the four rules of the game, the timers (a switch
 * and, while it is on, two seconds fields and the overtime-debt switch, which is off until it is switched on), the
 * per-player warnings switch (on by default) and the button that deals the roles. This file reads and writes the page;
 * what a name may be, the default names and what the rules engine's refusals mean live in `ui/setupModel.js` (pure,
 * tested without a page).
 *
 * Nothing here is remembered between games: the form starts from its defaults every time (`resetSetupForm`).
 */

import { DEFAULT_PLAYERS_COUNT, DEFAULT_TIMERS, DEFAULT_WARNINGS_ENABLED, RULES } from '../core/config.js';
import { dispatch, showInfoModal } from '../core/dispatch.js';
import { gameState } from '../core/state.js';
import { flagFieldError, showToast } from './feedback.js';
import { formatNumber, t } from '../i18n/index.js';
import { toLatinDigits } from '../utils/text.js';
import {
    FORM_DEFAULT_RULES,
    MAX_NAME_LENGTH,
    capName,
    dealGame,
    defaultName,
    godfatherAvailable,
    godfatherMinPlayers,
    readFormRules,
    relocalizedName
} from './setupModel.js';

/** Invisible direction marks (and the zero-width joiners) that a Persian keyboard or a paste can leave in a number. */
const INVISIBLE_MARKS = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/**
 * The whole number a players-count text stands for, or NaN. The text may be written with Latin, Persian or
 * Arabic-Indic digits, with spaces or invisible direction marks around it. Anything but digits (a sign, a decimal
 * point, a letter, "8 players") is NaN: a field that says "4.5" or "8abc" is a typo to point out, not a number
 * to guess at.
 */
export function parsePlayersCount(text) {
    const digits = toLatinDigits(String(text == null ? '' : text).replace(INVISIBLE_MARKS, '')).trim();
    return /^[0-9]+$/.test(digits) ? Number(digits) : NaN;
}

/** True for a players count the game accepts: a whole number from `RULES.players.min` to `RULES.players.max`. */
export function isValidPlayersCount(count) {
    return Number.isInteger(count) && count >= RULES.players.min && count <= RULES.players.max;
}

/** The id of the name field of player number `slot` (1, 2, ...). */
export const nameInputId = (slot) => `setup-name-${slot}`;

/** The players-count error text (also the toast when the form is dealt with a bad count). */
function playersCountError() {
    return t('setup.error.players', { min: formatNumber(RULES.players.min), max: formatNumber(RULES.players.max) });
}

/**
 * Check the players-count field. A valid count is written back to the field in plain digits and saved in
 * `gameState.settings`, and `true` is returned. An invalid one leaves the saved count as it was, tells the
 * person (a toast, and the field is pulsed and focused: `flagFieldError`) and returns `false`.
 */
export function validateAndSaveSettings() {
    const field = document.getElementById('setup-players-count');
    const count = parsePlayersCount(field.value);

    if (!isValidPlayersCount(count)) {
        flagFieldError('setup-players-count', playersCountError());
        return false;
    }

    field.value = String(count);
    gameState.settings.playersCount = count;
    return true;
}

// Keeps the small hint text under the players field in sync with the actual RULES so the limits are visible
// before an error ever needs to fire.
export function updateSetupLimitHints() {
    const playersHint = document.getElementById('players-limit-hint');
    if (playersHint) playersHint.textContent = t('setup.limit.players', { min: formatNumber(RULES.players.min), max: formatNumber(RULES.players.max) });
    const namesHint = document.getElementById('names-limit-hint');
    if (namesHint) namesHint.textContent = t('setup.limit.names', { max: formatNumber(MAX_NAME_LENGTH) });
    relocalizeTimerFields();
    syncGodfatherSwitch();
}

// ---------------------------------------------------------------------------------------------------
// The timers
// ---------------------------------------------------------------------------------------------------

/**
 * The two seconds fields that appear while the Timers switch is on, and (after them) the overtime-debt switch. They
 * are made when the switch is turned on and REMOVED when it is turned off (they are not hidden: with timers off they
 * are not in the page at all).
 */
const TIMER_FIELDS = Object.freeze([
    { kind: 'speak', setting: 'speakSeconds', range: 'speakSeconds', id: 'setup-timer-speak', hintId: 'timer-speak-hint', label: 'setup.timers.speak.label', error: 'setup.error.timerSpeak' },
    { kind: 'defense', setting: 'defenseSeconds', range: 'defenseSeconds', id: 'setup-timer-defense', hintId: 'timer-defense-hint', label: 'setup.timers.defense.label', error: 'setup.error.timerDefense' }
]);

const timerFieldDef = (kind) => TIMER_FIELDS.find((def) => def.kind === kind) ?? null;

/**
 * The whole number of seconds a timer field's text stands for, or NaN: the same reading as the players-count field
 * (Latin, Persian or Arabic-Indic digits, spaces and invisible marks around them ignored; anything else is NaN).
 */
export function parseSeconds(text) {
    return parsePlayersCount(text);
}

/** True for a number of seconds inside `range` ({ min, max }): a whole number, limits included. */
export function isValidSeconds(value, range) {
    return Number.isInteger(value) && value >= range.min && value <= range.max;
}

function timerFieldError(def) {
    const range = RULES[def.range];
    return t(def.error, { min: formatNumber(range.min), max: formatNumber(range.max) });
}

function labelTimerField(def, group) {
    const range = RULES[def.range];
    const [label, , hint] = Array.from(group.children);
    label.textContent = t(def.label);
    hint.textContent = t('setup.limit.seconds', { min: formatNumber(range.min), max: formatNumber(range.max) });
}

function createTimerField(def) {
    const group = document.createElement('div');
    group.className = 'input-group';
    group.dataset.timerField = def.kind;
    const label = document.createElement('label');
    label.setAttribute('for', def.id);
    const input = document.createElement('input');
    input.type = 'text';
    input.id = def.id;
    input.className = 'input-control';
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('aria-describedby', def.hintId);
    input.value = String(gameState.settings.timers[def.setting]);
    // Like the players-count field: the check runs when the browser says the person is done typing (`change`).
    input.addEventListener('change', () => dispatch({ type: 'SET_TIMER_SECONDS', payload: def.kind }));
    const hint = document.createElement('div');
    hint.id = def.hintId;
    hint.className = 'field-hint';
    group.appendChild(label);
    group.appendChild(input);
    group.appendChild(hint);
    labelTimerField(def, group);
    return group;
}

/** The words of the overtime-debt row (its label and the accessible name of its help button), in the active language. */
function labelDebtRow(row) {
    const [wrap] = Array.from(row.children);
    const [label, info] = Array.from(wrap.children);
    label.textContent = t('setup.debt.label');
    info.setAttribute('aria-label', t('a11y.infoButton'));
}

/**
 * The overtime-debt switch, built like the other options of the form (a label, the (i) button of the help modal, a
 * switch) and filled from the saved setting. The page's own buttons were bound at start-up, so the two controls of a
 * row that is made later bind themselves.
 */
function createDebtRow() {
    const row = document.createElement('div');
    row.className = 'toggle-item';
    row.dataset.timerField = 'debt';
    const wrap = document.createElement('div');
    wrap.className = 'toggle-label-wrap';
    const label = document.createElement('span');
    label.id = 'lbl-debt';
    const info = document.createElement('button');
    info.type = 'button';
    info.id = 'btn-info-debt';
    info.className = 'info-btn';
    info.dataset.info = 'debt';
    info.setAttribute('aria-labelledby', 'lbl-debt btn-info-debt');
    info.setAttribute('aria-haspopup', 'dialog');
    info.textContent = '\u2139\uFE0F';
    info.onclick = () => showInfoModal('debt');
    wrap.appendChild(label);
    wrap.appendChild(info);
    const switchLabel = document.createElement('label');
    switchLabel.className = 'switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = 'setup-debt';
    input.setAttribute('aria-labelledby', 'lbl-debt');
    input.checked = gameState.settings.timers.debt === true;
    input.addEventListener('change', () => dispatch({ type: 'SET_TIMER_DEBT' }));
    const slider = document.createElement('span');
    slider.className = 'slider';
    switchLabel.appendChild(input);
    switchLabel.appendChild(slider);
    row.appendChild(wrap);
    row.appendChild(switchLabel);
    labelDebtRow(row);
    return row;
}

/** The Timers switch is on (the page's word; the saved setting when the page has no switch). */
function timersSwitchOn() {
    const box = document.getElementById('setup-timers');
    return box ? box.checked : gameState.settings.timers.enabled === true;
}

/** The overtime-debt switch is on (the page's word; the saved setting when the page has no such switch). */
function debtSwitchOn() {
    const box = document.getElementById('setup-debt');
    return box ? box.checked : gameState.settings.timers.debt === true;
}

/**
 * Make the fields match the switch: on, the two seconds fields and the overtime-debt switch exist (made from the saved
 * settings); off, there are none.
 */
export function syncTimerFields() {
    const container = document.getElementById('setup-timer-fields');
    if (!container) return;
    if (!timersSwitchOn()) {
        container.replaceChildren();
        return;
    }
    if (container.children.length === TIMER_FIELDS.length + 1) return;
    container.replaceChildren(...TIMER_FIELDS.map(createTimerField), createDebtRow());
}

/** After a language change: the labels and limit hints of the fields that exist are written again. */
function relocalizeTimerFields() {
    const container = document.getElementById('setup-timer-fields');
    if (!container) return;
    Array.from(container.children).forEach((group) => {
        if (group.dataset.timerField === 'debt') {
            labelDebtRow(group);
            return;
        }
        const def = timerFieldDef(group.dataset.timerField);
        if (def) labelTimerField(def, group);
    });
}

/**
 * Check one timer field. A valid number is written back in plain digits and saved in `gameState.settings.timers`;
 * an invalid one leaves the saved number as it was and is pointed out like a bad players count (a toast, and the field
 * is pulsed and focused). Nothing a person typed is ever clamped into range for them.
 */
function validateTimerField(def) {
    const field = document.getElementById(def.id);
    if (!field) return true;
    const seconds = parseSeconds(field.value);
    if (!isValidSeconds(seconds, RULES[def.range])) {
        flagFieldError(def.id, timerFieldError(def));
        return false;
    }
    field.value = String(seconds);
    gameState.settings.timers[def.setting] = seconds;
    return true;
}

/** A timer field was changed (`kind` is 'speak' or 'defense'): check it. */
export function applyTimerSecondsChange(kind) {
    const def = timerFieldDef(kind);
    return def ? validateTimerField(def) : false;
}

/** The Timers switch was flipped: save it and show or remove the fields (the two seconds and the overtime-debt switch). */
export function applyTimersSwitchChange() {
    gameState.settings.timers.enabled = timersSwitchOn();
    syncTimerFields();
}

/** The overtime-debt switch was flipped: save it (it exists only while Timers is on). */
export function applyDebtSwitchChange() {
    gameState.settings.timers.debt = debtSwitchOn();
}

/**
 * Check the timers part of the form before dealing: with the switch off the settings carry `enabled: false` (the
 * seconds and the debt choice are kept, so switching on again shows them); with it on, both fields must be valid (the
 * first bad one is pointed out) and are saved with `enabled: true`, together with the overtime-debt switch. Returns
 * false when something was pointed out.
 */
export function validateAndSaveTimers() {
    const enabled = timersSwitchOn();
    gameState.settings.timers.enabled = enabled;
    if (!enabled) return true;
    syncTimerFields();
    for (const def of TIMER_FIELDS) {
        if (!validateTimerField(def)) return false;
    }
    gameState.settings.timers.debt = debtSwitchOn();
    return true;
}

// ---------------------------------------------------------------------------------------------------
// The warnings switch
// ---------------------------------------------------------------------------------------------------

/** The warnings switch is on (the page's word; the saved setting when the page has no such switch). */
function warningsSwitchOn() {
    const box = document.getElementById('setup-warnings');
    return box ? box.checked : gameState.settings.warnings === true;
}

/** The warnings switch was flipped: save it. It is a plain switch of the page, always there (not made by a script). */
export function applyWarningsSwitchChange() {
    gameState.settings.warnings = warningsSwitchOn();
}

// ---------------------------------------------------------------------------------------------------
// The name fields
// ---------------------------------------------------------------------------------------------------

function nameInputs() {
    const container = document.getElementById('setup-names');
    return container ? Array.from(container.children) : [];
}

/** Put the placeholder and the accessible name of a name field in the active language. */
function labelNameInput(input, slot) {
    const n = formatNumber(slot);
    input.setAttribute('placeholder', t('setup.player.placeholder', { n }));
    input.setAttribute('aria-label', t('setup.player.aria', { n }));
}

function createNameInput(slot) {
    const input = document.createElement('input');
    input.type = 'text';
    input.id = nameInputId(slot);
    input.className = 'input-control name-input mb-6';
    input.setAttribute('autocomplete', 'off');
    input.dataset.slot = String(slot);
    // A name never has more than MAX_NAME_LENGTH characters: whatever is typed or pasted beyond that is cut off.
    input.addEventListener('input', () => {
        const capped = capName(input.value);
        if (capped !== input.value) input.value = capped;
    });
    labelNameInput(input, slot);
    return input;
}

/**
 * Make the name fields match `count`: players beyond it lose their field (from the end), new ones get their
 * default name, and the names already typed stay where they are. A count outside the game's limits changes
 * nothing.
 */
export function syncNameInputs(count) {
    if (!isValidPlayersCount(count)) return;
    const container = document.getElementById('setup-names');
    if (!container) return;
    const existing = nameInputs();
    existing.slice(count).forEach((input) => input.remove());
    for (let slot = existing.length + 1; slot <= count; slot++) {
        const input = createNameInput(slot);
        input.value = defaultName(slot);
        container.appendChild(input);
    }
}

/** After a language change: the fields that still hold a default name show it in the new language, typed names stay. */
export function relocalizeNameInputs() {
    nameInputs().forEach((input, i) => {
        const slot = i + 1;
        const next = relocalizedName(input.value, slot);
        if (next !== input.value) input.value = next;
        labelNameInput(input, slot);
    });
}

/** What the name fields hold now, in order (untrimmed: the engine trims). */
export function readNames() {
    return nameInputs().map((input) => input.value);
}

// ---------------------------------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------------------------------

/**
 * The godfather switch follows the player count: it can be on only while the engine allows a godfather for that
 * many players. Below that it is switched off and disabled, and the hint under it says from how many players it works.
 */
export function syncGodfatherSwitch() {
    const box = document.getElementById('setup-godfather');
    const hint = document.getElementById('godfather-hint');
    if (!box) return;
    const count = gameState.settings.playersCount;
    const allowed = godfatherAvailable(count);
    box.disabled = !allowed;
    if (!allowed) box.checked = false;
    if (hint) {
        hint.textContent = allowed ? '' : t('setup.hint.godfatherMin', { min: formatNumber(godfatherMinPlayers()) });
    }
}

/** The rules the form shows now, as the engine takes them. */
export function readRulesFromForm() {
    const select = document.getElementById('setup-doctor-save');
    const godfather = document.getElementById('setup-godfather');
    const revealRoleOnDeath = document.getElementById('setup-reveal-death');
    const defense = document.getElementById('setup-defense');
    return readFormRules(
        {
            doctorSelfSave: select ? select.value : FORM_DEFAULT_RULES.doctorSelfSave,
            godfather: godfather ? godfather.checked : FORM_DEFAULT_RULES.godfather,
            revealRoleOnDeath: revealRoleOnDeath ? revealRoleOnDeath.checked : FORM_DEFAULT_RULES.revealRoleOnDeath,
            defense: defense ? defense.checked : FORM_DEFAULT_RULES.defense
        },
        gameState.settings.playersCount
    );
}

/**
 * The players-count field was changed: a valid count rebuilds the name fields and re-checks the godfather switch,
 * an invalid one is pointed out and leaves the fields as they are.
 */
export function applyPlayersCountChange() {
    if (!validateAndSaveSettings()) return false;
    syncNameInputs(gameState.settings.playersCount);
    syncGodfatherSwitch();
    return true;
}

/** Put the whole form back to its defaults: count, default names, the rules, the timers and the warnings switch. Nothing is kept from the last game. */
export function resetSetupForm() {
    const field = document.getElementById('setup-players-count');
    if (field) field.value = String(DEFAULT_PLAYERS_COUNT);
    gameState.settings.playersCount = DEFAULT_PLAYERS_COUNT;
    const container = document.getElementById('setup-names');
    if (container) container.replaceChildren();
    syncNameInputs(DEFAULT_PLAYERS_COUNT);
    const select = document.getElementById('setup-doctor-save');
    if (select) select.value = FORM_DEFAULT_RULES.doctorSelfSave;
    const death = document.getElementById('setup-reveal-death');
    if (death) death.checked = FORM_DEFAULT_RULES.revealRoleOnDeath;
    const defense = document.getElementById('setup-defense');
    if (defense) defense.checked = FORM_DEFAULT_RULES.defense;
    const godfather = document.getElementById('setup-godfather');
    if (godfather) godfather.checked = FORM_DEFAULT_RULES.godfather;
    const timers = document.getElementById('setup-timers');
    if (timers) timers.checked = DEFAULT_TIMERS.enabled;
    gameState.settings.timers = { ...DEFAULT_TIMERS };
    const timerFields = document.getElementById('setup-timer-fields');
    if (timerFields) timerFields.replaceChildren();
    syncTimerFields();
    const warnings = document.getElementById('setup-warnings');
    if (warnings) warnings.checked = DEFAULT_WARNINGS_ENABLED;
    gameState.settings.warnings = DEFAULT_WARNINGS_ENABLED;
    syncGodfatherSwitch();
}

// ---------------------------------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------------------------------

/** The id of the field a refusal points at, or null when it is not one single field. */
function fieldIdFor(target) {
    if (!target) return null;
    if (target.kind === 'count') return 'setup-players-count';
    if (target.kind === 'name') return nameInputId(target.index + 1);
    if (target.kind === 'godfather') return 'setup-godfather';
    return null;
}

/**
 * Check the form and ask the rules engine for a dealt game. Returns the game, or null after telling the person
 * what is wrong: a toast with the text of the problem (never an error code), and the input at fault pulsed and focused.
 */
export function prepareDeal() {
    if (!validateAndSaveSettings()) return null;
    const count = gameState.settings.playersCount;
    syncNameInputs(count);
    syncGodfatherSwitch();
    const result = dealGame(readNames(), readRulesFromForm());
    if (!result.ok) {
        const { message, target } = result.problem;
        const id = fieldIdFor(target);
        if (id) flagFieldError(id, message);
        else showToast(message);
        return null;
    }
    // The timers come after the names, in the order of the form: a bad number stops the deal. The warnings switch cannot
    // be wrong, so it is saved only once the deal is certain.
    if (!validateAndSaveTimers()) return null;
    gameState.settings.warnings = warningsSwitchOn();
    return result.game;
}
