/* 첫 화면 입력과 목표 디비전을 훈련 엔진의 형식으로 이어 줍니다. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const E = node ? require('./engine.js') : root.Engine, P = node ? require('./predict.js') : root.Predict;
  const GYM = { full: ['sled', 'ski', 'row', 'sandbag', 'kb', 'wallball', 'barbell'], basic: ['row', 'kb', 'barbell'] };

  // logs: 날짜별 운동 기록. 최근 7일 기록으로 앞으로 7일의 양을 조절
  function build(p, s, today, logs) {
    const el = {};
    for (const [d, l] of Object.entries(logs || {})) if (d >= s.startDate) el[d] = { rpe: l.effort, plannedRpe: l.plannedRpe, pain: l.pain ? 4 : 0 };
    const t = P.target(p, s.division, s.goal);
    const plan = E.buildPlan({
      startDate: s.startDate, raceDate: s.raceDate, division: 'open', goal: s.goal, kind: t.d.kind,
      sex: p.sex, age: p.age, run10k: p.t10, weeklyKm: p.weeklyKm, pain: 0, restricted: s.health,
      level: 'middle', weak: [], stations: {}, stationSec: t.stationSec, loads: t.loads, racePace: t.racePace,
      days: s.days, sessionMin: 60, longMin: 90, equipment: GYM[s.gym]
    }, el, today || s.startDate);
    return { target: t, adjust: plan.adjust, weeks: plan.weeks, sessions: plan.sessions };
  }
  function check(s, today) {
    const e = {}, date = /^\d{4}-\d{2}-\d{2}$/.test(s.raceDate || '');
    if (!(s.goal >= 2700 && s.goal <= 14400)) e.goal = '목표 기록은 45분~4시간으로 입력하세요.';
    if (!date) e.raceDate = '대회 날짜를 입력하세요.';
    else { const n = E.diffDays(today, s.raceDate); if (!(n >= 14 && n <= 371)) e.raceDate = '2주 뒤부터 1년 안의 날짜를 입력하세요.'; }
    if (!Array.isArray(s.days) || s.days.length < 3 || s.days.length > 6) e.days = '3~6일을 선택하세요.';
    if (!GYM[s.gym]) e.gym = '운동 장소를 선택하세요.';
    if (typeof s.health !== 'boolean') e.health = '해당 여부를 선택하세요.';
    return e;
  }
  const api = { build, check };
  if (node) module.exports = api; else root.Bridge = api;
})(typeof self !== 'undefined' ? self : this);
