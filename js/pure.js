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
      { id: 'hoodie', name: 'هودي ريجولار', base: 650, available: true, soon: false, fabrics: ['sponge'], colors: ['olive', 'burgundy', 'black', 'offwhite'], sizes: ['M', 'L', 'XL', '2XL'] },
      { id: 'slim', name: 'هودي سليم فيت', base: 550, available: true, soon: false, fabrics: ['sponge'], colors: ['petrol', 'black', 'beige', 'brown'], sizes: ['L', 'XL', '2XL'] },
      { id: 'round', name: 'راوند', base: 0, available: false, soon: true, fabrics: ['sponge'], colors: ['olive', 'burgundy', 'black', 'babyblue', 'champagne'], sizes: ['M', 'L', 'XL', '2XL'] },
      { id: 'zip', name: 'هودي سوستة', base: 0, available: false, soon: true, fabrics: ['sponge'], colors: ['olive', 'burgundy', 'black', 'champagne'], sizes: ['M', 'L', 'XL', '2XL'] }
    ],
    fabrics: [
      { id: 'sponge', name: 'قطن إسفنجي', add: 0, available: true, polyester: false }
    ],
    colors: [
      { id: 'olive', name: 'زيتي', hex: '#4C5231', light: false },
      { id: 'burgundy', name: 'برجندي', hex: '#4B061B', light: false },
      { id: 'black', name: 'أسود', hex: '#17171A', light: false },
      { id: 'offwhite', name: 'أوف وايت', hex: '#ECE6D6', light: true },
      { id: 'petrol', name: 'بترولي', hex: '#256265', light: false },
      { id: 'beige', name: 'بيج', hex: '#D9C8A7', light: true },
      { id: 'brown', name: 'بني', hex: '#221A16', light: false },
      { id: 'babyblue', name: 'بيبي بلو', hex: '#A1C5ED', light: true },
      { id: 'champagne', name: 'شانيه', hex: '#E3D3B3', light: true }
    ],
    sizes: ['M', 'L', 'XL', '2XL'],
    // available: false + ask: true = priced per design, asked on WhatsApp; available: false alone = not offered now
    methods: [
      { id: 'dtf', name: 'DTF', price: 90, available: true, ask: false, desc: 'طبعة ملونة بالتفاصيل، تنفع لأي صورة وأي لون قماش.' },
      { id: 'rubber', name: 'رابر', price: 70, available: false, ask: true, desc: 'طبعة مطاطية ناعمة، حلوة للوجوهات والكلام.' },
      { id: 'vinyl', name: 'فينيل', price: 80, available: false, ask: false, desc: 'ألوان سادة مقصوصة، حادة ولامعة. للنص والأشكال البسيطة.' },
      { id: 'foam', name: 'فوم', price: 120, available: false, ask: true, desc: 'طبعة بارزة بتحسها بإيدك، شكلها ثلاثي الأبعاد.' },
      { id: 'sub', name: 'سبليميشن', price: 60, available: false, ask: false, desc: 'الحبر بيدخل جوه القماش فمش بيتقشر. للبوليستر الفاتح بس.' },
      { id: 'screen', name: 'سكرين', price: 45, available: false, ask: false, desc: 'أرخص طريقة للكميات الكبيرة، ألوان قوية وتعيش.' },
      { id: 'emb', name: 'تطريز', price: 150, available: false, ask: true, desc: 'خيط متطرز على القماش، شكل فخم للّوجو والنص.' }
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
    // quantity prices are agreed on WhatsApp (owner, 2026-12-07): no automatic quantity discount
    tiers: [
      { min: 1, pct: 0, label: '1+' }
    ],
    zones: { metro: 80, delta: 90, upper: 100, frontier: 100 },
    zoneNames: { metro: 'القاهرة الكبرى', delta: 'الدلتا والقناة', upper: 'الصعيد', frontier: 'المحافظات الحدودية' },
    screenMinQty: 20,
    bulkQty: 20,
    depositTrips: 1   // the deposit is the shipping fee one way (+ the print price of custom artwork)
  };
}

function seedOffers() {
  // one global offer slot: percent off everything or off one product
  return { active: true, pct: 10, scope: 'all' };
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

/* Artwork the customer brought (the database counts the same kinds): printed only for them. */
const OWN_ART_KINDS = ['upload', 'text'];
/* The print price of the customer's own artwork in the cart. lines: [{ item, pr }] as cartLines() gives them. */
function ownArtPrintDue(lines) {
  return (lines || []).reduce((a, l) => a + (l.pr && l.item && l.item.design && OWN_ART_KINDS.indexOf(l.item.design.kind) !== -1
    ? l.pr.printTotal * l.pr.qty : 0), 0);
}
/* The deposit (the database does the same sum): the shipping fee, + the print price of the customer's
   own artwork, never more than the order total. */
function depositFor(shipping, catalog, printDue, total) {
  const trips = catalog && catalog.depositTrips != null ? catalog.depositTrips : 1;
  const due = (shipping || 0) * trips + (printDue || 0);
  return total != null ? Math.min(total, due) : due;
}

/* Any custom artwork (upload / AI / typed text / studio) → deposit required, no pure cash on delivery. */
const CUSTOM_KINDS = ['upload', 'ai', 'text'];
function needsDeposit(items) {
  return (items || []).some(i => i.design && (
    CUSTOM_KINDS.indexOf(i.design.kind) !== -1 ||
    (i.design.kind === 'studio' && !!i.design.needsDeposit)
  ));
}

/* Declarative print-method rules shared with Studio and SQL. Returns '' if allowed, else the reason shown to the customer. */
const METHOD_RULES = {
  sub: { polyesterOnly: true, lightColorOnly: true },
  screen: { minQtyFromCatalog: true },
  emb: { blockedKinds: ['upload', 'ai'], reason: 'التطريز للّوجو والنص بس.' }
};
function methodBlockReason(method, ctx, catalog) {
  if (!method.available) return method.ask ? 'السعر حسب التصميم، اسأل على واتساب.' : 'مش متاحة حاليًا.';
  const rule = METHOD_RULES[method.id];
  if (!rule) return '';
  if (rule.polyesterOnly) {
    const fabric = findById(catalog.fabrics, ctx.fabricId);
    if (!fabric || !fabric.polyester) return 'السبليميشن محتاج خامة بوليستر.';
  }
  if (rule.lightColorOnly) {
    const color = findById(catalog.colors, ctx.colorId);
    if (!color || !color.light) return 'السبليميشن بيطلع على الألوان الفاتحة بس.';
  }
  if (rule.minQtyFromCatalog && ctx.qty < catalog.screenMinQty) {
    return 'السكرين للكميات من ' + catalog.screenMinQty + ' قطعة.';
  }
  if (rule.blockedKinds && rule.blockedKinds.indexOf(ctx.designKind) !== -1) {
    return rule.reason;
  }
  return '';
}

function seedStore() {
  return { catalog: seedCatalog(), offers: seedOffers(), cart: [] };
}
/* ==PURE-END== */

