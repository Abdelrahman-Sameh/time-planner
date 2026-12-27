const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "Africa/Cairo"; // prayer times follow the device's time zone
require("../frontend/prayer.js");
require("../frontend/routines.js");
require("../frontend/scheduler.js");
require("../frontend/store.js");
require("../frontend/adapt.js");
require("../frontend/importer.js");
require("../frontend/library.js");
require("../frontend/autosave.js");
const E = window.PlannerEngine, S = window.PlannerStore, I = window.PlannerImporter, L = window.PlannerLibrary, P = window.PlannerPrayer, R = window.PlannerRoutines, A = window.PlannerAdapt;

const MON = "2027-01-04";
const rules = (over) => ({ ...S.defaultRules(MON), blocks: [], prayer: { ...P.defaults(), on: false }, maxChunk: 0, ...over });
const everyDay = (start, end, budget) => Array.from({ length: 7 }, () => ({ on: true, start, end, budget }));
const task = (id, min1x, over) => ({ id, track: "A", title: id, min1x, note: "", priority: "normal", due: "", ...over });
const slots = (days) => days.flatMap((d) => d.slots.map((s) => ({ ...s, date: d.date })));
const total = (list) => list.reduce((a, s) => a + s.dur, 0);
const stateWith = (over) => ({ ...S.emptyState(MON), planId: "p", ...over });

test("parseDuration", () => {
  const cases = { "45": 45, "45m": 45, "2h": 120, "1.5h": 90, "1h 30m": 90, "1h30": 90, "1:30": 90, "2:14:19": 134, "90 min": 90, "2 hours": 120 };
  for (const [k, v] of Object.entries(cases)) assert.equal(E.parseDuration(k), v, k);
  assert.equal(E.parseDuration("junk", 77), 77);
});

test("days off are skipped and exceptions override the week", () => {
  const r = rules({ exceptions: [{ from: MON, to: MON, off: true, days: [], start: "09:00", end: "17:00", budget: 60 }] });
  assert.equal(E.generateSchedule(r, [task("a", 60)], []).days[0].date, "2027-01-05");
  const fri = E.generateSchedule(rules({ startDate: "2027-01-08" }), [task("a", 60)], []);
  assert.equal(fri.days[0].date, "2027-01-10"); // default week is Sunday to Thursday
});

test("sessions never overlap busy blocks, including after midnight", () => {
  const r = rules({ week: everyDay("22:00", "04:00", 300), blocks: [{ name: "x", start: "00:30", dur: 60, days: [] }, { name: "y", start: "23:45", dur: 30, days: [] }] });
  const out = E.generateSchedule(r, [task("a", 900)], []);
  assert.equal(total(slots(out.days)), 900);
  for (const s of slots(out.days)) for (const b of E.blocksFor(s.date, r)) assert.ok(s.at >= b.end || s.at + s.dur <= b.start);
});

test("a late-night day does not collide with the next early morning", () => {
  const out = E.generateSchedule(rules({ week: everyDay("20:00", "19:00", 1200), breakMin: 0 }), [task("a", 5000)], []);
  const abs = slots(out.days).map((s) => [E.isoToDate(s.date) / 60000 + s.at, s.dur]).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < abs.length; i++) assert.ok(abs[i][0] >= abs[i - 1][0] + abs[i - 1][1]);
});

test("nothing is silently dropped", () => {
  const ok = E.generateSchedule(rules(), [task("a", 60000)], []);
  assert.equal(total(slots(ok.days)), 60000);
  const none = E.generateSchedule(rules({ week: everyDay("09:00", "17:00", 0) }), [task("a", 60)], []);
  assert.deepEqual(none.unscheduled.map((u) => u.id), ["a"]);
});

test("work that just misses fitting is halved instead of leaving a session of a minute or two", () => {
  const out = slots(E.generateSchedule(rules({ minChunk: 25, week: everyDay("09:00", "09:45", 100) }), [task("a", 46)], []).days);
  assert.deepEqual(out.map((s) => s.dur), [23, 23]);
});

test("older copies of a plan are found, but never one that has more progress", () => {
  const p = (id, name, tasks, updatedAt, done = 0) => ({ id, name, tasks, updatedAt, done });
  assert.deepEqual(L.copies([p("a", "Core", "x", 1), p("b", "Core", "y", 2), p("c", "My core", "x", 9), p("d", "Full", "z", 3), p("e", "Empty 1", "", 1), p("f", "Empty 2", "", 2)]).sort(), ["a", "b"]);
  assert.deepEqual(L.copies([p("a", "Core", "x", 1, 5), p("b", "Core", "x", 2, 1)]), []);
});

test("session limits: respects max length and avoids tiny leftovers", () => {
  const out = slots(E.generateSchedule(rules({ maxChunk: 50, minChunk: 25 }), [task("a", 160)], []).days);
  assert.equal(total(out), 160);
  assert.ok(out.every((s) => s.dur >= 25 && s.dur <= 75));
});

test("balanced mode shares time across any number of categories", () => {
  const q = ["A", "B", "C", "D"].map((t) => task(t, 300, { track: t }));
  const out = slots(E.generateSchedule(rules({ mode: "balanced", maxChunk: 60 }), q, []).days).slice(0, 4);
  assert.deepEqual(out.map((s) => s.track), ["A", "B", "C", "D"]);
});

test("priority, then due date, then list order", () => {
  const q = [task("low", 30, { priority: "low" }), task("n1", 30), task("n2", 30, { due: "2027-02-01" }), task("hi", 30, { priority: "high" })];
  assert.deepEqual(slots(E.generateSchedule(rules(), q, []).days).map((s) => s.itemId), ["hi", "n2", "n1", "low"]);
});

