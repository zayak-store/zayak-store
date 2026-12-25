'use strict';
/* =====================================================================
   ADMIN: ORDERS — orders from the database, their status, and manual
   orders for customers who called or wrote on WhatsApp. Everything on an
   order was typed by a stranger: escape it before it reaches the page.
   ===================================================================== */
const emptyManual = () => ({ productId: 'hoodie', fabricId: 'sponge', colorId: 'black', size: 'M', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1, name: '', phone: '', gov: 'القاهرة' });
let mo = emptyManual();
let manualAttempt = null;     // reused if the same manual order is sent again
let sendingManual = false;
const CLOSED_STATUSES = ['cancelled', 'returned'];

function orderTotalsTiles(orders) {
  const live = orders.filter(o => CLOSED_STATUSES.indexOf(o.status) === -1);
  return `<div class="tiles"><div class="tile"><span>عدد الطلبات</span><b class="num">${live.length}</b></div>
    <div class="tile"><span>إجمالي المبيعات</span><b class="num">${fmt(live.reduce((a, o) => a + o.total, 0))}</b></div></div>`;
}
function orderList() {
  const orders = adminData.orders;
  if (!orders) {
    return adminData.failed
      ? '<p class="inline-warn">مقدرناش نجيب الطلبات. <button type="button" class="link-btn" data-admin-retry>جرّب تاني</button></p>'
      : '<p class="muted">بنحمّل الطلبات…</p>';
  }
  const older = orders.length === ORDERS_SHOWN ? '<p class="hint">ظاهر أحدث ' + ORDERS_SHOWN + ' طلب، والأرقام اللي فوق محسوبة منهم بس.</p>' : '';
  return orderTotalsTiles(orders) + `<h2>الطلبات (${orders.length}) <button type="button" class="link-btn" data-admin-retry>حدّث</button></h2>${older}` +
    (orders.length ? orders.map(orderCard).join('') : '<p class="muted">مفيش طلبات لسه.</p>');
}
function renderAdminOrders() {
  $('#ap-orders').innerHTML = `
    <h2>طلب يدوي</h2>
    <p class="hint">لعميل كلمك على واتساب أو تليفون. نفس الأسعار.</p>
    <form id="mo-form" novalidate><div id="mo-fields"></div></form>
    ${orderList()}`;
  renderManualFields();
}

