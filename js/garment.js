'use strict';
/* =====================================================================
   GARMENTS: inline-SVG silhouettes, viewBox 0 0 400 440, front + back.
   fills = pieces painted in the garment colour (crossfaded on recolour)
   details = shading / seams drawn on top.
   ===================================================================== */
const SHAPES = {
  tee: {
    fills(side) {
      const body = `<path d="M140 40 Q200 ${side === 'back' ? 52 : 72} 260 40 L330 66 L388 150 L338 182 L312 160 L314 420 Q200 428 86 420 L88 160 L62 182 L12 150 L70 66 Z"/>`;
      return side === 'back' ? body : `<path d="M140 40 Q200 24 260 40 Q200 72 140 40Z"/>` + body;
    },
    details(side, ln) {
      const dip = side === 'back' ? 52 : 72;
      return (side === 'back' ? '' : `<path d="M140 40 Q200 24 260 40 Q200 72 140 40Z" fill="rgba(0,0,0,.28)"/>`) +
        `<path d="M140 40 Q200 ${dip} 260 40" fill="none" stroke="${ln}" stroke-width="7"/>` +
        `<path d="M88 160 L86 420 Q100 422 114 423 L114 170Z" fill="rgba(0,0,0,.07)"/><path d="M312 160 L314 420 Q300 422 286 423 L286 170Z" fill="rgba(0,0,0,.07)"/>` +
        `<path d="M70 174 L22 144 M330 174 L378 144" stroke="${ln}" stroke-width="2"/>` +
        `<path d="M140 40 Q200 ${dip} 260 40 L330 66 L388 150 L338 182 L312 160 L314 420 Q200 428 86 420 L88 160 L62 182 L12 150 L70 66 Z" fill="none" stroke="${ln}" stroke-width="2"/>`;
    },
    area: { front: { x: 128, y: 104, w: 144, h: 180 }, back: { x: 128, y: 84, w: 144, h: 200 } },
    sleeve: { x: 336, y: 98, w: 30 },
    torso: { x: [90, 310], front: [64, 420], back: [48, 420] },
    arm: [[0, 322, 84, 24], [100, 361, 162, 24]]
  },
  oversize: {
    fills(side) {
      const body = `<path d="M132 36 Q200 ${side === 'back' ? 48 : 66} 268 36 L348 60 L396 176 L340 200 L322 176 L324 426 Q200 434 76 426 L78 176 L60 200 L4 176 L52 60 Z"/>`;
      return side === 'back' ? body : `<path d="M132 36 Q200 20 268 36 Q200 66 132 36Z"/>` + body;
    },
    details(side, ln) {
      const dip = side === 'back' ? 48 : 66;
      return (side === 'back' ? '' : `<path d="M132 36 Q200 20 268 36 Q200 66 132 36Z" fill="rgba(0,0,0,.28)"/>`) +
        `<path d="M132 36 Q200 ${dip} 268 36" fill="none" stroke="${ln}" stroke-width="9"/>` +
        `<path d="M78 176 L76 426 Q92 428 108 429 L108 186Z" fill="rgba(0,0,0,.07)"/><path d="M322 176 L324 426 Q308 428 292 429 L292 186Z" fill="rgba(0,0,0,.07)"/>` +
        `<path d="M66 190 L12 166 M334 190 L388 166 M60 72 L78 176 M340 72 L322 176" stroke="${ln}" stroke-width="2" fill="none"/>` +
        `<path d="M132 36 Q200 ${dip} 268 36 L348 60 L396 176 L340 200 L322 176 L324 426 Q200 434 76 426 L78 176 L60 200 L4 176 L52 60 Z" fill="none" stroke="${ln}" stroke-width="2"/>`;
    },
    area: { front: { x: 120, y: 104, w: 160, h: 190 }, back: { x: 120, y: 84, w: 160, h: 210 } },
    sleeve: { x: 346, y: 104, w: 30 },
    torso: { x: [79, 321], front: [58, 426], back: [44, 426] },
    arm: [[0, 334, 84, 24], [100, 366, 184, 24]]
  },
  hoodie: {
    fills(side) {
      const body = `<path d="M150 64 Q200 ${side === 'back' ? 74 : 92} 250 64 L328 88 L366 200 L386 392 L346 400 L330 236 L322 422 Q200 430 78 422 L70 236 L54 400 L14 392 L34 200 L72 88 Z"/>`;
      if (side === 'back') return body + `<path d="M140 66 Q126 152 200 176 Q274 152 260 66 Q200 82 140 66Z"/>`;
      return `<path d="M128 92 Q112 10 200 8 Q288 10 272 92 Z"/>` + body;
    },
    details(side, ln) {
      const outline = `<path d="M150 64 Q200 ${side === 'back' ? 74 : 92} 250 64 L328 88 L366 200 L386 392 L346 400 L330 236 L322 422 Q200 430 78 422 L70 236 L54 400 L14 392 L34 200 L72 88 Z" fill="none" stroke="${ln}" stroke-width="2"/>`;
      const ribs = `<path d="M58 378 L17 370 M342 378 L383 370 M80 402 Q200 410 320 402" stroke="${ln}" stroke-width="2" fill="none"/>`;
      if (side === 'back') {
        return outline + ribs + `<path d="M140 66 Q126 152 200 176 Q274 152 260 66" fill="none" stroke="${ln}" stroke-width="2"/><path d="M200 80 L200 174" stroke="${ln}" stroke-width="2"/><path d="M140 66 Q126 152 200 176 Q274 152 260 66 Q200 82 140 66Z" fill="rgba(0,0,0,.08)"/>`;
      }
      return `<path d="M150 64 Q160 26 200 24 Q240 26 250 64 Q200 92 150 64Z" fill="rgba(0,0,0,.4)"/>` +
        `<path d="M128 92 Q112 10 200 8 Q288 10 272 92" fill="none" stroke="${ln}" stroke-width="2"/>` +
        outline + ribs +
        `<path d="M128 300 L272 300 L292 384 L108 384 Z" fill="rgba(0,0,0,.06)" stroke="${ln}" stroke-width="2"/>` +
        `<path d="M186 86 L183 150 M214 86 L217 150" stroke="${ln}" stroke-width="4" stroke-linecap="round"/>`;
    },
    area: { front: { x: 132, y: 110, w: 136, h: 172 }, back: { x: 128, y: 190, w: 144, h: 170 } },
    sleeve: { x: 334, y: 130, w: 28 },
    torso: { x: [74, 326], front: [92, 420], back: [178, 420] },
    arm: [[0, 318, 96, 18], [40, 347, 200, 18], [100, 366, 392, 20]]
  },
  sweat: {
    fills(side) {
      const body = `<path d="M146 50 Q200 ${side === 'back' ? 62 : 80} 254 50 L328 84 L366 200 L386 392 L346 400 L330 236 L322 422 Q200 430 78 422 L70 236 L54 400 L14 392 L34 200 L72 84 Z"/>`;
      return side === 'back' ? body : `<path d="M146 50 Q200 34 254 50 Q200 80 146 50Z"/>` + body;
    },
    details(side, ln) {
      const dip = side === 'back' ? 62 : 80;
      return (side === 'back' ? '' : `<path d="M146 50 Q200 34 254 50 Q200 80 146 50Z" fill="rgba(0,0,0,.28)"/>`) +
        `<path d="M146 50 Q200 ${dip} 254 50" fill="none" stroke="${ln}" stroke-width="10"/>` +
        `<path d="M58 378 L17 370 M342 378 L383 370 M80 402 Q200 410 320 402" stroke="${ln}" stroke-width="2" fill="none"/>` +
        `<path d="M146 50 Q200 ${dip} 254 50 L328 84 L366 200 L386 392 L346 400 L330 236 L322 422 Q200 430 78 422 L70 236 L54 400 L14 392 L34 200 L72 84 Z" fill="none" stroke="${ln}" stroke-width="2"/>`;
    },
    area: { front: { x: 128, y: 108, w: 144, h: 190 }, back: { x: 128, y: 84, w: 144, h: 210 } },
    sleeve: { x: 334, y: 130, w: 28 },
    torso: { x: [74, 326], front: [74, 420], back: [58, 420] },
    arm: [[0, 318, 92, 18], [40, 347, 200, 18], [100, 366, 392, 20]]
  }
};

