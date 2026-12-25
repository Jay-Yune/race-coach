const test = require('node:test'), assert = require('node:assert/strict'), { clean } = require('../backup.js');
const input = { sex: 'm', age: 35, cm: 175, kg: 75, t10: 2910, weeklyKm: 25, record: null };
const plan = { division: 'm-open', goal: 5100, raceDate: '2027-05-15', days: [1, 3, 5], gym: 'full', health: false, startDate: '2026-12-25' };
const log = { start: '', end: '', minutes: 43, effort: 6, pain: false, avgHr: null, zones: null, plannedRpe: 6, type: 'easy', title: 'x' };
test('백업은 그대로 되돌아온다', () => { const r = clean({ app: '8x8-coach', input, plan, logs: { '2026-12-25': log } }); assert.deepEqual(r, { input, plan, logs: { '2026-12-25': log } }); });
test('다른 파일과 손상된 값은 막는다', () => {
  for (const x of [null, 3, {}, { app: '8x8-coach' }, { app: '8x8-coach', input: { sex: 'm' } }, { app: 'z', input }]) assert.equal(clean(x), null);
  assert.equal(clean({ app: '8x8-coach', input, plan: Object.assign({}, plan, { division: '<img>' }) }).plan, null);
  assert.equal(clean({ app: '8x8-coach', input, plan: Object.assign({}, plan, { days: ['a', 'b', 'c'] }) }).plan, null);
});