test("replanning keeps finished time across renames, budget and pace changes", () => {
  const q = [task("a", 200), task("b", 40, { title: "Same" }), task("c", 40, { title: "Same" })];
  const first = E.generateSchedule(rules({ week: everyDay("09:00", "17:00", 95) }), q, []).days;
  first[0].slots[0].done = true;
  q[0].title = "Renamed";
  const again = slots(E.generateSchedule(rules({ week: everyDay("09:00", "17:00", 50) }), q, first).days);
  assert.equal(total(again.filter((s) => s.done)), 95);
  assert.equal(total(again.filter((s) => s.itemId === "a")), 200);
  assert.ok(again.filter((s) => s.itemId === "a").every((s) => s.title.startsWith("Renamed")));
  assert.equal(again.filter((s) => s.title === "Same" && s.done).length, 0);

  const all = E.generateSchedule(rules(), [task("a", 134)], []).days;
  all[0].slots.forEach((s) => (s.done = true));
  assert.equal(slots(E.generateSchedule(rules({ speed: 0.5 }), [task("a", 134)], all).days).length, 1);
});

test("replanning moves missed work to now, keeps pinned slots and comments", () => {
  const q = [task("a", 60), task("b", 60)];
  const first = E.generateSchedule(rules(), q, []).days;
  Object.assign(first[0].slots[0], { at: 480, comment: "remember" }); // over at 09:00
  first[0].slots.push({ id: "ev", itemId: "", track: "Event", title: "Dentist", note: "", at: 600, dur: 60, credit: 0, done: false, pinned: true, comment: "", mt: 0 });
  assert.equal(E.missedSlots(first, "2027-01-05", 0).length, 2);
  const out = slots(E.generateSchedule(rules(), q, first, { today: MON, nowMin: 542 }).days);
  // 09:02 rounds up to 09:05; the 45m before the dentist is used, the rest of "a" follows it.
  assert.deepEqual(out.map((s) => [s.title, s.at]), [["a (1/2)", 545], ["Dentist", 600], ["a (2/2)", 670], ["b", 705]]);
  assert.equal(out.find((s) => s.itemId === "a").comment, "remember");
});

test("a postponed task waits for its date while others go ahead", () => {
  const q = [task("a", 60, { from: "2027-01-06", priority: "high" }), task("b", 60)];
  assert.deepEqual(slots(E.generateSchedule(rules(), q, []).days).map((s) => [s.itemId, s.date]), [["b", MON], ["a", "2027-01-06"]]);
  const later = E.generateSchedule(rules(), [task("a", 60, { from: "2027-06-01" })], []);
  assert.deepEqual([later.days[0].date, later.unscheduled.length], ["2027-06-01", 0]);
});

test("shortening a pinned session plans the difference elsewhere", () => {
  const q = [task("a", 60)];
  const days = E.generateSchedule(rules(), q, []).days;
  Object.assign(days[0].slots[0], { pinned: true, dur: 20, credit: 20 });
  assert.equal(total(slots(E.generateSchedule(rules(), q, days).days)), 60);
});

test("late tasks are reported", () => {
  const q = [task("a", 1000, { due: MON })];
  assert.equal(E.lateItems(E.generateSchedule(rules(), q, []).days, q)[0].id, "a");
});

test("merge: newest edit per slot wins, so unchecking sticks, and both sides converge", () => {
  const base = stateWith({ rev: 1, updatedAt: 10, queue: [task("a", 60), task("b", 60)] });
  base.schedule = E.generateSchedule(rules(), base.queue, []).days;
  base.schedule[0].slots[0].done = true; base.schedule[0].slots[0].mt = 5;
  const a = S.clone(base), b = S.clone(base);
  Object.assign(a.schedule[0].slots[0], { done: false, mt: 20 }); a.rev = 2; a.updatedAt = 20;
  Object.assign(b.schedule[0].slots[1], { done: true, mt: 21 }); b.rev = 2; b.updatedAt = 21;
  const m = S.merge(a, b, 30);
  assert.deepEqual(m.state.schedule[0].slots.map((s) => s.done), [false, true]);
  assert.ok(m.push && m.changed);
  const back = S.merge(b, m.state, 31);
  assert.deepEqual(back.state, m.state);
  assert.equal(back.push, false);
});

test("merge: two devices that tick in the same millisecond keep both ticks", () => {
  const slot = (id, done) => ({ id, itemId: "a", track: "A", title: id, note: "", at: 600, dur: 30, credit: 30, done, pinned: false, comment: "", mt: done ? 9 : 0 });
  const plan = (one, two) => S.normalize(stateWith({ rev: 4, updatedAt: 9, schedule: [{ id: MON, date: MON, slots: [slot("s1", one), slot("s2", two)] }] }), MON);
  const a = S.merge(plan(true, false), plan(false, true), 20), b = S.merge(plan(false, true), plan(true, false), 21);
  for (const r of [a, b]) {
    assert.deepEqual(slots(r.state.schedule).map((s) => s.done), [true, true]);
    assert.ok(r.changed && r.push);
  }
  const same = S.merge(plan(true, false), plan(true, false), 20);
  assert.ok(!same.changed && !same.push, "equal plans must not be sent back and forth");
});

test("merge: offline edits are pushed", () => {
  const remote = stateWith({ rev: 3, updatedAt: 3 });
  assert.equal(S.merge(stateWith({ rev: 5, updatedAt: 5 }), remote, 9).push, true);
});

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), m };
};
const named = (planId, name) => stateWith({ planId, rules: { ...rules(), name } });

test("library: plans are stored side by side", () => {
  const lib = L.create(memory());
  lib.write(named("a", "Old"));
  lib.write(named("b", "New"));
  lib.setCurrent("b");
  lib.write(named("a", "Renamed"));
  assert.deepEqual(lib.list(), [{ id: "a", name: "Renamed" }, { id: "b", name: "New" }]);
  assert.deepEqual([lib.index().current, lib.read("a").rules.name, lib.read("b").rules.name], ["b", "Renamed", "New"]);
  lib.remove("a");
  assert.deepEqual([lib.list().length, lib.read("a"), lib.index().plans.a.deleted], [1, null, true]);
  lib.write(named("a", "Back"));
  assert.equal(lib.list().length, 2);
});