/* The drawn fallback of each piece: both fits and the zip share the hoodie, the round neck the sweatshirt. */
SHAPES.slim = SHAPES.hoodie; SHAPES.zip = SHAPES.hoodie; SHAPES.round = SHAPES.sweat;

/* Where the design sits inside a print area: size from print size × user scale, position from fx/fy (0..1). */
function designBox(area, printSizeId, scale, fx, fy) {
  const ps = findById(cat().printSizes, printSizeId) || { box: 0.82 };
  const size = Math.min(area.w * ps.box * (scale || 1), area.h);
  return { x: area.x + (fx == null ? 0.5 : fx) * (area.w - size), y: area.y + (fy == null ? 0.2 : fy) * (area.h - size), size };
}

/* ---------- print anywhere: free centre point + smart spots ---------- */
/* Size of the print box in garment units: same reference as the classic print area, so A4 stays A4. */
function printBoxSize(productId, side, printSizeId, scale) {
  const area = (SHAPES[productId] || SHAPES.tee).area[side];
  const ps = findById(cat().printSizes, printSizeId) || { box: 0.82 };
  return Math.min(area.w * ps.box * (scale || 1), area.h);
}
/* Named spots a print usually goes. The design snaps to them when dropped close by. */
function zonesFor(productId, side) {
  const sh = SHAPES[productId] || SHAPES.tee, a = sh.area[side], cx = a.x + a.w / 2;
  if (side === 'back') return [
    { id: 'neck', name: 'تحت الرقبة', x: cx, y: a.y + a.h * 0.14, size: 'A6' },
    { id: 'mid', name: 'نص الضهر', x: cx, y: a.y + a.h * 0.42, size: 'A4' },
    { id: 'low', name: 'تحت الضهر', x: cx, y: a.y + a.h * 0.84, size: 'A5' }
  ];
  return [
    { id: 'center', name: 'نص الصدر', x: cx, y: a.y + a.h * 0.36, size: 'A4' },
    { id: 'pocket', name: 'مكان الجيب', x: a.x + a.w * 0.8, y: a.y + a.h * 0.16, size: 'A6' },
    { id: 'low', name: 'تحت', x: cx, y: a.y + a.h * 0.9, size: 'A5' }
  ];
}
function printCenter(productId, side, pos) {
  const p = pos && pos[side];
  if (p && isFinite(p.x) && isFinite(p.y)) return p;
  const z = zonesFor(productId, side)[side === 'back' ? 1 : 0];
  return { x: z.x, y: z.y };
}
function boxAt(productId, side, printSizeId, scale, c) {
  const size = printBoxSize(productId, side, printSizeId, scale);
  return { x: c.x - size / 2, y: c.y - size / 2, size };
}
/* Is a point on the fabric? Uses the real silhouette path (cached Path2D per garment side). */
const silCache = {};
let silCtx = null;
function onGarment(productId, side, x, y) {
  const key = productId + side;
  if (!silCache[key]) {
    const d = [];
    (SHAPES[productId] || SHAPES.tee).fills(side).replace(/d="([^"]+)"/g, (m, v) => { d.push(new Path2D(v)); return m; });
    silCache[key] = d;
  }
  if (!silCtx) silCtx = document.createElement('canvas').getContext('2d');
  return silCache[key].some(p => silCtx.isPointInPath(p, x, y));
}
/* The body without the sleeves or the hood: a sleeve print is a print of its own. */
function onTorso(productId, side, x, y) {
  const t = (SHAPES[productId] || SHAPES.tee).torso, ys = t[side];
  return x >= t.x[0] && x <= t.x[1] && y >= ys[0] && y <= ys[1];
}
/* A print fits when its centre and a ring of points around it sit on the body. */
function printFits(productId, side, c, size) {
  const r = size * 0.32;
  return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => onTorso(productId, side, c.x + dx, c.y + dy) && onGarment(productId, side, c.x + dx, c.y + dy));
}
/* Move a print towards a point; at an edge it slides along instead of sticking. */
function slidePrint(productId, side, from, to, size) {
  return [to, { x: to.x, y: from.y }, { x: from.x, y: to.y }].find(c => printFits(productId, side, c, size)) || from;
}
/* The sleeve print on the flat drawing, or null when it faces the other side. */
function sleeveBox(productId, side, pos) {
  const shape = SHAPES[productId] || SHAPES.tee, s = shape.sleeve;
  if (!pos || !isSpot(pos.sleeve)) return side === 'front' ? { x: s.x, y: s.y, size: s.w } : null;
  const spot = sleeveSpot(pos), behind = sleeveBehind(spot);
  if (behind !== (side === 'back')) return null;
  const [x, y, half] = alongStops(shape.arm, spot.y);
  const cx = x + Math.cos(spot.x * Math.PI / 180) * half * 0.4;
  return { x: (behind ? 400 - cx : cx) - s.w / 2, y: y - s.w / 2, size: s.w };
}
function nearestZone(productId, side, c, maxDist) {
  let best = null, bd = maxDist;
  zonesFor(productId, side).forEach(z => { const d = Math.hypot(z.x - c.x, z.y - c.y); if (d < bd) { bd = d; best = z; } });
  return best;
}

