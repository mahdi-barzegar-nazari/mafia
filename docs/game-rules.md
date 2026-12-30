# Game rules (the engine)

This is the rules engine exactly as `js/game/` and `js/data/` implement it. It is pure: no DOM, no storage, no timers, no clock, no `Math.random` (the only randomness is a function you pass in). It produces ids, roles, booleans and **error codes, never text to show**. The screens (`js/ui/`) draw it and the action handler (`js/app/actions.js`) feeds it; this file is the reference for what it does.

One human, the moderator (**راوی**), holds the phone and runs the game for the players. The engine does the bookkeeping the moderator would otherwise do in their head: who is alive, what happened in the night, what a vote decides, who has won, and how to take a mistake back.

## Terms

| English | Persian | Meaning |
| :--- | :--- | :--- |
| mafia | مافیا | the hidden minority; also the plain mafia role |
| godfather | پدرخوانده | a mafia-team role that the detective reads as innocent |
| doctor | دکتر | saves one player each night |
| detective | کارآگاه | checks one player each night |
| citizen | شهروند | a town player with no special power |
| moderator | راوی | the person who runs the game |
| night | شب | the phase in which the mafia, doctor and detective act |
| end the night | پایان شب | the moderator's explicit move that resolves the night (`END_NIGHT`) |
| day | روز | the phase of discussion that ends in the vote |
| vote | رأی‌گیری | the day's ballot that can eliminate one player |
| second vote | رأی‌گیری دوم | the vote among the defenders only, after the defense |
| quorum | حد نصاب | the votes a player needs to count: half of the living players, rounded up |
| defense | دفاع | a player who reached the quorum speaks for himself before the second vote |
| defender | مدافع | a player who defends himself |
| eliminated | حذف‌شده | out of the game, by the night kill or by the vote |

(`js/i18n/en.js` carries the same glossary in Latin letters, because `tests/unit/i18n-en.test.mjs` allows no Persian character in that file.)

## Roles and teams

Five roles, in `js/data/roles.js`: `mafia`, `godfather`, `doctor`, `detective`, `citizen`.

- **Mafia team:** `mafia` and `godfather`. **Town:** `doctor`, `detective`, `citizen`.
- The mafia team wins with the mafia; everyone else is on the town's side.
- The detective reads **only `mafia`** as mafia. The godfather reads as innocent (`isMafia: false`) although he counts as mafia everywhere else (the kill, the win rule, `mafiaTeamIds`).

## How many of each (the role table)

For `n` players (3 to 20): mafia team = `max(1, floor(n / 3))`; doctor = 1 if `n >= 4`, else 0; detective = 1; citizens = the rest.

| n | mafia team | doctor | detective | citizens | | n | mafia team | doctor | detective | citizens |
| ---: | ---: | ---: | ---: | ---: | :-: | ---: | ---: | ---: | ---: | ---: |
| 3 | 1 | 0 | 1 | 1 | | 12 | 4 | 1 | 1 | 6 |
| 4 | 1 | 1 | 1 | 1 | | 13 | 4 | 1 | 1 | 7 |
| 5 | 1 | 1 | 1 | 2 | | 14 | 4 | 1 | 1 | 8 |
| 6 | 2 | 1 | 1 | 2 | | 15 | 5 | 1 | 1 | 8 |
| 7 | 2 | 1 | 1 | 3 | | 16 | 5 | 1 | 1 | 9 |
| 8 | 2 | 1 | 1 | 4 | | 17 | 5 | 1 | 1 | 10 |
| 9 | 3 | 1 | 1 | 4 | | 18 | 6 | 1 | 1 | 10 |
| 10 | 3 | 1 | 1 | 5 | | 19 | 6 | 1 | 1 | 11 |
| 11 | 3 | 1 | 1 | 6 | | 20 | 6 | 1 | 1 | 12 |

With the godfather option the team keeps its size: one of its slots is the godfather, so `mafia = team - 1` and `godfather = 1`. That needs at least 2 mafia on the team, i.e. **6 or more players**.

