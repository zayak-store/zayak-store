/**
 * Studio Geometry: cm <-> px conversions, rotated bounding boxes, A-tier
 * containment, snapping to zone/layers/15 deg, and image DPI classification.
 * Pure ES module (no DOM, no external dependencies).
 */

export const CM_PER_INCH = 2.54;
export const PRINT_DPI = 300;
export const PRINT_PX_PER_CM = PRINT_DPI / CM_PER_INCH; // ~118.110236 px/cm
export const PREVIEW_PX_PER_CM = 25;

/** A-series tiers in cm (sorted smallest to largest) with pricing multipliers. */
export const A_TIERS = Object.freeze([
  Object.freeze({ id: 'A6', w: 10.5, h: 14.8, mult: 0.5 }),
  Object.freeze({ id: 'A5', w: 14.8, h: 21.0, mult: 0.7 }),
  Object.freeze({ id: 'A4', w: 21.0, h: 29.7, mult: 1.0 }),
  Object.freeze({ id: 'A3', w: 29.7, h: 42.0, mult: 1.5 })
]);

/** Small zones that are always billed at A6 regardless of layer dimensions. */
export const SMALL_ZONES = new Set(['sleeve_r', 'sleeve_l', 'hood', 'pocket']);

export const DPI_WARN = 200;
export const DPI_LOW = 120;

const EPS = 1e-6;

/** Convert cm to integer pixels at `pxPerCm` (defaults to 300 DPI: 29.7 cm = 3508 px). */
export function cmToPx(cm, pxPerCm = PRINT_PX_PER_CM) {
  return Math.round(cm * pxPerCm);
}

/** Convert cm to exact floating-point pixels at `pxPerCm`. */
export function cmToPxExact(cm, pxPerCm = PRINT_PX_PER_CM) {
  return cm * pxPerCm;
}

/** Convert pixels to cm at `pxPerCm`. */
export function pxToCm(px, pxPerCm = PRINT_PX_PER_CM) {
  return px / pxPerCm;
}

/**
 * Axis-aligned bounding box of a single layer rotated around its centre `(x, y)`.
 * Returns { cx, cy, w, h, minX, minY, maxX, maxY }.
 */
