# Folders and repositories

What is where, what may be public, and where a new file goes. `tests/docs.test.js` checks that every folder and file at the top of the repository is listed here.

**The rule: a folder that is on GitHub has exactly the name of its repository. Private files lie beside the public folder, never inside it.**

## The repositories

| Repository | Visibility | Holds | Folder on the computer |
|---|---|---|---|
| `time-planner` | **Public**, or the site goes offline | The app and these documents. Branch `master`, remote `origin` | `time-planner/` |
| `planner-data` (any name) | **Private** | Synced plans, encrypted | None. Only the app writes there, from each device |
| One for private notes, optional | **Private** | Notes and plan files, not encrypted | The folder around `time-planner/` |

## The project folder

A private folder holds the public one. That way `git add` inside `time-planner/` cannot reach a private file.

```
PROJECT FOLDER                    private, backed up to a private repository
├── README.md, CLAUDE.md          map of the folder, for people and for Claude Code
├── .claude/skills/               private steps: backup, browser checks
├── my-notes/                     notes, old plans, browser checks that need real plans
│   ├── course-lists/             lists of private course files
│   ├── new-plans/                plan files made for importing
│   ├── old-plans/, test-plans/
│   └── scripts/                  browser checks, plan builder, backup
├── saved-plans/                  the save folder: plan files the app writes
│
└── time-planner/                 PUBLIC: this repository
    ├── index.html                all screens, dialogs and symbols
    ├── sw.js                     offline copy: network first, then cache
    ├── manifest.webmanifest      name and icon when installed
    ├── icon.svg, icon-180.png, icon-512.png    icons; 180 is for the iPhone, 512 for Android and installing on a computer
    ├── frontend/                 the app's code, look and font
    ├── tests/                    tests for `node --test`
    ├── docs/                     this documentation; `images/` holds the pictures of the guide
    ├── examples/                 a complete plan with neutral values
    ├── .claude/skills/           steps for Claude Code: change-planner-app, build-plan-file
    ├── README.md                 front page: what it is, and where to read on
    ├── CLAUDE.md                 rules for the code, read by Claude Code
    └── .gitattributes, .gitignore
```

`index.html`, `sw.js`, the manifest, the icons and `frontend/` have to stay at the top of the repository: GitHub Pages serves it as it is, and `sw.js` covers only files beside and below it. That is also why there is no `src/` folder.

The public repository works alone. Without the private folder around it, only the checks in `my-notes/scripts/` are missing; [TESTING](TESTING.md) explains how to write them again.

## Where does a new file go?

| File | Folder |
|---|---|
| Code, styles, fonts | `time-planner/frontend/`, and into `FILES` in `sw.js` |
| Test without private data | `time-planner/tests/` |
| Test that needs a real plan | `my-notes/scripts/` |
| Document for everyone | `time-planner/docs/`, and into the table in [docs/README](README.md) |
| Picture for a document | `time-planner/docs/images/`, made from the example plan only |
| Note about the owner, a real plan, a list of private links | `my-notes/` |
| Plan file made for importing | `my-notes/new-plans/`. Never into the save folder: those files are live data |
| Temporary file | Outside the project |

## Names

- Files and folders: small letters, words joined with `-`. Documents in `docs/` are in capitals, such as `DATA-FORMAT.md`.
- **The save folder must not be moved or renamed.** The browser has permission for exactly that path; see [Move or rename a folder](OPERATIONS.md#move-or-rename-a-folder).
- Names that must not be tidied up either, because saved data hangs on them: the keys in [DATA-FORMAT](DATA-FORMAT.md#where-things-are-stored) that begin with `study_planner_`, the databases, the cache, and `planner1/` and `TP1.` in `vault.js`.
