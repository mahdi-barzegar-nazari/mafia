/**
 * What a legal tally decides: the quorum, the first vote with the defense ON and OFF, the defense, the second
 * vote, the announcement of every outcome, the one-player-a-day limit and the win check after an elimination.
 *
 * `day()` is the first day of `eight()` after a night in which nobody died (the doctor saved the kill target), so
 * EIGHT players live: p1 p2 mafia, p3 doctor, p4 detective, p5..p8 citizens. The quorum is 4 (half of 8) and one
 * candidate can get 0 to 7 votes.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAction, getState, quorumFor, undo } from '../../js/game/engine.js';
import { CONTINUE, END, assertRefused, check, deadIds, eight, kill, newGame, play, quorumOf, save, votes } from './helpers/gameKit.mjs';

const day = (rules) => play(eight(rules), kill('p5'), save('p5'), check('p1'), END, CONTINUE);
const OFF = { defense: false };

/** The state after the first vote with the defense on, and after that plus CONTINUE (the second vote). */
const defense = (tally, rules) => play(day(rules), votes(tally));
const revote = (tally, rules) => play(defense(tally, rules), CONTINUE);

describe('the quorum: half of the living players, rounded up, fixed when the vote opens', () => {
    const EXPECTED = { 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5, 11: 6, 12: 6, 13: 7, 14: 7, 15: 8, 16: 8, 17: 9, 18: 9, 19: 10, 20: 10 };

    it('is ceil(alive / 2) for every number of living players from 3 to 20', () => {
        for (let alive = 3; alive <= 20; alive++) {
            assert.equal(quorumFor(alive), EXPECTED[alive], `${alive} alive`);
            assert.equal(quorumOf(alive), EXPECTED[alive], `${alive} alive (the helper)`);
        }
    });

    it('is in the state of a day with that many living players, for 4 to 20 players and for 3 alive', () => {
        for (let n = 4; n <= 20; n++) {
            const g = newGame(n);
            const s0 = getState(g);
            const doctor = s0.players.find((p) => p.role === 'doctor').id;
            const detective = s0.players.find((p) => p.role === 'detective').id;
            const mafia = s0.players.find((p) => p.role === 'mafia').id;
            const d = play(g, kill(detective), save(detective), check(mafia), END, CONTINUE);
            const s = getState(d);
            assert.equal(s.phase, 'day', `${n} players`);
            assert.equal(s.players.filter((p) => p.alive).length, n);
            assert.equal(s.vote.quorum, EXPECTED[n], `${n} alive`);
            assert.ok(doctor);
        }
        // three alive: four players, the citizen dies in the night
        const four = newGame(4); // p1 mafia, p2 doctor, p3 detective, p4 citizen
        const three = play(four, kill('p4'), save('p3'), check('p1'), END, CONTINUE);
        assert.equal(getState(three).players.filter((p) => p.alive).length, 3);
        assert.equal(getState(three).vote.quorum, 2);
    });

    it('stays the one fixed when the first vote opened, in the second vote and at dusk', () => {
        const s1 = getState(defense({ p5: 4 }));
        assert.equal(s1.vote.quorum, 4);
        assert.equal(getState(revote({ p5: 4 })).vote.quorum, 4);
        assert.equal(getState(play(revote({ p5: 4 }), votes({ p5: 4 }))).vote.quorum, 4);
        assert.equal(getState(play(revote({ p5: 4 }), votes({ p5: 4 }))).announcement.quorum, 4);
    });

    it('is not asked of a night: the vote is null then', () => {
        assert.equal(getState(eight()).vote, null);
    });
});

