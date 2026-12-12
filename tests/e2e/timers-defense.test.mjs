/**
 * The defense timer of the defense screen, in a real Chromium at 360x740 against the PRODUCTION build, in Persian and
 * English, on Playwright's paused fake clock (helpers/timers.mjs):
 *
 *  - the defenders in the order the defense list shows them, each with the defense time, and the list marks the one whose
 *    turn it is (a filled number and `aria-current`, not only a colour);
 *  - the same game played through the real buttons (the form with its own times, the cards, the night, the vote): the day
 *    screen carries the speaking time, the defense screen the defense time, and nothing carries over between them;
 *  - the defense screen's layout with the panel, and the second vote that follows it has no timer.
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp } from './helpers/app.mjs';
import { assertFitsPhone, assertTouchTargets, castVotes, idsWithRole, makeNames, playNight, screenNow, startGame, toDay, withGame } from './helpers/game.mjs';
import { botGame, resumeOn } from './helpers/layoutRun.mjs';
import { NEXT, RESTART, TOGGLE, clockIn, defenseList, holdClock, intervalArmed, panelsInPage, plain, press, readTimer, say } from './helpers/timers.mjs';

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
/** The names of the 8 players of a game dealt from the form (`makeNames`). */
const names = (lang) => makeNames(8, lang);
const speaker = (lang, n, total) => say(lang, 'timer.speaker', { n: clockIn(lang, String(n)), total: clockIn(lang, String(total)) });

/** The first defense of the 8-player bot game: three defenders (the first mafia member and two others). */
const firstDefense = (lang, count = 8) => botGame(count, lang, count === 20 ? 20 : 8).find((s) => s.phase === 'defense');

for (const lang of ['fa', 'en']) {
    describe(`the defense timer (${lang})`, () => {
        it('runs through the defenders in the order of the defense list, each with the defense time, and the list marks whose turn it is', async () => {
            const snapshot = firstDefense(lang);
            const timers = { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 45 } };
            await game(async (page) => {
                await resumeOn(page, snapshot.game, timers);
                await holdClock(page);
                assert.equal(await screenNow(page), 'defense');
                const list = await defenseList(page);
                assert.equal(list.length, 3, 'three defenders');

                for (let i = 0; i < list.length; i++) {
                    const panel = await readTimer(page);
                    assert.equal(panel.name, list[i].name, `defender ${i + 1} is the one the list shows at place ${i + 1}`);
                    assert.equal(panel.count, speaker(lang, i + 1, list.length));
                    assert.equal(panel.clock, clockIn(lang, '00:45'), 'the defense time, not the speaking time');
                    assert.equal(panel.toggle, say(lang, 'timer.start'));
                    const marks = await defenseList(page);
                    assert.deepEqual(marks.map((m) => m.speaking), list.map((_, k) => k === i), `the list marks defender ${i + 1}`);
                    assert.deepEqual(marks.map((m) => m.current), list.map((_, k) => (k === i ? 'true' : null)), 'and says so to a screen reader (aria-current)');

                    await press(page, TOGGLE);
                    await page.clock.runFor(3000);
                    assert.equal((await readTimer(page)).clock, clockIn(lang, '00:42'));
                    await press(page, NEXT);
                    assert.equal(await intervalArmed(page), false, 'next stops the timer');
                }
                const done = await readTimer(page);
                assert.equal(done.status, say(lang, 'timer.allDone'));
                assert.deepEqual((await defenseList(page)).map((m) => m.speaking), [false, false, false], 'nobody is marked once everyone has spoken');
                assert.equal(await screenNow(page), 'defense');
            }, { lang });
        });

        it('time up on a defense: it says so, the screen stays, and "Go to the second vote" still works', async () => {
            const snapshot = firstDefense(lang);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 30 } });
                await holdClock(page);
                const [first] = await defenseList(page);
                await press(page, TOGGLE);
                await page.clock.runFor(20_000);
                assert.ok((await readTimer(page)).classes.includes('is-danger'), '10 seconds left');
                await page.clock.runFor(10_000);
                const panel = await readTimer(page);
                assert.equal(panel.status, say(lang, 'timer.up'));
                assert.equal(plain(panel.live), say(lang, 'timer.live.up', { name: first.name }));
                assert.equal(await screenNow(page), 'defense');
                assert.equal(await intervalArmed(page), false);
                // nothing was blocked
                await press(page, '#btn-defense-continue');
                await page.waitForSelector('#screen-revote:not(.hidden)');
                assert.deepEqual(await panelsInPage(page), { panels: 0, slotChildren: 0 }, 'the second vote has no timer');
                assert.equal(await intervalArmed(page), false);
            }, { lang });
        });
    });
}

