// @ts-nocheck
// BU DOSYA OTOMATİK ÜRETİLİR — elle düzenlemeyin. Kaynak: _ads-takip-backend/src, üretici: build.py
// Supabase > Edge Functions > "ads-takip" işlevine tamamı yapıştırılır. "Verify JWT" KAPALI olmalıdır.

// ===== src/util.js =====
const __util = (() => {
  // Ortak yardımcılar: JSON yanıt, şifreleme, IP işlemleri

  class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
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
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  async function hmacKey(secret) {
    return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }

  /** HMAC-SHA256 → hex */
  async function hmacHex(secret, message) {
    return toHex(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(message)));
  }

  /** IP'nin hesap bazlı takma adı (sayım ve eşleştirme bunun üzerinden yapılır) */
  async function hashIp(env, accountId, ip) {
    return (await hmacHex(env.APP_SECRET, `ip:${accountId}:${ip}`)).slice(0, 40);
  }

  async function aesKey(secret) {
    const raw = await crypto.subtle.digest('SHA-256', enc.encode(`aes:${secret}`));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }

  /** AES-256-GCM şifreleme → "iv.ciphertext" (base64url) */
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

  /** İmzalı, süreli durum belirteci (OAuth "state" için) */
  async function signState(secret, data, ttlSeconds = 600) {
    const body = b64url(enc.encode(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
    return `${body}.${(await hmacHex(secret, `state:${body}`)).slice(0, 32)}`;
  }

  async function verifyState(secret, token) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const expected = (await hmacHex(secret, `state:${body}`)).slice(0, 32);
    if (!timingSafeEqual(sig, expected)) return null;
    try {
      const data = JSON.parse(dec.decode(unb64url(body)));
      return data.exp > Date.now() / 1000 ? data : null;
    } catch { return null; }
  }

  function timingSafeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  // ------------------------------------------------------------------ IP

  const isIPv4 = (ip) => {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip || '');
    return !!m && m.slice(1).every((n) => Number(n) <= 255);
  };
  const isIPv6 = (ip) => /^[0-9a-f:]+$/i.test(ip || '') && (ip.match(/:/g) || []).length >= 2;
  const isIP = (ip) => isIPv4(ip) || isIPv6(ip);

  /** IPv6'yı 8 gruba açar (":: " kısaltmasını çözer) */
  function expandIPv6(ip) {
    let [head, tail] = ip.toLowerCase().split('::');
    const h = head ? head.split(':') : [];
    const t = tail !== undefined ? (tail ? tail.split(':') : []) : null;
    const groups = t === null ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
    return groups.map((g) => g.replace(/^0+(?=.)/, ''));
  }

  /** Panelde gösterilecek maskeli IP: 85.105.12.xxx / 2a02:4e0:2d:xxxx */
  function maskIp(ip) {
    if (isIPv4(ip)) return ip.replace(/\.\d+$/, '.xxx');
    if (isIPv6(ip)) return `${expandIPv6(ip).slice(0, 3).join(':')}:xxxx`;
    return 'xxx';
  }

  /**
   * Google Ads'e gönderilecek hariç tutma değeri.
   * IPv6 adresleri cihaz bazında sürekli değiştiği için varsayılan olarak /64 bloğu engellenir.
   */
  function exclusionTarget(ip, ipv6Prefix64 = true) {
    if (isIPv6(ip) && ipv6Prefix64) return `${expandIPv6(ip).slice(0, 4).join(':')}::/64`;
    return ip;
  }

  function ipv4ToInt(ip) {
    return ip.split('.').reduce((acc, n) => (acc << 8) + Number(n), 0) >>> 0;
  }

  /** IP, beyaz listedeki bir IP veya CIDR ile eşleşiyor mu? */
  function ipInList(ip, list) {
    for (const raw of list || []) {
      const entry = String(raw).trim();
      if (!entry) continue;
      const [base, bitsRaw] = entry.split('/');
      if (isIPv4(ip) && isIPv4(base)) {
        const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
        if (!(bits >= 0 && bits <= 32)) continue;
        const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
        if ((ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask)) return true;
      } else if (isIPv6(ip) && isIPv6(base)) {
        const bits = bitsRaw === undefined ? 128 : Number(bitsRaw);
        if (!(bits >= 0 && bits <= 128)) continue;
        const toBin = (a) => expandIPv6(a).map((g) => parseInt(g, 16).toString(2).padStart(16, '0')).join('');
        if (toBin(ip).slice(0, bits) === toBin(base).slice(0, bits)) return true;
      }
    }
    return false;
  }

  /** "123-456-7890" → "1234567890" */
  const digits = (s) => String(s || '').replace(/\D/g, '');
  return { HttpError, json, hmacHex, hashIp, encrypt, decrypt, signState, verifyState, isIPv4, isIPv6, isIP, expandIPv6, maskIp, exclusionTarget, ipInList, digits };
})();

