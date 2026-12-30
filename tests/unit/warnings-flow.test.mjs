/**
 * Per-player warnings through the real action handler and the real renderer, on the fake page of the other game tests:
 * the two actions and their guards, the two buttons and the marker of the players panel, the marker next to a name on
 * the day list, the defense list and the timer panel, what is saved and what comes back, Undo and a new game, and the
 * setup switch. The rules of the model itself are in warnings-model.test.mjs.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { RULES } from '../../js/core/config.js';
import { SAVE_VERSION } from '../../js/core/state.js';
import { en } from '../../js/i18n/en.js';
import { fa } from '../../js/i18n/fa.js';
import { CONTINUE, END, check, eight, kill, play, save, votes, nightOf } from './helpers/gameKit.mjs';
import { createGameApp } from './helpers/gameApp.mjs';

const app = await createGameApp();
const { env, byId, dispatch, gameState, session, SAVE_KEY, show, reload, wait, textOf, setLang, HAND_OFF_GUARD_MS } = app;
const { formatNumber, isolate, t, tn } = await import('../../js/i18n/index.js');
const { hasSavedGame, loadSavedGame } = await import('../../js/ui/savedGame.js');
const { roleName } = await import('../../js/ui/roleTexts.js');

const MAX = RULES.warnings.max;
const SIGN = '\u26A0\uFE0F';

// ---- the games: P1 to P8 are p1 to p8 (p1 p2 mafia, p3 doctor, p4 detective, p5 to p8 citizens)
/** The first night, nobody has acted. */
const night = () => eight();
/** The day of a game where nobody died. */
const day = () => play(nightOf(eight(), 'p5', 'p5', 'p1'), CONTINUE);
/** The morning after p5 was killed (a dead player). */
const morningWithADeadPlayer = () => play(eight(), kill('p5'), save('p6'), check('p1'), END);
const dayWithADeadPlayer = () => play(morningWithADeadPlayer(), CONTINUE);
/** The defense: p1 and p3 reached the quorum of the first vote. */
const defense = () => play(day(), votes({ p1: 4, p3: 4 }));
const revote = () => play(defense(), CONTINUE);
/** A finished game: the town won. */
const ended = () => {
    const ready = play(eight(), kill('p5'), save('p5'), check('p1'));
    const dusk = play(ready, END, CONTINUE, votes({ p1: 4 }), CONTINUE, votes({ p1: 5 }));
    const night2 = play(dusk, CONTINUE);
    return play(night2, kill('p5'), save('p5'), check('p3'), END, CONTINUE, votes({ p2: 4 }), CONTINUE, votes({ p2: 5 }), CONTINUE);
};

/** Put `game` on its screen the way a reload does, with the settings and the warnings of the record. */
function resumeWith(game, { settings = {}, warnings } = {}) {
    const derived = app.getState(game).phase;
    env.storage.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, state: { version: 1, phase: derived, settings, reveal: { index: 0 }, game, ...(warnings === undefined ? {} : { warnings }) } }));
    reload();
    dispatch({ type: 'RESUME_GAME' });
}

// ---- reading the page
const has = (el, name) => el.classList.contains(name);
const rowOf = (id) => byId('players-list').children.find((li) => li.dataset.id === id);
const controlsOf = (id) => rowOf(id).children.find((child) => has(child, 'warn-controls')) ?? null;
/** The two buttons, the slot and the marker of the controls of player `id` (they must exist). */
function partsOf(id) {
    const [remove, slot, add] = controlsOf(id).children;
    return { remove, slot, add, marker: slot.children[0] ?? null };
}
const press = (id, kind) => partsOf(id)[kind].onclick();
const give = (id) => press(id, 'add');
const takeBack = (id) => press(id, 'remove');
const markerIn = (parent) => parent.children.find((child) => has(child, 'warn-marker')) ?? null;
const voteRow = (listId, id) => byId(listId).children.find((li) => li.dataset.id === id);
const voteMarker = (listId, id) => markerIn(voteRow(listId, id).children[0]);
const defenderMarker = (id) => markerIn(byId('defense-list').children.find((li) => li.dataset.id === id));
const timerWho = (phase) => byId(`timer-slot-${phase}`).children[0].children[0].children[0];
const timerMarker = (phase) => markerIn(timerWho(phase));
const allMarkers = () => ['players-list', 'vote-list', 'revote-list', 'defense-list', 'timer-slot-day', 'timer-slot-defense'].flatMap((id) => collect(byId(id), (el) => has(el, 'warn-marker')));
const allControls = () => collect(byId('players-list'), (el) => has(el, 'warn-controls') || has(el, 'warn-btn'));
function collect(el, test) {
    return [...(test(el) ? [el] : []), ...el.children.flatMap((child) => collect(child, test))];
}
const phaseNow = () => gameState.phase;

