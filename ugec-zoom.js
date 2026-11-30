/* Presentation only: opens an episode player larger on the page. No data access. */
(function () {
  'use strict';
  var box = null, frame = null, fb = null;
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function setFull(on) {
    if (!box) return;
    box.classList.toggle('ugec-zoom-full', on);
    if (fb) fb.textContent = on ? 'تصغير' : 'ملء الشاشة';
    var req = box.requestFullscreen || box.webkitRequestFullscreen;
    var ex = document.exitFullscreen || document.webkitExitFullscreen;
    try {
      if (on && req && !fsEl()) { var p = req.call(box); if (p && p.catch) p.catch(function () {}); }
      if (!on && ex && fsEl()) { var q = ex.call(document); if (q && q.catch) q.catch(function () {}); }
    } catch (e) {}
  }
  function onFs() { if (box && !fsEl() && box.classList.contains('ugec-zoom-full')) setFull(false); }
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);
  function close() {
    if (!box) return;
    if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} }
    box.remove(); box = null; frame = null; fb = null;
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function open(src, title, full, orig) {
    close();
    box = document.createElement('div');
    box.className = 'ugec-zoom';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    var inner = document.createElement('div');
    inner.className = 'ugec-zoom-in';
    var bar = document.createElement('div');
    bar.className = 'ugec-zoom-bar';
    var t = document.createElement('div');
    t.className = 'ugec-zoom-title';
    t.textContent = title || '';
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'ugec-zoom-x';
    x.textContent = 'إغلاق ✕';
    x.addEventListener('click', close);
    fb = document.createElement('button');
    fb.type = 'button';
    fb.className = 'ugec-zoom-x ugec-zoom-fs';
    fb.textContent = 'ملء الشاشة';
    fb.addEventListener('click', function () { setFull(!box.classList.contains('ugec-zoom-full')); });
    var btns = document.createElement('div');
    btns.className = 'ugec-zoom-btns';
    btns.append(fb, x);
    var dl = document.createElement('a');
    dl.className = 'ugec-zoom-x ugec-zoom-drive';
    dl.href = orig || src.replace(/\/preview.*$/, '/view');
    dl.target = '_blank';
    dl.rel = 'noopener noreferrer';
    dl.textContent = 'فتح على Drive';
    btns.prepend(dl);
    bar.append(t, btns);
    frame = document.createElement('iframe');
    frame.src = src;
    frame.setAttribute('allow', 'autoplay; fullscreen');
    frame.setAttribute('allowfullscreen', '');
    inner.append(bar, frame);
    box.append(inner);
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
    document.body.append(box);
    document.addEventListener('keydown', onKey);
    if (full) setFull(true);
  }
  function enhance(card) {
    if (card.dataset.zoom) return;
    var f = card.querySelector('iframe');
    var actions = card.lastElementChild;
    if (!f || !actions || actions === f) return;
    card.dataset.zoom = '1';
    var m = /\/file\/d\/([^\/?#]+)/.exec(f.getAttribute('src') || '');
    var poster = document.createElement('button');
    poster.type = 'button';
    poster.className = 'ugec-poster';
    poster.setAttribute('aria-label', 'تشغيل');
    var play = document.createElement('span');
    play.className = 'ugec-poster-play';
    play.textContent = '▶';
    if (m) {
      var img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', function () { img.remove(); poster.classList.add('ugec-poster-nothumb'); });
      img.addEventListener('load', function () { if (img.naturalWidth < 20) { img.remove(); poster.classList.add('ugec-poster-nothumb'); } });
      img.src = (window.UGEC_THUMB_BASE || 'https://drive.google.com/thumbnail?sz=w640&id=') + m[1];
      poster.append(img);
    } else { poster.classList.add('ugec-poster-nothumb'); }
    poster.append(play);
    f.parentNode.insertBefore(poster, f);
    f.style.display = 'none';
    var title = card.firstElementChild ? card.firstElementChild.textContent : '';
    poster.addEventListener('click', function () { open(f.src, title); });
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ugec-chip inline-block';
    b.textContent = 'تكبير';
    b.addEventListener('click', function () { open(f.src, title); });
    var b2 = document.createElement('button');
    b2.type = 'button';
    b2.className = 'ugec-chip inline-block';
    b2.textContent = 'ملء الشاشة';
    b2.addEventListener('click', function () { open(f.src, title, true); });
    actions.prepend(b2);
    actions.prepend(b);
  }
  /* Drive links anywhere on the page open in this viewer */
  var EMBED_FOLDERS = true;
  function embedUrl(href) {
    var u;
    try { u = new URL(href, location.href); } catch (e) { return null; }
    if (u.protocol !== 'https:') return null;
    var id, m;
    if (u.hostname === 'drive.google.com') {
      if ((m = /^\/file\/d\/([^\/]+)/.exec(u.pathname))) return 'https://drive.google.com/file/d/' + m[1] + '/preview';
      if ((m = /^\/drive\/(?:u\/\d+\/)?folders\/([^\/?#]+)/.exec(u.pathname)) && EMBED_FOLDERS) return 'https://drive.google.com/embeddedfolderview?id=' + m[1] + '#list';
      if (u.pathname === '/open' || u.pathname === '/uc') { id = u.searchParams.get('id'); if (id) return 'https://drive.google.com/file/d/' + id + '/preview'; }
      return null;
    }
    if (u.hostname === 'docs.google.com') {
      m = /^\/(document|spreadsheets|presentation)\/d\/([^\/]+)/.exec(u.pathname);
      if (m) return 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview';
      m = /^\/forms\/d\/e\/([^\/]+)/.exec(u.pathname);
      if (m) return 'https://docs.google.com/forms/d/e/' + m[1] + '/viewform?embedded=true';
    }
    return null;
  }
  function viewerFor(a) {
    if (!a || !a.href || a.hasAttribute('download')) return false;
    if (a.closest && a.closest('.ugec-zoom')) return false;
    var src = embedUrl(a.href);
    if (!src) return false;
    var t = (a.textContent || '').trim().replace(/\s+/g, ' ');
    open(src, t.length > 60 ? t.slice(0, 57) + '...' : t || 'معاينة', false, a.href);
    return true;
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a && viewerFor(a)) e.preventDefault();
  });
  var nativeClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.isConnected && viewerFor(this)) return;
    return nativeClick.apply(this, arguments);
  };
  function scan() {
    var l = document.getElementById('seriesList');
    if (!l) return;
    Array.prototype.forEach.call(l.children, enhance);
  }
  function init() {
    var l = document.getElementById('seriesList');
    if (!l) return;
    new MutationObserver(scan).observe(l, {childList: true});
    scan();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
