/**
 * Per-player warnings (step T3), in a real Chromium at 360x740 against the PRODUCTION build, in Persian and English.
 *
 *  - the players panel: each living player has a take-back and a give button (44 px, 16 px apart, not alike, names with the
 *    player's name), the count as warning signs with a text for screen readers, a toast for each change, the cap at 3
 *    (give disabled), take-back disabled at 0, no control for a dead player;
 *  - the marker next to the name on the day list, the defense list and the timer panel's speaker line, never with a role
 *    or any secret near it;
 *  - a reload keeps the warnings, Undo of a game action does not change them, a new game clears them;
 *  - the setup switch is on by default with its own (i) help; with it off no control and no marker is in the page;
 *  - a 24-letter name with 3 warnings fits the phone on every game screen, and the marker and the buttons can be read in
 *    all eight themes.
 * The day, the defense and the long names are reached through a saved game (helpers/layoutRun.mjs); the buttons, the
 * reload, Undo and the new game are pressed for real.
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { getState } from '../../js/game/engine.js';
import { getModeratorView } from '../../js/game/view.js';
import { startApp } from './helpers/app.mjs';
import { assertReadable } from './helpers/contrast.mjs';
import { LANGS, ROLE_IDS, THEMES, assertFitsPhone, assertTouchTargets, chooseTarget, digits, goSetup, makeNames, offeredIds, roleName, savedState, say, screenNow, startGame, withGame } from './helpers/game.mjs';
import { botGame, resumeOn } from './helpers/layoutRun.mjs';
import { plain } from './helpers/timers.mjs';

let app;
let browser;
let baseUrl;

before(async () => {
    app = await startApp();
    ({ browser, baseUrl } = app);
});
after(async () => {
    await app?.stop();
});

const game = (fn, options) => withGame(browser, baseUrl, fn, options);
const SIGN = '\u26A0\uFE0F';
const MAX = 3;

// ---- what the page says, as the catalogs say it
const countText = (lang, n) => say(lang, n === 1 ? 'warnings.count.one' : 'warnings.count.other', { count: digits(n, lang) });
const toastText = (lang, kind, name, n) => say(lang, `warnings.toast.${kind}`, { name: `\u2068${name}\u2069`, count: digits(n, lang), max: digits(MAX, lang) });

// ---- the page
const row = (id) => `#players-list li[data-id="${id}"]`;
const addButton = (id) => `${row(id)} .warn-add`;
const removeButton = (id) => `${row(id)} .warn-remove`;
const give = (page, id) => page.click(addButton(id));
const takeBack = (page, id) => page.click(removeButton(id));

/** The marker found by `selector` (its signs, its accessible text and its count), or null when there is none. */
const marker = (page, selector) =>
    page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return el ? { signs: el.textContent, label: el.getAttribute('aria-label'), count: el.dataset.count, role: el.getAttribute('role') } : null;
    }, selector);
const panelMarker = (page, id) => marker(page, `${row(id)} .warn-marker`);
const voteMarker = (page, id) => marker(page, `#vote-list li[data-id="${id}"] .warn-marker`);
const defenseMarker = (page, id) => marker(page, `#defense-list li[data-id="${id}"] .warn-marker`);
const timerMarker = (page) => marker(page, '#timer-panel .warn-marker');
const warningParts = (page) => page.evaluate(() => document.querySelectorAll('.warn-controls, .warn-btn, .warn-slot, .warn-marker').length);
const buttonState = (page, id) =>
    page.evaluate(
        (sel) => {
            const [remove, add] = ['.warn-remove', '.warn-add'].map((cls) => document.querySelector(`${sel} ${cls}`));
            return { remove: { disabled: remove.disabled, label: remove.getAttribute('aria-label') }, add: { disabled: add.disabled, label: add.getAttribute('aria-label') } };
        },
        row(id)
    );
const lastToast = (page) => page.locator('#toast-container .toast').last().textContent();
const saved = async (page) => (await savedState(page)).warnings;

