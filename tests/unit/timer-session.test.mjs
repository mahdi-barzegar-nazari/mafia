/**
 * The moderator timer inside the running app (the real action handler, renderer and runner on the fake page): which
 * record a screen carries (a new key is a new segment, the same key keeps the record, a new game clears it), what is
 * saved and what comes back after a reload (always stopped), that an interval exists only while a timer counts, and
 * that the timer touches nothing of the game. The pure parts are in timer-model.test.mjs.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { DEFAULT_TIMERS } from '../../js/core/config.js';
import { SAVE_VERSION } from '../../js/core/state.js';
import { en } from '../../js/i18n/en.js';
import { fa } from '../../js/i18n/fa.js';
import { CONTINUE, END, check, eight, kill, nightOf, play, save, votes } from './helpers/gameKit.mjs';
import { createGameApp } from './helpers/gameApp.mjs';
import { MAX_OVERTIME, restoreRecord, restoreTimerSettings, startSegment, syncSegment } from '../../js/ui/timerModel.js';

const app = await createGameApp();
const { env, byId, dispatch, gameState, SAVE_KEY, setLang } = app;
const { isActive } = await import('../../js/app/timerRunner.js');
const { hasSavedGame } = await import('../../js/ui/savedGame.js');
const { isolate, t } = await import('../../js/i18n/index.js');

const TIMERS = { enabled: true, speakSeconds: 60, defenseSeconds: 30 };
/** The same with overtime debt off: the timer of step T1 (it stops at 0). */
const TIMERS_NO_DEBT = { ...TIMERS, debt: false };
/** Overtime debt off for the game on screen (the setting a game was dealt with): the timer then stops at 0. */
const debtOff = () => {
    gameState.settings.timers.debt = false;
};
const IDS = ['p1', 'p2', 'p3'];

/** The day of a game where nobody died: p1 to p8 are alive. */
const day = () => play(nightOf(eight(), 'p5', 'p5', 'p1'), CONTINUE);
/** The day of a game where p5 died in the night. */
const dayWithADeadPlayer = () => play(nightOf(eight(), 'p5', 'p6', 'p1'), CONTINUE);
const defense = () => play(day(), votes({ p1: 4, p3: 4 }));
const nextDay = () => play(day(), votes({}), CONTINUE, kill('p6'), save('p7'), check('p1'), END, CONTINUE);

/** Put `game` on its screen with `timer` and `timers` in the saved record, the way a reload does. */
function resume(game, { timer, timers = TIMERS, debts } = {}) {
    const derived = app.getState(game).phase;
    env.storage.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, state: { version: 1, phase: derived, settings: { playersCount: 8, timers }, reveal: { index: 0 }, game, ...(timer === undefined ? {} : { timer }), ...(debts === undefined ? {} : { debts }) } }));
    app.reload();
    dispatch({ type: 'RESUME_GAME' });
}

const panelOf = (phase) => byId(`timer-slot-${phase}`).children[0] ?? null;
/** The parts of a panel as the fake page holds them. */
function read(phase) {
    const panel = panelOf(phase);
    if (!panel) return null;
    const [head, status, actions, live] = panel.children;
    const [who, clock] = head.children;
    const [count, name] = who.children;
    const [toggle, next, restart] = actions.children;
    return { panel, count: count.textContent, name: name.textContent, clock: clock.textContent, status: status.textContent, toggle, next, restart, live: live.textContent };
}
const saved = () => JSON.parse(env.storage.get(SAVE_KEY)).state;

describe('the segment key rules (syncSegment)', () => {
    const plan = (key, order = IDS, kind = 'day') => ({ kind, key, order });

    it('the same key keeps the record itself: nothing is reset', () => {
        const record = { ...startSegment({ key: 'day:1', order: IDS, seconds: 60 }), remaining: 41, index: 1, running: true };
        assert.equal(syncSegment(record, plan('day:1'), TIMERS), record);
    });

    it('a different key replaces it with a fresh record for the new segment', () => {
        const record = { ...startSegment({ key: 'day:1', order: IDS, seconds: 60 }), remaining: 41, index: 1 };
        const fresh = syncSegment(record, plan('day:2'), TIMERS);
        assert.notEqual(fresh, record);
        assert.deepEqual([fresh.key, fresh.index, fresh.remaining, fresh.running], ['day:2', 0, 60, false]);
        const defenseRecord = syncSegment(record, plan('defense:1', ['p1'], 'defense'), TIMERS);
        assert.deepEqual([defenseRecord.key, defenseRecord.total, defenseRecord.remaining], ['defense:1', 30, 30]);
    });

    it('the day number is part of the key: day 2 never inherits day 1\'s speaker or seconds', () => {
        const record = { ...startSegment({ key: 'day:1', order: IDS, seconds: 60 }), remaining: 12, index: 2 };
        const next = syncSegment(record, plan('day:2'), TIMERS);
        assert.deepEqual([next.index, next.remaining], [0, 60]);
    });

    it('the same key with other speakers is another segment (an undone night that killed someone else)', () => {
        const record = { ...startSegment({ key: 'day:1', order: IDS, seconds: 60 }), remaining: 12 };
        const other = syncSegment(record, plan('day:1', ['p1', 'p2']), TIMERS);
        assert.deepEqual([other.order, other.remaining], [['p1', 'p2'], 60]);
    });

    it('timers off: no record at all', () => {
        const record = startSegment({ key: 'day:1', order: IDS, seconds: 60 });
        assert.equal(syncSegment(record, plan('day:1'), { ...TIMERS, enabled: false }), null);
        assert.equal(syncSegment(null, plan('day:1'), { ...TIMERS, enabled: false }), null);
    });

    it('a phase without a timer keeps the record, stopped; with no record there is none', () => {
        const record = { ...startSegment({ key: 'day:1', order: IDS, seconds: 60 }), running: true, remaining: 20 };
        const kept = syncSegment(record, null, TIMERS);
        assert.deepEqual([kept.running, kept.remaining, kept.key], [false, 20, 'day:1']);
        assert.equal(syncSegment(null, null, TIMERS), null);
    });
});

