/**
 * The speaking timer of the day screen, in a real Chromium at 360x740 against the PRODUCTION build, in Persian and
 * English. The page's clock is Playwright's fake clock, paused once the screen is up (helpers/timers.mjs): "5 seconds"
 * is `page.clock.runFor(5000)` and nothing waits. The game comes from a saved snapshot of the engine's bot (the first
 * day of the 8-player game has p2 dead, so a dead player really sits between two speakers), resumed the way a reload
 * does; the real way through the buttons (form, cards, night, vote) is in timers-defense.test.mjs.
 *
 *  - the first living speaker with the full minute; start, 5 s, pause, 10 s; next; a dead player skipped; everyone has spoken;
 *  - time is up: the "Time is up" text, one polite announcement, the game still on the day screen and voting still works;
 *  - the danger look in the last 10 seconds; a reload keeps speaker and seconds and comes back PAUSED; hiding the page pauses;
 *  - the panel does not push the vote off a 20-player day, every button is a finger-sized target, and its text can be read
 *    in all eight themes in every state.
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { getState } from '../../js/game/engine.js';
import { startApp } from './helpers/app.mjs';
import { assertReadable } from './helpers/contrast.mjs';
import { THEMES, assertFitsPhone, assertTouchTargets, makeNames, pageGoesAway, savedActions, screenNow, withGame } from './helpers/game.mjs';
import { botGame, resumeOn } from './helpers/layoutRun.mjs';
import { NEXT, RESTART, TOGGLE, clockIn, holdClock, intervalArmed, panelsInPage, plain, press, readTimer, savedTimer, say } from './helpers/timers.mjs';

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
// These tests are about the timer of step T1 (it stops at 0), so overtime debt is off; overtime debt is in timers-debt.test.mjs.
const TIMERS = { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false } };

/** The first day of the 8-player bot game, with the names the page will show, who is alive, in player order. */
function firstDay(lang, count = 8) {
    const snapshot = botGame(count, lang, count === 20 ? 20 : 8).find((s) => s.phase === 'day');
    const names = makeNames(count, lang);
    const alive = getState(snapshot.game).players.filter((p) => p.alive);
    return { snapshot, names, alive, aliveNames: alive.map((p) => names[Number(p.id.slice(1)) - 1]) };
}

const speaker = (lang, n, total) => say(lang, 'timer.speaker', { n: clockIn(lang, String(n)), total: clockIn(lang, String(total)) });

