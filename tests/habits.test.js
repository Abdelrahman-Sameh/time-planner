/* Habits to stop: the counter, the usual time and reason, and that no entry gets lost or comes back. */
const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "Africa/Cairo"; // has daylight saving time
for (const f of ["prayer", "days", "sky", "routines", "habits", "scheduler", "store", "shared", "adapt"]) require("../frontend/" + f + ".js");
const E = window.PlannerEngine, S = window.PlannerStore, C = window.PlannerShared, H = window.PlannerHabits;

const MON = "2027-01-04", day = (n) => E.addDays(MON, n);
/** A habit that has been counted since day `from`, 00:00. entries: [day, minute, why]. */
const habit = (from, entries, over) => S.newHabit({ id: "h", title: "Nail biting", from: day(from), t: 0, log: Object.fromEntries(entries.map(([d, t, why], i) => ["e" + i, { date: day(d), t, why: why || "", mt: 1 }])), ...over });
const plan = (planId, habits) => { const p = S.emptyState(MON); p.planId = planId; p.rev = p.updatedAt = 1; p.rules.habits = habits; return S.normalize(p, MON); };
const copy = S.clone, seen = (p) => H.times(p.rules.habits[0]).map((e) => e.date + " " + e.t + " " + e.why).join();

test("habits: counts the time since the last one, and keeps the longest time before it", () => {
  const h = habit(-20, [[-8, 600], [-6, 600], [-5, 0]]);
  const s = H.stats(h, MON, 600);
  assert.deepEqual([s.mins, s.best, s.count, s.last.date], [5 * 1440 + 600, 12 * 1440 + 600, 3, day(-5)]);
  assert.equal(H.stats(habit(-3, []), MON, 60).mins, 3 * 1440 + 60, "without an entry it counts from the start");
  assert.equal(H.stats(habit(-3, []), MON, 60).best, 0);
  assert.equal(H.stats(habit(0, [[0, 700]]), MON, 600).mins, 0, "a clock that is ahead does not give a negative time");
  const older = H.stats(habit(-3, [[-10, 0]]), MON, 0);
  assert.deepEqual([older.mins, older.best], [3 * 1440, 7 * 1440], "an older entry added later changes only what was before");
});

test("habits: days are 24 hours, also when the clocks change", () => {
  const h = S.newHabit({ title: "x", from: "2027-04-20", t: 600 });
  assert.equal(H.stats(h, "2027-05-20", 600).mins, 30 * 1440);
  assert.equal(H.stats(h, "2027-11-20", 600).mins % 1440, 0);
});

test("habits: how often lately, compared with the time before only if it was counted then", () => {
  const h = habit(-90, [[-70, 1], [-59, 1], [-40, 1], [-30, 1], [-29, 1], [-3, 1], [0, 1]]);
  const s = H.stats(h, MON, 600);
  assert.deepEqual([s.month, s.before, s.count], [3, 3, 7]);
  assert.equal(H.stats(habit(-40, [[-3, 1]]), MON, 600).before, -1);
});

test("habits: time is said in words", () => {
  assert.deepEqual([0, 59, 60, 1439, 1440, 2879, 12 * 1440 + 5].map(H.span), ["under 1 hour", "under 1 hour", "1 hour", "23 hours", "1 day", "1 day", "12 days"]);
});

test("habits: finds the usual time, also around midnight, and the usual reason", () => {
  const h = habit(-60, [[-40, 1410, "Tired"], [-30, 20, "tired"], [-20, 1435, "Bored"], [-10, 5, "Tired"], [-5, 600, ""]]);
  const p = H.pattern(h, MON);
  assert.deepEqual([p.time, p.why.n, p.why.text, p.of], [{ from: 1410, to: 30, n: 4 }, 3, "Tired", 5]);
  assert.deepEqual([1370, 1380, 1439, 0, 30, 31, 600].map((now) => H.risky(h, MON, now)), [false, true, true, true, true, false, false]);
});

