'use strict';
/* =====================================================================
   3D garment (Three.js). The 3D shape is "inflated" from the same flat
   silhouette we draw in SVG, and the same drawing becomes its texture,
   so 2D and 3D always match. If WebGL or the library is missing, the
   flat SVG view keeps working on its own.
   ===================================================================== */
const TEX = 1024;                       // texture size (px); garment units are 400 × 440
const TEX_SX = TEX / 400, TEX_SY = TEX / 440;
const imgCache = new Map();
function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = rej; im.src = src; });
}
function hashStr(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
/* SVG string → <img>. The drawing is stretched to the square texture; the UVs undo the stretch. */
function svgImage(svg, w, h, key) {
  const k = key || hashStr(svg);
  if (imgCache.has(k)) return imgCache.get(k);
  const sized = svg.replace('<svg ', `<svg width="${w}" height="${h}" preserveAspectRatio="none" `);
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  const pr = loadImage(url).finally(() => URL.revokeObjectURL(url));
  imgCache.set(k, pr);
  if (imgCache.size > 120) imgCache.delete(imgCache.keys().next().value);
  pr.catch(() => imgCache.delete(k));
  return pr;
}
/* An SVG drawn through a Blob cannot load outside files, so artwork images are inlined as data URIs first. */
const assetData = new Map();
function inlineAssets(markup) {
  const urls = [...new Set(markup.match(/assets\/designs\/[\w-]+\.webp/g) || [])];
  return Promise.all(urls.map(u => {
    if (!assetData.has(u)) assetData.set(u, fetch(u).then(r => r.blob()).then(b => new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); })));
    return assetData.get(u).then(d => [u, d]);
  })).then(pairs => pairs.reduce((m, [u, d]) => m.split(u).join(d), markup));
}
/* The design as a drawable image (text is drawn straight onto the canvas so it keeps the web font). */
function designImage(design, light) {
  if (!design) return Promise.resolve(null);
  if (design.kind === 'text') return Promise.resolve({ text: true });
  if (design.kind === 'upload') {
    if (!design.url) return Promise.resolve(null);
    const k = 'up:' + design.url;
    if (!imgCache.has(k)) imgCache.set(k, loadImage(design.url).catch(() => null));
    return imgCache.get(k);
  }
  const inner = designMarkup(design, { x: 0, y: 0, size: 400 }, light);
  if (!inner) return Promise.resolve(null);
  if (inner.indexOf('assets/designs/') !== -1) return inlineAssets(inner).then(i => svgImage(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">${i}</svg>`, 512, 512)).catch(() => null);
  return svgImage(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">${inner}</svg>`, 512, 512).catch(() => null);
}
/* Paint one print: method look (foam raised, embroidery stitched...) via canvas shadows + a stitch pattern. */
async function paintPrint(ctx, src, design, light, method, box, rot) {
  const S = Math.max(64, Math.round(box.size * 2.6));
  const t = document.createElement('canvas'); t.width = S; t.height = S;
  const tc = t.getContext('2d');
  if (src && src.text) {
    const text = String(design.text || '').slice(0, 24);
    if (!text.trim()) return;
    const font = TEXT_FONTS.find(f => f.id === design.font) || TEXT_FONTS[0];
    const col = TEXT_COLORS.find(c => c.id === design.color);
    const fs = Math.max(28, Math.min(170, Math.floor(390 / Math.max(1, text.length * 0.56)))) * S / 400;
    try { await document.fonts.load(font.weight + ' 40px ' + font.family); } catch (e) { /* system font fallback */ }
    tc.font = `${font.weight} ${fs}px ${font.family}`;
    tc.textAlign = 'center'; tc.textBaseline = 'middle'; tc.direction = 'rtl';
    tc.fillStyle = col && col.hex ? col.hex : printInk(light).p;
    tc.fillText(text, S / 2, S / 2);
  } else if (src) {
    const iw = src.naturalWidth || src.width || S, ih = src.naturalHeight || src.height || S;
    const k = Math.min(S / iw, S / ih);
    tc.drawImage(src, (S - iw * k) / 2, (S - ih * k) / 2, iw * k, ih * k);
  } else return;
  if (method === 'emb') { // stitch texture: fine diagonal threads only where the design is
    tc.globalCompositeOperation = 'source-atop';
    tc.lineWidth = Math.max(1, S / 220);
    for (let i = -S; i < S * 2; i += S / 70) {
      tc.strokeStyle = 'rgba(0,0,0,.22)'; tc.beginPath(); tc.moveTo(i, 0); tc.lineTo(i - S, S); tc.stroke();
      tc.strokeStyle = 'rgba(255,255,255,.14)'; tc.beginPath(); tc.moveTo(i + S / 140, 0); tc.lineTo(i + S / 140 - S, S); tc.stroke();
    }
    tc.globalCompositeOperation = 'source-over';
  }
  const shadow = { foam: [8, 6, .55], rubber: [3, 2.5, .4], vinyl: [2, 1.5, .35], emb: [3, 2.5, .5] }[method];
  ctx.save();
  ctx.translate(box.x + box.size / 2, box.y + box.size / 2);
  if (rot) ctx.rotate(rot * Math.PI / 180);
  if (shadow) { ctx.shadowColor = `rgba(0,0,0,${shadow[2]})`; ctx.shadowBlur = shadow[0]; ctx.shadowOffsetY = shadow[1]; }
  if (method === 'sub') ctx.globalAlpha = 0.9;
  ctx.drawImage(t, -box.size / 2, -box.size / 2, box.size, box.size);
  if (method === 'foam') { // soft top highlight = puffy
    ctx.shadowColor = 'transparent'; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.12;
    ctx.drawImage(t, -box.size / 2, -box.size / 2 - 1.2, box.size, box.size);
  }
  ctx.restore();
}
/* One side of the garment as a texture: fabric colour → prints → shading and seams on top. */
async function composeSide(canvas, look, side) {
  const col = C(look.colorId) || cat().colors[0];
  const [base, over] = await Promise.all([
    svgImage(renderGarment({ productId: look.productId, colorId: look.colorId, side, layer: 'base' }), TEX, TEX, 'b:' + look.productId + look.colorId + side),
    svgImage(renderGarment({ productId: look.productId, colorId: look.colorId, side, layer: 'overlay', flat: true }), TEX, TEX, 'o:' + look.productId + look.colorId + side)
  ]);
  const want = side === 'back' ? 'back' : 'chest';
  const pl = look.placements || [];
  const src = look.design && (pl.indexOf(want) !== -1 || (side === 'front' && pl.indexOf('sleeve') !== -1)) ? await designImage(look.design, col.light) : null;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TEX, TEX);
  ctx.setTransform(TEX_SX, 0, 0, TEX_SY, 0, 0); // draw in garment units
  ctx.drawImage(base, 0, 0, 400, 440);
  if (src && pl.indexOf(want) !== -1) {
    const c = look.pos ? printCenter(look.productId, side, look.pos) : null;
    const area = (SHAPES[look.productId] || SHAPES.tee).area[side];
    const box = c ? boxAt(look.productId, side, look.printSize, look.scale, c) : designBox(area, look.printSize, look.scale, look.fx, look.fy);
    await paintPrint(ctx, src, look.design, col.light, look.effect, box, look.rot);
  }
  if (src && side === 'front' && pl.indexOf('sleeve') !== -1) {
    const s = (SHAPES[look.productId] || SHAPES.tee).sleeve;
    await paintPrint(ctx, src, look.design, col.light, look.effect, { x: s.x, y: s.y, size: s.w }, 0);
  }
  ctx.drawImage(over, 0, 0, 400, 440);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return base;
}
/* Inflate the flat silhouette into a soft 3D body: height grows with distance from the edge,
   plus a gentle round over the chest. Front and back meet at the edge (height 0). */
const geoCache = {};
function garmentGeometry(productId, maskImg) {
  if (geoCache[productId]) return geoCache[productId];
  const GW = 110, GH = 121, W = GW + 1, H = GH + 1, N = W * H;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c2 = cv.getContext('2d'); c2.drawImage(maskImg, 0, 0, W, H);
  const px = c2.getImageData(0, 0, W, H).data;
  const inside = new Uint8Array(N), d = new Float32Array(N);
  const raw = new Uint8Array(N);
  for (let i = 0; i < N; i++) raw[i] = px[i * 4 + 3] > 90 ? 1 : 0;
  // Shrink the inflated part by 2 cells: along the outline the front and back stay flat and touching,
  // so no gap opens where the picture's cut-out edge meets the 3D edge when the garment turns.
  let cur = raw;
  for (let pass = 0; pass < 2; pass++) {
    const nx = new Uint8Array(N);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      nx[i] = cur[i] && cur[i - 1] && cur[i + 1] && cur[i - W] && cur[i + W] ? 1 : 0;
    }
    cur = nx;
  }
  for (let i = 0; i < N; i++) { inside[i] = cur[i]; d[i] = inside[i] ? 1e6 : 0; }
  // two-pass chamfer distance (in grid cells) to the nearest outside point
  const D = 1.4142;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!d[i]) continue;
    let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1); else v = Math.min(v, 1);
    if (y > 0) { v = Math.min(v, d[i - W] + 1); if (x > 0) v = Math.min(v, d[i - W - 1] + D); if (x < W - 1) v = Math.min(v, d[i - W + 1] + D); } else v = Math.min(v, 1);
    d[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; if (!d[i]) continue;
    let v = d[i];
    if (x < W - 1) v = Math.min(v, d[i + 1] + 1); else v = Math.min(v, 1);
    if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + D); if (x > 0) v = Math.min(v, d[i + W - 1] + D); } else v = Math.min(v, 1);
    d[i] = v;
  }
  const cell = 400 / GW, R = 40, T = 26, BEND = 20;
  const pos = new Float32Array(N * 3), posB = new Float32Array(N * 3), uv = new Float32Array(N * 2), uvB = new Float32Array(N * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, xs = x * 400 / GW, ys = y * 440 / GH;
    let h = 0;
    if (inside[i]) {
      const t = Math.min(d[i] * cell, R) / R;
      const round = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
      const nx = (xs - 200) / 200;
      h = T * round + BEND * (1 - nx * nx) * t;
    }
    pos[i * 3] = (xs - 200) / 100; pos[i * 3 + 1] = (220 - ys) / 100; pos[i * 3 + 2] = h / 100;
    posB[i * 3] = pos[i * 3]; posB[i * 3 + 1] = pos[i * 3 + 1]; posB[i * 3 + 2] = -h / 100 * 0.85;
    uv[i * 2] = xs / 400; uv[i * 2 + 1] = 1 - ys / 440;
    uvB[i * 2] = 1 - xs / 400; uvB[i * 2 + 1] = 1 - ys / 440; // the back is seen mirrored
  }
  const idx = [], idxB = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const a = y * W + x, b = a + 1, c = a + W, e = c + 1;
    if (!(raw[a] || raw[b] || raw[c] || raw[e])) continue;
    idx.push(a, c, b, b, c, e);
    idxB.push(a, b, c, b, e, c);
  }
  const mk = (p, u, ix) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  };
  geoCache[productId] = { front: mk(pos, uv, idx), back: mk(posB, uvB, idxB) };
  return geoCache[productId];
}
function webglOk() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (e) { return false; }
}
function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,.26)'); gr.addColorStop(0.45, 'rgba(0,0,0,.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

class Garment3D {
  /* opts: { interactive: drag to spin + move the print, sway: gentle idle motion } */
  constructor(host, opts) {
    this.host = host; this.opts = opts || {};
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputEncoding = THREE.sRGBEncoding;
    r.domElement.className = 'g3d';
    r.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 0.75); key.position.set(2.5, 3.5, 5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.35); rim.position.set(-3, 1.5, -5); this.scene.add(rim);
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.cv = { front: document.createElement('canvas'), back: document.createElement('canvas') };
    this.tex = {};
    ['front', 'back'].forEach(sd => {
      this.cv[sd].width = this.cv[sd].height = TEX;
      const t = this.tex[sd] = new THREE.CanvasTexture(this.cv[sd]);
      t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    });
    const mat = sd => new THREE.MeshStandardMaterial({ map: this.tex[sd], alphaTest: 0.5, roughness: 0.88, metalness: 0 });
    this.mesh = { front: new THREE.Mesh(undefined, mat('front')), back: new THREE.Mesh(undefined, mat('back')) };
    this.group.add(this.mesh.front, this.mesh.back);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = -2.32; this.scene.add(sh);
    this.yaw = 0; this.targetYaw = 0; this.pitch = 0; this.targetPitch = 0; this.vel = 0;
    this.pop = 1; this.visible = true; this.raf = 0; this.t0 = performance.now();
    this.seq = 0; this.productId = null; this.look = null;
    this.resize();
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(host);
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { this.visible = es[0].isIntersecting; this.kick(); }).observe(host);
    document.addEventListener('visibilitychange', () => this.kick());
    if (this.opts.interactive) this.bindPointer();
  }
  resize() {
    const w = this.host.clientWidth || 300, h = this.host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // keep the whole garment (≈4 wide × 4.4 tall) in frame at any aspect
    const halfTan = Math.tan(THREE.MathUtils.degToRad(14));
    const dist = Math.max(5.5 / (2 * halfTan), 4.8 / (2 * halfTan * aspect));
    this.camera.position.set(0, -0.14, dist);
    this.camera.updateProjectionMatrix();
    this.kick();
  }
  /* Re-texture both sides; swap the 3D shape when the product changes. Stale results are dropped. */
  async update(look, side) {
    const my = ++this.seq;
    this.look = look;
    const [baseF] = await Promise.all([composeSide(this.cv.front, look, 'front'), composeSide(this.cv.back, look, 'back')]).catch(() => [null]);
    if (my !== this.seq || !baseF) return;
    if (this.productId !== look.productId) {
      const g = garmentGeometry(look.productId, baseF);
      this.mesh.front.geometry = g.front; this.mesh.back.geometry = g.back;
      if (this.productId && !reduceMotion) this.pop = 0.9;
      this.productId = look.productId;
    }
    this.tex.front.needsUpdate = true; this.tex.back.needsUpdate = true;
    if (side) this.face(side);
    this.kick();
  }
  /* Repaint only one side (fast path while dragging a print). */
  async repaint(look, side) {
    const my = ++this.seq;
    await composeSide(this.cv[side], look, side);
    if (my !== this.seq) return;
    this.tex[side].needsUpdate = true; this.kick();
  }
  face(side) {
    const goal = side === 'back' ? Math.PI : 0;
    const k = Math.round((this.targetYaw - goal) / (2 * Math.PI));
    this.targetYaw = goal + k * 2 * Math.PI; // turn the short way round
    if (reduceMotion) this.yaw = this.targetYaw;
    this.kick();
  }
  facing() { return Math.cos(this.yaw) >= 0 ? 'front' : 'back'; }
  kick() { if (!this.raf && this.visible && !document.hidden) this.raf = requestAnimationFrame(t => this.frame(t)); }
  frame(now) {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    const dragging = this.ptr && this.ptr.mode === 'spin';
    if (!dragging) {
      if (Math.abs(this.vel) > 0.0005) { this.targetYaw += this.vel; this.vel *= 0.92; }
      this.yaw += (this.targetYaw - this.yaw) * 0.14;
      this.pitch += (this.targetPitch - this.pitch) * 0.14;
    }
    let sway = 0;
    if (this.opts.sway && !reduceMotion && !this.ptr) sway = Math.sin((now - this.t0) / 1400) * 0.42;
    this.pop += (1 - this.pop) * 0.16;
    this.group.rotation.set(this.pitch, this.yaw + sway, 0);
    this.group.scale.setScalar(this.pop);
    this.renderer.render(this.scene, this.camera);
    const moving = Math.abs(this.targetYaw - this.yaw) > 0.001 || Math.abs(this.targetPitch - this.pitch) > 0.001 || Math.abs(1 - this.pop) > 0.002 || Math.abs(this.vel) > 0.0005;
    if (moving || (this.opts.sway && !reduceMotion) || this.ptr) this.kick();
    if (!moving && !this.ptr && this.opts.onFace) this.opts.onFace(this.facing());
  }
  /* Screen point → which side was hit and where, in garment units of that side's drawing. */
  pick(e) {
    const rc = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    this.ray = this.ray || new THREE.Raycaster();
    this.ray.setFromCamera(v, this.camera);
    const hits = this.ray.intersectObjects([this.mesh.front, this.mesh.back]);
    for (const h of hits) {
      const side = h.object === this.mesh.front ? 'front' : 'back';
      const x = h.uv.x * 400, y = (1 - h.uv.y) * 440;
      if (onGarment(this.look.productId, side, x, y)) return { side, x, y };
    }
    return null;
  }
  bindPointer() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', e => {
      if (!this.look) return;
      const hit = this.pick(e);
      this.ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, hit, mode: 'spin', moved: false };
      if (hit && this.opts.onGrab) {
        const off = this.opts.onGrab(hit);
        if (off) { this.ptr.mode = 'move'; this.ptr.off = off; el.style.cursor = 'grabbing'; }
      }
      this.vel = 0;
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      this.kick();
    });
    el.addEventListener('pointermove', e => {
      const p = this.ptr;
      if (!p || e.pointerId !== p.id) { // hover cursor
        if (this.look && this.opts.onGrab && e.pointerType === 'mouse') { const h = this.pick(e); el.style.cursor = h && this.opts.onGrab(h, true) ? 'grab' : 'ew-resize'; }
        return;
      }
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.moved = true;
      if (p.mode === 'move') {
        const h = this.pick(e);
        if (h && h.side === p.hit.side) this.opts.onMove({ side: h.side, x: h.x - p.off.x, y: h.y - p.off.y });
      } else {
        const dx = e.clientX - p.lx, dy = e.clientY - p.ly;
        this.yaw += dx * 0.012; this.targetYaw = this.yaw; this.vel = dx * 0.012;
        this.pitch = clamp(this.pitch + dy * 0.006, -0.35, 0.35); this.targetPitch = this.pitch;
      }
      p.lx = e.clientX; p.ly = e.clientY;
      this.kick();
    });
    const end = e => {
      const p = this.ptr;
      if (!p || (e.pointerId !== undefined && e.pointerId !== p.id)) return;
      this.ptr = null; el.style.cursor = '';
      if (p.mode === 'move') { if (this.opts.onDrop) this.opts.onDrop(p.moved); }
      else if (!p.moved && p.hit && this.opts.onTap) this.opts.onTap(p.hit);
      else { this.targetPitch = 0; this.kick(); }
      this.kick();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}

