// @ts-nocheck
// Sosyal Medya Paneli API — linkedin.ts (giriş dosyası: index.ts)
// Kişisel profil: "Sign In with LinkedIn using OpenID Connect" + "Share on LinkedIn" ürünleri.
// Yalnızca paylaşım yapılır; LinkedIn kişisel profil için analiz verisi vermez.
import { HttpError, AuthExpired, decrypt, verifyState } from './util.ts';
import { db } from './db.ts';
import { saveTokens, firstSync, panelBack, fetchMedia } from './meta.ts';
import { isVideo } from './queue.ts';

export const LINKEDIN_SCOPES = ['openid', 'profile', 'w_member_social'];
export const linkedinRedirect = (env) => `${env.API_BASE_URL}/api/oauth/linkedin/callback`;

async function li(path, token, body) {
  const res = await fetch(/^https?:/.test(path) ? path : `https://api.linkedin.com${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-Restli-Protocol-Version': '2.0.0',
               ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (res.status === 401) throw new AuthExpired('LinkedIn bağlantısının süresi dolmuş (60 günde bir yenilenir); hesabı yeniden bağlayın');
  if (!res.ok) throw new HttpError(502, `LinkedIn: ${d.message || d.error_description || res.status}`);
  return { d, id: res.headers.get('x-restli-id') || d.id || null };
}

export async function linkedinCallback(url, env) {
  const back = (q) => panelBack(env, q);
  try {
    if (url.searchParams.get('error')) return back({ hata: 'LinkedIn girişi tamamlanmadı: ' + (url.searchParams.get('error_description') || url.searchParams.get('error')) });
    const state = await verifyState(env.APP_SECRET, url.searchParams.get('state'));
    if (!state) return back({ hata: 'Bağlantı isteğinin süresi doldu; yeniden deneyin' });
    const code = url.searchParams.get('code');
    if (!code) return back({ hata: 'LinkedIn yetki kodu gelmedi' });
    if (!env.LINKEDIN_CLIENT_ID || !env.LINKEDIN_CLIENT_SECRET_ENC) return back({ hata: 'LinkedIn uygulama bilgileri henüz girilmedi' });
    const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: linkedinRedirect(env),
        client_id: env.LINKEDIN_CLIENT_ID, client_secret: await decrypt(env.APP_SECRET, env.LINKEDIN_CLIENT_SECRET_ENC) }) });
    const tok = await res.json().catch(() => ({}));
    if (!res.ok || !tok.access_token) return back({ hata: `LinkedIn: ${tok.error_description || tok.error || res.status}` });
    const u = (await li('/v2/userinfo', tok.access_token)).d;
    if (!u.sub) return back({ hata: 'LinkedIn profil bilgisi alınamadı' });
    const accs = await db.upsert(env, 'sm_accounts', [{
      user_id: state.u, platform: 'linkedin', external_id: u.sub, parent_id: null, name: u.name || 'LinkedIn profili', username: null,
      avatar_url: u.picture || null, followers: null, status: 'connected', status_detail: null, connected_at: new Date().toISOString(),
    }], 'platform,external_id');
    await saveTokens(env, accs[0].id, tok);
    await firstSync(env, accs);
    return back({ baglandi: '1' });
  } catch (e) {
    console.error('linkedin callback', e.stack || e.message);
    return back({ hata: e.message || 'Bağlantı kurulamadı' });
  }
}

/** Kişisel profilde çekilecek ölçüm yok: yalnızca ad/görsel güncellenir ve bağlantının geçerliliği sınanır */
export async function syncLinkedin(env, acc, token) {
  const u = (await li('/v2/userinfo', token)).d;
  return { profile: { name: u.name || acc.name, username: acc.username, avatar_url: u.picture || acc.avatar_url, followers: acc.followers }, rows: [], media: [] };
}

async function upload(token, owner, m, kind) {
  const { buf } = await fetchMedia(m);
  const reg = (await li('/v2/assets?action=registerUpload', token, { registerUploadRequest: {
    recipes: [`urn:li:digitalmediaRecipe:feedshare-${kind}`], owner,
    serviceRelationships: [{ relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' }] } })).d.value || {};
  const mech = (reg.uploadMechanism || {})['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'];
  if (!mech || !mech.uploadUrl || !reg.asset) throw new HttpError(502, 'LinkedIn yükleme adresi vermedi');
  const up = await fetch(mech.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: buf });
  if (!up.ok) throw new HttpError(502, `LinkedIn dosyayı kabul etmedi (${up.status})`);
  return reg.asset;
}

export async function publishLinkedin(env, target, post, token) {
  const owner = `urn:li:person:${target.account.external_id}`;
  const media = post.media || [];
  const text = String(post.caption || '').slice(0, 3000);
  const video = media.find(isVideo);
  let category = 'NONE', assets = [];
  if (video) {
    // Video LinkedIn tarafında işlenir: önce yükle, hazır olunca paylaş
    let asset = target.container_id;
    if (!asset) {
      asset = await upload(token, owner, video, 'video');
      await db.update(env, 'sm_post_targets', { id: `eq.${target.id}` }, { container_id: asset, status: 'processing' });
      return { done: false };
    }
    let st = null;
    try { st = (await li(`/v2/assets/${asset.split(':').pop()}`, token)).d; } catch (e) { if (e instanceof AuthExpired) throw e; }
    const state = st && st.recipes && st.recipes[0] && st.recipes[0].status;
    if (state === 'CLIENT_ERROR' || state === 'SERVER_ERROR') throw new HttpError(400, 'LinkedIn videoyu işleyemedi');
    if (state && state !== 'AVAILABLE') return { done: false };
    category = 'VIDEO'; assets = [asset];
  } else if (media.length) {
    category = 'IMAGE';
    for (const m of media.slice(0, 9)) assets.push(await upload(token, owner, m, 'image'));
  } else if (!text.trim()) throw new HttpError(400, 'Metin ya da görsel gerekli');

  const share = { shareCommentary: { text }, shareMediaCategory: category };
  if (assets.length) share.media = assets.map((a) => ({ status: 'READY', media: a }));
  const r = await li('/v2/ugcPosts', token, { author: owner, lifecycleState: 'PUBLISHED',
    specificContent: { 'com.linkedin.ugc.ShareContent': share },
    visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' } });
  return { done: true, external_id: r.id || 'linkedin', permalink: r.id ? `https://www.linkedin.com/feed/update/${r.id}/` : null };
}
