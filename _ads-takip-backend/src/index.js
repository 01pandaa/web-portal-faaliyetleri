// Web Portal Faaliyetleri — Ads Takip API
// Supabase Edge Function olarak çalışır (bkz. build.py → supabase/functions/ads-takip/index.ts).
//
//  Herkese açık : POST /api/track                 (müşteri sitelerindeki tracker.js)
//                 GET  /api/oauth/callback        (Google OAuth dönüşü)
//                 GET  /api/health | /api/whoami  (kurulum denetimi)
//                 POST /api/cron                  (pg_cron; x-cron-key ile korunur)
//                 POST /api/script/accounts | plan | report | clicks   (Google Ads betiği; betik anahtarıyla)
//                 GET  /api/script-key            (ajans) betik anahtarı
//  Oturumlu     : POST   /api/customers           (ajans) yeni müşteri + hesap
//                 POST   /api/accounts            (ajans) mevcut müşteriye hesap
//                 PATCH  /api/accounts/:id        (ajans)
//                 DELETE /api/accounts/:id        (ajans)
//                 POST   /api/accounts/:id/oauth-url | /test | /disconnect   (ajans)
//                 POST   /api/block  |  POST /api/unblock   (ajans + hesabın sahibi müşteri)

import { db } from './db.js';
import { HttpError, json, hashIp, maskIp, encrypt, decrypt, signState, verifyState, isIP, ipInList, digits } from './util.js';
import { parseUA, botSignals, isDatacenter, evaluate } from './risk.js';
import * as gads from './googleads.js';
import { loadAccount, syncAccount, blockIp, unblockIp, processQueue, scriptPlan, scriptReport, scriptClicks } from './blocker.js';

const CUSTOMER_ID = /^\d{3}-\d{3}-\d{4}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const module = {
  async fetch(request, rawEnv, ctx) {
    const env = resolveEnv(rawEnv);
    await loadSecrets(env);
    const url = new URL(request.url);
    // Supabase'de yol /ads-takip/api/... biçiminde gelir; /api/ öncesini at
    const at = url.pathname.indexOf('/api/');
    const path = (at >= 0 ? url.pathname.slice(at) : url.pathname).replace(/\/+$/, '');
    const isTrack = path === '/api/track';
    const cors = isTrack ? trackCors() : panelCors(request, env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(request, env, ctx, url, path);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      if (isTrack) { console.error('track', e.message); return new Response(null, { status: 204, headers: cors }); }
      const status = e instanceof HttpError ? e.status : e instanceof gads.GoogleAdsError ? 502 : 500;
      if (status >= 500) console.error(path, e.stack || e.message);
      return json({ error: e.message || 'Beklenmeyen hata' }, status, cors);
    }
  },

  /** Dakikalık iş: engelleme kuyruğu; saat başı kampanya eşitleme */
  async scheduled(event, rawEnv) {
    const env = resolveEnv(rawEnv);
    await loadSecrets(env);
    const t = new Date(event.scheduledTime);
    const out = { queue: null, synced: false };
    try { out.queue = await processQueue(env); } catch (e) { console.error('queue', e.message); out.error = e.message; }
    if (t.getUTCMinutes() === 0) {
      await refreshAccounts(env).then(() => { out.synced = true; }).catch((e) => console.error('sync', e.message));
    }
    return out;
  },
};

/** Ortam değişkenlerine varsayılanları ekler (Supabase SUPABASE_* değerlerini kendisi verir) */
function resolveEnv(e) {
  if (e.__resolved) return e;
  const base = String(e.SUPABASE_URL || '').replace(/\/+$/, '');
  // Yeni anahtar sistemi: SUPABASE_SECRET_KEYS = {"default":"sb_secret_..."}; yoksa eski service_role
  let secretKey = e.SUPABASE_SECRET_KEY || '';
  try {
    const keys = JSON.parse(e.SUPABASE_SECRET_KEYS || '{}');
    secretKey = keys.default || Object.values(keys)[0] || secretKey;
  } catch { /* yoksay */ }
  return {
    ...e,
    __resolved: true,
    SUPABASE_URL: base,
    SUPABASE_SERVICE_ROLE_KEY: secretKey || e.SUPABASE_SERVICE_ROLE_KEY,
    API_BASE_URL: e.API_BASE_URL || `${base}/functions/v1/ads-takip`,
    PANEL_URL: e.PANEL_URL || 'https://www.webportalfaaliyetleri.com/ads-takip',
    PANEL_ORIGINS: e.PANEL_ORIGINS || 'https://www.webportalfaaliyetleri.com,https://webportalfaaliyetleri.com',
  };
}

