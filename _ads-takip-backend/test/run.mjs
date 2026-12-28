// Uçtan uca mantık testi: Supabase ve Google Ads sahte (bellek içi) sunucularla taklit edilir.
// Çalıştırma: node test/run.mjs
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { maskIp, exclusionTarget, ipInList, encrypt, decrypt } from '../src/util.js';
import { parseUA, botSignals, isDatacenter, evaluate } from '../src/risk.js';

const env = {
  SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEYS: '{"default":"service"}',
  API_BASE_URL: 'https://api.test', IPINFO_TOKEN: 'tok',
  PANEL_URL: 'https://panel.test/ads-takip', PANEL_ORIGINS: 'https://panel.test',
  GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs', GOOGLE_ADS_DEVELOPER_TOKEN: 'dev', MAX_ACCOUNTS_PER_RUN: '5',
};

// ---------------------------------------------------------------- sahte Supabase
const T = { users: [], ads_accounts: [], protection_rules: [], click_logs: [], blocked_ips: [], google_daily: [], wpf_settings: [{ key: 'script_key', value: 'betik-anahtari' }, { key: 'cron_key', value: 'cronkey' }, { key: 'app_secret', value: 'test-secret-test-secret-test-secret' }] };
let seq = 1;
const uuid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
const RULE_DEFAULTS = {
  auto_block_enabled: true, block_threshold: 70, freq_action: 'block', freq_window_minutes: 10, freq_max_clicks: 3,
  vpn_action: 'flag', bot_action: 'block', bounce_action: 'flag', bounce_max_seconds: 2, bounce_repeat_count: 2,
  block_scope: 'campaign', block_duration_days: 0, max_ips_per_campaign: 500, ipv6_block_prefix64: true,
  ip_whitelist: [], ip_masking: false, log_retention_days: 90, log_non_ad_visits: false,
};
const LIVE = ['pending', 'active', 'failed'];

function match(row, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
    const [op, ...rest] = v.split('.');
    const val = rest.join('.');
    const cell = row[k];
    if (op === 'eq' && String(cell) !== val) return false;
    if (op === 'neq' && String(cell) === val) return false;
    if (op === 'in' && !val.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(cell))) return false;
    if (op === 'is' && val === 'null' && cell != null) return false;
    if (op === 'not' && val === 'is.null' && cell == null) return false;
    if (op === 'lt' && !(cell != null && (isNaN(cell) ? cell < val : Number(cell) < Number(val)))) return false;
    if (op === 'gte' && !(isNaN(val) ? String(cell) >= val : Number(cell) >= Number(val))) return false;
  }
  return true;
}

