/**
 * The Timers switch of the setup form and a game dealt with timers off, in a real Chromium at 360x740 against the
 * PRODUCTION build, in Persian and English:
 *
 *  - the form: timers are on by default with 60 and 60 and their limits in the hints; a switch off takes both fields OUT of
 *    the page (they are not hidden: they are gone) and the saved settings say `enabled: false`; a bad number (14, 301, a
 *    word) is pointed out in the page's language and never starts a game; Persian digits are read;
 *  - a game dealt with timers off has no timer panel in the page on the day screen or the defense screen, and the runner holds
 *    no interval (read from the module the app loaded: `isActive()`), also after a reload;
 *  - a new game starts again from the defaults of the form.
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { RULES } from '../../js/core/config.js';
import { startApp } from './helpers/app.mjs';
import { assertFitsPhone, assertTouchTargets, castVotes, deal, digits, fillNames, goSetup, idsWithRole, makeNames, playNight, savedState, say, screenNow, setCount, setSeconds, setSwitch, startGame, toDay, toSecondVote, withGame } from './helpers/game.mjs';
import { holdClock, intervalArmed, panelsInPage, readTimer } from './helpers/timers.mjs';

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
const SPEAK = '#setup-timer-speak';
const DEFENSE = '#setup-timer-defense';
const toasts = (page) => page.locator('#toast-container .toast').allTextContents();
const inPage = (page, selector) => page.evaluate((s) => document.querySelectorAll(s).length, selector);

for (const lang of ['fa', 'en']) {
    describe(`the Timers switch on the setup form (${lang})`, () => {
        it('is on by default with 60 and 60, the limits are in the hints, and the fields are finger-sized and inside the phone', async () => {
            await game(async (page) => {
                await goSetup(page);
                assert.equal(await page.isChecked('#setup-timers'), true);
                assert.equal(await page.inputValue(SPEAK), '60');
                assert.equal(await page.inputValue(DEFENSE), '60');
                const min = digits(RULES.speakSeconds.min, lang);
                const max = digits(RULES.speakSeconds.max, lang);
                assert.equal(await page.textContent('#timer-speak-hint'), say(lang, 'setup.limit.seconds', { min, max }));
                assert.equal(await page.textContent('#timer-defense-hint'), say(lang, 'setup.limit.seconds', { min: digits(RULES.defenseSeconds.min, lang), max: digits(RULES.defenseSeconds.max, lang) }));
                assert.equal(await page.textContent('label[for="setup-timer-speak"]'), say(lang, 'setup.timers.speak.label'));
                assert.equal(await page.textContent('label[for="setup-timer-defense"]'), say(lang, 'setup.timers.defense.label'));
                assert.equal(await page.getAttribute('#btn-info-timers', 'data-info'), 'timers');
                await page.locator('#setup-timer-defense').scrollIntoViewIfNeeded();
                await assertFitsPhone(page, `${lang} setup`);
                await assertTouchTargets(page, `${lang} setup`);
            }, { lang });
        });

        it('switched OFF the fields are not in the page at all, and ON again they come back with the numbers that were there', async () => {
            await game(async (page) => {
                await goSetup(page);
                await setSeconds(page, SPEAK, 90);
                await setSeconds(page, DEFENSE, 45);
                await setSwitch(page, 'setup-timers', false);
                assert.equal(await inPage(page, '#setup-timer-speak, #setup-timer-defense'), 0, 'not in the DOM');
                assert.equal(await inPage(page, '#setup-timer-fields > *'), 0, 'nothing left in their container');
                assert.equal(await inPage(page, '#timer-speak-hint, #timer-defense-hint'), 0, 'their hints are gone too');
                await setSwitch(page, 'setup-timers', true);
                assert.equal(await page.inputValue(SPEAK), '90');
                assert.equal(await page.inputValue(DEFENSE), '45');
            }, { lang });
        });

        it('a number outside 15 to 300, or not a number, is pointed out in the page\'s language and never starts a game', async () => {
            await game(async (page) => {
                await goSetup(page);
                for (const [selector, text, key] of [[SPEAK, '14', 'setup.error.timerSpeak'], [SPEAK, '301', 'setup.error.timerSpeak'], [DEFENSE, '14', 'setup.error.timerDefense'], [DEFENSE, '301', 'setup.error.timerDefense'], [SPEAK, 'abc', 'setup.error.timerSpeak']]) {
                    await page.fill(selector, text);
                    await page.press(selector, 'Enter');
                    const expected = say(lang, key, { min: digits(15, lang), max: digits(300, lang) });
                    assert.ok((await toasts(page)).includes(expected), `${lang} ${selector} ${text}: ${expected}`);
                    assert.equal(await page.inputValue(selector), text, 'what was typed is left alone (no clamping)');
                    // the deal does not go on either
                    await page.click('#btn-deal');
                    await page.waitForTimeout(100);
                    assert.equal(await screenNow(page), 'setup', 'still on the form');
                    assert.equal(await savedState(page), null, 'nothing was saved');
                    await setSeconds(page, selector, 60);
                }
            }, { lang });
        });

        it('Persian and Arabic-Indic digits are read, and the field is written back in plain digits', async () => {
            await game(async (page) => {
                await goSetup(page);
                await setSeconds(page, SPEAK, '۹۰');
                assert.equal(await page.inputValue(SPEAK), '90');
                await setSeconds(page, DEFENSE, '٣٠٠');
                assert.equal(await page.inputValue(DEFENSE), '300');
                await setSeconds(page, DEFENSE, '15');
                assert.deepEqual(await toasts(page), []);
            }, { lang });
        });

        it('the numbers typed on the form are in the saved game\'s settings; with the switch off the settings say enabled: false', async () => {
            await game(async (page) => {
                await goSetup(page);
                await setCount(page, 6);
                await fillNames(page, makeNames(6, lang));
                await setSeconds(page, SPEAK, 75);
                await setSeconds(page, DEFENSE, 20);
                await deal(page);
                assert.deepEqual((await savedState(page)).settings.timers, { enabled: true, speakSeconds: 75, defenseSeconds: 20, debt: false });
            }, { lang });
            await game(async (page) => {
                await goSetup(page);
                await setSwitch(page, 'setup-timers', false);
                await deal(page);
                const timers = (await savedState(page)).settings.timers;
                assert.equal(timers.enabled, false);
                assert.equal((await savedState(page)).timer ?? null, null);
            }, { lang });
        });
    });
}

describe('a game dealt with timers off', () => {
    it('has no timer panel in the page and no interval on the day screen, the defense screen and the second vote, also after a reload', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8, { timers: { enabled: false } });
            const ids = (...roles) => idsWithRole(players, ...roles);
            const [firstMafia] = ids('mafia', 'godfather');
            const citizens = ids('citizen');
            await playNight(page, { mafia: citizens[0], doctor: citizens[1], detective: firstMafia });
            await toDay(page);
            assert.deepEqual(await panelsInPage(page), { panels: 0, slotChildren: 0 }, 'day: no panel in the DOM');
            assert.equal(await readTimer(page), null);
            assert.equal(await intervalArmed(page), false, 'day: no interval');
            assert.equal(await inPage(page, '#timer-panel, .timer-panel, .timer-btn, #timer-clock'), 0);
            await assertFitsPhone(page, 'day, timers off');
            await assertTouchTargets(page, 'day, timers off');

            await holdClock(page);
            await page.clock.runFor(120_000);
            assert.equal(await intervalArmed(page), false, 'no interval armed however long it waits');
            assert.equal((await savedState(page)).timer ?? null, null, 'no record is saved');
            await page.clock.resume();

            const plus = (id) => `#vote-list li[data-id="${id}"] .stepper-plus`;
            for (let i = 0; i < 4; i++) await page.click(plus(firstMafia));
            await page.click('#btn-vote-close');
            await page.waitForSelector('#screen-defense:not(.hidden)');
            assert.deepEqual(await panelsInPage(page), { panels: 0, slotChildren: 0 }, 'defense: no panel in the DOM');
            assert.equal(await intervalArmed(page), false, 'defense: no interval');
            assert.equal(await inPage(page, '#defense-list .is-speaking, #defense-list [aria-current]'), 0, 'nobody is marked');

            await page.reload();
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-resume-game');
            await page.waitForSelector('#screen-defense:not(.hidden)');
            assert.deepEqual(await panelsInPage(page), { panels: 0, slotChildren: 0 }, 'after a reload: still none');
            assert.equal(await intervalArmed(page), false);
            assert.equal((await savedState(page)).settings.timers.enabled, false, 'the setting came back with the game');

            await toSecondVote(page);
            assert.deepEqual(await panelsInPage(page), { panels: 0, slotChildren: 0 });
        }, { lang: 'en' });
    });

    it('a new game starts again from the form\'s defaults: timers on, 60 and 60', async () => {
        await game(async (page) => {
            await startGame(page, 'en', 6, { godfather: false, timers: { enabled: false } });
            await page.click('#btn-new-game');
            await page.waitForSelector('#confirm-modal:not(.hidden)');
            await page.click('#btn-confirm-yes');
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await goSetup(page);
            assert.equal(await page.isChecked('#setup-timers'), true);
            assert.equal(await page.inputValue(SPEAK), '60');
            assert.equal(await page.inputValue(DEFENSE), '60');
        }, { lang: 'en' });
    });

    it('with the form\'s defaults a day screen has its panel (the opposite of the above), from the same build', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8);
            const ids = (...roles) => idsWithRole(players, ...roles);
            const [firstMafia] = ids('mafia', 'godfather');
            const citizens = ids('citizen');
            await playNight(page, { mafia: citizens[0], doctor: citizens[1], detective: firstMafia });
            await toDay(page);
            assert.equal((await panelsInPage(page)).panels, 1);
            assert.equal((await readTimer(page)).clock, '01:00');
            await castVotes(page, {});
            assert.equal(await screenNow(page), 'dusk');
        }, { lang: 'en' });
    });
});