test("library: a full storage does not leave a broken entry", () => {
  const st = memory(), lib = L.create(st), set = st.setItem;
  st.setItem = (k, v) => { if (k.includes("plan_")) throw new Error("full"); set(k, v); };
  assert.throws(() => lib.write(named("a", "A")));
  assert.equal(lib.list().length, 0);
});

test("library: comparing with the cloud, the newest add or delete wins", () => {
  const on = (mt) => ({ mt }), off = (mt) => ({ mt, deleted: true });
  assert.deepEqual(L.diff(
    { same: on(1), mine: on(1), goneThere: on(1), goneHere: off(5), restored: on(9), gone: off(1) },
    { same: on(1), theirs: on(1), goneThere: off(5), goneHere: on(1), restored: off(5), gone: off(1), never: off(1) }),
  { fetch: ["theirs"], remove: ["goneThere"], announce: ["goneHere", "restored", "mine"] });
});

test("plan files get safe, unique names", () => {
  const f = window.PlannerAutosave.fileName;
  assert.equal(f("Rust, C++ & CCNA", []), "Rust, C++ & CCNA.json");
  assert.equal(f('a/b:c*"?.', []), "a b c.json");
  assert.equal(f("My plan", ["my plan.JSON".toLowerCase(), "My plan (2).json"]), "My plan (3).json");
  assert.deepEqual([f("  ", []), f("con", [])], ["Plan.json", "con plan.json"]);
});

const CAIRO = { lat: 30.0444, lng: 31.2357, method: "egypt", asr: "standard" };
const praying = (over) => ({ ...P.defaults(), ...CAIRO, ...over });
const inPrayer = (r, list) => list.filter((s) => E.prayerClash(s.date, s.at, s.dur, r));

test("prayer times match published ones, with daylight saving and other schools", () => {
  // Reference: aladhan.com for Cairo (Egyptian method) and London (MWL, Hanafi Asr).
  const near = (got, want) => Object.values(got).forEach((v, i) => assert.ok(Math.abs(v - E.toMin(want[i])) <= 2, Object.keys(got)[i] + " " + E.fmtTime(v)));
  near(P.calculate("2027-01-01", CAIRO, 120), ["05:18", "11:58", "14:47", "17:06", "18:29"]);
  near(P.calculate("2027-06-21", CAIRO, 180), ["04:08", "12:57", "16:32", "19:59", "21:33"]);
  near(P.calculate("2027-12-21", CAIRO, 120), ["05:14", "11:53", "14:41", "16:59", "18:22"]);
  near(P.calculate("2027-06-21", { lat: 51.5074, lng: -0.1278, method: "mwl", asr: "hanafi" }, 60), ["02:31", "13:02", "18:40", "21:21", "23:27"]);
  near(P.calculate("2027-12-21", { lat: 51.5074, lng: -0.1278, method: "mwl", asr: "hanafi" }, 0), ["05:59", "11:58", "14:07", "15:53", "17:51"]);
});

test("every weekday has five prayers, and Friday has Jumu'ah instead of Dhuhr", () => {
  assert.deepEqual(P.forDate("2027-01-07", praying()).map((p) => p.key), ["fajr", "dhuhr", "asr", "maghrib", "isha"]);
  assert.deepEqual(P.forDate("2027-01-08", praying()).map((p) => p.key), ["fajr", "jumuah", "asr", "maghrib", "isha"]);
});

test("nothing is ever planned during a prayer, all year round", () => {
  const r = rules({ prayer: praying(), week: everyDay("04:00", "03:00", 900), maxChunk: 120 });
  const out = slots(E.generateSchedule(r, [task("a", 300000)], []).days);
  assert.ok(new Set(out.map((s) => s.date)).size > 330);
  assert.equal(inPrayer(r, out).length, 0);
});

test("a pinned session gives way to prayer, an event does not, and no work is lost", () => {
  const r = rules({ prayer: praying(), week: everyDay("09:00", "22:00", 600) });
  const pin = (id, itemId, at, dur) => ({ id, itemId, track: "A", title: id, note: "", at, dur, credit: itemId ? dur : 0, done: false, pinned: true, comment: "", mt: 0 });
  const day = { date: MON, slots: [pin("s", "a", 14 * 60 + 50, 60), pin("e", "", 17 * 60, 60)] };
  const out = slots(E.generateSchedule(r, [task("a", 200)], [day], { today: MON, nowMin: 0 }).days);
  const asr = P.forDate(MON, r.prayer).find((p) => p.key === "asr");
  assert.equal(out.find((s) => s.id === "s").at, asr.end);
  assert.equal(out.find((s) => s.id === "e").at, 17 * 60);
  assert.equal(inPrayer(r, out.filter((s) => s.itemId)).length, 0);
  assert.equal(out.reduce((a, s) => a + s.credit, 0), 200);
});

test("changing a prayer time or its length moves the plan with it", () => {
  const r = rules({ prayer: praying(), week: everyDay("14:00", "20:00", 300) });
  const before = JSON.stringify(E.generateSchedule(r, [task("a", 600)], []).days);
  r.prayer.times.asr = { shift: 20, before: 10, dur: 90 };
  const after = E.generateSchedule(r, [task("a", 600)], []).days;
  assert.notEqual(JSON.stringify(after), before);
  assert.equal(inPrayer(r, slots(after)).length, 0);
});

