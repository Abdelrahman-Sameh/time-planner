/* Routines: things that repeat daily, weekly, monthly or yearly. Pure functions, no DOM and no storage.
 *
 * A routine lives in rules.routines and carries its own log, one entry per date:
 * { v: 1 done | -1 skipped | 0 neither, t: minute of the day it was ticked or -1, mt: time of the edit }.
 * Routines with a time are busy time for the scheduler (see blocksFor); the others are a checklist. */
window.PlannerRoutines = (function () {
  var DAY = 1440;
  var PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
  var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function E() { return window.PlannerEngine; } // loaded after this file

  function status(r, iso) { return r.log[iso] ? r.log[iso].v : 0; }
  function weekOf(iso, weekStart) { return E().addDays(iso, -((E().isoWeekday(iso) - (weekStart || 0) + 7) % 7)); }
  function lastDay(iso) { return new Date(+iso.slice(0, 4), +iso.slice(5, 7), 0).getDate(); }

  /** True if the routine belongs on this date. */
  function due(r, iso, rules) {
    if (r.paused || (r.from && iso < r.from) || (r.until && iso > r.until)) return false;
    var day = +iso.slice(8);
    if (r.repeat === "month") return day === Math.min(r.monthDay, lastDay(iso));
    if (r.repeat === "year") return !!r.from && iso.slice(5, 7) === r.from.slice(5, 7) && day === Math.min(+r.from.slice(8), lastDay(iso));
    if (r.repeat === "times") {
      var first = weekOf(iso, rules.weekStart), done = 0;
      for (var i = 0; i < 7; i++) {
        var d = E().addDays(first, i);
        if (d !== iso && status(r, d) === 1) done++;
      }
      return done < r.count;
    }
    return !r.days.length || r.days.indexOf(E().isoWeekday(iso)) !== -1;
  }

  /** Rare routines are not lost when their day is missed: they stay on the list for a while. Returns the missed date or "". */
  function overdue(r, today, rules) {
    var reach = r.repeat === "month" || r.repeat === "year" ? 14 : r.repeat === "days" && r.days.length === 1 ? 6 : 0;
    for (var i = 1; i <= reach; i++) {
      var d = E().addDays(today, -i);
      if (due(r, d, rules)) return status(r, d) ? "" : d;
    }
    return "";
  }

  /** The routines of a date that have a time, in order: { routine, start, end }. */
  function timed(iso, rules) {
    var list = (rules.routines || []).filter(function (r) { return r.when !== "any" && r.repeat !== "times" && status(r, iso) !== -1 && due(r, iso, rules); });
    if (!list.length) return [];
    var ramadan = window.PlannerDays.isRamadan(iso, rules), prayers = window.PlannerPrayer.forDate(iso, rules.prayer, ramadan);
    var anchors = prayers.length ? prayers : window.PlannerPrayer.forDate(iso, Object.assign({}, rules.prayer, { on: true }), ramadan);
    var taken = prayers.map(function (p) { return { start: p.start, end: p.end }; });
    return list.map(function (r) {
      var p = r.when !== "time" && anchors.find(function (x) { return x.key === r.when || (r.when === "dhuhr" && x.key === "jumuah"); });
      return { routine: r, start: p ? p.end : E().toMin(r.start) };
    }).sort(function (a, b) { return a.start - b.start; }).map(function (x) {
      // It waits for prayers and earlier routines. Only one longer than 3 hours may run over a prayer, or sleep and work would not fit.
      for (var moved = true; moved;) {
        moved = false;
        taken.forEach(function (b) { if (x.start < b.end && b.start < x.start + (x.routine.dur <= 180 ? x.routine.dur : 1)) { x.start = b.end; moved = true; } });
      }
      x.end = x.start + x.routine.dur;
      taken.push({ start: x.start, end: x.end });
      return x;
    });
  }

  /** Time to keep free on a date. A routine that was done before its time gives that time back. */
  function busy(iso, rules) {
    return timed(iso, rules).filter(function (x) {
      var e = x.routine.log[iso];
      return !(e && e.v === 1 && e.t >= 0 && e.t <= x.start);
    });
  }

  /** Everything to show for a date: { routine, date, start, end, done, late }. Untimed ones have start -1 and come last. */
  function agenda(iso, rules, today) {
    var at = {};
    timed(iso, rules).forEach(function (x) { at[x.routine.id] = x; });
    var out = [];
    (rules.routines || []).forEach(function (r) {
      var v = status(r, iso);
      if (v === 1 || (v !== -1 && due(r, iso, rules))) {
        var x = at[r.id];
        out.push({ routine: r, date: iso, start: x ? x.start : -1, end: x ? x.end : -1, done: v === 1, late: false });
      }
      var missed = iso === today && !r.paused && overdue(r, today, rules);
      if (missed) out.push({ routine: r, date: missed, start: -1, end: -1, done: false, late: true });
    });
    return out.sort(function (a, b) { return (a.start < 0 ? 1e6 : a.start) - (b.start < 0 ? 1e6 : b.start); });
  }

  /** The last `days` days up to today: { done, total, streak }. Skipped dates do not count either way. */
  function stats(r, today, rules, days) {
    var s = { done: 0, total: 0, streak: 0 }, open = true, i, d;
    if (r.repeat === "times") {
      for (i = 0; i < 4; i++) {
        var first = E().addDays(weekOf(today, rules.weekStart), -7 * i), n = 0;
        if (r.from && E().addDays(first, 6) < r.from) break;
        for (d = 0; d < 7; d++) if (status(r, E().addDays(first, d)) === 1) n++;
        s.done += Math.min(n, r.count);
        s.total += r.count;
        if (n >= r.count) { if (open) s.streak++; } else if (i) open = false;
      }
      return s;
    }
    for (i = 0; i < days; i++) {
      d = E().addDays(today, -i);
      var v = status(r, d);
      if (v === -1 || !(v === 1 || due(r, d, rules)) || (i === 0 && v === 0)) continue;
      s.total++;
      if (v === 1) { s.done++; if (open) s.streak++; } else open = false;
    }
    return s;
  }

  function describe(r, prayerNames) {
    var date = r.from && E().isoToDate(r.from).toLocaleDateString(undefined, { month: "long", day: "numeric" });
    var often = r.repeat === "month" ? (r.monthDay >= 31 ? "Last day of every month" : "Every month on day " + r.monthDay)
      : r.repeat === "year" ? "Every year on " + date
      : r.repeat === "times" ? r.count + (r.count === 1 ? " time" : " times") + " a week, on any day"
      : r.days.length ? "Every " + r.days.map(function (d) { return DAY_NAMES[d]; }).join(", ") : "Every day";
    if (r.when === "any" || r.repeat === "times") return often + (r.repeat === "times" ? "" : ", any time");
    return often + (r.when === "time" ? " at " + r.start : " after " + (prayerNames[r.when] || r.when)) + ", " + E().fmtDuration(r.dur);
  }

  /**
   * Reads a routine from quick-add text: "Gym 1h every sun,tue at 18:00", "Read 20m daily after fajr",
   * "Pay rent every month on 1", "Call family every week", "Run 3x a week". Returns null if nothing repeats.
   * The rest of the text (length, #category, link) is left for parseQuickAdd: { rest, routine }.
   */
  function parse(text, today) {
    var s = " " + text + " ", o = null, m;
    function take(re) { m = s.match(re); if (m) s = s.replace(re, " "); return m; }
    var dayWord = "(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)";
    if (take(/\s(?:every\s*:?\s*day|daily)(?=\s)/i)) o = { repeat: "days", days: [] };
    else if (take(/\s(\d)\s*(?:x|times)\s*(?:a|per|every)\s*week(?=\s)/i)) o = { repeat: "times", count: Math.min(7, Math.max(1, +m[1])) };
    else if (take(new RegExp("\\severy\\s*:?\\s*(" + dayWord + "(?:\\s*(?:,|and|&)\\s*" + dayWord + ")*)(?=\\s)", "i"))) {
      o = { repeat: "days", days: m[1].toLowerCase().match(/sun|mon|tue|wed|thu|fri|sat/g).map(function (d) { return DAY_NAMES.map(function (n) { return n.toLowerCase(); }).indexOf(d); }).sort() };
    } else if (take(/\s(?:every\s*:?\s*week|weekly)(?=\s)/i)) o = { repeat: "days", days: [E().isoWeekday(today)] };
    else if (take(/\s(?:every\s*:?\s*month|monthly)(?:\s+on\s+(?:day\s+|the\s+)?(\d{1,2})(?:st|nd|rd|th)?)?(?=\s)/i)) o = { repeat: "month", monthDay: Math.min(31, Math.max(1, +(m[1] || today.slice(8)))) };
    else if (take(/\s(?:every\s*:?\s*year|yearly)(?=\s)/i)) o = { repeat: "year" };
    if (!o) return null;
    o.when = "any";
    if (take(/\s(?:at\s*:?\s*)([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i)) { o.when = "time"; o.start = ("0" + m[1]).slice(-2) + ":" + m[2]; }
    else if (take(/\safter\s*:?\s*(fajr|dhuhr|zuhr|asr|maghrib|isha)(?=\s)/i)) o.when = m[1].toLowerCase().replace("zuhr", "dhuhr");
    return { rest: s.trim(), routine: o };
  }

  return { PRAYERS: PRAYERS, status: status, weekOf: weekOf, due: due, overdue: overdue, timed: timed, busy: busy, agenda: agenda, stats: stats, describe: describe, parse: parse };
})();
