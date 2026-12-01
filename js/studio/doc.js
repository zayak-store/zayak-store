/**
 * Studio Scene Document (v1): immutable cm-based multi-zone scene, validator,
 * immutable layer operations, and snapshot undo/redo history.
 * Pure ES module (no DOM, no external dependencies).
 */

export const SCENE_VERSION = 1;

export const ZONE_IDS = Object.freeze([
  'front',
  'back',
  'sleeve_r',
  'sleeve_l',
  'hood',
  'pocket'
]);

export const ZONE_NAMES = Object.freeze({
  front: 'قدّام',
  back: 'ضهر',
  sleeve_r: 'كُم يمين',
  sleeve_l: 'كُم شمال',
  hood: 'كابيشو',
  pocket: 'جيب'
});

/** Default printable zone dimensions in cm (matching A3 max for body, A6/A5 for small zones). */
export const ZONE_BOUNDS = Object.freeze({
  front: Object.freeze({ w: 30, h: 42 }),
  back: Object.freeze({ w: 30, h: 42 }),
  sleeve_r: Object.freeze({ w: 10.5, h: 14.8 }),
  sleeve_l: Object.freeze({ w: 10.5, h: 14.8 }),
  hood: Object.freeze({ w: 14.8, h: 21 }),
  pocket: Object.freeze({ w: 10.5, h: 14.8 })
});

export const LAYER_KINDS = Object.freeze(['image', 'text', 'shape', 'library', 'brush']);

export const ALLOWED_FONTS = Object.freeze([
  'alex',
  'alexl',
  'plex',
  'kufi',
  'cairo',
  'tajawal',
  'amiri',
  'lalezar'
]);

export const ALLOWED_SHAPES = Object.freeze([
  'rect',
  'circle',
  'triangle',
  'star',
  'line',
  'ring'
]);

export const ALLOWED_MIMES = Object.freeze([
  'image/png',
  'image/jpeg',
  'image/webp'
]);

export const ALLOWED_ALIGNS = Object.freeze(['right', 'center', 'left']);

export const MAX_LAYERS = 40;
export const MAX_JSON_BYTES = 256 * 1024;
export const MAX_BRUSH_POINTS = 5000;
export const MAX_TEXT_LEN = 200;
export const MAX_UNDO = 100;

export const ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
export const LIBRARY_ID_RE = /^[a-z0-9]{1,20}$/;
export const UPLOAD_PATH_RE = /^uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

/** Compute UTF-8 byte size of the JSON representation of a scene document. */
export function sceneByteSize(doc) {
  const json = JSON.stringify(doc);
  if (utf8Encoder) return utf8Encoder.encode(json).length;
  return unescape(encodeURIComponent(json)).length;
}

/** Count total layers across all zones in a scene document. */
export function totalLayerCount(doc) {
  if (!doc || typeof doc.zones !== 'object' || !doc.zones) return 0;
  let total = 0;
  for (const z of Object.values(doc.zones)) {
    if (z && Array.isArray(z.layers)) total += z.layers.length;
  }
  return total;
}

/** Count total coordinate points across all strokes in a brush layer. */
export function countBrushPoints(layer) {
  if (!layer || !Array.isArray(layer.strokes)) return 0;
  let pts = 0;
  for (const s of layer.strokes) {
    if (s && Array.isArray(s.pts)) pts += s.pts.length;
  }
  return pts;
}

function deepClone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function hasUnsafeMarkup(s) {
  return typeof s === 'string' && s.includes('<');
}

function isHexOrAuto(v) {
  return v === 'auto' || (typeof v === 'string' && HEX_RE.test(v));
}

function isHexOrNone(v) {
  return v === 'none' || (typeof v === 'string' && HEX_RE.test(v));
}

/** Create a new empty frozen scene document. */
export function createScene(product = 'tee', zoneIds = ['front', 'back', 'sleeve_r']) {
  const zones = {};
  for (const zid of zoneIds) {
    if (ZONE_IDS.includes(zid)) zones[zid] = { layers: [] };
  }
  return deepFreeze({
    v: SCENE_VERSION,
    product: String(product || 'tee'),
    zones,
    assets: {}
  });
}

