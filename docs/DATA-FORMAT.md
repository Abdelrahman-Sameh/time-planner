# Data format

Every field of a plan, and every place where the app stores something. Format **version 10**.

`tests/docs.test.js` compares the tables below with the real objects, so a field that is added or removed without changing this page fails the tests.

**Rules that apply to everything**

- All data from storage, a file or the cloud passes through `normalize()` in `store.js`. It repairs values, fills in defaults and **drops every field it does not know**.
- Dates are text, `YYYY-MM-DD`. Times the user types are text, `HH:MM`. Times inside a schedule are minutes from the day's midnight, and can pass 1440 for hours that run into the next morning.
- Weekdays are numbers: 0 Sunday to 6 Saturday.
- `mt` is a time in milliseconds, used to decide which of two edits is newer.
- "1x minutes" are minutes as estimated, before the pace is applied.

## Plan

One object per plan. An exported file and a plan file in the save folder hold exactly this.

| Field | Meaning |
|---|---|
| `version` | Format number. Older apps refuse a higher one |
| `planId` | Identity. Plans with the same id are the same plan on every device |
| `rev` | Counts saves. The higher one is the newer plan |
| `updatedAt` | Time of the last save; decides when `rev` is equal |
| `notes`, `notesMt` | Free text of the plan, and when it was last edited |
| `dirty` | The schedule is out of date. With `rules.auto` on: lay it out again when opened |
| `apart` | This plan keeps its settings, events and finished sessions to itself |
| `marks` | When the user last changed each fact: `{ key: time }`. See below |
| `history` | Planned and done minutes per day |
| `rules` | Hours, special times, prayers, routines and planning rules |
| `stories` | Big goals |
| `queue` | Tasks, in the user's order. Steps of a story are tasks too |
| `schedule` | Result: `[{ id, date, slots }]`, sorted by date |

`queue` and `rules` are what the user wants. `schedule` is worked out from them, plus finished sessions, events and wishes.

### Marks

| Key | Fact | Goes to |
|---|---|---|
| `rule:NAME` | One setting in `rules`, such as `rule:week` | All plans |
| `period:ID`, `block:ID`, `routine:ID`, `habit:ID`, `day:DATE` | One entry of these lists | All plans |
| `event:ID` | An event, by the id of its slot | All plans |
| `done:ID` | A finished session, by the id of its slot | Plans with the same step |
| `task:ID`, `story:ID` | A task or story | The same plan on other devices |

- A mark without its entry means: removed at that time. It is kept for 400 days, so that an old copy cannot bring the entry back.
- An entry without a mark is from before version 8. It is never passed on by itself.
- `name`, `startDate`, `categories`, `boost` and `hushed` belong to one plan and have no marks. Ticks of routines and entries of habits have their own `mt`.

## Rules

| Field | Default | Meaning |
|---|---|---|
| `name` | My plan | Name of the plan |
| `startDate` | today | Nothing is planned before it |
| `speed` | 1 | General pace: 1.25 finishes 60 estimated minutes in 48 |
| `breakMin` | 10 | Break between sessions |
| `minChunk` | 25 | Shortest session |
| `maxChunk` | 90 | Longest session; 0 is no limit |
| `mode` | sequential | `sequential`: one task after another. `balanced`: share time between categories |
| `alertMin` | 10 | Reminder in the exported calendar |
| `auto` | true | Replan after every change. Off: only with **Update schedule** |
| `defaultMin` | 30 | Length of a task without one |
| `minPerPage` | 2 | Reading speed for books |
| `weekStart` | 0 | First day in the calendar |
| `categories` | | `[{ name, color }]`, `color` 0–7 |
| `week` | Sun–Thu | Seven day hours, Sunday first |
| `periods` | the three occasions | Special times of the year |
| `days` | | Changes for one day: `{ "2027-01-07": day hours + extra }`. Entries older than 60 days are dropped |
| `prayer` | | Place, method and lengths |
| `learn` | true | Adapt to the user |
| `autoDates` | false | Move due dates that no longer fit by itself, once a morning. Never a real deadline |
| `boost` | | Extra time to meet a due date: `{ until, mins }` per day |
| `hushed` | | Suggestions answered with "Not now", and weekly notices that were read: `{ key: until date }` |
| `routines` | | Things that repeat |
| `habits` | | Habits to stop |
| `blocks` | lunch | Busy times that repeat |

What the app learned is **not** stored. `PlannerAdapt.rules(state)` adds `pace` (per category) and `load` (per weekday) each time.

