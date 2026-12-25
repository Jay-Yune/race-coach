// 실행: node --test
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../engine.js');
const T = '2026-12-25';
const mk = (o) => Object.assign({ startDate: T, raceDate: '2027-05-15', division: 'open', goal: 5400, sex: 'm', age: 35, pain: 0, flags: [], restricted: false, run5k: 1500, weeklyKm: 20, level: 'middle', weak: ['wall'], days: [1, 3, 5, 6], sessionMin: 60, longMin: 90, equipment: ['sled', 'ski', 'row', 'sandbag', 'kb', 'wallball', 'barbell'], stations: {} }, o);

test('알려진 VDOT 값과 일치', () => {
  assert.ok(Math.abs(E.vdot(5000, 1197) - 50) < 0.5);
  const r = E.runProfile(mk({ run5k: 1197 }));
  assert.ok(Math.abs(r.threshold - 255) < 5); // VDOT 50의 T 페이스 4:15/km
  assert.ok(r.interval < r.threshold && r.threshold < r.race && r.race < r.easyFast && r.easyFast < r.easySlow);
});

test('모든 조합에서 안전한 계획이 나온다', () => {
  let n = 0;
  for (const days of [[0, 2, 4], [1, 3, 5, 6], [0, 1, 3, 5, 6], [0, 1, 2, 3, 4, 5]])
    for (const sessionMin of [45, 60, 75, 90]) for (const longMin of [45, 90, 120])
      for (const raceDate of ['2027-01-08', '2027-02-01', '2027-05-13', '2027-05-16', '2027-12-20'])
        for (const v of [{}, { sex: 'f', run5k: null, weeklyKm: 0, level: 'beginner', equipment: [], age: 52, raceDate }, { division: 'pro', run5k: 1020, weeklyKm: 70, level: 'advanced', squat: 160, deadlift: 200 }, { run5k: 2700, weeklyKm: 5, level: 'beginner' }]) {
          const p = mk(Object.assign({ days, sessionMin, longMin }, v, { raceDate }));
          assert.deepEqual(E.validate(p, T), []);
          const { sessions, weeks } = E.buildPlan(p, {}, T); n++;
          assert.equal(weeks.at(-1).weeksOut, 0);
          assert.equal(sessions.filter((s) => s.type === 'race').length, 1);
          assert.equal(sessions.at(-1).date, raceDate);
          assert.equal(new Set(sessions.map((s) => s.date)).size, sessions.length);
          for (const s of sessions) {
            const tag = `${JSON.stringify({ days: days.length, sessionMin, longMin, raceDate, run5k: p.run5k })} ${s.date} ${s.title} ${s.minutes}`;
            assert.ok(s.date >= T, tag); assert.ok(Number.isFinite(s.minutes) && Number.isFinite(s.km) && s.minutes > 0, tag);
            assert.ok(!/undefined|NaN|null|false|Infinity/.test(JSON.stringify(s.blocks)), tag);
            const out = E.diffDays(s.date, raceDate);
            if (s.type !== 'race') { assert.ok(out >= 2, tag); if (out <= 6) assert.ok(s.rpe <= 4, tag); if (out > 6 && out < 14) assert.ok(s.type !== 'test', tag); }
            if (!['race', 'test'].includes(s.type)) assert.ok(s.minutes <= (s.type === 'long' || s.title.includes('모의') ? longMin : sessionMin) + 5, tag);
          }
        }
  assert.ok(n > 900);
});

test('주간 러닝량은 급증하지 않는다', () => {
  for (const weeklyKm of [0, 20, 40, 80]) {
    let peak = 0;
    for (const w of E.weeksOf(mk({ weeklyKm }))) { if (peak) assert.ok(w.km <= peak * 1.071); peak = Math.max(peak, w.km); }
  }
});

test('안전 잠금은 고강도를 모두 막는다', () => {
  const s = E.buildPlan(mk({ restricted: true }), {}, T).sessions.filter((x) => x.type !== 'race');
  assert.ok(s.every((x) => x.rpe <= 4 || x.type === 'rest'));
});

test('장비가 없으면 대체 운동을 준다', () => {
  const t = JSON.stringify(E.buildPlan(mk({ equipment: [] }), {}, T).sessions);
  assert.ok(t.includes('대체')); assert.ok(!t.includes('백스쿼트')); assert.ok(!/152kg/.test(t));
});

test('기록에 따라 다음 7일만 조절한다', () => {
  const p = mk({}), today = '2027-02-15', base = E.buildPlan(p, {}, T).sessions;
  const past = base.filter((s) => s.date >= '2027-02-08' && s.date < today);
  const logs = (d) => Object.fromEntries(past.map((s) => [s.date, { minutes: s.minutes, rpe: Math.min(10, s.rpe + d), pain: 0, plannedRpe: s.rpe }]));
  assert.equal(E.buildPlan(p, logs(0), today).adjust.factor, 1);
  assert.equal(E.buildPlan(p, logs(2), today).adjust.factor, 0.9);
  assert.equal(E.buildPlan(p, logs(-2), today).adjust.factor, 1.05);
  assert.equal(E.buildPlan(p, {}, today).adjust.factor, 1); // 기록을 시작하지 않은 사람
  assert.equal(E.buildPlan(p, { '2027-01-05': { minutes: 40, rpe: 6, pain: 0, plannedRpe: 6 } }, today).adjust.factor, 0.85);
  const pain = logs(0); pain[past[0].date].pain = 6;
  const a = E.buildPlan(p, pain, today); assert.equal(a.adjust.factor, 0.8);
  assert.deepEqual(a.sessions.filter((s) => s.date > '2027-02-21'), base.filter((s) => s.date > '2027-02-21'));
  const sum = (x) => x.filter((s) => s.date >= today && s.date <= '2027-02-21').reduce((t, s) => t + s.minutes, 0);
  assert.ok(sum(a.sessions) < sum(base));
});

test('당일 통증과 피로를 반영한다', () => {
  const s = { title: 'x', type: 'quality', rpe: 8, minutes: 60, blocks: [] };
  assert.equal(E.dailyAdjust(s, { sleep: 8, fatigue: 2, pain: 5 }).session.type, 'rest');
  assert.equal(E.dailyAdjust(s, { sleep: 5, fatigue: 5, pain: 0 }).session.minutes, 39);
  assert.equal(E.dailyAdjust(s, { sleep: 8, fatigue: 2, pain: 0 }).session, s);
});

test('예측 합계와 목표 배분', () => {
  const pr = E.predict(mk({ stations: { wall: 600 } }));
  assert.ok(Math.abs(pr.rows.reduce((a, r) => a + r.goal, 0) - 5400) < 0.01);
  assert.equal(pr.rows.find((r) => r.id === 'wall').sec, 600);
  assert.ok(pr.total > 4500 && pr.total < 6300, String(pr.total));
});
