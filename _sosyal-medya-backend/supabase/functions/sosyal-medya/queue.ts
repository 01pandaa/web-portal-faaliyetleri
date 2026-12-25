// @ts-nocheck
// Sosyal Medya Paneli API — queue.ts (giriş dosyası: index.ts)
import { HttpError, json, timingSafeEqual, pool } from './util.ts';
import { db } from './db.ts';
import { graph, graphSoft, isAuthError, accountToken } from './meta.ts';
import { syncAccount } from './sync.ts';
import { publishYoutube } from './youtube.ts';
import { publishTiktok } from './tiktok.ts';
import { publishLinkedin } from './linkedin.ts';

// --------------------------------------------------------------------- yayınlama
export const isVideo = (m) => m && m.type === 'video';

export async function publishFacebook(env, target, post, token) {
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

export async function publishInstagram(env, target, post, token) {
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

export const MAX_ATTEMPTS = 30;   // dakikada bir deneme: video işlemesi için ~30 dk

export async function processTarget(env, t) {
  // Kilit: aynı hedefi iki tur birden işlemesin
  const now = new Date();
  const claimed = await db.update(env, 'sm_post_targets', {
    id: `eq.${t.id}`, status: 'in.(pending,processing)',
    or: `(locked_until.is.null,locked_until.lt.${now.toISOString()})`,
  }, { locked_until: new Date(now.getTime() + 90000).toISOString(), attempts: t.attempts + 1 });
  if (!claimed.length) return;
  try {
    if (!t.account || t.account.status === 'expired') throw new HttpError(409, 'Hesap bağlantısı geçersiz; hesabı yeniden bağlayın');
    const PUBLISH = { facebook: publishFacebook, instagram: publishInstagram, youtube: publishYoutube, tiktok: publishTiktok, linkedin: publishLinkedin };
    if (!PUBLISH[t.account.platform]) throw new HttpError(400, 'Bu platformda yayınlama henüz açık değil');
    const token = await accountToken(env, t.account_id, t.account.platform);
    const r = await PUBLISH[t.account.platform](env, t, t.post, token);
    if (r.done) {
      await db.update(env, 'sm_post_targets', { id: `eq.${t.id}` }, {
        status: 'published', external_id: r.external_id, permalink: r.permalink, error: r.note || null, published_at: new Date().toISOString(), locked_until: null });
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
export async function processQueue(env, postId) {
  const nowIso = new Date().toISOString();
  // 1) Zamanı gelenleri "yayınlanıyor"a al
  await db.update(env, 'sm_posts', { status: 'eq.scheduled', scheduled_at: `lte.${nowIso}`, ...(postId ? { id: `eq.${postId}` } : {}) }, { status: 'publishing' });
  // 2) Bekleyen hedefleri işle
  const targets = await db.select(env, 'sm_post_targets', {
    select: 'id,post_id,account_id,format,status,container_id,attempts,post:sm_posts!inner(id,caption,media,status),account:sm_accounts(id,platform,external_id,username,status)',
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

export async function cron(request, env) {
  if (!env.CRON_KEY || !timingSafeEqual(request.headers.get('x-cron-key'), env.CRON_KEY)) throw new HttpError(401, 'Yetkisiz');
  const out = { queue: null, synced: 0 };
  try { out.queue = await processQueue(env); } catch (e) { console.error('kuyruk', e.message); out.error = e.message; }
  // Saat başı: bağlı hesapların ölçümlerini güncelle (son 3 gün)
  if (new Date().getUTCMinutes() === 0) {
    const accounts = await db.select(env, 'sm_accounts', { status: 'neq.expired', select: '*' });
    await pool(accounts || [], 2, (a) => syncAccount(env, a, 3).then(() => { out.synced++; }).catch((e) => console.error('eşitleme', a.id, e.message)));
  }
  return json(out);
}
