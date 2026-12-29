/* Big changes: another order of the subjects, one set aside, and safe versions to go back to. */
const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "Africa/Cairo";
for (const f of ["prayer", "days", "sky", "routines", "habits", "scheduler", "store", "shared", "adapt", "order", "versions"]) require("../frontend/" + f + ".js");
const E = window.PlannerEngine, S = window.PlannerStore, A = window.PlannerAdapt, O = window.PlannerOrder, X = window.PlannerVersions, C = window.PlannerShared;

const MON = "2027-01-04", T0 = { today: MON, nowMin: 0 };
/** Subjects with steps of 2 hours, on 2 hours a day: { A: [5 steps, "due date"] } */
const plan = (subjects, over) => {
  const s = S.emptyState(MON), names = Object.keys(subjects);
  s.planId = "p";
  Object.assign(s.rules, { blocks: [], periods: [], learn: false, maxChunk: 0, week: Array.from({ length: 7 }, () => ({ on: true, start: "09:00", end: "17:00", budget: 120 })) });
  s.rules.prayer.on = false;
  s.stories = names.map((x, i) => ({ id: x, title: x, track: "T", color: i, note: "", priority: "normal", from: "", due: subjects[x][1] || "", firm: false, paused: false, ...subjects[x][2] }));
  s.queue = names.flatMap((x) => Array.from({ length: subjects[x][0] }, (_, i) => S.newTask({ id: x + i, title: x + " " + i, track: "T", min1x: 120, storyId: x })));
  return lay(Object.assign(s, over));
};
const lay = (s) => { s.schedule = E.generateSchedule(A.rules(s), S.planQueue(s), s.schedule, T0).days; return s; };
const order = (s) => O.list(s).order.map((x) => x.id).join("");
/** The order in which the work of the subjects really begins. */
const begins = (s) => [...new Set(s.schedule.flatMap((d) => d.slots.filter((x) => !x.done).map((x) => x.itemId[0])))].join("");
const dues = (s) => Object.fromEntries(s.stories.map((x) => [x.id, x.due]));
const four = () => plan({ A: [3, "2027-01-08"], B: [2, "2027-01-11"], C: [6, "2027-01-20"], D: [3, "2027-01-30"] });

test("order: two subjects change places, and everything after them stays", () => {
  const s = four(), before = dues(s), text = JSON.stringify(s), out = O.arrange(s, { ids: ["A", "C", "B", "D"] }, T0);
  assert.equal(JSON.stringify(s), text, "only tried on a copy");
  assert.deepEqual([order(s), begins(s)], ["ABCD", "ABCD"]);
  assert.deepEqual([order(out.state), begins(out.state)], ["ACBD", "ACBD"]);
  assert.deepEqual([out.late, out.stuck, out.end === out.wasEnd], [[], [], true]);
  const after = dues(out.state);
  assert.deepEqual([after.A, after.D], [before.A, before.D], "what did not change its place keeps its date");
  assert.deepEqual(out.moved.map((x) => x.id).sort(), ["B", "C"]);
  O.apply(s, out);
  assert.equal(begins(lay(s)), "ACBD");
});

test("order: nothing changes when the order stays as it is", () => {
  const s = four(), out = O.arrange(s, { ids: ["A", "B", "C", "D"] }, T0);
  assert.deepEqual([out.moved, out.late, dues(out.state)], [[], [], dues(s)]);
  assert.deepEqual(out.state.schedule.map((d) => [d.date, d.slots.map((x) => x.itemId)]), s.schedule.map((d) => [d.date, d.slots.map((x) => x.itemId)]));
});

test("order: a subject keeps the days it had to spare, and never gets a date before its work ends", () => {
  const s = four(), out = O.arrange(s, { ids: ["D", "A", "B", "C"] }, T0);
  assert.equal(begins(out.state), "DABC");
  for (const x of out.rows.order) assert.ok(x.finish <= x.due, x.id + " " + x.finish + " " + x.due);
});

test("order: a subject without a date gets one when it goes before one that has a date, or it would wait", () => {
  const s = plan({ A: [2, "2027-01-08"], B: [2, "2027-01-12"], C: [2] }), out = O.arrange(s, { ids: ["C", "A", "B"] }, T0);
  assert.equal(begins(out.state), "CAB");
  assert.ok(dues(out.state).C);
  const none = plan({ A: [2], B: [2], C: [2] }), free = O.arrange(none, { ids: ["C", "A", "B"] }, T0);
  assert.deepEqual([begins(free.state), dues(free.state)], ["CAB", { A: "", B: "", C: "" }], "without any dates, none are made up");
});

