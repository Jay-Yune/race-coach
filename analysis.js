/* 운동 기록 분석. 영역별 시간은 사용자가 아이폰 피트니스 앱에서 옮겨 적은 값입니다. */
(function (root) {
  'use strict';
  const num = (v, a, b) => typeof v === 'number' && isFinite(v) && v >= a && v <= b;
  const clock = (t) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  // 자정을 넘긴 운동도 계산
  function duration(start, end) {
    const a = clock(start), b = clock(end);
    return a == null || b == null || a === b ? null : (b - a + 1440) % 1440;
  }
  // 캡처의 운동 시간이 있으면 우선 사용(중간에 멈춘 시간이 빠져 더 정확함)
  const minutes = (l) => (l.minutes ? l.minutes : duration(l.start, l.end));
  // '17:05' 또는 '17'을 분으로
  function zoneTime(t) {
    t = String(t == null ? '' : t).trim(); if (!t) return null;
    const m = /^(\d{1,3})(?::([0-5]\d))?$/.exec(t); return m ? +m[1] + (+m[2] || 0) / 60 : NaN;
  }
  const zoneText = (v) => { const s = Math.round(v * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const effortName = (n) => n <= 3 ? '쉬움' : n <= 6 ? '보통' : n <= 8 ? '힘듦' : '최대';

  function validate(l) {
    const e = {}, span = duration(l.start, l.end), d = minutes(l), some = l.start || l.end;
    if (l.minutes != null && !num(l.minutes, 1, 360)) e.time = '운동 시간은 1~360분으로 입력하세요.';
    else if (l.minutes && !some) { /* 캡처만으로 충분 */ }
    else if (clock(l.start) == null || clock(l.end) == null) e.time = l.minutes ? '시작과 종료 시간은 둘 다 넣거나 둘 다 비워두세요.' : '시작과 종료 시간을 입력하거나 캡처를 넣으세요.';
    else if (!span) e.time = '시작과 종료 시간이 같습니다.';
    else if (l.minutes && l.minutes > span + 2) e.time = `운동 시간(${Math.round(l.minutes)}분)이 시작~종료 시간(${span}분)보다 깁니다.`;
    else if (span > 360) e.time = '운동 시간이 6시간을 넘습니다. 시작과 종료 시간을 확인하세요.';
    if (!num(l.effort, 1, 10)) e.effort = '강도를 선택하세요.';
    if (l.avgHr != null && !num(l.avgHr, 40, 230)) e.hr = '평균 심박수는 40~230으로 입력하세요.';
    if (l.zones) {
      const sum = l.zones.reduce((a, b) => a + b, 0);
      if (l.zones.length !== 5 || l.zones.some((z) => !num(z, 0, 360))) e.zones = '영역별 시간은 17:05처럼 분:초로 입력하세요.';
      else if (!sum) e.zones = '영역별 시간을 입력하거나 모두 비워두세요.';
      else if (d && sum > d + 5) e.zones = `영역별 시간의 합(${Math.round(sum)}분)이 운동 시간(${Math.round(d)}분)보다 깁니다.`;
    }
    return e;
  }

  // 훈련 종류마다 심박이 있어야 할 곳이 다릅니다. 기준 비율은 이 앱의 가정입니다.
  function zoneVerdict(type, z) {
    const sum = z.reduce((a, b) => a + b, 0), low = (z[0] + z[1]) / sum, mid = z[2] / sum, high = (z[3] + z[4]) / sum, pc = (x) => Math.round(x * 100);
    if (type === 'easy' || type === 'long') {
      if (low >= 0.7) return { ok: true, text: `영역 1~2가 ${pc(low)}%입니다. 편하게 뛰어야 하는 날의 목적에 맞았습니다.` };
      return { ok: false, text: `영역 3 이상이 ${pc(mid + high)}%입니다. 편한 러닝치고 셌으니 다음에는 속도를 더 늦추세요.` };
    }
    if (type === 'quality' || type === 'test' || type === 'race') {
      if (high >= 0.25) return { ok: true, text: `영역 4~5가 ${pc(high)}%입니다. 강하게 해야 하는 날의 목적에 맞았습니다.` };
      return { ok: false, text: `영역 4~5가 ${pc(high)}%로 낮은 편입니다. 목표 페이스를 지켰다면 괜찮고, 아니라면 본 운동을 조금 더 강하게 해보세요.` };
    }
    if (type === 'hybrid') {
      if (mid + high >= 0.5) return { ok: true, text: `영역 3~5가 ${pc(mid + high)}%입니다. 경기처럼 심박을 높게 유지했습니다.` };
      return { ok: false, text: `영역 3~5가 ${pc(mid + high)}%입니다. 스테이션 사이에 오래 쉬었는지 돌아보세요.` };
    }
    return { ok: true, text: '근력 운동은 심박으로 강도를 판단하기 어렵습니다. 들어 올린 무게와 남은 횟수를 기준으로 보세요.' };
  }

  // 강도 단계 1 가벼움, 2 중간, 3 높음. 기준은 이 앱의 가정
  const LEVELS = [null, '가벼운', '중간', '높은'];
  const byEffort = (n) => (n <= 3 ? 1 : n <= 6 ? 2 : 3);
  function byZones(z) {
    const sum = z.reduce((a, b) => a + b, 0), high = (z[3] + z[4]) / sum, up = (z[2] + z[3] + z[4]) / sum;
    return high >= 0.25 || z[3] + z[4] >= 15 ? 3 : up >= 0.3 ? 2 : 1;
  }
  function level(l) {
    const e = byEffort(l.effort); if (!l.zones || l.type === 'strength') return { level: e, why: `체감 강도 ${l.effort}` };
    const z = byZones(l.zones), sum = l.zones.reduce((a, b) => a + b, 0), up = Math.round((l.zones[2] + l.zones[3] + l.zones[4]) / sum * 100);
    return { level: Math.max(e, z), why: `영역 3 이상 ${up}%, 체감 강도 ${l.effort}`, gap: e - z };
  }
  // 강도를 못 읽었을 때만 쓰는 추정값. 화면에서 확인을 받음
  function guessEffort(z) { const sum = z.reduce((a, b) => a + b, 0); return sum ? Math.max(1, Math.min(10, Math.round(z.reduce((a, v, i) => a + v * (i + 1), 0) / sum * 2 + 1))) : null; }

  /* 휴식과 다음 훈련 추천.
     ctx: { date, next: 다음 계획 훈련, gap: 다음 훈련까지 남은 날, kg, age, health } */
  function recommend(l, ctx) {
    const lv = level(l).level, load = Math.round(minutes(l) * l.effort), rest = [];
    let days = lv === 3 ? 2 : lv === 2 ? 1 : 0;
    if (lv === 3 && (ctx.age >= 45 || load >= 600)) days = 3;
    if (l.pain) rest.push('통증이 사라질 때까지 달리기와 스테이션 훈련을 쉬세요. 며칠 이어지거나 심해지면 진료를 받으세요.');
    else if (days) rest.push(`다음 고강도 훈련까지 ${days * 24}시간 쉬세요. 그 사이에는 걷기나 가벼운 자전거 20~30분이면 충분합니다.`);
    else rest.push('따로 쉴 필요 없이 내일 훈련해도 됩니다.');
    rest.push(lv === 3 || l.pain ? '오늘 밤은 8시간 이상 자는 것을 목표로 하세요.' : '오늘 밤 7시간 이상 주무세요.');
    if (!ctx.health && (lv > 1 || minutes(l) >= 60)) rest.push(`2시간 안에 탄수화물과 단백질 약 ${Math.round(ctx.kg * 0.3 / 5) * 5}g이 든 식사를 하세요.`);
    let next = null;
    if (ctx.next) {
      const n = ctx.next, planned = byEffort(l.plannedRpe), over = l.effort - l.plannedRpe >= 2 || lv > planned, hard = n.rpe >= 6 && n.type !== 'race';
      const when = ctx.gap === 1 ? '내일' : `${ctx.gap}일 뒤`;
      if (l.pain && n.type !== 'race') next = { change: 'rest', text: `${when} 예정된 훈련은 걷기 20분으로 바꿨습니다.` };
      else if (over && hard && ctx.gap < days) next = { change: 'ease', text: `오늘 계획보다 강하게 해서, ${when} 예정된 훈련을 가볍게 바꿨습니다.` };
      else if (n.type === 'race') next = { change: null, text: `${when} 대회입니다. 새로운 것은 하지 말고 계획대로 준비하세요.` };
      else next = { change: null, text: `${when} 계획대로 진행하세요.${l.effort - l.plannedRpe <= -2 ? ' 여유가 있었더라도 훈련을 더하지는 마세요.' : ''}` };
    }
    return { days, rest, next };
  }
  // 계획된 훈련을 추천에 맞게 바꾼 사본
  function adapt(s, change, easyKey) {
    if (!change) return s;
    if (change === 'rest') return Object.assign({}, s, { was: s.title, type: 'rest', title: '회복 걷기', key: '통증 없는 범위에서 20분', rpe: 2, minutes: 20, km: 0, purpose: '아픈 곳을 쉬게 하는 날입니다.', blocks: [{ h: '본 운동', items: ['편한 걷기 20분', '통증이 느껴지면 바로 멈추기'] }] });
    if (s.type === 'strength') return Object.assign({}, s, { was: s.title, title: '가벼운 근력', key: '세트 절반, 무게 20% 줄이기', rpe: 4, minutes: Math.round(s.minutes * 0.6), purpose: '회복을 방해하지 않을 만큼만 합니다. 아래 계획에서 세트는 절반, 무게는 20% 줄이세요.' });
    return Object.assign({}, s, { was: s.title, type: 'easy', title: '편한 러닝', key: `30분, ${easyKey}`, rpe: 3, minutes: 30, km: 0, purpose: '피로를 풀면서 러닝 감각만 이어 갑니다.', blocks: [{ h: '본 운동', items: [`30분 @ ${easyKey}`, '대화할 수 있는 강도. 다리가 무거우면 걷기로 바꾸세요.'] }] });
  }

  function analyze(l) {
    const min = Math.round(minutes(l)), notes = [], lv = level(l);
    const done = () => ({ min, load: min * l.effort, level: lv.level, levelName: LEVELS[lv.level], why: lv.why, notes });
    // 통증이 있으면 강도에 대한 다른 조언은 하지 않음
    if (l.pain) { notes.push({ ok: false, text: '운동 중 통증이 있었습니다. 다음 훈련을 쉬고, 앞으로 7일의 훈련량도 줄입니다.' }); return done(); }
    if (lv.gap >= 1 && l.effort >= 5) notes.push({ ok: false, text: '심박에 비해 몸이 더 힘들었습니다. 피로가 쌓였거나 잠이 부족하지 않은지 살펴보세요.' });
    const gap = l.effort - l.plannedRpe;
    notes.push(gap >= 2 ? { ok: false, text: `계획한 강도 ${l.plannedRpe}보다 힘들었습니다. 이런 날이 이어지면 훈련량을 줄입니다.` }
      : gap <= -2 ? { ok: true, text: `계획한 강도 ${l.plannedRpe}보다 여유 있었습니다.` } : { ok: true, text: `계획한 강도 ${l.plannedRpe}에 맞게 했습니다.` });
    if (l.zones) {
      const v = zoneVerdict(l.type, l.zones), pushHarder = !v.ok && l.type !== 'easy' && l.type !== 'long';
      if (!(pushHarder && gap >= 1)) notes.push(v); // 이미 힘들었던 날에 더 세게 하라고 하지 않음
    }
    return done();
  }

  function week(logs, planned) {
    const list = Object.values(logs), z = list.filter((l) => l.zones), zones = [0, 1, 2, 3, 4].map((i) => z.reduce((a, l) => a + l.zones[i], 0));
    return { count: list.length, planned, min: Math.round(list.reduce((a, l) => a + minutes(l), 0)), zones: z.length ? zones : null, zoneCount: z.length };
  }

  // 저장된 값을 다시 읽을 때 형식이 맞는 기록만 남깁니다.
  function clean(raw) {
    const out = {};
    if (raw && typeof raw === 'object') for (const [d, l] of Object.entries(raw)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !l || typeof l !== 'object' || Object.keys(validate(l)).length || !num(l.plannedRpe, 1, 10)) continue;
      out[d] = { start: l.start || '', end: l.end || '', minutes: l.minutes || null, effort: l.effort, pain: !!l.pain, avgHr: l.avgHr == null ? null : l.avgHr, zones: l.zones || null, plannedRpe: l.plannedRpe, type: String(l.type), title: String(l.title) };
    }
    return out;
  }
  const api = { duration, minutes, zoneTime, zoneText, guessEffort, level, recommend, adapt, effortName, validate, analyze, week, clean };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Analysis = api;
})(typeof self !== 'undefined' ? self : this);
