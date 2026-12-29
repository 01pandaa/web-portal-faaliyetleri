// Uçtan uca test: gerçek Postgres + PostgREST; Google, Meta, n8n ve müşteri siteleri taklit edilir.
//   PGURL=postgres://postgres@127.0.0.1:5433/postgres REST=http://127.0.0.1:3055 npm test
import assert from 'node:assert/strict';
import { handle } from '../supabase/functions/outreach/index.ts';

const REST = process.env.REST || 'http://127.0.0.1:3055', KEY = process.env.JWT;
const ADMIN = '11111111-1111-1111-1111-111111111111', MUSTERI = '22222222-2222-2222-2222-222222222222';
const gercek = globalThis.fetch, giden = [];
let metaYanit = () => Response.json({ messages: [{ id: 'wamid.1' }] });
const YER = Array.from({ length: 45 }, (_, i) => ({ id: `yer-${i}`, displayName: { text: `Google Kabin ${i}` }, formattedAddress: 'Seyhan/Adana',
  addressComponents: [{ longText: 'Seyhan', types: ['administrative_area_level_2'] }], nationalPhoneNumber: i === 44 ? '0532 000 00 43' : `0532 000 00 ${String(i).padStart(2, '0')}`,
  websiteUri: i % 3 ? `http://site${i % 3}.com.tr/` : undefined, rating: 4.6, userRatingCount: 40, googleMapsUri: 'https://maps.google.com/?cid=1', businessStatus: i === 5 ? 'CLOSED_PERMANENTLY' : 'OPERATIONAL' }));
const SITE = { 'https://site2.com.tr/': '<meta name="viewport" content="x"><a href="tel:+90">Ara</a>', 'http://site1.com.tr/': '<html>eski</html>' };
globalThis.fetch = async (u, o = {}) => {
  u = String(u);
  if (u.startsWith('http://sb/auth')) { const t = o.headers.Authorization.slice(7); return t === 'yok' ? new Response('{}', { status: 401 }) : Response.json({ id: t }); }
  if (u.startsWith('http://sb/rest/v1/')) return gercek(u.replace('http://sb/rest/v1', REST), o);
  giden.push({ u, o });
  if (u.includes('places:searchText')) { const b = JSON.parse(o.body), s = Number(b.pageToken || 0); return Response.json({ places: YER.slice(s, s + 20), nextPageToken: s + 20 < 45 ? String(s + 20) : undefined }); }
  if (u.includes('places.googleapis.com/v1/places/')) return Response.json(YER.find((y) => y.id === u.split('/places/')[1].split('?')[0]));
  if (u.includes('pagespeedonline')) return Response.json({ lighthouseResult: { categories: { performance: { score: 0.9 } } } });
  if (u.includes('graph.facebook.com')) return metaYanit();
  if (u.includes('n8n.ornek.com')) return Response.json({ leads: [{ isletme_adi: 'N8N Kabin', telefon: '05441112233' }, { telefon: '1' }] });
  if (SITE[u]) return new Response(SITE[u]);
  throw new TypeError('bağlantı yok ' + u);
};
const env = { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: KEY };
const api = async (m, p, body, kim = ADMIN) => {
  const r = await handle(new Request('http://x/functions/v1/outreach/api' + p, { method: m, headers: kim ? { Authorization: `Bearer ${kim}` } : {}, body: body && JSON.stringify(body) }), env);
  return { s: r.status, d: await r.json() };
};
const ok = async (...a) => { const r = await api(...a); assert.equal(r.s, 200, JSON.stringify(r.d)); return r.d; };
const test = async (ad, fn) => { await fn(); console.log('✓', ad); };

