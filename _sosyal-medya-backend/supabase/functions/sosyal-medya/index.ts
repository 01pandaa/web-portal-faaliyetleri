// @ts-nocheck
// Web Portal Faaliyetleri — Sosyal Medya Paneli API (Supabase Edge Function "sosyal-medya")
// "Verify JWT" KAPALI olmalıdır: OAuth dönüşü ve cron oturumsuz gelir; diğer uçlar oturumu kod içinde doğrular.
//
//  Herkese açık : GET  /api/health
//                 GET  /api/oauth/meta/callback      (Facebook girişinden dönüş)
//                 POST /api/cron                     (pg_cron; x-cron-key ile korunur)
//  Oturumlu     : GET  /api/config                   (ajans) platform kurulum durumu
//                 POST /api/config/meta              (ajans) Meta uygulama kimliği + gizli anahtarı
//                 POST /api/connect/meta             (ajans) Facebook giriş adresi
//                 POST /api/accounts/:id/sync        hesabın ölçümlerini şimdi güncelle
//                 DELETE /api/accounts/:id           hesabın bağlantısını kaldır
//                 POST /api/posts/:id/publish        gönderiyi şimdi yayınla

// ===================================================================== yardımcılar
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
class GraphError extends Error {
  constructor(message, code, subcode) { super(message); this.code = code; this.subcode = subcode; }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
async function aesKey(secret) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`aes:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** AES-256-GCM → "iv.ciphertext" (Ads Takip ile aynı biçim ve aynı anahtar) */
async function encrypt(secret, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain));
  return `${b64url(iv)}.${b64url(ct)}`;
}
async function decrypt(secret, token) {
  const [iv, ct] = String(token).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64url(iv) }, await aesKey(secret), unb64url(ct));
  return dec.decode(pt);
}
function timingSafeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/** İmzalı, süreli durum belirteci (OAuth "state") */
async function signState(secret, data, ttlSeconds = 900) {
  const body = b64url(enc.encode(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
  return `${body}.${(await hmacHex(secret, `sm-state:${body}`)).slice(0, 32)}`;
}
async function verifyState(secret, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  if (!timingSafeEqual(sig, (await hmacHex(secret, `sm-state:${body}`)).slice(0, 32))) return null;
  try {
    const data = JSON.parse(dec.decode(unb64url(body)));
    return data.exp > Date.now() / 1000 ? data : null;
  } catch { return null; }
}

const dayStr = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const int = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));
const sum = (...xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) : null; };

/** İşleri en çok `size` tanesi aynı anda olacak şekilde çalıştırır */
async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

// ===================================================================== veritabanı (PostgREST, service anahtarıyla)
function dbHeaders(env, extra = {}) {
  return { apikey: env.SERVICE_KEY, Authorization: `Bearer ${env.SERVICE_KEY}`, 'Content-Type': 'application/json', ...extra };
}
async function dbRequest(env, path, init) {
  const res = await fetch(`${env.SUPABASE_URL}${path}`, init);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const msg = (body && (body.message || body.msg || body.error_description || body.error)) || text || res.statusText;
    throw new HttpError(502, `Veritabanı hatası: ${msg}`);
  }
  return body;
}
const qs = (params = {}) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.append(k, v);
  const s = u.toString();
  return s ? `?${s}` : '';
};
const db = {
  select: (env, table, params) => dbRequest(env, `/rest/v1/${table}${qs(params)}`, { headers: dbHeaders(env) }),
  async one(env, table, params) { const r = await db.select(env, table, { ...params, limit: 1 }); return r && r[0] ? r[0] : null; },
  insert: (env, table, rows) => dbRequest(env, `/rest/v1/${table}`, {
    method: 'POST', headers: dbHeaders(env, { Prefer: 'return=representation' }), body: JSON.stringify(rows) }),
  upsert: (env, table, rows, onConflict) => dbRequest(env, `/rest/v1/${table}${qs({ on_conflict: onConflict })}`, {
    method: 'POST', headers: dbHeaders(env, { Prefer: 'resolution=merge-duplicates,return=representation' }), body: JSON.stringify(rows) }),
  update: (env, table, params, patch) => dbRequest(env, `/rest/v1/${table}${qs(params)}`, {
    method: 'PATCH', headers: dbHeaders(env, { Prefer: 'return=representation' }), body: JSON.stringify(patch) }),
  remove: (env, table, params) => dbRequest(env, `/rest/v1/${table}${qs(params)}`, { method: 'DELETE', headers: dbHeaders(env) }),
  async authUser(env, accessToken) {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SERVICE_KEY, Authorization: `Bearer ${accessToken}` } });
    return res.ok ? res.json() : null;
  },
};

// ===================================================================== ortam ve ayarlar
function resolveEnv(e) {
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
async function loadSettings(env) {
  const rows = await db.select(env, 'wpf_settings', {
    key: 'in.(app_secret,cron_key,sm_meta_app_id,sm_meta_app_secret_enc,sm_graph_version)', select: 'key,value' });
  const s = {};
  for (const r of rows || []) s[r.key] = r.value;
  env.APP_SECRET = s.app_secret || null;
  env.CRON_KEY = s.cron_key || null;
  env.META_APP_ID = s.sm_meta_app_id || null;
  env.META_APP_SECRET_ENC = s.sm_meta_app_secret_enc || null;
  if (/^v\d+\.\d+$/.test(s.sm_graph_version || '')) env.GRAPH_VERSION = s.sm_graph_version;
}
async function metaSecret(env) {
  if (!env.META_APP_ID || !env.META_APP_SECRET_ENC) throw new HttpError(409, 'Meta uygulama bilgileri henüz girilmedi (Hesaplar > Instagram ve Facebook kurulumu).');
  return decrypt(env.APP_SECRET, env.META_APP_SECRET_ENC);
}
const metaRedirect = (env) => `${env.API_BASE_URL}/api/oauth/meta/callback`;

function panelCors(request, env) {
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

async function requireUser(request, env) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) throw new HttpError(401, 'Oturum gerekli');
  const au = await db.authUser(env, m[1]);
  if (!au || !au.id) throw new HttpError(401, 'Oturum süresi doldu; yeniden giriş yapın');
  const user = await db.one(env, 'users', { id: `eq.${au.id}`, select: 'id,email,role,is_active' });
  if (!user || !user.is_active) throw new HttpError(403, 'Bu hesap için panel yetkisi yok');
  return user;
}
const isAgency = (u) => u.role === 'agency_admin';
function requireAgency(u) { if (!isAgency(u)) throw new HttpError(403, 'Bu işlem yalnızca ajans yöneticisine açıktır'); }

// ===================================================================== Meta Graph API
const META_SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_read_user_content', 'pages_manage_posts', 'read_insights',
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights', 'business_management',
];

async function graph(env, path, { method = 'GET', params = {}, token } = {}) {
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
async function graphSoft(env, path, opts, warnings) {
  try { return await graph(env, path, opts); }
  catch (e) { if (warnings) warnings.push(`${path.split('?')[0]}${opts && opts.params && opts.params.metric ? ` [${opts.params.metric}]` : ''}: ${e.message}`); return null; }
}
/** Belirteç geçersiz / izin kaldırılmış mı? */
const isAuthError = (e) => e instanceof GraphError && (e.code === 190 || e.code === 102);

function metaLoginUrl(env, state) {
  const u = new URL(`https://www.facebook.com/${env.GRAPH_VERSION}/dialog/oauth`);
  u.searchParams.set('client_id', env.META_APP_ID);
  u.searchParams.set('redirect_uri', metaRedirect(env));
  u.searchParams.set('state', state);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', META_SCOPES.join(','));
  return u.toString();
}