test("habits: says nothing about a pattern that is not there", () => {
  assert.deepEqual(H.pattern(habit(-60, [[-3, 600, "a"], [-2, 600, "a"], [-1, 600, "a"]]), MON).time, null, "too few");
  const spread = H.pattern(habit(-60, [[-9, 60, "a"], [-8, 360, "b"], [-7, 660, "a"], [-6, 960, "c"], [-5, 1260, "d"]]), MON);
  assert.deepEqual([spread.time, spread.why], [null, null]);
  assert.equal(H.pattern(habit(-300, [[-200, 600], [-199, 600], [-198, 600], [-197, 600]]), MON).time, null, "long ago");
});

test("habits: the picture shows whole weeks, and nothing before counting began or after today", () => {
  const w = H.weeks(habit(-10, [[-3, 1], [-3, 2]]), MON, 12, 0);
  assert.deepEqual([w.length, E.isoWeekday(w[0].date), w.find((x) => x.date === day(-3)).n, w.find((x) => x.date === day(-11)).n, w.find((x) => x.date === day(-10)).n, w.find((x) => x.date === day(-9)).n, w.find((x) => x.date === day(1)).n], [84, 0, 2, -1, -1, 0, -1]);
  assert.equal(H.on(habit(-10, [[-3, 1], [-3, 2]]), day(-3)), 2);
});

test("habits: own reasons come first", () => {
  assert.deepEqual(H.reasons(habit(-9, [[-3, 1, "Phone"], [-2, 1, "Late"], [-1, 1, "Late"]]), ["Bored", "Late"]), ["Late", "Phone", "Bored"]);
});

test("habits: data is checked when it comes in, and version 8 plans get an empty list", () => {
  const p = plan("a", [{ id: "h", title: " ", from: "nonsense", t: 9999, log: { a: { date: "2027-13-01", t: 5 }, b: { date: MON, t: -5, why: 7, mt: "x" }, c: null } }, { id: "h", title: "Second" }, null]);
  const [h, second] = p.rules.habits;
  assert.deepEqual([h.title, h.from, h.t, Object.keys(h.log), h.log.b], ["Untitled", MON, 1439, ["b"], { date: MON, t: 0, why: "7", mt: 0, off: false, won: false }]);
  assert.ok(second.id && second.id !== "h");
  const old = S.emptyState(MON); old.version = 8; delete old.rules.habits;
  assert.deepEqual([S.normalize(old, MON).rules.habits, S.normalize(old, MON).version], [[], 10]);
  assert.equal(S.isBlank(p), false, "a plan with only a habit is not thrown away");
});

test("habits: the same in all plans, entries included, and removed everywhere", () => {
  const a = plan("a", []), b = plan("b", []), all = [a, b];
  const edit = (p, now, fn) => { const was = C.look(p); fn(p); C.note(was, p, now); return C.align(all); };
  edit(a, 100, (p) => p.rules.habits.push(habit(-5, [[-1, 60, "Bored"]])));
  assert.equal(seen(b), seen(a));
  edit(b, 200, (p) => { p.rules.habits[0].log.n = { date: MON, t: 5, why: "", mt: 200, off: false }; });
  assert.equal(H.times(a.rules.habits[0]).length, 2);
  edit(a, 300, (p) => { p.rules.habits[0].title = "Renamed"; });
  assert.deepEqual([b.rules.habits[0].title, H.times(b.rules.habits[0]).length], ["Renamed", 2]);
  edit(a, 400, (p) => { p.rules.habits = []; });
  assert.deepEqual(b.rules.habits, []);
  assert.equal(C.align(all).length, 0);
});

test("habits: a new entry or tick is reported as something for all plans", () => {
  const a = plan("a", [habit(-5, [])]), was = C.look(a);
  assert.deepEqual(C.note(was, a, 50), []);
  a.rules.habits[0].log.n = { date: MON, t: 5, why: "", mt: 60, off: false };
  assert.deepEqual(C.note(was, a, 60).map(C.isShared), [true]);
  assert.deepEqual(C.note(C.look(a), a, 70), []);
});

test("habits: entries made on two devices while apart are all kept, and a removed one stays removed", () => {
  const a = plan("a", [habit(-9, [[-3, 1, "x"]])]), b = copy(a), log = (p) => p.rules.habits[0].log;
  log(a).one = { date: MON, t: 10, why: "", mt: 500, off: false }; a.rev = 2; a.updatedAt = 500;
  log(b).two = { date: MON, t: 20, why: "", mt: 600, off: false }; b.rev = 3; b.updatedAt = 600;
  Object.assign(log(b).e0, { off: true, mt: 601 });
  const x = S.merge(copy(a), copy(b), 700), y = S.merge(copy(b), copy(a), 700);
  for (const m of [x, y]) assert.equal(seen(m.state), MON + " 10 ," + MON + " 20 ");
  assert.equal(S.merge(copy(x.state), copy(x.state), 800).push, false);
  assert.equal(C.ahead(a, x.state), false, "the old copy has nothing to add");
});