const stored = { appSecret: null, cronKey: null, scriptKey: null, ok: false };
/**
 * Şifreleme ve cron anahtarlarını veritabanından (wpf_settings) okur; izolat başına bir kez.
 * Anahtarlar API anahtarlarından bağımsızdır: Supabase anahtarları yenilense de bozulmaz.
 */
async function loadSecrets(env) {
  if (!stored.ok) {
    try {
      const rows = await db.select(env, 'wpf_settings', { key: 'in.(app_secret,cron_key,script_key)', select: 'key,value' });
      for (const r of rows || []) {
        if (r.key === 'app_secret') stored.appSecret = r.value;
        if (r.key === 'cron_key') stored.cronKey = r.value;
        if (r.key === 'script_key') stored.scriptKey = r.value;
      }
      stored.ok = !!stored.appSecret;
      stored.error = stored.ok ? null : 'wpf_settings tablosunda app_secret yok';
    } catch (e) { stored.error = e.message; console.error('ayarlar okunamadı', e.message); }
  }
  env.APP_SECRET = env.APP_SECRET || stored.appSecret;
  env.__db = stored.ok;
}

/** İstemcinin IP adresi ve hangi başlıktan okunduğu */
function clientIp(request) {
  const h = request.headers;
  const xff = (h.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const [name, value] of [['cf-connecting-ip', h.get('cf-connecting-ip')], ['x-real-ip', h.get('x-real-ip')], ['x-forwarded-for', xff[0]]]) {
    if (value && isIP(value.trim())) return { ip: value.trim(), source: name };
  }
  return { ip: '', source: null };
}

const netCache = new Map(); // ip → { asn, org, country }
/**
 * IP'nin ağ bilgisi (VPN / veri merkezi kuralı ve ülke sütunu için).
 * IPINFO_TOKEN tanımlı değilse boş döner; bu durumda VPN kuralı sinyal üretmez.
 */
async function netInfo(request, env, ip) {
  const cf = request.cf;
  if (cf && cf.asn) return { asn: Number(cf.asn) || null, org: cf.asOrganization || null, country: cf.country || null };
  if (!env.IPINFO_TOKEN) return { asn: null, org: null, country: null };
  if (netCache.has(ip)) return netCache.get(ip);
  let info = { asn: null, org: null, country: null };
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const res = await fetch(`https://api.ipinfo.io/lite/${encodeURIComponent(ip)}?token=${env.IPINFO_TOKEN}`, { signal: ctl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const d = await res.json();
      info = { asn: Number(digits(d.asn)) || null, org: d.as_name || null, country: d.country_code || null };
    }
  } catch { /* sorgu başarısızsa tıklama yine kaydedilir */ }
  netCache.set(ip, info);
  if (netCache.size > 2000) netCache.delete(netCache.keys().next().value);
  return info;
}

async function cron(request, env) {
  if (!stored.cronKey || request.headers.get('x-cron-key') !== stored.cronKey) throw new HttpError(401, 'Yetkisiz');
  return json(await module.scheduled({ scheduledTime: Date.now() }, env));
}

// ------------------------------------------------------------------ yönlendirme