describe('the record on the screens', () => {
    it('the day screen gets a record for `day:<round>` with the living players in order, full time, stopped', () => {
        app.show(day());
        assert.deepEqual(gameState.timer, { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 0, base: 60, total: 60, remaining: 60, running: false, finished: false, allDone: false });
        assert.ok(panelOf('day'), 'the panel is on the day screen');
        assert.equal(panelOf('defense'), null);
    });

    it('a dead player is not in the day order', () => {
        app.show(dayWithADeadPlayer());
        assert.ok(!gameState.timer.order.includes('p5'));
        assert.equal(gameState.timer.order.length, 7);
    });

    it('the defense screen gets `defense:<round>` with the defenders in the order the engine gives them, and the defense time', () => {
        resume(defense());
        assert.deepEqual(gameState.timer.order, ['p1', 'p3']);
        assert.equal(gameState.timer.key, 'defense:1');
        assert.equal(gameState.timer.total, 30);
        assert.equal(read('defense').clock, '00:30'.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]));
        assert.equal(panelOf('day'), null);
    });

    it('the same day keeps the record while the votes are counted', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(5000);
        const before = gameState.timer;
        assert.equal(before.remaining, 55);
        const plus = byId('vote-list').children[2].children[0];
        assert.ok(plus);
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p3', delta: 1 } });
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p3', delta: 1 } });
        assert.equal(gameState.timer.remaining, 55);
        assert.equal(gameState.timer.running, true, 'a vote step does not stop the timer');
    });

    it('a vote that is closed and then undone does not reset the speaker timer of the same day', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(7000);
        dispatch({ type: 'TIMER_TOGGLE' });
        dispatch({ type: 'TIMER_NEXT' });
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(4000);
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining], [1, 56]);
        dispatch({ type: 'VOTE_CLOSE' }); // nobody reached the quorum: the dusk
        assert.equal(gameState.phase, 'dusk');
        assert.equal(isActive(), false, 'no interval on a screen without a timer');
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(gameState.phase, 'day');
        assert.deepEqual([gameState.timer.key, gameState.timer.index, gameState.timer.remaining, gameState.timer.running], ['day:1', 1, 56, false]);
    });

    it('the next day starts a new record (the key has the day number)', () => {
        resume(nextDay());
        assert.equal(gameState.phase, 'day');
        assert.deepEqual([gameState.timer.key, gameState.timer.index, gameState.timer.remaining], ['day:2', 0, 60]);
    });

    it('a day carries nothing over from the one before when the game is played on', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(9000);
        dispatch({ type: 'VOTE_CLOSE' });
        dispatch({ type: 'CONTINUE_GAME' }); // the dusk is over: the second night
        dispatch({ type: 'NIGHT_SELECT', payload: 'p6' });
        dispatch({ type: 'NIGHT_CONFIRM' });
        dispatch({ type: 'NIGHT_SELECT', payload: 'p7' });
        dispatch({ type: 'NIGHT_CONFIRM' });
        dispatch({ type: 'NIGHT_SELECT', payload: 'p1' });
        dispatch({ type: 'NIGHT_CONFIRM' });
        dispatch({ type: 'NIGHT_END' });
        dispatch({ type: 'CONTINUE_GAME' });
        assert.equal(gameState.phase, 'day');
        assert.deepEqual([gameState.timer.key, gameState.timer.remaining, gameState.timer.running], ['day:2', 60, false]);
    });

    it('the next day starts a new record even when the very same players are alive (the key alone tells the days apart)', () => {
        // nobody dies in the first night, nobody is eliminated by the vote, nobody dies in the second night: day 2 has day 1's speakers
        const dayTwo = nightOf(play(day(), votes({}), CONTINUE), 'p6', 'p6', 'p1');
        app.show(day());
        const dayOneOrder = [...gameState.timer.order];
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(20_000);
        dispatch({ type: 'TIMER_NEXT' });
        assert.equal(gameState.timer.index, 1);
        resume(play(dayTwo, CONTINUE), { timer: gameState.timer });
        assert.equal(gameState.phase, 'day');
        assert.deepEqual(gameState.timer.order, dayOneOrder, 'the same speakers');
        assert.deepEqual([gameState.timer.key, gameState.timer.index, gameState.timer.remaining, gameState.timer.running], ['day:2', 0, 60, false], 'but a fresh record for the new day');
    });

    it('a new game clears the record, and so does leaving for the welcome screen', () => {
        app.show(day());
        dispatch({ type: 'TIMER_NEXT' });
        assert.ok(gameState.timer);
        dispatch({ type: 'CONFIRM_NEW_GAME' });
        dispatch({ type: 'OPEN_MODAL', payload: 'confirm-modal' });
        env.el('btn-confirm-yes').onclick();
        assert.equal(gameState.game, null);
        assert.equal(gameState.timer, null);
        assert.equal(panelOf('day'), null);
        assert.equal(isActive(), false);

        app.show(day());
        dispatch({ type: 'NAVIGATE', payload: 'welcome' });
        assert.equal(gameState.timer, null, 'leaving to the welcome screen clears it');
    });

    it('night, morning, revote, dusk and ended have no panel and no interval', () => {
        const morning = nightOf(eight(), 'p5', 'p6', 'p1');
        const night = eight();
        const revote = play(defense(), CONTINUE);
        const dusk = play(day(), votes({}));
        for (const [name, game] of [['night', night], ['morning', morning], ['revote', revote], ['dusk', dusk]]) {
            app.show(game);
            assert.equal(app.getState(game).phase, name);
            assert.equal(panelOf('day'), null, name);
            assert.equal(panelOf('defense'), null, name);
            assert.equal(isActive(), false, name);
            assert.equal(env.clock.pending(), 0, name);
        }
    });
});

