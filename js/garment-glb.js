'use strict';
/* =====================================================================
   REAL 3D HOODIE: a detailed hoodie model (GLB) instead of the inflated drawing.
   Model: "HoodieBaseModel" by Marashe (https://sketchfab.com/3d-models/hoodiebasemodel-340b9e30d622464d8a27bd732ab8b75a),
   licence CC BY 4.0, reduced for the web with docs/models/prepare_sketchfab.py.
   The customer's print is drawn onto two invisible patches (chest + back) laid over the cloth.
   Falls back to the drawn 3D body if the model cannot load.
   ===================================================================== */
const GLB_URL = 'assets/models/hoodie-sketchfab.glb?v=2';
const ZONE_TEX = 1024;
let glbPromise = null;
function loadHoodieModel() {
  if (!glbPromise) glbPromise = new Promise((res, rej) => new THREE.GLTFLoader().load(GLB_URL, g => res(g.scene), undefined, rej));
  return glbPromise;
}

class GarmentGLB extends Garment3D {
  constructor(host, opts) {
    super(host, opts);
    this.glb = false; this.failed = false;
    this.zoneCv = {}; this.zoneTex = {}; this.zone = {};
    ['front', 'back', 'sleeveL', 'sleeveR'].forEach(sd => {
      const c = this.zoneCv[sd] = document.createElement('canvas'); c.width = c.height = sd.indexOf('sleeve') === 0 ? 512 : ZONE_TEX;
      const t = this.zoneTex[sd] = new THREE.CanvasTexture(c);
      t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; t.flipY = false;
    });
    this.model = loadHoodieModel().then(scene => this.mount(scene)).catch(() => { this.failed = true; });
  }
  mount(scene) {
    const root = scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = 4.2 / size.y;
    root.scale.setScalar(k);
    root.position.set(-mid.x * k, -mid.y * k - 0.1, -mid.z * k);
    root.traverse(o => {
      if (!o.isMesh) return;
      if (o.name.indexOf('PrintZone') === 0) {
        const sd = { PrintZone: 'front', PrintZoneBack: 'back', PrintZoneSleeveL: 'sleeveL', PrintZoneSleeveR: 'sleeveR' }[o.name];
        if (!sd) return;
        o.material = new THREE.MeshStandardMaterial({ map: this.zoneTex[sd], transparent: true, depthWrite: false, roughness: 0.82, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        o.renderOrder = 2;
        this.zone[sd] = o;
      } else if (o.name.indexOf('Cloth') === 0 || /rib|terry|knit/i.test(o.material && o.material.name)) {
        o.material = o.material.clone();
        o.material.roughness = 0.95; o.material.metalness = 0;
        (this.cloth = this.cloth || []).push(o);
      }
    });
    this.group.remove(this.mesh.front, this.mesh.back);
    this.group.add(root);
    this.glb = true;
  }
  tint(look) {
    const col = C(look.colorId) || cat().colors[0];
    (this.cloth || []).forEach(o => o.material.color.set(col.hex).convertSRGBToLinear());
    return col;
  }
  /* Draw the design into its patch, using the same placement maths as the flat preview. */
  async paintZone(side, look, col) {
    const cv = this.zoneCv[side], ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (side.indexOf('sleeve') === 0) {   // the same small print on each sleeve, kept inside its patch
      if (!look.design || (look.placements || []).indexOf('sleeve') === -1) return;
      const src = await designImage(look.design, col.light);
      await paintPrint(ctx, src, look.design, col.light, look.effect, { x: cv.width * 0.06, y: cv.height * 0.06, size: cv.width * 0.88 }, 0);
      return;
    }
    const want = side === 'back' ? 'back' : 'chest', pl = look.placements || [];
    if (!look.design || pl.indexOf(want) === -1) return;
    const src = await designImage(look.design, col.light);
    const area = (SHAPES[look.productId] || SHAPES.tee).area[side];
    const c = look.pos ? printCenter(look.productId, side, look.pos) : null;
    const box = c ? boxAt(look.productId, side, look.printSize, look.scale, c) : designBox(area, look.printSize, look.scale, look.fx, look.fy);
    const s = ZONE_TEX / area.w, sy = ZONE_TEX / area.h;
    ctx.setTransform(s, 0, 0, sy, -area.x * s, -area.y * sy);
    await paintPrint(ctx, src, look.design, col.light, look.effect, box, look.rot);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  async update(look, side) {
    await this.model;
    if (this.failed) return super.update(look, side);
    const my = ++this.seq;
    this.look = look;
    const col = this.tint(look);
    await Promise.all(Object.keys(this.zoneCv).map(sd => this.paintZone(sd, look, col))).catch(() => null);
    if (my !== this.seq) return;
    Object.keys(this.zoneTex).forEach(sd => { this.zoneTex[sd].needsUpdate = true; });
    if (this.productId !== look.productId && this.productId && !reduceMotion) this.pop = 0.9;
    this.productId = look.productId;
    if (side) this.face(side);
    this.kick();
  }
  async repaint(look, side) {
    if (this.failed || !this.glb) return super.repaint(look, side);
    const my = ++this.seq;
    await this.paintZone(side, look, this.tint(look));
    if (my !== this.seq) return;
    this.zoneTex[side].needsUpdate = true; this.kick();
  }
  /* A hit on a print patch gives the same garment-unit point the flat model reports. */
  pick(e) {
    if (this.failed || !this.glb) return super.pick(e);
    const rc = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    this.ray = this.ray || new THREE.Raycaster();
    this.ray.setFromCamera(v, this.camera);
    const hits = this.ray.intersectObjects([this.zone.front, this.zone.back].filter(Boolean), false);
    const h = hits[0];
    if (!h || !h.uv) return null;
    const side = h.object === this.zone.front ? 'front' : 'back';
    const area = (SHAPES[this.look.productId] || SHAPES.tee).area[side];
    return { side, x: area.x + h.uv.x * area.w, y: area.y + (1 - h.uv.y) * area.h };
  }
}
