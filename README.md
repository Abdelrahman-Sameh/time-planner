# Time Planner

Turns a list of tasks into a day-by-day schedule that fits the hours you actually have. It runs entirely in the browser: no account, no server, no build step, and it works offline once loaded.

Open it at `https://abdelrahman-sameh.github.io/time-planner/`, or run it locally (see below). On a phone, use "Add to Home Screen".

## What it does

- **Automatic scheduling:** each task gets the next free time, split into sessions where needed, with breaks between them.
- **Your availability:** hours and a planned amount per weekday, annual leave and other special times with their own hours, and repeating busy times (meals, commute, sleep, prayers). Hours can run past midnight.
- **Ramadan and the Eids** are predicted every year, and prayer times for every day.
- **Priorities and due dates:** high priority first, then the earliest due date. You get a warning when a task will finish late or there is no free time for it.
- **Several plans:** keep old, current and future plans side by side, each with its own tasks and schedule. Settings, events and finished sessions are the same in all of them.
- **Stories:** split a big goal into steps, with one due date and overall progress.
- **Routines:** things that repeat daily, weekly, monthly or yearly, at a time, after a prayer, or as a checklist, with their history.
- **Habits to stop:** the days since the last time, your best, how often, and when and why it usually happens.
- **Adapts by itself:** unfinished work moves on after its day, sessions get the time they really take, and weekdays that never work out get lighter.
- **Day, week, month and list views.** In the day and week calendar, drag a session to move it, drag its lower edge to change its length, tap to edit. The rest flows around it, and putting it back gives you the plan from before.
- **Weekly review:** what got done, compared with the plan and with the week before.
- **Import:** course folders, videos, audio, books, CSV or a pasted list become tasks, with a preview first.
- **Last-minute changes:** "Interruption", "Extra time", "Not today" and "Finished now".
- **Rescheduling:** sessions you miss during the day move to your next free time in one click, and by themselves the next day. Finished sessions stay where they are.
- **Fixed events:** the schedule is planned around them.
- **Light and dark**, like your device, always one of them, or dark after sunset.
- **Calendar export** (`.ics`), JSON backup, printing, and undo.
- **Optional sync** between devices, encrypted, through your own private GitHub repository, or through Firebase.

## Using it

Add tasks on **Today** by typing them. On a phone, press **+** first:

```text
Write report 1h 30m #work !high due:thursday from:tomorrow
Clean Code 464 pages #books
```

Only the name is required. The default length is 30 minutes. Durations also accept `90m`, `1.5h` and, in the Planner tab, `1:30`.

Set weekly hours (Sunday to Thursday by default), busy times, categories and rules in **Planner**. The schedule updates as you go; plans from an earlier version keep the manual **Update schedule** button until you switch that on under Planning rules.

### Moving a session

Tap it and change its time, or drag it in the day or week view. Before you save, the dialog says where it will really go.

- **It stays where you put it**, and the work after it on that day follows. Moving your first session from 9:00 to 13:00 starts the whole day at 13:00. If you move it to another day, the next work fills the gap.
- **Put it back, and the plan is exactly as it was.** Nothing stays cut in two or marked.
- **Prayers, appointments and finished sessions come first.** A session that meets one stops there, and the rest follows after it.
- **Keep it here** and **Let the planner decide**, in the same dialog, fix a session or give it back. In **Schedule**, one button gives back every session you placed.
- **Undo** is on offer until your next change.

If you miss a session you moved, the app offers to reschedule it like any other.

### Days and special times

Everything is in **Planner → Days and times**:

- **Your usual week:** one row for days with the same hours. Tap a day to move it to another row.
- **Special times of the year:** one entry each, with days off, your usual hours, or other hours per weekday. Add your annual leave or any other event here. Ramadan and the Eids are always listed, with expected dates. After the sighting of the moon, correct the first day if it differs.
- **One day only:** tap it under **Your next two weeks**.

A changed day wins over a special time, and a special time over the usual week. Of two special times that overlap, the shorter one counts, such as a trip during your leave.

### Colours

Each story has its own colour, on every screen; change it in the story. Categories colour routines and single tasks. Grey is an event, orange is now, green is done. The strip on Today shows the real sky of that date, with your sessions on the ground below it.

Choose light or dark in **Settings → Colours**. On the iPhone, the strip behind the clock stays dark in both, because iOS writes the clock in white. **Print** always uses the light colours.

### Routines

Type them on **Today**, or use the **Routines** tab, which also has ready-made sets to start from:

```text
Exercise 30m every day at 17:30
Gym 1h every sun,tue at 18:00
Read 20m daily after fajr
Run 3x a week
Pay rent every month on 1
```

- **With a time**, a routine is kept free and work is planned around it. A routine of up to 3 hours that would run into a prayer starts after it.
- **Without a time**, it is a checklist item on Today.
- **Missed:** weekly routines stay on the list until their next turn, monthly and yearly ones for two weeks. Daily ones do not pile up.
- **Skip** leaves a day out without counting it as missed, and gives its time back to work.

### Habits to stop

For something you want to do less, or not at all. Add it in **Routines → Habits to stop** with the last time it happened, and what you will do instead. Then press **It happened** each time, on Today or in the Routines tab.

