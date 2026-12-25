'use strict';
/* =====================================================================
   THE DESIGNER BEFORE THE 3D ARRIVES: a picture of the same 3D hoodie from
   the same camera, with the print on it. When the model is ready it takes the
   picture's place and nothing seems to change. Without WebGL the picture
   stays, and the print can still be dragged on it.
   Pictures: assets/hoodie/stage-<side>-<colour>.webp, 100 px = one unit of the 3D scene.
   ===================================================================== */
const STAGE_W = 480, STAGE_H = 550;          // what the 3D camera always keeps in view (Garment3D.resize)
const STAGE_PX_PER_M = 476;                  // one metre of cloth in the picture
const STAGE_MIDDLE = { x: 239, y: 1.3138 };  // the picture's column of x = 0, and the model height at its middle row
const STAGE_ARM_M = 0.07;                    // from the middle of the arm to its cloth
const STAGE_VERSION = 1;
const stageArea = productId => (SHAPES[productId] || SHAPES.tee).area;

/** Garment units → a point of the picture. */
function stagePoint(productId, side, c) {
  const p = bodyPoint3d(stageArea(productId)[side], side, c);
  return { x: STAGE_MIDDLE.x + (side === 'back' ? -p.x : p.x) * STAGE_PX_PER_M, y: STAGE_H / 2 + (STAGE_MIDDLE.y - p.y) * STAGE_PX_PER_M };
}
/** A touched point of the picture → garment units. */
function stageUnits(productId, side, at) {
  const x = (at.x - STAGE_MIDDLE.x) / STAGE_PX_PER_M;
  return bodyUnits(stageArea(productId)[side], side, { x: side === 'back' ? -x : x, y: STAGE_MIDDLE.y - (at.y - STAGE_H / 2) / STAGE_PX_PER_M });
}
/* Both sleeve prints as the camera sees them: narrower the more they turn away; none from the other side. */
function stageSleeves(look, side) {
  const spot = sleeveSpot(look.pos), turn = spot.x * Math.PI / 180, toward = Math.sin(turn) * (side === 'back' ? -1 : 1);
  if (toward < 0.25) return [];
  const f = armFrame(spot.y, 1), onCloth = i => f.at[i] + (f.out[i] * Math.cos(turn) + f.forward[i] * Math.sin(turn)) * STAGE_ARM_M;
  const px = onCloth(0) * STAGE_PX_PER_M, y = STAGE_H / 2 + (STAGE_MIDDLE.y - onCloth(1)) * STAGE_PX_PER_M;
  return [1, -1].map(sign => ({ x: STAGE_MIDDLE.x + px * sign, y, size: SLEEVE_PRINT_M * STAGE_PX_PER_M, narrow: toward, turn: -14 * sign }));
}
/* look: the same object the 3D piece gets (dzLook). */
function stagePhoto(look, side) {
  const { productId, design } = look, color = C(look.colorId) || cat().colors[0], placed = look.placements || [];
  const file = PHOTO_COLORS.indexOf(color.id) === -1 ? 'black' : color.id;
  const art = (at, size) => designMarkup(design, { x: at.x - size / 2, y: at.y - size / 2, size }, color.light);
  let main = '', sleeves = '';
  if (design && placed.indexOf(side === 'back' ? 'back' : 'chest') !== -1) {
    const at = stagePoint(productId, side, printCenter(productId, side, look.pos)), b = side === 'back' ? BACK_3D : FRONT_3D;
    const size = printBoxSize(productId, side, look.printSize, look.scale) / stageArea(productId)[side].w * b.w * STAGE_PX_PER_M;
    main = `<g id="dz-design-el" class="dz-design-el" tabindex="0" role="img" aria-label="التصميم. اسحبه لأي مكان على القطعة أو استخدم الأسهم">` +
      `<rect x="${(at.x - size / 2).toFixed(1)}" y="${(at.y - size / 2).toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" fill="transparent"/>` +
      `<g transform="rotate(${Number(look.rot) || 0} ${at.x.toFixed(1)} ${at.y.toFixed(1)})">${art(at, size)}</g></g>`;
  }
  if (design && placed.indexOf('sleeve') !== -1) {
    sleeves = stageSleeves(look, side).map(s => `<g pointer-events="none" transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.turn}) scale(${s.narrow.toFixed(2)} 1)">${art({ x: 0, y: 0 }, s.size)}</g>`).join('');
  }
  const id = nextGid(), filter = printFilterDef(id, look.effect, 0.6);
  return `<svg class="garment" viewBox="0 0 ${STAGE_W} ${STAGE_H}" xmlns="http://www.w3.org/2000/svg" focusable="false">${filter ? `<defs>${filter}</defs>` : ''}` +
    `<image href="assets/hoodie/stage-${side}-${file}.webp?v=${STAGE_VERSION}" width="${STAGE_W}" height="${STAGE_H}"/><g${filter ? ` filter="url(#${id})"` : ''}>${main}${sleeves}</g></svg>`;
}
