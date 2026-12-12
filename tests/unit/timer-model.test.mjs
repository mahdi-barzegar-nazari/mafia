/**
 * ui/timerModel.js: the moderator timer without the DOM, the clock or an interval. Every function is pure and
 * returns a new record; time is counted in whole seconds (one `tick` = one second), so a record can never be "caught
 * up" against a clock, and `remaining` can never be negative. Who speaks comes from the engine's state: the LIVING
 * players on the day screen, the defenders (in the order the defense list shows) on the defense screen.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { getState } from '../../js/game/engine.js';
import { CONTINUE, END, deepFreeze, eight, kill, nightOf, play, save, check, votes } from './helpers/gameKit.mjs';
import {
    DANGER_SECONDS,
    clockText,
    currentId,
    next,
    pause,
    panelState,
    restart,
    secondsFor,
    startSegment,
    tick,
    timerPlan,
    toggle
} from '../../js/ui/timerModel.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const IDS = ['p1', 'p2', 'p3', 'p4'];

const fresh = (extra = {}) => ({ ...startSegment({ key: 'day:1', order: IDS, seconds: 60 }), ...extra });
const running = (extra = {}) => fresh({ running: true, ...extra });

/** The day of a game where p5 was eliminated in the first night (the doctor saved someone else). */
const dayWithADeadPlayer = () => play(nightOf(eight(), 'p5', 'p6', 'p1'), CONTINUE);
/** The day of a game where nobody died. */
const dayWithNoDeath = () => play(nightOf(eight(), 'p5', 'p5', 'p1'), CONTINUE);
/** The defense of a game where p3 got 2 votes, p1 4 and p6 4 in the first vote (4 is the quorum of 8). */
const defenseOfThree = () => play(dayWithNoDeath(), votes({ p3: 4, p6: 4, p1: 4 }));

describe('startSegment', () => {
    it('starts on the first speaker with the full time, stopped, with nothing finished', () => {
        assert.deepEqual(startSegment({ key: 'day:1', order: IDS, seconds: 60 }), {
            key: 'day:1',
            order: IDS,
            index: 0,
            total: 60,
            remaining: 60,
            running: false,
            finished: false,
            allDone: false
        });
    });

    it('copies the order it is given, so the caller cannot change the record afterwards', () => {
        const order = [...IDS];
        const record = startSegment({ key: 'day:1', order, seconds: 60 });
        order.push('p9');
        assert.deepEqual(record.order, IDS);
    });

    it('is safe with an empty order: nobody to time, so everyone has "spoken" already', () => {
        const record = startSegment({ key: 'day:1', order: [], seconds: 60 });
        assert.equal(record.allDone, true);
        assert.equal(record.running, false);
        assert.equal(currentId(record), null);
        for (const move of [tick, toggle, next, restart, pause]) assert.doesNotThrow(() => move(record));
        assert.deepEqual(next(record), record);
        assert.doesNotThrow(() => startSegment({ key: 'day:1', order: undefined, seconds: 60 }));
        assert.equal(startSegment({ key: 'day:1', order: null, seconds: 60 }).allDone, true);
    });

    it('a seconds value that is not a whole number of at least 1 counts as 1 (the form has already judged the real ones)', () => {
        for (const seconds of [0, -5, 2.5, NaN, '60', undefined, null]) assert.equal(startSegment({ key: 'day:1', order: IDS, seconds }).total, 1, String(seconds));
    });
});

describe('tick', () => {
    it('takes away exactly one second', () => {
        const after = tick(running());
        assert.equal(after.remaining, 59);
        assert.equal(after.running, true);
        assert.equal(after.finished, false);
        assert.equal(tick(tick(tick(running()))).remaining, 57);
    });

    it('does not look at `running` (the runner only ticks a running record; a fresh one is stopped)', () => {
        assert.equal(tick(fresh()).remaining, 59);
    });

    it('at 0 it stops the record and marks it finished', () => {
        const last = tick(running({ remaining: 1 }));
        assert.equal(last.remaining, 0);
        assert.equal(last.running, false);
        assert.equal(last.finished, true);
        assert.equal(last.index, 0, 'the speaker does not change by itself');
    });

    it('never goes below 0, however many extra ticks come', () => {
        let record = running({ remaining: 3 });
        for (let i = 0; i < 500; i++) {
            record = tick(record);
            assert.ok(record.remaining >= 0, `tick ${i + 1}`);
        }
        assert.equal(record.remaining, 0);
        assert.equal(record.finished, true);
        // a record that still says "running" at 0 (it should not exist) is held at 0 too
        const stuck = tick(running({ remaining: 0 }));
        assert.equal(stuck.remaining, 0);
        assert.equal(stuck.finished, true);
        assert.equal(stuck.running, false);
    });

    it('leaves a record with nobody to time as it is', () => {
        const done = next(next(next(next(fresh()))));
        assert.equal(done.allDone, true);
        assert.equal(tick(done), done);
    });

    it('does not change the record it is given', () => {
        const record = deepFreeze(running());
        assert.doesNotThrow(() => tick(record));
        assert.equal(record.remaining, 60);
    });
});

