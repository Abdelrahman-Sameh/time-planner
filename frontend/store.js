/* State model: defaults, templates, validation, v1 migration, sync merge, quick-add parsing, .ics.
 * Pure functions, no DOM and no storage. */
window.PlannerStore = (function () {
  var E = window.PlannerEngine, P = window.PlannerPrayer, D = window.PlannerDays;
  var ALL = [0, 1, 2, 3, 4, 5, 6];
  var VERSION = 10;
  var seq = 0;

  function uid(prefix) {
    return prefix + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function week(workDays, start, end, budget) {
    return ALL.map(function (d) {
      return { on: workDays.indexOf(d) !== -1, start: start, end: end, budget: budget };
    });
  }

  function defaultRules(today) {
    return {
      name: "My plan", startDate: today, speed: 1, breakMin: 10, minChunk: 25, maxChunk: 90,
      mode: "sequential", alertMin: 10, auto: true, defaultMin: 30, minPerPage: 2, weekStart: 0, categories: [],
      week: week([0, 1, 2, 3, 4], "09:00", "17:00", 360),
      periods: Object.keys(D.OCCASIONS).map(newPeriod), days: {}, routines: [], habits: [], learn: true, autoDates: false, boost: { until: "", mins: 0 }, hushed: {},
      prayer: P.defaults(),
      blocks: [{ id: "lunch", name: "Lunch", start: "13:00", dur: 60, days: [] }]
    };
  }

  /** A special time of the year: "leave" and "event" need dates, the occasions of the Islamic year find their own. */
  function newPeriod(kind) {
    var o = D.OCCASIONS[kind] || { name: kind === "leave" ? "Annual leave" : "", hours: kind === "leave" ? "own" : "off", days: 0 };
    return { id: D.OCCASIONS[kind] ? kind : uid("x"), kind: kind, name: o.name, from: "", to: "", hours: o.hours, week: week(ALL, "10:00", "22:00", 240), days: o.days, first: {} };
  }

  function emptyState(today) {
    return {
      version: VERSION, planId: uid("p"), rev: 0, updatedAt: 0, notes: "", notesMt: 0, dirty: false, apart: false, marks: {},
      rules: defaultRules(today), stories: [], queue: [], schedule: [], history: {}
    };
  }

  /* Starting points for the weekly pattern. They change availability only, never tasks. */
  var TEMPLATES = {
    work: { label: "Work week (Sun–Thu, 9–5)", week: week([0, 1, 2, 3, 4], "09:00", "17:00", 360) },
    workMon: { label: "Work week (Mon–Fri, 9–5)", week: week([1, 2, 3, 4, 5], "09:00", "17:00", 360) },
    evenings: {
      label: "Evenings after work + Fri/Sat",
      week: ALL.map(function (d) {
        return d === 5 || d === 6 ? { on: true, start: "10:00", end: "17:00", budget: 210 }
          : { on: true, start: "19:00", end: "22:00", budget: 90 };
      })
    },
    daily: { label: "Every day, 1 hour", week: week(ALL, "18:00", "21:00", 60) }
  };

  /* Ready-made busy blocks. */
  var BLOCK_PRESETS = {
    lunch: [["Lunch", "12:30", 60]],
    sleep: [["Sleep", "23:00", 480]]
  };
  function presetBlocks(key) {
    return BLOCK_PRESETS[key].map(function (b) {
      return { id: uid("b"), name: b[0], start: b[1], dur: b[2], days: [] };
    });
  }

  /* Ready-made routines: a start to edit, not a prescription. */
  var ROUTINE_PRESETS = {
    day: { label: "Daily basics", list: [
      { title: "Plan the day", when: "time", start: "08:00", dur: 10 }, { title: "Exercise", when: "time", start: "17:30", dur: 30 },
      { title: "Read", when: "time", start: "21:00", dur: 20 }, { title: "Drink enough water" }] },
    faith: { label: "After prayers", list: [
      { title: "Qur'an", when: "fajr", dur: 20 }, { title: "Evening adhkar", when: "asr", dur: 10 }] },
    week: { label: "Weekly basics", list: [
      { title: "Review the week and plan the next", days: [6], when: "time", start: "18:00", dur: 30 }, { title: "Clean the home", days: [5], when: "time", start: "10:00", dur: 60 },
      { title: "Shopping", days: [6] }, { title: "Call family", repeat: "times", count: 1 }] },
    month: { label: "Monthly basics", list: [
      { title: "Pay bills", repeat: "month", monthDay: 1 }, { title: "Check the budget", repeat: "month", monthDay: 28 },
      { title: "Review goals", repeat: "month", monthDay: 31 }, { title: "Back up files", repeat: "month", monthDay: 15 }] }
  };
  /** Fills in a routine. Every way of creating one goes through here. */
  function newRoutine(o) { return cleanRoutine(Object.assign({ id: uid("r") }, o), ""); }
  function cleanRoutine(r, oldest) {
    var link = str(r.link).trim(), log = {}, raw = r.log && typeof r.log === "object" ? r.log : {};
    Object.keys(raw).forEach(function (d) {
      var e = raw[d];
      if (!isIso(d) || d < oldest || !e || typeof e !== "object") return;
      log[d] = { v: Math.round(num(e.v, 0, -1, 1)), t: Math.round(num(e.t, -1, -1, 1439)), mt: num(e.mt, 0, 0, 1e15) };
    });
    return {
      id: str(r.id), title: str(r.title).trim() || "Untitled", track: str(r.track).trim() || "General", note: str(r.note), link: /^https?:\/\//i.test(link) ? link : "",
      repeat: ["times", "month", "year"].indexOf(r.repeat) !== -1 ? r.repeat : "days", days: weekdays(r.days),
      count: Math.round(num(r.count, 3, 1, 7)), monthDay: Math.round(num(r.monthDay, 1, 1, 31)),
      when: r.when === "time" || window.PlannerRoutines.PRAYERS.indexOf(r.when) !== -1 ? r.when : "any",
      start: time(r.start, "18:00"), dur: Math.round(num(r.dur, 30, 5, 1440)),
      from: isIso(r.from) ? r.from : "", until: isIso(r.until) ? r.until : "", paused: !!r.paused, log: log
    };
  }

  /** Fills in a habit to stop. Every way of creating one goes through here. */
  function newHabit(o) { return cleanHabit(Object.assign({ id: uid("h") }, o), "", 0); }
  /** Entries are never dropped, or the longest time would become wrong. Only what was removed before `oldest` is forgotten. */
  function cleanHabit(h, today, oldest) {
    var log = {}, raw = h.log && typeof h.log === "object" ? h.log : {};
    Object.keys(raw).forEach(function (id) {
      var e = raw[id];
      if (!e || typeof e !== "object" || !isIso(e.date)) return;
      var c = { date: e.date, t: Math.round(num(e.t, 0, 0, 1439)), why: str(e.why).trim(), mt: num(e.mt, 0, 0, 1e15), off: !!e.off, won: !!e.won };
      if (!c.off || c.mt >= oldest) log[id] = c;
    });
    return { id: str(h.id), title: str(h.title).trim() || "Untitled", instead: str(h.instead).trim(), from: isIso(h.from) ? h.from : today, t: Math.round(num(h.t, 0, 0, 1439)), show: h.show !== false,
      limit: Math.round(num(h.limit, 0, 0, 99)), per: h.per === "week" ? "week" : "day", log: log };
  }

  // --- Validation: everything read from storage, a file or the cloud goes through normalize() ---
  function str(v, d) { return typeof v === "string" ? v : typeof v === "number" ? String(v) : (d || ""); }
  function num(v, d, lo, hi) {
    var n = typeof v === "string" ? parseFloat(v) : v;
    return typeof n === "number" && isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  }
  function time(v, d) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d; }
  function isIso(v) {
    return typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && E.dateToIso(E.isoToDate(v)) === v;
  }
  function list(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === "object"; }) : []; }
  function weekdays(v) {
    return Array.isArray(v) ? ALL.filter(function (d) { return v.indexOf(d) !== -1; }) : [];
  }

  /** Fills in a task. Every way of creating one (typing, importing, the Add button) goes through here. */
  function newTask(o) {
    var t = { id: uid("t") };
    Object.keys(o).forEach(function (k) { t[k] = o[k]; });
    return t.guessed === undefined ? cleanTask(t) : Object.assign(cleanTask(t), { guessed: t.guessed });
  }
  function cleanTask(q) {
    var link = str(q.link).trim();
    return {
      id: str(q.id), track: str(q.track).trim() || "General", title: str(q.title, "Untitled"), kind: str(q.kind, "task") || "task",
      min1x: E.parseDuration(q.min1x), note: str(q.note), link: /^https?:\/\//i.test(link) ? link : "",
      priority: priority(q.priority), due: isIso(q.due) ? q.due : "", from: isIso(q.from) ? q.from : "", firm: !!q.firm, storyId: str(q.storyId)
    };
  }
  function priority(v) { return v === "high" || v === "low" ? v : "normal"; }

  /* One step per format change: MIGRATIONS[n] turns a version n state into version n + 1. */
  var MIGRATIONS = {
    1: migrateV1,
    2: function (old) {
      var s = clone(old);
      s.version = 3;
      s.rules = s.rules || {};
      s.rules.auto = false; // existing plans only move when asked to
      return s;
    },
    3: function (old) { // stories were added
      var s = clone(old);
      s.version = 4;
      s.stories = [];
      return s;
    },
    4: function (old) { // prayers became calculated times that are always kept free
      var s = clone(old), r = s.rules = s.rules || {}, own = {};
      s.version = 5;
      r.blocks = list(r.blocks).filter(function (b) {
        var key = str(b.name).trim().toLowerCase().replace("zuhr", "dhuhr");
        if (["fajr", "dhuhr", "asr", "maghrib", "isha"].indexOf(key) === -1) return true;
        own[key] = b.dur;
        return false;
      });
      r.prayer = P.defaults();
      Object.keys(own).forEach(function (k) { r.prayer.times[k].dur = own[k]; });
      r.auto = true;
      s.dirty = true; // so that the schedule is laid out around the new times
      return s;
    },
    5: function (old) { // routines and learning were added; normalize() fills in their defaults
      var s = clone(old);
      s.version = 6;
      return s;
    },
    6: function (old) { // one entry per special time instead of one per weekday, and sessions remember where they were put
      var s = clone(old), r = s.rules = s.rules || {};
      s.version = 7;
      s.dirty = true; // sessions now start on 5-minute marks and stay whole more often
      Object.assign(r, fromExceptions(list(r.exceptions), cleanWeek(r.week, defaultRules("").week)));
      delete r.exceptions;
      list(s.schedule).forEach(function (d) {
        list(d.slots).forEach(function (x) {
          if (x.pinned && x.itemId) x.wish = E.wishHere(d.date, x, { before: num(x.before, 0, 0, 1e6), home: { date: x.lead ? d.date : "", at: 0 }, keep: false });
        });
      });
      return s;
    },
    7: function (old) { // settings, events and finished sessions are shared between plans. Ticks already had a time; the rest starts without one
      var s = clone(old);
      s.version = 8;
      s.marks = {};
      list(s.schedule).forEach(function (d) {
        list(d.slots).forEach(function (x) { if (x.done && x.itemId && x.mt > 0) s.marks["done:" + x.id] = x.mt; });
      });
      return s;
    },
    8: function (old) { // habits to stop were added; an older app would drop them without a word
      var s = clone(old);
      s.version = 9;
      return s;
    },
    9: function (old) { // stories set aside, real deadlines, resisted urges and limits; an older app would drop them
      var s = clone(old);
      s.version = 10;
      return s;
    }
  };

  /** Version 6 kept a list where the first match won, so one period with different hours per weekday took several entries. */
  function fromExceptions(old, usual) {
    var periods = [], days = {};
    old.forEach(function (x) {
      if (!isIso(x.from) || !isIso(x.to)) return;
      var some = weekdays(x.days), name = str(x.name).trim(), hours = { on: !x.off, start: time(x.start, "09:00"), end: time(x.end, "17:00"), budget: num(x.budget, 240, 0, 1440) };
      if (x.from === x.to && !some.length && (name === "Day off" || name === "Extra time")) {
        if (!days[x.from]) days[x.from] = Object.assign(hours, { extra: !x.off });
        return;
      }
      var p = periods.find(function (y) { return y.from === x.from && y.to === x.to; });
      if (!p) periods.push(p = Object.assign(newPeriod("event"), { id: str(x.id) || uid("x"), from: x.from, to: x.to, week: [], names: [] }));
      p.names.push(name);
      (some.length ? some : ALL).forEach(function (d) { if (!p.week[d]) p.week[d] = hours; });
    });
    periods.forEach(function (p) {
      var names = p.names.map(function (n) { return n.replace(/\s*\(expected\)$/i, ""); }), i = 0;
      while (i < names[0].length && names.every(function (n) { return n[i] === names[0][i]; })) i++;
      p.name = names[0].slice(0, i).replace(/[\s,(–-]+$/, "") || names[0];
      p.hours = ALL.every(function (d) { return p.week[d] && !p.week[d].on; }) ? "off" : "own";
      p.week = ALL.map(function (d) { return clone(p.week[d] || usual[d]); });
      delete p.names;
      if (p.name === "Vacation") p.name = "Annual leave";
      if (/leave|vacation|holiday/i.test(p.name)) p.kind = "leave";
      var kind = /ramadan/i.test(p.name) ? "ramadan" : /fitr/i.test(p.name) ? "fitr" : /adha/i.test(p.name) ? "adha" : "";
      var n = { ramadan: 1, fitr: 2, adha: 3 }[kind], year = kind && D.YEARS.find(function (y) { return Math.abs(E.isoToDate(y[n]) - E.isoToDate(p.from)) < 6 * 864e5; });
      if (!year || periods.some(function (y) { return y.kind === kind; })) return;
      p.kind = p.id = kind;
      if (year[n] !== p.from) p.first[year[0]] = p.from;
      if (kind !== "ramadan") p.days = Math.round((E.isoToDate(p.to) - E.isoToDate(p.from)) / 864e5) + 1;
      p.from = p.to = "";
    });
    Object.keys(D.OCCASIONS).forEach(function (k) { if (!periods.some(function (p) { return p.kind === k; })) periods.push(newPeriod(k)); });
    return { periods: periods, days: days };
  }

  function prayer(v) {
    var d = P.defaults(), out = v && typeof v === "object" ? v : d, times = {};
    P.NAMES.forEach(function (n) {
      var t = (out.times || {})[n[0]] || {}, dt = d.times[n[0]];
      times[n[0]] = { shift: Math.round(num(t.shift, 0, -120, 120)), before: Math.round(num(t.before, dt.before, 0, 120)), dur: Math.round(num(t.dur, dt.dur, 5, 240)) };
    });
    var more = {};
    Object.keys(d.ramadan).forEach(function (k) { more[k] = Math.round(num(out.ramadan && out.ramadan[k], d.ramadan[k], 0, 240)); });
    var placed = isFinite(parseFloat(out.lat)) && isFinite(parseFloat(out.lng)) ? out : d;
    return {
      on: out.on !== false, place: str(placed.place, "My location"), lat: num(placed.lat, d.lat, -65, 65), lng: num(placed.lng, d.lng, -180, 180),
      method: P.METHODS[out.method] ? out.method : d.method, asr: out.asr === "hanafi" ? "hanafi" : "standard", times: times, ramadan: more
    };
  }

  function cleanDay(v, d) {
    v = v && typeof v === "object" ? v : d;
    return { on: !!v.on, start: time(v.start, d.start), end: time(v.end, d.end), budget: num(v.budget, d.budget, 0, 1440) };
  }
  function cleanWeek(v, d) { return d.map(function (day, i) { return cleanDay(Array.isArray(v) && v[i], day); }); }
  function cleanPeriods(v) {
    var seen = {};
    return list(v).map(function (p) {
      var kind = D.OCCASIONS[p.kind] || p.kind === "leave" ? p.kind : "event", d = newPeriod(kind), known = !!D.OCCASIONS[kind], first = {};
      if (known) Object.keys(p.first || {}).forEach(function (y) { if (/^1[45]\d\d$/.test(y) && isIso(p.first[y])) first[y] = p.first[y]; });
      return {
        id: known ? kind : str(p.id) || d.id, kind: kind, name: str(p.name).trim() || d.name || "Event", from: known ? "" : p.from, to: known ? "" : p.to,
        hours: ["off", "usual", "own"].indexOf(p.hours) !== -1 ? p.hours : d.hours, week: cleanWeek(p.week, d.week), days: kind === "fitr" || kind === "adha" ? Math.round(num(p.days, d.days, 1, 15)) : 0, first: first
      };
    }).filter(function (p) {
      if (seen["$" + p.id] || !(D.OCCASIONS[p.kind] || (isIso(p.from) && isIso(p.to) && p.from <= p.to))) return false;
      return (seen["$" + p.id] = true);
    });
  }
  /** Where the user put a session; see scheduler.js. */
  function cleanWish(w) {
    if (!w || typeof w !== "object" || !isIso(w.date)) return null;
    var home = w.home && isIso(w.home.date) ? { date: w.home.date, at: Math.round(num(w.home.at, 0, 0, 2879)), dur: Math.round(num(w.home.dur, 0, 0, 1440)), credit: num(w.home.credit, 0, 0, 1e6) } : { date: "", at: 0 };
    return {
      date: w.date, at: Math.round(num(w.at, 540, 0, 2879)), dur: Math.round(num(w.dur, 30, 1, 1440)), credit: num(w.credit, 0, 0, 1e6), before: num(w.before, 0, 0, 1e6),
      home: home, own: !!w.own, keep: !!w.keep, off: !!w.off, t: num(w.t, 0, 0, 1e9)
    };
  }

  /** Returns a valid state of the current version, migrating older ones. Throws if `raw` is not a planner state. */
  function normalize(raw, today) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.schedule)) throw new Error("Not a planner file");
    var v = raw.version === undefined ? 1 : raw.version;
    if (v > VERSION) throw new Error("This plan was saved by a newer version of the app. Reload to update");
    for (; v !== VERSION; v = raw.version) {
      if (!MIGRATIONS[v]) throw new Error("Unknown plan version");
      raw = MIGRATIONS[v](raw, today);
    }
    var r = raw.rules || {}, d = defaultRules(today), routineIds = {}, habitIds = {}, days = {};
    Object.keys(r.days || {}).forEach(function (iso) { // changes for one day; old ones say nothing any more
      if (isIso(iso) && iso >= E.addDays(today, -60)) days[iso] = Object.assign(cleanDay(r.days[iso], d.week[0]), { extra: !!(r.days[iso] && r.days[iso].extra) });
    });

    var rules = {
      name: str(r.name, d.name), startDate: isIso(r.startDate) ? r.startDate : d.startDate,
      speed: num(r.speed, 1, 0.1, 5), breakMin: num(r.breakMin, 10, 0, 240),
      minChunk: num(r.minChunk, 25, 5, 480), maxChunk: num(r.maxChunk, 90, 0, 1440),
      mode: r.mode === "balanced" ? "balanced" : "sequential", alertMin: num(r.alertMin, 10, 0, 10080),
      auto: r.auto !== false, defaultMin: num(r.defaultMin, 30, 5, 1440), minPerPage: num(r.minPerPage, 2, 0.1, 60),
      weekStart: Math.round(num(r.weekStart, 0, 0, 6)),
      categories: list(r.categories).filter(function (c) { return str(c.name); }).map(function (c) {
        return { name: str(c.name), color: Math.round(num(c.color, 0, 0, 7)) };
      }),
      week: cleanWeek(r.week, d.week), periods: r.periods ? cleanPeriods(r.periods) : d.periods, days: days,
      prayer: prayer(r.prayer),
      learn: r.learn !== false, autoDates: r.autoDates === true, boost: { until: r.boost && isIso(r.boost.until) ? r.boost.until : "", mins: num(r.boost && r.boost.mins, 0, 0, 240) }, hushed: {},
      routines: list(r.routines).map(function (x) {
        var c = cleanRoutine(x, E.addDays(today, -400));
        if (!c.id || routineIds["$" + c.id]) c.id = uid("r");
        routineIds["$" + c.id] = true;
        return c;
      }),
      habits: list(r.habits).map(function (x) {
        var c = cleanHabit(x, today, E.isoToDate(today).getTime() - 400 * 864e5);
        if (!c.id || habitIds["$" + c.id]) c.id = uid("h");
        habitIds["$" + c.id] = true;
        return c;
      }),
      blocks: list(r.blocks).map(function (b) {
        return { id: str(b.id) || uid("b"), name: str(b.name, "Busy"), start: time(b.start, "12:00"), dur: num(b.dur, 0, 0, 1440), days: weekdays(b.days) };
      })
    };

    Object.keys(r.hushed || {}).forEach(function (k) { if (isIso(r.hushed[k]) && r.hushed[k] >= today) rules.hushed[k] = r.hushed[k]; });
    var history = {};
    Object.keys(raw.history || {}).forEach(function (d) {
      var h = raw.history[d];
      if (isIso(d) && h && typeof h === "object") history[d] = { planned: num(h.planned, 0, 0, 2880), done: num(h.done, 0, 0, 2880), closed: !!h.closed };
    });

    var seen = {}, storyIds = {};
    var stories = list(raw.stories).filter(function (s) { return str(s.id) && !storyIds["$" + s.id] && (storyIds["$" + s.id] = true); }).map(function (s, i) {
      return {
        id: str(s.id), title: str(s.title, "Untitled"), track: str(s.track).trim() || "General", note: str(s.note),
        priority: priority(s.priority), due: isIso(s.due) ? s.due : "", from: isIso(s.from) ? s.from : "", firm: !!s.firm, paused: !!s.paused,
        color: Math.round(num(s.color, i % 7, 0, 7)) // each its own; 7 is grey, which only the user picks
      };
    });
    var queue = list(raw.queue).map(function (q) {
      var id = str(q.id);
      if (!id || seen["$" + id]) id = uid("t");
      seen["$" + id] = true;
      var t = cleanTask(q);
      t.id = id;
      if (!storyIds["$" + t.storyId]) t.storyId = "";
      return t;
    });

    var plan = {};
    list(raw.schedule).forEach(function (day) {
      if (!isIso(day.date)) return;
      var target = plan[day.date] = plan[day.date] || { id: day.date, date: day.date, slots: [] };
      list(day.slots).forEach(function (s) {
        var id = str(s.id);
        if (!id || seen["s$" + id]) id = uid("s");
        seen["s$" + id] = true;
        var dur = Math.round(num(s.dur, 30, 1, 1440));
        target.slots.push({
          id: id, itemId: str(s.itemId), track: str(s.track) || "General", title: str(s.title, "Untitled"), note: str(s.note),
          at: Math.round(num(s.at, 540, 0, 2879)), dur: dur, credit: num(s.credit, 0, 0, 1e6),
          done: !!s.done, pinned: !!s.pinned, wish: s.itemId ? cleanWish(s.wish) : null, est: num(s.est, 0, 0, 1e5), comment: str(s.comment), mt: num(s.mt, 0, 0, 1e15)
        });
        var last = target.slots[target.slots.length - 1];
        if (last.itemId && last.pinned && !last.wish) last.wish = E.wishHere(day.date, last);
      });
      E.sortSlots(target.slots);
    });

    var out = {
      version: VERSION, planId: str(raw.planId) || uid("p"), rev: num(raw.rev, 0, 0, 1e12), updatedAt: num(raw.updatedAt, 0, 0, 1e15),
      notes: str(raw.notes), notesMt: num(raw.notesMt, 0, 0, 1e15), dirty: !!raw.dirty, apart: !!raw.apart, marks: {}, history: history, rules: rules, stories: stories, queue: queue,
      schedule: Object.keys(plan).sort().map(function (k) { return plan[k]; })
    };
    var have = window.PlannerShared.facts(out), marks = raw.marks && typeof raw.marks === "object" ? raw.marks : {};
    Object.keys(marks).forEach(function (k) { // removals are remembered for 400 days, so that an old copy cannot bring them back
      var m = Math.round(num(marks[k], 0, 0, 1e15));
      if (m && /^(rule|period|block|routine|habit|day|event|done|task|story):./.test(k) && (k in have || (m > E.isoToDate(today).getTime() - 400 * 864e5 && !(k.slice(0, 4) === "day:" && k.slice(4) < E.addDays(today, -60))))) out.marks[k] = m;
    });
    return out;
  }

  /** v1 had fixed vacation/Friday/after-work rules, a prayer list, and matched progress by title. */
  function migrateV1(old, today) {
    var r = old.rules || {}, speed = num(r.speed, 1.25, 0.5, 5);
    var off = Array.isArray(r.weeklyOffDays) ? r.weeklyOffDays : [5, 6];
    function win(start, budget) {
      return { on: true, start: start, end: E.fmtTime(E.toMin(start) + 420), budget: budget };
    }
    var vac = win(time(r.vacStart, "10:00"), num(r.vacBudget, 180, 25, 1440));
    var fri = win(time(r.friStart, "14:00"), vac.budget);
    var work = win(time(r.workStart, "19:00"), num(r.workBudget, 90, 25, 1440));
    var start = isIso(r.startDate) ? r.startDate : today;

    var exceptions = [];
    if (isIso(r.vacEnd) && r.vacEnd >= start) {
      [[fri, [5], "Vacation (Friday)"], [vac, [], "Vacation"]].forEach(function (v) {
        exceptions.push({ id: uid("x"), name: v[2], from: start, to: r.vacEnd, off: false, days: v[1], start: v[0].start, end: v[0].end, budget: v[0].budget });
      });
    }

    var queue = list(old.queue).map(function (q) {
      var c = clone(q);
      c.id = str(q.id) || uid("t");
      return c;
    });
    var byTitle = {};
    queue.forEach(function (q) { if (!byTitle["$" + q.title]) byTitle["$" + q.title] = q; });

    var schedule = list(old.schedule).map(function (d) {
      var prev = -1;
      return {
        date: d.date,
        slots: list(d.slots).map(function (s, i) {
          var title = str(s.title);
          var item = byTitle["$" + title] || byTitle["$" + title.replace(/ \(Pt \d+\)$/, "")];
          var at = E.toMin(s.start);
          if (at < prev) at += 1440;
          prev = at;
          var dur = num(s.dur, 30, 1, 1440);
          return {
            // Derived from position, so two devices migrating the same plan get the same ids.
            id: "v1-" + d.date + "-" + i, itemId: item ? item.id : "", track: s.track, title: title, note: s.note,
            at: at, dur: dur, credit: item ? dur * speed : 0, done: !!s.done,
            pinned: !item && /-\d{12,}$/.test(str(s.id)), // manually added sprints
            comment: s.comment, mt: s.done || s.comment ? 1 : 0
          };
        })
      };
    });

    return {
      version: 2, planId: "v1", rev: old.rev, updatedAt: old.updatedAt, notes: old.notes, notesMt: old.notes ? 1 : 0,
      rules: {
        name: "My plan", startDate: start, speed: speed, breakMin: 10, minChunk: 25, maxChunk: 0,
        mode: r.scheduleMode === "sequential" ? "sequential" : "balanced", alertMin: r.alertMin,
        week: ALL.map(function (d) { return clone(off.indexOf(d) === -1 ? work : d === 5 ? fri : vac); }),
        exceptions: exceptions,
        blocks: list(r.prayers).map(function (p) {
          return { id: uid("b"), name: p.name, start: p.time, dur: num(r.prayerBuffer, 45, 0, 600), days: [] };
        })
      },
      queue: queue, schedule: schedule
    };
  }

  // --- Stories: a big goal whose steps are ordinary tasks with its storyId ---
  /** Tasks as the scheduler should see them: steps take over their story's dates and priority unless they set their own. Stories set aside are left out. */
  function planQueue(state) {
    var byId = {};
    state.stories.forEach(function (s) { byId[s.id] = s; });
    return state.queue.filter(function (q) { return !(byId[q.storyId] && byId[q.storyId].paused); }).map(function (q) {
      var s = byId[q.storyId];
      if (!s) return q;
      return Object.assign({}, q, {
        due: q.due || s.due, from: q.from > s.from ? q.from : s.from, priority: q.priority === "normal" ? s.priority : q.priority
      });
    });
  }
  /** Progress of one story: { steps, stepsDone, mins, minsDone, finish }. */
  function storyProgress(state, id) {
    var credit = {}, p = { steps: 0, stepsDone: 0, mins: 0, minsDone: 0, finish: "" };
    var mine = state.queue.filter(function (q) { return q.storyId === id; });
    mine.forEach(function (q) { credit[q.id] = 0; });
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        if (credit[s.itemId] === undefined) return;
        if (s.done) credit[s.itemId] += s.credit; else p.finish = d.date;
      });
    });
    mine.forEach(function (q) {
      p.steps++;
      p.mins += q.min1x;
      p.minsDone += Math.min(q.min1x, credit[q.id]);
      if (credit[q.id] >= q.min1x - 3) p.stepsDone++;
    });
    return p;
  }
  /** Splits a total into equal steps of at least 5 minutes that add up exactly; returns quick-add lines. */
  function splitEvenly(total, parts) {
    parts = Math.max(1, Math.min(200, Math.floor(total / 5), Math.round(parts) || 1));
    var out = [];
    for (var i = 0; i < parts; i++) {
      out.push("Part " + (i + 1) + " " + E.fmtDuration(Math.round(total * (i + 1) / parts) - Math.round(total * i / parts)).replace(" ", ""));
    }
    return out;
  }

  /** True for a plan nobody has put anything into yet. */
  function isBlank(state) { return !state.queue.length && !state.schedule.length && !state.stories.length && !state.notes && !state.rules.routines.length && !state.rules.habits.length; }

  // --- Sync ---
  function isNewer(a, b) { return a.rev !== b.rev ? a.rev > b.rev : a.updatedAt > b.updatedAt; }

  /**
   * Combines two normalized states of the same plan. The newer one (rev, then updatedAt) supplies the plan. Tasks, settings,
   * events and finished sessions each count by their own newest change (see shared.js), and so do comments and the notes.
   * Returns { state, changed: local must update, push: cloud must update }.
   */
  function merge(local, remote, now) {
    var C = window.PlannerShared;
    // The same stamp nearly always means the same plan, but two devices can save in the same millisecond: still look for news.
    var tie = local.rev === remote.rev && local.updatedAt === remote.updatedAt, localWins = tie || isNewer(local, remote);
    var out = clone(localWins ? local : remote), other = localWins ? remote : local;
    var comments = {}, added = false;
    other.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (!s.done) comments[s.id] = s; }); });
    out.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        var o = comments[s.id];
        if (o && !s.done && o.mt > s.mt) { s.comment = o.comment; s.mt = o.mt; added = true; }
      });
    });
    var news = C.give(other, out);
    if (news.moved) out.dirty = true; // lay out again: that time is taken or free, and lengths may differ
    Object.keys(other.history).forEach(function (d) {
      if (!out.history[d]) { out.history[d] = clone(other.history[d]); added = true; }
    });
    if (other.notesMt > out.notesMt) { out.notes = other.notes; out.notesMt = other.notesMt; added = true; }
    added = added || news.moved;
    if (tie && !added && !news.any && !C.ahead(local, remote)) return { state: local, changed: false, push: false };
    // On a tie only facts can differ. If this side has nothing newer, the other one already has the result.
    var push = tie ? C.ahead(out, remote) : localWins || added;
    if (added && push) { out.rev = Math.max(local.rev, remote.rev) + 1; out.updatedAt = now; }
    return { state: out, changed: !localWins || added || news.any, push: push };
  }

  /** Accepts YYYY-MM-DD, today, tomorrow or a weekday name (the next one). Returns "" if not a date. */
  function parseDate(text, today) {
    var s = str(text).trim().toLowerCase();
    if (isIso(s)) return s;
    if (s === "today") return today;
    if (s === "tomorrow") return E.addDays(today, 1);
    var wd = s.length < 3 ? -1 : ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].findIndex(function (d) { return d.indexOf(s) === 0; });
    return wd === -1 ? "" : E.addDays(today, (wd - E.isoWeekday(today) + 7) % 7 || 7);
  }

  /**
   * "Write report 1h 30m #work !high due:friday from:tomorrow https://…", or "Clean Code 464 pages".
   * ctx: { rules, today, track, clock }. clock: also read 12:34 as minutes:seconds and 1:02:03 as h:mm:ss.
   */
  function parseQuickAdd(text, ctx) {
    var o = { track: ctx.track || "General", min1x: 0 };
    var s = " " + text + " ";
    function take(re, fn) {
      s = s.replace(re, function (all, value) { return fn(value) === false ? all : " "; });
    }
    take(/\s(https?:\/\/\S+)(?=\s)/i, function (v) { o.link = v; o.kind = "link"; });
    take(/\s#([^\s#]+)(?=\s)/, function (v) { o.track = v; });
    take(/\s!(high|low)(?=\s)/i, function (v) { o.priority = v.toLowerCase(); });
    ["due", "from"].forEach(function (k) {
      take(new RegExp("\\s" + k + ":(\\S+)(?=\\s)", "i"), function (v) {
        var d = parseDate(v, ctx.today);
        if (!d) return false;
        o[k] = d;
      });
    });
    take(/\s\(?(\d+)\s*(?:pages|pgs?|pp)\)?(?=\s)/i, function (v) { o.min1x = v * ctx.rules.minPerPage; o.kind = "book"; });
    if (ctx.clock) take(/\s[(\[]?(\d+(?::\d\d){1,2})[)\]]?(?=\s)/, function (v) {
      var p = v.split(":").map(Number);
      o.min1x = p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60;
      if (!o.kind || o.kind === "link") o.kind = "video";
    });
    take(/\s\(?(\d+(?:\.\d+)?h(?:\s*\d+m)?|\d+m(?:in)?)\)?(?=\s)/i, function (v) { o.min1x = E.parseDuration(v); });
    o.title = s.replace(/\s+/g, " ").trim() || (o.link ? o.link.replace(/^https?:\/\//i, "") : "");
    if (!o.title) return null;
    if (ctx.clock) o.guessed = !o.min1x;
    o.min1x = o.min1x || ctx.rules.defaultMin;
    return newTask(o);
  }

  // --- Calendar export (RFC 5545, floating local times) ---
  function icsText(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  }
  function fold(line) {
    var out = "", bytes = 0;
    Array.from(line).forEach(function (ch) {
      var c = ch.codePointAt(0), n = c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4;
      if (bytes + n > 73) { out += "\r\n "; bytes = 1; }
      out += ch; bytes += n;
    });
    return out;
  }
  function toICS(state, now) {
    function stamp(date, at) {
      return E.addDays(date, Math.floor(at / 1440)).replace(/-/g, "") + "T" + E.fmtTime(at).replace(":", "") + "00";
    }
    var utc = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    var alert = Math.round(state.rules.alertMin);
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Time Planner//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:" + icsText(state.rules.name)];
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        if (s.done) return;
        lines.push("BEGIN:VEVENT", "UID:" + icsText(s.id + "-" + state.planId) + "@timeplanner", "DTSTAMP:" + utc,
          "DTSTART:" + stamp(d.date, s.at), "DTEND:" + stamp(d.date, s.at + s.dur),
          "SUMMARY:" + icsText(s.title), "CATEGORIES:" + icsText(s.track));
        var desc = [s.note, s.comment].filter(Boolean).join("\n");
        if (desc) lines.push("DESCRIPTION:" + icsText(desc));
        lines.push("BEGIN:VALARM", "TRIGGER:-PT" + alert + "M", "ACTION:DISPLAY", "DESCRIPTION:" + icsText(s.title), "END:VALARM", "END:VEVENT");
      });
    });
    // Routines with a time, for the next 60 days. Spelled out per day, because prayer times move.
    for (var i = 0, day = E.dateToIso(now); i < 60; i++, day = E.addDays(day, 1)) {
      window.PlannerRoutines.busy(day, state.rules).forEach(function (x) {
        if (window.PlannerRoutines.status(x.routine, day) === 1) return;
        lines.push("BEGIN:VEVENT", "UID:" + icsText(x.routine.id + "-" + day + "-" + state.planId) + "@timeplanner", "DTSTAMP:" + utc,
          "DTSTART:" + stamp(day, x.start), "DTEND:" + stamp(day, x.end), "SUMMARY:" + icsText(x.routine.title), "CATEGORIES:" + icsText(x.routine.track),
          "BEGIN:VALARM", "TRIGGER:-PT" + alert + "M", "ACTION:DISPLAY", "DESCRIPTION:" + icsText(x.routine.title), "END:VALARM", "END:VEVENT");
      });
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  return {
    TEMPLATES: TEMPLATES, ROUTINE_PRESETS: ROUTINE_PRESETS, newRoutine: newRoutine, newHabit: newHabit, newPeriod: newPeriod, uid: uid, clone: clone, defaultRules: defaultRules, emptyState: emptyState,
    presetBlocks: presetBlocks, newTask: newTask, isBlank: isBlank, planQueue: planQueue, storyProgress: storyProgress, splitEvenly: splitEvenly, parseDate: parseDate, normalize: normalize, merge: merge, parseQuickAdd: parseQuickAdd, toICS: toICS
  };
})();
