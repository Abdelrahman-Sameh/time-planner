/* The hours of a date: the usual week, special times of the year, and changes for one day. Pure functions, no DOM.
 *
 * Three layers, the most specific one wins:
 *   rules.days[date]   { on, start, end, budget, extra } for one day only: a day off, extra time
 *   rules.periods      annual leave, Ramadan, the Eids and the user's own events; of two that overlap the shorter one counts
 *   rules.week[0..6]   the usual week, Sunday first: { on, start, end, budget }
 *
 * A period is { id, kind, name, from, to, hours, week, days, first }:
 *   kind    "leave" or "event", with dates the user enters, or an occasion whose dates are worked out from the Islamic
 *           calendar: "ramadan", "fitr", "adha"
 *   hours   "off" (nothing is planned), "usual" (as in any other week) or "own" (its own `week`)
 *   days    how many days an Eid lasts
 *   first   corrections after the sighting of the moon: { 1448: "2027-02-09" }
 */
window.PlannerDays = (function () {
  var DAY = 1440;
  var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var OCCASIONS = {
    ramadan: { name: "Ramadan", hours: "usual", days: 0 },
    fitr: { name: "Eid al-Fitr", hours: "off", days: 3 },
    adha: { name: "Arafah and Eid al-Adha", hours: "off", days: 5 }
  };
  /* Islamic year, 1 Ramadan, 1 Shawwal (Eid al-Fitr), 9 Dhu al-Hijjah (Arafah), from the Umm al-Qura calendar.
   * The day announced in a country can be one earlier or later, so the app calls these dates expected. */
  var YEARS = [
    [1447, "2026-02-18", "2026-03-20", "2026-05-26"], [1448, "2027-02-08", "2027-03-09", "2027-05-15"], [1449, "2028-01-28", "2028-02-26", "2028-05-04"],
    [1450, "2029-01-16", "2029-02-14", "2029-04-23"], [1451, "2030-01-05", "2030-02-04", "2030-04-12"], [1452, "2030-12-26", "2031-01-24", "2031-04-01"],
    [1453, "2031-12-16", "2032-01-14", "2032-03-21"], [1454, "2032-12-04", "2033-01-03", "2033-03-11"], [1455, "2033-11-23", "2033-12-23", "2034-02-28"],
    [1456, "2034-11-12", "2034-12-12", "2035-02-18"], [1457, "2035-11-01", "2035-12-01", "2036-02-07"], [1458, "2036-10-21", "2036-11-19", "2037-01-26"],
    [1459, "2037-10-10", "2037-11-09", "2038-01-15"], [1460, "2038-09-30", "2038-10-29", "2039-01-04"], [1461, "2039-09-19", "2039-10-19", "2039-12-25"],
    [1462, "2040-09-08", "2040-10-07", "2040-12-14"], [1463, "2041-08-28", "2041-09-27", "2041-12-03"], [1464, "2042-08-17", "2042-09-16", "2042-11-22"],
    [1465, "2043-08-06", "2043-09-05", "2043-11-11"], [1466, "2044-07-26", "2044-08-24", "2044-10-31"], [1467, "2045-07-16", "2045-08-14", "2045-10-20"],
    [1468, "2046-07-05", "2046-08-04", "2046-10-10"], [1469, "2047-06-25", "2047-07-24", "2047-09-29"], [1470, "2048-06-13", "2048-07-13", "2048-09-18"],
    [1471, "2049-06-02", "2049-07-02", "2049-09-07"], [1472, "2050-05-22", "2050-06-21", "2050-08-27"], [1473, "2051-05-12", "2051-06-10", "2051-08-16"],
    [1474, "2052-04-30", "2052-05-30", "2052-08-05"], [1475, "2053-04-20", "2053-05-19", "2053-07-25"], [1476, "2054-04-09", "2054-05-09", "2054-07-15"],
    [1477, "2055-03-30", "2055-04-28", "2055-07-04"], [1478, "2056-03-18", "2056-04-16", "2056-06-23"]
  ];
  var COLUMN = { ramadan: 1, fitr: 2, adha: 3 };

  function E() { return window.PlannerEngine; } // loaded after this file
  function apart(a, b) { return Math.round((E().isoToDate(b) - E().isoToDate(a)) / 864e5); }
  /** Grows with the date, by about one a day. Good enough to tell near from far without a calendar. */
  function rough(iso) { return +iso.slice(0, 4) * 372 + +iso.slice(5, 7) * 31 + +iso.slice(8); }
  var ROUGH = YEARS.map(function (row) { return row.map(function (x) { return typeof x === "string" ? rough(x) : x; }); });

  /** When an occasion falls in one Islamic year: { from, to, year }. Ramadan ends the day before the Eid. */
  function inYear(kind, row, periods) {
    function first(k) {
      var p = periods.find(function (x) { return x.kind === k; });
      return p && p.first && p.first[row[0]] || row[COLUMN[k]];
    }
    var p = periods.find(function (x) { return x.kind === kind; }), days = p && p.days || OCCASIONS[kind].days, from = first("adha");
    if (kind !== "adha") {
      var ramadan = first("ramadan"), eid = first("fitr"), n = apart(ramadan, eid);
      if (n < 29 || n > 30) eid = E().addDays(ramadan, n < 29 ? 29 : 30); // a month has 29 or 30 days
      if (kind === "ramadan") return { from: ramadan, to: E().addDays(eid, -1), year: row[0] };
      from = eid;
    }
    return { from: from, to: E().addDays(from, days - 1), year: row[0] };
  }

  /** The dates of a period, or for an occasion the current or next ones: { from, to, year }. Null after the last known year. */
  function dates(p, rules, today) {
    if (!OCCASIONS[p.kind]) return { from: p.from, to: p.to, year: 0 };
    for (var i = 0; i < YEARS.length; i++) {
      if (YEARS[i][COLUMN[p.kind]].slice(0, 4) < today.slice(0, 4) - 1) continue;
      var r = inYear(p.kind, YEARS[i], rules.periods);
      if (r.to >= today) return r;
    }
    return null;
  }

  /** The period a date belongs to, or null. Of two that overlap the shorter one counts, such as a trip during the leave. */
  function periodOn(iso, rules) {
    var best = null, least = Infinity, near = rough(iso);
    (rules.periods || []).forEach(function (p) {
      var r = p;
      if (OCCASIONS[p.kind]) {
        var c = COLUMN[p.kind], i = ROUGH.findIndex(function (row) { return near >= row[c] - 8 && near <= row[c] + 45; });
        if (i === -1) return;
        r = inYear(p.kind, YEARS[i], rules.periods);
      }
      if (iso < r.from || iso > r.to) return;
      var n = apart(r.from, r.to);
      if (n < least) { best = p; least = n; }
    });
    return best;
  }
  /** Prayers take longer in Ramadan, whatever else is going on. */
  function isRamadan(iso, rules) {
    var p = (rules.periods || []).filter(function (x) { return x.kind === "ramadan" || x.kind === "fitr"; });
    if (!p.some(function (x) { return x.kind === "ramadan"; })) return false;
    var hit = periodOn(iso, { periods: p });
    return !!hit && hit.kind === "ramadan";
  }

  /**
   * The working window of a date: { on, start, end, budget, label, special, kind }. Times are minutes, and `end` passes
   * 1440 when the hours run past midnight. special: not an ordinary week, so it says nothing about one.
   */
  function dayPlan(iso, rules) {
    var wd = E().isoWeekday(iso), usual = rules.week[wd], p = periodOn(iso, rules), one = rules.days && rules.days[iso];
    var src = one || (p && p.hours === "own" ? p.week[wd] : usual), on = src.on && (!!one || !p || p.hours !== "off");
    var start = E().toMin(src.start), end = E().toMin(src.end), budget = src.budget, special = src !== usual || on !== !!usual.on;
    if (end <= start) end += DAY;
    if (!special && rules.load) budget = Math.round(budget * rules.load[wd] / 5) * 5; // learned, see adapt.js
    if (on && rules.boost && rules.boost.mins > 0 && iso <= rules.boost.until) { // extra time to meet a due date
      budget += rules.boost.mins;
      end = Math.min(start + DAY - 1, end + rules.boost.mins);
    }
    return {
      on: !!on, start: start, end: end, budget: budget, special: special, kind: one ? "day" : p ? p.kind : "",
      label: one ? (!one.on ? "Day off" : one.extra ? "Extra time" : "Changed hours") : p ? p.name : ""
    };
  }

  // --- For showing hours ---
  /** Weekdays with the same hours together: [{ days, start, end, budget }], from the first day of the week on. Days off are
   *  left out. `apart` lists weekdays that get a group of their own: { 6: true }. */
  function groups(week, weekStart, apart) {
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = (i + (weekStart || 0)) % 7, w = week[d];
      if (!w.on) continue;
      var same = !(apart && apart[d]) && out.find(function (g) { return !g.apart && g.start === w.start && g.end === w.end && g.budget === w.budget; });
      if (same) same.days.push(d); else out.push({ days: [d], start: w.start, end: w.end, budget: w.budget, apart: !!(apart && apart[d]) });
    }
    return out;
  }
  /** [0,1,2,3,4] reads "Sun–Thu", [5,6] reads "Fri, Sat". */
  function spell(days, weekStart) {
    if (days.length === 7) return "Every day";
    var runs = [];
    for (var i = 0; i < 7; i++) {
      var d = (i + (weekStart || 0)) % 7;
      if (days.indexOf(d) === -1) continue;
      var last = runs[runs.length - 1];
      if (last && last.next === i) { last.list.push(d); last.next++; } else runs.push({ list: [d], next: i + 1, start: i });
    }
    // Friday and Saturday belong together, also when the week starts on Saturday
    if (runs.length > 1 && runs[0].start === 0 && runs[runs.length - 1].next === 7) runs[0].list = runs.pop().list.concat(runs[0].list);
    return runs.map(function (r) {
      var n = r.list.map(function (d) { return DAY_NAMES[d]; });
      return n.length > 2 ? n[0] + "–" + n[n.length - 1] : n.join(", ");
    }).join(", ");
  }

  return {
    OCCASIONS: OCCASIONS, YEARS: YEARS, DAY_NAMES: DAY_NAMES,
    dayPlan: dayPlan, periodOn: periodOn, isRamadan: isRamadan, dates: dates, groups: groups, spell: spell
  };
})();
