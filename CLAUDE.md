# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Generic time planner: a static, dependency-free web app (vanilla JS, no build step, no package.json) that schedules a task list into the user's available hours. GitHub Pages serves it from `master` / root, so pushing to `master` deploys. `index.html` and `sw.js` must stay at the root, with relative asset paths.

`docs/README.md` says what is documented where: `USER-GUIDE.md` (every feature, for users), `DEVELOPING.md` (the process of a change, recipes, finding a fault), `REQUIREMENTS.md` (what the user asked for and which test protects it), `STRUCTURE.md` (folders, repositories, where a new file goes), `CODE-MAP.md` (which function to change), `DATA-FORMAT.md` (every field and storage key), `DECISIONS.md` (why), `OPERATIONS.md` (going live, sync problems, moving), `TESTING.md`, `HISTORY.md`, and `LESSONS.md` (read "Planning and state" before changing the scheduler). `tests/docs.test.js` fails when a function, field, key or folder is missing from them. Skills in `.claude/skills/`: `build-plan-file` (make a plan file) and `change-planner-app` (change the app). The repo is public: never commit personal plans, links, room IDs or Firebase config, nor the owner's real hours, city or habits in examples, tests or docs.

Keep it generic: no built-in courses, categories or personal routines in the code. Presets belong in `TEMPLATES` / `BLOCK_PRESETS` in `store.js`, full plans in `examples/`.

## Commands

```bash
python -m http.server 5500                      # serve (service worker and sync need http, not file://)
node --test                                     # all tests
node --test --test-name-pattern="merge"         # tests matching a name
node --check frontend/app.js                    # syntax check; app.js has no unit tests
bash .claude/skills/change-planner-app/check-live.sh   # after a push: compare the live site with the commit
```

There is no linter. Tests load the browser scripts by setting `global.window = {}` before `require`.

## Architecture

`frontend/theme.js` → `window.PlannerTheme` loads in the head, before the styles, so the page never flashes in the wrong colours. The other scripts load in this order at the end of the page, each an IIFE in ES5 style:

1. `frontend/prayer.js` → `window.PlannerPrayer`: prayer times from the sun's position, for the device's time zone. Pure. Checked against aladhan.com to within 2 minutes.
2. `frontend/days.js` → `window.PlannerDays`: the hours of a date (`dayPlan`), special times of the year, and a table of Ramadan and Eid dates. Pure.
3. `frontend/sky.js` → `window.PlannerSky`: the colours of the sky at a place and date. Pure.
4. `frontend/routines.js` → `window.PlannerRoutines`: which routines fall on a date and when, their history, and quick-add parsing. Pure.
5. `frontend/habits.js` → `window.PlannerHabits`: habits to stop; counts, longest time, usual time and reason. Pure. Never touches the schedule.
6. `frontend/scheduler.js` → `window.PlannerEngine`: time math, availability, `generateSchedule`. Pure.
7. `frontend/store.js` → `window.PlannerStore`: defaults, presets, `normalize` (validation and migrations), sync `merge`, quick-add parsing, `.ics`. Pure.
8. `frontend/shared.js` → `window.PlannerShared`: what all plans have in common, when each of these facts was last changed, and passing the newest on. Pure. `store.js` needs it for `normalize` and `merge`, so load both.
9. `frontend/adapt.js` → `window.PlannerAdapt`: what the plan learns, day rollover, suggestions, rescuing late work. Pure.
10. `frontend/review.js` → `window.PlannerReview`: a week in numbers, for the Review view. Pure. Stores nothing: everything is counted from sessions, `history`, routines and habits.
11. `frontend/library.js` → `window.PlannerLibrary`: the set of plans in localStorage, `diff` for syncing that set, and `copies` for finding older copies of a plan. Takes the storage as an argument, so it is testable.
12. `frontend/autosave.js` → `window.PlannerAutosave`: writes each plan to its own JSON file in a picked folder (File System Access API). One-way; files are matched by the `planId` inside them, and files it does not recognise are never changed. `trash` moves a deleted plan's file to the subfolder "Deleted plans".
13. `frontend/vault.js` → `window.PlannerVault`: encrypted named values in a private GitHub repository. Knows nothing about plans; reports conflicts instead of merging. Tested in `tests/vault.test.js` with a pretend GitHub.
14. `frontend/importer.js` → `window.PlannerImporter`: folders, files, CSV and pasted text to tasks. New material types are one entry in `KINDS`, with a symbol `k-NAME` in `index.html`. Only file measuring touches the browser.
15. `frontend/calendar.js` → `window.PlannerCalendar`: day and week view with drag and resize, the month grid, and the bars that show how full a day is. Reports through callbacks and never changes state.
16. `frontend/app.js`: the `state` object (the open plan), rendering, dialogs, localStorage, sync. Exposes nothing.

