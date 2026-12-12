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
import { restoreRecord, restoreTimerSettings, startSegment, syncSegment } from '../../js/ui/timerModel.js';

const app = await createGameApp();
const { env, byId, dispatch, gameState, SAVE_KEY, setLang } = app;
const { isActive } = await import('../../js/app/timerRunner.js');
const { hasSavedGame } = await import('../../js/ui/savedGame.js');
const { isolate, t } = await import('../../js/i18n/index.js');

const TIMERS = { enabled: true, speakSeconds: 60, defenseSeconds: 30 };
const IDS = ['p1', 'p2', 'p3'];

/** The day of a game where nobody died: p1 to p8 are alive. */
const day = () => play(nightOf(eight(), 'p5', 'p5', 'p1'), CONTINUE);
/** The day of a game where p5 died in the night. */
const dayWithADeadPlayer = () => play(nightOf(eight(), 'p5', 'p6', 'p1'), CONTINUE);
const defense = () => play(day(), votes({ p1: 4, p3: 4 }));
const nextDay = () => play(day(), votes({}), CONTINUE, kill('p6'), save('p7'), check('p1'), END, CONTINUE);

/** Put `game` on its screen with `timer` and `timers` in the saved record, the way a reload does. */
function resume(game, { timer, timers = TIMERS } = {}) {
    const derived = app.getState(game).phase;
    env.storage.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, state: { version: 1, phase: derived, settings: { playersCount: 8, timers }, reveal: { index: 0 }, game, ...(timer === undefined ? {} : { timer }) } }));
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
        assert.deepEqual(gameState.timer, { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 0, total: 60, remaining: 60, running: false, finished: false, allDone: false });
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
    it('the settings and the record are saved with the game; the save is version 5', () => {
        assert.equal(SAVE_VERSION, 5);
        app.show(day());
        dispatch({ type: 'TIMER_TOGGLE' });
        env.clock.tick(3000);
        const record = JSON.parse(env.storage.get(SAVE_KEY));
        assert.equal(record.version, 5);
        assert.deepEqual(record.state.settings.timers, DEFAULT_TIMERS);
        assert.equal(record.state.timer.remaining, 57);
        assert.equal(record.state.timer.key, 'day:1');
    });

    it('SAVE_VERSION 5 rejects a version 4 record: it is ignored, as an older save always is', () => {
        const game = day();
        env.storage.set(SAVE_KEY, JSON.stringify({ version: 4, state: { version: 1, phase: 'day', settings: { playersCount: 8 }, reveal: { index: 0 }, game } }));
        assert.equal(hasSavedGame(), false);
        env.storage.set(SAVE_KEY, JSON.stringify({ version: 5, state: { version: 1, phase: 'day', settings: { playersCount: 8 }, reveal: { index: 0 }, game } }));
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
        const running = { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 3, total: 60, remaining: 22, running: true, finished: false, allDone: false };
        assert.equal(restoreRecord(running).running, false);
        assert.equal(restoreRecord(running).remaining, 22);
        resume(day(), { timer: running });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.running], [3, 22, false]);
        assert.equal(isActive(), false);
        assert.equal(env.clock.pending(), 0);
    });

    it('a restored record that is finished stays finished (and says so) without announcing it again', () => {
        const over = { key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'], index: 0, total: 60, remaining: 0, running: false, finished: true, allDone: false };
        resume(day(), { timer: over });
        const panel = read('day');
        assert.equal(gameState.timer.finished, true);
        assert.equal(panel.status, fa['timer.up']);
        assert.equal(panel.live, '', 'no announcement on a reload');
    });

    it('a record that belongs to another day or has another speakers is replaced when the screen is drawn', () => {
        const old = { key: 'day:1', order: ['p1', 'p2'], index: 1, total: 60, remaining: 10, running: false, finished: false, allDone: false };
        resume(day(), { timer: old });
        assert.deepEqual([gameState.timer.index, gameState.timer.remaining, gameState.timer.order.length], [0, 60, 8]);
    });

    it('damaged records are dropped, whatever storage holds', () => {
        const good = { key: 'day:1', order: ['p1', 'p2'], index: 0, total: 60, remaining: 10, running: false, finished: false, allDone: false };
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
            { ...good, total: 14 },
            { ...good, total: 301 },
            { ...good, total: 60.5 },
            { ...good, remaining: -1 },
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
        assert.deepEqual(restoreTimerSettings({ enabled: false, speakSeconds: 90, defenseSeconds: 45 }, DEFAULT_TIMERS), { enabled: false, speakSeconds: 90, defenseSeconds: 45 });
        assert.deepEqual(restoreTimerSettings({ enabled: 'yes', speakSeconds: 14, defenseSeconds: 301 }, DEFAULT_TIMERS), DEFAULT_TIMERS);
        assert.deepEqual(restoreTimerSettings(undefined, DEFAULT_TIMERS), DEFAULT_TIMERS);
        assert.deepEqual(restoreTimerSettings([], DEFAULT_TIMERS), DEFAULT_TIMERS);
    });

    it('with timers saved as off there is no record and no panel after a reload', () => {
        resume(day(), { timers: { enabled: false, speakSeconds: 60, defenseSeconds: 60 }, timer: { key: 'day:1', order: ['p1'], index: 0, total: 60, remaining: 5, running: true, finished: false, allDone: false } });
        assert.equal(gameState.settings.timers.enabled, false);
        assert.equal(gameState.timer, null);
        assert.equal(panelOf('day'), null);
        assert.equal(env.clock.pending(), 0);
    });
});

describe('the runner: an interval only while a timer counts', () => {
    it('no interval at the start, while paused, when finished, or after leaving the screen', () => {
        app.show(day());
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

    it('the last 10 seconds are "danger", 0 is "time is up" with one announcement, and the game is untouched', () => {
        app.show(day());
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