for (const lang of ['fa', 'en']) {
    describe(`the day timer (${lang})`, () => {
        it('shows the first living speaker with the full minute, counts, pauses, goes on to the next living speaker and ends with everyone has spoken', async () => {
            const { snapshot, alive, aliveNames } = firstDay(lang);
            assert.deepEqual(alive.map((p) => p.id), ['p1', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], 'p2 is dead in this game');
            await game(async (page) => {
                await resumeOn(page, snapshot.game, TIMERS);
                await holdClock(page);
                assert.equal(await screenNow(page), 'day');

                let panel = await readTimer(page);
                assert.equal(panel.name, aliveNames[0]);
                assert.equal(panel.count, speaker(lang, 1, 7));
                assert.equal(panel.clock, clockIn(lang, '01:00'));
                assert.equal(panel.toggle, say(lang, 'timer.start'));
                assert.equal(panel.next, say(lang, 'timer.next'));
                assert.equal(panel.restart, say(lang, 'timer.restart'));
                assert.equal(await intervalArmed(page), false, 'nothing runs before start');

                await press(page, TOGGLE);
                assert.equal(await intervalArmed(page), true);
                await page.clock.runFor(5000);
                panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '00:55'));
                assert.equal(panel.toggle, say(lang, 'timer.pause'));

                await press(page, TOGGLE);
                panel = await readTimer(page);
                assert.equal(panel.toggle, say(lang, 'timer.resume'));
                assert.equal(await intervalArmed(page), false, 'paused: no interval');
                await page.clock.runFor(10_000);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '00:55'), 'paused: ten seconds change nothing');

                await press(page, TOGGLE);
                await page.clock.runFor(2000);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '00:53'), 'resumed where it was');
                await press(page, TOGGLE);

                // next: the next LIVING speaker with the full time again, not running
                const visited = [aliveNames[0]];
                for (let i = 1; i < aliveNames.length; i++) {
                    await press(page, NEXT);
                    panel = await readTimer(page);
                    visited.push(panel.name);
                    assert.equal(panel.count, speaker(lang, i + 1, 7));
                    assert.equal(panel.clock, clockIn(lang, '01:00'), 'the full time, not what was left');
                    assert.equal(panel.toggle, say(lang, 'timer.start'), 'the moderator starts each speaker');
                    assert.equal(await intervalArmed(page), false, 'next stops the timer');
                }
                assert.deepEqual(visited, aliveNames, 'every living player once, in player order');
                assert.ok(!visited.includes(makeNames(8, lang)[1]), 'the dead player never speaks');

                await press(page, NEXT);
                panel = await readTimer(page);
                assert.equal(panel.status, say(lang, 'timer.allDone'));
                assert.deepEqual(panel.available, [false, false, false], 'nothing is left to start, skip or restart');
                assert.equal(await intervalArmed(page), false);
                assert.equal(await screenNow(page), 'day', 'the game is still on the day screen');
            }, { lang });
        });

        it('at 0 it says time is up, announces it once, stays on the day screen, and the vote still works', async () => {
            const { snapshot, aliveNames } = firstDay(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, TIMERS);
                await holdClock(page);
                const actionsBefore = (await savedActions(page)).length;
                await press(page, TOGGLE);

                await page.clock.runFor(49_000);
                assert.ok(!(await readTimer(page)).classes.includes('is-danger'), '11 seconds left: not yet');
                await page.clock.runFor(1000);
                let panel = await readTimer(page);
                assert.ok(panel.classes.includes('is-danger'), '10 seconds left: danger');
                assert.equal(panel.clock, clockIn(lang, '00:10'));
                assert.equal(panel.state, 'danger');
                await page.clock.runFor(9000);
                panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '00:01'));
                assert.equal(panel.live, '', 'nothing is announced on the way down');

                await page.clock.runFor(1000);
                panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '00:00'));
                assert.equal(panel.status, say(lang, 'timer.up'));
                assert.equal(panel.state, 'finished');
                assert.ok(panel.classes.includes('is-finished'));
                assert.equal(plain(panel.live), say(lang, 'timer.live.up', { name: aliveNames[0] }), 'one polite line, naming the speaker');
                assert.equal(panel.toggle, say(lang, 'timer.start'));
                assert.equal(panel.available[0], false, 'there is nothing to resume');
                assert.equal(await intervalArmed(page), false, 'finished: no interval');

                await page.clock.runFor(30_000);
                panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '00:00'), 'it never goes below zero');
                assert.equal(plain(panel.live), say(lang, 'timer.live.up', { name: aliveNames[0] }), 'still the same single line');

                // the game did not move: same screen, same saved actions, and the vote still counts
                assert.equal(await screenNow(page), 'day');
                assert.equal((await savedActions(page)).length, actionsBefore);
                await press(page, '#vote-list li[data-id="p3"] .stepper-plus');
                await press(page, '#vote-list li[data-id="p3"] .stepper-plus');
                assert.equal(await page.locator('#vote-list li[data-id="p3"] .stepper-count').textContent(), clockIn(lang, '2'));
                assert.equal((await readTimer(page)).status, say(lang, 'timer.up'), 'a vote does not touch the timer');

                // restart clears it, and next gives the next speaker a clean start
                await press(page, RESTART);
                panel = await readTimer(page);
                assert.deepEqual([panel.clock, panel.status, panel.state, panel.live], [clockIn(lang, '01:00'), '', 'normal', '']);
                await press(page, NEXT);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '01:00'));
            }, { lang });
        });
    });
}