describe('the setup switch', () => {
    it('is on by default: in the settings and on the form', () => {
        assert.equal(gameState.settings.warnings, true);
        assert.equal(byId('setup-warnings').checked, true);
    });

    it('flipping it saves the choice, dealing keeps it for the game, and a new game puts the form back to on', () => {
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        byId('setup-warnings').checked = false;
        dispatch({ type: 'SET_WARNINGS_ENABLED' });
        assert.equal(gameState.settings.warnings, false);
        byId('setup-warnings').checked = true;
        dispatch({ type: 'SET_WARNINGS_ENABLED' });
        assert.equal(gameState.settings.warnings, true);
        byId('setup-warnings').checked = false;
        dispatch({ type: 'SET_WARNINGS_ENABLED' });
        dispatch({ type: 'DEAL_GAME' });
        assert.equal(phaseNow(), 'reveal');
        assert.equal(gameState.settings.warnings, false, 'the game was dealt with the switch off');
        assert.deepEqual(gameState.warnings, {});
        assert.equal(JSON.parse(env.storage.get(SAVE_KEY)).state.settings.warnings, false, 'and it is saved with the game');
        // leave the game: the form is back to its defaults
        dispatch({ type: 'CONFIRM_LEAVE_REVEAL' });
        session.pendingConfirmAction();
        assert.equal(phaseNow(), 'setup');
        assert.equal(gameState.settings.warnings, true);
        assert.equal(byId('setup-warnings').checked, true);
    });

    it('a deal with the switch on keeps it on, and starts with no warning even if some were left in the state', () => {
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        gameState.warnings = { p1: 2 };
        dispatch({ type: 'DEAL_GAME' });
        assert.equal(gameState.settings.warnings, true);
        assert.deepEqual(gameState.warnings, {});
    });
});

describe('the two buttons of the players panel', () => {
    it('every living player has take-back and give buttons of at least the finger size, with names that include the player\'s name', () => {
        show(night());
        const rows = byId('players-list').children;
        assert.equal(rows.length, 8);
        for (const [index, row] of rows.entries()) {
            const id = `p${index + 1}`;
            const { remove, add, slot } = partsOf(id);
            assert.equal(remove.tagName, 'BUTTON');
            assert.equal(add.tagName, 'BUTTON');
            assert.equal(remove.type, 'button');
            assert.equal(add.type, 'button');
            assert.equal(add.getAttribute('aria-label'), t('warnings.add.aria', { name: isolate(`P${index + 1}`) }));
            assert.equal(remove.getAttribute('aria-label'), t('warnings.remove.aria', { name: isolate(`P${index + 1}`) }));
            assert.match(add.getAttribute('aria-label'), new RegExp(`P${index + 1}`));
            assert.match(remove.getAttribute('aria-label'), new RegExp(`P${index + 1}`));
            assert.equal(has(add, 'warn-add'), true);
            assert.equal(has(remove, 'warn-remove'), true);
            assert.notEqual(add.className, remove.className, 'the two do not look alike');
            assert.equal(slot.children.length, 0, 'no marker without a warning');
            assert.equal(row.children.at(-1), controlsOf(id), 'the controls are the last child of the row');
        }
    });

    it('take back is disabled at 0 and give at the maximum', () => {
        show(night());
        assert.equal(partsOf('p3').remove.disabled, true);
        assert.equal(partsOf('p3').add.disabled, false);
        for (let i = 0; i < MAX; i++) give('p3');
        assert.equal(partsOf('p3').remove.disabled, false);
        assert.equal(partsOf('p3').add.disabled, true);
        assert.equal(partsOf('p4').remove.disabled, true, 'only the player who got them');
        assert.equal(partsOf('p4').add.disabled, false);
    });

    it('the accessible names are in the language of the page', () => {
        setLang('en');
        show(night());
        assert.equal(partsOf('p2').add.getAttribute('aria-label'), `Give a warning to ${isolate('P2')}`);
        assert.equal(partsOf('p2').remove.getAttribute('aria-label'), `Take back a warning from ${isolate('P2')}`);
        give('p2');
        give('p2');
        assert.equal(partsOf('p2').marker.getAttribute('aria-label'), '2 warnings');
    });

    it('the buttons that were pressed stay in the page: the row is updated in place, so a keyboard keeps its focus', () => {
        show(night());
        const before = partsOf('p2');
        give('p2');
        const after = partsOf('p2');
        assert.equal(after.add, before.add);
        assert.equal(after.remove, before.remove);
        assert.equal(after.slot, before.slot);
    });

    it('a button that its own press has just disabled hands the focus to the other one', () => {
        show(night());
        const { add, remove } = partsOf('p2');
        for (let i = 0; i < MAX - 1; i++) give('p2');
        add.focus();
        give('p2');
        assert.equal(add.disabled, true);
        assert.equal(document.activeElement, remove, 'at the maximum the focus moves to take back');
        takeBack('p2');
        takeBack('p2');
        remove.focus();
        takeBack('p2');
        assert.equal(remove.disabled, true);
        assert.equal(document.activeElement, add, 'at 0 the focus moves to give');
    });
});

