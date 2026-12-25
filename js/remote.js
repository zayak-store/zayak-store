'use strict';
/* =====================================================================
   REMOTE CATALOG — prices, fabrics, colours, offers and shipping come
   from the database. Order of preference: live answer, then the last
   good copy on this device, then the catalog shipped in pure.js.
   ===================================================================== */
const CATALOG_CACHE_KEY = 'zayak.catalog.v1';
const CATALOG_TIMEOUT_MS = 8000;

/* ---------- validation (pure): never draw data the page cannot handle ---------- */
const isText = v => typeof v === 'string' && v.length > 0;
const isFlag = v => typeof v === 'boolean';
const isAmount = v => Number.isFinite(v) && v >= 0;
const isCount = v => Number.isInteger(v) && v >= 1;
const isPercent = v => Number.isInteger(v) && v >= 0 && v <= 90;
const isKey = v => typeof v === 'string' && /^[a-z0-9]+$/.test(v);
const isSizeKey = v => typeof v === 'string' && /^[A-Z0-9]+$/.test(v);
const isHex = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

/* A list is usable when every row passes its checks and every built-in id is still there. */
function readList(rows, checks, builtIn) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const fields = Object.keys(checks);
  if (!rows.every(r => r && fields.every(f => checks[f](r[f])))) return null;
  if (builtIn && !builtIn.every(b => rows.some(r => r.id === b.id))) return null;
  return rows.map(r => Object.fromEntries(fields.map(f => [f, r[f]])));
}

/* An item hidden or left unpriced in the database stays on the page as unavailable,
   because the drawings and examples refer to it by id. */
function keepBuiltIns(rows, builtIn) {
  const list = rows == null ? [] : rows;
  if (!Array.isArray(list)) return null;
  const missing = builtIn.filter(b => !list.some(r => r && r.id === b.id));
  return list.concat(missing.map(b => Object.assign({}, b, { available: false })));
}

/** Every size some product comes in, smallest first. */
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
function sizesOf(products) {
  const all = Array.from(new Set(products.flatMap(p => p.sizes)));
  const rank = s => SIZE_ORDER.indexOf(s) === -1 ? 99 : SIZE_ORDER.indexOf(s);
  return all.sort((a, b) => rank(a) - rank(b));
}

/** Returns { catalog, offers, whatsapp } or null if the document cannot be trusted. */
function readRemoteData(data, builtIn) {
  const c = data && data.catalog, o = data && data.offers;
  if (!c || !o) return null;
  // products without a drawing in garment.js are ignored
  const allProducts = keepBuiltIns(c.products, builtIn.products);
  const drawable = allProducts && allProducts.filter(p => p && builtIn.products.some(b => b.id === p.id));
  // an empty fabric or method table means something is broken, not hidden
  const fabricRows = Array.isArray(c.fabrics) ? keepBuiltIns(c.fabrics, builtIn.fabrics) : null;
  const fabrics = readList(fabricRows, { id: isKey, name: isText, add: isAmount, available: isFlag, polyester: isFlag }, builtIn.fabrics);
  if (!fabrics) return null;
  const knownFabrics = list => Array.isArray(list) && list.length > 0 && list.every(id => fabrics.some(f => f.id === id));
  const colors = readList(c.colors, { id: isKey, name: isText, hex: isHex, light: isFlag }, builtIn.colors);
  if (!colors) return null;
  const knownColors = list => Array.isArray(list) && list.length > 0 && list.every(id => colors.some(x => x.id === id));
  const knownSizes = list => Array.isArray(list) && list.length > 0 && list.every(isSizeKey);
  const products = readList(drawable, { id: isKey, name: isText, base: isAmount, available: isFlag, soon: isFlag, fabrics: knownFabrics, colors: knownColors, sizes: knownSizes }, builtIn.products);
  const methods = readList(keepBuiltIns(c.methods, builtIn.methods), { id: isKey, name: isText, price: isAmount, available: isFlag, ask: isFlag, desc: isText }, builtIn.methods);
  const printSizes = readList(c.printSizes, { id: isSizeKey, mult: isAmount, box: isAmount }, builtIn.printSizes);
  const tiers = readList(c.tiers, { min: isCount, pct: isPercent, label: isText });
  if (!products || !colors || !methods || !printSizes || !tiers || tiers[0].min !== 1) return null;

  const regions = Object.keys(builtIn.zones);
  if (!c.zones || !c.zoneNames || !regions.every(z => isAmount(c.zones[z]) && isText(c.zoneNames[z]))) return null;
  if (!isCount(c.screenMinQty) || !isCount(c.bulkQty) || !(Number.isInteger(c.depositTrips) && c.depositTrips >= 0 && c.depositTrips <= 4)) return null;
  if (!isFlag(o.active) || !isPercent(o.pct) || !isText(o.scope)) return null;

  return {
    catalog: Object.assign({}, builtIn, {
      products, fabrics, colors, methods, printSizes, tiers,
      zones: Object.assign({}, c.zones), zoneNames: Object.assign({}, c.zoneNames),
      sizes: sizesOf(products),
      screenMinQty: c.screenMinQty, bulkQty: c.bulkQty, depositTrips: c.depositTrips
    }),
    offers: { active: o.active, pct: o.pct, scope: o.scope },
    whatsapp: /^\d{8,15}$/.test(data.whatsapp) ? data.whatsapp : ''
  };
}

/** One coupon as the database describes it, or null if it is missing or cannot be trusted. */
function readCoupon(c) {
  if (!c || !isText(c.code) || (c.type !== 'percent' && c.type !== 'fixed') || !isCount(c.value)) return null;
  if (!isText(c.start) || !isText(c.end) || !isAmount(c.limit) || !isAmount(c.used) || !isFlag(c.active) || !isText(c.scope)) return null;
  return { code: c.code, type: c.type, value: c.value, start: c.start, end: c.end, limit: c.limit, used: c.used, active: c.active, scope: c.scope };
}

/* ---------- browser side ---------- */
function useRemoteData(remote) {
  store = Object.assign({}, store, { catalog: remote.catalog, offers: remote.offers });
  if (remote.whatsapp) CONTACT = Object.assign({}, CONTACT, { whatsapp: remote.whatsapp });
}

/* Run before the first render so a returning visitor never sees older prices. */
function loadCachedCatalog() {
  const raw = storage.get(CATALOG_CACHE_KEY);
  if (!raw) return;
  try {
    const remote = readRemoteData(JSON.parse(raw), seedCatalog());
    if (remote) useRemoteData(remote);
  } catch (e) { console.warn('saved catalog is unreadable', e); }
}

async function syncCatalog() {
  try {
    const data = await rpc('public_catalog', {}, { timeout: CATALOG_TIMEOUT_MS });
    const remote = readRemoteData(data, seedCatalog());
    if (!remote) throw new Error('catalog from the database was refused');
    const raw = JSON.stringify(data);
    if (raw === storage.get(CATALOG_CACHE_KEY)) return; // already on screen
    storage.set(CATALOG_CACHE_KEY, raw);
    useRemoteData(remote);
    redrawWithNewCatalog();
  } catch (e) {
    console.warn('using the saved prices', e);
  }
}

function redrawWithNewCatalog() {
  refreshStorefront();
  renderHeroSwatches();
  markHeroSwatches();
  initContact();
  renderWork();
  if (currentView === 'admin') renderAdmin();
  if (drawerIsOpen() && drawerView === 'checkout') renderCheckoutTotals();
}
