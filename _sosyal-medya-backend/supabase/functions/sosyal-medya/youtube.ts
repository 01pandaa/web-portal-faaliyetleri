// @ts-nocheck
// Sosyal Medya Paneli API — youtube.ts (giriş dosyası: index.ts)
import { HttpError, AuthExpired, json, decrypt, verifyState, dayStr, addDays, int, sum } from './util.ts';
import { db } from './db.ts';
import { saveTokens, firstSync, panelBack, fetchMedia } from './meta.ts';
import { isVideo } from './queue.ts';

// ===================================================================== YouTube (Google OAuth)
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
];
export const googleRedirect = (env) => `${env.API_BASE_URL}/api/oauth/google/callback`;

export async function googleToken(env, params) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET_ENC) throw new HttpError(409, 'Google uygulama bilgileri henüz girilmedi (Hesaplar > YouTube kurulumu).');
  const secret = await decrypt(env.APP_SECRET, env.GOOGLE_CLIENT_SECRET_ENC);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: secret, ...params }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (d.error === 'invalid_grant' && params.grant_type === 'refresh_token') throw new AuthExpired('YouTube bağlantısının süresi dolmuş ya da izin kaldırılmış; hesabı yeniden bağlayın');
    throw new HttpError(502, `Google: ${d.error_description || d.error || res.status}`);
  }
  return d;
}
export async function yt(url, token, init = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) throw new AuthExpired('YouTube oturumu geçersiz; hesabı yeniden bağlayın');
    throw new HttpError(502, `YouTube: ${(d.error && d.error.message) || res.status}`);
  }
  return d;
}

export async function googleCallback(url, env) {
  const back = (q) => panelBack(env, q);
  try {
    if (url.searchParams.get('error')) return back({ hata: 'Google girişi tamamlanmadı: ' + url.searchParams.get('error') });
    const state = await verifyState(env.APP_SECRET, url.searchParams.get('state'));
    if (!state) return back({ hata: 'Bağlantı isteğinin süresi doldu; yeniden deneyin' });
    const code = url.searchParams.get('code');
    if (!code) return back({ hata: 'Google yetki kodu gelmedi' });
    const tok = await googleToken(env, { grant_type: 'authorization_code', code, redirect_uri: googleRedirect(env) });
    const ch = await yt('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', tok.access_token);
    const c = ch.items && ch.items[0];
    if (!c) return back({ hata: 'Bu Google hesabında bir YouTube kanalı bulunamadı. Giriş penceresinde kanalın bağlı olduğu hesabı seçin.' });
    const accs = await db.upsert(env, 'sm_accounts', [{
      user_id: state.u, platform: 'youtube', external_id: c.id, parent_id: null, name: c.snippet.title,
      username: (c.snippet.customUrl || '').replace(/^@/, '') || null,
      avatar_url: (c.snippet.thumbnails && c.snippet.thumbnails.default && c.snippet.thumbnails.default.url) || null,
      followers: c.statistics && !c.statistics.hiddenSubscriberCount ? int(c.statistics.subscriberCount) : null,
      status: 'connected', status_detail: null, connected_at: new Date().toISOString(),
    }], 'platform,external_id');
    await saveTokens(env, accs[0].id, tok);
    await firstSync(env, accs);
    return back({ baglandi: '1' });
  } catch (e) {
    console.error('google callback', e.stack || e.message);
    return back({ hata: e.message || 'Bağlantı kurulamadı' });
  }
}

