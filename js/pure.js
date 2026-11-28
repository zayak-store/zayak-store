/* =====================================================================
   PURE CORE — no DOM, no storage. Seed data + pricing + coupon rules.
   Everything between PURE-START and PURE-END can be evaluated in Node
   for tests (see the verification script). Keep it side-effect free.
   ===================================================================== */
/* ==PURE-START== */
'use strict';

const GOVERNORATES = [
  // [name, shipping zone]
  ['القاهرة', 'metro'], ['الجيزة', 'metro'], ['القليوبية', 'metro'],
  ['الإسكندرية', 'delta'], ['البحيرة', 'delta'], ['الدقهلية', 'delta'], ['الغربية', 'delta'],
  ['المنوفية', 'delta'], ['كفر الشيخ', 'delta'], ['الشرقية', 'delta'], ['دمياط', 'delta'],
  ['بورسعيد', 'delta'], ['الإسماعيلية', 'delta'], ['السويس', 'delta'],
  ['الفيوم', 'upper'], ['بني سويف', 'upper'], ['المنيا', 'upper'], ['أسيوط', 'upper'],
  ['سوهاج', 'upper'], ['قنا', 'upper'], ['الأقصر', 'upper'], ['أسوان', 'upper'],
  ['البحر الأحمر', 'frontier'], ['الوادي الجديد', 'frontier'], ['مطروح', 'frontier'],
  ['شمال سيناء', 'frontier'], ['جنوب سيناء', 'frontier']
];

function seedCatalog() {
  return {
    products: [
      { id: 'tee', name: 'تيشرت عادي', base: 250, available: true, fabrics: ['light', 'heavy', 'poly'] },
      { id: 'oversize', name: 'تيشرت أوفرسايز', base: 320, available: true, fabrics: ['light', 'heavy', 'poly'] },
      { id: 'hoodie', name: 'هودي', base: 650, available: true, fabrics: ['melton', 'fur'] },
      { id: 'sweat', name: 'سويت شيرت', base: 520, available: true, fabrics: ['melton', 'fur'] }
    ],
    fabrics: [
      { id: 'light', name: 'قطن 100% خفيف', add: 0, available: true, polyester: false },
      { id: 'heavy', name: 'قطن تقيل', add: 60, available: true, polyester: false },
      { id: 'poly', name: 'بوليستر رياضي', add: 20, available: true, polyester: true },
      { id: 'melton', name: 'ميلتون', add: 0, available: true, polyester: false },
      { id: 'fur', name: 'ميلتون مبطن فرو', add: 120, available: true, polyester: false }
    ],
    colors: [
      { id: 'black', name: 'أسود', hex: '#17171A', light: false },
      { id: 'white', name: 'أبيض', hex: '#F6F6F3', light: true },
      { id: 'offwhite', name: 'أوف وايت', hex: '#ECE6D6', light: true },
      { id: 'grey', name: 'رمادي', hex: '#A3A3A8', light: true },
      { id: 'navy', name: 'كحلي', hex: '#1E2B47', light: false },
      { id: 'olive', name: 'زيتي', hex: '#4C5231', light: false },
      { id: 'beige', name: 'بيج', hex: '#D9C8A7', light: true }
    ],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    methods: [
      { id: 'dtf', name: 'DTF', price: 90, available: true, desc: 'طبعة ملونة بالتفاصيل، تنفع لأي صورة وأي لون قماش.' },
      { id: 'rubber', name: 'رابر', price: 70, available: true, desc: 'طبعة مطاطية ناعمة، حلوة للوجوهات والكلام.' },
      { id: 'vinyl', name: 'فينيل', price: 80, available: true, desc: 'ألوان سادة مقصوصة، حادة ولامعة. للنص والأشكال البسيطة.' },
      { id: 'foam', name: 'فوم', price: 120, available: true, desc: 'طبعة بارزة بتحسها بإيدك، شكلها ثلاثي الأبعاد.' },
      { id: 'sub', name: 'سبليميشن', price: 60, available: true, desc: 'الحبر بيدخل جوه القماش فمش بيتقشر. للبوليستر الفاتح بس.' },
      { id: 'screen', name: 'سكرين', price: 45, available: true, desc: 'أرخص طريقة للكميات الكبيرة، ألوان قوية وتعيش.' },
      { id: 'emb', name: 'تطريز', price: 150, available: true, desc: 'خيط متطرز على القماش، شكل فخم للّوجو والنص.' }
    ],
    printSizes: [
      { id: 'A6', mult: 0.5, box: 0.45 },
      { id: 'A5', mult: 0.7, box: 0.62 },
      { id: 'A4', mult: 1, box: 0.82 },
      { id: 'A3', mult: 1.5, box: 1 }
    ],
    placements: [
      { id: 'chest', name: 'صدر' },
      { id: 'back', name: 'ضهر' },
      { id: 'sleeve', name: 'كُم' }
    ],
    tiers: [
      { min: 1, pct: 0, label: '1–4' },
      { min: 5, pct: 7, label: '5–19' },
      { min: 20, pct: 15, label: '20–49' },
      { min: 50, pct: 22, label: '+50' }
    ],
    zones: { metro: 50, delta: 65, upper: 85, frontier: 110 },
    zoneNames: { metro: 'القاهرة الكبرى', delta: 'الدلتا والقناة', upper: 'الصعيد', frontier: 'المحافظات الحدودية' },
    screenMinQty: 20,
    bulkQty: 20
  };
}

