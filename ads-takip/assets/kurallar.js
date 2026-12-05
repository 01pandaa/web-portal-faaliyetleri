/* Ads Takip Paneli — Kurallar ve Takip Kodu (kurallar.html) */
(function () {
  'use strict';
  var W = window.WPF, esc = W.esc, $ = function (id) { return document.getElementById(id); };
  var form = $('rules-form');
  var accounts = [], account = null, saved = null, isAgency = false;

  var NUM = ['freq_window_minutes', 'freq_max_clicks', 'bounce_repeat_count', 'bounce_max_seconds', 'block_threshold', 'max_ips_per_campaign'];
  var SEL = ['freq_action', 'vpn_action', 'bot_action', 'bounce_action', 'block_scope'];
  var SEL_NUM = ['block_duration_days', 'log_retention_days'];
  var BOOL = ['auto_block_enabled', 'ipv6_block_prefix64', 'ip_masking', 'log_non_ad_visits'];
  var LIMITS = { freq_window_minutes: [1, 1440], freq_max_clicks: [1, 100], bounce_repeat_count: [1, 50], bounce_max_seconds: [0, 30], block_threshold: [40, 100], max_ips_per_campaign: [10, 500] };

  ['freq_action', 'vpn_action', 'bot_action', 'bounce_action'].forEach(function (n) {
    form[n].innerHTML = '<option value="off">Kapalı</option><option value="flag">Şüpheli işaretle</option><option value="block">Engelle</option>';
  });

  W.boot('kurallar').then(function (ctx) {
    isAgency = ctx.isAgency;
    return W.store.accounts();
  }).then(function (list) {
    accounts = list;
    if (!accounts.length) { $('no-account').hidden = false; $('account').closest('label').hidden = true; return; }
    $('account').innerHTML = accounts.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.name + ' — ' + a.customer_id) + '</option>'; }).join('');
    var want = new URLSearchParams(location.search).get('account');
    if (accounts.some(function (a) { return a.id === want; })) $('account').value = want;
    bind();
    if (isAgency) {
      $('google-ads').hidden = false;
      W.store.scriptKey().then(function (key) {
        $('ads-script').textContent = key ? window.WPF_ADS_SCRIPT(W.apiBase || 'https://API-ADRESINIZ', key)
          : 'Betik anahtarı bulunamadı. Veritabanı kurulum dosyasını (kurulum.sql) yeniden çalıştırın.';
      }).catch(function (e) { $('ads-script').textContent = 'Betik yüklenemedi: ' + e.message; });
    }
    return select($('account').value).then(function () {
      var target = location.hash === '#takip-kodu' || location.hash === '#google-ads' ? document.querySelector(location.hash) : null;
      if (target) target.scrollIntoView();
    });
  }).catch(function (e) { W.toast(e.message, 'error'); });

  function select(id) {
    account = accounts.find(function (a) { return a.id === id; });
    return W.store.rules(id).then(function (r) {
      saved = r; fill(r); renderCode();
      form.hidden = false; $('takip-kodu').hidden = false;
      $('readonly-note').hidden = isAgency; $('save-bar').hidden = !isAgency;
      if (!isAgency) form.querySelectorAll('input,select,textarea').forEach(function (el) { el.disabled = true; });
    });
  }

  function fill(r) {
    NUM.forEach(function (n) { form[n].value = r[n]; });
    SEL.concat(SEL_NUM).forEach(function (n) { form[n].value = String(r[n]); });
    BOOL.forEach(function (n) { form[n].checked = !!r[n]; });
    form.ip_whitelist.value = (r.ip_whitelist || []).join('\n');
    paint(); dirty();
  }

  function read() {
    var out = {}, bad = null;
    NUM.forEach(function (n) {
      var v = Number(form[n].value), lim = LIMITS[n];
      if (!Number.isInteger(v) || v < lim[0] || v > lim[1]) bad = bad || { el: form[n], msg: lim[0] + ' ile ' + lim[1] + ' arasında bir tam sayı girin.' };
      out[n] = v;
    });
    SEL.forEach(function (n) { out[n] = form[n].value; });
    SEL_NUM.forEach(function (n) { out[n] = Number(form[n].value); });
    BOOL.forEach(function (n) { out[n] = form[n].checked; });
    out.ip_whitelist = form.ip_whitelist.value.split(/[\n,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var wrong = out.ip_whitelist.filter(function (s) { return !/^((\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?|[0-9a-f:]+:[0-9a-f:]*(\/\d{1,3})?)$/i.test(s); });
    if (wrong.length) bad = bad || { el: form.ip_whitelist, msg: 'Beyaz listede geçersiz satır: ' + wrong[0] };
    return { values: out, bad: bad };
  }

  /** Kapalı kuralları soluk göster */
  function paint() {
    form.querySelectorAll('.rule').forEach(function (el) {
      el.classList.toggle('is-off', form[el.getAttribute('data-rule') + '_action'].value === 'off');
    });
  }
  function dirty() {
    var changed = saved && JSON.stringify(read().values) !== JSON.stringify(pick(saved));
    $('save-state').textContent = changed ? 'Kaydedilmemiş değişiklikler var' : 'Değişiklik yok';
    $('save-state').style.color = changed ? 'var(--warn)' : '';
    $('save-state').style.fontWeight = changed ? '800' : '';
    $('save').disabled = !changed; $('reset').disabled = !changed;
    return changed;
  }
  function pick(r) {
    var o = {};
    NUM.forEach(function (n) { o[n] = r[n]; });
    SEL.forEach(function (n) { o[n] = r[n]; });
    SEL_NUM.forEach(function (n) { o[n] = r[n]; });
    BOOL.forEach(function (n) { o[n] = !!r[n]; });
    o.ip_whitelist = r.ip_whitelist || [];
    return o;
  }

  function renderCode() {
    var api = W.apiBase || 'https://API-ADRESINIZ';
    $('snippet').textContent =
      '<!-- Web Portal Faaliyetleri — Ads Takip -->\n' +
      '<script src="' + W.cfg.TRACKER_URL + '"\n' +
      '        data-site-key="' + account.site_key + '"\n' +
      '        data-api="' + api + '" async></' + 'script>';
    $('code-sub').textContent = account.name + (account.website ? ' (' + account.website + ')' : '') + ' için üretildi. Site anahtarı bu hesaba özeldir.';
    $('gads-state').innerHTML = account.script_synced_at
      ? '<span class="badge ok">Betik çalışıyor · son eşitleme ' + esc(W.ago(account.script_synced_at)) + '</span>'
      : account.api_status === 'connected' ? '<span class="badge ok">API ile bağlı</span>'
      : '<span class="badge warn">Bu hesap henüz eşitlenmedi</span>';
    $('code-state').innerHTML = account.last_hit_at
      ? '<span class="badge ok">Kod çalışıyor · son tıklama ' + esc(W.ago(account.last_hit_at)) + '</span>'
      : '<span class="badge warn">Henüz veri gelmedi</span>';
  }

  function bind() {
    $('account').addEventListener('change', function () {
      var sel = this;
      if (isAgency && dirty() && !window.confirm('Kaydedilmemiş değişiklikler var. Yine de hesap değiştirilsin mi?')) { sel.value = account.id; return; }
      select(sel.value).catch(function (e) { W.toast(e.message, 'error'); });
    });
    form.addEventListener('input', function () { paint(); dirty(); });
    form.addEventListener('change', function () { paint(); dirty(); });
    $('reset').addEventListener('click', function () { fill(saved); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = read();
      if (r.bad) { W.toast(r.bad.msg, 'error'); r.bad.el.focus(); return; }
      W.busy($('save'), function () {
        return W.store.saveRules(account.id, r.values).then(function (row) {
          saved = row; fill(row); W.toast('Kurallar kaydedildi. Yeni tıklamalar bir dakika içinde bu kurallarla değerlendirilir.', 'ok');
        });
      });
    });
    document.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () { W.copy($(b.getAttribute('data-copy')).textContent, b); });
    });
    window.addEventListener('beforeunload', function (e) { if (isAgency && saved && dirty()) { e.preventDefault(); e.returnValue = ''; } });
  }
})();
