(function () {
  'use strict';
  // Teaching series. Episodes live in the Supabase table ugec_series_episodes.
  // Everyone logged in can read; only the supervisor (mentor) can add, edit or delete (enforced by RLS in series-setup.sql).
  const TABLE = 'ugec_series_episodes';
  let entries = [], loadError = '', generation = 0;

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

  function episodeCard(ep) {
    const c = document.createElement('div');
    c.className = 'ugec-card rounded-2xl p-4 space-y-3';
    const t = document.createElement('div');
    t.className = 'font-bold';
    t.textContent = ep.title;
    const f = document.createElement('iframe');
    f.src = 'https://drive.google.com/file/d/' + encodeURIComponent(ep.file_id) + '/preview';
    f.setAttribute('allow', 'autoplay; fullscreen');
    f.setAttribute('allowfullscreen', '');
    f.loading = 'lazy';
    f.style.cssText = 'width:100%;aspect-ratio:16/9;border:0;border-radius:12px;background:#000';
    const actions = document.createElement('div');
    actions.className = 'flex flex-wrap gap-2';
    const a = document.createElement('a');
    a.href = 'https://drive.google.com/file/d/' + encodeURIComponent(ep.file_id) + '/view';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'ugec-chip inline-block';
    a.textContent = 'فتح على Drive';
    actions.append(a);
    if (isMentor()) {
      actions.append(button('تعديل', function () { editEpisode(ep); }));
      actions.append(button('حذف', function () { deleteEpisode(ep); }));
    }
    c.append(t, f, actions);
    return c;
  }

  function renderSeries() {
    const form = $('seriesForm');
    if (!form) return;
    form.classList.toggle('hidden', !isMentor());
    $('seriesStatus').textContent = loadError;
    $('seriesStatus').classList.toggle('hidden', !loadError);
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
    generation++; entries = []; loadError = '';
    const result = originalReset.apply(this, arguments);
    renderSeries();
    return result;
  };
})();
