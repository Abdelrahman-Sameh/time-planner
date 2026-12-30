/* The documents must match the code: links, files, functions, fields, buttons and tests that they name. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
global.window = {};
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const MODULES = fs.readdirSync(path.join(ROOT, "frontend")).filter((f) => f.endsWith(".js"));
const PURE = ["prayer", "days", "sky", "routines", "habits", "scheduler", "store", "shared", "adapt", "order", "versions", "review", "library", "autosave", "vault", "importer", "calendar"];
const loaded = Object.fromEntries(PURE.map((f) => {
  const before = Object.keys(window);
  require("../frontend/" + f + ".js");
  return [f + ".js", window[Object.keys(window).find((k) => !before.includes(k))]];
}));
const DOCS = ["README.md", "CLAUDE.md", ...["docs", ".claude/skills/change-planner-app", ".claude/skills/build-plan-file"]
  .flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".md")).map((f) => d + "/" + f))];

/** The part of a document under a heading, up to the next heading. */
const section = (text, heading) => {
  const lines = text.split("\n"), i = lines.findIndex((l) => /^#+ /.test(l) && l.replace(/^#+ /, "") === heading);
  assert.notEqual(i, -1, "no heading " + heading);
  const end = lines.findIndex((l, n) => n > i && /^#+ /.test(l));
  return lines.slice(i + 1, end === -1 ? undefined : end).join("\n");
};
/** Names in the first column of its tables: `a`, `b(x, y)` */
const firstColumn = (text) => text.split("\n").filter((l) => l.startsWith("|")).flatMap((l) => [...l.split("|")[1].matchAll(/`([^`(]+)[^`]*`/g)].map((m) => m[1]));

/** The address that GitHub gives a heading. */
const slug = (h) => h.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");

test("docs: every link leads somewhere", () => {
  for (const f of DOCS) {
    for (const [, link] of read(f).matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
      const [file, anchor] = link.split("#"), target = file ? path.join(path.dirname(f), file) : f;
      assert.ok(fs.existsSync(path.join(ROOT, target)), f + " links to " + link);
      if (anchor) assert.ok(read(target).split("\n").some((l) => /^#+ /.test(l) && slug(l.replace(/^#+ /, "")) === anchor), f + ": no heading for " + link);
    }
  }
  for (const f of fs.readdirSync(path.join(ROOT, "docs"))) if (f.endsWith(".md") && f !== "README.md") assert.ok(read("docs/README.md").includes("(" + f + ")"), "docs/README.md does not list " + f);
});

test("docs: the app leads to the guide", () => {
  const links = [...read("index.html").matchAll(/href="https:\/\/github\.com\/[^/"]+\/[^/"]+\/blob\/master\/([^"#]+)(?:#([^"]+))?"/g)];
  assert.ok(links.some(([, file]) => file === "docs/USER-GUIDE.md"));
  for (const [, file, anchor] of links) if (anchor) assert.ok(read(file).split("\n").some((l) => /^#+ /.test(l) && slug(l.replace(/^#+ /, "")) === anchor), file + "#" + anchor);
  for (const f of DOCS) for (const [, src] of read(f).matchAll(/<img src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), src)), f + ": " + src);
});

test("docs: every folder and file at the top of the repository is explained", (t) => {
  let files;
  try { files = require("node:child_process").execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch (e) { return t.skip("no git here"); }
  const tree = section(read("docs/STRUCTURE.md"), "The project folder");
  for (const name of new Set(files.trim().split("\n").map((f) => f.split("/")[0]))) assert.ok(tree.includes(name), "STRUCTURE.md does not explain " + name);
});

test("docs: every module is described, loaded and kept for offline use", () => {
  const map = read("docs/CODE-MAP.md"), parts = read("docs/ARCHITECTURE.md"), page = read("index.html"), offline = read("sw.js");
  for (const f of MODULES) {
    assert.ok(map.includes("### " + f), "CODE-MAP: " + f);
    for (const [name, text] of [["ARCHITECTURE.md", parts], ["index.html", page], ["sw.js", offline]]) assert.ok(text.includes("frontend/" + f), name + ": " + f);
  }
});

test("docs: the code map lists exactly the public functions", () => {
  const map = read("docs/CODE-MAP.md");
  for (const f of Object.keys(loaded)) assert.deepEqual(firstColumn(section(map, f)).sort(), Object.keys(loaded[f]).sort(), f);
  const theme = read("frontend/theme.js").match(/return \{ (choice:.*) \};/)[1].split(", ").map((x) => x.split(":")[0]);
  assert.deepEqual(firstColumn(section(map, "theme.js")).sort(), theme.sort());
  const app = read("frontend/app.js"); // names in the table of app.js must exist
  for (const [, name] of section(map, "app.js").matchAll(/`([a-zA-Z]+)`/g)) assert.ok(new RegExp("function " + name + "\\(|var " + name + "\\b|\\b" + name + ":|\\b" + name + " = ").test(app) || name === "cloud", "app.js has no " + name);
});

test("docs: the data format lists exactly the fields of a plan", () => {
  const S = window.PlannerStore, E = window.PlannerEngine, today = "2027-01-04", doc = read("docs/DATA-FORMAT.md");
  const raw = S.emptyState(today), slot = { id: "s", itemId: "t", title: "x", at: 600, dur: 30, credit: 30, done: false, pinned: true };
  slot.wish = E.wishHere(today, slot, { home: E.homeOf(today, slot) });
  Object.assign(raw, { stories: [{ id: "g", title: "x" }], queue: [S.newTask({ title: "x" })], schedule: [{ id: today, date: today, slots: [slot] }], history: { "2027-01-03": { planned: 1, done: 1, closed: true } } });
  raw.rules.routines = [S.newRoutine({ title: "x" })];
  raw.rules.habits = [S.newHabit({ title: "x", log: { a: { date: today, t: 1 } } })];
  raw.rules.categories = [{ name: "x", color: 1 }];
  const p = S.normalize(raw, today), s = p.schedule[0].slots[0];
  const parts = {
    "Plan": p, "Rules": p.rules, "Day hours": p.rules.week[0], "Period": p.rules.periods[0], "Prayer": p.rules.prayer, "Routine": p.rules.routines[0], "Habit": p.rules.habits[0],
    "Busy time": p.rules.blocks[0], "Story": p.stories[0], "Task": p.queue[0], "Session": s, "Wish": s.wish, "History": p.history["2027-01-03"]
  };
  for (const [name, value] of Object.entries(parts)) assert.deepEqual(firstColumn(section(doc, name)).sort(), Object.keys(value).sort(), name);
  assert.deepEqual(Object.keys(s.wish.home).sort(), ["at", "credit", "date", "dur"]);
  for (const f of ["docs/DATA-FORMAT.md", "CLAUDE.md"]) assert.match(read(f), new RegExp("version " + p.version + "\\b"), f);
  assert.ok(section(doc, "Versions").includes("\n| " + p.version + " |"));
});

test("docs: the pages that every chat reads stay short, and every decision has a date", () => {
  for (const [f, most] of [["CLAUDE.md", 150], ["docs/STATUS.md", 60]]) assert.ok(read(f).trimEnd().split("\n").length <= most, f + " has more than " + most + " lines");
  const rows = section(read("docs/DECISIONS.md"), "Decisions").split("\n").filter((l) => l.startsWith("| ")).slice(1);
  assert.ok(rows.length > 50);
  for (const l of rows) assert.match(l, /^\| (\d{4}-\d\d-\d\d|TO CONFIRM) \| /);
});

test("docs: every storage name in the code is documented", () => {
  const doc = read("docs/DATA-FORMAT.md");
  for (const f of MODULES) for (const [, key] of read("frontend/" + f).matchAll(/"((?:time|study)_planner_[a-z_0-9]*|time-planner-[a-z]+)"/g)) assert.ok(doc.includes(key), f + ": " + key);
});

test("docs: buttons and sections are named as in the app", () => {
  const app = read("index.html").replace(/&amp;/g, "&") + read("frontend/app.js"), github = /Developer settings|Repository name|Pages|Danger Zone|Access tokens/i;
  for (const f of DOCS) {
    for (const [, way] of read(f).matchAll(/\*\*((?:Settings|Tasks|Planner|Calendar|Schedule|Routines|Today) → [^*]+)\*\*/g)) {
      if (github.test(way)) continue;
      for (const step of way.split(" → ")) assert.ok(app.includes(step), f + ": the app has no “" + step + "” (" + way + ")");
    }
  }
});

test("docs: the tests named in the requirements exist", () => {
  const all = ["planner", "shared", "habits", "order", "changes", "review", "vault", "docs"].map((f) => read("tests/" + f + ".test.js")).join("\n");
  for (const line of read("docs/REQUIREMENTS.md").split("\n").filter((l) => /^\| (?!Requirement|-)/.test(l) && !l.startsWith("|---"))) {
    for (const [, name] of line.split("|")[3].matchAll(/`([^`]+)`/g)) assert.ok(all.includes('test("' + name), name);
  }
});
