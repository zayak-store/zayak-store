'use strict';
/* =====================================================================
   PRINTS ON THE 3D CLOTH. Each print is projected onto the fabric itself,
   so it can sit anywhere and keeps its proportions: straight onto the body,
   rolled around the arm on the sleeves. Moving one only changes a few numbers.
   ===================================================================== */
const PRINT_PAD = 1.5;       // empty margin around the print in its texture: room to rotate and for its shadow
const TOUCH_CELL_M = 0.07;
const BODY_EDGE_M = 0.232;   // body prints stop here, before the sleeves
const PRINT_SLOTS = ['front', 'back', 'sleeveL', 'sleeveR'];
const printArt = slot => slot.indexOf('sleeve') === 0 ? 'sleeve' : slot;   // both sleeves share one picture

/* One slot's numbers: at, right, up, out = its frame in model metres; form = (printed square's side, arm radius or 0, shown). */
function printUniforms(textures) {
  const u = {};
  PRINT_SLOTS.forEach(s => {
    ['At', 'Right', 'Up', 'Out', 'Form'].forEach(k => { u['zk' + k + '_' + s] = { value: new THREE.Vector3() }; });
  });
  Object.keys(textures).forEach(k => { u['zkMap_' + k] = { value: textures[k] }; });
  return u;
}
function setPrint(uniforms, slot, p) {
  if (!p) { uniforms['zkForm_' + slot].value.set(1, 0, 0); return; }
  uniforms['zkAt_' + slot].value.fromArray(p.at);
  uniforms['zkRight_' + slot].value.fromArray(p.right);
  uniforms['zkUp_' + slot].value.fromArray(p.up);
  uniforms['zkOut_' + slot].value.fromArray(p.out);
  uniforms['zkForm_' + slot].value.set(p.size * PRINT_PAD, p.radius || 0, 1);
}

const printDeclare = slot => ['At', 'Right', 'Up', 'Out', 'Form'].map(k => `uniform vec3 zk${k}_${slot};`).join('\n');
const printLayer = slot => {
  const sleeve = printArt(slot) === 'sleeve', v = k => `zk${k}_${slot}`;
  return `{
    vec3 d = zkPoint - ${v('At')};
    float turn = dot( d, ${v('Out')} ), across = dot( d, ${v('Right')} );
    ${sleeve
    ? `float reach = length( vec2( across, turn ) );
    float keep = step( reach, ${v('Form')}.y * 1.8 ) * step( ${v('Form')}.y * 0.45, reach );
    across = ${v('Form')}.y * atan( across, turn );
    float facing = dot( zkFace, normalize( zkPoint - ${v('At')} - ${v('Up')} * dot( d, ${v('Up')} ) ) );`
    : `float keep = step( abs( zkPoint.x ), ${BODY_EDGE_M} );
    float facing = dot( zkFace, ${v('Out')} );`}
    vec2 at = vec2( across, dot( d, ${v('Up')} ) ) / ${v('Form')}.x + 0.5;
    vec4 ink = texture2D( zkMap_${printArt(slot)}, at );
    keep *= ${v('Form')}.z * step( 0.0, at.x ) * step( at.x, 1.0 ) * step( 0.0, at.y ) * step( at.y, 1.0 );
    keep *= smoothstep( 0.05, 0.2, facing ) * ( gl_FrontFacing ? 1.0 : 0.0 );
    vec3 tone = zkLinear( ink.rgb / max( ink.a, 0.001 ) );
    #ifdef USE_COLOR
      tone *= vColor.rgb;
    #endif
    float cover = ink.a * keep;
    diffuseColor.rgb = mix( diffuseColor.rgb, tone, cover );
    zkCover = max( zkCover, cover );
  }`;
};

/* Teach a cloth material to carry the prints. toModel: from the mesh's own points to model metres. */
function addPrints(shader, uniforms, toModel) {
  Object.assign(shader.uniforms, uniforms, { zkToModel: { value: toModel } });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform mat4 zkToModel;\nvarying vec3 zkPoint;\nvarying vec3 zkFace;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nzkPoint = ( zkToModel * vec4( position, 1.0 ) ).xyz;\nzkFace = normalize( mat3( zkToModel ) * normal );');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec3 zkPoint;
varying vec3 zkFace;
uniform sampler2D zkMap_front;
uniform sampler2D zkMap_back;
uniform sampler2D zkMap_sleeve;
${PRINT_SLOTS.map(printDeclare).join('\n')}
vec3 zkLinear( vec3 c ) { return mix( pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), c / 12.92, vec3( lessThanEqual( c, vec3( 0.04045 ) ) ) ); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>\nfloat zkCover = 0.0;\n${PRINT_SLOTS.map(printLayer).join('\n')}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.75, zkCover );')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, geometryNormal, zkCover * 0.75 ) );');   // ink fills the knit
}

/* ---------- the cloth as plain numbers, for touching it and measuring it ---------- */
/* The model is stored compressed, which this three.js version cannot touch-test, so its points are unpacked once. */
function unpackCloth(meshes, toModel) {
  const at = [], face = [], index = [], p = new THREE.Vector3(), n = new THREE.Vector3();
  const unit = a => a.normalized ? ({ Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[a.array.constructor.name] || 1) : 1;
  meshes.forEach((mesh, m) => {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, base = at.length / 3, kp = 1 / unit(pos);
    for (let i = 0; i < pos.count; i++) {
      p.set(pos.getX(i) * kp, pos.getY(i) * kp, pos.getZ(i) * kp).applyMatrix4(toModel[m]);
      n.set(nor.getX(i), nor.getY(i), nor.getZ(i)).transformDirection(toModel[m]);
      at.push(p.x, p.y, p.z); face.push(n.x, n.y, n.z);
    }
    for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(face, 3));
  geometry.setIndex(index);
  return geometry;
}
/* The same cloth in small pieces, each with its own bounds: a touch test then skips nearly all of it, which keeps dragging smooth on phones. */
function touchCloth(geometry) {
  const at = geometry.attributes.position.array, index = geometry.index.array, cells = new Map(), group = new THREE.Group();
  for (let i = 0; i < index.length; i += 3) {
    const mid = n => Math.floor((at[index[i] * 3 + n] + at[index[i + 1] * 3 + n] + at[index[i + 2] * 3 + n]) / 3 / TOUCH_CELL_M);
    const key = mid(0) + ',' + mid(1) + ',' + mid(2);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(index[i], index[i + 1], index[i + 2]);
  }
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  cells.forEach(list => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', geometry.attributes.position);
    g.setIndex(list);
    g.boundingSphere = new THREE.Sphere().setFromPoints(list.map(n => new THREE.Vector3().fromArray(at, n * 3)));
    group.add(new THREE.Mesh(g, material));
  });
  group.visible = false;
  return group;
}
/* How far the fabric is from the middle of the arm around one spot. */
function armRadius(geometry, frame, out) {
  const at = geometry.attributes.position.array, found = [];
  for (let i = 0; i < at.length; i += 3) {
    const d = [at[i] - frame.at[0], at[i + 1] - frame.at[1], at[i + 2] - frame.at[2]], up = vec.dot(d, frame.up);
    if (Math.abs(up) > 0.03) continue;
    const flat = vec.mix(d, 1, frame.up, -up), r = Math.hypot(...flat);
    if (r < 0.14 && vec.dot(flat, out) > r * 0.85) found.push(r);
  }
  if (!found.length) return 0.075;
  return found.sort((a, b) => a - b)[Math.floor(found.length * 0.6)];
}
