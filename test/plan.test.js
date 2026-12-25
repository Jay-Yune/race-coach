const test = require('node:test'), assert = require('node:assert/strict'), E = require('../engine.js'), P = require('../predict.js'), B = require('../bridge.js');
const T = '2026-12-25';
test('모든 디비전에서 계획이 나오고 중량이 규정과 같다', () => {
  const kg = { 'm-open': 152, 'm-pro': 202, 'm-dbl': 152, 'm-dblpro': 202, 'f-open': 102, 'f-pro': 152, 'f-dbl': 102, 'f-dblpro': 152, 'm-relay': 152, 'f-relay': 102 };
  for (const sex of ['m', 'f']) for (const t10 of [2000, 3000, 4500]) for (const weeklyKm of [0, 30, 80]) {
    const p = { sex, age: 47, cm: 170, kg: 68, t10, weeklyKm, record: null };
    for (const { d, best } of P.recommend(p)) for (const days of [[0, 2, 4], [1, 3, 5, 6], [0, 1, 2, 3, 4, 5]]) for (const raceDate of ['2027-01-10', '2027-05-15', '2027-12-01']) for (const gym of ['full', 'basic']) {
      const s = { division: d.id, goal: Math.round(best / 60) * 60, raceDate, days, gym, health: false, startDate: T }, r = B.build(p, s, T), all = JSON.stringify(r.sessions), tag = JSON.stringify({ p, s });
      assert.ok(Math.abs(r.target.run + r.target.st + r.target.rox - s.goal) < 0.01, tag);
      assert.ok(!/undefined|NaN|null|Infinity/.test(all), tag);
      assert.ok(r.sessions.every((x) => x.key && x.date >= T && x.minutes > 0), tag);
      assert.equal(r.sessions.at(-1).type, 'race');
      for (const x of r.sessions) if (!['race', 'test'].includes(x.type)) assert.ok(x.minutes <= (x.type === 'long' || x.title.includes('모의') ? 95 : 65), tag + x.title + x.minutes);
      for (const m of all.matchAll(/썰매 밀기 [\d.]+m · (\d+)kg/g)) assert.equal(+m[1], kg[d.id] || (d.kind === 'double' ? 152 : sex === 'm' ? 152 : 102), tag);
      if (d.kind === 'relay') assert.ok(!all.includes('모의 레이스'));
    }
  }
});
test('건강 문제가 있으면 가벼운 운동만', () => {
  const p = { sex: 'm', age: 35, cm: 175, kg: 75, t10: 2900, weeklyKm: 25, record: null };
  const r = B.build(p, { division: 'm-open', goal: 5100, raceDate: '2027-05-15', days: [1, 3, 5], gym: 'full', health: true, startDate: T }, T);
  assert.ok(r.sessions.filter((x) => x.type !== 'race').every((x) => x.rpe <= 4));
});
test('계획 입력 검사', () => {
  const s = { goal: 5100, raceDate: '2027-05-15', days: [1, 3, 5], gym: 'full', health: false };
  assert.deepEqual(B.check(s, T), {});
  assert.deepEqual(Object.keys(B.check({ goal: null, raceDate: '2026-12-30', days: [1], gym: '', health: null }, T)).sort(), ['days', 'goal', 'gym', 'health', 'raceDate']);
});
