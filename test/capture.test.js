const test = require('node:test'), assert = require('node:assert/strict'), C = require('../capture.js'), A = require('../analysis.js');
// 실제 아이폰 캡처에서 인식기가 돌려준 단어와 위치 (개인정보 없음)
const W = (s) => s.split(' | ').map((x) => { const m = /^(.*)@(\d+),(\d+)(?:,(\d+))?$/.exec(x); return { t: m[1], x: +m[2], y: +m[3], h: +(m[4] || 44) }; });
const all = () => W('5:51@199,112,43 | 87%@441,335,43 | Workout@126,578,55 | Details@444,577,58 | Workout@126,744 | Time@360,744 | Active@720,744 | 0:43:40@127,837,70 | Avg.@720,987,52 | Heart@849,982 | Rate@1010,982 | 557KCAL@130,1074,70 | 133BPM@721,1073,71 | 165@1183,1779,31 | Zone!@128,2244 | 08@543,2243 | <133BPM@1026,2243 | Zone@128,2356 | 2@282,2345,76 | 11:00@495,2357 | 134-144BPM@930,2357 | Zone@127,2470 | 3@283,2457,77 | 13:20@512,2470 | Zone@127,2584 | 4@274,2583 | 01:26@420,2584 | Zone@127,2697 | 5@276,2699 | 00:00@378,2696');
const plain = () => W('5:51@199,112 | Workout@126,744 | Time@360,744 | Effort@129,1303 | 17:05@543,2243 | 11:00@495,2357 | 13:20@511,2470 | 01:26@420,2584');
const effort = () => W('6@53,59 | Moderate@161,59');
const log = (o) => Object.assign({ start: '', end: '', minutes: 2620 / 60, effort: 6, pain: false, avgHr: 133, zones: [1025, 660, 800, 86, 0].map((s) => s / 60), plannedRpe: 6, type: 'hybrid', title: 'x' }, o);

test('실제 캡처의 값을 모두 읽는다', () => {
  assert.deepEqual(C.parse({ all: all(), plain: plain(), effort: effort() }), { seconds: 2620, avgHr: 133, effort: 6, zones: [1025, 660, 800, 86, 0], date: null, start: null, end: null });
});
test('못 읽은 값은 추측하지 않는다', () => {
  const r = C.parse({ all: all().filter((w) => w.t !== '00:00' && w.t !== '133BPM'), plain: plain(), effort: W('1@53,59 | Moderate@161,59') });
  assert.equal(r.zones[4], null); assert.equal(r.avgHr, null); assert.equal(r.effort, null); // 1과 Moderate는 모순
  assert.equal(C.found(C.parse({ all: W('안녕@10,10'), plain: [], effort: [] })), false);
});
test('한국어 화면과 날짜, 시간 범위', () => {
  const r = C.parse({ all: W('영역@120,100 | 1@200,100 | 12:00@400,100 | 영역@120,200 | 2@200,200 | 20:30@400,200'), plain: W('2026년@10,20 | 12월@100,20 | 23일@180,20 | 오후@10,60 | 6:34~7:16@80,60'), effort: W('8@10,10 | 힘듦@50,10') });
  assert.deepEqual(r.zones, [720, 1230, null, null, null]); assert.equal(r.date, '2026-12-23'); assert.deepEqual([r.start, r.end], ['18:34', '19:16']); assert.equal(r.effort, 8);
  const e = C.parse({ all: [], plain: W('December@1,10 | 23,@90,10 | 2026@140,10 | 6:34–7:16AM@200,10'), effort: [] }); assert.deepEqual([e.date, e.start, e.end], ['2026-12-23', '06:34', '07:16']);
  const n = C.parse({ all: [], plain: W('11:30–12:20PM@200,10'), effort: [] }); assert.deepEqual([n.start, n.end], ['11:30', '12:20']);
});
test('나눠 찍은 캡처를 합친다', () => {
  const a = { seconds: 100, avgHr: null, effort: 5, zones: [1, null, null, null, null], date: null, start: null, end: null }, b = { seconds: null, avgHr: 140, effort: null, zones: [null, 2, 3, 4, 5], date: null, start: null, end: null };
  assert.deepEqual(C.merge([a, b]), { seconds: 100, avgHr: 140, effort: 5, zones: [1, 2, 3, 4, 5], date: null, start: null, end: null });
});
test('캡처 기록의 강도와 추천', () => {
  assert.deepEqual(A.validate(log({})), {}); const a = A.analyze(log({})); assert.equal(a.min, 44); assert.equal(a.level, 2);
  const ctx = (o) => Object.assign({ next: { type: 'strength', rpe: 7 }, gap: 1, kg: 75, age: 35, health: false }, o);
  assert.equal(A.recommend(log({}), ctx()).next.change, null); // 계획대로면 유지
  assert.equal(A.recommend(log({ effort: 9 }), ctx()).next.change, 'ease');
  assert.equal(A.recommend(log({ effort: 9 }), ctx({ gap: 3 })).next.change, null);
  assert.equal(A.recommend(log({ effort: 9 }), ctx({ next: { type: 'long', rpe: 4 } })).next.change, null);
  assert.equal(A.recommend(log({ pain: true }), ctx()).next.change, 'rest');
  assert.equal(A.recommend(log({ pain: true, effort: 9 }), ctx({ next: { type: 'race', rpe: 9 } })).next.change, null);
  assert.equal(A.recommend(log({ effort: 2, zones: [30, 5, 0, 0, 0], minutes: 35 }), ctx()).days, 0);
  assert.equal(A.recommend(log({ effort: 9 }), ctx({ age: 50 })).days, 3);
  assert.ok(!JSON.stringify(A.recommend(log({}), ctx({ health: true }))).includes('단백질'));
});
test('분:초 입력', () => { assert.equal(A.zoneTime('17:05'), 17 + 5 / 60); assert.equal(A.zoneTime('8'), 8); assert.equal(A.zoneTime(''), null); assert.ok(Number.isNaN(A.zoneTime('8:75'))); assert.equal(A.zoneText(17 + 5 / 60), '17:05'); });
test('통증이나 힘든 날에는 더 세게 하라고 하지 않는다', () => {
  for (const type of ['quality', 'hybrid']) for (const o of [{ pain: true }, { effort: 9 }]) assert.ok(!/강하게 해보세요|쉬었는지/.test(JSON.stringify(A.analyze(log(Object.assign({ type }, o))).notes)));
  const E = require('../engine.js'); assert.equal(E.weeklyAdjust([], { '2026-12-25': { rpe: 6, plannedRpe: 6, pain: 4 } }, '2026-12-25').factor, 0.8);
});
