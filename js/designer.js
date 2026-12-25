'use strict';
/* =====================================================================
   CUSTOMIZER (#design) — one state object `dz`; every render reads it
   plus the live catalog/stock, so admin edits show up immediately.
   ===================================================================== */
const dz = {
  productId: 'hoodie', fabricId: 'sponge', colorId: 'black', size: 'L',
  methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1,
  design: { kind: 'library', id: 'equal' },
  scale: 1, fx: 0.5, fy: 0.2, side: 'front', tab: 'library',
  pos: { front: null, back: null, sleeve: null }, // where each print sits (print-place.js); null = the usual spot
  part: 'front',                     // the print the arrow keys move: front, back or sleeve
  rot: 0,                            // design rotation in degrees
  text: { text: '', font: 'alex', color: 'auto' },
  upload: null,       // { url (object URL), thumb (small data URL for the cart), name }
  ai: null,           // { viewBox, inner } sanitized
  prevColorId: null,  // for the recolour crossfade
  notes: []           // auto-corrections shown to the user
};

/* Make the selection valid against live catalog + stock; record what we changed and why. */
function normalizeDz() {
  const notes = [];
  const c = cat();
  if (!productOk(dz.productId)) {
    const p = c.products.find(x => productOk(x.id));
    if (p) { if (P(dz.productId)) notes.push(P(dz.productId).name + ' مش متاح دلوقتي، اخترنالك ' + p.name + '.'); dz.productId = p.id; }
  }
  const prod = P(dz.productId);
  if (!prod) return notes;
  if (prod.fabrics.indexOf(dz.fabricId) === -1 || !fabricOk(dz.productId, dz.fabricId)) {
    const f = prod.fabrics.find(id => fabricOk(dz.productId, id));
    if (f) dz.fabricId = f;
  }
  if (!colorInStock(dz.productId, dz.fabricId, dz.colorId)) {
    const col = colorsOfProduct(dz.productId).find(x => colorInStock(dz.productId, dz.fabricId, x.id));
    if (col) dz.colorId = col.id;
  }
  if (prod.sizes.indexOf(dz.size) === -1 || stockOf(dz.productId, dz.fabricId, dz.colorId, dz.size) <= 0) {
    const s = prod.sizes.find(x => x === 'L' && stockOf(dz.productId, dz.fabricId, dz.colorId, x) > 0) ||
      prod.sizes.find(x => stockOf(dz.productId, dz.fabricId, dz.colorId, x) > 0);
    if (s) dz.size = s;
  }
  if (!dz.placements.length) dz.placements = ['chest'];
  const ctx = methodCtx();
  const cur = M(dz.methodId);
  const why = cur ? methodBlockReason(cur, ctx, c) : 'x';
  if (why) {
    const alt = c.methods.find(m => !methodBlockReason(m, ctx, c));
    if (alt && alt.id !== dz.methodId) { if (cur) notes.push('غيّرنا الطباعة لـ ' + alt.name + ': ' + why); dz.methodId = alt.id; }
  }
  dz.notes = notes;
  return notes;
}
function methodCtx() { return { fabricId: dz.fabricId, colorId: dz.colorId, qty: dz.qty, designKind: dz.design ? dz.design.kind : 'none' }; }
function dzConfig() { return { productId: dz.productId, fabricId: dz.fabricId, colorId: dz.colorId, size: dz.size, methodId: dz.methodId, placements: dz.placements.slice(), printSize: dz.printSize, qty: dz.qty }; }

/* Keep keyboard focus on the "same" control after a re-render replaces it. */
function withFocusKept(fn) {
  const id = document.activeElement && document.activeElement.id;
  fn();
  if (id && document.activeElement && document.activeElement.id !== id) {
    const el = document.getElementById(id);
    if (el) el.focus({ preventScroll: true });
  }
}

function renderDesign() {
  normalizeDz();
  withFocusKept(() => {
    renderProductStep(); renderVariantStep(); renderPrintStep(); renderQtyStep();
  });
  renderDesignTabs();
  renderPreview();
  renderPrice();
  load3d(); // garment3d.js: only people who open the designer download the 3D model
}

function renderProductStep() {
  const c = cat();
  const soon = c.products.filter(p => !productOk(p.id) && p.soon).map(p => p.name);
  const html = c.products.filter(p => !p.soon || productOk(p.id)).map(p => {
    const ok = productOk(p.id);
    const pr = startPrice(p.id);
    const own = p.colors.indexOf(dz.colorId) !== -1 ? dz.colorId : p.colors[0];
    const mini = READY_PIECES.indexOf(p.id) !== -1 ? photoHoodie(own, null) : renderGarment({ productId: p.id, colorId: own, side: 'front', cls: 'mini' });
    return `<div class="prod"><input type="radio" name="dz-product" id="dzp-${p.id}" value="${p.id}"${p.id === dz.productId ? ' checked' : ''}${ok ? '' : ' disabled'}>
      <label for="dzp-${p.id}">${mini}<b>${esc(p.name)}</b><span class="price num" style="font-size:14px">${ok ? 'من ' + priceHtml(pr) : 'غير متاح'}</span></label></div>`;
  }).join('');
  $('#opt-product').innerHTML = `<fieldset class="prod-grid"><legend class="visually-hidden">نوع القطعة</legend>${html}</fieldset>${soon.length ? `<p class="cat-soon"><b>قريبًا</b> ${soon.map(n => `<span>${esc(n)}</span>`).join('')}</p>` : ''}`;
}

