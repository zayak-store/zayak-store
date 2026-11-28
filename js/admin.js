'use strict';
/* =====================================================================
   ADMIN (#admin) — signed-in owner only. Prices, offers and coupons are
   saved to the database; the database checks the admin role on each write.
   ===================================================================== */
let adminTab = 'products';
let stockProduct = 'tee';
const ADMIN_TABS = ['products', 'stock', 'coupons', 'orders'];
const emptyCoupon = () => ({ code: '', type: 'percent', value: '', start: '', end: '', limit: '', scope: 'all' });
let newCoupon = emptyCoupon();
let adminData = { coupons: null, failed: false };

function sw(id, checked, label, attrs) {
  return `<label class="switch" for="${id}"><input type="checkbox" id="${id}" ${attrs}${checked ? ' checked' : ''}><span class="tr"></span><span class="visually-hidden">${esc(label)}</span></label>`;
}
function numIn(id, value, label, attrs, cls) {
  return `<label class="visually-hidden" for="${id}">${esc(label)}</label><input class="input num ${cls || ''}" type="number" inputmode="numeric" min="0" id="${id}" value="${value}" ${attrs}>`;
}

/* Called when the page opens #admin: draw what we have, then fetch the latest. */
function openAdmin() {
  renderAdmin();
  if (isAdminSession()) refreshAdmin();
}
async function refreshAdmin() {
  await Promise.all([syncCatalog(), loadAdminData()]);
  renderAdmin();
}
async function loadAdminData() {
  try {
    const rows = await adminRequest('/rest/v1/coupons?select=*&order=code');
    const coupons = rows.map(r => readCoupon({
      code: r.code, type: r.kind, value: r.value, start: r.starts_on, end: r.ends_on,
      limit: r.max_uses || 0, used: r.used, active: r.active, scope: r.scope
    })).filter(Boolean);
    adminData = Object.assign({}, adminData, { coupons, failed: false });
  } catch (e) {
    adminData = Object.assign({}, adminData, { failed: true });
    adminFail(e, 'مقدرناش نجيب البيانات. اتأكد من النت.');
  }
}
function adminFail(e, fallback) {
  console.warn('admin request failed', e);
  if (e.code === 'signed_out') toast('الدخول انتهى. سجّل دخول تاني.', 'error');
  else if (e.code === 'nothing_saved' || e.status === 401 || e.status === 403) toast('ماتحفظش: الحساب ده مالوش صلاحية.', 'error');
  else if (e.code === '23505') toast('الكود ده موجود قبل كده.', 'error');
  else toast(fallback || 'ماتحفظش. اتأكد من النت وجرّب تاني.', 'error');
}
/* One save: write, then show what the database now holds (a failed write snaps back). */
async function saveAdmin(write, done) {
  try { await write(); }
  catch (e) { adminFail(e); renderAdmin(); return false; }
  toast(done);
  await refreshAdmin();
  return true;
}

/* A background refresh must not wipe what the owner is in the middle of typing. */
function keepTyping(draw) {
  const el = document.activeElement;
  const typing = el && el.tagName === 'INPUT' && el.value !== el.defaultValue ? { id: el.id, value: el.value } : null;
  withFocusKept(draw);
  const next = typing && typing.id && document.getElementById(typing.id);
  if (next) next.value = typing.value;
}

function renderAdmin() {
  const signedIn = isAdminSession();
  $('#admin-gate').hidden = signedIn;
  $('#admin-body').hidden = !signedIn;
  if (!signedIn) { renderLogin(); return; }
  $('#admin-gate').innerHTML = ''; // never leave the password in the page
  $('#admin-who').textContent = currentSession().email;
  $$('.admin-tabs [role=tab]').forEach(t => {
    const on = t.id === 'at-' + adminTab;
    t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
    $('#' + t.getAttribute('aria-controls')).hidden = !on;
  });
  keepTyping(() => {
    if (adminTab === 'products') renderAdminProducts();
    if (adminTab === 'stock') renderAdminStock();
    if (adminTab === 'coupons') renderAdminCoupons();
    if (adminTab === 'orders') renderAdminOrders();
  });
}

