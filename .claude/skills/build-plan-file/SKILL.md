---
name: build-plan-file
description: Build or change a ready-to-import plan JSON for this planner from a course folder, Google Drive folder, CSV, playlist or list of goals. Use when the user wants a new plan, another plan file, a different subject order, or series versus parallel advice.
---

# Build a plan file

The result is a JSON file the user loads with **Settings → Import a plan or backup**, then **Add as a new plan**, or **Update the plan I have** for a new version of one that is already in the app.

## 1. Get the material

- Local folder: list it. CSV or text: `PlannerImporter.textToTasks(text, rules, today)`.
- Private Google Drive folder: you cannot open it. Give the user `list-drive.gs` from this folder with their folder ID filled in; they run it at script.google.com and save `drive-plan.csv` in the private folder beside this repository, `../my-notes/course-lists/`.
- Ask only for what changes the plan: what is already finished, the order, and any deadline.

## 2. Structure it

- One story per course or goal, one step per module, in order, with links kept on the steps.
- Start each step title with the course name: titles are also shown without their story.
- Add practice after videos (about 35% of the video time), a project per course, and a short weekly review as its own high-priority story. Say that these are estimates.
- Give every practice step a concrete exercise, not "redo the examples".
- For a certification, read the official exam topics first and check whether the exam version changes before the planned date.
- Put `rules.prayer` (city, method) in the rules, and leave or trips in `rules.periods`: one entry per period, made with `PlannerStore.newPeriod("leave")`, with hours for each weekday inside it. Ramadan and the Eids are already there with predicted dates; only set their hours. One changed day goes into `rules.days`.
- Mark material of unknown length in the step's note and tell the user.
- Finished material: add it as `done` slots with full `credit`, not by leaving it out.
- Series: `rules.mode = "sequential"`, order = queue order. Parallel: `"balanced"`, one category per lane.
- Set a story's `due` to its projected finish plus a week, so the app warns when it slips.
- Goals for the same weeks go in one plan, because plans do not see each other's sessions.

## 3. Generate it

Write a Node script outside the repo. Set `global.window = {}`, require `frontend/prayer.js`, `days.js`, `routines.js`, `scheduler.js`, `store.js`, `shared.js` and `importer.js`, in that order, then:

1. Build the state and pass it through `PlannerStore.normalize(state, today)`.
2. `PlannerEngine.generateSchedule(rules, PlannerStore.planQueue(state), doneDays, { today, nowMin })`; stop if `unscheduled` is not empty.
3. Save the state with `schedule` set to the returned `days`.

## 4. Check it

```bash
node .claude/skills/build-plan-file/check-plan.js path/to/plan.json
```

It must report 0 problems. For a series plan, also check that the story order is the requested one.

## 5. Hand it over

- One file per plan, with a distinct `rules.name`. The app keeps the user's settings, events and finished sessions when a file is added or updates a plan, so the hours in the file count only if they choose that.
- For a new version of a plan, start from the user's latest file: keep its `planId`, the tasks they added, and the `id` and `title` of every step that stays. Progress is found by them. The same step in two plans gets the same `id` and `title`, so that finishing it counts in both.
- A new course for an existing plan is a new story in a new version of that plan, not a second plan. Put it where it belongs in the order, and tell the user what it does to the finish dates of the others.
- Do not write into the folder the app saves to; those files are the user's live data. Use `../my-notes/new-plans/`.
- Finish dates move by a few days if the plan is imported later than it was made, because the app lays it out again from that moment. Say so.
- Never commit plan files, CSVs or folder IDs: the repo is public and they hold private links. Keep them in `../my-notes/`, outside the repository (`docs/STRUCTURE.md`). The fields of a plan are in `docs/DATA-FORMAT.md`.
- Report the finish date per story, what you assumed, and that imported files are starting copies which do not update.
