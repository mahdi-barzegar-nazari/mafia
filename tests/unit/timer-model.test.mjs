/**
 * ui/timerModel.js: the moderator timer without the DOM, the clock or an interval. Every function is pure and
 * returns a new record; time is counted in whole seconds (one `tick` = one second), so a record can never be "caught
 * up" against a clock, and `remaining` can only go below 0 on the day with overtime debt on (the `timers` argument of
 * `tick`; without it every function behaves as in step T1). Who speaks comes from the engine's state: the LIVING
 * players on the day screen, the defenders (in the order the defense list shows) on the defense screen. The overtime
 * debt itself (allowance, settling, restoring) is at the end of this file.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TIMERS } from '../../js/core/config.js';
import { getState } from '../../js/game/engine.js';
import { CONTINUE, END, deepFreeze, eight, kill, nightOf, play, save, check, votes } from './helpers/gameKit.mjs';
import {
    DANGER_SECONDS,
    MAX_OVERTIME,
    allowance,
    carryOf,
    clockText,
    currentId,
    isOvertime,
    next,
    overtimeOn,
    pause,
    panelState,
    passTurn,
    restart,
    restoreDebts,
    restoreRecord,
    restoreTimerSettings,
    secondsFor,
    settle,
    settledCarry,
    startSegment,
    syncSegment,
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
            base: 60,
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

    it('treats an odd value (not a whole number) as 0', () => {
        for (const value of [NaN, undefined, null, 1.5, '30', Infinity]) assert.equal(clockText(value), '00:00', String(value));
    });

    it('writes overtime (below 0) as a minus sign and MM:SS', () => {
        assert.deepEqual([-1, -59, -60, -75, -3599].map(clockText), ['-00:01', '-00:59', '-01:00', '-01:15', '-59:59']);
        assert.equal(clockText(0), '00:00', 'zero has no sign');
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

    it('panelState: overtime is the danger look too, and isOvertime says it is below 0', () => {
        for (const remaining of [0, -1, -75, -MAX_OVERTIME]) assert.equal(panelState(fresh({ remaining })), 'danger', String(remaining));
        assert.deepEqual([fresh({ remaining: 1 }), fresh({ remaining: 0 }), fresh({ remaining: -1 })].map(isOvertime), [false, false, true]);
        assert.equal(isOvertime(null), false);
        assert.equal(isOvertime(next(next(next(next(fresh()))))), false, 'nobody is speaking when everyone has spoken');
    });
});

// ---------------------------------------------------------------------------------------------------
// Overtime debt
// ---------------------------------------------------------------------------------------------------

/** The setting of a game with overtime debt on, and off. Base 60 in every example below. */
const ON = { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: true };
const OFF = { ...ON, debt: false };
/** A day record of IDS with base 60, the speaker at `index` having `total` as allowance and `remaining` left. */
const turn = ({ index = 0, total = 60, remaining = total, ...extra } = {}) => ({ ...fresh({ index, total, remaining }), ...extra });

describe('allowance: max(floor, base + carry)', () => {
    const CASES = [
        // [base, carry, allowance, what it shows]
        [60, 0, 60, 'no debt: the full base'],
        [60, -15, 45, 'the example: 15 seconds of debt'],
        [60, -45, 15, 'down to the floor exactly'],
        [60, -46, 15, 'one past the floor: held at the floor'],
        [60, -100, 15, 'a debt bigger than the base: still the floor'],
        [60, -3599, 15, 'the deepest debt: still the floor'],
        [15, 0, 15, 'the shortest base'],
        [15, -1, 15, 'the shortest base with any debt: the floor'],
        [300, -250, 50, 'a long base'],
        [20, -30, 15, 'base 20 less 30 is negative: the floor']
    ];
    for (const [base, carry, expected, what] of CASES) {
        it(`base ${base}, carry ${carry} gives ${expected} (${what})`, () => assert.equal(allowance(base, carry), expected));
    }

    it('the floor is the lowest speaking time the form accepts (RULES.speakSeconds.min = 15)', () => {
        assert.equal(allowance(60, -10_000), 15);
        assert.equal(allowance(60), 60, 'with no carry given');
    });
});

