const test = require("node:test");
const assert = require("node:assert/strict");
global.window = {};
process.env.TZ = "Africa/Cairo"; // prayer times follow the device's time zone
require("../frontend/prayer.js");
require("../frontend/days.js");
require("../frontend/sky.js");
require("../frontend/routines.js");
require("../frontend/scheduler.js");
require("../frontend/store.js");
require("../frontend/shared.js");
require("../frontend/adapt.js");
require("../frontend/importer.js");
require("../frontend/library.js");
require("../frontend/autosave.js");
const D = window.PlannerDays, E = window.PlannerEngine, S = window.PlannerStore, I = window.PlannerImporter, L = window.PlannerLibrary, P = window.PlannerPrayer, R = window.PlannerRoutines, A = window.PlannerAdapt, C = window.PlannerShared;

const MON = "2027-01-04";
const rules = (over) => ({ ...S.defaultRules(MON), blocks: [], periods: [], prayer: { ...P.defaults(), on: false }, maxChunk: 0, ...over });
const everyDay = (start, end, budget) => Array.from({ length: 7 }, () => ({ on: true, start, end, budget }));
const task = (id, min1x, over) => ({ id, track: "A", title: id, min1x, note: "", priority: "normal", due: "", ...over });
const slots = (days) => days.flatMap((d) => d.slots.map((s) => ({ ...s, date: d.date })));
const total = (list) => list.reduce((a, s) => a + s.dur, 0);
const stateWith = (over) => ({ ...S.emptyState(MON), planId: "p", ...over });
/** Changes a plan the way the app does: what the user touched is marked with the time. */
const edited = (state, now, fn) => { const seen = C.look(state); fn(state); C.note(seen, state, now); return state; };

test("parseDuration", () => {
  const cases = { "45": 45, "45m": 45, "2h": 120, "1.5h": 90, "1h 30m": 90, "1h30": 90, "1:30": 90, "2:14:19": 134, "90 min": 90, "2 hours": 120 };
  for (const [k, v] of Object.entries(cases)) assert.equal(E.parseDuration(k), v, k);
  assert.equal(E.parseDuration("junk", 77), 77);
});

test("days off are skipped, and one-day changes win over periods and the usual week", () => {
  const r = rules({ days: { [MON]: { on: false, start: "09:00", end: "17:00", budget: 60 } } });
  assert.equal(E.generateSchedule(r, [task("a", 60)], []).days[0].date, "2027-01-05");
  const leave = { id: "l", kind: "leave", name: "Annual leave", from: MON, to: "2027-01-14", hours: "own", week: everyDay("10:00", "20:00", 200), days: 0, first: {} };
  const trip = { ...leave, id: "t", kind: "event", name: "Trip", from: "2027-01-06", to: "2027-01-07", hours: "off" };
  const s = rules({ periods: [leave, trip], days: { "2027-01-07": { on: true, start: "20:00", end: "21:00", budget: 60, extra: true } } });
  const see = (iso) => { const p = E.dayPlan(iso, s); return [p.on, p.start, p.budget, p.label, p.special]; };
  assert.deepEqual(see(MON), [true, 600, 200, "Annual leave", true]);
  assert.deepEqual(see("2027-01-06").filter((x, i) => i !== 1 && i !== 2), [false, "Trip", true]); // the shorter of two periods counts
  assert.deepEqual(see("2027-01-07"), [true, 1200, 60, "Extra time", true]);
  assert.deepEqual(see("2027-01-17"), [true, 540, 360, "", false]);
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
  // 45 minutes are free before the dentist, but an hour stays in one piece when it can start right after.
  assert.deepEqual(out.map((s) => [s.title, s.at]), [["Dentist", 600], ["a", 670], ["b", 740]]);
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
  edited(base, 5, (s) => Object.assign(s.schedule[0].slots[0], { done: true, mt: 5 }));
  const a = S.clone(base), b = S.clone(base);
  edited(a, 20, (s) => Object.assign(s.schedule[0].slots[0], { done: false, mt: 20 })); a.rev = 2; a.updatedAt = 20;
  edited(b, 21, (s) => Object.assign(s.schedule[0].slots[1], { done: true, mt: 21 })); b.rev = 2; b.updatedAt = 21;
  const m = S.merge(a, b, 30);
  assert.deepEqual(m.state.schedule[0].slots.map((s) => s.done), [false, true]);
  assert.ok(m.push && m.changed);
  const back = S.merge(b, m.state, 31);
  assert.deepEqual(back.state, m.state);
  assert.equal(back.push, false);
});

test("merge: two devices that tick in the same millisecond keep both ticks", () => {
  const slot = (id, done) => ({ id, itemId: "a", track: "A", title: id, note: "", at: 600, dur: 30, credit: 30, done, pinned: false, comment: "", mt: done ? 9 : 0 });
  const plan = (one, two) => S.normalize({ ...stateWith({ rev: 4, updatedAt: 9, queue: [task("a", 60)], schedule: [{ id: MON, date: MON, slots: [slot("s1", one), slot("s2", two)] }] }), version: 7 }, MON);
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
  assert.equal(out.find((s) => s.id === "s").at, Math.ceil(asr.end / 5) * 5);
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
  assert.deepEqual([s.version, s.rules.blocks.map((b) => b.name), s.rules.prayer.on, s.rules.prayer.times.asr.dur, s.rules.auto, s.dirty], [10, ["Gym"], true, 30, true, true]);
  const bad = S.normalize({ ...stateWith({}), rules: { ...rules(), prayer: { lat: "x", method: "nope", times: { fajr: { dur: 0, shift: 999 } } } } }, MON).rules.prayer;
  assert.deepEqual([bad.on, bad.lat, bad.times.fajr.dur, bad.times.fajr.shift], [true, P.defaults().lat, 5, 120]);
});