/* ---------- sign in / out ---------- */
function renderLogin() {
  const host = $('#admin-gate');
  if (host.firstElementChild) return;
  host.innerHTML = `<form id="admin-login" class="form-grid admin-login" novalidate>
    <div class="field"><label for="al-email">الإيميل</label><input class="input" id="al-email" type="email" dir="ltr" autocomplete="username" required></div>
    <div class="field"><label for="al-pass">كلمة السر</label><input class="input" id="al-pass" type="password" dir="ltr" autocomplete="current-password" required></div>
    <p class="err" id="al-err" role="alert"></p>
    <button class="btn btn-volt" type="submit" id="al-submit">دخول</button>
  </form>`;
}
async function submitLogin(e) {
  e.preventDefault();
  const email = $('#al-email').value.trim(), password = $('#al-pass').value;
  const err = $('#al-err'), btn = $('#al-submit');
  if (!email || !password) { err.textContent = 'اكتب الإيميل وكلمة السر.'; return; }
  err.textContent = ''; btn.disabled = true; btn.textContent = 'بندخل…';
  try {
    await signIn(email, password);
  } catch (e2) {
    console.warn('sign in failed', e2);
    err.textContent = e2.code === 'not_admin' ? 'الحساب ده مش أدمن.'
      : e2.status === 400 ? 'الإيميل أو كلمة السر غلط.'
      : e2.status === 429 ? 'محاولات كتير. استنى شوية وجرّب تاني.'
      : 'مقدرناش ندخل. اتأكد من النت وجرّب تاني.';
    btn.disabled = false; btn.textContent = 'دخول';
    return;
  }
  openAdmin();
  $('#at-' + adminTab).focus();
}
async function logOut() {
  await signOut();
  adminData = { coupons: null, failed: false };
  ADMIN_TABS.forEach(t => { $('#ap-' + t).innerHTML = ''; });
  renderAdmin();
  toast('خرجت من لوحة الأدمن.');
}

