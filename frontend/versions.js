/* Safe versions: complete copies of a plan on this device, to go back to after a decision that turned out wrong.
 * Four kinds: "own" was saved by the user and stays until they remove it; "change" was kept just before a big change, "edit" before
 * any other; "day" is
 * the plan as it was when the app was first opened on a date. They lie in a database of their own, because plans are large and
 * localStorage is small and shared with other apps of the same address. They never leave the device. */
window.PlannerVersions = (function () {
  var KEEP = { change: 30, day: 30, edit: 60 }; // per plan; the oldest go first

  /** The real store: a short entry per version for the list, and its plan as text, read only when it is needed. */
  function browserStore() {
    function run(mode, fn) {
      return new Promise(function (resolve, reject) {
        var open = indexedDB.open("time-planner-versions", 1);
        open.onupgradeneeded = function () { open.result.createObjectStore("info", { keyPath: "id" }); open.result.createObjectStore("plan"); };
        open.onerror = function () { reject(open.error); };
        open.onsuccess = function () {
          var tx = open.result.transaction(["info", "plan"], mode), req = fn(tx.objectStore("info"), tx.objectStore("plan"));
          tx.oncomplete = function () { open.result.close(); resolve(req && req.result); };
          tx.onerror = tx.onabort = function () { open.result.close(); reject(tx.error); };
        };
      });
    }
    return {
      all: function () { return run("readonly", function (info) { return info.getAll(); }); },
      text: function (id) { return run("readonly", function (info, plan) { return plan.get(id); }); },
      put: function (x, text) { return run("readwrite", function (info, plan) { plan.put(text, x.id); return info.put(x); }); },
      remove: function (ids) { return run("readwrite", function (info, plan) { ids.forEach(function (id) { info.delete(id); plan.delete(id); }); }); }
    };
  }

  function finish(state) {
    var last = "";
    state.schedule.forEach(function (d) { if (d.slots.some(function (s) { return s.itemId && !s.done; })) last = d.date; });
    return last;
  }

  /** store: { all, text, put, remove }, only passed in tests. */
  function create(store) {
    var line = Promise.resolve();
    store = store || browserStore();
    function inLine(fn) { var p = line.then(fn); line = p.catch(function () {}); return p; }

    /** The versions of a plan, the newest first: [{ id, plan, kind, title, at, date, rev, planName, tasks, done, finish }]. */
    function list(plan) {
      return inLine(function () { return store.all(); }).then(function (all) {
        return all.filter(function (x) { return x.plan === plan; }).sort(function (a, b) { return b.at - a.at || (a.id < b.id ? 1 : -1); });
      });
    }
    return {
      list: list,
      /**
       * Keeps a copy. title: the user's name for it, or what was about to change. date: today. Returns its entry, or null when there
       * was no need: one "day" for each date, and no "change" that is the same as the newest version. note: what the change did.
       */
      keep: function (state, kind, title, date, now, note) {
        var text = JSON.stringify(state), done = 0;
        state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.done && s.itemId) done++; }); });
        var x = {
          id: "v" + now.toString(36) + Math.random().toString(36).slice(2, 7), plan: state.planId, kind: kind, title: title, at: now, date: date, rev: state.rev,
          planName: state.rules.name, tasks: state.queue.length, done: done, finish: finish(state), note: note || ""
        };
        return inLine(function () {
          return store.all().then(function (all) {
            var mine = all.filter(function (y) { return y.plan === x.plan; }).sort(function (a, b) { return b.at - a.at; });
            if (kind === "day" && mine.some(function (y) { return y.kind === "day" && y.date === date; })) return null;
            if (kind === "change" && mine[0] && mine[0].kind === "change" && mine[0].rev === x.rev && mine[0].title === title) return null;
            return store.put(x, text).then(function () {
              var old = mine.filter(function (y) { return y.kind === kind; }).slice((KEEP[kind] || Infinity) - 1);
              return old.length ? store.remove(old.map(function (y) { return y.id; })) : null;
            }).then(function () { return x; });
          });
        });
      },
      /** The plan of a version, unchecked: it still has to go through normalize(). */
      read: function (id) {
        return inLine(function () { return store.text(id); }).then(function (t) {
          if (!t) throw new Error("this version is gone");
          return JSON.parse(t);
        });
      },
      remove: function (id) { return inLine(function () { return store.remove([id]); }); },
      /** Forgets what was kept by itself for plans that were deleted long ago. live: ids of the plans that exist. */
      tidy: function (live, before) {
        return inLine(function () {
          return store.all().then(function (all) {
            var last = {};
            all.forEach(function (x) { last[x.plan] = Math.max(last[x.plan] || 0, x.at); });
            var old = all.filter(function (x) { return live.indexOf(x.plan) === -1 && last[x.plan] < before; });
            return old.length ? store.remove(old.map(function (x) { return x.id; })) : null;
          });
        });
      }
    };
  }

  /**
   * What going back means, compared with the plan as it is now: { back: titles of tasks that return, gone: titles of tasks that
   * were added since, dates: how many due dates differ, order: the stories come in another order, aside: stories whose
   * "set aside" changes, finish: the last session then }.
   */
  function compare(now, then) {
    var out = { back: [], gone: [], dates: 0, order: false, aside: 0, finish: finish(then) }, a = {}, b = {};
    now.queue.forEach(function (q) { a["$" + q.id] = q; });
    then.queue.forEach(function (q) { b["$" + q.id] = q; if (!a["$" + q.id]) out.back.push(q.title); });
    now.queue.forEach(function (q) { if (!b["$" + q.id]) out.gone.push(q.title); });
    function both(list, other) { return list.map(function (x) { return [x, other.find(function (y) { return y.id === x.id; })]; }).filter(function (p) { return p[1]; }); }
    var stories = both(then.stories, now.stories);
    out.dates = stories.concat(both(then.queue, now.queue)).filter(function (p) { return p[0].due !== p[1].due; }).length;
    out.aside = stories.filter(function (p) { return !!p[0].paused !== !!p[1].paused; }).length;
    function order(state) { return window.PlannerOrder.list(state).order.map(function (x) { return x.id; }); }
    var here = order(now), there = order(then);
    out.order = there.filter(function (id) { return here.indexOf(id) !== -1; }).join() !== here.filter(function (id) { return there.indexOf(id) !== -1; }).join();
    return out;
  }

  return { create: create, compare: compare };
})();