function variantKey(productId, fabricId, colorId, size) {
  return productId + '|' + fabricId + '|' + colorId + '|' + size;
}

/* Deterministic pseudo-random 5..20 from a string, so the seed is stable. */
function seedNumber(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 5 + (Math.abs(h) % 16);
}

function seedStock(catalog) {
  const stock = {};
  catalog.products.forEach(p => p.fabrics.forEach(f => catalog.colors.forEach(c => catalog.sizes.forEach(s => {
    const k = variantKey(p.id, f, c.id, s);
    stock[k] = seedNumber(k);
  }))));
  // a few sold-out variants + one low-stock, so the "خلص" behaviour is visible
  stock[variantKey('tee', 'light', 'olive', 'XXL')] = 0;
  stock[variantKey('tee', 'light', 'beige', 'S')] = 0;
  stock[variantKey('tee', 'light', 'black', 'M')] = 2;
  stock[variantKey('oversize', 'heavy', 'grey', 'L')] = 0;
  catalog.sizes.forEach(s => { stock[variantKey('hoodie', 'fur', 'white', s)] = 0; }); // whole colour out
  return stock;
}

function seedCoupons() {
  return [
    { code: 'ZAYAK10', type: 'percent', value: 10, start: '2026-01-01', end: '2027-12-31', limit: 500, used: 12, active: true, scope: 'all' },
    { code: 'HOODIE50', type: 'fixed', value: 50, start: '2026-01-01', end: '2027-12-31', limit: 100, used: 4, active: true, scope: 'hoodie' },
    { code: 'SUMMER25', type: 'percent', value: 25, start: '2026-06-01', end: '2026-09-30', limit: 200, used: 61, active: true, scope: 'all' }
  ];
}

function seedOffers() {
  // one global offer slot: percent off everything or off one product
  return { active: true, pct: 10, scope: 'hoodie' };
}

const findById = (list, id) => (list || []).find(x => x.id === id) || null;
const round = n => Math.round(n);

function tierFor(tiers, qty) {
  let t = tiers[0];
  tiers.forEach(x => { if (qty >= x.min) t = x; });
  return t;
}

/* Offer percent that applies to a product (0 if none). */
function offerPctFor(offers, productId) {
  if (!offers || !offers.active || !(offers.pct > 0)) return 0;
  if (offers.scope === 'all' || offers.scope === productId) return Math.min(90, offers.pct);
  return 0;
}