// ===== src/risk.js =====
const __risk = (() => {
  // Risk puanlama: User-Agent çözümleme, bot / VPN sinyalleri ve kural değerlendirme.
  // Bu dosya saf fonksiyonlardan oluşur (ağ / veritabanı erişimi yok), test edilebilir.

  const BOT_UA = /(bot\b|crawler|spider|scrapy|headless|phantomjs|selenium|puppeteer|playwright|python-requests|python-urllib|aiohttp|httpx|curl\/|wget\/|libwww|go-http-client|okhttp|java\/|apache-httpclient|node-fetch|axios|postmanruntime|httpclient|lighthouse|pingdom|uptimerobot|semrush|ahrefs|mj12|dotbot|bytespider|petalbot)/i;

  /** User-Agent'tan cihaz / tarayıcı / işletim sistemi */
  function parseUA(ua = '') {
    const s = String(ua);
    let os = 'Bilinmiyor';
    if (/windows nt/i.test(s)) os = 'Windows';
    else if (/android/i.test(s)) os = 'Android';
    else if (/iphone|ipad|ipod/i.test(s)) os = 'iOS';
    else if (/mac os x/i.test(s)) os = 'macOS';
    else if (/cros/i.test(s)) os = 'ChromeOS';
    else if (/linux/i.test(s)) os = 'Linux';

    let browser = 'Bilinmiyor';
    if (/edg(e|a|ios)?\//i.test(s)) browser = 'Edge';
    else if (/opr\/|opera/i.test(s)) browser = 'Opera';
    else if (/yabrowser/i.test(s)) browser = 'Yandex';
    else if (/samsungbrowser/i.test(s)) browser = 'Samsung Internet';
    else if (/firefox|fxios/i.test(s)) browser = 'Firefox';
    else if (/chrome|crios/i.test(s)) browser = 'Chrome';
    else if (/safari/i.test(s)) browser = 'Safari';

    let device = 'Masaüstü';
    if (/ipad|tablet|sm-t\d|android(?!.*mobile)/i.test(s)) device = 'Tablet';
    else if (/mobi|iphone|ipod|android/i.test(s)) device = 'Mobil';

    return { device, browser, os };
  }

  /** Bot / otomasyon sinyalleri → neden kodları (boşsa temiz) */
  function botSignals(ua, client = {}) {
    const reasons = [];
    if (!ua || ua.length < 20) reasons.push('ua_missing');
    else if (BOT_UA.test(ua)) reasons.push('ua_bot');
    if (client.wd === true) reasons.push('webdriver');
    if (ua && ua.length >= 20 && !BOT_UA.test(ua)) {
      if (Number(client.sw) === 0 || Number(client.sh) === 0) reasons.push('no_screen');
      if (Number(client.langs) === 0 && !client.lang) reasons.push('no_language');
    }
    return reasons;
  }

  // Barındırma / VPN sağlayıcılarına ait bilinen ağlar (ASN). Ev ve mobil internet
  // aboneleri bu ağlardan çıkmaz; buradan gelen reklam tıklaması büyük olasılıkla
  // VPN, proxy ya da sunucu kaynaklıdır. Liste sezgiseldir, %100 kapsayıcı değildir.
  const DATACENTER_ASNS = new Set([
    16509, 14618, 8987,          // Amazon AWS
    396982,                      // Google Cloud
    8075,                        // Microsoft Azure
    14061,                       // DigitalOcean
    16276,                       // OVH
    24940, 213230,               // Hetzner
    63949,                       // Akamai / Linode
    20473,                       // Vultr
    9009,                        // M247 (VPN altyapısı)
    60068, 212238,               // Datacamp / CDN77 (VPN altyapısı)
    13335,                       // Cloudflare (WARP)
    36351,                       // IBM SoftLayer
    45102, 37963,                // Alibaba Cloud
    132203, 45090,               // Tencent Cloud
    51167,                       // Contabo
    62240,                       // Clouvider
    136787, 207137,              // PacketHub (NordVPN altyapısı)
    202425, 49981, 53667, 46606, 29802, 62904, 55286, 8100, 35916, 40676, 398101, 31898,
  ]);
  const DATACENTER_ORG = /\b(hosting|vpn|proxy|data ?cent(er|re)|server|vps|colo(cation)?|cloud)\b/i;

  function isDatacenter(asn, asOrg) {
    if (asn && DATACENTER_ASNS.has(Number(asn))) return true;
    return !!asOrg && DATACENTER_ORG.test(asOrg);
  }

  const POINTS = { off: 0, flag: 40, block: 100 };
  const SUSPICIOUS_THRESHOLD = 40;

  /**
   * Kuralları değerlendirir.
   * @param rules  protection_rules satırı
   * @param s      { clicksInWindow, bounces24h, botReasons[], datacenter, dupGclid }
   *               clicksInWindow: pencere içindeki tıklama sayısı (bu tıklama DAHİL)
   * @returns { score 0-100, reasons[], status: clean|suspicious, shouldBlock }
   */
  function evaluate(rules, s) {
    let score = 0;
    const reasons = [];

    if (rules.freq_action !== 'off' && s.clicksInWindow > rules.freq_max_clicks) {
      score += POINTS[rules.freq_action];
      reasons.push(`freq:${s.clicksInWindow}/${rules.freq_window_minutes}dk`);
    }
    if (rules.bot_action !== 'off' && s.botReasons && s.botReasons.length) {
      score += POINTS[rules.bot_action];
      reasons.push(...s.botReasons.map((r) => `bot:${r}`));
    }
    if (rules.vpn_action !== 'off' && s.datacenter) {
      score += POINTS[rules.vpn_action];
      reasons.push('vpn_datacenter');
    }
    if (rules.bounce_action !== 'off' && s.bounces24h >= rules.bounce_repeat_count) {
      score += POINTS[rules.bounce_action];
      reasons.push(`bounce:${s.bounces24h}x`);
    }
    // Aynı gclid'in yeniden kullanılması (yenileme / kopyalanmış bağlantı): bilgi amaçlı, hafif sinyal
    if (s.dupGclid) { score += 10; reasons.push('gclid_duplicate'); }

    score = Math.min(100, score);
    return {
      score,
      reasons,
      status: score >= SUSPICIOUS_THRESHOLD ? 'suspicious' : 'clean',
      shouldBlock: !!rules.auto_block_enabled && score >= rules.block_threshold,
    };
  }
  return { parseUA, botSignals, isDatacenter, SUSPICIOUS_THRESHOLD, evaluate };
})();

// ===== src/db.js =====
const __db = (() => {
  // Supabase (PostgREST) erişimi — service_role anahtarıyla, bağımlılıksız fetch.
  const { HttpError } = __util;

  function headers(env, extra = {}) {
    return {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  async function request(env, path, init) {
    const res = await fetch(`${env.SUPABASE_URL}${path}`, init);
    const text = await res.text();
    const body = text ? safeJson(text) : null;
    if (!res.ok) {
      const msg = (body && (body.message || body.msg || body.error_description || body.error)) || text || res.statusText;
      const err = new HttpError(res.status === 409 ? 409 : 502, `Veritabanı hatası: ${msg}`);
      err.code = body && body.code;
      throw err;
    }
    return body;
  }
  const safeJson = (t) => { try { return JSON.parse(t); } catch { return t; } };

  /** Sorgu dizesi kurar: { id: 'eq.5', select: '*' } */
  const qs = (params = {}) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.append(k, v);
    const s = u.toString();
    return s ? `?${s}` : '';
  };

  const db = {
    select: (env, table, params) =>
      request(env, `/rest/v1/${table}${qs(params)}`, { headers: headers(env) }),

    async one(env, table, params) {
      const rows = await db.select(env, table, { ...params, limit: 1 });
      return rows && rows[0] ? rows[0] : null;
    },

    insert: (env, table, rows, { returning = true } = {}) =>
      request(env, `/rest/v1/${table}`, {
        method: 'POST',
        headers: headers(env, { Prefer: returning ? 'return=representation' : 'return=minimal' }),
        body: JSON.stringify(rows),
      }),

    update: (env, table, params, patch, { returning = false } = {}) =>
      request(env, `/rest/v1/${table}${qs(params)}`, {
        method: 'PATCH',
        headers: headers(env, { Prefer: returning ? 'return=representation' : 'return=minimal' }),
        body: JSON.stringify(patch),
      }),

    remove: (env, table, params) =>
      request(env, `/rest/v1/${table}${qs(params)}`, { method: 'DELETE', headers: headers(env) }),

    rpc: (env, fn, args = {}) =>
      request(env, `/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(env), body: JSON.stringify(args) }),

    async count(env, table, params) {
      const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}${qs({ ...params, select: 'id' })}`, {
        method: 'HEAD', headers: headers(env, { Prefer: 'count=exact' }),
      });
      const range = res.headers.get('content-range') || '*/0';
      return Number(range.split('/')[1]) || 0;
    },

    // ---- Supabase Auth (yönetici) ----
    createAuthUser: (env, email, password) =>
      request(env, '/auth/v1/admin/users', {
        method: 'POST', headers: headers(env),
        body: JSON.stringify({ email, password, email_confirm: true }),
      }),

    deleteAuthUser: (env, id) =>
      request(env, `/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: headers(env) }),

    /** Tarayıcıdan gelen oturum belirtecini doğrular, auth kullanıcısını döndürür */
    async authUser(env, accessToken) {
      const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${accessToken}` },
      });
      return res.ok ? res.json() : null;
    },
  };
  return { db };
})();

