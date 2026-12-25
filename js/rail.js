'use strict';
/* =====================================================================
   RAIL — pieces hanging side-on from a rail: slide along it, point at one
   and it turns to face you, press it for its sizes. The home rail carries
   our designs (to the cart); the store rail carries the ready-made clothes
   (asked for on WhatsApp until they have prices and stock).
   ===================================================================== */
const HUNG_CLOTHES = [
  { image: 'burgundy', name: 'هودي نبيتي' }, { image: 'teal', name: 'هودي أخضر بترولي' },
  { image: 'light-blue', name: 'هودي لبني' }, { image: 'brown', name: 'هودي بني' },
  { image: 'charcoal', name: 'هودي رمادي غامق' }
];
const RAIL_DESIGNS = 18;
const railPhoto = name => `assets/rail/${name}.webp?v=${IMAGE_VERSION}`;
const HANGER_SVG = '<svg class="hook" viewBox="0 0 80 44" aria-hidden="true"><path d="M40 20c0-5 7-5 7-11a7 7 0 0 0-14 0M40 20L6 38q-3 4 2 4h64q5 0 2-4z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let railPick = null;   // the piece open in the sheet: { kind, productId, designId, colorId, index, size }

function homeRailItems() {
  if (!productOk('hoodie')) return [];
  const own = colorsOfProduct('hoodie');   // only the colours this piece is sold in
  const shown = homeDesigns().map(d => d.id);   // already in the grid above
  return readyDesigns('all').filter(d => shown.indexOf(d.id) === -1).slice(0, RAIL_DESIGNS).map((d, i) => {
    const color = own.find(c => c.id === FEATURED[d.id]) || own[i % own.length] || cat().colors[0];
    const price = computePrice(quickConfig('hoodie', color.id, 'L'), cat(), store.offers);
    return { name: d.name, tag: fmt(price.unit), picture: photoHoodie(color.id, d.id),
      data: `data-rail-design="${d.id}" data-rail-color="${color.id}"` };
  });
}
const clothesRailItems = () => HUNG_CLOTHES.map((item, i) => ({
  name: item.name, tag: 'اسأل على واتساب',
  picture: `<img src="${railPhoto(item.image)}" alt="" width="520" height="720" decoding="async">`,   // turned side-on, a lazy picture is never fetched
  data: `data-rail-clothes="${i}"`
}));

function renderRail(host, items, title) {
  if (!host) return;
  host.hidden = !items.length;
  host.innerHTML = `<div class="rail-tools">
      <button type="button" class="icon-btn" data-rail-step="-1" aria-label="اسحب الشماعة شمال">‹</button>
      <button type="button" class="icon-btn" data-rail-step="1" aria-label="اسحب الشماعة يمين">›</button>
    </div>
    <div class="rail" dir="ltr" role="group" aria-label="${esc(title)}">
      ${items.map((item, i) => `<button type="button" class="hanger" style="--n:${i % 5}" ${item.data} aria-label="${esc(item.name)}، ${esc(item.tag)}">
        <span class="swing">${HANGER_SVG}<span class="turn">${item.picture}</span><span class="rail-tag" dir="rtl">${esc(item.tag)}</span></span>
      </button>`).join('')}
    </div>`;
  watchRail(host);
}
/* Nothing sways while the rail is off screen. */
let railWatcher = null;
function watchRail(host) {
  if (!('IntersectionObserver' in window)) return;
  if (!railWatcher) railWatcher = new IntersectionObserver(entries => entries.forEach(e => e.target.classList.toggle('still', !e.isIntersecting)));
  railWatcher.observe(host);
}
const renderHomeRail = () => renderRail($('#home-rail'), homeRailItems(), 'تصميمات زيّك على الشماعة');
const renderStoreRail = () => renderRail($('#store-rail'), clothesRailItems(), 'الملابس الجاهزة على الشماعة');

/* ---------- one piece, opened ---------- */
const sizesOfPick = () => railPick.kind === 'clothes' ? cat().sizes : sizesOfProduct(railPick.productId);
const sizeButtons = () => `<div class="chips rail-sizes" role="group" aria-label="المقاس">${sizesOfPick().map(s =>
  `<button type="button" data-rail-size="${s}" aria-pressed="${s === railPick.size}" dir="ltr">${s}</button>`).join('')}</div>`;

const BACK_TO_PIECE = '<button type="button" class="link-btn" data-rail-back>ارجع للقطعة</button>';

