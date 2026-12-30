# User guide

How to use Time Planner, from the first ten minutes to everyday habits. The pictures show an example plan.

| Part | What is in it |
|---|---|
| [The idea](#the-idea) | What the app does for you, and the words it uses |
| [First steps](#first-steps) | From an empty planner to a plan you can follow |
| [Every day, week and month](#every-day-week-and-month) | The routine that keeps a plan alive |
| [The screens](#the-screens) | What is where |
| [Tasks and goals](#tasks-and-goals) | Adding, splitting, importing |
| [Changing the plan](#changing-the-plan) | Moving sessions, late changes, days off, due dates |
| [Your days and times](#your-days-and-times) | Hours, leave, Ramadan, prayers, busy times |
| [Routines, habits and the weekly review](#routines-habits-and-the-weekly-review) | What repeats, what should stop, and how the week went |
| [Several plans](#several-plans) | What they share, and what they don't |
| [Saving, backup and sync](#saving-backup-and-sync) | Where your data is, and how it gets to your phone |
| [Questions and answers](#questions-and-answers) | When something looks wrong |

## The idea

You say **what** has to be done and **when you are free**. The app decides which task goes where, day by day. When something changes, it works the plan out again. You only follow it and tick things off.

| Word | Meaning |
|---|---|
| Task | Something to do, with a length, such as "Write report, 1h 30m" |
| Session | The time in your day when you work on a task. A long task has several |
| Goal | Something big, such as a course or a project. Its steps are tasks |
| Category | A label for tasks, such as "Work", with a colour |
| Event | An appointment. It has a fixed time, and work is planned around it |
| Routine | Something that comes back, such as exercise every day |
| Habit to stop | Something you want to do less. You note when it happens |
| Busy time | Time that is never free, such as lunch |
| "Plan up to" | How much of your free time may be filled, so that a day has room to breathe |

## First steps

1. **Open the app.** On a phone, use "Add to Home Screen" and open it from there. It needs no account.
2. **Set your hours** in **Settings → Free hours**: when you are free on each weekday, and how much of that to fill. Start with less than you think you can do.
3. **Set your city** under **Settings → Prayer times**.
4. **Add what you want to do.** Press **Add** and type a few tasks, make a goal with steps, or import a course folder ([Tasks and goals](#tasks-and-goals)).
5. **Look at the result** in **Calendar**. The date of the last session is on **Today**, under "The whole plan".
6. **Using two devices?** Set up [sync](#saving-backup-and-sync) once.
7. **On a computer,** pick a folder under **Settings → Files, export and print**. Then every plan also exists as a file.

To see a full example first, load [`examples/study-plan.json`](../examples/study-plan.json) with **Settings → Files, export and print → Import a plan or backup** and choose to add it as a new plan.

## Every day, week and month

| When | What to do | Why |
|---|---|---|
| Start of the day | Open **Today**. The large line says what is next | One look is enough |
| During a session | Press **Done** when you finish, or **15 more minutes** if you need them | The app learns how long things really take |
| You finished only a part | **Part of it**, then how much | That part counts, and the rest gets a new time |
| The day changes | **Change today**: busy, less, more time, days off | The rest moves by itself |
| A habit you want to stop happens | **It happened** | The days are counted, and a pattern shows |
| You forgot to tick something | Answer **How did it go?** on Today | Without an answer the work gets a new time after an hour. Nothing is lost |
| Start of the week | Read the notice about last week, press **See the week** | See what helped, and adjust |
| Now and then | Read the **Suggestion** on Today | It only changes something if you agree |
| Once a month | Compare a prayer time with your mosque. Look at the date of your plan files or your last sync | Small errors stay small |
| Before a holiday or a busy time | Enter it under **Settings → Holidays and leave** | The plan stays true |

**If you fall behind:** do nothing special. Missed work moves on by itself. If due dates no longer fit, one notice says so, and **Replan** shows your choices.

## The screens

There are five: **Today**, **Calendar**, **Tasks**, **Routines** and **Settings**. On a computer they stand at the side, on a phone at the bottom.

### Today

![Today: a card with the next session and the day under the sky, the list of the day and the numbers of the plan](images/today.png)

- **The week on top:** the bars show how full each day is. Tap a day to see it.
- **The large line:** what is on now or next, with the buttons for that moment.
- **The day card:** what to do now or next. Below it is the whole day: the real sky of that date in your city with the prayers over it, and your sessions by name under it. Tap one to open it. Narrow ones show only their colour.
- **The list:** sessions, routines, prayers and busy times in order. Tick on the right, tap a title to change it. Below are the routines without a time and your habits to stop.
- **On the right, on a phone below:** the goal you are working on, the whole plan in numbers, and notes. If the app has a suggestion, there is one at a time.
- **Change today:** for everything that goes differently ([below](#when-the-day-goes-differently)).
- Prayers and busy times that are over fold into one line, **Earlier**.

<img src="images/phone.png" alt="Today on a phone" width="260">

### Calendar

![The week in the calendar, with sessions, prayers and a routine](images/week.png)

| View | For |
|---|---|
| Day, Week | Drag a session to move it, or its lower edge to change its length. On a phone, press and hold first. Tap empty space to add something |
| Month | How full each day is, due dates, events, and when a habit happened. Tap a day to open it |
| List | Everything in order, with a search and a filter |
| Review | How a week went: see [Looking back on a week](#looking-back-on-a-week) |

### Routines screen

Your routines, and below them your [habits to stop](#habits-to-stop).

### Tasks

Your goals with their steps, and tasks that belong to no goal. Open a goal to change its steps. **Change order** decides what comes first.

### Settings

The first page shows what is set now. Every line opens a page of its own, and **Settings** at the top leads back.

| Group | Pages |
|---|---|
| Your time | Free hours, Prayer times, Busy times, Holidays and leave |
| How the plan works | Sessions and breaks, Adjusting by itself, Categories |
| Plans and safety | Recent changes, All plans, This plan, Sync between devices, Files, export and print |
| This device | Appearance and notifications, and this guide |

### On every screen

- **Add** makes a task, a goal, an event, a routine, a habit to stop, or many tasks at once. The message says when a new task is planned.
- **Search** finds goals, tasks, events, routines and settings, and opens them.
- **Back**, in the browser or on the phone, returns to the screen before, at the same place.
- **The name of the plan** opens the list of plans. The point beside it shows whether everything is synced.
- On a computer, **N** adds something, and **/** or Ctrl+K searches.

## Tasks and goals

### Adding a task

Press **Add**, on any screen. Only the name is needed:

```text
Write report 1h 30m #work !high due:thursday from:tomorrow
Clean Code 464 pages #books
```

| You can add | Example |
|---|---|
| Length | `90m`, `1.5h`, `1h 30m`. Without one it is 30 minutes |
| Pages instead of a length | `464 pages` |
| Category | `#work` |
| Priority | `!high` or `!low` |
| Due date, first possible date | `due:friday`, `from:2027-02-01` |
| A link | Paste it |
| Repetition | `every day at 17:30` makes it a [routine](#routines) |

High priority goes first, then the earliest due date, then the order in **Tasks**.

### Splitting a big goal

Press **Add**, then **Goal**. Enter the goal, an optional due date, and one step per line:

```text
Choose a design 2h
Build:
Home page 4h
Contact form 90m
```

If you only know the total, let the app split it, for example 40h into 8 equal steps. An existing task becomes a goal with **More → Split into steps**; finished work is kept. Steps follow each other in order and take the category, dates and priority of the goal. Sessions are kept short automatically (90 minutes by default), so a step can be long.

### Adding many tasks at once

Press **Add**, then **Many at once**. Files are only measured on your device, never uploaded, and you can check everything before it is added.

- **Folders and files:** the top folder becomes the category. Video and audio lengths are read automatically, and PDFs count pages × minutes per page. Lengths that cannot be read (for example some `.mkv` and compressed PDF files) are highlighted for you to correct.
- **Pasted list:** one task per line. `Heading:` or `# Heading` sets the category, and `12:34` means minutes:seconds.
- **CSV:** needs a `title` column. Optional: `category`, `length`, `pages`, `due`, `from`, `priority`, `type`, `link`, `note`.

### Colours

Each goal has its own colour on every screen; change it in the goal. Categories colour routines and single tasks. Grey is an event, orange is now, green is done. Add, rename, colour or delete categories in **Settings → Categories**.

Light and dark are in **Settings → Appearance and notifications**. On an iPhone, the strip behind the clock stays dark in both, because iOS writes the clock in white. **Print** always uses the light colours.

To start from nothing, use **Clear tasks and goals** in **Settings → This plan**.

## Changing the plan

Almost everything can be taken back with **Undo**, which is on offer until your next change.

### Moving a session

Tap it and change its time, or drag it in the day or week view. Before you save, the window says where it will really go.

- **It stays where you put it**, and the work after it on that day follows. Moving your first session from 9:00 to 13:00 starts the whole day at 13:00. If you move it to another day, the next work fills the gap.
- **Put it back, and the plan is exactly as it was.** Nothing stays cut in two or marked.
- **Prayers, appointments and finished sessions come first.** A session that meets one stops there, and the rest follows after it.
- **Keep it here** and **Let the planner decide**, in the same window, fix a session or give it back. In **Calendar**, one button gives back every session you placed.
- **If you miss a session you moved**, the app offers to reschedule it like any other.

### When the day goes differently

| Situation | Press |
|---|---|
| Busy for a while, or for the rest of the day | **Change today → Something came up** |
| Tired, or less time | **Change today → I can do less today** |
| More time than planned | **Change today → I have more time** |
| A trip, an illness, a few days of rest | **Change today → Days off**: tomorrow, or from one day to another |
| Only a part of a session is finished | **Part of it** on Today or in the session: a quarter, half, most or all of it |
| Not this session today | **Not today** |
| Finished earlier | **Finished now** in the session, or **Done** on Today |
| No work on one later day | Tap the day in **Settings → Free hours**, then **Take the day off** |
| Missed something | Nothing. Or answer **How did it go?** with **Done**, **Part of it** or **Not done** |

**Missed work looks after itself.** An hour after a session ended without a tick, its work gets a new time: today if there is room, otherwise on the next days. The question stays on Today for a week, in case you did the work after all.

**If the days get too full,** the app notices. After three days in a row with less than 60% done it plans 20% less a day, and more again after three good days. The same works for a single weekday. You can switch this off under **Settings → Adjusting by itself**.

### Changing something without fear

- **You see it first.** A change that ends your plan a week later, misses a due date or deletes several things opens a window: what would be deleted, the new last day, and how many sessions move. Nothing is saved until you press **Save the change**.
- **Undo** appears after every other change.
- **Settings → Recent changes** lists every change, also after a restart. **Go back…** first says what returns.
- What you finished, and your events, always stay.
- If a window closes by accident, **Open again** brings back what you typed.

### Changing the order of big goals

For a big change, such as doing one course before another. Press **Change order** in **Tasks**.

- **Drag** a goal by its handle, or use the arrows. On a phone too.
- **Swap** two goals: choose both at the top and press **Swap**. The work in between stays in its place.
- **Set aside** takes a goal out of the plan without deleting anything. To put one course in the place of another, move the new one there and set the old one aside. **Bring back** returns it with all its steps and finished work.
- **Real deadline** marks a due date that must not move, such as a booked exam.

Each time, the window shows when every goal would start and end, which due dates move with it, and what would be late. Nothing changes until you press **Save the new order**. Finished work stays, and so do steps that have their own dates, such as a weekly review.

### When due dates no longer fit

After a change of hours the sessions are laid out again at once. Due dates stay, because the app cannot know which of them are real deadlines. If some no longer fit, one notice says how many and by how much. Press **Replan** there, or **Due dates that no longer fit** in **Settings → Sessions and breaks** at any time. The window works out each way before you choose:

| Way out | What it does |
|---|---|
| **Keep my hours, move the due dates** | Each date that is missed moves to about a week after its work ends. No session moves. Under **Show the dates**, untick real deadlines, such as a booked exam |
| **Keep the dates, more time on** your long days | The least that is enough, on the weekdays that already have the most time. Counts for all plans |
| **Keep the dates, a little more every day** | The least that is enough, until the last date that is missed. For this plan only |

A way that would not be enough is not offered. If you have more time than before, tick **Also bring dates closer that have more than a week to spare**. For a single late item there is also **Do it first**.

Dates that you untick are remembered as real deadlines. If you do not want to be asked each time, tick **From now on, move them by itself each morning when needed**. A notice then says what moved, and **Put them back** undoes it. Real deadlines stay, and you still get a warning about them.

### How it adapts

Switch this on or off in **Settings → Adjusting by itself**, which also lists everything it has learned.

- **By itself:** work left open moves to the next free time after its day. After 5 finished sessions in a category, new sessions get the time that work really takes. After three weak days in a row (under 60% done), every day is planned 20% lighter. After two weak ones on the same weekday, that weekday is planned 20% lighter, and it fills up again after two good ones.
- **Only if you agree:** moving a routine to the time you really do it, shortening one you keep missing, and turning something you add again and again into a routine. These appear as a **Suggestion** on Today.

It uses simple counts of your own history, on your device. Prayer times and the hours you set are never changed. In a synced plan, it waits until it has the latest version from the cloud.

## Your days and times

![Free hours: the next two weeks and the usual week](images/days.png)

Everything is in **Settings**, under **Your time**:

- **Free hours**, your usual week: one row for days with the same hours. Tap a day to move it to another row. An end before the start runs past midnight.
- **Holidays and leave:** one entry each, with days off, your usual hours, or other hours per weekday. Add your annual leave or any other event here. Ramadan and the Eids are always listed, with expected dates. After the sighting of the moon, correct the first day if it differs.
- **One day only:** tap it under **Your next two weeks** in **Free hours**.
- **Busy times:** what repeats and is never free, such as meals or the way to work.

A changed day wins over a special time, and a special time over the usual week. Of two special times that overlap, the shorter one counts, such as a trip during your leave.

### Prayer times

They are calculated on your device for every date, so they follow the seasons and daylight saving time, and they are always kept free.

- Sessions are never planned during a prayer, and a session you move onto one is placed after it. Appointments stay where you put them, with a warning.
- Choose your city or coordinates, the calculation method and the Asr school.
- Change a time to match your mosque, and the difference is kept on every other day. You can also set how long each prayer needs, before and after. Jumu'ah has its own settings.

There is no off switch in the app. If you do not need prayer times, export the plan, set `"on": false` under `rules.prayer`, and import it again.

## Routines, habits and the weekly review

### Routines

Type them after **Add**, or use the **Routines** screen, which also has ready-made sets to start from:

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

![A habit to stop: the days since the last time, a picture of 12 weeks, and the usual time and reason](images/habits.png)

For something you want to do less, or not at all. Add it in **Routines → Habits to stop** with the last time it happened, and what you will do instead. Then press **It happened** each time, on Today or in Routines.

- **The big number** is the time since the last one. Your best time is next to it.
- **What led to it** is optional. Pick a reason or type your own.
- **The picture** shows the last 12 weeks, day by day. Next to it: how often in the last 30 days, and in the 30 days before.
- **I resisted** counts the times you did not give in. It does not touch the days since the last time.
- **At most** sets a limit instead of zero, for example 2 times a week. The big number then shows how much of it is used, and turns orange above it.
- **Usual time and reason** appear after 4 entries within 90 days, if there is a pattern. Shortly before that time, Today says so, and so does a notification if you switched them on and the app is open.
- **In the calendar**, the month shows the days, and the line at the top counts them. To keep a habit out of sight, untick **Show it on Today and in the calendar**.
- **Forgot one, or pressed by mistake?** Choose another day and time in the window, or open **Every time** to change or remove an entry.

Habits never move your sessions. Sync through GitHub encrypts them, but plan files and exports contain them in readable form. Use a neutral name for something very personal, and think of it before you give a plan file to somebody.

### Looking back on a week

![The weekly review: done and planned per day, finished steps, routines](images/review.png)

**Calendar → Review** shows what you finished, day by day next to what was planned, by subject, your routines and your habits to stop. The arrows lead to other weeks.

- It is compared with the week before. While a week is still running, only the same days count, so that Monday is not compared with a whole week.
- In the first three days of a new week, a notice on top sums up the last one. **See the week** opens it, **OK** closes the notice.
- It counts the open plan. Work that you did only in another plan is in that plan's review.

## Several plans

Tap the plan name at the top to create, open, duplicate or delete plans. **Follow one at a time**, because plans do not avoid each other's sessions. To mix goals, put them into one plan as goals.

What belongs to you is the same in every plan, now and in plans you add later:

| The same in all plans | Belongs to one plan |
|---|---|
| Hours, special times, changed days, prayer times, busy times, planning rules | Tasks and goals, their order and dates |
| Routines and habits, with their history | Sessions you moved or placed |
| Events, also when you move or delete them | Notes, categories, name and start date |
| Finished sessions of a step that is in both plans, with the same name | |

When a change reaches another plan, that plan is laid out again at once, and the message says so, including a new finish date.

- **Keep one plan separate:** switch off **Same settings, events and finished sessions as my other plans** in **Settings → This plan**. Switched on again, it takes over the common settings.
- **Older plans** can have different settings. The app then asks once which plan's settings count for all, and changes nothing until you answer.
- **Importing** asks whether to add the file as a new plan or replace the open one. If you already have that plan, it offers to update it. Your settings, events and finished sessions stay. To take the settings from the file, for example from a backup, choose that under **Settings, such as hours and prayers**.
- **Cleaning up:** tick several plans and delete them together, or press **Select older copies**.

## Saving, backup and sync

Every change is saved at once, in the browser of the device you are using. There is no save button.

| Copy | How | Can be read by |
|---|---|---|
| On the device | By itself | Whoever uses that browser |
| Plan files on a computer | **Settings → Files, export and print → Choose folder** | Whoever can open the folder |
| Private GitHub repository | Sync, below | Only someone with your passcode |
| A single export | **Settings → Files, export and print → Export this plan (.json)** | Whoever has the file |

### Going back to an earlier version

**Settings → Recent changes** protects you from decisions that turn out wrong. The app keeps the plan by itself:

- before every change you make, with its name and what it did, and
- at the start of each day you open it.

**Go back…** beside a change restores the plan and its settings from before it. What you changed after it goes back too.

When you are happy with the plan, give it a name and press **Save this version**. Such a version stays until you delete it. Of the others, the last 60 changes, the last 30 big ones and the last 30 mornings are kept.

**Look** says what would come back and what would go. **Go back to this version** brings its tasks, their order and their dates. Your events and finished sessions stay, and the plan you leave is kept too. The settings, such as your hours, change only if you tick **Also bring back the settings of that time, in all plans**.

A deleted plan is listed under **Deleted plans** in the list of plans, on the device where it was open before.

These versions are on this device only, and are gone if you clear the browser's data. With sync through GitHub, **Every save on GitHub** in the same window has older saves from all devices. A plan file or an export is a copy outside the browser.

### Plan files

One JSON file per plan, named after the plan and updated a moment after every change. This needs Edge or Chrome on a computer, with the app open. Phones cannot write to a folder, but their changes reach the files through sync the next time the app is open on the computer. After a restart the browser may ask you to allow access again; then press **Continue saving**.

The files are copies. Each one holds everything: tasks, settings, routines, habits, events and progress. To load one, import it. A folder that is itself backed up, such as Google Drive, gives you an online backup too. When you delete a plan, its file moves to the subfolder **Deleted plans**.

### Sync between devices

There are two ways, both free. GitHub is recommended: your plans are encrypted, and you can go back to earlier versions.

| | GitHub | Firebase |
|---|---|---|
| Who can read the plans | Only someone with your passcode | Anyone who knows your project and room ID |
| Changes arrive | Within about 30 seconds | Almost at once |
| Earlier versions | Every save, under **Settings → Recent changes** | None |
| Upkeep | A new key when the old one expires | None |

**The first device**

1. On GitHub, create a **private** repository, for example `planner-data`. Leave it empty. Do not use the repository that holds the app.
2. Under **Settings → Developer settings → Personal access tokens → Fine-grained tokens**, generate a key. Choose **Only select repositories** and pick that repository. Under **Repository permissions**, set **Contents** to **Read and write**. Copy the key.
3. In the app, open **Settings → Sync between devices → GitHub**. Enter the repository as `yourname/planner-data`, the key and a new passcode of at least 10 characters.
4. **Write the passcode down.** Nobody can reset it.

**Every other device**

1. On an iPhone, add the app to the Home Screen first and continue there: Safari keeps separate storage.
2. On the first device, press **Setup code for another device**.
3. On the new one, open **Settings → Sync between devices → Setup code**, paste the code and type the same passcode.

**Good to know**

- Wait for **Synced** before you close the app after a change, and on the other device before you start.
- Changes made on both devices while one was offline are combined. The newest change of each thing wins.
- All plans are synced. A new device keeps its own plans and gets the others. A plan you delete disappears from every device.
- When the key expires, the app says so. Generate a new one, press **Disconnect**, and connect again with the same repository and passcode. Nothing is lost.
- If you lose the passcode, your plans are still on your devices: create a new empty repository and connect again.
- Never send a key, passcode or setup code to anybody, and hide them in screenshots.

### Firebase

Kept for people who already use it. The free Spark plan has no time limit; the 30-day limit applies only to Firestore's *test mode* rules.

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
   Anyone who knows your project and room ID can still read and change the plan. Use a room ID that is hard to guess.
3. In **Settings → Sync between devices → Firebase**, paste the web app config as JSON (double quotes around keys, no trailing comma), enter the same room ID on each device, and press **Connect**.

Deleting a plan removes it from every device, but its cloud copy stays in Firestore until you delete it in the console.

If it does not connect: check that the database was created (not just the project), that test-mode rules have not expired, that you opened the app over `https://` or `localhost`, and that no ad blocker or VPN blocks `firestore.googleapis.com`.

**Moving to GitHub:** wait until every device says **Synced**, press **Disconnect** on each, then follow the steps for GitHub. Your plans stay on the devices and are merged again.

## Questions and answers

**Does it cost anything, and will it stay online?** It is free. The site is published by GitHub and has nothing that runs out. Only a GitHub key can have an end date, and then you make a new one.

**Can strangers see my plan?** No. The public site holds only the empty app. Your plans are in your browser, and encrypted in your private repository if you sync.

**Why do I get a warning that something finishes late?** Your due dates were set for more time than you have now. Nothing is lost. Press **Replan**.

**Why is a session cut in two?** Something with a fixed time is in between: a prayer, an appointment, a routine or the end of your hours. When that goes away, the parts join again.

**Why did a session not go where I put it?** The message says why. Prayers, appointments, finished sessions and the end of the day come first.

**My phone shows something else than my computer.** Open the app on both, and wait for **Synced** on each. If one asks for an update, close it completely and open it again.

**The app still looks old after an update.** Close it completely and open it again. On a computer, close the tab.

**It says that this plan was saved by a newer version.** This device still has the old version. Close the app and open it again. Nothing is lost meanwhile.

**What happens to my plans when the app is updated?** They are converted by themselves when you open the new version, with all progress. If you sync, update **every** device before you edit.

**The schedule does not change when I change something.** Switch on **Update the schedule as soon as something changes** in **Settings → Sessions and breaks**. Plans from very old versions start without it and show a button instead.

**I changed something by mistake.** Use **Undo**. Later: **Settings → Recent changes**. See [Going back to an earlier version](#going-back-to-an-earlier-version).

**Can I replace one course with another?** Yes, without losing the first one. See [Changing the order of big goals](#changing-the-order-of-big-goals).

**How do I add a new course to a plan I follow?** As a new goal in the same plan, or with **Add many at once**. Its place in the order decides when it starts. What is finished stays finished.

**Does it work without internet?** Yes, once it has been opened. Changes are sent as soon as there is a connection.

**Can it remind me when it is closed?** Not by itself. Use **Settings → Files, export and print → Export to calendar (.ics)** and import that file into your phone's calendar. Export it again after bigger changes.

More about problems with sync, keys and files is in [Operations](OPERATIONS.md#when-something-goes-wrong).
