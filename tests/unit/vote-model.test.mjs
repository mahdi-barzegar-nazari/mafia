/**
 * ui/voteModel.js: the vote steppers without the DOM, for the first vote (day), the second vote (revote) and the
 * defense list. A count is a whole number from 0 to alive - 1 (nobody votes for himself) and there is NO limit on
 * the total (every voter may vote for several players); a plus at the top, a minus at zero and a stranger change
 * nothing; the tally that closes the vote holds only the non-zero counts of the candidates, and the engine accepts it.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAction, getState } from '../../js/game/engine.js';
import { nightModel } from '../../js/ui/nightModel.js';
import { clampCounts, defenseModel, stepCount, tallyOf, voteModel } from '../../js/ui/voteModel.js';
import * as voteModelModule from '../../js/ui/voteModel.js';
import { CONTINUE, END, check, eight, kill, newGame, play, save, votes } from './helpers/gameKit.mjs';

const IDS = ['p1', 'p2', 'p3', 'p4', 'p5'];
const MAX = 4; // five candidates, so a candidate can get 0 to 4

describe('the module has no total any more', () => {
    it('exports no totalVotes and no remainingVotes: the votes of one player are not taken from a common pool', () => {
        assert.equal(Object.hasOwn(voteModelModule, 'totalVotes'), false);
        assert.equal(Object.hasOwn(voteModelModule, 'remainingVotes'), false);
    });
});

describe('stepCount', () => {
    it('a plus adds one vote to that player and nobody else', () => {
        assert.deepEqual(stepCount({}, 'p2', 1, IDS, MAX), { p2: 1 });
        assert.deepEqual(stepCount({ p2: 1 }, 'p2', 1, IDS, MAX), { p2: 2 });
        assert.deepEqual(stepCount({ p2: 1 }, 'p4', 1, IDS, MAX), { p2: 1, p4: 1 });
    });

    it('a minus takes one back, and a count that reaches zero leaves the object (only non-zero counts are kept)', () => {
        assert.deepEqual(stepCount({ p2: 2 }, 'p2', -1, IDS, MAX), { p2: 1 });
        assert.deepEqual(stepCount({ p2: 1 }, 'p2', -1, IDS, MAX), {});
    });

    it('a minus at zero changes nothing: a count never goes below 0', () => {
        assert.deepEqual(stepCount({}, 'p2', -1, IDS, MAX), {});
        assert.deepEqual(stepCount({ p1: 1 }, 'p2', -1, IDS, MAX), { p1: 1 });
    });

    it('a plus at the top of ONE player changes nothing: a count stops at alive - 1', () => {
        let alone = {};
        for (let i = 0; i < 9; i++) alone = stepCount(alone, 'p3', 1, IDS, MAX);
        assert.deepEqual(alone, { p3: MAX });
        assert.deepEqual(stepCount({ p3: MAX }, 'p3', 1, IDS, MAX), { p3: MAX });
        assert.deepEqual(stepCount({ p3: MAX - 1 }, 'p3', 1, IDS, MAX), { p3: MAX });
    });

    it('there is no total: every player can be at the top at the same time', () => {
        let counts = {};
        for (let round = 0; round < MAX + 3; round++) for (const id of IDS) counts = stepCount(counts, id, 1, IDS, MAX);
        assert.deepEqual(counts, { p1: MAX, p2: MAX, p3: MAX, p4: MAX, p5: MAX }, '20 votes from five players');
    });

    it('a minus on one player does not change another one\'s room', () => {
        const full = { p1: MAX, p2: MAX };
        assert.deepEqual(stepCount(full, 'p3', 1, IDS, MAX), { p1: MAX, p2: MAX, p3: 1 });
        assert.deepEqual(stepCount(full, 'p1', -1, IDS, MAX), { p1: MAX - 1, p2: MAX });
    });

    it('a player who is not a candidate (dead, unknown, not a string) and a step that is not +1 or -1 change nothing', () => {
        const counts = { p1: 1 };
        for (const id of ['p9', '', null, undefined, 3, {}, 'constructor', '__proto__']) assert.deepEqual(stepCount(counts, id, 1, IDS, MAX), counts, String(id));
        for (const delta of [0, 2, -2, 0.5, NaN, '1', null, undefined, Infinity]) assert.deepEqual(stepCount(counts, 'p2', delta, IDS, MAX), counts, String(delta));
    });

    it('never changes the object it was given', () => {
        const counts = Object.freeze({ p1: 1 });
        assert.doesNotThrow(() => stepCount(counts, 'p1', 1, IDS, MAX));
        assert.deepEqual(counts, { p1: 1 });
    });

    it('works for the second vote: only the defenders are candidates', () => {
        const defenders = ['p2', 'p4'];
        assert.deepEqual(stepCount({}, 'p2', 1, defenders, MAX), { p2: 1 });
        assert.deepEqual(stepCount({ p2: 1 }, 'p3', 1, defenders, MAX), { p2: 1 }, 'p3 is not a defender');
    });

    it('a maximum of zero lets nobody get a vote', () => {
        assert.deepEqual(stepCount({}, 'p1', 1, ['p1'], 0), {});
    });
});

describe('clampCounts', () => {
    it('keeps a legal object as it is (a copy)', () => {
        const counts = { p1: 2, p3: 1 };
        const clean = clampCounts(counts, IDS, MAX);
        assert.deepEqual(clean, counts);
        assert.notEqual(clean, counts);
    });

    it('drops strangers, zeros, negatives, fractions, text and the like', () => {
        assert.deepEqual(clampCounts({ p9: 2, p1: 0, p2: -1, p3: 1.5, p4: '2', p5: NaN }, IDS, MAX), {});
        assert.deepEqual(clampCounts({ p1: 1, p2: null, p3: undefined, p4: {}, p5: [1] }, IDS, MAX), { p1: 1 });
    });

    it('brings a count above the maximum down to it, and touches no other count', () => {
        assert.deepEqual(clampCounts({ p1: 9 }, IDS, MAX), { p1: MAX });
        assert.deepEqual(clampCounts({ p1: 4, p2: 4, p3: 9 }, IDS, MAX), { p1: 4, p2: 4, p3: MAX });
        assert.deepEqual(clampCounts({ p1: MAX + 1, p5: 2 }, IDS, MAX), { p1: MAX, p5: 2 });
    });

    it('survives anything that is not an object', () => {
        for (const bad of [null, undefined, 'text', 7, true]) assert.deepEqual(clampCounts(bad, IDS, MAX), {}, String(bad));
        assert.deepEqual(clampCounts([1, 2], IDS, MAX), {});
    });

    it('a maximum of zero leaves nothing', () => {
        assert.deepEqual(clampCounts({ p1: 1 }, IDS, 0), {});
    });

    it('tallyOf is what CAST_VOTES carries: only the non-zero counts of the candidates', () => {
        assert.deepEqual(tallyOf({ p1: 2, p9: 3, p2: 0 }, IDS, MAX), { p1: 2 });
        assert.deepEqual(tallyOf({}, IDS, MAX), {});
        assert.deepEqual(tallyOf({ p1: 99 }, IDS, MAX), { p1: MAX });
    });
});

describe('voteModel on a real day (the first vote)', () => {
    const day = () => getState(play(eight(), kill('p5'), save('p6'), check('p1'), END, CONTINUE));
    const dayAfterDeath = () => getState(play(eight({ defense: false }), kill('p5'), save('p6'), check('p1'), END, CONTINUE, votes({ p2: 4 }), CONTINUE, kill('p6'), save('p7'), check('p1'), END, CONTINUE));

    it('has a row for every living player, in player order, with zero votes; one can get alive - 1 and the quorum is shown', () => {
        const model = voteModel(day(), {});
        assert.equal(model.stage, 'first');
        assert.deepEqual(model.rows.map((row) => row.id), ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8']);
        assert.equal(model.maxVotes, model.rows.length - 1, 'alive - 1');
        assert.equal(model.maxVotes, 6);
        assert.equal(model.quorum, 4);
        assert.equal(model.reached, 0);
        assert.ok(model.rows.every((row) => row.count === 0 && row.canMinus === false && row.canPlus === true && row.reached === false));
        assert.deepEqual(model.rows[0], { id: 'p1', name: 'P1', count: 0, canMinus: false, canPlus: true, reached: false });
        assert.deepEqual(Object.keys(model).sort(), ['maxVotes', 'quorum', 'reached', 'rows', 'stage']);
    });

    it('the dead are not rows, and the quorum and the maximum fall with them', () => {
        const before = voteModel(day(), {});
        const after = voteModel(dayAfterDeath(), {});
        assert.ok(after.maxVotes < before.maxVotes);
        assert.equal(after.rows.length, after.maxVotes + 1);
        assert.equal(after.quorum, 3, 'six alive');
        assert.ok(!after.rows.some((row) => row.id === 'p2'), 'p2 was voted out');
    });

    it('marks a candidate from the quorum up: 3 of 7 is not enough, 4 is', () => {
        const model = voteModel(day(), { p1: 3, p3: 4, p6: 6 });
        const byId = Object.fromEntries(model.rows.map((row) => [row.id, row]));
        assert.equal(byId.p1.reached, false);
        assert.equal(byId.p3.reached, true);
        assert.equal(byId.p6.reached, true);
        assert.equal(model.reached, 2);
    });

    it('lets a minus work only where there is a vote, and a plus everywhere below the top', () => {
        const model = voteModel(day(), { p1: 2, p3: 6 });
        const byId = Object.fromEntries(model.rows.map((row) => [row.id, row]));
        assert.equal(byId.p1.count, 2);
        assert.equal(byId.p1.canMinus, true);
        assert.equal(byId.p1.canPlus, true);
        assert.equal(byId.p2.canMinus, false);
        assert.equal(byId.p3.canPlus, false, 'at alive - 1');
        assert.equal(byId.p3.canMinus, true);
        assert.equal(byId.p2.canPlus, true, 'another player\'s votes do not use his room');
    });

    it('a damaged counts object is brought to a legal one before it is drawn (no count above alive - 1)', () => {
        const model = voteModel(day(), { p1: 99, p2: 99, nobody: 4 });
        assert.deepEqual(model.rows.map((row) => row.count).slice(0, 2), [6, 6]);
        assert.ok(model.rows.every((row) => row.count <= model.maxVotes));
    });

    it('is null outside the day and the second vote', () => {
        assert.equal(voteModel(getState(eight()), {}), null, 'night');
        assert.equal(voteModel(getState(play(eight(), kill('p5'), save('p6'), check('p1'))), {}), null, 'night, ready to end');
        assert.equal(voteModel(getState(play(eight(), kill('p5'), save('p6'), check('p1'), END)), {}), null, 'morning');
        assert.equal(voteModel(getState(play(eight(), kill('p5'), save('p6'), check('p1'), END, CONTINUE, votes({ p1: 4 }))), {}), null, 'defense');
        assert.equal(voteModel(null, {}), null);
    });
});

describe('voteModel in the second vote', () => {
    const revote = () => getState(play(eight(), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p6: 5, p7: 4, p8: 3 }), CONTINUE));

    it('has a row for the defenders ONLY, in player order, with the same quorum and the same maximum', () => {
        const model = voteModel(revote(), {});
        assert.equal(model.stage, 'second');
        assert.deepEqual(model.rows.map((row) => row.id), ['p6', 'p7']);
        assert.equal(model.quorum, 4);
        assert.equal(model.maxVotes, 7);
    });

    it('ignores a count for somebody who is not a defender', () => {
        const model = voteModel(revote(), { p6: 2, p8: 5, p1: 3 });
        assert.deepEqual(model.rows.map((row) => [row.id, row.count]), [['p6', 2], ['p7', 0]]);
    });
});

describe('defenseModel', () => {
    const defense = (tally, rules) => getState(play(eight(rules), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes(tally)));

    it('lists the defenders in the order they speak, with the votes of the first vote and the quorum', () => {
        const model = defenseModel(defense({ p8: 4, p6: 6, p7: 4, p3: 2 }));
        assert.equal(model.quorum, 4);
        assert.deepEqual(model.defenders, [
            { id: 'p6', name: 'P6', votes: 6 },
            { id: 'p7', name: 'P7', votes: 4 },
            { id: 'p8', name: 'P8', votes: 4 }
        ]);
    });

    it('works for a defense that came from a tie at the top with the defense OFF', () => {
        const model = defenseModel(defense({ p6: 5, p7: 5, p8: 4 }, { defense: false }));
        assert.deepEqual(model.defenders.map((d) => d.id), ['p6', 'p7']);
    });

    it('is null outside the defense', () => {
        assert.equal(defenseModel(getState(eight())), null);
        assert.equal(defenseModel(getState(play(eight(), kill('p5'), save('p5'), check('p1'), END, CONTINUE))), null);
        assert.equal(defenseModel(getState(play(eight(), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p6: 4 }), CONTINUE))), null);
        assert.equal(defenseModel(null), null);
    });
});

describe('the tally the stepper builds is always one the engine accepts', () => {
    it('whatever sequence of presses, CAST_VOTES takes the tally of the final counts', () => {
        const game = play(eight(), kill('p5'), save('p6'), check('p1'), END, CONTINUE);
        const state = getState(game);
        const ids = state.players.filter((p) => p.alive).map((p) => p.id);
        const maxVotes = ids.length - 1;
        let seed = 7;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        let counts = {};
        for (let press = 0; press < 600; press++) {
            counts = stepCount(counts, ids[Math.floor(random() * ids.length)], random() < 0.65 ? 1 : -1, ids, maxVotes);
            assert.ok(Object.values(counts).every((n) => Number.isInteger(n) && n > 0 && n <= maxVotes));
            if (press % 25 === 0) assert.equal(applyAction(game, { type: 'CAST_VOTES', tally: tallyOf(counts, ids, maxVotes) }).ok, true, `press ${press}`);
        }
    });

    it('the second vote\'s tally is accepted too, and a tally for a non-defender would not be', () => {
        const game = play(eight(), kill('p5'), save('p5'), check('p1'), END, CONTINUE, votes({ p6: 5, p7: 4 }), CONTINUE);
        const model = voteModel(getState(game), {});
        const ids = model.rows.map((row) => row.id);
        let counts = {};
        for (let i = 0; i < 20; i++) counts = stepCount(counts, 'p6', 1, ids, model.maxVotes);
        assert.deepEqual(counts, { p6: 7 });
        assert.equal(applyAction(game, { type: 'CAST_VOTES', tally: tallyOf(counts, ids, model.maxVotes) }).ok, true);
        assert.equal(applyAction(game, { type: 'CAST_VOTES', tally: { p8: 1 } }).ok, false);
    });

    it('the empty tally is allowed: nobody reaches the quorum, nobody is eliminated', () => {
        const game = play(eight(), kill('p5'), save('p6'), check('p1'), END, CONTINUE);
        const result = applyAction(game, { type: 'CAST_VOTES', tally: tallyOf({}, ['p1'], 7) });
        assert.equal(result.ok, true);
        assert.equal(getState(result.game).phase, 'dusk');
        assert.equal(getState(result.game).vote.eliminated, null);
        assert.equal(getState(result.game).vote.outcome, 'noQuorum');
    });

    it('a 20-player game: one candidate can get 18 of 19 living, and the engine takes the full tally on one player', () => {
        let game = newGame(20);
        for (const action of ['MAFIA_KILL', 'DOCTOR_SAVE', 'DETECTIVE_CHECK']) {
            const state = getState(game);
            const offered = nightModel(state).current.targets.map((target) => target.id);
            const citizen = state.players.filter((p) => p.role === 'citizen').map((p) => p.id);
            game = play(game, { type: action, target: action === 'MAFIA_KILL' ? citizen.at(-1) : action === 'DOCTOR_SAVE' ? citizen[0] : offered[0] });
        }
        game = play(game, END, CONTINUE);
        const state = getState(game);
        const model = voteModel(state, {});
        assert.equal(state.phase, 'day');
        assert.equal(model.maxVotes, 18);
        assert.equal(model.quorum, 10);
        assert.equal(model.rows.length, 19);
        const ids = model.rows.map((row) => row.id);
        let counts = {};
        for (let i = 0; i < 40; i++) counts = stepCount(counts, ids[3], 1, ids, model.maxVotes);
        assert.deepEqual(counts, { [ids[3]]: 18 });
        const closed = applyAction(game, { type: 'CAST_VOTES', tally: tallyOf(counts, ids, model.maxVotes) });
        assert.equal(closed.ok, true);
        assert.equal(getState(closed.game).phase, 'defense');
        assert.deepEqual(getState(closed.game).vote.defenders, [ids[3]]);
    });
});
