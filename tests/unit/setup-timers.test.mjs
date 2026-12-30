/**
 * The timers part of the setup form (ui/setup.js): a switch (on by default) and, while it is on, two seconds fields
 * (speaking time per player, defense time) with the limits 15 to 300 from `RULES`, and the overtime-debt switch (on by
 * default, with its own (i) help button, made and removed together with the two fields). A field is judged like the
 * players-count field: Latin, Persian and Arabic-Indic digits are read, a bad value is pointed out (a toast, the field
 * is marked and focused) and is never clamped into range for the person, and a bad value stops the deal. With the
 * switch off the fields are not in the page and the settings carry `enabled: false`.
 */
import assert from 'node:assert/strict';
import { after, afterEach, describe, it } from 'node:test';
import { DEFAULT_TIMERS, RULES } from '../../js/core/config.js';
import { gameState } from '../../js/core/state.js';
import { FakeElement, installFakeEnv } from './helpers/fakeEnv.mjs';
import { useGameHarness } from './helpers/harness.mjs';

const env = installFakeEnv();
// The fields are made by the code under test, so the fake page has to find them by id like a browser does.
const findChild = (container, id) => {
    for (const child of container.children) {
        if (child.id === id) return child;
        const inner = findChild(child, id);
        if (inner) return inner;
    }
    return null;
};
const getById = document.getElementById;
document.getElementById = (id) => getById(id) || findChild(env.el('setup-names'), id) || findChild(env.el('setup-timer-fields'), id);
const form = await import('../../js/ui/setup.js');
const { DEFAULT_LANG, setLang } = await import('../../js/i18n/index.js');

const recorded = useGameHarness(env, {
    setup: () => {
        env.el('toast-container');
        env.el('setup-players-count').value = '8';
        env.el('players-limit-hint');
        env.el('names-limit-hint');
        env.el('godfather-hint');
        env.el('setup-names');
        env.el('setup-doctor-save').value = 'once';
        env.el('setup-godfather').checked = false;
        env.el('setup-reveal-death').checked = true;
        env.el('setup-defense').checked = true;
        env.el('setup-timers').checked = true;
        env.el('setup-warnings').checked = true;
        env.el('setup-timer-fields');
        form.resetSetupForm();
        form.updateSetupLimitHints();
    }
});
after(() => env.uninstall());
afterEach(() => setLang(DEFAULT_LANG));

const box = () => env.el('setup-timers');
const speak = () => document.getElementById('setup-timer-speak');
const defense = () => document.getElementById('setup-timer-defense');
/** Everything the Timers switch brings: the two seconds fields and the overtime-debt switch. */
const rows = () => env.el('setup-timer-fields').children;
/** The two seconds fields. */
const fields = () => rows().filter((row) => row.dataset.timerField !== 'debt');
/** The overtime-debt row of the form, or null; and its parts. */
const debtRow = () => rows().find((row) => row.dataset.timerField === 'debt') ?? null;
const debtBox = () => document.getElementById('setup-debt');
const flipDebt = (on) => {
    debtBox().checked = on;
    form.applyDebtSwitchChange();
};
const toasts = () => env.toasts();
const flip = (on) => {
    box().checked = on;
    form.applyTimersSwitchChange();
};
/** Type `text` into a field and say the person is done with it (the `change` event). */
const typeInto = (kind, text) => {
    const field = kind === 'speak' ? speak() : defense();
    field.value = text;
    return form.applyTimerSecondsChange(kind);
};

