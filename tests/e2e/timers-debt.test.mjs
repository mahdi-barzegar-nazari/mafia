/**
 * Overtime debt of the speaking timer (step T2), in a real Chromium at 360x740 against the PRODUCTION build, in Persian and
 * English, on Playwright's paused fake clock (helpers/timers.mjs): "75 seconds" is `page.clock.runFor(75_000)` and nothing waits.
 *
 *  - the day timer does not stop at 0: it counts below 0 as a minus sign and MM:SS, in the danger look, with the word "overtime",
 *    keeps running, announces ONCE (counted with a MutationObserver on the live line) and stops at -59:59;
 *  - Next settles the speaker who leaves: the same player's next turn (the next day) is shorter by the debt, and the panel says
 *    the allowance and the debt; Restart settles nothing; unused time is not kept;
 *  - with the switch off the timer is the one of step T1 (it stops at 0), and the defense timer never goes below 0;
 *  - a reload keeps the debts and the speaker and comes back PAUSED, also in the middle of an overtime; hiding the page pauses it;
 *  - the setup switch: OFF by default (opt-in), after the two seconds fields, with its own (i) help; it is not in the page while
 *    Timers is off, its choice is saved with the game and comes back with it (a game dealt with it left alone has no overtime, one
 *    dealt after switching it on does);
 *  - the panel stays compact with an overtime and a debt line, and its text can be read in all eight themes.
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { getState } from '../../js/game/engine.js';
import { startApp } from './helpers/app.mjs';
import { assertReadable } from './helpers/contrast.mjs';
import { THEMES, assertFitsPhone, assertTouchTargets, goSetup, idsWithRole, makeNames, pageGoesAway, playNight, savedState, screenNow, setSwitch, startGame, toDay, withGame } from './helpers/game.mjs';
import { botGame, resumeOn } from './helpers/layoutRun.mjs';
import { NEXT, RESTART, TOGGLE, clockIn, holdClock, intervalArmed, plain, press, readTimer, savedTimer, say } from './helpers/timers.mjs';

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
const ON = { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: true } };
const OFF = { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false } };

/** The first day of the bot game (p2 is dead: p1, p3, p4, p5, p6, p7, p8 speak), or the second (p4, p5, p6, p7, p8 speak). */
function dayOf(lang, round = 1, count = 8) {
    const snapshot = botGame(count, lang, count === 20 ? 20 : 8).filter((s) => s.phase === 'day')[round - 1];
    const names = makeNames(count, lang);
    const alive = getState(snapshot.game).players.filter((p) => p.alive);
    return { snapshot, alive, aliveNames: alive.map((p) => names[Number(p.id.slice(1)) - 1]) };
}

/** Count what is written into the live line from now on (an empty text is not an announcement). */
const watchLive = (page) =>
    page.evaluate(() => {
        window.__announcements = [];
        const live = document.getElementById('timer-live');
        new MutationObserver((records) => {
            for (const record of records) if (record.addedNodes.length > 0 || record.type === 'characterData') window.__announcements.push(live.textContent);
        }).observe(live, { childList: true, characterData: true, subtree: true });
    });
const announcements = (page) => page.evaluate(() => window.__announcements.filter((text) => text !== ''));

const speaker = (lang, n, total) => say(lang, 'timer.speaker', { n: clockIn(lang, String(n)), total: clockIn(lang, String(total)) });
const minus = (lang, text) => `-${clockIn(lang, text)}`;