/** A saved game of the bot (seed 8) in `phase`: the game, its living players and their names. */
function snapshotOf(phase, lang, count = 8) {
    const snapshot = botGame(count, lang, count === 20 ? 20 : 8).find((s) => s.phase === phase);
    assert.ok(snapshot, `the bot reached ${phase}`);
    const names = makeNames(count, lang);
    const state = getState(snapshot.game);
    return {
        snapshot,
        state,
        alive: state.players.filter((p) => p.alive).map((p) => p.id),
        dead: state.players.filter((p) => !p.alive).map((p) => p.id),
        nameOf: (id) => names[Number(id.slice(1)) - 1]
    };
}

for (const lang of LANGS) {
    describe(`the setup switch (${lang})`, () => {
        it('is on by default, has its own (i) help and the same name as the catalog says', async () => {
            await game(
                async (page) => {
                    await goSetup(page);
                    assert.equal(await page.isChecked('#setup-warnings'), true, 'on by default');
                    assert.equal(plain(await page.textContent('#lbl-warnings')), say(lang, 'setup.warnings.label'));
                    assert.equal(await page.getAttribute('#btn-info-warnings', 'aria-haspopup'), 'dialog');
                    await page.click('#btn-info-warnings');
                    await page.waitForSelector('#info-modal:not(.hidden)');
                    assert.equal(await page.textContent('#info-modal-title'), say(lang, 'info.warnings.title'));
                    assert.equal(await page.textContent('#info-modal-desc'), say(lang, 'info.warnings.text'));
                    await assertFitsPhone(page, `${lang} the help text`);
                    await page.click('#btn-info-modal-close');
                    await page.waitForSelector('#info-modal.hidden', { state: 'attached' });
                    await assertFitsPhone(page, `${lang} the setup form with the switch`);
                    await assertTouchTargets(page, `${lang} the setup form with the switch`);
                },
                { lang }
            );
        });
    });

    describe(`the players panel (${lang})`, () => {
        it('give and take back work from the panel: the signs, the accessible text and a toast follow each press', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8);
                    const names = makeNames(8, lang);
                    for (let id = 1; id <= 8; id++) assert.ok(await page.isVisible(addButton(`p${id}`)), `p${id} has the buttons`);
                    const initial = await buttonState(page, 'p3');
                    assert.equal(initial.remove.disabled, true, 'nothing to take back at 0');
                    assert.equal(initial.add.disabled, false);
                    assert.equal(plain(initial.add.label), say(lang, 'warnings.add.aria', { name: names[2] }));
                    assert.equal(plain(initial.remove.label), say(lang, 'warnings.remove.aria', { name: names[2] }));
                    assert.ok(plain(initial.add.label).includes(names[2]) && plain(initial.remove.label).includes(names[2]), 'both names include the player');
                    assert.equal(await panelMarker(page, 'p3'), null, 'no marker without a warning');

                    await give(page, 'p3');
                    assert.deepEqual(await panelMarker(page, 'p3'), { signs: SIGN, label: countText(lang, 1), count: '1', role: 'img' });
                    assert.equal(plain(await lastToast(page)), plain(toastText(lang, 'added', names[2], 1)));
                    await give(page, 'p3');
                    assert.deepEqual(await panelMarker(page, 'p3'), { signs: SIGN + SIGN, label: countText(lang, 2), count: '2', role: 'img' });
                    assert.equal(plain(await lastToast(page)), plain(toastText(lang, 'added', names[2], 2)));
                    assert.equal((await buttonState(page, 'p3')).remove.disabled, false);
                    assert.equal(await panelMarker(page, 'p4'), null, 'only the player who got them');
                    assert.deepEqual(await saved(page), { p3: 2 });

                    await takeBack(page, 'p3');
                    assert.equal((await panelMarker(page, 'p3')).count, '1');
                    assert.equal(plain(await lastToast(page)), plain(toastText(lang, 'removed', names[2], 1)));
                    await takeBack(page, 'p3');
                    assert.equal(await panelMarker(page, 'p3'), null, 'gone at 0');
                    assert.equal((await buttonState(page, 'p3')).remove.disabled, true);
                    assert.deepEqual(await saved(page), {}, 'no entry of 0 is stored');
                    assert.equal(await page.getAttribute('#toast-container', 'aria-live'), 'polite');
                },
                { lang }
            );
        });

        it('the cap is 3: give is disabled there, take back is disabled at 0, and a press that cannot act changes nothing', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8);
                    for (let i = 0; i < MAX; i++) await give(page, 'p2');
                    assert.equal((await panelMarker(page, 'p2')).signs, SIGN.repeat(3));
                    assert.equal((await panelMarker(page, 'p2')).label, countText(lang, 3));
                    const state = await buttonState(page, 'p2');
                    assert.equal(state.add.disabled, true, 'give is disabled at the maximum');
                    assert.equal(state.remove.disabled, false);
                    assert.equal(await page.isEnabled(addButton('p2')), false);
                    // the page's own click on a disabled button does nothing (and so does a dispatch of the action itself)
                    await page.evaluate(() => document.querySelector('#players-list li[data-id="p2"] .warn-add').click());
                    await page.evaluate(async () => (await import('/js/core/dispatch.js')).dispatch({ type: 'WARNING_ADD', payload: 'p2' }));
                    assert.equal((await panelMarker(page, 'p2')).count, '3');
                    assert.deepEqual(await saved(page), { p2: 3 });
                    // the other players still have both buttons in their usual state
                    assert.deepEqual((await buttonState(page, 'p5')).add.disabled, false);
                    await takeBack(page, 'p2');
                    assert.equal((await buttonState(page, 'p2')).add.disabled, false, 'one fewer: give is back');
                },
                { lang }
            );
        });

        it('the two buttons are at least 44 px, at least 16 px apart, and do not look alike', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8);
                    for (const warnings of [0, 2]) {
                        for (let i = 0; i < warnings; i++) await give(page, 'p1');
                        const found = await page.evaluate((sel) => {
                            const [remove, add] = ['.warn-remove', '.warn-add'].map((cls) => document.querySelector(`${sel} ${cls}`));
                            const [r, a] = [remove, add].map((el) => el.getBoundingClientRect());
                            const [rs, as] = [remove, add].map((el) => getComputedStyle(el));
                            return {
                                remove: { w: r.width, h: r.height },
                                add: { w: a.width, h: a.height },
                                gap: Math.max(a.left - r.right, r.left - a.right),
                                remove_style: { border: rs.borderStyle, text: remove.textContent },
                                add_style: { border: as.borderStyle, text: add.textContent }
                            };
                        }, row('p1'));
                        const where = `${lang} with ${warnings} warnings`;
                        for (const key of ['remove', 'add']) {
                            assert.ok(found[key].w >= 44 && found[key].h >= 44, `${where}: ${key} is ${found[key].w}x${found[key].h}`);
                        }
                        assert.ok(found.gap >= 16, `${where}: the buttons are ${found.gap}px apart`);
                        assert.notEqual(found.remove_style.text, found.add_style.text, `${where}: not the same picture`);
                        assert.notEqual(found.remove_style.border, found.add_style.border, `${where}: not the same outline`);
                        await assertFitsPhone(page, where);
                        await assertTouchTargets(page, where);
                    }
                },
                { lang }
            );
        });

        it('a reload keeps the warnings: the counts, the markers and the buttons come back', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8);
                    await give(page, 'p3');
                    await give(page, 'p3');
                    for (let i = 0; i < MAX; i++) await give(page, 'p6');
                    await page.reload();
                    await page.waitForSelector('#screen-welcome:not(.hidden)');
                    await page.click('#btn-resume-game');
                    await page.waitForSelector('#screen-night:not(.hidden)');
                    assert.equal((await panelMarker(page, 'p3')).label, countText(lang, 2));
                    assert.equal((await panelMarker(page, 'p6')).label, countText(lang, 3));
                    assert.equal((await buttonState(page, 'p6')).add.disabled, true);
                    assert.equal(await panelMarker(page, 'p1'), null);
                    assert.deepEqual(await saved(page), { p3: 2, p6: 3 });
                },
                { lang }
            );
        });

        it('Undo of a game action does not change them', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8);
                    await give(page, 'p4');
                    await give(page, 'p4');
                    await give(page, 'p7');
                    await chooseTarget(page, (await offeredIds(page))[0]);
                    assert.equal((await savedState(page)).game.actions.length, 1);
                    await page.click('#btn-undo');
                    await page.waitForFunction(() => document.getElementById('btn-undo').disabled);
                    assert.equal((await savedState(page)).game.actions.length, 0, 'the night step was undone');
                    assert.deepEqual(await saved(page), { p4: 2, p7: 1 });
                    assert.equal((await panelMarker(page, 'p4')).count, '2');
                    assert.equal((await panelMarker(page, 'p7')).count, '1');
                },
                { lang }
            );
        });

        it('a new game clears them, and the next game starts with none', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8);
                    await give(page, 'p2');
                    await give(page, 'p5');
                    await page.click('#btn-new-game');
                    await page.waitForSelector('#confirm-modal:not(.hidden)');
                    await page.click('#btn-confirm-yes');
                    await page.waitForSelector('#screen-welcome:not(.hidden)');
                    assert.equal(await page.evaluate((key) => localStorage.getItem(key), 'mafia_full_state_master'), null, 'the save is gone with them');
                    await startGame(page, lang, 8);
                    assert.equal(await page.locator('.warn-marker').count(), 0);
                    assert.deepEqual(await saved(page), {});
                    assert.equal((await buttonState(page, 'p2')).remove.disabled, true);
                    // and the form is back to its defaults: the switch is on again
                    await page.click('#btn-new-game');
                    await page.waitForSelector('#confirm-modal:not(.hidden)');
                    await page.click('#btn-confirm-yes');
                    await page.waitForSelector('#screen-welcome:not(.hidden)');
                    await goSetup(page);
                    assert.equal(await page.isChecked('#setup-warnings'), true);
                },
                { lang }
            );
        });

        it('a dead player has no controls and no marker, and the living still have theirs', async () => {
            await game(
                async (page) => {
                    const { snapshot, dead, alive } = snapshotOf('day', lang);
                    assert.ok(dead.length > 0, 'the bot killed someone before the first day');
                    await resumeOn(page, snapshot.game, {}, undefined, undefined, { [dead[0]]: 2, [alive[0]]: 1 });
                    assert.equal(await page.getAttribute(row(dead[0]), 'data-alive'), 'false');
                    assert.equal(await page.locator(`${row(dead[0])} .warn-controls, ${row(dead[0])} .warn-marker`).count(), 0);
                    assert.equal(await page.locator(`${row(alive[0])} .warn-btn`).count(), 2);
                    assert.equal((await panelMarker(page, alive[0])).count, '1');
                    assert.equal(await page.locator('#vote-list .warn-marker').count(), 1, 'only the living player is marked on the list');
                },
                { lang }
            );
        });
    });

    describe(`the marker next to a name (${lang})`, () => {
        it('day list and timer panel: a player with warnings is marked next to the name, the others are not', async () => {
            await game(
                async (page) => {
                    const { snapshot, alive, nameOf } = snapshotOf('day', lang);
                    await resumeOn(page, snapshot.game);
                    const [speaker, other] = alive;
                    assert.equal(await voteMarker(page, speaker), null);
                    assert.equal(await timerMarker(page), null);
                    await give(page, speaker);
                    await give(page, speaker);
                    assert.deepEqual(await voteMarker(page, speaker), { signs: SIGN + SIGN, label: countText(lang, 2), count: '2', role: 'img' }, 'the day list');
                    assert.deepEqual(await timerMarker(page), { signs: SIGN + SIGN, label: countText(lang, 2), count: '2', role: 'img' }, 'the speaker line of the timer');
                    assert.equal(await page.textContent('#timer-panel .timer-name'), nameOf(speaker), 'the speaker is the marked player');
                    assert.equal(await voteMarker(page, other), null);
                    // the marker sits next to the name: same line, right after it
                    const placed = await page.evaluate(
                        ([listRow, timerPanel]) => {
                            const near = (name, mark) => {
                                const [n, m] = [name, mark].map((el) => el.getBoundingClientRect());
                                const sameLine = Math.abs(n.top + n.height / 2 - (m.top + m.height / 2)) < Math.max(n.height, m.height);
                                return { sameLine, gap: Math.max(m.left - n.right, n.left - m.right) };
                            };
                            return [
                                near(document.querySelector(`${listRow} .vote-name`), document.querySelector(`${listRow} .warn-marker`)),
                                near(document.querySelector(`${timerPanel} .timer-name`), document.querySelector(`${timerPanel} .warn-marker`))
                            ];
                        },
                        [`#vote-list li[data-id="${speaker}"]`, '#timer-panel']
                    );
                    for (const [i, found] of placed.entries()) {
                        assert.equal(found.sameLine, true, `${i === 0 ? 'day list' : 'timer'}: the marker is on the line of the name`);
                        assert.ok(found.gap >= 0 && found.gap < 40, `${i === 0 ? 'day list' : 'timer'}: the marker is right next to the name (${found.gap}px)`);
                    }
                    // the next speaker has none
                    await page.click('#btn-timer-next');
                    assert.equal(await timerMarker(page), null);
                    assert.equal(await page.textContent('#timer-panel .timer-name'), nameOf(other));
                    await takeBack(page, speaker);
                    assert.equal((await voteMarker(page, speaker)).count, '1');
                    await takeBack(page, speaker);
                    assert.equal(await voteMarker(page, speaker), null);
                    await assertFitsPhone(page, `${lang} day with a marker`);
                },
                { lang }
            );
        });

        it('defense list and timer panel: the defender with warnings is marked next to the name', async () => {
            await game(
                async (page) => {
                    const { snapshot, state, nameOf } = snapshotOf('defense', lang);
                    await resumeOn(page, snapshot.game);
                    const defenders = getModeratorView(state).defenderIds;
                    assert.ok(defenders.length >= 2, 'a defense with several defenders');
                    for (let i = 0; i < MAX; i++) await give(page, defenders[0]);
                    assert.deepEqual(await defenseMarker(page, defenders[0]), { signs: SIGN.repeat(3), label: countText(lang, 3), count: '3', role: 'img' });
                    assert.equal(await defenseMarker(page, defenders[1]), null);
                    assert.equal((await timerMarker(page)).count, '3', 'the first defender is the first speaker');
                    assert.equal(await page.textContent('#timer-panel .timer-name'), nameOf(defenders[0]));
                    assert.equal(await page.textContent(`#defense-list li[data-id="${defenders[0]}"] .defender-name`), nameOf(defenders[0]), 'the name element holds only the name');
                    await assertFitsPhone(page, `${lang} defense with a marker`);
                    await assertTouchTargets(page, `${lang} defense with a marker`);
                },
                { lang }
            );
        });

        it('the second vote list shows it too', async () => {
            await game(
                async (page) => {
                    const { snapshot, state } = snapshotOf('revote', lang);
                    const [first] = getModeratorView(state).vote.candidateIds;
                    await resumeOn(page, snapshot.game, {}, undefined, undefined, { [first]: 2 });
                    assert.equal((await marker(page, `#revote-list li[data-id="${first}"] .warn-marker`)).label, countText(lang, 2));
                    assert.equal(await page.locator('#revote-list .warn-marker').count(), 1);
                },
                { lang }
            );
        });

        it('never a role or a secret near the marker: signs and a count only, with the roles hidden or shown', async () => {
            await game(
                async (page) => {
                    const { snapshot, alive } = snapshotOf('day', lang);
                    await resumeOn(page, snapshot.game);
                    await give(page, alive[0]);
                    await give(page, alive[0]);
                    await give(page, alive[1]);
                    const roleWords = ROLE_IDS.map((role) => roleName(lang, role));
                    const surroundings = () =>
                        page.evaluate(() => ({
                            lists: ['#vote-list', '#timer-panel'].map((sel) => document.querySelector(sel).textContent),
                            labels: [...document.querySelectorAll('.warn-btn, .warn-marker')].map((el) => el.getAttribute('aria-label') ?? ''),
                            markers: [...document.querySelectorAll('.warn-marker')].map((el) => ({ signs: el.textContent, label: el.getAttribute('aria-label'), children: el.children.length })),
                            controls: [...document.querySelectorAll('.warn-controls')].map((el) => el.textContent)
                        }));
                    for (const stage of ['hidden', 'shown']) {
                        if (stage === 'shown') await page.click('#btn-roles-toggle');
                        const found = await surroundings();
                        assert.ok(found.markers.length >= 4, `${stage}: markers on the panel, the list and the timer`);
                        for (const m of found.markers) {
                            assert.match(m.signs, /^(\u26A0\uFE0F)+$/u, `${stage}: only warning signs`);
                            assert.ok([countText(lang, 1), countText(lang, 2)].includes(m.label), `${stage}: only the count: ${m.label}`);
                            assert.equal(m.children, 0);
                        }
                        for (const word of roleWords) {
                            for (const text of [...found.lists, ...found.labels, ...found.controls]) assert.ok(!plain(text).includes(word), `${stage}: "${word}" is near a warning`);
                        }
                    }
                },
                { lang }
            );
        });
    });

    describe(`the switch is off (${lang})`, () => {
        it('a game dealt with it off has no control and no marker anywhere, on any screen', async () => {
            await game(
                async (page) => {
                    await startGame(page, lang, 8, { warnings: false });
                    assert.equal(await warningParts(page), 0, 'the first night');
                    assert.equal((await savedState(page)).settings.warnings, false, 'saved with the game');
                    assert.equal(await page.locator('#players-list li').count(), 8);
                    // a reload keeps it off
                    await page.reload();
                    await page.waitForSelector('#screen-welcome:not(.hidden)');
                    await page.click('#btn-resume-game');
                    await page.waitForSelector('#screen-night:not(.hidden)');
                    assert.equal(await warningParts(page), 0, 'after a reload');
                    // and the form is back to on for the next game
                    await page.click('#btn-new-game');
                    await page.waitForSelector('#confirm-modal:not(.hidden)');
                    await page.click('#btn-confirm-yes');
                    await page.waitForSelector('#screen-welcome:not(.hidden)');
                    await goSetup(page);
                    assert.equal(await page.isChecked('#setup-warnings'), true);
                },
                { lang }
            );
        });

        it('warnings stored with a game that has the switch off are not drawn on the day list, the defense list or the timer', async () => {
            await game(
                async (page) => {
                    const day = snapshotOf('day', lang);
                    await resumeOn(page, day.snapshot.game, { warnings: false }, undefined, undefined, { [day.alive[0]]: 3, [day.alive[1]]: 1 });
                    assert.equal(await screenNow(page), 'day');
                    assert.equal(await warningParts(page), 0, 'the day screen');
                    assert.ok(await page.isVisible('#timer-panel'), 'the timer is there, without a marker');
                    const defense = snapshotOf('defense', lang);
                    await resumeOn(page, defense.snapshot.game, { warnings: false }, undefined, undefined, { [getModeratorView(defense.state).defenderIds[0]]: 2 });
                    assert.equal(await screenNow(page), 'defense');
                    assert.equal(await warningParts(page), 0, 'the defense screen');
                    // the same record with the switch on does show them (so the checks above look at a real page)
                    await resumeOn(page, defense.snapshot.game, { warnings: true }, undefined, undefined, { [getModeratorView(defense.state).defenderIds[0]]: 2 });
                    assert.ok((await warningParts(page)) > 0);
                },
                { lang }
            );
        });
    });

    describe(`a long name with 3 warnings on the phone (${lang})`, () => {
        /** 24-letter names, all different: a name with no break point at all, and one with spaces (a long one that wraps). */
        const longNames = (count) =>
            Array.from({ length: count }, (_, i) => {
                if (lang === 'fa') return i % 2 === 0 ? 'ش'.repeat(23) + 'ابتثجحخدذرزسشصضطظعغفقکلمنو'[i] : `محمدعلی اسکندری نژاد ${i}`;
                return i % 2 === 0 ? 'W'.repeat(23) + 'ABCDEFGHIJKLMNOPQRST'[i] : `Maximilian Alexandrina ${i}`;
            });
        const rename = (gameRecord, names) => ({ ...gameRecord, setup: { ...gameRecord.setup, players: gameRecord.setup.players.map((p, i) => ({ ...p, name: names[i] })) } });

        for (const phase of ['night', 'day', 'defense', 'revote']) {
            it(`${phase}: nothing sticks out sideways, every control is a finger-sized target, and every marker is in view`, async () => {
                await game(
                    async (page) => {
                        const { snapshot, state } = snapshotOf(phase, lang);
                        const names = longNames(8);
                        assert.ok(names.every((name) => [...name].length <= 24));
                        const everyone = Object.fromEntries(state.players.map((p) => [p.id, MAX]));
                        await resumeOn(page, rename(snapshot.game, names), {}, undefined, undefined, everyone);
                        assert.equal(await screenNow(page), phase);
                        const living = state.players.filter((p) => p.alive).length;
                        await assertFitsPhone(page, `${lang} ${phase}, long names`);
                        await assertTouchTargets(page, `${lang} ${phase}, long names`);
                        assert.equal(await page.locator('#players-list .warn-marker').count(), living, 'every living player has the 3 warnings on the panel');
                        assert.equal((await panelMarker(page, state.players.find((p) => p.alive).id)).count, '3');
                        if (phase === 'day') {
                            assert.equal(await page.locator('#vote-list .warn-marker').count(), living);
                            assert.ok(await page.isVisible('#timer-panel .warn-marker'));
                        }
                        if (phase === 'defense') {
                            const defenders = getModeratorView(state).defenderIds;
                            assert.equal(await page.locator('#defense-list .warn-marker').count(), defenders.length);
                            assert.ok(await page.isVisible('#timer-panel .warn-marker'));
                        }
                        if (phase === 'revote') assert.equal(await page.locator('#revote-list .warn-marker').count(), getModeratorView(state).vote.candidateIds.length);
                        // with the roles shown the rows are wider still
                        await page.click('#btn-roles-toggle');
                        await assertFitsPhone(page, `${lang} ${phase}, long names, roles shown`);
                        await assertTouchTargets(page, `${lang} ${phase}, long names, roles shown`);
                    },
                    { lang }
                );
            });
        }

        it('the long names are not cut: the full name is in the page for every marked player', async () => {
            await game(
                async (page) => {
                    const { snapshot, state } = snapshotOf('day', lang);
                    const names = longNames(8);
                    await resumeOn(page, rename(snapshot.game, names), {}, undefined, undefined, Object.fromEntries(state.players.map((p) => [p.id, MAX])));
                    const shownNames = await page.locator('#vote-list .vote-name').allTextContents();
                    const expected = state.players.filter((p) => p.alive).map((p) => names[Number(p.id.slice(1)) - 1]);
                    assert.deepEqual(shownNames, expected);
                },
                { lang }
            );
        });
    });
}

describe('the marker and the buttons can be read in all eight themes', () => {
    for (const lang of LANGS) {
        for (const theme of THEMES) {
            it(`${theme} / ${lang}`, async () => {
                await game(
                    async (page) => {
                        const { snapshot, alive } = snapshotOf('day', lang);
                        await resumeOn(page, snapshot.game, {}, undefined, undefined, { [alive[0]]: 3, [alive[1]]: 1 });
                        assert.equal(await page.getAttribute('body', 'data-theme'), theme);
                        await assertReadable(page, ['.warn-marker', '.warn-add', '.warn-remove', '.player-name'], `${theme}/${lang}`, { min: 5.5 });
                        await assertFitsPhone(page, `${theme}/${lang}`);
                        await assertTouchTargets(page, `${theme}/${lang}`);
                    },
                    { lang, theme }
                );
            });
        }
    }
});
