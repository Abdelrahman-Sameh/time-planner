# Decisions

Why the planner is built the way it is. How it works is in [CLAUDE.md](../CLAUDE.md); how to use it is in [README.md](../README.md). Other documents: [overview](README.md).

| Decision | Why |
|---|---|
| Static app, no build step, no server | Free to host on GitHub Pages, works offline, nothing to maintain. An unused Python backend was removed for this reason. |
| Generic: no built-in courses, categories or routines | Anyone can plan anything. Presets are optional; a full example is in `examples/`. |
| Browser storage is the main copy | Every change is saved at once, with or without a connection. |
| Sync through a private GitHub repository, encrypted | The code is already on GitHub, so it needs no second provider. Plans are unreadable without the passcode, and every save can be restored. The price: changes take up to about 30 seconds, and the key has to be renewed. |
| Firebase stays as the second way | It worked and is instant. Removing it would cut off devices that still use it. Its scripts load only when it is used. |
| A clash is merged, not refused | The newer plan wins, and each task, setting, event, tick, comment and note counts by its own newest change. |
| New repository `time-planner` with a clean history | The app plans anything, not only study, and a public repository should start without old drafts. Sites of one account share browser storage, so plans appear at the new address by themselves. |
| Hosting stays on GitHub Pages, in a public repository | Free and nothing to run. A private repository would need a paid plan, and the site would be public even then. The repository holds only code; plans never go into it. |
| With Firebase there is no login; the room ID is the secret | Simplest option for personal use. The room ID must be long and random. |
| Prayer times are calculated and always kept free | Fixed times are wrong within weeks. Requested as a rule that cannot be switched off by accident, so the only off switch is in the plan file. Calculated locally, so it works offline and shares no location. |
| Stories only group tasks | Big goals can be split into steps without the scheduler knowing about stories. |
| New plans run in series | One task after another is the default. "Share time between categories" is one of the settings that all plans have in common. |
| Several plans, with their own tasks | Old, current and future plans stay side by side. They do not avoid each other's sessions, so goals followed in the same weeks belong in one plan, as stories. |
| Settings, events and finished work are shared between plans | They are facts about the person: the free hours are the same whatever plan is open, and a finished lesson is finished. When each plan had its own, a change in one left the others wrong without a sign. |
| Tasks, order and placed sessions are not shared | Only one plan is on the screen. A deleted task or a moved session would change a plan that nobody is looking at, and could fit there badly. |
| Every plan keeps a full copy of what is shared | One common file would be simpler to change, but then an export, a backup or a synced plan would be incomplete, and one damaged file would hurt all plans. Copies with times repair each other. |
| The newest change wins, for each fact on its own | It gives the same result in whatever order plans and devices meet. A test tries random orders on two devices. |
| Plans that differ from before are not evened out by guessing | Only the user knows which hours are right. The app asks once, suggests the plan changed last, and until then leaves everything as it is. |
| Restoring a version or importing a file keeps the settings, unless asked | Most people restore because of lost tasks. Taking old hours along would change all plans. The choice is in the dialog. |
| Importing asks: add or replace | Adding is the first choice, so an import cannot silently destroy progress. |
| One JSON file per plan, one-way | A readable copy that updates itself. Reading files back would create a second sync system with its own conflicts. Browsers allow it only in Edge and Chrome on a computer; phone progress arrives through sync. The file of a deleted plan moves to a subfolder, so the folder shows the same plans as the app and nothing is lost. |
| Importing a plan you already have updates it | Every import used to add another copy. Matching is by `planId`, then by name. |
| Planner is split into Tasks, Days and times, Rules | One long page hid the hours, which are what people check most. "Your next two weeks" shows the hours really used, after special times and changed days. |
| The plan is worked out from tasks, rules and wishes only | Changing the old schedule in place left marks: a session cut in two by a prayer stayed in two, and a moved one kept its effect after it was moved back. Now, taking a change back gives exactly the plan from before, and a test can check that. |
| A placed session is let go when it stands where the planner would have it | The mark would say nothing, and would hold it there later for no reason. Sessions that make a difference stay marked. |
| Undo only until the next change | It puts the whole plan back, so later it would silently take newer changes along. |
| One entry per special time, with hours per weekday inside | An entry could hold only one set of hours, so a leave needed a second entry for its Fridays. Nobody but its author understood that list. |
| Ramadan and the Eids come from a table | The Umm al-Qura calendar is published years ahead. The sighting of the moon can differ by a day, so the app says "expected" and takes a corrected first day. |
| Neutral surfaces; colour has a meaning | Colour is the subject, the sky, now or done. When buttons and boxes are coloured too, nothing stands out. |
| A colour per story, grey for events | In a full week, people look for a subject. One colour per category made a whole plan of courses look the same. |
| The sky strip on Today | The one bright element. It shows what a list cannot: how much daylight is left, where the prayers fall, and how full the day is. The list below says the same in words. |
| Who used the app before stays with dark | It was always dark. New visitors get what their device uses, and everyone can choose. |
| The font is a file in the repository | Figtree (Open Font License), 20 KB. The same look on every device, and no request to another site. |
| The strip behind the iPhone's clock stays dark in the light theme | On the Home Screen, iOS writes the clock in white and keeps that until the app is added again. A light strip would hide it. |
| Printing uses the light colours | Paper is white, and browsers leave out dark backgrounds. |
| Draw only what is visible | With 600 sessions, a tick took 460 ms, because hidden forms for every task were rebuilt. It now takes 30 ms. |
| Routines are not tasks | A task is finished once; a routine comes back and has a history. Keeping them apart leaves the scheduler simple: a routine is only busy time or a checklist item. |
| Habits to stop are not routines | A routine asks "done today?" once a day. A bad habit can happen many times or never, and the time in between is what counts. |
| "It happened" opens a small window | Two taps instead of one, but the time can be corrected and the reason is caught while it is fresh. Without it, the app could count but not help. |
| No red, no praise, no lost medals | The number starts again, the best time and the history stay. Shame makes people stop writing it down, and then the numbers are worth nothing. |
| The weekly review is a view, not a report that is sent | It is always there, for every week, and needs no server. One notice at the start of a week is enough to bring it to mind. |
| A running week is compared with the same days | Compared with a whole week, every Monday would look like a failure. |
| Adapt alone, or only suggest? | The app changes what it planned itself (when, how long, how much). What the person typed changes only after they accept a suggestion, with Undo. |
| Due dates move only on request | The app cannot tell a target from a booked exam. It lists what would move, and a real deadline can be unticked. |
| Ways out are worked out before the choice | "Add time" is easy to say, but only the result shows whether ten minutes or two hours are meant. It takes about a second on a plan with 600 sessions. |
| Simple counts instead of AI | Free, private, offline, and every adjustment can be explained in one sentence. Medians and limits keep one odd day from changing much. |
| Learned values are computed, not stored | They always match the history, need no merging, and disappear when learning is switched off. |
| Documents are compared with the code by a test | They are the memory between chats, so a wrong page does more harm than a missing one. Lists of functions and fields are the part that goes stale first, and the part a test can check. |
| The guide is a page on GitHub, not a screen in the app | One text for the app and the repository, with pictures, and it can be corrected without touching the app. It needs a connection; the hints on each screen do not. |
| Private files lie beside the repository, not in an ignored folder inside it | An ignore list is one mistake away from a leak, and a fresh clone does not have it. |
| Everything the site needs stays at the top of the repository | Published from a branch, GitHub Pages serves either the top or a folder called `docs`, and that name is taken by the documentation. |
| One working branch, small commits | A branch per feature meant changing the Pages setting every time. Commits are enough to trace and undo changes. |

