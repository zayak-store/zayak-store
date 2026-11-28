'use strict';
/* =====================================================================
   CART DRAWER + CHECKOUT
   ===================================================================== */
let drawerView = 'cart';      // 'cart' | 'checkout' | 'done'
let lastOrder = null;
let drawerOpener = null;
let couponMsg = '';
const PAY_LABEL = { cod: 'كاش عند الاستلام', deposit: 'عربون 50% والباقي عند الاستلام', agreed: 'متفق عليه مع العميل' };
const STATUSES = [
  { id: 'new', name: 'جديد' }, { id: 'printing', name: 'بيتطبع' }, { id: 'shipped', name: 'اتشحن' },
  { id: 'delivered', name: 'اتسلّم' }, { id: 'cancelled', name: 'ملغي' }
];

function lineSummary(cfg) {
  const p = P(cfg.productId), f = F(cfg.fabricId), c = C(cfg.colorId), m = M(cfg.methodId);
  const pls = (cfg.placements || []).map(id => { const x = findById(cat().placements, id); return x ? x.name : id; }).join(' + ');
  return [(f ? f.name : ''), (c ? c.name : ''), 'مقاس ' + cfg.size, (m ? m.name : '') + ' على ' + pls + ' ' + cfg.printSize].join(' · ') + (p ? '' : '');
}
function lineProblem(item) {
  const c = item.config, p = P(c.productId), f = F(c.fabricId), m = M(c.methodId);
  if (!p || !p.available) return 'القطعة دي بقت مش متاحة. شيلها من السلة.';
  if (!f || !f.available) return 'الخامة دي بقت مش متاحة. شيلها واختار خامة تانية.';
  if (stockOf(c.productId, c.fabricId, c.colorId, c.size) <= 0) return 'المقاس واللون ده خلص. شيلها واختار مقاس تاني.';
  const why = m ? methodBlockReason(m, { fabricId: c.fabricId, colorId: c.colorId, qty: c.qty, designKind: item.design ? item.design.kind : 'none' }, cat()) : 'طريقة الطباعة مش موجودة.';
  return why ? 'الطباعة: ' + why : '';
}
function cartLines() {
  return store.cart.map(item => {
    const pr = computePrice(item.config, cat(), store.offers);
    return { item, pr, productId: item.config.productId, total: pr ? pr.total : 0, problem: pr ? lineProblem(item) : 'المنتج ده مش موجود.' };
  });
}
/* Aggregate stock check: pieces from stock (below bulk threshold) per variant must fit what's left. */
function stockShortages(items) {
  const need = {};
  items.forEach(it => {
    const c = it.config;
    if (c.qty >= cat().bulkQty) return;
    const k = variantKey(c.productId, c.fabricId, c.colorId, c.size);
    need[k] = (need[k] || 0) + c.qty;
  });
  return Object.keys(need).filter(k => need[k] > (Number(store.stock[k]) || 0)).map(k => {
    const [p, f, c, s] = k.split('|');
    return (P(p) ? P(p).name : p) + ' ' + (C(c) ? C(c).name : c) + ' مقاس ' + s + ': المتاح ' + (Number(store.stock[k]) || 0) + ' والمطلوب ' + need[k];
  });
}
/* Coupons live in the database. Each code is asked for once per drawer visit. */
let knownCoupons = {};          // code -> coupon, or null when the database has no such code
let unreachableCoupons = {};    // code -> true after a failed request (no automatic retry)
const couponRequests = {};      // code -> request in flight
function loadCoupon(code) {
  if (!couponRequests[code]) {
    couponRequests[code] = rpc('coupon_info', { p_code: code })
      .then(data => {
        knownCoupons = Object.assign({}, knownCoupons, { [code]: readCoupon(data) });
        unreachableCoupons = Object.assign({}, unreachableCoupons, { [code]: false });
      })
      .catch(e => { console.warn('coupon check failed', e); unreachableCoupons = Object.assign({}, unreachableCoupons, { [code]: true }); })
      .finally(() => { delete couponRequests[code]; redrawCoupon(); });
  }
  return couponRequests[code];
}
function redrawCoupon() {
  if (!drawerIsOpen()) return;
  if (drawerView === 'cart') withFocusKept(renderDrawer);
  if (drawerView === 'checkout') renderCheckoutTotals();
}
const forgetCoupons = () => { knownCoupons = {}; unreachableCoupons = {}; };
function currentCoupon(lines) {
  const code = normalizeCode(store.couponCode);
  if (!code) return null;
  if (code in knownCoupons) {
    const c = knownCoupons[code];
    return validateCoupon(code, c ? [c] : [], lines.map(l => ({ productId: l.productId, total: l.total })), todayISO(), cat());
  }
  if (unreachableCoupons[code]) return { ok: false, error: 'مقدرناش نتأكد من الكود. اتأكد من النت ودوس "طبّق".' };
  loadCoupon(code);
  return { ok: false, pending: true, error: 'بنتأكد من الكود…' };
}
async function applyCoupon(input) {
  const code = normalizeCode(input);
  if (!code) { store.couponCode = ''; couponMsg = 'اكتب كود الخصم الأول.'; renderDrawer(); $('#coupon-input').focus(); return; }
  delete knownCoupons[code]; delete unreachableCoupons[code];
  await loadCoupon(code);
  store.couponCode = code;
  const r = currentCoupon(cartLines());
  if (r.ok) { couponMsg = ''; toast('الكود اتطبق: −' + fmt(r.discount)); }
  else { store.couponCode = ''; couponMsg = r.error; }
  save();
  if (drawerView !== 'cart') return;
  renderDrawer();
  $('#coupon-input').focus();
}
function updateBadge(bump) {
  const n = store.cart.reduce((a, i) => a + i.config.qty, 0);
  const b = $('#cart-count');
  b.textContent = n; b.hidden = n === 0;
  $('#cart-btn').setAttribute('aria-label', 'السلة، ' + n + (n === 1 ? ' قطعة' : ' قطع'));
  if (bump && !reduceMotion) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
}

