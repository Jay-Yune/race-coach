/* 캡처 이미지를 이 기기 안에서 글자로 바꿉니다. 이미지는 전송하거나 저장하지 않습니다. */
(function () {
  'use strict';
  const Capture = window.Capture, DIR = new URL('ocr-lib/tesseract/', document.baseURI).href;
  let engine = null, report = null;
  function script() {
    return window.Tesseract ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = DIR + 'tesseract.min.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('load')); }; document.head.append(s); });
  }
  function start() {
    if (!engine) engine = script().then(() => window.Tesseract.createWorker(['eng', 'kor'], 1, {
      workerPath: DIR + 'worker.min.js', corePath: DIR.replace(/\/$/, ''), langPath: DIR.replace(/\/$/, ''), workerBlobURL: false,
      logger: (m) => { if (report) report(m.status === 'recognizing text' ? m.progress : null); }
    })).catch((e) => { engine = null; throw e; });
    return engine;
  }
  async function bitmap(file) {
    const url = URL.createObjectURL(file);
    try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  // 같은 그림을 두 가지로 만듭니다. all: 색 글자까지 모두, plain: 흰(검은) 글자만 남기고 색 막대는 지움
  function prepare(img) {
    const w = 1380, h = Math.round(img.naturalHeight * w / img.naturalWidth);
    if (!w || !h || h > 12000) throw new Error('size');
    const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const all = make(), plain = make(), x = all.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h), p = d.data, e = new ImageData(w, h), q = e.data; let sum = 0;
    for (let i = 0; i < p.length; i += 64) sum += (p[i] + p[i + 1] + p[i + 2]) / 3;
    const dark = sum / (p.length / 64) < 128;
    for (let i = 0; i < p.length; i += 4) {
      const hi = Math.max(p[i], p[i + 1], p[i + 2]), lo = Math.min(p[i], p[i + 1], p[i + 2]);
      p[i] = p[i + 1] = p[i + 2] = dark ? 255 - hi : lo; q[i] = q[i + 1] = q[i + 2] = dark ? 255 - lo : hi; q[i + 3] = 255;
    }
    x.putImageData(d, 0, 0); plain.getContext('2d').putImageData(e, 0, 0); return { all, plain };
  }
  async function words(worker, canvas, mode, extra) {
    await worker.setParameters(Object.assign({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: '' }, extra));
    const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true }), out = [];
    for (const b of data.blocks || []) for (const g of b.paragraphs) for (const l of g.lines) for (const o of l.words) out.push({ t: o.text, x: o.bbox.x0, y: (o.bbox.y0 + o.bbox.y1) / 2, h: o.bbox.y1 - o.bbox.y0 });
    return out;
  }
  function crop(src, x, y, w, h, k) {
    const c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height); return c;
  }
  async function read(file, onProgress) {
    report = onProgress;
    try {
      const img = prepare(await bitmap(file)), worker = await start();
      const all = await words(worker, img.all, '11'), plain = await words(worker, img.plain, '11');
      // 강도 숫자는 동그라미 안에 있어 따로 확대해서 읽음
      const label = Capture.effortLabel(plain) || Capture.effortLabel(all); let effort = [];
      if (label) effort = await words(worker, crop(img.all, label.x - 20, label.y + label.h * 0.8, 700, label.h * 3, 1), '7');
      return Capture.parse({ all, plain, effort });
    } finally { report = null; }
  }
  window.Ocr = { read };
})();
