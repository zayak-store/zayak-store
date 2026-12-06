'use strict';
/* =====================================================================
   ZAYAK Christmas season. Needs core.js and home.js; loads before main.js.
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
      { p: 'hoodie', c: 'black', d: 'xmashat', m: 'DTF' },
      { p: 'hoodie', c: 'burgundy', d: 'xmasflake', m: 'DTF' },
      { p: 'slim', c: 'beige', d: 'xmastree', m: 'DTF' }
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

  function addBanner() {
    const anchor = document.getElementById('marquee');
    if (!anchor) return;
    const banner = el('section', 'xmas-banner dark', `
      <div class="wrap xmas-banner-in">
        <div class="xmas-copy">
          <p class="xmas-count" role="status">${greeting()}</p>
          <h2>كريسماس <span>زيّك</span></h2>
          <p>هدية محدش هيجيب زيها: هودي أو تيشرت باسم صاحبه أو بتصميمك إنت.</p>
          <div class="xmas-cta">
            <a class="btn btn-volt" href="#design">صمّم هديتك</a>
            <a class="btn btn-ghost" href="#home" data-scroll="ready">تصميمات الكريسماس</a>
          </div>
          <button type="button" class="link-btn xmas-snow-btn" hidden></button>
        </div>
        <svg class="xmas-art" viewBox="0 0 320 320" aria-hidden="true">
          <path class="xmas-draw" pathLength="1" d="M160 52 L214 124 H188 L240 192 H206 L266 268 H54 L114 192 H80 L132 124 H106 Z" fill="none" stroke="#D6FF38" stroke-width="6" stroke-linejoin="round"/>
          <path class="xmas-star" d="M160 8l11 22 24 4-18 17 4 24-21-11-21 11 4-24-18-17 24-4z" fill="${GOLD}"/>
          <g class="xmas-bulbs"><circle cx="146" cy="116" r="8" fill="${RED}"/><circle cx="182" cy="160" r="8" fill="${GOLD}"/><circle cx="128" cy="186" r="8" fill="#fff"/><circle cx="196" cy="226" r="8" fill="${RED}"/><circle cx="118" cy="244" r="8" fill="${GOLD}"/><circle cx="162" cy="214" r="8" fill="${PINE}"/></g>
          <g class="xmas-gift"><rect x="52" y="262" width="58" height="46" fill="${RED}"/><rect x="76" y="262" width="10" height="46" fill="#D6FF38"/><path d="M81 262c-18-2-22-22-6-18 6 2 6 10 6 18zm0 0c18-2 22-22 6-18-6 2-6 10-6 18z" fill="#D6FF38"/></g>
          <g class="xmas-gift late"><rect x="214" y="272" width="48" height="36" fill="#D6FF38"/><rect x="234" y="272" width="8" height="36" fill="${RED}"/></g>
        </svg>
      </div>`);
    banner.setAttribute('aria-label', 'عرض الكريسماس');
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
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = dark ? 'rgba(255,255,255,.34)' : 'rgba(112,150,190,.26)';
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
    // one choice, two buttons: the clear one in the top bar and the link inside the banner
    const buttons = Array.from(document.querySelectorAll('[data-snow-btn], .xmas-snow-btn'));
    const label = () => buttons.forEach(button => {
      const text = wanted ? 'وقّف التلج' : 'رجّع التلج';
      const holder = button.querySelector('.snow-txt') || button;
      holder.textContent = text;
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
