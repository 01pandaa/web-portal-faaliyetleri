// @ts-nocheck
// Web Portal Faaliyetleri — Sosyal Medya Paneli API (Supabase Edge Function "sosyal-medya")
// "Verify JWT" KAPALI olmalıdır: OAuth dönüşü ve cron oturumsuz gelir; diğer uçlar oturumu kod içinde doğrular.
//
//  Herkese açık : GET  /api/health
//                 GET  /api/oauth/{meta|google|tiktok|linkedin}/callback   (platform girişinden dönüş)
//                 POST /api/cron                     (pg_cron; x-cron-key ile korunur)
//  Oturumlu     : GET  /api/config                   (ajans) platform kurulum durumu
//                 POST /api/config/{meta|google|tiktok|linkedin} (ajans) platform uygulama kimliği + gizli anahtarı
//                 POST /api/connect/{meta|youtube|tiktok|linkedin} (ajans) platform giriş adresi
//                 POST /api/accounts/:id/sync        hesabın ölçümlerini şimdi güncelle
//                 DELETE /api/accounts/:id           hesabın bağlantısını kaldır
//                 POST /api/posts/:id/publish        gönderiyi şimdi yayınla

import { HttpError, GraphError, json, encrypt, signState } from './util.ts';
import { db } from './db.ts';
import { resolveEnv, loadSettings, metaSecret, metaRedirect, panelCors, requireUser, isAgency, requireAgency } from './env.ts';
import { META_SCOPES, graph, metaLoginUrl, metaCallback } from './meta.ts';
import { syncAccount } from './sync.ts';
import { processQueue, cron } from './queue.ts';
import { GOOGLE_SCOPES, googleRedirect, googleCallback } from './youtube.ts';
import { TIKTOK_SCOPES, tiktokRedirect, tiktokToken, tiktokCallback } from './tiktok.ts';
import { LINKEDIN_SCOPES, linkedinRedirect, linkedinCallback } from './linkedin.ts';

// ===================================================================== yönlendirme
async function ownedAccount(env, user, id) {
  const acc = await db.one(env, 'sm_accounts', { id: `eq.${id}`, select: '*' });
  if (!acc || (!isAgency(user) && acc.user_id !== user.id)) throw new HttpError(404, 'Hesap bulunamadı');
  return acc;
}

