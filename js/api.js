'use strict';
/* =====================================================================
   API — talks to the database over HTTPS. Visitors use the public key;
   the admin adds a signed-in token. Row level security decides what each
   may read or change.
   ===================================================================== */
// Public values: the publishable key only reaches what row level security allows.
const SUPABASE_URL = 'https://ymhsfvgdbypzuboegitg.supabase.co';
const SUPABASE_KEY = 'sb_publishable_DbMGH0UjrlLf52kSzhVmqg_TVDIImAM';
const API_TIMEOUT_MS = 15000;
const UPLOAD_TIMEOUT_MS = 90000;
const SESSION_KEY = 'zayak.session.v1';
const REFRESH_MARGIN_MS = 60000;

class ApiError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

/* options: { method, json, body, headers, token, timeout } */
async function apiRequest(path, options) {
  const o = options || {};
  const headers = Object.assign({ apikey: SUPABASE_KEY }, o.headers);
  if (o.token) headers.Authorization = 'Bearer ' + o.token;
  if (o.json !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(SUPABASE_URL + path, {
    method: o.method || 'GET', headers,
    body: o.json !== undefined ? JSON.stringify(o.json) : o.body,
    signal: AbortSignal.timeout ? AbortSignal.timeout(o.timeout || API_TIMEOUT_MS) : undefined // older Safari
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    const d = data || {};
    throw new ApiError(d.message || d.msg || d.error_description || 'request failed: ' + res.status, res.status, d.error_code || d.code);
  }
  return data;
}

const rpc = (name, args, options) => apiRequest('/rest/v1/rpc/' + name, Object.assign({ method: 'POST', json: args || {} }, options));

/* Customers may only add files to the private "designs" folder; only the admin can read them. */
async function uploadDesign(file, extension) {
  const path = 'uploads/' + newId() + '.' + extension;
  await apiRequest('/storage/v1/object/designs/' + path,
    { method: 'POST', body: file, headers: { 'Content-Type': file.type }, timeout: UPLOAD_TIMEOUT_MS });
  return path;
}

/* ---------- admin session ---------- */
let session = null;   // kept in memory too, so sign-in works when storage is blocked
function readSession() {
  try { const s = JSON.parse(storage.get(SESSION_KEY) || 'null'); return s && s.access && s.refresh ? s : null; }
  catch (e) { return null; }
}
const currentSession = () => readSession() || session;
function setSession(next) { session = next; storage.set(SESSION_KEY, next ? JSON.stringify(next) : ''); }
function sessionFrom(res) {
  const user = res.user || {};
  return {
    access: res.access_token, refresh: res.refresh_token, expiresAt: Date.now() + res.expires_in * 1000,
    email: user.email || '', admin: !!(user.app_metadata && user.app_metadata.role === 'admin')
  };
}
/* Only decides what the page shows; the database checks the role again on every request. */
const isAdminSession = () => { const s = currentSession(); return !!(s && s.admin); };
const signedOutError = () => new ApiError('signed_out', 401, 'signed_out');

async function signIn(email, password) {
  const next = sessionFrom(await apiRequest('/auth/v1/token?grant_type=password', { method: 'POST', json: { email, password } }));
  if (!next.admin) throw new ApiError('not_admin', 403, 'not_admin');
  setSession(next);
}
async function signOut() {
  const s = currentSession();
  setSession(null);
  if (!s) return;
  try { await apiRequest('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }); }
  catch (e) { console.warn('sign out was not confirmed by the server', e); }
}

let refreshing = null;
async function accessToken() {
  const s = currentSession();
  if (!s) throw signedOutError();
  if (s.expiresAt - Date.now() > REFRESH_MARGIN_MS) return s.access;
  // one refresh at a time: a refresh token works only once
  if (!refreshing) {
    refreshing = apiRequest('/auth/v1/token?grant_type=refresh_token', { method: 'POST', json: { refresh_token: s.refresh } })
      .then(res => { const next = sessionFrom(res); setSession(next); return next.access; })
      .catch(e => {
        if (e.status >= 400 && e.status < 500) { setSession(null); throw signedOutError(); }
        throw e;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function adminRequest(path, options) {
  return apiRequest(path, Object.assign({}, options, { token: await accessToken() }));
}
/* A write the database filtered out answers "ok" with no rows, so an empty answer is a failure. */
async function adminWrite(method, table, query, json) {
  const rows = await adminRequest('/rest/v1/' + table + (query ? '?' + query : ''),
    { method, json, headers: { Prefer: 'return=representation' } });
  if (!Array.isArray(rows) || !rows.length) throw new ApiError('nothing_saved', 403, 'nothing_saved');
  return rows;
}