describe('the first vote with the defense ON (the default): nobody reaches the quorum', () => {
    it('goes to dusk with the outcome noQuorum: nobody eliminated, no defense, no second vote', () => {
        for (const tally of [{}, { p5: 0 }, { p5: 3 }, { p5: 3, p6: 3, p7: 3, p8: 3 }, { p1: 1, p2: 1, p3: 1, p4: 1, p5: 1, p6: 1, p7: 1, p8: 1 }]) {
            const s = getState(play(day(), votes(tally)));
            assert.equal(s.phase, 'dusk', JSON.stringify(tally));
            assert.equal(s.vote.outcome, 'noQuorum');
            assert.equal(s.vote.eliminated, null);
            assert.deepEqual(s.vote.defenders, []);
            assert.equal(s.vote.second, null);
            assert.deepEqual(deadIds(s), []);
            assert.equal(s.winner, null);
        }
    });

    it('treats one vote as not enough in an eight-player game', () => {
        const s = getState(play(day(), votes({ p6: 1 })));
        assert.equal(s.phase, 'dusk');
        assert.equal(s.vote.outcome, 'noQuorum');
        assert.deepEqual(deadIds(s), []);
    });

    it('announces it: outcome, the first tally, the quorum, no defenders, no second tally, nobody eliminated', () => {
        const s = getState(play(day(), votes({ p6: 3, p7: 1 })));
        assert.deepEqual(s.announcement, {
            deaths: [],
            nobodyDied: true,
            outcome: 'noQuorum',
            quorum: 4,
            firstTally: { p6: 3, p7: 1 },
            defenders: [],
            secondTally: null,
            eliminated: null
        });
    });
});

describe('the first vote with the defense ON: somebody reaches the quorum', () => {
    it('eliminates nobody yet: the phase is defense, everyone is alive and the first tally is kept', () => {
        const s = getState(defense({ p5: 4, p6: 3 }));
        assert.equal(s.phase, 'defense');
        assert.deepEqual(deadIds(s), []);
        assert.deepEqual(s.vote.defenders, ['p5']);
        assert.deepEqual(s.vote.first, { p5: 4, p6: 3 });
        assert.equal(s.vote.outcome, null);
        assert.equal(s.vote.eliminated, null);
        assert.equal(s.announcement, null);
        assert.equal(s.winner, null);
    });

    it('takes a count exactly at the quorum (4 of 8) but not one below it (3)', () => {
        assert.equal(getState(defense({ p5: 4 })).phase, 'defense');
        assert.equal(getState(play(day(), votes({ p5: 3 }))).phase, 'dusk');
    });

    it('sends every candidate that reached the quorum, the most votes first, then in player order', () => {
        assert.deepEqual(getState(defense({ p5: 4, p6: 5, p7: 7, p8: 3 })).vote.defenders, ['p7', 'p6', 'p5']);
        assert.deepEqual(getState(defense({ p8: 4, p5: 4, p7: 5 })).vote.defenders, ['p7', 'p5', 'p8']);
        assert.deepEqual(getState(defense({ p1: 6, p2: 6, p3: 6 })).vote.defenders, ['p1', 'p2', 'p3']);
    });

    it('goes to the defense even when one candidate is far ahead: the second vote decides', () => {
        const s = getState(defense({ p5: 7, p6: 4 }));
        assert.equal(s.phase, 'defense');
        assert.deepEqual(s.vote.defenders, ['p5', 'p6']);
    });

    it('lists the defenders in the order of the moderator view', async () => {
        const { getModeratorView } = await import('../../js/game/view.js');
        const view = getModeratorView(getState(defense({ p8: 4, p5: 4, p7: 5 })));
        assert.deepEqual(view.defenderIds, ['p7', 'p5', 'p8']);
        assert.equal(view.canContinue, true);
    });
});

