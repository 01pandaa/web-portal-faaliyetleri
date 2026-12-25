// IP engelleme servisi: blocked_ips kayıtları + Google Ads IP hariç tutma + FIFO döndürme
import { db } from './db.js';
import { HttpError, exclusionTarget, ipInList, hashIp } from './util.js';
import * as gads from './googleads.js';
import { SUSPICIOUS_THRESHOLD } from './risk.js';

const LIVE = 'in.(pending,active,failed)';
const MAX_ATTEMPTS = 5;

/** Hesabı kurallarıyla birlikte getirir (rules alanı tek nesne olarak) */
export async function loadAccount(env, filter) {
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
export async function syncAccount(env, account) {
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
export async function blockIp(env, account, o) {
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
export async function pushRows(env, account, rows) {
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
export async function planRows(env, account, rows, current) {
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
export async function unblockIp(env, account, o, finalStatus = 'removed') {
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
export async function processQueue(env) {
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
export async function scriptPlan(env, account, p) {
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
export async function scriptClicks(env, account, p) {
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
export async function scriptReport(env, account, p) {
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