function validateAsset(id, asset, errors) {
  if (!ID_RE.test(id)) errors.push(`assets.${id}: invalid asset id`);
  if (!isPlainObject(asset)) {
    errors.push(`assets.${id}: must be an object`);
    return;
  }
  if (typeof asset.path !== 'string' || !UPLOAD_PATH_RE.test(asset.path)) {
    errors.push(`assets.${id}.path: invalid upload path`);
  }
  if (!Number.isInteger(asset.w) || asset.w < 1 || asset.w > 20000) {
    errors.push(`assets.${id}.w: invalid pixel width`);
  }
  if (!Number.isInteger(asset.h) || asset.h < 1 || asset.h > 20000) {
    errors.push(`assets.${id}.h: invalid pixel height`);
  }
  if (!ALLOWED_MIMES.includes(asset.mime)) {
    errors.push(`assets.${id}.mime: unsupported mime`);
  }
}

function validateLayer(layer, path, assets, errors) {
  if (!isPlainObject(layer)) {
    errors.push(`${path}: layer must be an object`);
    return;
  }
  if (typeof layer.id !== 'string' || !ID_RE.test(layer.id)) {
    errors.push(`${path}.id: invalid layer id`);
  }
  if (!LAYER_KINDS.includes(layer.kind)) {
    errors.push(`${path}.kind: unknown layer kind`);
    return;
  }
  if (!isFiniteNum(layer.x) || layer.x < -100 || layer.x > 200) {
    errors.push(`${path}.x: out of range`);
  }
  if (!isFiniteNum(layer.y) || layer.y < -100 || layer.y > 200) {
    errors.push(`${path}.y: out of range`);
  }
  if (!isFiniteNum(layer.w) || layer.w <= 0 || layer.w > 60) {
    errors.push(`${path}.w: must be in (0, 60] cm`);
  }
  if (!isFiniteNum(layer.h) || layer.h <= 0 || layer.h > 60) {
    errors.push(`${path}.h: must be in (0, 60] cm`);
  }
  if (layer.rot !== undefined && (!isFiniteNum(layer.rot) || layer.rot < -360 || layer.rot > 360)) {
    errors.push(`${path}.rot: must be in [-360, 360]`);
  }
  if (layer.flipX !== undefined && typeof layer.flipX !== 'boolean') {
    errors.push(`${path}.flipX: must be boolean`);
  }
  if (layer.opacity !== undefined && (!isFiniteNum(layer.opacity) || layer.opacity < 0 || layer.opacity > 1)) {
    errors.push(`${path}.opacity: must be in [0, 1]`);
  }
  if (layer.hidden !== undefined && typeof layer.hidden !== 'boolean') {
    errors.push(`${path}.hidden: must be boolean`);
  }
  if (layer.locked !== undefined && typeof layer.locked !== 'boolean') {
    errors.push(`${path}.locked: must be boolean`);
  }

  if (layer.kind === 'image') {
    if (typeof layer.asset !== 'string' || !assets || !Object.prototype.hasOwnProperty.call(assets, layer.asset)) {
      errors.push(`${path}.asset: missing referenced asset`);
    }
    if (layer.crop !== undefined && layer.crop !== null) {
      const c = layer.crop;
      if (!isPlainObject(c) || !isFiniteNum(c.x) || !isFiniteNum(c.y) || !isFiniteNum(c.w) || !isFiniteNum(c.h) ||
          c.x < 0 || c.y < 0 || c.w <= 0 || c.h <= 0 || c.x + c.w > 1.0001 || c.y + c.h > 1.0001) {
        errors.push(`${path}.crop: invalid normalized crop rectangle`);
      }
    }
  } else if (layer.kind === 'text') {
    if (typeof layer.text !== 'string' || layer.text.trim().length < 1 || layer.text.length > MAX_TEXT_LEN) {
      errors.push(`${path}.text: must be 1..${MAX_TEXT_LEN} chars`);
    } else if (hasUnsafeMarkup(layer.text)) {
      errors.push(`${path}.text: markup '<' is forbidden`);
    }
    if (!ALLOWED_FONTS.includes(layer.font)) {
      errors.push(`${path}.font: font not whitelisted`);
    }
    if (!isHexOrAuto(layer.color)) {
      errors.push(`${path}.color: invalid color`);
    }
    if (layer.align !== undefined && !ALLOWED_ALIGNS.includes(layer.align)) {
      errors.push(`${path}.align: invalid alignment`);
    }
    if (layer.spacing !== undefined && (!isFiniteNum(layer.spacing) || layer.spacing < -0.5 || layer.spacing > 2)) {
      errors.push(`${path}.spacing: out of range`);
    }
    if (layer.curve !== undefined && (!isFiniteNum(layer.curve) || layer.curve < -1 || layer.curve > 1)) {
      errors.push(`${path}.curve: must be in [-1, 1]`);
    }
  } else if (layer.kind === 'shape') {
    if (!ALLOWED_SHAPES.includes(layer.type)) {
      errors.push(`${path}.type: shape not whitelisted`);
    }
    if (!isHexOrNone(layer.fill)) {
      errors.push(`${path}.fill: invalid fill`);
    }
    if (layer.stroke !== undefined && !isHexOrNone(layer.stroke)) {
      errors.push(`${path}.stroke: invalid stroke`);
    }
    if (layer.strokeWidth !== undefined && (!isFiniteNum(layer.strokeWidth) || layer.strokeWidth < 0 || layer.strokeWidth > 5)) {
      errors.push(`${path}.strokeWidth: out of range`);
    }
  } else if (layer.kind === 'library') {
    const libId = layer.libraryId !== undefined ? layer.libraryId : layer.id;
    if (typeof libId !== 'string' || !LIBRARY_ID_RE.test(libId)) {
      errors.push(`${path}.libraryId: invalid library design id`);
    }
    if (layer.ver !== undefined && (!Number.isInteger(layer.ver) || layer.ver < 1)) {
      errors.push(`${path}.ver: must be integer >= 1`);
    }
    if (layer.colors !== undefined) {
      if (!isPlainObject(layer.colors) ||
          (layer.colors.p !== undefined && !isHexOrAuto(layer.colors.p)) ||
          (layer.colors.a !== undefined && !isHexOrAuto(layer.colors.a))) {
        errors.push(`${path}.colors: invalid library colors`);
      }
    }
  } else if (layer.kind === 'brush') {
    if (!Array.isArray(layer.strokes) || layer.strokes.length === 0) {
      errors.push(`${path}.strokes: must be a non-empty array`);
    } else {
      let ptCount = 0;
      layer.strokes.forEach((st, si) => {
        if (!isPlainObject(st) || !Array.isArray(st.pts) || st.pts.length === 0) {
          errors.push(`${path}.strokes[${si}]: invalid stroke`);
          return;
        }
        ptCount += st.pts.length;
        for (const pt of st.pts) {
          if (!Array.isArray(pt) || pt.length !== 2 || !isFiniteNum(pt[0]) || !isFiniteNum(pt[1])) {
            errors.push(`${path}.strokes[${si}].pts: invalid point`);
            break;
          }
        }
        if (!isFiniteNum(st.size) || st.size <= 0 || st.size > 10) {
          errors.push(`${path}.strokes[${si}].size: must be in (0, 10] cm`);
        }
        if (!st.erase && (typeof st.color !== 'string' || !HEX_RE.test(st.color))) {
          errors.push(`${path}.strokes[${si}].color: invalid hex color`);
        }
        if (st.erase !== undefined && typeof st.erase !== 'boolean') {
          errors.push(`${path}.strokes[${si}].erase: must be boolean`);
        }
      });
      if (ptCount > MAX_BRUSH_POINTS) {
        errors.push(`${path}.strokes: exceeds ${MAX_BRUSH_POINTS} points`);
      }
    }
  }
}

