'use strict';
/* =====================================================================
   STORE — real-photo hoodie mockups, ready designs that go straight to
   the cart, and the ready-made clothes (#store and the home section).
   ===================================================================== */
const IMAGE_VERSION = 8;
/* Colours that have a hoodie photo (app/scripts/site-images.mjs); others are drawn. */
const PHOTO_COLORS = ['black', 'offwhite', 'olive', 'beige', 'burgundy', 'petrol', 'brown', 'babyblue', 'champagne'];
const hoodiePhoto = colorId => `assets/hoodie/${colorId}.webp?v=${IMAGE_VERSION}`;

/* One design as markup. Picture artwork becomes a plain <img>, so a long page fetches it only when it is reached. */
function artTag(design, ink, cls) {
  const art = design.svg(ink.p, ink.a);
  const file = /^<image href="([^"]+)"/.exec(art);
  return file ? `<img class="${cls}" src="${file[1]}" alt="" width="400" height="400" loading="lazy" decoding="async">`
    : `<svg class="${cls}" viewBox="0 0 400 400" aria-hidden="true">${art}</svg>`;
}

/* A photographed hoodie with a library design on the chest. */
function photoHoodie(colorId, designId) {
  const color = C(colorId) || cat().colors[0];
  const design = libById(designId);
  if (PHOTO_COLORS.indexOf(color.id) === -1) {
    return renderGarment({ productId: 'hoodie', colorId: color.id, side: 'front', design: { kind: 'library', id: designId }, placements: ['chest'], printSize: 'A4', fx: 0.5, fy: 0.25 });
  }
  const print = design ? artTag(design, printInk(color.light), 'ph-print') : '';
  return `<span class="ph"><img src="${hoodiePhoto(color.id)}" alt="" width="760" height="732" loading="lazy" decoding="async">${print}</span>`;
}

/* A customer's own piece on the photographed hoodie: the print keeps its size, place, angle and method look.
   Each view says how garment units (js/garment.js) land on the 760 x 732 photo: scale, and the photo point of one garment point. */
const PHOTO_W = 760, PHOTO_H = 732;
const PHOTO_VIEWS = {
  front: { scale: 1.908, unit: { x: 200, y: 171.9 }, at: { x: 380, y: 333 }, floor: 445 },   // an A4 chest print fills .ph-print; floor = top of the pocket
  back: { scale: 1.28, unit: { x: 128, y: 190 }, at: { x: 285, y: 246 }, floor: PHOTO_H }    // measured by app/scripts/hoodie-back.ts
};
const PHOTO_SLEEVES = [{ x: 648, y: 345, turn: -14 }, { x: 112, y: 345, turn: 14 }];
const PHOTO_SLEEVE_SIZE = 58;

function photoPiece({ config, design, layout }) {
  const { productId, colorId, printSize, methodId } = config, placed = config.placements || [];
  const color = C(colorId);
  if (!color || READY_PIECES.indexOf(productId) === -1 || PHOTO_COLORS.indexOf(colorId) === -1) return '';
  const side = placed.indexOf('chest') === -1 && placed.indexOf('back') !== -1 ? 'back' : 'front';
  const view = PHOTO_VIEWS[side], { scale = 1, rot = 0, pos = null } = layout || {};
  const onPhoto = (box, turn) => {
    const half = box.size / 2;
    return `<g transform="rotate(${Number(turn) || 0} ${(box.x + half).toFixed(1)} ${(box.y + half).toFixed(1)})">${designMarkup(design, box, color.light)}</g>`;
  };
  let art = '';
  if (design && placed.indexOf(side === 'back' ? 'back' : 'chest') !== -1) {
    const box = boxAt(productId, side, printSize, scale, printCenter(productId, side, pos));
    const size = box.size * view.scale, moved = pos && pos[side];
    const x = view.at.x + (box.x - view.unit.x) * view.scale, y = view.at.y + (box.y - view.unit.y) * view.scale;
    art += onPhoto({ x, y: moved ? y : Math.min(y, view.floor - size), size }, rot);
  }
  if (design && side === 'front' && placed.indexOf('sleeve') !== -1) {
    art += PHOTO_SLEEVES.map(s => onPhoto({ x: s.x - PHOTO_SLEEVE_SIZE / 2, y: s.y - PHOTO_SLEEVE_SIZE / 2, size: PHOTO_SLEEVE_SIZE }, s.turn)).join('');
  }
  const id = nextGid(), filter = printFilterDef(id, methodId, 1);
  const photo = side === 'back' ? `assets/hoodie/back-${colorId}.webp?v=${IMAGE_VERSION}` : hoodiePhoto(colorId);
  return `<span class="ph"><img src="${photo}" alt="" width="${PHOTO_W}" height="${PHOTO_H}" decoding="async"><svg class="ph-art" viewBox="0 0 ${PHOTO_W} ${PHOTO_H}" aria-hidden="true">${filter ? `<defs>${filter}</defs>` : ''}<g${filter ? ` filter="url(#${id})"` : ''}>${art}</g></svg></span>`;
}

/* ---------- ready designs: one card, used on the home page and in the store ---------- */
const READY_ON_HOME = 12;
/* The designs we lead with, on the colour each one looks best on. */
const FEATURED = {
  own01: 'black', ar01: 'burgundy', own07: 'black', own02: 'offwhite',
  en01: 'olive', own04: 'black', own05: 'offwhite', art01: 'burgundy',
  own03: 'olive', own06: 'black', g04: 'burgundy', art08: 'black',
  ar07: 'olive', art22: 'olive', g07: 'offwhite',
  xmassanta: 'black', xmasdeer: 'offwhite', xmasmerry: 'olive', xmashoho: 'black'
};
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
/* The running season first, then the featured ones, then the rest in library order. */
function readyDesigns(set) {
  const lead = Object.keys(FEATURED);
  const rank = d => d.season ? 0 : lead.indexOf(d.id) !== -1 ? 1 + lead.indexOf(d.id) : 100;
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
  return own.find(c => c.id === picked) || own.find(c => c.id === FEATURED[designId]) || own[index % own.length] || cat().colors[0];
}

