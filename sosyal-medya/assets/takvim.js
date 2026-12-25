/* Sosyal Medya Paneli — Gönderi Takvimi: aylık görünüm, taslaklar, gönderi hazırlama ve planlama */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = SM.esc;
  var DOW = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  var STATUS = { draft: 'Taslak', scheduled: 'Planlandı', publishing: 'Yayınlanıyor', published: 'Yayınlandı', partial: 'Kısmen yayınlandı', failed: 'Başarısız' };
  var CAPTION_MAX = 2200;   // Instagram sınırı
  var MAX_FILES = 10;

  var state = { month: startOfMonth(new Date()), accounts: [], posts: [], drafts: [] };
  var editing = null;       // penceredeki gönderi: { id?, status, media:[{url,path,type,name}], targets }
  var uploading = 0;

  function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function accById(id) { return state.accounts.filter(function (a) { return a.id === id; })[0]; }
  function hhmm(iso) { return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); }

  // ------------------------------------------------------------ veri
  function load() {
    var first = new Date(state.month), offset = (first.getDay() + 6) % 7;      // Pazartesi başlangıç
    var from = new Date(first); from.setDate(1 - offset);
    var to = new Date(from); to.setDate(from.getDate() + 42);
    return Promise.all([SM.store.posts(from.toISOString(), to.toISOString()), SM.store.drafts()]).then(function (r) {
      state.posts = r[0].filter(function (p) { return p.status !== 'draft'; });
      state.drafts = r[1];
      render(from);
    }).catch(function (e) { SM.toast(e.message, 'error'); });
  }

  function targetTags(p) {
    return (p.targets || []).map(function (t) { var a = accById(t.account_id); return a ? SM.platformTag(a.platform) : ''; }).join('');
  }

  function render(from) {
    $('cal-title').textContent = state.month.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
    var byDay = {};
    state.posts.forEach(function (p) { var k = SM.ymd(new Date(p.scheduled_at)); (byDay[k] = byDay[k] || []).push(p); });
    var today = SM.ymd(new Date()), html = DOW.map(function (d) { return '<div class="cal-dow">' + d + '</div>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var d = new Date(from); d.setDate(from.getDate() + i);
      var k = SM.ymd(d), list = byDay[k] || [], out = d.getMonth() !== state.month.getMonth();
      html += '<div class="cal-day' + (out ? ' out' : '') + (k === today ? ' today' : '') + (list.length ? '' : ' empty-day') + '">' +
        '<div class="cal-top"><span class="cal-num">' + d.getDate() + '</span>' +
        (k >= today ? '<button class="cal-add" type="button" data-new="' + k + '" aria-label="' + d.getDate() + ' için gönderi ekle">+</button>' : '') + '</div>' +
        list.map(function (p) {
          return '<button class="chip ' + p.status + '" type="button" data-post="' + p.id + '" title="' + esc(STATUS[p.status]) + '">' +
            '<time>' + hhmm(p.scheduled_at) + '</time>' + targetTags(p) + '<span class="t">' + esc(p.caption || '(metinsiz)') + '</span></button>';
        }).join('') + '</div>';
    }
    $('cal').innerHTML = html;

    $('drafts').innerHTML = state.drafts.length ? state.drafts.map(function (p) {
      return '<tr><td><div class="ellipsis" style="max-width:420px">' + esc(p.caption || '(metinsiz)') + '</div></td>' +
        '<td>' + (targetTags(p) || '<span style="color:var(--muted)">—</span>') + '</td>' +
        '<td>' + (p.media || []).length + ' dosya</td><td>' + esc(SM.ago(p.updated_at)) + '</td>' +
        '<td class="actions"><button class="btn btn-secondary btn-sm" type="button" data-post="' + p.id + '">Aç</button></td></tr>';
    }).join('') : '<tr><td colspan="5"><div class="empty"><b>Taslak yok</b>“Taslak kaydet” ile bıraktığınız gönderiler burada durur.</div></td></tr>';
  }

  // ------------------------------------------------------------ gönderi penceresi
  function findPost(id) {
    return state.posts.concat(state.drafts).filter(function (p) { return p.id === id; })[0];
  }

  function openModal(post, day) {
    editing = post
      ? { id: post.id, status: post.status, caption: post.caption, media: (post.media || []).slice(), targets: post.targets || [], scheduled_at: post.scheduled_at }
      : { status: 'draft', caption: '', media: [], targets: [], scheduled_at: null };
    var locked = ['published', 'publishing'].indexOf(editing.status) >= 0;   // artık değiştirilemez
    $('pm-title').textContent = post ? (locked ? 'Gönderi' : 'Gönderiyi düzenle') : 'Yeni gönderi';
    $('pm-sub').textContent = post ? 'Durum: ' + STATUS[editing.status] : 'Metni ve görseli ekleyin, paylaşılacak hesapları seçin.';
    $('pm-error').hidden = true;

    // Yayın sonuçları (yayınlanmış / başarısız hedefler)
    var res = editing.targets.filter(function (t) { return t.status !== 'pending'; });
    $('pm-results').hidden = !res.length;
    $('pm-results').innerHTML = res.map(function (t) {
      var a = accById(t.account_id) || { name: 'Kaldırılmış hesap' };
      var badge = t.status === 'published' ? '<span class="badge ok">Yayınlandı</span>' : t.status === 'failed' ? '<span class="badge bad">Başarısız</span>' : '<span class="badge warn">İşleniyor</span>';
      return '<div class="result"><div><b>' + SM.platformTag(a.platform) + ' ' + esc(a.name) + '</b>' + (t.error ? '<small>' + esc(t.error) + '</small>' : '') + '</div>' +
        '<div>' + badge + (t.permalink ? ' <a class="btn btn-ghost btn-sm" href="' + esc(t.permalink) + '" target="_blank" rel="noopener">Gönderiyi aç</a>' : '') + '</div></div>';
    }).join('');

    // Hesap seçimi
    var chosen = {};
    editing.targets.forEach(function (t) { chosen[t.account_id] = t; });
    $('pm-accounts').innerHTML = state.accounts.length ? state.accounts.map(function (a) {
      var t = chosen[a.id], done = t && t.status === 'published', off = a.status === 'expired' || done || locked;
      return '<label class="pick' + (off ? ' off' : '') + '">' +
        '<input type="checkbox" value="' + a.id + '"' + (t ? ' checked' : '') + (off ? ' disabled' : '') + '>' +
        '<div class="acc-cell">' + SM.avatar(a) + '<div><b>' + esc(a.name) + '</b><small>' + SM.platformTag(a.platform, true) +
          (a.status === 'expired' ? ' · yeniden bağlanmalı' : done ? ' · yayınlandı' : a.platform === 'youtube' ? ' · başlık: metnin ilk satırı' : '') + '</small></div></div>' +
        (a.platform === 'instagram' ? '<select class="input" data-format="' + a.id + '" aria-label="Biçim"' + (off ? ' disabled' : '') + '>' +
          '<option value="post">Gönderi / Reels</option><option value="story"' + (t && t.format === 'story' ? ' selected' : '') + '>Hikâye</option></select>' : '') +
        '</label>';
    }).join('') : '<p class="hint">Bağlı hesap yok. Gönderiyi taslak olarak kaydedebilirsiniz.</p>';

    $('pm-caption').value = editing.caption;
    $('pm-caption').disabled = locked;
    countCaption();
    drawFiles();

    var when = editing.scheduled_at ? new Date(editing.scheduled_at) : null;
    if (!when) { when = new Date(Date.now() + 3600000); when.setMinutes(0, 0, 0); }
    $('pm-date').value = day || SM.ymd(when);
    $('pm-time').value = String(when.getHours()).padStart(2, '0') + ':' + String(when.getMinutes()).padStart(2, '0');
    $('pm-date').min = SM.ymd(new Date());
    $('pm-date').disabled = $('pm-time').disabled = locked;

    $('pm-drop').hidden = locked;
    $('pm-delete').hidden = !editing.id || editing.status === 'publishing';
    $('pm-draft').hidden = locked || ['failed', 'partial'].indexOf(editing.status) >= 0;
    $('pm-now').hidden = $('pm-schedule').hidden = locked;
    $('pm-now').textContent = ['failed', 'partial'].indexOf(editing.status) >= 0 ? 'Yeniden dene' : 'Şimdi paylaş';
    $('post-modal').showModal();
  }

  function countCaption() {
    var n = $('pm-caption').value.length, el = $('pm-count');
    el.textContent = n + ' / ' + CAPTION_MAX;
    el.classList.toggle('over', n > CAPTION_MAX);
  }

  function drawFiles() {
    var locked = ['published', 'publishing'].indexOf(editing.status) >= 0;
    $('pm-files').innerHTML = editing.media.map(function (m, i) {
      return '<div class="file' + (m.busy ? ' busy' : '') + '">' +
        (m.type === 'video' ? (m.url ? '<video src="' + esc(m.url) + '#t=0.1" preload="metadata" muted></video>' : esc(m.name || 'video'))
                            : (m.url ? '<img src="' + esc(m.url) + '" alt="">' : esc(m.name || 'görsel'))) +
        (locked || m.busy ? '' : '<button type="button" data-remove="' + i + '" aria-label="Dosyayı kaldır">×</button>') + '</div>';
    }).join('');
  }

  /** Görseli JPEG'e çevirir (Instagram yalnızca JPEG kabul eder) ve uzun kenarı 1440 pikselle sınırlar */
  function toJpeg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var scale = Math.min(1, 1440 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);   // saydam PNG zemini beyaz olsun
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Görsel dönüştürülemedi')); }, 'image/jpeg', 0.92);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error(file.name + ' açılamadı')); };
      img.src = url;
    });
  }

  function addFiles(files) {
    $('pm-error').hidden = true;
    [].slice.call(files).forEach(function (file) {
      var isVideo = /^video\//.test(file.type), isImage = /^image\/(jpeg|png)$/.test(file.type);
      if (!isVideo && !isImage) return SM.toast(file.name + ': desteklenmeyen dosya türü', 'error');
      if (editing.media.length >= MAX_FILES) return SM.toast('En çok ' + MAX_FILES + ' dosya eklenebilir', 'error');
      if (isVideo && file.size > 50 * 1024 * 1024) return SM.toast(file.name + ': video 50 MB\u2019tan büyük', 'error');
      var item = { name: file.name, type: isVideo ? 'video' : 'image', busy: true };
      editing.media.push(item); uploading++; drawFiles();
      var post = editing;
      (isVideo ? Promise.resolve(file) : toJpeg(file)).then(function (blob) {
        return SM.store.upload(blob, file.name, isVideo ? file.type : 'image/jpeg');
      }).then(function (r) { item.url = r.url; item.path = r.path; })
        .catch(function (e) { post.media.splice(post.media.indexOf(item), 1); SM.toast(e.message, 'error'); })
        .then(function () { delete item.busy; uploading--; if (post === editing) drawFiles(); });
    });
  }

  function fail(msg) { var el = $('pm-error'); el.textContent = msg; el.hidden = false; return null; }

  /** Formu okur ve doğrular. mode: 'draft' | 'schedule' | 'now' */
  function collect(mode) {
    $('pm-error').hidden = true;
    if (uploading) return fail('Dosya yüklemesi sürüyor; bitmesini bekleyin.');
    var caption = $('pm-caption').value.trim(), media = editing.media.map(function (m) { return { url: m.url, path: m.path, type: m.type, name: m.name }; });
    var targets = [].map.call($('pm-accounts').querySelectorAll('input[type=checkbox]:checked:not(:disabled)'), function (cb) {
      var f = $('pm-accounts').querySelector('[data-format="' + cb.value + '"]');
      return { account_id: cb.value, format: f ? f.value : 'post' };
    });
    var when = $('pm-date').value && $('pm-time').value ? new Date($('pm-date').value + 'T' + $('pm-time').value) : null;
    if (mode !== 'draft') {
      if (!targets.length) return fail('En az bir hesap seçin.');
      if (!caption && !media.length) return fail('Metin ya da görsel ekleyin.');
      if (caption.length > CAPTION_MAX) return fail('Metin ' + CAPTION_MAX + ' karakteri aşıyor.');
      var ig = targets.filter(function (t) { return (accById(t.account_id) || {}).platform === 'instagram'; });
      if (ig.length && !media.length) return fail('Instagram paylaşımı için en az bir görsel ya da video gerekir.');
      var videoOnly = targets.filter(function (t) { var pf = (accById(t.account_id) || {}).platform; return pf === 'youtube' || pf === 'tiktok'; });
      if (videoOnly.length && !media.some(function (m) { return m.type === 'video'; })) return fail('YouTube ve TikTok paylaşımı için bir video ekleyin.');
      if (videoOnly.length && media.length > 1) return fail('YouTube ve TikTok\u2019a tek video paylaşılır. Diğer dosyaları kaldırın ya da bu hesapların işaretini kaldırın.');
      if (media.length > 1 && media.some(function (m) { return m.type === 'video'; }) && targets.some(function (t) { return (accById(t.account_id) || {}).platform === 'facebook'; }))
        return fail('Facebook\u2019ta video, başka dosyalarla aynı gönderide paylaşılamaz. Videoyu tek başına ekleyin.');
      var li = targets.some(function (t) { return (accById(t.account_id) || {}).platform === 'linkedin'; });
      if (li && media.length > 1 && media.some(function (m) { return m.type === 'video'; })) return fail('LinkedIn\u2019de video, başka dosyalarla aynı gönderide paylaşılamaz.');
      if (li && media.length > 9) return fail('LinkedIn\u2019e en çok 9 görsel paylaşılabilir.');
      if (li && caption.length > 3000) return fail('LinkedIn metni 3000 karakteri aşamaz.');
      if (mode === 'schedule') {
        if (!when || isNaN(when)) return fail('Tarih ve saat seçin.');
        if (when.getTime() < Date.now() + 60000) return fail('Planlanan zaman en az birkaç dakika sonrası olmalı. Hemen paylaşmak için “Şimdi paylaş” düğmesini kullanın.');
      }
    }
    return {
      post: { id: editing.id, caption: caption, media: media, status: mode === 'draft' ? 'draft' : 'scheduled',
              scheduled_at: mode === 'now' ? new Date().toISOString() : (when && !isNaN(when) ? when.toISOString() : null) },
      targets: targets
    };
  }

  function save(mode, btn) {
    var data = collect(mode);
    if (!data) return;
    SM.busy(btn, function () {
      return SM.store.savePost(data.post, data.targets).then(function (p) {
        if (mode !== 'now') return null;
        return SM.store.publishNow(p.id);
      }).then(function (result) {
        $('post-modal').close();
        if (mode === 'draft') SM.toast('Taslak kaydedildi.', 'ok');
        else if (mode === 'schedule') SM.toast('Gönderi planlandı: ' + SM.dateTime(data.post.scheduled_at), 'ok');
        else if (result.status === 'published') SM.toast('Gönderi yayınlandı.', 'ok');
        else if (result.status === 'publishing') SM.toast('Gönderi işleniyor; video hazır olunca yayınlanacak.', 'ok');
        else SM.toast('Gönderi yayınlanamadı; ayrıntı için takvimde gönderiyi açın.', 'error');
        return load();
      });
    });
  }

  // ------------------------------------------------------------ olaylar
  document.addEventListener('click', function (e) {
    var t = e.target;
    var chip = t.closest('[data-post]');
    if (chip) { var p = findPost(chip.getAttribute('data-post')); if (p) openModal(p); return; }
    var add = t.closest('[data-new]');
    if (add) return openModal(null, add.getAttribute('data-new'));
    if (t.closest('[data-close]')) return $('post-modal').close();
    var rm = t.closest('[data-remove]');
    if (rm) {
      var m = editing.media.splice(Number(rm.getAttribute('data-remove')), 1)[0];
      if (m && m.path && !editing.id) SM.store.removeFile(m.path);   // kayıtlı gönderinin dosyası, kaydetmeden silinmez
      return drawFiles();
    }
  });

  SM.boot('takvim').then(function () {
    return SM.store.accounts();
  }).then(function (accounts) {
    state.accounts = accounts;
    $('no-accounts').hidden = accounts.length > 0;

    $('new-post').addEventListener('click', function () { openModal(null); });
    $('prev').addEventListener('click', function () { state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1); load(); });
    $('next').addEventListener('click', function () { state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1); load(); });
    $('today').addEventListener('click', function () { state.month = startOfMonth(new Date()); load(); });

    $('pm-caption').addEventListener('input', countCaption);
    var drop = $('pm-drop'), file = $('pm-file');
    drop.addEventListener('click', function () { file.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
    file.addEventListener('change', function () { addFiles(file.files); file.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { addFiles(e.dataTransfer.files); });

    $('post-form').addEventListener('submit', function (e) { e.preventDefault(); save('schedule', $('pm-schedule')); });
    $('pm-draft').addEventListener('click', function () { save('draft', this); });
    $('pm-now').addEventListener('click', function () {
      if (!confirm('Gönderi seçili hesaplarda hemen yayınlanacak. Onaylıyor musunuz?')) return;
      save('now', this);
    });
    $('pm-delete').addEventListener('click', function () {
      var published = editing.status === 'published' || editing.status === 'partial';
      if (!confirm(published ? 'Gönderi takvimden silinecek. Sosyal medyada yayınlanmış olan paylaşım silinmez. Devam edilsin mi?' : 'Gönderi silinecek. Devam edilsin mi?')) return;
      var post = editing;
      SM.busy(this, function () {
        return SM.store.deletePost(post).then(function () { $('post-modal').close(); SM.toast('Gönderi silindi.', 'ok'); return load(); });
      });
    });

    // Sayfa açık kalırsa yayın durumları güncellensin
    setInterval(function () { if (!$('post-modal').open && document.visibilityState === 'visible') load(); }, 60000);
    return load();
  }).catch(function (e) { document.body.hidden = false; SM.toast(e.message, 'error'); });
})();