async function route(request, env, ctx, url, path) {
  const m = request.method;
  if (path === '/api/health') {
    // Kurulum denetimi: hangi ayarların tanımlı olduğunu gösterir (değerleri göstermez)
    return json({
      ok: true,
      google_ads_api: env.GOOGLE_ADS_API_VERSION || 'v26',
      config: {
        supabase_keys: !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
        database: !!env.__db,
        database_error: env.__db ? undefined : stored.error,
        google_oauth: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        google_developer_token: !!env.GOOGLE_ADS_DEVELOPER_TOKEN,
        ip_lookup: !!env.IPINFO_TOKEN,
      },
      oauth_redirect_uri: `${env.API_BASE_URL}/api/oauth/callback`,
    });
  }
  if (path === '/api/whoami') return json(clientIp(request));
  if (!env.APP_SECRET) throw new HttpError(503, 'Veritabanı kurulumu tamamlanmamış (kurulum.sql çalıştırılmalı)');
  if (path === '/api/cron' && m === 'POST') return cron(request, env);
  if (path === '/api/track' && m === 'POST') return track(request, env, ctx);
  if (path === '/api/oauth/callback' && m === 'GET') return oauthCallback(url, env);
  if (path.startsWith('/api/script/') && m === 'POST') return scriptApi(request, env, path.slice(12));

  const user = await requireUser(request, env);
  const body = m === 'GET' || m === 'DELETE' ? {} : await request.json().catch(() => ({}));

  if (path === '/api/block' && m === 'POST') return manualBlock(env, user, body);
  if (path === '/api/unblock' && m === 'POST') return manualUnblock(env, user, body);

  requireAgency(user);
  if (path === '/api/script-key' && m === 'GET') return json({ key: stored.scriptKey });
  if (path === '/api/customers' && m === 'POST') return createCustomer(env, body);
  if (path === '/api/accounts' && m === 'POST') return json(await createAccount(env, body), 201);

  const acc = /^\/api\/accounts\/([0-9a-f-]{36})(?:\/(oauth-url|test|disconnect))?$/.exec(path);
  if (acc) {
    const [, id, action] = acc;
    if (!action && m === 'PATCH') return updateAccount(env, id, body);
    if (!action && m === 'DELETE') { await db.remove(env, 'ads_accounts', { id: `eq.${id}` }); return json({ ok: true }); }
    if (m === 'POST') {
      const account = await loadAccount(env, { id: `eq.${id}` });
      if (!account) throw new HttpError(404, 'Hesap bulunamadı');
      if (action === 'oauth-url') {
        gads.assertConfigured(env);
        return json({ url: gads.oauthUrl(env, await signState(env.APP_SECRET, { a: id, u: user.id })) });
      }
      if (action === 'test') {
        const a = await syncAccount(env, account);
        return json({ api_status: a.api_status, api_status_detail: a.api_status_detail, campaigns: a.campaigns || [] });
      }
      if (action === 'disconnect') {
        gads.forgetToken(id);
        await db.update(env, 'ads_accounts', { id: `eq.${id}` }, {
          oauth_refresh_token_enc: null, oauth_email: null, oauth_connected_at: null,
          api_status: 'pending', api_status_detail: 'Bağlantı kaldırıldı',
        });
        return json({ ok: true });
      }
    }
  }
  throw new HttpError(404, 'Bulunamadı');
}

// ------------------------------------------------------------------ CORS

const trackCors = () => ({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
});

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

// ------------------------------------------------------------------ oturum

async function requireUser(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Oturum gerekli');
  const authUser = await db.authUser(env, token);
  if (!authUser?.id) throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş');
  const profile = await db.one(env, 'users', { id: `eq.${authUser.id}`, select: '*' });
  if (!profile || !profile.is_active) throw new HttpError(403, 'Bu kullanıcı için panel yetkisi yok');
  return profile;
}

function requireAgency(user) {
  if (user.role !== 'agency_admin') throw new HttpError(403, 'Bu işlem yalnızca ajans yöneticisine açıktır');
}

async function accountFor(env, user, accountId) {
  if (!/^[0-9a-f-]{36}$/.test(String(accountId || ''))) throw new HttpError(400, 'Geçersiz hesap');
  const account = await loadAccount(env, { id: `eq.${accountId}` });
  if (!account) throw new HttpError(404, 'Hesap bulunamadı');
  if (user.role !== 'agency_admin' && account.user_id !== user.id) throw new HttpError(403, 'Bu hesaba erişiminiz yok');
  return account;
}

// ------------------------------------------------------------------ /api/track

const accountCache = new Map(); // site_key → { account, exp }
const rate = new Map();         // ip → { n, reset }

async function accountBySiteKey(env, key) {
  if (!/^[0-9a-f]{16,64}$/.test(String(key || ''))) return null;
  const hit = accountCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.account;
  const account = await loadAccount(env, { site_key: `eq.${key}` });
  accountCache.set(key, { account, exp: Date.now() + 60_000 });
  if (accountCache.size > 500) accountCache.delete(accountCache.keys().next().value);
  return account;
}