export function rotatedBox(layer) {
  const cx = Number(layer.x) || 0;
  const cy = Number(layer.y) || 0;
  const lw = Math.abs(Number(layer.w) || 0);
  const lh = Math.abs(Number(layer.h) || 0);
  const rad = ((Number(layer.rot) || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const w = lw * c + lh * s;
  const h = lw * s + lh * c;
  return {
    cx,
    cy,
    w,
    h,
    minX: cx - w / 2,
    minY: cy - h / 2,
    maxX: cx + w / 2,
    maxY: cy + h / 2
  };
}

/**
 * Union bounding box of all visible layers (`!layer.hidden`) in a zone.
 * Returns null if there are no visible layers.
 */
export function zoneBoundingBox(layers) {
  const visible = (layers || []).filter(l => l && !l.hidden);
  if (!visible.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const l of visible) {
    const b = rotatedBox(l);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    w: maxX - minX,
    h: maxY - minY,
    count: visible.length
  };
}

/** True when a box `w x h` cm fits inside `tierId` in either portrait or landscape orientation. */
export function tierFits(w, h, tierId) {
  const tier = A_TIERS.find(t => t.id === tierId);
  if (!tier) return false;
  const shortSide = Math.min(w, h);
  const longSide = Math.max(w, h);
  return shortSide <= tier.w + EPS && longSide <= tier.h + EPS;
}

/**
 * Smallest A-tier containing `w x h` cm in either orientation (containment, not area:
 * e.g. 5 x 40 cm -> A3). Caps at A3.
 */
export function tierForBox(w, h) {
  for (const t of A_TIERS) {
    if (tierFits(w, h, t.id)) return t.id;
  }
  return 'A3';
}

/** Pricing tier for a zone: sleeves, hood and pocket are always A6; front/back use containment. */
export function zoneTier(zoneId, bbox) {
  if (SMALL_ZONES.has(zoneId)) return 'A6';
  return tierForBox(bbox.w, bbox.h);
}

/**
 * Check if reducing width or height by at most `maxReduceCm` (default 1 cm) drops
 * the bounding box to the next cheaper A-tier. Useful for live pricing nudges.
 */
export function tierNudge(w, h, maxReduceCm = 1.0) {
  const curId = tierForBox(w, h);
  const idx = A_TIERS.findIndex(t => t.id === curId);
  if (idx <= 0) return null;
  const prev = A_TIERS[idx - 1];
  const shortSide = Math.min(w, h);
  const longSide = Math.max(w, h);
  const needShort = Math.max(0, shortSide - prev.w);
  const needLong = Math.max(0, longSide - prev.h);
  const need = Math.max(needShort, needLong);
  if (need > EPS && need <= maxReduceCm + EPS) {
    return { targetTier: prev.id, reduceCm: Number(need.toFixed(1)) };
  }
  return null;
}

/**
 * Effective print DPI for an image layer given its asset pixel dimensions.
 * Formula: DPI = px / (cm / 2.54), taking the lower of X/Y DPI.
 */
export function layerDpi(layer, asset) {
  if (!layer || !asset || !layer.w || !layer.h || !asset.w || !asset.h) return null;
  const cropW = layer.crop && layer.crop.w ? layer.crop.w : 1;
  const cropH = layer.crop && layer.crop.h ? layer.crop.h : 1;
  const pxW = asset.w * cropW;
  const pxH = asset.h * cropH;
  const dpiX = pxW / (layer.w / CM_PER_INCH);
  const dpiY = pxH / (layer.h / CM_PER_INCH);
  const dpi = Math.round(Math.min(dpiX, dpiY));
  const level = dpi < DPI_LOW ? 'low' : dpi < DPI_WARN ? 'warn' : 'ok';
  return { dpi, dpiX: Math.round(dpiX), dpiY: Math.round(dpiY), level };
}

/** Snap rotation in degrees to multiples of `step` (default 15 deg) within `threshold` deg. */
export function snapRotation(deg, step = 15, threshold = 4) {
  const norm = ((deg % 360) + 540) % 360 - 180; // [-180, 180)
  const nearest = Math.round(norm / step) * step;
  if (Math.abs(norm - nearest) <= threshold) {
    const wrapped = nearest === 180 ? -180 : nearest;
    return { rot: wrapped, snapped: true };
  }
  return { rot: norm, snapped: false };
}

/**
 * Snap a dragged box `{ x, y, w, h }` to zone centre, zone edges, and other layers'
 * centres/edges within `thresholdCm` (e.g. 8 screen px / pxPerCm).
 * Returns `{ x, y, guides }`.
 */
export function snapPosition(box, zoneBounds, otherBoxes = [], thresholdCm = 0.6) {
  const halfW = box.w / 2;
  const halfH = box.h / 2;

  const xTargets = [
    { pos: zoneBounds.w / 2, kind: 'zone-center', guide: zoneBounds.w / 2 },
    { pos: halfW, kind: 'zone-edge', guide: 0 },
    { pos: zoneBounds.w - halfW, kind: 'zone-edge', guide: zoneBounds.w }
  ];
  const yTargets = [
    { pos: zoneBounds.h / 2, kind: 'zone-center', guide: zoneBounds.h / 2 },
    { pos: halfH, kind: 'zone-edge', guide: 0 },
    { pos: zoneBounds.h - halfH, kind: 'zone-edge', guide: zoneBounds.h }
  ];

  for (const ob of otherBoxes) {
    const obHalfW = ob.w / 2;
    const obHalfH = ob.h / 2;
    xTargets.push(
      { pos: ob.x, kind: 'layer-center', guide: ob.x },
      { pos: ob.x - obHalfW + halfW, kind: 'layer-edge', guide: ob.x - obHalfW },
      { pos: ob.x + obHalfW - halfW, kind: 'layer-edge', guide: ob.x + obHalfW },
      { pos: ob.x - obHalfW - halfW, kind: 'layer-edge', guide: ob.x - obHalfW },
      { pos: ob.x + obHalfW + halfW, kind: 'layer-edge', guide: ob.x + obHalfW }
    );
    yTargets.push(
      { pos: ob.y, kind: 'layer-center', guide: ob.y },
      { pos: ob.y - obHalfH + halfH, kind: 'layer-edge', guide: ob.y - obHalfH },
      { pos: ob.y + obHalfH - halfH, kind: 'layer-edge', guide: ob.y + obHalfH },
      { pos: ob.y - obHalfH - halfH, kind: 'layer-edge', guide: ob.y - obHalfH },
      { pos: ob.y + obHalfH + halfH, kind: 'layer-edge', guide: ob.y + obHalfH }
    );
  }

  let bestX = { dist: thresholdCm + EPS, pos: box.x, guide: null };
  for (const t of xTargets) {
    const d = Math.abs(box.x - t.pos);
    if (d < bestX.dist) bestX = { dist: d, pos: t.pos, guide: { axis: 'x', at: t.guide, kind: t.kind } };
  }

  let bestY = { dist: thresholdCm + EPS, pos: box.y, guide: null };
  for (const t of yTargets) {
    const d = Math.abs(box.y - t.pos);
    if (d < bestY.dist) bestY = { dist: d, pos: t.pos, guide: { axis: 'y', at: t.guide, kind: t.kind } };
  }

  const guides = [];
  if (bestX.guide) guides.push(bestX.guide);
  if (bestY.guide) guides.push(bestY.guide);

  return {
    x: bestX.guide ? Number(bestX.pos.toFixed(4)) : box.x,
    y: bestY.guide ? Number(bestY.pos.toFixed(4)) : box.y,
    guides
  };
}