test("habits: forgetting old removals does not make devices send plans back and forth", () => {
  const a = plan("a", [habit(-9, [[-3, 1]])]), b = copy(a);
  a.rules.habits[0].log.gone = { date: day(-3), t: 5, why: "", mt: 9, off: true };
  assert.deepEqual([C.ahead(a, b), C.ahead(b, a)], [false, false]);
  const late = S.normalize(a, E.addDays(MON, 500));
  assert.equal("gone" in late.rules.habits[0].log, false);
  assert.equal(H.times(late.rules.habits[0]).length, 1, "real entries are kept, however old");
});

test("shared: Undo of a tick or an entry holds, although another plan already has it", () => {
  const a = plan("a", [habit(-9, [[-3, 1]])]), b = plan("b", []);
  a.rules.routines.push(S.newRoutine({ id: "r", title: "Read" }));
  C.adopt(a, b);
  const before = copy(a);
  a.rules.habits[0].log.n = { date: MON, t: 5, why: "", mt: 200, off: false };
  a.rules.routines[0].log[MON] = { v: -1, t: -1, mt: 200 };
  C.align([a, b]);
  assert.equal(H.times(b.rules.habits[0]).length, 2);
  C.takeBack(before, a, 300);
  C.align([before, b]);
  for (const p of [before, b]) assert.deepEqual([H.times(p.rules.habits[0]).length, window.PlannerRoutines.status(p.rules.routines[0], MON)], [1, 0], p.planId);
});

test("shared: Undo brings back an entry that was removed or changed", () => {
  const a = plan("a", [habit(-9, [[-3, 1, "x"], [-2, 1, "y"]])]), b = copy(a), before = copy(a);
  b.planId = "b";
  Object.assign(a.rules.habits[0].log.e0, { off: true, mt: 200 });
  Object.assign(a.rules.habits[0].log.e1, { why: "z", mt: 200 });
  C.align([a, b]);
  C.takeBack(before, a, 300);
  C.align([before, b]);
  assert.equal(seen(b), day(-3) + " 1 x," + day(-2) + " 1 y");
});

test("habits: a resisted urge is counted apart, and never as a time it happened", () => {
  const h = habit(-10, [[-5, 600, ""]]);
  h.log.w = { date: day(-1), t: 700, why: "", mt: 2, off: false, won: true };
  const s = S.newHabit(h);
  assert.deepEqual([H.times(s).length, H.wins(s).map((x) => x.id), H.on(s, day(-1)), H.stats(s, MON, 600).mins], [1, ["w"], 0, 5 * 1440]);
  s.log.w.off = true;
  assert.equal(H.wins(s).length, 0);
});

test("habits: a limit counts today or this week, and how often it was kept", () => {
  const h = habit(-20, [[-3, 1, ""], [-3, 2, ""], [-3, 3, ""], [0, 5, ""], [0, 6, ""]], { limit: 2, per: "day" });
  assert.deepEqual(H.budget(h, MON, 0), { used: 2, limit: 2, per: "day", over: false });
  assert.deepEqual(H.kept(h, MON, 0), { good: 19, of: 20 });
  const w = S.newHabit({ ...h, per: "week" }); // weeks from Sunday: MON is day 2
  assert.deepEqual(H.budget(w, MON, 0), { used: 2, limit: 2, per: "week", over: false });
  assert.deepEqual(H.kept(w, MON, 0), { good: 1, of: 2 });
  assert.equal(H.budget(habit(-20, []), MON, 0), null);
});

test("habits: the next goal is a round number of days", () => {
  assert.deepEqual([0, 1440, 6 * 1440, 200 * 1440, 365 * 1440, 800 * 1440].map((m) => H.goal(m).days), [1, 3, 7, 365, 730, 1095]);
  assert.equal(H.goal(6 * 1440).left, 1440);
});