const placed = (id, itemId, at, dur, over) => ({ id, itemId, track: "A", title: id, note: "", at, dur, credit: dur, done: false, pinned: true, comment: "", mt: 0, ...over });
/** A plan with the buttons a person has: every change goes through the same functions as in the app. */
const planner = (r, q, nowMin = 0, today = MON) => {
  const p = {
    days: [], opts: { today, nowMin, leaveMissed: true },
    lay() { p.days = E.generateSchedule(r, q, p.days, p.opts).days; return p; },
    list: () => slots(p.days),
    see: () => p.list().map((s) => [s.itemId || s.title, s.date, s.at, s.dur]),
    at: (n) => p.list()[n],
    move(s, to) { const cur = p.list().find((x) => x.id === s.id); const out = E.moveSession(r, q, p.days, s.id, { date: cur.date, at: cur.at, dur: cur.dur, ...to }, p.opts); p.days = out.days; return out; },
    event(at, dur, date = MON) { p.days = JSON.parse(JSON.stringify(p.days)); let d = p.days.find((x) => x.date === date); if (!d) p.days.push(d = { id: date, date, slots: [] }); d.slots.push(placed("ev" + at, "", at, dur, { credit: 0, title: "Event" })); return p.lay(); },
    drop(id) { p.days = p.days.map((d) => ({ ...d, slots: d.slots.filter((s) => s.id !== id) })); return p.lay(); }
  };
  return p.lay();
};
const winter = (over) => rules({ prayer: praying(), week: everyDay("10:45", "22:45", 200), maxChunk: 90, minChunk: 25, ...over }); // five prayers cut the day into pieces

test("moving the first session later moves the work after it too", () => {
  const r = rules({ week: everyDay("10:00", "17:00", 200), maxChunk: 90 }), q = [task("video", 134), task("practice", 60), task("next", 300)], p = planner(r, q);
  p.move(p.at(0), { at: 13 * 60 });
  assert.deepEqual([p.at(0).itemId, p.at(0).at], ["video", 780]); // the morning stays free
  assert.deepEqual([...new Set(p.list().map((s) => s.itemId))], ["video", "practice", "next"]);
  assert.equal(p.list().reduce((a, s) => a + s.credit, 0), 494);
});

test("work before a moved session stays before it, and the wait lasts one day at most", () => {
  const r = rules({ week: everyDay("10:00", "18:00", 300) }), q = [task("a", 60), task("b", 60), task("c", 60)];
  const p = planner(r, q), b = p.at(1);
  p.move(b, { at: 15 * 60 });
  assert.deepEqual(p.list().map((s) => s.itemId), ["a", "b", "c"]);
  p.move(p.at(1), { date: "2027-01-08", at: 15 * 60 });
  assert.deepEqual(p.list().map((s) => [s.itemId, s.date]), [["a", MON], ["c", MON], ["b", "2027-01-08"]]);
  const mix = planner({ ...r, mode: "balanced" }, [task("a", 60), task("z", 60, { track: "Z" })]);
  mix.move(mix.at(0), { at: 15 * 60 });
  assert.deepEqual(mix.list().map((s) => s.itemId), ["z", "a"]); // other categories may use the gap
});

test("moving a middle session later: earlier parts stay before it, later parts wait, also once one is finished", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600), maxChunk: 60 }), q = [task("v", 180), task("p", 60)], p = planner(r, q);
  p.move(p.at(1), { at: 15 * 60 });
  assert.deepEqual(p.list().map((s) => s.itemId), ["v", "v", "v", "p"]);
  assert.equal(p.at(1).at, 900);
  p.days[0].slots[0].done = true;
  p.opts.nowMin = 11 * 60;
  p.lay();
  assert.equal(p.at(1).at, 900);
  assert.ok(p.at(2).at > 900);
  assert.equal(p.list().reduce((n, s) => n + s.credit, 0), 240);
});

test("extra work added later in the day does not hold up everything else", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600) }), q = [task("a", 60), task("b", 60)];
  const out = slots(E.generateSchedule(r, q, [{ date: MON, slots: [placed("m", "a", 17 * 60, 60)] }], { today: MON, nowMin: 0 }).days);
  assert.deepEqual(out.map((s) => [s.itemId, s.at]), [["b", 540], ["a", 1020]]);
});

test("moving a session and putting it back gives exactly the plan from before", () => {
  const q = [task("video", 134), task("practice", 60), task("next", 300), task("last", 75)];
  for (const r of [winter(), winter({ mode: "balanced" }), winter({ breakMin: 0, maxChunk: 0 }), rules({ week: everyDay("21:00", "03:00", 100), maxChunk: 90 })]) {
    const start = planner(r, q), before = start.see();
    for (let i = 0; i < 6; i++) for (const by of [-90, -20, 5, 15, 40, 75, 150, 300]) for (const day of [0, 1, 3]) {
      const p = planner(r, q), s = p.at(i);
      if (s.at + by < 0) continue;
      const moved = p.move(s, { date: E.addDays(s.date, day), at: s.at + by });
      const again = p.list().find((x) => x.id === moved.id);
      if (!again) continue; // no room left on that day at all
      p.move(again, { date: s.date, at: s.at });
      assert.deepEqual(p.see(), before, "session " + i + " by " + by + " min and " + day + " days");
      assert.equal(p.list().filter((x) => x.pinned).length, 0);
    }
  }
});

