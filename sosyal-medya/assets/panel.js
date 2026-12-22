/* Sosyal Medya Paneli — Genel Bakış: özet kartları, günlük grafik, hesap tablosu, en iyi içerikler */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = SM.esc, num = SM.num, compact = SM.compact;
  var state = { days: 30, accountId: '', metric: 'reach', accounts: [], metrics: [], media: [] };
  var METRIC_LABEL = { reach: 'Erişim', views: 'Görüntülenme', engagement: 'Etkileşim', followers: 'Takipçi' };

  function seg(id, attr, key, cast) {
    $(id).addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      [].forEach.call($(id).children, function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      state[key] = cast ? cast(b.getAttribute(attr)) : b.getAttribute(attr);
      key === 'metric' ? drawChart() : load();
    });
  }

  function fromDate() { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (state.days - 1)); return d; }

  function load() {
    var from = fromDate();
    return Promise.all([
      SM.store.metrics(SM.ymd(from), state.accountId || null),
      SM.store.media(from.toISOString(), state.accountId || null)
    ]).then(function (r) { state.metrics = r[0]; state.media = r[1]; render(); })
      .catch(function (e) { SM.toast(e.message, 'error'); });
  }

  function sumOf(rows, key) {
    var has = false, t = 0;
    rows.forEach(function (r) { if (r[key] !== null && r[key] !== undefined) { has = true; t += r[key]; } });
    return has ? t : null;
  }
  /** Hesabın dönem içindeki ilk ve son takipçi kaydı */
  function followerRange(rows) {
    var withF = rows.filter(function (r) { return r.followers !== null && r.followers !== undefined; });
    return withF.length ? { first: withF[0].followers, last: withF[withF.length - 1].followers, count: withF.length } : null;
  }

  function render() {
    var shown = state.accounts.filter(function (a) { return !state.accountId || a.id === state.accountId; });
    var byAcc = {};
    state.metrics.forEach(function (r) { (byAcc[r.account_id] = byAcc[r.account_id] || []).push(r); });

    // ---- özet kartları
    var followers = sumOf(shown, 'followers'), delta = 0, hasDelta = false;
    shown.forEach(function (a) { var fr = followerRange(byAcc[a.id] || []); if (fr && fr.count > 1) { delta += fr.last - fr.first; hasDelta = true; } });
    $('s-followers').textContent = compact(followers);
    $('s-followers-sub').innerHTML = hasDelta
      ? '<span class="delta ' + (delta >= 0 ? 'up' : 'down') + '">' + (delta >= 0 ? '+' : '') + num(delta) + '</span> bu dönemde'
      : 'Değişim, veri biriktikçe görünür';
    $('s-reach').textContent = compact(sumOf(state.metrics, 'reach'));
    $('s-views').textContent = compact(sumOf(state.metrics, 'views'));
    var eng = sumOf(state.metrics, 'engagement'), reach = sumOf(state.metrics, 'reach');
    $('s-eng').textContent = compact(eng);
    $('s-eng-sub').textContent = eng !== null && reach ? 'Erişimin %' + (eng / reach * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + '\u2019i' : 'Beğeni, yorum, paylaşım, kaydetme';

    drawChart();

    // ---- hesap tablosu
    var mediaCount = {};
    state.media.forEach(function (m) { mediaCount[m.account_id] = (mediaCount[m.account_id] || 0) + 1; });
    $('accounts').innerHTML = shown.map(function (a) {
      var rows = byAcc[a.id] || [];
      return '<tr><td><div class="acc-cell">' + SM.avatar(a) + '<div><b>' + esc(a.name) + '</b><small>' + SM.platformTag(a.platform, true) + (a.username ? ' · @' + esc(a.username) : '') + '</small></div></div></td>' +
        '<td class="num">' + num(a.followers) + '</td>' +
        '<td class="num">' + num(sumOf(rows, 'reach')) + '</td>' +
        '<td class="num">' + num(sumOf(rows, 'views')) + '</td>' +
        '<td class="num">' + num(sumOf(rows, 'engagement')) + '</td>' +
        '<td class="num">' + num(mediaCount[a.id] || 0) + '</td>' +
        '<td>' + (a.status === 'connected' ? esc(SM.ago(a.synced_at)) : '<span class="badge bad">' + (a.status === 'expired' ? 'Yeniden bağlanmalı' : 'Hata') + '</span>') + '</td></tr>';
    }).join('');

    // ---- en iyi içerikler
    var accById = {}; state.accounts.forEach(function (a) { accById[a.id] = a; });
    var score = function (m) { return (m.likes || 0) + (m.comments || 0) + (m.shares || 0) + (m.saves || 0); };
    var top = state.media.slice().sort(function (a, b) { return score(b) - score(a); }).slice(0, 8);
    $('media').innerHTML = top.length ? top.map(function (m) {
      var a = accById[m.account_id] || {};
      var stat = function (label, v) { return v === null || v === undefined ? '' : '<span><b>' + compact(v) + '</b> ' + label + '</span>'; };
      return '<a class="media-card" href="' + esc(m.permalink || '#') + '" target="_blank" rel="noopener">' +
        '<div class="media-thumb">' + (m.thumb_url ? '<img src="' + esc(m.thumb_url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode(\'Önizleme yok\'))">' : 'Önizleme yok') + SM.platformTag(a.platform) + '</div>' +
        '<div class="media-info"><p>' + esc(m.caption || '(metinsiz)') + '</p>' +
        '<div class="media-stats">' + stat('beğeni', m.likes) + stat('yorum', m.comments) + stat('paylaşım', m.shares) + stat('kaydetme', m.saves) + stat('erişim', m.reach) + '</div>' +
        '<small style="color:var(--muted);font-size:12px">' + esc(SM.dateTime(m.published_at)) + '</small></div></a>';
    }).join('') : '<div class="empty" style="grid-column:1/-1"><b>Bu dönemde paylaşım yok</b>Seçili dönemde yayınlanmış içerik bulunamadı.</div>';
  }

  function drawChart() {
    var key = state.metric, from = fromDate(), points = [], byDay = {};
    state.metrics.forEach(function (r) {
      if (r[key] === null || r[key] === undefined) return;
      byDay[r.day] = (byDay[r.day] || 0) + r[key];
    });
    // Takipçi: birden çok hesap seçiliyken bir günde hepsinin kaydı yoksa toplam yanıltır; o günü boş bırak
    if (key === 'followers' && !state.accountId) {
      var per = {}, seen = {}, n = 0;
      state.metrics.forEach(function (r) {
        if (r.followers === null || r.followers === undefined) return;
        per[r.day] = (per[r.day] || 0) + 1;
        if (!seen[r.account_id]) { seen[r.account_id] = 1; n++; }
      });
      Object.keys(byDay).forEach(function (d) { if (per[d] < n) delete byDay[d]; });
    }
    for (var i = 0; i < state.days; i++) {
      var d = new Date(from); d.setDate(from.getDate() + i);
      var k = SM.ymd(d);
      points.push({ day: k, value: byDay[k] === undefined ? null : byDay[k] });
    }
    $('chart-sub').textContent = METRIC_LABEL[key] + ' — son ' + state.days + ' gün';
    SM.lineChart($('chart'), points, {
      label: METRIC_LABEL[key] + ' grafiği', fromZero: key !== 'followers',
      empty: key === 'followers' ? 'Takipçi sayısı her gün bir kez kaydedilir; grafik günler geçtikçe oluşur.' : undefined
    });
  }

  SM.boot('panel').then(function () {
    return SM.store.accounts();
  }).then(function (accounts) {
    state.accounts = accounts;
    if (!accounts.length) { $('no-accounts').hidden = false; return; }
    $('content').hidden = false;
    $('f-account').innerHTML = '<option value="">Tüm hesaplar</option>' + accounts.map(function (a) {
      return '<option value="' + a.id + '">' + esc(a.name) + ' — ' + esc((SM.PLATFORMS[a.platform] || {}).name || a.platform) + '</option>';
    }).join('');
    $('f-account').addEventListener('change', function () { state.accountId = this.value; load(); });
    seg('f-period', 'data-days', 'days', Number);
    seg('f-metric', 'data-metric', 'metric');
    return load();
  }).catch(function (e) { document.body.hidden = false; SM.toast(e.message, 'error'); });
})();