describe('the first vote with the defense OFF', () => {
    it('eliminates at once the one candidate with the highest count, when it reaches the quorum', () => {
        const s = getState(play(day(OFF), votes({ p5: 4, p6: 3 })));
        assert.equal(s.phase, 'dusk');
        assert.equal(s.vote.outcome, 'eliminated');
        assert.equal(s.vote.eliminated, 'p5');
        assert.deepEqual(deadIds(s), ['p5']);
        assert.deepEqual(s.vote.defenders, []);
        assert.equal(s.vote.second, null);
    });

    it('eliminates the unique top even when others reached the quorum too', () => {
        const s = getState(play(day(OFF), votes({ p5: 6, p6: 4, p7: 5 })));
        assert.equal(s.vote.eliminated, 'p5');
        assert.deepEqual(deadIds(s), ['p5']);
        assert.equal(s.phase, 'dusk', 'no defense: the leader is not made to defend himself');
    });

    it('does not eliminate a leader below the quorum: noQuorum, nobody out', () => {
        const s = getState(play(day(OFF), votes({ p5: 3, p6: 2 })));
        assert.equal(s.phase, 'dusk');
        assert.equal(s.vote.outcome, 'noQuorum');
        assert.deepEqual(deadIds(s), []);
    });

    it('sends only the candidates tied at the top to the defense when two or more share the highest count', () => {
        const s = getState(play(day(OFF), votes({ p5: 5, p6: 5, p7: 4 })));
        assert.equal(s.phase, 'defense');
        assert.deepEqual(s.vote.defenders, ['p5', 'p6'], 'p7 reached the quorum but is not at the top');
        assert.deepEqual(deadIds(s), []);
        assert.deepEqual(getState(play(day(OFF), votes({ p5: 4, p6: 4, p7: 4 }))).vote.defenders, ['p5', 'p6', 'p7']);
        assert.deepEqual(getState(play(day(OFF), votes({ p8: 7, p5: 7 }))).vote.defenders, ['p5', 'p8']);
    });

    it('ignores a tie below the quorum: that is noQuorum, not a defense', () => {
        const s = getState(play(day(OFF), votes({ p5: 3, p6: 3 })));
        assert.equal(s.phase, 'dusk');
        assert.equal(s.vote.outcome, 'noQuorum');
    });

    it('announces an elimination with the first tally and no second tally', () => {
        const s = getState(play(day(OFF), votes({ p5: 4, p6: 3 })));
        assert.deepEqual(s.announcement, {
            deaths: [{ id: 'p5', role: 'citizen' }],
            nobodyDied: false,
            outcome: 'eliminated',
            quorum: 4,
            firstTally: { p5: 4, p6: 3 },
            defenders: [],
            secondTally: null,
            eliminated: { id: 'p5', role: 'citizen' }
        });
    });
});

describe('the defense', () => {
    it('is left with CONTINUE, which moves to the second vote', () => {
        const s = getState(revote({ p5: 4 }));
        assert.equal(s.phase, 'revote');
        assert.deepEqual(s.vote.defenders, ['p5']);
        assert.equal(s.vote.second, null);
        assert.deepEqual(deadIds(s), []);
    });

    it('accepts nothing else: a vote or a night action is WRONG_PHASE', () => {
        const g = defense({ p5: 4 });
        assertRefused(g, votes({ p5: 4 }), 'WRONG_PHASE');
        assertRefused(g, kill('p6'), 'WRONG_PHASE');
        assertRefused(g, END, 'WRONG_PHASE');
    });
});

