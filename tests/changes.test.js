/* Relying on the plan: what a change leads to is known before it is saved, and unfinished work never gets lost. */
const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "Africa/Cairo";
for (const f of ["prayer", "days", "sky", "routines", "habits", "scheduler", "store", "shared", "adapt", "order", "versions", "changes"]) require("../frontend/" + f + ".js");
const E = window.PlannerEngine, S = window.PlannerStore, A = window.PlannerAdapt, N = window.PlannerChanges;

const MON = "2027-01-04", T0 = { today: MON, nowMin: 0 };
const lay = (s, opts) => { s.schedule = E.generateSchedule(A.rules(s), S.planQueue(s), s.schedule, { ...T0, ...opts }).days; return s; };
/** Two hours a day, tasks of the given minutes. */
const plan = (mins, over) => {
  const s = S.emptyState(MON);
  s.planId = "p";
  Object.assign(s.rules, { blocks: [], periods: [], learn: false, maxChunk: 0, week: Array.from({ length: 7 }, () => ({ on: true, start: "09:00", end: "17:00", budget: 120 })) }, over);
  s.rules.prayer.on = false;
  s.queue = mins.map((m, i) => S.newTask({ id: "t" + i, title: "Task " + i, track: "T", min1x: m }));
  return lay(s);
};
const change = (s, fn) => { const after = S.clone(s); fn(after); return lay(after); };
const slots = (s) => s.schedule.flatMap((d) => d.slots.map((x) => ({ ...x, date: d.date })));
const credit = (s, id) => slots(s).filter((x) => x.itemId === id).reduce((n, x) => n + x.credit, 0);

test("changes: a change is measured before it is saved", () => {
  const s = plan(Array(10).fill(120)), text = JSON.stringify(s);
  const half = change(s, (x) => x.rules.week.forEach((d) => { d.budget = 60; }));
  const fx = N.effect(s, half, MON);
  assert.equal(JSON.stringify(s), text, "the plan itself stays");
  assert.deepEqual([fx.wasEnd, fx.end, fx.later, fx.lost], ["2027-01-13", "2027-01-23", 10, []]);
  assert.ok(fx.moved > 0 && fx.total === 10);
  assert.deepEqual([N.big(fx, true), N.big(fx, false)], [true, false]);
  const same = N.effect(s, S.clone(s), MON);
  assert.deepEqual([same.moved, same.later, N.big(same, true)], [0, 0, false]);
});

test("changes: a due date that is missed because of it, and work that would be deleted, are named", () => {
  const s = plan([120, 120, 120]);
  s.queue[2].due = "2027-01-06";
  lay(s);
  const slow = N.effect(s, change(s, (x) => { x.queue[0].min1x = 600; x.queue[0].priority = "high"; x.queue[2].priority = "low"; }), MON);
  assert.deepEqual(slow.late, ["Task 2"]);
  const gone = N.effect(s, change(s, (x) => { x.queue = x.queue.slice(2); }), MON);
  assert.deepEqual([gone.lost, N.big(gone, false)], [["Task 0", "Task 1"], true]);
  const one = N.effect(s, change(s, (x) => { x.queue = x.queue.slice(1); }), MON);
  assert.equal(N.big(one, false), false, "one task can simply be undone");
});

test("changes: a change is called by its name", () => {
  const s = plan([120, 60]), called = (fn) => { const x = S.clone(s); fn(x); return N.name(s, x); };
  assert.equal(called(() => {}), "");
  assert.equal(called((x) => { x.rules.breakMin = 25; }), "Break changed");
  assert.equal(called((x) => { x.queue[0].min1x = 90; }), "Length of “Task 0” changed");
  assert.equal(called((x) => { x.queue.pop(); }), "“Task 1” removed");
  assert.equal(called((x) => { x.queue.reverse(); }), "Order of the tasks changed");
  assert.match(called((x) => { x.rules.breakMin = 25; x.queue[0].due = MON; }), /, and 1 more$/);
});

test("changes: half of a session counts, and exactly the other half is planned again", () => {
  const s = plan([120, 120]), slot = s.schedule[0].slots[0];
  A.partly(slot, 0.5);
  Object.assign(slot, { done: true, est: slot.dur });
  assert.deepEqual([slot.dur, slot.credit], [60, 60]);
  lay(s, { nowMin: 700 });
  assert.equal(credit(s, "t0"), 120);
  assert.equal(slots(s).filter((x) => x.itemId === "t0" && !x.done).reduce((n, x) => n + x.credit, 0), 60);
  const known = A.partly({ dur: 60, credit: 60 }, 0.5, 45);
  assert.deepEqual(known, { dur: 45, credit: 30 }, "the time it really took");
});

test("changes: missed work of this morning gets a new time today, the rest of the missed ones wait", () => {
  const s = plan([60, 60], { breakMin: 0 }), [a, b] = s.schedule[0].slots;
  assert.deepEqual([a.at, b.at], [540, 600]);
  lay(s, { nowMin: 700, leaveMissed: true, go: { [a.id]: true } });
  const now = slots(s);
  assert.ok(now.find((x) => x.itemId === "t0").at >= 700);
  assert.equal(now.find((x) => x.itemId === "t1").at, 600);
  assert.deepEqual([credit(s, "t0"), credit(s, "t1")], [60, 60]);
});

test("changes: three weak days in a row make the plan lighter, three good ones bring it back", () => {
  const h = (list) => Object.fromEntries(list.map((r, i) => [E.addDays(MON, i), { planned: 100, done: r * 100, closed: true }]));
  const load = (list) => { const s = S.emptyState(MON); s.history = h(list); return A.load(s); };
  assert.deepEqual(load([0.3, 0.3]), Array(7).fill(1));
  assert.deepEqual(load([0.3, 0.3, 0.3]), Array(7).fill(0.8));
  assert.deepEqual(load([0.3, 0.7, 0.3, 0.3]), Array(7).fill(1), "a fair day in between starts the count again");
  assert.deepEqual(load([0.3, 0.3, 0.3, 1, 1, 1]), Array(7).fill(1));
});