describe('WARNING_ADD and WARNING_REMOVE', () => {
    it('add gives one warning at a time to a living player, up to the maximum; a further add is ignored without a word', () => {
        show(night());
        const seen = [];
        for (let i = 0; i < MAX + 2; i++) {
            dispatch({ type: 'WARNING_ADD', payload: 'p2' });
            seen.push(gameState.warnings.p2);
        }
        assert.deepEqual(seen, [1, 2, 3, 3, 3]);
        assert.deepEqual(gameState.warnings, { p2: MAX });
        const confirmed = [1, 2, 3].map((count) => t('warnings.toast.added', { name: isolate('P2'), count: formatNumber(count), max: formatNumber(MAX) }));
        assert.deepEqual(env.toasts(), confirmed, 'a toast for each of the three changes, none for the two ignored adds');
    });

    it('remove takes one back at a time, the entry is gone at 0, and a further remove is ignored', () => {
        show(night());
        for (let i = 0; i < MAX; i++) dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        dispatch({ type: 'WARNING_ADD', payload: 'p6' });
        const seen = [];
        for (let i = 0; i < MAX + 2; i++) {
            dispatch({ type: 'WARNING_REMOVE', payload: 'p2' });
            seen.push(gameState.warnings.p2);
        }
        assert.deepEqual(seen, [2, 1, undefined, undefined, undefined]);
        assert.deepEqual(gameState.warnings, { p6: 1 }, 'no p2 entry of 0 is stored');
        assert.equal(Object.hasOwn(JSON.parse(env.storage.get(SAVE_KEY)).state.warnings, 'p2'), false);
    });

    it('a remove for a player with no warning changes nothing and says nothing', () => {
        show(night());
        dispatch({ type: 'WARNING_REMOVE', payload: 'p4' });
        assert.deepEqual(gameState.warnings, {});
        assert.deepEqual(env.toasts(), []);
    });

    it('each change is confirmed by a toast with the name and the count, in the language of the page, digits included', () => {
        show(night());
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        assert.equal(env.toasts().at(-1), t('warnings.toast.added', { name: isolate('P2'), count: formatNumber(1), max: formatNumber(MAX) }));
        assert.equal(env.toasts().at(-1), `اخطار برای ${isolate('P2')}: ۱ از ۳`);
        dispatch({ type: 'WARNING_REMOVE', payload: 'p2' });
        assert.equal(env.toasts().at(-1), `یک اخطار از ${isolate('P2')} پس گرفته شد: ۰ از ۳`);
        setLang('en');
        show(night());
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        assert.equal(env.toasts().at(-1), `Warning for ${isolate('P2')}: 2 of 3`);
        dispatch({ type: 'WARNING_REMOVE', payload: 'p2' });
        assert.equal(env.toasts().at(-1), `Warning taken back from ${isolate('P2')}: 1 of 3`);
    });

    it('the toast goes through the shared toast helper, whose container is a polite live region', () => {
        show(night());
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        const toast = byId('toast-container').children.at(-1);
        assert.equal(toast.className, 'toast');
        assert.equal(toast.textContent, env.toasts().at(-1));
        assert.match(readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), /<div id="toast-container" role="status" aria-live="polite"/);
    });

    it('the buttons of the panel dispatch exactly these two actions with the id of their player', () => {
        show(night());
        give('p7');
        assert.deepEqual(gameState.warnings, { p7: 1 });
        takeBack('p7');
        assert.deepEqual(gameState.warnings, {});
    });

    it('a warning is not a game action: the engine\'s game is untouched and Undo still has nothing to undo', () => {
        show(night());
        const before = JSON.stringify(gameState.game);
        give('p2');
        give('p3');
        takeBack('p2');
        assert.equal(JSON.stringify(gameState.game), before);
        assert.equal(gameState.game.actions.length, 0);
        assert.equal(byId('btn-undo').disabled, true);
    });

    it('changes no vote, no timer and no screen', () => {
        show(day());
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p3', delta: 1 } });
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(3000);
        const counts = { ...session.voteCounts };
        const timer = { ...gameState.timer };
        give('p3');
        give('p3');
        assert.deepEqual(session.voteCounts, counts);
        assert.deepEqual(gameState.timer, timer);
        assert.equal(phaseNow(), 'day');
        env.clock.tick(2000);
        assert.equal(gameState.timer.remaining, timer.remaining - 2, 'the clock went on counting as before');
    });
});

