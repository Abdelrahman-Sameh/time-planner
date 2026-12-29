/* Settings, events and finished sessions are the same in all plans, on all devices, in whatever order news arrives. */
const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "UTC";
for (const f of ["prayer", "days", "sky", "routines", "scheduler", "store", "shared", "adapt"]) require("../frontend/" + f + ".js");
const E = window.PlannerEngine, S = window.PlannerStore, C = window.PlannerShared, A = window.PlannerAdapt;

const MON = "2027-01-04", TUE = "2027-01-05";
const task = (id, min1x = 120, over) => S.newTask({ id, title: "Task " + id, min1x, ...over });
const lay = (p) => { p.schedule = E.generateSchedule(A.rules(p), S.planQueue(p), p.schedule, { today: MON, nowMin: 0 }).days; p.dirty = false; return p; };
const plan = (planId, ids, over) => lay({ ...S.emptyState(MON), planId, rev: 1, updatedAt: 1, queue: ids.map((x) => task(x)), ...over });
/** Changes a plan the way the app does, then brings the others in line. */
const edit = (all, p, now, fn) => {
  const seen = C.look(p);
  fn(p);
  lay(p);
  C.note(seen, p, now);
  p.rev++; p.updatedAt = now;
  const hit = C.align(all);
  hit.forEach((x) => { if (x.moved) lay(x.plan); });
  return hit;
};
const slots = (p) => p.schedule.flatMap((d) => d.slots.map((s) => ({ ...s, date: d.date })));
const work = (p, id) => Math.round(slots(p).filter((s) => s.itemId === id).reduce((n, s) => n + s.credit, 0));
const settings = (p) => { const f = C.facts(p); return Object.fromEntries(Object.entries(f).filter(([k]) => !/^(event|done|task|story):/.test(k)).map(([k, v]) => [k, JSON.stringify(v)]).sort()); };
const event = (id, at, dur = 60) => ({ id, itemId: "", track: "Event", title: id, note: "", at, dur, credit: 0, done: false, pinned: true, wish: null, est: 0, comment: "", mt: 0 });
const addEvent = (p, date, slot) => {
  let day = p.schedule.find((d) => d.date === date);
  if (!day) { p.schedule.push(day = { id: date, date, slots: [] }); p.schedule.sort((a, b) => (a.date < b.date ? -1 : 1)); }
  day.slots.push(slot);
};

test("shared: a setting changed in one plan counts in all of them at once, and the work is laid out again", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x", "y"]), before = JSON.stringify(b.queue);
  const hit = edit([a, b], a, 100, (p) => { p.rules.week[1].start = "12:00"; p.rules.breakMin = 25; p.rules.days[TUE] = { ...p.rules.week[2], on: false, extra: false }; });
  assert.deepEqual(hit.map((x) => [x.plan.planId, x.keys.sort()]), [["b", ["day:" + TUE, "rule:breakMin", "rule:week"]]]);
  assert.deepEqual(settings(b), settings(a));
  assert.ok(slots(b)[0].at >= 720 && !slots(b).some((s) => s.date === TUE));
  assert.equal(JSON.stringify(b.queue), before);
  assert.equal(C.align([a, b]).length, 0, "nothing is left to pass on");
});

test("shared: special times, busy times and routines are added and removed everywhere, ticks included", () => {
  const a = plan("a", ["x"]), b = plan("b", ["y"]), all = [a, b];
  edit(all, a, 100, (p) => {
    p.rules.periods.push({ ...S.newPeriod("leave"), id: "l", from: MON, to: TUE });
    p.rules.routines.push(S.newRoutine({ id: "r", title: "Read", when: "time", start: "09:00", dur: 30 }));
    p.rules.blocks = [];
  });
  assert.deepEqual([b.rules.periods.some((x) => x.id === "l"), b.rules.routines.length, b.rules.blocks.length], [true, 1, 0]);
  edit(all, b, 200, (p) => { p.rules.routines[0].log[MON] = { v: 1, t: 560, mt: 200 }; });
  assert.equal(a.rules.routines[0].log[MON].v, 1);
  edit(all, b, 300, (p) => { p.rules.routines[0].dur = 45; });
  assert.deepEqual([a.rules.routines[0].dur, a.rules.routines[0].log[MON].v], [45, 1], "changing a routine keeps its ticks");
  edit(all, a, 400, (p) => { p.rules.routines = []; p.rules.periods = p.rules.periods.filter((x) => x.id !== "l"); });
  assert.deepEqual([b.rules.routines.length, b.rules.periods.some((x) => x.id === "l")], [0, false]);
});