function openDrawer() {
  drawerOpener = document.activeElement;
  if (drawerView === 'done') drawerView = 'cart';
  forgetCoupons();
  renderDrawer();
  const bd = $('#backdrop'), d = $('#drawer');
  bd.hidden = false;
  d.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => { bd.classList.add('open'); d.classList.add('open'); });
  setTimeout(() => $('#drawer-close').focus(), 30);
}
function closeDrawer() {
  const bd = $('#backdrop'), d = $('#drawer');
  if (!d.classList.contains('open')) return;
  d.classList.remove('open'); bd.classList.remove('open');
  d.setAttribute('aria-hidden', 'true');
  setTimeout(() => { if (!d.classList.contains('open')) bd.hidden = true; }, reduceMotion ? 0 : 320);
  if (drawerView === 'done') drawerView = 'cart';
  if (drawerOpener && drawerOpener.focus) drawerOpener.focus();
}
const drawerIsOpen = () => $('#drawer').classList.contains('open');

function renderDrawer() {
  const body = $('#drawer-body'), foot = $('#drawer-foot');
  const title = $('#drawer-title');
  if (drawerView === 'done' && lastOrder) { title.textContent = 'تم الطلب'; renderDone(body, foot); return; }
  if (drawerView === 'checkout' && store.cart.length) { title.textContent = 'بيانات التوصيل'; renderCheckout(body, foot); return; }
  drawerView = 'cart';
  title.textContent = 'السلة';
  const lines = cartLines();
  if (!lines.length) {
    body.innerHTML = `<div class="empty"><svg width="56" height="56" viewBox="0 0 120 120" aria-hidden="true"><use href="#logo-mark"/></svg><p>السلة فاضية لسه.</p><a class="btn btn-volt" href="#design" data-close-drawer>صمّم قطعتك</a></div>`;
    foot.innerHTML = '';
    return;
  }
  const cp = currentCoupon(lines);
  const totals = computeCartTotals(lines, cp, 0);
  body.innerHTML = lines.map(l => {
    const it = l.item, p = P(it.config.productId);
    return `<div class="cart-item">
      <div class="pv">${it.preview || ''}</div>
      <div>
        <h3>${esc(p ? p.name : '')}</h3>
        <div class="meta">${esc(lineSummary(it.config))}</div>
        <div class="meta">${esc(designLabel(it.design))}</div>
        ${l.problem ? `<p class="inline-warn">${esc(l.problem)}</p>` : ''}
        <div class="row">
          <div class="stepper" role="group" aria-label="الكمية">
            <button type="button" data-cq="+" data-id="${it.id}" aria-label="زوّد قطعة">+</button>
            <input class="num" type="number" min="1" max="500" id="cq-${it.id}" data-cq-input="${it.id}" value="${it.config.qty}" aria-label="عدد القطع">
            <button type="button" data-cq="-" data-id="${it.id}" aria-label="قلّل قطعة">−</button>
          </div>
          <b class="price num">${fmt(l.total)}</b>
        </div>
        ${l.pr && l.pr.tierPct ? `<div class="meta">خصم كمية ${l.pr.tierPct}% متطبق</div>` : ''}
        <button class="link-btn" type="button" data-remove="${it.id}" aria-label="شيل ${esc(p ? p.name : '')} من السلة">شيل</button>
      </div></div>`;
  }).join('') + `
    <form class="coupon-row" id="coupon-form" novalidate>
      <label class="visually-hidden" for="coupon-input">كود الخصم</label>
      <input class="input" id="coupon-input" placeholder="كود الخصم" autocomplete="off" value="${esc(store.couponCode || '')}" aria-describedby="coupon-msg">
      <button class="btn btn-plain" type="submit">طبّق</button>
    </form>
    <p id="coupon-msg" class="${cp && !cp.ok ? 'err' : 'hint'}" aria-live="polite">${cp ? (cp.ok ? 'الكود ' + esc(cp.coupon.code) + ' متطبق: −' + fmt(cp.discount) + ' <button type="button" class="link-btn" id="coupon-remove">شيل الكود</button>' : esc(cp.error)) : esc(couponMsg)}</p>
    <div class="totals">
      <div class="pl"><span>المجموع</span><span class="num">${fmt(totals.subtotal)}</span></div>
      ${totals.discount ? `<div class="pl minus"><span>كوبون</span><span class="num">−${fmt(totals.discount)}</span></div>` : ''}
      <div class="pl"><span>الشحن</span><span>حسب المحافظة (${fmt(cat().zones.metro)} – ${fmt(cat().zones.frontier)})</span></div>
    </div>`;
  const blocked = lines.some(l => l.problem);
  foot.innerHTML = `<div class="pl sum"><span>الإجمالي من غير شحن</span><span class="num" id="cart-total"></span></div>
    ${blocked ? '<p class="inline-warn">فيه قطعة محتاجة تعديل قبل ما تكمّل.</p>' : ''}
    <button class="btn btn-volt btn-block" type="button" id="to-checkout"${blocked ? ' disabled' : ''}>كمّل الطلب</button>`;
  countTo($('#cart-total'), totals.total - totals.shipping);
}

