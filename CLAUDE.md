# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Purpose

Generic time planner: a static, dependency-free web app (vanilla JS, no build step, no package.json) that schedules a task list into the user's available hours. GitHub Pages serves it from `master` / root, so **pushing to `master` deploys**. `index.html` and `sw.js` must stay at the root, with relative asset paths.

**This repository is public.** Never commit personal plans, links, room IDs or Firebase config, nor the owner's real hours, city or habits in examples, tests, docs or pictures.

Keep it generic: no built-in courses, categories or personal routines in the code. Presets belong in `TEMPLATES` / `BLOCK_PRESETS` in `store.js`, full plans in `examples/`.

## Working rules

- At the start of a task, read `docs/STATUS.md`. Open other documents only when the task needs them; `docs/README.md` says which one.
- When a change affects behaviour, setup, structure or a decision, update the related document in the same commit.
- Before finishing a task, update `docs/STATUS.md`, so that a new chat can continue from it.
- Work on `master` in small commits with clear messages (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`). **No new branch unless the owner asks.** Run the tests before committing.
- Never push, force-push, merge or rewrite the history unless the owner asks. One yes covers one push.
- Put new files where `docs/STRUCTURE.md` says they belong. No stray files at the top.
- When a task of several steps comes up a second time, suggest a skill for it. When the steps of a skill are outdated, correct the skill.
- Search for the relevant part of a large file (`frontend/app.js`, `tests/planner.test.js`) instead of reading all of it.

## Commands

```bash
python -m http.server 5500                      # serve (service worker and sync need http, not file://)
node --test                                     # all tests
node --test --test-name-pattern="merge"         # tests matching a name
node --check frontend/app.js                    # syntax check; app.js has no unit tests
bash .claude/skills/change-planner-app/check-live.sh   # after a push: compare the live site with the commit
```

There is no linter. Tests load the browser scripts by setting `global.window = {}` before `require`.

## Where to read

| Question | Document in `docs/` |
|---|---|
| What is going on, what is next | `STATUS.md` |
| How the parts connect, modules, sync | `ARCHITECTURE.md` |
| Which function to change | `CODE-MAP.md` |
| Fields, storage keys, format versions | `DATA-FORMAT.md` |
| Recipes, the process of a change | `DEVELOPING.md` |
| What the user asked for, and its test | `REQUIREMENTS.md` |
| Before changing the scheduler | `LESSONS.md`, "Planning and state" |

Skills: `change-planner-app` and `build-plan-file`. `tests/docs.test.js` fails when a function, field, key, module or folder is missing from the documents.

## Rules of the code

Scripts are IIFEs in ES5 style on `window`, loaded in the order given in `docs/ARCHITECTURE.md`. New frontend files must be added to `FILES` in `sw.js`, or offline mode breaks.

Buttons use `data-action` (looked up in the `actions` map in `app.js`) or `data-tab`. On the screen a story is called **goal**, the tab `planner` **Tasks**, `schedule` **Calendar** and `data` **Settings**; the old names stay in the code and the data. Build DOM with `el()`, never `innerHTML`: titles and notes can come from imports or the cloud.

### Drawing

- Every screen has an address (`#/calendar`, `#/settings/hours`). Go there with `go(path)`; `showScreen` shows it, and Back works by itself. A new page of Settings is a `<div class="page" id="page-NAME">` and an entry in `PAGES`, which also puts it on the overview and into the search.
- Only the visible tab is drawn. `renderPlanner` draws both Tasks and the pages of Settings, because they share fields. `renderToday`, `renderSchedule`, `renderRoutines` and `renderPlanner` begin with `if (hidden(NAME)) return;`, and `switchTab()` draws a tab that is out of date. Code that needs a tab's elements must switch to it first.
- A plan can have hundreds of days and tasks. Put what is inside a `<details>` into `lazy(box, body)`, which builds it when it is opened.
- Sizes, radii and depth are variables in `:root` (`--t1`–`--t4`, `--s1`–`--s6`, `--r1`–`--r3`, `--d1`–`--d3`): 1 lies on the page, 2 can be pressed, 3 floats. One accent (`--accent`, indigo) marks what can be pressed or is chosen. Otherwise colour stands for the sky, a subject, now (`--now`) or done (`--done`). `colorOf(slot)` gives the class `c0`–`c7` (story, else category; `c7` grey for events), which sets `--c`, `--tint` and `--ink`. Colours are variables in `:root` (dark) and `[data-theme="light"]`; `--btn` and `--well` change on cards. Quiet things get a quiet colour, never `opacity` on text. How the subject colours were made is in `docs/DECISIONS.md`.
- `theme.js` sets `.home-screen` in the iPhone app, where the clock is always white: what lies behind it must stay dark.
- Symbols are `<symbol>`s in `index.html`, used through `icon("i-NAME")`.

### State (version 10)

`{ version, planId, rev, updatedAt, notes, notesMt, dirty, apart, marks, history, rules, stories, queue, schedule }`, one per plan. Each is stored under `time_planner_plan_<planId>`, with the index in `time_planner_plans`. `study_planner_app_v1`/`_v2` are single-plan leftovers: read once, never written. The other `study_planner_*` keys (theme, view, sync) are from the app's first name; renaming them would reset people's settings. Code that writes a plan to storage must also call `files.save(plan)` (`persist()` does). Switch plans only through `showPlan()`, which pushes pending edits and drops the old plan's Undo.

- `queue` (tasks; `min1x` = estimated minutes) and `rules` are inputs; `schedule` (days of slots) is output that the user also edits directly.
- `rules.week` (usual hours per weekday), `rules.periods` (leave, events, Ramadan, the Eids; one entry each, with hours per weekday inside) and `rules.days` (one changed day) are described at the top of `days.js`. The most specific wins.
- A story is only a grouping, with a colour: its steps are ordinary tasks with `storyId`. The scheduler never sees stories; always pass it `planQueue(state)`, which applies the story's dates and priority to its steps.
- Slot times are `at` + `dur` in minutes from the day's midnight. `at` can exceed 1440 for sessions after midnight that belong to the previous day's window.
- `slot.itemId` links to a task, never by title. `slot.credit` is how much of the task's `min1x` the slot covers, so finished work survives changes of pace, budget or duration.
- All data from storage, files or the cloud must pass through `normalize()`. A new field has to be added there or it is silently dropped. Create tasks with `newTask()`.
- Routines live in `rules.routines` with their own `log` per date (`v`: 1 done, -1 skipped, 0 neither; `mt` for merging). They are never tasks or slots.
- Habits to stop live in `rules.habits`. Their log has one entry per time, under its own id, so entries from two devices never collide. A removed entry stays with `off: true`. Never drop real entries by age: the longest time would become wrong. An entry with `won` is a resisted urge: `times()` and `on()` leave it out.
- `slot.est` is the time the estimate gave a finished session, set in `setDone()`; comparing it with `dur` is how the real pace is learned. `history` holds planned and done minutes per day.
- For a format change, raise `VERSION` and add a step to `MIGRATIONS` in `store.js`. Older app versions refuse newer data, and sync stops rather than overwrite it.

To change state: mutate it, then `changed()` (save and render). Use `inputsChanged()` for rules and tasks, which replans at once or, when `rules.auto` is off, sets `dirty`. While a Planner field has focus, `whenIdle()` holds back updates from outside, because the fields edit `state` directly. Use `undoable()` for anything that removes or replans (inside it, `inputsEdited()` replaces `inputsChanged()`). Undo puts the whole plan back, so `persist()` takes the offer away at the next change. For a big change, pass what is about to happen as its third argument (such as "changing the order"): the plan from before is then kept under Earlier versions (`versions.js`), on this device only. Set `slot.mt` via `touch()` when changing `done` or `comment`.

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
- What a change leads to is worked out before it is saved (`changes.js`): a big one asks first, a small one says what moved and offers Undo. So every change goes through `inputsChanged()` or `undoable()`.
- What a move does is said by comparing the plan before and after (`whereItWent()` in `app.js`), so the message is never a guess.
- Always schedule with `A.rules(state)`, not `state.rules`: it adds the learned `pace` per category and `load` per weekday. They are computed each time and never stored. Convert between minutes and credit with `speedFor(track)`.
- `newDay()` closes past days (`A.closeDays`) and replans. It does nothing while typing, with a dialog open, with `rules.auto` or `rules.learn` off, or until a synced plan has been compared with the server (`cloud.fresh`).
- Due dates move by themselves only with `rules.autoDates`, which the user switches on: once a morning (`followDates`), with a notice that can put them back. A `firm` date is a real deadline and never moves. When they no longer fit, `A.late()` lists them, and the ways out in `adapt.js` (`newDates`, `moreTime`, `goFirst`) are laid out on a copy first, so the window can say what each leads to. New dates keep the order of the old ones, because that is the order of the work.
- The order of work is priority, due date, list order. So a new order of the stories has to deal out all three again: always through `arrange` in `order.js`, never by moving entries of a list. A story with `paused` keeps its steps, and `planQueue` leaves them out.
- What the user set is changed only by an accepted suggestion or way out, inside `undoable()`. New automatic behaviour has to follow that line.
- Timed routines come out of `blocksFor` with `routine: id`, after prayers. Up to 3 hours long, they move behind a prayer; longer ones (sleep, a job) may run over it.
- `dirty` with `rules.auto` on means "lay out again when opened" (`settle()`): used after migrations and imports.
- `task.from` means "not before" and is how postponing works.

### Sync

How it works is in `docs/ARCHITECTURE.md`. When changing it:

- `receive`, `reconcile`, `announce` and `startSync` serve both kinds of sync, so fix merging there and not in one of them.
- All `*.github.io/NAME` sites of one account share browser storage. Keep the Content-Security-Policy in `index.html` strict, load no other third-party code, and never clear storage or caches that belong to another app.
- The GitHub key is stored encrypted in IndexedDB, never in localStorage.
- `merge` pushes back only when it added something. Otherwise two devices would answer each other for ever.
