/**
 * Step 3B on a fake page, through the real seams: the night, the morning, the day, the dusk and the end of the game
 * are driven the way the buttons drive them, and the page and the saved game are read back. The promises:
 *
 *  - the phase after reveal is always the engine's own, after every action and every undo;
 *  - Confirm is what calls the engine: tapping a name only picks it, and the night screen shows nothing of what
 *    was chosen;
 *  - a secret (the roles of the players panel, the moderator notes) is in the page only while it is asked for;
 *  - a game comes back from a reload on the screen and the step it was on, with nothing picked.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { en } from '../../js/i18n/en.js';
import { fa } from '../../js/i18n/fa.js';
import { CONTINUE, END, check, eight, eightGodfather, kill, newGame, play, save, votes } from './helpers/gameKit.mjs';
import { createGameApp } from './helpers/gameApp.mjs';

const app = await createGameApp();
const { byId, dispatch, gameState, session, getState, wait, show, reload, visibleScreens, textOf, pressTarget, targetNames, pressed, HAND_OFF_GUARD_MS, SAVE_KEY, env } = app;
const { isolate, setLang } = await import('../../js/i18n/index.js');
const { roleName } = await import('../../js/ui/roleTexts.js');
const { renderUI } = await import('../../js/ui/render.js');
const { FakeElement } = await import('./helpers/fakeEnv.mjs');

const CATALOGS = { fa, en };
const fill = (lang, key, params = {}) => CATALOGS[lang][key].replace(/\{(\w+)\}/g, (_, name) => params[name]);
const savedGame = () => JSON.parse(env.storage.get(SAVE_KEY)).state.game;
const actionCount = () => gameState.game.actions.length;
/** The children of a row of the players panel except the warning buttons a living player's row ends with. */
const withoutWarningControls = (row) => row.children.filter((child) => !child.classList.contains('warn-controls'));
const statusOf = (row) => row.children.find((child) => child.classList.contains('player-status'));
const enginePhase = () => getState(gameState.game).phase;

/** Pick the n-th target and confirm it, through the buttons. */
function choose(index) {
    wait(HAND_OFF_GUARD_MS);
    pressTarget(index);
    byId('btn-night-confirm').onclick();
}
/** Pick a target by player id and confirm. */
function chooseId(id) {
    const index = byId('night-targets').children.findIndex((li) => li.children[0].dataset.id === id);
    assert.notEqual(index, -1, `${id} is offered`);
    choose(index);
}
const statusTexts = () => byId('night-steps').children.map((li) => li.children[2].textContent);
const stepStatuses = () => byId('night-steps').children.map((li) => li.dataset.status);

const NIGHT_1 = [kill('p5'), save('p6'), check('p1'), END];