// ===== src/googleads.js =====
const __googleads = (() => {
  // Google Ads API (REST) istemcisi — OAuth, kampanya listesi, IP hariç tutma (IpBlockInfo)
  const { HttpError, decrypt, digits } = __util;

  const TOKEN_URL = 'https://oauth2.googleapis.com/token';
  const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
  const SCOPE = 'https://www.googleapis.com/auth/adwords';

  const apiBase = (env) => `https://googleads.googleapis.com/${env.GOOGLE_ADS_API_VERSION || 'v26'}`;
  const tokenCache = new Map(); // accountId → { token, exp }

  class GoogleAdsError extends Error {
    constructor(message, { status, codes = [] } = {}) {
      super(message);
      this.status = status;
      this.codes = codes; // örn. ['resourceCountLimitExceededError:RESOURCE_LIMIT']
    }
    has(fragment) { return this.codes.some((c) => c.toLowerCase().includes(fragment.toLowerCase())); }
  }

  // ------------------------------------------------------------------ OAuth

  function oauthUrl(env, state) {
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
  async function exchangeCode(env, code) {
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

  const forgetToken = (accountId) => tokenCache.delete(accountId);

  /** Hesabın API çağrısı yapabilecek bir token kaynağı var mı? */
  const hasCredentials = (env, account) =>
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
  async function search(env, account, query) {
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
  async function listCampaigns(env, account) {
    const rows = await search(env, account,
      "SELECT campaign.id, campaign.name FROM campaign WHERE campaign.status = 'ENABLED' ORDER BY campaign.name");
    return rows.map((r) => ({ id: String(r.campaign.id), name: r.campaign.name }));
  }

  /** Son 30 günün ortalama TBM'si ve para birimi (yoksa null) */
  async function accountCpc(env, account) {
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
  async function listIpExclusions(env, account) {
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
  async function addIpExclusions(env, account, items) {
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
  async function removeIpExclusions(env, account, resourceNames) {
    const ops = resourceNames.filter(Boolean).map((r) => ({ remove: r }));
    if (!ops.length) return;
    await call(env, account, 'campaignCriteria:mutate', { partialFailure: true, operations: ops });
  }

  function assertConfigured(env) {
    for (const k of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_ADS_DEVELOPER_TOKEN']) {
      if (!env[k]) throw new HttpError(500, `Sunucu yapılandırması eksik: ${k}`);
    }
  }
  return { GoogleAdsError, oauthUrl, exchangeCode, forgetToken, hasCredentials, search, listCampaigns, accountCpc, listIpExclusions, addIpExclusions, removeIpExclusions, assertConfigured };
})();

// ===== src/blocker.js =====
const __blocker = (() => {
  // IP engelleme servisi: blocked_ips kayıtları + Google Ads IP hariç tutma + FIFO döndürme
  const { db } = __db;
  const { HttpError, exclusionTarget, ipInList, hashIp } = __util;
  const gads = __googleads;
  const { SUSPICIOUS_THRESHOLD } = __risk;

  const LIVE = 'in.(pending,active,failed)';
  const MAX_ATTEMPTS = 5;

  /** Hesabı kurallarıyla birlikte getirir (rules alanı tek nesne olarak) */
  async function loadAccount(env, filter) {
    const acc = await db.one(env, 'ads_accounts', { ...filter, select: '*,protection_rules(*)' });
    if (!acc) return null;
    const r = acc.protection_rules;
    acc.rules = Array.isArray(r) ? r[0] : r;
    delete acc.protection_rules;
    return acc;
  }

  /**
   * Google Ads bağlantısını sınar; kampanya listesini ve ortalama TBM'yi önbelleğe alır.
   * Başarı / hata durumunu ads_accounts.api_status alanına yazar.
   */
  async function syncAccount(env, account) {
    const patch = { api_checked_at: new Date().toISOString() };
    try {
      gads.assertConfigured(env);
      patch.campaigns = await gads.listCampaigns(env, account);
      const cpc = await gads.accountCpc(env, account).catch(() => null);
      if (cpc?.currency) patch.currency = cpc.currency;
      if (cpc?.avgCpc && !account.avg_cpc_manual) patch.avg_cpc = cpc.avgCpc;
      patch.api_status = 'connected';
      patch.api_status_detail = `${patch.campaigns.length} etkin kampanya`;
    } catch (e) {
      patch.api_status = gads.hasCredentials(env, account) ? 'error' : 'pending';
      patch.api_status_detail = String(e.message || e).slice(0, 500);
    }
    await db.update(env, 'ads_accounts', { id: `eq.${account.id}` }, patch);
    return Object.assign(account, patch);
  }

  /**
   * Bir IP'yi engeller: blocked_ips satırlarını açar ve Google Ads'e gönderir.
   * @param o { ip, campaignId?, source: 'auto'|'manual', reason?, score?, userId? }
   * @returns { skipped? , ip, active, pending, failed }
   */
  async function blockIp(env, account, o) {
    const rules = account.rules;
    if (ipInList(o.ip, rules.ip_whitelist)) return { skipped: 'whitelist', ip: o.ip };

    const target = exclusionTarget(o.ip, rules.ipv6_block_prefix64);
    const ipHash = await hashIp(env, account.id, o.ip);
    const cached = account.campaigns || [];

    // Kapsam: yalnızca tıklanan kampanya ya da hesaptaki tüm etkin kampanyalar
    let campaigns;
    if (rules.block_scope === 'campaign' && o.campaignId) {
      campaigns = [{ id: String(o.campaignId), name: cached.find((c) => c.id === String(o.campaignId))?.name || null }];
    } else {
      campaigns = cached.length ? cached : [{ id: '*', name: null }]; // '*' = kampanyalar öğrenilince açılır
    }

    const existing = await db.select(env, 'blocked_ips', {
      account_id: `eq.${account.id}`, ip: `eq.${target}`, status: LIVE, select: '*',
    });
    const have = new Set(existing.map((r) => r.campaign_id));
    const now = new Date();
    const fresh = campaigns.filter((c) => !have.has(c.id)).map((c) => ({
      account_id: account.id,
      ip: target,
      ip_hash: ipHash,
      campaign_id: c.id,
      campaign_name: c.name,
      source: o.source || 'auto',
      reason: o.reason || null,
      risk_score: o.score ?? null,
      created_by: o.userId || null,
      expires_at: rules.block_duration_days > 0
        ? new Date(now.getTime() + rules.block_duration_days * 86400000).toISOString() : null,
    }));
    let inserted = [];
    try {
      if (fresh.length) inserted = await db.insert(env, 'blocked_ips', fresh);
    } catch (e) {
      // Aynı IP için eşzamanlı ikinci istek satırları zaten açtı; kuyruk gerisini halleder
      if (e.status === 409) return { ip: target, active: 0, pending: fresh.length, failed: 0, error: null };
      throw e;
    }

    // Bu IP'nin tıklamalarını panelde "Engellendi" göster
    await db.update(env, 'click_logs',
      { account_id: `eq.${account.id}`, ip_hash: `eq.${ipHash}`, status: 'neq.blocked' }, { status: 'blocked' });

    const rows = [...existing.filter((r) => r.status !== 'active'), ...inserted];
    const pushed = await pushRows(env, account, rows);
    const all = [...existing.filter((r) => r.status === 'active'), ...pushed];
    return {
      ip: target,
      active: all.filter((r) => r.status === 'active').length,
      pending: all.filter((r) => r.status === 'pending').length,
      failed: all.filter((r) => r.status === 'failed').length,
      error: all.find((r) => r.status === 'failed')?.error || null,
    };
  }

  /**
   * Bekleyen blocked_ips satırlarını Google Ads'e yazar (tek hesap için toplu).
   *  1) Hesaptaki mevcut IP hariç tutmaları tek sorguyla okunur.
   *  2) Zaten hariç tutulmuş IP'ler sahiplenilir.
   *  3) Kampanya limiti (varsayılan 500) aşılacaksa panelin eklediği en eski / en uzun
   *     süredir görülmeyen IP'ler çıkarılır (FIFO).
   *  4) Yeni IP'ler tek mutate çağrısıyla eklenir.
   * @returns güncel satırlar
   */
  async function pushRows(env, account, rows) {
    rows = rows.filter((r) => r.campaign_id !== '*' && r.status !== 'active');
    if (!rows.length || !gads.hasCredentials(env, account)) return rows;

    const stamp = new Date().toISOString();
    let current;
    try {
      gads.assertConfigured(env);
      current = await gads.listIpExclusions(env, account);
    } catch (e) {
      return saveRows(env, rows.map((r) => fail(r, e.message)));
    }

    const { toAdd, done, evictResources, evictIds } = await planRows(env, account, rows, current);

    try {
      if (evictResources.length) {
        await gads.removeIpExclusions(env, account, evictResources);
        await db.update(env, 'blocked_ips', { id: `in.(${evictIds.join(',')})` },
          { status: 'rotated', removed_at: stamp, criterion_resource: null });
      }
      const results = await gads.addIpExclusions(env, account,
        toAdd.map((r) => ({ campaignId: r.campaign_id, ip: r.ip })));
      toAdd.forEach((r, i) => {
        done.push(results[i].resource
          ? { ...r, status: 'active', criterion_resource: results[i].resource, error: null }
          : fail(r, results[i].error));
      });
    } catch (e) {
      const handled = new Set(done.map((r) => r.id));
      for (const r of toAdd) if (!handled.has(r.id)) done.push(fail(r, e.message));
    }
    return saveRows(env, done);
  }

  /**
   * Hangi satırın ekleneceğini, hangisinin zaten Google'da olduğunu ve limit için
   * hangi eski kayıtların çıkarılacağını hesaplar (Google'a yazmaz).
   * @param current Map(campaignId → [{ resource, ip }])  Google Ads'teki mevcut durum
   */
  async function planRows(env, account, rows, current) {
    const limit = account.rules.max_ips_per_campaign;
    const toAdd = [];
    const done = [];
    const evictResources = [];
    const evictIds = [];

    const byCampaign = new Map();
    for (const r of rows) {
      if (!byCampaign.has(r.campaign_id)) byCampaign.set(r.campaign_id, []);
      byCampaign.get(r.campaign_id).push(r);
    }

    for (const [campaignId, list] of byCampaign) {
      const onGoogle = current.get(campaignId) || [];
      const adds = [];
      for (const r of list) {
        const dup = onGoogle.find((e) => e.ip === r.ip);
        if (dup) done.push({ ...r, status: 'active', criterion_resource: dup.resource, error: null });
        else adds.push(r);
      }
      let overflow = onGoogle.length + adds.length - limit;
      if (overflow > 0) {
        // FIFO: panelin eklediği en eski / pasif kayıtlar (elle Google Ads'ten eklenenlere dokunulmaz)
        const victims = await db.select(env, 'blocked_ips', {
          account_id: `eq.${account.id}`, campaign_id: `eq.${campaignId}`, status: 'eq.active',
          criterion_resource: 'not.is.null', select: 'id,criterion_resource',
          order: 'last_seen_at.asc,blocked_at.asc', limit: overflow,
        });
        for (const v of victims) { evictResources.push(v.criterion_resource); evictIds.push(v.id); }
        overflow -= victims.length;
        // Yer açılamayan fazlalık: en son gelenler beklemeye alınır
        while (overflow > 0 && adds.length) {
          done.push(fail(adds.pop(), `Kampanyada ${limit} IP limiti dolu; çıkarılabilecek panel kaydı yok.`));
          overflow--;
        }
      }
      toAdd.push(...adds);
    }
    return { toAdd, done, evictResources, evictIds };
  }

  function fail(row, message) {
    return { ...row, status: 'failed', error: String(message || 'Hata').slice(0, 500), attempts: (row.attempts || 0) + 1 };
  }

  /** Satırları tek istekle günceller (id üzerinden upsert) */
  async function saveRows(env, rows) {
    if (!rows.length) return rows;
    await fetch(`${env.SUPABASE_URL}/rest/v1/blocked_ips?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(rows),
    }).then(async (res) => {
      if (!res.ok) throw new HttpError(502, `blocked_ips güncellenemedi: ${await res.text()}`);
    });
    return rows;
  }

  /**
   * Bir IP'nin engelini kaldırır (tüm kampanyalardan).
   * @param o { ipHash } veya { ip }
   */
  async function unblockIp(env, account, o, finalStatus = 'removed') {
    const filter = { account_id: `eq.${account.id}`, status: LIVE, select: 'id,ip,ip_hash,criterion_resource' };
    if (o.ipHash) filter.ip_hash = `eq.${o.ipHash}`; else filter.ip = `eq.${o.ip}`;
    const rows = await db.select(env, 'blocked_ips', filter);
    if (!rows.length) return { removed: 0 };

    const stamp = new Date().toISOString();
    const onGoogle = rows.filter((r) => r.criterion_resource);
    if (onGoogle.length && !gads.hasCredentials(env, account)) {
      // Betik modu: Google Ads'ten çıkarma işini bir sonraki betik çalışması yapar
      await db.update(env, 'blocked_ips', { id: `in.(${onGoogle.map((r) => r.id).join(',')})` },
        { status: 'removing', removed_at: stamp });
      const rest = rows.filter((r) => !r.criterion_resource);
      if (rest.length) {
        await db.update(env, 'blocked_ips', { id: `in.(${rest.map((r) => r.id).join(',')})` },
          { status: finalStatus, removed_at: stamp });
      }
    } else {
      if (onGoogle.length) await gads.removeIpExclusions(env, account, onGoogle.map((r) => r.criterion_resource)); // hata olursa satırlar değişmez
      await db.update(env, 'blocked_ips', { id: `in.(${rows.map((r) => r.id).join(',')})` },
        { status: finalStatus, removed_at: stamp, criterion_resource: null });
    }

    // Tıklama kayıtlarını puanlarına göre eski durumuna döndür
    const base = { account_id: `eq.${account.id}`, ip_hash: `eq.${rows[0].ip_hash}`, status: 'eq.blocked' };
    await db.update(env, 'click_logs', { ...base, risk_score: `gte.${SUSPICIOUS_THRESHOLD}` }, { status: 'suspicious' });
    await db.update(env, 'click_logs', { ...base, risk_score: `lt.${SUSPICIOUS_THRESHOLD}` }, { status: 'clean' });
    return { removed: rows.length, ip: rows[0].ip };
  }

  /**
   * Cron: bekleyen / hatalı engelleri yeniden dener, süresi dolanları kaldırır.
   * Çalıştırma başına sınırlı sayıda hesap işlenir; kalanlar bir sonraki dakikada ele alınır.
   */
  async function processQueue(env) {
    const maxAccounts = Number(env.MAX_ACCOUNTS_PER_RUN || 10);
    const summary = { accounts: 0, pushed: 0, expired: 0 };

    // 1) Süresi dolan engeller
    const expired = await db.select(env, 'blocked_ips', {
      status: 'eq.active', expires_at: `lt.${new Date().toISOString()}`,
      select: 'account_id,ip_hash', order: 'expires_at.asc', limit: 20,
    });
    const expiredByAccount = new Map();
    for (const r of expired) if (!expiredByAccount.has(r.account_id)) expiredByAccount.set(r.account_id, r.ip_hash);
    for (const [accountId, ipHash] of [...expiredByAccount].slice(0, 1)) {
      const account = await loadAccount(env, { id: `eq.${accountId}` });
      if (!account) continue;
      try { await unblockIp(env, account, { ipHash }, 'expired'); summary.expired++; } catch (e) { console.error('expire', e.message); }
    }

    // 2) Bekleyen / hatalı satırlar
    const queue = await db.select(env, 'blocked_ips', {
      status: 'in.(pending,failed)', attempts: `lt.${MAX_ATTEMPTS}`,
      select: '*', order: 'attempts.asc,blocked_at.asc', limit: 300,
    });
    const byAccount = new Map();
    for (const r of queue) {
      if (!byAccount.has(r.account_id)) byAccount.set(r.account_id, []);
      byAccount.get(r.account_id).push(r);
    }

    for (const [accountId, rows] of byAccount) {
      if (summary.accounts >= maxAccounts) break;
      const account = await loadAccount(env, { id: `eq.${accountId}` });
      if (!account || !account.protection_enabled || !gads.hasCredentials(env, account)) continue;
      summary.accounts++;

      if (rows.some((r) => r.campaign_id === '*') && !(account.campaigns || []).length) await syncAccount(env, account);
      const work = await expandWild(env, account, rows);
      try {
        const out = await pushRows(env, account, work.slice(0, 200));
        summary.pushed += out.filter((r) => r.status === 'active').length;
      } catch (e) { console.error('pushRows', accountId, e.message); }
    }
    return summary;
  }

  /** '*' (kampanyası bilinmeyen) satırları hesabın kampanyalarına açar; açılmış satır listesini döndürür */
  async function expandWild(env, account, rows) {
    const wild = rows.filter((r) => r.campaign_id === '*');
    const work = rows.filter((r) => r.campaign_id !== '*');
    if (!wild.length || !(account.campaigns || []).length) return work;
    const have = new Set(work.map((r) => `${r.campaign_id}|${r.ip}`));
    const expanded = [];
    for (const w of wild) {
      for (const c of account.campaigns) {
        if (have.has(`${c.id}|${w.ip}`)) continue;
        have.add(`${c.id}|${w.ip}`);
        const { id, ...rest } = w;
        expanded.push({ ...rest, campaign_id: c.id, campaign_name: c.name });
      }
    }
    await db.remove(env, 'blocked_ips', { id: `in.(${wild.map((w) => w.id).join(',')})` });
    if (expanded.length) {
      try { work.push(...await db.insert(env, 'blocked_ips', expanded)); }
      catch (e) { if (e.status !== 409) throw e; } // başka bir istek aynı satırları açmış
    }
    return work;
  }

  // ---------------------------------------------------------------------------
  //  Betik modu: Google Ads hesabının içinde çalışan betik (Google Ads Scripts)
  //  saatte bir "plan" ister, IP'leri kendisi ekleyip çıkarır ve sonucu "report" eder.
  //  Geliştirici belirteci ve OAuth gerektirmez.
  // ---------------------------------------------------------------------------

  const quoteList = (list) => `in.(${list.map((v) => `"${String(v).replace(/["\\]/g, '')}"`).join(',')})`;

  /**
   * @param p { campaigns:[{id,name}], exclusions:[{c,r,ip}], currency?, avg_cpc? }
   * @returns { remove:[resource], add:[{id,c,ip}] }
   */
  async function scriptPlan(env, account, p) {
    const now = new Date().toISOString();
    const campaigns = (Array.isArray(p.campaigns) ? p.campaigns : []).slice(0, 2000)
      .map((c) => ({ id: String(c.id), name: String(c.name || '').slice(0, 200) }))
      .filter((c) => /^\d+$/.test(c.id));
    const current = new Map();
    for (const e of (Array.isArray(p.exclusions) ? p.exclusions : []).slice(0, 200000)) {
      const id = String(e.c);
      if (!current.has(id)) current.set(id, []);
      current.get(id).push({ resource: String(e.r), ip: String(e.ip || '') });
    }

    const patch = {
      campaigns, api_status: 'connected', api_checked_at: now, script_synced_at: now,
      api_status_detail: `Google Ads betiği · ${campaigns.length} etkin kampanya`,
    };
    if (p.currency) patch.currency = String(p.currency).slice(0, 3).toUpperCase();
    if (Number(p.avg_cpc) > 0 && !account.avg_cpc_manual) patch.avg_cpc = Math.round(Number(p.avg_cpc) * 100) / 100;
    await db.update(env, 'ads_accounts', { id: `eq.${account.id}` }, patch);
    Object.assign(account, patch);

    // Eklenecekler
    const queue = await db.select(env, 'blocked_ips', {
      account_id: `eq.${account.id}`, status: 'in.(pending,failed)', attempts: 'lt.8',
      select: '*', order: 'blocked_at.asc', limit: 300,
    });
    const valid = new Set(campaigns.map((c) => c.id));
    const work = (await expandWild(env, account, queue)).filter((r) => valid.has(r.campaign_id));
    const plan = await planRows(env, account, work, current);
    await saveRows(env, plan.done);

    // Çıkarılacaklar: engeli kaldırılanlar + limit için döndürülenler
    const removing = await db.select(env, 'blocked_ips', {
      account_id: `eq.${account.id}`, status: 'eq.removing', criterion_resource: 'not.is.null',
      select: 'id,criterion_resource', limit: 500,
    });
    const present = new Set([...current.values()].flat().map((e) => e.resource));
    const gone = removing.filter((r) => !present.has(r.criterion_resource));
    if (gone.length) { // Google Ads'ten zaten silinmiş
      await db.update(env, 'blocked_ips', { id: `in.(${gone.map((r) => r.id).join(',')})` },
        { status: 'removed', criterion_resource: null });
    }
    // İlk kurulumda 14 gün, sonrasında 3 günlük tıklama raporu istenir (Google verisi gecikmeli kesinleşir)
    const known = await db.one(env, 'google_daily', { account_id: `eq.${account.id}`, select: 'day' });
    return {
      click_days: known ? 3 : 14,
      remove: [...plan.evictResources, ...removing.filter((r) => present.has(r.criterion_resource)).map((r) => r.criterion_resource)],
      add: plan.toAdd.slice(0, 200).map((r) => ({ id: r.id, c: r.campaign_id, ip: r.ip })),
    };
  }

  /**
   * Google'ın kendi tıklama raporunu kaydeder.
   * @param p { daily:[{day,clicks,cost,invalid_clicks}], clicks:[{gclid,click_type,day,campaign_id,city,keyword,device,clicks}] }
   */
  async function scriptClicks(env, account, p) {
    const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v));
    const n = (v) => Math.max(0, Number(v) || 0);
    const s = (v, max) => (v ? String(v).slice(0, max) : null);
    const daily = (Array.isArray(p.daily) ? p.daily : []).filter((d) => isDay(d.day)).slice(0, 31)
      .map((d) => ({ day: d.day, clicks: Math.round(n(d.clicks)), cost: n(d.cost), invalid_clicks: Math.round(n(d.invalid_clicks)) }));
    const clicks = (Array.isArray(p.clicks) ? p.clicks : []).filter((c) => c.gclid && isDay(c.day)).slice(0, 20000)
      .map((c) => ({
        gclid: s(c.gclid, 255), click_type: s(c.click_type, 60), day: c.day, campaign_id: s(c.campaign_id, 20),
        city: s(c.city, 120), keyword: s(c.keyword, 120), device: s(c.device, 30), clicks: Math.max(1, Math.round(n(c.clicks))),
      }));
    await db.rpc(env, 'wpf_google_ingest', { p_account: account.id, p_daily: daily, p_clicks: clicks });
    return { ok: true, days: daily.length, clicks: clicks.length };
  }

  /** @param p { added:[{id, r?:resource, e?:hata}], removed:[resource] } */
  async function scriptReport(env, account, p) {
    const stamp = new Date().toISOString();
    const removed = (Array.isArray(p.removed) ? p.removed : []).map(String).filter((r) => /^customers\/\d+\/campaignCriteria\/[\d~]+$/.test(r)).slice(0, 1000);
    if (removed.length) {
      const rows = await db.select(env, 'blocked_ips', {
        account_id: `eq.${account.id}`, criterion_resource: quoteList(removed), select: 'id,status',
      });
      const byStatus = { removed: [], rotated: [] };
      for (const r of rows) byStatus[r.status === 'removing' ? 'removed' : 'rotated'].push(r.id);
      for (const [status, ids] of Object.entries(byStatus)) {
        if (ids.length) await db.update(env, 'blocked_ips', { id: `in.(${ids.join(',')})` }, { status, removed_at: stamp, criterion_resource: null });
      }
    }
    const added = (Array.isArray(p.added) ? p.added : []).filter((a) => /^[0-9a-f-]{36}$/.test(String(a.id))).slice(0, 500);
    if (added.length) {
      const rows = await db.select(env, 'blocked_ips', {
        account_id: `eq.${account.id}`, id: `in.(${added.map((a) => a.id).join(',')})`, status: 'in.(pending,failed)', select: '*',
      });
      const byId = new Map(added.map((a) => [a.id, a]));
      await saveRows(env, rows.map((r) => {
        const a = byId.get(r.id);
        return a.r ? { ...r, status: 'active', criterion_resource: String(a.r).slice(0, 200), error: null } : fail(r, a.e || 'Google Ads reddetti');
      }));
    }
    return { ok: true };
  }
  return { loadAccount, syncAccount, blockIp, pushRows, planRows, unblockIp, processQueue, scriptPlan, scriptClicks, scriptReport };
})();

// ===== src/index.js =====
const __index = (() => {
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

  const { db } = __db;
  const { HttpError, json, hashIp, maskIp, encrypt, decrypt, signState, verifyState, isIP, ipInList, digits } = __util;
  const { parseUA, botSignals, isDatacenter, evaluate } = __risk;
  const gads = __googleads;
  const { loadAccount, syncAccount, blockIp, unblockIp, processQueue, scriptPlan, scriptReport, scriptClicks } = __blocker;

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
  return { default: module };
})();

// ===== Supabase Edge Function girişi =====
const __env = Deno.env.toObject();
const __ctx = {
  // Yanıt döndükten sonra süren işler (Google Ads'e yazma gibi)
  waitUntil(p) {
    if (globalThis.EdgeRuntime && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(p);
    else Promise.resolve(p).catch((e) => console.error(e));
  },
};
Deno.serve((req) => __index.default.fetch(req, __env, __ctx));
