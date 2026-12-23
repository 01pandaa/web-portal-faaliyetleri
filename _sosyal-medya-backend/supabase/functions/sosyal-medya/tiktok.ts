// @ts-nocheck
// Sosyal Medya Paneli API — tiktok.ts (giriş dosyası: index.ts)
import { HttpError, AuthExpired, json, decrypt, verifyState, dayStr, int } from './util.ts';
import { db } from './db.ts';
import { saveTokens, firstSync, panelBack, fetchMedia } from './meta.ts';
import { isVideo } from './queue.ts';

// ===================================================================== TikTok
export const TIKTOK_SCOPES = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list', 'video.publish'];
export const tiktokRedirect = (env) => `${env.API_BASE_URL}/api/oauth/tiktok/callback`;
export class TikTokError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

export async function tiktokToken(env, params, creds) {
  const key = (creds && creds.key) || env.TIKTOK_CLIENT_KEY;
  if (!key || !(creds || env.TIKTOK_CLIENT_SECRET_ENC)) throw new HttpError(409, 'TikTok uygulama bilgileri henüz girilmedi (Hesaplar > TikTok kurulumu).');
  const secret = creds ? creds.secret : await decrypt(env.APP_SECRET, env.TIKTOK_CLIENT_SECRET_ENC);
  const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: key, client_secret: secret, ...params }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.error || !d.access_token) {
    if (params.grant_type === 'refresh_token') throw new AuthExpired('TikTok bağlantısının süresi dolmuş ya da izin kaldırılmış; hesabı yeniden bağlayın');
    throw new HttpError(502, `TikTok: ${d.error_description || d.error || res.status}`);
  }
  return d;
}
export async function tt(path, token, body) {
  const res = await fetch(`https://open.tiktokapis.com${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json; charset=UTF-8' }) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  const err = d.error || {};
  if (!res.ok || (err.code && err.code !== 'ok')) {
    if (res.status === 401 || err.code === 'access_token_invalid') throw new AuthExpired('TikTok oturumu geçersiz; hesabı yeniden bağlayın');
    throw new TikTokError(`TikTok: ${err.message || err.code || res.status}`, err.code);
  }
  return d.data || {};
}
/** Profil: izin verilmeyen alanlar hata verdirirse temel alanlarla yeniden dener */
export async function tiktokProfile(token) {
  try { return (await tt('/v2/user/info/?fields=open_id,display_name,avatar_url,username,follower_count,likes_count,video_count', token)).user || {}; }
  catch (e) { if (e instanceof AuthExpired) throw e; return (await tt('/v2/user/info/?fields=open_id,display_name,avatar_url', token)).user || {}; }
}

export async function tiktokCallback(url, env) {
  const back = (q) => panelBack(env, q);
  try {
    if (url.searchParams.get('error')) return back({ hata: 'TikTok girişi tamamlanmadı: ' + (url.searchParams.get('error_description') || url.searchParams.get('error')) });
    const state = await verifyState(env.APP_SECRET, url.searchParams.get('state'));
    if (!state) return back({ hata: 'Bağlantı isteğinin süresi doldu; yeniden deneyin' });
    const code = url.searchParams.get('code');
    if (!code) return back({ hata: 'TikTok yetki kodu gelmedi' });
    const tok = await tiktokToken(env, { grant_type: 'authorization_code', code, redirect_uri: tiktokRedirect(env) });
    const u = await tiktokProfile(tok.access_token);
    const accs = await db.upsert(env, 'sm_accounts', [{
      user_id: state.u, platform: 'tiktok', external_id: tok.open_id || u.open_id, parent_id: null,
      name: u.display_name || u.username || 'TikTok hesabı', username: u.username || null, avatar_url: u.avatar_url || null,
      followers: int(u.follower_count), status: 'connected', status_detail: null, connected_at: new Date().toISOString(),
    }], 'platform,external_id');
    await saveTokens(env, accs[0].id, tok);
    await firstSync(env, accs);
    return back({ baglandi: '1' });
  } catch (e) {
    console.error('tiktok callback', e.stack || e.message);
    return back({ hata: e.message || 'Bağlantı kurulamadı' });
  }
}

/** TikTok günlük erişim/görüntülenme vermez: takipçi sayısı günlük kaydedilir, video bazında sayılar alınır */
export async function syncTiktok(env, acc, token, days, warnings) {
  const u = await tiktokProfile(token);
  const followers = int(u.follower_count);
  let list = null;
  try { list = await tt('/v2/video/list/?fields=id,title,video_description,create_time,cover_image_url,share_url,view_count,like_count,comment_count,share_count', token, { max_count: 20 }); }
  catch (e) { if (e instanceof AuthExpired) throw e; warnings.push(e.message); }
  const media = ((list && list.videos) || []).map((v) => ({
    account_id: acc.id, external_id: String(v.id), kind: 'video', caption: v.video_description || v.title || null, permalink: v.share_url || null,
    thumb_url: v.cover_image_url || null, published_at: v.create_time ? new Date(v.create_time * 1000).toISOString() : null,
    likes: int(v.like_count), comments: int(v.comment_count), shares: int(v.share_count), saves: null, reach: null, views: int(v.view_count),
    updated_at: new Date().toISOString(),
  }));
  return {
    profile: { name: u.display_name || acc.name, username: u.username || acc.username, avatar_url: u.avatar_url || acc.avatar_url, followers },
    rows: followers === null ? [] : [{ account_id: acc.id, day: dayStr(new Date()), followers }], media,
  };
}

export async function publishTiktok(env, target, post, token) {
  let publishId = target.container_id;
  if (!publishId) {
    const v = (post.media || []).find(isVideo);
    if (!v) throw new HttpError(400, 'TikTok paylaşımı için bir video gerekir');
    const { buf, type } = await fetchMedia(v);
    const info = await tt('/v2/post/publish/creator_info/query/', token, {});
    const opts = info.privacy_level_options || [];
    const body = (privacy) => ({
      post_info: { title: String(post.caption || '').slice(0, 2200), privacy_level: privacy, disable_duet: false, disable_comment: false, disable_stitch: false },
      source_info: { source: 'FILE_UPLOAD', video_size: buf.byteLength, chunk_size: buf.byteLength, total_chunk_count: 1 },
    });
    let init;
    try { init = await tt('/v2/post/publish/video/init/', token, body(opts.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : (opts[0] || 'SELF_ONLY'))); }
    catch (e) {
      // Denetlenmemiş uygulama yalnızca gizli paylaşabilir: "yalnızca ben" ile yeniden dene
      if (!(e instanceof TikTokError) || !/unaudited/.test(String(e.code))) throw e;
      try { init = await tt('/v2/post/publish/video/init/', token, body('SELF_ONLY')); }
      catch (e2) { throw new HttpError(400, 'TikTok, denetlenmemiş uygulamadan yalnızca gizli hesaba paylaşıma izin veriyor. Hesabı TikTok ayarlarından gizli yapın ya da uygulama denetimini bekleyin.'); }
    }
    const up = await fetch(init.upload_url, {
      method: 'PUT', body: buf,
      headers: { 'Content-Type': type, 'Content-Range': `bytes 0-${buf.byteLength - 1}/${buf.byteLength}` } });
    if (!up.ok) throw new HttpError(502, `TikTok video dosyasını kabul etmedi (${up.status})`);
    publishId = init.publish_id;
    await db.update(env, 'sm_post_targets', { id: `eq.${target.id}` }, { container_id: publishId, status: 'processing' });
  }
  const st = await tt('/v2/post/publish/status/fetch/', token, { publish_id: publishId });
  if (st.status === 'FAILED') throw new HttpError(400, `TikTok videoyu yayınlayamadı: ${st.fail_reason || 'bilinmeyen neden'}`);
  if (st.status !== 'PUBLISH_COMPLETE') return { done: false };
  const ids = st.publicaly_available_post_id || [];
  const user = target.account.username;
  return { done: true, external_id: String(ids[0] || publishId), permalink: ids[0] && user ? `https://www.tiktok.com/@${user}/video/${ids[0]}` : null,
           note: ids.length ? null : 'TikTok videoyu yalnızca size görünür (gizli) olarak yayınladı; uygulama denetimden geçene kadar böyle kalır.' };
}