function renderCheckout(body, foot) {
  const deposit = needsDeposit(store.cart);
  const prev = checkoutDraft;
  body.innerHTML = `
    <button type="button" class="link-btn" id="back-to-cart">→ ارجع للسلة</button>
    <form id="co-form" class="form-grid" novalidate style="margin-top:8px">
      <div class="field"><label for="co-name">الاسم</label><input class="input" id="co-name" autocomplete="name" value="${esc(prev.name)}" aria-describedby="co-name-err"><span class="err" id="co-name-err"></span></div>
      <div class="field"><label for="co-phone">رقم الموبايل</label><input class="input num" id="co-phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" style="text-align:right" placeholder="01xxxxxxxxx" value="${esc(prev.phone)}" aria-describedby="co-phone-err"><span class="err" id="co-phone-err"></span></div>
      <div class="field"><label for="co-gov">المحافظة</label><select class="input" id="co-gov" aria-describedby="co-gov-err"><option value="">اختار المحافظة</option>${GOVERNORATES.map(g => `<option${prev.gov === g[0] ? ' selected' : ''}>${g[0]}</option>`).join('')}</select><span class="err" id="co-gov-err"></span></div>
      <div class="field"><label for="co-address">العنوان بالتفصيل</label><textarea class="input" id="co-address" autocomplete="street-address" placeholder="المنطقة، الشارع، رقم العمارة والدور" aria-describedby="co-address-err">${esc(prev.address)}</textarea><span class="err" id="co-address-err"></span></div>
      <div class="field"><label for="co-notes">ملاحظات (اختياري)</label><input class="input" id="co-notes" value="${esc(prev.notes)}"></div>
      <fieldset class="pay-opt"><legend>طريقة الدفع</legend>
        <div class="method"><input type="radio" name="co-pay" id="co-pay-cod" value="cod"${deposit ? ' disabled' : ' checked'}><label for="co-pay-cod"><b>كاش عند الاستلام</b><span class="d">بتدفع للمندوب لما القطعة توصلك.</span>${deposit ? '<span class="why">مش متاح لأن في السلة تصميم خاص بيك.</span>' : ''}</label></div>
        <div class="method"><input type="radio" name="co-pay" id="co-pay-deposit" value="deposit"${deposit ? ' checked' : ''}><label for="co-pay-deposit"><b>عربون 50% إنستاباي أو محفظة</b><span class="d">والباقي عند الاستلام. هنبعتلك بيانات التحويل على واتساب.</span></label></div>
        ${deposit ? '<p class="hint">التصميم المرفوع أو المكتوب أو المتولّد بيتطبع مخصوص ليك ومينفعش يترجع، عشان كده بنطلب عربون قبل الطباعة.</p>' : ''}
      </fieldset>
      <div id="co-totals"></div>
      <p class="notice">نسخة تجريبية: الأسعار والمخزون أرقام تجريبية، والطلبات بتتحفظ على جهازك بس.</p>
      <p class="err" id="co-form-err" role="alert"></p>
    </form>`;
  foot.innerHTML = `<button class="btn btn-volt btn-block" type="submit" form="co-form" id="co-submit">أكّد الطلب</button>`;
  renderCheckoutTotals();
}
const checkoutDraft = { name: '', phone: '', gov: '', address: '', notes: '' };
function renderCheckoutTotals() {
  const host = $('#co-totals'); if (!host) return;
  const lines = cartLines();
  const cp = currentCoupon(lines);
  const gov = $('#co-gov').value;
  const t = computeCartTotals(lines, cp, gov ? shippingFor(gov, cat()) : 0);
  const deposit = needsDeposit(store.cart);
  host.innerHTML = `<div class="price-panel">
    <div class="pl"><span>المجموع (${store.cart.reduce((a, i) => a + i.config.qty, 0)} قطعة)</span><span class="num">${fmt(t.subtotal)}</span></div>
    ${t.discount ? `<div class="pl minus"><span>كوبون ${esc(cp.coupon.code)}</span><span class="num">−${fmt(t.discount)}</span></div>` : ''}
    <div class="pl"><span>الشحن${gov ? ' لـ' + esc(gov) : ''}</span><span class="num">${gov ? fmt(t.shipping) : 'اختار المحافظة'}</span></div>
    <div class="pl sum"><span>الإجمالي</span><span class="num">${fmt(t.total)}</span></div>
    ${deposit ? `<div class="pl"><span>العربون دلوقتي</span><span class="num">${fmt(Math.ceil(t.total / 2))}</span></div>` : ''}
  </div>`;
}