/** Aynı IP'den 10 sn'de 30'dan fazla isteği yok say (izolat başına, kaba koruma) */
function rateOk(ip) {
  const now = Date.now();
  const r = rate.get(ip);
  if (!r || r.reset < now) {
    rate.set(ip, { n: 1, reset: now + 10_000 });
    if (rate.size > 5000) rate.clear();
    return true;
  }
  return ++r.n <= 30;
}

const clip = (v, n) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, n));
const noContent = () => new Response(null, { status: 204 });

async function track(request, env, ctx) {
  const { ip } = clientIp(request);
  if (!isIP(ip) || !rateOk(ip)) return noContent();

  const raw = await request.text();
  if (raw.length > 4096) return noContent();
  let b;
  try { b = JSON.parse(raw); } catch { return noContent(); }

  const account = await accountBySiteKey(env, b.k);
  if (!account || !account.protection_enabled || !account.rules) return noContent();
  const rules = account.rules;

  if (request.cf && request.cf.verifiedBotCategory) return noContent(); // doğrulanmış botlar kaydedilmez

  const ua = clip(request.headers.get('User-Agent'), 400) || '';
  const ipHash = await hashIp(env, account.id, ip);

  if (b.t === 'leave') return trackLeave(env, ctx, account, ip, ipHash, b);

  const clickId = clip(b.cid, 255);
  if (!clickId && !rules.log_non_ad_visits) return noContent();

  const history = await db.rpc(env, 'wpf_click_context', {
    p_account: account.id, p_ip_hash: ipHash, p_gclid: clickId,
    p_window_minutes: rules.freq_window_minutes, p_bounce_seconds: rules.bounce_max_seconds,
  });

  const net = await netInfo(request, env, ip);
  // gbraid / wbraid (iPhone) tıklamaya özel değildir: aynı kimlik farklı tıklamalarda gelebilir.
  // Bu yüzden yalnızca aynı IP'den 30 dk içinde gelirse sayfa yenilemesi (tekrar) sayılır.
  let repeated = !!(clickId && history.dup_gclid);
  if (repeated && (b.ct === 'gbraid' || b.ct === 'wbraid')) {
    const recent = await db.select(env, 'click_logs', {
      account_id: `eq.${account.id}`, gclid: `eq.${clickId}`, ip_hash: `eq.${ipHash}`,
      created_at: `gte.${new Date(Date.now() - 30 * 60_000).toISOString()}`, select: 'id', limit: 1,
    });
    repeated = recent.length > 0;
  }
  const gclidStatus = !clickId ? 'none' : repeated ? 'duplicate' : 'new';
  // Aynı gclid'in tekrarı yeni bir ücretli tıklama değildir; sayıma katılmaz
  const clicksInWindow = history.clicks_in_window + (gclidStatus === 'new' ? 1 : 0);
  const whitelisted = ipInList(ip, rules.ip_whitelist);

  const verdict = whitelisted
    ? { score: 0, reasons: ['whitelist'], status: 'clean', shouldBlock: false }
    : evaluate(rules, {
        clicksInWindow,
        bounces24h: history.bounces_24h,
        botReasons: botSignals(ua, b),
        datacenter: isDatacenter(net.asn, net.org),
        dupGclid: gclidStatus === 'duplicate',
      });

  const campaignId = digits(b.camp).slice(0, 20) || null;
  const { device, browser, os } = parseUA(ua);
  const row = {
    account_id: account.id,
    ip: rules.ip_masking ? maskIp(ip) : ip,
    ip_hash: ipHash,
    ip_enc: rules.ip_masking ? await encrypt(env.APP_SECRET, ip) : null,
    ip_masked: !!rules.ip_masking,
    gclid: clickId,
    click_id_type: clickId ? (['gclid', 'gbraid', 'wbraid'].includes(b.ct) ? b.ct : 'gclid') : null,
    gclid_status: gclidStatus,
    campaign_id: campaignId,
    campaign_name: (account.campaigns || []).find((c) => c.id === campaignId)?.name || null,
    ad_group_id: digits(b.adg).slice(0, 20) || null,
    keyword: clip(b.kw, 120),
    landing_url: clip(b.url, 500),
    referrer: clip(b.ref, 500),
    user_agent: ua,
    device, browser, os,
    country: clip(net.country, 2),
    asn: net.asn,
    as_org: clip(net.org, 120),
    click_count: Math.max(1, clicksInWindow),
    risk_score: verdict.score,
    risk_reasons: verdict.reasons,
    status: history.blocked || verdict.shouldBlock ? 'blocked' : verdict.status,
  };
  const [saved] = await db.insert(env, 'click_logs', row);

  ctx.waitUntil((async () => {
    try {
      if (history.blocked) {
        // Engelli IP yeniden görüldü: FIFO sırasında "pasif" sayılmasın
        await db.update(env, 'blocked_ips',
          { account_id: `eq.${account.id}`, ip_hash: `eq.${ipHash}`, status: 'in.(pending,active,failed)' },
          { last_seen_at: new Date().toISOString() });
      } else if (verdict.shouldBlock) {
        await blockIp(env, account, { ip, campaignId, source: 'auto', reason: verdict.reasons.join(', '), score: verdict.score });
      }
      const last = account.last_hit_at ? Date.parse(account.last_hit_at) : 0;
      if (Date.now() - last > 10 * 60_000) {
        account.last_hit_at = new Date().toISOString();
        await db.update(env, 'ads_accounts', { id: `eq.${account.id}` }, { last_hit_at: account.last_hit_at });
      }
    } catch (e) { console.error('track-after', e.message); }
  })());

  return json({ ok: true, h: saved.id });
}

