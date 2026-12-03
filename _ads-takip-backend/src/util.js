// Ortak yardımcılar: JSON yanıt, şifreleme, IP işlemleri

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function json(data, status = 200, headers = {}) {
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
export async function hmacHex(secret, message) {
  return toHex(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(message)));
}

/** IP'nin hesap bazlı takma adı (sayım ve eşleştirme bunun üzerinden yapılır) */
export async function hashIp(env, accountId, ip) {
  return (await hmacHex(env.APP_SECRET, `ip:${accountId}:${ip}`)).slice(0, 40);
}

async function aesKey(secret) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`aes:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM şifreleme → "iv.ciphertext" (base64url) */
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

/** İmzalı, süreli durum belirteci (OAuth "state" için) */
export async function signState(secret, data, ttlSeconds = 600) {
  const body = b64url(enc.encode(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
  return `${body}.${(await hmacHex(secret, `state:${body}`)).slice(0, 32)}`;
}

export async function verifyState(secret, token) {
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

export const isIPv4 = (ip) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip || '');
  return !!m && m.slice(1).every((n) => Number(n) <= 255);
};
export const isIPv6 = (ip) => /^[0-9a-f:]+$/i.test(ip || '') && (ip.match(/:/g) || []).length >= 2;
export const isIP = (ip) => isIPv4(ip) || isIPv6(ip);

/** IPv6'yı 8 gruba açar (":: " kısaltmasını çözer) */
export function expandIPv6(ip) {
  let [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : null;
  const groups = t === null ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return groups.map((g) => g.replace(/^0+(?=.)/, ''));
}

/** Panelde gösterilecek maskeli IP: 85.105.12.xxx / 2a02:4e0:2d:xxxx */
export function maskIp(ip) {
  if (isIPv4(ip)) return ip.replace(/\.\d+$/, '.xxx');
  if (isIPv6(ip)) return `${expandIPv6(ip).slice(0, 3).join(':')}:xxxx`;
  return 'xxx';
}

/**
 * Google Ads'e gönderilecek hariç tutma değeri.
 * IPv6 adresleri cihaz bazında sürekli değiştiği için varsayılan olarak /64 bloğu engellenir.
 */
export function exclusionTarget(ip, ipv6Prefix64 = true) {
  if (isIPv6(ip) && ipv6Prefix64) return `${expandIPv6(ip).slice(0, 4).join(':')}::/64`;
  return ip;
}

function ipv4ToInt(ip) {
  return ip.split('.').reduce((acc, n) => (acc << 8) + Number(n), 0) >>> 0;
}

/** IP, beyaz listedeki bir IP veya CIDR ile eşleşiyor mu? */
export function ipInList(ip, list) {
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
export const digits = (s) => String(s || '').replace(/\D/g, '');
