# Operations

Steps for running the planner. `OWNER` is the GitHub account name.

## Where everything lives

| What | Where | Who can read it |
|---|---|---|
| The app's code | Public repository `time-planner`, branch `master` | Everyone |
| The live site | `https://OWNER.github.io/time-planner/`, published by GitHub Pages from `master`, folder `/ (root)` | Everyone; it holds no plans |
| Plans | Browser storage on each device | That browser |
| Synced plans | Private repository, for example `planner-data`, encrypted | Only with the passcode |
| Plan files | The folder picked under **Settings → Save plans as files** | Whoever can open the folder |

There is no server, and nothing to pay or renew except the GitHub key, if it has an end date.

**Which repository may be private?** `planner-data` must be private. `time-planner` must stay public: on GitHub's free plan, Pages does not publish private repositories, so the app would go offline on every device. The synced plans would survive, but there would be no app to open them. Visitors of the public site only see an empty planner.

## Put a change live

1. If the data format changed, export the plans first: **Settings → Export this plan (.json)**.
2. Run `node --test` and the browser checks ([TESTING](TESTING.md)).
3. Commit on `master` and push. Pushing changes the live site, usually within two minutes.
4. Compare the live files with the commit:
   ```bash
   bash .claude/skills/planner-feature/check-live.sh
   ```
5. Reload the app on every device before editing.

## Undo a change

`git revert COMMIT`, test, then push. Do not rewrite the history of `master`, except as described under [Remove something private](#remove-something-private-from-the-public-repository).

If the change raised `VERSION`, do not go back: plans saved in the newer format cannot be read by the older version. Fix it forward.

## Set up a new device

1. Open the site. On an iPhone, add it to the Home Screen first and continue inside that app, because Safari keeps separate storage.
2. On a device that already syncs: **Settings → Setup code for another device**.
3. On the new device: **Settings → Sync between devices → Setup code**. Paste the code and type the passcode.
4. Tick a session on one device and check that it appears on the other within about 30 seconds.

First-time setup is in the [README](../README.md#sync-between-devices-optional).

## When something goes wrong

| What you see | Cause | What to do |
|---|---|---|
| "GitHub did not accept the key" | The key expired or was deleted | Make a new one, press **Disconnect**, connect again with the same repository and passcode |
| "It needs Contents: Read and write" | The key can only read | Change the key's permissions on GitHub |
| "GitHub could not find that repository" | Wrong name, or the key does not cover it | Check the name and the key's repository list |
| "That repository is public" | Plans would be stored in a public place | Make the repository private |
| "Plan files but no lock file" | `data/key.json` was deleted | Restore it from the repository's history |
| Passcode lost | Nobody can reset it | Plans are still on the devices. Create a new empty repository and connect again |
| Plan files have an old date | The browser wants permission again | **Settings → Save plans as files → Continue saving**, or choose the folder again |
| A plan was changed or emptied by mistake | | **Undo**, or **Settings → Earlier versions of this plan** if it syncs through GitHub |
| A plan was deleted by mistake | | Import its file from the "Deleted plans" subfolder |
| The app still looks old | The old page is still open | Close it completely and open it again |

## Move to another repository or name

Used for `Study-Planner` → `time-planner`. The order matters: nothing is retired before its replacement works.

1. Check that the new name is free, and change it in the title, manifest and README.
2. For a clean history: keep the old one in a local tag, make one new commit, and set the commit address to GitHub's `ID+NAME@users.noreply.github.com`. Never push the tag. Search the files and the commit for email addresses, private links and keys.
3. Rehearse with a copy of real data and both versions served side by side.
4. Create an **empty** public repository, push only `master`, and turn on Pages.
5. Compare the live files with the commit.
6. Make sure every device has synced or exported. An older version cannot read plans that the new one has updated.
7. Computer: open the new address in the same browser. Sites of one account share browser storage, so the plans are already there.
8. Phone: a Home Screen app starts empty at a new address. Connect it to sync before removing the old icon.
9. Check that plan files are still being written, by their dates.
10. Only then make the old repository **private**. That takes its site down and can be undone; deleting it cannot.

Do not rename the storage keys, the save folder or the local project folder during a move. They are not visible, and renaming them loses settings.

## Remove something private from the public repository

A new commit removes it from the files, but not from the history.

1. If it is a key or a password, cancel it first. Assume that someone has it.
2. Correct the files, test and push.
3. Ask the owner before replacing the history, because it overwrites what is on GitHub.
4. Keep the current history in a local tag. Never push that tag.
5. Make one new commit from the same files (`git commit-tree "HEAD^{tree}"`) and check that `git diff` between old and new is empty.
6. Push with `--force-with-lease=master:OLD_COMMIT`, which stops if GitHub has changed in the meantime.
7. Run `check-live.sh`. GitHub can keep the old commit for a while for anyone who has its exact address.

## Keep the private files safe

Files that git ignores exist only on one computer: notes, plan files, browser checks and local tags. Keep a copy somewhere private, and compare it after bigger changes. Never use the public repository for it.

To see whether plans are synced, compare the time of the last change in the app with the last commit in `planner-data`. The date of a plan file is no proof: the app also rewrites files that did not change.

## Retire Firebase

When no device uses it any more and sync through GitHub has worked for a while:

1. Check that every device shows the same plans.
2. Delete the data in the Firebase console, or the whole project. This cannot be undone.
3. In the code, remove `firebaseSync()`, its form, its hosts in the Content-Security-Policy and its part of the README.
