/* UGEC Access Monitor logger (passive). Sends visit events to the monitor backend.
   Never changes the page, never blocks it: every call is wrapped and fire-and-forget.
   To turn it off: delete the <script src="ugec-monitor.js"> line from index.html. */
(function () {
  'use strict';
  var URL_ = 'https://aqucvfoscohdibaqsknp.supabase.co/functions/v1/gp';
  var APIKEY = 'sb_publishable_sON5A5PDQ3C4eGAj9s3zJw_MpPv9ERl';
  var SITE_KEY = '9ee42e5b6f476a54ee033700b4b14e1c';
  var PAGES = { dashboard: 'dashboard', sessions: 'sessions', inputs: 'inputs', tasks: 'tasks', presentations: 'presentations', reviews: 'reviews', teams: 'teams', series: 'series', report: 'report' };
  var queue = [], sending = false, lastSig = '', lastAt = 0, wasIn = false, lastSubmitAt = 0, currentTab = '';

  function rnd() { try { var a = new Uint8Array(9); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); } catch (e) { return String(Math.random()).slice(2, 20); } }
  function store(kind, key) { try { var s = window[kind]; var v = s.getItem(key); if (!v) { v = rnd(); s.setItem(key, v); } return v; } catch (e) { return rnd(); } }
  var DEVICE = 'd' + store('localStorage', 'ugec_mon_dev').slice(0, 10);
  var SESSION = 's' + store('sessionStorage', 'ugec_mon_ses').slice(0, 10);

  function who() {
    try {
      var shell = document.getElementById('appShell');
      var inside = shell && !shell.classList.contains('hidden');
      if (!inside) return { inside: false, team_name: 'غير مسجّل', is_mentor: false };
      var lab = (document.getElementById('activeRoleLabel') || {}).textContent || '';
      lab = lab.trim();
      var mentor = lab === 'مشرف';
      return { inside: true, team_name: mentor ? 'المشرف' : lab, is_mentor: mentor };
    } catch (e) { return { inside: false, team_name: '', is_mentor: false }; }
  }
  var lastEmail = '', lastWho = { team_name: '', is_mentor: false };
  function emailFromForms() {
    try { var m = document.getElementById('mentorEmail'), u = document.getElementById('uniEmail'); var v = (m && m.value) || (u && u.value) || ''; if (v) lastEmail = v.trim().toLowerCase(); } catch (e) {}
  }

  function send(ev, page, detail, extra) {
    try {
      var w = who(), p = {
        action: 'site-log', site_key: SITE_KEY, device_id: DEVICE, session_id: SESSION, event: ev,
        page: page || '', detail: (detail || '').slice(0, 280), team_name: w.team_name, is_mentor: w.is_mentor,
        account_email: w.inside ? lastEmail : ''
      };
      if (extra) for (var k in extra) p[k] = extra[k];
      var sig = ev + '|' + p.page + '|' + p.detail, now = Date.now();
      if (sig === lastSig && now - lastAt < 1500) return;
      lastSig = sig; lastAt = now;
      queue.push(p); if (queue.length > 50) queue.shift();
      flush();
    } catch (e) {}
  }
  function flush() {
    if (sending || !queue.length) return;
    sending = true;
    var p = queue[0];
    try {
      fetch(URL_, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: APIKEY }, body: JSON.stringify(p) })
        .then(function (r) { if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429)) queue.shift(); else throw 0; sending = false; flush(); })
        .catch(function () { sending = false; if (queue.length) setTimeout(flush, 15000); });
    } catch (e) { sending = false; }
  }

  function txt(el, n) { return ((el && (el.getAttribute('aria-label') || el.textContent)) || '').replace(/\s+/g, ' ').trim().slice(0, n || 60); }
  function cardTitle(el) {
    try {
      var c = el.closest('.ugec-card,.card,li,tr,article,[class*="rounded"]'); if (!c) return '';
      var t = c.querySelector('h1,h2,h3,h4,.font-bold,strong'); return txt(t, 80);
    } catch (e) { return ''; }
  }

  // tabs
  document.addEventListener('click', function (e) {
    try {
      var t = e.target && e.target.closest ? e.target : null; if (!t) return;
      var tb = t.closest('.tab-btn');
      if (tb) { currentTab = tb.dataset.tab || ''; send('page', PAGES[currentTab] || currentTab, txt(tb)); return; }
      var a = t.closest('a[href]');
      if (a && /^https?:/i.test(a.href)) {
        var host = ''; try { host = new URL(a.href).hostname; } catch (x) {}
        var isDrive = /drive\.google\.com|docs\.google\.com/.test(host);
        var inSeries = !!a.closest('#seriesList,#tab-series');
        send(inSeries ? 'episode_play' : isDrive ? 'file_open' : 'link_click', currentTab, (cardTitle(a) || txt(a)) + ' | ' + host);
        return;
      }
      var b = t.closest('button');
      if (b) {
        var label = txt(b), title = cardTitle(b);
        if (/فيديو|مشاهدة|تشغيل/.test(label)) send('episode_play', currentTab, title + ' | ' + label);
        else if (/تنزيل|فتح الملف|فتح|عرض الملف/.test(label)) send('file_open', currentTab, title + ' | ' + label);
        else if (b.closest('#seriesList,#tab-series') && /ugec-zoom|poster|معاينة|ملء/.test(b.className + label)) send('episode_play', currentTab, title + ' | ' + label);
      } else if (t.closest('.ugec-poster,[class*="poster"]') && t.closest('#seriesList')) {
        send('episode_play', currentTab, cardTitle(t));
      }
    } catch (x) {}
  }, true);

  // forms (submissions, reviews, logins)
  document.addEventListener('submit', function (e) {
    try {
      var f = e.target, id = ((f && f.getAttribute && f.getAttribute('onsubmit')) || (f && f.id) || '').replace(/\(.*$/, '').replace(/^return\s+/, '');
      emailFromForms();
      if (/^login(Mentor|Uni)$/.test(id)) { lastSubmitAt = Date.now(); return; }
      if (id) send('submit', currentTab, id);
    } catch (x) {}
  }, true);

  // sign-in / sign-out detection from the visible app shell
  function check() {
    try {
      var w = who();
      if (w.inside && !wasIn) { wasIn = true; send(Date.now() - lastSubmitAt < 120000 ? 'login' : 'session_resume', '', 'دخول كـ ' + (w.is_mentor ? 'مشرف' : 'جامعة')); }
      else if (!w.inside && wasIn) { wasIn = false; send('logout', '', '', { team_name: lastWho.team_name, is_mentor: lastWho.is_mentor, account_email: lastEmail }); }
      if (w.inside) lastWho = w;
    } catch (e) {}
  }
  function failWatch() {
    try {
      var st = document.getElementById('cloudStatus');
      if (!st) return;
      new MutationObserver(function () {
        var s = (st.textContent || '').trim();
        if (Date.now() - lastSubmitAt < 20000 && /Invalid|invalid|خطأ|غير صحيح|رفض|استخدم بوابة/.test(s)) { send('login_failed', '', ''); lastSubmitAt = 0; }
      }).observe(st, { childList: true, characterData: true, subtree: true });
    } catch (e) {}
  }
  function init() {
    try {
      send('page_open', '', document.referrer ? 'من: ' + (function () { try { return new URL(document.referrer).hostname; } catch (e) { return ''; } })() : '');
      var shell = document.getElementById('appShell');
      var mo = new MutationObserver(check);
      if (shell) mo.observe(shell, { attributes: true, attributeFilter: ['class'] });
      var lab = document.getElementById('activeRoleLabel'); if (lab) mo.observe(lab, { childList: true, characterData: true, subtree: true });
      setInterval(emailFromForms, 2000);
      failWatch(); check();
      window.addEventListener('pagehide', function () { try { flush(); } catch (e) {} });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