- **The big number** is the time since the last one. Your best time is next to it.
- **What led to it** is optional. Pick a reason or type your own.
- **The picture** shows the last 12 weeks, day by day. Next to it: how often in the last 30 days, and in the 30 days before.
- **Usual time and reason** appear after 4 entries within 90 days, if there is a pattern. Shortly before that time, Today says so.
- **In the calendar**, the month shows the days, and the line at the top counts them. To keep a habit out of sight, untick **Show it on Today and in the calendar**.
- **Forgot one, or pressed by mistake?** Choose another day and time in the window, or open **Every time** to change or remove an entry.

Habits never move your sessions. They are the same in all your plans and on all your devices, and encrypted in the GitHub sync. Plan files and exports contain them in readable form, so think of that before you give one to somebody.

### Looking back on a week

**Schedule → Review** shows how a week went: what you finished, day by day next to what was planned, by subject, your routines and your habits to stop. The arrows lead to other weeks.

- It is compared with the week before. While a week is still running, only the same days count, so that Monday is not compared with a whole week.
- At the start of a new week, a notice on top sums up the last one. **See the week** opens it, **OK** closes the notice.
- It counts the open plan. Work that you did only in another plan is in that plan's review.

### How it adapts

Switch this on or off in **Planner → Rules → Adapting to you**, which also lists everything it has learned.

- **By itself:** work left open moves to the next free time after its day, with a notice and **I did it** in case you forgot to tick it. After 5 finished sessions in a category, new sessions get the time that work really takes; use **Done** and **15 more minutes** on Today, because that is what it learns from. After two weak days in a row on the same weekday (under 60% done), that weekday is planned 20% lighter, and it fills up again after two good ones.
- **Only if you agree:** moving a routine to the time you really do it, shortening one you keep missing, and turning something you add again and again into a routine. These appear under **Suggestions** on Today.
- **Late work:** one notice for all due dates that no longer fit, with **Replan**. If it is a single one, also **Do it first**.

It uses simple counts of your own history, on your device. Prayer times and the hours you set are never changed. In a synced plan, it waits until it has the latest version from the cloud.

### Replan after a change of hours

When you change your hours, the sessions are laid out again at once. Due dates stay, because the app cannot know which of them are real deadlines. If some no longer fit, one notice says how many and by how much. Press **Replan** there, or **Replan due dates** in **Planner → Rules** at any time. The window works out the ways out before you choose:

| Way out | What it does |
|---|---|
| **Keep my hours, move the due dates** | Each date that is missed moves to about a week after its work ends. No session moves. Under **Show the dates**, untick real deadlines, such as a booked exam |
| **Keep the dates, more time on** your long days | The least that is enough, on the weekdays that already have the most time. Counts for all plans |
| **Keep the dates, a little more every day** | The least that is enough, until the last date that is missed. For this plan only |

A way that would not be enough is not offered. If you have more time than before, tick **Also bring dates closer that have more than a week to spare**. Each way can be undone.

### Prayer times

Prayer times are calculated on your device for every date, so they follow the seasons and daylight saving time. They are always kept free:

- Sessions are never planned during a prayer, and a session you move onto one is placed after it. Fixed events such as appointments stay where you put them, with a warning.
- In **Planner → Days and times → Prayer times**, choose your city or coordinates, the calculation method and the Asr school.
- Change a time to match your mosque, and the difference is kept on every other day. You can also set how long each prayer needs, before and after. Jumu'ah has its own settings.
- Any change rearranges the rest of the plan at once.

There is no off switch in the app. If you do not need prayer times, export the plan, set `"on": false` under `rules.prayer`, and import it again.

### Keeping several plans

Tap the plan name at the top to create, open, duplicate or delete plans. To clean up, tick several plans and delete them together, or press **Select older copies**; Undo brings them back. Plans do not avoid each other's sessions: follow one at a time, and use stories to mix several goals in one plan.

What belongs to you is the same in every plan, now and in plans you add later:

| The same in all plans | Belongs to one plan |
|---|---|
| Hours, special times, changed days, prayer times, busy times, planning rules | Tasks and stories, their order and dates |
| Routines and habits, with their history | Sessions you moved or placed |
| Events, also when you move or delete them | Notes, categories, name and start date |
| Finished sessions of a step that is in both plans, with the same name | |

When a change reaches another plan, that plan is laid out again at once, and the message says so, including a new finish date.

- **Keep one plan separate:** switch off **Same settings, events and finished sessions as my other plans** in **Planner → Rules → This plan**. Switched on again, it takes over the common settings.
- **Plans from before this version** can have different settings. The app then asks once which plan's settings count for all, and changes nothing until you answer.
- **Importing** asks whether to add the file as a new plan or replace the open one. If you already have that plan, it offers to update it instead of adding another copy. Your settings, events and finished sessions stay. To take the settings from the file, for example from a backup, choose that under **Settings, such as hours and prayers**.

### Saving plans as files