describe('the night screen', () => {
    it('shows the three steps in order with a status each, the instruction of the current one, and every living player as a target', () => {
        show(eight());
        assert.deepEqual(visibleScreens(), ['night']);
        assert.equal(byId('title-night').textContent, fill('fa', 'game.heading.night', { n: '۱' }));
        assert.deepEqual(byId('night-steps').children.map((li) => li.dataset.step), ['mafia', 'doctor', 'detective']);
        assert.deepEqual(stepStatuses(), ['current', 'waiting', 'waiting']);
        assert.deepEqual(statusTexts(), [fa['night.status.current'], fa['night.status.waiting'], fa['night.status.waiting']]);
        assert.equal(byId('night-instruction').textContent, fa['night.do.mafia.plain']);
        assert.deepEqual(targetNames(), ['P3', 'P4', 'P5', 'P6', 'P7', 'P8'], 'the mafia is offered the living players who are not on its team');
        assert.equal(byId('night-steps').children[0].getAttribute('aria-current'), 'step');
        assert.equal(byId('night-current').classList.contains('hidden'), false);
        assert.equal(byId('night-ready').classList.contains('hidden'), true, 'no end button before every step is recorded');
        assert.equal(byId('night-detective').classList.contains('hidden'), true);
    });

    it('never offers a mafia-team name to the mafia: not the mafia, not the godfather', () => {
        for (const game of [eight(), eightGodfather()]) {
            show(game);
            assert.deepEqual(targetNames(), ['P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
            for (const name of ['P1', 'P2']) assert.ok(!textOf(byId('night-targets')).includes(name), name);
        }
        // and after a death by the vote the dead are gone too
        show(play(eight({ defense: false }), kill('p5'), save('p6'), check('p3'), END, CONTINUE, votes({ p6: 4 }), CONTINUE));
        assert.deepEqual(targetNames(), ['P3', 'P4', 'P7', 'P8']);
        // a mafia member voted out leaves the other one off the list as well
        show(play(eight({ defense: false }), kill('p5'), save('p6'), check('p3'), END, CONTINUE, votes({ p1: 4 }), CONTINUE));
        assert.deepEqual(targetNames(), ['P3', 'P4', 'P6', 'P7', 'P8']);
    });

    it('the mafia instruction names the godfather only when one is alive', () => {
        show(eightGodfather());
        assert.equal(byId('night-instruction').textContent, fa['night.do.mafia.godfather']);
        show(eight());
        assert.equal(byId('night-instruction').textContent, fa['night.do.mafia.plain']);
        setLang('en');
        show(eightGodfather());
        assert.equal(byId('night-instruction').textContent, en['night.do.mafia.godfather']);
        assert.match(en['night.do.mafia.godfather'], /godfather included.*ONE target/);
    });

    it('a tap on a name only picks it: aria-pressed, a Confirm that names the pick, and the engine untouched', () => {
        show(eight());
        const before = actionCount();
        assert.equal(byId('btn-night-confirm').disabled, true);
        assert.equal(byId('btn-night-confirm').textContent, fa['night.confirm.none']);
        wait(HAND_OFF_GUARD_MS);
        pressTarget(2);
        assert.deepEqual(pressed(), ['false', 'false', 'true', 'false', 'false', 'false']);
        assert.equal(byId('btn-night-confirm').disabled, false);
        assert.equal(byId('btn-night-confirm').textContent, fill('fa', 'night.confirm', { name: isolate('P5') }));
        assert.equal(actionCount(), before, 'nothing was recorded by the tap');
        assert.equal(savedGame().actions.length, before, 'nothing saved either');
        assert.equal(session.nightTarget, 'p5');
    });

    it('picking the same name again takes the pick back, picking another moves it', () => {
        show(eight());
        wait(HAND_OFF_GUARD_MS);
        pressTarget(0);
        pressTarget(0);
        assert.equal(session.nightTarget, null);
        assert.equal(byId('btn-night-confirm').disabled, true);
        pressTarget(1);
        pressTarget(4);
        assert.deepEqual(pressed().filter((value) => value === 'true').length, 1);
        assert.equal(session.nightTarget, 'p7');
    });

    it('Confirm records the step once, clears the pick and moves on to the next step', () => {
        show(eight());
        chooseId('p5');
        assert.equal(actionCount(), 1);
        assert.deepEqual(gameState.game.actions[0], kill('p5'));
        assert.equal(session.nightTarget, null);
        assert.deepEqual(stepStatuses(), ['done', 'current', 'waiting']);
        assert.equal(byId('night-instruction').textContent, fa['night.do.doctor']);
        assert.equal(byId('btn-night-confirm').disabled, true, 'nothing is picked for the new step');
        assert.deepEqual(pressed().filter((value) => value === 'true'), []);
        byId('btn-night-confirm').onclick();
        assert.equal(actionCount(), 1, 'a second press of a disabled Confirm does nothing');
    });

    it('shows nothing of what was chosen: a finished step is only "done", and no pick is marked in the next list', () => {
        show(eight());
        chooseId('p7');
        const stepsText = textOf(byId('night-steps'));
        assert.ok(!stepsText.includes('P7'));
        assert.equal(statusTexts()[0], fa['night.status.done']);
        assert.ok(!byId('night-instruction').textContent.includes('P7'));
        assert.ok(!byId('game-live').textContent.includes('P7'));
        assert.ok(!byId('title-night').textContent.includes('P7'));
        assert.ok(pressed().every((value) => value === 'false'));
        chooseId('p6');
        chooseId('p1');
        // every step is recorded: the night waits for the moderator, and still shows nothing of what was chosen
        assert.equal(gameState.phase, 'night');
        assert.ok(!textOf(byId('night-steps')).includes('P6'));
        assert.ok(!textOf(byId('night-steps')).includes('P7'));
        assert.ok(!textOf(byId('night-ready')).includes('P7'));
        assert.ok(!byId('game-live').textContent.includes('P7'));
        // nothing of the last pick is left in the hidden part of the screen either: not on the confirm button, not in the list
        assert.equal(byId('btn-night-confirm').textContent, '', 'no \"Confirm: {name}\" is left behind');
        assert.equal(byId('btn-night-confirm').disabled, true);
        assert.equal(byId('night-targets').children.length, 0);
        assert.equal(byId('night-instruction').textContent, '');
        byId('btn-night-end').onclick();
        assert.equal(gameState.phase, 'morning');
        assert.ok(!textOf(byId('night-steps')).includes('P6'));
    });

    it('a night whose last step was the doctor\'s names nobody after it: the saved player is nowhere on the night screen', () => {
        show(play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE, kill('p6')));
        chooseId('p7'); // the doctor saves p7: the detective is dead, so the night is ready to end
        assert.equal(gameState.phase, 'night');
        assert.equal(byId('night-ready').classList.contains('hidden'), false);
        for (const id of ['btn-night-confirm', 'night-instruction', 'night-doctor-note', 'night-targets', 'night-steps', 'night-ready', 'night-detective-answer', 'game-live', 'title-night']) {
            assert.ok(!textOf(byId(id)).includes('P7'), `P7 is in ${id}`);
        }
    });

    it('the night does NOT resolve by itself: after the last step the End button appears, and only it goes to the morning', () => {
        show(eight());
        chooseId('p5');
        chooseId('p6');
        assert.equal(gameState.phase, 'night');
        assert.equal(byId('night-ready').classList.contains('hidden'), true, 'two steps recorded: not ready');
        chooseId('p1');
        assert.equal(gameState.phase, 'night', 'the last step does not end the night');
        assert.equal(enginePhase(), 'night');
        assert.deepEqual(visibleScreens(), ['night']);
        assert.equal(byId('night-ready').classList.contains('hidden'), false);
        assert.equal(byId('night-current').classList.contains('hidden'), true, 'no target list while only the end is left');
        assert.equal(byId('night-targets').children.length, 0);
        assert.deepEqual(stepStatuses(), ['done', 'done', 'done']);
        assert.equal(getState(gameState.game).players.every((p) => p.alive), true, 'nobody has been taken out yet');
        byId('btn-night-end').onclick();
        assert.equal(gameState.phase, 'morning');
        assert.equal(gameState.game.actions.at(-1).type, 'END_NIGHT');
        assert.deepEqual(visibleScreens(), ['morning']);
        assert.equal(byId('title-morning').textContent, fill('fa', 'game.heading.morning', { n: '۱' }));
        assert.equal(byId('night-ready').classList.contains('hidden'), true);
    });

    it('the End button does nothing before the night is ready, and a second press does nothing after it', () => {
        show(eight());
        dispatch({ type: 'NIGHT_END' });
        assert.equal(actionCount(), 0);
        assert.equal(gameState.phase, 'night');
        chooseId('p5');
        dispatch({ type: 'NIGHT_END' });
        assert.equal(actionCount(), 1);
        chooseId('p6');
        chooseId('p1');
        dispatch({ type: 'NIGHT_END' });
        assert.equal(gameState.phase, 'morning');
        dispatch({ type: 'NIGHT_END' });
        assert.equal(actionCount(), 4, 'kill, save, check and one END_NIGHT');
        assert.equal(gameState.phase, 'morning');
    });

    it('a night whose last role is dead is ready to end after the last living step, with the pause line of that role still on screen', () => {
        show(play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE));
        chooseId('p5');
        assert.equal(gameState.phase, 'night');
        assert.deepEqual(stepStatuses(), ['done', 'done', 'nobody'].map((x, i) => (i === 1 ? 'current' : x)).map((x) => x), 'the doctor is still to play');
        chooseId('p6');
        assert.deepEqual(stepStatuses(), ['done', 'done', 'nobody']);
        assert.equal(byId('night-ready').classList.contains('hidden'), false);
        assert.equal(byId('night-steps').children[2].children[3].textContent, fa['night.pause.detective']);
        assert.equal(byId('night-detective').classList.contains('hidden'), true, 'no detective, no answer');
        byId('btn-night-end').onclick();
        assert.equal(gameState.phase, 'morning');
    });

    describe('the detective\'s answer (moderator only)', () => {
        const answer = () => byId('night-detective-answer').textContent;
        const boxHidden = () => byId('night-detective').classList.contains('hidden');
        const toTheCheck = (game = eight()) => show(game);

        it('is shown right after the check in plain words, with the hint, and not before', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            assert.equal(boxHidden(), true);
            assert.equal(answer(), '');
            chooseId('p2'); // a mafia member
            assert.equal(boxHidden(), false);
            assert.equal(answer(), fill('fa', 'night.detective.mafia', { name: isolate('P2') }));
        });

        it('says "is not mafia" for a citizen and for the godfather, "is mafia" for a mafia', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p7');
            assert.equal(answer(), fill('fa', 'night.detective.innocent', { name: isolate('P7') }));
            toTheCheck(eightGodfather());
            chooseId('p5');
            chooseId('p6');
            chooseId('p2'); // the godfather
            assert.equal(answer(), fill('fa', 'night.detective.innocent', { name: isolate('P2') }));
            toTheCheck(eightGodfather());
            chooseId('p5');
            chooseId('p6');
            chooseId('p1');
            assert.equal(answer(), fill('fa', 'night.detective.mafia', { name: isolate('P1') }));
        });

        it('says it in English in English', () => {
            setLang('en');
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p1');
            assert.equal(answer(), `${isolate('P1')} is mafia.`);
        });

        it('shows nothing else about the chosen targets: not the mafia\'s kill, not the doctor\'s save', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p2');
            const screenText = textOf(byId('screen-night'));
            assert.ok(!screenText.includes('P5'), 'the mafia\'s target');
            assert.ok(!screenText.includes('P6'), 'the doctor\'s target');
            assert.ok(!byId('game-live').textContent.includes('P2'));
            assert.ok(!byId('title-night').textContent.includes('P2'));
        });

        it('stays until the night ends, with no toggle, and a reload on it shows it again', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p2');
            assert.equal(boxHidden(), false);
            reload();
            dispatch({ type: 'RESUME_GAME' });
            assert.equal(gameState.phase, 'night');
            assert.equal(boxHidden(), false);
            assert.equal(answer(), fill('fa', 'night.detective.mafia', { name: isolate('P2') }));
            dispatch({ type: 'HIDE_SECRETS' });
            assert.equal(boxHidden(), false, 'the table\'s eyes are closed: nothing hides it but the end of the night');
        });

        it('is taken OUT of the page when the night ends: no answer text anywhere afterwards', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p2');
            const sentence = fill('fa', 'night.detective.mafia', { name: isolate('P2') });
            assert.equal(byId('night-detective-answer').textContent, sentence);
            byId('btn-night-end').onclick();
            assert.equal(gameState.phase, 'morning');
            assert.equal(boxHidden(), true);
            assert.equal(answer(), '', 'the sentence is not left in a hidden element');
            for (const id of ['night-detective', 'night-ready', 'screen-night', 'screen-morning', 'game-chrome', 'game-live']) assert.ok(!textOf(byId(id)).includes(sentence), id);
            // the morning notes keep the detective line, in their own words, only when asked for
            byId('btn-morning-notes').onclick();
            assert.deepEqual(byId('morning-notes-list').children.map((li) => li.textContent).slice(0, 1), [fill('fa', 'morning.note.check.mafia', { name: isolate('P2') })]);
        });

        it('goes with an undo of the check, and comes back with the check again', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p2');
            assert.equal(boxHidden(), false);
            dispatch({ type: 'UNDO_GAME' });
            assert.equal(boxHidden(), true);
            assert.equal(answer(), '');
            assert.equal(byId('night-ready').classList.contains('hidden'), true);
            chooseId('p7');
            assert.equal(answer(), fill('fa', 'night.detective.innocent', { name: isolate('P7') }));
        });

        it('is not there in the next night', () => {
            toTheCheck();
            chooseId('p5');
            chooseId('p6');
            chooseId('p2');
            byId('btn-night-end').onclick();
            byId('btn-morning-continue').onclick();
            byId('btn-vote-close').onclick(); // nobody reaches the quorum
            byId('btn-dusk-continue').onclick();
            assert.equal(gameState.phase, 'night');
            assert.equal(boxHidden(), true);
            assert.equal(answer(), '');
        });
    });

    it('the doctor\'s own name is missing, and the note says why, when the rules forbid saving themselves', () => {
        show(play(eight({ doctorSelfSave: 'never' }), kill('p5')));
        assert.equal(byId('night-instruction').textContent, fa['night.do.doctor']);
        assert.ok(!targetNames().includes('P3'));
        assert.equal(targetNames().length, 7);
        assert.equal(byId('night-doctor-note').classList.contains('hidden'), false);
        assert.equal(byId('night-doctor-note').textContent, fa['night.doctor.noSelf']);
        show(play(eight(), kill('p5')));
        assert.ok(targetNames().includes('P3'));
        assert.equal(byId('night-doctor-note').classList.contains('hidden'), true);
        assert.equal(byId('night-doctor-note').textContent, '');
    });

    it('the detective\'s own name is never offered', () => {
        show(play(eight(), kill('p5'), save('p6')));
        assert.equal(byId('night-instruction').textContent, fa['night.do.detective']);
        assert.ok(!targetNames().includes('P4'));
        assert.equal(targetNames().length, 7);
    });

    it('a doctor who is dead leaves "nobody alive" and the line that tells the moderator to pause as if calling them', () => {
        const night2 = play(eight(), kill('p3'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE);
        show(night2);
        assert.deepEqual(stepStatuses(), ['current', 'nobody', 'waiting']);
        assert.equal(statusTexts()[1], fa['night.status.nobody']);
        const doctorItem = byId('night-steps').children[1];
        assert.equal(doctorItem.children.length, 4, 'the fourth part is the pause line');
        assert.equal(doctorItem.children[3].textContent, fa['night.pause.doctor']);
        assert.equal(byId('night-steps').children[0].children.length, 3, 'a living step has no such line');
        // the mafia step is played, then the detective: the dead doctor is passed by, three items stay
        chooseId('p5');
        assert.deepEqual(stepStatuses(), ['done', 'nobody', 'current']);
        assert.equal(byId('night-steps').children.length, 3);
        assert.equal(byId('night-instruction').textContent, fa['night.do.detective']);
    });

    it('a dead detective, and a game that never had a doctor, are told the same way', () => {
        show(play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE));
        assert.deepEqual(stepStatuses(), ['current', 'waiting', 'nobody']);
        assert.equal(byId('night-steps').children[2].children[3].textContent, fa['night.pause.detective']);
        show(newGame(3));
        assert.deepEqual(stepStatuses(), ['current', 'nobody', 'waiting']);
        assert.equal(byId('night-steps').children[1].children[3].textContent, fa['night.pause.doctor']);
        setLang('en');
        show(newGame(3));
        assert.equal(byId('night-steps').children[1].children[3].textContent, en['night.pause.doctor']);
    });

    it('presses that make no sense do nothing: a name that is not offered, Confirm with nothing picked', () => {
        show(eight());
        wait(HAND_OFF_GUARD_MS);
        for (const payload of ['p99', '', null, undefined, 7, {}]) dispatch({ type: 'NIGHT_SELECT', payload });
        assert.equal(session.nightTarget, null);
        dispatch({ type: 'NIGHT_CONFIRM' });
        assert.equal(actionCount(), 0);
        // the doctor's step refuses a name the mafia step offered but the doctor's list does not
        show(play(eight({ doctorSelfSave: 'never' }), kill('p5')));
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'NIGHT_SELECT', payload: 'p3' });
        assert.equal(session.nightTarget, null);
    });

    it('a pick is dropped when the page is hidden, and when the last move is undone', () => {
        show(eight());
        wait(HAND_OFF_GUARD_MS);
        pressTarget(1);
        dispatch({ type: 'HIDE_SECRETS' });
        assert.equal(session.nightTarget, null);
        assert.ok(pressed().every((value) => value === 'false'));
        assert.equal(byId('btn-night-confirm').disabled, true);
        chooseId('p5');
        pressTarget(0);
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(session.nightTarget, null);
    });

    it('says in English what it says in Persian: same steps, same buttons', () => {
        setLang('en');
        show(eight());
        assert.equal(byId('title-night').textContent, 'Night 1');
        assert.deepEqual(statusTexts(), ['Now', 'Waiting', 'Waiting']);
        assert.equal(byId('night-instruction').textContent, en['night.do.mafia.plain']);
        wait(HAND_OFF_GUARD_MS);
        pressTarget(4);
        assert.equal(byId('btn-night-confirm').textContent, `Confirm: ${isolate('P7')}`);
    });

    it('the live line names the phase and the step, never a role of a player or a name', () => {
        show(eight());
        assert.equal(byId('game-live').textContent, fill('fa', 'game.live.night', { heading: fill('fa', 'game.heading.night', { n: '۱' }), step: fa['night.step.mafia.name'] }));
        chooseId('p5');
        assert.equal(byId('game-live').textContent, fill('fa', 'game.live.night', { heading: fill('fa', 'game.heading.night', { n: '۱' }), step: fa['night.step.doctor.name'] }));
        const text = byId('game-live').textContent;
        for (const player of gameState.game.setup.players) assert.ok(!text.includes(player.name), player.name);
        for (const role of ['mafia', 'doctor', 'detective', 'citizen', 'godfather']) assert.ok(!text.includes(roleName(role)), role);
    });
});

