'use strict';
/* =====================================================================
   GLOBAL WIRING + BOOT
   ===================================================================== */
function bindGlobal() {
  $('#menu-btn').addEventListener('click', () => {
    const nav = $('#mobile-nav'), open = nav.hidden;
    nav.hidden = !open;
    $('#menu-btn').setAttribute('aria-expanded', String(open));
    $('#menu-btn').setAttribute('aria-label', open ? 'اقفل القائمة' : 'افتح القائمة');
  });
  // "للفرق والشركات" / "شوف التصميمات الجاهزة": go home (plain #home) then scroll to the section.
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-scroll]');
    if (!a) return;
    e.preventDefault();
    closeMenu();
    if (currentView !== 'home') { pendingScroll = a.dataset.scroll; location.hash = 'home'; }
    else scrollToSection(a.dataset.scroll);
  });
  $('#skip-link').addEventListener('click', e => { e.preventDefault(); const m = $('#view-' + currentView); m.focus(); });

  // light / dark switch
  const tb = $('#theme-btn');
  const syncTheme = () => { const dark = document.documentElement.getAttribute('data-theme') === 'dark'; tb.setAttribute('aria-pressed', String(dark)); tb.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الغامق'); };
  syncTheme();
  tb.addEventListener('click', () => {
    const dark = document.documentElement.getAttribute('data-theme') !== 'dark';
    if (dark) document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('zayak-theme', dark ? 'dark' : 'light'); } catch (e) { /* ignore */ }
    syncTheme();
  });
  // promo code: copy on tap
  $('#promo-code').addEventListener('click', () => {
    const done = () => toast('اتنسخ الكود ZAYAK10. حطه في السلة وخد خصم 10%.');
    try { navigator.clipboard.writeText('ZAYAK10').then(done, () => toast('الكود: ZAYAK10. اكتبه في السلة.')); } catch (e) { toast('الكود: ZAYAK10. اكتبه في السلة.'); }
  });

  // hero colour dots
  $('#hero-swatches').addEventListener('click', e => { const b = e.target.closest('[data-hero-color]'); if (b) heroPick(b.dataset.heroColor); });

  // categories → open the customizer on that product
  $('#cat-grid').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (!b || b.disabled) return;
    const look = CAT_LOOK[b.dataset.cat] || ['black'];
    Object.assign(dz, { productId: b.dataset.cat, colorId: look[0], side: 'front' });
    goDesign();
  });

  // print effects close-up
  $('#fx-list').addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b && b.dataset.fx !== fxCurrent) { fxCurrent = b.dataset.fx; renderFx(true); $('#fxt-' + fxCurrent).focus({ preventScroll: true }); } });
  $('#fx-list').addEventListener('keydown', onFxKey);
  $('#fx-panel').addEventListener('click', e => { const b = e.target.closest('[data-fx-try]'); if (b) tryMethod(b.dataset.fxTry); });

  // size guide (anywhere) + sheet controls
  document.addEventListener('click', e => { const b = e.target.closest('[data-size-guide]'); if (b) { e.preventDefault(); openSizeGuide(); } });
  $('#sheet-body').addEventListener('click', e => { const b = e.target.closest('[data-sg]'); if (b) { $('#sheet-body').innerHTML = sizeGuideHtml(b.dataset.sg); const nb = $('[data-sg="' + b.dataset.sg + '"]', $('#sheet-body')); if (nb) nb.focus(); } });
  $('#sheet-close').addEventListener('click', closeSheet);
  $('#sheet').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeSheet(); } else trapTab($('#sheet'), e); });

  // reading progress + journey line
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  $('#ready-grid').addEventListener('click', e => {
    const dot = e.target.closest('.cdot');
    if (dot) { onReadyDot(dot); return; }
    const b = e.target.closest('[data-order-design]');
    if (!b) return;
    Object.assign(dz, { productId: 'tee', colorId: b.dataset.color, side: 'front', tab: 'library', design: { kind: 'library', id: b.dataset.orderDesign }, fx: 0.5, fy: 0.2 });
    if (!dz.placements.length || dz.placements.indexOf('chest') === -1) dz.placements = ['chest'].concat(dz.placements);
    goDesign();
  });
  $('#b2b-range').addEventListener('input', renderB2B);
  $('#b2b-cta').addEventListener('click', () => {
    const qty = Number($('#b2b-range').value) || 1, cfg = b2bConfig(qty);
    Object.assign(dz, { productId: 'tee', fabricId: 'light', methodId: cfg.methodId, placements: ['chest'], printSize: 'A4', qty, side: 'front' });
    const q = $('#dz-qty'); if (q) q.value = qty;
    goDesign();
    toast('الكمية ' + qty + ' قطعة جاهزة. اختار اللون والتصميم.');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#mobile-nav').hidden) { closeMenu(); $('#menu-btn').focus(); } });
}

