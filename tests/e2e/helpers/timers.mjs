/**
 * Plumbing for the browser tests of the moderator timers (timers-day, timers-defense, timers-off).
 *
 * The clock of these tests is Playwright's fake clock, PAUSED once the screen is up (`holdClock`): the page's time moves
 * only when the test says so (`page.clock.runFor`), so "5 seconds" is exactly five ticks of the timer and nothing waits.
 * With the clock paused a test presses buttons through the page (`press`), not through Playwright's click, which waits
 * for animation frames that a paused clock never delivers. What the page shows is read back with `readTimer`.
 */
import { SAVE_KEY, digits, say } from './game.mjs';

/** The page's clock stands still from here: it moves only when told. */
export const holdClock = (page) => page.clock.pauseAt(Date.now() + 60_000);

/** Press a control the way a finger does (the page's own `click`), without Playwright's waiting. */
export const press = (page, selector) =>
    page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) throw new Error(`nothing to press: ${s}`);
        el.click();
    }, selector);

export const TOGGLE = '#btn-timer-toggle';
export const NEXT = '#btn-timer-next';
export const RESTART = '#btn-timer-restart';

/** `MM:SS` written with the digits of `lang`. */
export const clockIn = (lang, text) => digits(text, lang);

/** Strip the invisible isolation marks a name is wrapped in inside a sentence. */
export const plain = (value) => value.replace(/[\u2068\u2069]/g, '');

/** What the timer panel shows now, or null when there is none. */
export const readTimer = (page) =>
    page.evaluate(() => {
        const panel = document.getElementById('timer-panel');
        if (!panel) return null;
        const text = (id) => document.getElementById(id).textContent;
        const toggle = document.getElementById('btn-timer-toggle');
        return {
            name: text('timer-name'),
            count: text('timer-count'),
            clock: text('timer-clock'),
            status: text('timer-status'),
            debt: text('timer-debt'),
            overtime: panel.dataset.overtime ?? null,
            live: text('timer-live'),
            toggle: toggle.textContent,
            next: document.getElementById('btn-timer-next').textContent,
            restart: document.getElementById('btn-timer-restart').textContent,
            state: panel.dataset.state,
            classes: panel.className,
            available: [toggle, document.getElementById('btn-timer-next'), document.getElementById('btn-timer-restart')].map((b) => b.getAttribute('aria-disabled') !== 'true')
        };
    });

/** True while the runner holds its one interval (read from the very module the app loaded). */
export const intervalArmed = (page) => page.evaluate(async () => (await import('/js/app/timerRunner.js')).isActive());

/** How many timer panels are in the page, and how many elements are in the two slots they live in. */
export const panelsInPage = (page) =>
    page.evaluate(() => ({
        panels: document.querySelectorAll('.timer-panel, #timer-panel').length,
        slotChildren: [...document.querySelectorAll('.timer-slot')].reduce((sum, slot) => sum + slot.children.length, 0)
    }));

/** The saved record of the game (`{ version, state }`), or null. */
export const savedTimer = async (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.state ?? null, SAVE_KEY);

/** The names of the defenders as the defense list shows them, in order, and which one is marked. */
export const defenseList = (page) =>
    page.evaluate(() => [...document.querySelectorAll('#defense-list li')].map((li) => ({ id: li.dataset.id, name: li.querySelector('.defender-name').textContent, speaking: li.classList.contains('is-speaking'), current: li.getAttribute('aria-current') })));

export { say, digits };
