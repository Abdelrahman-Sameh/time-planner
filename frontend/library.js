/* The set of plans on this device. Each plan is stored under its own key, next to a small index.
 * Deleted plans leave a marker in the index, so that other synced devices delete them too. */
window.PlannerLibrary = (function () {
  var INDEX = "time_planner_plans", PLAN = "time_planner_plan_";

  /** storage: localStorage, or anything with getItem / setItem / removeItem. */
  function create(storage) {
    function index() {
      try {
        var x = JSON.parse(storage.getItem(INDEX));
        if (x && x.plans && typeof x.plans === "object") return x;
      } catch (e) {}
      return { current: "", plans: {} };
    }
    function saveIndex(x) { storage.setItem(INDEX, JSON.stringify(x)); }

    return {
      INDEX: INDEX,
      key: function (id) { return PLAN + id; },
      index: index,
      /** Plans that are not deleted: [{ id, name }], oldest first. */
      list: function () {
        var p = index().plans;
        return Object.keys(p).filter(function (id) { return !p[id].deleted; })
          .sort(function (a, b) { return (p[a].created || 0) - (p[b].created || 0); })
          .map(function (id) { return { id: id, name: p[id].name }; });
      },
      /** Unvalidated plan data, or null. Throws if the stored text is damaged. */
      read: function (id) { return JSON.parse(storage.getItem(PLAN + id)); },
      /** mt: when the plan was added or restored; only needed when that differs from now. */
      write: function (state, mt) {
        storage.setItem(PLAN + state.planId, JSON.stringify(state)); // first: a full storage must not leave a dangling entry
        var x = index(), e = x.plans[state.planId], name = state.rules.name;
        if (e && !e.deleted && e.name === name && mt === undefined) return;
        if (!e || e.deleted) e = x.plans[state.planId] = { mt: Date.now(), created: Date.now() };
        e.name = name;
        if (mt !== undefined) e.mt = mt;
        saveIndex(x);
      },
      setCurrent: function (id) {
        var x = index();
        if (x.current === id) return;
        x.current = id;
        saveIndex(x);
      },
      remove: function (id, mt) {
        var x = index();
        x.plans[id] = { name: (x.plans[id] || {}).name || "", mt: mt || Date.now(), deleted: true };
        saveIndex(x);
        storage.removeItem(PLAN + id);
      },
      /** Drops a plan without a marker: for an empty plan that was never shared. */
      forget: function (id) {
        var x = index();
        delete x.plans[id];
        saveIndex(x);
        storage.removeItem(PLAN + id);
      }
    };
  }

  /**
   * Plans that look like leftovers: the same name or the same tasks as a plan that was changed later.
   * plans: [{ id, name, tasks, updatedAt, done }]. A copy with more finished sessions than the newest one is never listed.
   */
  function copies(plans) {
    var groups = [];
    plans.forEach(function (p) {
      var same = groups.filter(function (g) { return g.some(function (x) { return x.name === p.name || (p.tasks && x.tasks === p.tasks); }); });
      groups = groups.filter(function (g) { return same.indexOf(g) === -1; }).concat([[].concat.apply([p], same)]);
    });
    return [].concat.apply([], groups.map(function (g) {
      var newest = g.reduce(function (a, b) { return b.updatedAt > a.updatedAt ? b : a; });
      return g.filter(function (p) { return p !== newest && p.done <= newest.done; }).map(function (p) { return p.id; });
    }));
  }

  /**
   * Compares this device's plans with the cloud's; the newer of "added" and "deleted" wins.
   * fetch: in the cloud only. remove: deleted elsewhere. announce: the cloud does not know this yet.
   */
  function diff(local, remote) {
    var out = { fetch: [], remove: [], announce: [] };
    Object.keys(remote).forEach(function (id) {
      var l = local[id], r = remote[id];
      if (l && !!l.deleted === !!r.deleted) return;
      if (l && l.mt > r.mt) out.announce.push(id);
      else if (!r.deleted) out.fetch.push(id);
      else if (l) out.remove.push(id);
    });
    Object.keys(local).forEach(function (id) { if (!remote[id]) out.announce.push(id); });
    return out;
  }

  return { create: create, copies: copies, diff: diff };
})();
