const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
global.window = global.window || {};
require("../frontend/vault.js");
const V = window.PlannerVault;

/** A pretend GitHub that keeps files, versions and commits, and refuses outdated saves like the real one. */
function github() {
  const g = { files: {}, blobs: {}, commits: [], priv: true, token: "k", down: false, stale: null, bodies: [] };
  const reply = (status, body) => ({ ok: status < 300, status, headers: new Headers(), json: async () => body });
  g.http = async (url, o) => {
    if (g.down) throw new TypeError("network");
    const u = new URL(url), p = decodeURIComponent(u.pathname.replace("/repos/me/data", ""));
    if (o.headers.Authorization !== "Bearer " + g.token) return reply(401);
    if (p === "") return reply(200, { private: g.priv, permissions: { push: true } });
    if (p === "/contents/data") {
      if (g.stale) { const s = g.stale; g.stale = null; return reply(200, s); }
      const all = g.listing();
      return all.length ? reply(200, all) : reply(404);
    }
    if (p.startsWith("/git/blobs/")) return reply(200, { content: g.blobs[p.slice(11)].replace(/.{60}/g, "$&\n") });
    if (p === "/commits") return reply(200, g.commits.filter((c) => c.path === u.searchParams.get("path")).reverse());
    const name = p.slice("/contents/data/".length);
    if (o.method === "GET") return reply(200, { content: g.blobs[g.commits.find((c) => c.sha === u.searchParams.get("ref")).blob] });
    const body = JSON.parse(o.body);
    if (g.files[name] !== body.sha) return reply(g.files[name] && !body.sha ? 422 : 409);
    const sha = crypto.randomUUID();
    g.bodies.push(o.body);
    g.blobs[sha] = body.content;
    g.files[name] = sha;
    g.commits.push({ sha: "c" + g.commits.length, path: "data/" + name, blob: sha, commit: { committer: { date: "2027-01-0" + Math.min(9, g.commits.length + 1) + "T10:00:00Z" } } });
    return reply(200, { content: { sha } });
  };
  g.listing = () => Object.entries(g.files).map(([name, sha]) => ({ name, sha, type: "file" }));
  return g;
}
const device = () => { let v; return { get: async () => v, set: async (x) => { v = x; }, clear: async () => { v = undefined; } }; };
const code = (c) => (e) => { assert.equal(e.code, c, e.message); return true; };
const PASS = "correct horse battery";
async function first(g, d = device()) {
  const a = V.create(d, g.http);
  assert.equal(await a.look("https://github.com/me/data", " k "), "new");
  await a.connect(PASS);
  return a;
}

test("vault: a second device reads what the first one wrote, and GitHub sees nothing readable", async () => {
  const g = github(), d = device(), a = await first(g, d);
  assert.equal(await a.read("p-1"), null);
  await a.write("p-1", { title: "Secret plan ✓" });
  assert.ok(!g.bodies.some((b) => /Secret/.test(b) || /Secret/.test(Buffer.from(JSON.parse(b).content, "base64").toString("latin1"))));
  const b = V.create(device(), g.http), setup = await a.code();
  assert.ok(!Buffer.from(setup.slice(4), "base64").toString().includes('"k"'), "the GitHub key is not readable in the setup code");
  await assert.rejects(b.useCode(setup, "wrong passcode"), code("passcode"));
  await assert.rejects(b.useCode(setup.slice(0, 60), PASS), code("code"));
  await b.useCode(setup, PASS);
  assert.deepEqual(await b.changes(), ["p-1"]);
  assert.deepEqual(await b.read("p-1"), { title: "Secret plan ✓" });
  assert.deepEqual(await b.changes(), []);
  const again = V.create(d, g.http); // the same device after a restart
  assert.equal(await again.resume(), true);
  assert.deepEqual(await again.read("p-1"), { title: "Secret plan ✓" });
  await again.forget();
  assert.equal(await V.create(d, g.http).resume(), false);
});

test("vault: the slower of two devices gets a conflict and nothing is overwritten", async () => {
  const g = github(), a = await first(g);
  await a.write("p-1", { n: 1 });
  const b = V.create(device(), g.http);
  assert.equal(await b.look("me/data", "k"), "existing");
  await assert.rejects(b.connect("not the passcode"), code("passcode"));
  await b.connect(PASS);
  await assert.rejects(b.write("p-1", { n: 9 }), code("conflict"), "never read, so it must not replace it");
  await b.read("p-1");
  await b.write("p-1", { n: 2 });
  await assert.rejects(a.write("p-1", { n: 3 }), code("conflict"));
  assert.deepEqual(await a.read("p-1"), { n: 2 });
  await a.write("p-1", { n: 4 });
  assert.deepEqual(await b.read("p-1"), { n: 4 });
});

test("vault: an outdated answer from GitHub is not taken for a change", async () => {
  const g = github(), a = await first(g);
  await a.write("p-1", { n: 1 });
  const before = g.listing();
  await a.write("p-1", { n: 2 });
  g.stale = before;
  assert.deepEqual(await a.changes(), []);
  g.stale = before;
  assert.deepEqual(await a.read("p-1"), { n: 2 });
  await a.write("p-1", { n: 3 });
});

test("vault: earlier versions can be read", async () => {
  const g = github(), a = await first(g);
  for (const n of [1, 2, 3]) await a.write("p-a b/ü", { n });
  const old = await a.history("p-a b/ü");
  assert.equal(old.length, 3);
  assert.ok(old[0].at > old[2].at);
  assert.deepEqual(await a.readOld("p-a b/ü", old[2].id), { n: 1 });
});

test("vault: clear errors instead of silent damage", async () => {
  const g = github(), v = () => V.create(device(), g.http);
  await assert.rejects(v().look("nonsense", "k"), code("repo"));
  await assert.rejects(v().look("me/data", "expired"), code("key"));
  g.priv = false;
  await assert.rejects(v().look("me/data", "k"), code("public"));
  g.priv = true;
  const short = v();
  await short.look("me/data", "k");
  await assert.rejects(short.connect("short"), code("short"));
  assert.deepEqual(g.files, {});
  const a = await first(g);
  await a.write("index", { plans: {} });
  g.down = true;
  await assert.rejects(a.changes(), code("offline"));
  g.down = false;
  g.files["p-1.bin"] = g.files["index.bin"]; // one file passed off as another
  await assert.rejects(a.read("p-1"), code("damaged"));
  delete g.files["key.json"];
  await assert.rejects(v().look("me/data", "k"), code("lost"));
  await assert.rejects(a.changes(), code("lost"));
});
