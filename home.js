(function () {
  'use strict';
  const P = window.Predict, KEY = 'hybrid-coach-input-v1', $ = (s) => document.querySelector(s);
  const form = $('#input'), out = $('#result');
  const time = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return (h ? h + '시간 ' : '') + (m % 60 ? m % 60 + '분' : h ? '' : '0분'); };
  const exact = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const val = (n) => { const v = form.elements[n].value.trim(); return v === '' ? null : Number(v); };

  // 성별에 맞는 공식 디비전만 보여줍니다.
  function fillDivisions(keep) {
    const sex = form.elements.sex.value, sel = form.elements.division, old = keep || sel.value;
    sel.innerHTML = `<option value="">${sex ? '선택하세요' : '성별을 먼저 선택하세요'}</option>` + (sex ? P.forSex(sex).map((d) => `<option value="${d.id}">${d.name} (${d.ko})</option>`).join('') : '');
    sel.value = old; if (sel.selectedIndex < 0) sel.value = '';
  }
  function toggleRecord() { $('#record').hidden = form.elements.has.value !== 'y'; }

  function read() {
    const clock = (names, mult) => { const v = names.map(val); return v.every((x) => x == null) ? null : v.reduce((a, x, i) => a + (x || 0) * mult[i], 0); };
    return {
      sex: form.elements.sex.value, age: val('age'), cm: val('cm'), kg: val('kg'), t10: clock(['r-m', 'r-s'], [60, 1]), weeklyKm: val('weeklyKm'),
      record: form.elements.has.value === 'y' ? { division: form.elements.division.value, sec: clock(['h-h', 'h-m', 'h-s'], [3600, 60, 1]) } : null
    };
  }
  function write(p) {
    form.elements.sex.value = p.sex; ['age', 'cm', 'kg', 'weeklyKm'].forEach((k) => { form.elements[k].value = p[k]; });
    form.elements['r-m'].value = Math.floor(p.t10 / 60); form.elements['r-s'].value = p.t10 % 60;
    form.elements.has.value = p.record ? 'y' : 'n'; fillDivisions(p.record && p.record.division); toggleRecord();
    if (p.record) { form.elements['h-h'].value = Math.floor(p.record.sec / 3600); form.elements['h-m'].value = Math.floor(p.record.sec % 3600 / 60); form.elements['h-s'].value = p.record.sec % 60; }
  }
  function showErrors(e) {
    document.querySelectorAll('[data-err]').forEach((n) => {
      const t = e[n.dataset.err] || ''; n.textContent = t;
      n.closest('.field').querySelectorAll('input,select').forEach((i) => { if (t) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
    });
    const first = document.querySelector('[aria-invalid]'); if (first) first.focus();
    return !first;
  }

  function show(p) {
    const list = P.recommend(p);
    const row = ({ d, best, low, high, vsAvg, mine }) => {
      const diff = vsAvg == null ? '' : Math.abs(vsAvg) < 60 ? '디비전 평균과 비슷' : `디비전 평균보다 ${time(Math.abs(vsAvg))} ${vsAvg > 0 ? '빠름' : '느림'}`;
      return `<li><button data-division="${d.id}"><div><b>${d.ko}</b><span class="soft small">${d.name}</span></div><div class="t num"><b>${time(best)}</b><span class="soft small">${time(low)}~${time(high)}</span></div>${mine || diff ? `<p class="small soft num">${[mine && `내 기록 ${exact(mine)}`, diff].filter(Boolean).join(', ')}</p>` : ''}<span class="pick small">훈련하기</span></button></li>`;
    };
    const kinds = [['single', '싱글', '혼자 전부'], ['double', '더블', '비슷한 실력의 파트너와 함께'], ['relay', '릴레이', '비슷한 실력의 4명이 나눠서']];
    out.innerHTML = `<h2 tabindex="-1" id="result-title">베스트 컨디션이면<br>이 기록에 도전하세요</h2><p class="soft" style="margin-top:8px">목표 디비전을 누르면 훈련 계획으로 이어집니다.</p>
      ${kinds.map(([k, t, s]) => `<section><h3>${t} <span class="soft">${s}</span></h3><ul class="times">${list.filter((r) => r.d.kind === k).map(row).join('')}</ul></section>`).join('')}
      <details><summary>어떻게 계산했나요?</summary><p>10K 기록과 주간 마일리지로 경기 중 러닝 속도를, 10K·키·몸무게·나이로 스테이션 시간을 추정합니다. 여기에 스테이션과 전환 연습이 잘 된 상태를 가정했습니다. 하이록스 기록을 넣으면 그 결과로 보정합니다.</p><p>평균 기록은 Rox Lyfe의 2026년 집계이며 릴레이 평균은 찾지 못했습니다. 10K와 체격을 하이록스 기록으로 바꾸는 공개 공식이 없어 계수는 이 앱의 가정입니다. 범위도 통계적 보장이 아닙니다.</p><p>디비전과 중량은 공식 26/27 시즌 기준입니다. 어댑티브 13개 디비전은 예측하지 않습니다.</p></details>`;
    out.hidden = false;
  }

  form.addEventListener('change', (e) => { if (e.target.name === 'sex') fillDivisions(); if (e.target.name === 'has') toggleRecord(); });
  form.addEventListener('input', () => { out.hidden = true; }); // 입력과 맞지 않는 결과는 숨김
  form.addEventListener('submit', (e) => {
    e.preventDefault(); const p = read();
    if (!showErrors(P.validate(p))) { out.hidden = true; return; }
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (x) { /* 저장이 막혀도 결과는 보여줌 */ }
    show(p); $('#result-title').focus({ preventScroll: true }); out.scrollIntoView({ block: 'start' });
  });
  $('#reset').addEventListener('click', () => {
    if (!confirm('입력, 훈련 계획, 운동 기록을 모두 지울까요? 백업이 없으면 되돌릴 수 없습니다.')) return;
    try { localStorage.removeItem(KEY); localStorage.removeItem('hybrid-coach-plan-v1'); localStorage.removeItem('hybrid-coach-logs-v1'); $('#resume').hidden = true; } catch (x) { /* 저장소 없음 */ }
    form.reset(); fillDivisions(); toggleRecord(); showErrors({}); out.hidden = true; scrollTo(0, 0);
  });

  fillDivisions(); toggleRecord();
  try { const p = JSON.parse(localStorage.getItem(KEY)); if (p && !Object.keys(P.validate(p)).length) { write(p); show(p); } } catch (x) { /* 손상된 저장값은 무시 */ }
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