describe('toggle, next, restart', () => {
    it('toggle starts, pauses and resumes, and never touches the seconds', () => {
        const started = toggle(fresh());
        assert.equal(started.running, true);
        assert.equal(started.remaining, 60);
        const paused = toggle(tick(tick(started)));
        assert.equal(paused.running, false);
        assert.equal(paused.remaining, 58);
        const resumed = toggle(paused);
        assert.equal(resumed.running, true);
        assert.equal(resumed.remaining, 58);
    });

    it('toggle does nothing once the time is up, or when everyone has spoken', () => {
        const over = tick(running({ remaining: 1 }));
        assert.equal(toggle(over), over);
        const done = next(next(next(next(fresh()))));
        assert.equal(toggle(done), done);
    });

    it('next moves to the next speaker with the FULL time again, and stops the timer', () => {
        const midway = tick(tick(tick(running())));
        assert.equal(midway.remaining, 57);
        const after = next(midway);
        assert.equal(after.index, 1);
        assert.equal(currentId(after), 'p2');
        assert.equal(after.remaining, 60, 'the full time, not what was left');
        assert.equal(after.running, false, 'the moderator presses start for each speaker');
        assert.equal(after.finished, false);
        assert.equal(after.allDone, false);
    });

    it('next after the time was up gives the next speaker a clean start', () => {
        const over = tick(running({ remaining: 1 }));
        const after = next(over);
        assert.deepEqual([after.index, after.remaining, after.running, after.finished], [1, 60, false, false]);
    });

    it('next on the last speaker makes the record allDone: nobody has a turn', () => {
        let record = fresh();
        const seen = [currentId(record)];
        for (let i = 0; i < 3; i++) {
            record = next(record);
            seen.push(currentId(record));
        }
        assert.deepEqual(seen, IDS);
        const done = next(record);
        assert.equal(done.allDone, true);
        assert.equal(currentId(done), null);
        assert.equal(done.running, false);
        assert.equal(done.finished, false);
        assert.equal(next(done), done, 'one more next changes nothing');
        assert.equal(restart(done), done);
    });

    it('restart gives the same speaker the full time again, stopped, and clears "time is up"', () => {
        const midway = tick(tick(running({ index: 2 })));
        const again = restart(midway);
        assert.deepEqual([again.index, again.remaining, again.running, again.finished], [2, 60, false, false]);
        const over = tick(running({ remaining: 1, index: 1 }));
        assert.deepEqual([restart(over).index, restart(over).remaining, restart(over).finished], [1, 60, false]);
    });

    it('pause stops a running record and leaves any other as it is', () => {
        assert.equal(pause(running()).running, false);
        const stopped = fresh();
        assert.equal(pause(stopped), stopped);
        assert.equal(pause(null), null);
    });

    it('a missing record is passed through by every move', () => {
        for (const move of [tick, toggle, next, restart, pause]) assert.equal(move(null), null);
    });
});