async function accountToken(env, accountId) {
  const row = await db.one(env, 'sm_account_tokens', { account_id: `eq.${accountId}`, select: 'token_enc' });
  if (!row) throw new HttpError(409, 'Hesabın erişim belirteci yok; hesabı yeniden bağlayın');
  return decrypt(env.APP_SECRET, row.token_enc);
}

// --------------------------------------------------------------------- bağlantı (OAuth dönüşü)
async function metaCallback(url, env) {
  const back = (q) => Response.redirect(`${env.PANEL_URL}/hesaplar.html?${new URLSearchParams(q)}`, 302);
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
    const job = pool(saved, 2, (a) => syncAccount(env, a, 30).catch((e) => console.error('ilk eşitleme', a.id, e.message)));
    if (globalThis.EdgeRuntime && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(job); else await job;
    return back({ baglandi: String(saved.length) });
  } catch (e) {
    console.error('meta callback', e.stack || e.message);
    return back({ hata: e.message || 'Bağlantı kurulamadı' });
  }
}

// --------------------------------------------------------------------- ölçümleri eşitle
/** Insights "values" dizisini gün → değer eşlemesine çevirir (end_time günün bitişidir) */
function seriesByDay(res) {
  const out = {};
  const item = res && res.data && res.data[0];
  for (const v of (item && item.values) || []) {
    if (typeof v.value !== 'number' || !v.end_time) continue;
    out[dayStr(addDays(new Date(v.end_time), -1))] = v.value;
  }
  return out;
}

