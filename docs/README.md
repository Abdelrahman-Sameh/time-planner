# Documentation

Start with the row that matches what you want to do.

| I want to | Read |
|---|---|
| Use the app | [README](../README.md) |
| Put a change live, undo one, set up a device, or fix sync | [OPERATIONS](OPERATIONS.md) |
| Know which folder and repository holds what, and where a new file goes | [STRUCTURE](STRUCTURE.md) |
| Understand the rules of the code before changing it | [CLAUDE.md](../CLAUDE.md) |
| Find the function to change | [CODE-MAP](CODE-MAP.md) |
| Look up a field, a storage key or a format version | [DATA-FORMAT](DATA-FORMAT.md) |
| See what was asked for, and what checks it | [REQUIREMENTS](REQUIREMENTS.md) |
| Know why something is built this way | [DECISIONS](DECISIONS.md) |
| See how the project got here, step by step | [HISTORY](HISTORY.md) |
| Test a change | [TESTING](TESTING.md) |
| Start a similar project, or avoid mistakes made here | [LESSONS](LESSONS.md) |

**Coming back after a break, or starting a new chat?** Read "Where it stands" in [HISTORY](HISTORY.md#where-it-stands), then REQUIREMENTS, then the row above that fits the task. CLAUDE.md is loaded by itself.

Working with Claude Code, two skills in `.claude/skills/` hold the steps: `planner-feature` (change the app) and `build-plan` (make a plan file).

## Keeping this up to date

Each fact has one home. Change it there, and link to it from elsewhere.

- Something a user sees: README.
- A wish of the user: a row in REQUIREMENTS, with the test that protects it.
- A rule for the code: CLAUDE.md. A new function: CODE-MAP. A new field or key: DATA-FORMAT. A new folder: STRUCTURE.
- A choice between options: a row in DECISIONS.
- A finished stage: a section in HISTORY.
- A mistake worth remembering: LESSONS.

`node --test` compares these documents with the code: links, functions, fields, storage keys, folders, names of buttons and tests. It cannot tell whether a sentence is still true, so read the page you are changing.

This repository is public. Personal plans, links, account details, room IDs, keys and setup codes never go into it, and neither do someone's real hours, city or habits: use neutral values in examples and tests.