**Settings → Save plans as files → Choose folder** keeps one JSON file per plan, named after the plan, and updates it a moment after every change. This needs Edge or Chrome on a computer, with the app open. Phones cannot write to a folder, but their changes reach the files through sync the next time the app is open on the computer. The browser may ask you to allow access again after a restart; the app shows a **Continue saving** button when it does.

The files are copies, and each one holds everything: tasks, settings, routines, habits, events and progress. To load one, import it. A folder that is itself backed up, such as Google Drive, gives you an online backup too. When you delete a plan, its file moves to the subfolder **Deleted plans**.

### Splitting a big story into steps

In **Planner → New story**, enter the goal, an optional due date, and one step per line:

```text
Choose a design 2h
Build:
Home page 4h
Contact form 90m
```

If you only know the total, let the app split it, for example 40h into 8 equal steps. An existing task can be turned into a story with **More → Split into steps**; finished work is kept. Steps use the story's category, due date, start date and priority, and are scheduled in order. Sessions are kept short automatically (90 minutes by default), so a step can be long.

Categories are entirely yours: add, rename, colour or delete them in **Planner → Categories**. To start from nothing, use **Clear tasks and schedule**.

### Adding many tasks at once

Use **Planner → Add many at once**. Files are only measured on your device, never uploaded.

- **Folders and files:** the top folder becomes the category. Video and audio lengths are read automatically, and PDFs count pages × minutes per page. Lengths that cannot be read (for example some `.mkv` and compressed PDF files) are highlighted for you to correct.
- **Pasted list:** one task per line. `Heading:` or `# Heading` sets the category, and `12:34` means minutes:seconds.
- **CSV:** needs a `title` column. Optional: `category`, `length`, `pages`, `due`, `from`, `priority`, `type`, `link`, `note`.

[`examples/study-plan.json`](examples/study-plan.json) is a complete plan (Rust, Design Patterns, QNX and CCNA v2.0, with practice, projects, weekly reviews, prayer times, Ramadan and Eid). Load it with **Settings → Import a plan or backup**.

### Upgrading from an earlier version

Your saved plan is converted automatically the first time you open the new version, including progress, comments, rules and prayer times. It becomes your first plan, and the old data stays untouched in the browser. If you sync, reload the app on **every** device before editing: older versions cannot read the new format.

## More documentation

[`docs/`](docs/README.md) covers going live, sync problems, testing, the reasons behind the design, the project's history and its lessons.

## Run locally

```bash
python -m http.server 5500   # then open http://localhost:5500
node --test                  # tests, needs Node 20 or later
```

## Sync between devices (optional)

There are two ways, both free. GitHub is recommended: your plans are encrypted, and you can go back to earlier versions.

| | GitHub | Firebase |
|---|---|---|
| Who can read the plans | Only someone with your passcode | Anyone who knows your project and room ID |
| Changes arrive | Within about 30 seconds | Almost at once |
| Earlier versions | Every save, under **Settings → Earlier versions of this plan** | None |
| Upkeep | A new key when the old one expires | None |

### GitHub

1. On GitHub, create a **private** repository, for example `planner-data`. Leave it empty. Do not use the repository that holds the app.
2. Under **Settings → Developer settings → Personal access tokens → Fine-grained tokens**, generate a key. Choose **Only select repositories** and pick that repository. Under **Repository permissions**, set **Contents** to **Read and write**. Copy the key.
3. In the app, open **Settings → Sync between devices → GitHub**. Enter the repository as `yourname/planner-data`, the key and a new passcode of at least 10 characters.
4. On every other device, choose **Setup code**. Paste the code that the first device shows under **Setup code for another device**, and type the same passcode. On an iPhone, do this in the Home Screen app: Safari keeps separate storage.

**Write the passcode down.** Nobody can reset it. If you lose it, your plans are still on your devices: create a new empty repository and connect again.

When the key expires, the app says so. Generate a new one, press **Disconnect**, and connect again with the same repository and passcode. Nothing is lost, because every device keeps its own full copy.

**Moving from Firebase:** wait until every device says **Synced**, press **Disconnect** on each, then follow the steps above. Your plans stay on the devices and are merged again.

### Firebase

Firebase's free Spark plan is enough for this and has no time limit. The 30-day limit applies only to Firestore's *test mode* rules: once they expire, access is blocked (your data stays) until you publish the rules below.

1. In the Firebase Console, create a project, then **Build → Firestore Database → Create database**.
2. Under **Firestore Database → Rules**, publish:
   ```text
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /timetables/{room} {
         allow get, create, update: if true;
       }
     }
   }
   ```
   These rules do not expire. Anyone who knows your project and room ID can still read and change the plan. Use a room ID that is hard to guess, or add Firebase Auth.
3. In **Settings**, paste the web app config as JSON (double quotes around keys, no trailing comma), enter the same room ID on each device, and press **Connect**.

All plans are synced. A device that joins a room keeps its own plans and gets the others. Deleting a plan removes it from every device, but its cloud copy stays in Firestore until you delete it in the console.

If it does not connect: check that the database was created (not just the project), that test-mode rules have not expired after 30 days, that you opened the app over `https://` or `localhost` rather than `file://`, and that no ad blocker or VPN blocks `firestore.googleapis.com`.