function railSheetHtml() {
  if (railPick.kind === 'clothes') {
    const item = HUNG_CLOTHES[railPick.index];
    const href = whatsappLink('أهلاً زيّك، عايز ' + item.name + ' الجاهز مقاس ' + railPick.size + '.');
    return `<div class="rail-sheet"><div class="rail-big"><img src="${railPhoto(item.image)}" alt="${esc(item.name)}"></div>
      <div class="rail-info"><p class="muted">قطعة جاهزة من غير طباعة. السعر والمقاسات المتاحة بنأكدهم على واتساب.</p>
      ${sizeButtons()}
      ${href ? `<a class="btn btn-volt btn-block" href="${esc(href)}" target="_blank" rel="noopener">اطلبه على واتساب</a>` : ''}</div></div>`;
  }
  const { productId, designId } = railPick;
  const color = C(railPick.colorId), price = computePrice(quickConfig(productId, color.id, railPick.size), cat(), store.offers);
  const fits = READY_PIECES.filter(productOk);
  return `<div class="rail-sheet"><div class="rail-big">${photoHoodie(color.id, designId)}</div>
    <div class="rail-info"><p class="price num">${priceHtml(price)}</p>
    <p class="muted">${esc(F(quickConfig(productId, color.id, railPick.size).fabricId).name)} · طباعة DTF على الصدر</p>
    ${libById(designId).texture ? '<p class="hint">الشكل البارز ده مرسوم: الطبعة نفسها ناعمة، مش تطريز.</p>' : ''}
    ${fits.length > 1 ? `<div class="pick-label">القصّة</div><div class="chips rail-sizes" role="group" aria-label="القصّة">${fits.map(id =>
      `<button type="button" data-rail-fit="${id}" aria-pressed="${id === productId}">${esc(P(id).name)}</button>`).join('')}</div>` : ''}
    ${productId === 'slim' ? '<p class="hint">الصورة للون والتصميم. السليم أضيق من اللي في الصورة.</p>' : ''}
    <div class="pick-label">اللون <span>${esc(color.name)}</span></div>
    <div class="cdots" role="group" aria-label="اللون">${colorsOfProduct(productId).map(c =>
      `<button type="button" class="cdot" data-rail-tint="${c.id}" aria-label="${esc(c.name)}" aria-pressed="${c.id === color.id}"><i style="background:${c.hex}"></i></button>`).join('')}</div>
    <div class="pick-label">المقاس <button type="button" class="link-btn" data-rail-guide>دليل المقاسات</button></div>
    ${sizeButtons()}
    <div class="rail-buy"><button type="button" class="btn btn-volt btn-block" data-rail-add>ضيف للسلة</button></div>
    <button type="button" class="link-btn" data-rail-edit>عدّل في المصمم</button></div></div>`;
}
function openRailPiece(button) {
  const d = button.dataset;
  if (d.railClothes === undefined) { openDesignSheet({ productId: 'hoodie', designId: d.railDesign, colorId: d.railColor }, button); return; }
  railPick = { kind: 'clothes', index: Number(d.railClothes), size: 'L' };
  button.focus({ preventScroll: true }); // the sheet returns focus here; some browsers don't focus on click
  openSheet(HUNG_CLOTHES[railPick.index].name, railSheetHtml());
}
/* The quick view of one design: fit, colour, size, then the cart. Used by the rail, the cards and the season banner. */
function openDesignSheet(pick, opener) {
  railPick = Object.assign({ kind: 'design', size: 'L' }, pick);
  if (!productOk(railPick.productId)) railPick = Object.assign({}, railPick, fitChange(pieceNow()));
  if (opener) opener.focus({ preventScroll: true });
  openSheet(libById(railPick.designId).name, railSheetHtml());
}
/* Another fit keeps the colour and size when it comes in them. */
function fitChange(productId) {
  const keep = (list, now) => list.indexOf(now) !== -1 ? now : list[0];
  return { productId, colorId: keep(colorsOfProduct(productId).map(c => c.id), railPick.colorId), size: keep(sizesOfProduct(productId), railPick.size) };
}
function changeRailPick(change, focusSelector) {
  railPick = Object.assign({}, railPick, change);
  $('#sheet-body').innerHTML = railSheetHtml();
  const next = $(focusSelector, $('#sheet-body'));
  if (next) next.focus();
}
function onRailSheetClick(e) {
  const t = e.target.closest('button');
  if (!t || !railPick) return;
  const d = t.dataset;
  if (d.railSize) changeRailPick({ size: d.railSize }, `[data-rail-size="${d.railSize}"]`);
  else if (d.railTint) changeRailPick({ colorId: d.railTint }, `[data-rail-tint="${d.railTint}"]`);
  else if (d.railFit) changeRailPick(fitChange(d.railFit), `[data-rail-fit="${d.railFit}"]`);
  else if (t.hasAttribute('data-rail-guide')) { $('#sheet-title').textContent = 'دليل المقاسات'; $('#sheet-body').innerHTML = BACK_TO_PIECE + sizeGuideHtml(railPick.productId); $('[data-rail-back]').focus(); }
  else if (t.hasAttribute('data-rail-back')) { $('#sheet-title').textContent = libById(railPick.designId).name; changeRailPick({}, '[data-rail-guide]'); }
  else if (t.hasAttribute('data-rail-add')) { addReadyPiece(railPick.productId, railPick.colorId, railPick.size, railPick.designId); closeSheet(); }
  else if (t.hasAttribute('data-rail-edit')) { const pick = railPick; closeSheet(); openInDesigner(pick.productId, pick.colorId, pick.designId); }
}
function onRailClick(e) {
  const step = e.target.closest('[data-rail-step]');
  if (step) {
    const rail = $('.rail', step.closest('.rail-host'));
    rail.scrollBy({ left: Number(step.dataset.railStep) * rail.clientWidth * 0.7, behavior: reduceMotion ? 'auto' : 'smooth' });
    return;
  }
  const piece = e.target.closest('.hanger');
  if (piece) openRailPiece(piece);
}
function bindRail() {
  $('#view-home').addEventListener('click', onRailClick);
  $('#view-store').addEventListener('click', onRailClick);
  $('#sheet-body').addEventListener('click', onRailSheetClick);
}
