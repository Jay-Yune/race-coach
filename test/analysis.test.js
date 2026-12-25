const test = require('node:test'), assert = require('node:assert/strict'), A = require('../analysis.js'), B = require('../bridge.js');
const mk = (o) => Object.assign({ start: '19:00', end: '20:05', effort: 6, pain: false, avgHr: 150, zones: null, plannedRpe: 6, type: 'easy', title: 'x' }, o);
test('운동 시간 계산', () => {
  assert.equal(A.duration('19:00', '20:05'), 65); assert.equal(A.duration('23:40', '00:20'), 40);
  assert.equal(A.duration('10:00', '10:00'), null); assert.equal(A.duration('', '10:00'), null); assert.equal(A.duration('25:00', '10:00'), null);
});
test('입력 검사', () => {
  assert.deepEqual(A.validate(mk({})), {}); assert.deepEqual(A.validate(mk({ zones: [10, 30, 15, 8, 2] })), {});
  assert.ok(A.validate(mk({ end: '18:00' })).time); assert.ok(A.validate(mk({ zones: [60, 30, 0, 0, 0] })).zones);
  assert.ok(A.validate(mk({ zones: [0, 0, 0, 0, 0] })).zones); assert.ok(A.validate(mk({ effort: null })).effort); assert.ok(A.validate(mk({ avgHr: 20 })).hr);
});
test('훈련 종류에 따라 심박을 다르게 해석', () => {
  const ok = (type, zones) => A.analyze(mk({ type, zones })).notes.at(-1).ok;
  assert.equal(ok('long', [20, 35, 10, 0, 0]), true); assert.equal(ok('long', [5, 10, 30, 20, 0]), false);
  assert.equal(ok('quality', [10, 15, 15, 20, 5]), true); assert.equal(ok('hybrid', [30, 20, 5, 0, 0]), false);
  assert.equal(A.analyze(mk({})).load, 390); assert.equal(A.analyze(mk({ effort: 9 })).notes[0].ok, false);
});
test('손상된 저장 기록은 버린다', () => {
  assert.deepEqual(Object.keys(A.clean({ '2027-01-01': mk({}), '2027-01-02': { start: 1 }, bad: mk({}), '2027-01-03': null })), ['2027-01-01']);
  assert.deepEqual(A.clean(null), {});
});
test('기록이 다음 7일 훈련량에 반영된다', () => {
  const p = { sex: 'm', age: 35, cm: 175, kg: 75, t10: 2900, weeklyKm: 25, record: null }, T = '2026-12-25', now = '2027-02-15';
  const s = { division: 'm-open', goal: 5100, raceDate: '2027-05-15', days: [1, 3, 5, 6], gym: 'full', health: false, startDate: T };
  const base = B.build(p, s, now, {}); assert.equal(base.adjust.factor, 1);
  const past = base.sessions.filter((x) => x.date >= '2027-02-08' && x.date < now);
  const logs = (o) => Object.fromEntries(past.map((x) => [x.date, mk(Object.assign({ plannedRpe: x.rpe, effort: x.rpe }, o && o(x)))]));
  assert.equal(B.build(p, s, now, logs()).adjust.factor, 1);
  assert.equal(B.build(p, s, now, logs((x) => ({ effort: Math.min(10, x.rpe + 2) }))).adjust.factor, 0.9);
  assert.equal(B.build(p, s, now, logs(() => ({ pain: true }))).adjust.factor, 0.8);
});
