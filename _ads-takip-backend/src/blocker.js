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

  const resources = rows.map((r) => r.criterion_resource).filter(Boolean);
  if (resources.length) await gads.removeIpExclusions(env, account, resources); // hata olursa satırlar değişmez

  await db.update(env, 'blocked_ips', { id: `in.(${rows.map((r) => r.id).join(',')})` },
    { status: finalStatus, removed_at: new Date().toISOString(), criterion_resource: null });

  // Tıklama kayıtlarını puanlarına göre eski durumuna döndür
  const base = { account_id: `eq.${account.id}`, ip_hash: `eq.${rows[0].ip_hash}`, status: 'eq.blocked' };
  await db.update(env, 'click_logs', { ...base, risk_score: `gte.${SUSPICIOUS_THRESHOLD}` }, { status: 'suspicious' });
  await db.update(env, 'click_logs', { ...base, risk_score: `lt.${SUSPICIOUS_THRESHOLD}` }, { status: 'clean' });
  return { removed: rows.length, ip: rows[0].ip };
}

/**
 * Cron: bekleyen / hatalı engelleri yeniden dener, süresi dolanları kaldırır.
 * Ücretsiz Workers planındaki alt istek limitine (50) takılmamak için çalıştırma
 * başına sınırlı sayıda hesap işlenir; kalanlar bir sonraki dakikada ele alınır.
 */
export async function processQueue(env) {
  const maxAccounts = Number(env.MAX_ACCOUNTS_PER_RUN || 2);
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

    // '*' satırlarını gerçek kampanyalara aç
    const wild = rows.filter((r) => r.campaign_id === '*');
    let work = rows.filter((r) => r.campaign_id !== '*');
    if (wild.length) {
      if (!(account.campaigns || []).length) await syncAccount(env, account);
      if ((account.campaigns || []).length) {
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
      }
    }
    try {
      const out = await pushRows(env, account, work.slice(0, 200));
      summary.pushed += out.filter((r) => r.status === 'active').length;
    } catch (e) { console.error('pushRows', accountId, e.message); }
  }
  return summary;
}
