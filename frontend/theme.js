/* Light or dark. Loaded in the head, before anything is drawn, so that the page never flashes in the wrong colours.
 * The choice is "auto" (same as the device), "light", "dark" or "sun" (dark from sunset to sunrise). */
window.PlannerTheme = (function () {
  var KEY = "study_planner_theme", SUN = "time_planner_sun"; // "rise,set" of the last day the app was open, in minutes
  var root = document.documentElement, device = window.matchMedia("(prefers-color-scheme: light)");
  var onHomeScreen = !!navigator.standalone; // only iPhone and iPad have this; the clock is always white there, see styles.css
  if (onHomeScreen) root.classList.add("home-screen");

  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }

  function choice() {
    var c = read(KEY);
    if (["auto", "light", "dark", "sun"].indexOf(c) !== -1) return c;
    c = read("time_planner_plans") ? "dark" : "auto"; // the app was always dark before there was a choice
    write(KEY, c);
    return c;
  }
  function isLight() {
    var c = choice();
    if (c === "light" || c === "dark") return c === "light";
    if (c === "sun") {
      var sun = (read(SUN) || "360,1080").split(",").map(Number), d = new Date(), now = d.getHours() * 60 + d.getMinutes();
      return now >= sun[0] && now < sun[1];
    }
    return device.matches;
  }
  function apply() {
    var light = isLight(), meta = document.querySelector("meta[name=theme-color]");
    root.dataset.theme = light ? "light" : "dark";
    if (meta) meta.content = light && !onHomeScreen ? "#edf1f3" : "#0c0d0f"; // the page colour, so that the phone's status bar belongs to it
    return light;
  }
  function set(c) { write(KEY, c); return apply(); }
  function sun(rise, sets) {
    var v = Math.round(rise) + "," + Math.round(sets);
    if (read(SUN) !== v) write(SUN, v);
  }

  apply();
  if (device.addEventListener) device.addEventListener("change", apply);
  window.addEventListener("beforeprint", function () { root.dataset.theme = "light"; }); // paper is white
  window.addEventListener("afterprint", apply);
  return { choice: choice, set: set, apply: apply, sun: sun };
})();
