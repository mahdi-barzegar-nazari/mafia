/**
 * Step 3B in a real Chromium at 360x740 against the PRODUCTION build: what surrounds the moves of a game.
 *
 *  - undo, at every phase (the night ready to end, the defense and the second vote too) and from the end screen all the
 *    way back to the first night; it is disabled at the start;
 *  - a reload at every phase and every step of the night restores the same screen and the same step, nothing picked;
 *  - the roles of the players panel and the moderator notes are out of the page by default, after the page goes
 *    away and after the phase changes (their texts are not in the DOM, not only invisible);
 *  - the night screen shows nothing about what was chosen (the detective's answer for the moderator excepted);
 *  - a double tap on "Hide and pass on" shows no second card (a real double click), and the 800 ms boundary;
 *  - the reverse: a double tap on "I am {name}" leaves the card on screen (a real double click, both languages), a
 *    later single click on "Hide and pass on" works, and the 800 ms boundary of that side;
 *  - a night and a vote with the keyboard only; the live line and the focus after every step;
 *  - the language switch is locked during the game and free after "new game".
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp } from './helpers/app.mjs';
import { GUARD_MS, assertFitsPhone, assertNoRoleInPage, assertNotInPage, castSecondVotes, castVotes, chooseTarget, dealGame, digits, endNight, fromDusk, handOff, idsWithRole, lookAtCard, nightIsReady, pageGoesAway, passReveal, pick, playNight, playNightSteps, quorumOnScreen, readCard, roleName, savedRecord, savedState, say, screenNow, startGame, stepStatuses, textIn, toDay, toSecondVote, voteOut, withGame } from './helpers/game.mjs';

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
const plain = (text) => text.replace(/[\u2068\u2069]/g, '');
const text = async (page, selector) => plain(await textIn(page, selector));
const nameOf = (players, id) => players[Number(id.slice(1)) - 1].name;
const activeId = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);

function cast(players) {
    const team = idsWithRole(players, 'godfather', 'mafia');
    return { team, godfather: idsWithRole(players, 'godfather')[0], doctor: idsWithRole(players, 'doctor')[0], detective: idsWithRole(players, 'detective')[0], citizens: idsWithRole(players, 'citizen') };
}

async function reload(page) {
    await page.reload();
    await page.waitForSelector('#screen-welcome:not(.hidden)');
}
async function resume(page) {
    await page.click('#btn-resume-game');
    await page.waitForSelector('#screen-welcome.hidden', { state: 'attached' });
}
const actionCount = async (page) => (await savedState(page)).game.actions.length;
/** Which of the three steps are done/current/waiting/nobody right now, and which names are pressed. */
const pressedIds = (page) => page.evaluate(() => [...document.querySelectorAll('#night-targets button[aria-pressed="true"]')].map((b) => b.dataset.id));

/**
 * The 8-player game the town wins in two rounds, as a list of steps; each step is one press of the buttons and adds
 * exactly one action to the game: three night steps, "End the night", Continue, the first vote, Continue (the defense),
 * the second vote, Continue, and the same again.
 */
function townGame(players) {
    const c = cast(players);
    const [a, b] = c.team;
    return [
        async (page) => chooseTarget(page, c.citizens[0]),
        async (page) => chooseTarget(page, c.citizens[1]),
        async (page) => chooseTarget(page, a),
        async (page) => endNight(page),
        async (page) => toDay(page),
        async (page) => castVotes(page, { [a]: 4 }), // seven are alive: the quorum is 4, so he goes to the defense
        async (page) => toSecondVote(page),
        async (page) => castSecondVotes(page, { [a]: 4 }),
        async (page) => fromDusk(page),
        async (page) => chooseTarget(page, c.citizens[1]),
        async (page) => chooseTarget(page, c.citizens[2]),
        async (page) => chooseTarget(page, b),
        async (page) => endNight(page),
        async (page) => toDay(page),
        async (page) => castVotes(page, { [b]: 3 }), // five are alive: the quorum is 3
        async (page) => toSecondVote(page),
        async (page) => castSecondVotes(page, { [b]: 3 }),
        async (page) => fromDusk(page)
    ];
}
// the screen after k actions of that game, and the actions after which the night is ready to end
const PHASE_AFTER = ['night', 'night', 'night', 'night', 'morning', 'day', 'defense', 'revote', 'dusk', 'night', 'night', 'night', 'night', 'morning', 'day', 'defense', 'revote', 'dusk', 'ended'];
const READY_AFTER = new Set([3, 12]);
const FIRST_NIGHT_ACTIONS = 3; // the steps of the second night start after 9 actions (3 + END + 5 of the day)
const nightStart = (k) => (k >= 9 ? 9 : 0);

