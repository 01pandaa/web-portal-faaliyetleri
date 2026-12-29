// @ts-nocheck
// Web Portal Faaliyetleri — Lead Outreach API (Supabase Edge Function "outreach")
// "Verify JWT" KAPALI: oturum ve ajans yöneticisi rolü burada, her istekte doğrulanır.
//
//  GET  /api/health                 (herkese açık) çalışıyor mu
//  GET  /api/ozet                   kota, durum sayıları, ayarlar, filtre listeleri
//  GET  /api/leads?durum=&sehir=…   sayfalı liste · GET /api/disa-aktar tüm liste
//  POST /api/canli {ids}            Google kaynaklı satırların canlı bilgisi (saklanmaz)
//  POST /api/ara                    şehir + sektör araması (google | n8n)
//  POST /api/ice-aktar {rows}       CSV/TSV satırları · POST|DELETE /api/ornek örnek veri
//  POST /api/leads/:id/analiz       site kontrolü + skor + mesaj
//  PATCH /api/leads/:id             durum, mesaj, not, iletişim bilgisi, izin
//  POST /api/leads/:id/gonder       onaylı gönderim · POST /api/leads/:id/geri-al
//  POST /api/ayarlar, /api/anahtarlar
import { HttpError, json, encrypt, telefonDuzelt, telefonOzet, db, GIZLI, ortam, ayarlariYukle, hazir, cors, yonetici } from './ortak.ts';
import { googleAra, googleDetay, googleDene, n8nAra } from './kaynak.ts';
import { siteKontrol, degerlendir, doldur, mesajDenetle, guvenliUrl } from './analiz.ts';

const KENDI_HAT = '905451944026';
const metin = (v, n = 200) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n); return s || null; };
const sehirYaz = (v) => metin(v, 60)?.toLocaleLowerCase('tr').replace(/(^|\s)\S/g, (c) => c.toLocaleUpperCase('tr'))
  .replace(/^İ(?=(ğdır|sparta)$)/, 'I').replace(/^I(?=(stanbul|zmir)$)/, 'İ');   // Türkçe klavyesiz yazım
const sektorYaz = (v) => metin(v, 80)?.toLocaleLowerCase('tr');
const ayarlar = (env) => db.one(env, 'settings', { id: 'eq.1', select: '*' });
const parcala = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function kampanya(env, sehir, sektor, ek = {}) {
  return (await db.upsert(env, 'campaigns', [{ sehir, sektor, ...ek }], 'sehir,sektor'))[0].id;
}
/** Tekilleştirir ve ekler. Aynı place_id ya da aynı telefon (kara liste dahil) ikinci kez eklenmez. */
async function ekle(env, satirlar) {
  const gorulen = new Set(), aday = [];
  for (const r of satirlar) {
    r.telefon_ozet = await telefonOzet(env, r._tel ?? r.telefon);
    delete r._tel;
    const k = [r.place_id && `p${r.place_id}`, r.telefon_ozet && `t${r.telefon_ozet}`].filter(Boolean);
    if (k.some((x) => gorulen.has(x))) continue;
    k.forEach((x) => gorulen.add(x)); aday.push(r);
  }
  const var_ = new Set();
  for (const p of parcala(aday, 40)) {
    for (const alan of ['place_id', 'telefon_ozet']) {
      const v = p.map((r) => r[alan]).filter(Boolean);
      if (v.length) (await db.select(env, 'leads', { [alan]: `in.(${v.map((x) => `"${x}"`).join(',')})`, select: alan })).forEach((r) => var_.add(r[alan]));
    }
  }
  const yeni = aday.filter((r) => !var_.has(r.place_id) && !var_.has(r.telefon_ozet));
  const eklenen = [];
  for (const p of parcala(yeni, 200)) eklenen.push(...await db.insert(env, 'leads', p));
  return { eklenen, atlanan: satirlar.length - eklenen.length };
}
/** Dış kaynaktan (n8n / CSV) gelen satır → tablo satırı */
async function disSatir(env, r, kaynak, v = {}, kampanyalar = new Map()) {
  const sehir = sehirYaz(r.sehir) || v.sehir, sektor = sektorYaz(r.sektor) || v.sektor, ad = metin(r.isletme_adi);
  if (!ad || !sehir || !sektor) return null;
  const k = `${sehir}|${sektor}`;
  if (!kampanyalar.has(k)) kampanyalar.set(k, await kampanya(env, sehir, sektor));
  const puan = Number(String(r.puan ?? '').replace(',', '.')), yorum = parseInt(String(r.yorum_sayisi ?? '').replace(/\D/g, ''), 10);
  const eposta = metin(r.email);
  return { kaynak, campaign_id: kampanyalar.get(k), sehir, sektor, isletme_adi: ad, ilce: metin(r.ilce), adres: metin(r.adres, 400),
    telefon: telefonDuzelt(r.telefon), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta || '') ? eposta : null,
    web_sitesi: r.web_sitesi && guvenliUrl(String(r.web_sitesi).trim())?.toString() || null,
    puan: puan > 0 && puan <= 5 ? Math.round(puan * 10) / 10 : null, yorum_sayisi: Number.isFinite(yorum) ? Math.min(yorum, 1e6) : null };
}
/** Google satırının canlı bilgisini satıra ekler; kullanıcının elle yazdığı değer önceliklidir */
async function canli(env, l) {
  if (l.kaynak !== 'google') return l;
  const g = await googleDetay(env, l.place_id);
  const out = { ...l };
  for (const k of ['isletme_adi', 'ilce', 'adres', 'telefon', 'web_sitesi', 'puan', 'yorum_sayisi', 'maps_url']) out[k] = l[k] ?? g[k];
  return out;
}
const ORNEK = [['Örnek Şifa Sağlık Kabini', 'Seyhan', null, 4.8, 64], ['Örnek Güven Evde Bakım', 'Çukurova', null, 4.1, 9],
  ['Örnek Merkez Sağlık Kabini', 'Yüreğir', { ssl_yok: true, buton_yok: true }, 4.5, 31], ['Örnek Yaşam Hemşirelik', 'Sarıçam', { mobil_yok: true }, 3.9, 12],
  ['Örnek Umut Sağlık Kabini', 'Seyhan', {}, 4.9, 118], ['Örnek Derman Evde Sağlık', 'Çukurova', { ads_etiketi: true }, 4.6, 52]];