test("older plans: fixed prayer blocks become calculated times and the schedule is marked for an update", () => {
  const old = stateWith({ version: 4 });
  delete old.rules.prayer;
  old.rules.auto = false;
  old.rules.blocks = [{ id: "1", name: "Asr", start: "14:50", dur: 30, days: [] }, { id: "2", name: "Gym", start: "18:00", dur: 60, days: [] }];
  const s = S.normalize(old, MON);
  assert.deepEqual([s.version, s.rules.blocks.map((b) => b.name), s.rules.prayer.on, s.rules.prayer.times.asr.dur, s.rules.auto, s.dirty], [6, ["Gym"], true, 30, true, true]);
  const bad = S.normalize({ ...stateWith({}), rules: { ...rules(), prayer: { lat: "x", method: "nope", times: { fajr: { dur: 0, shift: 999 } } } } }, MON).rules.prayer;
  assert.deepEqual([bad.on, bad.lat, bad.times.fajr.dur, bad.times.fajr.shift], [true, P.defaults().lat, 5, 120]);
});

const placed = (id, itemId, at, dur, over) => ({ id, itemId, track: "A", title: id, note: "", at, dur, credit: dur, done: false, pinned: true, comment: "", mt: 0, ...over });
test("moving the first session later moves the work after it too", () => {
  const r = rules({ week: everyDay("10:30", "17:30", 210), maxChunk: 90 }), q = [task("video", 134), task("practice", 60), task("next", 300)];
  const day = { date: MON, slots: [placed("m", "video", 13 * 60, 86, { lead: true })] };
  const out = slots(E.generateSchedule(r, q, [day], { today: MON, nowMin: 0 }).days);
  assert.equal(out[0].id, "m"); // the morning stays free
  assert.deepEqual([...new Set(out.map((s) => s.itemId))], ["video", "practice", "next"]);
  assert.equal(out.reduce((a, s) => a + s.credit, 0), 494);
});

test("work before a moved session stays before it, and the wait lasts one day at most", () => {
  const r = rules({ week: everyDay("10:00", "18:00", 300) }), q = [task("a", 60), task("b", 60), task("c", 60)];
  const at = (date, over) => slots(E.generateSchedule(r, q, [{ date, slots: [placed("m", "b", 15 * 60, 60, over)] }], { today: MON, nowMin: 0 }).days);
  assert.deepEqual(at(MON, { lead: true }).map((s) => s.itemId), ["a", "b", "c"]);
  const later = at("2027-01-08");
  assert.deepEqual(later.map((s) => [s.itemId, s.date]), [["a", MON], ["c", MON], ["b", "2027-01-08"]]);
  const shared = { ...r, mode: "balanced" }, other = [task("a", 60), task("z", 60, { track: "Z" })];
  const mix = slots(E.generateSchedule(shared, other, [{ date: MON, slots: [placed("m", "a", 15 * 60, 60, { lead: true })] }], { today: MON, nowMin: 0 }).days);
  assert.deepEqual(mix.map((s) => s.itemId), ["z", "a"]); // other categories may use the gap
});

test("moving a middle session later: earlier parts stay before it, later parts wait, also once one is finished", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600), maxChunk: 60 }), q = [task("v", 180), task("p", 60)];
  const moved = placed("m", "v", 15 * 60, 60, { lead: true, before: 60 });
  const plan = (old, nowMin) => slots(E.generateSchedule(r, q, [{ date: MON, slots: old }], { today: MON, nowMin }).days);
  const a = plan([moved], 0);
  assert.deepEqual(a.map((s) => s.itemId), ["v", "v", "v", "p"]);
  assert.equal(a.findIndex((s) => s.id === "m"), 1);
  const b = plan([{ ...a[0], done: true }, moved], 11 * 60);
  assert.equal(b.findIndex((s) => s.id === "m"), 1);
  assert.equal(b.reduce((n, s) => n + s.credit, 0), 240);
});

test("extra work added later in the day does not hold up everything else", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600) }), q = [task("a", 60), task("b", 60)];
  const out = slots(E.generateSchedule(r, q, [{ date: MON, slots: [placed("m", "a", 17 * 60, 60)] }], { today: MON, nowMin: 0 }).days);
  assert.deepEqual(out.map((s) => [s.itemId, s.at]), [["b", 540], ["a", 1020]]);
});

test("the session in progress stays when something else changes, unless an event takes its time", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600), maxChunk: 60 }), q = [task("a", 120)], at = { today: MON, nowMin: 570 };
  const first = E.generateSchedule(r, q, [], { today: MON, nowMin: 0 }).days;
  assert.deepEqual(slots(E.generateSchedule(r, q.concat(task("b", 60)), first, at).days).map((s) => [s.itemId, s.at]), [["a", 540], ["a", 610], ["b", 680]]);
  const event = placed("e", "", 570, 60, { credit: 0 });
  const busy = slots(E.generateSchedule(r, q, [{ date: MON, slots: [...first[0].slots, event] }], at).days);
  assert.ok(busy.every((s) => s.id === "e" || s.at >= 630));
  assert.equal(busy.reduce((n, s) => n + s.credit, 0), 120);
  assert.equal(slots(E.generateSchedule(r, [], first, at).days).length, 0); // its task was deleted
});

test("last night's hours still count after midnight", () => {
  const r = rules({ week: everyDay("22:00", "02:00", 240) }), next = "2027-01-05";
  const out = slots(E.generateSchedule(r, [task("a", 60)], [], { today: next, nowMin: 20 }).days);
  assert.deepEqual(out.map((s) => [s.date, s.at]), [[MON, 1460]]);
});

test("a moved session that is missed is reported, gives way to events and goes with its task", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600) }), q = [task("a", 60)], pin = placed("m", "a", 600, 60);
  assert.equal(E.missedSlots([{ date: MON, slots: [pin, placed("e", "", 600, 60)] }], MON, 700).length, 1);
  const plan = (queue, list) => slots(E.generateSchedule(r, queue, [{ date: MON, slots: list }], { today: MON, nowMin: 0 }).days);
  assert.equal(plan([], [pin]).length, 0);
  const out = plan(q, [pin, placed("e", "", 630, 60, { credit: 0 })]);
  assert.deepEqual(out.map((s) => [s.itemId, s.at]), [["a", 540], ["", 630]]);
});