describe('undo', () => {
    it('en: disabled at the start, then it takes the game back one move at a time, from the end screen to the first night', async () => {
        await game(
            async (page) => {
                const lang = 'en';
                const players = await startGame(page, lang, 8);
                assert.equal(await page.isDisabled('#btn-undo'), true, 'nothing to undo at the start');
                const steps = townGame(players);
                const where = async (k) => {
                    assert.equal(await screenNow(page), PHASE_AFTER[k], `after ${k} action(s)`);
                    assert.equal(await actionCount(page), k, `saved after ${k} action(s)`);
                    assert.equal((await savedState(page)).phase, PHASE_AFTER[k]);
                    assert.equal(await page.isDisabled('#btn-undo'), k === 0, `undo after ${k}`);
                };
                await where(0);
                for (let k = 1; k <= steps.length; k++) {
                    await steps[k - 1](page);
                    await where(k);
                }
                assert.equal(await screenNow(page), 'ended');
                // Undo, all the way back: each press takes exactly one move away and draws the screen from the new state.
                for (let k = steps.length - 1; k >= 0; k--) {
                    await page.click('#btn-undo');
                    await where(k);
                    if (PHASE_AFTER[k] === 'night') {
                        // the steps done are those of this night; a night that is ready to end has all three done and none current
                        const statuses = await stepStatuses(page);
                        const done = Math.min(k - nightStart(k), FIRST_NIGHT_ACTIONS);
                        assert.equal(statuses.filter((s) => s === 'done').length, done, `night steps after undo to ${k}`);
                        assert.equal(statuses.filter((s) => s === 'current').length, READY_AFTER.has(k) ? 0 : 1);
                        assert.equal(await nightIsReady(page), READY_AFTER.has(k), `the End button after undo to ${k}`);
                        assert.deepEqual(await pressedIds(page), [], 'nothing is picked after an undo');
                    }
                    if (PHASE_AFTER[k] === 'day') assert.equal(await text(page, '#day-quorum'), say(lang, 'day.quorum', { n: await quorumOnScreen(page) }), 'the quorum is back, and the votes start from zero again');
                    if (PHASE_AFTER[k] === 'day') assert.equal(await page.locator('#vote-list li .stepper-count').evaluateAll((els) => els.every((el) => el.textContent === '0')), true);
                    if (PHASE_AFTER[k] === 'defense') assert.equal(await page.locator('#defense-list li').count(), 1);
                    if (PHASE_AFTER[k] === 'revote') assert.equal(await page.locator('#revote-list li').count(), 1);
                }
                assert.equal(await screenNow(page), 'night');
                assert.equal(await text(page, '#title-night'), say(lang, 'game.heading.night', { n: 1 }));
                assert.deepEqual(await stepStatuses(page), ['current', 'waiting', 'waiting']);
                // And forward again: the same game can be played on from the first night.
                await steps[0](page);
                await where(1);
            },
            { lang: 'en' }
        );
    });

    it('fa: undo after a single night step goes back inside the same night; undo from the morning goes back to the last step', async () => {
        await game(async (page) => {
            const lang = 'fa';
            const players = await startGame(page, lang, 8);
            const c = cast(players);
            await chooseTarget(page, c.citizens[0]);
            assert.deepEqual(await stepStatuses(page), ['done', 'current', 'waiting']);
            await page.click('#btn-undo');
            assert.deepEqual(await stepStatuses(page), ['current', 'waiting', 'waiting']);
            assert.equal(await text(page, '#night-instruction'), say(lang, c.godfather ? 'night.do.mafia.godfather' : 'night.do.mafia.plain'), 'the mafia instruction is back');
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: c.team[0] });
            // undo from the morning goes back to the night ready to end (nobody dead, the answer on screen), then to the last step
            await page.click('#btn-undo');
            assert.equal(await screenNow(page), 'night');
            assert.equal(await nightIsReady(page), true);
            assert.deepEqual(await stepStatuses(page), ['done', 'done', 'done']);
            assert.equal(await page.locator('#players-list .player-row.is-dead').count(), 0, 'nobody is out before the night ends');
            assert.equal(await page.isVisible('#night-detective'), true);
            await page.click('#btn-undo');
            assert.equal(await screenNow(page), 'night');
            assert.deepEqual(await stepStatuses(page), ['done', 'done', 'current']);
            assert.equal(await nightIsReady(page), false);
            assert.equal(await page.isVisible('#night-detective'), false, 'the answer goes with the check');
            assert.equal(await page.isDisabled('#btn-night-confirm'), true);
            // the same step can be played again, with another target
            await chooseTarget(page, c.citizens[3]);
            assert.equal(await screenNow(page), 'night');
            await endNight(page);
            assert.equal(await screenNow(page), 'morning');
        });
    });

    it('the morning\'s notes and the day\'s votes start closed and empty after an undo', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8);
            const c = cast(players);
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: c.team[0] });
            await page.click('#btn-morning-notes');
            await toDay(page);
            await page.click(`#vote-list li[data-id="${c.team[0]}"] .stepper-plus`);
            await page.click('#btn-undo'); // day -> morning
            assert.equal(await screenNow(page), 'morning');
            assert.equal(await page.getAttribute('#btn-morning-notes', 'aria-expanded'), 'false');
            assert.equal(await page.locator('#morning-notes-list li').count(), 0);
            await toDay(page);
            assert.equal(await text(page, '#day-quorum'), say('en', 'day.quorum', { n: 4 }), 'seven are alive: the night took one');
            assert.equal(await page.locator('#vote-list li').count(), 7);
        }, { lang: 'en' });
    });

    it('en: undo from the dusk of a second vote, the defense and the second vote, one step at a time', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8);
            const c = cast(players);
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: c.team[0] });
            await toDay(page);
            await castVotes(page, { [c.citizens[2]]: 5, [c.citizens[3]]: 4 });
            await toSecondVote(page);
            await castSecondVotes(page, { [c.citizens[2]]: 4 });
            assert.equal(await page.locator('#players-list .player-row.is-dead').count(), 2, 'the night\'s victim and the one voted out');
            await page.click('#btn-undo');
            assert.equal(await screenNow(page), 'revote');
            assert.equal(await page.locator('#players-list .player-row.is-dead').count(), 1, 'the second vote is taken back: he is alive');
            assert.equal(await page.locator('#revote-list li').count(), 2);
            assert.ok((await page.locator('#revote-list .stepper-count').allTextContents()).every((n) => n === '0'));
            await page.click('#btn-undo');
            assert.equal(await screenNow(page), 'defense');
            assert.equal(await page.locator('#defense-list li').count(), 2);
            await page.click('#btn-undo');
            assert.equal(await screenNow(page), 'day');
            assert.equal(await page.locator('#vote-list li').count(), 7);
            assert.ok((await page.locator('#vote-list .stepper-count').allTextContents()).every((n) => n === '0'), 'the first vote is counted again from zero');
            // played differently: now nobody reaches the quorum
            await castVotes(page, { [c.citizens[2]]: 3 });
            assert.equal(await screenNow(page), 'dusk');
        }, { lang: 'en' });
    });
});

