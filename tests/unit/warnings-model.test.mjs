/**
 * The pure logic of the per-player warnings (js/ui/warningsModel.js), without a page: give a warning, take one back,
 * the limits 0..max, the restore of a saved record and the pruning of what does not belong to the game.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RULES } from '../../js/core/config.js';
import {
    WARNING_SIGN,
    canGive,
    canTake,
    clampCount,
    countOf,
    giveWarning,
    isLivingPlayer,
    restoreWarnings,
    restoreWarningsSetting,
    signsOf,
    takeWarning
} from '../../js/ui/warningsModel.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MAX = RULES.warnings.max;

describe('the limit', () => {
    it('is 3 warnings for one player, in core/config.js', () => {
        assert.equal(MAX, 3);
    });
});

describe('giveWarning', () => {
    it('adds one at a time from nothing up to the maximum, and stores only the non-zero entries', () => {
        let warnings = {};
        const seen = [];
        for (let i = 0; i < MAX; i++) {
            warnings = giveWarning(warnings, 'p2');
            seen.push(countOf(warnings, 'p2'));
        }
        assert.deepEqual(seen, [1, 2, 3]);
        assert.deepEqual(warnings, { p2: 3 });
    });

    it('ignores a further add at the maximum: the very same object comes back and nothing is stored above 3', () => {
        const full = { p2: MAX, p5: 1 };
        const after = giveWarning(full, 'p2');
        assert.equal(after, full, 'a no-op returns what it was given');
        assert.deepEqual(after, { p2: 3, p5: 1 });
        assert.equal(canGive(full, 'p2'), false);
        assert.equal(canGive(full, 'p5'), true);
    });

    it('keeps the other players as they are and never changes the object it was given', () => {
        const before = Object.freeze({ p1: 1, p3: 2 });
        const after = giveWarning(before, 'p3');
        assert.deepEqual(after, { p1: 1, p3: 3 });
        assert.deepEqual(before, { p1: 1, p3: 2 });
        assert.notEqual(after, before);
    });

    it('ignores an id that is not a non-empty string', () => {
        const warnings = { p1: 1 };
        for (const id of [undefined, null, 5, {}, [], '', true]) assert.equal(giveWarning(warnings, id), warnings, String(id));
    });
});

describe('takeWarning', () => {
    it('takes one back at a time, and the entry is GONE at 0 (never stored as 0)', () => {
        let warnings = { p2: 3, p4: 1 };
        warnings = takeWarning(warnings, 'p2');
        assert.deepEqual(warnings, { p2: 2, p4: 1 });
        warnings = takeWarning(warnings, 'p2');
        warnings = takeWarning(warnings, 'p2');
        assert.deepEqual(warnings, { p4: 1 });
        assert.equal(Object.hasOwn(warnings, 'p2'), false, 'no p2: 0 entry');
        assert.equal(countOf(warnings, 'p2'), 0);
    });

    it('ignores a take at 0 (and for a player with no entry): the same object, nothing below 0', () => {
        const warnings = { p4: 1 };
        assert.equal(takeWarning(warnings, 'p2'), warnings);
        assert.equal(takeWarning({}, 'p2').p2, undefined);
        assert.equal(canTake(warnings, 'p2'), false);
        assert.equal(canTake(warnings, 'p4'), true);
        const none = {};
        assert.equal(takeWarning(none, 'p1'), none);
        assert.deepEqual(Object.keys(takeWarning(takeWarning({ p1: 1 }, 'p1'), 'p1')), [], 'a second take after 0 is ignored');
    });

    it('give and take are inverses inside the limits', () => {
        let warnings = {};
        for (let i = 0; i < 5; i++) warnings = giveWarning(warnings, 'p1');
        for (let i = 0; i < 5; i++) warnings = takeWarning(warnings, 'p1');
        assert.deepEqual(warnings, {});
    });

    it('never changes the object it was given', () => {
        const before = Object.freeze({ p1: 2 });
        assert.deepEqual(takeWarning(before, 'p1'), { p1: 1 });
        assert.deepEqual(before, { p1: 2 });
    });
});

describe('clampCount and countOf', () => {
    it('clampCount brings a whole number into 0..max and turns anything else into 0', () => {
        assert.deepEqual([-5, -1, 0, 1, 2, 3, 4, 99].map(clampCount), [0, 0, 0, 1, 2, 3, 3, 3]);
        for (const value of [1.5, NaN, Infinity, '2', null, undefined, {}, [], true]) assert.equal(clampCount(value), 0, String(value));
    });

    it('countOf reads only a stored count (1..max) of an own entry; everything else is 0', () => {
        assert.equal(countOf({ p1: 2 }, 'p1'), 2);
        assert.equal(countOf({ p1: 2 }, 'p2'), 0);
        for (const value of [0, -1, 4, 1.5, '2', null, true]) assert.equal(countOf({ p1: value }, 'p1'), 0, String(value));
        for (const warnings of [null, undefined, 7, 'x', [2]]) assert.equal(countOf(warnings, 'p1'), 0, String(warnings));
        assert.equal(countOf({}, 'constructor'), 0, 'not an inherited property');
        assert.equal(countOf({ p1: 2 }, undefined), 0);
    });
});

describe('restoreWarnings: what comes back from a saved record', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];

    it('keeps the counts 1..max of the players of the game', () => {
        assert.deepEqual(restoreWarnings({ p1: 1, p3: 2, p6: 3 }, ids), { p1: 1, p3: 2, p6: 3 });
    });

    it('drops an id that is not a player of the game (a player of another game, or a made-up one)', () => {
        assert.deepEqual(restoreWarnings({ p1: 2, p9: 1, p10: 3, ghost: 2 }, ids), { p1: 2 });
        assert.deepEqual(restoreWarnings({ p1: 2, p9: 1 }, ['p9']), { p9: 1 }, 'the ids are the game\'s, not a fixed list');
    });

    it('drops every count that is not a whole number from 1 to the maximum, instead of bringing it into range', () => {
        const raw = { p1: 0, p2: -1, p3: 4, p4: 1.5, p5: '2', p6: null };
        assert.deepEqual(restoreWarnings(raw, ids), {});
        assert.deepEqual(restoreWarnings({ p1: 3, p2: 4 }, ids), { p1: 3 });
    });

    it('is {} for anything that is not an object, and for ids that are not a list', () => {
        for (const raw of [null, undefined, 7, 'x', true, [2, 3]]) assert.deepEqual(restoreWarnings(raw, ids), {}, String(raw));
        assert.deepEqual(restoreWarnings({ p1: 1 }, undefined), {});
        assert.deepEqual(restoreWarnings({ p1: 1 }, null), {});
    });

    it('reads only the ids of the game: a JSON `__proto__` or `constructor` entry is never taken, and the prototype stays', () => {
        const raw = JSON.parse('{"__proto__": 2, "constructor": 1, "p1": 1}');
        assert.deepEqual(restoreWarnings(raw, ids), { p1: 1 });
        const odd = restoreWarnings(raw, ['__proto__']);
        assert.equal(Object.getPrototypeOf(odd), Object.prototype);
        assert.deepEqual(Object.keys(odd), []);
    });

    it('returns a fresh object each time and never the one it was given', () => {
        const raw = { p1: 1 };
        const restored = restoreWarnings(raw, ids);
        assert.notEqual(restored, raw);
        assert.deepEqual(raw, { p1: 1 });
    });
});

describe('restoreWarningsSetting', () => {
    it('keeps a boolean as it was and gives the fallback for anything else', () => {
        assert.equal(restoreWarningsSetting(true, false), true);
        assert.equal(restoreWarningsSetting(false, true), false);
        for (const value of [undefined, null, 'true', 'false', 0, 1, {}, []]) {
            assert.equal(restoreWarningsSetting(value, true), true, String(value));
            assert.equal(restoreWarningsSetting(value, false), false, String(value));
        }
    });
});

describe('signsOf', () => {
    it('is the warning sign (U+26A0 and the variation selector U+FE0F) once per warning, nothing for 0', () => {
        assert.equal(WARNING_SIGN, '\u26A0\uFE0F');
        assert.equal(signsOf(0), '');
        assert.equal(signsOf(1), '\u26A0\uFE0F');
        assert.equal(signsOf(3), '\u26A0\uFE0F\u26A0\uFE0F\u26A0\uFE0F');
        assert.equal(signsOf(9), signsOf(MAX), 'never more than the maximum');
        assert.equal(signsOf(-2), '');
    });
});

describe('isLivingPlayer', () => {
    const state = { players: [{ id: 'p1', alive: true }, { id: 'p2', alive: false }] };

    it('is true only for a player of the game who is alive', () => {
        assert.equal(isLivingPlayer(state, 'p1'), true);
        assert.equal(isLivingPlayer(state, 'p2'), false, 'dead');
        assert.equal(isLivingPlayer(state, 'p3'), false, 'not a player');
        for (const id of [undefined, null, 1, {}]) assert.equal(isLivingPlayer(state, id), false, String(id));
        for (const bad of [null, undefined, {}, { players: 'x' }]) assert.equal(isLivingPlayer(bad, 'p1'), false);
    });
});

describe('the model is pure', () => {
    const source = readFileSync(`${ROOT}js/ui/warningsModel.js`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

    it('touches no page, storage, clock or random source (a source scan)', () => {
        for (const word of ['document', 'window', 'localStorage', 'sessionStorage', 'Date', 'Math.random', 'setTimeout', 'setInterval', 'dispatch']) {
            assert.equal(source.includes(word), false, word);
        }
    });

    it('imports only the limits of core/config.js', () => {
        const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
        assert.deepEqual(imports, ['../core/config.js']);
    });
});