await test('yetki: oturumsuz 401, müşteri 403, yönetici 200', async () => {
  assert.equal((await api('GET', '/ozet', null, null)).s, 401);
  assert.equal((await api('GET', '/ozet', null, 'yok')).s, 401);
  assert.equal((await api('GET', '/ozet', null, MUSTERI)).s, 403);
  assert.equal((await ok('GET', '/ozet')).bugun, 0);
});
await test('tarayıcı rolü tablolara erişemez', async () => {
  for (const t of ['leads', 'campaigns', 'message_logs', 'settings']) assert.ok([401, 403].includes((await gercek(`${REST}/${t}`)).status));
  assert.ok([401, 403, 404].includes((await gercek(`${REST}/rpc/or_bugun_gonderilen`, { method: 'POST', body: '{}' })).status));
});
await test('anahtar yokken arama anlaşılır hata verir', async () => {
  const r = await api('POST', '/ara', { sehir: 'adana', sektor: 'Kabin' }); assert.equal(r.s, 409); assert.match(r.d.error, /anahtarı girilmemiş/);
});
await test('örnek veri: 6 kayıt, ikinci yükleme eklemez', async () => {
  assert.equal((await ok('POST', '/ornek')).eklenen, 6); assert.equal((await ok('POST', '/ornek')).eklenen, 0);
});
await test('CSV: tekrar ve eksik ayıklanır, metin düzelir', async () => {
  const r = await ok('POST', '/ice-aktar', { sehir: 'ISPARTA', sektor: 'Su Tesisatçısı', rows: [
    { isletme_adi: 'A Tesisat', telefon: '+90 (542) 111 22 33', puan: '4,7', yorum_sayisi: '1.250' }, { isletme_adi: 'A kopya', telefon: '0542 111 22 33' },
    { telefon: '05421112234' }, ...Array.from({ length: 12 }, (_, i) => ({ isletme_adi: `Çok ${i}`, telefon: `0555 000 00 ${10 + i}` }))] });
  assert.deepEqual(r, { eklenen: 13, tekrar: 1, eksik: 1 });
  const l = (await ok('GET', '/disa-aktar?sehir=Isparta')).rows.find((x) => x.isletme_adi === 'A Tesisat');
  assert.equal(l.telefon, '5421112233'); assert.equal(Number(l.puan), 4.7); assert.equal(l.yorum_sayisi, 1250); assert.equal(l.sektor, 'su tesisatçısı');
});
await test('anahtarlar şifreli saklanır, yanıtta görünmez', async () => {
  await ok('POST', '/anahtarlar', { google_key: 'AIzaDENEME' });
  const raw = await (await gercek(`${REST}/wpf_settings?key=eq.or_google_key_enc`, { headers: { Authorization: `Bearer ${KEY}` } })).json();
  assert.ok(raw[0].value && !raw[0].value.includes('AIza')); assert.ok(!JSON.stringify(await ok('GET', '/ozet')).includes('AIza'));
});
await test('Google araması: tekilleşir, içerik veritabanına yazılmaz, canlı gelir', async () => {
  const r = await ok('POST', '/ara', { sehir: 'adana', sektor: 'Özel Sağlık Kabini', adet: 50 });
  assert.equal(r.bulunan, 44); assert.equal(r.eklenen, 43);
  assert.equal((await ok('POST', '/ara', { sehir: 'Adana', sektor: 'özel sağlık kabini', adet: 50 })).eklenen, 0);
  const g = (await ok('GET', '/disa-aktar')).rows.filter((x) => x.kaynak === 'google');
  assert.ok(g.every((x) => !x.isletme_adi && !x.telefon && !x.adres && !x.web_sitesi && !x.puan));
  const c = await ok('POST', '/canli', { ids: g.slice(0, 3).map((x) => x.id) });
  assert.ok(c.rows.every((x) => /^Google Kabin/.test(x.isletme_adi) && x.telefon));
});
const tum = async () => (await ok('GET', '/disa-aktar')).rows;
const yer = async (n) => (await tum()).find((x) => x.place_id === `yer-${n}`);
await test('analiz: sitesiz / eksik siteli / güçlü profil etiketleri', async () => {
  assert.equal((await ok('POST', `/leads/${(await yer(0)).id}/analiz`)).etiket, 'web_gbp');
  const y = await ok('POST', `/leads/${(await yer(1)).id}/analiz`);
  assert.equal(y.etiket, 'yenileme'); assert.ok(y.bulgular.some((b) => /SSL/.test(b)) && y.bulgular.some((b) => /Mobil uyum/.test(b)));
  assert.equal((await ok('POST', `/leads/${(await yer(2)).id}/analiz`)).etiket, 'ads_cagri');
  assert.equal((await yer(0)).isletme_adi, null);
});
await test('iç ağ adresine istek atılmaz', async () => {
  const { guvenliUrl } = await import('../supabase/functions/outreach/analiz.ts');
  for (const u of ['http://127.0.0.1/', 'http://169.254.169.254/', 'http://localhost/', 'http://[::1]/', 'http://a.internal/', 'file:///etc/passwd', 'http://2130706433/', 'http://x.com:8080/']) assert.equal(guvenliUrl(u), null, u);
  assert.ok(guvenliUrl('www.ornek.com.tr'));
});
await test('gönderim: onaysız olmaz, yasak ifade engellenir, bağlantı doğru, kayıt yer tutuculu', async () => {
  const l = await yer(0);
  assert.equal((await api('POST', `/leads/${l.id}/gonder`, {})).s, 409);
  await ok('PATCH', `/leads/${l.id}`, { durum: 'onay_bekliyor' });
  for (const k of ['Merhaba, birinci sıra garantisi veriyoruz hemen', 'Merhaba size İLK SIRA sözü veriyorum bugün', 'Merhaba {yanlis} alanı burada kaldı']) assert.equal((await api('POST', `/leads/${l.id}/gonder`, { mesaj: k })).s, 400, k);
  const r = await ok('POST', `/leads/${l.id}/gonder`, { iys: true });
  const u = new URL(r.wa_url); assert.equal(u.pathname, '/905320000000'); assert.match(u.searchParams.get('text'), /^Merhaba Google Kabin 0, Web Portal.*Adana bölgesindeki.*bağlantısı görünmüyor/s);
  const s = await yer(0); assert.equal(s.durum, 'gonderildi'); assert.ok(s.iys_kontrol_at); assert.match(s.message_logs[0].metin, /\{isletme_adi\}/);
  assert.match((await api('POST', `/leads/${l.id}/gonder`, {})).d.error, /daha önce/);
});
await test('geri alma hakkı iade eder; yanıt işlenince geri alınamaz', async () => {
  const l = await yer(0);
  await ok('POST', `/leads/${l.id}/geri-al`); assert.equal((await ok('GET', '/ozet')).bugun, 0); assert.equal((await yer(0)).durum, 'onay_bekliyor');
  await ok('POST', `/leads/${l.id}/gonder`, {}); await ok('PATCH', `/leads/${l.id}`, { durum: 'yanit_verdi' });
  assert.equal((await api('POST', `/leads/${l.id}/geri-al`)).s, 409); assert.equal((await ok('GET', '/ozet')).bugun, 1);
});
await test('kara liste: gönderilemez, değiştirilemez, aynı numara yeniden eklenemez', async () => {
  const l = (await tum()).find((x) => x.isletme_adi === 'A Tesisat');
  await ok('PATCH', `/leads/${l.id}`, { durum: 'ret' });
  assert.equal((await api('POST', `/leads/${l.id}/gonder`, {})).s, 409); assert.equal((await api('PATCH', `/leads/${l.id}`, { durum: 'onay_bekliyor' })).s, 409);
  assert.equal((await ok('POST', '/ice-aktar', { sehir: 'Van', sektor: 'x y', rows: [{ isletme_adi: 'Yeni ad', telefon: '905421112233' }] })).eklenen, 0);
});
await test('örnek işletme kendi hattımıza açılır', async () => {
  const l = (await tum()).find((x) => x.kaynak === 'ornek'); await ok('PATCH', `/leads/${l.id}`, { durum: 'onay_bekliyor' });
  assert.match((await ok('POST', `/leads/${l.id}/gonder`, {})).wa_url, /wa\.me\/905451944026/); await ok('DELETE', '/ornek'); assert.equal((await ok('GET', '/ozet')).bugun, 1);
});
await test('API modu: izinsiz gitmez; izinli gider; hata hakkı iade eder', async () => {
  assert.equal((await api('POST', '/ayarlar', { gonderim_modu: 'cloud_api' })).s, 409);
  await ok('POST', '/anahtarlar', { wa_token: 'EAAdeneme', wa_phone_id: '123456789', wa_template: 'ilk_temas' }); await ok('POST', '/ayarlar', { gonderim_modu: 'cloud_api' });
  const l = await yer(1); await ok('PATCH', `/leads/${l.id}`, { durum: 'onay_bekliyor' });
  assert.match((await api('POST', `/leads/${l.id}/gonder`, {})).d.error, /izni/);
  await ok('PATCH', `/leads/${l.id}`, { izin: true });
  metaYanit = () => Response.json({ error: { message: 'Template yok' } }, { status: 400 });
  assert.equal((await api('POST', `/leads/${l.id}/gonder`, {})).s, 502); assert.equal((await yer(1)).durum, 'onay_bekliyor');
  metaYanit = () => { throw new TypeError('zaman aşımı'); };
  assert.ok((await ok('POST', `/leads/${l.id}/gonder`, {})).uyari); assert.equal((await yer(1)).durum, 'gonderildi');
  await ok('POST', '/ayarlar', { gonderim_modu: 'wa_link' });
});
await test('n8n araması', async () => {
  await ok('POST', '/anahtarlar', { n8n_lead_url: 'https://n8n.ornek.com/webhook/x' });
  assert.equal((await ok('POST', '/ara', { sehir: 'Batman', sektor: 'kabin', kaynak: 'n8n' })).eklenen, 1);
});
await test('kota: aynı anda 12 istekten yalnızca kalan 8 tanesi geçer', async () => {
  const c = (await tum()).filter((x) => /^Çok/.test(x.isletme_adi || ''));
  for (const l of c) { await ok('PATCH', `/leads/${l.id}`, { web_sitesi: null, durum: 'analiz_edildi' }); await ok('POST', `/leads/${l.id}/analiz`); await ok('PATCH', `/leads/${l.id}`, { durum: 'onay_bekliyor' }); }
  const r = await Promise.all(c.map((l) => api('POST', `/leads/${l.id}/gonder`, {})));
  assert.equal(r.filter((x) => x.s === 200).length, 8); assert.ok(r.filter((x) => x.s !== 200).every((x) => /kota doldu/.test(x.d.error)));
  assert.equal((await ok('GET', '/ozet')).bugun, 10); assert.equal((await api('POST', '/ayarlar', { gunluk_kota: 50 })).s, 400);
});
console.log('Tüm testler geçti');
