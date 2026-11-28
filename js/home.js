'use strict';
/* =====================================================================
   HOME
   ===================================================================== */
const HERO_FRAMES = [
  { p: 'tee', c: 'black', d: 'equal', m: 'DTF' },
  { p: 'hoodie', c: 'offwhite', d: 'sun', m: 'تطريز' },
  { p: 'oversize', c: 'olive', d: 'waves', m: 'سكرين' },
  { p: 'sweat', c: 'navy', d: 'mood', m: 'فوم' },
  { p: 'tee', c: 'beige', d: 'pyramids', m: 'رابر' },
  { p: 'hoodie', c: 'black', d: 'rahty', m: 'DTF' }
];
const HERO_METHOD_ID = { 'DTF': 'dtf', 'تطريز': 'emb', 'سكرين': 'screen', 'فوم': 'foam', 'رابر': 'rubber' };
let heroIdx = 0, heroTimer = null, heroOnScreen = true, heroInView = true;
let heroPaused = false, heroColor = null, heroResumeT = null; // set when the visitor picks a colour
function heroFrame() { const f = HERO_FRAMES[heroIdx]; return heroColor ? Object.assign({}, f, { c: heroColor }) : f; }
function heroFrameSvg(f, prevColorId) { return renderGarment({ productId: f.p, colorId: f.c, prevColorId, side: 'front', design: { kind: 'library', id: f.d }, placements: ['chest'], printSize: 'A4', scale: 1, fx: 0.5, fy: 0.25, effect: HERO_METHOD_ID[f.m] }); }
function heroTagText(f) { return P(f.p).name + ' ' + C(f.c).name + ' · ' + f.m; }
function heroInit() {
  $('#hero-a').innerHTML = heroFrameSvg(HERO_FRAMES[0]);
  $('#hero-tag').textContent = heroTagText(HERO_FRAMES[0]);
  renderHeroSwatches();
  init3dHero();
  if (!hero3d) heroTiltInit(); // the 3D model has its own motion
  if (reduceMotion) { $('#hero-stage').classList.add('idle'); return; } // static garment, no cycling
  const stage = $('#hero-stage');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => { heroInView = es[0].isIntersecting; heroSync(); }, { threshold: 0.1 }).observe(stage);
  }
  document.addEventListener('visibilitychange', heroSync);
  heroSync();
}
function heroSetVisible(onHome) { heroOnScreen = onHome; heroSync(); marqueeSync(); }
function heroSync() {
  const visible = !reduceMotion && heroOnScreen && heroInView && !document.hidden;
  const run = visible && !heroPaused;
  if (run && !heroTimer) heroTimer = setInterval(heroStep, 3000);
  if (!run && heroTimer) { clearInterval(heroTimer); heroTimer = null; }
  $('#hero-stage').classList.toggle('idle', !visible); // floating chips stop when nobody sees them
}
/* Two stacked layers: render next frame into the hidden one, then swap classes (opacity+transform crossfade). */
function heroStep() {
  heroIdx = (heroIdx + 1) % HERO_FRAMES.length;
  heroColor = null;
  $('#hero-tag').textContent = heroTagText(HERO_FRAMES[heroIdx]);
  markHeroSwatches();
  if (hero3d) { hero3d.update(heroLook(HERO_FRAMES[heroIdx])); return; }
  const a = $('#hero-a'), b = $('#hero-b');
  const showing = a.classList.contains('off') ? b : a;
  const next = showing === a ? b : a;
  next.innerHTML = heroFrameSvg(HERO_FRAMES[heroIdx]);
  next.classList.remove('off'); next.removeAttribute('aria-hidden');
  showing.classList.add('off'); showing.setAttribute('aria-hidden', 'true');
  $('#hero-tag').textContent = heroTagText(HERO_FRAMES[heroIdx]);
  markHeroSwatches();
}
/* Colour dots under the hero: recolour the garment on the spot, pause the cycle for a few seconds. */
function renderHeroSwatches() {
  $('#hero-swatches').innerHTML = '<span class="lbl">جرّب لون:</span>' + cat().colors.map(c =>
    `<button type="button" class="hs" data-hero-color="${c.id}" aria-label="${esc(c.name)}" aria-pressed="false"><i style="background:${c.hex}"></i></button>`).join('');
  markHeroSwatches();
}
function markHeroSwatches() { const cur = heroFrame().c; $$('#hero-swatches .hs').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.heroColor === cur))); }
function heroPick(colorId) {
  const a = $('#hero-a');
  const showing = a.classList.contains('off') ? $('#hero-b') : a;
  const prev = heroFrame().c;
  heroColor = colorId;
  const f = heroFrame();
  if (hero3d) hero3d.update(heroLook(f)); else showing.innerHTML = heroFrameSvg(f, prev);
  $('#hero-tag').textContent = heroTagText(f);
  markHeroSwatches();
  heroPaused = true; heroSync();
  clearTimeout(heroResumeT);
  heroResumeT = setTimeout(() => { heroPaused = false; heroSync(); }, 7000);
}
/* Gentle 3D tilt that follows the mouse (desktop only, off with reduced motion). */
function heroTiltInit() {
  if (reduceMotion || !(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches)) return;
  const st = $('#hero-stage'), t = $('#hero-tilt');
  st.addEventListener('pointermove', e => {
    const r = st.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    t.style.setProperty('--ry', (x * 16).toFixed(2) + 'deg');
    t.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg');
  });
  st.addEventListener('pointerleave', () => { t.style.setProperty('--ry', '0deg'); t.style.setProperty('--rx', '0deg'); });
}