export async function syncYoutube(env, acc, token, days, warnings) {
  const soft = (u) => yt(u, token).catch((e) => { if (e instanceof AuthExpired) throw e; warnings.push(e.message); return null; });
  const ch = await yt(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&id=${acc.external_id}`, token);
  const c = ch.items && ch.items[0];
  if (!c) throw new HttpError(404, 'YouTube kanalı bulunamadı');
  const followers = c.statistics && !c.statistics.hiddenSubscriberCount ? int(c.statistics.subscriberCount) : null;

  // Günlük rapor (YouTube Analytics verisi birkaç gün gecikmeli gelir)
  const today = dayStr(new Date());
  const rep = await soft('https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE' +
    `&startDate=${dayStr(addDays(new Date(), -days))}&endDate=${today}` +
    '&metrics=views,likes,comments,shares,subscribersGained,subscribersLost&dimensions=day&sort=day');
  const cols = ((rep && rep.columnHeaders) || []).map((h) => h.name);
  const rows = ((rep && rep.rows) || []).map((r) => {
    const v = {}; cols.forEach((n, i) => { v[n] = r[i]; });
    return { account_id: acc.id, day: v.day, views: int(v.views), likes: int(v.likes), comments: int(v.comments), shares: int(v.shares),
             engagement: sum(int(v.likes), int(v.comments), int(v.shares)), new_follows: int((v.subscribersGained || 0) - (v.subscribersLost || 0)) };
  });
  const t = rows.find((r) => r.day === today);
  if (t) t.followers = followers; else rows.push({ account_id: acc.id, day: today, followers });

  // Son videolar
  const uploads = c.contentDetails && c.contentDetails.relatedPlaylists && c.contentDetails.relatedPlaylists.uploads;
  const list = uploads ? await soft(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=25&playlistId=${uploads}`) : null;
  const ids = ((list && list.items) || []).map((i) => i.contentDetails && i.contentDetails.videoId).filter(Boolean);
  const vids = ids.length ? await soft(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(',')}`) : null;
  const media = ((vids && vids.items) || []).map((v) => ({
    account_id: acc.id, external_id: v.id, kind: 'video', caption: v.snippet.title || null, permalink: `https://www.youtube.com/watch?v=${v.id}`,
    thumb_url: (v.snippet.thumbnails && (v.snippet.thumbnails.medium || v.snippet.thumbnails.default || {}).url) || null,
    published_at: v.snippet.publishedAt || null, likes: int(v.statistics && v.statistics.likeCount), comments: int(v.statistics && v.statistics.commentCount),
    shares: null, saves: null, reach: null, views: int(v.statistics && v.statistics.viewCount), updated_at: new Date().toISOString(),
  }));
  return {
    profile: { name: c.snippet.title || acc.name, username: (c.snippet.customUrl || '').replace(/^@/, '') || acc.username,
               avatar_url: (c.snippet.thumbnails && c.snippet.thumbnails.default && c.snippet.thumbnails.default.url) || acc.avatar_url, followers },
    rows, media,
  };
}

export async function publishYoutube(env, target, post, token) {
  const v = (post.media || []).find(isVideo);
  if (!v) throw new HttpError(400, 'YouTube paylaşımı için bir video gerekir');
  const { buf, type } = await fetchMedia(v);
  const clean = (t) => String(t || '').replace(/[<>]/g, '');
  const title = clean((post.caption || '').trim().split('\n')[0]).slice(0, 100) || 'Video';
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8',
               'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(buf.byteLength) },
    body: JSON.stringify({ snippet: { title, description: clean(post.caption).slice(0, 4900), categoryId: '22' },
                           status: { privacyStatus: 'public', selfDeclaredMadeForKids: false } }),
  });
  if (!init.ok) {
    const d = await init.json().catch(() => ({}));
    if (init.status === 401) throw new AuthExpired('YouTube oturumu geçersiz; hesabı yeniden bağlayın');
    throw new HttpError(502, `YouTube yüklemeyi başlatmadı: ${(d.error && d.error.message) || init.status}`);
  }
  const up = await fetch(init.headers.get('Location'), { method: 'PUT', headers: { 'Content-Type': type }, body: buf });
  const d = await up.json().catch(() => ({}));
  if (!up.ok || !d.id) throw new HttpError(502, `YouTube videoyu kabul etmedi: ${(d.error && d.error.message) || up.status}`);
  const priv = d.status && d.status.privacyStatus;
  return { done: true, external_id: d.id, permalink: `https://youtu.be/${d.id}`,
           note: priv && priv !== 'public' ? 'YouTube videoyu gizli olarak yükledi. Google projesi denetimden geçmediği sürece API ile yüklenen videolar gizli kalabilir; YouTube Studio\'dan herkese açık yapabilirsiniz.' : null };
}