describe('the day timer survives a reload and stops when the page goes away', () => {
    it('a reload keeps the speaker and the seconds and comes back paused, and never counts the time away', async () => {
        const { snapshot, aliveNames } = firstDay('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, TIMERS);
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(5000);
            await press(page, TOGGLE);
            await press(page, NEXT);
            await press(page, TOGGLE);
            await page.clock.runFor(12_000);
            let panel = await readTimer(page);
            assert.deepEqual([panel.name, panel.clock, panel.toggle], [aliveNames[1], '00:48', say('en', 'timer.pause')], 'it is RUNNING when the page is reloaded');

            await page.reload();
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-resume-game');
            await page.waitForSelector('#screen-day:not(.hidden)');
            panel = await readTimer(page);
            assert.equal(panel.name, aliveNames[1], 'the same speaker');
            assert.equal(panel.count, speaker('en', 2, 7));
            assert.equal(panel.clock, '00:48', 'the same seconds');
            assert.equal(panel.toggle, say('en', 'timer.resume'), 'paused: it offers to resume');
            assert.equal(await intervalArmed(page), false, 'nothing counts by itself');
            assert.equal((await savedTimer(page)).timer.running, false);
            await page.clock.runFor(30_000);
            assert.equal((await readTimer(page)).clock, '00:48', 'the time away was not counted');

            await press(page, TOGGLE);
            await page.clock.runFor(3000);
            assert.equal((await readTimer(page)).clock, '00:45', 'start counts on from where it was');
        }, { lang: 'en' });
    });

    it('a record saved as RUNNING (a phone that died while counting) still comes back paused', async () => {
        const { snapshot, aliveNames } = firstDay('en');
        await game(async (page) => {
            const order = getState(snapshot.game).players.filter((p) => p.alive).map((p) => p.id);
            const saved = { key: 'day:1', order, index: 2, base: 60, total: 60, remaining: 33, running: true, finished: false, allDone: false };
            await resumeOn(page, snapshot.game, TIMERS, saved);
            await holdClock(page);
            const panel = await readTimer(page);
            assert.deepEqual([panel.name, panel.clock, panel.toggle], [aliveNames[2], '00:33', say('en', 'timer.resume')]);
            assert.equal(await intervalArmed(page), false);
            await page.clock.runFor(20_000);
            assert.equal((await readTimer(page)).clock, '00:33');
        }, { lang: 'en' });
    });

    it('hiding the page (visibilitychange to hidden) pauses a running timer, and it stays paused', async () => {
        const { snapshot } = firstDay('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, TIMERS);
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(5000);
            assert.equal(await intervalArmed(page), true);
            await pageGoesAway(page, 'visibilitychange');
            const panel = await readTimer(page);
            assert.equal(panel.clock, '00:55');
            assert.equal(panel.toggle, say('en', 'timer.resume'), 'the button says it is paused');
            assert.equal(await intervalArmed(page), false, 'no interval while the page is hidden');
            assert.equal((await savedTimer(page)).timer.running, false, 'and the stop is saved');
            await page.clock.runFor(30_000);
            assert.equal((await readTimer(page)).clock, '00:55', 'nothing counted while hidden');
            // the page comes back: still paused
            await page.evaluate(() => {
                Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
                document.dispatchEvent(new Event('visibilitychange'));
            });
            assert.equal((await readTimer(page)).toggle, say('en', 'timer.resume'), 'it does not start again by itself');
            assert.equal(await intervalArmed(page), false);
            await page.clock.runFor(10_000);
            assert.equal((await readTimer(page)).clock, '00:55');
        }, { lang: 'en' });
    });

    it('pagehide (the page is left for good) pauses it too', async () => {
        const { snapshot } = firstDay('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, TIMERS);
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(4000);
            await pageGoesAway(page, 'pagehide');
            assert.equal((await readTimer(page)).clock, '00:56');
            assert.equal(await intervalArmed(page), false);
            assert.equal((await savedTimer(page)).timer.remaining, 56);
            assert.equal((await savedTimer(page)).timer.running, false);
        }, { lang: 'en' });
    });

    it('the second day has its own record: nothing of the first day\'s speaker or seconds', async () => {
        const secondDay = botGame(8, 'en', 8).filter((s) => s.phase === 'day')[1];
        await game(async (page) => {
            await resumeOn(page, secondDay.game, TIMERS, { key: 'day:1', order: ['p1', 'p3'], index: 1, base: 60, total: 60, remaining: 7, running: false, finished: false, allDone: false });
            await holdClock(page);
            const panel = await readTimer(page);
            const alive = getState(secondDay.game).players.filter((p) => p.alive);
            assert.equal(panel.count, speaker('en', 1, alive.length));
            assert.equal(panel.clock, '01:00');
            assert.equal((await savedTimer(page)).timer.key, 'day:2');
        }, { lang: 'en' });
    });
});

