/* How the plan adapts to the person: what it learns, what it does by itself, and what it only suggests.
 * Pure functions on the state, no DOM and no storage.
 *
 * Done without asking (all switched by rules.learn): unfinished work moves on after its day, sessions get the time
 * they really take, and weekdays that never work out get lighter. Times the user chose are only ever suggested. */
window.PlannerAdapt = (function () {
  var E = window.PlannerEngine, R = window.PlannerRoutines;
  var KEEP_DAYS = 200;

  function median(list) { var s = list.slice().sort(function (a, b) { return a - b; }); return s[Math.floor(s.length / 2)]; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // --- Learning ---
  /**
   * How long work really takes per category, compared with its estimate: { Rust: 1.2 } means 20% longer.
   * slot.est is the time the estimate gave a session, slot.dur the time it took. Needs 5 finished sessions.
   */
  function pace(state) {
    var by = {}, out = {};
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) { if (s.done && s.itemId && s.est > 0) (by["$" + s.track] = by["$" + s.track] || []).push(s); });
    });
    Object.keys(by).forEach(function (k) {
      var last = by[k].slice(-12);
      if (last.length < 5) return;
      var real = 0, est = 0;
      last.forEach(function (s) { est += s.est; real += clamp(s.dur, s.est * 0.5, s.est * 2); });
      var f = Math.round(clamp(real / est, 0.6, 1.6) * 20) / 20;
      if (Math.abs(f - 1) >= 0.1) out[k.slice(1)] = f;
    });
    return out;
  }

  /**
   * How much of each weekday's planned time is realistic, 0.4 to 1. Two weak days in a row (under 60% done) make that
   * weekday 20% lighter, and two good ones (90% or more) bring 20% back. Never more than the user asked for.
   */
  function load(state) {
    var f = [1, 1, 1, 1, 1, 1, 1], run = [0, 0, 0, 0, 0, 0, 0];
    Object.keys(state.history).sort().forEach(function (iso) {
      var h = state.history[iso], wd = E.isoWeekday(iso);
      if (!h.closed || !(h.planned > 0)) return;
      var r = h.done / h.planned, dir = r < 0.6 ? -1 : r >= 0.9 ? 1 : 0;
      run[wd] = dir && Math.sign(run[wd]) === dir ? run[wd] + dir : dir;
      if (Math.abs(run[wd]) < 2) return;
      f[wd] = Math.round(clamp(f[wd] + dir * 0.2, 0.4, 1) * 10) / 10;
      run[wd] = 0;
    });
    return f;
  }

  /** The rules to plan with: the user's own, plus what was learned. */
  function rules(state) {
    return state.rules.learn ? Object.assign({}, state.rules, { pace: pace(state), load: load(state) }) : state.rules;
  }

  // --- A new day ---
  function work(day) { return day.slots.filter(function (s) { return s.itemId; }); }
  function minutes(slots) { return slots.reduce(function (a, s) { return a + s.dur; }, 0); }

  /** Remembers how much was planned for today, before anything is moved. Returns true if it added that. */
  function openDay(state, today) {
    var day = state.schedule.find(function (d) { return d.date === today; }), mins = day ? minutes(work(day)) : 0;
    if (state.history[today] || !mins) return false;
    state.history[today] = { planned: mins, done: 0, closed: false };
    return true;
  }
  /**
   * Closes the days that are over: records how they went and frees their unfinished sessions to be planned again.
   * Returns { changed, missed: [slot with its date] }. Last night stays open while its hours still run.
   */
  function closeDays(state, today, nowMin) {
    var yesterday = E.addDays(today, -1), night = E.dayPlan(yesterday, state.rules);
    var over = night.on && night.end - 1440 > nowMin ? yesterday : today, oldest = E.addDays(today, -KEEP_DAYS);
    var out = { changed: false, missed: [] };
    state.schedule.forEach(function (d) {
      if (d.date >= over) return;
      var h = state.history[d.date];
      if (!h && d.date >= oldest && work(d).length) state.history[d.date] = { planned: minutes(work(d)), done: 0, closed: false };
      work(d).forEach(function (s) {
        if (s.done) return;
        s.pinned = false;
        out.missed.push(Object.assign({}, s, { date: d.date }));
      });
    });
    Object.keys(state.history).forEach(function (iso) {
      var h = state.history[iso];
      if (iso < oldest) { delete state.history[iso]; out.changed = true; return; }
      if (h.closed || iso >= over) return;
      var day = state.schedule.find(function (d) { return d.date === iso; });
      h.done = day ? minutes(work(day).filter(function (s) { return s.done; })) : 0;
      if (E.dayPlan(iso, state.rules).special) h.planned = 0; // holidays say nothing about a normal weekday
      h.closed = true;
      out.changed = true;
    });
    if (out.missed.length) out.changed = true;
    return out;
  }

  // --- Suggestions: one tap to accept. Each is { key, text, label, apply(state) }, the most useful first. ---
  function suggest(state, today) {
    var out = [], list = state.rules.routines;
    function routine(s, id) { return s.rules.routines.find(function (r) { return r.id === id; }); }

    list.forEach(function (r) {
      if (r.paused) return;
      var dates = Object.keys(r.log).filter(function (d) { return d >= E.addDays(today, -30); }).sort();
      // Ticked at about the same, different time each day?
      if (r.when === "time" && r.repeat !== "times") {
        var ends = dates.filter(function (d) { return r.log[d].v === 1 && r.log[d].t >= 0; }).slice(-7).map(function (d) { return r.log[d].t; });
        var usual = ends.length >= 5 ? median(ends) : 0;
        var steady = ends.filter(function (t) { return Math.abs(t - usual) <= 40; }).length >= ends.length * 0.7;
        var start = Math.max(0, Math.round((usual - r.dur) / 5) * 5);
        if (usual && steady && Math.abs(start - E.toMin(r.start)) >= 45) {
          out.push({ key: "time:" + r.id, text: "You usually finish “" + r.title + "” around " + E.fmtTime(usual) + ", not at the planned time. Move it to " + E.fmtTime(start) + "?", label: "Move it",
            apply: function (s) { routine(s, r.id).start = E.fmtTime(start); } });
        }
      }
      var st = R.stats(r, today, state.rules, 14);
      if (st.total >= 6 && st.done / st.total <= 0.35) {
        var shorter = Math.max(5, Math.round(r.dur / 2 / 5) * 5), canCut = r.when !== "any" && r.repeat !== "times" && shorter < r.dur;
        out.push({ key: "hard:" + r.id, text: "“" + r.title + "” was done " + st.done + " of the last " + st.total + " times. " + (canCut ? "Try " + E.fmtDuration(shorter) + " instead of " + E.fmtDuration(r.dur) + "?" : "Pause it for now?"),
          label: canCut ? "Make it shorter" : "Pause it",
          apply: function (s) { if (canCut) routine(s, r.id).dur = shorter; else routine(s, r.id).paused = true; } });
      }
    });

    repeated(state, today).forEach(function (x) {
      out.push({ key: "again:" + x.title.toLowerCase(), text: "“" + x.title + "” keeps coming back, " + x.often + ". Make it a routine?", label: "Make it a routine",
        apply: function (s) { s.rules.routines.push(window.PlannerStore.newRoutine(Object.assign({ title: x.title, track: x.track, from: today }, x.repeat))); } });
    });
    return out.filter(function (x) { return !(state.rules.hushed[x.key] >= today); });
  }

  /** Tasks and events that were added at least three times under the same name, with a regular gap between them. */
  function repeated(state, today) {
    var groups = {}, tasks = {}, out = [];
    state.queue.forEach(function (q) { if (!q.storyId) tasks[q.id] = q; });
    state.schedule.forEach(function (d) {
      if (d.date > today) return;
      d.slots.forEach(function (s) {
        var q = tasks[s.itemId];
        if (s.itemId ? !q || !s.done : s.track !== "Event") return;
        var title = (q ? q.title : s.title).trim(), g = groups["$" + title.toLowerCase()] = groups["$" + title.toLowerCase()] || { title: title, track: s.itemId ? s.track : "General", seen: {}, starts: [], durs: [] };
        g.seen[s.itemId || s.id] = d.date;
        g.durs.push(s.dur);
        if (!s.itemId) g.starts.push(s.at % 1440);
      });
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k], dates = Object.keys(g.seen).map(function (id) { return g.seen[id]; }).sort().filter(function (d, i, a) { return !i || d !== a[i - 1]; });
      if (dates.length < 3 || g.title === "Event" || state.rules.routines.some(function (r) { return "$" + r.title.trim().toLowerCase() === k; })) return;
      var gaps = dates.slice(1).map(function (d, i) { return Math.round((E.isoToDate(d) - E.isoToDate(dates[i])) / 864e5); });
      var gap = median(gaps), last = dates[dates.length - 1], r = null, often = "";
      if (gap === 1) { r = { repeat: "days", days: [] }; often = "almost every day"; }
      else if (gap <= 5) { r = { repeat: "times", count: Math.round(7 / gap) }; often = "about " + r.count + " times a week"; }
      else if (gap <= 8) { r = { repeat: "days", days: [E.isoWeekday(last)] }; often = "about once a week"; }
      else if (gap >= 26 && gap <= 33) { r = { repeat: "month", monthDay: +last.slice(8) }; often = "about once a month"; }
      if (!r) return;
      r.dur = median(g.durs);
      if (g.starts.length && r.repeat !== "times") { r.when = "time"; r.start = E.fmtTime(median(g.starts)); }
      out.push({ title: g.title, track: g.track, often: often, repeat: r });
    });
    return out;
  }

  // --- Late work ---
  /**
   * Tries to make a late task or story finish in time. how: "first" puts it before everything else, "time" adds up to
   * 2 hours a day until it is due. Returns { boost, first } that works, or null.
   */
  function rescue(state, target, how, opts) {
    var S = window.PlannerStore;
    var tries = how === "first" ? [0] : [30, 60, 90, 120];
    for (var i = 0; i < tries.length; i++) {
      var copy = S.clone(state);
      apply(copy, target, { first: how === "first", mins: tries[i] });
      copy.schedule = E.generateSchedule(rules(copy), S.planQueue(copy), copy.schedule, opts).days;
      var finish = target.story ? S.storyProgress(copy, target.id).finish
        : (E.lateItems(copy.schedule, copy.queue).find(function (l) { return l.id === target.id; }) || {}).finish;
      if (!finish || finish <= target.due) return { first: how === "first", mins: tries[i] };
    }
    return null;
  }
  function apply(state, target, fix) {
    if (fix.first) (target.story ? state.stories : state.queue).find(function (x) { return x.id === target.id; }).priority = "high";
    else {
      var b = state.rules.boost;
      state.rules.boost = { until: b.until > target.due ? b.until : target.due, mins: Math.max(b.mins, fix.mins) };
    }
  }

  return { pace: pace, load: load, rules: rules, openDay: openDay, closeDays: closeDays, suggest: suggest, rescue: rescue, applyRescue: apply };
})();
