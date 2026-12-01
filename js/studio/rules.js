/**
 * Studio Layer-Kind Method & Deposit Rules.
 * Single declarative rule table driving both UI validation and SQL parity tests.
 * Pure ES module (no DOM, no external dependencies).
 */

import { ZONE_IDS } from './doc.js';

export const EMB_MIN_TEXT_CM = 0.7;
export const SCREEN_MAX_COLORS = 4;
export const VECTOR_KINDS = Object.freeze(['text', 'library', 'shape']);

/**
 * Declarative rule table per print method id.
 * - allowedKinds: optional array of allowed visible layer kinds
 * - minTextCm: optional minimum height (cm) for visible text layers
 * - polyesterOnly / lightColorOnly: fabric & colour constraints
 * - minQtyFromCatalog: enforces catalog.screenMinQty
 * - maxSpotColors: blocks raster images and caps distinct spot colours
 */
export const STUDIO_METHOD_RULES = Object.freeze({
  dtf: Object.freeze({}),
  emb: Object.freeze({
    allowedKinds: VECTOR_KINDS,
    minTextCm: EMB_MIN_TEXT_CM,
    kindError: 'التطريز للّوجو والأشكال والنص بس.'
  }),
  sub: Object.freeze({
    polyesterOnly: true,
    lightColorOnly: true,
    warnWhite: 'السبليميشن مابيطبعش أبيض؛ الأجزاء البيضاء هتطلع بلون القماش.'
  }),
  vinyl: Object.freeze({
    allowedKinds: VECTOR_KINDS,
    kindError: 'التقنية دي للأشكال والنصوص والملصقات بألوان سادة بس.'
  }),
  foam: Object.freeze({
    allowedKinds: VECTOR_KINDS,
    kindError: 'التقنية دي للأشكال والنصوص والملصقات بألوان سادة بس.'
  }),
  rubber: Object.freeze({
    allowedKinds: VECTOR_KINDS,
    kindError: 'التقنية دي للأشكال والنصوص والملصقات بألوان سادة بس.'
  }),
  screen: Object.freeze({
    minQtyFromCatalog: true,
    maxSpotColors: SCREEN_MAX_COLORS
  })
});

/** Return all visible layers across zones in canonical zone order. */
export function visibleLayers(doc) {
  const out = [];
  const zones = (doc && doc.zones) || {};
  for (const zid of ZONE_IDS) {
    const z = zones[zid];
    if (!z || !Array.isArray(z.layers)) continue;
    for (const layer of z.layers) {
      if (layer && !layer.hidden) out.push(layer);
    }
  }
  return out;
}

/**
 * Count distinct spot colours across all visible layers in a scene.
 * Returns -1 if any visible raster `image` layer is present (not spot-separable).
 */
export function spotColorCount(doc) {
  const colors = new Set();
  const layers = visibleLayers(doc);
  for (const layer of layers) {
    if (layer.kind === 'image') return -1;
    if (layer.kind === 'text') {
      const c = String(layer.color || 'auto').toLowerCase();
      colors.add(c);
    } else if (layer.kind === 'shape') {
      const fill = String(layer.fill || 'none').toLowerCase();
      if (fill !== 'none') colors.add(fill);
      const stroke = String(layer.stroke || 'none').toLowerCase();
      if (stroke !== 'none') colors.add(stroke);
    } else if (layer.kind === 'library') {
      const p = String((layer.colors && layer.colors.p) || 'auto').toLowerCase();
      const a = String((layer.colors && layer.colors.a) || 'auto').toLowerCase();
      colors.add(p === 'auto' ? 'auto_p' : p);
      colors.add(a === 'auto' ? 'auto_a' : a);
    } else if (layer.kind === 'brush') {
      for (const st of layer.strokes || []) {
        if (!st.erase && st.color) colors.add(String(st.color).toLowerCase());
      }
    }
  }
  return colors.size;
}

/**
 * Check whether `method` is allowed for `doc` + `{ fabricId, colorId, qty }` against `catalog`.
 * Returns '' if allowed, or an Arabic explanation string if blocked.
 */
export function studioMethodBlockReason(method, doc, ctx, catalog) {
  if (!method || !method.available) return 'مش متاحة دلوقتي.';
  const rule = STUDIO_METHOD_RULES[method.id] || {};

  if (rule.polyesterOnly) {
    const fabric = (catalog.fabrics || []).find(f => f.id === ctx.fabricId);
    if (!fabric || !fabric.polyester) return 'السبليميشن محتاج خامة بوليستر.';
  }
  if (rule.lightColorOnly) {
    const color = (catalog.colors || []).find(c => c.id === ctx.colorId);
    if (!color || !color.light) return 'السبليميشن بيطلع على الألوان الفاتحة بس.';
  }
  if (rule.minQtyFromCatalog && (Number(ctx.qty) || 1) < catalog.screenMinQty) {
    return 'السكرين للكميات من ' + catalog.screenMinQty + ' قطعة.';
  }

  const layers = visibleLayers(doc);

  if (rule.maxSpotColors) {
    const count = spotColorCount(doc);
    if (count === -1) return 'السكرين محتاج تصميم بألوان محددة، مش صورة.';
    if (count > rule.maxSpotColors) {
      return 'السكرين لحد ' + rule.maxSpotColors + ' ألوان بالكتير.';
    }
  }

  if (rule.allowedKinds) {
    const bad = layers.find(l => !rule.allowedKinds.includes(l.kind));
    if (bad) return rule.kindError || 'نوع التصميم ده مش مناسب للتقنية دي.';
  }

  if (rule.minTextCm !== undefined) {
    const tooSmall = layers.find(l => l.kind === 'text' && (Number(l.h) || 0) < rule.minTextCm);
    if (tooSmall) return 'أقل ارتفاع للنص في التطريز ' + rule.minTextCm + ' سم.';
  }

  return '';
}

/** Non-blocking warnings for the studio UI (e.g. white ink on sublimation). */
export function studioMethodWarnings(method, doc, ctx, catalog) {
  const warnings = [];
  if (!method) return warnings;
  const rule = STUDIO_METHOD_RULES[method.id];
  if (rule && rule.warnWhite) {
    const color = (catalog.colors || []).find(c => c.id === ctx.colorId);
    if (color && color.id !== 'white') warnings.push(rule.warnWhite);
  }
  return warnings;
}

/**
 * Studio deposit rule: any visible layer other than a library design requires a deposit.
 */
export function studioNeedsDeposit(doc) {
  return visibleLayers(doc).some(l => l.kind !== 'library');
}
