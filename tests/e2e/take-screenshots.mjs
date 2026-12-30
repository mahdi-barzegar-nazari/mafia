/**
 * Takes the pictures of the screens of steps 3A and 3B (and of the rules fix: the night ready to end with the
 * detective's answer, the defense, the second vote, the outcomes of the dusk, the moderator timers: the form with its
 * overtime-debt switch (off until it is switched on), the day with its timer (also in overtime) and the defense with its
 * timer, and the per-player warnings: the players panel with its buttons and counts and the day with a marked player)
 * that are kept in tests/e2e/screenshots/ (not shipped: the build
 * copies only index.html, manifest.json, sw.js, css, js and assets). Run it by hand after a change to the look:
 *
 *   node tests/e2e/take-screenshots.mjs
 *
 * It builds the production site, opens it in Chromium at 360x740 in the dark default theme, once in Persian and once
 * in English, and writes `<lang>-<nn>-<screen>.png`. The roles are dealt from a fixed random source, so the same
 * game is dealt every time and a new picture differs from the old one only when the look has changed. It is not a
 * test (its name does not end in `.test.mjs`, so `npm run test:e2e` does not run it); the layout is checked by
 * game-flow.test.mjs, game-screens.test.mjs and play-layout.test.mjs. The game after the roles (the night, the
 * morning, the vote, the dusk, the end) is played through the real buttons with the roles read from the saved game.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PHONE, startApp } from './helpers/app.mjs';
import { castVotes, deal, endNight, fillNames, fromDusk, goSetup, handOff, idsWithRole, lookAtCard, makeNames, pick, playNight, playNightSteps, savedPlayers, setCount, setGodfather, setSwitch, toDay, toSecondVote, voteOut } from './helpers/game.mjs';
import { getState } from '../../js/game/engine.js';
import { timerPlan } from '../../js/ui/timerModel.js';
import { botGame, resumeOn } from './helpers/layoutRun.mjs';

const OUT = fileURLToPath(new URL('./screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const app = await startApp();
try {
    for (const lang of ['fa', 'en']) {
        const context = await app.browser.newContext({ viewport: PHONE, reducedMotion: 'reduce' });
        await context.clock.install(); // the hand-off guard (800 ms) is jumped over, not waited for
        await context.addInitScript((language) => {
            if (!sessionStorage.getItem('shot_seeded')) {
                sessionStorage.setItem('shot_seeded', '1');
                localStorage.setItem('mafia_lang', language);
                localStorage.setItem('mafia_selected_theme', 'default');
            }
            let seed = 20260101;
            crypto.getRandomValues = (array) => {
                for (let i = 0; i < array.length; i++) {
                    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                    array[i] = seed;
                }
                return array;
            };
        }, lang);
        const page = await context.newPage();
        let n = 0;
        const shot = async (name, options = {}) => {
            await page.waitForTimeout(250);
            await page.screenshot({ path: `${OUT}${lang}-${String(++n).padStart(2, '0')}-${name}.png`, ...options });
        };

        await page.goto(app.baseUrl);
        await page.waitForSelector('#screen-welcome:not(.hidden)');

        // A saved game makes the welcome screen offer "resume": deal one, reload, shoot, then start over.
        await goSetup(page);
        await deal(page);
        await page.reload();
        await page.waitForSelector('#btn-resume-game:not(.hidden)');
        await shot('welcome-with-resume');
        await page.click('#btn-resume-game');
        await page.waitForSelector('#reveal-gate:not(.hidden)');
        await page.click('#btn-reveal-back');
        await page.click('#btn-confirm-yes');
        await page.waitForSelector('#screen-setup:not(.hidden)');

        // The form: the top of it, the whole of it, a problem, the help dialog.
        await setCount(page, 8);
        await shot('setup');
        await shot('setup-whole-page', { fullPage: true });
        await setCount(page, 5);
        await page.locator('#godfather-hint').scrollIntoViewIfNeeded();
        await shot('setup-godfather-disabled');
        await setCount(page, 8);
        await page.fill('#setup-name-3', '');
        await page.click('#btn-deal');
        await page.waitForSelector('#toast-container .toast');
        await shot('setup-error');
        await page.fill('#setup-name-3', lang === 'fa' ? 'سارا' : 'Sara');
        await page.click('#btn-info-godfather');
        await page.waitForSelector('#info-modal:not(.hidden)');
        await shot('setup-help-dialog');
        await page.click('#btn-info-modal-close');
        await page.click('#btn-info-defense');
        await page.waitForSelector('#info-modal:not(.hidden)');
        await shot('setup-help-dialog-defense');
        await page.click('#btn-info-modal-close');

        // The reveal: the gate, then the card of the first member of the mafia (the godfather's, when there is one).
        await fillNames(page, makeNames(8, lang).map((name, i) => (i === 0 ? (lang === 'fa' ? 'علی' : 'Ali') : name)));
        await setGodfather(page, true);
        await deal(page);
        const players = await savedPlayers(page);
        const target = Math.max(0, players.findIndex((p) => p.role === 'godfather'));
        for (let i = 0; i < target; i++) {
            await page.click('#btn-reveal-show');
            await lookAtCard(page);
            await page.click('#btn-reveal-hide');
            await handOff(page);
        }
        await page.waitForSelector('#reveal-gate:not(.hidden)');
        await shot('reveal-gate');
        await page.click('#btn-reveal-show');
        await page.waitForSelector('#reveal-card:not(.hidden)');
        await shot('reveal-card-godfather');
        await lookAtCard(page);
        await page.click('#btn-reveal-hide');
        await handOff(page);
        for (let i = target + 1; i < players.length; i++) {
            await page.click('#btn-reveal-show');
            if (players[i].role === 'citizen' && i === players.findIndex((p) => p.role === 'citizen')) await shot('reveal-card-citizen');
            await lookAtCard(page);
            await page.click('#btn-reveal-hide');
            await handOff(page);
        }

        // The first night: the three steps, a name picked, the players panel with the roles and the rules.
        await page.waitForSelector('#screen-night:not(.hidden)');
        const ids = (...roles) => idsWithRole(players, ...roles);
        const [doctor] = ids('doctor');
        const [firstMafia, secondMafia] = ids('mafia', 'godfather');
        const citizens = ids('citizen');
        await shot('night-first-step');
        await pick(page, doctor);
        await shot('night-name-picked');
        await page.click('#btn-roles-toggle');
        await page.locator('#rules-details summary').click();
        await shot('night-players-roles-rules', { fullPage: true });
        await page.click('#btn-roles-toggle');
        await page.locator('#rules-details summary').click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await pick(page, doctor); // the same name again takes the pick back

        // The mafia take the doctor; the doctor saves a citizen; the detective checks a mafia member: the night is now ready
        // to end, with the detective's answer for the moderator on screen; then the morning.
        await playNightSteps(page, { mafia: doctor, doctor: citizens[0], detective: firstMafia });
        await shot('night-ready-detective-answer', { fullPage: true });
        await endNight(page);
        await shot('morning');
        await page.click('#btn-morning-notes');
        await shot('morning-moderator-notes');
        await toDay(page);

        // The first vote: one mafia member reaches the quorum (4 of 7 alive), a citizen has one vote; then the defense, the
        // second vote and the dusk.
        const plus = (id) => '#vote-list li[data-id="' + id + '"] .stepper-plus';
        for (let i = 0; i < 4; i++) await page.click(plus(firstMafia));
        await page.click(plus(citizens[1]));
        await shot('day-vote');
        await page.click('#btn-vote-close');
        await page.waitForSelector('#screen-defense:not(.hidden)');
        await shot('defense');
        await toSecondVote(page);
        for (let i = 0; i < 4; i++) await page.click('#revote-list li[data-id="' + firstMafia + '"] .stepper-plus');
        await shot('second-vote');
        await page.click('#btn-revote-close');
        await page.waitForSelector('#screen-dusk:not(.hidden)');
        await shot('dusk');

        // The second night: the doctor is out, so that step says "nobody alive" and how to pause.
        await fromDusk(page);
        await shot('night-second-nobody-alive');
        await playNight(page, { mafia: citizens[2], detective: secondMafia });
        await toDay(page);
        await castVotes(page, { [secondMafia]: 2 }); // five are alive: the quorum is 3
        await shot('dusk-no-quorum');
        await fromDusk(page);
        await playNight(page, { mafia: citizens[3], detective: citizens[0] });
        await toDay(page);
        await voteOut(page, secondMafia, 2); // four are alive: the quorum is 2
        await fromDusk(page);
        await page.waitForSelector('#screen-ended:not(.hidden)');
        await shot('ended', { fullPage: true });

        // The question before a new game, asked from the last undone move.
        await page.click('#btn-undo');
        await page.waitForSelector('#screen-dusk:not(.hidden)');
        await page.click('#btn-undo');
        await page.waitForSelector('#screen-revote:not(.hidden)');
        await page.locator('#btn-new-game').scrollIntoViewIfNeeded();
        await page.click('#btn-new-game');
        await page.waitForSelector('#confirm-modal:not(.hidden)');
        await shot('new-game-question');

        // The moderator timers. The form with its Timers switch and the two fields; then a game of the bot (helpers/layoutRun.mjs)
        // put on the day and the defense screens with a saved timer record: nothing ticks, so the pictures are the same every run.
        await page.click('#btn-confirm-no');
        await page.goto(app.baseUrl);
        await page.waitForSelector('#screen-welcome:not(.hidden)');
        await goSetup(page);
        await page.locator('#setup-debt').scrollIntoViewIfNeeded(); // the overtime-debt switch is under the two fields (off: it is opt-in)
        await shot('setup-timers');
        const timers = { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 45, debt: true } };
        // "Time is up" is the look of a timer that stops at 0: overtime debt off (with it on, 0 is only the start of the overtime).
        const timersStopAtZero = { timers: { ...timers.timers, debt: false } };
        // `base` is the seconds setting of the segment, `total` the allowance of the speaker whose turn it is.
        const record = (state, base, total, remaining, index, stopsAtZero = true) => ({
            key: `${state.phase}:${state.round}`,
            order: timerPlan(state).order,
            index,
            base,
            total,
            remaining,
            running: false,
            finished: stopsAtZero && remaining === 0,
            allDone: false
        });
        const day = botGame(8, lang, 8).find((s) => s.phase === 'day');
        const dayState = getState(day.game);
        await resumeOn(page, day.game, timers, record(dayState, 60, 60, 42, 1));
        await shot('day-timer');
        await resumeOn(page, day.game, timersStopAtZero, record(dayState, 60, 60, 0, 1));
        await shot('day-timer-time-up');
        const defense = botGame(8, lang, 8).find((s) => s.phase === 'defense');
        const defenseState = getState(defense.game);
        await resumeOn(page, defense.game, timers, record(defenseState, 45, 45, 31, 1));
        await shot('defense-timer');
        // Overtime: the second speaker owes 15 seconds from before (allowance 45), has used 68 of them and is 23 seconds over.
        const speakerOwing = timerPlan(dayState).order[1];
        // Overtime debt is opt-in, so the picture of an overtime starts by switching it on in the form (the timers of the saved
        // game then say the same, as a game dealt with the switch on would).
        await page.goto(app.baseUrl);
        await page.waitForSelector('#screen-welcome:not(.hidden)');
        await goSetup(page);
        await setSwitch(page, 'setup-debt', true);
        await resumeOn(page, day.game, timers, record(dayState, 60, 45, -23, 1, false), { [speakerOwing]: -15 });
        await shot('day-timer-overtime');

        // The per-player warnings: the players panel with the two buttons and the counts (two players have warnings, one at the
        // cap, so the disabled give button shows), and the day with the first speaker marked on the list and on the timer.
        const living = dayState.players.filter((p) => p.alive).map((p) => p.id);
        const warned = { [living[0]]: 2, [living[2]]: 3 };
        await resumeOn(page, day.game, timers, record(dayState, 60, 60, 42, 0), undefined, warned);
        await page.evaluate(() => document.getElementById('game-chrome').scrollIntoView());
        await shot('players-warnings');
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot('day-warnings');
        await context.close();
    }
} finally {
    await app.stop();
}
console.log(`pictures are in ${OUT}`);