for (const lang of ['fa', 'en']) {
    describe(`overtime on the day timer (${lang})`, () => {
        it('does not stop at 0: it goes on as a minus sign and MM:SS, in the danger look, with the overtime text, and announces once', async () => {
            const { snapshot, aliveNames } = dayOf(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, ON);
                await holdClock(page);
                await watchLive(page);
                await press(page, TOGGLE);
                await page.clock.runFor(59_000);
                let panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '00:01'));
                assert.deepEqual(await announcements(page), [], 'nothing on the way down');

                await page.clock.runFor(1000);
                panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '00:00'));
                assert.equal(panel.state, 'danger');
                assert.equal(plain(panel.live), say(lang, 'timer.live.over', { name: aliveNames[0] }), 'one polite line, naming the speaker');
                assert.equal(await intervalArmed(page), true, 'it does not stop at 0');
                assert.equal(panel.toggle, say(lang, 'timer.pause'));

                await page.clock.runFor(15_000);
                panel = await readTimer(page);
                assert.equal(panel.clock, minus(lang, '00:15'), 'below 0: a minus sign and MM:SS');
                assert.equal(panel.status, say(lang, 'timer.overtime'));
                assert.equal(panel.state, 'danger');
                assert.ok(panel.classes.includes('is-danger'), 'in the danger style');
                assert.ok(!panel.classes.includes('is-finished'));
                assert.equal(panel.overtime, 'true');
                assert.equal(await intervalArmed(page), true);

                await page.clock.runFor(45_000);
                panel = await readTimer(page);
                assert.equal(panel.clock, minus(lang, '01:00'));
                assert.equal((await announcements(page)).length, 1, 'announced exactly once, when it crossed 0');
                assert.equal(plain((await announcements(page))[0]), say(lang, 'timer.live.over', { name: aliveNames[0] }));
                assert.equal(await screenNow(page), 'day', 'the game did not move');
            }, { lang });
        });

        it('pausing in overtime stops it, keeps the minus time and settles nothing; resuming goes on', async () => {
            const { snapshot } = dayOf(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, ON);
                await holdClock(page);
                await press(page, TOGGLE);
                await page.clock.runFor(70_000);
                await press(page, TOGGLE);
                assert.equal((await readTimer(page)).clock, minus(lang, '00:10'));
                assert.equal((await readTimer(page)).toggle, say(lang, 'timer.resume'));
                assert.equal(await intervalArmed(page), false);
                await page.clock.runFor(30_000);
                assert.equal((await readTimer(page)).clock, minus(lang, '00:10'));
                await press(page, TOGGLE);
                await page.clock.runFor(5000);
                assert.equal((await readTimer(page)).clock, minus(lang, '00:15'));
                assert.deepEqual((await savedState(page)).debts, {}, 'nothing was settled');
            }, { lang });
        });

        it('stops counting at -59:59 and offers no Start there', async () => {
            const { snapshot } = dayOf(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, ON);
                await holdClock(page);
                await press(page, TOGGLE);
                await page.clock.runFor((60 + 3598) * 1000);
                assert.equal((await readTimer(page)).clock, minus(lang, '59:58'));
                assert.equal(await intervalArmed(page), true);
                await page.clock.runFor(1000);
                const panel = await readTimer(page);
                assert.equal(panel.clock, minus(lang, '59:59'));
                assert.equal(await intervalArmed(page), false, 'the counting ends');
                assert.equal(panel.available[0], false, 'there is nothing to start');
                await page.clock.runFor(60_000);
                assert.equal((await readTimer(page)).clock, minus(lang, '59:59'));
            }, { lang });
        });

        it('Next settles the speaker: the debt is saved, the next speaker has the full minute, and Restart settles nothing', async () => {
            const { snapshot } = dayOf(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, ON);
                await holdClock(page);
                await press(page, TOGGLE);
                await page.clock.runFor(80_000);
                assert.equal((await readTimer(page)).clock, minus(lang, '00:20'));
                await press(page, RESTART);
                let panel = await readTimer(page);
                assert.deepEqual([panel.clock, panel.status, panel.state, panel.live, panel.overtime], [clockIn(lang, '01:00'), '', 'normal', '', null], 'restart drops the overtime of that attempt');
                assert.deepEqual((await savedState(page)).debts, {}, 'restart does not settle');

                await press(page, TOGGLE);
                await page.clock.runFor(75_000);
                await press(page, NEXT);
                assert.deepEqual((await savedState(page)).debts, { p1: -15 }, 'used 75 of base 60: a debt of 15, and only for the speaker who left');
                panel = await readTimer(page);
                assert.equal(panel.count, speaker(lang, 2, 7));
                assert.equal(panel.clock, clockIn(lang, '01:00'), 'the next speaker owes nothing');
                assert.equal(panel.debt, '');
                assert.equal(await intervalArmed(page), false, 'next stops the timer');
            }, { lang });
        });

        it('the same player\'s next turn (the next day) is shorter by the debt, the panel says so, and speaking less pays it off', async () => {
            const one = dayOf(lang, 1);
            const two = dayOf(lang, 2);
            const names = makeNames(8, lang);
            assert.equal(two.alive[0].id, 'p4');
            await game(async (page) => {
                await resumeOn(page, one.snapshot.game, ON);
                await holdClock(page);
                await press(page, NEXT); // p1
                await press(page, NEXT); // p3
                assert.equal((await readTimer(page)).name, names[3], 'p4 speaks third');
                await press(page, TOGGLE);
                await page.clock.runFor(75_000);
                await press(page, NEXT);
                const debts = (await savedState(page)).debts;
                assert.deepEqual(debts, { p4: -15 });

                // the next day, with the same debts (the page's clock stands still all the while)
                await resumeOn(page, two.snapshot.game, ON, undefined, debts);
                let panel = await readTimer(page);
                assert.equal(panel.name, names[3]);
                assert.equal(panel.clock, clockIn(lang, '00:45'), 'a quarter minute shorter');
                assert.equal(panel.debt, say(lang, 'timer.debt', { allowance: clockIn(lang, '45'), debt: clockIn(lang, '15') }));
                assert.equal((await savedTimer(page)).timer.total, 45);
                assert.equal((await savedTimer(page)).timer.base, 60);

                // 40 of the 45 seconds: the debt is paid, the 5 spare seconds are not kept
                await press(page, TOGGLE);
                await page.clock.runFor(40_000);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '00:05'));
                await press(page, NEXT);
                assert.deepEqual((await savedState(page)).debts, {});
                panel = await readTimer(page);
                assert.equal(panel.clock, clockIn(lang, '01:00'), 'the next speaker has the whole minute');
            }, { lang });
        });

        it('a player with a debt shows the allowance and the debt on their turn; a dead player\'s debt is simply not used', async () => {
            const { snapshot, aliveNames } = dayOf(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, ON, undefined, { p1: -15, p2: -30 });
                await holdClock(page);
                let panel = await readTimer(page);
                assert.equal(panel.name, aliveNames[0]);
                assert.equal(panel.clock, clockIn(lang, '00:45'));
                assert.equal(panel.debt, say(lang, 'timer.debt', { allowance: clockIn(lang, '45'), debt: clockIn(lang, '15') }));
                await press(page, NEXT);
                panel = await readTimer(page);
                assert.equal(panel.name, aliveNames[1], 'p2 is dead: the next speaker is p3');
                assert.equal(panel.clock, clockIn(lang, '01:00'));
                assert.equal(panel.debt, '');
                assert.equal((await savedState(page)).debts.p2, -30, 'the dead player\'s carry is kept, and not used');
            }, { lang });
        });
    });
}

