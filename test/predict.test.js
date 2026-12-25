const test = require('node:test'), assert = require('node:assert/strict'), P = require('../predict.js');
const mk = (o) => Object.assign({ sex: 'm', age: 32, cm: 175, kg: 78, t10: 2880, weeklyKm: 25, record: null }, o);
const get = (p, id) => P.recommend(p).find((r) => r.d.id === id).best;

test('공식 일반 디비전 12개, 성별마다 7개', () => {
  assert.equal(P.DIVISIONS.length, 12); assert.equal(P.forSex('m').length, 7); assert.equal(P.forSex('f').length, 7);
});
test('기준 선수의 예상은 오픈 평균과 2분 이내', () => {
  assert.ok(Math.abs(P.total(P.parts(mk({}), P.DIVISIONS[0])) - 5276) < 120);
  assert.ok(Math.abs(P.total(P.parts(mk({ sex: 'f', cm: 163, kg: 62, t10: 3240 }), P.DIVISIONS[4])) - 5782) < 120);
});
test('넓은 입력 범위에서 순서와 범위가 말이 된다', () => {
  for (const sex of ['m', 'f']) for (const age of [16, 35, 70]) for (const [cm, kg] of [[150, 45], [175, 75], [195, 120], [165, 110]])
    for (const t10 of [1800, 2400, 3000, 3900, 5400]) for (const weeklyKm of [0, 30, 100]) {
      const p = mk({ sex, age, cm, kg, t10, weeklyKm }), r = Object.fromEntries(P.recommend(p).map((x) => [x.d.id.slice(2) + (x.d.mixed ? 'x' : ''), x.best]));
      const t = JSON.stringify({ p, r });
      assert.ok(Object.values(r).every((v) => v > 2700 && v < 14400), t);
      assert.ok(r.open < r.pro && r.dbl < r.open && r.dblpro < r.pro && r.dbl < r.dblpro && r.relay < r.dbl, t);
    }
});
test('10K가 빠르고 마일리지가 많을수록 빠르다', () => {
  assert.ok(get(mk({ t10: 2500 }), 'm-open') < get(mk({}), 'm-open'));
  assert.ok(get(mk({ weeklyKm: 60 }), 'm-open') < get(mk({}), 'm-open'));
});
test('기존 기록을 반영하고 그보다 느리게 추천하지 않는다', () => {
  const fast = mk({ record: { division: 'm-open', sec: 4300 } }), slow = mk({ record: { division: 'm-open', sec: 6600 } });
  assert.ok(get(fast, 'm-open') < 4300); assert.ok(get(fast, 'm-pro') < get(mk({}), 'm-pro'));
  assert.ok(get(slow, 'm-dbl') > get(mk({}), 'm-dbl')); assert.ok(get(slow, 'm-open') < 6600);
});
test('입력 검사', () => {
  assert.deepEqual(P.validate(mk({})), {});
  assert.ok(P.validate(mk({ t10: null })).t10);
  assert.ok(P.validate(mk({ record: { division: 'f-open', sec: 5000 } })).record);
  assert.ok(P.validate(mk({ record: { division: 'm-open', sec: 0 } })).record);
});
