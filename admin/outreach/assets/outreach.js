/* Lead Outreach Paneli — arayüz. Oturum sm.js'ten, tüm veri "outreach" Edge Function'dan gelir. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), esc = SM.esc;
  const API = String(SM.cfg.SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/outreach/api';
  const DURUM = { yeni: 'Yeni', analiz_edildi: 'Analiz Edildi', onay_bekliyor: 'Onay Bekliyor', gonderildi: 'Gönderildi', yanit_verdi: 'Yanıt Verdi', teklif_istedi: 'Teklif İstedi', musteri_oldu: 'Müşteri Oldu', ret: 'Ret / Kara Liste' };
  const RENK = { onay_bekliyor: 'warn', gonderildi: 'info', yanit_verdi: 'ok', teklif_istedi: 'ok', musteri_oldu: 'ok', ret: 'bad' };
  const ETIKET = { web_gbp: 'Web Sitesi + GBP Paketi', yenileme: 'Yenileme + Dönüşüm Paketi', ads_cagri: 'Google Ads + Çağrı Paketi', dusuk: 'Düşük öncelik' };
  const ILLER = 'Adana,Adıyaman,Afyonkarahisar,Ağrı,Aksaray,Amasya,Ankara,Antalya,Ardahan,Artvin,Aydın,Balıkesir,Bartın,Batman,Bayburt,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Düzce,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkari,Hatay,Iğdır,Isparta,İstanbul,İzmir,Kahramanmaraş,Karabük,Karaman,Kars,Kastamonu,Kayseri,Kilis,Kırıkkale,Kırklareli,Kırşehir,Kocaeli,Konya,Kütahya,Malatya,Manisa,Mardin,Mersin,Muğla,Muş,Nevşehir,Niğde,Ordu,Osmaniye,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Şanlıurfa,Şırnak,Tekirdağ,Tokat,Trabzon,Tunceli,Uşak,Van,Yalova,Yozgat,Zonguldak'.split(',');
  const st = { ozet: null, rows: [], durum: '', sayfa: 0, acik: null, istek: 0 };

  async function api(yontem, yol, govde) {
    const t = await SM.token();
    if (!t) { location.reload(); throw new Error('Oturum süresi doldu'); }
    let r;
    try { r = await fetch(API + yol, { method: yontem, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: govde ? JSON.stringify(govde) : undefined }); }
    catch (e) { throw new Error('Sunucuya ulaşılamadı'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Sunucu hatası (' + r.status + ')');
    return d;
  }
  const telYaz = (t) => t ? '0' + t.replace(/(\d{3})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4') : '';
  const doldur = (s, l) => String(s).replaceAll('{isletme_adi}', () => l.isletme_adi || '').replaceAll('{sehir}', () => l.sehir).replaceAll('{tespit_edilen_eksik}', () => l.tespit || '');
  /** Google kaynaklı ad saklanmaz: kaydederken yer tutucuya geri çevrilir */
  const sakla = (m, l) => l.isletme_adi ? m.replaceAll(l.isletme_adi, '{isletme_adi}') : m;
  const dolu = () => st.ozet.bugun >= st.ozet.ayarlar.gunluk_kota;

  // ------------------------------------------------------------ özet ve liste
  async function ozetGetir() {
    const o = st.ozet = await api('GET', '/ozet'), k = o.ayarlar.gunluk_kota, kalan = Math.max(0, k - o.bugun);
    $('kota-n').textContent = o.bugun; $('kota-k').textContent = k;
    $('kota-bar').style.width = Math.min(100, o.bugun / k * 100) + '%';
    $('kota').classList.toggle('dolu', !kalan);
    $('kota-not').textContent = kalan ? 'Bugün ' + kalan + ' işletmeye daha yazabilirsiniz.' : 'Günlük kota doldu. Gönderim gece yarısı yeniden açılır.';
    const top = Object.values(o.durumlar).reduce((a, b) => a + b, 0);
    $('durumlar').innerHTML = [['', 'Tümü', top]].concat(Object.keys(DURUM).map((d) => [d, DURUM[d], o.durumlar[d] || 0]))
      .map((x) => '<button type="button" data-d="' + x[0] + '" aria-pressed="' + (x[0] === st.durum) + '">' + x[1] + '<b>' + x[2] + '</b></button>').join('');
    $('toplu').disabled = !o.durumlar.yeni;
    const tek = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y, 'tr'));
    secenek('f-sehir', 'Tüm şehirler', tek(o.kampanyalar.map((c) => c.sehir)).map((x) => [x, x]));
    secenek('f-sektor', 'Tüm sektörler', tek(o.kampanyalar.map((c) => c.sektor)).map((x) => [x, x]));
    secenek('f-etiket', 'Tüm fırsat etiketleri', Object.entries(ETIKET));
    $('kaynak-alan').hidden = !o.hazir.n8n_lead;
    $('google-not').hidden = o.hazir.google || o.hazir.n8n_lead;
    $('google-not').textContent = 'Google anahtarı henüz girilmedi (Ayarlar). O zamana kadar örnek veri ya da CSV ile çalışabilirsiniz.';
  }
  function secenek(id, bos, liste) {
    const s = $(id), v = s.value;
    s.innerHTML = '<option value="">' + bos + '</option>' + liste.map((x) => '<option value="' + esc(x[0]) + '">' + esc(x[1]) + '</option>').join('');
    s.value = v; if (s.selectedIndex < 0) s.value = '';
  }
  const filtre = () => {
    const p = new URLSearchParams();
    if (st.durum) p.set('durum', st.durum);
    ['sehir', 'sektor', 'etiket'].forEach((k) => { if ($('f-' + k).value) p.set(k, $('f-' + k).value); });
    return p;
  };
  async function listeGetir() {
    const no = ++st.istek, p = filtre(); p.set('sayfa', st.sayfa);
    const d = await api('GET', '/leads?' + p);
    if (no !== st.istek) return;
    if (!d.rows.length && st.sayfa) { st.sayfa = 0; return listeGetir(); }
    st.rows = d.rows; ciz();
    const sayfa = Math.ceil(d.toplam / 10);
    $('sayfalar').hidden = sayfa < 2; $('sayfa-no').textContent = (st.sayfa + 1) + ' / ' + sayfa;
    $('onceki').disabled = !st.sayfa; $('sonraki').disabled = st.sayfa + 1 >= sayfa;
    $('ornek-sil').hidden = !(d.rows.some((r) => r.kaynak === 'ornek') || !$('ornek-sil').hidden);
    const g = st.rows.filter((r) => r.kaynak === 'google').map((r) => r.id);
    $('canli-hata').hidden = true;
    if (!g.length) return;
    let c;
    try { c = await api('POST', '/canli', { ids: g }); } catch (e) { c = { rows: [], hata: e.message }; }
    if (no !== st.istek) return;
    c.rows.forEach((x) => { const r = st.rows.find((y) => y.id === x.id); if (r) Object.assign(r, x); });
    st.rows.forEach((r) => { if (r.kaynak === 'google') r._canli = true; });
    if (c.hata) { $('canli-hata').hidden = false; $('canli-hata').firstElementChild.textContent = 'Bazı işletme bilgileri Google\'dan alınamadı: ' + c.hata; }
    ciz();
  }
  const yenile = () => Promise.all([ozetGetir(), listeGetir()]);

  const ad = (l) => l.isletme_adi || (l.kaynak === 'google' && !l._canli ? 'Google\'dan yükleniyor…' : 'Bilgi alınamadı');
  function altSatir(l) {
    return [l.ilce && l.ilce !== l.sehir ? l.ilce + ', ' + l.sehir : l.sehir, l.puan ? '★ ' + Number(l.puan).toLocaleString('tr-TR') + ' (' + SM.num(l.yorum_sayisi || 0) + ' yorum)' : ''].filter(Boolean).map(esc).join(' · ') +
      (l.kaynak === 'google' ? ' · <span class="gmaps" translate="no">Google Maps</span>' : '');
  }
  const rozet = (l) => '<div class="rozetler"><span class="badge ' + (RENK[l.durum] || '') + '">' + DURUM[l.durum] + '</span>' +
    (l.etiket ? '<span class="badge plain info">' + ETIKET[l.etiket] + '</span>' : '') + (l.kaynak === 'ornek' ? '<span class="badge plain">Örnek</span>' : '') + (l.izin_at ? '<span class="badge plain ok">İzin var</span>' : '') + '</div>';
  const bulgular = (l) => (l.bulgular || []).length ? '<ul class="bulgu">' + l.bulgular.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>' : '';
  const dgm = (is, yazi, sinif) => '<button type="button" class="btn ' + (sinif || 'btn-secondary') + '" data-is="' + is + '">' + yazi + '</button>';
  function dugmeler(l) {
    if (l.durum === 'yeni') return dgm('analiz', 'Analiz et', 'btn-primary');
    if (l.durum === 'analiz_edildi') return dgm('siraya', 'Onay sırasına al', 'btn-primary') + dgm('ac', 'İncele');
    if (l.durum === 'onay_bekliyor') return dgm('ac', 'Mesajı gör ve onayla', 'btn-primary') + dgm('atla', 'Atla');
    if (l.durum === 'gonderildi') return dgm('yanit_verdi', 'Yanıt verdi', 'btn-primary') + dgm('ac', 'Aç');
    return dgm('ac', 'Aç');
  }
  function ciz() {
    $('liste').innerHTML = st.rows.length ? st.rows.map((l) => '<article class="card lead" data-id="' + l.id + '"><div class="lead-bas"><div><h3>' + esc(ad(l)) + '</h3><div class="alt">' + altSatir(l) + '</div></div>' +
      (l.firsat_skoru === null ? '' : '<div class="skor ' + (l.firsat_skoru >= 70 ? 'y' : l.firsat_skoru >= 45 ? 'o' : '') + '" title="Fırsat skoru">' + l.firsat_skoru + '</div>') + '</div>' +
      rozet(l) + bulgular(l) + '<div class="dugme">' + dugmeler(l) + '</div></article>').join('')
      : '<div class="card empty"><b>Bu görünümde işletme yok</b>Yukarıdan arama yapın, CSV yükleyin ya da filtreyi değiştirin.</div>';
  }

  // ------------------------------------------------------------ işletme penceresi
  function ac(l) {
    st.acik = l;
    const once = !l.gonderildi_at && l.durum !== 'ret' && l.durum !== 'yeni', url = /^https?:\/\//i.test(l.web_sitesi || '') ? l.web_sitesi : null;
    const son = (l.message_logs || []).filter((x) => x.durum !== 'hata').sort((a, b) => b.id - a.id)[0];
    $('l-ad').textContent = ad(l); $('l-alt').innerHTML = altSatir(l);
    $('l-bilgi').innerHTML = rozet(l) + bulgular(l) + (l.adres ? '<p class="hint">' + esc(l.adres) + '</p>' : '') + '<div class="baglanti">' +
      (l.telefon ? '<a class="btn btn-secondary btn-sm" href="tel:+90' + esc(l.telefon) + '">Ara: ' + telYaz(l.telefon) + '</a>' : '') +
      (url ? '<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener noreferrer" href="' + esc(url) + '">Web sitesi</a>' : '') +
      (l.maps_url ? '<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener noreferrer" href="' + esc(l.maps_url) + '">Haritada aç</a>' : '') + '</div>' +
      (once && l.telefon && l.telefon[0] !== '5' ? '<p class="notice warn" style="margin:0">Bu bir sabit hat; WhatsApp\'ta olmayabilir. Aramak daha doğru.</p>' : '') +
      (son ? '<div class="gecmis"><b>' + SM.dateTime(son.created_at) + '</b>' + (son.hata ? ' · ' + esc(son.hata) : '') + '\n' + esc(doldur(son.metin, l)) + '</div>' : '');
    $('l-mesaj-alan').hidden = !once;
    $('l-mesaj').value = doldur(l.mesaj || st.ozet.ayarlar.mesaj_sablonu, l); sayac();
    $('l-iys').checked = !!l.iys_kontrol_at;
    const elle = l.kaynak !== 'google';
    $('l-google-not').hidden = elle;
    $('l-isim').value = elle ? l.isletme_adi || '' : ''; $('l-isim').placeholder = elle ? '' : l.isletme_adi || '';
    $('l-tel').value = elle ? telYaz(l.telefon) : ''; $('l-tel').placeholder = elle ? '' : telYaz(l.telefon);
    $('l-email').value = l.email || ''; $('l-kanal').value = l.iletisim_kanali; $('l-not').value = l.notlar || ''; $('l-izin').checked = !!l.izin_at;
    $('l-kayit').open = false; $('l-kayit').hidden = l.durum === 'ret';
    const mod = st.ozet.ayarlar.gonderim_modu, elleMod = mod === 'wa_link' || l.kaynak === 'ornek';
    $('l-dugme').innerHTML = l.durum === 'ret' ? '<span class="hint">Kara listede. Bu numaraya bir daha mesaj gönderilemez.</span>'
      : l.durum === 'yeni' ? dgm('analiz', 'Analiz et', 'btn-primary') + dgm('ret', 'Kara listeye al', 'btn-danger')
      : once ? dgm('ret', 'Kara listeye al', 'btn-danger') + (l.durum === 'onay_bekliyor' ? dgm('atla', 'Atla') : '') +
        '<button type="button" class="btn btn-primary" data-is="gonder"' + (dolu() || !l.telefon ? ' disabled' : '') + '>' + (dolu() ? 'Günlük kota doldu' : !l.telefon ? 'Telefon yok' : elleMod ? 'Onayla ve WhatsApp\'ı aç' : 'Onayla ve gönder') + '</button>'
      : dgm('ret', 'Kara listeye al', 'btn-danger') + (l.durum === 'gonderildi' && son && son.mod === 'wa_link' ? dgm('geri', 'Göndermedim, geri al') : '') +
        ['yanit_verdi', 'teklif_istedi', 'musteri_oldu'].filter((d) => d !== l.durum).map((d) => dgm(d, DURUM[d])).join('');
    if (!$('d-lead').open) $('d-lead').showModal();
  }
  function sayac() { $('l-sayac').textContent = $('l-mesaj').value.length + ' / 1000'; }

  async function gonder(l) {
    const mesaj = $('l-mesaj').value.trim(), elleMod = st.ozet.ayarlar.gonderim_modu === 'wa_link' || l.kaynak === 'ornek';
    // Sekme, tıklama anında açılır; yoksa tarayıcı açılır pencere diye engeller
    const w = elleMod ? window.open('', '_blank') : null;
    try {
      await api('PATCH', '/leads/' + l.id, { mesaj: sakla(mesaj, l), ...(l.durum === 'analiz_edildi' ? { durum: 'onay_bekliyor' } : {}) });
      l.durum = 'onay_bekliyor';
      const r = await api('POST', '/leads/' + l.id + '/gonder', { mesaj: sakla(mesaj, l), iys: $('l-iys').checked });
      $('d-lead').close();
      if (r.wa_url) { if (w) { w.opener = null; w.location.href = r.wa_url; } else location.href = r.wa_url; }
      SM.toast(r.uyari || (r.wa_url ? 'WhatsApp açıldı ve işletme “Gönderildi” olarak işaretlendi.' : 'Mesaj gönderildi.'), r.uyari ? 'error' : 'ok');
    } catch (e) { if (w) w.close(); throw e; }
    await yenile();
  }
  async function islem(is, l) {
    if (is === 'ac') return ac(l);
    if (is === 'gonder') return gonder(l);
    if (is === 'ret' && !confirm('Bu işletme kalıcı olarak kara listeye alınsın mı? Geri alınamaz ve bu numaraya bir daha mesaj gönderilemez.')) return;
    if (is === 'analiz') await api('POST', '/leads/' + l.id + '/analiz');
    else if (is === 'geri') await api('POST', '/leads/' + l.id + '/geri-al');
    else if (is === 'atla') await api('PATCH', '/leads/' + l.id, { atla: true });
    else await api('PATCH', '/leads/' + l.id, { durum: is === 'siraya' ? 'onay_bekliyor' : is });
    if ($('d-lead').open) $('d-lead').close();
    await yenile();
  }

  // ------------------------------------------------------------ CSV
  function csvOku(metin) {
    metin = metin.replace(/^\uFEFF/, '');
    const ilk = metin.split(/\r?\n/, 1)[0], say = (c) => ilk.split(c).length;
    const a = ['\t', ';', ','].sort((x, y) => say(y) - say(x))[0], out = [];
    let r = [], h = '', t = false;
    for (let i = 0; i < metin.length; i++) {
      const c = metin[i];
      if (t) { if (c === '"') { if (metin[i + 1] === '"') { h += '"'; i++; } else t = false; } else h += c; }
      else if (c === '"' && !h) t = true;
      else if (c === a) { r.push(h); h = ''; }
      else if (c === '\n') { r.push(h); out.push(r); r = []; h = ''; }
      else if (c !== '\r') h += c;
    }
    if (h || r.length) { r.push(h); out.push(r); }
    const duz = (s) => s.trim().toLocaleLowerCase('tr').replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const ES = { isletme: 'isletme_adi', ad: 'isletme_adi', isim: 'isletme_adi', name: 'isletme_adi', title: 'isletme_adi', firma: 'isletme_adi', firma_adi: 'isletme_adi', phone: 'telefon', tel: 'telefon', whatsapp: 'telefon', telefon_numarasi: 'telefon', city: 'sehir', il: 'sehir', kategori: 'sektor', category: 'sektor', address: 'adres', website: 'web_sitesi', site: 'web_sitesi', web: 'web_sitesi', url: 'web_sitesi', rating: 'puan', google_puani: 'puan', reviews: 'yorum_sayisi', yorum: 'yorum_sayisi', e_posta: 'email', eposta: 'email', mail: 'email' };
    const bas = (out.shift() || []).map((x) => ES[duz(x)] || duz(x));
    if (!bas.includes('isletme_adi')) throw new Error('Dosyada “isletme_adi” sütunu bulunamadı');
    return out.filter((s) => s.some((x) => x.trim())).map((s) => Object.fromEntries(bas.map((k, i) => [k, s[i] || ''])));
  }
  async function disaAktar() {
    const d = await api('GET', '/disa-aktar?' + filtre());
    if (!d.rows.length) return SM.toast('Dışa aktarılacak kayıt yok');
    const K = ['isletme_adi', 'telefon', 'email', 'sehir', 'ilce', 'sektor', 'adres', 'web_sitesi', 'puan', 'yorum_sayisi', 'firsat_skoru', 'etiket', 'durum', 'bulgular', 'iletisim_kanali', 'notlar', 'gonderildi_at', 'kaynak', 'place_id'];
    // Baştaki = + - @ Excel'de formül sayılır; etkisizleştirilir
    const h = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = '\uFEFF' + [K.join(';')].concat(d.rows.map((l) => K.map((k) => h(k === 'etiket' ? ETIKET[l.etiket] : k === 'durum' ? DURUM[l.durum] : k === 'bulgular' ? l.bulgular.join(' | ') : l[k])).join(';'))).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'isletmeler-' + SM.ymd(new Date()) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    if (d.rows.some((r) => r.kaynak === 'google' && !r.isletme_adi)) SM.toast('Google kaynaklı satırlarda ad ve telefon yer almaz; Google bunların dışarı kopyalanmasına izin vermiyor.');
  }

  // ------------------------------------------------------------ olaylar
  function bagla() {
    $('iller').innerHTML = ILLER.map((x) => '<option value="' + x + '">').join('');
    $('cikis').onclick = () => SM.signOut();
    document.querySelectorAll('[data-kapat]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
    $('ara').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('[type=submit]');
      SM.busy(btn, async () => {
        const kaynak = !st.ozet.hazir.google && st.ozet.hazir.n8n_lead ? 'n8n' : f.kaynak.value;
        const r = await api('POST', '/ara', { sehir: f.sehir.value, sektor: f.sektor.value, adet: f.adet.value, kaynak });
        SM.toast(r.bulunan + ' işletme bulundu, ' + r.eklenen + ' yeni eklendi.', 'ok');
        st.durum = 'yeni'; st.sayfa = 0; await ozetGetir(); $('f-sehir').value = r.sehir; $('f-sektor').value = r.sektor; $('f-etiket').value = ''; await listeGetir();
      });
    };
    $('ornek').onclick = (e) => SM.busy(e.target, async () => { const r = await api('POST', '/ornek'); SM.toast(r.eklenen ? r.eklenen + ' örnek işletme eklendi. Gönderimleri kendi hattınıza açılır.' : 'Örnekler zaten yüklü.', 'ok'); $('ornek-sil').hidden = false; await yenile(); });
    $('ornek-sil').onclick = (e) => SM.busy(e.target, async () => { await api('DELETE', '/ornek'); $('ornek-sil').hidden = true; await yenile(); });
    $('durumlar').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.durum = b.dataset.d; st.sayfa = 0; document.querySelectorAll('#durumlar button').forEach((x) => x.setAttribute('aria-pressed', x === b)); SM.busy(null, listeGetir); };
    ['f-sehir', 'f-sektor', 'f-etiket'].forEach((k) => { $(k).onchange = () => { st.sayfa = 0; SM.busy(null, listeGetir); }; });
    $('onceki').onclick = () => { st.sayfa--; SM.busy(null, listeGetir); }; $('sonraki').onclick = () => { st.sayfa++; SM.busy(null, listeGetir); };
    $('liste').onclick = (e) => { const b = e.target.closest('[data-is]'); if (b) { const l = st.rows.find((x) => x.id === b.closest('.lead').dataset.id); SM.busy(b, () => islem(b.dataset.is, l)); } };
    $('l-dugme').onclick = (e) => { const b = e.target.closest('[data-is]'); if (b) SM.busy(b, () => islem(b.dataset.is, st.acik)); };
    $('l-mesaj').oninput = sayac;
    $('l-kaydet').onclick = (e) => SM.busy(e.target, async () => {
      const l = st.acik, p = { email: $('l-email').value, iletisim_kanali: $('l-kanal').value, notlar: $('l-not').value };
      if ($('l-izin').checked !== !!l.izin_at) p.izin = $('l-izin').checked;
      if (l.kaynak !== 'google' || $('l-isim').value.trim()) p.isletme_adi = $('l-isim').value;
      if (l.kaynak !== 'google' || $('l-tel').value.trim()) p.telefon = $('l-tel').value;
      await api('PATCH', '/leads/' + l.id, p); SM.toast('Kaydedildi', 'ok'); $('d-lead').close(); await yenile();
    });
    $('toplu').onclick = (e) => SM.busy(e.target, async () => {
      const p = filtre(); p.set('durum', 'yeni');
      const l = (await api('GET', '/disa-aktar?' + p)).rows; let n = 0, hata = 0;
      for (const x of l) { e.target.textContent = 'Analiz: ' + (n + 1) + ' / ' + l.length; try { await api('POST', '/leads/' + x.id + '/analiz'); } catch (err) { if (++hata >= 3) { SM.toast('Analiz durdu: ' + err.message, 'error'); break; } } n++; }
      e.target.textContent = 'Yenileri analiz et'; st.durum = 'analiz_edildi'; st.sayfa = 0; await yenile();
    });
    $('disa').onclick = (e) => SM.busy(e.target, disaAktar);
    $('csv-ac').onclick = () => $('d-csv').showModal();
    $('csv-form').onsubmit = (e) => { e.preventDefault(); SM.busy(e.target.querySelector('[type=submit]'), async () => {
      const buf = await $('csv-dosya').files[0].arrayBuffer();
      let m; try { m = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (x) { m = new TextDecoder('windows-1254').decode(buf); }   // Excel'in eski Türkçe kaydı
      const r = await api('POST', '/ice-aktar', { rows: csvOku(m), sehir: $('csv-sehir').value, sektor: $('csv-sektor').value });
      SM.toast(r.eklenen + ' işletme eklendi' + (r.tekrar ? ', ' + r.tekrar + ' tekrar atlandı' : '') + (r.eksik ? ', ' + r.eksik + ' satırda ad, şehir ya da sektör eksik' : '') + '.', 'ok');
      $('d-csv').close(); e.target.reset(); st.durum = ''; st.sayfa = 0; await yenile();
    }); };
    const ayarDoldur = () => {
      const a = st.ozet.ayarlar; $('a-kota').value = a.gunluk_kota; $('a-mod').value = a.gonderim_modu; $('a-sablon').value = a.mesaj_sablonu;
      [...$('a-mod').options].forEach((o) => { o.disabled = o.value !== 'wa_link' && !st.ozet.hazir[o.value]; });
      document.querySelectorAll('[data-k]').forEach((i) => { i.textContent = st.ozet.kayitli.includes(i.dataset.k) ? '✓ kayıtlı' : ''; });
    };
    $('ayar-ac').onclick = () => { ayarDoldur(); kilitle(); $('d-ayar').showModal(); };
    $('ayar-form').onsubmit = (e) => { e.preventDefault(); SM.busy(e.target.querySelector('[type=submit]'), async () => {
      await api('POST', '/ayarlar', { gunluk_kota: $('a-kota').value, gonderim_modu: $('a-mod').value, mesaj_sablonu: $('a-sablon').value }); SM.toast('Ayarlar kaydedildi', 'ok'); $('d-ayar').close(); await ozetGetir();
    }); };
    // Tarayıcının kayıtlı e-posta/şifreyi bu kutulara doldurmasını önler: kutu ancak dokununca yazılabilir olur
    const anahtarlar = [...$('anahtar-form').querySelectorAll('input')], kilitle = () => anahtarlar.forEach((i) => { i.value = ''; i.readOnly = true; });
    anahtarlar.forEach((i) => { i.onfocus = () => { i.readOnly = false; }; });
    $('anahtar-form').onsubmit = (e) => { e.preventDefault(); SM.busy(e.target.querySelector('[type=submit]'), async () => {
      await api('POST', '/anahtarlar', Object.fromEntries(new FormData(e.target))); e.target.reset(); SM.toast('Bağlantı bilgileri kaydedildi', 'ok'); await ozetGetir(); ayarDoldur();
    }); };
  }

  // ------------------------------------------------------------ giriş
  function girisAc(mesaj) {
    $('yukleniyor').hidden = true; $('giris').hidden = false;
    const hata = (m) => { $('error').textContent = m; $('error').hidden = !m; };
    hata(mesaj || '');
    $('login').onsubmit = (e) => { e.preventDefault(); hata(''); $('submit').disabled = true;
      SM.signIn($('email').value.trim(), $('password').value).then(() => location.reload()).catch((x) => { hata(x.message); $('submit').disabled = false; }); };
    $('link').onclick = () => { const m = $('email').value.trim(); if (!m) return hata('Önce e-postanızı yazın.'); hata(''); $('link').disabled = true;
      SM.sendLink(m, '/ads-takip/outreach.html').then(() => { $('sent').hidden = false; }).catch((x) => hata(x.message)).then(() => { $('link').disabled = false; }); };
  }
  (async function () {
    let p = null, m = null;
    try { p = await SM.session(); } catch (e) { m = e.message; }
    if (!p) { try { m = m || sessionStorage.getItem('wpf_login_error'); sessionStorage.removeItem('wpf_login_error'); } catch (e) { /* yoksay */ } return girisAc(m); }
    if (p.role !== 'agency_admin') return girisAc('Bu panel yalnızca ajans yöneticisine açıktır.');
    bagla(); $('yukleniyor').hidden = true; $('panel').hidden = false;
    SM.busy(null, yenile);
  })();
})();
