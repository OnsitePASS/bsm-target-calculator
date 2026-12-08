// Run: node test/solver.test.js
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/solver.js');

const FIX = require('./fixtures/camry-2025-hv.json');
const CAM = FIX.vehicles[0], EXP = FIX.expected;
const D2R = Math.PI / 180;
const ref = { a: CAM.angle_deg, hyp: CAM.distance_mm };
ref.rear = ref.hyp * Math.cos(ref.a * D2R);
ref.side = ref.hyp * Math.sin(ref.a * D2R);
ref.b = 90 - ref.a;
const close = (x, y, tol, msg) => assert.ok(Math.abs(x - y) <= tol, `${msg}: ${x} vs ${y}`);

test('fixture reference legs (from test/fixtures)', () => {
  const r = S.solve({ a: CAM.angle_deg, hyp: CAM.distance_mm });
  assert.ok(r.ok);
  close(r.values.rear, EXP.rear_mm, 0.1, 'rear');
  close(r.values.side, EXP.side_mm, 0.1, 'side');
  close(r.values.b, EXP.other_angle, 1e-9, 'b');
  close(Math.hypot(r.values.rear, r.values.side), CAM.distance_mm, 1e-6, 'pythagoras');
});

const keys = ['hyp', 'rear', 'side', 'a', 'b'];
for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
  const p = [keys[i], keys[j]];
  test(`pair ${p.join(' + ')}`, () => {
    const g = { [p[0]]: ref[p[0]], [p[1]]: ref[p[1]] };
    const r = S.solve(g);
    if (p.includes('a') && p.includes('b')) {
      assert.strictEqual(r.ok, false);
      assert.match(r.error, /length/i);
      return;
    }
    assert.ok(r.ok, r.error);
    for (const k of keys) close(r.values[k], ref[k], 1e-6, k);
    assert.deepStrictEqual(r.given.sort(), p.slice().sort());
  });
}

test('pair order does not matter and b converts to a', () => {
  const r = S.solve({ side: 2000, b: 30 });
  close(r.values.a, 60, 1e-9, 'a');
  close(r.values.hyp, 2000 / Math.sin(60 * D2R), 1e-6, 'hyp');
});

test('3-4-5 triangle from two legs', () => {
  const r = S.solve({ rear: 3000, side: 4000 });
  close(r.values.hyp, 5000, 1e-9, 'hyp');
  close(r.values.a, Math.atan2(4, 3) / D2R, 1e-9, 'a');
});

const bad = [
  [{}, /two values/i],
  [{ hyp: 3000 }, /two values/i],
  [{ hyp: 3000, a: 50, rear: 1000 }, /only two/i],
  [{ a: 30, b: 60 }, /length/i],
  [{ a: 50, b: 40 }, /length/i],
  [{ hyp: 0, a: 30 }, /greater than zero/i],
  [{ hyp: -5, a: 30 }, /greater than zero/i],
  [{ rear: 0, side: 100 }, /greater than zero/i],
  [{ hyp: 1000, a: 0 }, /greater than 0/i],
  [{ hyp: 1000, a: 90 }, /less than 90/i],
  [{ hyp: 1000, a: 120 }, /less than 90/i],
  [{ hyp: 1000, b: 90 }, /less than 90/i],
  [{ hyp: 1000, b: -1 }, /greater than 0/i],
  [{ hyp: 1000, rear: 1000 }, /rear leg must be shorter than the Distance to Target/i],
  [{ hyp: 1000, rear: 1200 }, /rear leg must be shorter/i],
  [{ hyp: 1000, side: 1000 }, /side leg must be shorter/i],
  [{ hyp: 1000, side: 5000 }, /side leg must be shorter/i],
  [{ hyp: 'abc', a: 30 }, /not a number/i],
  [{ hyp: NaN, a: 30 }, /not a number/i],
  [{ hyp: Infinity, a: 30 }, /not a number/i],
];
for (const [g, re] of bad) {
  test('degenerate ' + JSON.stringify(g), () => {
    const r = S.solve(g);
    assert.strictEqual(r.ok, false);
    assert.match(r.error, re);
  });
}

