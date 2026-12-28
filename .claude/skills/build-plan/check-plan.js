/* Checks a plan file: node check-plan.js plan.json. Exits with 1 if it finds a problem. */
const fs = require("fs"), path = require("path");
global.window = {};
for (const f of ["prayer", "days", "routines", "scheduler", "store", "shared"]) require(path.join(__dirname, "../../../frontend", f + ".js"));
const E = window.PlannerEngine, S = window.PlannerStore;

const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const today = new Date().toLocaleDateString("sv"); // YYYY-MM-DD
const plan = S.normalize(raw, today), problems = [], credit = {}, story = {}, order = [];
plan.queue.forEach((q) => { story[q.id] = q.storyId; });
if ((raw.queue || []).length !== plan.queue.length) problems.push("some tasks were dropped as invalid");

let lastEnd = 0;
plan.schedule.forEach((day) => {
  const base = E.isoToDate(day.date).getTime() / 60000;
  E.sortSlots(day.slots);
  day.slots.forEach((s) => {
    const where = day.date + " " + E.fmtTime(s.at) + " " + s.title;
    if (base + s.at < lastEnd - 60) problems.push("overlap: " + where); // an hour of slack for clock changes across midnight
    else if (s !== day.slots[0] && base + s.at < lastEnd) problems.push("overlap: " + where);
    lastEnd = Math.max(lastEnd, base + s.at + s.dur);
    if (!s.done && !s.pinned && E.blocksFor(day.date, plan.rules).some((b) => s.at < b.end && s.at + s.dur > b.start)) problems.push("in busy time: " + where);
    if (!s.itemId) return;
    credit[s.itemId] = (credit[s.itemId] || 0) + s.credit;
    if (order.at(-1) !== story[s.itemId]) order.push(story[s.itemId]);
  });
});
plan.queue.forEach((q) => { if ((credit[q.id] || 0) < q.min1x - 3) problems.push("not fully planned: " + q.title); });

const name = (id) => (plan.stories.find((s) => s.id === id) || { title: "(no story)" }).title;
console.log(plan.rules.name + " | " + plan.rules.mode + " | " + plan.queue.length + " tasks | " + plan.schedule.reduce((n, d) => n + d.slots.length, 0) + " sessions");
plan.stories.forEach((s) => {
  const p = S.storyProgress(plan, s.id);
  console.log("  " + s.title + ": finishes " + (p.finish || "(done)") + (s.due ? ", due " + s.due : ""));
});
console.log("Order in which stories first appear: " + [...new Set(order)].map(name).join(" > "));
console.log("Late: " + E.lateItems(plan.schedule, S.planQueue(plan)).length);
console.log(problems.length + " problems");
problems.slice(0, 20).forEach((p) => console.log("  " + p));
process.exit(problems.length ? 1 : 0);