describe('with the switch off, and on the defense', () => {
    it('debt off: the day timer is the one of step T1, it stops at 0 and says time is up; Next settles nothing', async () => {
        const { snapshot } = dayOf('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, OFF, undefined, { p1: -15 });
            await holdClock(page);
            let panel = await readTimer(page);
            assert.equal(panel.clock, '01:00', 'a saved debt is not looked at');
            assert.equal(panel.debt, '');
            await press(page, TOGGLE);
            await page.clock.runFor(100_000);
            panel = await readTimer(page);
            assert.equal(panel.clock, '00:00');
            assert.equal(panel.state, 'finished');
            assert.equal(panel.status, say('en', 'timer.up'));
            assert.equal(panel.overtime, null);
            assert.equal(await intervalArmed(page), false);
            await press(page, NEXT);
            assert.deepEqual((await savedState(page)).debts, { p1: -15 }, 'untouched');
        }, { lang: 'en' });
    });

    it('debt on: the defense timer still stops at 0 and never goes below it', async () => {
        const defense = botGame(8, 'en', 8).find((s) => s.phase === 'defense');
        await game(async (page) => {
            await resumeOn(page, defense.game, ON, undefined, { p1: -15 });
            await holdClock(page);
            assert.equal((await readTimer(page)).clock, '01:00', 'no debt on the defense');
            assert.equal((await readTimer(page)).debt, '');
            await press(page, TOGGLE);
            await page.clock.runFor(90_000);
            const panel = await readTimer(page);
            assert.equal(panel.clock, '00:00');
            assert.equal(panel.state, 'finished');
            assert.equal(panel.overtime, null);
            assert.equal(await intervalArmed(page), false);
            await press(page, NEXT);
            assert.deepEqual((await savedState(page)).debts, { p1: -15 }, 'the defense settles nothing');
        }, { lang: 'en' });
    });
});

