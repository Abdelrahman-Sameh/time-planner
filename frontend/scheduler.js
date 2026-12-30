/* Scheduling engine: pure functions, no DOM, no storage.
 *
 * Times inside a day are minutes from that day's midnight ("at") and may exceed 1440
 * when a working window runs past midnight. Weekdays are 0 = Sunday .. 6 = Saturday.
 *
 * The plan is worked out from tasks, rules and wishes, never from how it happened to look before. That is what makes
 * every change reversible: take the change back and the old plan returns.
 *
 * A wish is where the user put a session: { date, at, dur, credit, before, home, own, keep, off, t }
 *   dur, credit  the length and the work it should have; the session itself is shorter while something cuts it off
 *   before       how much of its task (1x minutes) goes ahead of it
 *   home         { date, at, dur, credit } where the planner had it, and how long, before the user moved it
 *   own          the user chose the length too
 *   keep         pinned with the box, so it is never released by itself
 *   off          a day off was taken after it was put there
 *   t            order of the wishes: where two meet, the newest wins
 * While planning, a wish can also have `grown` { dur, credit }: the session took in another part of its task. That is
 * worked out again each time and never stored, or it would outlive the change that made it possible.
 */
window.PlannerEngine = (function () {
  var DAY = 1440;
  var MAX_DAYS = 1095; // stop looking for free time after three years
  var DONE_EPSILON = 3; // leftover 1x minutes that are only rounding noise
  // What a day is worth, in minutes of planned work: keeping a session whole, and finishing a minute earlier.
  var SPLIT_COST = 15, LATE_COST = 0.1, MAX_TRIES = 32;

  function toMin(hhmm) {
    var p = String(hhmm || "00:00").split(":");
    return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
  }

  function fmtTime(totalMin) {
    var m = ((Math.round(totalMin) % DAY) + DAY) % DAY;
    var h = Math.floor(m / 60), mi = m % 60;
    return (h < 10 ? "0" : "") + h + ":" + (mi < 10 ? "0" : "") + mi;
  }

  /** Accepts 45, "45", "45m", "2h", "1.5h", "1h 30m", "1h30", "1:30", "2:14:19". Returns minutes (min 5). */
  function parseDuration(input, fallback) {
    var dflt = fallback === undefined ? 30 : fallback;
    if (typeof input === "number") return isFinite(input) ? Math.max(5, Math.round(input)) : dflt;
    var s = String(input || "").trim().toLowerCase();
    var total, m;
    if ((m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/))) {
      total = +m[1] * 60 + +m[2] + (+m[3] || 0) / 60;
    } else if ((m = s.match(/^(\d+(?:\.\d+)?)\s*h[a-z]*\s*(?:(\d+)\s*(?:m[a-z]*)?)?$/))) {
      total = parseFloat(m[1]) * 60 + (+m[2] || 0);
    } else if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:m[a-z]*)?$/))) {
      total = parseFloat(m[1]);
    } else {
      return dflt;
    }
    return Math.max(5, Math.round(total));
  }

  function fmtDuration(mins) {
    var m = Math.max(0, Math.round(mins || 0));
    var h = Math.floor(m / 60), r = m % 60;
    if (h && r) return h + "h " + r + "m";
    return h ? h + "h" : r + "m";
  }

  function isoToDate(iso) {
    var p = iso.split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function dateToIso(d) {
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function addDays(iso, delta) {
    var d = isoToDate(iso);
    d.setDate(d.getDate() + delta);
    return dateToIso(d);
  }
  function isoWeekday(iso) { return isoToDate(iso).getDay(); }

  function appliesOn(days, weekday) {
    return !Array.isArray(days) || days.length === 0 || days.indexOf(weekday) !== -1;
  }

  function dayPlan(iso, rules) { return window.PlannerDays.dayPlan(iso, rules); }

  /** Minutes of estimated work done per minute of a category's sessions: the general pace, corrected by what was learned. */
  function speedOf(rules, track) {
    return Math.max(0.1, (rules.speed || 1) / (rules.pace && rules.pace[track] || 1));
  }

  /** Prayers, routines and recurring busy blocks that touch a date, including ones spilling over either midnight. */
  function blocksFor(iso, rules) {
    var out = [];
    [-1, 0, 1].forEach(function (off) {
      var day = addDays(iso, off), wd = isoWeekday(day);
      window.PlannerPrayer.forDate(day, rules.prayer, window.PlannerDays.isRamadan(day, rules)).forEach(function (p) {
        out.push({ name: p.name, start: p.start + off * DAY, end: p.end + off * DAY, sameDay: off === 0, prayer: true });
      });
      window.PlannerRoutines.busy(day, rules).forEach(function (x) {
        if (x.end + off * DAY > 0) out.push({ name: x.routine.title, start: x.start + off * DAY, end: x.end + off * DAY, sameDay: off === 0, routine: x.routine.id, date: day });
      });
      (rules.blocks || []).forEach(function (b) {
        if (!(b.dur > 0) || !appliesOn(b.days, wd)) return;
        var s = toMin(b.start) + off * DAY;
        if (s + b.dur > 0) out.push({ name: b.name, start: s, end: s + b.dur, sameDay: off === 0 });
      });
    });
    return out.sort(function (a, b) { return a.start - b.start; });
  }

  /** The prayer a session at this time would run into, or undefined. */
  function prayerClash(iso, at, dur, rules) {
    return blocksFor(iso, rules).find(function (b) { return b.prayer && at < b.end && at + dur > b.start; });
  }

  function round2(x) { return Math.round(x * 100) / 100; }
  function up5(t) { return Math.ceil(t / 5) * 5; }
  function down5(t) { return Math.floor(t / 5) * 5; }
  function copy(x) { return JSON.parse(JSON.stringify(x || [])); }
  /** The first thing a session at this time would run into, or undefined. */
  function hit(busy, at, dur) {
    return busy.reduce(function (first, b) { return at < b.end && at + dur > b.start && (!first || b.start < first.start) ? b : first; }, undefined);
  }

  /**
   * The next free place from where the user wants a session. It starts at that time if it can, and ends where the next
   * thing begins; the rest is planned after it. Only when that would leave a piece shorter than `min` does it start a
   * few minutes earlier, or after what is in the way. Returns { at, dur }, or null if nothing is free from lo to hi.
   */
  function fitNear(at, dur, busy, min, lo, hi) {
    min = Math.min(min, dur);
    for (var free = nextFree(at, hi, busy); free; free = nextFree(free.end, hi, busy)) {
      var start = free.start === at ? at : up5(free.start), room = free.end - start, rest = dur - room;
      if (rest <= 0) return { at: start, dur: dur };
      var early = down5(free.end - dur);
      if (start === at && (rest < min || (room < min && rest <= min)) && early >= lo && !hit(busy, early, at - early)) return { at: early, dur: dur };
      if (room >= min && rest >= min) return { at: start, dur: room };
      if (room >= min && dur - min >= min) return { at: start, dur: down5(dur - min) };
    }
    return null;
  }

  function slotsAround(iso, slotsByDate, gap) {
    var out = [];
    [-1, 0, 1].forEach(function (off) {
      (slotsByDate[addDays(iso, off)] || []).forEach(function (s) {
        out.push({ start: s.at + off * DAY - gap, end: s.at + s.dur + off * DAY + gap });
      });
    });
    return out;
  }

  /** First free stretch at or after cursor, or null when the window is used up. */
  function nextFree(cursor, end, busy) {
    var moved = true;
    while (moved) {
      moved = false;
      busy.forEach(function (b) {
        if (cursor >= b.start && cursor < b.end) { cursor = b.end; moved = true; }
      });
    }
    if (cursor >= end) return null;
    var limit = end;
    busy.forEach(function (b) { if (b.start > cursor && b.start < limit) limit = b.start; });
    return { start: cursor, end: limit };
  }

  /** The same on a 5-minute mark, where the planner starts its sessions. */
  function freeFrom(cursor, end, busy) {
    for (var f = nextFree(cursor, end, busy); f; f = nextFree(f.end, end, busy)) {
      f.start = up5(f.start);
      if (f.start < f.end) return f;
    }
    return null;
  }
  /** The longest free stretch from `cursor` on. */
  function longest(cursor, end, busy) {
    var most = 0;
    for (var f = freeFrom(cursor, end, busy); f; f = freeFrom(f.end, end, busy)) most = Math.max(most, f.end - f.start);
    return most;
  }

  function rank(item) { return item.priority === "high" ? 0 : item.priority === "low" ? 2 : 1; }

  // --- Sessions the user has placed ---
  function findSlot(days, id) {
    for (var i = 0; i < days.length; i++) {
      var s = days[i].slots.find(function (x) { return x.id === id; });
      if (s) return { day: days[i], slot: s };
    }
    return null;
  }
  /** The wish that keeps a session where it is now. */
  function wishHere(date, s, over) {
    return Object.assign({ date: date, at: s.at, dur: s.dur, credit: s.credit || 0, before: 0, home: { date: "", at: 0 }, own: true, keep: true, off: false, t: 0 }, over);
  }
  /** The current time in minutes from a date's midnight; last night's hours may still be running. */
  function clockOn(date, opts) {
    if (!opts.today || date > opts.today) return -Infinity;
    return date === opts.today ? opts.nowMin || 0 : date === addDays(opts.today, -1) ? (opts.nowMin || 0) + DAY : Infinity;
  }
  /** Leaves a session to the planner again. */
  function release(s) { s.pinned = false; s.wish = null; }
  function homeOf(date, s) { return { date: date, at: s.at, dur: s.dur, credit: s.credit || 0 }; }
  /** The same days with one session changed. Everything else is shared, so nobody may write to the result. */
  function changed(days, id, over) {
    return days.map(function (d) {
      return d.slots.some(function (s) { return s.id === id; }) ?
        Object.assign({}, d, { slots: d.slots.map(function (s) { return s.id === id ? Object.assign({}, s, over) : s; }) }) : d;
    });
  }
  function newest(days) {
    return days.reduce(function (a, d) { return d.slots.reduce(function (b, s) { return s.wish ? Math.max(b, s.wish.t) : b; }, a); }, 0);
  }
  /** How much of its task (1x minutes) is done or planned before a session. */
  function workBefore(days, date, s) {
    return days.reduce(function (a, d) {
      return d.slots.reduce(function (b, x) {
        return b + (x.itemId === s.itemId && x.id !== s.id && (x.done || d.date < date || (d.date === date && x.at < s.at)) ? x.credit || 0 : 0);
      }, a);
    }, 0);
  }

  /**
   * Puts a session where the user wants it, and lays out the rest around it. `to`: { date, at, dur }, and `credit` if the
   * same work is to take longer. Returns generateSchedule()'s result plus the id the session has now.
   */
  function moveSession(rules, queue, schedule, id, to, opts) {
    var days = copy(schedule), f = findSlot(days, id);
    if (!f) return null;
    var s = f.slot, date = f.day.date, work = !s.done && queue.some(function (q) { return q.id === s.itemId; });
    if (work) {
      var old = s.pinned && (s.wish || wishHere(date, s)), sized = to.dur !== s.dur;
      if (old && s.dur > old.dur) old = Object.assign({}, old, { dur: s.dur, credit: s.credit }); // with the part it took in
      var base = old || { dur: s.dur, credit: s.credit, before: workBefore(days, date, s), home: homeOf(date, s), own: false, keep: false };
      if (!sized && !base.own && base.home.dur && to.date === base.home.date && Math.abs(to.at - base.home.at) < 5) {
        base = Object.assign({}, base, { dur: base.home.dur, credit: base.home.credit }); // it may have joined another part of its task on the way
      }
      s.wish = {
        date: to.date, at: to.at, dur: sized ? to.dur : base.dur, credit: sized ? to.credit || round2(to.dur * speedOf(rules, s.track)) : base.credit,
        before: base.before, home: base.home, own: sized || base.own, keep: base.keep, off: false, t: newest(days) + 1
      };
      s.pinned = true;
      s.credit = s.wish.credit;
    }
    s.at = to.at;
    s.dur = work ? s.wish.dur : to.dur;
    f.day.slots.splice(f.day.slots.indexOf(s), 1);
    var day = days.find(function (d) { return d.date === to.date; });
    if (!day) days.push(day = { id: to.date, date: to.date, slots: [] });
    day.slots.push(s);
    return generateSchedule(rules, queue, days, Object.assign({}, opts, { moved: work ? id : "" }));
  }

  /** Busy time that a session at a chosen place has to respect: prayers for work, and whatever is in `list`. */
  function prayersOf(date, rules) { return blocksFor(date, rules).filter(function (b) { return b.prayer; }); }

  /**
   * What is in the way when the user puts a session somewhere: { name, start, end } or undefined. Work gives way to
   * prayers, events and finished sessions. An event keeps its time, but it is worth saying that it covers a prayer.
   */
  function inTheWay(rules, schedule, id, date, at, dur, isWork) {
    var taken = prayersOf(date, rules);
    if (isWork) [-1, 0, 1].forEach(function (off) {
      var day = (schedule || []).find(function (d) { return d.date === addDays(date, off); });
      if (day) day.slots.forEach(function (s) {
        if (s.id !== id && (s.done || !s.itemId)) taken.push({ name: s.title, start: s.at + off * DAY, end: s.at + s.dur + off * DAY });
      });
    });
    return hit(taken, at, dur);
  }

  /**
   * Builds (or rebuilds) the schedule.
   * - Finished sessions and events stay exactly where they are. So does the session that is running, if it still fits.
   * - Sessions the user has placed go to their wish, or to the nearest free time while something is in the way.
   * - Everything else is laid out from `opts.today` / `opts.nowMin` onwards.
   * opts.leaveMissed: today's sessions that are over but not ticked stay too, until the user decides about them.
   * opts.go: { id: true } for those of them that are to be planned again.
   * opts.free: id of a session that is to be planned again, whatever its state.
   * opts.moved: id of the session the user is placing. If the planner has it there anyway, it is not pinned.
   * Returns { days, unscheduled: [{ id, title, mins }], id: what opts.moved is called now }.
   */
  function generateSchedule(rules, queue, oldSchedule, opts) {
    opts = opts || {};
    var out = layOut(rules, queue, oldSchedule || [], opts), id = opts.moved || "", tried = {}, joined = {}, natural = {};
    /** The session the planner has at the place of `s`, on its own account. */
    function twinOf(days, date, s) {
      var day = days.find(function (d) { return d.date === date; });
      return day && day.slots.find(function (x) {
        return x.itemId === s.itemId && !x.done && !x.pinned && Math.abs(x.at - s.at) < 5 && (!s.wish.own || x.dur === s.wish.dur);
      });
    }
    /** Lets go of every placed session that is where the planner would have it if nothing were placed: all was put back, in whatever order. */
    function settle() {
      var pins = [], days;
      out.days.forEach(function (d) {
        d.slots.forEach(function (s) { if (s.wish && s.pinned && !s.done && !s.wish.keep && s.at + s.dur > clockOn(d.date, opts)) pins.push({ date: d.date, s: s }); });
      });
      if (!pins.length) return;
      function without(list) {
        return list.reduce(function (days, p) { return changed(days, p.s.id, { pinned: false, wish: null }); }, out.days);
      }
      days = layOut(rules, queue, without(pins), Object.assign({}, opts, { until: pins[pins.length - 1].date })).days;
      var home = pins.filter(function (p) {
        var twin = Math.abs(p.s.at - p.s.wish.at) < 5 && twinOf(days, p.date, p.s); // one that had to make room still wants its own place
        return twin && Math.abs(workBefore(days, p.date, twin) - p.s.wish.before) < twin.credit / 2; // the same part of its task
      });
      if (!home.length) return;
      home.forEach(function (p) { natural[p.s.id] = true; });
      var next = layOut(rules, queue, without(home), opts), twins = home.map(function (p) { return twinOf(next.days, p.date, p.s); });
      if (!twins.every(Boolean)) return;
      home.forEach(function (p, i) { if (p.s.id === id) id = twins[i].id; });
      out = next;
    }
    function work(day) {
      return (day ? day.slots : []).filter(function (x) { return x.itemId && !x.done; }).map(function (x) { return [x.itemId, x.at, x.dur].join(); }).join("|");
    }
    /**
     * A session that was put back where the planner had it, or a move that changes nothing, does not need its pin. The one
     * just moved comes first: between two parts of a task that hold each other, the mark stays where it was. A length the
     * user chose is not given up because of a change somewhere else.
     */
    function candidate() {
      var found = null;
      out.days.forEach(function (d) {
        d.slots.forEach(function (x) {
          var w = x.wish;
          if (w && x.pinned && !x.done && !w.keep && !tried[x.id] && (!found || x.id === id) && x.at + x.dur > clockOn(d.date, opts) &&
            (x.id === id || natural[x.id] || (w.home.date === w.date && Math.abs(w.home.at - w.at) < 5 && !(w.own && w.home.dur && w.home.dur !== w.dur)))) found = x;
        });
      });
      return found;
    }
    /**
     * Work that was cut off a session the user placed comes back to it when there is room behind it. Not when the user
     * chose its length, and what belongs before it stays there.
     */
    function join() {
      var gap = Math.max(0, rules.breakMin || 0), most = rules.maxChunk > 0 ? rules.maxChunk : Infinity;
      function longer(date, a, mins, credit) {
        var end = a.at + a.dur + mins;
        if (mins < 1 || a.dur + mins > most || end > Math.max(dayPlan(date, rules).end, a.at + a.dur)) return false;
        var wish = Object.assign({}, a.wish, { grown: { dur: a.dur + mins, credit: round2(a.credit + credit) } });
        var next = layOut(rules, queue, changed(out.days, a.id, { wish: wish }), opts), f = findSlot(next.days, a.id);
        if (!f || f.slot.at !== a.at || f.slot.dur !== wish.grown.dur) return false;
        out = next;
        return true;
      }
      return out.days.some(function (d) {
        return d.slots.some(function (a, i) {
          var w = a.wish, b = d.slots[i + 1], rest = 0, before = w ? w.before : 0;
          if (!w || w.own || w.keep || !a.pinned || a.done || !(a.credit > 0) || a.dur < (w.grown || w).dur || joined[a.id + a.dur]) return false;
          joined[a.id + a.dur] = true;
          out.days.forEach(function (day) {
            day.slots.forEach(function (x) {
              if (x.itemId !== a.itemId || x.id === a.id) return;
              if (x.done || x.pinned) before -= x.credit; else rest += x.credit;
            });
          });
          rest -= Math.max(0, before);
          return (rest > DONE_EPSILON && longer(d.date, a, Math.round(rest * a.dur / a.credit), rest)) ||
            (!!b && b.itemId === a.itemId && !b.pinned && !b.done && b.at - a.at - a.dur < gap + 5 && longer(d.date, a, b.dur, b.credit));
        });
      });
    }
    settle();
    for (var n = 0; n < 12; n++) {
      var s = candidate();
      if (!s) {
        if (!join()) break;
        settle();
        tried = {};
        continue;
      }
      tried[s.id] = true;
      var w = s.wish, days = changed(out.days, s.id, { pinned: false, wish: null }), back = w.home.date === w.date && Math.abs(w.home.at - w.at) < 5, here = findSlot(out.days, s.id).day;
      var auto = layOut(rules, queue, days, Object.assign({}, opts, { until: w.date })).days.find(function (d) { return d.date === w.date; });
      var twin = auto && (twinOf([auto], w.date, s) || (work(auto) === work(here) && auto.slots.find(function (x) { return x.itemId === s.itemId && !x.done && x.at === s.at; })));
      if (!twin || !(back || natural[s.id] || work(auto) === work(here))) continue;
      out = layOut(rules, queue, days, opts);
      if (s.id === id) id = twin.id;
      tried = {}; // now that this one is free again, others may fit too
    }
    out.days.forEach(function (d) { d.slots.forEach(function (x) { if (x.wish) delete x.wish.grown; }); });
    out.id = id;
    return out;
  }

  function layOut(rules, queue, oldSchedule, opts) {
    var gap = Math.max(0, rules.breakMin || 0), minChunk = rules.minChunk || 5;
    var maxChunk = rules.maxChunk > 0 ? rules.maxChunk : Infinity;
    var balanced = rules.mode === "balanced", lastNight = opts.today ? addDays(opts.today, -1) : "";
    var known = {}, slots = {}, credit = {}, usedIds = {}, comments = {}, parked = {};

    function clock(date) { return clockOn(date, opts); }
    var blocks = {};
    function blocksOn(date) { return blocks[date] || (blocks[date] = blocksFor(date, rules)); }
    function current(date) {
      return date === opts.today || (date === lastNight && dayPlan(date, rules).on && dayPlan(date, rules).end > clock(date));
    }

    queue.forEach(function (q) { known[q.id] = q; });
    /** Fixes a session where it is; everything else is laid out around it. */
    function keep(date, s) {
      s.fixed = true; // only while planning
      (slots[date] = slots[date] || []).push(s);
      usedIds[s.id] = true;
      if (s.itemId) credit[s.itemId] = (credit[s.itemId] || 0) + (s.credit || 0);
    }
    function letGo(s) { if (s.comment) (comments[s.itemId] = comments[s.itemId] || []).push(s.comment); }

    // 1. What nobody moves: finished sessions and events.
    var open = [], held = {}, wishes = [];
    oldSchedule.forEach(function (d) {
      (d.slots || []).forEach(function (s) {
        if (s.done || (!s.itemId && s.pinned)) keep(d.date, copy(s));
        else if (known[s.itemId]) {
          open.push({ date: d.date, slot: s });
          if (s.pinned) held[s.itemId] = (held[s.itemId] || 0) + (s.credit || 0);
        }
      });
    });

    // 2. The day so far: what is running now, and what is over but was not ticked off.
    function goesOn(date, s) {
      var plan = dayPlan(date, rules), q = known[s.itemId], w = s.wish;
      if (hit(slotsAround(date, slots, 0), s.at, s.dur)) return false; // an event took its time
      if (s.pinned) return plan.on || !(w && w.off);
      return plan.on && s.at >= plan.start && s.at + s.dur <= plan.end && !(q.from > date) &&
        q.min1x - (credit[s.itemId] || 0) - (held[s.itemId] || 0) > DONE_EPSILON && !hit(blocksOn(date), s.at, s.dur);
    }
    open.forEach(function (o) {
      var now = clock(o.date), over = o.slot.at + o.slot.dur <= now;
      if (o.slot.id === opts.free || !(o.slot.pinned || o.slot.wish || o.slot.at <= now)) return letGo(o.slot);
      var s = copy(o.slot);
      // Work finished in another plan or on another device can cover a session that looks missed here.
      if (over && !(s.wish && s.wish.own) && (credit[s.itemId] || 0) + s.credit > known[s.itemId].min1x + 5) return letGo(s);
      if (over ? s.pinned || (opts.leaveMissed && current(o.date) && !(opts.go && opts.go[s.id])) : s.at <= now && goesOn(o.date, s)) return keep(o.date, s);
      if (s.pinned && !s.wish) s.wish = wishHere(o.date, s);
      if (s.pinned && s.at <= now && s.dur > s.wish.dur) s.wish.grown = { dur: s.dur, credit: s.credit }; // it is running, so it stays as it is
      if (s.wish && !over && s.wish.at + (s.wish.grown || s.wish).dur > clock(s.wish.date)) wishes.push(s); else letGo(s);
    });

    // 3. Sessions the user has placed, the newest first: where two meet, the older one makes room.
    wishes.sort(function (a, b) { return b.wish.t - a.wish.t; }).forEach(function (s) {
      var w = s.wish, plan = dayPlan(w.date, rules), now = clock(w.date), dur = (w.grown || w).dur, work = (w.grown || w).credit, spot = null;
      if (!w.own) { // other sessions may have covered part of its work by now
        var left = known[s.itemId].min1x - (credit[s.itemId] || 0);
        if (left <= DONE_EPSILON) return letGo(s);
        if (work > left) { dur = Math.max(5, Math.round(dur * left / work)); work = left; }
      }
      if (plan.on || !w.off) {
        var praying = blocksOn(w.date).filter(function (b) { return b.prayer; }), inside = plan.on && w.at >= plan.start, wall = hit(praying.concat(slotsAround(w.date, slots, 0)), w.at, dur);
        if (!wall) spot = { at: w.at, dur: dur };
        else if (w.at <= now && wall.start > now) spot = { at: w.at, dur: wall.start - w.at }; // it has begun, and runs until then
        else spot = fitNear(Math.max(w.at, up5(now)), dur, praying.concat(slotsAround(w.date, slots, gap)), minChunk, Math.max(inside ? plan.start : 0, up5(now)), Math.max(plan.on ? plan.end : 0, w.at + dur));
      }
      if (!spot) { // no room that day: planned like any other work, until there is
        (parked[s.itemId] = parked[s.itemId] || []).push(w);
        return letGo(s);
      }
      s.at = spot.at;
      s.dur = spot.dur;
      s.credit = round2(work * spot.dur / dur);
      s.pinned = true;
      keep(w.date, s);
    });

    // 4. The rest, day by day.
    var lanes = [], laneByName = {}, order = {};
    queue.map(function (q, i) { return { q: q, i: i }; }).sort(function (a, b) {
      return rank(a.q) - rank(b.q) ||
        (a.q.due || "9999").localeCompare(b.q.due || "9999") || a.i - b.i;
    }).forEach(function (e, n) {
      order[e.q.id] = n;
      var left = e.q.min1x - (credit[e.q.id] || 0);
      if (left <= DONE_EPSILON) return;
      var name = balanced ? "$" + e.q.track : "$";
      if (!laneByName[name]) lanes.push(laneByName[name] = { used: 0, items: [] });
      laneByName[name].items.push({
        q: e.q, rank: rank(e.q), left1x: left, laid: 0, mins: Math.max(5, Math.round(left / speedOf(rules, e.q.track))), n: 0, waits: 0
      });
    });

    function workLeft() { return lanes.some(function (l) { return l.items.length; }); }

    /** Sessions the user moved later on their own day: what came after them waits for them. */
    function leads(date) {
      return (slots[date] || []).filter(function (s) {
        return s.fixed && s.pinned && !s.done && s.wish && s.wish.home.date === date && s.at > s.wish.home.at && known[s.itemId];
      });
    }
    /** How much of its own task (1x minutes) still goes before a moved session. */
    function before1x(s, date) {
      var item = null;
      lanes.forEach(function (l) { l.items.forEach(function (it) { if (it.q.id === s.itemId) item = it; }); });
      var left = s.wish.before - (item ? item.laid : 0);
      Object.keys(slots).forEach(function (d) {
        slots[d].forEach(function (x) {
          if (x.itemId === s.itemId && x.id !== s.id && (x.done || (x.fixed && (d < date || (d === date && x.at < s.at))))) left -= x.credit || 0;
        });
      });
      return left;
    }
    /** When a task may start on a date: work never overtakes a moved session of the same task or an earlier one. */
    function waitFor(q, date) {
      return leads(date).reduce(function (t, s) {
        if (balanced && known[s.itemId].track !== q.track) return t;
        return order[s.itemId] < order[q.id] || (s.itemId === q.id && before1x(s, date) <= DONE_EPSILON) ? Math.max(t, s.at) : t;
      }, 0);
    }
    function head(lane, date) { return lane.items.find(function (it) { return !it.q.from || it.q.from <= date; }); }

    /** Highest priority first; between equals, the category that has had the least time so far. */
    function pickNext(date, cursor, shut) {
      var best = null;
      lanes.forEach(function (l) {
        var item = shut.indexOf(l) === -1 && head(l, date);
        if (item && waitFor(item.q, date) <= cursor && (!best || item.rank < best.item.rank ||
            (item.rank === best.item.rank && l.used < best.lane.used))) best = { lane: l, item: item };
      });
      return best;
    }

    /** How long the next session of a task is when `room` minutes are free and `left` may still be planned. 0: only a scrap would fit. */
    function piece(mins, room, left, least) {
      var most = Math.min(mins, maxChunk, room, left);
      if (most < mins && mins <= room && mins <= maxChunk && mins - left < least) most = mins; // slightly over the day's limit beats a few minutes on another day
      if (most === mins) return mins;
      if (mins - most < least) most = mins - least;
      if (down5(most) >= least) most = down5(most);
      return most >= least ? most : 0;
    }
    function pieces(mins) { return Math.ceil(mins / maxChunk) || 1; }
    function spentOn(date) { return (slots[date] || []).reduce(function (a, s) { return a + (s.itemId ? s.dur : 0); }, 0); }
    function busyOn(date) { return blocksOn(date).concat(slotsAround(date, slots, gap)); }

    /** Whether work that only fits here in scraps has a proper place on the next day with hours. */
    function fitsSoon(mins, date) {
      for (var i = 1; i <= 7; i++) {
        var day = addDays(date, i), p = dayPlan(day, rules);
        if (p.on && p.budget > 0) return piece(mins, longest(p.start, p.end, busyOn(day)), p.budget - spentOn(day), Math.min(minChunk, p.budget, maxChunk)) > 0;
      }
      return false;
    }

    /**
     * Lays out one day, without writing it down yet. Where a session could either be split or wait for a longer
     * stretch, `given` holds the answers so far (true: wait); the first time it always splits.
     */
    function layDay(date, plan, busy, given) {
      var least = Math.min(minChunk, plan.budget, maxChunk), cursor = Math.max(plan.start, up5(clock(date))), shut = [], asked = 0;
      var r = { laid: [], waited: [], choices: given.slice(), given: given.length, splits: 0, used: spentOn(date), end: plan.start };
      while (cursor < plan.end) {
        var next = pickNext(date, cursor, shut);
        if (!next) { // everything left waits for a moved session: go on from the first one
          cursor = lanes.reduce(function (t, l) {
            var it = shut.indexOf(l) === -1 && head(l, date);
            return it ? Math.min(t, waitFor(it.q, date)) : t;
          }, Infinity);
          continue;
        }
        var lane = next.lane, item = next.item, speed = speedOf(rules, item.q.track);
        var ahead = leads(date).filter(function (s) { return s.itemId === item.q.id && s.at > cursor; })
          .reduce(function (m, s) { return Math.min(m, before1x(s, date)); }, Infinity);
        var mins = Math.min(item.mins, Math.max(5, Math.round(ahead / speed))); // the rest goes after the moved session
        var left = plan.budget - r.used;
        if (left < Math.min(least, mins)) break;
        var win = freeFrom(cursor, plan.end, busy);
        if (!win) break;
        var room = win.end - win.start, take = piece(mins, room, left, least);
        if (take < mins) {
          var later = longest(win.end, plan.end, busy);
          if (!take) {
            var half = Math.ceil(mins / 2); // two short sessions are better than none
            if (piece(mins, later, left, least)) { cursor = win.end; continue; }
            if (item.waits < 2 && fitsSoon(mins, date)) { r.waited.push(item); shut.push(lane); continue; }
            if (half > Math.min(room, left, maxChunk)) { cursor = win.end; continue; }
            take = half;
          } else if (1 + pieces(mins - take) > pieces(mins)) {
            if (room < Math.min(mins, maxChunk, left) && piece(mins, later, left, least) > take) {
              if (asked === r.choices.length) r.choices.push(false);
              if (r.choices[asked++]) { cursor = win.end; continue; }
            }
            r.splits++;
          }
        }
        var got = take >= item.mins ? item.left1x : round2(take * speed);
        r.laid.push({ lane: lane, item: item, place: take >= item.mins ? lane.items.indexOf(item) : -1, mins: item.mins, left1x: item.left1x, at: win.start, dur: take, credit: got });
        lane.used += take;
        item.laid += got;
        if (take >= item.mins) lane.items.splice(lane.items.indexOf(item), 1);
        else { item.mins -= take; item.left1x -= got; }
        r.used += take;
        r.end = win.start + take;
        cursor = r.end + gap;
      }
      r.cost = r.splits * SPLIT_COST + r.end * LATE_COST - r.used;
      return r;
    }
    function takeBack(r) {
      r.laid.reverse().forEach(function (x) {
        if (x.place !== -1) x.lane.items.splice(x.place, 0, x.item);
        x.lane.used -= x.dur;
        x.item.laid -= x.credit;
        x.item.mins = x.mins;
        x.item.left1x = x.left1x;
      });
    }
    function write(date, r) {
      r.waited.forEach(function (item) { item.waits++; });
      r.laid.forEach(function (x) {
        var q = x.item.q, id;
        do { id = q.id + "~" + (++x.item.n); } while (usedIds[id]);
        usedIds[id] = true;
        (slots[date] = slots[date] || []).push({
          id: id, itemId: q.id, track: q.track, title: q.title, note: q.note || "",
          at: x.at, dur: x.dur, credit: x.credit, done: false, pinned: false, wish: (parked[q.id] || []).shift() || null,
          comment: (comments[q.id] || []).shift() || "", mt: 0
        });
      });
    }

    var date = rules.startDate;
    if (opts.today && opts.today > date) date = lastNight >= date && dayPlan(lastNight, rules).end > clock(lastNight) ? lastNight : opts.today; // its hours may run past midnight into now

    for (var guard = 0; guard < MAX_DAYS && workLeft() && !(opts.until && date > opts.until); guard++, date = addDays(date, 1)) {
      var plan = dayPlan(date, rules);
      if (!plan.on || !(plan.budget > 0)) continue;
      // Try the ways to lay out this day, and keep the best one. Most days have only one.
      var busy = busyOn(date), todo = [[]], best = null;
      for (var tries = 0; todo.length && tries < MAX_TRIES; tries++) {
        var r = layDay(date, plan, busy, todo.pop());
        if (!best && !r.choices.length) { write(date, r); break; }
        takeBack(r);
        for (var i = r.given; i < r.choices.length; i++) todo.push(r.choices.slice(0, i).concat(!r.choices[i]));
        if (!best || r.cost < best.cost) best = r;
      }
      if (best) write(date, layDay(date, plan, busy, best.choices));
    }

    var days = Object.keys(slots).sort().map(function (d) {
      slots[d].forEach(function (s) { delete s.fixed; });
      return { id: d, date: d, slots: sortSlots(slots[d]) };
    });
    labelParts(days, known, comments);

    var unscheduled = [];
    lanes.forEach(function (l) {
      l.items.forEach(function (it) { unscheduled.push({ id: it.q.id, title: it.q.title, mins: it.mins }); });
    });
    return { days: days, unscheduled: unscheduled };
  }

  function sortSlots(list) { return list.sort(function (a, b) { return a.at - b.at; }); }

  /** Refreshes slot text from the task list, numbers split tasks, and keeps leftover comments. */
  function labelParts(days, known, comments) {
    var groups = {};
    days.forEach(function (d) {
      d.slots.forEach(function (s) {
        if (s.itemId && known[s.itemId]) (groups[s.itemId] = groups[s.itemId] || []).push(s);
      });
    });
    Object.keys(groups).forEach(function (id) {
      var q = known[id], g = groups[id];
      g.forEach(function (s, i) {
        s.title = q.title + (g.length > 1 ? " (" + (i + 1) + "/" + g.length + ")" : "");
        s.track = q.track;
        s.note = q.note || "";
      });
      var extra = comments[id] || [];
      if (extra.length) {
        var last = g[g.length - 1];
        last.comment = [last.comment].concat(extra).filter(Boolean).join(" · ");
      }
    });
  }

  /** Unfinished work whose end has passed, moved sessions included. */
  function missedSlots(schedule, today, nowMin) {
    var out = [];
    (schedule || []).forEach(function (d) {
      var off = d.date === today ? 0 : d.date === addDays(today, -1) ? DAY : null;
      d.slots.forEach(function (s) {
        if (s.done || (s.pinned && !s.itemId) || d.date > today) return;
        if (off === null || s.at + s.dur <= nowMin + off) out.push(s);
      });
    });
    return out;
  }

  /** Tasks whose last unfinished session falls after their due date. */
  function lateItems(schedule, queue) {
    var finish = {};
    (schedule || []).forEach(function (d) {
      d.slots.forEach(function (s) { if (!s.done && s.itemId) finish[s.itemId] = d.date; });
    });
    return queue.filter(function (q) { return q.due && finish[q.id] && finish[q.id] > q.due; })
      .map(function (q) { return { id: q.id, title: q.title, due: q.due, finish: finish[q.id] }; });
  }

  return {
    toMin: toMin, fmtTime: fmtTime, parseDuration: parseDuration, fmtDuration: fmtDuration,
    isoToDate: isoToDate, dateToIso: dateToIso, addDays: addDays, isoWeekday: isoWeekday,
    dayPlan: dayPlan, speedOf: speedOf, blocksFor: blocksFor, prayerClash: prayerClash, inTheWay: inTheWay, sortSlots: sortSlots,
    generateSchedule: generateSchedule, moveSession: moveSession, findSlot: findSlot, wishHere: wishHere, homeOf: homeOf, release: release, newest: newest, workBefore: workBefore,
    missedSlots: missedSlots, lateItems: lateItems
  };
})();
