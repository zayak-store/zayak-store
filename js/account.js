'use strict';
/* =====================================================================
   CUSTOMER ACCOUNT — "sign in with Google" (PKCE) and "my orders"
   (#account). Separate from the admin session in api.js. The sign-in
   button appears only when Google is switched on in Supabase. Guests
   order without an account.
   ===================================================================== */
const CUSTOMER_KEY = 'zayak.customer.v1';
const VERIFIER_KEY = 'zayak.signin.v1';
let customerMemory = null;      // kept in memory too, so sign-in works when storage is blocked
let googleEnabled = false;
let myOrders = null;            // null = not fetched yet
let myOrdersFailed = false;

function currentCustomer() {
  try {
    const s = JSON.parse(storage.get(CUSTOMER_KEY) || 'null');
    if (s && s.access && s.refresh && s.id) return s;
  } catch (e) { /* unreadable: treat as signed out */ }
  return customerMemory;
}
function setCustomer(next) {
  customerMemory = next;
  storage.set(CUSTOMER_KEY, next ? JSON.stringify(next) : '');
}
function customerFrom(res) {
  const user = res.user || {}, meta = user.user_metadata || {};
  return {
    access: res.access_token, refresh: res.refresh_token, expiresAt: Date.now() + res.expires_in * 1000,
    id: user.id || '', email: user.email || '', name: meta.full_name || meta.name || ''
  };
}

let customerRefreshing = null;
/* A token for the signed-in customer, or null for a guest. */
async function customerToken() {
  const s = currentCustomer();
  if (!s) return null;
  if (s.expiresAt - Date.now() > REFRESH_MARGIN_MS) return s.access;
  if (!customerRefreshing) { // a refresh token works only once
    customerRefreshing = apiRequest('/auth/v1/token?grant_type=refresh_token', { method: 'POST', json: { refresh_token: s.refresh } })
      .then(res => { const next = customerFrom(res); setCustomer(next); return next.access; })
      .catch(e => {
        if (e.status >= 400 && e.status < 500) { setCustomer(null); showAccountLinks(); return null; }
        throw e;
      })
      .finally(() => { customerRefreshing = null; });
  }
  return customerRefreshing;
}

