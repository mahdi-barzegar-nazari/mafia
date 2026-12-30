import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { DEFAULT_PLAYERS_COUNT, DEFAULT_TIMERS, DEFAULT_WARNINGS_ENABLED, INFO_KEYS, RULES, THEME_COLORS, VALID_PHASES } from '../../js/core/config.js';
import { en } from '../../js/i18n/en.js';
import { fa } from '../../js/i18n/fa.js';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('RULES', () => {
    it('allows 3 to 20 players, 15 to 300 seconds for each of the two timers, and 3 warnings for one player', () => {
        assert.deepEqual(RULES, { players: { min: 3, max: 20 }, speakSeconds: { min: 15, max: 300 }, defenseSeconds: { min: 15, max: 300 }, warnings: { max: 3 } });
    });
    it('has whole-number limits with min below max (the warnings have only a maximum, at least 1)', () => {
        for (const [name, range] of Object.entries(RULES)) {
            if (name === 'warnings') {
                assert.ok(Number.isInteger(range.max) && range.max >= 1, name);
                continue;
            }
            assert.ok(Number.isInteger(range.min) && Number.isInteger(range.max), name);
            assert.ok(range.min < range.max, name);
        }
    });
});

describe('DEFAULT_PLAYERS_COUNT', () => {
    it('is a legal players count', () => {
        assert.ok(Number.isInteger(DEFAULT_PLAYERS_COUNT));
        assert.ok(DEFAULT_PLAYERS_COUNT >= RULES.players.min && DEFAULT_PLAYERS_COUNT <= RULES.players.max);
    });
});

describe('DEFAULT_TIMERS and DEFAULT_WARNINGS_ENABLED', () => {
    it('timers are on by default, a minute each, and overtime debt is OFF until it is switched on', () => {
        assert.deepEqual(DEFAULT_TIMERS, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false });
        assert.equal(DEFAULT_TIMERS.enabled, true);
        assert.equal(DEFAULT_TIMERS.debt, false);
        assert.ok(Object.isFrozen(DEFAULT_TIMERS));
    });
    it('warnings are on by default', () => {
        assert.equal(DEFAULT_WARNINGS_ENABLED, true);
    });
});

describe('INFO_KEYS', () => {
    it('are the seven options of the form, frozen, and each has a title and a text in both languages', () => {
        assert.deepEqual([...INFO_KEYS], ['doctorSelfSave', 'godfather', 'revealRoleOnDeath', 'defense', 'timers', 'debt', 'warnings']);
        assert.ok(Object.isFrozen(INFO_KEYS));
        for (const [lang, catalog] of [['fa', fa], ['en', en]]) {
            for (const key of INFO_KEYS) {
                for (const part of ['title', 'text']) assert.equal(typeof catalog[`info.${key}.${part}`], 'string', `${lang}: info.${key}.${part}`);
            }
        }
    });
});

describe('configuration stays in sync with index.html', () => {
    it('every game phase has a matching screen, and vice versa', () => {
        const screens = [...html.matchAll(/<section id="screen-([a-z]+)"/g)].map((m) => m[1]).sort();
        assert.deepEqual(screens, [...VALID_PHASES].sort());
    });
    it('the phases known are the welcome screen, the setup form, the reveal screen and the seven phases of the engine, nothing else', () => {
        assert.deepEqual([...VALID_PHASES], ['welcome', 'setup', 'reveal', 'night', 'morning', 'day', 'defense', 'revote', 'dusk', 'ended']);
    });
    it('the players-count field starts with the default count', () => {
        assert.match(html, new RegExp(`<input[^>]*id="setup-players-count"[^>]*value="${DEFAULT_PLAYERS_COUNT}"`));
    });
    it('every theme in the selector has colors, and vice versa', () => {
        const select = html.match(/<select id="theme-selector"[\s\S]*?<\/select>/)[0];
        const options = [...select.matchAll(/<option value="([a-z]+)"/g)].map((m) => m[1]).sort();
        assert.deepEqual(options, Object.keys(THEME_COLORS).sort());
    });
    it('theme colors are valid hex values', () => {
        for (const [theme, color] of Object.entries(THEME_COLORS)) {
            assert.match(String(color), /^#[0-9a-f]{6}$/i, theme);
        }
    });
});
