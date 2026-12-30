/**
 * The layout check of the game screens (night, the night ready to end, morning, day, defense, revote, dusk, ended) for 3, 8 and 20 players in one theme and one
 * language: nothing sticks out sideways, every control is a finger-sized target, the text can be read.
 *
 * The screens are reached through the saved game, not by playing: a small bot plays a whole game with the rules engine
 * (it is pure, so a test may use it), the game after each move is a snapshot, and the page is given the snapshot as its
 * saved game and resumes it. The real way there (dealing, handing out the cards, the night, the vote) is played through
 * the buttons in game-flow.test.mjs and play-through.test.mjs.
 */
import assert from 'node:assert/strict';
import { SAVE_VERSION } from '../../../js/core/state.js';
import { createGame, applyAction, getState } from '../../../js/game/engine.js';
import { getModeratorView } from '../../../js/game/view.js';
import { assertReadable } from './contrast.mjs';
import { SAVE_KEY, assertFitsPhone, assertTouchTargets, makeNames, shown } from './game.mjs';

const ACTION = { mafia: 'MAFIA_KILL', doctor: 'DOCTOR_SAVE', detective: 'DETECTIVE_CHECK' };

/** A seeded generator, so the same game is dealt every run. */
function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Every game the bot passes through, from the first night to the end: [{ game, phase, ready, actions }]. The mafia
 * kill the first player the rules offer them, the doctor saves the last one offered, the detective checks the first;
 * the table gives the first mafia member every possible vote and two others the quorum, so a defense with three
 * defenders is shown, and the second vote eliminates the mafia member.
 */
export function botGame(count, lang, seed = 11) {
    const created = createGame({ names: makeNames(count, lang), rules: { godfather: count >= 6, doctorSelfSave: 'once', revealRoleOnDeath: true }, random: seeded(seed) });
    assert.equal(created.ok, true);
    let game = created.game;
    const snapshots = [{ game, phase: 'night', ready: false, actions: 0 }];
    for (let guard = 0; guard < 800; guard++) {
        const state = getState(game);
        if (state.phase === 'ended') break;
        const alive = state.players.filter((p) => p.alive);
        const team = alive.filter((p) => p.role === 'mafia' || p.role === 'godfather');
        let action;
        if (state.phase === 'night') {
            const step = getModeratorView(state).steps.find((entry) => entry.current);
            if (!step) action = { type: 'END_NIGHT' };
            else {
                const offered = step.targetIds;
                const target = step.step === 'doctor' ? offered.at(-1) : offered[0];
                action = { type: ACTION[step.step], target };
            }
        } else if (state.phase === 'day') {
            const quorum = Math.ceil(alive.length / 2);
            const others = alive.filter((p) => p.id !== team[0].id).slice(0, 2);
            action = { type: 'CAST_VOTES', tally: { [team[0].id]: alive.length - 1, ...Object.fromEntries(others.map((p) => [p.id, quorum])) } };
        } else if (state.phase === 'revote') {
            action = { type: 'CAST_VOTES', tally: { [team[0].id]: alive.length - 1 } };
        } else action = { type: 'CONTINUE' }; // morning, defense, dusk
        const result = applyAction(game, action);
        assert.equal(result.ok, true, JSON.stringify([action, result]));
        game = result.game;
        const after = getState(game);
        snapshots.push({ game, phase: after.phase, ready: after.readyToEnd, actions: game.actions.length });
    }
    return snapshots;
}

/** The snapshots worth looking at: the first of each kind of screen, the night in progress and ready to end, a later night, and the end. */
export function interesting(snapshots) {
    const pick = [];
    const add = (snapshot, label) => snapshot && !pick.some((p) => p.snapshot === snapshot) && pick.push({ snapshot, label });
    add(snapshots[0], 'night, first step');
    add(snapshots[1], 'night, a step done');
    add(snapshots.find((s) => s.phase === 'night' && s.ready), 'night, ready to end');
    for (const phase of ['morning', 'day', 'defense', 'revote', 'dusk']) add(snapshots.find((s) => s.phase === phase), phase);
    const second = snapshots.findIndex((s, i) => s.phase === 'night' && i > 0 && snapshots[i - 1].phase === 'dusk');
    if (second !== -1) add(snapshots[second], 'second night');
    add(snapshots.at(-1), 'ended');
    return pick;
}

/**
 * Hand `game` to the page as its saved game (with `settings`, e.g. `{ timers, warnings }`, a saved timer record, the saved overtime
 * `debts` and the saved per-player `warnings` when given) and resume it.
 */