describe('what is saved, and what comes back', () => {
    it('the settings and the record are saved with the game; the save is version 7', () => {
        assert.equal(SAVE_VERSION, 7);
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(3000);
        const record = JSON.parse(env.storage.get(SAVE_KEY));
        assert.equal(record.version, 7);
        assert.deepEqual(record.state.settings.timers, DEFAULT_TIMERS);
        assert.deepEqual(record.state.debts, {});
        assert.equal(record.state.timer.remaining, 57);
        assert.equal(record.state.timer.key, 'day:1');
    });

    it('SAVE_VERSION 7 rejects a version 6 (and 5, 4) record: it is ignored, as an older save always is', () => {
        const game = day();
        for (const version of [4, 5, 6, 8]) {
            env.storage.set(SAVE_KEY, JSON.stringify({ version, state: { version: 1, phase: 'day', settings: { playersCount: 8 }, reveal: { index: 0 }, game } }));
            assert.equal(hasSavedGame(), false, `version ${version}`);
        }
        env.storage.set(SAVE_KEY, JSON.stringify({ version: 7, state: { version: 1, phase: 'day', settings: { playersCount: 8 }, reveal: { index: 0 }, game } }));
        assert.equal(hasSavedGame(), true);
    });

    it('a reload restores the same speaker and the same seconds, ALWAYS stopped', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(5000);
        dispatch({ type: 'TIMER_TOGGLE' });
        dispatch({ type: 'TIMER_NEXT' });
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(12000);
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.running], [1, 48, true], 'it was running');
        app.reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.deepEqual([gameState.timer.key, gameState.timer.index, gameState.timer.remaining, gameState.timer.running], ['day:1', 1, 48, false]);
        assert.equal(isActive(), false, 'a reload never resumes counting by itself');
        env.clock.tick(60_000);
        assert.equal(gameState.timer.remaining, 48, 'and never counts the time that passed');
        const panel = read('day');
        assert.equal(panel.clock, '۰۰:۴۸');
        assert.equal(panel.toggle.textContent, 'ادامه', 'the button offers to resume');
    });

    it('a record saved as running is restored stopped (restoreRecord), also through a real resume', () => {
        const running = { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 3, base: 60, total: 60, remaining: 22, running: true, finished: false, allDone: false };
        assert.equal(restoreRecord(running).running, false);
        assert.equal(restoreRecord(running).remaining, 22);
        resume(day(), { timer: running });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.running], [3, 22, false]);
        assert.equal(isActive(), false);
        assert.equal(env.clock.pending(), 0);
    });

    it('a restored record that is finished stays finished (and says so) without announcing it again', () => {
        const over = { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 0, base: 60, total: 60, remaining: 0, running: false, finished: true, allDone: false };
        resume(day(), { timer: over, timers: TIMERS_NO_DEBT });
        const panel = read('day');
        assert.equal(gameState.timer.finished, true);
        assert.equal(panel.status, fa['timer.up']);
        assert.equal(panel.live, '', 'no announcement on a reload');
    });

    it('a record that belongs to another day or has another speakers is replaced when the screen is drawn', () => {
        const old = { key: 'day:1', order: ['p1', 'p2'], index: 1, base: 60, total: 60, remaining: 10, running: false, finished: false, allDone: false };
        resume(day(), { timer: old });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.order.length], [0, 60, 8]);
    });

    it('damaged records are dropped, whatever storage holds', () => {
        const good = { key: 'day:1', order: ['p1', 'p2'], index: 0, base: 60, total: 60, remaining: 10, running: false, finished: false, allDone: false };
        const damaged = [
            null,
            'x',
            5,
            [],
            { ...good, key: 'night:1' },
            { ...good, key: 'day:' },
            { ...good, order: 'p1' },
            { ...good, order: [1, 2] },
            { ...good, order: ['p1', 'p1'] },
            { ...good, order: Array.from({ length: 21 }, (_, i) => `p${i}`) },
            { ...good, base: 14 },
            { ...good, base: 301 },
            { ...good, base: 60.5 },
            { ...good, base: undefined },
            { ...good, total: 14 },
            { ...good, total: 301 },
            { ...good, total: 60.5 },
            { ...good, total: 45 }, // an allowance below the base needs overtime debt on (see the debt tests)
            { ...good, total: 61 },
            { ...good, remaining: -1 }, // below 0 needs overtime debt on
            { ...good, key: 'defense:1', remaining: -1 },
            { ...good, remaining: 61 },
            { ...good, remaining: '10' },
            { ...good, index: -1 },
            { ...good, index: 3 },
            { ...good, key: 'defense:1', total: 400 }
        ];
        for (const raw of damaged) assert.equal(restoreRecord(raw), null, JSON.stringify(raw));
        assert.notEqual(restoreRecord(good), null);
    });

    it('settings read back from storage: each field as saved when legal, the default when not', () => {
        assert.deepEqual(restoreTimerSettings({ enabled: false, speakSeconds: 90, defenseSeconds: 45, debt: false }, DEFAULT_TIMERS), { enabled: false, speakSeconds: 90, defenseSeconds: 45, debt: false });
        assert.deepEqual(restoreTimerSettings({ enabled: 'yes', speakSeconds: 14, defenseSeconds: 301, debt: 'no' }, DEFAULT_TIMERS), DEFAULT_TIMERS);
        assert.deepEqual(restoreTimerSettings(undefined, DEFAULT_TIMERS), DEFAULT_TIMERS);
        assert.deepEqual(restoreTimerSettings([], DEFAULT_TIMERS), DEFAULT_TIMERS);
    });

    it('with timers saved as off there is no record and no panel after a reload', () => {
        resume(day(), { timers: { enabled: false, speakSeconds: 60, defenseSeconds: 60, debt: true }, timer: { key: 'day:1', order: ['p1'], index: 0, base: 60, total: 60, remaining: 5, running: true, finished: false, allDone: false } });
        assert.equal(gameState.settings.timers.enabled, false);
        assert.equal(gameState.timer, null);
        assert.equal(panelOf('day'), null);
        assert.equal(env.clock.pending(), 0);
    });
});