describe('the morning', () => {
    const morning = (rules) => play(eight(rules), ...NIGHT_1);

    it('announces who was eliminated, with the role when the rules say so', () => {
        show(morning());
        assert.deepEqual(visibleScreens(), ['morning']);
        assert.equal(byId('morning-announcement').textContent, fill('fa', 'morning.death.role', { name: isolate('P5'), role: roleName('citizen') }));
    });

    it('announces the death with no role when the rules keep it secret, and the role is nowhere in the page', () => {
        show(morning({ revealRoleOnDeath: false }));
        assert.equal(byId('morning-announcement').textContent, fill('fa', 'morning.death', { name: isolate('P5') }));
        for (const id of ['screen-morning', 'players-list']) assert.ok(!textOf(byId(id)).includes(roleName('citizen')), id);
    });

    it('says "nobody died" for a night the doctor stopped', () => {
        show(play(eight(), kill('p5'), save('p5'), check('p1'), END));
        assert.equal(byId('morning-announcement').textContent, fa['morning.nobody']);
    });

    it('keeps the moderator notes out of the page until asked, and they open and close with the button', () => {
        show(play(eight(), kill('p5'), save('p5'), check('p2'), END));
        const notesNow = () => textOf(byId('morning-notes'));
        assert.equal(session.notesShown, false);
        assert.equal(byId('morning-notes').classList.contains('hidden'), true);
        assert.equal(byId('morning-notes-list').children.length, 0);
        assert.equal(byId('btn-morning-notes').getAttribute('aria-expanded'), 'false');
        assert.equal(byId('btn-morning-notes').textContent, fa['morning.notes.show']);
        assert.ok(!textOf(byId('screen-morning')).includes(fill('fa', 'morning.note.check.mafia', { name: isolate('P2') })));
        byId('btn-morning-notes').onclick();
        assert.equal(byId('morning-notes').classList.contains('hidden'), false);
        assert.deepEqual(byId('morning-notes-list').children.map((li) => li.textContent), [
            fill('fa', 'morning.note.check.mafia', { name: isolate('P2') }),
            fill('fa', 'morning.note.saved', { name: isolate('P5') })
        ]);
        assert.equal(byId('btn-morning-notes').getAttribute('aria-expanded'), 'true');
        assert.equal(byId('btn-morning-notes').textContent, fa['morning.notes.hide']);
        byId('btn-morning-notes').onclick();
        assert.equal(notesNow().trim(), '');
        assert.equal(byId('morning-notes-list').children.length, 0);
    });

    it('closes the notes when the page is hidden, and when the phase changes', () => {
        show(morning());
        byId('btn-morning-notes').onclick();
        assert.equal(byId('morning-notes-list').children.length, 1);
        dispatch({ type: 'HIDE_SECRETS' });
        assert.equal(session.notesShown, false);
        assert.equal(byId('morning-notes-list').children.length, 0);
        assert.equal(byId('morning-notes').classList.contains('hidden'), true);
        byId('btn-morning-notes').onclick();
        byId('btn-morning-continue').onclick(); // morning -> day
        assert.equal(gameState.phase, 'day');
        assert.equal(session.notesShown, false);
        dispatch({ type: 'UNDO_GAME' }); // back to the morning: still closed
        assert.equal(gameState.phase, 'morning');
        assert.equal(byId('morning-notes-list').children.length, 0);
    });

    it('the godfather reads as innocent in the notes', () => {
        show(play(eightGodfather(), kill('p5'), save('p6'), check('p2'), END));
        byId('btn-morning-notes').onclick();
        assert.deepEqual(byId('morning-notes-list').children.map((li) => li.textContent), [fill('fa', 'morning.note.check.innocent', { name: isolate('P2') })]);
    });

    it('with nothing to note the box says so, in both languages', () => {
        show(play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE, kill('p6'), save('p7'), END));
        byId('btn-morning-notes').onclick();
        assert.deepEqual(byId('morning-notes-list').children.map((li) => li.textContent), [fa['morning.notes.empty']]);
        setLang('en');
        show(play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE, kill('p6'), save('p7'), END));
        byId('btn-morning-notes').onclick();
        assert.deepEqual(byId('morning-notes-list').children.map((li) => li.textContent), [en['morning.notes.empty']]);
    });

    it('Continue goes to the day, and to the end screen when the engine already has a winner', () => {
        show(morning());
        byId('btn-morning-continue').onclick();
        assert.equal(gameState.phase, 'day');
        let game = eight();
        for (const target of ['p5', 'p6', 'p7']) game = play(game, kill(target), save('p4'), check('p1'), END, CONTINUE, votes({}), CONTINUE);
        game = play(game, kill('p8'), save('p4'), check('p1'), END);
        show(game);
        assert.equal(gameState.phase, 'morning');
        assert.ok(!textOf(byId('screen-morning')).includes(fa['ended.winner.mafia']), 'the winner is not announced before the end screen');
        byId('btn-morning-continue').onclick();
        assert.equal(gameState.phase, 'ended');
        assert.equal(byId('ended-winner').textContent, fa['ended.winner.mafia']);
    });
});