/* Shared by checkout and admin manual orders: id, stock decrement, coupon usage, persist. */
function createOrder(customer, items, couponResult, payment, source) {
  const lines = items.map(it => { const pr = computePrice(it.config, cat(), store.offers); return Object.assign({}, it, { total: pr.total, unit: pr.unit }); });
  const shipping = shippingFor(customer.gov, cat());
  const t = computeCartTotals(lines, couponResult, shipping);
  const order = {
    id: 'ZK-' + store.nextOrderNo, date: todayISO(), customer, items: lines,
    coupon: couponResult && couponResult.ok ? couponResult.coupon.code : null, payment, status: 'new',
    subtotal: t.subtotal, discount: t.discount, shipping: t.shipping, total: t.total, source
  };
  store.nextOrderNo += 1;
  adjustStock(order, -1);
  store.orders.push(order);
  return order;
}
/* dir -1 takes pieces out of stock, +1 returns them (cancellation). Never below zero. */
function adjustStock(order, dir) {
  order.items.forEach(it => {
    const c = it.config, k = variantKey(c.productId, c.fabricId, c.colorId, c.size);
    store.stock[k] = Math.max(0, (Number(store.stock[k]) || 0) + dir * c.qty);
  });
}

function submitCheckout(e) {
  e.preventDefault();
  const v = id => $('#' + id).value.trim();
  const data = { name: v('co-name'), phone: normalizeDigits(v('co-phone')).replace(/[\s-]/g, ''), gov: v('co-gov'), address: v('co-address'), notes: v('co-notes') };
  Object.assign(checkoutDraft, data);
  const errs = {};
  if (data.name.length < 2) errs['co-name'] = 'اكتب اسمك عشان المندوب يعرف يسأل عليك.';
  if (!isEgyptMobile(data.phone)) errs['co-phone'] = 'الرقم لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.';
  if (!data.gov) errs['co-gov'] = 'اختار المحافظة عشان نحسب الشحن.';
  if (data.address.length < 8) errs['co-address'] = 'اكتب العنوان بالتفصيل: المنطقة والشارع ورقم العمارة.';
  ['co-name', 'co-phone', 'co-gov', 'co-address'].forEach(id => {
    $('#' + id + '-err').textContent = errs[id] || '';
    $('#' + id).setAttribute('aria-invalid', errs[id] ? 'true' : 'false');
  });
  const formErr = $('#co-form-err');
  formErr.textContent = '';
  const firstBad = Object.keys(errs)[0];
  if (firstBad) { $('#' + firstBad).focus(); return; }
  const lines = cartLines();
  const problem = lines.find(l => l.problem);
  if (problem) { formErr.textContent = 'فيه قطعة في السلة محتاجة تعديل: ' + problem.problem; return; }
  const short = stockShortages(store.cart);
  if (short.length) { formErr.textContent = 'الكمية أكتر من المتاح. ' + short.join('، ') + '. ارجع للسلة وقلّل الكمية.'; return; }
  const deposit = needsDeposit(store.cart);
  const payEl = document.querySelector('input[name="co-pay"]:checked');
  const payment = deposit ? 'deposit' : (payEl ? payEl.value : 'cod');
  let cp = currentCoupon(lines);
  if (cp && !cp.ok) { formErr.textContent = 'كود الخصم مش شغال: ' + cp.error + ' ارجع للسلة وشيله.'; return; }
  const items = store.cart.map(i => ({ config: i.config, design: i.design, preview: i.preview }));
  const order = createOrder(data, items, cp, payment, 'store');
  store.cart = []; store.couponCode = ''; couponMsg = '';
  Object.keys(checkoutDraft).forEach(k => { checkoutDraft[k] = ''; });
  save();
  lastOrder = order; drawerView = 'done';
  updateBadge(false);
  renderDrawer();
  refreshStorefront();
  $('#drawer-close').focus();
}