test("order: a real deadline does not move, and the plan says what cannot follow", () => {
  const s = four();
  s.stories[1].firm = true;
  const out = O.arrange(s, { ids: ["A", "C", "B", "D"] }, T0);
  assert.equal(dues(out.state).B, "2027-01-11");
  assert.deepEqual([begins(out.state), out.late.map((x) => x.id).sort()], ["ACBD", ["B", "C"]], "both are said to be late, before anything is saved");
  s.stories[0].firm = s.stories[1].firm = true;
  assert.deepEqual(O.arrange(s, { ids: ["B", "A", "C", "D"] }, T0).stuck, ["B"], "two deadlines cannot change places");
});

test("order: priorities stay with the place, so a subject can go before a more important one", () => {
  const s = plan({ A: [2, "", { priority: "high" }], B: [2], C: [2] }), out = O.arrange(s, { ids: ["B", "A", "C"] }, T0);
  assert.equal(begins(out.state), "BAC");
  assert.deepEqual(Object.fromEntries(out.state.stories.map((x) => [x.id, x.priority])), { A: "normal", B: "high", C: "normal" });
});

test("order: one without a date that keeps its place is not overtaken by a dated one that comes up behind it", () => {
  const s = plan({ A: [1, "", { priority: "high" }], F: [2, "", { priority: "high" }], B: [1, "2027-01-07"], C: [3] });
  assert.equal(begins(O.arrange(s, { ids: ["A", "B", "C", "F"] }, T0).state), "ABCF");
});

test("order: a subject set aside leaves the plan and comes back with all its steps and finished work", () => {
  const s = four();
  s.schedule[0].slots[0].done = true;
  const out = O.arrange(s, { paused: { B: true } }, T0);
  assert.deepEqual([begins(out.state), out.rows.paused.map((x) => x.id), out.end < out.wasEnd, out.moved], ["ACD", ["B"], true, []]);
  assert.equal(out.state.queue.length, s.queue.length);
  const back = O.arrange(out.state, { paused: { B: false } }, T0);
  assert.deepEqual([begins(back.state), back.end], [begins(s), out.wasEnd]);
  assert.ok(back.state.schedule[0].slots.some((x) => x.done && x.itemId === "A0"));
});

test("order: one subject can take the place of another", () => {
  const s = four(), out = O.arrange(s, { ids: ["A", "D", "C", "B"], paused: { B: true } }, T0);
  assert.deepEqual([begins(out.state), out.late, out.stuck], ["ADC", [], []]);
});

test("order: steps with their own dates, such as a weekly review, are no part of the order", () => {
  const s = four();
  s.stories.push({ ...s.stories[0], id: "R", title: "Review", due: "", priority: "high" });
  s.queue.push(...[7, 14].map((n) => S.newTask({ id: "R" + n, title: "Review", track: "T", min1x: 30, from: E.addDays(MON, n), storyId: "R" })));
  lay(s);
  assert.deepEqual([order(s), O.list(s).dated.map((x) => x.id)], ["ABCD", ["R"]]);
  const out = O.arrange(s, { ids: ["D", "C", "B", "A"] }, T0);
  assert.deepEqual(out.state.stories.find((x) => x.id === "R"), s.stories[4]);
});

test("order: with random plans, the order that was asked for is the order of the work, and nothing is lost", () => {
  for (let seed = +process.env.SEED || 1, end = seed + (+process.env.RUNS || 80); seed < end; seed++) {
    let z = seed * 7919; const rnd = (n) => { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; return (z >> 8) % n; };
    const names = "ABCDEF".slice(0, 2 + rnd(5)).split(""), prios = ["normal", "normal", "normal", "high", "low"];
    const s = plan(Object.fromEntries(names.map((x) => [x, [1 + rnd(5), rnd(4) ? E.addDays(MON, rnd(40)) : "", { priority: prios[rnd(5)] }]])));
    for (let i = rnd(3); i; i--) s.schedule[rnd(s.schedule.length)].slots.forEach((x) => { x.done = true; });
    lay(s);
    const was = O.list(s).order, ids = was.map((x) => x.id), want = ids.slice();
    for (let i = want.length - 1; i > 0; i--) { const j = rnd(i + 1); [want[i], want[j]] = [want[j], want[i]]; }
    const out = O.arrange(s, { ids: want }, T0), sum = (p) => p.schedule.flatMap((d) => d.slots).reduce((a, x) => a + x.dur, 0);
    assert.equal(begins(out.state), want.join(""), "seed " + seed);
    assert.deepEqual([out.stuck, sum(out.state), out.state.queue.length, out.end], [[], sum(s), s.queue.length, out.wasEnd], "seed " + seed);
    assert.equal(A.late(out.state).filter((x) => !A.late(s).some((y) => y.id === x.id)).length, out.late.length);
    const back = O.arrange(out.state, { ids }, T0);
    assert.equal(begins(back.state), ids.join(""), "back, seed " + seed);
  }
});

