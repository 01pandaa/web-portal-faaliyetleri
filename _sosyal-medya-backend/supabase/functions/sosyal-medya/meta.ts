// @ts-nocheck
// Sosyal Medya Paneli API — meta.ts (giriş dosyası: index.ts)
import { HttpError, AuthExpired, GraphError, encrypt, decrypt, verifyState, int, pool } from './util.ts';
import { db } from './db.ts';
import { metaSecret, metaRedirect } from './env.ts';
import { syncAccount } from './sync.ts';
import { googleToken } from './youtube.ts';
import { tiktokToken } from './tiktok.ts';

// ===================================================================== Meta Graph API
export const META_SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_read_user_content', 'pages_manage_posts', 'read_insights',
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights', 'business_management',
];

export async function graph(env, path, { method = 'GET', params = {}, token } = {}) {
  const u = new URL(/^https?:/.test(path) ? path : `https://graph.facebook.com/${env.GRAPH_VERSION}${path}`);
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null) p.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (token) p.append('access_token', token);
  let init = { method };
  if (method === 'GET' || method === 'DELETE') { for (const [k, v] of p) u.searchParams.append(k, v); }
  else init.body = p;
  const res = await fetch(u, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error || {};
    throw new GraphError(e.error_user_msg || e.message || `Meta API hatası (${res.status})`, e.code, e.error_subcode);
  }
  return data;
}
/** Hata verirse null döner (tek bir ölçümün kaldırılmış olması tüm eşitlemeyi bozmasın) */
export async function graphSoft(env, path, opts, warnings) {
  try { return await graph(env, path, opts); }
  catch (e) { if (warnings) warnings.push(`${path.split('?')[0]}${opts && opts.params && opts.params.metric ? ` [${opts.params.metric}]` : ''}: ${e.message}`); return null; }
}
/** Belirteç geçersiz / izin kaldırılmış mı? */
export const isAuthError = (e) => e instanceof AuthExpired || (e instanceof GraphError && (e.code === 190 || e.code === 102));

export function metaLoginUrl(env, state) {
  const u = new URL(`https://www.facebook.com/${env.GRAPH_VERSION}/dialog/oauth`);
  u.searchParams.set('client_id', env.META_APP_ID);
  u.searchParams.set('redirect_uri', metaRedirect(env));
  u.searchParams.set('state', state);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', META_SCOPES.join(','));
  return u.toString();
}