async function syncFacebook(env, acc, token, days, warnings) {
  const id = acc.external_id;
  const profile = await graph(env, `/${id}`, { params: { fields: 'name,username,followers_count,fan_count,picture.type(large){url}' }, token });
  const followers = int(profile.followers_count ?? profile.fan_count);

  const until = Math.floor(Date.now() / 1000);
  const since = until - days * 86400;
  const metric = (name) => graphSoft(env, `/${id}/insights`, { params: { metric: name, period: 'day', since, until }, token }, warnings).then(seriesByDay);
  const [views, reach, engagement, follows] = await Promise.all([
    metric('page_media_view'), metric('page_total_media_view_unique'), metric('page_post_engagements'), metric('page_daily_follows_unique'),
  ]);
  const byDay = {};
  for (const [key, series] of Object.entries({ views, reach, engagement, new_follows: follows })) {
    for (const [d, v] of Object.entries(series)) (byDay[d] = byDay[d] || {})[key] = int(v);
  }
  const today = dayStr(new Date());
  (byDay[today] = byDay[today] || {}).followers = followers;
  const rows = Object.entries(byDay).map(([day, m]) => ({ account_id: acc.id, day, ...m }));

  // Son gönderiler
  const posts = await graphSoft(env, `/${id}/published_posts`, { params: {
    fields: 'id,message,created_time,permalink_url,full_picture,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)', limit: 25 }, token }, warnings);
  const media = await pool((posts && posts.data) || [], 5, async (p) => {
    const ins = await graphSoft(env, `/${p.id}/insights`, { params: { metric: 'post_media_view,post_total_media_view_unique' }, token });
    const val = (name) => { const it = ins && (ins.data || []).find((x) => x.name === name); const v = it && it.values && it.values[0] && it.values[0].value; return typeof v === 'number' ? v : null; };
    return {
      account_id: acc.id, external_id: p.id, kind: 'post', caption: p.message || null, permalink: p.permalink_url || null,
      thumb_url: p.full_picture || null, published_at: p.created_time || null,
      likes: int(p.reactions && p.reactions.summary && p.reactions.summary.total_count),
      comments: int(p.comments && p.comments.summary && p.comments.summary.total_count),
      shares: int(p.shares && p.shares.count), saves: null,
      views: int(val('post_media_view')), reach: int(val('post_total_media_view_unique')), updated_at: new Date().toISOString(),
    };
  });
  return {
    profile: { name: profile.name || acc.name, username: profile.username || acc.username,
               avatar_url: (profile.picture && profile.picture.data && profile.picture.data.url) || acc.avatar_url, followers },
    rows, media,
  };
}

