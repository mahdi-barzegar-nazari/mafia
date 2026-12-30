/**
 * English catalog. It has exactly the keys and placeholders of `fa.js` (tests/unit/i18n-html.test.mjs and
 * tests/unit/i18n-en.test.mjs check that). Values are plain text, never HTML; `{name}` marks a parameter.
 *
 * This is a party game, so the text is short, casual and second person, in the voice of the Persian text.
 * It is written for English, not translated word for word: placeholders move where English needs them,
 * and emoji stay exactly as they are in `fa.js`.
 *
 * Glossary: one English term per game idea, used everywhere. The brackets name the `fa.js` key that shows
 * the Persian original, so the two catalogs can be compared. Step 2 and later add their own terms here.
 *
 *   moderator ........ the person who runs the game and holds the phone (the narrator, "rawi" in Persian) (welcome.tagline, welcome.start.caption)
 *   game ............. one play of Mafia, from the first night to the last vote   (welcome.start.label)
 *   players .......... everyone who takes part, the moderator not counted          (setup.players.label)
 *
 * Terms of the rules engine (js/game/, docs/game-rules.md). The role names and the words of the setup, reveal and
 * game screens use them (the keys are in the brackets). The Persian term to use is written in Latin letters
 * (as "rawi" above), because tests/unit/i18n-en.test.mjs allows no Persian character in this file;
 * docs/game-rules.md has the same terms in Persian script. They stay the same everywhere.
 *
 *   mafia ............ the hidden minority; also the plain mafia role              (Persian: mafia)       (role.mafia.name)
 *   godfather ........ a mafia-team role the detective reads as innocent          (Persian: pedarkhande) (role.godfather.name)
 *   doctor ........... the town role that saves one player each night             (Persian: doktor)      (role.doctor.name)
 *   detective ........ the town role that checks one player each night            (Persian: kargah)      (role.detective.name)
 *   citizen .......... a town player with no special power                        (Persian: shahrvand)   (role.citizen.name)
 *   moderator ........ the person who runs the game, as above                     (Persian: rawi)        (morning.notes.show)
 *   eliminated ....... out of the game, by the night kill or by the vote          (Persian: hazf-shode)  (setup.revealDeath.label)
 *   deal ............. hand every player a secret role, face down                 (Persian: pakhsh)      (setup.deal)
 *
 * Terms of the game screens (step 3B; the keys are in the brackets):
 *
 *   night ............ the phase in which the mafia, doctor and detective act      (Persian: shab)        (game.heading.night)
 *   day .............. the phase of discussion that ends in the vote                (Persian: rooz)        (game.heading.day)
 *   vote ............. the day's ballot that can eliminate one player               (Persian: ray-giri)    (day.close)
 *   town ............. everyone who is not on the mafia team, as a side that wins   (Persian: shahrvandan) (ended.winner.town)
 *   undo ............. take the last move back                                      (Persian: vagard)      (game.undo)
 *
 * Terms of the vote (the quorum, the defense and the second vote; the keys are in the brackets):
 *
 *   quorum ........... the votes a player needs to count: half of the living players, rounded up
 *                                                                                  (Persian: hadd-e nesab) (day.quorum)
 *   defense .......... a player who reached the quorum speaks for himself before the second vote
 *                                                                                  (Persian: defa)        (defense.hint)
 *   defender ......... a player who defends himself                                (Persian: modafe)      (defense.list.aria)
 *   second vote ...... the vote among the defenders only                           (Persian: ray-giri-e dovom) (game.heading.revote)
 *   end the night .... the moderator's button that resolves the night              (Persian: payan-e shab) (night.end)
 *
 * Typography: ’ for apostrophes, “ ” for the quotes around a name in a list of names.
 */