describe('the real way: the form, the cards, the night and the vote', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: the day carries the speaking time from the form and the defense the defense time; each starts clean`, async () => {
            await game(async (page) => {
                const players = await startGame(page, lang, 8, { timers: { speak: 90, defense: 45 } });
                const ids = (...roles) => idsWithRole(players, ...roles);
                const [firstMafia] = ids('mafia', 'godfather');
                const citizens = ids('citizen');
                // the mafia take the first citizen, the doctor saves another one: that citizen is out, so the day has one speaker fewer
                await playNight(page, { mafia: citizens[0], doctor: citizens[1], detective: firstMafia });
                await toDay(page);
                const alive = players.map((p, i) => ({ id: `p${i + 1}`, name: p.name })).filter((p) => p.id !== citizens[0]);
                const speakerPanel = await readTimer(page);
                assert.equal(speakerPanel.name, alive[0].name);
                assert.equal(speakerPanel.count, speaker(lang, 1, 7));
                assert.equal(speakerPanel.clock, clockIn(lang, '01:30'), 'the speaking time typed on the form');
                await assertFitsPhone(page, `${lang} day`);
                await assertTouchTargets(page, `${lang} day`);

                await holdClock(page);
                await press(page, TOGGLE);
                await page.clock.runFor(10_000);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '01:20'));

                // the first vote: the quorum for the first mafia member (4 of 7 alive) goes to the defense
                await page.clock.resume();
                const plus = (id) => `#vote-list li[data-id="${id}"] .stepper-plus`;
                for (let i = 0; i < 4; i++) await page.click(plus(firstMafia));
                await page.click('#btn-vote-close');
                await page.waitForSelector('#screen-defense:not(.hidden)');
                const list = await defenseList(page);
                assert.equal(list.length, 1);
                const defender = await readTimer(page);
                assert.equal(defender.name, list[0].name);
                assert.equal(defender.count, speaker(lang, 1, 1));
                assert.equal(defender.clock, clockIn(lang, '00:45'), 'the defense time, and a clean start (the day\'s seconds are gone)');
                assert.equal(defender.toggle, say(lang, 'timer.start'));
                assert.equal(await intervalArmed(page), false);
                await assertFitsPhone(page, `${lang} defense`);
                await assertTouchTargets(page, `${lang} defense`);
                assert.equal(await screenNow(page), 'defense');
                assert.deepEqual(list.map((m) => m.speaking), [true]);
                assert.ok(names(lang).includes(list[0].name));
            }, { lang });
        });
    }

    it('a game dealt with timers on keeps its panel on the day screen after "undo" of the vote: the speaker timer is not reset', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8, { timers: { speak: 60, defense: 60 } });
            const ids = (...roles) => idsWithRole(players, ...roles);
            const [firstMafia] = ids('mafia', 'godfather');
            const citizens = ids('citizen');
            await playNight(page, { mafia: citizens[0], doctor: citizens[1], detective: firstMafia });
            await toDay(page);
            await holdClock(page);
            await press(page, TOGGLE);
            await page.clock.runFor(8000);
            await press(page, TOGGLE);
            await press(page, NEXT);
            await press(page, TOGGLE);
            await page.clock.runFor(4000);
            await press(page, TOGGLE);
            const before = await readTimer(page);
            assert.deepEqual([before.count, before.clock], [speaker('en', 2, 7), '00:56']);
            await page.clock.resume();
            await castVotes(page, {});
            assert.equal(await screenNow(page), 'dusk');
            await page.click('#btn-undo');
            await page.waitForSelector('#screen-day:not(.hidden)');
            const after = await readTimer(page);
            assert.deepEqual([after.count, after.clock, after.toggle], [before.count, before.clock, say('en', 'timer.resume')], 'the same speaker with the same seconds, paused');
        }, { lang: 'en' });
    });
});

describe('the defense screen on a phone', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: with 20 players the panel and the defense list fit, every control is finger-sized, and "restart" gives the defender the full time again`, async () => {
            const snapshot = firstDefense(lang, 20);
            await game(async (page) => {
                await resumeOn(page, snapshot.game, { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 300 } });
                await holdClock(page);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '05:00'), 'the longest legal defense: 05:00');
                await assertFitsPhone(page, `${lang} defense, 20 players`);
                await assertTouchTargets(page, `${lang} defense, 20 players`);
                await press(page, TOGGLE);
                await page.clock.runFor(61_000);
                assert.equal((await readTimer(page)).clock, clockIn(lang, '03:59'));
                await press(page, RESTART);
                const panel = await readTimer(page);
                assert.deepEqual([panel.clock, panel.toggle], [clockIn(lang, '05:00'), say(lang, 'timer.start')]);
                assert.equal(await intervalArmed(page), false, 'restart stops the timer');
            }, { lang });
        });
    }
});