describe('the second vote', () => {
    it('lets ONLY the defenders be in the tally: anyone else is INVALID_TALLY', () => {
        const g = revote({ p5: 5, p6: 4, p7: 3 });
        assertRefused(g, votes({ p7: 1 }), 'INVALID_TALLY');
        assertRefused(g, votes({ p5: 4, p7: 0 }), 'INVALID_TALLY');
        assertRefused(g, votes({ p1: 1 }), 'INVALID_TALLY');
        assertRefused(g, votes({ p99: 1 }), 'INVALID_TALLY');
        assert.ok(applyAction(g, votes({ p5: 4, p6: 2 })).ok);
    });

    it('has the same limits: 0 to alive - 1 for each defender, no cap on the total, no dead player', () => {
        const g = revote({ p5: 5, p6: 4 });
        assertRefused(g, votes({ p5: 8 }), 'INVALID_TALLY');
        assertRefused(g, votes({ p5: -1 }), 'INVALID_TALLY');
        assertRefused(g, votes({ p5: 1.5 }), 'INVALID_TALLY');
        assertRefused(g, votes({ p5: '4' }), 'INVALID_TALLY');
        assertRefused(g, null, 'INVALID_ACTION');
        assert.ok(applyAction(g, votes({ p5: 7, p6: 7 })).ok, 'a total of 14 from eight players is fine');
    });

    it('eliminates the defender with the unique highest count when it reaches the quorum', () => {
        const s = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 4, p6: 3 })));
        assert.equal(s.phase, 'dusk');
        assert.equal(s.vote.outcome, 'eliminated');
        assert.equal(s.vote.eliminated, 'p5');
        assert.deepEqual(deadIds(s), ['p5']);
        assert.deepEqual(s.vote.second, { p5: 4, p6: 3 });
    });

    it('eliminates the one at the top even if it is not the first defender', () => {
        const s = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 2, p6: 5 })));
        assert.equal(s.vote.eliminated, 'p6');
        assert.deepEqual(deadIds(s), ['p6']);
    });

    it('keeps everyone when the highest count (at or above the quorum) is shared: tieAfterDefense', () => {
        for (const tally of [{ p5: 4, p6: 4 }, { p5: 6, p6: 6 }]) {
            const s = getState(play(revote({ p5: 5, p6: 4 }), votes(tally)));
            assert.equal(s.phase, 'dusk');
            assert.equal(s.vote.outcome, 'tieAfterDefense', JSON.stringify(tally));
            assert.equal(s.vote.eliminated, null);
            assert.deepEqual(deadIds(s), []);
        }
        const three = getState(play(revote({ p5: 5, p6: 5, p7: 4 }), votes({ p5: 5, p6: 5, p7: 4 })));
        assert.equal(three.vote.outcome, 'tieAfterDefense');
    });

    it('keeps everyone when the highest count is below the quorum: belowQuorumAfterDefense', () => {
        for (const tally of [{ p5: 3, p6: 1 }, { p5: 3 }, { p5: 1 }, {}, { p5: 0, p6: 0 }]) {
            const s = getState(play(revote({ p5: 5, p6: 4 }), votes(tally)));
            assert.equal(s.phase, 'dusk');
            assert.equal(s.vote.outcome, 'belowQuorumAfterDefense', JSON.stringify(tally));
            assert.equal(s.vote.eliminated, null);
            assert.deepEqual(deadIds(s), []);
        }
    });

    it('calls a shared top below the quorum belowQuorumAfterDefense (no count could have won), not a tie', () => {
        const s = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 3, p6: 3 })));
        assert.equal(s.vote.outcome, 'belowQuorumAfterDefense');
        const zero = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 0, p6: 0 })));
        assert.equal(zero.vote.outcome, 'belowQuorumAfterDefense');
    });

    it('uses the quorum of the first vote: 4 eliminates, 3 does not (boundary)', () => {
        assert.equal(getState(play(revote({ p5: 5 }), votes({ p5: 4 }))).vote.outcome, 'eliminated');
        assert.equal(getState(play(revote({ p5: 5 }), votes({ p5: 3 }))).vote.outcome, 'belowQuorumAfterDefense');
    });

    it('works for a defense that came from a tie at the top with the defense OFF', () => {
        const g = play(day(OFF), votes({ p5: 5, p6: 5, p7: 4 }), CONTINUE);
        assert.equal(getState(g).phase, 'revote');
        assertRefused(g, votes({ p7: 4 }), 'INVALID_TALLY');
        const s = getState(play(g, votes({ p5: 4, p6: 6 })));
        assert.equal(s.vote.outcome, 'eliminated');
        assert.equal(s.vote.eliminated, 'p6');
    });

    it('announces every outcome of the second vote with both tallies and the defenders', () => {
        const eliminated = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 4, p6: 1 }))).announcement;
        assert.deepEqual(eliminated, {
            deaths: [{ id: 'p5', role: 'citizen' }],
            nobodyDied: false,
            outcome: 'eliminated',
            quorum: 4,
            firstTally: { p5: 5, p6: 4 },
            defenders: ['p5', 'p6'],
            secondTally: { p5: 4, p6: 1 },
            eliminated: { id: 'p5', role: 'citizen' }
        });
        const tie = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 4, p6: 4 }))).announcement;
        assert.deepEqual(tie, {
            deaths: [],
            nobodyDied: true,
            outcome: 'tieAfterDefense',
            quorum: 4,
            firstTally: { p5: 5, p6: 4 },
            defenders: ['p5', 'p6'],
            secondTally: { p5: 4, p6: 4 },
            eliminated: null
        });
        const below = getState(play(revote({ p5: 5, p6: 4 }), votes({ p5: 2 }))).announcement;
        assert.equal(below.outcome, 'belowQuorumAfterDefense');
        assert.deepEqual(below.secondTally, { p5: 2 });
        assert.equal(below.eliminated, null);
    });

    it('names no role of the eliminated when revealRoleOnDeath is off, in deaths and in eliminated', () => {
        const g = play(day({ revealRoleOnDeath: false }), votes({ p2: 4 }), CONTINUE, votes({ p2: 5 }));
        const s = getState(g);
        assert.deepEqual(s.announcement.deaths, [{ id: 'p2' }]);
        assert.deepEqual(s.announcement.eliminated, { id: 'p2' });
        assert.ok(!JSON.stringify(s.announcement).includes('mafia'));
    });

    it('shows the role of the eliminated when revealRoleOnDeath is on, in deaths and in eliminated', () => {
        const s = getState(play(revote({ p2: 4 }), votes({ p2: 5 })));
        assert.deepEqual(s.announcement.deaths, [{ id: 'p2', role: 'mafia' }]);
        assert.deepEqual(s.announcement.eliminated, { id: 'p2', role: 'mafia' });
    });
});

