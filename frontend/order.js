/* Big changes: another order of the subjects (stories), and setting one aside. Pure functions, no page and no storage.
 *
 * What comes first is decided by priority, then due date, then the place in the list. So a new order has to deal these out
 * again, or nothing would happen: priorities stay with the place, and due dates follow the work. Everything is tried on a
 * copy, so the user sees what it leads to before anything changes. */
window.PlannerOrder = (function () {
  var E = window.PlannerEngine, S = window.PlannerStore, A = window.PlannerAdapt;
  var RANK = { high: 0, normal: 1, low: 2 };
  var SPARE = 7, DONE = 3; // days between the end of the work and a date it never had; minutes that count as finished

  function days(a, b) { return Math.round((E.isoToDate(b) - E.isoToDate(a)) / 864e5); }

  /**
   * The stories with open work, as the planner takes them: { order, dated, paused }, each a list of
   * { id, title, color, priority, due, from, firm, steps, mins: left, start, finish }.
   * dated: every open step has its own first day, such as a weekly review, so its place in the order means nothing.
   */
  function list(state) {
    var credit = {}, when = {}, of = {}, out = { order: [], dated: [], paused: [] };
    state.queue.forEach(function (q) { of["$" + q.id] = q.storyId; });
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        var story = of["$" + s.itemId];
        if (s.done) credit["$" + s.itemId] = (credit["$" + s.itemId] || 0) + s.credit;
        else if (story) (when["$" + story] = when["$" + story] || { start: d.date }).finish = d.date;
      });
    });
    var rows = state.stories.map(function (s) {
      var open = state.queue.filter(function (q) { return q.storyId === s.id && q.min1x - (credit["$" + q.id] || 0) > DONE; }), w = when["$" + s.id] || {};
      return {
        id: s.id, title: s.title, color: s.color, priority: s.priority, due: s.due, from: s.from, firm: s.firm, steps: open.length,
        mins: Math.round(open.reduce(function (a, q) { return a + q.min1x - (credit["$" + q.id] || 0); }, 0)), start: w.start || "", finish: w.finish || "",
        kind: s.paused ? "paused" : open.length && open.every(function (q) { return q.from; }) ? "dated" : "order", at: open.length ? state.queue.indexOf(open[0]) : 0
      };
    }).filter(function (x) { return x.steps; });
    rows.sort(function (a, b) { return RANK[a.priority] - RANK[b.priority] || (a.due || "9999").localeCompare(b.due || "9999") || a.at - b.at; })
      .forEach(function (x) { out[x.kind].push(x); delete x.kind; delete x.at; });
    return out;
  }

  /** Puts the entries that belong to `ids` in that order, in the places they had together. Everything else stays where it is. */
  function deal(all, ids, idOf) {
    var places = [], by = {};
    all.forEach(function (x, i) {
      var id = idOf(x);
      if (ids.indexOf(id) === -1) return;
      places.push(i);
      (by["$" + id] = by["$" + id] || []).push(x);
    });
    [].concat.apply([], ids.map(function (id) { return by["$" + id] || []; })).forEach(function (x, i) { all[places[i]] = x; });
  }
  function end(state) {
    var last = "";
    state.schedule.forEach(function (d) { if (d.slots.some(function (s) { return s.itemId && !s.done; })) last = d.date; });
    return last;
  }

  /**
   * Tries a change. want: { ids: the stories in the wanted order, paused: { id: true or false }, firm: { id: true or false } };
   * what is missing stays as it is. Dates move only for stories whose place changed, and for others when one would pass them.
   * Returns { state: the plan after it, laid out, rows: as from list() with was: { start, finish, due }, moved: rows with another
   * date, late: the dates that no longer fit but did before, stuck: titles that will not follow the wish, end, wasEnd }.
   */
  function arrange(state, want, opts) {
    var now = A.laid(state, opts), copy = S.clone(state), was = {}, before = list(now), byId = {};
    before.order.concat(before.dated, before.paused).forEach(function (x) { was[x.id] = { start: x.start, finish: x.finish, due: x.due }; });
    copy.stories.forEach(function (s) {
      byId[s.id] = s;
      if (want.paused && s.id in want.paused) s.paused = !!want.paused[s.id];
      if (want.firm && s.id in want.firm) s.firm = !!want.firm[s.id];
    });
    var usual = list(copy).order.map(function (x) { return x.id; }), ids = (want.ids || usual).filter(function (id) { return usual.indexOf(id) !== -1; });
    ids = ids.concat(usual.filter(function (id) { return ids.indexOf(id) === -1; }));
    var lo = ids.findIndex(function (id, i) { return id !== usual[i]; }), hi = ids.length - 1;
    if (lo !== -1) {
      while (ids[hi] === usual[hi]) hi--;
      deal(copy.queue, ids, function (q) { return q.storyId; });
      deal(copy.stories, ids, function (s) { return s.id; });
      var ranks = ids.map(function (id) { return byId[id].priority; }).sort(function (a, b) { return RANK[a] - RANK[b]; });
      ids.forEach(function (id, i) { byId[id].priority = ranks[i]; });
      dates(copy, ids, byId, lo, hi, was, opts);
    }
    copy = A.laid(copy, opts);
    copy.dirty = false;
    var after = list(copy), out = { state: copy, rows: after, moved: [], late: [], stuck: [], end: end(copy), wasEnd: end(now) }, missed = {};
    A.late(now).forEach(function (x) { missed[x.id] = true; });
    after.order.concat(after.dated, after.paused).forEach(function (x) { x.was = was[x.id]; if (x.was && x.due !== x.was.due) out.moved.push(x); });
    out.late = A.late(copy).filter(function (x) { return !missed[x.id]; });
    var got = after.order.map(function (x) { return x.id; });
    after.order.forEach(function (x) {
      var place = ids.indexOf(x.id);
      // One that was wanted later stands before it, and that is not because it was wanted there
      if (ids.slice(place + 1).some(function (id) { return got.indexOf(id) < got.indexOf(x.id); })) out.stuck.push(x.title);
    });
    return out;
  }

  /** New due dates for the stories between lo and hi: the end of the work in the new order, plus the days it had to spare. */
  function dates(copy, ids, byId, lo, hi, was, opts) {
    var due = {}, finish = {}, trial = S.clone(copy);
    trial.stories.forEach(function (s) { if (ids.indexOf(s.id) !== -1) s.due = ""; }); // now the place in the list decides
    list(A.laid(trial, opts)).order.forEach(function (x) { finish[x.id] = x.finish; });
    function group(id) { return byId[id].priority; }
    var last = "", cap = "";
    ids.forEach(function (id, i) {
      var s = byId[id], old = was[id] || {}, next = ids.slice(i + 1).some(function (x) { return byId[x].due && group(x) === group(id); });
      if (i && group(ids[i - 1]) !== group(id)) last = "";
      due[id] = s.due;
      if (!s.firm || !s.due) {
        // Without a date it would wait for everything that has one, so it needs one to go ahead, also when only the others moved.
        if (finish[id] && (s.due ? i >= lo && i <= hi : next)) due[id] = E.addDays(finish[id], s.due && old.finish ? Math.max(0, days(old.finish, s.due)) : SPARE);
        if (due[id] && due[id] < last) due[id] = last;
      }
      last = due[id] || last;
    });
    ids.slice().reverse().forEach(function (id, i, all) {
      if (i && group(all[i - 1]) !== group(id)) cap = "";
      if (cap && due[id] > cap && !(byId[id].firm && byId[id].due)) due[id] = cap; // the same date is enough: then the list decides
      cap = due[id] || cap;
    });
    ids.forEach(function (id) { byId[id].due = due[id]; });
  }

  /** Writes a tried change into the plan. It has to be laid out again afterwards. */
  function apply(state, plan) {
    state.stories = S.clone(plan.state.stories);
    state.queue = S.clone(plan.state.queue);
  }

  return { list: list, arrange: arrange, apply: apply };
})();