/**
 * Validate a scene document against schema, whitelists, references, and size caps.
 * Returns { ok: true, errors: [], doc } or { ok: false, errors: [...] }.
 */
export function validateScene(doc) {
  const errors = [];
  if (!isPlainObject(doc)) {
    return { ok: false, errors: ['doc: must be an object'] };
  }
  if (doc.v !== SCENE_VERSION) {
    errors.push(`v: expected ${SCENE_VERSION}`);
  }
  if (typeof doc.product !== 'string' || !/^[a-z0-9-]{1,32}$/.test(doc.product)) {
    errors.push('product: invalid product slug');
  }
  if (hasUnsafeMarkup(JSON.stringify(doc))) {
    errors.push('doc: markup character < is forbidden');
  }
  if (sceneByteSize(doc) > MAX_JSON_BYTES) {
    errors.push(`doc: exceeds ${MAX_JSON_BYTES} bytes`);
  }
  if (!isPlainObject(doc.assets)) {
    errors.push('assets: must be an object');
  } else {
    for (const [id, asset] of Object.entries(doc.assets)) {
      validateAsset(id, asset, errors);
    }
  }
  if (!isPlainObject(doc.zones) || Object.keys(doc.zones).length === 0) {
    errors.push('zones: must be a non-empty object');
  } else {
    let layerCount = 0;
    const seenIds = new Set();
    for (const [zid, zone] of Object.entries(doc.zones)) {
      if (!ZONE_IDS.includes(zid)) {
        errors.push(`zones.${zid}: unknown zone`);
        continue;
      }
      if (!isPlainObject(zone) || !Array.isArray(zone.layers)) {
        errors.push(`zones.${zid}.layers: must be an array`);
        continue;
      }
      layerCount += zone.layers.length;
      zone.layers.forEach((layer, idx) => {
        if (layer && typeof layer.id === 'string') {
          const key = `${zid}:${layer.id}`;
          if (seenIds.has(key)) errors.push(`zones.${zid}.layers[${idx}]: duplicate id ${layer.id}`);
          seenIds.add(key);
        }
        validateLayer(layer, `zones.${zid}.layers[${idx}]`, doc.assets, errors);
      });
    }
    if (layerCount > MAX_LAYERS) {
      errors.push(`zones: total layers ${layerCount} exceeds ${MAX_LAYERS}`);
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], doc: deepFreeze(deepClone(doc)) };
}

