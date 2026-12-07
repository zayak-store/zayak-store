'use strict';
/* =====================================================================
   STORE — real-photo hoodie mockups, ready designs that go straight to
   the cart, and the ready-made clothes (#store and the home section).
   ===================================================================== */
const IMAGE_VERSION = 7;
/* Colours that have a hoodie photo (app/scripts/site-images.mjs); others are drawn. */
const PHOTO_COLORS = ['black', 'offwhite', 'olive', 'beige'];
const hoodiePhoto = colorId => `assets/hoodie/${colorId}.webp?v=${IMAGE_VERSION}`;

/* A photographed hoodie with a library design on the chest. */
function photoHoodie(colorId, designId) {
  const color = C(colorId) || cat().colors[0];
  const design = libById(designId);
  if (PHOTO_COLORS.indexOf(color.id) === -1) {
    return renderGarment({ productId: 'hoodie', colorId: color.id, side: 'front', design: { kind: 'library', id: designId }, placements: ['chest'], printSize: 'A4', fx: 0.5, fy: 0.25 });
  }
  const ink = printInk(color.light);
  return `<span class="ph"><img src="${hoodiePhoto(color.id)}" alt="" width="760" height="732" loading="lazy" decoding="async">` +
    (design ? `<svg class="ph-print" viewBox="0 0 400 400" aria-hidden="true">${design.svg(ink.p, ink.a)}</svg>` : '') + '</span>';
}

/* ---------- ready designs: one card, used on the home page and in the store ---------- */
const READY_ON_HOME = 6;
const READY_PIECES = ['hoodie', 'slim'];
const DESIGN_SETS = [
  { id: 'all', name: 'الكل' }, { id: 'xmas', name: 'كريسماس' }, { id: 'youth', name: 'شبابي' },
  { id: 'ar', name: 'عربي' }, { id: 'en', name: 'English' }, { id: 'art', name: 'رسومات' }, { id: 'girls', name: 'بنات' }, { id: 'classic', name: 'أساسي' }
];
let readyPiece = 'hoodie';
let storeSet = 'all';
const cardColors = {};   // design id -> colour the visitor picked

const designSet = d => d.season || d.set || 'classic';
const pieceNow = () => productOk(readyPiece) ? readyPiece : (READY_PIECES.find(productOk) || cat().products[0].id);
/* The running season first, then the youth designs, then the rest. */
function readyDesigns(set) {
  const rank = d => d.season ? 0 : designSet(d) === 'youth' ? 1 : 2;
  return libShown().filter(d => d.ready && (set === 'all' || designSet(d) === set))
    .slice().sort((a, b) => rank(a) - rank(b));
}
function quickConfig(productId, colorId, size) {
  const p = P(productId);
  const fabricId = p.fabrics.find(f => fabricOk(productId, f)) || p.fabrics[0];
  return { productId, fabricId, colorId, size, methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1 };
}
const mockup = (productId, colorId, designId) => photoHoodie(colorId, designId);   // both fits are photographed hoodies

/* The colour a card shows: the visitor's pick if this piece comes in it, else one of the piece's own. */
function cardColor(piece, designId, index) {
  const own = colorsOfProduct(piece);
  const picked = cardColors[designId];
  return own.find(c => c.id === picked) || own[index % own.length] || cat().colors[0];
}

function readyCard(d, index) {
  const piece = pieceNow();
  const color = cardColor(piece, d.id, index);
  const pr = computePrice(quickConfig(piece, color.id, 'L'), cat(), store.offers);
  const dots = colorsOfProduct(piece).map(c =>
    `<button type="button" class="cdot" data-dot="${c.id}" aria-label="${esc(d.name)} على ${esc(c.name)}" aria-pressed="${c.id === color.id}"><i style="background:${c.hex}"></i></button>`).join('');
  const canAdd = productOk(piece) && !methodBlockReason(M('dtf') || { available: false }, { qty: 1, designKind: 'library' }, cat());
  return `
    <article class="ready-card" data-design="${d.id}" data-color="${color.id}">
      <div class="stage">${mockup(piece, color.id, d.id)}</div>
      <div class="body">
        <h3>${esc(d.name)}</h3>
        <span class="price num">${priceHtml(pr)} <small class="muted">${esc(P(piece).name)}</small></span>
        <div class="cdots" role="group" aria-label="لون القطعة">${dots}</div>
        <div class="quick">
          <label class="visually-hidden" for="qs-${index}-${d.id}">المقاس</label>
          <select class="input quick-size" id="qs-${index}-${d.id}">${sizesOfProduct(piece).map(s => `<option${s === 'L' ? ' selected' : ''}>${s}</option>`).join('')}</select>
          <button class="btn btn-dark btn-sm" type="button" data-quick-add="${d.id}"${canAdd ? '' : ' disabled'}>ضيف للسلة</button>
        </div>
        <button class="link-btn" type="button" data-order-design="${d.id}">عدّل في المصمم</button>
      </div>
    </article>`;
}
const pieceToggle = () => `<div class="seg piece-toggle" role="group" aria-label="القطعة">${READY_PIECES.filter(id => P(id)).map(id =>
  `<button type="button" data-piece="${id}" aria-pressed="${id === pieceNow()}">${esc(P(id).name)}</button>`).join('')}</div>`;

function renderReady() {
  renderHomeRail(); // rail.js
  $('#ready-piece').innerHTML = pieceToggle();
  $('#ready-grid').innerHTML = readyDesigns('all').slice(0, READY_ON_HOME).map(readyCard).join('');
}