function renderDone(body, foot) {
  const o = lastOrder;
  body.innerHTML = `<div class="receipt">
    <p class="muted-l">رقم الطلب</p>
    <p class="oid">${esc(o.id)}</p>
    <h3 style="margin-top:6px">شكراً يا ${esc(o.customer.name)}، طلبك وصل.</h3>
    <p class="muted-l" style="margin-top:6px">هنكلمك على ${esc(o.customer.phone)} نأكد التفاصيل${o.payment === 'deposit' ? ' ونبعتلك بيانات تحويل العربون' : ''}.</p>
    <div style="margin-top:14px">
      ${o.items.map(it => `<div class="pl"><span>${esc(P(it.config.productId) ? P(it.config.productId).name : '')} × ${it.config.qty}</span><span class="num">${fmt(it.total)}</span></div>`).join('')}
      ${o.discount ? `<div class="pl minus"><span>كوبون ${esc(o.coupon)}</span><span class="num">−${fmt(o.discount)}</span></div>` : ''}
      <div class="pl"><span>الشحن لـ${esc(o.customer.gov)}</span><span class="num">${fmt(o.shipping)}</span></div>
      <div class="pl sum"><span>الإجمالي</span><span class="num">${fmt(o.total)}</span></div>
      ${o.payment === 'deposit' ? `<div class="pl"><span>العربون</span><span class="num">${fmt(Math.ceil(o.total / 2))}</span></div>` : ''}
      <div class="pl"><span>الدفع</span><span>${esc(PAY_LABEL[o.payment])}</span></div>
    </div>
  </div>
  <p class="notice" style="margin-top:14px">نسخة تجريبية: الأسعار والمخزون أرقام تجريبية، والطلبات بتتحفظ على جهازك بس.</p>`;
  foot.innerHTML = `<button class="btn btn-volt btn-block" type="button" data-close-drawer>تمام</button>`;
}

