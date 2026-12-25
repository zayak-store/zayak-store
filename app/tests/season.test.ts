// Seasonal designs: always drawable and orderable, only offered while their season is on.
import type { PGlite } from '@electric-sql/pglite'
import { existsSync, readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { beforeAll, describe, expect, test } from 'vitest'
import { createDb, loadScripts, plain, roles } from './helpers'

const read = (name: string) => readFileSync(new URL(`../../js/${name}`, import.meta.url), 'utf8')
const XMAS = ['xmassanta', 'xmasdeer', 'xmasmerry', 'xmashoho', 'xmasflake', 'xmashat', 'xmastree', 'xmasgreet'] // library order

/** core.js reads `window` while loading, so it gets an empty one. */
function loadCore(): any {
  const sandbox = createContext({ window: {} })
  runInContext(`${read('pure.js')}\n${read('designs.js')}
${read('designs-art.js')}\n${read('designs-own.js')}\n${read('core.js')}
    globalThis.api = { LIB, libById, libShown, activeSeasons }`, sandbox)
  return (sandbox as any).api
}
const shownIds = (core: any): string[] => plain(core.libShown().map((d: any) => d.id))

describe('seasonal designs in the library', () => {
  test('stay drawable when the season is off, so old orders still render', () => {
    const core = loadCore()
    for (const id of XMAS) expect(core.libById(id)?.svg('#000', '#fff'), id).toContain('<')
  })

  test('are not offered when the season is off', () => {
    const ids = shownIds(loadCore())
    expect(ids.filter(id => id.startsWith('xmas'))).toEqual([])
    expect(ids[0]).toBe('equal')
  })

  test('lead the library while the season is on', () => {
    const core = loadCore()
    core.activeSeasons.add('xmas')
    const ids = shownIds(core)
    expect(ids.slice(0, XMAS.length)).toEqual(XMAS)
    expect(ids).toHaveLength(core.LIB.length)
  })
})

describe('print shop designs', () => {
  const own = loadCore().LIB.filter((d: any) => /^own\d+$|^xmas(santa|deer|merry|hoho)$/.test(d.id))

  test('each has a picture for dark and for light garments', () => {
    expect(own).toHaveLength(11)
    for (const d of own) for (const ink of ['#FFFFFF', '#0B0B0C']) {
      const file = /href="([^"]+)"/.exec(d.svg(ink))![1]
      expect(existsSync(new URL(`../../${file}`, import.meta.url)), file).toBe(true)
    }
  })
})

describe('youth designs', () => {
  const core = loadCore()
  const ids: string[] = plain(core.LIB.filter((d: any) => d.set === 'youth').map((d: any) => d.id))

  test('each draws, and has an id the database accepts', () => {
    expect(ids.length).toBeGreaterThanOrEqual(10)
    expect(new Set(core.LIB.map((d: any) => d.id)).size).toBe(core.LIB.length)
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]{1,20}$/)
      expect(core.libById(id).svg('#000', '#fff'), id).toMatch(/^<(?![\s\S]*(undefined|NaN))/)
    }
  })
})

describe('ordering a seasonal design', () => {
  const site = loadScripts(['pure.js', 'order-data.js'],
    ['seedStore', 'computePrice', 'computeCartTotals', 'shippingFor', 'orderPayload', 'newId'])
  const shop = site.seedStore()
  let db: PGlite
  const { anon } = roles(() => db)

  beforeAll(async () => {
    db = await createDb(['0001_init.sql', '0003_seed.sql', '0004_grants.sql',
      '0005_storefront_catalog.sql', '0006_admin_coupons.sql', '0007_orders.sql', '0011_real_catalog.sql', '0012_owner_prices.sql', '0013_deposit_print.sql'])
  }, 60_000)

  test.each(XMAS)('the database accepts and stores %s', async id => {
    const item = {
      config: { productId: 'hoodie', fabricId: 'sponge', colorId: 'black', size: 'L', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1 },
      design: { kind: 'library', id },
      layout: { scale: 1, rot: 0, pos: { front: null, back: null } },
    }
    const customer = { name: 'عميل تجربة', phone: `0101234567${XMAS.indexOf(id)}`, gov: 'القاهرة', address: 'عنوان تجربة طويل', notes: '' }
    const lines = [{ productId: 'hoodie', total: site.computePrice(item.config, shop.catalog, shop.offers).total }]
    const expectedTotal = site.computeCartTotals(lines, null, site.shippingFor(customer.gov, shop.catalog)).total
    const body = plain(site.orderPayload({ requestId: site.newId(), items: [item], customer, coupon: '', payment: 'cod', expectedTotal }))
    await anon(() => db.query('select place_order($1::jsonb)', [JSON.stringify(body)]))
    const stored = await db.query<any>(`select design from order_items where design->>'id' = $1`, [id])
    expect(stored.rows).toHaveLength(1)
  })
})
