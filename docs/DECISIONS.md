# Decisions

Why the planner is built the way it is. How it works is in [CLAUDE.md](../CLAUDE.md); how to use it is in [README.md](../README.md). Other documents: [overview](README.md).

| Decision | Why |
|---|---|
| Static app, no build step, no server | Free to host on GitHub Pages, works offline, nothing to maintain. An unused Python backend was removed for this reason. |
| Generic: no built-in courses, categories or routines | Anyone can plan anything. Presets are optional; a full example is in `examples/`. |
| Browser storage is the main copy | Every change is saved at once, with or without a connection. |
| Sync through a private GitHub repository, encrypted | The code is already on GitHub, so it needs no second provider. Plans are unreadable without the passcode, and every save can be restored. The price: changes take up to about 30 seconds, and the key has to be renewed. |
| Firebase stays as the second way | It worked and is instant. Removing it would cut off devices that still use it. Its scripts load only when it is used. |
| A clash is merged, not refused | The same merge as before: the newer plan wins, and ticks, comments and notes count one by one. |
| New repository `time-planner` with a clean history | The app plans anything, not only study, and a public repository should start without old drafts. Sites of one account share browser storage, so plans appear at the new address by themselves. |
| Hosting stays on GitHub Pages, in a public repository | Free and nothing to run. A private repository would need a paid plan, and the site would be public even then. The repository holds only code; plans never go into it. |
| With Firebase there is no login; the room ID is the secret | Simplest option for personal use. The room ID must be long and random. |
| Prayer times are calculated and always kept free | Fixed times are wrong within weeks. Requested as a rule that cannot be switched off by accident, so the only off switch is in the plan file. Calculated locally, so it works offline and shares no location. |
| Stories only group tasks | Big goals can be split into steps without the scheduler knowing about stories. |
| New plans run in series | One task after another is the default. "Share time between categories" is a choice per plan. |
| Several standalone plans | Old, current and future plans stay side by side. They do not avoid each other's sessions, so goals followed in the same weeks belong in one plan, as stories. |
| Importing asks: add or replace | Adding is the first choice, so an import cannot silently destroy progress. |
| One JSON file per plan, one-way | A readable copy that updates itself. Reading files back would create a second sync system with its own conflicts. Browsers allow it only in Edge and Chrome on a computer; phone progress arrives through sync. The file of a deleted plan moves to a subfolder, so the folder shows the same plans as the app and nothing is lost. |
| Importing a plan you already have updates it | Every import used to add another copy. Matching is by `planId`, then by name. |
| Planner is split into Tasks, Days and times, Rules | One long page hid the hours, which are what people check most. "Your next two weeks" shows the hours really used, after exceptions. |
| Routines are not tasks | A task is finished once; a routine comes back and has a history. Keeping them apart leaves the scheduler simple: a routine is only busy time or a checklist item. |
| Adapt alone, or only suggest? | The app changes what it planned itself (when, how long, how much). What the person typed changes only after they accept a suggestion, with Undo. |
| Simple counts instead of AI | Free, private, offline, and every adjustment can be explained in one sentence. Medians and limits keep one odd day from changing much. |
| Learned values are computed, not stored | They always match the history, need no merging, and disappear when learning is switched off. |
| One working branch, small commits | A branch per feature meant changing the Pages setting every time. Commits are enough to trace and undo changes. |

## Known limits

- Learning needs history: about 5 finished sessions per category, or a few weeks per weekday. It knows only what is ticked in the app.
- Notifications work only while the app is open. The calendar export covers reminders until then.
- Some video formats and compressed PDFs do not reveal their length; the import preview marks them.
- Private cloud folders cannot be read by the app. List them with the script in `.claude/skills/build-plan/` and import the CSV.

## Possible next steps

- A phone app: Capacitor can wrap this code without a rewrite. The main gain would be real notifications.
- Remove Firebase once nobody uses it: less code, and no scripts from elsewhere. Steps are in [OPERATIONS](OPERATIONS.md#retire-firebase).
