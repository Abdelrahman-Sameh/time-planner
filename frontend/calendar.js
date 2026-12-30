/* Day, week and month: drag to move, drag the lower edge to resize, tap to open, tap empty space to add.
 * Knows nothing about storage; every change is reported through callbacks. */
window.PlannerCalendar = (function () {
  var E = window.PlannerEngine;
  var PX = 0.9;        // pixels per minute
  var SNAP = 5;        // minutes
  var HOLD_MS = 300;   // touch: hold before a drag starts, so that swiping still scrolls
  var drag = null;

  function div(cls, text) {
    var d = document.createElement("div");
    d.className = cls;
    if (text) d.textContent = text;
    return d;
  }

  /** Visible minutes: every working window and session of the shown days, rounded to hours. */
  function visibleRange(o) {
    var lo = Infinity, hi = -Infinity;
    o.dates.forEach(function (date) {
      var p = E.dayPlan(date, o.rules);
      if (p.on) { lo = Math.min(lo, p.start); hi = Math.max(hi, p.end); }
      E.blocksFor(date, o.rules).forEach(function (b) {
        if (b.routine && b.sameDay) { lo = Math.min(lo, b.start); hi = Math.max(hi, Math.min(b.end, Math.max(1440, b.start + 60))); }
      });
      o.slotsOn(date).forEach(function (s) { lo = Math.min(lo, s.at); hi = Math.max(hi, s.at + s.dur); });
    });
    if (lo === Infinity) { lo = 540; hi = 1020; }
    return { lo: Math.floor(lo / 60) * 60, hi: Math.ceil(hi / 60) * 60 };
  }

  /**
   * o: { dates, rules, today, nowMin, slotsOn(date), colorOf(slot), sky(from, to), skyAt(date, minute),
   *      routineDone(id, date), onMove(id, date, at, dur), onOpen(id), onCreate(date, at), onRoutine(id, date) }
   */
  function render(box, o) {
    var r = visibleRange(o), height = (r.hi - r.lo) * PX;
    var root = div("cal");
    var hours = div("cal-hours");
    hours.append(div("cal-head"));
    var scale = div("cal-scale");
    scale.style.height = height + "px";
    scale.style.setProperty("--sky", o.sky(r.lo, r.hi)); // night, dawn, day and sunset beside the hours
    var clockAt = o.dates.indexOf(o.today) !== -1 && o.nowMin >= r.lo && o.nowMin <= r.hi ? o.nowMin : -1;
    for (var h = r.lo; h <= r.hi; h += 60) {
      if (clockAt >= 0 && Math.abs(h - clockAt) * PX < (h === r.lo ? 28 : 19)) continue; // the clock stands there
      var tick = div("cal-tick" + (h === r.lo ? " first" : h === r.hi ? " last" : ""), E.fmtTime(h));
      tick.style.top = (h - r.lo) * PX + "px";
      scale.append(tick);
    }
    if (clockAt >= 0) {
      var clock = div("cal-clock", E.fmtTime(clockAt));
      clock.style.top = (clockAt - r.lo) * PX + "px";
      scale.append(clock);
    }
    hours.append(scale);
    root.append(hours);

    var columns = o.dates.map(function (date, i) {
      var wrap = div("cal-day" + (date === o.today ? " is-today" : ""));
      var plan = E.dayPlan(date, o.rules), head = div("cal-head");
      head.append(div("cal-dow", window.PlannerDays.DAY_NAMES[E.isoWeekday(date)]), div("cal-num", String(+date.slice(8))));
      if (plan.label) { // written once where it begins; the other days are only tinted
        head.classList.add("special");
        head.title = plan.label;
        if (!i || E.dayPlan(o.dates[i - 1], o.rules).label !== plan.label) head.append(div("cal-label", plan.label));
      }
      wrap.append(head);
      var col = div("cal-col");
      col.style.height = height + "px";
      col.style.backgroundSize = "100% " + 60 * PX + "px";
      wrap.append(col);
      root.append(wrap);

      function strip(cls, from, to, text) {
        from = Math.max(from, r.lo); to = Math.min(to, r.hi);
        if (to <= from) return null;
        var s = div(cls, text);
        s.style.top = (from - r.lo) * PX + "px";
        s.style.height = (to - from) * PX + "px";
        col.append(s);
        return s;
      }
      if (!plan.on) strip("cal-off", r.lo, r.hi);
      else { strip("cal-off", r.lo, plan.start); strip("cal-off", plan.end, r.hi); }
      E.blocksFor(date, o.rules).forEach(function (b) {
        var node = strip("cal-busy" + (b.prayer ? " cal-prayer" : b.routine ? " cal-routine" + (o.routineDone(b.routine, b.date) ? " done" : "") : ""), b.start, b.end, b.name);
        if (node && b.prayer) node.style.setProperty("--sky", o.skyAt(date, b.start));
        if (!node || !b.routine) return;
        node.tabIndex = 0;
        node.setAttribute("role", "button");
        node.addEventListener("click", function (e) { e.stopPropagation(); o.onRoutine(b.routine, b.date); });
        node.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); o.onRoutine(b.routine, b.date); } });
      });
      if (date === o.today && o.nowMin >= r.lo && o.nowMin <= r.hi) {
        var now = div("cal-now");
        now.style.top = (o.nowMin - r.lo) * PX + "px";
        col.append(now);
      }

      var prevEnd = -1;
      o.slotsOn(date).forEach(function (s) {
        var node = div("cal-slot " + o.colorOf(s) + (s.done ? " done" : "") + (s.pinned ? " pinned" : ""));
        node.dataset.id = s.id;
        node.tabIndex = 0;
        node.setAttribute("role", "button");
        node.setAttribute("aria-label", s.title + ", " + E.fmtTime(s.at) + ", " + E.fmtDuration(s.dur) + ". Open to edit");
        node.title = s.title + "\n" + E.fmtTime(s.at) + "–" + E.fmtTime(s.at + s.dur) + (s.pinned && s.itemId && !s.done ? "\nPlaced by you" : "");
        var tall = Math.max(16, s.dur * PX - 1);
        node.style.top = Math.min((s.at - r.lo) * PX, height - tall) + "px"; // a short last session stays inside the day
        node.style.height = tall + "px";
        if (s.at < prevEnd) node.style.left = "40%"; // overlapping pinned sessions stay visible
        prevEnd = Math.max(prevEnd, s.at + s.dur);
        var px = s.dur * PX, title = div("cal-title", s.title);
        if (px < 34) node.classList.add("tiny"); // one line: time and title side by side
        else title.style.webkitLineClamp = Math.max(1, Math.floor((px - 18) / 15));
        node.append(div("cal-time", E.fmtTime(s.at)), title, div("cal-grip"));
        node.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); o.onOpen(s.id); }
        });
        node.addEventListener("pointerdown", function (e) { press(e, node, s, date, o, r, columns); });
        col.append(node);
      });

      col.addEventListener("click", function (e) {
        if (e.target.closest(".cal-slot")) return;
        var at = r.lo + (e.clientY - col.getBoundingClientRect().top) / PX;
        o.onCreate(date, Math.floor(at / 15) * 15);
      });
      return { date: date, col: col };
    });

    // Must exist before the touch starts, otherwise the browser ignores preventDefault.
    root.addEventListener("touchmove", function (e) { if (drag && drag.active) e.preventDefault(); }, { passive: false });
    root.addEventListener("contextmenu", function (e) { if (drag) e.preventDefault(); });
    box.replaceChildren(root);
  }

  /** How full a day is: one piece per subject, as long as its time. What is done is solid. */
  function load(x, most) {
    var bar = div("load");
    x.parts.forEach(function (p) {
      var part = div("load-part " + p.cls + (p.done ? " done" : ""));
      part.style.width = p.mins / most * 100 + "%";
      bar.append(part);
    });
    return bar;
  }

  /**
   * A month as a grid. o: { dates, month "YYYY-MM-", today, dayLabel(date), info(date), onDay(date) }
   * info: { planned, done, parts, events, due, routines, routinesDone, habits, off, label }
   */
  function renderMonth(box, o) {
    var root = div("month");
    o.dates.slice(0, 7).forEach(function (d) { root.append(div("month-head", o.dayLabel(d))); });
    var infos = o.dates.map(o.info), most = Math.max.apply(null, infos.map(function (x) { return x.planned; }).concat(60));
    o.dates.forEach(function (date, i) {
      var x = infos[i], cell = document.createElement("button");
      cell.className = "month-day" + (date === o.today ? " is-today" : "") + (date.slice(0, 8) !== o.month ? " other" : "") + (x.off ? " off" : "");
      cell.append(div("month-num", String(+date.slice(8))));
      if (x.label) {
        cell.classList.add("special");
        if (i % 7 === 0 || infos[i - 1].label !== x.label) cell.append(div("month-label", x.label));
      }
      if (x.planned) cell.append(load(x, most), div("month-text", E.fmtDuration(x.planned)));
      if (x.routines && date <= o.today) {
        var r = div("month-text", x.routinesDone + "/" + x.routines), word = document.createElement("span");
        word.className = "month-word";
        word.textContent = " routines";
        r.append(word);
        cell.append(r);
      }
      x.due.slice(0, 1).forEach(function (t) { cell.append(div("month-tag due", "Due: " + t)); });
      x.events.slice(0, 2).forEach(function (t) { cell.append(div("month-tag", t)); });
      if (x.habits.length) cell.append(div("month-tag habit-tag", x.habits.length === 1 ? x.habits[0] : x.habits.length + " habits"));
      cell.setAttribute("aria-label", date + ", " + E.fmtDuration(x.planned) + " planned, " + x.events.concat(x.due, x.habits).join(", "));
      cell.addEventListener("click", function () { o.onDay(date); });
      root.append(cell);
    });
    box.replaceChildren(root);
  }

  function press(e, node, slot, date, o, r, columns) {
    if (e.button !== 0 || drag) return;
    var resize = e.target.classList.contains("cal-grip");
    var from = columns.findIndex(function (c) { return c.date === date; });
    var grab = e.clientY - columns[from].col.getBoundingClientRect().top;
    var x0 = e.clientX, y0 = e.clientY;
    var at = slot.at, dur = slot.dur, to = from;
    var timeLabel = node.querySelector(".cal-time");
    var hold = null;
    drag = { active: false };

    function begin() {
      drag.active = true;
      try { node.setPointerCapture(e.pointerId); } catch (err) {}
      node.classList.add("dragging");
    }
    function move(ev) {
      if (ev.pointerId !== e.pointerId) return;
      if (!drag.active) {
        if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 6) return;
        if (e.pointerType !== "mouse" && !resize) return finish(); // a swipe, not a hold
        begin();
      }
      var y = ev.clientY - columns[from].col.getBoundingClientRect().top;
      var delta = Math.round((y - grab) / PX / SNAP) * SNAP;
      if (resize) {
        dur = Math.max(SNAP, slot.dur + delta);
        node.style.height = dur * PX - 1 + "px";
      } else {
        at = Math.min(r.hi - SNAP, Math.max(r.lo, Math.round((slot.at + delta) / SNAP) * SNAP));
        columns.forEach(function (c, i) {
          var b = c.col.getBoundingClientRect();
          if (ev.clientX >= b.left && ev.clientX < b.right) to = i;
        });
        var dx = columns[to].col.getBoundingClientRect().left - columns[from].col.getBoundingClientRect().left;
        node.style.transform = "translate(" + dx + "px," + (at - slot.at) * PX + "px)";
      }
      timeLabel.textContent = E.fmtTime(at) + "–" + E.fmtTime(at + dur);
    }
    function finish() {
      clearTimeout(hold);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      node.classList.remove("dragging");
      drag = null;
    }
    function up(ev) {
      if (ev.pointerId !== e.pointerId) return;
      var active = drag.active;
      finish();
      if (!active) return o.onOpen(slot.id);
      if (to !== from || at !== slot.at || dur !== slot.dur) o.onMove(slot.id, columns[to].date, at, dur);
    }
    function cancel() {
      finish();
      node.style.transform = "";
      node.style.height = Math.max(16, slot.dur * PX - 1) + "px";
      timeLabel.textContent = E.fmtTime(slot.at);
    }
    if (resize) begin();
    else if (e.pointerType !== "mouse") hold = setTimeout(begin, HOLD_MS);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  return { render: render, renderMonth: renderMonth, load: load, isDragging: function () { return !!drag; } };
})();
