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
- A day does not end at midnight for someone who works until 02:00.
- Updates from another device must wait while the user is typing.

Other rules that paid off:

- Link by id, never by title.
- Store what was credited, not only what was planned, so finished work survives changes in pace.
- Compute learned values each time and do not store them. There is then nothing to migrate or merge.
- Change what the app planned freely; change what the user typed only after they agree.
- Offer Undo for everything that removes or replans.

## Data and sync

- Give the format a version number at once. Older versions must refuse newer data, not overwrite it.
- Never let an import replace data without asking. Offer "add" first, and recognise something that is already there, or copies pile up.
- Merge small facts, such as a tick or a note, by their own timestamps. Two devices can save in the same millisecond, so decide ties in the same way on both.
- Encrypted data without a way to reset the passcode needs a clear warning before it is used.
- Files that a browser writes into a folder can stop silently when the permission ends. Show the time of the last save.

## Hosting on GitHub Pages

- Free for public repositories only. Making the app's repository private takes the site down. Keep code and data in separate repositories, so the data can be private.
- **All `OWNER.github.io/NAME` sites share one browser storage.** Prefix every key, load no third-party code, never clear storage that is not yours. It also means data follows the app to a new name.
- iPhone: Safari and a Home Screen app have separate storage. Do the setup inside the Home Screen app.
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
- A plan's finish date depends on when it is imported. Tell the user it can move by a few days.
