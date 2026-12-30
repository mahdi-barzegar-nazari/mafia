/**
 * DOM event bindings. Every user action becomes a dispatch() call.
 */

import { dispatch, showInfoModal } from '../core/dispatch.js';
import { session } from '../core/state.js';
import { persist } from '../core/storage.js';
import { requestWakeLock } from '../platform/wakeLock.js';

/** Attach every listener. Call once at start-up. */
export function bindEvents() {
    document.addEventListener('visibilitychange', async () => {
        if (document.visibilityState === 'visible') {
            await requestWakeLock();
        } else {
            // Out of sight: whatever a role card, the players panel or the moderator notes show goes away before the phone is seen again.
            dispatch({type: 'HIDE_SECRETS'});
        }
    });

    document.querySelectorAll('.lang-btn').forEach(btn => {
        btn.onclick = () => dispatch({type: 'SET_LANG', payload: btn.dataset.lang});
    });

    document.getElementById('theme-selector').onchange = (e) => dispatch({type: 'CHANGE_THEME', payload: e.target.value});

    document.getElementById('btn-nav-setup').onclick = () => dispatch({type: 'NAVIGATE', payload: 'setup'});

    document.getElementById('btn-resume-game').onclick = () => dispatch({type: 'RESUME_GAME'});

    document.getElementById('btn-back-welcome-2').onclick = () => dispatch({type: 'NAVIGATE', payload: 'welcome'});

    // `change` fires when the field loses focus or Enter is pressed: the moment the person is done typing.
    document.getElementById('setup-players-count').addEventListener('change', () => dispatch({type: 'SET_PLAYERS_COUNT'}));

    // The Timers switch shows or removes the two seconds fields (those fields bind their own `change` when they are made).
    document.getElementById('setup-timers').addEventListener('change', () => dispatch({type: 'SET_TIMERS_ENABLED'}));

    // The warnings switch only keeps the choice of the form (the warning buttons are made by the game screens).
    document.getElementById('setup-warnings').addEventListener('change', () => dispatch({ type: 'SET_WARNINGS_ENABLED' }));

    document.getElementById('btn-deal').onclick = () => dispatch({type: 'DEAL_GAME'});

    // The (i) buttons of the setup options open the help modal with their own text (`data-info` is an INFO_KEYS entry).
    document.querySelectorAll('.info-btn').forEach(btn => {
        btn.onclick = () => showInfoModal(btn.dataset.info);
    });
    document.getElementById('btn-info-modal-close').onclick = () => dispatch({type: 'CLOSE_MODAL', payload: 'info-modal'});

    document.getElementById('btn-reveal-show').onclick = () => dispatch({type: 'REVEAL_SHOW'});
    document.getElementById('btn-reveal-hide').onclick = () => dispatch({type: 'REVEAL_HIDE'});
    document.getElementById('btn-reveal-back').onclick = () => dispatch({type: 'CONFIRM_LEAVE_REVEAL'});

    // The game screens (night to ended): each button only dispatches; the rules and the guards are in app/actions.js.
    document.getElementById('btn-night-confirm').onclick = () => dispatch({type: 'NIGHT_CONFIRM'});
    document.getElementById('btn-night-end').onclick = () => dispatch({type: 'NIGHT_END'});
    document.getElementById('btn-morning-notes').onclick = () => dispatch({type: 'TOGGLE_NOTES'});
    document.getElementById('btn-morning-continue').onclick = () => dispatch({type: 'CONTINUE_GAME'});
    document.getElementById('btn-vote-close').onclick = () => dispatch({type: 'VOTE_CLOSE'});
    document.getElementById('btn-defense-continue').onclick = () => dispatch({type: 'CONTINUE_GAME'});
    document.getElementById('btn-revote-close').onclick = () => dispatch({type: 'VOTE_CLOSE'});
    document.getElementById('btn-dusk-continue').onclick = () => dispatch({type: 'CONTINUE_GAME'});
    document.getElementById('btn-ended-new-game').onclick = () => dispatch({type: 'NEW_GAME_NOW'});

    // The shared chrome below every game screen.
    document.getElementById('btn-roles-toggle').onclick = () => dispatch({type: 'TOGGLE_ROLES'});
    document.getElementById('btn-undo').onclick = () => dispatch({type: 'UNDO_GAME'});
    document.getElementById('btn-new-game').onclick = () => dispatch({type: 'CONFIRM_NEW_GAME'});

    document.getElementById('btn-confirm-yes').onclick = () => {
        const cb = session.pendingConfirmAction;
        session.pendingConfirmAction = null;
        dispatch({type: 'CLOSE_MODAL', payload: 'confirm-modal'});
        if (cb) cb();
    };

    document.getElementById('btn-confirm-no').onclick = () => {
        session.pendingConfirmAction = null;
        dispatch({type: 'CLOSE_MODAL', payload: 'confirm-modal'});
    };

    window.addEventListener('pagehide', () => {
        dispatch({type: 'HIDE_SECRETS'});
        persist();
    });
}
