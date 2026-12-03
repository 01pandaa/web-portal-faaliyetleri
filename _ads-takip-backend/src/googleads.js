// Google Ads API (REST) istemcisi — OAuth, kampanya listesi, IP hariç tutma (IpBlockInfo)
import { HttpError, decrypt, digits } from './util.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const SCOPE = 'https://www.googleapis.com/auth/adwords';

const apiBase = (env) => `https://googleads.googleapis.com/${env.GOOGLE_ADS_API_VERSION || 'v26'}`;
const tokenCache = new Map(); // accountId → { token, exp }

export class GoogleAdsError extends Error {
  constructor(message, { status, codes = [] } = {}) {
    super(message);
    this.status = status;
    this.codes = codes; // örn. ['resourceCountLimitExceededError:RESOURCE_LIMIT']
  }
  has(fragment) { return this.codes.some((c) => c.toLowerCase().includes(fragment.toLowerCase())); }
}

// ------------------------------------------------------------------ OAuth

export function oauthUrl(env, state) {
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${env.API_BASE_URL}/api/oauth/callback`,
    response_type: 'code',
    scope: `${SCOPE} email`,
    access_type: 'offline',
    prompt: 'consent',       // refresh_token'ın her seferinde dönmesi için
    state,
  });
  return `${AUTH_URL}?${p}`;
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new GoogleAdsError(`Google OAuth hatası: ${body.error_description || body.error || res.status}`,
      { status: res.status, codes: [`oauth:${body.error || 'unknown'}`] });
  }
  return body;
}

/** Yetkilendirme kodunu refresh_token'a çevirir */
export async function exchangeCode(env, code) {
  const t = await tokenRequest({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: `${env.API_BASE_URL}/api/oauth/callback`,
    grant_type: 'authorization_code',
  });
  let email = null;
  try { // id_token içinden e-posta (yalnızca panelde göstermek için)
    const payload = JSON.parse(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    email = payload.email || null;
  } catch { /* yoksay */ }
  return { refreshToken: t.refresh_token, email };
}

/** Hesap için geçerli access_token (bellekte ~55 dk önbelleklenir) */
async function accessToken(env, account) {
  const cached = tokenCache.get(account.id);
  if (cached && cached.exp > Date.now()) return cached.token;

  let refreshToken = null;
  if (account.oauth_refresh_token_enc) refreshToken = await decrypt(env.APP_SECRET, account.oauth_refresh_token_enc);
  else if (env.GOOGLE_ADS_REFRESH_TOKEN) refreshToken = env.GOOGLE_ADS_REFRESH_TOKEN; // ajans MCC token'ı (yedek)
  if (!refreshToken) throw new GoogleAdsError('Bu hesap için Google bağlantısı yapılmamış.', { codes: ['oauth:not_connected'] });

  const t = await tokenRequest({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  tokenCache.set(account.id, { token: t.access_token, exp: Date.now() + Math.min(t.expires_in - 300, 3300) * 1000 });
  return t.access_token;
}

export const forgetToken = (accountId) => tokenCache.delete(accountId);

/** Hesabın API çağrısı yapabilecek bir token kaynağı var mı? */
export const hasCredentials = (env, account) =>
  !!(account.oauth_refresh_token_enc || env.GOOGLE_ADS_REFRESH_TOKEN);

// ------------------------------------------------------------------ çağrı

async function call(env, account, path, body) {
  const headers = {
    Authorization: `Bearer ${await accessToken(env, account)}`,
    'developer-token': env.GOOGLE_ADS_DEVELOPER_TOKEN,
    'Content-Type': 'application/json',
  };
  const mcc = digits(account.login_customer_id || env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (mcc) headers['login-customer-id'] = mcc;

  const res = await fetch(`${apiBase(env)}/customers/${digits(account.customer_id)}/${path}`, {
    method: 'POST', headers, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = Array.isArray(data) ? data[0]?.error : data.error;
    const codes = [];
    let detailMsg = '';
    for (const d of err?.details || []) {
      for (const e of d.errors || []) {
        for (const [k, v] of Object.entries(e.errorCode || {})) codes.push(`${k}:${v}`);
        if (!detailMsg && e.message) detailMsg = e.message;
      }
    }
    if (res.status === 401) forgetToken(account.id);
    throw new GoogleAdsError(`Google Ads API: ${detailMsg || err?.message || res.status}`, { status: res.status, codes });
  }
  return data;
}

/** GAQL sorgusu (sayfalamayı kendi yürütür) */
export async function search(env, account, query) {
  const rows = [];
  let pageToken;
  do {
    const data = await call(env, account, 'googleAds:search', { query, pageToken });
    rows.push(...(data.results || []));
    pageToken = data.nextPageToken;
  } while (pageToken && rows.length < 20000);
  return rows;
}

// ------------------------------------------------------------------ işlemler

/** Etkin kampanyalar: [{ id, name }] */
export async function listCampaigns(env, account) {
  const rows = await search(env, account,
    "SELECT campaign.id, campaign.name FROM campaign WHERE campaign.status = 'ENABLED' ORDER BY campaign.name");
  return rows.map((r) => ({ id: String(r.campaign.id), name: r.campaign.name }));
}

/** Son 30 günün ortalama TBM'si ve para birimi (yoksa null) */
export async function accountCpc(env, account) {
  const rows = await search(env, account,
    'SELECT customer.currency_code, metrics.average_cpc FROM customer WHERE segments.date DURING LAST_30_DAYS');
  const r = rows[0];
  if (!r) return null;
  const micros = Number(r.metrics?.averageCpc || 0);
  return { currency: r.customer?.currencyCode || null, avgCpc: micros ? Math.round(micros / 10000) / 100 : null };
}

/**
 * Hesaptaki tüm IP hariç tutmaları, kampanyaya göre gruplu:
 * Map(campaignId → [{ resource, ip }]). Elle eklenmiş olanları da içerir;
 * 500 limiti bu gerçek sayıya göre hesaplanır.
 */
export async function listIpExclusions(env, account) {
  const rows = await search(env, account,
    `SELECT campaign.id, campaign_criterion.resource_name, campaign_criterion.ip_block.ip_address
     FROM campaign_criterion
     WHERE campaign_criterion.type = 'IP_BLOCK' AND campaign.status != 'REMOVED'`);
  const map = new Map();
  for (const r of rows) {
    const id = String(r.campaign.id);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push({ resource: r.campaignCriterion.resourceName, ip: r.campaignCriterion.ipBlock?.ipAddress || '' });
  }
  return map;
}

// CampaignCriterionService.MutateCampaignCriteria → negatif IpBlockInfo ölçütü
/**
 * Birden çok IP'yi tek çağrıda hariç tutar (kısmi başarıya izin verir).
 * @param items [{ campaignId, ip }]
 * @returns items ile aynı sırada [{ resource } | { error }]
 */
export async function addIpExclusions(env, account, items) {
  if (!items.length) return [];
  const cid = digits(account.customer_id);
  const data = await call(env, account, 'campaignCriteria:mutate', {
    partialFailure: true,
    operations: items.map((it) => ({
      create: {
        campaign: `customers/${cid}/campaigns/${digits(it.campaignId)}`,
        negative: true,
        ipBlock: { ipAddress: it.ip },
      },
    })),
  });
  // Kısmi hatalarda her hatanın hangi işleme ait olduğu fieldPathElements[0].index ile gelir
  const errors = new Map();
  for (const d of data.partialFailureError?.details || []) {
    for (const e of d.errors || []) {
      const idx = e.location?.fieldPathElements?.[0]?.index;
      if (idx !== undefined && !errors.has(Number(idx))) errors.set(Number(idx), e.message || 'Bilinmeyen hata');
    }
  }
  const fallback = data.partialFailureError?.message || 'Google Ads işlemi reddetti';
  return items.map((_, i) => {
    const resource = data.results?.[i]?.resourceName;
    return resource ? { resource } : { error: errors.get(i) || fallback };
  });
}

/** IP hariç tutmaları tek çağrıda kaldırır (zaten silinmiş olanlar hata sayılmaz) */
export async function removeIpExclusions(env, account, resourceNames) {
  const ops = resourceNames.filter(Boolean).map((r) => ({ remove: r }));
  if (!ops.length) return;
  await call(env, account, 'campaignCriteria:mutate', { partialFailure: true, operations: ops });
}

export function assertConfigured(env) {
  for (const k of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_ADS_DEVELOPER_TOKEN']) {
    if (!env[k]) throw new HttpError(500, `Sunucu yapılandırması eksik: ${k}`);
  }
}