describe('settledCarry: min(0, carry + base - used), used = allowance - remaining', () => {
    // [base, carry, allowance, remaining, expected carry, what it shows]
    const CASES = [
        [60, 0, 60, -15, -15, 'the example: base 60, used 75 makes a debt of 15'],
        [60, -15, 45, 5, 0, 'the example: allowance 45, used 40 pays it off and the 5 spare seconds are not kept'],
        [60, -15, 45, 45, 0, 'the example: used nothing, the debt is gone'],
        [60, 0, 60, 60, 0, 'a player who did not speak at all has no credit (never above 0)'],
        [60, 0, 60, 30, 0, 'half the time unused: not carried over'],
        [60, 0, 60, 0, 0, 'exactly the time: no debt'],
        [60, 0, 60, 1, 0, 'one second spare: nothing'],
        [60, 0, 60, -1, -1, 'one second over: a debt of 1'],
        [60, -15, 45, -15, -15, 'used 60 = base: the debt stays as it was'],
        [60, -15, 45, -25, -25, 'used 70: the debt grows by the 10 over base'],
        [60, -15, 45, 0, 0, 'used the whole allowance of 45: 15 under base pays the debt exactly'],
        [60, -15, 45, 20, 0, 'used 25: more than paid, the rest is lost'],
        [20, -30, 15, 0, -25, 'the floor: allowance 15 (not 20-30), used 15, so base 20 pays only 5'],
        [60, -100, 15, 0, -55, 'the floor again: allowance 15 used in full, the base pays 45 of the 100'],
        [60, 0, 60, -3599, -3599, 'the largest overtime'],
        [60, -3590, 15, -3599, -3599, 'never deeper than the largest debt a save accepts']
    ];
    for (const [base, carry, given, remaining, expected, what] of CASES) {
        it(`base ${base}, carry ${carry}, allowance ${given}, remaining ${remaining} gives ${expected}: ${what}`, () => {
            assert.equal(settledCarry({ base, allowance: given, remaining, carry }), expected);
        });
    }

    it('floor cases, worked by hand: allowance 15 is used in full, so the carry moves by base - 15 only', () => {
        // base 60, carry -100, allowance 15 (the floor), used 15: -100 + 60 - 15 = -55
        assert.equal(settledCarry({ base: 60, allowance: 15, remaining: 0, carry: -100 }), -55);
        // the same speaker leaves without speaking: used 0, -100 + 60 - 0 = -40
        assert.equal(settledCarry({ base: 60, allowance: 15, remaining: 15, carry: -100 }), -40);
        // allowance 20 with carry -40 (base 60): used 10 gives -40 + 60 - 10 = 10, held at 0
        assert.equal(settledCarry({ base: 60, allowance: 20, remaining: 10, carry: -40 }), 0);
    });

    it('is never above 0, whatever the numbers (unused time is never credit)', () => {
        for (const base of [15, 60, 300]) {
            for (const carry of [0, -1, -50, -3599]) {
                for (const remaining of [-100, -1, 0, 1, 30, 60, 300]) {
                    const given = allowance(base, carry);
                    assert.ok(settledCarry({ base, allowance: given, remaining: Math.min(remaining, given), carry }) <= 0, `${base}/${carry}/${remaining}`);
                }
            }
        }
    });

    it('is never below the largest debt a save accepts', () => {
        assert.equal(settledCarry({ base: 15, allowance: 15, remaining: -MAX_OVERTIME, carry: -MAX_OVERTIME }), -MAX_OVERTIME);
    });

    it('used is allowance minus remaining: the same used from a bigger allowance gives the same carry', () => {
        // allowance 45 with 5 left (used 40) and allowance 60 with 20 left (used 40) are both "used 40"
        assert.equal(settledCarry({ base: 60, allowance: 45, remaining: 5, carry: -15 }), 0);
        assert.equal(settledCarry({ base: 60, allowance: 60, remaining: 20, carry: -15 }), 0);
        // but 15 less carry in the first case: used 40 of 45 against base 60 would have been 55 under "used = base - remaining"
        assert.notEqual(settledCarry({ base: 60, allowance: 45, remaining: 5, carry: -15 }), -10);
    });
});