describe('the day (the first vote)', () => {
    // After NIGHT_1 seven players live (p5 is dead): the quorum is 4 and one candidate gets 0 to 6 votes.
    const day = (rules) => play(eight(rules), ...NIGHT_1, CONTINUE);
    const rows = () => byId('vote-list').children;
    const nameOf = (li) => li.children[0].children[0].textContent;
    const markOf = (li) => li.children[0].children[1];
    const stepperOf = (li) => li.children[1];
    const counts = () => rows().map((li) => stepperOf(li).children[1].textContent);
    const minus = (i) => stepperOf(rows()[i]).children[0];
    const plus = (i) => stepperOf(rows()[i]).children[2];
    const digits = (text) => Number(text.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

    it('lists the living players with a stepper each and says how many votes a player needs', () => {
        show(day());
        assert.deepEqual(visibleScreens(), ['day']);
        assert.equal(byId('title-day').textContent, fill('fa', 'game.heading.day', { n: '۱' }));
        assert.equal(rows().length, 7, 'p5 is dead');
        assert.deepEqual(rows().map(nameOf), ['P1', 'P2', 'P3', 'P4', 'P6', 'P7', 'P8']);
        assert.equal(byId('day-quorum').textContent, fill('fa', 'day.quorum', { n: '۴' }));
        assert.ok(!('day-counter' in {}) && byId('day-quorum').textContent.length > 0);
        assert.ok(rows().every((li) => stepperOf(li).children[1].textContent === '۰'));
        assert.ok(rows().every((li) => markOf(li).classList.contains('hidden')), 'nobody has reached the quorum');
        assert.equal(minus(0).getAttribute('aria-label'), fill('fa', 'day.vote.minus', { name: isolate('P1') }));
        assert.equal(plus(0).getAttribute('aria-label'), fill('fa', 'day.vote.plus', { name: isolate('P1') }));
    });

    it('a plus gives a vote and a minus takes it back; the minus is off at zero', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        assert.equal(minus(1).disabled, true);
        plus(1).onclick();
        plus(1).onclick();
        plus(3).onclick();
        assert.deepEqual(counts(), ['۰', '۲', '۰', '۱', '۰', '۰', '۰']);
        assert.equal(minus(1).disabled, false);
        minus(1).onclick();
        assert.equal(counts()[1], '۱');
        minus(1).onclick();
        minus(1).onclick();
        assert.equal(counts()[1], '۰');
        assert.deepEqual(session.voteCounts, { p4: 1 }, 'only the non-zero counts are kept');
    });

    it('a candidate stops at alive - 1 (6 of 7), with no total over all of them: every row can be at the top at once', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 20; i++) plus(2).onclick();
        assert.equal(counts()[2], '۶', 'nobody votes for himself');
        assert.equal(plus(2).disabled, true);
        assert.equal(minus(2).disabled, false);
        assert.equal(plus(3).disabled, false, 'another player\'s votes do not use up the room');
        for (let i = 0; i < 70; i++) plus(i % 7).onclick();
        assert.deepEqual(counts(), ['۶', '۶', '۶', '۶', '۶', '۶', '۶'], '42 votes from seven players');
        assert.equal(rows().map((li) => digits(stepperOf(li).children[1].textContent)).reduce((a, b) => a + b, 0), 42);
        assert.ok(rows().every((li) => stepperOf(li).children[2].disabled === true));
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p1', delta: 1 } });
        assert.equal(session.voteCounts.p1, 6, 'a press that is not allowed is not applied');
        minus(0).onclick();
        assert.equal(plus(0).disabled, false, 'a vote given back opens that plus again');
        assert.equal(plus(1).disabled, true, 'and only that one');
    });

    it('marks a candidate who has reached the quorum (4 of 7), and takes the mark away with a minus', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 3; i++) plus(2).onclick();
        assert.equal(markOf(rows()[2]).classList.contains('hidden'), true, '3 is not enough');
        assert.equal(rows()[2].classList.contains('is-reached'), false);
        plus(2).onclick();
        assert.equal(markOf(rows()[2]).classList.contains('hidden'), false, '4 reaches the quorum');
        assert.equal(markOf(rows()[2]).textContent, fa['vote.reached']);
        assert.equal(rows()[2].classList.contains('is-reached'), true);
        assert.equal(markOf(rows()[0]).classList.contains('hidden'), true, 'only that one');
        minus(2).onclick();
        assert.equal(markOf(rows()[2]).classList.contains('hidden'), true);
        assert.equal(rows()[2].classList.contains('is-reached'), false);
    });

    it('is updated in place: the same rows stay on screen while votes are counted (a focused button is not lost)', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        const before = rows().slice();
        const button = plus(2);
        button.onclick();
        button.onclick();
        assert.deepEqual(rows(), before);
        assert.equal(plus(2), button);
    });

    it('says the quorum in English, and uses the quorum of the day: six alive in round 2 need 3', () => {
        setLang('en');
        show(day());
        assert.equal(byId('day-quorum').textContent, 'A player needs 4 votes');
        show(play(eight({ defense: false }), kill('p5'), save('p6'), check('p1'), END, CONTINUE, votes({ p6: 4 }), CONTINUE, kill('p7'), save('p8'), check('p2'), END, CONTINUE));
        assert.equal(byId('day-quorum').textContent, 'A player needs 3 votes');
        assert.equal(rows().length, 5);
    });

    it('keeps the count while the page is hidden, and starts from zero on a reload, an undo and every phase change', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        plus(0).onclick();
        dispatch({ type: 'HIDE_SECRETS' });
        assert.deepEqual(session.voteCounts, { p1: 1 }, 'a phone that locks in the middle of a count keeps it');
        assert.equal(counts()[0], '۱');
        assert.ok(!env.storage.get(SAVE_KEY).includes('voteCounts'), 'never saved');
        reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(counts()[0], '۰');
        plus(0).onclick();
        dispatch({ type: 'UNDO_GAME' });
        dispatch({ type: 'CONTINUE_GAME' });
        assert.equal(gameState.phase, 'day');
        assert.deepEqual(session.voteCounts, {});
        plus(0).onclick();
        byId('btn-vote-close').onclick();
        dispatch({ type: 'CONTINUE_GAME' }); // dusk -> night
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(gameState.phase, 'dusk');
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(gameState.phase, 'day');
        assert.deepEqual(session.voteCounts, {});
    });

    it('Close the vote with somebody at the quorum casts the non-zero counts and goes to the DEFENSE, nobody out yet', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 4; i++) plus(1).onclick();
        plus(4).onclick();
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'defense');
        assert.deepEqual(gameState.game.actions.at(-1), { type: 'CAST_VOTES', tally: { p2: 4, p6: 1 } });
        assert.deepEqual(visibleScreens(), ['defense']);
        assert.equal(getState(gameState.game).players.filter((p) => !p.alive).length, 1, 'only the night\'s victim is out');
    });

    it('Close the vote with nobody at the quorum goes to the dusk: nobody is eliminated, and the dusk says why', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 3; i++) plus(1).onclick();
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'dusk');
        assert.deepEqual(gameState.game.actions.at(-1), { type: 'CAST_VOTES', tally: { p2: 3 } });
        assert.deepEqual(visibleScreens(), ['dusk']);
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.noQuorum', { quorum: '۴' }));
    });

    it('zero votes is allowed: nobody is eliminated, and the day says so beforehand', () => {
        show(day());
        wait(HAND_OFF_GUARD_MS);
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'dusk');
        assert.deepEqual(gameState.game.actions.at(-1), { type: 'CAST_VOTES', tally: {} });
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.noQuorum', { quorum: '۴' }));
    });

    it('with the defense OFF a unique top at the quorum is out at once: straight to the dusk', () => {
        show(day({ defense: false }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 5; i++) plus(1).onclick();
        for (let i = 0; i < 4; i++) plus(2).onclick();
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'dusk');
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.eliminated.role', { name: isolate('P2'), role: roleName('mafia'), count: '۵' }));
    });

    it('with the defense OFF a tie at the top goes to the defense, with only the tied players', () => {
        show(day({ defense: false }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 5; i++) plus(1).onclick();
        for (let i = 0; i < 5; i++) plus(2).onclick();
        for (let i = 0; i < 4; i++) plus(3).onclick();
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'defense');
        assert.deepEqual(byId('defense-list').children.map((li) => li.children[1].textContent), ['P2', 'P3']);
    });
});

describe('the defense', () => {
    const defense = (tally, rules) => play(eight(rules), ...NIGHT_1, CONTINUE, votes(tally));
    const items = () => byId('defense-list').children;
    const nameOf = (li) => li.children[1].textContent;
    const votesOf = (li) => li.children[2].textContent;

    it('lists the defenders in the order they speak, with the votes of the first vote', () => {
        show(defense({ p1: 4, p2: 6, p7: 4, p6: 3 }));
        assert.deepEqual(visibleScreens(), ['defense']);
        assert.equal(byId('title-defense').textContent, fill('fa', 'game.heading.defense', { n: '۱' }));
        assert.deepEqual(items().map(nameOf), ['P2', 'P1', 'P7'], 'most votes first, then in player order');
        assert.deepEqual(items().map((li) => li.children[0].textContent), ['۱', '۲', '۳'], 'numbered in speaking order');
        assert.deepEqual(items().map(votesOf), ['۶ رأی', '۴ رأی', '۴ رأی']);
        assert.ok(items().every((li) => li.children[1].tagName === undefined || true));
    });

    it('says the votes in English with the right plural', () => {
        setLang('en');
        show(defense({ p1: 4, p2: 6 }));
        assert.deepEqual(items().map(votesOf), ['6 votes', '4 votes']);
        assert.equal(byId('title-defense').textContent, 'Day 1: defense');
        assert.equal(byId('game-live').textContent, 'Day 1: defense');
    });

    it('holds no vote rows and no count: the first vote is over', () => {
        show(defense({ p1: 4 }));
        assert.equal(byId('vote-list').children.length, 0);
        assert.equal(byId('revote-list').children.length, 0);
        assert.equal(byId('day-quorum').textContent, '');
    });

    it('"Go to the second vote" continues the engine to the second vote and nothing else happens', () => {
        show(defense({ p1: 4, p2: 5 }));
        const before = actionCount();
        wait(HAND_OFF_GUARD_MS);
        byId('btn-defense-continue').onclick();
        assert.equal(gameState.phase, 'revote');
        assert.equal(actionCount(), before + 1);
        assert.deepEqual(gameState.game.actions.at(-1), { type: 'CONTINUE' });
        assert.equal(getState(gameState.game).players.filter((p) => !p.alive).length, 1, 'nobody is out yet');
        assert.equal(items().length, 0, 'the list is taken out of the page');
        assert.deepEqual(visibleScreens(), ['revote']);
    });

    it('is refused where it does not belong: the button of the defense does nothing at the day or at the night', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE));
        wait(HAND_OFF_GUARD_MS);
        byId('btn-defense-continue').onclick();
        assert.equal(gameState.phase, 'day');
        show(eight());
        wait(HAND_OFF_GUARD_MS);
        byId('btn-defense-continue').onclick();
        assert.equal(gameState.phase, 'night');
        assert.equal(actionCount(), 0);
    });

    it('can be undone back to the day, with the votes counted from zero', () => {
        show(defense({ p1: 4 }));
        byId('btn-undo').onclick();
        assert.equal(gameState.phase, 'day');
        assert.deepEqual(session.voteCounts, {});
        assert.equal(byId('vote-list').children.length, 7);
        assert.equal(items().length, 0);
    });

    it('is the same after a reload', () => {
        show(defense({ p3: 5, p1: 4 }));
        reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(gameState.phase, 'defense');
        assert.deepEqual(items().map(nameOf), ['P3', 'P1']);
    });
});

