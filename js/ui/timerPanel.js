/**
 * The moderator timer panel of the day screen and the defense screen: who speaks (the name and "Speaker X of N"), the
 * countdown as MM:SS, and three buttons (start / pause / resume, next speaker, restart). It is drawn from
 * `gameState.timer` (ui/timerModel.js) and holds nothing of its own. On the day with overtime debt on, a speaker
 * who carries a debt gets one small line under the name ("Allowance 45 s, debt 15 s"), and the countdown that goes
 * below 0 reads "-MM:SS" in the danger look with the word "Overtime".
 *
 *   - The panel exists only while timers are on and the screen has a timer: with timers off, or on any other screen,
 *     the slot it lives in is EMPTY (the panel is not hidden, it is not in the page).
 *   - It shows a player's name and the time, nothing else. A role is never read here. A speaker with warnings also
 *     shows the warning marker (the count, nothing more) after the name, and with the warnings setting off there is none.
 *   - `drawTimerPanel` is the full draw (the name, the label, the buttons) and updates the panel IN PLACE, so a button
 *     that was just pressed keeps the keyboard focus. `refreshTimerPanel` is the light one the runner calls every second:
 *     the countdown, the look and the buttons only, it never reads the game.
 *   - The countdown is NOT a live region (it would be read every second). The only announcement is one polite line,
 *     made when the time reaches 0 (`announceTimeUp`), with or without overtime after it.
 *   - The buttons keep their place and their focus when they cannot act (they say so with `aria-disabled`, not
 *     `disabled`, so the focus is not thrown away when the time runs out under a finger).
 */

import { dispatch } from '../core/dispatch.js';
import { gameState } from '../core/state.js';
import { formatNumber, isolate, t } from '../i18n/index.js';
import { MAX_OVERTIME, carryOf, clockText, currentId, isOvertime, overtimeOn, panelState } from './timerModel.js';
import { syncMarker } from './warningMarker.js';
import { countOf } from './warningsModel.js';

const byId = (id) => document.getElementById(id);

/** The empty element of index.html each timer screen keeps for its panel. */
const SLOT_IDS = Object.freeze({ day: 'timer-slot-day', defense: 'timer-slot-defense' });
const ARIA_KEYS = Object.freeze({ day: 'timer.aria.day', defense: 'timer.aria.defense' });

/** The parts of each panel that was built, so an update does not search the page. */
const parts = new WeakMap();

function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
}

function actionButton(id, className, type) {
    const button = element('button', className);
    button.id = id;
    button.type = 'button';
    button.onclick = () => dispatch({ type });
    return button;
}

function buildPanel(phase) {
    const panel = element('div', 'timer-panel');
    panel.id = 'timer-panel';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', t(ARIA_KEYS[phase]));

    const head = element('div', 'timer-head');
    const who = element('div', 'timer-who');
    const count = element('span', 'timer-count');
    count.id = 'timer-count';
    const name = element('strong', 'timer-name');
    name.id = 'timer-name';
    const debt = element('span', 'timer-debt');
    debt.id = 'timer-debt';
    who.appendChild(count);
    who.appendChild(name);
    who.appendChild(debt);
    const clock = element('span', 'timer-clock');
    clock.id = 'timer-clock';
    clock.setAttribute('dir', 'ltr');
    head.appendChild(who);
    head.appendChild(clock);

    const status = element('p', 'timer-status');
    status.id = 'timer-status';
    const actions = element('div', 'timer-actions');
    const toggle = actionButton('btn-timer-toggle', 'btn btn-primary timer-btn', 'TIMER_TOGGLE');
    const next = actionButton('btn-timer-next', 'btn btn-ghost timer-btn', 'TIMER_NEXT');
    const restart = actionButton('btn-timer-restart', 'btn btn-ghost timer-btn', 'TIMER_RESTART');
    actions.appendChild(toggle);
    actions.appendChild(next);
    actions.appendChild(restart);

    // Always in the page, empty until the time runs out, so a screen reader that watches it hears the line when it fills.
    const live = element('p', 'sr-only');
    live.id = 'timer-live';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');

    panel.appendChild(head);
    panel.appendChild(status);
    panel.appendChild(actions);
    panel.appendChild(live);
    parts.set(panel, { who, count, name, debt, clock, status, toggle, next, restart, live });
    return panel;
}

/** Make a button look and act as unavailable without taking the focus away from it. */
function setAvailable(button, available) {
    if (available) button.removeAttribute('aria-disabled');
    else button.setAttribute('aria-disabled', 'true');
}