test("a move counts even when another part of the same task was there, and one that changes nothing leaves no mark", () => {
  const q = [task("video", 134), task("practice", 60), task("next", 300)], p = planner(winter(), q), before = p.see(), [one, two] = [p.at(0), p.at(1)];
  assert.deepEqual([one.itemId, two.itemId], ["video", "video"]);
  p.move(one, { at: two.at }); // the first part goes where the second is: the morning has to stay free
  assert.ok(p.at(0).pinned && p.at(0).at === two.at && p.at(0).dur === one.dur, JSON.stringify(p.see().slice(0, 4)));
  p.move(p.at(0), { at: one.at });
  assert.deepEqual(p.see(), before);
  for (const by of [5, 10]) { // it would run into Dhuhr by a few minutes, so it stays where it was
    p.move(p.at(0), { at: one.at + by });
    if (JSON.stringify(p.see()) === JSON.stringify(before)) assert.equal(p.list().filter((s) => s.pinned).length, 0, "by " + by);
    p.move(p.at(0), { at: one.at, dur: one.dur });
    assert.deepEqual([p.see(), p.list().filter((s) => s.pinned).length], [before, 0], "back from " + by);
  }
});

test("several moved sessions can be put back in any order", () => {
  const q = [task("video", 134), task("practice", 60), task("next", 300)], before = planner(winter(), q).see();
  for (const places of [[765, 1165, 1260], [1165, 1240, 1320], [1300, 765, 940]]) for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const p = planner(winter(), q), home = [0, 1, 2].map((i) => p.at(i)), ids = home.map((s) => s.id);
    places.forEach((at, i) => { ids[i] = p.move({ id: ids[i] }, { at }).id; });
    assert.equal(p.list().filter((s) => s.pinned).length, 3);
    order.forEach((i) => { ids[i] = p.move({ id: ids[i] }, { date: home[i].date, at: home[i].at }).id; });
    assert.deepEqual(p.see(), before, places + " put back in the order " + order);
  }
});

test("random changes taken back step by step always give the plan from before", () => {
  let z = 5;
  const rnd = (n) => { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; return (z >> 8) % n; };
  for (let k = 0; k < 120; k++) {
    const q = Array.from({ length: 2 + rnd(5) }, (_, i) => task("t" + i, 20 + rnd(230)));
    const r = [winter(), winter({ maxChunk: 0 }), rules({ week: everyDay("09:00", "18:00", 240), maxChunk: 90, minChunk: 25 }), winter({ mode: "balanced" })][k % 4];
    const p = planner(r, q), before = p.see(), done = [];
    for (let i = 1 + rnd(2); i; i--) {
      const s = p.at(rnd(Math.min(6, p.list().length)));
      const m = p.move(s, { date: E.addDays(s.date, rnd(3) ? 0 : 1), at: Math.max(0, Math.min(1420, s.at + 5 * (rnd(100) - 40))) });
      if (!p.list().some((x) => x.id === m.id)) break;
      done.unshift({ id: m.id, to: { date: s.date, at: s.at } });
    }
    done.forEach((d) => p.move({ id: d.id }, d.to));
    assert.deepEqual([p.see(), p.list().filter((s) => s.pinned).length], [before, 0], "try " + k + ": " + JSON.stringify([r.mode, q.map((x) => x.min1x), done]));
  }
});

test("work cut off a session the user moved comes back to it, unless the user set its length", () => {
  const q = [task("video", 134), task("practice", 60), task("next", 300)], p = planner(winter(), q), [one, , three] = [p.at(0), p.at(1), p.at(2)], of = (id) => p.list().filter((s) => s.itemId === id);
  const first = p.move(one, { at: 1165 }).id; // everything waits for it, and "practice" no longer fits in the evening
  assert.equal(of("practice").length, 2);
  const piece = p.move(of("practice")[0], { at: 1325 }).id; // the user moves one of its pieces
  p.move({ id: first }, { at: one.at }); // puts the first session back
  const now = p.move({ id: piece }, { at: three.at }); // and the piece to where the whole session was
  assert.deepEqual(of("practice").map((s) => [s.at, s.dur, s.pinned]), [[three.at, 60, false]]);
  assert.ok(now.id);
  // Two halves around a prayer: moving the second one leaves the first where it is
  const two = planner(winter(), [task("a", 100), task("b", 30)]), half = two.list().filter((s) => s.itemId === "a");
  assert.equal(half.length, 2);
  two.move(half[1], { at: 1165 });
  assert.deepEqual(two.list().filter((s) => s.itemId === "a").map((s) => [s.at, s.dur]), [[half[0].at, half[0].dur], [1165, half[1].dur]]);
  const short = planner(winter(), [task("a", 80), task("b", 60)]);
  short.move(short.at(0), { at: 1160, dur: 30 });
  assert.equal(short.list().find((x) => x.pinned).dur, 30); // a length the user chose stays
});

test("a session that joined another part of its task on the way is as long as before when it returns", () => {
  const p = planner(winter(), [task("a", 32), task("b", 53), task("c", 161), task("d", 208)]), before = p.see(), s = p.list().find((x) => x.itemId === "c");
  const id = p.move(s, { at: 935 }).id, moved = () => p.list().find((x) => x.id === id);
  assert.ok(moved().dur > s.dur, "it was joined with the part behind it");
  const saved = S.normalize(JSON.parse(JSON.stringify(stateWith({ queue: [task("c", 161)], schedule: p.days }))));
  assert.equal(slots(saved.schedule).find((x) => x.id === id).wish.home.dur, s.dur); // also after a reload
  p.move({ id }, { at: s.at });
  assert.deepEqual([p.see(), p.list().filter((x) => x.pinned).length], [before, 0]);
  const own = p.move(p.list().find((x) => x.itemId === "c"), { at: 935, dur: 40 }).id; // a length the user chose is kept
  p.move({ id: own }, { at: s.at });
  assert.equal(p.list().find((x) => x.itemId === "c").dur, 40);
});