test("shared: an event is in all plans, moves and goes in all of them, and work makes room for it", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x", "y"]), all = [a, b], at = slots(b)[0].at;
  edit(all, a, 100, (p) => addEvent(p, MON, event("e", at)));
  assert.equal(slots(b).filter((s) => s.id === "e").length, 1);
  assert.ok(slots(b).filter((s) => s.itemId && s.date === MON).every((s) => s.at >= at + 60));
  edit(all, b, 200, (p) => { const d = p.schedule.find((x) => x.date === MON), s = d.slots.find((x) => x.id === "e"); d.slots.splice(d.slots.indexOf(s), 1); addEvent(p, TUE, { ...s, at: 900 }); });
  assert.deepEqual(slots(a).filter((s) => s.id === "e").map((s) => [s.date, s.at]), [[TUE, 900]]);
  edit(all, a, 300, (p) => { p.schedule.forEach((d) => { d.slots = d.slots.filter((s) => s.id !== "e"); }); });
  assert.equal(slots(b).some((s) => s.id === "e"), false);
  assert.equal(slots(b)[0].at, at, "its time is free again");
});

test("shared: a finished session counts wherever exactly the same step is, and only there", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x", "y"]), other = plan("c", ["y"]), renamed = plan("d", ["x"]), all = [a, b, other, renamed];
  renamed.queue[0].title = "Something else";
  const first = slots(a)[0];
  edit(all, a, 100, (p) => Object.assign(p.schedule[0].slots[0], { done: true, est: 60, mt: 100 }));
  assert.deepEqual(slots(b).filter((s) => s.done).map((s) => [s.itemId, s.date, s.at, s.dur]), [["x", first.date, first.at, first.dur]]);
  assert.deepEqual([work(b, "x"), work(b, "y")], [120, 120], "no work is lost or planned twice");
  assert.equal(slots(other).concat(slots(renamed)).some((s) => s.done), false);
  edit(all, b, 200, (p) => { const s = p.schedule.flatMap((d) => d.slots).find((x) => x.done); s.done = false; });
  assert.equal(slots(a).some((s) => s.done), false, "taking a tick back counts too");
  assert.deepEqual([work(a, "x"), work(b, "x")], [120, 120]);
});

test("shared: finished work also covers what looks missed in the other plan, so nothing is planned twice", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x"]), all = [a, b], rules = A.rules(b);
  b.schedule = E.generateSchedule(rules, b.queue, [{ date: MON, slots: [["x~1", 540, 57], ["x~2", 620, 63]].map(([id, at, dur]) => ({ ...slots(b)[0], id, at, dur, credit: dur })) }], { today: MON, nowMin: 1020, leaveMissed: true }).days;
  assert.deepEqual(slots(b).map((s) => [s.at, s.credit]), [[540, 57], [620, 63]], "both were missed and wait for a decision");
  a.schedule = [{ id: MON, date: MON, slots: [{ ...slots(a)[0], id: "x~1", at: 900, dur: 85, credit: 85 }, { ...slots(a)[0], id: "x~2", at: 1100, dur: 35, credit: 35 }] }];
  const seen = C.look(a);
  Object.assign(a.schedule[0].slots[0], { done: true, est: 85, mt: 100 });
  C.note(seen, a, 100);
  C.align(all);
  b.schedule = E.generateSchedule(rules, b.queue, b.schedule, { today: MON, nowMin: 1020, leaveMissed: true }).days;
  assert.deepEqual([work(b, "x"), slots(b).filter((s) => s.done).length], [120, 1]);
});

