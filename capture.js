/* 캡처에서 읽은 단어들을 운동 데이터로 바꿉니다. 못 읽은 값은 null로 두고 추측하지 않습니다. */
(function (root) {
  'use strict';
  const near = (list, y, tol) => list.filter((w) => Math.abs(w.y - y) <= tol).sort((a, b) => a.x - b.x);
  const fix = (t) => t.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/[.;]/g, ':');
  const hms = (t) => { const m = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(fix(t)); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
  const ms = (t) => { const m = /^(\d{1,3}):([0-5]\d)$/.exec(fix(t)); return m ? +m[1] * 60 + +m[2] : null; };

  function effortLabel(list) {
    const en = list.find((w) => /^effort$/i.test(w.t)); if (en) return en;
    const ko = list.find((w) => /^(강도|노력|운동강도)/.test(w.t)); if (!ko) return null;
    const row = near(list, ko.y, ko.h * 0.5); return { x: row[0].x, y: ko.y, h: ko.h };
  }

  function zones(all, plain) {
    const labels = all.filter((w) => /^(zone|z0ne|영역|구간|존)/i.test(w.t) && w.x < 500).sort((a, b) => a.y - b.y).map((w) => {
      const row = near(all, w.y, 22), next = row[row.indexOf(w) + 1], n = /[1-5]$/.exec(w.t) || (next && /^[1-5]$/.exec(next.t));
      return { y: w.y, n: n ? +n[0] : null };
    });
    if (labels.length === 5) labels.forEach((l, i) => { l.n = i + 1; });
    else { // 숫자를 못 읽은 줄은 위아래 줄로 확정할 수 있을 때만 채움
      labels.forEach((l, i) => { const p = labels[i - 1], q = labels[i + 1]; if (!l.n && p && q && p.n && q.n === p.n + 2) l.n = p.n + 1; });
    }
    const out = [null, null, null, null, null];
    for (const l of labels) {
      if (!l.n) continue;
      const read = (list) => near(list, l.y, 24).map((w) => ms(w.t)).find((v) => v != null);
      const a = read(plain), b = read(all); if (a != null || b != null) out[l.n - 1] = a != null ? a : b;
    }
    return out;
  }

  function total(all, plain) {
    const both = all.concat(plain), label = both.find((w, i) => /^(workout|운동)$/i.test(w.t) && near(both, w.y, 14).some((o) => /^(time|시간)$/i.test(o.t)));
    const times = all.concat(plain).map((w) => ({ w, s: hms(w.t) })).filter((o) => o.s);
    if (label) { const hit = times.filter((o) => o.w.y > label.y && o.w.y - label.y < 150 && Math.abs(o.w.x - label.x) < 200)[0]; if (hit) return hit.s; }
    return times.length ? times[0].s : null;
  }

  function avgHr(all) {
    const hits = all.map((w) => ({ w, m: /^(\d{2,3})(?:BPM|8PM|BPN)$/i.exec(w.t) })).filter((o) => o.m && +o.m[1] >= 40 && +o.m[1] <= 230);
    if (!hits.length) { // '133 BPM AVG'처럼 띄어 쓴 경우
      const b = all.find((w) => /^(BPM|8PM)$/i.test(w.t) && near(all, w.y, 14).some((o) => /^(avg|평균)/i.test(o.t)));
      const n = b && near(all, b.y, 14).find((o) => /^\d{2,3}$/.test(o.t)); return n ? +n.t : null;
    }
    return +hits.sort((a, b) => b.w.h - a.w.h)[0].m[1];
  }

  const BANDS = [[/easy|쉬움/i, 1, 3], [/moderate|보통|중간/i, 4, 6], [/hard|힘듦|어려움/i, 7, 8], [/all|out|최대|전력/i, 9, 10]];
  function effort(list) {
    const text = list.map((w) => w.t).join(' '), n = /(?:^|\D)(10|[1-9])(?!\d)/.exec(text), band = BANDS.find((b) => b[0].test(text));
    if (!n) return null;
    // 숫자와 단어가 어긋나면 잘못 읽은 것으로 보고 버림
    return band && (+n[1] < band[1] || +n[1] > band[2]) ? null : +n[1];
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function header(list) {
    const text = list.slice().sort((a, b) => Math.abs(a.y - b.y) < 14 ? a.x - b.x : a.y - b.y).map((w) => w.t).join(' ');
    let date = null, m = /(20\d\d)\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(text), e = /([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(20\d\d)/.exec(text);
    if (m) date = [m[1], m[2], m[3]]; else if (e) { const i = MONTHS.indexOf(e[1].slice(0, 3).toLowerCase()); if (i >= 0) date = [e[3], i + 1, e[2]]; }
    let start = null, end = null;
    const r = /(오전|오후)?\s*(\d{1,2}):([0-5]\d)\s*(AM|PM)?\s*[–—\-~]+\s*(오전|오후)?\s*(\d{1,2}):([0-5]\d)\s*(AM|PM)?/i.exec(text);
    if (r) {
      const half = (k) => !k ? null : /오후|pm/i.test(k) ? 1 : 0, h2 = half(r[5] || r[8]), h1 = half(r[1] || r[4]);
      const mk = (h, mi, x) => x == null ? (+h > 12 || +h === 0 ? +h * 60 + +mi : null) : (+h % 12 + x * 12) * 60 + +mi;
      const e2 = h2 == null && h1 != null ? h1 : h2, b = mk(r[6], r[7], e2); let a = mk(r[2], r[3], h1 != null ? h1 : e2);
      if (a != null && b != null) { if (h1 == null && a > b) a -= 720; const f = (v) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; if (a >= 0 && a < 1440 && b < 1440) { start = f(a); end = f(b); } }
    }
    return { date: date && +date[1] <= 12 && +date[2] <= 31 ? `${date[0]}-${String(date[1]).padStart(2, '0')}-${String(date[2]).padStart(2, '0')}` : null, start, end };
  }

  function parse(o) {
    const h = header(o.plain), h2 = h.date || h.start ? h : header(o.all), z = zones(o.all, o.plain), t = total(o.all, o.plain);
    return { seconds: t, avgHr: avgHr(o.all), effort: effort(o.effort), zones: z, date: h2.date, start: h2.start, end: h2.end };
  }
  // 위아래로 나눠 찍은 캡처를 하나로 합침
  function merge(list) {
    return list.reduce((a, b) => ({ seconds: a.seconds || b.seconds, avgHr: a.avgHr || b.avgHr, effort: a.effort || b.effort, zones: a.zones.map((z, i) => (z == null ? b.zones[i] : z)), date: a.date || b.date, start: a.start || b.start, end: a.end || b.end }));
  }
  const found = (r) => !!(r.seconds || r.zones.some((z) => z != null));
  const api = { effortLabel, parse, merge, found };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Capture = api;
})(typeof self !== 'undefined' ? self : this);
