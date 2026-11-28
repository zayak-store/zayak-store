'use strict';
/* =====================================================================
   ADMIN (#admin) — demo, no login
   ===================================================================== */
let adminTab = 'products';
let stockProduct = 'tee';
const mo = { productId: 'tee', fabricId: 'light', colorId: 'black', size: 'M', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1, name: '', phone: '', gov: 'القاهرة' };
const newCoupon = { code: '', type: 'percent', value: '', start: '', end: '', limit: '', scope: 'all' };

function sw(id, checked, label, attrs) {
  return `<label class="switch" for="${id}"><input type="checkbox" id="${id}" ${attrs}${checked ? ' checked' : ''}><span class="tr"></span><span class="visually-hidden">${esc(label)}</span></label>`;
}
function numIn(id, value, label, attrs, cls) {
  return `<label class="visually-hidden" for="${id}">${esc(label)}</label><input class="input num ${cls || ''}" type="number" inputmode="numeric" min="0" id="${id}" value="${value}" ${attrs}>`;
}

function renderAdmin() {
  $$('.admin-tabs [role=tab]').forEach(t => {
    const on = t.id === 'at-' + adminTab;
    t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
    $('#' + t.getAttribute('aria-controls')).hidden = !on;
  });
  withFocusKept(() => {
    if (adminTab === 'products') renderAdminProducts();
    if (adminTab === 'stock') renderAdminStock();
    if (adminTab === 'coupons') renderAdminCoupons();
    if (adminTab === 'orders') renderAdminOrders();
  });
}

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
  const c = cat(), o = store.offers;
  const scopeName = s => s === 'all' ? 'كل المنتجات' : (P(s) ? P(s).name : s);
  $('#ap-coupons').innerHTML = `
    <h2>عرض عام</h2>
    <div class="admin-form">
      <div class="field"><span class="field-label">العرض شغال</span>${sw('of-active', o.active, 'العرض شغال', 'data-act="ofactive"')}</div>
      <div class="field"><label for="of-pct">نسبة الخصم %</label><input class="input num" type="number" min="1" max="90" id="of-pct" value="${o.pct}" data-act="ofpct"></div>
      <div class="field"><label for="of-scope">على</label><select class="input" id="of-scope" data-act="ofscope"><option value="all"${o.scope === 'all' ? ' selected' : ''}>كل حاجة</option>${c.products.map(p => `<option value="${p.id}"${o.scope === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    </div>
    <p class="hint" style="margin-top:8px">العرض بيظهر في المتجر بالسعر القديم متشطّب، وبيتحسب قبل خصم الكمية والكوبون.</p>
    <h2>الكوبونات</h2>
    <div class="table-wrap"><table><thead><tr><th>الكود</th><th>الخصم</th><th>من</th><th>لحد</th><th>الاستخدام</th><th>على</th><th>فعّال</th><th></th></tr></thead><tbody>
    ${store.coupons.map((cp, i) => `<tr><td dir="ltr" style="text-align:right"><b>${esc(cp.code)}</b></td>
      <td class="num">${cp.type === 'percent' ? cp.value + '%' : fmt(cp.value)}</td><td class="num">${esc(cp.start)}</td><td class="num">${esc(cp.end)}</td>
      <td class="num">${cp.used} / ${cp.limit || '∞'}</td><td>${esc(scopeName(cp.scope))}</td>
      <td>${sw('cp-act-' + i, cp.active, 'الكود ' + cp.code + ' فعّال', `data-act="cpactive" data-i="${i}"`)}</td>
      <td><button type="button" class="link-btn" data-cp-del="${i}" aria-label="امسح الكود ${esc(cp.code)}">امسح</button></td></tr>`).join('')}
    </tbody></table></div>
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

function orderTotalsTiles() {
  const live = store.orders.filter(o => o.status !== 'cancelled');
  return `<div class="tiles"><div class="tile"><span>عدد الطلبات</span><b class="num">${live.length}</b></div>
    <div class="tile"><span>إجمالي المبيعات</span><b class="num">${fmt(live.reduce((a, o) => a + o.total, 0))}</b></div></div>`;
}
function renderAdminOrders() {
  const list = store.orders.slice().reverse();
  $('#ap-orders').innerHTML = `
    ${orderTotalsTiles()}
    <h2>طلب يدوي</h2>
    <p class="hint">لعميل كلمك على واتساب أو تليفون. نفس الأسعار ونفس المخزون.</p>
    <form id="mo-form" novalidate><div id="mo-fields"></div></form>
    <h2>الطلبات (${store.orders.length})</h2>
    ${list.length ? list.map(orderCard).join('') : '<p class="muted">مفيش طلبات لسه.</p>'}`;
  renderManualFields();
}
function orderCard(o) {
  const st = STATUSES.find(s => s.id === o.status) || STATUSES[0];
  return `<article class="order-card">
    <div class="top"><span class="oid">${esc(o.id)}</span><span class="status-pill ${o.status}">${esc(st.name)}</span><span class="muted num">${esc(o.date)}</span>
      <span><label class="visually-hidden" for="os-${esc(o.id)}">حالة الطلب ${esc(o.id)}</label>
      <select class="input" style="min-height:44px;width:auto" id="os-${esc(o.id)}" data-act="ostatus" data-id="${esc(o.id)}">${STATUSES.map(s => `<option value="${s.id}"${s.id === o.status ? ' selected' : ''}>${s.name}</option>`).join('')}</select></span></div>
    <div>${esc(o.customer.name)} · <span dir="ltr">${esc(o.customer.phone)}</span> · ${esc(o.customer.gov)}${o.source === 'manual' ? ' · <span class="muted">طلب يدوي</span>' : ''}</div>
    <div class="muted" style="font-size:14px">${esc(o.customer.address || '')}${o.customer.notes ? ' — ' + esc(o.customer.notes) : ''}</div>
    <div class="items">${o.items.map(it => `<div class="pv" title="${esc(lineSummary(it.config))}">${it.preview || renderGarment({ productId: it.config.productId, colorId: it.config.colorId, side: 'front', design: it.design, placements: it.config.placements, printSize: it.config.printSize, scale: 1, fx: 0.5, fy: 0.25 })}</div>`).join('')}</div>
    ${o.items.map(it => `<div style="font-size:14px">${esc(P(it.config.productId) ? P(it.config.productId).name : '')} × ${it.config.qty} — ${esc(lineSummary(it.config))} — ${esc(designLabel(it.design))}</div>`).join('')}
    <div class="pl sum" style="font-size:18px"><span>${fmt(o.total)}</span><span style="font-size:14px;font-weight:500">${esc(PAY_LABEL[o.payment] || '')}${o.coupon ? ' · ' + esc(o.coupon) : ''}</span></div>
  </article>`;
}

/* Manual order form (re-rendered when product/fabric changes so options stay valid). */
function renderManualFields() {
  const c = cat(), p = P(mo.productId);
  if (p.fabrics.indexOf(mo.fabricId) === -1) mo.fabricId = p.fabrics[0];
  const opt = (v, label, sel, dis) => `<option value="${v}"${sel ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(label)}</option>`;
  const ctx = { fabricId: mo.fabricId, colorId: mo.colorId, qty: mo.qty, designKind: 'manual' };
  $('#mo-fields').innerHTML = `<div class="admin-form">
    <div class="field"><label for="mo-product">القطعة</label><select class="input" id="mo-product" data-mo="productId">${c.products.map(x => opt(x.id, x.name + (x.available ? '' : ' (غير متاح)'), x.id === mo.productId, !x.available)).join('')}</select></div>
    <div class="field"><label for="mo-fabric">الخامة</label><select class="input" id="mo-fabric" data-mo="fabricId">${p.fabrics.map(id => opt(id, F(id).name + (F(id).available ? '' : ' (غير متاحة)'), id === mo.fabricId, !F(id).available)).join('')}</select></div>
    <div class="field"><label for="mo-color">اللون</label><select class="input" id="mo-color" data-mo="colorId">${c.colors.map(x => opt(x.id, x.name, x.id === mo.colorId)).join('')}</select></div>
    <div class="field"><label for="mo-size">المقاس</label><select class="input" id="mo-size" data-mo="size">${c.sizes.map(s => opt(s, s + ' (متاح ' + stockOf(mo.productId, mo.fabricId, mo.colorId, s) + ')', s === mo.size)).join('')}</select></div>
    <div class="field"><label for="mo-method">الطباعة</label><select class="input" id="mo-method" data-mo="methodId">${c.methods.map(m => { const why = methodBlockReason(m, ctx, c); return opt(m.id, m.name + (why ? ' — ' + why : ''), m.id === mo.methodId, !!why); }).join('')}</select></div>
    <div class="field"><label for="mo-psize">مقاس الطبعة</label><select class="input" id="mo-psize" data-mo="printSize">${c.printSizes.map(s => opt(s.id, s.id, s.id === mo.printSize)).join('')}</select></div>
    <div class="field"><label for="mo-qty">الكمية</label><input class="input num" id="mo-qty" type="number" min="1" max="500" value="${mo.qty}" data-mo="qty"></div>
    <fieldset class="field wide" style="border:0;padding:0;margin:0"><legend class="field-label">مكان الطباعة</legend><div class="checks">${c.placements.map(pl => `<div class="chip"><input type="checkbox" id="mo-pl-${pl.id}" value="${pl.id}" data-mo="placements"${mo.placements.indexOf(pl.id) !== -1 ? ' checked' : ''}><label for="mo-pl-${pl.id}">${esc(pl.name)}</label></div>`).join('')}</div></fieldset>
    <div class="field"><label for="mo-name">اسم العميل</label><input class="input" id="mo-name" value="${esc(mo.name)}" data-mo="name"></div>
    <div class="field"><label for="mo-phone">موبايل العميل</label><input class="input num" id="mo-phone" type="tel" dir="ltr" style="text-align:right" value="${esc(mo.phone)}" data-mo="phone"></div>
    <div class="field"><label for="mo-gov">المحافظة</label><select class="input" id="mo-gov" data-mo="gov">${GOVERNORATES.map(g => opt(g[0], g[0], g[0] === mo.gov)).join('')}</select></div>
    <div class="field wide" id="mo-price"></div>
    <p class="err wide" id="mo-err" role="alert"></p>
    <div class="field"><button class="btn btn-volt" type="submit">سجّل الطلب</button></div>
  </div>`;
  renderManualPrice();
}
function moConfig() { return { productId: mo.productId, fabricId: mo.fabricId, colorId: mo.colorId, size: mo.size, methodId: mo.methodId, placements: mo.placements.slice(), printSize: mo.printSize, qty: mo.qty }; }
function renderManualPrice() {
  const pr = computePrice(moConfig(), cat(), store.offers);
  const host = $('#mo-price'); if (!host || !pr) return;
  const ship = shippingFor(mo.gov, cat());
  host.innerHTML = `<div class="pl"><span>سعر القطعة</span><span class="num">${fmt(pr.unit)}</span></div>
    ${pr.tierDiscount ? `<div class="pl minus"><span>خصم الكمية ${pr.tierPct}%</span><span class="num">−${fmt(pr.tierDiscount)}</span></div>` : ''}
    <div class="pl"><span>الشحن</span><span class="num">${fmt(ship)}</span></div>
    <div class="pl sum"><span>الإجمالي</span><span class="num">${fmt(pr.total + ship)}</span></div>`;
}
function submitManual(e) {
  e.preventDefault();
  const err = $('#mo-err');
  const c = cat(), cfg = moConfig();
  const problems = [];
  if (mo.name.trim().length < 2) problems.push('اكتب اسم العميل.');
  if (!isEgyptMobile(mo.phone)) problems.push('رقم الموبايل لازم 11 رقم ويبدأ بـ 010/011/012/015.');
  if (!mo.placements.length) problems.push('اختار مكان طباعة واحد على الأقل.');
  if (!P(cfg.productId).available || !F(cfg.fabricId).available) problems.push('القطعة أو الخامة مش متاحة.');
  const why = methodBlockReason(M(cfg.methodId), { fabricId: cfg.fabricId, colorId: cfg.colorId, qty: cfg.qty, designKind: 'manual' }, c);
  if (why) problems.push('الطباعة: ' + why);
  const left = stockOf(cfg.productId, cfg.fabricId, cfg.colorId, cfg.size);
  if (cfg.qty < c.bulkQty && cfg.qty > left) problems.push('المتاح من المقاس واللون ده ' + left + ' بس.');
  if (problems.length) { err.textContent = problems.join(' '); return; }
  const order = createOrder({ name: mo.name.trim(), phone: normalizeDigits(mo.phone).replace(/[\s-]/g, ''), gov: mo.gov, address: '', notes: 'طلب يدوي' },
    [{ config: cfg, design: { kind: 'manual' }, preview: null }], null, 'agreed', 'manual');
  save();
  mo.name = ''; mo.phone = ''; mo.qty = 1;
  toast('اتسجّل الطلب ' + order.id + ' بإجمالي ' + fmt(order.total));
  renderAdminOrders();
  refreshStorefront();
}

function submitCoupon(e) {
  e.preventDefault();
  const v = id => $('#' + id).value.trim();
  Object.assign(newCoupon, { code: normalizeCode(v('cp-code')), type: v('cp-type'), value: v('cp-value'), start: v('cp-start'), end: v('cp-end'), limit: v('cp-limit'), scope: v('cp-scope') });
  const n = newCoupon, val = Number(n.value), lim = n.limit === '' ? 0 : Number(n.limit);
  let msg = '';
  if (!/^[A-Z0-9]{3,16}$/.test(n.code)) msg = 'الكود من 3 لـ 16 حرف إنجليزي أو رقم، من غير مسافات.';
  else if (store.coupons.some(x => normalizeCode(x.code) === n.code)) msg = 'الكود ده موجود قبل كده.';
  else if (!(val > 0)) msg = 'اكتب قيمة الخصم.';
  else if (n.type === 'percent' && val > 90) msg = 'النسبة لازم تكون 90% أو أقل.';
  else if (!n.start || !n.end) msg = 'اختار تاريخ البداية والنهاية.';
  else if (n.end < n.start) msg = 'تاريخ النهاية لازم يكون بعد البداية.';
  else if (!(lim >= 0)) msg = 'عدد الاستخدام لازم رقم (0 يعني مفتوح).';
  if (msg) { $('#cp-err').textContent = msg; return; }
  store.coupons.push({ code: n.code, type: n.type, value: val, start: n.start, end: n.end, limit: Math.floor(lim), used: 0, active: true, scope: n.scope });
  Object.assign(newCoupon, { code: '', type: 'percent', value: '', start: '', end: '', limit: '', scope: 'all' });
  save();
  toast('اتضاف الكوبون ' + n.code);
  renderAdminCoupons();
  $('#cp-code').focus();
}

function onAdminChange(e) {
  const t = e.target, act = t.dataset.act;
  if (t.dataset.mo) { onManualChange(t); return; }
  if (!act) return;
  const num = () => { const n = Math.floor(Number(t.value)); return t.value !== '' && n >= 0 ? n : null; };
  const bad = () => { toast('اكتب رقم صحيح (صفر أو أكتر).', 'error'); };
  if (act === 'stockprod') { stockProduct = t.value; renderAdmin(); return; }
  if (act === 'pbase' || act === 'fadd' || act === 'mprice') {
    const n = num(); if (n === null) { bad(); renderAdmin(); return; }
    if (act === 'pbase') P(t.dataset.id).base = n;
    if (act === 'fadd') F(t.dataset.id).add = n;
    if (act === 'mprice') M(t.dataset.id).price = n;
    toast('السعر اتغيّر للتجربة بس. الحفظ الدائم في المرحلة الجاية.');
  }
  if (act === 'pav') P(t.dataset.id).available = t.checked;
  if (act === 'fav') F(t.dataset.id).available = t.checked;
  if (act === 'mav') M(t.dataset.id).available = t.checked;
  if (act === 'stock') {
    const n = num(); if (n === null) { bad(); t.value = Number(store.stock[t.dataset.key]) || 0; return; }
    store.stock[t.dataset.key] = n; t.classList.toggle('zero', n === 0);
  }
  if (act === 'ofactive') store.offers.active = t.checked;
  if (act === 'ofpct') { const n = num(); if (n === null || n < 1 || n > 90) { toast('النسبة من 1 لـ 90.', 'error'); t.value = store.offers.pct; return; } store.offers.pct = n; }
  if (act === 'ofscope') store.offers.scope = t.value;
  if (act === 'cpactive') store.coupons[Number(t.dataset.i)].active = t.checked;
  if (act === 'ostatus') { changeStatus(t.dataset.id, t.value); return; }
  save();
  refreshStorefront();
}
function changeStatus(id, status) {
  const o = store.orders.find(x => x.id === id);
  if (!o || o.status === status) return;
  if (status === 'cancelled') adjustStock(o, +1);          // cancelling returns pieces to stock
  else if (o.status === 'cancelled') adjustStock(o, -1);   // un-cancelling takes them again
  o.status = status;
  save();
  toast('الطلب ' + id + ': ' + STATUSES.find(s => s.id === status).name + (status === 'cancelled' ? '، والمخزون رجع.' : ''));
  renderAdmin();
  refreshStorefront();
}
function onManualChange(t) {
  const k = t.dataset.mo;
  if (k === 'placements') {
    const set = new Set(mo.placements); if (t.checked) set.add(t.value); else set.delete(t.value);
    mo.placements = cat().placements.map(p => p.id).filter(id => set.has(id));
  } else if (k === 'qty') mo.qty = clamp(Math.floor(Number(t.value) || 1), 1, 500);
  else mo[k] = t.value;
  if (['productId', 'fabricId', 'colorId', 'qty', 'methodId'].indexOf(k) !== -1) withFocusKept(renderManualFields);
  else renderManualPrice();
}

function bindAdmin() {
  const v = $('#view-admin');
  v.addEventListener('change', onAdminChange);
  v.addEventListener('input', e => { const t = e.target; if (t.dataset.mo === 'name' || t.dataset.mo === 'phone') mo[t.dataset.mo] = t.value; });
  v.addEventListener('submit', e => { if (e.target.id === 'mo-form') submitManual(e); if (e.target.id === 'cp-form') submitCoupon(e); });
  v.addEventListener('click', async e => {
    const del = e.target.closest('[data-cp-del]');
    if (del) {
      const i = Number(del.dataset.cpDel), cp = store.coupons[i];
      if (cp && await askConfirm('تمسح الكود ' + cp.code + '؟', 'الطلبات القديمة اللي استخدمته مش هتتأثر.', 'امسح')) {
        store.coupons.splice(i, 1);
        if (normalizeCode(store.couponCode) === normalizeCode(cp.code)) store.couponCode = '';
        save(); renderAdmin(); refreshStorefront(); toast('اتمسح الكود.');
      }
    }
  });
  $$('.admin-tabs [role=tab]').forEach(t => {
    t.addEventListener('click', () => { adminTab = t.id.replace('at-', ''); renderAdmin(); });
    t.addEventListener('keydown', e => {
      const order = ['products', 'stock', 'coupons', 'orders'];
      let i = order.indexOf(adminTab);
      if (e.key === 'ArrowLeft') i = (i + 1) % 4; else if (e.key === 'ArrowRight') i = (i + 3) % 4; else return;
      e.preventDefault(); adminTab = order[i]; renderAdmin(); $('#at-' + adminTab).focus();
    });
  });
  $('#reset-btn').addEventListener('click', async () => {
    const ok = await askConfirm('ترجّع البيانات التجريبية؟', 'كل التعديلات والطلبات والسلة على الجهاز ده هتتمسح وترجع زي الأول.', 'رجّعها');
    if (!ok) return;
    store = seedStore();
    save();
    Object.assign(dz, { productId: 'tee', fabricId: 'light', colorId: 'black', size: 'L', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1, design: { kind: 'library', id: 'equal' } });
    stockProduct = 'tee';
    renderAdmin(); refreshStorefront();
    toast('رجعت البيانات التجريبية.');
  });
}

