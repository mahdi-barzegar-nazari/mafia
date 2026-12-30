# Changelog

## Unreleased

Step 3 of 4: **the game is playable.** Step 3B adds the night, the morning, the day, the dusk and the end of the game, the players panel, undo and a guard against the double tap, on top of step 3A's setup form, hand-off of the roles and save and resume, and step 2's engine.

### Changed: overtime debt is opt-in

The Overtime debt switch of step T2 now starts **off**. Timers themselves stay on by default; a moderator who wants overtime to count below zero and be taken off the next turn switches it on (it is only shown while Timers is on).

- `DEFAULT_TIMERS.debt` in `js/core/config.js` is `false` (it was `true`). Everything that restores, resets or documents the default follows from it: `restoreTimerSettings` falls back to the caller's default, so a missing or invalid saved value now comes back **off**; `resetSetupForm()` puts the switch off for a new game; a save from before step T2 comes back with debt off. The comment on the debt in `ui/timerModel.js`, `docs/game-rules.md`, `docs/architecture.md` and the README say "off by default (opt-in)".
- Tests: the unit tests that assumed debt on (defaults, the setup switch, restore, reset, the overtime and debt sessions) now expect off, and the overtime sessions switch it on explicitly. The `timers-debt` browser test switches the debt switch on itself; the overtime screenshot enables the switch first.
- Screenshots: the setup pictures that show the debt switch (`*-03-setup-whole-page`, `*-25-setup-timers`) show it off, and `*-29-day-timer-overtime` is taken after switching Overtime debt on in the form first (the picture itself is unchanged).

### Added: per-player warnings (step T3)

A warning is a moderator's reminder that a player broke a table rule. It is **only a marker with a count**: it changes no rule, vote, outcome or timer, nothing happens automatically at any count, and there are no penalties and no hooks for them (they come in a later step). It is a moderator aid like the timers; `js/game/` is untouched and `GAME_SAVE_VERSION` is still 2.

#### Added

- **Setup:** a "Warnings" switch (on by default, `settings.warnings`, a boolean) with the same (i) help pattern as the other options (`INFO_KEYS` gains `warnings`, `info.warnings.*` in both languages). With it off, no warning control or marker exists in the page anywhere.
- **State:** `gameState.warnings`, `{ playerId: count }`, whole counts from 1 to `RULES.warnings.max` (3, in `core/config.js`), only non-zero entries stored. It is app state, not an engine action: Undo does not change it and a new game clears it.
- **`ui/warningsModel.js`** (pure, no DOM): `giveWarning`, `takeWarning`, `clampCount`, `countOf`, `canGive`, `canTake`, `restoreWarnings` (keeps only ids of that game's players with counts 1 to 3, drops anything else), `restoreWarningsSetting`, `isLivingPlayer`, `signsOf`. `ui/warningMarker.js` (DOM): the marker `span.warn-marker` with `role="img"` and an accessible text such as "2 warnings", and `syncMarker`.
- **Actions:** `WARNING_ADD` and `WARNING_REMOVE` with the player id, accepted only for a living player while a game is on (not on the last screen, not during the reveal, not in the hand-off guard window, and only with the switch on), ignored otherwise like the other guarded actions. Each change gets a polite toast.
- **Players panel:** each living player's row ends with a take-back button (a cross, dashed outline, disabled at 0) and a give button (the warning sign with a plus, disabled at 3), 44 px each and 16 px apart with the count as warning signs between them; their accessible names include the player's name. The rows are updated in place, so a pressed button keeps its focus (and hands it to the other button when it was disabled by its own press). Dead players have no controls; their stored count is simply unused.
- **The marker next to a name:** on the day vote list (and the second vote), the defense list and the timer panel's speaker line. It shows a count and nothing else, never a role or a secret, and a 24-letter name with 3 warnings fits a 360 px phone in both languages.
- New keys: `setup.warnings.label`, `warnings.count.*`, `warnings.add.aria`, `warnings.remove.aria`, `warnings.toast.added`, `warnings.toast.removed`, `info.warnings.title`, `info.warnings.text`. New CSS: `.warn-marker`, `.warn-controls`, `.warn-btn` (tokens only, logical properties only); the name blocks of the vote rows and the timer panel became small grids so the marker sits next to the name.

#### Changed

- **The app's `SAVE_VERSION` is 7** (it was 6): the save carries `settings.warnings` and `warnings`. A save of version 6 is ignored, as an older save always was. Warnings are restored with validation (only ids of that game's players, counts 1 to 3); a missing or invalid switch comes back on.
- `startGame` keeps the game's own warnings switch through the reset of the form, like the timers; `resetSetupForm()` puts it back on.
- Test helpers follow: the fake setup page has the new switch, `dealGame` takes `warnings`, and the tests that read the players panel rows skip the controls at the end of a living row. `tests/e2e/fixtures/persian-baseline.json` was regenerated once with `make-persian-baseline.mjs` (the setup screen gained the Warnings label, its (i) button and its switch, and the game screens gained the buttons).
- Screenshots (`tests/e2e/screenshots/`, taken again with `take-screenshots.mjs`; a picture that did not change was left as it was): the setup form (`*-03`, `*-25`, now with the Warnings switch), every picture that shows the players panel (`*-13`, `*-14`, `*-15`, `*-16`, `*-18` to `*-22`, `*-28`, now with the two buttons on each living row), and two new ones in each language, `*-30-players-warnings` and `*-31-day-warnings`.

