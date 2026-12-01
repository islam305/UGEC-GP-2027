/* UGEC Access Monitor logger (passive). Sends visit events to the monitor backend.
   Never changes the page, never blocks it: every call is wrapped and fire-and-forget.
   To turn it off: delete the <script src="ugec-monitor.js"> line from index.html. */
(function () {
  'use strict';
  var URL_ = 'https://aqucvfoscohdibaqsknp.supabase.co/functions/v1/gp';
  var APIKEY = 'sb_publishable_sON5A5PDQ3C4eGAj9s3zJw_MpPv9ERl';
  var APK_URL = 'https://www.mediafire.com/file/ax2lazg519xo6qf/UGEC-GP.apk/file'; // link to the new app (APK). Leave as is to hide the update block.
  var EXEMPT_DEVICES = ['ddc01b58169']; // معرّفات أجهزة معفاة من طلب الموقع، مثال: ['d1a2b3c4d5']. المعرّف بيظهر تحت شاشة طلب الموقع.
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
      gate(w);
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

  // ---- mandatory location gate for non-mentor accounts (the mentor account is exempt) ----
  var passed = false, busy = false, gateEl = null, gateBody = null;
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; }
  function removeGate() { try { if (gateEl) gateEl.remove(); } catch (e) {} gateEl = null; gateBody = null; }
  function ensureGate() {
    if (gateEl && document.body.contains(gateEl)) return;
    gateEl = el('div', 'position:fixed;inset:0;z-index:2147483000;background:rgba(2,6,23,.96);display:flex;align-items:center;justify-content:center;padding:18px;font-family:Cairo,Tahoma,sans-serif;overflow:auto');
    gateEl.id = 'ugecLocGate'; gateEl.setAttribute('dir', 'rtl');
    gateBody = el('div', 'max-width:420px;width:100%;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:16px;padding:22px;text-align:right;line-height:1.9');
    gateEl.appendChild(gateBody); document.body.appendChild(gateEl);
  }
  function btn(t, bg, fg, fn) { var b = el('button', 'width:100%;padding:11px;border-radius:10px;border:0;font-weight:700;font-family:inherit;cursor:pointer;margin-top:10px;background:' + bg + ';color:' + fg, t); b.type = 'button'; b.onclick = fn; return b; }
  function logoutLink() {
    return btn('تسجيل خروج', '#1e293b', '#e2e8f0', function () { try { var l = document.getElementById('logoutBtn'); if (l) l.click(); } catch (e) {} });
  }
  function render(kind, extra) {
    ensureGate(); gateBody.textContent = '';
    if (kind === 'ask') {
      gateBody.appendChild(el('div', 'font-weight:700;font-size:18px;margin-bottom:6px', 'الدخول للمنصة يحتاج تحديد الموقع'));
      gateBody.appendChild(el('div', 'font-size:14px;color:#cbd5e1', 'المنصة بتسجل مكان الدخول لمتابعة الاستخدام وتأمين المنصة فقط. لازم توافق على الموقع عشان تكمل. بعد ما تضغط الزرار هيظهر طلب إذن الموقع من المتصفح، اختار "السماح" (Allow).'));
      gateBody.appendChild(btn('السماح بالموقع', '#38bdf8', '#082f49', request));
      gateBody.appendChild(logoutLink());
    } else if (kind === 'wait') {
      gateBody.appendChild(el('div', 'font-weight:700;font-size:18px', 'جاري تحديد الموقع...'));
    } else {
      var blocked = kind === 'denied';
      gateBody.appendChild(el('div', 'font-weight:700;font-size:18px;margin-bottom:6px;color:#fca5a5', blocked ? 'الموقع مرفوض أو متقفل' : 'تعذر تحديد الموقع'));
      gateBody.appendChild(el('div', 'font-size:14px;color:#cbd5e1', blocked ? 'مش هتقدر تدخل المنصة غير لما توافق على الموقع. لتفعيله:' : 'اتأكد إن الـ GPS / خدمة الموقع شغالة على جهازك وإن النت شغال، وبعدين جرب تاني.'));
      if (blocked) {
        var ul = el('div', 'font-size:13px;color:#94a3b8;margin-top:6px;line-height:1.9');
        ul.textContent = '• كروم (أندرويد/كمبيوتر): اضغط على أيقونة القفل جنب عنوان الموقع > الأذونات (Permissions) > الموقع (Location) > السماح (Allow).  • سفاري (آيفون): اضغط على "aA" في شريط العنوان > إعدادات الموقع (Website Settings) > الموقع > السماح، أو من الإعدادات > Safari > الموقع.  • لو جهازك نفسه قافل خدمة الموقع: شغلها من إعدادات الموبايل.  بعد التفعيل اضغط "جرّب تاني".';
        gateBody.appendChild(ul);
      }
      gateBody.appendChild(el('div', 'font-size:13px;color:#fde68a;margin-top:8px', 'مهم: افتح رابط المنصة من متصفح عادي مباشرة (كروم، سفاري، إيدج، فايرفوكس أو أي متصفح تاني)، مش من جوه واتساب أو فيسبوك، لأن المتصفح اللي جوه التطبيقات دي بيمنع الموقع.'));
      try {
        var ua0 = navigator.userAgent || '', isWv = /\bwv\b/.test(ua0), isNewApp = /UGECApp\/\d/.test(ua0);
        if (isWv && isNewApp) {
          var nb = el('div', 'margin-top:10px;padding:12px;border:1px solid #475569;border-radius:12px;background:#1e293b');
          nb.appendChild(el('div', 'font-size:13px;color:#cbd5e1', 'لو التطبيق مش بيطلب إذن الموقع: افتح إعدادات الموبايل > التطبيقات > UGEC GP 2027 > الأذونات > الموقع > السماح، وبعدين ارجع واضغط "جرّب تاني".'));
          gateBody.appendChild(nb);
        }
        if (isWv && !isNewApp && APK_URL && APK_URL.indexOf('PASTE_') !== 0) {
          var box = el('div', 'margin-top:10px;padding:12px;border:1px solid #475569;border-radius:12px;background:#1e293b');
          box.appendChild(el('div', 'font-weight:700;font-size:15px;color:#fde68a', 'لو بتفتح من تطبيق المنصة القديم'));
          box.appendChild(el('div', 'font-size:13px;color:#cbd5e1;margin-top:4px', 'النسخة القديمة من التطبيق مش بتدعم الموقع. لازم تمسح (Uninstall) التطبيق القديم الأول، وبعدين حمّل النسخة الجديدة وثبّتها، وافتحها وسجّل دخول من الأول.'));
          var dl = el('a', 'display:block;text-align:center;margin-top:10px;padding:11px;border-radius:10px;background:#fbbf24;color:#451a03;font-weight:700;text-decoration:none', 'تحميل النسخة الجديدة من التطبيق');
          dl.href = APK_URL; dl.target = '_blank'; dl.rel = 'noopener noreferrer';
          box.appendChild(dl);
          box.appendChild(el('div', 'font-size:12px;color:#94a3b8;margin-top:6px', 'الزرار هيفتح صفحة MediaFire، دوس فيها على زرار التحميل الأزرق (Download) عشان التحميل يبدأ. لو ما بدأش من جوه التطبيق، انسخ الرابط وافتحه من متصفح الموبايل (كروم مثلاً). ولو الموبايل سألك عن السماح بالتثبيت من مصدر خارجي، وافق. لازم تمسح القديم قبل ما تثبّت الجديد وإلا التثبيت هيفشل.'));
          gateBody.appendChild(box);
        }
      } catch (e) {}
      gateBody.appendChild(btn('جرّب تاني', '#38bdf8', '#082f49', request));
      gateBody.appendChild(logoutLink());
    }
    gateBody.appendChild(el('div', 'margin-top:12px;font-size:11px;color:#64748b;direction:ltr;text-align:center', 'ID: ' + DEVICE));
  }
  function request() {
    if (busy) return; busy = true; render('wait');
    try {
      if (!('geolocation' in navigator)) { busy = false; render('error'); send('location_denied', '', 'المتصفح لا يدعم تحديد الموقع'); return; }
      navigator.geolocation.getCurrentPosition(function (pos) {
        busy = false; passed = true; removeGate();
        var c = pos.coords;
        var sk = 'ugec_mon_loc_' + SESSION, done = false;
        try { done = !!sessionStorage.getItem(sk); sessionStorage.setItem(sk, '1'); } catch (e) {}
        if (!done) send('location', '', 'GPS', { lat: c.latitude, lon: c.longitude, accuracy_m: c.accuracy });
      }, function (err) {
        busy = false; var code = err && err.code;
        render(code === 1 ? 'denied' : 'error');
        send('location_denied', '', (code === 1 ? 'رفض/متقفل من المتصفح' : 'تعذر تحديد الموقع') + ' (' + code + ')');
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    } catch (e) { busy = false; render('error'); }
  }
  function gate(w) {
    try {
      if (!w.inside || w.is_mentor || EXEMPT_DEVICES.indexOf(DEVICE) >= 0) { passed = false; busy = false; removeGate(); return; }
      if (passed) return;
      if (gateEl && document.body.contains(gateEl)) return;
      render('ask');
      // already allowed in the browser: continue without another click
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' }).then(function (r) { if (r.state === 'granted') request(); }).catch(function () {});
      }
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