async function syncInstagram(env, acc, token, days, warnings) {
  const id = acc.external_id;
  const profile = await graph(env, `/${id}`, { params: { fields: 'username,name,profile_picture_url,followers_count,media_count' }, token });
  const followers = int(profile.followers_count);

  // Günlük toplamlar: her gün için tek çağrı; birleşik çağrı reddedilirse ölçümler tek tek denenir
  const METRICS = ['reach', 'views', 'total_interactions', 'likes', 'comments', 'shares', 'saves'];
  const start = new Date(); start.setUTCHours(0, 0, 0, 0);
  const dayList = Array.from({ length: days }, (_, i) => addDays(start, -i));   // bugün dahil geriye doğru
  let combinedOk = true;
  const read = (res, out) => { for (const it of (res && res.data) || []) if (it.total_value && typeof it.total_value.value === 'number') out[it.name] = it.total_value.value; };
  const perDay = await pool(dayList, 5, async (d) => {
    const range = { period: 'day', metric_type: 'total_value', since: Math.floor(d.getTime() / 1000), until: Math.floor(addDays(d, 1).getTime() / 1000) };
    const out = {};
    if (combinedOk) {
      const r = await graphSoft(env, `/${id}/insights`, { params: { metric: METRICS.join(','), ...range }, token });
      if (r) read(r, out); else combinedOk = false;
    }
    if (!combinedOk) {
      const w = d === dayList[0] ? warnings : null;   // uyarıyı yalnızca bir kez topla
      await Promise.all(METRICS.map((m) => graphSoft(env, `/${id}/insights`, { params: { metric: m, ...range }, token }, w).then((r) => read(r, out))));
    }
    return { day: dayStr(d), m: out };
  });
  const today = dayStr(new Date());
  const rows = perDay.filter((x) => Object.keys(x.m).length || x.day === today).map(({ day, m }) => ({
    account_id: acc.id, day,
    reach: int(m.reach), views: int(m.views),
    engagement: int(m.total_interactions) ?? sum(int(m.likes), int(m.comments), int(m.shares), int(m.saves)),
    likes: int(m.likes), comments: int(m.comments), shares: int(m.shares), saves: int(m.saves),
    ...(day === today ? { followers } : {}),
  }));

  // Son paylaşımlar
  const list = await graphSoft(env, `/${id}/media`, { params: {
    fields: 'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count', limit: 25 }, token }, warnings);
  const media = await pool((list && list.data) || [], 5, async (p) => {
    let ins = await graphSoft(env, `/${p.id}/insights`, { params: { metric: 'reach,views,saved,shares,total_interactions' }, token });
    if (!ins) ins = await graphSoft(env, `/${p.id}/insights`, { params: { metric: 'reach,saved' }, token });
    const val = (name) => { const it = ins && (ins.data || []).find((x) => x.name === name); const v = it && it.values && it.values[0] && it.values[0].value; return typeof v === 'number' ? v : null; };
    const isVideo = p.media_type === 'VIDEO';
    return {
      account_id: acc.id, external_id: p.id,
      kind: p.media_product_type === 'REELS' ? 'reel' : p.media_product_type === 'STORY' ? 'story' : p.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : isVideo ? 'video' : 'post',
      caption: p.caption || null, permalink: p.permalink || null, thumb_url: (isVideo ? p.thumbnail_url : p.media_url) || p.thumbnail_url || null,
      published_at: p.timestamp || null, likes: int(p.like_count), comments: int(p.comments_count),
      shares: int(val('shares')), saves: int(val('saved')), reach: int(val('reach')), views: int(val('views')), updated_at: new Date().toISOString(),
    };
  });
  return {
    profile: { name: profile.name || profile.username || acc.name, username: profile.username || acc.username,
               avatar_url: profile.profile_picture_url || acc.avatar_url, followers },
    rows, media,
  };
}

/** Bir hesabın profilini, günlük ölçümlerini ve son içeriklerini günceller */
async function syncAccount(env, acc, days = 3) {
  const warnings = [];
  try {
    if (acc.platform !== 'facebook' && acc.platform !== 'instagram') throw new HttpError(400, 'Bu platform henüz desteklenmiyor');
    const token = await accountToken(env, acc.id);
    const r = acc.platform === 'facebook' ? await syncFacebook(env, acc, token, days, warnings) : await syncInstagram(env, acc, token, days, warnings);
    // PostgREST toplu yazımda tüm satırların aynı sütunlara sahip olmasını ister
    const COLS = ['followers', 'reach', 'views', 'engagement', 'likes', 'comments', 'shares', 'saves', 'new_follows'];
    const groups = {};
    for (const row of r.rows) {
      const keys = COLS.filter((c) => row[c] !== undefined && row[c] !== null);
      if (!keys.length) continue;
      const clean = { account_id: row.account_id, day: row.day };
      for (const k of keys) clean[k] = row[k];
      (groups[keys.join(',')] = groups[keys.join(',')] || []).push(clean);
    }
    for (const rows of Object.values(groups)) await db.upsert(env, 'sm_metrics_daily', rows, 'account_id,day');
    if (r.media.length) await db.upsert(env, 'sm_media', r.media, 'account_id,external_id');
    const patch = { ...r.profile, status: 'connected', synced_at: new Date().toISOString(),
                    status_detail: warnings.length ? `Bazı ölçümler alınamadı: ${warnings.slice(0, 3).join(' | ')}`.slice(0, 600) : null };
    const out = await db.update(env, 'sm_accounts', { id: `eq.${acc.id}` }, patch);
    return out[0];
  } catch (e) {
    const expired = isAuthError(e);
    await db.update(env, 'sm_accounts', { id: `eq.${acc.id}` }, {
      status: expired ? 'expired' : 'error', status_detail: String(e.message || e).slice(0, 600) }).catch(() => {});
    throw e;
  }
}