describe('who can get a warning', () => {
    it('a dead player cannot: no controls on the row, and both actions are ignored', () => {
        show(morningWithADeadPlayer());
        assert.equal(rowOf('p5').dataset.alive, 'false');
        assert.equal(controlsOf('p5'), null);
        assert.equal(markerIn(rowOf('p5')), null);
        dispatch({ type: 'WARNING_ADD', payload: 'p5' });
        assert.deepEqual(gameState.warnings, {});
        assert.deepEqual(env.toasts(), []);
        assert.equal(controlsOf('p6') !== null, true, 'the living still have them');
    });

    it('a dead player\'s stored count is simply unused: no marker, no control, and a remove is ignored', () => {
        resumeWith(morningWithADeadPlayer(), { warnings: { p5: 2, p1: 1 } });
        assert.deepEqual(gameState.warnings, { p5: 2, p1: 1 }, 'kept in the state');
        assert.equal(controlsOf('p5'), null);
        assert.equal(markerIn(rowOf('p5')), null);
        dispatch({ type: 'WARNING_REMOVE', payload: 'p5' });
        dispatch({ type: 'WARNING_ADD', payload: 'p5' });
        assert.deepEqual(gameState.warnings, { p5: 2, p1: 1 });
        assert.equal(partsOf('p1').marker.dataset.count, '1');
    });

    it('the day after a death: the dead player is not on the vote list and not a speaker, so they show no marker anywhere', () => {
        resumeWith(dayWithADeadPlayer(), { warnings: { p5: 3 } });
        assert.equal(voteRow('vote-list', 'p5'), undefined);
        assert.deepEqual(allMarkers(), []);
        assert.equal(allControls().some((el) => el.dataset.id === 'p5'), false);
    });

    it('a player who comes back after an Undo shows their count again (it was never lost)', () => {
        resumeWith(night(), { warnings: { p5: 2 } });
        for (const id of ['p5', 'p3', 'p1']) {
            dispatch({ type: 'NIGHT_SELECT', payload: id });
            dispatch({ type: 'NIGHT_CONFIRM' });
        }
        dispatch({ type: 'NIGHT_END' });
        assert.equal(phaseNow(), 'morning');
        assert.equal(rowOf('p5').dataset.alive, 'false', 'the doctor saved p3, so the mafia\'s p5 is dead');
        assert.equal(controlsOf('p5'), null);
        assert.equal(markerIn(rowOf('p5')), null);
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(rowOf('p5').dataset.alive, 'true');
        assert.equal(partsOf('p5').marker.dataset.count, '2');
        assert.deepEqual(gameState.warnings, { p5: 2 });
    });

    it('an id that is not a player, and a payload that is not a text, are ignored', () => {
        show(night());
        for (const payload of ['p9', 'P1', '', '__proto__', 'constructor', undefined, null, 3, {}, ['p1'], true]) {
            dispatch({ type: 'WARNING_ADD', payload });
            dispatch({ type: 'WARNING_REMOVE', payload });
        }
        dispatch({ type: 'WARNING_ADD' });
        assert.deepEqual(gameState.warnings, {});
        assert.deepEqual(env.toasts(), []);
    });

    it('nothing happens with no game: on the welcome and setup screens, and during the reveal', () => {
        dispatch({ type: 'WARNING_ADD', payload: 'p1' });
        dispatch({ type: 'WARNING_REMOVE', payload: 'p1' });
        assert.deepEqual(gameState.warnings, {});
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        dispatch({ type: 'WARNING_ADD', payload: 'p1' });
        assert.deepEqual(gameState.warnings, {});
        dispatch({ type: 'DEAL_GAME' });
        assert.equal(phaseNow(), 'reveal');
        dispatch({ type: 'WARNING_ADD', payload: 'p1' });
        assert.deepEqual(gameState.warnings, {}, 'a game that is only being dealt is not on yet');
        assert.deepEqual(env.toasts(), []);
    });

    it('with a game in the state but not on a game screen (the welcome screen), it is ignored too', () => {
        show(night());
        dispatch({ type: 'NAVIGATE', payload: 'welcome' });
        dispatch({ type: 'WARNING_ADD', payload: 'p1' });
        assert.deepEqual(gameState.warnings, {});
    });

    it('on the last screen there are no buttons and the actions are ignored (the game is over)', () => {
        resumeWith(ended(), { warnings: { p3: 1 } });
        assert.equal(phaseNow(), 'ended');
        assert.equal(allControls().length, 0, 'no buttons');
        dispatch({ type: 'WARNING_ADD', payload: 'p3' });
        dispatch({ type: 'WARNING_REMOVE', payload: 'p3' });
        assert.deepEqual(gameState.warnings, { p3: 1 });
        assert.equal(markerIn(rowOf('p3')).dataset.count, '1', 'the count of a living player is still shown, read-only');
    });

    it('presses right after a role card was hidden are ignored, like the other buttons of the game, and accepted 800 ms later', () => {
        show(night());
        session.cardHiddenAt = app.clock.now;
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        assert.deepEqual(gameState.warnings, {});
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        assert.deepEqual(gameState.warnings, {}, '799 ms: still ignored');
        wait(1);
        dispatch({ type: 'WARNING_ADD', payload: 'p2' });
        assert.deepEqual(gameState.warnings, { p2: 1 }, '800 ms: accepted');
    });
});

