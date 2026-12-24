// Builds the web images the live site uses, in ../assets. Originals are never modified.
//   hoodie/<color>.webp  one studio photo cut out and tinted to each catalog colour
//   ready/<name>.webp    real photos of the ready-made pieces
//   look/<name>.webp     campaign photos for the home page
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const photo = time => fileURLToPath(new URL(
  `../../photos/WhatsApp%20Image%202026-11-17%20at%20${encodeURIComponent(time)}.jpeg`, import.meta.url))
const out = path => fileURLToPath(new URL(`../../assets/${path}`, import.meta.url))
mkdirSync(out('hoodie'), { recursive: true })
mkdirSync(out('ready'), { recursive: true })

// colours exactly as the catalog names them
const pure = readFileSync(new URL('../../js/pure.js', import.meta.url), 'utf8')
const colors = [...pure.matchAll(/\{ id: '(\w+)', name: '[^']+', hex: '(#\w{6})'/g)].map(m => [m[1], m[2]])

/* ---------- cut the hoodie out of its white background ---------- */
const { data, info } = await sharp(photo('10.43.40 PM (1)')).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const { width: w, height: h } = info
// the maker's neck label: its pale lettering becomes the shadow around it
const LABEL = { left: 495, right: 530, top: 338, bottom: 362 }
for (let y = LABEL.top; y < LABEL.bottom; y++) for (let x = LABEL.left; x < LABEL.right; x++) {
  const at = (y * w + x) * 3
  const [r, g, b] = [data[at], data[at + 1], data[at + 2]]
  if (Math.max(r, g, b) - Math.min(r, g, b) < 26 && (r + g + b) / 3 > 32) data.set([20, 12, 16], at)
}
const isBackground = i => {
  const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2]
  return Math.min(r, g, b) > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 24
}
const outside = new Uint8Array(w * h)
const stack = []
for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x)
for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1)
while (stack.length) {
  const i = stack.pop()
  if (outside[i] || !isBackground(i)) continue
  outside[i] = 1
  const x = i % w
  if (x > 0) stack.push(i - 1)
  if (x < w - 1) stack.push(i + 1)
  if (i >= w) stack.push(i - w)
  if (i < w * (h - 1)) stack.push(i + w)
}
// shave one pixel of white fringe, then soften the edge
const mask = Buffer.alloc(w * h)
for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
  const i = y * w + x
  mask[i] = outside[i] || outside[i - 1] || outside[i + 1] || outside[i - w] || outside[i + w] ? 0 : 255
}
const alpha = await sharp(mask, { raw: { width: w, height: h, channels: 1 } }).blur(0.8)
  .toColourspace('b-w').raw().toBuffer()

let left = w, right = 0, top = h, bottom = 0
const lumas = []
const luma = i => 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2]
for (let i = 0; i < w * h; i++) {
  if (alpha[i] < 128) continue
  const x = i % w, y = (i / w) | 0
  left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  lumas.push(luma(i))
}
lumas.sort((a, b) => a - b)
const middle = lumas[lumas.length >> 1]
const pad = 14
const box = { left: left - pad, top: top - pad, width: right - left + pad * 2, height: bottom - top + pad * 2 }

/* ---------- tint: keep the folds and seams, change the colour ---------- */
for (const [id, hex] of colors) {
  const rgb = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  const brightness = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255
  // light cloth shows softer shadows than dark cloth
  const strength = brightness > 0.6 ? 0.34 : brightness > 0.3 ? 0.55 : 0.85
  const lift = brightness < 0.12 ? 7 : 0
  const pixels = Buffer.alloc(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const ratio = Math.min(1.75, luma(i) / middle)
    const shade = 1 + (ratio - 1) * strength
    for (let c = 0; c < 3; c++) pixels[i * 4 + c] = Math.max(0, Math.min(255, rgb[c] * shade + lift * (ratio - 0.6)))
    pixels[i * 4 + 3] = alpha[i]
  }
  await sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).extract(box)
    .resize({ width: 760 }).webp({ quality: 82, alphaQuality: 90 }).toFile(out(`hoodie/${id}.webp`))
}

