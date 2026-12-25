/* 입력, 계획, 기록을 파일 하나로 저장하고 되돌립니다. 기록이 이 브라우저에만 있기 때문에 필요합니다. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const P = node ? require('./predict.js') : root.Predict, B = node ? require('./bridge.js') : root.Bridge, A = node ? require('./analysis.js') : root.Analysis;
  const KEYS = { input: 'hybrid-coach-input-v1', plan: 'hybrid-coach-plan-v1', logs: 'hybrid-coach-logs-v1' }, day = /^\d{4}-\d{2}-\d{2}$/;

  // 다른 파일이나 손상된 파일이면 null. 형식이 맞는 항목만 골라 담음
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || raw.app !== '8x8-coach' || !raw.input || typeof raw.input !== 'object') return null;
    const i = raw.input, input = { sex: i.sex, age: i.age, cm: i.cm, kg: i.kg, t10: i.t10, weeklyKm: i.weeklyKm, record: i.record ? { division: i.record.division, sec: i.record.sec } : null };
    if (Object.keys(P.validate(input)).length) return null;
    const s = raw.plan; let plan = null;
    if (s && typeof s === 'object' && day.test(s.startDate) && P.forSex(input.sex).some((d) => d.id === s.division) && Array.isArray(s.days) && s.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && !Object.keys(B.check(s, s.startDate)).length)
      plan = { division: s.division, goal: s.goal, raceDate: s.raceDate, days: s.days, gym: s.gym, health: s.health, startDate: s.startDate };
    return { input, plan, logs: A.clean(raw.logs) };
  }
  if (node) { module.exports = { clean }; return; }

  const $ = (s) => document.querySelector(s), get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const say = (t) => { $('#backup-msg').textContent = t; };
  $('#save').addEventListener('click', () => {
    const input = get(KEYS.input); if (!input) return say('아직 저장할 내용이 없습니다. 먼저 추천 기록을 확인하세요.');
    const text = JSON.stringify({ app: '8x8-coach', input, plan: get(KEYS.plan), logs: get(KEYS.logs) || {} }, null, 1);
    const a = document.createElement('a'), d = new Date(); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `8x8-coach-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    say('백업 파일을 만들었습니다. 건강 정보가 들어 있으니 안전한 곳에 두세요.');
  });
  $('#restore').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    let data = null; try { if (file.size < 5e6) data = clean(JSON.parse(await file.text())); } catch (x) { /* 아래에서 안내 */ }
    if (!data) return say('이 앱의 백업 파일이 아니거나 내용이 손상됐습니다.');
    if (get(KEYS.input) && !confirm('지금 저장된 입력, 계획, 기록을 백업 내용으로 바꿀까요?')) return;
    try {
      localStorage.setItem(KEYS.input, JSON.stringify(data.input)); localStorage.setItem(KEYS.logs, JSON.stringify(data.logs));
      if (data.plan) localStorage.setItem(KEYS.plan, JSON.stringify(data.plan)); else localStorage.removeItem(KEYS.plan);
      location.reload();
    } catch (x) { say('저장하지 못했습니다. 브라우저의 저장 공간이나 비공개 모드를 확인하세요.'); }
  });
})(typeof self !== 'undefined' ? self : this);