test("shared: deleting a task or changing it in one plan touches no other plan", () => {
  const a = plan("a", ["x", "y"]), b = plan("b", ["x", "y"]), all = [a, b];
  edit(all, a, 100, (p) => Object.assign(p.schedule[0].slots[0], { done: true, est: 60, mt: 100 }));
  edit(all, a, 200, (p) => { p.queue = p.queue.filter((q) => q.id !== "x"); p.queue[0].min1x = 300; p.queue[0].title = "New name"; });
  assert.deepEqual(b.queue.map((q) => [q.id, q.title, q.min1x]), [["x", "Task x", 120], ["y", "Task y", 120]]);
  assert.equal(slots(b).filter((s) => s.done).length, 1);
});

test("shared: work stays done when a task is deleted on one device but the other device's plan is the newer one", () => {
  const pc = plan("a", ["x", "y"]);
  edit([pc], pc, 100, (p) => Object.assign(p.schedule[0].slots[0], { done: true, est: 60, mt: 100 }));
  const phone = S.clone(pc);
  edit([pc], pc, 200, (p) => { p.queue = p.queue.filter((q) => q.id !== "x"); });
  edit([phone], phone, 300, (p) => { p.queue[1].min1x = 200; });
  edit([phone], phone, 310, (p) => { p.queue[1].min1x = 240; });
  for (const m of [S.merge(pc, phone, 400), S.merge(phone, pc, 400)]) assert.deepEqual([m.state.queue.map((q) => [q.id, q.min1x]), slots(m.state).filter((s) => s.done).length], [[["y", 240]], 1]);
});

test("shared: tasks and stories added, changed or deleted on two devices of a plan are all kept, in a sensible order", () => {
  const pc = plan("a", ["x", "y", "z"]), phone = S.clone(pc), other = plan("b", ["x", "y"]);
  edit([pc, other], pc, 100, (p) => { p.queue.splice(1, 0, task("new", 60)); p.queue[3].min1x = 300; p.stories.push({ id: "s", title: "Story", track: "General", color: 0, from: "", due: "", priority: "normal", note: "" }); });
  edit([phone], phone, 200, (p) => { p.queue = p.queue.filter((q) => q.id !== "y"); p.queue.push(task("phone", 60)); });
  edit([phone], phone, 210, (p) => { Object.assign(p.schedule[0].slots[0], { done: true, est: 60, mt: 210 }); });
  for (const m of [S.merge(pc, phone, 400), S.merge(phone, pc, 400)]) {
    assert.deepEqual(m.state.queue.map((q) => [q.id, q.min1x]), [["x", 120], ["new", 60], ["z", 300], ["phone", 60]]);
    assert.deepEqual([m.state.stories.length, slots(m.state).filter((s) => s.done).length, m.push], [1, 1, true]);
  }
  assert.deepEqual(other.queue.map((q) => q.id), ["x", "y"], "another plan is none of its business");
});

test("shared: a new version of a plan replaces its tasks everywhere, also those edited before", () => {
  const pc = plan("a", ["x", "y"]);
  edit([pc], pc, 100, (p) => { p.queue[0].min1x = 200; p.queue.push(task("mine", 30)); });
  const phone = S.clone(pc), next = plan("a", ["x", "new"], { rev: pc.rev }), was = S.clone(pc);
  C.give(was, next, true);
  assert.deepEqual(next.queue.map((q) => [q.id, q.min1x]), [["x", 120], ["new", 120]], "only what all plans share is carried over");
  C.note(C.look(next, was), next, 200); next.rev++; next.updatedAt = 200;
  for (const m of [S.merge(phone, next, 300), S.merge(next, phone, 300)]) assert.deepEqual(m.state.queue.map((q) => [q.id, q.min1x]), [["x", 120], ["new", 120]]);
});

