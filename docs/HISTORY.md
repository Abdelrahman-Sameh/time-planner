# History

How the project went from one study timetable to a general planner, 24–27 December 2026. Each stage lists what was asked, what was done and what it taught. The commits from before the move are not in this repository; it started again with a clean history.

## 1. A study timetable (24–25 December)

A single page with fixed courses, then a split into frontend and a Python backend, prayer times and Firebase sync.

**Left behind:** courses written into the code, a backend that nothing called, and fixed prayer times.

## 2. A generic planner (26 December)

- Removed the backend. GitHub Pages only delivers files, so it had never run.
- Removed the built-in courses. Categories, hours, breaks and busy times became settings, with a migration for existing plans.
- Wrote the README and CLAUDE.md.

## 3. Easier planning (26 December)

- Week calendar with drag and resize.
- Import of folders, videos, books, CSV and pasted lists, with a preview.
- Buttons for late changes: "Something came up", "I have extra time", "Not today", "Finished now".
- Stories: a big goal split into steps.

## 4. Several plans, one file each (26 December)

- Plans side by side, each with its own hours and progress. Importing first replaced the open plan, which risked losing progress; it now asks.
- One JSON file per plan in a folder the user picks.
- New plans run in series, one subject after another.
- A large plan was built from a private cloud folder: a small script listed names and lengths, and the planner imported the CSV.

## 5. Prayer times as a rule (27 December)

- Calculated from the sun's position for every date, and kept free by every way of planning.
- Any change in hours or tasks rearranges the plan by itself.
- **Working method changed:** one branch per feature had piled up six branches, each needing a new Pages setting. Since then everything happens on `master`.

## 6. Finding bugs on purpose (27 December)

A user moved the first session of the day later, and the rest of the same video jumped into the gap before it. After fixing that, a stress test was written that uses the real app with random actions and checks rules after each one. It found 11 more bugs of the same family; the pattern is in [LESSONS](LESSONS.md#planning-and-state).

## 7. Routines and adapting (27 December)

- Daily, weekly, monthly and yearly routines, with day and month views.
- The plan learns real durations and weak weekdays from simple counts, moves unfinished work on, and suggests changes. It never changes what the user typed without asking.

## 8. Redesign and clean-up (27 December)

- Planner split into Tasks, Days and times, and Rules, because one long page hid the hours.
- Repeated imports had created several copies of the same plan. Importing a plan you already have now updates it, and **Select older copies** cleans up.

## 9. Encrypted sync through GitHub (27 December)

Compared with keeping the data encrypted in a private repository, Firebase was weaker on privacy and on going back to earlier versions, so the GitHub way was added next to it. Hosting was already the same.

## 10. New name, new repository (27 December)

- `Study-Planner` became `time-planner`: the app plans anything, not only study, and the public history starts clean.
- The move was rehearsed first with a copy of real plans: old and new version side by side, then with the old one gone.
- Order used: upload, turn on Pages, compare every live file, move the plans on the computer, connect sync, move the phone, make the old repository private.
- Right after the move the plan files had stopped updating, because the browser had to allow the folder again. It was found by looking at the files' dates, not by a message.

The steps for such a move are in [OPERATIONS](OPERATIONS.md#move-to-another-repository-or-name).

## 11. Documentation and a privacy check (27 December)

- Wrote this folder, and a script that compares the live site with the commit.
- Read every public file once more. Examples, tests and defaults use neutral hours, dates and city, and a script builds the example.
- Decided that the app's repository stays public and the plans' repository private.

## Where it stands

Live, free, used on a computer and a phone. Open points are in [DECISIONS](DECISIONS.md#known-limits).
