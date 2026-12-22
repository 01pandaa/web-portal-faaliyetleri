/* Sosyal Medya Paneli — Hesaplar: bağlı hesap listesi, platform kurulumu ve bağlantı */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = SM.esc;
  var ctx = null, accounts = [], config = null;

  function flash(text, type) {
    $('flash-text').textContent = text;
    $('flash').className = 'notice' + (type === 'error' ? ' warn' : '');
    $('flash').hidden = false;
  }

  function statusBadge(a) {
    if (a.status === 'connected') return '<span class="badge ok">Bağlı</span>' + (a.status_detail ? '<div class="cell-sub" style="max-width:320px">' + esc(a.status_detail) + '</div>' : '');
    return '<span class="badge bad">' + (a.status === 'expired' ? 'Yeniden bağlanmalı' : 'Hata') + '</span>' +
      (a.status_detail ? '<div class="cell-sub" style="max-width:320px">' + esc(a.status_detail) + '</div>' : '');
  }

  function renderAccounts() {
    $('accounts').innerHTML = accounts.length ? accounts.map(function (a) {
      return '<tr><td><div class="acc-cell">' + SM.avatar(a) + '<div><b>' + esc(a.name) + '</b>' + (a.username ? '<small>@' + esc(a.username) + '</small>' : '') + '</div></div></td>' +
        '<td>' + SM.platformTag(a.platform, true) + '</td>' +
        '<td class="num">' + SM.num(a.followers) + '</td>' +
        '<td>' + statusBadge(a) + '</td>' +
        '<td>' + esc(SM.ago(a.synced_at)) + '</td>' +
        '<td class="actions"><button class="btn btn-secondary btn-sm" type="button" data-sync="' + a.id + '">Verileri güncelle</button> ' +
        '<button class="btn btn-danger btn-sm" type="button" data-remove="' + a.id + '">Kaldır</button></td></tr>';
    }).join('') : '<tr><td colspan="6"><div class="empty"><b>Henüz bağlı hesap yok</b>Aşağıdan Instagram ve Facebook hesaplarınızı bağlayarak başlayın.</div></td></tr>';
  }

  function metaCard() {
    var has = accounts.some(function (a) { return a.platform === 'facebook' || a.platform === 'instagram'; });
    var head = '<div class="platform-head"><h3>' + SM.platformTag('instagram') + SM.platformTag('facebook') + ' Instagram ve Facebook</h3>' +
      (has ? '<span class="badge ok">Bağlı</span>' : '<span class="badge info">Kullanıma hazır</span>') + '</div>' +
      '<p>Facebook sayfalarınız ve onlara bağlı Instagram işletme hesaplarınız tek girişle bağlanır: analiz verileri çekilir, takvimden gönderi yayınlanır.</p>';
    if (!ctx.isAgency) return head + '<p style="margin-top:10px">Hesap bağlama işlemini ajans yöneticisi yapar.</p>';
    if (!config) return head + '<p style="margin-top:10px">Kurulum bilgisi alınamadı; sayfayı yenileyin.</p>';
    var m = config.meta;
    var form =
      '<ol>' +
        '<li><b>developers.facebook.com</b> adresinde bir uygulama oluşturun. Kullanım alanı olarak sayfa yönetimi ve Instagram içerik yönetimini seçin. Uygulama <b>Geliştirme</b> modunda kalabilir; kendi hesaplarınız için inceleme gerekmez.</li>' +
        '<li>Uygulamada <b>Facebook Girişi › Ayarlar</b> bölümündeki “Geçerli OAuth Yönlendirme URI’leri” alanına şu adresi ekleyin:' +
          '<div class="copy-row"><code id="redirect">' + esc(m.redirect_uri) + '</code><button class="btn btn-secondary btn-sm" type="button" data-copy="redirect">Kopyala</button></div></li>' +
        '<li>Uygulamanın izinlerine şunları ekleyin: <span class="mono" style="font-size:12.5px">' + esc(m.scopes.join(', ')) + '</span></li>' +
        '<li><b>Uygulama Ayarları › Temel</b> sayfasındaki Uygulama Kimliği ve Uygulama Gizli Anahtarını aşağıya yazın. Gizli anahtar şifrelenerek saklanır ve bir daha gösterilmez.</li>' +
      '</ol>' +
      '<form id="meta-form" novalidate><div class="form-grid">' +
        '<label class="field"><span>Uygulama Kimliği (App ID)</span><input class="input mono" name="app_id" inputmode="numeric" autocomplete="off" value="' + esc(m.app_id || '') + '"></label>' +
        '<label class="field"><span>Uygulama Gizli Anahtarı (App Secret)</span><input class="input mono" name="app_secret" type="password" autocomplete="off" placeholder="' + (m.configured ? 'Kayıtlı — değiştirmek için yeniden yazın' : '') + '"></label>' +
      '</div><button class="btn btn-secondary" type="submit">Bilgileri kaydet</button></form>';
    if (!m.configured) return head + '<div class="setup"><p style="margin-bottom:12px;color:var(--heading);font-weight:700">Kurulum (bir kez yapılır)</p>' + form + '</div>';
    return head + '<button class="btn btn-primary" type="button" id="connect-meta">' + (has ? 'Başka sayfa bağla / yeniden bağla' : 'Facebook ile bağla') + '</button>' +
      '<details class="more"><summary>Kurulum bilgileri</summary><div class="setup" style="border-top:0;margin-top:0">' + form + '</div></details>';
  }

  function soonCard(platform, text) {
    return '<div class="card platform"><div class="platform-head"><h3>' + SM.platformTag(platform) + ' ' + esc(SM.PLATFORMS[platform].name) + '</h3>' +
      '<span class="badge plain">Sıradaki aşama</span></div><p>' + text + '</p></div>';
  }

  function renderPlatforms() {
    $('platforms').innerHTML = '<div class="card platform">' + metaCard() + '</div>' +
      soonCard('youtube', 'Kanal analizleri ve video yükleme. Google Cloud’da bir proje ve YouTube API erişimi gerekir.') +
      soonCard('tiktok', 'Hesap analizleri ve video paylaşımı. Herkese açık paylaşım için TikTok’un uygulama denetimi gerekir.') +
      soonCard('linkedin', 'Şirket sayfası analizleri ve paylaşım. LinkedIn’in sayfa yönetimi erişim başvurusu gerekir.');
    var form = $('meta-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('[type=submit]');
      var body = { app_id: form.app_id.value.trim(), app_secret: form.app_secret.value.trim() };
      if (!body.app_id || !body.app_secret) return SM.toast('Uygulama kimliğini ve gizli anahtarı yazın.', 'error');
      SM.busy(btn, function () {
        return SM.store.saveMeta(body).then(function () { SM.toast('Meta uygulama bilgileri doğrulandı ve kaydedildi.', 'ok'); return reload(); });
      });
    });
    var connect = $('connect-meta');
    if (connect) connect.addEventListener('click', function () { SM.busy(connect, function () { return SM.store.connectMeta(); }); });
  }

  function reload() {
    return Promise.all([SM.store.accounts(), ctx.isAgency ? SM.store.config().catch(function () { return null; }) : null]).then(function (r) {
      accounts = r[0]; config = r[1];
      renderAccounts(); renderPlatforms();
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-sync],[data-remove],[data-copy]');
    if (!t) return;
    if (t.hasAttribute('data-copy')) return SM.copy($(t.getAttribute('data-copy')).textContent, t);
    var id = t.getAttribute('data-sync') || t.getAttribute('data-remove');
    var acc = accounts.filter(function (a) { return a.id === id; })[0];
    if (t.hasAttribute('data-sync')) {
      return SM.busy(t, function () {
        return SM.store.syncAccount(id).then(function () { SM.toast(acc.name + ' güncellendi.', 'ok'); return reload(); }, function (err) { return reload().then(function () { throw err; }); });
      });
    }
    if (!confirm(acc.name + ' hesabının bağlantısı kaldırılsın mı? Toplanan ölçümler ve bu hesaba planlı gönderiler de silinir.')) return;
    SM.busy(t, function () { return SM.store.removeAccount(id).then(function () { SM.toast('Hesap kaldırıldı.', 'ok'); return reload(); }); });
  });

  SM.boot('hesaplar').then(function (c) {
    ctx = c;
    var qs = new URLSearchParams(location.search);
    if (qs.get('baglandi')) flash(qs.get('baglandi') + ' hesap bağlandı. Son 30 günün verileri arka planda çekiliyor; birkaç dakika içinde Genel Bakış sayfasında görünür.');
    if (qs.get('hata')) flash('Bağlantı kurulamadı: ' + qs.get('hata'), 'error');
    if (qs.get('baglandi') || qs.get('hata')) history.replaceState(null, '', location.pathname);
    return reload();
  }).catch(function (e) { document.body.hidden = false; SM.toast(e.message, 'error'); });
})();
