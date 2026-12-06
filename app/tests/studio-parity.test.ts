// Studio pricing & layer-kind rule parity between JS (js/studio/*) and PostgreSQL (0010_studio_pricing_rules.sql).
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { createScene } from '../../js/studio/doc.js'
import { computeStudioPrice } from '../../js/studio/pricing.js'
import { spotColorCount, studioMethodBlockReason, studioMethodWarnings, studioNeedsDeposit } from '../../js/studio/rules.js'
import { LEGACY_CATALOG, LEGACY_OFFERS } from './fixtures/legacy-catalog'
import { createDb, loadScripts } from './helpers'

const { needsDeposit } = loadScripts(['pure.js'], ['needsDeposit'])
// the database here is the one before 0011, so the site's catalog of that time is the reference
const shop = { catalog: LEGACY_CATALOG as any, offers: LEGACY_OFFERS }

let db: PGlite

beforeAll(async () => {
  db = await createDb([
    '0001_init.sql',
    '0003_seed.sql',
    '0004_grants.sql',
    '0005_storefront_catalog.sql',
    '0006_admin_coupons.sql',
    '0007_orders.sql',
    '0010_studio_pricing_rules.sql',
  ])
}, 60_000)

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PALETTE = ['#FFFFFF', '#D6FF38', '#0B0B0C', '#E4572E', '#1E2B47', '#F4C430']
const ZONES = ['front', 'back', 'sleeve_r', 'sleeve_l', 'hood', 'pocket']

function randomScene(rng: () => number, product: string) {
  const doc: any = JSON.parse(JSON.stringify(createScene(product, ZONES)))
  doc.assets.a1 = { path: 'uploads/11111111-2222-4333-8444-555555555555.png', w: 2000, h: 2000, mime: 'image/png' }

  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)]
  const numLayers = Math.floor(rng() * 7) // 0..6 layers across zones

  for (let i = 0; i < numLayers; i++) {
    const z = pick(ZONES)
    const kind = pick(['image', 'text', 'shape', 'library', 'brush'] as const)
    const hidden = rng() < 0.2
    const base = {
      id: `l${i}`,
      kind,
      x: Number((3 + rng() * 24).toFixed(2)),
      y: Number((3 + rng() * 34).toFixed(2)),
      w: Number((0.4 + rng() * 26).toFixed(2)),
      h: Number((0.4 + rng() * 32).toFixed(2)),
      rot: Math.round((rng() * 360 - 180) * 10) / 10,
      hidden,
    }
    if (kind === 'image') {
      doc.zones[z].layers.push({ ...base, asset: 'a1' })
    } else if (kind === 'text') {
      doc.zones[z].layers.push({
        ...base,
        text: 'زيّك',
        font: 'alex',
        color: rng() < 0.3 ? 'auto' : pick(PALETTE),
      })
    } else if (kind === 'shape') {
      doc.zones[z].layers.push({
        ...base,
        type: 'rect',
        fill: pick(PALETTE),
        stroke: rng() < 0.5 ? 'none' : pick(PALETTE),
      })
    } else if (kind === 'library') {
      doc.zones[z].layers.push({
        ...base,
        id: `lib${i}`,
        colors: {
          p: rng() < 0.4 ? 'auto' : pick(PALETTE),
          a: rng() < 0.4 ? 'auto' : pick(PALETTE),
        },
      })
    } else {
      doc.zones[z].layers.push({
        ...base,
        strokes: [
          { pts: [[1, 1], [2, 2]], size: 0.5, color: pick(PALETTE), erase: false },
          { pts: [[2, 2], [3, 3]], size: 0.5, color: pick(PALETTE), erase: rng() < 0.3 },
        ],
      })
    }
  }
  return doc
}

