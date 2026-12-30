# Requirements

What was asked for, where it lives, and what checks it. New wishes are added here, so later changes do not undo them by accident.

Text in `code` in the last column is the name of a test, or its beginning. "Browser" means a check in a real browser as described in [TESTING](TESTING.md). `tests/docs.test.js` makes sure that the named tests exist.

## Ground rules

| Requirement | Where | Checked by |
|---|---|---|
| Free, now and later: no paid service, no server | GitHub Pages and a private repository; see [DECISIONS](DECISIONS.md) | |
| Generic: any plan, no built-in courses or habits | Presets in `store.js` only | Reading what is committed |
| Personal data never becomes public | [OPERATIONS](OPERATIONS.md#keep-the-private-files-safe) | Reading and scanning before each push |
| Folders are clear and match the names of the repositories | [STRUCTURE](STRUCTURE.md) | `docs: every folder and file at the top of the repository` |
| Everything is written down in Markdown, to be read again in later chats | [Index](README.md) | `docs: every link leads somewhere`, `docs: the code map lists exactly` |
| How to use it and how to develop it are written down, step by step | [USER-GUIDE](USER-GUIDE.md), [DEVELOPING](DEVELOPING.md), **Settings → User guide** | `docs: every link leads somewhere`, `docs: the app leads to the guide` |
| Easy to use: any change, and the app does the rest | `inputsChanged()` | Browser |
| Works on a computer and an iPhone, offline too | `sw.js`, `styles.css` | Browser at phone width; a real iPhone only by the user |
| Can become a phone app later | No framework, relative paths | |

## Days and times

| Requirement | Where | Checked by |
|---|---|---|
| Work week Sunday to Thursday by default, changeable | `defaultRules`, `TEMPLATES` | `weekdays with the same hours are shown as one row` |
| Days in simple terms: usual week, Friday and Saturday, annual leave, special events | `days.js` | `days off are skipped, and one-day changes win` |
| One entry per special time, with clear names | `rules.periods` | `version 6 plans: split-up entries become one period each` |
| Ramadan and the Eids predicted, and correctable | `YEARS` in `days.js` | `Ramadan and the Eids are found for every year` |
| Prayer times always on, exact for the place, and adjustable | `prayer.js` | `prayer times match published ones` |
| Nothing is ever planned during a prayer | `blocksFor` | `nothing is ever planned during a prayer, all year round` |
| More time around prayers in Ramadan | `rules.prayer.ramadan` | `in Ramadan there is time for suhoor` |
| Hours can run past midnight | `at` beyond 1440 | `last night's hours still count after midnight` |

## Planning

| Requirement | Where | Checked by |
|---|---|---|
| One subject after another by default; sharing time is a choice | `rules.mode` | `balanced mode shares time` |
| Big goals split into steps | Stories | `stories: steps inherit dates and priority` |
| Changing hours or tasks rearranges everything | `inputsChanged()` | `changing a prayer time or its length moves the plan` |
| After a change of settings, replan on request, with the result of each way shown first | `openReplan`, `newDates`, `moreTime` | `replan: due dates move only as far as needed`, `replan: finds the least extra time`; browser |
| Make a huge change easily: one subject before another, or in its place | `openOrder`, `order.js` | `order: two subjects change places`, `order: one subject can take the place of another`, `order: with random plans`; browser, mouse and finger |
| Replanning can happen by itself, if the user wants that | `followDates` | `replan: what is unticked as a real deadline is remembered`; browser |
| Protection from wrong decisions: go back to a good version | `versions.js`, `goBack` | `versions: one a day`, `versions: going back says what returns`; browser, with a reload |
| One notice for one cause, not one per due date | `lateBanner` | Browser |
| Moving a session moves what comes after it that day | `wish`, `waitFor` | `moving the first session later moves the work after it too` |
| A change that is taken back leaves no trace | [CLAUDE.md](../CLAUDE.md), "Scheduling" | `moving a session and putting it back gives exactly`, `random changes taken back step by step` |
| Nothing stays cut in two without reason | `join` | `work cut off a session the user moved comes back` |
| No work disappears silently | `unscheduled` | `nothing is silently dropped` |
| The app says where a session went, and why | `whereItWent()` | Browser |
| Late changes are easy, in one place: busy, less, more time, not today, days off | `openAdjust`, `lighterDay`, `takeDaysOff`, `postponeSlot` | `a day off moves placed sessions away`; browser |
| Changing something without fear: see it first, undo it, or go back later | `conclude`, `ask`, `changes.js` | `changes: a change is measured before it is saved`, `changes: a change is called by its name`; browser |
| Not everything gets finished: a part of a session counts, the rest is planned again | `partly`, `finishPart` | `changes: half of a session counts` |
| Missed work sorts itself out, and one question asks how it went | `newDay`, `renderCheckIn`, `settleMissed` | `changes: missed work of this morning gets a new time today`; browser, with a reload |
| The plan becomes lighter after hard days | `load` in `adapt.js` | `changes: three weak days in a row` |
| Nothing is lost if the device refuses to save or a plan is damaged | `persist`, `recover` | Browser |

## Every day

| Requirement | Where | Checked by |
|---|---|---|
| Daily, weekly, monthly and yearly routines | `routines.js` | `routines fall on the right days` |
| Count a bad habit: how often, and the days since the last time | `habits.js`, `habitCard` | `habits: counts the time since the last one`; browser |
| Count resisted urges, and allow a limit instead of zero | `wins`, `budget` in `habits.js` | `habits: a resisted urge is counted apart`, `habits: a limit counts today or this week`; browser |
| See it in the calendar and on Today | `dayInfo`, `habitRow` | Browser |
| Look back on a week without having to remember it | `review.js`, `lastWeekBanner` | `review: a running week is compared with the same days`; browser |
| Its history is never lost, on any device | `shared.js` | `habits: entries made on two devices while apart are all kept`, `shared: two devices with several plans`; two versions in a browser |
| The app adapts by itself and never gets the user stuck | `adapt.js`, `newDay()` | `adapt: a finished day is recorded once` |
| What the user typed changes only when they agree | Suggestions with Undo | `adapt: suggestions appear only with enough evidence` |
| Folders, videos, books, CSV and lists become tasks | `importer.js` | `import: files by file or by folder` |

## Plans and safety

| Requirement | Where | Checked by |
|---|---|---|
| Several plans side by side; old ones stay | `library.js` | `library: plans are stored side by side` |
| A change of settings counts at once in all plans, also in later ones | `share`, `shared.js` | `shared: a setting changed in one plan counts in all of them at once`; browser |
| Events and finished work are the same in all plans that have them, without loss or conflict | `give` in `shared.js` | `shared: two devices with several plans, offline now and then` |
| What cannot be seen from the open plan is not changed in another: tasks, order, placed sessions | `fits` in `shared.js` | `shared: deleting a task or changing it in one plan touches no other plan` |
| A new course or a new version of a plan never costs settings or progress | `addPlan`, `swapPlan` | `shared: a new plan takes the settings over`; browser |
| One named JSON file per plan, always up to date | `autosave.js` | `plan files get safe, unique names`; browser |
| Importing the same plan again updates it | Import dialog | Browser |
| Every change is saved at once | `persist()` | Browser, with a reload |
| Progress reaches the other device by itself | `githubSync` | `merge: offline edits are pushed`; two devices in a browser |
| Plans cannot be read by strangers | `vault.js` | `vault: a second device reads what the first one wrote` |
| Older plans keep working | `MIGRATIONS` | `v1 plans migrate with progress` |

## Look

| Requirement | Where | Checked by |
|---|---|---|
| Good colours, and a real dark mode | `styles.css`, `theme.js` | Contrast script |
| A colour per subject, freely chosen | Stories, categories | `every story has a colour` |
| Easy to find the way: few places, plain names, always a way back | `go`, `showScreen`, `PAGES` in `app.js` | Browser: addresses, Back, reload, search, keyboard, in two sizes |
| Common things in few steps: adding and searching from every screen | `#addDialog`, `findAll` | Browser |
| Modern, with some depth, but calm | Variables in `styles.css` | Pictures in both themes; contrast script |
| A good icon on the iPhone | `icon.svg`, `icon-180.png` | Pictures from 180 down to 29 pixels |
| Friendly to look at and quick | Today: sky, timeline, week strip | Pictures of every screen; speed script |

What is still open is in [STATUS](STATUS.md#known-problems).
