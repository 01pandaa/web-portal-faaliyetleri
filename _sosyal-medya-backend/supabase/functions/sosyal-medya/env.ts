// @ts-nocheck
// Sosyal Medya Paneli API — env.ts (giriş dosyası: index.ts)
import { HttpError, decrypt } from './util.ts';
import { db } from './db.ts';
import { cron } from './queue.ts';

// ===================================================================== ortam ve ayarlar
export function resolveEnv(e) {
  const base = String(e.SUPABASE_URL || '').replace(/\/+$/, '');
  let secretKey = e.SUPABASE_SECRET_KEY || '';
  try {
    const keys = JSON.parse(e.SUPABASE_SECRET_KEYS || '{}');
    secretKey = keys.default || Object.values(keys)[0] || secretKey;
  } catch { /* yoksay */ }
  return {
    SUPABASE_URL: base,
    SERVICE_KEY: secretKey || e.SUPABASE_SERVICE_ROLE_KEY,
    API_BASE_URL: e.SM_API_BASE_URL || `${base}/functions/v1/sosyal-medya`,
    PANEL_URL: e.SM_PANEL_URL || 'https://www.webportalfaaliyetleri.com/sosyal-medya',
    PANEL_ORIGINS: e.PANEL_ORIGINS || 'https://www.webportalfaaliyetleri.com,https://webportalfaaliyetleri.com',
    GRAPH_VERSION: 'v25.0',
  };
}

/** Ayarlar wpf_settings tablosundan okunur: şifreleme anahtarı, cron anahtarı, Meta uygulama bilgileri */
export async function loadSettings(env) {
  const rows = await db.select(env, 'wpf_settings', {
    key: 'in.(app_secret,cron_key,sm_meta_app_id,sm_meta_app_secret_enc,sm_graph_version,sm_google_client_id,sm_google_client_secret_enc,sm_tiktok_client_key,sm_tiktok_client_secret_enc,sm_linkedin_client_id,sm_linkedin_client_secret_enc)', select: 'key,value' });
  const s = {};
  for (const r of rows || []) s[r.key] = r.value;
  env.APP_SECRET = s.app_secret || null;
  env.CRON_KEY = s.cron_key || null;
  env.META_APP_ID = s.sm_meta_app_id || null;
  env.META_APP_SECRET_ENC = s.sm_meta_app_secret_enc || null;
  env.GOOGLE_CLIENT_ID = s.sm_google_client_id || null;
  env.GOOGLE_CLIENT_SECRET_ENC = s.sm_google_client_secret_enc || null;
  env.TIKTOK_CLIENT_KEY = s.sm_tiktok_client_key || null;
  env.TIKTOK_CLIENT_SECRET_ENC = s.sm_tiktok_client_secret_enc || null;
  env.LINKEDIN_CLIENT_ID = s.sm_linkedin_client_id || null;
  env.LINKEDIN_CLIENT_SECRET_ENC = s.sm_linkedin_client_secret_enc || null;
  if (/^v\d+\.\d+$/.test(s.sm_graph_version || '')) env.GRAPH_VERSION = s.sm_graph_version;
}
export async function metaSecret(env) {
  if (!env.META_APP_ID || !env.META_APP_SECRET_ENC) throw new HttpError(409, 'Meta uygulama bilgileri henüz girilmedi (Hesaplar > Instagram ve Facebook kurulumu).');
  return decrypt(env.APP_SECRET, env.META_APP_SECRET_ENC);
}
export const metaRedirect = (env) => `${env.API_BASE_URL}/api/oauth/meta/callback`;

export function panelCors(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.PANEL_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export async function requireUser(request, env) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) throw new HttpError(401, 'Oturum gerekli');
  const au = await db.authUser(env, m[1]);
  if (!au || !au.id) throw new HttpError(401, 'Oturum süresi doldu; yeniden giriş yapın');
  const user = await db.one(env, 'users', { id: `eq.${au.id}`, select: 'id,email,role,is_active' });
  if (!user || !user.is_active) throw new HttpError(403, 'Bu hesap için panel yetkisi yok');
  return user;
}
export const isAgency = (u) => u.role === 'agency_admin';
export function requireAgency(u) { if (!isAgency(u)) throw new HttpError(403, 'Bu işlem yalnızca ajans yöneticisine açıktır'); }
