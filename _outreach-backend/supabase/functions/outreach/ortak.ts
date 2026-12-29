// @ts-nocheck
// Lead Outreach API — ortak.ts: hata/yanıt yardımcıları, şifreleme, veritabanı, ayarlar, yetki
export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function aesKey(secret) {
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`aes:${secret}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** AES-256-GCM → "iv.ciphertext" (diğer panellerle aynı biçim ve aynı anahtar) */
export async function encrypt(secret, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${b64(iv)}.${b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain)))}`;
}
async function decrypt(secret, token) {
  const [iv, ct] = String(token).split('.');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(secret), unb64(ct)));
}
/** Telefonun geri çevrilemeyen özeti: numarayı saklamadan tekilleştirme ve kara liste */
export async function telefonOzet(env, tel) {
  if (!tel) return null;
  const key = await crypto.subtle.importKey('raw', enc.encode(env.APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(`or-tel:${tel}`)));
}
/** "0545 194 40 26", "+90 545…" → "5451944026"; geçersizse null */
export function telefonDuzelt(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0090')) d = d.slice(4);
  else if (d.length === 12 && d.startsWith('90')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[2-5]\d{9}$/.test(d) ? d : null;
}

// ------------------------------------------------------------ veritabanı (PostgREST, service anahtarıyla)
async function istek(env, path, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { apikey: env.SERVICE_KEY, Authorization: `Bearer ${env.SERVICE_KEY}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) } });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (data?.code === 'P0001') throw new HttpError(409, data.message);          // SQL kurallarının Türkçe mesajı
    if (data?.code === '23505') throw new HttpError(409, 'Bu telefon numarası ya da işletme listede zaten var');
    throw new HttpError(502, `Veritabanı hatası: ${data?.message || res.statusText}`);
  }
  return { data, total: Number((res.headers.get('content-range') || '').split('/')[1]) || 0 };
}
const qs = (p) => { const s = new URLSearchParams(p).toString(); return s ? `?${s}` : ''; };
export const db = {
  select: async (env, t, p = {}) => (await istek(env, t + qs(p))).data,
  one: async (env, t, p) => (await istek(env, t + qs({ ...p, limit: 1 }))).data[0] || null,
  sayfa: (env, t, p) => istek(env, t + qs(p), { prefer: 'count=exact' }),
  insert: async (env, t, rows) => (await istek(env, t, { method: 'POST', body: rows, prefer: 'return=representation' })).data,
  upsert: async (env, t, rows, k) => (await istek(env, t + qs({ on_conflict: k }), { method: 'POST', body: rows, prefer: 'resolution=merge-duplicates,return=representation' })).data,
  update: async (env, t, p, patch) => (await istek(env, t + qs(p), { method: 'PATCH', body: patch, prefer: 'return=representation' })).data,
  remove: (env, t, p) => istek(env, t + qs(p), { method: 'DELETE' }),
  rpc: async (env, fn, args = {}) => (await istek(env, `rpc/${fn}`, { method: 'POST', body: args })).data,
};

// ------------------------------------------------------------ ayarlar
// Gizli bilgiler: önce Edge Function secret'ı (ortam değişkeni), yoksa wpf_settings içindeki şifreli değer
export const GIZLI = {
  google_key: 'GOOGLE_PLACES_API_KEY', wa_token: 'WHATSAPP_TOKEN', wa_phone_id: 'WHATSAPP_PHONE_NUMBER_ID',
  wa_template: 'WHATSAPP_TEMPLATE_NAME', wa_lang: 'WHATSAPP_TEMPLATE_LANG',
  n8n_lead_url: 'N8N_LEAD_WEBHOOK_URL', n8n_send_url: 'N8N_SEND_WEBHOOK_URL', n8n_secret: 'N8N_WEBHOOK_SECRET',
};
export function ortam(e) {
  let key = e.SUPABASE_SECRET_KEY || '';
  try { const k = JSON.parse(e.SUPABASE_SECRET_KEYS || '{}'); key = k.default || Object.values(k)[0] || key; } catch { /* yoksay */ }
  return { SUPABASE_URL: String(e.SUPABASE_URL || '').replace(/\/+$/, ''), SERVICE_KEY: key || e.SUPABASE_SERVICE_ROLE_KEY,
    PANEL_ORIGINS: e.PANEL_ORIGINS || 'https://www.webportalfaaliyetleri.com,https://webportalfaaliyetleri.com', ham: e, gizli: {} };
}
export async function ayarlariYukle(env) {
  const rows = await db.select(env, 'wpf_settings', { key: `in.(app_secret,${Object.keys(GIZLI).map((k) => `or_${k}_enc`).join(',')})`, select: 'key,value' });
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  env.APP_SECRET = s.app_secret;
  if (!env.APP_SECRET) throw new HttpError(503, 'Kurulum tamamlanmamış (wpf_settings.app_secret yok)');
  for (const [k, ad] of Object.entries(GIZLI)) {
    const v = s[`or_${k}_enc`];
    env.gizli[k] = env.ham[ad] || (v ? await decrypt(env.APP_SECRET, v) : null);
  }
}
export const hazir = (env) => ({
  google: !!env.gizli.google_key, n8n_lead: !!env.gizli.n8n_lead_url,
  cloud_api: !!(env.gizli.wa_token && env.gizli.wa_phone_id && env.gizli.wa_template), n8n: !!env.gizli.n8n_send_url });

// ------------------------------------------------------------ yetki
export function cors(request, env) {
  const o = request.headers.get('Origin');
  if (!o || !env.PANEL_ORIGINS.split(',').map((s) => s.trim()).includes(o)) return {};
  return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
/** Yalnızca etkin ajans yöneticisi; müşteri hesapları bu panele giremez */
export async function yonetici(request, env) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) throw new HttpError(401, 'Oturum gerekli');
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SERVICE_KEY, Authorization: `Bearer ${m[1]}` } });
  const au = res.ok ? await res.json() : null;
  if (!au?.id) throw new HttpError(401, 'Oturum süresi doldu; yeniden giriş yapın');
  const u = await db.one(env, 'users', { id: `eq.${au.id}`, select: 'id,role,is_active' });
  if (!u?.is_active || u.role !== 'agency_admin') throw new HttpError(403, 'Bu panel yalnızca ajans yöneticisine açıktır');
  return u;
}