describe('the marker next to a living player\'s name', () => {
    it('players panel: the count as repeated warning signs with an accessible text, between the two buttons', () => {
        show(night());
        give('p2');
        give('p2');
        const { marker, slot, remove, add } = partsOf('p2');
        assert.ok(marker);
        assert.equal(marker.textContent, SIGN + SIGN);
        assert.equal(marker.getAttribute('aria-label'), tn('warnings.count', 2));
        assert.equal(marker.getAttribute('aria-label'), '۲ اخطار');
        assert.equal(marker.getAttribute('role'), 'img');
        assert.equal(marker.dataset.count, '2');
        assert.equal(controlsOf('p2').children.indexOf(slot), 1);
        assert.equal(controlsOf('p2').children[0], remove);
        assert.equal(controlsOf('p2').children[2], add);
        for (let i = 0; i < 2; i++) takeBack('p2');
        assert.equal(partsOf('p2').marker, null, 'gone at 0');
    });

    it('the accessible text is singular for one and plural for the rest', () => {
        setLang('en');
        show(night());
        give('p2');
        assert.equal(partsOf('p2').marker.getAttribute('aria-label'), '1 warning');
        give('p2');
        give('p2');
        assert.equal(partsOf('p2').marker.getAttribute('aria-label'), '3 warnings');
        assert.equal(partsOf('p2').marker.textContent, SIGN.repeat(3));
    });

    it('day list: a player with warnings shows the marker with the count next to the name, the others none', () => {
        show(day());
        assert.equal(voteMarker('vote-list', 'p3'), null, 'none before a warning');
        give('p3');
        give('p3');
        const marker = voteMarker('vote-list', 'p3');
        assert.ok(marker);
        assert.equal(marker.textContent, SIGN + SIGN);
        assert.equal(marker.getAttribute('aria-label'), '۲ اخطار');
        const who = voteRow('vote-list', 'p3').children[0];
        assert.equal(who.children[0].textContent, 'P3', 'the name element holds only the name');
        assert.equal(who.children.at(-1), marker, 'the marker is the last child of the name block (the layout places it next to the name)');
        assert.equal(voteMarker('vote-list', 'p4'), null);
        takeBack('p3');
        assert.equal(voteMarker('vote-list', 'p3').dataset.count, '1');
        takeBack('p3');
        assert.equal(voteMarker('vote-list', 'p3'), null);
    });

    it('day list: the vote steppers and the quorum mark keep working with a marker in the row', () => {
        show(day());
        give('p3');
        voteRow('vote-list', 'p3').children[1].children[2].onclick();
        assert.deepEqual(session.voteCounts, { p3: 1 });
        for (let i = 0; i < 3; i++) voteRow('vote-list', 'p3').children[1].children[2].onclick();
        const who = voteRow('vote-list', 'p3').children[0];
        assert.equal(has(who.children[1], 'hidden'), false, 'the quorum mark of 4 votes');
        assert.equal(who.children.at(-1).dataset.count, '1');
    });

    it('second vote list: the defenders show it too', () => {
        show(revote());
        give('p1');
        assert.equal(voteMarker('revote-list', 'p1').dataset.count, '1');
        assert.equal(voteMarker('revote-list', 'p3'), null);
    });

    it('defense list: the defender shows the marker with the count after the name', () => {
        show(defense());
        give('p3');
        give('p3');
        give('p3');
        const marker = defenderMarker('p3');
        assert.ok(marker);
        assert.equal(marker.textContent, SIGN.repeat(3));
        assert.equal(marker.getAttribute('aria-label'), '۳ اخطار');
        assert.equal(defenderMarker('p1'), null);
        const row = byId('defense-list').children.find((li) => li.dataset.id === 'p3');
        assert.equal(row.children[1].textContent, 'P3', 'the name element holds only the name');
        assert.equal(row.children.at(-1), marker);
    });

    it('timer panel: the speaker line shows the marker of the speaker, and it follows the speaker', () => {
        show(day());
        give('p1');
        assert.equal(timerWho('day').children[1].textContent, 'P1');
        assert.equal(timerMarker('day').dataset.count, '1');
        assert.equal(timerMarker('day').getAttribute('aria-label'), '۱ اخطار');
        dispatch({ type: 'TIMER_NEXT' });
        assert.equal(timerWho('day').children[1].textContent, 'P2');
        assert.equal(timerMarker('day'), null, 'the next speaker has none');
        give('p2');
        give('p2');
        assert.equal(timerMarker('day').dataset.count, '2');
        dispatch({ type: 'TIMER_RESTART' });
        assert.equal(timerMarker('day').dataset.count, '2', 'a restart keeps it');
    });

    it('timer panel on the defense screen, and the once-a-second refresh leaves the marker alone', () => {
        show(defense());
        give('p1');
        assert.equal(timerMarker('defense').dataset.count, '1');
        const marker = timerMarker('defense');
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(5000);
        assert.equal(timerMarker('defense'), marker, 'the same element, not rebuilt every second');
        assert.equal(timerWho('defense').children[1].textContent, 'P1');
    });

    it('the speaker\'s name line is not changed by the marker: the debt line is still the third child, the announcement names only the player', () => {
        resumeWith(day(), { settings: { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: true } }, warnings: { p1: 2 } });
        assert.equal(timerWho('day').children[2].textContent, '', 'no debt for the first speaker');
        assert.equal(timerWho('day').children.at(-1), timerMarker('day'));
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(60_000);
        const live = byId('timer-slot-day').children[0].children.at(-1).textContent;
        assert.equal(live, t('timer.live.over', { name: isolate('P1') }));
        assert.equal(live.includes(SIGN), false);
    });

    it('the marker never shows or implies a role or any secret: signs and a count, and no role word near it, with the roles shown or hidden', () => {
        show(day());
        give('p1');
        give('p1');
        give('p3');
        dispatch({ type: 'TOGGLE_ROLES' });
        const markers = allMarkers();
        assert.ok(markers.length >= 4, 'on the panel, the list and the timer');
        for (const marker of markers) {
            assert.match(marker.textContent, /^(\u26A0\uFE0F)+$/, 'only warning signs');
            assert.match(marker.getAttribute('aria-label'), /^[۱۲۳] اخطار$/, 'only the count');
            assert.equal(marker.children.length, 0);
        }
        for (const id of ['vote-list', 'defense-list', 'timer-slot-day']) {
            for (const role of ['mafia', 'godfather', 'doctor', 'detective', 'citizen']) assert.equal(textOf(byId(id)).includes(roleName(role)), false, `${id} ${role}`);
        }
        // the roles panel shows roles, but the controls of a row are only buttons and a count
        for (const control of allControls()) {
            for (const role of ['mafia', 'godfather', 'doctor', 'detective', 'citizen']) assert.equal(textOf(control).includes(roleName(role)), false);
            assert.equal(String(control.getAttribute('aria-label') ?? '').includes(roleName('mafia')), false);
        }
    });

    it('numbers in the labels go through the formatter: Persian digits in Persian, Latin digits in English', () => {
        show(night());
        give('p2');
        give('p2');
        assert.equal(partsOf('p2').marker.getAttribute('aria-label'), fa['warnings.count.other'].replace('{count}', '۲'));
        setLang('en');
        show(night());
        give('p2');
        give('p2');
        assert.equal(partsOf('p2').marker.getAttribute('aria-label'), en['warnings.count.other'].replace('{count}', '2'));
    });
});

