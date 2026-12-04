/**
 * Fuzz: seeded random playthroughs of whole games, 3 to 20 players, godfather on and off, the three self-save
 * modes, the rule `defense` on and off. The driver keeps its OWN model of who lives, who is saved, what the night
 * needs (including the explicit end of the night) and how the day's voting goes (quorum, defense, second vote), and
 * compares the engine with it after every action. It also throws illegal actions at the engine, which must refuse
 * them with the right code and leave the game untouched.
 *
 * Invariants after every action: the alive sets agree, alive counts add up, the dead stay dead, the phase, step,
 * readyToEnd and winner are the ones the model expects, the round never passes n, the mafia never kills a member of
 * its own team, at most one player is eliminated per day, an elimination by the vote always has the quorum, the
 * quorum is the one fixed when the first vote opened, serialize -> deserialize gives the same game and state, and
 * undo then redo gives the same game. At the end of each game: a rebuild from scratch equals the played game
 * (replay equals state), and undo all the way equals the initial game.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAction, createGame, getState, undo } from '../../js/game/engine.js';
import { deserializeGame, serializeGame } from '../../js/game/persistence.js';
import { getModeratorView } from '../../js/game/view.js';
import { namesFor, seeded } from './helpers/gameKit.mjs';

const MODES = ['never', 'once', 'always'];
const REPS = 3;
const STEPS = ['mafia', 'doctor', 'detective'];
const ACTION_OF = { mafia: 'MAFIA_KILL', doctor: 'DOCTOR_SAVE', detective: 'DETECTIVE_CHECK' };
const isMafiaTeam = (role) => role === 'mafia' || role === 'godfather';

const stats = {
    playthroughs: 0,
    actions: 0,
    illegal: 0,
    saves: 0,
    selfSaves: 0,
    skippedSteps: 0,
    mafiaWins: 0,
    townWins: 0,
    nightEnds: 0,
    voteEnds: 0,
    noQuorum: 0,
    defenses: 0,
    eliminatedFirst: 0,
    eliminatedSecond: 0,
    tieAfterDefense: 0,
    belowQuorumAfterDefense: 0,
    tieAtTopWithoutDefense: 0,
    severalDefenders: 0,
    refusedByCode: {}
};

/** The quorum, written the long way: half of the living, and one more when that leaves a half. */
const quorumOfAlive = (alive) => Math.floor(alive / 2) + (alive % 2);

/** The first vote by the plain rule, independent of the engine: where the game goes and who defends or leaves. */
function firstVoteModel(tally, living, quorum, defense) {
    const votes = (id) => tally[id] ?? 0;
    const reaching = living.filter((id) => votes(id) >= quorum);
    if (reaching.length === 0) return { next: 'dusk', outcome: 'noQuorum', eliminated: null, defenders: [] };
    const top = Math.max(...reaching.map(votes));
    const leaders = reaching.filter((id) => votes(id) === top);
    if (defense) {
        const ordered = [...reaching].sort((a, b) => votes(b) - votes(a) || living.indexOf(a) - living.indexOf(b));
        return { next: 'defense', defenders: ordered };
    }
    if (leaders.length === 1) return { next: 'dusk', outcome: 'eliminated', eliminated: leaders[0], defenders: [] };
    return { next: 'defense', defenders: leaders };
}

/** The second vote by the plain rule: a unique top with the quorum leaves; otherwise everybody stays. */
function secondVoteModel(tally, defenders, quorum) {
    const votes = (id) => tally[id] ?? 0;
    const top = Math.max(0, ...defenders.map(votes));
    const holders = defenders.filter((id) => votes(id) === top);
    if (top < quorum) return { outcome: 'belowQuorumAfterDefense', eliminated: null };
    if (holders.length > 1) return { outcome: 'tieAfterDefense', eliminated: null };
    return { outcome: 'eliminated', eliminated: holders[0] };
}

function winnerBy(model) {
    const mafia = [...model.alive].filter((id) => isMafiaTeam(model.roleOf[id])).length;
    const others = model.alive.size - mafia;
    if (mafia === 0) return 'town';
    if (mafia >= others) return 'mafia';
    return null;
}

