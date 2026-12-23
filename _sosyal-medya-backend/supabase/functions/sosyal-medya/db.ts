// @ts-nocheck
// Sosyal Medya Paneli API — db.ts (giriş dosyası: index.ts)
import { HttpError, json } from './util.ts';

// ===================================================================== veritabanı (PostgREST, service anahtarıyla)
export function dbHeaders(env, extra = {}) {
  return { apikey: env.SERVICE_KEY, Authorization: `Bearer ${env.SERVICE_KEY}`, 'Content-Type': 'application/json', ...extra };
}
export async function dbRequest(env, path, init) {
  const res = await fetch(`${env.SUPABASE_URL}${path}`, init);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const msg = (body && (body.message || body.msg || body.error_description || body.error)) || text || res.statusText;
    throw new HttpError(502, `Veritabanı hatası: ${msg}`);
  }
  return body;
}
export const qs = (params = {}) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.append(k, v);
  const s = u.toString();
  return s ? `?${s}` : '';
};
export const db = {
  select: (env, table, params) => dbRequest(env, `/rest/v1/${table}${qs(params)}`, { headers: dbHeaders(env) }),
  async one(env, table, params) { const r = await db.select(env, table, { ...params, limit: 1 }); return r && r[0] ? r[0] : null; },
  insert: (env, table, rows) => dbRequest(env, `/rest/v1/${table}`, {
    method: 'POST', headers: dbHeaders(env, { Prefer: 'return=representation' }), body: JSON.stringify(rows) }),
  upsert: (env, table, rows, onConflict) => dbRequest(env, `/rest/v1/${table}${qs({ on_conflict: onConflict })}`, {
    method: 'POST', headers: dbHeaders(env, { Prefer: 'resolution=merge-duplicates,return=representation' }), body: JSON.stringify(rows) }),
  update: (env, table, params, patch) => dbRequest(env, `/rest/v1/${table}${qs(params)}`, {
    method: 'PATCH', headers: dbHeaders(env, { Prefer: 'return=representation' }), body: JSON.stringify(patch) }),
  remove: (env, table, params) => dbRequest(env, `/rest/v1/${table}${qs(params)}`, { method: 'DELETE', headers: dbHeaders(env) }),
  async authUser(env, accessToken) {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SERVICE_KEY, Authorization: `Bearer ${accessToken}` } });
    return res.ok ? res.json() : null;
  },
};