describe('the defaults', () => {
    it('timers are ON, a minute of speaking and a minute of defense, overtime debt OFF (opt-in)', () => {
        assert.deepEqual(DEFAULT_TIMERS, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false });
        assert.deepEqual(gameState.settings.timers, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false });
        assert.equal(box().checked, true);
    });

    it('both fields are in the page, with 60, a label, and a hint that states the limits', () => {
        assert.equal(fields().length, 2);
        assert.equal(speak().value, '60');
        assert.equal(defense().value, '60');
        assert.equal(speak().getAttribute('inputmode'), 'numeric');
        assert.equal(speak().getAttribute('autocomplete'), 'off');
        assert.equal(speak().type, 'text');
        const [label, input, hint] = fields()[0].children;
        assert.equal(label.getAttribute('for'), 'setup-timer-speak');
        assert.equal(label.textContent, 'زمان صحبت هر بازیکن (ثانیه):');
        assert.equal(input, speak());
        assert.equal(speak().getAttribute('aria-describedby'), hint.id);
        assert.equal(hint.textContent, 'بین ۱۵ تا ۳۰۰ ثانیه');
        assert.equal(fields()[1].children[0].textContent, 'زمان دفاع (ثانیه):');
    });

    it('the limits are 15 to 300 for both, and come from RULES', () => {
        assert.deepEqual(RULES.speakSeconds, { min: 15, max: 300 });
        assert.deepEqual(RULES.defenseSeconds, { min: 15, max: 300 });
    });

    it('the labels and hints follow the language', () => {
        setLang('en');
        form.updateSetupLimitHints();
        assert.equal(fields()[0].children[0].textContent, 'Speaking time per player (seconds):');
        assert.equal(fields()[0].children[2].textContent, '15 to 300 seconds');
        assert.equal(fields()[1].children[0].textContent, 'Defense time (seconds):');
        assert.equal(fields()[1].children[2].textContent, '15 to 300 seconds');
    });

    it('each field listens for `change` only, and asks for its own check', () => {
        for (const [kind, field] of [['speak', speak()], ['defense', defense()]]) {
            assert.deepEqual(Object.keys(field.listeners), ['change']);
            recorded.actions.length = 0;
            field.listeners.change[0]();
            assert.deepEqual(recorded.actions, [{ type: 'SET_TIMER_SECONDS', payload: kind }]);
        }
    });
});

describe('reading and judging seconds', () => {
    it('parseSeconds reads Latin, Persian and Arabic-Indic digits, with spaces and invisible marks around', () => {
        for (const [text, seconds] of [['60', 60], ['۹۰', 90], ['٣٠٠', 300], ['۱۵', 15], [' 45 ', 45], ['\u200f۷۵\u200e', 75], ['030', 30]]) assert.equal(form.parseSeconds(text), seconds, JSON.stringify(text));
    });

    it('parseSeconds rejects everything that is not just digits', () => {
        for (const text of ['', ' ', 'abc', '60s', '1.5', '۴٫۵', '-30', '+30', '1e2', '0x20', '1 5', 'NaN', undefined, null, {}]) assert.ok(Number.isNaN(form.parseSeconds(text)), String(text));
    });

    it('isValidSeconds: 15 to 300 for both timers, and nothing outside', () => {
        for (const range of [RULES.speakSeconds, RULES.defenseSeconds]) {
            for (const seconds of [15, 16, 59, 60, 61, 299, 300]) assert.equal(form.isValidSeconds(seconds, range), true, String(seconds));
            for (const seconds of [14, 0, 1, -15, 301, 1000, 60.5, NaN, Infinity, '60', null, undefined]) assert.equal(form.isValidSeconds(seconds, range), false, String(seconds));
        }
    });
});