describe('a reload', () => {
    it('on every screen and every step of the night: the same screen, the same step, nothing picked, nothing shown', async () => {
        await game(async (page) => {
            const lang = 'fa';
            const players = await dealGame(page, lang, 8);
            const { revealRoleOnDeath } = (await savedState(page)).game.setup.rules;
            assert.equal(revealRoleOnDeath, true);
            await passReveal(page, 8);
            const steps = townGame(players);
            for (let k = 0; k <= steps.length; k++) {
                const before = { screen: await screenNow(page), statuses: await stepStatuses(page), heading: await text(page, `#title-${PHASE_AFTER[k]}`), actions: await actionCount(page) };
                if (PHASE_AFTER[k] === 'night' && !READY_AFTER.has(k)) await pick(page, (await page.locator('#night-targets button').first().getAttribute('data-id')));
                if (PHASE_AFTER[k] !== 'ended') await page.click('#btn-roles-toggle');
                if (PHASE_AFTER[k] === 'morning') await page.click('#btn-morning-notes');
                await reload(page);
                await resume(page);
                assert.equal(await screenNow(page), PHASE_AFTER[k], `after ${k} action(s), reloaded`);
                assert.equal(await text(page, `#title-${PHASE_AFTER[k]}`), before.heading, `heading after ${k}`);
                assert.equal(await actionCount(page), before.actions);
                if (PHASE_AFTER[k] === 'night') {
                    assert.deepEqual(await stepStatuses(page), before.statuses, `the step after ${k} action(s)`);
                    assert.deepEqual(await pressedIds(page), [], 'nothing is selected after a reload');
                    assert.equal(await page.isDisabled('#btn-night-confirm'), true);
                    assert.equal(await nightIsReady(page), READY_AFTER.has(k), `the End button after a reload at ${k}`);
                    assert.equal(await page.isVisible('#night-detective'), READY_AFTER.has(k), 'the detective\'s answer is back exactly when the check is recorded and the night is not over');
                }
                if (PHASE_AFTER[k] === 'morning') assert.equal(await page.locator('#morning-notes-list li').count(), 0, 'the notes are closed');
                if (PHASE_AFTER[k] === 'day') assert.equal(await text(page, '#day-quorum'), say(lang, 'day.quorum', { n: digits(k === 5 ? 4 : 3, lang) })); // seven alive in round 1, five in round 2
                if (PHASE_AFTER[k] === 'defense') assert.equal(await page.locator('#defense-list li').count(), 1, 'the same defender is back');
                if (PHASE_AFTER[k] === 'revote') assert.equal(await text(page, '#revote-quorum'), say(lang, 'day.quorum', { n: digits(k === 7 ? 4 : 3, lang) })); // seven alive in round 1, five in round 2
                if (PHASE_AFTER[k] !== 'ended') assert.equal(await page.locator('#players-list .player-role').count(), 0, 'the roles are hidden after a reload');
                assert.equal(await page.isDisabled('#btn-undo'), k === 0);
                if (k < steps.length) await steps[k](page);
            }
        });
    });

    it('a reload in the middle of the night does not bring back a picked name', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8);
            const c = cast(players);
            await chooseTarget(page, c.citizens[0]);
            await pick(page, c.citizens[1]);
            assert.deepEqual(await pressedIds(page), [c.citizens[1]]);
            assert.equal(await page.isEnabled('#btn-night-confirm'), true);
            await reload(page);
            await resume(page);
            assert.equal(await screenNow(page), 'night');
            assert.deepEqual(await stepStatuses(page), ['done', 'current', 'waiting']);
            assert.deepEqual(await pressedIds(page), []);
            assert.equal(await page.isDisabled('#btn-night-confirm'), true);
            assert.ok(!JSON.stringify(await savedRecord(page)).includes('nightTarget'), 'a pick is never saved');
            assert.equal(await actionCount(page), 1);
        }, { lang: 'en' });
    });
});