test("shared: two changes in the same millisecond end the same way everywhere", () => {
  const make = () => [20, 30].map((v, i) => { const p = plan("ab"[i], ["x"]); edit([p], p, 100, (q) => { q.rules.breakMin = v; }); return p; });
  const one = make(), two = make().reverse();
  C.align(one); C.align(two);
  assert.equal(new Set(one.concat(two).map((p) => p.rules.breakMin)).size, 1);
});

test("shared: a plan kept apart gives and takes nothing, and takes the common settings when it comes back", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x"], { apart: true }), all = [a, b];
  edit(all, a, 100, (p) => { p.rules.speed = 2; addEvent(p, MON, event("e", 900)); });
  edit(all, b, 200, (p) => { p.rules.speed = 3; });
  assert.deepEqual([a.rules.speed, b.rules.speed, slots(b).some((s) => s.id === "e")], [2, 3, false]);
  b.apart = false;
  C.adopt(a, b);
  C.align(all);
  assert.deepEqual([a.rules.speed, b.rules.speed, slots(b).some((s) => s.id === "e")], [2, 2, true]);
});

test("shared: a new plan takes the settings over but keeps routines that only it has", () => {
  const a = plan("a", ["x"]), file = plan("n", ["z"]);
  edit([a], a, 100, (p) => { p.rules.week[5] = { on: true, start: "10:00", end: "12:00", budget: 60 }; p.rules.blocks = []; });
  file.rules.week[5] = { on: true, start: "20:00", end: "22:00", budget: 30 };
  file.rules.routines = [S.newRoutine({ id: "own", title: "Own" })];
  C.adopt(a, file);
  assert.deepEqual([file.rules.week[5].start, file.rules.blocks.length, file.rules.routines.length], ["10:00", 0, 1]);
  assert.equal(file.rules.name, S.emptyState(MON).rules.name);
  assert.equal(C.differences([a, file]).length, 0);
});

test("shared: plans that differed before are listed, and the user's choice settles it without losing events or routines", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x"]);
  a.rules.week[5] = { on: true, start: "08:00", end: "10:00", budget: 45 };
  b.rules.blocks.push({ id: "gym", name: "Gym", start: "18:00", dur: 60, days: [] });
  b.rules.routines.push(S.newRoutine({ id: "r", title: "Read" }));
  addEvent(b, MON, event("e", 900));
  assert.equal(C.align([a, b]).length, 0, "nobody has decided yet, so nothing changes by itself");
  assert.deepEqual(C.differences([a, b]).sort(), ["busy times", "usual week"]);
  C.choose(a, [a, b], 500);
  C.align([a, b]);
  assert.deepEqual(settings(a), settings(b));
  assert.deepEqual([b.rules.week[5].budget, b.rules.blocks.some((x) => x.id === "gym"), a.rules.routines.length, slots(a).some((s) => s.id === "e")], [45, false, 1, true]);
  assert.deepEqual(C.differences([a, b]), []);
});

test("shared: Undo is a change like any other, so it reaches the other plans too", () => {
  const a = plan("a", ["x"]), b = plan("b", ["x"]), all = [a, b], was = S.clone(a), before = settings(b);
  edit(all, a, 100, (p) => { p.rules.breakMin = 40; });
  edit(all, a, 50, (p) => { Object.keys(was).forEach((k) => { p[k] = S.clone(was)[k]; }); }); // even with a clock that runs behind
  assert.deepEqual([b.rules.breakMin, a.rules.breakMin], [10, 10]);
  assert.deepEqual(settings(b), before);
});

test("shared: marks survive saving, are cleaned up, and version 7 ticks keep their time", () => {
  const a = plan("a", ["x"]);
  edit([a], a, Date.UTC(2027, 0, 4), (p) => { p.rules.speed = 2; Object.assign(p.schedule[0].slots[0], { done: true, mt: 9 }); });
  const id = slots(a)[0].id, again = S.normalize(JSON.parse(JSON.stringify(a)), MON);
  assert.deepEqual(again.marks, a.marks);
  assert.deepEqual(S.normalize({ ...S.clone(a), marks: { "event:old": 5, "junk": 7, "rule:speed": 8, "__proto__": 3 } }, MON).marks, { "rule:speed": 8 });
  const old = S.normalize({ ...S.clone(a), version: 7, marks: undefined }, MON);
  assert.deepEqual([old.version, old.marks, old.apart], [10, { ["done:" + id]: 9 }, false]);
});