describe('the runner: an interval only while a timer counts', () => {
    it('no interval at the start, while paused, when finished, or after leaving the screen', () => {
        app.show(day());
        debtOff();
        assert.equal(isActive(), false);
        assert.equal(env.clock.pending(), 0);
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(isActive(), true);
        assert.equal(env.clock.pending(), 1, 'exactly one interval');
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(env.clock.pending(), 0, 'paused: none');
        dispatch({ type: 'TIMER_TOGGLE' });
        dispatch({ type: 'TIMER_TOGGLE' });
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(env.clock.pending(), 1, 'a start pressed again does not arm a second one');
        env.clock.tick(60_000);
        assert.equal(gameState.timer.remaining, 0);
        assert.equal(gameState.timer.finished, true);
        assert.equal(env.clock.pending(), 0, 'finished: none');
        dispatch({ type: 'TIMER_RESTART' });
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(env.clock.pending(), 1);
        dispatch({ type: 'VOTE_CLOSE' });
        assert.equal(env.clock.pending(), 0, 'another screen: none');
    });

    it('counts one second per second and shows it, and the countdown is not a live region', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(5000);
        assert.equal(read('day').clock, '۰۰:۵۵');
        env.clock.tick(1000);
        assert.equal(read('day').clock, '۰۰:۵۴');
        const parts = read('day');
        const live = parts.panel.children[3];
        assert.equal(live.getAttribute('aria-live'), 'polite');
        for (const node of [parts.panel, parts.panel.children[0], ...parts.panel.children[0].children, ...parts.panel.children[0].children[0].children]) {
            assert.equal(node.getAttribute('aria-live'), null, 'the countdown and the rest of the panel are not live');
        }
        assert.equal(live.textContent, '', 'nothing is announced while counting');
    });

    it('the last 10 seconds are "danger", 0 is "time is up" with one announcement, and the game is untouched (overtime debt off)', () => {
        app.show(day());
        debtOff();
        const gameBefore = JSON.stringify(gameState.game);
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(49_000);
        assert.equal(read('day').panel.classes.has('is-danger'), false, '11 seconds left: normal');
        env.clock.tick(1000);
        assert.equal(read('day').panel.classes.has('is-danger'), true, '10 seconds left');
        const announcements = [];
        env.clock.tick(9000);
        assert.equal(read('day').live, '', 'still no announcement at 1 second');
        env.clock.tick(1000);
        const done = read('day');
        assert.equal(done.panel.classes.has('is-finished'), true);
        assert.equal(done.status, fa['timer.up']);
        assert.equal(done.live, t('timer.live.up', { name: isolate('P1') }), 'one announcement, naming the speaker');
        announcements.push(done.live);
        env.clock.tick(5000);
        assert.equal(read('day').live, announcements[0], 'the same single line, not a new one every second');
        assert.equal(JSON.stringify(gameState.game), gameBefore, 'the game did not change');
        assert.equal(gameState.phase, 'day', 'time running out does not move the game on');
        dispatch({ type: 'VOTE_STEP', payload: { id: 'p2', delta: 1 } });
        assert.equal(app.session.voteCounts.p2, 1, 'voting still works');
    });

    it('asks for the screen wake lock when it starts counting (the browser test checks the lock is held while it runs)', () => {
        const source = readFileSync(new URL('../../js/app/timerRunner.js', import.meta.url), 'utf8');
        assert.match(source, /import \{ requestWakeLock \} from '..\/platform\/wakeLock\.js'/);
        assert.match(source, /setInterval\(onTick, TICK_MS\);\s*requestWakeLock\(\);/, 'the request is made right where the interval is armed');
    });

    it('page hidden: a running timer is paused, stays paused when the page returns, and the interval is gone', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(5000);
        document.visibilityState = 'hidden';
        for (const listener of env.logs.listeners.filter((l) => l.target === 'document' && l.type === 'visibilitychange')) listener.fn();
        assert.equal(gameState.timer.running, false);
        assert.equal(gameState.timer.remaining, 55);
        assert.equal(env.clock.pending(), 0);
        assert.equal(JSON.parse(env.storage.get(SAVE_KEY)).state.timer.running, false, 'the stop is saved');
        env.clock.tick(30_000);
        assert.equal(gameState.timer.remaining, 55, 'no time counted while hidden');
        document.visibilityState = 'visible';
        for (const listener of env.logs.listeners.filter((l) => l.target === 'document' && l.type === 'visibilitychange')) listener.fn();
        assert.equal(gameState.timer.running, false, 'it stays paused when the page returns');
        assert.equal(env.clock.pending(), 0);
        assert.equal(read('day').toggle.textContent, 'ادامه');
    });

    it('pagehide pauses too', () => {
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(2000);
        for (const listener of env.logs.listeners.filter((l) => l.target === 'window' && l.type === 'pagehide')) listener.fn();
        assert.equal(gameState.timer.running, false);
        assert.equal(saved().timer.running, false);
        assert.equal(saved().timer.remaining, 58);
    });

    it('the three actions are ignored on a screen without a timer, with timers off, and without a game', () => {
        for (const type of ['TIMER_TOGGLE', 'TIMER_NEXT', 'TIMER_RESTART']) {
            dispatch({ type });
            assert.equal(gameState.timer, null, `${type} on the welcome screen`);
        }
        app.show(nextDay());
        app.show(play(nightOf(eight(), 'p5', 'p6', 'p1'), CONTINUE, votes({})));
        assert.equal(gameState.phase, 'dusk');
        const before = JSON.stringify(gameState.timer);
        for (const type of ['TIMER_TOGGLE', 'TIMER_NEXT', 'TIMER_RESTART']) dispatch({ type });
        assert.equal(JSON.stringify(gameState.timer), before, 'a dusk has no timer: nothing moved');
        assert.equal(env.clock.pending(), 0);
    });

    it('the timer is not a game action: nothing is added to the game, and undo does not touch it', () => {
        app.show(day());
        const actionsBefore = gameState.game.actions.length;
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(4000);
        dispatch({ type: 'TIMER_NEXT' });
        dispatch({ type: 'TIMER_RESTART' });
        assert.equal(gameState.game.actions.length, actionsBefore);
        assert.equal(byId('btn-undo').disabled, false, 'undo is still the undo of the game');
    });
});