function normalizeLayerDefaults(layer) {
  return Object.assign(
    {
      rot: 0,
      flipX: false,
      opacity: 1,
      hidden: false,
      locked: false
    },
    deepClone(layer)
  );
}

function commit(nextDoc) {
  const res = validateScene(nextDoc);
  if (!res.ok) throw new Error(res.errors[0]);
  return res.doc;
}

/** Add or replace an asset entry in doc.assets (immutable). */
export function addAsset(doc, id, asset) {
  const next = deepClone(doc);
  next.assets = next.assets || {};
  next.assets[id] = deepClone(asset);
  return commit(next);
}

/** Remove asset entries not referenced by any image layer (immutable). */
export function pruneUnusedAssets(doc) {
  const used = new Set();
  for (const zone of Object.values(doc.zones || {})) {
    for (const layer of zone.layers || []) {
      if (layer.kind === 'image' && layer.asset) used.add(layer.asset);
    }
  }
  const next = deepClone(doc);
  for (const id of Object.keys(next.assets || {})) {
    if (!used.has(id)) delete next.assets[id];
  }
  return commit(next);
}

/** Find a layer in a zone by id, or null. */
export function findLayer(doc, zoneId, layerId) {
  const zone = doc && doc.zones && doc.zones[zoneId];
  if (!zone || !Array.isArray(zone.layers)) return null;
  return zone.layers.find(l => l.id === layerId) || null;
}

/** Add a layer to a zone at optional index (defaults to top / end of array). */
export function addLayer(doc, zoneId, layer, index) {
  const next = deepClone(doc);
  if (!next.zones[zoneId]) {
    if (!ZONE_IDS.includes(zoneId)) throw new Error(`unknown zone: ${zoneId}`);
    next.zones[zoneId] = { layers: [] };
  }
  const normalized = normalizeLayerDefaults(layer);
  const layers = next.zones[zoneId].layers;
  if (typeof index === 'number' && index >= 0 && index <= layers.length) {
    layers.splice(index, 0, normalized);
  } else {
    layers.push(normalized);
  }
  return commit(next);
}

/**
 * Update a layer by id. Locked layers refuse edits unless `{ force: true }` is passed
 * or the patch only toggles `locked: false`.
 */