Buttons use `data-action` (looked up in the `actions` map in `app.js`), `data-tab`, or `data-part` for the sections of the Planner tab. Build DOM with `el()`, never `innerHTML`: titles and notes can come from imports or the cloud.

New frontend files must be added to `FILES` in `sw.js`, or offline mode breaks.

### Drawing

- Only the visible tab is drawn. `renderToday`, `renderSchedule`, `renderRoutines` and `renderPlanner` begin with `if (hidden(NAME)) return;`, and `switchTab()` draws a tab that is out of date. Code that needs a tab's elements must switch to it first.
- A plan can have hundreds of days and tasks. Put what is inside a `<details>` into `lazy(box, body)`, which builds it when it is opened.
- The interface is neutral; colour stands for the sky, a subject, now (`--now`) or done (`--done`). `colorOf(slot)` gives the class `c0`–`c7` (story, else category; `c7` grey for events), which sets `--c`, `--tint` and `--ink`. Colours are variables in `:root` (dark) and `[data-theme="light"]`; `--btn` and `--well` change on cards. Quiet things get a quiet colour, never `opacity` on text. How the subject colours were made is in `docs/DECISIONS.md`.
- `theme.js` sets `.home-screen` in the iPhone app, where the clock is always white: what lies behind it must stay dark.
- Symbols are `<symbol>`s in `index.html`, used through `icon("i-NAME")`.

### State (version 9)

`{ version, planId, rev, updatedAt, notes, notesMt, dirty, apart, marks, history, rules, stories, queue, schedule }`, one per plan. Each is stored under `time_planner_plan_<planId>`, with the index in `time_planner_plans`. `study_planner_app_v1`/`_v2` are single-plan leftovers: read once, never written. The other `study_planner_*` keys (theme, view, sync) are from the app's first name; renaming them would reset people's settings. Code that writes a plan to storage must also call `files.save(plan)` (`persist()` does). Switch plans only through `showPlan()`, which pushes pending edits and drops the old plan's Undo.

- `queue` (tasks; `min1x` = estimated minutes) and `rules` are inputs; `schedule` (days of slots) is output that the user also edits directly.
- `rules.week` (usual hours per weekday), `rules.periods` (leave, events, Ramadan, the Eids; one entry each, with hours per weekday inside) and `rules.days` (one changed day) are described at the top of `days.js`. The most specific wins.
- A story is only a grouping, with a colour: its steps are ordinary tasks with `storyId`. The scheduler never sees stories; always pass it `planQueue(state)`, which applies the story's dates and priority to its steps.
- Slot times are `at` + `dur` in minutes from the day's midnight. `at` can exceed 1440 for sessions after midnight that belong to the previous day's window.
- `slot.itemId` links to a task, never by title. `slot.credit` is how much of the task's `min1x` the slot covers, so finished work survives changes of pace, budget or duration.
- All data from storage, files or the cloud must pass through `normalize()`. A new field has to be added there or it is silently dropped. Create tasks with `newTask()`.
- Routines live in `rules.routines` with their own `log` per date (`v`: 1 done, -1 skipped, 0 neither; `mt` for merging). They are never tasks or slots.
- Habits to stop live in `rules.habits`. Their log has one entry per time, under its own id, so entries from two devices never collide. A removed entry stays with `off: true`. Never drop real entries by age: the longest time would become wrong.
- `slot.est` is the time the estimate gave a finished session, set in `setDone()`; comparing it with `dur` is how the real pace is learned. `history` holds planned and done minutes per day.
- For a format change, raise `VERSION` and add a step to `MIGRATIONS` in `store.js`. Older app versions refuse newer data, and sync stops rather than overwrite it.