function renderVariantStep() {
  const c = cat(), prod = P(dz.productId);
  if (!prod) { $('#opt-variant').innerHTML = ''; return; }
  const fabrics = prod.fabrics.map(id => {
    const f = F(id), ok = fabricOk(prod.id, id);
    return `<div class="chip"><input type="radio" name="dz-fabric" id="dzf-${id}" value="${id}"${id === dz.fabricId ? ' checked' : ''}${ok ? '' : ' disabled'}>
      <label for="dzf-${id}">${esc(f.name)} <span class="num" dir="ltr">${f.add ? '+' + f.add : ''}</span>${ok ? '' : ' <span class="tagx">غير متاح</span>'}</label></div>`;
  }).join('');
  const colors = colorsOfProduct(prod.id).map(col => {
    const ok = colorInStock(prod.id, dz.fabricId, col.id);
    return `<div class="sw"><input type="radio" name="dz-color" id="dzc-${col.id}" value="${col.id}"${col.id === dz.colorId ? ' checked' : ''}${ok ? '' : ' disabled'}>
      <label for="dzc-${col.id}"><span class="dot" style="background:${col.hex}"></span>${esc(col.name)}${ok ? '' : '<br>خلص'}</label></div>`;
  }).join('');
  const sizes = prod.sizes.map(s => {
    const n = stockOf(prod.id, dz.fabricId, dz.colorId, s);
    return `<div class="chip"><input type="radio" name="dz-size" id="dzs-${s}" value="${s}"${s === dz.size ? ' checked' : ''}${n > 0 ? '' : ' disabled'}>
      <label for="dzs-${s}" dir="ltr">${s}${n > 0 ? '' : ' <span class="tagx" dir="rtl">خلص</span>'}</label></div>`;
  }).join('');
  const left = stockOf(prod.id, dz.fabricId, dz.colorId, dz.size);
  $('#opt-variant').innerHTML = `
    ${prod.fabrics.length > 1
      ? `<div class="sub-h" id="lbl-fabric">الخامة</div><fieldset class="chips" aria-labelledby="lbl-fabric">${fabrics}</fieldset>`
      : `<p class="inline-note">الخامة: ${esc(F(dz.fabricId).name)}</p>`}
    <div class="sub-h" id="lbl-color">اللون <span>${esc(C(dz.colorId).name)}</span></div><fieldset class="swatches" aria-labelledby="lbl-color">${colors}</fieldset>
    <div class="sub-h"><span id="lbl-size" style="color:inherit;font-weight:600">المقاس</span><button type="button" class="link-btn" data-size-guide>دليل المقاسات</button></div><fieldset class="chips" aria-labelledby="lbl-size">${sizes}</fieldset>
    ${left > 0 && left <= 3 ? `<p class="inline-note">فاضل ${left} بس من المقاس ده.</p>` : ''}`;
}

function renderPrintStep() {
  const c = cat(), ctx = methodCtx();
  const methods = offeredMethods().map(m => {
    const why = methodBlockReason(m, ctx, c);
    return `<div class="method"><input type="radio" name="dz-method" id="dzm-${m.id}" value="${m.id}"${m.id === dz.methodId ? ' checked' : ''}${why ? ' disabled' : ''}>
      <label for="dzm-${m.id}"><b dir="auto">${esc(m.name)}</b>${m.available ? `<span class="num">${fmt(m.price)} <small class="muted">A4</small></span>` : '<span></span>'}
      <span class="d">${esc(m.desc)}</span>${why ? `<span class="why">${esc(why)}</span>` : ''}</label></div>`;
  }).join('');
  const pls = c.placements.map(p => `<div class="chip"><input type="checkbox" name="dz-place" id="dzpl-${p.id}" value="${p.id}"${dz.placements.indexOf(p.id) !== -1 ? ' checked' : ''}>
      <label for="dzpl-${p.id}">${esc(p.name)}</label></div>`).join('');
  const sizes = c.printSizes.map(s => `<div class="chip"><input type="radio" name="dz-psize" id="dzps-${s.id}" value="${s.id}"${s.id === dz.printSize ? ' checked' : ''}>
      <label for="dzps-${s.id}" dir="ltr">${s.id} <small class="num">×${s.mult}</small></label></div>`).join('');
  $('#opt-print').innerHTML = `
    ${dz.notes.length ? `<p class="inline-note" role="status">${dz.notes.map(esc).join('<br>')}</p>` : ''}
    <div class="sub-h" id="lbl-method">نوع الطباعة</div><fieldset class="methods" aria-labelledby="lbl-method">${methods}</fieldset>
    <div class="sub-h" id="lbl-place">مكان الطباعة <span>تقدر تختار أكتر من مكان</span></div><fieldset class="chips" aria-labelledby="lbl-place">${pls}</fieldset>
    <div class="sub-h" id="lbl-psize">مقاس الطبعة <span>الكُم دايماً A6</span></div><fieldset class="chips" aria-labelledby="lbl-psize">${sizes}</fieldset>`;
}