function playthrough(n, godfather, mode, defense, seed) {
    const rnd = seeded(seed);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const between = (low, high) => low + Math.floor(rnd() * (high - low + 1));
    const reveal = rnd() < 0.5;
    const rules = { doctorSelfSave: mode, godfather, revealRoleOnDeath: reveal, defense };
    const created = createGame({ names: namesFor(n), rules, random: rnd });
    assert.equal(created.ok, true, JSON.stringify(created));
    const initial = structuredClone(created.game);
    let game = created.game;

    const roleOf = Object.fromEntries(game.setup.players.map((p) => [p.id, p.role]));
    const ids = game.setup.players.map((p) => p.id);
    const doctorId = ids.find((id) => roleOf[id] === 'doctor') ?? null;
    const detectiveId = ids.find((id) => roleOf[id] === 'detective');
    const model = {
        roleOf,
        alive: new Set(ids),
        selfUsed: false,
        round: 1,
        phase: 'night',
        done: {},
        kill: null,
        saved: null,
        deathThisRound: false,
        winner: null,
        vote: null,
        diedToday: 0
    };

    const games = [game];
    const states = [getState(game)];
    const aliveList = () => ids.filter((id) => model.alive.has(id));
    const required = (step) => model.alive.size > 0 && aliveList().some((id) => (step === 'mafia' ? isMafiaTeam(roleOf[id]) : roleOf[id] === step));
    const currentStep = () => STEPS.find((s) => required(s) && !model.done[s]) ?? null;
    const selfSaveAllowed = () => !(mode === 'never' || (mode === 'once' && model.selfUsed));
    const mafiaTargets = () => aliveList().filter((id) => !isMafiaTeam(roleOf[id]));

    function expectRefusal(action, code) {
        const before = games.at(-1);
        const snapshot = JSON.stringify(before);
        const result = applyAction(before, action);
        assert.deepEqual(result, { ok: false, error: code }, `seed ${seed}, ${n} players: ${JSON.stringify(action)} in ${model.phase}`);
        assert.equal(JSON.stringify(before), snapshot, 'a refused action must leave the game untouched');
        assert.deepStrictEqual(getState(before), states.at(-1));
        stats.illegal++;
        stats.refusedByCode[code] = (stats.refusedByCode[code] ?? 0) + 1;
    }

    /** One illegal action that must be refused with a known code, chosen for the current phase. */
    function tryIllegal() {
        const dead = ids.filter((id) => !model.alive.has(id));
        const living = aliveList();
        const cases = [[{ type: 'NOPE' }, 'INVALID_ACTION'], [null, 'INVALID_ACTION']];
        const nightActionAt = (step, target) => ({ type: ACTION_OF[step], target });
        if (model.phase === 'night') {
            const step = currentStep();
            cases.push([{ type: 'CONTINUE' }, 'WRONG_PHASE'], [{ type: 'CAST_VOTES', tally: {} }, 'WRONG_PHASE']);
            if (step === null) {
                // ready to end: every required step is recorded, only END_NIGHT is left
                for (const other of STEPS) cases.push([nightActionAt(other, pick(living)), model.done[other] ? 'STEP_ALREADY_DONE' : 'WRONG_STEP']);
            } else {
                cases.push([{ type: 'END_NIGHT' }, 'NIGHT_NOT_READY']);
                cases.push([nightActionAt(step, 'p999'), 'UNKNOWN_PLAYER'], [nightActionAt(step, undefined), 'UNKNOWN_PLAYER']);
                if (dead.length > 0) cases.push([nightActionAt(step, pick(dead)), 'TARGET_DEAD']);
                for (const other of STEPS.filter((s) => s !== step)) {
                    cases.push([nightActionAt(other, pick(living)), model.done[other] ? 'STEP_ALREADY_DONE' : 'WRONG_STEP']);
                }
                if (step === 'mafia') {
                    const team = living.filter((id) => isMafiaTeam(roleOf[id]));
                    cases.push([nightActionAt('mafia', pick(team)), 'TARGET_IS_MAFIA']);
                }
                if (step === 'doctor' && !selfSaveAllowed()) cases.push([nightActionAt('doctor', doctorId), 'SELF_SAVE_NOT_ALLOWED']);
                if (step === 'detective') cases.push([nightActionAt('detective', detectiveId), 'CANNOT_CHECK_SELF']);
            }
        } else if (model.phase === 'morning' || model.phase === 'dusk') {
            cases.push([nightActionAt('mafia', pick(living)), 'WRONG_PHASE'], [nightActionAt('doctor', pick(living)), 'WRONG_PHASE'], [{ type: 'CAST_VOTES', tally: {} }, 'WRONG_PHASE'], [{ type: 'END_NIGHT' }, 'WRONG_PHASE']);
        } else if (model.phase === 'defense') {
            cases.push([nightActionAt('mafia', pick(living)), 'WRONG_PHASE'], [{ type: 'CAST_VOTES', tally: {} }, 'WRONG_PHASE'], [{ type: 'END_NIGHT' }, 'WRONG_PHASE']);
        } else {
            // day or second vote: the same limits for the tally
            const second = model.phase === 'revote';
            const candidates = second ? model.vote.defenders : living;
            const first = candidates[0];
            cases.push([nightActionAt('mafia', pick(living)), 'WRONG_PHASE'], [nightActionAt('detective', pick(living)), 'WRONG_PHASE'], [{ type: 'CONTINUE' }, 'WRONG_PHASE'], [{ type: 'END_NIGHT' }, 'WRONG_PHASE']);
            cases.push([{ type: 'CAST_VOTES', tally: { [first]: living.length } }, 'INVALID_TALLY']); // alive, not alive - 1
            cases.push([{ type: 'CAST_VOTES', tally: { [first]: living.length + 1 } }, 'INVALID_TALLY']);
            cases.push([{ type: 'CAST_VOTES', tally: { p999: 1 } }, 'INVALID_TALLY'], [{ type: 'CAST_VOTES', tally: { [first]: -1 } }, 'INVALID_TALLY']);
            cases.push([{ type: 'CAST_VOTES', tally: { [first]: 0.5 } }, 'INVALID_TALLY'], [{ type: 'CAST_VOTES', tally: [first] }, 'INVALID_TALLY'], [{ type: 'CAST_VOTES' }, 'INVALID_TALLY']);
            if (dead.length > 0) cases.push([{ type: 'CAST_VOTES', tally: { [pick(dead)]: 1 } }, 'INVALID_TALLY']);
            const outsiders = living.filter((id) => !candidates.includes(id));
            if (second && outsiders.length > 0) cases.push([{ type: 'CAST_VOTES', tally: { [pick(outsiders)]: 1 } }, 'INVALID_TALLY']);
        }
        const [action, code] = pick(cases);
        expectRefusal(action, code);
    }

    function nightAction(step) {
        const living = aliveList();
        let target;
        if (step === 'mafia') {
            target = pick(mafiaTargets());
        } else if (step === 'doctor') {
            const allowed = living.filter((id) => id !== doctorId || selfSaveAllowed());
            target = model.kill !== null && allowed.includes(model.kill) && rnd() < 0.45 ? model.kill : pick(allowed);
        } else {
            target = pick(living.filter((id) => id !== detectiveId));
        }
        return { type: ACTION_OF[step], target };
    }

    /** The table often suspects the right people: a member of the mafia team more often than chance would give. */
    const suspect = (candidates) => {
        const team = candidates.filter((id) => isMafiaTeam(roleOf[id]));
        return team.length > 0 && rnd() < 0.6 ? pick(team) : pick(candidates);
    };

    /** A legal tally for the first vote. `force`: the voting must end with somebody out (the night saved the target). */
    function firstTally(force) {
        const living = aliveList();
        const m = living.length;
        const { quorum } = model.vote;
        const maxVotes = m - 1;
        const tally = {};
        const kind = force ? 'one' : pick(['empty', 'zero', 'low', 'low', 'one', 'one', 'tieTop', 'random', 'random']);
        const other = (top) => {
            for (const id of living) if (!(id in tally) && rnd() < 0.7) tally[id] = between(0, Math.min(top, maxVotes));
        };
        if (kind === 'low') {
            for (const id of living) if (rnd() < 0.7) tally[id] = between(0, quorum - 1);
        } else if (kind === 'one') {
            const victim = suspect(living);
            const k = between(quorum, maxVotes);
            tally[victim] = k;
            other(k - 1);
        } else if (kind === 'tieTop') {
            const group = living.length >= 3 && rnd() < 0.4 ? 3 : 2;
            const top = between(quorum, maxVotes);
            const chosen = [];
            while (chosen.length < Math.min(group, living.length)) {
                const id = pick(living);
                if (!chosen.includes(id)) chosen.push(id);
            }
            for (const id of chosen) tally[id] = top;
            other(top - 1);
        } else if (kind === 'random') {
            for (const id of living) if (rnd() < 0.8) tally[id] = between(0, maxVotes);
        } else if (kind === 'zero') {
            for (const id of living) tally[id] = 0;
        }
        return { type: 'CAST_VOTES', tally };
    }

    /** A legal tally for the second vote: only defenders. `force`: somebody must leave. */
    function secondTally(force) {
        const defenders = model.vote.defenders;
        const { quorum } = model.vote;
        const maxVotes = model.alive.size - 1;
        const tally = {};
        const kind = force ? 'unique' : pick(['unique', 'unique', 'tie', 'below', 'empty', 'random']);
        if (kind === 'unique') {
            const victim = suspect(defenders);
            const k = between(quorum, maxVotes);
            tally[victim] = k;
            for (const id of defenders) if (id !== victim && rnd() < 0.7) tally[id] = between(0, k - 1);
        } else if (kind === 'tie' && defenders.length >= 2) {
            const top = between(quorum, maxVotes);
            const [a, b] = [defenders[0], defenders[defenders.length - 1]];
            tally[a] = top;
            tally[b] = top;
            for (const id of defenders) if (!(id in tally) && rnd() < 0.5) tally[id] = between(0, top - 1);
        } else if (kind === 'below') {
            for (const id of defenders) if (rnd() < 0.8) tally[id] = between(0, quorum - 1);
        } else if (kind === 'random') {
            for (const id of defenders) if (rnd() < 0.8) tally[id] = between(0, maxVotes);
        }
        return { type: 'CAST_VOTES', tally };
    }

    function eliminate(id) {
        model.alive.delete(id);
        model.diedToday++;
    }

    /** Apply the action to the engine and to the model, then compare everything. */
    function step(action) {
        const before = games.at(-1);
        const prev = states.at(-1);
        const result = applyAction(before, action);
        assert.equal(result.ok, true, `seed ${seed}, ${n} players: ${JSON.stringify(action)} refused with ${result.error} in ${model.phase}`);
        const next = result.game;
        const state = getState(next);
        stats.actions++;

        // ---- advance the model
        let expectedDeaths = null;
        let dusk = null;
        if (model.phase === 'night' && action.type !== 'END_NIGHT') {
            const s = action.type === 'MAFIA_KILL' ? 'mafia' : action.type === 'DOCTOR_SAVE' ? 'doctor' : 'detective';
            model.done[s] = true;
            if (s === 'mafia') {
                model.kill = action.target;
                assert.ok(!isMafiaTeam(roleOf[action.target]), 'the driver only gives the mafia a target outside its team');
            }
            if (s === 'doctor') {
                model.saved = action.target;
                if (action.target === doctorId) {
                    stats.selfSaves++;
                    if (mode === 'once') model.selfUsed = true;
                }
            }
            if (s === 'detective') {
                // the answer is readable at once, the godfather reads as not mafia
                assert.deepEqual(state.inputs.detective, { target: action.target, isMafia: roleOf[action.target] === 'mafia' });
            }
            // the night does not resolve by itself, whatever was recorded
            assert.equal(state.phase, 'night', `seed ${seed}: the night resolved without END_NIGHT`);
            assert.ok(state.players.every((p) => model.alive.has(p.id) === p.alive));
        } else if (model.phase === 'night') {
            const savedIt = model.saved !== null && model.saved === model.kill;
            if (savedIt) stats.saves++;
            expectedDeaths = savedIt ? [] : [model.kill];
            for (const id of expectedDeaths) {
                assert.ok(!isMafiaTeam(roleOf[id]), 'the mafia never kills a member of its own team');
                model.alive.delete(id);
            }
            model.deathThisRound = expectedDeaths.length > 0;
            model.winner = winnerBy(model);
            model.phase = 'morning';
            assert.equal(state.savedByDoctor, savedIt);
        } else if (model.phase === 'day') {
            const living = aliveList();
            const decision = firstVoteModel(action.tally, living, model.vote.quorum, defense);
            model.vote.first = { ...action.tally };
            if (decision.next === 'defense') {
                model.vote.defenders = decision.defenders;
                model.phase = 'defense';
                stats.defenses++;
                if (decision.defenders.length > 1) stats.severalDefenders++;
                if (!defense) stats.tieAtTopWithoutDefense++;
                expectedDeaths = null;
            } else {
                dusk = decision;
                if (decision.outcome === 'noQuorum') stats.noQuorum++;
                else stats.eliminatedFirst++;
            }
        } else if (model.phase === 'defense') {
            assert.equal(action.type, 'CONTINUE');
            model.phase = 'revote';
        } else if (model.phase === 'revote') {
            dusk = secondVoteModel(action.tally, model.vote.defenders, model.vote.quorum);
            model.vote.second = { ...action.tally };
            if (dusk.outcome === 'eliminated') stats.eliminatedSecond++;
            if (dusk.outcome === 'tieAfterDefense') stats.tieAfterDefense++;
            if (dusk.outcome === 'belowQuorumAfterDefense') stats.belowQuorumAfterDefense++;
        } else {
            assert.equal(action.type, 'CONTINUE');
            if (model.winner !== null) {
                model.phase = 'ended';
            } else if (model.phase === 'morning') {
                model.phase = 'day';
                model.diedToday = 0;
                model.vote = { quorum: quorumOfAlive(model.alive.size), first: null, defenders: [], second: null, outcome: null, eliminated: null };
            } else {
                model.phase = 'night';
                model.round++;
                model.done = {};
                model.kill = null;
                model.saved = null;
                model.deathThisRound = false;
                model.vote = null;
                stats.skippedSteps += STEPS.filter((s) => !required(s)).length;
            }
        }
        if (dusk !== null) {
            // the day's voting is over: at most one player leaves, only with the quorum
            if (dusk.eliminated !== null) eliminate(dusk.eliminated);
            expectedDeaths = dusk.eliminated === null ? [] : [dusk.eliminated];
            model.vote.outcome = dusk.outcome;
            model.vote.eliminated = dusk.eliminated;
            model.vote.defenders = dusk.defenders ?? model.vote.defenders;
            model.winner = winnerBy(model);
            model.phase = 'dusk';
            assert.ok(model.diedToday <= 1, `seed ${seed}: more than one player left on one day`);
            const decisive = (model.vote.second ?? model.vote.first)[dusk.eliminated] ?? 0;
            if (dusk.eliminated !== null) assert.ok(decisive >= model.vote.quorum, `seed ${seed}: eliminated without the quorum`);
        }

        // ---- compare the engine with the model
        assert.equal(state.phase, model.phase, `seed ${seed}: phase`);
        assert.equal(state.round, model.round);
        assert.ok(state.round <= n, `seed ${seed}: round ${state.round} passes ${n}`);
        assert.equal(state.step, model.phase === 'night' ? currentStep() : null, `seed ${seed}: step`);
        assert.equal(state.readyToEnd, model.phase === 'night' && currentStep() === null, `seed ${seed}: readyToEnd`);
        assert.deepEqual(new Set(state.players.filter((p) => p.alive).map((p) => p.id)), model.alive, `seed ${seed}: who is alive`);
        assert.equal(state.players.filter((p) => p.alive).length, model.alive.size);
        const mafiaAlive = state.players.filter((p) => p.alive && isMafiaTeam(p.role)).length;
        const othersAlive = state.players.filter((p) => p.alive && !isMafiaTeam(p.role)).length;
        assert.equal(mafiaAlive + othersAlive, model.alive.size, 'alive counts add up');
        for (const p of prev.players.filter((q) => !q.alive)) assert.equal(state.players.find((q) => q.id === p.id).alive, false, `${p.id} came back to life`);
        assert.deepEqual(state.players.map((p) => [p.id, p.name, p.role]), prev.players.map((p) => [p.id, p.name, p.role]), 'names and roles never change');
        assert.deepEqual(state.mafiaTeamIds, ids.filter((id) => isMafiaTeam(roleOf[id])));
        assert.equal(state.doctorSelfSaveUsed, mode === 'once' && model.selfUsed);

        // the vote of the day
        if (model.vote === null) {
            assert.equal(state.vote, null, `seed ${seed}: no vote at night`);
        } else {
            assert.equal(state.vote.quorum, model.vote.quorum, `seed ${seed}: quorum`);
            assert.equal(state.vote.quorum, Math.ceil(model.vote.quorum * 2 / 2));
            assert.deepEqual(state.vote.first, model.vote.first, `seed ${seed}: first tally`);
            assert.deepEqual(state.vote.defenders, model.vote.defenders, `seed ${seed}: defenders`);
            assert.deepEqual(state.vote.second, model.vote.second, `seed ${seed}: second tally`);
            assert.equal(state.vote.outcome, model.vote.outcome);
            assert.equal(state.vote.eliminated, model.vote.eliminated);
        }

        // winner agrees with the counts, and is only announced in morning, dusk and ended
        const showsWinner = ['morning', 'dusk', 'ended'].includes(model.phase);
        assert.equal(state.winner, showsWinner ? model.winner : null, `seed ${seed}: winner`);
        assert.equal(state.winner, showsWinner ? (mafiaAlive === 0 ? 'town' : mafiaAlive >= othersAlive ? 'mafia' : null) : null);
        if (!showsWinner) assert.equal(winnerBy(model), null, 'no unannounced win in the night or the day');

        // announcement
        if (expectedDeaths !== null) {
            const deaths = expectedDeaths.map((id) => (reveal ? { id, role: roleOf[id] } : { id }));
            if (model.phase === 'dusk') {
                assert.deepEqual(Object.keys(state.announcement).sort(), ['deaths', 'defenders', 'eliminated', 'firstTally', 'nobodyDied', 'outcome', 'quorum', 'secondTally']);
                assert.equal(state.announcement.outcome, model.vote.outcome);
                assert.equal(state.announcement.quorum, model.vote.quorum);
                assert.deepEqual(state.announcement.firstTally, model.vote.first);
                assert.deepEqual(state.announcement.defenders, model.vote.defenders);
                assert.deepEqual(state.announcement.secondTally, model.vote.second);
                assert.deepEqual(state.announcement.eliminated, deaths[0] ?? null);
            } else {
                assert.deepEqual(Object.keys(state.announcement).sort(), ['deaths', 'nobodyDied']);
            }
            assert.deepEqual(state.announcement.deaths, deaths);
            assert.equal(state.announcement.nobodyDied, expectedDeaths.length === 0);
            assert.ok(!JSON.stringify(state.announcement).includes('saved'));
        }
        assert.equal(['morning', 'dusk', 'ended'].includes(state.phase) ? state.announcement !== null : state.announcement === null, true, `seed ${seed}: announcement presence in ${state.phase}`);

        // the moderator view agrees with the model
        const view = getModeratorView(state);
        if (state.phase === 'night') {
            assert.equal(view.readyToEnd, currentStep() === null);
            const current = view.steps.find((x) => x.current);
            if (current) {
                const expected =
                    current.step === 'mafia' ? mafiaTargets() : current.step === 'doctor' ? aliveList().filter((id) => id !== doctorId || selfSaveAllowed()) : aliveList().filter((id) => id !== detectiveId);
                assert.deepEqual(current.targetIds, expected);
            } else {
                assert.equal(view.step, null);
            }
        } else if (state.phase === 'day') {
            assert.deepEqual(view.vote, { stage: 'first', candidateIds: aliveList(), quorum: model.vote.quorum, maxVotes: model.alive.size - 1 });
        } else if (state.phase === 'revote') {
            assert.deepEqual(view.vote, { stage: 'second', candidateIds: aliveList().filter((id) => model.vote.defenders.includes(id)), quorum: model.vote.quorum, maxVotes: model.alive.size - 1 });
        } else if (state.phase === 'defense') {
            assert.deepEqual(view.defenderIds, model.vote.defenders);
        }
        assert.equal(view.canContinue, ['morning', 'defense', 'dusk'].includes(state.phase));

        // serialize -> deserialize gives the same game and state
        const loaded = deserializeGame(serializeGame(next));
        assert.equal(loaded.ok, true, `seed ${seed}: ${loaded.error}`);
        assert.deepStrictEqual(loaded.game, next);
        assert.deepStrictEqual(getState(loaded.game), state);

        // undo then redo
        if (rnd() < 0.2) {
            const back = undo(next);
            assert.equal(back.ok, true);
            assert.deepStrictEqual(back.game, before);
            assert.deepStrictEqual(getState(back.game), prev);
            const again = applyAction(back.game, action);
            assert.equal(again.ok, true);
            assert.deepStrictEqual(again.game, next);
        }

        games.push(next);
        states.push(state);
        game = next;
    }

    // ---- play
    let guard = 0;
    while (model.phase !== 'ended') {
        assert.ok(++guard < 1500, `seed ${seed}: the game does not end`);
        if (rnd() < 0.3) tryIllegal();
        const force = !model.deathThisRound; // the night saved its target: the day has to take somebody, so that every round ends with a death
        if (model.phase === 'night') step(currentStep() === null ? { type: 'END_NIGHT' } : nightAction(currentStep()));
        else if (model.phase === 'day') step(firstTally(force));
        else if (model.phase === 'revote') step(secondTally(force));
        else step({ type: 'CONTINUE' });
    }

    // ---- the end
    const final = states.at(-1);
    assert.equal(final.phase, 'ended');
    assert.ok(final.round <= n);
    assert.ok(final.winner === 'mafia' || final.winner === 'town');
    if (final.winner === 'mafia') stats.mafiaWins++;
    else stats.townWins++;
    if (games.at(-2) && getState(games.at(-2)).phase === 'morning') stats.nightEnds++;
    else stats.voteEnds++;

    // only undo works now
    for (const action of [{ type: 'MAFIA_KILL', target: 'p1' }, { type: 'DOCTOR_SAVE', target: 'p1' }, { type: 'DETECTIVE_CHECK', target: 'p1' }, { type: 'END_NIGHT' }, { type: 'CONTINUE' }, { type: 'CAST_VOTES', tally: {} }]) {
        expectRefusal(action, 'GAME_ENDED');
    }

    // replay equals state: a rebuild from nothing, action by action, gives the same game and the same state
    const rebuild = (count) => {
        let g = createGame({ names: game.setup.players.map((p) => p.name), rules: game.setup.rules, roles: game.setup.players.map((p) => p.role) }).game;
        for (const action of game.actions.slice(0, count)) {
            const r = applyAction(g, action);
            assert.equal(r.ok, true);
            g = r.game;
        }
        return g;
    };
    assert.deepStrictEqual(rebuild(game.actions.length), game);
    for (let i = 0; i < 2; i++) {
        const k = Math.floor(rnd() * game.actions.length);
        assert.deepStrictEqual(getState(rebuild(k)), states[k], `seed ${seed}: replay of the first ${k} actions`);
    }

    // undo all equals the initial game
    let g = game;
    for (let k = games.length - 1; k > 0; k--) {
        const r = undo(g);
        assert.equal(r.ok, true);
        g = r.game;
        assert.deepStrictEqual(g, games[k - 1]);
    }
    assert.deepStrictEqual(g, initial);
    assert.deepEqual(undo(g), { ok: false, error: 'NOTHING_TO_UNDO' });
    assert.deepStrictEqual(games[0], initial, 'the first game was never mutated');
    stats.playthroughs++;
}

