// @ts-nocheck
// Lead Outreach API — analiz.ts: site kontrolü, fırsat skoru, mesaj
export const ETIKET = { web_gbp: 'Web Sitesi + GBP Paketi', yenileme: 'Yenileme + Dönüşüm Paketi', ads_cagri: 'Google Ads + Çağrı Paketi', dusuk: 'Düşük öncelik' };

/** Yalnızca herkese açık alan adları: IP, localhost ve iç ağ adreslerine istek atılmaz */
export function guvenliUrl(v) {
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    const h = u.hostname.toLowerCase();
    if (!/^https?:$/.test(u.protocol) || u.port || u.username) return null;
    if (!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(h) || /\.(local|internal|localhost|lan|home|arpa)$/.test(h)) return null;
    return u;
  } catch { return null; }
}
async function getir(url) {
  let u = url;
  for (let i = 0; i < 5; i++) {
    const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36', 'Accept-Language': 'tr' } });
    const yer = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!yer) {
      const r = res.body?.getReader(), parca = []; let n = 0;
      while (r && n < 800000) { const { done, value } = await r.read(); if (done) break; parca.push(value); n += value.length; }
      r?.cancel().catch(() => {});
      return { status: res.status, https: u.protocol === 'https:', html: await new Blob(parca).text() };
    }
    await res.body?.cancel().catch(() => {});
    u = guvenliUrl(new URL(yer, u).toString());
    if (!u) throw new Error('güvensiz yönlendirme');
  }
  throw new Error('çok fazla yönlendirme');
}
const SOSYAL = /(^|\.)(instagram|facebook|linktr|wa|whatsapp|tiktok|sahibinden|google|goo)\.[a-z]+$/;

export async function siteKontrol(env, adres) {
  const u = adres && guvenliUrl(adres);
  if (!u || SOSYAL.test(u.hostname)) return { var: false };
  const s = { var: true };
  const https = new URL(u); https.protocol = 'https:';
  let y;
  try { y = await getir(https); } catch {
    const http = new URL(u); http.protocol = 'http:';
    try { y = await getir(http); if (!y.https) s.ssl_yok = true; } catch { return { ...s, acilmadi: true }; }
  }
  if (!y.https) s.ssl_yok = true;
  // 403/429/503 çoğu zaman bot korumasıdır; siteyi kusurlu saymayız
  if ([401, 403, 429, 503].includes(y.status)) return { ...s, okunamadi: true };
  if (y.status >= 400) return { ...s, acilmadi: true };
  const h = y.html;
  s.mobil_yok = !/<meta[^>]+name=["']?viewport/i.test(h);
  s.buton_yok = !/href=["']?\s*tel:/i.test(h) && !/wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//i.test(h);
  s.ads_etiketi = /\bAW-\d{6,}/.test(h);
  s.mobil_hiz = await mobilHiz(env, u);
  return s;
}
/** PageSpeed mobil puanı (0-100). Anahtar yoksa ya da yanıt gelmezse null: hız hakkında yorum yapılmaz */
async function mobilHiz(env, u) {
  if (!env.gizli.google_key) return null;
  try {
    const p = new URLSearchParams({ url: u.toString(), strategy: 'mobile', category: 'performance', key: env.gizli.google_key });
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${p}`, { signal: AbortSignal.timeout(50000) });
    const v = res.ok ? (await res.json()).lighthouseResult?.categories?.performance?.score : null;
    return typeof v === 'number' ? Math.round(v * 100) : null;
  } catch { return null; }
}

/** Kontrol sonucu → skor, etiket, bulgular ve mesajdaki {tespit_edilen_eksik} */
export function degerlendir({ puan, yorum_sayisi }, site) {
  const guclu = Number(puan) >= 4.2 && Number(yorum_sayisi) >= 15;
  const b = [], t = [];
  if (!site.var) {
    b.push('Web sitesi yok');
    return { etiket: 'web_gbp', firsat_skoru: guclu ? 95 : 85, bulgular: b, tespit: 'Google profilinizde web sitesi bağlantısı görünmüyor' };
  }
  const ekle = (bulgu, cumle) => { b.push(bulgu); t.push(cumle); };
  if (site.acilmadi) ekle('Web sitesi açılmadı (göndermeden önce elle kontrol edin)', 'web siteniz denediğimizde açılmadı');
  if (site.ssl_yok) ekle('SSL (https) yok', 'web siteniz güvenli bağlantı (https) kullanmıyor');
  if (site.mobil_yok) ekle('Mobil uyum ayarı yok', 'web siteniz telefonda küçük görünüyor');
  if (typeof site.mobil_hiz === 'number' && site.mobil_hiz < 50) ekle(`Mobil hız puanı düşük (${site.mobil_hiz}/100)`, 'web siteniz telefonda yavaş açılıyor');
  if (site.buton_yok) ekle('Arama / WhatsApp butonu bulunamadı', 'web sitenizde tek dokunuşla arama ya da WhatsApp butonu göremedim');
  const adet = b.length;
  if (site.ads_etiketi) b.push('Sitede Google Ads etiketi var; reklam veriyor olabilir');
  if (site.okunamadi) b.push('Site otomatik kontrolü engelledi; elle bakın');
  if (adet) return { etiket: 'yenileme', firsat_skoru: Math.min(90, 45 + adet * 12 + (guclu ? 6 : 0)), bulgular: b, tespit: t.slice(0, 2).join('; ') };
  if (guclu && !site.ads_etiketi) {
    return { etiket: 'ads_cagri', firsat_skoru: 65, bulgular: [...b, `Güçlü profil: ${puan} puan, ${yorum_sayisi} yorum`],
      tespit: 'yorumlarınız güçlü, bunu daha çok aramaya dönüştürme imkânı var' };
  }
  return { etiket: 'dusuk', firsat_skoru: 25, bulgular: b.length ? b : ['Belirgin eksik bulunmadı'], tespit: 'Google görünürlüğünüzü artıracak birkaç küçük not' };
}

export const doldur = (sablon, l) => String(sablon).replaceAll('{isletme_adi}', () => l.isletme_adi || '').replaceAll('{sehir}', () => l.sehir || '')
  .replaceAll('{tespit_edilen_eksik}', () => l.tespit || '');

const YASAK = [[/garanti/i, 'garanti'], [/(birinci|1\.|ilk)\s*s[ıi]ra/i, 'birinci sıra / ilk sıra'], [/(%\s*100|100\s*%|yüzde yüz)/i, '%100'],
  [/kesin\s*(sonuç|müşteri|kazanç)/i, 'kesin sonuç'], [/en\s*ucuz/i, 'en ucuz']];
export function mesajDenetle(metin) {
  const m = String(metin || '').trim();
  if (m.length < 20) return 'Mesaj çok kısa';
  if (m.length > 1000) return 'Mesaj en çok 1000 karakter olabilir';
  const y = YASAK.find(([re]) => re.test(m.toLocaleLowerCase('tr')));
  if (y) return `Mesajda abartılı vaat var: “${y[1]}”. Bu ifadeyi çıkarın.`;
  const yer = /\{[a-z_]+\}/.exec(m);
  return yer ? `Doldurulmamış alan var: ${yer[0]}` : null;
}