const routine = (over) => S.newRoutine({ title: "r", from: "2026-01-01", ...over });
const tick = (v = 1, t = -1, mt = 1) => ({ v, t, mt });

test("routines fall on the right days", () => {
  const on = (over, days, r = rules()) => days.filter((d) => R.due(routine(over), d, r));
  assert.deepEqual(on({ days: [1, 5] }, ["2027-01-04", "2027-01-05", "2027-01-08"]), ["2027-01-04", "2027-01-08"]);
  assert.deepEqual(on({ repeat: "month", monthDay: 31 }, ["2027-02-27", "2027-02-28", "2027-01-30", "2027-01-31"]), ["2027-02-28", "2027-01-31"]);
  assert.deepEqual(on({ repeat: "year", from: "2024-02-29" }, ["2027-02-28", "2028-02-28", "2028-02-29"]), ["2027-02-28", "2028-02-29"]);
  assert.deepEqual(on({ from: "2027-01-05", until: "2027-01-06" }, ["2027-01-04", "2027-01-05", "2027-01-07"]), ["2027-01-05"]);
  const twice = routine({ repeat: "times", count: 2, log: { "2027-01-03": tick(), "2027-01-04": tick() } });
  assert.equal(R.due(twice, "2027-01-05", rules()), false); // two done this week
  assert.equal(R.due(twice, "2027-01-10", rules()), true); // a new week
});

test("a missed monthly or weekly routine stays on the list until it is done or skipped", () => {
  const bill = routine({ repeat: "month", monthDay: 1 }), r = rules({ routines: [bill] });
  assert.deepEqual(R.agenda("2027-01-04", r, "2027-01-04").map((x) => [x.date, x.late]), [["2027-01-01", true]]);
  bill.log["2027-01-01"] = tick(-1);
  assert.equal(R.agenda("2027-01-04", r, "2027-01-04").length, 0);
  assert.equal(R.overdue(routine({}), "2027-01-04", r), ""); // daily ones do not pile up
});

test("routines follow prayers, queue up behind each other, and work is planned around them", () => {
  const a = routine({ title: "a", when: "fajr", dur: 20 }), b = routine({ title: "b", when: "fajr", dur: 10 }), g = routine({ title: "gym", when: "time", start: "10:00", dur: 60 });
  const r = rules({ prayer: P.defaults(), routines: [a, b, g], week: everyDay("09:00", "17:00", 300) });
  for (const d of ["2027-01-04", "2027-07-01"]) {
    const fajr = P.forDate(d, r.prayer).find((p) => p.key === "fajr"), t = R.timed(d, r);
    assert.deepEqual(t.slice(0, 2).map((x) => x.start), [fajr.end, fajr.end + 20]);
  }
  const isha = P.forDate("2027-01-05", P.defaults()).find((p) => p.key === "isha");
  const evening = (dur) => R.timed("2027-01-05", rules({ prayer: P.defaults(), routines: [routine({ when: "time", start: E.fmtTime(isha.start - 30), dur })] }))[0].start;
  assert.deepEqual([evening(30), evening(60), evening(480)], [isha.start - 30, isha.end, isha.start - 30]); // sleep may run over a prayer, the gym may not
  const friday = R.timed("2027-01-08", rules({ prayer: P.defaults(), routines: [routine({ when: "dhuhr" })] }))[0];
  assert.equal(friday.start, P.forDate("2027-01-08", P.defaults()).find((p) => p.key === "jumuah").end);
  const free = (x) => slots(E.generateSchedule(x, [task("w", 200)], []).days).every((s) => s.at + s.dur <= 600 || s.at >= 660);
  assert.ok(free(r));
  g.log[MON] = tick(-1);
  assert.equal(free(r), false); // skipped: its time is used
});

test("a routine that crosses midnight keeps the next morning free", () => {
  const r = rules({ routines: [routine({ when: "time", start: "23:00", dur: 480 })], week: everyDay("05:00", "12:00", 60) });
  assert.equal(slots(E.generateSchedule(r, [task("w", 60)], []).days)[0].at, 420);
});

test("routine statistics ignore skipped days and today until it is over", () => {
  const log = { "2027-01-03": tick(), "2027-01-02": tick(-1), "2027-01-01": tick(), "2026-12-30": tick() };
  assert.deepEqual(R.stats(routine({ from: "2026-12-29", log }), MON, rules(), 30), { done: 3, total: 5, streak: 2 });
});

test("quick add understands routines", () => {
  const p = (t) => { const x = R.parse(t, MON); return x && [x.rest, x.routine]; };
  assert.deepEqual(p("Gym 1h every sun, tue at 18:00"), ["Gym 1h", { repeat: "days", days: [0, 2], when: "time", start: "18:00" }]);
  assert.deepEqual(p("Quran 20m daily after fajr"), ["Quran 20m", { repeat: "days", days: [], when: "fajr" }]);
  assert.deepEqual(p("Pay rent every month on 1st"), ["Pay rent", { repeat: "month", monthDay: 1, when: "any" }]);
  assert.deepEqual(p("Run 3x a week"), ["Run", { repeat: "times", count: 3, when: "any" }]);
  assert.deepEqual(p("Clean every week"), ["Clean", { repeat: "days", days: [1], when: "any" }]);
  for (const t of ["Read every chapter 2h", "Write report 1h due:thursday"]) assert.equal(p(t), null, t);
});