/** Ziyaretçi sayfadan ayrıldı: kalma süresini yaz, hemen çıkma kuralını yeniden değerlendir */
async function trackLeave(env, ctx, account, ip, ipHash, b) {
  const id = Number(b.h);
  const dwell = Math.round(Number(b.d));
  if (!Number.isSafeInteger(id) || !(dwell >= 0)) return noContent();
  const rules = account.rules;
  const interactions = Math.min(Math.max(0, Math.round(Number(b.i) || 0)), 100000);
  const isBounce = dwell <= rules.bounce_max_seconds * 1000 && interactions === 0;

  // ip_hash eşleşmesi: başkasının kaydını güncellemeyi engeller
  const updated = await db.update(env, 'click_logs',
    { id: `eq.${id}`, account_id: `eq.${account.id}`, ip_hash: `eq.${ipHash}`, dwell_ms: 'is.null' },
    { dwell_ms: Math.min(dwell, 86_400_000), interactions, is_bounce: isBounce }, { returning: true });
  const row = updated && updated[0];
  if (!row || !isBounce || row.gclid_status !== 'new' || rules.bounce_action === 'off'
      || row.status === 'blocked' || ipInList(ip, rules.ip_whitelist)) return noContent();

  ctx.waitUntil((async () => {
    try {
      const history = await db.rpc(env, 'wpf_click_context', {
        p_account: account.id, p_ip_hash: ipHash, p_gclid: null,
        p_window_minutes: rules.freq_window_minutes, p_bounce_seconds: rules.bounce_max_seconds,
      });
      if (history.bounces_24h < rules.bounce_repeat_count) return;
      const verdict = evaluate(rules, {
        clicksInWindow: row.click_count,
        bounces24h: history.bounces_24h,
        botReasons: row.risk_reasons.filter((r) => r.startsWith('bot:')).map((r) => r.slice(4)),
        datacenter: row.risk_reasons.includes('vpn_datacenter'),
        dupGclid: false,
      });
      await db.update(env, 'click_logs', { id: `eq.${id}` }, {
        risk_score: verdict.score, risk_reasons: verdict.reasons,
        status: verdict.shouldBlock ? 'blocked' : verdict.status,
      });
      if (verdict.shouldBlock && !history.blocked) {
        await blockIp(env, account, { ip, campaignId: row.campaign_id, source: 'auto', reason: verdict.reasons.join(', '), score: verdict.score });
      }
    } catch (e) { console.error('leave-after', e.message); }
  })());
  return noContent();
}

// ------------------------------------------------------------------ Google Ads betiği