/* ---------- sign in ---------- */
const base64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function startGoogleSignIn() {
  try {
    const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    const query = new URLSearchParams({
      provider: 'google', redirect_to: location.origin + location.pathname,
      code_challenge: base64Url(new Uint8Array(digest)), code_challenge_method: 's256'
    });
    location.assign(SUPABASE_URL + '/auth/v1/authorize?' + query);
  } catch (e) {
    console.warn('sign in could not start', e);
    toast('المتصفح ده مش بيسمح بالدخول. جرّب متصفح تاني، أو اطلب من غير حساب.', 'error');
  }
}
/* Back from Google: trade the one-time code for a session and clean the address. */
async function finishGoogleSignIn() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code'), refused = params.get('error');
  let verifier = null;
  try { verifier = sessionStorage.getItem(VERIFIER_KEY); } catch (e) { /* storage blocked */ }
  if (!verifier || (!code && !refused)) return;
  try { sessionStorage.removeItem(VERIFIER_KEY); } catch (e) { /* storage blocked */ }
  ['code', 'error', 'error_code', 'error_description'].forEach(k => params.delete(k));
  const query = params.toString();
  history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + '#account');
  if (currentView) route();
  if (!code) { toast('الدخول ماكملش.', 'error'); return; }
  try {
    setCustomer(customerFrom(await apiRequest('/auth/v1/token?grant_type=pkce', { method: 'POST', json: { auth_code: code, code_verifier: verifier } })));
  } catch (e) {
    console.warn('sign in failed', e);
    toast('مقدرناش ندخلك. جرّب تاني.', 'error');
    return;
  }
  showAccountLinks();
  toast('أهلاً ' + (currentCustomer().name || 'بيك') + '.');
  if (currentView === 'account') openAccount();
}
async function signOutCustomer() {
  const s = currentCustomer();
  setCustomer(null);
  myOrders = null;
  showAccountLinks();
  renderAccount();
  toast('خرجت من حسابك.');
  if (!s) return;
  try { await apiRequest('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }); }
  catch (e) { console.warn('sign out was not confirmed by the server', e); }
}

/* ---------- the account page ---------- */
const showAccount = () => googleEnabled || !!currentCustomer();
function showAccountLinks() { $$('[data-account-link]').forEach(a => { a.hidden = !showAccount(); }); }

function myOrderCard(o) {
  const status = STATUSES.find(s => s.id === o.status) || STATUSES[0];
  const message = 'أهلاً زيّك، بسأل عن طلبي رقم ' + o.number + '.';
  const href = whatsappLink(message);
  return `<article class="order-card">
    <div class="top"><span class="oid">${esc(o.number)}</span><span class="status-pill ${status.id}">${esc(status.name)}</span><span class="muted num">${esc(o.date)}</span></div>
    ${o.items.map(it => `<div>${esc(it.name)} × ${it.qty} · ${esc(it.color)} · مقاس ${esc(it.size)} · ${esc(designLabel(it.design))}</div>`).join('')}
    <div class="pl sum"><span>${fmt(o.total)}</span><span class="muted">${esc(PAY_LABEL[o.payment] || '')}</span></div>
    ${href ? `<a class="link-btn" href="${esc(href)}" target="_blank" rel="noopener">اسأل عن الطلب على واتساب</a>` : ''}
  </article>`;
}
function myOrdersHtml() {
  if (myOrdersFailed) return '<p class="inline-warn">مقدرناش نجيب طلباتك. <button type="button" class="link-btn" data-account-retry>جرّب تاني</button></p>';
  if (!myOrders) return '<p class="muted">بنحمّل طلباتك…</p>';
  if (!myOrders.length) return '<p class="muted">مفيش طلبات على الحساب ده لسه. الطلبات اللي اتعملت من غير تسجيل دخول مابتظهرش هنا.</p>';
  return myOrders.map(myOrderCard).join('');
}
function renderAccount() {
  const s = currentCustomer();
  $('#view-account').innerHTML = `<div class="wrap info">${s ? `
    <h1>حسابي</h1>
    <p><b>${esc(s.name)}</b><br><span class="muted" dir="ltr">${esc(s.email)}</span></p>
    <h2>طلباتي</h2>${myOrdersHtml()}
    <p><button type="button" class="btn btn-ghost" data-signout>خروج</button></p>` : `
    <h1>ادخل لحسابك</h1>
    <p>الدخول بيخليك تشوف طلباتك وحالتها من أي جهاز. تقدر تطلب من غير حساب برضه.</p>
    ${googleEnabled ? '<p><button type="button" class="btn btn-volt" data-google>ادخل بحساب جوجل</button></p>' : '<p class="notice">تسجيل الدخول لسه مش متاح.</p>'}
    <p class="hint">بناخد من جوجل اسمك وإيميلك بس. <a href="#privacy">الخصوصية</a></p>`}
  </div>`;
}
async function openAccount() {
  myOrdersFailed = false;
  renderAccount();
  const s = currentCustomer();
  if (!s) return;
  try {
    const token = await customerToken();
    if (!token) { renderAccount(); return; }
    // filtered by owner too: an admin who signs in here still sees only their own
    const rows = await apiRequest('/rest/v1/orders?select=*,order_items(*)&user_id=eq.' + encodeURIComponent(s.id) + '&order=created_at.desc&limit=50', { token });
    myOrders = rows.map(readOrderRow);
  } catch (e) {
    console.warn('could not load orders', e);
    myOrdersFailed = true;
  }
  if (currentView === 'account') renderAccount();
}

async function initAccount() {
  $('#view-account').addEventListener('click', e => {
    if (e.target.closest('[data-google]')) startGoogleSignIn();
    if (e.target.closest('[data-signout]')) signOutCustomer();
    if (e.target.closest('[data-account-retry]')) openAccount();
  });
  showAccountLinks();
  const returning = finishGoogleSignIn();
  try {
    const settings = await apiRequest('/auth/v1/settings');
    googleEnabled = !!(settings && settings.external && settings.external.google);
  } catch (e) { console.warn('could not check the sign-in settings', e); }
  showAccountLinks();
  if (currentView === 'account') renderAccount();
  await returning;
}
