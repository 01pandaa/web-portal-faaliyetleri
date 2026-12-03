// Supabase (PostgREST) erişimi — service_role anahtarıyla, bağımlılıksız fetch.
import { HttpError } from './util.js';

function headers(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function request(env, path, init) {
  const res = await fetch(`${env.SUPABASE_URL}${path}`, init);
  const text = await res.text();
  const body = text ? safeJson(text) : null;
  if (!res.ok) {
    const msg = (body && (body.message || body.msg || body.error_description || body.error)) || text || res.statusText;
    const err = new HttpError(res.status === 409 ? 409 : 502, `Veritabanı hatası: ${msg}`);
    err.code = body && body.code;
    throw err;
  }
  return body;
}
const safeJson = (t) => { try { return JSON.parse(t); } catch { return t; } };

/** Sorgu dizesi kurar: { id: 'eq.5', select: '*' } */
const qs = (params = {}) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.append(k, v);
  const s = u.toString();
  return s ? `?${s}` : '';
};

export const db = {
  select: (env, table, params) =>
    request(env, `/rest/v1/${table}${qs(params)}`, { headers: headers(env) }),

  async one(env, table, params) {
    const rows = await db.select(env, table, { ...params, limit: 1 });
    return rows && rows[0] ? rows[0] : null;
  },

  insert: (env, table, rows, { returning = true } = {}) =>
    request(env, `/rest/v1/${table}`, {
      method: 'POST',
      headers: headers(env, { Prefer: returning ? 'return=representation' : 'return=minimal' }),
      body: JSON.stringify(rows),
    }),

  update: (env, table, params, patch, { returning = false } = {}) =>
    request(env, `/rest/v1/${table}${qs(params)}`, {
      method: 'PATCH',
      headers: headers(env, { Prefer: returning ? 'return=representation' : 'return=minimal' }),
      body: JSON.stringify(patch),
    }),

  remove: (env, table, params) =>
    request(env, `/rest/v1/${table}${qs(params)}`, { method: 'DELETE', headers: headers(env) }),

  rpc: (env, fn, args = {}) =>
    request(env, `/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(env), body: JSON.stringify(args) }),

  async count(env, table, params) {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}${qs({ ...params, select: 'id' })}`, {
      method: 'HEAD', headers: headers(env, { Prefer: 'count=exact' }),
    });
    const range = res.headers.get('content-range') || '*/0';
    return Number(range.split('/')[1]) || 0;
  },

  // ---- Supabase Auth (yönetici) ----
  createAuthUser: (env, email, password) =>
    request(env, '/auth/v1/admin/users', {
      method: 'POST', headers: headers(env),
      body: JSON.stringify({ email, password, email_confirm: true }),
    }),

  deleteAuthUser: (env, id) =>
    request(env, `/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: headers(env) }),

  /** Tarayıcıdan gelen oturum belirtecini doğrular, auth kullanıcısını döndürür */
  async authUser(env, accessToken) {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${accessToken}` },
    });
    return res.ok ? res.json() : null;
  },
};