### Day hours

Used in `rules.week`, in a period's `week` and in `rules.days`.

| Field | Meaning |
|---|---|
| `on` | Something may be planned |
| `start`, `end` | The window. An end before the start runs past midnight |
| `budget` | Minutes of work to plan at most |

In `rules.days` there is also `extra`: true when the day was changed with **Extra time**.

### Period

A special time of the year. Which hours count for a date, most specific first: `rules.days`, then the shortest period that contains it, then `rules.week`.

| Field | Meaning |
|---|---|
| `id` | For occasions the same as `kind` |
| `kind` | `leave`, `event`, or an occasion: `ramadan`, `fitr`, `adha` |
| `name` | Shown to the user |
| `from`, `to` | For leave and events. Empty for occasions, which find their own dates |
| `hours` | `off` (free), `usual` (as every week) or `own` (its `week`) |
| `week` | Seven day hours, used with `own` |
| `days` | Length of an Eid |
| `first` | Corrected first day per Islamic year: `{ "1448": "2027-02-09" }` |

The expected dates are the table `YEARS` in `days.js`, for the Islamic years 1447 to 1478 (until 2056).

### Prayer

| Field | Meaning |
|---|---|
| `on` | Always true in the app; can only be changed in the file |
| `place`, `lat`, `lng` | Where the sun is calculated for |
| `method` | A key of `METHODS` in `prayer.js` |
| `asr` | `standard` or `hanafi` |
| `times` | Per prayer (`fajr`, `dhuhr`, `jumuah`, `asr`, `maghrib`, `isha`): `{ shift, before, dur }`. `shift` corrects the calculated time |
| `ramadan` | Extra minutes in Ramadan for `fajr`, `maghrib` and `isha` |

### Routine

| Field | Meaning |
|---|---|
| `id`, `title`, `track`, `note`, `link` | As for a task. `track` is the category |
| `repeat` | `days`, `times` (a number of times a week), `month` or `year` |
| `days` | Weekdays for `days`; empty is every day |
| `count` | Times a week, for `times` |
| `monthDay` | Day of the month; 31 is the last day of shorter months |
| `when` | `any` (checklist), `time`, or a prayer to follow |
| `start`, `dur` | Time and length |
| `from`, `until` | First and last date, or empty |
| `paused` | Kept, but not shown |
| `log` | `{ date: { v, t, mt } }`. `v`: 1 done, -1 skipped, 0 neither. `t`: minute of the tick. 400 days are kept |

### Habit

| Field | Meaning |
|---|---|
| `id`, `title` | |
| `instead` | What to do instead, or empty |
| `from`, `t` | The last time before counting began: date and minute of the day |
| `show` | Shown on Today and in the calendar |
| `limit`, `per` | At most so many times a `day` or `week`; 0 is no limit |
| `log` | `{ id: { date, t, why, mt, off, won } }`, one entry for each time. `won`: the user resisted, so it does not count as a time it happened. `off`: removed; forgotten after 400 days. Real entries are never dropped |

### Busy time

| Field | Meaning |
|---|---|
| `id`, `name` | |
| `start`, `dur` | Time and minutes |
| `days` | Weekdays; empty is every day |

## Story

| Field | Meaning |
|---|---|
| `id`, `title`, `note` | |
| `track` | Category of its steps |
| `priority` | `high`, `normal` or `low`; its steps take it over unless they set their own |
| `due`, `from` | Due date and first day, or empty; also taken over by its steps |
| `color` | 0–7. Every story starts with its own; 7 is grey, which only the user picks |
| `firm` | The due date is a real deadline and never moves by itself |
| `paused` | Set aside: its steps are kept but not planned |

## Task

| Field | Meaning |
|---|---|
| `id` | |
| `track` | Category |
| `title`, `note`, `link` | |
| `kind` | `task`, `video`, `audio`, `book`, `document` or `link` |
| `min1x` | Estimated minutes |
| `priority` | `high`, `normal` or `low` |
| `due` | Due date, or empty |
| `firm` | The due date is a real deadline |
| `from` | Not before this date, or empty. Postponing sets it |
| `storyId` | Its story, or empty |

## Session

A slot of a day. With `itemId` it is work on a task. Without, it is an event with a fixed time.

