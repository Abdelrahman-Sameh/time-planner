# Developer guide

How to change Time Planner: from a fresh computer, through the path of a change, to recipes for the usual ones.

| Part | What is in it |
|---|---|
| [Set up](#set-up) | What to install, and the first run |
| [How the app works](#how-the-app-works) | The one-page picture |
| [The process](#the-process) | Eight steps from a wish to a live change |
| [Recipes](#recipes) | A setting, a field, a view, a module, and more |
| [Finding a fault](#finding-a-fault) | Where to look first |
| [Working with Claude Code](#working-with-claude-code) | What it reads, and how to ask |

The rules of the code are in [CLAUDE.md](../CLAUDE.md). Read its parts "State" and "Scheduling" once before the first change.

## Set up

| Needed | For |
|---|---|
| Git | Getting and publishing the code. On Windows, Git for Windows also brings the `bash` that the scripts use |
| Node 20 or later | The tests. Nothing else: there are no packages to install |
| Python 3, or any other web server | Running the app on your computer |
| Edge or Chrome | Trying it out |

```bash
git clone https://github.com/OWNER/time-planner.git
cd time-planner
node --test                    # everything should pass
python -m http.server 5500     # then open http://localhost:5500
```

There is no build step. Change a file, reload the page, and you see the result.

- Open the app over `http://localhost`, not as a file: offline mode and encryption need it.
- `localhost:5500` has its own browser storage, so your real plans are not in it. Load [`examples/study-plan.json`](../examples/study-plan.json) to have something to work with. **Never connect a test copy to your real sync repository.**
- Set the commit address once, or your email becomes public: `git config user.email "ID+NAME@users.noreply.github.com"`. GitHub shows yours in the settings of your account, on the page **Emails**.

Publishing your own copy: fork the repository or push it to a new public one, and switch on GitHub Pages for branch `master`, folder `/ (root)`. The app needs no other setting; only the two links to the user guide in `index.html` still lead to this repository. More in [OPERATIONS](OPERATIONS.md).

## How the app works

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
- **Modules** are plain scripts. Sixteen hold logic or draw one part, and `app.js` holds the page: state, screens, windows, saving and sync. [CODE-MAP](CODE-MAP.md) lists every function, and begins with "I want to change … go to …".
- **Everything that comes in** (storage, files, cloud) passes through `normalize()`, which also converts old formats.
- **There is no server.** Plans are in the browser, and encrypted in a private repository if the user syncs.

The way of a click through the code is in [CODE-MAP](CODE-MAP.md#path-of-a-change).

## The process

Small changes take the same steps, only faster.

| Step | What to do | Done when |
|---|---|---|
| 1. Understand | Look the wish up in [REQUIREMENTS](REQUIREMENTS.md): does it exist, or would it undo another one? For a fault, repeat it with the reported steps | You can say in one sentence what will be different |
| 2. Decide | If there are several ways, take the simplest that fits [DECISIONS](DECISIONS.md) | |
| 3. Test first | Write a test that fails for the right reason | `node --test` shows exactly that failure |
| 4. Build | The smallest change that makes it pass. Recipes are below | All tests pass |
| 5. Look | Try it in a real browser: 375 and 1280 pixels wide, light and dark, with a reload, an empty plan and a full one. After changes to planning, run the stress test ([TESTING](TESTING.md)) | No page error, nothing cut off |
| 6. Write down | Update the documents in the same commit. [Which one?](README.md#keeping-this-up-to-date) | `node --test` passes, including the documents |
| 7. Publish | [Put a change live](OPERATIONS.md#put-a-change-live): check for private data, **ask the owner**, push, compare the live files | The live files match the commit |
| 8. Hand over | Say what to do on each device, and what was not tested, such as a real iPhone | Every device shows **Synced** with the new version |

**Commits:** small, on `master`, with a message that says what is different for the user. No branch per change. Pushing `master` changes the live site, so commit as often as you like, and push only as part of step 7.

**Done means:** tested, looked at, documented, live files compared, and the owner told what to do.

## Recipes

Names without a file are in `frontend/app.js`.

### A new button

1. In `index.html`: `<button class="btn" data-action="NAME">Text</button>`.
2. In `actions`: `NAME: function () { … }`.
3. End with `changed()`, or with `inputsChanged()` if hours, rules or tasks changed. If it removes or replans something, put it inside `undoable("What happened", function () { … })`.

### A new setting

1. `defaultRules` in `store.js`: its default.
2. `normalize` in `store.js`: check it, with limits. **Without this line it is silently dropped.**
3. `RULES` in `shared.js`, if it belongs to the person and not to one plan. Nearly all do.
4. The field on the screen: `bound` or `boundSelect` inside `renderPlanner`. Both save and replan by themselves.
5. Use it. Planning code gets it from the `rules` it is given.
6. A row under "Rules" in [DATA-FORMAT](DATA-FORMAT.md#rules), and a test.
7. Does it need a new format? See the next recipe.

### A new field, and when it needs a new format

An older version of the app drops fields that it does not know, and may then sync the plan without them. So ask: **would it hurt if a device that has not been updated removed this?**

- **No**, such as a display choice: add it to `normalize` with a default. Nothing else.
- **Yes**, such as something the user typed: raise `VERSION`, add a step to `MIGRATIONS`, extend `normalize`, and write a test with a plan in the old format. Older apps then refuse the plan instead of damaging it. Every device has to be updated; say so when you hand it over.

Then update the tables and "Versions" in [DATA-FORMAT](DATA-FORMAT.md#versions), and the version number in CLAUDE.md.

### A new list with a history

Like routines and habits: something that belongs to the person and gets entries over time.

1. A `newX(o)` in `store.js` that is the only way to create one, and its cleaning in `normalize`. Every item and every entry needs an id.
2. `LISTS` in `shared.js`, and `LOGS` if it has entries.
3. Entries carry `mt`, the time of their last change. Set it with `later(entry)`. Do not delete an entry: mark it as off, or an old copy brings it back.
4. The logic in a module of its own, without page or storage, so that it can be tested.
5. Tests: two devices while apart, removal, Undo. `tests/habits.test.js` is a good model.

### A new view in Schedule

1. A button with `data-action="viewNAME"` next to the others in `index.html`, and a box for the content.
2. `viewNAME` in `actions`, which calls `setView`.
3. Show and hide it in `renderSchedule`, and draw it in a `renderNAME` of its own.
4. Look at it at 375 pixels, where the row of views is tight.

### A new module

1. `frontend/NAME.js`, wrapped like the others: `window.PlannerNAME = (function () { … return { … }; })();`. Older syntax (`var`, `function`) as in the other files.
2. A `<script>` in `index.html`, after what it needs and before `app.js`.
3. `FILES` in `sw.js`, or the app no longer starts offline.
4. A section in [CODE-MAP](CODE-MAP.md#modules) with every public function, a line in CLAUDE.md, and the name in `PURE` in `tests/docs.test.js`.

### A new kind of material to import

One entry in `KINDS` in `importer.js` with its file endings, and a symbol `k-NAME` in `index.html`. The rest follows.

### Colours

Only through the variables at the top of `styles.css`, once for dark and once for light. Then measure the contrast of the finished page: text needs 4.5, large text and symbols 3. How the subject colours were made is in [DECISIONS](DECISIONS.md#how-the-colours-were-made).

### The planning itself

Read "Planning and state" in [LESSONS](LESSONS.md#planning-and-state) first. Change an input or the way `generateSchedule` reads it. Never edit other sessions to make room. Then run the stress test with several seeds.

## Finding a fault

| What you see | Look at |
|---|---|
| A value is gone after a reload | `normalize`: the field is missing there |
| Works in the browser, but not offline | `FILES` in `sw.js` |
| A change does not reach the other plans | `RULES` or `LISTS` in `shared.js` |
| Something removed comes back | Its removal has no newer time: `later`, `takeBack` |
| A window shows old values, or a tab is empty | `hidden`: only the visible tab is drawn |
| Typed text jumps or disappears | An update arrived while typing: use `whenIdle` |
| The page still runs old code | Another tab is open, or the server sends a stored copy. Close all tabs, or reload with Ctrl+F5 |
| Something is blocked | The console names the rule. Allowed addresses are in the Content-Security-Policy in `index.html`; keep it strict |
| `docs:` tests fail | The message names the missing function, field, file or button |

In the browser, **F12** opens the console. A plan is stored under `time_planner_plan_…` in **Application → Local storage**; all keys are in [DATA-FORMAT](DATA-FORMAT.md#where-things-are-stored). `app.js` exposes nothing, but the modules do: `PlannerEngine`, `PlannerStore` and the others can be tried in the console.

## Working with Claude Code

Start it in the project folder. It reads `CLAUDE.md` by itself and finds the rest through [the index](README.md). Two skills hold the steps:

| Skill | For |
|---|---|
| `change-planner-app` | Changing the app: the process above as a checklist |
| `build-plan-file` | Making a plan file from a course folder, a list or goals |

What makes a request work well:

- **Say what you want to be able to do**, not how to build it: "I want to see how often I skipped my run".
- **For a fault:** what you did, what you expected, what happened. A screenshot helps; hide keys, passcodes and setup codes.
- **For a new course:** the folder, a list or a link, where it belongs in the order, and any real deadline.
- **After a break:** "Read `docs/README.md` and go on" is enough. What is finished and what is open is in [HISTORY](HISTORY.md#where-it-stands) and [REQUIREMENTS](REQUIREMENTS.md#open).

It asks before each push, because pushing changes the live site. One yes covers one push.