describe('Undo and a new game', () => {
    it('Undo of a game action does not change the warnings, however far back it goes', () => {
        show(day());
        give('p2');
        give('p2');
        give('p6');
        dispatch({ type: 'VOTE_CLOSE' });
        assert.equal(phaseNow(), 'dusk');
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(phaseNow(), 'day');
        assert.deepEqual(gameState.warnings, { p2: 2, p6: 1 });
        assert.equal(voteMarker('vote-list', 'p2').dataset.count, '2');
        dispatch({ type: 'UNDO_GAME' });
        assert.notEqual(phaseNow(), 'day');
        assert.deepEqual(gameState.warnings, { p2: 2, p6: 1 }, 'not even back in the night');
        assert.deepEqual(JSON.parse(env.storage.get(SAVE_KEY)).state.warnings, { p2: 2, p6: 1 });
        assert.equal(partsOf('p2').marker.dataset.count, '2');
    });

    it('Undo does not undo a warning: with warnings and one game action, Undo takes back the game action only', () => {
        show(night());
        give('p2');
        dispatch({ type: 'NIGHT_SELECT', payload: 'p5' });
        dispatch({ type: 'NIGHT_CONFIRM' });
        give('p3');
        assert.equal(gameState.game.actions.length, 1);
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(gameState.game.actions.length, 0);
        assert.deepEqual(gameState.warnings, { p2: 1, p3: 1 });
    });

    it('a new game clears them, the saved copy too (the question first; "no" changes nothing)', () => {
        show(day());
        give('p2');
        give('p4');
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'CONFIRM_NEW_GAME' });
        dispatch({ type: 'CLOSE_MODAL', payload: 'confirm-modal' });
        session.pendingConfirmAction = null;
        assert.deepEqual(gameState.warnings, { p2: 1, p4: 1 }, 'no: nothing changes');
        dispatch({ type: 'CONFIRM_NEW_GAME' });
        session.pendingConfirmAction();
        assert.equal(gameState.game, null);
        assert.deepEqual(gameState.warnings, {});
        assert.equal(env.storage.get(SAVE_KEY), undefined);
    });

    it('"new game" at the end of a finished game clears them without a question', () => {
        resumeWith(ended(), { warnings: { p3: 2 } });
        dispatch({ type: 'NEW_GAME_NOW' });
        assert.equal(gameState.game, null);
        assert.deepEqual(gameState.warnings, {});
    });

    it('the next game starts clean: no marker anywhere and the buttons of every player at 0', () => {
        resumeWith(night(), { warnings: { p2: 3 } });
        dispatch({ type: 'CONFIRM_NEW_GAME' });
        session.pendingConfirmAction();
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        dispatch({ type: 'DEAL_GAME' });
        assert.deepEqual(gameState.warnings, {});
        assert.deepEqual(allMarkers(), []);
    });

    it('leaving the reveal (the game is discarded) clears them as well', () => {
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        dispatch({ type: 'DEAL_GAME' });
        gameState.warnings = { p1: 1 };
        dispatch({ type: 'CONFIRM_LEAVE_REVEAL' });
        session.pendingConfirmAction();
        assert.equal(phaseNow(), 'setup');
        assert.deepEqual(gameState.warnings, {});
    });
});

