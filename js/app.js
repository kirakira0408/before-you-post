/* Before You Post — UI. Everything happens locally; no network requests. */
(function () {
  'use strict';

  const $ = (s, el) => (el || document).querySelector(s);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fill = (tpl, v) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : '')).replace(/\s+$/, '');

  let lang = store.get('byp-lang') || (/^zh/i.test(navigator.language) ? 'zh' : /^ms/i.test(navigator.language) ? 'ms' : 'en');
  const items = []; // one per photo
  let nextId = 1;

  const t = (k, v) => fill((I18N.ui[lang] && I18N.ui[lang][k]) || I18N.ui.en[k] || k, v);
  const ft = (id) => I18N.findings[lang][id];

  // ---------- language ----------
  function applyLang() {
    document.documentElement.lang = { zh: 'zh-Hans', en: 'en', ms: 'ms' }[lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    items.forEach(renderItem);
  }

  // ---------- loading ----------
  const loadImage = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });

  async function addFiles(fileList) {
    const files = [...fileList].filter(Boolean);
    let firstEl = null;
    for (const file of files) {
      const it = { id: nextId++, file, name: file.name || 'photo', rects: [] };
      items.unshift(it);
      const el = document.createElement('article');
      el.className = 'card';
      el.dataset.id = it.id;
      $('#results').prepend(el);
      it.el = el;
      firstEl = firstEl || el;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        it.format = Exif.detectFormat(bytes);
        if (!['jpeg', 'png', 'webp', 'gif', 'heic'].includes(it.format)) { it.error = 'notImage'; }
        else {
          it.meta = Exif.read(bytes);
          it.url = URL.createObjectURL(file);
          try {
            const img = await loadImage(it.url);
            it.size = { w: img.naturalWidth, h: img.naturalHeight };
          } catch (e) {
            if (it.format !== 'heic') throw e;
            it.noPreview = true; // e.g. HEIC in Chrome: we can read the metadata but can't draw the picture
          }
          let thumbMismatch = false;
          if (it.size && it.meta.tiff && it.meta.tiff.thumbnail) {
            it.thumbUrl = URL.createObjectURL(new Blob([it.meta.tiff.thumbnail], { type: 'image/jpeg' }));
            try {
              const th = await loadImage(it.thumbUrl);
              const a = it.size.w / it.size.h, b = th.naturalWidth / th.naturalHeight;
              // Orientation can swap width/height; compare against both.
              thumbMismatch = Math.min(Math.abs(a - b) / b, Math.abs(1 / a - b) / b) > 0.08;
            } catch (e) { it.thumbUrl = null; }
          }
          it.result = Risk.analyze(it.meta, { thumbMismatch });
        }
      } catch (e) {
        it.error = 'readError';
      }
      renderItem(it);
    }
    updateBulk();
    if (firstEl) firstEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function updateBulk() {
    $('#bulk').hidden = items.filter((i) => i.result).length < 2;
  }

  // ---------- rendering ----------
  function findingHTML(f) {
    const tx = ft(f.id);
    const v = f.values;
    let value = '';
    let extra = '';
    if (f.id === 'xmp') value = v.location ? tx.valueLoc : tx.value;
    else if (f.id === 'thumbnail' || f.id === 'iptc') value = tx.value;
    else value = fill(tx.value, v);
    if (f.id === 'gps') {
      if (v.place) extra += `<div class="f-extra">📍 ${esc(t('near', { place: v.place.name, km: v.place.km }))}</div>`;
      extra += `<div class="f-extra">🎯 ${esc(v.accuracy ? t('accuracy', { m: v.accuracy }) : t('accuracyDefault'))}</div>`;
      extra += `<div class="f-extra"><a href="${esc(v.mapUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('openMap'))}</a> <span class="muted">${esc(t('mapNote'))}</span></div>`;
    }
    if (f.id === 'thumbnail' && v.mismatch) extra += `<div class="f-extra warn">${esc(t('previewMismatch'))}</div>`;
    const sevKey = { high: 'sevHigh', medium: 'sevMedium', low: 'sevLow' }[f.severity];
    return `<li class="sev-${f.severity}">
      <div class="f-head"><span class="sev">${esc(t(sevKey))}</span><b>${esc(tx.title)}</b></div>
      <div class="f-val">${esc(value)}</div>${extra}
      <div class="f-why">💡 ${esc(tx.why)}</div></li>`;
  }

  // Every field the browser actually received — for checking / screenshots.
  function rawHTML(it) {
    const m = it.meta || {};
    const show = (v) => {
      if (v instanceof Uint8Array) return `[${v.length} bytes]`;
      if (Array.isArray(v)) return v.map((x) => (typeof x === 'number' ? +x.toFixed(6) : x)).join(', ');
      if (typeof v === 'number') return String(+v.toFixed(6));
      return String(v);
    };
    const rows = [
      ['file', `${it.name} · ${Math.round((it.file.size || 0) / 1024)} KB · ${it.file.type || '?'}`],
      ['format', m.format],
      ['image', it.size ? `${it.size.w} × ${it.size.h}` : '-'],
    ];
    const tf = m.tiff;
    if (!tf) rows.push(['EXIF', t('rawNone')]);
    else {
      for (const [block, obj] of [['IFD0', tf.ifd0], ['EXIF', tf.exif], ['GPS', tf.gps], ['IFD1', tf.ifd1]]) {
        const keys = Object.keys(obj || {});
        if (!keys.length) rows.push([block, '—']);
        keys.forEach((k) => rows.push([`${block}.${k}`, show(obj[k])]));
      }
      rows.push(['thumbnail', tf.thumbnail ? `${tf.thumbnail.length} bytes` : '—']);
    }
    rows.push(['XMP', m.xmp ? `${m.xmp.length} chars${/GPS/i.test(m.xmp) ? ' (has GPS)' : ''}` : '—']);
    rows.push(['IPTC', m.iptc ? 'yes' : '—']);
    if (m.comments && m.comments.length) rows.push(['comments', m.comments.join(' | ')]);
    if (m.errors && m.errors.length) rows.push(['errors', m.errors.join(' | ')]);
    return `<table class="rawtable">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  }

  function renderItem(it) {
    const el = it.el;
    if (!el) return;
    if (it.error) {
      el.className = 'card';
      el.innerHTML = `<div class="msg-card"><div class="fname"><b>${esc(it.name)}</b><button type="button" class="icon-btn" data-act="remove" aria-label="remove">${esc(t('remove'))}</button></div><p>${esc(t(it.error))}</p></div>`;
      return;
    }
    if (!it.result) { el.innerHTML = `<div class="msg-card muted">…</div>`; return; }

    const r = it.result;
    const level = it.cleaned ? 'green' : r.level;
    el.className = `card level-${level}` + (it.covering ? ' covering' : '') + (it.rects.length && !it.cleaned ? ' has-rects' : '');
    const icon = { red: '🔴', yellow: '🟡', green: '🟢' }[level];
    const title = it.cleaned ? t('cleanedTitle') : t(level + 'Title');
    const sub = it.cleaned ? t('cleanedSub', { n: it.cleaned.left }) : t(level + 'Sub');
    const count = it.cleaned
      ? (it.cleaned.left ? t('foundN', { n: it.cleaned.left }) : r.count ? t('cleanedPill', { n: r.count }) : t('foundNone'))
      : (r.count ? t('foundN', { n: r.count }) : t('foundNone'));

    const thumb = r.findings.find((f) => f.id === 'thumbnail');
    const previewHTML = it.thumbUrl && thumb ? `
      <section>
        <h3>${esc(t('previewTitle'))}</h3>
        <div class="preview">
          <figure><img src="${it.url}" alt=""><figcaption>${esc(t('previewYours'))}</figcaption></figure>
          <figure><img class="hidden-one" src="${it.thumbUrl}" alt=""><figcaption>${esc(t('previewHidden'))}</figcaption></figure>
        </div>
        ${thumb.values.mismatch ? `<p class="warn">${esc(t('previewMismatch'))}</p>` : ''}
      </section>` : '';

    const cleanedHTML = it.cleaned ? `
      <div class="cleaned">
        <b>${esc(t('cleanedTitle'))}</b>
        <p>${esc(t('cleanedSub', { n: it.cleaned.left }))}${it.cleaned.covered ? ' · ' + esc(t('cleanedCovered', { n: it.cleaned.covered })) : ''}</p>
        <div class="actions">
          <a class="btn good" href="${it.cleaned.url}" download="${esc(it.cleaned.name)}">${esc(t('download'))}</a>
          ${canShareFiles() ? `<button type="button" class="btn" data-act="share">${esc(t('share'))}</button>` : ''}
        </div>
      </div>` : '';

    const checks = [1, 2, 3, 4, 5, 6].map((n) => `<li><label><input type="checkbox"> ${esc(t('check' + n))}</label></li>`).join('');

    el.innerHTML = `
      <div class="head">
        <div class="frame">${it.noPreview
          ? `<div class="no-preview">🖼️ HEIC<br><span>${esc(t('heicNoPreview'))}</span></div>`
          : `<div class="inner"><img src="${it.cleaned ? it.cleaned.url : it.url}" alt="${esc(it.name)}"><canvas></canvas></div>`}</div>
        <div class="verdict">
          <span class="pill">${icon} ${esc(count)}</span>
          <h2>${esc(title)}</h2>
          <p>${esc(sub)}</p>
          <div class="fname">${esc(it.name)} <button type="button" class="icon-btn" data-act="remove" aria-label="remove">${esc(t('remove'))}</button></div>
        </div>
      </div>
      ${r.count || r.gpsNote ? `<section><h3>${esc(t('spotTitle'))}</h3>
        ${r.gpsNote ? `<p class="note">ℹ️ ${esc(t(r.gpsNote === 'wiped' ? 'gpsWiped' : 'gpsMissing'))}</p>` : ''}
        ${r.count ? `<ul class="findings">${r.findings.map(findingHTML).join('')}</ul>` : ''}</section>` : ''}
      ${previewHTML}
      <section>
        <h3>${esc(t('respondTitle'))}</h3>
        ${it.noPreview ? `<p class="warn">${esc(t('heic'))}</p>` : `<div class="actions">
          <button type="button" class="btn primary" data-act="clean">${esc(t('cleanBtn'))}</button>
          <button type="button" class="btn" data-act="cover">${esc(t('coverBtn'))}</button>
        </div>`}
        <div class="cover-bar">
          <span class="grow">${esc(t('coverHint'))}</span>
          <button type="button" class="btn" data-act="undo">${esc(t('coverUndo'))}</button>
          <button type="button" class="btn primary" data-act="coverDone">${esc(t('coverDone'))}</button>
        </div>
        ${it.rects.length && !it.cleaned ? `<div class="cover-count">${esc(t('coverCount', { n: it.rects.length }))}</div>` : ''}
        ${cleanedHTML}
        <p class="check-title">${esc(t('checkTitle'))}</p>
        <ul class="checklist">${checks}</ul>
        <details class="tips"><summary>${esc(t('tipsTitle'))}</summary>
          <ul><li>${esc(t('tipAndroid'))}</li><li>${esc(t('tipIphone'))}</li><li>${esc(t('tipShare'))}</li></ul>
        </details>
        <details class="tips raw"><summary>${esc(t('rawTitle'))}</summary>${rawHTML(it)}</details>
      </section>`;
    setupCanvas(it);
  }

  // ---------- cover (manual redaction) ----------
  function setupCanvas(it) {
    const img = $('.frame img', it.el);
    const cv = $('.frame canvas', it.el);
    if (!img || !cv) return;
    const draw = (live) => {
      const w = img.clientWidth, h = img.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (it.cleaned) return;
      const all = live ? it.rects.concat([live]) : it.rects;
      for (const r of all) {
        g.fillStyle = 'rgba(15,15,30,.55)';
        g.fillRect(r.x * w, r.y * h, r.w * w, r.h * h);
        g.setLineDash([6, 4]); g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.strokeRect(r.x * w, r.y * h, r.w * w, r.h * h);
      }
    };
    it.redraw = draw;
    if (img.complete) draw(); else img.addEventListener('load', () => draw(), { once: true });

    let start = null;
    const pos = (e) => {
      const b = cv.getBoundingClientRect();
      return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
    };
    const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
    cv.addEventListener('pointerdown', (e) => {
      if (!it.covering) return;
      start = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault();
    });
    cv.addEventListener('pointermove', (e) => { if (start) draw(rectOf(start, pos(e))); });
    const end = (e) => {
      if (!start) return;
      const r = rectOf(start, pos(e));
      start = null;
      if (r.w > 0.01 && r.h > 0.01) it.rects.push(r);
      renderItem(it);
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', () => { start = null; draw(); });
  }
  window.addEventListener('resize', () => items.forEach((it) => it.redraw && it.redraw()));

  // Strong pixelation: ~6 blocks across the short side, so text can't be read back.
  function pixelate(ctx, x, y, w, h) {
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
    w = Math.min(ctx.canvas.width - x, Math.ceil(w)); h = Math.min(ctx.canvas.height - y, Math.ceil(h));
    if (w < 2 || h < 2) return;
    const block = Math.max(8, Math.round(Math.min(w, h) / 6));
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.ceil(w / block)); tmp.height = Math.max(1, Math.ceil(h / block));
    tmp.getContext('2d').drawImage(ctx.canvas, x, y, w, h, 0, 0, tmp.width, tmp.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, x, y, w, h);
    ctx.imageSmoothingEnabled = true;
  }

  // ---------- clean ----------
  // Re-drawing the pixels onto a fresh canvas and exporting drops ALL metadata.
  async function cleanItem(it) {
    if (!it.result || it.cleaning || it.noPreview) return;
    it.cleaning = true;
    const btn = $('[data-act="clean"]', it.el);
    if (btn) { btn.disabled = true; btn.textContent = t('cleaning'); }
    try {
      const img = await loadImage(it.url);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      for (const r of it.rects) pixelate(ctx, r.x * c.width, r.y * c.height, r.w * c.width, r.h * c.height);
      const png = it.format === 'png'; // everything else (JPEG, WebP, HEIC) is saved as JPEG
      const blob = await new Promise((res) => c.toBlob(res, png ? 'image/png' : 'image/jpeg', 0.92));
      const recheck = Risk.analyze(Exif.read(new Uint8Array(await blob.arrayBuffer())));
      if (it.cleaned) URL.revokeObjectURL(it.cleaned.url);
      const base = it.name.replace(/\.[^.]+$/, '');
      it.cleaned = { blob, url: URL.createObjectURL(blob), left: recheck.count, covered: it.rects.length, name: `${base}-clean.${png ? 'png' : 'jpg'}` };
      it.covering = false;
    } finally {
      it.cleaning = false;
      renderItem(it);
    }
  }

  function canShareFiles() {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] })); }
    catch (e) { return false; }
  }

  function removeItem(it) {
    [it.url, it.thumbUrl, it.cleaned && it.cleaned.url].forEach((u) => u && URL.revokeObjectURL(u));
    it.el.remove();
    items.splice(items.indexOf(it), 1);
    updateBulk();
  }

  // ---------- events ----------
  $('#results').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const it = items.find((i) => String(i.id) === btn.closest('.card').dataset.id);
    if (!it) return;
    const act = btn.dataset.act;
    if (act === 'remove') removeItem(it);
    else if (act === 'clean') cleanItem(it);
    else if (act === 'cover') {
      if (it.cleaned) { URL.revokeObjectURL(it.cleaned.url); it.cleaned = null; } // edit again from the original
      it.covering = true; renderItem(it);
      $('.frame', it.el).scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (act === 'undo') { it.rects.pop(); renderItem(it); }
    else if (act === 'coverDone') { it.covering = false; renderItem(it); }
    else if (act === 'share' && it.cleaned) {
      const file = new File([it.cleaned.blob], it.cleaned.name, { type: it.cleaned.blob.type });
      try { await navigator.share({ files: [file] }); } catch (err) { /* cancelled */ }
    }
  });

  $('#cleanAll').addEventListener('click', async () => {
    for (const it of items.filter((i) => i.result)) {
      await cleanItem(it);
      const a = $('.cleaned a[download]', it.el);
      if (a) a.click();
    }
  });

  $('#fileInput').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove('over')));
  dz.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });
  // Dropping a photo anywhere on the page shouldn't navigate away from it.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); if (!dz.contains(e.target)) addFiles(e.dataTransfer.files); });
  document.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData ? e.clipboardData.files : [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) addFiles(files);
  });

  $('#sampleRisky').addEventListener('click', async () => addFiles([await Sample.risky()]));
  $('#sampleClean').addEventListener('click', async () => addFiles([await Sample.clean()]));
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    lang = b.dataset.lang; store.set('byp-lang', lang); applyLang();
  }));

  applyLang();
})();