describe('the panel', () => {
    it('shows the first speaker, "Speaker 1 of N", the clock and three buttons that are not disabled', () => {
        app.show(day());
        const panel = read('day');
        assert.equal(panel.name, 'P1');
        assert.equal(panel.count, 'سخنران ۱ از ۸');
        assert.equal(panel.clock, '۰۱:۰۰');
        assert.deepEqual([panel.toggle.textContent, panel.next.textContent, panel.restart.textContent], ['شروع', 'نفر بعدی', 'از اول']);
        for (const button of [panel.toggle, panel.next, panel.restart]) assert.equal(button.getAttribute('aria-disabled'), null);
    });

    it('speaks English in English', () => {
        setLang('en');
        app.show(day());
        const panel = read('day');
        assert.equal(panel.count, 'Speaker 1 of 8');
        assert.equal(panel.clock, '01:00');
        assert.deepEqual([panel.toggle.textContent, panel.next.textContent, panel.restart.textContent], [en['timer.start'], en['timer.next'], en['timer.restart']]);
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(read('day').toggle.textContent, en['timer.pause']);
        env.clock.tick(2000);
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(read('day').toggle.textContent, en['timer.resume'], 'paused part-way: resume');
        dispatch({ type: 'TIMER_RESTART' });
        assert.equal(read('day').toggle.textContent, en['timer.start'], 'restarted: start again');
    });

    it('is updated in place: the same panel and the same buttons stay in the page (a pressed button keeps its focus)', () => {
        setLang('en');
        app.show(day());
        const before = read('day');
        dispatch({ type: 'TIMER_TOGGLE' });
        dispatch({ type: 'TIMER_NEXT' });
        const after = read('day');
        assert.equal(after.panel, before.panel);
        assert.equal(after.toggle, before.toggle);
        assert.equal(after.next, before.next);
        assert.equal(after.count, 'Speaker 2 of 8');
        assert.equal(after.name, 'P2');
        assert.equal(after.clock, '01:00');
        assert.equal(after.toggle.textContent, en['timer.start'], 'next stopped it: the moderator starts each speaker');
    });

    it('after the last speaker it says everyone has spoken and offers no turn', () => {
        setLang('en');
        app.show(day());
        for (let i = 0; i < 8; i++) dispatch({ type: 'TIMER_NEXT' });
        const panel = read('day');
        assert.equal(gameState.timer.allDone, true);
        assert.equal(panel.status, en['timer.allDone']);
        assert.equal(panel.toggle.getAttribute('aria-disabled'), 'true');
        assert.equal(panel.next.getAttribute('aria-disabled'), 'true');
        assert.equal(panel.restart.getAttribute('aria-disabled'), 'true');
        assert.equal(env.clock.pending(), 0);
    });

    it('the defense list marks the defender whose turn it is, and follows "next"', () => {
        resume(defense());
        const marks = () => byId('defense-list').children.map((li) => [li.dataset.id, li.classes.has('is-speaking'), li.getAttribute('aria-current')]);
        assert.deepEqual(marks(), [['p1', true, 'true'], ['p3', false, null]]);
        dispatch({ type: 'TIMER_NEXT' });
        assert.deepEqual(marks(), [['p1', false, null], ['p3', true, 'true']]);
        dispatch({ type: 'TIMER_NEXT' });
        assert.deepEqual(marks(), [['p1', false, null], ['p3', false, null]], 'nobody speaks once everyone has');
    });

    it('holds no secret: no role text is anywhere in it', () => {
        app.show(day());
        const text = JSON.stringify(read('day').panel, (key, value) => (key === 'parent' ? undefined : value));
        for (const lang of [en]) for (const role of ['mafia', 'godfather', 'doctor', 'detective', 'citizen']) assert.ok(!text.includes(lang[`role.${role}.name`]), role);
    });
});

describe('timers off', () => {
    it('a game dealt with timers off has no panel, no record and no interval on the day and defense screens', () => {
        resume(day(), { timers: { enabled: false, speakSeconds: 60, defenseSeconds: 60 } });
        assert.equal(panelOf('day'), null);
        assert.equal(gameState.timer, null);
        assert.equal(isActive(), false);
        for (const type of ['TIMER_TOGGLE', 'TIMER_NEXT', 'TIMER_RESTART']) dispatch({ type });
        assert.equal(gameState.timer, null);
        assert.equal(env.clock.pending(), 0);
        resume(defense(), { timers: { enabled: false, speakSeconds: 60, defenseSeconds: 60 } });
        assert.equal(panelOf('defense'), null);
        assert.equal(byId('defense-list').children.every((li) => !li.classes.has('is-speaking')), true);
    });
});