/* ---------- ready-made clothes: real photos; price and sizes are confirmed on WhatsApp ---------- */
const READY_CLOTHES = [
  { image: 'hoodie-grey', name: 'هودي رمادي ملانج' }, { image: 'zip-grey', name: 'زيب هودي رمادي' }, { image: 'hoodie-red', name: 'هودي أحمر' }
];
function clothesCard(item) {
  const href = whatsappLink('أهلاً زيّك، عايز أعرف سعر ومقاسات ' + item.name + ' الجاهز.');
  return `<article class="clothes-card">
    <img src="assets/ready/${item.image}.webp?v=${IMAGE_VERSION}" alt="${esc(item.name)}" width="640" height="800" loading="lazy" decoding="async">
    <div class="body"><h3>${esc(item.name)}</h3><p class="hint">السعر والمقاسات المتاحة على واتساب.</p>
    ${href ? `<a class="btn btn-volt btn-sm btn-block" href="${esc(href)}" target="_blank" rel="noopener">اسأل واطلب</a>` : ''}</div>
  </article>`;
}

function renderStore() {
  const sets = DESIGN_SETS.filter(s => s.id === 'all' || readyDesigns(s.id).length);
  if (!sets.some(s => s.id === storeSet)) storeSet = 'all';
  $('#view-store').innerHTML = `<div class="wrap store">
    <div class="store-head"><div class="eyebrow">المتجر</div><h1>جاهز يتلبس</h1>
      <nav class="store-jump" aria-label="أقسام المتجر">
        <button type="button" data-jump="store-clothes">ملابس جاهزة</button>
        <button type="button" data-jump="store-designs">بتصميمات زيّك</button>
      </nav></div>
    <section id="store-clothes" aria-labelledby="store-clothes-title" tabindex="-1">
      <h2 class="section-title" id="store-clothes-title">ملابس جاهزة سادة</h2>
      <p class="muted">قطع جاهزة من غير طباعة، بصورها الحقيقية. اسحب الشماعة ودوس على القطعة.</p>
      <div class="rail-host" id="store-rail"></div>
      <div class="clothes-grid">${READY_CLOTHES.map(clothesCard).join('')}</div>
    </section>
    <section id="store-designs" aria-labelledby="store-designs-title" tabindex="-1">
      <h2 class="section-title" id="store-designs-title">تيشرتات وهوديز بتصميماتنا</h2>
      <div class="store-filters">${pieceToggle()}
        <div class="set-chips" role="group" aria-label="نوع التصميم">${sets.map(s => `<button type="button" data-set="${s.id}" aria-pressed="${s.id === storeSet}">${esc(s.name)}</button>`).join('')}</div>
      </div>
      <div class="ready-grid" id="store-grid">${readyDesigns(storeSet).map(readyCard).join('')}</div>
    </section>
  </div>`;
  renderStoreRail(); // rail.js
}

/* ---------- what the cards do ---------- */
const quickAdd = (card, designId) => addReadyPiece(pieceNow(), card.dataset.color, $('.quick-size', card).value, designId);
function addReadyPiece(productId, colorId, size, designId) {
  const config = quickConfig(productId, colorId, size);
  const design = { kind: 'library', id: designId };
  const layout = { scale: 1, rot: 0, pos: { front: null, back: null } };
  const preview = renderGarment({ productId: config.productId, colorId: config.colorId, side: 'front', design, placements: config.placements, printSize: config.printSize, pos: layout.pos });
  store.cart = store.cart.concat({ id: uid(), config, design, preview, layout });
  save();
  updateBadge(true);
  toast('اتضافت للسلة: ' + P(config.productId).name + ' ' + C(config.colorId).name + ' مقاس ' + config.size);
}
function recolorCard(card, colorId) {
  if (card.dataset.color === colorId) return;
  card.dataset.color = cardColors[card.dataset.design] = colorId;
  $('.stage', card).innerHTML = mockup(pieceNow(), colorId, card.dataset.design);
  $$('.cdot', card).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dot === colorId)));
}
function openInDesigner(productId, colorId, designId) {
  Object.assign(dz, { productId, colorId, side: 'front', tab: 'library', design: { kind: 'library', id: designId }, pos: { front: null, back: null } });
  if (dz.placements.indexOf('chest') === -1) dz.placements = ['chest'].concat(dz.placements);
  goDesign();
}
function redrawCards() { if (currentView === 'store') withFocusKept(renderStore); renderReady(); }
function onStoreClick(e) {
  const t = e.target.closest('button');
  if (!t) return;
  const card = t.closest('.ready-card');
  if (t.dataset.dot) recolorCard(card, t.dataset.dot);
  else if (t.dataset.quickAdd) quickAdd(card, t.dataset.quickAdd);
  else if (t.dataset.orderDesign) openInDesigner(pieceNow(), card.dataset.color, t.dataset.orderDesign);
  else if (t.dataset.set) { storeSet = t.dataset.set; withFocusKept(renderStore); $(`[data-set="${storeSet}"]`).focus(); }
  else if (t.dataset.piece) { readyPiece = t.dataset.piece; redrawCards(); const b = $(`#view-${currentView} [data-piece="${readyPiece}"]`); if (b) b.focus(); }
  else if (t.dataset.jump) scrollToSection(t.dataset.jump);
}
function bindStore() {
  $('#view-store').addEventListener('click', onStoreClick);
  $('#ready').addEventListener('click', onStoreClick);
}
