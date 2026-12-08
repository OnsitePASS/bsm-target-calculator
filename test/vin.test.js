// Run: node test/vin.test.js
const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/vin.js');

const GOOD = '1HGCM82633A004352';          // textbook VIN with a valid check digit (2003 Honda)
const TOYOTA = '4T1DAACK8SU123456';         // made-up Toyota VIN with a valid check digit
const vpicRow = { ModelYear: '2025', Make: 'TOYOTA', Model: 'Camry', Trim: 'XSE', Series: '', BodyClass: 'Sedan/Saloon', DriveType: 'FWD/Front-Wheel Drive', DisplacementL: '2.5', FuelTypePrimary: 'Gasoline', ErrorCode: '0', ErrorText: '0 - VIN decoded clean.' };
const okFetch = (row, seen) => async url => { if (seen) seen.push(url); return { ok: true, json: async () => ({ Count: 1, Results: [row] }) }; };

test('check digit', () => {
  assert.strictEqual(V.checkDigit(GOOD), '3');
  assert.strictEqual(V.checkDigit('1M8GDM9AXKP042788'), 'X');
  assert.strictEqual(V.checkDigit(TOYOTA), '8');
});
test('validate: good VIN, lower case and spaces cleaned', () => {
  const r = V.validate(' 1hgcm82633a004352 ');
  assert.ok(r.ok); assert.strictEqual(r.vin, GOOD); assert.strictEqual(r.checkDigitOk, true); assert.deepStrictEqual(r.warnings, []);
});
test('validate: wrong length', () => { const r = V.validate('1HGCM82633A00435'); assert.ok(!r.ok); assert.match(r.errors[0], /17 characters/); });
test('validate: I, O, Q rejected', () => {
  for (const bad of ['1HGCM82633A0O4352', '1HGCM82633AI04352', '1HGCM82633AQ04352']) { const r = V.validate(bad); assert.ok(!r.ok); assert.ok(r.errors.some(e => /I, O or Q/.test(e))); }
});
test('validate: symbols rejected', () => { assert.ok(!V.validate('1HGCM82633A00435-').ok); });
test('validate: empty', () => { assert.match(V.validate('').errors[0], /Enter a VIN/); });
test('validate: bad check digit is a warning, not an error', () => {
  const r = V.validate('1HGCM82643A004352');
  assert.ok(r.ok); assert.strictEqual(r.checkDigitOk, false); assert.match(r.warnings[0], /expected 3, found 4/);
});
test('model year from the 10th character', () => {
  assert.strictEqual(V.modelYear(GOOD), 2003);
  assert.strictEqual(V.modelYear(TOYOTA), 2025);           // S with letter in position 7
  assert.strictEqual(V.modelYear('1M8GDM9AXKP042788'), 1989);
  assert.strictEqual(V.modelYear('5YJ3E1EA7KF317000'), 2019);
  assert.strictEqual(V.modelYear('1FTFW1E50PFA00001'.slice(0,9)+'P'+'FA00001'), 2023);
  assert.strictEqual(V.modelYear('123'), null);
});
test('maker from WMI', () => {
  assert.strictEqual(V.makeFromWmi(GOOD), 'Honda'); assert.strictEqual(V.makeFromWmi(TOYOTA), 'Toyota');
  assert.strictEqual(V.makeFromWmi('WBA5R1C00LFH00001'), 'BMW'); assert.strictEqual(V.makeFromWmi('ZZZ00000000000000'), null);
});
test('cleanVehicleMake matches the SMS', () => {
  assert.strictEqual(V.cleanVehicleMake('TOYOTA'), 'Toyota'); assert.strictEqual(V.cleanVehicleMake('MERCEDES-BENZ'), 'Mercedes');
  assert.strictEqual(V.cleanVehicleMake('LAND ROVER'), 'Land Rover'); assert.strictEqual(V.cleanVehicleMake('ALFA ROMEO S.P.A.'), 'Alfa Romeo');
  assert.strictEqual(V.cleanVehicleMake('GMC'), 'GMC'); assert.strictEqual(V.cleanVehicleMake('bmw'), 'BMW'); assert.strictEqual(V.cleanVehicleMake(''), '');
});
test('vPIC URL is the same endpoint the SMS uses', () => {
  assert.strictEqual(V.vinDecodeUrl(GOOD), 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/1HGCM82633A004352?format=json');
});
test('decode with mocked vPIC fills YMM, trim, body, drive', async () => {
  const seen = [];
  const r = await V.decode(TOYOTA, okFetch(vpicRow, seen));
  assert.strictEqual(r.source, 'vpic');
  assert.deepStrictEqual(r.vehicle, { vehicle_year: 2025, vehicle_make: 'Toyota', vehicle_model: 'Camry', trim: 'XSE', body_class: 'Sedan/Saloon', drive_type: 'FWD/Front-Wheel Drive', engine: '2.5L', fuel: 'Gasoline' });
  assert.match(seen[0], /DecodeVinValuesExtended\/4T1DAACK8SU123456\?format=json$/);
});
test('decode: vPIC error code note is passed on', async () => {
  const r = await V.decode(TOYOTA, okFetch({ ...vpicRow, ErrorCode: '1', ErrorText: '1 - Check Digit (9th position) does not calculate properly' }));
  assert.match(r.message, /NHTSA note: 1 - Check Digit/);
});
test('decode: network failure falls back to local year + WMI', async () => {
  const r = await V.decode(TOYOTA, async () => { throw new TypeError('Failed to fetch'); });
  assert.strictEqual(r.source, 'local'); assert.strictEqual(r.vehicle.vehicle_year, 2025); assert.strictEqual(r.vehicle.vehicle_make, 'Toyota');
  assert.match(r.message, /Couldn.t reach NHTSA.*model year 2025.*make Toyota.*Type the Year, Make and Model/);
});
test('decode: offline flag skips the network', async () => {
  let called = false;
  const r = await V.decode(GOOD, async () => { called = true; }, { offline: true });
  assert.strictEqual(called, false); assert.strictEqual(r.source, 'local'); assert.match(r.message, /No internet connection/);
});
test('decode: empty vPIC result falls back', async () => {
  const r = await V.decode(GOOD, okFetch({ ModelYear: '', Make: '', Model: '' }));
  assert.strictEqual(r.source, 'local'); assert.strictEqual(r.vehicle.vehicle_year, 2003);
});
test('decode: HTTP error falls back', async () => {
  const r = await V.decode(GOOD, async () => ({ ok: false, status: 503 }));
  assert.strictEqual(r.source, 'local');
});
test('decode: invalid VIN rejects', async () => { await assert.rejects(V.decode('ABC', okFetch(vpicRow)), /17 characters/); });