describe('roles and moderator notes are not in the page unless asked for', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: the roles of the players panel: hidden by default, gone again after the page goes away and after the phase changes`, async () => {
            await game(
                async (page) => {
                    const players = await startGame(page, lang, 8, { revealRoleOnDeath: false });
                    const c = cast(players);
                    const hidden = async (where) => {
                        assert.equal(await page.locator('#players-list .player-role').count(), 0, `${where}: no role in the panel`);
                        await assertNoRoleInPage(page, where);
                        assert.equal(await page.getAttribute('#btn-roles-toggle', 'aria-pressed'), 'false', where);
                        assert.equal(await page.textContent('#btn-roles-toggle'), say(lang, 'game.roles.show'), where);
                    };
                    const shownNow = async (where) => {
                        assert.deepEqual(await page.locator('#players-list .player-role').allTextContents(), players.map((p) => roleName(lang, p.role)), where);
                        assert.equal(await page.getAttribute('#btn-roles-toggle', 'aria-pressed'), 'true', where);
                        assert.equal(await page.textContent('#btn-roles-toggle'), say(lang, 'game.roles.hide'), where);
                    };
                    await hidden('night');
                    await page.click('#btn-roles-toggle');
                    await shownNow('night, asked for');
                    for (const how of ['pagehide', 'visibilitychange']) {
                        await pageGoesAway(page, how);
                        await hidden(`night after ${how}`);
                        await page.click('#btn-roles-toggle');
                        await shownNow(`night, asked for again (${how})`);
                    }
                    // The roles stay while the night goes on (the step changes, the phase does not) and go when the phase changes.
                    await chooseTarget(page, c.citizens[0]);
                    await shownNow('same night, next step');
                    await chooseTarget(page, c.citizens[1]);
                    await chooseTarget(page, c.team[0]);
                    assert.equal(await screenNow(page), 'night');
                    await shownNow('same night, ready to end');
                    await endNight(page);
                    assert.equal(await screenNow(page), 'morning');
                    await hidden('morning');
                    await page.click('#btn-roles-toggle');
                    await page.click('#btn-morning-continue');
                    await page.waitForSelector('#screen-day:not(.hidden)');
                    await hidden('day');
                    await page.click('#btn-roles-toggle');
                    await page.click('#btn-vote-close');
                    await page.waitForSelector('#screen-dusk:not(.hidden)');
                    await hidden('dusk');
                    await page.click('#btn-roles-toggle');
                    await shownNow('dusk, asked for');
                    await page.click('#btn-undo'); // dusk -> day: a phase change too
                    await hidden('day after undo');
                    // The rules (a collapsed <details>) close with the phase too.
                    await page.locator('#rules-details summary').click();
                    assert.equal(await page.getAttribute('#rules-details', 'open'), '');
                    await page.click('#btn-vote-close');
                    await page.waitForSelector('#screen-dusk:not(.hidden)');
                    assert.equal(await page.getAttribute('#rules-details', 'open'), null, 'the rules are closed again on a new screen');
                },
                { lang }
            );
        });
    }

    it('en: the moderator notes: closed by default, texts not in the DOM, closed again after pagehide, visibilitychange and a phase change', async () => {
        await game(async (page) => {
            const lang = 'en';
            const players = await startGame(page, lang, 8);
            const c = cast(players);
            const checked = c.godfather ?? c.team[0];
            const noteLine = say(lang, 'morning.note.check.innocent', { name: nameOf(players, checked) });
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[0], detective: checked });
            const savedLine = say(lang, 'morning.note.saved', { name: nameOf(players, c.citizens[0]) });
            const closed = async (where) => {
                assert.equal(await page.getAttribute('#btn-morning-notes', 'aria-expanded'), 'false', where);
                assert.equal(await page.textContent('#btn-morning-notes'), say(lang, 'morning.notes.show'), where);
                assert.equal(await page.isVisible('#morning-notes'), false, where);
                assert.equal(await page.locator('#morning-notes-list *').count(), 0, `${where}: the notes are not in the DOM`);
                for (const line of [noteLine, savedLine]) await assertNotInPage(page, plain(line), where);
            };
            await closed('by default');
            const open = async (where) => {
                await page.click('#btn-morning-notes');
                assert.equal(await page.getAttribute('#btn-morning-notes', 'aria-expanded'), 'true', where);
                assert.equal(await page.textContent('#btn-morning-notes'), say(lang, 'morning.notes.hide'), where);
                assert.deepEqual((await page.locator('#morning-notes-list li').allTextContents()).map(plain), [c.godfather ? noteLine : say(lang, 'morning.note.check.mafia', { name: nameOf(players, checked) }), savedLine], where);
            };
            await open('first time');
            await assertFitsPhone(page, 'morning, notes open');
            await page.click('#btn-morning-notes');
            await closed('closed by the button');
            for (const how of ['pagehide', 'visibilitychange']) {
                await open(how);
                await pageGoesAway(page, how);
                await closed(`after ${how}`);
            }
            await open('before a phase change');
            await page.click('#btn-morning-continue');
            await page.waitForSelector('#screen-day:not(.hidden)');
            await page.click('#btn-undo');
            await page.waitForSelector('#screen-morning:not(.hidden)');
            await closed('after the phase changed and came back');
        }, { lang: 'en' });
    });
});

describe('the night screen shows nothing about what was chosen', () => {
    it('fa: after each step only "done" is marked, no name is picked or repeated, not on the next step and not after the night', async () => {
        await game(async (page) => {
            const lang = 'fa';
            const players = await startGame(page, lang, 8);
            const c = cast(players);
            const chosen = [c.citizens[0], c.citizens[1], c.team[0]];
            const nothingAbout = async (id, where) => {
                const name = nameOf(players, id);
                for (const selector of ['#night-steps', '#night-instruction', '#night-doctor-note', '#title-night', '#game-live']) {
                    assert.ok(!(await textIn(page, selector)).includes(name), `${where}: ${name} is in ${selector}`);
                }
                assert.deepEqual(await pressedIds(page), [], `${where}: nothing is marked`);
            };
            for (let step = 0; step < 3; step++) {
                await pick(page, chosen[step]);
                assert.deepEqual(await pressedIds(page), [chosen[step]]);
                await page.click('#btn-night-confirm');
                if (step < 2) {
                    assert.deepEqual((await stepStatuses(page)).slice(0, step + 1), Array(step + 1).fill('done'));
                    await nothingAbout(chosen[step], `after step ${step + 1}`);
                    assert.equal(await page.isDisabled('#btn-night-confirm'), true);
                }
            }
            // Every step is recorded and the night waits: the one name on screen is the detective's answer, in the moderator box.
            assert.equal(await screenNow(page), 'night');
            assert.equal(await nightIsReady(page), true);
            for (const id of chosen.slice(0, 2)) {
                const name = nameOf(players, id);
                for (const selector of ['#night-steps', '#night-ready', '#night-detective', '#title-night', '#game-live', '#night-instruction']) assert.ok(!(await textIn(page, selector)).includes(name), `${name} is in ${selector}`);
            }
            assert.ok((await text(page, '#night-detective-answer')).includes(nameOf(players, chosen[2])), 'the answer names the checked player');
            assert.ok(!(await textIn(page, '#game-live')).includes(nameOf(players, chosen[2])), 'the live line does not');
            await endNight(page);
            // The night screen is no longer showing: what it holds names nobody, picks nobody and has no answer left.
            for (const id of chosen) {
                const name = nameOf(players, id);
                assert.ok(!(await textIn(page, '#night-steps')).includes(name));
                assert.ok(!(await textIn(page, '#night-detective')).includes(name));
            }
            assert.equal(await text(page, '#night-detective-answer'), '');
            assert.deepEqual(await pressedIds(page), []);
        });
    });
});

describe('a double tap on "Hide and pass on"', () => {
    it('a real double click shows no second card, and nobody is skipped', async () => {
        await game(async (page) => {
            await dealGame(page, 'fa', 8);
            const rect = (selector) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }, selector);
            let doubled = 0;
            for (let k = 0; k < 7; k++) {
                const gate = await rect('#btn-reveal-show');
                await page.click('#btn-reveal-show');
                const hide = await rect('#btn-reveal-hide');
                await lookAtCard(page); // the player looks at the card first: a hide in its first 800 ms is the other kind of double tap
                // From the second gate on every gate has the same layout (names of the same length), so this gate's button
                // is where the next one will be: a point on both is where the second tap of a double tap lands.
                const top = Math.max(gate.top, hide.top);
                const bottom = Math.min(gate.bottom, hide.bottom);
                if (k >= 1 && bottom - top > 10) {
                    const x = (Math.max(gate.left, hide.left) + Math.min(gate.right, hide.right)) / 2;
                    const y = (top + bottom) / 2;
                    await page.mouse.dblclick(x, y);
                    await page.waitForSelector('#reveal-gate:not(.hidden)');
                    assert.equal(await page.locator('#reveal-card-body > *').count(), 0, `player ${k + 1}: the second tap showed no card`);
                    await assertNoRoleInPage(page, `after the double click on card ${k + 1}`);
                    assert.equal((await savedState(page)).reveal.index, k + 1, 'exactly one player was passed on');
                    assert.equal(await page.isHidden('#reveal-card'), true);
                    doubled++;
                } else {
                    await page.click('#btn-reveal-hide');
                }
                await handOff(page);
            }
            assert.ok(doubled >= 2, `the double click was tried on ${doubled} cards that overlap the next gate's button (the test must try it)`);
        });
    });

    it('en: on the last card the second tap lands on the first night and does nothing there', async () => {
        await game(async (page) => {
            await dealGame(page, 'en', 6, { godfather: false });
            for (let k = 0; k < 5; k++) {
                await page.click('#btn-reveal-show');
                await lookAtCard(page);
                await page.click('#btn-reveal-hide');
                await handOff(page);
            }
            await page.click('#btn-reveal-show');
            await lookAtCard(page);
            const hide = await page.evaluate(() => { const r = document.querySelector('#btn-reveal-hide').getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; });
            await page.mouse.dblclick(hide.x, hide.y);
            await page.waitForSelector('#screen-night:not(.hidden)');
            // Whatever the second tap landed on (a name of the list, a button), it did nothing.
            assert.deepEqual(await pressedIds(page), [], 'no name was picked by the second tap');
            assert.equal(await page.locator('#players-list .player-role').count(), 0, 'no role was shown');
            assert.equal(await page.isDisabled('#btn-night-confirm'), true);
            assert.equal(await actionCount(page), 0);
            await assertNoRoleInPage(page, 'first night after a double tap');
            // Later (the guard has run out) the same button works.
            await handOff(page);
            await page.click(`#night-targets button >> nth=0`);
            assert.equal((await pressedIds(page)).length, 1);
        }, { lang: 'en' });
    });

    it('the boundary in the browser: 799 ms after a card was hidden a press is ignored, at 800 ms it is accepted', async () => {
        await game(async (page) => {
            await dealGame(page, 'en', 6, { godfather: false });
            await page.click('#btn-reveal-show');
            await lookAtCard(page);
            await page.clock.pauseAt(Date.now() + 60_000); // the clock stands still from here: it moves only when told
            await page.click('#btn-reveal-hide', { noWaitAfter: true, force: true, timeout: 5000 });
            const press = () => page.evaluate(() => document.getElementById('btn-reveal-show').click());
            const cardShown = () => page.evaluate(() => !document.getElementById('reveal-card').classList.contains('hidden'));
            await press();
            assert.equal(await cardShown(), false, '0 ms');
            await page.clock.runFor(GUARD_MS - 1);
            await press();
            assert.equal(await cardShown(), false, '799 ms: ignored');
            await page.clock.runFor(1);
            await press();
            assert.equal(await cardShown(), true, '800 ms: accepted');
        }, { lang: 'en' });
    });
});