`roleCounts(n, rules)` returns an object with all five keys (`mafia`, `godfather`, `doctor`, `detective`, `citizen`), or `null` when the game is unsupported: `n` is not a whole number from 3 to 20, or the godfather is on with fewer than 2 mafia.

## Options (`rules`)

`DEFAULT_RULES` and `normalizeRules(input)` are in `js/game/rules.js`. `normalizeRules` accepts anything: unknown keys are ignored, an invalid or missing value becomes the default, only own properties are read, and the result is always a fresh object with exactly these four keys.

| Option | Values | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `doctorSelfSave` | `'never'` \| `'once'` \| `'always'` | `'once'` | May the doctor save himself? `'once'` is once per game: the first self-save sets `doctorSelfSaveUsed`, a second one is refused. |
| `godfather` | boolean | `false` | One mafia slot becomes the godfather. Only with 6 or more players. |
| `revealRoleOnDeath` | boolean | `true` | Whether an announcement names the role of the dead. Applies to night deaths and vote eliminations alike. |
| `defense` | boolean | `true` | "Defense before elimination". On: everyone who reaches the quorum in the first vote defends himself and the defenders are voted on again. Off: one candidate alone at the top (with the quorum) is eliminated at once, and only a tie at the top goes to a defense and a second vote. |

## Fixed behaviour (no options)

- **Only one player ever leaves per day**, by the night kill (unless saved) or by the day's voting: never two by the vote.
- **Night 1 is a normal night:** every night role acts, and the state lists the mafia team's ids from the start.
- The mafia team kills with **one target per night**, however many of them are alive. Who on the team chose it is not recorded.
- **The mafia never kills one of its own:** the kill target must be a living player who is not on the mafia team (no `mafia`, no `godfather`). A mafia-team member can leave the game only by the vote.
- **The night does not end by itself.** After the last required step the night waits for the moderator's `END_NIGHT`.
- The quorum, the defense and the second vote decide who leaves by the vote (see "The vote"). Nobody reaching the quorum, a shared top count after the defense, or a top count below the quorum eliminates nobody.
- There is no round limit. A stalemate (a save, then a vote that eliminates nobody, every round) is possible; the game just goes on and the moderator decides when to stop.

## The model: a game is its setup plus its actions

```js
game = {
  version: GAME_SAVE_VERSION,                           // 2
  setup: { players: [{ id, name, role }], rules },      // ids p1..pN, names trimmed, rules normalised
  actions: [ { type, ... }, ... ]                       // only actions that were accepted
}
```

All of it is plain JSON. The state is **never stored**: `getState(game)` derives it by replaying `actions` from `setup` (pure). Every function returns a **new** game and never changes its inputs; a game and its successor share no objects.

```text
createGame({ names, rules?, roles?, random? })  -> { ok: true, game } | { ok: false, error }
applyAction(game, action)                        -> { ok: true, game } | { ok: false, error }   (game unchanged on error)
undo(game)                                       -> { ok: true, game } | { ok: false, error }
getState(game)                                   -> state, or null if `game` is not a game this engine can replay
getModeratorView(state)                          -> view, or null for a null state
serializeGame(game)                              -> JSON text            (throws TypeError for a non-game)
deserializeGame(text)                            -> { ok: true, game } | { ok: false, error }   (never throws)
```

### `createGame`

- **Names:** 3 to 20 of them, each a string, trimmed, 1 to 24 characters (counted as code points, so one emoji is one character), not made only of invisible marks (zero-width and direction marks). No two names may be the same after `normalizeWord` from `utils/text.js` (trim, case folding, Arabic and Persian letter variants and digits unified, punctuation ignored); a name that is only punctuation is compared as its lower-cased text instead.
- **Roles:** `roles` is optional (the moderator dealt physical cards). If given it must hold exactly the roles of `roleCounts`, one per name, in any order. If omitted (or `null`) the roles are dealt by a Fisher-Yates shuffle of the canonical list with `random`, a function returning a number in `[0, 1)`. `random` is not called when `roles` is given.
- Bad input never throws.

### The state (`getState`)