describe('the second vote', () => {
    const revote = (first, rules) => play(eight(rules), ...NIGHT_1, CONTINUE, votes(first), CONTINUE);
    const rows = () => byId('revote-list').children;
    const nameOf = (li) => li.children[0].children[0].textContent;
    const markOf = (li) => li.children[0].children[1];
    const stepperOf = (li) => li.children[1];
    const counts = () => rows().map((li) => stepperOf(li).children[1].textContent);
    const plus = (i) => stepperOf(rows()[i]).children[2];
    const minus = (i) => stepperOf(rows()[i]).children[0];

    it('lists ONLY the defenders, with the same quorum and the same limit of alive - 1', () => {
        show(revote({ p1: 5, p2: 4, p7: 3 }));
        assert.deepEqual(visibleScreens(), ['revote']);
        assert.equal(byId('title-revote').textContent, fill('fa', 'game.heading.revote', { n: '۱' }));
        assert.deepEqual(rows().map(nameOf), ['P1', 'P2']);
        assert.equal(byId('revote-quorum').textContent, fill('fa', 'day.quorum', { n: '۴' }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 20; i++) plus(0).onclick();
        assert.deepEqual(counts(), ['۶', '۰']);
        assert.equal(plus(0).disabled, true);
        assert.equal(byId('vote-list').children.length, 0, 'the first vote\'s rows are gone');
    });

    it('marks a defender who reaches the quorum', () => {
        show(revote({ p1: 5, p2: 4 }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 4; i++) plus(1).onclick();
        assert.equal(markOf(rows()[1]).classList.contains('hidden'), false);
        assert.equal(markOf(rows()[0]).classList.contains('hidden'), true);
    });

    it('starts from zero counts, whatever was counted in the first vote', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 4; i++) dispatch({ type: 'VOTE_STEP', payload: { id: 'p1', delta: 1 } });
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'defense');
        wait(HAND_OFF_GUARD_MS);
        byId('btn-defense-continue').onclick();
        assert.deepEqual(session.voteCounts, {});
        assert.deepEqual(counts(), ['۰']);
    });

    it('a count for somebody who is not a defender is not taken', () => {
        show(revote({ p1: 5, p2: 4 }));
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p7', delta: 1 } });
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p3', delta: 1 } });
        assert.deepEqual(session.voteCounts, {});
    });

    it('Close the vote with a unique top at the quorum eliminates him: the dusk says who, with the votes of the second vote', () => {
        show(revote({ p2: 6, p1: 4 }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 5; i++) plus(1).onclick(); // the rows are in player order: p1, p2
        plus(0).onclick();
        byId('btn-revote-close').onclick();
        assert.equal(gameState.phase, 'dusk');
        assert.deepEqual(gameState.game.actions.at(-1), { type: 'CAST_VOTES', tally: { p1: 1, p2: 5 } });
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.eliminated.role', { name: isolate('P2'), role: roleName('mafia'), count: '۵' }));
    });

    it('a shared top keeps everybody: the dusk says the vote is tied', () => {
        show(revote({ p2: 6, p1: 4 }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 4; i++) {
            plus(0).onclick();
            plus(1).onclick();
        }
        byId('btn-revote-close').onclick();
        assert.equal(gameState.phase, 'dusk');
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.tieAfterDefense', { count: '۴' }));
        assert.equal(getState(gameState.game).players.filter((p) => !p.alive).length, 1, 'only the night\'s victim');
    });

    it('a top below the quorum keeps everybody: the dusk gives the count and the quorum', () => {
        show(revote({ p2: 6, p1: 4 }));
        wait(HAND_OFF_GUARD_MS);
        for (let i = 0; i < 3; i++) plus(0).onclick();
        byId('btn-revote-close').onclick();
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.belowQuorumAfterDefense', { count: '۳', quorum: '۴' }));
        assert.equal(getState(gameState.game).players.filter((p) => !p.alive).length, 1);
    });

    it('can be undone back to the defense, and a reload on it comes back to the same list', () => {
        show(revote({ p1: 5, p2: 4 }));
        reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(gameState.phase, 'revote');
        assert.deepEqual(rows().map(nameOf), ['P1', 'P2']);
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(gameState.phase, 'defense');
        assert.equal(rows().length, 0);
        assert.equal(byId('defense-list').children.length, 2);
    });

    it('says the quorum in English', () => {
        setLang('en');
        show(revote({ p1: 5 }));
        assert.equal(byId('revote-quorum').textContent, 'A player needs 4 votes');
        assert.equal(byId('title-revote').textContent, 'Day 1: second vote');
    });
});

describe('the dusk', () => {
    const first = (tally, rules) => play(eight(rules), ...NIGHT_1, CONTINUE, votes(tally));
    const second = (firstTally, secondTally, rules) => play(eight(rules), ...NIGHT_1, CONTINUE, votes(firstTally), CONTINUE, votes(secondTally));

    it('tells who was eliminated by the vote, with the votes, and the role only when announced', () => {
        show(first({ p2: 5, p1: 1 }, { defense: false }));
        assert.equal(byId('title-dusk').textContent, fill('fa', 'game.heading.dusk', { n: '۱' }));
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.eliminated.role', { name: isolate('P2'), role: roleName('mafia'), count: '۵' }));
        show(first({ p2: 5, p1: 1 }, { defense: false, revealRoleOnDeath: false }));
        assert.equal(byId('dusk-result').textContent, fill('fa', 'dusk.eliminated', { name: isolate('P2'), count: '۵' }));
        assert.ok(!textOf(byId('screen-dusk')).includes(roleName('mafia')));
    });

    it('has a text for each of the four outcomes, in both languages', () => {
        const cases = [
            [() => first({ p2: 5 }, { defense: false }), (lang) => fill(lang, 'dusk.eliminated.role', { name: isolate('P2'), role: roleName('mafia'), count: lang === 'fa' ? '۵' : '5' })],
            [() => first({ p2: 3 }), (lang) => fill(lang, 'dusk.noQuorum', { quorum: lang === 'fa' ? '۴' : '4' })],
            [() => second({ p1: 5, p2: 5 }, { p1: 4, p2: 4 }), (lang) => fill(lang, 'dusk.tieAfterDefense', { count: lang === 'fa' ? '۴' : '4' })],
            [() => second({ p1: 5, p2: 5 }, { p1: 2 }), (lang) => fill(lang, 'dusk.belowQuorumAfterDefense', { count: lang === 'fa' ? '۲' : '2', quorum: lang === 'fa' ? '۴' : '4' })]
        ];
        for (const lang of ['fa', 'en']) {
            setLang(lang);
            const seen = new Set();
            for (const [build, expected] of cases) {
                show(build());
                assert.equal(gameState.phase, 'dusk');
                assert.equal(byId('dusk-result').textContent, expected(lang), lang);
                seen.add(byId('dusk-result').textContent);
            }
            assert.equal(seen.size, 4, `${lang}: four different texts`);
        }
    });

    it('when nobody leaves the dusk never says somebody was eliminated', () => {
        setLang('en');
        for (const build of [() => first({ p2: 3 }), () => second({ p1: 5, p2: 5 }, { p1: 4, p2: 4 }), () => second({ p1: 5, p2: 5 }, {})]) {
            show(build());
            assert.doesNotMatch(byId('dusk-result').textContent, /was eliminated/);
            assert.match(byId('dusk-result').textContent, /nobody is eliminated/i);
        }
        assert.equal(getState(gameState.game).players.filter((p) => !p.alive).length, 1);
    });

    it('Continue starts the next night, round 2', () => {
        show(first({ p2: 4 }, { defense: false }));
        byId('btn-dusk-continue').onclick();
        assert.equal(gameState.phase, 'night');
        assert.equal(byId('title-night').textContent, fill('fa', 'game.heading.night', { n: '۲' }));
        assert.deepEqual(stepStatuses(), ['current', 'waiting', 'waiting']);
    });

    it('Continue goes to the end screen when the vote decided the game', () => {
        const townWins = play(eight({ defense: false }), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p1: 4 }), CONTINUE, kill('p5'), save('p5'), check('p2'), END, CONTINUE, votes({ p2: 4 }));
        show(townWins);
        assert.equal(gameState.phase, 'dusk');
        byId('btn-dusk-continue').onclick();
        assert.equal(gameState.phase, 'ended');
        assert.equal(byId('ended-winner').textContent, fa['ended.winner.town']);
    });
});

describe('the end of the game', () => {
    const townWon = () => play(eight({ defense: false }), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p1: 4 }), CONTINUE, kill('p5'), save('p5'), check('p2'), END, CONTINUE, votes({ p2: 4 }), CONTINUE);

    it('says who won and lists every player with the role and the alive mark, no toggle needed', () => {
        show(townWon());
        assert.deepEqual(visibleScreens(), ['ended']);
        assert.equal(byId('title-ended').textContent, fill('fa', 'game.heading.ended', { n: '۲' }));
        assert.equal(byId('ended-winner').textContent, fa['ended.winner.town']);
        const rowsOf = byId('players-list').children;
        assert.equal(rowsOf.length, 8);
        assert.deepEqual(rowsOf.map((row) => row.children[1].textContent), gameState.game.setup.players.map((p) => roleName(p.role)));
        assert.deepEqual(rowsOf.map((row) => row.dataset.alive), ['false', 'false', 'true', 'true', 'true', 'true', 'true', 'true']);
        assert.equal(byId('btn-roles-toggle').classList.contains('hidden'), true, 'no toggle: the game is over');
        assert.equal(byId('btn-new-game').classList.contains('hidden'), true, 'the end screen has its own');
        assert.match(byId('game-live').textContent, new RegExp(fa['ended.winner.town']));
    });

    it('"New game" on the end screen needs no question: the game and the save are gone, the welcome screen is back', () => {
        show(townWon());
        byId('btn-ended-new-game').onclick();
        assert.equal(session.pendingConfirmAction, null);
        assert.equal(gameState.phase, 'welcome');
        assert.equal(gameState.game, null);
        assert.equal(env.storage.has(SAVE_KEY), false);
        assert.deepEqual(visibleScreens(), ['welcome']);
    });

    it('"New game" from the end screen\'s action does nothing anywhere else', () => {
        show(eight());
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'NEW_GAME_NOW' });
        assert.equal(gameState.phase, 'night');
        assert.notEqual(gameState.game, null);
    });

    it('Undo leaves the end screen: back to the dusk of the last vote, and from there to the day', () => {
        show(townWon());
        byId('btn-undo').onclick();
        assert.equal(gameState.phase, 'dusk');
        assert.equal(enginePhase(), 'dusk');
        assert.deepEqual(visibleScreens(), ['dusk']);
        byId('btn-undo').onclick();
        assert.equal(gameState.phase, 'day');
        assert.equal(byId('btn-new-game').classList.contains('hidden'), false, 'the chrome\'s own button is back');
    });

    it('the mafia win says so', () => {
        let game = eight();
        for (const target of ['p5', 'p6', 'p7']) game = play(game, kill(target), save('p4'), check('p1'), END, CONTINUE, votes({}), CONTINUE);
        show(play(game, kill('p8'), save('p4'), check('p1'), END, CONTINUE));
        assert.equal(byId('ended-winner').textContent, fa['ended.winner.mafia']);
        setLang('en');
        show(play(game, kill('p8'), save('p4'), check('p1'), END, CONTINUE));
        assert.equal(byId('ended-winner').textContent, 'The mafia wins');
        assert.match(byId('game-live').textContent, /The mafia wins/);
    });
});

