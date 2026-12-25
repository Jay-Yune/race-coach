/* 디비전별 목표 기록 계산.
   [공식]  디비전과 중량: HYROX Doubles/Relay Rulebook 26/27, hyrox.com
   [자료]  디비전 평균: roxlyfe.com (2026). 표본 수는 공개되지 않음
   [가정]  그 외 계수. 10K·체격과 하이록스 기록의 공개된 회귀식이 없어 이 앱이 정한 값 */
(function (root) {
  'use strict';
  // avg: 디비전 평균(초). 릴레이는 공개된 평균을 찾지 못함
  const DIVISIONS = [
    { id: 'm-open', sex: 'm', kind: 'single', name: 'HYROX MEN', ko: '싱글 오픈', avg: 5276 },
    { id: 'm-pro', sex: 'm', kind: 'single', pro: true, name: 'HYROX MEN PRO', ko: '싱글 프로', avg: 4861 },
    { id: 'm-dbl', sex: 'm', kind: 'double', name: 'HYROX DOUBLES MEN', ko: '더블 오픈', avg: 4669 },
    { id: 'm-dblpro', sex: 'm', kind: 'double', pro: true, name: 'HYROX DOUBLES MEN PRO', ko: '더블 프로', avg: 4193 },
    { id: 'f-open', sex: 'f', kind: 'single', name: 'HYROX WOMEN', ko: '싱글 오픈', avg: 5782 },
    { id: 'f-pro', sex: 'f', kind: 'single', pro: true, name: 'HYROX WOMEN PRO', ko: '싱글 프로', avg: 5196 },
    { id: 'f-dbl', sex: 'f', kind: 'double', name: 'HYROX DOUBLES WOMEN', ko: '더블 오픈', avg: 5364 },
    { id: 'f-dblpro', sex: 'f', kind: 'double', pro: true, name: 'HYROX DOUBLES WOMEN PRO', ko: '더블 프로', avg: 4789 },
    { id: 'x-dbl', sex: 'x', kind: 'double', mixed: true, name: 'HYROX DOUBLES MIXED', ko: '혼성 더블', avg: 5044 },
    { id: 'm-relay', sex: 'm', kind: 'relay', name: 'HYROX RELAY MEN', ko: '릴레이', avg: null },
    { id: 'f-relay', sex: 'f', kind: 'relay', name: 'HYROX RELAY WOMEN', ko: '릴레이', avg: null },
    { id: 'x-relay', sex: 'x', kind: 'relay', mixed: true, name: 'HYROX RELAY MIXED', ko: '혼성 릴레이', avg: null }
  ];
  const forSex = (sex) => DIVISIONS.filter((d) => d.sex === sex || d.sex === 'x');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // 오픈 평균 선수의 추정 상태. 10K와 구간 기록을 이 값에 놓으면 총합이 오픈 평균과 2분 이내로 맞음
  const REF = {
    m: { t10: 2880, kg: 78, cm: 175, st: { ski: 275, push: 170, pull: 320, burpee: 360, row: 285, farmers: 130, lunge: 310, wall: 448 }, rox: 420 },
    f: { t10: 3240, kg: 62, cm: 163, st: { ski: 315, push: 160, pull: 320, burpee: 420, row: 320, farmers: 140, lunge: 320, wall: 448 }, rox: 450 }
  };
  const HEAVY = { push: 1.3, pull: 1.35, farmers: 1.2, lunge: 1.2, wall: 1.2 };
  const SEX_GAP = REF.f.t10 / REF.m.t10;

  // 주간 거리가 많을수록 스테이션 뒤 러닝 속도 저하가 작다고 가정 (10K 페이스의 107~116%)
  const fade = (km) => 1.07 + 0.09 * Math.exp(-km / 25);

  function athlete(p) {
    const r = REF[p.sex], level = Math.pow(p.t10 / r.t10, 0.75);
    const leanCap = 27 * Math.pow(p.cm / 100, 2); // BMI 27을 넘는 체중은 힘으로 계산하지 않음
    const kg = Math.min(p.kg, leanCap);
    const power = clamp(Math.pow(r.kg / kg, 0.25), 0.92, 1.1), carry = clamp(Math.pow(p.kg / r.kg, 0.25), 0.92, 1.15);
    const age = 1 + Math.max(0, p.age - 40) * 0.004;
    const st = {};
    for (const k of Object.keys(r.st)) st[k] = r.st[k] * level * age * (k === 'burpee' ? carry : k === 'lunge' ? 1 : power);
    st.wall *= clamp(1 - (p.cm - r.cm) * 0.003, 0.93, 1.07);
    return { sex: p.sex, run: p.t10 / 10 * fade(p.weeklyKm), fresh: p.t10 / 10, st, rox: r.rox * level };
  }
  // 혼성 팀원: 같은 수준의 이성. 체격은 기준값
  function partnerOf(p) {
    const sex = p.sex === 'm' ? 'f' : 'm';
    return { sex, age: p.age, kg: REF[sex].kg, cm: REF[sex].cm, t10: p.t10 * (sex === 'f' ? SEX_GAP : 1 / SEX_GAP), weeklyKm: p.weeklyKm };
  }
  const sum = (st, f) => Object.entries(st).reduce((a, [k, v]) => a + v * (f ? f[k] || 1 : 1), 0);

  // 평균적인 스테이션 숙련도를 가진 사람의 예상 기록
  function parts(p, d) {
    const me = athlete(p), mate = d.mixed ? athlete(partnerOf(p)) : me;
    if (d.kind === 'single') return { run: me.run * 8 * (d.pro ? 1.02 : 1), st: sum(me.st, d.pro && HEAVY), rox: me.rox };
    if (d.kind === 'double') {
      // 둘이 함께 뛰므로 느린 쪽 페이스. 혼성은 남자 오픈 중량
      const work = (a) => sum(a.st, d.pro || (d.mixed && a.sex === 'f') ? HEAVY : null);
      const a = work(me), b = work(mate);
      return { run: Math.max(me.run, mate.run) * 8 * 0.97 * (d.pro ? 1.01 : 1), st: 0.82 * 2 / (1 / a + 1 / b), rox: Math.max(me.rox, mate.rox) * 0.9 };
    }
    return { run: (me.fresh + mate.fresh) / 2 * 8 * 0.95, st: (sum(me.st) + sum(mate.st)) / 2 * 0.9, rox: (me.rox + mate.rox) / 2 * 0.8 };
  }
  // [공식] 규정집 26/27 중량. 썰매는 썰매 무게 포함
  const LOADS = [{ push: 102, pull: 78, farmers: 16, lunge: 10, wall: 4 }, { push: 152, pull: 103, farmers: 24, lunge: 20, wall: 6 }, { push: 202, pull: 153, farmers: 32, lunge: 30, wall: 9 }];
  function loadsFor(p, d) {
    if (d.kind === 'double' && d.mixed) return LOADS[1];
    return LOADS[(p.sex === 'm' ? 1 : 0) + (d.pro ? 1 : 0)];
  }
  // 목표 기록을 러닝, 스테이션, 전환으로 나눕니다. 세 값의 합은 목표와 같습니다.
  function target(p, id, goal) {
    const d = DIVISIONS.find((x) => x.id === id), x = parts(p, d), run = x.run, st = x.st * 0.93, rox = x.rox * 0.85, k = goal / (run + st + rox);
    const heavy = d.pro || (d.mixed && d.kind === 'double' && p.sex === 'f'), sec = athlete(p).st;
    for (const s of Object.keys(sec)) if (heavy) sec[s] *= HEAVY[s] || 1;
    return { d, run: run * k, st: st * k, rox: rox * k, racePace: Math.max(run * k / 8, p.t10 / 10 * 0.93), loads: loadsFor(p, d), stationSec: sec };
  }
  const total = (x) => x.run + x.st + x.rox;

  function recommend(p) {
    const list = forSex(p.sex), rec = p.record && list.find((d) => d.id === p.record.division);
    let personal = 1;
    if (rec) personal = Math.pow(clamp(p.record.sec / total(parts(p, rec)), 0.65, 1.6), rec.kind === 'single' ? 0.7 : 0.4);
    const spread = rec ? (rec.kind === 'single' ? 0.03 : 0.04) : 0.05;
    return list.map((d) => {
      const x = parts(p, d);
      // 베스트 컨디션: 스테이션과 전환이 잘 준비된 상태
      let best = (x.run + x.st * 0.93 + x.rox * 0.85) * personal;
      const mine = rec === d ? p.record.sec : null;
      if (mine) best = Math.min(best, mine * 0.99); // 이미 낸 기록보다 느리게 추천하지 않음
      return { d, best, low: best * (1 - spread), high: best * (1 + spread), vsAvg: d.avg ? d.avg - best : null, mine };
    });
  }

  function validate(p) {
    const e = {}, n = (v, a, b) => typeof v === 'number' && isFinite(v) && v >= a && v <= b;
    if (!['m', 'f'].includes(p.sex)) e.sex = '성별을 선택하세요.';
    if (!n(p.age, 16, 90)) e.age = '16~90세로 입력하세요.';
    if (!n(p.cm, 130, 220)) e.cm = '130~220cm로 입력하세요.';
    if (!n(p.kg, 35, 180)) e.kg = '35~180kg으로 입력하세요.';
    if (!n(p.t10, 1580, 6000)) e.t10 = '10K 기록은 27분~1시간 40분 사이로 입력하세요.';
    if (!n(p.weeklyKm, 0, 200)) e.weeklyKm = '0~200km로 입력하세요.';
    if (p.record) {
      if (!e.sex && !forSex(p.sex).some((d) => d.id === p.record.division)) e.record = '출전한 디비전을 선택하세요.';
      else if (!n(p.record.sec, 2700, 14400)) e.record = '하이록스 기록은 45분~4시간 사이로 입력하세요.';
    }
    return e;
  }
  const api = { DIVISIONS, forSex, parts, total, target, recommend, validate, REF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Predict = api;
})(typeof self !== 'undefined' ? self : this);