describe('the reverse double tap: "I am {name}" and, a few ms later, "Hide and pass on"', () => {
    for (const lang of ['fa', 'en']) {
        it(`${lang}: a real double click on "I am {name}" leaves the card on screen and the reveal index unchanged; a later single click on "Hide and pass on" works`, async () => {
            await game(async (page) => {
                const players = await dealGame(page, lang, 8);
                const rect = (selector) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }, selector);
                const cardOnScreen = async () => !(await page.isHidden('#reveal-card'));
                let doubled = 0;
                for (let k = 0; k < 8; k++) {
                    // Where this player's card has its "Hide and pass on": show the card once, measure it, and put it away again
                    // (the page going out of sight gives the same player's gate back, and the same card again at the next "I am").
                    const gate = await rect('#btn-reveal-show');
                    await page.click('#btn-reveal-show');
                    await page.waitForSelector('#reveal-card:not(.hidden)');
                    const hide = await rect('#btn-reveal-hide');
                    await pageGoesAway(page, 'pagehide');
                    await page.waitForSelector('#reveal-gate:not(.hidden)');
                    // A point on both buttons is where the second tap of a double tap on "I am" lands.
                    const top = Math.max(gate.top, hide.top);
                    const bottom = Math.min(gate.bottom, hide.bottom);
                    const left = Math.max(gate.left, hide.left);
                    const right = Math.min(gate.right, hide.right);
                    if (bottom - top > 10 && right - left > 10) {
                        await page.mouse.dblclick((left + right) / 2, (top + bottom) / 2);
                        await page.waitForSelector('#reveal-card:not(.hidden)');
                        assert.equal(await cardOnScreen(), true, `${lang}, player ${k + 1}: the card is still on screen after the double click`);
                        assert.equal(await page.isHidden('#reveal-gate'), true, `player ${k + 1}: no gate`);
                        assert.equal((await readCard(page)).role, roleName(lang, players[k].role), `player ${k + 1}: it is their card`);
                        assert.equal((await savedState(page)).reveal.index, k, `player ${k + 1}: nobody was passed on`);
                        doubled++;
                        // A later single click works: the page clock runs past the guard window.
                        await page.clock.runFor(GUARD_MS);
                    } else {
                        await page.click('#btn-reveal-show');
                        await lookAtCard(page);
                    }
                    await page.click('#btn-reveal-hide');
                    if (k < 7) {
                        await page.waitForSelector('#reveal-gate:not(.hidden)');
                        assert.equal((await savedState(page)).reveal.index, k + 1, `player ${k + 1}: exactly one player was passed on`);
                    } else {
                        await page.waitForSelector('#screen-night:not(.hidden)');
                    }
                    await assertNoRoleInPage(page, `${lang}, after card ${k + 1}`);
                    await handOff(page);
                }
                assert.ok(doubled >= 4, `${lang}: the double click was tried on ${doubled} cards whose button overlaps the gate's (the test must try it)`);
                assert.equal(await screenNow(page), 'night');
            }, { lang });
        });
    }

    it('the boundary in the browser: 799 ms after a card was shown a press of "Hide and pass on" is ignored, at 800 ms it is accepted', async () => {
        await game(async (page) => {
            await dealGame(page, 'en', 6, { godfather: false });
            await page.clock.pauseAt(Date.now() + 60_000); // the clock stands still from here: it moves only when told
            const press = (id) => page.evaluate((i) => document.getElementById(i).click(), id);
            const cardShown = () => page.evaluate(() => !document.getElementById('reveal-card').classList.contains('hidden'));
            await press('btn-reveal-show');
            assert.equal(await cardShown(), true);
            const before = await savedRecord(page);
            await press('btn-reveal-hide');
            assert.equal(await cardShown(), true, '0 ms: ignored');
            await page.clock.runFor(GUARD_MS - 1);
            await press('btn-reveal-hide');
            assert.equal(await cardShown(), true, '799 ms: ignored');
            assert.equal(await page.locator('#reveal-card-body > *').count() > 0, true, 'the role is still in the page');
            assert.deepEqual(await savedRecord(page), before, 'nothing was saved by the ignored presses');
            await page.clock.runFor(1);
            await press('btn-reveal-hide');
            assert.equal(await cardShown(), false, '800 ms: accepted');
            assert.equal((await savedState(page)).reveal.index, 1);
        }, { lang: 'en' });
    });
});

