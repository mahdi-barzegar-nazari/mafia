/**
 * The warning marker on the moderator screens: the warning signs, one per warning, with an accessible text ("2 warnings").
 * It is a small `span.warn-marker` that sits LAST in the element of the player's name row (CSS puts it next to the name),
 * so the elements that were there before keep their place. It shows a count and nothing else: never a role, never a secret.
 *
 * With the setting off (`gameState.settings.warnings` is not `true`) there is no marker and no control anywhere in the
 * page: every screen asks `warningsEnabled()` and `syncMarker` removes a marker it finds.
 */

import { gameState } from '../core/state.js';
import { tn } from '../i18n/index.js';
import { signsOf } from './warningsModel.js';

/** True when the warnings of this game are on (the setup switch the game was dealt with). */
export function warningsEnabled() {
    return gameState.settings.warnings === true;
}

/** The text a screen reader says for a count: "1 warning", "2 warnings" (plural form and digits of the language). */
export function warningLabel(count) {
    return tn('warnings.count', count);
}

const isMarker = (el) => el.classList.contains('warn-marker');

/** Write `count` (1 or more) into a marker: the signs, the accessible text and the count for the code that reads it. */
function paintMarker(marker, count) {
    marker.textContent = signsOf(count);
    marker.setAttribute('aria-label', warningLabel(count));
    marker.dataset.count = String(count);
}

function createMarker(count) {
    const marker = document.createElement('span');
    marker.className = 'warn-marker';
    // The signs are a picture with a text of its own, not letters to be read one by one.
    marker.setAttribute('role', 'img');
    paintMarker(marker, count);
    return marker;
}

/**
 * Make `parent` hold the marker for `count`: made when it is missing, updated in place when it is there (so a screen
 * that redraws does not replace it), and taken out for a count of 0 or with `enabled` false. Returns the marker or null.
 */
export function syncMarker(parent, count, enabled = warningsEnabled()) {
    const existing = Array.from(parent.children).find(isMarker) ?? null;
    if (!enabled || !(count >= 1)) {
        if (existing) existing.remove();
        return null;
    }
    if (existing) {
        paintMarker(existing, count);
        return existing;
    }
    const marker = createMarker(count);
    parent.appendChild(marker);
    return marker;
}
