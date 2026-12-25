/* 훈련 계산 엔진. 화면과 분리된 순수 함수만 둡니다. (브라우저와 Node 테스트에서 함께 사용) */
(function (root) {
  'use strict';

  // ---------- 날짜 (YYYY-MM-DD 문자열, 시간대 영향 없음) ----------
  const DAY = 86400000;
  const toMs = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (s, n) => new Date(toMs(s) + n * DAY).toISOString().slice(0, 10);
  const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
  const weekday = (s) => (new Date(toMs(s)).getUTCDay() + 6) % 7; // 월=0 … 일=6
  const monday = (s) => addDays(s, -weekday(s));

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const fmtTime = (sec) => {
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };
  const pace = (sec) => fmtTime(Math.round(sec / 5) * 5) + '/km';

  // ---------- 종목과 규격 ----------
  // 중량: PUMA 공식 파트너 안내(2026-12-23 갱신). 썰매는 썰매 무게 포함.
  const LIGHT = { push: 102, pull: 78, farmers: 16, lunge: 10, wall: 4 };
  const MID = { push: 152, pull: 103, farmers: 24, lunge: 20, wall: 6 };
  const HEAVY = { push: 202, pull: 153, farmers: 32, lunge: 30, wall: 9 };

  function loads(p) {
    if (p.loads) return p.loads;
    if (p.division === 'pro') return p.sex === 'm' ? HEAVY : MID;
    if (p.division === 'mixed') return MID;
    return p.sex === 'm' ? MID : LIGHT;
  }

  // base: [남, 여] 오픈 중급자 기준 추정 시간(초). 순위 데이터가 아니라 앱의 출발값.
  const STATIONS = [
    { id: 'ski', name: '스키에르그', full: 1000, unit: 'm', step: 50, base: [280, 315], eq: 'ski', load: () => '', sub: '밴드 풀다운 + 버피' },
    { id: 'push', name: '썰매 밀기', full: 50, unit: 'm', step: 12.5, base: [174, 157], eq: 'sled', load: (l) => `${l.push}kg (썰매 포함)`, sub: '레그프레스 또는 무거운 고블릿 스쿼트 20회' },
    { id: 'pull', name: '썰매 끌기', full: 50, unit: 'm', step: 12.5, base: [341, 341], eq: 'sled', load: (l) => `${l.pull}kg (썰매 포함)`, sub: '시티드 로우 또는 밴드 로우 25회' },
    { id: 'burpee', name: '버피 브로드 점프', full: 80, unit: 'm', step: 10, base: [360, 390], eq: null, load: () => '', sub: '' },
    { id: 'row', name: '로잉', full: 1000, unit: 'm', step: 50, base: [285, 320], eq: 'row', load: () => '', sub: '실내 자전거 강하게 3분' },
    { id: 'farmers', name: '파머스 캐리', full: 200, unit: 'm', step: 25, base: [130, 141], eq: 'kb', load: (l) => `${l.farmers}kg × 2`, sub: '덤벨이나 무거운 가방 들고 걷기' },
    { id: 'lunge', name: '샌드백 런지', full: 100, unit: 'm', step: 10, base: [320, 310], eq: 'sandbag', load: (l) => `${l.lunge}kg`, sub: '덤벨 또는 배낭 메고 워킹 런지' },
    { id: 'wall', name: '월볼', full: 100, unit: '회', step: 5, base: [448, 448], eq: 'wallball', load: (l) => `${l.wall}kg`, sub: '덤벨 스러스터(가볍게)' }
  ];
  const LEVEL = { beginner: 1.22, middle: 1.0, advanced: 0.82 };
  const PRO = { push: 1.3, pull: 1.25, farmers: 1.15, lunge: 1.15, wall: 1.15 };

  // ---------- 러닝 능력 (Daniels–Gilbert 산식) ----------
  const vo2At = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v; // v: m/분
  const fraction = (min) => 0.8 + 0.1894393 * Math.exp(-0.012778 * min) + 0.2989558 * Math.exp(-0.1932605 * min);
  const vdot = (meters, sec) => vo2At(meters / (sec / 60)) / fraction(sec / 60);
  const paceAt = (vo2) => { // 초/km
    const a = 0.000104, b = 0.182258, c = -4.6 - vo2;
    return 60000 / ((-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a));
  };

  function runProfile(p) {
    let t5 = p.run5k, provisional = false;
    if (!t5 && p.run10k) t5 = p.run10k * Math.pow(0.5, 1.06);
    if (!t5) {
      provisional = true;
      t5 = (p.sex === 'm' ? 1740 : 1980) * (1 + Math.max(0, p.age - 40) * 0.008);
    }
    const v = vdot(5000, t5);
    return {
      t5, vdot: v, provisional,
      easyFast: paceAt(v * 0.7), easySlow: paceAt(v * 0.6),
      threshold: paceAt(v * 0.88), interval: paceAt(v * 0.975),
      race: p.racePace || (t5 / 5) * 1.15 // 스테이션 피로를 반영한 추정
    };
  }

  function heartRate(p) {
    if (p.hrMeds) return null;
    const max = p.hrMax || Math.round(208 - 0.7 * p.age);
    const rest = p.hrRest;
    const at = rest ? (f) => Math.round(rest + (max - rest) * f) : (f) => Math.round(max * f);
    return {
      max, estimated: !p.hrMax,
      easy: rest ? [at(0.6), at(0.72)] : [at(0.65), at(0.77)],
      threshold: rest ? [at(0.82), at(0.89)] : [at(0.86), at(0.91)]
    };
  }

  // ---------- 레이스 예측 ----------
  function predict(p) {
    const run = runProfile(p), si = p.sex === 'm' ? 0 : 1;
    const team = p.division === 'doubles' || p.division === 'mixed';
    const share = team ? 0.72 : 1; // 더블은 스테이션을 나눠 수행
    const rows = STATIONS.map((s) => {
      const ref = s.base[si] * (p.division === 'pro' ? PRO[s.id] || 1 : 1) * share;
      const rec = p.stations && p.stations[s.id];
      return { id: s.id, name: s.name, sec: rec || ref * LEVEL[p.level], ref, measured: !!rec };
    });
    const runRef = (p.sex === 'm' ? 315 : 345) * 8;
    const runRow = { id: 'run', name: '러닝 8km', sec: run.race * 8, ref: runRef, measured: !run.provisional };
    const rox = { id: 'rox', name: '전환 구간', sec: 450 * LEVEL[p.level], ref: 450, measured: false };
    const all = [runRow, ...rows, rox];
    const total = all.reduce((a, r) => a + r.sec, 0);
    const goal = p.goal || null;
    if (goal) all.forEach((r) => { r.goal = r.sec * goal / total; });
    const weak = all.slice().sort((a, b) => (b.sec - b.ref) - (a.sec - a.ref))[0];
    const measured = all.filter((r) => r.measured).length;
    return { rows: all, total, goal, weak, weakBehind: weak.sec > weak.ref + 5, measured, count: all.length, gapPct: goal ? (total - goal) / total : null };
  }

  function weakOrder(p) {
    const pr = predict(p), chosen = p.weak || [];
    return STATIONS.map((s, i) => {
      const r = pr.rows.find((x) => x.id === s.id);
      return { s, i, score: (chosen.includes(s.id) ? 1 : 0) + (r.measured ? clamp(r.sec / r.ref - 1, -0.5, 1) : 0) };
    }).sort((a, b) => b.score - a.score || a.i - b.i);
  }

  // ---------- 주기화 ----------
  function weeksOf(p) {
    const first = monday(p.startDate), n = diffDays(first, monday(p.raceDate)) / 7 + 1;
    const taper = n >= 8 ? 2 : 1, rest = n - taper;
    const specific = Math.round(rest * 0.28), build = Math.round(rest * 0.33), base = rest - specific - build;
    const deloadEvery = p.age >= 45 ? 3 : 4;
    const cap = Math.max({ 3: 26, 4: 36, 5: 46, 6: 56 }[p.days.length], p.weeklyKm);
    let km = Math.max(p.weeklyKm, 8);
    const out = [];
    for (let i = 0; i < n; i++) {
      const phase = i < base ? 'base' : i < base + build ? 'build' : i < rest ? 'specific' : 'taper';
      const deload = phase !== 'taper' && (i + 1) % deloadEvery === 0;
      const weeksOut = n - 1 - i;
      let target;
      if (phase === 'taper') target = km * (weeksOut === 0 ? 0.35 : 0.65);
      else if (deload) target = km * 0.7;
      else { if (i > 0) km = Math.min(km * 1.07, cap); target = km; }
      const phaseWeek = phase === 'base' ? i : phase === 'build' ? i - base : phase === 'specific' ? i - base - build : i - rest;
      const phaseLen = { base, build, specific, taper }[phase];
      out.push({ index: i, start: addDays(first, i * 7), phase, deload, km: target, weeksOut, phaseWeek, progress: phaseLen > 1 ? phaseWeek / (phaseLen - 1) : 1 });
    }
    return out;
  }

  const TEMPLATES = { 4: ['quality', 'strength', 'hybrid', 'long'], 5: ['quality', 'strength', 'easy', 'hybrid', 'long'], 6: ['quality', 'strength', 'easy', 'strength2', 'hybrid', 'long'] };
  function templateFor(n, w) {
    if (n !== 3) return TEMPLATES[n];
    const third = w.phase === 'base' ? 'long' : w.phase === 'specific' ? 'hybrid' : w.phaseWeek % 2 ? 'long' : 'hybrid';
    return ['quality', 'strength', third];
  }

  // ---------- 세션 만들기 ----------
  const block = (h, items) => ({ h, items: items.filter(Boolean) });

  function qualityMain(w, r, budgetMin, kmCap, relay) {
    const odd = w.phaseWeek % 2 === 1;
    let c;
    if (w.phase === 'base') c = odd ? { m: 1000, p: r.threshold, rest: 90, n: 3 + Math.round(w.progress * 3), t: '역치 1km 반복' } : { m: 600, p: r.threshold, rest: 60, n: 5 + Math.round(w.progress * 3), t: '역치 600m 반복' };
    else if (w.phase === 'build') c = odd ? { m: 2000, p: r.threshold, rest: 120, n: 3, t: '긴 역치 반복' } : { m: 800, p: r.interval, rest: 120, n: 4 + Math.round(w.progress * 2), t: '최대산소섭취량 인터벌' };
    else if (w.phase === 'specific') c = odd ? { m: 1000, p: r.threshold, rest: 75, n: 5, t: '역치 1km 반복' } : { m: 1000, p: r.race * 0.97, rest: 45, n: 6 + Math.round(w.progress * 2), t: '레이스 페이스 1km 반복' };
    else c = { m: 1000, p: r.race * 0.98, rest: 90, n: 3, t: '레이스 페이스 점검' };
    if (relay && w.phase === 'specific' && c.t.startsWith('레이스')) { c.n = 5; c.rest = 120; }
    if (w.deload) c.n = Math.ceil(c.n * 0.6);
    const mins = () => c.n * (c.m / 1000 * c.p + c.rest) / 60;
    while (c.n > 2 && (mins() > budgetMin || c.n * c.m / 1000 > kmCap)) c.n--;
    while (c.m > 400 && (mins() > budgetMin || c.n * c.m / 1000 > kmCap + 0.01)) c.m -= 200;
    c.mins = mins(); c.km = c.n * c.m / 1000;
    return c;
  }

  function stationWork(s, frac, p, l) {
    const has = !s.eq || p.equipment.includes(s.eq);
    const amount = Math.max(s.step, Math.round(s.full * frac / s.step) * s.step);
    if (!has) return `${s.name} 대체: ${s.sub} (약 ${Math.max(1, Math.round(predictSec(s, p) * frac / 60))}분)`;
    const load = s.load(l);
    return `${s.name} ${amount}${s.unit}${load ? ' · ' + load : ''}`;
  }
  function predictSec(s, p) {
    return (p.stationSec && p.stationSec[s.id]) || (p.stations && p.stations[s.id]) || s.base[p.sex === 'm' ? 0 : 1] * LEVEL[p.level];
  }

  function hybridSession(w, p, r, factor) {
    const l = loads(p), order = weakOrder(p), relay = p.kind === 'relay', double = p.kind === 'double';
    const sim = !relay && w.phase === 'specific' && !w.deload && (w.weeksOut === 3 || w.weeksOut === 5) && p.longMin >= 60 && factor >= 0.9;
    let frac = sim ? 0.5 : { base: 0.4, build: 0.6, specific: 0.8, taper: 0.4 }[w.phase];
    if (relay) frac = { base: 0.5, build: 0.75, specific: 1, taper: 0.4 }[w.phase];
    else if (double) frac = { base: 0.35, build: 0.5, specific: 0.6, taper: 0.35 }[w.phase];
    if (sim) frac = 0.5;
    let dist = sim ? 1000 : { base: 600, build: 800, specific: 1000, taper: 600 }[w.phase];
    let rounds = sim ? 8 : { base: 3, build: 4, specific: 5, taper: 3 }[w.phase];
    if (relay) rounds = { base: 3, build: 3, specific: 4, taper: 2 }[w.phase];
    const gap = relay ? 180 : 40; // 릴레이는 차례를 기다리는 만큼 쉬고 다시 전력
    if (w.deload) { rounds = Math.max(2, rounds - 2); frac *= 0.75; }
    rounds = sim ? 8 : Math.max(2, Math.round(rounds * factor));
    const budget = (sim ? p.longMin : p.sessionMin) - 17;
    // 약점 2개는 매번, 나머지는 주마다 돌아가며
    const weak = order.filter((x) => x.score > 0).slice(0, 2);
    const others = STATIONS.map((s, i) => ({ s, i })).filter((x) => !weak.some((y) => y.i === x.i));
    const shift = (w.index * 3) % others.length;
    const queue = [...weak, ...others.slice(shift), ...others.slice(0, shift)];
    const pick = () => queue.slice(0, rounds).sort((a, b) => a.i - b.i).map((x) => x.s);
    const mins = () => pick().reduce((a, s) => a + (dist / 1000 * r.race + predictSec(s, p) * frac + gap) / 60, 0);
    if (sim) while (dist > 400 && mins() > budget) dist -= 100;
    else {
      while (rounds > 2 && mins() > budget) rounds--;
      while (dist > 400 && mins() > budget) dist -= 100;
      while (frac > 0.25 && mins() > budget) frac -= 0.05;
    }
    const list = pick();
    return {
      type: 'hybrid', key: `${rounds}라운드: 러닝 ${dist}m + ${sim ? '스테이션 8개' : list.map((s) => s.name).join(', ')}`, title: sim ? (double ? '더블 모의 레이스' : '하프 모의 레이스') : '러닝 + 스테이션 결합', rpe: sim ? 8 : w.phase === 'base' || w.phase === 'taper' ? 6 : 7,
      minutes: Math.round(mins() + 17), km: rounds * dist / 1000,
      purpose: sim ? (double ? '스테이션을 반씩 나눠 맡는 실제 경기 분량입니다. 가능하면 파트너와 함께 교대 순서를 맞춰보세요.' : '스테이션을 절반 분량으로 8개 모두 통과하며 페이스, 전환, 보급을 점검합니다.') : relay ? '한 구간을 전력으로 하고 쉬었다가 다시 전력으로 하는 릴레이 리듬을 익힙니다.' : '스테이션 직후 무거워진 다리로 페이스를 되찾는 능력을 기릅니다.',
      blocks: [
        block('준비 12분', ['가벼운 조깅 6분', '고관절·발목 가동성, 스쿼트 10회, 런지 10회', '60m 가속주 3회']),
        block(sim ? '8라운드, 순서대로' : `${rounds}라운드, 순서대로`, list.map((s, i) => `${i + 1}. 러닝 ${dist}m @ ${pace(r.race)} → ${stationWork(s, frac, p, l)}`)),
        relay && block('휴식', ['라운드 사이 3분 걷기']),
        block('정리 5분', ['걷기와 호흡 정리', '각 러닝 구간 기록 차이가 10초 안이면 성공입니다.'])
      ].filter(Boolean)
    };
  }

  function strengthSession(w, p, second, factor) {
    const l = loads(p), bar = p.equipment.includes('barbell'), short = p.sessionMin < 60;
    const sc = { base: [3, 8, 0.68], build: [4, 5, 0.78], specific: [3, 4, 0.8], taper: [2, 3, 0.7] }[w.phase];
    let sets = sc[0] - (w.deload ? 1 : 0); if (factor < 0.9) sets--; sets = Math.max(1, sets);
    const reps = sc[1], rir = w.phase === 'base' ? 3 : 2;
    const wt = (rm, f) => rm ? `${Math.round(rm * f / 2.5) * 2.5}kg` : `${rir}회 더 할 수 있는 무게`;
    const f = w.phase === 'base' ? sc[2] + w.progress * 0.04 : sc[2];
    const order = weakOrder(p), st = order[(w.index + (second ? 3 : 0)) % (order[0].score > 0 && !second ? 3 : 8)].s;
    const skill = `${stationWork(st, w.phase === 'taper' ? 0.25 : 0.4, p, l)} × ${w.deload || w.phase === 'taper' ? 1 : 2}세트, 자세 우선`;
    const erg = ['ski', 'row'].filter((e) => p.equipment.includes(e));
    const e = erg.length ? (erg[w.index % erg.length] === 'ski' ? '스키에르그' : '로잉') : null;
    const n = w.deload || w.phase === 'taper' ? 3 : 5;
    const main = second ? [
      `불가리안 스플릿 스쿼트 ${sets}×8 (좌우 각각)`,
      `${bar ? '벤트오버 로우' : '덤벨 로우'} ${sets}×8`,
      `${bar ? '푸시프레스' : '덤벨 푸시프레스'} ${sets}×6`,
      short ? '' : '팔로프 프레스 또는 사이드 플랭크 3×30초'
    ] : [
      bar ? `백스쿼트 ${sets}×${reps} · ${wt(p.squat, f)}` : `고블릿 스쿼트(느리게 내려가기) ${sets}×${reps + 4} · ${rir}회 남기기`,
      bar ? `데드리프트 ${Math.max(1, sets - 1)}×${Math.min(reps, 6)} · ${wt(p.deadlift, f)}` : `한 다리 루마니안 데드리프트 ${sets}×10 (좌우 각각)`,
      `풀업 또는 랫풀다운 ${sets}×8`,
      short ? '' : '종아리 들기 3×12, 플랭크 3×40초'
    ];
    const minutes = Math.min(p.sessionMin, Math.round((short ? 40 : 52) * (w.deload || w.phase === 'taper' ? 0.75 : 1)));
    return {
      type: 'strength', key: second ? '스플릿 스쿼트, 로우, 푸시프레스' : bar ? `스쿼트 ${sets}×${reps}, 데드리프트, ${st.name} 연습` : `고블릿 스쿼트, 한 다리 데드리프트, ${st.name} 연습`, title: second ? '상체·한 다리 근력 + 에르그' : '전신 근력 + 스테이션 기술', rpe: w.deload || w.phase === 'taper' ? 5 : 7, minutes, km: 0,
      purpose: second ? '당기기 힘과 좌우 균형, 심폐 능력을 다리 충격 없이 보강합니다.' : '썰매와 런지를 여유 있게 처리할 최대근력을 만듭니다.',
      blocks: [
        block('준비 8분', ['로잉이나 조깅 4분', '고관절·흉추 가동성', '첫 종목 가벼운 무게로 2세트']),
        block('근력', main),
        block(second ? '에르그' : '스테이션 기술', [second ? (e ? `${e} 500m × ${n} · RPE 7, 휴식 90초` : `실내 자전거 또는 줄넘기 2분 × ${n} · RPE 7, 휴식 60초`) : skill])
      ]
    };
  }

  function easyRun(p, r, hr, minutes, long, w) {
    const walk = p.weeklyKm < 5 && w.index < 6;
    const hrText = hr ? ` · 심박 ${hr.easy[0]}~${hr.easy[1]}` : '';
    const strides = !long && !w.deload;
    return {
      type: long ? 'long' : 'easy', key: `${pace(r.easyFast)}~${pace(r.easySlow)}`, title: long ? '긴 유산소 러닝' : '편한 러닝', rpe: long ? 4 : 3, minutes, km: minutes * 60 / ((r.easyFast + r.easySlow) / 2),
      purpose: long ? '오래 버티는 심폐 기반을 만듭니다. 느리게 뛰는 것이 정답입니다.' : '피로를 더하지 않고 러닝 거리를 쌓습니다.',
      blocks: [
        block('본 운동', [`${minutes}분 @ ${pace(r.easyFast)}~${pace(r.easySlow)}${hrText}`, walk ? '4분 뛰고 1분 걷기를 반복하세요.' : '문장으로 대화할 수 있는 강도입니다.', strides && '마지막에 80m 가속주 4회']),
        block('마무리', ['종아리와 고관절 스트레칭 5분'])
      ]
    };
  }

  function testSession(p, r) {
    return {
      type: 'test', key: '평지나 트랙에서 5km 전력', title: '5km 기록 측정', rpe: 9, minutes: Math.round(r.t5 / 60 + 22), km: 7.5,
      purpose: `5km 기록에 2.08을 곱하면 10K 환산 기록입니다. 첫 화면의 10K 기록을 바꾸면 훈련 페이스가 다시 계산됩니다.`,
      blocks: [
        block('준비 15분', ['가벼운 조깅 10분', '가동성 운동 후 80m 가속주 3회']),
        block('측정', ['평지나 트랙에서 5km', `첫 1km는 ${pace(r.t5 / 5 + 8)} 정도로 참고 출발`, '힘들면 걷기를 섞어도 됩니다. 그 기록이 출발점입니다.']),
        block('정리 7분', ['걷기와 호흡 정리', r.t5 / 60 + 22 > p.sessionMin && '이날은 평소보다 시간이 더 필요합니다.'])
      ]
    };
  }

  function shakeout(p, r, hr, daysOut) {
    const sharp = daysOut >= 4;
    return {
      type: 'easy', key: sharp ? '편하게 20분, 400m × 3' : '편하게 15분, 가속주 3회', title: sharp ? '짧은 감각 유지 러닝' : '레이스 직전 몸 풀기', rpe: sharp ? 4 : 2, minutes: sharp ? 30 : 20, km: sharp ? 4 : 2.5,
      purpose: '피로를 남기지 않고 몸의 감각만 깨웁니다.',
      blocks: [block('본 운동', [`${sharp ? 20 : 15}분 편하게 @ ${pace(r.easyFast)}~${pace(r.easySlow)}`, sharp ? `400m × 3 @ ${pace(r.race)}, 90초 걷기` : '80m 가속주 3회', '새로운 운동, 신발, 음식은 시도하지 않습니다.'])]
    };
  }

  function raceSession(p, pr, r) {
    return {
      type: 'race', key: '연습한 대로, 처음은 여유 있게', title: '레이스 데이', rpe: 9, minutes: Math.round((pr.goal || pr.total) / 60), km: p.kind === 'relay' ? 2 : 8,
      purpose: '준비한 페이스를 그대로 실행하는 날입니다.',
      blocks: [
        block('준비 20분', ['가벼운 조깅 8분, 가동성 운동', '60m 가속주 3회', '출발 10분 전까지 체온 유지']),
        block('전략', [`첫 러닝은 ${pace(r.race + 5)}보다 빠르지 않게`, p.kind === 'double' && '러닝은 항상 함께. 스테이션은 지치기 전에 짧게 자주 교대', p.kind === 'relay' && '내 차례 5분 전부터 다시 몸 풀기, 교대 위치 미리 확인', '썰매는 짧고 빠른 걸음으로, 멈추기 전에 계획한 지점에서 쉬기', '월볼은 처음부터 나눠서. 예: 20-20-20-20-20', '스테이션을 나온 뒤 첫 200m는 호흡 회복에 쓰기'])
      ]
    };
  }

  function buildWeek(p, w, factor, state) {
    const r = runProfile(p), hr = heartRate(p), pr = predict(p), f = factor || 1;
    const names = templateFor(p.days.length, w), days = p.days.slice().sort((a, b) => a - b);
    const out = [], km = w.km * f, longRunMin = p.longMin;
    const made = {};
    names.forEach((n) => {
      if (n === 'quality') {
        const c = qualityMain(w, r, p.sessionMin - 17, Math.max(2, km * 0.38), p.kind === 'relay');
        made[n] = {
          type: 'quality', key: `${c.m >= 1000 ? c.m / 1000 + 'km' : c.m + 'm'} × ${c.n}, ${pace(c.p)}`, title: c.t, rpe: w.phase === 'taper' || w.deload ? 6 : c.p === r.interval ? 8 : 7, minutes: Math.round(c.mins + 17), km: c.km + 2.5,
          purpose: c.p === r.interval ? '심폐 능력의 천장을 끌어올립니다.' : c.p === r.threshold ? '젖산이 쌓이기 직전의 속도를 높입니다. 하이록스 러닝의 핵심입니다.' : '레이스 리듬을 몸에 익힙니다.',
          blocks: [
            block('준비 12분', ['가벼운 조깅 8분', '가동성 운동 후 80m 가속주 3회']),
            block('본 운동', [`${c.m >= 1000 ? c.m / 1000 + 'km' : c.m + 'm'} × ${c.n} @ ${pace(c.p)}`, `반복 사이 ${c.rest}초 천천히 조깅 또는 걷기`, hr && c.p === r.threshold && `후반 심박 ${hr.threshold[0]}~${hr.threshold[1]}`, '마지막 반복도 같은 속도로 끝낼 수 있어야 합니다.']),
            block('정리 5분', ['조깅 후 걷기'])
          ]
        };
      } else if (n === 'hybrid') made[n] = hybridSession(w, p, r, f);
      else if (n === 'strength') made[n] = strengthSession(w, p, false, f);
      else if (n === 'strength2') made[n] = strengthSession(w, p, true, f);
    });
    const used = Object.values(made).reduce((a, s) => a + s.km, 0);
    const easyPace = (r.easyFast + r.easySlow) / 2, left = Math.max(0, km - used) * easyPace / 60;
    const both = names.includes('easy');
    const round5 = (x) => Math.round(x / 5) * 5;
    if (names.includes('long')) {
      const growthCap = 45 + w.index * 5; // 첫 주부터 길게 뛰지 않도록
      const simWeek = made.hybrid && made.hybrid.title.includes('모의');
      const phaseCap = simWeek ? 40 : w.phase === 'specific' ? 75 : w.phase === 'taper' ? 50 : 120; // 모의 레이스 다음 날은 짧게
      const long = clamp(left * (both ? 0.62 : 1), 25, Math.min(longRunMin, growthCap, phaseCap) * (w.deload ? 0.7 : 1));
      made.long = easyRun(p, r, hr, round5(long), true, w);
    }
    if (both) made.easy = easyRun(p, r, hr, round5(clamp(left * 0.38, 20, Math.min(p.sessionMin, 60))), false, w);

    days.forEach((d, i) => {
      const date = addDays(w.start, d), daysOut = diffDays(date, p.raceDate);
      if (date < p.startDate || daysOut <= 1) return;
      let s = made[names[i]], kind = names[i];
      if (daysOut <= 6) s = daysOut === 2 || daysOut >= 4 ? shakeout(p, r, hr, daysOut) : null;
      else if (kind === 'quality' && daysOut >= 14 && w.phase !== 'taper' && !p.restricted && p.pain < 4 && ((r.provisional && !state.tested) || w.deload)) { s = testSession(p, r); state.tested = true; }
      if (!s) return;
      if (p.restricted && s.rpe > 4) s = Object.assign(easyRun(p, r, null, 30, false, { index: 0, deload: true }), { title: '가벼운 유산소', purpose: '통증이나 질환이 있어 가벼운 운동만 배정했습니다. 의료진 확인을 받으세요.' });
      out.push(Object.assign({}, s, { date, week: w.index }));
    });
    if (p.raceDate >= w.start && p.raceDate <= addDays(w.start, 6)) out.push(Object.assign(raceSession(p, pr, r), { date: p.raceDate, week: w.index }));
    return out;
  }

  // ---------- 자동 조절 ----------
  // 최근 7일의 수행률과 체감 강도로 앞으로 7일의 양을 정합니다.
  function weeklyAdjust(planned, logs, today) {
    // 처음 기록한 날 이전은 '안 한 훈련'으로 세지 않음
    const first = Object.keys(logs).sort()[0], week = addDays(today, -7);
    if (!first) return { factor: 1, reason: '기록이 쌓이면 다음 7일의 훈련량을 자동으로 맞춥니다.' };
    const from = first > week ? first : week;
    if (Object.keys(logs).some((d) => d >= from && d <= today && logs[d].pain >= 4)) return { factor: 0.8, reason: '최근 훈련에서 통증이 있어 앞으로 7일의 훈련량을 20% 줄였습니다.' };
    const past = planned.filter((s) => s.date >= from && s.date < today && s.type !== 'race');
    if (past.length < 2) return { factor: 1, reason: '기록이 쌓이면 다음 7일의 훈련량을 자동으로 맞춥니다.' };
    const done = past.filter((s) => logs[s.date] && !logs[s.date].skipped);
    const rate = done.length / past.length;
    const over = done.length ? done.reduce((a, s) => a + logs[s.date].rpe - logs[s.date].plannedRpe, 0) / done.length : 0;
    if (rate < 0.5) return { factor: 0.85, reason: '지난 7일 수행률이 절반 아래라 15% 줄여 다시 시작합니다. 놓친 훈련은 몰아서 하지 마세요.' };
    if (done.length >= 2 && over >= 1.5) return { factor: 0.9, reason: '계획보다 힘들게 느껴져 훈련량을 10% 줄였습니다.' };
    if (done.length >= 3 && rate === 1 && over <= -1.5) return { factor: 1.05, reason: '여유 있게 모두 마쳐 훈련량을 5% 늘렸습니다.' };
    return { factor: 1, reason: '계획대로 진행 중입니다. 훈련량을 유지합니다.' };
  }

  // 당일 컨디션으로 오늘 세션을 조절합니다.
  function dailyAdjust(session, check) {
    if (!session || !check || session.type === 'race') return { session, level: 'ok', message: '' };
    if (check.pain >= 4) return {
      level: 'stop', session: Object.assign({}, session, { title: '회복일로 변경', type: 'rest', rpe: 2, minutes: 20, km: 0, purpose: '아픈 부위를 쓰는 훈련은 쉽니다.', blocks: [block('통증 없는 범위에서', ['걷기 또는 가벼운 자전거 20분', '통증이 커지면 바로 중단'])] }),
      message: check.pain >= 7 ? '통증이 심합니다. 훈련하지 말고 진료를 받으세요.' : '통증이 있어 오늘 훈련을 회복으로 바꿨습니다. 며칠 이어지면 진료를 받으세요.'
    };
    const flags = (check.sleep < 6 ? 1 : 0) + (check.fatigue >= 4 ? 1 : 0);
    if (!flags || session.rpe <= 3) return { session, level: 'ok', message: '컨디션이 좋습니다. 계획대로 진행하세요.' };
    const hard = flags === 2;
    return {
      level: hard ? 'low' : 'mid',
      session: Object.assign({}, session, { minutes: Math.round(session.minutes * (hard ? 0.65 : 0.85)), km: (session.km || 0) * (hard ? 0.65 : 0.85), rpe: Math.max(3, session.rpe - (hard ? 2 : 1)) }),
      message: hard ? '수면 부족과 피로가 겹쳤습니다. 반복이나 세트를 3분의 1 줄이고 강도는 RPE 2단계 낮추세요.' : '회복이 조금 부족합니다. 마지막 1세트나 1회 반복을 빼고 끝내세요.'
    };
  }

  function buildPlan(p, logs, today) {
    const weeks = weeksOf(p), state = { tested: false };
    const base = weeks.map((w) => buildWeek(p, w, 1, state));
    const adjust = weeklyAdjust(base.flat(), logs || {}, today);
    const end = addDays(today, 6), state2 = { tested: false };
    const sessions = weeks.flatMap((w, i) => {
      const alt = adjust.factor === 1 ? base[i] : buildWeek(p, w, adjust.factor, state2);
      return base[i].map((s, j) => (s.date >= today && s.date <= end ? alt[j] || s : s));
    });
    return { weeks, sessions, adjust };
  }

  // ---------- 입력 검사 ----------
  function validate(p, today) {
    const e = [], num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
    const opt = (v, lo, hi) => v == null || num(v, lo, hi);
    if (!['m', 'f'].includes(p.sex)) e.push('출전 성별 부문을 선택하세요.');
    if (!num(p.age, 16, 90)) e.push('나이는 16~90세로 입력하세요.');
    if (!['open', 'pro', 'doubles', 'mixed'].includes(p.division)) e.push('종목을 선택하세요.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.raceDate || '') || isNaN(toMs(p.raceDate)) || addDays(p.raceDate, 0) !== p.raceDate) e.push('대회 날짜를 입력하세요.');
    else if (today && (diffDays(today, p.raceDate) < 14 || diffDays(today, p.raceDate) > 371)) e.push('대회 날짜는 2주 뒤부터 1년 안으로 입력하세요.');
    if (!opt(p.goal, 3000, 14400)) e.push('목표 기록은 50분~4시간으로 입력하세요.');
    if (!opt(p.run5k, 780, 3600)) e.push('5km 기록은 13~60분으로 입력하세요.');
    if (!opt(p.run10k, 1600, 7200)) e.push('10km 기록은 27분~2시간으로 입력하세요.');
    if (!num(p.weeklyKm, 0, 150)) e.push('주간 러닝 거리는 0~150km로 입력하세요.');
    if (!opt(p.hrMax, 120, 230)) e.push('최대 심박은 120~230으로 입력하세요.');
    if (!opt(p.hrRest, 30, 110)) e.push('안정 시 심박은 30~110으로 입력하세요.');
    if (!opt(p.squat, 20, 400) || !opt(p.deadlift, 20, 450)) e.push('스쿼트와 데드리프트 중량을 확인하세요.');
    if (!Array.isArray(p.days) || p.days.length < 3 || p.days.length > 6 || new Set(p.days).size !== p.days.length || p.days.some((d) => !num(d, 0, 6) || d % 1)) e.push('훈련 요일을 3~6일 선택하세요.');
    if (![45, 60, 75, 90].includes(p.sessionMin)) e.push('평소 훈련 시간을 선택하세요.');
    if (![45, 60, 75, 90, 120].includes(p.longMin)) e.push('긴 훈련 시간을 선택하세요.');
    if (!Object.keys(LEVEL).includes(p.level)) e.push('스테이션 경험을 선택하세요.');
    if (!num(p.pain, 0, 10)) e.push('통증은 0~10으로 입력하세요.');
    if (!Array.isArray(p.equipment)) e.push('장비 정보를 확인하세요.');
    if (p.stations && Object.keys(p.stations).some((k) => !STATIONS.some((s) => s.id === k) || !num(p.stations[k], 30, 1800))) e.push('스테이션 기록은 30초~30분으로 입력하세요.');
    return e;
  }

  const api = { STATIONS, addDays, diffDays, weekday, monday, fmtTime, pace, loads, runProfile, heartRate, predict, weeksOf, buildPlan, weeklyAdjust, dailyAdjust, validate, vdot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
