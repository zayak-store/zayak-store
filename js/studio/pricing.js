/**
 * Studio Pricing Engine: derives per-zone A-tiers from visible rotated layer
 * bounding boxes and computes unit/gross/tier totals matching SQL studio_line_price().
 * Pure ES module (no DOM, no external dependencies).
 */

import { ZONE_IDS, ZONE_NAMES } from './doc.js';
import { SMALL_ZONES, tierNudge, zoneBoundingBox, zoneTier } from './geom.js';

const findById = (list, id) => (list || []).find(x => x.id === id) || null;
const round = n => Math.round(n);

function tierFor(tiers, qty) {
  let t = tiers[0];
  for (const x of tiers) {
    if (qty >= x.min) t = x;
  }
  return t;
}

function offerPctFor(offers, productId) {
  if (!offers || !offers.active || !(offers.pct > 0)) return 0;
  if (offers.scope === 'all' || offers.scope === productId) return Math.min(90, offers.pct);
  return 0;
}

/**
 * Price every zone that has at least one visible layer.
 * Sleeves, hood and pocket always bill at A6; front and back use bounding-box containment.
 */
export function priceStudioZones(doc, method, catalog) {
  const zones = (doc && doc.zones) || {};
  const printLines = [];

  for (const zoneId of ZONE_IDS) {
    const z = zones[zoneId];
    if (!z || !Array.isArray(z.layers)) continue;
    const bbox = zoneBoundingBox(z.layers);
    if (!bbox) continue;

    const tierId = zoneTier(zoneId, bbox);
    const sizeObj = findById(catalog.printSizes, tierId) || findById(catalog.printSizes, 'A4');
    const price = round(method.price * sizeObj.mult);
    const nudge = SMALL_ZONES.has(zoneId) ? null : tierNudge(bbox.w, bbox.h);

    printLines.push({
      zoneId,
      label: ZONE_NAMES[zoneId] || zoneId,
      printSize: sizeObj.id,
      bbox: { w: Number(bbox.w.toFixed(2)), h: Number(bbox.h.toFixed(2)) },
      price,
      nudge
    });
  }

  const printTotal = printLines.reduce((a, l) => a + l.price, 0);
  return { printLines, printTotal };
}

/**
 * Compute full line price from a Studio scene document + product/fabric/method/qty.
 * Matches `computePrice()` in pure.js and `studio_line_price()` in SQL.
 */
export function computeStudioPrice(doc, config, catalog, offers) {
  const product = findById(catalog.products, config.productId);
  const fabric = findById(catalog.fabrics, config.fabricId);
  const method = findById(catalog.methods, config.methodId);
  if (!product || !fabric || !method) return null;

  const qty = Math.max(1, Math.floor(Number(config.qty) || 1));
  const { printLines, printTotal } = priceStudioZones(doc, method, catalog);

  const unitBeforeOffer = product.base + fabric.add + printTotal;
  const offerPct = offerPctFor(offers, product.id);
  const offerDiscountUnit = round((unitBeforeOffer * offerPct) / 100);
  const unit = unitBeforeOffer - offerDiscountUnit;
  const gross = unit * qty;
  const tier = tierFor(catalog.tiers, qty);
  const tierDiscount = round((gross * tier.pct) / 100);
  const total = gross - tierDiscount;
  const nextTier = catalog.tiers.find(t => t.min > qty) || null;

  return {
    product,
    fabric,
    method,
    qty,
    base: product.base,
    fabricAdd: fabric.add,
    printLines,
    printTotal,
    unitBeforeOffer,
    offerPct,
    offerDiscountUnit,
    unit,
    gross,
    tierPct: tier.pct,
    tierDiscount,
    total,
    perPiece: round(total / qty),
    nextTier: nextTier ? { min: nextTier.min, pct: nextTier.pct, need: nextTier.min - qty } : null
  };
}

/** Map studio zone ids into legacy `chest/back/sleeve` placements for order compatibility. */
export function legacyPlacementsFromScene(doc) {
  const zones = (doc && doc.zones) || {};
  const set = new Set();
  for (const zoneId of ZONE_IDS) {
    const z = zones[zoneId];
    if (!z || !Array.isArray(z.layers) || !z.layers.some(l => l && !l.hidden)) continue;
    if (zoneId === 'front') set.add('chest');
    else if (zoneId === 'back') set.add('back');
    else set.add('sleeve');
  }
  return ['chest', 'back', 'sleeve'].filter(p => set.has(p));
}
