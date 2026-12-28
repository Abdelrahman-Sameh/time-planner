/* Prayer times, calculated on the device from the sun's position. Pure: no network, DOM or storage.
 * Times are minutes from the date's local midnight and follow the device's time zone, daylight saving included. */
window.PlannerPrayer = (function () {
  /* Sun angles below the horizon for Fajr and Isha; ishaMin = fixed minutes after Maghrib instead. */
  var METHODS = {
    egypt: { label: "Egyptian General Authority of Survey", fajr: 19.5, isha: 17.5 },
    mwl: { label: "Muslim World League", fajr: 18, isha: 17 },
    makkah: { label: "Umm al-Qura, Makkah", fajr: 18.5, ishaMin: 90 },
    karachi: { label: "University of Islamic Sciences, Karachi", fajr: 18, isha: 18 },
    isna: { label: "Islamic Society of North America", fajr: 15, isha: 15 },
    gulf: { label: "Gulf region", fajr: 19.5, ishaMin: 90 },
    kuwait: { label: "Kuwait", fajr: 18, isha: 17.5 },
    qatar: { label: "Qatar", fajr: 18, ishaMin: 90 },
    singapore: { label: "Singapore, Malaysia, Indonesia", fajr: 20, isha: 18 },
    france: { label: "Union of Islamic Organisations of France", fajr: 12, isha: 12 }
  };
  /* [name, latitude, longitude, usual method, time zone] */
  var PLACES = [
    ["Cairo", 30.0444, 31.2357, "egypt", "Africa/Cairo"], ["Alexandria", 31.2001, 29.9187, "egypt", ""],
    ["Makkah", 21.4225, 39.8262, "makkah", ""], ["Riyadh", 24.7136, 46.6753, "makkah", "Asia/Riyadh"],
    ["Dubai", 25.2048, 55.2708, "gulf", "Asia/Dubai"], ["Doha", 25.2854, 51.531, "qatar", "Asia/Qatar"],
    ["Kuwait City", 29.3759, 47.9774, "kuwait", "Asia/Kuwait"], ["Amman", 31.9454, 35.9284, "mwl", "Asia/Amman"],
    ["Istanbul", 41.0082, 28.9784, "mwl", "Europe/Istanbul"], ["Casablanca", 33.5731, -7.5898, "mwl", "Africa/Casablanca"],
    ["Karachi", 24.8607, 67.0011, "karachi", "Asia/Karachi"], ["Kuala Lumpur", 3.139, 101.6869, "singapore", "Asia/Kuala_Lumpur"],
    ["Jakarta", -6.2088, 106.8456, "singapore", "Asia/Jakarta"], ["London", 51.5074, -0.1278, "mwl", "Europe/London"],
    ["Paris", 48.8566, 2.3522, "france", "Europe/Paris"], ["Berlin", 52.52, 13.405, "mwl", "Europe/Berlin"],
    ["New York", 40.7128, -74.006, "isna", "America/New_York"], ["Toronto", 43.6532, -79.3832, "isna", "America/Toronto"]
  ];
  /* before: minutes kept free ahead of the prayer; dur: minutes from its start. Jumu'ah replaces Dhuhr on Fridays. */
  var NAMES = [["fajr", "Fajr"], ["dhuhr", "Dhuhr"], ["jumuah", "Jumu'ah"], ["asr", "Asr"], ["maghrib", "Maghrib"], ["isha", "Isha"]];

  var RAD = Math.PI / 180;
  function sin(d) { return Math.sin(d * RAD); }
  function cos(d) { return Math.cos(d * RAD); }
  function acos(x) { return Math.acos(Math.min(1, Math.max(-1, x))) / RAD; }

  function defaults() {
    var zone = "";
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    var p = PLACES.find(function (x) { return x[4] && x[4] === zone; }) || PLACES[0], times = {};
    NAMES.forEach(function (n) { times[n[0]] = { shift: 0, before: 0, dur: 45 }; });
    times.jumuah = { shift: 0, before: 30, dur: 60 };
    return { on: true, place: p[0], lat: p[1], lng: p[2], method: p[3], asr: "standard", times: times, ramadan: { fajr: 45, maghrib: 30, isha: 75 } };
  }

  /** Declination in degrees and equation of time in minutes, for a moment given in days since J2000. */
  function sun(d) {
    var g = 357.529 + 0.98560028 * d, q = 280.459 + 0.98564736 * d;
    var l = q + 1.915 * sin(g) + 0.02 * sin(2 * g), e = 23.439 - 0.00000036 * d;
    var ra = Math.atan2(cos(e) * sin(l), cos(l)) / RAD;
    var eq = (q - ra) % 360;
    if (eq > 180) eq -= 360;
    if (eq < -180) eq += 360;
    return { dec: Math.asin(sin(e) * sin(l)) / RAD, eq: eq * 4 };
  }

  /** Calculated times without the user's corrections, sunrise included. `offset`: minutes east of UTC, by default the device's. */
  function sunTimes(iso, set, offset) {
    var p = iso.split("-"), noon = new Date(+p[0], +p[1] - 1, +p[2], 12);
    if (offset === undefined) offset = -noon.getTimezoneOffset();
    var day = Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5 - 10957.5; // days from J2000 to 0h UTC
    var m = METHODS[set.method] || METHODS.mwl, shift = offset - set.lng * 4;

    /** Moment the sun stands `angle` degrees above the horizon, before (-1) or after (1) midday. */
    function at(angle, side, guess) {
      var t = guess, h;
      for (var i = 0; i < 3; i++) {
        var s = sun(day + (t - offset) / 1440);
        h = (sin(angle) - sin(set.lat) * sin(s.dec)) / (cos(set.lat) * cos(s.dec));
        t = 720 - s.eq + shift + side * acos(h) * 4;
      }
      return { t: t, real: h >= -1 && h <= 1 };
    }
    var dhuhr = 720 - sun(day + (720 - offset) / 1440).eq + shift;
    var rise = at(-0.833, -1, 360).t, set_ = at(-0.833, 1, 1080).t, night = 1440 - (set_ - rise);
    var dec = sun(day + (900 - offset) / 1440).dec, length = set.asr === "hanafi" ? 2 : 1;
    var asr = at(Math.atan(1 / (length + Math.tan(Math.abs(set.lat - dec) * RAD))) / RAD, 1, 900).t;
    // In high-latitude summers the sun never gets low enough; then a share of the night is used instead.
    function twilight(angle, side, from) {
      var x = at(-angle, side, from + side * 90), most = night * angle / 60;
      return !x.real || Math.abs(x.t - from) > most ? from + side * most : x.t;
    }
    var out = {
      fajr: twilight(m.fajr, -1, rise), rise: rise, dhuhr: dhuhr, asr: asr, maghrib: set_,
      isha: m.ishaMin ? set_ + m.ishaMin : twilight(m.isha, 1, set_)
    };
    Object.keys(out).forEach(function (k) { out[k] = Math.round(out[k]); });
    return out;
  }
  /** The five prayers of a date. */
  function calculate(iso, set, offset) {
    var t = sunTimes(iso, set, offset);
    delete t.rise;
    return t;
  }

  var cache = {}, cached = 0;
  /* What Ramadan adds: minutes before Fajr, after Maghrib and after Isha. */
  var RAMADAN = { fajr: "Suhoor and Fajr", maghrib: "Maghrib and iftar", isha: "Isha and Taraweeh" };
  /** The day's prayers as busy times: [{ key, name, at, start, end }]. "at" is the prayer itself. */
  function forDate(iso, set, ramadan) {
    if (!set || !set.on) return [];
    var key = [iso, set.lat, set.lng, set.method, set.asr].join("|");
    if (!cache[key]) {
      if (++cached > 5000) { cache = {}; cached = 1; }
      cache[key] = calculate(iso, set);
    }
    var base = cache[key], friday = new Date(iso + "T12:00:00Z").getUTCDay() === 5;
    return NAMES.filter(function (n) { return n[0] !== (friday ? "dhuhr" : "jumuah"); }).map(function (n) {
      var x = set.times[n[0]], at = base[n[0] === "jumuah" ? "dhuhr" : n[0]] + x.shift;
      var more = ramadan && RAMADAN[n[0]] && set.ramadan && set.ramadan[n[0]] || 0;
      return { key: n[0], name: more ? RAMADAN[n[0]] : n[1], at: at, start: at - x.before - (n[0] === "fajr" ? more : 0), end: at + x.dur + (n[0] === "fajr" ? 0 : more) };
    });
  }

  return { METHODS: METHODS, PLACES: PLACES, NAMES: NAMES, defaults: defaults, calculate: calculate, sun: sunTimes, forDate: forDate };
})();
