'use strict';
/* =====================================================================
   REAL 3D HOODIE: a detailed hoodie model (GLB) instead of the inflated drawing.
   Model: "HoodieBaseModel" by Marashe (https://sketchfab.com/3d-models/hoodiebasemodel-340b9e30d622464d8a27bd732ab8b75a),
   licence CC BY 4.0, recut to the shop's boxy hoodie, with its pocket and baked fold shade, by docs/models/shape_hoodie.py.
   The customer's prints are projected onto the cloth itself (print-shader.js).
   Falls back to the drawn 3D body if the model cannot load.
   ===================================================================== */
const GLB_URL = 'assets/models/hoodie.glb?v=1';
const ART_TEX = 1024;
const WEAVE = 0.9;           // how strongly the knit shows
const FUZZ = 0.22;           // the light edge that brushed cotton catches
let glbPromise = null;
function loadHoodieModel() {
  if (!glbPromise) glbPromise = new Promise((res, rej) => new THREE.GLTFLoader().load(GLB_URL, g => res(g.scene), undefined, rej));
  return glbPromise;
}

/* A photo studio around the hoodie: a big soft light above and to one side, a weaker one opposite, a pale floor. */
function studioLight(renderer) {
  const room = new THREE.Scene();
  const panel = (w, h, d, x, y, z, level) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(level, level, level), side: THREE.DoubleSide }));
    m.position.set(x, y, z); room.add(m);
  };
  panel(20, 20, 20, 0, 0, 0, 0.38);
  panel(9, 0.2, 9, 0, 9, 3, 2.7);
  panel(0.2, 10, 8, -9, 3, 5, 2.1);
  panel(0.2, 9, 6, 9, 1, 3, 0.75);
  panel(9, 6, 0.2, 0, 4, -9, 1.5);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const light = pmrem.fromScene(room, 0.06).texture;
  pmrem.dispose();
  room.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return light;
}
/* Cotton: matte, no shine, and a soft light edge where the cloth turns away. */
function cottonShader(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
    `float turned = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
    outgoingLight -= ( reflectedLight.directSpecular + reflectedLight.indirectSpecular ) * 0.85;
    outgoingLight += ( diffuseColor.rgb * 0.8 + 0.015 ) * pow( turned, 3.0 ) * ${FUZZ.toFixed(2)};
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);
}

class GarmentGLB extends Garment3D {
  constructor(host, opts) {
    super(host, opts);
    this.glb = false; this.failed = false;
    this.artCv = {}; this.artTex = {};
    ['front', 'back', 'sleeve'].forEach(art => {
      const c = this.artCv[art] = document.createElement('canvas'); c.width = c.height = art === 'sleeve' ? 512 : ART_TEX;
      const t = this.artTex[art] = new THREE.CanvasTexture(c);   // stays sRGB: the shader decodes it
      t.anisotropy = 8; t.premultiplyAlpha = true;
    });
    this.prints = printUniforms(this.artTex);
    this.model = loadHoodieModel().then(scene => this.mount(scene)).catch(() => { this.failed = true; });
  }
  mount(scene) {
    const root = scene.clone(true);
    this.useStudio();
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = 4.2 / size.y;
    root.scale.setScalar(k);
    root.position.set(-mid.x * k, -mid.y * k - 0.1, -mid.z * k);
    root.updateMatrixWorld(true);
    const toRoot = root.matrixWorld.clone().invert();
    this.cloth = []; const patches = [], spaces = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      if (o.name.indexOf('PrintZone') === 0) { patches.push(o); return; }   // print patches of the older viewer
      const toModel = toRoot.clone().multiply(o.matrixWorld);
      o.material = o.material.clone();   // the model carries the fold shade as vertex colours
      o.material.roughness = 1; o.material.metalness = 0; o.material.map = null;
      o.material.normalScale.set(WEAVE, WEAVE);
      o.material.onBeforeCompile = shader => { addPrints(shader, this.prints, toModel); cottonShader(shader); };
      this.cloth.push(o); spaces.push(toModel);
    });
    patches.forEach(o => o.parent.remove(o));
    // an unseen copy of the cloth, to know where a finger lands
    this.clothPoints = unpackCloth(this.cloth, spaces);
    this.skin = touchCloth(this.clothPoints);
    root.add(this.skin);
    this.group.remove(this.mesh.front, this.mesh.back);
    this.group.add(root);
    this.glb = true;
  }
  /* The model is lit by the studio alone, plus one soft lamp that gives the folds a direction. */
  useStudio() {
    this.scene.children.filter(o => o.isLight).forEach(o => this.scene.remove(o));
    this.scene.environment = studioLight(this.renderer);
    const lamp = new THREE.DirectionalLight(0xffffff, 0.6); lamp.position.set(-3, 5, 4); this.scene.add(lamp);
  }
  tint(look) {
    const col = C(look.colorId) || cat().colors[0];
    (this.cloth || []).forEach(o => o.material.color.set(col.hex).convertSRGBToLinear());
    return col;
  }
  /* Draw one print into its own picture, filling it whatever its size on the cloth. */
  async paintArt(art, look, col, my) {
    const cv = this.artCv[art], ctx = cv.getContext('2d'), size = cv.width / PRINT_PAD, edge = (cv.width - size) / 2;
    const src = this.has(look, art) ? await designImage(look.design, col.light) : null;
    if (my !== this.seq) return;   // a newer choice is already being drawn
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (src) await paintPrint(ctx, src, look.design, col.light, look.effect, { x: edge, y: edge, size }, art === 'sleeve' ? 0 : look.rot);
  }
  has(look, art) { return !!look.design && (look.placements || []).indexOf(art === 'front' ? 'chest' : art) !== -1; }
  /* Put every print where the customer left it. Cheap: this is all a drag has to do. */
  placePrints(look) {
    ['front', 'back'].forEach(side => {
      if (!this.has(look, side)) { setPrint(this.prints, side, null); return; }
      const area = (SHAPES[look.productId] || SHAPES.tee).area[side], sign = side === 'back' ? -1 : 1;
      const p = bodyPoint3d(area, side, printCenter(look.productId, side, look.pos));
      setPrint(this.prints, side, { at: [p.x, p.y, 0], right: [sign, 0, 0], up: [0, 1, 0], out: [0, 0, sign],
        size: printBoxSize(look.productId, side, look.printSize, look.scale) / area.w * (side === 'back' ? BACK_3D : FRONT_3D).w });
    });
    const spot = sleeveSpot(look.pos), turn = spot.x * Math.PI / 180;
    [['sleeveL', 1], ['sleeveR', -1]].forEach(([slot, sign]) => {
      if (!this.has(look, 'sleeve')) { setPrint(this.prints, slot, null); return; }
      const f = armFrame(spot.y, sign), out = vec.mix(f.out, Math.cos(turn), f.forward, Math.sin(turn));
      setPrint(this.prints, slot, { at: f.at, right: vec.cross(f.up, out), up: f.up, out, size: SLEEVE_PRINT_M, radius: armRadius(this.clothPoints, f, out) });
    });
  }
  async update(look, side) {
    await this.model;
    if (this.failed) return super.update(look, side);
    const my = ++this.seq;
    this.look = look;
    const col = this.tint(look);
    await Promise.all(Object.keys(this.artCv).map(art => this.paintArt(art, look, col, my))).catch(e => console.warn('a print could not be drawn', e));
    if (my !== this.seq) return;
    Object.keys(this.artTex).forEach(art => { this.artTex[art].needsUpdate = true; });
    this.placePrints(this.look);   // the newest place: a drag may have moved it while the picture was drawn
    if (this.productId !== look.productId && this.productId && !reduceMotion) this.pop = 0.9;
    this.productId = look.productId;
    if (side && side !== this.facing()) this.face(side);   // keeps the angle the customer turned it to
    this.kick();
  }
  async repaint(look, side) {
    if (this.failed || !this.glb) return side === 'sleeve' ? undefined : super.repaint(look, side);
    this.look = look;
    this.placePrints(look);
    this.kick();
  }
  /* What a finger touches: { side: 'front' | 'back' | 'sleeve', x, y } in that part's own units (print-place.js). */
  pick(e) {
    if (this.failed || !this.glb) return super.pick(e);
    const rc = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    this.ray = this.ray || new THREE.Raycaster();
    this.ray.setFromCamera(v, this.camera);
    const h = this.ray.intersectObjects(this.skin.children, false)[0];
    if (!h) return null;
    const p = this.skin.worldToLocal(h.point.clone());
    if (Math.abs(p.x) > armpitEdge(p.y)) return Object.assign({ side: 'sleeve' }, armSpot([p.x, p.y, p.z]));
    const side = this.ray.ray.direction.clone().transformDirection(this.skin.matrixWorld.clone().invert()).z < 0 ? 'front' : 'back';
    return Object.assign({ side }, bodyUnits((SHAPES[this.look.productId] || SHAPES.tee).area[side], side, p));
  }
}