/* Inner markup for a design placed in a square box. All text is escaped; AI art was sanitized on arrival. */
function designMarkup(design, box, light) {
  if (!design) return '';
  const { x, y, size } = box;
  const pos = `x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}"`;
  const ink = printInk(light);
  if (design.kind === 'library') {
    const d = libById(design.id);
    return d ? `<svg ${pos} viewBox="0 0 400 400" overflow="visible">${d.svg(ink.p, ink.a)}</svg>` : '';
  }
  if (design.kind === 'upload') {
    if (!design.url || !/^(blob:|data:image\/)/.test(design.url)) return '';
    return `<image href="${esc(design.url)}" ${pos} preserveAspectRatio="xMidYMid meet"/>`;
  }
  if (design.kind === 'text') {
    const text = String(design.text || '').slice(0, 24);
    if (!text.trim()) return '';
    const font = TEXT_FONTS.find(f => f.id === design.font) || TEXT_FONTS[0];
    const tc = TEXT_COLORS.find(c => c.id === design.color);
    const fill = tc && tc.hex ? tc.hex : ink.p;
    const fs = Math.max(28, Math.min(170, Math.floor(390 / Math.max(1, text.length * 0.56))));
    return `<svg ${pos} viewBox="0 0 400 400" overflow="visible"><text x="200" y="200" text-anchor="middle" dominant-baseline="central" font-family="${esc(font.family)}" font-weight="${font.weight}" font-size="${fs}" fill="${fill}">${esc(text)}</text></svg>`;
  }
  if (design.kind === 'ai' && design.svg) {
    return `<svg ${pos} viewBox="${esc(design.svg.viewBox)}" preserveAspectRatio="xMidYMid meet">${design.svg.inner}</svg>`;
  }
  if (design.kind === 'manual') {
    return `<svg ${pos} viewBox="0 0 400 400"><rect x="40" y="40" width="320" height="320" fill="none" stroke="${ink.p}" stroke-width="10" stroke-dasharray="24 16"/><text x="200" y="200" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="800" font-size="56" fill="${ink.p}">تصميم العميل</text></svg>`;
  }
  return '';
}