export function updateLayer(doc, zoneId, layerId, patch, opts = {}) {
  const next = deepClone(doc);
  const zone = next.zones[zoneId];
  if (!zone) throw new Error(`unknown zone: ${zoneId}`);
  const idx = zone.layers.findIndex(l => l.id === layerId);
  if (idx === -1) throw new Error(`layer not found: ${layerId}`);
  const cur = zone.layers[idx];
  const keys = Object.keys(patch || {});
  const unlocking = keys.length === 1 && keys[0] === 'locked' && patch.locked === false;
  if (cur.locked && !opts.force && !unlocking) {
    throw new Error(`layer is locked: ${layerId}`);
  }
  zone.layers[idx] = Object.assign({}, cur, deepClone(patch), { id: cur.id, kind: cur.kind });
  return commit(next);
}

/** Remove a layer from a zone by id. */
export function removeLayer(doc, zoneId, layerId) {
  const next = deepClone(doc);
  const zone = next.zones[zoneId];
  if (!zone) throw new Error(`unknown zone: ${zoneId}`);
  const idx = zone.layers.findIndex(l => l.id === layerId);
  if (idx === -1) throw new Error(`layer not found: ${layerId}`);
  zone.layers.splice(idx, 1);
  return commit(next);
}

/** Duplicate a layer in a zone, slightly offset by 1 cm if space permits. */
export function duplicateLayer(doc, zoneId, layerId, newId) {
  const src = findLayer(doc, zoneId, layerId);
  if (!src) throw new Error(`layer not found: ${layerId}`);
  const idx = doc.zones[zoneId].layers.findIndex(l => l.id === layerId);
  const copy = deepClone(src);
  if (copy.kind === 'library' && copy.libraryId === undefined) {
    copy.libraryId = src.id;
  }
  copy.id = newId || `${src.id}_copy_${Math.random().toString(36).slice(2, 6)}`;
  copy.x = Number((src.x + 1).toFixed(2));
  copy.y = Number((src.y + 1).toFixed(2));
  copy.locked = false;
  return addLayer(doc, zoneId, copy, idx + 1);
}

/** Reorder a layer within a zone to `toIndex`. */
export function reorderLayer(doc, zoneId, layerId, toIndex) {
  const next = deepClone(doc);
  const zone = next.zones[zoneId];
  if (!zone) throw new Error(`unknown zone: ${zoneId}`);
  const from = zone.layers.findIndex(l => l.id === layerId);
  if (from === -1) throw new Error(`layer not found: ${layerId}`);
  const target = Math.max(0, Math.min(zone.layers.length - 1, toIndex));
  const [item] = zone.layers.splice(from, 1);
  zone.layers.splice(target, 0, item);
  return commit(next);
}

/** Snapshot-based undo/redo history capped at `maxSteps` (default 100). */
export function createHistory(initialDoc, maxSteps = MAX_UNDO) {
  const validated = validateScene(initialDoc);
  if (!validated.ok) throw new Error(validated.errors[0]);
  const cap = Math.max(1, maxSteps);
  let past = [];
  let present = validated.doc;
  let future = [];

  return {
    current: () => present,
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    depth: () => ({ past: past.length, future: future.length }),
    push(nextDoc) {
      const v = validateScene(nextDoc);
      if (!v.ok) throw new Error(v.errors[0]);
      if (JSON.stringify(v.doc) === JSON.stringify(present)) return present;
      past = past.concat([present]);
      if (past.length > cap) past = past.slice(past.length - cap);
      present = v.doc;
      future = [];
      return present;
    },
    undo() {
      if (!past.length) return present;
      future = [present].concat(future).slice(0, cap);
      present = past[past.length - 1];
      past = past.slice(0, -1);
      return present;
    },
    redo() {
      if (!future.length) return present;
      past = past.concat([present]).slice(-cap);
      present = future[0];
      future = future.slice(1);
      return present;
    },
    reset(doc) {
      const v = validateScene(doc);
      if (!v.ok) throw new Error(v.errors[0]);
      past = [];
      future = [];
      present = v.doc;
      return present;
    }
  };
}
