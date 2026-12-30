# Code map

Where to find what, and where to change it. How the parts connect is in [ARCHITECTURE](ARCHITECTURE.md), the rules behind the code in [CLAUDE.md](../CLAUDE.md), the fields in [DATA-FORMAT](DATA-FORMAT.md), the folders in [STRUCTURE](STRUCTURE.md).

`tests/docs.test.js` checks that every module and every public function is listed here.

## Where to change something

| I want to change | Go to |
|---|---|
| How work is laid out over a day | `layOut` and `layDay` in `scheduler.js` |
| What happens when a session is moved | `moveSession`, then `settle`, `candidate` and `join` in `scheduler.js` |
| The message after a move | `whereItWent` in `app.js` |
| Hours, leave, Ramadan and the Eids | `days.js`; the screen is `renderDays` and `periodRow` in `app.js` |
| Prayer times, cities, methods | `prayer.js`; the screen is `renderPrayers` |
| A new field in a plan | `normalize` in `store.js`, then [DATA-FORMAT](DATA-FORMAT.md#versions) |
| What can be typed to add a task | `parseQuickAdd` in `store.js`; for routines `parse` in `routines.js` |
| Templates for the week, busy times, routines | `TEMPLATES`, `BLOCK_PRESETS`, `ROUTINE_PRESETS` in `store.js` |
| Habits to stop: what is counted, when a pattern counts | `habits.js`; the screens are `habitRow` and `habitCard` in `app.js` |
| What the app learns or suggests | `adapt.js` |
| What to do about missed due dates | `newDates`, `moreTime` and `goFirst` in `adapt.js`; the window is `renderReplan` in `app.js` |
| The order of the stories, setting one aside | `order.js`; the window is `openOrder` and `drawOrder` in `app.js` |
| Earlier versions, and what is kept before a big change | `versions.js`; `keepVersion`, `undoable` and `goBack` in `app.js` |
| What happens on a new day | `newDay` in `app.js`, `closeDays` in `adapt.js` |
| A kind of material to import | `KINDS` in `importer.js`, and a symbol `k-NAME` in `index.html` |
| The Today screen | `renderToday`, `dayCard` with `nowLine` and `skyStrip`, `renderWeekStrip` in `app.js` |
| Day, week and month views | `calendar.js`; the list is `renderSchedule` in `app.js` |
| What is shown before a change is saved, and when | `effect` and `big` in `changes.js`; `conclude` and `ask` in `app.js` |
| Missed or half-finished sessions | `newDay`, `renderCheckIn`, `settleMissed` and `finishPart` in `app.js`; `partly` in `adapt.js` |
| The window Change today | `openAdjust` in `app.js` |
| The weekly review and its notice | `review.js` counts; `renderReview` and `lastWeekBanner` in `app.js` show it |
| Colours, light and dark | Variables at the top of `styles.css`; the choice in `theme.js`; how they were made in [DECISIONS](DECISIONS.md#how-the-colours-were-made) |
| How two devices are combined | `merge` in `store.js`, `receive` and `reconcile` in `app.js` |
| What is the same in all plans | `facts`, `fits` and `put` in `shared.js`; passing it on is `share` in `app.js` |
| Talking to GitHub, encryption | `vault.js`, and `githubSync` in `app.js` |
| Files on the computer | `autosave.js` |
| What works offline | `FILES` in `sw.js` |
| Which addresses the page may contact | Content-Security-Policy in `index.html` |

## Modules

Pure modules have no page and no storage, so they can be tested with Node.

### theme.js

`window.PlannerTheme`. Loads in the head, before the first drawing.

| Function | Does |
|---|---|
| `choice()` | `auto`, `light`, `dark` or `sun` |
| `set(choice)` | Saves and applies it |
| `apply()` | Sets `data-theme`; returns true for light |
| `sun(rise, set)` | Remembers sunrise and sunset for `sun` |

### prayer.js

`window.PlannerPrayer`. Pure.

| Function | Does |
|---|---|
| `METHODS`, `PLACES`, `NAMES` | Calculation methods, cities with their usual method, the prayers in order |
| `defaults()` | Settings from the device's time zone |
| `sun(iso, set, offset)` | Calculated times including sunrise |
| `calculate(iso, set, offset)` | The five prayers with the user's corrections |
| `forDate(iso, set, ramadan)` | The same as busy times: `[{ key, name, at, start, end }]` |

### days.js

`window.PlannerDays`. Pure.

| Function | Does |
|---|---|
| `OCCASIONS`, `YEARS`, `DAY_NAMES` | Ramadan and the Eids, their expected dates, names of weekdays |
| `dayPlan(iso, rules)` | **The hours of a date:** `{ on, start, end, budget, label, special, kind }` |
| `periodOn(iso, rules)` | The special time a date belongs to |
| `isRamadan(iso, rules)` | Whether prayers take longer |
| `dates(period, rules, today)` | When a special time is, now or next |
| `groups(week, weekStart, apart)` | Weekdays with the same hours together, for the rows on the screen |
| `spell(days, weekStart)` | `[0,1,2,3,4]` reads "Sun–Thu" |

### sky.js

`window.PlannerSky`. Pure.

| Function | Does |
|---|---|
| `stops(iso, set)` | Colours of a date by minute |
| `gradient(iso, set, lo, hi, angle)` | The same as a CSS gradient |
| `colorAt(iso, set, minute)` | One moment |
| `light(iso, set, minute)` | Sun or moon, and how high |

### routines.js

`window.PlannerRoutines`. Pure.

| Function | Does |
|---|---|
| `PRAYERS` | Prayers a routine can follow |
| `due(r, iso, rules)` | Whether it belongs on a date |
| `overdue(r, today, rules)` | The missed date of a rare routine that is still open |
| `timed(iso, rules)` | Routines of a date that have a time |
| `busy(iso, rules)` | Time they keep free |
| `agenda(iso, rules, today)` | Everything to show for a date |
| `status(r, iso)`, `stats(r, today, rules, days)` | Tick of a day; done, total and streak |
| `weekOf(iso, weekStart)` | First day of the week |
| `describe(r, prayerNames)` | "Every Sun, Tue at 18:00" |
| `parse(text, today)` | Typed text to a routine, or null |

### habits.js

`window.PlannerHabits`, `H` in `app.js`. Pure.

| Function | Does |
|---|---|
| `times(h)`, `wins(h)` | Every time it happened, and every time the user resisted, the oldest first |
| `budget(h, today, weekStart)` | With a limit: how much of it is used today or this week |
| `kept(h, today, weekStart)` | How many of the last 30 days or 8 weeks stayed within the limit |
| `goal(mins)` | The next round number of days without it |
| `stats(h, today, now)` | Time since the last one, the longest time before, counts |
| `span(mins)` | "12 days", "5 hours" |
| `pattern(h, today)`, `risky(h, today, now)` | Usual time and reason; whether that time is near |
| `on(h, iso)`, `weeks(h, today, count, weekStart)` | How often on a date; the picture of the last weeks |
| `reasons(h, usual)` | Reasons to pick from, the user's own first |

### scheduler.js

`window.PlannerEngine`, `E` in other files. Pure. Its first comment explains wishes.

| Function | Does |
|---|---|
| `generateSchedule(rules, queue, old, opts)` | **The planner.** `opts`: `today`, `nowMin`, `leaveMissed`, `free`, `moved`. Returns `{ days, unscheduled, id }` |
| `moveSession(rules, queue, schedule, id, to, opts)` | Puts a session somewhere and plans the rest around it |
| `wishHere(date, s, over)`, `release(s)` | Keeps a session where it is; gives it back |
| `homeOf(date, s)`, `newest(days)`, `workBefore(days, date, s)` | Parts of a wish: old place, order, work ahead of it |
| `findSlot(days, id)` | `{ day, slot }` |
| `blocksFor(iso, rules)` | Prayers, routines and busy times of a date |
| `prayerClash(iso, at, dur, rules)`, `inTheWay(rules, schedule, id, date, at, dur, isWork)` | What a time would run into |
| `speedOf(rules, track)` | Estimated minutes done per real minute |
| `missedSlots(schedule, today, nowMin)`, `lateItems(schedule, queue)` | What was missed; what finishes after its due date |
| `dayPlan(iso, rules)` | Short way to `PlannerDays.dayPlan` |
| `sortSlots(list)` | By time |
| `toMin`, `fmtTime`, `parseDuration`, `fmtDuration` | Times and lengths to text and back |
| `isoToDate`, `dateToIso`, `addDays`, `isoWeekday` | Dates |

### store.js

`window.PlannerStore`, `S` in other files. Pure.

| Function | Does |
|---|---|
| `normalize(raw, today)` | **Validates and converts every plan that comes in.** Throws if it is not one |
| `merge(local, remote, now)` | Two versions of one plan: `{ state, changed, push }` |
| `emptyState(today)`, `defaultRules(today)`, `isBlank(state)` | A new plan |
| `newTask(o)`, `newRoutine(o)`, `newHabit(o)`, `newPeriod(kind)`, `presetBlocks(key)` | The only ways to create these |
| `planQueue(state)` | Tasks with their story's dates and priority: what the planner gets |
| `storyProgress(state, id)`, `splitEvenly(total, parts)` | Stories |
| `parseQuickAdd(text, ctx)`, `parseDate(text, today)` | Typed text to a task or date |
| `toICS(state, now)` | Calendar file |
| `TEMPLATES`, `ROUTINE_PRESETS` | Starting points to pick from |
| `uid(prefix)`, `clone(x)` | Ids and copies |

### shared.js

`window.PlannerShared`, `F` in `app.js`. Pure. The keys are in [DATA-FORMAT](DATA-FORMAT.md#marks).

| Function | Does |
|---|---|
| `facts(state)` | Everything in a plan that has a mark: `{ key: value }` |
| `text(x)` | The same text for the same content, to compare two values |
| `isShared(key)` | True for what all plans share, false for tasks and stories |
| `look(state, was)`, `note(seen, state, now)` | Remember a plan; later mark what the user changed since |
| `give(from, to, common)` | **Passes on what is newer.** The one rule behind sharing and syncing |
| `ahead(from, to)` | Has `from` anything newer? |
| `takeBack(before, after, now)` | Makes Undo hold for ticks and entries, also where other copies already have them |
| `align(plans)` | Brings plans in line; returns those that changed, and whether to lay them out again |
| `adopt(from, to)` | Gives a plan the settings of another: new plans, imports |
| `differences(plans)`, `choose(plan, plans, now)` | Settings from before version 8 that differ, and the user's decision |

### adapt.js

`window.PlannerAdapt`, `A` in other files. Pure.

| Function | Does |
|---|---|
| `partly(slot, part, spent)` | Only a part of a session was finished: that part counts |
| `rules(state)` | **The rules to plan with:** the user's own plus what was learned |
| `pace(state)` | Real time per category: from the last 12 of at least 5 finished sessions, 0.6 to 1.6 |
| `load(state)` | Realistic share per weekday, 0.4 to 1. Two weak days in a row (under 60%) take 20% away, two good ones (90%) bring it back; three working days in a row do it for the whole week |
| `openDay(state, today)`, `closeDays(state, today, nowMin)` | Remember what was planned; close past days and free their open work |
| `suggest(state, today)` | `[{ key, text, label, apply }]` |
| `late(state)` | Tasks and stories that end after their due date |
| `newDates(state, opts, how)` | Way out: dates that fit, in the same order. `how`: `{ keep, closer }` |
| `moreTime(state, opts, kind)` | Way out: the least extra time that is enough, on the long days (`long`) or every day (`each`) |
| `goFirst(state, item, opts)` | Way out: one task or story before everything else, if that helps |
| `applyWay(state, way)` | Writes the chosen one into the plan |
| `firm(state)` | The real deadlines, which never move: `{ id: true }` |
| `laid(state, opts)` | A copy of the plan, laid out, to see what a change leads to |

### order.js

`window.PlannerOrder`, `O` in `app.js`. Pure.

| Function | Does |
|---|---|
| `list(state)` | The stories with open work in the order the planner takes them, those whose steps have their own dates, and those set aside |
| `arrange(state, want, opts)` | Tries another order, stories set aside or real deadlines on a copy: the new dates, what will be late, what cannot follow |
| `apply(state, plan)` | Writes a tried change into the plan |

### versions.js

`window.PlannerVersions`, `X` in `app.js`. The store is passed in by tests.

| Function | Does |
|---|---|
| `create(store)` | `list`, `keep`, `read`, `remove` and `tidy` for the versions on this device |
| `compare(now, then)` | What going back would bring back and take away |

### changes.js

`window.PlannerChanges`, `N` in `app.js`. Pure.

| Function | Does |
|---|---|
| `effect(before, after, today)` | What a change leads to: sessions that move, the last day before and after, due dates it misses, work it deletes |
| `big(fx, all)` | Whether to show that before it is saved |
| `name(before, after)` | What changed, in a few words |
| `settings(now, then)` | The settings that differ, by name |

### review.js

`window.PlannerReview`, `V` in `app.js`. Pure.

| Function | Does |
|---|---|
| `week(state, first, today)` | The week that begins on `first`: days, subjects, what was finished, routines, habits, and the week before |

### library.js

`window.PlannerLibrary`. The set of plans in browser storage.

| Function | Does |
|---|---|
| `create(storage)` | `index`, `list`, `read`, `write`, `setCurrent`, `remove`, `forget`, `key`, `INDEX` |
| `copies(plans)` | Older copies of a plan, never one with more progress |
| `diff(local, remote)` | `{ fetch, remove, announce }` for syncing the set |

### autosave.js

`window.PlannerAutosave`. Plan files in a folder, in Edge and Chrome.

| Function | Does |
|---|---|
| `create(onStatus)` | `supported`, `choose`, `restore`, `resume`, `stop`, `save`, `flush`, `trash` |
| `fileName(name, taken)` | A safe name that is still free |

### vault.js

`window.PlannerVault`. Encrypted named values in a private GitHub repository. Knows nothing about plans.

| Function | Does |
|---|---|
| `create(device, http)` | Connecting: `look`, `connect`, `resume`, `code`, `useCode`, `forget`, `repo`. Data: `changes`, `read`, `write`. Earlier versions: `history`, `readOld`. The two arguments are for tests |

Errors carry a `code`: `offline`, `key`, `missing`, `denied`, `public`, `conflict`, `busy`, `server`, `passcode`, `short`, `lost`, `damaged`, `format`, `repo`, `code`. What to do about them is in [OPERATIONS](OPERATIONS.md#when-something-goes-wrong).

### importer.js

`window.PlannerImporter`. Only `measure` and `fromDrop` need a browser.

| Function | Does |
|---|---|
| `KINDS`, `kindOf(name)` | Kinds of material and their file endings |
| `fromDrop(dt)`, `measure(entries, rules, progress)` | Files dropped on the page; their lengths |
| `countPdfPages` | Pages of a readable PDF, else 0 |
| `filesToTasks(files, grouping, rules)`, `textToTasks(text, rules, today)` | Tasks for the preview; text can be a list or CSV |

### calendar.js

`window.PlannerCalendar`. Draws, and reports through callbacks. Never changes state.

| Function | Does |
|---|---|
| `render(box, o)` | Day and week. Callbacks: `onMove`, `onOpen`, `onCreate`, `onRoutine` |
| `renderMonth(box, o)` | Month, with `onDay` |
| `load(x, most)` | The bar that shows how full a day is |
| `isDragging()` | True while a session is being dragged |

### app.js

Everything on the page. Exposes nothing. In this order:

| Part | Main functions |
|---|---|
| Helpers | `el`, `svg`, `icon`, `lazy`, `prettyDate` |
| State | `readPlan`, `persist`, `save`, `changed`, `inputsChanged`, `undoable`, `safely`, `conclude`, `ask`, `dropUndo`, `replan`, `clock` |
| Shared pieces | `colorOf`, `slotRow`, `show`, `setDone`, `finishSlot`, `finishPart`, `askPart`, `postponeSlot`, `moreTime`, `moveTo`, `whereItWent` |
| Session dialog | `openSlot`, `newSlot`, `slotHint` |
| Last-minute changes | `openAdjust`, `interrupt`, `extraTime`, `lighterDay`, `takeDayOff`, `takeDaysOff` |
| Notices and a new day | `renderBanners`, `newDay`, `renderCheckIn`, `settleMissed`, `recover` |
| Due dates that no longer fit | `lateBanner`, `openReplan`, `renderReplan`, `takeWay` |
| The order of the stories | `openOrder`, `reorder`, `moveStory`, `drawOrder`, `saveOrder`, `sortable` |
| Earlier versions | `keepVersion`, `keepDay`, `showVersions`, `versionRow`, `goBack`, `renderDeleted` |
| Due dates that move by themselves | `followDates`, `followedBanner` |
| Today | `renderToday`, `foldPast`, `renderWeekStrip`, `dayCard`, `nowLine`, `skyStrip`, `fitNames` |
| Habits to stop | `habitRow`, `habitCard`, `openHabit`, `openSlip`, `resisted`, `later` |
| Routines, suggestions | `renderRoutines`, `openRoutine`, `renderSuggestions`, `renderAdapt` |
| Calendar | `renderCalendar`, `renderSchedule`, `placedByUser`, `setView` |
| Looking back on a week | `renderReview`, `versus`, `openReview`, `lastWeekBanner` |
| Tasks and the pages of Settings | `renderPlanner`, `renderDays`, `periodRow`, `openDay`, `renderPrayers`, `renderTasks`, `renderStories`, `renderCategories` |
| Import | `importFiles`, `previewText`, `renderPreview` |
| Plans and files | `showPlan`, `addPlan`, `swapPlan`, `deletePlans`, `renderPlans`, `showFiles` |
| The same in all plans | `share`, `shareSoon`, `common`, `spread`, `chooseSettings`, `setApart`, `send` |
| Drawing | `renderAll`, `hidden`, `typing`, `whenIdle` |
| Screens and addresses | `TABS`, `PAGES`, `go`, `showScreen`, `address`, `switchTab`, `renderIndex` |
| Search | `findAll`, `drawFound`, `openFind`, `showGoal` |
| Buttons | `actions`: one entry per `data-action` in `index.html` |
| Sync | `startSync`, `receive`, `reconcile`, `syncPlan`, `githubSync`, `firebaseSync`, `wake`, `flush` |
| Notifications | `notifyStarts` |

`cloud` is the open connection. Both kinds offer `connect`, `get`, `set`, `getIndex`, `setIndex`, `check`, `watch`, `follow` and `close`, so everything above them is shared.