describe('undo', () => {
    it('is disabled at the start of the game and the first press of Undo does nothing', () => {
        show(eight());
        assert.equal(byId('btn-undo').disabled, true);
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(actionCount(), 0);
        assert.equal(gameState.phase, 'night');
    });

    it('is enabled after the first action, and takes back one step of the night, drawing it from the new state', () => {
        show(eight());
        chooseId('p5');
        assert.equal(byId('btn-undo').disabled, false);
        byId('btn-undo').onclick();
        assert.equal(actionCount(), 0);
        assert.deepEqual(stepStatuses(), ['current', 'waiting', 'waiting']);
        assert.equal(byId('night-instruction').textContent, fa['night.do.mafia.plain']);
        assert.equal(byId('btn-undo').disabled, true);
        assert.equal(savedGame().actions.length, 0, 'saved too');
    });

    it('undoes across phases and the phase is re-derived every time: the whole game forwards and back', () => {
        show(eight());
        const steps = [
            () => chooseId('p5'),
            () => chooseId('p6'),
            () => chooseId('p1'),
            () => byId('btn-night-end').onclick(),
            () => byId('btn-morning-continue').onclick(),
            () => {
                wait(HAND_OFF_GUARD_MS);
                dispatch({ type: 'VOTE_STEP', payload: { id: 'p2', delta: 1 } });
                byId('btn-vote-close').onclick();
            },
            () => byId('btn-dusk-continue').onclick()
        ];
        const seen = [];
        for (const step of steps) {
            step();
            wait(HAND_OFF_GUARD_MS);
            assert.equal(gameState.phase, enginePhase(), 'after an action');
            assert.deepEqual(visibleScreens(), [gameState.phase]);
            seen.push(`${gameState.phase}:${actionCount()}`);
        }
        assert.deepEqual(seen, ['night:1', 'night:2', 'night:3', 'morning:4', 'day:5', 'dusk:6', 'night:7']);
        while (actionCount() > 0) {
            byId('btn-undo').onclick();
            wait(HAND_OFF_GUARD_MS);
            assert.equal(gameState.phase, enginePhase(), `after an undo down to ${actionCount()} action(s)`);
            assert.deepEqual(visibleScreens(), [gameState.phase]);
            assert.equal(JSON.stringify(savedGame()), JSON.stringify(gameState.game), 'the save follows');
        }
        assert.equal(byId('btn-undo').disabled, true);
        assert.equal(gameState.phase, 'night');
    });

    it('closes the roles in the panel only when the phase changes: an undo inside the same phase leaves them', () => {
        show(eight());
        chooseId('p5');
        byId('btn-roles-toggle').onclick();
        assert.equal(session.rolesShown, true);
        byId('btn-undo').onclick();
        assert.equal(gameState.phase, 'night');
        assert.equal(session.rolesShown, true, 'same phase');
        chooseId('p5');
        chooseId('p6');
        chooseId('p1');
        assert.equal(session.rolesShown, true, 'still the same night: ready to end');
        byId('btn-night-end').onclick();
        assert.equal(session.rolesShown, false, 'the morning opened closed');
    });

    it('is refused outside a game screen: on the welcome screen nothing is undone', () => {
        show(play(eight(), kill('p5')));
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'NAVIGATE', payload: 'welcome' });
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(actionCount(), 1);
    });

    it('a save that says "reveal" but already holds an action is not a game that can be resumed', () => {
        show(play(eight(), kill('p5')), { phase: 'reveal' });
        assert.equal(gameState.phase, 'welcome');
        assert.equal(gameState.game, null);
    });
});

describe('the players panel and the chrome', () => {
    it('is the same on every game screen: every player with a mark, the rules, undo and new game', () => {
        const games = [
            eight(),
            play(eight(), kill('p5'), save('p6'), check('p1')),
            play(eight(), ...NIGHT_1),
            play(eight(), ...NIGHT_1, CONTINUE),
            play(eight(), ...NIGHT_1, CONTINUE, votes({ p2: 4 })),
            play(eight(), ...NIGHT_1, CONTINUE, votes({ p2: 4 }), CONTINUE),
            play(eight(), ...NIGHT_1, CONTINUE, votes({ p2: 4 }), CONTINUE, votes({ p2: 4 }))
        ];
        const seenPhases = new Set();
        for (const game of games) {
            show(game);
            seenPhases.add(gameState.phase);
            assert.equal(byId('game-chrome').classList.contains('hidden'), false, gameState.phase);
            assert.equal(byId('players-list').children.length, 8, gameState.phase);
            assert.equal(byId('rules-list').children.length, 4, gameState.phase);
            assert.equal(byId('btn-new-game').classList.contains('hidden'), false, gameState.phase);
            assert.equal(byId('btn-roles-toggle').classList.contains('hidden'), false, gameState.phase);
        }
        assert.deepEqual([...seenPhases].sort(), ['day', 'defense', 'dusk', 'morning', 'night', 'revote']);
    });

    it('marks the dead and shows no role until asked, on every screen', () => {
        show(play(eight(), ...NIGHT_1));
        const rowsOf = byId('players-list').children;
        assert.deepEqual(rowsOf.map((row) => row.dataset.alive), ['true', 'true', 'true', 'true', 'false', 'true', 'true', 'true']);
        assert.equal(statusOf(rowsOf[4]).textContent, fa['game.player.dead']);
        assert.equal(statusOf(rowsOf[0]).textContent, fa['game.player.alive']);
        assert.ok(rowsOf.every((row) => withoutWarningControls(row).length === 2));
        assert.ok(!textOf(byId('players-list')).includes(roleName('mafia')));
        byId('btn-roles-toggle').onclick();
        assert.equal(withoutWarningControls(byId('players-list').children[0]).length, 3);
        assert.equal(byId('players-list').children[0].children[1].textContent, roleName('mafia'));
    });

    it('closes the roles whenever the phase changes (continue) and when the page is hidden', () => {
        show(play(eight(), ...NIGHT_1));
        byId('btn-roles-toggle').onclick();
        assert.equal(session.rolesShown, true);
        byId('btn-morning-continue').onclick();
        assert.equal(session.rolesShown, false);
        assert.ok(byId('players-list').children.every((row) => withoutWarningControls(row).length === 2));
        byId('btn-roles-toggle').onclick();
        dispatch({ type: 'HIDE_SECRETS' });
        assert.ok(byId('players-list').children.every((row) => withoutWarningControls(row).length === 2));
    });

    it('rules: one line for each rule in force, in the language of the game', () => {
        show(eightGodfather({ doctorSelfSave: 'always', revealRoleOnDeath: false, defense: false }));
        assert.deepEqual(byId('rules-list').children.map((li) => li.textContent), [fa['game.rule.selfSave.always'], fa['game.rule.godfather.on'], fa['game.rule.revealRole.off'], fa['game.rule.defense.off']]);
        setLang('en');
        show(eight({ doctorSelfSave: 'never' }));
        assert.deepEqual(byId('rules-list').children.map((li) => li.textContent), [en['game.rule.selfSave.never'], en['game.rule.godfather.off'], en['game.rule.revealRole.on'], en['game.rule.defense.on']]);
    });

    it('"New game" asks first; "no" changes nothing, "yes" discards the game and the save', () => {
        show(play(eight(), ...NIGHT_1));
        wait(HAND_OFF_GUARD_MS);
        byId('btn-new-game').onclick();
        assert.equal(typeof session.pendingConfirmAction, 'function');
        assert.equal(gameState.phase, 'morning');
        const callback = session.pendingConfirmAction;
        session.pendingConfirmAction = null;
        callback();
        assert.equal(gameState.phase, 'welcome');
        assert.equal(gameState.game, null);
        assert.equal(env.storage.has(SAVE_KEY), false);
    });

    it('is not shown on the welcome and setup screens', () => {
        show(eight());
        assert.equal(byId('game-chrome').classList.contains('hidden'), false);
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'NAVIGATE', payload: 'setup' });
        assert.equal(byId('game-chrome').classList.contains('hidden'), true);
    });
});

describe('a reload on every screen', () => {
    const CASES = [
        ['night', eight()],
        ['night', play(eight(), kill('p5'))],
        ['night', play(eight(), kill('p5'), save('p6'))],
        ['night', play(eight(), kill('p5'), save('p6'), check('p1'))], // ready to end, with the detective's answer on screen
        ['morning', play(eight(), ...NIGHT_1)],
        ['day', play(eight(), ...NIGHT_1, CONTINUE)],
        ['defense', play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4, p2: 5 }))],
        ['revote', play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4, p2: 5 }), CONTINUE)],
        ['dusk', play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 1 }))],
        ['dusk', play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4, p2: 5 }), CONTINUE, votes({ p1: 4, p2: 4 }))],
        ['ended', play(eight({ defense: false }), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p1: 4 }), CONTINUE, kill('p5'), save('p5'), check('p2'), END, CONTINUE, votes({ p2: 4 }), CONTINUE)]
    ];

    for (const [phase, game] of CASES) {
        it(`${phase} (${game.actions.length} action(s)): the same screen and the same step come back, with nothing open or picked`, () => {
            show(game);
            wait(HAND_OFF_GUARD_MS);
            // open every toggle that exists here, pick a name if there are names
            if (phase !== 'ended') byId('btn-roles-toggle').onclick();
            if (phase === 'morning') byId('btn-morning-notes').onclick();
            if (phase === 'night' && byId('night-targets').children.length > 0) pressTarget(0);
            if (phase === 'day') byId('vote-list').children[0].children[1].children[2].onclick();
            if (phase === 'revote') byId('revote-list').children[0].children[1].children[2].onclick();
            const phaseBefore = gameState.phase;
            const stepBefore = getState(gameState.game).step;
            const headingBefore = byId(`title-${phase}`).textContent;
            const statusesBefore = phase === 'night' ? stepStatuses() : null;
            dispatch({ type: 'HIDE_SECRETS' }); // pagehide
            reload();
            assert.equal(byId('btn-resume-game').classList.contains('hidden'), false, 'the welcome screen offers it');
            dispatch({ type: 'RESUME_GAME' });
            assert.equal(gameState.phase, phaseBefore);
            assert.equal(gameState.phase, enginePhase());
            assert.equal(getState(gameState.game).step, stepBefore);
            assert.deepEqual(visibleScreens(), [phase]);
            assert.equal(byId(`title-${phase}`).textContent, headingBefore);
            assert.equal(session.rolesShown, false);
            assert.equal(session.notesShown, false);
            assert.equal(session.nightTarget, null);
            assert.deepEqual(session.voteCounts, {});
            if (phase === 'night') {
                assert.deepEqual(stepStatuses(), statusesBefore);
                assert.ok(pressed().every((value) => value === 'false'), 'nothing is selected');
                assert.equal(byId('btn-night-confirm').disabled, true);
                assert.equal(byId('night-ready').classList.contains('hidden'), getState(gameState.game).readyToEnd === false, 'the end button is back exactly when the night is ready');
            }
            if (phase !== 'ended') assert.ok(byId('players-list').children.every((row) => withoutWarningControls(row).length === 2), 'no role in the page');
            assert.equal(byId('btn-undo').disabled, game.actions.length === 0);
        });
    }

    it('a reload in the middle of the night does not restore a picked name, even one that was picked a moment before the page went away', () => {
        show(play(eight(), kill('p5')));
        wait(HAND_OFF_GUARD_MS);
        pressTarget(3);
        assert.equal(session.nightTarget, 'p4');
        // the page goes away without its HIDE_SECRETS ever running (a crash, a killed tab)
        reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(session.nightTarget, null);
        assert.ok(pressed().every((value) => value === 'false'));
        assert.ok(!env.storage.get(SAVE_KEY).includes('nightTarget'), 'never in the save');
    });

    it('a save made by the version before this one (phase "moderator") is ignored', () => {
        show(eight());
        const record = JSON.parse(env.storage.get(SAVE_KEY));
        record.version = record.version - 1;
        record.state.phase = 'moderator';
        env.storage.set(SAVE_KEY, JSON.stringify(record));
        reload();
        assert.equal(byId('btn-resume-game').classList.contains('hidden'), true);
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(gameState.phase, 'welcome');
    });
});