async function route(request, env, url, path) {
  const m = request.method;
  if (path === '/api/health') {
    return json({ ok: !!env.APP_SECRET, meta_configured: !!(env.META_APP_ID && env.META_APP_SECRET_ENC), graph_version: env.GRAPH_VERSION, meta_redirect_uri: metaRedirect(env) });
  }
  if (!env.APP_SECRET) throw new HttpError(503, 'Kurulum tamamlanmamış (wpf_settings.app_secret yok)');
  if (path === '/api/cron' && m === 'POST') return cron(request, env);
  if (path === '/api/oauth/meta/callback' && m === 'GET') return metaCallback(url, env);
  if (path === '/api/oauth/google/callback' && m === 'GET') return googleCallback(url, env);
  if (path === '/api/oauth/tiktok/callback' && m === 'GET') return tiktokCallback(url, env);
  if (path === '/api/oauth/linkedin/callback' && m === 'GET') return linkedinCallback(url, env);

  const user = await requireUser(request, env);
  const body = m === 'GET' || m === 'DELETE' ? {} : await request.json().catch(() => ({}));

  const acc = /^\/api\/accounts\/([0-9a-f-]{36})(\/sync)?$/.exec(path);
  if (acc) {
    const account = await ownedAccount(env, user, acc[1]);
    if (acc[2] && m === 'POST') return json(await syncAccount(env, account, 30));
    if (!acc[2] && m === 'DELETE') { await db.remove(env, 'sm_accounts', { id: `eq.${account.id}` }); return json({ ok: true }); }
  }

  const pub = /^\/api\/posts\/([0-9a-f-]{36})\/publish$/.exec(path);
  if (pub && m === 'POST') {
    const post = await db.one(env, 'sm_posts', { id: `eq.${pub[1]}`, select: 'id,user_id,status' });
    if (!post || (!isAgency(user) && post.user_id !== user.id)) throw new HttpError(404, 'Gönderi bulunamadı');
    if (!['draft', 'scheduled', 'failed', 'partial'].includes(post.status)) throw new HttpError(409, 'Bu gönderi zaten yayınlanıyor ya da yayınlandı');
    await db.update(env, 'sm_post_targets', { post_id: `eq.${post.id}`, status: 'eq.failed' }, { status: 'pending', error: null, container_id: null, attempts: 0 });
    await db.update(env, 'sm_posts', { id: `eq.${post.id}` }, { status: 'scheduled', scheduled_at: new Date().toISOString() });
    await processQueue(env, post.id);
    return json(await db.one(env, 'sm_posts', { id: `eq.${post.id}`, select: 'id,status,targets:sm_post_targets(account_id,status,error,permalink)' }));
  }

  requireAgency(user);
  if (path === '/api/config' && m === 'GET') {
    return json({
      meta: { configured: !!(env.META_APP_ID && env.META_APP_SECRET_ENC), app_id: env.META_APP_ID, redirect_uri: metaRedirect(env), scopes: META_SCOPES },
      google: { configured: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET_ENC), app_id: env.GOOGLE_CLIENT_ID, redirect_uri: googleRedirect(env), scopes: GOOGLE_SCOPES },
      tiktok: { configured: !!(env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET_ENC), app_id: env.TIKTOK_CLIENT_KEY, redirect_uri: tiktokRedirect(env), scopes: TIKTOK_SCOPES },
      linkedin: { configured: !!(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET_ENC), app_id: env.LINKEDIN_CLIENT_ID, redirect_uri: linkedinRedirect(env), scopes: LINKEDIN_SCOPES },
    });
  }
  if (path === '/api/config/meta' && m === 'POST') {
    const appId = String(body.app_id || '').trim(), secret = String(body.app_secret || '').trim();
    if (!/^\d{6,20}$/.test(appId)) throw new HttpError(400, 'Uygulama kimliği yalnızca rakamlardan oluşur');
    if (!/^[0-9a-f]{20,64}$/i.test(secret)) throw new HttpError(400, 'Uygulama gizli anahtarı hatalı görünüyor');
    // Bilgileri Meta'ya doğrulat: geçerliyse uygulama belirteci döner
    try { await graph(env, '/oauth/access_token', { params: { client_id: appId, client_secret: secret, grant_type: 'client_credentials' } }); }
    catch (e) { throw new HttpError(400, `Meta bu bilgileri kabul etmedi: ${e.message}`); }
    await db.upsert(env, 'wpf_settings', [
      { key: 'sm_meta_app_id', value: appId },
      { key: 'sm_meta_app_secret_enc', value: await encrypt(env.APP_SECRET, secret) },
    ], 'key');
    return json({ ok: true });
  }
  if (path === '/api/config/google' && m === 'POST') {
    const id = String(body.app_id || '').trim(), secret = String(body.app_secret || '').trim();
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) throw new HttpError(400, 'İstemci kimliği “….apps.googleusercontent.com” ile biter');
    if (secret.length < 10 || /\s/.test(secret)) throw new HttpError(400, 'İstemci gizli anahtarı hatalı görünüyor');
    await db.upsert(env, 'wpf_settings', [
      { key: 'sm_google_client_id', value: id },
      { key: 'sm_google_client_secret_enc', value: await encrypt(env.APP_SECRET, secret) },
    ], 'key');
    return json({ ok: true });
  }
  if (path === '/api/config/tiktok' && m === 'POST') {
    const key = String(body.app_id || '').trim(), secret = String(body.app_secret || '').trim();
    if (!/^[A-Za-z0-9]{8,40}$/.test(key)) throw new HttpError(400, 'İstemci anahtarı (Client key) hatalı görünüyor');
    if (secret.length < 10 || /\s/.test(secret)) throw new HttpError(400, 'İstemci gizli anahtarı hatalı görünüyor');
    // Bilgileri TikTok'a doğrulat: geçerliyse uygulama belirteci döner
    try { await tiktokToken(env, { grant_type: 'client_credentials' }, { key, secret }); }
    catch (e) { throw new HttpError(400, `TikTok bu bilgileri kabul etmedi: ${e.message}`); }
    await db.upsert(env, 'wpf_settings', [
      { key: 'sm_tiktok_client_key', value: key },
      { key: 'sm_tiktok_client_secret_enc', value: await encrypt(env.APP_SECRET, secret) },
    ], 'key');
    return json({ ok: true });
  }
  if (path === '/api/config/linkedin' && m === 'POST') {
    const id = String(body.app_id || '').trim(), secret = String(body.app_secret || '').trim();
    if (!/^[A-Za-z0-9]{8,30}$/.test(id)) throw new HttpError(400, 'İstemci kimliği (Client ID) hatalı görünüyor');
    if (secret.length < 10 || /\s/.test(secret)) throw new HttpError(400, 'İstemci gizli anahtarı hatalı görünüyor');
    await db.upsert(env, 'wpf_settings', [
      { key: 'sm_linkedin_client_id', value: id },
      { key: 'sm_linkedin_client_secret_enc', value: await encrypt(env.APP_SECRET, secret) },
    ], 'key');
    return json({ ok: true });
  }
  if (path === '/api/connect/linkedin' && m === 'POST') {
    if (!env.LINKEDIN_CLIENT_ID || !env.LINKEDIN_CLIENT_SECRET_ENC) throw new HttpError(409, 'LinkedIn uygulama bilgileri henüz girilmedi.');
    const u = new URL('https://www.linkedin.com/oauth/v2/authorization');
    u.search = new URLSearchParams({ response_type: 'code', client_id: env.LINKEDIN_CLIENT_ID, redirect_uri: linkedinRedirect(env), scope: LINKEDIN_SCOPES.join(' '),
      state: await signState(env.APP_SECRET, { u: user.id }) }).toString();
    return json({ url: u.toString() });
  }
  if (path === '/api/connect/youtube' && m === 'POST') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET_ENC) throw new HttpError(409, 'Google uygulama bilgileri henüz girilmedi.');
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: googleRedirect(env), response_type: 'code', scope: GOOGLE_SCOPES.join(' '),
      access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: await signState(env.APP_SECRET, { u: user.id }) }).toString();
    return json({ url: u.toString() });
  }
  if (path === '/api/connect/tiktok' && m === 'POST') {
    if (!env.TIKTOK_CLIENT_KEY || !env.TIKTOK_CLIENT_SECRET_ENC) throw new HttpError(409, 'TikTok uygulama bilgileri henüz girilmedi.');
    const u = new URL('https://www.tiktok.com/v2/auth/authorize/');
    u.search = new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY, redirect_uri: tiktokRedirect(env), response_type: 'code', scope: TIKTOK_SCOPES.join(','),
      state: await signState(env.APP_SECRET, { u: user.id }) }).toString();
    return json({ url: u.toString() });
  }
  if (path === '/api/connect/meta' && m === 'POST') {
    await metaSecret(env);
    return json({ url: metaLoginUrl(env, await signState(env.APP_SECRET, { u: user.id })) });
  }
  throw new HttpError(404, 'Bulunamadı');
}

Deno.serve(async (request) => {
  const env = resolveEnv(Deno.env.toObject());
  const url = new URL(request.url);
  const at = url.pathname.indexOf('/api/');
  const path = (at >= 0 ? url.pathname.slice(at) : url.pathname).replace(/\/+$/, '');
  const cors = panelCors(request, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  try {
    await loadSettings(env);
    const res = await route(request, env, url, path);
    if (res.status >= 300 && res.status < 400) return res;   // yönlendirme yanıtının başlıkları değiştirilemez
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  } catch (e) {
    const status = e instanceof HttpError ? e.status : e instanceof GraphError ? 502 : 500;
    if (status >= 500) console.error(path, e.stack || e.message);
    return json({ error: e.message || 'Beklenmeyen hata' }, status, cors);
  }
});