export async function resumeOn(page, game, settings = {}, timer, debts, warnings) {
    const record = JSON.stringify({ version: SAVE_VERSION, state: { phase: getState(game).phase, settings, reveal: { index: 0 }, game, ...(timer === undefined ? {} : { timer }), ...(debts === undefined ? {} : { debts }), ...(warnings === undefined ? {} : { warnings }) } });
    // A page that holds a game saves it when it goes away: leave it first (a new visit), and only then write the record,
    // so that the one the test wrote is the one that is there when the next page starts.
    await page.goto(page.url());
    await page.waitForSelector('#screen-welcome:not(.hidden)');
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SAVE_KEY, record]);
    await page.reload();
    await page.waitForSelector('#screen-welcome:not(.hidden)');
    await page.click('#btn-resume-game');
    await page.waitForSelector('#screen-welcome.hidden', { state: 'attached' });
}

const TEXT = {
    night: ['#screen-night h2', '#screen-night p', '.step-name', '.step-status', '.step-pause', '.target-name', '.detective-title', '#night-detective-answer', '#night-ready p', '#game-chrome h3', '.player-name', '.player-role', '.player-status', '#rules-list li', '#rules-details summary'],
    morning: ['#screen-morning h2', '#morning-announcement', '#morning-notes-list li', '#game-chrome h3', '.player-name', '.player-status'],
    day: ['#screen-day h2', '#screen-day p', '.vote-name', '.vote-reached', '.stepper-count', '#day-quorum', '.player-name', '.player-status', '.timer-count', '.timer-name', '.timer-clock', '.timer-btn'],
    defense: ['#screen-defense h2', '#screen-defense p', '.defender-order', '.defender-name', '.defender-votes', '.player-name', '.player-status', '.timer-count', '.timer-name', '.timer-clock', '.timer-btn'],
    revote: ['#screen-revote h2', '#screen-revote p', '.vote-name', '.vote-reached', '.stepper-count', '#revote-quorum', '.player-name', '.player-status'],
    dusk: ['#screen-dusk h2', '#dusk-result', '.player-name', '.player-status'],
    ended: ['#screen-ended h2', '#ended-winner', '.player-name', '.player-role', '.player-status']
};

/** Fit, targets and (for 8 players) contrast of the screen that is up, with every toggle opened that opens something. */
async function inspect(page, phase, where, { contrast, ready, game }) {
    const state = getState(game);
    await assertFitsPhone(page, where);
    await assertTouchTargets(page, where);
    if (phase === 'night') {
        // the night that waits for the moderator shows the End button and the detective's answer (when there is a detective)
        assert.equal(await page.isVisible('#btn-night-end'), ready, `${where}: the End button is on screen exactly when the night is ready`);
        const hasDetective = state.players.some((p) => p.role === 'detective' && p.alive);
        assert.equal(await page.isVisible('#night-detective'), ready && hasDetective, `${where}: the answer box`);
    }
    if (phase !== 'ended') {
        await page.click('#btn-roles-toggle');
        await page.locator('#rules-details summary').click();
    }
    if (phase === 'morning') await page.click('#btn-morning-notes');
    if (phase === 'day' || phase === 'revote') {
        const plus = page.locator('.stepper-plus');
        await plus.first().click();
        await plus.first().click();
        await plus.nth((await plus.count()) - 1).click();
        // a candidate who has reached the quorum is marked: press until the last row reaches it
        for (let i = 0; i < state.vote.quorum; i++) await plus.nth((await plus.count()) - 1).click();
    }
    await assertFitsPhone(page, `${where}, everything open`);
    await assertTouchTargets(page, `${where}, everything open`);
    if (contrast) await assertReadable(page, TEXT[phase], `${where}, everything open`);
}

/** The whole check for one theme and one language. */
export async function runLayout(page, { lang, theme }) {
    assert.equal(await page.getAttribute('body', 'data-theme'), theme);
    for (const count of [3, 8, 20]) {
        const snapshots = interesting(botGame(count, lang, count));
        assert.ok(snapshots.length >= (count === 3 ? 4 : 9), `${count} players: the bot reached ${snapshots.map((s) => s.label).join(', ')}`);
        if (count !== 3) for (const wanted of ['night, ready to end', 'day', 'defense', 'revote', 'dusk']) assert.ok(snapshots.some((s) => s.label === wanted), `${count} players: the bot reached ${wanted}`);
        for (const { snapshot, label } of snapshots) {
            await resumeOn(page, snapshot.game);
            const phase = snapshot.phase;
            assert.deepEqual(await shown(page), [`screen-${phase}`]);
            await inspect(page, phase, `${theme}/${lang} ${count} players, ${label}`, { contrast: count === 8, ready: snapshot.ready, game: snapshot.game });
        }
    }
}