test("replan: what is unticked as a real deadline is remembered", () => {
  const s = plan({ A: [5, MON], B: [2, "2027-01-05"] }), way = A.newDates(s, T0, { keep: { B: true } });
  A.applyWay(s, Object.assign(way, { firm: { B: true } }));
  assert.deepEqual([s.stories.map((x) => x.firm), A.firm(s)], [[false, true], { B: true }]);
});

test("format: version 9 plans get the new fields, and stories set aside are not planned", () => {
  const old = four();
  old.version = 9;
  old.stories.forEach((x) => { delete x.firm; delete x.paused; });
  delete old.rules.autoDates;
  const s = S.normalize(old, MON);
  assert.deepEqual([s.version, s.stories[0].firm, s.stories[0].paused, s.queue[0].firm, s.rules.autoDates], [10, false, false, false, false]);
  s.stories[0].paused = true;
  assert.ok(S.planQueue(S.normalize(S.clone(s), MON)).every((q) => q.storyId !== "A"));
});

/** A store in memory, like the database in the browser. */
const memory = () => {
  const info = new Map(), text = new Map();
  return { info, all: async () => [...info.values()], text: async (id) => text.get(id), put: async (x, t) => { info.set(x.id, x); text.set(x.id, t); }, remove: async (ids) => ids.forEach((id) => { info.delete(id); text.delete(id); }) };
};

test("versions: one a day, one before each big change, and those of the user stay for good", async () => {
  const m = memory(), v = X.create(m), s = four();
  const own = await v.keep(s, "own", "Good plan", MON, 1);
  assert.ok(await v.keep(s, "day", "", MON, 2));
  assert.equal(await v.keep(s, "day", "", MON, 3), null, "only the first of a day");
  assert.ok(await v.keep(s, "change", "New order", MON, 4));
  assert.equal(await v.keep(s, "change", "New order", MON, 5), null, "the same plan once");
  for (let i = 0; i < 80; i++) { s.rev++; await v.keep(s, i % 2 ? "change" : "day", "x" + i, E.addDays(MON, i), 10 + i); }
  const list = await v.list("p"), of = (k) => list.filter((x) => x.kind === k).length;
  assert.deepEqual([of("own"), of("day"), of("change"), list[0].title], [1, 30, 30, "x79"]);
  assert.deepEqual(S.normalize(await v.read(own.id), MON).queue.length, s.queue.length);
  await v.remove(own.id);
  await assert.rejects(v.read(own.id), /gone/);
});

test("versions: plans do not mix, and those of deleted plans go after a while", async () => {
  const v = X.create(memory()), a = four(), b = Object.assign(four(), { planId: "q" });
  await v.keep(a, "own", "a", MON, 100);
  await v.keep(b, "own", "b", MON, 200);
  assert.deepEqual((await v.list("q")).map((x) => x.title), ["b"]);
  await v.tidy(["p"], 150);
  assert.equal((await v.list("q")).length, 1, "deleted a short time ago");
  await v.tidy(["p"], 250);
  assert.deepEqual([(await v.list("q")).length, (await v.list("p")).length], [0, 1]);
});

test("versions: going back says what returns and what is lost", () => {
  const then = four(), now = O.arrange(then, { ids: ["A", "C", "B", "D"], paused: { D: true } }, T0).state;
  now.queue = now.queue.filter((q) => q.id !== "A0").concat(S.newTask({ id: "n", title: "New", min1x: 30 }));
  const x = X.compare(now, then);
  assert.deepEqual([x.back, x.gone, x.order, x.aside, x.dates], [["A 0"], ["New"], true, 1, 2]);
  const same = X.compare(then, S.clone(then));
  assert.deepEqual([same.back, same.gone, same.order, same.aside, same.dates], [[], [], false, 0, 0]);
});

test("shared: a story set aside or a firm date stays in its own plan, the switch for moving dates counts in all", () => {
  const a = S.normalize(four(), MON), b = S.normalize(Object.assign(four(), { planId: "q" }), MON), seen = C.look(a);
  a.stories[0].paused = a.stories[1].firm = a.rules.autoDates = true;
  C.note(seen, a, 1000);
  C.align([a, b]);
  assert.deepEqual([b.stories[0].paused, b.stories[1].firm, b.rules.autoDates], [false, false, true]);
});