test("version 5 plans gain routines without losing anything, and bad routines are repaired", () => {
  const old = { ...S.emptyState(MON), version: 5, queue: [S.newTask({ title: "x", min1x: 60 })] };
  delete old.history; delete old.rules.routines; delete old.rules.learn;
  const n = S.normalize(old, MON);
  assert.deepEqual([n.version, n.queue.length, n.rules.routines, n.rules.learn, n.history], [6, 1, [], true, {}]);
  n.rules.routines = [{ id: "a", repeat: "junk", dur: "x", when: "noon", log: { bad: 1, [MON]: { v: 5 } } }, { id: "a" }];
  const f = S.normalize(n, MON).rules.routines;
  assert.deepEqual([f[0].repeat, f[0].dur, f[0].when, f[0].log[MON].v], ["days", 30, "any", 1]);
  assert.notEqual(f[0].id, f[1].id);
});

test("merge: routines ticked on two devices are both kept", () => {
  const base = stateWith({ rev: 1, updatedAt: 1 });
  base.rules.routines = [routine({ id: "a" }), routine({ id: "b" })];
  const pc = S.clone(base), phone = S.clone(base);
  Object.assign(pc, { rev: 2, updatedAt: 20 }); pc.rules.routines[0].log[MON] = tick(1, 500, 20);
  Object.assign(phone, { rev: 2, updatedAt: 30 }); phone.rules.routines[1].log[MON] = tick(1, 600, 30);
  const m = S.merge(pc, phone, 40);
  assert.deepEqual(m.state.rules.routines.map((r) => r.log[MON].v), [1, 1]);
  assert.equal(m.push, true);
});

const finished = (n, over) => Array.from({ length: n }, (_, i) => ({ date: E.addDays("2026-12-01", i), slots: [{ id: "d" + i, itemId: "x", track: "A", title: "x", note: "", at: 600, dur: 72, est: 60, credit: 60, done: true, pinned: false, comment: "", mt: 0, ...over }] }));

test("adapt: sessions get the time they really take, and it settles instead of swinging", () => {
  const s = stateWith({ schedule: finished(4) });
  assert.deepEqual(A.pace(s), {}); // too little to go on
  s.schedule = finished(6);
  assert.deepEqual(A.pace(s), { A: 1.2 });
  s.rules = rules({ week: everyDay("09:00", "17:00", 300) });
  s.queue = [task("new", 60)];
  const out = slots(E.generateSchedule(A.rules(s), s.queue, [], {}).days)[0];
  assert.deepEqual([out.dur, out.credit], [72, 60]); // planned at the learned pace, so finishing on time keeps it at 1.2
  s.rules.learn = false;
  assert.equal(slots(E.generateSchedule(A.rules(s), s.queue, [], {}).days)[0].dur, 60);
});