/** Write the record into the panel: the countdown, the look, the status line and the buttons. */
function paint(panel, record) {
    const p = parts.get(panel);
    const state = panelState(record);
    panel.className = `timer-panel is-${state}`;
    panel.dataset.state = state;
    const allDone = state === 'allDone';
    p.who.classList.toggle('hidden', allDone);
    p.clock.classList.toggle('hidden', allDone);
    const overtime = isOvertime(record);
    p.clock.textContent = formatNumber(clockText(record.remaining));
    if (!allDone) p.count.textContent = t('timer.speaker', { n: formatNumber(record.index + 1), total: formatNumber(record.order.length) });
    p.status.textContent = allDone ? t('timer.allDone') : state === 'finished' ? t('timer.up') : overtime ? t('timer.overtime') : '';
    if (overtime) panel.dataset.overtime = 'true';
    else delete panel.dataset.overtime;
    // The speaker's debt, only where overtime debt works (the day, setting on): their allowance and what they owe.
    const carry = !allDone && overtimeOn(record, gameState.settings.timers) ? carryOf(gameState.debts, currentId(record)) : 0;
    p.debt.textContent = carry < 0 ? t('timer.debt', { allowance: formatNumber(record.total), debt: formatNumber(-carry) }) : '';
    const startKey = record.running ? 'timer.pause' : record.finished || record.remaining === record.total ? 'timer.start' : 'timer.resume';
    p.toggle.textContent = t(startKey);
    p.next.textContent = t('timer.next');
    p.restart.textContent = t('timer.restart');
    setAvailable(p.toggle, !allDone && !record.finished && record.remaining > -MAX_OVERTIME);
    setAvailable(p.next, !allDone);
    setAvailable(p.restart, !allDone);
    // The announcement is only for the moment the time ran out (and stays through the overtime that follows): any
    // other state empties the line.
    if (allDone || !(record.finished || record.remaining <= 0)) p.live.textContent = '';
}

/** Take the panel out of the slot of `phase` (the slot is left empty). */
function clearSlot(phase) {
    const slot = byId(SLOT_IDS[phase]);
    if (slot) slot.replaceChildren();
}

/** Empty the slot of the screen `phase` ('day' or 'defense'): a screen that is not showing keeps no panel. */
export function clearTimerPanel(phase) {
    if (Object.hasOwn(SLOT_IDS, phase)) clearSlot(phase);
}

/** The panel in the slot of `phase`, or null. */
function panelOf(phase) {
    const slot = byId(SLOT_IDS[phase]);
    const panel = slot ? slot.firstElementChild : null;
    return panel && parts.has(panel) ? panel : null;
}

/** True when the record in `gameState` is the timer of the screen `phase` and timers are on. */
function timerFor(phase) {
    const record = gameState.timer;
    if (gameState.settings.timers.enabled !== true || !record || !record.key.startsWith(`${phase}:`)) return null;
    return record;
}

/**
 * Draw the panel of the screen `phase` ('day' or 'defense') for the engine state `state`: made when it is missing,
 * updated in place when it is there, and taken out when timers are off or there is no record for this screen.
 */
export function drawTimerPanel(state, phase) {
    const record = timerFor(phase);
    const slot = byId(SLOT_IDS[phase]);
    if (!slot) return;
    if (!record) {
        slot.replaceChildren();
        return;
    }
    let panel = panelOf(phase);
    if (!panel) {
        panel = buildPanel(phase);
        slot.replaceChildren(panel);
    }
    const names = new Map(state.players.map((player) => [player.id, player.name]));
    const id = currentId(record);
    const p = parts.get(panel);
    p.name.textContent = id === null ? '' : (names.get(id) ?? '');
    // The marker is the last child of the speaker block, made, updated or taken out here (the once-a-second refresh leaves it alone).
    syncMarker(p.who, id === null ? 0 : countOf(gameState.warnings, id));
    paint(panel, record);
}

/** The light update, once a second: the countdown, the look and the buttons of whichever panel is up. Never reads the game. */
export function refreshTimerPanel() {
    const record = gameState.timer;
    if (!record) return;
    for (const phase of Object.keys(SLOT_IDS)) {
        const panel = panelOf(phase);
        if (panel && timerFor(phase)) paint(panel, record);
    }
}

/**
 * The one polite line for the moment the time ran out: "Time is up for {name}", or, where the countdown goes on into
 * overtime, "Time is up for {name}. Overtime is counting.". The runner calls it once, when the seconds reach 0.
 */
export function announceTimeUp() {
    const record = gameState.timer;
    if (!record || record.allDone || !(record.finished || record.remaining <= 0)) return;
    const key = record.finished ? 'timer.live.up' : 'timer.live.over';
    for (const phase of Object.keys(SLOT_IDS)) {
        const panel = panelOf(phase);
        if (!panel || !timerFor(phase)) continue;
        const p = parts.get(panel);
        p.live.textContent = '';
        p.live.textContent = t(key, { name: isolate(p.name.textContent) });
    }
}

/**
 * Mark the defender whose turn it is in the defense list `list` (an `<ol>` of `li[data-id]`): the `is-speaking` class
 * (a filled order number and a heavier border: a marker, not only a colour) and `aria-current`. With no timer for the
 * defense nobody is marked.
 */
export function markSpeakingDefender(list) {
    const record = timerFor('defense');
    const id = record ? currentId(record) : null;
    for (const item of Array.from(list.children)) {
        const speaking = id !== null && item.dataset.id === id;
        item.classList.toggle('is-speaking', speaking);
        if (speaking) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
    }
}