// ---------------------------------------------------------------------------------------------------
// Overtime debt, through the real action handler, runner and panel
// ---------------------------------------------------------------------------------------------------

/**
 * Overtime debt is opt-in (off by default), so every test below puts its game on screen with the switch ON, the way a
 * game dealt with the switch on is saved; an explicit `timers` of a test still wins.
 */
const TIMERS_DEBT = { ...TIMERS, debt: true };
const resumeDebt = (game, options = {}) => resume(game, { timers: TIMERS_DEBT, ...options });

/** The panel's debt line (the third line under the speaker's name), or null without a panel. */
const debtLine = (phase) => panelOf(phase)?.children[0].children[0].children[2].textContent ?? null;
const clockOf = (phase) => read(phase).clock;
/** Press Start and let `seconds` go by. */
const speak = (seconds) => {
    dispatch({ type: 'TIMER_TOGGLE' });
    env.clock.tick(seconds * 1000);
};
const NEXT = { type: 'TIMER_NEXT' };

describe('overtime: the day timer goes on below 0', () => {
    it('does not stop at 0: it counts into minus, in the danger look, with the word "overtime", and keeps running', () => {
        resumeDebt(day());
        speak(60);
        assert.equal(gameState.timer.remaining, 0);
        assert.equal(gameState.timer.running, true, 'still counting at 0');
        assert.equal(gameState.timer.finished, false);
        assert.equal(isActive(), true);
        env.clock.tick(15_000);
        const panel = read('day');
        assert.equal(gameState.timer.remaining, -15);
        assert.equal(panel.clock, '-۰۰:۱۵');
        assert.equal(panel.status, fa['timer.overtime']);
        assert.equal(panel.panel.classes.has('is-danger'), true);
        assert.equal(panel.panel.classes.has('is-finished'), false);
        assert.equal(panel.panel.dataset.state, 'danger');
        assert.equal(panel.panel.dataset.overtime, 'true');
        assert.equal(isActive(), true);
        assert.equal(panel.toggle.textContent, fa['timer.pause'], 'it can be paused');
    });

    it('announces ONCE, when the time reaches 0, and the line stays through the overtime', () => {
        resumeDebt(day());
        speak(59);
        assert.equal(read('day').live, '', 'nothing on the way down');
        env.clock.tick(1000);
        const line = t('timer.live.over', { name: isolate('P1') });
        assert.equal(read('day').live, line);
        env.clock.tick(30_000);
        assert.equal(read('day').live, line, 'the same single line, not a new one each second');
        assert.equal(gameState.timer.remaining, -30);
        // the line goes with the overtime: a restart empties it
        dispatch({ type: 'TIMER_RESTART' });
        assert.equal(read('day').live, '');
    });

    it('with the setting off the same minute stops at 0 and says "time is up" (step T1)', () => {
        resumeDebt(day());
        debtOff();
        speak(90);
        assert.deepEqual([gameState.timer.remaining, gameState.timer.running, gameState.timer.finished], [0, false, true]);
        assert.equal(read('day').status, fa['timer.up']);
        assert.equal(read('day').live, t('timer.live.up', { name: isolate('P1') }));
        assert.equal(isActive(), false);
    });

    it('the defense timer never goes below 0, with the setting on', () => {
        resumeDebt(defense());
        assert.equal(gameState.settings.timers.debt, true);
        speak(120);
        assert.deepEqual([gameState.timer.key, gameState.timer.remaining, gameState.timer.running, gameState.timer.finished], ['defense:1', 0, false, true]);
        assert.equal(read('defense').status, fa['timer.up']);
        assert.equal(read('defense').panel.dataset.overtime, undefined);
    });

    it('stops counting at -3599: no interval, the clock reads -59:59, and Start is not offered', () => {
        resumeDebt(day());
        speak(60 + MAX_OVERTIME - 1);
        assert.equal(gameState.timer.remaining, -(MAX_OVERTIME - 1));
        assert.equal(isActive(), true);
        env.clock.tick(1000);
        assert.deepEqual([gameState.timer.remaining, gameState.timer.running], [-MAX_OVERTIME, false]);
        assert.equal(isActive(), false);
        assert.equal(env.clock.pending(), 0);
        env.clock.tick(120_000);
        assert.equal(gameState.timer.remaining, -MAX_OVERTIME, 'it goes no further');
        const panel = read('day');
        assert.equal(panel.clock, '-۵۹:۵۹');
        assert.equal(panel.toggle.getAttribute('aria-disabled'), 'true');
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.equal(gameState.timer.running, false, 'the button does nothing there');
        dispatch(NEXT);
        assert.equal(gameState.debts.p1, -MAX_OVERTIME, 'but Next still settles it');
    });

    it('pausing in overtime stops the interval and keeps the negative seconds; resuming goes on', () => {
        resumeDebt(day());
        speak(70);
        dispatch({ type: 'TIMER_TOGGLE' });
        assert.deepEqual([gameState.timer.remaining, gameState.timer.running], [-10, false]);
        assert.equal(isActive(), false);
        env.clock.tick(20_000);
        assert.equal(gameState.timer.remaining, -10);
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(5000);
        assert.equal(gameState.timer.remaining, -15);
        assert.deepEqual(gameState.debts, {}, 'pausing and resuming settle nothing');
    });

    it('a hidden page pauses an overtime that is running, and the stop is saved', () => {
        resumeDebt(day());
        speak(75);
        document.visibilityState = 'hidden';
        for (const listener of env.logs.listeners.filter((l) => l.target === 'document' && l.type === 'visibilitychange')) listener.fn();
        assert.deepEqual([gameState.timer.remaining, gameState.timer.running], [-15, false]);
        assert.equal(isActive(), false);
        assert.equal(JSON.parse(env.storage.get(SAVE_KEY)).state.timer.running, false);
        assert.equal(JSON.parse(env.storage.get(SAVE_KEY)).state.timer.remaining, -15);
        env.clock.tick(60_000);
        assert.equal(gameState.timer.remaining, -15, 'nothing counted while hidden');
    });
});