To change state: mutate it, then `changed()` (save and render). Use `inputsChanged()` for rules and tasks, which replans at once or, when `rules.auto` is off, sets `dirty`. While a Planner field has focus, `whenIdle()` holds back updates from outside, because the fields edit `state` directly. Use `undoable()` for anything that removes or replans (inside it, `inputsEdited()` replaces `inputsChanged()`). Undo puts the whole plan back, so `persist()` takes the offer away at the next change. Set `slot.mt` via `touch()` when changing `done` or `comment`.

### What all plans share

Settings, routines, habits, events and finished sessions belong to the person, not to a plan. Every plan still holds its own copy, so files, sync and exports stay complete, and no plan needs another one.

- `state.marks` says when the user last changed each fact, also when it was removed. **The newest change wins**, whatever plan or device it comes from, so the order in which news arrives does not matter. `give`, `align` and `merge` all use this one rule.
- `save()` finds out by itself what changed: it compares with `seen`, the plan at the last save. So set `seen = F.look(state)` whenever `state` is replaced by something the user did not type (opening, receiving), or it is taken for their edit. Undo needs nothing: it is a change like any other.
- Ticks and habit entries have no mark but their own `mt`. Set it with `later(entry)`, so that a change is always newer than what it changes. Undo gives them a new time too (`takeBack`), or the copy in another plan would bring them back.
- `share()` brings the plans in line and lays out those that changed. It raises no `rev`: an old copy of a plan must not beat newer tasks from another device because a setting reached it.
- Tasks and stories have marks too, but go only to the same plan on other devices (`isShared`). Task edits, order, stories and placed sessions never pass from plan to plan. Keep it that way: the user sees one plan and cannot notice what happens to the tasks of another.
- A finished session counts in another plan only for the same step: same id and same title.
- A setting that is new in `rules` belongs in `RULES` in `shared.js`, unless it describes one plan.
- `apart` keeps a plan out of all this. Settings that differed before version 8 have no marks: `differences()` lists them, and nothing changes until the user has chosen (`spread`).
- Whatever puts other contents into a plan (import, earlier version) goes through `swapPlan`, which keeps events and finished work.

### Scheduling