// --------------------------------------------------------------------- yayınlama
const isVideo = (m) => m && m.type === 'video';

async function publishFacebook(env, target, post, token) {
  const page = target.account.external_id;
  const media = post.media || [];
  let id;
  if (!media.length) {
    if (!post.caption.trim()) throw new HttpError(400, 'Metin ya da görsel gerekli');
    id = (await graph(env, `/${page}/feed`, { method: 'POST', params: { message: post.caption }, token })).id;
  } else if (isVideo(media[0])) {
    id = (await graph(env, `/${page}/videos`, { method: 'POST', params: { file_url: media[0].url, description: post.caption }, token })).id;
  } else if (media.length === 1) {
    const r = await graph(env, `/${page}/photos`, { method: 'POST', params: { url: media[0].url, message: post.caption }, token });
    id = r.post_id || r.id;
  } else {
    const photos = [];
    for (const m of media.filter((x) => !isVideo(x)).slice(0, 10)) {
      photos.push((await graph(env, `/${page}/photos`, { method: 'POST', params: { url: m.url, published: false }, token })).id);
    }
    const params = { message: post.caption };
    photos.forEach((pid, i) => { params[`attached_media[${i}]`] = { media_fbid: pid }; });
    id = (await graph(env, `/${page}/feed`, { method: 'POST', params, token })).id;
  }
  const info = await graphSoft(env, `/${id}`, { params: { fields: 'permalink_url' }, token });
  return { done: true, external_id: id, permalink: (info && info.permalink_url) || null };
}

async function publishInstagram(env, target, post, token) {
  const ig = target.account.external_id;
  const media = post.media || [];
  if (!media.length) throw new HttpError(400, 'Instagram paylaşımı için en az bir görsel ya da video gerekir');

  let container = target.container_id;
  if (!container) {
    const one = (m, extra = {}) => {
      const p = { ...extra };
      if (isVideo(m)) { p.video_url = m.url; p.media_type = extra.media_type || 'REELS'; } else p.image_url = m.url;
      return graph(env, `/${ig}/media`, { method: 'POST', params: p, token }).then((r) => r.id);
    };
    if (target.format === 'story') {
      container = await one(media[0], { media_type: 'STORIES' });
    } else if (media.length === 1) {
      container = await one(media[0], { caption: post.caption });
    } else {
      const children = [];
      for (const m of media.slice(0, 10)) children.push(await one(m, isVideo(m) ? { is_carousel_item: true, media_type: 'VIDEO' } : { is_carousel_item: true }));
      container = (await graph(env, `/${ig}/media`, { method: 'POST', params: { media_type: 'CAROUSEL', children: children.join(','), caption: post.caption }, token })).id;
    }
    await db.update(env, 'sm_post_targets', { id: `eq.${target.id}` }, { container_id: container, status: 'processing' });
  }

  const st = await graph(env, `/${container}`, { params: { fields: 'status_code,status' }, token });
  if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new HttpError(400, `Instagram dosyayı işleyemedi: ${st.status || st.status_code}`);
  if (st.status_code === 'IN_PROGRESS') return { done: false };          // video işleniyor; sonraki turda yeniden bakılır
  const pub = st.status_code === 'PUBLISHED' ? null : await graph(env, `/${ig}/media_publish`, { method: 'POST', params: { creation_id: container }, token });
  const mediaId = pub && pub.id;
  const info = mediaId ? await graphSoft(env, `/${mediaId}`, { params: { fields: 'permalink' }, token }) : null;
  return { done: true, external_id: mediaId || container, permalink: (info && info.permalink) || null };
}

const MAX_ATTEMPTS = 30;   // dakikada bir deneme: video işlemesi için ~30 dk