/**
 * THE price function. Used by the customizer, cart, B2B slider and admin manual order.
 * config: { productId, fabricId, methodId, placements:[ids], printSize:'A4', qty }
 * Order of operations: unit = base + fabric + Σ print(placement) → offer % on unit
 *                     → × qty → quantity-tier % on the line. (Coupons come later, at cart level.)
 * Sleeve placement always uses A6 pricing regardless of chosen print size.
 */
function computePrice(config, catalog, offers) {
  const product = findById(catalog.products, config.productId);
  const fabric = findById(catalog.fabrics, config.fabricId);
  const method = findById(catalog.methods, config.methodId);
  if (!product || !fabric || !method) return null;
  const qty = Math.max(1, Math.floor(Number(config.qty) || 1));
  const size = findById(catalog.printSizes, config.printSize) || findById(catalog.printSizes, 'A4');
  const sleeveSize = findById(catalog.printSizes, 'A6');
  const printLines = (config.placements || []).map(pid => {
    const ps = pid === 'sleeve' ? sleeveSize : size;
    const pl = findById(catalog.placements, pid);
    return { placementId: pid, label: pl ? pl.name : pid, printSize: ps.id, price: round(method.price * ps.mult) };
  });
  const printTotal = printLines.reduce((a, l) => a + l.price, 0);
  const unitBeforeOffer = product.base + fabric.add + printTotal;
  const offerPct = offerPctFor(offers, product.id);
  const offerDiscountUnit = round(unitBeforeOffer * offerPct / 100);
  const unit = unitBeforeOffer - offerDiscountUnit;
  const gross = unit * qty;
  const tier = tierFor(catalog.tiers, qty);
  const tierDiscount = round(gross * tier.pct / 100);
  const total = gross - tierDiscount;
  const nextTier = catalog.tiers.find(t => t.min > qty) || null;
  return {
    product, fabric, method, qty,
    base: product.base, fabricAdd: fabric.add, printLines, printTotal,
    unitBeforeOffer, offerPct, offerDiscountUnit, unit,
    gross, tierPct: tier.pct, tierDiscount, total,
    perPiece: round(total / qty),
    nextTier: nextTier ? { min: nextTier.min, pct: nextTier.pct, need: nextTier.min - qty } : null
  };
}

function normalizeCode(code) { return String(code || '').trim().toUpperCase(); }

/**
 * Validate one coupon against the cart. Pure.
 * lines: [{ productId, total }]  (totals already include the quantity-tier discount)
 * today: 'YYYY-MM-DD'
 * Returns { ok:true, coupon, discount } or { ok:false, error }.
 */
function validateCoupon(code, coupons, lines, today, catalog) {
  const c = normalizeCode(code);
  if (!c) return { ok: false, error: 'اكتب كود الخصم الأول.' };
  const coupon = (coupons || []).find(x => normalizeCode(x.code) === c);
  if (!coupon) return { ok: false, error: 'الكود ده مش موجود. اتأكد من الحروف.' };
  if (!coupon.active) return { ok: false, error: 'الكود ده متوقف دلوقتي.' };
  if (coupon.start && today < coupon.start) return { ok: false, error: 'الكود ده لسه مابدأش. بيبدأ ' + coupon.start + '.' };
  if (coupon.end && today > coupon.end) return { ok: false, error: 'الكود ده انتهى ' + coupon.end + '.' };
  if (coupon.limit > 0 && coupon.used >= coupon.limit) return { ok: false, error: 'الكود ده خلص عدد مرات استخدامه.' };
  const eligible = (lines || []).filter(l => coupon.scope === 'all' || l.productId === coupon.scope);
  const base = eligible.reduce((a, l) => a + l.total, 0);
  if (base <= 0) {
    const p = catalog ? findById(catalog.products, coupon.scope) : null;
    return { ok: false, error: 'الكود ده على ' + (p ? p.name : 'منتج معيّن') + ' بس، ومفيش منه في السلة.' };
  }
  const discount = coupon.type === 'percent'
    ? round(base * Math.min(100, coupon.value) / 100)
    : Math.min(coupon.value, base); // fixed amount: once per order, capped at the eligible total
  return { ok: true, coupon, discount };
}

