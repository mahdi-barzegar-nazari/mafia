/**
 * ui/outcomes.js and ui/outcomeTexts.js: what the morning, the dusk and the end of the game say, for every outcome
 * the engine can produce, in both languages. The rule that matters most: a dead player's role is in the text only
 * when the engine put it in the announcement (the rule "reveal the role of eliminated players"), never otherwise.
 */
import assert from 'node:assert/strict';
import { after, afterEach, describe, it } from 'node:test';
import { getState } from '../../js/game/engine.js';
import { en } from '../../js/i18n/en.js';
import { fa } from '../../js/i18n/fa.js';
import { installFakeEnv } from './helpers/fakeEnv.mjs';
import { CONTINUE, END, check, eight, eightGodfather, kill, play, save, votes } from './helpers/gameKit.mjs';

const env = installFakeEnv();
const { formatNumber, setLang, isolate } = await import('../../js/i18n/index.js');
const { duskOutcome, moderatorNotes, morningOutcome, playerRows, winnerOutcome } = await import('../../js/ui/outcomes.js');
const { detectiveAnswerText, duskText, morningText, noteText, winnerText } = await import('../../js/ui/outcomeTexts.js');
const { roleName } = await import('../../js/ui/roleTexts.js');
after(() => env.uninstall());
afterEach(() => setLang('fa'));

const CATALOGS = { fa, en };
/** A catalog template with its placeholders filled, the way t() does it (the name isolated, as the screens do). */
const fill = (lang, key, params = {}) => CATALOGS[lang][key].replace(/\{(\w+)\}/g, (_, name) => params[name]);

const NIGHT_1 = [kill('p5'), save('p6'), check('p1'), END]; // p5 dies, p6 is saved wrongly
const SAVED = [kill('p5'), save('p5'), check('p1'), END]; // the doctor saves the target: nobody dies

describe('morningOutcome', () => {
    it('a death: the name, and the role only when the rules announce it', () => {
        const withRole = morningOutcome(getState(play(eight(), ...NIGHT_1)));
        assert.deepEqual(withRole, { kind: 'death', id: 'p5', name: 'P5', role: 'citizen' });
        const secret = morningOutcome(getState(play(eight({ revealRoleOnDeath: false }), ...NIGHT_1)));
        assert.deepEqual(secret, { kind: 'death', id: 'p5', name: 'P5', role: null });
    });

    it('the role of the dead comes only from the announcement: with the rule off nothing leaves the engine\'s hiding', () => {
        const state = getState(play(eight({ revealRoleOnDeath: false }), kill('p3'), save('p5'), check('p2'), END));
        assert.equal(state.announcement.deaths[0].role, undefined);
        assert.equal(morningOutcome(state).role, null);
        assert.ok(!JSON.stringify(morningOutcome(state)).includes('doctor'));
    });

    it('a killed doctor is announced as what they were, when the rules say so (the mafia never kills its own)', () => {
        const outcome = morningOutcome(getState(play(eight(), kill('p3'), save('p5'), check('p2'), END)));
        assert.equal(outcome.role, 'doctor');
    });

    it('the doctor\'s save: "nobody died", the same outcome as a night without a death', () => {
        assert.deepEqual(morningOutcome(getState(play(eight(), ...SAVED))), { kind: 'nobody' });
    });

    it('is null outside the morning', () => {
        assert.equal(morningOutcome(getState(eight())), null);
        assert.equal(morningOutcome(getState(play(eight(), ...NIGHT_1, CONTINUE))), null);
        assert.equal(morningOutcome(null), null);
    });
});