- **The plan is a function of tasks, rules, finished sessions, events and wishes**, never of how it looked before. That makes every change reversible, and the tests check it. Do not patch other slots to make room; change an input and call `generateSchedule`.
- A **wish** is where the user put a session (`slot.wish`; its fields are at the top of `scheduler.js`). `slot.pinned` says that the session is placed by it now. Events have `itemId: ""`, `pinned: true` and no wish. `E.moveSession` makes a wish, `E.wishHere` keeps a session where it is, `E.release` drops one. `wish.home` holds the place and length the planner had given it, so putting it back restores both. Only a move by the user may change a wish: what the planner adds, such as another part of the task joined to the session, is worked out each time (`grown`) and not stored.
- `generateSchedule` keeps finished sessions and events in place, puts placed sessions at their wish or the nearest free time, and lays out the rest from now. Then `settle()` releases placed sessions that stand where the planner would have them anyway, and `join()` gives work that was cut off back to its session once there is room. Work with no free time within three years is returned in `unscheduled`, not dropped.
- Busy time includes blocks and slots of the neighbouring days, because windows can cross midnight.
- Task order: priority, due date, list order. `balanced` mode gives each category its own lane and picks the one with the least time so far.
- A session moved later on its own day leads: later work, and the parts of its task beyond `wish.before`, wait for it that day (in `balanced` mode, within its category). Nothing waits across days, or one session placed next week would stop the plan. Changing its length also changes its `credit`, so the difference is planned elsewhere; finishing early keeps the credit.
- The session in progress keeps its start when the plan is laid out again; if something takes part of its time, it ends there. Placed work gives way to events, is dropped with its task, and counts as missed once it is over. Missed sessions of today stay (`leaveMissed`) until the user reschedules or takes the day off, unless work finished in another plan covers them. Last night's hours still count after midnight (`clock()`).
- Prayers (`rules.prayer`) are always on and come out of `blocksFor` with `prayer: true`. They win over placed sessions; only events and finished sessions may overlap them. They take longer in Ramadan (`rules.prayer.ramadan`).
- What a move does is said by comparing the plan before and after (`whereItWent()` in `app.js`), so the message is never a guess.
- Always schedule with `A.rules(state)`, not `state.rules`: it adds the learned `pace` per category and `load` per weekday. They are computed each time and never stored. Convert between minutes and credit with `speedFor(track)`.
- `newDay()` closes past days (`A.closeDays`) and replans. It does nothing while typing, with a dialog open, with `rules.auto` or `rules.learn` off, or until a synced plan has been compared with the server (`cloud.fresh`).
- Due dates never move by themselves: some are real deadlines. When they no longer fit, `A.late()` lists them, and the ways out in `adapt.js` (`newDates`, `moreTime`, `goFirst`) are laid out on a copy first, so the window can say what each leads to. New dates keep the order of the old ones, because that is the order of the work.
- What the user set is changed only by an accepted suggestion or way out, inside `undoable()`. New automatic behaviour has to follow that line.
- Timed routines come out of `blocksFor` with `routine: id`, after prayers. Up to 3 hours long, they move behind a prayer; longer ones (sleep, a job) may run over it.
- `dirty` with `rules.auto` on means "lay out again when opened" (`settle()`): used after migrations and imports.
- `task.from` means "not before" and is how postponing works.

### Sync

`cloud` in `app.js` is the open connection, made by `githubSync()` or `firebaseSync()`. Both offer the same functions (`connect`, `get`, `set`, `getIndex`, `setIndex`, `check`, `watch`, `follow`, `close`); `receive`, `reconcile`, `announce` and `startSync` are shared, so fix merging there and not in one of them.

GitHub: `data/index.bin` lists the plans, `data/p-<planId>.bin` holds one each, `data/key.json` the data key locked with the passcode. A save names the version it is based on; on a conflict, `set` merges the newer version in and tries again. Every save is a commit, so it waits 5 seconds for a pause in the edits, and `changes()` polls every 20 seconds. Failed saves stay in `unsent` and go out with the next poll. The GitHub key is stored encrypted in IndexedDB, never in localStorage.

All `*.github.io/NAME` sites of one account share browser storage. Keep the Content-Security-Policy in `index.html` strict, load no other third-party code, and never clear storage or caches that belong to another app.

Firebase: in the Firestore collection `timetables`, `ROOM~index` lists the plans and `ROOM~p~<planId>` holds one plan each; the document `ROOM` is from single-plan versions and is only read. The Firebase SDK is loaded from the CDN only when connecting. Only the open plan has a live listener; the others are merged on connect and when the index changes.

- `merge` (the same for both) takes the plan from the newer side (`rev`, then `updatedAt`), then everything that has a mark by its own newest change (`give`), and comments, routine ticks and the notes by their own time. It only pushes back when it added something, which prevents ping-pong between devices.
- A session finished on one device while the other moved it to another day goes back to the day it was done, and the plan is marked `dirty` so it is laid out again.
- Plans are matched by `planId`; different ids are different plans and never merge. What they share goes through `share()`, a second after news has arrived. Migrated v1 plans all share the id `"v1"`, so two devices that migrated the same plan do merge.
- Deleted plans stay in the index as markers, and `diff` lets the newest add or delete win. A plan edited after it was deleted elsewhere is kept.
- A plan still blank when the device joins a room is dropped in favour of the cloud's plans.
- Firestore's own cache is deliberately unused: localStorage is the offline copy. The flush/wake listeners work around iOS Safari suspending background tabs.