describe('a field is judged when the person is done with it', () => {
    it('every legal value is saved, written back in plain digits and shows no message', () => {
        for (const [text, seconds] of [['15', 15], ['300', 300], ['۹۰', 90], ['١٢٠', 120], [' 45 ', 45]]) {
            assert.equal(typeInto('speak', text), true, text);
            assert.equal(gameState.settings.timers.speakSeconds, seconds);
            assert.equal(speak().value, String(seconds));
            assert.equal(typeInto('defense', text), true, text);
            assert.equal(gameState.settings.timers.defenseSeconds, seconds);
            assert.equal(defense().value, String(seconds));
        }
        assert.deepEqual(toasts(), []);
    });

    it('14 and 301 are refused, with the limits in the message, and the typed text is left alone (no clamping)', () => {
        for (const kind of ['speak', 'defense']) {
            for (const text of ['14', '301', '0', '-5', '99999']) {
                assert.equal(typeInto(kind, text), false, `${kind} ${text}`);
                assert.equal((kind === 'speak' ? speak() : defense()).value, text, 'what was typed stays');
            }
        }
        assert.equal(gameState.settings.timers.speakSeconds, 60, 'the saved number never changed');
        assert.equal(gameState.settings.timers.defenseSeconds, 60);
        assert.equal(toasts().at(-1), 'زمان دفاع باید بین ۱۵ تا ۳۰۰ ثانیه باشد!');
    });

    it('a bad value is pointed out in the language of the page: a toast, the field marked invalid and focused', () => {
        setLang('en');
        assert.equal(typeInto('speak', '301'), false);
        assert.deepEqual(toasts(), ['Speaking time must be 15 to 300 seconds!']);
        assert.equal(speak().getAttribute('aria-invalid'), 'true');
        assert.equal(FakeElement.lastFocused, speak());
        assert.equal(typeInto('defense', 'abc'), false);
        assert.equal(toasts().at(-1), 'Defense time must be 15 to 300 seconds!');
        assert.equal(defense().getAttribute('aria-invalid'), 'true');
    });

    it('text that is not a whole number is refused too: it is a typo to point out, not a number to guess at', () => {
        for (const text of ['', 'abc', '45s', '1.5', '۴٫۵', '4 5']) {
            assert.equal(typeInto('speak', text), false, JSON.stringify(text));
            assert.equal(gameState.settings.timers.speakSeconds, 60);
        }
    });

    it('an unknown field name checks nothing', () => {
        assert.equal(form.applyTimerSecondsChange('night'), false);
        assert.equal(form.applyTimerSecondsChange(undefined), false);
    });
});

describe('dealing with timers on', () => {
    it('a good form gives a game and the timers are saved in the settings', () => {
        speak().value = '۹۰';
        defense().value = '45';
        const game = form.prepareDeal();
        assert.ok(game, 'a game was dealt');
        assert.deepEqual(gameState.settings.timers, { enabled: true, speakSeconds: 90, defenseSeconds: 45, debt: false });
        assert.equal(speak().value, '90', 'written back in plain digits');
        assert.deepEqual(toasts(), []);
    });

    it('the settings are the engine\'s business never: the game has no trace of the timers', () => {
        speak().value = '120';
        const game = form.prepareDeal();
        assert.ok(!JSON.stringify(game).includes('120'));
        assert.deepEqual(Object.keys(game.setup.rules).sort(), ['defense', 'doctorSelfSave', 'godfather', 'revealRoleOnDeath']);
    });

    it('an invalid speaking time stops the deal: no game, the error text, the field is the one pointed at', () => {
        speak().value = '14';
        assert.equal(form.prepareDeal(), null);
        assert.deepEqual(toasts(), ['زمان صحبت باید بین ۱۵ تا ۳۰۰ ثانیه باشد!']);
        assert.equal(speak().getAttribute('aria-invalid'), 'true');
        assert.equal(gameState.settings.timers.speakSeconds, 60);
    });

    it('an invalid defense time stops the deal too, and 301 is as bad as 14', () => {
        for (const text of ['14', '301']) {
            defense().removeAttribute('aria-invalid');
            defense().value = text;
            assert.equal(form.prepareDeal(), null, text);
            assert.equal(defense().getAttribute('aria-invalid'), 'true');
            assert.equal(toasts().at(-1), 'زمان دفاع باید بین ۱۵ تا ۳۰۰ ثانیه باشد!');
        }
    });

    it('a wrong name is reported first (it is higher in the form), and the timers are not judged until the names are fine', () => {
        env.el('setup-names').children[2].value = '';
        speak().value = '14';
        assert.equal(form.prepareDeal(), null);
        assert.equal(toasts().length, 1);
        assert.equal(toasts()[0], 'نام بازیکن شماره‌ی ۳ را بنویسید!');
        assert.equal(speak().getAttribute('aria-invalid'), null);
    });

    it('the first bad field is the one pointed at when both are wrong', () => {
        speak().value = '1';
        defense().value = '1';
        assert.equal(form.prepareDeal(), null);
        assert.equal(speak().getAttribute('aria-invalid'), 'true');
        assert.equal(defense().getAttribute('aria-invalid'), null);
    });
});

