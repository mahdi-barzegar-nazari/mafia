/**
 * The rules fix after the first playtest, in a real Chromium at 360x740 against the PRODUCTION build, in Persian and
 * English. The roles are the ones the game dealt (read from the saved game in localStorage), so the test chooses its
 * targets and its votes from them:
 *
 *  - the mafia's list of targets never holds a member of the mafia team (the mafia, the godfather), also on a later
 *    night and in a 20-player game;
 *  - the night does not end by itself: after the last step an "End the night" button appears, the detective's answer
 *    ("{name} is mafia" / "{name} is not mafia", the godfather reading as not mafia) is on screen from the moment it is
 *    recorded until the night ends, and is nowhere in the page afterwards;
 *  - a night whose last role is dead is ready to end after the last living step, with the pause line and no answer;
 *  - the defense switch off: a unique top count at the quorum is out at once, and a tie at the top goes to a defense;
 *  - the stepper stops at (living - 1) votes for each player, with no total, and marks a player at the quorum;
 *  - a reload in the night that is ready to end, in the defense, in the second vote and at the dusk of it restores the
 *    same screen.
 * The vote tree itself (nobody at the quorum, a defense and a second vote that eliminates, a tie, below the quorum)
 * is played in play-through.test.mjs; undo, the keyboard and the language lock are in play-chrome.test.mjs; the layout
 * of every screen is in play-layout-*.test.mjs.
 * Requires: npm install && npx playwright install chromium
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp } from './helpers/app.mjs';
import { assertFitsPhone, assertNotInPage, castSecondVotes, castVotes, chooseTarget, digits, endNight, fromDusk, idsWithRole, nightIsReady, offeredIds, playNight, playNightSteps, roleName, say, screenNow, startGame, stepStatuses, textIn, toDay, toSecondVote, voteOut, withGame } from './helpers/game.mjs';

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
const plain = (value) => value.replace(/[\u2068\u2069]/g, '');
const isolated = (name) => `\u2068${name}\u2069`;
const text = async (page, selector) => plain(await textIn(page, selector));
const nameOf = (players, id) => players[Number(id.slice(1)) - 1].name;
const resume = async (page) => {
    await page.reload();
    await page.waitForSelector('#screen-welcome:not(.hidden)');
    await page.click('#btn-resume-game');
    await page.waitForSelector('#screen-welcome.hidden', { state: 'attached' });
};

function cast(players) {
    const team = idsWithRole(players, 'godfather', 'mafia');
    return { team, godfather: idsWithRole(players, 'godfather')[0], mafia: idsWithRole(players, 'mafia'), doctor: idsWithRole(players, 'doctor')[0], detective: idsWithRole(players, 'detective')[0], citizens: idsWithRole(players, 'citizen') };
}
const idsOf = (players) => players.map((_, i) => `p${i + 1}`);

for (const lang of ['fa', 'en']) {
    describe(`the mafia's list of targets (${lang})`, () => {
        it('never holds a member of the mafia team: the list is exactly the living players who are not on it', async () => {
            await game(
                async (page) => {
                    const players = await startGame(page, lang, 8); // two on the team, one of them the godfather
                    const c = cast(players);
                    assert.equal(c.team.length, 2);
                    assert.deepEqual(await offeredIds(page), idsOf(players).filter((id) => !c.team.includes(id)));
                    const listed = await text(page, '#night-targets');
                    for (const id of c.team) assert.ok(!listed.includes(nameOf(players, id)), `${nameOf(players, id)} is on the team and is not offered`);
                    for (const id of idsOf(players).filter((x) => !c.team.includes(x))) assert.ok(listed.includes(nameOf(players, id)), `${nameOf(players, id)} is offered`);
                    await assertFitsPhone(page, 'the mafia step');

                    // Night 2, after one of the team was voted out (and a citizen was killed): neither the dead nor the last member.
                    const [a, b] = c.team;
                    await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: a });
                    await toDay(page);
                    await voteOut(page, a);
                    await fromDusk(page);
                    assert.deepEqual(await offeredIds(page), idsOf(players).filter((id) => ![c.citizens[0], a, b].includes(id)));
                },
                { lang }
            );
        });
    });
}

describe('the mafia\'s list of targets, other sizes and options', () => {
    it('en: without the godfather the two plain mafia are not offered either', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'en', 8, { godfather: false });
            const c = cast(players);
            assert.equal(c.mafia.length, 2);
            assert.equal(c.godfather, undefined);
            assert.deepEqual(await offeredIds(page), idsOf(players).filter((id) => !c.mafia.includes(id)));
        }, { lang: 'en' });
    });

    it('fa: in a game of 20 the six on the team are not offered: fourteen names', async () => {
        await game(async (page) => {
            const players = await startGame(page, 'fa', 20);
            const c = cast(players);
            assert.equal(c.team.length, 6);
            const offered = await offeredIds(page);
            assert.equal(offered.length, 14);
            assert.ok(offered.every((id) => !c.team.includes(id)));
            await assertFitsPhone(page, '20 players, the mafia step');
        });
    });
});

for (const lang of ['fa', 'en']) {
    describe(`the end of the night and the detective's answer (${lang})`, () => {
        it('the night waits after its last step; the answer is on screen from the check until the night ends, and then nowhere in the page', async () => {
            await game(
                async (page) => {
                    const players = await startGame(page, lang, 8);
                    const c = cast(players);
                    const answerFor = (id) => {
                        const mafia = players[Number(id.slice(1)) - 1].role === 'mafia';
                        return say(lang, mafia ? 'night.detective.mafia' : 'night.detective.innocent', { name: isolated(nameOf(players, id)) });
                    };
                    const [plainMafia] = c.mafia;
                    const sentences = [];

                    // Before the check: no box, no End button.
                    await chooseTarget(page, c.citizens[0]);
                    await chooseTarget(page, c.citizens[1]);
                    assert.equal(await page.isVisible('#night-detective'), false, 'no answer before the check');
                    assert.equal(await page.isVisible('#btn-night-end'), false, 'no End button before the last step');
                    assert.equal(await text(page, '#night-detective-answer'), '');

                    // The check: the night does NOT end by itself.
                    await chooseTarget(page, plainMafia);
                    assert.equal(await screenNow(page), 'night');
                    assert.equal(await nightIsReady(page), true);
                    assert.deepEqual(await stepStatuses(page), ['done', 'done', 'done']);
                    assert.equal(await page.locator('#night-targets button').count(), 0, 'no list of names while only the end is left');
                    assert.equal(await page.isVisible('#btn-night-end'), true);
                    assert.equal(await page.textContent('#btn-night-end'), say(lang, 'night.end'));
                    assert.equal(await page.isVisible('#night-detective'), true);
                    assert.equal(await page.textContent('#night-detective-answer'), answerFor(plainMafia));
                    assert.equal(await page.textContent('#night-detective-title'), say(lang, 'night.detective.title'));
                    assert.ok((await page.textContent('#night-detective')).includes(say(lang, 'night.detective.hint')), 'the hint to signal the detective');
                    sentences.push(answerFor(plainMafia));
                    await assertFitsPhone(page, 'the night ready to end, with the answer');

                    // Nothing else about the targets is on the screen: not the kill, not the save.
                    const shownNight = await text(page, '#screen-night');
                    for (const id of [c.citizens[0], c.citizens[1]]) assert.ok(!shownNight.includes(nameOf(players, id)), `${nameOf(players, id)} must not be on the night screen`);
                    assert.ok(!(await text(page, '#game-live')).includes(nameOf(players, plainMafia)), 'the live line does not carry the answer');
                    assert.ok(!(await page.textContent('#btn-night-confirm')).trim(), 'no "Confirm: {name}" is left on the confirm button');

                    // Time does not end it either: ten minutes later it is the same night.
                    await page.clock.fastForward(10 * 60 * 1000);
                    assert.equal(await screenNow(page), 'night');
                    assert.equal(await page.isVisible('#night-detective'), true);

                    // End the night: the morning, with the answer taken out of the page.
                    await endNight(page);
                    assert.equal(await page.isVisible('#night-detective'), false);
                    assert.equal(await page.textContent('#night-detective-answer'), '', 'the sentence is not left in a hidden element');
                    for (const sentence of sentences) await assertNotInPage(page, sentence, 'after the night ended');
                    // The moderator notes keep the detective line, in their own words.
                    await page.click('#btn-morning-notes');
                    const notes = (await page.locator('#morning-notes-list li').allTextContents()).map(plain);
                    assert.deepEqual(notes, [say(lang, 'morning.note.check.mafia', { name: nameOf(players, plainMafia) })]);
                },
                { lang }
            );
        });

        it('says "not mafia" for the godfather and for a citizen, in the same words', async () => {
            await game(
                async (page) => {
                    const players = await startGame(page, lang, 8);
                    const c = cast(players);
                    assert.ok(c.godfather, 'the game has a godfather');
                    await playNightSteps(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: c.godfather });
                    assert.equal(await page.textContent('#night-detective-answer'), say(lang, 'night.detective.innocent', { name: isolated(nameOf(players, c.godfather)) }));
                    await endNight(page);
                    await toDay(page);
                    await castVotes(page, {});
                    await fromDusk(page);
                    await playNightSteps(page, { mafia: c.citizens[1], doctor: c.citizens[2], detective: c.citizens[3] });
                    assert.equal(await page.textContent('#night-detective-answer'), say(lang, 'night.detective.innocent', { name: isolated(nameOf(players, c.citizens[3])) }));
                    await endNight(page);
                },
                { lang }
            );
        });
    });
}

describe('a night whose last role is dead', () => {
    it('en: it is ready to end after the last living step, with the pause line of the detective and no answer box', async () => {
        await game(async (page) => {
            const lang = 'en';
            const players = await startGame(page, lang, 8);
            const c = cast(players);
            await playNight(page, { mafia: c.detective, doctor: c.citizens[0], detective: c.team[0] }); // the detective dies in the night
            await toDay(page);
            await castVotes(page, {});
            await fromDusk(page);
            assert.deepEqual(await stepStatuses(page), ['current', 'waiting', 'nobody']);
            await chooseTarget(page, c.citizens[1]);
            await chooseTarget(page, c.citizens[2]);
            assert.equal(await screenNow(page), 'night', 'still the night: nobody to wait for, but the moderator ends it');
            assert.equal(await nightIsReady(page), true);
            assert.deepEqual(await stepStatuses(page), ['done', 'done', 'nobody']);
            assert.equal(await page.locator('#night-steps li .step-pause').first().textContent(), say(lang, 'night.pause.detective'), 'the pause line is on screen');
            assert.equal(await page.isVisible('#night-detective'), false, 'no detective, no answer');
            await assertFitsPhone(page, 'night ready to end, detective dead');
            await endNight(page);
        }, { lang: 'en' });
    });
});

describe('the rule "defense before elimination" switched off', () => {
    it('en: the switch is saved in the rules and listed; a unique top count at the quorum is out at once, with no defense', async () => {
        await game(async (page) => {
            const lang = 'en';
            const players = await startGame(page, lang, 8, { defense: false });
            const c = cast(players);
            const rules = (await page.evaluate(() => JSON.parse(localStorage.getItem('mafia_full_state_master')).state.game.setup.rules));
            assert.equal(rules.defense, false);
            assert.ok((await page.locator('#rules-list li').allTextContents()).includes(say(lang, 'game.rule.defense.off')));
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[0], detective: c.team[0] }); // saved: eight are alive, the quorum is 4
            await toDay(page);
            await castVotes(page, { [c.citizens[1]]: 5, [c.citizens[2]]: 4, [c.citizens[3]]: 3 });
            assert.equal(await screenNow(page), 'dusk', 'a unique top: no defense');
            assert.equal(await text(page, '#dusk-result'), say(lang, 'dusk.eliminated.role', { name: nameOf(players, c.citizens[1]), role: roleName(lang, 'citizen'), count: 5 }));
            assert.equal(await page.locator('#players-list .player-row.is-dead').count(), 1);
        }, { lang: 'en' });
    });

    it('fa: a tie at the top goes to the defense with only the tied players, and the second vote decides', async () => {
        await game(async (page) => {
            const lang = 'fa';
            const players = await startGame(page, lang, 8, { defense: false });
            const c = cast(players);
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[0], detective: c.team[0] });
            await toDay(page);
            await castVotes(page, { [c.citizens[1]]: 5, [c.citizens[2]]: 5, [c.citizens[3]]: 4 });
            assert.equal(await screenNow(page), 'defense');
            assert.deepEqual((await page.locator('#defense-list .defender-name').allTextContents()).map(plain), [nameOf(players, c.citizens[1]), nameOf(players, c.citizens[2])], 'the third player reached the quorum but is not at the top');
            assert.deepEqual((await page.locator('#defense-list .defender-votes').allTextContents()).map(plain), [say(lang, 'defense.votes.other', { count: digits(5, lang) }), say(lang, 'defense.votes.other', { count: digits(5, lang) })]);
            await toSecondVote(page);
            assert.equal(await page.locator('#revote-list li').count(), 2);
            await castSecondVotes(page, { [c.citizens[1]]: 4, [c.citizens[2]]: 6 });
            assert.equal(await text(page, '#dusk-result'), say(lang, 'dusk.eliminated.role', { name: nameOf(players, c.citizens[2]), role: roleName(lang, 'citizen'), count: digits(6, lang) }));
        });
    });
});

describe('the stepper of the vote', () => {
    it('en: a player stops at living - 1 votes (7 of 8), there is no total, and a player at the quorum is marked', async () => {
        await game(async (page) => {
            const lang = 'en';
            const players = await startGame(page, lang, 8);
            const c = cast(players);
            await playNight(page, { mafia: c.citizens[0], doctor: c.citizens[0], detective: c.team[0] }); // eight are alive
            await toDay(page);
            assert.equal(await text(page, '#day-quorum'), say(lang, 'day.quorum', { n: 4 }));
            const row = (id) => `#vote-list li[data-id="${id}"]`;
            const target = c.citizens[1];
            for (let i = 0; i < 3; i++) await page.click(`${row(target)} .stepper-plus`);
            assert.equal(await page.isVisible(`${row(target)} .vote-reached`), false, '3 of 4: not reached');
            await page.click(`${row(target)} .stepper-plus`);
            assert.equal(await page.isVisible(`${row(target)} .vote-reached`), true, '4: the quorum');
            assert.equal(await text(page, `${row(target)} .vote-reached`), say(lang, 'vote.reached'));
            assert.equal(await page.locator('#vote-list li.is-reached').count(), 1, 'only that one');
            for (let i = 0; i < 3; i++) await page.click(`${row(target)} .stepper-plus`);
            assert.equal(await text(page, `${row(target)} .stepper-count`), '7', 'nobody votes for himself: 7 of 8 at the most');
            assert.equal(await page.isDisabled(`${row(target)} .stepper-plus`), true);
            assert.equal(await page.isDisabled(`${row(c.citizens[2])} .stepper-plus`), false, 'another player\'s votes do not use up the room');
            // Every player at 7: 56 votes from eight players, and the vote can still be closed.
            for (const id of idsOf(players).filter((x) => x !== c.citizens[0])) {
                while ((await text(page, `${row(id)} .stepper-count`)) !== '7') await page.click(`${row(id)} .stepper-plus`);
            }
            assert.equal(await page.locator('#vote-list .stepper-plus:disabled').count(), 7, 'every plus is off at 7');
            await assertFitsPhone(page, 'day, everybody at 7');
            await page.click('#btn-vote-close');
            await page.waitForSelector('#screen-defense:not(.hidden)');
            assert.equal(await page.locator('#defense-list li').count(), 7, 'all seven who live reached the quorum');
            assert.equal(await text(page, '#defense-list li .defender-votes'), '7 votes');
            await toSecondVote(page);
            await page.click('#btn-revote-close'); // nobody counted: below the quorum
            await page.waitForSelector('#screen-dusk:not(.hidden)');
            assert.equal(await text(page, '#dusk-result'), say(lang, 'dusk.belowQuorumAfterDefense', { count: 0, quorum: 4 }));
        }, { lang: 'en' });
    });
});

for (const lang of ['fa', 'en']) {
    describe(`a reload in the new phases (${lang})`, () => {
        it('the night ready to end, the defense, the second vote and the dusk of it come back as they were', async () => {
            await game(
                async (page) => {
                    const players = await startGame(page, lang, 8);
                    const c = cast(players);
                    const a = c.team[0];
                    const answer = say(lang, 'night.detective.mafia', { name: isolated(nameOf(players, a)) });
                    const innocent = say(lang, 'night.detective.innocent', { name: isolated(nameOf(players, a)) });

                    // the night ready to end: the End button and the same answer
                    await playNightSteps(page, { mafia: c.citizens[0], doctor: c.citizens[1], detective: a });
                    const expected = await page.textContent('#night-detective-answer');
                    assert.ok(expected === answer || expected === innocent, 'the answer names the checked player (the godfather reads as not mafia)');
                    await resume(page);
                    assert.equal(await screenNow(page), 'night');
                    assert.equal(await nightIsReady(page), true);
                    assert.equal(await page.textContent('#night-detective-answer'), expected, 'the answer is back');
                    assert.equal(await page.locator('#night-targets button').count(), 0);
                    assert.ok(!(await page.textContent('#btn-night-confirm')).trim());
                    await endNight(page);
                    await toDay(page);

                    // the defense
                    await castVotes(page, { [a]: 4, [c.citizens[2]]: 5 });
                    assert.equal(await screenNow(page), 'defense');
                    const defenders = (await page.locator('#defense-list .defender-name').allTextContents()).map(plain);
                    assert.deepEqual(defenders, [nameOf(players, c.citizens[2]), nameOf(players, a)]);
                    await resume(page);
                    assert.equal(await screenNow(page), 'defense');
                    assert.equal(await text(page, '#title-defense'), say(lang, 'game.heading.defense', { n: digits(1, lang) }));
                    assert.deepEqual((await page.locator('#defense-list .defender-name').allTextContents()).map(plain), defenders);
                    assert.equal(await page.locator('#players-list .player-row.is-dead').count(), 1, 'nobody is out yet but the night\'s victim');

                    // the second vote: only the defenders, counted from zero
                    await toSecondVote(page);
                    await page.click(`#revote-list li[data-id="${a}"] .stepper-plus`);
                    await resume(page);
                    assert.equal(await screenNow(page), 'revote');
                    assert.equal(await text(page, '#revote-quorum'), say(lang, 'day.quorum', { n: digits(4, lang) }));
                    assert.equal(await page.locator('#revote-list li').count(), 2);
                    assert.ok((await page.locator('#revote-list .stepper-count').allTextContents()).every((n) => n === digits(0, lang)), 'the count is not saved: zero again');

                    // the dusk
                    await castSecondVotes(page, { [c.citizens[2]]: 4 });
                    const result = await text(page, '#dusk-result');
                    await resume(page);
                    assert.equal(await screenNow(page), 'dusk');
                    assert.equal(await text(page, '#dusk-result'), result);
                    assert.equal(result, say(lang, 'dusk.eliminated.role', { name: nameOf(players, c.citizens[2]), role: roleName(lang, 'citizen'), count: digits(4, lang) }));
                    assert.equal(await page.locator('#players-list .player-row.is-dead').count(), 2);
                },
                { lang }
            );
        });
    });
}