function renderQtyStep() {
  const host = $('#opt-qty');
  if (!host.firstElementChild) {
    host.innerHTML = `<div class="field"><label for="dz-qty">عدد القطع</label>
      <div class="stepper"><button type="button" id="dz-qty-plus" aria-label="زوّد قطعة">+</button>
      <input class="num" id="dz-qty" type="number" inputmode="numeric" min="1" max="500" value="1">
      <button type="button" id="dz-qty-minus" aria-label="قلّل قطعة">−</button></div></div>
      <p class="tier-note" id="dz-tier" aria-live="polite"></p><p class="inline-warn" id="dz-stock-warn"></p>`;
  }
  const inp = $('#dz-qty');
  if (document.activeElement !== inp) inp.value = dz.qty;
  updateQtyNotes();
}
function updateQtyNotes() {
  const pr = computePrice(dzConfig(), cat(), store.offers);
  if (!pr) return;
  // with one tier only, quantity prices are agreed on WhatsApp
  let t = cat().tiers.length < 2 ? 'عايز كمية؟ السعر الخاص للكميات بنتفق عليه على واتساب.'
    : pr.tierPct ? `خصم الكمية: <b>${pr.tierPct}%</b>.` : 'مفيش خصم كمية لسه.';
  if (pr.nextTier) t += ` زوّد <b class="num">${pr.nextTier.need}</b> ${pr.nextTier.need === 1 ? 'قطعة' : 'قطع'} وتاخد <b>${pr.nextTier.pct}%</b>.`;
  $('#dz-tier').innerHTML = t;
  $('#dz-stock-warn').textContent = stockProblem();
}
/* Below the bulk threshold we sell from stock; 20+ pieces are made to order (blanks bought for the job). */
function stockProblem() {
  const left = stockOf(dz.productId, dz.fabricId, dz.colorId, dz.size);
  const inCart = store.cart.filter(i => i.config.productId === dz.productId && i.config.fabricId === dz.fabricId && i.config.colorId === dz.colorId && i.config.size === dz.size && i.config.qty < cat().bulkQty).reduce((a, i) => a + i.config.qty, 0);
  if (dz.qty >= cat().bulkQty) return '';
  if (dz.qty + inCart > left) return `المتاح من اللون والمقاس ده ${left} قطعة${inCart ? ' (منهم ' + inCart + ' في السلة)' : ''}. قلّل الكمية، أو اطلب 20 قطعة أو أكتر وهنجهّزهم مخصوص.`;
  return '';
}

let libSet = 'all';   // the library filter
function renderDesignTabs() {
  $$('#view-design [role=tab]').forEach(t => {
    const on = t.id === 'tab-' + dz.tab;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    $('#' + t.getAttribute('aria-controls')).hidden = !on;
  });
  const sets = DESIGN_SETS.filter(s => s.id === 'all' || libShown().some(d => designSet(d) === s.id));
  $('#lib-sets').innerHTML = sets.map(s => `<button type="button" data-lib-set="${s.id}" aria-pressed="${s.id === libSet}">${esc(s.name)}</button>`).join('');
  const lib = libShown().filter(d => libSet === 'all' || designSet(d) === libSet).map(d => {
    const on = dz.design && dz.design.kind === 'library' && dz.design.id === d.id;
    return `<button type="button" class="lib-item" data-lib="${d.id}" aria-pressed="${on}" aria-label="${esc(d.name)}">${artTag(d, printInk(false), 'lib-art')}</button>`;
  }).join('');
  $('#lib-grid').innerHTML = lib;
  $('#txt-fonts').innerHTML = '<legend class="field-label" style="margin-bottom:8px">الخط</legend>' + TEXT_FONTS.map(f =>
    `<div class="chip"><input type="radio" name="txt-font" id="tf-${f.id}" value="${f.id}"${dz.text.font === f.id ? ' checked' : ''}><label for="tf-${f.id}" style="font-family:${esc(f.family)};font-weight:${f.weight}">${esc(f.name)}</label></div>`).join('');
  $('#txt-colors').innerHTML = '<legend class="field-label" style="margin-bottom:8px">لون النص</legend>' + TEXT_COLORS.map(col =>
    `<div class="chip"><input type="radio" name="txt-color" id="tc-${col.id}" value="${col.id}"${dz.text.color === col.id ? ' checked' : ''}><label for="tc-${col.id}">${col.hex ? `<span style="width:16px;height:16px;border-radius:50%;background:${col.hex};border:1px solid var(--line-strong)"></span>` : ''}${esc(col.name)}</label></div>`).join('');
  $('#dz-scale').value = Math.round(dz.scale * 100);
}

function renderPreview() {
  const host = $('#dz-svg-host');
  host.innerHTML = renderGarment({
    productId: dz.productId, colorId: dz.colorId, prevColorId: dz.prevColorId, side: dz.side,
    design: dz.design, placements: dz.placements, printSize: dz.printSize, scale: dz.scale, pos: dz.pos, rot: dz.rot, interactive: true,
    effect: dz.methodId // shows foam as raised, embroidery as stitched, etc.
  });
  dz.prevColorId = null; // crossfade only once per colour change
  $$('[data-view-side]').forEach(b => b.setAttribute('aria-pressed', b.dataset.viewSide === dz.side ? 'true' : 'false'));
  const want = dz.side === 'back' ? 'back' : 'chest';
  const hint = $('#stage-hint');
  if (dz.placements.indexOf(want) === -1) hint.textContent = dz.side === 'back' ? 'دوس على الضهر عشان تضيف طبعة هناك' : 'دوس على الصدر عشان تضيف طبعة هناك';
  else if (dz.design && dz.design.kind === 'text' && !String(dz.design.text || '').trim()) hint.textContent = 'اكتب النص في خطوة 3.';
  else hint.textContent = garment3d ? 'لفّ القطعة بصباعك · اسحب التصميم لأي مكان' : 'اسحب التصميم لأي مكان، أو دوس على المكان اللي عايزه';
  if (garment3d) garment3d.update(dzLook(), dz.side);
}