function orderPreview(it) {
  const c = it.config;
  if (!P(c.productId) || !C(c.colorId)) return '';
  const side = c.placements.indexOf('chest') === -1 && c.placements.indexOf('back') !== -1 ? 'back' : 'front';
  return renderGarment({ productId: c.productId, colorId: c.colorId, side, design: it.design, placements: c.placements, printSize: c.printSize,
    scale: it.layout.scale || 1, pos: it.layout.pos, rot: it.layout.rot, fx: 0.5, fy: 0.25, effect: c.methodId });
}
function orderItemText(it) {
  const places = it.config.placements.map(id => { const x = findById(cat().placements, id); return x ? x.name : id; }).join(' + ');
  return [it.name + ' × ' + it.qty, it.print.fabric, it.color, 'مقاس ' + it.size,
    (it.print.method || '') + ' على ' + places + ' ' + (it.config.printSize || ''), designLabel(it.design),
    it.config.placements.indexOf('sleeve') !== -1 ? sleeveNote(it.layout) : ''].filter(Boolean).join(' · ');
}
function orderFileLink(it) {
  if (it.design.kind !== 'upload') return '';
  const url = adminData.files[it.design.file];
  return url ? ` — <a class="link-btn" href="${esc(url)}" target="_blank" rel="noopener">افتح ملف التصميم</a>` : ' — <span class="inline-warn">الملف مش متاح</span>';
}
function orderCard(o) {
  const st = STATUSES.find(s => s.id === o.status) || STATUSES[0];
  const phone = /^01\d{9}$/.test(o.customer.phone)
    ? `<a class="link-btn num" dir="ltr" href="https://wa.me/2${o.customer.phone}" target="_blank" rel="noopener">${o.customer.phone}</a>`
    : `<span dir="ltr">${esc(o.customer.phone)}</span>`;
  return `<article class="order-card">
    <div class="top"><span class="oid">${esc(o.number)}</span><span class="status-pill ${st.id}">${esc(st.name)}</span><span class="muted num">${esc(o.date)}</span>
      <span><label class="visually-hidden" for="os-${esc(o.uuid)}">حالة الطلب ${esc(o.number)}</label>
      <select class="input" style="min-height:44px;width:auto" id="os-${esc(o.uuid)}" data-act="ostatus" data-id="${esc(o.uuid)}">${STATUSES.map(s => `<option value="${s.id}"${s.id === o.status ? ' selected' : ''}>${s.name}</option>`).join('')}</select></span></div>
    <div>${esc(o.customer.name)} · ${phone} · ${esc(o.customer.gov)}${o.source === 'manual' ? ' · <span class="muted">طلب يدوي</span>' : ''}</div>
    <div class="muted" style="font-size:14px">${esc(o.customer.address)}${o.customer.notes ? ' — ' + esc(o.customer.notes) : ''}</div>
    <div class="items">${o.items.map(it => `<div class="pv">${orderPreview(it)}</div>`).join('')}</div>
    ${o.items.map(it => `<div style="font-size:14px">${esc(orderItemText(it))}${orderFileLink(it)}</div>`).join('')}
    <div class="pl sum" style="font-size:18px"><span>${fmt(o.total)}</span><span style="font-size:14px;font-weight:500">${esc(PAY_LABEL[o.payment] || '')}${o.deposit ? ' · العربون ' + fmt(o.deposit) : ''}${o.coupon ? ' · ' + esc(o.coupon) : ''}</span></div>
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
    <div class="field"><label for="mo-size">المقاس</label><select class="input" id="mo-size" data-mo="size">${c.sizes.map(s => opt(s, s, s === mo.size)).join('')}</select></div>
    <div class="field"><label for="mo-method">الطباعة</label><select class="input" id="mo-method" data-mo="methodId">${c.methods.map(m => { const why = methodBlockReason(m, ctx, c); return opt(m.id, m.name + (why ? ' — ' + why : ''), m.id === mo.methodId, !!why); }).join('')}</select></div>
    <div class="field"><label for="mo-psize">مقاس الطبعة</label><select class="input" id="mo-psize" data-mo="printSize">${c.printSizes.map(s => opt(s.id, s.id, s.id === mo.printSize)).join('')}</select></div>
    <div class="field"><label for="mo-qty">الكمية</label><input class="input num" id="mo-qty" type="number" min="1" max="500" value="${mo.qty}" data-mo="qty"></div>
    <fieldset class="field wide" style="border:0;padding:0;margin:0"><legend class="field-label">مكان الطباعة</legend><div class="checks">${c.placements.map(pl => `<div class="chip"><input type="checkbox" id="mo-pl-${pl.id}" value="${pl.id}" data-mo="placements"${mo.placements.indexOf(pl.id) !== -1 ? ' checked' : ''}><label for="mo-pl-${pl.id}">${esc(pl.name)}</label></div>`).join('')}</div></fieldset>
    <div class="field"><label for="mo-name">اسم العميل</label><input class="input" id="mo-name" maxlength="80" value="${esc(mo.name)}" data-mo="name"></div>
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
function manualProblems(cfg) {
  const problems = [];
  if (mo.name.trim().length < 2) problems.push('اكتب اسم العميل.');
  if (!isEgyptMobile(mo.phone)) problems.push('رقم الموبايل لازم 11 رقم ويبدأ بـ 010/011/012/015.');
  if (!mo.placements.length) problems.push('اختار مكان طباعة واحد على الأقل.');
  if (!P(cfg.productId).available || !F(cfg.fabricId).available) problems.push('القطعة أو الخامة مش متاحة.');
  const why = methodBlockReason(M(cfg.methodId), { fabricId: cfg.fabricId, colorId: cfg.colorId, qty: cfg.qty, designKind: 'manual' }, cat());
  if (why) problems.push('الطباعة: ' + why);
  return problems;
}
async function submitManual(e) {
  e.preventDefault();
  if (sendingManual) return;
  const cfg = moConfig(), problems = manualProblems(cfg);
  if (problems.length) { $('#mo-err').textContent = problems.join(' '); return; }
  const draft = {
    items: [{ config: cfg, design: { kind: 'manual' } }], payment: 'agreed', expectedTotal: null,
    customer: { name: mo.name.trim(), phone: normalizeDigits(mo.phone).replace(/[\s-]/g, ''), gov: mo.gov, address: '', notes: 'طلب يدوي' }
  };
  const signature = JSON.stringify(draft);
  if (!manualAttempt || manualAttempt.signature !== signature) manualAttempt = { signature, id: newId() };
  sendingManual = true;
  try {
    const payload = orderPayload(Object.assign({ requestId: manualAttempt.id }, draft));
    const summary = await adminRequest('/rest/v1/rpc/place_order', { method: 'POST', json: { payload } });
    mo = Object.assign({}, mo, { name: '', phone: '', qty: 1 });
    manualAttempt = null;
    toast('اتسجّل الطلب ' + orderNumber(summary.order_no) + ' بإجمالي ' + fmt(summary.total));
    await refreshAdmin();
  } catch (err) {
    if (ORDER_ERRORS[String(err.message).split(':')[0]]) $('#mo-err').textContent = orderErrorText(err);
    else adminFail(err, 'الطلب ماتسجلش. اتأكد من النت ودوس تاني.');
  } finally {
    sendingManual = false;
  }
}

async function changeStatus(id, status) {
  const o = (adminData.orders || []).find(x => x.uuid === id);
  if (!o || o.status === status) return;
  await saveAdmin(() => adminRequest('/rest/v1/rpc/set_order_status', { method: 'POST', json: { p_order: id, p_status: status } }),
    'الطلب ' + o.number + ': ' + STATUSES.find(s => s.id === status).name);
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
