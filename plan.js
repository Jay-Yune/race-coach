(function () {
  'use strict';
  const P = window.Predict, E = window.Engine, B = window.Bridge, A = window.Analysis, LOGS = 'hybrid-coach-logs-v1', KEY = 'hybrid-coach-plan-v1', INPUT = 'hybrid-coach-input-v1';
  const $ = (s) => document.querySelector(s), box = $('#plan'), home = $('#home');
  const DOW = ['월', '화', '수', '목', '금', '토', '일'];
  const PHASES = [['base', '기초', '심폐와 힘의 바탕'], ['build', '강화', '더 빠르고 오래'], ['specific', '실전', '경기처럼 연습'], ['taper', '조절', '피로 빼기']];
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const day = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const time = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return `${h ? h + '시간 ' : ''}${m % 60 || !h ? m % 60 + '분' : ''}`.trim(); };
  let person = null, setup = null, picked = null, editing = false, week = null, logs = {}, opened = null, sessions = [], advice = null;
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), dlg = $('#logbox');

  function load() {
    try { logs = A.clean(JSON.parse(localStorage.getItem(LOGS))); } catch (e) { logs = {}; }
    try { const p = JSON.parse(localStorage.getItem(INPUT)); if (p && !Object.keys(P.validate(p)).length) person = p; } catch (e) { /* 무시 */ }
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      const sound = s && person && P.forSex(person.sex).some((d) => d.id === s.division) && /^\d{4}-\d{2}-\d{2}$/.test(s.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(s.raceDate);
      setup = sound && !Object.keys(B.check(s, s.startDate)).length ? s : null;
    } catch (e) { setup = null; }
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(setup)); } catch (e) { /* 저장이 막혀도 계획은 보여줌 */ } };
  const division = (id) => P.DIVISIONS.find((d) => d.id === id);
  const chips = (name, list, on, type) => `<div class="chips">${list.map(([v, t]) => `<label><input type="${type}" name="${name}" value="${v}" ${on(v) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  const bad = (k) => `<p class="bad" data-bad="${k}"></p>`;

  function formView() {
    const d = division(picked), rec = P.recommend(person).find((r) => r.d.id === picked), s = setup || {}, same = setup && setup.division === picked;
    const goal = Math.round((same ? s.goal : rec.best) / 60);
    return `<button class="btn link back" data-go="home">추천 기록으로</button>
      <h1>${d.ko} 준비하기</h1><p class="soft" style="margin-top:6px">${d.name}</p>
      <form id="setup" novalidate>
      <fieldset class="field"><legend>목표 기록</legend><div class="clock"><div class="unit"><input name="g-h" type="number" inputmode="numeric" min="0" max="4" value="${Math.floor(goal / 60)}" aria-label="목표 시간"><span>시간</span></div><div class="unit"><input name="g-m" type="number" inputmode="numeric" min="0" max="59" value="${goal % 60}" aria-label="목표 분"><span>분</span></div></div><p class="hint">추천 기록은 ${time(rec.best)}입니다.${d.kind === 'single' ? '' : ' 팀 전체 기록이에요.'}</p>${bad('goal')}</fieldset>
      <div class="field"><label for="p-date">대회 날짜</label><input id="p-date" name="raceDate" type="date" value="${s.raceDate || ''}">${today() < '2027-04-29' ? '<p class="hint">인천 대회는 2027년 5월 13~16일 <button type="button" class="btn link" data-go="incheon">5월 15일로 입력</button></p>' : ''}${bad('raceDate')}</div>
      <fieldset class="field"><legend>훈련할 요일</legend>${chips('days', DOW.map((x, i) => [i, x]), (v) => (s.days || []).includes(v), 'checkbox')}${bad('days')}</fieldset>
      <fieldset class="field"><legend>운동 장소</legend>${chips('gym', [['full', '하이록스 장비가 있는 곳'], ['basic', '일반 헬스장']], (v) => s.gym === v, 'radio')}${bad('gym')}</fieldset>
      <fieldset class="field"><legend>지금 통증이나 운동에 주의할 질환이 있나요?</legend>${chips('health', [['n', '없어요'], ['y', '있어요']], (v) => setup && s.health === (v === 'y'), 'radio')}<p class="hint">심장 질환, 임신, 운동 중 가슴 통증도 포함합니다.</p>${bad('health')}</fieldset>
      <button class="btn wide">훈련 계획 만들기</button></form>`;
  }

  // 가장 최근 기록을 보고 바로 다음 훈련을 조정합니다. 저장하지 않고 볼 때마다 다시 계산합니다.
  function advise(r, now) {
    advice = null;
    const date = Object.keys(logs).filter((d) => d <= now).sort().pop(); if (!date || E.diffDays(date, now) > 7) return;
    const i = r.sessions.findIndex((s) => s.date > date), next = i >= 0 ? r.sessions[i] : null, l = logs[date];
    const a = A.recommend(l, { next, gap: next ? E.diffDays(date, next.date) : 0, kg: person.kg, age: person.age, health: setup.health });
    if (next && a.next.change && next.date >= now) { const run = E.runProfile({ sex: person.sex, age: person.age, run10k: person.t10 }); r.sessions[i] = A.adapt(next, a.next.change, `${E.pace(run.easyFast)}~${E.pace(run.easySlow)}`); }
    advice = { date, rest: a.rest, next: a.next, to: i >= 0 ? r.sessions[i] : null };
  }

  function planView() {
    const now = today(), d = division(setup.division), r = B.build(person, setup, now, logs), t = r.target, left = E.diffDays(now, setup.raceDate);
    advise(r, now);
    const cur = r.weeks.reduce((a, w) => (w.start <= now ? w.index : a), 0);
    if (week == null || !r.weeks[week]) week = cur;
    const w = r.weeks[week], list = r.sessions.filter((s) => s.week === week), P0 = PHASES.find((x) => x[0] === w.phase);
    sessions = r.sessions;
    // 계획을 바꿔도 이미 남긴 기록은 그 주에 계속 보여줌
    const end = E.addDays(w.start, 6), mine = Object.fromEntries(Object.entries(logs).filter(([x]) => x >= w.start && x <= end));
    const rows = list.concat(Object.keys(mine).filter((x) => !list.some((s) => s.date === x)).map((x) => ({ date: x, title: esc(mine[x].title), key: '', minutes: A.duration(mine[x].start, mine[x].end), blocks: [], orphan: true }))).sort((a, b) => (a.date < b.date ? -1 : 1));
    const phases = PHASES.map(([id, n]) => { const ws = r.weeks.filter((x) => x.phase === id); return ws.length ? `<button data-week="${ws[0].index}" ${id === w.phase ? 'aria-current="true"' : ''}><b>${n}</b><span>${ws[0].index + 1}${ws.length > 1 ? '~' + (ws[ws.length - 1].index + 1) : ''}주</span></button>` : ''; }).join('');
    const rec = P.recommend(person).find((x) => x.d.id === d.id);
    const note = left < 0 ? '대회가 끝났습니다. 조건을 바꿔 다음 대회를 준비하세요.' : setup.health ? '통증이나 질환이 있어 가벼운 운동만 넣었습니다. 의료진 확인을 받은 뒤 조건을 바꾸세요.' : setup.goal < rec.low ? '지금 기록으로는 공격적인 목표입니다. 페이스를 못 지키는 날이 많으면 목표를 늦추세요.' : '';
    return `<button class="btn link back" data-go="home">추천 기록으로</button>
      <div class="row between top"><div><p class="soft">${d.ko}</p><h1>목표 ${time(setup.goal)}</h1></div>${left >= 0 ? `<p><span class="count num">${left}</span> <span class="soft">일 남음</span></p>` : ''}</div>
      ${note ? `<p class="note" style="margin-top:18px">${note}</p>` : ''}
      <dl class="split num"><div><dt>러닝 1km${d.kind === 'relay' ? '' : '마다'}</dt><dd>${E.fmtTime(t.run / 8)}</dd></div><div><dt>스테이션 8개</dt><dd>${E.fmtTime(t.st)}</dd></div><div><dt>전환</dt><dd>${E.fmtTime(t.rox)}</dd></div></dl>
      <p class="hint">${{ single: '이렇게 나누면 목표 기록이 됩니다.', double: '러닝은 함께, 스테이션은 둘이 나눠서 한 시간입니다.', relay: '팀 전체 기준입니다. 나는 1km 두 번과 스테이션 두 개를 맡습니다.' }[d.kind]}</p>
      <div class="phases">${phases}</div>
      <section class="weekbox"><div class="row between"><button class="btn alt" data-week="${week - 1}" ${week ? '' : 'disabled'} aria-label="이전 주">←</button><div class="mid"><h2>${week + 1}주차${week === cur && left >= 0 ? ', 이번 주' : ''}</h2><p class="small soft">${w.weeksOut === 0 ? '대회 주' : w.deload ? '회복 주, 평소보다 가볍게' : P0[2]}</p></div><button class="btn alt" data-week="${week + 1}" ${week < r.weeks.length - 1 ? '' : 'disabled'} aria-label="다음 주">→</button></div>
      ${summary(A.week(mine, list.length), week === cur && Object.keys(logs).length ? r.adjust.reason : '')}
      <div class="days">${rows.map((s) => `<details data-date="${s.date}" ${s.date === (opened || now) ? 'open' : ''}><summary><span class="d num">${DOW[E.weekday(s.date)]}<small>${day(s.date)}</small></span><span><b>${s.title}</b><small class="num">${s.key}</small>${s.was ? `<small class="was">조정됨, 원래 ${s.was}</small>` : ''}</span><span class="num ${logs[s.date] ? 'done' : 'soft'}">${logs[s.date] ? '완료' : s.minutes + '분'}</span></summary><div class="in">${logs[s.date] ? result(logs[s.date], s.date) : s.date <= now ? `<button class="btn wide" data-log="${s.date}">운동 기록하기</button>` : ''}${s.purpose ? `<p>${s.purpose}</p>` : ''}${s.type === 'race' || s.orphan ? '' : `<p class="num">힘든 정도 10점 중 ${s.rpe}점</p>`}${s.blocks.map((b) => `<h3>${b.h}</h3><ul>${b.items.map((i) => `<li>${i}</li>`).join('')}</ul>`).join('')}</div></details>`).join('') || '<p class="soft" style="padding:16px 0">이번 주에는 남은 훈련이 없습니다. 다음 주부터 시작하세요.</p>'}</div></section>
      <div class="row" style="margin-top:24px"><button class="btn alt" data-go="edit">목표와 일정 바꾸기</button></div>
      <p class="small soft" style="margin-top:20px">페이스는 앱의 추정이며 의료 조언이 아닙니다. 가슴 통증, 어지러움, 심한 호흡곤란이 있으면 바로 멈추고 진료를 받으세요.</p>`;
  }

  const zoneBars = (z) => { const sum = z.reduce((a, b) => a + b, 0); return `<div class="zones num">${z.map((v, i) => `<div><span>영역 ${i + 1}</span><i><b style="width:${v / sum * 100}%"></b></i><span>${A.zoneText(v)}</span><span class="soft">${Math.round(v / sum * 100)}%</span></div>`).join('')}</div>`; };
  function result(l, date) {
    const a = A.analyze(l);
    return `<div class="result"><h3 class="lv">${a.levelName} 강도로 운동했습니다</h3><p class="num">${a.why}</p><p class="num small soft">${l.start ? `${l.start}~${l.end}, ` : ''}${a.min}분${l.avgHr ? `, 평균 심박수 ${l.avgHr}` : ''}</p><p class="small soft num">훈련 부하 ${a.load} (운동 시간 × 강도)</p>${l.zones ? zoneBars(l.zones) : ''}${a.notes.map((n) => `<p class="${n.ok ? '' : 'warn'}">${n.text}</p>`).join('')}${advice && advice.date === date ? `<h3>휴식 추천</h3><ul>${advice.rest.map((x) => `<li>${x}</li>`).join('')}</ul>${advice.next ? `<h3>다음 훈련</h3><p>${advice.next.text}</p><p><b>${day(advice.to.date)} ${DOW[E.weekday(advice.to.date)]}, ${advice.to.title}</b> <span class="num">${advice.to.key}, ${advice.to.minutes}분</span></p>` : ''}` : ''}<button class="btn link" data-log="${date}">기록 수정</button></div>`;
  }
  function summary(s, reason) {
    if (!s.count) return reason ? `<p class="note sum">${reason}</p>` : '';
    return `<div class="card sum"><p class="num"><b>${s.planned}회 중 ${s.count}회 기록, 총 ${s.min}분</b></p>${s.zones ? `<p class="small soft">심박수 영역${s.zoneCount < s.count ? ` (${s.zoneCount}회 기준)` : ''}</p>${zoneBars(s.zones)}` : ''}${reason ? `<p class="small">${reason}</p>` : ''}</div>`;
  }
  function logForm(date) {
    const s = sessions.find((x) => x.date === date), l = logs[date] || {}; if (!s && !logs[date]) return;
    dlg.innerHTML = `<form id="log" data-date="${date}" novalidate><h2 id="log-title">${s ? s.title : esc(l.title)}</h2><p class="small soft num">${day(date)} ${DOW[E.weekday(date)]}요일</p>
      <label class="shot"><input id="l-shot" type="file" accept="image/*" multiple><b>운동 캡처 넣기</b><span>아이폰 피트니스 앱의 운동 상세 화면. 여러 장도 됩니다.</span></label><div id="l-read" role="status"></div>
      <p class="or"><span>또는 직접 입력</span></p>
      <div class="field"><div class="two"><div><label class="lab" for="l-start">시작</label><input id="l-start" name="start" type="time" value="${l.start || ''}"></div><div><label class="lab" for="l-end">종료</label><input id="l-end" name="end" type="time" value="${l.end || ''}"></div></div><p class="hint num" id="l-min"></p>
        <div id="l-cap" ${l.minutes ? '' : 'hidden'}><label class="lab" for="l-time">캡처의 운동 시간 (분:초)</label><input id="l-time" name="time" type="text" autocomplete="off" value="${l.minutes ? A.zoneText(l.minutes) : ''}"></div>${bad('time')}</div>
      <fieldset class="field"><legend>운동 강도 <span id="l-effort" class="soft"></span></legend><div class="ten">${chips('effort', Array.from({ length: 10 }, (_, i) => [i + 1, i + 1]), (v) => l.effort === v, 'radio')}</div><p class="hint">1~3 쉬움, 4~6 보통, 7~8 힘듦, 9~10 최대</p>${bad('effort')}</fieldset>
      <div class="field"><label class="check"><input type="checkbox" name="pain" ${l.pain ? 'checked' : ''}> 운동 중 통증이 있었어요</label></div>
      <details class="hr" ${l.zones || l.avgHr ? 'open' : ''}><summary>심박수 (선택)</summary>
        <div class="field"><label for="l-hr">평균 심박수</label><div class="unit"><input id="l-hr" name="avgHr" type="number" inputmode="numeric" min="40" max="230" value="${l.avgHr || ''}"><span>회/분</span></div>${bad('hr')}</div>
        <fieldset class="field"><legend>영역별 시간 (분:초)</legend><div class="five">${[1, 2, 3, 4, 5].map((i) => `<label>영역 ${i}<input name="z${i}" type="text" autocomplete="off" value="${l.zones ? A.zoneText(l.zones[i - 1]) : ''}" aria-label="영역 ${i} 시간, 분:초"></label>`).join('')}</div>${bad('zones')}</fieldset></details>
      <div class="row" style="margin-top:24px"><button class="btn grow">저장</button><button type="button" class="btn alt" data-go="close">닫기</button></div>${logs[date] ? `<button type="button" class="btn link" data-unlog="${date}" style="margin-top:8px">이 기록 지우기</button>` : ''}</form>`;
    live(); dlg.showModal();
  }
  function live() {
    const f = $('#log'); if (!f) return;
    const m = A.duration(f.elements.start.value, f.elements.end.value), v = +f.elements.effort.value;
    $('#l-min').textContent = m ? `운동 시간 ${m}분` : ''; $('#l-effort').textContent = v ? `${v}, ${A.effortName(v)}` : '';
  }
  // 캡처를 읽어 입력칸을 채웁니다. 저장은 사용자가 확인한 뒤에 합니다.
  async function readShots(files) {
    const f = $('#log'), box2 = $('#l-read'), save2 = f.querySelector('.grow'), say = (t, c) => { box2.innerHTML = `<p class="${c || 'hint'}">${t}</p>`; };
    save2.disabled = true; say('캡처를 읽고 있습니다. 처음에는 읽기 도구(약 8MB)를 내려받아 조금 걸립니다.');
    let r;
    try {
      const all = []; for (const file of files) all.push(await window.Ocr.read(file, (p) => { if (p != null && $('#log') === f) say(`캡처를 읽고 있습니다. ${Math.round(p * 100)}%`); }));
      r = window.Capture.merge(all);
    } catch (e) { r = null; }
    if ($('#log') !== f) return; // 읽는 동안 창을 닫음
    save2.disabled = false; $('#l-shot').value = '';
    if (!r) return say('캡처를 읽지 못했습니다. 인터넷 연결을 확인하고 다시 넣거나 아래에 직접 입력하세요.', 'warn');
    if (!window.Capture.found(r)) return say('운동 기록을 찾지 못했습니다. 운동 시간과 영역 1~5가 보이는 화면을 넣어 주세요.', 'warn');
    const el = f.elements, miss = [], set = (n, v) => { el[n].value = v == null ? '' : v; };
    f.querySelectorAll('[data-bad]').forEach((n) => { n.textContent = ''; });
    set('start', r.start); set('end', r.end); set('avgHr', r.avgHr); set('time', r.seconds ? A.zoneText(r.seconds / 60) : ''); $('#l-cap').hidden = !r.seconds;
    if (!r.seconds && !r.start) miss.push('운동 시간');
    const got = r.zones.filter((z) => z != null).length; r.zones.forEach((z, i) => set('z' + (i + 1), z == null ? '' : A.zoneText(z / 60)));
    if (got && got < 5) miss.push(`영역 ${r.zones.map((z, i) => (z == null ? i + 1 : 0)).filter(Boolean).join(', ')}`); else if (!got) miss.push('심박수 영역');
    let guess = null; if (!r.effort && got === 5) guess = A.guessEffort(r.zones);
    f.querySelectorAll('[name=effort]').forEach((x) => { x.checked = +x.value === (r.effort || guess); });
    if (!r.effort) miss.push(guess ? '강도(심박으로 추정한 값을 넣었습니다)' : '강도');
    f.querySelector('.hr').open = true; live();
    const diff = r.date && r.date !== f.dataset.date ? `<p class="warn">캡처의 날짜는 ${day(r.date)}인데 ${day(f.dataset.date)} 훈련에 기록하려고 합니다.</p>` : '';
    box2.innerHTML = `<p class="read">${miss.length ? `캡처를 읽었습니다. 확인이 필요한 값: ${miss.join(', ')}` : '캡처를 모두 읽었습니다. 아래 값이 맞는지 보고 저장하세요.'}</p>${diff}`;
  }
  function saveLogs(date) {
    let ok = true;
    try { localStorage.setItem(LOGS, JSON.stringify(logs)); } catch (e) { ok = false; }
    opened = date; dlg.close(); const y = scrollY; render(); scrollTo(0, y);
    if (!ok) alert('기록을 저장하지 못했습니다. 브라우저의 저장 공간이나 비공개 모드를 확인하세요.');
  }

  function render() {
    const on = location.hash === '#plan';
    if (on) { load(); if (!person || (!picked && !setup)) { history.replaceState(null, '', location.pathname + location.search); return render(); } }
    home.hidden = on; box.hidden = !on;
    if (!on) { load(); const r = $('#resume'); r.hidden = !setup; if (setup) r.textContent = `내 훈련 계획 보기 (${division(setup.division).ko}, ${time(setup.goal)})`; return; }
    if (!picked) picked = setup.division;
    box.innerHTML = editing || !setup || setup.division !== picked ? formView() : planView();
  }
  function go(id, edit) { picked = id; editing = edit; week = null; if (location.hash === '#plan') render(); else location.hash = 'plan'; scrollTo(0, 0); }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.division) { load(); go(b.dataset.division, !(setup && setup.division === b.dataset.division)); }
    else if (b.id === 'resume') go(setup.division, false);
    else if (b.dataset.log) logForm(b.dataset.log);
    else if (b.dataset.unlog) { delete logs[b.dataset.unlog]; saveLogs(b.dataset.unlog); }
    else if (b.dataset.go === 'close') dlg.close();
    else if (b.dataset.week) { week = +b.dataset.week; opened = null; const y = scrollY; render(); scrollTo(0, y); }
    else if (b.dataset.go === 'home') { history.pushState(null, '', location.pathname + location.search); picked = null; editing = false; render(); scrollTo(0, 0); }
    else if (b.dataset.go === 'edit') { editing = true; render(); scrollTo(0, 0); }
    else if (b.dataset.go === 'incheon') $('#p-date').value = '2027-05-15';
  });
  dlg.addEventListener('change', (e) => { if (e.target.id === 'l-shot' && e.target.files.length) readShots([...e.target.files]); });
  dlg.addEventListener('close', () => { dlg.innerHTML = ''; });
  dlg.addEventListener('input', (e) => { const n = e.target.closest('.field') && e.target.closest('.field').querySelector('[data-bad]'); if (n) n.textContent = ''; live(); });
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'log') {
      e.preventDefault(); const f = new FormData(e.target), date = e.target.dataset.date, n = (k) => (f.get(k) === '' || f.get(k) == null ? null : +f.get(k));
      const z = [1, 2, 3, 4, 5].map((i) => A.zoneTime(f.get('z' + i))), s = sessions.find((x) => x.date === date), old = logs[date];
      const l = { start: f.get('start'), end: f.get('end'), minutes: A.zoneTime(f.get('time')), effort: n('effort'), pain: !!f.get('pain'), avgHr: n('avgHr'), zones: z.every((v) => v == null) ? null : z.map((v) => (v == null ? 0 : v)), plannedRpe: old ? old.plannedRpe : s.rpe, type: old ? old.type : s.type, title: old ? old.title : s.title };
      const err = A.validate(l); let first = null;
      dlg.querySelectorAll('[data-bad]').forEach((x) => { x.textContent = err[x.dataset.bad] || ''; if (x.textContent && !first) first = x; });
      if (first) { const box2 = first.closest('details'); if (box2) box2.open = true; first.closest('.field').querySelector('input').focus(); return; }
      logs[date] = l; saveLogs(date); return;
    }
    if (e.target.id !== 'setup') return;
    e.preventDefault(); const f = new FormData(e.target), h = f.get('health');
    const s = { division: picked, goal: (+f.get('g-h') * 60 + +f.get('g-m')) * 60, raceDate: f.get('raceDate'), days: f.getAll('days').map(Number), gym: f.get('gym'), health: h ? h === 'y' : null };
    const err = B.check(s, today());
    document.querySelectorAll('[data-bad]').forEach((n) => { n.textContent = err[n.dataset.bad] || ''; });
    const first = [...document.querySelectorAll('[data-bad]')].find((n) => n.textContent);
    if (first) { first.closest('.field').querySelector('input').focus(); return; }
    // 같은 대회를 준비 중이면 주차가 1주차로 돌아가지 않게 시작일을 유지
    s.startDate = setup && setup.raceDate === s.raceDate ? setup.startDate : today();
    setup = s; editing = false; week = null; save(); render(); scrollTo(0, 0);
  });
  addEventListener('popstate', () => { if (location.hash !== '#plan') { picked = null; editing = false; } render(); });
  render();
})();