| Field | Meaning |
| :--- | :--- |
| `phase` | `'night'`, `'morning'`, `'day'`, `'defense'`, `'revote'`, `'dusk'` or `'ended'` |
| `round` | 1-based; goes up when a new night begins |
| `players` | `[{ id, name, role, alive }]` |
| `rules` | the normalised rules |
| `mafiaTeamIds` | ids of every mafia-team member, alive or dead, from the start |
| `step` | the night step to play now (`'mafia'`, `'doctor'`, `'detective'`), else `null` |
| `readyToEnd` | `true` only in `night` when every required step is recorded: `step` is `null` and only `END_NIGHT` is left; else `false` |
| `steps` | for the night of `round`: `[{ step, alive, required, skippable, done }]`, always three entries |
| `inputs` | `{ mafia, doctor, detective }` of that night: `null` or `{ target }` (the detective's also has `isMafia`). **The detective's answer is readable here as soon as `DETECTIVE_CHECK` is recorded**: `inputs.detective = { target, isMafia }`, the godfather reading `isMafia: false`. |
| `announcement` | in `morning` (and in `ended` after a night): `{ deaths: [{ id, role? }], nobodyDied }`. In `dusk` (and in `ended` after a vote) the same two fields plus `outcome`, `quorum`, `firstTally`, `defenders`, `secondTally` and `eliminated` (see "The vote"). Otherwise `null`. `role` is present only with `revealRoleOnDeath`. |
| `savedByDoctor` | **moderator only**: true when the doctor's save cancelled that night's kill. Never part of `announcement`. |
| `vote` | `null` at night and in the morning. From the day on, the vote of that day: `{ quorum, first, defenders, second, outcome, eliminated }`. `quorum` is fixed when the day opens; `first` and `second` are the tallies (`null` until cast); `defenders` is `[]` until a defense is needed; `outcome` and `eliminated` are `null` until the dusk. It stays in `ended` after a vote. |
| `winner` | `'mafia'`, `'town'` or `null`; set as soon as the win condition holds (in `morning` or `dusk`) |
| `doctorSelfSaveUsed` | the once-only self-save has been used |

`steps`, `inputs` and `savedByDoctor` describe the night of `round` and stay until the next night begins.

## Phases

```text
night --END_NIGHT--> morning --CONTINUE--> day --CAST_VOTES--> dusk --CONTINUE--> night (round + 1)
                                            |                    ^
                                            +--> defense --CONTINUE--> revote --CAST_VOTES--+
                                         (somebody reached the quorum, and defense is on,
                                          or a tie at the top with defense off)
morning / dusk --CONTINUE--> ended                          (when `winner` is set)
```

`night` waits (ready to end) after its last required step; only `END_NIGHT` resolves it. `morning` shows what the night did; `dusk` shows what the day's voting did. In both, if `winner` is already set, `CONTINUE` ends the game instead of going on (so a night that decides the game has a morning, but no day). `defense` and `revote` exist only between a first vote that needs a defense and the dusk.

## Actions

| Action | Phase | Effect |
| :--- | :--- | :--- |
| `{ type: 'MAFIA_KILL', target }` | night | the mafia team's one target: an alive player who is **not** on the mafia team (`TARGET_IS_MAFIA` otherwise) |
| `{ type: 'DOCTOR_SAVE', target }` | night | alive doctor only; alive target; himself only as `doctorSelfSave` allows |
| `{ type: 'DETECTIVE_CHECK', target }` | night | alive detective only; alive target other than himself; records `isMafia` (true only for the role `mafia`) |
| `{ type: 'END_NIGHT' }` | night, only when `readyToEnd` | resolves the night: the kill target dies unless saved, the announcement is made, the win check runs, the phase becomes `morning` (`NIGHT_NOT_READY` before every required step is recorded) |
| `{ type: 'CONTINUE' }` | morning, defense, dusk | morning to day (or ended); defense to revote (the speeches happen outside the app); dusk to the next night (or ended) |
| `{ type: 'CAST_VOTES', tally }` | day, revote | the first vote and the second vote, see "The vote" |

An action is stored in its normal form (only its known fields), so an extra field in a call is dropped.

## The night

The steps run in order: **mafia team (one step), doctor, detective.**

- A step is **required** while someone of its role is alive. The mafia step is required while any mafia-team member lives. A step whose role is all dead is **not required**: it is still listed, with `alive: false`, `required: false`, `skippable: true` (so the UI can fake the call and keep the night the same length), and it accepts no action. `step` moves past it.
- When the last required step is recorded the night is **ready to end**: the phase is still `night`, `step` is `null` and `readyToEnd` is `true`. Only `END_NIGHT` goes on: the kill target dies unless it is the player the doctor saved, and the phase becomes `morning`. Any other night action in that state is `STEP_ALREADY_DONE` (or `WRONG_STEP` for a step nobody is alive for); `CONTINUE` and `CAST_VOTES` are `WRONG_PHASE`. A night whose last role is dead is ready to end right after the last living step (the moderator still pauses as if calling the dead role).
- `undo` of `END_NIGHT` returns to the ready-to-end night (nobody dead, no announcement).
- The detective's answer is in `inputs.detective` from the moment `DETECTIVE_CHECK` is recorded; the night screen shows it to the moderator until the night ends.
- The announcement is `{ deaths, nobodyDied }`. A saved night announces `{ deaths: [], nobodyDied: true }`, the same as a night with no kill, so the table cannot tell a save from nothing. `savedByDoctor` is the moderator's separate field.
- The detective's result is `isMafia: true` only for `mafia`; the godfather and everyone else read `false`.
- The doctor's self-save: `'never'` refuses it, `'once'` accepts the first (it sets `doctorSelfSaveUsed`; `undo` frees it again because the state is replayed), `'always'` accepts every night and never marks it.

## The vote

**Quorum.** `quorum = ceil(alive / 2)`, with `alive` counted when the day opens (8 alive: 4; 7 alive: 4; 3 alive: 2). It is fixed in `state.vote.quorum` for the whole day (nobody dies between the first and the second vote, so the second vote uses the same number). `quorumFor(alive)` in `js/game/vote.js` (re-exported by `engine.js`) is the rule on its own.

**The tally.** `CAST_VOTES { tally }` in `day` (the first vote) or `revote` (the second). `tally` is a plain object `{ playerId: votes }`:

- keys are **alive** candidates: every alive player in the first vote, **only the defenders** in the second (any other key is `INVALID_TALLY`);
- every voter may vote for several people, so there is **no limit on the total**; each candidate's votes are a whole number from **0 to `alive - 1`** (nobody votes for himself). A negative, fractional, non-number, `NaN` or larger count is `INVALID_TALLY`, and so is a dead or unknown id, an array, `null`, a non-plain object;
- the stored tally is in player order, with plain zeros, and only the candidates that were given. A candidate that is not named has 0 votes.

**The first vote** (`day`). The candidates with `votes >= quorum` are "reaching the quorum".

| Case | Result |
| :--- | :--- |
| none reaches the quorum | phase `dusk`, outcome `noQuorum`; nobody is eliminated, no defense, no second vote |
| `defense` on, at least one reaches | nobody is eliminated yet; phase `defense`; `vote.defenders` = every candidate reaching the quorum, **most votes first, then in player order** |
| `defense` off, one candidate alone has the highest count among those reaching | eliminated at once: phase `dusk`, outcome `eliminated` |
| `defense` off, two or more share that highest count | phase `defense` with just those tied candidates as defenders (in player order) |

**The defense** (`defense`). `CONTINUE` moves to `revote`. The defense speeches happen at the table, outside the app.

**The second vote** (`revote`). The tally holds only the defenders; the limits and the quorum are the same.

| Case (checked in this order) | Result |
| :--- | :--- |
| the highest count is below the quorum (even if shared, even all zero) | phase `dusk`, outcome `belowQuorumAfterDefense`; everybody stays |
| the highest count (at or above the quorum) is shared by two or more defenders | phase `dusk`, outcome `tieAfterDefense`; everybody stays |
| one defender alone holds the highest count, at or above the quorum | eliminated: phase `dusk`, outcome `eliminated` |

(When the highest count is both shared and below the quorum, the outcome is `belowQuorumAfterDefense`: no count could have won, so the quorum is the reason. The prompt that specified the rules did not say which comes first; this order is a choice.)

**Only one player ever leaves per day.** After any elimination the win check of "Winning" runs. In `dusk` the phase is `dusk` with `winner` set when the vote decided the game.

**The announcement of the dusk** is `{ deaths, nobodyDied, outcome, quorum, firstTally, defenders, secondTally, eliminated }`:

- `deaths` and `nobodyDied` have the same shape as the night's (one death or none);
- `outcome` is `'eliminated'`, `'noQuorum'`, `'tieAfterDefense'` or `'belowQuorumAfterDefense'`; `quorum` is the day's quorum;
- `firstTally` is the first tally; `defenders` is `[]` when there was no defense; `secondTally` is `null` when there was no second vote;
- `eliminated` is `{ id, role? }` (the role only with `revealRoleOnDeath`) or `null`; it equals the single entry of `deaths`.

`state.vote` holds the same facts with ids only: `{ quorum, first, defenders, second, outcome, eliminated: id | null }`.

## Winning

Checked after the night resolves (`END_NIGHT`) and after any elimination by the vote:

1. **The town wins if no mafia-team member is alive.** This is checked first.
2. **The mafia wins if the alive mafia team is at least as many as the alive others** (equal counts are a mafia win).
3. Otherwise the game goes on.

`winnerFromCounts(mafiaAlive, othersAlive)` in `js/game/engine.js` is this rule on its own. After `ended` only `undo` works: every other action is `GAME_ENDED`.

## Undo

`undo(game)` removes the last action: `NOTHING_TO_UNDO` if there is none. It works in every phase, `ended` included. It is exact because the state is derived by replay: dropping an action and deriving again gives the very state that existed before it (a self-save is un-marked, a death is un-done, a vote is un-cast). Undoing every action gives a game deep-equal to the one `createGame` returned. Undo works from every phase: the second vote back to the defense, the defense back to the open day, the day after `END_NIGHT` back to the ready-to-end night. A refused action is never recorded, so there is nothing to undo for it.

## Saving

`serializeGame(game)` is `JSON.stringify` of `{ version, setup, actions }`, in that key order. `deserializeGame(text)` treats the text as untrusted and accepts it only if all of these hold, otherwise it rejects the whole save:

1. it is valid JSON that is a plain object (`INVALID_JSON`, `INVALID_SAVE`);
2. `version` equals `GAME_SAVE_VERSION` (`UNSUPPORTED_VERSION`; checked first, so a later format is named as such);
3. it has exactly the keys `version`, `setup`, `actions`, and `actions` is an array (`INVALID_SAVE`);
4. `setup` is exactly what `createGame` builds from its own names, roles and rules: legal, trimmed names, ids `p1..pN`, a role list that fits the table, rules in normal form (`INVALID_SETUP`);
5. every action replays successfully, in order, and is stored in its normal form (`REPLAY_FAILED`).

Key order inside the text does not matter. `GAME_SAVE_VERSION` is `2` (version 1 had no `END_NIGHT`, no `defense` rule and the old vote); a save of another version is rejected with `UNSUPPORTED_VERSION`. Bump it when the shape of a game changes.

## Moderator view

`getModeratorView(state)` (`js/game/view.js`) says what may be chosen now, as ids and flags:

- `phase`, `round`, `step`, `readyToEnd`;
- `steps` (night only, else `[]`): per step `{ step, alive, required, skippable, done, current, actorIds, targetIds }`. `actorIds` are the living players who wake for the step; `targetIds` are who they may choose (the mafia: living players who are not on the mafia team; the doctor without himself when self-save is not allowed; the detective without himself; and `[]` for a step nobody is alive for);
- `vote` (day and revote only, else `null`): `{ stage, candidateIds, quorum, maxVotes }`. `stage` is `'first'` or `'second'`; `candidateIds` are the living players (first vote) or the defenders (second); `quorum` is the votes needed; `maxVotes` is `alive - 1`;
- `defenderIds` (defense only, else `[]`): the defenders in speaking order;
- `canContinue`: whether `CONTINUE` is legal (morning, defense and dusk).

## Timers (a moderator aid, not a rule)

The app can time the speeches for the moderator. This is **not** part of the rules and not part of this engine: nothing in `js/game/` reads, writes or knows a timer, a time or a number of seconds, `GAME_SAVE_VERSION` stays `2`, and a timer is not an action, so it is not in the action list and not in the undo history. The rules above are the same with timers on, off, running or run out.

- **What they time.** On the **day** screen, one speaking turn for each *living* player, in player order. On the **defense** screen, one turn for each defender, in the order the defense list shows them (`getModeratorView().defenderIds`). The second vote, the night, the morning, the dusk and the end have no timer.
- **What happens when time is up: nothing to the game.** With overtime debt off (and always on the defense) the countdown stops at 00:00 and the screen says "Time is up" (with one polite announcement for screen readers). With overtime debt on (opt-in, day speeches only) it keeps counting into [overtime](#overtime-debt-day-speaking-timer-only). Either way it never advances the game, blocks or changes a vote, changes a quorum or an outcome. The moderator decides what happens next.
- **The moderator is in control.** One press starts, pauses or resumes the speaker; "Next speaker" gives the next one their allowance (the full time, less any [debt](#overtime-debt-day-speaking-timer-only)) and stops the clock (start is pressed for each speaker); "Restart" gives the current speaker their allowance again. After the last speaker the panel says everyone has spoken.
- **Defaults and limits** (setup screen). Timers are on by default, with 60 seconds of speaking time per player and 60 seconds of defense. Both numbers are whole seconds from 15 to 300 (`RULES.speakSeconds` and `RULES.defenseSeconds` in `js/core/config.js`); a number outside that range is pointed out, never clamped. With the Timers switch off there are no timer fields and no timer on any screen.
- **Seconds are counted, never measured.** One tick is one second taken from the countdown; no clock is read. So the time spent paused, with the page hidden or while the page was reloaded is never counted.
- **Auto-pause on hide.** A running timer pauses when the page goes out of sight (the phone locks, the tab changes, the app is left) and stays paused when it comes back.
- **Restored as paused.** The timer is saved with the game, so a reload returns to the same speaker with the same seconds left, always paused: it never resumes by itself.
- **No secrets.** The panel shows a player's name and the time; a role is never read there.

### Overtime debt (day speaking timer only)

A second setup switch, **Overtime debt**, shown only while Timers is on and **off by default** (`settings.timers.debt`; the moderator switches it on, the Timers switch itself is on by default). It applies to the **day speaking timer** only: the defense timer is unchanged and still stops at 0, whatever the switch says. With the switch off the timer is exactly the plain one above.

Each player has a **carry**: a whole number of seconds from 0 downwards, a debt. It is kept for the whole game (`gameState.debts`, `{ playerId: carry }`, only the non-zero ones; nobody owes anything at the start). Let `base` be the speaking seconds of the form and `floor` the lowest speaking time the form accepts (`RULES.speakSeconds.min`, 15).

- **Allowance** of a turn, fixed when the speaker's turn starts: `allowance = max(floor, base + carry)`.
- **Settling**, when the moderator presses **Next speaker** and the speaker leaves: `used = allowance - remaining` (`remaining` may be negative, so `used` can be more than the allowance) and `carry' = min(0, carry + base - used)`.

So going over `base` makes or deepens a debt, spare time pays a debt off first, and **unused time is never kept as credit** (the carry is never above 0). The carry of one player is also never deeper than 3599 seconds, the most a saved game accepts. Examples with `base = 60`:

| carry | allowance | seconds spoken (`used`) | new carry | why |
| ----- | --------- | ----------------------- | --------- | --- |
| 0 | 60 | 75 | -15 | 15 seconds over |
| -15 | 45 | 40 | 0 | 20 under base pays the 15; the 5 spare seconds are not kept |
| -15 | 45 | 0 (Next without starting) | 0 | the whole base pays the debt |
| 0 | 60 | 20 | 0 | 40 unused seconds are not carried over |
| -15 | 45 | 70 | -25 | 10 more over base |
| -100 | 15 (the floor) | 15 | -55 | the allowance never drops below 15, so a deep debt is paid off slowly |

- **Overtime.** With the switch on, a day timer that reaches 0 does **not** finish: it keeps counting down into negative, one second at a time, and never stops by itself. The panel shows it as a minus sign and MM:SS (for example `-00:15`) in the danger look, with the word "Overtime". The one polite announcement is made when the countdown crosses 0. Overtime is capped at 3599 seconds (`-59:59`): the counting stops there, and only Next or Restart go on.
- **What does not settle.** Restart gives the current speaker their whole allowance again and drops the overtime of that attempt; it settles nothing. Pausing and resuming settle nothing. Only Next settles, and Next on a speaker who never started settles with `used = 0`. Next on the last speaker settles and ends the segment.
- **The panel** shows, on the turn of a player with a debt, one small line: the allowance and the debt (for example "Allowance 45 s, debt 15 s").
- **Who can owe.** Dead players are never in the order, so their carry is simply unused. A new day starts each speaker's turn from the carry they have then.
- **Saved and restored.** The debts and the setting are saved with the game and survive a reload; the timer still always comes back paused, a page that goes out of sight still pauses it (overtime too), and seconds are still counted one tick at a time, never read from a clock. The record keeps the allowance of the current speaker (`total`) and the `base` seconds apart. Saved data is checked on the way back in: a carry must be a whole number from -3599 to 0 and belong to a player of the game, `remaining` must be at least -3599 (and below 0 only for a day timer with the switch on), and anything illegal falls back to no debt or a fresh timer.
- **Not an action.** A debt is not a game action: undoing game actions does not change it, a new game clears it, and `js/game/` knows nothing of it.

## Warnings (a moderator's marker, not a rule)

A **warning** (Persian: اخطار) is the moderator's reminder that a player broke a table rule. It is a **marker with a count and nothing more**. It is not part of the rules and not part of this engine: nothing in `js/game/` reads, writes or knows a warning (`GAME_SAVE_VERSION` stays `2`), it is not an action, and it is not in the undo history. It changes no rule, vote, quorum, outcome or timer, and **nothing happens automatically at any count**: the moderator decides what, if anything, follows. There are no penalties and no hooks for them.

- **The switch.** A setup switch, **Warnings**, with the same (i) help button as the other options, **on by default** (`settings.warnings`, a boolean). It is kept for the whole game and saved with it. With the switch off there is no warning button and no warning marker anywhere in the page, and the warning actions are ignored.
- **The count.** Each player has none or a whole number from 1 to 3 (`RULES.warnings.max` in `js/core/config.js`). They are kept as `gameState.warnings`, `{ playerId: count }`, and **only the non-zero entries are stored**: taking the last warning back removes the entry. Giving one at 3 is ignored; taking one back at 0 is ignored. The pure rules (give, take back, the limits 0 to 3, restore and prune) are in `js/ui/warningsModel.js`.
- **Who can get one.** Only a **living** player, and only while a game is on (not on the last screen, and not during the card reveal). Dead players have no buttons and no marker; the count a player had is simply unused (it is still there if an Undo brings them back to life).
- **The buttons.** In the players panel each living player's row has two buttons, at least 44 px each and 16 px apart: *take one back* (a cross, dashed outline, disabled at 0) and *give one* (the warning sign with a plus, disabled at 3), whose accessible names include the player's name. Between them the count is shown as that many warning signs (U+26A0 with the variation selector U+FE0F) with a text for screen readers such as "2 warnings". A polite toast confirms each change.
- **The marker.** Wherever a living player's name is shown to the table on the moderator screen, a player with warnings shows the same marker next to the name: the day vote list (and the second vote list), the defense list and the speaker line of the timer panel. The marker is a count and nothing else: it never shows or implies a role or any secret.
- **Not an action.** Undoing game actions does not change the warnings, and giving or taking back a warning is not undone by Undo. A new game (and leaving the reveal) clears them.
- **Saved and restored.** The warnings and the switch are saved with the game (app save version 7; an older record is ignored, as always). Saved data is checked on the way back in: only ids of **that game's players** with a whole count from 1 to 3 are kept and anything else is dropped; a missing or invalid switch comes back **on**.

## Error codes

Stable upper-case strings; the UI maps them to text.

| Code | From | Meaning |
| :--- | :--- | :--- |
| `INVALID_INPUT` | createGame | the argument is not a plain object (also the net for anything unforeseen) |
| `INVALID_NAMES` | createGame | `names` is not an array |
| `INVALID_PLAYER_COUNT` | createGame | fewer than 3 or more than 20 names |
| `INVALID_NAME` | createGame | a name is not a string, is empty after trimming, is longer than 24 characters or is only invisible marks |
| `DUPLICATE_NAME` | createGame | two names are the same after trimming and case folding |
| `GODFATHER_NOT_ALLOWED` | createGame | the godfather is on with fewer than 6 players |
| `INVALID_ROLES` | createGame | `roles` does not match `roleCounts` |
| `INVALID_RANDOM` | createGame | `random` is missing, not a function, throws, or returns a value outside `[0, 1)` |
| `INVALID_GAME` | applyAction, undo | `game` is not a game this engine can replay |
| `INVALID_ACTION` | applyAction | the action is not a plain object with a known `type` |
| `GAME_ENDED` | applyAction | the game has ended; only `undo` works |
| `WRONG_PHASE` | applyAction | the action does not belong to the current phase |
| `WRONG_STEP` | applyAction | a night action out of order, or for a step nobody is alive for |
| `STEP_ALREADY_DONE` | applyAction | that night step is already recorded (correct it through `undo`) |
| `UNKNOWN_PLAYER` | applyAction | `target` is not a player id |
| `TARGET_DEAD` | applyAction | the target is not alive |
| `TARGET_IS_MAFIA` | applyAction | `MAFIA_KILL` on a living mafia-team member (a mafia or the godfather) |
| `NIGHT_NOT_READY` | applyAction | `END_NIGHT` while a required step is still to be recorded |
| `SELF_SAVE_NOT_ALLOWED` | applyAction | the doctor saving himself against `doctorSelfSave` |
| `CANNOT_CHECK_SELF` | applyAction | the detective checking himself |
| `INVALID_TALLY` | applyAction | the tally is not legal (see "The vote"): in the second vote also a key that is not a defender |
| `NOTHING_TO_UNDO` | undo | the game has no actions |
| `INVALID_JSON` | deserializeGame | the text is not JSON |
| `INVALID_SAVE` | deserializeGame | not a string, not an object, wrong keys or `actions` not an array |
| `UNSUPPORTED_VERSION` | deserializeGame | the version is not `GAME_SAVE_VERSION` (a save of version 1 is refused too) |
| `INVALID_SETUP` | deserializeGame | the setup is not one `createGame` would build |
| `REPLAY_FAILED` | deserializeGame | an action does not replay, or is not in its normal form |

**The order of the checks in `applyAction`:** `INVALID_GAME`, `INVALID_ACTION`, `GAME_ENDED`, `WRONG_PHASE`; then for a night action the step (`STEP_ALREADY_DONE` or `WRONG_STEP`), `UNKNOWN_PLAYER`, `TARGET_DEAD`, for the mafia's kill `TARGET_IS_MAFIA`, and the self rules (`SELF_SAVE_NOT_ALLOWED`, `CANNOT_CHECK_SELF`); for `END_NIGHT` `NIGHT_NOT_READY`; for a vote `INVALID_TALLY`. A dead mafia-team member as a kill target is `TARGET_DEAD`, because the life check comes before the team check. **In `createGame`:** `INVALID_INPUT`, `INVALID_NAMES`, `INVALID_PLAYER_COUNT`, `INVALID_NAME` (every name before any duplicate), `DUPLICATE_NAME`, `GODFATHER_NOT_ALLOWED`, then `INVALID_ROLES` or `INVALID_RANDOM`.