describe('the day timer on a phone', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: with 20 players the panel leaves the first vote rows on the screen, fits sideways and every control is finger-sized`, async () => {
            const { snapshot } = firstDay(lang, 20);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, TIMERS);
                await holdClock(page);
                const geometry = await page.evaluate(() => {
                    const box = (selector) => {
                        const r = document.querySelector(selector).getBoundingClientRect();
                        return { top: r.top, bottom: r.bottom, height: r.height };
                    };
                    return { panel: box('#timer-panel'), firstRow: box('#vote-list li'), close: box('#btn-vote-close'), height: window.innerHeight };
                });
                assert.ok(geometry.panel.height <= 170, `the panel is compact: ${geometry.panel.height}px`);
                assert.ok(geometry.firstRow.bottom <= geometry.height, `the first vote row is on the first screen (bottom ${geometry.firstRow.bottom} of ${geometry.height})`);
                assert.ok(geometry.panel.top >= 0 && geometry.panel.bottom < geometry.height / 2, 'the panel sits near the top');
                await assertFitsPhone(page, `${lang} day, 20 players, timer`);
                await assertTouchTargets(page, `${lang} day, 20 players, timer`);
                // a long name (the first player's 24-letter name) does not push the clock out of the phone
                await press(page, NEXT);
                await assertFitsPhone(page, `${lang} day, 20 players, second speaker`);
            }, { lang });
        });
    }

    it('with the clock at 0, in danger and in the normal state the text of the panel can be read in all eight themes', async () => {
        const { snapshot } = firstDay('en');
        const order = getState(snapshot.game).players.filter((p) => p.alive).map((p) => p.id);
        const states = [['normal', 45], ['danger', 10], ['finished', 0]];
        await game(async (page) => {
            for (const [state, remaining] of states) {
                await resumeOn(page, snapshot.game, TIMERS, { key: 'day:1', order, index: 0, base: 60, total: 60, remaining, running: false, finished: remaining === 0, allDone: false });
                await holdClock(page);
                assert.equal((await readTimer(page)).state, state);
                for (const theme of THEMES) {
                    await page.evaluate((value) => document.body.setAttribute('data-theme', value), theme);
                    await assertReadable(page, ['.timer-count', '.timer-name', '.timer-clock', '.timer-status', '.timer-btn'], `${theme}, ${state}`);
                    await assertFitsPhone(page, `${theme}, ${state}`);
                }
                await page.clock.resume();
            }
        }, { lang: 'en' });
    });

    it('closing the vote takes the panel out of the page with the screen (nobody reached the quorum: the dusk has no timer)', async () => {
        const { snapshot } = firstDay('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, TIMERS);
            assert.equal((await panelsInPage(page)).panels, 1);
            await page.click('#btn-vote-close');
            await page.waitForSelector('#screen-dusk:not(.hidden)');
            assert.deepEqual(await panelsInPage(page), { panels: 0, slotChildren: 0 });
            assert.equal(await intervalArmed(page), false);
        }, { lang: 'en' });
    });
});
