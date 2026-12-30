# History

How the project went from one study timetable to a general planner, 24–28 December 2026. Each stage lists what was asked, what was done and what it taught. The commits from before the move are not in this repository; it started again with a clean history.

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

## 12. Moves that can be taken back, special times, a new look (28 December)

Asked for: a better interface, mainly colours and dark mode; an explanation of entries such as "Ramadan, Saturday"; and a fix for sessions that stayed cut in two after a change was taken back.

- **Moving.** The report was right. Of 135 moves that were made and taken back, 51 left the plan different. Five causes, most of them from editing the old schedule in place. The scheduler was rewritten so that the plan depends only on tasks, rules and what the user placed. Then 306 of 306 came back exactly. A search with random moves then found three rarer causes, all of the same kind: the planner had written its own result into what the user had placed, such as a longer length. Now 74,000 different single moves came back exactly, and with other sessions already placed, 6,200 of 6,201.
- **Special times.** The strange entries were a workaround, because one entry could hold only one set of hours. Now one entry has hours per weekday, Ramadan and the Eids are predicted, and a single day is changed by tapping it. Old entries are joined automatically.
- **Look.** Light and dark, a colour per subject, a week strip, the sky of the day, a timeline, and sheets instead of small windows on the phone.
- **Speed.** A slow browser check led to a real problem: every tick rebuilt hundreds of hidden forms.
- **Checked** by unit tests, random actions, a script that measures the contrast of every text on every screen, and one device updated before the other.

The data format is now version 7, so every device has to reload the app before editing. It went live the same day. For some hours the plans' repository showed nothing new, which was right: it changes only when the app saves a plan. After the first edit in the new version, the saves appeared.

## 13. Complete documents, checked by tests, and a tidy folder (28 December)

Asked for: full documentation in Markdown that can be read back in every later chat, and a clear folder structure that fits the names of the repositories.

- Added four pages: [STRUCTURE](STRUCTURE.md), [CODE-MAP](CODE-MAP.md), [DATA-FORMAT](DATA-FORMAT.md) and [REQUIREMENTS](REQUIREMENTS.md).
- Added `tests/docs.test.js`, because documents that nobody checks go out of date without a sign.
- Until then the public repository was the project folder itself, with private files inside it that git was told to ignore. The folder still had the app's old name, which by now belonged to the private backup. Now the repository has its own folder, `time-planner/`, and private files lie beside it. Nothing had to be renamed, so the save folder, the chats and the site were not affected.
- The move was rehearsed on a copy, with all tests, before the real one.

## 14. The same settings in all plans (28 December)

Asked for: a change of settings should count at once in all plans, present and future; what two plans have in common should stay in step, but only if that is safe; and a check whether the plans stay sound after changed hours and new courses.

- **The reason was real.** The owner had changed the hours in one plan. The other one, with the same courses and more, still had the old ones, and nothing said so.
- **Shared now:** settings, routines, events, and finished sessions of the same step. **Not shared**, because nobody would see it happen: tasks, their order, stories and sessions placed by hand.
- **How:** each plan keeps a full copy, with the time of the last change of every fact. The newest wins. The same rule now merges two devices, which also ended an old limit: tasks added on two devices while they were apart are both kept.
- **Existing plans** that differ are not evened out silently. The app asks once.
- **Checked** with more than a thousand random sequences on two pretend devices, with planted mistakes, and with copies of real plans. That found: a missed session that stayed although its work was done in the other plan, a plan that could have beaten newer tasks after receiving a setting, and earlier versions that no longer brought settings back.
- **The review** of a large plan: a new course of 40 hours at the end moved none of its several hundred sessions, and adding and deleting one gave back exactly the same plan. A script beside the repository repeats this for any plan.

The data format is now version 8, so every device has to reload the app before editing.

## 15. Replan (28 December)

After the change of hours, the larger plan showed ten warnings, one for each subject that would now end after its due date. The user asked how to deal with them, and proposed a way to replan for new settings.

- The sessions had already been laid out for the new hours. What had not followed were the due dates.
- Now one notice stands for all of them, and **Replan** shows up to three ways out with their results: other dates, more time on the long days, or a little more every day.
- Moving the dates never moves a session. This was checked with 600 random plans.
- A change of hours now also says when another plan misses dates because of it.