describe('a reload and a page that goes away', () => {
    it('a reload keeps the debts and the speaker, and comes back PAUSED, also in the middle of an overtime', async () => {
        const { snapshot, aliveNames } = dayOf('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, ON);
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(75_000);
            await press(page, NEXT); // p1 owes 15
            await press(page, TOGGLE);
            await page.clock.runFor(80_000);
            let panel = await readTimer(page);
            assert.deepEqual([panel.name, panel.clock, panel.toggle], [aliveNames[1], '-00:20', say('en', 'timer.pause')], 'running in overtime when the page is reloaded');

            await page.reload();
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-resume-game');
            await page.waitForSelector('#screen-day:not(.hidden)');
            panel = await readTimer(page);
            assert.deepEqual([panel.name, panel.clock, panel.status, panel.toggle, panel.state], [aliveNames[1], '-00:20', say('en', 'timer.overtime'), say('en', 'timer.resume'), 'danger']);
            assert.equal(panel.live, '', 'a reload announces nothing');
            assert.equal(await intervalArmed(page), false, 'nothing counts by itself');
            assert.deepEqual((await savedState(page)).debts, { p1: -15 }, 'the debts came back');
            assert.equal((await savedTimer(page)).timer.running, false);
            await page.clock.runFor(30_000);
            assert.equal((await readTimer(page)).clock, '-00:20', 'the time away was not counted');

            await press(page, NEXT);
            assert.deepEqual((await savedState(page)).debts, { p1: -15, p3: -20 }, 'and Next settles the speaker as before the reload');
        }, { lang: 'en' });
    });

    it('a reload keeps the allowance of the turn: 45 of a debt of 15, with the seconds that were left', async () => {
        const { snapshot } = dayOf('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, ON, undefined, { p1: -15 });
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(10_000);
            await press(page, TOGGLE);
            await page.reload();
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-resume-game');
            await page.waitForSelector('#screen-day:not(.hidden)');
            const panel = await readTimer(page);
            assert.equal(panel.clock, '00:35');
            assert.equal(panel.debt, say('en', 'timer.debt', { allowance: '45', debt: '15' }));
            assert.deepEqual([(await savedTimer(page)).timer.base, (await savedTimer(page)).timer.total], [60, 45]);
        }, { lang: 'en' });
    });

    it('hiding the page pauses an overtime that is running, and it stays paused', async () => {
        const { snapshot } = dayOf('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, ON);
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(75_000);
            assert.equal(await intervalArmed(page), true);
            await pageGoesAway(page, 'visibilitychange');
            const panel = await readTimer(page);
            assert.equal(panel.clock, '-00:15');
            assert.equal(panel.toggle, say('en', 'timer.resume'));
            assert.equal(await intervalArmed(page), false);
            assert.equal((await savedTimer(page)).timer.running, false, 'and the stop is saved');
            assert.equal((await savedTimer(page)).timer.remaining, -15);
            await page.clock.runFor(30_000);
            assert.equal((await readTimer(page)).clock, '-00:15', 'nothing counted while hidden');
        }, { lang: 'en' });
    });

    it('a record saved as RUNNING in overtime (a phone that died while counting) comes back paused', async () => {
        const { snapshot } = dayOf('en');
        await game(async (page) => {
            const order = getState(snapshot.game).players.filter((p) => p.alive).map((p) => p.id);
            const saved = { key: 'day:1', order, index: 1, base: 60, total: 60, remaining: -33, running: true, finished: false, allDone: false };
            await resumeOn(page, snapshot.game, ON, saved);
            await holdClock(page);
            const panel = await readTimer(page);
            assert.deepEqual([panel.clock, panel.toggle], ['-00:33', say('en', 'timer.resume')]);
            assert.equal(await intervalArmed(page), false);
            await page.clock.runFor(20_000);
            assert.equal((await readTimer(page)).clock, '-00:33');
        }, { lang: 'en' });
    });
});