function shippingFor(governorate, catalog) {
  const g = GOVERNORATES.find(x => x[0] === governorate);
  return g ? catalog.zones[g[1]] : 0;
}

/* Cart totals: Σ line totals − coupon (after tier) + shipping. */
function computeCartTotals(lines, couponResult, shipping) {
  const subtotal = (lines || []).reduce((a, l) => a + l.total, 0);
  const discount = couponResult && couponResult.ok ? Math.min(couponResult.discount, subtotal) : 0;
  const ship = shipping || 0;
  return { subtotal, discount, shipping: ship, total: subtotal - discount + ship };
}

/* Egyptian mobile: 11 digits, 010/011/012/015. Accepts Arabic-Indic digits and spaces. */
function normalizeDigits(s) {
  return String(s || '').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0));
}
function isEgyptMobile(s) { return /^01[0125]\d{8}$/.test(normalizeDigits(s).replace(/[\s-]/g, '')); }

/* Any custom artwork (upload / AI / typed text) → 50% deposit required, no pure cash on delivery. */
const CUSTOM_KINDS = ['upload', 'ai', 'text'];
function needsDeposit(items) { return (items || []).some(i => i.design && CUSTOM_KINDS.indexOf(i.design.kind) !== -1); }

/* Print-method rules. Returns '' if allowed, else the reason shown to the customer. */
function methodBlockReason(method, ctx, catalog) {
  if (!method.available) return 'مش متاحة دلوقتي.';
  if (method.id === 'sub') {
    const fabric = findById(catalog.fabrics, ctx.fabricId);
    const color = findById(catalog.colors, ctx.colorId);
    if (!fabric || !fabric.polyester) return 'السبليميشن محتاج خامة بوليستر.';
    if (!color || !color.light) return 'السبليميشن بيطلع على الألوان الفاتحة بس.';
  }
  if (method.id === 'screen' && ctx.qty < catalog.screenMinQty) return 'السكرين للكميات من ' + catalog.screenMinQty + ' قطعة.';
  if (method.id === 'emb' && (ctx.designKind === 'upload' || ctx.designKind === 'ai')) return 'التطريز للّوجو والنص بس.';
  return '';
}

function seedOrders(catalog, offers) {
  const mk = (no, date, customer, items, payment, status) => {
    const lines = items.map(it => {
      const pr = computePrice(it.config, catalog, offers);
      return Object.assign({}, it, { total: pr.total, unit: pr.unit });
    });
    const shipping = shippingFor(customer.gov, catalog);
    const totals = computeCartTotals(lines, null, shipping);
    return { id: 'ZK-' + no, date, customer, items: lines, coupon: null, payment, status,
      subtotal: totals.subtotal, discount: 0, shipping, total: totals.total, source: 'store' };
  };
  return [
    mk(1001, '2026-11-08', { name: 'منة خالد', phone: '01012345678', gov: 'القاهرة', address: 'مدينة نصر، شارع عباس العقاد', notes: '' },
      [{ config: { productId: 'tee', fabricId: 'light', colorId: 'black', size: 'L', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 2 },
         design: { kind: 'library', id: 'mood' } }], 'cod', 'shipped'),
    mk(1002, '2026-11-11', { name: 'كريم سامي', phone: '01198765432', gov: 'الإسكندرية', address: 'سموحة، شارع فوزي معاذ', notes: 'لوجو فريق الكورة' },
      [{ config: { productId: 'hoodie', fabricId: 'melton', colorId: 'navy', size: 'XL', methodId: 'emb', placements: ['chest'], printSize: 'A5', qty: 12 },
         design: { kind: 'text', text: 'فريق السبت', font: 'alex', color: '#FFFFFF' } }], 'deposit', 'printing')
  ];
}

function seedStore() {
  const catalog = seedCatalog();
  const offers = seedOffers();
  return { catalog, stock: seedStock(catalog), coupons: seedCoupons(), offers, orders: seedOrders(catalog, offers), cart: [], nextOrderNo: 1003 };
}
/* ==PURE-END== */

