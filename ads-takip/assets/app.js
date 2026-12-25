/* Ads Takip Paneli — ortak katman: oturum, veri erişimi, biçimlendirme, üst çubuk.
   Canlı modda Supabase kullanılır: okuma RLS ile doğrudan, işlemler "ads-takip" Edge Function üzerinden.
   config.js boşsa demo.js devreye girer. */
(function () {
  'use strict';
  var cfg = window.WPF_CONFIG || {};
  var DEMO = !(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  var API = String(cfg.API_BASE || (DEMO ? '' : String(cfg.SUPABASE_URL).replace(/\/+$/, '') + '/functions/v1/ads-takip')).replace(/\/+$/, '');
  var sb = null, profile = null;
  // Şifre sıfırlama bağlantısıyla mı gelindi? (Supabase adres çubuğunu temizlemeden önce bak)
  var recovery = /type=recovery/.test(location.hash + location.search);

  // ------------------------------------------------------------ yardımcılar
  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var nf = new Intl.NumberFormat('tr-TR');
  function num(n) { return nf.format(Number(n) || 0); }
  function money(n, currency) {
    try { return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: currency || 'TRY', maximumFractionDigits: 0 }).format(Number(n) || 0); }
    catch (e) { return num(Math.round(n)) + ' ' + (currency || ''); }
  }
  function dateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
           d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  function ago(iso) {
    if (!iso) return 'henüz yok';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
    return Math.floor(s / 86400) + ' gün önce';
  }
  /** Risk nedeni kodunu okunur Türkçeye çevirir */
  function reason(code) {
    var m;
    if ((m = /^freq:(\d+)\/(\d+)dk$/.exec(code))) return m[2] + ' dk içinde ' + m[1] + ' tıklama';
    if ((m = /^bounce:(\d+)x$/.exec(code))) return m[1] + ' kez hemen çıkma';
    return {
      'bot:ua_bot': 'Bot tarayıcı kimliği', 'bot:ua_missing': 'Tarayıcı kimliği yok', 'bot:webdriver': 'Otomasyon aracı',
      'bot:no_screen': 'Ekran bilgisi yok', 'bot:no_language': 'Dil bilgisi yok', vpn_datacenter: 'VPN / veri merkezi',
      gclid_duplicate: 'Aynı gclid tekrar kullanıldı', whitelist: 'Beyaz listede', already_blocked: 'Zaten engelli'
    }[code] || code;
  }
  function toast(msg, type) {
    var box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    var t = document.createElement('div');
    t.className = 'toast' + (type ? ' ' + type : '');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, type === 'error' ? 7000 : 3800);
  }
  function copy(text, btn) {
    function done() {
      if (!btn) return;
      var old = btn.textContent; btn.textContent = 'Kopyalandı ✓';
      setTimeout(function () { btn.textContent = old; }, 1600);
    }
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, function () { toast('Kopyalanamadı; metni elle seçin.', 'error'); });
    var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Kopyalanamadı; metni elle seçin.', 'error'); }
    ta.remove();
  }
  /** Bir işlemi düğmeyi kilitleyerek çalıştırır; hatayı bildirim olarak gösterir */
  function busy(btn, fn) {
    if (btn) btn.disabled = true;
    return Promise.resolve().then(fn).catch(function (e) { toast(e.message || 'İşlem başarısız', 'error'); })
      .then(function (v) { if (btn) btn.disabled = false; return v; });
  }

  // ------------------------------------------------------------ canlı veri kaynağı
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Supabase kütüphanesi yüklenemedi')); };
      document.head.appendChild(s);
    });
  }
  function client() {
    if (sb) return Promise.resolve(sb);
    return loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2').then(function () {
      sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
      sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY') recovery = true; });
      return sb;
    });
  }
  function q(promise) { // Supabase yanıtını açar
    return promise.then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; });
  }
  function api(method, path, body) {
    return sb.auth.getSession().then(function (r) {
      var s = r.data.session;
      if (!s) { location.href = 'index.html'; throw new Error('Oturum süresi doldu'); }
      return fetch(API + path, {
        method: method,
        headers: { Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || ('Sunucu hatası (' + res.status + ')'));
        return data;
      });
    }, function (e) { throw new Error(e.message === 'Failed to fetch' ? 'API sunucusuna ulaşılamadı' : e.message); });
  }

  var ACCOUNT_COLS = 'id,user_id,name,website,customer_id,login_customer_id,site_key,protection_enabled,api_status,api_status_detail,api_checked_at,oauth_email,campaigns,avg_cpc,currency,last_hit_at,script_synced_at,created_at';
  var CLICK_COLS = 'id,account_id,created_at,ip,ip_hash,ip_masked,gclid,gclid_status,campaign_id,campaign_name,device,browser,os,user_agent,country,as_org,google_city,keyword,dwell_ms,is_bounce,click_count,risk_score,risk_reasons,status';

  var live = {
    accounts: function () { return q(sb.from('ads_accounts').select(ACCOUNT_COLS).order('created_at')); },
    users: function () { return q(sb.from('users').select('id,email,full_name,company,role').order('created_at')); },
    stats: function (accountId, from) { return q(sb.rpc('wpf_dashboard_stats', { p_account: accountId || null, p_from: from })); },
    compare: function (accountId, from) { return q(sb.rpc('wpf_google_compare', { p_account: accountId || null, p_from: from })); },
    clicks: function (o) {
      var x = sb.from('click_logs').select(CLICK_COLS).order('created_at', { ascending: false }).limit(o.limit || 50);
      if (o.accountId) x = x.eq('account_id', o.accountId);
      if (o.status) x = x.eq('status', o.status);
      if (o.q) x = x.ilike('ip', '%' + o.q.replace(/[%_,()]/g, '') + '%');
      if (o.before) x = x.lt('created_at', o.before);
      return q(x);
    },
    blocked: function (accountId) {
      var x = sb.from('blocked_ips').select('id,account_id,ip,ip_hash,campaign_id,campaign_name,source,reason,status,error,blocked_at,last_seen_at,expires_at')
        .in('status', ['pending', 'active', 'failed']).order('blocked_at', { ascending: false }).limit(2000);
      if (accountId) x = x.eq('account_id', accountId);
      return q(x);
    },
    rules: function (id) { return q(sb.from('protection_rules').select('*').eq('account_id', id).single()); },
    saveRules: function (id, patch) { return q(sb.from('protection_rules').update(patch).eq('account_id', id).select().single()); },
    createCustomer: function (b) { return api('POST', '/api/customers', b); },
    createAccount: function (b) { return api('POST', '/api/accounts', b); },
    updateAccount: function (id, patch) { return api('PATCH', '/api/accounts/' + id, patch); },
    deleteAccount: function (id) { return api('DELETE', '/api/accounts/' + id); },
    connectGoogle: function (id) { return api('POST', '/api/accounts/' + id + '/oauth-url').then(function (d) { location.href = d.url; return d; }); },
    testAccount: function (id) { return api('POST', '/api/accounts/' + id + '/test'); },
    scriptKey: function () { return api('GET', '/api/script-key').then(function (d) { return d.key; }); },
    disconnect: function (id) { return api('POST', '/api/accounts/' + id + '/disconnect'); },
    block: function (b) { return api('POST', '/api/block', b); },
    unblock: function (b) { return api('POST', '/api/unblock', b); },
    subscribe: function (cb) {
      var timer = null;
      function ping() { clearTimeout(timer); timer = setTimeout(cb, 700); }
      sb.channel('wpf-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'click_logs' }, ping)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'blocked_ips' }, ping)
        .subscribe();
      return setInterval(cb, 30000); // Realtime kapalıysa da 30 sn'de bir yenile
    }
  };

  // ------------------------------------------------------------ oturum
  function signIn(email, password) {
    if (DEMO) { sessionStorage.setItem('wpf_demo_login', '1'); return Promise.resolve(); }
    return client().then(function () { return sb.auth.signInWithPassword({ email: email, password: password }); })
      .then(function (r) {
        if (r.error) throw new Error(/invalid login credentials/i.test(r.error.message) ? 'E-posta veya şifre hatalı' : /not confirmed/i.test(r.error.message) ? 'Bu e-posta henüz onaylanmamış.' : r.error.message);
        return loadProfile(r.data.user);
      });
  }
  /** Şifresiz giriş: e-postaya tek kullanımlık giriş bağlantısı gönderir */
  function sendLink(email) {
    if (DEMO) return Promise.reject(new Error('Demo modunda e-posta gönderilmez; şifreyle giriş düğmesini kullanın.'));
    return client().then(function () {
      return sb.auth.signInWithOtp({
        email: email,
        options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname.replace(/[^/]*$/, '') + 'panel.html' }
      });
    }).then(function (r) {
      if (!r.error) return;
      if (/signups? not allowed|not found|otp_disabled/i.test(r.error.message + ' ' + (r.error.code || ''))) throw new Error('Bu e-posta ile kayıtlı bir panel hesabı bulunamadı.');
      if (/rate|seconds|too many/i.test(r.error.message)) throw new Error('Çok sık denediniz; birkaç dakika sonra yeniden deneyin.');
      throw new Error(r.error.message);
    });
  }
  function loadProfile(user) {
    return q(sb.from('users').select('id,email,full_name,company,role,is_active').eq('id', user.id).maybeSingle()).then(function (p) {
      if (!p || !p.is_active) {
        return sb.auth.signOut().then(function () {
          throw new Error((user.email || 'Bu hesap') + ' ile giriş yapıldı, ancak bu hesap için panel yetkisi tanımlı değil.');
        });
      }
      profile = p; return p;
    });
  }
  function signOut() {
    if (DEMO) { sessionStorage.removeItem('wpf_demo_login'); location.href = 'index.html'; return; }
    client().then(function () { return sb.auth.signOut(); }).then(function () { location.href = 'index.html'; });
  }
  /** Oturum var mı? Varsa profili döndürür, yoksa null */
  function session() {
    if (DEMO) return Promise.resolve(sessionStorage.getItem('wpf_demo_login') ? (profile = window.WPF_DEMO.profile()) : null);
    return client().then(function () { return sb.auth.getSession(); }).then(function (r) {
      if (!r.data.session) return null;
      return loadProfile(r.data.session.user).catch(function (e) {
        // Bağlantıyla gelindi ama panel yetkisi yok / profil okunamadı: nedeni giriş ekranında göster
        try { sessionStorage.setItem('wpf_login_error', e.message); } catch (x) {}
        return null;
      });
    });
  }

  // ------------------------------------------------------------ sayfa iskeleti
  function header(page) {
    var el = document.getElementById('app-header');
    if (!el) return;
    var links = [['panel.html', 'Kontrol Paneli', 'panel'], ['kurallar.html', 'Kurallar ve Takip Kodu', 'kurallar']];
    el.innerHTML =
      '<a class="logo" href="panel.html" aria-label="Ads Takip Paneli">' +
        '<img src="/assets/webportal-logo.png" alt="" width="44" height="44">' +
        '<span class="brand-wordmark">WEB PORTAL<span>ADS TAKİP PANELİ</span></span></a>' +
      '<nav class="app-nav" aria-label="Panel">' + links.map(function (l) {
        return '<a href="' + l[0] + '"' + (l[2] === page ? ' aria-current="page"' : '') + '>' + l[1] + '</a>';
      }).join('') + '</nav>' +
      '<div class="user-box"><div class="user-chip"><b>' + esc(profile.full_name || profile.email) + '</b>' +
        '<span>' + (profile.role === 'agency_admin' ? 'Ajans yöneticisi' : 'Müşteri') + '</span></div>' +
        (DEMO ? '' : '<button class="btn btn-ghost btn-sm" id="set-password" type="button">Şifre belirle</button>') +
        '<button class="btn btn-secondary btn-sm" id="logout" type="button">Çıkış</button></div>';
    document.getElementById('logout').addEventListener('click', signOut);
    if (!DEMO) document.getElementById('set-password').addEventListener('click', function () { passwordDialog(false); });

    if (DEMO) {
      var n = document.createElement('div');
      n.className = 'notice warn';
      n.innerHTML = '<div><b>Demo modu.</b> Panel henüz bir sunucuya bağlı değil; gördüğünüz tüm veriler örnektir ve işlemler yalnızca bu sekmede kalır. ' +
        'Canlıya almak için <code>ads-takip/assets/config.js</code> dosyasını doldurun.</div>';
      var wrap = document.querySelector('.wrap');
      wrap.insertBefore(n, wrap.firstChild);
    }
  }

  /** Şifre sıfırlama bağlantısıyla gelen kullanıcıya yeni şifre belirletir */
  function passwordDialog(fromLink) {
    var d = document.createElement('dialog');
    d.className = 'modal'; d.style.width = 'min(440px,calc(100vw - 32px))';
    d.innerHTML = '<form novalidate><div class="modal-head"><div><h2>Yeni şifre belirleyin</h2>' +
      '<p>' + (fromLink === false ? 'Panele girişte kullanacağınız şifreyi yazın.' : 'Şifre sıfırlama bağlantısıyla giriş yaptınız. Bundan sonra kullanacağınız şifreyi yazın.') + '</p></div></div>' +
      '<div class="modal-body"><label class="field"><span>Yeni şifre</span>' +
      '<input class="input" type="password" autocomplete="new-password" placeholder="En az 8 karakter"></label>' +
      '<p class="form-error" role="alert" hidden></p></div>' +
      '<div class="modal-foot"><button class="btn btn-secondary" type="button">Vazgeç</button>' +
      '<button class="btn btn-primary" type="submit">Şifreyi kaydet</button></div></form>';
    document.body.appendChild(d);
    var input = d.querySelector('input'), err = d.querySelector('.form-error'), save = d.querySelector('[type=submit]');
    d.querySelector('[type=button]').addEventListener('click', function () { d.close(); });
    d.addEventListener('close', function () { d.remove(); });
    d.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault(); err.hidden = true;
      if (input.value.length < 8) { err.textContent = 'Şifre en az 8 karakter olmalı.'; err.hidden = false; return; }
      save.disabled = true;
      sb.auth.updateUser({ password: input.value }).then(function (r) {
        save.disabled = false;
        if (r.error) { err.textContent = r.error.message; err.hidden = false; return; }
        recovery = false; d.close(); toast('Şifreniz güncellendi.', 'ok');
      });
    });
    d.showModal();
  }

  /** Korumalı sayfalar için: oturumu doğrular, üst çubuğu çizer */
  function boot(page) {
    return session().then(function (p) {
      if (!p) { location.replace('index.html'); return new Promise(function () {}); }
      header(page);
      document.body.hidden = false;
      if (recovery && !DEMO) passwordDialog();
      return { profile: p, isAgency: p.role === 'agency_admin' };
    });
  }

  window.WPF = {
    DEMO: DEMO, cfg: cfg,
    get store() { return DEMO ? window.WPF_DEMO : live; },
    esc: esc, num: num, money: money, dateTime: dateTime, ago: ago, reason: reason,
    toast: toast, copy: copy, busy: busy,
    signIn: signIn, sendLink: sendLink, signOut: signOut, apiBase: API, session: session, boot: boot
  };
})();