async function ornekYukle(env) {
  const rows = [];
  for (const [i, [ad, ilce, site, puan, yorum]] of ORNEK.entries()) {
    const sehir = i < 4 ? 'Adana' : 'Batman', sektor = 'özel sağlık kabini';
    rows.push({ kaynak: 'ornek', campaign_id: await kampanya(env, sehir, sektor), sehir, sektor, isletme_adi: ad, ilce: i < 4 ? ilce : 'Merkez', telefon: `50000000${10 + i}`,
      web_sitesi: site ? `https://ornek-${i + 1}.example/` : null, puan, yorum_sayisi: yorum, durum: 'analiz_edildi', ...degerlendir({ puan, yorum_sayisi: yorum }, site ? { var: true, ...site } : { var: false }) });
  }
  return ekle(env, rows);
}

async function gonder(env, user, l, body) {
  const a = await ayarlar(env), mod = l.kaynak === 'ornek' ? 'wa_link' : a.gonderim_modu;
  if (l.durum === 'ret') throw new HttpError(409, 'Bu işletme kara listede; mesaj gönderilemez');
  const c = await canli(env, l);
  if (!c.telefon) throw new HttpError(409, 'Bu işletmenin geçerli bir telefon numarası yok');
  const taslak = String(body.mesaj || l.mesaj || a.mesaj_sablonu).trim(), tam = doldur(taslak, c);
  const sorun = mesajDenetle(tam);
  if (sorun) throw new HttpError(400, sorun);
  if (mod !== 'wa_link') {
    if (!l.izin_at) throw new HttpError(409, 'API ile gönderim için işletmenin WhatsApp izni kayıtlı olmalı. Önce arayıp izin alın ve “İzin verdi” kutusunu işaretleyin.');
    if (!hazir(env)[mod]) throw new HttpError(409, 'Seçili gönderim modunun bağlantı bilgileri eksik (Ayarlar)');
  }
  const log = await db.rpc(env, 'or_gonderim_ayir', { p_lead: l.id, p_ozet: await telefonOzet(env, c.telefon), p_mod: mod,
    p_metin: c.isletme_adi ? tam.replaceAll(c.isletme_adi, '{isletme_adi}') : tam, p_iys: !!body.iys, p_gonderen: user.id });
  // Örnek işletmede bağlantı kendi hattınıza açılır: gerçek kimseye mesaj gitmeden akış denenir
  if (mod === 'wa_link') return { log_id: log, wa_url: `https://wa.me/${l.kaynak === 'ornek' ? KENDI_HAT : `90${c.telefon}`}?text=${encodeURIComponent(tam)}` };

  const g = env.gizli;
  let res;
  try {
    res = mod === 'cloud_api'
      ? await fetch(`https://graph.facebook.com/v25.0/${g.wa_phone_id}/messages`, { method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${g.wa_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: `90${c.telefon}`, type: 'template', template: { name: g.wa_template, language: { code: g.wa_lang || 'tr' },
          components: [{ type: 'body', parameters: [c.isletme_adi, c.sehir, c.tespit || '-'].map((t) => ({ type: 'text', text: String(t) })) }] } }) })
      : await fetch(g.n8n_send_url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json', 'x-webhook-secret': g.n8n_secret || '' },
        body: JSON.stringify({ log_id: log, telefon: `90${c.telefon}`, isletme_adi: c.isletme_adi, sehir: c.sehir, sektor: c.sektor, mesaj: tam }) });
  } catch {
    // Yanıt gelmedi: mesaj gitmiş olabilir. İki kez yazmamak için hak geri verilmez.
    await db.update(env, 'message_logs', { id: `eq.${log}` }, { hata: 'Yanıt alınamadı; ulaşıp ulaşmadığını kontrol edin' });
    return { log_id: log, uyari: 'Servisten yanıt alınamadı. Mesaj gitmiş olabilir; yeniden göndermeden önce kontrol edin.' };
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    const hata = d.error?.message || `Servis hatası (${res.status})`;
    await db.rpc(env, 'or_gonderim_geri', { p_log: log, p_hata: hata });
    throw new HttpError(502, `Gönderilemedi: ${hata}`);
  }
  await db.update(env, 'message_logs', { id: `eq.${log}` }, { durum: 'gonderildi', harici_id: d.messages?.[0]?.id || null });
  return { log_id: log, gonderildi: true };
}