function renderPrice() {
  const pr = computePrice(dzConfig(), cat(), store.offers);
  const host = $('#price-lines');
  if (!pr) { host.innerHTML = '<p class="muted">اختار القطعة الأول.</p>'; return; }
  const line = (a, b, cls) => `<div class="pl ${cls || ''}"><span>${a}</span><span class="num">${b}</span></div>`;
  let h = line('القطعة (' + esc(pr.product.name) + ')', fmt(pr.base));
  h += line('الخامة (' + esc(pr.fabric.name) + ')', pr.fabricAdd ? '+' + fmt(pr.fabricAdd) : 'بدون زيادة');
  pr.printLines.forEach(l => { h += line('طباعة ' + esc(pr.method.name) + ' · ' + esc(l.label) + ' ' + l.printSize, '+' + fmt(l.price)); });
  if (pr.offerPct) h += line('عرض ' + pr.offerPct + '% على القطعة', '−' + fmt(pr.offerDiscountUnit), 'minus');
  h += line('سعر القطعة × ' + pr.qty, fmt(pr.gross));
  if (pr.tierDiscount) h += line('خصم الكمية ' + pr.tierPct + '%', '−' + fmt(pr.tierDiscount), 'minus');
  h += `<div class="pl sum"><span>الإجمالي</span><span class="num" id="pp-total"></span></div>`;
  const prevTotal = $('#pp-total') ? $('#pp-total')._val : undefined;
  host.innerHTML = h;
  const tEl = $('#pp-total');
  if (prevTotal !== undefined) tEl._val = prevTotal;
  countTo(tEl, pr.total);
  countTo($('#dz-total'), pr.total);
  renderAskLink(pr);
}
/* "Ask about this piece": WhatsApp opens with the current choices already written. */
function renderAskLink(pr) {
  const a = $('#dz-ask'), color = C(dz.colorId);
  const href = whatsappLink('أهلاً زيّك، عندي سؤال عن ' + pr.product.name + ' ' + (color ? color.name : '') +
    '، مقاس ' + dz.size + '، طباعة ' + pr.method.name + '، الكمية ' + pr.qty + '.');
  a.hidden = !href;
  if (href) a.href = href;
}

/* ---------- customizer events ---------- */
function onDesignChange(e) {
  const t = e.target;
  if (!t.name) return;
  if (t.name === 'dz-product') { dz.productId = t.value; }
  else if (t.name === 'dz-fabric') { dz.fabricId = t.value; }
  else if (t.name === 'dz-color') { dz.prevColorId = dz.colorId; dz.colorId = t.value; }
  else if (t.name === 'dz-size') { dz.size = t.value; }
  else if (t.name === 'dz-method') { dz.methodId = t.value; }
  else if (t.name === 'dz-psize') { dz.printSize = t.value; }
  else if (t.name === 'dz-place') {
    const set = new Set(dz.placements);
    if (t.checked) set.add(t.value); else set.delete(t.value);
    if (!set.size) { t.checked = true; toast('لازم مكان طباعة واحد على الأقل.', 'error'); return; }
    dz.placements = cat().placements.map(p => p.id).filter(id => set.has(id));
    if (t.checked && t.value === 'back') dz.side = dz.part = 'back';
    if (t.checked && t.value === 'chest') dz.side = dz.part = 'front';
    if (t.checked && t.value === 'sleeve') dz.part = 'sleeve';
  }
  else if (t.name === 'txt-font') { dz.text.font = t.value; applyTextDesign(); return; }
  else if (t.name === 'txt-color') { dz.text.color = t.value; applyTextDesign(); return; }
  else return;
  renderDesign();
}
function applyTextDesign() {
  dz.design = { kind: 'text', text: dz.text.text, font: dz.text.font, color: dz.text.color };
  normalizeDz();
  withFocusKept(renderPrintStep);
  renderPreview(); renderPrice(); markLibrary();
}
function markLibrary() { $$('#lib-grid [data-lib]').forEach(b => b.setAttribute('aria-pressed', String(dz.design && dz.design.kind === 'library' && dz.design.id === b.dataset.lib))); }
function setQty(n, fromInput) {
  dz.qty = clamp(Math.floor(Number(n) || 1), 1, 500);
  if (!fromInput) $('#dz-qty').value = dz.qty;
  normalizeDz();
  withFocusKept(renderPrintStep);
  updateQtyNotes(); renderPrice();
}

/* Tabs: click + arrow keys (roving tabindex). */
function selectTab(name, focus) {
  dz.tab = name;
  renderDesignTabs();
  const panel = $('#tp-' + name);
  if (!reduceMotion) { panel.classList.remove('enter'); void panel.offsetWidth; panel.classList.add('enter'); }
  if (focus) $('#tab-' + name).focus();
  // switching to a tab that already holds a design makes it the active one
  if (name === 'upload' && dz.upload) setDesign({ kind: 'upload', url: dz.upload.url, thumb: dz.upload.thumb });
  if (name === 'ai' && dz.ai) setDesign({ kind: 'ai', svg: dz.ai });
  if (name === 'text' && dz.text.text) applyTextDesign();
}
function setDesign(d) {
  dz.design = d;
  normalizeDz();
  withFocusKept(renderPrintStep);
  renderPreview(); renderPrice(); markLibrary();
}

