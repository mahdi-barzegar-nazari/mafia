/**
 * Persian catalog: the default language and the last fallback of `t()`.
 *
 * A flat object of stable, dotted English keys grouped by screen. Values are plain text (never HTML);
 * `{name}` marks a parameter. The Persian default text inside index.html must equal the value here
 * (tests/unit/i18n-html.test.mjs checks it), so the first paint and the offline path never wait for JS.
 */

export const fa = {
    // ---- Document: <title> and meta description
    'meta.description': 'دستیار راوی برای بازی دورهمی مافیا - نسخه تحت وب، بدون نیاز به نصب',
    'meta.title': 'مافیا - دستیار راوی بازی دورهمی',

    // ---- App chrome: install button and install hint
    'install.aria': 'نصب برنامه روی گوشی',
    'install.text': '⬇️ نصب برنامه روی گوشی',
    'install.hint.ios': 'اشتراک‌گذاری، سپس «افزودن به صفحه اصلی»',
    'install.hint.firefoxAndroid': 'منو، سپس «نصب» یا «افزودن به صفحه اصلی»',
    'install.hint.iosInApp': 'برای نصب، این صفحه را در Safari باز کنید',
    'install.hint.close.aria': 'بستن راهنمای نصب',

    // ---- Header bar
    'header.theme.label': 'انتخاب پوسته',

    // ---- Theme names
    'theme.default': '🌌 نئون کهکشانی',
    'theme.noir': '🕵️ نوآر کلاسیک',
    'theme.classic': '🎞️ سینمای کلاسیک',
    'theme.emerald': '🌲 جنگل زمرد',
    'theme.crimson': '🔥 شعله سرخ',
    'theme.sunset': '🌇 میراژ غروب',
    'theme.cyber': '🤖 سایبرپانک',
    'theme.ocean': '🧊 اقیانوس یخی',

    // ---- Name lists, plural units and time
    'names.pair': '{a} و {b}',
    'names.list.separator': '{a} و {b}',
    'names.list.last': '{a} و {b}',
    'time.minutes.one': '{count} دقیقه',
    'time.minutes.other': '{count} دقیقه',
    'time.seconds.one': '{count} ثانیه',
    'time.seconds.other': '{count} ثانیه',
    'time.minutesAndSeconds': '{minutes} و {seconds}',

    // ---- Toasts
    'toast.updateReady': 'نسخه جدید برنامه آماده است. برنامه را ببندید و دوباره باز کنید.',

    // ---- Welcome screen
    'welcome.title': '🎭 مافیا',
    'welcome.tagline': 'دستیار راوی برای اداره‌ی بازی دورهمی مافیا.',
    'welcome.start.aria': 'شروع بازی',
    'welcome.start.label': 'شروع بازی',
    'welcome.start.caption': 'یک گوشی، در دست راوی',
    'welcome.lang.aria': 'زبان',
    'welcome.credit.author.aria': 'صفحه سازنده',
    'welcome.credit.author': 'ساخته شده توسط مهدی',
    'welcome.credit.support.aria': 'حمایت مالی از سازنده',
    'welcome.resume': 'ادامه‌ی بازی',

    // ---- Setup screen
    'setup.title': 'تنظیمات بازی',
    'setup.players.label': 'تعداد بازیکنان:',
    'setup.back': 'بازگشت',
    'setup.error.players': 'تعداد بازیکنان باید بین {min} تا {max} نفر باشد!',
    'setup.limit.players': 'بین {min} تا {max} نفر',
    'setup.names.label': 'نام بازیکنان:',
    'setup.limit.names': 'حداکثر {max} حرف برای هر نام',
    'setup.player.default': 'بازیکن {n}',
    'setup.player.placeholder': 'نام بازیکن {n}',
    'setup.player.aria': 'نام بازیکن شماره‌ی {n}',
    'setup.doctorSave.label': 'دکتر خودش را نجات دهد:',
    'setup.doctorSave.never': 'هرگز',
    'setup.doctorSave.once': 'یک بار',
    'setup.doctorSave.always': 'همیشه',
    'setup.godfather.label': 'پدرخوانده',
    'setup.hint.godfatherMin': 'پدرخوانده از {min} بازیکن به بالا ممکن است.',
    'setup.revealDeath.label': 'نقش حذف‌شده‌ها اعلام شود',
    'setup.defense.label': 'دفاع پیش از حذف',
    'setup.timers.label': 'زمان‌سنج',
    'setup.timers.speak.label': 'زمان صحبت هر بازیکن (ثانیه):',
    'setup.timers.defense.label': 'زمان دفاع (ثانیه):',
    'setup.debt.label': 'بدهی اضافه\u200cوقت',
    'setup.warnings.label': 'اخطار به بازیکنان',
    'setup.limit.seconds': 'بین {min} تا {max} ثانیه',
    'setup.error.timerSpeak': 'زمان صحبت باید بین {min} تا {max} ثانیه باشد!',
    'setup.error.timerDefense': 'زمان دفاع باید بین {min} تا {max} ثانیه باشد!',
    'setup.deal': 'پخش نقش‌ها 🎭',
    'setup.error.nameEmpty': 'نام بازیکن شماره‌ی {n} را بنویسید!',
    'setup.error.nameTooLong': 'نام بازیکن شماره‌ی {n} بیشتر از {max} حرف است!',
    'setup.error.nameDuplicate': 'نام بازیکن شماره‌ی {n} تکراری است؛ هر نام را فقط یک بار بنویسید!',
    'setup.error.godfather': 'پدرخوانده از {min} بازیکن به بالا ممکن است!',
    'setup.error.generic': 'بازی ساخته نشد. تنظیمات را بررسی کنید و دوباره امتحان کنید.',

    // ---- Modals: generic confirm
    'confirm.title': 'تایید',
    'confirm.text': 'مطمئن هستید؟',
    'confirm.yes': 'بله',
    'confirm.no': 'انصراف',
    'confirm.discard.title': 'شروع بازی تازه',
    'confirm.discard.text': 'بازی نیمه‌کاره برای همیشه پاک شود و بازی تازه شروع شود؟',

    // ---- Modals: help button and help modal
    'modal.info.close': 'متوجه شدم',
    'a11y.infoButton': 'راهنمای این گزینه',

    // ---- Reveal screen: the roles are handed out one player at a time
    'reveal.progress': 'بازیکن {n} از {total}',
    'reveal.gate.title': 'گوشی را به {name} بدهید',
    'reveal.gate.show': 'من {name} هستم',
    'reveal.gate.hint': 'فقط وقتی گوشی دست خودتان است دکمه را بزنید؛ نباید کسی دیگر نقش شما را ببیند.',
    'reveal.back': 'بازگشت',
    'reveal.live.gate': 'بازیکن {n} از {total}: گوشی را به {name} بدهید',
    'reveal.live.card': 'نقش شما نمایش داده شد.',
    'reveal.card.for': 'کارت {name}',
    'reveal.card.team': 'هم‌تیمی‌های شما: {names}',
    'reveal.card.alone': 'شما تنها عضو تیم مافیا هستید.',
    'reveal.card.note': 'نقش را که دیدید، پنهانش کنید و گوشی را به نفر بعدی بدهید.',
    'reveal.card.hide': 'پنهان کردن و ادامه',
    'reveal.card.hideLast': 'پنهان کردن و تحویل به راوی',

    // ---- Roles: name and what each does
    'role.mafia.name': '🔪 مافیا',
    'role.mafia.does': 'هر شب همراه هم‌تیمی‌هایتان یک نفر را برای حذف انتخاب می‌کنید. روز، خودتان را شهروند نشان دهید.',
    'role.godfather.name': '🎩 پدرخوانده',
    'role.godfather.does': 'رهبر مافیا هستید و هر شب همراه تیم یک نفر را حذف می‌کنید. اگر کارآگاه شما را بررسی کند، بی‌گناه دیده می‌شوید.',
    'role.doctor.name': '🩺 دکتر',
    'role.doctor.does': 'هر شب یک نفر را از حذف نجات می‌دهید.',
    'role.detective.name': '🔍 کارآگاه',
    'role.detective.does': 'هر شب یک نفر را بررسی می‌کنید و راوی می‌گوید مافیاست یا نه.',
    'role.citizen.name': '🙂 شهروند',
    'role.citizen.does': 'قدرت ویژه‌ای ندارید. با بحث و رأی‌گیری مافیا را پیدا کنید.',

    // ---- The game screens: heading, live line and the shared chrome (players panel, undo, new game)
    'game.heading.night': 'شب {n}',
    'game.heading.morning': 'صبح بعد از شب {n}',
    'game.heading.day': 'روز {n}',
    'game.heading.defense': 'روز {n}: دفاع',
    'game.heading.revote': 'روز {n}: رأی‌گیری دوم',
    'game.heading.dusk': 'روز {n}: نتیجه‌ی رأی‌گیری',
    'game.heading.ended': 'پایان بازی · دور {n}',
    'game.live.night': '{heading}. حالا نوبت: {step}',
    'game.live.nightReady': '{heading}. همه‌ی نقش‌ها کارشان را انجام دادند؛ هر وقت آماده بودید شب را تمام کنید.',
    'game.live.ended': '{heading}. {winner}',
    'game.continue': 'ادامه',
    'game.undo': 'واگرد',
    'game.newGame': 'بازی جدید',
    'game.error.generic': 'این کار انجام نشد. صفحه را ببینید و دوباره امتحان کنید.',
    'game.error.selfSave': 'دکتر دیگر نمی‌تواند خودش را نجات دهد.',
    'game.error.checkSelf': 'کارآگاه نمی‌تواند خودش را بررسی کند.',
    'game.players.title': 'بازیکنان',
    'game.player.alive': 'زنده',
    'game.player.dead': 'حذف‌شده',
    'warnings.count.one': '{count} اخطار',
    'warnings.count.other': '{count} اخطار',
    'warnings.add.aria': 'دادن اخطار به {name}',
    'warnings.remove.aria': 'پس\u200cگرفتن یک اخطار از {name}',
    'warnings.toast.added': 'اخطار برای {name}: {count} از {max}',
    'warnings.toast.removed': 'یک اخطار از {name} پس گرفته شد: {count} از {max}',
    'game.roles.show': 'نمایش نقش‌ها',
    'game.roles.hide': 'پنهان کردن نقش‌ها',
    'game.rules.title': 'قوانین این بازی',
    'game.rule.selfSave.never': 'دکتر نمی‌تواند خودش را نجات دهد.',
    'game.rule.selfSave.once': 'دکتر فقط یک بار می‌تواند خودش را نجات دهد.',
    'game.rule.selfSave.always': 'دکتر هر شب می‌تواند خودش را نجات دهد.',
    'game.rule.godfather.on': 'پدرخوانده در بازی هست؛ کارآگاه او را بی‌گناه می‌بیند.',
    'game.rule.godfather.off': 'پدرخوانده در بازی نیست.',
    'game.rule.revealRole.on': 'نقش بازیکن حذف‌شده اعلام می‌شود.',
    'game.rule.revealRole.off': 'نقش بازیکن حذف‌شده اعلام نمی‌شود.',
    'game.rule.defense.on': 'بازیکنی که به حد نصاب برسد از خودش دفاع می‌کند و بعد رأی‌گیری دوم برگزار می‌شود.',
    'game.rule.defense.off': 'بازیکنی که بیشترین رأی را دارد (دست‌کم به‌اندازه‌ی حد نصاب) همان لحظه حذف می‌شود؛ اگر چند نفر در صدر مساوی باشند، دفاع و رأی‌گیری دوم برگزار می‌شود.',

    // ---- Night screen
    'night.step.mafia.name': 'تیم مافیا',
    'night.step.doctor.name': 'دکتر',
    'night.step.detective.name': 'کارآگاه',
    'night.status.done': 'انجام شد',
    'night.status.current': 'اکنون',
    'night.status.waiting': 'در انتظار',
    'night.status.nobody': 'کسی زنده نیست',
    'night.pause.mafia': 'کسی از مافیا زنده نیست. چند ثانیه مکث کنید، انگار مافیا را صدا می‌زنید تا میز چیزی نفهمد.',
    'night.pause.doctor': 'دکتر زنده نیست. چند ثانیه مکث کنید، انگار دکتر را صدا می‌زنید تا میز چیزی نفهمد.',
    'night.pause.detective': 'کارآگاه زنده نیست. چند ثانیه مکث کنید، انگار کارآگاه را صدا می‌زنید تا میز چیزی نفهمد.',
    'night.do.mafia.plain': 'تیم مافیا را بیدار کنید. آن‌ها باید روی فقط یک نفر توافق کنند.',
    'night.do.mafia.godfather': 'تیم مافیا را بیدار کنید، پدرخوانده هم. همه‌شان باید روی فقط یک نفر توافق کنند.',
    'night.do.doctor': 'دکتر را بیدار کنید و بپرسید امشب چه کسی را نجات دهد.',
    'night.do.detective': 'کارآگاه را بیدار کنید و بپرسید امشب چه کسی را بررسی کند.',
    'night.do.hint': 'یک نام را انتخاب کنید و تأیید بزنید. تا تأیید نکنید چیزی ثبت نمی‌شود.',
    'night.doctor.noSelf': 'دکتر دیگر نمی‌تواند خودش را نجات دهد، برای همین نامش در فهرست نیست.',
    'night.targets.aria': 'انتخاب هدف',
    'night.confirm.none': 'اول یک نفر را انتخاب کنید',
    'night.confirm': 'تأیید: {name}',
    'night.detective.title': 'فقط برای راوی',
    'night.detective.mafia': '{name} مافیاست.',
    'night.detective.innocent': '{name} مافیا نیست.',
    'night.detective.hint': 'حالا با شست بالا یا شست پایین به کارآگاه نشان دهید، همان‌طور که سر میز قرار گذاشته‌اید.',
    'night.end.instruction': 'همه‌ی نقش‌ها کارشان را انجام دادند. وقتی میز آماده‌ی بیدار شدن است، دکمه را بزنید.',
    'night.end': 'پایان شب',

    // ---- Morning screen
    'morning.death': '{name} در شب حذف شد.',
    'morning.death.role': '{name} در شب حذف شد. نقش او: {role}.',
    'morning.nobody': 'در شب کسی نمرد.',
    'morning.notes.show': 'نمایش یادداشت‌های راوی',
    'morning.notes.hide': 'پنهان کردن یادداشت‌های راوی',
    'morning.notes.empty': 'این بار چیزی برای یادداشت نیست.',
    'morning.note.check.mafia': 'کارآگاه {name} را بررسی کرد: مافیاست.',
    'morning.note.check.innocent': 'کارآگاه {name} را بررسی کرد: مافیا نیست.',
    'morning.note.saved': 'دکتر {name} را نجات داد، برای همین کسی حذف نشد.',

    // ---- Day screen: the vote
    'day.hint': 'بگذارید میز صحبت کند، بعد دست‌های بالا رفته را بشمارید و رأی هر نفر را وارد کنید. هر کس می‌تواند به چند نفر رأی بدهد.',
    'day.list.aria': 'رأی هر بازیکن',
    'day.quorum': 'هر بازیکن به {n} رأی نیاز دارد',
    'day.vote.minus': 'یک رأی کمتر برای {name}',
    'day.vote.plus': 'یک رأی بیشتر برای {name}',
    'day.zeroHint': 'اگر کسی به حد نصاب نرسد، کسی حذف نمی‌شود.',
    'day.close': 'بستن رأی‌گیری',
    'vote.reached': 'به حد نصاب رسید',

    // ---- زمان‌سنج‌های راوی (صفحه‌ی روز و دفاع): یک کمک است، با تمام شدن زمان هیچ اتفاقی نمی‌افتد
    'timer.aria.day': 'زمان‌سنج صحبت',
    'timer.aria.defense': 'زمان‌سنج دفاع',
    'timer.speaker': 'سخنران {n} از {total}',
    'timer.start': 'شروع',
    'timer.pause': 'توقف',
    'timer.resume': 'ادامه',
    'timer.next': 'نفر بعدی',
    'timer.restart': 'از اول',
    'timer.up': 'زمان تمام شد',
    'timer.live.up': 'زمان {name} تمام شد',
    'timer.live.over': 'زمان {name} تمام شد؛ اضافه\u200cوقت شروع شد',
    'timer.overtime': 'اضافه\u200cوقت',
    'timer.debt': 'سهم زمان {allowance} ثانیه، بدهی {debt} ثانیه',
    'timer.allDone': 'همه صحبت کردند',

    // ---- Defense screen: the players who reached the quorum speak
    'defense.hint': 'هر یک از بازیکنان زیر به‌ترتیب از خودش دفاع می‌کند. وقتی دفاع‌ها تمام شد، به رأی‌گیری دوم بروید.',
    'defense.list.aria': 'بازیکنانی که از خود دفاع می‌کنند',
    'defense.votes.one': '{count} رأی',
    'defense.votes.other': '{count} رأی',
    'defense.continue': 'رفتن به رأی‌گیری دوم',

    // ---- Revote screen: the second vote, only among the defenders
    'revote.hint': 'رأی‌گیری دوم: فقط به بازیکنانی که از خودشان دفاع کردند می‌شود رأی داد. دست‌های بالا رفته را دوباره بشمارید.',
    'revote.rule': 'بیشترین رأی فقط وقتی برنده است که به حد نصاب برسد و کس دیگری هم‌رأی او نباشد. در غیر این صورت کسی حذف نمی‌شود.',

    // ---- Dusk screen: the result of the vote
    'dusk.eliminated': '{name} با {count} رأی حذف شد.',
    'dusk.eliminated.role': '{name} با {count} رأی حذف شد. نقش او: {role}.',
    'dusk.noQuorum': 'کسی به حد نصاب ({quorum} رأی) نرسید؛ پس کسی حذف نشد.',
    'dusk.tieAfterDefense': 'در رأی‌گیری دوم رأی‌ها با {count} رأی مساوی شد؛ کسی حذف نمی‌شود.',
    'dusk.belowQuorumAfterDefense': 'بیشترین رأی در رأی‌گیری دوم {count} بود و به حد نصاب ({quorum} رأی) نرسید؛ کسی حذف نمی‌شود.',

    // ---- End of the game
    'ended.winner.town': 'شهروندان برنده شدند',
    'ended.winner.mafia': 'مافیا برنده شد',

    // ---- Help texts of the setup options
    'info.doctorSelfSave.title': '🩺 نجات خود دکتر',
    'info.doctorSelfSave.text': 'تعیین می‌کند دکتر در شب‌ها بتواند خودش را نجات دهد یا نه. «هرگز»: هیچ‌وقت. «یک بار»: در کل بازی فقط یک بار (پیش‌فرض). «همیشه»: هر شب.',
    'info.godfather.title': '🎩 پدرخوانده',
    'info.godfather.text': 'یک نقش مافیایی که کارآگاه او را بی‌گناه می‌بیند. اگر بازیکنان کم باشند، این گزینه غیرفعال می‌ماند.',
    'info.revealRoleOnDeath.title': '🪪 اعلام نقش حذف‌شده‌ها',
    'info.revealRoleOnDeath.text': 'وقتی روشن است، با حذف یک بازیکن (در شب یا با رأی‌گیری) نقش او برای همه اعلام می‌شود. وقتی خاموش است، فقط حذف شدنش اعلام می‌شود و نقشش پنهان می‌ماند.',
    'info.timers.title': '⏱️ زمان‌سنج',
    'info.timers.text': 'یک زمان‌سنج صحبت در صفحه‌ی روز و یک زمان‌سنج دفاع در صفحه‌ی دفاع، برای کمک به راوی در نگه‌داشتن وقت. این زمان‌سنج‌ها چیزی را در بازی تغییر نمی‌دهند: وقتی زمان تمام شود صفحه فقط همین را نشان می‌دهد و تصمیم بعدی با شماست. با رفتن از برنامه، زمان‌سنج خودش متوقف می‌شود و بازیِ دوباره‌بازشده همیشه متوقف برمی‌گردد.',
    'info.defense.title': '🛡️ دفاع پیش از حذف',
    'info.defense.text': 'وقتی روشن است، هر بازیکنی که در رأی‌گیری اول به حد نصاب برسد از خودش دفاع می‌کند و بعد دوباره بین آن‌ها رأی‌گیری می‌شود. وقتی خاموش است، بازیکنی که تنها بیشترین رأی را دارد (و دست‌کم به حد نصاب رسیده) همان لحظه حذف می‌شود؛ فقط اگر چند نفر در صدر مساوی باشند، دفاع و رأی‌گیری دوم برگزار می‌شود. حد نصاب نصف بازیکنان زنده است، به بالا گرد شده.',
    'info.debt.title': '⏳ بدهی اضافه\u200cوقت',
    'info.debt.text': 'وقتی روشن است، زمان\u200cسنج صحبت در صفحه\u200cی روز در صفر نمی\u200cایستد؛ با علامت منفی به شمارش ادامه می\u200cدهد تا شما آن را متوقف کنید یا «نفر بعدی» را بزنید. هر چه صحبت یک بازیکن از زمان تعیین\u200cشده بیشتر شود، به\u200cعنوان بدهی از نوبت بعدی خودش کم می\u200cشود (البته نه کمتر از کوتاه\u200cترین زمانی که فرم می\u200cپذیرد). زمانی که صرفه\u200cجویی کند اول بدهی را صاف می\u200cکند و هیچ زمان استفاده\u200cنشده\u200cای ذخیره نمی\u200cشود. زمان\u200cسنج دفاع تغییری نمی\u200cکند و چیزی در خود بازی عوض نمی\u200cشود.',
    'info.warnings.title': '\u26A0\uFE0F اخطار به بازیکنان',
    'info.warnings.text': 'اخطار یادآوری راوی است که بازیکنی قانون میز را رعایت نکرده. وقتی این گزینه روشن است، کنار هر بازیکن زنده در فهرست بازیکنان دو دکمه هست، یکی برای دادن اخطار و یکی برای پس\u200cگرفتن آن (حداکثر سه اخطار)، و تعداد اخطارها کنار نام بازیکن در صفحه\u200cی روز، در فهرست دفاع و در زمان\u200cسنج دیده می\u200cشود. اخطار فقط یک نشانه است: رأی، نتیجه و زمان\u200cسنج را تغییر نمی\u200cدهد و در هیچ تعدادی خودکار اتفاقی نمی\u200cافتد. «واگرد» اخطارها را تغییر نمی\u200cدهد و بازی جدید آن\u200cها را پاک می\u200cکند.'
};
