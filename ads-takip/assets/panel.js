/* Ads Takip Paneli — Kontrol Paneli (panel.html) */
(function () {
  'use strict';
  var W = window.WPF, esc = W.esc, $ = function (id) { return document.getElementById(id); };
  var PAGE = 50;
  var isAgency = false;
  var S = { accounts: [], users: [], clicks: [], blocked: [], accountId: '', period: '7d', status: '', q: '', hasMore: false, seen: null };

  W.boot('panel').then(function (ctx) {
    isAgency = ctx.isAgency;
    document.querySelectorAll('[data-agency]').forEach(function (el) { el.hidden = !isAgency; });
    oauthReturn();
    bind();
    return refresh(true);
  }).then(function () {
    W.store.subscribe(function () { refresh(false); });
  }).catch(function (e) { W.toast(e.message, 'error'); });

  // ------------------------------------------------------------ veri
  function periodStart() {
    var d = new Date();
    if (S.period === 'today') { d.setHours(0, 0, 0, 0); return d.toISOString(); }
    return new Date(Date.now() - (S.period === '30d' ? 30 : 7) * 86400000).toISOString();
  }
  function accountById(id) { return S.accounts.find(function (a) { return a.id === id; }); }
  function userById(id) { return S.users.find(function (u) { return u.id === id; }); }

  /** Tüm bölümleri yeniler. full=false iken tıklama listesi yalnızca ilk sayfayı tazeler. */
  function refresh(full) {
    var st = W.store, lim = full ? PAGE : Math.max(PAGE, S.clicks.length);
    return Promise.all([
      st.accounts(), st.users(), st.blocked(S.accountId), st.stats(S.accountId, periodStart()),
      st.clicks({ accountId: S.accountId, status: S.status, q: S.q, limit: lim }),
      st.compare(S.accountId, periodStart()).catch(function () { return null; })
    ]).then(function (r) {
      S.accounts = r[0]; S.users = r[1]; S.blocked = r[2];
      var fresh = null;
      if (S.seen) { fresh = {}; r[4].forEach(function (c) { if (!S.seen[c.id]) fresh[c.id] = 1; }); }
      S.clicks = r[4];
      S.hasMore = r[4].length >= lim;
      S.seen = {}; S.clicks.forEach(function (c) { S.seen[c.id] = 1; });
      renderFilter(); renderStats(r[3]); renderCompare(r[5]); renderAccounts(); renderClicks(fresh); renderBlocked();
    }).catch(function (e) { W.toast('Veriler yüklenemedi: ' + e.message, 'error'); });
  }

  // ------------------------------------------------------------ çizim
  function renderFilter() {
    var sel = $('f-account'), sig = S.accounts.map(function (a) { return a.id + a.name; }).join('|');
    if (sel.getAttribute('data-sig') === sig) return;
    sel.setAttribute('data-sig', sig);
    sel.innerHTML = '<option value="">Tüm hesaplar</option>' + S.accounts.map(function (a) {
      return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>';
    }).join('');
    sel.value = accountById(S.accountId) ? S.accountId : '';
    sel.hidden = S.accounts.length < 2;
  }

  function renderStats(st) {
    st = st || {};
    var total = Number(st.total_clicks) || 0, susp = Number(st.suspicious_clicks) || 0;
    $('s-total').textContent = W.num(total);
    $('s-susp').textContent = W.num(susp);
    var rule = Number(st.rule_clicks) || 0;
    $('s-susp-rate').textContent = total ? 'Kural tespiti: ' + W.num(rule) + ' · Elle engellenen: ' + W.num(Math.max(0, susp - rule)) : 'Henüz kayıt yok';
    $('s-blocked').textContent = W.num(st.blocked_ips);
    var cur = (accountById(S.accountId) || S.accounts[0] || {}).currency;
    $('s-saved').textContent = W.money(st.saved_budget, cur);
  }

  // Google Ads tıklama türleri: hangileri siteyi hiç açmaz?
  var CLICK_TYPE = {
    URL_CLICKS: 'Reklam başlığı', SITELINKS: 'Site bağlantısı', CALLS: 'Reklamdan telefon araması', CALL_TRACKING: 'Reklamdan telefon araması',
    MOBILE_CALL_TRACKING: 'Reklamdan telefon araması', CLICK_TO_CALL: 'Reklamdan telefon araması', GET_DIRECTIONS: 'Yol tarifi', LOCATION_EXPANSION: 'Konum', LOCATION_FORMAT_CALL: 'Konumdan arama',
    LOCATION_FORMAT_DIRECTIONS: 'Yol tarifi', PRICE_EXTENSION: 'Fiyat öğesi', PROMOTION_EXTENSION: 'Promosyon öğesi', CLICK_ON_ENGAGEMENT_AD: 'Etkileşim'
  };
  var OFFSITE = /CALL|DIRECTION|LOCATION/;
  function typeName(t) { return CLICK_TYPE[t] || t || 'Bilinmiyor'; }

  /** Google'ın saydığı tıklamalar ile siteye ulaşanları karşılaştırır */
  function renderCompare(d) {
    var box = $('compare');
    box.hidden = W.DEMO;
    if (W.DEMO) return;
    var body = $('compare-body');
    if (!d || !d.updated_at) {
      body.innerHTML = '<div class="empty"><b>Google Ads tıklama raporu henüz gelmedi</b>' +
        (isAgency ? 'Google Ads\'teki betiği <a href="kurallar.html#google-ads" style="color:var(--brand);font-weight:700">güncel sürümüyle</a> değiştirin; ilk çalışmada son 14 gün yüklenir.' : 'Rapor hazır olduğunda burada görünecek.') + '</div>';
      return;
    }
    var gap = Math.max(0, d.clicks - d.reached);
    function tbl(head, rows, key, name) {
      return '<div class="table-wrap"><table class="grid"><thead><tr><th>' + head + '</th><th class="num">Google</th><th class="num">Siteye ulaşan</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) { return '<tr><td>' + esc(name(r[key])) + '</td><td class="num">' + W.num(r.clicks) + '</td><td class="num">' + W.num(r.reached) + '</td></tr>'; }).join('')
          : '<tr><td colspan="3" class="cell-sub">Ayrıntı henüz yok</td></tr>') + '</tbody></table></div>';
    }
    body.innerHTML =
      '<div class="compare-nums"><div><strong>' + W.num(d.clicks) + '</strong><span>Google Ads\'in saydığı</span></div>' +
      '<div><strong>' + W.num(d.reached) + '</strong><span>Siteye ulaşan</span></div>' +
      '<div><strong>' + W.num(gap) + '</strong><span>Siteye ulaşmayan</span></div>' +
      '<div><strong>' + W.num(d.invalid) + '</strong><span>Google\'ın geçersiz saydığı (ücretsiz)</span></div></div>' +
      '<div class="two-col compare-tables">' + tbl('Kullanıcının şehri', d.cities, 'city', String) + tbl('Tıklama türü', d.types, 'click_type', typeName) + '</div>' +
      (d.missing.length ? '<details class="compare-missing"><summary>Ziyaretle eşleşmeyen tıklamalar (' + d.missing.length + (d.missing.length === 60 ? '+' : '') + ')</summary><div class="table-wrap"><table class="grid"><thead><tr><th>Gün</th><th>Müşteri</th><th>Şehir</th><th>Anahtar kelime</th><th>Neden</th></tr></thead><tbody>' +
        d.missing.map(function (m) {
          return '<tr><td class="nowrap">' + esc(String(m.day).split('-').reverse().join('.')) + '</td><td>' + esc((accountById(m.account_id) || {}).name || '—') + '</td><td>' + esc(m.city || '—') + '</td><td>' + esc(m.keyword || '—') + '</td><td>' +
            (OFFSITE.test(m.click_type) ? esc(typeName(m.click_type)) + ': site açılmaz' : esc(typeName(m.click_type)) + ': sayfa yüklenmeden çıkıldı ya da kod engellendi') + '</td></tr>';
        }).join('') + '</tbody></table></div></details>' : '') +
      '<p class="hint" style="padding:0 24px 20px">Son rapor ' + esc(W.ago(d.updated_at)) + '. Google\'ın ayrıntılı raporu birkaç saat gecikebilir. Siteye ulaşmayan tıklamanın IP adresi bilinemez, bu yüzden IP ile engellenemez.' + (Number(d.ios_unmatched) ? ' Bazı iPhone tıklamaları (' + W.num(d.ios_unmatched) + ' ziyaret) Google raporuyla tek tek eşleştirilemez; siteye ulaşmış olsalar da eşleşmeyenler listesinde görünebilir.' : '') + '</p>';
  }

  function apiBadge(a) {
    var map = { connected: ['ok', 'Bağlı'], pending: ['warn', 'Bağlantı bekliyor'], error: ['bad', 'Bağlantı hatası'] };
    var b = map[a.api_status] || map.pending;
    if (a.script_synced_at) { // Google Ads betiğiyle bağlı: saatlik eşitleme durmuşsa uyar
      var stale = Date.now() - new Date(a.script_synced_at).getTime() > 3 * 3600000;
      return '<span class="badge ' + (stale ? 'warn' : 'ok') + '">' + (stale ? 'Betik çalışmıyor' : 'Bağlı (betik)') + '</span>' +
        '<div class="cell-sub">Son eşitleme ' + esc(W.ago(a.script_synced_at)) + ' · ' + (a.campaigns || []).length + ' kampanya</div>';
    }
    return '<span class="badge ' + b[0] + '" title="' + esc(a.api_status_detail || '') + '">' + b[1] + '</span>' +
      '<div class="cell-sub ellipsis" title="' + esc(a.api_status_detail || '') + '">' + esc(a.api_status === 'connected' ? (a.oauth_email || a.api_status_detail || '') : (a.api_status_detail || '')) + '</div>';
  }

  function renderAccounts() {
    var body = $('accounts');
    if (!S.accounts.length) {
      body.innerHTML = '<tr><td colspan="7"><div class="empty"><b>Henüz bağlı hesap yok</b>' +
        (isAgency ? '“Yeni müşteri hesabı” ile ilk müşterinizi ekleyin.' : 'Hesabınız ajans tarafından tanımlandığında burada görünecek.') + '</div></td></tr>';
      return;
    }
    // Hesap başına: en dolu kampanyadaki IP sayısı (500 sınırına göre)
    var usage = {};
    S.blocked.forEach(function (b) {
      var u = usage[b.account_id] || (usage[b.account_id] = { ips: {}, camps: {} });
      u.ips[b.ip] = 1;
      if (b.status === 'active') u.camps[b.campaign_id] = (u.camps[b.campaign_id] || 0) + 1;
    });
    body.innerHTML = S.accounts.map(function (a) {
      var owner = userById(a.user_id) || {};
      var u = usage[a.id] || { ips: {}, camps: {} };
      var ipCount = Object.keys(u.ips).length;
      var fullest = Object.keys(u.camps).reduce(function (m, k) { return Math.max(m, u.camps[k]); }, 0);
      var id = esc(a.id);
      var actions = '';
      if (isAgency) {
        actions =
          (a.script_synced_at ? ''
            : a.api_status === 'connected'
            ? '<button class="btn btn-secondary btn-sm" data-act="test" data-id="' + id + '" title="Bağlantıyı sına ve kampanya listesini yenile">Sına</button>'
            : '<a class="btn btn-primary btn-sm" href="kurallar.html?account=' + id + '#google-ads">Google Ads\'e bağla</a>') +
          '<button class="btn btn-ghost btn-sm" data-act="edit" data-id="' + id + '">Düzenle</button>' +
          '<button class="btn btn-ghost btn-sm" data-act="delete" data-id="' + id + '" style="color:var(--bad)">Sil</button>';
      }
      return '<tr>' +
        '<td><div class="cell-main">' + esc(a.name) + '</div><div class="cell-sub">' + esc(owner.email || a.website || '') + '</div></td>' +
        '<td class="mono nowrap">' + esc(a.customer_id) + (a.login_customer_id ? '<div class="cell-sub">MCC ' + esc(a.login_customer_id) + '</div>' : '') + '</td>' +
        '<td>' + apiBadge(a) + '</td>' +
        '<td>' + (a.last_hit_at ? '<span class="badge ok">Çalışıyor</span><div class="cell-sub">Son tıklama ' + esc(W.ago(a.last_hit_at)) + '</div>'
                                : '<span class="badge warn">Veri gelmedi</span>') +
          '<div class="cell-sub"><a class="btn-ghost" style="font-weight:700;color:var(--brand)" href="kurallar.html?account=' + id + '#takip-kodu">Kodu al →</a></div></td>' +
        '<td><div class="cell-main">' + W.num(ipCount) + ' <span class="cell-sub">adres</span></div>' +
          '<div class="meter' + (fullest >= 400 ? ' hot' : '') + '" title="En dolu kampanya: ' + fullest + ' / 500"><i style="width:' + Math.min(100, fullest / 5) + '%"></i></div>' +
          '<div class="cell-sub">En dolu kampanya ' + fullest + ' / 500</div></td>' +
        '<td><label class="switch" title="Kapalıyken bu hesap için tıklama kaydı ve engelleme yapılmaz"><input type="checkbox" data-act="toggle" data-id="' + id + '"' +
          (a.protection_enabled ? ' checked' : '') + (isAgency ? '' : ' disabled') + ' aria-label="' + esc(a.name) + ' koruması"><i></i></label></td>' +
        '<td class="actions">' + actions + '</td></tr>';
    }).join('');
  }

  /** IP başına Google Ads durumu: { key: 'active' | 'pending' | 'failed', error } */
  function blockIndex() {
    var idx = {};
    S.blocked.forEach(function (b) {
      var k = b.account_id + '|' + b.ip_hash, cur = idx[k];
      var rank = { failed: 3, pending: 2, active: 1 };
      if (!cur || rank[b.status] > rank[cur.status]) idx[k] = { status: b.status, error: b.error };
    });
    return idx;
  }
  var GOOGLE_STATE = {
    active: ['ok', 'Google Ads\'te hariç tutuldu'],
    pending: ['warn', 'Google Ads\'e gönderiliyor'],
    failed: ['bad', 'Google Ads hatası']
  };

  function renderClicks(fresh) {
    var body = $('clicks'), idx = blockIndex();
    if (!S.clicks.length) {
      body.innerHTML = '<tr><td colspan="8"><div class="empty"><b>Kayıt bulunamadı</b>' +
        (S.status || S.q ? 'Filtreyi değiştirmeyi deneyin.' : 'Takip kodu müşteri sitesine eklendiğinde reklam tıklamaları burada görünür.') + '</div></td></tr>';
    } else {
      body.innerHTML = S.clicks.map(function (c) {
        var a = accountById(c.account_id) || {};
        var blk = idx[c.account_id + '|' + c.ip_hash];
        var status = blk ? 'blocked' : c.status;
        var badge = { clean: ['ok', 'Temiz'], suspicious: ['warn', 'Şüpheli'], blocked: ['bad', 'Engellendi'] }[status];
        var why = (c.risk_reasons || []).map(W.reason).join(' · ');
        var sub = blk ? GOOGLE_STATE[blk.status][1] + (why ? ' · ' + why : '') : why;
        var g = { 'new': ['ok', 'Var'], duplicate: ['warn', 'Tekrar'], none: ['plain', 'Yok'] }[c.gclid_status] || ['plain', '—'];
        var gTitle = c.gclid_status === 'duplicate' ? 'Bu gclid daha önce kaydedildi (sayfa yenileme ya da kopyalanmış bağlantı); yeni tıklama sayılmaz.' : (c.gclid || 'Reklam tıklama kimliği yok');
        var action = blk
          ? '<button class="btn btn-secondary btn-sm" data-act="unblock" data-account="' + esc(c.account_id) + '" data-hash="' + esc(c.ip_hash) + '">Engeli kaldır</button>'
          : '<button class="btn btn-danger btn-sm" data-act="block" data-account="' + esc(c.account_id) + '" data-click="' + esc(c.id) + '">Engelle</button>';
        var dwell = c.dwell_ms === null || c.dwell_ms === undefined ? '' : ' · ' + (c.dwell_ms < 1000 ? '<1' : Math.round(c.dwell_ms / 1000)) + ' sn kaldı';
        return '<tr' + (fresh && fresh[c.id] ? ' class="is-new"' : '') + '>' +
          '<td class="nowrap">' + esc(W.dateTime(c.created_at)) + '</td>' +
          '<td><div class="cell-main ellipsis">' + esc(a.name || '—') + '</div><div class="cell-sub ellipsis" title="' + esc(c.campaign_name || c.campaign_id || '') + '">' +
            esc(c.campaign_name || (c.campaign_id ? 'Kampanya ' + c.campaign_id : 'Kampanya bilinmiyor')) + '</div></td>' +
          '<td><div class="cell-main mono">' + esc(c.ip) + '</div><div class="cell-sub ellipsis" title="' + esc(c.as_org || '') + '">' +
            esc([c.google_city || c.country, c.as_org].filter(Boolean).join(' · ')) + '</div></td>' +
          '<td title="' + esc(c.user_agent || '') + '"><div class="cell-main">' + esc(c.device || '—') + '</div><div class="cell-sub">' +
            esc([c.browser, c.os].filter(Boolean).join(' · ')) + '</div></td>' +
          '<td><span class="badge ' + g[0] + '" title="' + esc(gTitle) + '">' + g[1] + '</span></td>' +
          '<td class="num"><span class="count-pill' + (c.click_count > 3 ? ' hot' : '') + '" title="Kural penceresinde bu IP\'den gelen tıklama sayısı">' + W.num(c.click_count) + '</span></td>' +
          '<td><span class="badge ' + badge[0] + '"' + (blk && blk.error ? ' title="' + esc(blk.error) + '"' : '') + '>' + badge[1] +
            (c.risk_score ? ' · ' + esc(c.risk_score) : '') + '</span><div class="cell-sub">' + esc(sub) + dwell + '</div></td>' +
          '<td class="actions">' + action + '</td></tr>';
      }).join('');
    }
    $('clicks-count').textContent = S.clicks.length ? S.clicks.length + ' kayıt gösteriliyor' : '';
    $('more').hidden = !S.hasMore;
  }

  function renderBlocked() {
    var body = $('blocked');
    // Aynı IP birden çok kampanyada olabilir: IP başına tek satır
    var groups = {}, order = [];
    S.blocked.forEach(function (b) {
      var k = b.account_id + '|' + b.ip_hash;
      if (!groups[k]) { groups[k] = { first: b, camps: [], states: {} }; order.push(k); }
      groups[k].camps.push(b.campaign_name || (b.campaign_id === '*' ? 'Tüm kampanyalar' : 'Kampanya ' + b.campaign_id));
      groups[k].states[b.status] = (groups[k].states[b.status] || 0) + 1;
      if (b.error) groups[k].error = b.error;
    });
    if (!order.length) {
      body.innerHTML = '<tr><td colspan="7"><div class="empty"><b>Engellenen IP yok</b>Kural eşiğini aşan adresler burada listelenir.</div></td></tr>';
      return;
    }
    body.innerHTML = order.slice(0, 200).map(function (k) {
      var g = groups[k], b = g.first, a = accountById(b.account_id) || {};
      var state = g.states.failed ? 'failed' : g.states.pending ? 'pending' : 'active';
      var gs = GOOGLE_STATE[state];
      var why = String(b.reason || '').split(', ').map(W.reason).join(' · ');
      return '<tr>' +
        '<td class="mono cell-main">' + esc(b.ip) + '</td>' +
        '<td>' + esc(a.name || '—') + '</td>' +
        '<td><div class="ellipsis" title="' + esc(g.camps.join(', ')) + '">' + esc(g.camps[0]) + (g.camps.length > 1 ? ' <span class="cell-sub">+' + (g.camps.length - 1) + ' kampanya</span>' : '') + '</div></td>' +
        '<td><span class="badge plain ' + (b.source === 'manual' ? 'info' : '') + '">' + (b.source === 'manual' ? 'Elle' : 'Otomatik') + '</span><div class="cell-sub">' + esc(why) + '</div></td>' +
        '<td class="nowrap">' + esc(W.dateTime(b.blocked_at)) + (b.expires_at ? '<div class="cell-sub">Bitiş ' + esc(W.dateTime(b.expires_at)) + '</div>' : '') + '</td>' +
        '<td><span class="badge ' + gs[0] + '"' + (g.error ? ' title="' + esc(g.error) + '"' : '') + '>' + gs[1] + '</span>' +
          (state === 'failed' && g.error ? '<div class="cell-sub ellipsis" title="' + esc(g.error) + '">' + esc(g.error) + '</div>' : '') +
          (state === 'pending' ? '<div class="cell-sub">' + (a.api_status !== 'connected' ? 'Hesap Google Ads\'e bağlanınca gönderilecek' : a.script_synced_at ? 'Bir sonraki saatlik eşitlemede eklenecek' : '') + '</div>' : '') + '</td>' +
        '<td class="actions"><button class="btn btn-secondary btn-sm" data-act="unblock" data-account="' + esc(b.account_id) + '" data-hash="' + esc(b.ip_hash) + '">Engeli kaldır</button></td></tr>';
    }).join('') + (order.length > 200 ? '<tr><td colspan="7" class="cell-sub" style="text-align:center">İlk 200 adres gösteriliyor (toplam ' + order.length + ').</td></tr>' : '');
  }

  // ------------------------------------------------------------ olaylar
  function seg(id, attr, onChange) {
    $(id).addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $(id).querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      onChange(b.getAttribute(attr));
    });
  }

  function bind() {
    $('f-account').addEventListener('change', function () { S.accountId = this.value; S.seen = null; refresh(true); });
    seg('f-period', 'data-period', function (v) { S.period = v; refresh(false); });
    seg('f-status', 'data-status', function (v) { S.status = v; S.seen = null; refresh(true); });
    var t; $('f-ip').addEventListener('input', function () {
      var v = this.value.trim(); clearTimeout(t);
      t = setTimeout(function () { S.q = v; S.seen = null; refresh(true); }, 350);
    });
    $('more').addEventListener('click', function () {
      var btn = this, last = S.clicks[S.clicks.length - 1];
      W.busy(btn, function () {
        return W.store.clicks({ accountId: S.accountId, status: S.status, q: S.q, limit: PAGE, before: last.created_at }).then(function (rows) {
          rows.forEach(function (c) { S.seen[c.id] = 1; });
          S.clicks = S.clicks.concat(rows); S.hasMore = rows.length === PAGE; renderClicks(null);
        });
      });
    });

    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]'); if (!el || el.tagName === 'INPUT') return;
      var act = el.getAttribute('data-act'), id = el.getAttribute('data-id'), a = accountById(id);
      if (act === 'block') {
        W.busy(el, function () {
          return W.store.block({ account_id: el.getAttribute('data-account'), click_id: Number(el.getAttribute('data-click')) }).then(blockResult).then(function () { return refresh(false); });
        });
      } else if (act === 'unblock') {
        W.busy(el, function () {
          return W.store.unblock({ account_id: el.getAttribute('data-account'), ip_hash: el.getAttribute('data-hash') }).then(function () {
            W.toast('Engel kaldırıldı.', 'ok'); return refresh(false);
          });
        });
      } else if (act === 'connect') {
        W.busy(el, function () {
          return W.store.connectGoogle(id).then(function (d) {
            if (d && d.demo) { W.toast('Demo: Google bağlantısı taklit edildi.', 'ok'); return refresh(false); }
          });
        });
      } else if (act === 'test') {
        W.busy(el, function () {
          return W.store.testAccount(id).then(function (d) {
            W.toast(d.api_status === 'connected' ? 'Bağlantı çalışıyor — ' + (d.campaigns || []).length + ' etkin kampanya.' : 'Bağlantı kurulamadı: ' + (d.api_status_detail || ''), d.api_status === 'connected' ? 'ok' : 'error');
            return refresh(false);
          });
        });
      } else if (act === 'edit') {
        openAccountModal(a);
      } else if (act === 'delete') {
        if (!window.confirm('“' + a.name + '” hesabı, tıklama kayıtları ve engel listesiyle birlikte panelden silinecek.\n\nGoogle Ads\'te daha önce hariç tutulan IP\'ler yerinde kalır. Devam edilsin mi?')) return;
        W.busy(el, function () { return W.store.deleteAccount(id).then(function () { W.toast('Hesap silindi.', 'ok'); return refresh(true); }); });
      }
    });

    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el.getAttribute && el.getAttribute('data-act') === 'toggle') {
        var on = el.checked;
        W.store.updateAccount(el.getAttribute('data-id'), { protection_enabled: on }).then(function () {
          W.toast(on ? 'Koruma açıldı.' : 'Koruma kapatıldı.', 'ok'); return refresh(false);
        }).catch(function (err) { el.checked = !on; W.toast(err.message, 'error'); });
      }
    });

    // Müşteri Kimliği alanları: 1234567890 → 123-456-7890
    document.querySelectorAll('[data-cid]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var d = this.value.replace(/\D/g, '').slice(0, 10);
        this.value = d.replace(/^(\d{3})(\d{0,3})(\d{0,4}).*/, function (_, a, b, c) { return a + (b ? '-' + b : '') + (c ? '-' + c : ''); });
      });
    });
    document.querySelectorAll('dialog [data-close]').forEach(function (b) {
      b.addEventListener('click', function () { b.closest('dialog').close(); });
    });

    $('add-account').addEventListener('click', function () { openAccountModal(null); });
    seg('am-mode', 'data-mode', setOwnerMode);
    $('account-form').addEventListener('submit', submitAccount);
    $('add-ip').addEventListener('click', openIpModal);
    $('ip-form').addEventListener('submit', submitIp);
  }

  function blockResult(r) {
    if (r.failed) W.toast('IP kaydedildi ancak Google Ads reddetti: ' + (r.error || 'bilinmeyen hata') + ' Sistem yeniden deneyecek.', 'error');
    else if (r.pending && !r.active) W.toast(r.ip + ' engel listesine alındı; bir sonraki eşitlemede Google Ads\'e eklenecek.', 'ok');
    else W.toast(r.ip + ' Google Ads\'te hariç tutuldu.', 'ok');
  }

  function oauthReturn() {
    var p = new URLSearchParams(location.search), o = p.get('oauth');
    if (!o) return;
    if (o === 'ok') W.toast('Google Ads hesabı bağlandı.', 'ok');
    else W.toast('Google bağlantısı kurulamadı: ' + (p.get('msg') || 'bilinmeyen hata'), 'error');
    history.replaceState(null, '', location.pathname);
  }

  // ------------------------------------------------------------ hesap penceresi
  var editing = null, ownerMode = 'new';
  function setOwnerMode(mode) {
    ownerMode = mode;
    $('am-new').hidden = mode !== 'new';
    $('am-existing').hidden = mode !== 'existing';
  }
  function openAccountModal(account) {
    var f = $('account-form');
    f.reset(); editing = account; $('am-error').hidden = true;
    $('am-owner').hidden = !!account;
    $('am-title').textContent = account ? 'Hesabı düzenle' : 'Yeni müşteri hesabı';
    $('am-sub').textContent = account ? 'Google Ads hesap bilgilerini güncelleyin.' : 'Müşteriye panel girişi açın ve Google Ads hesabını tanımlayın.';
    $('am-submit').textContent = account ? 'Kaydet' : 'Hesabı oluştur';
    var clients = S.users.filter(function (u) { return u.role === 'client'; });
    f.user_id.innerHTML = clients.map(function (u) { return '<option value="' + esc(u.id) + '">' + esc((u.company || u.full_name || '') + ' — ' + u.email) + '</option>'; }).join('');
    $('am-mode').querySelector('[data-mode=existing]').disabled = !clients.length;
    $('am-mode').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === 'new' ? 'true' : 'false'); });
    setOwnerMode('new');
    if (account) {
      f.name.value = account.name || ''; f.website.value = account.website || '';
      f.customer_id.value = account.customer_id || ''; f.login_customer_id.value = account.login_customer_id || '';
      f.avg_cpc.value = Number(account.avg_cpc) ? account.avg_cpc : '';
    }
    $('account-modal').showModal();
  }
  function submitAccount(e) {
    e.preventDefault();
    var f = e.target, err = $('am-error'), CID = /^\d{3}-\d{3}-\d{4}$/;
    var acc = { name: f.name.value.trim(), website: f.website.value.trim().replace(/^https?:\/\//, '').replace(/\/$/, ''),
      customer_id: f.customer_id.value.trim(), login_customer_id: f.login_customer_id.value.trim(), avg_cpc: f.avg_cpc.value };
    function fail(msg) { err.textContent = msg; err.hidden = false; }
    err.hidden = true;
    if (!acc.name) return fail('Hesap adını girin.');
    if (!CID.test(acc.customer_id)) return fail('Müşteri Kimliği XXX-XXX-XXXX biçiminde 10 haneli olmalı.');
    if (acc.login_customer_id && !CID.test(acc.login_customer_id)) return fail('Yönetici (MCC) Kimliği XXX-XXX-XXXX biçiminde olmalı.');
    var job;
    if (editing) job = W.store.updateAccount(editing.id, acc);
    else if (ownerMode === 'existing') job = W.store.createAccount(Object.assign({ user_id: f.user_id.value }, acc));
    else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) return fail('Müşterinin giriş e-postasını girin.');
      if (f.password.value && f.password.value.length < 8) return fail('Şifre en az 8 karakter olmalı (ya da boş bırakın).');
      job = W.store.createCustomer({ email: f.email.value.trim(), password: f.password.value, full_name: f.full_name.value.trim(), company: f.company.value.trim(), account: acc });
    }
    var btn = $('am-submit'); btn.disabled = true;
    job.then(function () {
      $('account-modal').close();
      W.toast(editing ? 'Hesap güncellendi.' : 'Hesap oluşturuldu. Şimdi “Google ile bağla” adımını tamamlayın.', 'ok');
      return refresh(false);
    }).catch(function (e2) { fail(e2.message); }).then(function () { btn.disabled = false; });
  }

  // ------------------------------------------------------------ elle IP penceresi
  function openIpModal() {
    var f = $('ip-form'); f.reset(); $('im-error').hidden = true;
    f.account_id.innerHTML = S.accounts.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>'; }).join('');
    if (S.accountId) f.account_id.value = S.accountId;
    if (!S.accounts.length) return W.toast('Önce bir hesap ekleyin.', 'error');
    $('ip-modal').showModal();
  }
  function submitIp(e) {
    e.preventDefault();
    var f = e.target, err = $('im-error'), ip = f.ip.value.trim();
    err.hidden = true;
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && !/^[0-9a-f:]+:[0-9a-f:]*$/i.test(ip)) { err.textContent = 'Geçerli bir IPv4 veya IPv6 adresi girin.'; err.hidden = false; return; }
    var btn = $('im-submit'); btn.disabled = true;
    W.store.block({ account_id: f.account_id.value, ip: ip }).then(function (r) {
      $('ip-modal').close(); blockResult(r); return refresh(false);
    }).catch(function (e2) { err.textContent = e2.message; err.hidden = false; }).then(function () { btn.disabled = false; });
  }
})();