test("shared: a removal is remembered for 400 days, and forgetting it does not make devices send plans back and forth", () => {
  const a = plan("a", ["x"]), long = Date.UTC(2025, 0, 1);
  edit([a], a, long, (p) => { p.rules.blocks = []; });
  const cloud = S.normalize(S.clone(a), MON);
  assert.deepEqual([a.marks["block:lunch"], cloud.marks["block:lunch"]], [long, undefined]);
  assert.deepEqual([S.merge(a, cloud, 5).push, S.merge(cloud, a, 5).push], [false, false]);
});

test("shared: two devices with several plans, offline now and then, always end up the same and lose nothing", () => {
  const RUNS = +process.env.RUNS || 40, FROM = +process.env.SEED || 1;
  for (let seed = FROM; seed < FROM + RUNS; seed++) {
    let z = seed * 7919; const rnd = (n) => { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; return (z >> 8) % n; };
    const start = [plan("a", ["t0", "t1"]), plan("b", ["t0", "t1", "t2"]), plan("c", ["t2", "t0"]), plan("d", ["t0"], { apart: true })];
    const devices = [S.clone(start), S.clone(start)], cloud = Object.fromEntries(start.map((p) => [p.planId, S.clone(p)]));
    const truth = {}, entries = {}, log = []; let now = Date.UTC(2027, 0, 4), n = 0; // the last thing the user did to each fact
    const get = (dev, id) => dev.find((p) => p.planId === id);
    const swap = (dev, p) => { dev[dev.findIndex((x) => x.planId === p.planId)] = p; };
    const settle = (dev) => C.align(dev).forEach((x) => { if (x.moved) lay(x.plan); });
    const sync = (dev) => {
      let pushes = 0;
      for (const id of Object.keys(cloud)) {
        const m = S.merge(get(dev, id), S.normalize(S.clone(cloud[id]), MON), ++now);
        if (m.changed) { if (m.state.dirty) lay(m.state); swap(dev, m.state); }
        if (m.push) { cloud[id] = S.clone(m.state); pushes++; }
      }
      settle(dev);
      return pushes;
    };
    for (let step = 0; step < 14; step++) {
      const dev = devices[rnd(2)], p = dev[rnd(4)], what = rnd(13);
      now += rnd(3) ? 1 + rnd(50) : 0; // also two changes in the same millisecond
      if (what === 8) { sync(dev); log.push("sync"); continue; }
      const seen = C.look(p), days = p.schedule, open = slots(p).filter((s) => s.itemId && !s.done), done = slots(p).filter((s) => s.done), ev = slots(p).filter((s) => !s.itemId);
      const find = (id) => days.flatMap((d) => d.slots).find((s) => s.id === id);
      if (what === 0) p.rules.breakMin = 5 * rnd(8);
      if (what === 1) p.rules.week[rnd(5)].start = ["08:00", "09:00", "11:00"][rnd(3)];
      if (what === 2) { const d = E.addDays(MON, rnd(6)); if (p.rules.days[d]) delete p.rules.days[d]; else p.rules.days[d] = { on: !rnd(2), start: "10:00", end: "18:00", budget: 200, extra: false }; }
      if (what === 3) { if (p.rules.blocks.length > 1) p.rules.blocks.pop(); else p.rules.blocks.push({ id: "b" + n++, name: "Busy", start: "15:00", dur: 45, days: [] }); }
      if (what === 4) addEvent(p, E.addDays(MON, rnd(5)), event("e" + n++, 540 + 15 * rnd(30)));
      if (what === 5 && ev.length) { const s = ev[rnd(ev.length)]; if (rnd(2)) days.forEach((d) => { d.slots = d.slots.filter((x) => x.id !== s.id); }); else find(s.id).at = 540 + 15 * rnd(30); }
      if (what === 6 && open.length) Object.assign(find(open[0].id), { done: true, est: open[0].dur, mt: now });
      if (what === 7 && done.length) find(done[rnd(done.length)].id).done = false;
      if (what === 9) p.queue.splice(rnd(p.queue.length + 1), 0, task("n" + n++, 60 + 30 * rnd(4)));
      if (what === 10 && p.queue.length > 1) { if (rnd(2)) p.queue.splice(rnd(p.queue.length), 1); else p.queue[rnd(p.queue.length)].min1x = 60 + 30 * rnd(6); }
      const habits = p.rules.habits, h = habits[rnd(habits.length || 1)];
      if (what === 11) { if (h && !rnd(4)) habits.splice(habits.indexOf(h), 1); else if (h && rnd(2)) h.title = "H" + now; else habits.push(S.newHabit({ id: "h" + n++, title: "H", from: MON })); }
      if (what === 12 && h) {
        const live = Object.keys(h.log).filter((x) => !h.log[x].off), id = live.length && !rnd(3) ? live[0] : "x" + n++;
        h.log[id] = h.log[id] ? { ...h.log[id], off: true, mt: Math.max(now, h.log[id].mt + 1) } : { date: MON, t: 5, why: "", mt: now, off: false };
        if (!p.apart) entries[h.id + " " + id] = !h.log[id].off;
      }
      lay(p);
      const keys = C.note(seen, p, now), f = C.facts(p);
      if (keys.length) { p.rev++; p.updatedAt = now; }
      log.push(dev === devices[0] ? "pc" : "phone", p.planId, what, keys.join("+"));
      keys.forEach((key) => { const own = /^(task|story):/.test(key), k = own ? p.planId + " " + key : key; if (p.apart && !own) return; const at = p.marks[key], old = truth[k] || { at: 0 }; if (at >= old.at) truth[k] = { at, is: JSON.stringify(f[key]), tie: at === old.at }; }); // on a tie either may win
      settle(dev);
    }
    for (let i = 0; i < 4; i++) devices.forEach(sync);
    const say = (x) => "seed " + seed + ": " + x + "\n" + log.join(" ");
    assert.equal(sync(devices[0]) + sync(devices[1]), 0, say("devices keep sending"));
    for (const id of ["a", "b", "c", "d"]) assert.deepEqual(C.facts(get(devices[0], id)), C.facts(get(devices[1], id)), say("devices differ in " + id));
    const linked = devices[0].filter((p) => !p.apart);
    for (const p of linked) {
      const f = C.facts(p);
      assert.deepEqual(settings(p), settings(linked[0]), say("settings differ in " + p.planId));
      for (const [k, v] of Object.entries(truth)) {
        const [own, key] = k.includes(" ") ? k.split(" ") : ["", k];
        if (own && own !== p.planId) continue;
        if (/^done:/.test(k) && !p.queue.some((q) => q.id === k.slice(5).split("~")[0])) continue;
        if (!v.tie) assert.equal(JSON.stringify(f[key]), v.is, say(p.planId + " missed the last change of " + k));
      }
      for (const q of p.queue) assert.ok(work(p, q.id) >= q.min1x - 2, say("work lost in " + p.planId + " " + q.id + ": " + work(p, q.id)));
      for (const h of p.rules.habits) assert.deepEqual(Object.keys(h.log).filter((x) => !h.log[x].off).sort(), Object.keys(entries).filter((x) => entries[x] && x.startsWith(h.id + " ")).map((x) => x.split(" ")[1]).sort(), say("entries of " + h.id + " in " + p.planId));
      assert.equal(new Set(slots(p).map((s) => s.id)).size, slots(p).length, say("a session twice in " + p.planId));
      assert.deepEqual(S.normalize(S.clone(p), MON).marks, p.marks);
    }
    assert.deepEqual(devices[0].map((p) => p.queue.map((q) => q.id)), devices[1].map((p) => p.queue.map((q) => q.id)), say("order differs"));
  }
});