/* ---------- move the design anywhere on the garment (mouse + touch + keyboard) ---------- */
const PART_PLACEMENT = { front: 'chest', back: 'back', sleeve: 'sleeve' };
let drag = null, tapStart = null;
function svgPoint(svg, e) {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
/* The offset of a touch from the centre of the print it lands on, or null when it misses. */
function grabPrint(hit) {
  if (!dz.design || dz.placements.indexOf(PART_PLACEMENT[hit.side]) === -1) return null;
  if (hit.side === 'sleeve') {
    const c = sleeveSpot(dz.pos), x = ((hit.x - c.x + 540) % 360) - 180, y = hit.y - c.y;
    return Math.abs(x) < 45 && Math.abs(y) < 13 ? { x, y } : null;
  }
  const c = printCenter(dz.productId, hit.side, dz.pos), reach = printBoxSize(dz.productId, hit.side, dz.printSize, dz.scale) * 0.6;
  return Math.abs(hit.x - c.x) <= reach && Math.abs(hit.y - c.y) <= reach ? { x: hit.x - c.x, y: hit.y - c.y } : null;
}
/* Move one print towards a point, kept on its part of the piece. */
function movePrint(part, to) {
  const next = part === 'sleeve' ? sleeveSpot({ sleeve: to })
    : slidePrint(dz.productId, part, printCenter(dz.productId, part, dz.pos), { x: to.x, y: to.y }, printBoxSize(dz.productId, part, dz.printSize, dz.scale));
  dz.pos = Object.assign({}, dz.pos, { [part]: next });
}
/* Put the print centred on a point of one part. Adds that placement if it had none (price updates). */
function placeAt(part, pt) {
  const want = PART_PLACEMENT[part], sleeve = part === 'sleeve';
  const added = dz.placements.indexOf(want) === -1;
  const fits = sleeve || printFits(dz.productId, part, pt, printBoxSize(dz.productId, part, dz.printSize, dz.scale));
  if (!fits && !added) { toast('المكان ده قريب أوي من طرف القطعة. جرّب أقرب للنص.', 'error'); return; }
  if (added) dz.placements = cat().placements.map(x => x.id).filter(id => id === want || dz.placements.indexOf(id) !== -1);
  dz.part = part;
  if (!sleeve) dz.side = part;
  if (fits) movePrint(part, pt);
  const z = sleeve ? null : smartSnap(part, true);
  if (added) toast('ضفنا طبعة على ' + (sleeve ? 'الكُم' : part === 'back' ? 'الضهر' : 'الصدر') + (z ? ' (' + z.name + ')' : '') + '، والسعر اتحدّث.');
  else if (z) toast('اتظبط على ' + z.name + '.');
  renderDesign();
}
/* A drop right next to a usual spot, or next to the middle line, settles on it. The print size never changes. */
function smartSnap(side, quiet) {
  const c = dz.pos[side];
  if (!c) return null;
  const size = printBoxSize(dz.productId, side, dz.printSize, dz.scale);
  const z = nearestZone(dz.productId, side, c, SNAP_UNITS);
  const area = (SHAPES[dz.productId] || SHAPES.tee).area[side], middle = area.x + area.w / 2;
  const to = z || (Math.abs(c.x - middle) < SNAP_UNITS / 2 ? { x: middle, y: c.y } : null);
  if (!to || !printFits(dz.productId, side, to, size)) return null;
  dz.pos = Object.assign({}, dz.pos, { [side]: { x: to.x, y: to.y } });
  if (z && !quiet) toast('اتظبط على ' + z.name + '.');
  return z;
}
function onDragStart(e) {
  const svg = $('#dz-svg-host svg.garment');
  if (!svg) return;
  const p = svgPoint(svg, e);
  const el = e.target.closest && e.target.closest('#dz-design-el');
  if (el) {
    const c = printCenter(dz.productId, dz.side, dz.pos);
    drag = { el, svg, id: e.pointerId, off: { x: p.x - c.x, y: p.y - c.y }, c0: c, c, moved: false };
    el.setPointerCapture && el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    e.preventDefault();
    return;
  }
  tapStart = { x: e.clientX, y: e.clientY, p, side: dz.side, id: e.pointerId }; // a tap on the fabric moves the print there
}
function onDragMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const p = svgPoint(drag.svg, e);
  const c = slidePrint(dz.productId, dz.side, drag.c, { x: p.x - drag.off.x, y: p.y - drag.off.y }, printBoxSize(dz.productId, dz.side, dz.printSize, dz.scale)); // stays on the fabric
  drag.c = c; drag.moved = true;
  const t = `translate(${(c.x - drag.c0.x).toFixed(1)} ${(c.y - drag.c0.y).toFixed(1)})`; // transform only while dragging
  drag.el.setAttribute('transform', t);
  const pa = drag.svg.querySelector('.print-area'); if (pa) pa.setAttribute('transform', t);
  const z = nearestZone(dz.productId, dz.side, c, SNAP_UNITS);
  $('#stage-hint').textContent = z ? 'سيبه هنا: ' + z.name : 'اسحب لأي مكان على القطعة';
}
function onDragEnd(e) {
  if (tapStart && (e.pointerId === undefined || e.pointerId === tapStart.id)) {
    const t = tapStart; tapStart = null;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 8 && onGarment(dz.productId, t.side, t.p.x, t.p.y)) placeAt(t.side, t.p);
    return;
  }
  if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
  const d = drag; drag = null;
  if (!d.moved) { renderPreview(); return; }
  dz.part = dz.side;
  dz.pos = Object.assign({}, dz.pos, { [dz.side]: d.c });
  smartSnap(dz.side);
  renderPreview();
}
function moveBy(dx, dy) {
  if (dz.part === 'sleeve' && dz.placements.indexOf('sleeve') !== -1) {
    const s = sleeveSpot(dz.pos);
    movePrint('sleeve', { x: s.x - dx, y: s.y + dy / 3 });   // around and along the arm
  } else {
    const c = printCenter(dz.productId, dz.side, dz.pos);
    movePrint(dz.side, { x: c.x + dx, y: c.y + dy });
  }
  renderPreview();
}
function onDesignKey(e) {
  if (!e.target.closest || !e.target.closest('#dz-design-el, #dz-stage')) return;
  // RTL page but arrows mean screen directions
  const map = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
  const d = map[e.key];
  if (!d) return;
  e.preventDefault();
  moveBy(d[0], d[1]);
  const el = $('#dz-design-el'); if (el && e.target.id === 'dz-design-el') el.focus();
}