/**
 * Build a full garment SVG string.
 * o: { productId, colorId, prevColorId, side, design, placements, printSize, scale, fx, fy, interactive, cls }
 */
/* Unique ids for <defs> inside each garment SVG. A random prefix per page load keeps ids unique
   even next to previews saved in an earlier visit (cart/orders keep SVG strings in localStorage). */
const GID_PREFIX = 'z' + Math.random().toString(36).slice(2, 6);
let gidSeq = 0;
const nextGid = () => GID_PREFIX + (++gidSeq);

/* Print-method look (k scales the effect to the drawing's units).
   foam = raised and lit from the top, rubber/vinyl = slight gloss, emb = stitched edge. Others: flat. */
function printFilterDef(fid, method, k) {
  const n = v => (v * (k || 1)).toFixed(2);
  const shadow = (dy, blur, a) => `<feGaussianBlur in="SourceAlpha" stdDeviation="${n(blur)}" result="b"/><feOffset in="b" dy="${n(dy)}" result="o"/><feComponentTransfer in="o" result="sh"><feFuncA type="linear" slope="${a}"/></feComponentTransfer>`;
  const spec = (blur, scale, c, e) => `<feGaussianBlur in="SourceAlpha" stdDeviation="${n(blur)}" result="b2"/><feSpecularLighting in="b2" surfaceScale="${n(scale)}" specularConstant="${c}" specularExponent="${e}" lighting-color="#ffffff" result="sp"><feDistantLight azimuth="235" elevation="48"/></feSpecularLighting><feComposite in="sp" in2="SourceAlpha" operator="in" result="spi"/>`;
  const box = 'x="-15%" y="-15%" width="130%" height="140%" color-interpolation-filters="sRGB"';
  if (method === 'foam') return `<filter id="${fid}" ${box}>${shadow(3, 2.2, .65)}${spec(1.6, 4, .55, 16)}<feMerge><feMergeNode in="sh"/><feMergeNode in="SourceGraphic"/><feMergeNode in="spi"/></feMerge></filter>`;
  if (method === 'rubber') return `<filter id="${fid}" ${box}>${shadow(1.2, .8, .45)}${spec(.9, 1.6, .38, 26)}<feMerge><feMergeNode in="sh"/><feMergeNode in="SourceGraphic"/><feMergeNode in="spi"/></feMerge></filter>`;
  if (method === 'vinyl') return `<filter id="${fid}" ${box}>${shadow(.8, .4, .4)}${spec(.5, 1, .3, 40)}<feMerge><feMergeNode in="sh"/><feMergeNode in="SourceGraphic"/><feMergeNode in="spi"/></feMerge></filter>`;
  if (method === 'emb') return `<filter id="${fid}" ${box}><feTurbulence type="fractalNoise" baseFrequency="${(1.1 / (k || 1)).toFixed(2)}" numOctaves="1" seed="4" result="nz"/><feDisplacementMap in="SourceGraphic" in2="nz" scale="${n(2.4)}" xChannelSelector="R" yChannelSelector="G" result="d"/>${shadow(1.4, 1, .55)}<feMerge><feMergeNode in="sh"/><feMergeNode in="d"/></feMerge></filter>`;
  return '';
}

