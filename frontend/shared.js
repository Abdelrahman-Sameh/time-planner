/* What belongs to the person and not to one plan: settings, routines, habits, events and finished sessions.
 *
 * Every plan holds its own copy, so each file is complete and no plan depends on another one. `state.marks` says when the
 * user last changed each fact, also when the change was a removal. Where two copies differ, the newest change wins.
 * That is why the order of updates cannot matter: compared often enough, any copies end up the same.
 *
 * Tasks and stories belong to one plan: they have marks too, but go only to its copies on other devices, so that a task added
 * on one of them survives a newer plan from another. Their order and placed sessions come with the newer plan. A plan with
 * `apart` set keeps everything to itself and its own copies.
 *
 * Keys: "rule:NAME", "period:ID", "block:ID", "routine:ID", "habit:ID", "day:DATE", "event:SLOT", "done:SLOT", "task:ID", "story:ID".
 * Ticks of routines and entries of habits have their own times in the log. Pure functions, no page and no storage. */
window.PlannerShared = (function () {
  var RULES = ["week", "prayer", "speed", "breakMin", "minChunk", "maxChunk", "mode", "alertMin", "auto", "defaultMin", "minPerPage", "weekStart", "learn", "autoDates"];
  var LISTS = { period: "periods", block: "blocks", routine: "routines", habit: "habits" };
  var LOGS = { routine: "routines", habit: "habits" }; // with a log, whose entries count one by one
  var NAMES = { "rule:week": "usual week", "rule:prayer": "prayer times", "rule:mode": "order", block: "busy times", day: "changed days", rule: "planning rules" };

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function kind(key) { return key.slice(0, key.indexOf(":")); }
  function rest(key) { return key.slice(key.indexOf(":") + 1); }
  function isOwn(key) { return kind(key) === "task" || kind(key) === "story"; } // of one plan
  function isShared(key) { return !isOwn(key); }
  function isSetting(key) { return !isOwn(key) && kind(key) !== "event" && kind(key) !== "done"; }
  function mark(state, key) { return state.marks[key] || 0; }

  /** The same text for the same content, whatever the order of the fields. Nothing is "". */
  function text(x) {
    if (x === undefined) return "";
    if (Array.isArray(x)) return "[" + x.map(text).join() + "]";
    if (x && typeof x === "object") return "{" + Object.keys(x).sort().map(function (k) { return k + ":" + text(x[k]); }).join() + "}";
    return JSON.stringify(x);
  }
  function taskOf(state, id) { return state.queue.find(function (q) { return q.id === id; }); }

  /** Everything in a plan that has a mark: { key: value }. Tasks come first, as finished sessions need theirs. */
  function facts(state) {
    var out = {}, known = {}, r = state.rules;
    state.stories.forEach(function (s) { out["story:" + s.id] = s; });
    state.queue.forEach(function (q) { out["task:" + q.id] = q; known["$" + q.id] = true; });
    RULES.forEach(function (k) { out["rule:" + k] = r[k]; });
    Object.keys(LISTS).forEach(function (type) {
      r[LISTS[type]].forEach(function (x) {
        out[type + ":" + x.id] = LOGS[type] ? Object.assign({}, x, { log: undefined }) : x;
      });
    });
    Object.keys(r.days).forEach(function (iso) { out["day:" + iso] = r.days[iso]; });
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        if (!s.itemId) out["event:" + s.id] = { date: d.date, at: s.at, dur: s.dur, title: s.title, track: s.track, note: s.note, done: s.done, comment: s.comment };
        else if (s.done && known["$" + s.itemId]) out["done:" + s.id] = { date: d.date, itemId: s.itemId, at: s.at, dur: s.dur, credit: s.credit, est: s.est, comment: s.comment };
      });
    });
    return out;
  }

  /** The time of the last tick or entry in any log. */
  function ticked(state) {
    var last = 0;
    Object.keys(LOGS).forEach(function (type) {
      state.rules[LOGS[type]].forEach(function (x) { Object.keys(x.log).forEach(function (d) { last = Math.max(last, x.log[d].mt); }); });
    });
    return last;
  }
  /** What a plan looks like now, to find out later what the user changed. `was`: its tasks before they were swapped, which is a change. */
  function look(state, was) {
    var f = facts(state), out = { texts: {}, items: {}, marks: clone(state.marks), ticked: ticked(state) }, old = was ? facts(was) : {};
    Object.keys(f).forEach(function (k) { if (!was || !isOwn(k)) out.texts[k] = text(f[k]); if (f[k].itemId) out.items[k] = f[k].itemId; });
    Object.keys(old).filter(isOwn).forEach(function (k) { out.texts[k] = text(old[k]); out.marks[k] = mark(was, k); });
    return out;
  }
  /** Marks everything the user changed since `seen`. Returns the keys, and "tick:" for news in a log. */
  function note(seen, state, now) {
    var f = facts(state), out = [];
    Object.keys(Object.assign({}, seen.texts, f)).forEach(function (k) {
      var was = seen.marks[k] || 0;
      if ((seen.texts[k] || "") === text(f[k])) {
        if (was > mark(state, k)) state.marks[k] = was; // Undo puts back a plan with older marks
        return;
      }
      if (!(k in f) && kind(k) === "done" && !taskOf(state, seen.items[k])) return; // deleting a task does not undo the work
      state.marks[k] = Math.max(now, was + 1, mark(state, k) + 1);
      out.push(k);
    });
    if (ticked(state) > seen.ticked) out.push("tick:"); // it has its own time, so it needs no mark
    return out;
  }

  function sameTask(a, b, id) {
    var x = taskOf(a, id), y = taskOf(b, id);
    return !!y && (a.planId === b.planId || !!x && x.title === y.title);
  }
  function fits(key, value, old, from, to) {
    if (isOwn(key)) return from.planId === to.planId;
    if (kind(key) === "done") return value || old ? sameTask(from, to, (value || old).itemId) : from.planId === to.planId;
    if (kind(key) === "event") return !value || !!old || from.planId === to.planId || value.date >= to.rules.startDate;
    return true;
  }
  function worked(state, date, mins) { // keeps the record of a day that is over in step
    if (state.history[date] && state.history[date].closed) state.history[date].done = Math.max(0, state.history[date].done + mins);
  }
  /** Puts an entry in its place in a list; a new one comes after the entry it follows in `order`. */
  function place(list, x, order) {
    var at = list.findIndex(function (y) { return y.id === x.id; }), i = order.findIndex(function (y) { return y.id === x.id; }), after = -1;
    if (at !== -1) { list[at] = x; return; }
    while (after === -1 && --i >= 0) after = list.findIndex(function (y) { return y.id === order[i].id; });
    list.splice(after + 1, 0, x);
  }
  /** Writes one fact into a plan; undefined removes it. `from`: the plan it comes from. */
  function put(to, key, x, from) {
    var type = kind(key), id = rest(key), r = to.rules;
    if (isOwn(key)) {
      var name = type === "task" ? "queue" : "stories";
      if (x) return place(to[name], clone(x), from[name]);
      to[name] = to[name].filter(function (y) { return y.id !== id; });
      if (type === "task") to.schedule.forEach(function (d) { d.slots = d.slots.filter(function (s) { return s.itemId !== id || s.done; }); });
      return;
    }
    if (type === "rule") r[id] = clone(x);
    else if (type === "day") { if (x) r.days[id] = clone(x); else delete r.days[id]; }
    else if (LISTS[type]) {
      var list = r[LISTS[type]], at = list.findIndex(function (y) { return y.id === id; });
      if (!x) { if (at !== -1) list.splice(at, 1); return; }
      x = clone(x);
      if (LOGS[type]) x.log = at === -1 ? {} : list[at].log;
      if (at === -1) list.push(x); else list[at] = x;
    } else {
      to.schedule = to.schedule.filter(function (d) {
        d.slots = d.slots.filter(function (s) {
          if (s.id !== id) return true;
          if (s.done && s.itemId) worked(to, d.date, -s.dur);
          if (x || type === "event") return false;
          s.done = false; // a tick that was taken back: the session is open again
          s.est = 0;
          return true;
        });
        return d.slots.length;
      });
      if (!x) return;
      var q = x.itemId ? taskOf(to, x.itemId) : x, day = to.schedule.find(function (d) { return d.date === x.date; });
      if (!day) {
        to.schedule.push(day = { id: x.date, date: x.date, slots: [] });
        to.schedule.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      }
      day.slots.push({
        id: id, itemId: x.itemId || "", track: q.track, title: q.title, note: q.note || "", at: x.at, dur: x.dur, credit: x.credit || 0,
        done: type === "done" || !!x.done, pinned: type === "event", wish: null, est: x.est || 0, comment: x.comment || "", mt: mark(to, key)
      });
      day.slots.sort(function (a, b) { return a.at - b.at; });
      if (x.itemId) worked(to, x.date, x.dur);
    }
  }

  /**
   * Passes on what is newer in `from`. Returns { any: something is new, moved: also in content, so the schedule has to be laid
   * out again, keys }. Two changes at the same millisecond: the same one wins everywhere. `common`: only what all plans share.
   */
  function give(from, to, common) {
    var a = facts(from), b = facts(to), out = { any: false, moved: false, keys: [] };
    Object.keys(Object.assign({}, a, from.marks)).forEach(function (k) {
      var m = mark(from, k), n = mark(to, k), x = text(a[k]), y = text(b[k]);
      if (!m || m < n || (m === n && x <= y) || (common && isOwn(k)) || !fits(k, a[k], b[k], from, to)) return;
      to.marks[k] = m;
      out.any = true;
      if (x === y) return;
      put(to, k, a[k], from);
      out.moved = true;
      out.keys.push(k);
    });
    twins(from, to, function (theirs, own, id) {
      Object.keys(theirs).forEach(function (d) {
        if (theirs[d].mt <= (own[d] ? own[d].mt : 0)) return;
        var news = own[d] || !theirs[d].off; // an entry that is gone and was never here is nothing to tell anybody
        own[d] = clone(theirs[d]);
        out.any = true;
        if (!news) return;
        out.moved = true;
        out.keys.push("tick:" + id);
      });
    });
    return out;
  }
  /** Calls fn(log in a, log in b, id) for every routine and habit that both plans have. */
  function twins(a, b, fn) {
    Object.keys(LOGS).forEach(function (type) {
      b.rules[LOGS[type]].forEach(function (x) {
        var twin = a.rules[LOGS[type]].find(function (y) { return y.id === x.id; });
        if (twin) fn(twin.log, x.log, x.id);
      });
    });
  }
  /**
   * Undo puts the plan `before` back in place of `after`. Ticks and entries that differ get a new time in it, or the copy
   * in another plan or on another device would bring them back. The other facts get theirs from note().
   */
  function takeBack(before, after, now) {
    twins(after, before, function (theirs, own) {
      Object.keys(Object.assign({}, own, theirs)).forEach(function (d) {
        if (text(own[d]) === text(theirs[d])) return;
        if (!own[d]) own[d] = "v" in theirs[d] ? { v: 0, t: -1 } : Object.assign({}, theirs[d], { off: true });
        own[d].mt = Math.max(now, own[d].mt || 0, theirs[d] ? theirs[d].mt + 1 : 0);
      });
    });
  }
  /** True if `from` has newer content than `to`. A newer mark alone is no reason to send a plan: devices forget old marks at different times. */
  function ahead(from, to) { return give(from, clone(to)).moved; }

  /** Brings plans in line with each other. Returns the ones that changed: [{ plan, moved, keys }]. */
  function align(plans) {
    var linked = plans.filter(function (p) { return !p.apart; });
    return linked.map(function (to) {
      var out = { plan: to, any: false, moved: false, keys: [] };
      linked.forEach(function (from) {
        if (from === to) return;
        var g = give(from, to);
        out.any = out.any || g.any;
        out.moved = out.moved || g.moved;
        out.keys = out.keys.concat(g.keys);
      });
      return out;
    }).filter(function (x) { return x.any; });
  }

  /** Gives a plan the settings of another one, whatever their marks. Routines and habits that only this plan has are kept. */
  function adopt(from, to) {
    var a = facts(from), b = facts(to);
    Object.keys(Object.assign({}, b, a)).filter(isSetting).forEach(function (k) {
      if (!(k in a) && LOGS[kind(k)]) return;
      if (text(a[k]) !== text(b[k])) put(to, k, a[k]);
      if (mark(from, k)) to.marks[k] = mark(from, k); else delete to.marks[k];
    });
    twins(from, to, function (theirs, own) { Object.keys(theirs).forEach(function (d) { if (!own[d]) own[d] = clone(theirs[d]); }); });
  }

  /** Settings that differ between plans from before settings were shared, in words. Nobody has said yet which ones count. */
  function differences(plans) {
    var linked = plans.filter(function (p) { return !p.apart; }), all = linked.map(facts), out = [];
    all.forEach(function (f) {
      Object.keys(f).forEach(function (k) {
        if (!isSetting(k) || LOGS[kind(k)] || linked.some(function (p) { return mark(p, k); })) return;
        if (all.every(function (g) { return text(g[k]) === text(f[k]); })) return;
        var name = kind(k) === "period" ? f[k].name || "special times" : NAMES[k] || NAMES[kind(k)];
        if (out.indexOf(name) === -1) out.push(name);
      });
    });
    return out;
  }
  /** Decides that: the settings of `plan` count for all. Routines, habits and events of the other plans are kept and shared too. */
  function choose(plan, plans, now) {
    plans.filter(function (p) { return !p.apart; }).forEach(function (p) {
      Object.keys(facts(p)).forEach(function (k) {
        if (isSetting(k) && !LOGS[kind(k)]) plan.marks[k] = Math.max(now, mark(p, k) + 1, mark(plan, k)); // what `plan` does not have goes
        else if (!isOwn(k) && !mark(p, k)) p.marks[k] = now;
      });
    });
  }

  return { isShared: isShared, text: text, facts: facts, look: look, note: note, give: give, takeBack: takeBack, ahead: ahead, align: align, adopt: adopt, differences: differences, choose: choose };
})();