describe('duskOutcome', () => {
    // After NIGHT_1 seven players live (p5 is dead): the quorum is 4 and one candidate gets 0 to 6 votes.
    const day = (rules) => play(eight(rules), ...NIGHT_1, CONTINUE);
    const second = (first, tally, rules) => play(day(rules), votes(first), CONTINUE, votes(tally));

    it('an elimination by the first vote (defense off): the name, the votes, the quorum, and the role only when announced', () => {
        const shown = duskOutcome(getState(play(day({ defense: false }), votes({ p2: 5, p1: 1 }))));
        assert.deepEqual(shown, { kind: 'eliminated', id: 'p2', name: 'P2', role: 'mafia', count: 5, quorum: 4 });
        const secret = duskOutcome(getState(play(day({ defense: false, revealRoleOnDeath: false }), votes({ p2: 4 }))));
        assert.deepEqual(secret, { kind: 'eliminated', id: 'p2', name: 'P2', role: null, count: 4, quorum: 4 });
    });

    it('an elimination by the second vote counts the votes of the second vote, not of the first', () => {
        const out = duskOutcome(getState(second({ p2: 6, p3: 4 }, { p2: 4, p3: 1 })));
        assert.deepEqual(out, { kind: 'eliminated', id: 'p2', name: 'P2', role: 'mafia', count: 4, quorum: 4 });
        const secret = duskOutcome(getState(second({ p2: 6 }, { p2: 5 }, { revealRoleOnDeath: false })));
        assert.deepEqual(secret, { kind: 'eliminated', id: 'p2', name: 'P2', role: null, count: 5, quorum: 4 });
    });

    it('noQuorum: the quorum, whatever the first tally was', () => {
        for (const tally of [{}, { p1: 1 }, { p1: 3, p2: 3 }]) {
            assert.deepEqual(duskOutcome(getState(play(day(), votes(tally)))), { kind: 'noQuorum', quorum: 4 }, JSON.stringify(tally));
        }
        assert.deepEqual(duskOutcome(getState(play(day({ defense: false }), votes({ p1: 3 })))), { kind: 'noQuorum', quorum: 4 });
    });

    it('tieAfterDefense: the shared top count of the second vote, and the quorum', () => {
        assert.deepEqual(duskOutcome(getState(second({ p1: 5, p2: 5 }, { p1: 4, p2: 4 }))), { kind: 'tieAfterDefense', count: 4, quorum: 4 });
        assert.deepEqual(duskOutcome(getState(second({ p1: 5, p2: 5, p3: 4 }, { p1: 6, p2: 6, p3: 2 }))), { kind: 'tieAfterDefense', count: 6, quorum: 4 });
    });

    it('belowQuorumAfterDefense: the top count of the second vote (0 for an empty one), and the quorum', () => {
        assert.deepEqual(duskOutcome(getState(second({ p1: 5, p2: 4 }, { p1: 3, p2: 1 }))), { kind: 'belowQuorumAfterDefense', count: 3, quorum: 4 });
        assert.deepEqual(duskOutcome(getState(second({ p1: 5, p2: 4 }, {}))), { kind: 'belowQuorumAfterDefense', count: 0, quorum: 4 });
        assert.deepEqual(duskOutcome(getState(second({ p1: 5, p2: 4 }, { p1: 3, p2: 3 }))), { kind: 'belowQuorumAfterDefense', count: 3, quorum: 4 });
    });

    it('is null outside the dusk: in the day, the defense and the second vote too', () => {
        assert.equal(duskOutcome(getState(day())), null);
        assert.equal(duskOutcome(getState(play(day(), votes({ p1: 4 })))), null, 'the defense');
        assert.equal(duskOutcome(getState(play(day(), votes({ p1: 4 }), CONTINUE))), null, 'the second vote');
        assert.equal(duskOutcome(getState(eight())), null);
        assert.equal(duskOutcome(null), null);
    });
});

describe('winnerOutcome', () => {
    const townWon = () => {
        const dayOne = play(eight({ defense: false }), ...SAVED, CONTINUE);
        return play(dayOne, votes({ p1: 4 }), CONTINUE, kill('p5'), save('p5'), check('p2'), END, CONTINUE, votes({ p2: 4 }));
    };
    const mafiaWon = () => {
        let game = eight();
        for (const target of ['p5', 'p6', 'p7']) game = play(game, kill(target), save('p4'), check('p1'), END, CONTINUE, votes({}), CONTINUE);
        return play(game, kill('p8'), save('p4'), check('p1'), END);
    };

    it('"town" when the last mafia member is voted out: known at the dusk by the engine, announced only on the end screen', () => {
        const dusk = townWon();
        assert.equal(getState(dusk).phase, 'dusk');
        assert.equal(getState(dusk).winner, 'town');
        assert.equal(winnerOutcome(getState(dusk)), null, 'the dusk does not announce the winner');
        assert.equal(winnerOutcome(getState(play(dusk, CONTINUE))), 'town');
    });

    it('"mafia" when the mafia reach the town in number: known in the morning, announced only on the end screen', () => {
        const morning = mafiaWon();
        assert.equal(getState(morning).phase, 'morning');
        assert.equal(getState(morning).winner, 'mafia');
        assert.equal(winnerOutcome(getState(morning)), null, 'the morning does not announce the winner');
        assert.equal(winnerOutcome(getState(play(morning, CONTINUE))), 'mafia');
    });

    it('is null while the game goes on, and for nothing at all', () => {
        assert.equal(winnerOutcome(getState(eight())), null);
        assert.equal(winnerOutcome(getState(play(eight(), ...NIGHT_1))), null);
        assert.equal(winnerOutcome(null), null);
    });
});