describe('fuzz: seeded random playthroughs', () => {
    for (let n = 3; n <= 20; n++) {
        it(`${n} players: every option, ${REPS} playthroughs each`, () => {
            for (const defense of [true, false]) {
                for (const godfather of [false, true]) {
                    for (const [m, mode] of MODES.entries()) {
                        for (let rep = 0; rep < REPS; rep++) {
                            const seed = 1000003 * n + 10007 * (godfather ? 1 : 0) + 101 * m + 31 * (defense ? 1 : 0) + rep + 1;
                            if (godfather && n < 6) {
                                assert.deepEqual(createGame({ names: namesFor(n), rules: { godfather, doctorSelfSave: mode, defense }, random: seeded(seed) }), { ok: false, error: 'GODFATHER_NOT_ALLOWED' });
                                continue;
                            }
                            playthrough(n, godfather, mode, defense, seed);
                        }
                    }
                }
            }
        });
    }

    it('ran at least 300 playthroughs, and they really reached every kind of event', () => {
        // (3 sizes x 3 modes + 15 sizes x 2 x 3 modes) x 2 values of `defense`, 3 each
        assert.equal(stats.playthroughs, (9 + 90) * 2 * REPS);
        assert.ok(stats.playthroughs >= 300, `${stats.playthroughs} playthroughs`);
        assert.ok(stats.actions > 8000, `${stats.actions} actions`);
        assert.ok(stats.illegal > 1000, `${stats.illegal} illegal actions refused`);
        for (const code of ['INVALID_ACTION', 'WRONG_PHASE', 'WRONG_STEP', 'STEP_ALREADY_DONE', 'UNKNOWN_PLAYER', 'TARGET_DEAD', 'TARGET_IS_MAFIA', 'NIGHT_NOT_READY', 'SELF_SAVE_NOT_ALLOWED', 'CANNOT_CHECK_SELF', 'INVALID_TALLY', 'GAME_ENDED']) {
            assert.ok((stats.refusedByCode[code] ?? 0) > 0, `${code} was never provoked`);
        }
        assert.ok(stats.saves > 40, `${stats.saves} saved nights`);
        assert.ok(stats.selfSaves > 40, `${stats.selfSaves} self-saves`);
        assert.ok(stats.skippedSteps > 40, `${stats.skippedSteps} skipped steps`);
        assert.ok(stats.noQuorum > 40, `${stats.noQuorum} votes where nobody reached the quorum`);
        assert.ok(stats.defenses > 100, `${stats.defenses} defenses`);
        assert.ok(stats.severalDefenders > 30, `${stats.severalDefenders} defenses with several defenders`);
        assert.ok(stats.tieAtTopWithoutDefense > 5, `${stats.tieAtTopWithoutDefense} ties at the top with the defense off`);
        assert.ok(stats.eliminatedFirst > 40, `${stats.eliminatedFirst} eliminations by the first vote (defense off)`);
        assert.ok(stats.eliminatedSecond > 100, `${stats.eliminatedSecond} eliminations by the second vote`);
        assert.ok(stats.tieAfterDefense > 20, `${stats.tieAfterDefense} second votes tied at the top`);
        assert.ok(stats.belowQuorumAfterDefense > 20, `${stats.belowQuorumAfterDefense} second votes below the quorum`);
        assert.ok(stats.mafiaWins > 60 && stats.townWins > 60, `${stats.mafiaWins} mafia wins, ${stats.townWins} town wins`);
        assert.ok(stats.nightEnds > 20 && stats.voteEnds > 20, `${stats.nightEnds} games ended in the night, ${stats.voteEnds} after a vote`);
    });
});