/* ---------- 3D in the customizer ---------- */
let garment3d = null;
function dzLook() {
  return { productId: dz.productId, colorId: dz.colorId, design: dz.design, placements: dz.placements, printSize: dz.printSize, scale: dz.scale, pos: dz.pos, rot: dz.rot, effect: dz.methodId };
}
let dragRaf = 0;
/* The 3D library and model are heavy, so they are fetched the first time the designer opens. */
let loading3d = null;
const addScript = src => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('could not load ' + src));
  document.head.appendChild(s);
});
function load3d() {
  if (loading3d || !webglOk()) return;
  loading3d = addScript('vendor/three.min.js?v=1').then(() => addScript('vendor/GLTFLoader.js?v=1'))
    .then(() => { init3dDesigner(); if (currentView === 'design') renderPreview(); })
    .catch(e => console.warn('3D preview unavailable, the flat one stays', e));
}
function init3dDesigner() {
  if (!window.THREE || !webglOk()) return; // flat SVG preview stays
  const stage = $('#dz-stage');
  const host = document.createElement('div'); host.className = 'g3d-host'; stage.insertBefore(host, stage.firstChild);
  try {
    garment3d = new (typeof GarmentGLB !== "undefined" && THREE.GLTFLoader ? GarmentGLB : Garment3D)(host, {
      interactive: true,
      // grabbing the print? returns the offset from its centre, else null (then the drag spins the garment)
      onGrab(hit, probe) {
        const want = hit.side === 'back' ? 'back' : 'chest';
        if (dz.placements.indexOf(want) === -1 || !dz.design) return null;
        const c = printCenter(dz.productId, hit.side, dz.pos);
        const size = printBoxSize(dz.productId, hit.side, dz.printSize, dz.scale);
        if (Math.abs(hit.x - c.x) > size * 0.6 || Math.abs(hit.y - c.y) > size * 0.6) return null;
        if (!probe) dz.side = hit.side;
        return { x: hit.x - c.x, y: hit.y - c.y };
      },
      onMove(p) {
        if (!printFits(dz.productId, p.side, p, printBoxSize(dz.productId, p.side, dz.printSize, dz.scale))) return;
        dz.pos[p.side] = { x: p.x, y: p.y };
        const z = nearestZone(dz.productId, p.side, p, 30);
        $('#stage-hint').textContent = z ? 'سيبه هنا: ' + z.name : 'اسحب لأي مكان على القطعة';
        if (!dragRaf) dragRaf = requestAnimationFrame(() => { dragRaf = 0; garment3d.repaint(dzLook(), p.side); });
      },
      onDrop(moved) {
        if (!moved) return;
        const before = dz.printSize;
        smartSnap(dz.side);
        if (before !== dz.printSize) renderDesign(); else { renderPreview(); renderPrice(); }
      },
      onTap(hit) { placeAt(hit.side, hit); },
      onFace(side) {
        if (side === dz.side) return;
        dz.side = side;
        $$('[data-view-side]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.viewSide === side)));
      }
    });
    // the flat preview stays until the model is there to replace it
    host.style.visibility = 'hidden';
    Promise.resolve(garment3d.model).then(() => { host.style.visibility = ''; stage.classList.add('is-3d'); });
    $('#dz-stage').setAttribute('tabindex', '0');
    $('#dz-stage').setAttribute('aria-label', 'معاينة القطعة 3D. الأسهم بتحرّك التصميم.');
  } catch (e) { garment3d = null; host.remove(); }
}

/* "جرّب X في المصمم": set up a selection where that method is actually allowed, then open the customizer. */
function tryMethod(id) {
  const c = cat();
  dz.methodId = id;
  dz.side = 'front';
  if (dz.placements.indexOf('chest') === -1) dz.placements = ['chest'].concat(dz.placements);
  if (id === 'sub') {
    // sublimation needs polyester + a light colour
    const p = c.products.find(x => x.fabrics.some(f => (F(f) || {}).polyester) && productOk(x.id));
    if (p) { dz.productId = p.id; dz.fabricId = p.fabrics.find(f => (F(f) || {}).polyester); }
    const light = c.colors.find(col => col.light && colorInStock(dz.productId, dz.fabricId, col.id));
    if (light) dz.colorId = light.id;
  }
  if (id === 'screen' && dz.qty < c.screenMinQty) {
    dz.qty = c.screenMinQty;
    const q = $('#dz-qty'); if (q) q.value = dz.qty;
  }
  if ((id === 'emb' || id === 'foam' || id === 'vinyl' || id === 'rubber') && dz.design && dz.design.kind !== 'library' && dz.design.kind !== 'text') {
    dz.design = { kind: 'library', id: 'equal' }; dz.tab = 'library';
  }
  goDesign();
  toast('اخترنا ' + (M(id) || {}).name + '. كمّل اختياراتك والسعر بيتحدّث قدامك.');
}