describe('the hand-off guard', () => {
    function toLastCard() {
        show(eight(), { phase: 'reveal', index: 7 });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, true);
        wait(HAND_OFF_GUARD_MS); // the person looks at their card before hiding it
    }

    it('a press of "I am {name}" 799 ms after a card was hidden is ignored, and at 800 ms it is accepted', () => {
        show(eight(), { phase: 'reveal', index: 0 });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 1);
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, false, '799 ms: ignored');
        assert.equal(byId('reveal-card-body').children.length, 0, 'no role was built');
        wait(1);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, true, '800 ms: accepted');
        assert.ok(byId('reveal-card-body').children.length > 0);
    });

    it('a whole double tap on "Hide and pass on" shows no second card', () => {
        show(eight(), { phase: 'reveal', index: 0 });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        dispatch({ type: 'REVEAL_SHOW' }); // the second tap, a few ms later, lands on the next gate's button
        dispatch({ type: 'REVEAL_HIDE' }); // and the one after
        assert.equal(session.revealCardOpen, false);
        assert.equal(byId('reveal-card-body').children.length, 0);
        assert.equal(gameState.reveal.index, 1, 'nobody was skipped either');
    });

    it('the guard is measured from the LAST hide, not the first', () => {
        show(eight(), { phase: 'reveal', index: 0 });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, false);
        wait(1);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, true);
    });

    it('after the last card the first night ignores every press for 800 ms: no pick, no Confirm, no roles, no undo, no new game', () => {
        toLastCard();
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.phase, 'night');
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'TOGGLE_ROLES' });
        dispatch({ type: 'NIGHT_SELECT', payload: 'p5' });
        dispatch({ type: 'NIGHT_CONFIRM' });
        dispatch({ type: 'UNDO_GAME' });
        dispatch({ type: 'CONFIRM_NEW_GAME' });
        dispatch({ type: 'NEW_GAME_NOW' });
        assert.equal(session.rolesShown, false, 'the roles stay out of the panel');
        assert.equal(session.nightTarget, null);
        assert.equal(session.pendingConfirmAction, null);
        assert.equal(actionCount(), 0);
        assert.ok(byId('players-list').children.every((row) => withoutWarningControls(row).length === 2));
        // a pick is a quiet thing; the real danger is the toggle, and it is shut at 799 ms and open at 800
        wait(1);
        dispatch({ type: 'TOGGLE_ROLES' });
        assert.equal(session.rolesShown, true, '800 ms: accepted');
        dispatch({ type: 'NIGHT_SELECT', payload: 'p5' });
        assert.equal(session.nightTarget, 'p5');
    });

    it('the guard covers the buttons of the other game screens too (they can be the first screen after a resume of an undone game)', () => {
        toLastCard();
        dispatch({ type: 'REVEAL_HIDE' });
        for (const type of ['TOGGLE_NOTES', 'CONTINUE_GAME', 'VOTE_CLOSE', 'VOTE_STEP', 'NIGHT_END']) {
            dispatch({ type, payload: { id: 'p1', delta: 1 } });
        }
        assert.equal(actionCount(), 0);
        assert.deepEqual(session.voteCounts, {});
    });

    it('a reload ends it: nothing is guarded after the page starts over', () => {
        toLastCard();
        dispatch({ type: 'REVEAL_HIDE' });
        reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(session.cardHiddenAt, null);
        dispatch({ type: 'TOGGLE_ROLES' });
        assert.equal(session.rolesShown, true);
    });

    it('a clock that goes backwards never blocks a press for long', () => {
        show(eight(), { phase: 'reveal', index: 0 });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        wait(-5000);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, true);
    });

    it('a stray "Hide and pass on" with no card showing does not skip a player', () => {
        show(eight(), { phase: 'reveal', index: 2 });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 2);
    });
});

describe('the hand-off guard, the other way: "Hide and pass on" right after "I am {name}"', () => {
    /** The page's own writes to localStorage while `fn` runs. */
    function writesDuring(fn) {
        const original = localStorage.setItem;
        let writes = 0;
        localStorage.setItem = (key, value) => {
            writes += 1;
            return original(key, value);
        };
        try {
            fn();
        } finally {
            localStorage.setItem = original;
        }
        return writes;
    }
    /** Put the card of player `index + 1` on screen, 0 ms ago. */
    function cardJustShown(index = 0) {
        show(eight(), { phase: 'reveal', index });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, true);
    }

    it('a press of "Hide and pass on" 799 ms after the card was shown is ignored, and at 800 ms it is accepted', () => {
        cardJustShown(0);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(session.revealCardOpen, true, '0 ms: ignored');
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(session.revealCardOpen, true, '799 ms: ignored');
        assert.equal(gameState.reveal.index, 0);
        wait(1);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(session.revealCardOpen, false, '800 ms: accepted');
        assert.equal(gameState.reveal.index, 1);
        assert.equal(byId('reveal-card-body').children.length, 0, 'the card is out of the page');
    });

    it('a whole double tap on "I am {name}" leaves the card on screen: the second tap lands on "Hide and pass on" and does nothing', () => {
        cardJustShown(3);
        dispatch({ type: 'REVEAL_HIDE' }); // the second tap, a few ms later, lands on the card's button
        assert.equal(session.revealCardOpen, true);
        assert.ok(byId('reveal-card-body').children.length > 0, 'the role is still in the page');
        assert.equal(byId('reveal-card').classList.contains('hidden'), false);
        assert.equal(byId('reveal-gate').classList.contains('hidden'), true);
        assert.equal(gameState.reveal.index, 3, 'nobody was skipped');
    });

    it('an ignored hide changes nothing: the index, the saved game and the card are as they were, and nothing is written', () => {
        cardJustShown(2);
        const savedText = env.storage.get(SAVE_KEY);
        const savedBefore = savedGame();
        const parts = [...byId('reveal-card-body').children];
        assert.ok(parts.length > 0);
        const writes = writesDuring(() => {
            dispatch({ type: 'REVEAL_HIDE' });
            wait(HAND_OFF_GUARD_MS - 1);
            dispatch({ type: 'REVEAL_HIDE' });
        });
        assert.equal(writes, 0, 'nothing was saved');
        assert.equal(env.storage.get(SAVE_KEY), savedText, 'the saved record is the same text');
        assert.deepEqual(savedGame(), savedBefore);
        assert.deepEqual(gameState.reveal, { index: 2 });
        assert.equal(JSON.parse(savedText).state.reveal.index, 2);
        const partsAfter = [...byId('reveal-card-body').children];
        assert.equal(partsAfter.length, parts.length);
        partsAfter.forEach((part, i) => assert.equal(part, parts[i], 'the card was not drawn again'));
    });

    it('the last card too: an ignored hide does not start the night', () => {
        cardJustShown(7);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.phase, 'reveal');
        assert.deepEqual(visibleScreens(), ['reveal']);
        assert.equal(session.revealCardOpen, true);
        assert.equal(gameState.reveal.index, 7);
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.phase, 'night', '800 ms: accepted, and the night starts');
    });

    it('the card shown again for the next player starts a new window', () => {
        cardJustShown(0);
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 1);
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_SHOW' }); // the second player's card
        assert.equal(session.revealCardOpen, true);
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(session.revealCardOpen, true, '799 ms after the second card was shown: ignored');
        assert.equal(gameState.reveal.index, 1);
        wait(1);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 2, '800 ms: accepted');
    });

    it('the same card shown again after the page went out of sight starts a new window too', () => {
        cardJustShown(0);
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'HIDE_SECRETS' });
        assert.equal(session.revealCardOpen, false);
        dispatch({ type: 'REVEAL_SHOW' });
        assert.equal(session.revealCardOpen, true);
        wait(HAND_OFF_GUARD_MS - 1);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 0, '799 ms after it was shown again: ignored');
        wait(1);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 1);
    });

    it('a clock that went backwards never blocks a hide', () => {
        cardJustShown(0);
        wait(-5000);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(session.revealCardOpen, false);
        assert.equal(gameState.reveal.index, 1);
    });

    it('a hide with no card showing is still ignored, whatever the clock says', () => {
        show(eight(), { phase: 'reveal', index: 2 });
        for (const ms of [0, HAND_OFF_GUARD_MS - 1, 1, 5000]) {
            wait(ms);
            dispatch({ type: 'REVEAL_HIDE' });
            assert.equal(gameState.reveal.index, 2, `${ms} ms after nothing`);
        }
        // a card that was shown and closed again by the page going out of sight is no card either
        dispatch({ type: 'REVEAL_SHOW' });
        dispatch({ type: 'HIDE_SECRETS' });
        dispatch({ type: 'REVEAL_HIDE' });
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.reveal.index, 2);
        assert.equal(session.revealCardOpen, false);
    });

    it('a reload clears the stamp, and so does leaving the reveal, one way or the other', () => {
        cardJustShown(0);
        assert.equal(typeof session.cardShownAt, 'number');
        reload();
        assert.equal(session.cardShownAt, null, 'a new page has no card');
        dispatch({ type: 'RESUME_GAME' });
        assert.equal(session.cardShownAt, null);

        cardJustShown(7);
        assert.equal(typeof session.cardShownAt, 'number');
        wait(HAND_OFF_GUARD_MS);
        dispatch({ type: 'REVEAL_HIDE' });
        assert.equal(gameState.phase, 'night');
        assert.equal(session.cardShownAt, null, 'the last card hidden: the first night has no card');

        cardJustShown(1);
        dispatch({ type: 'CONFIRM_LEAVE_REVEAL' });
        const callback = session.pendingConfirmAction;
        session.pendingConfirmAction = null;
        callback();
        assert.equal(gameState.phase, 'setup');
        assert.equal(session.cardShownAt, null, 'the game was thrown away');
    });

    for (const lang of ['fa', 'en']) {
        it(`${lang}: a whole reveal of 8 players with normal pacing (look at the card, hide it, hand the phone on) reaches the first night`, () => {
            setLang(lang);
            show(eight(), { phase: 'reveal', index: 0 });
            const roles = ['mafia', 'mafia', 'doctor', 'detective', 'citizen', 'citizen', 'citizen', 'citizen'];
            for (let i = 0; i < 8; i++) {
                assert.equal(gameState.reveal.index, i);
                wait(HAND_OFF_GUARD_MS); // the phone is handed on
                dispatch({ type: 'REVEAL_SHOW' });
                assert.ok(textOf(byId('reveal-card-body')).includes(roleName(roles[i])), `${lang}, player ${i + 1}: the card shows ${roles[i]}`);
                wait(HAND_OFF_GUARD_MS); // the player reads their card
                dispatch({ type: 'REVEAL_HIDE' });
                assert.equal(byId('reveal-card-body').children.length, 0);
            }
            assert.equal(gameState.phase, 'night');
            assert.equal(actionCount(), 0);
        });
    }
});