describe('the setup switch', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: is OFF by default after the two fields, has its own (i) help, and is not in the page while Timers is off`, async () => {
            await game(async (page) => {
                await goSetup(page);
                assert.equal(await page.isChecked('#setup-debt'), false, 'opt-in: off until the moderator switches it on');
                assert.equal(await page.isChecked('#setup-timers'), true, 'Timers themselves are on by default');
                const order = await page.evaluate(() => [...document.querySelectorAll('#setup-timer-fields > *')].map((el) => el.dataset.timerField));
                assert.deepEqual(order, ['speak', 'defense', 'debt']);
                assert.equal(await page.textContent('#lbl-debt'), say(lang, 'setup.debt.label'));
                assert.equal(await page.getAttribute('#btn-info-debt', 'data-info'), 'debt');
                assert.equal(await page.getAttribute('#btn-info-debt', 'aria-label'), say(lang, 'a11y.infoButton'));
                assert.equal(await page.getAttribute('#setup-debt', 'aria-labelledby'), 'lbl-debt');

                await page.locator('#btn-info-debt').scrollIntoViewIfNeeded();
                await assertFitsPhone(page, `${lang} setup with the debt switch`);
                await assertTouchTargets(page, `${lang} setup with the debt switch`);

                await page.click('#btn-info-debt');
                await page.waitForSelector('#info-modal:not(.hidden)');
                assert.equal(await page.textContent('#info-modal-title'), say(lang, 'info.debt.title'));
                assert.equal(await page.textContent('#info-modal-desc'), say(lang, 'info.debt.text'));
                await page.click('#btn-info-modal-close');

                // Timers off: the switch, its label and its help button are gone from the page (not hidden)
                await setSwitch(page, 'setup-timers', false);
                for (const selector of ['#setup-debt', '#lbl-debt', '#btn-info-debt', '#setup-timer-speak']) assert.equal(await page.locator(selector).count(), 0, selector);
                // and back on: it is there again, with the choice that was made
                await setSwitch(page, 'setup-timers', true);
                assert.equal(await page.isChecked('#setup-debt'), false, 'still off when it comes back');
                await setSwitch(page, 'setup-debt', true);
                await setSwitch(page, 'setup-timers', false);
                await setSwitch(page, 'setup-timers', true);
                assert.equal(await page.isChecked('#setup-debt'), true, 'the choice survives Timers being switched off and on');
            }, { lang });
        });
    }

    it('is saved with the game and comes back with it: left off, the day timer of that game stops at 0 after a reload', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8, { timers: { speak: 60, defense: 60 } });
            assert.equal((await savedState(page)).settings.timers.debt, false, 'the default is off');
            const [firstMafia] = idsWithRole(players, 'mafia', 'godfather');
            const citizens = idsWithRole(players, 'citizen');
            await playNight(page, { mafia: citizens[0], doctor: citizens[1], detective: firstMafia });
            await toDay(page);
            await page.reload();
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-resume-game');
            await page.waitForSelector('#screen-day:not(.hidden)');
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(70_000);
            const panel = await readTimer(page);
            assert.deepEqual([panel.clock, panel.state], ['00:00', 'finished'], 'the saved choice (off) came back');
        }, { lang: 'en' });
    });

    it('switched on in the form, it is saved and a game dealt with it has a day timer that goes below 0 (also after a reload)', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8, { timers: { speak: 60, defense: 60, debt: true } });
            assert.equal((await savedState(page)).settings.timers.debt, true);
            const [firstMafia] = idsWithRole(players, 'mafia', 'godfather');
            const citizens = idsWithRole(players, 'citizen');
            await playNight(page, { mafia: citizens[0], doctor: citizens[1], detective: firstMafia });
            await toDay(page);
            await page.reload();
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-resume-game');
            await page.waitForSelector('#screen-day:not(.hidden)');
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(70_000);
            assert.equal((await readTimer(page)).clock, '-00:10');
            assert.equal(await screenNow(page), 'day');
        }, { lang: 'en' });
    });

    it('a saved game whose timers setting has no `debt` field comes back with it OFF (the default): the timer stops at 0', async () => {
        const { snapshot } = dayOf('en');
        await game(async (page) => {
            await resumeOn(page, snapshot.game, { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 60 } });
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(65_000);
            const panel = await readTimer(page);
            assert.deepEqual([panel.clock, panel.state], ['00:00', 'finished'], 'missing means the default, off');
        }, { lang: 'en' });
    });
});

describe('the panel on a phone', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: with 20 players, an overtime and a debt line, the panel stays compact, the first vote row is on the first screen and every control is finger-sized`, async () => {
            const { snapshot } = dayOf(lang, 1, 20);
            const order = getState(snapshot.game).players.filter((p) => p.alive).map((p) => p.id);
            await game(async (page) => {
                const record = { key: 'day:1', order, index: 0, base: 60, total: 45, remaining: -754, running: false, finished: false, allDone: false };
                await resumeOn(page, snapshot.game, ON, record, { [order[0]]: -15 });
                await holdClock(page);
                const panel = await readTimer(page);
                assert.equal(panel.clock, minus(lang, '12:34'));
                assert.equal(panel.status, say(lang, 'timer.overtime'));
                assert.equal(panel.debt, say(lang, 'timer.debt', { allowance: clockIn(lang, '45'), debt: clockIn(lang, '15') }));
                const geometry = await page.evaluate(() => {
                    const box = (selector) => {
                        const r = document.querySelector(selector).getBoundingClientRect();
                        return { top: r.top, bottom: r.bottom, height: r.height, left: r.left, right: r.right };
                    };
                    return { panel: box('#timer-panel'), clock: box('#timer-clock'), firstRow: box('#vote-list li'), width: window.innerWidth, height: window.innerHeight };
                });
                assert.ok(geometry.panel.height <= 200, `the panel is compact: ${geometry.panel.height}px`);
                assert.ok(geometry.firstRow.bottom <= geometry.height, `the first vote row is on the first screen (bottom ${geometry.firstRow.bottom} of ${geometry.height})`);
                assert.ok(geometry.clock.left >= 0 && geometry.clock.right <= geometry.width, 'the clock is inside the phone');
                await assertFitsPhone(page, `${lang} overtime, 20 players`);
                await assertTouchTargets(page, `${lang} overtime, 20 players`);
            }, { lang });
        });
    }

    it('the text of the panel (the debt line and the overtime too) can be read in all eight themes', async () => {
        const { snapshot } = dayOf('en');
        const order = getState(snapshot.game).players.filter((p) => p.alive).map((p) => p.id);
        await game(async (page) => {
            const states = [['normal debt line', { total: 45, remaining: 30 }], ['overtime', { total: 45, remaining: -125 }]];
            for (const [label, extra] of states) {
                await resumeOn(page, snapshot.game, ON, { key: 'day:1', order, index: 0, base: 60, running: false, finished: false, allDone: false, ...extra }, { [order[0]]: -15 });
                await holdClock(page);
                assert.notEqual((await readTimer(page)).debt, '');
                for (const theme of THEMES) {
                    await page.evaluate((value) => document.body.setAttribute('data-theme', value), theme);
                    await assertReadable(page, ['.timer-count', '.timer-name', '.timer-debt', '.timer-clock', '.timer-status', '.timer-btn'], `${theme}, ${label}`);
                    await assertFitsPhone(page, `${theme}, ${label}`);
                }
                await page.clock.resume();
            }
        }, { lang: 'en' });
    });
});
