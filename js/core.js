'use strict';
/* =====================================================================
   UI LAYER — DOM, storage, routing, motion. Reads/writes `store`.
   ===================================================================== */

/* ---------- small utilities ---------- */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/* Escape ANY user-entered or stored text before it goes into innerHTML. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC_MAP[c]);
const fmt = n => Math.round(n).toLocaleString('en-US') + ' ج.م';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Math.random().toString(36).slice(2, 10);
const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/* ---------- storage: localStorage may be missing or throw (sandbox / private mode) ---------- */
const STORE_KEY = 'zayak.store.v1';
const storage = {
  get(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (e) { return null; } },
  set(k, v) { try { if (window.localStorage) { window.localStorage.setItem(k, v); return true; } } catch (e) { /* quota / blocked */ } return false; }
};
function loadStore() {
  const seed = seedStore();
  const raw = storage.get(STORE_KEY);
  if (!raw) return seed;
  try {
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.cart)) return seed;
    // only the cart lives on the device; prices, coupons and orders belong to the database
    return Object.assign(seed, { cart: s.cart, couponCode: s.couponCode || '', attempt: s.attempt || null });
  } catch (e) { return seed; }
}
let store = loadStore();
let saveWarned = false;
function save() {
  const { catalog, offers, ...saved } = store;
  const ok = storage.set(STORE_KEY, JSON.stringify(saved));
  if (!ok && !saveWarned && storage.get(STORE_KEY) !== null) { saveWarned = true; toast('مقدرناش نحفظ على الجهاز (المساحة مليانة). التعديلات شغالة لحد ما تقفل الصفحة.', 'error'); }
}

/* ---------- catalog / stock helpers (read the live store) ---------- */
const cat = () => store.catalog;
const P = id => findById(cat().products, id);
const F = id => findById(cat().fabrics, id);
const C = id => findById(cat().colors, id);
const M = id => findById(cat().methods, id);
// Real counts arrive with the stock ledger (phase 4); until then nothing runs out.
const stockOf = (productId, fabricId, colorId, size) => Infinity;
const colorsOfProduct = p => ((P(p) || { colors: [] }).colors).map(C).filter(Boolean);   // only the colours this piece comes in
const sizesOfProduct = p => (P(p) || { sizes: [] }).sizes;                               // only the sizes this piece comes in
const colorInStock = (p, f, c) => { const pr = P(p); return !!pr && pr.colors.indexOf(c) !== -1 && pr.sizes.some(s => stockOf(p, f, c, s) > 0); };
const fabricOk = (p, f) => { const fb = F(f), pr = P(p); return !!fb && fb.available && !!pr && pr.colors.some(c => colorInStock(p, f, c)); };
const productOk = p => { const pr = P(p); return !!pr && pr.available && pr.fabrics.some(f => fabricOk(p, f)); };

/* =====================================================================
   ARTWORK: library designs (original geometric / Arabic typographic)
   Each returns inner SVG for a 400x400 box. p = main ink, a = accent.
   ===================================================================== */