describe('only one player ever leaves per day', () => {
    const BRANCHES = [
        ['noQuorum', (r) => play(day(r), votes({ p5: 3, p6: 3 }))],
        ['first vote eliminates (defense off)', () => play(day(OFF), votes({ p5: 7, p6: 6, p7: 5, p8: 4 }))],
        ['second vote eliminates, three defenders', () => play(revote({ p5: 6, p6: 5, p7: 4 }), votes({ p5: 7, p6: 6, p7: 5 }))],
        ['second vote tie', () => play(revote({ p5: 6, p6: 5, p7: 4 }), votes({ p5: 7, p6: 7, p7: 7 }))],
        ['second vote below quorum', () => play(revote({ p5: 6, p6: 5, p7: 4 }), votes({ p5: 1 }))],
        ['everybody gets every vote', () => play(revote({ p1: 7, p2: 7, p3: 7, p4: 7, p5: 7, p6: 7, p7: 7, p8: 7 }), votes({ p1: 7, p2: 7, p3: 7, p4: 7, p5: 7, p6: 7, p7: 7, p8: 7 }))]
    ];
    for (const [label, build] of BRANCHES) {
        it(`${label}: at most one death, matching the announcement`, () => {
            const s = getState(build());
            assert.equal(s.phase, 'dusk');
            assert.ok(deadIds(s).length <= 1, `${deadIds(s)}`);
            assert.ok(s.announcement.deaths.length <= 1);
            assert.deepEqual(s.announcement.deaths.map((d) => d.id), deadIds(s));
        });
    }

    it('also holds on the day after: a second day again takes one player at the most', () => {
        let g = play(day(OFF), votes({ p5: 4 }), CONTINUE, kill('p6'), save('p6'), check('p1'), END, CONTINUE);
        g = play(g, votes({ p6: 4 }));
        assert.deepEqual(deadIds(getState(g)), ['p5', 'p6']);
    });
});

