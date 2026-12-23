// @ts-nocheck
// Sosyal Medya Paneli API — util.ts (giriş dosyası: index.ts)

// ===================================================================== yardımcılar
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
/** Belirteç geçersiz ya da yenilenemiyor: hesap "yeniden bağlanmalı" durumuna alınır */
export class AuthExpired extends HttpError {
  constructor(message) { super(401, message); }
}
export class GraphError extends Error {
  constructor(message, code, subcode) { super(message); this.code = code; this.subcode = subcode; }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

export const enc = new TextEncoder();
export const dec = new TextDecoder();
export const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
export async function aesKey(secret) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`aes:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** AES-256-GCM → "iv.ciphertext" (Ads Takip ile aynı biçim ve aynı anahtar) */
export async function encrypt(secret, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain));
  return `${b64url(iv)}.${b64url(ct)}`;
}
export async function decrypt(secret, token) {
  const [iv, ct] = String(token).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64url(iv) }, await aesKey(secret), unb64url(ct));
  return dec.decode(pt);
}
export function timingSafeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/** İmzalı, süreli durum belirteci (OAuth "state") */
export async function signState(secret, data, ttlSeconds = 900) {
  const body = b64url(enc.encode(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
  return `${body}.${(await hmacHex(secret, `sm-state:${body}`)).slice(0, 32)}`;
}
export async function verifyState(secret, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  if (!timingSafeEqual(sig, (await hmacHex(secret, `sm-state:${body}`)).slice(0, 32))) return null;
  try {
    const data = JSON.parse(dec.decode(unb64url(body)));
    return data.exp > Date.now() / 1000 ? data : null;
  } catch { return null; }
}

export const dayStr = (d) => d.toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
export const int = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));
export const sum = (...xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) : null; };

/** İşleri en çok `size` tanesi aynı anda olacak şekilde çalıştırır */
export async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