describe('moderatorNotes', () => {
    it('the detective\'s finding: a mafia member reads "mafia", a citizen "not mafia"', () => {
        const mafia = moderatorNotes(getState(play(eight(), kill('p5'), save('p6'), check('p2'), END)));
        assert.deepEqual(mafia, [{ kind: 'check', id: 'p2', name: 'P2', isMafia: true }]);
        const citizen = moderatorNotes(getState(play(eight(), kill('p5'), save('p6'), check('p7'), END)));
        assert.deepEqual(citizen, [{ kind: 'check', id: 'p7', name: 'P7', isMafia: false }]);
    });

    it('the godfather reads as innocent: "not mafia"', () => {
        const notes = moderatorNotes(getState(play(eightGodfather(), kill('p5'), save('p6'), check('p2'), END)));
        assert.deepEqual(notes, [{ kind: 'check', id: 'p2', name: 'P2', isMafia: false }]);
    });

    it('a doctor who saved the target is a note of its own, after the detective\'s', () => {
        const notes = moderatorNotes(getState(play(eight(), ...SAVED)));
        assert.deepEqual(notes.map((note) => note.kind), ['check', 'saved']);
        assert.deepEqual(notes[1], { kind: 'saved', id: 'p5', name: 'P5' });
    });

    it('no note about a save when the doctor saved somebody else', () => {
        assert.deepEqual(moderatorNotes(getState(play(eight(), ...NIGHT_1))).map((note) => note.kind), ['check']);
    });

    it('with the detective dead there is no finding (and so maybe nothing to note)', () => {
        const game = play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE, kill('p6'), save('p6'), END);
        assert.deepEqual(moderatorNotes(getState(game)), [{ kind: 'saved', id: 'p6', name: 'P6' }]);
        const none = play(eight(), kill('p4'), save('p5'), check('p1'), END, CONTINUE, votes({}), CONTINUE, kill('p6'), save('p7'), END);
        assert.deepEqual(moderatorNotes(getState(none)), []);
    });

    it('is empty outside the morning, and no note names a role', () => {
        assert.deepEqual(moderatorNotes(getState(eight())), []);
        assert.deepEqual(moderatorNotes(null), []);
        const text = JSON.stringify(moderatorNotes(getState(play(eight(), ...SAVED))));
        for (const role of ['mafia', 'doctor', 'detective', 'citizen', 'godfather']) assert.ok(!text.includes(`"${role}"`), role);
    });
});

describe('playerRows', () => {
    it('with the roles hidden a row has no role at all, not even a hidden one', () => {
        const rows = playerRows(getState(eight()), false);
        assert.equal(rows.length, 8);
        assert.ok(rows.every((row) => row.role === null));
        assert.ok(!JSON.stringify(rows).match(/mafia|doctor|detective|citizen/));
    });

    it('with the roles shown a row carries the role id and the alive mark, in the order dealt', () => {
        const rows = playerRows(getState(play(eight(), ...NIGHT_1)), true);
        assert.deepEqual(rows.map((row) => row.role), ['mafia', 'mafia', 'doctor', 'detective', 'citizen', 'citizen', 'citizen', 'citizen']);
        assert.deepEqual(rows.map((row) => row.alive), [true, true, true, true, false, true, true, true]);
        assert.deepEqual(playerRows(null, true), []);
    });
});

