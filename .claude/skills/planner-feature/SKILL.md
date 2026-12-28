---
name: planner-feature
description: Workflow for changing this planner app safely - code, tests, browser check, docs, push and how the user takes it live. Use when adding a feature or fixing a bug in this repo.
---

# Change the planner

Read first: `CLAUDE.md` (architecture and state rules), then in `docs/`: `DECISIONS.md` (why), `LESSONS.md` (mistakes to avoid, above all "Planning and state"), `OPERATIONS.md` (going live, sync problems, moving). `docs/README.md` says which fact belongs in which file.

1. **Do not create a new branch for each change.** Keep working on the current branch and make small, clear commits. Create a branch only when the user asks. Ask before pushing to the branch that serves the live site (Settings → Pages).
2. **Code.** Easy to miss:
   - new frontend file: add it to `index.html` (before `app.js`) and to `FILES` in `sw.js`
   - new state field: add it to `normalize()`; format change: raise `VERSION` and add a migration
   - code that stores a plan must also call `files.save(plan)`
   - anything that removes or replans goes through `undoable()`
   - never edit other slots to make room: change an input and call `generateSchedule`, so that every change can be taken back
   - a `renderX()` for a tab starts with `hidden(NAME)`; what is inside a `<details>` goes into `lazy()`
   - colours only through the variables in `styles.css`, for both themes
3. **Test.** `node --test`, plus `node --check frontend/app.js`. `app.js` has no unit tests, so try UI changes in a real browser at desktop and phone width (375px), light and dark, including a reload, and check for page errors. After a change to planning, run the stress test described in `docs/TESTING.md` with several seeds. If the git-ignored folder `my-notes/` exists, its README lists ready browser checks and the stress test; otherwise `docs/TESTING.md` explains how to write them. Run the stress test after every change to planning, and at most four browsers at once.
   - For a bug: repeat it with the reported steps and write a failing test before fixing it.
4. **Docs.** Update `README.md` for users, `CLAUDE.md` for architecture, and the matching file in `docs/`: a row in `DECISIONS.md` for a choice, a section in `HISTORY.md` for a finished stage, a line in `LESSONS.md` for a mistake.
5. **Check what you commit.** The repo is public: no plan files, CSVs, room IDs, Firebase config or private links, and no real hours, city or habits of a person in examples, tests or docs.
6. **After an approved push**, run `bash .claude/skills/planner-feature/check-live.sh`. It waits for GitHub Pages and compares every live file with the commit.
7. **Tell the user what to do**: export the plan first, then reload every device before editing if the format changed. State what was not tested, such as a real iPhone or a real Firebase project.