describe('a night and a vote with the keyboard only', () => {
    it('fa: Tab, Space and Enter play a night and a vote; the focus goes to the heading and one live line says where the game is', async () => {
        await game(async (page) => {
            const lang = 'fa';
            await startGame(page, lang, 8);
            const tabTo = async (selector, limit = 40) => {
                for (let i = 0; i < limit; i++) {
                    if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return;
                    await page.keyboard.press('Tab');
                }
                assert.fail(`Tab does not reach ${selector}`);
            };
            const live = () => page.textContent('#game-live');
            assert.equal(await activeId(page), 'title-night', 'the first night puts the focus on its heading');
            assert.equal(await live(), say(lang, 'game.live.night', { heading: say(lang, 'game.heading.night', { n: digits(1, lang) }), step: say(lang, 'night.step.mafia.name') }));

            for (const [step, next] of [['mafia', 'doctor'], ['doctor', 'detective'], ['detective', null]]) {
                await tabTo('#night-targets button');
                await page.keyboard.press('Space');
                assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-pressed')), 'true', `${step}: Space picks a name`);
                assert.equal(await page.isDisabled('#btn-night-confirm'), false);
                await tabTo('#btn-night-confirm');
                await page.keyboard.press('Enter');
                if (next) {
                    await page.waitForFunction((s) => document.querySelector('#night-steps [data-status="current"]')?.dataset.step === s, next);
                    assert.equal(await activeId(page), 'title-night', `after ${step} the focus is on the heading`);
                    assert.equal(await live(), say(lang, 'game.live.night', { heading: say(lang, 'game.heading.night', { n: digits(1, lang) }), step: say(lang, `night.step.${next}.name`) }));
                }
            }
            // Every step is recorded: the focus goes back to the heading, the live line says the night is ready, and the
            // End button is reached with the keyboard.
            await page.waitForSelector('#night-ready:not(.hidden)');
            assert.equal(await activeId(page), 'title-night', 'ready to end: the focus is on the heading');
            assert.equal(await live(), say(lang, 'game.live.nightReady', { heading: say(lang, 'game.heading.night', { n: digits(1, lang) }) }));
            assert.equal(await page.isVisible('#night-detective'), true, 'the detective\'s answer is on screen');
            await tabTo('#btn-night-end');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-morning:not(.hidden)');
            assert.equal(await activeId(page), 'title-morning');
            assert.equal(await live(), say(lang, 'game.heading.morning', { n: digits(1, lang) }));
            // The notes open and close with the keyboard (aria-expanded follows), then Continue.
            await tabTo('#btn-morning-notes');
            await page.keyboard.press('Enter');
            assert.equal(await page.getAttribute('#btn-morning-notes', 'aria-expanded'), 'true');
            await page.keyboard.press('Enter');
            assert.equal(await page.getAttribute('#btn-morning-notes', 'aria-expanded'), 'false');
            await tabTo('#btn-morning-continue');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-day:not(.hidden)');
            assert.equal(await activeId(page), 'title-day');

            // The first vote: a plus button keeps the focus while it is pressed (the row is updated in place). Seven or eight
            // are alive, so the quorum is 4 either way; four presses reach it and the row is marked.
            assert.equal(await page.textContent('#day-quorum'), say(lang, 'day.quorum', { n: digits(4, lang) }));
            await tabTo('.stepper-plus:not(:disabled)');
            const label = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
            assert.ok(label.length > 0, 'a stepper button has a name');
            const rowCount = () => page.evaluate(() => document.activeElement.closest('li').querySelector('.stepper-count').textContent);
            await page.keyboard.press('Space');
            await page.keyboard.press('Space');
            assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), label, 'the focus stays on the button');
            assert.equal(await rowCount(), digits(2, lang));
            assert.equal(await page.evaluate(() => document.activeElement.closest('li').classList.contains('is-reached')), false, 'two is not the quorum');
            await page.keyboard.press('Space');
            await page.keyboard.press('Space');
            assert.equal(await rowCount(), digits(4, lang));
            assert.equal(await page.evaluate(() => document.activeElement.closest('li').classList.contains('is-reached')), true, 'four reaches it');
            assert.equal(await page.evaluate(() => document.activeElement.closest('li').querySelector('.vote-reached').textContent), say(lang, 'vote.reached'));
            await tabTo('#btn-vote-close');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-defense:not(.hidden)');
            assert.equal(await activeId(page), 'title-defense');
            assert.equal(await live(), say(lang, 'game.heading.defense', { n: digits(1, lang) }));
            assert.equal(await page.locator('#defense-list li').count(), 1);

            // The defense, then the second vote: the same stepper, only the defender in it.
            await tabTo('#btn-defense-continue');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-revote:not(.hidden)');
            assert.equal(await activeId(page), 'title-revote');
            assert.equal(await live(), say(lang, 'game.heading.revote', { n: digits(1, lang) }));
            assert.equal(await page.locator('#revote-list li').count(), 1);
            assert.equal(await page.textContent('#revote-quorum'), say(lang, 'day.quorum', { n: digits(4, lang) }));
            await tabTo('#revote-list .stepper-plus:not(:disabled)');
            for (let i = 0; i < 4; i++) await page.keyboard.press('Space');
            assert.equal(await rowCount(), digits(4, lang));
            await tabTo('#btn-revote-close');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-dusk:not(.hidden)');
            assert.equal(await activeId(page), 'title-dusk');
            assert.equal(await page.locator('#players-list .player-row.is-dead').count() >= 1, true);
            await tabTo('#btn-dusk-continue');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-night:not(.hidden)');
            assert.equal(await activeId(page), 'title-night');
            assert.equal(await page.textContent('#title-night'), say(lang, 'game.heading.night', { n: digits(2, lang) }));
            // Undo is reachable and works from the keyboard.
            await tabTo('#btn-undo', 60);
            await page.keyboard.press('Enter');
            await page.waitForSelector('#screen-dusk:not(.hidden)');
            assert.equal(await activeId(page), 'title-dusk');
        });
    });

    it('every control of a game screen has an accessible name from the catalog', async () => {
        await game(async (page) => {
            const lang = 'en';
            const players = await startGame(page, lang, 8);
            const c = cast(players);
            const unnamed = () =>
                page.evaluate(() => {
                    const out = [];
                    for (const el of document.querySelectorAll('#main-content-root button, #main-content-root summary, #main-content-root [role="region"], #main-content-root ul[aria-label]')) {
                        if (el.closest('.hidden') || el.closest('.screen-view.hidden')) continue;
                        const label = el.getAttribute('aria-label') || el.textContent.trim() || (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby')).textContent.trim());
                        if (!label) out.push(`${el.tagName}#${el.id}.${el.className}`);
                    }
                    return out;
                });
            assert.deepEqual(await unnamed(), [], 'night');
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: c.team[0] });
            await page.click('#btn-morning-notes');
            assert.deepEqual(await unnamed(), [], 'morning');
            await toDay(page);
            assert.deepEqual(await unnamed(), [], 'day');
            const plusNames = await page.locator('.stepper-plus').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
            assert.equal(plusNames.length, 7);
            const alive = players.map((p, i) => ({ id: `p${i + 1}`, name: p.name })).filter((p) => p.id !== c.citizens[0]);
            assert.deepEqual(plusNames.map(plain), alive.map((p) => say(lang, 'day.vote.plus', { name: p.name })));
            await castVotes(page, { [c.citizens[1]]: 4 });
            assert.deepEqual(await unnamed(), [], 'defense');
            await toSecondVote(page);
            assert.deepEqual(await unnamed(), [], 'second vote');
            const defenderPlus = await page.locator('#revote-list .stepper-plus').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
            assert.deepEqual(defenderPlus.map(plain), [say(lang, 'day.vote.plus', { name: nameOf(players, c.citizens[1]) })]);
            await castSecondVotes(page, {});
            assert.deepEqual(await unnamed(), [], 'dusk');
        }, { lang: 'en' });
    });
});