test("a placed session is as long as before when another change is taken back", () => {
  const cases = [
    [winter({ maxChunk: 0 }), [248, 65, 235, 50], [["t0", 1, 525, 1]], ["t0", 645, 610]],
    [winter(), [218, 214], [["t1", 935, 770, 0]], ["t1", 645, 445, 2]],
    [winter({ mode: "balanced" }), [186, 157, 43], [["t0", 645, 610, 0], ["t0", 695, 725, 0]], ["t0", 800, 975, 1]]
  ];
  for (const [r, mins, first, [id, at, to, days = 0]] of cases) {
    const p = planner(r, mins.map((m, i) => task("t" + i, m))), all = () => p.list().map((s) => [s.itemId, s.date, s.at, s.dur, s.pinned]);
    for (const [who, from, where, later] of first) { // sessions the user has placed, and which stay there
      const s = p.list().find((x) => x.itemId === who && !x.pinned && (from === 1 || x.at === from));
      p.move(s, { date: E.addDays(s.date, later), at: where });
    }
    p.lay();
    const before = all(), s = p.list().find((x) => x.itemId === id && !x.pinned && x.at === at), gone = p.move(s, { date: E.addDays(s.date, days), at: to });
    assert.notDeepEqual(all(), before);
    p.move({ id: gone.id }, { date: s.date, at });
    assert.deepEqual(all(), before);
  }
});

test("a length the user chose stays, also while the plan happens to agree with it", () => {
  const p = planner(rules({ week: everyDay("09:00", "19:00", 300) }), [task("a", 110), task("b", 60)]), first = p.at(0), auto = p.see();
  const short = p.move(first, { dur: 82 }).id, all = () => p.list().map((s) => [s.itemId, s.date, s.at, s.dur, s.pinned]), before = all();
  assert.deepEqual(before.slice(0, 2).map((s) => s.slice(2)), [[540, 82, true], [p.at(1).at, 28, false]]);
  const rest = p.move(p.at(1), { at: 360 }).id; // the other 28 minutes go before it, so the planner would make it 82 by itself
  p.move({ id: rest }, { at: before[1][2] });
  assert.deepEqual(all(), before);
  p.move({ id: short }, { dur: 110 }); // as long as the planner had it: nothing is left of the choice
  assert.deepEqual([p.see(), p.list().filter((s) => s.pinned).length], [auto, 0]);
});

test("an event pushes work aside, and everything returns when the event is removed", () => {
  const q = [task("video", 134), task("practice", 60), task("next", 300)], p = planner(winter(), q), auto = JSON.stringify(p.see());
  p.event(12 * 60 + 50, 60);
  assert.notEqual(JSON.stringify(p.see()), auto);
  assert.ok(p.list().filter((s) => s.itemId).every((s) => s.date !== MON || s.at >= 830 || s.at + s.dur <= 770));
  assert.equal(JSON.stringify(p.drop("ev770").see()), auto);
  // The same for a session the user had moved: it makes room and comes back to where it was put.
  const m = p.move(p.at(1), { at: 19 * 60 + 30 }), own = JSON.stringify(p.see());
  p.event(19 * 60, 120);
  assert.ok(p.list().filter((s) => s.itemId && s.date === MON).every((s) => s.at >= 1260 || s.at + s.dur <= 1140));
  assert.equal(JSON.stringify(p.drop("ev1140").see()), own);
  p.event(11 * 60, 750); // the whole day is taken
  assert.equal(p.list().filter((s) => s.itemId && s.date === MON).length, 0);
  assert.equal(p.list().reduce((n, s) => n + s.credit, 0), 494);
  assert.equal(JSON.stringify(p.drop("ev660").see()), own);
  assert.ok(m.id);
});

test("a longer or shorter session can be set back to its old length", () => {
  const q = [task("video", 134), task("practice", 60), task("next", 300)], p = planner(winter(), q), before = p.see();
  for (const dur of [25, 45, 100, 240]) {
    const s = p.at(1), out = p.move(s, { dur });
    assert.equal(p.list().reduce((n, x) => n + x.credit, 0), 494);
    p.move({ id: out.id }, { dur: s.dur });
    assert.deepEqual(p.see(), before, "length " + dur);
  }
});

test("a moved session never crosses a prayer, and is not cut into scraps", () => {
  const r = winter(), q = [task("a", 75), task("b", 200)], asr = P.forDate(MON, r.prayer).find((x) => x.key === "asr");
  const put = (at) => { const p = planner(r, q); p.move(p.list().find((s) => s.itemId === "a"), { at }); return p.list().filter((s) => s.itemId === "a").map((s) => [s.at, s.dur]); };
  assert.deepEqual(put(asr.start - 75), [[asr.start - 75, 75]]);
  assert.deepEqual(put(asr.start - 65), [[Math.floor((asr.start - 75) / 5) * 5, 75]]); // starts a few minutes earlier instead of leaving 10
  assert.deepEqual(put(asr.start - 40), [[asr.start - 40, 40], [Math.ceil(asr.end / 5) * 5, 35]]); // enough on both sides
  assert.deepEqual(put(asr.start - 10), [[Math.ceil(asr.end / 5) * 5, 75]]);
  assert.deepEqual(put(asr.start + 20), [[Math.ceil(asr.end / 5) * 5, 75]]);
});