/* ---------- upload: object URL for the live preview, small data URL kept for the cart ---------- */
const UPLOAD_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };  // what the database accepts
const UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
let addingToCart = false;
let uploadRefused = false;
/* Why a picture did not upload, with a way to order anyway when uploads are paused. */
function showUploadProblem(warn) {
  if (!uploadRefused) { warn.textContent = 'الصورة مارفعتش. اتأكد من النت وجرّب تاني.'; return; }
  const href = whatsappLink('أهلاً زيّك، عايز أبعتلكم تصميمي علشان أطلب.');
  warn.innerHTML = 'رفع الصور واقف مؤقتًا. ' +
    (href ? `<a class="link-btn" href="${esc(href)}" target="_blank" rel="noopener">ابعت التصميم على واتساب</a>` : 'جرّب تاني بعد شوية.');
}
function onUpload(e) {
  const file = e.target.files && e.target.files[0];
  const status = $('#up-status');
  if (!file) return;
  const refuse = message => { status.textContent = message; status.className = 'inline-warn'; e.target.value = ''; };
  if (!UPLOAD_TYPES[file.type]) { refuse('اختار صورة PNG أو JPG أو WEBP.'); return; }
  if (file.size > UPLOAD_MAX_BYTES) { refuse('الصورة أكبر من 8 ميجا. صغّرها وجرّب تاني.'); return; }
  if (dz.upload && dz.upload.url) { try { URL.revokeObjectURL(dz.upload.url); } catch (err) { /* ignore */ } }
  const url = URL.createObjectURL(file);
  dz.upload = { url, thumb: null, name: file.name, file, path: '' };
  status.className = 'inline-note';
  status.textContent = 'تمام، التصميم على القطعة. اسحبه لو عايز تغيّر مكانه.';
  setDesign({ kind: 'upload', url, thumb: null });
  makeThumb(url).then(thumb => { if (dz.upload && dz.upload.url === url) { dz.upload.thumb = thumb; if (dz.design.kind === 'upload') dz.design.thumb = thumb; } });
  e.target.value = '';
}
function makeThumb(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const max = 360, k = Math.min(1, max / Math.max(img.naturalWidth || max, img.naturalHeight || max));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round((img.naturalWidth || max) * k)); cv.height = Math.max(1, Math.round((img.naturalHeight || max) * k));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/png'));
      } catch (err) { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/* ---------- AI generation (host-provided window.claude.use, resolved lazily on first click) ---------- */
let aiSampler; // undefined = not asked yet, null = not available
let aiBusy = false;
async function getSampler() {
  if (aiSampler !== undefined) return aiSampler;
  try { aiSampler = (window.claude && window.claude.use) ? await window.claude.use('sample') : null; }
  catch (err) { aiSampler = null; }
  if (typeof aiSampler !== 'function') aiSampler = null;
  return aiSampler;
}
function aiPrompt(desc) {
  return 'You are designing artwork for a printed t-shirt. Return ONLY one self-contained <svg> element and nothing else: ' +
    'viewBox="0 0 400 400", transparent background (no full-size background rect), flat vector shapes, at most 4 colors, ' +
    'bold t-shirt-print style. Original artwork only: no brand logos, no copyrighted characters, no real people, ' +
    'no text unless the description explicitly asks for text. No scripts, no images, no external references, no <style>. ' +
    'Description (may be in Egyptian Arabic): ' + desc;
}
async function onAiGenerate() {
  if (aiBusy) return;
  const btn = $('#ai-btn'), status = $('#ai-status');
  const desc = $('#ai-input').value.trim();
  if (!desc) { status.className = 'ai-status err-msg'; status.textContent = 'اكتب وصف للتصميم الأول.'; $('#ai-input').focus(); return; }
  aiBusy = true;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> بنولّد...';
  status.className = 'ai-status muted'; status.textContent = 'بنرسم التصميم، ممكن ياخد لحد 20 ثانية.';
  try {
    const sample = await getSampler();
    if (!sample) { status.className = 'ai-status err-msg'; status.textContent = 'توليد التصميم مش متاح في العرض ده'; return; }
    const res = await sample(aiPrompt(desc), { modelTier: 'default' });
    const clean = sanitizeSvg(res && typeof res.text === 'string' ? res.text : '');
    if (!clean) { status.className = 'ai-status err-msg'; status.textContent = 'النتيجة مطلعتش تصميم ينفع يتطبع. جرّب توصفه بشكل أبسط.'; return; }
    dz.ai = clean;
    setDesign({ kind: 'ai', svg: clean });
    status.className = 'ai-status'; status.textContent = 'التصميم جاهز وعلى القطعة. تقدر تسحبه وتكبّره.';
  } catch (err) {
    const code = err && err.code;
    status.className = 'ai-status err-msg';
    status.textContent = code === 'not_granted' ? 'التوليد محتاج موافقتك. دوس "ولّد التصميم" تاني ووافق.'
      : code === 'rate_limited' ? 'طلبات كتير ورا بعض. استنى دقيقة وجرّب تاني.'
      : 'حصلت مشكلة في التوليد. جرّب تاني بعد شوية.';
  } finally {
    aiBusy = false; btn.disabled = false; btn.textContent = 'ولّد التصميم';
  }
}

/**
 * SVG sanitizer for model output. Parse as XML, reject on error, then strip anything active
 * or external: script/foreignObject/iframe/image/style/animation elements, <use> pointing
 * outside the doc, on* attributes, non-# hrefs, javascript: and external url(...) values.
 * Comments/CDATA are dropped so the HTML re-parse can't be tricked. Returns {viewBox, inner} or null.
 */
const SVG_BAD_TAGS = ['script', 'foreignobject', 'iframe', 'image', 'style', 'object', 'embed', 'audio', 'video', 'canvas', 'animate', 'set', 'animatetransform', 'animatemotion', 'a', 'link', 'meta', 'html', 'body'];
function sanitizeSvg(text) {
  const m = String(text || '').match(/<svg[\s\S]*?<\/svg>/i);
  if (!m || typeof DOMParser === 'undefined') return null;
  let doc;
  try { doc = new DOMParser().parseFromString(m[0], 'image/svg+xml'); } catch (e) { return null; }
  if (!doc || doc.getElementsByTagName('parsererror').length) return null;
  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== 'svg') return null;
  const walk = node => {
    Array.from(node.childNodes).forEach(ch => {
      if (ch.nodeType === 3) return;                       // text: kept (serializer escapes it)
      if (ch.nodeType === 4) { node.replaceChild(doc.createTextNode(ch.data), ch); return; } // CDATA → text
      if (ch.nodeType !== 1) { node.removeChild(ch); return; } // comments, PIs
      const tag = ch.localName.toLowerCase();
      if (SVG_BAD_TAGS.indexOf(tag) !== -1) { node.removeChild(ch); return; }
      if (tag === 'use') {
        const href = ch.getAttribute('href') || ch.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
        if (!href.trim().startsWith('#')) { node.removeChild(ch); return; }
      }
      cleanAttrs(ch);
      walk(ch);
    });
  };
  const cleanAttrs = el => {
    Array.from(el.attributes).forEach(a => {
      const name = a.name.toLowerCase(), val = String(a.value);
      const isHref = name === 'href' || name.endsWith(':href');
      if (name.startsWith('on') || (isHref && !val.trim().startsWith('#')) || /javascript:|data:text|vbscript:/i.test(val) ||
          /url\(\s*['"]?\s*(?!#)/i.test(val) || name === 'style' && /@import|expression\(/i.test(val)) el.removeAttribute(a.name);
    });
  };
  cleanAttrs(root);
  walk(root);
  const vbRaw = root.getAttribute('viewBox') || '0 0 400 400';
  const viewBox = /^[\d.\s,-]+$/.test(vbRaw) ? vbRaw.trim() : '0 0 400 400';
  const ser = new XMLSerializer();
  const inner = Array.from(root.childNodes).map(n => ser.serializeToString(n)).join('');
  if (!inner.trim()) return null;
  return { viewBox, inner };
}

/* ---------- add to cart (+ fly-to-cart) ---------- */
function designForCart() {
  const d = dz.design;
  if (!d) return null;
  if (d.kind === 'upload') return { kind: 'upload', url: d.thumb || (dz.upload && dz.upload.thumb) || d.url };
  if (d.kind === 'ai') return { kind: 'ai', svg: d.svg };
  if (d.kind === 'text') return { kind: 'text', text: d.text, font: d.font, color: d.color };
  return { kind: 'library', id: d.id };
}
function designLabel(d) {
  if (!d) return 'بدون تصميم';
  if (d.kind === 'library') { const l = libById(d.id); return 'تصميم: ' + (l ? l.name : ''); }
  if (d.kind === 'upload') return 'تصميم مرفوع';
  if (d.kind === 'ai') return 'تصميم بالـ AI';
  if (d.kind === 'text') return 'نص: ' + (d.text || '');
  if (d.kind === 'manual') return 'تصميم متفق عليه';
  return '';
}
/* The original file goes to the store once, the first time that picture is added to the cart. */
async function sendUpload(upload) {
  const btn = $('#add-btn'), label = btn.textContent;
  addingToCart = true; uploadRefused = false; btn.disabled = true; btn.textContent = 'بنرفع التصميم…';
  try {
    if (!upload.thumb) upload.thumb = await makeThumb(upload.url);
    if (!upload.path) upload.path = await uploadDesign(upload.file, UPLOAD_TYPES[upload.file.type]);
    return { kind: 'upload', url: upload.thumb || upload.url, file: upload.path };
  } catch (e) {
    console.warn('design upload failed', e);
    // the database refuses new files once the hourly or daily cap is reached
    uploadRefused = /row-level security/i.test(String(e && e.message));
    return null;
  } finally {
    addingToCart = false; btn.disabled = false; btn.textContent = label;
  }
}
function cartWarning() {
  if (!productOk(dz.productId)) return 'القطعة دي مش متاحة دلوقتي. اختار قطعة تانية.';
  if (stockOf(dz.productId, dz.fabricId, dz.colorId, dz.size) <= 0) return 'المقاس ده خلص. اختار مقاس أو لون تاني.';
  if (dz.design && dz.design.kind === 'ai') return 'التصميم بالـ AI لسه مش متاح للطلب. اختار من المكتبة أو ارفع صورة.';
  return stockProblem() || methodBlockReason(M(dz.methodId), methodCtx(), cat());
}
async function onAddToCart() {
  if (addingToCart) return;
  normalizeDz();
  const warn = $('#dz-warn');
  warn.textContent = '';
  if (dz.design && dz.design.kind === 'text' && !String(dz.design.text || '').trim()) { warn.textContent = 'اكتب النص اللي عايزه في خطوة 3، أو اختار تصميم من المكتبة.'; selectTab('text'); $('#txt-input').focus(); return; }
  const why = cartWarning();
  if (why) { warn.textContent = why; return; }
  // copy the choices now: the customer can keep editing while a picture uploads
  const config = dzConfig();
  const layout = { scale: dz.scale, rot: dz.rot, pos: JSON.parse(JSON.stringify(dz.pos)) };
  let design = designForCart();
  if (design && design.kind === 'upload') {
    design = await sendUpload(dz.upload);
    if (!design) { showUploadProblem(warn); return; }
  }
  const side = config.placements.indexOf('chest') === -1 && config.placements.indexOf('back') !== -1 ? 'back' : 'front';
  const preview = renderGarment({ productId: config.productId, colorId: config.colorId, side, design, placements: config.placements, printSize: config.printSize, scale: layout.scale, pos: layout.pos, rot: layout.rot, effect: config.methodId });
  const item = { id: uid(), config, design, preview, layout };
  store.cart.push(item);
  save();
  flyToCart(cartPicture(item));
  updateBadge(true);
  toast('اتضافت للسلة: ' + P(config.productId).name + ' ' + C(config.colorId).name + ' × ' + config.qty);
}
function flyToCart(picture) {
  if (reduceMotion) return;
  const from = $('#dz-stage').getBoundingClientRect(), to = $('#cart-btn').getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'fly'; el.innerHTML = picture; el.setAttribute('aria-hidden', 'true');
  const x0 = from.left + from.width / 2 - 35, y0 = from.top + from.height / 2 - 38;
  el.style.left = x0 + 'px'; el.style.top = y0 + 'px';
  document.body.appendChild(el);
  const dx = to.left + to.width / 2 - 35 - x0, dy = to.top + to.height / 2 - 38 - y0;
  if (!el.animate) { el.remove(); return; }
  const anim = el.animate([
    { transform: 'translate(0,0) scale(1.3)', opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(.9)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.2 }
  ], { duration: 450, easing: 'cubic-bezier(.5,0,.3,1)' });
  anim.onfinish = () => el.remove();
}

function bindDesign() {
  const view = $('#view-design');
  view.addEventListener('change', onDesignChange);
  $('#dz-qty-plus') || renderQtyStep();
  $('#opt-qty').addEventListener('click', e => {
    if (e.target.closest('#dz-qty-plus')) setQty(dz.qty + 1);
    if (e.target.closest('#dz-qty-minus')) setQty(dz.qty - 1);
  });
  $('#opt-qty').addEventListener('input', e => { if (e.target.id === 'dz-qty' && e.target.value !== '') setQty(e.target.value, true); });
  $('#opt-qty').addEventListener('change', e => { if (e.target.id === 'dz-qty') setQty(e.target.value); });
  $$('#view-design [role=tab]').forEach(t => {
    t.addEventListener('click', () => selectTab(t.id.replace('tab-', '')));
    t.addEventListener('keydown', e => {
      const order = ['upload', 'library', 'text', 'ai'].filter(name => !$('#tab-' + name).hidden);
      let i = order.indexOf(dz.tab);
      // RTL: ArrowLeft moves forward visually
      if (e.key === 'ArrowLeft') i = (i + 1) % order.length; else if (e.key === 'ArrowRight') i = (i + order.length - 1) % order.length;
      else if (e.key === 'Home') i = 0; else if (e.key === 'End') i = order.length - 1; else return;
      e.preventDefault(); selectTab(order[i], true);
    });
  });
  $('#lib-grid').addEventListener('click', e => { const b = e.target.closest('[data-lib]'); if (b) setDesign({ kind: 'library', id: b.dataset.lib }); });
  $('#lib-sets').addEventListener('click', e => {
    const b = e.target.closest('[data-lib-set]');
    if (!b) return;
    libSet = b.dataset.libSet;
    renderDesignTabs();
    $(`[data-lib-set="${libSet}"]`).focus();
  });
  $('#txt-input').addEventListener('input', e => { dz.text.text = e.target.value; applyTextDesign(); });
  $('#up-file').addEventListener('change', onUpload);
  $('#ai-btn').addEventListener('click', onAiGenerate);
  $('#dz-scale').addEventListener('input', e => { dz.scale = clamp(Number(e.target.value) / 100, 0.5, 1); renderPreview(); });
  $('#dz-rot').addEventListener('input', e => { dz.rot = clamp(Number(e.target.value) || 0, -45, 45); renderPreview(); });
  $$('[data-view-side]').forEach(b => b.addEventListener('click', () => { dz.side = dz.part = b.dataset.viewSide; renderPreview(); if (garment3d) garment3d.face(dz.side); }));
  const host = $('#dz-svg-host');
  host.addEventListener('pointerdown', onDragStart);
  host.addEventListener('pointermove', onDragMove);
  host.addEventListener('pointerup', onDragEnd);
  host.addEventListener('pointercancel', onDragEnd);
  host.addEventListener('keydown', onDesignKey);
  $('#dz-stage').addEventListener('keydown', e => { if (garment3d && e.target.id === 'dz-stage') onDesignKey(e); });
  $('#add-btn').addEventListener('click', onAddToCart);
}