describe('carryOf', () => {
    it('is the saved debt, and 0 for anybody without one or anything that is not a legal debt', () => {
        assert.equal(carryOf({ p1: -15 }, 'p1'), -15);
        assert.equal(carryOf({ p1: -15 }, 'p2'), 0);
        for (const bad of [5, 0.5, -0.5, -3600, '-15', null, NaN, -Infinity]) assert.equal(carryOf({ p1: bad }, 'p1'), 0, String(bad));
        for (const debts of [undefined, null, [], 'p1', 5]) assert.equal(carryOf(debts, 'p1'), 0, String(debts));
        assert.equal(carryOf({ p1: -15 }, undefined), 0);
        assert.equal(carryOf({}, '__proto__'), 0, 'an inherited name is not an entry');
        assert.equal(carryOf({ p1: -MAX_OVERTIME }, 'p1'), -MAX_OVERTIME);
    });
});

describe('settle: the speaker who leaves is settled into the debts', () => {
    const spoke = (remaining, extra = {}) => turn({ total: 60, remaining, ...extra });

    it('going over base makes a debt (used 75, base 60: -15), and only that player\'s entry changes', () => {
        const debts = deepFreeze({ p3: -5 });
        const after = settle(spoke(-15), debts, ON);
        assert.deepEqual(after, { p3: -5, p1: -15 });
        assert.deepEqual(debts, { p3: -5 }, 'the argument is not changed');
    });

    it('going further over deepens the debt: allowance 45 with carry -15, used 70', () => {
        assert.deepEqual(settle(turn({ total: 45, remaining: -25 }), { p1: -15 }, ON), { p1: -25 });
    });

    it('spare time pays a debt off first: allowance 45, used 40 clears -15, and the entry is removed (not stored as 0)', () => {
        const after = settle(turn({ total: 45, remaining: 5 }), { p1: -15, p2: -3 }, ON);
        assert.deepEqual(after, { p2: -3 });
        assert.ok(!Object.hasOwn(after, 'p1'));
    });

    it('unused time is not kept: carry 0, used 20 of 60 leaves no entry at all', () => {
        const debts = {};
        assert.deepEqual(settle(spoke(40), debts, ON), {});
        assert.equal(settle(spoke(40), debts, ON), debts, 'nothing changed: the very same object comes back');
    });

    it('a player who never started (remaining = allowance, used 0) is settled with used 0: the debt is paid by the whole base', () => {
        assert.deepEqual(settle(turn({ total: 45, remaining: 45 }), { p1: -15 }, ON), {});
        // with a debt bigger than the base (floor): allowance 15, used 0: -100 + 60 = -40
        assert.deepEqual(settle(turn({ total: 15, remaining: 15 }), { p1: -100 }, ON), { p1: -40 });
    });

    it('settles the speaker whose turn it is (by index), nobody else', () => {
        const after = settle(turn({ index: 2, remaining: -10 }), { p1: -7 }, ON);
        assert.deepEqual(after, { p1: -7, p3: -10 });
    });

    it('a record with a turn at the largest overtime settles at the largest debt', () => {
        assert.deepEqual(settle(turn({ total: 60, remaining: -MAX_OVERTIME }), {}, ON), { p1: -MAX_OVERTIME });
    });

    it('debt off changes nothing (the very same object back), even for a record that is below 0', () => {
        const debts = { p1: -9 };
        assert.equal(settle(spoke(-15), debts, OFF), debts);
        assert.equal(settle(spoke(-15), debts, undefined), debts, 'no setting given: step T1');
    });

    it('the defense has no debt: a defense record settles nothing, with the setting on', () => {
        const defenseRecord = { ...startSegment({ key: 'defense:1', order: IDS, seconds: 60 }), remaining: 0 };
        const debts = {};
        assert.equal(settle(defenseRecord, debts, ON), debts);
        assert.equal(overtimeOn(defenseRecord, ON), false);
        assert.equal(overtimeOn(fresh(), ON), true);
        assert.equal(overtimeOn(fresh(), OFF), false);
        assert.equal(overtimeOn(null, ON), false);
    });

    it('nobody to settle once everyone has spoken, or with no record', () => {
        const done = next(next(next(next(fresh()))));
        const debts = { p1: -4 };
        assert.equal(settle(done, debts, ON), debts);
        assert.equal(settle(null, debts, ON), debts);
    });
});

