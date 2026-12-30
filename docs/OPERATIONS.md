# Operations

Steps for running the planner. `OWNER` is the GitHub account name.

## Where everything lives

| What | Where | Who can read it |
|---|---|---|
| The app's code | Public repository `time-planner`, branch `master` | Everyone |
| The live site | `https://OWNER.github.io/time-planner/`, published by GitHub Pages from `master`, folder `/ (root)` | Everyone; it holds no plans |
| Plans | Browser storage on each device | That browser |
| Synced plans | Private repository, for example `planner-data`, encrypted | Only with the passcode |
| Plan files | The folder picked under **Settings → Files, export and print → Save plans as files** | Whoever can open the folder |

There is no server, and nothing to pay or renew except the GitHub key, if it has an end date.

**Which repository may be private?** `planner-data` must be private. `time-planner` must stay public: on GitHub's free plan, Pages does not publish private repositories, so the app would go offline on every device. The synced plans would survive, but there would be no app to open them. Visitors of the public site only see an empty planner.

## Put a change live

1. If the data format changed, export the plans first: **Settings → Files, export and print → Export this plan (.json)**.
2. Run `node --test` and the browser checks ([TESTING](TESTING.md)), and commit on `master`.
3. **Look for private data** in everything that will be published, including tests, examples, pictures and commit messages: names, addresses, keys, links, real hours, city, habits. `git log origin/master..master` and `git diff origin/master master` show it all.
4. **Ask the owner.** One yes covers one push.
5. Push only this branch: `git push origin master`. Never `--tags`, `--all` or `--mirror`, because old local tags can hold private versions. The site changes within about two minutes.
6. Compare the live files with the commit:
   ```bash
   bash .claude/skills/change-planner-app/check-live.sh
   ```
7. **On every device:** wait for **Synced**, then reload the computer, and close and reopen the phone app. If the format changed, do this before editing anything.
8. Save the private files too, if they changed ([below](#keep-the-private-files-safe)).

## Undo a change

`git revert COMMIT`, test, then push. Do not rewrite the history of `master`, except as described under [Remove something private](#remove-something-private-from-the-public-repository).

If the change raised `VERSION`, do not go back: plans saved in the newer format cannot be read by the older version. Fix it forward.

## Set up a new device

1. Open the site. On an iPhone, add it to the Home Screen first and continue inside that app, because Safari keeps separate storage.
2. On a device that already syncs: **Settings → Sync between devices → Setup code for another device**.
3. On the new device: **Settings → Sync between devices → Setup code**. Paste the code and type the passcode.
4. Tick a session on one device and check that it appears on the other within about 30 seconds.

First-time setup is in the [user guide](USER-GUIDE.md#sync-between-devices).

## When something goes wrong

| What you see | Cause | What to do |
|---|---|---|
| "GitHub did not accept the key" | The key expired or was deleted | Make a new one, press **Disconnect**, connect again with the same repository and passcode |
| "It needs Contents: Read and write" | The key can only read | Change the key's permissions on GitHub |
| "GitHub could not find that repository" | Wrong name, or the key does not cover it | Check the name and the key's repository list |
| "That repository is public" | Plans would be stored in a public place | Make the repository private |
| "Plan files but no lock file" | `data/key.json` was deleted | Restore it from the repository's history |
| `planner-data` shows no new commit | The app saves only when a plan changes, about 5 seconds after the last edit. Publishing a new version of the app changes nothing there | Tick a session, wait for **Synced**, and look for a new "Update plan". The files are encrypted, so only the time tells you something |
| Passcode lost | Nobody can reset it | Plans are still on the devices. Create a new empty repository and connect again |
| Plan files have an old date | The browser wants permission again | **Settings → Files, export and print → Continue saving**, or choose the folder again |
| A plan was changed or emptied by mistake | | **Undo**, or **Settings → Recent changes**. On another device, or after clearing the browser: **Every save on GitHub** in the same window, if it syncs through GitHub |
| The settings were spoiled | They are the same in all plans, so another plan does not help | **Settings → Recent changes**, tick **Also bring back the settings of that time**. Or import a plan file and choose to use its settings in all plans |
| One plan shows other hours than the rest | It is kept apart, or the question which settings count is still open | **Settings → This plan**, or **Choose** in the notice |
| A plan was deleted by mistake | | Open the list of plans, then **Deleted plans**. Or import its file from the "Deleted plans" subfolder |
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

Do not rename the storage keys, ever: that loses settings. Move folders on the computer separately, before or after, so that a problem has one possible cause.

## Move or rename a folder

What hangs on a path, and is not in the code:

| Folder | What hangs on it |
|---|---|
| The save folder | The browser's permission. After a move: **Settings → Files, export and print → Choose folder**. The files are recognised by their `planId`, so none is written twice |
| The project folder | Claude Code keeps chats and memory under its path, in `~/.claude/projects/`. Copy the `memory` folder to the entry of the new path |
| `time-planner/` | Nothing on the site. Scripts and skills outside the repository can name it, so search them for the old path |

1. Commit, and back up the private files.
2. Rehearse on a copy, with the tests.
3. Close what has the folder open.
4. Move, then run the tests from the new place.

A repository is renamed on GitHub under **Settings → General → Repository name**, then `git remote set-url NAME ADDRESS` on the computer. GitHub forwards the old address until another repository takes that name. Never rename `time-planner` this way: it is the web address, so follow [Move to another repository or name](#move-to-another-repository-or-name).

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

Files outside the public repository exist only on one computer: notes, plan files, browser checks. So do local tags. Keep a copy somewhere private, and compare it after bigger changes. Never use the public repository for it.

To see whether plans are synced, compare the time of the last change in the app with the last commit in `planner-data`. The date of a plan file is no proof: the app also rewrites files that did not change.

## Retire Firebase

When no device uses it any more and sync through GitHub has worked for a while:

1. Check that every device shows the same plans.
2. Delete the data in the Firebase console, or the whole project. This cannot be undone.
3. In the code, remove `firebaseSync()`, its form, its hosts in the Content-Security-Policy and its part of the user guide.