async function scriptApi(request, env, action) {
  const raw = await request.text();
  if (raw.length > 8_000_000) throw new HttpError(413, 'İstek çok büyük');
  let b; try { b = JSON.parse(raw); } catch { throw new HttpError(400, 'Geçersiz istek'); }
  if (!stored.scriptKey || String(b.key || '') !== stored.scriptKey) throw new HttpError(401, 'Betik anahtarı geçersiz');

  if (action === 'accounts') { // MCC betiği: panelde kayıtlı hesapların kimlikleri
    const rows = await db.select(env, 'ads_accounts', { protection_enabled: 'eq.true', select: 'customer_id' });
    return json({ accounts: rows.map((r) => r.customer_id) });
  }
  const d = digits(b.customer_id);
  if (d.length !== 10) throw new HttpError(400, 'Müşteri kimliği geçersiz');
  const account = await loadAccount(env, { customer_id: `eq.${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` });
  if (!account) throw new HttpError(404, 'Bu Google Ads hesabı panelde kayıtlı değil');
  if (action === 'plan') return json(await scriptPlan(env, account, b));
  if (action === 'clicks') return json(await scriptClicks(env, account, b));
  if (action === 'report') return json(await scriptReport(env, account, b));
  throw new HttpError(404, 'Bulunamadı');
}

// ------------------------------------------------------------------ elle engelle / kaldır

/** İstekten gerçek IP'yi çözer: { click_id } (maskeli kayıtlar için) ya da { ip } */
async function resolveIp(env, account, body) {
  if (body.click_id) {
    const log = await db.one(env, 'click_logs', {
      id: `eq.${Number(body.click_id)}`, account_id: `eq.${account.id}`, select: 'ip,ip_enc,ip_hash,campaign_id,risk_score',
    });
    if (!log) throw new HttpError(404, 'Tıklama kaydı bulunamadı');
    return { ip: log.ip_enc ? await decrypt(env.APP_SECRET, log.ip_enc) : log.ip, log };
  }
  const ip = String(body.ip || '').trim();
  if (!isIP(ip)) throw new HttpError(400, 'Geçerli bir IP adresi girin');
  return { ip, log: null };
}

async function manualBlock(env, user, body) {
  const account = await accountFor(env, user, body.account_id);
  const { ip, log } = await resolveIp(env, account, body);
  const result = await blockIp(env, account, {
    ip, campaignId: body.campaign_id || log?.campaign_id || null,
    source: 'manual', reason: clip(body.reason, 200) || 'Elle engellendi', score: log?.risk_score ?? null, userId: user.id,
  });
  if (result.skipped === 'whitelist') throw new HttpError(409, 'Bu IP beyaz listede; önce Kurallar sayfasından çıkarın.');
  return json(result);
}

async function manualUnblock(env, user, body) {
  const account = await accountFor(env, user, body.account_id);
  let ipHash = /^[0-9a-f]{40}$/.test(String(body.ip_hash || '')) ? body.ip_hash : null;
  if (!ipHash) ipHash = await hashIp(env, account.id, (await resolveIp(env, account, body)).ip);
  return json(await unblockIp(env, account, { ipHash }));
}

// ------------------------------------------------------------------ müşteri / hesap yönetimi

function accountFields(body, { partial = false } = {}) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  if (!partial || has('name')) {
    out.name = clip(body.name, 120);
    if (!out.name) throw new HttpError(400, 'Hesap adı gerekli');
  }
  if (!partial || has('customer_id')) {
    out.customer_id = String(body.customer_id || '').trim();
    if (!CUSTOMER_ID.test(out.customer_id)) throw new HttpError(400, 'Müşteri Kimliği XXX-XXX-XXXX biçiminde olmalı');
  }
  if (!partial || has('login_customer_id')) {
    out.login_customer_id = String(body.login_customer_id || '').trim() || null;
    if (out.login_customer_id && !CUSTOMER_ID.test(out.login_customer_id)) {
      throw new HttpError(400, 'Yönetici (MCC) Kimliği XXX-XXX-XXXX biçiminde olmalı');
    }
  }
  if (!partial || has('website')) out.website = clip(body.website, 200);
  if (has('avg_cpc') && body.avg_cpc !== '' && body.avg_cpc !== null) {
    const v = Number(body.avg_cpc);
    if (!(v >= 0 && v < 100000)) throw new HttpError(400, 'Ortalama TBM geçersiz');
    out.avg_cpc = v;
    out.avg_cpc_manual = v > 0;
  }
  if (has('protection_enabled')) out.protection_enabled = !!body.protection_enabled;
  return out;
}