describe('the language during the game', () => {
    it('fa: the switch does nothing on any game screen, and works again after "new game"', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'fa', 8);
            const c = cast(players);
            const tryEnglish = async (where) => {
                await page.evaluate(() => document.getElementById('btn-lang-en').click());
                assert.equal(await page.evaluate(() => document.documentElement.lang), 'fa', where);
                assert.equal(await page.evaluate(() => localStorage.getItem('mafia_lang')), null, where);
                assert.equal(await page.isVisible('#btn-lang-en'), false, `${where}: not on screen`);
            };
            await tryEnglish('night');
            await playNightSteps(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: c.team[0] });
            await tryEnglish('night, ready to end');
            await endNight(page);
            await tryEnglish('morning');
            await toDay(page);
            await tryEnglish('day');
            await castVotes(page, { [c.team[0]]: 4 });
            await tryEnglish('defense');
            await toSecondVote(page);
            await tryEnglish('second vote');
            await castSecondVotes(page, { [c.team[0]]: 4 });
            await tryEnglish('dusk');
            await fromDusk(page);
            await tryEnglish('night 2');
            await page.click('#btn-new-game');
            await page.waitForSelector('#confirm-modal:not(.hidden)');
            await page.click('#btn-confirm-yes');
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-lang-en');
            assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
        });
    });

    it('en: from the end screen "new game" frees the switch too', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8);
            const c = cast(players);
            for (let night = 0; night < 4; night++) {
                await playNight(page, { mafia: c.citizens[night], doctor: c.detective, detective: c.team[0] });
                if (night === 3) break;
                await toDay(page);
                await castVotes(page, {});
                await fromDusk(page);
            }
            await page.click('#btn-morning-continue');
            await page.waitForSelector('#screen-ended:not(.hidden)');
            await page.evaluate(() => document.getElementById('btn-lang-fa').click());
            assert.equal(await page.evaluate(() => document.documentElement.lang), 'en', 'locked on the end screen');
            await page.click('#btn-ended-new-game');
            await page.waitForSelector('#screen-welcome:not(.hidden)');
            await page.click('#btn-lang-fa');
            assert.equal(await page.evaluate(() => document.documentElement.lang), 'fa');
        }, { lang: 'en' });
    });
});