describe('next and passTurn with debts', () => {
    it('next gives the next speaker THEIR allowance: base less their debt, never below the floor', () => {
        const record = fresh();
        assert.equal(next(record, { p2: -15 }, ON).total, 45);
        assert.equal(next(record, { p2: -15 }, ON).remaining, 45);
        assert.equal(next(record, { p2: -100 }, ON).total, 15, 'the floor');
        assert.equal(next(record, { p1: -15 }, ON).total, 60, 'only the next speaker\'s own debt counts');
        assert.equal(next(record, {}, ON).total, 60);
    });

    it('next does not look at debts when the setting is off, for the defense, or when none are given (step T1)', () => {
        assert.equal(next(fresh(), { p2: -15 }, OFF).total, 60);
        assert.equal(next(fresh(), { p2: -15 }).total, 60);
        assert.equal(next(fresh()).total, 60);
        const defenseRecord = startSegment({ key: 'defense:1', order: IDS, seconds: 60 });
        assert.equal(next(defenseRecord, { p2: -15 }, ON).total, 60);
    });

    it('next keeps the base and starts the speaker stopped, with nothing finished', () => {
        const after = next(turn({ remaining: -20, running: true }), { p2: -15 }, ON);
        assert.deepEqual([after.index, after.base, after.total, after.remaining, after.running, after.finished], [1, 60, 45, 45, false, false]);
    });

    it('next on the last speaker ends the segment: allDone, nobody\'s turn is left', () => {
        const last = turn({ index: 3, total: 45, remaining: 12 });
        const after = next(last, { p1: -15 }, ON);
        assert.equal(after.allDone, true);
        assert.equal(currentId(after), null);
        assert.equal(after.running, false);
    });

    it('passTurn settles the leaving speaker and then gives the next one their allowance, in one step', () => {
        const result = passTurn(turn({ remaining: -15, running: true }), { p2: -15 }, ON);
        assert.deepEqual(result.debts, { p2: -15, p1: -15 });
        assert.deepEqual([result.record.index, result.record.total, result.record.remaining, result.record.running], [1, 45, 45, false]);
    });

    it('passTurn on the last speaker settles that speaker, and ends the segment', () => {
        const result = passTurn(turn({ index: 3, total: 60, remaining: -20 }), {}, ON);
        assert.deepEqual(result.debts, { p4: -20 });
        assert.equal(result.record.allDone, true);
    });

    it('passTurn with debt off is exactly step T1: the debts untouched, the full time for the next speaker', () => {
        const debts = { p2: -15 };
        const result = passTurn(turn({ remaining: 0, finished: true }), debts, OFF);
        assert.equal(result.debts, debts);
        assert.deepEqual([result.record.index, result.record.total, result.record.remaining], [1, 60, 60]);
        assert.deepEqual(result.record, next(turn({ remaining: 0, finished: true })));
    });

    it('passTurn when everyone has spoken changes nothing (the same record and debts come back)', () => {
        const done = next(next(next(next(fresh()))));
        const debts = { p1: -1 };
        const result = passTurn(done, debts, ON);
        assert.equal(result.record, done);
        assert.equal(result.debts, debts);
        assert.deepEqual(passTurn(null, debts, ON), { record: null, debts });
    });

    it('does not change what it is given', () => {
        const record = deepFreeze(turn({ remaining: -15 }));
        const debts = deepFreeze({ p2: -15 });
        assert.doesNotThrow(() => passTurn(record, debts, ON));
    });

    it('the whole story with base 60: p1 goes 15 over, then has 45 the next day and pays it off by speaking 40', () => {
        // day 1: p1 speaks 75 seconds
        let debts = {};
        let day1 = startSegment({ key: 'day:1', order: IDS, seconds: 60, debts });
        day1 = { ...day1, remaining: -15 };
        ({ debts } = passTurn(day1, debts, ON));
        assert.deepEqual(debts, { p1: -15 });
        // day 2: p1 starts with 45
        let day2 = startSegment({ key: 'day:2', order: IDS, seconds: 60, debts });
        assert.deepEqual([day2.base, day2.total, day2.remaining], [60, 45, 45]);
        // p1 speaks 40 of the 45 and the moderator presses Next: the debt is gone and the 5 spare seconds are not kept
        day2 = { ...day2, remaining: 5 };
        ({ debts } = passTurn(day2, debts, ON));
        assert.deepEqual(debts, {});
        // day 3: p1 has the full minute again
        assert.equal(startSegment({ key: 'day:3', order: IDS, seconds: 60, debts }).total, 60);
    });
});

