'use strict';
/* =====================================================================
   WHERE A PRINT SITS — pure maths shared by the 3D piece, the flat
   drawing and the cart photo. No DOM.
   Front and back prints are a centre point in garment units (js/garment.js).
   A sleeve print is { x: angle, y: way down the arm }: 0° faces outward,
   90° forward, -90° backward; 0 is the shoulder and 100 the cuff.
   Both sleeves carry the same print, mirrored.
   ===================================================================== */
const SLEEVE_HOME = { x: 55, y: 38 };
const SLEEVE_REACH = { from: 20, to: 80 };      // an A6 print past these runs onto the shoulder or the cuff
const SLEEVE_PRINT_M = 0.088;                   // metres on the model
const SNAP_UNITS = 10;                          // a drop this close to a usual spot settles on it

/** Values part of the way along rows of [way, ...values], sorted by way. */
function alongStops(stops, way) {
  const w = Math.min(Math.max(way, stops[0][0]), stops[stops.length - 1][0]);
  const i = Math.max(1, stops.findIndex(s => s[0] >= w)), a = stops[i - 1], b = stops[i];
  const k = (w - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, n) => v + (b[n + 1] - v) * k);
}
const isSpot = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
/** The sleeve spot, kept on the arm, with the angle within -180..180. */
function sleeveSpot(pos) {
  const p = pos && isSpot(pos.sleeve) ? pos.sleeve : SLEEVE_HOME;
  return { x: ((p.x + 180) % 360 + 360) % 360 - 180, y: Math.min(Math.max(p.y, SLEEVE_REACH.from), SLEEVE_REACH.to) };
}
const sleeveBehind = spot => spot.x < -20 && spot.x > -160;
/** Which way the sleeve print looks and how far down it is, for the person who prints it. */
function sleeveNote(layout) {
  if (!layout || !layout.pos || !isSpot(layout.pos.sleeve)) return '';
  const s = sleeveSpot(layout.pos);
  const faces = sleeveBehind(s) ? 'ناحية الضهر' : s.x > 65 ? 'ناحية قدّام' : 'على الجنب';
  const down = s.y < 40 ? 'فوق عند الكتف' : s.y < 62 ? 'نص الكُم' : 'تحت قرب الإسورة';
  return 'الكُم: ' + down + '، ' + faces;
}

/* ---------- the 3D hoodie, in the model's own metres ---------- */
const FRONT_3D = { w: 0.217, h: 0.274, y: 1.335, hem: 0.975 };
const BACK_3D = { w: 0.232, h: 0.274, y: 1.337, hem: 0.94 };
const HEM_UNITS = 422;                          // the hem line of the drawings
/* The middle of the wearer's left arm from shoulder to cuff: way, x, y, z. */
const ARM_3D = [[0, 0.22, 1.45, -0.07], [22, 0.255, 1.351, -0.06], [44, 0.305, 1.252, -0.045], [67, 0.318, 1.1485, 0], [89, 0.34, 1.05, 0.07], [100, 0.35, 1, 0.11]];
/* Half the width of the body at each height; past it is the sleeve. */
const BODY_HALF_3D = [[0.9, 0.236], [1.15, 0.228], [1.22, 0.215], [1.3, 0.2], [1.42, 0.225], [1.5, 0.25]];
const armpitEdge = y => alongStops(BODY_HALF_3D, y)[0];

/** Garment units → a place on the front (or back) of the model. Below the classic print area the drawing is squeezed onto the longer body. */
function bodyPoint3d(area, side, c) {
  const b = side === 'back' ? BACK_3D : FRONT_3D;
  const x = (c.x - area.x - area.w / 2) / area.w * b.w, end = area.y + area.h, endY = b.y - b.h / 2;
  const y = c.y <= end ? b.y - (c.y - area.y - area.h / 2) / area.h * b.h : endY - (c.y - end) / (HEM_UNITS - end) * (endY - b.hem);
  return { x: side === 'back' ? -x : x, y };
}
/** The way back: a touched place on the body → garment units. */
function bodyUnits(area, side, p) {
  const b = side === 'back' ? BACK_3D : FRONT_3D;
  const x = (side === 'back' ? -p.x : p.x) / b.w * area.w + area.x + area.w / 2, end = area.y + area.h, endY = b.y - b.h / 2;
  const y = p.y >= endY ? area.y + area.h / 2 + (b.y - p.y) / b.h * area.h : end + (endY - p.y) / (endY - b.hem) * (HEM_UNITS - end);
  return { x, y };
}
const vec = {
  sub: (a, b) => a.map((v, i) => v - b[i]),
  dot: (a, b) => a.reduce((t, v, i) => t + v * b[i], 0),
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  mix: (a, ka, b, kb) => a.map((v, i) => v * ka + b[i] * kb),
  unit: a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }
};
/** The frame around an arm at one height: its middle, the way up, outward and forward. sign: 1 for +x, -1 for -x. */
function armFrame(way, sign) {
  const flip = p => [p[0] * sign, p[1], p[2]];
  const at = flip(alongStops(ARM_3D, way));
  const up = vec.unit(vec.sub(flip(alongStops(ARM_3D, way - 12)), flip(alongStops(ARM_3D, way + 12))));
  const side = [sign, 0, 0], out = vec.unit(vec.mix(side, 1, up, -vec.dot(side, up)));
  const cross = vec.cross(out, up), forward = cross[2] < 0 ? cross.map(v => -v) : cross;
  return { at, up, out, forward };
}
/** A touched place on an arm → a sleeve spot. */
function armSpot(p) {
  const sign = p[0] < 0 ? -1 : 1;
  let way = 40;
  for (let i = 0; i < 8; i++) {   // the arm bends, so walk to the height whose cross-section holds the point
    const f = armFrame(way, sign);
    way = Math.min(Math.max(way - vec.dot(vec.sub(p, f.at), f.up) / 0.0048, 0), 100);
  }
  const f = armFrame(way, sign), d = vec.sub(p, f.at);
  return { x: Math.atan2(vec.dot(d, f.forward), vec.dot(d, f.out)) * 180 / Math.PI, y: way };
}
