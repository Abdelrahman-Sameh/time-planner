---
name: change-planner-app
description: Workflow for changing this planner app safely - code, tests, browser check, docs, push and how the user takes it live. Use when adding a feature or fixing a bug in this repo.
---

# Change the planner

Read first, in `docs/`:

| For | Read |
|---|---|
| Every change | `STATUS.md`: what is going on. `REQUIREMENTS.md`: what the user asked for, so that it is not undone |
| How the parts connect, sync | `ARCHITECTURE.md` |
| How to add a setting, field, view, module or list | The recipes in `DEVELOPING.md` |
| Finding the place | `CODE-MAP.md`, starting with its first table |
| A field, a key, the format | `DATA-FORMAT.md` |
| Planning, moving, sync | `LESSONS.md`, "Planning and state"; the reasons in `DECISIONS.md` |
| A new file or folder, a repository | `STRUCTURE.md` |
| Going live, sync problems, moving | `OPERATIONS.md` |

`CLAUDE.md` has the rules for the code. `docs/README.md` says which fact belongs in which file.

1. **Do not create a new branch for each change.** Keep working on the current branch and make small, clear commits. Create a branch only when the user asks. Ask before pushing to the branch that serves the live site (Settings → Pages).
2. **Code.** Easy to miss:
   - new frontend file: add it to `index.html` (before `app.js`) and to `FILES` in `sw.js`
   - new state field: add it to `normalize()`; format change: raise `VERSION` and add a migration
   - new setting in `rules`: decide whether it belongs to the person (add it to `RULES` in `shared.js`) or to one plan
   - code that replaces `state` by something the user did not type sets `seen = F.look(state)`; other contents for a plan go through `swapPlan()` or `addPlan()`
   - code that stores a plan must also call `files.save(plan)`
   - anything that removes or replans goes through `undoable()`
   - never edit other slots to make room: change an input and call `generateSchedule`, so that every change can be taken back
   - a `renderX()` for a tab starts with `hidden(NAME)`; what is inside a `<details>` goes into `lazy()`
   - colours only through the variables in `styles.css`, for both themes
3. **Test.** `node --test`, plus `node --check frontend/app.js`. `app.js` has no unit tests, so try UI changes in a real browser at desktop and phone width (375px), light and dark, including a reload, and check for page errors. After a change to planning, run the stress test described in `docs/TESTING.md` with several seeds. If the private folder `../my-notes/` exists beside this repository, the skill `run-browser-checks` there runs ready checks; otherwise `docs/TESTING.md` explains how to write them. At most three browsers at once.
   - For a bug: repeat it with the reported steps and write a failing test before fixing it.
4. **Docs, in the same commit.** `CLAUDE.md` for rules of the code, the feature list in `README.md` for a new feature, and in `docs/`: `USER-GUIDE.md` for everything a user sees, `DEVELOPING.md` for a new way of working, a row in `REQUIREMENTS.md` for a new wish with its test, in `CODE-MAP.md` for a public function, in `DATA-FORMAT.md` for a field or key, in `DECISIONS.md` for a choice; a section in `HISTORY.md` for a finished stage; `STATUS.md` rewritten; a line in `LESSONS.md` for a mistake. `tests/docs.test.js` finds missing functions, fields, keys, folders and dead links, but not sentences that are no longer true.
5. **Check what you commit.** The repo is public: no plan files, CSVs, room IDs, Firebase config or private links, and no real hours, city or habits of a person in examples, tests, docs or pictures. If a screen in `docs/images/` changed, make the pictures again from the example plan and look at each one.
6. **Ask, then push** only `git push origin master`; one yes covers one push. If `../my-notes/scripts/upload-app.sh` exists, use it: it pushes only when the privacy check is clean. **After it**, run `bash .claude/skills/change-planner-app/check-live.sh`. It waits for GitHub Pages and compares every live file with the commit.
7. **Tell the user what to do**: export the plan first, then reload every device before editing if the format changed. State what was not tested, such as a real iPhone or a real Firebase project.