/* ---------- real photos of ready-made pieces ---------- */
// studio shots on a plain grey backdrop: cut out, to hang on the store's rail
mkdirSync(out('rail'), { recursive: true })
const hung = {
  'light-blue': '10.43.41 PM', brown: '10.43.42 PM', charcoal: '10.43.43 PM (1)',
  burgundy: '10.43.43 PM (2)', teal: '10.43.43 PM',
}
for (const [name, time] of Object.entries(hung)) {
  const shot = await sharp(photo(time)).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const cut = await cutOut(shot.data, shot.info.width, shot.info.height)
  await sharp(cut.rgba, { raw: { width: shot.info.width, height: shot.info.height, channels: 4 } })
    .extract(cut.box).resize({ width: 520 }).webp({ quality: 80, alphaQuality: 90 }).toFile(out(`rail/${name}.webp`))
}
// shots on a shop wall or rack stay whole
const ready = { 'hoodie-grey': '10.34.13 PM', 'zip-grey': '10.34.12 PM', 'hoodie-red': '10.40.47 PM' }
for (const [name, time] of Object.entries(ready)) {
  await sharp(photo(time)).rotate().resize(640, 800, { fit: 'cover' }).webp({ quality: 78 }).toFile(out(`ready/${name}.webp`))
}
/** Removes the pale, colourless backdrop reachable from the edges. */
async function cutOut(pixels, width, height) {
  const backdrop = i => {
    const r = pixels[i * 3], g = pixels[i * 3 + 1], b = pixels[i * 3 + 2]
    return Math.min(r, g, b) > 112 && Math.max(r, g, b) - Math.min(r, g, b) < 22
  }
  const gone = new Uint8Array(width * height)
  const todo = []
  for (let x = 0; x < width; x++) todo.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y++) todo.push(y * width, y * width + width - 1)
  while (todo.length) {
    const i = todo.pop()
    if (gone[i] || !backdrop(i)) continue
    gone[i] = 1
    const x = i % width
    if (x > 0) todo.push(i - 1)
    if (x < width - 1) todo.push(i + 1)
    if (i >= width) todo.push(i - width)
    if (i < width * (height - 1)) todo.push(i + width)
  }
  const solid = Buffer.alloc(width * height)
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
    const i = y * width + x
    solid[i] = [i, i - 1, i + 1, i - width, i + width, i - 2, i + 2, i - 2 * width, i + 2 * width].some(n => gone[n]) ? 0 : 255
  }
  const soft = await sharp(solid, { raw: { width, height, channels: 1 } }).blur(0.9).toColourspace('b-w').raw().toBuffer()
  const rgba = Buffer.alloc(width * height * 4)
  let left = width, right = 0, top = height, bottom = 0
  for (let i = 0; i < width * height; i++) {
    rgba.set(pixels.subarray(i * 3, i * 3 + 3), i * 4)
    rgba[i * 4 + 3] = soft[i]
    if (soft[i] < 128) continue
    const x = i % width, y = (i / width) | 0
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return { rgba, box: { left, top, width: right - left + 1, height: bottom - top + 1 } }
}
/* ---------- print close-ups: photos/fx/<method id>.png|jpg|webp, if any ---------- */
const fxFolder = new URL('../../photos/fx/', import.meta.url)
if (existsSync(fxFolder)) {
  mkdirSync(out('fx'), { recursive: true })
  for (const file of readdirSync(fxFolder).filter(f => /\.(png|jpe?g|webp)$/i.test(f))) {
    const id = file.replace(/\.\w+$/, '')
    await sharp(fileURLToPath(new URL(file, fxFolder))).rotate().resize(1200, 900, { fit: 'cover' })
      .webp({ quality: 80 }).toFile(out(`fx/${id}.webp`))
    process.stdout.write(`fx ${id}: add '${id}' to FX_PHOTOS in js/home.js\n`)
  }
}
/* ---------- campaign photos: photos/ads/gemini/<file> -> look/<name>.webp and a phone size ----------
   Only colours we really sell. The charcoal and navy shots stay out: those colours are not stocked. */
const LOOK = {
  'maroon-model': 'zgqghezgqghezgqg', 'maroon-studio': 'xs743axs743axs74', 'black-hanger': '2enz9u2enz9u2enz',
  fabric: '3h9i9i3h9i9i3h9i', fleece: 'bkvev2bkvev2bkve', cuff: 'xqeg2jxqeg2jxqeg',
}
const PHONE_WIDTH = 560
mkdirSync(out('look'), { recursive: true })
for (const [name, file] of Object.entries(LOOK)) {
  const source = fileURLToPath(new URL(`../../photos/ads/gemini/Gemini_Generated_Image_${file}.jpg`, import.meta.url))
  await sharp(source).webp({ quality: 80 }).toFile(out(`look/${name}.webp`))
  await sharp(source).resize({ width: PHONE_WIDTH }).webp({ quality: 76 }).toFile(out(`look/${name}-s.webp`))
}
process.stdout.write(`box ${JSON.stringify(box)}; ${colors.length} colours, ${Object.keys(ready).length} photos\n`)