describe('overtime: Next settles the speaker who leaves', () => {
    it('over the minute by 15: the debt is saved, and the same player\'s next turn is 15 shorter', () => {
        resumeDebt(day());
        speak(75);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, { p1: -15 });
        assert.deepEqual([gameState.timer.index, gameState.timer.total, gameState.timer.remaining, gameState.timer.running], [1, 60, 60, false], 'the next speaker has no debt: the full minute');
        assert.equal(JSON.parse(env.storage.get(SAVE_KEY)).state.debts.p1, -15, 'saved with the game');
        // the second day of the same players
        resumeDebt(nextDay(), { debts: gameState.debts });
        assert.equal(gameState.timer.key, 'day:2');
        assert.deepEqual([gameState.timer.base, gameState.timer.total, gameState.timer.remaining], [60, 45, 45]);
        assert.equal(read('day').clock, '۰۰:۴۵');
    });

    it('the whole story: debt 15, then 40 seconds spoken of the 45 clears it, and the 5 spare are not kept', () => {
        resumeDebt(day(), { debts: { p1: -15 } });
        assert.equal(gameState.timer.total, 45);
        speak(40);
        assert.equal(gameState.timer.remaining, 5);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, {});
        assert.equal(JSON.parse(env.storage.get(SAVE_KEY)).state.debts.p1, undefined);
    });

    it('Next on a player who never started settles with used 0: the debt is paid off', () => {
        resumeDebt(day(), { debts: { p1: -15 } });
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, {});
        assert.equal(gameState.timer.index, 1);
    });

    it('unused time is not kept: a player who speaks 20 of 60 has no credit, and the next player\'s allowance is the base', () => {
        resumeDebt(day());
        speak(20);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, {});
        assert.equal(gameState.timer.total, 60);
    });

    it('the next speaker\'s own debt is taken off THEIR turn: the allowance and the debt show on the panel', () => {
        resumeDebt(day(), { debts: { p2: -15 } });
        assert.equal(debtLine('day'), '', 'p1 owes nothing: no line');
        dispatch(NEXT);
        assert.deepEqual([gameState.timer.index, gameState.timer.total, gameState.timer.remaining], [1, 45, 45]);
        assert.equal(read('day').clock, '۰۰:۴۵');
        assert.equal(debtLine('day'), t('timer.debt', { allowance: '۴۵', debt: '۱۵' }));
        assert.equal(debtLine('day'), 'سهم زمان ۴۵ ثانیه، بدهی ۱۵ ثانیه');
    });

    it('the debt line is in the language of the page, and numbers go through the formatter', () => {
        resumeDebt(day(), { debts: { p1: -15 } });
        assert.equal(debtLine('day'), 'سهم زمان ۴۵ ثانیه، بدهی ۱۵ ثانیه');
        setLang('en');
        resumeDebt(day());
        resumeDebt(day(), { debts: { p1: -15 } });
        assert.equal(debtLine('day'), 'Allowance 45 s, debt 15 s');
    });

    it('a debt deeper than the base: the allowance is the floor, 15', () => {
        resumeDebt(day(), { debts: { p1: -100 } });
        assert.deepEqual([gameState.timer.total, gameState.timer.remaining], [15, 15]);
        assert.equal(debtLine('day'), 'سهم زمان ۱۵ ثانیه، بدهی ۱۰۰ ثانیه');
    });

    it('Next on the last speaker settles that speaker and ends the segment: everyone has spoken', () => {
        resumeDebt(day());
        for (let i = 0; i < 7; i++) dispatch(NEXT);
        assert.equal(gameState.timer.index, 7);
        speak(65);
        dispatch(NEXT);
        assert.equal(gameState.timer.allDone, true);
        assert.deepEqual(gameState.debts, { p8: -5 });
        assert.equal(read('day').status, fa['timer.allDone']);
        assert.equal(isActive(), false);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, { p8: -5 }, 'one more Next settles nothing more');
    });

    it('with the setting off Next settles nothing, whatever was said before', () => {
        resumeDebt(day(), { timers: TIMERS_NO_DEBT, debts: { p1: -15 } });
        assert.equal(gameState.timer.total, 60, 'the debt is not looked at');
        assert.equal(debtLine('day'), '', 'and not shown');
        speak(90);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, { p1: -15 }, 'untouched');
        assert.equal(gameState.timer.total, 60);
    });

    it('the defense timer does not settle: Next there leaves the debts alone', () => {
        resumeDebt(defense(), { debts: { p1: -15 } });
        assert.equal(gameState.timer.total, 30, 'the defense time, no debt in it');
        speak(40);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, { p1: -15 });
        assert.equal(debtLine('defense'), '');
    });

    it('Restart does not settle: it gives the whole allowance back, drops the overtime of that attempt, and the debts stay', () => {
        resumeDebt(day(), { debts: { p1: -15, p3: -4 } });
        speak(80);
        assert.equal(gameState.timer.remaining, -35);
        dispatch({ type: 'TIMER_RESTART' });
        assert.deepEqual([gameState.timer.remaining, gameState.timer.total, gameState.timer.running], [45, 45, false]);
        assert.deepEqual(gameState.debts, { p1: -15, p3: -4 });
        assert.equal(read('day').status, '');
        assert.equal(read('day').panel.dataset.overtime, undefined);
    });

    it('a dead player is never in the order, and their debt is just not used', () => {
        resumeDebt(dayWithADeadPlayer(), { debts: { p5: -30, p6: -10 } });
        assert.ok(!gameState.timer.order.includes('p5'));
        const totals = [];
        for (let i = 0; i < gameState.timer.order.length; i++) {
            totals.push([gameState.timer.order[gameState.timer.index], gameState.timer.total]);
            dispatch(NEXT);
        }
        assert.deepEqual(totals.find(([id]) => id === 'p6'), ['p6', 50]);
        assert.ok(totals.every(([id]) => id !== 'p5'));
        assert.equal(gameState.debts.p5, -30, 'untouched');
        assert.equal(gameState.timer.allDone, true);
    });
});

