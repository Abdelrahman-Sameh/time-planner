# Testing

| Layer | Command | Covers |
|---|---|---|
| Unit tests | `node --test` | Prayer times, special times, routines, scheduling, moves taken back, import, merging, plan sets, encryption and conflicts against a pretend GitHub. `habits.test.js` covers the counter and its entries, `review.test.js` the weekly numbers. `shared.test.js` lets two devices with several plans change things at random; `SEED=1000 RUNS=300` tries other sequences |
| Documents | `node --test tests/docs.test.js` (part of `node --test`) | Links, functions, fields, storage keys, folders and names in `docs/` match the code |
| Syntax | `node --check frontend/app.js` | `app.js` has no unit tests |
| Plan files | `node .claude/skills/build-plan-file/check-plan.js FILE` | Overlaps, prayers, missing or late work, order of the stories |
| Browser checks | See below | Everything in `app.js`: clicks, dragging, dialogs, reloads, sync |
| Live site | `bash .claude/skills/change-planner-app/check-live.sh` | The published files are the tested ones |

The browser checks are not in this repository, because they use private plan files. The owner keeps them beside it, see [STRUCTURE](STRUCTURE.md). The recipe below is enough to write them again.

## Browser checks without dependencies

A Node script of about 100 lines, no packages:

1. Serve the project folder with `http` on a free port. Use `localhost`: encryption and the service worker need it or `https`.
2. Start Edge or Chrome with `--headless=new`, a `--remote-debugging-port` and a new `--user-data-dir`, so your own browser data is never touched.
3. Read `http://127.0.0.1:PORT/json`, connect to the page with `WebSocket`, and send `Runtime.evaluate` and `Page.navigate`.
4. Click real buttons and read the result from the page and from `localStorage`.
5. Collect `Runtime.exceptionThrown`. Any page error fails the run.
6. Stop after 55 seconds in any case, and end only the browser the script started.

Give every script its own ports, so several can run at once. More than about three browsers together makes them fail from load alone; run a failed one again by itself before looking for a bug. Wait for a result, not for a fixed time.

Three things that made good code look broken:

- **Animations.** Measure colours only when `document.getAnimations()` has nothing running, or a window that is fading in fails.
- **The time of day.** A check that passes at noon can fail at 23:50. Set the clock in the check.
- **Reloads.** `Runtime.evaluate` can wait forever while a page is being replaced. Give each call a time limit and try again.

Only the visible tab is drawn, and the inside of a day, story or "More" section is built when it is opened. A check has to go there first.

- **Two devices:** serve the same app on two ports. Each has its own storage.
- **Pretend GitHub:** a few routes on the same server that keep files and versions, and answer 409 to an outdated save, like the real one. Point the app at it while serving `vault.js`.
- **Other days:** replace `Date` before the app loads, with an offset the test can move.
- **Layout:** take screenshots at 375, 768 and 1280 pixels, in both themes, and look at them.
- **Contrast:** for every visible text, field and symbol, compare its colour with the background behind it, including transparency. Text needs 4.5, large text and symbols 3.
- **iPhone and paper:** pretend a Home Screen app (`navigator.standalone`) and a notch (`Emulation.setSafeAreaInsetsOverride`), and look at the print view in the dark theme.
- **Two versions at once:** update one of two synced devices. The old one must ask for the update and overwrite nothing.
- **Two plans on two devices:** change a setting, tick a session and add tasks on both while one is offline. Afterwards both must hold the same, nothing may be missing, and the saves must stop.
- **Offline:** cut the connections on the server (`request.socket.destroy()`). Closing the server is not the same: Windows takes about two seconds to refuse a closed port, and the check then measures that.
- **The start of the app without internet:** load it once with the service worker, cut the connections, load it again.
- **Speed:** measure a tick and a move with a plan of several hundred sessions. Both should stay under 0.1 seconds on a computer.

## Pictures for the guide

The pictures in `docs/images/` are made by a script in the same way: it loads `examples/study-plan.json`, sets the clock and the time zone of the example, adds an invented routine and habit, and saves each screen. Make them again when a screen changes. Never take them from a real plan, and look at each one before a commit, because the search for private data cannot read pictures.

## Stress test

Random actions in the real app: add, move, resize, tick, delete, postpone, undo, reload, change hours, pass midnight. The seed makes a failure repeatable. After every action it checks:

- No work is missing without a notice.
- Nothing overlaps, and no work lies on a prayer, routine or appointment.
- A moved session is where it was put, and later work does not overtake it.
- The session in progress stays where it is.
- Finished sessions, events and routines never disappear.
- Undo brings back exactly the plan from before, and so does moving a session and putting it back.
- The message says what happened: where the session went, and why not where it was wanted.
- A day off has no work left.
- Nothing is planned in the past, and missed work is announced.

Run it with several seeds after every change to planning. When it finds something, first check whether the test's own rule is wrong; both happened here.

## Fixing a bug

1. Repeat it with the reported steps.
2. Write a test that fails.
3. Fix it, and see that test pass along with all others.
4. Add the rule to the stress test if random use could have found it.

## Not covered

Checks run in Edge on Windows with a pretend GitHub. Say so when something affects iPhone behaviour, real sync or notifications, and give the user a short test to do.
