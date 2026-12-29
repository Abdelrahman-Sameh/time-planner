/* Habits to stop: what the user wants to do less, or not at all. Pure functions, no page and no storage.
 *
 * A habit lives in rules.habits. `from` and `t` are the last time before the user began to count: a date and a minute of that day. Its log has one entry
 * for each time it happened: log[ID] = { date, t: minute of the day, why, mt: time of the edit, off: true if it was removed }.
 * Removed entries stay, so that an old copy on another device cannot bring them back. Habits never touch the schedule.
 * An entry with `won` is the opposite: the urge came and the user resisted. With `limit`, the aim is less, not never. */
window.PlannerHabits = (function () {
  var DAY = 1440, WINDOW = 180; // minutes: how long a "usual time" may be
  function E() { return window.PlannerEngine; } // loaded after this file

  function minutes(a, b) { return Math.round((E().isoToDate(b.date) - E().isoToDate(a.date)) / 864e5) * DAY + b.t - a.t; }

  /** Every time it happened, the oldest first: [{ id, date, t, why }]. */
  function times(h) { return entries(h, false); }
  /** Every time the user resisted. */
  function wins(h) { return entries(h, true); }
  function entries(h, won) {
    return Object.keys(h.log).filter(function (id) { return !h.log[id].off && !!h.log[id].won === won; })
      .map(function (id) { var e = h.log[id]; return { id: id, date: e.date, t: e.t, why: e.why }; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.t - b.t || (a.id < b.id ? -1 : 1); });
  }

  /**
   * now: minute of the day. Returns { mins: since the last time, since: that time, last: the last entry or null,
   * best: the longest time without it before the present one (0 if there is none), count: in total,
   * month: in the last 30 days, before: in the 30 days before those, or -1 if counting began later }.
   */
  function stats(h, today, now) {
    var list = times(h), best = 0, points = list.concat({ date: h.from, t: h.t }).sort(function (a, b) { return minutes(b, a); });
    for (var i = 1; i < points.length; i++) best = Math.max(best, minutes(points[i - 1], points[i]));
    function within(from, to) { return list.filter(function (e) { return e.date > E().addDays(today, -from) && e.date <= E().addDays(today, -to); }).length; }
    return {
      mins: Math.max(0, minutes(points[points.length - 1], { date: today, t: now })), since: points[points.length - 1], last: list[list.length - 1] || null, best: best, count: list.length,
      month: within(30, 0), before: points[0].date <= E().addDays(today, -59) ? within(60, 30) : -1
    };
  }

  /** "12 days", "5 hours" or "under 1 hour". */
  function span(mins) {
    var n = Math.floor(mins / (mins < DAY ? 60 : DAY)), unit = mins < DAY ? "hour" : "day";
    return n ? n + " " + unit + (n === 1 ? "" : "s") : "under 1 hour";
  }

  /**
   * When and why it mostly happens, from the last 90 days: { time: { from, to, n } or null, why: { text, n } or null, of }.
   * Says nothing before there are 4 entries, or when they are spread out.
   */
  function pattern(h, today) {
    var list = times(h).filter(function (e) { return e.date > E().addDays(today, -90); }), out = { time: null, why: null, of: list.length }, reasons = {};
    if (list.length < 4) return out;
    list.forEach(function (first) {
      var late = 0, n = 0;
      list.forEach(function (e) { // the clock is a circle: 00:30 comes 60 minutes after 23:30
        var after = (e.t - first.t + DAY) % DAY;
        if (after <= WINDOW) { n++; late = Math.max(late, after); }
      });
      if (n * 2 > list.length && (!out.time || n > out.time.n || (n === out.time.n && late < out.time.long))) out.time = { from: first.t, to: (first.t + late) % DAY, n: n, long: late };
    });
    if (out.time) out.time = { from: Math.floor(out.time.from / 30) * 30, to: Math.ceil(out.time.to / 30) * 30 % DAY, n: out.time.n };
    list.forEach(function (e) {
      var key = "$" + e.why.toLowerCase();
      if (!e.why) return;
      reasons[key] = reasons[key] || { text: e.why, n: 0 };
      reasons[key].n++;
      if (reasons[key].n >= 3 && (!out.why || reasons[key].n > out.why.n)) out.why = reasons[key];
    });
    return out;
  }

  /** True shortly before and during its usual time. */
  function risky(h, today, now) {
    var p = pattern(h, today).time;
    if (!p) return false;
    var start = p.from - 30, long = (p.to - p.from + DAY) % DAY + 30;
    return (now - start + DAY) % DAY <= long;
  }

  /** How often it happened on a date. */
  function on(h, iso) { return Object.keys(h.log).filter(function (id) { return h.log[id].date === iso && !h.log[id].off && !h.log[id].won; }).length; }

  /** For a habit with a limit: { used, limit, per, over }, counted for today or this week. Null without one. */
  function budget(h, today, weekStart) {
    if (!h.limit) return null;
    var used = 0, first = h.per === "week" ? window.PlannerRoutines.weekOf(today, weekStart) : today;
    for (var d = first; d <= today; d = E().addDays(d, 1)) used += on(h, d);
    return { used: used, limit: h.limit, per: h.per, over: used > h.limit };
  }
  /** How many of the last 30 days, or 8 weeks, stayed within the limit: { good, of }. Only whole ones since counting began. */
  function kept(h, today, weekStart) {
    var out = { good: 0, of: 0 }, step = h.per === "week" ? 7 : 1, first = h.per === "week" ? window.PlannerRoutines.weekOf(today, weekStart) : today;
    for (var i = 1; h.limit && i <= (step === 7 ? 8 : 30); i++) {
      var from = E().addDays(first, -i * step), n = 0;
      if (from < h.from) break;
      for (var k = 0; k < step; k++) n += on(h, E().addDays(from, k));
      out.of++;
      if (n <= h.limit) out.good++;
    }
    return out;
  }
  /** The next round number of days without it: { days, left: minutes until then }. After a year, every further year. */
  function goal(mins) {
    var days = [1, 3, 7, 14, 30, 60, 90, 180, 365].find(function (d) { return mins < d * DAY; }) || Math.ceil((mins + 1) / DAY / 365) * 365;
    return { days: days, left: days * DAY - mins };
  }

  /** The last `weeks` weeks for a picture, week by week: [{ date, n }], n: how often, or -1 until counting began and after today. */
  function weeks(h, today, count, weekStart) {
    var n = {}, list = times(h), start = list.length && list[0].date < h.from ? list[0].date : h.from, first = E().addDays(window.PlannerRoutines.weekOf(today, weekStart), -7 * (count - 1)), out = [];
    list.forEach(function (e) { n[e.date] = (n[e.date] || 0) + 1; });
    for (var i = 0; i < count * 7; i++) {
      var d = E().addDays(first, i);
      out.push({ date: d, n: n[d] || (d < start || d === h.from || d > today ? -1 : 0) });
    }
    return out;
  }

  /** What led to it, for the buttons: the user's own words first, the most frequent one first. */
  function reasons(h, usual) {
    var n = {}, own = [];
    times(h).forEach(function (e) { if (e.why) { if (!n["$" + e.why]) own.push(e.why); n["$" + e.why] = (n["$" + e.why] || 0) + 1; } });
    own.sort(function (a, b) { return n["$" + b] - n["$" + a]; });
    return own.concat(usual.filter(function (w) { return own.indexOf(w) === -1; })).slice(0, 7);
  }

  return { times: times, wins: wins, budget: budget, kept: kept, goal: goal, stats: stats, span: span, pattern: pattern, risky: risky, on: on, weeks: weeks, reasons: reasons };
})();