describe('who speaks (timerPlan)', () => {
    it('day: the living players, in player order, for the key of the day', () => {
        const plan = timerPlan(getState(dayWithNoDeath()));
        assert.deepEqual(plan, { kind: 'day', key: 'day:1', order: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] });
    });

    it('day: a dead player is never in the order', () => {
        const state = getState(dayWithADeadPlayer());
        assert.equal(state.players.find((p) => p.id === 'p5').alive, false);
        const plan = timerPlan(state);
        assert.deepEqual(plan.order, ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8']);
        assert.ok(!plan.order.includes('p5'));
    });

    it('next never selects a dead player: walking through the day visits exactly the living, in order', () => {
        const plan = timerPlan(getState(dayWithADeadPlayer()));
        let record = startSegment({ key: plan.key, order: plan.order, seconds: 60 });
        const visited = [];
        while (!record.allDone) {
            visited.push(currentId(record));
            record = next(record);
        }
        assert.deepEqual(visited, ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8']);
    });

    it('the key carries the day number: the second day is `day:2`', () => {
        let game = play(dayWithNoDeath(), votes({}), CONTINUE); // the vote closes with no quorum, the dusk ends, the second night begins
        game = play(game, kill('p6'), save('p7'), check('p1'), END, CONTINUE);
        const state = getState(game);
        assert.equal(state.phase, 'day');
        assert.equal(timerPlan(state).key, 'day:2');
    });

    it('defense: the defenders in the order the defense list shows (most votes first, then player order), key `defense:<day>`', () => {
        const state = getState(play(dayWithNoDeath(), votes({ p3: 5, p6: 4, p1: 4 })));
        assert.equal(state.phase, 'defense');
        const plan = timerPlan(state);
        assert.deepEqual(plan, { kind: 'defense', key: 'defense:1', order: ['p3', 'p1', 'p6'] });
    });

    it('defense: the same three defenders when the votes are equal come in player order', () => {
        const state = getState(defenseOfThree());
        assert.deepEqual(timerPlan(state).order, ['p1', 'p3', 'p6']);
    });

    it('is null for the phases without a timer: night, morning, revote, dusk and ended', () => {
        const night = eight();
        const ready = play(night, kill('p5'), save('p6'), check('p1'));
        const morning = play(ready, END);
        const revote = play(defenseOfThree(), CONTINUE);
        const dusk = play(dayWithNoDeath(), votes({}));
        assert.equal(getState(night).phase, 'night');
        assert.equal(getState(morning).phase, 'morning');
        assert.equal(getState(revote).phase, 'revote');
        assert.equal(getState(dusk).phase, 'dusk');
        for (const game of [night, ready, morning, revote, dusk]) assert.equal(timerPlan(getState(game)), null, getState(game).phase);
    });

    it('is null for something that is not a state', () => {
        for (const value of [null, undefined, 5, 'day', {}, { phase: 'day' }, []]) assert.equal(timerPlan(value), null, String(value));
    });

    it('secondsFor picks the speaking time for the day and the defense time for the defense', () => {
        const timers = { enabled: true, speakSeconds: 45, defenseSeconds: 90 };
        assert.equal(secondsFor('day', timers), 45);
        assert.equal(secondsFor('defense', timers), 90);
    });
});

describe('what the screen shows (clockText, panelState)', () => {
    it('writes MM:SS in plain digits', () => {
        assert.deepEqual([60, 59, 5, 0, 300, 125, 600].map(clockText), ['01:00', '00:59', '00:05', '00:00', '05:00', '02:05', '10:00']);
    });

    it('treats a negative or odd value as 0', () => {
        for (const value of [-1, -60, NaN, undefined, null, 1.5, '30']) assert.equal(clockText(value), '00:00', String(value));
    });

    it('panelState: normal, danger in the last 10 seconds (running or not), finished at 0, allDone at the end', () => {
        assert.equal(DANGER_SECONDS, 10);
        assert.equal(panelState(fresh()), 'normal');
        assert.equal(panelState(fresh({ remaining: 11 })), 'normal');
        assert.equal(panelState(fresh({ remaining: 10 })), 'danger');
        assert.equal(panelState(fresh({ remaining: 10, running: true })), 'danger');
        assert.equal(panelState(fresh({ remaining: 1 })), 'danger');
        assert.equal(panelState(tick(running({ remaining: 1 }))), 'finished');
        assert.equal(panelState(next(next(next(next(fresh()))))), 'allDone');
        assert.equal(panelState(null), 'normal');
    });
});

describe('the model is pure', () => {
    const source = readFileSync(`${ROOT}js/ui/timerModel.js`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

    it('reads no clock, starts no interval and touches no page or storage (a source scan)', () => {
        for (const [what, pattern] of [
            ['document', /\bdocument\b/],
            ['window', /\bwindow\b/],
            ['localStorage', /\blocalStorage\b/],
            ['Date', /\bDate\b/],
            ['performance', /\bperformance\b/],
            ['setInterval', /\bsetInterval\b/],
            ['setTimeout', /\bsetTimeout\b/],
            ['requestAnimationFrame', /\brequestAnimationFrame\b/],
            ['Math.random', /\bMath\s*\.\s*random\b/]
        ]) assert.doesNotMatch(source, pattern, what);
    });

    it('imports only the limits (core/config.js) and the engine\'s public view', () => {
        const imports = [...source.matchAll(/from\s*'([^']+)'/g)].map((m) => m[1]);
        assert.deepEqual(imports.sort(), ['../core/config.js', '../game/view.js']);
    });
});
