/* What a change does to a plan: which sessions move, when it ends then, what would be lost, and what to call it.
 * It compares the plan before and after, so what the app says about a change is never a guess. Pure functions. */
window.PlannerChanges = (function () {
  var FIELDS = { min1x: "Length", title: "Name", priority: "Priority", due: "Due date", from: "Start date", track: "Category", kind: "Type", link: "Link", note: "Note", firm: "Deadline", color: "Colour", storyId: "Goal" };
  var RULES = { week: "Free hours", prayer: "Prayer times", speed: "Pace", breakMin: "Break", minChunk: "Shortest session", maxChunk: "Longest session", mode: "Order of work", auto: "Automatic updates",
    defaultMin: "Usual length", minPerPage: "Minutes per page", weekStart: "Start of the week", learn: "Learning", autoDates: "Automatic due dates", alertMin: "Reminder" };
  var LATER = 7; // days; an end that moves by less is not worth a question

  function open(state, from) {
    var out = [];
    state.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.itemId && !s.done && d.date >= from) out.push({ date: d.date, slot: s }); }); });
    return out;
  }
  function last(list) { return list.length ? list[list.length - 1].date : ""; }
  function days(a, b) { var E = window.PlannerEngine; return Math.round((E.isoToDate(b) - E.isoToDate(a)) / 864e5); }

  /**
   * { total, moved: open sessions that no longer stand where they were, end, wasEnd: day of the last one, later: days that it
   * moves, late: titles whose due date is missed now but was not before, lost: titles of tasks and goals that are gone with open work }
   */
  function effect(before, after, today) {
    var A = window.PlannerAdapt, was = open(before, today), now = open(after, today), there = {}, tasks = {}, stories = {}, missed = {}, working = {};
    now.forEach(function (x) { there[x.slot.itemId + " " + x.date + " " + x.slot.at] = true; });
    before.schedule.forEach(function (d) { d.slots.forEach(function (s) { if (s.itemId && !s.done) working["$" + s.itemId] = true; }); });
    after.queue.forEach(function (q) { tasks["$" + q.id] = true; });
    after.stories.forEach(function (s) { stories["$" + s.id] = true; });
    A.late(before).forEach(function (x) { missed["$" + x.id] = true; });
    var end = last(now), wasEnd = last(was);
    return {
      total: was.length, moved: was.filter(function (x) { return !there[x.slot.itemId + " " + x.date + " " + x.slot.at]; }).length,
      end: end, wasEnd: wasEnd, later: end && wasEnd ? days(wasEnd, end) : 0,
      late: A.late(after).filter(function (x) { return !missed["$" + x.id]; }).map(function (x) { return x.title; }),
      lost: before.stories.filter(function (s) { return !stories["$" + s.id]; }).map(function (s) { return s.title; })
        .concat(before.queue.filter(function (q) { return !tasks["$" + q.id] && working["$" + q.id]; }).map(function (q) { return q.title; }))
    };
  }
  /** Whether to show it before it is saved. all: also when nothing is lost but the plan ends much later or misses a due date. */
  function big(fx, all) { return fx.lost.length > 1 || (!!all && (fx.later >= LATER || fx.late.length > 0)); }

  /** What changed, as a short sentence for a message and the list of changes; "" if nothing did. */
  function name(before, after) {
    var F = window.PlannerShared, a = F.facts(before), b = F.facts(after), said = [];
    function list(state, key) { return state.rules[key] || []; }
    Object.keys(Object.assign({}, a, b)).forEach(function (k) {
      if (F.text(a[k]) === F.text(b[k])) return;
      var type = k.slice(0, k.indexOf(":")), x = b[k] || a[k], id = k.slice(type.length + 1), title = x && (x.title || x.name);
      var how = !a[k] ? " added" : !b[k] ? " removed" : " changed";
      if (type === "done") return;
      if (type === "rule") return said.push((RULES[id] || "Setting") + how);
      if (type === "day") return said.push("Hours of one day" + how);
      var field = how === " changed" && Object.keys(FIELDS).find(function (f) { return F.text(a[k][f]) !== F.text(b[k][f]); });
      said.push((field && field !== "title" && (type === "task" || type === "story") ? FIELDS[field] + " of “" + title + "”" : "“" + (title || "Busy time") + "”") + how);
    });
    if (before.rules.name !== after.rules.name) said.push("Plan name changed");
    if (before.rules.startDate !== after.rules.startDate) said.push("Start date changed");
    if (F.text(list(before, "categories")) !== F.text(list(after, "categories"))) said.push("Categories changed");
    function order(state) { return state.queue.concat(state.stories).map(function (x) { return x.id; }).join(); }
    if (!said.length && order(before) !== order(after)) said.push("Order of the tasks changed");
    return said.length ? said[0] + (said.length > 1 ? ", and " + (said.length - 1) + " more" : "") : "";
  }

  /** The settings that differ, by name: what going back changes besides the tasks. */
  function settings(now, then) {
    var F = window.PlannerShared, a = F.facts(now), b = F.facts(then), out = [];
    function say(x) { if (out.indexOf(x) === -1) out.push(x); }
    Object.keys(Object.assign({}, a, b)).forEach(function (k) {
      var type = k.slice(0, k.indexOf(":"));
      if (F.text(a[k]) === F.text(b[k])) return;
      if (type === "rule") say(RULES[k.slice(5)] || "Settings");
      else if (type === "day") say("Hours of single days");
      else if (type === "period") say("Holidays and leave");
      else if (type === "block") say("Busy times");
      else if (type === "routine") say("Routines");
    });
    return out;
  }

  return { effect: effect, big: big, name: name, settings: settings };
})();
