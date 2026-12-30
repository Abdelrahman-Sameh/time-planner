# Lessons

What this project taught, for changes here and for similar projects.

## Before building

- **Ask first:** which devices, who may read the data, is anything there already, how fresh must it be? Sync was built twice because privacy came up late.
- **Look at your other projects.** The better sync design already existed in one of them.
- **Ask whether each part is really used.** The backend was never called by anything.
- **Keep personal content out of the code from the first day.** Taking the courses out later needed a rewrite and a migration.

## Planning and state

Most planning bugs were one mistake in different clothes: **a replan quietly undid something the user had decided, or dropped work without saying so.** Check every new feature against these:

- A moved session: what follows it, including the later parts of the same task, must not jump in front.
- A gap after a manual change must not be filled in a way that breaks the order.
- The session in progress stays where it is.
- Work that no longer fits is reported, never dropped.
- Moved sessions that were missed, or whose task was deleted, need an answer too.
- A day does not end at midnight for someone whose hours run past it.
- Updates from another device must wait while the user is typing.

**Better than checking each case: work the plan out from its inputs every time, and never write a result back into an input.** "Take it back and the old plan must return" was one test that found what all the single rules had missed.

Other rules that paid off:

- **Undo must be newer than what it undoes.** It put back the old plan, but a tick already copied to another plan had the later time and came straight back. Whatever is merged by time needs a new time on Undo too.
- An Undo that restores everything must disappear at the next change, or it removes that one too.
- After an action, say what really happened, by comparing before and after. "Moved to 11:30. The other 28 minutes follow after Dhuhr" is worth more than "Saved".
- When entries need odd names to be told apart, such as "Ramadan, Saturday", the data model is missing a level.
- Link by id, never by title.
- Store what was credited, not only what was planned, so finished work survives changes in pace.
- Compute learned values each time and do not store them. There is then nothing to migrate or merge.
- Change what the app planned freely; change what the user typed only after they agree.
- Offer Undo for everything that removes or replans.

- **A clock can be wrong.** A device whose clock runs behind gave a removal an older time than the entry it removed, so the entry came back. Give a change the time "now, but at least one more than what it changes".
- **Test the random test.** Ours repeated itself after 10,466 numbers, because the generator multiplied numbers too large for JavaScript to hold exactly. Different seeds ran the same cases, and the counts looked impressive. `Math.imul` fixed it, and the next run found a bug. Print a few cases and look for repeats.

## Interface

- A setting is found by its name, not by where it was built. When a screen needs sub-tabs to hold everything, it is two screens.
- Decide what colour means before choosing colours. Then keep everything else neutral.
- Dark mode is its own palette: dark grey rather than black, softer colours, and its own check.
- Measure contrast with a script that reads the finished page, in both themes. It found faint text that looked fine in pictures, mostly where something was made transparent to look quiet.
- Put the theme on the page before the first paint, or dark mode starts with a white flash.
- Printing has its own colours. Look at the print view in both themes.
- Look at real screens with real data, and at an empty plan, a full one and a phone.
- When a check is slow, measure before raising its time limit. The app itself was slow.
- Draw only what can be seen. Hidden tabs and closed sections cost as much as visible ones.

- **Ten warnings with one cause are one warning.** After a change of hours, every later subject reported its due date, each with a button that would have made things worse for the others. Say it once, with the way out next to it.
- When a setting changes, look at everything that was set with the old value in mind. Here these were the due dates.

## Data and sync

- Give the format a version number at once. Older versions must refuse newer data, not overwrite it.
- Never let an import replace data without asking. Offer "add" first, and recognise something that is already there, or copies pile up.
- Merge small facts, such as a tick or a note, by their own timestamps. Two devices can save in the same millisecond, so decide ties in the same way on both.
- **Ask of every field whether it belongs to the person or to the document.** Settings were stored in each plan, because each plan had to be complete. That is right for storage, but the user expects one change to count everywhere.
- **Keep a time for each fact, also for its removal.** Then "the newest wins" is the only rule, and copies can meet in any order. Without a mark for removals, an old copy brings deleted things back.
- **Passing something on is not an edit.** If it raises the version of the receiving copy, an old copy can beat newer work from another device.
- Test merging with random sequences on several devices, and plant mistakes in a copy to see whether the test notices them. Two of eight went unnoticed at first.
- Encrypted data without a way to reset the passcode needs a clear warning before it is used.
- Files that a browser writes into a folder can stop silently when the permission ends. Show the time of the last save.

## Hosting on GitHub Pages

- Free for public repositories only. Making the app's repository private takes the site down. Keep code and data in separate repositories, so the data can be private.
- **All `OWNER.github.io/NAME` sites share one browser storage.** Prefix every key, load no third-party code, never clear storage that is not yours. It also means data follows the app to a new name.
- iPhone: Safari and a Home Screen app have separate storage. Do the setup inside the Home Screen app.
- iPhone: the icon and the style of the clock area are read once, when the app is added to the Home Screen. Later changes reach only new installations, so the page has to work with the old setting.
- Commits publish the author's email address. Set the `noreply` address before the first push.
- Before each push, read the examples, tests and documents too. A search for emails, keys and links does not find someone's real hours, city or habits. Build examples with a script that replaces them.
- What was pushed once stays in the history. Checking before the first push is much cheaper than cleaning up afterwards.
- After a deployment, compare the live files with the commit. The page can answer while still serving the old version, and a site that was taken down can answer from a cache for about ten minutes.
- Serve the network first and the cache second, or users keep seeing the old version.
- Firebase's 30-day limit applies only to its test-mode rules. Look at the rules before warning about a deadline.

## Working together

- One branch and small commits are enough for one person. A branch per feature meant changing the Pages setting every time.
- Pushing changes the live site, so ask first.
- Give click-by-click steps with the names on the screen. After each "done", check what can be checked from outside, instead of assuming it worked.
- Retire the old thing last, and prefer reversible steps: make private rather than delete.
- Say what was not tested.
- **A folder that is on GitHub has the name of its repository, and private files lie beside it, not inside.** Here the public repository was the project folder itself, and only a local ignore list kept private files out of it. A fresh clone would not have had that list.
- Scripts should find the project from their own location. A fixed path in 14 of them stood in the way of tidying up.
- **A guide and a reference are two documents.** The README grew with each feature until it was complete and hard to start with. Somebody new needs the first ten minutes and the daily routine; somebody who knows the app looks one thing up. Somebody who changes it needs the process and recipes.
- Write down each wish of the user with the test that protects it. Otherwise a later change undoes it, and nobody notices until the user does.
- A plan's finish date depends on when it is imported. Tell the user it can move by a few days.
