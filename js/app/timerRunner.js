/**
 * The runner of the moderator timers: the ONE place that owns an interval.
 *
 * The timer record lives in `gameState.timer` (ui/timerModel.js, pure). This module keeps it in step with the game and
 * counts it down:
 *
 *   - `syncTimer()` runs after every state change (js/app/wire.js puts it in front of the renderer). It makes the
 *     record match the screen: a fresh one for a new day or for the defense, the same one for the same segment, none
 *     while timers are off or outside a game; then it arms or disarms the interval.
 *   - The interval (1000 ms) exists ONLY while a record is running on a screen that has a timer and the page is
 *     visible. Paused, finished, another screen, timers off, page hidden: no interval. Each tick is one
 *     `remaining -= 1` of the record (never a clock reading), then a light redraw of the panel and a save. On the day
 *     with overtime debt on the countdown goes on below 0 (the record never finishes); the one announcement is made
 *     when it reaches 0.
 *   - While a timer runs the screen's wake lock is requested (platform/wakeLock.js), so the phone does not sleep under it.
 *   - `pauseTimer()` stops a running timer; the page calls it when it goes out of sight, and it stays stopped when the
 *     page returns.
 *
 * Nothing here touches the game: running out of time only stops the countdown.
 */

import { GAME_PHASES } from '../core/config.js';
import { gameState } from '../core/state.js';
import { persist } from '../core/storage.js';
import { getState } from '../game/engine.js';
import { requestWakeLock } from '../platform/wakeLock.js';
import { MAX_OVERTIME, pause, syncSegment, tick, timerPlan } from '../ui/timerModel.js';
import { announceTimeUp, refreshTimerPanel } from '../ui/timerPanel.js';

const TICK_MS = 1000;

let handle = null;

/** True while the interval is armed. */
export function isActive() {
    return handle !== null;
}

/** Disarm the interval, if any. */
export function stopRunner() {
    if (handle !== null) clearInterval(handle);
    handle = null;
}

/** True when a counting timer should be ticking right now. */
function shouldRun() {
    const record = gameState.timer;
    if (!record || !record.running || record.allDone || record.finished || record.remaining <= -MAX_OVERTIME) return false;
    if (gameState.settings.timers.enabled !== true || !gameState.game) return false;
    if (!record.key.startsWith(`${gameState.phase}:`)) return false;
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

function onTick() {
    if (!shouldRun()) {
        reconcile();
        return;
    }
    const before = gameState.timer;
    const after = tick(before, gameState.settings.timers);
    gameState.timer = after;
    if (!after.running) stopRunner();
    refreshTimerPanel();
    // The one polite announcement: the second the time runs out (0 left), with or without overtime after it.
    if (before.remaining > 0 && after.remaining <= 0) announceTimeUp();
    persist();
}

/** Arm the interval when a timer should be counting and none is armed; disarm it when nothing should be. */
function reconcile() {
    if (shouldRun()) {
        if (handle === null) {
            handle = setInterval(onTick, TICK_MS);
            requestWakeLock();
        }
    } else {
        stopRunner();
    }
}

/**
 * Bring `gameState.timer` in step with the game and the interval in step with the record. Idempotent: call it after
 * any change. Outside a game (welcome, setup, the reveal) there is no timer.
 */
export function syncTimer() {
    const inGame = Boolean(gameState.game) && GAME_PHASES.includes(gameState.phase);
    if (!inGame) {
        gameState.timer = null;
    } else {
        const state = getState(gameState.game);
        gameState.timer = syncSegment(gameState.timer, state ? timerPlan(state) : null, gameState.settings.timers, gameState.debts);
    }
    reconcile();
}

/** Stop a running timer and keep the stop (the page went out of sight). A timer that is not running is left alone. */
export function pauseTimer() {
    const record = gameState.timer;
    if (record && record.running) {
        gameState.timer = pause(record);
        refreshTimerPanel();
        persist();
    }
    stopRunner();
}
