/* Ads Takip Paneli — DEMO veri kaynağı.
   config.js doldurulmadığında kullanılır; tüm veriler uydurmadır ve yalnızca bu sekmede tutulur.
   IP adresleri belgelendirme için ayrılmış aralıklardandır (203.0.113.x, 198.51.100.x, 192.0.2.x). */
(function () {
  'use strict';
  var KEY = 'wpf_demo_state_v1';
  var state;

  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  function iso(minAgo) { return new Date(Date.now() - minAgo * 60000).toISOString(); }
  function defaults(id) {
    return { account_id: id, auto_block_enabled: true, block_threshold: 70, freq_action: 'block', freq_window_minutes: 10,
      freq_max_clicks: 3, vpn_action: 'flag', bot_action: 'block', bounce_action: 'flag', bounce_max_seconds: 2,
      bounce_repeat_count: 2, block_scope: 'campaign', block_duration_days: 0, max_ips_per_campaign: 500,
      ipv6_block_prefix64: true, ip_whitelist: [], ip_masking: false, log_retention_days: 90, log_non_ad_visits: false };
  }

  function build() {
    var users = [
      { id: 'u-admin', email: 'ajans@webportalfaaliyetleri.com', full_name: 'Ajans Yöneticisi', company: 'Web Portal Faaliyetleri', role: 'agency_admin' },
      { id: 'u-1', email: 'info@yildizcilingir.example', full_name: 'Murat Yıldız', company: 'Yıldız Çilingir', role: 'client' },
      { id: 'u-2', email: 'iletisim@atlascekici.example', full_name: 'Serkan Atlas', company: 'Atlas Oto Çekici', role: 'client' },
      { id: 'u-3', email: 'randevu@egedis.example', full_name: 'Dr. Elif Ege', company: 'Ege Diş Kliniği', role: 'client' }
    ];
    var accounts = [
      { id: 'a-1', user_id: 'u-1', name: 'Yıldız Çilingir', website: 'yildizcilingir.example', customer_id: '412-555-0187', login_customer_id: '900-555-0100', site_key: '7f3a91c2d04e5b6a8c1d2e3f', protection_enabled: true, api_status: 'connected', api_status_detail: '3 etkin kampanya', oauth_email: 'ajans@webportalfaaliyetleri.com', avg_cpc: 38.5, currency: 'TRY', last_hit_at: iso(2),
        campaigns: [{ id: '2101', name: 'Arama – Acil Çilingir' }, { id: '2102', name: 'Arama – Oto Çilingir' }, { id: '2103', name: 'Arama – Kasa Çilingir' }] },
      { id: 'a-2', user_id: 'u-2', name: 'Atlas Oto Çekici', website: 'atlascekici.example', customer_id: '508-555-0142', login_customer_id: '900-555-0100', site_key: '2b8e4d7a10c9f3e5a6b7c8d9', protection_enabled: true, api_status: 'connected', api_status_detail: '2 etkin kampanya', oauth_email: 'ajans@webportalfaaliyetleri.com', avg_cpc: 52, currency: 'TRY', last_hit_at: iso(9),
        campaigns: [{ id: '3301', name: 'Arama – Çekici 7/24' }, { id: '3302', name: 'Arama – Yol Yardım' }] },
      { id: 'a-3', user_id: 'u-3', name: 'Ege Diş Kliniği', website: 'egedis.example', customer_id: '733-555-0119', login_customer_id: null, site_key: 'c5d6e7f8091a2b3c4d5e6f70', protection_enabled: true, api_status: 'pending', api_status_detail: 'Google hesabı henüz bağlanmadı', oauth_email: null, avg_cpc: 0, currency: 'TRY', last_hit_at: null,
        campaigns: [] }
    ];
    var uas = [
      ['Mobil', 'Chrome', 'Android', 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'],
      ['Mobil', 'Safari', 'iOS', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1'],
      ['Masaüstü', 'Chrome', 'Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'],
      ['Masaüstü', 'Edge', 'Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0'],
      ['Mobil', 'Samsung Internet', 'Android', 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36']
    ];
    var r = rng(20261203), clicks = [], id = 1000;
    function add(acc, minAgo, ip, o) {
      o = o || {};
      var ua = o.ua || uas[Math.floor(r() * uas.length)];
      var camp = acc.campaigns.length ? acc.campaigns[Math.floor(r() * acc.campaigns.length)] : null;
      if (o.camp) camp = acc.campaigns[o.camp - 1];
      clicks.push({ id: id++, account_id: acc.id, created_at: iso(minAgo), ip: ip, ip_hash: 'h-' + acc.id + '-' + ip, ip_masked: false,
        gclid: o.nog ? null : 'Cj0KCQiA' + Math.floor(r() * 1e9).toString(36), gclid_status: o.gs || 'new',
        campaign_id: camp && camp.id, campaign_name: camp && camp.name, device: ua[0], browser: ua[1], os: ua[2], user_agent: ua[3],
        country: o.country || 'TR', as_org: o.org || 'Turk Telekom', dwell_ms: o.dwell === undefined ? Math.round(8000 + r() * 90000) : o.dwell,
        is_bounce: o.dwell !== undefined && o.dwell <= 2000, click_count: o.n || 1, risk_score: o.score || 0, risk_reasons: o.why || [], status: o.status || 'clean' });
    }
    var a1 = accounts[0], a2 = accounts[1];
    // Temiz trafik
    for (var i = 0; i < 46; i++) {
      var acc = r() < 0.6 ? a1 : a2;
      add(acc, Math.round(3 + r() * 4200), (r() < 0.5 ? '203.0.113.' : '198.51.100.') + Math.floor(2 + r() * 250));
    }
    // 1) Rakip tıklaması: aynı IP'den 7 dakikada 5 tıklama → otomatik engel
    [41, 39, 37, 36, 34].forEach(function (m, k) {
      add(a1, m, '192.0.2.47', { n: k + 1, camp: 1, ua: uas[2], dwell: 1500 + k * 300,
        score: k >= 3 ? 100 : 0, why: k >= 3 ? ['freq:' + (k + 1) + '/10dk'] : [], status: 'blocked' });
    });
    // 2) Headless bot → anında engel
    add(a2, 18, '198.51.100.201', { ua: ['Masaüstü', 'Chrome', 'Linux', 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/126.0 Safari/537.36'], org: 'DigitalOcean', country: 'NL', dwell: 300, score: 100, why: ['bot:ua_bot', 'vpn_datacenter'], status: 'blocked', camp: 1 });
    // 3) VPN'den tek tıklama → şüpheli
    add(a1, 12, '203.0.113.9', { org: 'M247 Europe', country: 'RO', score: 40, why: ['vpn_datacenter'], status: 'suspicious', camp: 2 });
    add(a2, 95, '203.0.113.77', { org: 'OVH SAS', country: 'FR', score: 40, why: ['vpn_datacenter'], status: 'suspicious' });
    // 4) Hemen çıkma tekrarı → şüpheli
    add(a2, 64, '192.0.2.130', { dwell: 900, n: 1, camp: 2 });
    add(a2, 58, '192.0.2.130', { dwell: 1200, n: 2, score: 40, why: ['bounce:2x'], status: 'suspicious', camp: 2 });
    // 5) Aynı gclid ile yenileme
    add(a1, 5, '203.0.113.150', { gs: 'duplicate', score: 10, why: ['gclid_duplicate'], n: 1 });
    // 6) Google'a gönderimi bekleyen engel
    add(a1, 1, '198.51.100.88', { ua: uas[2], n: 4, score: 100, why: ['freq:4/10dk'], status: 'blocked', camp: 3, dwell: null });

    clicks.sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; });
    var blocked = [
      { id: 'b-1', account_id: 'a-1', ip: '192.0.2.47', ip_hash: 'h-a-1-192.0.2.47', campaign_id: '2101', campaign_name: 'Arama – Acil Çilingir', source: 'auto', reason: 'freq:4/10dk', status: 'active', error: null, blocked_at: iso(36), last_seen_at: iso(34) },
      { id: 'b-2', account_id: 'a-2', ip: '198.51.100.201', ip_hash: 'h-a-2-198.51.100.201', campaign_id: '3301', campaign_name: 'Arama – Çekici 7/24', source: 'auto', reason: 'bot:ua_bot', status: 'active', error: null, blocked_at: iso(18), last_seen_at: iso(18) },
      { id: 'b-3', account_id: 'a-1', ip: '198.51.100.88', ip_hash: 'h-a-1-198.51.100.88', campaign_id: '2103', campaign_name: 'Arama – Kasa Çilingir', source: 'auto', reason: 'freq:4/10dk', status: 'pending', error: null, blocked_at: iso(1), last_seen_at: iso(1) }
    ];
    var rules = {}; accounts.forEach(function (a) { rules[a.id] = defaults(a.id); });
    return { users: users, accounts: accounts, clicks: clicks, blocked: blocked, rules: rules, seq: 5000 };
  }

  function load() {
    if (state) return state;
    try { state = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
    if (!state) { state = build(); save(); }
    return state;
  }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function wait(v) { return new Promise(function (res) { setTimeout(function () { res(JSON.parse(JSON.stringify(v === undefined ? null : v))); }, 160); }); }
  function fail(msg) { return new Promise(function (_, rej) { setTimeout(function () { rej(new Error(msg)); }, 160); }); }
  var LIVE = ['pending', 'active', 'failed'];
  var CID = /^\d{3}-\d{3}-\d{4}$/;

  function newAccount(s, userId, a) {
    if (!a.name) throw new Error('Hesap adı gerekli');
    if (!CID.test(a.customer_id || '')) throw new Error('Müşteri Kimliği XXX-XXX-XXXX biçiminde olmalı');
    if (s.accounts.some(function (x) { return x.customer_id === a.customer_id; })) throw new Error('Bu Google Ads Müşteri Kimliği zaten kayıtlı');
    var id = 'a-' + (s.seq++);
    var acc = { id: id, user_id: userId, name: a.name, website: a.website || null, customer_id: a.customer_id, login_customer_id: a.login_customer_id || null,
      site_key: (Math.random().toString(16) + '000000000000000000000000').slice(2, 26), protection_enabled: true, api_status: 'pending',
      api_status_detail: 'Google hesabı henüz bağlanmadı', oauth_email: null, avg_cpc: Number(a.avg_cpc) || 0, currency: 'TRY', last_hit_at: null, campaigns: [] };
    s.accounts.push(acc); s.rules[id] = defaults(id);
    return acc;
  }

  window.WPF_DEMO = {
    profile: function () { return load().users[0]; },
    reset: function () { sessionStorage.removeItem(KEY); state = null; },
    accounts: function () { return wait(load().accounts); },
    users: function () { return wait(load().users); },
    stats: function (accountId, from) {
      var s = load();
      var c = s.clicks.filter(function (x) { return x.created_at >= from && (!accountId || x.account_id === accountId); });
      var b = {}; s.blocked.forEach(function (x) { if (LIVE.indexOf(x.status) >= 0 && (!accountId || x.account_id === accountId)) b[x.account_id + x.ip_hash] = 1; });
      var cpc = {}; s.accounts.forEach(function (a) { cpc[a.id] = Number(a.avg_cpc) || 0; });
      return wait({
        total_clicks: c.filter(function (x) { return x.gclid_status !== 'duplicate'; }).length,
        suspicious_clicks: c.filter(function (x) { return x.status !== 'clean'; }).length,
        blocked_ips: Object.keys(b).length,
        saved_budget: c.reduce(function (sum, x) { return sum + (b[x.account_id + x.ip_hash] && x.status !== 'clean' && x.gclid_status === 'new' ? cpc[x.account_id] : 0); }, 0)
      });
    },
    compare: function () { return wait(null); },
    clicks: function (o) {
      var q = (o.q || '').trim();
      var rows = load().clicks.filter(function (x) {
        return (!o.accountId || x.account_id === o.accountId) && (!o.status || x.status === o.status) &&
               (!q || x.ip.indexOf(q) >= 0) && (!o.before || x.created_at < o.before);
      });
      return wait(rows.slice(0, o.limit || 50));
    },
    blocked: function (accountId) {
      return wait(load().blocked.filter(function (x) { return LIVE.indexOf(x.status) >= 0 && (!accountId || x.account_id === accountId); }));
    },
    rules: function (id) { return wait(load().rules[id]); },
    saveRules: function (id, patch) { var s = load(); Object.assign(s.rules[id], patch); save(); return wait(s.rules[id]); },
    createCustomer: function (b) {
      var s = load();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email || '')) return fail('Geçerli bir e-posta girin');
      if (b.password && b.password.length < 8) return fail('Şifre en az 8 karakter olmalı');
      if (s.users.some(function (u) { return u.email === b.email; })) return fail('Bu e-posta zaten kayıtlı');
      try {
        var u = { id: 'u-' + (s.seq++), email: b.email, full_name: b.full_name, company: b.company, role: 'client' };
        var a = newAccount(s, u.id, b.account); s.users.push(u); save();
        return wait({ user: u, account: a });
      } catch (e) { return fail(e.message); }
    },
    createAccount: function (b) { var s = load(); try { var a = newAccount(s, b.user_id, b); save(); return wait(a); } catch (e) { return fail(e.message); } },
    updateAccount: function (id, patch) {
      var s = load(), a = s.accounts.find(function (x) { return x.id === id; });
      if (patch.customer_id && !CID.test(patch.customer_id)) return fail('Müşteri Kimliği XXX-XXX-XXXX biçiminde olmalı');
      Object.assign(a, patch); save(); return wait({ ok: true });
    },
    deleteAccount: function (id) {
      var s = load();
      s.accounts = s.accounts.filter(function (x) { return x.id !== id; });
      s.clicks = s.clicks.filter(function (x) { return x.account_id !== id; });
      s.blocked = s.blocked.filter(function (x) { return x.account_id !== id; });
      save(); return wait({ ok: true });
    },
    connectGoogle: function (id) { // demoda OAuth yerine bağlantıyı taklit eder
      var s = load(), a = s.accounts.find(function (x) { return x.id === id; });
      a.api_status = 'connected'; a.oauth_email = 'ajans@webportalfaaliyetleri.com';
      a.campaigns = [{ id: String(s.seq++), name: 'Arama – Genel' }, { id: String(s.seq++), name: 'Arama – Marka' }];
      a.api_status_detail = '2 etkin kampanya'; if (!a.avg_cpc) a.avg_cpc = 24.75;
      s.blocked.forEach(function (b) { if (b.account_id === id && b.status === 'pending') b.status = 'active'; });
      save(); return wait({ demo: true });
    },
    scriptKey: function () { return wait('DEMO-BETIK-ANAHTARI'); },
    testAccount: function (id) {
      var s = load(), a = s.accounts.find(function (x) { return x.id === id; });
      if (a.api_status === 'connected') { s.blocked.forEach(function (b) { if (b.account_id === id && b.status === 'pending') b.status = 'active'; }); save(); }
      return wait({ api_status: a.api_status, api_status_detail: a.api_status_detail, campaigns: a.campaigns });
    },
    disconnect: function (id) {
      var s = load(), a = s.accounts.find(function (x) { return x.id === id; });
      a.api_status = 'pending'; a.oauth_email = null; a.api_status_detail = 'Bağlantı kaldırıldı'; save(); return wait({ ok: true });
    },
    block: function (b) {
      var s = load(), a = s.accounts.find(function (x) { return x.id === b.account_id; });
      var click = b.click_id ? s.clicks.find(function (x) { return x.id === b.click_id; }) : null;
      var ip = click ? click.ip : b.ip, hash = 'h-' + a.id + '-' + ip;
      if (!/^[0-9a-f.:]{3,}$/i.test(ip || '')) return fail('Geçerli bir IP adresi girin');
      if (s.rules[a.id].ip_whitelist.indexOf(ip) >= 0) return fail('Bu IP beyaz listede; önce Kurallar sayfasından çıkarın.');
      if (!s.blocked.some(function (x) { return x.ip_hash === hash && LIVE.indexOf(x.status) >= 0; })) {
        var camp = (click && a.campaigns.find(function (c) { return c.id === click.campaign_id; })) || a.campaigns[0] || { id: '*', name: null };
        s.blocked.unshift({ id: 'b-' + (s.seq++), account_id: a.id, ip: ip, ip_hash: hash, campaign_id: camp.id, campaign_name: camp.name, source: 'manual',
          reason: 'Elle engellendi', status: a.api_status === 'connected' ? 'active' : 'pending', error: null, blocked_at: iso(0), last_seen_at: iso(0) });
      }
      s.clicks.forEach(function (x) { if (x.ip_hash === hash) x.status = 'blocked'; });
      save(); return wait({ ip: ip, active: a.api_status === 'connected' ? 1 : 0, pending: a.api_status === 'connected' ? 0 : 1, failed: 0 });
    },
    unblock: function (b) {
      var s = load(), n = 0;
      s.blocked.forEach(function (x) { if (x.account_id === b.account_id && x.ip_hash === b.ip_hash && LIVE.indexOf(x.status) >= 0) { x.status = 'removed'; n++; } });
      s.clicks.forEach(function (x) { if (x.ip_hash === b.ip_hash && x.status === 'blocked') x.status = x.risk_score >= 40 ? 'suspicious' : 'clean'; });
      save(); return wait({ removed: n });
    },
    // Canlı akış taklidi: arada bir yeni temiz tıklama düşer
    subscribe: function (cb) {
      return setInterval(function () {
        var s = load(), a = s.accounts[Math.random() < 0.6 ? 0 : 1];
        if (!a || !a.campaigns.length || !a.protection_enabled) return;
        var c = a.campaigns[Math.floor(Math.random() * a.campaigns.length)], ip = '203.0.113.' + Math.floor(2 + Math.random() * 250);
        s.clicks.unshift({ id: s.seq++, account_id: a.id, created_at: iso(0), ip: ip, ip_hash: 'h-' + a.id + '-' + ip, ip_masked: false,
          gclid: 'Cj0KCQiA' + Math.random().toString(36).slice(2, 9), gclid_status: 'new', campaign_id: c.id, campaign_name: c.name,
          device: 'Mobil', browser: 'Chrome', os: 'Android', user_agent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36',
          country: 'TR', as_org: 'Turkcell', dwell_ms: null, is_bounce: null, click_count: 1, risk_score: 0, risk_reasons: [], status: 'clean' });
        a.last_hit_at = iso(0); save(); cb();
      }, 14000);
    }
  };
})();