async function insertAccount(env, userId, fields) {
  try {
    const [row] = await db.insert(env, 'ads_accounts', { ...fields, user_id: userId });
    delete row.oauth_refresh_token_enc;
    return row;
  } catch (e) {
    if (e.status === 409) throw new HttpError(409, 'Bu Google Ads Müşteri Kimliği zaten kayıtlı');
    throw e;
  }
}

async function createAccount(env, body) {
  const owner = await db.one(env, 'users', { id: `eq.${body.user_id}`, select: 'id' });
  if (!owner) throw new HttpError(400, 'Müşteri bulunamadı');
  return insertAccount(env, owner.id, accountFields(body));
}

async function createCustomer(env, body) {
  const email = String(body.email || '').trim().toLowerCase();
  // Şifre isteğe bağlı: boşsa müşteri e-postasına gelen bağlantıyla giriş yapar
  let password = String(body.password || '');
  if (!EMAIL.test(email)) throw new HttpError(400, 'Geçerli bir e-posta girin');
  if (password && password.length < 8) throw new HttpError(400, 'Şifre en az 8 karakter olmalı');
  if (!password) password = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const fields = body.account ? accountFields(body.account) : null; // önce doğrula

  let authUser;
  try { authUser = await db.createAuthUser(env, email, password); }
  catch (e) { throw new HttpError(409, `Kullanıcı oluşturulamadı: ${e.message.replace('Veritabanı hatası: ', '')}`); }

  try {
    const [user] = await db.insert(env, 'users', {
      id: authUser.id, email, full_name: clip(body.full_name, 120), company: clip(body.company, 120), role: 'client',
    });
    const account = fields ? await insertAccount(env, user.id, fields) : null;
    return json({ user, account }, 201);
  } catch (e) {
    await db.deleteAuthUser(env, authUser.id).catch(() => {}); // yarım kalan kaydı geri al
    throw e;
  }
}

async function updateAccount(env, id, body) {
  const patch = accountFields(body, { partial: true });
  if (!Object.keys(patch).length) throw new HttpError(400, 'Değişiklik yok');
  try {
    await db.update(env, 'ads_accounts', { id: `eq.${id}` }, patch);
  } catch (e) {
    if (e.status === 409) throw new HttpError(409, 'Bu Google Ads Müşteri Kimliği zaten kayıtlı');
    throw e;
  }
  for (const [key, v] of accountCache) if (v.account?.id === id) accountCache.delete(key);
  return json({ ok: true });
}

// ------------------------------------------------------------------ Google OAuth dönüşü

async function oauthCallback(url, env) {
  const back = (status, msg) => new Response(null, {
    status: 302,
    headers: { Location: `${env.PANEL_URL}/panel.html?oauth=${status}${msg ? `&msg=${encodeURIComponent(msg)}` : ''}` },
  });

  const state = await verifyState(env.APP_SECRET, url.searchParams.get('state'));
  if (!state) return back('error', 'Bağlantı isteğinin süresi dolmuş; yeniden deneyin.');
  if (url.searchParams.get('error')) return back('error', 'Google izni verilmedi.');
  try {
    const { refreshToken, email } = await gads.exchangeCode(env, url.searchParams.get('code'));
    if (!refreshToken) return back('error', 'Google yenileme belirteci döndürmedi; yeniden deneyin.');
    await db.update(env, 'ads_accounts', { id: `eq.${state.a}` }, {
      oauth_refresh_token_enc: await encrypt(env.APP_SECRET, refreshToken),
      oauth_email: email, oauth_connected_at: new Date().toISOString(),
    });
    gads.forgetToken(state.a);
    const account = await syncAccount(env, await loadAccount(env, { id: `eq.${state.a}` }));
    return account.api_status === 'connected' ? back('ok') : back('error', account.api_status_detail);
  } catch (e) {
    return back('error', e.message);
  }
}

// ------------------------------------------------------------------ zamanlanmış eşitleme

/** Saat başı: en uzun süredir denetlenmemiş bağlı hesapların kampanya listesini yeniler */
async function refreshAccounts(env) {
  const rows = await db.select(env, 'ads_accounts', {
    api_status: 'in.(connected,error)', select: 'id', order: 'api_checked_at.asc.nullsfirst', limit: 3,
  });
  for (const r of rows) {
    const account = await loadAccount(env, { id: `eq.${r.id}` });
    if (account && gads.hasCredentials(env, account)) await syncAccount(env, account);
  }
}

export default module;
