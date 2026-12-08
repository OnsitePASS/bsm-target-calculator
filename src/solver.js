/* Right-triangle solver for blind spot reflector layout.
 * Triangle A-E-D, right angle at E.
 *   hyp   = Distance to Target, A->D (tape from point A to the reflector point D)
 *   rear  = A->E (along the vehicle centerline, behind the car)  -- adjacent to angle a
 *   side  = E->D (square off the centerline at E)                -- opposite angle a
 *   a     = angle at A, measured from the centerline (degrees)
 *   b     = angle at D (degrees), a + b = 90
 * All lengths in millimetres. Returns {ok, values, error, warnings}.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BSSolver = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEYS = ['hyp', 'rear', 'side', 'a', 'b'];
  var LENGTHS = { hyp: 1, rear: 1, side: 1 };
  var NAMES = { hyp: 'Distance to Target', rear: 'Rear leg A\u2192E', side: 'Side leg E\u2192D', a: 'Angle from SI', b: 'Angle at D' };
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;

  function fail(msg) { return { ok: false, error: msg, values: null, warnings: [] }; }

  function solve(given) {
    var keys = KEYS.filter(function (k) { return given[k] !== undefined && given[k] !== null && given[k] !== ''; });
    if (keys.length < 2) return fail('Enter two values. At least one must be a length.');
    if (keys.length > 2) return fail('Enter only two values; the other three are calculated.');
    var v = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], x = Number(given[k]);
      if (!isFinite(x)) return fail(NAMES[k] + ' is not a number.');
      if (LENGTHS[k]) { if (x <= 0) return fail(NAMES[k] + ' must be greater than zero.'); }
      else {
        if (x <= 0) return fail(NAMES[k] + ' must be greater than 0\u00b0.');
        if (x >= 90) return fail(NAMES[k] + ' must be less than 90\u00b0.');
      }
      v[k] = x;
    }
    if (!LENGTHS[keys[0]] && !LENGTHS[keys[1]]) return fail('Two angles only set the shape, not the size. Enter at least one length.');
    var hyp = v.hyp, rear = v.rear, side = v.side, a = v.a;
    if (v.b !== undefined) a = 90 - v.b;
    if (a !== undefined) {
      var ar = a * D2R;
      if (hyp !== undefined) { rear = hyp * Math.cos(ar); side = hyp * Math.sin(ar); }
      else if (rear !== undefined) { hyp = rear / Math.cos(ar); side = rear * Math.tan(ar); }
      else { hyp = side / Math.sin(ar); rear = side / Math.tan(ar); }
    } else if (hyp !== undefined && rear !== undefined) {
      if (rear >= hyp) return fail('The rear leg must be shorter than the Distance to Target.');
      side = Math.sqrt(hyp * hyp - rear * rear); a = Math.acos(rear / hyp) * R2D;
    } else if (hyp !== undefined && side !== undefined) {
      if (side >= hyp) return fail('The side leg must be shorter than the Distance to Target.');
      rear = Math.sqrt(hyp * hyp - side * side); a = Math.asin(side / hyp) * R2D;
    } else {
      hyp = Math.sqrt(rear * rear + side * side); a = Math.atan2(side, rear) * R2D;
    }
    var out = { hyp: hyp, rear: rear, side: side, a: a, b: 90 - a };
    var warnings = [];
    if (out.a < 5 || out.a > 85) warnings.push('Very sharp triangle: a small measuring error moves the target a lot.');
    if (out.hyp > 20000) warnings.push('Distance to Target is over 20 m. Check the units.');
    return { ok: true, values: out, error: null, warnings: warnings, given: keys };
  }

  /* Units */
  var MM_PER_IN = 25.4;
  function toMm(value, unit) {
    if (unit === 'mm') return value;
    if (unit === 'm') return value * 1000;
    if (unit === 'in' || unit === 'ftin') return value * MM_PER_IN; // ftin: caller passes total inches
    throw new Error('unit ' + unit);
  }
  function fromMm(mm, unit) {
    if (unit === 'mm') return mm;
    if (unit === 'm') return mm / 1000;
    if (unit === 'in' || unit === 'ftin') return mm / MM_PER_IN;
    throw new Error('unit ' + unit);
  }
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  /* Format mm as feet-inches to the nearest 1/16 inch, e.g. 5' 6-5/16" */
  function fmtFtIn(mm) {
    var neg = mm < 0; mm = Math.abs(mm);
    var six = Math.round(mm / MM_PER_IN * 16);
    var ft = Math.floor(six / 192); six -= ft * 192;
    var inch = Math.floor(six / 16); var f = six - inch * 16;
    var s = (neg ? '-' : '') + ft + '\' ' + inch;
    if (f) { var g = gcd(f, 16); s += '-' + (f / g) + '/' + (16 / g); }
    return s + '"';
  }
  function fmtIn16(mm) {
    var six = Math.round(Math.abs(mm) / MM_PER_IN * 16);
    var inch = Math.floor(six / 16), f = six - inch * 16, s = (mm < 0 ? '-' : '') + inch;
    if (f) { var g = gcd(f, 16); s += '-' + (f / g) + '/' + (16 / g); }
    return s + '"';
  }
  /* Parse an inches string with optional fraction: "6", "6.5", "6 1/2", "6-1/2", "1/2" */
  function parseInches(str) {
    if (str === undefined || str === null) return NaN;
    str = String(str).trim().replace(/["\u2033]|in(ches)?$/i, '').trim();
    if (str === '') return 0;
    var m = str.match(/^(\d+(?:\.\d+)?)?(?:[\s-]+)?(?:(\d+)\/(\d+))?$/);
    if (!m || (m[1] === undefined && m[2] === undefined)) return NaN;
    var whole = m[1] ? parseFloat(m[1]) : 0;
    var frac = 0;
    if (m[2] !== undefined) { var den = parseInt(m[3], 10); if (!den) return NaN; frac = parseInt(m[2], 10) / den; }
    return whole + frac;
  }
  function parseNum(str) {
    if (str === undefined || str === null) return NaN;
    str = String(str).trim().replace(',', '.');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(str)) return NaN;
    return parseFloat(str);
  }
  /* 3-4-5 squaring check: pick a multiple that fits inside the side leg. */
  function squareCheck(rearMm, sideMm, metric) {
    var opts = metric ? [500, 400, 300, 200] : [24 * 25.4, 12 * 25.4, 6 * 25.4, 3 * 25.4];
    // metric: unit k in mm so the legs are 3k,4k,5k (k=500 -> 1500/2000/2500)
    var k = null;
    for (var i = 0; i < opts.length; i++) if (4 * opts[i] <= sideMm) { k = opts[i]; break; }
    if (k === null) k = opts[opts.length - 1];
    return { k: k, along: 3 * k, out: 4 * k, diag: 5 * k, towardA: 3 * k <= rearMm };
  }
  return { solve: solve, KEYS: KEYS, NAMES: NAMES, toMm: toMm, fromMm: fromMm, fmtFtIn: fmtFtIn, fmtIn16: fmtIn16,
    parseInches: parseInches, parseNum: parseNum, squareCheck: squareCheck, MM_PER_IN: MM_PER_IN };
});
