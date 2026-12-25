'use strict';
/* =====================================================================
   3D garment (Three.js): drawing a print, the stage that turns and is touched,
   and its place in the designer. The hoodie itself is in garment-glb.js.
   ===================================================================== */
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
  const S = Math.min(1024, Math.max(64, Math.round(box.size * 2.6)));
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
    const wide = tc.measureText(text).width;
    if (wide > S * 0.98) tc.font = `${font.weight} ${fs * S * 0.98 / wide}px ${font.family}`;   // wide letters shrink instead of being cut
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
  /* opts: { interactive: drag to spin + move the print, sway: gentle idle motion, onReady: the first finished picture is on screen } */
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
    this.group = new THREE.Group(); this.scene.add(this.group);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = -2.32; this.scene.add(sh);
    this.yaw = 0; this.targetYaw = 0; this.pitch = 0; this.targetPitch = 0; this.vel = 0;
    this.pop = 1; this.visible = true; this.raf = 0; this.t0 = performance.now();
    this.seq = 0; this.productId = null; this.look = null; this.painted = false;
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
    if (this.painted && this.opts.onReady && this.opts.onReady() !== false) this.opts.onReady = null;
    const moving = Math.abs(this.targetYaw - this.yaw) > 0.001 || Math.abs(this.targetPitch - this.pitch) > 0.001 || Math.abs(1 - this.pop) > 0.002 || Math.abs(this.vel) > 0.0005;
    if (moving || (this.opts.sway && !reduceMotion) || this.ptr) this.kick();
    if (!moving && !this.ptr && this.opts.onFace) this.opts.onFace(this.facing());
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
  // the model is the biggest file: ask for it now, not after the library has arrived
  document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'fetch', href: GLB_URL, crossOrigin: 'anonymous' }));
  loading3d = addScript('vendor/three.min.js?v=1').then(() => addScript('vendor/GLTFLoader.js?v=1'))
    .then(() => { init3dDesigner(); if (currentView === 'design') renderPreview(); })
    .catch(e => console.warn('3D preview unavailable, the picture stays', e));
}
function init3dDesigner() {
  if (!window.THREE || !webglOk()) return; // the picture of the piece stays
  const stage = $('#dz-stage');
  const host = document.createElement('div'); host.className = 'g3d-host'; stage.insertBefore(host, stage.firstChild);
  try {
    garment3d = new GarmentGLB(host, {
      interactive: true,
      // grabbing a print? returns the offset from its centre, else null (then the drag spins the garment)
      onGrab(hit, probe) {
        const off = grabPrint(hit);
        if (off && !probe) { dz.part = hit.side; if (hit.side !== 'sleeve') dz.side = hit.side; }
        return off;
      },
      onMove(p) {
        movePrint(p.side, p);
        const z = p.side === 'sleeve' ? null : nearestZone(dz.productId, p.side, dz.pos[p.side], SNAP_UNITS);
        $('#stage-hint').textContent = z ? 'سيبه هنا: ' + z.name : 'اسحب لأي مكان على القطعة';
        if (!dragRaf) dragRaf = requestAnimationFrame(() => { dragRaf = 0; garment3d.repaint(dzLook()); });
      },
      onDrop(moved) {
        if (!moved) return;
        if (dz.part !== 'sleeve') smartSnap(dz.part);
        renderPreview();
      },
      onReady() {
        if (drag) return false;   // not from under a finger: the drop draws again and asks again
        host.style.visibility = ''; stage.classList.add('is-3d');
      },
      onTap(hit) { placeAt(hit.side, hit); },
      onFace(side) {
        if (side === dz.side) return;
        dz.side = side;
        $$('[data-view-side]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.viewSide === side)));
      }
    });
    // the picture stays until the 3D piece has drawn the customer's print, or for good if the model cannot load
    host.style.visibility = 'hidden';
    garment3d.model.then(() => { if (garment3d && garment3d.failed) { garment3d = null; host.remove(); renderPreview(); } });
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

