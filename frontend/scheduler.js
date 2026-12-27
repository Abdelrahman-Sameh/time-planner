/* Scheduling engine: pure functions, no DOM, no storage.
 *
 * Times inside a day are minutes from that day's midnight ("at") and may exceed 1440
 * when a working window runs past midnight. Weekdays are 0 = Sunday .. 6 = Saturday.
 */
window.PlannerEngine = (function () {
  var DAY = 1440;
  var MAX_DAYS = 1095; // stop looking for free time after three years
  var DONE_EPSILON = 3; // leftover 1x minutes that are only rounding noise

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

  /** Working window for a date: the first matching exception wins, otherwise the weekly pattern. */
  function dayPlan(iso, rules) {
    var wd = isoWeekday(iso);
    var src = null, label = "";
    (rules.exceptions || []).some(function (x) {
      if (iso < x.from || iso > x.to || !appliesOn(x.days, wd)) return false;
      src = { on: !x.off, start: x.start, end: x.end, budget: x.budget };
      label = x.name || "";
      return true;
    });
    if (!src) src = rules.week[wd];
    var start = toMin(src.start), end = toMin(src.end), budget = src.budget, special = src !== rules.week[wd];
    if (end <= start) end += DAY;
    if (!special && rules.load) budget = Math.round(budget * rules.load[wd] / 5) * 5; // learned, see adapt.js
    if (src.on && rules.boost && rules.boost.mins > 0 && iso <= rules.boost.until) { // extra time to meet a due date
      budget += rules.boost.mins;
      end = Math.min(start + DAY - 1, end + rules.boost.mins);
    }
    return { on: !!src.on, start: start, end: end, budget: budget, label: label, special: special };
  }

  /** Minutes of estimated work done per minute of a category's sessions: the general pace, corrected by what was learned. */
  function speedOf(rules, track) {
    return Math.max(0.1, (rules.speed || 1) / (rules.pace && rules.pace[track] || 1));
  }

  /** Prayers, routines and recurring busy blocks that touch a date, including ones spilling over either midnight. */
  function blocksFor(iso, rules) {
    var out = [];
    [-1, 0, 1].forEach(function (off) {
      var day = addDays(iso, off), wd = isoWeekday(day);
      window.PlannerPrayer.forDate(day, rules.prayer).forEach(function (p) {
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

  /**
   * Moves a session out of prayer times: to the end of the prayer it starts in, and cut short before the next one.
   * `others` are more busy stretches to stay clear of, as { start, end }.
   */
  function fitAroundPrayers(iso, at, dur, rules, others) {
    var prayers = blocksFor(iso, rules).filter(function (b) { return b.prayer; }).concat(others || []);
    for (var i = 0; i <= prayers.length; i++) {
      var free = nextFree(at, Infinity, prayers);
      if (free.end - free.start >= Math.min(dur, 15)) return { at: free.start, dur: Math.min(dur, free.end - free.start) };
      at = free.end;
    }
    return { at: at, dur: dur };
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

  function rank(item) { return item.priority === "high" ? 0 : item.priority === "low" ? 2 : 1; }

  /**
   * Builds (or rebuilds) the schedule.
   * Finished and pinned slots of `oldSchedule` stay exactly where they are and count towards their task, except
   * that a pinned session gives way to prayer times and events. So does the session in progress, if it still fits.
   * Everything else is laid out again from `opts.today` / `opts.nowMin` onwards.
   * Returns { days, unscheduled: [{ id, title, mins }] }.
   */
  function generateSchedule(rules, queue, oldSchedule, opts) {
    opts = opts || {};
    var gap = Math.max(0, rules.breakMin || 0);
    var maxChunk = rules.maxChunk > 0 ? rules.maxChunk : Infinity;
    var balanced = rules.mode === "balanced";
    var known = {}, slots = {}, credit = {}, usedIds = {}, comments = {};

    /** The current time in minutes from a date's midnight; last night's hours may still be running. */
    function clock(date) {
      if (!opts.today || date > opts.today) return -Infinity;
      return date === opts.today ? opts.nowMin || 0 : date === addDays(opts.today, -1) ? (opts.nowMin || 0) + DAY : Infinity;
    }
    function hits(list, s) { return list.some(function (b) { return s.at < b.end && s.at + s.dur > b.start; }); }

    queue.forEach(function (q) { known[q.id] = q; });
    var events = {}, fixed = {};
    (oldSchedule || []).forEach(function (d) {
      events[d.date] = (d.slots || []).filter(function (s) { return !s.itemId && (s.pinned || s.done); });
      fixed[d.date] = (d.slots || []).filter(function (s) { return s.done || s.pinned; });
    });
    /** The unpinned session that is running now stays, unless something made it impossible. */
    function inProgress(date, s) {
      var now = clock(date), q = known[s.itemId], plan = dayPlan(date, rules);
      return q && s.at <= now && now < s.at + s.dur && plan.on && s.at >= plan.start && s.at + s.dur <= plan.end && !(q.from > date) &&
        q.min1x - (oldSchedule || []).reduce(function (a, d) {
          return d.slots.reduce(function (b, x) { return b + (x.itemId === s.itemId && (x.done || x.pinned) ? x.credit || 0 : 0); }, a);
        }, 0) > DONE_EPSILON && !hits(blocksFor(date, rules).concat(slotsAround(date, fixed, 0)), s);
    }
    (oldSchedule || []).forEach(function (d) {
      (d.slots || []).forEach(function (s) {
        var stays = s.done || (s.pinned ? !s.itemId || known[s.itemId] : inProgress(d.date, s));
        // An event wins over pinned work that is not over yet; the work is planned again.
        if (stays && !s.done && s.itemId && s.at + s.dur > clock(d.date) && hits(slotsAround(d.date, events, 0), s)) stays = false;
        if (stays) {
          s = JSON.parse(JSON.stringify(s));
          var past = s.at < clock(d.date);
          if (!s.done && s.itemId && !past && prayerClash(d.date, s.at, s.dur, rules)) {
            // Prayer times win over a pinned session. Events stay, because the planner cannot move an appointment.
            var fit = fitAroundPrayers(d.date, s.at, s.dur, rules);
            s.credit = Math.round((s.credit || 0) * fit.dur / s.dur * 100) / 100;
            s.at = fit.at;
            s.dur = fit.dur;
            var taken = d.slots.some(function (x) { return x.id !== s.id && (x.done || x.pinned) && x.at < s.at + s.dur && x.at + x.dur > s.at; });
            if (taken) {
              if (s.comment) (comments[s.itemId] = comments[s.itemId] || []).push(s.comment);
              return; // no room next to it: plan the work again instead
            }
          }
          s.fixed = true; // only while planning
          (slots[d.date] = slots[d.date] || []).push(s);
          usedIds[s.id] = true;
          if (s.itemId) credit[s.itemId] = (credit[s.itemId] || 0) + (s.credit || 0);
        } else if (s.itemId && s.comment) {
          (comments[s.itemId] = comments[s.itemId] || []).push(s.comment);
        }
      });
    });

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
        q: e.q, rank: rank(e.q), left1x: left, laid: 0, mins: Math.max(5, Math.round(left / speedOf(rules, e.q.track))), n: 0
      });
    });

    function workLeft() { return lanes.some(function (l) { return l.items.length; }); }

    /** Sessions of a date that were moved later ("lead"): what came after them waits for them. */
    function leads(date) {
      return (slots[date] || []).filter(function (s) { return s.lead && s.pinned && !s.done && known[s.itemId]; });
    }
    /** How much of its own task (1x minutes) still goes before a moved session. */
    function before1x(s, date) {
      var item = null;
      lanes.forEach(function (l) { l.items.forEach(function (it) { if (it.q.id === s.itemId) item = it; }); });
      var left = (s.before || 0) - (item ? item.laid : 0);
      Object.keys(slots).forEach(function (d) {
        slots[d].forEach(function (x) {
          if (x.itemId === s.itemId && x.id !== s.id && (x.done || x.fixed && (d < date || d === date && x.at < s.at))) left -= x.credit || 0;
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

    /** Highest priority first; between equals, the category that has had the least time so far. */
    function pickNext(date, cursor) {
      var best = null;
      lanes.forEach(function (l) {
        var item = l.items.find(function (it) { return !it.q.from || it.q.from <= date; });
        if (item && waitFor(item.q, date) <= cursor && (!best || item.rank < best.item.rank ||
            (item.rank === best.item.rank && l.used < best.lane.used))) best = { lane: l, item: item };
      });
      return best;
    }

    var date = rules.startDate;
    if (opts.today && opts.today > date) {
      var night = addDays(opts.today, -1); // its hours may run past midnight into now
      date = night >= date && dayPlan(night, rules).end > clock(night) ? night : opts.today;
    }

    for (var guard = 0; guard < MAX_DAYS && workLeft(); guard++, date = addDays(date, 1)) {
      var plan = dayPlan(date, rules);
      if (!plan.on || !(plan.budget > 0)) continue;
      var busy = blocksFor(date, rules).concat(slotsAround(date, slots, gap));
      var used = (slots[date] || []).reduce(function (a, s) { return a + (s.itemId ? s.dur : 0); }, 0);
      var minChunk = Math.min(rules.minChunk || 5, plan.budget, maxChunk);
      var cursor = plan.start;
      if (clock(date) > cursor) cursor = Math.ceil(clock(date) / 5) * 5;

      var next;
      while (cursor < plan.end) {
        next = pickNext(date, cursor);
        if (!next) { // everything left waits for a fixed session: go on from the first one
          var waits = lanes.map(function (l) {
            var it = l.items.find(function (x) { return !x.q.from || x.q.from <= date; });
            return it ? waitFor(it.q, date) : Infinity;
          });
          cursor = Math.min.apply(null, waits.concat(Infinity));
          continue;
        }
        var lane = next.lane, item = next.item, speed = speedOf(rules, item.q.track);
        var first = leads(date).filter(function (s) { return s.itemId === item.q.id && s.at > cursor; })
          .reduce(function (m, s) { return Math.min(m, before1x(s, date)); }, Infinity);
        var most = Math.max(5, Math.round(first / speed)); // the rest goes after the moved session
        var need = Math.min(minChunk, item.mins, most);
        var budgetLeft = plan.budget - used;
        if (budgetLeft < need) break;
        var win = nextFree(cursor, plan.end, busy);
        if (!win) break;
        var room = win.end - win.start;
        var take = Math.min(item.mins, room, budgetLeft, maxChunk, most);
        var rest = item.mins - take;
        if (rest > 0 && rest < minChunk && take < most) {
          // Never leave a tiny leftover: stretch slightly to finish, or hand some time to the next session.
          if (item.mins <= room && item.mins <= budgetLeft + minChunk) take = item.mins;
          else if (item.mins - minChunk >= minChunk) take = item.mins - minChunk;
          else if (rest < minChunk / 2 && item.mins > minChunk) take = need = Math.ceil(item.mins / 2); // 23 + 23 minutes are better than 45 + 1
        }
        if (take < need) { cursor = win.end; continue; }

        var id;
        do { id = item.q.id + "~" + (++item.n); } while (usedIds[id]);
        usedIds[id] = true;
        var finishes = take >= item.mins;
        var got = finishes ? item.left1x : Math.round(take * speed * 100) / 100;
        (slots[date] = slots[date] || []).push({
          id: id, itemId: item.q.id, track: item.q.track, title: item.q.title, note: item.q.note || "",
          at: win.start, dur: take, credit: got, done: false, pinned: false,
          comment: (comments[item.q.id] || []).shift() || "", mt: 0
        });
        cursor = win.start + take + gap;
        used += take;
        lane.used += take;
        if (finishes) lane.items.splice(lane.items.indexOf(item), 1);
        else { item.mins -= take; item.left1x -= got; item.laid += got; }
      }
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
    dayPlan: dayPlan, speedOf: speedOf, blocksFor: blocksFor, prayerClash: prayerClash, fitAroundPrayers: fitAroundPrayers, sortSlots: sortSlots,
    generateSchedule: generateSchedule,
    missedSlots: missedSlots, lateItems: lateItems
  };
})();
