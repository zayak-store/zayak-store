'use strict';
/* =====================================================================
   HOME
   ===================================================================== */
/* The hero is the photographed hoodie (store.js), turning through colours and designs. */
const HERO_FRAMES = [
  { c: 'black', d: 'rayek' },
  { c: 'offwhite', d: 'coffee' },
  { c: 'olive', d: 'cairo' },
  { c: 'burgundy', d: 'sahran' },
  { c: 'beige', d: 'mazagy' },
  { c: 'petrol', d: 'cat' },
  { c: 'black', d: 'art01' }
];
let heroIdx = 0, heroTimer = null, heroOnScreen = true, heroInView = true;
let heroPaused = false, heroColor = null, heroResumeT = null; // set when the visitor picks a colour
function heroFrame() { const f = HERO_FRAMES[heroIdx]; return heroColor ? Object.assign({}, f, { c: heroColor }) : f; }
function heroFrameSvg(f) { return photoHoodie(f.c, f.d); }
function heroTagText(f) { const d = libById(f.d); return 'هودي ' + C(f.c).name + (d ? ' · ' + d.name : ''); }
function heroInit() {
  $('#hero-a').innerHTML = heroFrameSvg(HERO_FRAMES[0]);
  $('#hero-tag').textContent = heroTagText(HERO_FRAMES[0]);
  renderHeroSwatches();
  PHOTO_COLORS.forEach(id => { new Image().src = hoodiePhoto(id); }); // no blank frame when the colour changes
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
  heroColor = colorId;
  const f = heroFrame();
  showing.innerHTML = heroFrameSvg(f);
  $('#hero-tag').textContent = heroTagText(f);
  markHeroSwatches();
  heroPaused = true; heroSync();
  clearTimeout(heroResumeT);
  heroResumeT = setTimeout(() => { heroPaused = false; heroSync(); }, 7000);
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

function priceHtml(pr) {
  if (!pr) return '';
  return pr.offerPct ? `${fmt(pr.unit)}<s>${fmt(pr.unitBeforeOffer)}</s>` : fmt(pr.unit);
}
/* ---------- categories ("اختار قطعتك") ---------- */
const CAT_LOOK = { hoodie: ['olive', 'sun'], slim: ['petrol', 'mood'] };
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
/* Close-up pictures of each print. Add a method id here once assets/fx/<id>.webp exists
   (app/scripts/site-images.mjs builds it from photos/fx/<id>.png); until then it is drawn. */
const FX_PHOTOS = [];
function fxPicture(m) {
  if (FX_PHOTOS.indexOf(m.id) === -1) return fxSwatchSvg(m.id);
  return `<figure class="fx-photo"><img src="assets/fx/${m.id}.webp?v=${IMAGE_VERSION}" alt="شكل طباعة ${esc(m.name)} على القماش" loading="lazy"><figcaption>صورة توضيحية</figcaption></figure>`;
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
    <div class="fx-swatch${animate && !reduceMotion ? ' swap' : ''}">${fxPicture(m)}</div>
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

/* ---------- size guide: real garment measurements, laid flat, in cm ----------
   chest = width from armpit to armpit (doubled for the round-the-chest column),
   len = from the top of the shoulder next to the collar down to the hem.
   A product with no entry shows "ask us on WhatsApp" instead of made-up numbers. */
const SIZE_GUIDE = {
  hoodie: { M: { chest: 55, len: 70 }, L: { chest: 58, len: 71 }, XL: { chest: 61, len: 73 }, '2XL': { chest: 65, len: 75 } }
};
const SIZE_TOLERANCE_CM = 1;
const SIZE_FIG = `<svg viewBox="0 0 400 440" aria-hidden="true">
    <path d="M150 96 C146 26 254 26 250 96" fill="none" stroke="#B4B4BD" stroke-width="4"/>
    <path d="M150 96 L94 116 L30 332 L72 344 L106 196 L106 410 Q200 418 294 410 L294 196 L328 344 L370 332 L306 116 L250 96 Q200 126 150 96 Z" fill="none" stroke="#B4B4BD" stroke-width="4" stroke-linejoin="round"/>
    <path d="M106 394 Q200 402 294 394 M36 312 L76 323 M364 312 L324 323" stroke="#B4B4BD" stroke-width="3" fill="none"/>
    <path d="M150 300 H250 L270 366 H130 Z" fill="none" stroke="#B4B4BD" stroke-width="3" stroke-linejoin="round"/>
    <path d="M178 112 L174 160 M222 112 L226 160" stroke="#B4B4BD" stroke-width="3"/>
    <path d="M108 204 H292" stroke="#D6FF38" stroke-width="6"/><path d="M108 190 v28 M292 190 v28" stroke="#D6FF38" stroke-width="6"/>
    <text x="200" y="244" text-anchor="middle" fill="#D6FF38" font-size="28" font-weight="800" font-family="Alexandria, sans-serif">الصدر</text>
    <path d="M388 100 V410" stroke="#FFFFFF" stroke-width="5" stroke-dasharray="10 8"/><path d="M376 100 H400 M376 410 H400" stroke="#FFFFFF" stroke-width="5"/>
    <text x="372" y="255" transform="rotate(-90 372 255)" text-anchor="middle" fill="#FFFFFF" font-size="24" font-weight="800" font-family="Alexandria, sans-serif">الطول</text></svg>`;

function sizeGuideTable(pid, g) {
  const rows = sizesOfProduct(pid).map(s => {
    const m = g[s];
    const cell = v => `<td class="num">${m ? v : '—'}</td>`;
    return `<tr><th scope="row" dir="ltr">${s}</th>${cell(m && m.len)}${cell(m && m.chest)}${cell(m && m.chest * 2)}</tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="sg-table"><caption class="visually-hidden">مقاسات ${esc((P(pid) || {}).name || '')} بالسنتيمتر</caption>
      <thead><tr><th scope="col">المقاس</th><th scope="col">الطول</th><th scope="col">عرض الصدر</th><th scope="col">محيط الصدر</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="sg-note">كل الأرقام بالسنتيمتر، للقطعة نفسها وهي مفرودة، مش لجسمك. ممكن فرق ±${SIZE_TOLERANCE_CM} سم بين قطعة والتانية.</p>
    <h3 class="sg-h">إزاي تعرف مقاسك</h3>
    <ol class="sg-steps">
      <li>افرد هودي بيقعد عليك حلو على ترابيزة.</li>
      <li><b>عرض الصدر:</b> قيس من تحت الكم للكم في خط مستقيم.</li>
      <li><b>الطول:</b> قيس من أعلى الكتف جنب الياقة لآخر القطعة.</li>
      <li>اختار المقاس الأقرب للرقمين. بين مقاسين؟ خد الأكبر لو بتحب اللبس واسع.</li>
    </ol>`;
}
function sizeGuideMissing() {
  const href = whatsappLink('أهلاً زيّك، محتاج أعرف مقاسي.');
  return `<p class="sg-note">لسه بنقيس القطعة دي. ابعتلنا طولك ووزنك على واتساب ونقولك مقاسك.</p>
    ${href ? `<p><a class="btn btn-volt" href="${esc(href)}" target="_blank" rel="noopener">اسأل على واتساب</a></p>` : ''}`;
}
function sizeGuideHtml(pid) {
  const c = cat(), g = SIZE_GUIDE[pid];
  const tabs = c.products.map(p => `<button type="button" data-sg="${p.id}" aria-pressed="${p.id === pid}">${esc(p.name)}</button>`).join('');
  return `<div class="sg-tabs" role="group" aria-label="القطعة">${tabs}</div>
    <div class="sg-wrap">
      <div class="sg-fig">${SIZE_FIG}</div>
      <div class="sg-body">${g ? sizeGuideTable(pid, g) : sizeGuideMissing()}</div>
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
function openSizeGuide(pid) { openSheet('دليل المقاسات', sizeGuideHtml(pid || (currentView === 'design' ? dz.productId : 'hoodie'))); }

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
let CONTACT = { whatsapp: '201040698906' }; // the business number; the database value replaces it (remote.js)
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
  return { productId: 'hoodie', fabricId: 'sponge', methodId: useScreen ? 'screen' : 'dtf', placements: ['chest'], printSize: 'A4', qty };
}
function renderB2B() {
  const qty = Number($('#b2b-range').value) || 1;
  const cfg = b2bConfig(qty);
  const pr = computePrice(cfg, cat(), store.offers);
  $('#b2b-qty').textContent = qty;
  $('#b2b-tiers').style.display = cat().tiers.length < 2 ? 'none' : '';   // one tier = quantity prices are agreed on WhatsApp
  $('#b2b-tiers').innerHTML = cat().tiers.map(t => `<div class="tier${t.pct === pr.tierPct ? ' on' : ''}"><b class="num">${t.pct}%</b>${esc(t.label)}</div>`).join('');
  countTo($('#b2b-unit'), pr.perPiece);
  countTo($('#b2b-total'), pr.total);
  $('#b2b-hint').textContent = 'مثال: هودي ريجولار إسفنج، طبعة ' + M(cfg.methodId).name + ' على الصدر A4' + (cfg.methodId === 'screen' ? ' (السكرين بيبدأ من 20 قطعة).' : '.')
    + (cat().tiers.length < 2 ? ' ده السعر العادي، وسعر الكمية الخاص بنقولهولك على واتساب.' : '');
}