async function processTarget(env, t) {
  // Kilit: aynı hedefi iki tur birden işlemesin
  const now = new Date();
  const claimed = await db.update(env, 'sm_post_targets', {
    id: `eq.${t.id}`, status: 'in.(pending,processing)',
    or: `(locked_until.is.null,locked_until.lt.${now.toISOString()})`,
  }, { locked_until: new Date(now.getTime() + 90000).toISOString(), attempts: t.attempts + 1 });
  if (!claimed.length) return;
  try {
    if (!t.account || t.account.status === 'expired') throw new HttpError(409, 'Hesap bağlantısı geçersiz; hesabı yeniden bağlayın');
    const token = await accountToken(env, t.account_id);
    const r = t.account.platform === 'facebook' ? await publishFacebook(env, t, t.post, token)
            : t.account.platform === 'instagram' ? await publishInstagram(env, t, t.post, token)
            : (() => { throw new HttpError(400, 'Bu platformda yayınlama henüz açık değil'); })();
    if (r.done) {
      await db.update(env, 'sm_post_targets', { id: `eq.${t.id}` }, {
        status: 'published', external_id: r.external_id, permalink: r.permalink, error: null, published_at: new Date().toISOString(), locked_until: null });
    } else if (t.attempts + 1 >= MAX_ATTEMPTS) {
      throw new HttpError(504, 'Dosyanın işlenmesi çok uzun sürdü');
    } else {
      await db.update(env, 'sm_post_targets', { id: `eq.${t.id}` }, { status: 'processing', locked_until: null });
    }
  } catch (e) {
    console.error('yayın', t.id, e.message);
    if (isAuthError(e)) await db.update(env, 'sm_accounts', { id: `eq.${t.account_id}` }, { status: 'expired', status_detail: String(e.message).slice(0, 600) }).catch(() => {});
    await db.update(env, 'sm_post_targets', { id: `eq.${t.id}` }, { status: 'failed', error: String(e.message || e).slice(0, 600), locked_until: null });
  }
}

/** Zamanı gelen gönderileri yayınlar. postId verilirse yalnızca o gönderi. */
async function processQueue(env, postId) {
  const nowIso = new Date().toISOString();
  // 1) Zamanı gelenleri "yayınlanıyor"a al
  await db.update(env, 'sm_posts', { status: 'eq.scheduled', scheduled_at: `lte.${nowIso}`, ...(postId ? { id: `eq.${postId}` } : {}) }, { status: 'publishing' });
  // 2) Bekleyen hedefleri işle
  const targets = await db.select(env, 'sm_post_targets', {
    select: 'id,post_id,account_id,format,status,container_id,attempts,post:sm_posts!inner(id,caption,media,status),account:sm_accounts(id,platform,external_id,status)',
    status: 'in.(pending,processing)', 'post.status': 'eq.publishing', ...(postId ? { post_id: `eq.${postId}` } : {}), limit: 40 });
  await pool(targets || [], 4, (t) => processTarget(env, t));
  // 3) Gönderi durumlarını sonuçlandır
  const open = await db.select(env, 'sm_posts', { status: 'eq.publishing', select: 'id,targets:sm_post_targets(status)', ...(postId ? { id: `eq.${postId}` } : {}) });
  let finished = 0;
  for (const p of open || []) {
    const s = (p.targets || []).map((x) => x.status);
    if (s.some((x) => x === 'pending' || x === 'processing')) continue;
    const ok = s.filter((x) => x === 'published').length;
    await db.update(env, 'sm_posts', { id: `eq.${p.id}` }, { status: !s.length ? 'failed' : ok === s.length ? 'published' : ok ? 'partial' : 'failed' });
    finished++;
  }
  return { processed: (targets || []).length, finished };
}

async function cron(request, env) {
  if (!env.CRON_KEY || !timingSafeEqual(request.headers.get('x-cron-key'), env.CRON_KEY)) throw new HttpError(401, 'Yetkisiz');
  const out = { queue: null, synced: 0 };
  try { out.queue = await processQueue(env); } catch (e) { console.error('kuyruk', e.message); out.error = e.message; }
  // Saat başı: bağlı hesapların ölçümlerini güncelle (son 3 gün)
  if (new Date().getUTCMinutes() === 0) {
    const accounts = await db.select(env, 'sm_accounts', { status: 'neq.expired', platform: 'in.(facebook,instagram)', select: '*' });
    await pool(accounts || [], 2, (a) => syncAccount(env, a, 3).then(() => { out.synced++; }).catch((e) => console.error('eşitleme', a.id, e.message)));
  }
  return json(out);
}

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
    return json({ meta: { configured: !!(env.META_APP_ID && env.META_APP_SECRET_ENC), app_id: env.META_APP_ID, redirect_uri: metaRedirect(env), scopes: META_SCOPES } });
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