#### Tests

Unit tests: 1571 before, 1657 after (the model table: add up to 3, further add ignored, remove to 0 and below ignored, entries removed at 0; restore and prune validation; a version 6 save rejected; a new game clearing them; the actions ignored for dead players, with no game, on the last screen and for ids that are not players; Undo leaving them alone; the markers on the day list, the defense list and the timer panel; the switch on by default and no control or marker with it off; the debt default now false in config, restore and reset). Browser tests: 409 before, 463 after (new `warnings.test.mjs`: add and remove from the players panel, the marker on the day list, the defense list and the timer panel, the cap at 3, reload, Undo, a new game, the switch off, no role text near the marker, a long name with 3 warnings on the phone in Persian and English).

### Added: overtime debt for the speaking timer (step T2)

On top of step T1's timers: on the day screen a speaker who runs out of time no longer just hits 00:00. The countdown goes on below zero, and whatever a player goes over is taken off their own next turn. It is a moderator aid like the rest of the timers: nothing in the game changes, `js/game/` is untouched.

#### Added

- **Setup:** an "Overtime debt" switch (off by default since step T3's change, see below; with its own (i) help text, `info.debt.*`), shown only while Timers is on and removed from the page with the two seconds fields when Timers is turned off. Stored in `settings.timers.debt` and restored like the other timer settings (missing or not a boolean means the default). It applies to the day speaking timer only; the defense timer is unchanged and still stops at 0.
- **Debts** (`gameState.debts`, `{ playerId: carry }`, only the non-zero ones): a carry is a whole number of seconds from 0 downwards. A speaker's allowance is `max(floor, base + carry)` (`base` = the speaking seconds, `floor` = `RULES.speakSeconds.min`, 15); when Next is pressed the leaving speaker is settled: `used = allowance - remaining` (can exceed the allowance) and `carry' = min(0, carry + base - used)`. Going over base makes or deepens a debt, spare time pays a debt off first, unused time is never kept as credit. Restart, pause and resume settle nothing; Next on a player who never started settles with `used = 0`; Next on the last speaker settles and ends the segment. A debt is never deeper than 3599 seconds.
- **Overtime on the panel:** with the switch on, a day timer that reaches 0 does not finish: it keeps counting below zero, never stops by itself and stops only when the moderator pauses or presses Next (or at the cap, 3599 seconds). It reads `-MM:SS` in the danger look with the word "Overtime"; the one polite announcement is made when it crosses 0 (a new line says overtime is counting). A player with a debt gets one small line on their turn with the allowance and the debt (for example "Allowance 45 s, debt 15 s"). With the switch off the timer is exactly step T1's.
- **`ui/timerModel.js`** (still pure): `allowance`, `settledCarry`, `settle`, `passTurn`, `carryOf`, `overtimeOn`, `isOvertime`, `restoreDebts`, `MAX_OVERTIME`; `tick(record, timers)` and `next(record, debts, timers)` take the setting (without it they behave as in step T1), `syncSegment` takes the debts. New keys `setup.debt.label`, `timer.overtime`, `timer.debt`, `timer.live.over`, `info.debt.title`, `info.debt.text` in both catalogs.
- Actions: `SET_TIMER_DEBT` (the setup switch). `TIMER_NEXT` settles through `passTurn`.

#### Changed

- **The app's `SAVE_VERSION` is 6** (it was 5): the save carries `settings.timers.debt` and `debts`, and the timer record has `base` (the seconds setting, what the same-segment check compares) beside `total` (now the allowance of the speaker whose turn it is). A save of version 5 is ignored, as an older save always was. The timer is still restored paused, a page that goes out of sight still pauses it (an overtime too), and counting is still one tick a second with no clock read. A new game clears the debts; undoing game actions does not change them. Saved data is validated on the way back in: carries must be whole numbers from -3599 to 0 for players of that game, `remaining` at least -3599 (below 0 only for a day timer with the switch on), and anything illegal falls back to no debt or a fresh timer.
- `clockText` writes a negative value as `-MM:SS` (it used to treat it as 0); `panelState` calls every second of overtime "danger".
- `INFO_KEYS` gains `debt` (its button is made by the setup form together with the switch, not in `index.html`). `tests/e2e/fixtures/persian-baseline.json` was regenerated once with `make-persian-baseline.mjs`, because the setup screen changed (it gains the Overtime debt label, its (i) button and its switch).
- Test helpers follow: `resumeOn` takes the saved debts, `dealGame` takes `timers.debt`. The T1 tests that expect the timer to stop at 0 now run with the switch off (`debt: false`), and their saved records carry `base`. Screenshots: `*-03-setup-whole-page` and `*-25-setup-timers` show the new switch and the new `*-29-day-timer-overtime` is the day in overtime; the other pictures did not change. The existing smoke test lists the new switch among the setup screen's controls, and the saved-settings check of `timers-off.test.mjs` expects `debt: true`.

#### Tests

Unit tests: 1448 before, 1571 after (the table of allowance and settle cases with the examples of the spec, `tick` below 0 only with debt on and stopping at -3599, Restart not settling, debt off equal to T1, the restored debts and records validated, a version 5 save refused, a new game clearing the debts, undo leaving them alone, the setup switch on by default, gone with Timers off and restored from saves). Browser tests: 383 before, 409 after (new `timers-debt.test.mjs` on the paused fake clock: overtime shows negative in the danger look and announces once, the next turn is shorter by the debt, debt off stops at 0, the defense never goes below 0, reload keeps the debts and comes back paused, page hide pauses an overtime, the setup switch, the panel compact at 360x740 with 20 players and readable in all eight themes). Nine named mutations were applied by hand and each made a test fail.

### Added: simple timers (step T1)

A moderator aid on top of the playable game: a **speaking timer** on the day screen and a **defense timer** on the defense screen. Timers are not rules: time running out only says so. It never advances the game, blocks or changes a vote, or touches a quorum or an outcome. **`js/game/` and `js/data/` are untouched** (`GAME_SAVE_VERSION` stays 2; the timer is not a game action and is not in the undo history). No sound, no vibration, no overtime, no warnings or penalties.

#### Added

- **Setup:** a "Timers" switch (on by default, with an (i) help text). While it is on, two fields appear: speaking time per player and defense time, 60 seconds each by default, **15 to 300** (`RULES.speakSeconds` / `RULES.defenseSeconds` in `core/config.js`, stated in each field's hint). They are judged like the players-count field: Latin, Persian and Arabic-Indic digits are read, a bad value is pointed out in the page's language and is never clamped, and it stops the deal. With the switch off the fields are removed from the page. They are stored in `gameState.settings.timers` (`{ enabled, speakSeconds, defenseSeconds }`), kept for the game just dealt and put back to the defaults by a new game.
- **The timer panel** (`ui/timerPanel.js`) at the top of the day and defense screens, only when timers are on: the speaker's name, "Speaker X of N", the countdown as MM:SS (Persian digits in Persian), and Start / Pause / Resume, Next speaker, Restart (all at least 44 px high). The last 10 seconds get a "danger" look; at 0 it says "Time is up" with one polite announcement (the countdown itself is not a live region). The defense list marks the defender whose turn it is (a filled number and a heavier border, plus `aria-current`). It shows a name and the time, never a role.
- **`ui/timerModel.js`** (pure: no DOM, no clock, no interval): the record `{ key, order, index, total, remaining, running, finished, allDone }` and `startSegment`, `tick`, `toggle`, `next`, `restart`, `pause`, `timerPlan` (the living in player order on the day, the defenders in the defense list's order), `syncSegment`, `restoreRecord`. Time is counted in whole seconds, never read from a clock, and `remaining` is never negative.
- **`app/timerRunner.js`**: the one owner of an interval (1000 ms). It exists only while a timer is running on a screen that has one, with the page visible; the runner asks for the screen wake lock where it arms it. A running timer is **paused when the page goes out of sight** (`HIDE_SECRETS`, the handler that already hides the secrets) and stays paused when the page returns.
- **Actions** `TIMER_TOGGLE`, `TIMER_NEXT`, `TIMER_RESTART` (ignored on a screen without a timer or with timers off), `SET_TIMERS_ENABLED` and `SET_TIMER_SECONDS` (the setup form). The record's key is `day:<round>` / `defense:<round>`: the same segment keeps the record (so a vote that is closed and undone does not reset the speaker timer), a new day, the defense, a new game or leaving for the welcome screen starts or clears it.

#### Changed

- **The app's `SAVE_VERSION` is 5** (it was 4): the save now carries `settings.timers` and the `timer` record. A save of version 4 is ignored, as an older save always was. A reload restores the timer at the same speaker with the same seconds left, **always paused**: it never resumes by itself and never counts the time away.
- `INFO_KEYS` gains `timers`; `tests/e2e/fixtures/persian-baseline.json` was regenerated once with `make-persian-baseline.mjs`, because the setup screen changed (it gains the Timers label, its (i) button and the two fields with their labels and hints; the welcome entry only lists the two new hidden fields; no existing text changed).
- Test helpers follow: the fake page knows the new ids, `resumeOn` of the layout runs takes settings and a timer record, `dealGame` takes `timers`, the layout runs also read the timer panel's text in all eight themes.

#### Tests

Unit tests: 1344 before, 1448 after (new `timer-model.test.mjs`, `timer-session.test.mjs`, `setup-timers.test.mjs`; `game-layering.test.mjs` also fails if `js/game/` has timer code or if any file but the runner has an interval). End-to-end tests: 348 before, 383 after (new `timers-day`, `timers-defense`, `timers-off`: the clock is Playwright's paused fake clock, so "5 seconds" is `runFor(5000)` and nothing waits). Eight named mutations were applied by hand and each made its test fail (the report lists them). Screenshots: the setup, day and defense pictures that changed were refreshed and four new pictures per language were added (the setup form with the timers, the day with a timer, a day at "Time is up", the defense with a timer).

### Fix: the rules, after the first playtest

A first real playtest found rule bugs. This entry fixes them end to end, in the engine and on the screens. No timers, speaking times, warnings, penalties, optional roles or sound were added.

#### Changed: the engine (`js/game/`, `js/data/`)

- **The mafia cannot kill its own team.** `MAFIA_KILL` accepts only a living player who is not in the mafia team (no mafia, no godfather); otherwise `TARGET_IS_MAFIA`. `getModeratorView` offers only those names. (This replaces the old rule that allowed killing a mafia member, so the town now wins only by a vote.)
- **The night ends with an explicit action.** After the last required step the state is still `night`, with `step: null` and `readyToEnd: true`; the new action `END_NIGHT` resolves it exactly as the automatic resolution did and moves to `morning` (`WRONG_PHASE` outside the night, `NIGHT_NOT_READY` before it is ready). Undo of `END_NIGHT` returns to the ready-to-end night. The detective's answer (`inputs.detective = { target, isMafia }`, the godfather reading as not mafia) is readable as soon as `DETECTIVE_CHECK` is recorded.
- **A new vote.** The quorum is `ceil(alive / 2)`, fixed in `state.vote.quorum` when the day opens. A tally is `{ playerId: votes }` over living candidates, each from 0 to `alive - 1`, with no limit on the total (`INVALID_TALLY` otherwise). The phases are now `night`, `morning`, `day`, `defense`, `revote`, `dusk`, `ended`. Nobody at the quorum: `noQuorum`. With the new rule `defense` (default on) every candidate at the quorum goes to the `defense` (then `CONTINUE` to `revote`); with it off a unique top count at the quorum is out at once and only a tie at the top goes to the defense. The second vote takes only the defenders: a unique top count at the quorum is eliminated (`eliminated`); a shared one is `tieAfterDefense`; one below the quorum is `belowQuorumAfterDefense`. Only one player ever leaves per day. The dusk's announcement carries the outcome, both tallies, the quorum, the defenders and the eliminated player.
- New module `js/game/vote.js` (the quorum and the vote decisions as pure functions). `GAME_SAVE_VERSION` is 2 and the app's `SAVE_VERSION` is 4: a save of another version is ignored as before. New error codes `TARGET_IS_MAFIA` and `NIGHT_NOT_READY`. `docs/game-rules.md` is rewritten for all of it.

#### Changed: the screens

- **Night:** the mafia's list has no mafia-team name; when every step is recorded an "End the night" button appears (the pause line of a dead last role stays in the list); right after the check a clearly marked moderator-only box says "{name} is mafia" / "{name} is not mafia" with a hint to signal the detective, until the night ends. The box is emptied with the night, so the sentence is nowhere in the page afterwards, and a stale "Confirm: {name}" is no longer left in the hidden part of the screen.
- **Day and second vote:** each candidate goes from 0 to alive - 1 (no "used of max" total), "A player needs {n} votes" is shown and a candidate at the quorum is marked. The second vote lists only the defenders. New **defense** screen (defenders in order, with their first-vote counts, and "Go to the second vote"). The **dusk** has one text per outcome.
- **Setup:** a new switch "Defense before elimination" (on by default) with an (i) help text, saved in the rules and listed in the players panel. `tests/e2e/fixtures/persian-baseline.json` was regenerated with `make-persian-baseline.mjs` (the welcome part is identical; the setup part gains the new label, its (i) icon and its help button's name).
- The UI phases follow the engine's (`defense` and `revote` added to the phase list, the save/resume phases, the focus on the heading, the live line, undo and new-game chrome, the roles-panel reset; the hand-off guard is untouched).

#### Tests

Unit tests: 1201 before, 1344 after (new `game-vote.test.mjs`, the fuzz test rewritten). End-to-end tests: 329 before, 348 after (new `vote-rules.test.mjs`; the play-through, play-chrome, layout and screenshot scripts follow the new flow). The screenshots of the changed and new screens were refreshed (fa and en, one dark theme).

### Fix: the reverse double tap on the role cards

A small fix on top of step 3B. `js/game/` and `js/data/` are untouched.

#### Fixed

- **A quick second tap on "I am {name}" no longer hides the card it just opened.** The gate's "I am {name}" and the card's "Hide and pass on" sit in the same place, so the second tap of a double tap landed on "Hide and pass on": the card was hidden at once, the index moved on, and that player never saw their role and could not go back. Now `REVEAL_HIDE` is ignored for `HAND_OFF_GUARD_MS` = 800 ms after a role card was shown, on the same injectable clock (`ui/clock.js`) and in the style of the 3B guard: a press 799 ms after is ignored, one at 800 ms is accepted, a clock reading older than the stored one never blocks, and the card of the next player starts a window of its own. An ignored press changes nothing: the card stays, the index stays, nothing is redrawn or saved. `REVEAL_SHOW` stamps `session.cardShownAt` (`markCardShown()` and `isHideGuarded()` in `ui/handOffGuard.js`); `resetScreenSession()` clears it, so a reload and leaving the reveal end the window. The 3B guard (a tap right after a card was hidden) works as before.

#### Changed

- `session` gains `cardShownAt`, cleared with the rest of the card state.
- Tests that hid a card in the very instant they showed it (a person cannot, and the guard now ignores it) look at the card for 800 ms first: `peek()` of `game-flow` and the hand-off tests of `game-play`, and `storage-state` knows the new field (unit); the e2e helpers (`passOnePlayer`, `passReveal` and the new `lookAtCard` in `tests/e2e/helpers/game.mjs`), `game-flow`, `game-screens`, `offline`, `play-chrome` (the double click on "Hide and pass on" now waits for the card first) and `take-screenshots` (end to end).
- `docs/architecture.md`: "The hand-off guard" describes both directions, the session table lists `cardShownAt`. `README.md`: test counts.

#### Removed

- The "Known" notes about the reverse double tap (the one below and the one in `docs/architecture.md`).

#### Tests

- Unit: 1185 to 1201 (`hand-off-guard` 5 new: the 799/800 boundary, the next card's own window, fail-open on a clock that went backwards, a stored value that is no time, two independent windows; `game-play` 11 new: the boundary, a double tap on "I am {name}", nothing changed or saved after an ignored hide, the last card, a new window for the next player and for the same card shown again, a backwards clock, a hide with no card, reload and leaving the reveal, a whole reveal of 8 players in both languages). End to end: 326 to 329 (a real double click on "I am {name}" in both languages with a later single click, and the 799/800 ms boundary on the page clock).
- Four mutations were each run against their own tests and each made at least one fail: the new guard removed (also against `play-chrome`, the real double click and the boundary), the window shortened to 799 ms, the window not renewed when the next card is shown, an ignored hide that still advances the index.

### Step 3B of 4: the game screens

#### Added

- **The engine's phases as screens:** `night`, `morning`, `day`, `dusk`, `ended` (the rules fix above adds `defense` and `revote`; `VALID_PHASES` is `welcome`, `setup`, `reveal` and these), a `<section>` each in `index.html`, bindings and actions (`NIGHT_SELECT`, `NIGHT_CONFIRM`, `TOGGLE_NOTES`, `CONTINUE_GAME`, `VOTE_STEP`, `VOTE_CLOSE`, `UNDO_GAME`, `NEW_GAME_NOW`). After the reveal `gameState.phase` always equals the engine phase of `getState(gameState.game)` and is derived again after every action and every undo.
- **The night screen.** The three steps with a status each (done, now, waiting, nobody alive); a step nobody is alive for stays in the list with a line telling the moderator to pause as if calling that role. The current step's instruction (the mafia step says the team, godfather included while one is alive, agree on ONE target), one button per target the engine allows (`aria-pressed`), a separate "Confirm: {name}" that is disabled until a name is picked and is the only thing that calls `applyAction`. The doctor's own name is missing, with a note, when self-save is refused; the detective's never appears. **Nothing about a chosen target is on the screen**; a finished step is only marked done.
- **The morning.** The public announcement (the role of the eliminated only when the engine put it in the announcement, never looked up in the player list) or "nobody died"; "Continue" (to the end screen when the engine already has a winner). The moderator notes (what the detective learned, the godfather reading as "not mafia"; that the doctor saved the target) are behind a toggle with `aria-expanded`, closed by default, closed on every phase change and when the page goes out of sight, and **not in the DOM** while closed.
- **The day.** A stepper (minus, count, plus) per living player, "{used} of {max} votes given", a plus that is disabled when no vote is left (the total never exceeds the living), "Close the vote" (`CAST_VOTES` with the non-zero counts); zero votes is allowed and said so in a hint. Counts live in `session`, reset on every phase change, every undo and every reload; they survive the page going out of sight (not secret).
- **The dusk and the end.** The result of the vote (the eliminated with the role only if announced, a tie, or no votes); who won and every player with role and mark, with no toggle and a "New game" that asks nothing.
- **The shared chrome** (`#game-chrome`, below every game screen): the players panel (alive or eliminated mark; roles hidden behind "Show roles", out of the DOM while hidden and hidden again on `pagehide`, `visibilitychange` and every phase change), the rules of the game one line each in a closed `<details>`, **Undo** (disabled while there is no action) and **New game** (after a question), kept low and quiet.
- **The hand-off guard (fix of the 3A double-tap leak).** For `HAND_OFF_GUARD_MS` = 800 ms after a role card was hidden the buttons of the game ignore presses: the next gate's "I am {name}" button and, after the last card, every control of the first night (the roles toggle included). 799 ms is ignored, 800 ms is accepted. The clock is injected (`ui/clock.js`: `now()` reads `performance.now()`, `setNow()` replaces it), so unit tests need no waiting and the browser tests use the page's fake clock. A "Hide and pass on" with no card showing is ignored too, so a stray tap cannot skip a player.
- **Focus and announcements.** Focus goes to the screen's heading on every new screen and on every new step of the night (also after an undo), never on a redraw; one polite live line (`#game-live`) says the phase and the current step, never a role, a name or a pick. The stepper buttons and the lists have catalog `aria-label`s.
- **Catalog keys:** `game.*`, `night.*`, `morning.*`, `day.*`, `dusk.*`, `ended.*` (the old `moderator.*` keys are gone), the same keys and placeholders in `fa.js` and `en.js`, each written in its own language.
- **New files:** `ui/gameScreens.js`, `ui/gameChrome.js`, `ui/nightModel.js`, `ui/voteModel.js`, `ui/outcomes.js`, `ui/outcomeTexts.js`, `ui/errorTexts.js`, `ui/clock.js`, `ui/handOffGuard.js`; tests `night-model`, `vote-model`, `outcomes`, `hand-off-guard`, `game-i18n`, `game-play` (unit), `play-through`, `play-chrome`, `play-layout-fa`, `play-layout-en` (end to end), helpers `tests/unit/helpers/gamePage.mjs`, `gameApp.mjs`, `tests/e2e/helpers/contrast.mjs`, `layoutRun.mjs`; the pictures in `tests/e2e/screenshots/` now show every new screen (Persian and English, the dark default theme).
- **Tests.** Unit: 1000 to 1185. End to end: 275 to 326. Twelve mutations were each run against their own tests and each made at least one fail: Confirm applying on the first tap, the night screen showing the chosen target, the notes open by default, the roles shown by default, the guard removed (also against the real double click in the browser), undo doing nothing on the end screen, the phase not re-derived after undo, the stepper allowing more votes than living players, a tie announcing an elimination, the dead doctor's pause line missing, the role shown with the rule off, and a reload restoring a picked name.

#### Changed

- `SAVE_VERSION` is 3 (`phase` is now the engine's phase after the reveal; the `moderator` phase is gone). A version-2 record is ignored. `loadSavedGame` resumes any of reveal, night, morning, day, dusk and ended; for a game past the reveal the phase is the engine's own phase of the replayed game, not the saved label, and a `reveal` save that already has an action is refused.
- `session` gains `notesShown`, `nightTarget`, `voteCounts` and `cardHiddenAt`; `resetScreenSession()` (called on every phase change) puts all of them but the guard's clock back.
- `NAVIGATE` enters a game screen only while there is a game and, after the reveal, only the engine's own phase.
- The hidden game screens hold nothing of their last drawing (no step, pick, vote row or note), and the lists are rebuilt when a name changes, not only when an id does.
- Contrast: the "now" label of the current night step uses the primary text colour (the brand colour on its own tint was 4.25:1 in the cyber theme).
- Tests updated for the new phases and screens: `bindings`, `config`, `game-flow`, `game-layering`, `lang-round-trip`, `lang-switch`, `phase`, `phase-flow`, `saved-game`, `screens`, `storage-state` (unit); `game-flow`, `game-screens`, `offline`, `take-screenshots` (end to end); the e2e helpers run on Playwright's page clock and jump over the 800 ms guard after each hand-off. `tests/e2e/fixtures/persian-baseline.json` and `tests/e2e/helpers/record.mjs` are untouched.
- `README.md` and `docs/architecture.md`: status, features, phases, state model, save format, the game screens, the guard and test counts. `docs/game-rules.md` is untouched.

#### Removed

- The temporary moderator screen: `js/ui/moderator.js`, the `moderator` phase, `#screen-moderator`, the `moderator.*` keys and the moderator pictures in `tests/e2e/screenshots/`.

#### Known

- The detective's answer is only in the morning notes: the night screen shows nothing about a target.
- A flaky assertion of the 3A end-to-end suite (the English role card of a mafia player lists teammates whose names were typed in Persian) was narrowed to the role texts; it failed about one run in three before.

### Step 3A of 4: the game screens

#### Added

- **Four phases** (`welcome`, `setup`, `reveal`, `moderator`; the last one is gone in step 3B): `VALID_PHASES`, a `<section>` each in `index.html`, bindings, actions (`DEAL_GAME`, `RESUME_GAME`, `REVEAL_SHOW`, `REVEAL_HIDE`, `CONFIRM_LEAVE_REVEAL`, `CONFIRM_NEW_GAME`, `TOGGLE_ROLES`, `HIDE_SECRETS`) and renderers. `reveal` and `moderator` count as a game in progress, so the language switch is locked there.
- **The setup form.** One name field per player (default «بازیکن N» / "Player N", at most 24 letters, default names follow a language change), the doctor's self-save select (never, once, always; default once), the godfather switch (off by default, disabled with a hint below the player count the engine allows, turns itself off if the count drops), the "announce the role of the eliminated" switch (default on), a short help (i) for each option, "Deal roles" and back. Names and options are not remembered between games. The game is made by `createGame` with a `crypto`-based random; every engine error code is shown as a sentence (catalog key) on the field that caused it, and never as a code.
- **The reveal.** One player at a time: a hand-off gate ("Hand the phone to {name}", "I am {name}"), then the role card (the role, a line on what it does, the other members of the team for the mafia and the godfather, and for the godfather the line that the detective sees him as innocent), then "Hide and pass on". The card is built only after "I am" and **removed from the page** (not hidden) when it is hidden, when the page goes out of sight, and whenever any other screen is drawn. Progress is saved at every hand-off; a reload returns to the next player's gate, never to a card. Focus moves to each step's heading and one polite live line announces the step (never the role).
- **The moderator's screen (temporary).** The players with roles hidden until "Show roles" (hidden again on every open and when the page goes out of sight), the rules in force one line each, and "New game" after a question.
- **Save and resume.** `gameState.game` and `gameState.reveal`; `persist()` writes whenever a game exists. "Resume game" on the welcome screen only when a valid save exists. A save is accepted only if the game replays through `deserializeGame`; a damaged, tampered or other-version save is ignored without a message. Dealing over a save asks first (`confirm.discard.*`).
- **The help dialog** (`#info-modal`, `showInfoModal` in `core/dispatch.js`, `INFO_KEYS` in `core/config.js`), the same pattern as Spyfall's, with Mafia's three option texts.
- **66 new catalog keys** (44 to 110) in `fa.js` and `en.js` (the setup form, `reveal.*`, `role.<id>.name/does`, `moderator.*`, `info.*`, `confirm.discard.*`, `welcome.resume`), with the same keys and placeholders in both languages.
- **New files:** `ui/setupModel.js`, `ui/revealFlow.js`, `ui/roleTexts.js`, `ui/savedGame.js` (pure), `ui/reveal.js`, `ui/moderator.js`, `ui/resume.js`; tests `setup-model`, `setup-form`, `reveal-flow`, `saved-game`, `game-flow` (unit), `game-flow` and `game-screens` (end to end), `tests/e2e/helpers/game.mjs`, and `tests/e2e/take-screenshots.mjs` with its pictures in `tests/e2e/screenshots/` (360x740, Persian and English, the dark default theme; not shipped).
- **Tests.** Unit: 837 to 1000. End to end: 199 to 275 (the whole flow for 3, 8 and 20 players in both languages; every card against the saved game; the role text absent from the page after "hide"; the moderator's list hidden by default and on `pagehide` and `visibilitychange`; reload mid-reveal, on a card and on the moderator's screen; the resume button; eight kinds of damaged save; the godfather switch; each error on its own field; the language lock; fa to en to fa; the new screens in all 8 themes and both languages with overflow, finger-size and contrast checks; a run with the keyboard only; a whole game with no network). Ten mutations were each run against their own tests and each made one fail.

#### Changed

- `SAVE_VERSION` is 2 (the state holds `game` and `reveal`). A version-1 record is ignored; none was ever written.
- `core/storage.js` stays below `game/`: it returns the raw record (`readSavedState`) and `ui/savedGame.js` validates the game. `persist()` writes only when a game exists.
- The setup placeholder (one field, "nothing starts") is replaced by the form. `tests/unit/game-layering.test.mjs` no longer says "nothing outside `game/` imports it" but "only `ui/` and `app/` import its public files (`constants`, `engine`, `persistence`, `view`)".
- `tests/e2e/fixtures/persian-baseline.json`: the `setup` part regenerated with `tests/e2e/fixtures/make-persian-baseline.mjs`; the `welcome` part is identical. `tests/e2e/helpers/record.mjs` leaves out the resume button and what lies in a hidden screen (name fields, help buttons, the doctor select).
- Tests updated for the new screens: `bindings`, `lang-round-trip`, `phase`, `phase-flow`, `lang-switch`, `screens`, `storage-state`, `config` (unit); `smoke`, `players-count` (the finger test now waits for the page to stand still and taps a visible control), `offline` (a whole game offline) (end to end); stale comments in `modal.test.mjs` and `confirm-modal.test.mjs`.
- `README.md` and `docs/architecture.md`: status, features, phases, state model, storage keys, layering and test counts for step 3A. `docs/game-rules.md` is untouched.

#### Removed

- The placeholder setup screen and its wording; the "dormant confirm dialog" note (it is used now).

#### Known

- A quick double tap on "Hide and pass on" can press the next gate's "I am" button, which sits in the same place, and show the next card to the person still holding the phone. Left alone on purpose; see `docs/architecture.md`. **Fixed in step 3B** (the hand-off guard).
- The `_source` line the Persian baseline script writes still says "step 1".

### Step 2 of 4: the pure rules engine

The pure rules engine and its tests. **No screens, no visible text, no catalog key:** the engine is not wired into the app, so what a person sees is unchanged.

#### Added

- **The rules engine** in `js/game/` (`constants`, `json`, `rules`, `roles`, `engine`, `view`, `persistence`) and `js/data/roles.js`: five roles (mafia, godfather, doctor, detective, citizen), the role table for 3 to 20 players, the night (mafia team, doctor, detective), the vote, the win rule, exact undo and save/load. It is event-sourced (a game is its setup plus its actions; the state is derived by replay), pure (no DOM, storage, timers, `Date` or `Math.random`; randomness is an injected function) and plain JSON.
- **Rule options:** `doctorSelfSave` (`never`, `once`, `always`; default `once`), `godfather` (default off; needs 6 or more players) and `revealRoleOnDeath` (default on).
- **`docs/game-rules.md`:** the rules exactly as implemented (roles, the table, options, the night, the vote, winning, undo, the save format, every error code). `docs/architecture.md` describes `game/` and `data/`, the purity and layering rules and why event sourcing makes undo exact.
- **Tests.** 303 new unit tests, 837 in all (534 before): one `game-*.test.mjs` file per module, a seeded fuzz of 396 whole playthroughs (3 to 20 players, every option) checked against an independent model, and a layering and purity test (what `game/` may import, a source scan for the DOM, storage, timers, `Date` and `Math.random`, and no empty directory or `.gitkeep`). The 199 end-to-end tests are unchanged.

#### Changed

- `js/i18n/en.js`: the glossary comment lists the engine's terms (mafia, godfather, doctor, detective, citizen, night, day, vote, eliminated) with the Persian term to use later, written in Latin letters because `tests/unit/i18n-en.test.mjs` allows no Persian character in that file; the same terms in Persian script are in `docs/game-rules.md`. Comment only; no catalog key.
- `tests/unit/import-cycles.test.mjs`: the title of the throwaway-tree describe no longer says the real `game/` and `data/` are empty (wording only).
- `README.md` and `docs/architecture.md`: status, roadmap, file list, layering and test counts for step 2.

#### Removed

- The "empty on purpose" wording for `game/` and `data/` (they hold real files now, so no `.gitkeep` is needed).

## 0.1.0

First version: the app shell of step 1 of 4. It has the infrastructure of the finished Spyfall app and **no game logic**.

### Added

- **The shell.** A welcome screen (the name «مافیا», a one-line tagline, the round play button, the language switch, the theme selector, the credit line, the version line behind a long press on the title, the install hint) and a placeholder setup screen with one field, the number of players (3 to 20, validated against `RULES.players` in `core/config.js`, with a hint under it), and a back button. Nothing starts: the phase machine knows `welcome` and `setup` only.
- **Phase machine and seams** as in Spyfall: `core/dispatch.js` (the port), `core/phase.js` (`setPhase`, `commitState`, `isMatchInProgress`, the renderer and before-phase-change hook), `app/wire.js` (installs them), `app/actions.js` (the action switch: `CHANGE_THEME`, `SET_LANG`, `NAVIGATE`, `SET_PLAYERS_COUNT`, `OPEN_MODAL`, `CLOSE_MODAL`). A new phase is one entry in `VALID_PHASES` and one `<section id="screen-<phase>" class="screen-view">`; every phase except `welcome` and `setup` counts as a game in progress, which locks the language switch, so nothing else changes.
- **Persian and English** with identical catalog keys (`js/i18n/fa.js`, `en.js`), the language switch on the welcome screen, `js/preinit.js` (no wrong-language first paint) and the number, plural, duration and list helpers.
- **8 themes** and the token system, a self-hosted Vazirmatn font, original placeholder icons (192, 512 and maskable 512) that say "MAFIA".
- **Offline-first service worker** with a hash-stamped precache (`mafia-shell-<hash>`), the build line (`v0.1.0 · <hash>`, or `dev`) and its long-press reveal, the install hint for iOS (also inside in-app browsers) and Firefox for Android.
- **Strict Content-Security-Policy** (no inline script, no inline style) and a stylesheet in logical properties.
- **Storage keys of its own**: `mafia_lang`, `mafia_selected_theme`, `mafia_install_hint_dismissed`, `mafia_full_state_master` (written only once a game with players exists, so never in this version). The service worker only touches caches that start with `mafia-`.
- `scripts/build.mjs`, `scripts/serve.mjs`, GitHub Actions (CI, GitHub Pages deployment, Dependabot), ESLint and Prettier configuration, MIT `LICENSE`, `CONTRIBUTING.md`, `docs/architecture.md` (with the list of files shared with Spyfall).
- **Tests.** 534 unit tests (the infrastructure tests of Spyfall, ported, and new ones for the welcome and setup screens, the players-count validation, the phase flow, the bindings, the language round trip, storage keys and state, the theme tokens and the eight themes, the confirm dialog and focus trap) and 199 end-to-end tests in a real Chromium (smoke, offline first load with every module precached, language switch against a recorded Persian baseline of the welcome and setup screens, theme selector and computed colours in all 8 themes and both languages, players-count validation, confirm dialog, first paint, build line and its reveal, install hint).

### Left out on purpose (Spyfall content)

Word banks and packs, side quests, question ideas, spy hints, roles, votes, scoring, the wheel, the scorecard, custom words, the Spyfall "how to play" text, difficulty levels, the setup groups, cover mode, audio, the saved setup, and the per-match language and recovery machinery. Step 2 adds what Mafia needs of them.

### Known

- No `package-lock.json` is included: it could not be generated without network access. Run `npm install` once and commit it before relying on `npm ci` (CI and the deploy workflow use it).
- `tests/e2e/fixtures/persian-baseline.json` was recorded from this project's own first build, because there was no earlier one. It guards the Persian text of the welcome and setup screens from now on; it is not evidence about the past.
