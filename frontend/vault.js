/* Encrypted copies of the plans in a private GitHub repository. GitHub only ever receives scrambled files.
 * data/key.json holds the data key, locked with the passcode; every other file is AES-GCM over gzipped JSON.
 * Knows nothing about plans: it reads and writes named JSON values and reports conflicts. Merging is up to the caller. */
window.PlannerVault = (function () {
  var API = "https://api.github.com", APP = "planner1/", CODE = "TP1.", ROUNDS = 600000;
  var te = new TextEncoder(), td = new TextDecoder();

  function fail(code, message) { var e = new Error(message); e.code = code; return e; }

  // --- Bytes and encryption ---
  function toB64(u) {
    var s = "";
    for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  }
  function fromB64(s) { return Uint8Array.from(atob(s.replace(/\s/g, "")), function (c) { return c.charCodeAt(0); }); }
  function through(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function aes(raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]); } // false: the key can never be read back out
  /** The label is part of the seal, so one file cannot be passed off as another. */
  function seal(key, bytes, label) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: te.encode(APP + label) }, key, bytes).then(function (c) {
      var out = new Uint8Array(12 + c.byteLength);
      out.set(iv);
      out.set(new Uint8Array(c), 12);
      return out;
    });
  }
  function unseal(key, b, label) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12), additionalData: te.encode(APP + label) }, key, b.subarray(12)).then(function (x) { return new Uint8Array(x); });
  }
  function fromPass(pass, salt, rounds) {
    return crypto.subtle.importKey("raw", te.encode(pass.normalize("NFC")), "PBKDF2", false, ["deriveKey"]).then(function (k) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: rounds }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function makeLock(pass) {
    var raw = crypto.getRandomValues(new Uint8Array(32)), salt = crypto.getRandomValues(new Uint8Array(16));
    return fromPass(pass, salt, ROUNDS).then(function (k) { return seal(k, raw, "key"); }).then(function (sealed) {
      return { v: 1, rounds: ROUNDS, salt: toB64(salt), key: toB64(sealed) };
    });
  }
  function openLock(lock, pass) {
    if (!lock || lock.v !== 1 || !(lock.rounds >= 100000 && lock.rounds <= 5000000)) return Promise.reject(fail("format", "The lock file is damaged or from a newer version."));
    return fromPass(pass, fromB64(lock.salt), lock.rounds).then(function (k) { return unseal(k, fromB64(lock.key), "key"); })
      .then(aes, function () { throw fail("passcode", "Wrong passcode."); });
  }

  // --- This device: IndexedDB can hold a key that scripts cannot read ---
  function browserStore() {
    function run(mode, fn) {
      return new Promise(function (resolve, reject) {
        var open = indexedDB.open("time-planner-vault", 1);
        open.onupgradeneeded = function () { open.result.createObjectStore("kv"); };
        open.onerror = function () { reject(open.error); };
        open.onsuccess = function () {
          var tx = open.result.transaction("kv", mode), req = fn(tx.objectStore("kv"));
          tx.oncomplete = function () { open.result.close(); resolve(req.result); };
          tx.onerror = tx.onabort = function () { open.result.close(); reject(tx.error); };
        };
      });
    }
    return {
      get: function () { return run("readonly", function (s) { return s.get("device"); }); },
      set: function (v) { return run("readwrite", function (s) { return s.put(v, "device"); }); },
      clear: function () { return run("readwrite", function (s) { return s.delete("device"); }); }
    };
  }

  /** device: { get, set, clear } for one value; http: like fetch. Both are only passed in tests. */
  function create(device, http) {
    device = device || browserStore();
    http = http || function (url, options) { return fetch(url, options); };
    var repo = "", token = "", key = null, lock = null;
    var listed = {}, seen = {}, older = {}; // file name -> version: on GitHub, last read or written here, and before that
    var queue = Promise.resolve();

    function inLine(fn) { var p = queue.then(fn); queue = p.catch(function () {}); return p; }

    function call(method, path, body) {
      var text = body && JSON.stringify(body);
      return http(API + "/repos/" + repo + path, {
        method: method, cache: "no-store", body: text, signal: AbortSignal.timeout(20000),
        keepalive: !!text && text.length < 60000 && typeof document !== "undefined" && document.hidden, // lets the last save finish while the app closes
        headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" }
      }).catch(function () { throw fail("offline", "GitHub is not answering. Check your connection."); }).then(function (r) {
        if (r.ok) return r.json();
        if (r.status === 401) throw fail("key", "GitHub did not accept the key. It may have expired: make a new one and connect again.");
        if (r.status === 404) throw fail("missing", "GitHub could not find that repository, or the key does not cover it.");
        if (r.status === 409 || r.status === 422) throw fail("conflict", "Another device saved at the same moment.");
        if (r.status === 429 || r.status === 403 && (r.headers.get("x-ratelimit-remaining") === "0" || r.headers.get("retry-after"))) throw fail("busy", "GitHub asks for a pause. Saving continues in a few minutes.");
        if (r.status === 403) throw fail("denied", "The key is not allowed to do that. It needs “Contents: Read and write”.");
        throw fail("server", "GitHub had a problem (" + r.status + ").");
      });
    }
    function checkRepo() {
      return call("GET", "").then(function (r) {
        if (r.private !== true) throw fail("public", "That repository is public. Make it private first.");
        if (r.permissions && !r.permissions.push) throw fail("denied", "The key can only read. It needs “Contents: Read and write”.");
      });
    }
    function list() {
      return call("GET", "/contents/data").catch(function (e) {
        if (e.code !== "missing") throw e;
        return checkRepo().then(function () { return []; }); // a new repository has no data folder yet
      }).then(function (files) {
        listed = {};
        files.forEach(function (f) { if (f.type === "file") listed[f.name] = f.sha; });
      });
    }
    function blob(sha) { return call("GET", "/git/blobs/" + sha).then(function (b) { return fromB64(b.content); }); }
    function put(file, bytes, sha) {
      var body = { message: "Update " + (file === "key.json" ? "key" : file === "index.bin" ? "index" : "plan"), content: toB64(bytes) };
      if (sha) body.sha = sha;
      return call("PUT", "/contents/data/" + encodeURIComponent(file), body).then(function (r) { return r.content.sha; });
    }
    function decode(name, bytes) {
      return unseal(key, bytes, name).then(function (b) { return through(b, new DecompressionStream("gzip")); }).then(function (b) { return JSON.parse(td.decode(b)); })
        .catch(function () { throw fail("damaged", "A file on GitHub could not be opened. It was damaged, or locked with another key."); });
    }
    /** GitHub can briefly answer with the version before our own last save; that is not news. */
    function news(file) { return !!listed[file] && listed[file] !== seen[file] && !(older[file] || {})[listed[file]]; }
    function remember(file, sha) {
      if (seen[file] && seen[file] !== sha) (older[file] = older[file] || {})[seen[file]] = true;
      seen[file] = sha;
    }
    function tidy(text) {
      var m = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(text.trim());
      if (!m) throw fail("repo", "Write the repository as yourname/planner-data.");
      return m[1] + "/" + m[2];
    }
    function reset() { listed = {}; seen = {}; older = {}; }
    function keep() {
      return seal(key, te.encode(token), "token").then(function (t) { return device.set({ repo: repo, lock: lock, token: t, key: key }); });
    }

    return {
      repo: function () { return repo; },
      /** Opens the connection saved on this device. Resolves to false if there is none. */
      resume: function () {
        return device.get().then(function (d) {
          if (!d) return false;
          repo = d.repo; lock = d.lock; key = d.key;
          return unseal(key, d.token, "token").then(function (t) { token = td.decode(t); reset(); return true; });
        });
      },
      /** Looks at the repository first, so the page can say whether the passcode is new ("new") or already chosen ("existing"). */
      look: function (where, accessKey) {
        return inLine(function () {
          repo = tidy(where);
          token = accessKey.trim();
          if (!token) throw fail("key", "Paste your GitHub key.");
          reset();
          return checkRepo().then(list).then(function () {
            if (!listed["key.json"] && Object.keys(listed).length) throw fail("lost", "This repository has plan files but no lock file. Restore “data/key.json” on GitHub first.");
            if (!listed["key.json"]) { lock = null; return "new"; }
            return blob(listed["key.json"]).then(function (b) { lock = JSON.parse(td.decode(b)); return "existing"; });
          });
        });
      },
      /** After look(): locks a new repository with the passcode, or opens an existing one. */
      connect: function (pass) {
        return inLine(function () {
          if (!lock && pass.length < 10) throw fail("short", "Use at least 10 characters for the passcode.");
          var ready = lock ? Promise.resolve() : makeLock(pass).then(function (l) { return put("key.json", te.encode(JSON.stringify(l))).then(function () { lock = l; }); });
          return ready.then(function () { return openLock(lock, pass); }).then(function (k) { key = k; return keep(); });
        });
      },
      /** Everything another device needs except the passcode. The GitHub key inside is encrypted. */
      code: function () {
        return device.get().then(function (d) { return CODE + toB64(te.encode(JSON.stringify({ r: d.repo, l: d.lock, t: toB64(d.token) }))); });
      },
      useCode: function (text, pass) {
        return inLine(function () {
          var j;
          try { j = JSON.parse(td.decode(fromB64(text.trim().slice(CODE.length)))); if (text.trim().indexOf(CODE) !== 0 || !j.r || !j.t) throw 0; }
          catch (e) { throw fail("code", "That setup code is not complete. Copy it again."); }
          return openLock(j.l, pass).then(function (k) {
            repo = tidy(j.r); lock = j.l; key = k;
            return unseal(k, fromB64(j.t), "token");
          }).then(function (t) { token = td.decode(t); reset(); return checkRepo(); }).then(keep);
        });
      },
      /** Names whose newest version has not been read here yet. */
      changes: function () {
        return inLine(function () {
          return list().then(function () {
            if (!listed["key.json"] && !Object.keys(older).length && !Object.keys(seen).length) return checkRepo();
            if (!listed["key.json"]) throw fail("lost", "The files on GitHub are gone. Your plans on this device are safe; disconnect and connect again to store them again.");
          }).then(function () {
            return Object.keys(listed).filter(function (f) { return /\.bin$/.test(f) && news(f); }).map(function (f) { return f.slice(0, -4); });
          });
        });
      },
      /** The newest value, or null if there is none. */
      read: function (name) {
        return inLine(function () {
          var file = name + ".bin";
          return list().then(function () {
            var sha = (older[file] || {})[listed[file]] ? seen[file] : listed[file] || seen[file];
            if (!sha) return null;
            return blob(sha).then(function (b) { return decode(name, b); }).then(function (value) { remember(file, sha); return value; });
          });
        });
      },
      /** Fails with code "conflict" when the newest version on GitHub is not the one last read here. */
      write: function (name, value) {
        var file = name + ".bin", text = JSON.stringify(value); // copied now: the caller may change it while it waits in line
        return inLine(function () {
          return through(te.encode(text), new CompressionStream("gzip")).then(function (z) { return seal(key, z, name); })
            .then(function (b) { return put(file, b, seen[file]); }).then(function (sha) { remember(file, sha); });
        });
      },
      /** Earlier versions of a value, newest first: [{ id, at }]. */
      history: function (name) {
        return inLine(function () {
          return call("GET", "/commits?per_page=50&path=" + encodeURIComponent("data/" + name + ".bin")).then(function (all) {
            return all.map(function (c) { return { id: c.sha, at: Date.parse(c.commit.committer.date) }; });
          });
        });
      },
      readOld: function (name, id) {
        return inLine(function () {
          return call("GET", "/contents/data/" + encodeURIComponent(name + ".bin") + "?ref=" + id).then(function (f) { return decode(name, fromB64(f.content)); });
        });
      },
      forget: function () {
        inLine(function () { key = null; token = ""; reset(); }); // after a save that is still on its way
        return device.clear();
      }
    };
  }

  return { create: create };
})();
