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
let railPick = null;   // the piece open in the sheet: { kind, designId, colorId, index, size }

function homeRailItems() {
  if (!productOk('hoodie')) return [];
  return readyDesigns('all').slice(0, RAIL_DESIGNS).map((d, i) => {
    // only colours we have a real photo of: the others would be drawn
    const color = C(PHOTO_COLORS[i % PHOTO_COLORS.length]) || cat().colors[0];
    const price = computePrice(quickConfig('hoodie', color.id, 'L'), cat(), store.offers);
    return { name: d.name, tag: fmt(price.unit), picture: photoHoodie(color.id, d.id),
      data: `data-rail-design="${d.id}" data-rail-color="${color.id}"` };
  });
}
const clothesRailItems = () => HUNG_CLOTHES.map((item, i) => ({
  name: item.name, tag: 'اسأل على واتساب',
  picture: `<img src="${railPhoto(item.image)}" alt="" width="520" height="720" loading="lazy" decoding="async">`,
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
const sizeButtons = () => `<div class="chips rail-sizes" role="group" aria-label="المقاس">${cat().sizes.map(s =>
  `<button type="button" data-rail-size="${s}" aria-pressed="${s === railPick.size}" dir="ltr">${s}</button>`).join('')}</div>`;

function railSheetHtml() {
  if (railPick.kind === 'clothes') {
    const item = HUNG_CLOTHES[railPick.index];
    const href = whatsappLink('أهلاً زيّك، عايز ' + item.name + ' الجاهز مقاس ' + railPick.size + '.');
    return `<div class="rail-sheet"><div class="rail-big"><img src="${railPhoto(item.image)}" alt="${esc(item.name)}"></div>
      <div class="rail-info"><p class="muted">قطعة جاهزة من غير طباعة. السعر والمقاسات المتاحة بنأكدهم على واتساب.</p>
      ${sizeButtons()}
      ${href ? `<a class="btn btn-volt btn-block" href="${esc(href)}" target="_blank" rel="noopener">اطلبه على واتساب</a>` : ''}</div></div>`;
  }
  const color = C(railPick.colorId), price = computePrice(quickConfig('hoodie', color.id, railPick.size), cat(), store.offers);
  return `<div class="rail-sheet"><div class="rail-big">${photoHoodie(color.id, railPick.designId)}</div>
    <div class="rail-info"><p class="price num">${priceHtml(price)} <small class="muted">هودي ${esc(color.name)} · طباعة DTF على الصدر</small></p>
    <div class="cdots" role="group" aria-label="اللون">${cat().colors.map(c =>
      `<button type="button" class="cdot" data-rail-tint="${c.id}" aria-label="${esc(c.name)}" aria-pressed="${c.id === color.id}"><i style="background:${c.hex}"></i></button>`).join('')}</div>
    ${sizeButtons()}
    <button type="button" class="btn btn-volt btn-block" data-rail-add>ضيف للسلة</button>
    <button type="button" class="link-btn" data-rail-edit>عدّل في المصمم</button></div></div>`;
}
function openRailPiece(button) {
  const d = button.dataset;
  railPick = d.railClothes !== undefined
    ? { kind: 'clothes', index: Number(d.railClothes), size: 'L' }
    : { kind: 'design', designId: d.railDesign, colorId: d.railColor, size: 'L' };
  const name = railPick.kind === 'clothes' ? HUNG_CLOTHES[railPick.index].name : libById(railPick.designId).name;
  button.focus({ preventScroll: true }); // the sheet returns focus here; some browsers don't focus on click
  openSheet(name, railSheetHtml());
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
  else if (t.hasAttribute('data-rail-add')) { addReadyPiece('hoodie', railPick.colorId, railPick.size, railPick.designId); closeSheet(); }
  else if (t.hasAttribute('data-rail-edit')) { const pick = railPick; closeSheet(); openInDesigner('hoodie', pick.colorId, pick.designId); }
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
