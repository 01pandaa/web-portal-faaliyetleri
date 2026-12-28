/* Sosyal Medya Paneli — Hesaplar: bağlı hesap listesi, platform kurulumu ve bağlantı */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = SM.esc;
  var ctx = null, accounts = [], config = null;

  function copyRow(id, text) {
    return '<div class="copy-row"><code id="' + id + '">' + esc(text) + '</code><button class="btn btn-secondary btn-sm" type="button" data-copy="' + id + '">Kopyala</button></div>';
  }
  var scopeList = function (c) { return '<span class="mono" style="font-size:12.5px">' + esc(c.scopes.join(', ')) + '</span>'; };

  /* Her kart: cfg = /api/config yanıtındaki anahtar, connect = bağlantı ucu, platforms = bu kartla bağlanan hesap türleri */
  var CARDS = [
    {
      cfg: 'meta', connect: 'meta', platforms: ['instagram', 'facebook'], title: 'Instagram ve Facebook', button: 'Facebook ile bağla',
      text: 'Facebook sayfalarınız ve onlara bağlı Instagram işletme hesaplarınız tek girişle bağlanır: analiz verileri çekilir, takvimden gönderi yayınlanır.',
      idLabel: 'Uygulama Kimliği (App ID)', secretLabel: 'Uygulama Gizli Anahtarı (App Secret)',
      steps: function (c) {
        return '<li><b>developers.facebook.com</b> adresinde bir uygulama oluşturun. Kullanım alanı olarak sayfa yönetimi ve Instagram içerik yönetimini seçin. Uygulama <b>Geliştirme</b> modunda kalabilir; kendi hesaplarınız için inceleme gerekmez.</li>' +
          '<li>Uygulamada <b>Facebook Girişi › Ayarlar</b> bölümündeki “Geçerli OAuth Yönlendirme URI’leri” alanına şu adresi ekleyin:' + copyRow('redirect-meta', c.redirect_uri) + '</li>' +
          '<li>Uygulamanın izinlerine şunları ekleyin: ' + scopeList(c) + '</li>' +
          '<li><b>Uygulama Ayarları › Temel</b> sayfasındaki Uygulama Kimliği ve Uygulama Gizli Anahtarını aşağıya yazın.</li>';
      }
    },
    {
      cfg: 'google', connect: 'youtube', platforms: ['youtube'], title: 'YouTube', button: 'Google ile bağla',
      text: 'YouTube kanalınız bağlanır: abone, görüntülenme ve etkileşim verileri çekilir, takvimden video yüklenir.',
      idLabel: 'İstemci Kimliği (Client ID)', secretLabel: 'İstemci Gizli Anahtarı (Client secret)',
      steps: function (c) {
        return '<li><b>console.cloud.google.com</b> adresinde yeni bir proje oluşturun.</li>' +
          '<li><b>API’ler ve Hizmetler › Kitaplık</b> bölümünde <b>YouTube Data API v3</b> ve <b>YouTube Analytics API</b>’yi etkinleştirin.</li>' +
          '<li><b>Google Auth Platform</b> (OAuth izin ekranı) bölümünde kullanıcı türünü <b>Harici</b> seçip uygulamayı oluşturun. <b>Kitle</b> sayfasında <b>Uygulamayı yayınla</b>’ya basın: “Test” durumunda kalırsa bağlantı 7 günde bir düşer.</li>' +
          '<li><b>İstemciler › İstemci oluştur</b> ile <b>Web uygulaması</b> türünde bir OAuth istemcisi açın. “Yetkilendirilmiş yönlendirme URI’leri” alanına şu adresi ekleyin:' + copyRow('redirect-google', c.redirect_uri) + '</li>' +
          '<li>Oluşan İstemci Kimliği ve İstemci Gizli Anahtarını aşağıya yazın.</li>';
      },
      note: 'Bağlarken Google “Bu uygulama doğrulanmadı” uyarısı gösterir; uygulama size ait olduğu için <b>Gelişmiş › … sayfasına git</b> ile devam edebilirsiniz. Google projesi denetimden geçene kadar panelden yüklenen videolar YouTube’da gizli kalabilir.'
    },
    {
      cfg: 'tiktok', connect: 'tiktok', platforms: ['tiktok'], title: 'TikTok', button: 'TikTok ile bağla',
      text: 'TikTok hesabınız bağlanır: takipçi sayısı ve video bazında görüntülenme, beğeni, yorum, paylaşım çekilir; takvimden video paylaşılır.',
      idLabel: 'İstemci Anahtarı (Client key)', secretLabel: 'İstemci Gizli Anahtarı (Client secret)',
      steps: function (c) {
        return '<li><b>developers.tiktok.com</b> adresinde <b>Manage apps › Connect an app</b> ile bir uygulama oluşturun ve üstten <b>Sandbox</b> moduna geçip bir sandbox açın (inceleme gerektirmez).</li>' +
          '<li><b>Sandbox settings › Target users</b> bölümünden bağlayacağınız TikTok hesabını ekleyin.</li>' +
          '<li><b>Add products</b> ile <b>Login Kit</b> ve <b>Content Posting API</b> ürünlerini ekleyin; Content Posting API’de <b>Direct Post</b>’u açın. Login Kit’te platform olarak <b>Web</b>’i seçip Redirect URI alanına şu adresi yazın:' + copyRow('redirect-tiktok', c.redirect_uri) + '</li>' +
          '<li><b>Scopes</b> bölümünde şunları ekleyin: ' + scopeList(c) + '</li>' +
          '<li>Sayfanın üstündeki Client key ve Client secret değerlerini aşağıya yazın.</li>';
      },
      note: 'Sandbox modunda ve TikTok denetiminden geçmemiş uygulamada paylaşılan videolar yalnızca size görünür (gizli) yayınlanır. TikTok günlük erişim verisi sunmaz; panelde takipçi sayısı ve video bazında sayılar görünür.'
    }
    ,{
      cfg: 'linkedin', connect: 'linkedin', platforms: ['linkedin'], title: 'LinkedIn', button: 'LinkedIn ile bağla',
      text: 'LinkedIn kişisel profiliniz bağlanır ve takvimden profilinize metin, görsel ya da video paylaşılır.',
      idLabel: 'İstemci Kimliği (Client ID)', secretLabel: 'İstemci Gizli Anahtarı (Client Secret)',
      steps: function (c) {
        return '<li><b>linkedin.com/developers/apps</b> adresinde <b>Create app</b> ile bir uygulama oluşturun. Uygulamayı bir LinkedIn sayfasıyla ilişkilendirmeniz istenir; kendi şirket sayfanızı seçin.</li>' +
          '<li><b>Products</b> sekmesinde <b>Sign In with LinkedIn using OpenID Connect</b> ve <b>Share on LinkedIn</b> ürünlerinde <b>Request access</b>’e basın; ikisi de hemen açılır.</li>' +
          '<li><b>Auth</b> sekmesinde “Authorized redirect URLs for your app” bölümüne şu adresi ekleyin:' + copyRow('redirect-linkedin', c.redirect_uri) + '</li>' +
          '<li>Aynı sekmedeki Client ID ve Primary Client Secret değerlerini aşağıya yazın.</li>';
      },
      note: 'LinkedIn kişisel profiller için analiz verisi vermez; panelde yalnızca paylaşım yapılır. Bağlantı 60 günde bir sona erer ve “Yeniden bağlanmalı” olarak görünür; o zaman bu düğmeyle yenilenir.'
    }
  ];

  function flash(text, type) {
    $('flash-text').textContent = text;
    $('flash').className = 'notice' + (type === 'error' ? ' warn' : '');
    $('flash').hidden = false;
  }

  function statusBadge(a) {
    var detail = a.status_detail ? '<div class="cell-sub" style="max-width:320px">' + esc(a.status_detail) + '</div>' : '';
    if (a.status === 'connected') return '<span class="badge ok">Bağlı</span>' + detail;
    return '<span class="badge bad">' + (a.status === 'expired' ? 'Yeniden bağlanmalı' : 'Hata') + '</span>' + detail;
  }

  /* Facebook her girişte yalnızca o an işaretli sayfalara izin verir. Son girişte yenilenmeyen
     Instagram/Facebook hesaplarının izni kalkmış olabilir; adlarıyla gösterilir. */
  function missingMeta(list) {
    var meta = list.filter(function (a) { return (a.platform === 'facebook' || a.platform === 'instagram') && a.connected_at; });
    var last = Math.max.apply(null, meta.map(function (a) { return Date.parse(a.connected_at); }));
    return meta.filter(function (a) { return last - Date.parse(a.connected_at) > 60000; });
  }
  function renderMissing() {
    var miss = missingMeta(accounts);
    $('missing').hidden = !miss.length;
    $('missing-text').innerHTML = miss.length ? '<b>Son Facebook girişinde yenilenmeyen hesaplar var:</b> ' +
      miss.map(function (a) { return esc(a.name.trim()) + ' (' + (a.platform === 'facebook' ? 'Facebook' : 'Instagram') + ')'; }).join(', ') +
      '. Bu hesapların izni kalkmış olabilir ve planlı gönderileri yayınlanmayabilir. “Yeniden bağla / başka hesap bağla” düğmesine basın, <b>Ayarları düzenle</b> adımında bütün Sayfaları ve Instagram hesaplarını birlikte işaretleyin.' : '';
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
    }).join('') : '<tr><td colspan="6"><div class="empty"><b>Henüz bağlı hesap yok</b>Aşağıdan hesaplarınızı bağlayarak başlayın.</div></td></tr>';
  }

  function card(def) {
    var has = accounts.some(function (a) { return def.platforms.indexOf(a.platform) >= 0; });
    var head = '<div class="platform-head"><h3>' + def.platforms.map(function (p) { return SM.platformTag(p); }).join('') + ' ' + esc(def.title) + '</h3>' +
      (has ? '<span class="badge ok">Bağlı</span>' : '<span class="badge info">Kullanıma hazır</span>') + '</div><p>' + def.text + '</p>';
    if (!ctx.isAgency) return head + '<p style="margin-top:10px">Hesap bağlama işlemini ajans yöneticisi yapar.</p>';
    var c = config && config[def.cfg];
    if (!c) return head + '<p style="margin-top:10px">Kurulum bilgisi alınamadı; sayfayı yenileyin.</p>';
    var note = def.note ? '<p class="hint" style="margin-top:14px">' + def.note + '</p>' : '';
    var form = '<ol>' + def.steps(c) + '</ol>' +
      '<form data-config="' + def.cfg + '" novalidate><div class="form-grid">' +
        '<label class="field"><span>' + def.idLabel + '</span><input class="input mono" name="app_id" autocomplete="off" value="' + esc(c.app_id || '') + '"></label>' +
        '<label class="field"><span>' + def.secretLabel + '</span><input class="input mono" name="app_secret" type="password" autocomplete="off" placeholder="' + (c.configured ? 'Kayıtlı — değiştirmek için yeniden yazın' : '') + '"></label>' +
      '</div><p class="hint" style="margin:10px 0 14px">Gizli anahtar şifrelenerek saklanır ve bir daha gösterilmez.</p>' +
      '<button class="btn btn-secondary" type="submit">Bilgileri kaydet</button></form>';
    if (!c.configured) return head + '<div class="setup"><p style="margin-bottom:12px;color:var(--heading);font-weight:700">Kurulum (bir kez yapılır)</p>' + form + '</div>' + note;
    return head + '<button class="btn btn-primary" type="button" data-connect="' + def.connect + '">' + (has ? 'Yeniden bağla / başka hesap bağla' : def.button) + '</button>' + note +
      '<details class="more"><summary>Kurulum bilgileri</summary><div class="setup" style="border-top:0;margin-top:0">' + form + '</div></details>';
  }

  function renderPlatforms() {
    $('platforms').innerHTML = CARDS.map(function (d) { return '<div class="card platform">' + card(d) + '</div>'; }).join('');
  }

  function reload() {
    return Promise.all([SM.store.accounts(), ctx.isAgency ? SM.store.config().catch(function () { return null; }) : null]).then(function (r) {
      accounts = r[0]; config = r[1];
      renderAccounts(); renderMissing(); renderPlatforms();
    });
  }

  document.addEventListener('submit', function (e) {
    var form = e.target.closest('form[data-config]');
    if (!form) return;
    e.preventDefault();
    var body = { app_id: form.app_id.value.trim(), app_secret: form.app_secret.value.trim() };
    if (!body.app_id || !body.app_secret) return SM.toast('Kimliği ve gizli anahtarı yazın.', 'error');
    SM.busy(form.querySelector('[type=submit]'), function () {
      return SM.store.saveConfig(form.getAttribute('data-config'), body).then(function () { SM.toast('Uygulama bilgileri kaydedildi.', 'ok'); return reload(); });
    });
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-sync],[data-remove],[data-copy],[data-connect]');
    if (!t) return;
    if (t.hasAttribute('data-copy')) return SM.copy($(t.getAttribute('data-copy')).textContent, t);
    if (t.hasAttribute('data-connect')) return SM.busy(t, function () { return SM.store.connect(t.getAttribute('data-connect')); });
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
    if (qs.get('baglandi')) flash(qs.get('baglandi') + ' hesap bağlandı. Veriler arka planda çekiliyor; birkaç dakika içinde Genel Bakış sayfasında görünür.');
    if (qs.get('hata')) flash('Bağlantı kurulamadı: ' + qs.get('hata'), 'error');
    if (qs.get('baglandi') || qs.get('hata')) history.replaceState(null, '', location.pathname);
    return reload();
  }).catch(function (e) { document.body.hidden = false; SM.toast(e.message, 'error'); });
})();
