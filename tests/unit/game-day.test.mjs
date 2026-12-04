/**
 * The day around the vote: CONTINUE between phases, how the vote opens, what a tally may hold (every invalid tally),
 * when a vote may happen, and the dead staying out. What a legal tally DECIDES (quorum, defense, second vote) is in
 * game-vote.test.mjs.
 *
 * After night 1 of `eight()` (kill p5, save p6, check p1) seven players live: p1 p2 mafia, p3 doctor, p4 detective,
 * p6 p7 p8 citizens. The quorum is 4 and one candidate can get 0 to 6 votes.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAction, getState } from '../../js/game/engine.js';
import { CONTINUE, END, assertRefused, check, deadIds, eight, kill, play, save, toNextNight, votes } from './helpers/gameKit.mjs';

const morning = (rules) => play(eight(rules), kill('p5'), save('p6'), check('p1'), END);
const day = (rules) => play(morning(rules), CONTINUE);

describe('CONTINUE and the order of the phases', () => {
    it('goes night, morning, day, dusk, night when nobody reaches the quorum, and counts the round only when a new night begins', () => {
        let g = eight();
        const seen = [];
        const note = () => seen.push(`${getState(g).phase}${getState(g).round}`);
        note();
        g = play(g, kill('p5'), save('p6'), check('p1'));
        note(); // still night: ready to end
        g = play(g, END);
        note();
        g = play(g, CONTINUE);
        note();
        g = play(g, votes({ p6: 2 }));
        note();
        g = play(g, CONTINUE);
        note();
        assert.deepEqual(seen, ['night1', 'night1', 'morning1', 'day1', 'dusk1', 'night2']);
    });

    it('goes through the defense and the second vote when somebody reaches the quorum (defense on)', () => {
        let g = day();
        const seen = [];
        const note = () => seen.push(`${getState(g).phase}${getState(g).round}`);
        g = play(g, votes({ p6: 4 }));
        note();
        g = play(g, CONTINUE);
        note();
        g = play(g, votes({ p6: 4 }));
        note();
        g = play(g, CONTINUE);
        note();
        assert.deepEqual(seen, ['defense1', 'revote1', 'dusk1', 'night2']);
    });

    it('is refused in the night, in the ready-to-end night, in the day and in the second vote: WRONG_PHASE', () => {
        assertRefused(eight(), CONTINUE, 'WRONG_PHASE');
        assertRefused(play(eight(), kill('p5')), CONTINUE, 'WRONG_PHASE');
        assertRefused(play(eight(), kill('p5'), save('p6'), check('p1')), CONTINUE, 'WRONG_PHASE');
        assertRefused(day(), CONTINUE, 'WRONG_PHASE');
        assertRefused(play(day(), votes({ p6: 4 }), CONTINUE), CONTINUE, 'WRONG_PHASE');
    });

    it('is accepted in the morning, in the defense and at dusk, and carries nothing else', () => {
        assert.deepEqual(play(morning(), CONTINUE).actions.at(-1), { type: 'CONTINUE' });
        const dusk = play(day(), votes({}));
        assert.equal(getState(dusk).phase, 'dusk');
        assert.deepEqual(play(dusk, CONTINUE).actions.at(-1), { type: 'CONTINUE' });
        const defense = play(day(), votes({ p6: 4 }));
        assert.equal(getState(defense).phase, 'defense');
        assert.deepEqual(play(defense, CONTINUE).actions.at(-1), { type: 'CONTINUE' });
        assert.deepEqual(play(morning(), { type: 'CONTINUE', extra: 1 }).actions.at(-1), { type: 'CONTINUE' });
    });

    it('starts the next night fresh: new inputs, steps by who lives, no announcement, no vote, not ready to end', () => {
        const g = play(day({ defense: false }), votes({ p7: 4, p8: 1 }), CONTINUE);
        const s = getState(g);
        assert.equal(s.phase, 'night');
        assert.equal(s.round, 2);
        assert.equal(s.step, 'mafia');
        assert.equal(s.readyToEnd, false);
        assert.deepEqual(s.inputs, { mafia: null, doctor: null, detective: null });
        assert.equal(s.announcement, null);
        assert.equal(s.vote, null);
        assert.deepEqual(deadIds(s), ['p5', 'p7']);
        assert.ok(s.steps.every((x) => x.done === false));
    });

    it('can go on for many rounds with nobody dying: a stalemate is possible, and there is no round limit', () => {
        let g = eight({ doctorSelfSave: 'always' });
        for (let round = 1; round <= 30; round++) {
            g = play(g, kill('p3'), save('p3'), check('p1'), END);
            g = play(g, CONTINUE, votes({ p6: 1, p7: 1 }), CONTINUE);
            assert.equal(getState(g).round, round + 1);
        }
        const s = getState(g);
        assert.equal(s.phase, 'night');
        assert.equal(s.winner, null);
        assert.ok(s.players.every((p) => p.alive));
    });
});

describe('how the vote opens', () => {
    it('has no vote at night and in the morning', () => {
        assert.equal(getState(eight()).vote, null);
        assert.equal(getState(morning()).vote, null);
    });

    it('opens an empty vote with the quorum of the living players at that moment', () => {
        const s = getState(day());
        assert.equal(s.phase, 'day');
        assert.deepEqual(s.vote, { quorum: 4, first: null, defenders: [], second: null, outcome: null, eliminated: null });
        assert.equal(s.announcement, null);
    });

    it('counts the living when the vote opens: round 2 has six alive, so the quorum is 3', () => {
        const d2 = play(toNextNight(morning()), kill('p6'), save('p7'), check('p1'), END, CONTINUE);
        const s = getState(d2);
        assert.equal(s.players.filter((p) => p.alive).length, 6);
        assert.equal(s.vote.quorum, 3);
    });
});

describe('the tally: 0 to alive - 1 votes for each candidate, no limit on the total', () => {
    it('accepts a count of alive - 1 (nobody votes for himself) and refuses alive', () => {
        // seven live: 6 is the most one candidate can get
        assert.equal(getState(play(day(), votes({ p6: 6 }))).phase, 'defense');
        assertRefused(day(), votes({ p6: 7 }), 'INVALID_TALLY');
        assertRefused(day(), votes({ p1: 7 }), 'INVALID_TALLY');
        assertRefused(day(), votes({ p6: 8 }), 'INVALID_TALLY');
    });

    it('has no cap on the total: every voter may vote for several people', () => {
        const everyone = { p1: 6, p2: 6, p3: 6, p4: 6, p6: 6, p7: 6, p8: 6 }; // 42 votes from seven players
        const s = getState(play(day(), votes(everyone)));
        assert.equal(s.phase, 'defense');
        assert.deepEqual(s.vote.first, everyone);
        assert.deepEqual(s.vote.defenders, ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8']);
    });

    it('counts the living at the moment of the vote, not at the start', () => {
        // round 2: six live, so one candidate gets 5 at the most
        const d2 = play(toNextNight(morning()), kill('p6'), save('p7'), check('p1'), END, CONTINUE);
        assert.equal(getState(d2).phase, 'day');
        assertRefused(d2, votes({ p7: 6 }), 'INVALID_TALLY');
        assert.equal(getState(play(d2, votes({ p7: 5 }))).phase, 'defense');
    });
});

describe('the tally: invalid tallies are INVALID_TALLY and change nothing', () => {
    const bad = (tally, label) => it(`refuses ${label}`, () => assertRefused(day(), { type: 'CAST_VOTES', tally }, 'INVALID_TALLY'));

    bad(undefined, 'a missing tally');
    bad(null, 'null');
    bad('p6', 'a string');
    bad(3, 'a number');
    bad(true, 'a boolean');
    bad([], 'an empty array');
    bad([['p6', 1]], 'an array of pairs');
    bad([1, 2], 'an array of counts');
    bad({ p5: 1 }, 'a player who is dead');
    bad({ p6: 1, p5: 1 }, 'a dead player among living ones');
    bad({ p99: 1 }, 'an unknown player');
    bad({ P6: 1 }, 'an id in the wrong case');
    bad({ '': 1 }, 'an empty key');
    bad({ constructor: 1 }, 'a key that is a property of every object');
    bad(JSON.parse('{"__proto__": 1}'), 'an own key named __proto__');
    bad({ p6: -1 }, 'a negative count');
    bad({ p6: 1.5 }, 'a fractional count');
    bad({ p6: NaN }, 'NaN');
    bad({ p6: Infinity }, 'Infinity');
    bad({ p6: '2' }, 'a count written as a string');
    bad({ p6: null }, 'a null count');
    bad({ p6: undefined }, 'an undefined count');
    bad({ p6: true }, 'a boolean count');
    bad({ p6: [1] }, 'an array as a count');
    bad({ p6: { n: 1 } }, 'an object as a count');
    bad({ p6: 1e21 }, 'a huge count');
    bad({ p6: 7 }, 'a count of alive (a player cannot vote for himself)');
    bad({ p6: 2, p7: 7 }, 'one count above alive - 1 among legal ones');
    bad({ p1: 1, p2: 1, p3: 1, p4: 1, p5: 0, p6: 1, p7: 1, p8: 1 }, 'a dead player even with a zero count');
    bad(Object.create({ p6: 1 }), 'an object whose votes are inherited (not a plain object)');
    bad(new Map([['p6', 1]]), 'a Map');

    it('refuses a bad tally with the game exactly as it was, and the right vote still works after', () => {
        const g = day();
        assertRefused(g, votes({ p6: -1 }), 'INVALID_TALLY');
        assert.equal(getState(play(g, votes({ p6: 1 }))).phase, 'dusk');
    });
});

describe('the vote: when it may happen', () => {
    it('is refused outside the day and the second vote: WRONG_PHASE', () => {
        assertRefused(eight(), votes({}), 'WRONG_PHASE');
        assertRefused(play(eight(), kill('p5'), save('p6'), check('p1')), votes({}), 'WRONG_PHASE');
        assertRefused(morning(), votes({ p6: 1 }), 'WRONG_PHASE');
        assertRefused(play(day(), votes({ p6: 4 })), votes({ p6: 4 }), 'WRONG_PHASE'); // the defense
        assertRefused(play(day(), votes({ p6: 1 })), votes({ p7: 1 }), 'WRONG_PHASE'); // the dusk
    });

    it('is checked for the phase before the tally', () => {
        assertRefused(morning(), votes('nonsense'), 'WRONG_PHASE');
    });

    it('keeps the tally in player order with plain zeros, as stored', () => {
        const g = play(day(), { type: 'CAST_VOTES', tally: { p8: 1, p6: 2, p7: -0 }, junk: 1 });
        const stored = g.actions.at(-1);
        assert.deepEqual(stored, { type: 'CAST_VOTES', tally: { p6: 2, p7: 0, p8: 1 } });
        assert.deepEqual(Object.keys(stored.tally), ['p6', 'p7', 'p8']);
        assert.ok(Object.is(stored.tally.p7, 0), 'negative zero is stored as 0');
    });

    it('does not keep a reference to the tally it was given', () => {
        const tally = { p6: 2, p7: 1 };
        const g = play(day(), votes(tally));
        tally.p6 = 99;
        assert.deepEqual(g.actions.at(-1).tally, { p6: 2, p7: 1 });
    });

    it('leaves the night\'s record in place for the moderator through day and dusk', () => {
        const s = getState(play(day(), votes({ p6: 1 })));
        assert.deepEqual(s.inputs.detective, { target: 'p1', isMafia: true });
        assert.deepEqual(s.inputs.mafia, { target: 'p5' });
    });
});

describe('the dead stay out', () => {
    it('cannot be targeted at night after a vote elimination either', () => {
        const night2 = play(day({ defense: false }), votes({ p6: 4 }), CONTINUE);
        assertRefused(night2, kill('p6'), 'TARGET_DEAD');
        assertRefused(play(night2, kill('p7')), save('p6'), 'TARGET_DEAD');
    });

    it('cannot receive votes on the next day', () => {
        const day2 = play(day({ defense: false }), votes({ p6: 4 }), CONTINUE, kill('p7'), save('p8'), check('p1'), END, CONTINUE);
        assertRefused(day2, votes({ p6: 1 }), 'INVALID_TALLY');
        assertRefused(day2, votes({ p7: 1 }), 'INVALID_TALLY');
        assert.ok(applyAction(day2, votes({ p8: 1 })).ok);
    });
});
