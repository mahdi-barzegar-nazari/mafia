<div align="center">

# 🎭 Mafia PWA · مافیا

**An offline-first moderator assistant for the Mafia party game. One phone, in the moderator's hands.**
Persian (RTL) and English (LTR) UI · zero runtime dependencies · installable on Android and iOS

[![CI](https://github.com/mahdi-barzegar-nazari/mafia/actions/workflows/ci.yml/badge.svg)](https://github.com/mahdi-barzegar-nazari/mafia/actions/workflows/ci.yml)
[![Deploy](https://github.com/mahdi-barzegar-nazari/mafia/actions/workflows/deploy.yml/badge.svg)](https://github.com/mahdi-barzegar-nazari/mafia/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/github/license/mahdi-barzegar-nazari/mafia?style=flat-square)](./LICENSE)
[![PWA](https://img.shields.io/badge/PWA-offline--ready-5A0FC8?style=flat-square&logo=pwa&logoColor=white)](#offline-first-and-safe-updates)
[![Vanilla JS](https://img.shields.io/badge/vanilla-ES_modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](#architecture)
[![Dependencies: 0](https://img.shields.io/badge/runtime_dependencies-0-brightgreen?style=flat-square)](./package.json)
[![Support](https://img.shields.io/badge/support-buy_me_a_coffee-FFDD00?style=flat-square&logo=buymeacoffee&logoColor=black)](https://www.coffeete.ir/MahdiBN)

**[▶ Play the live demo](https://mahdi-barzegar-nazari.github.io/mafia/)**

</div>

---

## Overview

Mafia (مافیا) is the classic party game in which a hidden minority tries to eliminate the town before the town finds them out. This project is the **moderator's assistant**: one phone, held by the person who runs the game, with no accounts, room codes, servers or internet connection needed once the page has loaded.

It ships as native ES modules, a service worker and plain CSS, with no framework and no bundler.

> **Status: step 3 of 4: the game is playable.** The app shell of step 1 and the **rules engine** of step 2 (`js/game/`, `js/data/`; the rules are in [`docs/game-rules.md`](./docs/game-rules.md)) now have all their screens: the **setup form**, the **hand-off of the roles**, the **night** (the moderator wakes the mafia, the doctor and the detective in turn and records each choice), the **morning** (who was eliminated, and the moderator's notes behind a toggle), the **day** (a vote counted with a stepper per player, with a quorum), the **defense** and the **second vote**, the **dusk** (the result), the **end** (who won, every role), **undo** and **save and resume** at every step. Step 4 is the finish.

## What the app has

- **Welcome screen.** The name, a one-line tagline, the round play button, the language switch, the theme selector, the credit line and, behind a long press on the title, the version line.
- **Setup form.** The number of players (3 to 20), one name field per player (default «بازیکن N» / "Player N", at most 24 letters), the doctor's self-save rule (never, once, always), the godfather (off by default; the switch is disabled below 6 players and turns itself off if the count drops), whether the role of an eliminated player is announced, a help (i) button for each option, and "Deal roles". The engine checks the game; every refusal is shown as a sentence on the field that caused it. Names and options are not remembered between games.
- **Hand-off of the roles.** One player at a time: "Hand the phone to {name}", then "I am {name}" shows the role card (the role, a line on what it does, and, for the mafia team, who else is on it; the godfather's card says the detective sees him as innocent). "Hide and pass on" takes the card **out of the page** and moves to the next gate. The language is locked from the first gate on.
- **The night.** The three steps (mafia, doctor, detective) as a short list with a status each: done, now, waiting, or nobody alive (a step nobody is alive for is not skipped: a line tells the moderator to pause as if calling that role, so the table cannot tell). The current step says whom to wake and what to ask, then lists the players the rules allow (the mafia is offered only players who are not on its own team; the doctor's own name is missing when self-save is refused; the detective's never appears). Tapping a name only picks it; a separate "Confirm: {name}" records it. **The screen shows nothing about what was chosen** (the one exception is below), so a glance at the phone reveals nothing. **The night does not end by itself**: after the last step an **"End the night"** button appears, and only it goes to the morning. As soon as the detective's check is recorded a clearly marked moderator-only box says in plain words "{name} is mafia" or "{name} is not mafia" (the godfather reads as not mafia) and reminds the moderator to signal the detective with a thumbs up or down; it stays until the night ends, and is taken out of the page with it.
- **The morning.** The public announcement (who was eliminated, with the role only if the rules announce it, or "nobody died") and "Continue". What the detective learned (the godfather reads as innocent) and whether the doctor saved the target are moderator notes behind a "Show moderator notes" toggle: closed by default, closed again when the page goes out of sight or the phase changes, and **not in the page** while closed.
- **The day, the defense, the second vote and the dusk.** The vote is a list of the living with a minus, a count and a plus each. Everyone may vote for several players, so there is no total: each player gets from 0 to (living - 1) votes, "A player needs {n} votes" (the quorum, half of the living rounded up) is shown, and a player who reaches it is marked. "Close the vote" casts it. Nobody at the quorum: nobody is eliminated. With the **defense** option on (the default), everyone who reached the quorum goes to a defense screen (they speak in turn, outside the app) and then to a second vote among them only: a single top count at the quorum is eliminated, a shared top count or one below the quorum eliminates nobody. With the option off, a single top count at the quorum is eliminated at once and only a tie at the top goes to the defense. The dusk has one text for each outcome.
- **Timers (a moderator aid, not a rule).** A switch on the setup form (on by default) adds a speaking time per player and a defense time, 60 seconds each by default, 15 to 300 allowed. The day screen then has a compact timer for the living players in turn, and the defense screen one for the defenders (the speaking one is marked in the list): the name, "Speaker X of N", the countdown, and Start / Pause / Resume, Next speaker and Restart. When time is up the screen only says so: nothing in the game changes, no vote is blocked. An **Overtime debt** switch (off by default: the moderator opts in; day speeches only) lets the speaking timer go on below zero as `-MM:SS`; whatever a player goes over their time is taken off their own next turn (never below 15 seconds), spare time pays the debt first and unused time is never saved up. The defense timer always stops at 0. A running timer pauses when the page goes out of sight, and a reload brings it back at the same speaker and seconds, always paused. No sound, no vibration. The rules engine knows nothing of it.
- **Warnings (a moderator's marker, not a rule).** A switch on the setup form (on by default) gives each living player two buttons in the players panel: give a warning and take one back, up to 3. The count shows as warning signs next to the name in the players panel, on the day vote list, in the defense list and on the timer's speaker line. It is only a marker: it changes no vote, outcome or timer, nothing happens at any count, Undo does not change warnings and a new game clears them. It is saved with the game, and with the switch off there is no warning button or marker anywhere. The rules engine knows nothing of it.
- **The end.** Who won, and every player with the role and the mark; "New game" asks nothing now that the game is over.
- **Players panel, undo, new game.** Under every game screen: the players with an alive or eliminated mark (roles **hidden** until "Show roles", and out of the page again when the page goes out of sight or the phase changes), the rules of this game in a closed section, then two quiet buttons, **Undo** (takes the last move back; works from the end screen too) and **New game** (after a question). They sit below the content on purpose, so a finger does not hit them by accident.
- **A guard against the double tap.** For 800 ms after a role card is hidden the buttons of the game ignore presses, so a quick second tap on "Hide and pass on" cannot show the next role (or open the roles of the first night) to the person still holding the phone.
- **Save and resume.** Once a game is dealt it is saved after every hand-off and every move (`mafia_full_state_master`). The welcome screen shows "Resume game" only when a valid save exists; resuming a hand-off returns to the next player's gate, never straight to a card, and resuming a game in progress returns to the screen and, at night, the step the rules engine says, with nothing shown or picked. A damaged, tampered or older-version save is ignored.
- **Persian and English.** Persian is the default; English is one tap away on the welcome screen (see [Switch the language](#switch-the-language)). A person who chose English never sees the Persian page flash first.
- **8 themes**, one token system, dynamic viewport sizing (`100dvh`) and safe-area padding for edge-to-edge phones. Every colour comes from the theme tokens; only the colours that carry a meaning stay the same in every theme.
- **Offline-first and installable.** A versioned service worker precaches every shipped file; a one-line install hint covers the browsers that have no install button (iPhone, iPad, Firefox for Android).
- **Strict Content-Security-Policy.** No inline script and no inline style; the page is locked to its own origin.
- **A phase machine that mirrors the engine.** `welcome`, `setup` and `reveal`, then exactly the engine's phases (`night`, `morning`, `day`, `defense`, `revote`, `dusk`, `ended`), all wired through the same `dispatch` / `setPhase` / `commitState` seams the finished Spyfall app uses. After the reveal the app's phase is derived from the engine after every action and every undo, never kept separately.

## Quickstart

### Run locally

**Prerequisites:** Node.js 22 or newer. The app itself needs nothing else; ES modules only work over `http://`, not `file://`, so use the bundled dev server.

```bash
git clone https://github.com/mahdi-barzegar-nazari/mafia.git
cd mafia

npm run dev            # serves the source tree at http://localhost:8080 (service worker stays inert)
npm run build          # writes the deployable site to ./dist with a stamped service worker
npm run preview        # serves ./dist to test real offline caching
```

### Develop and test

```bash
npm install            # dev tooling only: ESLint, Prettier, Playwright (this also writes package-lock.json: commit it, CI runs `npm ci`)
npm test               # 1657 unit tests (built-in node:test, no dependencies): the app shell, the rules engine, the game screens, the moderator timers and the warnings
npx playwright install chromium
npm run test:e2e       # 463 real-browser tests of the production build: smoke test, offline first load (also a game with a night played), language switch (with the recorded Persian screens), themes, players-count field, confirm dialog, first paint, build line and its long-press reveal, install hint, the setup and the reveal, whole games played to the end (town and mafia wins, the doctor's save and self-save rules, votes that eliminate nobody, a defense and a second vote, the godfather in the notes, a dead doctor or detective), the mafia's target list, "End the night" with the detective's answer, undo and reload at every phase, hidden roles and notes, the double tap, a night and a vote with the keyboard only, the moderator timers (the day and defense timers on a paused fake clock, overtime debt, reload and page hide, timers off), the per-player warnings (the buttons, the markers on the day list, the defense list and the timer, the cap, reload, Undo, a new game, the switch off, a long name on the phone), and every game screen for 3, 8 and 20 players in all eight themes and both languages
npm run lint
```

Run the unit and the browser suites one after the other, not at the same time: the browser tests build the site and start servers of their own.

### Switch the language

On the welcome screen tap **English** (or **فارسی** to go back). The two buttons always sit in the same left-to-right order, each written in its own language, so you can find yours even when the page is in the other one. The choice is remembered on the device (`localStorage` key `mafia_lang`) and applies at the next visit too. Persian stays the default; the browser's language is never used to guess. Once a game is dealt, the language can only be changed outside the game (on the welcome screen): the reveal and the game screens do not offer the switch, and the app ignores a request to change the language while a game is on screen.

## Architecture

```text
.
├── index.html                 # semantic markup only; loads css/style.css and js/main.js
├── css/style.css              # design tokens, 8 themes, components, utility classes
├── js/
│   ├── main.js                # entry point: wires modules together in start-up order
│   ├── preinit.js             # classic <head> script: language and direction before the first paint (English users)
│   ├── app/                   # composition root: the action handler behind dispatch(), and wireApp()
│   ├── core/                  # config (rules, theme colours), state, storage, phase (setPhase, commitState), dispatch port, buildInfo (stamped version and hash)
│   ├── game/                  # the rules engine: roles table, rules, engine (night, vote, win, undo), vote decisions, view, save/load (pure; the UI uses it only through its public functions)
│   ├── ui/                    # rendering, setup form, the game screens and their pure models (night, vote, outcomes), the hand-off guard, event bindings, theme, language switch, toasts, focus trap, build line
│   ├── platform/              # wake lock, anti-zoom, install prompt and install hint, service worker registration
│   ├── data/                  # the role and night-step constants (roles.js)
│   ├── i18n/                  # translation core (t, language switching) and the Persian and English catalogs
│   └── utils/                 # text and random helpers (pure)
├── sw.js                      # service worker (versioned app-shell precache)
├── manifest.json              # PWA manifest
├── assets/                    # self-hosted Vazirmatn font, 192, 512 and padded maskable icons
├── scripts/                   # build.mjs (dist + SW and build-info stamping), serve.mjs (dev server)
├── tests/                     # unit (node:test) and e2e (Playwright)
└── .github/workflows/         # CI and GitHub Pages deployment
```

State lives in one object (`core/state.js`). Every user action becomes a `dispatch({ type, payload })` call, which mutates state, re-renders, and persists it. Modules call `dispatch` through a small port in `core/dispatch.js`; `app/wire.js` connects the real handler at start-up, so there are no import cycles (a unit test enforces it). A walkthrough of the modules, the layering rules, the list of files this project shares with Spyfall, and the known trade-offs is in [`docs/architecture.md`](./docs/architecture.md).

### Offline-first and safe updates

The service worker precaches every shipped file and serves it cache-first, so the app works with no connection. The classic risk of that strategy is users being stuck on an old version forever, so:

- `scripts/build.mjs` stamps `sw.js` with a **hash of all shipped files plus the `version` of `package.json`**. Any change, a version bump alone included, produces a new worker and a new cache; unchanged sources produce the same version.
- Precaching bypasses the HTTP cache, so a cache never mixes files from two builds.
- Old caches are deleted on activate. The app shows a toast when a new version has installed; it applies the next time the app is opened, so a game in progress is never interrupted.
- In a source checkout (`npm run dev`) the worker caches nothing, so local edits appear immediately.
- Every `localStorage` key of this app starts with `mafia_` and every cache with `mafia-`, so it can live on the same origin as another app of the same owner (the finished Spyfall app uses `spy_` and `spyfall-`) without touching its data.

### Which version is running

The welcome screen has one small, faint build line, the same in Persian and English: `v0.1.0 · 8f33eec`. It is hidden, so players never see it. **To see it, press and hold the title** (the heading at the top of the welcome screen, not a button) for about half a second: the line appears under the credit and hides itself again after 6 seconds (pressing and holding again while it shows gives it another 6). A quick tap or a scroll does nothing. The line is the `version` of `package.json` and the first 7 characters of the build hash, the same hash `scripts/build.mjs` stamps into `sw.js` as `VERSION` (the cache is named `mafia-shell-<hash>`). In a source checkout (`npm run dev`, nothing stamped) the line says just `dev`.

- **Where the number comes from.** `scripts/build.mjs` reads the version from `package.json` and the hash it has just computed, and writes both into `js/core/buildInfo.js` in the built site (the file in the repository keeps its `__APP_VERSION__` and `__BUILD_HASH__` placeholders, like `sw.js`). Nothing is fetched. The build refuses a `package.json` version that is not a plain `x.y.z` and fails if either placeholder is missing.
- **After an update.** The number tells you which build the open app is running. When a new version has been downloaded the app shows the "new version ready" toast, but the running page keeps its old files, so the **old number stays until the app is closed and opened again**.
- **How to bump it.** Edit `version` in `package.json` and add the entry to `CHANGELOG.md`. Nothing else: the version is part of the hash.

## Deployment

Pushes to `main` run [`deploy.yml`](./.github/workflows/deploy.yml): unit tests, then build, then publish `dist/` to GitHub Pages. One-time setup: **Settings → Pages → Source: GitHub Actions**. The workflows do not mention the repository name, so a renamed or forked repository needs no edit. CI and the deploy use `npm ci`, which needs a `package-lock.json`: run `npm install` once and commit the file it writes.

## Roadmap

- [x] Step 1: the app shell: infrastructure, welcome and setup placeholder, tests, documentation
- [x] Step 2: the rules engine: roles, night, vote, win, undo, save/load, tests, `docs/game-rules.md`; no screens
- [x] Step 3A: the setup form, the hand-off of the roles, save and resume
- [x] Step 3B: the night, morning, day, dusk and end screens, the players panel, undo, the hand-off guard. **The game is playable.**
- [x] Rules fix after the first playtest: the mafia cannot target its own team, the night ends with an explicit "End the night" (with the detective's answer shown during it), and the vote has a quorum, a defense and a second vote.
- [x] Step T1: simple timers, a moderator aid: a speaking timer on the day screen and a defense timer on the defense screen; the rules engine is untouched.
- [x] Step T2: overtime debt for the speaking timer: on the day screen the countdown goes below zero, and the overtime is taken off that player's next turn; a setup switch (off by default, opt-in), saved with the game; the defense timer is unchanged.
- [x] Step T3 (this version): per-player warnings, a moderator's marker with a count (up to 3) and no effect on the game; a setup switch (on by default), saved with the game, not part of Undo.
- [ ] Step 4: the finish (not started)

## Contributing

Bug reports and pull requests are welcome. See [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Support

This is a solo, spare-time project, maintained between classes and other work. If you enjoy it and want to help keep it going, you can [buy me a coffee ☕](https://www.coffeete.ir/MahdiBN).

## License

Released under the [MIT License](./LICENSE).

Made by [Mahdi Barzegar Nazari](https://github.com/mahdi-barzegar-nazari).