describe('Package 3: Studio pricing JS vs SQL parity (200+ random scenes)', () => {
  test('220 random multi-zone scenes price identically in JS and PGlite', async () => {
    const rng = mulberry32(20261129)
    const qtys = [1, 3, 5, 19, 20, 49, 50, 100]
    const mismatches: string[] = []

    for (let i = 0; i < 220; i++) {
      const product = shop.catalog.products[i % shop.catalog.products.length]
      const fabricId = product.fabrics[Math.floor(rng() * product.fabrics.length)]
      const method = shop.catalog.methods[Math.floor(rng() * shop.catalog.methods.length)]
      const qty = qtys[Math.floor(rng() * qtys.length)]
      const scene = randomScene(rng, product.id)

      const js = computeStudioPrice(scene, { productId: product.id, fabricId, methodId: method.id, qty }, shop.catalog, shop.offers)!
      const sql = (await db.query<{ unit: number; total: number; prints: any }>(
        'select * from studio_line_price($1::jsonb, $2, $3, $4, $5)',
        [JSON.stringify(scene), product.id, fabricId, method.id, qty],
      )).rows[0]

      const jsPrints = js.printLines.map((l: any) => ({ zoneId: l.zoneId, printSize: l.printSize, price: l.price }))
      const samePrints =
        Array.isArray(sql.prints) &&
        sql.prints.length === jsPrints.length &&
        sql.prints.every((sp: any, idx: number) =>
          sp.zoneId === jsPrints[idx].zoneId &&
          sp.printSize === jsPrints[idx].printSize &&
          sp.price === jsPrints[idx].price)
      if (sql.unit !== js.unit || sql.total !== js.total || !samePrints) {
        mismatches.push(`#${i}: js=(${js.unit},${js.total},${JSON.stringify(jsPrints)}) vs sql=(${sql.unit},${sql.total},${JSON.stringify(sql.prints)})`)
      }
    }

    expect(mismatches).toEqual([])
  }, 60_000)
})