describe('overtime: what is saved, restored and cleared', () => {
    it('debts and an overtime record survive a reload: the debts as they were, the timer paused where it was (below 0)', () => {
        resumeDebt(day());
        speak(75);
        dispatch({ type: 'TIMER_TOGGLE' });
        dispatch(NEXT);
        speak(80);
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.running], [1, -20, true], 'running in overtime when the page goes');
        app.reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.deepEqual(gameState.debts, { p1: -15 });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.running, gameState.timer.total], [1, -20, false, 60]);
        assert.equal(isActive(), false);
        env.clock.tick(60_000);
        assert.equal(gameState.timer.remaining, -20, 'no time was counted while away');
        const panel = read('day');
        assert.equal(panel.clock, '-۰۰:۲۰');
        assert.equal(panel.status, fa['timer.overtime']);
        assert.equal(panel.live, '', 'a reload announces nothing');
    });

    it('a restored overtime record with the setting saved as off is not legal: the screen gets a fresh record', () => {
        const bad = { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 2, base: 60, total: 60, remaining: -9, running: false, finished: false, allDone: false };
        resumeDebt(day(), { timer: bad, timers: TIMERS_NO_DEBT });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining], [0, 60]);
        resumeDebt(day(), { timer: bad });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining], [2, -9], 'with the setting on the same record is fine');
    });

    it('illegal debts in a save fall back to none; the legal ones of the game\'s players stay', () => {
        resumeDebt(day(), { debts: { p1: -15, p2: 5, p3: -3600, p4: -2.5, p5: '-5', p9: -5, constructor: -3 } });
        assert.deepEqual(gameState.debts, { p1: -15 });
        for (const debts of [null, 7, 'x', [-5], undefined]) {
            resumeDebt(day(), { debts });
            assert.deepEqual(gameState.debts, {}, String(debts));
        }
    });

    it('a save from before overtime debt (no `debts`, no `debt` setting) comes back with the defaults: no debts, debt off', () => {
        resumeDebt(day(), { timers: { enabled: true, speakSeconds: 60, defenseSeconds: 30 } });
        assert.deepEqual(gameState.debts, {});
        assert.equal(gameState.settings.timers.debt, false);
    });

    it('the allowance of the saved turn comes back with the record, not worked out again from the debts', () => {
        resumeDebt(day());
        resumeDebt(day(), { debts: { p1: -15 } });
        assert.equal(gameState.timer.total, 45);
        speak(10);
        app.reload();
        dispatch({ type: 'RESUME_GAME' });
        assert.deepEqual([gameState.timer.base, gameState.timer.total, gameState.timer.remaining], [60, 45, 35]);
    });

    it('a new game clears the debts, and the save with them', () => {
        resumeDebt(day(), { debts: { p1: -15 } });
        assert.deepEqual(gameState.debts, { p1: -15 });
        dispatch({ type: 'CONFIRM_NEW_GAME' });
        env.el('btn-confirm-yes').onclick();
        assert.equal(gameState.game, null);
        assert.deepEqual(gameState.debts, {});
        assert.equal(env.storage.get(SAVE_KEY), undefined, 'the save is gone with them');
        // after the next deal there is still nothing owed
        resumeDebt(day());
        assert.deepEqual(gameState.debts, {});
    });

    it('"new game" at the end of a finished game clears them without a question', () => {
        const ready = play(eight(), kill('p5'), save('p5'), check('p1'));
        const dusk = play(ready, END, CONTINUE, votes({ p1: 4 }), CONTINUE, votes({ p1: 5 }));
        const night2 = play(dusk, CONTINUE);
        const ended = play(night2, kill('p5'), save('p5'), check('p3'), END, CONTINUE, votes({ p2: 4 }), CONTINUE, votes({ p2: 5 }), CONTINUE);
        resumeDebt(ended, { debts: { p1: -15 } });
        assert.equal(gameState.phase, 'ended');
        assert.deepEqual(gameState.debts, { p1: -15 }, 'they are still there on the last screen');
        dispatch({ type: 'NEW_GAME_NOW' });
        assert.equal(gameState.game, null);
        assert.deepEqual(gameState.debts, {});
    });

    it('undoing a game action does not change the debts', () => {
        resumeDebt(day(), { debts: { p1: -15, p4: -2 } });
        speak(70);
        dispatch(NEXT);
        assert.deepEqual(gameState.debts, { p1: -25, p4: -2 });
        dispatch({ type: 'VOTE_CLOSE' });
        assert.equal(gameState.phase, 'dusk');
        dispatch({ type: 'UNDO_GAME' });
        assert.equal(gameState.phase, 'day');
        assert.deepEqual(gameState.debts, { p1: -25, p4: -2 });
        dispatch({ type: 'UNDO_GAME' });
        assert.notEqual(gameState.phase, 'day', 'back in the night');
        assert.deepEqual(gameState.debts, { p1: -25, p4: -2 }, 'not even when the undo goes back to the night');
    });
});