/* Christmas artwork colours and shapes (the season module reuses the hat on the logo). */
const XMAS = { red: '#E5383B', pine: '#1F7A4D', gold: '#F4C430', snow: '#FFFFFF' };
const hatShape = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M8 70 C20 30 52 4 82 10 C104 14 112 34 112 54 C100 40 90 36 82 40 C86 52 88 62 88 70 Z" fill="${XMAS.red}"/><rect x="0" y="64" width="98" height="22" rx="11" fill="${XMAS.snow}"/><circle cx="112" cy="58" r="13" fill="${XMAS.snow}"/></g>`;
/* The brand mark: three quarters in one colour, the turned one in another. */
const brandMark = (x, y, s, main, odd) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M78 0A78 78 0 0 0 0 78H78ZM168 0A78 78 0 0 0 90 78H168ZM78 90A78 78 0 0 0 0 168H78Z" fill="${main}"/><path d="M90 168A78 78 0 0 0 168 90H90Z" fill="${odd}"/></g>`;
const flake = (p, a) => {
  let arms = '';
  for (let i = 0; i < 6; i++) arms += `<g transform="rotate(${i * 60} 200 200)"><path d="M200 200V48M200 96l-34-30M200 96l34-30M200 138l-24-22M200 138l24-22" fill="none" stroke="${p}" stroke-width="12" stroke-linecap="round"/></g>`;
  return arms + `<circle cx="200" cy="200" r="52" fill="${a}"/>` + brandMark(168, 168, 0.381, '#0B0B0C', '#0B0B0C');
};
const LIB = [
  // the brand mark: three quarters in the print colour, the turned one in the accent
  { id: 'equal', name: 'المختلف', ready: true, svg: (p, a) => `${brandMark(60, 60, 1.6667, p, a)}` },
  { id: 'sun', name: 'شمس الضهر', ready: true, svg: (p, a) => {
      let r = '';
      for (let i = 0; i < 16; i++) r += `<rect x="193" y="28" width="14" height="74" rx="7" fill="${p}" transform="rotate(${i * 22.5} 200 200)"/>`;
      return r + `<circle cx="200" cy="200" r="80" fill="${a}"/><circle cx="200" cy="200" r="42" fill="none" stroke="${p}" stroke-width="12"/>`;
    } },
  { id: 'mood', name: 'مزاج', ready: true, svg: (p, a) => `<text x="200" y="196" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="900" font-size="150" fill="${p}">مزاج</text><rect x="70" y="300" width="260" height="18" fill="${a}"/><circle cx="84" cy="80" r="14" fill="${a}"/><circle cx="316" cy="80" r="14" fill="${p}"/>` },
  { id: 'pyramids', name: 'تلاتة', ready: true, svg: (p, a) => `<polygon points="40,310 150,130 260,310" fill="${p}"/><polygon points="170,310 260,170 350,310" fill="none" stroke="${p}" stroke-width="12" stroke-linejoin="round"/><polygon points="270,310 310,240 350,310" fill="${a}"/><rect x="30" y="326" width="340" height="12" fill="${p}"/><circle cx="320" cy="96" r="30" fill="${a}"/>` },
  { id: 'waves', name: 'موجة', ready: true, svg: (p, a) => {
      let r = '';
      [96, 150, 204, 258, 312].forEach((y, i) => { r += `<path d="M40 ${y} q40 -34 80 0 t80 0 t80 0 t80 0" fill="none" stroke="${i === 2 ? a : p}" stroke-width="16" stroke-linecap="round"/>`; });
      return r;
    } },
  { id: 'rahty', name: 'على راحتي', ready: true, svg: (p, a) => `<rect x="40" y="110" width="320" height="180" fill="none" stroke="${p}" stroke-width="12"/><text x="200" y="200" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="800" font-size="62" fill="${p}">على راحتي</text><path d="M330 60 L342 92 L374 104 L342 116 L330 148 L318 116 L286 104 L318 92 Z" fill="${a}"/>` },
  { id: 'star8', name: 'نجمة تمانية', ready: false, svg: (p, a) => `<rect x="100" y="100" width="200" height="200" fill="none" stroke="${p}" stroke-width="16"/><rect x="100" y="100" width="200" height="200" fill="none" stroke="${p}" stroke-width="16" transform="rotate(45 200 200)"/><circle cx="200" cy="200" r="46" fill="${a}"/>` },
  { id: 'dots', name: 'نقط', ready: false, svg: (p, a) => {
      let r = '';
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) r += `<circle cx="${75 + i * 50}" cy="${75 + j * 50}" r="${i === j ? 18 : 12}" fill="${i === j ? a : p}"/>`;
      return r;
    } },
  { id: 'baladi', name: 'بلدي', ready: false, svg: (p, a) => `<rect x="40" y="150" width="320" height="100" fill="${a}"/><text x="200" y="198" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="900" font-size="120" fill="${p}" stroke="${p}" stroke-width="2">بلدي</text>` },
  /* Seasonal: stay here all year so old orders still draw; offered only while their season is on. */
  ...OWN_DESIGNS.filter(d => d.season), // designs-own.js
  { id: 'xmasflake', name: 'ندفة زيّك', ready: true, season: 'xmas', svg: flake },
  { id: 'xmashat', name: 'زيّك بابا نويل', ready: true, season: 'xmas', svg: (p, a) => `${hatShape(132, 20, 1.35)}${brandMark(96, 150, 1.238, p, a)}` },
  { id: 'xmastree', name: 'شجرة زيّك', ready: true, season: 'xmas', svg: p => `<path d="M200 66 L262 150 H232 L292 232 H252 L318 322 H82 L148 232 H108 L168 150 H138 Z" fill="${XMAS.pine}" stroke="${p}" stroke-width="8" stroke-linejoin="round"/><rect x="178" y="322" width="44" height="44" fill="${p}"/><path d="M200 22l12 24 27 4-20 19 5 27-24-13-24 13 5-27-20-19 27-4z" fill="${XMAS.gold}"/><g fill="${XMAS.red}"><circle cx="176" cy="188" r="12"/><circle cx="232" cy="262" r="12"/><circle cx="150" cy="288" r="12"/></g><g fill="${XMAS.gold}"><circle cx="222" cy="140" r="9"/><circle cx="172" cy="252" r="9"/><circle cx="262" cy="298" r="9"/></g>` },
  { id: 'xmasgreet', name: 'كل سنة وانت طيب', ready: true, season: 'xmas', svg: (p, a) => `${hatShape(150, 14, 0.95)}<text x="200" y="196" text-anchor="middle" direction="rtl" font-family="Alexandria, Tahoma, sans-serif" font-weight="900" font-size="66" fill="${p}">كل سنة</text><text x="200" y="278" text-anchor="middle" direction="rtl" font-family="Alexandria, Tahoma, sans-serif" font-weight="900" font-size="66" fill="${a}">وانت طيب</text><rect x="110" y="316" width="180" height="12" rx="6" fill="${XMAS.red}"/>` },
  ...OWN_DESIGNS.filter(d => !d.season),
  ...YOUTH_DESIGNS, // designs.js
  ...ART_DESIGNS // designs-art.js (generated)
];
const libById = id => LIB.find(d => d.id === id) || null;
const activeSeasons = new Set(); // filled by the season module before the first render
/* The designs to offer right now: the running season first, other seasons left out. */
const libShown = () => LIB.filter(d => activeSeasons.has(d.season)).concat(LIB.filter(d => !d.season));

const TEXT_FONTS = [
  { id: 'alex', name: 'تقيل', family: "Alexandria, sans-serif", weight: 900 },
  { id: 'alexl', name: 'خفيف', family: "Alexandria, sans-serif", weight: 400 },
  { id: 'plex', name: 'بسيط', family: "'IBM Plex Sans Arabic', sans-serif", weight: 600 },
  { id: 'kufi', name: 'كوفي', family: "'Reem Kufi', sans-serif", weight: 700 }
];
const TEXT_COLORS = [
  { id: 'auto', name: 'تلقائي', hex: null },
  { id: 'white', name: 'أبيض', hex: '#FFFFFF' },
  { id: 'ink', name: 'أسود', hex: '#0B0B0C' },
  { id: 'volt', name: 'فسفوري', hex: '#D6FF38' },
  { id: 'orange', name: 'برتقاني', hex: '#E4572E' }
];

/* Readable print colours: dark garment → white + volt, light garment → ink + orange. */
const printInk = light => light ? { p: '#0B0B0C', a: '#E4572E' } : { p: '#FFFFFF', a: '#D6FF38' };