test("two moved sessions that meet: the newest keeps its time, the other returns when it can", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600), maxChunk: 60 }), q = [task("a", 60), task("b", 60), task("c", 60)], p = planner(r, q);
  const a = p.move(p.at(0), { at: 900 }).id, c = p.move(p.list().find((s) => s.itemId === "c"), { at: 910 }).id, where = () => p.list().filter((s) => s.pinned).map((s) => [s.itemId, s.at]);
  assert.deepEqual(where(), [["c", 910], ["a", 980]]);
  p.move({ id: c }, { at: 1080 });
  assert.deepEqual(where(), [["a", 900], ["c", 1080]]);
  assert.ok(a);
});

test("sessions stay whole when the day has room for that, and are only split when it helps", () => {
  const see = (r, q) => slots(E.generateSchedule(r, q, []).days).map((s) => [s.itemId, s.at, s.dur]);
  // 09:00-10:00 and 10:40-14:00 are free: 90 minutes wait for the longer stretch, 100 use both
  const r = rules({ week: everyDay("09:00", "14:00", 180), maxChunk: 90, blocks: [{ name: "x", start: "10:00", dur: 40, days: [] }] });
  assert.deepEqual(see(r, [task("a", 75), task("b", 60)]), [["a", 640, 75], ["b", 725, 60]]);
  assert.deepEqual(see(r, [task("a", 150)]), [["a", 540, 60], ["a", 640, 90]]);
  // No waiting for hours just to keep one session whole
  const gaps = [{ name: "x", start: "09:50", dur: 40, days: [] }, { name: "y", start: "11:10", dur: 410, days: [] }];
  assert.deepEqual(see(rules({ week: everyDay("09:00", "20:00", 75), blocks: gaps }), [task("a", 75)]), [["a", 540, 50], ["a", 630, 25]]);
  const all = see(winter(), Array.from({ length: 40 }, (_, i) => task("t" + i, 30 + (i * 37) % 160)));
  assert.ok(all.every(([id, , dur]) => dur >= 25), JSON.stringify(all.filter((x) => x[2] < 25)));
  assert.ok(all.every(([, at]) => at % 5 === 0)); // and they start on 5-minute marks
});

test("what was missed earlier today stays where it was until the user says what to do with it", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600), maxChunk: 60 }), q = [task("a", 60), task("b", 60), task("c", 60)], p = planner(r, q), before = p.see();
  p.opts.nowMin = 11 * 60 + 30; // "a" is over, "b" is running now... and nothing is ticked
  assert.deepEqual(p.lay().see(), before);
  assert.deepEqual(p.event(18 * 60, 30).see().slice(0, 3), before);
  assert.deepEqual(slots(E.generateSchedule(r, q, p.days, { today: MON, nowMin: 690 }).days).filter((s) => s.itemId === "a").map((s) => s.at >= 690), [true]); // Reschedule
});

test("a session moved to a time that is over waits there for a tick, and still knows its place", () => {
  const q = [task("a", 60), task("b", 60)], p = planner(rules({ week: everyDay("08:00", "18:00", 600) }), q, 10 * 60), before = p.see(), id = p.move(p.at(1), { at: 8 * 60 }).id;
  assert.deepEqual(p.list().filter((s) => s.itemId === "b").map((s) => [s.at, s.pinned]), [[480, true]]);
  p.move({ id }, { at: before[1][2] });
  assert.deepEqual([p.see(), p.list().filter((s) => s.pinned).length], [before, 0]);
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
  assert.deepEqual(out.map((s) => [s.itemId, s.at]), [["", 630], ["a", 700]]); // right after it
});

test("Ramadan and the Eids are found for every year, and can be corrected by a day", () => {
  const r = rules({ periods: S.defaultRules(MON).periods }), on = (iso, x = r) => (D.periodOn(iso, x) || {}).kind || "";
  // Umm al-Qura calendar: 1 Ramadan 1448, 1 Shawwal 1448, 9 Dhu al-Hijjah 1448
  assert.deepEqual(["2027-02-07", "2027-02-08", "2027-03-08", "2027-03-09", "2027-03-11", "2027-03-12"].map((d) => on(d)), ["", "ramadan", "ramadan", "fitr", "fitr", ""]);
  assert.deepEqual(["2027-05-14", "2027-05-15", "2027-05-19", "2027-05-20"].map((d) => on(d)), ["", "adha", "adha", ""]);
  assert.deepEqual(["2030-01-05", "2030-12-26"].map((d) => on(d)), ["ramadan", "ramadan"]); // twice in one year
  assert.deepEqual([E.dayPlan("2027-03-09", r).on, E.dayPlan("2027-02-08", r).on, E.dayPlan("2027-02-08", r).label], [false, true, "Ramadan"]);
  assert.deepEqual(D.dates(r.periods.find((p) => p.kind === "ramadan"), r, "2027-01-04"), { from: "2027-02-08", to: "2027-03-08", year: 1448 });
  assert.equal(D.dates(r.periods.find((p) => p.kind === "ramadan"), r, "2027-03-20").from, "2028-01-28");
  const seen = { ...r, periods: r.periods.map((p) => ({ ...p, first: p.kind === "ramadan" ? { 1448: "2027-02-09" } : p.kind === "fitr" ? { 1448: "2027-03-10" } : {} })) };
  assert.deepEqual(["2027-02-08", "2027-02-09", "2027-03-09", "2027-03-10", "2028-01-28"].map((d) => on(d, seen)), ["", "ramadan", "ramadan", "fitr", "ramadan"]);
  for (let y = 1447; y < 1478; y++) { const x = D.dates(r.periods[0], r, D.YEARS.find((v) => v[0] === y)[1]), n = Math.round((E.isoToDate(x.to) - E.isoToDate(x.from)) / 864e5) + 1; assert.ok(n === 29 || n === 30, y + ": " + n); }
});

