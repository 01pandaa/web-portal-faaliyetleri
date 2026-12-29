// @ts-nocheck
// Lead Outreach API — kaynak.ts: Google Places (New) ve n8n üzerinden işletme bulma
import { HttpError, telefonDuzelt } from './ortak.ts';

const ALANLAR = ['id', 'displayName', 'formattedAddress', 'addressComponents', 'nationalPhoneNumber', 'websiteUri', 'rating', 'userRatingCount', 'googleMapsUri', 'businessStatus'];

async function google(env, path, init, mask) {
  if (!env.gizli.google_key) throw new HttpError(409, 'Google Places API anahtarı girilmemiş (Ayarlar). Şimdilik örnek veri ya da CSV kullanabilirsiniz.');
  const res = await fetch(`https://places.googleapis.com/v1/${path}`, { ...init, signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.gizli.google_key, 'X-Goog-FieldMask': mask } });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `Google Places: ${d.error?.message || res.status}`);
  return d;
}
/** Google yanıtı → panelin biçimi. Bu nesne yalnızca yanıtta döner, veritabanına yazılmaz. */
export function googleCevir(p) {
  const ilce = (p.addressComponents || []).find((c) => (c.types || []).includes('administrative_area_level_2'));
  return { place_id: p.id, isletme_adi: p.displayName?.text || null, ilce: ilce?.longText || null, adres: p.formattedAddress || null,
    telefon: telefonDuzelt(p.nationalPhoneNumber), web_sitesi: p.websiteUri || null, puan: p.rating ?? null, yorum_sayisi: p.userRatingCount ?? 0,
    maps_url: p.googleMapsUri || null, kapali: !!p.businessStatus && p.businessStatus !== 'OPERATIONAL' };
}
/** Bir arama en çok 60 sonuç verir (3 sayfa × 20); Google'ın sınırıdır */
export async function googleAra(env, { sehir, sektor, adet }) {
  const out = [];
  let pageToken;
  do {
    const d = await google(env, 'places:searchText', { method: 'POST', body: JSON.stringify({
      textQuery: `${sektor} ${sehir}`, languageCode: 'tr', regionCode: 'TR', pageSize: 20, ...(pageToken ? { pageToken } : {}) }) },
    [...ALANLAR.map((a) => `places.${a}`), 'nextPageToken'].join(','));
    out.push(...(d.places || []).map(googleCevir));
    pageToken = d.nextPageToken;
  } while (pageToken && out.length < Math.min(adet, 60));
  return out.filter((p) => !p.kapali).slice(0, adet);
}
export const googleDetay = async (env, placeId) =>
  googleCevir(await google(env, `places/${encodeURIComponent(placeId)}?languageCode=tr&regionCode=TR`, {}, ALANLAR.join(',')));
/** Anahtar denemesi: yalnızca kimlik istenir */
export const googleDene = (env) => google(env, 'places:searchText', { method: 'POST', body: JSON.stringify({ textQuery: 'Adana', pageSize: 1 }) }, 'places.id');

export async function n8nAra(env, istek) {
  if (!env.gizli.n8n_lead_url) throw new HttpError(409, 'n8n arama webhook adresi girilmemiş (Ayarlar).');
  const res = await fetch(env.gizli.n8n_lead_url, { method: 'POST', body: JSON.stringify(istek), signal: AbortSignal.timeout(60000),
    headers: { 'Content-Type': 'application/json', 'x-webhook-secret': env.gizli.n8n_secret || '' } });
  const d = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(502, `n8n yanıtı: ${res.status}`);
  const rows = Array.isArray(d) ? d : d?.leads;
  if (!Array.isArray(rows)) throw new HttpError(502, 'n8n yanıtı işletme listesi içermiyor');
  return rows.slice(0, istek.adet);
}