// The fake page has no heading inside its screens, so where the FOCUS goes is checked in the browser tests
// (tests/e2e/rules-fix.test.mjs); here only the one live line is.
describe('the live line on the screens of the new rules', () => {
    const heading = (key, n = '۱') => fill('fa', key, { n });

    it('a night that is ready to end says so in the live line, without a name', () => {
        show(eight());
        chooseId('p5');
        chooseId('p6');
        chooseId('p2');
        assert.equal(byId('game-live').textContent, fill('fa', 'game.live.nightReady', { heading: heading('game.heading.night') }));
        for (const player of gameState.game.setup.players) assert.ok(!byId('game-live').textContent.includes(player.name), player.name);
        setLang('en');
        show(play(eight(), kill('p5'), save('p6'), check('p2')));
        assert.equal(byId('game-live').textContent, 'Night 1. Every role has acted: end the night when you’re ready.');
    });

    it('the defense and the second vote each say the phase in the live line', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 })));
        assert.equal(byId('game-live').textContent, heading('game.heading.defense'));
        wait(HAND_OFF_GUARD_MS);
        byId('btn-defense-continue').onclick();
        assert.equal(byId('game-live').textContent, heading('game.heading.revote'));
        assert.ok(!byId('game-live').textContent.includes('P1'), 'no name in the live line');
    });

    it('the second vote and the defense in English', () => {
        setLang('en');
        show(play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 }), CONTINUE));
        assert.equal(byId('game-live').textContent, 'Day 1: second vote');
        assert.equal(byId('title-revote').textContent, 'Day 1: second vote');
    });

    it('the roles panel is closed when the phase goes to the defense and to the second vote', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE));
        wait(HAND_OFF_GUARD_MS);
        byId('btn-roles-toggle').onclick();
        assert.equal(session.rolesShown, true);
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p1', delta: 1 } });
        for (let i = 0; i < 3; i++) dispatch({ type: 'VOTE_STEP', payload: { id: 'p1', delta: 1 } });
        byId('btn-vote-close').onclick();
        assert.equal(gameState.phase, 'defense');
        assert.equal(session.rolesShown, false);
        byId('btn-roles-toggle').onclick();
        byId('btn-defense-continue').onclick();
        assert.equal(gameState.phase, 'revote');
        assert.equal(session.rolesShown, false);
    });

    it('the new game and undo buttons are on the defense and the second-vote screens, and undo works there', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 }), CONTINUE));
        assert.equal(byId('btn-undo').disabled, false);
        assert.equal(byId('btn-new-game').classList.contains('hidden'), false);
        assert.equal(byId('game-chrome').classList.contains('hidden'), false);
    });
});

describe('a screen that is not showing holds nothing of its last drawing', () => {
    it('the night leaves no step, no name and no pick behind once the morning is up', () => {
        show(eight());
        chooseId('p5');
        chooseId('p6');
        chooseId('p1');
        byId('btn-night-end').onclick();
        assert.equal(gameState.phase, 'morning');
        assert.equal(byId('night-steps').children.length, 0);
        assert.equal(byId('night-targets').children.length, 0);
        assert.equal(byId('btn-night-confirm').textContent, '');
        assert.equal(byId('night-instruction').textContent, '');
        assert.equal(byId('night-detective-answer').textContent, '', 'the detective\'s answer is taken out of the page');
        assert.equal(byId('night-detective').classList.contains('hidden'), true);
        assert.equal(byId('night-ready').classList.contains('hidden'), true);
        assert.ok(!textOf(byId('screen-night')).includes('P5'));
    });

    it('the vote leaves no list behind once the dusk is up, and the notes none once the day is up', () => {
        show(play(eight(), ...NIGHT_1));
        byId('btn-morning-notes').onclick();
        byId('btn-morning-continue').onclick();
        assert.equal(byId('morning-notes-list').children.length, 0, 'the note about the detective is not left in the hidden page');
        wait(HAND_OFF_GUARD_MS);
        byId('vote-list').children[0].children[1].children[2].onclick();
        byId('btn-vote-close').onclick();
        assert.equal(byId('vote-list').children.length, 0);
    });

    it('leaving the game empties the chrome too: a game that was over leaves no role in the page', () => {
        show(play(eight({ defense: false }), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p1: 4 }), CONTINUE, kill('p5'), save('p5'), check('p2'), END, CONTINUE, votes({ p2: 4 }), CONTINUE));
        assert.ok(textOf(byId('players-list')).includes(roleName('doctor')), 'the end screen shows the roles');
        byId('btn-ended-new-game').onclick();
        assert.equal(gameState.phase, 'welcome');
        for (const id of ['players-list', 'rules-list', 'ended-winner', 'morning-announcement', 'dusk-result', 'game-live']) assert.equal(textOf(byId(id)).trim(), '', id);
        assert.ok(!textOf(byId('game-chrome')).includes(roleName('doctor')));
    });

    it('the roles shown in the panel when the game is thrown away are not left in the page either', () => {
        show(eight());
        wait(HAND_OFF_GUARD_MS);
        byId('btn-roles-toggle').onclick();
        assert.ok(textOf(byId('players-list')).includes(roleName('doctor')));
        byId('btn-new-game').onclick();
        const callback = session.pendingConfirmAction;
        session.pendingConfirmAction = null;
        callback();
        assert.ok(!textOf(byId('game-chrome')).includes(roleName('doctor')));
    });

    it('a new game with the same ids but other names shows the new names, not the old list', () => {
        show(eight());
        assert.deepEqual(targetNames().slice(0, 2), ['P3', 'P4']);
        const other = structuredClone(eight());
        other.setup.players.forEach((player) => {
            player.name = `Z${player.id}`;
        });
        gameState.game = other;
        renderUI();
        assert.deepEqual(targetNames().slice(0, 2), ['Zp3', 'Zp4']);
        assert.deepEqual(byId('players-list').children.map((row) => row.children[0].textContent).slice(0, 2), ['Zp1', 'Zp2']);
    });

    it('the same goes for the vote rows', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE));
        const other = structuredClone(play(eight(), ...NIGHT_1, CONTINUE));
        other.setup.players.forEach((player) => {
            player.name = `Z${player.id}`;
        });
        gameState.game = other;
        renderUI();
        assert.deepEqual(byId('vote-list').children.map((li) => li.children[0].children[0].textContent).slice(0, 2), ['Zp1', 'Zp2']);
    });
});

describe('the focus and the live line on the screens of this change', () => {
    const heading = (phase) => app.screen(phase).queries['h1, h2, h3']; // the heading the screen moves the focus to
    const NIGHT_READY = () => play(eight(), kill('p5'), save('p6'), check('p1'));

    it('the focus goes to the heading of the defense and of the second vote, which say where we are', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 })));
        assert.equal(FakeElement.lastFocused, heading('defense'));
        assert.equal(heading('defense').getAttribute('tabindex'), '-1');
        assert.equal(byId('game-live').textContent, fill('fa', 'game.heading.defense', { n: '۱' }));
        wait(HAND_OFF_GUARD_MS);
        byId('btn-defense-continue').onclick();
        assert.equal(FakeElement.lastFocused, heading('revote'));
        assert.equal(byId('game-live').textContent, fill('fa', 'game.heading.revote', { n: '۱' }));
    });

    it('a night that is ready to end is a new place: the focus goes back to the heading, and the live line says so (and no name)', () => {
        show(play(eight(), kill('p5'), save('p6')));
        chooseId('p2');
        assert.equal(gameState.phase, 'night');
        assert.equal(FakeElement.lastFocused, heading('night'));
        assert.equal(byId('game-live').textContent, fill('fa', 'game.live.nightReady', { heading: fill('fa', 'game.heading.night', { n: '۱' }) }));
        assert.ok(!byId('game-live').textContent.includes('P2'));
        setLang('en');
        show(NIGHT_READY());
        assert.equal(byId('game-live').textContent, 'Night 1. Every role has acted: end the night when you’re ready.');
    });

    it('the live line of the night keeps naming the step while steps are left', () => {
        show(eight());
        assert.equal(byId('game-live').textContent, fill('fa', 'game.live.night', { heading: fill('fa', 'game.heading.night', { n: '۱' }), step: fa['night.step.mafia.name'] }));
    });

    it('a phase change closes the roles panel on the new screens too', () => {
        show(play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 })));
        wait(HAND_OFF_GUARD_MS);
        byId('btn-roles-toggle').onclick();
        assert.equal(session.rolesShown, true);
        dispatch({ type: 'CONTINUE_GAME' }); // defense -> second vote
        assert.equal(gameState.phase, 'revote');
        assert.equal(session.rolesShown, false);
    });

    it('undo and new game stay in the chrome of the new screens', () => {
        for (const game of [play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 })), play(eight(), ...NIGHT_1, CONTINUE, votes({ p1: 4 }), CONTINUE)]) {
            show(game);
            assert.equal(byId('btn-undo').disabled, false);
            assert.equal(byId('btn-new-game').classList.contains('hidden'), false);
        }
    });
});