| Field | Meaning |
|---|---|
| `id` | |
| `itemId` | The task. Titles are never used to find it |
| `track`, `title`, `note` | Copied from the task when the plan is laid out |
| `at`, `dur` | Start and length in minutes |
| `credit` | How many 1x minutes of the task it covers, so finished work survives a new pace or estimate |
| `done` | Ticked off |
| `pinned` | It stands where the user put it. Always true for events |
| `wish` | Where the user put it, or null |
| `est` | Minutes the estimate had given a finished session. Compared with `dur` to learn the real pace |
| `comment` | The user's remark |
| `mt` | When `done` or `comment` was last changed |

### Wish

| Field | Meaning |
|---|---|
| `date`, `at` | Where it was put |
| `dur`, `credit` | The length and work it should have. The session is shorter while something cuts it off |
| `before` | 1x minutes of its task that go ahead of it |
| `home` | `{ date, at, dur, credit }`: where the planner had it before it was moved |
| `own` | The user chose the length too |
| `keep` | Fixed with **Keep it here**, so never released by itself |
| `off` | A day off was taken after it was put there |
| `t` | Order of the wishes: where two meet, the newest wins |

A session can have a wish and not be `pinned`: there was no room that day, so it is planned like other work until there is.

While planning, a wish can also carry `grown`, the length together with another part of its task that it took in. It is removed again and never stored.

## History

`history["2027-01-04"]`:

| Field | Meaning |
|---|---|
| `planned`, `done` | Minutes of work. `planned` becomes 0 for special days, so that a holiday teaches nothing about ordinary weeks |
| `closed` | The day is over and has been counted |

200 days are kept.

## Versions

`MIGRATIONS[n]` in `store.js` turns version n into n + 1. A plan of any age is converted when it is opened.

| To | What changed |
|---|---|
| 2 | Fixed courses and rules became tasks, categories and hours |
| 3 | `auto`: existing plans kept the manual button |
| 4 | Stories |
| 5 | Calculated prayer times instead of fixed blocks |
| 6 | Routines and learning |
| 7 | Periods with hours per weekday, single days, wishes, story colours |
| 8 | `marks` and `apart`: settings, events and finished sessions are the same in all plans |
| 9 | Habits to stop. Without a new number, an older app would have dropped them and synced the plan without them |
| 10 | Stories set aside, real deadlines, due dates that move by themselves, limits and resisted urges |

To change the format: raise `VERSION`, add a step to `MIGRATIONS`, extend `normalize()`, write a test with an old plan, and update this page. Then every device has to reload the app, because older versions refuse the new format.

## Where things are stored

**Browser storage (`localStorage`)**, shared by all sites of the same `github.io` account:

| Key | Content |
|---|---|
| `time_planner_plans` | Index: `{ current, plans: { planId: { name, created, mt, deleted } } }`. Deleted plans stay as markers |
| `time_planner_plan_PLANID` | One plan |
| `time_planner_sun` | Sunrise and sunset, for the theme "dark after sunset" |
| `time_planner_unticked` | Sessions that moved on because nobody ticked them, until the user says how they went: `{ plan, list }`. Only on this device |
| `study_planner_theme` | `auto`, `light`, `dark` or `sun` |
| `study_planner_view` | Last calendar view |
| `study_planner_notify` | Notifications on this device |
| `study_planner_firebase_v1` | Which kind of sync is used, and the settings for Firebase |
| `study_planner_app_v1`, `study_planner_app_v2` | Plans from before there were several. Read once, never written |

The names `study_planner_…` are from the app's first name. Renaming them would lose settings.

**Browser databases (IndexedDB):** `time-planner-files` holds the permission for the save folder. `time-planner-vault` holds the GitHub connection, with the key encrypted. `time-planner-versions` holds the earlier versions: a short entry each in `info`, the complete plan as text in `plan`. Per plan, 30 from before big changes, 60 from before other changes, 30 from the start of a day, and all that the user named. None of them belongs in `localStorage`.

**Offline copy of the app:** the cache `time-planner`, filled by `sw.js`.

**Private GitHub repository**, everything under `data/`:

| File | Content |
|---|---|
| `key.json` | The data key, locked with the passcode: `{ v, rounds, salt, key }` |
| `index.bin` | The list of plans |
| `p-PLANID.bin` | One plan |

A `.bin` file is the JSON, compressed with gzip and encrypted with AES-GCM (256 bit), after 12 random bytes. The name of the file is part of the seal, so files cannot be swapped. The passcode becomes a key through PBKDF2 with 600,000 rounds.

**Firebase:** collection `timetables`, with `ROOM~index` and `ROOM~p~PLANID`. Not encrypted.

**Plan files:** one JSON file per plan in the folder the user picked, found again by the `planId` inside. Written, never read.