function heroHeadlineEntrance() {
  if (reduceMotion) return;
  const words = $$('.hero h1 .w');
  // Words are visible at rest; we only animate FROM an offset state.
  if (window.gsap) {
    window.gsap.from(words, { yPercent: 45, opacity: 0, duration: 0.55, stagger: 0.08, ease: 'power3.out', immediateRender: true });
  } else if (words[0] && words[0].animate) {
    words.forEach((w, i) => w.animate([{ transform: 'translateY(45%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 550, delay: i * 80, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
  }
}

const MARQUEE_ITEMS = ['DTF', 'رابر', 'فينيل', 'فوم', 'سبليميشن', 'سكرين', 'تطريز', 'UV DTF'];
let marqueeInView = true;
function marqueeInit() {
  const items = MARQUEE_ITEMS.map(t => `<span class="marquee-item" dir="auto">${esc(t)}</span>`).join('');
  const dups = MARQUEE_ITEMS.map(t => `<span class="marquee-item dup" dir="auto">${esc(t)}</span>`).join('');
  $('#marquee-track').innerHTML = items + dups; // duplicated once so translateX(-50%) loops seamlessly
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { marqueeInView = es[0].isIntersecting; marqueeSync(); }).observe($('#marquee'));
  document.addEventListener('visibilitychange', marqueeSync);
}
function marqueeSync() { $('#marquee').classList.toggle('paused', !(marqueeInView && heroOnScreen && !document.hidden)); }

function revealInit() {
  if (reduceMotion || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  $$('.reveal').forEach(el => io.observe(el));
}

/* Price shown on ready-design cards: regular tee, light cotton, DTF chest A4, 1 piece. */
function readyConfig() { return { productId: 'tee', fabricId: 'light', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1 }; }
function priceHtml(pr) {
  if (!pr) return '';
  return pr.offerPct ? `${fmt(pr.unit)}<s>${fmt(pr.unitBeforeOffer)}</s>` : fmt(pr.unit);
}
const READY_COLORS = ['black', 'offwhite', 'olive', 'navy', 'white', 'grey'];
const READY_DOTS = ['black', 'white', 'navy', 'olive', 'beige'];
function readyGarment(designId, colorId, prevColorId) {
  return renderGarment({ productId: 'tee', colorId, prevColorId, side: 'front', design: { kind: 'library', id: designId }, placements: ['chest'], printSize: 'A4', scale: 1, fx: 0.5, fy: 0.25 });
}
function renderReady() {
  const pr = computePrice(readyConfig(), cat(), store.offers);
  $('#ready-grid').innerHTML = libShown().filter(d => d.ready).map((d, i) => {
    const col = READY_COLORS[i % READY_COLORS.length];
    const dots = READY_DOTS.concat(READY_DOTS.indexOf(col) === -1 ? [col] : []).map(cid => {
      const c = C(cid);
      return c ? `<button type="button" class="cdot" data-dot="${cid}" aria-label="${esc(d.name)} على ${esc(c.name)}" aria-pressed="${cid === col}"><i style="background:${c.hex}"></i></button>` : '';
    }).join('');
    return `
    <article class="ready-card" data-design="${d.id}">
      <div class="stage">${readyGarment(d.id, col)}</div>
      <div class="body">
        <h3>${esc(d.name)}</h3>
        <span class="price num">${priceHtml(pr)}</span>
        <div class="cdots" role="group" aria-label="جرّب لون">${dots}</div>
        <button class="btn btn-dark btn-sm btn-block" type="button" data-order-design="${d.id}" data-color="${col}">اطلبها</button>
      </div>
    </article>`;
  }).join('');
}
/* Colour dot on a ready card: recolour that card only (crossfade) and remember it for "اطلبها". */
function onReadyDot(btn) {
  const card = btn.closest('.ready-card'), order = $('[data-order-design]', card);
  const prev = order.dataset.color, next = btn.dataset.dot;
  if (prev === next) return;
  $('.stage', card).innerHTML = readyGarment(card.dataset.design, next, prev);
  order.dataset.color = next;
  $$('.cdot', card).forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
}

/* ---------- categories ("اختار قطعتك") ---------- */
const CAT_LOOK = { tee: ['black', 'equal'], oversize: ['offwhite', 'waves'], hoodie: ['olive', 'sun'], sweat: ['navy', 'mood'] };
function renderCats() {
  const c = cat();
  $('#cat-grid').innerHTML = c.products.map(p => {
    const ok = productOk(p.id);
    const look = CAT_LOOK[p.id] || ['black', 'equal'];
    const pr = computePrice({ productId: p.id, fabricId: p.fabrics[0], methodId: 'dtf', placements: [], printSize: 'A4', qty: 1 }, c, store.offers);
    const fabrics = p.fabrics.map(F).filter(Boolean).map(f => f.name).join('، ');
    return `<button type="button" class="cat-card" data-cat="${p.id}"${ok ? '' : ' disabled'} aria-label="${esc(p.name)}${ok ? '، صمّمه دلوقتي' : '، غير متاح'}">
      <span class="stage">${renderGarment({ productId: p.id, colorId: look[0], side: 'front', design: { kind: 'library', id: look[1] }, placements: ['chest'], printSize: 'A5', scale: 1, fx: 0.5, fy: 0.2 })}</span>
      <b>${esc(p.name)}</b>
      <span class="price num">${ok ? 'من ' + priceHtml(pr) : 'غير متاح دلوقتي'}</span>
      <span class="sub">${esc(fabrics)}</span>
      <span class="go" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></span>
    </button>`;
  }).join('');
}

/* ---------- print effects close-up ---------- */
function fxInfo(id) {
  const c = cat();
  return ({
    dtf: { feel: 'ناعمة ومرنة، وألوانها كاملة بالتدرجات', best: 'الصور والرسومات الملونة والتفاصيل الكتير', min: 'من قطعة واحدة', design: 'sun' },
    rubber: { feel: 'طبقة مطاطية ناعمة فيها لمعة خفيفة', best: 'اللوجوهات والكلام بألوان سادة', min: 'من قطعة واحدة', design: 'equal' },
    vinyl: { feel: 'ألوان سادة مقصوصة بحواف حادة', best: 'النص والأرقام والأشكال البسيطة', min: 'من قطعة واحدة', design: 'rahty' },
    foam: { feel: 'بارزة ومنفوخة، بتحسها بصباعك', best: 'كلمة أو لوجو كبير عايزه يبان', min: 'من قطعة واحدة', design: 'mood' },
    sub: { feel: 'مالهاش ملمس، الحبر بيبقى جوه القماش', best: 'البوليستر الفاتح والطبعات الكبيرة', min: 'من قطعة واحدة', design: 'waves' },
    screen: { feel: 'ألوان تقيلة وقوية بتستحمل الغسيل', best: 'لوجو بلون أو اتنين على كميات', min: 'من ' + c.screenMinQty + ' قطعة', design: 'pyramids' },
    emb: { feel: 'خيط متطرز، شكل فخم وتقيل', best: 'لوجو صغير على الصدر أو كلمة', min: 'من قطعة واحدة', design: 'equal' }
  })[id] || { feel: '', best: '', min: '', design: 'equal' };
}
/* A close-up of fabric with the print on it: weave texture + lighting + the method's look. */
function fxSwatchSvg(methodId) {
  const id = nextGid();
  const light = methodId === 'sub';
  const base = light ? '#ECE6D6' : '#17171A';
  const ink = printInk(light);
  const d = libById(fxInfo(methodId).design) || LIB[0];
  const filt = printFilterDef(id + 'f', methodId, 1);
  const art = `<svg x="90" y="20" width="220" height="220" viewBox="0 0 400 400" overflow="visible">${d.svg(ink.p, ink.a)}</svg>`;
  const thread = light ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.06)';
  return `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="${id}w" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h4M0 3h4" stroke="${thread}" stroke-width=".8"/><path d="M1 0v4" stroke="${thread}" stroke-width=".5"/></pattern>
      <radialGradient id="${id}l" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="#fff" stop-opacity="${light ? '.22' : '.1'}"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
      ${filt}
    </defs>
    <rect width="400" height="300" fill="${base}"/><rect width="400" height="300" fill="url(#${id}w)"/>
    ${filt ? `<g filter="url(#${id}f)">${art}</g>` : (methodId === 'sub' ? `<g opacity=".88">${art}</g>` : art)}
    <rect width="400" height="300" fill="url(#${id}l)"/>
  </svg>`;
}
let fxCurrent = 'foam';
function renderFx(animate) {
  const c = cat();
  const list = c.methods;
  if (!list.some(m => m.id === fxCurrent)) fxCurrent = list[0] ? list[0].id : null;
  $('#fx-list').innerHTML = list.map(m => `<button type="button" role="tab" id="fxt-${m.id}" data-fx="${m.id}" aria-selected="${m.id === fxCurrent}" tabindex="${m.id === fxCurrent ? 0 : -1}" aria-controls="fx-panel" dir="auto">${esc(m.name)}</button>`).join('');
  const m = M(fxCurrent);
  if (!m) { $('#fx-panel').innerHTML = ''; return; }
  const info = fxInfo(m.id);
  $('#fx-panel').setAttribute('aria-labelledby', 'fxt-' + m.id);
  $('#fx-panel').innerHTML = `
    <div class="fx-swatch${animate && !reduceMotion ? ' swap' : ''}">${fxSwatchSvg(m.id)}</div>
    <div class="fx-info">
      <h3 dir="auto">${esc(m.name)}</h3>
      <p class="d">${esc(m.desc)}</p>
      <dl class="fx-facts">
        <div><dt>إحساسها</dt><dd>${esc(info.feel)}</dd></div>
        <div><dt>تنفع لـ</dt><dd>${esc(info.best)}</dd></div>
        <div><dt>الكمية</dt><dd>${esc(info.min)}</dd></div>
        <div><dt>السعر</dt><dd class="num">${m.available ? '+' + fmt(m.price) + ' للطبعة A4' : 'مش متاحة دلوقتي'}</dd></div>
      </dl>
      <button class="btn btn-volt" type="button" data-fx-try="${m.id}"${m.available ? '' : ' disabled'}>جرّب ${esc(m.name)} في المصمم</button>
    </div>`;
}
function onFxKey(e) {
  const tabs = $$('#fx-list [role=tab]');
  const i = tabs.indexOf(document.activeElement);
  if (i === -1) return;
  // RTL: the right arrow goes to the previous tab
  const step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const t = tabs[(i + step + tabs.length) % tabs.length];
  fxCurrent = t.dataset.fx; renderFx(true); $('#fxt-' + fxCurrent).focus();
}

/* ---------- size guide (demo measurements, in cm) ---------- */
const SIZE_GUIDE = {
  tee: { chest: [48, 51, 54, 57, 60], len: [69, 71, 73, 75, 77] },
  oversize: { chest: [56, 59, 62, 65, 68], len: [72, 74, 76, 78, 80] },
  hoodie: { chest: [54, 57, 60, 63, 66], len: [68, 70, 72, 74, 76] },
  sweat: { chest: [53, 56, 59, 62, 65], len: [66, 68, 70, 72, 74] }
};
function sizeGuideHtml(pid) {
  const c = cat(), g = SIZE_GUIDE[pid] || SIZE_GUIDE.tee;
  const tabs = c.products.map(p => `<button type="button" data-sg="${p.id}" aria-pressed="${p.id === pid}">${esc(p.name)}</button>`).join('');
  const rows = c.sizes.map((s, i) => `<tr><th scope="row" dir="ltr">${s}</th><td class="num">${g.chest[i] != null ? g.chest[i] : '—'}</td><td class="num">${g.len[i] != null ? g.len[i] : '—'}</td></tr>`).join('');
  const fig = `<svg viewBox="0 0 400 440" aria-hidden="true"><path d="M140 40 Q200 72 260 40 L330 66 L388 150 L338 182 L312 160 L314 420 Q200 428 86 420 L88 160 L62 182 L12 150 L70 66 Z" fill="none" stroke="#B4B4BD" stroke-width="4"/>
    <path d="M92 196 H308" stroke="#D6FF38" stroke-width="6"/><path d="M92 182 v28 M308 182 v28" stroke="#D6FF38" stroke-width="6"/><text x="200" y="236" text-anchor="middle" fill="#D6FF38" font-size="30" font-weight="800" font-family="Alexandria, sans-serif">الصدر</text>
    <path d="M356 70 V420" stroke="#FFFFFF" stroke-width="5" stroke-dasharray="10 8"/><text x="200" y="330" text-anchor="middle" fill="#FFFFFF" font-size="30" font-weight="800" font-family="Alexandria, sans-serif">الطول</text></svg>`;
  return `<div class="sg-tabs" role="group" aria-label="القطعة">${tabs}</div>
    <div class="sg-wrap">
      <div class="sg-fig">${fig}</div>
      <div>
        <div class="table-wrap"><table class="sg-table"><caption class="visually-hidden">مقاسات ${esc((P(pid) || {}).name || '')} بالسنتيمتر</caption>
          <thead><tr><th scope="col">المقاس</th><th scope="col">عرض الصدر (سم)</th><th scope="col">الطول (سم)</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="sg-note" style="margin-top:10px">افرد تيشرت بيقعد عليك حلو على الأرض: قيس من تحت الكم للكم، ومن أعلى الكتف لآخر القطعة، وقارن بالجدول.</p>
        <p class="notice" style="margin-top:10px">مقاسات تجريبية لحد ما نقيس قطعنا الحقيقية.</p>
      </div>
    </div>`;
}
let sheetBackdrop = null, sheetPrevFocus = null;
function openSheet(title, html) {
  sheetPrevFocus = document.activeElement;
  if (!sheetBackdrop) {
    sheetBackdrop = document.createElement('div');
    sheetBackdrop.className = 'backdrop open'; sheetBackdrop.style.zIndex = '78';
    sheetBackdrop.addEventListener('click', closeSheet);
    document.body.appendChild(sheetBackdrop);
  }
  sheetBackdrop.hidden = false;
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheet-close').focus();
}
function closeSheet() {
  if ($('#sheet').hidden) return;
  $('#sheet').hidden = true;
  if (sheetBackdrop) sheetBackdrop.hidden = true;
  if (sheetPrevFocus && sheetPrevFocus.focus) sheetPrevFocus.focus({ preventScroll: true });
}
function openSizeGuide(pid) { openSheet('دليل المقاسات', sizeGuideHtml(pid || (currentView === 'design' ? dz.productId : 'tee'))); }

/* ---------- scroll effects: reading progress + journey line (one rAF per frame at most) ---------- */
let scrollRaf = 0;
function onScroll() { if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScrollFx); }
function updateScrollFx() {
  scrollRaf = 0;
  const h = document.documentElement.scrollHeight - innerHeight;
  $('#progress').style.transform = 'scaleX(' + (h > 0 ? Math.min(1, Math.max(0, scrollY / h)) : 0).toFixed(4) + ')';
  if (currentView !== 'home') return;
  const j = $('#journey'), r = j.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  const p = clamp((innerHeight * 0.9 - r.top) / (r.height + innerHeight * 0.4), 0.12, 1);
  j.style.setProperty('--p', p.toFixed(3));
  $$('.stage-item', j).forEach((el, i) => el.classList.toggle('on', i === 0 || p >= (i + 0.6) / 4));
}

/* ---------- contact (fill in before launch; the WhatsApp button stays hidden while empty) ---------- */
let CONTACT = { whatsapp: '201017897896' }; // temporary business number; the database value replaces it (remote.js)
function initContact() {
  const n = String(CONTACT.whatsapp || '').replace(/\D/g, '');
  const a = $('#wa-float');
  if (!n) { a.hidden = true; return; }
  a.href = 'https://wa.me/' + n;
  a.hidden = currentView === 'design';
}

/* B2B slider: per-piece price falls across tiers; screen print kicks in at 20+. */
function b2bConfig(qty) {
  const screen = M('screen');
  const useScreen = qty >= cat().screenMinQty && screen && screen.available;
  return { productId: 'tee', fabricId: 'light', methodId: useScreen ? 'screen' : 'dtf', placements: ['chest'], printSize: 'A4', qty };
}
function renderB2B() {
  const qty = Number($('#b2b-range').value) || 1;
  const cfg = b2bConfig(qty);
  const pr = computePrice(cfg, cat(), store.offers);
  $('#b2b-qty').textContent = qty;
  $('#b2b-tiers').innerHTML = cat().tiers.map(t => `<div class="tier${t.pct === pr.tierPct ? ' on' : ''}"><b class="num">${t.pct}%</b>${esc(t.label)}</div>`).join('');
  countTo($('#b2b-unit'), pr.perPiece);
  countTo($('#b2b-total'), pr.total);
  $('#b2b-hint').textContent = 'مثال: تيشرت عادي قطن خفيف، طبعة ' + M(cfg.methodId).name + ' على الصدر A4' + (cfg.methodId === 'screen' ? ' (السكرين بيبدأ من 20 قطعة).' : '.');
}