const ONCE = ['analiz_edildi', 'onay_bekliyor', 'ret'], SONRA = ['yanit_verdi', 'teklif_istedi', 'musteri_oldu', 'ret'];
async function duzenle(env, l, b) {
  const p = {}, simdi = new Date().toISOString();
  if (l.durum === 'ret' && Object.keys(b).some((k) => k !== 'notlar')) throw new HttpError(409, 'Kara listedeki işletme değiştirilemez');
  if (b.durum && b.durum !== l.durum) {
    if (!(l.gonderildi_at ? SONRA : ONCE).includes(b.durum)) throw new HttpError(400, 'Bu durum değişikliği yapılamaz');
    if (b.durum === 'onay_bekliyor' && !l.etiket) throw new HttpError(409, 'Önce işletmeyi analiz edin');
    p.durum = b.durum;
    if (b.durum === 'ret') p.ret_at = simdi;
  }
  if (b.atla) Object.assign(p, { durum: 'analiz_edildi', atlandi_at: simdi });
  if (b.atla && l.gonderildi_at) throw new HttpError(409, 'Mesaj gönderilmiş işletme atlanamaz');
  if ('izin' in b) p.izin_at = b.izin ? simdi : null;
  if ('notlar' in b) p.notlar = String(b.notlar || '').trim().slice(0, 2000) || null;
  if ('mesaj' in b) p.mesaj = String(b.mesaj || '').trim().slice(0, 1500) || null;
  if ('tespit' in b) p.tespit = metin(b.tespit, 300);
  if ('isletme_adi' in b) p.isletme_adi = metin(b.isletme_adi);
  if ('email' in b) {
    p.email = metin(b.email);
    if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw new HttpError(400, 'E-posta adresi hatalı');
  }
  if ('telefon' in b) {
    p.telefon = telefonDuzelt(b.telefon);
    if (b.telefon && !p.telefon) throw new HttpError(400, 'Telefon numarası hatalı');
    if (p.telefon) p.telefon_ozet = await telefonOzet(env, p.telefon);
  }
  if (['whatsapp', 'email', 'telefon'].includes(b.iletisim_kanali)) p.iletisim_kanali = b.iletisim_kanali;
  if (!Object.keys(p).length) return l;
  return (await db.update(env, 'leads', { id: `eq.${l.id}` }, p))[0];
}