## How the colours were made

The surfaces are greys with a trace of blue (`--bg`, `--surface`, `--raised`), dark grey rather than black. On them stand two signal colours, amber for now and green for done, and seven colours for subjects.

The subject colours were chosen in OKLCH, a colour space in which equal numbers look equally bright. Within a theme, all seven have the same lightness and nearly the same strength, and differ only in hue: 250 blue, 300 violet, 150 green, 28 red, 82 ochre, 195 teal, 350 pink. The order puts very different hues next to each other, because the first stories get the first colours. So no subject looks more important than another.

| | Dark: lightness, strength | Light: lightness, strength |
|---|---|---|
| `--c`, for lines, symbols and names | 0.77, 0.115 | 0.515, up to 0.13 |
| `--tint`, the background of a block | 0.335, 0.05 | 0.93, about 0.04 |
| `--ink`, text on a block | 0.95, 0.02 | 0.33, about 0.07 |

Grey (`c7`) has the same lightness and hardly any strength. Contrast is at least 7.4 for `--c` on dark surfaces, 4.7 on light ones, and 9.8 for text on a block. A new subject colour takes the same lightness and strength with another hue; then measure it.

## Known limits

- The order of tasks and the sessions you placed come from the plan that was changed last. Changing the order on two devices while they are apart keeps one of the two orders; no task is lost.
- After several moves put back in a different order, and after about one in 1,000 single moves, parts of one task can end up with different lengths than before. "Let the planner decide" always restores the plan.
- The look of the iPhone's clock area follows reports from other developers, because Apple does not document it.
- Learning needs history: about 5 finished sessions per category, or a few weeks per weekday. It knows only what is ticked in the app.
- Notifications work only while the app is open. The calendar export covers reminders until then.
- Some video formats and compressed PDFs do not reveal their length; the import preview marks them.
- Private cloud folders cannot be read by the app. List them with the script in `.claude/skills/build-plan-file/` and import the CSV.

## Possible next steps

- A phone app: Capacitor can wrap this code without a rewrite. The main gain would be real notifications.
- Remove Firebase once nobody uses it: less code, and no scripts from elsewhere. Steps are in [OPERATIONS](OPERATIONS.md#retire-firebase).
