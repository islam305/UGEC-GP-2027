(function () {
  'use strict';
  // Teaching series. Episodes live in the Supabase table ugec_series_episodes.
  // Everyone logged in can read; only the supervisor (mentor) can add, edit or delete (enforced by RLS in series-setup.sql).
  const TABLE = 'ugec_series_episodes';
  let entries = [], loadError = '', generation = 0;
  // Card images (covers) uploaded by the mentor. Stored as files in the existing storage bucket, folder "shared",
  // named ugec-cover-<episode id>-<time>.jpg. The newest file per episode is used. No database change needed.
  const COVER_PREFIX = 'ugec-cover-', COVER_DIR = 'shared';
  let coverUrls = {}, coverInfo = '';
  let coverSeq = 0, coverLoadedAt = 0, coverBusy = null;
  async function loadCoversOnce() {
    const bucket = db.storage.from(BUCKET);
    const res = await bucket.list(COVER_DIR, {limit: 1000, search: COVER_PREFIX});
    if (res.error) throw res.error;
    const best = {};
    (res.data || []).forEach(function (f) {
      const m = /^ugec-cover-(.+)-(\d+)\.jpg$/.exec(f.name || '');
      if (m && (!best[m[1]] || +m[2] > best[m[1]].t)) best[m[1]] = {t: +m[2], name: f.name};
    });
    const ids = Object.keys(best), next = {};
    await Promise.all(ids.map(async function (id) {
      const r = await bucket.createSignedUrl(COVER_DIR + '/' + best[id].name, 86400);
      if (r.error || !r.data) throw (r.error || Error('sign'));
      next[id] = r.data.signedUrl;
    }));
    return next;
  }
  // Never loses a good result: on any failure the last good covers stay. One retry. Only the newest call may write.
  async function loadCovers() {
    const my = ++coverSeq;
    let next = null;
    for (let i = 0; i < 2 && !next; i++) {
      try { next = await loadCoversOnce(); } catch (e) { if (i === 0) await new Promise(function (r) { setTimeout(r, 800); }); }
    }
    if (my !== coverSeq || !next) return;
    // an empty answer never wipes covers we already have (keeps what worked); changes/new ones are merged in
    coverUrls = Object.assign({}, coverUrls, next);
    coverLoadedAt = Date.now();
  }
  // signed links last 24h; refresh well before that, and again whenever the tab becomes visible after a while
  function refreshCoversIfOld() {
    if (!profile || !user || Date.now() - coverLoadedAt < 30 * 60 * 1000) return;
    loadCovers().then(function () { renderSeries(); rerenderSessions(); });
  }
  setInterval(refreshCoversIfOld, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshCoversIfOld(); });
  function resizeJpeg(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        const k = Math.min(1, 1280 / im.width), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(Error('تعذر معالجة الصورة.')); }, 'image/jpeg', 0.9);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(Error('اختر ملف صورة صالح (JPG أو PNG).')); };
      im.src = url;
    });
  }
  function rerenderSessions() {
    try {
      if (typeof renderSessions === 'function' && typeof state !== 'undefined' && state.sessions) {
        renderSessions();
        if ($('dashSessions')) list('dashSessions', state.sessions.slice(0, 3), sessionCard);
      }
    } catch (e) {}
  }
  function pickCover(ep, after) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.addEventListener('change', function () {
      const file = inp.files && inp.files[0];
      if (!file) return;
      run(async function () {
        if (!isMentor()) throw Error('هذه العملية متاحة للمشرف فقط.');
        if (file.size > 20 * 1024 * 1024) throw Error('الصورة أكبر من 20 ميجابايت.');
        const blob = await resizeJpeg(file);
        const path = COVER_DIR + '/' + COVER_PREFIX + ep.key + '-' + Date.now() + '.jpg';
        const up = await db.storage.from(BUCKET).upload(path, blob, {upsert: false, contentType: 'image/jpeg'});
        if (up.error) throw up.error;
        await loadCovers();
        renderSeries();
        rerenderSessions();
      });
    });
    inp.click();
  }

  function fileIdFrom(link) {
    const v = String(link || '').trim();
    let m = v.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/);
    if (!m) m = v.match(/^https:\/\/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{10,})/);
    if (!m) throw Error('الصق رابط ملف من Google Drive بالشكل: https://drive.google.com/file/d/.../view');
    return m[1];
  }
  function cleanTitle(t) {
    const v = String(t || '').trim();
    if (!v || v.length > 200) throw Error('اكتب عنوان الحلقة (حتى 200 حرف).');
    return v;
  }
  function isMentor() { return profile && profile.role === 'mentor'; }

  /* YouTube-style row card: cover (generated from the title) on one side, title / meta / description on the other.
     Shared by the series tab and the sessions tab. Uses only data that already exists. */
  function el(tag, cls, text) { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; }
  function splitTitle(t) {
    const w = String(t || '').trim().split(/\s+/).filter(Boolean);
    if (w.length < 2) return [w.join(' ')];
    let best = 1, diff = 1e9;
    for (let i = 1; i < w.length; i++) {
      const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length);
      if (d < diff) { diff = d; best = i; }
    }
    return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
  }
  function ago(iso) {
    const t = Date.parse(iso);
    if (!t) return '';
    const d = Math.floor((Date.now() - t) / 86400000);
    if (d < 1) return 'اليوم';
    if (d === 1) return 'أمس';
    if (d === 2) return 'منذ يومين';
    if (d <= 10) return 'منذ ' + d + ' أيام';
    if (d < 30) return 'منذ ' + Math.floor(d / 7) + ' أسابيع';
    const m = Math.floor(d / 30);
    return m === 1 ? 'منذ شهر' : m === 2 ? 'منذ شهرين' : m <= 10 ? 'منذ ' + m + ' شهور' : 'منذ ' + m + ' شهرًا';
  }
  function rowCard(o) {
    const c = el('div', 'ugec-card ugec-vrow rounded-2xl p-3');
    const cv = el('div', 'ugec-vcover' + (o.onPlay ? ' ugec-vplayable' : ''));
    if (o.num && !o.cover) cv.append(el('span', 'ugec-vnum', o.num));
    const ph = el('div', 'ugec-vphoto');
    const img = document.createElement('img');
    img.alt = ''; img.src = o.img;
    ph.append(img);
    const parts = splitTitle(o.title), txt = el('div', 'ugec-vtxt' + (String(o.title).length > 38 ? ' ugec-vlong' : ''));
    txt.append(el('div', 'ugec-vb1', parts[0]));
    if (parts[1]) txt.append(el('div', 'ugec-vb2', parts[1]));
    const badge = el('div', 'ugec-vbadge');
    const bi = document.createElement('img'); bi.alt = ''; bi.src = '3.png';
    badge.append(bi, document.createTextNode('UGEC 2027'));
    cv.append(ph, txt, badge);
    if (o.cover) {
      const ci = document.createElement('img');
      ci.className = 'ugec-vimg'; ci.alt = ''; ci.loading = 'lazy'; ci.src = o.cover;
      ci.addEventListener('error', function () { ci.remove(); coverLoadedAt = 0; setTimeout(refreshCoversIfOld, 500); });
      cv.append(ci);
    }
    if (o.onPlay) {
      cv.append(el('div', 'ugec-vplay', '▶'));
      cv.setAttribute('role', 'button'); cv.tabIndex = 0; cv.setAttribute('aria-label', 'تشغيل: ' + o.title);
      cv.addEventListener('click', o.onPlay);
      cv.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onPlay(); } });
    }
    const info = el('div', 'ugec-vinfo');
    info.append(el('h3', 'ugec-vtitle', o.title));
    const meta = el('div', 'ugec-vmeta');
    const mi = document.createElement('img'); mi.alt = ''; mi.src = '3.png';
    meta.append(mi);
    [o.channel].concat(o.meta || []).filter(Boolean).forEach(function (m, i) {
      if (i) meta.append(el('span', 'ugec-vdot', '•'));
      meta.append(el('span', '', m));
    });
    info.append(meta);
    if (o.desc) info.append(el('div', 'ugec-vdesc', o.desc));
    if (o.note) info.append(el('div', 'ugec-vnote', o.note));
    if (o.actions && o.actions.length) {
      const a = el('div', 'ugec-vacts flex flex-wrap gap-2');
      o.actions.forEach(function (x) { a.append(x); });
      info.append(a);
    }
    c.append(cv, info);
    return c;
  }
  window.ugecRowCard = rowCard;
  window.ugecAgo = ago;

  function episodeCard(ep, i) {
    const link = 'https://drive.google.com/file/d/' + encodeURIComponent(ep.file_id) + '/view';
    const open = function (full) {
      if (typeof window.ugecOpenViewer === 'function') window.ugecOpenViewer('https://drive.google.com/file/d/' + encodeURIComponent(ep.file_id) + '/preview', ep.title, full, link);
      else { const x = document.createElement('a'); x.href = link; x.target = '_blank'; x.rel = 'noopener noreferrer'; x.textContent = ep.title; x.click(); }  // same path sessions use: the platform viewer intercepts Drive links
    };
    const acts = [];
    acts.push(button('▶ تشغيل', function () { open(false); }));
    acts.push(button('ملء الشاشة', function () { open(true); }));
    const a = document.createElement('a');
    a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.className = 'ugec-chip inline-block'; a.textContent = 'فتح على Drive';
    acts.push(a);
    if (isMentor()) {
      acts.push(button('صورة الكارت', function () { pickCover({key: ep.id}); }));
      acts.push(button('تعديل', function () { editEpisode(ep); }));
      acts.push(button('حذف', function () { deleteEpisode(ep); }));
    }
    return rowCard({
      title: ep.title, img: 'islam.jpg', cover: coverUrls[ep.id], num: 'حلقة ' + ((i || 0) + 1),
      channel: 'UGEC GP 2027', meta: ['حلقة ' + ((i || 0) + 1), ago(ep.created_at)],
      onPlay: function () { open(false); }, actions: acts
    });
  }

  /* Sessions tab + dashboard: same row style, logo as cover image. Same data and same buttons as before. */
  function sessionRow(s) {
    const acts = [];
    if (s.videoLink) acts.push(button('مشاهدة الفيديو', function () { openFile(s, 'videoLink'); }));
    if (state.isMentor) acts.push(button('صورة الكارت', function () { pickCover({key: 's-' + s.id}); }));
    if (state.isMentor) acts.push(button('تعديل', function () { openAddSessionModal(s.id); }), button('رابط الفيديو', function () { openSessionVideoModal(s.id); }), button('حذف', function () { deleteSession(s.id); }));
    const when = ((s.date || '') + ' ' + (s.time || '')).trim();
    const legacy = legacyReferenceText(s);
    return rowCard({
      title: s.title || '', img: '3.png', cover: coverUrls['s-' + s.id], channel: s.presenter || 'UGEC GP 2027', meta: when ? [when] : [],
      desc: s.desc || '', note: legacy, onPlay: s.videoLink ? function () { openFile(s, 'videoLink'); } : null, actions: acts
    });
  }
  try {
    if (typeof sessionCard === 'function') {
      sessionCard = sessionRow;
      if (typeof renderSessions === 'function' && typeof state !== 'undefined' && state.sessions && state.sessions.length && $('sessionsList')) { renderSessions(); }
    }
  } catch (e) {}

  function renderSeries() {
    const form = $('seriesForm');
    if (!form) return;
    form.classList.toggle('hidden', !isMentor());
    const st = (loadError ? loadError + ' ' : '') + coverInfo;
    $('seriesStatus').textContent = st;
    $('seriesStatus').classList.toggle('hidden', !st);
    list('seriesList', profile ? entries : [], episodeCard);
  }

  async function loadSeries() {
    const token = ++generation;
    if (!profile || !user) { entries = []; loadError = ''; renderSeries(); return; }
    const accountId = user.id;
    try {
      const res = await db.from(TABLE).select('*').order('position', {ascending: true}).order('created_at', {ascending: true});
      if (res.error) throw res.error;
      if (token !== generation || (user && user.id !== accountId)) return;
      entries = res.data || []; loadError = '';
      await loadCovers();
      if (token !== generation) return;
      rerenderSessions();
    } catch (err) {
      if (token !== generation || (user && user.id !== accountId)) return;
      entries = [];
      loadError = /schema cache|does not exist|PGRST205/i.test(((err && err.message) || '') + ' ' + ((err && err.code) || ''))
        ? 'تفعيل سلسلة الحلقات يتطلب تشغيل series-setup.sql بواسطة المشرف في Supabase، ثم تحديث بيانات المنصة.'
        : 'تعذر تحميل الحلقات. اضغط تحديث البيانات للمحاولة مجددًا.';
    }
    renderSeries();
  }

  window.addSeriesEpisode = function (e) {
    e.preventDefault();
    return run(async function () {
      if (!isMentor()) throw Error('هذه العملية متاحة للمشرف فقط.');
      const title = cleanTitle($('seriesTitle').value);
      const fileId = fileIdFrom($('seriesLink').value);
      const next = entries.reduce(function (m, x) { return Math.max(m, x.position || 0); }, 0) + 1;
      const res = await db.from(TABLE).insert({title: title, file_id: fileId, position: next}).select('id');
      if (res.error) throw res.error;
      if (!res.data || !res.data.length) throw Error('لم يتم تأكيد إضافة الحلقة. حدّث البيانات وحاول مجددًا.');
      $('seriesForm').reset();
      await loadSeries();
    });
  };

  function editEpisode(ep) {
    return run(async function () {
      if (!isMentor()) throw Error('هذه العملية متاحة للمشرف فقط.');
      const t = prompt('عنوان الحلقة:', ep.title);
      if (t === null) return;
      const l = prompt('رابط الحلقة على Drive (اتركه كما هو لو مش هتغيره):', 'https://drive.google.com/file/d/' + ep.file_id + '/view');
      if (l === null) return;
      const res = await db.from(TABLE).update({title: cleanTitle(t), file_id: fileIdFrom(l)}).eq('id', ep.id).select('id');
      if (res.error) throw res.error;
      if (!res.data || !res.data.length) throw Error('لم يتم التعديل. حدّث البيانات وحاول مجددًا.');
      await loadSeries();
    });
  }

  function deleteEpisode(ep) {
    if (!confirm('حذف هذه الحلقة من المنصة؟ ملف الفيديو على Drive لن يُحذف.')) return;
    return run(async function () {
      if (!isMentor()) throw Error('هذه العملية متاحة للمشرف فقط.');
      const res = await db.from(TABLE).delete().eq('id', ep.id).select('id');
      if (res.error) throw res.error;
      if (!res.data || !res.data.length) throw Error('لم يتم الحذف. حدّث البيانات وحاول مجددًا.');
      await loadSeries();
    });
  }

  const originalReload = reloadData;
  reloadData = async function () { await originalReload.apply(this, arguments); await loadSeries(); };
  const originalReset = resetAuth;
  resetAuth = function () {
    generation++; entries = []; loadError = ''; coverUrls = {}; coverLoadedAt = 0; coverSeq++;
    const result = originalReset.apply(this, arguments);
    renderSeries();
    return result;
  };
})();
