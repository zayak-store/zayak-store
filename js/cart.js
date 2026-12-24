'use strict';
/* =====================================================================
   CART DRAWER + CHECKOUT
   ===================================================================== */
let drawerView = 'cart';      // 'cart' | 'checkout' | 'done'
let lastOrder = null;
let drawerOpener = null;
let couponMsg = '';
let sendingOrder = false;
const CONFIRM_NOTICE = 'هنأكد معاك الطلب والتفاصيل على واتساب قبل ما نطبع.';

/* A library design in its usual spot shows on the photographed hoodie; anything moved or custom keeps its own drawing. */
function cartPicture(item) {
  const { config, design, layout } = item, pos = (layout && layout.pos) || {};
  const plain = (config.placements || []).join() === 'chest' && config.printSize === 'A4'
    && !pos.front && (!layout || (layout.scale === 1 && !layout.rot));
  const photo = plain && design && design.kind === 'library' && libById(design.id)
    && READY_PIECES.indexOf(config.productId) !== -1 && PHOTO_COLORS.indexOf(config.colorId) !== -1;
  return photo ? photoHoodie(config.colorId, design.id) : (item.preview || '');
}

function lineSummary(cfg) {
  const p = P(cfg.productId), f = F(cfg.fabricId), c = C(cfg.colorId), m = M(cfg.methodId);
  const pls = (cfg.placements || []).map(id => { const x = findById(cat().placements, id); return x ? x.name : id; }).join(' + ');
  return [(f ? f.name : ''), (c ? c.name : ''), 'مقاس ' + cfg.size, (m ? m.name : '') + ' على ' + pls + ' ' + cfg.printSize].join(' · ') + (p ? '' : '');
}
function lineProblem(item) {
  const c = item.config, p = P(c.productId), f = F(c.fabricId), m = M(c.methodId);
  if (!p || !p.available) return 'القطعة دي بقت مش متاحة. شيلها من السلة.';
  if (!f || !f.available) return 'الخامة دي بقت مش متاحة. شيلها واختار خامة تانية.';
  if (item.design && item.design.kind === 'upload' && !item.design.file) return 'الصورة دي محتاجة تترفع. شيل القطعة وضيفها من المصمم تاني.';
  if (item.design && item.design.kind === 'ai') return 'التصميم بالـ AI لسه مش متاح للطلب. شيل القطعة واختار تصميم تاني.';
  const why = m ? methodBlockReason(m, { fabricId: c.fabricId, colorId: c.colorId, qty: c.qty, designKind: item.design ? item.design.kind : 'none' }, cat()) : 'طريقة الطباعة مش موجودة.';
  return why ? 'الطباعة: ' + why : '';
}
function cartLines() {
  return store.cart.map(item => {
    const pr = computePrice(item.config, cat(), store.offers);
    return { item, pr, productId: item.config.productId, total: pr ? pr.total : 0, problem: pr ? lineProblem(item) : 'المنتج ده مش موجود.' };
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
  const label = 'السلة، ' + n + (n === 1 ? ' قطعة' : ' قطع');
  $$('#cart-count, #tab-count').forEach(b => {
    b.textContent = n; b.hidden = n === 0;
    if (bump && !reduceMotion) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
  });
  $$('#cart-btn, [data-open-cart]').forEach(b => b.setAttribute('aria-label', label));
}

function openDrawer() {
  drawerOpener = document.activeElement;
  if (drawerView === 'done') drawerView = 'cart';
  forgetCoupons();
  renderDrawer();
  showDrawer();
}
function showDrawer() {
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
      <div class="pv">${cartPicture(it)}</div>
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
  const account = currentCustomer();
  if (account && !prev.name) prev.name = account.name;
  body.innerHTML = `
    <button type="button" class="link-btn" id="back-to-cart">→ ارجع للسلة</button>
    <form id="co-form" class="form-grid" novalidate style="margin-top:8px">
      <div class="field"><label for="co-name">الاسم</label><input class="input" id="co-name" autocomplete="name" maxlength="80" value="${esc(prev.name)}" aria-describedby="co-name-err"><span class="err" id="co-name-err"></span></div>
      <div class="field"><label for="co-phone">رقم الموبايل</label><input class="input num" id="co-phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" style="text-align:right" placeholder="01xxxxxxxxx" value="${esc(prev.phone)}" aria-describedby="co-phone-err"><span class="err" id="co-phone-err"></span></div>
      <div class="field"><label for="co-gov">المحافظة</label><select class="input" id="co-gov" aria-describedby="co-gov-err"><option value="">اختار المحافظة</option>${GOVERNORATES.map(g => `<option${prev.gov === g[0] ? ' selected' : ''}>${g[0]}</option>`).join('')}</select><span class="err" id="co-gov-err"></span></div>
      <div class="field"><label for="co-address">العنوان بالتفصيل</label><textarea class="input" id="co-address" autocomplete="street-address" maxlength="300" placeholder="المنطقة، الشارع، رقم العمارة والدور" aria-describedby="co-address-err">${esc(prev.address)}</textarea><span class="err" id="co-address-err"></span></div>
      <div class="field"><label for="co-notes">ملاحظات (اختياري)</label><input class="input" id="co-notes" maxlength="500" value="${esc(prev.notes)}"></div>
      <fieldset class="pay-opt"><legend>طريقة الدفع</legend>
        <div class="method"><input type="radio" name="co-pay" id="co-pay-cod" value="cod"${deposit ? ' disabled' : ' checked'}><label for="co-pay-cod"><b>كاش عند الاستلام</b><span class="d">بتدفع للمندوب لما القطعة توصلك.</span>${deposit ? '<span class="why">مش متاح لأن في السلة تصميم خاص بيك.</span>' : ''}</label></div>
        <div class="method"><input type="radio" name="co-pay" id="co-pay-deposit" value="deposit"${deposit ? ' checked' : ''}><label for="co-pay-deposit"><b>عربون إنستاباي أو محفظة</b><span class="d">العربون هو مصاريف الشحن، ولو في طباعة بتصميمك بيتضاف تمن الطباعة. والباقي عند الاستلام. هنبعتلك بيانات التحويل على واتساب.</span></label></div>
        ${deposit ? '<p class="hint">التصميم المرفوع أو المكتوب بيتطبع مخصوص ليك ومينفعش يترجع، عشان كده بنطلب عربون قبل الطباعة.</p>' : ''}
      </fieldset>
      <div id="co-totals"></div>
      <p class="notice">${CONFIRM_NOTICE}</p>
      <p class="agree">بتأكيد الطلب انت موافق على <a href="#returns" data-close-drawer>الاستبدال والاسترجاع</a> و<a href="#privacy" data-close-drawer>الخصوصية</a>، وإن أي صورة رفعتها ملكك أو معاك حق تطبعها.</p>
      <p class="motto checkout-motto" lang="en" dir="ltr" data-no-i18n>Your outfit reflects you.</p>
      <p class="err" id="co-form-err" role="alert"></p>
    </form>`;
  foot.innerHTML = `<button class="btn btn-volt btn-block" type="submit" form="co-form" id="co-submit">أكّد الطلب</button>`;
  showSending();
  renderCheckoutTotals();
}
const checkoutDraft = { name: '', phone: '', gov: '', address: '', notes: '' };
function renderCheckoutTotals() {
  const host = $('#co-totals'); if (!host) return;
  const lines = cartLines();
  const cp = currentCoupon(lines);
  const gov = $('#co-gov').value;
  const t = computeCartTotals(lines, cp, gov ? shippingFor(gov, cat()) : 0);
  const payEl = document.querySelector('input[name="co-pay"]:checked');
  const deposit = needsDeposit(store.cart) || (payEl && payEl.value === 'deposit');
  const printDue = ownArtPrintDue(lines);
  host.innerHTML = `<div class="price-panel">
    <div class="pl"><span>المجموع (${store.cart.reduce((a, i) => a + i.config.qty, 0)} قطعة)</span><span class="num">${fmt(t.subtotal)}</span></div>
    ${t.discount ? `<div class="pl minus"><span>كوبون ${esc(cp.coupon.code)}</span><span class="num">−${fmt(t.discount)}</span></div>` : ''}
    <div class="pl"><span>الشحن${gov ? ' لـ' + esc(gov) : ''}</span><span class="num">${gov ? fmt(t.shipping) : 'اختار المحافظة'}</span></div>
    <div class="pl sum"><span>الإجمالي</span><span class="num">${fmt(t.total)}</span></div>
    ${deposit ? `<div class="pl"><span>${printDue ? 'العربون دلوقتي (الشحن + تمن الطباعة)' : 'العربون دلوقتي (مصاريف الشحن)'}</span><span class="num">${gov ? fmt(depositFor(t.shipping, cat(), printDue, t.total)) : 'اختار المحافظة'}</span></div>` : ''}
  </div>`;
}

/* ---------- sending the order: the database prices it again and answers with the real totals ---------- */
function showSending() {
  const b = $('#co-submit');
  if (!b) return;
  b.disabled = sendingOrder;
  b.textContent = sendingOrder ? 'بنبعت الطلب…' : 'أكّد الطلب';
}
/* One id per distinct order: sending the same cart again after a dropped connection cannot create it twice. */
function requestIdFor(draft) {
  const signature = JSON.stringify(draft);
  if (!store.attempt || store.attempt.signature !== signature) { store.attempt = { signature, id: newId() }; save(); }
  return store.attempt.id;
}
function checkoutProblems(data) {
  const errs = {};
  if (data.name.length < 2) errs['co-name'] = 'اكتب اسمك عشان المندوب يعرف يسأل عليك.';
  if (!isEgyptMobile(data.phone)) errs['co-phone'] = 'الرقم لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.';
  if (!data.gov) errs['co-gov'] = 'اختار المحافظة عشان نحسب الشحن.';
  if (data.address.length < 8) errs['co-address'] = 'اكتب العنوان بالتفصيل: المنطقة والشارع ورقم العمارة.';
  return errs;
}
function submitCheckout(e) {
  e.preventDefault();
  if (sendingOrder) return;
  const v = id => $('#' + id).value.trim();
  const data = { name: v('co-name'), phone: normalizeDigits(v('co-phone')).replace(/[\s-]/g, ''), gov: v('co-gov'), address: v('co-address'), notes: v('co-notes') };
  Object.assign(checkoutDraft, data);
  const errs = checkoutProblems(data);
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
  const cp = currentCoupon(lines);
  if (cp && !cp.ok) {
    formErr.textContent = cp.pending ? 'لسه بنتأكد من كود الخصم. استنى ثانية ودوس تأكيد.' : 'كود الخصم مش شغال: ' + cp.error + ' ارجع للسلة وشيله.';
    return;
  }
  const payEl = document.querySelector('input[name="co-pay"]:checked');
  const draft = {
    items: store.cart.map(i => ({ config: i.config, design: i.design, layout: i.layout })),
    customer: data, coupon: cp ? cp.coupon.code : '',
    payment: needsDeposit(store.cart) ? 'deposit' : (payEl ? payEl.value : 'cod'),
    expectedTotal: computeCartTotals(lines, cp, shippingFor(data.gov, cat())).total
  };
  sendOrder(draft, store.cart.map(i => i.id));
}
/* The names and prices the customer just agreed to, for the receipt and the WhatsApp message. */
function receiptLines(items) {
  return items.map(i => {
    const p = P(i.config.productId), c = C(i.config.colorId), pr = computePrice(i.config, cat(), store.offers);
    return { name: p ? p.name : '', detail: (c ? c.name : '') + '، مقاس ' + i.config.size, qty: i.config.qty, total: pr.total };
  });
}
async function sendOrder(draft, sentIds) {
  sendingOrder = true; showSending();
  const lines = receiptLines(draft.items);
  let summary;
  try {
    // a signed-in customer's order is saved to their account; a guest (or a sign-in problem) orders anyway
    const token = await customerToken().catch(() => null);
    summary = await rpc('place_order', { payload: orderPayload(Object.assign({ requestId: requestIdFor(draft) }, draft)) }, token ? { token } : {});
  } catch (e) {
    console.warn('order was not accepted', e);
    sendingOrder = false; showSending();
    await refreshAfterRefusal(e);
    const out = $('#co-form-err');
    if (out && drawerIsOpen()) { out.textContent = orderErrorText(e); if (!orderRefusal(e)) offerWhatsApp(out, lines); } else toast(orderErrorText(e), 'error');
    return;
  }
  sendingOrder = false;
  orderAccepted({ summary, customer: draft.customer, lines }, sentIds);
}
/* The shop could not be reached at all: the customer can still send the same order as a message. */
function offerWhatsApp(out, lines) {
  const list = lines.map(l => inPageLanguage(l.name) + ' × ' + l.qty + ' (' + inPageLanguage(l.detail) + ')');
  const href = whatsappLink('أهلاً زيّك، الموقع مابعتش طلبي. عايز أطلب:\n' + list.join('\n'));
  if (href) out.insertAdjacentHTML('beforeend', ` <a class="link-btn" href="${esc(href)}" target="_blank" rel="noopener">ابعت الطلب على واتساب</a>`);
}
function orderAccepted(order, sentIds) {
  lastOrder = order;
  // anything added while the order was on its way stays in the cart
  store.cart = store.cart.filter(i => sentIds.indexOf(i.id) === -1);
  store.couponCode = ''; couponMsg = ''; store.attempt = null;
  Object.keys(checkoutDraft).forEach(k => { checkoutDraft[k] = ''; });
  save();
  drawerView = 'done';
  updateBadge(false);
  renderDrawer();
  if (drawerIsOpen()) $('#drawer-close').focus(); else showDrawer();
}
/* The database disagreed with the page: fetch what changed so the totals shown are current. */
async function refreshAfterRefusal(e) {
  const code = String(e.message || '').split(':')[0];
  if (['price_changed', 'unavailable', 'method_rule', 'bad_coupon'].indexOf(code) === -1) return;
  forgetCoupons();
  await syncCatalog();
  if (drawerIsOpen() && drawerView === 'checkout') renderCheckoutTotals();
}

function renderDone(body, foot) {
  const o = lastOrder, s = o.summary;
  const message = whatsappOrderText({ orderNo: s.order_no, name: o.customer.name, total: s.total, deposit: s.deposit_due,
    lines: o.lines.map(l => inPageLanguage(l.name) + ' × ' + l.qty + ' (' + inPageLanguage(l.detail) + ')') });
  const whatsapp = String(CONTACT.whatsapp || '').replace(/\D/g, '');
  body.innerHTML = `<div class="receipt">
    <p class="muted-l">رقم الطلب</p>
    <p class="oid">${esc(orderNumber(s.order_no))}</p>
    <h3 style="margin-top:6px">شكراً يا ${esc(o.customer.name)}، طلبك وصل.</h3>
    <p class="muted-l" style="margin-top:6px">هنكلمك على ${esc(o.customer.phone)} نأكد التفاصيل${s.payment === 'deposit' ? ' ونبعتلك بيانات تحويل العربون' : ''}.</p>
    <div class="thanks" lang="en" dir="ltr" data-no-i18n><b>Thank you for choosing us</b><span class="motto">Your outfit reflects you.</span></div>
    <div style="margin-top:14px">
      ${o.lines.map(l => `<div class="pl"><span>${esc(l.name)} × ${l.qty}</span><span class="num">${fmt(l.total)}</span></div>`).join('')}
      ${s.discount ? `<div class="pl minus"><span>كوبون ${esc(s.coupon)}</span><span class="num">−${fmt(s.discount)}</span></div>` : ''}
      <div class="pl"><span>الشحن لـ${esc(o.customer.gov)}</span><span class="num">${fmt(s.shipping)}</span></div>
      <div class="pl sum"><span>الإجمالي</span><span class="num">${fmt(s.total)}</span></div>
      ${s.deposit_due ? `<div class="pl"><span>العربون</span><span class="num">${fmt(s.deposit_due)}</span></div>` : ''}
      <div class="pl"><span>الدفع</span><span>${esc(PAY_LABEL[s.payment] || '')}</span></div>
    </div>
  </div>
  <p class="notice" style="margin-top:14px">${CONFIRM_NOTICE}</p>`;
  foot.innerHTML = (whatsapp ? `<a class="btn btn-volt btn-block" href="https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">ابعت الطلب على واتساب</a>` : '') +
    '<button class="btn btn-plain btn-block" type="button" data-close-drawer>تمام</button>';
}

function setCartQty(id, n) {
  const it = store.cart.find(i => i.id === id);
  if (!it) return;
  it.config.qty = clamp(Math.floor(Number(n) || 1), 1, 500);
  save(); updateBadge(false);
  withFocusKept(renderDrawer);
}

function bindDrawer() {
  $$('#cart-btn, [data-open-cart]').forEach(b => b.addEventListener('click', openDrawer));
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#backdrop').addEventListener('click', closeDrawer);
  const d = $('#drawer');
  // kept as typed, so leaving the form to read a policy loses nothing
  d.addEventListener('input', e => {
    const key = String(e.target.id || '').replace(/^co-/, '');
    if (Object.prototype.hasOwnProperty.call(checkoutDraft, key)) checkoutDraft[key] = e.target.value;
  });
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
    if (e.target.id === 'co-gov') { checkoutDraft.gov = e.target.value; renderCheckoutTotals(); }
    if (e.target.name === 'co-pay') renderCheckoutTotals();
  });
  d.addEventListener('submit', e => {
    if (e.target.id === 'coupon-form') {
      e.preventDefault();
      applyCoupon($('#coupon-input').value);
    }
    if (e.target.id === 'co-form') submitCheckout(e);
  });
}

/* Called after admin edits / a new catalog so every storefront surface reflects the new data. */
function refreshStorefront() {
  renderCats();
  renderFx(false);
  renderReady();
  renderB2B();
  if (currentView === 'design') renderDesign();
  if (currentView === 'info') renderInfo();
  if (currentView === 'store') withFocusKept(renderStore);
  if (drawerIsOpen() && drawerView === 'cart') withFocusKept(renderDrawer);
  updateBadge(false);
}