export const en = {
    // ---- Document: <title> and meta description
    'meta.description': 'A moderator’s assistant for the Mafia party game: a web app, no install needed',
    'meta.title': 'Mafia - Party Game Moderator',

    // ---- App chrome: install button and install hint
    'install.aria': 'Install the app on your phone',
    'install.text': '⬇️ Install on your phone',
    'install.hint.ios': 'Share, then Add to Home Screen',
    'install.hint.firefoxAndroid': 'Menu, then Install / Add to Home screen',
    'install.hint.iosInApp': 'To install, open this page in Safari',
    'install.hint.close.aria': 'Dismiss install tip',

    // ---- Header bar
    'header.theme.label': 'Choose theme',

    // ---- Theme names
    'theme.default': '🌌 Galactic Neon',
    'theme.noir': '🕵️ Classic Noir',
    'theme.classic': '🎞️ Classic Cinema',
    'theme.emerald': '🌲 Emerald Forest',
    'theme.crimson': '🔥 Crimson Flame',
    'theme.sunset': '🌇 Sunset Mirage',
    'theme.cyber': '🤖 Cyberpunk',
    'theme.ocean': '🧊 Frozen Ocean',

    // ---- Name lists, plural units and time
    'names.pair': '{a} and {b}',
    'names.list.separator': '{a}, {b}',
    'names.list.last': '{a} and {b}',
    'time.minutes.one': '{count} minute',
    'time.minutes.other': '{count} minutes',
    'time.seconds.one': '{count} second',
    'time.seconds.other': '{count} seconds',
    'time.minutesAndSeconds': '{minutes} and {seconds}',

    // ---- Toasts
    'toast.updateReady': 'A new version is ready. Close the app and open it again.',

    // ---- Welcome screen
    'welcome.title': '🎭 Mafia',
    'welcome.tagline': 'A moderator’s assistant for the Mafia party game.',
    'welcome.start.aria': 'Start game',
    'welcome.start.label': 'Start game',
    'welcome.start.caption': 'One phone, in the moderator’s hands',
    'welcome.lang.aria': 'Language',
    'welcome.credit.author.aria': 'Creator’s page',
    'welcome.credit.author': 'Made by Mahdi',
    'welcome.credit.support.aria': 'Support the creator',
    'welcome.resume': 'Resume game',

    // ---- Setup screen
    'setup.title': 'Game settings',
    'setup.players.label': 'Number of players:',
    'setup.back': 'Back',
    'setup.error.players': 'You need {min} to {max} players!',
    'setup.limit.players': '{min} to {max} players',
    'setup.names.label': 'Player names:',
    'setup.limit.names': 'Up to {max} characters per name',
    'setup.player.default': 'Player {n}',
    'setup.player.placeholder': 'Player {n} name',
    'setup.player.aria': 'Name of player number {n}',
    'setup.doctorSave.label': 'The doctor may save themselves:',
    'setup.doctorSave.never': 'Never',
    'setup.doctorSave.once': 'Once',
    'setup.doctorSave.always': 'Always',
    'setup.godfather.label': 'Godfather',
    'setup.hint.godfatherMin': 'The godfather needs at least {min} players.',
    'setup.revealDeath.label': 'Reveal roles of eliminated players',
    'setup.defense.label': 'Defense before elimination',
    'setup.timers.label': 'Timers',
    'setup.timers.speak.label': 'Speaking time per player (seconds):',
    'setup.timers.defense.label': 'Defense time (seconds):',
    'setup.debt.label': 'Overtime debt',
    'setup.warnings.label': 'Warnings',
    'setup.limit.seconds': '{min} to {max} seconds',
    'setup.error.timerSpeak': 'Speaking time must be {min} to {max} seconds!',
    'setup.error.timerDefense': 'Defense time must be {min} to {max} seconds!',
    'setup.deal': 'Deal roles 🎭',
    'setup.error.nameEmpty': 'Player {n} needs a name!',
    'setup.error.nameTooLong': 'Player {n}’s name is longer than {max} characters!',
    'setup.error.nameDuplicate': 'Player {n}’s name is already taken. Each name can be used only once!',
    'setup.error.godfather': 'The godfather needs at least {min} players!',
    'setup.error.generic': 'Couldn’t deal the game. Check the settings and try again.',

    // ---- Modals: generic confirm
    'confirm.title': 'Confirm',
    'confirm.text': 'Are you sure?',
    'confirm.yes': 'Yes',
    'confirm.no': 'Cancel',
    'confirm.discard.title': 'Start a new game',
    'confirm.discard.text': 'Delete the unfinished game for good and start a new one?',

    // ---- Modals: help button and help modal
    'modal.info.close': 'Got it',
    'a11y.infoButton': 'About this option',

    // ---- Reveal screen: the roles are handed out one player at a time
    'reveal.progress': 'Player {n} of {total}',
    'reveal.gate.title': 'Hand the phone to {name}',
    'reveal.gate.show': 'I am {name}',
    'reveal.gate.hint': 'Tap only when the phone is in your own hands. No one else should see your role.',
    'reveal.back': 'Back',
    'reveal.live.gate': 'Player {n} of {total}: hand the phone to {name}',
    'reveal.live.card': 'Your role is showing.',
    'reveal.card.for': '{name}’s card',
    'reveal.card.team': 'Your team: {names}',
    'reveal.card.alone': 'You’re the only one on the mafia team.',
    'reveal.card.note': 'Once you’ve seen your role, hide it and pass the phone on.',
    'reveal.card.hide': 'Hide and pass on',
    'reveal.card.hideLast': 'Hide and hand back to the moderator',

    // ---- Roles: name and what each does
    'role.mafia.name': '🔪 Mafia',
    'role.mafia.does': 'Each night your team picks one player to eliminate. By day, act like a citizen.',
    'role.godfather.name': '🎩 Godfather',
    'role.godfather.does': 'You lead the mafia and pick a victim with your team each night. If the detective checks you, you look innocent.',
    'role.doctor.name': '🩺 Doctor',
    'role.doctor.does': 'Each night you can save one player from being eliminated.',
    'role.detective.name': '🔍 Detective',
    'role.detective.does': 'Each night you check one player, and the moderator tells you whether they’re mafia.',
    'role.citizen.name': '🙂 Citizen',
    'role.citizen.does': 'You have no special power. Find the mafia through discussion and votes.',

    // ---- The game screens: heading, live line and the shared chrome (players panel, undo, new game)
    'game.heading.night': 'Night {n}',
    'game.heading.morning': 'Morning after night {n}',
    'game.heading.day': 'Day {n}',
    'game.heading.defense': 'Day {n}: defense',
    'game.heading.revote': 'Day {n}: second vote',
    'game.heading.dusk': 'Day {n}: the vote result',
    'game.heading.ended': 'Game over · round {n}',
    'game.live.night': '{heading}. Now: {step}',
    'game.live.nightReady': '{heading}. Every role has acted: end the night when you’re ready.',
    'game.live.ended': '{heading} — {winner}',
    'game.continue': 'Continue',
    'game.undo': 'Undo',
    'game.newGame': 'New game',
    'game.error.generic': 'That didn’t work. Look at the screen and try again.',
    'game.error.selfSave': 'The doctor can’t save themselves any more.',
    'game.error.checkSelf': 'The detective can’t check themselves.',
    'game.players.title': 'Players',
    'game.player.alive': 'Alive',
    'game.player.dead': 'Eliminated',
    'warnings.count.one': '{count} warning',
    'warnings.count.other': '{count} warnings',
    'warnings.add.aria': 'Give a warning to {name}',
    'warnings.remove.aria': 'Take back a warning from {name}',
    'warnings.toast.added': 'Warning for {name}: {count} of {max}',
    'warnings.toast.removed': 'Warning taken back from {name}: {count} of {max}',
    'game.roles.show': 'Show roles',
    'game.roles.hide': 'Hide roles',
    'game.rules.title': 'Rules for this game',
    'game.rule.selfSave.never': 'The doctor can never save themselves.',
    'game.rule.selfSave.once': 'The doctor can save themselves once.',
    'game.rule.selfSave.always': 'The doctor can save themselves any night.',
    'game.rule.godfather.on': 'The godfather is in the game and looks innocent to the detective.',
    'game.rule.godfather.off': 'There is no godfather.',
    'game.rule.revealRole.on': 'The role of an eliminated player is announced.',
    'game.rule.revealRole.off': 'The role of an eliminated player stays secret.',
    'game.rule.defense.on': 'A player who reaches the quorum defends themselves, then there is a second vote.',
    'game.rule.defense.off': 'The player with the most votes (at least the quorum) is eliminated at once; a tie at the top goes to a defense and a second vote.',

    // ---- Night screen
    'night.step.mafia.name': 'Mafia team',
    'night.step.doctor.name': 'Doctor',
    'night.step.detective.name': 'Detective',
    'night.status.done': 'Done',
    'night.status.current': 'Now',
    'night.status.waiting': 'Waiting',
    'night.status.nobody': 'Nobody alive',
    'night.pause.mafia': 'No one on the mafia team is alive. Pause for a few seconds as if you were calling them, so the table can’t tell.',
    'night.pause.doctor': 'The doctor is out. Pause for a few seconds as if you were calling them, so the table can’t tell.',
    'night.pause.detective': 'The detective is out. Pause for a few seconds as if you were calling them, so the table can’t tell.',
    'night.do.mafia.plain': 'Wake the mafia team. They agree on ONE target.',
    'night.do.mafia.godfather': 'Wake the mafia team, godfather included. They agree on ONE target.',
    'night.do.doctor': 'Wake the doctor and ask who to save tonight.',
    'night.do.detective': 'Wake the detective and ask who to check tonight.',
    'night.do.hint': 'Tap one name, then confirm. Nothing is saved until you confirm.',
    'night.doctor.noSelf': 'The doctor can’t save themselves any more, so their name is missing from the list.',
    'night.targets.aria': 'Choose a target',
    'night.confirm.none': 'Pick a name first',
    'night.confirm': 'Confirm: {name}',
    'night.detective.title': 'Moderator only',
    'night.detective.mafia': '{name} is mafia.',
    'night.detective.innocent': '{name} is not mafia.',
    'night.detective.hint': 'Now signal the detective with a thumbs up or a thumbs down, as agreed at your table.',
    'night.end.instruction': 'Every role has acted. Press the button when the table is ready to wake up.',
    'night.end': 'End the night',

    // ---- Morning screen
    'morning.death': '{name} was eliminated in the night.',
    'morning.death.role': '{name} was eliminated in the night. Their role: {role}.',
    'morning.nobody': 'Nobody died tonight.',
    'morning.notes.show': 'Show moderator notes',
    'morning.notes.hide': 'Hide moderator notes',
    'morning.notes.empty': 'Nothing to note this time.',
    'morning.note.check.mafia': 'The detective checked {name}: mafia.',
    'morning.note.check.innocent': 'The detective checked {name}: not mafia.',
    'morning.note.saved': 'The doctor saved {name}, so nobody was eliminated.',

    // ---- Day screen: the vote
    'day.hint': 'Let the table talk, then count the raised hands and enter each player’s votes. Everyone can vote for as many players as they like.',
    'day.list.aria': 'Votes for each player',
    'day.quorum': 'A player needs {n} votes',
    'day.vote.minus': 'One fewer vote for {name}',
    'day.vote.plus': 'One more vote for {name}',
    'day.zeroHint': 'If nobody reaches the quorum, nobody is eliminated.',
    'day.close': 'Close the vote',
    'vote.reached': 'Quorum reached',

    // ---- The moderator timers (day and defense screens): an aid, nothing happens when the time is up
    'timer.aria.day': 'Speaking timer',
    'timer.aria.defense': 'Defense timer',
    'timer.speaker': 'Speaker {n} of {total}',
    'timer.start': 'Start',
    'timer.pause': 'Pause',
    'timer.resume': 'Resume',
    'timer.next': 'Next speaker',
    'timer.restart': 'Restart',
    'timer.up': 'Time is up',
    'timer.live.up': 'Time is up for {name}',
    'timer.live.over': 'Time is up for {name}. Overtime is counting.',
    'timer.overtime': 'Overtime',
    'timer.debt': 'Allowance {allowance} s, debt {debt} s',
    'timer.allDone': 'Everyone has spoken',

    // ---- Defense screen: the players who reached the quorum speak
    'defense.hint': 'Each player below now speaks in their own defense, in this order. When the speeches are done, go to the second vote.',
    'defense.list.aria': 'Players defending themselves',
    'defense.votes.one': '{count} vote',
    'defense.votes.other': '{count} votes',
    'defense.continue': 'Go to the second vote',

    // ---- Revote screen: the second vote, only among the defenders
    'revote.hint': 'Second vote: only the players who just defended themselves can get votes. Count the raised hands again.',
    'revote.rule': 'The top count wins only if it reaches the quorum and nobody shares it. Otherwise nobody is eliminated.',

    // ---- Dusk screen: the result of the vote
    'dusk.eliminated': '{name} was eliminated by the vote with {count} votes.',
    'dusk.eliminated.role': '{name} was eliminated by the vote with {count} votes. Their role: {role}.',
    'dusk.noQuorum': 'Nobody reached the quorum ({quorum} votes), so nobody is eliminated.',
    'dusk.tieAfterDefense': 'The second vote is tied at {count} votes: nobody is eliminated.',
    'dusk.belowQuorumAfterDefense': 'The top count in the second vote, {count}, is below the quorum ({quorum} votes): nobody is eliminated.',

    // ---- End of the game
    'ended.winner.town': 'The town wins',
    'ended.winner.mafia': 'The mafia wins',

    // ---- Help texts of the setup options
    'info.doctorSelfSave.title': '🩺 The doctor saving themselves',
    'info.doctorSelfSave.text': 'Decides whether the doctor can pick themselves during the night. “Never”: not at all. “Once”: one time in the whole game (the default). “Always”: any night.',
    'info.godfather.title': '🎩 Godfather',
    'info.godfather.text': 'A mafia role that the detective sees as innocent. The option stays off while there are too few players.',
    'info.revealRoleOnDeath.title': '🪪 Reveal the role of eliminated players',
    'info.revealRoleOnDeath.text': 'When on, a player who is eliminated (at night or by the vote) has their role announced to everyone. When off, only the elimination is announced and the role stays secret.',
    'info.timers.title': '⏱️ Timers',
    'info.timers.text': 'A speaking timer on the day screen and a defense timer on the defense screen, to help the moderator keep time. They change nothing in the game: when time is up the screen only says so, and you decide what happens next. The timer pauses by itself when you leave the app, and a reloaded game always comes back paused.',
    'info.defense.title': '🛡️ Defense before elimination',
    'info.defense.text': 'When on, every player who reaches the quorum in the first vote defends themselves, then everyone votes again among them. When off, a player who alone has the most votes (and at least the quorum) is eliminated at once; only a tie at the top goes to a defense and a second vote. The quorum is half of the living players, rounded up.',
    'info.debt.title': '⏳ Overtime debt',
    'info.debt.text': 'When on, the speaking timer on the day screen does not stop at 0: it keeps counting below zero, shown with a minus sign, until you pause it or press Next speaker. Whatever a player goes over their time becomes a debt that is taken off their own next turn (never below the shortest time the form accepts). Time they save pays the debt off first, and unused time is never stored. The defense timer is not affected, and nothing in the game itself changes.',
    'info.warnings.title': '\u26A0\uFE0F Warnings',
    'info.warnings.text': 'A warning is the moderator’s reminder that a player broke a table rule. With this on, every living player gets two buttons in the players list, one to give a warning and one to take it back (up to three), and the count shows next to the player’s name on the day screen, in the defense list and on the timer. It is only a marker: it changes no vote, outcome or timer, and nothing happens by itself at any count. Undo does not change warnings, and a new game clears them.'
};