## 16. Habits to stop (28 December)

The user wanted to note when a bad habit happens, see how often and how many days ago, and use the planner every day.

- A counter with the longest time, a picture of 12 weeks, marks in the calendar, and **It happened** on Today.
- After a few entries it names the usual time and reason, and says on Today when that time is near.
- Found on the way: Undo of a skipped routine did not hold when another plan or device already had it. Fixed for ticks and entries.
- The format became version 9, so that a device with the older app stops syncing instead of dropping the habits. This was checked with both versions side by side.

## 17. Weekly review (28 December)

Proposed together with the habits, for daily use, and accepted by the user.

- A week in numbers: done and planned per day, by subject, finished steps, routines and habits, next to the week before.
- One notice in the first three days of a week, and never again for that week once it is read.
- No new data: it counts what was already recorded, so it also works for earlier weeks.

## 18. Guides for using and developing (29 December)

The user asked for everything to be documented in a clear structure: the information, the process, how to develop the app and how to use it.

- The README had grown to one long page that was front page, guide and setup in one. It is now a front page.
- [USER-GUIDE](USER-GUIDE.md): first steps, what to do each day, week and month, every screen with pictures, and questions and answers. "Help" in Settings leads to it.
- [DEVELOPING](DEVELOPING.md): setting up a computer, the process from a wish to a live change, recipes, and where to look when something fails.
- The steps for going live now include the search for private data and the owner's yes, which had only been written in the skills.

## 19. Clear names and a status page (29 December)

The user wanted any new chat to be able to continue without explanations, and better names.

- [STATUS](STATUS.md) says in one page what is going on and what is next. It took over the table that stood here and the open points from the requirements.
- [ARCHITECTURE](ARCHITECTURE.md) took the modules, the path of a change and the sync out of three other files. `CLAUDE.md` now holds rules only.
- The skills are called after what they do: `change-planner-app` and `build-plan-file`. The browser checks beside the repository lost their numbers, and the save folder is no longer called "plans to import".
- Every decision has a date.

## 20. Big changes and a way back (29 December)

The user wanted to replace one subject with another by dragging, better handling of habits and replanning, and protection from their own wrong decisions.

- **Change order:** drag, arrows or a swap of two, stories set aside, real deadlines. A list that only moved entries would have done nothing, because due dates decide the order. So `order.js` deals out priorities and dates again, and 2,700 random plans checked that the wished order is the order of the work.
- A random plan found one mistake on the way: a story without a date was overtaken by one with a date that came up behind it. It has its own test.
- **Earlier versions** worked only with sync before. Now the app keeps them itself, each day and before big changes, and says what going back would do.
- **Habits:** a limit instead of zero, resisted urges, the next goal, and a notification before the usual time.
- **Replanning by itself:** due dates can follow the work each morning, if the user switches that on.
- The format became version 10, checked with the published version side by side.

## 21. A better black, and a day card (29 December)

The user wanted friendlier dark colours, a better black, more modern labels and fonts, and something better than "the huge blue box" on Today.

- The dark theme lost its blue-green tint and is now a neutral black in three steps. Notices and leave days no longer look brown.
- The large sky picture became a slim line inside one card: the task of the moment with its buttons, the prayers by name, the sessions by name, and the time now.
- Geist replaced Figtree, with lighter weights and slightly larger small labels.

## 22. Changes without fear, and a new way through the app (30 December)

The app was hard to navigate, and changing something felt dangerous: in a test, ordinary edits moved up to hundreds of sessions without a word, and most could not be taken back.

- **Safety first:** each change is worked out before it is saved. A big one shows what it leads to and asks; every one is listed under "Recent changes" and can be taken back, also after a restart.
- **Life gets in the way:** a part of a session can be finished, days off are two taps, and what nobody ticked gets a new time by itself after an hour, with a question on Today.
- **Five places:** Today, Calendar, Tasks, Routines and Settings. The Planner tab with its three parts is gone; its settings have pages of their own. Add and Search are on every screen, and Back works.
- **Look:** one accent, shared sizes, three steps of depth, and a new icon.

What is going on now is in [STATUS](STATUS.md).