describe('Package 4: Layer-kind method & deposit rules JS vs SQL parity', () => {
  test('targeted edge cases match specification rules', async () => {
    const base = createScene('tee', ['front', 'back'])

    // Library-only scene -> no deposit, allowed on embroidery/vinyl/foam/rubber
    const libOnly: any = JSON.parse(JSON.stringify(base))
    libOnly.zones.front.layers.push({ id: 'equal', kind: 'library', x: 15, y: 20, w: 12, h: 12, colors: { p: '#FFFFFF', a: '#D6FF38' } })
    expect(studioNeedsDeposit(libOnly)).toBe(false)
    expect((await db.query<{ d: boolean }>('select studio_needs_deposit($1::jsonb) d', [JSON.stringify(libOnly)])).rows[0].d).toBe(false)
    for (const mId of ['dtf', 'emb', 'vinyl', 'foam', 'rubber']) {
      const m = shop.catalog.methods.find((x: any) => x.id === mId)
      expect(studioMethodBlockReason(m, libOnly, { fabricId: 'light', colorId: 'black', qty: 1 }, shop.catalog)).toBe('')
      expect((await db.query<{ r: string }>(
        'select studio_method_block_reason($1::jsonb, $2, $3, $4, $5) r',
        [JSON.stringify(libOnly), 'light', 'black', mId, 1],
      )).rows[0].r).toBe('')
    }

    // Embroidery blocks text < 0.7 cm, allows >= 0.7 cm
    const smallText: any = JSON.parse(JSON.stringify(base))
    smallText.zones.front.layers.push({ id: 't1', kind: 'text', x: 10, y: 10, w: 8, h: 0.65, text: 'زيّك', font: 'alex', color: '#FFFFFF' })
    const emb = shop.catalog.methods.find((x: any) => x.id === 'emb')
    expect(studioMethodBlockReason(emb, smallText, { fabricId: 'light', colorId: 'black', qty: 1 }, shop.catalog)).toContain('0.7')
    expect((await db.query<{ r: string }>(
      'select studio_method_block_reason($1::jsonb, $2, $3, $4, $5) r',
      [JSON.stringify(smallText), 'light', 'black', 'emb', 1],
    )).rows[0].r).toContain('0.7')

    // Hidden raster image does not block embroidery or trigger deposit
    const hiddenImg: any = JSON.parse(JSON.stringify(libOnly))
    hiddenImg.assets.a1 = { path: 'uploads/11111111-2222-4333-8444-555555555555.png', w: 1000, h: 1000, mime: 'image/png' }
    hiddenImg.zones.back.layers.push({ id: 'i1', kind: 'image', x: 10, y: 10, w: 10, h: 10, asset: 'a1', hidden: true })
    expect(studioNeedsDeposit(hiddenImg)).toBe(false)
    expect((await db.query<{ d: boolean }>('select studio_needs_deposit($1::jsonb) d', [JSON.stringify(hiddenImg)])).rows[0].d).toBe(false)
    expect(studioMethodBlockReason(emb, hiddenImg, { fabricId: 'light', colorId: 'black', qty: 1 }, shop.catalog)).toBe('')

    // Screen print rejects >4 spot colours and raster images, allows <=4
    const screen = shop.catalog.methods.find((x: any) => x.id === 'screen')
    const fiveColors: any = JSON.parse(JSON.stringify(base))
    for (let i = 0; i < 5; i++) {
      fiveColors.zones.front.layers.push({
        id: `s${i}`, kind: 'shape', x: 10, y: 10, w: 5, h: 5, type: 'circle', fill: PALETTE[i], stroke: 'none',
      })
    }
    expect(spotColorCount(fiveColors)).toBe(5)
    expect(studioMethodBlockReason(screen, fiveColors, { fabricId: 'light', colorId: 'black', qty: 20 }, shop.catalog)).toContain('4')
    expect((await db.query<{ r: string }>(
      'select studio_method_block_reason($1::jsonb, $2, $3, $4, $5) r',
      [JSON.stringify(fiveColors), 'light', 'black', 'screen', 20],
    )).rows[0].r).toContain('4')

    // Sublimation non-blocking white ink warning on non-white light fabric
    const sub = shop.catalog.methods.find((x: any) => x.id === 'sub')
    expect(studioMethodWarnings(sub, libOnly, { fabricId: 'poly', colorId: 'offwhite', qty: 1 }, shop.catalog).length).toBe(1)
    expect(studioMethodWarnings(sub, libOnly, { fabricId: 'poly', colorId: 'white', qty: 1 }, shop.catalog)).toEqual([])

    // pure.js needsDeposit respects studio items
    expect(needsDeposit([{ design: { kind: 'studio', needsDeposit: false } }])).toBe(false)
    expect(needsDeposit([{ design: { kind: 'studio', needsDeposit: true } }])).toBe(true)
  })

  test('220 random scenes agree between JS and SQL on spot colours, method blocks, and deposit', async () => {
    const rng = mulberry32(99887766)
    const mismatches: string[] = []

    for (let i = 0; i < 220; i++) {
      const product = shop.catalog.products[i % shop.catalog.products.length]
      const fabricId = product.fabrics[Math.floor(rng() * product.fabrics.length)]
      const color = shop.catalog.colors[Math.floor(rng() * shop.catalog.colors.length)]
      const method = shop.catalog.methods[Math.floor(rng() * shop.catalog.methods.length)]
      const qty = [1, 5, 19, 20, 50][Math.floor(rng() * 5)]
      const scene = randomScene(rng, product.id)

      const jsSpots = spotColorCount(scene)
      const jsBlock = studioMethodBlockReason(method, scene, { fabricId, colorId: color.id, qty }, shop.catalog)
      const jsDep = studioNeedsDeposit(scene)

      const sql = (await db.query<{ spots: number; block: string; dep: boolean }>(
        `select studio_spot_color_count($1::jsonb) spots,
                studio_method_block_reason($1::jsonb, $2, $3, $4, $5) block,
                studio_needs_deposit($1::jsonb) dep`,
        [JSON.stringify(scene), fabricId, color.id, method.id, qty],
      )).rows[0]

      if (sql.spots !== jsSpots || sql.block !== jsBlock || sql.dep !== jsDep) {
        mismatches.push(`#${i} (${method.id}/${fabricId}/${color.id}/qty=${qty}): js=(${jsSpots},"${jsBlock}",${jsDep}) vs sql=(${sql.spots},"${sql.block}",${sql.dep})`)
      }
    }

    expect(mismatches).toEqual([])
  }, 60_000)
})