function setCartQty(id, n) {
  const it = store.cart.find(i => i.id === id);
  if (!it) return;
  it.config.qty = clamp(Math.floor(Number(n) || 1), 1, 500);
  save(); updateBadge(false);
  withFocusKept(renderDrawer);
}

function bindDrawer() {
  $('#cart-btn').addEventListener('click', openDrawer);
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#backdrop').addEventListener('click', closeDrawer);
  const d = $('#drawer');
  d.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeDrawer(); } else trapTab(d, e); });
  d.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-close-drawer]')) { closeDrawer(); return; }
    const cq = t.closest('[data-cq]');
    if (cq) { const it = store.cart.find(i => i.id === cq.dataset.id); if (it) setCartQty(it.id, it.config.qty + (cq.dataset.cq === '+' ? 1 : -1)); return; }
    const rm = t.closest('[data-remove]');
    if (rm) {
      store.cart = store.cart.filter(i => i.id !== rm.dataset.remove);
      save(); updateBadge(false); renderDrawer();
      toast('اتشالت من السلة.');
      const next = $('#drawer-body [data-remove]') || $('#drawer-close'); next.focus();
      return;
    }
    if (t.closest('#coupon-remove')) { store.couponCode = ''; couponMsg = ''; save(); renderDrawer(); $('#coupon-input').focus(); return; }
    if (t.closest('#to-checkout')) { drawerView = 'checkout'; renderDrawer(); $('#co-name').focus(); return; }
    if (t.closest('#back-to-cart')) { drawerView = 'cart'; renderDrawer(); $('#drawer-close').focus(); }
  });
  d.addEventListener('change', e => {
    if (e.target.dataset.cqInput) setCartQty(e.target.dataset.cqInput, e.target.value);
    if (e.target.id === 'co-gov') renderCheckoutTotals();
  });
  d.addEventListener('submit', e => {
    if (e.target.id === 'coupon-form') {
      e.preventDefault();
      applyCoupon($('#coupon-input').value);
    }
    if (e.target.id === 'co-form') submitCheckout(e);
  });
}

/* Called after admin edits / orders so every storefront surface reflects the new data. */
function refreshStorefront() {
  renderCats();
  renderFx(false);
  renderReady();
  renderB2B();
  if (currentView === 'design') renderDesign();
  if (drawerIsOpen() && drawerView === 'cart') withFocusKept(renderDrawer);
  updateBadge(false);
}

