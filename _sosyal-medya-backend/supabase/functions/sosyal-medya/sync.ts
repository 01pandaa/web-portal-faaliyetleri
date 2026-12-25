// @ts-nocheck
// Sosyal Medya Paneli API — sync.ts (giriş dosyası: index.ts)
import { HttpError, dayStr, addDays, int, sum, pool } from './util.ts';
import { db } from './db.ts';
import { graph, graphSoft, isAuthError, accountToken } from './meta.ts';
import { isVideo } from './queue.ts';
import { syncYoutube } from './youtube.ts';
import { syncTiktok } from './tiktok.ts';
import { syncLinkedin } from './linkedin.ts';

// --------------------------------------------------------------------- ölçümleri eşitle
/** Insights "values" dizisini gün → değer eşlemesine çevirir (end_time günün bitişidir) */
export function seriesByDay(res) {
  const out = {};
  const item = res && res.data && res.data[0];
  for (const v of (item && item.values) || []) {
    if (typeof v.value !== 'number' || !v.end_time) continue;
    out[dayStr(addDays(new Date(v.end_time), -1))] = v.value;
  }
  return out;
}

export async function syncFacebook(env, acc, token, days, warnings) {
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

export async function syncInstagram(env, acc, token, days, warnings) {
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
export async function syncAccount(env, acc, days = 3) {
  const warnings = [];
  try {
    const SYNC = { facebook: syncFacebook, instagram: syncInstagram, youtube: syncYoutube, tiktok: syncTiktok, linkedin: syncLinkedin };
    if (!SYNC[acc.platform]) throw new HttpError(400, 'Bu platform henüz desteklenmiyor');
    const token = await accountToken(env, acc.id, acc.platform);
    const r = await SYNC[acc.platform](env, acc, token, days, warnings);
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