test('empty strings and null count as not entered', () => {
  const r = S.solve({ hyp: 3000, a: 50, rear: '', side: null });
  assert.ok(r.ok);
});

test('sharp-triangle and long-distance warnings', () => {
  assert.ok(S.solve({ hyp: 1000, a: 2 }).warnings.length > 0);
  assert.ok(S.solve({ hyp: 1000, a: 88 }).warnings.length > 0);
  assert.ok(S.solve({ hyp: 25000, a: 45 }).warnings.some(w => /units/.test(w)));
  assert.strictEqual(S.solve({ hyp: 3000, a: 50 }).warnings.length, 0);
});

test('nearly degenerate legs still solve', () => {
  const r = S.solve({ hyp: 1000, rear: 999.999 });
  assert.ok(r.ok); assert.ok(r.values.side > 0 && r.values.a > 0);
});

test('units round trip', () => {
  for (const u of ['mm', 'm', 'in', 'ftin']) close(S.fromMm(S.toMm(123.4, u), u), 123.4, 1e-9, u);
  close(S.toMm(1, 'in'), 25.4, 0, 'in');
  close(S.toMm(3.5, 'm'), 3500, 1e-9, 'm');
});

test('ft-in formatting to 1/16 in', () => {
  assert.strictEqual(S.fmtFtIn(EXP.rear_mm), EXP.rear_ftin);
  assert.strictEqual(S.fmtFtIn(EXP.side_mm), EXP.side_ftin);
  assert.strictEqual(S.fmtFtIn(CAM.distance_mm), EXP.dist_ftin);
  assert.strictEqual(S.fmtFtIn(CAM.reflector_height_mm), EXP.height_ftin);
  assert.strictEqual(S.fmtFtIn(304.8), "1' 0\"");
  assert.strictEqual(S.fmtFtIn(304.8 - 0.1), "1' 0\""); // rounds up across the foot
  assert.strictEqual(S.fmtIn16(CAM.distance_mm), EXP.dist_in16);
});

test('inch parsing with fractions', () => {
  assert.strictEqual(S.parseInches('6'), 6);
  assert.strictEqual(S.parseInches('6.5'), 6.5);
  assert.strictEqual(S.parseInches('6 1/2'), 6.5);
  assert.strictEqual(S.parseInches('6-5/16'), 6 + 5 / 16);
  assert.strictEqual(S.parseInches('3/8'), 0.375);
  assert.strictEqual(S.parseInches('114-1/2"'), 114.5);
  assert.strictEqual(S.parseInches(''), 0);
  assert.ok(Number.isNaN(S.parseInches('abc')));
  assert.ok(Number.isNaN(S.parseInches('1/0')));
  assert.strictEqual(S.parseNum('2,909'), 2.909);
  assert.ok(Number.isNaN(S.parseNum('12abc')));
});

test('3-4-5 squaring numbers fit inside the side leg', () => {
  const m = S.squareCheck(EXP.rear_mm, EXP.side_mm, true);
  assert.deepStrictEqual([m.along, m.out, m.diag, m.towardA], [1500, 2000, 2500, true]);
  const i = S.squareCheck(EXP.rear_mm, EXP.side_mm, false);
  close(i.along, 36 * 25.4, 1e-9, '3 ft'); close(i.out, 48 * 25.4, 1e-9, '4 ft'); close(i.diag, 60 * 25.4, 1e-9, '5 ft');
  const small = S.squareCheck(300, 700, true);
  assert.strictEqual(small.k, 200);
  assert.deepStrictEqual([small.along, small.out, small.diag], [600, 800, 1000]); // smallest metric set (200 mm) when nothing fits
  assert.strictEqual(small.towardA, small.along <= 300);
});
