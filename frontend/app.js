/* UI, persistence and optional Firestore sync. Planning logic lives in scheduler.js / store.js. */
(function () {
  var E = window.PlannerEngine, S = window.PlannerStore, I = window.PlannerImporter, C = window.PlannerCalendar, P = window.PlannerPrayer;
  var R = window.PlannerRoutines, A = window.PlannerAdapt, D = window.PlannerDays, Y = window.PlannerSky, T = window.PlannerTheme, F = window.PlannerShared, O = window.PlannerOrder, X = window.PlannerVersions, H = window.PlannerHabits, V = window.PlannerReview, N = window.PlannerChanges;
  var L = window.PlannerLibrary, lib = L.create(localStorage);
  var files = window.PlannerAutosave.create(showFiles), filesState = { state: "off" };
  var OLD_KEYS = ["study_planner_app_v2", "study_planner_app_v1"]; // single-plan storage: read once, never written
  var SYNC_CFG_KEY = "study_planner_firebase_v1";
  var VIEW_KEY = "study_planner_view";
  var NOTIFY_KEY = "study_planner_notify";
  var DAY_NAMES = D.DAY_NAMES;
  var DAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var PRIORITIES = [["high", "High"], ["normal", "Normal"], ["low", "Low"]];
  var COLORS = 8; // .c0 .. .c7 in styles.css; the last one is grey

  // --- Helpers ---
  function $(id) { return document.getElementById(id); }

  /** el("div", { class: "x", onclick: fn }, child, "text") — user text only ever becomes text nodes. */
  function el(tag, props) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v === undefined || v === null || v === false) return;
      if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
      else if (k === "value" || k === "checked") node[k] = v;
      else node.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var kids = [].concat(arguments[i]);
      kids.forEach(function (c) { if (c || c === 0) node.append(c); });
    }
    return node;
  }
  function svg(tag, props, child) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(props).forEach(function (k) { node.setAttribute(k, props[k]); });
    if (child) node.append(child);
    return node;
  }
  /** A <details> whose inside is built when it is opened: a plan has hundreds of days and tasks. */
  function lazy(box, body) {
    function build() { if (box.open && box.children.length < 2) box.append(body()); }
    box.addEventListener("toggle", build);
    build();
    return box;
  }
  /** A symbol from the top of index.html. */
  function icon(name) { return svg("svg", { class: "icon", "aria-hidden": "true" }, svg("use", { href: "#" + name })); }
  function field(label, input) { return el("label", { class: "field" }, el("span", {}, label), input); }
  function options(select, pairs, value) {
    pairs.forEach(function (p) { select.append(el("option", { value: p[0] }, p[1])); });
    select.value = value;
    return select;
  }
  function todayISO() { return E.dateToIso(new Date()); }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  /** "Mon, Dec 28", with the year when the date is far away. The formats are kept, because making one takes far longer than using it. */
  var nearDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
  var farDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  function prettyDate(iso) {
    var date = E.isoToDate(iso);
    return (Math.abs(date - Date.now()) > 183 * 864e5 ? farDate : nearDate).format(date);
  }
  function range(slot) { return E.fmtTime(slot.at) + "–" + E.fmtTime(slot.at + slot.dur); }

  // --- State ---
  function readPlan(id) {
    var raw = lib.read(id);
    return raw && S.normalize(raw, todayISO());
  }
  function loadState() {
    broken = [];
    var plans = lib.list(), current = lib.index().current;
    var ids = [current].concat(plans.map(function (p) { return p.id; })).filter(Boolean);
    for (var i = 0; i < ids.length; i++) {
      // A plan that cannot be read stays stored untouched; the next one is opened instead.
      try { var s = readPlan(ids[i]); if (s) return s; } catch (e) { console.warn("Could not read plan " + ids[i], e); broken.push(ids[i]); }
    }
    for (var k = 0; k < OLD_KEYS.length && !ids.length; k++) {
      try {
        var raw = localStorage.getItem(OLD_KEYS[k]);
        if (raw) return S.normalize(JSON.parse(raw), todayISO());
      } catch (e) { console.error("Could not read the old plan in " + OLD_KEYS[k], e); }
    }
    return S.emptyState(todayISO());
  }

  var broken; // ids of plans whose stored text is damaged
  var state = loadState();
  var seen = F.look(state); // tasks, settings, events and finished sessions as they were at the last save, see shared.js
  var openDays = {}, openTasks = {}, openStories = {};
  var calStart = "", view = "week";
  var unscheduled = [];
  var cloud = null, pushTimer = null;

  var unsaved = false; // the device refused to save: said until it works again
  function persist() {
    var was = unsaved;
    dropUndo();
    files.save(state);
    try { lib.write(state); lib.setCurrent(state.planId); unsaved = false; }
    catch (e) { unsaved = true; }
    if (was !== unsaved) renderBanners();
  }
  /** The plan as it was at the last save, before what the user is just typing into a field. Null if that is not certain. */
  function lastSaved() {
    try { var p = readPlan(state.planId); return p && p.rev === state.rev ? p : null; } catch (e) { return null; }
  }
  /** Call after every local change to `state`. */
  function save() {
    var news = F.note(seen, state, Date.now());
    seen = F.look(state);
    state.rev += 1;
    state.updatedAt = Date.now();
    persist();
    if (!state.apart && news.some(F.isShared) && lib.list().length > 1) shareSoon();
    if (cloud && cloud.ready) {
      setSyncUI("Syncing…", "badge-warn");
      clearTimeout(pushTimer);
      pushTimer = setTimeout(push, cloud.wait);
    }
  }
  function changed() { save(); renderAll(); }

  // --- What all plans have in common (see shared.js) ---
  var shareTimer = null, toSend = {};
  /** Waits for a short pause, so that typing an amount does not lay out every plan at every key. */
  function shareSoon() { clearTimeout(shareTimer); shareTimer = setTimeout(function () { share(true); }, 400); }
  function shareNow() { if (shareTimer) share(true); }
  /** Until the plans from the server have arrived, the empty plan of a new device has nothing to say. */
  function readyToShare(p) { return !(S.isBlank(p) && cloud && !cloud.fresh); }
  function finishOf(p) {
    var last = "";
    p.schedule.forEach(function (d) { if (d.slots.some(function (s) { return s.itemId && !s.done; })) last = d.date; });
    return last;
  }
  var unsettled = []; // settings that differed before they were shared; the user has to say which ones count
  /** Brings all plans in line, lays out the ones that changed, and says what that did to them if the user caused it. */
  function share(tell) {
    clearTimeout(shareTimer);
    shareTimer = null;
    // Fields being edited belong to `state`, so meanwhile a copy stands in for it.
    var held = typing(), open = held ? S.clone(state) : state, told = [];
    var plans = allPlans().filter(readyToShare).map(function (p) { return p === state ? open : p; });
    F.align(plans).forEach(function (x) {
      var p = x.plan, was = finishOf(p), missed = A.late(p).length, left = [];
      if (p === open && held) return whenIdle(share);
      if (x.moved && p.rules.auto) {
        var out = E.generateSchedule(A.rules(p), S.planQueue(p), p.schedule, clock());
        p.schedule = out.days;
        p.dirty = false;
        left = out.unscheduled;
      } else if (x.moved) p.dirty = true;
      if (p === open) { // news from another plan reached the open one
        seen = F.look(state);
        unscheduled = left;
        persist();
        if (x.moved) { renderAll(); send(p); }
        return;
      }
      try { lib.write(p); } catch (e) { return toast("Could not save on this device: storage is full or blocked"); }
      files.save(p);
      if (!x.moved) return;
      send(p);
      if (x.keys.every(function (k) { return k.slice(0, 5) === "tick:"; })) return; // a routine says enough by itself
      var now = finishOf(p), late = A.late(p).length, moved = now && was && now !== was;
      told.push("“" + p.rules.name + "”" + (left.length ? ", which has no free time left for " + left.length + (left.length === 1 ? " task" : " tasks") : moved ? ", which now finishes " + prettyDate(now) + ", not " + prettyDate(was) : "") + (late > missed ? (moved || left.length ? " and" : ", which") + " misses " + late + (late === 1 ? " due date" : " due dates") : ""));
    });
    unsettled = F.differences(plans);
    if (tell && told.length) addToToast(told.length > 1 ? "The same in all " + (told.length + 1) + " plans." : "The same in " + told[0] + ".");
    if ($("plansDialog").open) renderPlans();
    renderBanners();
  }
  /** A plan whose settings a new one takes over: any that shares them, as they all agree. Null if there are none yet. */
  function common(except) {
    return [state].concat(allPlans()).find(function (p) { return !p.apart && p.planId !== except && (!S.isBlank(p) || Object.keys(p.marks).length); }) || null;
  }
  /** The settings of `plan` count for all plans from now on. `was`: what it held before, so that what is missing now goes everywhere. */
  function spread(plan, was) {
    var others = allPlans().filter(function (p) { return p.planId !== plan.planId; });
    plan.apart = false;
    F.choose(plan, others.concat(plan, was || []), Date.now());
    others.forEach(function (p) {
      if (p === state) { seen = F.look(state); return persist(); }
      lib.write(p); files.save(p); send(p);
    });
  }
  /** The user has picked the plan whose settings count for all. */
  function chooseSettings(id) {
    var plan = allPlans().find(function (p) { return p.planId === id; });
    if (!confirm("Use the settings of “" + plan.rules.name + "” in all plans? That covers " + unsettled.join(", ") + ". What the other plans have there now is replaced.")) return;
    allPlans().forEach(function (p) { keepVersion(p, "change", "using the same settings in all plans"); });
    spread(plan);
    if (plan !== state) { lib.write(plan); files.save(plan); send(plan); }
    seen = F.look(state);
    save();
    toast("All plans now use the settings of “" + plan.rules.name + "”.");
    share(true);
    renderAll();
  }
  function keepApart() {
    allPlans().forEach(function (p) {
      p.apart = true;
      if (p === state) return save();
      p.rev += 1;
      p.updatedAt = Date.now();
      lib.write(p); files.save(p); send(p);
    });
    toast("Every plan keeps its own settings");
    share();
    renderAll();
  }
  /** Sends a plan that took over a shared fact. No new `rev`, or its old tasks could beat newer ones from another device; merging finds the fact by itself. */
  function send(p) {
    if (!cloud || !cloud.ready) return; // it goes out when the plans are compared after connecting
    toSend[p.planId] = true;
    setSyncUI("Syncing…", "badge-warn");
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, cloud.wait);
  }
  /** For edits to rules or tasks: replans right away, or marks the schedule outdated if the user turned that off. */
  function inputsChanged(rerender) {
    var before = lastSaved(), free = unscheduled;
    if (!safely(before || state, free, function () { inputsEdited(); })) return;
    var what = before && N.name(before, state);
    if (what) return conclude(before, free, what, { all: true, rerender: rerender });
    save();
    drawOthers();
    if (rerender) renderPlanner();
  }
  /** Everything but the fields the user is working in: they show the change already, and drawing them again would move the cursor. */
  function drawOthers() { renderStats(); renderBanners(); renderToday(); renderSchedule(); renderRoutines(); }
  /** Same as inputsChanged, for use inside undoable(), which saves and renders by itself. */
  function inputsEdited() { if (state.rules.auto) replan(); else state.dirty = true; }
  /** Lays out a plan that came in outdated: an older format, an imported file, or a change made elsewhere. */
  function settle() {
    if (!state.dirty || !state.rules.auto) return false;
    replan();
    return true;
  }
  function touch(slot) { slot.mt = Date.now(); }
  /** The time for a change of a tick or entry: newer than what it changes, also when this device's clock runs behind. */
  function later(entry) { return Math.max(Date.now(), entry ? entry.mt + 1 : 0); }

  // --- Safe versions (versions.js): copies on this device, for when Undo is no longer on offer ---
  var kept = X.create(), dayKept = "";
  /** kind "change": title says what is about to happen. Never in the way of the change itself: a full or blocked storage is only logged. */
  function keepVersion(plan, kind, title, note) {
    if (S.isBlank(plan)) return;
    kept.keep(plan, kind, title, todayISO(), Date.now(), note).catch(function (e) { console.warn("Could not keep a version", e); });
  }
  /** The plan as it is when a day begins, or when it is first opened on that day. */
  function keepDay() {
    var key = state.planId + todayISO();
    if (dayKept !== key) keepVersion(state, "day", "");
    dayKept = key;
  }

  /** Runs a change. If it fails half-way, the plan is put back and the user is told, instead of living with half a change. */
  function safely(before, free, fn) {
    var look = seen;
    try { fn(); return true; } catch (err) {
      console.error(err);
      state = before; seen = look; unscheduled = free;
      renderAll();
      renderPlanner();
      toast("That did not work, so nothing was changed");
      return false;
    }
  }
  /**
   * Runs `fn`, then offers to put back the plan as it was before. `fn` may return a better message. big: what this is about to do,
   * if it deserves a safe version of its own. how.sure: the user has already seen what it leads to; how.all: see conclude().
   */
  function undoable(message, fn, big, how) {
    var before = S.clone(state), free = unscheduled;
    if (safely(before, free, function () { message = fn() || message; })) conclude(before, free, message, Object.assign({ big: big }, how));
  }
  /**
   * The end of every change: `state` holds it, but nothing is saved. A change that would delete several things is shown first
   * (how.all: also one that ends the plan much later or misses due dates). Otherwise it is saved, listed under Recent changes, and
   * can be undone.
   */
  function conclude(before, free, message, how) {
    var fx = N.effect(before, state, todayISO());
    if (!how.sure && !S.isBlank(before) && N.big(fx, how.all)) return ask(before, free, message, fx, how);
    var note = [fx.moved && times(fx.moved, "session") + " moved", fx.end && fx.end !== fx.wasEnd && "last session " + prettyDate(fx.end) + (fx.wasEnd ? ", not " + prettyDate(fx.wasEnd) : "")].filter(Boolean).join(", ");
    keepVersion(before, how.big ? "change" : "edit", how.big || message, note);
    if ("rerender" in how) { // from a field
      save();
      drawOthers();
      if (how.rerender) renderPlanner();
    } else {
      changed();
      if (typing()) renderPlanner(); // its fields may belong to something that was just removed
    }
    if (note && (how.all || Math.abs(fx.later) > 1) && !/last session/.test(message)) message = message.replace(/\.$/, "") + ": " + note;
    toast(message, function () {
      if (before.planId !== state.planId) return;
      F.takeBack(before, state, Date.now());
      before.rev = state.rev;
      state = before;
      unscheduled = [];
      changed();
      renderPlanner();
    });
  }
  /** Shows what a change leads to. The plan stays as it was until the user agrees, also if the app is closed now. */
  function ask(before, free, message, fx, how) {
    var after = state, look = seen, left = unscheduled, rev = before.rev, box = $("askDialog");
    state = before; unscheduled = free;
    function fact(name, value) { return value && el("div", {}, el("dt", {}, name), el("dd", {}, value)); }
    $("askWhat").textContent = message + ".";
    fill("askFacts", [
      fact("Deleted", fx.lost.length > 0 && some(fx.lost)),
      fact("Last session", fx.end && fx.wasEnd && (fx.end === fx.wasEnd ? "Stays " + prettyDate(fx.end) : prettyDate(fx.end) + ", not " + prettyDate(fx.wasEnd))),
      fact("Sessions that move", fx.moved + " of " + fx.total),
      fact("Due dates missed", fx.late.length > 0 && some(fx.late)),
      fact("Finished work", "Stays")].filter(Boolean));
    var answered = false;
    function answer(yes) {
      if (answered) return;
      answered = true;
      if (!yes) { renderPlanner(); return toast("Nothing was changed"); }
      if (state !== before || state.rev !== rev) { renderPlanner(); return toast("The plan was just updated from another device. Please make the change again"); }
      state = after; seen = look; unscheduled = left;
      conclude(before, free, message, Object.assign({}, how, { sure: true, rerender: true }));
    }
    $("askForm").onsubmit = function (e) { answer(!!e.submitter && e.submitter.value === "save"); };
    box.onclose = function () { if (!box.open) answer(false); }; // open: this is late news about the time before
    show("askDialog");
  }

  /** What today's sessions are measured against. Those that were missed stay where they are until the user decides about them. */
  function clock(more) { return Object.assign({ today: todayISO(), nowMin: nowMin(), leaveMissed: true }, more); }
  function use(out) {
    state.schedule = out.days;
    state.dirty = false;
    unscheduled = out.unscheduled;
    return out;
  }
  function replan(more) { use(E.generateSchedule(A.rules(state), S.planQueue(state), state.schedule, clock(more))); }

  var toastTimer, undoOffered = false;
  /** Undo puts the whole plan back, so it is only on offer until the next change: otherwise it would take that along. */
  function dropUndo() {
    if (undoOffered) $("toast").classList.remove("show");
    undoOffered = false;
  }
  /** Adds a sentence to the message on the screen, so that its Undo stays. Only the newest one is shown. */
  var added = "";
  function addToToast(text) {
    var t = $("toast"), now = t.classList.contains("show") && t.firstChild ? t.firstChild.textContent : "";
    if (added && now.slice(-added.length) === added) now = now.slice(0, -added.length).trim();
    added = text;
    if (!now) return toast(text);
    t.firstChild.textContent = now.replace(/([^.])$/, "$1.") + " " + text;
  }
  function toast(msg, undo, label) {
    var t = $("toast");
    // What lies outside of an open window can be neither seen nor pressed
    (Array.from(document.querySelectorAll("dialog[open]")).pop() || document.body).append(t);
    t.textContent = "";
    t.append(msg);
    if (undo) t.append(el("button", { type: "button", class: "btn btn-sm", onclick: function () { t.classList.remove("show"); undo(); } }, label || "Undo"));
    undoOffered = !!undo && !label;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, undo ? 10000 : 5000);
  }

  // --- Windows: closing one never loses what was typed ---
  function typed(box) { return JSON.stringify(Array.from(box.querySelectorAll("input, select, textarea")).map(function (f) { return f.type === "checkbox" ? f.checked : f.value; })); }
  /** Opens a window. If it is closed without saving after something was typed, it can be opened again as it was. */
  function show(id) {
    var box = $(id), was = "";
    box.returnValue = "";
    box.showModal();
    if (["slotDialog", "routineDialog", "habitDialog", "slipDialog", "storyDialog", "dayDialog", "importDialog"].indexOf(id) === -1) return;
    was = typed(box);
    box.onclose = function () {
      if (!box.open && (box.returnValue === "" || box.returnValue === "cancel") && typed(box) !== was) toast("Closed without saving", function () { var keep = was; show(id); was = keep; }, "Open again");
    };
  }
  document.querySelectorAll("dialog").forEach(function (box) {
    box.addEventListener("close", function () { if (!box.open && box.contains($("toast"))) (Array.from(document.querySelectorAll("dialog[open]")).pop() || document.body).append($("toast")); });
    box.addEventListener("pointerdown", function (e) { // beside the window
      var r = box.getBoundingClientRect();
      if (e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) { box.returnValue = "cancel"; box.close(); }
    });
  });
  var LENGTH = "Write a length, such as 45m or 1h 30m";
  function isLength(v) { return E.parseDuration(v, -1) !== -1; }
  ["slotDur", "dayBudget", "routineDur"].forEach(function (id) {
    $(id).addEventListener("input", function () { this.setCustomValidity(isLength(this.value) || !this.value ? "" : LENGTH); });
  });

  // --- Shared pieces ---
  function trackNames() {
    var names = [];
    function add(x) { if (x.track && names.indexOf(x.track) === -1) names.push(x.track); }
    state.queue.forEach(add);
    state.schedule.forEach(function (d) { d.slots.forEach(add); });
    state.stories.forEach(add);
    state.rules.routines.forEach(add);
    state.rules.categories.forEach(function (c) { add({ track: c.name }); });
    return names;
  }
  function color(track, names) {
    var own = state.rules.categories.find(function (c) { return c.name === track; });
    return "c" + (own ? own.color : Math.max(0, names.indexOf(track)) % COLORS);
  }
  /** The colour of a session: its story's, else its category's. Events stay grey, so that colour always means work. */
  function colorOf(slot, names) {
    var story = storyOf(taskOf(slot));
    return story ? "c" + story.color : slot.itemId ? color(slot.track, names) : "c7";
  }
  function taskOf(slot) { return state.queue.find(function (q) { return q.id === slot.itemId; }); }
  function storyOf(task) { return task && state.stories.find(function (s) { return s.id === task.storyId; }); }
  function findSlot(id) { return E.findSlot(state.schedule, id); }

  function timeCell(at, dur) {
    return el("div", { class: "slot-time", title: at < 0 ? "" : E.fmtTime(at) + "–" + E.fmtTime(at + dur) }, at < 0 ? "" : [el("strong", {}, E.fmtTime(at)), el("span", {}, E.fmtDuration(dur))]);
  }
  /** As long as the session, within limits, and filled as far as it has run. */
  function capsule(kind, mins, part) {
    var c = el("span", { class: "capsule" }, icon("k-" + kind));
    c.style.height = Math.round(Math.max(34, Math.min(120, mins * 0.66))) + "px";
    if (part > 0) c.style.setProperty("--part", Math.round(part * 100) + "%");
    return c;
  }
  function tick(done, title, fn) { return el("input", { type: "checkbox", class: "tick", checked: done, "aria-label": "Done: " + title, onchange: fn }); }
  function slotRow(day, slot, names) {
    var task = taskOf(slot), story = storyOf(task), kind = task && task.kind !== "task" && I.KINDS[task.kind];
    var today = todayISO(), now = nowMin(), at = slot.at + (day.date === E.addDays(today, -1) ? -1440 : 0), near = day.date === today || at !== slot.at;
    var current = near && !slot.done && at <= now && now < at + slot.dur, missed = !slot.done && slot.itemId && (near ? at + slot.dur <= now : day.date < today);
    return el("div", { class: "slot-row " + colorOf(slot, names) + (slot.done ? " done" : "") + (current ? " current" : "") },
      timeCell(slot.at, slot.dur),
      capsule(slot.itemId ? (task ? task.kind : "task") : "event", slot.dur, current ? (now - at) / slot.dur : 0),
      el("div", { class: "slot-main" },
        el("button", { class: "slot-open", title: "Change or move", onclick: function () { openSlot(slot.id); } }, slot.title),
        el("div", { class: "slot-meta" },
          missed && el("span", { class: "late" }, "Missed"),
          el("span", { class: "tag" }, story ? story.title : slot.track),
          kind && el("span", {}, kind.label),
          slot.pinned && slot.itemId && !slot.done && el("span", {}, "Placed by you"),
          task && task.link && el("a", { href: task.link, target: "_blank", rel: "noopener noreferrer" }, "Open link"),
          slot.note && el("span", { class: "slot-note" }, slot.note)),
        slot.comment && el("div", { class: "slot-comment" }, slot.comment)),
      tick(slot.done, slot.title, function () { setDone(slot, !slot.done); changed(); }));
  }

  function speedFor(track) { return E.speedOf(A.rules(state), track); }
  /** est keeps what the estimate had given the session, so that the real pace can be learned from it. */
  function setDone(slot, done) {
    slot.done = done;
    if (done) slot.est = Math.round(slot.credit / state.rules.speed);
    touch(slot);
  }
  function finishSlot(id) {
    undoable("", function () {
      var f = findSlot(id), spent = nowMin() - f.slot.at;
      if (f.day.date === E.addDays(todayISO(), -1)) spent += 1440;
      var early = f.day.date >= E.addDays(todayISO(), -1) && spent >= 5 && spent < f.slot.dur;
      if (early) f.slot.dur = spent;
      setDone(f.slot, true);
      replan();
      return early ? "Finished. Later work moves up" : "Finished";
    });
  }
  /** Asks how much of a session is finished, then calls done(part). */
  var partDone = null;
  function askPart(title, done) {
    partDone = done;
    $("partHeading").textContent = "How much of “" + title + "” is finished?";
    show("partDialog");
  }
  $("partForm").addEventListener("submit", function (e) {
    var part = +(e.submitter && e.submitter.value);
    if (part > 0) partDone(part);
  });
  /** Where the open work of a task is planned next: "Tue, Jan 12 at 20:15", or "". */
  function nextTime(itemId) {
    var today = todayISO(), now = nowMin(), found = "";
    state.schedule.some(function (d) {
      return d.date >= today && d.slots.some(function (s) {
        if (s.itemId !== itemId || s.done || d.date === today && s.at + s.dur <= now) return false;
        return found = (d.date === today ? "today" : prettyDate(d.date)) + " at " + E.fmtTime(s.at);
      });
    });
    return found;
  }
  function restGoes(itemId) { var next = nextTime(itemId); return next ? "The rest is planned " + next : "The rest is planned again"; }
  function finishPart(id, part) {
    if (part >= 1) return finishSlot(id);
    undoable("", function () {
      var f = findSlot(id), spent = nowMin() - f.slot.at + (f.day.date === E.addDays(todayISO(), -1) ? 1440 : 0);
      var running = f.day.date >= E.addDays(todayISO(), -1) && spent >= 5 && spent < f.slot.dur;
      A.partly(f.slot, part, running ? spent : 0);
      setDone(f.slot, true);
      replan();
      return "Noted. " + restGoes(f.slot.itemId);
    });
  }
  function postponeSlot(id) {
    undoable("Postponed", function () {
      var f = findSlot(id), base = f.day.date > todayISO() ? f.day.date : todayISO();
      taskOf(f.slot).from = E.addDays(base, 1);
      replan({ free: id });
    });
  }
  /** The same work takes longer than planned. What does not fit before the next prayer or event is planned after it. */
  function moreTime(id, mins) {
    var f = findSlot(id);
    if (!f) return;
    undoable("", function () {
      var w = f.slot.pinned && f.slot.wish && f.slot.wish.dur > f.slot.dur ? f.slot.wish : f.slot, long = f.slot.dur + mins; // all of it, if something cuts it off
      var out = use(moved(id, { date: f.day.date, at: f.slot.at, dur: w.dur + mins, credit: w.credit })), now = findSlot(out.id);
      return now && now.slot.dur >= long ? E.fmtDuration(mins) + " added. Later work moves back" : "There is no room right after it, so the rest is planned next";
    });
  }

  function moved(id, to) { return E.moveSession(A.rules(state), S.planQueue(state), state.schedule, id, to, clock()); }
  /** Puts a session where the user wants it. The rest of the plan flows around it, and comes back when it is put back. */
  function moveSlot(id, date, at, dur) {
    var f = findSlot(id);
    if (!f) return;
    undoable("Moved", function () { return moveTo(f, { date: date, at: at, dur: dur }); });
  }
  function moveTo(f, to) {
    var task = taskOf(f.slot), was = f.slot.pinned;
    if (task && !f.slot.done && task.from > to.date) task.from = to.date > todayISO() ? to.date : ""; // moved ahead of its own start
    var out = use(moved(f.slot.id, to));
    return whereItWent(out, to, !!task && !f.slot.done, was);
  }
  /** Where a session ended up, and why, if that is not exactly where it was put. */
  function whereItWent(out, to, work, was) {
    var f = E.findSlot(out.days, out.id);
    if (!f) return "There is no room left on " + prettyDate(to.date) + ", so this work goes to the next free time";
    var s = f.slot, want = work && s.pinned && s.wish ? s.wish.dur : to.dur, wall = E.inTheWay(state.rules, out.days, out.id, to.date, to.at, want, work);
    var when = (to.date === todayISO() ? "" : prettyDate(to.date) + ", ") + range(s), what = wall ? wall.name : "what is in the way";
    if (!work) return "Moved to " + when + (wall ? ". It covers " + wall.name : "");
    if (to.date < todayISO() || (to.date === todayISO() && s.at + s.dur <= nowMin())) return "Moved to " + when + ". That time is over, so tick it off if you did it";
    if (!s.pinned) {
      if (was) return "Back in its place";
      if (wall) return "It stays at " + when + ", because " + wall.name + " starts at " + E.fmtTime(wall.start);
      return "The plan already has this work at " + when.replace(/–.*/, "") + ", so nothing changes";
    }
    if (s.at < to.at) return "Moved to " + when + ", so that it ends before " + what;
    if (s.at > to.at) return "Moved to " + when + ", right after " + what;
    if (s.dur < want) return "Moved to " + when + ". The other " + E.fmtDuration(want - s.dur) + " follow after " + what;
    if (s.dur > to.dur && !s.wish.own) return "Moved to " + when + ", together with the other " + E.fmtDuration(s.dur - to.dur) + " of it";
    return "Moved to " + when;
  }

  // --- Session dialog (edit, or add when editing.id is empty) ---
  var editing = null;
  function openSlot(id) {
    var f = findSlot(id);
    if (!f) return;
    var today = todayISO(), task = taskOf(f.slot), open = !!task && !f.slot.done;
    editing = { id: id };
    $("slotHeading").textContent = f.slot.title;
    $("slotTaskField").hidden = true;
    $("slotTitleField").hidden = !!task;
    $("slotPlace").hidden = !open; // an event always keeps its time
    $("slotPlaceText").textContent = f.slot.pinned ? "You put it here, so it keeps this time." : "The planner chose this time. It moves when the plan changes.";
    $("slotPin").textContent = f.slot.pinned ? "Let the planner decide" : "Keep it here";
    var past = Math.round((E.isoToDate(today) - E.isoToDate(f.day.date)) / 864e5) * 1440 + nowMin() - f.slot.at; // minutes since it began
    $("slotFinish").hidden = f.slot.done || !task && past < 0;
    $("slotFinish").textContent = past < 0 ? "Already done" : past < f.slot.dur ? "Finished now" : "I did it";
    $("slotRemove").textContent = task ? "Remove session" : "Delete event";
    $("slotPostpone").hidden = !open;
    $("slotPart").hidden = !open || past < 0;
    $("slotRemove").hidden = open;
    fillSlotForm(f.slot.title, f.day.date, f.slot.at, f.slot.dur, f.slot.comment);
    $("slotPostpone").textContent = f.day.date > today ? "Not on this day" : "Not today";
    slotHint();
    show("slotDialog");
  }
  function newSlot(date, at) {
    editing = { id: "" };
    $("slotHeading").textContent = "Add to the schedule";
    $("slotTaskField").hidden = $("slotTitleField").hidden = false;
    $("slotPlace").hidden = $("slotFinish").hidden = $("slotPart").hidden = $("slotPostpone").hidden = $("slotRemove").hidden = true;
    $("slotTask").replaceChildren();
    options($("slotTask"), [["", "Event (meeting, appointment…)"]].concat(state.queue.map(function (q) { return [q.id, q.track + ": " + q.title]; })), "");
    fillSlotForm("", date, at, 60, "");
    slotHint();
    show("slotDialog");
    $("slotTitle").focus();
  }
  function fillSlotForm(title, date, at, dur, comment) {
    $("slotTitle").value = title;
    $("slotDate").value = date;
    $("slotStart").value = E.fmtTime(at);
    $("slotDur").value = E.fmtDuration(dur);
    $("slotComment").value = comment;
  }
  /** An early-morning time on a day whose hours run past midnight means the night that follows. */
  function startOn(date, hhmm) {
    var at = E.toMin(hhmm), plan = E.dayPlan(date, state.rules);
    return plan.end > 1440 && at + 1440 < plan.end && at < plan.start ? at + 1440 : at;
  }
  /** What the dialog asks for: { date, at, dur }. */
  function slotTarget(f) {
    var date = $("slotDate").value, start = $("slotStart").value;
    return {
      date: date, at: f && E.fmtTime(f.slot.at) === start && date === f.day.date ? f.slot.at : startOn(date, start),
      dur: Math.min(1440, E.parseDuration($("slotDur").value, f ? f.slot.dur : 60))
    };
  }
  function differs(f, to) { return to.date !== f.day.date || to.at !== f.slot.at || to.dur !== f.slot.dur; }
  /** Says what saving will do before it is done. */
  function slotHint() {
    var f = editing.id && findSlot(editing.id), text = "";
    if ($("slotDate").value && $("slotStart").value) {
      var to = slotTarget(f), work = f ? !!taskOf(f.slot) && !f.slot.done : !!$("slotTask").value;
      if (f && work && differs(f, to)) text = whereItWent(moved(editing.id, to), to, true, f.slot.pinned).replace(/^Moved to/, "Becomes");
      else {
        var wall = E.inTheWay(state.rules, state.schedule, editing.id, to.date, to.at, to.dur, work);
        text = "Until " + E.fmtTime(to.at + to.dur) + (wall && !(f && f.slot.done) ? (work ? ", but " + wall.name + " is from " : ". It covers " + wall.name + ", ") + E.fmtTime(wall.start) + "–" + E.fmtTime(wall.end) : "");
      }
    }
    $("slotHint").textContent = text;
  }
  ["slotDate", "slotStart", "slotDur", "slotTask"].forEach(function (id) { $(id).addEventListener("change", slotHint); });
  $("slotTask").addEventListener("change", function () { $("slotTitleField").hidden = !!this.value; });
  $("slotForm").addEventListener("submit", function (e) {
    var action = (e.submitter && e.submitter.value) || "save";
    if (action === "cancel") return;
    var comment = $("slotComment").value.trim(), title = $("slotTitle").value.trim(), f = editing.id && findSlot(editing.id);
    if (editing.id && !f) return toast("That session no longer exists");
    var to = slotTarget(f);

    if (!f) {
      var task = state.queue.find(function (q) { return q.id === $("slotTask").value; });
      undoable("Added", function () {
        var slot = {
          id: S.uid("e"), itemId: task ? task.id : "", track: task ? task.track : "Event", title: task ? task.title : title || "Event", note: task ? task.note : "",
          at: to.at, dur: to.dur, credit: task ? to.dur * speedFor(task.track) : 0, done: false, pinned: true, wish: null, comment: comment, mt: comment ? Date.now() : 0
        };
        if (task) slot.wish = E.wishHere(to.date, slot, { keep: false, t: E.newest(state.schedule) + 1 });
        addSlot(to.date, slot);
        replan();
        return whereItWent({ days: state.schedule, id: slot.id }, to, !!task, true).replace(/^Moved to/, "Added at");
      });
    } else if (action === "remove") {
      undoable(f.slot.itemId ? "Session removed" : "Event removed", function () {
        f.day.slots.splice(f.day.slots.indexOf(f.slot), 1);
        dropEmptyDays();
        inputsEdited();
      });
    } else if (action === "finish") {
      finishSlot(f.slot.id);
    } else if (action === "part") {
      askPart(f.slot.title, function (part) { finishPart(f.slot.id, part); });
    } else if (action === "postpone") {
      postponeSlot(f.slot.id);
    } else if (action === "pin") {
      undoable("", function () {
        if (f.slot.pinned) { E.release(f.slot); inputsEdited(); return "The planner decides about it again"; }
        f.slot.wish = E.wishHere(f.day.date, f.slot, { before: E.workBefore(state.schedule, f.day.date, f.slot), home: E.homeOf(f.day.date, f.slot), own: false, t: E.newest(state.schedule) + 1 });
        f.slot.pinned = true;
        return "It stays at " + E.fmtTime(f.slot.at) + " when the plan changes";
      });
    } else {
      undoable("Saved", function () {
        if (comment !== f.slot.comment) { f.slot.comment = comment; touch(f.slot); }
        if (!f.slot.itemId && title) f.slot.title = title;
        if (differs(f, to)) return moveTo(f, to);
      });
    }
  });

  // --- Last-minute changes ---
  function interrupt(mins) {
    var today = todayISO(), now = nowMin(), plan = E.dayPlan(today, state.rules);
    if (mins === "rest") mins = Math.max(5, (plan.on && plan.end > now ? plan.end : 1440) - now);
    undoable("Rescheduled around it", function () {
      addSlot(today, { id: S.uid("e"), itemId: "", track: "Busy", title: "Something came up", note: "", at: now, dur: mins, credit: 0, done: false, pinned: true, wish: null, comment: "", mt: 0 });
      replan();
    });
  }
  /** More hours for today only. rules.days holds changes for single days; taking one back restores the usual hours. */
  function extraTime(mins) {
    var today = todayISO(), now = nowMin(), plan = E.dayPlan(today, Object.assign({}, A.rules(state), { boost: null }));
    var used = slotsOn(today).reduce(function (a, s) { return a + (s.itemId && (s.done || s.pinned || s.at + s.dur <= now) ? s.dur : 0); }, 0);
    var open = plan.on && plan.end > now;
    undoable("Added " + E.fmtDuration(mins) + " today", function () {
      state.rules.days[today] = {
        on: true, start: E.fmtTime(open ? plan.start : now), end: E.fmtTime(open ? Math.min(plan.start + 1439, plan.end + mins) : now + mins),
        budget: Math.min(1440, open ? plan.budget + mins : used + mins), extra: true
      };
      replan();
    });
  }
  /** Half of what is still planned today. The rest moves to the next days. */
  function lighterDay() {
    var today = todayISO(), now = nowMin(), plan = E.dayPlan(today, A.rules(state)), used = 0, open = 0;
    slotsOn(today).forEach(function (s) { if (!s.itemId) return; if (s.done || s.at <= now) used += s.dur; else open += s.dur; });
    undoable("Only half as much for the rest of today", function () {
      state.rules.days[today] = { on: true, start: E.fmtTime(plan.start), end: E.fmtTime(plan.end % 1440), budget: Math.max(5, used + Math.round(open / 10) * 5), extra: false };
      state.schedule.forEach(function (d) { if (d.date === today) d.slots.forEach(function (s) { if (s.itemId && !s.done && s.at > now) E.release(s); }); });
      replan();
    });
  }
  /** Several days without work, such as an illness or a trip: one special time, which can be changed in the hours. */
  function takeDaysOff(from, to) {
    if (to < from) { var x = from; from = to; to = x; }
    if (from === to) return takeDayOff(from);
    undoable("Off from " + prettyDate(from) + " to " + prettyDate(to), function () {
      state.rules.periods.push(Object.assign(S.newPeriod("event"), { name: "Days off", from: from, to: to, hours: "off" }));
      Object.keys(state.rules.days).forEach(function (d) { if (d >= from && d <= to) delete state.rules.days[d]; });
      state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.wish && !s.done && s.wish.date >= from && s.wish.date <= to) s.wish.off = true; }); });
      if (from <= todayISO()) E.missedSlots(state.schedule, todayISO(), nowMin()).forEach(E.release);
      replan(from <= todayISO() ? { leaveMissed: false } : null);
    }, "taking days off");
  }
  /** Everything that can happen to a day, in one window. */
  function openAdjust() {
    var today = todayISO(), box = $("adjustDialog");
    function act(label, fn, primary) { return el("button", { type: "button", class: "btn btn-sm" + (primary ? " btn-primary" : ""), onclick: function () { box.close(); fn(); } }, label); }
    function part(title, text) { return el("section", { class: "way change" }, el("div", {}, el("h3", {}, title), text && el("p", { class: "muted" }, text)), el("div", { class: "row" }, [].slice.call(arguments, 2))); }
    var from = el("input", { type: "date", value: today, min: today, "aria-label": "First day off" }), to = el("input", { type: "date", value: E.addDays(today, 1), min: today, "aria-label": "Last day off" });
    fill("adjustBody", [
      part("Something came up", "I am busy from now on.", act("15m", function () { interrupt(15); }), act("30m", function () { interrupt(30); }), act("1h", function () { interrupt(60); }), act("2h", function () { interrupt(120); }), act("Rest of today", function () { interrupt("rest"); })),
      part("I can do less today", "The rest moves to the next days.", act("Half as much", lighterDay), act("Nothing more today", function () { takeDayOff(today); })),
      part("I have more time", "Later work moves forward.", act("30m", function () { extraTime(30); }), act("1h", function () { extraTime(60); }), act("2h", function () { extraTime(120); })),
      part("Days off", "For a trip, an illness or a rest.", act("Tomorrow", function () { takeDayOff(E.addDays(today, 1)); }), el("span", { class: "dates" }, from, "to", to), act("Take these days off", function () { if (from.value && to.value) takeDaysOff(from.value, to.value); })),
      part("Plan the rest again", "From this moment on, with what is still open.", act("Plan again", doReplan)),
      A.late(state).length > 0 && part("Due dates no longer fit", "See the ways out before you choose.", act("Show me", openReplan))
    ].filter(Boolean));
    show("adjustDialog");
  }
  function takeDayOff(date) {
    var today = date === todayISO();
    undoable(prettyDate(date) + " is now a day off", function () {
      state.rules.days[date] = Object.assign({}, state.rules.week[E.isoWeekday(date)], { on: false, extra: false });
      state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.wish && s.wish.date === date && !s.done) s.wish.off = true; }); });
      if (today) E.missedSlots(state.schedule, date, nowMin()).forEach(E.release); // nothing stays, not even what was missed earlier
      replan(today ? { leaveMissed: false } : null);
    });
  }
  function usualDay(date) {
    undoable("Back to the usual hours", function () { delete state.rules.days[date]; replan(); });
  }

  function addSlot(date, slot) {
    var day = state.schedule.find(function (d) { return d.date === date; });
    if (!day) {
      day = { id: date, date: date, slots: [] };
      state.schedule.push(day);
      state.schedule.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    }
    day.slots.push(slot);
    E.sortSlots(day.slots);
  }
  function dropEmptyDays() { state.schedule = state.schedule.filter(function (d) { return d.slots.length; }); }

  // --- Rendering ---
  function renderStats() {
    var total = 0, done = 0, left = 0, week = 0, finish = "", today = todayISO(), weekEnd = E.addDays(today, 7);
    state.schedule.forEach(function (d) {
      d.slots.forEach(function (s) {
        if (!s.itemId) return; // events are not work to finish
        total++;
        if (s.done) { done++; return; }
        left += s.dur;
        if (d.date >= today && d.date < weekEnd) week += s.dur;
        finish = d.date;
      });
    });
    var pct = total ? Math.round(done / total * 100) : 0;
    $("statDone").textContent = done + " of " + total;
    $("statWeek").textContent = E.fmtDuration(week);
    $("statLeft").textContent = E.fmtDuration(left);
    $("statFinish").textContent = finish ? prettyDate(finish) : "Done";
    $("progressLabel").textContent = pct + "%";
    $("progressBar").style.width = pct + "%";
    $("overview").hidden = !total;
    // The goal being worked on: the story of the next open session, leaving out side stories that go first
    var goal = null;
    state.schedule.some(function (d) {
      return d.slots.some(function (s) {
        var story = !s.done && storyOf(taskOf(s));
        if (story && !goal) goal = story;
        if (story && story.priority !== "high") { goal = story; return true; }
      });
    });
    var p = goal && S.storyProgress(state, goal.id);
    $("goalNow").hidden = !p;
    if (p) {
      $("goalNow").className = "goal c" + goal.color;
      $("goalName").textContent = goal.title;
      $("goalInfo").textContent = p.stepsDone + " of " + p.steps + " steps" + (p.finish ? ", finishes " + prettyDate(p.finish) : "");
      $("goalBar").style.width = (p.mins ? p.minsDone / p.mins * 100 : 0) + "%";
    }
  }

  function banner(kind, text, label, action, label2, action2, label3, action3) {
    return el("div", { class: "note-box " + kind }, el("span", {}, text),
      label && el("div", { class: "note-actions" }, el("button", { class: "btn btn-sm btn-primary", onclick: action }, label),
        label2 && el("button", { class: "btn btn-sm", onclick: action2 }, label2), label3 && el("button", { class: "btn btn-sm", onclick: action3 }, label3)));
  }
  function doReplan() {
    undoable("Planned again", function () {
      E.missedSlots(state.schedule, todayISO(), nowMin()).forEach(E.release); // their time is over
      replan({ leaveMissed: false });
    });
  }

  // --- A new day: what was left open moves on by itself ---
  var UNTICKED_KEY = "time_planner_unticked", GRACE = 60; // minutes after its end until a session that was not ticked moves on
  var carried = []; // sessions that moved on because nobody ticked them, until the user has said how they went. Kept over a reload
  function readCarried() {
    try {
      var x = JSON.parse(localStorage.getItem(UNTICKED_KEY));
      carried = x && x.plan === state.planId ? x.list.filter(function (c) { return c && c.date >= E.addDays(todayISO(), -7) && taskOf(c); }) : [];
    } catch (e) { carried = []; }
  }
  function keepCarried() { try { localStorage.setItem(UNTICKED_KEY, JSON.stringify({ plan: state.planId, list: carried })); } catch (e) {} }
  /** With sync set up, wait until this device has seen the latest plan: adapting an old copy could undo work done elsewhere. */
  function syncBehind() {
    try { if (!localStorage.getItem(SYNC_CFG_KEY)) return false; } catch (e) { return false; }
    return !(cloud && cloud.ready && cloud.fresh);
  }
  function newDay() {
    if (!state.rules.learn || !state.rules.auto || syncBehind() || typing() || document.querySelector("dialog[open]")) return;
    var today = todayISO(), closed = A.closeDays(state, today, nowMin()), go = {}, was = {};
    state.schedule.forEach(function (d) { d.slots.forEach(function (s) { was[s.id] = d.date; }); });
    // Earlier today: after an hour nobody ticks it any more, so its work gets a new time while there is still some day left
    var slipped = E.missedSlots(state.schedule, today, nowMin() - GRACE).filter(function (s) { return s.itemId && !closed.missed.some(function (m) { return m.id === s.id; }); });
    slipped = slipped.map(function (s) { go[s.id] = true; E.release(s); return Object.assign({}, s, { date: was[s.id] }); });
    closed.missed = closed.missed.concat(slipped);
    if (slipped.length) closed.changed = true;
    if (closed.changed) replan({ go: go });
    keepDay();
    var opened = A.openDay(state, today);
    if (opened || closed.changed) {
      followDates();
      carried = carried.filter(function (c) { return !closed.missed.some(function (m) { return m.id === c.id; }); }).concat(closed.missed);
      keepCarried();
      changed();
    }
  }
  var followed = []; // due dates that moved by themselves this morning, until the user has seen it
  /** Only if the user switched it on (rules.autoDates), once a day, and never a real deadline. */
  function followDates() {
    if (!state.rules.autoDates || state.dirty || !A.late(state).length) return;
    var way = A.newDates(state, clock(), { keep: A.firm(state) });
    if (!way.list.length) return;
    keepVersion(state, "change", "moving due dates by itself");
    A.applyWay(state, way);
    replan();
    followed = way.list;
  }
  function followedBanner() {
    var n = followed.length, most = Math.max.apply(null, followed.map(function (x) { return dayDiff(x.due, x.to); })), x = followed[0];
    function gone() { followed = []; renderBanners(); }
    return banner("", (n === 1 ? "1 due date no longer fitted, so it moved by " : n + " due dates no longer fitted, so they moved by up to ") + most + (most === 1 ? " day. " : " days. ") + (n === 1 ? "" : "The first: ") + "“" + x.title + "” is now due " + prettyDate(x.to) + ".",
      "OK", gone, n === 1 ? "Put it back" : "Put them back", function () {
        var list = followed;
        followed = [];
        undoable("The due dates are back where they were", function () {
          list.forEach(function (y) { var e = (y.story ? state.stories : state.queue).find(function (z) { return z.id === y.id; }); if (e && e.due === y.to) e.due = y.due; });
          inputsEdited();
        });
      });
  }
  /** Sessions that are over and not ticked: those still in their place, and those whose work has moved on. */
  function unticked() {
    var today = todayISO(), out = [];
    var over = E.missedSlots(state.schedule, today, nowMin()).filter(function (s) { return s.itemId; });
    state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (over.indexOf(s) !== -1) out.push(Object.assign({}, s, { date: d.date, here: true })); }); });
    return carried.concat(out);
  }
  /** The user says how sessions went. part: 1 all of it, 0 nothing, or in between. What is left is planned again at once. */
  function settleMissed(list, part) {
    var go = {}, before = carried, ids = list.map(function (c) { return c.id; });
    carried = carried.filter(function (c) { return ids.indexOf(c.id) === -1; });
    keepCarried();
    if (!part && list.every(function (c) { return !c.here; })) return renderBanners(); // it has a new time already
    undoable("", function () {
      list.forEach(function (c) {
        var f = c.here && findSlot(c.id), slot;
        if (!part) { if (f) { E.release(f.slot); go[c.id] = true; } return; }
        if (f) slot = f.slot;
        else {
          slot = Object.assign({}, c, { id: S.uid("e"), pinned: false, wish: null });
          delete slot.date; delete slot.here;
        }
        if (part < 1) A.partly(slot, part);
        setDone(slot, true);
        if (f) return;
        addSlot(c.date, slot);
        if (state.history[c.date] && state.history[c.date].closed) state.history[c.date].done += slot.dur;
      });
      replan({ go: go });
      return part === 1 ? "Marked as done" : (part ? "Noted. " : "") + (list.length === 1 ? restGoes(list[0].itemId).replace("The rest is", part ? "The rest is" : "It is") : "The work is planned again");
    });
    if (before.length !== carried.length) keepCarried();
  }
  /** One question about everything that was not ticked. Unanswered, nothing is lost: the work has moved on by itself. */
  function renderCheckIn() {
    var list = unticked(), today = todayISO(), names = trackNames();
    fill("checkIn", !list.length ? [] : [el("section", { class: "card check-in", "aria-label": "Sessions to confirm" },
      el("div", { class: "card-head" }, el("h2", {}, list.length === 1 ? "How did it go?" : "How did these go?"),
        list.length > 1 && el("div", { class: "row" }, el("button", { class: "btn btn-sm", onclick: function () { settleMissed(list, 1); } }, "All done"), el("button", { class: "btn btn-sm", onclick: function () { settleMissed(list, 0); } }, "None done"))),
      list.slice(0, 4).map(function (c) {
        var next = !c.here && nextTime(c.itemId);
        return el("div", { class: "check-row " + colorOf(c, names) }, el("div", {}, el("strong", {}, c.title), el("div", { class: "muted" }, (c.date === today ? "Today" : prettyDate(c.date)) + ", " + range(c) + (next ? ". If not, it is planned " + next : ""))),
          el("div", { class: "row" },
            el("button", { class: "btn btn-sm btn-primary", "aria-label": "Done: " + c.title, onclick: function () { settleMissed([c], 1); } }, "Done"),
            el("button", { class: "btn btn-sm", "aria-label": "Part of it: " + c.title, onclick: function () { askPart(c.title, function (part) { settleMissed([c], part); }); } }, "Part of it"),
            el("button", { class: "btn btn-sm", "aria-label": "Not done: " + c.title, onclick: function () { settleMissed([c], 0); } }, "Not done")));
      }), list.length > 4 && el("p", { class: "muted" }, "And " + (list.length - 4) + " more."))]);
  }
  // --- Replan: due dates that no longer fit, for example after a change of hours (the ways out are in adapt.js) ---
  function takeWay(way, message) {
    undoable(message, function () {
      A.applyWay(state, way);
      inputsEdited();
    }, way.kind === "dates" ? "moving due dates" : way.kind === "first" ? "putting one goal first" : "adding time");
    renderPlanner();
  }
  function doFirst(item) {
    var way = A.goFirst(state, item, clock());
    if (way) takeWay(way, "“" + item.title + "” goes first and finishes in time"); else toast("Even done first it would be late. Replan shows what else is possible");
  }
  /** One notice for all missed dates: they mostly have one cause, and one answer. */
  /** Hands the due dates over to the app, now and for later. */
  function handDates() {
    undoable("Due dates now follow the work by themselves. Real deadlines stay", function () { state.rules.autoDates = true; followDates(); });
  }
  function lateBanner(late) {
    var byItself = state.rules.learn && !state.rules.autoDates && "Always adjust the dates for me";
    var x = late[0], days = Math.max.apply(null, late.map(function (y) { return dayDiff(y.due, y.finish); }));
    var entry = (x.story ? state.stories : state.queue).find(function (y) { return y.id === x.id; }), one = (x.story ? "Goal “" : "“") + x.title + "” is due " + prettyDate(x.due) + " but finishes " + prettyDate(x.finish) + ".";
    if (late.length === 1) return banner("warn", one, "Replan", openReplan, entry.priority !== "high" && "Do it first", function () { doFirst(x); }, byItself, handDates);
    return banner("warn", late.length + " due dates no longer fit your hours, by up to " + days + (days === 1 ? " day" : " days") + ". The first: " + one, "Replan", openReplan, byItself, handDates);
  }
  function dayDiff(a, b) { return Math.round((E.isoToDate(b) - E.isoToDate(a)) / 864e5); }

  var fixedDates = {}, closerDates = false, replanRun = 0;
  function openReplan() {
    fixedDates = A.firm(state); // id: true for real deadlines, false for one that was ticked again
    closerDates = false;
    show("replanDialog");
    renderReplan();
  }
  /** Works out each way one after the other, so that the window stays usable on a slow phone. */
  function renderReplan() {
    var run = ++replanRun, late = A.late(state), ways = [], open = !!document.querySelector("#replanWays details[open]"), how = { keep: Object.assign({}, fixedDates), closer: closerDates };
    $("replanNote").textContent = state.dirty ? "Your schedule is out of date. Press Update schedule first." :
      late.length ? late.length + (late.length === 1 ? " due date does" : " due dates do") + " not fit your hours. Pick a way out. You can undo it." : "Every due date fits your hours. You can still set them again, for example after a change of hours.";
    function row(title, text, label, act, more, last, end) {
      return el("div", { class: "way" }, el("div", {}, el("strong", {}, title), el("div", { class: "muted" }, text), more, last, end), label && el("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { $("replanDialog").close(); act(); } }, label));
    }
    function ends(way) { return way.finish ? " The last session is on " + prettyDate(way.finish) + "." : ""; }
    function dates() {
      var way = A.newDates(state, clock(), how), n = way.list.length, kept = A.late(state).filter(function (x) { return how.keep[x.id]; });
      var most = way.list.reduce(function (a, x) { return Math.max(a, Math.abs(dayDiff(x.due, x.to))); }, 0);
      function line(x, moves) {
        return el("label", { class: "check way-date" }, el("input", { type: "checkbox", checked: moves, onchange: function () { fixedDates[x.id] = moves; renderReplan(); } }),
          el("span", {}, x.title + " ", el("span", { class: "muted" }, moves ? prettyDate(x.due) + " → " + prettyDate(x.to) : "stays " + prettyDate(x.due))));
      }
      return row("Keep my hours, move the due dates", !n ? "No date has to move." : (n === 1 ? "1 date moves, by " : n + " dates move, by up to ") + most + (most === 1 ? " day" : " days") + ". That leaves about a week to spare." + ends(way) +
        (way.late ? " " + way.late + (way.late === 1 ? " date you keep is" : " dates you keep are") + " still missed." : ""),
        n > 0 && (n === 1 ? "Move the date" : "Move the dates"), function () { takeWay(Object.assign(way, { firm: Object.assign({}, fixedDates) }), (n === 1 ? "1 due date" : n + " due dates") + " moved"); },
        n + kept.length > 0 && el("details", { open: open }, el("summary", {}, "Show the dates"), el("p", { class: "muted" }, "Untick a real deadline, such as a booked exam. It stays, also the next time."), way.list.map(function (x) { return line(x, true); }), kept.map(function (x) { return line(x, false); })),
        el("label", { class: "check way-date" }, el("input", { type: "checkbox", id: "replanCloser", checked: closerDates, onchange: function () { closerDates = !closerDates; renderReplan(); } }), "Also bring dates closer that have more than a week to spare"),
        state.rules.learn && el("label", { class: "check way-date" }, el("input", { type: "checkbox", checked: state.rules.autoDates, onchange: function () { state.rules.autoDates = !state.rules.autoDates; changed(); renderPlanner(); } }), "From now on, move them by itself each morning when needed"));
    }
    function longer() {
      var way = A.moreTime(state, clock(), "long"); if (!way) return null;
      var names = way.days.map(function (i) { return DAY_FULL[i]; }).join(" and "), most = way.days.map(function (i) { return state.rules.week[i].budget; }), same = most.every(function (m) { return m === most[0]; });
      return row("Keep the dates, more time on " + names, E.fmtDuration(way.mins) + " more on these days" + (same ? ", up to " + E.fmtDuration(most[0] + way.mins) : "") + "." + ends(way) + (state.apart || lib.list().length < 2 ? "" : " Your hours are the same in all plans."),
        "Add " + E.fmtDuration(way.mins), function () { takeWay(way, E.fmtDuration(way.mins) + " more on " + names + ". Every due date fits"); });
    }
    function daily() {
      var way = A.moreTime(state, clock(), "each");
      return way && row("Keep the dates, a little more every day", E.fmtDuration(way.mins) + " more on every working day until " + prettyDate(way.until) + ", in this plan only." + ends(way),
        "Add " + E.fmtDuration(way.mins) + " a day", function () { takeWay(way, E.fmtDuration(way.mins) + " more each day until " + prettyDate(way.until) + ". Every due date fits"); });
    }
    var steps = state.dirty ? [] : late.length ? [dates, longer, daily] : [dates], found = 0;
    (function next() {
      if (run !== replanRun || !$("replanDialog").open) return;
      var wait = steps.length > 0;
      fill("replanWays", ways.concat(wait ? el("p", { class: "muted" }, "Working it out…") : late.length && found < 2 && !state.dirty ? el("p", { class: "muted" }, "Up to 2 more hours a day would not be enough to keep every date. Move the dates, or make the work shorter.") : []));
      if (wait) setTimeout(function () {
        if (run !== replanRun) return;
        var way = steps.shift()();
        if (way) { ways.push(way); found++; }
        next();
      }, 30);
    })();
  }

  function renderBanners() {
    carried = carried.filter(function (c) { // ticked on another device in the meantime
      return !state.schedule.some(function (d) { return d.date === c.date && d.slots.some(function (s) { return s.done && s.id === c.id; }); });
    });
    var box = $("banners"), out = [];
    if (unsaved) out.push(banner("warn", "Your last changes are not saved: this browser's storage is full or blocked. Keep the app open and save a copy.", "Try again", function () { persist(); if (unsaved) toast("Still not possible"); }, "Save a copy", actions.exportJson));
    broken.forEach(function (id) {
      var name = (lib.index().plans[id] || {}).name || "A plan";
      out.push(banner("warn", "“" + name + "” is damaged on this device and could not be opened. Nothing was deleted.", "Bring back the last good version", function () { recover(id); }, "Save the damaged file", function () { download("damaged-plan.txt", "text/plain", localStorage.getItem(lib.key(id)) || ""); }));
    });
    if (filesState.state === "paused") out.push(banner("warn", "Saving your plans to the folder “" + filesState.folder + "” is paused until you allow it again.", "Continue saving", resumeFiles));
    if (filesState.state === "error") out.push(banner("warn", "Your plans could not be saved to the folder “" + filesState.folder + "”: " + filesState.message, "Try again", resumeFiles));
    if (unsettled.length && !state.apart) out.push(banner("", "Your plans have different settings: " + unsettled.join(", ") + ". Which ones should count for all of them?", "Choose", actions.plans));
    if (state.dirty) out.push(banner("", "Your tasks or availability changed. Update the schedule to match.", "Update schedule", doReplan));
    renderCheckIn();
    if (followed.length) out.push(followedBanner());
    var late = A.late(state);
    if (late.length) out.push(lateBanner(late));
    if (unscheduled.length) {
      out.push(banner("warn", "No free time found for: " + unscheduled.map(function (u) { return u.title + " (" + E.fmtDuration(u.mins) + ")"; }).join(", ") + ".", "Add free time", function () { go("settings/hours"); }, "Change the tasks", function () { go("tasks"); }));
    }
    var week = lastWeekBanner();
    if (week) out.push(week);
    box.replaceChildren.apply(box, out);
  }

  function dayOf(date) { return state.schedule.find(function (d) { return d.date === date; }); }
  var dayShown = ""; // the day on the Today tab; "" follows the clock
  function showDay(date) { dayShown = date === todayISO() ? "" : date; renderToday(); }

  function renderToday() {
    if (hidden("today")) return;
    var today = todayISO(), now = nowMin(), names = trackNames(), sun = P.sun(today, state.rules.prayer);
    var blank = !state.queue.length && !state.schedule.length && !state.rules.routines.length && !state.rules.habits.length;
    T.sun(sun.rise, sun.maghrib);
    $("weekStrip").hidden = $("todayTop").hidden = blank;
    $("adjustBtn").hidden = blank || here !== "today";
    if (blank) {
      fill("todayContent", [el("div", { class: "card" },
        el("h2", {}, "Plan your time"),
        el("p", {}, "Say what you have to do and when you are free. The app decides what goes where, and works it out again when a day goes differently."),
        el("ol", { class: "steps" }, [
          ["When you are free", hoursText(state.rules.week), "Set my hours", function () { go("settings/hours"); }],
          ["What you want to do", "A task, a goal in steps, or a routine", "Add something", actions.add, true],
          ["Already have a plan?", "On another device, or as a file", "Get my plan", function () { go(files.supported ? "settings/backup" : "settings/sync"); }]
        ].map(function (x) { return el("li", {}, el("div", {}, el("strong", {}, x[0]), el("span", { class: "muted" }, x[1])), el("button", { class: "btn btn-sm" + (x[4] ? " btn-primary" : ""), onclick: x[3] }, x[2])); })))]);
      return;
    }
    // After midnight, last night's sessions are still the ones that count.
    var date = dayShown || today, last = E.addDays(today, -1), lastDay = dayOf(last), lastPlan = E.dayPlan(last, state.rules);
    if (!dayShown && lastPlan.on && lastPlan.end - 1440 > now && lastDay && lastDay.slots.some(function (s) { return !s.done && s.at + s.dur > now + 1440; })) { date = last; now += 1440; }
    else if (dayShown) now = date < today ? Infinity : -Infinity;
    var live = !dayShown, day = dayOf(date), slots = day ? day.slots : [], routines = R.agenda(date, state.rules, live ? today : ""), label = E.dayPlan(date, state.rules).label;
    var timed = routines.filter(function (x) { return x.start >= 0; }), loose = routines.filter(function (x) { return x.start < 0; });
    var work = slots.filter(function (s) { return s.itemId; }), sum = function (list) { return list.reduce(function (a, s) { return a + s.dur; }, 0); }, done = sum(work.filter(function (s) { return s.done; }));

    renderWeekStrip(dayShown || today, names);
    var name = date === today ? "" : live ? "Tonight" : date === last ? "Yesterday" : date === E.addDays(today, 1) ? "Tomorrow" : "";
    fill("todayTop", [
      el("div", { class: "day-title" }, el("h2", {}, (name && name + ", ") + E.isoToDate(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })), label && el("span", { class: "chip" }, label),
        work.length > 0 && el("span", { class: "muted" }, live || done ? E.fmtDuration(done) + " of " + E.fmtDuration(sum(work)) + " done" : E.fmtDuration(sum(work)) + " planned")),
      dayCard([live && nowLine(date, now, slots, timed), skyStrip(date, now, slots, timed, names)].filter(Boolean))
    ].filter(Boolean));
    fitNames();

    var rows = slots.map(function (s) { return { at: s.at, node: slotRow(day, s, names) }; })
      .concat(timed.map(function (x) { return { at: x.start, node: routineRow(x, names) }; }))
      .concat(E.blocksFor(date, state.rules).filter(function (b) { return b.sameDay && !b.routine; }).map(function (b) { return { at: b.start, end: b.end, free: b.name, node: blockRow(date, b, now) }; }));
    var busyNow = slots.concat(timed.map(function (x) { return { at: x.start, dur: x.end - x.start }; })).some(function (s) { return !s.done && s.at <= now && now < s.at + s.dur; });
    if (live && !busyNow && rows.some(function (r) { return r.at > now; }) && rows.some(function (r) { return r.at <= now; })) rows.push({ at: now, node: el("div", { class: "now-mark" }, el("strong", {}, E.fmtTime(now)), el("i", {})) });
    rows = rows.sort(function (a, b) { return a.at - b.at; });
    rows = (live ? foldPast(rows, now) : rows).map(function (x) { return x.node; });
    var out = [];
    if (!slots.length && !timed.length) {
      var next = state.schedule.find(function (d) { return d.date > date && d.slots.some(function (s) { return !s.done; }); });
      out.push(el("div", { class: "empty" }, el("p", {}, E.dayPlan(date, state.rules).on ? "Nothing is planned for this day." : "This is a day off."),
        next && el("button", { class: "btn btn-sm", onclick: function () { showDay(next.date); } }, "Next work: " + prettyDate(next.date))));
    }
    if (rows.length) out.push(el("div", { class: "line" }, rows));
    if (loose.length) out.push(el("h3", {}, live ? "Any time today" : "Any time"), el("div", { class: "line loose" }, loose.map(function (x) { return routineRow(x, names); })));
    var habits = state.rules.habits.filter(function (h) { return h.show && (live || H.on(h, date)); });
    if (habits.length) out.push(el("h3", {}, "Habits to stop"), el("div", { class: "habits" }, habits.map(function (h) { return habitRow(h, live ? "" : date); })));
    fill("todayContent", out);
  }

  /** Prayers and busy times that are over fold into one line, so that the day begins with what is still ahead. */
  function foldPast(rows, now) {
    var n = 0;
    while (n < rows.length && rows[n].free && rows[n].end <= now) n++;
    return n < 2 ? rows : [{ at: rows[0].at, node: el("p", { class: "past muted" }, "Earlier: " + rows.slice(0, n).map(function (r) { return r.free; }).join(", ")) }].concat(rows.slice(n));
  }
  /** The week around the shown day. The bars say how full each day is, and with what. */
  function renderWeekStrip(date, names) {
    var first = R.weekOf(date, state.rules.weekStart), today = todayISO(), days = [];
    for (var i = 0; i < 7; i++) days.push(E.addDays(first, i));
    var infos = days.map(function (d) { return dayInfo(d, names); }), most = Math.max.apply(null, infos.map(function (x) { return x.planned; }).concat(60));
    function arrow(by, label, name) { return el("button", { class: "icon-btn", "aria-label": label, onclick: function () { showDay(E.addDays(date, by)); } }, icon(name)); }
    fill("weekStrip", [arrow(-7, "A week earlier", "i-left")].concat(days.map(function (d, n) {
      var x = infos[n];
      return el("button", { class: "day-tab" + (d === date ? " on" : "") + (d === today ? " is-today" : "") + (x.off ? " off" : ""), "aria-pressed": String(d === date),
        "aria-label": prettyDate(d) + ", " + (x.planned ? E.fmtDuration(x.planned) + " planned" : "nothing planned"), onclick: function () { showDay(d); } },
        el("span", {}, DAY_NAMES[E.isoWeekday(d)]), el("strong", {}, String(+d.slice(8))), C.load(x, most));
    }), arrow(7, "A week later", "i-right")));
  }

  /** A prayer or a busy time between the sessions. A prayer's dot has the colour of the sky at that time. */
  function blockRow(date, b, now) {
    var dot = el("i", {});
    if (b.prayer) dot.style.setProperty("--sky", Y.colorAt(date, state.rules.prayer, b.start));
    return el("div", { class: "between" + (b.prayer ? " prayer" : "") + (b.end <= now ? " past" : "") }, el("strong", {}, E.fmtTime(b.start)), dot, el("span", {}, el("b", {}, b.name), " until " + E.fmtTime(b.end)));
  }

  /** The day at a glance: the real sky of that date, with the sessions on the ground below it. The list says the same in words. */
  function dayCard(parts) { return parts.length ? el("div", { class: "day-now" }, parts) : null; }
  /** Names and times over and under the sky: moved in from the edges, and left out where two would touch. The time now goes first. */
  function fitNames() {
    document.querySelectorAll("#todayTop .sky-names, #todayTop .sky-ticks").forEach(function (box) {
      var edge = box.getBoundingClientRect(), taken = [];
      Array.from(box.children).sort(function (a, b) { return b.classList.contains("is-now") - a.classList.contains("is-now"); }).forEach(function (n) {
        n.style.setProperty("--nudge", "0px");
        var r = n.getBoundingClientRect(), by = Math.max(0, edge.left - r.left) - Math.max(0, r.right - edge.right), lo = r.left + by, hi = r.right + by;
        var push = Math.max.apply(null, [0].concat(taken.filter(function (t) { return lo < t[1] + 5 && lo > t[0]; }).map(function (t) { return t[1] + 5 - lo; })));
        if (push && push < 16 && hi + push <= edge.right) { by += push; lo += push; hi += push; } // a little aside is still the right place
        n.style.setProperty("--nudge", by + "px");
        n.style.visibility = taken.some(function (t) { return lo < t[1] + 5 && hi > t[0] - 5; }) ? "hidden" : "";
        if (!n.style.visibility) taken.push([lo, hi]);
      });
    });
  }
  window.addEventListener("resize", fitNames);
  function skyStrip(date, now, slots, timed, names) {
    var set = state.rules.prayer;
    var items = E.blocksFor(date, state.rules).filter(function (b) { return b.sameDay && !b.routine; }).map(function (b) { return { at: b.start, end: b.end, title: b.name, cls: b.prayer ? "sky-prayer" : "sky-busy", prayer: b.prayer }; })
      .concat(timed.map(function (x) { return { at: x.start, end: x.end, title: x.routine.title, cls: "sky-routine " + color(x.routine.track, names) + (x.done ? " done" : "") }; }))
      .concat(slots.map(function (s) { return { at: s.at, end: s.at + s.dur, title: s.title, cls: "sky-slot " + colorOf(s, names) + (s.done ? " done" : ""), id: s.id }; }));
    if (!items.length) return null;
    var lo = Math.floor(Math.min.apply(null, items.map(function (x) { return x.at; })) / 60) * 60, hi = Math.ceil(Math.max.apply(null, items.map(function (x) { return x.end; })) / 60) * 60;
    function put(node, at) { node.style.left = (at - lo) / (hi - lo) * 100 + "%"; return node; }

    var air = el("div", { class: "sky-air" }), sun = P.sun(date, set), path = [];
    air.style.backgroundImage = Y.gradient(date, set, lo, hi);
    for (var m = sun.rise; m <= sun.maghrib; m += 15) path.push(((m - lo) / (hi - lo) * 100).toFixed(2) + " " + (100 - Y.light(date, set, m).height * 100).toFixed(1));
    air.append(svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none" }, svg("path", { d: "M" + path.join("L"), "vector-effect": "non-scaling-stroke" })));
    var box = el("div", { class: "sky" }, air, items.map(function (x) {
      var tip = x.title + ", " + E.fmtTime(x.at) + "–" + E.fmtTime(x.end);
      // Only a shortcut for mouse and finger: the list below has the same sessions, also for the keyboard and screen readers
      var n = put(x.id ? el("div", { class: x.cls, title: tip, onclick: function () { openSlot(x.id); } }, el("span", {}, x.title)) : el("i", { class: x.cls, title: tip }), x.at);
      n.style.width = "calc(" + (x.end - x.at) / (hi - lo) * 100 + "% - 2px)";
      return n;
    }));
    if (now >= lo && now <= hi) {
      var light = Y.light(date, set, now), mark = put(el("b", { class: light.day ? "sun" : "moon" }), now);
      mark.style.setProperty("--height", light.height.toFixed(3));
      box.append(put(el("u", {}), now), mark);
    }
    var ticks = [], step = hi - lo > 720 ? 180 : 60 * Math.max(1, Math.ceil((hi - lo) / 480));
    for (var t = Math.ceil(lo / step) * step; t <= hi - step / 3; t += step) if (t >= lo + step / 6) ticks.push(put(el("span", {}, E.fmtTime(t)), t));
    if (now >= lo && now <= hi) ticks.push(put(el("span", { class: "is-now" }, E.fmtTime(now)), now));
    var over = items.filter(function (x) { return x.prayer; }).map(function (x) { return put(el("span", { class: x.at <= now && now < x.end ? "is-now" : "" }, x.title), (x.at + x.end) / 2); });
    return el("div", { class: "sky-box", "aria-hidden": "true" }, over.length > 0 && el("div", { class: "sky-names" }, over), box, el("div", { class: "sky-ticks" }, ticks));
  }

  /** What to do right now, with the buttons that keep the day moving. */
  function nowLine(date, now, slots, timed) {
    function button(label, fn, primary) { return el("button", { class: "btn" + (primary ? " btn-primary" : ""), onclick: fn }, label); }
    function say(when, title, on) {
      return el("div", { class: "now" + (on ? " on" : "") }, el("div", {}, el("p", { class: "now-when" }, when), el("p", { class: "now-line" }, title)), el("div", { class: "row" }, [].slice.call(arguments, 3)));
    }
    var praying = E.prayerClash(date, now, 1, state.rules);
    if (praying) return say("Now until " + E.fmtTime(praying.end), praying.name, true);
    var s = slots.find(function (x) { return !x.done && x.at <= now && now < x.at + x.dur; });
    if (s && taskOf(s)) return say("Now until " + E.fmtTime(s.at + s.dur), s.title, true, button("Done", function () { finishSlot(s.id); }, true), button("Part of it", function () { askPart(s.title, function (part) { finishPart(s.id, part); }); }), button("15 more minutes", function () { moreTime(s.id, 15); }), button("Not today", function () { postponeSlot(s.id); }));
    if (s) return say("Now until " + E.fmtTime(s.at + s.dur), s.title, true);
    var r = timed.find(function (x) { return !x.done && x.start <= now && now < x.end; });
    if (r) return say("Now until " + E.fmtTime(r.end), r.routine.title, true, button("Done", function () { setRoutine(r.routine, r.date, 1); }, true), button("Skip today", function () { setRoutine(r.routine, r.date, -1); }));
    var next = slots.filter(function (x) { return !x.done && x.at > now; }).map(function (x) { return { title: x.title, at: x.at }; })
      .concat(timed.filter(function (x) { return !x.done && x.start > now; }).map(function (x) { return { title: x.routine.title, at: x.start }; }))
      .sort(function (a, b) { return a.at - b.at; })[0];
    if (next) return say("Next at " + E.fmtTime(next.at) + ", in " + E.fmtDuration(next.at - now), next.title);
    if (!slots.length || slots.some(function (x) { return !x.done && x.itemId; })) return null;
    var more = state.schedule.some(function (d) { return d.date > date && d.slots.some(function (x) { return x.itemId && !x.done; }); });
    return say("Finished", "All of today's sessions are done", false, more && button("Do 30 more minutes", function () { extraTime(30); }));
  }

  // --- Routines ---
  function prayerNames() { var o = {}; P.NAMES.forEach(function (n) { o[n[0]] = n[1]; }); return o; }
  /** v: 1 done, -1 skipped, 0 neither. Only a change of the time it takes moves the rest of the plan. */
  function setRoutine(r, date, v) {
    function kept() { return JSON.stringify(R.busy(date, state.rules).map(function (x) { return [x.start, x.end]; })); }
    function apply() {
      var before = kept();
      var log = state.rules.routines.find(function (x) { return x.id === r.id; }).log;
      log[date] = { v: v, t: v === 1 && date === todayISO() ? nowMin() : -1, mt: later(log[date]) };
      if (kept() !== before) inputsEdited();
    }
    if (v === -1) undoable("“" + r.title + "” skipped for " + (date === todayISO() ? "today" : prettyDate(date)), apply);
    else { apply(); changed(); }
  }
  function routineRow(x, names) {
    var r = x.routine, streak = R.stats(r, todayISO(), state.rules, 30).streak;
    return el("div", { class: "slot-row routine-row " + color(r.track, names) + (x.done ? " done" : "") },
      timeCell(x.start, x.end - x.start), capsule("routine", x.start < 0 ? 0 : x.end - x.start),
      el("div", { class: "slot-main" },
        el("button", { class: "slot-open", title: "Change or skip", onclick: function () { openRoutineDay(r.id, x.date); } }, r.title),
        el("div", { class: "slot-meta" },
          el("span", {}, "Routine"),
          x.late && el("span", { class: "late" }, "Since " + prettyDate(x.date)),
          streak > 1 && el("span", {}, streak + (r.repeat === "times" ? " weeks" : r.repeat === "month" ? " months" : "") + " in a row"),
          r.link && el("a", { href: r.link, target: "_blank", rel: "noopener noreferrer" }, "Open link"),
          r.note && el("span", { class: "slot-note" }, r.note))),
      !x.done && el("button", { class: "btn btn-sm no-print", "aria-label": "Skip " + r.title, onclick: function () { setRoutine(r, x.date, -1); } }, "Skip"),
      tick(x.done, r.title, function () { setRoutine(r, x.date, x.done ? 0 : 1); }));
  }

  function renderRoutines() {
    if (hidden("routines")) return;
    var list = state.rules.routines, names = trackNames(), today = todayISO();
    var groups = [["Daily", function (r) { return r.repeat === "days" && r.days.length !== 1; }], ["Weekly", function (r) { return r.repeat === "times" || r.repeat === "days" && r.days.length === 1; }],
      ["Monthly and yearly", function (r) { return r.repeat === "month" || r.repeat === "year"; }]];
    var out = [];
    groups.forEach(function (g) {
      var mine = list.filter(g[1]);
      if (mine.length) out.push(el("h3", {}, g[0]), mine.map(function (r) { return routineCard(r, names, today); }));
    });
    var box = $("routineEditor");
    box.replaceChildren.apply(box, out.length ? [].concat.apply([], out) : [el("p", { class: "muted" }, "No routines yet. Add your own, or start from a ready-made set and change it.")]);
    fill("habitEditor", state.rules.habits.map(habitCard));
  }
  function routineCard(r, names, today) {
    var s = R.stats(r, today, state.rules, r.repeat === "month" ? 365 : 30), dots = [];
    if (r.repeat !== "month" && r.repeat !== "year") for (var i = 13; i >= 0; i--) {
      var d = E.addDays(today, -i), v = R.status(r, d), due = R.due(r, d, state.rules);
      dots.push(el("i", { class: v === 1 ? "on" : v === -1 || !due || r.repeat === "times" ? "off" : "", title: prettyDate(d) + (v === 1 ? ": done" : v === -1 ? ": skipped" : "") }));
    }
    return el("div", { class: "edit-row routine-card " + color(r.track, names) + (r.paused ? " paused" : "") },
      el("div", { class: "grow" }, el("strong", {}, r.title), el("div", {}, R.describe(r, prayerNames()) + (r.paused ? ". Paused" : ""))),
      dots.length > 0 && el("div", { class: "dots", role: "img", "aria-label": "Last 14 days" }, dots),
      s.total > 0 && el("span", {}, s.done + " of " + s.total + (r.repeat === "times" ? " in 4 weeks" : r.repeat === "month" ? " this year" : " in 30 days")),
      el("button", { class: "btn btn-sm", "aria-label": "Edit " + r.title, onclick: function () { openRoutine(r); } }, "Edit"),
      el("button", { class: "btn btn-sm", onclick: function () { undoable(r.paused ? "Routine resumed" : "Routine paused", function () { r.paused = !r.paused; inputsEdited(); }); } }, r.paused ? "Resume" : "Pause"),
      el("button", { class: "btn btn-sm btn-danger", "aria-label": "Delete " + r.title, onclick: function () { undoable("Routine deleted", function () { state.rules.routines.splice(state.rules.routines.indexOf(r), 1); inputsEdited(); }); } }, icon("i-x")));
  }

  // --- Habits to stop (the counting is in habits.js) ---
  var REASONS = ["Bored", "Stressed", "Tired", "Angry", "With others"];
  function habitOf(id) { return state.rules.habits.find(function (h) { return h.id === id; }); }
  function clockTime(e) { return prettyDate(e.date) + " at " + E.fmtTime(e.t); }
  function times(n, what) { return n + " " + (what || "time") + (n === 1 ? "" : "s"); }
  /** The time since the last one, as a big number. */
  function counter(mins) {
    var words = H.span(mins).split(" ");
    return el("div", { class: "count" }, el("strong", {}, mins < 60 ? "<1" : words[0]), " ", el("span", {}, mins < 60 ? "hour" : words[1]));
  }
  function record(s) { return s.best && (s.mins > s.best ? "Your longest time so far" : "Best: " + H.span(s.best)); }
  function happened(h, date) { return el("button", { class: "btn btn-sm no-print", "aria-label": "It happened: " + h.title, onclick: function () { openSlip(h.id, "", date); } }, "It happened"); }
  /** One tap is enough here: the urge is over, and there is nothing to look into. */
  function resisted(h) {
    return el("button", { class: "btn btn-sm no-print", "aria-label": "I resisted: " + h.title, onclick: function () {
      undoable("Noted", function () {
        var today = todayISO(), first = R.weekOf(today, state.rules.weekStart), mine = habitOf(h.id);
        mine.log[S.uid("e")] = { date: today, t: nowMin(), why: "", mt: Date.now(), off: false, won: true };
        var n = H.wins(mine).filter(function (e) { return e.date >= first; }).length;
        return "Noted. You resisted " + times(n) + " this week";
      });
    } }, "I resisted");
  }
  /** The big number: what is used of the limit, or the time since the last one. */
  function habitCount(h, s) {
    var b = H.budget(h, todayISO(), state.rules.weekStart);
    return b ? el("div", { class: "count" + (b.over ? " is-over" : "") }, el("strong", {}, String(b.used)), " ", el("span", {}, "of " + b.limit + (b.per === "day" ? " today" : " this week"))) : counter(s.mins);
  }
  /** date: a past day that is shown, or "" for now. */
  function habitRow(h, date) {
    var today = todayISO(), s = H.stats(h, today, nowMin()), day = date || today, then = H.times(h).filter(function (e) { return e.date === day; });
    return el("div", { class: "habit" }, date ? el("div", { class: "count" }, el("strong", {}, String(then.length)), " ", el("span", {}, then.length === 1 ? "time" : "times")) : habitCount(h, s),
      el("div", { class: "slot-main" },
        el("button", { class: "slot-open", title: "See more", onclick: function () { showHabit(h.id); } }, h.title),
        el("div", { class: "slot-meta" },
          !date && H.risky(h, today, nowMin()) && el("span", { class: "late" }, "It often happens around this time"),
          el("span", {}, then.length ? (date ? "At " : times(then.length) + " today, at ") + then.map(function (e) { return E.fmtTime(e.t); }).join(", ") : "Since " + prettyDate(s.since.date)),
          !date && s.best > 0 && el("span", {}, record(s)),
          !date && h.instead && el("span", {}, "Instead: " + h.instead))),
      el("div", { class: "row" }, happened(h, date), !date && resisted(h)));
  }
  function showHabit(id) {
    switchTab("routines");
    var card = document.querySelector('#habitEditor [data-habit="' + CSS.escape(id) + '"]');
    if (card) { card.scrollIntoView({ block: "center" }); card.querySelector("button").focus({ preventScroll: true }); }
  }

  var openLists = {}; // habits whose list of times is open
  function habitCard(h) {
    var today = todayISO(), s = H.stats(h, today, nowMin()), p = H.pattern(h, today), wins = H.wins(h), ok = H.kept(h, today, state.rules.weekStart), next = H.goal(s.mins), weeks = H.weeks(h, today, 12, state.rules.weekStart);
    var list = H.times(h).concat(wins.map(function (e) { return Object.assign({ won: true }, e); })).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.t - a.t; });
    var lately = wins.filter(function (e) { return e.date > E.addDays(today, -30); }).length;
    var hit = weeks.filter(function (w) { return w.n > 0; }).length, free = weeks.filter(function (w) { return w.n === 0; }).length;
    function fact(name, value) { return value && el("div", {}, el("dt", {}, name), el("dd", {}, value)); }
    return el("div", { class: "habit-card", "data-habit": h.id },
      el("div", { class: "habit" }, habitCount(h, s),
        el("div", {}, el("strong", {}, h.title), el("div", { class: "muted" }, "Since " + clockTime(s.since) + (h.instead ? ". Instead: " + h.instead : ""))),
        el("div", { class: "row" }, happened(h, ""), resisted(h), el("button", { class: "btn btn-sm", "aria-label": "Edit " + h.title, onclick: function () { openHabit(h.id); } }, "Edit"))),
      el("div", { class: "habit-more" },
        el("div", {}, el("div", { class: "weeks", role: "img", "aria-label": "Last 12 weeks: it happened on " + hit + (hit === 1 ? " day" : " days") + ", not on " + free }, weeks.map(function (w) {
          return el("i", { class: w.n > 0 ? "hit" : w.n === 0 ? "free" : "", title: w.n < 0 ? "" : prettyDate(w.date) + (w.n ? ": " + times(w.n) : ": not once") });
        })), el("div", { class: "weeks-key muted", "aria-hidden": "true" }, el("i", { class: "free" }), "Not once", el("i", { class: "hit" }), "It happened")),
        el("dl", { class: "facts" },
          fact("Best", s.best > 0 && (s.mins > s.best ? "Now, your longest so far" : H.span(s.best))),
          !h.limit && fact("Next milestone", next.days + (next.days === 1 ? " day" : " days") + ", in " + H.span(next.left)),
          ok.of > 0 && fact("Within the limit", ok.good + " of " + ok.of + (h.per === "week" ? (ok.of === 1 ? " week" : " weeks") : ok.of === 1 ? " day" : " days")),
          fact("Last 30 days", times(s.month)),
          lately > 0 && fact("Resisted, 30 days", times(lately)),
          s.before >= 0 && fact("30 days before", times(s.before)),
          fact("In total", times(s.count)),
          p.time && fact("Usual time", E.fmtTime(p.time.from) + " to " + E.fmtTime(p.time.to) + " (" + p.time.n + " of " + p.of + ")"),
          p.why && fact("Usual reason", p.why.text + " (" + times(p.why.n) + ")"))),
      list.length > 0 && lazy(el("details", { open: !!openLists[h.id], ontoggle: function () { openLists[h.id] = this.open; } }, el("summary", {}, "Every time (" + list.length + ")")), function () {
        return el("div", {}, list.map(function (e) {
          return el("div", { class: "edit-row" }, el("div", { class: "grow" }, clockTime(e) + (e.won ? ", resisted" : "") + (e.why ? ", " + e.why : "")), el("button", { class: "btn btn-sm", "aria-label": "Change " + clockTime(e), onclick: function () { openSlip(h.id, e.id, ""); } }, "Change"));
        }));
      }));
  }

  var habitEdit = ""; // the habit in the dialog, "" for a new one
  function openHabit(id) {
    var h = habitOf(id) || { title: "", instead: "", from: todayISO(), t: nowMin(), show: true, limit: 0, per: "day" };
    habitEdit = id;
    $("habitHeading").textContent = id ? "Edit habit" : "New habit to stop";
    $("habitTitle").value = h.title;
    $("habitInstead").value = h.instead;
    $("habitFromLabel").textContent = id ? "Counting since" : "Last time it happened";
    $("habitFrom").value = h.from;
    $("habitFrom").max = todayISO();
    $("habitTime").value = E.fmtTime(h.t);
    $("habitShow").checked = h.show;
    $("habitLimit").value = h.limit;
    $("habitPer").value = h.per;
    $("habitDelete").hidden = !id;
    show("habitDialog");
  }
  /** A day and time from a form, never later than now. */
  function pastTime(date, time) {
    var o = { date: $(date).value || todayISO(), t: E.toMin($(time).value || "00:00") };
    return o.date > todayISO() || (o.date === todayISO() && o.t > nowMin()) ? { date: todayISO(), t: nowMin() } : o;
  }
  $("habitForm").addEventListener("submit", function (e) {
    var how = e.submitter ? e.submitter.value : "save", since = pastTime("habitFrom", "habitTime"), old = habitOf(habitEdit);
    if (how === "cancel" || (habitEdit && !old)) return;
    if (how === "delete") return undoable("Habit deleted", function () { state.rules.habits.splice(state.rules.habits.indexOf(old), 1); });
    var next = S.newHabit(Object.assign({}, old || {}, { title: $("habitTitle").value, instead: $("habitInstead").value, from: since.date, t: since.t, show: $("habitShow").checked, limit: $("habitLimit").value, per: $("habitPer").value }));
    undoable("Habit saved", function () { if (old) state.rules.habits[state.rules.habits.indexOf(old)] = next; else state.rules.habits.push(next); });
  });

  var slipEdit = null; // { habit, id } of the entry in the dialog; id "" for a new one
  function openSlip(habit, id, date) {
    var h = habitOf(habit), e = h.log[id] || { date: date || todayISO(), t: nowMin(), why: "" };
    slipEdit = { habit: habit, id: id };
    $("slipHeading").textContent = h.title + (id ? e.won ? ": you resisted" : "" : ": it happened");
    $("slipDate").value = e.date;
    $("slipDate").max = todayISO();
    $("slipTime").value = E.fmtTime(e.t);
    $("slipWhy").value = e.why;
    $("slipDelete").hidden = !id;
    fill("slipReasons", H.reasons(h, REASONS).map(function (w) { return el("button", { type: "button", class: "btn btn-sm", onclick: function () { $("slipWhy").value = w; } }, w); }));
    show("slipDialog");
  }
  $("slipForm").addEventListener("submit", function (e) {
    var how = e.submitter ? e.submitter.value : "save", h = habitOf(slipEdit.habit), id = slipEdit.id, when = pastTime("slipDate", "slipTime"), why = $("slipWhy").value.trim();
    if (how === "cancel" || !h) return;
    if (how === "delete") return undoable("Removed", function () { Object.assign(h.log[id], { off: true, mt: later(h.log[id]) }); });
    var s = H.stats(h, when.date, when.t), newest = !id && (s.since.date < when.date || (s.since.date === when.date && s.since.t <= when.t));
    var text = !newest || s.mins < 1440 ? "Noted" : "Noted. That was after " + H.span(s.mins) + (!s.best ? "" : s.mins > s.best ? ", your longest time so far" : ". Your best is " + H.span(s.best));
    undoable(text, function () { h.log[id || S.uid("e")] = { date: when.date, t: when.t, why: why, mt: later(h.log[id]), off: false, won: !!(h.log[id] && h.log[id].won) }; });
  });

  var routineEdit = null; // { id, days } of the routine in the dialog; id "" for a new one
  function openRoutine(r) {
    var x = r || S.newRoutine({ title: "", from: todayISO(), when: "time" });
    routineEdit = { id: r ? r.id : "", days: x.days.slice() };
    $("routineHeading").textContent = r ? "Edit routine" : "New routine";
    $("routineTitle").value = r ? x.title : "";
    $("routineTrack").value = x.track;
    $("routineRepeat").value = x.repeat;
    $("routineCount").value = x.count;
    $("routineMonthDay").value = x.monthDay;
    $("routineWhen").value = x.when;
    $("routineStart").value = x.start;
    $("routineDur").value = E.fmtDuration(x.dur);
    $("routineFrom").value = x.from;
    $("routineUntil").value = x.until;
    $("routineLink").value = x.link;
    $("routineNote").value = x.note;
    routineFields();
    show("routineDialog");
  }
  function routineFields() {
    var repeat = $("routineRepeat").value, when = $("routineWhen").value;
    fill("routineDays", DAY_NAMES.map(function (nm, i) {
      var on = routineEdit.days.indexOf(i) !== -1;
      return el("button", { type: "button", class: "day-chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: function () {
        routineEdit.days = on ? routineEdit.days.filter(function (d) { return d !== i; }) : routineEdit.days.concat(i).sort();
        routineFields();
      } }, nm);
    }));
    $("routineDaysField").hidden = repeat !== "days";
    $("routineCountField").hidden = repeat !== "times";
    $("routineMonthField").hidden = repeat !== "month";
    $("routineWhenField").hidden = repeat === "times";
    $("routineStartField").hidden = repeat === "times" || when !== "time";
    $("routineDurField").hidden = repeat === "times" || when === "any";
    $("routineFromLabel").textContent = repeat === "year" ? "Date" : "Starts";
  }
  options($("routineRepeat"), [["days", "Daily, or on chosen weekdays"], ["times", "A number of times a week"], ["month", "Monthly"], ["year", "Yearly"]], "days");
  options($("routineWhen"), [["any", "Any time (a checklist item)"], ["time", "At a fixed time"]].concat(R.PRAYERS.map(function (k) { return [k, "After " + prayerNames()[k]]; })), "time");
  $("routineRepeat").addEventListener("change", routineFields);
  $("routineWhen").addEventListener("change", routineFields);
  $("routineForm").addEventListener("submit", function (e) {
    if (e.submitter && e.submitter.value === "cancel") return;
    var link = $("routineLink").value.trim(), old = state.rules.routines.find(function (r) { return r.id === routineEdit.id; });
    var next = S.newRoutine(Object.assign({}, old || {}, {
      title: $("routineTitle").value, track: $("routineTrack").value, repeat: $("routineRepeat").value, days: routineEdit.days, count: +$("routineCount").value, monthDay: +$("routineMonthDay").value,
      when: $("routineWhen").value, start: $("routineStart").value, dur: E.parseDuration($("routineDur").value, 30), from: $("routineFrom").value || todayISO(), until: $("routineUntil").value,
      link: link && !/^https?:\/\//i.test(link) ? "https://" + link : link, note: $("routineNote").value.trim()
    }));
    undoable("Routine saved", function () {
      var list = state.rules.routines;
      if (old) list[list.indexOf(old)] = next; else list.push(next);
      inputsEdited();
    });
  });
  options($("routinePreset"), [["", "Add a ready-made set…"]].concat(Object.keys(S.ROUTINE_PRESETS).map(function (k) { return [k, S.ROUTINE_PRESETS[k].label]; })), "");
  $("routinePreset").addEventListener("change", function () {
    var set = S.ROUTINE_PRESETS[this.value];
    this.value = "";
    if (!set) return;
    var fresh = set.list.filter(function (r) { return !state.rules.routines.some(function (x) { return x.title === r.title; }); });
    if (!fresh.length) return toast("You already have these routines");
    undoable("Added " + fresh.length + (fresh.length === 1 ? " routine" : " routines"), function () {
      fresh.forEach(function (r) { state.rules.routines.push(S.newRoutine(Object.assign({ from: todayISO() }, r))); });
      inputsEdited();
    });
  });

  /** A routine tapped in the calendar. */
  function openRoutineDay(id, date) {
    var r = state.rules.routines.find(function (x) { return x.id === id; });
    if (!r) return;
    var done = R.status(r, date) === 1, close = function (fn) { return function () { $("routineDayDialog").close(); fn(); }; };
    $("routineDayHeading").textContent = r.title + ", " + prettyDate(date);
    $("routineDayNote").textContent = R.describe(r, prayerNames());
    fill("routineDayActions", [
      date <= todayISO() && el("button", { class: "btn btn-primary", onclick: close(function () { setRoutine(r, date, done ? 0 : 1); }) }, done ? "Not done" : "Done"),
      !done && el("button", { class: "btn", onclick: close(function () { setRoutine(r, date, -1); }) }, "Skip this day"),
      el("button", { class: "btn", onclick: close(function () { openRoutine(r); }) }, "Edit routine"),
      el("button", { class: "btn", onclick: close(function () {}) }, "Close")
    ].filter(Boolean));
    show("routineDayDialog");
  }

  // --- Suggestions and what was learned ---
  function renderSuggestions() {
    var list = state.rules.learn ? A.suggest(state, todayISO()).slice(0, 1) : []; // one question at a time
    $("suggestions").hidden = !list.length;
    fill("suggestions", !list.length ? [] : [el("h2", {}, "Suggestion")].concat(list.map(function (x) {
      return el("div", { class: "row" }, el("p", {}, x.text),
        el("button", { class: "btn btn-sm btn-primary", onclick: function () { undoable("Changed", function () { x.apply(state); inputsEdited(); }); } }, x.label),
        el("button", { class: "btn btn-sm", onclick: function () { undoable("Hidden for a month", function () { state.rules.hushed[x.key] = E.addDays(todayISO(), 30); }); } }, "Not now"));
    })));
  }
  function renderAdapt() {
    var r = state.rules, pace = A.pace(state), load = A.load(state), out = [];
    Object.keys(pace).forEach(function (t) {
      out.push("“" + t + "” takes about " + Math.round(Math.abs(pace[t] - 1) * 100) + "% " + (pace[t] > 1 ? "longer than estimated, so its sessions get more time." : "less time than estimated, so its sessions are shorter."));
    });
    load.forEach(function (f, d) { if (f < 1) out.push(DAY_FULL[d] + "s are planned at " + Math.round(f * 100) + "%, because less got done than planned. They fill up again after two good ones."); });
    fill("adaptInfo", [el("label", { class: "check" }, el("input", { type: "checkbox", checked: r.learn, onchange: function () { r.learn = !r.learn; inputsChanged(true); renderSuggestions(); } }), "Adapt the plan to how my days really go"),
      r.learn && el("label", { class: "check" }, el("input", { type: "checkbox", checked: r.autoDates, onchange: function () { r.autoDates = !r.autoDates; changed(); } }), "Move due dates by itself, once a morning, when the work no longer fits. Real deadlines stay")].filter(Boolean)
      .concat(r.learn ? (out.length ? out : ["Nothing to adjust yet. It learns from 5 finished sessions in a category, and from two weak days in a row on the same weekday."]).map(function (t) { return el("p", {}, t); }) : [],
        r.boost.mins > 0 && r.boost.until >= todayISO() ? [el("div", { class: "row" }, el("span", {}, E.fmtDuration(r.boost.mins) + " more each day until " + prettyDate(r.boost.until) + "."),
          el("button", { class: "btn btn-sm", onclick: function () { undoable("Extra time removed", function () { r.boost = { until: "", mins: 0 }; inputsEdited(); }); } }, "Stop"))] : []));
  }

  function busyPills(date, listed) {
    var plan = E.dayPlan(date, state.rules);
    var list = E.blocksFor(date, state.rules).filter(function (b) { return b.sameDay && !(listed && b.routine) && (b.prayer || b.routine || b.end > plan.start && b.start < plan.end); });
    return list.length > 0 && el("div", { class: "pills" }, list.map(function (b) {
      return el("span", { class: b.prayer ? "pill prayer" : "pill" }, b.name + " " + E.fmtTime(b.start) + "–" + E.fmtTime(b.end));
    }));
  }

  function phone() { return window.matchMedia("(max-width: 640px)").matches; }
  function slotsOn(date) { var d = state.schedule.find(function (x) { return x.date === date; }); return d ? d.slots : []; }
  function renderCalendar() {
    var today = todayISO(), dates = [], names = trackNames(), first, count, i;
    if (view === "month") {
      var month = (calStart || today).slice(0, 8);
      first = R.weekOf(month + "01", state.rules.weekStart);
      for (i = 0; i % 7 || i < 7 || E.addDays(first, i).slice(0, 8) === month; i++) dates.push(E.addDays(first, i));
      $("calTitle").textContent = E.isoToDate(month + "01").toLocaleDateString(undefined, { month: "long", year: "numeric" });
      C.renderMonth($("calendar"), { dates: dates, month: month, today: today, dayLabel: function (d) { return DAY_NAMES[E.isoWeekday(d)]; }, info: function (d) { return dayInfo(d, names); },
        onDay: function (d) { setView("day"); calStart = d; renderCalendar(); } });
      calSummary(dates.filter(function (d) { return d.slice(0, 8) === month; }));
      return;
    }
    if (view === "review") return renderReview(names);
    count = view === "day" ? 1 : phone() ? 3 : 7;
    if (!calStart) calStart = count < 7 ? today : R.weekOf(today, state.rules.weekStart);
    for (i = 0; i < count; i++) dates.push(E.addDays(calStart, i));
    $("calTitle").textContent = prettyDate(dates[0]) + (count > 1 ? " – " + prettyDate(dates[count - 1]) : "");
    calSummary(dates);
    C.render($("calendar"), {
      dates: dates, rules: state.rules, today: today, nowMin: nowMin(), slotsOn: slotsOn,
      colorOf: function (s) { return colorOf(s, names); },
      sky: function (from, to) { return Y.gradient(dates[0], state.rules.prayer, from, to, "180deg"); }, skyAt: function (date, at) { return Y.colorAt(date, state.rules.prayer, at); },
      routineDone: function (id, date) { return R.status(state.rules.routines.find(function (r) { return r.id === id; }), date) === 1; },
      onMove: moveSlot, onOpen: openSlot, onCreate: newSlot, onRoutine: openRoutineDay
    });
  }
  // --- Looking back on a week (the counting is in review.js) ---
  /** "2h 10m more than in the week before", or "" if there is nothing to compare with. */
  function versus(w) {
    if (w.before < 0 || w.from > todayISO()) return "";
    var more = w.done - w.before, then = w.running ? "on the same days of the week before" : "in the week before";
    if (!w.before) return w.done ? "nothing " + then : "";
    return Math.abs(more) < 10 ? "about as much as " + then : E.fmtDuration(Math.abs(more)) + (more > 0 ? " more than " : " less than ") + then;
  }
  function renderReview(names) {
    var today = todayISO(), first = R.weekOf(calStart || today, state.rules.weekStart), w = V.week(state, first, today), text = versus(w);
    var most = Math.max.apply(null, w.days.map(function (d) { return Math.max(d.done, d.planned); }).concat(60)), top = w.subjects.length ? w.subjects[0].mins : 1;
    $("calTitle").textContent = prettyDate(w.from) + " – " + prettyDate(w.to);
    $("calSummary").textContent = "";
    function card(title, body) { return body && el("div", { class: "card" }, el("h2", {}, title), body); }
    function fact(name, value) { return el("div", {}, el("dt", {}, name), el("dd", {}, value)); }
    function bar(part, whole, cls) {
      var b = el("div", { class: "review-bar " + (cls || ""), "aria-hidden": "true" }, whole > 0 && el("i", {}), part > 0 && el("b", {}));
      if (whole > 0) b.firstChild.style.width = whole + "%";
      if (part > 0) b.lastChild.style.width = part + "%";
      return b;
    }
    var days = el("div", { class: "review-rows" }, w.days.map(function (d) {
      var say = d.done && d.planned ? E.fmtDuration(d.done) + " of " + E.fmtDuration(d.planned) : d.done ? E.fmtDuration(d.done) : d.planned ? (d.date < today ? "0m of " : "") + E.fmtDuration(d.planned) + (d.date < today ? "" : " planned") : "–";
      return el("div", { class: "review-row" + (d.date === today ? " is-today" : "") }, el("span", { title: prettyDate(d.date) }, DAY_NAMES[E.isoWeekday(d.date)]), bar(d.done / most * 100, d.planned / most * 100), el("span", {}, say));
    }), el("div", { class: "weeks-key muted", "aria-hidden": "true" }, el("i", { class: "key-done" }), "Done", el("i", { class: "key-plan" }), "Planned"));
    var subjects = w.subjects.length > 0 && el("div", { class: "review-rows by-subject" }, w.subjects.map(function (x) {
      var story = storyOf(taskOf(x.slot));
      return el("div", { class: "review-row" }, el("span", {}, story ? story.title : x.slot.track), bar(x.mins / top * 100, 0, colorOf(x.slot, names)), el("span", {}, E.fmtDuration(x.mins)));
    }));
    var done = w.finished.length > 0 && el("ul", {}, w.finished.slice(0, 8).map(function (x) { return el("li", {}, x.story ? el("strong", {}, "All of " + x.title) : x.title); }), w.finished.length > 8 && el("li", {}, "and " + (w.finished.length - 8) + " more"));
    var routines = w.routines.length > 0 && el("dl", { class: "facts" }, w.routines.map(function (r) { return fact(r.title, r.done + " of " + r.total); }));
    var habits = w.habits.length > 0 && el("dl", { class: "facts" }, w.habits.map(function (h) { return fact(h.title, (h.n ? times(h.n) : "Not once") + (h.before < 0 ? "" : ", " + (h.before ? h.before + "×" : "not once") + " the week before") + (h.won ? ", resisted " + h.won + "×" : "")); }));
    $("calendar").replaceChildren(el("div", { class: "review" },
      el("p", { class: "review-sum" }, el("strong", {}, w.from > today ? E.fmtDuration(w.days.reduce(function (a, d) { return a + d.planned; }, 0)) + " planned" : E.fmtDuration(w.done) + " done"), text && el("span", { class: "muted" }, (w.running ? "So far, " : "") + text)),
      el("div", { class: "review-cards" }, card("Day by day", days), card("By subject", subjects), card("Finished", done), card("Routines", routines), card("Habits to stop", habits))));
  }
  function openReview(first) {
    switchTab("schedule");
    setView("review");
    calStart = first;
    renderSchedule();
  }
  /** On the first three days of a week: how the last one went. One tap, and it is gone for good. */
  function lastWeekBanner() {
    var today = todayISO(), first = R.weekOf(today, state.rules.weekStart), last = E.addDays(first, -7), key = "week:" + last;
    if (today > E.addDays(first, 2) || state.rules.hushed[key] >= today) return null;
    var w = V.week(state, last, today), text = versus(w);
    function seen() { state.rules.hushed[key] = E.addDays(today, 7); changed(); }
    return w.empty ? null : banner("", "Last week: " + E.fmtDuration(w.done) + " done" + (text ? ", " + text : "") + ".", "See the week", function () { seen(); openReview(last); }, "OK", seen);
  }

  /** One day in numbers, for the month view and the line above the calendar. */
  /** The work of a day by subject, for the bars that show how full it is. */
  function partsOf(slots, names) {
    var parts = [];
    slots.forEach(function (s) {
      if (!s.itemId) return;
      var cls = colorOf(s, names), same = parts.find(function (p) { return p.cls === cls && p.done === s.done; });
      if (same) same.mins += s.dur; else parts.push({ cls: cls, done: s.done, mins: s.dur });
    });
    return parts;
  }
  function dayInfo(date, names) {
    var plan = E.dayPlan(date, state.rules), o = { planned: 0, done: 0, parts: names ? partsOf(slotsOn(date), names) : [], events: [], due: [], routines: 0, routinesDone: 0, habits: [], off: !plan.on, label: plan.label };
    slotsOn(date).forEach(function (s) {
      if (!s.itemId) { o.events.push(s.title); return; }
      o.planned += s.dur;
      if (s.done) o.done += s.dur;
    });
    state.queue.concat(state.stories).forEach(function (q) { if (q.due === date && !q.paused) o.due.push(q.title); });
    R.agenda(date, state.rules, "").forEach(function (x) { o.routines++; if (x.done) o.routinesDone++; });
    state.rules.habits.forEach(function (h) { var n = h.show && H.on(h, date); if (n) o.habits.push(h.title + (n > 1 ? " " + n + "×" : "")); });
    return o;
  }
  function calSummary(dates) {
    var t = { planned: 0, done: 0, routines: 0, routinesDone: 0 }, today = todayISO();
    dates.forEach(function (d) {
      var x = dayInfo(d);
      t.planned += x.planned; t.done += x.done;
      if (d <= today) { t.routines += x.routines; t.routinesDone += x.routinesDone; }
    });
    $("calSummary").textContent = [t.planned && E.fmtDuration(t.done) + " of " + E.fmtDuration(t.planned) + " done", t.routines && t.routinesDone + " of " + t.routines + " routines so far"].concat(state.rules.habits.map(function (h) {
      var n = h.show && dates.reduce(function (a, d) { return a + H.on(h, d); }, 0);
      return n && h.title + " " + times(n);
    })).filter(Boolean).join(", ");
  }
  function calMove(dir) {
    return function () {
      var at = calStart || todayISO();
      if (!dir) calStart = "";
      else if (view === "month") calStart = E.addDays(at.slice(0, 8) + "01", dir > 0 ? 32 : -1).slice(0, 8) + "01";
      else calStart = E.addDays(at, dir * (view === "day" ? 1 : phone() && view !== "review" ? 3 : 7));
      renderCalendar();
    };
  }
  /** Open work that the user has put somewhere. */
  function placedByUser() {
    return state.schedule.reduce(function (a, d) { return a.concat(d.slots.filter(function (s) { return s.itemId && !s.done && s.wish; })); }, []);
  }
  function setView(v) {
    if (v !== view) calStart = "";
    view = v;
    try { localStorage.setItem(VIEW_KEY, v); } catch (e) {}
    renderSchedule();
  }

  function renderSchedule() {
    if (hidden("schedule") || C.isDragging()) return;
    $("weekView").hidden = view === "list";
    $("listView").hidden = view !== "list";
    $("calHelp").hidden = view === "month" || view === "review";
    var mine = placedByUser().length;
    $("releaseAll").hidden = !mine;
    $("releaseAll").textContent = mine === 1 ? "Let the planner decide about the session you placed" : "Let the planner decide about all " + mine + " sessions you placed";
    ["Day", "Week", "Month", "List", "Review"].forEach(function (v) { $("view" + v).classList.toggle("on", view === v.toLowerCase()); });
    if (view !== "list") return renderCalendar();
    var q = $("searchInput").value.trim().toLowerCase(), mode = $("filterMode").value, today = todayISO(), names = trackNames();
    var cards = [], month = "", most = Math.max.apply(null, state.schedule.map(function (d) { return d.slots.reduce(function (a, s) { return a + (s.itemId ? s.dur : 0); }, 0); }).concat(60));
    state.schedule.forEach(function (day) {
      var slots = day.slots.filter(function (s) {
        if (mode === "pending" && s.done || mode === "done" && !s.done) return false;
        return !q || [s.title, s.track, s.note, s.comment, day.date, prettyDate(day.date)].join(" ").toLowerCase().indexOf(q) !== -1;
      });
      if (!slots.length) return;
      var mins = day.slots.reduce(function (a, s) { return a + s.dur; }, 0);
      var done = day.slots.filter(function (s) { return s.done; }).length;
      var label = E.dayPlan(day.date, state.rules).label;
      var card = el("details", { class: "day-card" + (day.date === today ? " is-today" : "") + (done === day.slots.length ? " all-done" : ""),
        open: !!(openDays[day.date] || q), ontoggle: function () { openDays[day.date] = card.open; } },
        el("summary", { class: "day-head" },
          el("strong", {}, day.date === today ? "Today, " + prettyDate(day.date) : prettyDate(day.date)),
          C.load({ parts: partsOf(day.slots, names) }, most),
          el("span", { class: "muted" }, label && el("em", {}, label), (done ? done + " of " + day.slots.length + " done, " : "") + E.fmtDuration(mins))));
      if (month !== day.date.slice(0, 7)) {
        month = day.date.slice(0, 7);
        cards.push(el("h3", {}, E.isoToDate(day.date).toLocaleDateString(undefined, { month: "long", year: "numeric" })));
      }
      cards.push(lazy(card, function () {
        return el("div", { class: "day-body" }, busyPills(day.date), el("div", {}, slots.map(function (s) { return slotRow(day, s, names); })),
          day.date >= today && el("button", { class: "btn btn-sm no-print", onclick: function () { takeDayOff(day.date); } }, "Take this day off"));
      }));
    });
    if (!cards.length) cards.push(el("p", { class: "muted" }, state.schedule.length ? "No sessions match." : "No sessions yet. Add a task on the Today tab."));
    $("scheduleList").replaceChildren.apply($("scheduleList"), cards);
  }

  // Inputs bound to one property of a rules/task object. A rejected value reverts to the old one.
  function bound(obj, key, type, label, opts) {
    opts = opts || {};
    var show = function () { return opts.duration ? (obj[key] ? E.fmtDuration(obj[key]) : "0") : obj[key]; };
    var input = el("input", { type: type, value: show(), "aria-label": label, placeholder: opts.placeholder, class: opts.class,
      min: opts.min, max: opts.max, step: opts.step, onchange: function () {
        var v = input.value;
        var wrong = opts.duration && v.trim() && v.trim() !== "0" && !isLength(v);
        input.setCustomValidity(wrong ? LENGTH : "");
        if (wrong) return input.reportValidity(); // what was typed stays, and nothing changes
        if (opts.duration) v = v.trim() === "0" ? 0 : E.parseDuration(v, obj[key]);
        else if (type === "number") {
          v = parseFloat(v);
          v = isFinite(v) ? Math.min(+opts.max, Math.max(+opts.min, v)) : obj[key];
        } else if ((type === "time" || (type === "date" && !opts.optional) || opts.required) && !v.trim()) v = obj[key];
        obj[key] = v;
        input.value = show();
        if (opts.after) opts.after();
        inputsChanged(opts.rerender);
      } });
    return input;
  }
  function boundSelect(obj, key, pairs, label, rerender) {
    var s = options(el("select", { "aria-label": label, onchange: function () { obj[key] = s.value; inputsChanged(rerender); } }), pairs, obj[key]);
    return s;
  }
  function weekStartSelect() {
    var s = options(el("select", { "aria-label": "Week starts on", onchange: function () {
      state.rules.weekStart = +s.value; calStart = ""; changed(); renderPlanner();
    } }), DAY_NAMES.map(function (n, i) { return [String(i), n]; }), String(state.rules.weekStart));
    return s;
  }
  function dayPicker(obj) {
    return el("div", { class: "days", role: "group", "aria-label": "Weekdays (none selected means every day)" }, DAY_NAMES.map(function (nm, i) {
      var on = obj.days.indexOf(i) !== -1;
      return el("button", { class: "day-chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: function () {
        obj.days = on ? obj.days.filter(function (d) { return d !== i; }) : obj.days.concat(i).sort();
        inputsChanged(true);
      } }, nm);
    }));
  }
  function removeButton(list, obj, what) {
    return el("button", { class: "btn btn-sm btn-danger", "aria-label": "Remove " + what, onclick: function () {
      undoable(what + " removed", function () { list.splice(list.indexOf(obj), 1); inputsEdited(); });
    } }, icon("i-x"));
  }
  function fill(id, nodes) { var box = $(id); box.replaceChildren.apply(box, nodes); }

  /** A row that reads as a sentence and opens to be edited. */
  function foldRow(obj, title, when, what, badge) {
    var box = el("details", { class: "fold", open: !!openTasks[obj.id], ontoggle: function () { openTasks[obj.id] = box.open; } },
      el("summary", {}, el("strong", {}, title), badge && el("span", { class: "badge " + (badge === "Now" ? "badge-ok" : "badge-info") }, badge), el("span", {}, when), el("span", { class: "fold-what" }, what)),
      el("div", { class: "edit-row" }, [].slice.call(arguments, 5)));
    return box;
  }

  function renderPlanner() {
    if (hidden("planner") && hidden("data")) return;
    stale.planner = stale.data = false;
    renderIndex();
    var r = state.rules;
    var several = lib.list().length > 1;
    document.querySelectorAll(".shared-note").forEach(function (n) { n.hidden = !several; n.textContent = state.apart ? "These settings count for this plan only." : "These settings count for all your plans."; });
    fill("thisPlan", [
      field("Plan name", bound(r, "name", "text", "Plan name", { required: true, after: renderTitle })),
      field("Start date", bound(r, "startDate", "date", "Start date")),
      (several || state.apart) && el("label", { class: "check" }, el("input", { type: "checkbox", checked: !state.apart, onchange: function () { setApart(!state.apart); } }), "Same settings, events and finished sessions as my other plans")
    ].filter(Boolean));
    fill("planFields", [
      field("Break between sessions", bound(r, "breakMin", "text", "Break between sessions", { duration: true })),
      field("Shortest session", bound(r, "minChunk", "text", "Shortest session", { duration: true, after: function () { r.minChunk = Math.max(5, r.minChunk); } })),
      field("Longest session (0 = no limit)", bound(r, "maxChunk", "text", "Longest session", { duration: true })),
      field("Pace (1.25 = 25% faster than estimated)", bound(r, "speed", "number", "Pace", { min: 0.1, max: 5, step: 0.05 })),
      field("Length when none is given", bound(r, "defaultMin", "text", "Length when none is given", { duration: true, after: function () { r.defaultMin = Math.max(5, r.defaultMin); } })),
      field("Minutes per book page", bound(r, "minPerPage", "number", "Minutes per book page", { min: 0.1, max: 60, step: 0.1 })),
      field("Week starts on", weekStartSelect()),
      el("label", { class: "check" }, el("input", { type: "checkbox", checked: r.auto, onchange: function () { r.auto = !r.auto; inputsChanged(); } }), "Update the schedule as soon as something changes"),
      field("Order", boundSelect(r, "mode", [["sequential", "One task after another"], ["balanced", "Share time between categories"]], "Order"))
    ]);

    renderPrayers();
    renderDays();

    fill("blockEditor", !r.blocks.length ? [el("p", { class: "muted" }, "None. Your prayer times and routines are already kept free.")] : r.blocks.map(function (b) {
      return foldRow(b, b.name || "Busy", b.days.length ? b.days.map(function (d) { return DAY_NAMES[d]; }).join(", ") : "Every day", b.start + " for " + E.fmtDuration(b.dur), "",
        bound(b, "name", "text", "Name", { placeholder: "Name" }), bound(b, "start", "time", "Start"), el("span", {}, "for"),
        bound(b, "dur", "text", "Length", { duration: true, class: "w-dur" }), dayPicker(b), removeButton(r.blocks, b, "Busy time"));
    }));

    var done = {};
    state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.done && s.itemId) done[s.itemId] = (done[s.itemId] || 0) + s.credit; }); });
    renderStories(done);
    renderTasks(done);
    renderAdapt();
    renderCategories();
  }

  function setApart(apart) {
    undoable(apart ? "This plan now has its own settings" : "This plan now uses the settings of your other plans", function () {
      var from = !apart && common(state.planId);
      state.apart = apart;
      if (from) { F.adopt(from, state); inputsEdited(); }
      shareSoon();
    });
    renderPlanner();
  }

  // --- Hours: the usual week, special times of the year, and single days (see days.js) ---
  function span(from, to) {
    var year = todayISO().slice(0, 4), far = from.slice(0, 4) !== year && to.slice(0, 4) !== year;
    function say(iso, y) { return E.isoToDate(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: y ? "numeric" : undefined }); }
    return from === to ? say(from, far) : say(from, false) + " – " + say(to, far || from.slice(0, 4) !== to.slice(0, 4));
  }
  function hoursText(week) {
    return D.groups(week, state.rules.weekStart).map(function (g) { return D.spell(g.days, state.rules.weekStart) + " " + g.start + "–" + g.end; }).join(", ") || "Days off";
  }
  var apart = {}; // weekdays that were given a row of their own, per week that is being edited
  /** One row per group of weekdays with the same hours. Used for the usual week and for every period with its own hours. */
  function hoursEditor(week, key) {
    var first = state.rules.weekStart, own = apart[key] = apart[key] || {}, order = DAY_NAMES.map(function (_, i) { return (i + first) % 7; });
    var rows = D.groups(week, first, own).map(function (g) {
      var w = week[g.days[0]], name = D.spell(g.days, first);
      function every(k) { return function () { g.days.forEach(function (d) { week[d][k] = w[k]; }); }; }
      return el("div", { class: "edit-row hours-row" },
        el("div", { class: "days", role: "group", "aria-label": "Days with these hours" }, order.map(function (d) {
          var on = g.days.indexOf(d) !== -1;
          return el("button", { class: "day-chip" + (on ? " on" : ""), "aria-pressed": String(on), "aria-label": DAY_FULL[d], onclick: function () {
            delete own[d];
            if (on) week[d].on = false; else week[d] = Object.assign({}, w, { on: true });
            inputsChanged(true);
          } }, DAY_NAMES[d]);
        })),
        el("div", { class: "hours" }, bound(w, "start", "time", name + " from", { after: every("start"), rerender: true }), el("span", {}, "to"), bound(w, "end", "time", name + " to", { after: every("end"), rerender: true }),
          el("label", { class: "upto" }, el("span", {}, "plan up to"), bound(w, "budget", "text", name + " planned time", { duration: true, class: "w-dur", after: every("budget"), rerender: true }))));
    });
    var off = order.filter(function (d) { return !week[d].on; }), shared = order.filter(function (d) { return week[d].on && !own[d]; });
    var pick = options(el("select", { "aria-label": "Give one day its own hours", onchange: function () {
      var d = +pick.value;
      if (pick.value === "") return;
      own[d] = week[d].on = true;
      inputsChanged(true);
    } }), [["", "Other hours for one day…"]].concat(off.concat(shared).map(function (d) { return [String(d), DAY_FULL[d] + (week[d].on ? "" : " (off now)")]; })), "");
    return rows.concat(el("div", { class: "row hours-foot" }, el("span", { class: "muted" }, off.length ? "Off: " + D.spell(off, first) : "No days off"), pick));
  }

  function renderDays() {
    var r = state.rules, today = todayISO(), learned = A.rules(state), cells = [];
    fill("weekEditor", hoursEditor(r.week, "week"));
    var on = r.week.filter(function (w) { return w.on; });
    $("weekSummary").textContent = on.length ? "Free on " + on.length + (on.length === 1 ? " day" : " days") + " a week, with up to " + E.fmtDuration(on.reduce(function (a, w) { return a + w.budget; }, 0)) + " planned in total." : "No day is switched on, so nothing can be planned.";
    for (var c = 0; c < 14; c++) (function (iso, p) {
      cells.push(el("button", { class: "day-cell" + (p.on ? "" : " is-off") + (iso === today ? " is-today" : "") + (p.label ? " special" : ""), onclick: function () { openDay(iso); } },
        el("strong", {}, iso === today ? "Today" : prettyDate(iso)), el("span", {}, p.on ? E.fmtTime(p.start) + "–" + E.fmtTime(p.end) : "Off"),
        p.on && el("span", {}, "up to " + E.fmtDuration(p.budget)), p.label && el("em", {}, p.label)));
    })(E.addDays(today, c), E.dayPlan(E.addDays(today, c), learned));
    fill("daysPreview", cells);
    var list = r.periods.map(function (p) { return { p: p, d: D.dates(p, r, today) }; }).filter(function (x) { return x.d; });
    list.sort(function (a, b) { return (a.d.to < today) - (b.d.to < today) || (a.d.from < b.d.from ? -1 : 1); });
    fill("periodEditor", list.map(function (x) { return periodRow(x.p, x.d); }));
    fill("periodMissing", Object.keys(D.OCCASIONS).filter(function (k) { return !r.periods.some(function (p) { return p.kind === k; }); }).map(function (k) {
      return el("button", { class: "btn btn-sm", onclick: function () { addPeriod(k); } }, "Add " + D.OCCASIONS[k].name);
    }));
  }
  function addPeriod(kind) {
    var p = S.newPeriod(kind), r = state.rules, best = r.week.reduce(function (a, w) { return w.on && w.budget > a.budget ? w : a; }, { budget: 0 });
    if (kind === "leave" || kind === "event") {
      p.from = E.addDays(todayISO(), 1);
      p.to = kind === "leave" ? E.addDays(p.from, 6) : p.from;
      p.name = kind === "leave" ? p.name : "Event";
    }
    if (best.budget) p.week = DAY_NAMES.map(function () { return Object.assign({}, best); }); // as free as on the best day of the week
    r.periods.push(p);
    openTasks[p.id] = true;
    inputsChanged(true);
  }
  /** A special time of the year: a line that opens to be changed. */
  function periodRow(p, d) {
    var r = state.rules, today = todayISO(), known = !!D.OCCASIONS[p.kind], set = known && p.first[d.year];
    var fields = known ? [
      field(p.kind === "ramadan" ? "First day of Ramadan" : p.kind === "fitr" ? "First day of the Eid" : "Day of Arafah", occasionStart(p, d)),
      p.kind !== "ramadan" && field("Days", bound(p, "days", "number", p.name + " days", { min: 1, max: 15, step: 1, after: function () { p.days = Math.round(p.days); }, rerender: true }))
    ] : [
      field("Name", bound(p, "name", "text", "Name", { required: true, rerender: true })),
      field("From", bound(p, "from", "date", "From", { after: function () { if (p.to < p.from) p.to = p.from; }, rerender: true })),
      field("To", bound(p, "to", "date", "To", { after: function () { if (p.to < p.from) p.from = p.to; }, rerender: true }))
    ];
    fields.push(field("On these days", boundSelect(p, "hours", [["off", "Nothing is planned"], ["usual", "Plan as in a usual week"], ["own", "Plan with other hours"]], p.name + " hours", true)));
    var box = el("details", { class: "fold period " + p.kind, open: !!openTasks[p.id], ontoggle: function () { openTasks[p.id] = box.open; } },
      el("summary", {}, el("strong", {}, p.name), d.to < today ? el("span", { class: "badge badge-info" }, "Over") : d.from <= today && el("span", { class: "badge badge-ok" }, "Now"),
        el("span", {}, span(d.from, d.to) + (known && !set ? ", expected" : "")),
        el("span", { class: "fold-what" }, p.hours === "off" ? "Days off" : p.hours === "usual" ? "Usual hours" : hoursText(p.week))),
      el("div", { class: "fold-body" },
        el("div", { class: "grid" }, fields),
        known && el("p", { class: "muted" }, "Worked out from the Islamic calendar for every year. If the sighting of the moon gives another day, change the first day here."),
        p.kind === "ramadan" && ramadanExtras(),
        p.hours === "own" && hoursEditor(p.week, p.id),
        el("div", { class: "row" }, el("button", { class: "btn btn-sm btn-danger", onclick: function () {
          undoable(p.name + " removed", function () { r.periods.splice(r.periods.indexOf(p), 1); inputsEdited(); });
        } }, "Remove"))));
    return box;
  }
  function occasionStart(p, d) {
    var usual = D.dates(Object.assign({}, p, { first: {} }), { periods: [] }, d.from.slice(0, 8) + "01") || d;
    var input = el("input", { type: "date", value: d.from, "aria-label": p.name + " first day", onchange: function () {
      var off = input.value ? Math.abs(E.isoToDate(input.value) - E.isoToDate(usual.from)) / 864e5 : 99;
      if (off > 3) { input.value = d.from; return toast("The sighting changes the date by a day or two at most"); }
      if (input.value === usual.from) delete p.first[d.year]; else p.first[d.year] = input.value;
      inputsChanged(true);
    } });
    return input;
  }
  function ramadanExtras() {
    var more = state.rules.prayer.ramadan;
    function one(key, label) { return field(label, bound(more, key, "text", label, { duration: true, after: function () { more[key] = Math.min(240, more[key]); } })); }
    return el("div", {}, el("h3", {}, "Kept free in Ramadan, besides the prayers"),
      el("div", { class: "grid" }, one("fajr", "Suhoor, before Fajr"), one("maghrib", "Iftar, after Maghrib"), one("isha", "Taraweeh, after Isha")));
  }

  // One day: other hours, or none
  var dayEdit = "";
  function openDay(iso) {
    var p = E.dayPlan(iso, A.rules(state)), changed = !!state.rules.days[iso];
    dayEdit = iso;
    $("dayHeading").textContent = E.isoToDate(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    $("dayNote").textContent = changed ? "Changed for this day only." : p.label ? p.label + ". Changes here are for this day only." : "Changes here are for this day only.";
    $("dayStart").value = E.fmtTime(p.start);
    $("dayEnd").value = E.fmtTime(p.end);
    $("dayBudget").value = E.fmtDuration(p.budget);
    $("dayUsual").hidden = !changed;
    $("dayOff").hidden = !p.on;
    show("dayDialog");
  }
  $("dayForm").addEventListener("submit", function (e) {
    var action = e.submitter && e.submitter.value, iso = dayEdit;
    if (action === "cancel") return;
    if (action === "off") return takeDayOff(iso);
    if (action === "usual") return usualDay(iso);
    undoable("Hours changed for " + prettyDate(iso), function () {
      state.rules.days[iso] = { on: true, start: $("dayStart").value, end: $("dayEnd").value, budget: Math.min(1440, E.parseDuration($("dayBudget").value, 60)), extra: false };
      replan();
    });
  });

  function renderPrayers() {
    var set = state.rules.prayer, today = todayISO(), known = P.PLACES.some(function (x) { return x[0] === set.place; });
    function moved(place, lat, lng, method) {
      set.place = place; set.lat = lat; set.lng = lng;
      if (method) set.method = method;
      inputsChanged(true);
    }
    var custom = function () { set.place = "My location"; };
    var city = options(el("select", { "aria-label": "City", onchange: function () {
      var x = P.PLACES.find(function (p) { return p[0] === city.value; });
      if (x) moved(x[0], x[1], x[2], x[3]);
    } }), (known ? [] : [["", set.place]]).concat(P.PLACES.map(function (x) { return [x[0], x[0]]; })), known ? set.place : "");
    fill("prayerPlace", [
      field("City", city),
      field("Latitude", bound(set, "lat", "number", "Latitude", { min: -65, max: 65, step: "any", after: custom, rerender: true })),
      field("Longitude", bound(set, "lng", "number", "Longitude", { min: -180, max: 180, step: "any", after: custom, rerender: true })),
      field("Calculation method", boundSelect(set, "method", Object.keys(P.METHODS).map(function (k) { return [k, P.METHODS[k].label]; }), "Calculation method", true)),
      field("Asr", boundSelect(set, "asr", [["standard", "Standard (Shafi'i, Maliki, Hanbali)"], ["hanafi", "Hanafi"]], "Asr", true)),
      navigator.geolocation && el("button", { class: "btn", onclick: function () {
        navigator.geolocation.getCurrentPosition(function (pos) {
          // Two decimals are about 1 km: enough for the times, and no exact address in synced plans.
          moved("My location", Math.round(pos.coords.latitude * 100) / 100, Math.round(pos.coords.longitude * 100) / 100);
        }, function () { toast("Your location is not available. Choose a city or enter coordinates"); });
      } }, "Use my location")
    ].filter(Boolean));

    fill("prayerEditor", P.NAMES.map(function (n) {
      var key = n[0], x = set.times[key], date = today, now;
      function find() { return P.forDate(date, Object.assign({}, set, { on: true })).find(function (p) { return p.key === key; }); }
      while (!(now = find())) date = E.addDays(date, 1); // Dhuhr and Jumu'ah are never on the same day
      var input = el("input", { type: "time", value: E.fmtTime(now.at), "aria-label": n[1] + " time", onchange: function () {
        var shift = input.value ? E.toMin(input.value) - (now.at - x.shift) : NaN;
        if (shift > 720) shift -= 1440;
        if (shift < -720) shift += 1440;
        if (!(Math.abs(shift) <= 120)) { input.value = E.fmtTime(now.at); return toast("That is more than 2 hours from the calculated time. Check the city and method first"); }
        x.shift = shift;
        inputsChanged(true);
      } });
      return el("div", { class: "edit-row prayer-row" }, el("strong", {}, n[1]),
        el("div", { class: "hours" }, input, el("span", {}, date === today ? "today" : prettyDate(date))),
        el("div", { class: "hours" }, el("span", {}, "free"), bound(x, "before", "text", n[1] + " minutes before", { duration: true, class: "w-dur", after: function () { x.before = Math.min(120, x.before); } }),
          el("span", {}, "before and"), bound(x, "dur", "text", n[1] + " length", { duration: true, class: "w-dur", after: function () { x.dur = Math.min(240, Math.max(5, x.dur)); } }), el("span", {}, "after")),
        x.shift !== 0 && el("button", { class: "btn btn-sm", onclick: function () { x.shift = 0; inputsChanged(true); } }, "Undo correction (" + (x.shift > 0 ? "+" : "−") + Math.abs(x.shift) + " min)"));
    }));
  }

  function renderTasks(done) {
    var filter = $("taskFilter").value.trim().toLowerCase();
    var loose = state.queue.filter(function (q) { return !q.storyId; });
    $("taskFilter").hidden = loose.length < 8 && !filter;
    var rows = loose.filter(function (q) { return !filter || [q.title, q.track, q.note].join(" ").toLowerCase().indexOf(filter) !== -1; })
      .map(function (q) { return taskRow(q, loose, done); });
    if (!rows.length) rows.push(el("p", { class: "muted" }, filter ? "No tasks match." : "No single tasks yet."));
    fill("queueEditor", rows);
  }

  /** One editable task. `siblings` is the list it is shown in: all single tasks, or the steps of one story. */
  function taskRow(item, siblings, done) {
    var i = siblings.indexOf(item), last = siblings.length - 1;
    function moveTo(j) {
      return function () {
        state.queue.splice(state.queue.indexOf(item), 1);
        state.queue.splice(state.queue.indexOf(siblings[j]) + (j > i ? 1 : 0), 0, item);
        inputsChanged(true);
      };
    }
    var cat = null;
    if (!item.storyId) {
      cat = bound(item, "track", "text", "Category", { required: true, after: renderCategories });
      cat.setAttribute("list", "trackList");
    }
    var more = el("details", { class: "task-more", open: !!openTasks[item.id], ontoggle: function () { openTasks[item.id] = more.open; } },
      el("summary", {}, ["More", item.priority !== "normal" && item.priority + " priority", item.due && "due " + prettyDate(item.due), item.from && "from " + prettyDate(item.from)].filter(Boolean).join(", ")));
    lazy(more, function () {
      return el("div", {}, el("div", { class: "grid" },
        field("Priority", boundSelect(item, "priority", PRIORITIES, "Priority")),
        field("Due", bound(item, "due", "date", "Due date", { optional: true, after: renderPlanner })),
        item.due && el("label", { class: "check" }, el("input", { type: "checkbox", checked: item.firm, onchange: function () { item.firm = !item.firm; changed(); } }), "Real deadline. Never move it"),
        field("Not before", bound(item, "from", "date", "Not before", { optional: true })),
        field("Type", boundSelect(item, "kind", Object.keys(I.KINDS).map(function (k) { return [k, I.KINDS[k].label]; }), "Type")),
        field("Link", bound(item, "link", "url", "Link", { placeholder: "https://", after: function () { if (item.link && !/^https?:\/\//i.test(item.link)) item.link = "https://" + item.link; } })),
        field("Note", bound(item, "note", "text", "Note"))),
      el("div", { class: "row" },
        !item.storyId && el("button", { class: "btn btn-sm", onclick: function () { openStory(null, item); } }, "Split into steps"),
        el("button", { class: "btn btn-sm", disabled: i === 0, onclick: moveTo(0) }, "Move to top"),
        el("button", { class: "btn btn-sm", disabled: i === last, onclick: moveTo(last) }, "Move to bottom"),
        item.storyId && el("button", { class: "btn btn-sm", onclick: function () {
          item.storyId = "";
          inputsChanged(true);
        } }, "Take out of goal")));
    });
    return el("div", { class: "edit-row task-row" },
      el("div", { class: "order" },
        el("button", { class: "btn btn-sm", disabled: i === 0, "aria-label": "Move up", onclick: moveTo(i - 1) }, icon("i-up")),
        el("button", { class: "btn btn-sm", disabled: i === last, "aria-label": "Move down", onclick: moveTo(i + 1) }, icon("i-down"))),
      bound(item, "title", "text", "Task", { required: true, class: "grow" }), cat,
      bound(item, "min1x", "text", "Estimate", { duration: true, class: "w-dur", after: function () { item.min1x = Math.max(5, item.min1x); } }),
      el("span", { class: "muted w-pct" }, Math.min(100, Math.round((done[item.id] || 0) / item.min1x * 100)) + "%"),
      removeButton(state.queue, item, item.storyId ? "Step" : "Task"), more);
  }

  /**
   * Lets a row of a list be dragged by its handle, also with a finger. The others make room while it moves; the list itself changes
   * only at the end, through done(from, to): on a phone, a row that is taken out of the page stops hearing the finger.
   */
  function sortable(row, handle, done) {
    handle.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      e.preventDefault();
      var rows = Array.from(row.parentNode.children), from = rows.indexOf(row), to = from, box = row.closest("dialog"), y0 = e.clientY, y = y0, top0 = box.scrollTop, high = row.offsetHeight;
      var mids = rows.map(function (r) { return r.offsetTop + r.offsetHeight / 2; });
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
      row.classList.add("dragging");
      function draw() {
        var by = y - y0 + box.scrollTop - top0;
        to = mids.filter(function (m, i) { return i !== from && m < mids[from] + by; }).length;
        rows.forEach(function (r, i) {
          r.style.transform = "translateY(" + (i === from ? by : i > from && i <= to ? -high : i < from && i >= to ? high : 0) + "px)";
        });
      }
      var roll = setInterval(function () { // near the edge of the window, the list moves along
        var b = box.getBoundingClientRect(), step = y < b.top + 50 ? -9 : y > b.bottom - 50 ? 9 : 0, was = box.scrollTop;
        box.scrollTop += step;
        if (box.scrollTop !== was) draw();
      }, 16);
      function move(ev) { if (ev.pointerId === e.pointerId) { y = ev.clientY; draw(); } }
      function end(ev) {
        if (ev.pointerId !== e.pointerId) return;
        clearInterval(roll);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        row.classList.remove("dragging");
        rows.forEach(function (r) { r.style.transform = ""; });
        if (ev.type === "pointerup" && to !== from) done(from, to);
      }
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    });
  }

  // --- Another order of the stories: tried on a copy, shown, and only then saved (order.js) ---
  var wanted = null, orderRun = 0; // { ids, paused: { id: bool }, firm: { id: bool }, place: { id: where it stood }, changed }
  function openOrder() {
    startOrder();
    show("orderDialog");
    renderOrder();
  }
  function startOrder() {
    wanted = { ids: O.list(state).order.map(function (x) { return x.id; }), paused: {}, firm: {}, place: {}, changed: false };
    if ($("orderDialog").open) renderOrder();
  }
  function reorder(fn, focus) {
    fn();
    wanted.changed = true;
    renderOrder(focus);
  }
  function moveStory(from, to) { wanted.ids.splice(to, 0, wanted.ids.splice(from, 1)[0]); }
  function swapStories() {
    var a = wanted.ids.indexOf($("swapA").value), b = wanted.ids.indexOf($("swapB").value);
    if (a === -1 || b === -1 || a === b) return toast("Pick two different goals");
    reorder(function () { var x = wanted.ids[a]; wanted.ids[a] = wanted.ids[b]; wanted.ids[b] = x; });
  }
  function shortDate(iso) { return iso ? E.isoToDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; }
  /** Draws the wished order at once, and what it leads to a moment later: that takes a while on a slow phone. */
  function renderOrder(focus) {
    var run = ++orderRun;
    drawOrder(null, focus);
    $("orderSave").disabled = true;
    fill("orderResult", [el("p", { class: "muted" }, "Working it out…")]);
    setTimeout(function () {
      if (run !== orderRun || !$("orderDialog").open) return;
      var out = O.arrange(state, wanted, clock());
      drawOrder(out, focus);
      fill("orderResult", orderResult(out).map(function (t) { return el("p", { class: t.warn ? "late" : "" }, t.text); }));
      $("orderSave").disabled = !wanted.changed;
    }, 30);
  }
  function drawOrder(out, focus) {
    var rows = {}, now = O.list(state), after = out ? out.rows : now;
    [now, after].forEach(function (l) { l.order.concat(l.paused, l.dated).forEach(function (x) { rows[x.id] = x; }); });
    var aside = state.stories.filter(function (s) { return rows[s.id] && (s.id in wanted.paused ? wanted.paused[s.id] : s.paused); });
    function line(id, i) {
      var x = rows[id], firm = id in wanted.firm ? wanted.firm[id] : x.firm, last = wanted.ids.length - 1;
      var handle = el("button", { class: "grip", "aria-label": "Drag " + x.title, tabindex: "-1" }, icon("i-grip"));
      function arrow(name, to, label) { return el("button", { class: "btn btn-sm", "data-move": name + id, disabled: to < 0 || to > last, "aria-label": label + " " + x.title, onclick: function () { reorder(function () { moveStory(i, to); }, name + id); } }, icon(name)); }
      var row = el("div", { class: "order-row c" + x.color }, handle,
        el("div", { class: "order-main" }, el("strong", {}, x.title),
          el("div", { class: "muted" }, el("span", {}, E.fmtDuration(x.mins)), out && x.start && el("span", {}, shortDate(x.start) + " to " + shortDate(x.finish)),
            x.due && el("span", { class: out && x.finish > x.due ? "late" : "" }, "due " + shortDate(x.due) + (out && x.was && x.was.due && x.was.due !== x.due ? ", was " + shortDate(x.was.due) : "")), x.from && el("span", {}, "not before " + shortDate(x.from))),
          el("div", { class: "order-more" }, el("button", { class: "link", onclick: function () { reorder(function () { wanted.paused[id] = true; wanted.place[id] = i; wanted.ids.splice(i, 1); }); } }, "Set aside"),
            x.due && el("label", { class: "check" }, el("input", { type: "checkbox", checked: firm, onchange: function () { reorder(function () { wanted.firm[id] = !firm; }); } }), "Real deadline"))),
        el("div", { class: "order" }, arrow("i-up", i - 1, "Move up"), arrow("i-down", i + 1, "Move down")));
      sortable(row, handle, function (from, to) { reorder(function () { moveStory(from, to); }); });
      return row;
    }
    var box = $("orderDialog"), top = box.scrollTop;
    fill("orderList", [el("div", { class: "order-rows" }, wanted.ids.map(line)),
      aside.length > 0 && el("div", { class: "order-aside" }, el("h3", {}, "Set aside"), aside.map(function (s) {
        return el("div", { class: "row" }, el("span", { class: "grow" }, s.title + ", " + E.fmtDuration(rows[s.id].mins) + " left"), el("button", { class: "btn btn-sm", "aria-label": "Bring back " + s.title, onclick: function () {
          reorder(function () { wanted.paused[s.id] = false; wanted.ids.splice(s.id in wanted.place ? wanted.place[s.id] : wanted.ids.length, 0, s.id); });
        } }, "Bring back"));
      })),
      after.dated.length > 0 && el("p", { class: "muted" }, after.dated.map(function (x) { return x.title; }).join(", ") + (after.dated.length === 1 ? " has its own dates and stays." : " have their own dates and stay."))].filter(Boolean));
    box.scrollTop = top;
    [["swapA", 0], ["swapB", 1]].forEach(function (s) {
      var was = $(s[0]).value;
      options($(s[0]), wanted.ids.map(function (id) { return [id, rows[id].title]; }), wanted.ids.indexOf(was) !== -1 ? was : wanted.ids[s[1]]);
    });
    $("orderSwap").hidden = wanted.ids.length < 2;
    var again = focus && document.querySelector('[data-move="' + CSS.escape(focus) + '"]');
    if (again) (again.disabled ? again.parentNode.querySelector("button:not(:disabled)") || again : again).focus();
  }
  /** What the wished order leads to, in sentences: [{ text, warn }]. */
  function orderResult(out) {
    var say = [], days = out.end && out.wasEnd ? dayDiff(out.wasEnd, out.end) : 0, n = out.moved.length, placed = placedByUser().length;
    if (!wanted.changed) return [{ text: "This is the order now." + (out.end ? " The last session is on " + prettyDate(out.end) + "." : "") }];
    if (out.end) say.push({ text: "The last session is on " + prettyDate(out.end) + (days ? ", " + Math.abs(days) + (Math.abs(days) === 1 ? " day " : " days ") + (days > 0 ? "later" : "earlier") + " than now." : ", as now.") });
    if (n) say.push({ text: (n === 1 ? "1 due date moves" : n + " due dates move") + " with the work." });
    out.late.forEach(function (x) { say.push({ warn: true, text: "“" + x.title + "” would finish on " + prettyDate(x.finish) + ", after its due date " + prettyDate(x.due) + "." }); });
    out.stuck.forEach(function (t) { say.push({ warn: true, text: "“" + t + "” cannot go ahead: a real deadline that is earlier comes first." }); });
    if (state.rules.mode === "balanced") say.push({ text: "Your plan shares time between categories, so the order counts within each category." });
    if (placed) say.push({ text: (placed === 1 ? "1 session you placed yourself stays" : placed + " sessions you placed yourself stay") + " where you put " + (placed === 1 ? "it." : "them.") });
    return say;
  }
  function saveOrder() {
    var out = O.arrange(state, wanted, clock()); // once more: another device may have changed something since
    $("orderDialog").close();
    undoable("Saved" + (out.end ? ". The last session is on " + prettyDate(out.end) : ""), function () { O.apply(state, out); replan(); }, "changing the order", { sure: true });
    renderPlanner();
  }

  // --- Stories ---
  function renderStories(done) {
    $("orderBtn").hidden = state.stories.length < 2;
    fill("storyEditor", state.stories.length ? state.stories.map(function (story) {
      var p = S.storyProgress(state, story.id), pct = p.mins ? Math.round(p.minsDone / p.mins * 100) : 0;
      var steps = state.queue.filter(function (q) { return q.storyId === story.id; });
      var bar = el("div", {});
      bar.style.width = pct + "%";
      var add = el("input", { type: "text", class: "grow", "aria-label": "Add a step to " + story.title, placeholder: "Add a step, e.g. Test everything 3h" });
      var box = el("details", { class: "story c" + story.color, open: !!openStories[story.id], ontoggle: function () { openStories[story.id] = box.open; } },
        el("summary", {},
          el("div", { class: "story-head" }, el("strong", {}, story.title),
            el("span", { class: "muted" }, [p.stepsDone + " of " + p.steps + " steps", story.paused && "set aside", p.mins > p.minsDone && E.fmtDuration(p.mins - p.minsDone) + " left", p.finish ? "finishes " + prettyDate(p.finish) + (story.due ? ", due " + prettyDate(story.due) : "") : story.due && "due " + prettyDate(story.due)].filter(Boolean).map(function (t) { return el("span", {}, t); }))),
          el("div", { class: "bar" }, bar)));
      box.dataset.story = story.id;
      return lazy(box, function () {
        return el("div", { class: "story-body" },
          story.note && el("p", { class: "story-note" }, story.note),
          steps.map(function (q) { return taskRow(q, steps, done); }),
          el("form", { class: "row", onsubmit: function (e) {
            e.preventDefault();
            var made = parseSteps(add.value, story);
            if (!made.length) return toast("Give the step a name");
            undoable("Step added", function () { state.queue = state.queue.concat(made); inputsEdited(); });
            renderPlanner();
            var again = $("storyEditor").querySelector("[data-story='" + CSS.escape(story.id) + "'] form input");
            if (again) again.focus();
          } }, add, el("button", { class: "btn btn-sm" }, "Add step")),
          el("div", { class: "row" },
            swatches("Colour of " + story.title, story.color, function (i) { story.color = i; changed(); }),
            el("button", { class: "btn btn-sm", onclick: function () { openStory(story); } }, "Edit goal"),
            el("button", { class: "btn btn-sm", onclick: function () {
              undoable(story.paused ? "“" + story.title + "” is back in the plan" : "“" + story.title + "” is set aside. Its steps and finished work are kept", function () { story.paused = !story.paused; inputsEdited(); }, (story.paused ? "bringing back “" : "setting aside “") + story.title + "”");
              renderPlanner();
            } }, story.paused ? "Bring back" : "Set aside"),
            el("button", { class: "btn btn-sm btn-danger", onclick: function () {
              undoable("Goal and its steps deleted", function () {
                state.stories.splice(state.stories.indexOf(story), 1);
                state.queue = state.queue.filter(function (q) { return q.storyId !== story.id; });
                inputsEdited();
              }, "deleting “" + story.title + "”");
            } }, "Delete goal")));
      });
    }) : [el("p", { class: "muted" }, "No goals yet.")]);
  }

  /** One step per line, as in quick add. A "Heading:" line becomes a prefix of the steps below it. */
  function parseSteps(text, story) {
    var none = "\u0000";
    return I.textToTasks(text, state.rules, todayISO(), none).map(function (t) {
      if (t.track !== none) t.title = t.track + " / " + t.title;
      delete t.guessed;
      t.track = story.track;
      t.storyId = story.id;
      return t;
    });
  }

  var storyEdit = null; // { story, task }: story being edited, or the task being split
  function openStory(story, task) {
    storyEdit = { story: story, task: task };
    var from = story || task || {};
    $("storyHeading").textContent = story ? "Edit goal" : task ? "Split into steps" : "New goal";
    $("stepsLabel").textContent = (story ? "Add more steps" : "Steps") + ", one per line with their length";
    $("storyTitle").value = from.title || "";
    $("storyTrack").value = from.track || "";
    $("storyPriority").value = from.priority || "normal";
    $("storyFrom").value = from.from || "";
    $("storyDue").value = from.due || "";
    $("storyFirm").checked = !!from.firm;
    $("storyNote").value = from.note || "";
    $("storySteps").value = "";
    $("splitTotal").value = task ? E.fmtDuration(taskLeft(task)) : "";
    stepsTotal();
    show("storyDialog");
  }
  function taskDone(task) {
    return state.schedule.reduce(function (a, d) {
      return d.slots.reduce(function (b, s) { return b + (s.done && s.itemId === task.id ? s.credit : 0); }, a);
    }, 0);
  }
  function taskLeft(task) { return Math.max(5, task.min1x - taskDone(task)); }
  function stepsTotal() {
    var made = parseSteps($("storySteps").value, { id: "", track: "" });
    $("stepsTotal").textContent = made.length ? made.length + (made.length === 1 ? " step, " : " steps, ") + E.fmtDuration(made.reduce(function (a, t) { return a + t.min1x; }, 0)) + " in total" : "";
  }
  function splitStory() {
    var total = E.parseDuration($("splitTotal").value, 0);
    if (!total) return toast("Enter the total length, for example 40h");
    $("storySteps").value = S.splitEvenly(total, +$("splitParts").value).join("\n");
    stepsTotal();
  }
  options($("storyPriority"), PRIORITIES, "normal");
  $("storySteps").addEventListener("input", stepsTotal);
  $("storyForm").addEventListener("submit", function (e) {
    if (e.submitter && e.submitter.value === "cancel") return;
    var values = {
      title: $("storyTitle").value.trim() || "Untitled", track: $("storyTrack").value.trim() || "General", note: $("storyNote").value.trim(),
      priority: $("storyPriority").value, from: $("storyFrom").value, due: $("storyDue").value, firm: $("storyFirm").checked && !!$("storyDue").value
    };
    var id = storyEdit.story ? storyEdit.story.id : S.uid("y"), taskId = storyEdit.task && storyEdit.task.id;
    var steps = parseSteps($("storySteps").value, { id: id, track: values.track });
    if (taskId && !steps.length) { e.preventDefault(); return toast("Add at least one step"); }
    undoable("Goal saved", function () {
      var story = state.stories.find(function (s) { return s.id === id; });
      if (!story) state.stories.push(story = { id: id, color: state.stories.length % (COLORS - 1), paused: false });
      Object.assign(story, values);
      state.queue.forEach(function (q) { if (q.storyId === id) q.track = values.track; });
      var at = state.queue.length, task = taskId && state.queue.find(function (q) { return q.id === taskId; });
      if (task) {
        at = state.queue.indexOf(task);
        var spent = taskDone(task);
        if (spent > 0) { // keep finished work as the first step
          Object.assign(task, { title: task.title + " (done so far)", min1x: Math.max(5, Math.round(spent)), storyId: id, track: values.track });
          at++;
        } else state.queue.splice(at, 1);
      }
      state.queue.splice.apply(state.queue, [at, 0].concat(steps));
      openStories[id] = true;
      replan();
    });
  });

  $("categoryForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("categoryName").value.trim(), names = trackNames();
    if (!name) return;
    if (names.indexOf(name) !== -1) return toast("That category already exists");
    undoable("Category added", function () { state.rules.categories.push({ name: name, color: names.length % COLORS }); });
    $("categoryName").value = "";
    renderPlanner();
  });

  /** The names that fields for categories and stories suggest, also in dialogs. */
  function renderLists() {
    fill("trackList", trackNames().map(function (t) { return el("option", { value: t }); }));
    fill("storyList", state.stories.map(function (s) { return el("option", { value: s.title }); }));
  }
  function renderCategories() {
    var names = trackNames();
    renderLists();
    fill("categoryEditor", names.length ? names.map(function (name) {
      var mine = state.queue.filter(function (q) { return q.track === name; });
      var input = el("input", { type: "text", value: name, "aria-label": "Category name", onchange: function () {
        var to = input.value.trim();
        if (!to || to === name) { input.value = name; return; }
        undoable("Category renamed", function () {
          state.queue.concat(state.stories, state.rules.routines).forEach(function (q) { if (q.track === name) q.track = to; });
          state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.track === name) s.track = to; }); });
          state.rules.categories = state.rules.categories.filter(function (c) { return c.name !== to; });
          state.rules.categories.forEach(function (c) { if (c.name === name) c.name = to; });
        });
        renderPlanner();
      } });
      return el("div", { class: "edit-row" }, input, swatches("Colour of " + name, +color(name, names).slice(1), function (i) {
        state.rules.categories = state.rules.categories.filter(function (c) { return c.name !== name; }).concat({ name: name, color: i });
        changed();
      }),
        el("span", {}, mine.length + (mine.length === 1 ? " task, " : " tasks, ") + E.fmtDuration(mine.reduce(function (a, q) { return a + q.min1x; }, 0))),
        el("button", { class: "btn btn-sm btn-danger", title: "Deletes the category with its tasks and goals. Finished sessions and routines stay.", onclick: function () {
          undoable("Deleted " + name + (mine.length ? " and its tasks" : ""), function () {
            state.queue = state.queue.filter(function (q) { return q.track !== name; });
            state.stories = state.stories.filter(function (s) { return s.track !== name; });
            state.rules.routines.forEach(function (r) { if (r.track === name) r.track = "General"; });
            state.rules.categories = state.rules.categories.filter(function (c) { return c.name !== name; });
            inputsEdited();
          });
        } }, "Delete"));
    }) : [el("p", { class: "muted" }, "No categories yet.")]);
  }
  function swatches(label, current, pick) {
    var list = [];
    for (var i = 0; i < COLORS; i++) (function (i) {
      list.push(el("button", { type: "button", class: "swatch c" + i + (i === current ? " on" : ""), "aria-label": "Colour " + (i + 1), "aria-pressed": String(i === current), onclick: function () { pick(i); } }));
    })(i);
    return el("div", { class: "swatches", role: "group", "aria-label": label }, list);
  }

  // --- Importing many tasks, with a preview ---
  var pending = null; // { files } or { tasks }
  function status(msg) { $("importStatus").textContent = msg; }
  function importFiles(entries) {
    var csv = entries.length === 1 && /\.(csv|tsv)$/i.test(entries[0].path);
    if (csv) return entries[0].file.text().then(previewText);
    status("Reading files…");
    return I.measure(entries, state.rules, function (n, all) { status("Read " + n + " of " + all); }).then(function (files) {
      status("");
      if (!files.length) return toast("No videos, audio, books or documents found there");
      preview({ files: files });
    }).catch(function (err) { status(""); toast("Could not read the files: " + err.message); });
  }
  function previewText(text) {
    var tasks = I.textToTasks(text, state.rules, todayISO());
    if (!tasks.length) return toast("Nothing to add. Put one task on each line");
    preview({ tasks: tasks });
  }
  function preview(source) {
    pending = source;
    $("groupField").hidden = !source.files;
    $("importTrack").value = $("importStory").value = "";
    renderPreview();
    show("importDialog");
  }
  function renderPreview() {
    var have = {};
    state.queue.forEach(function (q) { have[q.track + "\n" + q.title] = true; });
    if (pending.files) pending.tasks = I.filesToTasks(pending.files, $("importGroup").value, state.rules);
    var guessed = 0, dupes = 0;
    pending.tasks.forEach(function (t) {
      if (t.guessed) guessed++;
      t.skip = !!have[t.track + "\n" + t.title];
      if (t.skip) dupes++;
    });
    $("importNote").textContent = [
      guessed && guessed + " with an unknown length (highlighted) use " + E.fmtDuration(state.rules.defaultMin) + ". Correct them here or later.",
      dupes && dupes + " already in your plan, so not selected."].filter(Boolean).join(" ");
    fill("importRows", pending.tasks.map(function (t) {
      var title = el("input", { type: "text", value: t.title, "aria-label": "Task", onchange: function () { t.title = title.value.trim() || t.title; title.value = t.title; } });
      var track = el("input", { type: "text", class: "imp-track", value: t.track, "aria-label": "Category", onchange: function () { t.track = track.value.trim() || t.track; track.value = t.track; } });
      var len = el("input", { type: "text", class: t.guessed && "guessed", value: E.fmtDuration(t.min1x), "aria-label": "Length", onchange: function () {
        t.min1x = E.parseDuration(len.value, t.min1x); len.value = E.fmtDuration(t.min1x); len.classList.remove("guessed"); previewTotal();
      } });
      return el("div", { class: "import-row" },
        el("input", { type: "checkbox", checked: !t.skip, "aria-label": "Include " + t.title, onchange: function () { t.skip = !t.skip; previewTotal(); } }), title, track, len);
    }));
    previewTotal();
  }
  function chosen() { return pending.tasks.filter(function (t) { return !t.skip; }); }
  function previewTotal() {
    var list = chosen();
    $("importHeading").textContent = "Check before adding (" + E.fmtDuration(list.reduce(function (a, t) { return a + t.min1x; }, 0)) + ")";
    $("importAdd").textContent = "Add " + list.length + (list.length === 1 ? " task" : " tasks");
    $("importAdd").disabled = !list.length;
  }
  $("importGroup").addEventListener("change", renderPreview);
  $("importForm").addEventListener("submit", function (e) {
    if (e.submitter && e.submitter.value === "cancel") return;
    var list = chosen(), track = $("importTrack").value.trim(), storyName = $("importStory").value.trim();
    undoable("Added " + list.length + (list.length === 1 ? " task" : " tasks"), function () {
      var story = storyName && state.stories.find(function (s) { return s.title === storyName; });
      if (storyName && !story) {
        story = { id: S.uid("y"), title: storyName, track: track || list[0].track, note: "", priority: "normal", from: "", due: "", firm: false, paused: false, color: state.stories.length % (COLORS - 1) };
        state.stories.push(story);
      }
      list.forEach(function (t) { state.queue.push(S.newTask({ storyId: story ? story.id : "", track: story ? story.track : track || t.track, title: t.title, kind: t.kind, min1x: t.min1x, note: t.note, link: t.link, priority: t.priority, due: t.due, from: t.from })); });
      replan();
    }, "adding " + list.length + (list.length === 1 ? " task" : " tasks"));
    $("importText").value = "";
  });
  ["folderInput", "filesInput"].forEach(function (id) {
    $(id).addEventListener("change", function () {
      var entries = Array.from(this.files).map(function (f) { return { file: f, path: f.webkitRelativePath || f.name }; });
      this.value = "";
      if (entries.length) importFiles(entries);
    });
  });
  document.addEventListener("dragover", function (e) {
    if (Array.from(e.dataTransfer.types).indexOf("Files") === -1) return;
    e.preventDefault(); // otherwise a missed drop would navigate away from the app
    $("importCard").classList.add("drop");
  });
  document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) $("importCard").classList.remove("drop"); });
  document.addEventListener("drop", function (e) {
    if (Array.from(e.dataTransfer.types).indexOf("Files") === -1) return;
    e.preventDefault();
    $("importCard").classList.remove("drop");
    I.fromDrop(e.dataTransfer).then(importFiles);
  });

  function renderTitle() {
    document.title = $("screenTitle").textContent + " - " + state.rules.name;
    $("planButton").textContent = state.rules.name;
  }

  // --- Plan files (see autosave.js) ---
  function allPlans() {
    return lib.list().map(function (p) {
      try { return p.id === state.planId ? state : readPlan(p.id); } catch (e) { return null; }
    }).filter(Boolean);
  }
  function showFiles(s) {
    var before = filesState.state;
    filesState = s;
    $("filesChoose").textContent = s.state === "off" ? "Choose folder" : "Change folder";
    $("filesResume").hidden = s.state !== "paused" && s.state !== "error";
    $("filesStop").hidden = s.state === "off";
    $("filesStatus").textContent = s.state === "on" ? "Saving to “" + s.folder + "”" + (s.savedAt ? ", last updated " + s.savedAt.toLocaleTimeString() : "")
      : s.state === "off" ? "Not saving to files." : "";
    if (before !== s.state) renderBanners();
  }
  function filesFailed(err) { if (err && err.name !== "AbortError") toast("Could not use that folder: " + err.message); }
  function resumeFiles() { files.resume(allPlans).catch(filesFailed); }

  // --- Plans ---
  function showPlan(next) {
    shareNow();
    flush();
    dropUndo(); // it belongs to the plan it was made in
    state = next;
    seen = F.look(state);
    unscheduled = [];
    readCarried(); followed = [];
    if (cloud) cloud.fresh = false; // until the server has answered for this plan
    openDays = {}; openTasks = {}; openStories = {}; calStart = "";
    if (settle()) save(); else persist();
    renderAll();
    renderPlanner();
    $("generalNotes").value = state.notes;
    if (cloud && cloud.ready) cloud.follow();
    share();
    keepDay();
    newDay();
  }
  /** A damaged plan: puts the newest version kept on this device in its place. */
  function recover(id) {
    kept.list(id).then(function (all) {
      if (!all.length) return toast("There is no earlier version on this device. With sync, connect again to get it back; otherwise import a backup");
      return kept.read(all[0].id).then(function (raw) {
        var plan = S.normalize(raw, todayISO()), blank = S.isBlank(state) ? state.planId : "";
        lib.write(plan);
        files.save(plan);
        broken = broken.filter(function (x) { return x !== id; });
        if (!openPlan(id)) return;
        if (blank && blank !== id) lib.forget(blank);
        toast("“" + plan.rules.name + "” is back, as it was " + moment(all[0].at));
      });
    }).catch(function (err) { toast("Could not bring it back: " + err.message); });
  }
  function openPlan(id) {
    try {
      shareNow();
      var next = readPlan(id);
      if (!next) throw new Error("its data is missing");
      showPlan(next);
      return true;
    } catch (err) { toast("Could not open that plan: " + err.message); return false; }
  }
  /** Adds a plan and opens it. `own`: "" takes over the settings of the others, "all" gives them its own, "apart" keeps it separate. */
  function addPlan(next, message, own) {
    var from = common(), ticks = doneIn(next);
    if (from && !own) { F.adopt(from, next); next.dirty = true; }
    next.apart = own === "apart";
    next.planId = S.uid("p");
    next.rev = 1;
    next.updatedAt = Date.now();
    flush();
    if (own === "all") spread(next);
    try { lib.write(next); } catch (e) { return toast("Could not save the plan: storage on this device is full"); }
    showPlan(next);
    announce([next.planId]);
    ticks = doneIn(state) - ticks;
    toast(message + (ticks > 0 ? ". " + ticks + (ticks === 1 ? " session" : " sessions") + " you finished in another plan count here too" : ""));
  }
  function doneIn(p) { return p.schedule.reduce(function (n, d) { return n + d.slots.filter(function (s) { return s.done && s.itemId; }).length; }, 0); }
  function deletePlans(ids) {
    var raws = ids.map(function (id) { return id === state.planId ? S.clone(state) : lib.read(id); }), was = state.planId, wasOpen = ids.indexOf(was) !== -1;
    var name = ids.length > 1 ? ids.length + " plans" : "“" + lib.index().plans[ids[0]].name + "”";
    if (wasOpen) {
      var other = lib.list().find(function (p) { return ids.indexOf(p.id) === -1; });
      if (!other || !openPlan(other.id)) showPlan(S.emptyState(todayISO()));
    }
    raws.forEach(function (raw) { if (raw) keepVersion(S.normalize(raw, todayISO()), "change", "deleting this plan"); });
    ids.forEach(function (id) { lib.remove(id); });
    raws.forEach(function (raw) { if (raw) files.trash(raw); });
    announce(ids);
    picked = {};
    renderPlans();
    toast("Deleted " + name, function () {
      raws.forEach(function (raw) { if (raw) { lib.write(raw); files.save(raw); } });
      announce(ids);
      if (wasOpen) openPlan(was);
      renderPlans();
    });
  }
  var picked = {}; // plans ticked in the dialog
  function renderPlans() {
    renderDeleted();
    var facts = lib.list().map(function (p) {
      var x = { id: p.id, name: p.name, open: p.id === state.planId, apart: false, tasks: "", updatedAt: 0, done: 0, info: "This plan could not be read", about: "" };
      try {
        var s = x.open ? state : readPlan(p.id), total = 0, finish = "";
        s.schedule.forEach(function (d) { d.slots.forEach(function (y) { if (y.itemId) { total++; if (y.done) x.done++; else finish = d.date; } }); });
        x.tasks = s.queue.map(function (q) { return q.title; }).join("\n");
        x.updatedAt = s.updatedAt;
        x.apart = s.apart;
        x.about = s.stories.map(function (y) { return y.title; }).join(", ");
        x.info = (!total ? "Nothing scheduled yet" : x.done === total ? "Finished, " + total + " sessions" : x.done + " of " + total + " sessions done, finishes " + prettyDate(finish)) +
          (s.updatedAt ? ". Changed " + new Date(s.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
      } catch (e) {}
      return x;
    }).sort(function (a, b) { return b.open - a.open || b.updatedAt - a.updatedAt; });
    var newest = Math.max.apply(null, facts.filter(function (x) { return !x.apart; }).map(function (x) { return x.updatedAt; }));
    var copies = L.copies(facts).filter(function (id) { return id !== state.planId; }), ids = Object.keys(picked).filter(function (id) { return picked[id] && facts.some(function (x) { return x.id === id; }); });
    fill("planTools", [
      unsettled.length > 0 && el("div", { class: "note-box" }, el("span", {}, "Your plans have different settings: " + unsettled.join(", ") + ". Pick the plan whose settings count for all of them."),
        el("button", { class: "btn btn-sm", onclick: keepApart }, "Keep them different")),
      copies.length > 0 && el("div", { class: "note-box" }, el("span", {}, copies.length + (copies.length === 1 ? " plan looks" : " plans look") + " like an older copy of another one."),
        el("button", { class: "btn btn-sm", onclick: function () { picked = {}; copies.forEach(function (id) { picked[id] = true; }); renderPlans(); } }, "Select older copies")),
      ids.length > 0 && el("div", { class: "row" }, el("button", { class: "btn btn-danger", onclick: function () { deletePlans(ids); } }, "Delete " + ids.length + (ids.length === 1 ? " selected plan" : " selected plans")),
        el("button", { class: "btn", onclick: function () { picked = {}; renderPlans(); } }, "Clear selection"))].filter(Boolean));
    fill("planList", facts.map(function (p) {
      return el("div", { class: "plan-row" + (p.open ? " is-open" : "") },
        el("input", { type: "checkbox", checked: !!picked[p.id], "aria-label": "Select " + p.name, onchange: function () { picked[p.id] = !picked[p.id]; renderPlans(); } }),
        el("div", {}, el("strong", {}, p.name), p.open && el("span", { class: "badge badge-ok" }, "Open"), p.apart && facts.length > 1 && el("span", { class: "badge badge-info" }, "Own settings"), p.about && el("div", { class: "muted plan-about" }, p.about), el("div", { class: "muted" }, p.info), unsettled.length > 0 && !p.apart && el("button", { class: "btn btn-sm" + (p.updatedAt === newest ? " btn-primary" : ""), "aria-label": "Use the settings of " + p.name + " for all plans", onclick: function () { chooseSettings(p.id); } }, "Use its settings for all")),
        !p.open && el("button", { class: "btn btn-sm", "aria-label": "Open " + p.name, onclick: function () { if (openPlan(p.id)) $("plansDialog").close(); } }, "Open"),
        el("button", { class: "btn btn-sm", "aria-label": "Duplicate " + p.name, onclick: function () {
          var copy = p.open ? S.clone(state) : readPlan(p.id);
          copy.rules.name += " (copy)";
          addPlan(copy, "Plan duplicated", copy.apart ? "apart" : "");
          renderPlans();
        } }, "Duplicate"),
        el("button", { class: "btn btn-sm btn-danger", "aria-label": "Delete " + p.name, onclick: function () { deletePlans([p.id]); } }, "Delete"));
    }));
  }
  /** Plans that were deleted and still have a version on this device. */
  function renderDeleted() {
    var all = lib.index().plans, ids = Object.keys(all).filter(function (id) { return all[id].deleted; });
    Promise.all(ids.map(function (id) { return kept.list(id).then(function (l) { return l[0]; }); })).then(function (list) {
      list = list.filter(Boolean).sort(function (a, b) { return b.at - a.at; });
      $("deletedPlans").hidden = !list.length;
      fill("deletedList", list.map(function (v) {
        return el("div", { class: "version-row" }, el("div", { class: "grow" }, el("strong", {}, v.planName), el("div", {}, versionInfo(v))), el("button", { class: "btn btn-sm", "aria-label": "Bring back " + v.planName, onclick: function () {
          kept.read(v.id).then(function (raw) {
            var plan = S.normalize(raw, todayISO());
            lib.write(plan);
            files.save(plan);
            announce([plan.planId]);
            if (openPlan(plan.planId)) toast("“" + v.planName + "” is back");
            renderPlans();
          }).catch(function (err) { toast("Could not bring it back: " + err.message); });
        } }, "Bring back"));
      }));
    }).catch(function () {});
  }
  $("planForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var next = S.emptyState(todayISO());
    next.rules.name = $("planName").value.trim() || "New plan";
    if ($("planApart").checked && common()) F.adopt(common(), next); // the same to begin with
    addPlan(next, "Created “" + next.rules.name + "”", $("planApart").checked ? "apart" : "");
    $("planName").value = "";
    $("planApart").checked = false;
    $("plansDialog").close();
  });

  /** Planner fields edit `state` directly, so while one is in use it must be neither redrawn nor replaced. */
  function typing() {
    var focus = document.activeElement;
    // A field left selected in a background window must not hold up sync.
    return document.hasFocus() && !!focus && focus.matches("input, textarea") && !!focus.closest("#tab-planner, #tab-data") && !focus.closest("#page-sync");
  }
  var waiting = null; // an update from another device or tab that arrived meanwhile
  function whenIdle(fn) {
    var before = waiting;
    if (!typing()) return fn();
    waiting = before && before !== fn ? function () { before(); fn(); } : fn;
  }
  $("main").addEventListener("focusout", function () {
    setTimeout(function () {
      if (!waiting || typing()) return;
      var fn = waiting;
      waiting = null;
      fn();
    }, 0);
  });
  // Only the tab on the screen is drawn. The others are drawn when they are opened, if something changed since.
  var stale = {};
  function hidden(name) { return stale[name] = !$("tab-" + name).classList.contains("active"); }
  function renderAll() {
    var focus = document.activeElement;
    renderTitle();
    renderStats();
    renderBanners();
    renderToday();
    renderSchedule();
    renderRoutines();
    renderSuggestions();
    if (!typing()) renderPlanner();
    renderLists();
    $("calAlertMin").value = state.rules.alertMin;
    if (focus !== $("generalNotes")) $("generalNotes").value = state.notes;
  }

  // --- Actions ---
  // --- Screens. Each has an address, so that Back, a reload and a bookmark work: #/calendar, #/settings/hours ---
  var TABS = { today: "today", calendar: "schedule", tasks: "planner", routines: "routines", settings: "data" };
  var NAMES = { today: "Today", calendar: "Calendar", tasks: "Tasks", routines: "Routines", settings: "Settings" };
  /** The pages of Settings: name, what is said about it on the overview, and words to find it by. */
  var PAGES = {
    hours: { name: "Free hours", now: function () { return hoursText(state.rules.week); }, words: "week working days budget template available time day off" },
    prayers: { name: "Prayer times", now: function () { return "Always kept free"; }, words: "fajr dhuhr asr maghrib isha mosque city location ramadan" },
    busy: { name: "Busy times", now: function () { var n = state.rules.blocks.length; return n ? state.rules.blocks.slice(0, 3).map(function (b) { return b.name; }).join(", ") + (n > 3 ? " and " + (n - 3) + " more" : "") : "None"; }, words: "lunch sleep meals commute block" },
    holidays: { name: "Holidays and leave", now: function () { return "Leave, trips, Ramadan and the Eids"; }, words: "vacation annual leave eid ramadan event trip special" },
    planning: { name: "Sessions and breaks", now: function () { var r = state.rules; return E.fmtDuration(r.breakMin) + " break, " + (r.maxChunk ? "up to " + E.fmtDuration(r.maxChunk) + " at once" : "no longest session"); }, words: "rules pause longest shortest length pace speed order week start replan update automatic pages" },
    learning: { name: "Adjusting by itself", now: function () { return !state.rules.learn ? "Off" : state.rules.autoDates ? "On, due dates too" : "On"; }, words: "learn adapt lighter due dates automatic pace" },
    categories: { name: "Categories", now: function () { return trackNames().length ? trackNames().slice(0, 4).join(", ") : "None"; }, words: "subjects colours tags" },
    plan: { name: "This plan", now: function () { return state.rules.name; }, words: "name start date clear delete rename" },
    sync: { name: "Sync between devices", now: function () { return $("syncPill").textContent; }, words: "github phone iphone passcode setup code firebase cloud" },
    backup: { name: "Files, export and print", now: function () { return "Plan files, calendar file, import"; }, words: "backup json ics save folder import print reminder" },
    look: { name: "Appearance and notifications", now: function () { return { auto: "Same as device", light: "Light", dark: "Dark", sun: "Dark after sunset" }[T.choice()]; }, words: "theme dark light colours notify" }
  };
  var here = "", places = {}; // the screen that is shown, and how far each one was scrolled
  function parse(path) {
    var part = path.replace(/^#?\/?/, "").split("/"), name = TABS[part[0]] ? part[0] : "today";
    return name === "settings" && PAGES[part[1]] ? "settings/" + part[1] : name;
  }
  /** Shows a screen. back: it was reached with Back or Forward, so it opens where the user had left it. */
  function showScreen(path, back) {
    path = parse(path);
    var name = path.split("/")[0], page = path.split("/")[1] || "", tab = TABS[name], moved = path !== here;
    if (moved && here) places[here] = window.scrollY;
    here = path;
    document.querySelectorAll(".panel").forEach(function (p) { p.classList.toggle("active", p.id === "tab-" + tab); });
    $("settingsIndex").hidden = !!page;
    document.querySelectorAll("#tab-data > .page").forEach(function (p) { p.hidden = p.id !== "page-" + page; });
    $("backBtn").hidden = !page;
    if (name !== "today") $("adjustBtn").hidden = true;
    else if (!stale.today) $("adjustBtn").hidden = $("weekStrip").hidden;
    $("screenTitle").textContent = page ? PAGES[page].name : NAMES[name];
    renderTitle();
    if (name === "today" && dayShown) { dayShown = ""; stale.today = true; }
    if (stale[tab]) ({ today: renderToday, schedule: renderSchedule, routines: renderRoutines, planner: renderPlanner, data: renderPlanner })[tab]();
    else if (tab === "data") renderIndex();
    document.querySelectorAll("[data-tab]").forEach(function (b) {
      b.classList.toggle("active", b.dataset.tab === tab);
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (!moved) return;
    window.scrollTo(0, back && places[path] || 0);
    var focus = document.activeElement; // what was pressed may be gone from the screen: then the title says where one is
    if (focus && focus !== document.body && !focus.offsetParent && !focus.closest("dialog")) $("screenTitle").focus({ preventScroll: true });
  }
  /** Puts the name of the screen into the address, also when it was empty or wrong. */
  function address() { try { if (location.hash !== "#/" + parse(location.hash)) history.replaceState(null, "", "#/" + parse(location.hash)); } catch (e) {} }
  /** Goes to a screen: "calendar", "settings/hours". */
  function go(path) {
    path = parse(path);
    if (path !== here) try { history.pushState(null, "", "#/" + path); } catch (e) {}
    showScreen(path);
  }
  function switchTab(tab) { go(Object.keys(TABS).find(function (k) { return TABS[k] === tab; })); }
  window.addEventListener("popstate", function () {
    document.querySelectorAll("dialog[open]").forEach(function (d) { d.close(); });
    address();
    showScreen(location.hash, true);
  });
  /** The overview of Settings: every page with what is set there now, so that nobody has to open them to find out. */
  function renderIndex() {
    if (!$("tab-data").classList.contains("active")) return;
    function row(name, now, open, id) { return el("button", { class: "go-row", id: id, onclick: open }, el("span", { class: "grow" }, el("strong", {}, name), el("span", { class: "muted" }, now)), icon("i-right")); }
    function pages(ids) { return ids.map(function (id) { return row(PAGES[id].name, PAGES[id].now(), function () { go("settings/" + id); }, "to-" + id); }); }
    function group(title, rows) { return el("section", { class: "go-group" }, el("h2", {}, title), el("div", { class: "card" }, rows)); }
    fill("settingsIndex", [
      group("Your time", pages(["hours", "prayers", "busy", "holidays"])),
      group("How the plan works", pages(["planning", "learning", "categories"])),
      group("Plans and safety", [row("Recent changes", "Go back to any earlier state", showVersions, "to-changes"), row("All plans", lib.list().length === 1 ? "1 plan" : lib.list().length + " plans", actions.plans)].concat(pages(["plan", "sync", "backup"]))),
      group("This device", pages(["look"]).concat(el("a", { class: "go-row", href: GUIDE, target: "_blank", rel: "noopener noreferrer" }, el("span", { class: "grow" }, el("strong", {}, "User guide"), el("span", { class: "muted" }, "First steps, every screen, and answers")), icon("i-right"))))
    ]);
  }
  var GUIDE = "https://github.com/Abdelrahman-Sameh/time-planner/blob/master/docs/USER-GUIDE.md";

  // --- Search: everything with a name, from every screen ---
  function findAll(text) {
    var words = text.toLowerCase().split(/\s+/).filter(Boolean), out = [], today = todayISO();
    function hit(s) { s = s.toLowerCase(); return words.every(function (w) { return s.indexOf(w) !== -1; }); }
    function add(kind, name, about, open) { out.push({ kind: kind, name: name, about: about, open: open }); }
    if (!words.length) return out;
    state.stories.forEach(function (s) { if (hit(s.title + " " + s.track + " " + s.note)) add("Goals", s.title, s.due ? "due " + prettyDate(s.due) : s.track, function () { showGoal(s.id); }); });
    state.queue.forEach(function (q) {
      if (!hit(q.title + " " + q.track + " " + q.note)) return;
      var s = state.stories.find(function (x) { return x.id === q.storyId; }), next = nextTime(q.id);
      add("Tasks", q.title, (s ? s.title + ", " : "") + (next ? "next " + next : "no open session"), function () { if (s) return showGoal(s.id, q.title); go("tasks"); $("taskFilter").value = q.title; renderPlanner(); $("taskFilter").scrollIntoView({ block: "center" }); });
    });
    state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (!s.itemId && d.date >= today && hit(s.title + " " + s.note)) add("Events", s.title, prettyDate(d.date) + " at " + E.fmtTime(s.at), function () { openSlot(s.id); }); }); });
    state.rules.routines.forEach(function (r) { if (hit(r.title)) add("Routines", r.title, R.describe(r, prayerNames()), function () { go("routines"); openRoutine(r); }); });
    state.rules.habits.forEach(function (h) { if (hit(h.title)) add("Routines", h.title, "Habit to stop", function () { go("routines"); }); });
    [["Take a day off, busy, less or more time", "change today interruption lighter ill trip replan", openAdjust], ["Recent changes", "undo back versions history mistake", showVersions], ["All plans", "switch new plan delete", actions.plans]].forEach(function (x) { if (hit(x[0] + " " + x[1])) add("Do", x[0], "", x[2]); });
    Object.keys(PAGES).forEach(function (id) { if (hit(PAGES[id].name + " " + PAGES[id].words)) add("Settings", PAGES[id].name, PAGES[id].now(), function () { go("settings/" + id); }); });
    return out;
  }
  function showGoal(id, step) {
    openStories[id] = true;
    go("tasks");
    renderPlanner();
    var box = $("storyEditor").querySelector("[data-story='" + CSS.escape(id) + "']");
    if (!box) return;
    var rows = step ? Array.from(box.querySelectorAll("input")).filter(function (i) { return i.value === step; }) : [];
    (rows[0] || box).scrollIntoView({ block: rows[0] ? "center" : "start" });
    if (rows[0]) rows[0].focus({ preventScroll: true });
  }
  function drawFound() {
    var all = findAll($("findInput").value), kinds = [], most = 8;
    all.forEach(function (x) { if (kinds.indexOf(x.kind) === -1) kinds.push(x.kind); });
    fill("findList", !$("findInput").value.trim() ? [el("p", { class: "muted" }, "Type a part of a name, such as a task, a goal, an event or a setting.")] : !all.length ? [el("p", { class: "muted", role: "status" }, "Nothing has that name. Try a shorter word.")] :
      [].concat.apply([], kinds.map(function (k) {
        var list = all.filter(function (x) { return x.kind === k; });
        return [el("h3", {}, k)].concat(list.slice(0, most).map(function (x) {
          return el("button", { class: "go-row", onclick: function () { $("findDialog").close(); x.open(); } }, el("span", { class: "grow" }, el("strong", {}, x.name), x.about && el("span", { class: "muted" }, x.about)));
        }), list.length > most ? el("p", { class: "muted" }, "And " + (list.length - most) + " more. Type more of the name.") : []);
      })));
  }
  function openFind() { $("findInput").value = ""; drawFound(); show("findDialog"); $("findInput").focus(); }
  $("findInput").addEventListener("input", drawFound);
  $("findForm").addEventListener("submit", function (e) { e.preventDefault(); var first = $("findList").querySelector("button"); if (first) first.click(); });
  $("findDialog").addEventListener("keydown", function (e) {
    var by = { ArrowDown: 1, ArrowUp: -1 }[e.key], list = [$("findInput")].concat(Array.from($("findList").querySelectorAll("button")));
    if (!by) return;
    e.preventDefault();
    list[Math.max(0, Math.min(list.length - 1, list.indexOf(document.activeElement) + by))].focus();
  });
  document.addEventListener("keydown", function (e) {
    var quick = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
    if (document.querySelector("dialog[open]") || !quick && (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, select, textarea"))) return;
    if (quick || e.key === "/") { e.preventDefault(); openFind(); }
    else if (e.key.toLowerCase() === "n") { e.preventDefault(); actions.add(); }
  });

  function download(name, type, text) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = el("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function addPlannerRow(list, obj) {
    list.push(obj);
    inputsChanged(true);
  }

  function setTheme(choice) { T.set(choice); showTheme(); }
  function showTheme() {
    var light = T.apply(), choice = T.choice();
    $("themeBtn").setAttribute("aria-label", light ? "Use dark colours" : "Use light colours");
    $("themeBtn").replaceChildren(icon(light ? "i-moon" : "i-sun"));
    document.querySelectorAll("[data-look]").forEach(function (b) {
      b.classList.toggle("on", b.dataset.look === choice);
      b.setAttribute("aria-pressed", String(b.dataset.look === choice));
      b.onclick = function () { setTheme(b.dataset.look); };
    });
  }
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", showTheme);

  var actions = {
    adjust: openAdjust, adjustClose: function () { $("adjustDialog").close(); },
    add: function () { show("addDialog"); $("quickInput").focus(); }, addClose: function () { $("addDialog").close(); },
    find: openFind, findClose: function () { $("findDialog").close(); },
    skip: function () { $("screenTitle").focus(); },
    toSettings: function () { go("settings"); }, toSync: function () { go("settings/sync"); },
    toImport: function () { go("tasks"); $("importCard").scrollIntoView({ block: "start" }); },
    theme: function () { setTheme(T.apply() ? "dark" : "light"); },
    releaseAll: function () { undoable("The planner decides about every session again", function () { placedByUser().forEach(E.release); inputsEdited(); }, "letting the planner decide about every session"); },
    openOrder: openOrder, orderReset: startOrder, orderSwap: swapStories, orderSave: saveOrder,
    orderClose: function () { $("orderDialog").close(); },
    versionsClose: function () { $("versionsDialog").close(); },
    replan: function () { doReplan(); switchTab("schedule"); },
    openReplan: openReplan,
    replanHours: function () { $("replanDialog").close(); go("settings/hours"); },
    replanClose: function () { $("replanDialog").close(); },
    viewDay: function () { setView("day"); },
    viewWeek: function () { setView("week"); },
    viewMonth: function () { setView("month"); },
    viewReview: function () { setView("review"); },
    newRoutine: function () { openRoutine(null); },
    newHabit: function () { openHabit(""); },
    viewList: function () { setView("list"); },
    calPrev: calMove(-1), calToday: calMove(0), calNext: calMove(1),
    newEvent: function () {
      var at = Math.ceil((nowMin() + 1) / 30) * 30;
      newSlot(at < 1440 ? todayISO() : E.addDays(todayISO(), 1), at % 1440);
    },
    newStory: function () { openStory(null); },
    splitStory: splitStory,
    pickFolder: function () { $("folderInput").click(); },
    pickFiles: function () { $("filesInput").click(); },
    previewText: function () { previewText($("importText").value); },
    expand: function () { state.schedule.forEach(function (d) { openDays[d.date] = true; }); renderSchedule(); },
    collapse: function () { openDays = {}; renderSchedule(); },
    addTask: function () { var t = S.newTask({ title: "New task", min1x: state.rules.defaultMin }); openTasks[t.id] = true; $("taskFilter").value = ""; addPlannerRow(state.queue, t); },
    addBlock: function () { addPlannerRow(state.rules.blocks, { id: S.uid("b"), name: "Busy", start: "12:00", dur: 60, days: [] }); },
    addLeave: function () { addPeriod("leave"); },
    addPeriod: function () { addPeriod("event"); },
    newPlan: function () {
      undoable("All tasks and goals cleared", function () {
        state.queue = []; state.stories = []; state.rules.categories = [];
        state.schedule.forEach(function (d) { d.slots = d.slots.filter(function (s) { return !s.itemId; }); }); // appointments are not part of a plan
        dropEmptyDays();
        state.history = {}; state.dirty = false; unscheduled = [];
        state.rules.startDate = todayISO();
      }, "clearing the plan");
    },
    ics: function () { download("time-planner.ics", "text/calendar;charset=utf-8", S.toICS(state, new Date())); },
    exportJson: function () { download(state.rules.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") + "-plan.json", "application/json", JSON.stringify(state, null, 2)); },
    importJson: function () { $("importFile").click(); },
    filesChoose: function () { files.choose(allPlans).catch(filesFailed); },
    filesResume: resumeFiles,
    filesStop: function () { files.stop().catch(filesFailed); },
    plans: function () { renderPlans(); show("plansDialog"); },
    closePlans: function () { $("plansDialog").close(); },
    print: function () { setView("list"); actions.expand(); switchTab("schedule"); window.print(); },
    connect: connectSync, pushNow: forcePush, pullNow: forcePull, disconnect: disconnectSync, versions: showVersions, setupCode: showSetupCode
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-action], [data-tab]");
    if (!b) return;
    if (b.closest(".kinds")) $("addDialog").close();
    if (b.dataset.tab) switchTab(b.dataset.tab); else actions[b.dataset.action]();
  });

  $("quickAdd").addEventListener("submit", function (e) {
    e.preventDefault();
    var again = R.parse($("quickInput").value, todayISO());
    if (again) {
      var base = S.parseQuickAdd(again.rest, { rules: state.rules, today: todayISO() });
      if (!base) return toast("Give the routine a name");
      var routine = S.newRoutine(Object.assign({ title: base.title, track: base.track, link: base.link, dur: base.min1x, from: base.from || todayISO(), until: base.due }, again.routine));
      undoable("Routine added: " + routine.title + ". " + R.describe(routine, prayerNames()), function () { state.rules.routines.push(routine); inputsEdited(); });
      $("quickInput").value = "";
      return;
    }
    var item = S.parseQuickAdd($("quickInput").value, { rules: state.rules, today: todayISO() });
    if (!item) return toast("Give the task a name");
    undoable("", function () {
      state.queue.push(item);
      replan();
      var next = nextTime(item.id);
      return "Added “" + item.title + "” (" + E.fmtDuration(item.min1x) + ")" + (next ? ", planned " + next : "");
    });
    $("quickInput").value = "";
  });
  $("taskFilter").addEventListener("input", renderPlanner);
  $("searchInput").addEventListener("input", renderSchedule);
  $("filterMode").addEventListener("change", renderSchedule);
  $("generalNotes").addEventListener("input", function () { state.notes = this.value; state.notesMt = Date.now(); save(); });
  $("calAlertMin").addEventListener("change", function () {
    state.rules.alertMin = Math.min(10080, Math.max(0, parseInt(this.value, 10) || 0));
    this.value = state.rules.alertMin;
    save();
  });

  options($("templateSelect"), [["", "Use a template…"]].concat(Object.keys(S.TEMPLATES).map(function (k) { return [k, S.TEMPLATES[k].label]; })), "");
  $("templateSelect").addEventListener("change", function () {
    var t = S.TEMPLATES[this.value];
    this.value = "";
    if (t) undoable("Weekly hours replaced", function () { state.rules.week = S.clone(t.week); inputsEdited(); });
  });
  options($("presetSelect"), [["", "Add a preset…"], ["lunch", "Lunch"], ["sleep", "Sleep"]], "");
  $("presetSelect").addEventListener("change", function () {
    var key = this.value;
    this.value = "";
    if (key) undoable("Busy times added", function () { state.rules.blocks = state.rules.blocks.concat(S.presetBlocks(key)); inputsEdited(); });
  });

  $("importFile").addEventListener("change", function (e) {
    var file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    file.text().then(function (text) {
      importing = S.normalize(JSON.parse(text), todayISO());
      importing.dirty = importing.dirty || importing.rules.auto; // lay it out from now, whenever the file was made
      $("importPlanHeading").textContent = "Import “" + importing.rules.name + "”";
      // A file of a plan that is already here should update it, not pile up as another copy.
      var all = allPlans(), same = all.find(function (p) { return p.planId === importing.planId; }) || all.filter(function (p) { return p.rules.name === importing.rules.name; }).sort(function (a, b) { return b.updatedAt - a.updatedAt; })[0];
      var target = same || state;
      importInto = target.planId;
      $("importPlanNote").textContent = importing.queue.length + " tasks, " + doneIn(importing) + " finished sessions. " + (same ? "You already have this plan as “" + target.rules.name + "”. Updating it takes over the tasks and their order from the file." : "Adding it keeps the tasks of your other plans as they are. Replacing swaps the tasks in “" + target.rules.name + "”.") +
        (common() ? " Your events and finished sessions stay." : "");
      $("importSettings").value = "";
      $("importSettingsField").hidden = !common();
      $("importReplace").textContent = same ? "Update the plan I have" : "Replace the open plan";
      $("importReplace").className = same ? "btn btn-primary first" : "btn";
      $("importAddPlan").className = same ? "btn" : "btn btn-primary";
      $("plansDialog").close();
      show("importPlanDialog");
    }).catch(function (err) { toast("Could not import: " + err.message); });
  });
  var importing = null, importInto = "";
  $("importPlanForm").addEventListener("submit", function (e) {
    var action = e.submitter ? e.submitter.value : "add", next = importing;
    if (action === "add" && lib.list().some(function (p) { return p.name === next.rules.name; })) next.rules.name += " (copy)";
    if (action === "replace" && importInto !== state.planId && !openPlan(importInto)) return;
    if (action === "add") addPlan(next, "Added “" + next.rules.name + "”", $("importSettings").value);
    if (action === "replace") swapPlan(next, "Plan updated", $("importSettings").value);
  });
  /** Puts other contents into the open plan, which stays the same plan for sync and files. Events and what was finished stay. `own` as in addPlan. */
  function swapPlan(next, message, own, big) {
    undoable(message, function () {
      var was = state, keep = !S.isBlank(was) || Object.keys(was.marks).length > 0;
      if (keep) {
        var theirs = own && S.clone(next);
        F.adopt(was, next);
        Object.keys(F.facts(was)).forEach(function (k) { if (/^(event|done):/.test(k) && !was.marks[k]) was.marks[k] = 1; }); // from before there were marks
        F.give(was, next, true); // before the id changes: a different plan can use the same ids for other tasks
        if (own) F.adopt(theirs, next);
        next.dirty = true;
      }
      next.planId = was.planId; next.rev = was.rev; next.apart = own ? own === "apart" : was.apart;
      state = next; unscheduled = [];
      if (own === "all") { spread(state, was); shareSoon(); }
      seen = F.look(state, was); // ticks that the new contents lack were not taken back by the user, but the tasks were swapped
      settle();
      return message + (!keep ? "" : own === "all" ? ". Its settings count for all your plans" : (own ? ". Your " : ". Your settings, ") + "events and finished sessions are kept");
    }, big || "putting other contents into it", { sure: true });
  }

  // --- Optional sync ---
  // `cloud` is the open connection, made by githubSync() or firebaseSync(). They differ only in how they read, write
  // and watch; merging and the list of plans are the same for both.
  var SDK = "https://www.gstatic.com/firebasejs/10.12.5/firebase-";
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (document.querySelector('script[src="' + src + '"]')) return resolve();
      var sc = el("script", { src: src, onload: resolve, onerror: function () {
        sc.remove(); // so that the next attempt retries
        reject(new Error("could not load the Firebase SDK. Check your connection or ad blocker."));
      } });
      document.head.append(sc);
    });
  }
  function setSyncUI(pill, kind, diag) {
    $("syncPill").textContent = pill;
    $("syncPill").className = "badge " + kind;
    if ($("to-sync")) $("to-sync").querySelector(".muted").textContent = pill;
    $("syncTools").hidden = !cloud;
    $("syncForms").hidden = !!cloud;
    $("vaultTools").hidden = !(cloud && cloud.vault);
    if (!cloud) $("setupCodeBox").hidden = true;
    if (diag) $("syncDiag").textContent = diag;
  }
  function syncError(prefix) {
    return function (err) {
      if (err && err.code === "offline") return showOffline();
      setSyncUI("Sync error", "badge-err", prefix + ": " + (err && err.message || err));
    };
  }
  function synced() { setSyncUI("Synced", "badge-ok", "Synced revision " + state.rev + " at " + new Date().toLocaleTimeString()); }

  function push() {
    clearTimeout(pushTimer);
    pushTimer = null;
    if (!cloud) return Promise.resolve();
    var others = Object.keys(toSend).filter(function (id) { return id !== state.planId; }).map(readPlan).filter(Boolean);
    toSend = {};
    return Promise.all([state].concat(others).map(function (p) { return cloud.set(p.planId, S.clone(p)); }))
      .then(function () { if (!pushTimer) synced(); }).catch(syncError("Push failed"));
  }
  /** Merges a plan from the cloud into this device's copy, whether it is open or not. quiet: the caller sends the result. */
  function receive(data, quiet) {
    var remote;
    try { remote = S.normalize(data, todayISO()); } catch (err) {
      stopSync(); // never push over data this version cannot read
      return syncError("Sync stopped")(err);
    }
    var open = remote.planId === state.planId, local = open ? state : readPlan(remote.planId);
    var result = local ? S.merge(local, remote, Date.now()) : { state: remote, changed: true, push: false };
    if (result.changed && open && typing()) return whenIdle(function () { receive(data); });
    if (result.changed && open) {
      state = result.state;
      seen = F.look(state);
      unscheduled = [];
      if (settle()) save(); else persist();
      renderAll();
    } else if (result.changed) { lib.write(result.state); files.save(result.state); }
    if (result.changed) arrived();
    if (quiet) return;
    if (!result.push) { if (open) synced(); } else if (open) push();
    else cloud.set(remote.planId, result.state).catch(syncError("Push failed"));
  }
  /** News can reach one plan before the others: bring them in line once the rest has arrived too. */
  var arrivedTimer = null;
  function arrived() { clearTimeout(arrivedTimer); arrivedTimer = setTimeout(function () { share(); }, 1000); }
  function pull(id) {
    return cloud.get(id || state.planId).then(function (data) { if (data) receive(data); return !!data; });
  }
  /** Brings one plan up to date in both directions. */
  function syncPlan(id) {
    return pull(id).then(function (found) {
      var local = !found && cloud && (id === state.planId ? state : readPlan(id));
      if (local) return cloud.set(id, S.clone(local));
    });
  }
  /** Tells the other devices about plans that were added, restored or deleted here. */
  function announce(ids) {
    if (!cloud || !cloud.ready || !ids.length) return Promise.resolve();
    var all = lib.index().plans, entry = {};
    ids.forEach(function (id) { entry[id] = { mt: all[id].mt, deleted: !!all[id].deleted }; });
    return Promise.all(ids.filter(function (id) { return !all[id].deleted; }).map(syncPlan)).then(function () {
      if (cloud) return cloud.setIndex(entry);
    }).catch(syncError("Push failed"));
  }
  /** Applies the cloud's list of plans to this device. everything: also merge plans both sides have. */
  function reconcile(remote, everything) {
    var mine = cloud, d = L.diff(lib.index().plans, remote);
    // A new device starts with an empty plan; it gives way to the ones from the cloud.
    var blank = d.fetch.length && !remote[state.planId] && S.isBlank(state) ? state.planId : "";
    var news = d.announce.filter(function (id) { return id !== blank; });
    d.remove.forEach(function (id) {
      var local = null;
      try { local = id === state.planId ? state : readPlan(id); } catch (e) {}
      if (local && local.updatedAt > remote[id].mt) { lib.write(local, Date.now()); news.push(id); return; } // edited after it was deleted elsewhere
      if (local) keepVersion(local, "change", "it was deleted on another device");
      lib.remove(id, remote[id].mt);
      if (id !== state.planId) return;
      var other = lib.list()[0];
      if (!other || !openPlan(other.id)) showPlan(S.emptyState(todayISO()));
      toast("The open plan was deleted on another device");
    });
    var both = everything ? lib.list().map(function (p) { return p.id; }).filter(function (id) { return id !== blank && news.indexOf(id) === -1 && d.fetch.indexOf(id) === -1; }) : [];
    return Promise.all(d.fetch.concat(both).map(syncPlan)).then(function () {
      if (cloud !== mine) return;
      d.fetch.forEach(function (id) { try { var s = readPlan(id); if (s) lib.write(s, remote[id].mt); } catch (e) {} });
      if (blank && blank === state.planId && S.isBlank(state)) {
        var first = d.fetch.find(function (id) { return lib.list().some(function (p) { return p.id === id; }); });
        if (first && openPlan(first)) lib.forget(blank);
      }
      if ($("plansDialog").open) renderPlans();
      return announce(news);
    });
  }
  /** Asks the server for news. Until that has happened once, an old copy must not start a new day. */
  function refresh() {
    var mine = cloud;
    return mine.check().then(function () { if (cloud !== mine) return; mine.fresh = true; newDay(); });
  }

  /** Firestore, collection "timetables": ROOM~index lists the plans, ROOM~p~ID holds one plan each. ROOM alone is from single-plan versions and is only read. */
  function firebaseSync(cfg, room) {
    var col, unplan, unindex, server = { source: "server" }, live = { includeMetadataChanges: true };
    function plan(id) { return col.doc(room + "~p~" + encodeURIComponent(id)); }
    function index() { return col.doc(room + "~index"); }
    function value(snap) { return snap.exists ? snap.data() : null; }
    return {
      name: cfg.projectId + ", room " + room, wait: 400,
      hint: "Check that the Firestore database exists, its rules allow access, and no ad blocker or VPN blocks firestore.googleapis.com.",
      again: function () { return firebaseSync(cfg, room); },
      connect: function () {
        return loadScript(SDK + "app-compat.js").then(function () { return loadScript(SDK + "firestore-compat.js"); }).then(function () {
          var fb = window.firebase, app = fb.apps[0];
          // A config for another project needs a fresh app; reusing the old one would sync to the wrong place.
          if (app && app.options.projectId !== cfg.projectId) return app.delete().then(function () { fb.initializeApp(cfg); });
          if (!app) fb.initializeApp(cfg);
        }).then(function () {
          var db = window.firebase.firestore();
          // Must run before any other Firestore call; throws harmlessly when reconnecting.
          try { db.settings({ experimentalAutoDetectLongPolling: true, ignoreUndefinedProperties: true, merge: true }); } catch (e) {}
          col = db.collection("timetables");
        });
      },
      legacy: function () { return col.doc(room).get(server).then(value); },
      get: function (id) { return plan(id).get(server).then(value); },
      set: function (id, data) { return plan(id).set(data); },
      getIndex: function () { return index().get(server).then(value); },
      setIndex: function (entry) { return index().set({ plans: entry }, { merge: true }); },
      check: function () { return pull(); },
      watch: function () {
        unindex = index().onSnapshot(live, function (snap) {
          if (snap.metadata.fromCache || snap.metadata.hasPendingWrites || !snap.exists) return;
          reconcile(snap.data().plans || {}).catch(syncError("Sync failed"));
        }, syncError("Firestore error"));
      },
      /** Follows live changes to the open plan. */
      follow: function () {
        if (unplan) unplan();
        unplan = plan(state.planId).onSnapshot(live, function (snap) {
          // Cached and not-yet-written snapshots are ignored: localStorage is already the offline copy.
          if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
          if (snap.exists && pushTimer) return void pull().catch(syncError("Pull failed")); // merge with the edits that are about to be sent
          if (!snap.exists) push(); else receive(snap.data());
          if (cloud && !cloud.fresh) { cloud.fresh = true; newDay(); }
        }, syncError("Firestore error"));
      },
      close: function () { if (unplan) unplan(); if (unindex) unindex(); }
    };
  }

  /** A private GitHub repository, encrypted by vault.js: "index" lists the plans, "p-ID" holds one plan each. */
  function githubSync() {
    var vault = window.PlannerVault.create(), unsent = {}, timer, me;
    function file(id) { return "p-" + encodeURIComponent(id); }
    function pause(tries) { return new Promise(function (r) { setTimeout(r, 400 * Math.pow(2, tries)); }); }
    function local(id) { return id === state.planId ? S.clone(state) : readPlan(id); }
    function follow() { return refresh().catch(syncError("Sync failed")); }
    function set(id, data, tries) {
      unsent[id] = true;
      return vault.write(file(id), data).then(function () { delete unsent[id]; }, function (err) {
        if (err.code !== "conflict" || tries > 4) throw err;
        // Another device was faster: take its version in, then send the result.
        return pause(tries || 0).then(function () { return vault.read(file(id)); }).then(function (remote) {
          if (cloud !== me) return;
          if (remote) receive(remote, true);
          var merged = cloud === me && local(id);
          if (merged) return set(id, merged, (tries || 0) + 1);
        });
      });
    }
    function setIndex(entry, tries) {
      return vault.read("index").then(function (x) {
        var plans = x && x.plans || {};
        Object.keys(entry).forEach(function (id) { if (!plans[id] || entry[id].mt >= plans[id].mt) plans[id] = entry[id]; });
        return vault.write("index", { plans: plans });
      }).catch(function (err) {
        if (err.code !== "conflict" || tries > 4) throw err;
        return pause(tries || 0).then(function () { return setIndex(entry, (tries || 0) + 1); });
      });
    }
    return me = {
      name: "GitHub", wait: 5000, vault: vault, file: file, again: githubSync, // every save is a version on GitHub, so wait for a pause in the edits
      hint: "Check your connection, and that nothing blocks api.github.com.",
      connect: function () { return vault.resume().then(function (found) { if (!found) throw new Error("this device has no saved key. Press Disconnect and connect again"); }); },
      get: function (id) { return vault.read(file(id)); },
      set: function (id, data) { return set(id, data, 0); },
      getIndex: function () { return vault.read("index"); },
      setIndex: function (entry) { return setIndex(entry, 0); },
      check: function () {
        return vault.changes().then(function (names) {
          var list = names.indexOf("index") === -1 ? Promise.resolve() : vault.read("index").then(function (x) { if (cloud === me) return reconcile(x && x.plans || {}); });
          return list.then(function () {
            var known = lib.list().map(function (p) { return p.id; });
            return Promise.all(known.filter(function (id) { return names.indexOf(file(id)) !== -1; }).map(function (id) {
              return vault.read(file(id)).then(function (data) { if (data && cloud === me) receive(data); });
            }));
          });
        }).then(function () { // what could not be sent earlier, for example without a connection
          return Promise.all(Object.keys(unsent).map(function (id) { var s = cloud === me && local(id); if (s) return set(id, s, 0); delete unsent[id]; }));
        }).then(function () { if (cloud === me && !pushTimer) synced(); });
      },
      watch: function () { timer = setInterval(function () { if (!document.hidden && navigator.onLine) follow(); }, 20000); },
      follow: follow,
      close: function () { clearInterval(timer); }
    };
  }

  function startSync(next) {
    stopSync();
    var mine = cloud = next;
    mine.ready = mine.fresh = false;
    setSyncUI("Connecting…", "badge-warn", "Connecting to " + mine.name);
    mine.timer = setTimeout(function () { setSyncUI("No response", "badge-err", "No answer in 20 seconds. " + mine.hint); }, 20000);
    mine.connect().then(function () { if (cloud === mine) return mine.getIndex(); }).then(function (index) {
      if (cloud !== mine) return;
      if (index || !mine.legacy) return index;
      return mine.legacy().then(function (old) { if (old && cloud === mine) { mine.ready = true; receive(old); } });
    }).then(function (index) {
      clearTimeout(mine.timer);
      if (cloud !== mine) return;
      mine.ready = true;
      return reconcile(index && index.plans || {}, true);
    }).then(function () {
      if (cloud !== mine) return;
      mine.fresh = true;
      newDay();
      mine.watch();
      mine.follow();
    }).catch(function (err) {
      if (cloud !== mine) return;
      clearTimeout(mine.timer);
      mine.ready = false; // wake() tries again
      if (navigator.onLine) syncError("Could not connect")(err); else showOffline();
    });
  }
  function showOffline() { setSyncUI("Offline", "badge-warn", "Offline. Changes are saved here and sync when you reconnect."); }
  function stopSync() {
    clearTimeout(pushTimer);
    pushTimer = null;
    if (!cloud) return;
    clearTimeout(cloud.timer);
    cloud.close();
    cloud = null;
  }
  function connectSync() {
    var cfg, room = $("syncRoomInput").value.trim();
    try { cfg = JSON.parse($("firebaseCfgInput").value); } catch (e) { return toast("The Firebase config must be valid JSON, with double quotes around keys"); }
    if (!cfg || !cfg.apiKey || !cfg.projectId) return toast("The Firebase config needs apiKey and projectId");
    if (!room || room.indexOf("/") !== -1) return toast("Enter a room ID without slashes");
    try { localStorage.setItem(SYNC_CFG_KEY, JSON.stringify({ cfg: cfg, room: room })); } catch (e) {}
    startSync(firebaseSync(cfg, room));
  }

  // Connecting to GitHub: a key and passcode on the first device, a setup code and the same passcode on the others.
  function saying(work) {
    var buttons = $("syncForms").querySelectorAll("form .btn-primary");
    function wait(on) { buttons.forEach(function (b) { b.disabled = on; b.textContent = on ? "Checking…" : "Connect"; }); }
    $("syncDiag").textContent = "Checking…";
    wait(true);
    return work.then(function () {
      try { localStorage.setItem(SYNC_CFG_KEY, JSON.stringify({ github: true })); } catch (e) {}
      ["vaultKey", "vaultPass", "vaultPass2", "codeText", "codePass"].forEach(function (id) { $(id).value = ""; });
      $("vaultRepeat").hidden = true;
      startSync(githubSync());
    }).catch(function (err) { if (err) $("syncDiag").textContent = err.message; }).then(function () { wait(false); });
  }
  $("vaultForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var pass = $("vaultPass").value, vault = window.PlannerVault.create();
    saying(vault.look($("vaultRepo").value, $("vaultKey").value).then(function (kind) {
      // Nobody can reset the passcode, so a new one is typed twice.
      if (kind === "new" && $("vaultRepeat").hidden) {
        $("vaultRepeat").hidden = false;
        $("vaultPass2").focus();
        throw new Error("The repository is empty and ready. Type the new passcode a second time, then press Connect.");
      }
      if (kind === "new" && pass !== $("vaultPass2").value) throw new Error("The two passcodes are different.");
      return vault.connect(pass);
    }));
  });
  $("codeForm").addEventListener("submit", function (e) {
    e.preventDefault();
    saying(window.PlannerVault.create().useCode($("codeText").value, $("codePass").value));
  });
  $("syncWays").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    this.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    ["vaultForm", "codeForm", "firebaseForm"].forEach(function (id) { $(id).hidden = id !== b.dataset.way; });
  });
  function showSetupCode() {
    cloud.vault.code().then(function (text) {
      $("setupCodeBox").hidden = false;
      $("setupCode").value = text;
      $("setupCode").select();
      return navigator.clipboard.writeText(text).then(function () { toast("Setup code copied"); });
    }).catch(function () { toast("Select the code and copy it"); });
  }
  // --- Earlier versions: kept on this device (versions.js), and every save on GitHub ---
  function moment(at) { return new Date(at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function versionInfo(v) { return moment(v.at) + ". " + v.tasks + (v.tasks === 1 ? " task" : " tasks") + (v.done ? ", " + v.done + (v.done === 1 ? " session" : " sessions") + " done" : "") + (v.finish ? ", last session " + prettyDate(v.finish) : ""); }
  function showVersions() {
    $("versionName").value = "";
    $("versionSettings").checked = false;
    $("versionCloud").open = false;
    $("versionCloud").hidden = !(cloud && cloud.vault && cloud.ready);
    fill("cloudList", []);
    fill("versionList", [el("p", { class: "muted" }, "Loading…")]);
    show("versionsDialog");
    renderVersions();
  }
  function renderVersions() {
    var id = state.planId;
    return kept.list(id).then(function (all) {
      if (id !== state.planId) return;
      function of(kinds) { return all.filter(function (v) { return kinds.indexOf(v.kind) !== -1; }); }
      var own = of(["own"]), latest = of(["change", "edit"]), days = of(["day"]);
      function row(v) {
        var name = v.kind === "own" ? v.title : v.kind === "day" ? "Start of " + prettyDate(v.date) : v.kind === "edit" ? v.title : "Before " + v.title;
        return versionRow(name, v.kind === "edit" ? moment(v.at) + (v.note ? ". " + v.note : "") : versionInfo(v), function () { return kept.read(v.id); }, v.kind === "own" && el("button", { class: "btn btn-sm btn-danger", "aria-label": "Delete " + name, onclick: function () {
          if (confirm("Delete the version “" + name + "”? This cannot be undone.")) kept.remove(v.id).then(renderVersions);
        } }, "Delete"), v.kind === "edit");
      }
      function group(title, list, first, none) {
        return [el("h3", {}, title), list.length ? el("div", {}, list.slice(0, first).map(row)) : el("p", { class: "muted" }, none),
          list.length > first && lazy(el("details", {}, el("summary", {}, "Older ones (" + (list.length - first) + ")")), function () { return el("div", {}, list.slice(first).map(row)); })];
      }
      fill("versionList", group("What you changed", latest, 6, "Nothing yet. Every change appears here, with a way back.")
        .concat(group("Saved by you", own, 20, "None yet. When the plan is as you want it, give it a name above and save it."), group("Each morning", days, 3, "None yet.")).filter(Boolean));
    }).catch(function (err) { fill("versionList", [el("p", { class: "muted" }, "This browser does not let the app keep versions: " + err.message)]); });
  }
  /** One version. "Look" first says what going back would change; only then it can be done. read: gives the plan, a promise. */
  function versionRow(name, info, read, extra, edit) {
    var says = el("div", { class: "version-says", role: "status" });
    return el("div", { class: "version-row" }, el("div", { class: "grow" }, el("strong", {}, name), info && el("div", {}, info)),
      el("div", { class: "row" }, extra, el("button", { class: "btn btn-sm", "aria-label": (edit ? "Go back to before: " : "Look at ") + name, onclick: function () {
        var id = state.planId;
        says.replaceChildren("Loading…");
        read().then(function (raw) {
          var plan = S.normalize(raw, todayISO());
          says.replaceChildren(el("ul", {}, whatReturns(X.compare(state, plan), edit || $("versionSettings").checked ? N.settings(state, plan) : []).concat(edit ? "What you changed after it goes back too. Finished work and events stay." : []).map(function (t) { return el("li", {}, t); })),
            el("button", { class: "btn btn-sm btn-primary", onclick: function () { if (id === state.planId) goBack(plan, name, edit); } }, edit ? "Go back to before this" : "Go back to this version"));
        }).catch(function (err) { says.replaceChildren("Could not read it: " + err.message); });
      } }, edit ? "Go back…" : "Look")), says);
  }
  function some(list) { return list.slice(0, 3).join(", ") + (list.length > 3 ? " and " + (list.length - 3) + " more" : ""); }
  function whatReturns(x, settings) {
    var say = [];
    if (settings.length) say.push("These settings go back: " + settings.join(", ").toLowerCase() + ".");
    if (x.order) say.push("The goals go back to the order they had.");
    if (x.dates) say.push(x.dates === 1 ? "1 due date changes back." : x.dates + " due dates change back.");
    if (x.aside) say.push(x.aside === 1 ? "1 goal that is set aside now returns, or the other way round." : x.aside + " goals that are set aside now return, or the other way round.");
    if (x.back.length) say.push((x.back.length === 1 ? "1 task comes back: " : x.back.length + " tasks come back: ") + some(x.back) + ".");
    if (x.gone.length) say.push((x.gone.length === 1 ? "1 task that you added since then goes: " : x.gone.length + " tasks that you added since then go: ") + some(x.gone) + ".");
    return say.length ? say : ["The tasks, their order and their dates are the same as now."];
  }
  /** What belongs to the days since then stays: finished sessions and events (swapPlan), the record of the days, and newer notes. */
  function goBack(plan, name, edit) {
    var own = !edit && !$("versionSettings").checked ? "" : state.apart ? "apart" : "all";
    Object.keys(state.history).forEach(function (d) { plan.history[d] = S.clone(state.history[d]); });
    if (state.notesMt > plan.notesMt) { plan.notes = state.notes; plan.notesMt = state.notesMt; }
    plan.dirty = plan.dirty || plan.rules.auto;
    $("versionsDialog").close();
    swapPlan(plan, edit ? "The plan is as it was before “" + name + "”" : "You are back at “" + name + "”", own, "going back to “" + name + "”");
    renderPlanner();
  }
  $("versionForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("versionName").value.trim() || "My version";
    kept.keep(state, "own", name, todayISO(), Date.now()).then(function () {
      $("versionName").value = "";
      toast("Saved the version “" + name + "”");
      return renderVersions();
    }).catch(function (err) { toast("Could not save the version: " + err.message); });
  });
  $("versionCloud").addEventListener("toggle", function () {
    var mine = cloud, id = state.planId;
    if (!this.open || !mine || !mine.vault) return;
    fill("cloudList", [el("p", { class: "muted" }, "Loading…")]);
    mine.vault.history(mine.file(id)).then(function (all) {
      fill("cloudList", all.length < 2 ? [el("p", { class: "muted" }, "No earlier versions yet. Every change you make is kept from now on.")] :
        all.slice(1).map(function (v) { return versionRow(moment(v.at), "", function () { return mine.vault.readOld(mine.file(id), v.id); }); }));
    }).catch(function (err) { fill("cloudList", [el("p", { class: "muted" }, err.message)]); });
  });
  function forcePush() {
    if (!cloud || !cloud.ready) return toast("Connect first");
    cloud.get(state.planId).then(function (remote) {
      state.rev = Math.max(state.rev, remote && remote.rev || 0) + 1;
      state.updatedAt = Date.now();
      persist();
      return push();
    }).catch(syncError("Push failed"));
  }
  function forcePull() {
    if (!cloud || !cloud.ready) return toast("Connect first");
    pull().then(function (found) { toast(found ? "Up to date with the cloud" : "This plan is not in the cloud yet"); }).catch(syncError("Pull failed"));
  }
  function disconnectSync() {
    flush();
    if (cloud && cloud.vault) cloud.vault.forget();
    stopSync();
    try { localStorage.removeItem(SYNC_CFG_KEY); } catch (e) {}
    setSyncUI("On this device", "badge-info", "Not connected. Your plans are saved on this device only.");
  }

  window.addEventListener("beforeunload", function (e) { if (unsaved) e.preventDefault(); });
  // iOS Safari suspends background tabs: push before going away, check the server on return.
  function flush() { shareNow(); if (pushTimer) push(); }
  var lastWake = 0;
  function wake() {
    renderBanners();
    if (!cloud) return newDay();
    if (!navigator.onLine || cloud.fresh && Date.now() - lastWake < 1500) return;
    lastWake = Date.now();
    if (!cloud.ready) return startSync(cloud.again());
    refresh().catch(function (err) { console.warn("Wake check failed", err); });
  }
  window.addEventListener("pagehide", function () { flush(); files.flush(); });
  document.addEventListener("visibilitychange", function () { if (document.hidden) { flush(); files.flush(); if (cloud) cloud.fresh = false; } else wake(); });
  window.addEventListener("focus", wake);
  window.addEventListener("online", wake);
  window.addEventListener("offline", function () { if (cloud) { cloud.fresh = false; showOffline(); } });
  // Two tabs on one device: take over what the other tab saved.
  window.addEventListener("storage", function (e) {
    if (e.key !== lib.key(state.planId) || !e.newValue) return;
    whenIdle(function () {
      try { var other = readPlan(state.planId); if (other && other.rev >= state.rev) { state = other; seen = F.look(state); renderAll(); } } catch (err) {}
    });
  });

  // --- Start-of-session notifications: this device only, while the app is open ---
  function notifyOn() { try { return localStorage.getItem(NOTIFY_KEY) === "1" && Notification.permission === "granted"; } catch (e) { return false; } }
  function setNotify(on) { try { localStorage.setItem(NOTIFY_KEY, on ? "1" : "0"); } catch (e) {} $("notifyToggle").checked = notifyOn(); }
  $("notifyToggle").addEventListener("change", function () {
    if (!this.checked) return setNotify(false);
    if (!("Notification" in window)) { setNotify(false); return toast("Not supported here. On iPhone, add the app to the Home Screen first"); }
    Notification.requestPermission().then(function (p) {
      setNotify(p === "granted");
      if (p !== "granted") toast("Notifications are blocked in your browser settings");
    });
  });
  var lastTick = nowMin();
  function notify(title, text, tag) {
    navigator.serviceWorker.ready.then(function (reg) { return reg.showNotification(title, { body: text, icon: "icon.svg", tag: tag }); }).catch(function () {});
  }
  function notifyStarts() {
    var now = nowMin(), day = state.schedule.find(function (d) { return d.date === todayISO(); });
    if (notifyOn()) {
      var routines = R.busy(todayISO(), state.rules).filter(function (x) { return R.status(x.routine, todayISO()) !== 1; })
        .map(function (x) { return { id: x.routine.id, title: x.routine.title, track: "Routine", at: x.start, dur: x.routine.dur }; });
      (day ? day.slots : []).concat(routines).forEach(function (s) {
        if (s.done || s.at <= lastTick || s.at > now) return;
        notify(s.title, range(s) + ", " + s.track, s.id);
      });
      state.rules.habits.forEach(function (h) { // half an hour before it usually happens, when there is still time to do something else
        var usual = h.show && H.pattern(h, todayISO()).time, at = usual ? (usual.from + 1410) % 1440 : -1;
        if (at > lastTick && at <= now) notify(h.title, "It often happens from " + E.fmtTime(usual.from) + "." + (h.instead ? " Instead: " + h.instead : ""), h.id);
      });
    }
    lastTick = now;
  }

  // Keep "now", missed sessions and the date current while the app stays open.
  setInterval(function () {
    showTheme(); // "dark after sunset" follows the clock
    notifyStarts();
    newDay();
    renderBanners();
    renderToday();
    if (view !== "list") renderSchedule();
  }, 30000);
  window.matchMedia("(max-width: 640px)").addEventListener("change", function () { calStart = ""; renderSchedule(); });

  // --- Start ---
  showTheme();
  try {
    if (["day", "month", "list", "review"].indexOf(localStorage.getItem(VIEW_KEY)) !== -1) view = localStorage.getItem(VIEW_KEY);
    $("notifyToggle").checked = notifyOn();
    var saved = JSON.parse(localStorage.getItem(SYNC_CFG_KEY));
    if (saved && saved.github) startSync(githubSync());
    else if (saved) {
      $("firebaseCfgInput").value = JSON.stringify(saved.cfg, null, 2);
      $("syncRoomInput").value = saved.room || "";
      if (saved.cfg && saved.room) startSync(firebaseSync(saved.cfg, saved.room));
    }
  } catch (e) {}
  readCarried();
  if (settle()) save(); else persist();
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  address();
  showScreen(location.hash);
  renderAll();
  share();
  keepDay();
  newDay();
  kept.tidy(Object.keys(lib.index().plans).filter(function (id) { return !lib.index().plans[id].deleted; }), Date.now() - 60 * 864e5).catch(function () {});
  if (files.supported) files.restore(allPlans).catch(filesFailed);
  else {
    $("filesChoose").hidden = true;
    $("filesStatus").textContent = "This browser cannot save to a folder; that needs Edge or Chrome on a computer. Your progress here still reaches those files through sync.";
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(function (e) { console.warn("Offline mode unavailable", e); });
  }
})();
