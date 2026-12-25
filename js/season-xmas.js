'use strict';
/* =====================================================================
   ZAYAK Christmas season. Needs core.js, home.js, store.js and rail.js; loads before main.js.
   Removing its <script> and <link> restores the normal store.
   Active 2026-11-28 .. 2027-01-07 (Africa/Cairo), then does nothing.
   Testing: ?xmas=2026-12-25 previews any date, ?xmas=off disables.
   ===================================================================== */
(function () {
  const SEASON = { from: '2026-11-28', to: '2027-01-07' };
  const SNOW_KEY = 'zayak-snow';
  const { red: RED, pine: PINE, gold: GOLD } = XMAS;

  function cairoToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  const override = new URLSearchParams(location.search).get('xmas');
  if (override === 'off') return;
  const today = /^\d{4}-\d{2}-\d{2}$/.test(override || '') ? override : cairoToday();
  if (today < SEASON.from || today > SEASON.to) return;

  const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const daysTo = iso => Math.round((Date.parse(iso) - Date.parse(today)) / 86400000);
  const daysWord = n => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? n + ' أيام' : n + ' يوم');

  function greeting() {
    if (today < '2026-12-25') return 'فاضل ' + daysWord(daysTo('2026-12-25')) + ' على الكريسماس';
    if (today === '2026-12-25') return 'ميري كريسماس! كل سنة وانت طيب';
    if (today < '2027-01-01') return 'فاضل ' + daysWord(daysTo('2027-01-01')) + ' على 2027';
    if (today < '2027-01-07') return 'فاضل ' + daysWord(daysTo('2027-01-07')) + ' على عيد الميلاد المجيد';
    return 'عيد ميلاد مجيد! كل سنة وانت طيب';
  }

  activeSeasons.add('xmas'); // the designs live in core.js
  if (typeof HERO_FRAMES !== 'undefined') {
    HERO_FRAMES.unshift(
      { c: 'black', d: 'xmassanta' },
      { c: 'burgundy', d: 'xmasdeer' }
    );
  }

  const el = (tag, cls, html) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (html) node.innerHTML = html;
    return node;
  };

  function dressLogos() {
    document.querySelectorAll('.brand > svg').forEach(mark => {
      const holder = el('span', 'xmas-logo');
      mark.replaceWith(holder);
      holder.append(mark);
      holder.insertAdjacentHTML('beforeend', `<svg class="xmas-hat" viewBox="0 0 130 90" aria-hidden="true">${hatShape(2, 0, 1)}</svg>`);
    });
  }

  function addGarland() {
    const bar = document.querySelector('header.topbar');
    if (!bar) return;
    const colors = [RED, GOLD, '#D6FF38', PINE];
    const bulbs = Array.from({ length: 28 }, (_, i) => `<i style="--c:${colors[i % colors.length]};--d:${(i % 4) * 0.35}s"></i>`).join('');
    const garland = el('div', 'xmas-garland', bulbs);
    garland.setAttribute('aria-hidden', 'true');
    bar.append(garland);
  }

  /* The season's designs on real hoodies; pressing one opens its sizes. */
  const GIFTS = [['black', 'xmassanta'], ['offwhite', 'xmasdeer'], ['olive', 'xmasmerry']];
  function addBanner() {
    const anchor = document.getElementById('assure');
    if (!anchor) return;
    const pieces = GIFTS.map(([color, id]) =>
      `<button type="button" data-gift="${id}" data-gift-color="${color}" aria-label="${esc(libById(id).name)}، شوف المقاسات والألوان">${photoHoodie(color, id)}</button>`).join('');
    const banner = el('section', 'xmas-banner dark', `
      <div class="wrap xmas-banner-in">
        <div class="xmas-copy">
          <p class="xmas-count" role="status">${greeting()}</p>
          <h2>كريسماس <span>زيّك</span></h2>
          <p>هدية محدش هيجيب زيها: هودي باسم صاحبه أو بتصميمك انت.</p>
          <div class="xmas-cta">
            <a class="btn btn-volt" href="#design">صمّم هديتك</a>
            <a class="btn btn-ghost" href="#store" data-gift-all>تصميمات الكريسماس</a>
          </div>
          <button type="button" class="link-btn xmas-snow-btn" hidden></button>
        </div>
        <div class="xmas-pieces">${pieces}</div>
      </div>`);
    banner.setAttribute('aria-label', 'عرض الكريسماس');
    banner.addEventListener('click', e => {
      const piece = e.target.closest('[data-gift]');
      if (piece) openDesignSheet({ productId: 'hoodie', designId: piece.dataset.gift, colorId: piece.dataset.giftColor }, piece);
      if (e.target.closest('[data-gift-all]')) storeSet = 'xmas';
    });
    anchor.after(banner);
  }

  /* ---------- snow: capped, pauses when hidden or outside the home page, user can stop it ---------- */
  function startSnow() {
    if (calm) return;
    const canvas = el('canvas', 'xmas-snow');
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    document.body.append(canvas);
    let flakes = [], frame = 0, last = 0, w = 0, h = 0;
    let wanted = true;
    try { wanted = localStorage.getItem(SNOW_KEY) !== 'off'; } catch (e) { /* storage blocked: keep default */ }
    const newFlake = anyY => ({ x: Math.random() * w, y: anyY ? Math.random() * h : -8, r: 1 + Math.random() * 2, v: 18 + Math.random() * 34, phase: Math.random() * 6.28 });
    function size() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: Math.min(70, Math.round(w / 14)) }, () => newFlake(true));
    }
    const allowed = () => wanted && !document.hidden && !/^#(design|admin)/.test(location.hash);
    function tick(now) {
      frame = 0;
      if (!allowed()) { ctx.clearRect(0, 0, w, h); return; }
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(112,150,190,.26)';
      ctx.beginPath();
      flakes = flakes.map(f => {
        const y = f.y + f.v * dt;
        if (y > h + 8) return newFlake(false);
        const x = f.x + Math.sin(now / 1100 + f.phase) * 0.35;
        ctx.moveTo(x + f.r, y); ctx.arc(x, y, f.r, 0, 6.2832);
        return { ...f, x, y };
      });
      ctx.fill();
      frame = requestAnimationFrame(tick);
    }
    function run() {
      if (!allowed()) { ctx.clearRect(0, 0, w, h); return; }
      if (frame) return;
      last = performance.now(); frame = requestAnimationFrame(tick);
    }
    const buttons = Array.from(document.querySelectorAll('.xmas-snow-btn'));
    const label = () => buttons.forEach(button => {
      const text = wanted ? 'وقّف التلج' : 'رجّع التلج';
      button.textContent = text;
      button.setAttribute('aria-label', text);
      button.setAttribute('aria-pressed', String(!wanted));
    });
    buttons.forEach(button => {
      button.hidden = false;
      button.addEventListener('click', () => {
        wanted = !wanted;
        try { localStorage.setItem(SNOW_KEY, wanted ? 'on' : 'off'); } catch (e) { /* storage blocked: choice lasts this visit */ }
        label(); run();
      });
    });
    window.addEventListener('resize', () => { size(); run(); });
    window.addEventListener('hashchange', run);
    document.addEventListener('visibilitychange', run);
    label(); size(); run();
  }

  document.documentElement.classList.add('xmas');
  dressLogos();
  addGarland();
  addBanner();
  startSnow();
})();