describe('restart and pause settle nothing and give the full allowance back', () => {
    it('restart gives the current speaker the whole allowance again (45, not 60) and drops the overtime of that attempt', () => {
        const overtime = turn({ total: 45, remaining: -30, running: true });
        const again = restart(overtime);
        assert.deepEqual([again.total, again.base, again.remaining, again.running, again.finished], [45, 60, 45, false, false]);
    });

    it('restart and pause take no debts and return no debts: there is nothing in them that could settle', () => {
        assert.equal(restart.length, 1);
        assert.equal(pause.length, 1);
        assert.equal(toggle.length, 1);
    });
});

describe('startSegment with debts', () => {
    it('the first speaker\'s allowance has their debt taken off', () => {
        const record = startSegment({ key: 'day:2', order: IDS, seconds: 60, debts: { p1: -15 } });
        assert.deepEqual([record.base, record.total, record.remaining], [60, 45, 45]);
    });

    it('only the first speaker\'s debt counts, and the floor holds', () => {
        assert.equal(startSegment({ key: 'day:2', order: IDS, seconds: 60, debts: { p2: -15 } }).total, 60);
        assert.equal(startSegment({ key: 'day:2', order: IDS, seconds: 60, debts: { p1: -500 } }).total, 15);
    });

    it('without debts (the defense, debt off) the allowance is the plain base', () => {
        assert.equal(startSegment({ key: 'day:2', order: IDS, seconds: 60 }).total, 60);
    });

    it('an empty order is allDone whatever the debts are', () => {
        const record = startSegment({ key: 'day:2', order: [], seconds: 60, debts: { p1: -15 } });
        assert.deepEqual([record.allDone, record.total], [true, 60]);
    });
});

describe('tick with overtime', () => {
    it('on the day with debt on, 0 is not the end: it goes on below 0 one second at a time, still running, never finished', () => {
        let record = running({ remaining: 2 });
        const seen = [];
        for (let i = 0; i < 5; i++) {
            record = tick(record, ON);
            seen.push([record.remaining, record.running, record.finished]);
        }
        assert.deepEqual(seen, [[1, true, false], [0, true, false], [-1, true, false], [-2, true, false], [-3, true, false]]);
    });

    it('with debt off the same record stops at 0 and is finished (step T1)', () => {
        for (const timers of [OFF, undefined, null, { enabled: true }]) {
            const last = tick(running({ remaining: 1 }), timers);
            assert.deepEqual([last.remaining, last.running, last.finished], [0, false, true], JSON.stringify(timers));
        }
    });

    it('with debt off it never goes below 0 however many ticks come', () => {
        let record = running({ remaining: 3 });
        for (let i = 0; i < 100; i++) record = tick(record, OFF);
        assert.equal(record.remaining, 0);
    });

    it('the defense timer has no overtime, with the setting on: it stops at 0', () => {
        const defenseRecord = { ...startSegment({ key: 'defense:1', order: IDS, seconds: 60 }), running: true, remaining: 1 };
        const last = tick(defenseRecord, ON);
        assert.deepEqual([last.remaining, last.running, last.finished], [0, false, true]);
        let record = defenseRecord;
        for (let i = 0; i < 50; i++) record = tick(record, ON);
        assert.equal(record.remaining, 0);
    });

    it('stops counting at -3599 (one second before an hour): the record stops, is not finished, and goes no further', () => {
        let record = running({ remaining: -(MAX_OVERTIME - 2) });
        record = tick(record, ON);
        assert.deepEqual([record.remaining, record.running], [-(MAX_OVERTIME - 1), true]);
        record = tick(record, ON);
        assert.deepEqual([record.remaining, record.running, record.finished], [-MAX_OVERTIME, false, false]);
        assert.equal(MAX_OVERTIME, 3599);
        for (let i = 0; i < 20; i++) record = tick(record, ON);
        assert.equal(record.remaining, -MAX_OVERTIME);
        assert.equal(clockText(record.remaining), '-59:59');
    });

    it('from a full minute it takes 60 + 3599 ticks to the end, and not one more', () => {
        let record = running();
        let ticks = 0;
        while (record.running) {
            record = tick(record, ON);
            ticks++;
            assert.ok(ticks <= 60 + MAX_OVERTIME, 'it must stop');
        }
        assert.equal(ticks, 60 + MAX_OVERTIME);
        assert.equal(record.remaining, -MAX_OVERTIME);
    });

    it('toggle does nothing at the end of the overtime (nothing is left to count), and next still works', () => {
        const end = tick(running({ remaining: -(MAX_OVERTIME - 1) }), ON);
        assert.equal(toggle(end), end);
        assert.equal(next(end, {}, ON).index, 1);
        assert.equal(restart(end).remaining, 60);
    });

    it('toggle starts and pauses a record that is in overtime', () => {
        const over = turn({ remaining: -20 });
        assert.equal(toggle(over).running, true);
        assert.equal(toggle(toggle(over)).running, false);
    });

    it('does not change the record it is given, in overtime too', () => {
        const record = deepFreeze(running({ remaining: -5 }));
        assert.doesNotThrow(() => tick(record, ON));
    });
});