function supabase(url, init) {
  const u = new URL(url);
  const method = init.method || 'GET';
  const body = init.body ? JSON.parse(init.body) : null;
  const ok = (data, status = 200, headers = {}) => new Response(data === null ? '' : JSON.stringify(data), { status, headers });

  if (u.pathname === '/auth/v1/user') {
    const id = init.headers.Authorization.replace('Bearer ', '');
    return T.users.some((x) => x.id === id) ? ok({ id }) : ok({ msg: 'bad' }, 401);
  }
  if (u.pathname === '/auth/v1/admin/users' && method === 'POST') return ok({ id: uuid(), email: body.email });
  if (u.pathname.startsWith('/auth/v1/admin/users/')) return ok({});

  if (u.pathname === '/rest/v1/rpc/wpf_click_context') {
    const logs = T.click_logs.filter((l) => l.account_id === body.p_account);
    const mine = logs.filter((l) => l.ip_hash === body.p_ip_hash && l.gclid_status === 'new');
    return ok({
      dup_gclid: !!body.p_gclid && logs.some((l) => l.gclid === body.p_gclid),
      clicks_in_window: mine.length,
      bounces_24h: mine.filter((l) => l.dwell_ms != null && l.dwell_ms <= body.p_bounce_seconds * 1000 && !l.interactions).length,
      blocked: T.blocked_ips.some((r) => r.account_id === body.p_account && r.ip_hash === body.p_ip_hash && LIVE.includes(r.status)),
    });
  }

  if (u.pathname === '/rest/v1/rpc/wpf_google_ingest') { T.ingest = body; T.google_daily = body.p_daily.map((d) => ({ ...d, account_id: body.p_account })); return ok(null); }

  const table = u.pathname.replace('/rest/v1/', '');
  const rows = T[table];
  const params = [...u.searchParams];
  if (method === 'GET' || method === 'HEAD') {
    let out = rows.filter((r) => match(r, params)).map((r) => ({ ...r }));
    const order = u.searchParams.get('order');
    if (order) {
      const keys = order.split(',').map((o) => o.split('.'));
      out.sort((a, b) => { for (const [k, dir] of keys) { if (a[k] !== b[k]) return (a[k] > b[k] ? 1 : -1) * (dir === 'desc' ? -1 : 1); } return 0; });
    }
    if (u.searchParams.get('limit')) out = out.slice(0, Number(u.searchParams.get('limit')));
    if (table === 'ads_accounts' && (u.searchParams.get('select') || '').includes('protection_rules')) {
      out.forEach((a) => { a.protection_rules = T.protection_rules.find((r) => r.account_id === a.id); });
    }
    return ok(out, 200, { 'content-range': `0-0/${out.length}` });
  }
  if (method === 'POST') {
    const list = Array.isArray(body) ? body : [body];
    if (u.searchParams.get('on_conflict') === 'id') {
      for (const r of list) Object.assign(rows.find((x) => x.id === r.id), r);
      return ok(null, 201);
    }
    const created = [];
    for (const r of list) {
      if (table === 'blocked_ips' && rows.some((x) => x.account_id === r.account_id && x.campaign_id === r.campaign_id && x.ip === r.ip && LIVE.includes(x.status))) {
        return ok({ code: '23505', message: 'duplicate' }, 409);
      }
      if (table === 'ads_accounts' && rows.some((x) => x.customer_id === r.customer_id)) return ok({ code: '23505', message: 'duplicate' }, 409);
      const row = { ...r };
      if (table === 'click_logs') Object.assign(row, { id: seq++, created_at: new Date().toISOString(), dwell_ms: null, interactions: null, ...r });
      else if (table === 'blocked_ips') Object.assign(row, { id: uuid(), status: 'pending', attempts: 0, criterion_resource: null, blocked_at: new Date(Date.now() + seq).toISOString(), last_seen_at: new Date(Date.now() + seq).toISOString(), ...r });
      else if (table === 'users') Object.assign(row, { is_active: true, ...r });
      else if (table === 'ads_accounts') {
        Object.assign(row, { id: uuid(), site_key: (seq++).toString(16).padStart(24, 'a'), protection_enabled: true, api_status: 'pending', campaigns: [], avg_cpc: 0, ...r });
        T.protection_rules.push({ account_id: row.id, ...RULE_DEFAULTS });
      }
      rows.push(row); created.push({ ...row });
    }
    return ok(created, 201);
  }
  if (method === 'PATCH') {
    const hit = rows.filter((r) => match(r, params));
    hit.forEach((r) => Object.assign(r, body));
    return ok(hit.map((r) => ({ ...r })));
  }
  if (method === 'DELETE') {
    T[table] = rows.filter((r) => !match(r, params));
    return ok(null);
  }
  throw new Error(`sahte supabase: ${method} ${url}`);
}

// ---------------------------------------------------------------- sahte Google Ads
const G = { exclusions: new Map(), calls: [], crit: 1, failAdd: false };
function google(url, init) {
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (url.startsWith('https://oauth2.googleapis.com/token')) return ok({ access_token: 'at', expires_in: 3600, refresh_token: 'rt' });
  const body = JSON.parse(init.body);
  assert.equal(init.headers['developer-token'], 'dev');
  const customer = /customers\/(\d+)\//.exec(url)[1];
  if (url.endsWith('googleAds:search')) {
    if (body.query.includes('FROM campaign_criterion')) {
      const results = [];
      for (const [camp, list] of G.exclusions) for (const e of list) results.push({ campaign: { id: camp }, campaignCriterion: { resourceName: e.resource, ipBlock: { ipAddress: e.ip } } });
      return ok({ results });
    }
    if (body.query.includes('FROM campaign')) return ok({ results: [{ campaign: { id: '111', name: 'Arama - Marka' } }, { campaign: { id: '222', name: 'Arama - Genel' } }] });
    return ok({ results: [{ customer: { currencyCode: 'TRY' }, metrics: { averageCpc: '12500000' } }] });
  }
  if (url.endsWith('campaignCriteria:mutate')) {
    G.calls.push(body);
    const results = [];
    const errors = [];
    body.operations.forEach((op, i) => {
      if (op.remove) {
        for (const list of G.exclusions.values()) { const j = list.findIndex((e) => e.resource === op.remove); if (j >= 0) list.splice(j, 1); }
        results.push({ resourceName: op.remove });
      } else {
        const camp = op.create.campaign.split('/').pop();
        assert.equal(op.create.negative, true);
        const list = G.exclusions.get(camp) || [];
        if (G.failAdd || list.length >= 500) { results.push({}); errors.push({ message: 'limit', location: { fieldPathElements: [{ fieldName: 'operations', index: i }] } }); return; }
        const resource = `customers/${customer}/campaignCriteria/${camp}~${G.crit++}`;
        list.push({ resource, ip: op.create.ipBlock.ipAddress }); G.exclusions.set(camp, list);
        results.push({ resourceName: resource });
      }
    });
    return ok({ results, ...(errors.length ? { partialFailureError: { message: 'kısmi hata', details: [{ errors }] } } : {}) });
  }
  throw new Error(`sahte google: ${url}`);
}

globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.startsWith(env.SUPABASE_URL)) return supabase(url, init);
  if (url.startsWith('https://api.ipinfo.io/lite/')) {
    const ip = decodeURIComponent(url.split('/lite/')[1].split('?')[0]);
    const n = NET[ip] || { asn: 'AS9121', as_name: 'Turk Telekom', country_code: 'TR' };
    return new Response(JSON.stringify(n), { status: 200 });
  }
  return google(url, init);
};

const NET = {}; // ip → sahte ipinfo yanıtı
// ---------------------------------------------------------------- yardımcılar
const pending = [];
const ctx = { waitUntil: (p) => pending.push(p) };
const settle = async () => { while (pending.length) await pending.shift(); };

async function hit(siteKey, ip, body, { ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', net = null } = {}) {
  if (net) NET[ip] = net;
  const req = new Request('https://api.test/functions/v1/ads-takip/api/track', {
    method: 'POST', headers: { 'X-Forwarded-For': `${ip}, 10.0.0.1`, 'User-Agent': ua, 'Content-Type': 'text/plain' },
    body: JSON.stringify({ t: 'hit', k: siteKey, sw: 1920, sh: 1080, lang: 'tr-TR', langs: 2, ...body }),
  });
  const res = await worker.fetch(req, env, ctx);
  await settle();
  return res.status === 204 ? null : res.json();
}
async function api(method, path, token, body) {
  const res = await worker.fetch(new Request(`https://api.test${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, Origin: 'https://panel.test', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }), env, ctx);
  await settle();
  return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
}
async function runCron() {
  const res = await worker.fetch(new Request('https://api.test/functions/v1/ads-takip/api/cron', { method: 'POST', headers: { 'x-cron-key': 'cronkey' } }), env, ctx);
  assert.equal(res.status, 200); await settle();
}
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log(`  ✓ ${name}`); }

// ---------------------------------------------------------------- testler
console.log('Birim testleri');
await test('IP maskeleme ve IPv6 /64 hedefi', () => {
  assert.equal(maskIp('85.105.12.34'), '85.105.12.xxx');
  assert.equal(maskIp('2a02:4e0:2d:1::5'), '2a02:4e0:2d:xxxx');
  assert.equal(exclusionTarget('2a02:4e0:2d:1:aaaa:bbbb:cccc:dddd'), '2a02:4e0:2d:1::/64');
  assert.equal(exclusionTarget('2a02:4e0::1'), '2a02:4e0:0:0::/64');
  assert.equal(exclusionTarget('85.105.12.34'), '85.105.12.34');
});
await test('beyaz liste (IP ve CIDR)', () => {
  assert.ok(ipInList('10.1.2.3', ['10.1.0.0/16']));
  assert.ok(!ipInList('10.2.2.3', ['10.1.0.0/16']));
  assert.ok(ipInList('8.8.8.8', [' 8.8.8.8 ']));
  assert.ok(ipInList('2a02:4e0:2d:1::5', ['2a02:4e0:2d::/48']));
  assert.ok(!ipInList('8.8.8.8', ['bozuk', '']));
});
await test('şifreleme gidiş-dönüş', async () => {
  assert.equal(await decrypt('s', await encrypt('s', '85.105.12.34')), '85.105.12.34');
  await assert.rejects(async () => decrypt('baska', await encrypt('s', 'x')));
});
await test('User-Agent çözümleme ve bot sinyalleri', () => {
  assert.deepEqual(parseUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Version/17.0 Mobile/15E148 Safari/604.1'), { device: 'Mobil', browser: 'Safari', os: 'iOS' });
  assert.equal(parseUA('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131 Safari/537.36 Edg/131').browser, 'Edge');
  assert.deepEqual(botSignals('python-requests/2.31', {}), ['ua_bot']);
  assert.deepEqual(botSignals('', {}), ['ua_missing']);
  assert.deepEqual(botSignals('Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0 Safari/537.36', { sw: 800, sh: 600, langs: 1 }), ['ua_bot']);
  assert.deepEqual(botSignals('Mozilla/5.0 (Windows NT 10.0; Win64) Chrome/131 Safari/537.36', { wd: true, sw: 1, sh: 1, langs: 1 }), ['webdriver']);
  assert.deepEqual(botSignals('Mozilla/5.0 (Windows NT 10.0; Win64) Chrome/131 Safari/537.36', { sw: 1920, sh: 1080, langs: 2 }), []);
  assert.ok(isDatacenter(14061, 'DigitalOcean'));
  assert.ok(isDatacenter(1, 'Acme VPN Hosting'));
  assert.ok(!isDatacenter(9121, 'Turk Telekomunikasyon'));
});
await test('kural değerlendirme', () => {
  const r = { ...RULE_DEFAULTS };
  assert.equal(evaluate(r, { clicksInWindow: 3, bounces24h: 0, botReasons: [] }).status, 'clean');
  const f = evaluate(r, { clicksInWindow: 4, bounces24h: 0, botReasons: [] });
  assert.ok(f.shouldBlock && f.score === 100);
  const v = evaluate(r, { clicksInWindow: 1, bounces24h: 0, botReasons: [], datacenter: true });
  assert.ok(v.status === 'suspicious' && !v.shouldBlock && v.score === 40);
  assert.ok(evaluate(r, { clicksInWindow: 1, bounces24h: 2, botReasons: [], datacenter: true }).shouldBlock, 'iki zayıf sinyal birlikte engeller');
  assert.ok(!evaluate({ ...r, auto_block_enabled: false }, { clicksInWindow: 9, bounces24h: 0, botReasons: [] }).shouldBlock);
  assert.equal(evaluate(r, { clicksInWindow: 1, bounces24h: 0, botReasons: [], dupGclid: true }).status, 'clean');
});

console.log('Uçtan uca akış');
const ADMIN = uuid();
T.users.push({ id: ADMIN, email: 'ajans@test', role: 'agency_admin', is_active: true });
let account, clientUser;

await test('ajans yeni müşteri + hesap açar', async () => {
  const bad = await api('POST', '/api/customers', ADMIN, { email: 'm@test.com', password: 'gizli-sifre', account: { name: 'X', customer_id: '12345' } });
  assert.equal(bad.status, 400);
  const res = await api('POST', '/api/customers', ADMIN, { email: 'm@test.com', password: 'gizli-sifre', full_name: 'Müşteri', account: { name: 'Çilingir A', customer_id: '123-456-7890', website: 'cilingir.test' } });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://panel.test');
  account = res.data.account; clientUser = res.data.user;
  assert.ok(account.site_key && !('oauth_refresh_token_enc' in account));
  const dup = await api('POST', '/api/accounts', ADMIN, { user_id: clientUser.id, name: 'Y', customer_id: '123-456-7890' });
  assert.equal(dup.status, 409);
});
await test('yetkisiz erişimler reddedilir', async () => {
  assert.equal((await api('POST', '/api/accounts', 'yok', {})).status, 401);
  assert.equal((await api('POST', '/api/accounts', clientUser.id, { user_id: clientUser.id, name: 'Z', customer_id: '999-999-9999' })).status, 403);
  const other = uuid(); T.users.push({ id: other, email: 'o@test', role: 'client', is_active: true });
  assert.equal((await api('POST', '/api/block', other, { account_id: account.id, ip: '1.2.3.4' })).status, 403);
});
await test('gclid yoksa ve bilinmeyen site anahtarında kayıt yok', async () => {
  assert.equal(await hit(account.site_key, '85.1.1.1', {}), null);
  assert.equal(await hit('deadbeefdeadbeefdeadbeef', '85.1.1.1', { cid: 'g0' }), null);
  assert.equal(T.click_logs.length, 0);
});
await test('Google bağlı değilken sık tıklama → engel beklemede kalır', async () => {
  for (let i = 1; i <= 3; i++) assert.ok((await hit(account.site_key, '85.1.1.1', { cid: `g${i}`, camp: '111' })).h);
  assert.deepEqual(T.click_logs.map((l) => l.status), ['clean', 'clean', 'clean']);
  await hit(account.site_key, '85.1.1.1', { cid: 'g3', camp: '111' }); // aynı gclid: sayılmaz
  assert.equal(T.click_logs.at(-1).gclid_status, 'duplicate');
  assert.equal(T.blocked_ips.length, 0);
  await hit(account.site_key, '85.1.1.1', { cid: 'g4', camp: '111' });  // 4. tıklama > 3
  assert.equal(T.click_logs.at(-1).click_count, 4);
  assert.ok(T.click_logs.every((l) => l.status === 'blocked'));
  assert.equal(T.blocked_ips.length, 1);
  assert.equal(T.blocked_ips[0].status, 'pending');
  assert.equal(T.blocked_ips[0].campaign_id, '111');
  assert.equal(G.calls.length, 0);
});
await test('OAuth bağlantısı: token şifreli saklanır, kampanyalar ve TBM çekilir', async () => {
  const u = await api('POST', `/api/accounts/${account.id}/oauth-url`, ADMIN);
  const state = new URL(u.data.url).searchParams.get('state');
  const bad = await worker.fetch(new Request('https://api.test/api/oauth/callback?code=x&state=sahte.imza'), env, ctx);
  assert.ok(bad.headers.get('Location').includes('oauth=error'));
  const res = await worker.fetch(new Request(`https://api.test/api/oauth/callback?code=x&state=${state}`), env, ctx);
  assert.equal(res.status, 302);
  assert.ok(res.headers.get('Location').endsWith('/panel.html?oauth=ok'), res.headers.get('Location'));
  const a = T.ads_accounts[0];
  assert.equal(a.api_status, 'connected');
  assert.equal(a.campaigns.length, 2);
  assert.equal(a.avg_cpc, 12.5);
  assert.ok(a.oauth_refresh_token_enc && a.oauth_refresh_token_enc !== 'rt');
  assert.equal(await decrypt('test-secret-test-secret-test-secret', a.oauth_refresh_token_enc), 'rt');
});
await test('cron bekleyen engeli Google Ads\'e yazar', async () => {
  await runCron();
  assert.equal(T.blocked_ips[0].status, 'active');
  assert.deepEqual(G.exclusions.get('111').map((e) => e.ip), ['85.1.1.1']);
  assert.equal(T.blocked_ips[0].criterion_resource, G.exclusions.get('111')[0].resource);
});
await test('bot User-Agent anında engellenir; kampanya bilinmiyorsa tüm kampanyalarda', async () => {
  // önbellekteki hesap eski olabilir → Worker 60 sn önbellekler; testte yeni site_key yerine önbelleği atlat
  T.ads_accounts[0].site_key = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  await hit('bbbbbbbbbbbbbbbbbbbbbbbb', '45.9.9.9', { cid: 'b1' }, { ua: 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0.0.0 Safari/537.36' });
  const rows = T.blocked_ips.filter((r) => r.ip === '45.9.9.9');
  assert.deepEqual(rows.map((r) => [r.campaign_id, r.status]), [['111', 'active'], ['222', 'active']]);
  assert.equal(T.click_logs.at(-1).risk_reasons[0], 'bot:ua_bot');
  assert.equal(G.calls.at(-1).operations.length, 2, 'tek mutate çağrısı');
});
await test('IPv6 /64 olarak engellenir', async () => {
  await hit('bbbbbbbbbbbbbbbbbbbbbbbb', '2a02:4e0:2d:1:aaaa:bbbb:cccc:dddd', { cid: 'v6', camp: '222', wd: true });
  assert.ok(G.exclusions.get('222').some((e) => e.ip === '2a02:4e0:2d:1::/64'));
});
await test('beyaz listedeki IP engellenmez', async () => {
  T.protection_rules[0].ip_whitelist = ['78.0.0.0/8'];
  T.ads_accounts[0].site_key = 'cccccccccccccccccccccccc';
  await hit('cccccccccccccccccccccccc', '78.5.5.5', { cid: 'w1', camp: '111', wd: true });
  assert.equal(T.click_logs.at(-1).status, 'clean');
  assert.ok(!T.blocked_ips.some((r) => r.ip === '78.5.5.5'));
  const res = await api('POST', '/api/block', ADMIN, { account_id: account.id, ip: '78.5.5.5' });
  assert.equal(res.status, 409);
});
await test('hemen çıkma tekrarı işaretler; VPN ile birleşince engeller', async () => {
  const net = { asn: 'AS14061', as_name: 'DigitalOcean, LLC', country_code: 'NL' };
  const h1 = await hit('cccccccccccccccccccccccc', '46.7.7.7', { cid: 'q1', camp: '111' }, { net });
  assert.equal(T.click_logs.at(-1).status, 'suspicious'); // yalnızca VPN (40)
  const leave = async (h, d) => { await hit('cccccccccccccccccccccccc', '46.7.7.7', { t: 'leave', h, d, i: 0 }, { net }); };
  await leave(h1.h, 900);
  // başka IP aynı kaydı güncelleyemez
  await hit('cccccccccccccccccccccccc', '99.9.9.9', { t: 'leave', h: h1.h, d: 5, i: 0 });
  assert.equal(T.click_logs.find((l) => l.id === h1.h).dwell_ms, 900);
  const h2 = await hit('cccccccccccccccccccccccc', '46.7.7.7', { cid: 'q2', camp: '111' }, { net });
  assert.ok(!T.blocked_ips.some((r) => r.ip === '46.7.7.7'));
  await leave(h2.h, 1100);
  const log = T.click_logs.find((l) => l.id === h2.h);
  assert.equal(log.is_bounce, true);
  assert.equal(log.status, 'blocked');
  assert.ok(log.risk_reasons.includes('bounce:2x') && log.risk_reasons.includes('vpn_datacenter'));
  assert.ok(G.exclusions.get('111').some((e) => e.ip === '46.7.7.7'));
});
await test('IP maskeleme açıkken tam IP loga yazılmaz; elle engelleme yine çalışır', async () => {
  T.protection_rules[0].ip_masking = true;
  T.ads_accounts[0].site_key = 'dddddddddddddddddddddddd';
  const h = await hit('dddddddddddddddddddddddd', '88.44.33.22', { cid: 'm1', camp: '222' });
  const log = T.click_logs.find((l) => l.id === h.h);
  assert.equal(log.ip, '88.44.33.xxx');
  assert.ok(log.ip_enc && !log.ip_enc.includes('88.44'));
  const res = await api('POST', '/api/block', clientUser.id, { account_id: account.id, click_id: h.h });
  assert.equal(res.status, 200);
  assert.equal(res.data.active, 1);
  assert.ok(G.exclusions.get('222').some((e) => e.ip === '88.44.33.22'));
  assert.equal(log.status, 'blocked');
});
await test('engeli kaldır: Google Ads\'ten silinir, tıklamalar eski durumuna döner', async () => {
  const row = T.blocked_ips.find((r) => r.ip === '88.44.33.22');
  const res = await api('POST', '/api/unblock', ADMIN, { account_id: account.id, ip_hash: row.ip_hash });
  assert.equal(res.data.removed, 1);
  assert.ok(!G.exclusions.get('222').some((e) => e.ip === '88.44.33.22'));
  assert.equal(row.status, 'removed');
  assert.equal(T.click_logs.find((l) => l.gclid === 'm1').status, 'clean');
});
await test('500 limiti: en eski panel kaydı FIFO ile çıkarılır, elle eklenenlere dokunulmaz', async () => {
  T.protection_rules[0].ip_masking = false;
  T.protection_rules[0].max_ips_per_campaign = 5;
  T.ads_accounts[0].site_key = 'eeeeeeeeeeeeeeeeeeeeeeee';
  const list = G.exclusions.get('111');           // şu an: 85.1.1.1, 45.9.9.9, 46.7.7.7 (panel)
  list.push({ resource: 'customers/1234567890/campaignCriteria/111~m1', ip: '9.9.9.1' }, { resource: 'customers/1234567890/campaignCriteria/111~m2', ip: '9.9.9.2' });
  assert.equal(list.length, 5);
  await hit('eeeeeeeeeeeeeeeeeeeeeeee', '31.3.3.3', { cid: 'f1', camp: '111', wd: true });
  const ips = G.exclusions.get('111').map((e) => e.ip);
  assert.equal(ips.length, 5);
  assert.ok(ips.includes('31.3.3.3') && ips.includes('9.9.9.1') && ips.includes('9.9.9.2'));
  assert.ok(!ips.includes('85.1.1.1'), 'en eski kayıt çıkarılmalı');
  assert.equal(T.blocked_ips.find((r) => r.ip === '85.1.1.1' && r.campaign_id === '111').status, 'rotated');
});
await test('Google reddederse satır "failed" olur ve cron yeniden dener', async () => {
  G.failAdd = true;
  await api('POST', '/api/block', ADMIN, { account_id: account.id, ip: '5.5.5.5', campaign_id: '222' });
  const row = T.blocked_ips.find((r) => r.ip === '5.5.5.5');
  assert.equal(row.status, 'failed'); assert.equal(row.attempts, 1); assert.equal(row.error, 'limit');
  G.failAdd = false;
  await runCron();
  assert.equal(row.status, 'active');
});
await test('süresi dolan engel cron ile kaldırılır', async () => {
  const row = T.blocked_ips.find((r) => r.ip === '5.5.5.5');
  row.expires_at = new Date(Date.now() - 1000).toISOString();
  await runCron();
  assert.equal(row.status, 'expired');
  assert.ok(!G.exclusions.get('222').some((e) => e.ip === '5.5.5.5'));
});
await test('cron anahtarsız çağrılamaz; health ve whoami çalışır', async () => {
  const bad = await worker.fetch(new Request('https://api.test/api/cron', { method: 'POST', headers: { 'x-cron-key': 'yanlis' } }), env, ctx);
  assert.equal(bad.status, 401);
  const h = await (await worker.fetch(new Request('https://api.test/functions/v1/ads-takip/api/health'), env, ctx)).json();
  assert.equal(h.oauth_redirect_uri, 'https://api.test/api/oauth/callback');
  assert.deepEqual(h.config, { supabase_keys: true, database: true, google_oauth: true, google_developer_token: true, ip_lookup: true });
  const w = await (await worker.fetch(new Request('https://api.test/api/whoami', { headers: { 'x-forwarded-for': '85.1.2.3, 10.0.0.1' } }), env, ctx)).json();
  assert.deepEqual(w, { ip: '85.1.2.3', source: 'x-forwarded-for' });
});
await test('şifresiz müşteri oluşturulabilir', async () => {
  const res = await api('POST', '/api/customers', ADMIN, { email: 'sifresiz@test.com', account: { name: 'Şifresiz', customer_id: '321-654-0987' } });
  assert.equal(res.status, 201);
});
// ------------------------------------------------ Google Ads betiği (OAuth'suz hesap)
await test('betik modu: Google Ads betiği IP ekler, engel kaldırılınca çıkarır, FIFO uygular', async () => {
  const created = await api('POST', '/api/customers', ADMIN, { email: 'betik@test.com', account: { name: 'Betik Hesabı', customer_id: '786-085-6850' } });
  const acc = T.ads_accounts.find((a) => a.id === created.data.account.id);
  const key = acc.site_key;
  T.protection_rules.find((r) => r.account_id === acc.id).max_ips_per_campaign = 3;

  // Sahte Google Ads betik ortamı
  const ADS = { excl: [{ c: '900', r: 'customers/7860856850/campaignCriteria/900~1', ip: '9.9.9.9' }], n: 10, mutations: 0 };
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const sandbox = {
    Logger: { log: () => {} },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    AdsApp: {
      currentAccount: () => ({ getCustomerId: () => '786-085-6850', getCurrencyCode: () => 'TRY', getTimeZone: () => 'Europe/Istanbul' }),
      getExecutionInfo: () => ({ isPreview: () => ADS.preview === true }),
      search: (q) => q.includes('FROM campaign_criterion') ? iter(ADS.excl.map((e) => ({ campaign: { id: e.c }, campaignCriterion: { resourceName: e.r, ipBlock: { ipAddress: e.ip } } })))
        : q.includes('FROM click_view') ? iter([{ clickView: { gclid: 'g1', locationOfPresence: { city: 'geoTargetConstants/1' }, keywordInfo: { text: 'oto çekici' } }, campaign: { id: '900' }, segments: { clickType: 'CALLS', device: 'MOBILE' }, metrics: { clicks: '1' } }])
        : q.includes('FROM geo_target') ? iter([{ geoTargetConstant: { resourceName: 'geoTargetConstants/1', canonicalName: 'Kadikoy,Istanbul,Turkiye' } }])
        : q.includes('invalid_clicks') ? iter([{ metrics: { clicks: '8', costMicros: '1490000000', invalidClicks: '2' } }])
        : q.includes('FROM campaign') ? iter([{ campaign: { id: '900', name: 'Arama - Çekici' } }])
        : iter([{ metrics: { averageCpc: '31500000' } }]),
      mutateAll: (ops) => { ADS.mutations++; return ops.map((op) => {
        const o = op.campaignCriterionOperation;
        if (o.remove) { ADS.excl = ADS.excl.filter((e) => e.r !== o.remove); return { isSuccessful: () => true }; }
        assert.equal(o.create.negative, true);
        const c = o.create.campaign.split('/').pop();
        if (o.create.ipBlock.ipAddress === '66.6.6.6') return { isSuccessful: () => false, getErrorMessages: () => ['reddedildi'] };
        const r = `customers/7860856850/campaignCriteria/${c}~${ADS.n++}`;
        ADS.excl.push({ c, r, ip: o.create.ipBlock.ipAddress });
        return { isSuccessful: () => true, getResourceName: () => r };
      }); },
    },
  };
  // Betik eşzamanlı UrlFetchApp bekler; testte çağrıları kuyruğa alıp sırayla yürütürüz
  const { default: vm } = await import('node:vm');
  const fs = await import('node:fs');
  globalThis.window = {};
  vm.runInThisContext(fs.readFileSync(new URL('../../ads-takip/assets/ads-script.js', import.meta.url), 'utf8'));
  const source = globalThis.window.WPF_ADS_SCRIPT('https://api.test', 'betik-anahtari');
  assert.ok(source.includes('var KEY = "betik-anahtari";'));
  async function runScript() {
    // Eşzamanlı betiği çalıştırmak için: önce yanıtları "kaydet-yeniden oynat" yöntemiyle topla
    const replies = [];
    for (;;) {
      let idx = 0, pendingCall = null;
      const before = JSON.stringify(ADS);
      const snapshot = JSON.parse(before);
      sandbox.UrlFetchApp = { fetch: (url, o) => {
        if (idx < replies.length) { const r = replies[idx++]; return { getResponseCode: () => r.status, getContentText: () => r.text }; }
        pendingCall = { url, o }; throw { __pause: true };
      } };
      try { vm.runInNewContext(source + '\nmain();', sandbox); if (!pendingCall) return; throw { __pause: true }; } // betiğin kendi catch'i duraklamayı yutabilir
      catch (e) {
        if (!e || !e.__pause) throw e;
        Object.assign(ADS, snapshot); // yarım kalan koşunun yan etkilerini geri al
        const res = await worker.fetch(new Request(pendingCall.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: pendingCall.o.payload }), env, ctx);
        replies.push({ status: res.status, text: await res.text() });
      }
    }
  }

  const bad = await worker.fetch(new Request('https://api.test/api/script/plan', { method: 'POST', body: JSON.stringify({ key: 'yanlis', customer_id: '786-085-6850' }) }), env, ctx);
  assert.equal(bad.status, 401);

  // 1) Bot tıklaması → kampanya bilinmiyor → '*' satırı beklemede
  await hit(key, '61.1.1.1', { cid: 's1', wd: true });
  assert.deepEqual(T.blocked_ips.filter((r) => r.account_id === acc.id).map((r) => [r.campaign_id, r.status]), [['*', 'pending']]);
  // Önizleme: hesap eşitlenir ama hiçbir şey eklenmez ve "eklendi" bildirilmez
  ADS.preview = true; await runScript(); ADS.preview = false;
  assert.equal(ADS.mutations, 0);
  assert.deepEqual(T.blocked_ips.filter((r) => r.account_id === acc.id).map((r) => r.status), ['pending']);
  // 2) Betik çalışır: kampanyaları bildirir, IP'yi ekler
  await runScript();
  assert.equal(acc.api_status, 'connected'); assert.ok(acc.script_synced_at); assert.equal(acc.avg_cpc, 31.5);
  assert.equal(T.ingest.p_account, acc.id); assert.equal(T.ingest.p_daily.length, 14); assert.equal(T.ingest.p_daily[0].clicks, 8);
  assert.deepEqual([T.ingest.p_clicks[0].city, T.ingest.p_clicks[0].click_type, T.ingest.p_clicks[0].keyword], ['Kadikoy / Istanbul', 'CALLS', 'oto çekici']);
  let mine = T.blocked_ips.filter((r) => r.account_id === acc.id);
  assert.deepEqual(mine.map((r) => [r.campaign_id, r.status]), [['900', 'active']]);
  assert.ok(ADS.excl.some((e) => e.ip === '61.1.1.1' && e.r === mine[0].criterion_resource));
  // 3) Google'ın reddettiği IP "failed" olur
  await api('POST', '/api/block', ADMIN, { account_id: acc.id, ip: '66.6.6.6' });
  await runScript();
  assert.equal(T.blocked_ips.find((r) => r.ip === '66.6.6.6').status, 'failed');
  assert.equal(T.blocked_ips.find((r) => r.ip === '66.6.6.6').error, 'reddedildi');
  T.blocked_ips.find((r) => r.ip === '66.6.6.6').status = 'removed';
  // 4) Limit 3: elle eklenen 9.9.9.9 + 61.1.1.1 varken iki yeni IP → en eski panel kaydı döndürülür
  await api('POST', '/api/block', ADMIN, { account_id: acc.id, ip: '62.2.2.2' });
  await api('POST', '/api/block', ADMIN, { account_id: acc.id, ip: '63.3.3.3' });
  await runScript();
  assert.deepEqual(ADS.excl.map((e) => e.ip).sort(), ['62.2.2.2', '63.3.3.3', '9.9.9.9']);
  assert.equal(T.blocked_ips.find((r) => r.ip === '61.1.1.1').status, 'rotated');
  // 5) Engeli kaldır → 'removing' → betik Google Ads'ten çıkarır → 'removed'
  const row = T.blocked_ips.find((r) => r.ip === '62.2.2.2');
  await api('POST', '/api/unblock', ADMIN, { account_id: acc.id, ip_hash: row.ip_hash });
  assert.equal(row.status, 'removing'); assert.ok(row.criterion_resource);
  await runScript();
  assert.equal(row.status, 'removed'); assert.equal(row.criterion_resource, null);
  assert.deepEqual(ADS.excl.map((e) => e.ip).sort(), ['63.3.3.3', '9.9.9.9']);
  // 6) Yapacak iş yokken betik Google Ads'e yazmaz
  const m = ADS.mutations; await runScript(); assert.equal(ADS.mutations, m);
  const key2 = await api('GET', '/api/script-key', ADMIN); assert.equal(key2.data.key, 'betik-anahtari');
  assert.equal((await api('GET', '/api/script-key', clientUser.id)).status, 403);
});
await test('gbraid: farklı IP yeni tıklama, aynı IP yenileme sayılır', async () => {
  await hit(account.site_key, '71.1.1.1', { cid: 'gb1', ct: 'gbraid' });
  await hit(account.site_key, '71.1.1.2', { cid: 'gb1', ct: 'gbraid' });
  await hit(account.site_key, '71.1.1.2', { cid: 'gb1', ct: 'gbraid' });
  assert.deepEqual(T.click_logs.filter((l) => l.gclid === 'gb1').map((l) => l.gclid_status), ['new', 'new', 'duplicate']);
});
await test('koruma kapalı hesapta kayıt alınmaz', async () => {
  await api('PATCH', `/api/accounts/${account.id}`, ADMIN, { protection_enabled: false });
  const n = T.click_logs.length;
  assert.equal(await hit('eeeeeeeeeeeeeeeeeeeeeeee', '31.3.3.9', { cid: 'z1' }), null);
  assert.equal(T.click_logs.length, n);
});

console.log(`\n${passed} test geçti.`);