function readyCard(d, index) {
  const piece = pieceNow();
  const color = cardColor(piece, d.id, index);
  const pr = computePrice(quickConfig(piece, color.id, 'L'), cat(), store.offers);
  const dots = colorsOfProduct(piece).map(c =>
    `<button type="button" class="cdot" data-dot="${c.id}" aria-label="${esc(d.name)} على ${esc(c.name)}" aria-pressed="${c.id === color.id}"><i style="background:${c.hex}"></i></button>`).join('');
  return `
    <article class="ready-card" data-design="${d.id}" data-color="${color.id}">
      <button type="button" class="stage" data-open-design="${d.id}" aria-label="${esc(d.name)}، شوف المقاسات والألوان">${mockup(piece, color.id, d.id)}</button>
      <div class="body">
        <h3>${esc(d.name)}</h3>
        <span class="price num">${priceHtml(pr)}</span>
        <div class="cdots" role="group" aria-label="لون القطعة">${dots}</div>
      </div>
    </article>`;
}
const pieceToggle = () => `<div class="seg piece-toggle" role="group" aria-label="القطعة">${READY_PIECES.filter(id => P(id)).map(id =>
  `<button type="button" data-piece="${id}" aria-pressed="${id === pieceNow()}">${esc(P(id).name)}</button>`).join('')}</div>`;

/* The home page leads with the featured designs; the season has its own banner. */
const homeDesigns = () => readyDesigns('all').filter(d => !d.season).slice(0, READY_ON_HOME);

function renderReady() {
  renderHomeRail(); // rail.js
  $('#ready-grid').innerHTML = homeDesigns().map(readyCard).join('');
}

/* ---------- ready-made clothes: real photos; price and sizes are confirmed on WhatsApp ---------- */
const READY_CLOTHES = [
  { image: 'hoodie-grey', name: 'هودي رمادي ملانج' }, { image: 'zip-grey', name: 'زيب هودي رمادي' }, { image: 'hoodie-red', name: 'هودي أحمر' }
];
function clothesCard(item) {
  const href = whatsappLink('أهلاً زيّك، عايز أعرف سعر ومقاسات ' + item.name + ' الجاهز.');
  return `<article class="clothes-card">
    <img src="assets/ready/${item.image}.webp?v=${IMAGE_VERSION}" alt="${esc(item.name)}" width="640" height="800" loading="lazy" decoding="async">
    <div class="body"><h3>${esc(item.name)}</h3>    ${href ? `<a class="btn btn-volt btn-sm btn-block" href="${esc(href)}" target="_blank" rel="noopener">اسأل واطلب</a>` : ''}</div>
  </article>`;
}

function renderStore() {
  const sets = DESIGN_SETS.filter(s => s.id === 'all' || readyDesigns(s.id).length);
  if (!sets.some(s => s.id === storeSet)) storeSet = 'all';
  $('#view-store').innerHTML = `<div class="wrap store">
    <div class="store-head"><h1>المتجر</h1>
      <nav class="store-jump" aria-label="أقسام المتجر">
        <button type="button" data-jump="store-designs">بتصميمات زيّك</button>
        <button type="button" data-jump="store-clothes">ملابس جاهزة سادة</button>
      </nav></div>
    <section id="store-designs" aria-labelledby="store-designs-title" tabindex="-1">
      <h2 class="visually-hidden" id="store-designs-title">هوديز بتصميمات زيّك</h2>
      <div class="store-filters">${pieceToggle()}
        <div class="set-chips" role="group" aria-label="نوع التصميم">${sets.map(s => `<button type="button" data-set="${s.id}" aria-pressed="${s.id === storeSet}">${esc(s.name)}</button>`).join('')}</div>
      </div>
      <div class="ready-grid" id="store-grid">${readyDesigns(storeSet).map(readyCard).join('')}</div>
    </section>
    <section id="store-clothes" aria-labelledby="store-clothes-title" tabindex="-1">
      <h2 class="section-title" id="store-clothes-title">ملابس جاهزة سادة</h2>
      <p class="muted">من غير طباعة. السعر والمقاسات المتاحة على واتساب.</p>
      <div class="rail-host" id="store-rail"></div>
      <div class="clothes-grid">${READY_CLOTHES.map(clothesCard).join('')}</div>
    </section>
  </div>`;
  renderStoreRail(); // rail.js
}

/* ---------- what the cards do ---------- */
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
  else if (t.dataset.openDesign) openDesignSheet({ productId: pieceNow(), designId: t.dataset.openDesign, colorId: card.dataset.color }, t);
  else if (t.dataset.set) { storeSet = t.dataset.set; withFocusKept(renderStore); $(`[data-set="${storeSet}"]`).focus(); }
  else if (t.dataset.piece) { readyPiece = t.dataset.piece; redrawCards(); const b = $(`#view-${currentView} [data-piece="${readyPiece}"]`); if (b) b.focus(); }
  else if (t.dataset.jump) scrollToSection(t.dataset.jump);
}
function bindStore() {
  $('#view-store').addEventListener('click', onStoreClick);
  $('#ready').addEventListener('click', onStoreClick);
}