describe('syncSegment with debts', () => {
    const dayPlan = { kind: 'day', key: 'day:1', order: IDS };

    it('the same segment keeps the record when the allowance of the speaker is not the base (it compares the base)', () => {
        const record = turn({ index: 1, total: 45, remaining: 12, base: 60, running: true });
        assert.equal(syncSegment(record, dayPlan, ON, { p2: -15 }), record);
    });

    it('another base is another segment', () => {
        const record = turn({ index: 1, total: 45, remaining: 12 });
        const fresh2 = syncSegment(record, dayPlan, { ...ON, speakSeconds: 90 }, {});
        assert.notEqual(fresh2, record);
        assert.deepEqual([fresh2.base, fresh2.total, fresh2.index], [90, 90, 0]);
    });

    it('a new day starts with the first speaker\'s allowance, debt in it', () => {
        const record = syncSegment(null, { ...dayPlan, key: 'day:2' }, ON, { p1: -15 });
        assert.deepEqual([record.key, record.base, record.total, record.remaining], ['day:2', 60, 45, 45]);
    });

    it('with debt off the debts are not looked at', () => {
        assert.equal(syncSegment(null, dayPlan, OFF, { p1: -15 }).total, 60);
    });

    it('the defense never has a debt in it, with the setting on', () => {
        const record = syncSegment(null, { kind: 'defense', key: 'defense:1', order: IDS }, ON, { p1: -15 });
        assert.deepEqual([record.base, record.total], [60, 60]);
    });

    it('debts that are missing are no debts', () => {
        assert.equal(syncSegment(null, dayPlan, ON, undefined).total, 60);
    });
});

describe('restoreRecord with overtime', () => {
    const raw = (extra = {}) => ({ key: 'day:1', order: IDS, index: 1, base: 60, total: 45, remaining: -20, running: true, finished: false, allDone: false, ...extra });

    it('a day record below 0 or with an allowance under its base comes back only with debt on, and always stopped', () => {
        const restored = restoreRecord(raw(), ON);
        assert.deepEqual([restored.remaining, restored.total, restored.base, restored.running, restored.finished], [-20, 45, 60, false, false]);
        assert.equal(restoreRecord(raw(), OFF), null, 'debt off: below 0 and an allowance of 45 are not legal');
        assert.equal(restoreRecord(raw(), undefined), null);
        assert.equal(restoreRecord(raw({ remaining: 10 }), OFF), null, 'debt off: the allowance is the base');
        assert.ok(restoreRecord(raw({ remaining: 10, total: 60 }), OFF));
    });

    it('a record saved as RUNNING comes back stopped, in overtime too', () => {
        assert.equal(restoreRecord(raw({ running: true }), ON).running, false);
        assert.equal(restoreRecord(raw({ remaining: 20, running: true }), ON).running, false);
    });

    it('remaining is held between -3599 and the allowance', () => {
        assert.equal(restoreRecord(raw({ remaining: -MAX_OVERTIME }), ON).remaining, -MAX_OVERTIME);
        assert.equal(restoreRecord(raw({ remaining: -MAX_OVERTIME - 1 }), ON), null);
        assert.equal(restoreRecord(raw({ remaining: 46 }), ON), null, 'more than the allowance');
        assert.equal(restoreRecord(raw({ remaining: -1.5 }), ON), null);
        assert.equal(restoreRecord(raw({ remaining: '-5' }), ON), null);
    });

    it('the allowance is between the floor and the base', () => {
        assert.equal(restoreRecord(raw({ total: 15, remaining: 3 }), ON).total, 15);
        assert.equal(restoreRecord(raw({ total: 14, remaining: 3 }), ON), null);
        assert.equal(restoreRecord(raw({ total: 61, remaining: 3 }), ON), null);
        assert.equal(restoreRecord(raw({ base: undefined }), ON), null);
        assert.equal(restoreRecord(raw({ base: 14 }), ON), null);
        assert.equal(restoreRecord(raw({ base: 301 }), ON), null);
    });

    it('a defense record never has overtime or a smaller allowance, with the setting on', () => {
        const defenseRaw = (extra) => ({ key: 'defense:1', order: IDS, index: 0, base: 60, total: 60, remaining: 20, running: false, finished: false, allDone: false, ...extra });
        assert.ok(restoreRecord(defenseRaw(), ON));
        assert.equal(restoreRecord(defenseRaw({ remaining: -1 }), ON), null);
        assert.equal(restoreRecord(defenseRaw({ total: 45 }), ON), null);
    });

    it('remaining 0 is "finished" without overtime and just 0 with it', () => {
        assert.equal(restoreRecord(raw({ total: 60, remaining: 0 }), OFF).finished, true);
        assert.equal(restoreRecord(raw({ total: 60, remaining: 0 }), ON).finished, false);
    });

    it('everyone has spoken: allDone, with the allowance as remaining', () => {
        const done = restoreRecord(raw({ index: 3, order: IDS.slice(0, 3), total: 45, remaining: -9 }), ON);
        assert.deepEqual([done.allDone, done.remaining, done.finished], [true, 45, false]);
    });
});