/* Generic soft folds, valid for every silhouette (they get clipped to the garment). */
const FOLDS = `<path d="M104 196 Q126 262 112 340" /><path d="M296 200 Q272 270 290 344"/><path d="M150 404 Q200 394 252 406"/><path d="M168 120 Q200 132 232 120"/>`;

function renderGarment(o) {
  const shape = SHAPES[o.productId] || SHAPES.tee;
  const color = C(o.colorId) || cat().colors[0];
  const side = o.side || 'front';
  const ln = color.light ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.16)';
  const fills = shape.fills(side);
  const prev = o.prevColorId && o.prevColorId !== o.colorId ? C(o.prevColorId) : null;
  const id = nextGid();
  const fx = o.effect ? printFilterDef(id + 'f', o.effect, 0.6) : '';
  const open = `<svg class="garment ${o.cls || ''}" viewBox="0 0 400 440" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">`;

  // Lighting: darker sides + soft top highlight + darker hem, all clipped to the silhouette.
  const defs = `<defs>
    <clipPath id="${id}c">${fills}</clipPath>
    <linearGradient id="${id}x" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".34"/></linearGradient>
    <linearGradient id="${id}y" x1="0" x2="0" y1="0" y2="1"><stop offset=".72" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
    <radialGradient id="${id}h" cx=".5" cy=".28" r=".55"><stop offset="0" stop-color="#fff" stop-opacity="${color.light ? '.22' : '.09'}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    ${fx}
  </defs>`;
  // Shading + folds + seams never catch the pointer, so dragging the design still works through them.
  // (o.flat drops the side shading: the 3D model gets its shading from real lights.)
  const shading = `<g clip-path="url(#${id}c)" pointer-events="none">
    ${o.flat ? '' : `<rect width="400" height="440" fill="url(#${id}x)"/><rect width="400" height="440" fill="url(#${id}y)"/><rect width="400" height="440" fill="url(#${id}h)"/>`}
    <g fill="none" stroke="#000" stroke-opacity="${color.light ? '.07' : '.18'}" stroke-width="12" stroke-linecap="round">${FOLDS}</g>
    <g fill="none" stroke="#fff" stroke-opacity="${color.light ? '.18' : '.05'}" stroke-width="3" stroke-linecap="round" transform="translate(-5 -3)">${FOLDS}</g>
  </g><g pointer-events="none">${shape.details(side, ln)}</g>`;

  // Layers for the 3D texture: plain garment colour, then (after the print is painted) shading on top.
  if (o.layer === 'base') return open + `<g fill="${color.hex}">${fills}</g></svg>`;
  if (o.layer === 'overlay') return open + defs + shading + '</svg>';

  let out = defs + `<ellipse cx="200" cy="432" rx="150" ry="7" fill="#000" opacity=".45"/>`;
  // Smooth recolour = crossfade: old colour underneath, new colour fades in on top (opacity only).
  out += prev ? `<g fill="${prev.hex}">${fills}</g><g class="g-new" fill="${color.hex}">${fills}</g>` : `<g fill="${color.hex}">${fills}</g>`;

  const pl = o.placements || [];
  const mainPlacement = side === 'back' ? 'back' : 'chest';
  // Sublimation dyes the fabric itself: slightly see-through instead of a raised layer.
  const wrapFx = art => fx ? `<g filter="url(#${id}f)">${art}</g>` : (o.effect === 'sub' ? `<g opacity=".9">${art}</g>` : art);
  let printArea = '';
  if (o.design && pl.indexOf(mainPlacement) !== -1) {
    const area = shape.area[side];
    // Free placement (anywhere on the garment) when a centre point is given; otherwise the old print-area layout.
    const center = o.pos ? printCenter(o.productId, side, o.pos) : null;
    const box = center ? boxAt(o.productId, side, o.printSize, o.scale, center) : designBox(area, o.printSize, o.scale, o.fx, o.fy);
    const r = Number(o.rot) || 0;
    let art = wrapFx(designMarkup(o.design, box, color.light));
    if (r) art = `<g transform="rotate(${r} ${(box.x + box.size / 2).toFixed(1)} ${(box.y + box.size / 2).toFixed(1)})">${art}</g>`;
    if (o.interactive) {
      out += `<g id="dz-design-el" class="dz-design-el" tabindex="0" role="img" aria-label="التصميم. اسحبه لأي مكان على القطعة أو استخدم الأسهم">` +
        `<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.size.toFixed(1)}" height="${box.size.toFixed(1)}" fill="transparent"/>${art}</g>`;
      printArea = `<rect class="print-area${color.light ? ' light' : ''}" x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.size.toFixed(1)}" height="${box.size.toFixed(1)}" rx="4"/>`;
    } else out += art;
  }
  const onSleeve = o.design && pl.indexOf('sleeve') !== -1 ? sleeveBox(o.productId, side, o.pos) : null;
  if (onSleeve) out += wrapFx(designMarkup(o.design, onSleeve, color.light));
  out += shading + printArea;
  return open + out + '</svg>';
}