/** Hesabın erişim belirtecini verir; YouTube ve TikTok'ta süresi dolmuşsa yenileme belirteciyle tazeler */
export async function accountToken(env, accountId, platform) {
  const row = await db.one(env, 'sm_account_tokens', { account_id: `eq.${accountId}`, select: 'token_enc,refresh_enc,expires_at' });
  if (!row) throw new HttpError(409, 'Hesabın erişim belirteci yok; hesabı yeniden bağlayın');
  const stale = row.expires_at && new Date(row.expires_at).getTime() < Date.now() + 60000;
  if (!stale || (platform !== 'youtube' && platform !== 'tiktok')) return decrypt(env.APP_SECRET, row.token_enc);
  if (!row.refresh_enc) throw new AuthExpired('Bağlantının süresi dolmuş; hesabı yeniden bağlayın');
  const refresh = await decrypt(env.APP_SECRET, row.refresh_enc);
  const tok = platform === 'youtube'
    ? await googleToken(env, { grant_type: 'refresh_token', refresh_token: refresh })
    : await tiktokToken(env, { grant_type: 'refresh_token', refresh_token: refresh });
  await saveTokens(env, accountId, tok);
  return tok.access_token;
}
/** OAuth yanıtındaki belirteçleri şifreleyip saklar (yenileme belirteci gelmediyse eskisi korunur) */
export async function saveTokens(env, accountId, tok) {
  const row = {
    account_id: accountId, token_enc: await encrypt(env.APP_SECRET, tok.access_token), updated_at: new Date().toISOString(),
    expires_at: tok.expires_in ? new Date(Date.now() + (Number(tok.expires_in) - 120) * 1000).toISOString() : null,
  };
  if (tok.refresh_token) row.refresh_enc = await encrypt(env.APP_SECRET, tok.refresh_token);
  await db.upsert(env, 'sm_account_tokens', [row], 'account_id');
}
/** İlk eşitlemeyi yanıtı bekletmeden arka planda çalıştırır */
export async function firstSync(env, accounts) {
  const job = pool(accounts, 2, (a) => syncAccount(env, a, 30).catch((e) => console.error('ilk eşitleme', a.id, e.message)));
  if (globalThis.EdgeRuntime && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(job); else await job;
}
export const panelBack = (env, q) => Response.redirect(`${env.PANEL_URL}/hesaplar.html?${new URLSearchParams(q)}`, 302);
/** Depodaki video dosyasını belleğe alır (en çok 50 MB) */
export async function fetchMedia(m) {
  const res = await fetch(m.url);
  if (!res.ok) throw new HttpError(400, 'Video dosyası depodan okunamadı');
  const type = (res.headers.get('content-type') || 'video/mp4').split(';')[0];
  return { buf: await res.arrayBuffer(), type: /^video\//.test(type) ? type : 'video/mp4' };
}

// --------------------------------------------------------------------- bağlantı (OAuth dönüşü)
export async function metaCallback(url, env) {
  const back = (q) => panelBack(env, q);
  try {
    if (url.searchParams.get('error')) return back({ hata: url.searchParams.get('error_description') || 'Facebook girişi iptal edildi' });
    const state = await verifyState(env.APP_SECRET, url.searchParams.get('state'));
    if (!state) return back({ hata: 'Bağlantı isteğinin süresi doldu; yeniden deneyin' });
    const code = url.searchParams.get('code');
    if (!code) return back({ hata: 'Facebook yetki kodu gelmedi' });
    const secret = await metaSecret(env);

    const short = await graph(env, '/oauth/access_token', { params: {
      client_id: env.META_APP_ID, client_secret: secret, redirect_uri: metaRedirect(env), code } });
    const long = await graph(env, '/oauth/access_token', { params: {
      grant_type: 'fb_exchange_token', client_id: env.META_APP_ID, client_secret: secret, fb_exchange_token: short.access_token } });

    // Kullanıcının yönettiği sayfalar ve onlara bağlı Instagram hesapları
    const pages = [];
    let next = '/me/accounts';
    let params = { fields: 'id,name,username,access_token,picture.type(large){url},followers_count,instagram_business_account{id,username,name,profile_picture_url,followers_count}', limit: 50 };
    for (let i = 0; next && i < 10; i++) {
      const r = await graph(env, next, { params, token: params ? long.access_token : undefined });
      pages.push(...(r.data || []));
      next = r.paging && r.paging.next ? r.paging.next : null;
      params = null; // sonraki sayfa adresi belirteci zaten içerir
    }
    if (!pages.length) return back({ hata: 'Bu Facebook hesabının yönettiği bir sayfa bulunamadı. Giriş penceresinde sayfalarınızı seçtiğinizden emin olun.' });

    const saved = [];
    for (const pg of pages) {
      if (!pg.access_token) continue;
      const tokenEnc = await encrypt(env.APP_SECRET, pg.access_token);
      const rows = [{
        user_id: state.u, platform: 'facebook', external_id: pg.id, parent_id: null, name: pg.name, username: pg.username || null,
        avatar_url: (pg.picture && pg.picture.data && pg.picture.data.url) || null, followers: int(pg.followers_count),
        status: 'connected', status_detail: null, connected_at: new Date().toISOString(),
      }];
      const ig = pg.instagram_business_account;
      if (ig && ig.id) rows.push({
        user_id: state.u, platform: 'instagram', external_id: ig.id, parent_id: pg.id, name: ig.name || ig.username || pg.name,
        username: ig.username || null, avatar_url: ig.profile_picture_url || null, followers: int(ig.followers_count),
        status: 'connected', status_detail: null, connected_at: new Date().toISOString(),
      });
      const accs = await db.upsert(env, 'sm_accounts', rows, 'platform,external_id');
      await db.upsert(env, 'sm_account_tokens', accs.map((a) => ({ account_id: a.id, token_enc: tokenEnc, updated_at: new Date().toISOString() })), 'account_id');
      saved.push(...accs);
    }
    if (!saved.length) return back({ hata: 'Sayfalar için erişim izni alınamadı' });

    // İlk veri: son 30 gün. Yanıtı bekletmeden arka planda.
    await firstSync(env, saved);
    return back({ baglandi: String(saved.length) });
  } catch (e) {
    console.error('meta callback', e.stack || e.message);
    return back({ hata: e.message || 'Bağlantı kurulamadı' });
  }
}
