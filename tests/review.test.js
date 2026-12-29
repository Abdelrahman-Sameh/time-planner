/* The look back on a week: what counts, and what it is compared with. */
const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "UTC";
for (const f of ["prayer", "days", "sky", "routines", "habits", "scheduler", "store", "shared", "adapt", "review"]) require("../frontend/" + f + ".js");
const E = window.PlannerEngine, S = window.PlannerStore, V = window.PlannerReview;

const SUN = "2027-01-03", day = (n) => E.addDays(SUN, n), SAT = day(6);
const slot = (id, itemId, dur, done = true, over) => ({ id, itemId, title: itemId, track: "A", note: "", at: 600, dur, credit: dur, done, pinned: false, est: 0, comment: "", mt: 0, ...over });
/** sessions: { day number: [slots] } */
const plan = (sessions, over = {}) => {
  const s = S.emptyState(SUN);
  s.schedule = Object.keys(sessions).map(Number).sort((a, b) => a - b).map((n) => ({ id: day(n), date: day(n), slots: sessions[n] }));
  return S.normalize({ ...s, ...over, rules: { ...s.rules, ...over.rules } }, SUN);
};
const task = (id, min1x, over) => S.newTask({ id, title: id, min1x, track: "A", ...over });

test("review: adds up finished work, and events are not work", () => {
  const w = V.week(plan({ "-7": [slot("o", "a", 45)], 0: [slot("x", "a", 60), slot("y", "a", 30, false)], 2: [slot("e", "", 500), slot("z", "a", 20)] }), SUN, day(7));
  assert.deepEqual([w.from, w.to, w.done, w.before, w.running], [SUN, SAT, 80, 45, false]);
  assert.deepEqual(w.days.map((d) => d.done), [60, 0, 20, 0, 0, 0, 0]);
  assert.equal(w.days[0].planned, 90);
});

test("review: a day that is over shows what was planned in the morning, not what is left there now", () => {
  const w = V.week(plan({ 0: [slot("x", "a", 60)] }, { history: { [SUN]: { planned: 180, done: 60, closed: true }, [day(1)]: { planned: 90, done: 0, closed: true }, [day(2)]: { planned: 60, done: 50, closed: true } } }), SUN, day(7));
  assert.deepEqual(w.days.slice(0, 3).map((d) => [d.done, d.planned]), [[60, 180], [0, 90], [50, 60]]);
});

test("review: a running week is compared with the same days of the week before", () => {
  const p = plan({ "-7": [slot("a1", "a", 30)], "-5": [slot("a2", "a", 40)], "-2": [slot("a3", "a", 300)], 0: [slot("b1", "a", 100)] });
  const now = V.week(p, SUN, day(2)), later = V.week(p, SUN, day(7));
  assert.deepEqual([now.running, now.before, later.running, later.before], [true, 70, false, 370]);
  assert.equal(V.week(p, SUN, SAT).running, true, "its last day still runs");
  assert.equal(V.week(plan({ 0: [slot("b1", "a", 100)] }), SUN, day(7)).before, -1, "the first week has nothing to be compared with");
});

test("review: subjects are stories, else categories, the largest first", () => {
  const p = plan({ 0: [slot("1", "s1", 30), slot("2", "t1", 90)], 1: [slot("3", "s2", 40), slot("4", "gone", 10, true, { track: "B" })] },
    { stories: [{ id: "g", title: "Story" }], queue: [task("s1", 60, { storyId: "g", track: "X" }), task("s2", 60, { storyId: "g", track: "Y" }), task("t1", 90)] });
  assert.deepEqual(V.week(p, SUN, day(7)).subjects.map((x) => [x.slot.id, x.mins]), [["2", 90], ["1", 70], ["4", 10]]);
});

test("review: what was finished this week, not before and not half", () => {
  const p = plan({ "-1": [slot("1", "early", 60), slot("2", "long", 60)], 1: [slot("3", "long", 60), slot("4", "half", 30)], 3: [slot("5", "last", 58)] },
    { stories: [{ id: "g", title: "Story" }, { id: "h", title: "Open" }], queue: [task("early", 60, { storyId: "g" }), task("long", 120, { storyId: "h" }), task("half", 60, { storyId: "h" }), task("last", 60, { storyId: "g" })] });
  assert.deepEqual(V.week(p, SUN, day(7)).finished.map((x) => [x.title, x.story]), [["Story", true], ["long", false], ["last", false]]);
  assert.deepEqual(V.week(p, day(-7), day(7)).finished.map((x) => x.title), ["early"]);
});

test("review: routines count the days they were due; a skipped day and today do not count against you", () => {
  const log = (o) => Object.fromEntries(Object.entries(o).map(([n, v]) => [day(+n), { v, t: -1, mt: 1 }]));
  const p = plan({}, { rules: { routines: [S.newRoutine({ title: "Daily", log: log({ 0: 1, 1: 1, 2: -1 }) }), S.newRoutine({ title: "Run", repeat: "times", count: 3, log: log({ 0: 1 }) }), S.newRoutine({ title: "Paused", paused: true }), S.newRoutine({ title: "Later", from: day(20) })] } });
  assert.deepEqual(V.week(p, SUN, day(4)).routines, [{ title: "Daily", done: 2, total: 3 }, { title: "Run", done: 1, total: 3 }]);
  assert.deepEqual(V.week(p, SUN, day(9)).routines[0], { title: "Daily", done: 2, total: 6 });
});

test("review: habits to stop, with the week before only if they were counted then", () => {
  const habit = (title, from, days, over) => S.newHabit({ title, from: day(from), t: 0, log: Object.fromEntries(days.map((n, i) => ["e" + i, { date: day(n), t: 1, mt: 1 }])), ...over });
  const p = plan({}, { rules: { habits: [habit("Old", -30, [-6, -5, -1, 1]), habit("New", 0, [2, 2]), habit("Hidden", -30, [1], { show: false }), habit("Next", 9, [])] } });
  assert.deepEqual(V.week(p, SUN, day(7)).habits, [{ title: "Old", n: 1, before: 3, won: 0 }, { title: "New", n: 2, before: -1, won: 0 }]);
  assert.deepEqual(V.week(p, SUN, day(2)).habits[0], { title: "Old", n: 1, before: 2, won: 0 }, "the same days of the week before");
});

test("review: an empty week says so, and a coming week is never compared", () => {
  assert.equal(V.week(plan({}), SUN, day(7)).empty, true);
  assert.equal(V.week(plan({ 0: [slot("x", "a", 60, false)] }), SUN, day(7)).empty, true);
  const next = V.week(plan({ 0: [slot("x", "a", 60)], 8: [slot("y", "a", 60, false)] }), day(7), day(2));
  assert.deepEqual([next.empty, next.running, next.before, next.days[1].planned], [true, false, 0, 60]);
});
