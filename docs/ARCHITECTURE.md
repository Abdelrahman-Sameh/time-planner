# Architecture

The main parts of Time Planner and how they connect. Single functions are in [CODE-MAP](CODE-MAP.md), fields in [DATA-FORMAT](DATA-FORMAT.md), the reasons in [DECISIONS](DECISIONS.md), and the rules to follow when changing something in [CLAUDE.md](../CLAUDE.md).

## The idea

```text
Tasks and stories
Hours, special times, prayers, routines
Finished sessions and appointments       ──►  generateSchedule  ──►  days with sessions
Sessions the user moved                                         └─►  work that found no time
        ▲                                                                 │
        └────────────────  the user ticks or moves something  ◄───────────┘
```

- **One object, `state`, is the open plan.** Its fields are in [DATA-FORMAT](DATA-FORMAT.md).
- **The schedule is always worked out from the inputs**, never patched. That is why every change can be taken back.
- **Everything that comes in** (storage, files, cloud) passes through `normalize()`, which also converts old formats.
- **There is no server.** Plans are in the browser, and encrypted in a private repository if the user syncs.

## Important folders

| Folder | Holds |
|---|---|
| `frontend/` | All code, the styles and the font |
| `tests/` | Tests for `node --test`, without a browser |
| `docs/` | These documents |
| `examples/` | A complete plan with neutral values |
| `.claude/skills/` | Steps for tasks that repeat |

`index.html` (all screens, windows and symbols) and `sw.js` (offline copy) stay at the top, because GitHub Pages serves the repository as it is. The complete tree, with the private folder around it, is in [STRUCTURE](STRUCTURE.md).

## Modules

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
10. `frontend/order.js` → `window.PlannerOrder`: another order of the stories and setting one aside, tried on a copy first. Pure.
11. `frontend/versions.js` → `window.PlannerVersions`: complete copies of a plan to go back to, in a browser database on this device. Never synced.
12. `frontend/changes.js` → `window.PlannerChanges`: what a change leads to and what it is called, by comparing the plan before and after. Pure.
13. `frontend/review.js` → `window.PlannerReview`: a week in numbers, for the Review view. Pure. Stores nothing: everything is counted from sessions, `history`, routines and habits.
14. `frontend/library.js` → `window.PlannerLibrary`: the set of plans in localStorage, `diff` for syncing that set, and `copies` for finding older copies of a plan. Takes the storage as an argument, so it is testable.
15. `frontend/autosave.js` → `window.PlannerAutosave`: writes each plan to its own JSON file in a picked folder (File System Access API). One-way; files are matched by the `planId` inside them, and files it does not recognise are never changed. `trash` moves a deleted plan's file to the subfolder "Deleted plans".
16. `frontend/vault.js` → `window.PlannerVault`: encrypted named values in a private GitHub repository. Knows nothing about plans; reports conflicts instead of merging. Tested in `tests/vault.test.js` with a pretend GitHub.
17. `frontend/importer.js` → `window.PlannerImporter`: folders, files, CSV and pasted text to tasks. New material types are one entry in `KINDS`, with a symbol `k-NAME` in `index.html`. Only file measuring touches the browser.
18. `frontend/calendar.js` → `window.PlannerCalendar`: day and week view with drag and resize, the month grid, and the bars that show how full a day is. Reports through callbacks and never changes state.
19. `frontend/app.js`: the `state` object (the open plan), rendering, dialogs, localStorage, sync. Exposes nothing.

## Path of a change

1. A click or typing changes `state` in `app.js`: `changed()`, `inputsChanged()` for rules and tasks, or `undoable()` for what removes or replans. Both end in `conclude()`: a change that deletes several things, ends the plan a week later or misses due dates is shown first (`ask`), and every change is kept under Earlier versions and can be undone.
2. If planning is affected, `E.generateSchedule(A.rules(state), S.planQueue(state), state.schedule, clock())` works out the schedule.
3. `save()` marks what changed (`F.note`) and counts `rev` up. `persist()` writes to browser storage and to the plan file.
4. With sync, `push()` sends the plan after a pause: 5 seconds for GitHub.
5. `renderAll()` draws the visible screen. Which one that is stands in the address (`#/tasks`, `#/settings/hours`); `go()` changes it and `showScreen()` follows it.
6. If the change concerns all plans, `share()` passes it on after 0.4 seconds and lays out the plans it reached.

Coming in: `check()` or `watch()` finds news, `receive()` validates and merges, and the plan is drawn once nobody is typing (`whenIdle`).

## Sync

The rules for changing it are in [CLAUDE.md](../CLAUDE.md).

`cloud` in `app.js` is the open connection, made by `githubSync()` or `firebaseSync()`. Both offer the same functions (`connect`, `get`, `set`, `getIndex`, `setIndex`, `check`, `watch`, `follow`, `close`); `receive`, `reconcile`, `announce` and `startSync` are shared.

GitHub: `data/index.bin` lists the plans, `data/p-<planId>.bin` holds one each, `data/key.json` the data key locked with the passcode. A save names the version it is based on; on a conflict, `set` merges the newer version in and tries again. Every save is a commit, so it waits 5 seconds for a pause in the edits, and `changes()` polls every 20 seconds. Failed saves stay in `unsent` and go out with the next poll.

Firebase: in the Firestore collection `timetables`, `ROOM~index` lists the plans and `ROOM~p~<planId>` holds one plan each; the document `ROOM` is from single-plan versions and is only read. The Firebase SDK is loaded from the CDN only when connecting. Only the open plan has a live listener; the others are merged on connect and when the index changes.

- `merge` (the same for both) takes the plan from the newer side (`rev`, then `updatedAt`), then everything that has a mark by its own newest change (`give`), and comments, routine ticks and the notes by their own time. It only pushes back when it added something, which prevents ping-pong between devices.
- A session finished on one device while the other moved it to another day goes back to the day it was done, and the plan is marked `dirty` so it is laid out again.
- Plans are matched by `planId`; different ids are different plans and never merge. What they share goes through `share()`, a second after news has arrived. Migrated v1 plans all share the id `"v1"`, so two devices that migrated the same plan do merge.
- Deleted plans stay in the index as markers, and `diff` lets the newest add or delete win. A plan edited after it was deleted elsewhere is kept.
- A plan still blank when the device joins a room is dropped in favour of the cloud's plans.
- Firestore's own cache is deliberately unused: localStorage is the offline copy. The flush/wake listeners work around iOS Safari suspending background tabs.
