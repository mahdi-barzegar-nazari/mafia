/**
 * The chrome every game screen shares (night to ended), drawn below the screen's own content:
 *
 *   - the players panel: every player with an alive or eliminated mark. A role is in the page ONLY while the
 *     moderator asked for it (`session.rolesShown`): with the roles hidden the role texts are not in the DOM at all,
 *     they are not just invisible. When the game is over (`ended`) the roles are shown with no toggle. With the
 *     warnings setting on, each LIVING player's row also has the two warning buttons (give one, take one back) and the
 *     count as warning signs (ui/warningMarker.js; the buttons only dispatch, the rules are in app/actions.js); the
 *     buttons are not offered once the game has ended, and a dead player has none. With the setting off none of it is
 *     in the page;
 *   - the rules of this game, one line each, inside a <details> that starts closed;
 *   - "Undo" (disabled while the game has no action) and "New game", kept low and quiet: they are the two buttons
 *     a finger must not hit by accident. On the ended screen "New game" is the screen's own button, so the one in
 *     the chrome is hidden there.
 *
 * Everything is redrawn from `getState(gameState.game)`; nothing here is stored.
 */

import { dispatch } from '../core/dispatch.js';
import { gameState, session } from '../core/state.js';
import { MAFIA_TEAM } from '../data/roles.js';
import { isolate, t } from '../i18n/index.js';
import { playerRows } from './outcomes.js';
import { roleName } from './roleTexts.js';
import { syncMarker, warningsEnabled } from './warningMarker.js';
import { WARNING_SIGN, canGive, canTake, countOf } from './warningsModel.js';

const byId = (id) => document.getElementById(id);

const SELF_SAVE_KEYS = Object.freeze({
    never: 'game.rule.selfSave.never',
    once: 'game.rule.selfSave.once',
    always: 'game.rule.selfSave.always'
});

function textElement(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
}

/** One line per rule in force, in the active language. */
export function ruleLines(rules) {
    return [
        t(Object.hasOwn(SELF_SAVE_KEYS, rules.doctorSelfSave) ? SELF_SAVE_KEYS[rules.doctorSelfSave] : SELF_SAVE_KEYS.once),
        t(rules.godfather ? 'game.rule.godfather.on' : 'game.rule.godfather.off'),
        t(rules.revealRoleOnDeath ? 'game.rule.revealRole.on' : 'game.rule.revealRole.off'),
        t(rules.defense ? 'game.rule.defense.on' : 'game.rule.defense.off')
    ];
}

/** The two warning buttons of a row, in the order they sit: take one back, then give one. */
function warningButton(kind, id) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn-ghost warn-btn warn-${kind}`;
    // The picture on the button: the warning sign and a plus to give, a cross to take back (two shapes, not two colours).
    // Its name for a screen reader is the aria-label that paintWarnings writes.
    button.textContent = kind === 'add' ? `${WARNING_SIGN}+` : '\u2715';
    button.dataset.id = id;
    button.onclick = () => dispatch({ type: kind === 'add' ? 'WARNING_ADD' : 'WARNING_REMOVE', payload: id });
    return button;
}

/**
 * The warning controls of a living player's row: [take back] [slot] [add]. The slot is empty (and takes no room) until
 * the player has a warning, then it holds the marker, so the two buttons are always apart with the count between them.
 */
function warningControls(id) {
    const controls = document.createElement('div');
    controls.className = 'warn-controls';
    controls.appendChild(warningButton('remove', id));
    controls.appendChild(textElement('span', 'warn-slot', ''));
    controls.appendChild(warningButton('add', id));
    return controls;
}

/** One row of the players panel: the name, the role when it was asked for, the alive / eliminated mark and the warning controls. */
function playerItem(row, withControls) {
    const li = document.createElement('li');
    const controls = withControls && row.alive;
    li.className = [row.alive ? 'player-row' : 'player-row is-dead', controls ? 'with-warnings' : ''].filter(Boolean).join(' ');
    li.dataset.alive = String(row.alive);
    li.dataset.id = row.id;
    li.appendChild(textElement('strong', 'player-name', row.name));
    if (row.role) li.appendChild(textElement('span', MAFIA_TEAM.includes(row.role) ? 'player-role is-mafia' : 'player-role', roleName(row.role)));
    li.appendChild(textElement('span', 'player-status', t(row.alive ? 'game.player.alive' : 'game.player.dead')));
    if (controls) li.appendChild(warningControls(row.id));
    return li;
}

/**
 * Bring the warnings part of a row up to date IN PLACE (so the button that was just pressed keeps its focus): the
 * marker, and the accessible names and disabled states of the two buttons. A button that was just disabled by its own
 * press (the maximum, or 0) hands the focus to the other one, so a keyboard does not lose its place.
 */
function paintWarnings(li, row) {
    const count = row.alive ? countOf(gameState.warnings, row.id) : 0;
    const controls = Array.from(li.children).find((child) => child.classList.contains('warn-controls')) ?? null;
    // A living player's marker is also shown on the last screen, where there are no buttons (read-only); a dead
    // player's count is simply unused.
    const slot = controls ? Array.from(controls.children).find((child) => child.classList.contains('warn-slot')) : null;
    syncMarker(slot ?? li, count, warningsEnabled() && row.alive);
    if (!controls) return;
    const [remove, , add] = Array.from(controls.children);
    const name = isolate(row.name);
    remove.setAttribute('aria-label', t('warnings.remove.aria', { name }));
    add.setAttribute('aria-label', t('warnings.add.aria', { name }));
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    remove.disabled = !canTake(gameState.warnings, row.id);
    add.disabled = !canGive(gameState.warnings, row.id);
    if (active === remove && remove.disabled) add.focus();
    else if (active === add && add.disabled) remove.focus();
}

/**
 * Draw the rows. They are rebuilt only for a different set of rows (another set of names, a death, the roles shown or
 * hidden, the warnings switched, the game over); a warning given or taken back only repaints the rows in place.
 */
function drawPlayers(state, showRoles, over) {
    const list = byId('players-list');
    const rows = playerRows(state, showRoles);
    const withControls = warningsEnabled() && !over;
    const signature = [over, showRoles, withControls, warningsEnabled(), ...rows.map((row) => `${row.id}:${row.name}:${row.alive}:${row.role}`)].join('\n');
    if (list.dataset.signature !== signature) {
        list.replaceChildren(...rows.map((row) => playerItem(row, withControls)));
        list.dataset.signature = signature;
    }
    Array.from(list.children).forEach((li, index) => paintWarnings(li, rows[index]));
}

/** Draw the players panel, the rules and the two buttons for `state` (the engine's state of `gameState.game`). */
export function renderChrome(state) {
    const over = state.phase === 'ended';
    const showRoles = over || session.rolesShown === true;
    drawPlayers(state, showRoles, over);
    byId('rules-list').replaceChildren(...ruleLines(state.rules).map((line) => textElement('li', '', line)));

    const toggle = byId('btn-roles-toggle');
    const key = session.rolesShown === true ? 'game.roles.hide' : 'game.roles.show';
    toggle.setAttribute('data-i18n', key);
    toggle.textContent = t(key);
    toggle.setAttribute('aria-pressed', String(session.rolesShown === true));
    toggle.classList.toggle('hidden', over);

    byId('btn-undo').disabled = !gameState.game || gameState.game.actions.length === 0;
    byId('btn-new-game').classList.toggle('hidden', over);
}