test("adapt: weekdays that never work out get lighter and recover", () => {
  const h = (list) => Object.fromEntries(list.map((r, i) => [E.addDays(MON, 7 * i), { planned: 100, done: r * 100, closed: true }]));
  const mon = (list) => A.load(stateWith({ history: h(list) }))[1];
  assert.equal(mon([0.2]), 1);
  assert.equal(mon([0.2, 0.3]), 0.8);
  assert.equal(mon([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 0.4);
  assert.equal(mon([0.2, 0.3, 1, 1]), 1);
  assert.equal(mon([0.2, 0.7, 0.2]), 1); // not twice in a row
  assert.equal(E.dayPlan(MON, { ...rules({ week: everyDay("09:00", "17:00", 100) }), load: [1, 0.8, 1, 1, 1, 1, 1] }).budget, 80);
});

test("adapt: a finished day is recorded once and its open work moves on, but last night waits for its hours", () => {
  const slot = (id, over) => ({ ...finished(1)[0].slots[0], id, itemId: id, dur: 60, done: false, ...over });
  const s = stateWith({ schedule: [{ date: MON, slots: [slot("a", { done: true }), slot("b", { pinned: true }), slot("e", { itemId: "", pinned: true })] }] });
  s.rules = rules({ week: everyDay("22:00", "02:00", 120) });
  assert.equal(A.openDay(s, MON), true);
  assert.equal(A.openDay(s, MON), false);
  assert.deepEqual(A.closeDays(s, "2027-01-05", 60), { changed: false, missed: [] });
  const r = A.closeDays(s, "2027-01-05", 180);
  assert.deepEqual(r.missed.map((x) => [x.id, x.date, x.pinned]), [["b", MON, false]]);
  assert.deepEqual(s.history[MON], { planned: 120, done: 60, closed: true });
});

test("merge: a session ticked offline stays on the day it was done, even if the other device moved it on", () => {
  const TUE = "2027-01-05", base = stateWith({ rev: 1, updatedAt: 1, queue: [task("a", 300)] });
  base.rules = rules({ week: everyDay("09:00", "17:00", 120) });
  const lay = (s, today, nowMin) => { s.schedule = E.generateSchedule(A.rules(s), s.queue, s.schedule, { today, nowMin }).days; };
  lay(base, MON, 0);
  const phone = S.clone(base), pc = S.clone(base);
  Object.assign(phone.schedule[0].slots[0], { done: true, est: 60, mt: 100 });
  Object.assign(phone, { rev: 2, updatedAt: 100 });
  A.closeDays(pc, TUE, 480); lay(pc, TUE, 480);
  Object.assign(pc, { rev: 2, updatedAt: 200 });
  for (const m of [S.merge(phone, pc, 300), S.merge(pc, phone, 300)]) {
    assert.equal(m.state.dirty, true);
    lay(m.state, TUE, 480);
    const all = m.state.schedule.flatMap((d) => d.slots.map((s) => ({ ...s, date: d.date })));
    assert.deepEqual(all.filter((s) => s.done).map((s) => [s.date, s.at]), [[MON, 540]]);
    assert.equal(all.reduce((n, s) => n + s.credit, 0), 300);
    assert.equal(all.find((s) => !s.done).at, 540); // Tuesday starts with open work
    assert.equal(new Set(all.map((s) => s.id)).size, all.length);
    assert.equal(m.state.history[MON].done, phone.schedule[0].slots[0].dur);
  }
});

test("adapt: suggestions appear only with enough evidence, and can be silenced", () => {
  const log = (n, t, v = 1) => Object.fromEntries(Array.from({ length: n }, (_, i) => [E.addDays(MON, -1 - i), tick(v, t)]));
  const s = stateWith({});
  s.rules.routines = [routine({ id: "g", title: "Gym", when: "time", start: "18:00", dur: 60, log: log(7, 1210) })];
  const [move] = A.suggest(s, MON);
  assert.equal(move.key, "time:g");
  move.apply(s);
  assert.equal(s.rules.routines[0].start, "19:10");
  assert.equal(A.suggest(s, MON).length, 0);
  s.rules.routines = [routine({ id: "h", from: "2026-12-20", when: "time", dur: 60 })];
  const [hard] = A.suggest(s, MON);
  hard.apply(s);
  assert.equal(s.rules.routines[0].dur, 30);
  s.rules.hushed["hard:h"] = "2027-02-01";
  assert.equal(A.suggest(s, MON).length, 0);
});

test("adapt: something added again and again becomes a routine", () => {
  const event = (i, gap) => ({ date: E.addDays(MON, -gap * i), slots: [{ ...finished(1)[0].slots[0], id: "e" + i, itemId: "", track: "Event", title: "Football", at: 1200, dur: 90, done: false, pinned: true }] });
  const make = (gap, n) => stateWith({ schedule: Array.from({ length: n }, (_, i) => event(i, gap)).reverse() });
  assert.equal(A.suggest(make(7, 2), MON).length, 0);
  const s = make(7, 3), [again] = A.suggest(s, MON);
  again.apply(s);
  const r = s.rules.routines[0];
  assert.deepEqual([r.title, r.repeat, r.days, r.when, r.start, r.dur], ["Football", "days", [1], "time", "20:00", 90]);
  assert.equal(A.suggest(s, MON).filter((x) => x.key.startsWith("again")).length, 0);
});

test("adapt: late work can be rescued with extra time or by going first, and only if that really helps", () => {
  const s = stateWith({ queue: [S.newTask({ id: "a", title: "a", min1x: 300, priority: "high" }), S.newTask({ id: "b", title: "b", min1x: 120, due: "2027-01-06" })] });
  s.rules = rules({ week: everyDay("09:00", "17:00", 120) });
  const target = { id: "b", due: "2027-01-06" }, opts = { today: MON, nowMin: 0 };
  const fix = A.rescue(s, target, "time", opts);
  assert.deepEqual(fix, { first: false, mins: 30 });
  A.applyRescue(s, target, fix);
  assert.deepEqual(s.rules.boost, { until: "2027-01-06", mins: 30 });
  assert.equal(A.rescue({ ...s, queue: [{ ...s.queue[0], min1x: 5000 }, s.queue[1]] }, target, "time", opts), null);
});

test("ics includes routines that have a time", () => {
  const s = stateWith({});
  s.rules = rules({ routines: [routine({ title: "Gym", when: "time", days: [1] }), routine({ title: "Water" })] });
  const ics = S.toICS(s, new Date(2027, 0, 4));
  assert.equal(ics.match(/SUMMARY:Gym/g).length, 9);
  assert.doesNotMatch(ics, /Water/);
});

test("normalize repairs bad data and rejects foreign files", () => {
  assert.throws(() => S.normalize({ hello: 1 }, MON));
  assert.throws(() => S.normalize({ version: 99, schedule: [] }, MON));
  const n = S.normalize({ version: 2, rules: { speed: "x", week: [null], startDate: "2027-99-99" }, queue: [{ id: 1, min1x: "1h" }, { id: 1 }, null], schedule: [{ date: "bad" }] }, MON);
  assert.equal(n.rules.speed, 1);
  assert.equal(n.rules.startDate, MON);
  assert.equal(n.queue.length, 2);
  assert.notEqual(n.queue[0].id, n.queue[1].id);
  assert.deepEqual(S.normalize(S.clone(n), MON), n);
});

test("v1 plans migrate with progress, rules and manual sprints", () => {
  const v1 = {
    rev: 7, updatedAt: 70, notes: "n",
    rules: { startDate: "2026-12-25", vacEnd: "2027-01-03", weeklyOffDays: [5, 6], vacStart: "09:00", friStart: "13:00", workStart: "20:00", prayerBuffer: 45, speed: 1.25, vacBudget: 180, workBudget: 60, scheduleMode: "parallel", prayers: [{ name: "Asr", time: "14:50" }] },
    queue: [{ id: "x", track: "Rust", title: "X", min1x: 134 }],
    schedule: [{ id: "d1", date: "2026-12-28", slots: [
      { id: "2026-12-28-0", start: "23:30", end: "00:30", dur: 60, title: "X (Pt 1)", track: "Rust", done: true },
      { id: "d1-1766700000000", start: "00:40", end: "01:10", dur: 30, title: "Custom Sprint", track: "Custom" }] }]
  };
  const n = S.normalize(v1, MON);
  const [a, b] = n.schedule[0].slots;
  assert.deepEqual([a.itemId, a.done, a.credit, b.at, b.pinned], ["x", true, 75, 1480, true]);
  assert.equal(E.dayPlan("2027-01-01", n.rules).start, 780);
  assert.equal(E.dayPlan("2026-12-28", n.rules).start, 540);
  assert.equal(E.dayPlan("2027-01-04", n.rules).start, 1200);
  assert.deepEqual([n.rules.blocks.length, n.rules.prayer.times.asr.dur], [0, 45]);
  assert.deepEqual(S.normalize(v1, MON).schedule, n.schedule);
});

test("version 2 plans migrate and keep their settings", () => {
  const n = S.normalize({ version: 2, planId: "k", rev: 4, rules: { name: "Mine" }, queue: [{ id: "a", title: "A", min1x: 60 }], schedule: [] }, MON);
  assert.deepEqual([n.version, n.planId, n.rev, n.rules.name, n.rules.auto, n.queue[0].kind, n.queue[0].from], [6, "k", 4, "Mine", true, "task", ""]);
});

const ctx = (over) => ({ rules: S.defaultRules(MON), today: MON, ...over });
test("quick add", () => {
  const q = S.parseQuickAdd("Write report 1h 30m #work !high due:2027-01-15 from:tomorrow https://x.io/a", ctx());
  assert.deepEqual([q.title, q.min1x, q.track, q.priority, q.due, q.from, q.link], ["Write report", 90, "work", "high", "2027-01-15", "2027-01-05", "https://x.io/a"]);
  assert.equal(S.parseQuickAdd("Read chapter 5", ctx()).title, "Read chapter 5");
  assert.equal(S.parseQuickAdd("Call mum due:thu", ctx()).due, "2027-01-07");
  const b = S.parseQuickAdd("Clean Code 464 pages", ctx());
  assert.deepEqual([b.title, b.min1x, b.kind], ["Clean Code", 928, "book"]);
  assert.equal(S.parseQuickAdd("  #x ", ctx()), null);
  assert.equal(S.newTask({ title: "x", link: "javascript:alert(1)" }).link, "");
});

test("stories: steps inherit dates and priority, and progress adds up", () => {
  const st = stateWith({ rules: rules(), stories: [{ id: "y", title: "Big", track: "A", note: "", priority: "high", due: "2027-02-01", from: "2027-01-06" }] });
  st.queue = [task("solo", 60), task("s1", 60, { storyId: "y" }), task("s2", 600, { storyId: "y", due: "2027-01-07" })];
  const plan = S.planQueue(st);
  assert.equal(plan[0], st.queue[0]);
  assert.deepEqual(plan.slice(1).map((q) => [q.due, q.from, q.priority]), [["2027-02-01", "2027-01-06", "high"], ["2027-01-07", "2027-01-06", "high"]]);
  st.schedule = E.generateSchedule(st.rules, plan, []).days;
  st.schedule.forEach((d) => d.slots.forEach((s) => { if (s.itemId === "s1") s.done = true; }));
  const p = S.storyProgress(st, "y");
  assert.deepEqual([p.steps, p.stepsDone, p.mins, p.minsDone], [2, 1, 660, 60]);
  assert.ok(p.finish >= "2027-01-06");
  const n = S.normalize(S.clone(st), MON);
  assert.deepEqual([n.stories.length, n.queue[1].storyId], [1, "y"]);
  st.stories = [];
  assert.equal(S.normalize(S.clone(st), MON).queue[1].storyId, ""); // no dangling link
});

test("splitEvenly adds up exactly", () => {
  const parsed = S.splitEvenly(2401, 7).map((l) => S.parseQuickAdd(l, ctx()));
  assert.equal(parsed.length, 7);
  assert.equal(parsed.reduce((a, t) => a + t.min1x, 0), 2401);
  assert.equal(S.splitEvenly(20, 50).length, 4);
});

test("import: pasted list", () => {
  const out = I.textToTasks("Networking:\n- Lesson 1 (12:34)\n* [ ] Lesson 2 1:02:03\n# Books\nSICP 100 pages\nNo length", S.defaultRules(MON), MON);
  assert.deepEqual(out.map((t) => [t.track, t.title, t.min1x, t.kind, t.guessed]), [
    ["Networking", "Lesson 1", 13, "video", false], ["Networking", "Lesson 2", 62, "video", false],
    ["Books", "SICP", 200, "book", false], ["Books", "No length", 30, "task", true]]);
});

test("import: csv", () => {
  const out = I.textToTasks('Title,Category,Length,Due,Type\n"One, two",Work,1h 30m,2027-02-01,video\n,x,1h,,\nThree,,,,', S.defaultRules(MON), MON);
  assert.deepEqual(out.map((t) => [t.title, t.track, t.min1x, t.due, t.kind, t.guessed]), [
    ["One, two", "Work", 90, "2027-02-01", "video", false], ["Three", "Imported", 30, "", "task", true]]);
});

test("import: files by file or by folder", () => {
  const files = [["C/1 Intro/a_b.mp4", "video", 10.4], ["C/1 Intro/c.mp4", "video", 20], ["C/2/d.pdf", "book", 0]].map(([path, kind, mins]) => ({ path, kind, mins }));
  const r = S.defaultRules(MON);
  assert.deepEqual(I.filesToTasks(files, "file", r).map((t) => [t.track, t.title, t.min1x, t.guessed]), [
    ["C", "1 Intro / a b", 10, false], ["C", "1 Intro / c", 20, false], ["C", "2 / d", 30, true]]);
  assert.deepEqual(I.filesToTasks(files, "folder", r).map((t) => [t.title, t.min1x, t.note]), [["1 Intro", 30, "2 files"], ["2", 30, "1 file"]]);
  assert.equal(I.countPdfPages("<< /Type /Pages /Kids [1 0 R] /Count 12 >> << /Type /Page >>"), 12);
  assert.equal(I.kindOf("x/y.MKV"), "video");
});

test("ics escapes text, folds lines and rolls over midnight", () => {
  const st = stateWith({});
  st.schedule = [{ date: "2026-12-31", slots: [{ id: "a", track: "T", title: "One, two; " + "é".repeat(80), note: "l1\nl2", comment: "", at: 1430, dur: 30, done: false }] }];
  const ics = S.toICS(st, new Date(0));
  assert.match(ics, /DTSTART:20261231T235000\r\nDTEND:20270101T002000/);
  assert.match(ics, /SUMMARY:One\\, two\\;/);
  assert.match(ics, /l1\\nl2/);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
});
