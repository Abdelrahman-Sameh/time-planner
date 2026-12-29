/* A week looked back on: what was done, compared with the week before. Pure functions, no page and no storage.
 * Nothing is stored for it: everything is counted from finished sessions, history, routines and habits. */
window.PlannerReview = (function () {
  var E = window.PlannerEngine, R = window.PlannerRoutines, H = window.PlannerHabits;

  function sum(list) { return list.reduce(function (a, b) { return a + b; }, 0); }
  function dates(first) { return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return E.addDays(first, i); }); }

  /** Minutes done and planned on a date. For a day that is over, planned is what stood there in the morning. */
  function day(state, date) {
    var d = state.schedule.find(function (x) { return x.date === date; }), h = state.history[date];
    var work = d ? d.slots.filter(function (s) { return s.itemId; }) : [];
    return {
      date: date, done: d ? sum(work.map(function (s) { return s.done ? s.dur : 0; })) : h ? h.done : 0,
      planned: h && h.closed ? h.planned : sum(work.map(function (s) { return s.dur; }))
    };
  }

  /** Tasks whose last part was done between two dates, and stories that this completed: the stories first, then by date. */
  function finished(state, from, to) {
    var credit = {}, last = {}, done = [], open = {}, stories = {};
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        if (!s.done || !s.itemId) return;
        credit["$" + s.itemId] = (credit["$" + s.itemId] || 0) + s.credit;
        last["$" + s.itemId] = d.date;
      });
    });
    state.queue.forEach(function (q) {
      var on = (credit["$" + q.id] || 0) >= q.min1x - 3 ? last["$" + q.id] : "";
      if (!on) { open["$" + q.storyId] = true; return; }
      if (q.storyId && !(stories["$" + q.storyId] > on)) stories["$" + q.storyId] = on;
      if (on >= from && on <= to) done.push({ title: q.title, date: on, story: false });
    });
    return state.stories.filter(function (s) { var on = stories["$" + s.id]; return on && !open["$" + s.id] && on >= from && on <= to; })
      .map(function (s) { return { title: s.title, date: stories["$" + s.id], story: true }; })
      .concat(done.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }));
  }

  /**
   * The week that begins on `first`. While it is still running, it is compared with the same days of the week before.
   * Returns { from, to, running, days: [{ date, done, planned }], done, before: minutes or -1 if nothing is known,
   * subjects: [{ slot: one of its sessions, mins }], finished, routines: [{ title, done, total }],
   * habits: [{ title, n, before: or -1, won: times resisted }], empty }.
   */
  function week(state, first, today) {
    var all = dates(first), past = all.filter(function (d) { return d <= today; }), old = past.map(function (d) { return E.addDays(d, -7); }), byId = {}, subjects = {};
    state.queue.forEach(function (q) { byId["$" + q.id] = q; });
    var out = { from: first, to: all[6], running: past.length > 0 && past.length < 7 || all[6] === today, days: all.map(function (d) { return day(state, d); }) };
    out.done = sum(out.days.map(function (d) { return d.done; }));

    var start = Object.keys(state.history).concat(state.schedule.filter(function (d) { return d.slots.some(function (s) { return s.done && s.itemId; }); }).map(function (d) { return d.date; })).sort()[0];
    out.before = start && start < first ? sum(old.map(function (d) { return day(state, d).done; })) : -1;

    state.schedule.forEach(function (d) {
      if (d.date < first || d.date > all[6]) return;
      d.slots.forEach(function (s) {
        if (!s.done || !s.itemId) return;
        var q = byId["$" + s.itemId], key = q && q.storyId ? "story " + q.storyId : "track " + s.track;
        subjects[key] = subjects[key] || { slot: s, mins: 0 };
        subjects[key].mins += s.dur;
      });
    });
    out.subjects = Object.keys(subjects).map(function (k) { return subjects[k]; }).sort(function (a, b) { return b.mins - a.mins; });
    out.finished = finished(state, first, all[6]);

    out.routines = state.rules.routines.map(function (r) {
      var ticked = past.filter(function (d) { return R.status(r, d) === 1; }).length;
      var asked = past.filter(function (d) { return R.status(r, d) !== -1 && (R.status(r, d) === 1 || (d !== today && R.due(r, d, state.rules))); }).length;
      if (r.repeat === "times") asked = past.length && !r.paused && !(r.from > all[6]) ? r.count : ticked;
      return { title: r.title, done: ticked, total: Math.max(asked, ticked) };
    }).filter(function (r) { return r.total > 0; });

    function often(h, list) { return sum(list.map(function (d) { return H.on(h, d); })); }
    out.habits = state.rules.habits.filter(function (h) { return h.show && past.length && (h.from <= all[6] || often(h, past)); })
      .map(function (h) { return { title: h.title, n: often(h, past), before: h.from < first ? often(h, old) : -1, won: H.wins(h).filter(function (e) { return past.indexOf(e.date) !== -1; }).length }; });
    out.empty = !out.done && !out.routines.some(function (r) { return r.done; }) && !out.habits.length;
    return out;
  }

  return { week: week };
})();