describe('the switch', () => {
    it('OFF removes both fields from the page (they are not hidden: they are gone) and the settings say enabled: false', () => {
        flip(false);
        assert.equal(fields().length, 0);
        assert.equal(rows().length, 0, 'the overtime-debt switch goes with them');
        assert.equal(debtRow(), null);
        assert.equal(debtBox(), null);
        assert.equal(speak(), null);
        assert.equal(defense(), null);
        assert.equal(gameState.settings.timers.enabled, false);
    });

    it('dealing with the switch off gives a game, ignores the seconds, and carries enabled: false', () => {
        flip(false);
        const game = form.prepareDeal();
        assert.ok(game);
        assert.deepEqual(gameState.settings.timers, { enabled: false, speakSeconds: 60, defenseSeconds: 60, debt: false });
        assert.deepEqual(toasts(), []);
    });

    it('a bad value typed before switching off does not stop a deal without timers, and the saved numbers stay legal', () => {
        speak().value = '5';
        flip(false);
        assert.ok(form.prepareDeal());
        assert.equal(gameState.settings.timers.speakSeconds, 60);
    });

    it('ON again brings both fields back with the last legal numbers', () => {
        typeInto('speak', '90');
        typeInto('defense', '45');
        flip(false);
        flip(true);
        assert.equal(fields().length, 2);
        assert.equal(rows().length, 3);
        assert.equal(speak().value, '90');
        assert.equal(defense().value, '45');
        assert.equal(gameState.settings.timers.enabled, true);
    });

    it('turning it on again does not make a second pair of fields', () => {
        flip(true);
        flip(true);
        assert.equal(fields().length, 2);
        assert.equal(rows().length, 3, 'and not a second overtime-debt switch either');
    });

    it('the form goes back to its defaults for a new game: on, 60 and 60, overtime debt off', () => {
        typeInto('speak', '200');
        flip(false);
        form.resetSetupForm();
        assert.equal(box().checked, true);
        assert.deepEqual(gameState.settings.timers, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false });
        assert.equal(fields().length, 2);
        assert.equal(speak().value, '60');
    });
});