describe('the sentences, in both languages', () => {
    for (const lang of ['fa', 'en']) {
        describe(lang, () => {
            const name = (n) => isolate(n);

            it('a death with the role, a death without, and nobody died', () => {
                setLang(lang);
                const dead = { kind: 'death', id: 'p5', name: 'P5', role: 'citizen' };
                assert.equal(morningText(dead), fill(lang, 'morning.death.role', { name: name('P5'), role: roleName('citizen') }));
                assert.equal(morningText({ ...dead, role: null }), fill(lang, 'morning.death', { name: name('P5') }));
                assert.equal(morningText({ kind: 'nobody' }), CATALOGS[lang]['morning.nobody']);
                assert.equal(morningText(null), '');
            });

            it('one text per outcome of the vote, with its numbers: an elimination (with and without the role), no quorum, a tie after the defense, below the quorum', () => {
                setLang(lang);
                const count = formatNumber(4);
                const quorum = formatNumber(4);
                const out = { kind: 'eliminated', id: 'p2', name: 'P2', role: 'mafia', count: 4, quorum: 4 };
                assert.equal(duskText(out), fill(lang, 'dusk.eliminated.role', { name: name('P2'), role: roleName('mafia'), count }));
                assert.equal(duskText({ ...out, role: null }), fill(lang, 'dusk.eliminated', { name: name('P2'), count }));
                assert.equal(duskText({ kind: 'noQuorum', quorum: 4 }), fill(lang, 'dusk.noQuorum', { quorum }));
                assert.equal(duskText({ kind: 'tieAfterDefense', count: 4, quorum: 4 }), fill(lang, 'dusk.tieAfterDefense', { count }));
                assert.equal(duskText({ kind: 'belowQuorumAfterDefense', count: 3, quorum: 4 }), fill(lang, 'dusk.belowQuorumAfterDefense', { count: formatNumber(3), quorum }));
                assert.equal(duskText(null), '');
                assert.equal(duskText({ kind: 'bogus' }), '');
            });

            it('the detective\'s answer for the moderator, in plain words', () => {
                setLang(lang);
                assert.equal(detectiveAnswerText({ id: 'p2', name: 'P2', isMafia: true }), fill(lang, 'night.detective.mafia', { name: name('P2') }));
                assert.equal(detectiveAnswerText({ id: 'p7', name: 'P7', isMafia: false }), fill(lang, 'night.detective.innocent', { name: name('P7') }));
                assert.equal(detectiveAnswerText(null), '');
            });

            it('who won', () => {
                setLang(lang);
                assert.equal(winnerText('town'), CATALOGS[lang]['ended.winner.town']);
                assert.equal(winnerText('mafia'), CATALOGS[lang]['ended.winner.mafia']);
                assert.equal(winnerText(null), '');
                assert.equal(winnerText('aliens'), '');
            });

            it('the moderator notes', () => {
                setLang(lang);
                assert.equal(noteText({ kind: 'check', id: 'p2', name: 'P2', isMafia: true }), fill(lang, 'morning.note.check.mafia', { name: name('P2') }));
                assert.equal(noteText({ kind: 'check', id: 'p2', name: 'P2', isMafia: false }), fill(lang, 'morning.note.check.innocent', { name: name('P2') }));
                assert.equal(noteText({ kind: 'saved', id: 'p5', name: 'P5' }), fill(lang, 'morning.note.saved', { name: name('P5') }));
            });
        });
    }

    it('the texts where nobody leaves never say "was eliminated", and each says nobody is eliminated', () => {
        setLang('en');
        for (const outcome of [{ kind: 'noQuorum', quorum: 4 }, { kind: 'tieAfterDefense', count: 4, quorum: 4 }, { kind: 'belowQuorumAfterDefense', count: 2, quorum: 4 }]) {
            assert.doesNotMatch(duskText(outcome), /was eliminated/, outcome.kind);
            assert.match(duskText(outcome), /nobody is eliminated/i, outcome.kind);
        }
        assert.doesNotMatch(morningText({ kind: 'nobody' }), /eliminated/);
    });

    it('the four outcomes have four different texts in each language', () => {
        for (const lang of ['fa', 'en']) {
            setLang(lang);
            const texts = [
                duskText({ kind: 'eliminated', id: 'p1', name: 'Ali', role: null, count: 4, quorum: 4 }),
                duskText({ kind: 'noQuorum', quorum: 4 }),
                duskText({ kind: 'tieAfterDefense', count: 4, quorum: 4 }),
                duskText({ kind: 'belowQuorumAfterDefense', count: 2, quorum: 4 })
            ];
            assert.equal(new Set(texts).size, 4, lang);
        }
    });

    it('a name is isolated in the sentence, so a name in the other script cannot reorder it', () => {
        setLang('en');
        assert.ok(morningText({ kind: 'death', id: 'p1', name: 'Ali', role: null }).includes(isolate('Ali')));
        setLang('fa');
        assert.ok(duskText({ kind: 'eliminated', id: 'p1', name: 'Ali', role: null, count: 4, quorum: 4 }).includes(isolate('Ali')));
        assert.notEqual(isolate('Ali'), 'Ali');
    });

    it('a role id the game does not know is left out rather than printed as an empty "role:"', () => {
        setLang('en');
        assert.equal(morningText({ kind: 'death', id: 'p1', name: 'Ali', role: 'wizard' }), fill('en', 'morning.death', { name: isolate('Ali') }));
    });
});