describe('what is saved, and what comes back', () => {
    it('the warnings and the switch are saved with the game, and the save is version 7', () => {
        assert.equal(SAVE_VERSION, 7);
        show(night());
        give('p2');
        give('p2');
        give('p8');
        const record = JSON.parse(env.storage.get(SAVE_KEY));
        assert.equal(record.version, 7);
        assert.deepEqual(record.state.warnings, { p2: 2, p8: 1 });
        assert.equal(record.state.settings.warnings, true);
    });

    it('a reload keeps them: the counts, the markers and the buttons come back', () => {
        show(day());
        give('p3');
        give('p3');
        give('p3');
        give('p6');
        reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.deepEqual(gameState.warnings, { p3: 3, p6: 1 });
        assert.equal(partsOf('p3').marker.dataset.count, '3');
        assert.equal(partsOf('p3').add.disabled, true);
        assert.equal(partsOf('p6').marker.dataset.count, '1');
        assert.equal(voteMarker('vote-list', 'p3').dataset.count, '3');
        assert.equal(partsOf('p4').marker, null);
    });

    it('a version 6 save is rejected (ignored, as an older save always is) and a version 7 one is accepted', () => {
        const game = night();
        const body = { version: 1, phase: 'night', settings: { playersCount: 8 }, reveal: { index: 0 }, game };
        env.storage.set(SAVE_KEY, JSON.stringify({ version: 6, state: body }));
        assert.equal(hasSavedGame(), false);
        assert.equal(loadSavedGame(), null);
        env.storage.set(SAVE_KEY, JSON.stringify({ version: 7, state: body }));
        assert.equal(hasSavedGame(), true);
    });

    it('only the warnings of the players of THIS game and counts 1 to 3 are restored; anything else is dropped', () => {
        const dirty = { p1: 2, p3: 3, p9: 1, p10: 2, ghost: 1, p2: 0, p4: 4, p5: 1.5, p6: '2', p7: -1, p8: null };
        resumeWith(night(), { warnings: dirty });
        assert.deepEqual(gameState.warnings, { p1: 2, p3: 3 });
        assert.deepEqual(JSON.parse(env.storage.get(SAVE_KEY)).state.warnings, { p1: 2, p3: 3 }, 'and the next save holds the clean ones');
    });

    it('a record whose warnings are missing, not an object or all illegal comes back with none', () => {
        for (const warnings of [undefined, null, 7, 'x', [2, 3], true, {}, { p9: 2 }]) {
            resumeWith(night(), { warnings });
            assert.deepEqual(gameState.warnings, {}, String(warnings));
        }
    });

    it('loadSavedGame hands over the restored settings and warnings', () => {
        env.storage.set(SAVE_KEY, JSON.stringify({ version: 7, state: { version: 1, phase: 'night', settings: { playersCount: 8, warnings: false }, reveal: { index: 0 }, game: night(), warnings: { p1: 1, p9: 1 } } }));
        const loaded = loadSavedGame();
        assert.equal(loaded.warningsEnabled, false);
        assert.deepEqual(loaded.warnings, { p1: 1 });
    });

    it('the restored switch defaults a missing or invalid value to on, and keeps a real boolean', () => {
        for (const warnings of [undefined, null, 'false', 'no', 0, 1, {}, []]) {
            resumeWith(night(), { settings: { playersCount: 8, ...(warnings === undefined ? {} : { warnings }) } });
            assert.equal(gameState.settings.warnings, true, String(warnings));
        }
        resumeWith(night(), { settings: { warnings: false } });
        assert.equal(gameState.settings.warnings, false);
        resumeWith(night(), { settings: { warnings: true } });
        assert.equal(gameState.settings.warnings, true);
        resumeWith(night(), { settings: null });
        assert.equal(gameState.settings.warnings, true, 'no settings at all');
    });

    it('the stored warnings of a game saved with the switch off come back, but nothing is drawn', () => {
        resumeWith(night(), { settings: { warnings: false }, warnings: { p2: 2 } });
        assert.deepEqual(gameState.warnings, { p2: 2 });
        assert.equal(allControls().length, 0);
        assert.deepEqual(allMarkers(), []);
    });
});