/* ---------- screens ---------- */
function renderAdminProducts() {
  const c = cat();
  $('#ap-products').innerHTML = `
    <h2>المنتجات</h2>
    <div class="table-wrap"><table><thead><tr><th>المنتج</th><th>السعر الأساسي (ج.م)</th><th>متاح</th></tr></thead><tbody>
    ${c.products.map(p => `<tr><td>${esc(p.name)}</td><td>${numIn('ad-pb-' + p.id, p.base, 'سعر ' + p.name, `data-act="pbase" data-id="${p.id}"`)}</td><td>${sw('ad-pa-' + p.id, p.available, p.name + ' متاح', `data-act="pav" data-id="${p.id}"`)}</td></tr>`).join('')}
    </tbody></table></div>
    <h2>الخامات</h2>
    <div class="table-wrap"><table><thead><tr><th>الخامة</th><th>زيادة على السعر</th><th>متاحة</th></tr></thead><tbody>
    ${c.fabrics.map(f => `<tr><td>${esc(f.name)}</td><td>${numIn('ad-fa-' + f.id, f.add, 'زيادة ' + f.name, `data-act="fadd" data-id="${f.id}"`)}</td><td>${sw('ad-fv-' + f.id, f.available, f.name + ' متاحة', `data-act="fav" data-id="${f.id}"`)}</td></tr>`).join('')}
    </tbody></table></div>
    <h2>طرق الطباعة</h2>
    <div class="table-wrap"><table><thead><tr><th>الطريقة</th><th>السعر على A4</th><th>متاحة</th></tr></thead><tbody>
    ${c.methods.map(m => `<tr><td dir="auto">${esc(m.name)}</td><td>${numIn('ad-mp-' + m.id, m.price, 'سعر ' + m.name, `data-act="mprice" data-id="${m.id}"`)}</td><td>${sw('ad-mv-' + m.id, m.available, m.name + ' متاحة', `data-act="mav" data-id="${m.id}"`)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="hint" style="margin-top:10px">مقاس الطبعة: ${c.printSizes.map(s => s.id + ' ×' + s.mult).join(' · ')}. الكُم دايماً بسعر A6. خصم الكمية: ${c.tiers.map(t => t.label + ' = ' + t.pct + '%').join(' · ')}.</p>`;
}

function renderAdminStock() {
  const c = cat(), p = P(stockProduct) || c.products[0];
  $('#ap-stock').innerHTML = `
    <p class="notice" style="margin-top:16px">المخزون هنا لسه تجريبي وبيتحفظ على الجهاز ده بس. المخزون الحقيقي بحركاته (وارد، بيع، مرتجع) في المرحلة 4.</p>
    <div class="field" style="max-width:280px;margin-top:16px"><label for="as-product">المنتج</label>
      <select class="input" id="as-product" data-act="stockprod">${c.products.map(x => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    <p class="hint" style="margin-top:8px">أي خانة بصفر بتظهر في المتجر "خلص" ومتتختارش.</p>
    ${p.fabrics.map(fid => `<h3>${esc(F(fid).name)}</h3>
      <div class="table-wrap"><table><thead><tr><th>اللون</th>${c.sizes.map(s => `<th dir="ltr">${s}</th>`).join('')}</tr></thead><tbody>
      ${c.colors.map(col => `<tr><td><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${col.hex};margin-inline-end:6px;border:1px solid rgba(255,255,255,.3)"></span>${esc(col.name)}</td>
        ${c.sizes.map(s => { const k = variantKey(p.id, fid, col.id, s), n = Number(store.stock[k]) || 0;
          return `<td>${numIn('st-' + k.replace(/\|/g, '-'), n, F(fid).name + ' ' + col.name + ' ' + s, `data-act="stock" data-key="${k}"`, 'stock' + (n === 0 ? ' zero' : ''))}</td>`; }).join('')}
      </tr>`).join('')}
      </tbody></table></div>`).join('')}`;
}

function renderAdminCoupons() {
  const c = cat(), o = store.offers, coupons = adminData.coupons;
  const scopeName = s => s === 'all' ? 'كل المنتجات' : (P(s) ? P(s).name : s);
  const waiting = adminData.failed
    ? '<p class="inline-warn">مقدرناش نجيب الكوبونات. <button type="button" class="link-btn" data-admin-retry>جرّب تاني</button></p>'
    : '<p class="muted">بنحمّل الكوبونات…</p>';
  const rows = (coupons || []).map((cp, i) => `<tr><td dir="ltr" style="text-align:right"><b>${esc(cp.code)}</b></td>
      <td class="num">${cp.type === 'percent' ? cp.value + '%' : fmt(cp.value)}</td><td class="num">${esc(cp.start)}</td><td class="num">${esc(cp.end)}</td>
      <td class="num">${cp.used} / ${cp.limit || '∞'}</td><td>${esc(scopeName(cp.scope))}</td>
      <td>${sw('cp-act-' + i, cp.active, 'الكود ' + cp.code + ' فعّال', `data-act="cpactive" data-code="${esc(cp.code)}"`)}</td>
      <td><button type="button" class="link-btn" data-cp-del="${esc(cp.code)}" aria-label="امسح الكود ${esc(cp.code)}">امسح</button></td></tr>`).join('');
  $('#ap-coupons').innerHTML = `
    <h2>عرض عام</h2>
    <div class="admin-form">
      <div class="field"><span class="field-label">العرض شغال</span>${sw('of-active', o.active, 'العرض شغال', 'data-act="ofactive"')}</div>
      <div class="field"><label for="of-pct">نسبة الخصم %</label><input class="input num" type="number" min="1" max="90" id="of-pct" value="${o.pct}" data-act="ofpct"></div>
      <div class="field"><label for="of-scope">على</label><select class="input" id="of-scope" data-act="ofscope"><option value="all"${o.scope === 'all' ? ' selected' : ''}>كل حاجة</option>${c.products.map(p => `<option value="${p.id}"${o.scope === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    </div>
    <p class="hint" style="margin-top:8px">العرض بيظهر في المتجر بالسعر القديم متشطّب، وبيتحسب قبل خصم الكمية والكوبون.</p>
    <h2>الكوبونات</h2>
    ${coupons ? `<div class="table-wrap"><table><thead><tr><th>الكود</th><th>الخصم</th><th>من</th><th>لحد</th><th>الاستخدام</th><th>على</th><th>فعّال</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : waiting}
    <h3>كوبون جديد</h3>
    <form id="cp-form" class="admin-form" novalidate>
      <div class="field"><label for="cp-code">الكود</label><input class="input" id="cp-code" dir="ltr" style="text-transform:uppercase" value="${esc(newCoupon.code)}" placeholder="EID20"></div>
      <div class="field"><label for="cp-type">النوع</label><select class="input" id="cp-type"><option value="percent"${newCoupon.type === 'percent' ? ' selected' : ''}>نسبة %</option><option value="fixed"${newCoupon.type === 'fixed' ? ' selected' : ''}>مبلغ ثابت</option></select></div>
      <div class="field"><label for="cp-value">القيمة</label><input class="input num" id="cp-value" type="number" min="1" value="${esc(newCoupon.value)}"></div>
      <div class="field"><label for="cp-start">من يوم</label><input class="input" id="cp-start" type="date" value="${esc(newCoupon.start || todayISO())}"></div>
      <div class="field"><label for="cp-end">لحد يوم</label><input class="input" id="cp-end" type="date" value="${esc(newCoupon.end)}"></div>
      <div class="field"><label for="cp-limit">أقصى عدد استخدام</label><input class="input num" id="cp-limit" type="number" min="0" value="${esc(newCoupon.limit)}" placeholder="0 = مفتوح"></div>
      <div class="field"><label for="cp-scope">على</label><select class="input" id="cp-scope"><option value="all">كل المنتجات</option>${c.products.map(p => `<option value="${p.id}"${newCoupon.scope === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      <div class="field"><button class="btn btn-volt" type="submit">ضيف الكوبون</button></div>
      <p class="err wide" id="cp-err" role="alert"></p>
    </form>`;
}

/* ---------- saving ---------- */
function couponProblem(n, value, limit) {
  if (!/^[A-Z0-9]{3,16}$/.test(n.code)) return 'الكود من 3 لـ 16 حرف إنجليزي أو رقم، من غير مسافات.';
  if ((adminData.coupons || []).some(x => x.code === n.code)) return 'الكود ده موجود قبل كده.';
  if (!Number.isInteger(value) || value < 1) return 'اكتب قيمة الخصم رقم صحيح.';
  if (n.type === 'percent' && value > 90) return 'النسبة لازم تكون 90% أو أقل.';
  if (!n.start || !n.end) return 'اختار تاريخ البداية والنهاية.';
  if (n.end < n.start) return 'تاريخ النهاية لازم يكون بعد البداية.';
  if (!Number.isInteger(limit) || limit < 0) return 'عدد الاستخدام لازم رقم (0 يعني مفتوح).';
  return '';
}
async function submitCoupon(e) {
  e.preventDefault();
  const v = id => $('#' + id).value.trim();
  newCoupon = { code: normalizeCode(v('cp-code')), type: v('cp-type'), value: v('cp-value'), start: v('cp-start'), end: v('cp-end'), limit: v('cp-limit'), scope: v('cp-scope') };
  const n = newCoupon, value = Number(n.value), limit = n.limit === '' ? 0 : Number(n.limit);
  const problem = couponProblem(n, value, limit);
  if (problem) { $('#cp-err').textContent = problem; return; }
  const row = { code: n.code, kind: n.type, value, starts_on: n.start, ends_on: n.end, max_uses: limit || null, scope: n.scope };
  await saveAdmin(async () => { await adminWrite('POST', 'coupons', '', row); newCoupon = emptyCoupon(); }, 'اتضاف الكوبون ' + n.code);
}
async function deleteCoupon(code) {
  if (!await askConfirm('تمسح الكود ' + code + '؟', 'الطلبات القديمة اللي استخدمته مش هتتأثر.', 'امسح')) return;
  await saveAdmin(() => adminWrite('DELETE', 'coupons', 'code=eq.' + encodeURIComponent(code)), 'اتمسح الكود.');
}

/* Which database row each control edits. */
const ADMIN_EDITS = {
  pbase: { table: 'products', key: 'slug', field: 'price', min: 1 },
  pav: { table: 'products', key: 'slug', field: 'available' },
  fadd: { table: 'fabrics', key: 'id', field: 'add_price', min: 0 },
  fav: { table: 'fabrics', key: 'id', field: 'available' },
  mprice: { table: 'print_methods', key: 'id', field: 'price', min: 0 },
  mav: { table: 'print_methods', key: 'id', field: 'available' },
  ofactive: { table: 'offers', field: 'active' },
  ofpct: { table: 'offers', field: 'pct', min: 1, max: 90 },
  ofscope: { table: 'offers', field: 'scope' },
  cpactive: { table: 'coupons', key: 'code', field: 'active' }
};
async function onAdminEdit(t, edit) {
  let value = t.type === 'checkbox' ? t.checked : t.value;
  if (edit.min !== undefined) {
    value = Number(t.value);
    if (t.value === '' || !Number.isInteger(value) || value < edit.min || value > (edit.max || Infinity)) {
      toast(edit.max ? 'الرقم من ' + edit.min + ' لـ ' + edit.max + '.' : 'اكتب رقم صحيح (' + edit.min + ' أو أكتر).', 'error');
      t.value = t.defaultValue; return;
    }
  }
  if (t.tagName === 'INPUT') t.defaultValue = t.value; // sent: a redraw may replace it
  const row = edit.key ? edit.key + '=eq.' + encodeURIComponent(t.dataset.id || t.dataset.code) : 'id=eq.true';
  await saveAdmin(() => adminWrite('PATCH', edit.table, row, { [edit.field]: value }), 'اتحفظ. التعديل ظاهر لأي حد يفتح الموقع.');
}
function onAdminChange(e) {
  const t = e.target, act = t.dataset.act;
  if (t.dataset.mo) { onManualChange(t); return; }
  if (!act) return;
  if (act === 'stockprod') { stockProduct = t.value; renderAdmin(); return; }
  if (ADMIN_EDITS[act]) { onAdminEdit(t, ADMIN_EDITS[act]); return; }
  if (act === 'ostatus') { changeStatus(t.dataset.id, t.value); return; }
  if (act === 'stock') {
    const n = Number(t.value);
    if (t.value === '' || !Number.isInteger(n) || n < 0) { toast('اكتب رقم صحيح (صفر أو أكتر).', 'error'); t.value = Number(store.stock[t.dataset.key]) || 0; return; }
    store.stock[t.dataset.key] = n; t.classList.toggle('zero', n === 0);
    save(); refreshStorefront();
  }
}

function onAdminInput(e) {
  const t = e.target;
  if (t.dataset.mo === 'name' || t.dataset.mo === 'phone') mo[t.dataset.mo] = t.value;
  if (t.form && t.form.id === 'cp-form') newCoupon = Object.assign({}, newCoupon, { [t.id.replace('cp-', '')]: t.value });
}
function bindAdmin() {
  const v = $('#view-admin');
  v.addEventListener('change', onAdminChange);
  v.addEventListener('input', onAdminInput);
  v.addEventListener('submit', e => {
    if (e.target.id === 'admin-login') submitLogin(e);
    if (e.target.id === 'mo-form') submitManual(e);
    if (e.target.id === 'cp-form') submitCoupon(e);
  });
  v.addEventListener('click', e => {
    const del = e.target.closest('[data-cp-del]');
    if (del) deleteCoupon(del.dataset.cpDel);
    if (e.target.closest('[data-admin-retry]')) refreshAdmin();
  });
  $$('.admin-tabs [role=tab]').forEach(t => {
    t.addEventListener('click', () => { adminTab = t.id.replace('at-', ''); openAdmin(); });
    t.addEventListener('keydown', e => {
      const n = ADMIN_TABS.length;
      let i = ADMIN_TABS.indexOf(adminTab);
      if (e.key === 'ArrowLeft') i = (i + 1) % n; else if (e.key === 'ArrowRight') i = (i + n - 1) % n; else return;
      e.preventDefault(); adminTab = ADMIN_TABS[i]; openAdmin(); $('#at-' + adminTab).focus();
    });
  });
  $('#logout-btn').addEventListener('click', logOut);
}