describe('restoreDebts', () => {
    const ids = ['p1', 'p2', 'p3'];

    it('keeps the legal entries of the players of the game, as they are', () => {
        assert.deepEqual(restoreDebts({ p1: -15, p3: -3599 }, ids), { p1: -15, p3: -3599 });
    });

    it('drops everything illegal: not integers, positive, zero, too deep, not players, damaged containers', () => {
        const bad = { p1: 5, p2: -3600, p3: -1.5, p4: -5, constructor: -2 };
        assert.deepEqual(restoreDebts(bad, ids), {});
        assert.deepEqual(restoreDebts({ p1: '-15', p2: null, p3: [-1] }, ids), {});
        assert.deepEqual(restoreDebts({ p1: 0 }, ids), {}, 'zero is no entry');
        assert.deepEqual(restoreDebts({ p1: -15, p9: -15 }, ids), { p1: -15 }, 'p9 is nobody of this game');
        for (const raw of [undefined, null, 5, 'p1', [], [-5], true]) assert.deepEqual(restoreDebts(raw, ids), {}, String(raw));
        assert.deepEqual(restoreDebts({ p1: -15 }, undefined), {}, 'without the players there is nobody to owe');
    });

    it('returns a new object and never the one it was given', () => {
        const raw = { p1: -15 };
        const restored = restoreDebts(raw, ids);
        assert.notEqual(restored, raw);
        restored.p1 = -1;
        assert.equal(raw.p1, -15);
    });
});

describe('restoreTimerSettings: the debt switch', () => {
    it('missing or not a boolean means the default, which is OFF (opt-in); a boolean stays as it was', () => {
        assert.equal(DEFAULT_TIMERS.debt, false);
        assert.equal(restoreTimerSettings({ enabled: true }, DEFAULT_TIMERS).debt, false);
        for (const value of ['no', 0, 1, null, undefined, {}, [], 'false', 'true']) assert.equal(restoreTimerSettings({ debt: value }, DEFAULT_TIMERS).debt, false, String(value));
        assert.equal(restoreTimerSettings({ debt: false }, DEFAULT_TIMERS).debt, false);
        assert.equal(restoreTimerSettings({ debt: true }, DEFAULT_TIMERS).debt, true);
        for (const raw of [undefined, null, 5, 'x', []]) assert.equal(restoreTimerSettings(raw, DEFAULT_TIMERS).debt, false, String(raw));
    });

    it('the fallback is the one the caller gives, not a value of its own', () => {
        const debtOn = { ...DEFAULT_TIMERS, debt: true };
        assert.equal(restoreTimerSettings({ enabled: true }, debtOn).debt, true);
        assert.equal(restoreTimerSettings({ debt: 'no' }, debtOn).debt, true);
        assert.equal(restoreTimerSettings({ debt: false }, debtOn).debt, false);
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