describe('the win check after an elimination by the vote', () => {
    it('the town wins when the last mafia-team member is voted out (defense off)', () => {
        let g = play(day(OFF), votes({ p1: 4 }), CONTINUE);
        assert.equal(getState(g).winner, null);
        g = play(g, kill('p5'), save('p5'), check('p3'), END, CONTINUE, votes({ p2: 4 }));
        const s = getState(g);
        assert.equal(s.phase, 'dusk');
        assert.equal(s.winner, 'town');
        assert.equal(getState(play(g, CONTINUE)).phase, 'ended');
    });

    it('the town wins the same way through the defense and the second vote', () => {
        let g = play(day(), votes({ p1: 4 }), CONTINUE, votes({ p1: 5 }), CONTINUE);
        g = play(g, kill('p5'), save('p5'), check('p2'), END, CONTINUE, votes({ p2: 6 }), CONTINUE, votes({ p2: 4 }));
        assert.equal(getState(g).winner, 'town');
        assert.equal(getState(g).phase, 'dusk');
    });

    it('the mafia wins when the vote makes it as many as everyone else (boundary: mafia == others)', () => {
        // four players: p1 mafia, p2 doctor, p3 detective, p4 citizen; the citizen dies at night, 3 alive: 1 against 2
        const three = play(newGame(4), kill('p4'), save('p3'), check('p1'), END, CONTINUE);
        assert.equal(getState(three).winner, null);
        const off = play(newGame(4, { rules: OFF }), kill('p4'), save('p3'), check('p1'), END, CONTINUE, votes({ p3: 2 }));
        assert.equal(getState(off).winner, 'mafia', '1 mafia against 1 other');
        const via = play(three, votes({ p3: 2 }), CONTINUE, votes({ p3: 2 }));
        assert.equal(getState(via).winner, 'mafia');
        assert.equal(getState(play(via, CONTINUE)).phase, 'ended');
    });

    it('does not end the game when the elimination leaves the mafia in the minority', () => {
        const s = getState(play(day(OFF), votes({ p5: 4 })));
        assert.equal(s.winner, null, '2 mafia against 5 others');
    });

    it('no winner after a vote where nobody leaves, however close the count is', () => {
        const three = play(newGame(4), kill('p4'), save('p3'), check('p1'), END, CONTINUE);
        assert.equal(getState(play(three, votes({ p3: 1 }))).winner, null);
    });
});

describe('undo around the vote', () => {
    it('goes back from the defense to the open day, and from there on', () => {
        const g = defense({ p5: 4 });
        const back = undo(g).game;
        const s = getState(back);
        assert.equal(s.phase, 'day');
        assert.deepEqual(s.vote, { quorum: 4, first: null, defenders: [], second: null, outcome: null, eliminated: null });
    });

    it('goes back from the second vote to the defense, and from the dusk after a second vote to the second vote', () => {
        const r = revote({ p5: 4 });
        assert.equal(getState(undo(r).game).phase, 'defense');
        assert.deepEqual(getState(undo(r).game).vote.defenders, ['p5']);
        const dusk = play(r, votes({ p5: 5 }));
        assert.equal(getState(dusk).phase, 'dusk');
        const back = getState(undo(dusk).game);
        assert.equal(back.phase, 'revote');
        assert.deepEqual(deadIds(back), []);
        assert.equal(back.vote.second, null);
        assert.equal(back.winner, null);
    });

    it('goes back from a dusk with no quorum, and from an elimination with the defense off', () => {
        const noQuorum = play(day(), votes({ p5: 3 }));
        assert.equal(getState(undo(noQuorum).game).phase, 'day');
        const off = play(day(OFF), votes({ p5: 4 }));
        const back = getState(undo(off).game);
        assert.equal(back.phase, 'day');
        assert.deepEqual(deadIds(back), []);
    });
});