describe('the switch is off: no control and no marker anywhere in the page', () => {
    const OFF = { warnings: false, timers: { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false } };

    it('players panel: not a button, not a slot, not a marker, on any row', () => {
        resumeWith(night(), { settings: OFF, warnings: { p2: 2 } });
        assert.equal(byId('players-list').children.length, 8);
        for (const row of byId('players-list').children) assert.equal(row.children.some((child) => has(child, 'warn-controls') || has(child, 'warn-marker')), false);
        assert.equal(allControls().length, 0);
        assert.deepEqual(allMarkers(), []);
    });

    it('the day list and the timer panel show no marker for a player who has warnings', () => {
        resumeWith(day(), { settings: OFF, warnings: { p1: 2, p3: 1 } });
        assert.equal(voteMarker('vote-list', 'p3'), null);
        assert.equal(timerMarker('day'), null);
        assert.deepEqual(allMarkers(), []);
    });

    it('the defense list and the second vote show none either', () => {
        resumeWith(defense(), { settings: OFF, warnings: { p1: 2 } });
        assert.equal(defenderMarker('p1'), null);
        assert.equal(timerMarker('defense'), null);
        resumeWith(revote(), { settings: OFF, warnings: { p1: 2 } });
        assert.equal(voteMarker('revote-list', 'p1'), null);
    });

    it('the actions are ignored while it is off, and the stored warnings are left as they were', () => {
        resumeWith(night(), { settings: OFF, warnings: { p2: 2 } });
        dispatch({ type: 'WARNING_ADD', payload: 'p3' });
        dispatch({ type: 'WARNING_REMOVE', payload: 'p2' });
        assert.deepEqual(gameState.warnings, { p2: 2 });
        assert.deepEqual(env.toasts(), []);
    });

    it('with the switch ON the same record shows them (so the check above is not an empty page)', () => {
        resumeWith(day(), { settings: { ...OFF, warnings: true }, warnings: { p1: 2, p3: 1 } });
        assert.ok(voteMarker('vote-list', 'p3'));
        assert.ok(timerMarker('day'));
        assert.equal(allControls().length > 0, true);
    });

    it('a game dealt from the form with the switch off has none, end to end', () => {
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        byId('setup-warnings').checked = false;
        dispatch({ type: 'SET_WARNINGS_ENABLED' });
        dispatch({ type: 'DEAL_GAME' });
        for (let i = 0; i < 8; i++) {
            dispatch({ type: 'REVEAL_SHOW' });
            wait(HAND_OFF_GUARD_MS);
            dispatch({ type: 'REVEAL_HIDE' });
            wait(HAND_OFF_GUARD_MS);
        }
        assert.equal(phaseNow(), 'night');
        assert.equal(gameState.settings.warnings, false);
        assert.equal(allControls().length, 0);
        dispatch({ type: 'WARNING_ADD', payload: 'p1' });
        assert.deepEqual(gameState.warnings, {});
    });
});

describe('the page keeps its other parts', () => {
    it('the players panel rows keep name, role and status in the order they had, with the controls last', () => {
        show(night());
        dispatch({ type: 'TOGGLE_ROLES' });
        const row = rowOf('p1');
        assert.deepEqual(row.children.map((child) => child.classList.contains('player-name') ? 'name' : child.classList.contains('player-role') ? 'role' : child.classList.contains('player-status') ? 'status' : 'controls'), ['name', 'role', 'status', 'controls']);
        dispatch({ type: 'TOGGLE_ROLES' });
        assert.deepEqual(rowOf('p1').children.map((child) => child.className.split(' ')[0]), ['player-name', 'player-status', 'warn-controls']);
    });

    it('showing and hiding the roles keeps the warnings (a redraw does not lose them)', () => {
        show(night());
        give('p2');
        dispatch({ type: 'TOGGLE_ROLES' });
        assert.equal(partsOf('p2').marker.dataset.count, '1');
        dispatch({ type: 'TOGGLE_ROLES' });
        assert.equal(partsOf('p2').marker.dataset.count, '1');
    });

    it('leaving the game empties the chrome, and coming back to the same game draws its rows again (nothing stale is skipped)', () => {
        show(night());
        give('p2');
        dispatch({ type: 'NAVIGATE', payload: 'welcome' });
        assert.equal(byId('players-list').children.length, 0);
        // the same game again (the save as a reload of it would find it: the engine's own phase)
        env.storage.set(SAVE_KEY, app.record(gameState.game));
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(phaseNow(), 'night');
        assert.equal(byId('players-list').children.length, 8);
        assert.equal(partsOf('p2').marker, null, 'that save held no warnings');
    });
});
