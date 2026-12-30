# Time Planner

Turns a list of tasks into a day-by-day schedule that fits the hours you actually have. It runs entirely in the browser: free, no account, no server, and it works offline once loaded.

**Open it:** https://abdelrahman-sameh.github.io/time-planner/ (on a phone, use "Add to Home Screen")

![Today: a card with the next session and the day under the sky, and the list of sessions, prayers and routines](docs/images/today.png)

## Start here

| I want to | Read |
|---|---|
| Use the app, from the first steps to every feature | [User guide](docs/USER-GUIDE.md) |
| Keep my computer and phone the same | [Sync between devices](docs/USER-GUIDE.md#sync-between-devices) |
| Solve a problem | [Questions and answers](docs/USER-GUIDE.md#questions-and-answers) |
| Change the app, or publish my own copy | [Developer guide](docs/DEVELOPING.md) |
| Know anything else: how it works, why, what was asked for | [All documents](docs/README.md) |

## What it does

- **Automatic scheduling:** each task gets the next free time, split into sessions where needed, with breaks between them.
- **Your availability:** hours and a planned amount per weekday, annual leave and other special times with their own hours, and repeating busy times (meals, commute, sleep, prayers). Hours can run past midnight.
- **Ramadan and the Eids** are predicted every year, and prayer times for every day.
- **Priorities and due dates:** high priority first, then the earliest due date. You get a warning when a task will finish late or there is no free time for it.
- **Several plans:** keep old, current and future plans side by side, each with its own tasks and schedule. Settings, events and finished sessions are the same in all of them.
- **Goals:** split something big into steps, with one due date and overall progress.
- **Routines:** things that repeat daily, weekly, monthly or yearly, at a time, after a prayer, or as a checklist, with their history.
- **Big changes made easy:** drag your goals into another order, swap two, or set one aside. You see the new dates before you save.
- **A way back:** the app keeps earlier versions of each plan by itself, and you can name a good one.
- **Habits to stop:** the days since the last time, your best, limits, urges you resisted, and when and why it usually happens.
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

## Your data

Plans stay in your browser. The public site and this repository hold only the empty app. Files that you import are measured on your device and never uploaded. If you switch on sync through GitHub, plans are encrypted with your passcode before they leave the device.

## Run locally

```bash
python -m http.server 5500   # then open http://localhost:5500
node --test                  # tests, needs Node 20 or later
```

No packages and no build step. [`examples/study-plan.json`](examples/study-plan.json) is a complete plan to try it with: Rust, Design Patterns, QNX and CCNA v2.0, with practice, projects, weekly reviews, prayer times, Ramadan and Eid. Load it with **Settings → Files, export and print → Import a plan or backup**.
