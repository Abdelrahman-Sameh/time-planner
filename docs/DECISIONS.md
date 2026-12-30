# Decisions

Why the planner is built the way it is. How it works is in [ARCHITECTURE](ARCHITECTURE.md); how to use it is in the [user guide](USER-GUIDE.md). Other documents: [overview](README.md).

The date is the day a decision was first written down.

| Since | Decision | Why |
|---|---|---|
| 2026-12-30 | A change that goes far is shown before it is saved; every other change can be undone and is listed | The owner was afraid to change anything, and rightly: one field could move 189 of 201 sessions, without a word or an Undo. |
| 2026-12-30 | Missed work gets a new time after an hour, not at the end of the day | Whoever relies on the plan must not have to repair it. The question how it went stays, so work that was done after all is not lost. |
| 2026-12-30 | A part of a session counts with the same share of its time | It says nothing about the pace, so stopping early does not teach the app that work goes faster or slower. |
| 2026-12-30 | Three weak days in a row make every day lighter | The rule for single weekdays needed two weeks to notice a hard time. |
| 2026-12-29 | Neutral black instead of blue-grey, in three clear steps | The owner found the dark theme dull. Without a tint, subjects and the amber "now" stand out more. Not pure black: white text on it seems to glow, and cards could not be told apart. |
| 2026-12-29 | One card for now and the day, with names | The sky was large and bright, but said nothing in words. Now it is a slim line with the prayers over it and the sessions under it by name. A tap opens a session. |
| 2026-12-30 | Five places, with a page for each group of settings | The old Planner tab mixed tasks with settings, and nobody could guess which of its three parts held something. Each page has an address, so Back, a reload and a bookmark work. |
| 2026-12-30 | One accent, indigo, for what can be pressed or is chosen | Grey buttons on grey cards did not look like buttons. Indigo is none of the subject colours, and amber and green keep their meaning. |
| 2026-12-30 | Depth in three steps, made of light and shadow | It shows what lies on the page, what can be pressed and what floats. Tilted or glossy effects were left out: they make text harder to read and say nothing. |
| 2026-12-30 | "Goal" instead of "Story" on the screen | "Story" is a word from software teams. In the data it is still `stories`, so older plans and devices keep working. |
| 2026-12-29 | Notices and special days are marked by a dot or amber text, not by a coloured box | A little amber on dark grey turns brown. |
| 2026-12-29 | The font is Geist | Modern, and its digits are easy to tell apart in an app full of times. Open Font License, 29 KB. |
| 2026-12-29 | A new order of the stories moves their due dates too | Due dates decide what comes first. If they stayed, dragging would change nothing or make everything late. Each story keeps the days it had to spare. |
| 2026-12-29 | A big change is tried in a window before it is saved | The user sees new dates and what would be late, and cannot damage the plan while trying. |
| 2026-12-29 | "Set aside" instead of deleting | Replacing one course with another is often not final. The steps and finished work stay. |
| 2026-12-29 | Due dates move by themselves only when switched on, and never real deadlines | The app cannot know which dates are real. Whoever has none can stop answering the same question. |
| 2026-12-29 | Earlier versions lie on the device, in a database of their own | They work without sync and at once. Plans are too large for `localStorage`, and every synced copy would make sync slower. GitHub keeps its own history. |
| 2026-12-29 | Going back keeps events, finished sessions and, unless asked, the settings | They are facts, or belong to all plans. A wrong decision about the order must not cost what was done since. |
| 2026-12-29 | A resisted urge is a quiet count, without points or streaks of its own | It should encourage. A second score would invite pressing the button for its own sake. |
| 2026-12-29 | `CLAUDE.md` holds rules, not descriptions | It is loaded into every chat, so it has to stay short. Descriptions are read only when a task needs them. |
| 2026-12-29 | One status page that is rewritten | A log grows until nobody reads it. A new chat needs one page with what is going on and what is next. |
| 2026-12-26 | Static app, no build step, no server | Free to host on GitHub Pages, works offline, nothing to maintain. An unused Python backend was removed for this reason. |
| 2026-12-26 | Generic: no built-in courses, categories or routines | Anyone can plan anything. Presets are optional; a full example is in `examples/`. |
| 2026-12-26 | Browser storage is the main copy | Every change is saved at once, with or without a connection. |
| 2026-12-27 | Sync through a private GitHub repository, encrypted | The code is already on GitHub, so it needs no second provider. Plans are unreadable without the passcode, and every save can be restored. The price: changes take up to about 30 seconds, and the key has to be renewed. |
| 2026-12-27 | Firebase stays as the second way | It worked and is instant. Removing it would cut off devices that still use it. Its scripts load only when it is used. |
| 2026-12-27 | A clash is merged, not refused | The newer plan wins, and each task, setting, event, tick, comment and note counts by its own newest change. |
| 2026-12-27 | New repository `time-planner` with a clean history | The app plans anything, not only study, and a public repository should start without old drafts. Sites of one account share browser storage, so plans appear at the new address by themselves. |
| 2026-12-27 | Hosting stays on GitHub Pages, in a public repository | Free and nothing to run. A private repository would need a paid plan, and the site would be public even then. The repository holds only code; plans never go into it. |
| 2026-12-27 | With Firebase there is no login; the room ID is the secret | Simplest option for personal use. The room ID must be long and random. |
| 2026-12-27 | Prayer times are calculated and always kept free | Fixed times are wrong within weeks. Requested as a rule that cannot be switched off by accident, so the only off switch is in the plan file. Calculated locally, so it works offline and shares no location. |
| 2026-12-26 | Stories only group tasks | Big goals can be split into steps without the scheduler knowing about stories. |
| 2026-12-26 | New plans run in series | One task after another is the default. "Share time between categories" is one of the settings that all plans have in common. |
| 2026-12-28 | Several plans, with their own tasks | Old, current and future plans stay side by side. They do not avoid each other's sessions, so goals followed in the same weeks belong in one plan, as stories. |
| 2026-12-28 | Settings, events and finished work are shared between plans | They are facts about the person: the free hours are the same whatever plan is open, and a finished lesson is finished. When each plan had its own, a change in one left the others wrong without a sign. |
| 2026-12-28 | Tasks, order and placed sessions are not shared | Only one plan is on the screen. A deleted task or a moved session would change a plan that nobody is looking at, and could fit there badly. |
| 2026-12-28 | Every plan keeps a full copy of what is shared | One common file would be simpler to change, but then an export, a backup or a synced plan would be incomplete, and one damaged file would hurt all plans. Copies with times repair each other. |
| 2026-12-28 | The newest change wins, for each fact on its own | It gives the same result in whatever order plans and devices meet. A test tries random orders on two devices. |
| 2026-12-28 | Plans that differ from before are not evened out by guessing | Only the user knows which hours are right. The app asks once, suggests the plan changed last, and until then leaves everything as it is. |
| 2026-12-28 | Restoring a version or importing a file keeps the settings, unless asked | Most people restore because of lost tasks. Taking old hours along would change all plans. The choice is in the dialog. |
| 2026-12-26 | Importing asks: add or replace | Adding is the first choice, so an import cannot silently destroy progress. |
| 2026-12-26 | One JSON file per plan, one-way | A readable copy that updates itself. Reading files back would create a second sync system with its own conflicts. Browsers allow it only in Edge and Chrome on a computer; phone progress arrives through sync. The file of a deleted plan moves to a subfolder, so the folder shows the same plans as the app and nothing is lost. |
| 2026-12-27 | Importing a plan you already have updates it | Every import used to add another copy. Matching is by `planId`, then by name. |
| 2026-12-27 | Planner is split into Tasks, Days and times, Rules | One long page hid the hours, which are what people check most. "Your next two weeks" shows the hours really used, after special times and changed days. |
| 2026-12-28 | The plan is worked out from tasks, rules and wishes only | Changing the old schedule in place left marks: a session cut in two by a prayer stayed in two, and a moved one kept its effect after it was moved back. Now, taking a change back gives exactly the plan from before, and a test can check that. |
| 2026-12-28 | A placed session is let go when it stands where the planner would have it | The mark would say nothing, and would hold it there later for no reason. Sessions that make a difference stay marked. |
| 2026-12-28 | Undo only until the next change | It puts the whole plan back, so later it would silently take newer changes along. |
| 2026-12-28 | One entry per special time, with hours per weekday inside | An entry could hold only one set of hours, so a leave needed a second entry for its Fridays. Nobody but its author understood that list. |
| 2026-12-28 | Ramadan and the Eids come from a table | The Umm al-Qura calendar is published years ahead. The sighting of the moon can differ by a day, so the app says "expected" and takes a corrected first day. |
| 2026-12-28 | Neutral surfaces; colour has a meaning | Colour is the subject, the sky, now or done. When buttons and boxes are coloured too, nothing stands out. |
| 2026-12-28 | A colour per story, grey for events | In a full week, people look for a subject. One colour per category made a whole plan of courses look the same. |
| 2026-12-28 | The sky strip on Today | It shows what a list cannot: how much daylight is left, where the prayers fall, and how full the day is. The list below says the same in words. |
| 2026-12-28 | Who used the app before stays with dark | It was always dark. New visitors get what their device uses, and everyone can choose. |
| 2026-12-28 | The font is a file in the repository | The same look on every device, and no request to another site. |
| 2026-12-28 | The strip behind the iPhone's clock stays dark in the light theme | On the Home Screen, iOS writes the clock in white and keeps that until the app is added again. A light strip would hide it. |
| 2026-12-28 | Printing uses the light colours | Paper is white, and browsers leave out dark backgrounds. |
| 2026-12-28 | Draw only what is visible | With 600 sessions, a tick took 460 ms, because hidden forms for every task were rebuilt. It now takes 30 ms. |
| 2026-12-27 | Routines are not tasks | A task is finished once; a routine comes back and has a history. Keeping them apart leaves the scheduler simple: a routine is only busy time or a checklist item. |
| 2026-12-28 | Habits to stop are not routines | A routine asks "done today?" once a day. A bad habit can happen many times or never, and the time in between is what counts. |
| 2026-12-28 | "It happened" opens a small window | Two taps instead of one, but the time can be corrected and the reason is caught while it is fresh. Without it, the app could count but not help. |
| 2026-12-28 | No red, no praise, no lost medals | The number starts again, the best time and the history stay. Shame makes people stop writing it down, and then the numbers are worth nothing. |
| 2026-12-28 | The weekly review is a view, not a report that is sent | It is always there, for every week, and needs no server. One notice at the start of a week is enough to bring it to mind. |
| 2026-12-28 | A running week is compared with the same days | Compared with a whole week, every Monday would look like a failure. |
| 2026-12-27 | Adapt alone, or only suggest? | The app changes what it planned itself (when, how long, how much). What the person typed changes only after they accept a suggestion, with Undo. |
| 2026-12-28 | Due dates move only on request | The app cannot tell a target from a booked exam. It lists what would move, and a real deadline can be unticked. |
| 2026-12-28 | Ways out are worked out before the choice | "Add time" is easy to say, but only the result shows whether ten minutes or two hours are meant. It takes about a second on a plan with 600 sessions. |
| 2026-12-27 | Simple counts instead of AI | Free, private, offline, and every adjustment can be explained in one sentence. Medians and limits keep one odd day from changing much. |
| 2026-12-27 | Learned values are computed, not stored | They always match the history, need no merging, and disappear when learning is switched off. |
| 2026-12-28 | Documents are compared with the code by a test | They are the memory between chats, so a wrong page does more harm than a missing one. Lists of functions and fields are the part that goes stale first, and the part a test can check. |
| 2026-12-29 | The guide is a page on GitHub, not a screen in the app | One text for the app and the repository, with pictures, and it can be corrected without touching the app. It needs a connection; the hints on each screen do not. |
| 2026-12-28 | Private files lie beside the repository, not in an ignored folder inside it | An ignore list is one mistake away from a leak, and a fresh clone does not have it. |
| 2026-12-28 | Everything the site needs stays at the top of the repository | Published from a branch, GitHub Pages serves either the top or a folder called `docs`, and that name is taken by the documentation. |
| 2026-12-27 | One working branch, small commits | A branch per feature meant changing the Pages setting every time. Commits are enough to trace and undo changes. |

## How the colours were made

The dark surfaces are three steps of a neutral black (`--bg`, `--surface`, `--raised`), the light ones greys with a trace of blue. On them stand two signal colours, amber for now and green for done, and seven colours for subjects.

The subject colours were chosen in OKLCH, a colour space in which equal numbers look equally bright. Within a theme, all seven have the same lightness and nearly the same strength, and differ only in hue: 250 blue, 300 violet, 150 green, 28 red, 82 ochre, 195 teal, 350 pink. The order puts very different hues next to each other, because the first stories get the first colours. So no subject looks more important than another.

| | Dark: lightness, strength | Light: lightness, strength |
|---|---|---|
| `--c`, for lines, symbols and names | 0.77, 0.115 | 0.515, up to 0.13 |
| `--tint`, the background of a block | 0.335, 0.05 | 0.93, about 0.04 |
| `--ink`, text on a block | 0.95, 0.02 | 0.33, about 0.07 |

Grey (`c7`) has the same lightness and hardly any strength. Contrast is at least 6.9 for `--c` on dark surfaces, 4.7 on light ones, and 9.8 for text on a block. A new subject colour takes the same lightness and strength with another hue; then measure it.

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