async function route(request, env, url, path) {
  const m = request.method, user = await yonetici(request, env);
  const b = m === 'GET' || m === 'DELETE' ? {} : await request.json().catch(() => ({}));

  if (path === '/api/ozet') {
    const [a, bugun, durumlar, kampanyalar] = await Promise.all([ayarlar(env), db.rpc(env, 'or_bugun_gonderilen'), db.rpc(env, 'or_durum_ozeti'),
      db.select(env, 'campaigns', { select: 'sehir,sektor', order: 'sehir,sektor' })]);
    return json({ ayarlar: a, bugun, durumlar, kampanyalar, hazir: hazir(env), kayitli: Object.keys(GIZLI).filter((k) => env.gizli[k]) });
  }
  if ((path === '/api/leads' || path === '/api/disa-aktar') && m === 'GET') {
    const f = { select: '*,message_logs(id,metin,durum,hata,mod,created_at)', order: 'firsat_skoru.desc.nullslast,created_at.desc,id' };
    for (const k of ['durum', 'sehir', 'sektor', 'etiket']) if (url.searchParams.get(k)) f[k] = `eq.${url.searchParams.get(k)}`;
    if (path === '/api/leads') {
      const s = Math.max(0, parseInt(url.searchParams.get('sayfa') || '0', 10) || 0);
      const r = await db.sayfa(env, 'leads', { ...f, limit: 10, offset: s * 10 });
      return json({ rows: r.data, toplam: r.total });
    }
    const rows = [];
    for (let o = 0; o < 20000; o += 1000) { const p = await db.select(env, 'leads', { ...f, limit: 1000, offset: o }); rows.push(...p); if (p.length < 1000) break; }
    return json({ rows });
  }
  if (path === '/api/canli' && m === 'POST') {
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 10);
    const rows = ids.length ? await db.select(env, 'leads', { id: `in.(${ids})`, kaynak: 'eq.google', select: '*' }) : [];
    let hata = null;
    const out = await Promise.all(rows.map((l) => canli(env, l).catch((e) => { hata = e.message; return null; })));
    return json({ rows: out.filter(Boolean), hata });
  }
  if (path === '/api/ara' && m === 'POST') {
    const sehir = sehirYaz(b.sehir), sektor = sektorYaz(b.sektor), adet = Math.min(200, Math.max(1, parseInt(b.adet, 10) || 50));
    if (!sehir || !sektor) throw new HttpError(400, 'Şehir ve sektör yazın');
    const n8n = b.kaynak === 'n8n';
    const bulunan = n8n ? await n8nAra(env, { sehir, sektor, adet }) : await googleAra(env, { sehir, sektor, adet });
    const cid = await kampanya(env, sehir, sektor, { hedef_adet: adet, son_arama_at: new Date().toISOString() });
    let satirlar;
    if (n8n) { const km = new Map([[`${sehir}|${sektor}`, cid]]); satirlar = []; for (const r of bulunan) { const s = await disSatir(env, r, 'n8n', { sehir, sektor }, km); if (s) satirlar.push(s); } }
    else satirlar = bulunan.map((g) => ({ kaynak: 'google', campaign_id: cid, place_id: g.place_id, sehir, sektor, _tel: g.telefon }));   // ad, telefon vb. yazılmaz
    const r = await ekle(env, satirlar);
    return json({ bulunan: bulunan.length, eklenen: r.eklenen.length, sehir, sektor });
  }
  if (path === '/api/ice-aktar' && m === 'POST') {
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length || rows.length > 1000) throw new HttpError(400, 'Dosyada 1 ile 1000 arasında satır olmalı');
    const km = new Map(), v = { sehir: sehirYaz(b.sehir), sektor: sektorYaz(b.sektor) }, sat = [];
    let eksik = 0;
    for (const r of rows) { const s = await disSatir(env, r || {}, 'csv', v, km); if (s) sat.push(s); else eksik++; }
    const r = await ekle(env, sat);
    return json({ eklenen: r.eklenen.length, tekrar: r.atlanan, eksik });
  }
  if (path === '/api/ornek' && m === 'POST') { const r = await ornekYukle(env); return json({ eklenen: r.eklenen.length }); }
  if (path === '/api/ornek' && m === 'DELETE') { await db.remove(env, 'leads', { kaynak: 'eq.ornek' }); return json({ ok: true }); }

  const lm = /^\/api\/leads\/([0-9a-f-]{36})(?:\/(analiz|gonder|geri-al))?$/.exec(path);
  if (lm) {
    const l = await db.one(env, 'leads', { id: `eq.${lm[1]}`, select: '*' });
    if (!l) throw new HttpError(404, 'İşletme bulunamadı');
    if (!lm[2] && m === 'PATCH') return json(await duzenle(env, l, b));
    if (lm[2] === 'gonder' && m === 'POST') return json(await gonder(env, user, l, b));
    if (lm[2] === 'analiz' && m === 'POST') {
      if (l.gonderildi_at || l.durum === 'ret') throw new HttpError(409, 'Mesaj gönderilmiş ya da kara listedeki işletme yeniden analiz edilmez');
      if (l.kaynak === 'ornek') return json(l);
      const c = await canli(env, l), s = degerlendir(c, await siteKontrol(env, c.web_sitesi));
      if (!c.telefon) s.bulgular.push('Telefon numarası yok');
      const y = (await db.update(env, 'leads', { id: `eq.${l.id}` }, { ...s, ...(l.durum === 'yeni' ? { durum: 'analiz_edildi' } : {}) }))[0];
      return json({ ...c, ...s, durum: y.durum });
    }
    if (lm[2] === 'geri-al' && m === 'POST') {
      const g = await db.one(env, 'message_logs', { lead_id: `eq.${l.id}`, durum: 'neq.hata', order: 'id.desc', select: '*' });
      if (!g || g.mod !== 'wa_link') throw new HttpError(409, 'Geri alınacak gönderim yok');
      if (Date.now() - new Date(g.created_at) > 864e5) throw new HttpError(409, 'Bir günden eski gönderim geri alınamaz');
      await db.rpc(env, 'or_gonderim_geri', { p_log: g.id, p_hata: 'Kullanıcı göndermediğini bildirdi' });
      return json({ ok: true });
    }
  }
  if (path === '/api/ayarlar' && m === 'POST') {
    const p = { updated_at: new Date().toISOString() };
    if ('gunluk_kota' in b) { p.gunluk_kota = parseInt(b.gunluk_kota, 10); if (!(p.gunluk_kota >= 1 && p.gunluk_kota <= 10)) throw new HttpError(400, 'Günlük kota 1 ile 10 arasında olmalı'); }
    if ('mesaj_sablonu' in b) {
      p.mesaj_sablonu = String(b.mesaj_sablonu).trim();
      const s = mesajDenetle(doldur(p.mesaj_sablonu, { isletme_adi: 'Deneme', sehir: 'Adana', tespit: 'deneme' }));
      if (s) throw new HttpError(400, s);
    }
    if ('gonderim_modu' in b) {
      if (!['wa_link', 'cloud_api', 'n8n'].includes(b.gonderim_modu)) throw new HttpError(400, 'Gönderim modu hatalı');
      if (b.gonderim_modu !== 'wa_link' && !hazir(env)[b.gonderim_modu]) throw new HttpError(409, 'Önce bu modun bağlantı bilgilerini kaydedin');
      p.gonderim_modu = b.gonderim_modu;
    }
    return json((await db.update(env, 'settings', { id: 'eq.1' }, p))[0]);
  }
  if (path === '/api/anahtarlar' && m === 'POST') {
    const rows = [];
    for (const k of Object.keys(GIZLI)) {
      const v = String(b[k] || '').trim();
      if (!v) continue;
      if (/\s/.test(v) || v.length > 1000) throw new HttpError(400, 'Anahtarda boşluk olamaz');
      if (/_url$/.test(k) && (!/^https:\/\//.test(v) || !guvenliUrl(v))) throw new HttpError(400, 'Webhook adresi https:// ile başlayan açık bir alan adı olmalı');
      if (k === 'wa_phone_id' && !/^\d{6,20}$/.test(v)) throw new HttpError(400, 'Telefon numarası kimliği yalnızca rakamdır');
      env.gizli[k] = v;
      if (k === 'google_key') await googleDene(env);
      rows.push({ key: `or_${k}_enc`, value: await encrypt(env.APP_SECRET, v) });
    }
    if (!rows.length) throw new HttpError(400, 'Kaydedilecek bilgi yok');
    await db.upsert(env, 'wpf_settings', rows, 'key');
    return json({ ok: true, hazir: hazir(env) });
  }
  throw new HttpError(404, 'Bulunamadı');
}

export async function handle(request, hamEnv) {
  const env = ortam(hamEnv), url = new URL(request.url), at = url.pathname.indexOf('/api/');
  const path = (at >= 0 ? url.pathname.slice(at) : url.pathname).replace(/\/+$/, ''), h = cors(request, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (path === '/api/health') return json({ ok: true }, 200, h);
  try {
    await ayarlariYukle(env);
    const res = await route(request, env, url, path);
    for (const [k, v] of Object.entries(h)) res.headers.set(k, v);
    return res;
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status >= 500) console.error(path, e.message);
    return json({ error: status === 500 ? 'Beklenmeyen hata' : e.message }, status, h);
  }
}
if (globalThis.Deno) Deno.serve((r) => handle(r, Deno.env.toObject()));