describe('the overtime-debt switch', () => {
    it('is OFF by default (opt-in), in the page right after the two seconds fields, and holds a name a screen reader can read', () => {
        assert.equal(rows().length, 3);
        assert.equal(rows()[2], debtRow(), 'it comes after the speaking and defense fields');
        const box = debtBox();
        assert.equal(box.type, 'checkbox');
        assert.equal(box.checked, false);
        const [wrap, switchLabel] = debtRow().children;
        const [label, info] = wrap.children;
        assert.equal(label.id, 'lbl-debt');
        assert.equal(label.textContent, 'بدهی اضافه\u200cوقت');
        assert.equal(box.getAttribute('aria-labelledby'), 'lbl-debt');
        assert.equal(switchLabel.className, 'switch');
        assert.equal(debtRow().className, 'toggle-item');
        assert.equal(info.id, 'btn-info-debt');
        assert.equal(info.className, 'info-btn');
        assert.equal(info.dataset.info, 'debt');
        assert.equal(info.getAttribute('aria-haspopup'), 'dialog');
        assert.equal(info.getAttribute('aria-labelledby'), 'lbl-debt btn-info-debt');
        assert.equal(info.getAttribute('aria-label'), 'راهنمای این گزینه');
    });

    it('its (i) button opens the help text of `debt`, in the language of the page', async () => {
        const { fa } = await import('../../js/i18n/fa.js');
        const { en } = await import('../../js/i18n/en.js');
        const info = debtRow().children[0].children[1];
        env.el('info-modal-title');
        env.el('info-modal-desc');
        recorded.actions.length = 0;
        info.onclick();
        assert.equal(env.el('info-modal-title').textContent, fa['info.debt.title']);
        assert.equal(env.el('info-modal-desc').textContent, fa['info.debt.text']);
        assert.deepEqual(recorded.actions, [{ type: 'OPEN_MODAL', payload: 'info-modal' }]);
        setLang('en');
        info.onclick();
        assert.equal(env.el('info-modal-title').textContent, en['info.debt.title']);
    });

    it('listens for `change` only and asks for its own action', () => {
        assert.deepEqual(Object.keys(debtBox().listeners), ['change']);
        recorded.actions.length = 0;
        debtBox().listeners.change[0]();
        assert.deepEqual(recorded.actions, [{ type: 'SET_TIMER_DEBT' }]);
    });

    it('flipping it is saved in the timers settings, and only that setting changes', () => {
        flipDebt(true);
        assert.deepEqual(gameState.settings.timers, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: true });
        flipDebt(false);
        assert.equal(gameState.settings.timers.debt, false);
    });

    it('is shown only while Timers is on: off removes it from the page, on makes it again from the saved choice', () => {
        flipDebt(true);
        flip(false);
        assert.equal(debtRow(), null);
        assert.equal(debtBox(), null);
        flip(true);
        assert.ok(debtRow());
        assert.equal(debtBox().checked, true, 'the choice made before is still there');
        flipDebt(false);
        flip(false);
        flip(true);
        assert.equal(debtBox().checked, false);
    });

    it('dealing saves the choice together with the timers', () => {
        assert.ok(form.prepareDeal());
        assert.deepEqual(gameState.settings.timers, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: false }, 'left alone: off');
        flipDebt(true);
        assert.ok(form.prepareDeal());
        assert.deepEqual(gameState.settings.timers, { enabled: true, speakSeconds: 60, defenseSeconds: 60, debt: true }, 'switched on: on');
    });

    it('with Timers off the deal carries `enabled: false` and the debt choice stays as it was saved', () => {
        flipDebt(true);
        flip(false);
        assert.ok(form.prepareDeal());
        assert.deepEqual(gameState.settings.timers, { enabled: false, speakSeconds: 60, defenseSeconds: 60, debt: true });
    });

    it('a bad seconds field stops the deal, and the debt choice is not saved by a refused deal', () => {
        speak().value = '5';
        flipDebt(true);
        gameState.settings.timers.debt = false;
        assert.equal(form.prepareDeal(), null);
        assert.equal(gameState.settings.timers.debt, false);
    });

    it('goes back to off with the rest of the form for a new game', () => {
        flipDebt(true);
        form.resetSetupForm();
        assert.equal(gameState.settings.timers.debt, false);
        assert.equal(debtBox().checked, false);
        assert.equal(rows().length, 3);
    });

    it('its label and the name of its help button follow the language', () => {
        setLang('en');
        form.updateSetupLimitHints();
        const [label, info] = debtRow().children[0].children;
        assert.equal(label.textContent, 'Overtime debt');
        assert.equal(info.getAttribute('aria-label'), 'About this option');
        setLang('fa');
        form.updateSetupLimitHints();
        assert.equal(label.textContent, 'بدهی اضافه\u200cوقت');
    });
});

describe('no code in the text, no Persian in the code', () => {
    it('the labels, hints and errors all come from the catalogs, in both languages', async () => {
        const { fa } = await import('../../js/i18n/fa.js');
        const { en } = await import('../../js/i18n/en.js');
        for (const key of ['setup.timers.label', 'setup.timers.speak.label', 'setup.timers.defense.label', 'setup.limit.seconds', 'setup.error.timerSpeak', 'setup.error.timerDefense', 'info.timers.title', 'info.timers.text', 'setup.debt.label', 'info.debt.title', 'info.debt.text']) {
            assert.equal(typeof fa[key], 'string', `fa ${key}`);
            assert.equal(typeof en[key], 'string', `en ${key}`);
        }
    });
});
