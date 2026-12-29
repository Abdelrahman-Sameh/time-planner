# Status

Checked on 30 December 2026. Rewrite this page after every finished task; it is not a log. What was done earlier is in [HISTORY](HISTORY.md).

**Current goal:** everyday use on a computer and a phone. No new feature until a week or two of use shows what is missing.

| Part | State |
|---|---|
| App | Free on GitHub Pages, from `master` |
| Data format | Version 10 |
| Sync | Through a private GitHub repository, encrypted |
| Tests | All pass: `node --test`. Browser checks lie beside the repository |

## Done recently

- A neutral black theme, a new font, and one card for now and the day on Today
- Another order of the stories by dragging or swapping, stories set aside, real deadlines
- Earlier versions of a plan on the device, and deleted plans that can come back
- Habits: limits and resisted urges. Due dates that follow the work, if switched on

## In progress

Nothing.

## Next steps

1. Every device needs the version with format 10 before anything is edited there. An older app stops syncing until it is reloaded.
2. Remove Firebase once nobody uses it ([steps](OPERATIONS.md#retire-firebase)).
3. An idea to decide on: on wide screens, the tabs on the left instead of on top. The phone keeps them at the bottom.
4. Later, perhaps a phone app ([ideas](DECISIONS.md#possible-next-steps)).

## Known problems

- **Never tested by the makers:** a real iPhone, and notifications while the app is closed (not possible without a phone app).
- **For whoever uses it:** calculated times can differ by a few minutes from a local timetable, and the first day of Ramadan or an Eid by a day. Both can be corrected under **Planner → Days and times**.
- Rare: when two sessions were moved by hand and one is put back, it can stay marked as placed by the user, and a later session can swap with another. Found once by the random test, also in the version before. No work is lost; **Let the planner decide** or Undo clears it.
- Earlier versions are on one device only. Clearing the browser's data removes them.
- Limits that are known and accepted are in [DECISIONS](DECISIONS.md#known-limits).

What concerns only the owner, such as devices to update, is in the private notes beside this repository.
