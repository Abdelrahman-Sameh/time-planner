# Documentation

Every page answers one kind of question. Start with the row that matches what you want to do.

## Use it

| I want to | Read |
|---|---|
| Learn the app, or look a feature up | [USER-GUIDE](USER-GUIDE.md) |
| Set up a device, fix sync, undo or restore something | [OPERATIONS](OPERATIONS.md) |

## Develop it

| I want to | Read |
|---|---|
| Set up a computer, know the process, follow a recipe | [DEVELOPING](DEVELOPING.md) |
| Understand how the parts connect | [ARCHITECTURE](ARCHITECTURE.md) |
| Know the rules of the code before changing it | [CLAUDE.md](../CLAUDE.md) |
| Find the function to change | [CODE-MAP](CODE-MAP.md) |
| Look up a field, a storage key or a format version | [DATA-FORMAT](DATA-FORMAT.md) |
| Test a change | [TESTING](TESTING.md) |
| Put a change live, or take one back | [OPERATIONS](OPERATIONS.md#put-a-change-live) |
| Know which folder and repository holds what, and where a new file goes | [STRUCTURE](STRUCTURE.md) |

## Understand it

| I want to | Read |
|---|---|
| See what was asked for, and what checks it | [REQUIREMENTS](REQUIREMENTS.md) |
| Know why something is built this way | [DECISIONS](DECISIONS.md) |
| See how the project got here, step by step | [HISTORY](HISTORY.md) |
| Start a similar project, or avoid mistakes made here | [LESSONS](LESSONS.md) |

**Coming back after a break, or starting a new chat?** Read [STATUS](STATUS.md), then the row above that fits the task. CLAUDE.md is loaded by itself.

Working with Claude Code, two skills in `.claude/skills/` hold the steps: `change-planner-app` (change the app) and `build-plan-file` (make a plan file).

## Keeping this up to date

Each fact has one home. Change it there, and link to it from elsewhere.

| What changed | Its home |
|---|---|
| Something a user sees or does | USER-GUIDE; the list of features in the README if it is a new one |
| A picture no longer looks like the app | `docs/images/`, see [Pictures](TESTING.md#pictures-for-the-guide) |
| A wish of the user | A row in REQUIREMENTS, with the test that protects it |
| A rule for the code | CLAUDE.md |
| What is going on, what is next | STATUS, rewritten after every finished task |
| A module, or how parts connect | ARCHITECTURE |
| A public function, a field or key, a folder | CODE-MAP, DATA-FORMAT, STRUCTURE |
| A way of working, a recipe | DEVELOPING |
| A step to run the app, a new kind of problem | OPERATIONS |
| A choice between options | A row in DECISIONS |
| A finished stage | A section in HISTORY |
| A mistake worth remembering | LESSONS |

`node --test` compares these documents with the code: links, functions, fields, storage keys, folders, names of buttons and tests. It cannot tell whether a sentence is still true, so read the page you are changing.

This repository is public. Personal plans, links, account details, room IDs, keys and setup codes never go into it, and neither do someone's real hours, city or habits: use neutral values in examples, tests and pictures.
