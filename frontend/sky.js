/* The sky over a day, as a CSS gradient: night, dawn at Fajr, daylight, sunset at Maghrib, dark again after Isha.
 * It follows the real times of the date and place. Pure functions, no DOM. */
window.PlannerSky = (function () {
  var NIGHT = "#0e1531", DAWN = "#232c5f";

  /** The colours of one date: [minute, colour], in order. */
  function stops(iso, set) {
    var t = window.PlannerPrayer.sun(iso, set);
    return [
      [t.fajr - 45, NIGHT], [t.fajr, DAWN], [(t.fajr + t.rise) / 2, "#64528c"], [t.rise - 6, "#cf7b78"], [t.rise + 18, "#f0ae72"], [t.rise + 75, "#a5cde0"],
      [t.dhuhr, "#5fabd6"], [t.asr, "#78b9d8"], [t.maghrib - 60, "#e6c380"], [t.maghrib - 4, "#e78c55"], [t.maghrib + 20, "#a75d7d"], [(t.maghrib + t.isha) / 2 + 8, "#4a437f"], [t.isha, DAWN], [t.isha + 45, NIGHT]
    ];
  }

  /** A gradient for the minutes from lo to hi of a date; both may lie beyond midnight. `angle` "90deg" runs left to right. */
  function gradient(iso, set, lo, hi, angle) {
    var E = window.PlannerEngine, list = [];
    [-1, 0, 1].forEach(function (off) {
      if (hi < off * 1440 || lo > (off + 1) * 1440) return;
      stops(E.addDays(iso, off), set).forEach(function (s) { list.push([s[0] + off * 1440, s[1]]); });
    });
    return "linear-gradient(" + (angle || "90deg") + "," + list.map(function (s) { return s[1] + " " + Math.round((s[0] - lo) / (hi - lo) * 1000) / 10 + "%"; }).join(",") + ")";
  }

  /** The colour of the sky at one minute of a date. */
  function colorAt(iso, set, minute) {
    var E = window.PlannerEngine, off = Math.floor(minute / 1440), m = minute - off * 1440, list = stops(E.addDays(iso, off), set);
    var i = list.findIndex(function (s) { return s[0] > m; });
    if (i < 1) return list[i === 0 ? 0 : list.length - 1][1];
    var a = list[i - 1], b = list[i], part = (m - a[0]) / (b[0] - a[0]);
    return "#" + [1, 3, 5].map(function (k) {
      var x = parseInt(a[1].substr(k, 2), 16), y = parseInt(b[1].substr(k, 2), 16);
      return ("0" + Math.round(x + (y - x) * part).toString(16)).slice(-2);
    }).join("");
  }

  /** Where the sun or the moon stands at a minute: { day: true for the sun, height: 0 at the horizon to 1 at the top }. */
  function light(iso, set, minute) {
    var E = window.PlannerEngine, off = Math.floor(minute / 1440), t = window.PlannerPrayer.sun(E.addDays(iso, off), set), m = minute - off * 1440;
    var day = m >= t.rise && m < t.maghrib, night = 1440 - (t.maghrib - t.rise);
    var part = day ? (m - t.rise) / (t.maghrib - t.rise) : (m >= t.maghrib ? m - t.maghrib : m + 1440 - t.maghrib) / night;
    return { day: day, height: Math.sin(Math.PI * Math.min(1, Math.max(0, part))) };
  }

  return { gradient: gradient, colorAt: colorAt, light: light, stops: stops };
})();
