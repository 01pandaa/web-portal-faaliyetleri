/* Sosyal Medya Paneli — ortak katman: oturum, veri erişimi, biçimlendirme, üst çubuk, grafik.
   Giriş ve Supabase ayarları Ads Takip paneliyle ortaktır (/ads-takip/assets/config.js).
   Okuma RLS ile doğrudan; bağlantı, eşitleme ve yayınlama "sosyal-medya" Edge Function üzerinden. */
(function () {
  'use strict';
  var cfg = window.WPF_CONFIG || {};
  var API = String(cfg.SM_API_BASE || String(cfg.SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/sosyal-medya').replace(/\/+$/, '');
  var BUCKET = 'sosyal-medya';
  var sb = null, profile = null;
  var recovery = /type=recovery/.test(location.hash + location.search);

  var PLATFORMS = {
    instagram: { name: 'Instagram', code: 'IG', color: '#C13584' },
    facebook:  { name: 'Facebook',  code: 'FB', color: '#1877F2' },
    youtube:   { name: 'YouTube',   code: 'YT', color: '#DC2626' },
    tiktok:    { name: 'TikTok',    code: 'TT', color: '#0F172A' },
    linkedin:  { name: 'LinkedIn',  code: 'IN', color: '#0A66C2' }
  };

  // ------------------------------------------------------------ yardımcılar
  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var nf = new Intl.NumberFormat('tr-TR');
  function num(n) { return n === null || n === undefined ? '—' : nf.format(Number(n) || 0); }
  /** 12.345 → 12,3 B ; 1.250.000 → 1,3 Mn */
  function compact(n) {
    if (n === null || n === undefined) return '—';
    n = Number(n) || 0;
    var a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' Mn';
    if (a >= 1e4) return (n / 1e3).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' B';
    return nf.format(n);
  }
  function dateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
           d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }
  function ago(iso) {
    if (!iso) return 'henüz yok';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'az önce';
    if (s < 3600) return Math.floor(s / 60) + ' dk önce';
    if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
    return Math.floor(s / 86400) + ' gün önce';
  }
  /** Yerel tarihin YYYY-AA-GG biçimi */
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function toast(msg, type) {
    var box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    var t = document.createElement('div');
    t.className = 'toast' + (type ? ' ' + type : '');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, type === 'error' ? 8000 : 3800);
  }
  function copy(text, btn) {
    function done() {
      if (!btn) return;
      var old = btn.textContent; btn.textContent = 'Kopyalandı ✓';
      setTimeout(function () { btn.textContent = old; }, 1600);
    }
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, function () { toast('Kopyalanamadı; metni elle seçin.', 'error'); });
    toast('Kopyalanamadı; metni elle seçin.', 'error');
  }
  /** Bir işlemi düğmeyi kilitleyerek çalıştırır; hatayı bildirim olarak gösterir */
  function busy(btn, fn) {
    if (btn) btn.disabled = true;
    return Promise.resolve().then(fn).catch(function (e) { toast(e.message || 'İşlem başarısız', 'error'); })
      .then(function (v) { if (btn) btn.disabled = false; return v; });
  }
  function platformTag(platform, withName) {
    var p = PLATFORMS[platform] || { name: platform, code: '?', color: '#64748B' };
    return '<span class="pf" style="--pf:' + p.color + '" title="' + esc(p.name) + '">' + p.code + '</span>' + (withName ? ' ' + esc(p.name) : '');
  }
  function avatar(acc) {
    var p = PLATFORMS[acc.platform] || { color: '#64748B' };
    var inner = acc.avatar_url
      ? '<img src="' + esc(acc.avatar_url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">'
      : '';
    return '<span class="avatar" style="--pf:' + p.color + '">' + esc((acc.name || '?').charAt(0).toUpperCase()) + inner + '</span>';
  }

  // ------------------------------------------------------------ Supabase
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Supabase kütüphanesi yüklenemedi')); };
      document.head.appendChild(s);
    });
  }
  function client() {
    if (sb) return Promise.resolve(sb);
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return Promise.reject(new Error('Sunucu bağlantısı ayarlanmamış'));
    return (window.supabase ? Promise.resolve() : loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2')).then(function () {
      sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
      sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY') recovery = true; });
      return sb;
    });
  }
  function q(promise) {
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
    }, function (e) { throw new Error(e.message === 'Failed to fetch' ? 'Sunucuya ulaşılamadı' : e.message); });
  }

  var POST_COLS = 'id,user_id,caption,media,scheduled_at,status,created_at,updated_at,' +
                  'targets:sm_post_targets(id,account_id,format,status,error,permalink,published_at)';

  var store = {
    accounts: function () { return q(sb.from('sm_accounts').select('*').order('connected_at')); },
    metrics: function (fromDay, accountId) {
      var x = sb.from('sm_metrics_daily').select('*').gte('day', fromDay).order('day').limit(5000);
      if (accountId) x = x.eq('account_id', accountId);
      return q(x);
    },
    media: function (fromIso, accountId) {
      var x = sb.from('sm_media').select('*').gte('published_at', fromIso).order('published_at', { ascending: false }).limit(300);
      if (accountId) x = x.eq('account_id', accountId);
      return q(x);
    },
    /** Verilen aralıkta planlı/yayınlanmış gönderiler */
    posts: function (fromIso, toIso) {
      return q(sb.from('sm_posts').select(POST_COLS).gte('scheduled_at', fromIso).lt('scheduled_at', toIso).order('scheduled_at').limit(500));
    },
    drafts: function () {
      return q(sb.from('sm_posts').select(POST_COLS).eq('status', 'draft').order('updated_at', { ascending: false }).limit(50));
    },
    /** Gönderiyi ve hedef hesaplarını kaydeder. targets: [{account_id, format}] */
    savePost: function (post, targets) {
      var row = { caption: post.caption, media: post.media, scheduled_at: post.scheduled_at, status: post.status };
      var saved = post.id
        ? q(sb.from('sm_posts').update(row).eq('id', post.id).select('id').single())
        : q(sb.from('sm_posts').insert(row).select('id').single());
      return saved.then(function (p) {
        // Yayınlanmamış hedefleri yenile (yayınlanmış olanlara dokunulmaz)
        return q(sb.from('sm_post_targets').delete().eq('post_id', p.id).in('status', ['pending', 'failed'])).then(function () {
          if (!targets.length) return p;
          return q(sb.from('sm_post_targets').upsert(targets.map(function (t) {
            return { post_id: p.id, account_id: t.account_id, format: t.format || 'post', status: 'pending' };
          }), { onConflict: 'post_id,account_id', ignoreDuplicates: true })).then(function () { return p; });
        });
      });
    },
    deletePost: function (post) {
      var paths = (post.media || []).map(function (m) { return m.path; }).filter(Boolean);
      return q(sb.from('sm_posts').delete().eq('id', post.id)).then(function () {
        if (paths.length) return sb.storage.from(BUCKET).remove(paths).catch(function () {});
      });
    },
    publishNow: function (id) { return api('POST', '/api/posts/' + id + '/publish'); },
    /** Dosyayı depoya yükler; herkese açık adresini döndürür */
    upload: function (blob, name, type) {
      var ext = type === 'image/jpeg' ? 'jpg' : (String(name).split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      var path = profile.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return sb.storage.from(BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000' }).then(function (r) {
        if (r.error) throw new Error(/exceeded|too large|size/i.test(r.error.message) ? 'Dosya çok büyük (en çok 50 MB).' : r.error.message);
        return { path: path, url: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
      });
    },
    removeFile: function (path) { return sb.storage.from(BUCKET).remove([path]).catch(function () {}); },
    config: function () { return api('GET', '/api/config'); },
    /** platform: 'meta' | 'google' | 'tiktok' — uygulama kimliği ve gizli anahtarını kaydeder */
    saveConfig: function (platform, b) { return api('POST', '/api/config/' + platform, b); },
    /** platform: 'meta' | 'youtube' | 'tiktok' — platformun giriş sayfasına yönlendirir */
    connect: function (platform) { return api('POST', '/api/connect/' + platform).then(function (d) { location.href = d.url; return d; }); },
    syncAccount: function (id) { return api('POST', '/api/accounts/' + id + '/sync'); },
    removeAccount: function (id) { return api('DELETE', '/api/accounts/' + id); }
  };

  // ------------------------------------------------------------ oturum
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
  function signIn(email, password) {
    return client().then(function () { return sb.auth.signInWithPassword({ email: email, password: password }); })
      .then(function (r) {
        if (r.error) throw new Error(/invalid login credentials/i.test(r.error.message) ? 'E-posta veya şifre hatalı' : r.error.message);
        return loadProfile(r.data.user);
      });
  }
  /** Şifresiz giriş. Bağlantı, izinli adres olan /ads-takip/ altındaki ara sayfaya döner; o da bu panele yönlendirir. */
  function sendLink(email, donus) {
    return client().then(function () {
      return sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + (donus || '/ads-takip/sosyal.html') } });
    }).then(function (r) {
      if (!r.error) return;
      if (/signups? not allowed|not found|otp_disabled/i.test(r.error.message + ' ' + (r.error.code || ''))) throw new Error('Bu e-posta ile kayıtlı bir panel hesabı bulunamadı.');
      if (/rate|seconds|too many/i.test(r.error.message)) throw new Error('Çok sık denediniz; birkaç dakika sonra yeniden deneyin.');
      throw new Error(r.error.message);
    });
  }
  function signOut() {
    client().then(function () { return sb.auth.signOut(); }).then(function () { location.href = 'index.html'; });
  }
  function session() {
    return client().then(function () { return sb.auth.getSession(); }).then(function (r) {
      if (!r.data.session) return null;
      return loadProfile(r.data.session.user).catch(function (e) {
        try { sessionStorage.setItem('wpf_login_error', e.message); } catch (x) {}
        return null;
      });
    });
  }

  // ------------------------------------------------------------ sayfa iskeleti
  function header(page) {
    var el = document.getElementById('app-header');
    if (!el) return;
    var links = [['panel.html', 'Genel Bakış', 'panel'], ['takvim.html', 'Gönderi Takvimi', 'takvim'], ['hesaplar.html', 'Hesaplar', 'hesaplar']];
    el.innerHTML =
      '<a class="logo" href="panel.html" aria-label="Sosyal Medya Paneli">' +
        '<img src="/assets/webportal-logo.png" alt="" width="44" height="44">' +
        '<span class="brand-wordmark">WEB PORTAL<span>SOSYAL MEDYA PANELİ</span></span></a>' +
      '<nav class="app-nav" aria-label="Panel">' + links.map(function (l) {
        return '<a href="' + l[0] + '"' + (l[2] === page ? ' aria-current="page"' : '') + '>' + l[1] + '</a>';
      }).join('') + '</nav>' +
      '<div class="user-box"><div class="user-chip"><b>' + esc(profile.full_name || profile.email) + '</b>' +
        '<span>' + (profile.role === 'agency_admin' ? 'Ajans yöneticisi' : 'Müşteri') + '</span></div>' +
        '<a class="btn btn-ghost btn-sm" href="/ads-takip/panel.html">Ads Takip</a>' +
        '<button class="btn btn-secondary btn-sm" id="logout" type="button">Çıkış</button></div>';
    document.getElementById('logout').addEventListener('click', signOut);
  }
  /** Korumalı sayfalar için: oturumu doğrular, üst çubuğu çizer */
  function boot(page) {
    return session().then(function (p) {
      if (!p) { location.replace('index.html'); return new Promise(function () {}); }
      header(page);
      document.body.hidden = false;
      return { profile: p, isAgency: p.role === 'agency_admin' };
    });
  }

  // ------------------------------------------------------------ çizgi grafik (bağımlılıksız SVG)
  /** points: [{day:'YYYY-AA-GG', value:number|null}] — boş günler çizgide boşluk olarak kalır */
  function lineChart(el, points, opts) {
    opts = opts || {};
    var W = 960, H = 300, L = 56, R = 16, T = 16, B = 34;
    var vals = points.map(function (p) { return p.value; }).filter(function (v) { return v !== null && v !== undefined; });
    if (!vals.length) {
      el.innerHTML = '<div class="empty"><b>Bu dönem için veri yok</b>' + esc(opts.empty || 'Ölçümler hesap bağlandıktan sonra saat başı güncellenir.') + '</div>';
      return;
    }
    var max = Math.max.apply(null, vals), min = opts.fromZero === false ? Math.min.apply(null, vals) : 0;
    if (max === min) { max = min + 1; }
    var pad = (max - min) * 0.08; max += pad; if (opts.fromZero === false) min = Math.max(0, min - pad);
    var n = points.length;
    var x = function (i) { return L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); };
    var y = function (v) { return T + (H - T - B) * (1 - (v - min) / (max - min)); };

    var grid = '', ticks = 4;
    for (var g = 0; g <= ticks; g++) {
      var gv = min + (max - min) * g / ticks, gy = y(gv);
      grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" class="ch-grid"/>' +
              '<text x="' + (L - 10) + '" y="' + (gy + 4) + '" text-anchor="end" class="ch-axis">' + esc(compact(Math.round(gv))) + '</text>';
    }
    var labels = '', step = Math.max(1, Math.ceil(n / 8));
    for (var i = 0; i < n; i += step) {
      var d = new Date(points[i].day + 'T00:00:00');
      labels += '<text x="' + x(i) + '" y="' + (H - 10) + '" text-anchor="middle" class="ch-axis">' +
                esc(d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })) + '</text>';
    }
    var path = '', area = '', open = false, segStart = 0, dots = '';
    points.forEach(function (p, i) {
      if (p.value === null || p.value === undefined) { if (open) { area += 'L' + x(i - 1) + ' ' + y(min) + 'L' + x(segStart) + ' ' + y(min) + 'Z'; open = false; } return; }
      if (!open) { path += 'M' + x(i) + ' ' + y(p.value); area += 'M' + x(i) + ' ' + y(p.value); open = true; segStart = i; }
      else { path += 'L' + x(i) + ' ' + y(p.value); area += 'L' + x(i) + ' ' + y(p.value); }
      if (n <= 31) dots += '<circle cx="' + x(i) + '" cy="' + y(p.value) + '" r="3" class="ch-dot"/>';
    });
    if (open) area += 'L' + x(n - 1) + ' ' + y(min) + 'L' + x(segStart) + ' ' + y(min) + 'Z';

    el.innerHTML = '<div class="chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.label || 'Grafik') + '">' +
      grid + labels + '<path d="' + area + '" class="ch-area"/><path d="' + path + '" class="ch-line"/>' + dots +
      '<line class="ch-cursor" y1="' + T + '" y2="' + (H - B) + '" hidden/></svg><div class="ch-tip" hidden></div></div>';

    var svg = el.querySelector('svg'), tip = el.querySelector('.ch-tip'), cursor = el.querySelector('.ch-cursor');
    function move(ev) {
      var rect = svg.getBoundingClientRect();
      var px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - rect.left) / rect.width * W;
      var i = Math.max(0, Math.min(n - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, n - 1)))));
      var p = points[i], d = new Date(p.day + 'T00:00:00');
      cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i)); cursor.removeAttribute('hidden');
      tip.hidden = false;
      tip.innerHTML = '<b>' + (p.value === null || p.value === undefined ? 'veri yok' : esc(num(p.value))) + '</b>' +
        esc(d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'short' }));
      tip.style.left = Math.max(8, Math.min(rect.width - 150, x(i) / W * rect.width - 70)) + 'px';
    }
    function leave() { tip.hidden = true; cursor.setAttribute('hidden', ''); }
    svg.addEventListener('mousemove', move); svg.addEventListener('touchmove', move, { passive: true });
    svg.addEventListener('mouseleave', leave); svg.addEventListener('touchend', leave);
  }

  window.SM = {
    cfg: cfg, PLATFORMS: PLATFORMS, store: store,
    esc: esc, num: num, compact: compact, dateTime: dateTime, ago: ago, ymd: ymd,
    toast: toast, copy: copy, busy: busy, platformTag: platformTag, avatar: avatar, lineChart: lineChart,
    signIn: signIn, sendLink: sendLink, signOut: signOut, session: session, boot: boot,
    /** Geçerli oturumun erişim belirteci (Lead Outreach paneli kendi işlevini çağırırken kullanır) */
    token: function () { return client().then(function () { return sb.auth.getSession(); }).then(function (r) { return r.data.session ? r.data.session.access_token : null; }); },
    get profile() { return profile; }
  };
})();