test("the sky follows the real day: dark at night, sunset at Maghrib, also past midnight and in other places", () => {
  const Y = window.PlannerSky, sun = P.sun("2027-01-04", CAIRO, 120);
  assert.ok(Math.abs(sun.rise - E.toMin("06:51")) <= 2, E.fmtTime(sun.rise)); // aladhan.com
  for (const [iso, set] of [["2027-01-04", CAIRO], ["2027-06-21", CAIRO], ["2027-06-21", { lat: 51.5, lng: -0.13, method: "mwl" }]]) {
    const s = Y.stops(iso, set);
    assert.ok(s.every((x, i) => !i || x[0] > s[i - 1][0]), JSON.stringify(s.map((x) => Math.round(x[0]))));
  }
  assert.match(Y.gradient(MON, CAIRO, 300, 1440), /^linear-gradient\(90deg,#[0-9a-f]{6} -?[\d.]+%(,#[0-9a-f]{6} -?[\d.]+%)+\)$/);
  assert.ok(Y.gradient(MON, CAIRO, 1320, 1740, "180deg").split(",").length > 15); // a night needs the next morning too
  assert.deepEqual([Y.light(MON, CAIRO, sun.dhuhr).day, Y.light(MON, CAIRO, 1400).day, Y.light(MON, CAIRO, 1440 + 720).day], [true, false, true]);
  assert.ok(Y.light(MON, CAIRO, sun.dhuhr).height > 0.98 && Y.light(MON, CAIRO, sun.rise).height < 0.01);
});

test("in Ramadan there is time for suhoor, iftar and Taraweeh", () => {
  const r = rules({ prayer: praying(), periods: S.defaultRules(MON).periods }), at = (iso) => Object.fromEntries(E.blocksFor(iso, r).filter((b) => b.prayer && b.sameDay).map((b) => [b.name, b.end - b.start]));
  assert.deepEqual(at("2027-02-04"), { Fajr: 45, Dhuhr: 45, Asr: 45, Maghrib: 45, Isha: 45 });
  assert.deepEqual(at("2027-02-09"), { "Suhoor and Fajr": 90, Dhuhr: 45, Asr: 45, "Maghrib and iftar": 75, "Isha and Taraweeh": 120 });
  r.periods = [];
  assert.equal(at("2027-02-09").Isha, 45);
});

test("weekdays with the same hours are shown as one row", () => {
  const w = everyDay("20:00", "23:00", 100);
  w[5] = { on: true, start: "13:00", end: "18:00", budget: 150 };
  w[6] = { ...w[5], on: false };
  assert.deepEqual(D.groups(w, 0).map((g) => [D.spell(g.days, 0), g.start]), [["Sun–Thu", "20:00"], ["Fri", "13:00"]]);
  assert.deepEqual([[0, 1, 2, 3, 4, 5, 6], [5, 6], [0, 2, 3, 4], [6, 0, 1]].map((d) => D.spell(d, 6)), ["Every day", "Fri, Sat", "Sun, Tue–Thu", "Sat–Mon"]);
});

test("version 6 plans: split-up entries become one period each, with the same hours on every day", () => {
  const old = stateWith({ version: 6, schedule: [{ date: MON, slots: [{ id: "m", itemId: "a", track: "A", title: "a", at: 600, dur: 60, credit: 60, pinned: true, lead: true, before: 30 }, { id: "e", itemId: "", title: "Dentist", at: 700, dur: 30, pinned: true }] }], queue: [task("a", 200)] });
  const x = (name, from, to, days, start, end, budget, off) => ({ id: name, name, from, to, days, start, end, budget, off: !!off });
  delete old.rules.periods;
  old.rules.week = everyDay("20:00", "01:00", 100);
  old.rules.exceptions = [
    x("Extra time", "2027-01-05", "2027-01-05", [], "20:00", "02:00", 160), x("Day off", "2027-01-06", "2027-01-06", [], "09:00", "17:00", 0, true),
    x("Vacation (Friday)", "2027-01-03", "2027-01-16", [5], "13:00", "21:00", 180), x("Vacation", "2027-01-03", "2027-01-16", [], "10:00", "21:00", 180),
    x("Ramadan, Friday (expected)", "2027-02-08", "2027-03-08", [5], "13:00", "21:00", 90), x("Ramadan, Saturday (expected)", "2027-02-08", "2027-03-08", [6], "10:00", "21:00", 150), x("Ramadan, after Taraweeh (expected)", "2027-02-08", "2027-03-08", [], "21:00", "01:00", 45),
    x("Eid al-Fitr (expected)", "2027-03-09", "2027-03-12", [], "09:00", "17:00", 0, true), x("Exam week", "2027-04-01", "2027-04-07", [0, 1], "18:00", "20:00", 60)];
  const was = (iso) => { const e = old.rules.exceptions.find((v) => iso >= v.from && iso <= v.to && (!v.days.length || v.days.includes(E.isoWeekday(iso)))) || old.rules.week[E.isoWeekday(iso)]; return e.off ? "off" : [e.start, e.end, e.budget].join(); };
  const s = S.normalize(old, MON), r = s.rules;
  assert.equal(s.version, 10);
  assert.deepEqual(r.periods.map((p) => [p.name, p.kind, p.hours]), [["Annual leave", "leave", "own"], ["Ramadan", "ramadan", "own"], ["Eid al-Fitr", "fitr", "off"], ["Exam week", "event", "own"], ["Arafah and Eid al-Adha", "adha", "off"]]);
  for (let d = MON, i = 0; i < 125; i++, d = E.addDays(d, 1)) { const p = E.dayPlan(d, r); assert.equal(p.on ? [E.fmtTime(p.start), E.fmtTime(p.end), p.budget].join() : "off", was(d), d); }
  assert.deepEqual([E.dayPlan("2027-01-05", r).label, E.dayPlan("2027-01-06", r).label], ["Extra time", "Day off"]);
  const [m, e] = s.schedule[0].slots;
  assert.deepEqual([m.wish.at, m.wish.before, m.wish.home.date, m.wish.own, e.wish], [600, 30, MON, true, null]);
  assert.deepEqual(S.normalize(JSON.parse(JSON.stringify(s)), MON), s); // stable once converted
});

test("a day off moves placed sessions away, and they return when it is taken back", () => {
  const r = rules({ week: everyDay("09:00", "19:00", 600), days: {} }), q = [task("a", 60), task("b", 60)], p = planner(r, q);
  p.move(p.at(1), { at: 900 });
  const own = p.see();
  p.days[0].slots.forEach((s) => { if (s.wish) s.wish.off = true; }); // what the button does
  r.days[MON] = { on: false, start: "09:00", end: "19:00", budget: 0 };
  assert.ok(p.lay().list().every((s) => s.date !== MON));
  delete r.days[MON];
  assert.deepEqual(p.lay().see(), own);
  r.days[MON] = { on: false, start: "09:00", end: "19:00", budget: 0 };
  p.lay().move(p.at(0), { date: MON, at: 660 }); // put there on purpose, day off or not
  assert.deepEqual([p.at(0).date, p.at(0).at], [MON, 660]);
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
  assert.deepEqual([n.version, n.queue.length, n.rules.routines, n.rules.learn, n.history], [10, 1, [], true, {}]);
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
  edited(phone, 100, (s) => Object.assign(s.schedule[0].slots[0], { done: true, est: 60, mt: 100 }));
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

/** Three subjects of 10 hours each with 2 hours a day, 4 on Friday and Saturday, and due dates that `spare` days fit. */
const subjects = (over = {}) => {
  const s = stateWith({ stories: ["A", "B", "C"].map((x) => ({ id: x, title: x, track: "T", color: 0, note: "", from: "", due: "", priority: "normal" })),
    queue: ["A", "B", "C"].flatMap((x) => [0, 1, 2, 3, 4].map((i) => task(x + i, 120, { storyId: x }))) });
  s.rules = rules({ week: everyDay("09:00", "17:00", 120).map((d, i) => (i > 4 ? { ...d, budget: 240 } : d)), learn: false });
  Object.assign(s, over);
  return s;
};
const T0 = { today: MON, nowMin: 0 };
const layDown = (s) => { s.schedule = E.generateSchedule(A.rules(s), S.planQueue(s), s.schedule, T0).days; return s; };
const places = (s) => slots(s.schedule).map((x) => [x.date, x.at, x.dur, x.itemId].join()).join("|");
const setDue = (s, dues) => { s.stories.forEach((x, i) => { x.due = dues[i]; }); return layDown(s); };

test("replan: late work is listed with its dates, stories and single tasks alike", () => {
  const s = setDue(subjects(), ["2027-01-20", "2027-01-08", "2027-01-30"]);
  s.queue.push(task("solo", 60, { due: MON }));
  layDown(s);
  assert.deepEqual(A.late(s).map((x) => [x.title, x.story]), []);
  s.queue.unshift(task("big", 1200, { priority: "high" }));
  layDown(s);
  assert.deepEqual(A.late(s).map((x) => [x.title, x.story, x.due, x.finish > x.due]), [["solo", false, MON, true], ["B", true, "2027-01-08", true]]);
});

test("replan: due dates move only as far as needed, in the same order, and no session moves", () => {
  const s = setDue(subjects(), ["2027-01-08", "2027-01-10", "2027-01-12"]), before = places(s);
  assert.equal(A.late(s).length, 2);
  const way = A.newDates(s, T0, {});
  assert.deepEqual(way.list.map((x) => x.title), ["B", "C"], "what fits stays");
  for (const x of way.list) assert.ok(x.to >= E.addDays(x.finish, 1) && x.to <= E.addDays(x.finish, 8), x.title + " " + x.finish + " " + x.to);
  A.applyWay(s, way);
  layDown(s);
  assert.deepEqual([A.late(s).length, places(s)], [0, before]);
});

test("replan: a date that fits moves too when the one before it would pass it, or the order would change", () => {
  const s = setDue(subjects(), ["2027-01-05", "2027-01-11", "2027-01-30"]), before = places(s), was = s.stories.map((x) => x.due);
  A.applyWay(s, A.newDates(s, T0, {}));
  assert.ok(s.stories[0].due > was[0] && s.stories[1].due > s.stories[0].due && s.stories[2].due > s.stories[1].due, s.stories.map((x) => x.due).join());
  layDown(s);
  assert.deepEqual([A.late(s).length, places(s)], [0, before]);
});

test("replan: with random dates, priorities and orders, moving the dates never moves a session and always ends the lateness", () => {
  for (let seed = +process.env.SEED || 1, end = seed + (+process.env.RUNS || 60); seed < end; seed++) {
    let z = seed * 7919; const rnd = (n) => { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; return (z >> 8) % n; };
    const date = () => (rnd(4) ? E.addDays(MON, rnd(30)) : ""), prio = () => ["normal", "normal", "high", "low"][rnd(4)];
    const s = subjects(); s.rules.mode = rnd(2) ? "sequential" : "balanced";
    s.stories.forEach((x) => Object.assign(x, { due: date(), priority: prio() }));
    s.queue.forEach((q) => { q.track = "T" + rnd(2); if (!rnd(4)) q.due = date(); if (!rnd(6)) q.priority = prio(); if (!rnd(6)) q.from = E.addDays(MON, rnd(12)); });
    for (let i = 0; i < 3; i++) s.queue.splice(rnd(s.queue.length), 0, task("solo" + i, 30 + 30 * rnd(6), { due: date(), priority: prio() }));
    layDown(s); layDown(s);
    const before = places(s), way = A.newDates(s, T0, { closer: !rnd(3) });
    A.applyWay(s, way);
    layDown(s);
    assert.deepEqual([A.late(s).length, way.late, places(s) === before], [0, 0, true], "seed " + seed);
  }
});

test("replan: a real deadline stays, and work for it goes first instead", () => {
  const s = setDue(subjects(), ["2027-01-05", "2027-01-10", "2027-01-12"]);
  const way = A.newDates(s, T0, { keep: { C: true } });
  assert.equal(way.list.some((x) => x.id === "C"), false);
  A.applyWay(s, way);
  layDown(s);
  assert.equal(s.stories[2].due, "2027-01-12");
  assert.deepEqual([A.late(s).length, way.late], [0, 0]);
  const hopeless = A.newDates(setDue(subjects(), [MON, "2027-01-10", "2027-01-12"]), T0, { keep: { A: true } });
  assert.equal(hopeless.late, 1, "a deadline that cannot be met is counted, not hidden");
});

test("replan: dates with too much room come closer only when asked", () => {
  const s = setDue(subjects(), ["2027-03-01", "2027-04-01", "2027-05-01"]), before = places(s);
  assert.deepEqual(A.newDates(s, T0, {}).list, []);
  const way = A.newDates(s, T0, { closer: true });
  assert.deepEqual(way.list.map((x) => x.to), way.list.map((x) => E.addDays(x.finish, 7)));
  A.applyWay(s, way);
  layDown(s);
  assert.deepEqual([way.list.length, A.late(s).length, places(s)], [3, 0, before]);
});

test("replan: finds the least extra time, on the long days or on every day, and only if that is enough", () => {
  for (const kind of ["long", "each"]) {
    const s = setDue(subjects(), ["2027-01-08", "2027-01-09", "2027-01-14"]), way = A.moreTime(s, T0, kind);
    assert.ok(way && way.mins >= 10 && way.mins <= 120, kind);
    if (kind === "long") assert.deepEqual(way.days, [5, 6]); else assert.equal(way.until, "2027-01-14");
    const less = S.clone(s);
    A.applyWay(s, way);
    assert.equal(A.late(layDown(s)).length, 0, kind);
    A.applyWay(less, { ...way, mins: way.mins - 10 });
    assert.ok(A.late(layDown(less)).length > 0, kind + ": ten minutes less are not enough");
  }
  const hard = setDue(subjects(), [MON, MON, MON]);
  assert.deepEqual([A.moreTime(hard, T0, "long"), A.moreTime(hard, T0, "each")], [null, null]);
  const even = setDue(subjects(), ["2027-01-05", "2027-01-10", "2027-01-12"]);
  even.rules.week.forEach((d) => { d.budget = 120; });
  assert.equal(A.moreTime(layDown(even), T0, "long"), null, "no day is longer than the others");
});

test("replan: going first is offered only if it really helps", () => {
  const s = layDown(stateWith({ rules: rules({ week: everyDay("09:00", "17:00", 120) }), queue: [task("a", 300, { priority: "high" }), task("b", 120, { due: "2027-01-05" })] }));
  const way = A.goFirst(s, A.late(s)[0], T0);
  A.applyWay(s, way);
  assert.deepEqual([s.queue[1].priority, A.late(layDown(s)).length], ["high", 0]);
  const t = layDown(stateWith({ rules: rules({ week: everyDay("09:00", "17:00", 120) }), queue: [task("b", 600, { due: "2027-01-05" })] }));
  assert.equal(A.goFirst(t, A.late(t)[0], T0), null);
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
  assert.deepEqual([n.version, n.planId, n.rev, n.rules.name, n.rules.auto, n.queue[0].kind, n.queue[0].from], [10, "k", 4, "Mine", true, "task", ""]);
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

test("every story has a colour: its own when chosen, else the next one, and never the grey of events", () => {
  const story = (id, over) => ({ id, title: id, ...over });
  const s = S.normalize(stateWith({ stories: [story("a"), story("b", { color: 6 }), story("c", { color: 99 }), ...Array.from({ length: 6 }, (_, i) => story("s" + i))] }), MON);
  assert.deepEqual(s.stories.map((x) => x.color), [0, 6, 7, 3, 4, 5, 6, 0, 1]);
  assert.deepEqual(S.normalize(S.clone(s), MON).stories.map((x) => x.color), s.stories.map((x) => x.color)); // stays the same when read again
});

test("a moment of the day has the colour of the sky at that time", () => {
  const Y = window.PlannerSky, set = { ...P.defaults(), on: true }, sun = P.sun(MON, set), noon = Math.round((sun.rise + sun.maghrib) / 2);
  const bright = (at) => { const c = Y.colorAt(MON, set, at); return [1, 3, 5].reduce((sum, i) => sum + parseInt(c.slice(i, i + 2), 16), 0); };
  assert.ok(bright(noon) > bright(sun.maghrib + 180) * 2, "noon is far brighter than the night");
  assert.equal(Y.light(MON, set, noon).day, true);
  assert.equal(Y.light(MON, set, sun.maghrib + 180).day, false);
  assert.ok(Y.light(MON, set, noon).height > 0.95 && Y.light(MON, set, sun.rise).height < 0.05);
});
